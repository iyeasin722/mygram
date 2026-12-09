import React, { useEffect, useState } from 'react';
import { Globe, Lock, LogIn, Play, Radio, Server, ShieldCheck } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, TelegramServerStatus } from '../types';

interface LoginViewProps {
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  onSignInGoogle: () => Promise<void>;
  onOpenPublicWatch: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  language,
  onChangeLanguage,
  onSignInGoogle,
  onOpenPublicWatch,
}) => {
  const t = COPY[language];
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tgStatus, setTgStatus] = useState<TelegramServerStatus | null>(null);

  useEffect(() => {
    fetch('/api/telegram/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: TelegramServerStatus | null) => {
        if (payload) setTgStatus(payload);
      })
      .catch(() => {
        // Ignore transient status fetch errors
      });
  }, []);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setErrorMsg(msg);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="flex min-h-screen w-screen flex-col items-center justify-center bg-black px-4 py-8 text-[#EDF1F7]">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0A0D12] p-7 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2AABEE] text-base font-bold text-[#061018]">
              MG
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">{t.appName}</h1>
              <p className="text-xs text-slate-400">Open MTProto & Web Client</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeLanguage(language === 'bn' ? 'en' : 'bn')}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
          >
            <Globe className="h-3.5 w-3.5 text-[#2AABEE]" />
            <span>{language === 'bn' ? 'EN' : 'বাংলা'}</span>
          </button>
        </div>

        <div className="mt-6">
          <h2 className="text-xl font-semibold text-white">{t.loginTitle}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{t.loginSubtitle}</p>
        </div>

        <div className="mt-5 space-y-2.5 rounded-xl border border-white/10 bg-[#050608] p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-300">
              <Server className="h-3.5 w-3.5 text-[#2AABEE]" />
              <span>{t.telegramApiStatusLabel}</span>
            </span>
            <span
              className={`flex items-center gap-1.5 font-mono font-medium ${
                tgStatus?.apiReachable ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  tgStatus?.apiReachable ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
              {tgStatus?.apiReachable ? t.telegramReachable : '...'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Endpoint</span>
            <span className="font-mono text-slate-300">
              {tgStatus?.serverEndpoint ?? '149.154.167.50:443 (DC2)'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGoogleLogin()}
          disabled={signingIn}
          className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#2AABEE] px-4 py-3 text-sm font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          <span>{signingIn ? t.signingIn : t.signInGoogleBtn}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPublicWatch}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          <Play className="h-3.5 w-3.5 text-[#2AABEE]" />
          <span>{t.watchPublicVideosBtn}</span>
        </button>

        <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>Firebase Auth</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 shrink-0 text-[#2AABEE]" />
            <span>Telegram MTProto</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <span>tde2e Chats</span>
          </div>
        </div>
      </div>
    </div>
  );
};
