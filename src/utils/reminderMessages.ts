export type ReminderCategory = 'general' | 'encouraging' | 'water' | 'preview' | 'progress';

export const REMINDER_MESSAGES: Readonly<Record<ReminderCategory, readonly string[]>> = {
  general: [
    'Let your attention settle.',
    'Stay with this moment.',
    'Let the rest wait.',
    'One breath. One task.',
    'Less scrolling. More doing.',
    'Keep tending your focus.',
    'Give this moment your attention.',
    'Return gently to what matters.',
    'A quiet mind moves further.',
    'Stay close to the work in front of you.',
    'Just this one step for now.',
    'The bamboo bends and settles.',
    'Quiet space. Clear intention.',
    'Begin again, right where you are.',
  ],
  encouraging: [
    'One small step at a time.',
    'Your garden is growing.',
    'A little progress is still progress.',
    'Good things grow slowly.',
    'Slowly, your garden awakens.',
    'Take a breath. Keep moving gently.',
    'Little by little, things take shape.',
    'Steady care goes a long way.',
    'Every quiet minute counts.',
    'Trust the pace of this session.',
    'Soft effort still moves you forward.',
    'Keep blooming at your own pace.',
  ],
  water: [
    'Let the ripples settle for a moment.',
    'The pond will be here when you finish.',
    'Gentle water, steady mind.',
    'Watch one ripple fade, then return.',
    'Even the koi take it slow.',
    'Give this moment back to your focus.',
    'Let the pond rest while you work.',
    'Still water reflects clearly.',
  ],
  preview: [
    'Your garden is keeping pace with you.',
    'A quiet glance, then back to your path.',
    'The sanctuary will wait while you focus.',
    'Everything here grows while you work.',
    'Return to your focus when you are ready.',
    'Let the garden unfold in the background.',
    'Stay with this moment. The view stays yours.',
  ],
  progress: [
    'Halfway through. Stay with it.',
    'Slowly, your garden awakens.',
    'Your garden is growing.',
    'Almost there. Keep tending your focus.',
    'Good things grow slowly.',
    'Nearly dusk. One calm final stretch.',
  ],
};

function getEligibleProgressMessages(progress: number): readonly string[] {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const eligible: string[] = [];
  if (p >= 0.4 && p <= 0.65) {
    eligible.push('Halfway through. Stay with it.');
  }
  if (p >= 0.72) {
    eligible.push('Almost there. Keep tending your focus.', 'Nearly dusk. One calm final stretch.');
  }
  if (p >= 0.3 && p <= 0.85) {
    eligible.push('Slowly, your garden awakens.', 'Your garden is growing.');
  }
  if (p >= 0.5) {
    eligible.push('Good things grow slowly.');
  }
  return eligible;
}

/**
 * Picks spontaneous reminder category according to Bloomtime's gentle mix:
 * - 55% calm & grounding (general)
 * - 30% warm & encouraging (encouraging)
 * - 15% contextual progress or garden (progress when accurate, else general)
 */
export function pickSpontaneousCategory(
  progress: number,
  rng: () => number = Math.random,
): ReminderCategory {
  const roll = Math.max(0, Math.min(0.999999, rng()));
  if (roll < 0.55) return 'general';
  if (roll < 0.85) return 'encouraging';
  return getEligibleProgressMessages(progress).length > 0 ? 'progress' : 'general';
}

/**
 * Picks a message from the requested category while avoiding messages already
 * shown during the current session and guaranteeing no consecutive repeat when
 * the pool wraps around.
 */
export function pickReminderMessage(
  category: ReminderCategory,
  usedMessages: readonly string[] = [],
  rng: () => number = Math.random,
  progress = 0,
): string {
  const pool =
    category === 'progress'
      ? getEligibleProgressMessages(progress)
      : REMINDER_MESSAGES[category];
  const fallbackPool = pool.length > 0 ? pool : REMINDER_MESSAGES.general;

  const lastMessage = usedMessages.length > 0 ? usedMessages[usedMessages.length - 1] : null;
  const usedSet = new Set(usedMessages);
  const unused = fallbackPool.filter((m) => !usedSet.has(m));
  let candidates = unused.length > 0 ? unused : fallbackPool;

  // When wrapping around after exhausting the pool, never repeat the immediately preceding line.
  if (candidates.length > 1 && lastMessage !== null) {
    const withoutLast = candidates.filter((m) => m !== lastMessage);
    if (withoutLast.length > 0) {
      candidates = withoutLast;
    }
  }

  const r = Math.max(0, Math.min(0.999999, rng()));
  const idx = Math.floor(r * candidates.length);
  return candidates[idx] ?? candidates[0];
}
