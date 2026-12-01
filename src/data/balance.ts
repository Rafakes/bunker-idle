import type { Rarity } from './types';

/** Todas as constantes de balanceamento num só lugar. */
export const BALANCE = {
  wavesPerZone: 10,
  zombieHpGrowth: 1.18, // por zona
  baseMaterialDropChance: 0.35, // por zumbi
  professionBonus: 0.5, // +50% de peso para a família da profissão
  goldPerKill: 3,

  // Meta: ~1 chave por semana (2h ativo + 8h offline por dia). Ver scripts/simulate-keys.ts
  bunkerKey: { common: 0.000004, boss: 0.00008, anomalous: 0.0002, maxStored: 3 },
  bunkerFreePerDay: 1,

  offlineMaxHours: 8,
  /** Offline rende só esta fração do ouro (jogar ativo compensa mais). */
  offlineGoldRate: 0.5,

  synth: {
    rarityWeights: { comum: 60, incomum: 25, raro: 11, epico: 3.5, lendario: 0.5 } as Record<Rarity, number>,
    pityEpicAfter: 50,
    materialsRequired: 5,
  },

  market: { feePercent: 10 },

  /** Baús que caem em combate: chefe dá sempre um (madeira ou ferro); anômalo às vezes. */
  chestDrop: { bossFerro: 0.3, anomalous: 0.5 },

  /** Chance de cair uma planta nova (receita) — só de inimigos fortes. */
  blueprint: { boss: 0.25, anomalous: 0.05, bunkerFerro: 0.35, bunkerOuro: 1 },

  combat: {
    zombiesPerWave: 3,
    zombieAtkGrowth: 1.12, // por zona
    waveHpGrowth: 0.03, // +3% por onda dentro da zona
    elementBonus: 1.5,
    heroLevelGrowth: 0.12, // +12% hp/atk por nível
    reviveSeconds: 3,
    boss: { hpMult: 8, atkMult: 2 },
    anomalousChance: 0.01,
  },

  xp: {
    perKill: 2, // × zona
    toNext: (level: number) => Math.floor(15 * level ** 1.5),
    trainCost: (level: number) => Math.floor(25 * level ** 2.2),
  },
} as const;

export const RARITY_ORDER: Rarity[] = ['comum', 'incomum', 'raro', 'epico', 'lendario'];
export const RARITY_MULT: Record<Rarity, number> = { comum: 1, incomum: 1.3, raro: 1.7, epico: 2.3, lendario: 3.2 };
