import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Code, FileCode2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, BuildVerificationManifest } from '../types';

interface OpenSourceModalProps {
  open: boolean;
  language: AppLanguage;
  onClose: () => void;
}

export const OpenSourceModal: React.FC<OpenSourceModalProps> = ({
  open,
  language,
  onClose,
}) => {
  const t = COPY[language];
  const [manifest, setManifest] = useState<BuildVerificationManifest | null>(null);
  const [loading, setLoading] = useState(false);

  const runVerification = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/verify-build');
      if (res.ok) {
        const data: BuildVerificationManifest = await res.json();
        setManifest(data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && !manifest) {
      void runVerification();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{t.openSourceTitle}</h2>
              <p className="text-xs text-slate-400">{t.openSourceSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Open Source modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
          <h3 className="text-base font-semibold text-white">{t.freeAndOpenHeadline}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-200">{t.freeAndOpenBody}</p>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Code className="h-3.5 w-3.5 text-[#2AABEE]" />
              <span>Telegram API</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">core.telegram.org/api</p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <BookOpen className="h-3.5 w-3.5 text-[#2AABEE]" />
              <span>MTProto Protocol</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              core.telegram.org/mtproto
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Reproducible Builds</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400">
              core.telegram.org/reproducible-builds
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-white/10 bg-[#0A0D12] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <FileCode2 className="h-4 w-4 text-[#2AABEE]" />
              <span>{t.sourceChecksums}</span>
            </h3>
            <button
              type="button"
              onClick={() => void runVerification()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-3 py-1.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? t.verifyingBuildBtn : t.verifyBuildBtn}</span>
            </button>
          </div>

          {manifest && (
            <div className="mt-3 space-y-2">
              <div className="rounded border border-white/10 bg-[#11151C] px-3 py-2 text-xs">
                <div className="text-slate-400">Combined Source Digest (SHA-256)</div>
                <code className="mt-0.5 block break-all font-mono text-[11px] text-emerald-400">
                  {manifest.combinedSha256}
                </code>
              </div>

              <div className="divide-y divide-white/10 rounded border border-white/10 bg-[#11151C]">
                {manifest.files.map((file) => (
                  <div
                    key={file.path}
                    className="flex flex-col justify-between gap-1 px-3 py-2 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium text-white">{file.path}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {file.bytes.toLocaleString()} B
                      </span>
                    </div>
                    <code className="truncate font-mono text-[11px] text-[#7DD3FC] sm:max-w-[300px]">
                      {file.sha256}
                    </code>
                  </div>
                ))}
                <div className="flex flex-col justify-between gap-1 px-3 py-2 text-xs sm:flex-row sm:items-center">
                  <span className="font-mono font-medium text-white">EPK3 v3 Emoji Atlas</span>
                  <code className="truncate font-mono text-[11px] text-[#7DD3FC] sm:max-w-[300px]">
                    {manifest.epk3Sha256}
                  </code>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-400">
                <span>License: {manifest.license}</span>
                <span className="font-mono">Repo: iyeasin722/BLACK-MESSENGER-ANDROID</span>
              </div>

              <div className="mt-3 rounded-lg border border-[#2AABEE]/25 bg-[#2AABEE]/5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-white">
                    TelegramMessenger/Telegram-Android
                  </span>
                  <div className="flex items-center gap-3 font-mono text-[11px] text-[#7DD3FC]">
                    {typeof manifest.upstreamStars === 'number' && (
                      <span>★ {manifest.upstreamStars.toLocaleString()}</span>
                    )}
                    {manifest.upstreamPushedAt && (
                      <span>Sync: {manifest.upstreamPushedAt.slice(0, 10)}</span>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {manifest.androidModules.map((mod) => (
                    <span
                      key={mod}
                      className="rounded border border-white/10 bg-[#11151C] px-2 py-0.5 font-mono text-[11px] text-slate-300"
                    >
                      {mod}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
