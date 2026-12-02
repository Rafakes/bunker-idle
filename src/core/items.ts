import { RARITY_MULT } from '../data/balance';
import { FAMILIES, materialId } from '../data/materials';
import type { Item, ItemSlot, ItemStats, StatKey, Tier } from '../data/types';
import type { Rng } from './rng';

export const SLOTS: ItemSlot[] = ['arma', 'armadura', 'acessorio', 'ferramenta'];

export const SLOT_LABEL: Record<ItemSlot, string> = {
  arma: 'Arma', armadura: 'Armadura', acessorio: 'Acessório', ferramenta: 'Ferramenta',
};
export const SLOT_ICON: Record<ItemSlot, string> = { arma: '🗡️', armadura: '🦺', acessorio: '💍', ferramenta: '🔧' };

export const STAT_LABEL: Record<StatKey, string> = {
  atk: '⚔️ Ataque', def: '🛡️ Defesa', hp: '❤️ Vida', speed: '💨 Velocidade %', heal: '💚 Regeneração', dropBonus: '🎒 Bônus de profissão %',
};

/** Quanto "vale" cada ponto de atributo (para comparar itens e calcular o Poder). */
const STAT_WEIGHT: Record<StatKey, number> = { atk: 10, def: 6, hp: 1, speed: 8, heal: 12, dropBonus: 3 };

/** Escala por atributo usada na síntese (pontos por nível do item). */
export const STAT_SCALE: Record<StatKey, number> = { atk: 0.8, def: 1, hp: 8, speed: 0.5, heal: 0.3, dropBonus: 1 };

export interface Inventory {
  items: Item[];
  /** heroId → slot → uid do item */
  equipment: Record<string, Partial<Record<ItemSlot, string>>>;
}

/** Atributos com o aprimoramento aplicado (+10% dos base por cada +). */
export function itemStats(item: Item): ItemStats {
  const mult = 1 + 0.1 * (item.plus ?? 0);
  return Object.fromEntries((Object.entries(item.stats) as [StatKey, number][]).map(([k, v]) => [k, Math.round(v * mult)]));
}

export function itemScore(item: Item) {
  return Math.round(
    (Object.entries(itemStats(item)) as [StatKey, number][]).reduce((s, [k, v]) => s + v * STAT_WEIGHT[k], 0),
  );
}

export function itemTier(item: Item): Tier {
  return Math.min(4, Math.max(1, Math.round(item.level / 10))) as Tier;
}

export function findItem(inv: Inventory, uid: string) {
  return inv.items.find((i) => i.uid === uid);
}

/** Quem tem este item equipado (ou undefined). */
export function equippedBy(inv: Inventory, uid: string): string | undefined {
  return Object.entries(inv.equipment).find(([, slots]) => Object.values(slots).includes(uid))?.[0];
}

export function heroItems(inv: Inventory, heroId: string): Item[] {
  return Object.values(inv.equipment[heroId] ?? {})
    .map((uid) => uid && findItem(inv, uid))
    .filter((i): i is Item => !!i);
}

/** Soma dos atributos de todos os itens equipados num herói. */
export function heroBonus(inv: Inventory, heroId: string): ItemStats {
  const total: ItemStats = {};
  for (const item of heroItems(inv, heroId)) {
    for (const [k, v] of Object.entries(itemStats(item)) as [StatKey, number][]) total[k] = (total[k] ?? 0) + v;
  }
  return total;
}

export function equip(inv: Inventory, heroId: string, uid: string): boolean {
  const item = findItem(inv, uid);
  if (!item) return false;
  const owner = equippedBy(inv, uid);
  if (owner) delete inv.equipment[owner][item.slot]; // tira de quem tinha
  (inv.equipment[heroId] ??= {})[item.slot] = uid;
  return true;
}

export function unequip(inv: Inventory, heroId: string, slot: ItemSlot) {
  if (inv.equipment[heroId]) delete inv.equipment[heroId][slot];
}

/**
 * Equipa o melhor item de cada slot em cada herói da equipe (na ordem dela).
 * Heróis no banco não lutam, então os itens deles também entram na escolha.
 */
export function autoEquip(inv: Inventory, heroIds: string[]) {
  for (const heroId of Object.keys(inv.equipment)) for (const slot of SLOTS) unequip(inv, heroId, slot);
  for (const slot of SLOTS) {
    const free = inv.items
      .filter((i) => i.slot === slot && !equippedBy(inv, i.uid))
      .sort((a, b) => itemScore(b) - itemScore(a));
    heroIds.forEach((heroId, idx) => {
      if (free[idx]) equip(inv, heroId, free[idx].uid);
    });
  }
}

/**
 * Sobras: itens fora de uso que nunca vão servir — por espaço, fica com os 5 melhores de cada
 * tipo (equipe cheia) e com os equipados. Não conta itens aprimorados nem épicos/lendários.
 */
export function extraItems(inv: Inventory, keep = 5): Item[] {
  const out: Item[] = [];
  for (const slot of SLOTS) {
    const all = inv.items.filter((i) => i.slot === slot).sort((a, b) => itemScore(b) - itemScore(a));
    all.slice(keep).forEach((i) => {
      if (!equippedBy(inv, i.uid) && !(i.plus ?? 0) && i.rarity !== 'epico' && i.rarity !== 'lendario') out.push(i);
    });
  }
  return out;
}

/** Desmontar: devolve ouro e materiais do tier do item. Não desmonta itens equipados. */
export function dismantle(inv: Inventory, uid: string, rng: Rng) {
  const item = findItem(inv, uid);
  if (!item || equippedBy(inv, uid)) return null;
  inv.items = inv.items.filter((i) => i.uid !== uid);
  const mult = RARITY_MULT[item.rarity];
  const gold = Math.round(item.level * 5 * mult);
  const materials: Record<string, number> = {};
  const count = 1 + Math.floor(mult);
  for (let n = 0; n < count; n++) {
    const id = materialId(FAMILIES[Math.floor(rng() * FAMILIES.length)], itemTier(item));
    materials[id] = (materials[id] ?? 0) + 1;
  }
  return { gold, materials };
}
