/**
 * Síntese com receitas (plantas).
 * - A receita define o item, os materiais e o ouro.
 * - Catalisadores (Essência, até 2) aumentam a chance de raridade alta.
 * - A sorte decide a raridade e o valor dentro de faixas mostradas antes.
 * - Pity: após N sínteses sem Épico+, a próxima é Épico garantido.
 */
import { BALANCE, RARITY_MULT, RARITY_ORDER } from '../data/balance';
import { materialById, materialId } from '../data/materials';
import { recipeById, type Recipe } from '../data/recipes';
import type { Item, ItemSlot, Rarity, StatKey, Tier } from '../data/types';
import { STAT_SCALE } from './items';
import { weightedPick, type Rng } from './rng';
import { killGold } from './drops';
import { craftTier, itemCap, needText } from './camp';

/** Atributo principal de cada tipo de item. */
export const SLOT_STAT: Record<ItemSlot, StatKey> = {
  arma: 'atk',
  armadura: 'def',
  acessorio: 'hp',
  ferramenta: 'dropBonus',
};

export const MAX_CATALYSTS = 2;
const PRIMARY_SPREAD = 0.1;
const SECONDARY_SHARE = 0.5;
const SECONDARY_SPREAD = 0.2;

export class CraftError extends Error {}

export const itemLevel = (tier: Tier) => tier * 10;

/** Catalisadores válidos: só Essência. Cada um de tier T multiplica as raridades acima de Comum por (1 + 0,2·T). */
export function rarityWeights(catalystIds: string[] = []): Record<Rarity, number> {
  const boost = catalystIds.reduce((m, id) => {
    const mat = materialById(id);
    if (!mat || mat.family !== 'essencia') throw new CraftError('Catalisador tem de ser Essência');
    return m * (1 + 0.2 * mat.tier);
  }, 1);
  const w = { ...BALANCE.synth.rarityWeights } as Record<Rarity, number>;
  for (const r of RARITY_ORDER) if (r !== 'comum') w[r] *= boost;
  return w;
}

/** Probabilidades em % (sempre visíveis ao jogador). */
export function rarityChances(catalystIds: string[] = []): Record<Rarity, number> {
  const w = rarityWeights(catalystIds);
  const total = Object.values(w).reduce((s, n) => s + n, 0);
  return Object.fromEntries(RARITY_ORDER.map((r) => [r, (w[r] / total) * 100])) as Record<Rarity, number>;
}

/** Faixas de atributos possíveis para uma raridade (para mostrar antes de fabricar). */
export function statRange(recipe: Recipe, rarity: Rarity) {
  const level = (recipe.level ?? itemLevel(recipe.tier));
  const mult = RARITY_MULT[rarity];
  const p = SLOT_STAT[recipe.slot];
  const range = (key: StatKey, share: number, spread: number): [number, number] => [
    Math.max(1, Math.round(level * STAT_SCALE[key] * share * mult * (1 - spread))),
    Math.max(1, Math.round(level * STAT_SCALE[key] * share * mult * (1 + spread))),
  ];
  return { primary: p, primaryRange: range(p, 1, PRIMARY_SPREAD), secondary: recipe.secondary, secondaryRange: range(recipe.secondary, SECONDARY_SHARE, SECONDARY_SPREAD) };
}

/** Sorteia o item de uma receita (sem gastar nada). Usado na síntese e nos baús. */
export function rollItem(recipe: Recipe, catalystIds: string[], pityCounter: number, rng: Rng) {
  let rarity: Rarity = weightedPick(rarityWeights(catalystIds), rng);
  const isEpicPlus = RARITY_ORDER.indexOf(rarity) >= RARITY_ORDER.indexOf('epico');
  let nextPity = isEpicPlus ? 0 : pityCounter + 1;
  if (!isEpicPlus && nextPity >= BALANCE.synth.pityEpicAfter) {
    rarity = 'epico';
    nextPity = 0;
  }
  return { item: makeItem(recipe, rarity, recipe.level ?? itemLevel(recipe.tier), rng), pityCounter: nextPity };
}

/** Cria o item de uma receita com raridade e nível dados (síntese, baús, fusão). */
export function makeItem(recipe: Recipe, rarity: Rarity, level: number, rng: Rng): Item {
  const mult = RARITY_MULT[rarity];
  const roll = (key: StatKey, share: number, spread: number) =>
    Math.max(1, Math.round(level * STAT_SCALE[key] * share * mult * (1 - spread + rng() * spread * 2)));

  const stats: Item['stats'] = {};
  const primary = SLOT_STAT[recipe.slot];
  stats[primary] = roll(primary, 1, PRIMARY_SPREAD);
  stats[recipe.secondary] = (stats[recipe.secondary] ?? 0) + roll(recipe.secondary, SECONDARY_SHARE, SECONDARY_SPREAD);

  return {
    uid: Math.floor(rng() * 1e12).toString(36),
    slot: recipe.slot,
    rarity,
    level,
    stats,
    recipeId: recipe.id,
    name: recipe.name,
    plus: 0,
  };
}

export interface CraftCheck {
  ok: boolean;
  known: boolean;
  missing: { id: string; need: number; have: number }[];
  goldMissing: number;
  /** Oficina não chega ao tier da receita: texto do que falta */
  locked: string;
}

type CampLike = Parameters<typeof needText>[0];

interface CraftState {
  gold: number;
  materials: Record<string, number>;
  blueprints: string[];
  /** Base (ausente em testes antigos: sem trava de Oficina) */
  camp?: CampLike['camp'];
  maxZone?: number;
}

/** O que falta para fabricar (para a interface explicar porque o botão está desligado). */
export function checkCraft(state: CraftState, recipe: Recipe, catalystIds: string[] = []): CraftCheck {
  const need: Record<string, number> = { ...recipe.cost };
  for (const id of catalystIds) need[id] = (need[id] ?? 0) + 1;
  const missing = Object.entries(need)
    .map(([id, n]) => ({ id, need: n, have: state.materials[id] ?? 0 }))
    .filter((m) => m.have < m.need);
  const goldMissing = Math.max(0, recipe.gold - state.gold);
  const known = state.blueprints.includes(recipe.id);
  const locked = state.camp && recipe.tier > craftTier(state as CampLike) ? needText(state as CampLike, 'oficina', recipe.tier) : '';
  return { ok: known && !locked && missing.length === 0 && goldMissing === 0, known, missing, goldMissing, locked };
}

/** Fabrica: valida, gasta e devolve o item. */
export function craft(state: CraftState & { items: Item[]; pity: number }, recipeId: string, catalystIds: string[], rng: Rng) {
  const recipe = recipeById(recipeId) ?? (() => { throw new CraftError('Receita desconhecida'); })();
  if (catalystIds.length > MAX_CATALYSTS) throw new CraftError(`Máximo ${MAX_CATALYSTS} catalisadores`);
  const check = checkCraft(state, recipe, catalystIds);
  if (!check.known) throw new CraftError('Ainda não tem esta planta');
  if (check.locked) throw new CraftError(check.locked);
  if (state.camp && state.items.length >= itemCap(state as CampLike)) throw new CraftError('Mochila cheia — funda ou desmonte itens, ou suba o Armazém');
  if (check.missing.length) throw new CraftError('Materiais insuficientes');
  if (check.goldMissing) throw new CraftError('Ouro insuficiente');
  rarityWeights(catalystIds); // valida catalisadores

  const res = rollItem(recipe, catalystIds, state.pity, rng);
  for (const [id, n] of Object.entries(recipe.cost)) state.materials[id] -= n;
  for (const id of catalystIds) state.materials[id] -= 1;
  state.gold -= recipe.gold;
  state.items.push(res.item);
  state.pity = res.pityCounter;
  return res.item;
}

// ───────── Refinar ─────────

export const REFINE_INPUT = 3;
export const refineCost = (tier: Tier) => 10 * tier * tier;

/** Refinar: 3 materiais iguais → 1 do tier seguinte (mesma família). */
export function refine(materials: Record<string, number>, id: string, gold: number) {
  const m = materialById(id);
  if (!m || m.tier >= 4) return null;
  const cost = refineCost(m.tier);
  if ((materials[id] ?? 0) < REFINE_INPUT || gold < cost) return null;
  materials[id] -= REFINE_INPUT;
  const out = materialId(m.family, (m.tier + 1) as Tier);
  materials[out] = (materials[out] ?? 0) + 1;
  return { out, cost };
}

/** Quanto de cada material fica guardado ao vender sobras. */
export const SELL_KEEP = 50;

/** Preço de 1 unidade: metade do ouro de uma baixa na zona média do tier (T1 ≈ 4 · T4 ≈ 190). */
export function materialPrice(id: string) {
  const m = materialById(id);
  return m ? Math.max(1, Math.round(killGold(m.tier * 5 - 2) / 2)) : 0;
}

/** O que sai ao vender tudo acima de SELL_KEEP de cada material. */
export function sellPreview(materials: Record<string, number>) {
  let gold = 0;
  let count = 0;
  const sold: Record<string, number> = {};
  for (const [id, have] of Object.entries(materials)) {
    const n = Math.max(0, have - SELL_KEEP);
    if (!n || !materialById(id)) continue;
    sold[id] = n;
    count += n;
    gold += n * materialPrice(id);
  }
  return { gold, count, sold };
}

export function sellExtras(state: { gold: number; materials: Record<string, number> }) {
  const p = sellPreview(state.materials);
  if (!p.count) return null;
  for (const [id, n] of Object.entries(p.sold)) state.materials[id] -= n;
  state.gold += p.gold;
  return p;
}
