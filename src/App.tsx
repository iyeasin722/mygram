import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  BellOff,
  Bookmark,
  Compass,
  FileCode2,
  Lock,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  Pin,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  addStoryInFirestore,
  auth,
  computeChatPreview,
  createChatInFirestore,
  deleteMessageInFirestore,
  recordTelegramConnectionInFirestore,
  recordTelegramDisconnectInFirestore,
  saveUserPreferencesToFirestore,
  sendMessageInFirestore,
  signInWithGoogle,
  signOutUser,
  subscribeChatMessages,
  subscribeUserChats,
  subscribeUserStories,
  subscribeUserWallet,
  subscribeWalletTransactions,
  syncUserProfileOnLogin,
  updateChatInFirestore,
  updateMessageInFirestore,
  upsertSyncedTelegramDialogInFirestore,
} from './firebase';
import { COPY } from './i18n';
import type {
  AppLanguage,
  BootstrapPayload,
  Chat,
  FileAttachment,
  FolderId,
  Message,
  TelegramAccountInfo,
  TelegramServerStatus,
  UserSettings,
  VoiceAttachment,
  WalletState,
  WalletTxAttachment,
  WsClientEvent,
  WsServerEvent,
} from './types';
import { ChatThread } from './components/ChatThread';
import { DiscoverModal } from './components/DiscoverModal';
import { Epk3InspectorModal } from './components/Epk3InspectorModal';
import { FileIdModal } from './components/FileIdModal';
import { ForwardModal } from './components/ForwardModal';
import { GramWalletModal } from './components/GramWalletModal';
import { LoginView } from './components/LoginView';
import { NewChatModal } from './components/NewChatModal';
import { OpenSourceModal } from './components/OpenSourceModal';
import { PasscodeModal } from './components/PasscodeModal';
import { PublicWatchView } from './components/PublicWatchView';
import { SettingsModal } from './components/SettingsModal';
import { StoriesBar } from './components/StoriesBar';
import { TelegramServerModal } from './components/TelegramServerModal';

const FOLDER_IDS: FolderId[] = ['all', 'following', 'unread', 'secret', 'groups', 'channels'];

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [loginLanguage, setLoginLanguage] = useState<AppLanguage>('bn');
  const initialWatchFileId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('watch') || params.get('file_id') || '').trim() || undefined;
  }, []);
  const [publicWatchMode, setPublicWatchMode] = useState<boolean>(() =>
    Boolean(new URLSearchParams(window.location.search).get('watch') || new URLSearchParams(window.location.search).get('file_id'))
  );

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string>('chat-saved');
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [folder, setFolder] = useState<FolderId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInfoDrawer, setShowInfoDrawer] = useState(true);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [epk3Open, setEpk3Open] = useState(false);
  const [openSourceOpen, setOpenSourceOpen] = useState(false);
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [fileIdOpen, setFileIdOpen] = useState(false);
  const [inspectedFileId, setInspectedFileId] = useState<string | undefined>(undefined);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [passcodePin, setPasscodePin] = useState<string | null>(null);
  const [passcodeModalMode, setPasscodeModalMode] = useState<'setup' | 'locked' | null>(null);
  const [mediaTicket, setMediaTicket] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeConnections, setActiveConnections] = useState(1);
  const [typingByChat, setTypingByChat] = useState<Record<string, Record<string, string>>>({});

  const clientId = useMemo(
    () =>
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tab-${Date.now()}-${Math.random()}`,
    []
  );
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setData(null);
      }
    });
    return unsubscribe;
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const authFetch = useCallback(
    async (input: string, init?: RequestInit) => {
      const token = await getIdToken();
      const headers = new Headers(init?.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [getIdToken]
  );

  const fetchBootstrap = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    try {
      const res = await authFetch('/api/bootstrap');
      if (!res.ok) return;
      const payload: BootstrapPayload = await res.json();
      const syncedSettings = await syncUserProfileOnLogin(auth.currentUser, payload.settings);
      const mergedSettings: UserSettings = {
        ...payload.settings,
        ...syncedSettings,
      };
      setData((prev) => ({
        ...payload,
        settings: mergedSettings,
        chats: prev?.chats.length ? prev.chats : payload.chats,
        messagesByChat: prev ? prev.messagesByChat : payload.messagesByChat,
        stories: prev ? prev.stories : payload.stories,
        wallet: prev ? prev.wallet : payload.wallet,
      }));
      if (payload.chats.length > 0 && auth.currentUser) {
        const uid = auth.currentUser.uid;
        for (let i = 0; i < payload.chats.length; i += 1) {
          const c = payload.chats[i];
          await upsertSyncedTelegramDialogInFirestore(
            uid,
            c,
            payload.messagesByChat[c.id] ?? [],
            Date.now() - i * 10
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (authReady && authUser) {
      void fetchBootstrap();
      void authFetch('/api/files/media-ticket', { method: 'POST' })
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { ticket?: string } | null) => {
          if (res?.ticket) setMediaTicket(res.ticket);
        })
        .catch(() => {});
    } else {
      setMediaTicket(null);
    }
  }, [authReady, authUser, fetchBootstrap, authFetch]);

  // Real-time Cloud Firestore listeners (chats, stories, wallet, transactions)
  useEffect(() => {
    if (!authReady || !authUser) return;
    const uid = authUser.uid;

    const unsubChats = subscribeUserChats(uid, (fsChats) => {
      setData((prev) => (prev ? { ...prev, chats: fsChats } : prev));
      setActiveChatId((curr) =>
        fsChats.some((c) => c.id === curr) ? curr : fsChats[0]?.id ?? curr
      );
    });

    const unsubStories = subscribeUserStories(uid, (fsStories) => {
      setData((prev) => (prev ? { ...prev, stories: fsStories } : prev));
    });

    const unsubWallet = subscribeUserWallet(uid, (walletMeta) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              wallet: {
                ...walletMeta,
                transactions: prev.wallet.transactions,
              },
            }
          : prev
      );
    });

    const unsubTxs = subscribeWalletTransactions(uid, (txs) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              wallet: {
                ...prev.wallet,
                transactions: txs,
              },
            }
          : prev
      );
    });

    return () => {
      unsubChats();
      unsubStories();
      unsubWallet();
      unsubTxs();
    };
  }, [authReady, authUser]);

  // Real-time Cloud Firestore listener for the currently active chat thread
  useEffect(() => {
    if (!authReady || !authUser || !activeChatId) return;
    const unsubMessages = subscribeChatMessages(authUser.uid, activeChatId, (msgs) => {
      setData((prev) =>
        prev
          ? {
              ...prev,
              messagesByChat: {
                ...prev.messagesByChat,
                [activeChatId]: msgs,
              },
            }
          : prev
      );
    });
    return unsubMessages;
  }, [authReady, authUser, activeChatId]);

  useEffect(() => {
    if (!authReady || !authUser) return;
    let closedByUnmount = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = async () => {
      if (closedByUnmount || !auth.currentUser) return;
      const token = await auth.currentUser.getIdToken();
      if (closedByUnmount) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        const authEvent: WsClientEvent = { type: 'auth', token };
        socket.send(JSON.stringify(authEvent));
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsServerEvent;
          if (msg.type === 'auth:ok') {
            setWsConnected(true);
            if (attempt > 0) {
              void fetchBootstrap();
            }
            attempt = 0;
            return;
          }
          if (msg.type === 'presence:sync') {
            setActiveConnections(msg.activeConnections);
            return;
          }
          if (msg.type === 'typing:update') {
            if (msg.clientId === clientId) return;
            setTypingByChat((prev) => {
              const current = { ...(prev[msg.chatId] ?? {}) };
              if (msg.isTyping) {
                current[msg.clientId] = msg.senderName;
              } else {
                delete current[msg.clientId];
              }
              return { ...prev, [msg.chatId]: current };
            });
            return;
          }
          if (msg.type === 'chat:created') {
            if (auth.currentUser) {
              void upsertSyncedTelegramDialogInFirestore(
                auth.currentUser.uid,
                msg.chat,
                msg.messages,
                Date.now()
              );
            }
            return;
          }
          if (msg.type === 'chat:updated') {
            if (auth.currentUser) {
              void updateChatInFirestore(auth.currentUser.uid, msg.chat.id, msg.chat);
            }
            return;
          }
          if (msg.type === 'message:created') {
            const normalized: Message =
              msg.message.senderClientId && msg.message.senderClientId !== clientId
                ? { ...msg.message, isOutgoing: false }
                : msg.message;
            if (auth.currentUser) {
              void sendMessageInFirestore(auth.currentUser.uid, msg.chat, normalized);
            }
            return;
          }
          if (msg.type === 'message:updated') {
            setData((prev) => {
              if (!prev) return prev;
              const list = prev.messagesByChat[msg.message.chatId] ?? [];
              return {
                ...prev,
                chats: msg.chat
                  ? prev.chats.map((c) => (c.id === msg.chat!.id ? msg.chat! : c))
                  : prev.chats,
                messagesByChat: {
                  ...prev.messagesByChat,
                  [msg.message.chatId]: list.map((m) =>
                    m.id === msg.message.id
                      ? { ...msg.message, isOutgoing: m.isOutgoing }
                      : m
                  ),
                },
              };
            });
            return;
          }
          if (msg.type === 'story:created') {
            setData((prev) => {
              if (!prev || prev.stories.some((s) => s.id === msg.story.id)) return prev;
              return { ...prev, stories: [msg.story, ...prev.stories] };
            });
            return;
          }
          if (msg.type === 'message:deleted') {
            setData((prev) => {
              if (!prev) return prev;
              const list = prev.messagesByChat[msg.chatId] ?? [];
              return {
                ...prev,
                chats: msg.chat
                  ? prev.chats.map((c) => (c.id === msg.chat!.id ? msg.chat! : c))
                  : prev.chats,
                messagesByChat: {
                  ...prev.messagesByChat,
                  [msg.chatId]: list.filter((m) => m.id !== msg.messageId),
                },
              };
            });
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount) {
          attempt += 1;
          const delay = Math.min(5000, 500 * attempt);
          reconnectTimer = window.setTimeout(() => void connect(), delay);
        }
      };
    };

    void connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [authReady, authUser, clientId, fetchBootstrap]);

  const filteredChats = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return [...data.chats]
      .filter((c) => {
        if (folder === 'following' && !c.isFollowed) return false;
        if (folder === 'unread' && c.unreadCount === 0) return false;
        if (folder === 'secret' && c.kind !== 'secret') return false;
        if (folder === 'groups' && c.kind !== 'group') return false;
        if (folder === 'channels' && c.kind !== 'channel') return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.lastMessagePreview.toLowerCase().includes(q) ||
          (c.handle?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [data, folder, searchQuery]);

  const activeChat = useMemo(
    () => data?.chats.find((c) => c.id === activeChatId) ?? data?.chats[0] ?? null,
    [data, activeChatId]
  );

  const activeMessages = useMemo(
    () => (activeChat && data ? data.messagesByChat[activeChat.id] ?? [] : []),
    [data, activeChat]
  );

  const chatFiles = useMemo(() => {
    if (!data) return [];
    const list: Array<{ chatTitle: string; attachment: FileAttachment }> = [];
    for (const chat of data.chats) {
      const msgs = data.messagesByChat[chat.id] ?? [];
      for (const m of msgs) {
        if (m.fileAttachment) {
          list.push({ chatTitle: chat.title, attachment: m.fileAttachment });
        }
      }
    }
    return list;
  }, [data]);

  const selectChat = async (chat: Chat) => {
    setActiveChatId(chat.id);
    setMobileShowThread(true);
    if (chat.unreadCount > 0) {
      await handleUpdateChat(chat.id, { unreadCount: 0 });
    }
  };

  const handleCreateChat = async (title: string, kind: Chat['kind']) => {
    if (!auth.currentUser) return;
    const trimmed = title.trim();
    if (!trimmed) return;
    const words = trimmed.split(/\s+/).filter(Boolean);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : trimmed.slice(0, 2).toUpperCase();
    const palette = ['#2AABEE', '#10B981', '#6366F1', '#F59E0B', '#EC4899'];
    const avatarColor = palette[(data?.chats.length ?? 0) % palette.length];
    const id = `chat-${Date.now()}`;

    let fingerprint: string | undefined;
    if (kind === 'secret') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      fingerprint = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join('')
        .match(/.{1,4}/g)
        ?.join(' ');
    }

    const timeNow = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const newChat: Chat = {
      id,
      title: trimmed,
      handle: `@${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      kind,
      avatarColor,
      avatarInitials: initials || 'CH',
      online: kind === 'direct' || kind === 'secret',
      memberCount: kind === 'group' || kind === 'channel' ? 1 : undefined,
      isFollowed: true,
      followerCount: 1,
      unreadCount: 0,
      pinned: false,
      muted: false,
      description:
        kind === 'secret'
          ? 'End-to-end encrypted secret chat backed by tde2e key exchange.'
          : kind === 'channel'
            ? 'Broadcast channel synced in real time.'
            : 'Real-time cloud conversation in mygram.',
      selfDestructSeconds: kind === 'secret' ? 30 : undefined,
      e2eFingerprint: fingerprint,
      lastMessagePreview:
        kind === 'secret' ? 'Secret chat created with tde2e keys' : 'Chat created',
      lastMessageTime: timeNow,
      isTelegramSynced: false,
    };

    const initialMsg: Message = {
      id: `m-${Date.now()}`,
      chatId: id,
      senderId: 'system',
      senderName: newChat.title,
      text:
        kind === 'secret'
          ? `Encrypted session initialized. Key fingerprint: ${fingerprint}`
          : `Started conversation with ${newChat.title}.`,
      timestamp: timeNow,
      isOutgoing: false,
      status: 'read',
      reactions: [],
    };

    await createChatInFirestore(auth.currentUser.uid, newChat, initialMsg);
    setActiveChatId(id);
    setMobileShowThread(true);
  };

  const handleToggleFollow = async (chat: Chat) => {
    if (!auth.currentUser) return;
    const nextFollowed = !chat.isFollowed;
    if (chat.id.startsWith('tg-')) {
      await authFetch(`/api/chats/${chat.id}/follow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ follow: nextFollowed }),
      });
    }
    const delta = nextFollowed ? 1 : -1;
    const patch: Partial<Chat> = {
      isFollowed: nextFollowed,
      followerCount: Math.max(0, chat.followerCount + delta),
      ...(typeof chat.memberCount === 'number'
        ? { memberCount: Math.max(0, chat.memberCount + delta) }
        : {}),
    };
    await updateChatInFirestore(auth.currentUser.uid, chat.id, patch);
  };

  const handleTypingChange = useCallback(
    (chatId: string, isTyping: boolean) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !data) return;
      const event: WsClientEvent = {
        type: 'typing:set',
        chatId,
        senderName: data.settings.displayName,
        isTyping,
        clientId,
      };
      ws.send(JSON.stringify(event));
    },
    [clientId, data]
  );

  const handleUpdateChat = async (chatId: string, patch: Partial<Chat>) => {
    if (!auth.currentUser) return;
    const nextPatch = { ...patch };
    if (typeof nextPatch.broadcastLive === 'boolean') {
      const target = data?.chats.find((c) => c.id === chatId);
      nextPatch.broadcastListeners = nextPatch.broadcastLive
        ? target?.broadcastListeners || 1
        : 0;
    }
    await updateChatInFirestore(auth.currentUser.uid, chatId, nextPatch);
  };

  const handleSendMessage = async (
    chatId: string,
    payload: {
      text: string;
      replyToId?: string;
      forwardedFrom?: string;
      silent?: boolean;
      codeBlock?: { language: string; code: string };
      walletTx?: WalletTxAttachment;
      fileAttachment?: Partial<FileAttachment>;
      poll?: { question: string; options: string[] };
      voiceNote?: VoiceAttachment;
    }
  ) => {
    if (!auth.currentUser || !data) return;
    const targetChat = data.chats.find((c) => c.id === chatId);
    if (!targetChat) return;

    let resolvedFile: FileAttachment | undefined;
    if (payload.fileAttachment) {
      if (payload.fileAttachment.fileId && payload.fileAttachment.fileUniqueId) {
        resolvedFile = payload.fileAttachment as FileAttachment;
      } else {
        const regRes = await authFetch('/api/files/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload.fileAttachment),
        });
        if (regRes.ok) {
          resolvedFile = (await regRes.json()) as FileAttachment;
        }
      }
    }

    let resolvedPoll: Message['poll'] | undefined;
    if (payload.poll?.question.trim() && payload.poll.options.length >= 2) {
      const cleanedOpts = payload.poll.options
        .map((t, idx) =>
          t.trim()
            ? { id: `opt-${Date.now()}-${idx}`, text: t.trim().slice(0, 100), votes: 0, votedByMe: false }
            : null
        )
        .filter((o): o is NonNullable<typeof o> => o !== null)
        .slice(0, 6);
      if (cleanedOpts.length >= 2) {
        resolvedPoll = {
          question: payload.poll.question.trim().slice(0, 200),
          options: cleanedOpts,
          totalVotes: 0,
        };
      }
    }

    if (chatId.startsWith('tg-')) {
      const res = await authFetch(`/api/chats/${chatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          fileAttachment: resolvedFile,
        }),
      });
      if (!res.ok) return;
      const { message: tgSent } = (await res.json()) as { message: Message };
      const enriched: Message = {
        ...tgSent,
        senderClientId: clientId,
        replyToId: payload.replyToId,
        forwardedFrom: payload.forwardedFrom,
        silent: payload.silent || undefined,
        codeBlock: payload.codeBlock,
        walletTx: payload.walletTx,
        fileAttachment: resolvedFile ?? tgSent.fileAttachment,
        poll: resolvedPoll,
        voiceNote: payload.voiceNote,
      };
      await sendMessageInFirestore(auth.currentUser.uid, targetChat, enriched);
      return;
    }

    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const expiresAt =
      targetChat.kind === 'secret' &&
      targetChat.selfDestructSeconds &&
      targetChat.selfDestructSeconds > 0
        ? Date.now() + targetChat.selfDestructSeconds * 1000
        : undefined;

    const message: Message = {
      id: `m-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      chatId,
      senderId: 'me',
      senderClientId: clientId,
      senderName: data.settings.displayName,
      senderHandle: `@${data.settings.username}`,
      text: payload.text.trim(),
      timestamp: nowTime,
      isOutgoing: true,
      status: 'read',
      replyToId: payload.replyToId,
      forwardedFrom: payload.forwardedFrom,
      silent: payload.silent || undefined,
      codeBlock: payload.codeBlock?.code ? payload.codeBlock : undefined,
      walletTx: payload.walletTx,
      fileAttachment: resolvedFile,
      poll: resolvedPoll,
      voiceNote: payload.voiceNote,
      reactions: [],
      expiresAt,
    };

    await sendMessageInFirestore(auth.currentUser.uid, targetChat, message);
  };

  const handleEditMessage = async (messageId: string, text: string) => {
    if (!auth.currentUser || !activeChat || !text.trim()) return;
    const msgs = data?.messagesByChat[activeChat.id] ?? [];
    const target = msgs.find((m) => m.id === messageId);
    if (!target) return;
    const nextText = text.trim();
    const isLast = msgs[msgs.length - 1]?.id === messageId;
    await updateMessageInFirestore(
      auth.currentUser.uid,
      activeChat.id,
      messageId,
      { text: nextText, edited: true },
      isLast
        ? {
            preview: computeChatPreview({ ...target, text: nextText }),
            time: target.timestamp,
          }
        : undefined
    );
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!auth.currentUser || !activeChat) return;
    const remaining = (data?.messagesByChat[activeChat.id] ?? []).filter((m) => m.id !== messageId);
    const last = remaining[remaining.length - 1];
    const nextPreview = last ? computeChatPreview(last) : 'No messages';
    await deleteMessageInFirestore(auth.currentUser.uid, activeChat.id, messageId, nextPreview);
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!auth.currentUser || !activeChat) return;
    const msgs = data?.messagesByChat[activeChat.id] ?? [];
    const target = msgs.find((m) => m.id === messageId);
    if (!target) return;
    const nextReactions = target.reactions.map((r) => ({ ...r }));
    const existing = nextReactions.find((r) => r.emoji === emoji);
    if (existing) {
      if (existing.reacted) {
        existing.count -= 1;
        existing.reacted = false;
      } else {
        existing.count += 1;
        existing.reacted = true;
      }
    } else {
      nextReactions.push({ emoji, count: 1, reacted: true });
    }
    const cleaned = nextReactions.filter((r) => r.count > 0);
    await updateMessageInFirestore(auth.currentUser.uid, activeChat.id, messageId, {
      reactions: cleaned,
    });
  };

  const handlePinMessage = async (messageId: string | null) => {
    if (!auth.currentUser || !activeChat) return;
    const msgs = data?.messagesByChat[activeChat.id] ?? [];
    for (const m of msgs) {
      const nextPinned = messageId !== null && m.id === messageId;
      if (Boolean(m.pinned) !== nextPinned) {
        await updateMessageInFirestore(auth.currentUser.uid, activeChat.id, m.id, {
          pinned: nextPinned,
        });
      }
    }
    await updateChatInFirestore(auth.currentUser.uid, activeChat.id, {
      pinnedMessageId: messageId ?? '',
    });
  };

  const handleVotePoll = async (messageId: string, optionId: string) => {
    if (!auth.currentUser || !activeChat) return;
    const msgs = data?.messagesByChat[activeChat.id] ?? [];
    const target = msgs.find((m) => m.id === messageId);
    if (!target?.poll) return;
    const nextOptions = target.poll.options.map((o) => ({ ...o }));
    const clicked = nextOptions.find((o) => o.id === optionId);
    if (!clicked) return;
    const wasVoted = Boolean(clicked.votedByMe);
    for (const opt of nextOptions) {
      if (opt.votedByMe) {
        opt.votes = Math.max(0, opt.votes - 1);
        opt.votedByMe = false;
      }
    }
    if (!wasVoted) {
      clicked.votes += 1;
      clicked.votedByMe = true;
    }
    const totalVotes = nextOptions.reduce((sum, o) => sum + o.votes, 0);
    await updateMessageInFirestore(auth.currentUser.uid, activeChat.id, messageId, {
      poll: {
        ...target.poll,
        options: nextOptions,
        totalVotes,
      },
    });
  };

  const handleAddStory = async (storyText: string) => {
    if (!auth.currentUser) return;
    const trimmed = storyText.trim().slice(0, 280);
    if (!trimmed) return;
    const authorName = data?.settings.displayName || auth.currentUser.displayName || 'mygram User';
    const words = authorName.split(/\s+/).filter(Boolean);
    const authorInitials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : authorName.slice(0, 2).toUpperCase();
    const palette = ['#2AABEE', '#10B981', '#6366F1', '#F59E0B', '#EC4899'];
    await addStoryInFirestore(auth.currentUser.uid, {
      id: `st-${Date.now()}`,
      authorName,
      authorInitials: authorInitials || 'U',
      avatarColor: palette[(data?.stories.length ?? 0) % palette.length],
      text: trimmed,
      createdAt: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
      viewed: false,
    });
  };

  const handleForwardToChat = async (targetChatId: string, msg: Message) => {
    await handleSendMessage(targetChatId, {
      text: msg.text,
      forwardedFrom: msg.forwardedFrom || msg.senderName,
      codeBlock: msg.codeBlock,
      walletTx: msg.walletTx,
      fileAttachment: msg.fileAttachment,
      voiceNote: msg.voiceNote,
    });
    setActiveChatId(targetChatId);
    setMobileShowThread(true);
  };

  const handleSaveSettings = async (patch: Partial<UserSettings>) => {
    const res = await authFetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data?.settings, ...patch }),
    });
    if (!res.ok) return;
    const updated: UserSettings = await res.json();
    if (auth.currentUser) {
      await saveUserPreferencesToFirestore(auth.currentUser, updated);
    }
    setData((prev) => (prev ? { ...prev, settings: updated } : prev));
  };

  const handleWalletUpdated = (nextWallet: WalletState) => {
    setData((prev) => (prev ? { ...prev, wallet: nextWallet } : prev));
  };

  const handleTelegramStatusChange = useCallback((telegram: TelegramServerStatus) => {
    setData((prev) => (prev ? { ...prev, telegram } : prev));
  }, []);

  const handleTelegramSyncChats = useCallback(async () => {
    if (!auth.currentUser) return;
    const res = await authFetch('/api/telegram/sync', { method: 'POST' });
    if (!res.ok) return;
    const synced = (await res.json()) as {
      chats: Chat[];
      messagesByChat: Record<string, Message[]>;
    };
    const uid = auth.currentUser.uid;
    for (let i = 0; i < synced.chats.length; i += 1) {
      const c = synced.chats[i];
      await upsertSyncedTelegramDialogInFirestore(
        uid,
        c,
        synced.messagesByChat[c.id] ?? [],
        Date.now() - i * 10
      );
    }
  }, [authFetch]);

  const handleTelegramConnectedAccount = useCallback(async (account: TelegramAccountInfo) => {
    if (auth.currentUser) {
      await recordTelegramConnectionInFirestore(auth.currentUser, account);
    }
  }, []);

  const handleTelegramDisconnectedAccount = useCallback(async () => {
    if (auth.currentUser) {
      await recordTelegramDisconnectInFirestore(auth.currentUser);
    }
    await fetchBootstrap();
  }, [fetchBootstrap]);

  if (!authReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#090B0E] text-sm text-slate-400">
        Loading mygram...
      </div>
    );
  }

  if (!authUser) {
    if (publicWatchMode) {
      return (
        <PublicWatchView
          language={loginLanguage}
          initialFileId={initialWatchFileId}
          onChangeLanguage={setLoginLanguage}
          onGoToLogin={() => setPublicWatchMode(false)}
        />
      );
    }
    return (
      <LoginView
        language={loginLanguage}
        onChangeLanguage={setLoginLanguage}
        onSignInGoogle={async () => {
          await signInWithGoogle();
        }}
        onOpenPublicWatch={() => setPublicWatchMode(true)}
      />
    );
  }

  if (loading || !data) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#090B0E] text-sm text-slate-400">
        Loading mygram...
      </div>
    );
  }

  const t = COPY[data.settings.language];
  const sidebarBg = data.settings.amoledBlack ? 'bg-[#050608]' : 'bg-[#0D1117]';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-black text-[#EDF1F7]">
      {/* Left Navigation & Chat List */}
      <aside
        className={`${
          mobileShowThread ? 'hidden md:flex' : 'flex'
        } h-full w-full shrink-0 flex-col border-r border-white/10 md:w-80 lg:w-[340px] ${sidebarBg}`}
      >
        {/* Top App Bar */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2AABEE] text-xs font-bold text-[#061018]">
              MG
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white">{t.appName}</h1>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span>
                  {wsConnected
                    ? `${t.realtimeConnected} · ${activeConnections}`
                    : t.realtimeReconnecting}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() =>
                void handleSaveSettings({
                  language: data.settings.language === 'bn' ? 'en' : 'bn',
                })
              }
              title={t.languageLabel}
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              {data.settings.language === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button
              type="button"
              onClick={() => setTelegramOpen(true)}
              title={t.telegramServerTitle}
              className={`rounded-lg p-1.5 transition hover:bg-white/10 ${
                data.telegram.connected ? 'text-emerald-400' : 'text-[#2AABEE]'
              }`}
            >
              <Server className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDiscoverOpen(true)}
              title={t.discoverTitle}
              className="rounded-lg p-1.5 text-[#2AABEE] transition hover:bg-white/10"
            >
              <Compass className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setOpenSourceOpen(true)}
              title={t.openSourceTitle}
              className="rounded-lg p-1.5 text-emerald-400 transition hover:bg-white/10 hover:text-emerald-300"
            >
              <ShieldCheck className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectedFileId(undefined);
                setFileIdOpen(true);
              }}
              title={t.fileIdTitle}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <FileCode2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setEpk3Open(true)}
              title={t.epk3Pack}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Sparkles className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setWalletOpen(true)}
              title={t.gramWallet}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Wallet className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPasscodeModalMode(passcodePin ? 'locked' : 'setup')}
              title={t.passcodeLockTitle}
              className={`rounded-lg p-1.5 transition hover:bg-white/10 ${
                passcodePin ? 'text-emerald-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Lock className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title={t.settingsTitle}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              title={t.signOut}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        <StoriesBar
          stories={data.stories}
          language={data.settings.language}
          onAddStory={handleAddStory}
        />

        {/* Search + New Chat */}
        <div className="flex items-center gap-2 px-3 pt-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-lg border border-white/10 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            title="New conversation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2AABEE] text-[#061018] transition hover:bg-[#3CB7F5]"
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
        </div>

        {/* Folder Tabs */}
        <div className="mt-3 flex gap-1 overflow-x-auto border-b border-white/10 px-3 pb-2">
          {FOLDER_IDS.map((id) => {
            const active = folder === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setFolder(id)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-[#2AABEE]/15 text-[#2AABEE]'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                {t.folders[id]}
              </button>
            );
          })}
        </div>

        {/* Chat List */}
        <div className="flex-1 overflow-y-auto p-2">
          {filteredChats.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-slate-500">
              {t.noMatchingChats}
            </div>
          )}

          {filteredChats.map((chat) => {
            const selected = activeChat?.id === chat.id;
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => void selectChat(chat)}
                className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  selected ? 'bg-[#17212B]' : 'hover:bg-white/[0.04]'
                }`}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
                  style={{ backgroundColor: chat.avatarColor }}
                >
                  {chat.kind === 'saved' ? <Bookmark className="h-5 w-5" /> : chat.avatarInitials}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {chat.kind === 'secret' && (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      )}
                      {chat.kind === 'channel' && (
                        <Megaphone className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                      )}
                      {chat.kind === 'group' && (
                        <Users className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      )}
                      <span className="truncate text-sm font-semibold text-white">
                        {chat.title}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      {chat.lastMessageTime}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-slate-400">{chat.lastMessagePreview}</p>
                    <div className="flex shrink-0 items-center gap-1">
                      {chat.pinned && <Pin className="h-3 w-3 text-slate-500" />}
                      {chat.muted && <BellOff className="h-3 w-3 text-slate-500" />}
                      {chat.unreadCount > 0 && (
                        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2AABEE] px-1.5 font-mono text-[11px] font-semibold text-[#061018]">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Account Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-3 py-2.5 text-xs">
          <div className="min-w-0">
            <div className="truncate font-semibold text-white">{data.settings.displayName}</div>
            <div className="truncate text-[11px] text-slate-400">{authUser.email}</div>
          </div>
          <button
            type="button"
            onClick={() => setTelegramOpen(true)}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
              data.telegram.connected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-[#2AABEE]/15 text-[#2AABEE] hover:bg-[#2AABEE]/25'
            }`}
          >
            {data.telegram.connected ? `DC${data.telegram.account?.dcId ?? 2}` : 'MTProto'}
          </button>
        </div>
      </aside>

      {/* Center Thread */}
      <main
        className={`${
          mobileShowThread ? 'flex' : 'hidden md:flex'
        } h-full min-w-0 flex-1 flex-col`}
      >
        {activeChat ? (
          <ChatThread
            chat={activeChat}
            messages={activeMessages}
            settings={data.settings}
            showInfoDrawer={showInfoDrawer}
            typingUsers={Object.values(typingByChat[activeChat.id] ?? {})}
            onBackMobile={() => setMobileShowThread(false)}
            onToggleInfoDrawer={() => setShowInfoDrawer((v) => !v)}
            onSendMessage={(payload) => handleSendMessage(activeChat.id, payload)}
            onEditMessage={handleEditMessage}
            onDeleteMessage={handleDeleteMessage}
            onToggleReaction={handleToggleReaction}
            onPinMessage={handlePinMessage}
            onVotePoll={handleVotePoll}
            onForwardMessage={(msg) => setForwardMsg(msg)}
            onUpdateChat={(patch) => handleUpdateChat(activeChat.id, patch)}
            onToggleFollow={() => handleToggleFollow(activeChat)}
            onTypingChange={(isTyping) => handleTypingChange(activeChat.id, isTyping)}
            onOpenWallet={() => setWalletOpen(true)}
            mediaTicket={mediaTicket}
            getIdToken={getIdToken}
            onInspectFileId={(fileId) => {
              setInspectedFileId(fileId);
              setFileIdOpen(true);
            }}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
            {t.selectChatPrompt}
          </div>
        )}
      </main>

      {/* Right Info Drawer */}
      {showInfoDrawer && activeChat && (
        <aside
          className={`hidden h-full w-72 shrink-0 flex-col border-l border-white/10 xl:flex ${sidebarBg}`}
        >
          <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
            <span className="text-sm font-semibold text-white">{t.chatInfo}</span>
            <button
              type="button"
              onClick={() => setShowInfoDrawer(false)}
              aria-label="Close info drawer"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-4">
            <div className="flex flex-col items-center text-center">
              <div
                className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white"
                style={{ backgroundColor: activeChat.avatarColor }}
              >
                {activeChat.kind === 'saved' ? (
                  <Bookmark className="h-7 w-7" />
                ) : (
                  activeChat.avatarInitials
                )}
              </div>
              <h3 className="mt-3 text-base font-semibold text-white">{activeChat.title}</h3>
              {activeChat.handle && (
                <p className="text-xs text-[#2AABEE]">{activeChat.handle}</p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                {activeChat.description}
              </p>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4">
              {activeChat.kind !== 'saved' && (
                <button
                  type="button"
                  onClick={() => void handleToggleFollow(activeChat)}
                  className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 transition hover:bg-white/[0.07]"
                >
                  <span className="flex items-center gap-2">
                    {activeChat.isFollowed ? (
                      <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5 text-[#2AABEE]" />
                    )}
                    <span>{activeChat.isFollowed ? t.following : t.follow}</span>
                  </span>
                  <span className="font-mono text-slate-400">
                    {activeChat.followerCount.toLocaleString()}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  void handleUpdateChat(activeChat.id, { pinned: !activeChat.pinned })
                }
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <Pin className="h-3.5 w-3.5 text-slate-400" />
                  <span>{activeChat.pinned ? t.unpinChat : t.pinToTop}</span>
                </span>
                <span className="text-slate-400">{activeChat.pinned ? t.on : t.off}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleUpdateChat(activeChat.id, { muted: !activeChat.muted })
                }
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  {activeChat.muted ? (
                    <BellOff className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <Bell className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  <span>{t.notifications}</span>
                </span>
                <span className="text-slate-400">{activeChat.muted ? t.muted : t.active}</span>
              </button>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-4 text-xs">
              <div className="font-semibold text-slate-300">{t.clientTools}</div>
              <button
                type="button"
                onClick={() => setTelegramOpen(true)}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-[#2AABEE]" />
                  <span>{t.telegramServerTitle}</span>
                </span>
                <span
                  className={`font-mono ${
                    data.telegram.connected ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {data.telegram.connected ? 'LIVE' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDiscoverOpen(true)}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <Compass className="h-3.5 w-3.5 text-[#2AABEE]" />
                  <span>{t.discoverTitle}</span>
                </span>
                <span className="font-mono text-slate-400">
                  {data.chats.filter((c) => c.kind !== 'saved').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setWalletOpen(true)}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <Wallet className="h-3.5 w-3.5 text-[#2AABEE]" />
                  <span>{t.gramWallet}</span>
                </span>
                <span className="font-mono text-slate-400">
                  {data.wallet.balanceTon.toFixed(2)} TON
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInspectedFileId(undefined);
                  setFileIdOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 text-[#2AABEE]" />
                  <span>{t.fileIdTitle}</span>
                </span>
                <span className="font-mono text-slate-400">{chatFiles.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setEpk3Open(true)}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-[#2AABEE]" />
                  <span>{t.epk3Pack}</span>
                </span>
                <span className="font-mono text-slate-400">
                  {data.epk3Stats.emojiCount.toLocaleString()}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setOpenSourceOpen(true)}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-slate-200 transition hover:bg-white/[0.07]"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="truncate">{t.openSourceTitle}</span>
                </span>
                <span className="font-mono text-emerald-400">GPL</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Modals */}
      <NewChatModal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onCreate={handleCreateChat}
      />
      <SettingsModal
        open={settingsOpen}
        settings={data.settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
      <GramWalletModal
        open={walletOpen}
        wallet={data.wallet}
        activeChatTitle={activeChat?.title}
        getIdToken={getIdToken}
        onClose={() => setWalletOpen(false)}
        onWalletUpdated={handleWalletUpdated}
        onShareTxToChat={
          activeChat
            ? async (tx) => {
                await handleSendMessage(activeChat.id, {
                  text: `Sent ${tx.amountTon} TON`,
                  walletTx: tx,
                });
              }
            : undefined
        }
      />
      <Epk3InspectorModal
        open={epk3Open}
        stats={data.epk3Stats}
        onClose={() => setEpk3Open(false)}
      />
      <OpenSourceModal
        open={openSourceOpen}
        language={data.settings.language}
        onClose={() => setOpenSourceOpen(false)}
      />
      <DiscoverModal
        open={discoverOpen}
        language={data.settings.language}
        chats={data.chats}
        telegramConnected={data.telegram.connected}
        getIdToken={getIdToken}
        onClose={() => setDiscoverOpen(false)}
        onToggleFollow={handleToggleFollow}
        onTelegramJoined={(chat, messages) => {
          if (auth.currentUser) {
            void upsertSyncedTelegramDialogInFirestore(
              auth.currentUser.uid,
              chat,
              messages,
              Date.now()
            );
          }
          setData((prev) => {
            if (!prev) return prev;
            const filtered = prev.chats.filter((c) => c.id !== chat.id);
            return {
              ...prev,
              chats: [chat, ...filtered],
              messagesByChat: {
                ...prev.messagesByChat,
                [chat.id]: messages,
              },
            };
          });
        }}
        onOpenChat={(chat) => void selectChat(chat)}
      />
      <TelegramServerModal
        open={telegramOpen}
        language={data.settings.language}
        status={data.telegram}
        getIdToken={getIdToken}
        onStatusChange={handleTelegramStatusChange}
        onSyncChats={handleTelegramSyncChats}
        onConnectedAccount={handleTelegramConnectedAccount}
        onDisconnectedAccount={handleTelegramDisconnectedAccount}
        onClose={() => setTelegramOpen(false)}
      />
      <FileIdModal
        open={fileIdOpen}
        language={data.settings.language}
        initialFileId={inspectedFileId}
        chatFiles={chatFiles}
        activeChatTitle={activeChat?.title}
        mediaTicket={mediaTicket}
        getIdToken={getIdToken}
        onSendFileToActiveChat={
          activeChat
            ? async (attachment) => {
                await handleSendMessage(activeChat.id, {
                  text: `Shared file: ${attachment.fileName}`,
                  fileAttachment: attachment,
                });
              }
            : undefined
        }
        onClose={() => setFileIdOpen(false)}
      />
      <ForwardModal
        message={forwardMsg}
        chats={data.chats}
        language={data.settings.language}
        onForwardToChat={handleForwardToChat}
        onClose={() => setForwardMsg(null)}
      />
      <PasscodeModal
        mode={passcodeModalMode}
        expectedPasscode={passcodePin}
        language={data.settings.language}
        onSetPasscode={(pin) => {
          setPasscodePin(pin);
        }}
        onDisablePasscode={() => {
          setPasscodePin(null);
          setPasscodeModalMode(null);
        }}
        onUnlock={() => setPasscodeModalMode(null)}
        onClose={() => setPasscodeModalMode(null)}
      />
    </div>
  );
}

export default App;
