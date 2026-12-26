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
  'Path lit',
  'Lanterns glow',
  'Lotus blooms',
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
          className={`relative flex h-[36px] w-[44px] sm:h-[44px] sm:w-[54px] items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 ${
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
                  ? '#B7BDAF'
                  : done
                    ? '#C8993B'
                    : '#9BA495'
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
              <circle cx="25" cy="20.5" r="3.2" fill="#D99B29" />
            ) : empty ? (
              <path d="M25 16V24M21 20H29" stroke="#7A867A" strokeWidth="1.4" strokeLinecap="round" />
            ) : (
              <circle cx="25" cy="20.5" r="2.2" fill="#8C978B" opacity="0.55" />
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
            aria-label={`Remove "${label}"`}
            className="absolute -right-1.5 -top-0.5 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border border-[#D8D3C6] bg-[#FAF9F3] text-[#7A877B] opacity-75 shadow-xs transition-opacity hover:opacity-100 hover:text-[#8C4A3E]"
          >
            <X className="h-2.5 w-2.5" strokeWidth={2.4} />
          </button>
        )}
      </div>

      {/* Concise label & garden reward note beneath each stepping stone */}
      <div className="w-full px-0.5 text-center">
        {empty ? (
          <p className="text-[10.5px] text-[#7C887D]">Stone {index + 1}</p>
        ) : (
          <>
            <p
              className={`truncate text-[11px] leading-tight ${
                done ? 'font-medium text-[#7A5E1E]' : 'font-medium text-[#2C3A2E]'
              }`}
              title={label}
            >
              {label}
            </p>
            <p
              className={`text-[9.5px] leading-tight ${
                done ? 'font-medium text-[#9A742B]' : 'text-[#788479]'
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
  const stepInputRef = useRef<HTMLInputElement>(null);
  const completedCount = countCompletedSteps(focusPath);
  const totalSteps = focusPath.steps.length;
  const canAddStep = totalSteps < MAX_FOCUS_STEPS;
  const hasContent = focusPath.task.trim().length > 0 || totalSteps > 0;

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

  return (
    <div
      className={`${compact ? 'mt-1.5 pt-1.5 sm:mt-2 sm:pt-2' : 'mt-2.5 pt-2 sm:mt-3 sm:pt-2.5'} border-t border-[#E4E0D4]`}
      data-testid="focus-path-inline"
    >
      {/* Quiet compact header displaying 3 miniature stepping stones on a winding path */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="inline-focus-path-body"
        data-testid="focus-path-toggle"
        className="flex min-h-[32px] w-full items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 text-left transition-colors hover:bg-black/[0.04] sm:min-h-[44px] sm:gap-2.5 sm:rounded-xl sm:px-2 sm:py-1"
      >
        <span className="min-w-0 truncate text-[10.5px] font-medium text-[#364739] sm:text-[12px]">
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
            <ChevronUp className="h-3.5 w-3.5 text-[#5A6B5C]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-[#5A6B5C]" aria-hidden="true" />
          )}
        </span>
      </button>

      {/* Expanded Japanese stepping-stone pathway view */}
      {expanded && (
        <div
          id="inline-focus-path-body"
          className="mt-2 max-h-[min(320px,46vh)] overflow-y-auto px-0.5 [@media(max-height:520px)]:max-h-[38vh]"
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
            className="h-8 w-full border-b border-[#CFCAC0] bg-transparent px-1 text-[11.5px] font-medium text-[#2C3A2E] placeholder:text-[#7E8C80] focus:border-[#4F7051] focus:outline-none sm:h-9 sm:text-[12.5px]"
          />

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
                          ? 'Lotus awaits water'
                          : REWARD_CAPTIONS[slotIdx]
                      }
                      onClick={step ? () => onToggleStep(step.id) : focusAddInput}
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
                className="h-8 min-w-0 flex-1 rounded-lg border border-[#D8D4C7] bg-[#FAF9F3] px-2.5 text-[11px] text-[#2C3A2E] placeholder:text-[#7E8C80] focus:border-[#4F7051] focus:outline-none sm:h-9 sm:rounded-xl sm:px-3 sm:text-[12px]"
              />
              <button
                type="submit"
                disabled={!stepInput.trim()}
                aria-label="Place stepping stone"
                data-testid="focus-step-add-btn"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#4F7051] text-[#FAF9F3] transition-colors hover:bg-[#425F44] disabled:opacity-40 sm:h-9 sm:w-9 sm:rounded-xl"
              >
                <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.2} />
              </button>
            </form>
          )}

          {hasContent && (
            <div className="mt-2 flex items-center justify-between px-0.5">
              <span className="text-[10.5px] text-[#6B7A6D]">
                {completedCount === 0
                  ? 'Tap a stone to light the garden.'
                  : completedCount === MAX_FOCUS_STEPS
                    ? 'The full garden path glows.'
                    : `${completedCount} of ${MAX_FOCUS_STEPS} stones illuminated.`}
              </span>
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-medium text-[#6B7A6D] transition-colors hover:bg-[#EFECE2] hover:text-[#8C4A3E]"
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
  const inputRef = useRef<HTMLInputElement>(null);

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

  // IDLE LANDING STATE
  if (status === 'idle') {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-2.5 pb-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] sm:px-3 sm:pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] lg:items-start lg:px-6 lg:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:right-0 [@media(max-height:520px)]:w-[286px] [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2">
        <div data-control-dock="true" className="pointer-events-auto botanical-surface w-full max-w-[308px] max-h-[42dvh] overflow-y-auto overflow-x-hidden rounded-[18px] p-2.5 sm:max-w-[400px] sm:max-h-[42dvh] sm:rounded-[22px] sm:p-4 lg:max-h-[calc(100dvh-6rem)] lg:rounded-[24px] lg:p-5 [@media(max-height:520px)]:max-h-[calc(100dvh-2.2rem)] [@media(max-height:520px)]:max-w-none [@media(max-height:520px)]:rounded-[20px] [@media(max-height:520px)]:p-3">
          <div className="flex flex-col items-center text-center">
            <p className="text-[9.5px] font-medium text-[#5A6B5C] sm:text-[11.5px] [@media(max-height:520px)]:hidden">
              Choose a focus duration to awaken the sanctuary.
            </p>
            <div
              className="font-display tabular-nums mt-0.5 text-[1.72rem] sm:text-[clamp(1.95rem,5vw,2.85rem)] font-normal leading-none tracking-[-0.03em] text-[#2C3A2E] [@media(max-height:520px)]:text-[2rem]"
              aria-live="off"
              data-testid="timer-display"
            >
              {countdown}
            </div>
          </div>

          {/* Duration selector segmented row — keeps Custom available on every viewport */}
          <div
            className="mt-1.5 flex flex-nowrap items-center justify-between gap-0.5 rounded-lg bg-[#EFECE2] p-0.5 sm:mt-2.5 sm:gap-1 sm:rounded-xl sm:p-1"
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
                  className={`min-h-[32px] flex-1 rounded-md px-0.5 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[44px] sm:rounded-lg sm:px-2 sm:text-[12px] [@media(max-height:520px)]:min-h-[36px] [@media(max-height:520px)]:px-1 [@media(max-height:520px)]:text-[10.5px] ${
                    active
                      ? 'bg-[#FAF9F3] text-[#253328] shadow-xs'
                      : 'text-[var(--surface-ink-muted)] hover:text-[var(--surface-ink)]'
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
              className={`min-h-[32px] flex-1 rounded-md px-0.5 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[44px] sm:rounded-lg sm:px-2 sm:text-[12px] [@media(max-height:520px)]:min-h-[36px] [@media(max-height:520px)]:px-1.5 [@media(max-height:520px)]:text-[10.5px] ${
                customOpen || !isPreset
                  ? 'bg-[#FAF9F3] text-[#253328] shadow-xs'
                  : 'text-[var(--surface-ink-muted)] hover:text-[var(--surface-ink)]'
              }`}
            >
              {!isPreset && !customOpen ? `${durationMinutes}m` : 'Custom'}
            </button>
          </div>

          {customOpen && (
            <form onSubmit={handleCustomSubmit} className="mt-1.5 flex flex-col gap-1 sm:mt-2 sm:gap-1.5" noValidate>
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
                  onChange={(e) => {
                    setCustomInput(e.target.value);
                    if (customError) setCustomError(null);
                  }}
                  placeholder="Minutes (1–180)"
                  className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-[#D4D0C2] bg-[#FAF9F3] px-2.5 text-xs text-[#2C3A2E] tabular-nums placeholder:text-[#7E8C80] focus:border-[#5E8160] focus:outline-none sm:min-h-[44px] sm:rounded-xl sm:px-3 sm:text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[34px] rounded-lg bg-[#DCEBDD] px-3 text-xs font-medium text-[#2C3A2E] transition-colors hover:bg-[#CDE0CE] whitespace-nowrap shrink-0 sm:min-h-[44px] sm:rounded-xl sm:px-4 sm:text-sm"
                >
                  Set
                </button>
              </div>
              {customError && (
                <p role="alert" className="pl-1 text-[11px] text-[#8C4A3E] sm:text-xs">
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

          <button
            type="button"
            onClick={onStart}
            className="mt-2 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#466849] px-4 text-[12.5px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#3A593D] active:bg-[#314B33] sm:mt-3 sm:min-h-[46px] sm:gap-2 sm:rounded-2xl sm:px-5 sm:text-[14px] [@media(max-height:520px)]:min-h-[40px] [@media(max-height:520px)]:text-[13px]"
          >
            <Play className="h-3.5 w-3.5 fill-current sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Start Focus</span>
          </button>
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
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-2.5 pb-[max(1.35rem,calc(env(safe-area-inset-bottom)+1.05rem))] sm:px-3 sm:pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] lg:items-start lg:px-6 lg:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.5rem))] [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:right-0 [@media(max-height:520px)]:w-[258px] [@media(max-height:520px)]:items-end [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 transition-opacity duration-500 ${
        isFadedNow ? 'opacity-30 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      <button
        type="button"
        data-control-dock="true"
        onClick={onToggleControlsHidden}
        aria-expanded={!controlsHidden}
        className="pointer-events-auto botanical-surface-subtle mb-1.5 inline-flex min-h-[30px] items-center gap-1 rounded-full px-3 text-[10px] font-medium text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)] sm:mb-2 sm:min-h-[44px] sm:gap-1.5 sm:px-4 sm:text-[11.5px] [@media(max-height:520px)]:min-h-[36px]"
      >
        {controlsHidden ? (
          <>
            <ChevronUp className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>Show</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>Hide</span>
          </>
        )}
      </button>

      {!controlsHidden && (
        <div className="pointer-events-auto botanical-surface relative w-full max-w-[292px] max-h-[38dvh] overflow-y-auto overflow-x-hidden rounded-[18px] px-3 py-2 sm:max-w-[348px] sm:rounded-[22px] sm:px-4 sm:py-3 lg:max-h-[calc(100dvh-6.2rem)] [@media(max-height:520px)]:max-h-[calc(100dvh-2.2rem)] [@media(max-height:520px)]:max-w-none [@media(max-height:520px)]:p-3">
          <div className="flex items-center justify-between gap-2 sm:gap-2.5">
            <div className="flex items-center gap-2 min-w-0 sm:gap-2.5">
              <svg
                viewBox="0 0 46 46"
                className="h-9 w-9 shrink-0 -rotate-90 sm:h-11 sm:w-11"
                aria-hidden="true"
                data-testid="timer-progress-ring"
              >
                <circle
                  cx="23"
                  cy="23"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(44, 58, 46, 0.14)"
                  strokeWidth="2.8"
                />
                <circle
                  cx="23"
                  cy="23"
                  r={ringRadius}
                  fill="none"
                  stroke={mode === 'break' ? '#5B7C99' : '#466849'}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-700 ease-linear"
                />
              </svg>
              <div className="min-w-0">
                <div
                  className="font-display tabular-nums text-[1.28rem] font-normal leading-none tracking-[-0.03em] text-[var(--surface-ink)] sm:text-[1.6rem] [@media(max-height:520px)]:text-[1.45rem]"
                  data-testid="timer-display"
                  aria-label={`${countdown} remaining`}
                >
                  {countdown}
                </div>
                <p className="mt-0.5 truncate text-[9.5px] font-medium text-[var(--surface-ink-muted)] sm:text-[10.5px]" data-testid="stage-label">
                  {status === 'paused' ? `Paused · ${stageText}` : stageText}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={onPause}
                  aria-label="Pause session"
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#466849] px-2.5 text-[11px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#3A593D] whitespace-nowrap shrink-0 sm:h-11 sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:text-xs"
                >
                  <Pause className="h-3 w-3 fill-current sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span className="[@media(max-height:520px)]:hidden">Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResume}
                  aria-label="Resume session"
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#466849] px-2.5 text-[11px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#3A593D] whitespace-nowrap shrink-0 sm:h-11 sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:text-xs"
                >
                  <Play className="h-3 w-3 fill-current sm:h-3.5 sm:w-3.5" aria-hidden="true" />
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
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/[0.12] bg-[#FAF9F3]/85 text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3] hover:text-[var(--surface-ink)] shrink-0 sm:h-11 sm:w-11 sm:rounded-xl"
              >
                <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          {confirmResetOpen && (
            <div
              role="alertdialog"
              aria-label="Confirm session reset"
              data-testid="reset-confirm-dialog"
              className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-[#8C4A3E]/25 bg-[#FBF6F3]/95 px-2.5 py-1.5 sm:mt-2.5 sm:rounded-xl sm:px-3 sm:py-2"
            >
              <p className="text-[10.5px] font-medium text-[#5E3028] sm:text-[11.5px]">Reset this session?</p>
              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  data-testid="reset-cancel-btn"
                  className="min-h-[30px] rounded-md px-2.5 text-[11px] font-medium text-[#4D5E50] transition-colors hover:bg-black/[0.06] sm:min-h-[44px] sm:rounded-lg sm:px-3 sm:text-[12px]"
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
                  className="min-h-[30px] rounded-md bg-[#8C4A3E] px-2.5 text-[11px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#763D32] sm:min-h-[44px] sm:rounded-lg sm:px-3 sm:text-[12px]"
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
