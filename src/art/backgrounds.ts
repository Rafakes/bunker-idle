/**
 * Cenários em pixel art gerados por código (360×180), um tema a cada 5 zonas + interior do Bunker.
 * Gerados com seed: a mesma zona tem sempre a mesma cidade.
 */
import { createRng } from '../core/rng';

export const BG_W = 360;
export const BG_H = 180;
export const GROUND_Y = 150;

export type Weather = 'none' | 'snow' | 'embers' | 'spores' | 'ash' | 'dust';

export interface Theme {
  name: string;
  sky: [string, string, string, string];
  moon: string | null;
  far: string;
  near: string;
  window: string;
  ground: string;
  groundTop: string;
  detail: string;
  fog: string | null;
  weather: Weather;
}

export const THEMES: Theme[] = [
  { name: 'Cidade em ruínas', sky: ['#120f22', '#1b1530', '#2a2045', '#3a2a55'], moon: '#f1e6c8', far: '#221a33', near: '#2c2340', window: '#f5b82e', ground: '#2a2533', groundTop: '#3a3346', detail: '#4a4258', fog: null, weather: 'dust' },
  { name: 'Pântano tóxico', sky: ['#0b1510', '#12201a', '#1b3022', '#2a4a2a'], moon: '#d4ff4a', far: '#16261b', near: '#1d3322', window: '#b6e83a', ground: '#243022', groundTop: '#3a5a2a', detail: '#5a7a3a', fog: '#8bd34a', weather: 'spores' },
  { name: 'Inverno nuclear', sky: ['#121a26', '#1a2433', '#2a3a50', '#3a5068'], moon: '#e8f6ff', far: '#22303f', near: '#2b3c4e', window: '#7fd8ff', ground: '#c8d8e8', groundTop: '#eef6ff', detail: '#9ab0c4', fog: null, weather: 'snow' },
  { name: 'Cidade em chamas', sky: ['#1a0a0a', '#2a1010', '#4a1a10', '#6a2a10'], moon: null, far: '#2a1414', near: '#341818', window: '#ff8a3d', ground: '#2e1e1a', groundTop: '#4a2a20', detail: '#6a3a28', fog: '#ff6a3d', weather: 'embers' },
  { name: 'Zona sombria', sky: ['#07050c', '#0d0a14', '#1a1228', '#2a1a3a'], moon: '#c9a6ff', far: '#151024', near: '#1c1530', window: '#9b6bff', ground: '#1a1526', groundTop: '#2a2240', detail: '#3a2e58', fog: '#9b6bff', weather: 'ash' },
  { name: 'Base militar', sky: ['#0e120c', '#161c12', '#232b1b', '#343d26'], moon: '#e8e0b0', far: '#1c2216', near: '#252d1c', window: '#e8d86a', ground: '#2c3022', groundTop: '#454a32', detail: '#5e6444', fog: null, weather: 'dust' },
];

export const themeForZone = (zone: number) => THEMES[Math.floor((zone - 1) / 5) % THEMES.length];

function px(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function newCanvas() {
  const c = document.createElement('canvas');
  c.width = BG_W;
  c.height = BG_H;
  return c;
}

/** Cenário de rua para uma zona. */
export function drawZoneBackground(zone: number): HTMLCanvasElement {
  const t = themeForZone(zone);
  const rng = createRng(zone * 7919);
  const c = newCanvas();
  const ctx = c.getContext('2d')!;

  // Céu em faixas (estilo pixel art)
  const bands = [0, 30, 60, 95];
  bands.forEach((y, i) => px(ctx, t.sky[i], 0, y, BG_W, (bands[i + 1] ?? GROUND_Y) - y));
  // Estrelas
  for (let i = 0; i < 40; i++) px(ctx, rng() < 0.3 ? '#ffffff' : '#8a84a8', rng() * BG_W, rng() * 70);
  // Lua
  if (t.moon) {
    const mx = 40 + rng() * 260;
    const my = 22 + rng() * 10;
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if (x * x + y * y <= 81) px(ctx, t.moon, mx + x, my + y);
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if ((x - 4) ** 2 + (y + 2) ** 2 <= 49 && x * x + y * y <= 81) px(ctx, t.sky[1], mx + x, my + y);
  }

  // Prédios ao longe
  for (let x = -10; x < BG_W; ) {
    const w = 14 + Math.floor(rng() * 22);
    const h = 30 + Math.floor(rng() * 50);
    px(ctx, t.far, x, GROUND_Y - h, w, h);
    // topo partido
    for (let i = 0; i < w; i += 2) if (rng() < 0.35) px(ctx, t.sky[3], x + i, GROUND_Y - h, 2, 1 + Math.floor(rng() * 4));
    x += w + Math.floor(rng() * 4);
  }

  // Prédios da frente com janelas
  for (let x = -6; x < BG_W; ) {
    const w = 22 + Math.floor(rng() * 30);
    const h = 22 + Math.floor(rng() * 40);
    const top = GROUND_Y - h;
    px(ctx, t.near, x, top, w, h);
    px(ctx, t.detail, x, top, w, 1);
    for (let i = 0; i < w; i += 3) if (rng() < 0.3) px(ctx, t.far, x + i, top, 3, 2 + Math.floor(rng() * 5));
    for (let wy = top + 5; wy < GROUND_Y - 8; wy += 7) {
      for (let wx = x + 3; wx < x + w - 4; wx += 6) {
        const r = rng();
        px(ctx, r < 0.12 ? t.window : r < 0.5 ? '#0c0a12' : t.far, wx, wy, 3, 3);
      }
    }
    x += w + 6 + Math.floor(rng() * 18);
  }

  // Névoa
  if (t.fog) {
    ctx.globalAlpha = 0.12;
    px(ctx, t.fog, 0, GROUND_Y - 22, BG_W, 22);
    ctx.globalAlpha = 0.08;
    px(ctx, t.fog, 0, GROUND_Y - 40, BG_W, 18);
    ctx.globalAlpha = 1;
  }

  // Cerca e postes
  for (let x = 4 + Math.floor(rng() * 20); x < BG_W; x += 60 + Math.floor(rng() * 40)) {
    px(ctx, '#0e0b14', x, GROUND_Y - 40, 2, 40);
    px(ctx, '#0e0b14', x - 4, GROUND_Y - 40, 10, 2);
    if (rng() < 0.5) px(ctx, t.window, x + 4, GROUND_Y - 38, 2, 2);
  }
  for (let x = 0; x < BG_W; x += 4) px(ctx, '#15111d', x, GROUND_Y - 10 + (x % 8 === 0 ? 0 : 1), 1, 10);
  px(ctx, '#15111d', 0, GROUND_Y - 9, BG_W, 1);

  drawGround(ctx, t, rng);
  return c;
}

function drawGround(ctx: CanvasRenderingContext2D, t: Theme, rng: () => number) {
  px(ctx, t.ground, 0, GROUND_Y, BG_W, BG_H - GROUND_Y);
  px(ctx, t.groundTop, 0, GROUND_Y, BG_W, 3);
  for (let i = 0; i < 90; i++) px(ctx, t.detail, rng() * BG_W, GROUND_Y + 4 + rng() * 24, 1 + Math.floor(rng() * 3), 1);
  // Entulho
  for (let i = 0; i < 8; i++) {
    const x = rng() * BG_W;
    px(ctx, t.detail, x, GROUND_Y - 2, 4 + rng() * 6, 2);
    px(ctx, t.groundTop, x + 1, GROUND_Y - 3, 2, 1);
  }
}

/** Interior do Bunker: betão, canos, luzes de alarme e faixas de perigo. */
export function drawBunkerBackground(): HTMLCanvasElement {
  const rng = createRng(4242);
  const c = newCanvas();
  const ctx = c.getContext('2d')!;
  px(ctx, '#2a2a32', 0, 0, BG_W, GROUND_Y);
  // Painéis de betão
  for (let x = 0; x < BG_W; x += 40) {
    px(ctx, '#33333d', x + 1, 10, 38, GROUND_Y - 20);
    px(ctx, '#1e1e25', x, 0, 1, GROUND_Y);
    for (let i = 0; i < 6; i++) px(ctx, '#2a2a33', x + 4 + rng() * 30, 14 + rng() * 110, 2, 1);
  }
  // Canos
  px(ctx, '#4a4f5c', 0, 18, BG_W, 5);
  px(ctx, '#6a7080', 0, 18, BG_W, 1);
  px(ctx, '#3a3f4a', 0, 28, BG_W, 3);
  for (let x = 20; x < BG_W; x += 70) px(ctx, '#2a2e36', x, 16, 4, 9);
  // Luzes vermelhas
  for (let x = 30; x < BG_W; x += 90) {
    ctx.globalAlpha = 0.18;
    for (let r = 14; r > 0; r -= 4) px(ctx, '#ff3b3b', x - r, 40 - r / 2, r * 2, r);
    ctx.globalAlpha = 1;
    px(ctx, '#ff3b3b', x - 2, 38, 4, 3);
  }
  // Porta blindada ao fundo
  px(ctx, '#1c1c22', 150, 60, 60, GROUND_Y - 60);
  px(ctx, '#44464f', 154, 64, 52, GROUND_Y - 64);
  for (let y = 70; y < GROUND_Y; y += 12) px(ctx, '#3a3c44', 154, y, 52, 1);
  px(ctx, '#f5b82e', 176, 98, 8, 8);
  px(ctx, '#1c1c22', 179, 101, 2, 2);
  // Chão com faixas de perigo
  px(ctx, '#22222a', 0, GROUND_Y, BG_W, BG_H - GROUND_Y);
  for (let x = -10; x < BG_W; x += 12) {
    for (let i = 0; i < 6; i++) px(ctx, '#f5b82e', x + i, GROUND_Y + i, 4, 1);
    for (let i = 0; i < 6; i++) px(ctx, '#1a1a1f', x + 6 + i, GROUND_Y + i, 4, 1);
  }
  for (let i = 0; i < 60; i++) px(ctx, '#2e2e38', rng() * BG_W, GROUND_Y + 8 + rng() * 20, 2, 1);
  return c;
}
