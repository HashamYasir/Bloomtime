import { useEffect, useRef } from 'react';
import { Bell, BellOff, Camera, Volume2, VolumeX, Wind } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import { BREAK_DURATION_OPTIONS } from '../utils/timerMath';

interface SettingsPopoverProps {
  open: boolean;
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  postcardBusy?: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onSelectBreakDuration: (minutes: 5 | 10 | 15) => void;
  onToggleNotifications: () => void;
  onExportPostcard: () => void;
  onClose: () => void;
}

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
  postcardBusy = false,
  onToggleMute,
  onToggleReducedMotion,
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
      className="botanical-surface absolute right-0 top-[calc(100%+10px)] z-30 w-[280px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-[20px] p-4 sm:w-[292px]"
    >
      <div className="flex flex-col gap-1">
        <button
          type="button"
          role="switch"
          aria-checked={!muted}
          onClick={onToggleMute}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-black/[0.04]"
        >
          <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--surface-ink)]">
            {muted ? (
              <VolumeX className="h-4 w-4 text-[var(--surface-ink-muted)]" strokeWidth={1.8} />
            ) : (
              <Volume2 className="h-4 w-4 text-[#4F7051]" strokeWidth={1.8} />
            )}
            Ambient sound
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              !muted ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#FAF9F3] shadow-xs transition-transform ${
                !muted ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={reducedMotion}
          onClick={onToggleReducedMotion}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-black/[0.04]"
        >
          <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--surface-ink)]">
            <Wind className="h-4 w-4 text-[var(--surface-ink-muted)]" strokeWidth={1.8} />
            Reduced motion
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              reducedMotion ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#FAF9F3] shadow-xs transition-transform ${
                reducedMotion ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>

        {canNotify && (
          <button
            type="button"
            role="switch"
            aria-checked={notificationsEnabled}
            data-testid="notifications-toggle"
            onClick={onToggleNotifications}
            className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-black/[0.04]"
          >
            <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--surface-ink)]">
              {notificationsEnabled ? (
                <Bell className="h-4 w-4 text-[#4F7051]" strokeWidth={1.8} />
              ) : (
                <BellOff className="h-4 w-4 text-[var(--surface-ink-muted)]" strokeWidth={1.8} />
              )}
              Session alert
            </span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
                notificationsEnabled ? 'bg-[#4F7051]' : 'bg-[#BFC2BA]'
              }`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#FAF9F3] shadow-xs transition-transform ${
                  notificationsEnabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        )}
      </div>

      <div className="my-2.5 h-px bg-black/[0.08]" />

      <div>
        <p className="px-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--surface-ink-muted)]">
          Break length
        </p>
        <div
          className="mt-1.5 flex items-center gap-1 rounded-xl bg-black/[0.05] p-1"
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
                className={`min-h-[44px] flex-1 rounded-lg px-2 text-[12px] font-medium transition-colors whitespace-nowrap ${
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

      <div className="mt-3">
        <p className="px-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--surface-ink-muted)]">
          Graphics quality
        </p>
        <div
          className="mt-1.5 flex items-center gap-1 rounded-xl bg-black/[0.05] p-1"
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
                className={`min-h-[44px] flex-1 rounded-lg px-2 text-[12px] font-medium transition-colors whitespace-nowrap ${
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

      <div className="my-2.5 h-px bg-black/[0.08]" />

      <button
        type="button"
        onClick={onExportPostcard}
        disabled={postcardBusy}
        data-testid="export-postcard-btn"
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#4F7051]/12 px-3 text-[13px] font-medium text-[#2E4A30] transition-colors hover:bg-[#4F7051]/20 disabled:opacity-50"
      >
        <Camera className="h-4 w-4" strokeWidth={1.85} />
        <span>{postcardBusy ? 'Capturing postcard…' : 'Save postcard'}</span>
      </button>

      <div className="mt-2.5 px-2 text-[11px] leading-relaxed text-[var(--surface-ink-muted)]">
        <p>
          Bloomtime — peaceful focus garden by{' '}
          <a
            href="https://github.com/HashamYasir/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--surface-ink)] underline decoration-current/40 underline-offset-2 hover:decoration-current"
          >
            Hasham Yasir
          </a>
          .
        </p>
      </div>
    </div>
  );
}
