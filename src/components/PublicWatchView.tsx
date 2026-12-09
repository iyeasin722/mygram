import React, { useEffect, useState } from 'react';
import { ArrowLeft, Film, Globe, LogIn, Play, Radio, Search, Video } from 'lucide-react';
import { subscribePublicVideos } from '../firebase';
import { COPY } from '../i18n';
import type { AppLanguage, DecodedFileIdInfo, PublicVideoItem } from '../types';

interface PublicWatchViewProps {
  language: AppLanguage;
  initialFileId?: string;
  onChangeLanguage: (lang: AppLanguage) => void;
  onGoToLogin: () => void;
}

interface PublicProbeResponse {
  available: boolean;
  source?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  decoded?: DecodedFileIdInfo;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Stream';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const PublicWatchView: React.FC<PublicWatchViewProps> = ({
  language,
  initialFileId,
  onChangeLanguage,
  onGoToLogin,
}) => {
  const t = COPY[language];
  const [firestoreVideos, setFirestoreVideos] = useState<PublicVideoItem[]>([]);
  const [serverVideos, setServerVideos] = useState<PublicVideoItem[]>([]);
  const [bridgeActive, setBridgeActive] = useState(false);
  const [botReady, setBotReady] = useState(false);
  const [fileIdInput, setFileIdInput] = useState(initialFileId ?? '');
  const [activeFileId, setActiveFileId] = useState<string>(initialFileId ?? '');
  const [activeTitle, setActiveTitle] = useState<string>('');
  const [probe, setProbe] = useState<PublicProbeResponse | null>(null);
  const [probing, setProbing] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const videos = React.useMemo(() => {
    const map = new Map<string, PublicVideoItem>();
    for (const v of serverVideos) map.set(v.fileId, v);
    for (const v of firestoreVideos) map.set(v.fileId, v);
    return Array.from(map.values());
  }, [firestoreVideos, serverVideos]);

  const loadProbe = async (targetId: string, label?: string) => {
    const trimmed = targetId.trim();
    if (!trimmed) return;
    setProbing(true);
    setPlayerError(null);
    setActiveFileId(trimmed);
    setActiveTitle(label || `file_id · ${trimmed.slice(0, 18)}...`);
    try {
      const res = await fetch(`/api/public/probe/${encodeURIComponent(trimmed)}`);
      if (res.ok) {
        const data = (await res.json()) as PublicProbeResponse;
        setProbe(data);
        setNonce((n) => n + 1);
      } else {
        setProbe({ available: false });
      }
    } catch {
      setProbe({ available: false });
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    const unsub = subscribePublicVideos((list) => {
      setFirestoreVideos(list);
    });
    fetch('/api/public/videos')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          payload: {
            videos?: PublicVideoItem[];
            publicBridgeActive?: boolean;
            botStreamingReady?: boolean;
          } | null
        ) => {
          if (!payload) return;
          const list = payload.videos ?? [];
          setServerVideos(list);
          setBridgeActive(Boolean(payload.publicBridgeActive));
          setBotReady(Boolean(payload.botStreamingReady));
        }
      )
      .catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    if (initialFileId && !activeFileId) {
      void loadProbe(initialFileId);
    } else if (!initialFileId && !activeFileId && videos.length > 0) {
      setFileIdInput(videos[0].fileId);
      void loadProbe(videos[0].fileId, videos[0].title);
    }
  }, [initialFileId, videos, activeFileId]);

  const mediaUrl = activeFileId
    ? `/api/public/media/${encodeURIComponent(activeFileId)}?v=${nonce}`
    : '';

  const isPhoto =
    probe?.mimeType?.startsWith('image/') || probe?.decoded?.mediaKind === 'photo';
  const isAudio =
    probe?.mimeType?.startsWith('audio/') ||
    probe?.decoded?.mediaKind === 'audio' ||
    probe?.decoded?.mediaKind === 'voice';

  return (
    <div className="min-h-screen w-screen bg-black px-4 py-6 text-[#EDF1F7]">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0A0D12] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2AABEE] text-sm font-bold text-[#061018]">
              MG
            </div>
            <div>
              <h1 className="text-base font-bold text-white">{t.publicTheaterTitle}</h1>
              <p className="text-xs text-slate-400">{t.publicTheaterSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeLanguage(language === 'bn' ? 'en' : 'bn')}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              <Globe className="h-3.5 w-3.5 text-[#2AABEE]" />
              <span>{language === 'bn' ? 'EN' : 'বাংলা'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToLogin}
              className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-3.5 py-1.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5 md:hidden" />
              <LogIn className="hidden h-3.5 w-3.5 md:inline" />
              <span>{t.backToLoginBtn}</span>
            </button>
          </div>
        </header>

        {/* Direct file_id lookup bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadProbe(fileIdInput);
          }}
          className="rounded-2xl border border-white/10 bg-[#0A0D12] p-4"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <label htmlFor="public-file-id" className="font-medium text-slate-300">
              Telegram Channel file_id
            </label>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <Radio
                className={`h-3.5 w-3.5 ${
                  bridgeActive || botReady ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
              <span>
                {bridgeActive
                  ? 'Channel Bridge Active'
                  : botReady
                    ? 'Bot Stream Ready'
                    : 'Published Videos Mode'}
              </span>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              id="public-file-id"
              type="text"
              value={fileIdInput}
              onChange={(e) => setFileIdInput(e.target.value)}
              placeholder="BQACAgQAAxkBAA..."
              className="flex-1 rounded-xl border border-white/10 bg-[#050608] px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
            <button
              type="submit"
              disabled={probing || !fileIdInput.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-[#2AABEE] px-4 py-2.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              <span>{t.showVideoBtn}</span>
            </button>
          </div>
        </form>

        {/* Active Video Player */}
        {activeFileId && (
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0A0D12]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Video className="h-4 w-4 shrink-0 text-[#2AABEE]" />
                <span className="truncate font-semibold text-white">{activeTitle}</span>
              </div>
              {probe?.decoded?.valid && (
                <span className="shrink-0 font-mono text-[11px] text-slate-400">
                  DC{probe.decoded.dcId} · {probe.decoded.mediaKind}
                </span>
              )}
            </div>

            {probe && !probe.available ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {language === 'bn'
                  ? 'এই file_id-টি এখনো পাবলিকলি যুক্ত নেই অথবা সার্ভারে চ্যানেল Bot / Bridge সংযুক্ত নয়।'
                  : 'This file_id is not published yet or no channel Bot / Public Bridge is connected on the server.'}
              </div>
            ) : playerError ? (
              <div className="p-6 text-center text-xs text-rose-300">{playerError}</div>
            ) : isPhoto ? (
              <img
                src={mediaUrl}
                alt={activeTitle}
                onError={() => setPlayerError('Unable to load media stream for this file_id.')}
                className="max-h-[480px] w-full bg-black object-contain"
              />
            ) : isAudio ? (
              <div className="p-4">
                <audio
                  controls
                  src={mediaUrl}
                  onError={() => setPlayerError('Unable to load audio stream for this file_id.')}
                  className="w-full"
                />
              </div>
            ) : (
              <video
                key={`${activeFileId}-${nonce}`}
                controls
                playsInline
                preload="metadata"
                src={mediaUrl}
                onError={() =>
                  setPlayerError(
                    language === 'bn'
                      ? 'ভিডিও স্ট্রিম লোড করা যায়নি। প্রাইভেট চ্যানেলের ভিডিও হলে সার্ভারে Bot বা Public Bridge সক্রিয় থাকতে হবে।'
                      : 'Could not stream video for this file_id. Ensure it is published or accessible via the server Bot / Public Bridge.'
                  )
                }
                className="max-h-[480px] w-full bg-black"
              />
            )}
          </div>
        )}

        {/* Published Videos Catalog */}
        <section className="rounded-2xl border border-white/10 bg-[#0A0D12] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Film className="h-4 w-4 text-[#2AABEE]" />
            <span>
              {language === 'bn' ? 'পাবলিক চ্যানেল ভিডিওসমূহ' : 'Published Channel Videos'} (
              {videos.length})
            </span>
          </div>
          {videos.length === 0 ? (
            <p className="text-xs text-slate-500">
              {language === 'bn' ? 'এখনো কোনো পাবলিক ভিডিও যুক্ত করা হয়নি।' : 'No public videos published yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {videos.map((v) => {
                const selected = v.fileId === activeFileId;
                return (
                  <button
                    key={v.fileId}
                    type="button"
                    onClick={() => {
                      setFileIdInput(v.fileId);
                      void loadProbe(v.fileId, v.title);
                    }}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-[#2AABEE]/60 bg-[#2AABEE]/10'
                        : 'border-white/10 bg-[#050608] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-white">{v.title}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {v.mediaKind} · {formatBytes(v.fileSizeBytes)} · {v.publishedAt}
                      </div>
                    </div>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2AABEE] text-[#061018]">
                      <Play className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
