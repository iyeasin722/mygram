import React, { useMemo, useState } from 'react';
import { Grid, Sparkles, X } from 'lucide-react';
import type { Epk3PackStats } from '../types';

interface Epk3InspectorModalProps {
  open: boolean;
  stats: Epk3PackStats;
  onClose: () => void;
}

const CODEC_LABELS: Record<string, string> = {
  '0': 'Codec 0 · Raw DEFLATE + LUT',
  '1': 'Codec 1 · VP8L Index + LUT',
  '2': 'Codec 2 · Whole RGBA VP8L',
  '3': 'Codec 3 · PNG / Lossy WebP',
  '4': 'Codec 4 · Palette-only Copy',
};

const PREDICTION_LABELS: Record<string, string> = {
  '0': 'Pred 0 · Direct Index',
  '1': 'Pred 1 · XOR + LUT',
  '2': 'Pred 2 · Add Mod 256',
  '3': 'Pred 3 · Fixed Split (x=32)',
  '4': 'Pred 4 · Direct Parent Copy',
  '5': 'Pred 5 · Variable Vertical Cut',
  '6': 'Pred 6 · Variable Horizontal Cut',
};

// Reconstructs a 16x16 preview glyph using the exact 3-bit symmetry transform from FORMAT.md
function sampleTransformedGrid(transformBits: number, cutPos: number, splitMode: 'none' | 'vertical' | 'horizontal') {
  const N = 16;
  const cells: Array<{ region: 'A' | 'B'; active: boolean }> = [];
  const scaledCut = Math.max(1, Math.min(N - 1, Math.round((cutPos / 64) * N)));

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let sx = x;
      let sy = y;
      if (transformBits & 1) sx = N - 1 - sx;
      if (transformBits & 2) sy = N - 1 - sy;
      if (transformBits & 4) {
        const tmp = sx;
        sx = sy;
        sy = tmp;
      }
      // Asymmetric test pattern to make reflections & transposes obvious
      const active =
        (sx >= 2 && sx <= 5 && sy >= 3 && sy <= 12) ||
        (sx >= 6 && sx <= 10 && sy >= 3 && sy <= 5) ||
        (sx === 11 && sy === 11);

      let region: 'A' | 'B' = 'A';
      if (splitMode === 'vertical' && x >= scaledCut) region = 'B';
      if (splitMode === 'horizontal' && y >= scaledCut) region = 'B';
      cells.push({ region, active });
    }
  }
  return cells;
}

export const Epk3InspectorModal: React.FC<Epk3InspectorModalProps> = ({
  open,
  stats,
  onClose,
}) => {
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [transpose, setTranspose] = useState(false);
  const [splitMode, setSplitMode] = useState<'none' | 'vertical' | 'horizontal'>('vertical');
  const [cutPos, setCutPos] = useState(32);

  const transformBits = (flipX ? 1 : 0) | (flipY ? 2 : 0) | (transpose ? 4 : 0);

  const grid = useMemo(
    () => sampleTransformedGrid(transformBits, cutPos, splitMode),
    [transformBits, cutPos, splitMode]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-white/10 bg-[#11151C] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2AABEE]/15 text-[#2AABEE]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">EPK3 v3 Emoji Pack Inspector</h2>
              <p className="text-xs text-slate-400">
                64×64 indexed atlas · {stats.emojiCount.toLocaleString()} emojis ·{' '}
                {stats.internalMaskCount} internal masks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close EPK3 inspector"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="text-xs text-slate-400">Pack Size</div>
            <div className="mt-1 font-mono text-lg font-semibold text-white">
              {(stats.packBytes / (1024 * 1024)).toFixed(2)} MB
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="text-xs text-slate-400">Saved vs Raw</div>
            <div className="mt-1 font-mono text-lg font-semibold text-emerald-400">
              -{stats.savingPercent.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="text-xs text-slate-400">Joint Roots</div>
            <div className="mt-1 font-mono text-lg font-semibold text-white">
              {stats.jointRoots} / {stats.jointRecords}
            </div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-3">
            <div className="text-xs text-slate-400">Quality Failures</div>
            <div className="mt-1 font-mono text-lg font-semibold text-white">
              {stats.qualityGateFailures}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <Grid className="h-4 w-4 text-[#2AABEE]" />
                <span>3-Bit Symmetry &amp; Split Simulator</span>
              </h3>
              <span className="font-mono text-xs text-slate-400">
                transform = {transformBits}
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
              <div
                className="grid shrink-0 gap-px rounded-lg border border-white/10 bg-white/10 p-1"
                style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}
              >
                {grid.map((cell, idx) => (
                  <div
                    key={idx}
                    className={`h-2.5 w-2.5 ${
                      cell.active
                        ? cell.region === 'A'
                          ? 'bg-[#2AABEE]'
                          : 'bg-[#34D399]'
                        : cell.region === 'A'
                          ? 'bg-[#11151C]'
                          : 'bg-[#161D26]'
                    }`}
                  />
                ))}
              </div>

              <div className="w-full space-y-2.5 text-xs">
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 px-2.5 py-1.5 text-slate-300">
                  <span>Bit 0 · Horizontal Flip</span>
                  <input
                    type="checkbox"
                    checked={flipX}
                    onChange={(e) => setFlipX(e.target.checked)}
                    className="accent-[#2AABEE]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 px-2.5 py-1.5 text-slate-300">
                  <span>Bit 1 · Vertical Flip</span>
                  <input
                    type="checkbox"
                    checked={flipY}
                    onChange={(e) => setFlipY(e.target.checked)}
                    className="accent-[#2AABEE]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 px-2.5 py-1.5 text-slate-300">
                  <span>Bit 2 · Transpose (x ↔ y)</span>
                  <input
                    type="checkbox"
                    checked={transpose}
                    onChange={(e) => setTranspose(e.target.checked)}
                    className="accent-[#2AABEE]"
                  />
                </label>
                <div className="pt-1">
                  <div className="mb-1 flex justify-between text-slate-400">
                    <span>Split Mode</span>
                    <span>Cut @ {cutPos}/64</span>
                  </div>
                  <div className="flex gap-1">
                    {(['none', 'vertical', 'horizontal'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSplitMode(m)}
                        className={`flex-1 rounded px-2 py-1 capitalize transition ${
                          splitMode === m
                            ? 'bg-[#2AABEE] font-semibold text-[#061018]'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  {splitMode !== 'none' && (
                    <input
                      type="range"
                      min={4}
                      max={60}
                      value={cutPos}
                      onChange={(e) => setCutPos(Number(e.target.value))}
                      className="mt-2 w-full accent-[#2AABEE]"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4">
              <h3 className="text-sm font-semibold text-white">Codec Distribution</h3>
              <div className="mt-3 space-y-2">
                {Object.entries(stats.codecCounts).map(([k, count]) => {
                  const total = stats.emojiCount + stats.internalMaskCount;
                  const pct = Math.round((count / total) * 100);
                  return (
                    <div key={k} className="text-xs">
                      <div className="flex justify-between text-slate-300">
                        <span>{CODEC_LABELS[k] || `Codec ${k}`}</span>
                        <span className="font-mono text-slate-400">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full bg-[#2AABEE]"
                          style={{ width: `${Math.max(2, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0A0D12] p-4">
              <h3 className="text-sm font-semibold text-white">Prediction Modes</h3>
              <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs">
                {Object.entries(stats.predictionCounts).map(([k, count]) => (
                  <div key={k} className="flex justify-between text-slate-300">
                    <span>{PREDICTION_LABELS[k] || `Pred ${k}`}</span>
                    <span className="font-mono text-slate-400">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-white/10 bg-[#0A0D12] px-3.5 py-2.5 text-xs text-slate-400">
          <span className="font-medium text-slate-300">Pack SHA-256: </span>
          <code className="break-all font-mono text-[11px] text-[#7DD3FC]">{stats.sha256}</code>
        </div>
      </div>
    </div>
  );
};
