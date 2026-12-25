interface BloomLogoProps {
  size?: number;
  showWordmark?: boolean;
  monochrome?: boolean;
  className?: string;
}

/**
 * Original Bloomtime geometric mark fusing an unfolding botanical bloom
 * with the quarter-arc sweep of a sundial. Strong silhouette at 16px and
 * works equally well in full palette or single-color monochrome.
 */
export function BloomLogoMark({
  size = 28,
  monochrome = false,
}: {
  size?: number;
  monochrome?: boolean;
}) {
  const petalDark = monochrome ? 'currentColor' : '#2C4231';
  const petalMid = monochrome ? 'currentColor' : '#6A8F69';
  const petalWarm = monochrome ? 'currentColor' : '#E7AE92';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Left unfolding botanical leaf sweeping up to the 12 o'clock meridian */}
      <path
        d="M16.5 31.5C8.9 30.8 4 24.7 4 17.6C4 10.6 9.3 5.2 16.5 4.5V31.5Z"
        fill={petalDark}
        fillOpacity={monochrome ? 0.92 : 1}
      />
      {/* Lower-right petal curve evoking a sundial horizon basin */}
      <path
        d="M19.5 31.5V19.6C24.2 19.6 28.4 20.4 31.4 21.8C29.7 27.2 25.1 31 19.5 31.5Z"
        fill={petalMid}
        fillOpacity={monochrome ? 0.55 : 1}
      />
      {/* Upper-right quarter-sweep blossom/sun wedge ticking toward bloom */}
      <path
        d="M19.5 16.6V4.5C26.5 5.1 31.9 10.1 32 16.6H19.5Z"
        fill={petalWarm}
        fillOpacity={monochrome ? 0.35 : 1}
      />
      {/* Delicate negative-space botanical eye cutout on the left petal */}
      <path
        d="M16.5 19.6C12.2 19.4 9 16.8 8.3 12.8C12.1 13.3 15.1 15.9 16.5 19.6Z"
        fill="#FAF9F3"
        fillOpacity={monochrome ? 0.92 : 0.95}
      />
    </svg>
  );
}

export function BloomLogo({
  size = 28,
  showWordmark = true,
  monochrome = false,
  className = '',
  wordmarkClassName = '',
  markClassName = '',
}: BloomLogoProps & { wordmarkClassName?: string; markClassName?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span className={`inline-flex shrink-0 ${markClassName}`}>
        <BloomLogoMark size={size} monochrome={monochrome} />
      </span>
      {showWordmark && (
        <span
          className={`font-display text-[1.28rem] font-medium leading-none tracking-[-0.032em] text-[#2C3A2E] whitespace-nowrap ${wordmarkClassName}`}
        >
          Bloom<span className="italic font-normal text-[#4D6D50]">time</span>
        </span>
      )}
    </span>
  );
}
