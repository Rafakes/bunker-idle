import { BALANCE, RARITY_MULT, RARITY_ORDER } from '../data/balance';
import { materialById } from '../data/materials';
import type { Item, ItemSlot, MaterialFamily, Rarity } from '../data/types';
import { weightedPick, type Rng } from './rng';

/** Atributo principal que cada família de material empurra. */
const FAMILY_STAT: Record<MaterialFamily, keyof Item['stats']> = {
  metal: 'def',
  tecido: 'hp',
  quimicos: 'heal',
  eletronica: 'speed',
  essencia: 'atk',
};

const SLOT_STAT: Record<ItemSlot, keyof Item['stats']> = {
  arma: 'atk',
  armadura: 'def',
  acessorio: 'hp',
  ferramenta: 'dropBonus',
};

export interface SynthResult {
  item: Item;
  pityCounter: number;
}

/**
 * Síntese: consome materiais e gera um item aleatório do slot escolhido.
 * - tier médio dos materiais → nível
 * - família mais usada → atributo secundário
 * - pity: após N sínteses sem Épico+, garante Épico
 */
export function synthesize(slot: ItemSlot, materialIds: string[], pityCounter: number, rng: Rng): SynthResult {
  if (materialIds.length < BALANCE.synth.materialsRequired) {
    throw new Error(`Precisa de ${BALANCE.synth.materialsRequired} materiais`);
  }
  const mats = materialIds.map((id) => {
    const m = materialById(id);
    if (!m) throw new Error(`Material desconhecido: ${id}`);
    return m;
  });

  const avgTier = mats.reduce((s, m) => s + m.tier, 0) / mats.length;
  const level = Math.max(1, Math.round(avgTier * 10));

  let rarity: Rarity = weightedPick(BALANCE.synth.rarityWeights, rng);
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
  const stats: Item['stats'] = {};
  stats[SLOT_STAT[slot]] = Math.round(level * 2 * mult * (0.9 + rng() * 0.2));
  const secondary = FAMILY_STAT[mainFamily];
  stats[secondary] = (stats[secondary] ?? 0) + Math.round(level * mult * (0.8 + rng() * 0.4));

  return {
    item: { uid: Math.floor(rng() * 1e12).toString(36), slot, rarity, level, stats },
    pityCounter: nextPity,
  };
}
