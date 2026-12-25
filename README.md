# Bloomtime

A quiet 3D focus timer set inside a living Japanese sanctuary garden.

When you start a focus session, the garden begins as a calm dry basin in morning mist. As time passes, a spring fills the lake, stepping stones darken at the shoreline, koi swim beneath the surface, blossoms open, and warm amber lanterns light the path to the pagoda.

## Features

- **Focus & break timer**: Presets (`15`, `25`, `45`, `60 min`), custom durations (`1–180 min`), configurable break length (`5`, `10`, `15 min`), wall-clock accuracy, and safe tab/reload recovery.
- **Living Lake View garden**: Six overlapping growth stages across dawn overcast, spring thaw, moss & koi, dusk bloom, and golden completion.
- **Moonlit breaks**: Break sessions shift into a calm indigo night scene with a moon disc, twinkling stars, silver pond reflections, glowing lanterns, and fireflies.
- **Optional Focus Path**: Collapsed by default; add up to 3 stepping-stone milestones inside the timer card to light the path lanterns and floating lotus ring.
- **Per-session weather**: Deterministic clear, gentle rain (with pond ripples), or drifting snow per sanctuary seed.
- **Postcard export**: Save a high-resolution PNG (`≥2560px` long edge) of your current garden view from Settings.
- **Quiet, local-only design**: No accounts, backend, tracking, leaderboards, or streaks. Sessions and preferences stay in your browser (`localStorage`). Ambient sound stays off by default.
- **Accessibility & resilience**: `≥44px` controls, keyboard shortcuts (`Space` pause/resume, `H` hide/show controls, `Escape` closes Settings and restores focus), reduced motion toggle, graphics quality modes (`Auto`, `Balanced`, `Low`), Screen Wake Lock while running, optional completion notification, and an SVG garden fallback if WebGL is unavailable or lost.

## Keyboard Shortcuts

- `Space` — Pause or resume an active session
- `H` — Hide or show controls during a session
- `Escape` — Close the Settings popover and return focus to its trigger

## Development

```bash
npm install
npm run dev
```

Checks:

```bash
npm run lint
npx tsx --test src/utils/*.test.ts src/scene/*.test.ts
npm run build
```

Dev builds include an isolated read-only preview harness (`?preview=1&p=0.5&ui=0&weather=clear&mode=focus&cam=normal&seed=108`) that never writes to `localStorage`, plays audio, or sends notifications.

## Audio

Ambient sound is off by default and downloads zero audio files until you unmute. Playback uses Howler.js with 15 original, non-musical local assets (9 gapless WebM/Opus loops + MP3 fallbacks, 5 sparse accents, and 1 bronze temple bell) stored under `public/audio/`.

- **Origin & License**: Original procedural non-musical renders (`CC0-1.0 / Project original`), reproducible via `node scripts/generate-audio.mjs`.
- **Stage progression**: Dawn mist air (`0–15%`) → spring trickle & flowing lake (`15–35%`) → living shore reeds (`35–55%`) → canopy breeze & sparse distant birds (`55–75%`) → evening insects & rare bamboo knock (`75–90%`) → dusk settle & single temple bell on live completion (`90–100%`) → moonlit break.

## Attribution

Created by [Hasham Yasir](https://github.com/HashamYasir/).
