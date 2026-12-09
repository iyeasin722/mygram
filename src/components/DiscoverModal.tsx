import React, { useEffect, useMemo, useState } from 'react';
import { Check, Compass, Link2, Search, UserCheck, UserPlus, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, Chat, Message } from '../types';

interface DiscoverModalProps {
  open: boolean;
  language: AppLanguage;
  chats: Chat[];
  telegramConnected: boolean;
  getIdToken: () => Promise<string | null>;
  onClose: () => void;
  onToggleFollow: (chat: Chat) => Promise<void>;
  onTelegramJoined: (chat: Chat, messages: Message[]) => void;
  onOpenChat: (chat: Chat) => void;
}

export const DiscoverModal: React.FC<DiscoverModalProps> = ({
  open,
  language,
  chats,
  telegramConnected,
  getIdToken,
  onClose,
  onToggleFollow,
  onTelegramJoined,
  onOpenChat,
}) => {
  const t = COPY[language];
  const [query, setQuery] = useState('');
  const [joinTarget, setJoinTarget] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [remoteResults, setRemoteResults] = useState<Chat[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !telegramConnected || query.trim().length < 2) {
      setRemoteResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetch(
          `/api/telegram/search?q=${encodeURIComponent(query.trim())}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { results?: Chat[] };
          setRemoteResults(data.results ?? []);
        }
      } catch {
        // Ignore transient search error
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, telegramConnected, query, getIdToken]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const localFiltered = chats
      .filter((c) => c.kind !== 'saved')
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          (c.handle?.toLowerCase().includes(q) ?? false) ||
          c.description.toLowerCase().includes(q)
        );
      });
    const existingIds = new Set(localFiltered.map((c) => c.id));
    const extras = remoteResults.filter((r) => !existingIds.has(r.id));
    return [...localFiltered, ...extras];
  }, [chats, remoteResults, query]);

  if (!open) return null;

  const followByTarget = async (target: string) => {
    const cleaned = target.trim();
    if (!cleaned) return;
    setJoinError(null);
    setJoining(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/telegram/follow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ target: cleaned }),
      });
      const payload = (await res.json()) as {
        chat?: Chat;
        messages?: Message[];
        error?: string;
      };
      if (!res.ok || !payload.chat) {
        throw new Error(payload.error || 'Unable to follow Telegram channel.');
      }
      onTelegramJoined(payload.chat, payload.messages ?? []);
      setJoinTarget('');
      onOpenChat(payload.chat);
      onClose();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to follow Telegram channel.');
    } finally {
      setJoining(false);
    }
  };

  const handleFollowClick = async (chat: Chat) => {
    setBusyId(chat.id);
    try {
      const existsLocally = chats.some((c) => c.id === chat.id);
      if (!existsLocally && chat.handle) {
        await followByTarget(chat.handle);
      } else {
        await onToggleFollow(chat);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[88vh] w-full max-w-xl overflow-hidden rounded-xl border border-white/10 bg-[#11151C] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{t.discoverTitle}</h2>
              <p className="text-xs text-slate-400">{t.discoverSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discover"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void followByTarget(joinTarget);
            }}
            className="rounded-xl border border-white/10 bg-[#0A0D12] p-3"
          >
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2AABEE]" />
                <input
                  type="text"
                  value={joinTarget}
                  onChange={(e) => setJoinTarget(e.target.value)}
                  placeholder={t.joinTelegramPlaceholder}
                  className="w-full rounded-lg border border-white/10 bg-[#050608] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={joining || !joinTarget.trim()}
                className="shrink-0 rounded-lg bg-[#2AABEE] px-3.5 py-2 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
              >
                {t.joinTelegramBtn}
              </button>
            </div>
            {!telegramConnected && (
              <p className="mt-1.5 text-[11px] text-slate-400">{t.telegramFollowHint}</p>
            )}
            {joinError && <p className="mt-1.5 text-[11px] text-rose-400">{joinError}</p>}
          </form>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-lg border border-white/10 bg-[#0A0D12] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
          </div>

          <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
            {items.map((chat) => (
              <div
                key={chat.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0D12] p-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (chats.some((c) => c.id === chat.id)) {
                      onOpenChat(chat);
                      onClose();
                    } else if (chat.handle) {
                      void followByTarget(chat.handle);
                    }
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
                    style={{ backgroundColor: chat.avatarColor }}
                  >
                    {chat.avatarInitials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-white">
                        {chat.title}
                      </span>
                      {chat.verified && (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2AABEE] text-[#061018]">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-slate-400">
                      {chat.handle ? `${chat.handle} · ` : ''}
                      <span className="font-mono">
                        {chat.followerCount.toLocaleString()} {t.followersLabel}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={busyId === chat.id || joining}
                  onClick={() => void handleFollowClick(chat)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    chat.isFollowed
                      ? 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                      : 'bg-[#2AABEE] text-[#061018] hover:bg-[#3CB7F5]'
                  }`}
                >
                  {chat.isFollowed ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                      <span>{t.following}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{t.follow}</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
