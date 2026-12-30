import { Camera, Coffee, Sprout } from 'lucide-react';
import { TimerMode, formatDurationLabel } from '../utils/timerMath';

interface CompletionPanelProps {
  mode: TimerMode;
  durationMinutes: number;
  focusTask?: string;
  completedSteps?: number;
  totalSteps?: number;
  postcardBusy?: boolean;
  onGrowAnother: () => void;
  onTakeBreak: () => void;
  onSavePostcard: () => void;
}

export function CompletionPanel({
  mode,
  durationMinutes,
  focusTask,
  completedSteps = 0,
  totalSteps = 0,
  postcardBusy = false,
  onGrowAnother,
  onTakeBreak,
  onSavePostcard,
}: CompletionPanelProps) {
  const isBreakDone = mode === 'break';
  const trimmedTask = focusTask?.trim() ?? '';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(1.4rem,calc(env(safe-area-inset-bottom)+1.1rem))] sm:px-5 sm:pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.65rem))] [@media(max-height:520px)]:pb-[max(1.45rem,calc(env(safe-area-inset-bottom)+1.2rem))]">
      <div
        data-control-dock="true"
        className="pointer-events-auto botanical-surface panel-reveal w-full max-w-[min(344px,calc(100vw-1.25rem))] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-[20px] p-4 text-center sm:max-w-[440px] sm:rounded-[24px] sm:p-6 [@media(max-height:520px)]:max-w-[560px] [@media(max-height:520px)]:px-5 [@media(max-height:520px)]:py-3.5"
        role="region"
        aria-label={isBreakDone ? 'Break complete' : 'Focus session complete'}
      >
        <h2 className="font-display text-[1.32rem] font-normal leading-tight tracking-[-0.02em] text-[var(--surface-ink)] sm:text-[1.95rem] [@media(max-height:520px)]:text-[1.4rem]">
          {isBreakDone ? 'Ready when you are.' : "Look what you've grown."}
        </h2>
        <p className="mt-1 text-[12px] font-medium text-[var(--surface-ink-muted)] sm:text-sm [@media(max-height:520px)]:text-xs">
          {isBreakDone
            ? `${formatDurationLabel(durationMinutes)} rest complete`
            : `${formatDurationLabel(durationMinutes)} focused`}
        </p>

        {!isBreakDone && (trimmedTask || totalSteps > 0) && (
          <p className="mt-1 line-clamp-2 break-words text-[11.5px] font-medium leading-snug text-[var(--surface-ink-muted)] sm:mt-1.5 sm:text-xs [@media(max-height:520px)]:text-[11px]">
            {trimmedTask ? `${trimmedTask}` : 'Focus Path'}
            {totalSteps > 0 ? ` · ${completedSteps} / ${totalSteps} stones tended` : ''}
          </p>
        )}

        <div className="mt-3.5 flex flex-col gap-2 sm:mt-4 sm:flex-row sm:gap-2.5 [@media(max-height:520px)]:mt-3 [@media(max-height:520px)]:flex-row">
          <button
            type="button"
            onClick={onGrowAnother}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-4 text-[13px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.985] active:bg-[#314B33] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] whitespace-nowrap sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-sm"
          >
            <Sprout className="h-4 w-4" aria-hidden="true" />
            <span>Grow Another Garden</span>
          </button>

          {!isBreakDone && (
            <button
              type="button"
              onClick={onTakeBreak}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#C9C5B6] bg-[#FAF9F3] px-4 text-[13px] font-medium text-[var(--surface-ink)] transition-[background-color,transform] duration-150 ease-out hover:bg-[#EFECE2] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] whitespace-nowrap sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-sm"
            >
              <Coffee className="h-4 w-4" aria-hidden="true" />
              <span>Take a Break</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onSavePostcard}
          disabled={postcardBusy}
          data-testid="completion-save-postcard-btn"
          className="mt-2 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium text-[var(--surface-ink-muted)] transition-[background-color,color] duration-150 ease-out hover:bg-black/[0.05] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] disabled:opacity-50"
        >
          <Camera className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
          <span>{postcardBusy ? 'Creating postcard…' : 'Save Postcard'}</span>
        </button>
      </div>
    </div>
  );
}
