import { BALANCE } from '../data/balance';
import { PROFESSION_FAMILY } from '../data/heroes';
import { FAMILIES, materialId } from '../data/materials';
import type { HeroDef, MaterialFamily, Tier } from '../data/types';
import { weightedPick, type Rng } from './rng';

export type KillKind = 'common' | 'boss' | 'anomalous';

export interface KillLoot {
  gold: number;
  materials: Record<string, number>;
  bunkerKey: boolean;
}

export function tierForZone(zone: number): Tier {
  return Math.min(4, 1 + Math.floor((zone - 1) / 5)) as Tier;
}

/** Pesos das famílias de material conforme as profissões da equipe. */
export function familyWeights(team: HeroDef[]): Record<MaterialFamily, number> {
  const w = Object.fromEntries(FAMILIES.map((f) => [f, 1])) as Record<MaterialFamily, number>;
  for (const hero of team) {
    const fam = PROFESSION_FAMILY[hero.profession];
    if (fam !== 'ouro') w[fam] += BALANCE.professionBonus;
  }
  return w;
}

export function goldMultiplier(team: HeroDef[]): number {
  return 1 + team.filter((h) => h.profession === 'saqueador').length * BALANCE.professionBonus;
}

export function rollKill(team: HeroDef[], zone: number, kind: KillKind, rng: Rng): KillLoot {
  const loot: KillLoot = { gold: 0, materials: {}, bunkerKey: false };
  const kindMult = kind === 'boss' ? 10 : kind === 'anomalous' ? 4 : 1;

  loot.gold = Math.round(BALANCE.goldPerKill * zone * kindMult * goldMultiplier(team));

  const drops = kind === 'common' ? (rng() < BALANCE.baseMaterialDropChance ? 1 : 0) : kindMult;
  const weights = familyWeights(team);
  for (let i = 0; i < drops; i++) {
    const family = weightedPick(weights, rng);
    const id = materialId(family, tierForZone(zone));
    loot.materials[id] = (loot.materials[id] ?? 0) + 1;
  }

  loot.bunkerKey = rng() < BALANCE.bunkerKey[kind];
  return loot;
}
