export type ChatKind = 'direct' | 'group' | 'channel' | 'secret' | 'saved';

export type FolderId = 'all' | 'following' | 'unread' | 'secret' | 'channels' | 'groups';

export interface Reaction {
  emoji: string;
  count: number;
  reacted: boolean;
}

export interface CodeBlock {
  language: string;
  code: string;
}

export interface WalletTxAttachment {
  amountTon: string;
  toAddress: string;
  bodyHash: string;
  comment?: string;
}

export type TelegramMediaKind =
  | 'document'
  | 'photo'
  | 'video'
  | 'audio'
  | 'voice'
  | 'sticker';

export interface FileAttachment {
  fileId: string;
  fileUniqueId: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  mediaKind: TelegramMediaKind;
  dcId: number;
}

export interface PublicVideoItem {
  fileId: string;
  title: string;
  mimeType: string;
  fileSizeBytes: number;
  mediaKind: TelegramMediaKind;
  publishedAt: string;
}

export interface DecodedFileIdInfo {
  valid: boolean;
  fileId: string;
  mediaKind: TelegramMediaKind | 'unknown';
  typeId: number;
  dcId: number;
  version: number;
  subVersion: number;
  fileUniqueId: string;
  byteLength: number;
  hasFileReference?: boolean;
  mediaId?: string;
  note: string;
}

export interface PollOption {
  id: string;
  text: string;
  votes: number;
  votedByMe?: boolean;
}

export interface PollAttachment {
  question: string;
  options: PollOption[];
  totalVotes: number;
  closed?: boolean;
}

export interface VoiceAttachment {
  durationSeconds: number;
  waveform: number[];
}

export interface StoryItem {
  id: string;
  authorName: string;
  authorInitials: string;
  avatarColor: string;
  text: string;
  createdAt: string;
  viewed?: boolean;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  senderClientId?: string;
  senderName: string;
  senderHandle?: string;
  text: string;
  timestamp: string;
  edited?: boolean;
  isOutgoing: boolean;
  status: 'sent' | 'delivered' | 'read';
  replyToId?: string;
  forwardedFrom?: string;
  pinned?: boolean;
  silent?: boolean;
  codeBlock?: CodeBlock;
  walletTx?: WalletTxAttachment;
  fileAttachment?: FileAttachment;
  poll?: PollAttachment;
  voiceNote?: VoiceAttachment;
  reactions: Reaction[];
  expiresAt?: number;
}

export interface Chat {
  id: string;
  title: string;
  handle?: string;
  kind: ChatKind;
  avatarColor: string;
  avatarInitials: string;
  online?: boolean;
  lastSeen?: string;
  memberCount?: number;
  isFollowed: boolean;
  followerCount: number;
  unreadCount: number;
  pinned: boolean;
  muted: boolean;
  verified?: boolean;
  description: string;
  selfDestructSeconds?: number;
  e2eFingerprint?: string;
  broadcastLive?: boolean;
  broadcastListeners?: number;
  lastMessagePreview: string;
  lastMessageTime: string;
  isTelegramSynced?: boolean;
  pinnedMessageId?: string;
}

export type WsServerEvent =
  | { type: 'auth:ok'; uid: string }
  | { type: 'presence:sync'; activeConnections: number }
  | { type: 'chat:created'; chat: Chat; messages: Message[] }
  | { type: 'chat:updated'; chat: Chat }
  | { type: 'message:created'; message: Message; chat: Chat }
  | { type: 'message:updated'; message: Message; chat?: Chat }
  | { type: 'message:deleted'; chatId: string; messageId: string; chat?: Chat }
  | { type: 'story:created'; story: StoryItem }
  | { type: 'telegram:status'; telegram: TelegramServerStatus }
  | {
      type: 'typing:update';
      chatId: string;
      senderName: string;
      isTyping: boolean;
      clientId: string;
    };

export type WsClientEvent =
  | { type: 'auth'; token: string }
  | {
      type: 'typing:set';
      chatId: string;
      senderName: string;
      isTyping: boolean;
      clientId: string;
    };

export interface WalletTransaction {
  id: string;
  direction: 'in' | 'out';
  amountTon: number;
  counterparty: string;
  comment: string;
  bodyHash: string;
  timestamp: string;
  status: 'confirmed' | 'pending';
}

export interface WalletState {
  address: string;
  balanceTon: number;
  network: 'mainnet' | 'testnet';
  transactions: WalletTransaction[];
}

export interface Epk3PackStats {
  packBytes: number;
  originalBytes: number;
  savingPercent: number;
  emojiCount: number;
  internalMaskCount: number;
  sha256: string;
  codecCounts: Record<string, number>;
  predictionCounts: Record<string, number>;
  jointRecords: number;
  jointRoots: number;
  compressedPaletteRecords: number;
  nativeLossyRecords: number;
  qualityGateFailures: number;
  maxColdStreams: number;
  averageColdStreams: number;
}

export type AppLanguage = 'en' | 'bn';

export interface UserSettings {
  displayName: string;
  username: string;
  bio: string;
  phone: string;
  language: AppLanguage;
  amoledBlack: boolean;
  prismaHighlighting: boolean;
  rustMtprotoEngine: boolean;
  compactMode: boolean;
}

export interface VerifiedSourceFile {
  path: string;
  bytes: number;
  sha256: string;
}

export interface BuildVerificationManifest {
  license: string;
  sourceRepo: string;
  upstreamRepo: string;
  upstreamStars?: number;
  upstreamPushedAt?: string;
  androidModules: string[];
  apiDocsUrl: string;
  mtprotoDocsUrl: string;
  reproducibleDocsUrl: string;
  epk3Sha256: string;
  combinedSha256: string;
  files: VerifiedSourceFile[];
}

export interface TelegramAccountInfo {
  id: string;
  firstName: string;
  lastName?: string;
  username?: string;
  phoneMasked?: string;
  dcId: number;
  serverEndpoint: string;
  authMethod: 'phone_otp' | 'qr_token';
}

export interface TelegramServerStatus {
  configured: boolean;
  apiReachable: boolean;
  serverEndpoint: string;
  connected: boolean;
  authStep: 'idle' | 'code_sent' | 'needs_2fa' | 'qr_pending' | 'connected';
  account?: TelegramAccountInfo;
  qrDataUrl?: string;
  passwordHint?: string;
  publicBridgeActive?: boolean;
  botStreamingReady?: boolean;
}

export interface BootstrapPayload {
  settings: UserSettings;
  chats: Chat[];
  messagesByChat: Record<string, Message[]>;
  stories: StoryItem[];
  wallet: WalletState;
  epk3Stats: Epk3PackStats;
  telegram: TelegramServerStatus;
}

