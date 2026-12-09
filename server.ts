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
  getTelegramMediaInfoForFileId,
  getTelegramStatus,
  hasActivePublicBridge,
  isBotStreamingConfigured,
  sendTelegramChatMessage,
  setPublicTelegramBridge,
  startOrPollQrLogin,
  startPhoneLogin,
  streamPublicTelegramMediaToResponse,
  streamTelegramMediaToResponse,
  syncTelegramDialogs,
  verifyPhoneCode,
  verifyTwoFactorPassword,
} from './server/telegramService.ts';
import {
  createFileAttachment,
  decodeTelegramFileId,
  encodeTelegramFileId,
} from './server/telegramFileId.ts';
import type {
  AppLanguage,
  BootstrapPayload,
  BuildVerificationManifest,
  Chat,
  Epk3PackStats,
  FileAttachment,
  Message,
  PollAttachment,
  PublicVideoItem,
  StoryItem,
  TelegramMediaKind,
  UserSettings,
  VerifiedSourceFile,
  VoiceAttachment,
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

let settings: UserSettings = {
  displayName: 'Yasin Ahmed',
  username: 'iyeasin',
  bio: 'Building mygram — fast, pitch-black, encrypted messaging.',
  phone: '+880 1711-000420',
  language: 'bn',
  amoledBlack: true,
  prismaHighlighting: true,
  rustMtprotoEngine: true,
  compactMode: false,
};

let wallet: WalletState = {
  address: 'UQBk4M9fQ8mW7vL2xK9pR3zN6yT1cV8jD5hA0sE4gF2wBmXr',
  balanceTon: 48.62,
  network: 'mainnet',
  transactions: [
    {
      id: 'tx-101',
      direction: 'in',
      amountTon: 25.0,
      counterparty: 'UQDr9K...7vMp',
      comment: 'mygram bounty settlement',
      bodyHash: 'f4c9a12b8e0d41e39a76c1b8e93f012a4d5c6e7f8a9b0c1d2e3f4a5b6c7d8e9f',
      timestamp: 'Yesterday, 19:42',
      status: 'confirmed',
    },
    {
      id: 'tx-102',
      direction: 'out',
      amountTon: 4.5,
      counterparty: 'UQCx2P...9nQa',
      comment: 'Sticker pack creator tip',
      bodyHash: '8a31d0e7c4b29f106e85a3d7c2f94b0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d',
      timestamp: 'Today, 08:15',
      status: 'confirmed',
    },
  ],
};

const chats: Chat[] = [
  {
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
    description: 'Private cloud storage for code snippets, notes, and BoC payloads.',
    lastMessagePreview: 'Prisma syntax highlighting & EPK3 pack notes',
    lastMessageTime: '09:12',
  },
  {
    id: 'chat-core',
    title: 'mygram Core',
    handle: '@mygram_dev',
    kind: 'group',
    avatarColor: '#1E293B',
    avatarInitials: 'MG',
    memberCount: 14,
    isFollowed: true,
    followerCount: 14,
    unreadCount: 2,
    pinned: true,
    muted: false,
    verified: true,
    description: 'Core engineering channel for mygram Android & Web.',
    broadcastLive: true,
    broadcastListeners: 6,
    pinnedMessageId: 'm-5',
    lastMessagePreview: 'Rust MTProto engine session check passed',
    lastMessageTime: '09:04',
  },
  {
    id: 'chat-secret',
    title: 'Amina Rahman',
    handle: '@amina_r',
    kind: 'secret',
    avatarColor: '#10B981',
    avatarInitials: 'AR',
    online: true,
    isFollowed: true,
    followerCount: 128,
    unreadCount: 1,
    pinned: false,
    muted: false,
    description: 'End-to-end encrypted secret chat backed by tde2e key exchange.',
    selfDestructSeconds: 30,
    e2eFingerprint: '7E92 A41C 09F8 B32D 5510 E64B 8A19 C304',
    lastMessagePreview: 'Verified the key fingerprint on both devices.',
    lastMessageTime: '08:48',
  },
  {
    id: 'chat-releases',
    title: 'Nightly Releases & Changelog',
    handle: '@black_releases',
    kind: 'channel',
    avatarColor: '#6366F1',
    avatarInitials: 'NR',
    memberCount: 4820,
    isFollowed: true,
    followerCount: 4820,
    unreadCount: 0,
    pinned: false,
    muted: true,
    verified: true,
    description: 'Automated release notes, EPK3 pack builds, and VoIP broadcast updates.',
    lastMessagePreview: 'EPK3 v3 pack reduced to 3.49 MB (-23.3%)',
    lastMessageTime: 'Yesterday',
  },
  {
    id: 'chat-ton',
    title: 'Gram Wallet Hub',
    handle: '@gram_wallet',
    kind: 'direct',
    avatarColor: '#0EA5E9',
    avatarInitials: 'GW',
    online: true,
    isFollowed: true,
    followerCount: 942,
    unreadCount: 0,
    pinned: false,
    muted: false,
    verified: true,
    description: 'TON Connect cell validation & transaction body hash assistant.',
    lastMessagePreview: 'BoC envelope verified: 48.62 TON available',
    lastMessageTime: 'Yesterday',
  },
  {
    id: 'chat-api',
    title: 'Telegram Developers API',
    handle: '@telegram_api',
    kind: 'channel',
    avatarColor: '#0284C7',
    avatarInitials: 'TD',
    memberCount: 12450,
    isFollowed: false,
    followerCount: 12450,
    unreadCount: 0,
    pinned: false,
    muted: false,
    verified: true,
    description: 'Official MTProto layer updates, Bot API releases, and open-source SDK notes.',
    lastMessagePreview: 'Layer 195 schema & reproducible build checklist published',
    lastMessageTime: 'Yesterday',
  },
  {
    id: 'chat-ton-feed',
    title: 'TON Ecosystem Pulse',
    handle: '@ton_pulse',
    kind: 'channel',
    avatarColor: '#8B5CF6',
    avatarInitials: 'TP',
    memberCount: 6310,
    isFollowed: false,
    followerCount: 6310,
    unreadCount: 0,
    pinned: false,
    muted: false,
    verified: true,
    description: 'Real-time TON validator metrics, Wallet Connect updates, and community grants.',
    lastMessagePreview: 'TON Connect v2 proof signing spec updated',
    lastMessageTime: 'Yesterday',
  },
];

const messagesByChat: Record<string, Message[]> = {
  'chat-saved': [
    {
      id: 'm-1',
      chatId: 'chat-saved',
      senderId: 'me',
      senderName: 'Yasin Ahmed',
      text: 'Pinned the EPK3 emoji reconstruction spec for quick reference. All 3,606 emojis decode at 64x64 with zero quality gate failures.',
      timestamp: '09:10',
      isOutgoing: true,
      status: 'read',
      reactions: [{ emoji: '⚡', count: 1, reacted: true }],
    },
    {
      id: 'm-2',
      chatId: 'chat-saved',
      senderId: 'me',
      senderName: 'Yasin Ahmed',
      text: 'Gram Wallet BoC body hash helper (ported from gram-wallet Rust crate):',
      timestamp: '09:12',
      isOutgoing: true,
      status: 'read',
      codeBlock: {
        language: 'rust',
        code: `pub fn message_body_hash(boc: String) -> Result<String> {
    let message = checked(Msg::<TonCell>::from_boc(checked(STANDARD.decode(boc))?))?;
    Ok(STANDARD.encode(checked(message.body.value.cell_hash())?.as_slice()))
}`,
      },
      reactions: [],
    },
  ],
  'chat-core': [
    {
      id: 'm-3',
      chatId: 'chat-core',
      senderId: 'u-tariq',
      senderName: 'Tariq Hasan',
      senderHandle: '@tariq_cpp',
      text: 'Just finished tuning `tgnet` engine mode with Rust MTProto sessions. Stalled racer rotation cuts reconnect latency dramatically.',
      timestamp: '08:51',
      isOutgoing: false,
      status: 'read',
      reactions: [{ emoji: '🔥', count: 4, reacted: true }],
    },
    {
      id: 'm-4',
      chatId: 'chat-core',
      senderId: 'u-nadia',
      senderName: 'Nadia Karim',
      senderHandle: '@nadia_ui',
      text: 'Added Prisma syntax highlighting support for C++, Rust, TypeScript, and Kotlin code blocks inside chat bubbles:',
      timestamp: '09:02',
      isOutgoing: false,
      status: 'read',
      codeBlock: {
        language: 'cpp',
        code: `TokenList tokens = highlighter.tokenize(source, "rust");
// Safe to call concurrently across render threads
for (const auto& group : highlighter.languageGroups()) {
    registerLanguage(group.id, group.name);
}`,
      },
      reactions: [{ emoji: '👏', count: 3, reacted: false }],
    },
    {
      id: 'm-5',
      chatId: 'chat-core',
      senderId: 'u-tariq',
      senderName: 'Tariq Hasan',
      senderHandle: '@tariq_cpp',
      text: 'Rust MTProto engine session check passed — group voice broadcast stage is live if anyone wants to test audio sync.',
      timestamp: '09:04',
      isOutgoing: false,
      status: 'read',
      pinned: true,
      reactions: [],
    },
    {
      id: 'm-13',
      chatId: 'chat-core',
      senderId: 'u-nadia',
      senderName: 'Nadia Karim',
      senderHandle: '@nadia_ui',
      text: 'Which Telegram-Android module should we benchmark next in mygram?',
      timestamp: '09:06',
      isOutgoing: false,
      status: 'read',
      poll: {
        question: 'Next Telegram-Android module to benchmark?',
        totalVotes: 29,
        options: [
          { id: 'opt-1', text: 'tgnet (MTProto Transport)', votes: 14, votedByMe: true },
          { id: 'opt-2', text: 'tde2e (Secret Chat Crypto)', votes: 9, votedByMe: false },
          { id: 'opt-3', text: 'Stories & VoIP Opus Stream', votes: 6, votedByMe: false },
        ],
      },
      reactions: [{ emoji: '🚀', count: 5, reacted: false }],
    },
    {
      id: 'm-14',
      chatId: 'chat-core',
      senderId: 'u-tariq',
      senderName: 'Tariq Hasan',
      senderHandle: '@tariq_cpp',
      text: '',
      timestamp: '09:08',
      isOutgoing: false,
      status: 'read',
      voiceNote: {
        durationSeconds: 12,
        waveform: [18, 42, 76, 54, 88, 65, 34, 72, 95, 62, 48, 82, 58, 39, 71, 84, 52, 28, 64, 46, 32, 22],
      },
      reactions: [],
    },
    (() => {
      const demoPath = path.resolve(process.cwd(), 'server/assets/mygram_demo.mp4');
      const demoBytes = fs.existsSync(demoPath) ? fs.readFileSync(demoPath).length : 31900;
      const ids = encodeTelegramFileId({
        mediaKind: 'video',
        dcId: 2,
        mediaId: 7719283746152435n,
        accessHash: -1298374651928374n,
      });
      return {
        id: 'm-15',
        chatId: 'chat-core',
        senderId: 'u-nadia',
        senderName: 'Nadia Karim',
        senderHandle: '@nadia_ui',
        text: 'Telegram file_id video preview clip ready — click Show Video or Inspect file_id.',
        timestamp: '09:11',
        isOutgoing: false,
        status: 'read' as const,
        fileAttachment: {
          fileId: ids.fileId,
          fileUniqueId: ids.fileUniqueId,
          fileName: 'mygram_mtproto_demo.mp4',
          mimeType: 'video/mp4',
          fileSizeBytes: demoBytes,
          mediaKind: 'video' as const,
          dcId: 2,
        },
        reactions: [{ emoji: '🎬', count: 6, reacted: true }],
      };
    })(),
  ],
  'chat-secret': [
    {
      id: 'm-6',
      chatId: 'chat-secret',
      senderId: 'u-amina',
      senderName: 'Amina Rahman',
      senderHandle: '@amina_r',
      text: 'Switched to tde2e secret chat with 30s self-destruct timer enabled.',
      timestamp: '08:45',
      isOutgoing: false,
      status: 'read',
      reactions: [],
    },
    {
      id: 'm-7',
      chatId: 'chat-secret',
      senderId: 'me',
      senderName: 'Yasin Ahmed',
      text: 'Fingerprint matches `7E92 A41C 09F8 B32D`. Ready to share deployment keys.',
      timestamp: '08:47',
      isOutgoing: true,
      status: 'read',
      reactions: [],
    },
    {
      id: 'm-8',
      chatId: 'chat-secret',
      senderId: 'u-amina',
      senderName: 'Amina Rahman',
      senderHandle: '@amina_r',
      text: 'Verified the key fingerprint on both devices.',
      timestamp: '08:48',
      isOutgoing: false,
      status: 'read',
      reactions: [{ emoji: '🔒', count: 1, reacted: true }],
    },
  ],
  'chat-releases': [
    {
      id: 'm-9',
      chatId: 'chat-releases',
      senderId: 'ch-releases',
      senderName: 'Nightly Releases & Changelog',
      text: 'EPK3 v3 pack reduced to 3.49 MB (-23.3% vs original 4.55 MB). Includes 3,606 verified emojis, 363 internal masks, and 149 DEFLATE-compressed palettes.',
      timestamp: 'Yesterday',
      isOutgoing: false,
      status: 'read',
      fileAttachment: (() => {
        const ids = encodeTelegramFileId({
          mediaKind: 'document',
          dcId: 2,
          mediaId: 5318492018472910421n,
          accessHash: -4920184729104218831n,
        });
        return {
          fileId: ids.fileId,
          fileUniqueId: ids.fileUniqueId,
          fileName: 'epk3_v3_emoji_atlas.pack',
          mimeType: 'application/octet-stream',
          fileSizeBytes: 3492338,
          mediaKind: 'document',
          dcId: 2,
        };
      })(),
      reactions: [{ emoji: '🚀', count: 142, reacted: true }],
    },
  ],
  'chat-ton': [
    {
      id: 'm-10',
      chatId: 'chat-ton',
      senderId: 'bot-gram',
      senderName: 'Gram Wallet Hub',
      text: 'Connected to TON Mainnet. Send or inspect any Bag-of-Cells (BoC) payload using the Gram Wallet drawer.',
      timestamp: 'Yesterday',
      isOutgoing: false,
      status: 'read',
      walletTx: {
        amountTon: '25.00',
        toAddress: 'UQBk4M9fQ8mW7vL2xK9pR3zN6yT1cV8jD5hA0sE4gF2wBmXr',
        bodyHash: 'f4c9a12b8e0d41e39a76c1b8e93f012a4d5c6e7f8a9b0c1d2e3f4a5b6c7d8e9f',
        comment: 'mygram bounty settlement',
      },
      reactions: [],
    },
  ],
  'chat-api': [
    {
      id: 'm-11',
      chatId: 'chat-api',
      senderId: 'ch-api',
      senderName: 'Telegram Developers API',
      text: 'Welcome to the Telegram Developers API channel. Follow to receive live schema updates and open-source build notices.',
      timestamp: 'Yesterday',
      isOutgoing: false,
      status: 'read',
      reactions: [{ emoji: '⚡', count: 312, reacted: false }],
    },
  ],
  'chat-ton-feed': [
    {
      id: 'm-12',
      chatId: 'chat-ton-feed',
      senderId: 'ch-ton',
      senderName: 'TON Ecosystem Pulse',
      text: 'TON Connect v2 proof signing spec updated with deterministic BoC cell validation.',
      timestamp: 'Yesterday',
      isOutgoing: false,
      status: 'read',
      reactions: [{ emoji: '💎', count: 184, reacted: false }],
    },
  ],
};

const stories: StoryItem[] = [
  {
    id: 'st-1',
    authorName: 'Tariq Hasan',
    authorInitials: 'TH',
    avatarColor: '#2AABEE',
    text: 'Synced Telegram-Android TMessagesProj + tgnet transport layer on mygram.',
    createdAt: '08:50',
    viewed: false,
  },
  {
    id: 'st-2',
    authorName: 'Nadia Karim',
    authorInitials: 'NK',
    avatarColor: '#6366F1',
    text: 'Prisma syntax highlighting + AMOLED black theme looks crisp on mobile.',
    createdAt: '09:01',
    viewed: false,
  },
  {
    id: 'st-3',
    authorName: 'Amina Rahman',
    authorInitials: 'AR',
    avatarColor: '#10B981',
    text: 'tde2e secret chat fingerprint verification + 4-digit Passcode Lock active.',
    createdAt: '09:10',
    viewed: true,
  },
];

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

app.get('/api/bootstrap', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const telegram = await getTelegramStatus(uid);
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const tgMessages = telegramMessagesByUid.get(uid) ?? {};
  const payload: BootstrapPayload = {
    settings,
    chats: [...tgChats, ...chats],
    messagesByChat: { ...messagesByChat, ...tgMessages },
    stories,
    wallet,
    epk3Stats,
    telegram,
  };
  res.json(payload);
});

app.post('/api/stories', requireFirebaseAuth, (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 280) : '';
  if (!text) {
    return res.status(400).json({ error: 'Story text is required' });
  }
  const user = (req as AuthenticatedRequest).authUser!;
  const authorName =
    typeof req.body?.authorName === 'string' && req.body.authorName.trim()
      ? req.body.authorName.trim().slice(0, 48)
      : settings.displayName || user.name || 'mygram User';
  const words = authorName.split(/\s+/).filter(Boolean);
  const authorInitials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : authorName.slice(0, 2).toUpperCase();
  const palette = ['#2AABEE', '#10B981', '#6366F1', '#F59E0B', '#EC4899'];
  const story: StoryItem = {
    id: `st-${Date.now()}`,
    authorName,
    authorInitials,
    avatarColor: palette[stories.length % palette.length],
    text,
    createdAt: formatTimeNow(),
    viewed: false,
  };
  stories.unshift(story);
  broadcastEvent({ type: 'story:created', story });
  return res.status(201).json(story);
});

app.patch('/api/profile', requireFirebaseAuth, (req, res) => {
  const b = req.body as Partial<UserSettings>;
  const nextLanguage: AppLanguage =
    b.language === 'en' || b.language === 'bn' ? b.language : settings.language;
  settings = {
    displayName: typeof b.displayName === 'string' ? b.displayName : settings.displayName,
    username: typeof b.username === 'string' ? b.username : settings.username,
    bio: typeof b.bio === 'string' ? b.bio : settings.bio,
    phone: typeof b.phone === 'string' ? b.phone : settings.phone,
    language: nextLanguage,
    amoledBlack: typeof b.amoledBlack === 'boolean' ? b.amoledBlack : settings.amoledBlack,
    prismaHighlighting:
      typeof b.prismaHighlighting === 'boolean' ? b.prismaHighlighting : settings.prismaHighlighting,
    rustMtprotoEngine:
      typeof b.rustMtprotoEngine === 'boolean' ? b.rustMtprotoEngine : settings.rustMtprotoEngine,
    compactMode: typeof b.compactMode === 'boolean' ? b.compactMode : settings.compactMode,
  };
  res.json(settings);
});

app.post('/api/chats', requireFirebaseAuth, (req, res) => {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const kind = req.body.kind as Chat['kind'];
  if (!title) {
    return res.status(400).json({ error: 'Chat title is required' });
  }
  const validKinds: Chat['kind'][] = ['direct', 'group', 'channel', 'secret'];
  const safeKind = validKinds.includes(kind) ? kind : 'direct';
  const words = title.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : title.slice(0, 2).toUpperCase();
  const palette = ['#2AABEE', '#10B981', '#6366F1', '#F59E0B', '#EC4899'];
  const avatarColor = palette[chats.length % palette.length];
  const id = `chat-${Date.now()}`;
  const fingerprint =
    safeKind === 'secret'
      ? crypto
          .randomBytes(16)
          .toString('hex')
          .toUpperCase()
          .match(/.{1,4}/g)
          ?.join(' ')
      : undefined;

  const newChat: Chat = {
    id,
    title,
    handle: `@${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    kind: safeKind,
    avatarColor,
    avatarInitials: initials,
    online: safeKind === 'direct' || safeKind === 'secret',
    memberCount: safeKind === 'group' || safeKind === 'channel' ? 1 : undefined,
    isFollowed: true,
    followerCount: 1,
    unreadCount: 0,
    pinned: false,
    muted: false,
    description:
      safeKind === 'secret'
        ? 'End-to-end encrypted secret chat backed by tde2e key exchange.'
        : safeKind === 'channel'
          ? 'Broadcast channel.'
          : 'Conversation in mygram.',
    selfDestructSeconds: safeKind === 'secret' ? 30 : undefined,
    e2eFingerprint: fingerprint,
    lastMessagePreview:
      safeKind === 'secret' ? 'Secret chat created with tde2e keys' : 'Chat created',
    lastMessageTime: formatTimeNow(),
  };

  chats.unshift(newChat);
  messagesByChat[id] = [
    {
      id: `m-${Date.now()}`,
      chatId: id,
      senderId: 'system',
      senderName: newChat.title,
      text:
        safeKind === 'secret'
          ? `Encrypted session initialized. Key fingerprint: ${fingerprint}`
          : `Started conversation with ${newChat.title}.`,
      timestamp: formatTimeNow(),
      isOutgoing: false,
      status: 'read',
      reactions: [],
    },
  ];
  broadcastEvent({ type: 'chat:created', chat: newChat, messages: messagesByChat[id] });
  res.status(201).json({ chat: newChat, messages: messagesByChat[id] });
});

app.post('/api/chats/:chatId/follow', requireFirebaseAuth, (req, res) => {
  const chat = chats.find((c) => c.id === req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  const nextFollowed =
    typeof req.body?.follow === 'boolean' ? req.body.follow : !chat.isFollowed;
  if (nextFollowed !== chat.isFollowed) {
    chat.isFollowed = nextFollowed;
    const delta = nextFollowed ? 1 : -1;
    chat.followerCount = Math.max(0, chat.followerCount + delta);
    if (typeof chat.memberCount === 'number') {
      chat.memberCount = Math.max(0, chat.memberCount + delta);
    }
  }

  broadcastEvent({ type: 'chat:updated', chat });
  res.json(chat);
});

app.patch('/api/chats/:chatId', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const chat =
    tgChats.find((c) => c.id === req.params.chatId) ??
    chats.find((c) => c.id === req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  if (typeof req.body.pinned === 'boolean') chat.pinned = req.body.pinned;
  if (typeof req.body.muted === 'boolean') chat.muted = req.body.muted;
  if (typeof req.body.unreadCount === 'number') chat.unreadCount = req.body.unreadCount;
  if (typeof req.body.selfDestructSeconds === 'number') {
    chat.selfDestructSeconds = req.body.selfDestructSeconds;
  }
  if (typeof req.body.broadcastLive === 'boolean') {
    chat.broadcastLive = req.body.broadcastLive;
    chat.broadcastListeners = req.body.broadcastLive ? (chat.broadcastListeners || 1) : 0;
  }

  broadcastEvent({ type: 'chat:updated', chat });
  res.json(chat);
});

app.patch('/api/chats/:chatId/pin-message', requireFirebaseAuth, (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const chatId = String(req.params.chatId);
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const chat = tgChats.find((c) => c.id === chatId) ?? chats.find((c) => c.id === chatId);
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  const messageId =
    typeof req.body?.messageId === 'string' && req.body.messageId.trim()
      ? req.body.messageId.trim()
      : undefined;

  const msgList = telegramMessagesByUid.get(uid)?.[chatId] ?? messagesByChat[chatId] ?? [];
  if (messageId) {
    const target = msgList.find((m) => m.id === messageId);
    if (!target) return res.status(404).json({ error: 'Message not found' });
    chat.pinnedMessageId = messageId;
    for (const m of msgList) {
      const nextPinned = m.id === messageId;
      if (Boolean(m.pinned) !== nextPinned) {
        m.pinned = nextPinned;
        broadcastEvent({ type: 'message:updated', message: m, chat });
      }
    }
  } else {
    chat.pinnedMessageId = undefined;
    for (const m of msgList) {
      if (m.pinned) {
        m.pinned = false;
        broadcastEvent({ type: 'message:updated', message: m, chat });
      }
    }
  }

  broadcastEvent({ type: 'chat:updated', chat });
  return res.json(chat);
});

app.post('/api/chats/:chatId/messages', requireFirebaseAuth, async (req, res) => {
  const uid = (req as AuthenticatedRequest).authUser!.uid;
  const chatId = String(req.params.chatId);
  const tgChats = telegramChatsByUid.get(uid) ?? [];
  const tgChat = tgChats.find((c) => c.id === chatId);
  const localChat = chats.find((c) => c.id === chatId);
  const chat = tgChat ?? localChat;
  if (!chat) return res.status(404).json({ error: 'Chat not found' });

  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  const codeBlock = req.body.codeBlock;
  const walletTx = req.body.walletTx;
  const rawFile = req.body.fileAttachment as Partial<FileAttachment> | undefined;
  const rawPoll = req.body.poll as
    | { question?: unknown; options?: Array<{ text?: unknown }> | unknown[] }
    | undefined;
  const rawVoice = req.body.voiceNote as
    | { durationSeconds?: unknown; waveform?: unknown[] }
    | undefined;
  const replyToId = typeof req.body.replyToId === 'string' ? req.body.replyToId : undefined;
  const forwardedFrom =
    typeof req.body.forwardedFrom === 'string' && req.body.forwardedFrom.trim()
      ? req.body.forwardedFrom.trim().slice(0, 64)
      : undefined;
  const silent = Boolean(req.body.silent);
  const senderClientId =
    typeof req.body.senderClientId === 'string' ? req.body.senderClientId : undefined;
  const senderName =
    typeof req.body.senderName === 'string' && req.body.senderName.trim()
      ? req.body.senderName.trim()
      : settings.displayName;

  const validKinds: TelegramMediaKind[] = [
    'document',
    'photo',
    'video',
    'audio',
    'voice',
    'sticker',
  ];
  const fileAttachment: FileAttachment | undefined =
    rawFile && (typeof rawFile.fileId === 'string' || typeof rawFile.fileName === 'string')
      ? createFileAttachment({
          fileId: typeof rawFile.fileId === 'string' ? rawFile.fileId : undefined,
          fileName:
            typeof rawFile.fileName === 'string' && rawFile.fileName.trim()
              ? rawFile.fileName
              : 'telegram_media.bin',
          mimeType: typeof rawFile.mimeType === 'string' ? rawFile.mimeType : undefined,
          fileSizeBytes:
            typeof rawFile.fileSizeBytes === 'number' && Number.isFinite(rawFile.fileSizeBytes)
              ? rawFile.fileSizeBytes
              : 0,
          mediaKind: validKinds.includes(rawFile.mediaKind as TelegramMediaKind)
            ? (rawFile.mediaKind as TelegramMediaKind)
            : undefined,
          dcId: typeof rawFile.dcId === 'number' ? rawFile.dcId : 2,
        })
      : undefined;

  let poll: PollAttachment | undefined;
  if (rawPoll && typeof rawPoll.question === 'string' && Array.isArray(rawPoll.options)) {
    const question = rawPoll.question.trim().slice(0, 200);
    const cleanedOptions = rawPoll.options
      .map((opt, idx) => {
        const optText =
          typeof opt === 'string'
            ? opt.trim()
            : opt && typeof opt === 'object' && 'text' in opt && typeof opt.text === 'string'
              ? opt.text.trim()
              : '';
        return optText
          ? { id: `opt-${Date.now()}-${idx}`, text: optText.slice(0, 100), votes: 0, votedByMe: false }
          : null;
      })
      .filter((o): o is NonNullable<typeof o> => o !== null)
      .slice(0, 6);
    if (question && cleanedOptions.length >= 2) {
      poll = { question, options: cleanedOptions, totalVotes: 0 };
    }
  }

  let voiceNote: VoiceAttachment | undefined;
  if (rawVoice && typeof rawVoice.durationSeconds === 'number' && Number.isFinite(rawVoice.durationSeconds)) {
    const durationSeconds = Math.max(1, Math.min(600, Math.round(rawVoice.durationSeconds)));
    const rawWave = Array.isArray(rawVoice.waveform) ? rawVoice.waveform : [];
    const waveform = rawWave
      .slice(0, 48)
      .map((v) => Math.max(5, Math.min(100, Math.round(Number(v) || 25))));
    voiceNote = {
      durationSeconds,
      waveform: waveform.length >= 8 ? waveform : [24, 52, 78, 44, 86, 60, 35, 70, 50, 30],
    };
  }

  if (!text && !codeBlock && !walletTx && !fileAttachment && !poll && !voiceNote) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  if (tgChat) {
    try {
      const outboundText =
        text ||
        (poll
          ? `Poll: ${poll.question}`
          : voiceNote
            ? `Voice Note (${voiceNote.durationSeconds}s)`
            : fileAttachment
              ? `File (${fileAttachment.fileName}) · file_id: ${fileAttachment.fileId}`
              : '');
      const sent = await sendTelegramChatMessage(uid, tgChat.id, outboundText);
      if (sent) {
        if (fileAttachment) sent.fileAttachment = fileAttachment;
        if (poll) sent.poll = poll;
        if (voiceNote) sent.voiceNote = voiceNote;
        if (forwardedFrom) sent.forwardedFrom = forwardedFrom;
        if (silent) sent.silent = true;
        updateChatPreview(tgChat, sent);
        const msgMap = telegramMessagesByUid.get(uid) ?? {};
        msgMap[tgChat.id] = [...(msgMap[tgChat.id] ?? []), sent];
        telegramMessagesByUid.set(uid, msgMap);
        broadcastToUser(uid, { type: 'message:created', message: sent, chat: tgChat });
        return res.status(201).json({ message: sent, chat: tgChat });
      }
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Telegram server send failed',
      });
    }
  }

  const now = formatTimeNow();
  const expiresAt =
    chat.kind === 'secret' && chat.selfDestructSeconds && chat.selfDestructSeconds > 0
      ? Date.now() + chat.selfDestructSeconds * 1000
      : undefined;

  const message: Message = {
    id: `m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    chatId: chat.id,
    senderId: 'me',
    senderClientId,
    senderName,
    senderHandle: `@${settings.username}`,
    text,
    timestamp: now,
    isOutgoing: true,
    status: 'read',
    replyToId,
    forwardedFrom,
    silent: silent || undefined,
    codeBlock: codeBlock && codeBlock.code ? codeBlock : undefined,
    walletTx,
    fileAttachment,
    poll,
    voiceNote,
    reactions: [],
    expiresAt,
  };

  if (!messagesByChat[chat.id]) messagesByChat[chat.id] = [];
  messagesByChat[chat.id].push(message);
  updateChatPreview(chat, message);

  broadcastEvent({ type: 'message:created', message, chat });
  res.status(201).json({ message, chat });
});

app.post('/api/chats/:chatId/messages/:messageId/vote', requireFirebaseAuth, (req, res) => {
  const chatId = String(req.params.chatId);
  const messageId = String(req.params.messageId);
  const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
  const list = messagesByChat[chatId];
  if (!list) return res.status(404).json({ error: 'Chat not found' });
  const msg = list.find((m) => m.id === messageId);
  if (!msg || !msg.poll) return res.status(404).json({ error: 'Poll not found' });

  const targetOpt = msg.poll.options.find((o) => o.id === optionId);
  if (!targetOpt) return res.status(400).json({ error: 'Invalid poll option' });

  const wasVoted = Boolean(targetOpt.votedByMe);
  for (const opt of msg.poll.options) {
    if (opt.votedByMe) {
      opt.votes = Math.max(0, opt.votes - 1);
      opt.votedByMe = false;
    }
  }
  if (!wasVoted) {
    targetOpt.votes += 1;
    targetOpt.votedByMe = true;
  }
  msg.poll.totalVotes = msg.poll.options.reduce((sum, o) => sum + o.votes, 0);

  const chat = chats.find((c) => c.id === chatId);
  broadcastEvent({ type: 'message:updated', message: msg, chat });
  return res.json(msg);
});

app.patch('/api/chats/:chatId/messages/:messageId', requireFirebaseAuth, (req, res) => {
  const chatId = String(req.params.chatId);
  const messageId = String(req.params.messageId);
  const list = messagesByChat[chatId];
  if (!list) return res.status(404).json({ error: 'Chat not found' });
  const msg = list.find((m) => m.id === messageId);
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const chat = chats.find((c) => c.id === chatId);

  if (typeof req.body.text === 'string' && req.body.text.trim()) {
    msg.text = req.body.text.trim();
    msg.edited = true;
    if (chat && list[list.length - 1]?.id === msg.id) {
      updateChatPreview(chat, msg);
    }
  }

  if (typeof req.body.toggleReaction === 'string') {
    const emoji = req.body.toggleReaction;
    const existing = msg.reactions.find((r) => r.emoji === emoji);
    if (existing) {
      if (existing.reacted) {
        existing.count -= 1;
        existing.reacted = false;
        if (existing.count <= 0) {
          msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
        }
      } else {
        existing.count += 1;
        existing.reacted = true;
      }
    } else {
      msg.reactions.push({ emoji, count: 1, reacted: true });
    }
  }

  broadcastEvent({ type: 'message:updated', message: msg, chat });
  res.json(msg);
});

app.delete('/api/chats/:chatId/messages/:messageId', requireFirebaseAuth, (req, res) => {
  const chatId = String(req.params.chatId);
  const messageId = String(req.params.messageId);
  const list = messagesByChat[chatId];
  if (!list) return res.status(404).json({ error: 'Chat not found' });
  const idx = list.findIndex((m) => m.id === messageId);
  if (idx === -1) return res.status(404).json({ error: 'Message not found' });

  list.splice(idx, 1);
  const chat = chats.find((c) => c.id === chatId);
  if (chat) {
    const last = list[list.length - 1];
    if (last) {
      updateChatPreview(chat, last);
    } else {
      chat.lastMessagePreview = 'No messages';
    }
  }
  broadcastEvent({
    type: 'message:deleted',
    chatId,
    messageId,
    chat,
  });
  res.json({ deleted: true });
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

(() => {
  try {
    const demoPath = path.resolve(process.cwd(), 'server/assets/mygram_demo.mp4');
    if (fs.existsSync(demoPath)) {
      const stat = fs.statSync(demoPath);
      const ids = encodeTelegramFileId({
        mediaKind: 'video',
        dcId: 2,
        mediaId: 7719283746152435n,
        accessHash: -1298374651928374n,
      });
      storeUploadedMedia(ids.fileId, {
        filePath: demoPath,
        fileSizeBytes: stat.size,
        mimeType: 'video/mp4',
        fileName: 'mygram_mtproto_demo.mp4',
        mediaKind: 'video',
        ephem: false,
      });
      upsertPublicVideoItem({
        fileId: ids.fileId,
        title: 'mygram Channel Demo Stream (MP4)',
        mimeType: 'video/mp4',
        fileSizeBytes: stat.size,
        mediaKind: 'video',
        publishedAt: formatTimeNow(),
      });
    }
  } catch {
    // Ignore missing optional demo mp4
  }
})();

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
  const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

  if (!toAddress || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Valid recipient address and amount required' });
  }
  if (amount > wallet.balanceTon) {
    return res.status(400).json({ error: 'Insufficient TON balance' });
  }

  const bodyHash = crypto
    .createHash('sha256')
    .update(`${toAddress}:${amount}:${comment}:${Date.now()}`)
    .digest('hex');

  wallet.balanceTon = Number((wallet.balanceTon - amount).toFixed(4));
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
  wallet.transactions.unshift(tx);

  res.status(201).json({ wallet, transaction: tx });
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
