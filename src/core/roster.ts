/**
 * Heróis: escolha inicial, baús de herói, fragmentos, promoção (★) e vagas na equipe.
 * - Começa com 1 herói aleatório (baú inicial). Os outros vêm de baús de herói.
 * - Herói repetido no baú vira fragmentos desse herói, pedidos na promoção ★.
 * - Cada ★ aumenta o nível máximo em 20 e dá +10% de ataque e vida.
 */
import { needText, rankCap, teamSlots } from './camp';
import { insertByClass } from './formation';
import { BALANCE } from '../data/balance';
import { HEROES, STARTER_POOL } from '../data/heroes';
import { materialId } from '../data/materials';
import type { HeroDef, MaterialFamily, Rarity, Tier } from '../data/types';
import type { GameState } from './state';
import { tierForZone } from './drops';
import { weightedPick, type Rng } from './rng';

export const MAX_RANK = 9;
export const RANK_STAT = 0.1;
const RARITY_RANK: Record<Rarity, number> = { comum: 0, incomum: 0, raro: 1, epico: 2, lendario: 3 };

export const levelCap = (rank: number) => 20 * (rank + 1);
export const baseRank = (def: HeroDef) => RARITY_RANK[def.rarity];

export function heroRank(state: Pick<GameState, 'heroes'>, def: HeroDef) {
  return Math.max(baseRank(def), state.heroes[def.id]?.rank ?? 0);
}

export function isRecruited(state: Pick<GameState, 'recruited'>, id: string) {
  return state.recruited.includes(id);
}

/** Vagas na equipe: 3 no começo, 5 depois de chegar à zona 10 (fica para sempre). */
/** Vagas na equipe: vêm do Quartel. */
export const teamSize = (state: Pick<GameState, 'camp'>) => teamSlots(state);

export class RosterError extends Error {}

/** Junta um herói ao bunker (e à equipe, se houver vaga). */
export function addHero(state: GameState, id: string) {
  state.recruited.push(id);
  state.heroes[id] = { level: 1, xp: 0, rank: baseRank(HEROES.find((h) => h.id === id)!) };
  if (state.teamIds.length < teamSize(state)) state.teamIds = insertByClass(state.teamIds, id);
}

/** Baú inicial grátis da conta nova: 1 herói aleatório (Comum ou Incomum). */
export function openStarterChest(state: GameState, rng: Rng): HeroChestResult {
  if (state.recruited.length) throw new RosterError('Já abriu o baú inicial');
  const rarity = weightedPick(BALANCE.heroChest.starterWeights, rng) as Rarity;
  const pool = HEROES.filter((h) => h.rarity === rarity && STARTER_POOL.includes(h.id));
  const def = pool[Math.floor(rng() * pool.length)];
  addHero(state, def.id);
  return { heroId: def.id, isNew: true, fragments: 0 };
}

export interface HeroChestResult {
  heroId: string;
  isNew: boolean;
  fragments: number;
}

/** Abre um baú de herói: herói novo, ou fragmentos se já o tiver. */
export function openHeroChest(state: GameState, rng: Rng): HeroChestResult {
  if (state.heroChests <= 0) throw new RosterError('Não tem baú de herói');
  if (!state.recruited.length) throw new RosterError('Abra o baú inicial antes');
  state.heroChests -= 1;
  const w = BALANCE.heroChest.rarityWeights(state.maxZone);
  const rarity = weightedPick(w as Record<string, number>, rng) as Rarity;
  const pool = HEROES.filter((h) => h.rarity === rarity && !h.secret);
  // Com vaga livre na equipe: sempre um herói novo. Depois, metade das vezes prefere os que faltam.
  const allMissing = HEROES.filter((h) => !h.secret && !isRecruited(state, h.id) && (w as Record<string, number>)[h.rarity] > 0);
  const missing = pool.filter((h) => !isRecruited(state, h.id));
  const slotFree = state.recruited.length < teamSize(state);
  const from = slotFree && allMissing.length ? (missing.length ? missing : allMissing) : missing.length && rng() < 0.5 ? missing : pool;
  const def = from[Math.floor(rng() * from.length)];
  if (!isRecruited(state, def.id)) {
    addHero(state, def.id);
    return { heroId: def.id, isNew: true, fragments: 0 };
  }
  const n = BALANCE.heroChest.dupeFragments[def.rarity] ?? 2;
  state.fragments[def.id] = (state.fragments[def.id] ?? 0) + n;
  return { heroId: def.id, isNew: false, fragments: n };
}

const PROMO_FAMILY: Record<string, MaterialFamily> = {
  mecanico: 'metal', costureiro: 'tecido', farmaceutico: 'quimicos', eletricista: 'eletronica', ocultista: 'essencia', saqueador: 'metal',
};

/** Custo para passar de `rank` para `rank+1`: ouro, materiais (tier da zona ou maior) e fragmentos do herói. */
export function promoteCost(def: HeroDef, rank: number, zone = 1) {
  const tier = Math.min(4, Math.max(1 + Math.floor(rank / 2), tierForZone(zone))) as Tier;
  const fam = PROMO_FAMILY[def.profession];
  const materials: Record<string, number> = { [materialId(fam, tier)]: 10 * (rank + 1) };
  const ess = materialId('essencia', tier);
  materials[ess] = (materials[ess] ?? 0) + 3 * (rank + 1);
  return { gold: Math.round(BALANCE.promote.gold * BALANCE.promote.growth ** rank), materials, fragments: BALANCE.promote.fragmentsPerRank * rank };
}

export function promoteInfo(state: GameState, id: string) {
  const def = HEROES.find((h) => h.id === id);
  if (!def) throw new RosterError('Herói desconhecido');
  const rank = heroRank(state, def);
  const level = state.heroes[id]?.level ?? 1;
  const cost = promoteCost(def, rank, state.zone);
  const missing = Object.entries(cost.materials).filter(([m, n]) => (state.materials[m] ?? 0) < n);
  const frags = state.fragments[id] ?? 0;
  return {
    def, rank, level, cap: levelCap(rank), maxed: rank >= MAX_RANK, atCap: level >= levelCap(rank),
    cost, missing, goldOk: state.gold >= cost.gold, frags, fragsOk: frags >= cost.fragments,
    /** Quartel deixa ir para rank+1? */
    quartelOk: rank + 1 <= rankCap(state),
    /** o que falta no Quartel (vazio se ok) */
    quartelNeed: rank + 1 <= rankCap(state) ? '' : needText(state, 'quartel', rank + 1 <= 1 ? 1 : rank + 2),
  };
}

/** Pode promover agora (no nível máximo e com tudo o que precisa). */
export function canPromote(state: GameState, id: string) {
  if (!isRecruited(state, id)) return false;
  const i = promoteInfo(state, id);
  return i.atCap && !i.maxed && i.quartelOk && i.goldOk && i.fragsOk && !i.missing.length;
}

export function promote(state: GameState, id: string) {
  const i = promoteInfo(state, id);
  if (!isRecruited(state, id)) throw new RosterError('Herói não recrutado');
  if (i.maxed) throw new RosterError('Já tem a ★ máxima');
  if (!i.atCap) throw new RosterError(`Chegue ao nível ${i.cap} primeiro`);
  if (!i.quartelOk) throw new RosterError(i.quartelNeed);
  if (!i.fragsOk) throw new RosterError(`Faltam fragmentos (${i.frags}/${i.cost.fragments}) — vêm de baús de herói`);
  if (!i.goldOk) throw new RosterError('Ouro insuficiente');
  if (i.missing.length) throw new RosterError('Materiais insuficientes');
  state.gold -= i.cost.gold;
  for (const [m, n] of Object.entries(i.cost.materials)) state.materials[m] -= n;
  state.fragments[id] = i.frags - i.cost.fragments;
  state.heroes[id].rank = i.rank + 1;
  return i.rank + 1;
}
