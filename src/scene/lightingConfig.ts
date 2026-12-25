import * as THREE from 'three';

/**
 * Centralized, configurable golden-hour lighting, sky, sun, fog, mountain,
 * and emissive atmosphere system for Bloomtime.
 *
 * The visible sky sun disc, atmospheric horizon scatter, pond water specular
 * shimmer, and primary Three.js DirectionalLight ALL share SUN_DIRECTION as
 * their single source of truth so illumination feels physically cohesive.
 */
export const LIGHTING_CONFIG = {
  /**
   * Normalized direction vector pointing FROM the garden center TOWARD the sun.
   * Placed low near the horizon slightly right of center — peeking gently above
   * the distant mountain valley saddle between Tea Shop (x=0) and House_1 (x=5.8).
   */
  sunDirection: new THREE.Vector3(0.16, 0.145, -0.976).normalize(),
  sunLightDistance: 28,

  /** Renderer ACESFilmic exposure (kept soft to avoid harsh white highlights) */
  exposure: 1.0,
  environmentIntensity: 0.3,

  /** Primary warm DirectionalLight (aligned strictly with visible sun) */
  keyLight: {
    colorMorning: '#FFE4BC',
    colorBloom: '#FFD5A3',
    intensityMorning: 1.48,
    intensityBloom: 1.82,
  },

  /**
   * Subtle cool sky-bounce fill from upper front-left so shadowed front faces
   * retain crisp detail with natural warm-vs-cool separation (never flat).
   */
  fillLight: {
    position: [-5.5, 7.6, 11.5] as [number, number, number],
    colorMorning: '#B6C0D1',
    colorBloom: '#A3ACBF',
    intensityMorning: 0.56,
    intensityBloom: 0.54,
  },

  /** Hemisphere ambient balance: soft lavender-pink sky + warm reflected earth */
  hemiLight: {
    skyColor: '#D6CCE0',
    groundColor: '#A28B70',
    intensity: 0.78,
  },

  /** Distance fog matching soft peach-lavender atmospheric perspective */
  fog: {
    colorMorning: '#DED4DC',
    colorBloom: '#D3B9B6',
    near: 24,
    far: 74,
  },

  /** Sky dome gradient, visible sun disc, halo & wispy cloud palette */
  sky: {
    zenithMorning: '#B4BBD0',
    zenithBloom: '#C5BED2',
    midMorning: '#DFCDD6',
    midBloom: '#EBC3C8',
    horizonMorning: '#F5DDD0',
    horizonBloom: '#FFD6B9',
    sunCoreColor: '#FFF2D1',
    sunHaloColor: '#FFE4BC',
    cloudTintMorning: '#E6D6DE',
    cloudTintBloom: '#F5C9B9',
    cloudHighlightColor: '#FFE4BC',
  },

  /** Restrained traditional warm amber emissives for shoji windows & lanterns */
  emissive: {
    windowBaseMorning: 0.22,
    windowBaseBloom: 1.08,
    lanternBaseMorning: 0.3,
    lanternBaseBloom: 1.05,
    lanternStep2Boost: 0.58,
  },

  /** Distant atmospheric mountain ridge palette (calibrated for ACES + sRGB output) */
  mountains: {
    sunScatterMorning: '#C9B2AC',
    sunScatterBloom: '#E8A88D',
    ranges: [
      {
        id: 'foothills',
        radius: 27,
        arcHalfAngle: 1.08,
        baseY: 0.95,
        peakHeight: 3.85,
        seed: 1.4,
        colorMorning: '#39414C',
        colorBloom: '#4E4759',
        baseTintMorning: '#4A515B',
        baseTintBloom: '#6A5B64',
        hazeStrength: 0.24,
        valleyDip: 0.56,
        saddleOffset: 0.08,
      },
      {
        id: 'mid-near-ridge',
        radius: 34,
        arcHalfAngle: 1.14,
        baseY: 1.35,
        peakHeight: 5.5,
        seed: 3.9,
        colorMorning: '#4F5266',
        colorBloom: '#6A5D74',
        baseTintMorning: '#646474',
        baseTintBloom: '#876F7B',
        hazeStrength: 0.38,
        valleyDip: 0.48,
        saddleOffset: 0.07,
      },
      {
        id: 'mid-far-ridge',
        radius: 42,
        arcHalfAngle: 1.2,
        baseY: 1.8,
        peakHeight: 7.4,
        seed: 6.4,
        colorMorning: '#69697F',
        colorBloom: '#847189',
        baseTintMorning: '#807C8C',
        baseTintBloom: '#A0808A',
        hazeStrength: 0.52,
        valleyDip: 0.36,
        saddleOffset: 0.06,
      },
      {
        id: 'distant-peaks',
        radius: 50,
        arcHalfAngle: 1.26,
        baseY: 2.1,
        peakHeight: 9.2,
        seed: 9.7,
        colorMorning: '#7E7D94',
        colorBloom: '#988196',
        baseTintMorning: '#968E9B',
        baseTintBloom: '#B69092',
        hazeStrength: 0.64,
        valleyDip: 0.24,
        saddleOffset: 0.05,
      },
    ],
  },

  /** Pond golden-hour sun glint settings (restrained warm peach-gold sheen) */
  pond: {
    sunGlintColor: '#FFE4BC',
    sunGlintStrengthMorning: 0.52,
    sunGlintStrengthBloom: 0.76,
  },
} as const;
