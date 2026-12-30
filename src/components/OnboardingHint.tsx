import { X } from 'lucide-react';
import { ONBOARDING_COPY, type OnboardingHintId } from '../utils/onboardingState';

interface OnboardingHintProps {
  hintId: OnboardingHintId | null;
  onDismiss: () => void;
}

/**
 * Single ultra-light contextual guidance line for first-time users.
 * Never blocks the garden or timer and disappears permanently when dismissed.
 */
export function OnboardingHint({ hintId, onDismiss }: OnboardingHintProps) {
  if (!hintId) return null;

  return (
    <div
      data-testid="onboarding-hint"
      data-hint-id={hintId}
      role="status"
      aria-live="polite"
      className="pointer-events-auto botanical-surface-subtle panel-reveal fixed left-1/2 top-[max(3.9rem,calc(env(safe-area-inset-top)+3.35rem))] z-20 flex w-[max-content] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full py-1.5 pl-3.5 pr-1.5 text-[11px] font-medium leading-snug text-[var(--surface-ink)] sm:top-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] sm:gap-2.5 sm:py-1.5 sm:pl-4 sm:pr-2 sm:text-[12px]"
    >
      <span>{ONBOARDING_COPY[hintId]}</span>
      <button
        type="button"
        onClick={onDismiss}
        data-testid="onboarding-dismiss-btn"
        aria-label="Dismiss guidance"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--surface-ink-muted)] transition-[background-color,color] duration-150 ease-out hover:bg-black/[0.08] hover:text-[var(--surface-ink)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3F6142]"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
