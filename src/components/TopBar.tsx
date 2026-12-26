import { Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import type { ReminderFrequency } from '../utils/reminderLogic';
import { BloomLogo } from './BloomLogo';
import { SettingsPopover } from './SettingsPopover';

interface TopBarProps {
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  postcardBusy?: boolean;
  settingsOpen: boolean;
  isFullscreen: boolean;
  controlsHidden: boolean;
  idleFaded?: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onToggleReminders: () => void;
  onSelectReminderFrequency: (freq: ReminderFrequency) => void;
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
  remindersEnabled,
  reminderFrequency,
  postcardBusy = false,
  settingsOpen,
  isFullscreen,
  controlsHidden,
  idleFaded = false,
  onToggleMute,
  onToggleReducedMotion,
  onToggleReminders,
  onSelectReminderFrequency,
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
      className={`pointer-events-none fixed inset-x-0 top-0 ${
        settingsOpen ? 'z-40' : 'z-30'
      } flex items-center justify-between gap-2 px-2.5 py-2 pt-[max(0.6rem,env(safe-area-inset-top))] sm:px-6 sm:py-4 [@media(max-height:520px)]:py-2 transition-opacity duration-500 ${
        dimmed && !settingsOpen ? 'opacity-30 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      {/* Preserved Bloomtime logo — readable on every sky state (dawn, dusk, moonlit) */}
      <button
        type="button"
        onClick={onResetHome}
        className="pointer-events-auto botanical-surface-subtle inline-flex min-h-[34px] items-center rounded-xl px-2 py-1 text-left transition-colors hover:bg-[#FAF9F3]/90 whitespace-nowrap shrink-0 sm:min-h-[44px] sm:rounded-2xl sm:px-3 sm:py-1.5"
        aria-label="Bloomtime home"
      >
        <BloomLogo
          size={24}
          className="gap-1.5 sm:gap-2.5"
          markClassName="[&_svg]:h-[19px] [&_svg]:w-[19px] sm:[&_svg]:h-[24px] sm:[&_svg]:w-[24px]"
          wordmarkClassName="text-[0.98rem] sm:text-[1.28rem]"
        />
      </button>

      {/* Utility icon controls (compact on mobile, >=44px on tablet/desktop) */}
      <div className="pointer-events-auto relative flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute ambient garden sounds' : 'Mute ambient garden sounds'}
          title={muted ? 'Turn on sound' : 'Mute sound'}
          className="botanical-surface-subtle inline-flex h-8 w-8 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]"
        >
          {muted ? (
            <VolumeX className="h-[14px] w-[14px] sm:h-[18px] sm:w-[18px]" strokeWidth={1.75} />
          ) : (
            <Volume2 className="h-[14px] w-[14px] sm:h-[18px] sm:w-[18px]" strokeWidth={1.75} />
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
          className={`botanical-surface-subtle inline-flex h-8 w-8 sm:h-11 sm:w-11 items-center justify-center rounded-full transition-colors ${
            settingsOpen
              ? 'bg-[#DCEBDD]/90 text-[#253328] ring-1 ring-[#4F7051]/40'
              : 'text-[var(--surface-ink-muted)] hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]'
          }`}
        >
          <SlidersHorizontal className="h-[13.5px] w-[13.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen garden'}
          className="botanical-surface-subtle inline-flex h-8 w-8 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-colors hover:bg-[#FAF9F3]/90 hover:text-[var(--surface-ink)]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-[13.5px] w-[13.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
          ) : (
            <Maximize2 className="h-[13.5px] w-[13.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
          )}
        </button>

        <SettingsPopover
          open={settingsOpen}
          muted={muted}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          breakDurationMinutes={breakDurationMinutes}
          notificationsEnabled={notificationsEnabled}
          remindersEnabled={remindersEnabled}
          reminderFrequency={reminderFrequency}
          postcardBusy={postcardBusy}
          onToggleMute={onToggleMute}
          onToggleReducedMotion={onToggleReducedMotion}
          onToggleReminders={onToggleReminders}
          onSelectReminderFrequency={onSelectReminderFrequency}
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
