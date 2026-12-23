interface SvgGardenFallbackProps {
  progress: number;
}

/**
 * Serene illustrated Japanese valley fallback rendered if WebGL is unavailable.
 */
export function SvgGardenFallback({ progress }: SvgGardenFallbackProps) {
  const p = Math.max(0, Math.min(1, progress));
  const flowers = [
    { x: 108, y: 292, c: '#F5C4D0', t: 0.08, s: 1 },
    { x: 162, y: 278, c: '#7D6CB8', t: 0.14, s: 1.05 },
    { x: 222, y: 298, c: '#9BB6D9', t: 0.1, s: 0.92 },
    { x: 276, y: 272, c: '#E07078', t: 0.22, s: 1.1 },
    { x: 332, y: 294, c: '#F7E3E7', t: 0.18, s: 1.0 },
    { x: 392, y: 276, c: '#F2C55C', t: 0.28, s: 1.06 },
    { x: 452, y: 296, c: '#B998D6', t: 0.34, s: 0.96 },
    { x: 504, y: 282, c: '#F5C4D0', t: 0.42, s: 1.02 },
  ];

  return (
    <div
      className="flex h-full w-full items-center justify-center bg-[#E4ECE8]"
      aria-label="Illustrated Japanese sanctuary fallback"
    >
      <svg
        viewBox="0 0 600 420"
        className="h-full w-full object-cover"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="600" height="420" fill="#D8E6E4" />
        {/* Misty valley ridges */}
        <path d="M0 205C120 172 240 198 360 182C460 168 535 196 600 188V420H0V205Z" fill="#A9BFA6" />
        {/* Subtle distant pagoda */}
        <path d="M168 205V152M152 162H184M147 177H189M141 193H195" stroke="#534D46" strokeWidth="4" strokeLinecap="round" opacity="0.65" />
        {/* Mid valley hillside */}
        <path d="M0 242C140 218 280 244 420 226C500 216 555 232 600 228V420H0V242Z" fill="#88A87E" />
        {/* Waterfall & stream */}
        <path d="M418 228Q400 264 364 300" stroke="#7CB8BA" strokeWidth="18" strokeLinecap="round" opacity={0.35 + p * 0.5} />
        {/* Foreground moss valley */}
        <path d="M0 278C160 256 320 282 480 262C540 254 575 264 600 266V420H0V278Z" fill="#6B945E" />
        {/* Koi pond */}
        <ellipse cx="364" cy="312" rx="88" ry="26" fill="#7CB8BA" opacity={0.32 + p * 0.55} />

        {flowers.map((f, i) => {
          const local = Math.max(0, Math.min(1, (p - f.t) / 0.35));
          const stemH = 12 + local * 38 * f.s;
          return (
            <g key={i} opacity={local > 0.02 ? 1 : 0.35}>
              <path
                d={`M${f.x} ${f.y + 16} Q${f.x + (i % 2 === 0 ? -4 : 4)} ${f.y + 16 - stemH * 0.5} ${f.x} ${f.y + 16 - stemH}`}
                stroke="#4F734E"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <circle
                cx={f.x}
                cy={f.y + 16 - stemH}
                r={Math.max(0, local * 10 * f.s)}
                fill={f.c}
              />
              <circle
                cx={f.x}
                cy={f.y + 16 - stemH}
                r={Math.max(0, local * 3.8 * f.s)}
                fill="#EBC258"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
