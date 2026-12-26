export type ReminderCategory = 'general' | 'encouraging' | 'water' | 'preview' | 'progress';

export const REMINDER_MESSAGES: Readonly<Record<ReminderCategory, readonly string[]>> = {
  general: [
    'AYE. GO BACK TO WORK.',
    'You still locked in?',
    'Respectfully, focus.',
    'Bro. The assignment.',
    'Still working or just vibing?',
    'The garden is growing. Are you?',
    'Just checking. You good?',
    'Your deadline says hello.',
    'Productivity check 👀',
    "Don't make me call your mother.",
    'You came here for a reason.',
    'Less scrolling. More doing.',
    'Remember that thing you were supposed to finish?',
    'Lock in, legend.',
    'Your future self is watching.',
    'You got this. Probably.',
    'Beautiful garden, terrible excuse.',
    'The bamboo believes in you.',
    'Go make younger you proud.',
    'This is your sign to stop procrastinating.',
    'Hey. No side quests.',
    'The grind misses you.',
    "Bro thinks he's on vacation.",
    'Main character. Main task.',
    'Focus. The garden is handling itself.',
  ],
  encouraging: [
    'One small step at a time.',
    "You're doing better than you think.",
    "Keep going. You're getting there.",
    'Proud of you, stranger.',
    "Take a breath. You've got this.",
    'Quiet progress is still progress.',
    'Little by little, things grow.',
    'Your effort matters.',
    'Keep blooming.',
    'Look how far you’ve come.',
    'Good things take time.',
    "You're building something beautiful.",
  ],
  water: [
    'BRO. THE FISH ARE FINE.',
    "This isn't a fishing simulator.",
    'The koi have filed a complaint.',
    'Let them swim, bro.',
    'Even the fish are more focused than you.',
    "The pond isn't going anywhere.",
    "Bro, I'm just trying to swim.",
    'The fish have deadlines too.',
    'Another ripple? Seriously?',
    'The koi believe in you. Get back to work.',
    'Aquatic harassment detected.',
    'Step away from the pond.',
    'The fish asked me to speak to you.',
    'Bro unlocked professional fishing.',
  ],
  preview: [
    'Still inspecting the garden?',
    "The map hasn't changed, Sherlock.",
    'Professional garden inspector?',
    'Yes, the bridge is still there.',
    "You've seen the map. Follow the plan.",
    "The pagoda is fine. How's your assignment?",
    'Beautiful view. Now back to work.',
    'At this point, just become a gardener.',
    'Google Maps is free, you know.',
    'Bro is conducting a land survey.',
  ],
  progress: [
    "Halfway there. Don't disappear now.",
    'Almost there, legend.',
    'The flowers are blooming. Keep going.',
    "You've already come this far.",
    'Finish strong.',
    'That sunset is earned.',
  ],
};

function getEligibleProgressMessages(progress: number): readonly string[] {
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const eligible: string[] = [];
  if (p >= 0.4 && p <= 0.65) {
    eligible.push("Halfway there. Don't disappear now.");
  }
  if (p >= 0.72) {
    eligible.push('Almost there, legend.', 'Finish strong.', 'That sunset is earned.');
  }
  if (p >= 0.32 && p <= 0.85) {
    eligible.push('The flowers are blooming. Keep going.');
  }
  if (p >= 0.5) {
    eligible.push("You've already come this far.");
  }
  return eligible;
}

/**
 * Picks spontaneous reminder category according to Bloomtime's personality mix:
 * - 55% funny & playful (general)
 * - 30% encouraging & wholesome (encouraging)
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
 * shown during the current session whenever unused appropriate messages remain.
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

  const usedSet = new Set(usedMessages);
  const unused = fallbackPool.filter((m) => !usedSet.has(m));
  const candidates = unused.length > 0 ? unused : fallbackPool;

  const r = Math.max(0, Math.min(0.999999, rng()));
  const idx = Math.floor(r * candidates.length);
  return candidates[idx] ?? candidates[0];
}
