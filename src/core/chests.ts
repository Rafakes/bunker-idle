/**
 * Abrir baús (ganhos a jogar — nunca comprados nem vendidos).
 * Madeira < Ferro < Ouro: mais materiais, essência, chance de item e de planta nova.
 */
import { BALANCE } from '../data/balance';
import { FAMILIES, materialId } from '../data/materials';
import { recipeFor } from '../data/recipes';
import type { ChestTier, Item, Tier } from '../data/types';
import { tierForZone, zoneGold } from './drops';
import { SLOTS } from './items';
import { track } from './progress';
import type { Rng } from './rng';
import { grantBlueprint, type GameState } from './state';
import { rollItem } from './synthesis';

export interface ChestRewards {
  tier: ChestTier;
  gold: number;
  materials: Record<string, number>;
  items: Item[];
  blueprint: string | null;
}

const CFG: Record<ChestTier, { mats: [number, number]; gold: number; kills: number; essence: number; item: number; blueprint: number; upTier: number }> = {
  madeira: { mats: [3, 5], gold: 100, kills: 20, essence: 0, item: 0, blueprint: 0.1, upTier: 0 },
  ferro: { mats: [6, 9], gold: 300, kills: 60, essence: 1, item: 0.4, blueprint: 0.25, upTier: 0.15 },
  ouro: { mats: [10, 14], gold: 1000, kills: 200, essence: 2, item: 1, blueprint: 0.6, upTier: 0.35 },
};

export class ChestError extends Error {}

export function openChest(state: GameState, tier: ChestTier, rng: Rng): ChestRewards {
  if ((state.chests[tier] ?? 0) <= 0) throw new ChestError('Não tem esse baú');
  state.chests[tier] -= 1;
  const cfg = CFG[tier];
  const t = tierForZone(state.zone);
  const up = Math.min(4, t + 1) as Tier;

  const materials: Record<string, number> = {};
  const add = (id: string, n = 1) => (materials[id] = (materials[id] ?? 0) + n);
  const count = cfg.mats[0] + Math.floor(rng() * (cfg.mats[1] - cfg.mats[0] + 1));
  for (let i = 0; i < count; i++) add(materialId(FAMILIES[Math.floor(rng() * FAMILIES.length)], rng() < cfg.upTier ? up : t));
  for (let i = 0; i < cfg.essence; i++) add(materialId('essencia', tier === 'ouro' ? up : t));

  const gold = Math.round(zoneGold(state.zone, cfg.kills, cfg.gold * state.zone) * (0.8 + rng() * 0.4));
  const items: Item[] = [];
  if (rng() < cfg.item) {
    const slot = SLOTS[Math.floor(rng() * SLOTS.length)];
    items.push(rollItem(recipeFor(slot, t), tier === 'ouro' ? [materialId('essencia', t)] : [], 0, rng).item);
  }
  const blueprint = rng() < cfg.blueprint ? grantBlueprint(state, tier === 'ouro' ? up : t, rng) : null;

  state.gold += gold;
  for (const [id, n] of Object.entries(materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  state.items.push(...items);
  track(state, 'open');
  return { tier, gold, materials, items, blueprint };
}

export interface RecipeChestResult {
  blueprint: string | null;
  /** quando já conhece tudo o que o baú podia dar */
  consolation: { gold: number; essence: string; upMat?: string } | null;
}

/** Abre um baú de receitas: uma planta nova até o tier da zona (às vezes o seguinte). */
export function openRecipeChest(state: GameState, rng: Rng): RecipeChestResult {
  if (state.recipeChests <= 0) throw new ChestError('Não tem baú de receitas');
  state.recipeChests -= 1;
  const t = tierForZone(state.maxZone);
  const max = Math.min(4, t + (rng() < BALANCE.recipeChest.nextTier ? 1 : 0)) as Tier;
  // Já sabe todas deste tier? Prêmio de consolação: ouro + essência + material do tier seguinte
  // (dar a planta do tier seguinte antecipava itens fortes demais — ver pacing).
  const blueprint = grantBlueprint(state, max, rng);
  track(state, 'open');
  if (blueprint) return { blueprint, consolation: null };
  const essence = materialId('essencia', t);
  const gold = zoneGold(state.zone, 50, 300 * state.zone);
  state.materials[essence] = (state.materials[essence] ?? 0) + 3;
  const up = Math.min(4, t + 1) as Tier;
  const upMat = materialId(FAMILIES[Math.floor(rng() * FAMILIES.length)], up);
  state.materials[upMat] = (state.materials[upMat] ?? 0) + 2;
  state.gold += gold;
  return { blueprint: null, consolation: { gold, essence, upMat } };
}
