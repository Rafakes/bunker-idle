/**
 * Pixel art original do Bunker Idle, desenhada em texto.
 * Cada letra é uma cor da paleta; '.' é transparente. Tudo 16×17 px, virado para a direita.
 * Os heróis partilham um corpo base + um "acessório" por cima; os zumbis partilham
 * um corpo base + detalhes do elemento. Assim é fácil criar novos personagens.
 */
import type { Element } from '../data/types';

export type Grid = string[];
export type Palette = Record<string, string>;

export const W = 16;
export const H = 17;

// ───────────────────────── Heróis ─────────────────────────

const HERO_BODY: Grid = [
  '....kkkkk.......',
  '...khhhhhk......',
  '..khhhhhhhk.....',
  '..khhsssssk.....',
  '..khssssesk.....',
  '..khsssssSk.....',
  '...kSssssk......',
  '...kcccccck.....',
  '..kcccccccck....',
  '..kcCccccCck....',
  '..ksCccccCsk....',
  '..kkCCCCCCkk....',
  '...kppppppk.....',
  '...kppkkppk.....',
  '...kppkkppk.....',
  '...kbbkkbbk.....',
  '...kkkkkkkk.....',
];

/** Pernas do 2º quadro (passo). Substitui as últimas 4 linhas. */
const HERO_LEGS_B: Grid = [
  '...kppkkppk.....',
  '..kppk..kppk....',
  '..kbbk..kbbk....',
  '..kkkk..kkkk....',
];

const BASE_HERO_COLORS: Palette = {
  k: '#1a1420', s: '#f2c29b', S: '#c98f6a', e: '#1a1420', p: '#3b3a52', b: '#2a2230',
  w: '#c3cad6', W: '#5b6170', g: '#9fe8ff', r: '#e5484d', f: '#ff7a2f', F: '#ffe14d',
};

interface HeroArt {
  colors: Palette;
  /** Desenho por cima do corpo (mesmo tamanho); '.' mantém o corpo. */
  overlay: Grid;
}

const blank = (): Grid => Array(H).fill('.'.repeat(W));
function overlay(rows: Record<number, string>): Grid {
  const g = blank();
  for (const [r, line] of Object.entries(rows)) g[Number(r)] = line.padEnd(W, '.');
  return g;
}

export const HERO_ART: Record<string, HeroArt> = {
  // Guarda — capacete de metal e escudo com cristal de gelo
  bruno: {
    colors: { h: '#8a93a6', c: '#4a6a8a', C: '#33495f', a: '#7fd8ff' },
    overlay: overlay({
      3: '..kWWWWWWWk',
      7: '.........kkkkk',
      8: '.........kwawk',
      9: '.........kaaak',
      10: '.........kwawk',
      11: '.........kwawk',
      12: '..........kwk',
      13: '...........k',
    }),
  },
  // Atiradora — boné e espingarda
  lia: {
    colors: { h: '#5a3a24', c: '#6b7a3a', C: '#4f5a2a', a: '#3f4a22', W: '#6a4a2a' },
    overlay: overlay({
      1: '...kaaaaak',
      2: '..kaaaaaaaaak',
      9: '........kwwwwwwk',
      10: '.......kWWWk',
    }),
  },
  // Incendiário — máscara de gás e coquetel em chamas
  tiago: {
    colors: { h: '#1f1a24', c: '#8a2f2f', C: '#5e1f24', a: '#6b7280', W: '#4b5160', g: '#7ab04a' },
    overlay: overlay({
      3: '............F',
      4: '..khWWWWgWk.fFf',
      5: '..khWWWWWWk..f',
      6: '...kWWaWk..kgk',
      7: '..........kgggk',
      8: '..........kgggk',
      9: '..........kkkkk',
    }),
  },
  // Médica — cabelo comprido, bata branca com cruz e kit de primeiros socorros
  ana: {
    colors: { h: '#5a3a7a', c: '#e8e8f0', C: '#b8bccc', p: '#4a4a66' },
    overlay: overlay({
      6: '..kh',
      7: '..kh',
      8: '.......r',
      9: '......rrr',
      10: '.......r..kkkk',
      11: '..........kwrwk',
      12: '..........kkkkk',
    }),
  },
  // Engenheira — óculos de proteção e chave inglesa
  nina: {
    colors: { h: '#d9822b', c: '#2f7a7a', C: '#215656', a: '#f5b82e' },
    overlay: overlay({
      2: '..khhhWggWk',
      6: '...........w.w',
      7: '...........www',
      8: '............w',
      9: '............w',
    }),
  },
  // Vó Dita — coque grisalho, avental verde, caneca de chá
  dita: {
    colors: { h: '#c9c9d2', c: '#4f8a5a', C: '#3a6a44', a: '#e8e8f0', s: '#e6b48f', S: '#b88560' },
    overlay: overlay({
      0: '...kkhhk',
      1: '..khhhhhk',
      9: '...kaaaak..kkk',
      10: '...kaaaak.kwFk',
      11: '..........kwwk',
      12: '...........kk',
    }),
  },
  // Caio — capacete vermelho de bombeiro e machado
  caio: {
    colors: { h: '#c0392b', c: '#d35400', C: '#8e3a10', a: '#f5b82e' },
    overlay: overlay({
      1: '..kkhhhhhkk',
      2: '.khhhhhhhhhk',
      3: '..kaaaaaaak',
      7: '...........kWk',
      8: '..........kWWWk',
      9: '...........kwk',
      10: '...........kwk',
      11: '...........kwk',
    }),
  },
  // Mel — capuz roxo e besta
  mel: {
    colors: { h: '#5b2a86', c: '#3c1f5c', C: '#2a1442', a: '#c084fc', W: '#6a4a2a' },
    overlay: overlay({
      3: '..khhhssssk',
      4: '..khhsssask',
      9: '........kWWWWWWk',
      10: '.......kaWk..W',
    }),
  },
  // Seu Beto — barba, colete laranja, chave grande
  beto: {
    colors: { h: '#6b6b6b', c: '#e67e22', C: '#a85a14', a: '#ffe14d', s: '#d9a07a', S: '#a8714f' },
    overlay: overlay({
      6: '...khhhhk..w.w',
      7: '...kchhhck.www',
      8: '............w',
      9: '..kcaCccaCckw',
    }),
  },
  // Zé — chapéu de palha e pá
  ze: {
    colors: { h: '#d8b25a', c: '#7a5a3a', C: '#5a4028', a: '#4a7a3a' },
    overlay: overlay({
      1: '..kkhhhhhkk',
      2: '.khhhhhhhhhk',
      6: '...........kWk',
      7: '...........kWk',
      8: '..........kwwwk',
      9: '..........kwwwk',
      10: '...........kwk',
    }),
  },
  // Duda — bandana vermelha e pistola
  duda: {
    colors: { h: '#2a1a14', c: '#c0392b', C: '#8e2a20', a: '#e5484d', W: '#3a3a44' },
    overlay: overlay({
      2: '..kaaaaaaak',
      9: '........kwwwwk',
      10: '.......kWWk',
    }),
  },
  // Fênix — cabelo em chamas e fogo na mão
  fenix: {
    colors: { h: '#ff7a2f', c: '#3a1420', C: '#26101a', a: '#ffe14d' },
    overlay: overlay({
      0: '...F.f.F',
      1: '..fFfFfFf',
      2: '..khhhhhhk',
      6: '............F',
      7: '...........fFf',
      8: '............f',
    }),
  },
  // Dra. Aurora (secreta) — cabelo prateado, óculos de laboratório brilhando e frasco de soro
  aurora: {
    colors: { h: '#d8c8ff', c: '#eef0f8', C: '#b8bccc', a: '#9b6bff', g: '#c9a6ff' },
    overlay: overlay({
      3: '..khaaaaak',
      6: '..kh',
      7: '..kh',
      8: '...........kgk',
      9: '..........kgggk',
      10: '..........kkkkk',
    }),
  },
  // Coronel Vaz — boina, medalhas e bastão elétrico
  vaz: {
    colors: { h: '#2f4a2a', c: '#4a5a3a', C: '#334028', a: '#ffe14d', W: '#2a2a34' },
    overlay: overlay({
      1: '..kkhhhhhk',
      2: '.khhhhhhhhk',
      8: '....a.a....kWk',
      6: '...........kgk',
      7: '...........kgk',
      9: '...........kWk',
      10: '...........kWk',
    }),
  },
  // Batedor — capuz e lenço, faca
  rui: {
    colors: { h: '#2f4a2a', c: '#3e5a34', C: '#2b4024', a: '#9ab83a' },
    overlay: overlay({
      3: '..khhhhsssk',
      5: '..khaaaaaak',
      10: '...........kwww',
      11: '...........W',
    }),
  },
};

// ───────────────────────── Zumbis ─────────────────────────

const ZOMBIE_BODY: Grid = [
  '....kkkk........',
  '...khzzzk.......',
  '..khzzzzzk......',
  '..khzzzzzzk.....',
  '..kzzzzzyzk.....',
  '..kzZzzzzzk.....',
  '...kZzzmmk......',
  '...kccccckkkkkk.',
  '..kcCccczzzzzzk.',
  '..kcCcCczzzzzZk.',
  '..kcccCckkkkkkk.',
  '..kkCCCCkk......',
  '...kppppk.......',
  '...kppkpk.......',
  '...kpk.kpk......',
  '...kzk.kzk......',
  '...kkk.kkk......',
];

const ZOMBIE_LEGS_B: Grid = [
  '...kppkpk.......',
  '..kpk...kpk.....',
  '..kzk...kzk.....',
  '..kkk...kkk.....',
];

const BASE_ZOMBIE_COLORS: Palette = { k: '#120e16', m: '#5a1020', p: '#3a3446' };

interface ZombieArt {
  colors: Palette;
  overlay: Grid;
}

export const ZOMBIE_ART: Record<Element, ZombieArt> = {
  // Carbonizado — pele queimada com fissuras de lava
  fogo: {
    colors: { z: '#4a3434', Z: '#2e2020', h: '#1a1010', c: '#5a4030', C: '#3a2a20', y: '#ffb02e', x: '#ff6a3d' },
    overlay: overlay({ 3: '.....x', 5: '.......x', 8: '....x...x', 10: '.....x' }),
  },
  // Gélido — pele azulada e pingentes de gelo
  gelo: {
    colors: { z: '#a8c8e0', Z: '#7a9ab8', h: '#e8f6ff', c: '#4a5a7a', C: '#36425a', y: '#7fd8ff', x: '#e8f6ff' },
    overlay: overlay({ 0: '....x..x', 10: '..........x.x.x', 11: '..........x...x' }),
  },
  // Pútrido — verde, com pústulas tóxicas
  toxico: {
    colors: { z: '#7a9a4a', Z: '#566e32', h: '#3a4a22', c: '#5a5a3a', C: '#3e3e28', y: '#d4ff4a', x: '#b6e83a' },
    overlay: overlay({ 2: '.....x', 5: '....x', 9: '.....x', 10: '..x' }),
  },
  // Faísca — cinzento com faíscas elétricas
  eletrico: {
    colors: { z: '#9a9aa6', Z: '#6e6e7a', h: '#3a3a44', c: '#4a4a6a', C: '#34344a', y: '#ffe14d', x: '#ffe14d' },
    overlay: overlay({ 0: '..x....x', 1: '.x', 7: '...............', 8: '...............x', 12: '.x' }),
  },
  // Sombrio — roxo escuro com névoa
  sombra: {
    colors: { z: '#4a3a6a', Z: '#33284a', h: '#1a1426', c: '#2a2238', C: '#1d1828', y: '#e0b0ff', x: '#9b6bff' },
    overlay: overlay({ 1: '.x', 6: '.x', 11: 'x', 14: '.x........x' }),
  },
};

// ───────────────────────── Montagem ─────────────────────────

function compose(body: Grid, legsB: Grid | null, over: Grid): Grid {
  const base = legsB ? [...body.slice(0, H - legsB.length), ...legsB] : body;
  return base.map((row, r) =>
    [...row.padEnd(W, '.')].map((ch, c) => (over[r][c] && over[r][c] !== '.' ? over[r][c] : ch)).join(''),
  );
}

export function heroFrames(heroId: string): { frames: [Grid, Grid]; palette: Palette } {
  const art = HERO_ART[heroId] ?? HERO_ART.bruno;
  return {
    frames: [compose(HERO_BODY, null, art.overlay), compose(HERO_BODY, HERO_LEGS_B, art.overlay)],
    palette: { ...BASE_HERO_COLORS, ...art.colors },
  };
}

export function zombieFrames(element: Element): { frames: [Grid, Grid]; palette: Palette } {
  const art = ZOMBIE_ART[element];
  return {
    frames: [compose(ZOMBIE_BODY, null, art.overlay), compose(ZOMBIE_BODY, ZOMBIE_LEGS_B, art.overlay)],
    palette: { ...BASE_ZOMBIE_COLORS, ...art.colors },
  };
}

/** Desenha uma grade num canvas (1 px por pixel, ou `scale`). */
export function gridToCanvas(grid: Grid, palette: Palette, scale = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const color = palette[ch];
      if (ch === '.' || !color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  return canvas;
}

const portraitCache = new Map<string, string>();
/** Retrato do herói para os cartões (imagem pixelada). */
export function heroPortrait(heroId: string): string {
  if (!portraitCache.has(heroId)) {
    const { frames, palette } = heroFrames(heroId);
    portraitCache.set(heroId, gridToCanvas(frames[0], palette, 4).toDataURL());
  }
  return portraitCache.get(heroId)!;
}
