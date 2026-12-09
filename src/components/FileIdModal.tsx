import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FileUp,
  Globe,
  PlusCircle,
  Search,
  Send,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import { auth, publishPublicVideoInFirestore } from '../firebase';
import { COPY } from '../i18n';
import type {
  AppLanguage,
  DecodedFileIdInfo,
  FileAttachment,
  PublicVideoItem,
  TelegramMediaKind,
} from '../types';
import { uploadMediaWithProgress } from '../utils/uploadMedia';

interface FileIdModalProps {
  open: boolean;
  language: AppLanguage;
  initialFileId?: string;
  chatFiles: Array<{ chatTitle: string; attachment: FileAttachment }>;
  activeChatTitle?: string;
  mediaTicket?: string | null;
  getIdToken: () => Promise<string | null>;
  onSendFileToActiveChat?: (attachment: FileAttachment) => Promise<void>;
  onClose: () => void;
}

const MEDIA_KINDS: TelegramMediaKind[] = [
  'document',
  'photo',
  'video',
  'audio',
  'voice',
  'sticker',
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function detectMediaKind(mime: string, fileName: string): TelegramMediaKind {
  const m = mime.toLowerCase();
  const n = fileName.toLowerCase();
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/.test(n)) {
    return n.endsWith('.webp') ? 'sticker' : 'photo';
  }
  if (m.startsWith('video/') || /\.(mp4|mov|mkv|webm)$/.test(n)) return 'video';
  if (m.includes('ogg') || n.endsWith('.oga')) return 'voice';
  if (m.startsWith('audio/') || /\.(mp3|wav|flac|m4a)$/.test(n)) return 'audio';
  return 'document';
}

export const FileIdModal: React.FC<FileIdModalProps> = ({
  open,
  language,
  initialFileId,
  chatFiles,
  activeChatTitle,
  mediaTicket,
  getIdToken,
  onSendFileToActiveChat,
  onClose,
}) => {
  const t = COPY[language];
  const [tab, setTab] = useState<'decode' | 'register' | 'files'>('decode');
  const [fileIdInput, setFileIdInput] = useState('');
  const [decoded, setDecoded] = useState<DecodedFileIdInfo | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [probeState, setProbeState] = useState<{
    available: boolean;
    source?: string;
    mimeType?: string;
  } | null>(null);
  const [mediaNonce, setMediaNonce] = useState(0);

  const [newName, setNewName] = useState('release_bundle.tar.gz');
  const [newMime, setNewMime] = useState('application/octet-stream');
  const [newKind, setNewKind] = useState<TelegramMediaKind>('document');
  const [newDc, setNewDc] = useState(2);
  const [newSize, setNewSize] = useState('1048576');
  const [createdAttachment, setCreatedAttachment] = useState<FileAttachment | null>(null);
  const [registering, setRegistering] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [publishedIds, setPublishedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const probeMediaAvailability = async (targetId: string) => {
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/files/probe/${encodeURIComponent(targetId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const info = (await res.json()) as {
          available: boolean;
          source?: string;
          mimeType?: string;
        };
        setProbeState(info);
      } else {
        setProbeState({ available: false });
      }
    } catch {
      setProbeState({ available: false });
    }
  };

  const inspectFileId = async (targetId: string) => {
    const trimmed = targetId.trim();
    if (!trimmed) return;
    setDecoding(true);
    setProbeState(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/files/inspect-id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ fileId: trimmed }),
      });
      if (res.ok) {
        const result: DecodedFileIdInfo = await res.json();
        setDecoded(result);
        if (result.valid) {
          void probeMediaAvailability(trimmed);
        }
      }
    } finally {
      setDecoding(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (initialFileId) {
      setTab('decode');
      setFileIdInput(initialFileId);
      void inspectFileId(initialFileId);
    } else if (chatFiles.length > 0 && !fileIdInput) {
      const videoFirst =
        chatFiles.find((f) => f.attachment.mediaKind === 'video') ?? chatFiles[0];
      setFileIdInput(videoFirst.attachment.fileId);
      void inspectFileId(videoFirst.attachment.fileId);
    }
  }, [open, initialFileId]);

  if (!open) return null;

  const handleCopy = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(val);
      setTimeout(() => setCopiedId((curr) => (curr === val ? null : curr)), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const registerPayload = async (params: {
    fileId?: string;
    fileName: string;
    mimeType?: string;
    mediaKind: TelegramMediaKind;
    dcId: number;
    fileSizeBytes: number;
  }): Promise<FileAttachment | null> => {
    setRegistering(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/files/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(params),
      });
      if (!res.ok) return null;
      const attachment: FileAttachment = await res.json();
      setCreatedAttachment(attachment);
      return attachment;
    } finally {
      setRegistering(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await registerPayload({
      fileName: newName.trim(),
      mimeType: newMime,
      mediaKind: newKind,
      dcId: newDc,
      fileSizeBytes: Number(newSize) || 0,
    });
  };

  const uploadBinaryFile = async (
    file: File,
    opts?: { fileId?: string; mediaKind?: TelegramMediaKind }
  ): Promise<FileAttachment | null> => {
    setRegistering(true);
    setUploadError(null);
    setUploadProgress(0);
    try {
      const token = await getIdToken();
      const detectedKind = opts?.mediaKind ?? detectMediaKind(file.type || '', file.name);
      const attachment = await uploadMediaWithProgress({
        file,
        mediaKind: detectedKind,
        dcId: newDc,
        fileId: opts?.fileId,
        token,
        onProgress: (pct) => setUploadProgress(pct),
      });
      setMediaNonce((n) => n + 1);
      return attachment;
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
      return null;
    } finally {
      setRegistering(false);
      setUploadProgress(null);
    }
  };

  const handleLocalFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detectedKind = detectMediaKind(file.type || '', file.name);
    const mime = file.type || 'application/octet-stream';
    setNewName(file.name);
    setNewMime(mime);
    setNewKind(detectedKind);
    setNewSize(String(file.size));
    const uploaded = await uploadBinaryFile(file, { mediaKind: detectedKind });
    if (uploaded) {
      setCreatedAttachment(uploaded);
    }
  };

  const buildMediaSrc = (fileId: string) =>
    `/api/files/media/${encodeURIComponent(fileId)}?v=${mediaNonce}${
      mediaTicket ? `&ticket=${encodeURIComponent(mediaTicket)}` : ''
    }`;

  const publishPublicly = async (params: {
    fileId: string;
    title: string;
    mimeType?: string;
    mediaKind?: TelegramMediaKind;
    fileSizeBytes?: number;
  }) => {
    const token = await getIdToken();
    const res = await fetch('/api/public/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const published = (await res.json()) as PublicVideoItem;
      if (auth.currentUser) {
        await publishPublicVideoInFirestore(auth.currentUser.uid, published);
      }
      setPublishedIds((prev) => ({ ...prev, [params.fileId]: true }));
    }
  };

  const buildPublicWatchUrl = (fileId: string) =>
    `${window.location.origin}/?watch=${encodeURIComponent(fileId)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
              <FileCode2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{t.fileIdTitle}</h2>
              <p className="text-xs text-slate-400">{t.fileIdSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close file_id modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex gap-1 rounded-lg bg-[#0A0D12] p-1">
          {(
            [
              { id: 'decode', label: t.decodeTab },
              { id: 'register', label: t.generateTab },
              { id: 'files', label: `${t.chatFilesTab} (${chatFiles.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                tab === item.id
                  ? 'bg-[#1D2430] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'decode' && (
          <div className="mt-5 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void inspectFileId(fileIdInput);
              }}
              className="space-y-3"
            >
              <label htmlFor="file-id-input" className="block text-xs font-medium text-slate-300">
                Telegram file_id
              </label>
              <div className="flex gap-2">
                <input
                  id="file-id-input"
                  type="text"
                  value={fileIdInput}
                  onChange={(e) => setFileIdInput(e.target.value)}
                  placeholder="BQACAgQAAxkBAA..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={decoding || !fileIdInput.trim()}
                  className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>{t.inspectFileIdBtn}</span>
                </button>
              </div>
            </form>

            {decoded && (
              <div className="space-y-3 rounded-xl border border-white/10 bg-[#0A0D12] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        decoded.valid ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    />
                    <span>{decoded.valid ? 'Valid Telegram file_id' : 'Invalid file_id'}</span>
                  </span>
                  <span className="font-mono text-slate-400">{decoded.byteLength} bytes</span>
                </div>
                <p className="text-slate-300">{decoded.note}</p>

                {decoded.valid && (
                  <div className="grid grid-cols-2 gap-2.5 border-t border-white/10 pt-3 sm:grid-cols-4">
                    <div>
                      <div className="text-[11px] text-slate-400">Media Kind</div>
                      <div className="mt-0.5 font-mono font-semibold text-[#7DD3FC]">
                        {decoded.mediaKind}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Data Center</div>
                      <div className="mt-0.5 font-mono font-semibold text-white">
                        DC{decoded.dcId}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">TL Type ID</div>
                      <div className="mt-0.5 font-mono font-semibold text-white">
                        {decoded.typeId}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">Format Ver</div>
                      <div className="mt-0.5 font-mono font-semibold text-white">
                        v{decoded.version}.{decoded.subVersion}
                      </div>
                    </div>
                  </div>
                )}

                {decoded.fileUniqueId && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400">
                        file_unique_id {decoded.mediaId ? `· media_id ${decoded.mediaId}` : ''}
                      </div>
                      <code className="block truncate font-mono text-xs text-emerald-300">
                        {decoded.fileUniqueId}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(decoded.fileUniqueId)}
                      className="flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10"
                    >
                      {copiedId === decoded.fileUniqueId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === decoded.fileUniqueId ? t.copied : 'Copy'}</span>
                    </button>
                  </div>
                )}

                {decoded.valid && (
                  <div className="space-y-2 border-t border-white/10 pt-3">
                    {probeState?.available && mediaTicket ? (
                      <div className="overflow-hidden rounded-lg border border-white/10 bg-black">
                        {decoded.mediaKind === 'video' ||
                        probeState.mimeType?.startsWith('video/') ? (
                          <video
                            key={`${decoded.fileId}-${mediaNonce}`}
                            controls
                            playsInline
                            preload="metadata"
                            src={buildMediaSrc(decoded.fileId)}
                            className="max-h-60 w-full bg-black"
                          />
                        ) : decoded.mediaKind === 'photo' ||
                          probeState.mimeType?.startsWith('image/') ? (
                          <img
                            src={buildMediaSrc(decoded.fileId)}
                            alt={decoded.fileUniqueId}
                            className="max-h-60 w-full object-contain"
                          />
                        ) : decoded.mediaKind === 'audio' ||
                          decoded.mediaKind === 'voice' ||
                          probeState.mimeType?.startsWith('audio/') ? (
                          <audio
                            controls
                            src={buildMediaSrc(decoded.fileId)}
                            className="w-full p-2"
                          />
                        ) : (
                          <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-300">
                            <span>Media bytes ready ({probeState.mimeType})</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 rounded-lg border border-white/10 bg-[#070A0F] p-3 text-slate-400">
                        <p>{t.videoUnavailableNote}</p>
                        <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-[#2AABEE]/40 bg-[#2AABEE]/10 px-3 py-1.5 text-xs font-medium text-[#7DD3FC] hover:bg-[#2AABEE]/20">
                          <Video className="h-3.5 w-3.5" />
                          <span>{t.uploadVideoBtn}</span>
                          <input
                            type="file"
                            accept="video/*,image/*,audio/*"
                            disabled={uploadProgress !== null}
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const bound = await uploadBinaryFile(file, {
                                fileId: decoded.fileId,
                                mediaKind:
                                  decoded.mediaKind !== 'unknown'
                                    ? decoded.mediaKind
                                    : detectMediaKind(file.type || '', file.name),
                              });
                              if (bound) {
                                void probeMediaAvailability(decoded.fileId);
                              }
                            }}
                            className="hidden"
                          />
                        </label>
                        {uploadProgress !== null && (
                          <div className="space-y-1">
                            <div className="flex justify-between font-mono text-[11px] text-[#7DD3FC]">
                              <span>Uploading...</span>
                              <span>{uploadProgress}%</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full bg-[#2AABEE] transition-all"
                                style={{ width: `${uploadProgress}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {uploadError && (
                          <p className="text-[11px] text-rose-400">{uploadError}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {decoded.valid && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => void handleCopy(decoded.fileId)}
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      {copiedId === decoded.fileId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedId === decoded.fileId ? t.copied : t.copyFileId}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void publishPublicly({
                          fileId: decoded.fileId,
                          title: `${decoded.mediaKind}_${decoded.fileUniqueId || 'channel'}`,
                          mimeType: probeState?.mimeType,
                          mediaKind:
                            decoded.mediaKind !== 'unknown' ? decoded.mediaKind : 'video',
                        })
                      }
                      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition ${
                        publishedIds[decoded.fileId]
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/10 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <Globe className="h-3.5 w-3.5" />
                      <span>
                        {publishedIds[decoded.fileId]
                          ? t.publishedPublicBadge
                          : t.publishPublicBtn}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(buildPublicWatchUrl(decoded.fileId))}
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      {copiedId === buildPublicWatchUrl(decoded.fileId) ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedId === buildPublicWatchUrl(decoded.fileId)
                          ? t.copied
                          : t.copyPublicLinkBtn}
                      </span>
                    </button>
                    {onSendFileToActiveChat && activeChatTitle && (
                      <button
                        type="button"
                        disabled={registering}
                        onClick={async () => {
                          const att = await registerPayload({
                            fileId: decoded.fileId,
                            fileName: `${decoded.mediaKind}_${decoded.fileUniqueId || 'telegram'}.${
                              decoded.mediaKind === 'video' ? 'mp4' : 'bin'
                            }`,
                            mimeType:
                              decoded.mediaKind === 'video' ? 'video/mp4' : undefined,
                            mediaKind:
                              decoded.mediaKind !== 'unknown' ? decoded.mediaKind : 'document',
                            dcId: decoded.dcId,
                            fileSizeBytes: 0,
                          });
                          if (att) {
                            await onSendFileToActiveChat(att);
                            onClose();
                          }
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-3 py-1.5 text-xs font-semibold text-[#061018] hover:bg-[#3CB7F5] disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>
                          {t.sendToActiveChat} ({activeChatTitle})
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'register' && (
          <div className="mt-5 space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#2AABEE]/45 bg-[#2AABEE]/5 px-4 py-3 text-center transition hover:bg-[#2AABEE]/10">
              <span className="flex items-center gap-2 text-xs font-medium text-[#7DD3FC]">
                <FileUp className="h-4 w-4" />
                <span>Select a file from your device to generate Telegram file_id</span>
              </span>
              <span className="text-[11px] text-slate-400">{t.maxUploadNote}</span>
              <input
                type="file"
                disabled={uploadProgress !== null}
                onChange={(e) => void handleLocalFilePick(e)}
                className="hidden"
              />
            </label>

            {uploadProgress !== null && (
              <div className="space-y-1 rounded-lg border border-white/10 bg-[#0A0D12] p-3">
                <div className="flex justify-between font-mono text-[11px] text-[#7DD3FC]">
                  <span>Uploading media...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#2AABEE] transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            {uploadError && (
              <p className="text-xs text-rose-400">{uploadError}</p>
            )}

            <form onSubmit={(e) => void handleRegister(e)} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-fname" className="block text-xs font-medium text-slate-400">
                    File Name
                  </label>
                  <input
                    id="reg-fname"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-[#2AABEE] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-kind" className="block text-xs font-medium text-slate-400">
                    Media Type
                  </label>
                  <select
                    id="reg-kind"
                    value={newKind}
                    onChange={(e) => setNewKind(e.target.value as TelegramMediaKind)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-[#2AABEE] focus:outline-none"
                  >
                    {MEDIA_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="reg-dc" className="block text-xs font-medium text-slate-400">
                    Telegram DC (1–5)
                  </label>
                  <select
                    id="reg-dc"
                    value={newDc}
                    onChange={(e) => setNewDc(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-[#2AABEE] focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5].map((dc) => (
                      <option key={dc} value={dc}>
                        DC{dc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-size" className="block text-xs font-medium text-slate-400">
                    Size (bytes)
                  </label>
                  <input
                    id="reg-size"
                    type="number"
                    min="0"
                    value={newSize}
                    onChange={(e) => setNewSize(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0D12] px-3 py-2 font-mono text-xs text-white focus:border-[#2AABEE] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={registering || !newName.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-4 py-2 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                <span>Generate Telegram file_id</span>
              </button>
            </form>

            {createdAttachment && (
              <div className="space-y-3 rounded-xl border border-emerald-500/25 bg-[#0A0D12] p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{createdAttachment.fileName}</span>
                  <span className="font-mono text-slate-400">
                    {formatBytes(createdAttachment.fileSizeBytes)} · DC{createdAttachment.dcId}
                  </span>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">file_id</div>
                  <code className="mt-0.5 block break-all font-mono text-[11px] text-[#7DD3FC]">
                    {createdAttachment.fileId}
                  </code>
                </div>
                {mediaTicket &&
                  (createdAttachment.mediaKind === 'video' ||
                    createdAttachment.mimeType.startsWith('video/')) && (
                    <video
                      key={`${createdAttachment.fileId}-${mediaNonce}`}
                      controls
                      playsInline
                      preload="metadata"
                      src={buildMediaSrc(createdAttachment.fileId)}
                      className="max-h-56 w-full rounded-lg border border-white/10 bg-black"
                    />
                  )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopy(createdAttachment.fileId)}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    {copiedId === createdAttachment.fileId ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedId === createdAttachment.fileId ? t.copied : t.copyFileId}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void publishPublicly({
                        fileId: createdAttachment.fileId,
                        title: createdAttachment.fileName,
                        mimeType: createdAttachment.mimeType,
                        mediaKind: createdAttachment.mediaKind,
                        fileSizeBytes: createdAttachment.fileSizeBytes,
                      })
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition ${
                      publishedIds[createdAttachment.fileId]
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/10 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>
                      {publishedIds[createdAttachment.fileId]
                        ? t.publishedPublicBadge
                        : t.publishPublicBtn}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy(buildPublicWatchUrl(createdAttachment.fileId))}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    {copiedId === buildPublicWatchUrl(createdAttachment.fileId) ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedId === buildPublicWatchUrl(createdAttachment.fileId)
                        ? t.copied
                        : t.copyPublicLinkBtn}
                    </span>
                  </button>
                  {onSendFileToActiveChat && activeChatTitle && (
                    <button
                      type="button"
                      onClick={async () => {
                        await onSendFileToActiveChat(createdAttachment);
                        onClose();
                      }}
                      className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-3 py-1.5 text-xs font-semibold text-[#061018] hover:bg-[#3CB7F5]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {t.sendToActiveChat} ({activeChatTitle})
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'files' && (
          <div className="mt-5 space-y-2.5">
            {chatFiles.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#0A0D12] p-6 text-center text-xs text-slate-400">
                No file_id attachments in chats yet.
              </div>
            ) : (
              chatFiles.map((item, idx) => (
                <div
                  key={`${item.attachment.fileId}-${idx}`}
                  className="rounded-xl border border-white/10 bg-[#0A0D12] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">
                        {item.attachment.fileName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.chatTitle} · {item.attachment.mediaKind} ·{' '}
                        {formatBytes(item.attachment.fileSizeBytes)} · DC{item.attachment.dcId}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTab('decode');
                          setFileIdInput(item.attachment.fileId);
                          void inspectFileId(item.attachment.fileId);
                        }}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                      >
                        {t.inspectFileIdBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.attachment.fileId)}
                        className="flex items-center gap-1 rounded-lg bg-[#2AABEE]/15 px-2.5 py-1 text-[11px] font-medium text-[#7DD3FC] hover:bg-[#2AABEE]/25"
                      >
                        {copiedId === item.attachment.fileId ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>
                          {copiedId === item.attachment.fileId ? t.copied : 'file_id'}
                        </span>
                      </button>
                    </div>
                  </div>
                  <code className="mt-2 block truncate font-mono text-[11px] text-slate-400">
                    {item.attachment.fileId}
                  </code>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
