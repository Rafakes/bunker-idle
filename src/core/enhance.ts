/**
 * Aprimorar itens: +1 até +10. Cada + soma 10% dos atributos base.
 * Custa ouro e material (gastos mesmo se falhar). Falhar nunca baixa o nível.
 */
import { materialId } from '../data/materials';
import type { Item, ItemSlot, MaterialFamily } from '../data/types';
import { itemTier } from './items';
import type { Rng } from './rng';

export const ENHANCE_MAX = 10;
/** Chance (%) de passar de +N para +N+1, indexado por N. */
const CHANCE = [100, 100, 100, 90, 80, 70, 60, 50, 40, 30];
const FAMILY: Record<ItemSlot, MaterialFamily> = { arma: 'metal', armadura: 'tecido', acessorio: 'essencia', ferramenta: 'eletronica' };

export class EnhanceError extends Error {}

export function enhanceInfo(item: Item) {
  const plus = item.plus ?? 0;
  const tier = itemTier(item);
  return {
    plus,
    maxed: plus >= ENHANCE_MAX,
    chance: CHANCE[Math.min(plus, ENHANCE_MAX - 1)],
    gold: Math.round(50 * tier * tier * (plus + 1) ** 1.7),
    material: materialId(FAMILY[item.slot], tier),
    materialQty: plus + 1,
  };
}

interface EnhanceState {
  gold: number;
  materials: Record<string, number>;
  items: Item[];
}

export function enhance(state: EnhanceState, uid: string, rng: Rng) {
  const item = state.items.find((i) => i.uid === uid) ?? (() => { throw new EnhanceError('Item não existe'); })();
  const info = enhanceInfo(item);
  if (info.maxed) throw new EnhanceError('Já está no máximo');
  if (state.gold < info.gold) throw new EnhanceError('Ouro insuficiente');
  if ((state.materials[info.material] ?? 0) < info.materialQty) throw new EnhanceError('Material insuficiente');
  state.gold -= info.gold;
  state.materials[info.material] -= info.materialQty;
  const success = rng() * 100 < info.chance;
  if (success) item.plus = info.plus + 1;
  return { success, plus: item.plus ?? 0 };
}
