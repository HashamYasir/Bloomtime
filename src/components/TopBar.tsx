import { Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import { BloomLogo } from './BloomLogo';
import { SettingsPopover } from './SettingsPopover';

interface TopBarProps {
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  postcardBusy?: boolean;
  settingsOpen: boolean;
  isFullscreen: boolean;
  controlsHidden: boolean;
  idleFaded?: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onSelectBreakDuration: (minutes: 5 | 10 | 15) => void;
  onToggleNotifications: () => void;
  onExportPostcard: () => void;
  onSetSettingsOpen: (open: boolean) => void;
  onToggleFullscreen: () => void;
  onResetHome: () => void;
}

export function TopBar({
  muted,
  reducedMotion,
  qualityMode,
  breakDurationMinutes,
  notificationsEnabled,
  postcardBusy = false,
  settingsOpen,
  isFullscreen,
  controlsHidden,
  idleFaded = false,
  onToggleMute,
  onToggleReducedMotion,
  onSelectQualityMode,
  onSelectBreakDuration,
  onToggleNotifications,
  onExportPostcard,
  onSetSettingsOpen,
  onToggleFullscreen,
  onResetHome,
}: TopBarProps) {
  const dimmed = controlsHidden || idleFaded;
  return (
    <header
      className={`pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 py-3 pt-[max(0.85rem,env(safe-area-inset-top))] sm:px-6 sm:py-4 [@media(max-height:520px)]:py-2 transition-opacity duration-500 ${
        dimmed && !settingsOpen ? 'opacity-30 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      {/* Preserved Bloomtime logo — readable on every sky state (dawn, dusk, moonlit) */}
      <button
        type="button"
        onClick={onResetHome}
        className="pointer-events-auto botanical-surface-subtle inline-flex min-h-[44px] items-center rounded-2xl px-2.5 sm:px-3 py-1.5 text-left transition-colors hover:bg-[#FAF9F3]/90 whitespace-nowrap shrink-0"
        aria-label="Bloomtime home"
      >
        <BloomLogo size={24} className="max-[360px]:gap-1.5 max-[360px]:text-[0.95rem]" />
      </button>

      {/* Utility icon controls (>=44px touch targets) */}
      <div className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute ambient garden sounds' : 'Mute ambient garden sounds'}
          title={muted ? 'Turn on sound' : 'Mute sound'}
          className="botanical-surface-subtle inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]"
        >
          {muted ? (
            <VolumeX className="h-[18px] w-[18px]" strokeWidth={1.75} />
          ) : (
            <Volume2 className="h-[18px] w-[18px]" strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          data-settings-trigger="true"
          onClick={() => onSetSettingsOpen(!settingsOpen)}
          aria-expanded={settingsOpen}
          aria-controls="bloom-settings-popover"
          aria-label="Settings"
          title="Settings"
          className={`botanical-surface-subtle inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
            settingsOpen
              ? 'bg-[#DCEBDD]/90 text-[#253328] ring-1 ring-[#4F7051]/40'
              : 'text-[var(--surface-ink-muted)] hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]'
          }`}
        >
          <SlidersHorizontal className="h-[17px] w-[17px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen garden'}
          className="botanical-surface-subtle inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-[17px] w-[17px]" strokeWidth={1.75} />
          ) : (
            <Maximize2 className="h-[17px] w-[17px]" strokeWidth={1.75} />
          )}
        </button>

        <SettingsPopover
          open={settingsOpen}
          muted={muted}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          breakDurationMinutes={breakDurationMinutes}
          notificationsEnabled={notificationsEnabled}
          postcardBusy={postcardBusy}
          onToggleMute={onToggleMute}
          onToggleReducedMotion={onToggleReducedMotion}
          onSelectQualityMode={onSelectQualityMode}
          onSelectBreakDuration={onSelectBreakDuration}
          onToggleNotifications={onToggleNotifications}
          onExportPostcard={onExportPostcard}
          onClose={() => onSetSettingsOpen(false)}
        />
      </div>
    </header>
  );
}
