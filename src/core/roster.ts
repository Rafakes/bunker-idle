/**
 * Heróis: promoção (★), nível máximo e recrutamento.
 * Cada ★ aumenta o nível máximo em 20 e dá +10% de ataque e vida.
 */
import { HEROES } from '../data/heroes';
import { materialId } from '../data/materials';
import type { HeroDef, MaterialFamily, Rarity, Tier } from '../data/types';
import type { GameState } from './state';
import { tierForZone } from './drops';

export const MAX_RANK = 9;
export const RANK_STAT = 0.1;
const RARITY_RANK: Record<Rarity, number> = { comum: 0, incomum: 0, raro: 1, epico: 2, lendario: 3 };

export const levelCap = (rank: number) => 20 * (rank + 1);
export const baseRank = (def: HeroDef) => RARITY_RANK[def.rarity];
/** ★ mínima para um herói deste nível (usado ao migrar saves antigos). */
export const rankForLevel = (level: number) => Math.max(0, Math.ceil(level / 20) - 1);

export function heroRank(state: Pick<GameState, 'heroes'>, def: HeroDef) {
  return Math.max(baseRank(def), state.heroes[def.id]?.rank ?? 0);
}

export function isRecruited(state: Pick<GameState, 'recruited'>, id: string) {
  return state.recruited.includes(id);
}

const PROMO_FAMILY: Record<string, MaterialFamily> = {
  mecanico: 'metal', costureiro: 'tecido', farmaceutico: 'quimicos', eletricista: 'eletronica', ocultista: 'essencia', saqueador: 'metal',
};

/** Custo para passar de `rank` para `rank+1`. */
export function promoteCost(def: HeroDef, rank: number, zone = 1) {
  const tier = Math.min(4, Math.max(1 + Math.floor(rank / 2), tierForZone(zone))) as Tier;
  const fam = PROMO_FAMILY[def.profession];
  const cost: Record<string, number> = { [materialId(fam, tier)]: 20 * (rank + 1) };
  const ess = materialId('essencia', tier);
  cost[ess] = (cost[ess] ?? 0) + 5 * (rank + 1);
  return { gold: Math.round(1500 * 3 ** rank), materials: cost };
}

export class RosterError extends Error {}

export function promoteInfo(state: GameState, id: string) {
  const def = HEROES.find((h) => h.id === id);
  if (!def) throw new RosterError('Herói desconhecido');
  const rank = heroRank(state, def);
  const level = state.heroes[id]?.level ?? 1;
  const cost = promoteCost(def, rank, state.zone);
  const missing = Object.entries(cost.materials).filter(([m, n]) => (state.materials[m] ?? 0) < n);
  return { def, rank, level, cap: levelCap(rank), maxed: rank >= MAX_RANK, atCap: level >= levelCap(rank), cost, missing, goldOk: state.gold >= cost.gold };
}

export function promote(state: GameState, id: string) {
  const i = promoteInfo(state, id);
  if (!isRecruited(state, id)) throw new RosterError('Herói não recrutado');
  if (i.maxed) throw new RosterError('Já tem a ★ máxima');
  if (!i.atCap) throw new RosterError(`Chegue ao nível ${i.cap} primeiro`);
  if (!i.goldOk) throw new RosterError('Ouro insuficiente');
  if (i.missing.length) throw new RosterError('Materiais insuficientes');
  state.gold -= i.cost.gold;
  for (const [m, n] of Object.entries(i.cost.materials)) state.materials[m] -= n;
  state.heroes[id].rank = i.rank + 1;
  return i.rank + 1;
}

export function recruit(state: GameState, id: string) {
  const def = HEROES.find((h) => h.id === id);
  if (!def?.recruit) throw new RosterError('Herói desconhecido');
  if (isRecruited(state, id)) throw new RosterError('Já está no bunker');
  if (state.zone < def.recruit.zone) throw new RosterError(`Disponível na zona ${def.recruit.zone}`);
  if (state.gold < def.recruit.gold) throw new RosterError('Ouro insuficiente');
  state.gold -= def.recruit.gold;
  state.recruited.push(id);
  state.heroes[id] ??= { level: 1, xp: 0 };
  return id;
}
