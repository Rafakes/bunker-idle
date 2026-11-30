import { BALANCE, RARITY_MULT, RARITY_ORDER } from '../data/balance';
import { materialById, materialId } from '../data/materials';
import type { Item, ItemSlot, MaterialDef, MaterialFamily, Rarity, StatKey, Tier } from '../data/types';
import { STAT_SCALE } from './items';
import { weightedPick, type Rng } from './rng';

/** Atributo secundário que cada família de material empurra. */
export const FAMILY_STAT: Record<MaterialFamily, StatKey> = {
  metal: 'def',
  tecido: 'hp',
  quimicos: 'heal',
  eletronica: 'speed',
  essencia: 'atk',
};

/** Atributo principal de cada slot. */
export const SLOT_STAT: Record<ItemSlot, StatKey> = {
  arma: 'atk',
  armadura: 'def',
  acessorio: 'hp',
  ferramenta: 'dropBonus',
};

export const MAX_OPTIONAL = 2;

function resolve(ids: string[]): MaterialDef[] {
  return ids.map((id) => {
    const m = materialById(id);
    if (!m) throw new Error(`Material desconhecido: ${id}`);
    return m;
  });
}

/** Pesos de raridade: cada material opcional de tier T multiplica as raridades acima de Comum por (1 + 0,2·T). */
export function rarityWeights(optionalIds: string[] = []): Record<Rarity, number> {
  const boost = resolve(optionalIds).reduce((m, mat) => m * (1 + 0.2 * mat.tier), 1);
  const w = { ...BALANCE.synth.rarityWeights } as Record<Rarity, number>;
  for (const r of RARITY_ORDER) if (r !== 'comum') w[r] *= boost;
  return w;
}

/** Probabilidades em % (para mostrar sempre ao jogador). */
export function rarityChances(optionalIds: string[] = []): Record<Rarity, number> {
  const w = rarityWeights(optionalIds);
  const total = Object.values(w).reduce((s, n) => s + n, 0);
  return Object.fromEntries(RARITY_ORDER.map((r) => [r, (w[r] / total) * 100])) as Record<Rarity, number>;
}

export interface SynthResult {
  item: Item;
  pityCounter: number;
}

/**
 * Síntese: consome materiais e gera um item aleatório do slot escolhido.
 * - tier médio dos materiais obrigatórios → nível
 * - família mais usada → atributo secundário
 * - opcionais → mais chance de raridade alta
 * - pity: após N sínteses sem Épico+, garante Épico
 */
export function synthesize(
  slot: ItemSlot,
  requiredIds: string[],
  optionalIds: string[],
  pityCounter: number,
  rng: Rng,
): SynthResult {
  if (requiredIds.length !== BALANCE.synth.materialsRequired) {
    throw new Error(`Precisa de ${BALANCE.synth.materialsRequired} materiais`);
  }
  if (optionalIds.length > MAX_OPTIONAL) throw new Error(`Máximo ${MAX_OPTIONAL} opcionais`);
  const mats = resolve(requiredIds);

  const avgTier = mats.reduce((s, m) => s + m.tier, 0) / mats.length;
  const level = Math.max(1, Math.round(avgTier * 10));

  let rarity: Rarity = weightedPick(rarityWeights(optionalIds), rng);
  const isEpicPlus = RARITY_ORDER.indexOf(rarity) >= RARITY_ORDER.indexOf('epico');
  let nextPity = isEpicPlus ? 0 : pityCounter + 1;
  if (!isEpicPlus && nextPity >= BALANCE.synth.pityEpicAfter) {
    rarity = 'epico';
    nextPity = 0;
  }

  const counts = new Map<MaterialFamily, number>();
  mats.forEach((m) => counts.set(m.family, (counts.get(m.family) ?? 0) + 1));
  const mainFamily = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];

  const mult = RARITY_MULT[rarity];
  const roll = (key: StatKey, share: number, spread: number) =>
    Math.max(1, Math.round(level * STAT_SCALE[key] * share * mult * (1 - spread + rng() * spread * 2)));

  const stats: Item['stats'] = {};
  const primary = SLOT_STAT[slot];
  stats[primary] = roll(primary, 1, 0.1);
  const secondary = FAMILY_STAT[mainFamily];
  stats[secondary] = (stats[secondary] ?? 0) + roll(secondary, 0.5, 0.2);

  return {
    item: { uid: Math.floor(rng() * 1e12).toString(36), slot, rarity, level, stats },
    pityCounter: nextPity,
  };
}

/** Pré-visualização: que atributos o item pode ter com estes materiais. */
export function previewStats(slot: ItemSlot, requiredIds: string[]) {
  if (requiredIds.length === 0) return null;
  const mats = resolve(requiredIds);
  const counts = new Map<MaterialFamily, number>();
  mats.forEach((m) => counts.set(m.family, (counts.get(m.family) ?? 0) + 1));
  const mainFamily = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const level = Math.max(1, Math.round((mats.reduce((s, m) => s + m.tier, 0) / mats.length) * 10));
  return { level, primary: SLOT_STAT[slot], secondary: FAMILY_STAT[mainFamily] };
}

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
