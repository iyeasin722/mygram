import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  Chat,
  FileAttachment,
  Message,
  PollAttachment,
  PublicVideoItem,
  StoryItem,
  TelegramAccountInfo,
  UserSettings,
  VoiceAttachment,
  WalletState,
  WalletTransaction,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function signOutUser() {
  return signOut(auth);
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  return (cleaned || 'mygram_user').slice(0, 64);
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.trim();
  return (cleaned || 'mygram User').slice(0, 80);
}

function formatTimeNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function computeChatPreview(message: Pick<Message, 'text' | 'poll' | 'voiceNote' | 'fileAttachment' | 'codeBlock' | 'walletTx'>): string {
  if (message.poll) return `[Poll] ${message.poll.question}`.slice(0, 1000);
  if (message.voiceNote) return `[Voice] ${message.voiceNote.durationSeconds}s`;
  if (message.fileAttachment) return `[File] ${message.fileAttachment.fileName}`.slice(0, 1000);
  if (message.codeBlock) {
    return `[${message.codeBlock.language}] ${message.codeBlock.code.split('\n')[0]}`.slice(0, 1000);
  }
  if (message.walletTx) return `Sent ${message.walletTx.amountTon} TON`;
  return (message.text || '').slice(0, 1000);
}

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || `id-${Date.now()}`;
}

function buildChatRecord(uid: string, chat: Chat, orderMs: number, includeCreatedAt: boolean) {
  const safeId = sanitizeDocId(chat.id);
  const record: Record<string, unknown> = {
    uid,
    id: safeId,
    title: (chat.title || 'Chat').slice(0, 160),
    kind: chat.kind,
    avatarColor: (chat.avatarColor || '#2AABEE').slice(0, 32),
    avatarInitials: (chat.avatarInitials || 'CH').slice(0, 8),
    isFollowed: Boolean(chat.isFollowed),
    followerCount: Math.max(0, Math.min(100000000, Math.trunc(chat.followerCount || 0))),
    unreadCount: Math.max(0, Math.min(100000, Math.trunc(chat.unreadCount || 0))),
    pinned: Boolean(chat.pinned),
    muted: Boolean(chat.muted),
    description: (chat.description || '').slice(0, 500),
    lastMessagePreview: (chat.lastMessagePreview || '').slice(0, 1000),
    lastMessageTime: (chat.lastMessageTime || formatTimeNow()).slice(0, 64),
    isTelegramSynced: Boolean(chat.isTelegramSynced),
    orderMs: Math.max(0, Math.trunc(orderMs)),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    record.createdAt = serverTimestamp();
  }
  if (typeof chat.handle === 'string' && chat.handle) record.handle = chat.handle.slice(0, 100);
  if (typeof chat.online === 'boolean') record.online = chat.online;
  if (typeof chat.lastSeen === 'string' && chat.lastSeen) record.lastSeen = chat.lastSeen.slice(0, 64);
  if (typeof chat.memberCount === 'number' && Number.isFinite(chat.memberCount)) {
    record.memberCount = Math.max(0, Math.trunc(chat.memberCount));
  }
  if (typeof chat.verified === 'boolean') record.verified = chat.verified;
  if (typeof chat.selfDestructSeconds === 'number' && Number.isFinite(chat.selfDestructSeconds)) {
    record.selfDestructSeconds = Math.max(0, Math.min(86400, Math.trunc(chat.selfDestructSeconds)));
  }
  if (typeof chat.e2eFingerprint === 'string' && chat.e2eFingerprint) {
    record.e2eFingerprint = chat.e2eFingerprint.slice(0, 128);
  }
  if (typeof chat.broadcastLive === 'boolean') record.broadcastLive = chat.broadcastLive;
  if (typeof chat.broadcastListeners === 'number' && Number.isFinite(chat.broadcastListeners)) {
    record.broadcastListeners = Math.max(0, Math.trunc(chat.broadcastListeners));
  }
  if (typeof chat.pinnedMessageId === 'string' && chat.pinnedMessageId) {
    record.pinnedMessageId = chat.pinnedMessageId.slice(0, 128);
  }
  return record;
}

function sanitizeFileAttachment(att: FileAttachment): FileAttachment {
  return {
    fileId: String(att.fileId || '').slice(0, 512),
    fileUniqueId: String(att.fileUniqueId || '').slice(0, 128),
    fileName: String(att.fileName || 'file.bin').slice(0, 240),
    mimeType: String(att.mimeType || 'application/octet-stream').slice(0, 120),
    fileSizeBytes: Math.max(0, Math.trunc(Number(att.fileSizeBytes) || 0)),
    mediaKind: att.mediaKind || 'document',
    dcId: Math.max(0, Math.trunc(Number(att.dcId) || 2)),
  };
}

function sanitizePoll(poll: PollAttachment): PollAttachment {
  const cleaned: PollAttachment = {
    question: String(poll.question || '').slice(0, 200),
    options: (poll.options || []).slice(0, 10).map((o) => ({
      id: String(o.id),
      text: String(o.text).slice(0, 100),
      votes: Math.max(0, Math.trunc(Number(o.votes) || 0)),
      votedByMe: Boolean(o.votedByMe),
    })),
    totalVotes: Math.max(0, Math.trunc(Number(poll.totalVotes) || 0)),
  };
  if (typeof poll.closed === 'boolean') cleaned.closed = poll.closed;
  return cleaned;
}

function sanitizeVoiceNote(voice: VoiceAttachment): VoiceAttachment {
  return {
    durationSeconds: Math.max(1, Math.min(600, Math.trunc(Number(voice.durationSeconds) || 1))),
    waveform: (voice.waveform || []).slice(0, 48).map((v) => Math.max(0, Math.min(100, Math.trunc(Number(v) || 20)))),
  };
}

function buildMessageRecord(uid: string, msg: Message, orderMs: number, includeCreatedAt: boolean) {
  const safeId = sanitizeDocId(msg.id);
  const safeChatId = sanitizeDocId(msg.chatId);
  const record: Record<string, unknown> = {
    uid,
    id: safeId,
    chatId: safeChatId,
    senderId: (msg.senderId || 'me').slice(0, 128),
    senderName: (msg.senderName || 'User').slice(0, 120),
    text: (msg.text || '').slice(0, 16000),
    timestamp: (msg.timestamp || formatTimeNow()).slice(0, 64),
    isOutgoing: Boolean(msg.isOutgoing),
    status: msg.status || 'read',
    reactions: (msg.reactions || []).slice(0, 32).map((r) => ({
      emoji: String(r.emoji).slice(0, 16),
      count: Math.max(1, Math.trunc(Number(r.count) || 1)),
      reacted: Boolean(r.reacted),
    })),
    orderMs: Math.max(0, Math.trunc(orderMs)),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    record.createdAt = serverTimestamp();
  }
  if (typeof msg.senderClientId === 'string' && msg.senderClientId) {
    record.senderClientId = msg.senderClientId.slice(0, 128);
  }
  if (typeof msg.senderHandle === 'string' && msg.senderHandle) {
    record.senderHandle = msg.senderHandle.slice(0, 100);
  }
  if (typeof msg.edited === 'boolean') record.edited = msg.edited;
  if (typeof msg.replyToId === 'string' && msg.replyToId) {
    record.replyToId = msg.replyToId.slice(0, 128);
  }
  if (typeof msg.forwardedFrom === 'string' && msg.forwardedFrom) {
    record.forwardedFrom = msg.forwardedFrom.slice(0, 120);
  }
  if (typeof msg.pinned === 'boolean') record.pinned = msg.pinned;
  if (typeof msg.silent === 'boolean') record.silent = msg.silent;
  if (typeof msg.expiresAt === 'number' && Number.isFinite(msg.expiresAt) && msg.expiresAt >= 0) {
    record.expiresAt = Math.trunc(msg.expiresAt);
  }
  if (msg.codeBlock && msg.codeBlock.code) {
    record.codeBlock = {
      language: String(msg.codeBlock.language || 'text').slice(0, 40),
      code: String(msg.codeBlock.code).slice(0, 16000),
    };
  }
  if (msg.walletTx) {
    const wt: Record<string, string> = {
      amountTon: String(msg.walletTx.amountTon),
      toAddress: String(msg.walletTx.toAddress),
      bodyHash: String(msg.walletTx.bodyHash),
    };
    if (msg.walletTx.comment) wt.comment = String(msg.walletTx.comment);
    record.walletTx = wt;
  }
  if (msg.fileAttachment) {
    record.fileAttachment = sanitizeFileAttachment(msg.fileAttachment);
  }
  if (msg.poll) {
    record.poll = sanitizePoll(msg.poll);
  }
  if (msg.voiceNote) {
    record.voiceNote = sanitizeVoiceNote(msg.voiceNote);
  }
  return record;
}

function docToChat(data: Record<string, unknown>, id: string): Chat {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    title: typeof data.title === 'string' ? data.title : 'Chat',
    handle: typeof data.handle === 'string' ? data.handle : undefined,
    kind: (data.kind as Chat['kind']) || 'direct',
    avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : '#2AABEE',
    avatarInitials: typeof data.avatarInitials === 'string' ? data.avatarInitials : 'CH',
    online: typeof data.online === 'boolean' ? data.online : undefined,
    lastSeen: typeof data.lastSeen === 'string' ? data.lastSeen : undefined,
    memberCount: typeof data.memberCount === 'number' ? data.memberCount : undefined,
    isFollowed: Boolean(data.isFollowed),
    followerCount: typeof data.followerCount === 'number' ? data.followerCount : 0,
    unreadCount: typeof data.unreadCount === 'number' ? data.unreadCount : 0,
    pinned: Boolean(data.pinned),
    muted: Boolean(data.muted),
    verified: typeof data.verified === 'boolean' ? data.verified : undefined,
    description: typeof data.description === 'string' ? data.description : '',
    selfDestructSeconds:
      typeof data.selfDestructSeconds === 'number' ? data.selfDestructSeconds : undefined,
    e2eFingerprint:
      typeof data.e2eFingerprint === 'string' ? data.e2eFingerprint : undefined,
    broadcastLive: typeof data.broadcastLive === 'boolean' ? data.broadcastLive : undefined,
    broadcastListeners:
      typeof data.broadcastListeners === 'number' ? data.broadcastListeners : undefined,
    pinnedMessageId:
      typeof data.pinnedMessageId === 'string' ? data.pinnedMessageId : undefined,
    lastMessagePreview:
      typeof data.lastMessagePreview === 'string' ? data.lastMessagePreview : '',
    lastMessageTime: typeof data.lastMessageTime === 'string' ? data.lastMessageTime : '',
    isTelegramSynced:
      typeof data.isTelegramSynced === 'boolean' ? data.isTelegramSynced : undefined,
  };
}

function docToMessage(data: Record<string, unknown>, id: string): Message {
  return {
    id: typeof data.id === 'string' ? data.id : id,
    chatId: typeof data.chatId === 'string' ? data.chatId : '',
    senderId: typeof data.senderId === 'string' ? data.senderId : 'me',
    senderClientId:
      typeof data.senderClientId === 'string' ? data.senderClientId : undefined,
    senderName: typeof data.senderName === 'string' ? data.senderName : 'User',
    senderHandle: typeof data.senderHandle === 'string' ? data.senderHandle : undefined,
    text: typeof data.text === 'string' ? data.text : '',
    timestamp: typeof data.timestamp === 'string' ? data.timestamp : '',
    edited: typeof data.edited === 'boolean' ? data.edited : undefined,
    isOutgoing: Boolean(data.isOutgoing),
    status: (data.status as Message['status']) || 'read',
    replyToId: typeof data.replyToId === 'string' ? data.replyToId : undefined,
    forwardedFrom:
      typeof data.forwardedFrom === 'string' ? data.forwardedFrom : undefined,
    pinned: typeof data.pinned === 'boolean' ? data.pinned : undefined,
    silent: typeof data.silent === 'boolean' ? data.silent : undefined,
    codeBlock: data.codeBlock as Message['codeBlock'],
    walletTx: data.walletTx as Message['walletTx'],
    fileAttachment: data.fileAttachment as Message['fileAttachment'],
    poll: data.poll as Message['poll'],
    voiceNote: data.voiceNote as Message['voiceNote'],
    reactions: Array.isArray(data.reactions) ? (data.reactions as Message['reactions']) : [],
    expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
  };
}

export async function syncUserProfileOnLogin(
  user: User,
  defaults: UserSettings
): Promise<Partial<UserSettings>> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  let existingProfile: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) {
      existingProfile = snap.data();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = sanitizeDisplayName(
    (typeof existingProfile?.displayName === 'string' && existingProfile.displayName) ||
      user.displayName ||
      defaults.displayName
  );
  const username = sanitizeUsername(
    (typeof existingProfile?.username === 'string' && existingProfile.username) ||
      (user.email ? user.email.split('@')[0] : defaults.username)
  );
  const bio = String(existingProfile?.bio ?? defaults.bio).slice(0, 240);
  const language =
    existingProfile?.language === 'en' || existingProfile?.language === 'bn'
      ? existingProfile.language
      : defaults.language;

  if (!existingProfile) {
    try {
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName,
        username,
        bio,
        language,
        amoledBlack: defaults.amoledBlack,
        prismaHighlighting: defaults.prismaHighlighting,
        rustMtprotoEngine: defaults.rustMtprotoEngine,
        compactMode: defaults.compactMode,
        telegramLinked: false,
        telegramDcId: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: (user.email ?? '').slice(0, 160),
        phoneMasked: '',
        telegramUserId: '',
        telegramUsername: '',
        authProvider: 'google',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, privatePath);
    }
  }

  await ensureUserWorkspaceInitialized(user);

  return {
    displayName,
    username,
    bio,
    language,
    amoledBlack:
      typeof existingProfile?.amoledBlack === 'boolean'
        ? existingProfile.amoledBlack
        : defaults.amoledBlack,
    prismaHighlighting:
      typeof existingProfile?.prismaHighlighting === 'boolean'
        ? existingProfile.prismaHighlighting
        : defaults.prismaHighlighting,
    rustMtprotoEngine:
      typeof existingProfile?.rustMtprotoEngine === 'boolean'
        ? existingProfile.rustMtprotoEngine
        : defaults.rustMtprotoEngine,
    compactMode:
      typeof existingProfile?.compactMode === 'boolean'
        ? existingProfile.compactMode
        : defaults.compactMode,
  };
}

export async function ensureUserWorkspaceInitialized(user: User): Promise<void> {
  const savedChatPath = `users/${user.uid}/chats/chat-saved`;
  try {
    const savedSnap = await getDoc(doc(db, 'users', user.uid, 'chats', 'chat-saved'));
    if (!savedSnap.exists()) {
      const savedChat: Chat = {
        id: 'chat-saved',
        title: 'Saved Messages',
        kind: 'saved',
        avatarColor: '#2AABEE',
        avatarInitials: 'SM',
        isFollowed: true,
        followerCount: 1,
        unreadCount: 0,
        pinned: true,
        muted: false,
        description: 'Private cloud storage synced in real time with Cloud Firestore.',
        lastMessagePreview: 'Cloud storage ready',
        lastMessageTime: formatTimeNow(),
        isTelegramSynced: false,
      };
      await setDoc(
        doc(db, 'users', user.uid, 'chats', 'chat-saved'),
        buildChatRecord(user.uid, savedChat, Date.now(), true)
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, savedChatPath);
  }

  const walletPath = `users/${user.uid}/wallet/main`;
  try {
    const walletSnap = await getDoc(doc(db, 'users', user.uid, 'wallet', 'main'));
    if (!walletSnap.exists()) {
      await setDoc(doc(db, 'users', user.uid, 'wallet', 'main'), {
        uid: user.uid,
        address: '',
        balanceTon: 0,
        network: 'mainnet',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, walletPath);
  }
}

export async function saveUserPreferencesToFirestore(
  user: User,
  settings: UserSettings
): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: sanitizeDisplayName(settings.displayName),
      username: sanitizeUsername(settings.username),
      bio: settings.bio.slice(0, 240),
      language: settings.language,
      amoledBlack: settings.amoledBlack,
      prismaHighlighting: settings.prismaHighlighting,
      rustMtprotoEngine: settings.rustMtprotoEngine,
      compactMode: settings.compactMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function recordTelegramConnectionInFirestore(
  user: User,
  account: TelegramAccountInfo
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const sessionPath = `users/${user.uid}/telegramSessions/primary`;
  const safeDc = Math.max(0, Math.min(10, Math.trunc(account.dcId || 2)));

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      telegramLinked: true,
      telegramDcId: safeDc,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
      email: (user.email ?? '').slice(0, 160),
      phoneMasked: (account.phoneMasked ?? '').slice(0, 32),
      telegramUserId: account.id.slice(0, 64),
      telegramUsername: (account.username ?? '').slice(0, 64),
      authProvider: 'google+telegram',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privatePath);
  }

  let hasSessionDoc = false;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'));
    hasSessionDoc = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, sessionPath);
  }

  try {
    if (!hasSessionDoc) {
      await setDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        uid: user.uid,
        sessionId: 'primary',
        serverEndpoint: account.serverEndpoint.slice(0, 120) || '149.154.167.50:443',
        dcId: safeDc,
        authMethod: account.authMethod,
        status: 'connected',
        connectedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        serverEndpoint: account.serverEndpoint.slice(0, 120) || '149.154.167.50:443',
        dcId: safeDc,
        authMethod: account.authMethod,
        status: 'connected',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, hasSessionDoc ? OperationType.UPDATE : OperationType.CREATE, sessionPath);
  }
}

export async function recordTelegramDisconnectInFirestore(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const sessionPath = `users/${user.uid}/telegramSessions/primary`;

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      telegramLinked: false,
      telegramDcId: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'));
    if (snap.exists()) {
      await updateDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        status: 'disconnected',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, sessionPath);
  }
}

export function subscribeUserChats(
  uid: string,
  onChange: (chats: Chat[]) => void
): Unsubscribe {
  const path = `users/${uid}/chats`;
  const q = query(collection(db, 'users', uid, 'chats'), orderBy('orderMs', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => docToChat(d.data() as Record<string, unknown>, d.id));
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeChatMessages(
  uid: string,
  chatId: string,
  onChange: (messages: Message[]) => void
): Unsubscribe {
  const safeChatId = sanitizeDocId(chatId);
  const path = `users/${uid}/chats/${safeChatId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'chats', safeChatId, 'messages'),
    orderBy('orderMs', 'asc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => docToMessage(d.data() as Record<string, unknown>, d.id));
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserStories(
  uid: string,
  onChange: (stories: StoryItem[]) => void
): Unsubscribe {
  const path = `users/${uid}/stories`;
  const q = query(collection(db, 'users', uid, 'stories'), orderBy('orderMs', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: StoryItem[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          authorName: typeof data.authorName === 'string' ? data.authorName : 'User',
          authorInitials: typeof data.authorInitials === 'string' ? data.authorInitials : 'U',
          avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : '#2AABEE',
          text: typeof data.text === 'string' ? data.text : '',
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          viewed: Boolean(data.viewed),
        };
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeUserWallet(
  uid: string,
  onChange: (wallet: Omit<WalletState, 'transactions'>) => void
): Unsubscribe {
  const path = `users/${uid}/wallet/main`;
  return onSnapshot(
    doc(db, 'users', uid, 'wallet', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onChange({ address: '', balanceTon: 0, network: 'mainnet' });
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onChange({
        address: typeof data.address === 'string' ? data.address : '',
        balanceTon: typeof data.balanceTon === 'number' ? data.balanceTon : 0,
        network: data.network === 'testnet' ? 'testnet' : 'mainnet',
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeWalletTransactions(
  uid: string,
  onChange: (txs: WalletTransaction[]) => void
): Unsubscribe {
  const path = `users/${uid}/wallet/main/transactions`;
  const q = query(
    collection(db, 'users', uid, 'wallet', 'main', 'transactions'),
    orderBy('orderMs', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WalletTransaction[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          direction: data.direction === 'in' ? 'in' : 'out',
          amountTon: typeof data.amountTon === 'number' ? data.amountTon : 0,
          counterparty: typeof data.counterparty === 'string' ? data.counterparty : '',
          comment: typeof data.comment === 'string' ? data.comment : '',
          bodyHash: typeof data.bodyHash === 'string' ? data.bodyHash : '',
          timestamp: typeof data.timestamp === 'string' ? data.timestamp : '',
          status: data.status === 'pending' ? 'pending' : 'confirmed',
        };
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePublicVideos(
  onChange: (videos: PublicVideoItem[]) => void
): Unsubscribe {
  const path = 'publicVideos';
  const q = query(collection(db, 'publicVideos'), orderBy('orderMs', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PublicVideoItem[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          fileId: typeof data.fileId === 'string' ? data.fileId : d.id,
          title: typeof data.title === 'string' ? data.title : d.id,
          mimeType: typeof data.mimeType === 'string' ? data.mimeType : 'video/mp4',
          fileSizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : 0,
          mediaKind: (data.mediaKind as PublicVideoItem['mediaKind']) || 'video',
          publishedAt: typeof data.publishedAt === 'string' ? data.publishedAt : '',
        };
      });
      onChange(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createChatInFirestore(
  uid: string,
  chat: Chat,
  initialMessage?: Message
): Promise<void> {
  const safeId = sanitizeDocId(chat.id);
  const chatPath = `users/${uid}/chats/${safeId}`;
  const now = Date.now();
  try {
    await setDoc(doc(db, 'users', uid, 'chats', safeId), buildChatRecord(uid, chat, now, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, chatPath);
  }
  if (initialMessage) {
    const safeMsgId = sanitizeDocId(initialMessage.id);
    const msgPath = `${chatPath}/messages/${safeMsgId}`;
    try {
      await setDoc(
        doc(db, 'users', uid, 'chats', safeId, 'messages', safeMsgId),
        buildMessageRecord(uid, initialMessage, now, true)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }
  }
}

export async function upsertSyncedTelegramDialogInFirestore(
  uid: string,
  chat: Chat,
  messages: Message[],
  orderMs: number
): Promise<void> {
  const safeChatId = sanitizeDocId(chat.id);
  const chatPath = `users/${uid}/chats/${safeChatId}`;
  try {
    const chatRef = doc(db, 'users', uid, 'chats', safeChatId);
    const existing = await getDoc(chatRef);
    if (!existing.exists()) {
      await setDoc(chatRef, buildChatRecord(uid, { ...chat, isTelegramSynced: true }, orderMs, true));
    } else {
      await updateDoc(chatRef, {
        title: (chat.title || 'Telegram Chat').slice(0, 160),
        unreadCount: Math.max(0, Math.min(100000, Math.trunc(chat.unreadCount || 0))),
        lastMessagePreview: (chat.lastMessagePreview || '').slice(0, 1000),
        lastMessageTime: (chat.lastMessageTime || formatTimeNow()).slice(0, 64),
        isFollowed: Boolean(chat.isFollowed),
        followerCount: Math.max(0, Math.min(100000000, Math.trunc(chat.followerCount || 0))),
        orderMs: Math.max(0, Math.trunc(orderMs)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, chatPath);
  }

  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    const safeMsgId = sanitizeDocId(m.id);
    const msgRef = doc(db, 'users', uid, 'chats', safeChatId, 'messages', safeMsgId);
    const msgPath = `${chatPath}/messages/${safeMsgId}`;
    try {
      const snap = await getDoc(msgRef);
      if (!snap.exists()) {
        await setDoc(msgRef, buildMessageRecord(uid, m, orderMs + i, true));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, msgPath);
    }
  }
}

export async function updateChatInFirestore(
  uid: string,
  chatId: string,
  patch: Partial<Chat>
): Promise<void> {
  const safeId = sanitizeDocId(chatId);
  const chatPath = `users/${uid}/chats/${safeId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.title === 'string') updatePayload.title = patch.title.slice(0, 160);
  if (typeof patch.pinned === 'boolean') updatePayload.pinned = patch.pinned;
  if (typeof patch.muted === 'boolean') updatePayload.muted = patch.muted;
  if (typeof patch.unreadCount === 'number') {
    updatePayload.unreadCount = Math.max(0, Math.min(100000, Math.trunc(patch.unreadCount)));
  }
  if (typeof patch.isFollowed === 'boolean') updatePayload.isFollowed = patch.isFollowed;
  if (typeof patch.followerCount === 'number') {
    updatePayload.followerCount = Math.max(0, Math.min(100000000, Math.trunc(patch.followerCount)));
  }
  if (typeof patch.memberCount === 'number') {
    updatePayload.memberCount = Math.max(0, Math.trunc(patch.memberCount));
  }
  if (typeof patch.selfDestructSeconds === 'number') {
    updatePayload.selfDestructSeconds = Math.max(0, Math.min(86400, Math.trunc(patch.selfDestructSeconds)));
  }
  if (typeof patch.broadcastLive === 'boolean') updatePayload.broadcastLive = patch.broadcastLive;
  if (typeof patch.broadcastListeners === 'number') {
    updatePayload.broadcastListeners = Math.max(0, Math.trunc(patch.broadcastListeners));
  }
  if (typeof patch.pinnedMessageId === 'string') {
    updatePayload.pinnedMessageId = patch.pinnedMessageId.slice(0, 128);
  }
  if (typeof patch.lastMessagePreview === 'string') {
    updatePayload.lastMessagePreview = patch.lastMessagePreview.slice(0, 1000);
  }
  if (typeof patch.lastMessageTime === 'string') {
    updatePayload.lastMessageTime = patch.lastMessageTime.slice(0, 64);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'chats', safeId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chatPath);
  }
}

export async function sendMessageInFirestore(
  uid: string,
  chat: Chat,
  message: Message
): Promise<void> {
  const safeChatId = sanitizeDocId(chat.id);
  const safeMsgId = sanitizeDocId(message.id);
  const now = Date.now();
  const chatRef = doc(db, 'users', uid, 'chats', safeChatId);
  const msgRef = doc(db, 'users', uid, 'chats', safeChatId, 'messages', safeMsgId);
  const chatPath = `users/${uid}/chats/${safeChatId}`;
  const msgPath = `${chatPath}/messages/${safeMsgId}`;

  try {
    const existingChat = await getDoc(chatRef);
    if (!existingChat.exists()) {
      await setDoc(chatRef, buildChatRecord(uid, chat, now, true));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, chatPath);
  }

  try {
    await setDoc(msgRef, buildMessageRecord(uid, message, now, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }

  try {
    await updateDoc(chatRef, {
      lastMessagePreview: computeChatPreview(message),
      lastMessageTime: (message.timestamp || formatTimeNow()).slice(0, 64),
      orderMs: now,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, chatPath);
  }
}

export async function updateMessageInFirestore(
  uid: string,
  chatId: string,
  messageId: string,
  patch: Partial<Pick<Message, 'text' | 'edited' | 'pinned' | 'reactions' | 'poll' | 'status'>>,
  isLastMessagePreview?: { preview: string; time: string }
): Promise<void> {
  const safeChatId = sanitizeDocId(chatId);
  const safeMsgId = sanitizeDocId(messageId);
  const msgPath = `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.text === 'string') updatePayload.text = patch.text.slice(0, 16000);
  if (typeof patch.edited === 'boolean') updatePayload.edited = patch.edited;
  if (typeof patch.pinned === 'boolean') updatePayload.pinned = patch.pinned;
  if (typeof patch.status === 'string') updatePayload.status = patch.status;
  if (Array.isArray(patch.reactions)) {
    updatePayload.reactions = patch.reactions.slice(0, 32).map((r) => ({
      emoji: String(r.emoji).slice(0, 16),
      count: Math.max(1, Math.trunc(Number(r.count) || 1)),
      reacted: Boolean(r.reacted),
    }));
  }
  if (patch.poll) {
    updatePayload.poll = sanitizePoll(patch.poll);
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'chats', safeChatId, 'messages', safeMsgId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, msgPath);
  }

  if (isLastMessagePreview) {
    const chatPath = `users/${uid}/chats/${safeChatId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'chats', safeChatId), {
        lastMessagePreview: isLastMessagePreview.preview.slice(0, 1000),
        lastMessageTime: isLastMessagePreview.time.slice(0, 64),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, chatPath);
    }
  }
}

export async function deleteMessageInFirestore(
  uid: string,
  chatId: string,
  messageId: string,
  nextPreview?: string
): Promise<void> {
  const safeChatId = sanitizeDocId(chatId);
  const safeMsgId = sanitizeDocId(messageId);
  const msgPath = `users/${uid}/chats/${safeChatId}/messages/${safeMsgId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'chats', safeChatId, 'messages', safeMsgId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, msgPath);
  }

  if (typeof nextPreview === 'string') {
    const chatPath = `users/${uid}/chats/${safeChatId}`;
    try {
      await updateDoc(doc(db, 'users', uid, 'chats', safeChatId), {
        lastMessagePreview: nextPreview.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, chatPath);
    }
  }
}

export async function addStoryInFirestore(uid: string, story: StoryItem): Promise<void> {
  const safeId = sanitizeDocId(story.id);
  const path = `users/${uid}/stories/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'stories', safeId), {
      uid,
      id: safeId,
      authorName: story.authorName.slice(0, 80),
      authorInitials: story.authorInitials.slice(0, 8),
      avatarColor: story.avatarColor.slice(0, 32),
      text: story.text.slice(0, 280),
      createdAt: story.createdAt.slice(0, 64),
      viewed: Boolean(story.viewed),
      orderMs: Date.now(),
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWalletAddressInFirestore(
  uid: string,
  address: string,
  network: 'mainnet' | 'testnet'
): Promise<void> {
  const path = `users/${uid}/wallet/main`;
  try {
    await updateDoc(doc(db, 'users', uid, 'wallet', 'main'), {
      address: address.trim().slice(0, 128),
      network,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordWalletTransactionInFirestore(
  uid: string,
  nextBalanceTon: number,
  tx: WalletTransaction
): Promise<void> {
  const walletPath = `users/${uid}/wallet/main`;
  const safeTxId = sanitizeDocId(tx.id);
  const txPath = `${walletPath}/transactions/${safeTxId}`;

  try {
    await updateDoc(doc(db, 'users', uid, 'wallet', 'main'), {
      balanceTon: Math.max(0, Number(nextBalanceTon.toFixed(4))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, walletPath);
  }

  try {
    await setDoc(doc(db, 'users', uid, 'wallet', 'main', 'transactions', safeTxId), {
      uid,
      id: safeTxId,
      direction: tx.direction,
      amountTon: tx.amountTon,
      counterparty: tx.counterparty.slice(0, 128),
      comment: tx.comment.slice(0, 240),
      bodyHash: tx.bodyHash.slice(0, 128),
      timestamp: tx.timestamp.slice(0, 64),
      status: tx.status,
      orderMs: Date.now(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, txPath);
  }
}

export async function publishPublicVideoInFirestore(
  uid: string,
  item: PublicVideoItem
): Promise<void> {
  const safeFileId = item.fileId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 512);
  if (safeFileId.length < 8) return;
  const path = `publicVideos/${safeFileId}`;
  const docRef = doc(db, 'publicVideos', safeFileId);
  let exists = false;
  try {
    const snap = await getDoc(docRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  try {
    if (!exists) {
      await setDoc(docRef, {
        fileId: safeFileId,
        ownerUid: uid,
        title: (item.title || 'Channel Video').slice(0, 160),
        mimeType: (item.mimeType || 'video/mp4').slice(0, 80),
        fileSizeBytes: Math.max(0, Math.trunc(Number(item.fileSizeBytes) || 0)),
        mediaKind: item.mediaKind || 'video',
        publishedAt: (item.publishedAt || formatTimeNow()).slice(0, 64),
        orderMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        title: (item.title || 'Channel Video').slice(0, 160),
        mimeType: (item.mimeType || 'video/mp4').slice(0, 80),
        fileSizeBytes: Math.max(0, Math.trunc(Number(item.fileSizeBytes) || 0)),
        mediaKind: item.mediaKind || 'video',
        publishedAt: (item.publishedAt || formatTimeNow()).slice(0, 64),
        orderMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}
