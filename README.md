# Bloomtime

Bloomtime is a serene 3D focus timer and living Japanese sanctuary garden crafted by [Hasham Yasir](https://github.com/HashamYasir/). Choose a focus duration, press **Start Focus**, and watch a quiet valley transform into lush emerald moss, flowing streams, a cascading waterfall, a shimmering Koi pond, blossoming sakura and maple trees, glowing village lanterns, and thriving wildlife.

## Highlights

- **Single Cohesive Japanese Sanctuary World** — Built with React, TypeScript, Three.js, React Three Fiber, and Drei. Features continuous rolling valley terrain (`92m × 92m`), a 3-tiered curved-roof pagoda, vermilion Torii gate, arched *taiko-bashi* bridge, traditional houses and steaming tea shop, bamboo groves, sculpted sakura, *momiji* maple, and cloud-pruned Japanese black pines, wisteria pergola, irises, camellias, peonies, chrysanthemums, hydrangeas, and LOD hillside forest.
- **Living Water, Lighting & Wildlife** — Emerging mountain streams flow into a filling Koi pond with swimming koi, swaying lily pads, warm *tōrō* stone lanterns, glowing *shoji* windows, butterflies, pollinating bees, dragonflies, perched and soaring birds, drifting notched sakura petals, and dusk fireflies.
- **Focus Path Stepping-Stone Journey** — Integrated directly inside the timer card. Enter one main intention and up to three optional milestones rendered as organic Japanese stepping stones along a miniature garden trail. Completing each stone illuminates a direct 3D reward inside the world: glowing stepping stones, ignited sanctuary lanterns, and a golden lotus ring around the Koi pond.
- **Calming Procedural Japanese Soundscape** — Zero-dependency Web Audio engine generating flowing stream water, swelling bamboo wind, varied distant birdsong, occasional hollow bamboo *shishi-odoshi* knocks, sparse pentatonic koto/chime textures, and soft milestone/session cues. Initializes only after user interaction, fades smoothly, and suspends when muted.
- **Adaptive Performance Targeting 60 FPS** — Detects software WebGL rasterizers and device capability, dynamically adjusts pixel ratio and quality tiers (`Auto` / `Balanced` / `Low`) during sustained frame drops, reuses procedural textures and instanced vegetation, and falls back gracefully to an illustrated SVG garden when WebGL is unavailable.
- **Accurate Timer & Persistence** — Wall-clock timestamp delta tracking with safe `localStorage` recovery, 15/25/45/60 minute presets, custom durations (1–180 min), break flow, keyboard shortcuts (`Space` to pause/resume, `H` to hide/show controls), fullscreen mode, reduced-motion support, and responsive layouts across mobile portrait, mobile landscape, tablet, desktop, and ultrawide screens.

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Scripts

- `npm run dev` — Start the Vite development server on port 3000
- `npm run build` — Build the optimized production bundle into `dist/`
- `npm run preview` — Preview the production build locally
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
- `npx --yes tsx --test src/utils/timerMath.test.ts src/utils/growthMath.test.ts` — Run unit tests

## Deployment

Bloomtime builds as a static client-side bundle with no required API keys or secrets:

```bash
npm run lint
npm run build
```

Deploy the generated `dist/` folder to any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, or Cloud Run).

## Author

Created by **Hasham Yasir** — [github.com/HashamYasir](https://github.com/HashamYasir/)
