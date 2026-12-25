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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-2.5 pb-[max(1.4rem,calc(env(safe-area-inset-bottom)+1.1rem))] sm:px-5 sm:pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.65rem))] [@media(max-height:520px)]:pb-[max(1.45rem,calc(env(safe-area-inset-bottom)+1.2rem))]">
      <div
        className="pointer-events-auto botanical-surface w-full max-w-[312px] rounded-[18px] p-3.5 text-center transition-opacity duration-700 sm:max-w-[440px] sm:rounded-[24px] sm:p-6 [@media(max-height:520px)]:max-w-[560px] [@media(max-height:520px)]:px-5 [@media(max-height:520px)]:py-3.5"
        role="status"
        aria-live="polite"
      >
        <h2 className="font-display text-[1.32rem] font-normal leading-tight tracking-[-0.02em] text-[#2C3A2E] sm:text-[1.95rem] [@media(max-height:520px)]:text-[1.4rem]">
          {isBreakDone ? 'Ready when you are.' : "Look what you've grown."}
        </h2>
        <p className="mt-1 text-[12px] text-[#5A6B5C] sm:text-sm [@media(max-height:520px)]:text-xs">
          {isBreakDone
            ? `${formatDurationLabel(durationMinutes)} rest complete`
            : `${formatDurationLabel(durationMinutes)} focused`}
        </p>

        {!isBreakDone && (trimmedTask || totalSteps > 0) && (
          <p className="mt-1 text-[11px] text-[#4C5D4F] sm:mt-1.5 sm:text-xs [@media(max-height:520px)]:text-[11px]">
            {trimmedTask ? `${trimmedTask}` : 'Focus Path'}
            {totalSteps > 0 ? ` · ${completedSteps} / ${totalSteps} stones tended` : ''}
          </p>
        )}

        <div className="mt-3 flex flex-col gap-2 sm:mt-4 sm:flex-row sm:gap-2.5 [@media(max-height:520px)]:mt-3 [@media(max-height:520px)]:flex-row">
          <button
            type="button"
            onClick={onGrowAnother}
            className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#4F7051] px-4 text-[12.5px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] whitespace-nowrap sm:min-h-[44px] sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-sm"
          >
            <Sprout className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Grow Another Garden</span>
          </button>

          {!isBreakDone && (
            <button
              type="button"
              onClick={onTakeBreak}
              className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4D0C2] bg-[#FAF9F3] px-4 text-[12.5px] font-medium text-[#2C3A2E] transition-colors hover:bg-[#EFECE2] whitespace-nowrap sm:min-h-[44px] sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-sm"
            >
              <Coffee className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              <span>Take a Break</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
