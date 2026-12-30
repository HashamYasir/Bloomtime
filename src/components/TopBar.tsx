import { Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import type { ReminderFrequency } from '../utils/reminderLogic';
import type { AudioLayerKey, AudioLayerVolumes } from '../utils/soundMix';
import type { GardenSeason } from '../scene/seasons';
import { BloomLogo } from './BloomLogo';
import { SettingsPopover } from './SettingsPopover';

interface TopBarProps {
  muted: boolean;
  audioLayerVolumes: AudioLayerVolumes;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  season: GardenSeason;
  breakDurationMinutes: number;
  notificationsEnabled: boolean;
  remindersEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  postcardBusy?: boolean;
  guidanceReplayAvailable?: boolean;
  settingsOpen: boolean;
  isFullscreen: boolean;
  controlsHidden: boolean;
  idleFaded?: boolean;
  onToggleMute: () => void;
  onSetAudioLayerVolume: (layer: AudioLayerKey, value: number) => void;
  onResetAudioLayerVolumes: () => void;
  onToggleReducedMotion: () => void;
  onToggleReminders: () => void;
  onSelectReminderFrequency: (freq: ReminderFrequency) => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onSelectSeason: (season: GardenSeason) => void;
  onSelectBreakDuration: (minutes: 5 | 10 | 15) => void;
  onToggleNotifications: () => void;
  onExportPostcard: () => void;
  onOpenJournal: () => void;
  onReplayGuidance: () => void;
  onSetSettingsOpen: (open: boolean) => void;
  onToggleFullscreen: () => void;
  onResetHome: () => void;
}

export function TopBar({
  muted,
  audioLayerVolumes,
  reducedMotion,
  qualityMode,
  season,
  breakDurationMinutes,
  notificationsEnabled,
  remindersEnabled,
  reminderFrequency,
  postcardBusy = false,
  guidanceReplayAvailable = false,
  settingsOpen,
  isFullscreen,
  controlsHidden,
  idleFaded = false,
  onToggleMute,
  onSetAudioLayerVolume,
  onResetAudioLayerVolumes,
  onToggleReducedMotion,
  onToggleReminders,
  onSelectReminderFrequency,
  onSelectQualityMode,
  onSelectSeason,
  onSelectBreakDuration,
  onToggleNotifications,
  onExportPostcard,
  onOpenJournal,
  onReplayGuidance,
  onSetSettingsOpen,
  onToggleFullscreen,
  onResetHome,
}: TopBarProps) {
  const dimmed = controlsHidden || idleFaded;
  return (
    <header
      className={`pointer-events-none fixed inset-x-0 top-0 ${
        settingsOpen ? 'z-40' : 'z-30'
      } flex items-center justify-between gap-2 py-2 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pt-[max(0.6rem,env(safe-area-inset-top))] sm:px-6 sm:py-4 [@media(max-height:520px)]:py-2 transition-opacity duration-300 ease-out ${
        dimmed && !settingsOpen ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : 'opacity-100'
      }`}
    >
      {/* Preserved Bloomtime logo — readable on every sky state (dawn, dusk, moonlit) */}
      <button
        type="button"
        onClick={onResetHome}
        className="pointer-events-auto botanical-surface-subtle inline-flex min-h-[40px] items-center rounded-xl px-2.5 py-1 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-[#FAF9F3]/95 active:scale-[0.98] whitespace-nowrap shrink-0 [@media(max-width:349px)]:min-h-[38px] [@media(max-width:349px)]:px-2 sm:min-h-[44px] sm:rounded-2xl sm:px-3 sm:py-1.5"
        aria-label="Bloomtime home"
      >
        <BloomLogo
          size={24}
          className="gap-1.5 sm:gap-2.5"
          markClassName="[&_svg]:h-[19px] [&_svg]:w-[19px] sm:[&_svg]:h-[24px] sm:[&_svg]:w-[24px]"
          wordmarkClassName="text-[0.98rem] sm:text-[1.28rem]"
        />
      </button>

      {/* Utility icon controls (comfortable touch targets on mobile, 44px on tablet/desktop) */}
      <div className="pointer-events-auto relative flex items-center gap-1.5 sm:gap-2 shrink-0 [@media(max-width:349px)]:gap-1">
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute ambient garden sounds' : 'Mute ambient garden sounds'}
          title={muted ? 'Turn on sound' : 'Mute sound'}
          className="botanical-surface-subtle inline-flex h-10 w-10 [@media(max-width:349px)]:h-9 [@media(max-width:349px)]:w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#FAF9F3]/95 hover:text-[var(--surface-ink)] active:scale-[0.95]"
        >
          {muted ? (
            <VolumeX className="h-[16px] w-[16px] sm:h-[18px] sm:w-[18px]" strokeWidth={1.75} />
          ) : (
            <Volume2 className="h-[16px] w-[16px] sm:h-[18px] sm:w-[18px]" strokeWidth={1.75} />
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
          className={`botanical-surface-subtle inline-flex h-10 w-10 [@media(max-width:349px)]:h-9 [@media(max-width:349px)]:w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.95] ${
            settingsOpen
              ? 'bg-[#DCEBDD]/92 text-[#223025] ring-1 ring-[#3F6142]/45'
              : 'text-[var(--surface-ink-muted)] hover:bg-[#FAF9F3]/95 hover:text-[var(--surface-ink)]'
          }`}
        >
          <SlidersHorizontal className="h-[15.5px] w-[15.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen garden'}
          className="botanical-surface-subtle inline-flex h-10 w-10 [@media(max-width:349px)]:h-9 [@media(max-width:349px)]:w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-[background-color,color,transform] duration-150 ease-out hover:bg-[#FAF9F3]/95 hover:text-[var(--surface-ink)] active:scale-[0.95]"
        >
          {isFullscreen ? (
            <Minimize2 className="h-[15.5px] w-[15.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
          ) : (
            <Maximize2 className="h-[15.5px] w-[15.5px] sm:h-[17px] sm:w-[17px]" strokeWidth={1.75} />
          )}
        </button>

        <SettingsPopover
          open={settingsOpen}
          muted={muted}
          audioLayerVolumes={audioLayerVolumes}
          reducedMotion={reducedMotion}
          qualityMode={qualityMode}
          season={season}
          breakDurationMinutes={breakDurationMinutes}
          notificationsEnabled={notificationsEnabled}
          remindersEnabled={remindersEnabled}
          reminderFrequency={reminderFrequency}
          postcardBusy={postcardBusy}
          guidanceReplayAvailable={guidanceReplayAvailable}
          onToggleMute={onToggleMute}
          onSetAudioLayerVolume={onSetAudioLayerVolume}
          onResetAudioLayerVolumes={onResetAudioLayerVolumes}
          onToggleReducedMotion={onToggleReducedMotion}
          onToggleReminders={onToggleReminders}
          onSelectReminderFrequency={onSelectReminderFrequency}
          onSelectQualityMode={onSelectQualityMode}
          onSelectSeason={onSelectSeason}
          onSelectBreakDuration={onSelectBreakDuration}
          onToggleNotifications={onToggleNotifications}
          onExportPostcard={onExportPostcard}
          onOpenJournal={onOpenJournal}
          onReplayGuidance={onReplayGuidance}
          onClose={() => onSetSettingsOpen(false)}
        />
      </div>
    </header>
  );
}
