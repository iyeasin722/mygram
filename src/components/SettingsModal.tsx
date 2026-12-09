import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { COPY } from '../i18n';
import type { UserSettings } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: UserSettings;
  onClose: () => void;
  onSave: (patch: Partial<UserSettings>) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings, open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const t = COPY[form.language];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t.settingsTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-slate-400">
                Display Name
              </label>
              <input
                id="set-name"
                type="text"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-sm text-white focus:border-[#2AABEE] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="set-user" className="block text-xs font-medium text-slate-400">
                Username
              </label>
              <input
                id="set-user"
                type="text"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-sm text-white focus:border-[#2AABEE] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-bio" className="block text-xs font-medium text-slate-400">
              Bio
            </label>
            <textarea
              id="set-bio"
              rows={2}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-sm text-white focus:border-[#2AABEE] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5">
            <span className="text-sm font-medium text-white">{t.languageLabel}</span>
            <div className="flex gap-1 rounded-md bg-white/5 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'bn' })}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  form.language === 'bn'
                    ? 'bg-[#2AABEE] text-[#061018]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, language: 'en' })}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  form.language === 'en'
                    ? 'bg-[#2AABEE] text-[#061018]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-white/10 pt-4">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-white">Pitch-Black AMOLED Surface</div>
                <div className="text-xs text-slate-400">
                  Pure #000000 canvas for OLED contrast
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.amoledBlack}
                onChange={(e) => setForm({ ...form, amoledBlack: e.target.checked })}
                className="h-4 w-4 accent-[#2AABEE]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-white">Prisma Code Highlighting</div>
                <div className="text-xs text-slate-400">
                  Syntax tokenize C++, Rust, TypeScript, and Kotlin blocks
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.prismaHighlighting}
                onChange={(e) => setForm({ ...form, prismaHighlighting: e.target.checked })}
                className="h-4 w-4 accent-[#2AABEE]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-white">Rust MTProto Session Mode</div>
                <div className="text-xs text-slate-400">
                  Prefer Rust MTProto transport profile for session metadata
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.rustMtprotoEngine}
                onChange={(e) => setForm({ ...form, rustMtprotoEngine: e.target.checked })}
                className="h-4 w-4 accent-[#2AABEE]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5">
              <div>
                <div className="text-sm font-medium text-white">Compact Message Spacing</div>
                <div className="text-xs text-slate-400">
                  Tighter vertical rhythm for high-volume channels
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.compactMode}
                onChange={(e) => setForm({ ...form, compactMode: e.target.checked })}
                className="h-4 w-4 accent-[#2AABEE]"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/10"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#2AABEE] px-4 py-2 text-sm font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
            >
              {saving ? '...' : t.saveChanges}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
