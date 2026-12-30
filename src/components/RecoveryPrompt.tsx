import { useEffect, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import {
  RecoveredSessionSnapshot,
  computeRemainingMs,
  countCompletedSteps,
  formatCountdown,
} from '../utils/timerMath';

interface RecoveryPromptProps {
  recovery: RecoveredSessionSnapshot;
  onContinue: () => void;
  onStartFresh: () => void;
}

/**
 * Compact, subtle recovery panel matching Bloomtime's existing glass dock surface.
 * Appears only when a valid unfinished session is found in local storage after reload.
 */
export function RecoveryPrompt({
  recovery,
  onContinue,
  onStartFresh,
}: RecoveryPromptProps) {
  const [liveRemainingMs, setLiveRemainingMs] = useState(() =>
    recovery.savedStatus === 'running' && recovery.deadlineAtMs !== null
      ? Math.max(0, recovery.deadlineAtMs - Date.now())
      : computeRemainingMs(recovery.elapsedMs, recovery.durationMs),
  );

  // Refresh the displayed remaining countdown every second for an in-flight running session
  // without starting the main timer loop until the user chooses "Continue Session".
  useEffect(() => {
    if (recovery.savedStatus !== 'running' || recovery.deadlineAtMs === null) {
      setLiveRemainingMs(computeRemainingMs(recovery.elapsedMs, recovery.durationMs));
      return;
    }
    const update = () => {
      setLiveRemainingMs(Math.max(0, recovery.deadlineAtMs! - Date.now()));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [recovery.savedStatus, recovery.deadlineAtMs, recovery.elapsedMs, recovery.durationMs]);

  const completedSteps = countCompletedSteps(recovery.focusPath);
  const totalSteps = recovery.focusPath.steps.length;
  const trimmedTask = recovery.focusPath.task.trim();
  const modeLabel = recovery.mode === 'break' ? 'Break' : 'Focus';
  const isExpiredWhilePrompting = recovery.savedStatus === 'running' && liveRemainingMs <= 0;

  const statusMeta = isExpiredWhilePrompting
    ? `${modeLabel} ready to finish`
    : recovery.savedStatus === 'paused'
      ? `Paused · ${formatCountdown(liveRemainingMs)} left · ${modeLabel}`
      : `${formatCountdown(liveRemainingMs)} left · ${modeLabel}`;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] sm:px-3 sm:pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] lg:items-start lg:px-6 lg:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:right-0 [@media(max-height:520px)]:w-[286px] [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2">
      <div
        role="region"
        aria-label="Session recovery"
        data-testid="recovery-prompt"
        data-control-dock="true"
        className="pointer-events-auto botanical-surface panel-reveal w-full max-w-[308px] rounded-[18px] p-3.5 text-center sm:max-w-[400px] sm:rounded-[22px] sm:p-5 lg:rounded-[24px] [@media(max-height:520px)]:max-w-none [@media(max-height:520px)]:rounded-[20px] [@media(max-height:520px)]:p-3.5"
      >
        <h2 className="font-display text-[1.28rem] font-normal leading-tight tracking-[-0.02em] text-[var(--surface-ink)] sm:text-[1.6rem]">
          Your garden is waiting.
        </h2>
        <p className="mt-1 text-[11.5px] font-medium text-[var(--surface-ink-muted)] sm:text-[13px]">
          Continue where you left off.
        </p>

        <div className="mt-2.5 rounded-xl border border-[#DFDBD0] bg-[#FAF9F3]/85 px-3 py-2 text-center">
          <p
            className="tabular-nums text-[11.5px] font-medium text-[var(--surface-ink)] sm:text-[12.5px]"
            data-testid="recovery-status-meta"
          >
            {statusMeta}
          </p>
          {(trimmedTask || totalSteps > 0) && (
            <p className="mt-0.5 line-clamp-2 break-words text-[11px] leading-snug text-[var(--surface-ink-muted)] sm:text-[11.5px]">
              {trimmedTask ? trimmedTask : 'Focus Path'}
              {totalSteps > 0 ? ` · ${completedSteps}/${totalSteps} stones` : ''}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:mt-4 sm:flex-row sm:gap-2.5">
          <button
            type="button"
            onClick={onContinue}
            data-testid="recovery-continue-btn"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-4 text-[13px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.985] active:bg-[#314B33] whitespace-nowrap sm:rounded-2xl sm:text-[13px]"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Continue Session</span>
          </button>

          <button
            type="button"
            onClick={onStartFresh}
            data-testid="recovery-fresh-btn"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#C9C5B6] bg-[#FAF9F3] px-4 text-[13px] font-medium text-[var(--surface-ink)] transition-[background-color,transform] duration-150 ease-out hover:bg-[#EFECE2] active:scale-[0.985] whitespace-nowrap sm:rounded-2xl sm:text-[13px]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
            <span>Start Fresh</span>
          </button>
        </div>
      </div>
    </div>
  );
}
