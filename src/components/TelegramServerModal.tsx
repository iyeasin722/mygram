import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  Phone,
  QrCode,
  RefreshCw,
  Server,
  X,
} from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, TelegramAccountInfo, TelegramServerStatus } from '../types';

interface TelegramServerModalProps {
  open: boolean;
  language: AppLanguage;
  status: TelegramServerStatus;
  getIdToken: () => Promise<string | null>;
  onStatusChange: (status: TelegramServerStatus) => void;
  onSyncChats: () => Promise<void>;
  onConnectedAccount: (account: TelegramAccountInfo) => Promise<void>;
  onDisconnectedAccount: () => Promise<void>;
  onClose: () => void;
}

export const TelegramServerModal: React.FC<TelegramServerModalProps> = ({
  open,
  language,
  status,
  getIdToken,
  onStatusChange,
  onSyncChats,
  onConnectedAccount,
  onDisconnectedAccount,
  onClose,
}) => {
  const t = COPY[language];
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [twoFactorPwd, setTwoFactorPwd] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      return;
    }
    let cancelled = false;
    const refreshStatus = async () => {
      const token = await getIdToken();
      if (!token || cancelled) return;
      const res = await fetch('/api/telegram/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok && !cancelled) {
        const next: TelegramServerStatus = await res.json();
        onStatusChange(next);
      }
    };
    void refreshStatus();
    return () => {
      cancelled = true;
    };
  }, [open, getIdToken, onStatusChange]);

  if (!open) return null;

  const postAuthEndpoint = async (url: string, body?: Record<string, string>) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Telegram request failed');
      }
      const next = data as TelegramServerStatus;
      onStatusChange(next);
      if (next.connected && next.account) {
        await onConnectedAccount(next.account);
        await onSyncChats();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Telegram server error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/telegram/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const next: TelegramServerStatus = await res.json();
        onStatusChange(next);
        await onDisconnectedAccount();
        setPhone('');
        setCode('');
        setTwoFactorPwd('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await onSyncChats();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{t.telegramServerTitle}</h2>
              <p className="text-xs text-slate-400">{t.telegramServerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Telegram server modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-[#0A0D12] p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">{t.telegramApiStatusLabel}</span>
            <span className={status.apiReachable ? 'font-mono text-emerald-400' : 'font-mono text-amber-400'}>
              {status.apiReachable ? t.telegramReachable : t.telegramUnreachable}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">MTProto Endpoint</span>
            <span className="font-mono text-slate-200">{status.serverEndpoint}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Session</span>
            <span className={status.connected ? 'font-medium text-emerald-400' : 'text-slate-400'}>
              {status.connected ? t.telegramConnected : t.telegramDisconnected}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        {!status.configured ? (
          <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-200">
            {t.telegramEnvNote}
          </div>
        ) : status.connected && status.account ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-white">
                  {status.account.firstName} {status.account.lastName ?? ''}
                </div>
                <div className="text-xs text-slate-300">
                  {status.account.username ? `@${status.account.username} · ` : ''}
                  {status.account.phoneMasked || `ID ${status.account.id}`} · DC{status.account.dcId}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0D12] p-3.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">{t.publicBridgeLabel}</div>
                <p className="mt-0.5 text-[11px] text-slate-400">{t.publicBridgeDesc}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setErrorMsg(null);
                  setBusy(true);
                  try {
                    const token = await getIdToken();
                    if (!token) return;
                    const res = await fetch('/api/telegram/public-bridge', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ enabled: !status.publicBridgeActive }),
                    });
                    if (res.ok) {
                      onStatusChange((await res.json()) as TelegramServerStatus);
                    }
                  } finally {
                    setBusy(false);
                  }
                }}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  status.publicBridgeActive
                    ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'border border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                }`}
              >
                {status.publicBridgeActive ? t.on : t.off}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSync()}
                disabled={busy}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                <span>{t.telegramSyncChatsBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                disabled={busy}
                className="flex items-center justify-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                <span>{t.telegramDisconnectBtn}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {status.authStep === 'idle' && (
              <>
                <div className="space-y-2">
                  <label htmlFor="tg-phone" className="block text-xs font-medium text-slate-300">
                    {t.telegramPhoneLabel}
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        id="tg-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+8801711000420"
                        className="w-full rounded-lg border border-white/10 bg-[#0A0D12] py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={busy || !phone.trim()}
                      onClick={() =>
                        void postAuthEndpoint('/api/telegram/auth/send-code', {
                          phoneNumber: phone,
                        })
                      }
                      className="rounded-lg bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
                    >
                      {t.telegramSendCode}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-center border-t border-white/10 pt-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void postAuthEndpoint('/api/telegram/auth/qr')}
                    className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                  >
                    <QrCode className="h-4 w-4 text-[#2AABEE]" />
                    <span>{t.telegramQrLoginBtn}</span>
                  </button>
                </div>
              </>
            )}

            {status.authStep === 'code_sent' && (
              <div className="space-y-2">
                <label htmlFor="tg-code" className="block text-xs font-medium text-slate-300">
                  {t.telegramCodeLabel}
                </label>
                <div className="flex gap-2">
                  <input
                    id="tg-code"
                    type="text"
                    inputMode="numeric"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="12345"
                    className="flex-1 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2.5 font-mono text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !code.trim()}
                    onClick={() =>
                      void postAuthEndpoint('/api/telegram/auth/verify-code', { code })
                    }
                    className="rounded-lg bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
                  >
                    {t.telegramVerifyCode}
                  </button>
                </div>
              </div>
            )}

            {status.authStep === 'needs_2fa' && (
              <div className="space-y-2">
                <label htmlFor="tg-2fa" className="block text-xs font-medium text-slate-300">
                  {t.telegramTwoFactorLabel}
                  {status.passwordHint ? ` (${status.passwordHint})` : ''}
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      id="tg-2fa"
                      type="password"
                      value={twoFactorPwd}
                      onChange={(e) => setTwoFactorPwd(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0A0D12] py-2.5 pl-9 pr-3 text-sm text-white focus:border-[#2AABEE] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy || !twoFactorPwd}
                    onClick={() =>
                      void postAuthEndpoint('/api/telegram/auth/verify-2fa', {
                        password: twoFactorPwd,
                      })
                    }
                    className="rounded-lg bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
                  >
                    {t.telegramVerifyTwoFactor}
                  </button>
                </div>
              </div>
            )}

            {status.authStep === 'qr_pending' && status.qrDataUrl && (
              <div className="flex flex-col items-center space-y-3 rounded-xl border border-white/10 bg-[#0A0D12] p-4">
                <img
                  src={status.qrDataUrl}
                  alt="Telegram QR Login"
                  className="h-44 w-44 rounded-lg bg-white p-2"
                />
                <p className="text-center text-xs text-slate-400">
                  Telegram &gt; Settings &gt; Devices &gt; Link Desktop Device
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void postAuthEndpoint('/api/telegram/auth/qr')}
                  className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                  <span>{t.telegramRefreshQrBtn}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
