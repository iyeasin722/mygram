import React, { useState } from 'react';
import { Lock, Megaphone, MessageSquare, Users, X } from 'lucide-react';
import type { Chat } from '../types';

interface NewChatModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (title: string, kind: Chat['kind']) => Promise<void>;
}

const KINDS: Array<{ id: Chat['kind']; label: string; desc: string; icon: React.ReactNode }> = [
  {
    id: 'direct',
    label: 'Direct Message',
    desc: 'Standard cloud conversation',
    icon: <MessageSquare className="h-4 w-4" />,
  },
  {
    id: 'secret',
    label: 'Secret Chat',
    desc: 'tde2e fingerprint & self-destruct timer',
    icon: <Lock className="h-4 w-4" />,
  },
  {
    id: 'group',
    label: 'Group',
    desc: 'Multi-member engineering or topic room',
    icon: <Users className="h-4 w-4" />,
  },
  {
    id: 'channel',
    label: 'Channel',
    desc: 'One-to-many broadcast feed',
    icon: <Megaphone className="h-4 w-4" />,
  },
];

export const NewChatModal: React.FC<NewChatModalProps> = ({ open, onClose, onCreate }) => {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Chat['kind']>('direct');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(title.trim(), kind);
      setTitle('');
      setKind('direct');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">New Conversation</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="new-chat-title" className="block text-sm font-medium text-slate-300">
              Name or Title
            </label>
            <input
              id="new-chat-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Rifat Islam or Release Notes"
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-300">Conversation Type</span>
            <div className="mt-2 grid grid-cols-1 gap-2">
              {KINDS.map((item) => {
                const selected = kind === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setKind(item.id)}
                    className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition ${
                      selected
                        ? 'border-[#2AABEE] bg-[#2AABEE]/10 text-white'
                        : 'border-white/10 bg-[#0A0D12] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className={selected ? 'text-[#2AABEE]' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{item.label}</div>
                      <div className="text-xs text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || submitting}
              className="rounded-lg bg-[#2AABEE] px-4 py-2 text-sm font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Chat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
