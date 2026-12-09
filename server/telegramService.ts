import QRCode from 'qrcode';
import { Api, Logger, TelegramClient, password, sessions } from 'telegram';
import { NewMessage, type NewMessageEvent } from 'telegram/events/index.js';
import type {
  Chat,
  FileAttachment,
  Message,
  TelegramAccountInfo,
  TelegramMediaKind,
  TelegramServerStatus,
} from '../src/types.ts';
import { encodeTelegramFileId } from './telegramFileId.ts';

const DEFAULT_DC_ENDPOINT = '149.154.167.50:443 (Telegram MTProto DC2)';

interface UserTelegramSession {
  client: TelegramClient | null;
  authStep: TelegramServerStatus['authStep'];
  phoneNumber?: string;
  phoneCodeHash?: string;
  passwordHint?: string;
  qrDataUrl?: string;
  authMethod: 'phone_otp' | 'qr_token';
  connected: boolean;
  account?: TelegramAccountInfo;
  listenerAttached: boolean;
}

const sessionsByUid = new Map<string, UserTelegramSession>();

let cachedReachability: { ok: boolean; checkedAt: number } = { ok: false, checkedAt: 0 };

export function getTelegramApiCredentials(): { apiId: number; apiHash: string } | null {
  const apiId = Number(process.env.TELEGRAM_API_ID);
  const apiHash = process.env.TELEGRAM_API_HASH?.trim() ?? '';
  if (!Number.isInteger(apiId) || apiId <= 0 || !apiHash) {
    return null;
  }
  return { apiId, apiHash };
}

export async function probeTelegramApiReachability(): Promise<boolean> {
  const now = Date.now();
  if (now - cachedReachability.checkedAt < 60_000) {
    return cachedReachability.ok;
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('https://api.telegram.org', {
      method: 'HEAD',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    cachedReachability = { ok: res.ok || res.status < 500, checkedAt: now };
  } catch {
    cachedReachability = { ok: false, checkedAt: now };
  }
  return cachedReachability.ok;
}

function maskPhone(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.length <= 6) return '***';
  return `${cleaned.slice(0, 4)}***${cleaned.slice(-3)}`;
}

function formatUnixTime(unixSec?: number): string {
  if (!unixSec) {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const d = new Date(unixSec * 1000);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function extractFileAttachmentFromMedia(media: unknown): FileAttachment | undefined {
  if (media instanceof Api.MessageMediaDocument && media.document instanceof Api.Document) {
    const doc = media.document;
    let mediaKind: TelegramMediaKind = 'document';
    let fileName = `telegram_${String(doc.id)}.bin`;

    for (const attr of doc.attributes ?? []) {
      if (attr instanceof Api.DocumentAttributeFilename && attr.fileName) {
        fileName = attr.fileName;
      } else if (attr instanceof Api.DocumentAttributeSticker) {
        mediaKind = 'sticker';
      } else if (attr instanceof Api.DocumentAttributeVideo) {
        mediaKind = 'video';
      } else if (attr instanceof Api.DocumentAttributeAudio) {
        mediaKind = attr.voice ? 'voice' : 'audio';
      }
    }

    const dcId = Number(doc.dcId ?? 2) || 2;
    const { fileId, fileUniqueId } = encodeTelegramFileId({
      mediaKind,
      dcId,
      mediaId: BigInt(String(doc.id ?? '0')),
      accessHash: BigInt(String(doc.accessHash ?? '0')),
    });

    return {
      fileId,
      fileUniqueId,
      fileName,
      mimeType: doc.mimeType || 'application/octet-stream',
      fileSizeBytes: Number(doc.size ?? 0),
      mediaKind,
      dcId,
    };
  }

  if (media instanceof Api.MessageMediaPhoto && media.photo instanceof Api.Photo) {
    const photo = media.photo;
    const dcId = Number(photo.dcId ?? 2) || 2;
    const { fileId, fileUniqueId } = encodeTelegramFileId({
      mediaKind: 'photo',
      dcId,
      mediaId: BigInt(String(photo.id ?? '0')),
      accessHash: BigInt(String(photo.accessHash ?? '0')),
    });

    return {
      fileId,
      fileUniqueId,
      fileName: `photo_${String(photo.id)}.jpg`,
      mimeType: 'image/jpeg',
      fileSizeBytes: 0,
      mediaKind: 'photo',
      dcId,
    };
  }

  return undefined;
}

function getOrCreateEntry(uid: string): UserTelegramSession {
  let entry = sessionsByUid.get(uid);
  if (!entry) {
    entry = {
      client: null,
      authStep: 'idle',
      authMethod: 'phone_otp',
      connected: false,
      listenerAttached: false,
    };
    sessionsByUid.set(uid, entry);
  }
  return entry;
}

function createGramClient(apiId: number, apiHash: string): TelegramClient {
  const logger = new Logger('warn' as never);
  return new TelegramClient(new sessions.StringSession(''), apiId, apiHash, {
    connectionRetries: 5,
    baseLogger: logger,
  });
}

function extractTelegramErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { errorMessage?: string; message?: string };
    const code = e.errorMessage || e.message || 'Telegram server error';
    if (code.includes('PHONE_NUMBER_INVALID')) return 'Invalid phone number format. Use +CountryCode...';
    if (code.includes('PHONE_CODE_INVALID')) return 'Invalid verification code.';
    if (code.includes('PHONE_CODE_EXPIRED')) return 'Verification code expired. Request a new code.';
    if (code.includes('PASSWORD_HASH_INVALID')) return 'Incorrect two-step verification password.';
    if (code.includes('FLOOD_WAIT')) return 'Telegram rate limit active. Please wait a moment and retry.';
    return code;
  }
  return 'Telegram server connection failed.';
}

async function finalizeAuthorizedClient(
  uid: string,
  entry: UserTelegramSession,
  authMethod: 'phone_otp' | 'qr_token',
  onIncoming: (uid: string, chatId: string, message: Message, title: string) => void
): Promise<TelegramAccountInfo> {
  if (!entry.client) {
    throw new Error('Telegram client not initialized');
  }
  const me = await entry.client.getMe();
  const dcId = Number((entry.client.session as { dcId?: number }).dcId ?? 2) || 2;
  const serverAddr = String((entry.client.session as { serverAddress?: string }).serverAddress ?? '149.154.167.50');
  const serverPort = Number((entry.client.session as { port?: number }).port ?? 443);

  const user = me as Api.User;
  const account: TelegramAccountInfo = {
    id: String(user.id ?? ''),
    firstName: user.firstName || 'Telegram User',
    lastName: user.lastName || undefined,
    username: user.username || undefined,
    phoneMasked: maskPhone(user.phone || entry.phoneNumber),
    dcId,
    serverEndpoint: `${serverAddr}:${serverPort} (DC${dcId})`,
    authMethod,
  };

  entry.connected = true;
  entry.authStep = 'connected';
  entry.authMethod = authMethod;
  entry.qrDataUrl = undefined;
  entry.passwordHint = undefined;
  entry.account = account;

  if (!entry.listenerAttached) {
    entry.listenerAttached = true;
    entry.client.addEventHandler(async (event: NewMessageEvent) => {
      try {
        const msg = event.message;
        if (!msg || !msg.peerId) return;
        const chatEntity = await msg.getChat();
        const rawChatId = String(msg.chatId ?? (chatEntity as { id?: unknown })?.id ?? '');
        if (!rawChatId) return;
        const chatId = `tg-${rawChatId}`;
        const sender = await msg.getSender();
        const senderUser = sender as { firstName?: string; lastName?: string; title?: string; username?: string } | undefined;
        const senderName =
          senderUser?.title ||
          [senderUser?.firstName, senderUser?.lastName].filter(Boolean).join(' ') ||
          account.firstName;
        const title =
          (chatEntity as { title?: string; firstName?: string })?.title ||
          (chatEntity as { firstName?: string })?.firstName ||
          senderName;

        const fileAttachment = extractFileAttachmentFromMedia(msg.media);
        const normalized: Message = {
          id: `tg-m-${msg.id}-${Date.now()}`,
          chatId,
          senderId: msg.out ? 'me' : String(msg.senderId ?? 'tg-peer'),
          senderName,
          senderHandle: senderUser?.username ? `@${senderUser.username}` : undefined,
          text: msg.message || (fileAttachment ? fileAttachment.fileName : '[Media / Non-text Telegram message]'),
          timestamp: formatUnixTime(msg.date),
          isOutgoing: Boolean(msg.out),
          status: 'read',
          fileAttachment,
          reactions: [],
        };
        onIncoming(uid, chatId, normalized, title);
      } catch {
        // Ignore transient entity resolution error
      }
    }, new NewMessage({}));
  }

  return account;
}

export async function getTelegramStatus(uid?: string): Promise<TelegramServerStatus> {
  const creds = getTelegramApiCredentials();
  const apiReachable = await probeTelegramApiReachability();
  const entry = uid ? sessionsByUid.get(uid) : undefined;

  return {
    configured: Boolean(creds),
    apiReachable,
    serverEndpoint: entry?.account?.serverEndpoint ?? DEFAULT_DC_ENDPOINT,
    connected: Boolean(entry?.connected),
    authStep: entry?.authStep ?? 'idle',
    account: entry?.account,
    qrDataUrl: entry?.qrDataUrl,
    passwordHint: entry?.passwordHint,
  };
}

export async function startPhoneLogin(uid: string, rawPhone: string): Promise<TelegramServerStatus> {
  const creds = getTelegramApiCredentials();
  if (!creds) {
    throw new Error('TELEGRAM_API_ID and TELEGRAM_API_HASH must be configured on the server.');
  }

  const phoneNumber = rawPhone.replace(/[\s()-]/g, '');
  if (!/^\+?[0-9]{7,16}$/.test(phoneNumber)) {
    throw new Error('Please enter a valid international phone number (e.g. +8801711000420).');
  }

  const entry = getOrCreateEntry(uid);
  if (entry.client) {
    try {
      await entry.client.disconnect();
    } catch {
      // Ignore disconnect errors during reset
    }
  }

  const client = createGramClient(creds.apiId, creds.apiHash);
  await client.connect();

  try {
    const sent = await client.invoke(
      new Api.auth.SendCode({
        phoneNumber,
        apiId: creds.apiId,
        apiHash: creds.apiHash,
        settings: new Api.CodeSettings({}),
      })
    );

    const phoneCodeHash = (sent as Api.auth.SentCode).phoneCodeHash;
    entry.client = client;
    entry.phoneNumber = phoneNumber;
    entry.phoneCodeHash = phoneCodeHash;
    entry.authStep = 'code_sent';
    entry.authMethod = 'phone_otp';
    entry.connected = false;
    entry.listenerAttached = false;

    return getTelegramStatus(uid);
  } catch (err) {
    throw new Error(extractTelegramErrorMessage(err));
  }
}

export async function verifyPhoneCode(
  uid: string,
  rawCode: string,
  onIncoming: (uid: string, chatId: string, message: Message, title: string) => void
): Promise<TelegramServerStatus> {
  const entry = sessionsByUid.get(uid);
  if (!entry?.client || !entry.phoneNumber || !entry.phoneCodeHash) {
    throw new Error('No pending Telegram login found. Request a verification code first.');
  }

  const phoneCode = rawCode.replace(/\s+/g, '');
  if (!/^[0-9]{4,8}$/.test(phoneCode)) {
    throw new Error('Enter the numeric verification code from Telegram.');
  }

  try {
    await entry.client.invoke(
      new Api.auth.SignIn({
        phoneNumber: entry.phoneNumber,
        phoneCodeHash: entry.phoneCodeHash,
        phoneCode,
      })
    );
    await finalizeAuthorizedClient(uid, entry, 'phone_otp', onIncoming);
    return getTelegramStatus(uid);
  } catch (err) {
    const msg = err && typeof err === 'object' ? String((err as { errorMessage?: string }).errorMessage ?? '') : '';
    if (msg.includes('SESSION_PASSWORD_NEEDED')) {
      const pwInfo = await entry.client.invoke(new Api.account.GetPassword());
      entry.authStep = 'needs_2fa';
      entry.passwordHint = pwInfo.hint || undefined;
      return getTelegramStatus(uid);
    }
    throw new Error(extractTelegramErrorMessage(err));
  }
}

export async function verifyTwoFactorPassword(
  uid: string,
  pwd: string,
  onIncoming: (uid: string, chatId: string, message: Message, title: string) => void
): Promise<TelegramServerStatus> {
  const entry = sessionsByUid.get(uid);
  if (!entry?.client) {
    throw new Error('No pending Telegram session found.');
  }
  if (!pwd) {
    throw new Error('Two-step verification password is required.');
  }

  try {
    const pwInfo = await entry.client.invoke(new Api.account.GetPassword());
    const srp = await password.computeCheck(pwInfo, pwd);
    await entry.client.invoke(new Api.auth.CheckPassword({ password: srp }));
    await finalizeAuthorizedClient(uid, entry, entry.authMethod, onIncoming);
    return getTelegramStatus(uid);
  } catch (err) {
    throw new Error(extractTelegramErrorMessage(err));
  }
}

export async function startOrPollQrLogin(
  uid: string,
  onIncoming: (uid: string, chatId: string, message: Message, title: string) => void
): Promise<TelegramServerStatus> {
  const creds = getTelegramApiCredentials();
  if (!creds) {
    throw new Error('TELEGRAM_API_ID and TELEGRAM_API_HASH must be configured on the server.');
  }

  const entry = getOrCreateEntry(uid);
  if (!entry.client || entry.authMethod !== 'qr_token' || entry.authStep === 'idle') {
    if (entry.client) {
      try {
        await entry.client.disconnect();
      } catch {
        // Ignore
      }
    }
    const client = createGramClient(creds.apiId, creds.apiHash);
    await client.connect();
    entry.client = client;
    entry.authMethod = 'qr_token';
    entry.connected = false;
    entry.listenerAttached = false;
  }

  try {
    const res = await entry.client.invoke(
      new Api.auth.ExportLoginToken({
        apiId: creds.apiId,
        apiHash: creds.apiHash,
        exceptIds: [],
      })
    );

    if (res instanceof Api.auth.LoginTokenSuccess) {
      await finalizeAuthorizedClient(uid, entry, 'qr_token', onIncoming);
      return getTelegramStatus(uid);
    }

    if (res instanceof Api.auth.LoginTokenMigrateTo) {
      await entry.client._switchDC(res.dcId);
      const imported = await entry.client.invoke(
        new Api.auth.ImportLoginToken({ token: res.token })
      );
      if (imported instanceof Api.auth.LoginTokenSuccess) {
        await finalizeAuthorizedClient(uid, entry, 'qr_token', onIncoming);
        return getTelegramStatus(uid);
      }
    }

    if (res instanceof Api.auth.LoginToken) {
      const tokenUrl = `tg://login?token=${Buffer.from(res.token).toString('base64url')}`;
      entry.qrDataUrl = await QRCode.toDataURL(tokenUrl, {
        width: 240,
        margin: 1,
        color: { dark: '#061018', light: '#FFFFFF' },
      });
      entry.authStep = 'qr_pending';
    }

    return getTelegramStatus(uid);
  } catch (err) {
    const msg = err && typeof err === 'object' ? String((err as { errorMessage?: string }).errorMessage ?? '') : '';
    if (msg.includes('SESSION_PASSWORD_NEEDED')) {
      const pwInfo = await entry.client.invoke(new Api.account.GetPassword());
      entry.authStep = 'needs_2fa';
      entry.passwordHint = pwInfo.hint || undefined;
      return getTelegramStatus(uid);
    }
    throw new Error(extractTelegramErrorMessage(err));
  }
}

export async function syncTelegramDialogs(
  uid: string
): Promise<{ chats: Chat[]; messagesByChat: Record<string, Message[]> }> {
  const entry = sessionsByUid.get(uid);
  if (!entry?.client || !entry.connected) {
    return { chats: [], messagesByChat: {} };
  }

  const dialogs = await entry.client.getDialogs({ limit: 15 });
  const palette = ['#2AABEE', '#10B981', '#6366F1', '#0EA5E9', '#8B5CF6', '#EC4899'];
  const syncedChats: Chat[] = [];
  const messagesByChat: Record<string, Message[]> = {};

  for (let i = 0; i < dialogs.length; i += 1) {
    const d = dialogs[i];
    const rawId = String(d.id ?? i);
    const chatId = `tg-${rawId}`;
    const title = d.title || d.name || 'Telegram Chat';
    const words = title.split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : title.slice(0, 2).toUpperCase();
    const kind: Chat['kind'] = d.isChannel
      ? 'channel'
      : d.isGroup
        ? 'group'
        : 'direct';
    const entity = d.entity as { username?: string; participantsCount?: number; verified?: boolean } | undefined;

    const preview = d.message?.message || 'Telegram chat synced';
    const timeStr = formatUnixTime(d.date);

    syncedChats.push({
      id: chatId,
      title,
      handle: entity?.username ? `@${entity.username}` : undefined,
      kind,
      avatarColor: palette[i % palette.length],
      avatarInitials: initials || 'TG',
      online: kind === 'direct',
      memberCount: entity?.participantsCount,
      isFollowed: true,
      followerCount: entity?.participantsCount ?? 1,
      unreadCount: d.unreadCount ?? 0,
      pinned: Boolean(d.pinned),
      muted: false,
      verified: Boolean(entity?.verified),
      description: `Live Telegram Server (${kind}) synced via MTProto.`,
      lastMessagePreview: preview,
      lastMessageTime: timeStr,
      isTelegramSynced: true,
    });

    if (d.message) {
      const fileAttachment = extractFileAttachmentFromMedia(d.message.media);
      messagesByChat[chatId] = [
        {
          id: `tg-m-${d.message.id}`,
          chatId,
          senderId: d.message.out ? 'me' : rawId,
          senderName: d.message.out ? entry.account?.firstName || 'Me' : title,
          text: d.message.message || (fileAttachment ? fileAttachment.fileName : '[Media / Telegram attachment]'),
          timestamp: timeStr,
          isOutgoing: Boolean(d.message.out),
          status: 'read',
          fileAttachment,
          reactions: [],
        },
      ];
    } else {
      messagesByChat[chatId] = [];
    }
  }

  return { chats: syncedChats, messagesByChat };
}

export async function sendTelegramChatMessage(
  uid: string,
  chatId: string,
  text: string
): Promise<Message | null> {
  const entry = sessionsByUid.get(uid);
  if (!entry?.client || !entry.connected || !chatId.startsWith('tg-')) {
    return null;
  }
  const peerId = chatId.slice(3);
  const sent = await entry.client.sendMessage(peerId, { message: text });
  return {
    id: `tg-m-${sent.id}`,
    chatId,
    senderId: 'me',
    senderName: entry.account?.firstName || 'Me',
    senderHandle: entry.account?.username ? `@${entry.account.username}` : undefined,
    text,
    timestamp: formatUnixTime(sent.date),
    isOutgoing: true,
    status: 'read',
    reactions: [],
  };
}

export async function disconnectTelegram(uid: string): Promise<TelegramServerStatus> {
  const entry = sessionsByUid.get(uid);
  if (entry?.client) {
    try {
      await entry.client.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
  sessionsByUid.delete(uid);
  return getTelegramStatus(uid);
}
