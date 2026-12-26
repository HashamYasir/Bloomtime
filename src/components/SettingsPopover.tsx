import { useEffect, useRef } from 'react';
import { Bell, BellOff, Camera, Sparkles, Volume2, VolumeX, Wind } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import type { ReminderFrequency } from '../utils/reminderLogic';
import { BREAK_DURATION_OPTIONS } from '../utils/timerMath';

interface SettingsPopoverProps {
  open: boolean;
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  postcardBusy?: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onToggleReminders: () => void;
  onSelectReminderFrequency: (freq: ReminderFrequency) => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onSelectBreakDuration: (minutes: 5 | 10 | 15) => void;
  onToggleNotifications: () => void;
  onExportPostcard: () => void;
  onClose: () => void;
}

const REMINDER_FREQUENCY_OPTIONS: { id: ReminderFrequency; label: string }[] = [
  { id: 'rare', label: 'Rare' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'frequent', label: 'Frequent' },
];

const QUALITY_OPTIONS: { id: QualityMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'low', label: 'Low' },
];

/**
 * Calm, sky-tinted settings dialog: Sound, Reduced Motion, Graphics Quality,
 * Break length, optional browser notifications, Postcard export, and About.
 */
export function SettingsPopover({
  open,
  muted,
  reducedMotion,
  qualityMode,
  breakDurationMinutes,
  notificationsEnabled,
  remindersEnabled,
  reminderFrequency,
  postcardBusy = false,
  onToggleMute,
  onToggleReducedMotion,
  onToggleReminders,
  onSelectReminderFrequency,
  onSelectQualityMode,
  onSelectBreakDuration,
  onToggleNotifications,
  onExportPostcard,
  onClose,
}: SettingsPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const trigger = document.querySelector<HTMLButtonElement>('[data-settings-trigger="true"]');
      trigger?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (panelRef.current && target && !panelRef.current.contains(target)) {
        const trigger = (target as HTMLElement).closest?.('[data-settings-trigger="true"]');
        if (!trigger) onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const canNotify = typeof window !== 'undefined' && 'Notification' in window;

  return (
    <div
      ref={panelRef}
      id="bloom-settings-popover"
      role="dialog"
      aria-label="Settings"
      className="botanical-surface absolute right-0 top-[calc(100%+8px)] z-50 w-[238px] max-w-[calc(100vw-1.25rem-env(safe-area-inset-right)-env(safe-area-inset-left))] max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain rounded-[16px] p-2.5 sm:top-[calc(100%+10px)] sm:w-[292px] sm:max-h-[calc(100dvh-5.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:rounded-[20px] sm:p-4"
    >
      <div className="flex flex-col gap-0.5 sm:gap-1">
        <button
          type="button"
          role="switch"
          aria-checked={!muted}
          onClick={onToggleMute}
          className="flex min-h-[34px] w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/[0.04] sm:min-h-[44px] sm:rounded-xl sm:px-2.5 sm:py-2"
        >
          <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[var(--surface-ink)] sm:gap-2.5 sm:text-[13px]">
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[var(--surface-ink-muted)] sm:h-4 sm:w-4" strokeWidth={1.8} />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#4F7051] sm:h-4 sm:w-4" strokeWidth={1.8} />
            )}
            Ambient sound
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-[18px] w-8 shrink-0 rounded-full transition-colors sm:h-5 sm:w-9 ${
              !muted ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[#FAF9F3] shadow-xs transition-transform sm:h-4 sm:w-4 ${
                !muted ? 'translate-x-[15px] sm:translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={reducedMotion}
          onClick={onToggleReducedMotion}
          className="flex min-h-[34px] w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/[0.04] sm:min-h-[44px] sm:rounded-xl sm:px-2.5 sm:py-2"
        >
          <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[var(--surface-ink)] sm:gap-2.5 sm:text-[13px]">
            <Wind className="h-3.5 w-3.5 text-[var(--surface-ink-muted)] sm:h-4 sm:w-4" strokeWidth={1.8} />
            Reduced motion
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-[18px] w-8 shrink-0 rounded-full transition-colors sm:h-5 sm:w-9 ${
              reducedMotion ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[#FAF9F3] shadow-xs transition-transform sm:h-4 sm:w-4 ${
                reducedMotion ? 'translate-x-[15px] sm:translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={remindersEnabled}
          data-testid="reminders-toggle"
          onClick={onToggleReminders}
          className="flex min-h-[34px] w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/[0.04] sm:min-h-[44px] sm:rounded-xl sm:px-2.5 sm:py-2"
        >
          <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[var(--surface-ink)] sm:gap-2.5 sm:text-[13px]">
            <Sparkles
              className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${
                remindersEnabled ? 'text-[#4F7051]' : 'text-[var(--surface-ink-muted)]'
              }`}
              strokeWidth={1.8}
            />
            Playful reminders
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-[18px] w-8 shrink-0 rounded-full transition-colors sm:h-5 sm:w-9 ${
              remindersEnabled ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[#FAF9F3] shadow-xs transition-transform sm:h-4 sm:w-4 ${
                remindersEnabled ? 'translate-x-[15px] sm:translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        {remindersEnabled && (
          <div className="px-1.5 pb-1 pt-0.5 sm:px-2">
            <div
              className="flex items-center gap-0.5 rounded-lg bg-black/[0.05] p-0.5 sm:rounded-xl"
              role="radiogroup"
              aria-label="Reminder frequency"
            >
              {REMINDER_FREQUENCY_OPTIONS.map((opt) => {
                const active = reminderFrequency === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`reminder-freq-${opt.id}`}
                    onClick={() => onSelectReminderFrequency(opt.id)}
                    className={`min-h-[28px] flex-1 rounded-md px-1.5 text-[10px] font-medium transition-colors whitespace-nowrap sm:min-h-[32px] sm:rounded-lg sm:text-[11px] ${
                      active
                        ? 'bg-[#FAF9F3] text-[#253328] shadow-xs'
                        : 'text-[var(--surface-ink-muted)] hover:text-[var(--surface-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {canNotify && (
          <button
            type="button"
            role="switch"
            aria-checked={notificationsEnabled}
            data-testid="notifications-toggle"
            onClick={onToggleNotifications}
            className="flex min-h-[34px] w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-black/[0.04] sm:min-h-[44px] sm:rounded-xl sm:px-2.5 sm:py-2"
          >
            <span className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[var(--surface-ink)] sm:gap-2.5 sm:text-[13px]">
              {notificationsEnabled ? (
                <Bell className="h-3.5 w-3.5 text-[#4F7051] sm:h-4 sm:w-4" strokeWidth={1.8} />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-[var(--surface-ink-muted)] sm:h-4 sm:w-4" strokeWidth={1.8} />
              )}
              Session alert
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-[18px] w-8 shrink-0 rounded-full transition-colors sm:h-5 sm:w-9 ${
                notificationsEnabled ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-[#FAF9F3] shadow-xs transition-transform sm:h-4 sm:w-4 ${
                  notificationsEnabled ? 'translate-x-[15px] sm:translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        )}
      </div>

      <div className="my-2 h-px bg-black/[0.08] sm:my-2.5" />

      <div>
        <p className="px-2 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--surface-ink-muted)] sm:text-[10.5px]">
          Break length
        </p>
        <div
          className="mt-1 flex items-center gap-0.5 rounded-lg bg-black/[0.05] p-0.5 sm:mt-1.5 sm:gap-1 sm:rounded-xl sm:p-1"
          role="radiogroup"
          aria-label="Break length"
        >
          {BREAK_DURATION_OPTIONS.map((min) => {
            const active = breakDurationMinutes === min;
            return (
              <button
                key={min}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`break-option-${min}`}
                onClick={() => onSelectBreakDuration(min)}
                className={`min-h-[32px] flex-1 rounded-md px-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap sm:min-h-[44px] sm:rounded-lg sm:px-2 sm:text-[12px] ${
                  active
                    ? 'bg-[#FAF9F3] text-[#253328] shadow-xs'
                    : 'text-[var(--surface-ink-muted)] hover:text-[var(--surface-ink)]'
                }`}
              >
                {min} min
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2 sm:mt-3">
        <p className="px-2 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-[var(--surface-ink-muted)] sm:text-[10.5px]">
          Graphics quality
        </p>
        <div
          className="mt-1 flex items-center gap-0.5 rounded-lg bg-black/[0.05] p-0.5 sm:mt-1.5 sm:gap-1 sm:rounded-xl sm:p-1"
          role="radiogroup"
          aria-label="Graphics quality"
        >
          {QUALITY_OPTIONS.map((opt) => {
            const active = qualityMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`quality-option-${opt.id}`}
                onClick={() => onSelectQualityMode(opt.id)}
                className={`min-h-[32px] flex-1 rounded-md px-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap sm:min-h-[44px] sm:rounded-lg sm:px-2 sm:text-[12px] ${
                  active
                    ? 'bg-[#FAF9F3] text-[#253328] shadow-xs'
                    : 'text-[var(--surface-ink-muted)] hover:text-[var(--surface-ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="my-2 h-px bg-black/[0.08] sm:my-2.5" />

      <button
        type="button"
        onClick={onExportPostcard}
        disabled={postcardBusy}
        data-testid="export-postcard-btn"
        className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#4F7051]/12 px-2.5 text-[11.5px] font-medium text-[#2E4A30] transition-colors hover:bg-[#4F7051]/20 disabled:opacity-50 sm:min-h-[44px] sm:gap-2 sm:rounded-xl sm:px-3 sm:text-[13px]"
      >
        <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.85} />
        <span>{postcardBusy ? 'Capturing postcard…' : 'Save postcard'}</span>
      </button>
    </div>
  );
}
