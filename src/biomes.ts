// What makes one world differ from the next. Everything follows from its depth, so a world is the same whenever you return.
export const random = (seed: number) => {
  let state = (seed * 2654435761) | 0;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export type Biome = {
  high: string; low: string; sun: string; power: number; moss: string; soil: string; cap: string; gill: string; leaf: string; shell: string; glow: string; night: number;
  // The mushroom: thickness of the cap, how far the rim curls down, how far it opens into a funnel, thickness of the stem.
  form: [number, number, number, number];
  spots: number; leaves: [number, number];
};

const biomes: Biome[] = [
  { high: '#3f8f9c', low: '#ffe0a6', sun: '#ffd9a0', power: 2.9, moss: '#6b8a30', soil: '#4a3020', cap: '#d8401f', gill: '#f7dfb4', leaf: '#4f8a34', shell: '#c98a4b', glow: '#ffe3a1', night: 0, form: [0.42, 0.30, 0, 0.13], spots: 1, leaves: [0, 1] },
  { high: '#0d2a4d', low: '#2f7f9a', sun: '#9fd8ff', power: 1.5, moss: '#1f6a66', soil: '#1c2734', cap: '#e8f1ee', gill: '#7fe8ff', leaf: '#2b8c8a', shell: '#7f8fe0', glow: '#7ff0ff', night: 0.8, form: [0.62, 0.55, 0, 0.09], spots: 0, leaves: [2, 0] },
  { high: '#e79aa0', low: '#ffe6cf', sun: '#ffd0b8', power: 2.7, moss: '#a9a04a', soil: '#5b3a3a', cap: '#8c3f6d', gill: '#ffd3d8', leaf: '#8aa75a', shell: '#e07f6a', glow: '#fff0d8', night: 0, form: [0.20, 0.02, 0.30, 0.14], spots: 0, leaves: [1, 2] },
  { high: '#120e30', low: '#6a3f9e', sun: '#c7a8ff', power: 1.25, moss: '#5a4f9a', soil: '#1b1626', cap: '#39d98a', gill: '#b6ffcf', leaf: '#5b6ad0', shell: '#e0a0ff', glow: '#9dffc4', night: 1, form: [0.34, 0.16, 0, 0.10], spots: 1, leaves: [2, 1] },
  { high: '#5fa9c9', low: '#e8f4ea', sun: '#fff3d6', power: 2.8, moss: '#58a04c', soil: '#4d3b2a', cap: '#f2a91c', gill: '#fff1c4', leaf: '#2f8f5b', shell: '#e9d7b0', glow: '#fff6cf', night: 0, form: [0.16, -0.02, 0.42, 0.16], spots: 0, leaves: [0, 2] },
  { high: '#2a1420', low: '#c2502e', sun: '#ff9a5a', power: 2.2, moss: '#6b4a2c', soil: '#241818', cap: '#f0e2cc', gill: '#ff9f6e', leaf: '#a5492c', shell: '#3f4a5a', glow: '#ffb070', night: 0.45, form: [0.55, 0.42, 0, 0.12], spots: 0, leaves: [0, 1] },
  { high: '#a9c4e2', low: '#f7f3f7', sun: '#fff2ea', power: 2.5, moss: '#a9c3b4', soil: '#5a5866', cap: '#3d4fb5', gill: '#e6e4ff', leaf: '#7faec0', shell: '#d9869a', glow: '#ffffff', night: 0, form: [0.36, 0.22, 0, 0.11], spots: 1, leaves: [1, 0] },
  { high: '#06261f', low: '#2c8a5a', sun: '#c8ffb0', power: 1.5, moss: '#2c7a3a', soil: '#14211a', cap: '#ff6f91', gill: '#ffc0dc', leaf: '#3fb06a', shell: '#ffcf70', glow: '#d2ff8a', night: 0.7, form: [0.26, 0.10, 0.12, 0.12], spots: 1, leaves: [0, 2] },
];

export const biomeAt = (level: number): Biome => biomes[((level % biomes.length) + biomes.length) % biomes.length]!;

const starts = ['Am', 'Bel', 'Cor', 'Dew', 'Fen', 'Hy', 'Lum', 'Mor', 'My', 'Nim', 'Or', 'Pel', 'Ros', 'Sel', 'Tam', 'Ul', 'Ver', 'Wis'];
const middles = ['a', 'be', 'cel', 'do', 'i', 'li', 'mo', 'na', 'o', 'phe', 'ri', 'the', 'u', 've'];
const ends = ['cea', 'dra', 'lia', 'mere', 'mora', 'na', 'phora', 'ra', 'ria', 'sia', 'tis', 'via'];
export const nameAt = (level: number): string => {
  const next = random(level * 31 + 977);
  const one = (list: string[]): string => list[Math.floor(next() * list.length)]!;
  return one(starts) + one(middles) + one(ends);
};
