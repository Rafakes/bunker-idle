/** Prêmios da campanha: chefe de capítulo e diários dos Bunkers. */
import { CHAPTERS } from '../data/campaign';
import { zoneGold } from './drops';
import { CHEST_CAP, totalChests, type Chests } from './progress';

export interface ChapterReward {
  gold: number;
  recipeChests: number;
  heroChests: number;
  ouro: number;
}

/** Prêmio por vencer o chefe do capítulo n (o último dá também um baú de herói). */
export function chapterReward(n: number): ChapterReward {
  const ch = CHAPTERS[n - 1];
  // Capítulos 1–2 só dão ouro: baús ali aceleravam demais o começo (ver pacing)
  const big = n >= 3;
  return { gold: big ? zoneGold(ch.last + 1, 150, 3000 * n) : zoneGold(ch.last + 1, 40, 500 * n), recipeChests: big ? 1 : 0, heroChests: n === CHAPTERS.length ? 1 : 0, ouro: big ? 1 : 0 };
}

export function grantChapter(state: { gold: number; recipeChests: number; heroChests: number; chests: Chests }, n: number) {
  const r = chapterReward(n);
  state.gold += r.gold;
  state.recipeChests += r.recipeChests;
  state.heroChests += r.heroChests;
  if (totalChests(state.chests) + r.ouro <= CHEST_CAP) state.chests.ouro += r.ouro;
  else state.gold += r.gold * r.ouro; // depósito cheio: troca o baú por ouro
  return r;
}

/** Bunker limpo até o fim: acha o próximo diário que falta, até o capítulo mais longe alcançado. Devolve o capítulo ou null. */
export function findLore(state: { lore?: number[] }, upTo: number) {
  const got = (state.lore ??= []);
  for (let n = 1; n <= Math.min(upTo, CHAPTERS.length); n++) {
    if (got.includes(n)) continue;
    got.push(n);
    return n;
  }
  return null;
}
