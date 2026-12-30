import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import {
  FocusPathData,
  MAX_FOCUS_STEPS,
  PRESET_DURATIONS_MIN,
  TimerMode,
  TimerStatus,
  computeRemainingMs,
  countCompletedSteps,
  formatCountdown,
  validateCustomMinutes,
} from '../utils/timerMath';
import { getStageName } from '../utils/growthMath';

interface ControlDockProps {
  mode: TimerMode;
  status: TimerStatus;
  durationMinutes: number;
  durationMs: number;
  elapsedMs: number;
  gardenProgress: number;
  customOpen: boolean;
  controlsHidden: boolean;
  focusPath: FocusPathData;
  focusPathExpanded: boolean;
  onSelectDuration: (minutes: number) => void;
  onSetCustomOpen: (open: boolean) => void;
  onSetFocusPathExpanded: (expanded: boolean) => void;
  onSetFocusTask: (task: string) => void;
  onAddFocusStep: (text: string) => void;
  onToggleFocusStep: (id: string) => void;
  onRemoveFocusStep: (id: string) => void;
  onClearFocusPath: () => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onToggleControlsHidden: () => void;
  idleFaded?: boolean;
  onRevealControls?: () => void;
}

const STONE_SHAPES = [
  'M8 22C4 14 11 6 22 5C34 4 43 10 44 19C45 29 36 35 23 35C12 35 10 29 8 22Z',
  'M6 20C5 11 14 5 25 6C37 7 45 14 43 24C41 32 32 36 20 34C10 33 7 27 6 20Z',
  'M7 18C9 9 18 4 29 6C39 8 46 16 42 25C38 33 27 36 17 34C8 32 5 25 7 18Z',
] as const;

const REWARD_CAPTIONS = [
  'Entry path & lantern',
  'Bridge path & lantern',
  'Torii path & lotus',
] as const;

const CONFIRMATION_LINES = [
  'A stepping stone is lit.',
  'Your path grows brighter.',
  'One step closer.',
] as const;

interface SteppingStoneProps {
  index: number;
  label?: string;
  done?: boolean;
  empty?: boolean;
  onClick: () => void;
  onRemove?: () => void;
  rewardText: string;
}

/**
 * Single organic Japanese garden stepping stone button.
 * Illuminates with a warm lantern aura & brief sakura petal spark when completed.
 */
function SteppingStoneNode({
  index,
  label,
  done = false,
  empty = false,
  onClick,
  onRemove,
  rewardText,
}: SteppingStoneProps) {
  const [sparkKey, setSparkKey] = useState(0);
  const prevDoneRef = useRef(done);

  useEffect(() => {
    if (done && !prevDoneRef.current) {
      setSparkKey((k) => k + 1);
    }
    prevDoneRef.current = done;
  }, [done]);

  const pathD = STONE_SHAPES[index % STONE_SHAPES.length];

  return (
    <div className="group relative flex flex-1 flex-col items-center gap-1 min-w-0">
      <div className="relative flex items-center justify-center">
        {/* Brief delicate sakura petal spark when a stepping stone lights up */}
        {done && sparkKey > 0 && (
          <span key={sparkKey} aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              className="petal-spark absolute h-2 w-2 rounded-full bg-[#F4C4D0]"
              style={{ '--tx': '-18px', '--ty': '-20px' } as React.CSSProperties}
            />
            <span
              className="petal-spark absolute h-1.5 w-2 rounded-full bg-[#F7D7A2]"
              style={{ '--tx': '18px', '--ty': '-16px', animationDelay: '70ms' } as React.CSSProperties}
            />
            <span
              className="petal-spark absolute h-1.5 w-1.5 rounded-full bg-[#FCE6EC]"
              style={{ '--tx': '2px', '--ty': '-24px', animationDelay: '120ms' } as React.CSSProperties}
            />
          </span>
        )}

        <button
          type="button"
          onClick={onClick}
          data-testid={empty ? `focus-stone-empty-${index}` : `focus-step-toggle-${index}`}
          role={empty ? 'button' : 'checkbox'}
          aria-checked={empty ? undefined : done}
          aria-label={
            empty
              ? `Add milestone ${index + 1}`
              : `${label} — ${done ? 'completed' : 'mark complete'}`
          }
          className={`relative flex h-[44px] w-[48px] sm:h-[44px] sm:w-[54px] items-center justify-center rounded-full transition-transform duration-150 ease-out hover:scale-[1.03] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] ${
            done ? 'stone-awakened' : ''
          }`}
        >
          <svg viewBox="0 0 50 40" className="h-[32px] w-[40px] sm:h-[38px] sm:w-[48px] overflow-visible" aria-hidden="true">
            {/* Soft warm halo beneath completed stone */}
            {done && (
              <ellipse cx="25" cy="21" rx="23" ry="17" fill="#F2CE6B" opacity="0.34" />
            )}
            <path
              d={pathD}
              fill={
                empty
                  ? 'rgba(235, 231, 219, 0.52)'
                  : done
                    ? '#FFF2C8'
                    : '#DED9CC'
              }
              stroke={
                empty
                  ? '#9FA798'
                  : done
                    ? '#B8882C'
                    : '#899384'
              }
              strokeWidth={empty ? '1.35' : '1.5'}
              strokeDasharray={empty ? '3 3' : undefined}
            />
            {/* Inner highlight ridge */}
            {!empty && (
              <path
                d="M15 15C20 11 29 10 35 14"
                stroke={done ? '#FFFFFF' : '#F3F0E7'}
                strokeWidth="1.6"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
              />
            )}
            {/* Subtle center mark: tiny glowing lotus dot when lit, faint plus when empty */}
            {done ? (
              <circle cx="25" cy="20.5" r="3.2" fill="#C98D1F" />
            ) : empty ? (
              <path d="M25 16V24M21 20H29" stroke="#5A665A" strokeWidth="1.5" strokeLinecap="round" />
            ) : (
              <circle cx="25" cy="20.5" r="2.2" fill="#6D786C" opacity="0.65" />
            )}
          </svg>
        </button>

        {!empty && onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={`Remove milestone "${label}"`}
            className="absolute -right-1.5 -top-0.5 inline-flex h-[20px] w-[20px] items-center justify-center rounded-full border border-[#CFCAC0] bg-[#FAF9F3] text-[#505E52] opacity-85 shadow-xs transition-[opacity,color,transform] duration-150 ease-out before:absolute before:-inset-2 before:content-[''] hover:opacity-100 hover:text-[#7C3B30] active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3F6142]"
          >
            <X className="h-2.5 w-2.5" strokeWidth={2.4} />
          </button>
        )}
      </div>

      {/* Concise label & garden reward note beneath each stepping stone */}
      <div className="w-full px-0.5 text-center">
        {empty ? (
          <p className="text-[10.5px] text-[#526053]">Stone {index + 1}</p>
        ) : (
          <>
            <p
              className={`line-clamp-2 break-words text-[11px] leading-tight ${
                done ? 'font-medium text-[#634812]' : 'font-medium text-[var(--surface-ink)]'
              }`}
              title={label}
            >
              {label}
            </p>
            <p
              className={`text-[9.5px] leading-tight ${
                done ? 'font-medium text-[#735314]' : 'text-[#515F52]'
              }`}
            >
              {rewardText}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

interface FocusPathGardenProps {
  focusPath: FocusPathData;
  expanded: boolean;
  onToggleExpanded: () => void;
  onSetTask: (task: string) => void;
  onAddStep: (text: string) => void;
  onToggleStep: (id: string) => void;
  onRemoveStep: (id: string) => void;
  onClear: () => void;
  gardenProgress: number;
  compact?: boolean;
}

/**
 * Original Bloomtime Focus Path — miniature Japanese stepping-stone pathway
 * integrated directly inside the timer interface. Zero sliders, zero progress bars.
 */
function FocusPathGarden({
  focusPath,
  expanded,
  onToggleExpanded,
  onSetTask,
  onAddStep,
  onToggleStep,
  onRemoveStep,
  onClear,
  gardenProgress,
  compact = false,
}: FocusPathGardenProps) {
  const [stepInput, setStepInput] = useState('');
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const confirmIdxRef = useRef(0);
  const stepInputRef = useRef<HTMLInputElement>(null);
  const completedCount = countCompletedSteps(focusPath);
  const totalSteps = focusPath.steps.length;
  const canAddStep = totalSteps < MAX_FOCUS_STEPS;
  const hasContent = focusPath.task.trim().length > 0 || totalSteps > 0;

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (completedCount === 0 && confirmation !== null) {
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      setConfirmation(null);
    }
  }, [completedCount, confirmation]);

  const showConfirmation = () => {
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
    }
    const line = CONFIRMATION_LINES[confirmIdxRef.current % CONFIRMATION_LINES.length];
    confirmIdxRef.current += 1;
    setConfirmation(line);
    confirmTimerRef.current = window.setTimeout(() => {
      setConfirmation(null);
      confirmTimerRef.current = null;
    }, 2600);
  };

  const handleToggleStone = (id: string, currentlyDone: boolean) => {
    onToggleStep(id);
    if (!currentlyDone) {
      showConfirmation();
    }
  };

  const handleClearPath = () => {
    if (confirmTimerRef.current !== null) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    setConfirmation(null);
    onClear();
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = stepInput.trim();
    if (!trimmed || !canAddStep) return;
    onAddStep(trimmed);
    setStepInput('');
  };

  const focusAddInput = () => {
    stepInputRef.current?.focus();
  };

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onToggleExpanded();
        window.requestAnimationFrame(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="focus-path-toggle"]')?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, onToggleExpanded]);

  return (
    <div
      className={`${compact ? 'mt-1.5 pt-1.5 sm:mt-2 sm:pt-2' : 'mt-2.5 pt-2 sm:mt-3 sm:pt-2.5'} border-t border-[#DED9CC]`}
      data-testid="focus-path-inline"
    >
      {/* Quiet compact header displaying 3 miniature stepping stones on a winding path */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="inline-focus-path-body"
        data-testid="focus-path-toggle"
        className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left transition-colors duration-150 ease-out hover:bg-black/[0.045] active:bg-black/[0.07] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] sm:min-h-[44px] sm:gap-2.5 sm:rounded-xl sm:px-2 sm:py-1"
      >
        <span className="min-w-0 line-clamp-2 break-words text-[11.5px] font-medium leading-snug text-[var(--surface-ink)] sm:text-[12px]">
          {!expanded && focusPath.task.trim().length > 0 ? focusPath.task.trim() : 'Focus Path'}
        </span>

        <span className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Miniature curved moss trail preview with 3 organic stones */}
          <svg viewBox="0 0 68 20" className="h-[15px] w-[50px] sm:h-[18px] sm:w-[62px]" aria-hidden="true">
            <path
              d="M4 13 Q20 6 34 11 T64 9"
              fill="none"
              stroke={completedCount > 0 ? '#C9B17A' : '#CFCBC0'}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="2 3"
            />
            {[0, 1, 2].map((i) => {
              const cx = [12, 34, 56][i];
              const cy = [12, 10.5, 9.5][i];
              const step = focusPath.steps[i];
              const isLit = Boolean(step?.done);
              const isPlaced = Boolean(step);
              return (
                <g key={i}>
                  {isLit && <ellipse cx={cx} cy={cy} rx="7.5" ry="5.5" fill="#F2CE6B" opacity="0.45" />}
                  <ellipse
                    cx={cx}
                    cy={cy}
                    rx="5.6"
                    ry="4.1"
                    fill={isLit ? '#FFF0C2' : isPlaced ? '#DDD7C8' : '#ECE8DD'}
                    stroke={isLit ? '#C8993B' : isPlaced ? '#9BA495' : '#C3C6BC'}
                    strokeWidth="1.1"
                  />
                </g>
              );
            })}
          </svg>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-[#425245]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[#425245]" aria-hidden="true" />
          )}
        </span>
      </button>

      {/* Expanded Japanese stepping-stone pathway view */}
      {expanded && (
        <div
          id="inline-focus-path-body"
          className="panel-reveal mt-2 max-h-[min(320px,46vh)] overflow-y-auto px-0.5 [@media(max-height:520px)]:max-h-[38vh]"
        >
          {/* Minimal washi-style main intention field */}
          <label htmlFor="focus-path-task" className="sr-only">
            Main focus intention
          </label>
          <input
            id="focus-path-task"
            type="text"
            maxLength={90}
            value={focusPath.task}
            onChange={(e) => onSetTask(e.target.value)}
            placeholder="Main intention for this session…"
            className="h-10 w-full border-b border-[#C5C0B4] bg-transparent px-1 text-[16px] font-medium text-[var(--surface-ink)] placeholder:text-[13px] placeholder:text-[#5C6B5E] focus:border-[#3F6142] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] sm:h-9 sm:text-[12.5px] sm:placeholder:text-[12.5px]"
          />
          <p className="mt-1.5 px-0.5 text-[10.5px] leading-snug text-[#4B5A4D]">
            Complete stepping stones to light your garden. Optional.
          </p>

          {/* Winding miniature stepping-stone garden trail */}
          <div
            className="relative mt-2.5 rounded-2xl border border-[#DFDBD0] bg-[#F2EFE4]/85 px-2.5 pb-2.5 pt-3"
            aria-label="Stepping stone milestones"
          >
            {/* Subtle curved moss gravel trail behind the three stepping stones */}
            <svg
              viewBox="0 0 320 62"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-x-3 top-2.5 h-[52px] w-[calc(100%-1.5rem)]"
              aria-hidden="true"
            >
              <path
                d="M12 36 C78 14, 132 52, 162 32 C202 8, 250 48, 308 26"
                fill="none"
                stroke="#DAD4C4"
                strokeWidth="12"
                strokeLinecap="round"
                opacity="0.55"
              />
              <path
                d="M12 36 C78 14, 132 52, 162 32 C202 8, 250 48, 308 26"
                fill="none"
                stroke={completedCount > 0 ? '#C8A351' : '#B7BEB0'}
                strokeWidth="1.5"
                strokeDasharray="4 5"
                strokeLinecap="round"
                opacity="0.85"
              />
              {/* Tiny botanical moss dots framing the path */}
              <circle cx="48" cy="44" r="3" fill="#9BB394" opacity="0.45" />
              <circle cx="122" cy="18" r="2.5" fill="#9BB394" opacity="0.45" />
              <circle cx="206" cy="46" r="3" fill="#9BB394" opacity="0.45" />
              <circle cx="272" cy="16" r="2.4" fill="#F2C8D2" opacity="0.65" />
            </svg>

            <div className="relative z-10 flex items-start justify-between gap-1.5 sm:gap-2">
              {[0, 1, 2].map((slotIdx) => {
                const step = focusPath.steps[slotIdx];
                return (
                  <div
                    key={step?.id ?? `empty-${slotIdx}`}
                    className={`flex min-w-0 flex-1 ${
                      slotIdx === 1 ? 'mt-2' : slotIdx === 2 ? 'mt-0.5' : 'mt-1'
                    }`}
                  >
                    <SteppingStoneNode
                      index={slotIdx}
                      label={step?.text}
                      done={step?.done}
                      empty={!step}
                      rewardText={
                        slotIdx === 2 && step?.done && gardenProgress < 0.18
                          ? 'Torii lit · lotus awaits water'
                          : REWARD_CAPTIONS[slotIdx]
                      }
                      onClick={step ? () => handleToggleStone(step.id, step.done) : focusAddInput}
                      onRemove={step ? () => onRemoveStep(step.id) : undefined}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quiet inline input to place the next optional stepping stone */}
          {canAddStep && (
            <form onSubmit={handleAdd} className="mt-2.5 flex items-center gap-1.5">
              <label htmlFor="focus-path-new-step" className="sr-only">
                Add optional milestone stepping stone
              </label>
              <input
                ref={stepInputRef}
                id="focus-path-new-step"
                type="text"
                maxLength={48}
                value={stepInput}
                onChange={(e) => setStepInput(e.target.value)}
                placeholder={`Name stepping stone ${totalSteps + 1} (optional)`}
                className="h-10 min-w-0 flex-1 rounded-lg border border-[#C9C4B6] bg-[#FAF9F3] px-2.5 text-[16px] text-[var(--surface-ink)] placeholder:text-[12.5px] placeholder:text-[#5C6B5E] focus:border-[#3F6142] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] sm:h-9 sm:rounded-xl sm:px-3 sm:text-[12px] sm:placeholder:text-[12px]"
              />
              <button
                type="submit"
                disabled={!stepInput.trim()}
                aria-label="Place stepping stone"
                data-testid="focus-step-add-btn"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#466849] text-[#FAF9F3] transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] disabled:opacity-45 sm:h-9 sm:w-9 sm:rounded-xl"
              >
                <Plus className="h-4 w-4" strokeWidth={2.2} />
              </button>
            </form>
          )}

          {hasContent && (
            <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
              <span
                className="min-w-0 text-[10.5px] leading-snug text-[#4B5A4D]"
                aria-live="polite"
                data-testid="focus-path-status"
              >
                {confirmation ??
                  (completedCount === 0
                    ? 'Tap a stone to light the garden.'
                    : completedCount === MAX_FOCUS_STEPS
                      ? 'The full garden path glows.'
                      : `${completedCount} of ${MAX_FOCUS_STEPS} stones illuminated.`)}
              </span>
              <button
                type="button"
                onClick={handleClearPath}
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#4B5A4D] transition-colors duration-150 ease-out hover:bg-[#EAE6DA] hover:text-[#7C3B30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3F6142] sm:min-h-[32px] sm:px-2 sm:text-[10.5px]"
              >
                <Trash2 className="h-3 w-3" strokeWidth={1.8} />
                <span>Clear path</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ControlDock({
  mode,
  status,
  durationMinutes,
  durationMs,
  elapsedMs,
  gardenProgress,
  customOpen,
  controlsHidden,
  focusPath,
  focusPathExpanded,
  onSelectDuration,
  onSetCustomOpen,
  onSetFocusPathExpanded,
  onSetFocusTask,
  onAddFocusStep,
  onToggleFocusStep,
  onRemoveFocusStep,
  onClearFocusPath,
  onStart,
  onPause,
  onResume,
  onReset,
  onToggleControlsHidden,
  idleFaded = false,
  onRevealControls,
}: ControlDockProps) {
  const [customInput, setCustomInput] = useState(String(durationMinutes));
  const [customError, setCustomError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState({ offsetBottom: 0, maxHeight: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  // Track mobile virtual keyboard via visualViewport so inputs and Start Focus never hide behind it
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const occluded = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (occluded > 100) {
        const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 56;
        setKeyboardInset({
          offsetBottom: Math.round(occluded + 8),
          maxHeight: Math.max(160, Math.round(vv.height - headerBottom - 20)),
        });
      } else {
        setKeyboardInset((prev) =>
          prev.offsetBottom === 0 && prev.maxHeight === 0 ? prev : { offsetBottom: 0, maxHeight: 0 },
        );
      }
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    if (customOpen) {
      setCustomInput(String(durationMinutes));
      setCustomError(null);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [customOpen, durationMinutes]);

  useEffect(() => {
    if (status !== 'running' && status !== 'paused') {
      setConfirmResetOpen(false);
    }
  }, [status]);

  useEffect(() => {
    if (!customOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onSetCustomOpen(false);
        window.requestAnimationFrame(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="custom-duration-btn"]')?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customOpen, onSetCustomOpen]);

  useEffect(() => {
    if (!confirmResetOpen) return;
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>('[data-testid="reset-cancel-btn"]')?.focus({ preventScroll: true });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setConfirmResetOpen(false);
        window.requestAnimationFrame(() => {
          document.querySelector<HTMLButtonElement>('[data-testid="reset-session-btn"]')?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmResetOpen]);

  const remainingMs = computeRemainingMs(elapsedMs, durationMs);
  const progressRatio = durationMs > 0 ? Math.min(1, Math.max(0, elapsedMs / durationMs)) : 0;
  const ringRadius = 19;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - progressRatio);
  const countdown = formatCountdown(remainingMs);
  const isPreset = (PRESET_DURATIONS_MIN as readonly number[]).includes(durationMinutes);
  const stageText = mode === 'break' ? 'Rest in the sanctuary' : getStageName(gardenProgress);

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = validateCustomMinutes(customInput);
    if (!res.valid) {
      setCustomError(res.error);
      return;
    }
    setCustomError(null);
    onSelectDuration(res.minutes);
  };

  const keyboardStyle =
    keyboardInset.offsetBottom > 0
      ? ({ paddingBottom: `${keyboardInset.offsetBottom}px` } as const)
      : undefined;
  const keyboardCardStyle =
    keyboardInset.maxHeight > 0
      ? ({ maxHeight: `${keyboardInset.maxHeight}px` } as const)
      : undefined;

  // IDLE LANDING STATE
  if (status === 'idle') {
    const idleExpanded = customOpen || focusPathExpanded;
    return (
      <div
        style={keyboardStyle}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] sm:px-3 sm:pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] lg:items-start lg:px-6 lg:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:right-0 [@media(max-height:520px)]:w-[286px] [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2"
      >
        <div
          data-control-dock="true"
          style={keyboardCardStyle}
          className={`pointer-events-auto botanical-surface w-full max-w-[min(344px,calc(100vw-1.25rem))] ${
            idleExpanded ? 'max-h-[min(64dvh,calc(100dvh-5rem))]' : 'max-h-[46dvh]'
          } overflow-y-auto overflow-x-hidden rounded-[20px] p-3 pb-2.5 sm:max-w-[400px] sm:max-h-[56dvh] sm:rounded-[22px] sm:p-4 lg:max-h-[calc(100dvh-6rem)] lg:rounded-[24px] lg:p-5 [@media(max-height:520px)]:max-h-[calc(100dvh-2.2rem)] [@media(max-height:520px)]:max-w-none [@media(max-height:520px)]:rounded-[20px] [@media(max-height:520px)]:p-3`}
        >
          <div className="flex flex-col items-center text-center">
            <p className="text-[10.5px] font-medium text-[#425245] sm:text-[11.5px] [@media(max-height:520px)]:hidden">
              Choose a focus duration to awaken the sanctuary.
            </p>
            <div
              className="font-display tabular-nums mt-0.5 min-w-[4.6ch] text-center text-[1.82rem] sm:text-[clamp(1.95rem,5vw,2.85rem)] font-normal leading-none tracking-[-0.03em] text-[var(--surface-ink)] [@media(max-height:520px)]:text-[2rem]"
              aria-live="off"
              data-testid="timer-display"
            >
              {countdown}
            </div>
          </div>

          {/* Duration selector segmented row — keeps Custom available on every viewport */}
          <div
            className="mt-2 flex flex-nowrap items-center justify-between gap-0.5 rounded-xl bg-[#EAE6DA] p-0.5 sm:mt-2.5 sm:gap-1 sm:p-1"
            role="group"
            aria-label="Focus duration"
          >
            {PRESET_DURATIONS_MIN.map((min) => {
              const active = !customOpen && durationMinutes === min;
              return (
                <button
                  key={min}
                  type="button"
                  onClick={() => onSelectDuration(min)}
                  aria-pressed={active}
                  aria-label={`${min} min`}
                  className={`min-h-[40px] flex-1 rounded-lg px-0.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] whitespace-nowrap shrink-0 sm:min-h-[44px] sm:px-2 sm:text-[12px] [@media(max-height:520px)]:min-h-[38px] [@media(max-height:520px)]:px-1 [@media(max-height:520px)]:text-[10.5px] ${
                    active
                      ? 'bg-[#FAF9F3] text-[var(--surface-ink)] shadow-xs'
                      : 'text-[var(--surface-ink-muted)] hover:bg-[#FAF9F3]/50 hover:text-[var(--surface-ink)]'
                  }`}
                >
                  <span className="lg:hidden">{min}m</span>
                  <span className="hidden lg:inline">{min} min</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onSetCustomOpen(!customOpen)}
              aria-expanded={customOpen}
              aria-pressed={customOpen || !isPreset}
              data-testid="custom-duration-btn"
              className={`min-h-[40px] flex-1 rounded-lg px-0.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.96] whitespace-nowrap shrink-0 sm:min-h-[44px] sm:px-2 sm:text-[12px] [@media(max-height:520px)]:min-h-[38px] [@media(max-height:520px)]:px-1.5 [@media(max-height:520px)]:text-[10.5px] ${
                customOpen || !isPreset
                  ? 'bg-[#FAF9F3] text-[var(--surface-ink)] shadow-xs'
                  : 'text-[var(--surface-ink-muted)] hover:bg-[#FAF9F3]/50 hover:text-[var(--surface-ink)]'
              }`}
            >
              {!isPreset && !customOpen ? `${durationMinutes}m` : 'Custom'}
            </button>
          </div>

          {customOpen && (
            <form onSubmit={handleCustomSubmit} className="panel-reveal mt-1.5 flex flex-col gap-1 sm:mt-2 sm:gap-1.5" noValidate>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <label htmlFor="custom-minutes" className="sr-only">
                  Custom focus minutes (1 to 180)
                </label>
                <input
                  id="custom-minutes"
                  ref={inputRef}
                  type="number"
                  min={1}
                  max={180}
                  step={1}
                  inputMode="numeric"
                  value={customInput}
                  aria-invalid={Boolean(customError)}
                  aria-describedby={customError ? 'custom-minutes-error' : undefined}
                  onChange={(e) => {
                    setCustomInput(e.target.value);
                    if (customError) setCustomError(null);
                  }}
                  placeholder="Minutes (1–180)"
                  className={`min-h-[42px] min-w-0 flex-1 rounded-lg border bg-[#FAF9F3] px-2.5 text-[16px] text-[var(--surface-ink)] tabular-nums placeholder:text-[13px] placeholder:text-[#5C6B5E] focus:outline-none sm:min-h-[44px] sm:rounded-xl sm:px-3 sm:text-sm sm:placeholder:text-sm ${
                    customError
                      ? 'border-[#8C4A3E] focus:border-[#7C3B30]'
                      : 'border-[#C9C4B6] focus:border-[#3F6142]'
                  }`}
                />
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-[#D5E6D6] px-3.5 text-[13px] font-medium text-[#223025] transition-[background-color,transform] duration-150 ease-out hover:bg-[#C6DCC8] active:scale-[0.97] whitespace-nowrap shrink-0 sm:min-h-[44px] sm:rounded-xl sm:px-4 sm:text-sm"
                >
                  Set
                </button>
              </div>
              {customError && (
                <p id="custom-minutes-error" role="alert" className="pl-1 text-[11px] font-medium text-[#7C3B30] sm:text-xs">
                  {customError}
                </p>
              )}
            </form>
          )}

          <FocusPathGarden
            compact
            gardenProgress={gardenProgress}
            focusPath={focusPath}
            expanded={focusPathExpanded}
            onToggleExpanded={() => onSetFocusPathExpanded(!focusPathExpanded)}
            onSetTask={onSetFocusTask}
            onAddStep={onAddFocusStep}
            onToggleStep={onToggleFocusStep}
            onRemoveStep={onRemoveFocusStep}
            onClear={onClearFocusPath}
          />

          <div className="sticky -bottom-2.5 -mx-3 mt-2 bg-gradient-to-t from-[var(--surface-bg)] via-[var(--surface-bg)] to-transparent px-3 pb-2.5 pt-3 sm:static sm:mx-0 sm:mt-3 sm:bg-none sm:p-0">
            <button
              type="button"
              onClick={onStart}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-4 text-[13.5px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.985] active:bg-[#314B33] sm:min-h-[46px] sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-[14px] [@media(max-height:520px)]:min-h-[42px] [@media(max-height:520px)]:text-[13px]"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Start Focus</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE SESSION STATE (running / paused / break)
  if (status === 'completed') return null;

  const isFadedNow = idleFaded && status === 'running' && !confirmResetOpen && !focusPathExpanded;

  return (
    <div
      data-idle-faded={isFadedNow ? 'true' : 'false'}
      onClickCapture={(e) => {
        // First tap while auto-faded wakes the controls without firing an accidental click!
        if (isFadedNow && onRevealControls) {
          e.preventDefault();
          e.stopPropagation();
          onRevealControls();
        }
      }}
      style={keyboardStyle}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] sm:px-3 sm:pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] lg:items-start lg:px-6 lg:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:right-0 [@media(max-height:520px)]:w-[272px] [@media(max-height:520px)]:items-end [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 transition-opacity duration-300 ease-out ${
        isFadedNow ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      <button
        type="button"
        data-control-dock="true"
        onClick={onToggleControlsHidden}
        aria-expanded={!controlsHidden}
        aria-label={controlsHidden ? 'Show timer controls' : 'Hide timer controls'}
        className="pointer-events-auto botanical-surface-subtle mb-1.5 inline-flex min-h-[38px] items-center gap-1 rounded-full px-3.5 text-[11px] font-medium text-[var(--surface-ink-muted)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#FAF9F3]/95 hover:text-[var(--surface-ink)] active:scale-[0.96] sm:mb-2 sm:min-h-[44px] sm:gap-1.5 sm:px-4 sm:text-[11.5px] [@media(max-height:520px)]:min-h-[38px]"
      >
        {controlsHidden ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Show</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide</span>
          </>
        )}
      </button>

      {!controlsHidden && (
        <div
          data-control-dock="true"
          style={keyboardCardStyle}
          className={`panel-reveal pointer-events-auto botanical-surface relative w-full max-w-[min(360px,calc(100vw-1.25rem))] ${
            focusPathExpanded ? 'max-h-[min(58dvh,calc(100dvh-5.5rem))]' : 'max-h-[42dvh]'
          } overflow-y-auto overflow-x-hidden rounded-[20px] px-3.5 py-2.5 sm:max-w-[356px] sm:rounded-[22px] sm:px-4 sm:py-3 lg:max-h-[calc(100dvh-6.2rem)] [@media(max-height:520px)]:max-h-[calc(100dvh-2.2rem)] [@media(max-height:520px)]:max-w-none [@media(max-height:520px)]:p-3`}
        >
          <div className="flex items-center justify-between gap-2 sm:gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <svg
                viewBox="0 0 46 46"
                className="h-10 w-10 shrink-0 -rotate-90 sm:h-11 sm:w-11"
                aria-hidden="true"
                data-testid="timer-progress-ring"
              >
                <circle
                  cx="23"
                  cy="23"
                  r={ringRadius}
                  fill="none"
                  stroke={mode === 'break' ? 'rgba(58, 76, 108, 0.2)' : 'rgba(44, 58, 46, 0.16)'}
                  strokeWidth="2.8"
                />
                <circle
                  cx="23"
                  cy="23"
                  r={ringRadius}
                  fill="none"
                  stroke={mode === 'break' ? '#4C6B8A' : '#466849'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-500 ease-out"
                />
              </svg>
              <div className="min-w-0">
                <div
                  className="font-display tabular-nums min-w-[4.6ch] text-[1.42rem] font-normal leading-none tracking-[-0.03em] text-[var(--surface-ink)] sm:text-[1.65rem] [@media(max-height:520px)]:text-[1.45rem]"
                  data-testid="timer-display"
                  aria-label={`${countdown} remaining`}
                >
                  {countdown}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={onPause}
                  aria-label="Pause session"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#466849] px-3 text-[12px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.97] whitespace-nowrap shrink-0 sm:h-11 sm:px-3.5 sm:text-xs"
                >
                  <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="[@media(max-height:520px)]:hidden">Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResume}
                  aria-label="Resume session"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#466849] px-3 text-[12px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#3A593D] active:scale-[0.97] whitespace-nowrap shrink-0 sm:h-11 sm:px-3.5 sm:text-xs"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="[@media(max-height:520px)]:hidden">Resume</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (status === 'running') {
                    setConfirmResetOpen(true);
                  } else {
                    onReset();
                  }
                }}
                aria-label="Reset session"
                title="Reset"
                data-testid="reset-session-btn"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/[0.16] bg-[#FAF9F3]/90 text-[var(--surface-ink-muted)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#FAF9F3] hover:text-[var(--surface-ink)] active:scale-[0.95] shrink-0 sm:h-11 sm:w-11"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          <p
            className="mt-1.5 min-h-[1.35em] text-[11.5px] font-medium leading-[1.35] text-[var(--surface-ink-muted)] sm:text-[12px] [text-wrap:pretty]"
            data-testid="stage-label"
          >
            {status === 'paused' ? `Paused · ${stageText}` : stageText}
          </p>

          {confirmResetOpen && (
            <div
              role="alertdialog"
              aria-label="Confirm session reset"
              data-testid="reset-confirm-dialog"
              className="panel-reveal mt-2 flex items-center justify-between gap-2 rounded-xl border border-[#8C4A3E]/30 bg-[#FBF6F3]/95 px-2.5 py-2 sm:mt-2.5 sm:px-3"
            >
              <p className="text-[11px] font-medium text-[#5E3028] sm:text-[11.5px]">Reset this session?</p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetOpen(false);
                    window.requestAnimationFrame(() => {
                      document.querySelector<HTMLButtonElement>('[data-testid="reset-session-btn"]')?.focus();
                    });
                  }}
                  data-testid="reset-cancel-btn"
                  className="min-h-[40px] rounded-lg px-3 text-[12px] font-medium text-[#3C4B3E] transition-[background-color,transform] duration-150 ease-out hover:bg-black/[0.06] active:scale-[0.97] sm:min-h-[44px]"
                >
                  Keep
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetOpen(false);
                    onReset();
                  }}
                  data-testid="reset-confirm-btn"
                  className="min-h-[40px] rounded-lg bg-[#7C3B30] px-3 text-[12px] font-medium text-[#FAF9F3] transition-[background-color,transform] duration-150 ease-out hover:bg-[#693127] active:scale-[0.97] sm:min-h-[44px]"
                >
                  Reset
                </button>
              </div>
            </div>
          )}

          {/* Focus Path stepping-stone garden trail directly inside the active timer */}
          {mode === 'focus' && (
            <FocusPathGarden
              compact
              gardenProgress={gardenProgress}
              focusPath={focusPath}
              expanded={focusPathExpanded}
              onToggleExpanded={() => onSetFocusPathExpanded(!focusPathExpanded)}
              onSetTask={onSetFocusTask}
              onAddStep={onAddFocusStep}
              onToggleStep={onToggleFocusStep}
              onRemoveStep={onRemoveFocusStep}
              onClear={onClearFocusPath}
            />
          )}
        </div>
      )}
    </div>
  );
}
