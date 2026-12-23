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
          className={`relative flex h-[44px] w-[54px] items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 ${
            done ? 'stone-awakened' : ''
          }`}
        >
          <svg viewBox="0 0 50 40" className="h-[38px] w-[48px] overflow-visible" aria-hidden="true">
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
      className={`${compact ? 'mt-2 pt-2' : 'mt-3 pt-2.5'} border-t border-[#E4E0D4]`}
      data-testid="focus-path-inline"
    >
      {/* Quiet compact header displaying 3 miniature stepping stones on a winding path */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        aria-controls="inline-focus-path-body"
        data-testid="focus-path-toggle"
        className="flex min-h-[38px] w-full items-center justify-between gap-2.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[#EFECE2]/65"
      >
        <span className="min-w-0 truncate text-[12px] font-medium text-[#364739]">
          {!expanded && focusPath.task.trim().length > 0 ? focusPath.task.trim() : 'Focus Path'}
        </span>

        <span className="flex shrink-0 items-center gap-2">
          {/* Miniature curved moss trail preview with 3 organic stones */}
          <svg viewBox="0 0 68 20" className="h-[18px] w-[62px]" aria-hidden="true">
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
            className="h-9 w-full border-b border-[#CFCAC0] bg-transparent px-1 text-[12.5px] font-medium text-[#2C3A2E] placeholder:text-[#7E8C80] focus:border-[#4F7051] focus:outline-none"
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
                      rewardText={REWARD_CAPTIONS[slotIdx]}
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
                className="h-9 min-w-0 flex-1 rounded-xl border border-[#D8D4C7] bg-[#FAF9F3] px-3 text-[12px] text-[#2C3A2E] placeholder:text-[#7E8C80] focus:border-[#4F7051] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!stepInput.trim()}
                aria-label="Place stepping stone"
                data-testid="focus-step-add-btn"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4F7051] text-[#FAF9F3] transition-colors hover:bg-[#425F44] disabled:opacity-40"
              >
                <Plus className="h-4 w-4" strokeWidth={2.2} />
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
}: ControlDockProps) {
  const [customInput, setCustomInput] = useState(String(durationMinutes));
  const [customError, setCustomError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (customOpen) {
      setCustomInput(String(durationMinutes));
      setCustomError(null);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [customOpen, durationMinutes]);

  const remainingMs = computeRemainingMs(elapsedMs, durationMs);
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
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:px-5 sm:pb-[max(2.15rem,calc(env(safe-area-inset-bottom)+1.65rem))] [@media(max-height:520px)]:pb-[max(1.45rem,calc(env(safe-area-inset-bottom)+1.2rem))]">
        <div className="pointer-events-auto botanical-surface w-full max-w-[448px] max-h-[calc(100dvh-5.8rem)] overflow-y-auto overflow-x-hidden rounded-[24px] p-3.5 sm:p-5 [@media(max-height:520px)]:max-w-[740px] [@media(max-height:520px)]:rounded-[20px] [@media(max-height:520px)]:px-4 [@media(max-height:520px)]:py-2.5">
          {/* Standard desktop, tablet & portrait layout */}
          <div className="[@media(max-height:520px)]:hidden">
            <div className="flex flex-col items-center text-center">
              <p className="text-[11.5px] font-medium text-[#5A6B5C] sm:text-[12px]">
                Choose a focus duration to awaken the sanctuary.
              </p>
              <div
                className="font-display tabular-nums mt-0.5 text-[clamp(2.1rem,5.5vw,3.15rem)] font-normal leading-none tracking-[-0.03em] text-[#2C3A2E]"
                aria-live="off"
                data-testid="timer-display"
              >
                {countdown}
              </div>
            </div>

            {/* Duration selector segmented row — adapts cleanly on 320px phones */}
            <div
              className="mt-3 flex flex-nowrap items-center justify-between gap-0.5 rounded-xl bg-[#EFECE2] p-1 sm:gap-1"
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
                    className={`min-h-[38px] flex-1 rounded-lg px-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 sm:px-2.5 sm:text-[12.5px] ${
                      active
                        ? 'bg-[#FAF9F3] text-[#2C3A2E] shadow-xs'
                        : 'text-[#546556] hover:text-[#2C3A2E]'
                    }`}
                  >
                    <span className="sm:hidden">{min}m</span>
                    <span className="hidden sm:inline">{min} min</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onSetCustomOpen(!customOpen)}
                aria-expanded={customOpen}
                aria-pressed={customOpen || !isPreset}
                className={`min-h-[38px] flex-1 rounded-lg px-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 sm:px-2.5 sm:text-[12.5px] ${
                  customOpen || !isPreset
                    ? 'bg-[#FAF9F3] text-[#2C3A2E] shadow-xs'
                    : 'text-[#546556] hover:text-[#2C3A2E]'
                }`}
              >
                {!isPreset && !customOpen ? `${durationMinutes}m` : 'Custom'}
              </button>
            </div>

            {customOpen && (
              <form onSubmit={handleCustomSubmit} className="mt-2.5 flex flex-col gap-1.5" noValidate>
                <div className="flex items-center gap-2">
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
                    className="h-10 min-w-0 flex-1 rounded-xl border border-[#D4D0C2] bg-[#FAF9F3] px-3 text-sm text-[#2C3A2E] tabular-nums placeholder:text-[#7E8C80] focus:border-[#5E8160] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-[#DCEBDD] px-4 text-sm font-medium text-[#2C3A2E] transition-colors hover:bg-[#CDE0CE] whitespace-nowrap shrink-0"
                  >
                    Set
                  </button>
                </div>
                {customError && (
                  <p role="alert" className="pl-1 text-xs text-[#8C4A3E]">
                    {customError}
                  </p>
                )}
              </form>
            )}

            <FocusPathGarden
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
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#4F7051] px-6 text-[14.5px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] active:bg-[#3A533C]"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>Start Focus</span>
            </button>
          </div>

          {/* Slim horizontal layout for short mobile landscape viewports */}
          <div className="hidden [@media(max-height:520px)]:flex [@media(max-height:520px)]:flex-col">
            <div className="flex items-center gap-2">
              <div className="font-display tabular-nums text-[1.6rem] font-normal leading-none tracking-[-0.03em] text-[#2C3A2E] shrink-0 sm:text-[1.7rem]">
                {countdown}
              </div>

              <div className="flex min-w-0 flex-1 flex-nowrap items-center justify-center gap-0.5 rounded-xl bg-[#EFECE2] p-1 sm:gap-1">
                {PRESET_DURATIONS_MIN.map((min) => {
                  const active = durationMinutes === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => onSelectDuration(min)}
                      aria-pressed={active}
                      className={`min-h-[34px] flex-1 rounded-lg px-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'bg-[#FAF9F3] text-[#2C3A2E] shadow-xs' : 'text-[#546556]'
                      }`}
                    >
                      {min}m
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onStart}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#4F7051] px-3.5 text-[12.5px] font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] whitespace-nowrap shrink-0 sm:px-4"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Start Focus</span>
              </button>
            </div>

            <FocusPathGarden
              compact
              focusPath={focusPath}
              expanded={focusPathExpanded}
              onToggleExpanded={() => onSetFocusPathExpanded(!focusPathExpanded)}
              onSetTask={onSetFocusTask}
              onAddStep={onAddFocusStep}
              onToggleStep={onToggleFocusStep}
              onRemoveStep={onRemoveFocusStep}
              onClear={onClearFocusPath}
            />
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE SESSION STATE (running / paused / break)
  if (status === 'completed') return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center px-3 pb-[max(1.85rem,calc(env(safe-area-inset-bottom)+1.5rem))] sm:px-5 sm:pb-[max(2.1rem,calc(env(safe-area-inset-bottom)+1.6rem))] [@media(max-height:520px)]:pb-[max(1.4rem,calc(env(safe-area-inset-bottom)+1.15rem))]">
      <button
        type="button"
        onClick={onToggleControlsHidden}
        aria-expanded={!controlsHidden}
        className="pointer-events-auto botanical-surface-subtle mb-2 inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-[#4A5A4C] transition-colors hover:bg-[#FAF9F3] hover:text-[#2C3A2E]"
      >
        {controlsHidden ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Show Controls</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hide Controls</span>
          </>
        )}
      </button>

      {!controlsHidden && (
        <div className="pointer-events-auto botanical-surface relative w-full max-w-[448px] max-h-[calc(100dvh-6.2rem)] overflow-y-auto overflow-x-hidden rounded-[22px] px-4 py-3 sm:px-5 [@media(max-height:520px)]:max-w-[540px] [@media(max-height:520px)]:py-2.5">
          <div className="flex items-center justify-between gap-2.5 sm:gap-4">
            <div className="min-w-0">
              <div
                className="font-display tabular-nums text-[1.8rem] font-normal leading-none tracking-[-0.03em] text-[#2C3A2E] sm:text-[1.95rem] [@media(max-height:520px)]:text-[1.5rem]"
                data-testid="timer-display"
                aria-label={`${countdown} remaining`}
              >
                {countdown}
              </div>
              <p className="mt-1 truncate text-[11px] font-medium text-[#5A6B5C] sm:text-xs" data-testid="stage-label">
                {status === 'paused' ? `Paused · ${stageText}` : stageText}
              </p>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {status === 'running' ? (
                <button
                  type="button"
                  onClick={onPause}
                  className="inline-flex h-10.5 items-center gap-1.5 rounded-xl bg-[#4F7051] px-3.5 text-sm font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 [@media(max-height:520px)]:h-9.5"
                >
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onResume}
                  className="inline-flex h-10.5 items-center gap-1.5 rounded-xl bg-[#4F7051] px-3.5 text-sm font-medium text-[#FAF9F3] transition-colors hover:bg-[#425F44] whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 [@media(max-height:520px)]:h-9.5"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </button>
              )}

              <button
                type="button"
                onClick={onReset}
                aria-label="Reset session"
                title="Reset"
                className="inline-flex h-10.5 w-10.5 items-center justify-center rounded-xl border border-[#DAD6C8] bg-[#FAF9F3] text-[#4A5A4C] transition-colors hover:bg-[#EFECE2] hover:text-[#2C3A2E] shrink-0 [@media(max-height:520px)]:h-9.5 [@media(max-height:520px)]:w-9.5"
              >
                <RotateCcw className="h-[17px] w-[17px]" strokeWidth={1.85} />
              </button>
            </div>
          </div>

          {/* Focus Path stepping-stone garden trail directly inside the active timer */}
          {mode === 'focus' && (
            <FocusPathGarden
              compact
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
