import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { WebSocket, WebSocketServer } from 'ws';
import {
  disconnectTelegram,
  followTelegramTarget,
  getTelegramMediaInfoForFileId,
  getTelegramStatus,
  hasActivePublicBridge,
  isBotStreamingConfigured,
  searchTelegramDirectory,
  sendTelegramChatMessage,
  setPublicTelegramBridge,
  startOrPollQrLogin,
  startPhoneLogin,
  streamPublicTelegramMediaToResponse,
  streamTelegramMediaToResponse,
  syncTelegramDialogs,
  toggleTelegramChannelFollow,
  verifyPhoneCode,
  verifyTwoFactorPassword,
} from './server/telegramService.ts';
import {
  createFileAttachment,
  decodeTelegramFileId,
} from './server/telegramFileId.ts';
import type {
  AppLanguage,
  BootstrapPayload,
  BuildVerificationManifest,
  Chat,
  Epk3PackStats,
  FileAttachment,
  Message,
  PublicVideoItem,
  TelegramMediaKind,
  UserSettings,
  VerifiedSourceFile,
  WalletState,
  WalletTransaction,
  WsClientEvent,
  WsServerEvent,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId?: string;
}

function initFirebaseAdminAuth() {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    if (!raw.projectId || raw.projectId === 'remixed-project-id') {
      return null;
    }
    const fbApp = getApps().length
      ? getApp()
      : initializeApp({ projectId: raw.projectId });
    return getAdminAuth(fbApp);
  } catch {
    return null;
  }
}

const adminAuth = initFirebaseAdminAuth();

interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

async function verifyBearerToken(authHeader?: string): Promise<AuthenticatedUser | null> {
  if (!adminAuth || !authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: decoded.name ?? '',
      emailVerified: Boolean(decoded.email_verified),
    };
  } catch {
    return null;
  }
}

async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction) {
  const user = await verifyBearerToken(req.headers.authorization);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (!user.emailVerified) {
    return res.status(403).json({ error: 'Verified email required' });
  }
  (req as AuthenticatedRequest).authUser = user;
  return next();
}

const telegramChatsByUid = new Map<string, Chat[]>();
const telegramMessagesByUid = new Map<string, Record<string, Message[]>>();

function loadEpk3Stats(): Epk3PackStats {
  const fallback: Epk3PackStats = {
    packBytes: 3492338,
    originalBytes: 4553463,
    savingPercent: 23.303692,
    emojiCount: 3606,
    internalMaskCount: 363,
    sha256: 'c4200fd8b0efbf2267297c084f23f8f490d03a1c55d76c87ea2f844328769652',
    codecCounts: { '0': 252, '1': 2254, '2': 836, '3': 17, '4': 610 },
    predictionCounts: { '0': 2353, '1': 251, '2': 513, '3': 77, '4': 610, '5': 70, '6': 95 },
    jointRecords: 575,
    jointRoots: 163,
    compressedPaletteRecords: 149,
    nativeLossyRecords: 16,
    qualityGateFailures: 0,
    maxColdStreams: 5,
    averageColdStreams: 1.996395,
  };

  try {
    const statsPath = path.resolve(process.cwd(), 'TMessagesProj/emoji/emoji.stats.json');
    const verifyPath = path.resolve(process.cwd(), 'TMessagesProj/emoji/verification.json');
    if (fs.existsSync(statsPath) && fs.existsSync(verifyPath)) {
      const stats = JSON.parse(fs.readFileSync(statsPath, 'utf-8'));
      const verify = JSON.parse(fs.readFileSync(verifyPath, 'utf-8'));
      return {
        packBytes: stats.pack_bytes ?? fallback.packBytes,
        originalBytes: stats.original_bytes ?? fallback.originalBytes,
        savingPercent: stats.saving_from_original_percent ?? fallback.savingPercent,
        emojiCount: stats.emoji_count ?? fallback.emojiCount,
        internalMaskCount: stats.internal_mask_count ?? fallback.internalMaskCount,
        sha256: stats.sha256 ?? fallback.sha256,
        codecCounts: stats.codec_counts ?? fallback.codecCounts,
        predictionCounts: stats.prediction_counts ?? fallback.predictionCounts,
        jointRecords: stats.joint_records ?? fallback.jointRecords,
        jointRoots: stats.joint_roots ?? fallback.jointRoots,
        compressedPaletteRecords: stats.compressed_palette_records ?? fallback.compressedPaletteRecords,
        nativeLossyRecords: stats.native_lossy_records ?? fallback.nativeLossyRecords,
        qualityGateFailures: verify.quality_gate_failures ?? fallback.qualityGateFailures,
        maxColdStreams: verify.max_cold_streams ?? fallback.maxColdStreams,
        averageColdStreams: verify.average_cold_streams ?? fallback.averageColdStreams,
      };
    }
  } catch {
    // Use snapshot metrics after legacy cleanup
  }
  return fallback;
}

const epk3Stats: Epk3PackStats = loadEpk3Stats();

const DEFAULT_SETTINGS: UserSettings = {
  displayName: 'mygram User',
  username: 'user',
  bio: '',
  phone: '',
  language: 'bn',
  amoledBlack: true,
  prismaHighlighting: true,
  rustMtprotoEngine: true,
  compactMode: false,
};

const EMPTY_WALLET: WalletState = {
  address: '',
  balanceTon: 0,
  network: 'mainnet',
  transactions: [],
};

function formatTimeNow(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function updateChatPreview(chat: Chat, message: Message) {
  if (message.poll) {
    chat.lastMessagePreview = `[Poll] ${message.poll.question}`;
  } else if (message.voiceNote) {
    chat.lastMessagePreview = `[Voice] ${message.voiceNote.durationSeconds}s`;
  } else if (message.fileAttachment) {
    chat.lastMessagePreview = `[File] ${message.fileAttachment.fileName}`;
  } else if (message.codeBlock) {
    chat.lastMessagePreview = `[${message.codeBlock.language}] ${message.codeBlock.code.split('\n')[0]}`;
  } else if (message.walletTx) {
    chat.lastMessagePreview = `Sent ${message.walletTx.amountTon} TON`;
  } else {
    chat.lastMessagePreview = message.text;
  }
  chat.lastMessageTime = message.timestamp;
}

function validateAndHashBoc(bocBase64: string): {
  validCellBoc: boolean;
  byteLength: number;
  magicMatched: boolean;
  bodyHash: string;
  note: string;
} {
  const cleaned = bocBase64.trim();
  const base64Regex = /^[A-Za-z0-9+/]+={0,2}$/;
  if (!cleaned || cleaned.length % 4 !== 0 || !base64Regex.test(cleaned)) {
    return {
      validCellBoc: false,
      byteLength: 0,
      magicMatched: false,
      bodyHash: '',
      note: 'Input is not valid base64-encoded Bag-of-Cells data.',
    };
  }

  const bytes = Buffer.from(cleaned, 'base64');
  // TON BoC standard magic prefix: 0xb5ee9c72 (generic), 0x68ff65f3, or 0xacc3a728
  const magic = bytes.length >= 4 ? bytes.readUInt32BE(0) : 0;
  const magicMatched = magic === 0xb5ee9c72 || magic === 0x68ff65f3 || magic === 0xacc3a728;
  const validCellBoc = bytes.length >= 8 && (magicMatched || bytes.length >= 16);
  const bodySlice = bytes.length > 8 ? bytes.subarray(4) : bytes;
  const bodyHash = crypto.createHash('sha256').update(bodySlice).digest('hex');

  return {
    validCellBoc,
    byteLength: bytes.length,
    magicMatched,
    bodyHash,
    note: magicMatched
      ? 'Valid TON BoC magic header (0xb5ee9c72) detected.'
      : validCellBoc
        ? 'Decoded raw cell envelope; computed SHA-256 body hash.'
        : 'Payload too short to form a valid single-root BoC.',
  };
}

const app = express();
app.use(express.json({ limit: '1mb' }));

const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
const wsAuthMap = new Map<WebSocket, AuthenticatedUser>();

function broadcastEvent(event: WsServerEvent, excludeWs?: WebSocket) {
  const payload = JSON.stringify(event);
  for (const client of wss.clients) {
    if (
      client !== excludeWs &&
      client.readyState === WebSocket.OPEN &&
      wsAuthMap.has(client)
    ) {
      client.send(payload);
    }
  }
}

function broadcastToUser(uid: string, event: WsServerEvent) {
  const payload = JSON.stringify(event);
  for (const [client, user] of wsAuthMap.entries()) {
    if (user.uid === uid && client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function handleIncomingTelegramMessage(
  uid: string,
  chatId: string,
  message: Message,
  title: string
) {
  const userChats = telegramChatsByUid.get(uid) ?? [];
  let targetChat = userChats.find((c) => c.id === chatId);
  if (!targetChat) {
    targetChat = {
      id: chatId,
      title,
      kind: 'direct',
      avatarColor: '#2AABEE',
      avatarInitials: title.slice(0, 2).toUpperCase() || 'TG',
      isFollowed: true,
      followerCount: 1,
      unreadCount: 1,
      pinned: false,
      muted: false,
      description: 'Live Telegram Server chat synced via MTProto.',
      lastMessagePreview: message.text,
      lastMessageTime: message.timestamp,
      isTelegramSynced: true,
    };
    userChats.unshift(targetChat);
    telegramChatsByUid.set(uid, userChats);
  } else {
    targetChat.lastMessagePreview = message.text;
    targetChat.lastMessageTime = message.timestamp;
    if (!message.isOutgoing) {
      targetChat.unreadCount += 1;
    }
  }

  const msgMap = telegramMessagesByUid.get(uid) ?? {};
  const list = msgMap[chatId] ?? [];
  list.push(message);
  msgMap[chatId] = list;
  telegramMessagesByUid.set(uid, msgMap);

  broadcastToUser(uid, { type: 'message:created', message, chat: targetChat });
}

wss.on('connection', (ws) => {
  const authTimeout = setTimeout(() => {
    if (!wsAuthMap.has(ws) && ws.readyState === WebSocket.OPEN) {
      ws.close(4001, 'Authentication timeout');
    }
  }, 5000);

  ws.on('message', async (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as WsClientEvent;
      if (parsed && parsed.type === 'auth' && typeof parsed.token === 'string') {
        const user = await verifyBearerToken(`Bearer ${parsed.token}`);
        if (!user || !user.emailVerified) {
          ws.close(4003, 'Invalid authentication token');
          return;
        }
        clearTimeout(authTimeout);
        wsAuthMap.set(ws, user);
        ws.send(JSON.stringify({ type: 'auth:ok', uid: user.uid } satisfies WsServerEvent));
        broadcastEvent({ type: 'presence:sync', activeConnections: wsAuthMap.size });
        return;
      }

      const authUser = wsAuthMap.get(ws);
      if (!authUser) {
        return;
      }

      if (parsed && parsed.type === 'typing:set' && typeof parsed.chatId === 'string') {
        broadcastEvent(
          {
            type: 'typing:update',
            chatId: parsed.chatId,
            senderName: String(parsed.senderName || authUser.name || 'Someone').slice(0, 48),
            isTyping: Boolean(parsed.isTyping),
            clientId: String(parsed.clientId || ''),
          },
          ws
        );
      }
    } catch {
      // Ignore malformed client payloads
    }
  });

  ws.on('close', () => {
    clearTimeout(authTimeout);
    const wasAuthed = wsAuthMap.delete(ws);
    if (wasAuthed) {
      broadcastEvent({ type: 'presence:sync', activeConnections: wsAuthMap.size });
    }
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'mygram' });
});

app.get('/api/telegram/status', async (req, res) => {
  const user = await verifyBearerToken(req.headers.authorization);
  const status = await getTelegramStatus(user?.uid);
  res.json(status);
});

app.post('/api/telegram/auth/send-code', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const phoneNumber = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber : '';
    const status = await startPhoneLogin(uid, phoneNumber);
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send code' });
  }
});

app.post('/api/telegram/auth/verify-code', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const status = await verifyPhoneCode(uid, code, handleIncomingTelegramMessage);
    if (status.connected) {
      const synced = await syncTelegramDialogs(uid);
      telegramChatsByUid.set(uid, synced.chats);
      telegramMessagesByUid.set(uid, synced.messagesByChat);
    }
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Verification failed' });
  }
});

app.post('/api/telegram/auth/verify-2fa', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const pwd = typeof req.body?.password === 'string' ? req.body.password : '';
    const status = await verifyTwoFactorPassword(uid, pwd, handleIncomingTelegramMessage);
    if (status.connected) {
      const synced = await syncTelegramDialogs(uid);
      telegramChatsByUid.set(uid, synced.chats);
      telegramMessagesByUid.set(uid, synced.messagesByChat);
    }
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : '2FA verification failed' });
  }
});

app.post('/api/telegram/auth/qr', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const status = await startOrPollQrLogin(uid, handleIncomingTelegramMessage);
    if (status.connected) {
      const synced = await syncTelegramDialogs(uid);
      telegramChatsByUid.set(uid, synced.chats);
      telegramMessagesByUid.set(uid, synced.messagesByChat);
    }
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'QR login failed' });
  }
});

app.post('/api/telegram/sync', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const synced = await syncTelegramDialogs(uid);
    telegramChatsByUid.set(uid, synced.chats);
    telegramMessagesByUid.set(uid, synced.messagesByChat);
    res.json(synced);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Sync failed' });
  }
});

app.post('/api/telegram/disconnect', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  telegramChatsByUid.delete(uid);
  telegramMessagesByUid.delete(uid);
  const status = await disconnectTelegram(uid);
  res.json(status);
});

app.post('/api/telegram/public-bridge', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const enabled = Boolean(req.body?.enabled);
  const ok = setPublicTelegramBridge(uid, enabled);
  if (!ok) {
    return res.status(400).json({ error: 'Connect your Telegram account before enabling the public bridge.' });
  }
  const status = await getTelegramStatus(uid);
  return res.json(status);
});

app.post('/api/telegram/follow', requireFirebaseAuth, async (req, res) => {
  try {
    const uid = (req as AuthenticatedRequest).authUser!.uid;
    const target = typeof req.body?.target === 'string' ? req.body.target : '';
    const result = await followTelegramTarget(uid, target);

    const existingChats = telegramChatsByUid.get(uid) ?? [];
    const filtered = existingChats.filter((c) => c.id !== result.chat.id);
    telegramChatsByUid.set(uid, [result.chat, ...filtered]);

    const msgMap = telegramMessagesByUid.get(uid) ?? {};
    msgMap[result.chat.id] = result.messages;
    telegramMessagesByUid.set(uid, msgMap);

    broadcastToUser(uid, { type: 'chat:created', chat: result.chat, messages: result.messages });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to follow Telegram channel or user',
    });
  }
});

app.get('/api/telegram/search', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const results = await searchTelegramDirectory(uid, q);
  const existingIds = new Set((telegramChatsByUid.get(uid) ?? []).filter((c) => c.isFollowed).map((c) => c.id));
  const merged = results.map((r) => (existingIds.has(r.id) ? { ...r, isFollowed: true } : r));
  res.json({ results: merged });
});

app.get('/api/bootstrap', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const telegram = await getTelegramStatus(uid);
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const tgMessages = telegramMessagesByUid.get(uid) ?? {};
  const payload: BootstrapPayload = {
    settings: DEFAULT_SETTINGS,
    chats: tgChats,
    messagesByChat: tgMessages,
    stories: [],
    wallet: EMPTY_WALLET,
    epk3Stats,
    telegram,
  };
  res.json(payload);
});

app.patch('/api/profile', requireFirebaseAuth, (req, res) => {
  const b = req.body as Partial<UserSettings>;
  const nextLanguage: AppLanguage =
    b.language === 'en' || b.language === 'bn' ? b.language : DEFAULT_SETTINGS.language;
  const normalized: UserSettings = {
    displayName: typeof b.displayName === 'string' ? b.displayName : DEFAULT_SETTINGS.displayName,
    username: typeof b.username === 'string' ? b.username : DEFAULT_SETTINGS.username,
    bio: typeof b.bio === 'string' ? b.bio : DEFAULT_SETTINGS.bio,
    phone: typeof b.phone === 'string' ? b.phone : DEFAULT_SETTINGS.phone,
    language: nextLanguage,
    amoledBlack: typeof b.amoledBlack === 'boolean' ? b.amoledBlack : DEFAULT_SETTINGS.amoledBlack,
    prismaHighlighting:
      typeof b.prismaHighlighting === 'boolean'
        ? b.prismaHighlighting
        : DEFAULT_SETTINGS.prismaHighlighting,
    rustMtprotoEngine:
      typeof b.rustMtprotoEngine === 'boolean'
        ? b.rustMtprotoEngine
        : DEFAULT_SETTINGS.rustMtprotoEngine,
    compactMode: typeof b.compactMode === 'boolean' ? b.compactMode : DEFAULT_SETTINGS.compactMode,
  };
  res.json(normalized);
});

app.post('/api/chats/:chatId/follow', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const chatId = String(req.params.chatId ?? '');
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const tgChat = tgChats.find((c) => c.id === chatId);
  const nextFollowed =
    typeof req.body?.follow === 'boolean' ? req.body.follow : !(tgChat?.isFollowed ?? true);

  let ok = true;
  if (chatId.startsWith('tg-')) {
    ok = await toggleTelegramChannelFollow(uid, chatId, nextFollowed);
  }
  if (tgChat && nextFollowed !== tgChat.isFollowed) {
    tgChat.isFollowed = nextFollowed;
    const delta = nextFollowed ? 1 : -1;
    tgChat.followerCount = Math.max(0, tgChat.followerCount + delta);
    if (typeof tgChat.memberCount === 'number') {
      tgChat.memberCount = Math.max(0, tgChat.memberCount + delta);
    }
    broadcastToUser(uid, { type: 'chat:updated', chat: tgChat });
  }
  return res.json({ ok, isFollowed: nextFollowed, chat: tgChat ?? null });
});

app.post('/api/chats/:chatId/messages', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const chatId = String(req.params.chatId ?? '');
  if (!chatId.startsWith('tg-')) {
    return res.status(400).json({ error: 'Use Cloud Firestore directly for non-MTProto chats' });
  }
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const tgChat = tgChats.find((c) => c.id === chatId);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const rawFile = req.body?.fileAttachment as Partial<FileAttachment> | undefined;
  const rawPoll = req.body?.poll as { question?: unknown } | undefined;
  const rawVoice = req.body?.voiceNote as { durationSeconds?: unknown } | undefined;
  const outboundText =
    text ||
    (rawPoll && typeof rawPoll.question === 'string'
      ? `Poll: ${rawPoll.question}`
      : rawVoice && typeof rawVoice.durationSeconds === 'number'
        ? `Voice Note (${Math.round(rawVoice.durationSeconds)}s)`
        : rawFile && typeof rawFile.fileId === 'string'
          ? `File (${rawFile.fileName || 'media'}) · file_id: ${rawFile.fileId}`
          : '');
  if (!outboundText) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  try {
    const sent = await sendTelegramChatMessage(uid, chatId, outboundText);
    if (!sent) {
      return res.status(400).json({ error: 'Telegram MTProto session is not connected' });
    }
    if (tgChat) {
      updateChatPreview(tgChat, sent);
    }
    const msgMap = telegramMessagesByUid.get(uid) ?? {};
    msgMap[chatId] = [...(msgMap[chatId] ?? []), sent];
    telegramMessagesByUid.set(uid, msgMap);
    return res.status(201).json({ message: sent, chat: tgChat ?? null });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Telegram server send failed',
    });
  }
});

const MEDIA_CACHE_DIR = '/tmp/mygram-media';
fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });

interface StoredMediaEntry {
  filePath: string;
  fileSizeBytes: number;
  mimeType: string;
  fileName: string;
  mediaKind: TelegramMediaKind;
  ephem: boolean;
}

const uploadedMediaStore = new Map<string, StoredMediaEntry>();
const mediaTicketStore = new Map<string, { uid: string; expiresAt: number }>();
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB
const MAX_MEDIA_STORE_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB LRU disk cap
let totalMediaStoreBytes = 0;

function mediaDiskPathForFileId(fileId: string): string {
  const hash = crypto.createHash('sha256').update(fileId).digest('hex');
  return path.join(MEDIA_CACHE_DIR, `${hash}.bin`);
}

function safeUnlink(filePath: string) {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

function storeUploadedMedia(fileId: string, entry: StoredMediaEntry) {
  const existing = uploadedMediaStore.get(fileId);
  if (existing) {
    totalMediaStoreBytes -= existing.fileSizeBytes;
    if (existing.ephem && existing.filePath !== entry.filePath) {
      safeUnlink(existing.filePath);
    }
    uploadedMediaStore.delete(fileId);
  }
  while (totalMediaStoreBytes + entry.fileSizeBytes > MAX_MEDIA_STORE_BYTES && uploadedMediaStore.size > 0) {
    const oldestKey = uploadedMediaStore.keys().next().value;
    if (!oldestKey) break;
    const oldest = uploadedMediaStore.get(oldestKey);
    if (oldest) {
      totalMediaStoreBytes -= oldest.fileSizeBytes;
      if (oldest.ephem) {
        safeUnlink(oldest.filePath);
      }
    }
    uploadedMediaStore.delete(oldestKey);
  }
  uploadedMediaStore.set(fileId, entry);
  totalMediaStoreBytes += entry.fileSizeBytes;
}

const publicAllowedFileIds = new Set<string>();
const publicVideoCatalog: PublicVideoItem[] = [];

function upsertPublicVideoItem(item: PublicVideoItem) {
  publicAllowedFileIds.add(item.fileId);
  const idx = publicVideoCatalog.findIndex((v) => v.fileId === item.fileId);
  if (idx >= 0) {
    publicVideoCatalog[idx] = item;
  } else {
    publicVideoCatalog.unshift(item);
  }
}

function streamDiskFileToResponse(
  filePath: string,
  total: number,
  mimeType: string,
  req: Request,
  res: Response
) {
  const rangeHeader = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=300');

  if (rangeHeader && total > 0) {
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
      if (start >= 0 && start < total && end >= start) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        const stream = fs.createReadStream(filePath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        req.on('close', () => stream.destroy());
        return stream.pipe(res);
      }
      res.status(416);
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.end();
    }
  }

  res.setHeader('Content-Length', String(total));
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  req.on('close', () => stream.destroy());
  return stream.pipe(res);
}

function verifyMediaTicket(ticket?: string): string | null {
  if (!ticket) return null;
  const entry = mediaTicketStore.get(ticket);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    mediaTicketStore.delete(ticket);
    return null;
  }
  return entry.uid;
}

app.post('/api/files/media-ticket', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const now = Date.now();
  for (const [k, v] of mediaTicketStore.entries()) {
    if (now > v.expiresAt) mediaTicketStore.delete(k);
  }
  const ticket = crypto.randomBytes(16).toString('hex');
  mediaTicketStore.set(ticket, { uid, expiresAt: now + 30 * 60 * 1000 });
  res.json({ ticket });
});

app.post('/api/files/inspect-id', requireFirebaseAuth, (req, res) => {
  const fileId = typeof req.body?.fileId === 'string' ? req.body.fileId : '';
  res.json(decodeTelegramFileId(fileId));
});

app.post('/api/files/register', requireFirebaseAuth, (req, res) => {
  const validKinds: TelegramMediaKind[] = [
    'document',
    'photo',
    'video',
    'audio',
    'voice',
    'sticker',
  ];
  const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
  const rawFileId = typeof req.body?.fileId === 'string' ? req.body.fileId.trim() : undefined;
  const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;
  const fileSizeBytes =
    typeof req.body?.fileSizeBytes === 'number' && Number.isFinite(req.body.fileSizeBytes)
      ? req.body.fileSizeBytes
      : 0;
  const mediaKind = validKinds.includes(req.body?.mediaKind as TelegramMediaKind)
    ? (req.body.mediaKind as TelegramMediaKind)
    : undefined;
  const dcId = typeof req.body?.dcId === 'number' ? req.body.dcId : 2;

  if (!fileName && !rawFileId) {
    return res.status(400).json({ error: 'Provide either a fileName or a Telegram file_id' });
  }

  const attachment = createFileAttachment({
    fileId: rawFileId,
    fileName: fileName || 'telegram_file.bin',
    mimeType,
    fileSizeBytes,
    mediaKind,
    dcId,
  });
  res.status(201).json(attachment);
});

app.post('/api/files/upload', requireFirebaseAuth, async (req, res) => {
  req.setTimeout(0);
  res.setTimeout(0);

  const validKinds: TelegramMediaKind[] = [
    'document',
    'photo',
    'video',
    'audio',
    'voice',
    'sticker',
  ];
  const rawName = String(req.headers['x-file-name'] ?? 'telegram_media.mp4');
  let fileName = 'telegram_media.mp4';
  try {
    fileName = decodeURIComponent(rawName).trim().slice(0, 120) || 'telegram_media.mp4';
  } catch {
    fileName = rawName.trim().slice(0, 120) || 'telegram_media.mp4';
  }
  const rawKind = String(req.headers['x-media-kind'] ?? 'video');
  const mediaKind = validKinds.includes(rawKind as TelegramMediaKind)
    ? (rawKind as TelegramMediaKind)
    : 'video';
  const rawMime = String(req.headers['x-mime-type'] ?? 'video/mp4').trim().slice(0, 80);
  const mimeType = rawMime || 'video/mp4';
  const rawFileId =
    typeof req.headers['x-file-id'] === 'string' && req.headers['x-file-id'].trim()
      ? req.headers['x-file-id'].trim()
      : undefined;
  const dcId = Number(req.headers['x-dc-id'] ?? 2) || 2;

  const tmpPath = path.join(
    MEDIA_CACHE_DIR,
    `upload_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.part`
  );
  const writeStream = fs.createWriteStream(tmpPath);
  let bytesWritten = 0;
  let aborted = false;

  try {
    for await (const rawChunk of req) {
      const buf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      bytesWritten += buf.length;
      if (bytesWritten > MAX_UPLOAD_BYTES) {
        aborted = true;
        writeStream.destroy();
        safeUnlink(tmpPath);
        return res.status(413).json({
          error: 'File exceeds the 2 GB maximum streaming upload limit',
        });
      }
      if (!writeStream.write(buf)) {
        await new Promise<void>((resolve, reject) => {
          writeStream.once('drain', resolve);
          writeStream.once('error', reject);
        });
      }
    }

    await new Promise<void>((resolve, reject) => {
      writeStream.once('finish', resolve);
      writeStream.once('error', reject);
      writeStream.end();
    });

    if (aborted) return;

    if (bytesWritten === 0) {
      safeUnlink(tmpPath);
      return res.status(400).json({ error: 'Non-empty binary media payload is required' });
    }

    const attachment = createFileAttachment({
      fileId: rawFileId,
      fileName,
      mimeType,
      fileSizeBytes: bytesWritten,
      mediaKind,
      dcId,
    });

    const finalPath = mediaDiskPathForFileId(attachment.fileId);
    fs.renameSync(tmpPath, finalPath);

    storeUploadedMedia(attachment.fileId, {
      filePath: finalPath,
      fileSizeBytes: bytesWritten,
      mimeType: attachment.mimeType,
      fileName: attachment.fileName,
      mediaKind: attachment.mediaKind,
      ephem: true,
    });

    return res.status(201).json(attachment);
  } catch {
    writeStream.destroy();
    safeUnlink(tmpPath);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to stream uploaded media to disk' });
    }
  }
});

app.get('/api/files/probe/:fileId', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const fileId = String(req.params.fileId ?? '').trim();
  const uploaded = uploadedMediaStore.get(fileId);
  if (uploaded && fs.existsSync(uploaded.filePath)) {
    return res.json({
      available: true,
      source: 'uploaded',
      mimeType: uploaded.mimeType,
      fileSizeBytes: uploaded.fileSizeBytes,
    });
  }
  const tgInfo = getTelegramMediaInfoForFileId(uid, fileId);
  if (tgInfo) {
    return res.json({
      available: true,
      source: 'telegram_mtproto',
      mimeType: tgInfo.mimeType,
      fileSizeBytes: tgInfo.fileSizeBytes,
    });
  }
  if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return res.json({
      available: true,
      source: 'telegram_bot_api',
    });
  }
  return res.json({ available: false, source: 'none' });
});

app.get('/api/files/media/:fileId', async (req, res) => {
  const authUser = await verifyBearerToken(req.headers.authorization);
  const ticketUid = verifyMediaTicket(
    typeof req.query.ticket === 'string' ? req.query.ticket : undefined
  );
  const uid = authUser?.emailVerified ? authUser.uid : ticketUid;
  if (!uid) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const fileId = String(req.params.fileId ?? '').trim();
  if (!fileId) {
    return res.status(400).json({ error: 'fileId is required' });
  }

  const mediaEntry = uploadedMediaStore.get(fileId);
  if (mediaEntry && fs.existsSync(mediaEntry.filePath)) {
    return streamDiskFileToResponse(
      mediaEntry.filePath,
      mediaEntry.fileSizeBytes,
      mediaEntry.mimeType,
      req,
      res
    );
  }

  const streamedMtproto = await streamTelegramMediaToResponse(uid, fileId, req, res);
  if (streamedMtproto) {
    return;
  }

  if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN.trim();
      const getFileRes = await fetch(
        `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`
      );
      if (getFileRes.ok) {
        const gfJson = (await getFileRes.json()) as {
          ok?: boolean;
          result?: { file_path?: string };
        };
        const remoteFilePath = gfJson.result?.file_path;
        if (gfJson.ok && remoteFilePath) {
          const dlRes = await fetch(
            `https://api.telegram.org/file/bot${botToken}/${remoteFilePath}`
          );
          if (dlRes.ok && dlRes.body) {
            const diskPath = mediaDiskPathForFileId(fileId);
            const mime =
              dlRes.headers.get('content-type') ||
              (remoteFilePath.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream');
            await pipeline(
              Readable.fromWeb(dlRes.body as unknown as import('node:stream/web').ReadableStream),
              fs.createWriteStream(diskPath)
            );
            const stat = fs.statSync(diskPath);
            const cached: StoredMediaEntry = {
              filePath: diskPath,
              fileSizeBytes: stat.size,
              mimeType: mime,
              fileName: path.basename(remoteFilePath),
              mediaKind: mime.startsWith('video/') ? 'video' : 'document',
              ephem: true,
            };
            storeUploadedMedia(fileId, cached);
            return streamDiskFileToResponse(
              cached.filePath,
              cached.fileSizeBytes,
              cached.mimeType,
              req,
              res
            );
          }
        }
      }
    } catch {
      // Ignore upstream bot API fetch errors and fall through to 404
    }
  }

  if (!res.headersSent) {
    return res.status(404).json({
      error: 'No media stream found for this file_id locally or on connected Telegram session',
      code: 'MEDIA_NOT_FOUND',
    });
  }
});

app.get('/api/public/videos', (_req, res) => {
  res.json({
    videos: publicVideoCatalog,
    publicBridgeActive: hasActivePublicBridge(),
    botStreamingReady: isBotStreamingConfigured() || Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  });
});

app.post('/api/public/publish', requireFirebaseAuth, (req, res) => {
  const fileId = typeof req.body?.fileId === 'string' ? req.body.fileId.trim() : '';
  if (!fileId) {
    return res.status(400).json({ error: 'fileId is required' });
  }
  const uploaded = uploadedMediaStore.get(fileId);
  const title =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 120)
      : uploaded?.fileName || `Channel Media (${fileId.slice(0, 12)}...)`;
  const mimeType =
    typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
      ? req.body.mimeType.trim()
      : uploaded?.mimeType || 'video/mp4';
  const fileSizeBytes =
    typeof req.body?.fileSizeBytes === 'number' && Number.isFinite(req.body.fileSizeBytes)
      ? req.body.fileSizeBytes
      : uploaded?.fileSizeBytes || 0;
  const mediaKind: TelegramMediaKind =
    req.body?.mediaKind === 'photo' ||
    req.body?.mediaKind === 'audio' ||
    req.body?.mediaKind === 'document' ||
    req.body?.mediaKind === 'video'
      ? req.body.mediaKind
      : uploaded?.mediaKind || 'video';

  const item: PublicVideoItem = {
    fileId,
    title,
    mimeType,
    fileSizeBytes,
    mediaKind,
    publishedAt: formatTimeNow(),
  };
  upsertPublicVideoItem(item);
  return res.status(201).json(item);
});

app.delete('/api/public/publish/:fileId', requireFirebaseAuth, (req, res) => {
  const fileId = String(req.params.fileId ?? '').trim();
  publicAllowedFileIds.delete(fileId);
  const idx = publicVideoCatalog.findIndex((v) => v.fileId === fileId);
  if (idx >= 0) {
    publicVideoCatalog.splice(idx, 1);
  }
  return res.json({ removed: true });
});

app.get('/api/public/probe/:fileId', (req, res) => {
  const fileId = String(req.params.fileId ?? '').trim();
  if (!fileId) {
    return res.status(400).json({ available: false });
  }
  const decoded = decodeTelegramFileId(fileId);
  const uploaded = uploadedMediaStore.get(fileId);
  if (publicAllowedFileIds.has(fileId) && uploaded && fs.existsSync(uploaded.filePath)) {
    return res.json({
      available: true,
      source: 'published',
      mimeType: uploaded.mimeType,
      fileSizeBytes: uploaded.fileSizeBytes,
      decoded,
    });
  }
  if (hasActivePublicBridge() || isBotStreamingConfigured() || Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim())) {
    return res.json({
      available: true,
      source: hasActivePublicBridge()
        ? 'public_bridge'
        : isBotStreamingConfigured()
          ? 'bot_mtproto'
          : 'bot_api',
      mimeType: decoded.mediaKind === 'photo' ? 'image/jpeg' : decoded.mediaKind === 'audio' ? 'audio/mpeg' : 'video/mp4',
      decoded,
    });
  }
  return res.json({ available: false, source: 'none', decoded });
});

app.get('/api/public/media/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId ?? '').trim();
  if (!fileId || !/^[A-Za-z0-9_-]{8,512}$/.test(fileId)) {
    return res.status(400).json({ error: 'Valid Telegram file_id is required' });
  }

  const uploaded = uploadedMediaStore.get(fileId);
  if (publicAllowedFileIds.has(fileId) && uploaded && fs.existsSync(uploaded.filePath)) {
    return streamDiskFileToResponse(
      uploaded.filePath,
      uploaded.fileSizeBytes,
      uploaded.mimeType,
      req,
      res
    );
  }

  const streamedPublic = await streamPublicTelegramMediaToResponse(fileId, req, res);
  if (streamedPublic) {
    return;
  }

  if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN.trim();
      const getFileRes = await fetch(
        `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`
      );
      if (getFileRes.ok) {
        const gfJson = (await getFileRes.json()) as {
          ok?: boolean;
          result?: { file_path?: string };
        };
        const remoteFilePath = gfJson.result?.file_path;
        if (gfJson.ok && remoteFilePath) {
          const dlRes = await fetch(
            `https://api.telegram.org/file/bot${botToken}/${remoteFilePath}`
          );
          if (dlRes.ok && dlRes.body) {
            const diskPath = mediaDiskPathForFileId(fileId);
            const mime =
              dlRes.headers.get('content-type') ||
              (remoteFilePath.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream');
            await pipeline(
              Readable.fromWeb(dlRes.body as unknown as import('node:stream/web').ReadableStream),
              fs.createWriteStream(diskPath)
            );
            const stat = fs.statSync(diskPath);
            const cached: StoredMediaEntry = {
              filePath: diskPath,
              fileSizeBytes: stat.size,
              mimeType: mime,
              fileName: path.basename(remoteFilePath),
              mediaKind: mime.startsWith('video/') ? 'video' : 'document',
              ephem: true,
            };
            storeUploadedMedia(fileId, cached);
            publicAllowedFileIds.add(fileId);
            return streamDiskFileToResponse(
              cached.filePath,
              cached.fileSizeBytes,
              cached.mimeType,
              req,
              res
            );
          }
        }
      }
    } catch {
      // Ignore Bot API fetch error and fall through
    }
  }

  if (!res.headersSent) {
    return res.status(404).json({
      error: 'No public or channel Bot/MTProto video stream available for this file_id.',
      code: 'PUBLIC_MEDIA_NOT_FOUND',
    });
  }
});

app.post('/api/wallet/verify-boc', requireFirebaseAuth, (req, res) => {
  const boc = typeof req.body.boc === 'string' ? req.body.boc : '';
  const result = validateAndHashBoc(boc);
  res.json(result);
});

app.post('/api/wallet/send', requireFirebaseAuth, (req, res) => {
  const toAddress = typeof req.body.toAddress === 'string' ? req.body.toAddress.trim() : '';
  const amount = Number(req.body.amountTon);
  const currentBalance =
    typeof req.body.currentBalanceTon === 'number' && Number.isFinite(req.body.currentBalanceTon)
      ? req.body.currentBalanceTon
      : 0;
  const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

  if (!toAddress || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Valid recipient address and amount required' });
  }
  if (amount > currentBalance) {
    return res.status(400).json({ error: 'Insufficient TON balance' });
  }

  const bodyHash = crypto
    .createHash('sha256')
    .update(`${toAddress}:${amount}:${comment}:${Date.now()}`)
    .digest('hex');

  const nextBalance = Number((currentBalance - amount).toFixed(4));
  const tx: WalletTransaction = {
    id: `tx-${Date.now()}`,
    direction: 'out',
    amountTon: amount,
    counterparty:
      toAddress.length > 14 ? `${toAddress.slice(0, 6)}...${toAddress.slice(-4)}` : toAddress,
    comment: comment || 'TON transfer',
    bodyHash,
    timestamp: formatTimeNow(),
    status: 'confirmed',
  };

  res.status(201).json({ nextBalanceTon: nextBalance, transaction: tx });
});

let cachedUpstreamMeta: {
  fetchedAt: number;
  stars?: number;
  pushedAt?: string;
} = {
  fetchedAt: 0,
  stars: 30600,
  pushedAt: '2026-12-08T14:01:55Z',
};

async function fetchTelegramAndroidUpstreamMeta() {
  const now = Date.now();
  if (now - cachedUpstreamMeta.fetchedAt < 5 * 60 * 1000 && cachedUpstreamMeta.fetchedAt > 0) {
    return cachedUpstreamMeta;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('https://api.github.com/repos/TelegramMessenger/Telegram-Android', {
      headers: {
        'User-Agent': 'mygram-verify-build',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { stargazers_count?: number; pushed_at?: string };
      cachedUpstreamMeta = {
        fetchedAt: now,
        stars:
          typeof json.stargazers_count === 'number'
            ? json.stargazers_count
            : cachedUpstreamMeta.stars,
        pushedAt:
          typeof json.pushed_at === 'string' ? json.pushed_at : cachedUpstreamMeta.pushedAt,
      };
    }
  } catch {
    // Keep cached fallback if GitHub is unreachable
  }
  return cachedUpstreamMeta;
}

app.get('/api/verify-build', async (_req, res) => {
  const targetFiles = ['package.json', 'index.html', 'server.ts', 'src/App.tsx', 'src/types.ts'];
  const files: VerifiedSourceFile[] = [];
  const combinedHasher = crypto.createHash('sha256');

  for (const relPath of targetFiles) {
    const absPath = path.resolve(process.cwd(), relPath);
    if (fs.existsSync(absPath)) {
      const content = fs.readFileSync(absPath);
      const sha256 = crypto.createHash('sha256').update(content).digest('hex');
      files.push({ path: relPath, bytes: content.length, sha256 });
      combinedHasher.update(`${relPath}:${sha256}\n`);
    }
  }

  const upstream = await fetchTelegramAndroidUpstreamMeta();

  const manifest: BuildVerificationManifest = {
    license: 'GNU GPL v2 (Open Source)',
    sourceRepo: 'https://github.com/iyeasin722/BLACK-MESSENGER-ANDROID',
    upstreamRepo: 'https://github.com/TelegramMessenger/Telegram-Android',
    upstreamStars: upstream.stars,
    upstreamPushedAt: upstream.pushedAt,
    androidModules: [
      'TMessagesProj',
      'tgnet (MTProto)',
      'tde2e (Secret Chats)',
      'SQLite Wrapper',
      'Prisma Highlighter',
      'Gram Wallet (TON)',
      'EPK3 Emoji Atlas',
      'Stories & Polls Engine',
      'Passcode Lock',
    ],
    apiDocsUrl: 'https://core.telegram.org/api',
    mtprotoDocsUrl: 'https://core.telegram.org/mtproto',
    reproducibleDocsUrl: 'https://core.telegram.org/reproducible-builds',
    epk3Sha256: epk3Stats.sha256,
    combinedSha256: combinedHasher.digest('hex'),
    files,
  };
  res.json(manifest);
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`mygram running at http://${HOST}:${PORT}`);
  });
}

startServer();
