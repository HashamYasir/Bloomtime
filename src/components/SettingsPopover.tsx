import { useEffect, useRef } from 'react';
import { Volume2, VolumeX, Wind } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';

interface SettingsPopoverProps {
  open: boolean;
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: { id: QualityMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'low', label: 'Low' },
];

/**
 * Intentionally minimal settings popover: Sound, Reduced Motion, and Graphics Quality only.
 * Zero theme pickers or redundant customization.
 */
export function SettingsPopover({
  open,
  muted,
  reducedMotion,
  qualityMode,
  onToggleMute,
  onToggleReducedMotion,
  onSelectQualityMode,
  onClose,
}: SettingsPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);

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

  return (
    <div
      ref={panelRef}
      id="bloom-settings-popover"
      role="dialog"
      aria-label="Settings"
      className="botanical-surface absolute right-0 top-[calc(100%+10px)] z-30 w-[264px] max-w-[calc(100vw-1.5rem)] rounded-[20px] p-3.5 sm:w-[276px]"
    >
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          role="switch"
          aria-checked={!muted}
          onClick={onToggleMute}
          className="flex min-h-[40px] w-full items-center justify-between rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[#EFECE2]/80"
        >
          <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[#2C3A2E]">
            {muted ? (
              <VolumeX className="h-4 w-4 text-[#5A6B5C]" strokeWidth={1.8} />
            ) : (
              <Volume2 className="h-4 w-4 text-[#4F7051]" strokeWidth={1.8} />
            )}
            Ambient sound
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              !muted ? 'bg-[#4F7051]' : 'bg-[#D3CFC2]'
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
          className="flex min-h-[40px] w-full items-center justify-between rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-[#EFECE2]/80"
        >
          <span className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[#2C3A2E]">
            <Wind className="h-4 w-4 text-[#5A6B5C]" strokeWidth={1.8} />
            Reduced motion
          </span>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${
              reducedMotion ? 'bg-[#4F7051]' : 'bg-[#D3CFC2]'
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-[#FAF9F3] shadow-xs transition-transform ${
                reducedMotion ? 'translate-x-[18px]' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      <div className="my-2.5 h-px bg-[#E5E2D6]" />

      <div>
        <p className="px-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#5C6D5E]">
          Graphics quality
        </p>
        <div
          className="mt-1.5 flex items-center gap-1 rounded-xl bg-[#EFECE2] p-1"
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
                className={`min-h-[32px] flex-1 rounded-lg px-2 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-[#FAF9F3] text-[#2C3A2E] shadow-xs' : 'text-[#546556] hover:text-[#2C3A2E]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
