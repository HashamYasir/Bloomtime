import { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, X } from 'lucide-react';
import {
  formatPostcardFilename,
  type PostcardOptions,
  type PostcardStyle,
} from '../utils/postcardExport';
import { formatDurationLabel, type TimerMode } from '../utils/timerMath';

interface PostcardModalProps {
  open: boolean;
  busy: boolean;
  mode: TimerMode;
  durationMinutes: number;
  focusTask?: string;
  completedSteps: number;
  totalSteps: number;
  onExport: (options: PostcardOptions) => void;
  onClose: () => void;
}

/**
 * Compact, serene export sheet letting users choose between a clean Garden-only
 * image and a minimal Bloomtime postcard. Private text is excluded by default.
 */
export function PostcardModal({
  open,
  busy,
  mode,
  durationMinutes,
  focusTask,
  completedSteps,
  totalSteps,
  onExport,
  onClose,
}: PostcardModalProps) {
  const [style, setStyle] = useState<PostcardStyle>('garden-only');
  const [includeIntention, setIncludeIntention] = useState(false);
  const [includeSteps, setIncludeSteps] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const trimmedTask = focusTask?.trim() ?? '';
  const hasIntention = trimmedTask.length > 0;
  const hasSteps = totalSteps > 0;

  useEffect(() => {
    if (!open) return;
    // Reset private text toggles OFF every time the sheet opens
    setIncludeIntention(false);
    setIncludeSteps(false);
    window.requestAnimationFrame(() => {
      confirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const previewFilename = formatPostcardFilename(new Date());
  const durationLabel = `${formatDurationLabel(durationMinutes)} ${mode === 'break' ? 'rest' : 'focused'}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/[0.22] p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      data-testid="postcard-modal-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="postcard-modal-title"
        data-testid="postcard-modal"
        className="panel-reveal botanical-surface w-full max-w-[360px] rounded-[22px] p-4 sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="postcard-modal-title"
              className="font-display text-[1.35rem] font-normal leading-tight tracking-[-0.02em] text-[var(--surface-ink)]"
            >
              Save Postcard
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[var(--surface-ink-muted)]">
              Captures the live garden without interface controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close postcard options"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors duration-150 hover:bg-black/[0.06] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142]"
          >
            <X className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        <fieldset className="mt-3.5 flex flex-col gap-2" aria-label="Export style">
          <legend className="sr-only">Choose export style</legend>

          <button
            type="button"
            role="radio"
            aria-checked={style === 'garden-only'}
            data-testid="postcard-style-garden-only"
            onClick={() => setStyle('garden-only')}
            className={`flex w-full items-start gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] ${
              style === 'garden-only'
                ? 'border-[#3F6142] bg-[#FAF9F3]/95'
                : 'border-black/[0.1] bg-black/[0.025] hover:bg-black/[0.045]'
            }`}
          >
            <ImageIcon
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                style === 'garden-only' ? 'text-[#3F6142]' : 'text-[var(--surface-ink-muted)]'
              }`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-medium text-[var(--surface-ink)]">
                Garden only
              </span>
              <span className="block text-[11px] leading-snug text-[var(--surface-ink-muted)]">
                Clean image of the sanctuary with no text.
              </span>
            </span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={style === 'postcard'}
            data-testid="postcard-style-postcard"
            onClick={() => setStyle('postcard')}
            className={`flex w-full items-start gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] ${
              style === 'postcard'
                ? 'border-[#3F6142] bg-[#FAF9F3]/95'
                : 'border-black/[0.1] bg-black/[0.025] hover:bg-black/[0.045]'
            }`}
          >
            <Camera
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                style === 'postcard' ? 'text-[#3F6142]' : 'text-[var(--surface-ink-muted)]'
              }`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-medium text-[var(--surface-ink)]">
                Bloomtime postcard
              </span>
              <span className="block text-[11px] leading-snug text-[var(--surface-ink-muted)]">
                Minimal frame with branding, {durationLabel}, and today’s date.
              </span>
            </span>
          </button>
        </fieldset>

        {style === 'postcard' && (hasIntention || hasSteps) && (
          <div className="mt-2.5 flex flex-col gap-1.5 rounded-xl bg-black/[0.04] px-3 py-2.5">
            {hasIntention && (
              <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-[var(--surface-ink)]">
                <input
                  type="checkbox"
                  checked={includeIntention}
                  onChange={(e) => setIncludeIntention(e.target.checked)}
                  data-testid="postcard-include-intention"
                  className="mt-0.5 h-3.5 w-3.5 accent-[#466849] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3F6142]"
                />
                <span className="min-w-0">
                  <span className="font-medium">Include main intention</span>
                  <span className="block truncate text-[10.5px] text-[var(--surface-ink-muted)]">
                    {trimmedTask}
                  </span>
                </span>
              </label>
            )}
            {hasSteps && (
              <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-[var(--surface-ink)]">
                <input
                  type="checkbox"
                  checked={includeSteps}
                  onChange={(e) => setIncludeSteps(e.target.checked)}
                  data-testid="postcard-include-steps"
                  className="h-3.5 w-3.5 accent-[#466849] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3F6142]"
                />
                <span>
                  <span className="font-medium">Include stepping stones</span>{' '}
                  <span className="text-[10.5px] text-[var(--surface-ink-muted)]">
                    ({completedSteps} / {totalSteps})
                  </span>
                </span>
              </label>
            )}
          </div>
        )}

        <p className="mt-2.5 truncate text-[10px] text-[var(--surface-ink-muted)]">
          File: {previewFilename}
        </p>

        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[42px] flex-1 rounded-xl border border-[#C9C5B6] bg-[#FAF9F3] px-3 text-[12.5px] font-medium text-[var(--surface-ink)] transition-colors duration-150 hover:bg-[#EFECE2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            disabled={busy}
            data-testid="postcard-download-btn"
            onClick={() =>
              onExport({
                style,
                includeIntention: style === 'postcard' && includeIntention,
                includeSteps: style === 'postcard' && includeSteps,
                durationMinutes,
                mode,
                focusTask,
                completedSteps,
                totalSteps,
                date: new Date(),
              })
            }
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-3 text-[12.5px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 hover:bg-[#3A593D] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] disabled:opacity-55"
          >
            <Camera className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
            <span>{busy ? 'Creating…' : 'Download PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
