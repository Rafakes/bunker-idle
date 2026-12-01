/**
 * Ícones em pixel art (12×12), desenhados em texto como os heróis.
 * `m`/`M` são a cor principal clara/escura: dá para pintar o mesmo ícone por raridade ou tier.
 */
import type { Rarity } from '../data/types';

type Grid = string[];

const K = '#1a1424';
const BASE: Record<string, string> = {
  k: K, w: '#f1ecff', y: '#f5b82e', Y: '#fff0a8', o: '#c47f12', g: '#4ec46e', G: '#2f8a4a',
  r: '#e5484d', R: '#9c1c2a', s: '#f0c090', e: K, h: '#8a5a2a', p: '#f1dfb0', f: '#ffb02e',
  c: '#4ad8ff', C: '#1c8ac0', n: '#3a3050', b: '#4a8dff',
};

const ICONS: Record<string, { grid: Grid; colors?: Record<string, string> }> = {
  coin: { grid: [
    '...kkkkkk...', '..kyyyyyyk..', '.kyYYyyyyok.', 'kyYyyyyyyyok', 'kyYyykkyyyok', 'kyyyykyyyyok',
    'kyyyykyyyyok', 'kyyyykkyyyok', 'kyyyyyyyyyok', '.kyyyyyyyok.', '..kooooook..', '...kkkkkk...'] },
  gem: { grid: [
    '............', '...kkkkkk...', '..kwwcccCk..', '.kwccccccCk.', 'kkkkkkkkkkkk', 'kcwcccccccCk',
    '.kcwcccccCk.', '..kcccccCk..', '...kcccCk...', '....kccCk...', '.....kCk....', '......k.....'] },
  key: { grid: [
    '..kkkk......', '.kyyyyk.....', 'kyykkyyk....', 'kyk..kyk....', 'kyykkyyk....', '.kyyyyok....',
    '..kkyok.....', '....kyk.....', '....kyykk...', '....kyyok...', '....kyk.....', '....kkk.....'] },
  bolt: { grid: [
    '......kkk...', '.....kyyk...', '....kyyk....', '...kyyk.....', '..kyyykkkk..', '.kYyyyyyyk..',
    '.kkkkyyyk...', '....kyyk....', '...kyyk.....', '..kyyk......', '..kyk.......', '..kk........'],
    colors: { y: '#ffd34a' } },
  heart: { grid: [
    '............', '..kkk..kkk..', '.krwrkkrrrk.', '.krwrrrrrRk.', '.krrrrrrrRk.', '..krrrrrRk..',
    '...krrrRk...', '....krRk....', '.....kk.....'] },
  sword: { grid: [
    '..........kk', '.........kmk', '........kmMk', '.......kmMk.', '......kmMk..', '.k...kmMk...',
    '.kk.kmMk....', '..kkmMk.....', '...kyk......', '..khkkk.....', '.khk..k.....', '.kk.........'] },
  armor: { grid: [
    '..kk....kk..', '.kmmk..kmmk.', 'kmmmkkkkmmmk', 'kmMmmmmmmMmk', 'kmMmmyymmMmk', '.kMmmmmmmMk.',
    '.kMmmmmmmMk.', '.kMmmyymmMk.', '.kMmmmmmmMk.', '.kMMmmmmMMk.', '.kkkkkkkkkk.'] },
  ring: { grid: [
    '....kkkk....', '...kmwmk....', '...kmmMk....', '..kkkkkkkk..', '.kyyooooyyk.', 'kyok....koyk',
    'kyk......kyk', 'kyk......kyk', 'kyok....koyk', '.kyyooooyyk.', '..kkkkkkkk..'] },
  wrench: { grid: [
    '.kk....kk...', 'kmk...kmk...', 'kmMkkkMmk...', '.kmmmmmk....', '..kmMMk.....', '...kmMk.....',
    '....kmMk....', '.....kmMk...', '......kmMk..', '.......kmMk.', '........kmk.', '.........k..'] },
  shield: { grid: [
    '.kkkkkkkkkk.', 'kmmmmmmmmmMk', 'kmwmmmmmmmMk', 'kmwmmmmmmmMk', 'kmmmmmmmmmMk', '.kmmmmmmmMk.',
    '.kmmmmmmmMk.', '..kmmmmmMk..', '...kmmmMk...', '....kmMk....', '.....kk.....'] },
  helmet: { grid: [
    '............', '....kkkk....', '..kkmmmmkk..', '.kmwmmmmmmk.', '.kwmmmmmmMk.', 'kmmmmmmmmMmk',
    'kkkkkkkkkkkk', '.kssssssssk.', '.ksekssseks.', '..kssssssk..', '...kkkkkk...'],
    colors: { m: '#7a9a4a', M: '#4a6a2a', w: '#a8c878' } },
  anvil: { grid: [
    '....f..f....', '.....ff.....', '.kkkkkkkkkk.', 'kmmmmmmmmmMk', '.kkmmmmmMkk.', '...kmmmMk...',
    '...kmmmMk...', '..kkmmmMkk..', '.kmmmmmmmMk.', '.kkkkkkkkkk.'],
    colors: { m: '#aab3c5', M: '#5a6275' } },
  chest: { grid: [
    '............', '..kkkkkkkk..', '.kmmmmmmmmk.', 'kmmmmmmmmmMk', 'knnnnyynnnnk', 'kmmmmykmmmMk',
    'kmmmmmmmmmMk', 'kmmmmmmmmmMk', 'knnnnnnnnnnk', 'kkkkkkkkkkkk'] },
  scroll: { grid: [
    '............', '.kkkkkkkkk..', 'kwppppppppk.', '.kppkkkkpk..', '.kpppppppk..', '.kppkkkkpk..',
    '.kpppppppk..', '.kppkkkpppk.', '.kpppppppppk', '..kkkkkkkkk.'] },
  bunker: { grid: [
    '....kkkk....', '..kkMMMMkk..', '.kMmmmmmmMk.', '.kmmkkkkmmk.', 'kmmkyyyykmmk', 'kmmkykkykmmk',
    'kmmkyyyykmmk', 'kmmkkkkkkmmk', 'kmmmmmmmmmmk', 'kkkkkkkkkkkk'],
    colors: { m: '#7a8290', M: '#4a505c' } },
  house: { grid: [
    '.....kk.....', '....kRRk....', '...kRrrRk...', '..kRrrrrRk..', '.kRrrrrrrRk.', 'kkkkkkkkkkkk',
    '.kyykmmkyyk.', '.kyykmmkyyk.', '.kmmkmmkmmk.', '.kmmkmmkmmk.', '.kkkkkkkkkk.'],
    colors: { m: '#8a7a6a' } },
  skull: { grid: [
    '...kkkkkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kwkkwwkkwk.', '.kwkkwwkkwk.', '.kwwwkkwwwk.',
    '..kwwwwwwk..', '..kwkwkwkk..', '...kkkkkk...'] },
  star: { grid: [
    '.....kk.....', '....kyyk....', '....kyyk....', 'kkkkkyykkkkk', 'kyyyyyyyyyyk', '.kyyyyyyyyk.',
    '..kyyyyyyk..', '..kyyyyyyk..', '.kyyykkyyyk.', '.kyyk..kyyk.', '.kkk....kkk.'] },
  sound: { grid: [
    '............', '.....kk.....', '....kwk..k..', '.kkkwwk.k.k.', '.kwwwwk...k.', '.kwwwwk...k.',
    '.kkkwwk.k.k.', '....kwk..k..', '.....kk.....'] },
  mute: { grid: [
    '............', '.....kk.....', '....kwk.....', '.kkkwwk.r..r', '.kwwwwk..rr.', '.kwwwwk..rr.',
    '.kkkwwk.r..r', '....kwk.....', '.....kk.....'] },
  gear: { grid: [
    '....kkkk....', '.kk.kmmk.kk.', '.kmkkmmkkmk.', '..kmmmmmmk..', 'kkkmmkkmmkkk', 'kmmmk..kmmMk',
    'kmmmk..kmmMk', 'kkkmmkkmMkkk', '..kmmmmMMk..', '.kmkkmMkkmk.', '.kk.kmMk.kk.', '....kkkk....'] },
  cloth: { grid: [
    '............', '..kkkkkkkk..', '.kmmmmmmmMk.', 'kmMMMMMMMMMk', 'kmmmmmmmmmMk', 'kmMMMMMMMMMk',
    'kmmmmmmmmmMk', 'kmMMMMMMMMMk', '.kmmmmmmmMk.', '..kkkkkkkk..'] },
  flask: { grid: [
    '....kkkk....', '....kwwk....', '....kwwk....', '...kwwwwk...', '..kwwwwwwk..', '.kwmmmmmmwk.',
    '.kmmwmmmmmk.', 'kmmmmmmMmmmk', 'kmMmmmmmmmMk', '.kmmmmmmmmk.', '..kkkkkkkk..'],
    colors: { w: '#cfe8f0' } },
  chip: { grid: [
    '..k.k.k.k...', '.kkkkkkkkk..', 'kkmmmmmmmkk.', '.kmMMMMMmk..', 'kkmMyyyMmkk.', '.kmMyyyMmk..',
    'kkmMMMMMmkk.', '.kmmmmmmmk..', 'kkkkkkkkkkk.', '..k.k.k.k...'] },
  crystal: { grid: [
    '.....kk.....', '....kwmk....', '...kwmmMk...', '..kwmmmmMk..', '..kmmmmmMk..', '.kwmmmmmmMk.',
    '.kmmmmmmmMk.', '..kmmmmmMk..', '..kmmmmmMk..', '...kmmmMk...', '....kmMk....', '.....kk.....'] },
  target: { grid: [
    '...kkkkkk...', '..krrrrrrk..', '.krwwwwwwrk.', 'krwrrrrrrwrk', 'krwrkkkkrwrk', 'krwrkwwkrwrk',
    'krwrkwwkrwrk', 'krwrkkkkrwrk', 'krwrrrrrrwrk', '.krwwwwwwrk.', '..krrrrrrk..', '...kkkkkk...'] },
  medal: { grid: [
    '..kk....kk..', '..krk..kbk..', '...krkkbk...', '....krbk....', '...kkkkkk...', '..kyyyyyyk..',
    '.kyyYyyyyok.', '.kyYyyyyyok.', '.kyyyyyyyok.', '..kyyyyyok..', '...kkkkkk...'] },
  lock: { grid: [
    '....kkkk....', '...kmmmmk...', '..kmk..kmk..', '..kmk..kmk..', '.kkkkkkkkkk.', '.kyyyyyyyok.',
    '.kyyykkyyok.', '.kyyykkyyok.', '.kyyyyyyyok.', '.kkkkkkkkkk.'],
    colors: { m: '#9aa3b5' } },
  hammer: { grid: [
    '.kkkkkkk....', 'kmmmmmmMk...', 'kmmmmmmMk...', '.kkkkkkkk...', '....khk.....', '....khk.....',
    '....khk.....', '....khk.....', '....khk.....', '....kkk.....'],
    colors: { m: '#aab3c5', M: '#5a6275' } },
  up: { grid: [
    '.....kk.....', '....kggk....', '...kggggk...', '..kggggggk..', '.kkkggggkkk.', '...kggggk...',
    '...kggggk...', '...kggggk...', '...kkkkkk...'] },
  team: { grid: [
    '..kkk..kkk..', '.kssk.kssk..', '.kssk.kssk..', '..kk...kk...', '.kmmk.kbbk..', 'kmmmmkbbbbk.',
    'kmmmmkbbbbk.', 'kmmmmkbbbbk.', '.kkkk.kkkk..'],
    colors: { m: '#e5484d' } },
};

/** Cores de pintura por raridade e por tier (clara, escura). */
export const RARITY_TINT: Record<Rarity, [string, string]> = {
  comum: ['#c9ccd6', '#7d7d8c'], incomum: ['#6fe08c', '#2f8a4a'], raro: ['#6aa8ff', '#2a5ab8'],
  epico: ['#c98aff', '#7a3ac0'], lendario: ['#ffd36b', '#c47f12'],
};
export const TIER_TINT: Record<number, [string, string]> = {
  1: ['#c8b89a', '#7a6a55'], 2: ['#6fe08c', '#2f8a4a'], 3: ['#6aa8ff', '#2a5ab8'], 4: ['#c98aff', '#7a3ac0'],
};
export const CHEST_TINT: Record<string, [string, string]> = {
  madeira: ['#b07a40', '#6a4520'], ferro: ['#b0b8c8', '#5a6275'], ouro: ['#f5b82e', '#c47f12'],
  heroi: ['#a46cf5', '#5a2aa0'], receitas: ['#4ec46e', '#2a7a40'],
};

const SIZE = 12;
const cache = new Map<string, string>();

function render(name: string, tint?: [string, string]): string {
  const key = `${name}:${tint?.join(',') ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const def = ICONS[name] ?? ICONS.star;
  const pal: Record<string, string> = { ...BASE, m: '#c9ccd6', M: '#7d7d8c', ...def.colors, ...(tint ? { m: tint[0], M: tint[1] } : {}) };
  const scale = 4;
  const c = document.createElement('canvas');
  c.width = c.height = SIZE * scale;
  const ctx = c.getContext('2d')!;
  const top = Math.floor((SIZE - def.grid.length) / 2);
  def.grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.' || !pal[ch]) return;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x * scale, (y + top) * scale, scale, scale);
    }),
  );
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** `<img>` de um ícone. `tint` pinta as partes principais (raridade, tier, tipo de baú). */
export function icon(name: string, size = 20, tint?: [string, string], cls = ''): string {
  return `<img class="px ${cls}" src="${render(name, tint)}" width="${size}" height="${size}" alt="">`;
}

export const SLOT_ICON_NAME: Record<string, string> = { arma: 'sword', armadura: 'armor', acessorio: 'ring', ferramenta: 'wrench' };
export const FAMILY_ICON_NAME: Record<string, string> = { metal: 'gear', tecido: 'cloth', quimicos: 'flask', eletronica: 'chip', essencia: 'crystal' };

/** Ícone de material: forma da família, cor do tier. */
export const materialIcon = (family: string, tier: number, size = 20) => icon(FAMILY_ICON_NAME[family] ?? 'gear', size, TIER_TINT[tier]);
/** Ícone de item/receita: forma do tipo, cor da raridade (item) ou do tier (receita). */
export const slotIcon = (slot: string, tint: [string, string], size = 20) => icon(SLOT_ICON_NAME[slot] ?? 'sword', size, tint);
export const chestIcon = (kind: string, size = 28) => icon('chest', size, CHEST_TINT[kind]);
