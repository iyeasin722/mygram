import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart2,
  BellOff,
  Check,
  CheckCheck,
  Code2,
  Copy,
  CornerUpLeft,
  FileCode2,
  FileText,
  FileUp,
  Forward,
  Lock,
  Mic,
  MicOff,
  PanelRight,
  Paperclip,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  Smile,
  Square,
  Timer,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { COPY } from '../i18n';
import type {
  Chat,
  FileAttachment,
  Message,
  TelegramMediaKind,
  UserSettings,
  VoiceAttachment,
} from '../types';
import { uploadMediaWithProgress } from '../utils/uploadMedia';
import { PrismaCodeBlock } from './PrismaCodeBlock';

interface ChatThreadProps {
  chat: Chat;
  messages: Message[];
  settings: UserSettings;
  showInfoDrawer: boolean;
  typingUsers: string[];
  mediaTicket?: string | null;
  getIdToken?: () => Promise<string | null>;
  onBackMobile: () => void;
  onToggleInfoDrawer: () => void;
  onSendMessage: (payload: {
    text: string;
    replyToId?: string;
    forwardedFrom?: string;
    silent?: boolean;
    codeBlock?: { language: string; code: string };
    fileAttachment?: Partial<FileAttachment>;
    poll?: { question: string; options: string[] };
    voiceNote?: VoiceAttachment;
  }) => Promise<void>;
  onEditMessage: (messageId: string, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onPinMessage?: (messageId: string | null) => Promise<void>;
  onVotePoll?: (messageId: string, optionId: string) => Promise<void>;
  onForwardMessage?: (message: Message) => void;
  onUpdateChat: (patch: Partial<Chat>) => Promise<void>;
  onToggleFollow: () => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  onOpenWallet: () => void;
  onInspectFileId?: (fileId: string) => void;
}

const QUICK_EMOJIS = ['👍', '🔥', '⚡', '❤️', '👏', '🚀', '🔒', '💎', '😂', '👀', '✅', '✨'];
const CODE_LANGUAGES = ['rust', 'cpp', 'typescript', 'kotlin', 'python', 'json'];
const FILE_KINDS: TelegramMediaKind[] = ['document', 'photo', 'video', 'audio', 'voice', 'sticker'];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const ChatThread: React.FC<ChatThreadProps> = ({
  chat,
  messages,
  settings,
  showInfoDrawer,
  typingUsers,
  mediaTicket,
  getIdToken,
  onBackMobile,
  onToggleInfoDrawer,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onPinMessage,
  onVotePoll,
  onForwardMessage,
  onUpdateChat,
  onToggleFollow,
  onTypingChange,
  onOpenWallet,
  onInspectFileId,
}) => {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showCodeComposer, setShowCodeComposer] = useState(false);
  const [showFileComposer, setShowFileComposer] = useState(false);
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedWave, setRecordedWave] = useState<number[]>([]);
  const [pendingVoice, setPendingVoice] = useState<VoiceAttachment | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [silentSend, setSilentSend] = useState(false);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatSearch, setInChatSearch] = useState('');
  const [attachFileId, setAttachFileId] = useState('');
  const [attachFileName, setAttachFileName] = useState('');
  const [attachFileSize, setAttachFileSize] = useState<number>(0);
  const [attachMimeType, setAttachMimeType] = useState<string>('application/octet-stream');
  const [attachMediaKind, setAttachMediaKind] = useState<TelegramMediaKind>('document');
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [openVideoPlayers, setOpenVideoPlayers] = useState<Record<string, boolean>>({});
  const [mediaLoadErrors, setMediaLoadErrors] = useState<Record<string, boolean>>({});
  const [copiedFileId, setCopiedFileId] = useState<string | null>(null);
  const [codeLanguage, setCodeLanguage] = useState('rust');
  const [codeBody, setCodeBody] = useState('');
  const [micMuted, setMicMuted] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reactionMenuId, setReactionMenuId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const typingTimerRef = useRef<number | null>(null);
  const t = COPY[settings.language];

  const hasExpiring = useMemo(
    () => messages.some((m) => typeof m.expiresAt === 'number'),
    [messages]
  );

  useEffect(() => {
    if (!hasExpiring) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasExpiring]);

  useEffect(() => {
    if (!isRecordingVoice) return;
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
      setRecordedWave((prev) => [
        ...prev.slice(-27),
        Math.floor(20 + Math.random() * 75),
      ]);
    }, 350);
    return () => window.clearInterval(id);
  }, [isRecordingVoice]);

  useEffect(() => {
    if (!playingVoiceId) {
      setVoiceProgress(0);
      return;
    }
    const targetMsg = messages.find((m) => m.id === playingVoiceId);
    const duration = Math.max(1, targetMsg?.voiceNote?.durationSeconds ?? 5);
    const stepMs = 150;
    const id = window.setInterval(() => {
      setVoiceProgress((p) => {
        const next = p + stepMs / (duration * 1000);
        if (next >= 1) {
          setPlayingVoiceId(null);
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [playingVoiceId, messages]);

  const visibleMessages = useMemo(() => {
    const q = inChatSearch.trim().toLowerCase();
    return messages.filter((m) => {
      if (m.expiresAt && m.expiresAt <= nowMs) return false;
      if (!q) return true;
      return (
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.poll?.question.toLowerCase().includes(q) ?? false) ||
        (m.fileAttachment?.fileName.toLowerCase().includes(q) ?? false)
      );
    });
  }, [messages, nowMs, inChatSearch]);

  const pinnedMessage = useMemo(
    () =>
      chat.pinnedMessageId
        ? messages.find((m) => m.id === chat.pinnedMessageId) ?? null
        : null,
    [chat.pinnedMessageId, messages]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.id, visibleMessages.length]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMsg(null);
    setShowEmojiPicker(false);
    setShowCodeComposer(false);
    setShowFileComposer(false);
    setShowPollComposer(false);
    setPendingVoice(null);
    setIsRecordingVoice(false);
    setPlayingVoiceId(null);
    setInChatSearchOpen(false);
    setInChatSearch('');
    setReactionMenuId(null);
    setText('');
    onTypingChange(false);
  }, [chat.id]);

  const handleCopyFileId = async (fileId: string) => {
    try {
      await navigator.clipboard.writeText(fileId);
      setCopiedFileId(fileId);
      setTimeout(() => setCopiedFileId((curr) => (curr === fileId ? null : curr)), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (editingMsg) {
      if (!text.trim()) return;
      await onEditMessage(editingMsg.id, text.trim());
      setEditingMsg(null);
      setText('');
      return;
    }

    const trimmed = text.trim();
    const hasCode = showCodeComposer && codeBody.trim().length > 0;
    const hasFile =
      showFileComposer && (attachFileId.trim().length > 0 || attachFileName.trim().length > 0);
    const cleanedPollOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    const hasPoll =
      showPollComposer && pollQuestion.trim().length > 0 && cleanedPollOptions.length >= 2;
    const hasVoice = Boolean(pendingVoice);
    if (!trimmed && !hasCode && !hasFile && !hasPoll && !hasVoice) return;

    let uploadedAttachment: Partial<FileAttachment> | undefined = hasFile
      ? {
          fileId: attachFileId.trim() || undefined,
          fileName: attachFileName.trim() || 'telegram_file.bin',
          mimeType: attachMimeType,
          fileSizeBytes: attachFileSize,
          mediaKind: attachMediaKind,
        }
      : undefined;

    if (hasFile && selectedUploadFile) {
      setUploadError(null);
      setUploadProgress(0);
      try {
        const token = getIdToken ? await getIdToken() : null;
        uploadedAttachment = await uploadMediaWithProgress({
          file: selectedUploadFile,
          mediaKind: attachMediaKind,
          fileId: attachFileId.trim() || undefined,
          token,
          onProgress: (pct) => setUploadProgress(pct),
        });
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed');
        setUploadProgress(null);
        return;
      } finally {
        setUploadProgress(null);
      }
    }

    await onSendMessage({
      text:
        trimmed ||
        (hasPoll
          ? pollQuestion.trim()
          : hasFile
            ? `Shared file: ${attachFileName.trim() || 'telegram_file.bin'}`
            : hasCode
              ? `Shared ${codeLanguage} snippet`
              : ''),
      replyToId: replyTo?.id,
      silent: silentSend || undefined,
      codeBlock: hasCode ? { language: codeLanguage, code: codeBody } : undefined,
      fileAttachment: uploadedAttachment,
      poll: hasPoll
        ? { question: pollQuestion.trim(), options: cleanedPollOptions }
        : undefined,
      voiceNote: pendingVoice ?? undefined,
    });

    setText('');
    setReplyTo(null);
    setCodeBody('');
    setAttachFileId('');
    setAttachFileName('');
    setAttachFileSize(0);
    setAttachMimeType('application/octet-stream');
    setSelectedUploadFile(null);
    setPollQuestion('');
    setPollOptions(['', '']);
    setPendingVoice(null);
    setShowCodeComposer(false);
    setShowFileComposer(false);
    setShowPollComposer(false);
    setShowEmojiPicker(false);
    onTypingChange(false);
  };

  const toggleVoiceRecord = () => {
    if (isRecordingVoice) {
      setIsRecordingVoice(false);
      const sec = Math.max(2, Math.round(recordingSeconds * 0.35));
      setPendingVoice({
        durationSeconds: sec,
        waveform:
          recordedWave.length >= 8
            ? recordedWave
            : [25, 48, 72, 60, 88, 52, 40, 76, 64, 34],
      });
      setRecordingSeconds(0);
      setRecordedWave([]);
    } else {
      setPendingVoice(null);
      setRecordingSeconds(1);
      setRecordedWave([32, 64, 48]);
      setIsRecordingVoice(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleTextChange = (val: string) => {
    setText(val);
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
    }
    if (val.trim().length > 0) {
      onTypingChange(true);
      typingTimerRef.current = window.setTimeout(() => {
        onTypingChange(false);
      }, 2000);
    } else {
      onTypingChange(false);
    }
  };

  const startEdit = (msg: Message) => {
    setEditingMsg(msg);
    setReplyTo(null);
    setText(msg.text);
  };

  const subtitle = useMemo(() => {
    if (typingUsers.length > 0) {
      return `${typingUsers.join(', ')} ${t.typingSuffix}`;
    }
    if (chat.kind === 'saved') return 'Cloud storage · End-to-end synced';
    if (chat.kind === 'secret') {
      return `Secret Chat · Self-destruct ${
        chat.selfDestructSeconds ? `${chat.selfDestructSeconds}s` : 'Off'
      }`;
    }
    if (chat.kind === 'channel') {
      return `${chat.followerCount.toLocaleString()} ${t.followersLabel}`;
    }
    if (chat.kind === 'group') {
      return `${(chat.memberCount ?? 1).toLocaleString()} members · ${chat.followerCount.toLocaleString()} ${t.followersLabel}`;
    }
    return `${chat.online ? 'online' : chat.lastSeen || 'last seen recently'} · ${chat.followerCount.toLocaleString()} ${t.followersLabel}`;
  }, [chat, typingUsers, t]);

  const surfaceBg = settings.amoledBlack ? 'bg-black' : 'bg-[#090C11]';
  const headerBg = settings.amoledBlack ? 'bg-[#07090C]' : 'bg-[#0F131A]';

  return (
    <div className={`flex h-full flex-1 flex-col ${surfaceBg}`}>
      {/* Header */}
      <header
        className={`flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4 ${headerBg}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to chats"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
            style={{ backgroundColor: chat.avatarColor }}
          >
            {chat.avatarInitials}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {chat.kind === 'secret' && <Lock className="h-3.5 w-3.5 text-emerald-400" />}
              <h2 className="truncate text-sm font-semibold text-white sm:text-base">
                {chat.title}
              </h2>
            </div>
            <p
              className={`truncate text-xs ${
                typingUsers.length > 0 ? 'font-medium text-[#2AABEE]' : 'text-slate-400'
              }`}
            >
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {chat.kind !== 'saved' && (
            <button
              type="button"
              onClick={() => void onToggleFollow()}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                chat.isFollowed
                  ? 'border border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                  : 'bg-[#2AABEE] text-[#061018] hover:bg-[#3CB7F5]'
              }`}
            >
              {chat.isFollowed ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden sm:inline">{t.following}</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{t.follow}</span>
                </>
              )}
            </button>
          )}

          {chat.kind === 'secret' && (
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-slate-300">
              <Timer className="h-3.5 w-3.5 text-emerald-400" />
              <select
                aria-label="Self-destruct timer"
                value={chat.selfDestructSeconds ?? 0}
                onChange={(e) =>
                  void onUpdateChat({ selfDestructSeconds: Number(e.target.value) })
                }
                className="bg-transparent text-xs text-slate-200 focus:outline-none"
              >
                <option value={0} className="bg-[#11151C]">
                  Off
                </option>
                <option value={15} className="bg-[#11151C]">
                  15s
                </option>
                <option value={30} className="bg-[#11151C]">
                  30s
                </option>
                <option value={60} className="bg-[#11151C]">
                  60s
                </option>
              </select>
            </div>
          )}

          {(chat.kind === 'group' || chat.kind === 'channel') && (
            <button
              type="button"
              onClick={() => void onUpdateChat({ broadcastLive: !chat.broadcastLive })}
              title={chat.broadcastLive ? 'End live voice stage' : 'Start live voice stage'}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                chat.broadcastLive
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Radio className="h-4 w-4" />
              <span className="hidden sm:inline">
                {chat.broadcastLive ? 'Stage Live' : 'Broadcast'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setInChatSearchOpen((v) => !v)}
            title={t.searchMessagesPlaceholder}
            className={`rounded-lg p-2 transition ${
              inChatSearchOpen
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenWallet}
            title="Open Gram Wallet"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <Wallet className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleInfoDrawer}
            title="Toggle chat details"
            className={`rounded-lg p-2 transition ${
              showInfoDrawer
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* In-Chat Search Bar */}
      {inChatSearchOpen && (
        <div className="flex items-center gap-2 border-b border-white/10 bg-[#0A0D12] px-4 py-2">
          <Search className="h-4 w-4 shrink-0 text-slate-500" />
          <input
            type="text"
            autoFocus
            value={inChatSearch}
            onChange={(e) => setInChatSearch(e.target.value)}
            placeholder={t.searchMessagesPlaceholder}
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          {inChatSearch && (
            <span className="font-mono text-[11px] text-slate-400">
              {visibleMessages.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setInChatSearch('');
              setInChatSearchOpen(false);
            }}
            aria-label="Close chat search"
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pinned Message Banner */}
      {pinnedMessage && (
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0B111A] px-4 py-2 text-xs">
          <button
            type="button"
            onClick={() =>
              messageRefs.current[pinnedMessage.id]?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
              })
            }
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <Pin className="h-3.5 w-3.5 shrink-0 text-[#2AABEE]" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#2AABEE]">
                {t.pinnedMessageLabel}
              </div>
              <div className="truncate text-slate-300">
                {pinnedMessage.text ||
                  pinnedMessage.poll?.question ||
                  pinnedMessage.fileAttachment?.fileName ||
                  'Pinned message'}
              </div>
            </div>
          </button>
          {onPinMessage && (
            <button
              type="button"
              onClick={() => void onPinMessage(null)}
              aria-label="Unpin message"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Live Group Broadcast Bar */}
      {chat.broadcastLive && (
        <div className="flex items-center justify-between border-b border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-200">
            <Radio className="h-4 w-4 text-emerald-400" />
            <span className="font-medium">Group Broadcast Stage</span>
            <span className="text-emerald-300/80">
              · {chat.broadcastListeners ?? 1} listening
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMicMuted((m) => !m)}
            className="flex items-center gap-1.5 rounded-md bg-black/40 px-2.5 py-1 font-medium text-emerald-200 transition hover:bg-black/60"
          >
            {micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            <span>{micMuted ? 'Muted' : 'Speaking'}</span>
          </button>
        </div>
      )}

      {/* Secret Chat tde2e Fingerprint Strip */}
      {chat.kind === 'secret' && chat.e2eFingerprint && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D1318] px-4 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-emerald-300">
            <Lock className="h-3.5 w-3.5" />
            <span>tde2e End-to-End Encrypted</span>
          </span>
          <code className="font-mono text-[11px] text-slate-400">
            Key: {chat.e2eFingerprint}
          </code>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4 sm:px-6">
        {visibleMessages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
            <p className="text-sm font-medium text-slate-300">No messages yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Send a message or share a Prisma-highlighted code snippet below.
            </p>
          </div>
        )}

        {visibleMessages.map((msg) => {
          const replyTarget = msg.replyToId
            ? visibleMessages.find((m) => m.id === msg.replyToId)
            : undefined;
          const remainingSec = msg.expiresAt
            ? Math.max(0, Math.ceil((msg.expiresAt - nowMs) / 1000))
            : null;

          return (
            <div
              key={msg.id}
              ref={(el) => {
                messageRefs.current[msg.id] = el;
              }}
              className={`group flex flex-col ${
                msg.isOutgoing ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`relative max-w-[85%] rounded-2xl border px-3.5 ${
                  settings.compactMode ? 'py-2' : 'py-2.5'
                } sm:max-w-[70%] ${
                  msg.isOutgoing
                    ? 'border-[#2AABEE]/25 bg-[#12263A] text-slate-100'
                    : 'border-white/10 bg-[#141922] text-slate-100'
                }`}
              >
                {msg.forwardedFrom && (
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#7DD3FC]">
                    <Forward className="h-3 w-3" />
                    <span>
                      {t.forwardedFromLabel} {msg.forwardedFrom}
                    </span>
                  </div>
                )}

                {!msg.isOutgoing && chat.kind === 'group' && (
                  <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
                    <span>{msg.senderName}</span>
                    {msg.senderHandle && (
                      <span className="font-normal text-slate-400">{msg.senderHandle}</span>
                    )}
                  </div>
                )}

                {replyTarget && (
                  <div className="mb-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs">
                    <div className="font-medium text-[#7DD3FC]">{replyTarget.senderName}</div>
                    <div className="truncate text-slate-400">{replyTarget.text}</div>
                  </div>
                )}

                {msg.text && (
                  <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed">
                    {msg.text}
                  </p>
                )}

                {msg.codeBlock && (
                  <PrismaCodeBlock
                    language={msg.codeBlock.language}
                    code={msg.codeBlock.code}
                    highlighted={settings.prismaHighlighting}
                  />
                )}

                {msg.walletTx && (
                  <div className="mt-2 rounded-lg border border-sky-400/25 bg-black/35 p-3 text-xs">
                    <div className="flex items-center justify-between font-semibold text-white">
                      <span className="flex items-center gap-1.5">
                        <Wallet className="h-3.5 w-3.5 text-[#2AABEE]" />
                        <span>TON Transfer Receipt</span>
                      </span>
                      <span className="font-mono text-[#7DD3FC]">
                        {msg.walletTx.amountTon} TON
                      </span>
                    </div>
                    {msg.walletTx.comment && (
                      <div className="mt-1 text-slate-300">{msg.walletTx.comment}</div>
                    )}
                    <div className="mt-1.5 truncate font-mono text-[11px] text-slate-400">
                      Body Hash: {msg.walletTx.bodyHash}
                    </div>
                  </div>
                )}

                {msg.fileAttachment && (
                  <div className="mt-2 rounded-lg border border-white/15 bg-black/40 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
                          {msg.fileAttachment.mediaKind === 'video' ? (
                            <Video className="h-4 w-4" />
                          ) : (
                            <FileText className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-white">
                            {msg.fileAttachment.fileName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {msg.fileAttachment.mediaKind} ·{' '}
                            {formatFileSize(msg.fileAttachment.fileSizeBytes)} · DC
                            {msg.fileAttachment.dcId}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {(msg.fileAttachment.mediaKind === 'video' ||
                          msg.fileAttachment.mediaKind === 'photo' ||
                          msg.fileAttachment.mediaKind === 'audio') && (
                          <button
                            type="button"
                            onClick={() => {
                              setMediaLoadErrors((prev) => ({ ...prev, [msg.id]: false }));
                              setOpenVideoPlayers((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }));
                            }}
                            className="flex items-center gap-1 rounded-md bg-[#2AABEE] px-2 py-1 text-[11px] font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
                          >
                            <Play className="h-3 w-3" />
                            <span>
                              {openVideoPlayers[msg.id] ? t.hideVideoBtn : t.showVideoBtn}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleCopyFileId(msg.fileAttachment!.fileId)}
                          className="flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 transition hover:bg-white/10"
                        >
                          {copiedFileId === msg.fileAttachment.fileId ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>
                            {copiedFileId === msg.fileAttachment.fileId ? t.copied : 'file_id'}
                          </span>
                        </button>
                        {onInspectFileId && (
                          <button
                            type="button"
                            onClick={() => onInspectFileId(msg.fileAttachment!.fileId)}
                            title={t.inspectFileIdBtn}
                            className="rounded-md border border-white/10 bg-white/[0.04] p-1 text-[#7DD3FC] transition hover:bg-white/10"
                          >
                            <FileCode2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {openVideoPlayers[msg.id] && mediaTicket && (
                      <div className="mt-2 overflow-hidden rounded-lg border border-white/10 bg-black">
                        {mediaLoadErrors[msg.id] ? (
                          <div className="p-3 text-[11px] text-slate-400">
                            {t.videoUnavailableNote}
                          </div>
                        ) : msg.fileAttachment.mediaKind === 'photo' ? (
                          <img
                            src={`/api/files/media/${encodeURIComponent(
                              msg.fileAttachment.fileId
                            )}?ticket=${encodeURIComponent(mediaTicket)}`}
                            alt={msg.fileAttachment.fileName}
                            onError={() =>
                              setMediaLoadErrors((prev) => ({ ...prev, [msg.id]: true }))
                            }
                            className="max-h-64 w-full object-contain"
                          />
                        ) : msg.fileAttachment.mediaKind === 'audio' ? (
                          <audio
                            controls
                            src={`/api/files/media/${encodeURIComponent(
                              msg.fileAttachment.fileId
                            )}?ticket=${encodeURIComponent(mediaTicket)}`}
                            onError={() =>
                              setMediaLoadErrors((prev) => ({ ...prev, [msg.id]: true }))
                            }
                            className="w-full p-2"
                          />
                        ) : (
                          <video
                            controls
                            autoPlay
                            playsInline
                            src={`/api/files/media/${encodeURIComponent(
                              msg.fileAttachment.fileId
                            )}?ticket=${encodeURIComponent(mediaTicket)}`}
                            onError={() =>
                              setMediaLoadErrors((prev) => ({ ...prev, [msg.id]: true }))
                            }
                            className="max-h-64 w-full bg-black"
                          />
                        )}
                      </div>
                    )}

                    <div className="mt-2 flex items-center justify-between gap-2 rounded border border-white/10 bg-[#070A0F] px-2 py-1">
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">file_id</span>
                      <code className="truncate font-mono text-[11px] text-[#7DD3FC]">
                        {msg.fileAttachment.fileId}
                      </code>
                    </div>
                  </div>
                )}

                {msg.poll && (
                  <div className="mt-2 min-w-[240px] rounded-xl border border-white/15 bg-black/35 p-3 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <BarChart2 className="h-3.5 w-3.5 text-[#2AABEE]" />
                      <span>{msg.poll.question}</span>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {msg.poll.options.map((opt) => {
                        const pct =
                          msg.poll!.totalVotes > 0
                            ? Math.round((opt.votes / msg.poll!.totalVotes) * 100)
                            : 0;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onVotePoll && void onVotePoll(msg.id, opt.id)}
                            className={`relative w-full overflow-hidden rounded-lg border px-2.5 py-2 text-left transition ${
                              opt.votedByMe
                                ? 'border-[#2AABEE]/60 bg-[#2AABEE]/10 text-white'
                                : 'border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.07]'
                            }`}
                          >
                            <div
                              className="pointer-events-none absolute inset-y-0 left-0 bg-[#2AABEE]/20 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 font-medium">
                                {opt.votedByMe && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-[#2AABEE]" />
                                )}
                                <span>{opt.text}</span>
                              </span>
                              <span className="font-mono text-[11px] text-slate-300">{pct}%</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2 font-mono text-[11px] text-slate-400">
                      {msg.poll.totalVotes} votes
                    </div>
                  </div>
                )}

                {msg.voiceNote && (
                  <div className="mt-2 flex min-w-[220px] items-center gap-3 rounded-xl border border-white/15 bg-black/35 px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (playingVoiceId === msg.id) {
                          setPlayingVoiceId(null);
                        } else {
                          setVoiceProgress(0);
                          setPlayingVoiceId(msg.id);
                        }
                      }}
                      aria-label={playingVoiceId === msg.id ? 'Pause voice note' : 'Play voice note'}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2AABEE] text-[#061018] transition hover:bg-[#3CB7F5]"
                    >
                      {playingVoiceId === msg.id ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="ml-0.5 h-4 w-4" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex h-7 items-center gap-[2px]">
                        {msg.voiceNote.waveform.map((amp, idx) => {
                          const barProgress = idx / msg.voiceNote!.waveform.length;
                          const active =
                            playingVoiceId === msg.id && barProgress <= voiceProgress;
                          return (
                            <span
                              key={idx}
                              className={`w-1 rounded-full transition-colors ${
                                active ? 'bg-[#2AABEE]' : 'bg-slate-500/70'
                              }`}
                              style={{ height: `${Math.max(16, amp)}%` }}
                            />
                          );
                        })}
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                        <span>{msg.voiceNote.durationSeconds}s</span>
                        <span>Opus · Telegram Voice</span>
                      </div>
                    </div>
                  </div>
                )}

                {msg.reactions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {msg.reactions.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => void onToggleReaction(msg.id, r.emoji)}
                        className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition ${
                          r.reacted
                            ? 'border-[#2AABEE]/50 bg-[#2AABEE]/20 text-white'
                            : 'border-white/10 bg-black/30 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <span>{r.emoji}</span>
                        <span className="font-mono text-[11px]">{r.count}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-slate-400">
                  {msg.pinned && <Pin className="h-3 w-3 text-[#2AABEE]" />}
                  {msg.silent && <BellOff className="h-3 w-3 text-slate-500" />}
                  {remainingSec !== null && (
                    <span className="font-mono text-emerald-400">{remainingSec}s</span>
                  )}
                  {msg.edited && <span>edited</span>}
                  <span className="font-mono">{msg.timestamp}</span>
                  {msg.isOutgoing &&
                    (msg.status === 'read' ? (
                      <CheckCheck className="h-3.5 w-3.5 text-[#2AABEE]" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    ))}
                </div>

                {/* Hover action bar */}
                <div
                  className={`absolute top-1.5 flex items-center gap-0.5 rounded-lg border border-white/10 bg-[#0D1117] p-0.5 opacity-0 shadow-lg transition group-hover:opacity-100 ${
                    msg.isOutgoing ? 'right-full mr-2' : 'left-full ml-2'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setReplyTo(msg)}
                    title="Reply"
                    className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <CornerUpLeft className="h-3.5 w-3.5" />
                  </button>
                  {onForwardMessage && (
                    <button
                      type="button"
                      onClick={() => onForwardMessage(msg)}
                      title={t.forwardTitle}
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Forward className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onPinMessage && (
                    <button
                      type="button"
                      onClick={() =>
                        void onPinMessage(chat.pinnedMessageId === msg.id ? null : msg.id)
                      }
                      title={chat.pinnedMessageId === msg.id ? t.unpinChat : t.pinnedMessageLabel}
                      className={`rounded p-1.5 hover:bg-white/10 ${
                        chat.pinnedMessageId === msg.id
                          ? 'text-[#2AABEE]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setReactionMenuId((id) => (id === msg.id ? null : msg.id))
                    }
                    title="React"
                    className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <Smile className="h-3.5 w-3.5" />
                  </button>
                  {msg.isOutgoing && (
                    <button
                      type="button"
                      onClick={() => startEdit(msg)}
                      title="Edit"
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onDeleteMessage(msg.id)}
                    title="Delete"
                    className="rounded p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {reactionMenuId === msg.id && (
                  <div className="mt-2 flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#0D1117] p-1.5">
                    {QUICK_EMOJIS.slice(0, 6).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          void onToggleReaction(msg.id, emoji);
                          setReactionMenuId(null);
                        }}
                        className="rounded px-1.5 py-0.5 text-sm hover:bg-white/10"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <footer className={`border-t border-white/10 p-3 sm:px-6 ${headerBg}`}>
        {(replyTo || editingMsg) && (
          <div className="mb-2 flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs">
            <div className="min-w-0">
              <span className="font-semibold text-[#2AABEE]">
                {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
              </span>
              <div className="truncate text-slate-400">
                {editingMsg ? editingMsg.text : replyTo?.text}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setEditingMsg(null);
                if (editingMsg) setText('');
              }}
              aria-label="Cancel reply or edit"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {showCodeComposer && (
          <div className="mb-2.5 rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Code2 className="h-4 w-4 text-[#2AABEE]" />
                <span>Prisma Code Snippet</span>
                <select
                  aria-label="Code language"
                  value={codeLanguage}
                  onChange={(e) => setCodeLanguage(e.target.value)}
                  className="rounded border border-white/10 bg-[#11151C] px-2 py-0.5 font-mono text-xs text-white focus:outline-none"
                >
                  {CODE_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowCodeComposer(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Remove
              </button>
            </div>
            <textarea
              rows={4}
              value={codeBody}
              onChange={(e) => setCodeBody(e.target.value)}
              placeholder="Paste or type code to highlight with Prisma..."
              className="w-full rounded border border-white/10 bg-[#06080B] p-2.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
          </div>
        )}

        {showFileComposer && (
          <div className="mb-2.5 rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <Paperclip className="h-4 w-4 text-[#2AABEE]" />
                <span>{t.attachFileIdBtn}</span>
                <select
                  aria-label="Media kind"
                  value={attachMediaKind}
                  onChange={(e) => setAttachMediaKind(e.target.value as TelegramMediaKind)}
                  className="rounded border border-white/10 bg-[#11151C] px-2 py-0.5 font-mono text-xs text-white focus:outline-none"
                >
                  {FILE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <label className="flex cursor-pointer items-center gap-1 rounded border border-[#2AABEE]/40 bg-[#2AABEE]/10 px-2 py-0.5 text-[11px] font-medium text-[#7DD3FC] hover:bg-[#2AABEE]/20">
                  <FileUp className="h-3 w-3" />
                  <span>Choose File</span>
                  <input
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setSelectedUploadFile(f);
                      setUploadError(null);
                      setAttachFileName(f.name);
                      setAttachFileSize(f.size);
                      setAttachMimeType(f.type || 'application/octet-stream');
                      const mime = (f.type || '').toLowerCase();
                      if (mime.startsWith('image/')) setAttachMediaKind('photo');
                      else if (mime.startsWith('video/')) setAttachMediaKind('video');
                      else if (mime.startsWith('audio/')) setAttachMediaKind('audio');
                      else setAttachMediaKind('document');
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowFileComposer(false);
                  setUploadError(null);
                }}
                className="text-xs text-slate-400 hover:text-white"
              >
                Remove
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={attachFileId}
                onChange={(e) => setAttachFileId(e.target.value)}
                placeholder="Paste Telegram file_id (optional)"
                className="rounded border border-white/10 bg-[#06080B] px-2.5 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
              />
              <input
                type="text"
                value={attachFileName}
                onChange={(e) => setAttachFileName(e.target.value)}
                placeholder="File name (e.g. build.apk)"
                className="rounded border border-white/10 bg-[#06080B] px-2.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>{t.maxUploadNote}</span>
              {selectedUploadFile && (
                <span className="font-mono text-[#7DD3FC]">
                  {formatFileSize(selectedUploadFile.size)}
                </span>
              )}
            </div>
            {uploadProgress !== null && (
              <div className="mt-2 space-y-1">
                <div className="flex justify-between font-mono text-[11px] text-[#7DD3FC]">
                  <span>Uploading...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#2AABEE] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            {uploadError && (
              <p className="mt-1.5 text-[11px] text-rose-400">{uploadError}</p>
            )}
          </div>
        )}

        {showPollComposer && (
          <div className="mb-2.5 rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                <BarChart2 className="h-4 w-4 text-[#2AABEE]" />
                <span>{t.createPollBtn}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPollComposer(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Remove
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="mb-2 w-full rounded border border-white/10 bg-[#06080B] px-2.5 py-2 text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
            <div className="space-y-1.5">
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        prev.map((item, i) => (i === idx ? e.target.value : item))
                      )
                    }
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 rounded border border-white/10 bg-[#06080B] px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove poll option"
                      className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="flex items-center gap-1 text-[11px] font-medium text-[#2AABEE] hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add option</span>
                </button>
              )}
            </div>
          </div>
        )}

        {(isRecordingVoice || pendingVoice) && (
          <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  isRecordingVoice ? 'animate-pulse bg-rose-500' : 'bg-[#2AABEE]'
                }`}
              />
              <span className="font-medium text-white">
                {isRecordingVoice
                  ? `Recording ${t.voiceNoteBtn} (${Math.max(1, Math.round(recordingSeconds * 0.35))}s)...`
                  : `${t.voiceNoteBtn} ready (${pendingVoice?.durationSeconds}s)`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isRecordingVoice ? (
                <button
                  type="button"
                  onClick={toggleVoiceRecord}
                  className="flex items-center gap-1 rounded-md bg-rose-500/20 px-2.5 py-1 text-rose-300 hover:bg-rose-500/30"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPendingVoice(null)}
                  className="text-slate-400 hover:text-white"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        )}

        {showEmojiPicker && (
          <div className="mb-2.5 flex flex-wrap gap-1.5 rounded-lg border border-white/10 bg-[#0A0D12] p-2">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setText((prev) => `${prev}${emoji}`)}
                className="rounded-md px-2 py-1 text-base transition hover:bg-white/10"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex items-end gap-1.5">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            title="Emoji picker"
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              showEmojiPicker
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Smile className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowFileComposer((v) => !v)}
            title={t.attachFileIdBtn}
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              showFileComposer
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Paperclip className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowPollComposer((v) => !v)}
            title={t.createPollBtn}
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              showPollComposer
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <BarChart2 className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowCodeComposer((v) => !v)}
            title="Attach Prisma code block"
            className={`hidden h-10 w-9 shrink-0 items-center justify-center rounded-xl transition sm:flex ${
              showCodeComposer
                ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Code2 className="h-4.5 w-4.5" />
          </button>

          <button
            type="button"
            onClick={toggleVoiceRecord}
            title={t.voiceNoteBtn}
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              isRecordingVoice
                ? 'bg-rose-500/20 text-rose-400'
                : pendingVoice
                  ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                  : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Mic className="h-4.5 w-4.5" />
          </button>

          <textarea
            rows={1}
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              chat.kind === 'secret'
                ? 'Write an encrypted message...'
                : `Message ${chat.title}...`
            }
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-xl border border-white/10 bg-[#0A0D12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setSilentSend((v) => !v)}
            title={t.silentSendTitle}
            className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-xl transition ${
              silentSend
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <BellOff className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={
              uploadProgress !== null ||
              (!text.trim() &&
                !(showCodeComposer && codeBody.trim()) &&
                !(showFileComposer && (attachFileId.trim() || attachFileName.trim())) &&
                !(
                  showPollComposer &&
                  pollQuestion.trim() &&
                  pollOptions.filter((o) => o.trim()).length >= 2
                ) &&
                !pendingVoice)
            }
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2AABEE] text-[#061018] transition hover:bg-[#3CB7F5] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </footer>
    </div>
  );
};
