import React, { useMemo, useState } from 'react';
import { Check, Compass, Search, UserCheck, UserPlus, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, Chat } from '../types';

interface DiscoverModalProps {
  open: boolean;
  language: AppLanguage;
  chats: Chat[];
  onClose: () => void;
  onToggleFollow: (chat: Chat) => Promise<void>;
  onOpenChat: (chat: Chat) => void;
}

export const DiscoverModal: React.FC<DiscoverModalProps> = ({
  open,
  language,
  chats,
  onClose,
  onToggleFollow,
  onOpenChat,
}) => {
  const t = COPY[language];
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats
      .filter((c) => c.kind !== 'saved')
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          (c.handle?.toLowerCase().includes(q) ?? false) ||
          c.description.toLowerCase().includes(q)
        );
      });
  }, [chats, query]);

  if (!open) return null;

  const handleFollowClick = async (chat: Chat) => {
    setBusyId(chat.id);
    try {
      await onToggleFollow(chat);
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

        <div className="p-4">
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

          <div className="mt-4 max-h-[56vh] space-y-2 overflow-y-auto pr-1">
            {items.map((chat) => (
              <div
                key={chat.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0D12] p-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenChat(chat);
                    onClose();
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
                  disabled={busyId === chat.id}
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
