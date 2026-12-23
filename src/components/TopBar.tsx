import { Maximize2, Minimize2, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { QualityMode } from '../utils/detectSoftwareGl';
import { BloomLogo } from './BloomLogo';
import { SettingsPopover } from './SettingsPopover';

interface TopBarProps {
  muted: boolean;
  reducedMotion: boolean;
  qualityMode: QualityMode;
  settingsOpen: boolean;
  isFullscreen: boolean;
  controlsHidden: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onSelectQualityMode: (mode: QualityMode) => void;
  onSetSettingsOpen: (open: boolean) => void;
  onToggleFullscreen: () => void;
  onResetHome: () => void;
}

export function TopBar({
  muted,
  reducedMotion,
  qualityMode,
  settingsOpen,
  isFullscreen,
  controlsHidden,
  onToggleMute,
  onToggleReducedMotion,
  onSelectQualityMode,
  onSetSettingsOpen,
  onToggleFullscreen,
  onResetHome,
}: TopBarProps) {
  return (
    <header
      className={`pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-3 pt-[max(0.85rem,env(safe-area-inset-top))] sm:px-7 sm:py-5 [@media(max-height:520px)]:py-2.5 transition-opacity duration-300 ${
        controlsHidden ? 'opacity-40 hover:opacity-100' : 'opacity-100'
      }`}
    >
      {/* Preserved Bloomtime logo — exact original mark & wordmark */}
      <button
        type="button"
        onClick={onResetHome}
        className="pointer-events-auto inline-flex items-center rounded-xl py-1 pr-2 text-left transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
        aria-label="Bloomtime home"
      >
        <BloomLogo size={28} />
      </button>

      {/* Minimal utility icon controls */}
      <div className="pointer-events-auto relative flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? 'Unmute ambient garden sounds' : 'Mute ambient garden sounds'}
          title={muted ? 'Turn on sound' : 'Mute sound'}
          className="botanical-surface-subtle inline-flex h-10 w-10 items-center justify-center rounded-full text-[#4A5A4C] transition-colors hover:bg-[#FAF9F3] hover:text-[#2C3A2E]"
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
          className={`botanical-surface-subtle inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            settingsOpen
              ? 'bg-[#DCEBDD] text-[#2C3A2E] ring-1 ring-[#4F7051]/40'
              : 'text-[#4A5A4C] hover:bg-[#FAF9F3] hover:text-[#2C3A2E]'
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
          className="botanical-surface-subtle inline-flex h-10 w-10 items-center justify-center rounded-full text-[#4A5A4C] transition-colors hover:bg-[#FAF9F3] hover:text-[#2C3A2E]"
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
          onToggleMute={onToggleMute}
          onToggleReducedMotion={onToggleReducedMotion}
          onSelectQualityMode={onSelectQualityMode}
          onClose={() => onSetSettingsOpen(false)}
        />
      </div>
    </header>
  );
}
