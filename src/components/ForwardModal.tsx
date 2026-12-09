import React, { useState } from 'react';
import { Bookmark, Forward, Lock, Megaphone, Users, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, Chat, Message } from '../types';

interface ForwardModalProps {
  message: Message | null;
  chats: Chat[];
  language: AppLanguage;
  onForwardToChat: (targetChatId: string, message: Message) => Promise<void>;
  onClose: () => void;
}

export const ForwardModal: React.FC<ForwardModalProps> = ({
  message,
  chats,
  language,
  onForwardToChat,
  onClose,
}) => {
  const t = COPY[language];
  const [sendingTo, setSendingTo] = useState<string | null>(null);

  if (!message) return null;

  const handlePick = async (chat: Chat) => {
    setSendingTo(chat.id);
    try {
      await onForwardToChat(chat.id, message);
      onClose();
    } finally {
      setSendingTo(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#11151C] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Forward className="h-4 w-4 text-[#2AABEE]" />
            <h2 className="text-base font-semibold text-white">{t.forwardTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forward modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-slate-300">
          <span className="font-semibold text-[#7DD3FC]">
            {message.forwardedFrom || message.senderName}:{' '}
          </span>
          <span className="line-clamp-2 text-slate-400">
            {message.text ||
              message.poll?.question ||
              message.fileAttachment?.fileName ||
              (message.voiceNote ? `${message.voiceNote.durationSeconds}s voice note` : 'Message')}
          </span>
        </div>

        <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
          {chats.map((chat) => (
            <button
              key={chat.id}
              type="button"
              disabled={sendingTo !== null}
              onClick={() => void handlePick(chat)}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-white/[0.06] disabled:opacity-50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                  style={{ backgroundColor: chat.avatarColor }}
                >
                  {chat.kind === 'saved' ? <Bookmark className="h-4 w-4" /> : chat.avatarInitials}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-white">
                    {chat.kind === 'secret' && <Lock className="h-3 w-3 text-emerald-400" />}
                    {chat.kind === 'channel' && <Megaphone className="h-3 w-3 text-indigo-400" />}
                    {chat.kind === 'group' && <Users className="h-3 w-3 text-sky-400" />}
                    <span className="truncate">{chat.title}</span>
                  </div>
                  {chat.handle && (
                    <div className="truncate text-[11px] text-slate-400">{chat.handle}</div>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-xs font-medium text-[#2AABEE]">
                {sendingTo === chat.id ? '...' : 'Send'}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
