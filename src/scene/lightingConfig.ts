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
  exposure: 1.03,
  environmentIntensity: 0.34,

  /** Primary warm DirectionalLight (aligned strictly with visible sun) */
  keyLight: {
    colorMorning: '#FFDFB2',
    colorBloom: '#FFCA92',
    intensityMorning: 1.48,
    intensityBloom: 1.72,
  },

  /**
   * Subtle soft sky-bounce fill from upper front-left so the shadowed front
   * faces of the Pagoda, Tea Shop, House_1, Torii, and flowers remain crisp,
   * richly modeled, and readable (never crushed into dark silhouettes).
   */
  fillLight: {
    position: [-5.5, 7.6, 11.5] as [number, number, number],
    colorMorning: '#EEE3DE',
    colorBloom: '#F2DAC9',
    intensityMorning: 0.68,
    intensityBloom: 0.72,
  },

  /** Hemisphere ambient balance: dusty lavender-rose sky + warm mossy ground */
  hemiLight: {
    skyColor: '#E3D4D6',
    groundColor: '#5B6246',
    intensity: 0.84,
  },

  /** Distance fog matching the pale peach-cream horizon mist */
  fog: {
    colorMorning: '#E7DCD4',
    colorBloom: '#ECCFBC',
    near: 22,
    far: 62,
  },

  /** Sky dome gradient, visible sun disc, halo & wispy cloud palette */
  sky: {
    zenithMorning: '#8FA0BA',
    zenithBloom: '#7E8BA8',
    midMorning: '#DFC5C4',
    midBloom: '#E5BEB2',
    horizonMorning: '#F6E1C6',
    horizonBloom: '#F9D6B0',
    sunCoreColor: '#FFF9EB',
    sunHaloColor: '#FFD699',
    cloudTintMorning: '#E8CDD0',
    cloudTintBloom: '#EDC2B7',
    cloudHighlightColor: '#FFE5BD',
  },

  /** Subtle warm amber emissive levels for shoji windows & stone lanterns */
  emissive: {
    windowBaseMorning: 0.34,
    windowBaseBloom: 1.38,
    lanternBaseMorning: 0.42,
    lanternBaseBloom: 1.18,
    lanternStep2Boost: 1.55,
  },

  /** Distant atmospheric mountain ridge palette (lavender-grey to dusty blue-rose) */
  mountains: {
    sunScatterMorning: '#F6DEC0',
    sunScatterBloom: '#FBD2A8',
    ranges: [
      {
        id: 'foothills',
        radius: 27,
        arcHalfAngle: 1.08,
        baseY: 0.95,
        peakHeight: 3.85,
        seed: 1.4,
        colorMorning: '#7A837B',
        colorBloom: '#787876',
        baseTintMorning: '#98998F',
        baseTintBloom: '#A49288',
        hazeStrength: 0.28,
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
        colorMorning: '#95919B',
        colorBloom: '#968795',
        baseTintMorning: '#B6AAA8',
        baseTintBloom: '#C1A399',
        hazeStrength: 0.48,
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
        colorMorning: '#ACA2AE',
        colorBloom: '#B099A5',
        baseTintMorning: '#CCBEB9',
        baseTintBloom: '#D7B9AA',
        hazeStrength: 0.66,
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
        colorMorning: '#C3B6BC',
        colorBloom: '#C9B0B4',
        baseTintMorning: '#DFCFC6',
        baseTintBloom: '#EBCAB3',
        hazeStrength: 0.8,
        valleyDip: 0.24,
        saddleOffset: 0.05,
      },
    ],
  },

  /** Pond golden-hour sun glint settings */
  pond: {
    sunGlintColor: '#FFE5B2',
    sunGlintStrengthMorning: 0.68,
    sunGlintStrengthBloom: 0.92,
  },
} as const;
