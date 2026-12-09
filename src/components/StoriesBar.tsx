import React, { useState } from 'react';
import { Plus, Send, Sparkles, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppLanguage, StoryItem } from '../types';

interface StoriesBarProps {
  stories: StoryItem[];
  language: AppLanguage;
  onAddStory: (text: string) => Promise<void>;
}

export const StoriesBar: React.FC<StoriesBarProps> = ({
  stories,
  language,
  onAddStory,
}) => {
  const t = COPY[language];
  const [viewedIds, setViewedIds] = useState<Record<string, boolean>>({});
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [storyText, setStoryText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleOpenStory = (story: StoryItem) => {
    setViewedIds((prev) => ({ ...prev, [story.id]: true }));
    setActiveStory(story);
  };

  const handleSubmitStory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = storyText.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await onAddStory(trimmed);
      setStoryText('');
      setComposerOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="border-b border-white/10 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>{t.storiesLabel}</span>
          <span className="font-mono text-slate-500">{stories.length}</span>
        </div>
        <div className="flex items-center gap-2.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="flex w-13 shrink-0 flex-col items-center gap-1 text-center group"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-[#2AABEE]/70 bg-[#2AABEE]/10 text-[#2AABEE] transition group-hover:bg-[#2AABEE]/20">
              <Plus className="h-4 w-4" />
            </div>
            <span className="w-full truncate text-[10px] text-slate-300">{t.addStoryBtn}</span>
          </button>

          {stories.map((story) => {
            const isViewed = story.viewed || viewedIds[story.id];
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => handleOpenStory(story)}
                className="flex w-13 shrink-0 flex-col items-center gap-1 text-center"
              >
                <div
                  className={`rounded-full p-[2px] ${
                    isViewed
                      ? 'bg-white/20'
                      : 'bg-gradient-to-tr from-[#2AABEE] via-sky-400 to-emerald-400'
                  }`}
                >
                  <div
                    className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-black text-xs font-semibold text-white"
                    style={{ backgroundColor: story.avatarColor }}
                  >
                    {story.authorInitials}
                  </div>
                </div>
                <span className="w-full truncate text-[10px] text-slate-300">
                  {story.authorName.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {activeStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-white/15 bg-[#0E131A] shadow-2xl">
            <div className="h-1 w-full bg-white/10">
              <div className="h-full w-full bg-[#2AABEE]" />
            </div>
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: activeStory.avatarColor }}
                >
                  {activeStory.authorInitials}
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">{activeStory.authorName}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {activeStory.createdAt}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStory(null)}
                aria-label="Close story"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[200px] items-center justify-center bg-gradient-to-br from-[#0A131E] via-[#0D1117] to-[#081A17] p-6 text-center">
              <p className="text-base font-medium leading-relaxed text-slate-100">
                {activeStory.text}
              </p>
            </div>
          </div>
        </div>
      )}

      {composerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSubmitStory(e)}
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#11151C] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-[#2AABEE]" />
                <span>{t.addStoryBtn}</span>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close story composer"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={4}
              maxLength={280}
              value={storyText}
              onChange={(e) => setStoryText(e.target.value)}
              placeholder="Share a quick status update..."
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#0A0D12] p-3 text-sm text-white placeholder-slate-500 focus:border-[#2AABEE] focus:outline-none"
            />
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting || !storyText.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-[#2AABEE] px-4 py-1.5 text-xs font-semibold text-[#061018] transition hover:bg-[#3CB7F5] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{t.addStoryBtn}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
