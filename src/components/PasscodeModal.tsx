import React, { useState } from 'react';
import { Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage } from '../types';

interface PasscodeModalProps {
  mode: 'setup' | 'locked' | null;
  expectedPasscode: string | null;
  language: AppLanguage;
  onSetPasscode: (pin: string) => void;
  onDisablePasscode: () => void;
  onUnlock: () => void;
  onClose: () => void;
}

export const PasscodeModal: React.FC<PasscodeModalProps> = ({
  mode,
  expectedPasscode,
  language,
  onSetPasscode,
  onDisablePasscode,
  onUnlock,
  onClose,
}) => {
  const t = COPY[language];
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (!mode) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter 4 digits (0-9)');
      return;
    }
    if (mode === 'setup') {
      onSetPasscode(pin);
      setPin('');
      setError('');
      onClose();
      return;
    }
    if (pin === expectedPasscode) {
      setPin('');
      setError('');
      onUnlock();
    } else {
      setError('Incorrect passcode');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-4 backdrop-blur-md">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xs rounded-2xl border border-white/10 bg-[#11151C] p-6 text-center shadow-2xl"
      >
        {mode === 'setup' && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close passcode setup"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2AABEE]/15 text-[#2AABEE]">
          {mode === 'locked' ? <Lock className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
        </div>

        <h2 className="mt-3 text-base font-semibold text-white">{t.passcodeLockTitle}</h2>
        <p className="mt-1 text-xs text-slate-400">
          {mode === 'locked' ? t.unlockPrompt : t.setPasscodePrompt}
        </p>

        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          autoFocus
          value={pin}
          onChange={(e) => {
            setError('');
            setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
          }}
          placeholder="••••"
          className="mt-4 w-full rounded-xl border border-white/15 bg-[#070A0F] py-2.5 text-center font-mono text-xl tracking-[0.5em] text-white placeholder-slate-600 focus:border-[#2AABEE] focus:outline-none"
        />

        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2AABEE] py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
        >
          {mode === 'locked' ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          <span>{mode === 'locked' ? 'Unlock' : 'Lock mygram'}</span>
        </button>

        {mode === 'setup' && expectedPasscode && (
          <button
            type="button"
            onClick={() => {
              onDisablePasscode();
              setPin('');
              onClose();
            }}
            className="mt-2 w-full rounded-xl border border-white/10 py-2 text-xs text-slate-300 hover:bg-white/5"
          >
            Turn Off Passcode
          </button>
        )}
      </form>
    </div>
  );
};
