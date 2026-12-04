/**
 * Fusão: 3 itens do mesmo tipo e da mesma raridade → 1 item da raridade seguinte, com chance.
 * - O resultado fica com o maior nível dos 3 (e a receita, se forem iguais; senão sorteia).
 * - Se falhar, o melhor dos 3 volta (os outros dois somem) e a próxima fusão dessa
 *   raridade ganha +10% de chance ("sorte acumulada"), que zera ao dar certo.
 * - Itens aprimorados (+N) podem entrar, mas o resultado volta a +0.
 */
import { canFuseHere, FUSE_OFICINA, needText } from './camp';
import { RARITY_ORDER } from '../data/balance';
import { materialId } from '../data/materials';
import { recipeById, recipeFor } from '../data/recipes';
import type { Item, Rarity } from '../data/types';
import { equip, equippedBy, itemScore, itemTier, type Inventory } from './items';
import type { Rng } from './rng';
import { makeItem } from './synthesis';

export interface FusionRule {
  chance: number;
  /** ouro por tier² do item */
  gold: number;
  /** essências do tier do item */
  essence: number;
}

export const FUSION: Partial<Record<Rarity, FusionRule>> = {
  comum: { chance: 0.75, gold: 50, essence: 0 },
  incomum: { chance: 0.55, gold: 200, essence: 0 },
  raro: { chance: 0.35, gold: 800, essence: 2 },
  epico: { chance: 0.2, gold: 3000, essence: 3 },
};
export const FUSION_LUCK_STEP = 0.1;

export interface FusionState extends Inventory {
  gold: number;
  materials: Record<string, number>;
  fusionLuck?: Partial<Record<Rarity, number>>;
  /** Base: Fundir pede Oficina Nv2 (ausente em testes antigos) */
  camp?: GameStateLike['camp'];
  maxZone?: number;
}
type GameStateLike = Parameters<typeof needText>[0];

export class FusionError extends Error {}

export const nextRarity = (r: Rarity) => RARITY_ORDER[RARITY_ORDER.indexOf(r) + 1] as Rarity | undefined;

export function fusionChance(state: FusionState, rarity: Rarity) {
  const rule = FUSION[rarity];
  if (!rule) return 0;
  return Math.min(1, rule.chance + FUSION_LUCK_STEP * (state.fusionLuck?.[rarity] ?? 0));
}

/** Custo da fusão (pelo tier do melhor item). */
export function fusionCost(items: Item[]) {
  const best = items.reduce((a, b) => (b.level > a.level ? b : a));
  const t = itemTier(best);
  const rule = FUSION[best.rarity]!;
  return { gold: rule.gold * t * t, essence: rule.essence ? { id: materialId('essencia', t), qty: rule.essence } : null };
}

/** Confere se dá para fundir estes 3 itens; devolve os itens e o custo. */
export function checkFusion(state: FusionState, uids: string[]) {
  if (state.camp && !canFuseHere(state as GameStateLike)) throw new FusionError(needText(state as GameStateLike, 'oficina', FUSE_OFICINA));
  if (uids.length !== 3 || new Set(uids).size !== 3) throw new FusionError('Escolha 3 itens diferentes');
  const items = uids.map((u) => state.items.find((i) => i.uid === u));
  if (items.some((i) => !i)) throw new FusionError('Item não existe');
  const list = items as Item[];
  const { slot, rarity } = list[0];
  if (list.some((i) => i.slot !== slot)) throw new FusionError('Os 3 itens têm de ser do mesmo tipo');
  if (list.some((i) => i.rarity !== rarity)) throw new FusionError('Os 3 itens têm de ser da mesma raridade');
  if (!FUSION[rarity]) throw new FusionError('Lendário já é a raridade máxima');
  const cost = fusionCost(list);
  if (state.gold < cost.gold) throw new FusionError('Ouro insuficiente');
  if (cost.essence && (state.materials[cost.essence.id] ?? 0) < cost.essence.qty) throw new FusionError('Essência insuficiente');
  return { items: list, rarity, cost };
}

/**
 * Escolha automática para um grupo: o melhor (fica se falhar; pode estar equipado) + os 2 piores
 * que estão FORA de uso (para a fusão nunca deixar um herói sem item). Prefere os sem +N.
 */
export function autoPick(state: Inventory, group: Item[]): string[] | null {
  if (group.length < 3) return null;
  const byScore = [...group].sort((a, b) => itemScore(b) - itemScore(a));
  const best = byScore[0];
  const fodder = byScore
    .slice(1)
    .filter((i) => !equippedBy(state, i.uid))
    .sort((a, b) => (a.plus ?? 0) - (b.plus ?? 0) || itemScore(a) - itemScore(b))
    .slice(0, 2);
  return fodder.length === 2 ? [best.uid, ...fodder.map((i) => i.uid)] : null;
}

/** Grupos que dá para fundir agora (tipo + raridade, com o melhor + 2 fora de uso). */
export function fusionGroups(state: Inventory) {
  const groups = new Map<string, Item[]>();
  for (const it of state.items) {
    if (!FUSION[it.rarity]) continue;
    const k = `${it.slot}:${it.rarity}`;
    groups.set(k, [...(groups.get(k) ?? []), it]);
  }
  return [...groups.values()].filter((g) => autoPick(state, g));
}

export interface FusionResult {
  success: boolean;
  from: Rarity;
  chance: number;
  /** item novo (se deu certo) ou o melhor que voltou (se falhou) */
  item: Item;
  gold: number;
}

export function fuse(state: FusionState, uids: string[], rng: Rng): FusionResult {
  const { items, rarity, cost } = checkFusion(state, uids);
  const chance = fusionChance(state, rarity);
  state.gold -= cost.gold;
  if (cost.essence) state.materials[cost.essence.id] -= cost.essence.qty;

  const best = items.reduce((a, b) => (itemScore(b) > itemScore(a) ? b : a));
  // quem estava usando: o novo item vai para quem usava o melhor (ou o primeiro que usava algum)
  const holders = items.map((i) => equippedBy(state, i.uid));
  const holder = equippedBy(state, best.uid) ?? holders.find(Boolean);
  const success = rng() < chance;
  const luck = (state.fusionLuck ??= {});

  const remove = (gone: Item[]) => {
    const ids = new Set(gone.map((i) => i.uid));
    state.items = state.items.filter((i) => !ids.has(i.uid));
    for (const eq of Object.values(state.equipment)) for (const [slot, uid] of Object.entries(eq ?? {})) if (uid && ids.has(uid)) delete (eq as Record<string, string>)[slot];
  };

  if (!success) {
    luck[rarity] = (luck[rarity] ?? 0) + 1;
    remove(items.filter((i) => i !== best));
    return { success, from: rarity, chance, item: best, gold: cost.gold };
  }
  luck[rarity] = 0;
  const level = Math.max(...items.map((i) => i.level));
  const sameRecipe = items.every((i) => i.recipeId === items[0].recipeId) ? items[0].recipeId : items[Math.floor(rng() * 3)].recipeId;
  const recipe = (sameRecipe && recipeById(sameRecipe)) || recipeFor(best.slot, itemTier(best));
  const item = makeItem(recipe, nextRarity(rarity)!, level, rng);
  remove(items);
  state.items.push(item);
  if (holder) equip(state, holder, item.uid);
  return { success, from: rarity, chance, item, gold: cost.gold };
}
