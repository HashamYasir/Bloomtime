export type FlowerKind = 'camellia' | 'iris' | 'peony' | 'chrysanthemum' | 'hydrangea' | 'wisteria';

export interface FlowerPaletteEntry {
  petal: string;
  center: string;
  kind: FlowerKind;
}

export interface JapaneseThemeConfig {
  name: string;
  /** Quiet dry earth tint at 0% focus */
  groundDry: string;
  /** Lush awakened moss/meadow tint at 100% focus */
  groundBase: string;
  groundDark: string;
  groundLight: string;
  soilColor: string;
  grassColors: string[];
  shrubColors: string[];
  mapleColors: string[];
  sakuraColors: string[];
  pineColors: string[];
  waterShallow: string;
  waterDeep: string;
  skyTopMorning: string;
  skyBottomMorning: string;
  skyTopBloom: string;
  skyBottomBloom: string;
  fogMorning: string;
  fogBloom: string;
  sunMorning: string;
  sunBloom: string;
  lanternGlow: string;
  butterflyColors: string[];
  petalDriftColor: string;
  flowerPalette: FlowerPaletteEntry[];
}

/**
 * Single canonical theme: Japanese Sanctuary Garden & Traditional Village.
 * Combines cherry blossoms (sakura), crimson-to-amber momiji maples,
 * cloud-pruned black pines (matsu), jade bamboo groves, mossy stone paths,
 * emerald koi waters, and warm golden lantern twilight.
 */
export const JAPANESE_THEME: JapaneseThemeConfig = {
  name: 'Japanese Sanctuary',
  groundDry: '#A69D88',
  groundBase: '#638C56',
  groundDark: '#456A3F',
  groundLight: '#89AC71',
  soilColor: '#564131',
  grassColors: ['#57834C', '#6A955B', '#7DA46A', '#477041', '#88AE72', '#608B53'],
  shrubColors: ['#446D40', '#56804F', '#6B9460', '#3B5E39'],
  mapleColors: ['#C9583E', '#DF7B44', '#B54231', '#E7A655'],
  sakuraColors: ['#F4BAC9', '#FCE4EB', '#EA9FB4', '#F9D3DE'],
  pineColors: ['#31543A', '#3D6646', '#4A7550', '#294731'],
  waterShallow: '#74B3B8',
  waterDeep: '#35727D',
  skyTopMorning: '#B1CFD2',
  skyBottomMorning: '#F2EEE2',
  skyTopBloom: '#8CA4BA',
  skyBottomBloom: '#F8DFBF',
  fogMorning: '#E3EAE4',
  fogBloom: '#F1E2CE',
  sunMorning: '#FFF4DC',
  sunBloom: '#FFCA92',
  lanternGlow: '#FFD47C',
  butterflyColors: ['#F7D6BE', '#F7E8AA', '#CBE1EE'],
  petalDriftColor: '#FAD1DC',
  flowerPalette: [
    { petal: '#DA6470', center: '#F2CF68', kind: 'camellia' },
    { petal: '#7462B5', center: '#F2DB84', kind: 'iris' },
    { petal: '#F7E0E6', center: '#ECC45E', kind: 'peony' },
    { petal: '#93B2DA', center: '#DCE9F4', kind: 'hydrangea' },
    { petal: '#F0C052', center: '#9E6D28', kind: 'chrysanthemum' },
    { petal: '#B191D6', center: '#ECE0B6', kind: 'wisteria' },
  ],
};
