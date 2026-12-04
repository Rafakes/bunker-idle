import type { Rarity } from './types';

/** Todas as constantes de balanceamento num só lugar. */
export const BALANCE = {
  wavesPerZone: 10,
  /** no farm depois de perder para o chefe: tenta de novo após estas ondas */
  autoBossAfter: 4,
  zombieHpGrowth: 1.38, // por zona — curva conferida com scripts/pacing.ts
  baseMaterialDropChance: 0.35, // por zumbi
  professionBonus: 0.5, // +50% de peso para a família da profissão
  goldPerKill: 2,
  /** o ouro por zumbi cresce assim por zona (além de ×zona), para o treino acompanhar a vida dos zumbis */
  goldGrowth: 1.15,

  // Meta: ~1 chave por semana (2h ativo + 8h offline por dia). Ver scripts/simulate-keys.ts
  bunkerKey: { common: 0.000004, boss: 0.00008, anomalous: 0.0002, maxStored: 3 },
  /** PP mínimo para entrar no Bunker da zona z: base × growth^z (com isto a equipe limpa ~90% das vezes). */
  bunkerPower: { base: 520, growth: 1.3 },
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

  /** Chance de planta nova direto do Bunker (baú de ferro/ouro). */
  blueprint: { bunkerFerro: 0.35, bunkerOuro: 1 },

  /** Vagas na equipe: 3 no começo, 5 a partir da zona 10. */
  team: { start: 3, full: 5, fullAtZone: 10 },

  /** Baús de herói: chance por chefe/anômalo; raridade sai pelos pesos (épicos só mais tarde). */
  heroChest: {
    boss: 0.02,
    anomalous: 0.01,
    rarityWeights: (maxZone: number) => ({ comum: 50, incomum: 30, raro: 15, epico: maxZone >= 8 ? 5 : 0, lendario: maxZone >= 15 ? 1 : 0 }),
    /** Baú inicial (conta nova). */
    starterWeights: { comum: 75, incomum: 25 },
    dupeFragments: { comum: 5, incomum: 4, raro: 3, epico: 2, lendario: 1 } as Record<Rarity, number>,
  },

  /** Baús de receitas: dão uma planta nova (até o tier da zona, às vezes a seguinte). */
  recipeChest: { boss: 0.2, anomalous: 0.08, nextTier: 0.15 },

  /** Prêmio da 1ª vez que chega a uma zona (garante o ritmo da coleção). */
  zoneRewards: { 2: 'receitas', 3: 'heroi', 4: 'receitas', 6: 'receitas', 7: 'heroi', 9: 'receitas', 11: 'heroi', 12: 'receitas', 14: 'receitas', 15: 'heroi', 16: 'receitas', 18: 'receitas', 20: 'heroi' } as Record<number, 'heroi' | 'receitas'>,

  /** Promoção ★: ouro × crescimento^★ e fragmentos = por★ × ★ atual. */
  promote: { gold: 2000, growth: 3, fragmentsPerRank: 3 },

  combat: {
    zombiesPerWave: 3,
    zombieAtkGrowth: 1.22, // por zona
    waveHpGrowth: 0.03, // +3% por onda dentro da zona
    elementBonus: 1.5,
    heroLevelGrowth: 0.12, // +12% hp/atk por nível
    reviveSeconds: 3,
    boss: { hpMult: 3, atkMult: 1.4 },
    /** chefe que fecha um capítulo (zonas 15, 20 … 30), por cima do de chefe. Nas zonas 5 e 10 é um chefe comum: o azarado travava ali. */
    chapterBoss: { hpMult: 1.3, atkMult: 1.1, fromZone: 15 },
    /** começo mais suave: vida e ataque dos zumbis nas zonas 1 a 4 */
    /** vida base de todos os zumbis (afina o ritmo sem mexer na curva) */
    zombieHpMult: 2,
    // zonas 1–4 mais leves (com zombieHpMult 2): um herói sozinho, sem treinar, passa a zona 1 em ~2–4 min
    earlyHp: [0.18, 0.24, 0.4, 0.6],
    earlyAtk: [0.6, 0.75, 0.9, 1],
    anomalousChance: 0.01,
  },

  xp: {
    perKill: 1, // × (zona + 1)
    toNext: (level: number) => Math.floor(20 * level ** 2),
    trainCost: (level: number) => Math.floor(30 * level ** 2.3),
  },
} as const;

export const RARITY_ORDER: Rarity[] = ['comum', 'incomum', 'raro', 'epico', 'lendario'];
export const RARITY_MULT: Record<Rarity, number> = { comum: 1, incomum: 1.3, raro: 1.7, epico: 2.3, lendario: 3.2 };
