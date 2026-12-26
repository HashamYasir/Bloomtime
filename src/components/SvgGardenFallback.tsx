import { computeRainPresence } from '../utils/growthMath';
import { WeatherMode } from '../utils/timerMath';

interface SvgGardenFallbackProps {
  progress: number;
  weather?: WeatherMode;
}

const FALLBACK_RAIN_STREAKS = Array.from({ length: 18 }, (_, i) => ({
  x: 24 + ((i * 34) % 560),
  y: 16 + ((i * 67) % 240),
  len: 28 + (i % 4) * 10,
}));

/**
 * Serene illustrated Lake View sanctuary fallback rendered if WebGL is unavailable.
 */
export function SvgGardenFallback({ progress, weather = 'rain' }: SvgGardenFallbackProps) {
  const p = Math.max(0, Math.min(1, progress));
  const rainPresence = weather === 'rain' ? computeRainPresence(p) : 0;
  const flowers = [
    { x: 96, y: 318, c: '#F5C4D0', t: 0.08, s: 1 },
    { x: 148, y: 304, c: '#7D6CB8', t: 0.14, s: 1.05 },
    { x: 446, y: 308, c: '#F7E3E7', t: 0.18, s: 1.0 },
    { x: 492, y: 298, c: '#E07078', t: 0.24, s: 1.06 },
    { x: 534, y: 314, c: '#B998D6', t: 0.34, s: 0.96 },
  ];

  return (
    <div
      className="flex h-full w-full items-center justify-center bg-[#D6DFE3]"
      aria-label="Illustrated Japanese sanctuary fallback"
    >
      <svg
        viewBox="0 0 600 420"
        className="h-full w-full object-cover"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="600" height="420" fill="#CFE0E6" />
        {/* Misty valley ridges */}
        <path d="M0 198C125 162 248 188 370 166C468 148 538 176 600 172V420H0V198Z" fill="#9BB0B8" />
        {/* Pagoda silhouette on right hill */}
        <g stroke="#4E4A4B" strokeWidth="4" strokeLinecap="round" opacity={0.62 + p * 0.28}>
          <path d="M446 210V132M426 146H466M420 166H472M414 188H478" />
        </g>
        {/* Distant tea shop on left slope */}
        <g fill="#5B5D5F" opacity={0.58 + p * 0.3}>
          <rect x="148" y="206" width="66" height="28" rx="2" />
          <path d="M138 208L181 186L224 208Z" />
        </g>
        {/* Mid valley hillside */}
        <path d="M0 242C140 218 280 244 420 220C500 206 555 224 600 222V420H0V242Z" fill="#829B7B" />
        {/* Vermilion Torii gate along the ascending route */}
        <g stroke="#C04332" strokeWidth="5" strokeLinecap="round" opacity={0.7 + p * 0.25}>
          <path d="M328 248V212M358 248V212M318 214H368M322 226H364" />
        </g>
        {/* Foreground meadow */}
        <path d="M0 278C160 260 320 278 480 260C540 254 575 262 600 264V420H0V278Z" fill="#68885C" />
        {/* Wide centerpiece lake */}
        <ellipse cx="300" cy="306" rx="196" ry="38" fill="#B5B4A8" opacity={0.58} />
        <ellipse cx="300" cy="306" rx="188" ry="34" fill="#6EA6B0" opacity={0.14 + p * 0.78} />
        {/* Stepping stones curving foreground → lake → torii */}
        {[
          [246, 376, 18, 8],
          [260, 354, 16, 7],
          [274, 336, 15, 6],
          [322, 272, 13, 5],
          [336, 256, 12, 4],
        ].map(([cx, cy, rx, ry], i) => (
          <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} fill="#CFC8B8" opacity="0.88" />
        ))}
        {/* Arched wooden bridge */}
        <path d="M276 322Q300 282 324 282" stroke="#8C6040" strokeWidth="10" strokeLinecap="round" />
        {/* Left hero sakura silhouette */}
        <g opacity={0.62 + p * 0.35}>
          <path d="M98 308Q108 260 132 232" stroke="#5A453B" strokeWidth="10" strokeLinecap="round" />
          <circle cx="118" cy="224" r="36" fill="#E8B8C4" />
          <circle cx="148" cy="238" r="28" fill="#F0C7D2" />
          <circle cx="94" cy="240" r="26" fill="#DC9EAE" />
        </g>

        {flowers.map((f, i) => {
          const local = Math.max(0, Math.min(1, (p - f.t) / 0.35));
          const stemH = 10 + local * 30 * f.s;
          return (
            <g key={i} opacity={local > 0.02 ? 1 : 0.35}>
              <path
                d={`M${f.x} ${f.y + 14} Q${f.x + (i % 2 === 0 ? -3 : 3)} ${f.y + 14 - stemH * 0.5} ${f.x} ${f.y + 14 - stemH}`}
                stroke="#4F734E"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx={f.x} cy={f.y + 14 - stemH} r={Math.max(0, local * 9 * f.s)} fill={f.c} />
              <circle cx={f.x} cy={f.y + 14 - stemH} r={Math.max(0, local * 3.5 * f.s)} fill="#EBC258" />
            </g>
          );
        })}

        {/* Soft morning mist veil & rain streaks fading cleanly as sun rises */}
        {rainPresence > 0.02 && (
          <g aria-hidden="true">
            <rect width="600" height="230" fill="#DDE6EC" opacity={0.28 * rainPresence} />
            <g
              stroke="#EAF2F8"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity={0.42 * rainPresence}
            >
              {FALLBACK_RAIN_STREAKS.map((r, idx) => (
                <line key={idx} x1={r.x} y1={r.y} x2={r.x - 5} y2={r.y + r.len} />
              ))}
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
