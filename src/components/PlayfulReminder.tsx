import { createPortal } from 'react-dom';
import type { ActiveReminderToast } from '../hooks/useFocusReminders';
import type { ReminderCategory } from '../utils/reminderMessages';

interface PlayfulReminderProps {
  toast: ActiveReminderToast | null;
  reducedMotion: boolean;
}

function ReminderIcon({ category }: { category: ReminderCategory }) {
  if (category === 'water') {
    // Koi glyph
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M4.5 10.2C6.8 6.4 11.7 5.6 15.6 9.4C16 9.8 16 10.4 15.6 10.8C11.7 14.6 6.8 13.8 4.5 10.2Z"
          fill="#D46F4D"
          fillOpacity="0.92"
        />
        <path d="M4.9 10.2L2 8V12.4L4.9 10.2Z" fill="#D46F4D" fillOpacity="0.72" />
        <circle cx="12.8" cy="9.3" r="0.9" fill="#FAF9F3" />
        <path d="M8.8 8.3C10 8.7 10.6 9.9 9.8 11.3" stroke="#FAF9F3" strokeWidth="1.05" strokeLinecap="round" strokeOpacity="0.88" />
      </svg>
    );
  }
  if (category === 'preview') {
    // Folded map glyph
    return (
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M3 5.2L7.5 3.6L12.5 5.4L17 3.8V14.8L12.5 16.4L7.5 14.6L3 16.2V5.2Z"
          stroke="#3E6140"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M7.5 3.6V14.6M12.5 5.4V16.4" stroke="#3E6140" strokeWidth="1.25" strokeOpacity="0.78" />
      </svg>
    );
  }
  if (category === 'encouraging') {
    // Blossom flower glyph
    return (
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="10" cy="5.8" r="2.7" fill="#E39BB0" />
        <circle cx="13.9" cy="8.7" r="2.7" fill="#EBB0C1" />
        <circle cx="12.4" cy="13.3" r="2.7" fill="#E39BB0" />
        <circle cx="7.6" cy="13.3" r="2.7" fill="#EBB0C1" />
        <circle cx="6.1" cy="8.7" r="2.7" fill="#E39BB0" />
        <circle cx="10" cy="10" r="1.6" fill="#C9738D" />
      </svg>
    );
  }
  if (category === 'progress') {
    // Rising sun glyph
    return (
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="10" cy="11.2" r="4.1" fill="#DFA04E" />
        <path
          d="M10 3.2V5.2M4.3 5.7L5.7 7.1M15.7 5.7L14.3 7.1M2.4 11.4H4.4M15.6 11.4H17.6"
          stroke="#CF8B34"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M3.2 15.2H16.8" stroke="#4F7051" strokeWidth="1.35" strokeLinecap="round" strokeOpacity="0.6" />
      </svg>
    );
  }
  // General: calm sage leaf glyph
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M4.2 15.4C4.6 8.4 9.2 4.3 15.9 4C15.6 10.9 11.4 15.6 4.2 15.4Z"
        fill="#4F7051"
        fillOpacity="0.92"
      />
      <path d="M5 14.6C8.3 11.2 11.3 8.3 14.3 5.9" stroke="#FAF9F3" strokeWidth="1.15" strokeLinecap="round" strokeOpacity="0.86" />
    </svg>
  );
}

/**
 * Rendered through a dedicated React portal above the canvas so reminders stay
 * visible independently of auto-hiding timer controls and during fullscreen mode.
 */
export function PlayfulReminder({ toast, reducedMotion }: PlayfulReminderProps) {
  if (!toast || typeof document === 'undefined') return null;

  const { reminder, visible } = toast;

  return createPortal(
    <div
      key={reminder.id}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="playful-reminder-toast"
      data-category={reminder.category}
      data-source={reminder.source}
      data-visible={visible ? 'true' : 'false'}
      className={`pointer-events-none fixed left-1/2 top-[max(3.65rem,calc(env(safe-area-inset-top)+3.25rem))] z-[120] w-max max-w-[min(340px,calc(100vw-2rem))] -translate-x-1/2 sm:top-[max(4.75rem,calc(env(safe-area-inset-top)+4.1rem))] ${
        visible
          ? reducedMotion
            ? 'reminder-enter-fade'
            : 'reminder-enter'
          : reducedMotion
            ? 'opacity-0 transition-opacity duration-300 ease-out'
            : '-translate-y-1.5 opacity-0 transition-[opacity,transform] duration-300 ease-out'
      }`}
    >
      <div className="flex items-center gap-2.5 rounded-2xl border border-[#3E5C40]/20 bg-[#FAF9F3]/95 px-4 py-2.5 text-[14px] leading-[1.35] text-[#223225] shadow-[0_10px_28px_-10px_rgba(18,28,20,0.32)] backdrop-blur-md sm:text-[15px]">
        <ReminderIcon category={reminder.category} />
        <p className="font-medium tracking-[0.005em]">{reminder.message}</p>
      </div>
    </div>,
    document.body,
  );
}
