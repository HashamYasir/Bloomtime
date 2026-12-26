import type { QualityTier } from '../utils/detectSoftwareGl';

export interface WeatherQualityConfig {
  rainCount: number;
  snowCount: number;
  rippleCount: number;
  allowLakeRainRipples: boolean;
}

export interface RainVisualEnvelope {
  visible: boolean;
  opacity: number;
  lengthScale: number;
  speedScale: number;
  slantBase: number;
  rippleOpacityScale: number;
}

/** Break mode preserves serene moonlit tranquility without restarting morning rain. */
export const BREAK_RAIN_PRESENCE = 0;

/**
 * Returns weather particle/ripple budgets across all quality tiers.
 * Protected core feature: rainfall and lake rain ripples are NEVER removed on Low quality.
 */
export function getWeatherQualityConfig(quality: QualityTier): WeatherQualityConfig {
  if (quality === 'low') {
    return {
      rainCount: 210,
      snowCount: 85,
      rippleCount: 6,
      allowLakeRainRipples: true,
    };
  }
  if (quality === 'medium') {
    return {
      rainCount: 340,
      snowCount: 145,
      rippleCount: 10,
      allowLakeRainRipples: true,
    };
  }
  return {
    rainCount: 480,
    snowCount: 220,
    rippleCount: 14,
    allowLakeRainRipples: true,
  };
}

/**
 * Computes calm, clearly visible rain streak parameters from normalized rainPresence [0..1].
 * Keeps soft droplets legible against both misty daylight skies and dark moonlit scenes,
 * slowing and shortening smoothly as dawn rainfall clears toward golden hour.
 */
export function computeRainVisualEnvelope(
  rainPresence: number,
  isBreakMode: boolean,
): RainVisualEnvelope {
  const clamped = Number.isFinite(rainPresence) ? Math.max(0, Math.min(1, rainPresence)) : 0;
  if (clamped <= 0.005) {
    return {
      visible: false,
      opacity: 0,
      lengthScale: 0.45,
      speedScale: 0.3,
      slantBase: -0.05,
      rippleOpacityScale: 0,
    };
  }

  const baseOpacity = isBreakMode ? 0.54 : 0.52;
  const opacity = baseOpacity * Math.pow(clamped, 0.54);
  return {
    visible: true,
    opacity,
    lengthScale: 0.56 + 0.44 * clamped,
    speedScale: 0.34 + 0.66 * clamped,
    slantBase: -0.095 * (0.48 + 0.52 * clamped),
    rippleOpacityScale: 0.62 * Math.pow(clamped, 0.72),
  };
}
