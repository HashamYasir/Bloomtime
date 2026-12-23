import { Coffee, Sprout } from 'lucide-react';
import { TimerMode, formatDurationLabel } from '../utils/timerMath';

interface CompletionPanelProps {
  mode: TimerMode;
  durationMinutes: number;
  focusTask?: string;
  completedSteps?: number;
  totalSteps?: number;
  onGrowAnother: () => void;
  onTakeBreak: () => void;
}

export function CompletionPanel({
  mode,
  durationMinutes,
  focusTask,
  completedSteps = 0,
  totalSteps = 0,
  onGrowAnother,
  onTakeBreak,
}: CompletionPanelProps) {
  const isBreakDone = mode === 'break';
  const trimmedTask = focusTask?.trim() ?? '';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(1.9rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:px-5 sm:pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.65rem))] [@media(max-height:520px)]:pb-[max(1.45rem,calc(env(safe-area-inset-bottom)+1.2rem))]">
      <div
        className="pointer-events-auto botanical-surface w-full max-w-[440px] rounded-[24px] p-5 text-center transition-opacity duration-700 sm:p-6 [@media(max-height:520px)]:max-w-[560px] [@media(max-height:520px)]:px-5 [@media(max-height:520px)]:py-3.5"
        role="status"
        aria-live="polite"
      >
        <h2 className="font-display text-[1.7rem] font-normal leading-tight tracking-[-0.02em] text-[#2C3A2E] sm:text-[1.95rem] [@media(max-height:520px)]:text-[1.4rem]">
          {isBreakDone ? 'Ready when you are.' : "Look what you've grown."}
        </h2>
        <p className="mt-1 text-sm text-[#5A6B5C] [@media(max-height:520px)]:text-xs">
          {isBreakDone
            ? `${formatDurationLabel(durationMinutes)} rest complete`
            : `${formatDurationLabel(durationMinutes)} focused`}
        </p>

        {!isBreakDone && (trimmedTask || totalSteps > 0) && (
          <p className="mt-1.5 text-xs text-[#4C5D4F] [@media(max-height:520px)]:text-[11px]">
            {trimmedTask ? `${trimmedTask}` : 'Focus Path'}
            {totalSteps > 0 ? ` · ${completedSteps} / ${totalSteps} stones tended` : ''}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row [@media(max-height:520px)]:mt-3 [@media(max-height:520px)]:flex-row">
          <button
            type="button"
            onClick={onGrowAnother}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#4F7051] px-5 text-sm font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] whitespace-nowrap"
          >
            <Sprout className="h-4 w-4" aria-hidden="true" />
            <span>Grow Another Garden</span>
          </button>

          {!isBreakDone && (
            <button
              type="button"
              onClick={onTakeBreak}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[#D4D0C2] bg-[#FAF9F3] px-5 text-sm font-medium text-[#2C3A2E] transition-colors hover:bg-[#EFECE2] whitespace-nowrap"
            >
              <Coffee className="h-4 w-4" aria-hidden="true" />
              <span>Take a Break</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
