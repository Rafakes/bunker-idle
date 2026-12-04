/**
 * Álbum: coleção de heróis, receitas, chefes de capítulo e diários.
 * Cada marco dá um prêmio (uma vez); completar tudo libera a heroína secreta.
 */
import { ALBUM_HEROES, HEROES } from '../data/heroes';
import { RECIPES } from '../data/recipes';
import { CHAPTERS, chaptersDone } from '../data/campaign';
import type { ChestTier } from '../data/types';
import { zoneGold } from './drops';
import { CHEST_CAP, totalChests } from './progress';
import { addHero, isRecruited } from './roster';
import type { GameState } from './state';

export type AlbumCat = 'heroes' | 'recipes' | 'bosses' | 'diaries';

export const ALBUM_CATS: { id: AlbumCat; label: string; icon: string }[] = [
  { id: 'heroes', label: 'Heróis', icon: '🧑‍🚀' },
  { id: 'recipes', label: 'Receitas', icon: '📜' },
  { id: 'bosses', label: 'Chefes', icon: '👑' },
  { id: 'diaries', label: 'Diários', icon: '📖' },
];

export const SECRET_HERO = HEROES.find((h) => h.secret)!.id;

export interface AlbumReward {
  chest?: ChestTier;
  heroChests?: number;
  recipeChests?: number;
  /** ouro que cresce com a zona mais longe */
  gold?: boolean;
  /** libera a heroína secreta */
  secret?: boolean;
}

export interface Milestone {
  id: string;
  cat: AlbumCat | 'all';
  need: number;
  reward: AlbumReward;
}

export const MILESTONES: Milestone[] = [
  { id: 'h3', cat: 'heroes', need: 3, reward: { chest: 'ferro' } },
  { id: 'h5', cat: 'heroes', need: 5, reward: { recipeChests: 1 } },
  { id: 'h8', cat: 'heroes', need: 8, reward: { chest: 'ouro' } },
  { id: 'h11', cat: 'heroes', need: 11, reward: { heroChests: 1 } },
  { id: 'h14', cat: 'heroes', need: 14, reward: { chest: 'ouro', gold: true } },
  { id: 'r8', cat: 'recipes', need: 8, reward: { chest: 'ferro' } },
  { id: 'r12', cat: 'recipes', need: 12, reward: { chest: 'ouro' } },
  { id: 'r16', cat: 'recipes', need: 16, reward: { heroChests: 1 } },
  { id: 'r20', cat: 'recipes', need: 20, reward: { chest: 'ouro', gold: true } },
  { id: 'b2', cat: 'bosses', need: 2, reward: { chest: 'ferro' } },
  { id: 'b4', cat: 'bosses', need: 4, reward: { chest: 'ouro' } },
  { id: 'b6', cat: 'bosses', need: 6, reward: { heroChests: 1, gold: true } },
  { id: 'd2', cat: 'diaries', need: 2, reward: { recipeChests: 1 } },
  { id: 'd4', cat: 'diaries', need: 4, reward: { chest: 'ouro' } },
  { id: 'd6', cat: 'diaries', need: 6, reward: { heroChests: 1, gold: true } },
  { id: 'all', cat: 'all', need: 1, reward: { secret: true } },
];

export const albumTotal = (cat: AlbumCat) =>
  cat === 'heroes' ? ALBUM_HEROES.length : cat === 'recipes' ? RECIPES.length : CHAPTERS.length;

export function albumCount(s: Pick<GameState, 'recruited' | 'blueprints' | 'maxZone' | 'lore'>, cat: AlbumCat) {
  if (cat === 'heroes') return ALBUM_HEROES.filter((h) => s.recruited.includes(h.id)).length;
  if (cat === 'recipes') return RECIPES.filter((r) => s.blueprints.includes(r.id)).length;
  if (cat === 'bosses') return chaptersDone(s.maxZone);
  return (s.lore ?? []).length;
}

export const albumComplete = (s: GameState) => ALBUM_CATS.every((c) => albumCount(s, c.id) >= albumTotal(c.id));

const progressOf = (s: GameState, m: Milestone) => (m.cat === 'all' ? (albumComplete(s) ? 1 : 0) : albumCount(s, m.cat));

export const isClaimed = (s: GameState, id: string) => (s.album ?? []).includes(id);
export const milestoneReady = (s: GameState, m: Milestone) => !isClaimed(s, m.id) && progressOf(s, m) >= m.need;
export const albumReady = (s: GameState) => MILESTONES.filter((m) => milestoneReady(s, m));

export const albumGold = (s: Pick<GameState, 'maxZone'>) => zoneGold(s.maxZone, 300, 5000);

export class AlbumError extends Error {}

export function claimAlbum(state: GameState, id: string) {
  const m = MILESTONES.find((x) => x.id === id) ?? (() => { throw new AlbumError('Marco desconhecido'); })();
  if (isClaimed(state, id)) throw new AlbumError('Já recolhido');
  if (progressOf(state, m) < m.need) throw new AlbumError('Ainda falta colecionar');
  const r = m.reward;
  if (r.chest && totalChests(state.chests) + 1 > CHEST_CAP) throw new AlbumError('Depósito de baús cheio — abra alguns');
  if (r.chest) state.chests[r.chest] += 1;
  state.heroChests += r.heroChests ?? 0;
  state.recipeChests += r.recipeChests ?? 0;
  const gold = r.gold ? albumGold(state) : 0;
  state.gold += gold;
  if (r.secret && !isRecruited(state, SECRET_HERO)) addHero(state, SECRET_HERO);
  (state.album ??= []).push(id);
  return { id, gold, reward: r };
}
