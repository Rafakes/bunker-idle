/**
 * Base (acampamento): construções que dão bônus permanentes. O grande destino do ouro.
 */
import { BALANCE } from '../data/balance';
import { materialId } from '../data/materials';
import type { MaterialFamily, Tier } from '../data/types';
import type { GameState } from './state';
import { tierForZone } from './drops';

export type BuildingId = 'arsenal' | 'enfermaria' | 'radio' | 'deposito';

export interface Building {
  id: BuildingId;
  name: string;
  icon: string;
  max: number;
  baseGold: number;
  growth: number;
  family: MaterialFamily;
  /** Texto do efeito no nível `lv`. */
  effect: (lv: number) => string;
}

export const BUILDINGS: Building[] = [
  { id: 'arsenal', name: 'Arsenal', icon: '🔫', max: 20, baseGold: 5_000, growth: 1.8, family: 'metal', effect: (lv) => `+${lv * 4}% ataque da equipe` },
  { id: 'enfermaria', name: 'Enfermaria', icon: '🏥', max: 20, baseGold: 5_000, growth: 1.8, family: 'quimicos', effect: (lv) => `+${lv * 4}% vida da equipe` },
  { id: 'radio', name: 'Rádio', icon: '📻', max: 10, baseGold: 10_000, growth: 2.2, family: 'eletronica', effect: (lv) => `${(1 + lv * 0.2).toFixed(1).replace('.', ',')}% de zumbis anômalos ✨` },
  { id: 'deposito', name: 'Depósito', icon: '📦', max: 4, baseGold: 20_000, growth: 4, family: 'tecido', effect: (lv) => `${BALANCE.offlineMaxHours + lv * 2}h de limite offline` },
];

export const buildingById = (id: string) => BUILDINGS.find((b) => b.id === id);
export const emptyCamp = (): Record<BuildingId, number> => ({ arsenal: 0, enfermaria: 0, radio: 0, deposito: 0 });

type CampState = Pick<GameState, 'camp'>;
const lv = (s: CampState, id: BuildingId) => s.camp?.[id] ?? 0;

export const campAtk = (s: CampState) => 1 + 0.04 * lv(s, 'arsenal');
export const campHp = (s: CampState) => 1 + 0.04 * lv(s, 'enfermaria');
export const anomalousChance = (s: CampState) => BALANCE.combat.anomalousChance + 0.002 * lv(s, 'radio');
export const offlineHours = (s: CampState) => BALANCE.offlineMaxHours + 2 * lv(s, 'deposito');

/** Material pedido: o tier da zona atual (o que está a cair) ou o do nível, o maior. */
export function buildCost(b: Building, level: number, zone = 1) {
  const tier = Math.min(4, Math.max(1 + Math.floor(level / 5), tierForZone(zone))) as Tier;
  return { gold: Math.round(b.baseGold * b.growth ** level), materials: { [materialId(b.family, tier)]: 10 * (level + 1) } };
}

export class CampError extends Error {}

export function build(state: GameState, id: string) {
  const b = buildingById(id) ?? (() => { throw new CampError('Construção desconhecida'); })();
  const level = lv(state, b.id);
  if (level >= b.max) throw new CampError('Já está no máximo');
  const cost = buildCost(b, level, state.zone);
  if (state.gold < cost.gold) throw new CampError('Ouro insuficiente');
  for (const [m, n] of Object.entries(cost.materials)) if ((state.materials[m] ?? 0) < n) throw new CampError('Materiais insuficientes');
  state.gold -= cost.gold;
  for (const [m, n] of Object.entries(cost.materials)) state.materials[m] -= n;
  state.camp[b.id] = level + 1;
  return level + 1;
}
