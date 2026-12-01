// src/data/balance.ts
var BALANCE = {
  wavesPerZone: 10,
  zombieHpGrowth: 1.18,
  // por zona
  baseMaterialDropChance: 0.35,
  // por zumbi
  professionBonus: 0.5,
  // +50% de peso para a família da profissão
  goldPerKill: 3,
  // Meta: ~1 chave por semana (2h ativo + 8h offline por dia). Ver scripts/simulate-keys.ts
  bunkerKey: { common: 4e-6, boss: 8e-5, anomalous: 2e-4, maxStored: 3 },
  bunkerFreePerDay: 1,
  offlineMaxHours: 8,
  synth: {
    rarityWeights: { comum: 60, incomum: 25, raro: 11, epico: 3.5, lendario: 0.5 },
    pityEpicAfter: 50,
    materialsRequired: 5
  },
  market: { feePercent: 10 },
  combat: {
    zombiesPerWave: 3,
    zombieAtkGrowth: 1.12,
    // por zona
    waveHpGrowth: 0.03,
    // +3% por onda dentro da zona
    elementBonus: 1.5,
    heroLevelGrowth: 0.12,
    // +12% hp/atk por nível
    reviveSeconds: 3,
    boss: { hpMult: 8, atkMult: 2 },
    anomalousChance: 0.01
  },
  xp: {
    perKill: 2,
    // × zona
    toNext: (level) => Math.floor(15 * level ** 1.5),
    trainCost: (level) => Math.floor(40 * level ** 1.6)
  }
};
var RARITY_ORDER = ["comum", "incomum", "raro", "epico", "lendario"];
var RARITY_MULT = { comum: 1, incomum: 1.3, raro: 1.7, epico: 2.3, lendario: 3.2 };

// src/data/materials.ts
var NAMES = {
  metal: ["Sucata", "Pe\xE7as", "Liga Leve", "Tit\xE2nio"],
  tecido: ["Trapos", "Couro", "Kevlar", "Nanofibra"],
  quimicos: ["\xC1lcool", "Ervas Mutantes", "Soro", "Ant\xEDdoto Raro"],
  eletronica: ["Fios", "Circuitos", "Baterias", "N\xFAcleo de Energia"],
  essencia: ["Res\xEDduo M\xE1gico", "Ess\xEAncia Fraca", "Ess\xEAncia Pura", "Cristal Mutante"]
};
var FAMILIES = Object.keys(NAMES);
var MATERIALS = FAMILIES.flatMap(
  (family) => NAMES[family].map((name, i) => ({ id: `${family}_t${i + 1}`, name, family, tier: i + 1 }))
);
var materialId = (family, tier) => `${family}_t${tier}`;
var materialById = (id) => MATERIALS.find((m) => m.id === id);

// src/data/zombies.ts
var ZOMBIES = [
  { id: "carbonizado", name: "Carbonizado", element: "fogo", magic: "Explode ao morrer", hp: 60, atk: 6 },
  { id: "gelido", name: "G\xE9lido", element: "gelo", magic: "Diminui o ataque dos her\xF3is", hp: 70, atk: 5 },
  { id: "putrido", name: "P\xFAtrido", element: "toxico", magic: "Veneno cont\xEDnuo", hp: 55, atk: 7 },
  { id: "faisca", name: "Fa\xEDsca", element: "eletrico", magic: "Atordoa um her\xF3i", hp: 50, atk: 8 },
  { id: "sombrio", name: "Sombrio", element: "sombra", magic: "Fica invis\xEDvel", hp: 45, atk: 9 }
];
var STRONG_AGAINST = {
  gelo: "fogo",
  fogo: "gelo",
  eletrico: "toxico",
  toxico: "eletrico",
  sombra: "sombra"
};

// src/core/combat.ts
var C = BALANCE.combat;
var ATTACK_INTERVAL = {
  guarda: 1.2,
  atirador: 1.3,
  incendiario: 1.1,
  medico: 1.2,
  engenheiro: 1,
  batedor: 0.7
};
var SKILL_COOLDOWN = {
  guarda: 8,
  atirador: 0,
  incendiario: 6,
  medico: 5,
  engenheiro: 10,
  batedor: 7
};
var BOSS_SECOND_MAGIC = ["gelo", "toxico", "eletrico", "sombra", "fogo"];
function heroStats(def, level, bonus = {}) {
  const mult = 1 + C.heroLevelGrowth * (level - 1);
  const d = bonus.def ?? 0;
  return {
    maxHp: Math.round(def.baseHp * mult + (bonus.hp ?? 0)),
    atk: Math.round((def.baseAtk * mult + (bonus.atk ?? 0)) * 10) / 10,
    armor: d / (d + 100),
    speedMult: 1 + (bonus.speed ?? 0) / 100,
    regen: bonus.heal ?? 0
  };
}
function elementMult(attacker, defender) {
  return STRONG_AGAINST[attacker] === defender ? C.elementBonus : 1;
}
var Battle = class {
  heroes;
  zombies = [];
  zone;
  wave;
  events = [];
  /** Buffs de equipe */
  barricadeFor = 0;
  turretFor = 0;
  turretTimer = 0;
  reviveIn = 0;
  /** Bunker: sala atual (1…), se terminou e como. */
  room = 1;
  finished = false;
  outcome = null;
  /** Tempo simulado em segundos. */
  elapsed = 0;
  script;
  noRevive;
  accMs = 0;
  nextId = 1;
  rng;
  constructor(opts) {
    this.rng = opts.rng;
    this.script = opts.script ? [...opts.script] : void 0;
    this.noRevive = !!opts.noRevive;
    this.zone = opts.zone;
    this.wave = opts.wave;
    this.heroes = opts.team.map(({ def, level, bonus }) => {
      const s = heroStats(def, level, bonus);
      return {
        def,
        level,
        hp: s.maxHp,
        maxHp: s.maxHp,
        atk: s.atk,
        armor: s.armor,
        speedMult: s.speedMult,
        regen: s.regen,
        alive: true,
        attackTimer: this.rng() * 0.5,
        skillTimer: SKILL_COOLDOWN[def.heroClass] * 0.5,
        attackCount: 0,
        slowedFor: 0,
        stunnedFor: 0,
        poison: null
      };
    });
    this.spawnWave();
  }
  get isBossWave() {
    return this.wave === BALANCE.wavesPerZone;
  }
  /** Muda zona/onda (chamado de fora depois de waveCleared/teamWiped). */
  setWave(zone, wave) {
    this.zone = zone;
    this.wave = wave;
    this.spawnWave();
  }
  spawnWave() {
    const boss = this.isBossWave;
    const hpScale = BALANCE.zombieHpGrowth ** (this.zone - 1) * (1 + C.waveHpGrowth * (this.wave - 1));
    const atkScale = C.zombieAtkGrowth ** (this.zone - 1);
    this.zombies = [];
    for (let i = 0; i < C.zombiesPerWave; i++) {
      const def = ZOMBIES[Math.floor(this.rng() * ZOMBIES.length)];
      const isBoss = boss && i === 0;
      const kind = isBoss ? "boss" : this.rng() < C.anomalousChance ? "anomalous" : "common";
      const hpMult = isBoss ? C.boss.hpMult : kind === "anomalous" ? 3 : 1;
      const atkMult = isBoss ? C.boss.atkMult : kind === "anomalous" ? 1.5 : 1;
      const maxHp = Math.round(def.hp * hpScale * hpMult);
      const magics = [def.element];
      if (isBoss) {
        const second = BOSS_SECOND_MAGIC[(this.zone - 1) % BOSS_SECOND_MAGIC.length];
        if (second !== def.element) magics.push(second);
        else magics.push(BOSS_SECOND_MAGIC[this.zone % BOSS_SECOND_MAGIC.length]);
      }
      this.zombies.push({
        id: this.nextId++,
        def,
        kind,
        magics,
        hp: maxHp,
        maxHp,
        atk: Math.round(def.atk * atkScale * atkMult * 10) / 10,
        alive: true,
        attackTimer: 0.8 + this.rng() * 0.6,
        attackCount: 0,
        invisibleFor: 0,
        invisibleTimer: 3 + this.rng() * 3,
        markedFor: 0
      });
    }
    this.events.push({ type: "newWave", boss });
  }
  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
  /**
   * Avança a simulação. Usa sempre passos fixos de 100 ms (o resto fica guardado),
   * por isso o mesmo seed dá exatamente o mesmo resultado, seja qual for o FPS.
   * É isto que permite calcular o Bunker de uma vez e depois "reproduzir" a luta.
   */
  tick(dt) {
    this.accMs += Math.round(Math.min(dt, 1) * 1e3);
    while (this.accMs >= 100) {
      this.accMs -= 100;
      if (this.finished) continue;
      this.step(0.1);
      this.elapsed += 0.1;
    }
  }
  aliveHeroes() {
    return this.heroes.filter((h) => h.alive);
  }
  aliveZombies() {
    return this.zombies.filter((z) => z.alive);
  }
  step(dt) {
    if (this.reviveIn > 0) {
      this.reviveIn -= dt;
      if (this.reviveIn <= 0) this.reviveAll();
      return;
    }
    this.barricadeFor = Math.max(0, this.barricadeFor - dt);
    this.heroes.forEach((h, i) => this.stepHero(h, i, dt));
    this.stepTurret(dt);
    for (const z of this.zombies) this.stepZombie(z, dt);
    if (this.aliveZombies().length === 0 && this.zombies.length > 0) {
      const wasBoss = this.isBossWave;
      this.zombies = [];
      this.events.push({ type: "waveCleared", wasBoss });
      if (this.script) {
        const next = this.script.shift();
        if (next === void 0) {
          this.finished = true;
          this.outcome = "cleared";
        } else {
          this.room++;
          this.wave = next;
          this.spawnWave();
        }
      }
    } else if (this.aliveHeroes().length === 0) {
      const wasBoss = this.isBossWave;
      this.events.push({ type: "teamWiped", wasBoss });
      this.zombies = [];
      if (this.noRevive) {
        this.finished = true;
        this.outcome = "wiped";
      } else {
        this.reviveIn = C.reviveSeconds;
      }
    }
  }
  reviveAll() {
    for (const h of this.heroes) {
      Object.assign(h, { alive: true, hp: h.maxHp, slowedFor: 0, stunnedFor: 0, poison: null });
    }
    this.barricadeFor = 0;
    this.turretFor = 0;
    if (this.zombies.length === 0) this.spawnWave();
  }
  // ───────── Heróis ─────────
  stepHero(h, i, dt) {
    if (!h.alive) return;
    if (h.poison) {
      this.hurtHero(i, h.poison.dps * dt, false);
      h.poison.left -= dt;
      if (h.poison.left <= 0) h.poison = null;
      if (!h.alive) return;
    }
    if (h.regen > 0) h.hp = Math.min(h.maxHp, h.hp + h.regen * dt);
    h.slowedFor = Math.max(0, h.slowedFor - dt);
    if (h.stunnedFor > 0) {
      h.stunnedFor -= dt;
      return;
    }
    if (this.aliveZombies().length === 0) return;
    const cd = SKILL_COOLDOWN[h.def.heroClass];
    if (cd > 0) {
      h.skillTimer += dt;
      if (h.skillTimer >= cd && this.useSkill(h, i)) h.skillTimer = 0;
    }
    h.attackTimer += dt * h.speedMult / (h.slowedFor > 0 ? 1.5 : 1);
    if (h.attackTimer >= ATTACK_INTERVAL[h.def.heroClass]) {
      h.attackTimer = 0;
      h.attackCount++;
      const target = this.frontZombie();
      if (!target) return;
      let mult = 1;
      let crit = false;
      if (h.def.heroClass === "atirador" && h.attackCount % 5 === 0) {
        mult = 3;
        crit = true;
        this.events.push({ type: "skill", index: i, name: h.def.skill });
      }
      this.hitZombie(target, h.atk * mult, h, crit);
    }
  }
  useSkill(h, i) {
    switch (h.def.heroClass) {
      case "guarda":
        this.barricadeFor = 4;
        break;
      case "incendiario":
        for (const z of this.aliveZombies()) this.hitZombie(z, h.atk * 2, h);
        break;
      case "medico": {
        const hurt = this.aliveHeroes().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!hurt || hurt.hp >= hurt.maxHp) return false;
        const amount = Math.round(h.atk * 3 + hurt.maxHp * 0.1);
        hurt.hp = Math.min(hurt.maxHp, hurt.hp + amount);
        hurt.poison = null;
        this.events.push({ type: "heal", index: this.heroes.indexOf(hurt), amount });
        break;
      }
      case "engenheiro":
        this.turretFor = 10;
        this.turretTimer = 0;
        break;
      case "batedor": {
        const t = this.frontZombie();
        if (!t) return false;
        t.markedFor = 5;
        this.hitZombie(t, h.atk * 2, h);
        break;
      }
      default:
        return false;
    }
    this.events.push({ type: "skill", index: i, name: h.def.skill });
    return true;
  }
  stepTurret(dt) {
    if (this.turretFor <= 0) return;
    this.turretFor -= dt;
    this.turretTimer += dt;
    const eng = this.heroes.find((h) => h.def.heroClass === "engenheiro");
    if (this.turretTimer >= 0.5 && eng) {
      this.turretTimer = 0;
      const t = this.frontZombie();
      if (t) this.hitZombie(t, eng.atk * 0.6, eng, false, true);
    }
  }
  frontZombie() {
    return this.aliveZombies()[0];
  }
  hitZombie(z, base, from, crit = false, turret = false) {
    if (!z.alive) return;
    if (z.invisibleFor > 0 && from.def.heroClass !== "medico" && this.rng() < 0.5) return;
    let mult = elementMult(from.def.element, z.def.element);
    if (from.def.heroClass === "medico" && z.def.element === "sombra") mult = C.elementBonus;
    if (z.markedFor > 0) mult *= 1.25;
    const amount = Math.max(1, Math.round(base * mult));
    z.hp -= amount;
    this.events.push({ type: "damage", target: "zombie", index: this.zombies.indexOf(z), amount, crit, from: this.heroes.indexOf(from), turret });
    if (z.hp <= 0) this.killZombie(z);
  }
  killZombie(z) {
    z.alive = false;
    z.hp = 0;
    this.events.push({ type: "kill", zombieId: z.id, kind: z.kind });
    if (z.magics.includes("fogo")) {
      this.events.push({ type: "magic", zombieId: z.id, name: "Explos\xE3o" });
      this.aliveHeroes().forEach((h) => this.hurtHero(this.heroes.indexOf(h), z.atk * 1.5, true));
    }
  }
  // ───────── Zumbis ─────────
  stepZombie(z, dt) {
    if (!z.alive) return;
    z.markedFor = Math.max(0, z.markedFor - dt);
    if (z.magics.includes("sombra")) {
      z.invisibleFor = Math.max(0, z.invisibleFor - dt);
      z.invisibleTimer -= dt;
      if (z.invisibleTimer <= 0) {
        z.invisibleFor = 2;
        z.invisibleTimer = 6;
        this.events.push({ type: "magic", zombieId: z.id, name: "Invis\xEDvel" });
      }
    }
    z.attackTimer -= dt;
    if (z.attackTimer > 0) return;
    z.attackTimer = 1.2;
    z.attackCount++;
    const targetIndex = this.zombieTarget();
    if (targetIndex < 0) return;
    const h = this.heroes[targetIndex];
    this.hurtHero(targetIndex, z.atk, true, z.id);
    if (!h.alive) return;
    if (z.magics.includes("gelo")) h.slowedFor = 3;
    if (z.magics.includes("toxico")) h.poison = { dps: z.atk * 0.3, left: 3 };
    if (z.magics.includes("eletrico") && z.attackCount % 3 === 0) {
      h.stunnedFor = 1.5;
      this.events.push({ type: "magic", zombieId: z.id, name: "Atordoado" });
    }
  }
  /** Barricada puxa a atenção para o Guarda; senão ataca o primeiro herói vivo. */
  zombieTarget() {
    if (this.barricadeFor > 0) {
      const g = this.heroes.findIndex((h) => h.alive && h.def.heroClass === "guarda");
      if (g >= 0) return g;
    }
    return this.heroes.findIndex((h) => h.alive);
  }
  hurtHero(index, base, show, fromZombie) {
    const h = this.heroes[index];
    if (!h.alive) return;
    const amount = base * (this.barricadeFor > 0 ? 0.7 : 1) * (1 - h.armor);
    h.hp -= amount;
    if (show) this.events.push({ type: "damage", target: "hero", index, amount: Math.round(amount), from: fromZombie });
    if (h.hp <= 0) {
      h.hp = 0;
      h.alive = false;
    }
  }
};

// src/data/heroes.ts
var HEROES = [
  { id: "bruno", name: "Bruno", heroClass: "guarda", profession: "mecanico", element: "gelo", rarity: "comum", baseHp: 260, baseAtk: 8, skill: "Barricada" },
  { id: "lia", name: "Lia", heroClass: "atirador", profession: "eletricista", element: "eletrico", rarity: "comum", baseHp: 120, baseAtk: 22, skill: "Tiro na Cabe\xE7a" },
  { id: "tiago", name: "Tiago", heroClass: "incendiario", profession: "farmaceutico", element: "fogo", rarity: "comum", baseHp: 140, baseAtk: 16, skill: "Coquetel" },
  { id: "ana", name: "Dra. Ana", heroClass: "medico", profession: "ocultista", element: "sombra", rarity: "comum", baseHp: 150, baseAtk: 7, skill: "Kit de Trauma" },
  { id: "rui", name: "Rui", heroClass: "batedor", profession: "saqueador", element: "toxico", rarity: "comum", baseHp: 130, baseAtk: 14, skill: "Emboscada" },
  { id: "nina", name: "Nina", heroClass: "engenheiro", profession: "costureiro", element: "eletrico", rarity: "raro", baseHp: 160, baseAtk: 12, skill: "Torreta" }
];
var PROFESSION_FAMILY = {
  mecanico: "metal",
  costureiro: "tecido",
  farmaceutico: "quimicos",
  eletricista: "eletronica",
  ocultista: "essencia",
  saqueador: "ouro"
};

// src/core/rng.ts
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function weightedPick(weights, rng) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [key, w] of entries) {
    roll -= w;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0];
}

// src/core/drops.ts
function professionStrength(h) {
  return BALANCE.professionBonus * (1 + 0.02 * ((h.level ?? 1) - 1)) * (1 + (h.dropBonus ?? 0) / 100);
}
function tierForZone(zone) {
  return Math.min(4, 1 + Math.floor((zone - 1) / 5));
}
function familyWeights(team2) {
  const w = Object.fromEntries(FAMILIES.map((f) => [f, 1]));
  for (const hero of team2) {
    const fam = PROFESSION_FAMILY[hero.profession];
    if (fam !== "ouro") w[fam] += professionStrength(hero);
  }
  return w;
}
function goldMultiplier(team2) {
  return 1 + team2.filter((h) => h.profession === "saqueador").reduce((s, h) => s + professionStrength(h), 0);
}
function rollKill(team2, zone, kind, rng) {
  const loot = { gold: 0, materials: {}, bunkerKey: false };
  const kindMult = kind === "boss" ? 10 : kind === "anomalous" ? 4 : 1;
  loot.gold = Math.round(BALANCE.goldPerKill * zone * kindMult * goldMultiplier(team2));
  const drops = kind === "common" ? rng() < BALANCE.baseMaterialDropChance ? 1 : 0 : kindMult;
  const weights = familyWeights(team2);
  for (let i = 0; i < drops; i++) {
    const family = weightedPick(weights, rng);
    const id = materialId(family, tierForZone(zone));
    loot.materials[id] = (loot.materials[id] ?? 0) + 1;
  }
  loot.bunkerKey = rng() < BALANCE.bunkerKey[kind];
  return loot;
}

// src/core/items.ts
var SLOTS = ["arma", "armadura", "acessorio", "ferramenta"];
var STAT_WEIGHT = { atk: 10, def: 6, hp: 1, speed: 8, heal: 12, dropBonus: 3 };
var STAT_SCALE = { atk: 0.8, def: 1, hp: 8, speed: 0.5, heal: 0.3, dropBonus: 1 };
function itemScore(item) {
  return Math.round(
    Object.entries(item.stats).reduce((s, [k, v]) => s + v * STAT_WEIGHT[k], 0)
  );
}
function itemTier(item) {
  return Math.min(4, Math.max(1, Math.round(item.level / 10)));
}
function findItem(inv, uid) {
  return inv.items.find((i) => i.uid === uid);
}
function equippedBy(inv, uid) {
  return Object.entries(inv.equipment).find(([, slots]) => Object.values(slots).includes(uid))?.[0];
}
function heroItems(inv, heroId) {
  return Object.values(inv.equipment[heroId] ?? {}).map((uid) => uid && findItem(inv, uid)).filter((i) => !!i);
}
function heroBonus(inv, heroId) {
  const total = {};
  for (const item of heroItems(inv, heroId)) {
    for (const [k, v] of Object.entries(item.stats)) total[k] = (total[k] ?? 0) + v;
  }
  return total;
}
function equip(inv, heroId, uid) {
  const item = findItem(inv, uid);
  if (!item) return false;
  const owner = equippedBy(inv, uid);
  if (owner) delete inv.equipment[owner][item.slot];
  (inv.equipment[heroId] ??= {})[item.slot] = uid;
  return true;
}
function unequip(inv, heroId, slot) {
  if (inv.equipment[heroId]) delete inv.equipment[heroId][slot];
}
function autoEquip(inv, heroIds) {
  for (const heroId of heroIds) for (const slot of SLOTS) unequip(inv, heroId, slot);
  for (const slot of SLOTS) {
    const free = inv.items.filter((i) => i.slot === slot && !equippedBy(inv, i.uid)).sort((a, b) => itemScore(b) - itemScore(a));
    heroIds.forEach((heroId, idx) => {
      if (free[idx]) equip(inv, heroId, free[idx].uid);
    });
  }
}
function dismantle(inv, uid, rng) {
  const item = findItem(inv, uid);
  if (!item || equippedBy(inv, uid)) return null;
  inv.items = inv.items.filter((i) => i.uid !== uid);
  const mult = RARITY_MULT[item.rarity];
  const gold = Math.round(item.level * 5 * mult);
  const materials = {};
  const count = 1 + Math.floor(mult);
  for (let n = 0; n < count; n++) {
    const id = materialId(FAMILIES[Math.floor(rng() * FAMILIES.length)], itemTier(item));
    materials[id] = (materials[id] ?? 0) + 1;
  }
  return { gold, materials };
}

// src/core/state.ts
var TEAM_SIZE = 5;
function newGame() {
  return {
    version: 2,
    gold: 0,
    credits: 0,
    bunkerKeys: 0,
    zone: 1,
    wave: 1,
    farmMode: false,
    teamIds: HEROES.slice(0, TEAM_SIZE).map((h) => h.id),
    heroes: Object.fromEntries(HEROES.map((h) => [h.id, { level: 1, xp: 0 }])),
    materials: {},
    items: [],
    equipment: {},
    pity: 0,
    lastBunkerDay: null,
    lastSeen: Date.now(),
    seed: Math.floor(Math.random() * 2 ** 31)
  };
}
function heroDef(id) {
  return HEROES.find((h) => h.id === id);
}
function teamDefs(state) {
  return state.teamIds.map(heroDef).filter((h) => !!h);
}
function teamWithLevels(state) {
  return teamDefs(state).map((def) => ({ def, level: state.heroes[def.id]?.level ?? 1, bonus: heroBonus(state, def.id) }));
}
function team(state) {
  return teamWithLevels(state).map(({ def, level, bonus }) => ({ profession: def.profession, level, dropBonus: bonus?.dropBonus ?? 0 }));
}
function createBattle(state, rng) {
  return new Battle({ team: teamWithLevels(state), zone: state.zone, wave: state.wave, rng });
}
function applyLoot(state, loot) {
  state.gold += loot.gold;
  for (const [id, n] of Object.entries(loot.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  if (loot.bunkerKey) state.bunkerKeys = Math.min(BALANCE.bunkerKey.maxStored, state.bunkerKeys + 1);
}
function grantXp(state, amount) {
  const leveled = [];
  for (const id of state.teamIds) {
    const p = state.heroes[id] ??= { level: 1, xp: 0 };
    p.xp += amount;
    while (p.xp >= BALANCE.xp.toNext(p.level)) {
      p.xp -= BALANCE.xp.toNext(p.level);
      p.level++;
      if (!leveled.includes(id)) leveled.push(id);
    }
  }
  return leveled;
}
function onKill(state, kind, rng) {
  const loot = rollKill(team(state), state.zone, kind, rng);
  applyLoot(state, loot);
  const mult = kind === "boss" ? 10 : kind === "anomalous" ? 4 : 1;
  const leveled = grantXp(state, BALANCE.xp.perKill * state.zone * mult);
  return { loot, leveled };
}
function onWaveCleared(state, wasBoss) {
  if (wasBoss) {
    state.zone++;
    state.wave = 1;
    state.farmMode = false;
  } else if (state.farmMode && state.wave >= BALANCE.wavesPerZone - 1) {
    state.wave = BALANCE.wavesPerZone - 1;
  } else {
    state.wave++;
  }
}
function onTeamWiped(state, wasBoss) {
  if (wasBoss) {
    state.farmMode = true;
    state.wave = BALANCE.wavesPerZone - 1;
  } else {
    state.wave = Math.max(1, state.wave - 1);
  }
}
function challengeBoss(state) {
  state.farmMode = false;
  state.wave = BALANCE.wavesPerZone;
}
function trainCost(state, id) {
  return BALANCE.xp.trainCost(state.heroes[id]?.level ?? 1);
}
function trainHero(state, id) {
  const cost = trainCost(state, id);
  if (state.gold < cost) return false;
  state.gold -= cost;
  state.heroes[id].level++;
  state.heroes[id].xp = 0;
  return true;
}
function toggleTeamMember(state, id) {
  if (state.teamIds.includes(id)) {
    if (state.teamIds.length <= 1) return false;
    state.teamIds = state.teamIds.filter((x) => x !== id);
  } else {
    if (state.teamIds.length >= TEAM_SIZE) return false;
    state.teamIds.push(id);
  }
  return true;
}
function offlineProgress(state, now = Date.now(), rngIn) {
  const seconds = Math.min(Math.max(0, (now - state.lastSeen) / 1e3), BALANCE.offlineMaxHours * 3600);
  state.lastSeen = now;
  if (seconds < 60) return null;
  const rng = rngIn ?? createRng(state.seed ^ Math.floor(now / 1e3));
  const farmWave = state.wave === BALANCE.wavesPerZone ? BALANCE.wavesPerZone - 1 : state.wave;
  const battle = new Battle({ team: teamWithLevels(state), zone: state.zone, wave: farmWave, rng });
  const SAMPLE = 120;
  const counts = { common: 0, boss: 0, anomalous: 0 };
  for (let t = 0; t < SAMPLE; t++) {
    battle.tick(1);
    for (const e of battle.drainEvents()) {
      if (e.type === "kill") counts[e.kind]++;
      if (e.type === "waveCleared") battle.setWave(state.zone, farmWave);
    }
  }
  const scale = seconds / SAMPLE;
  const kills = Math.floor((counts.common + counts.anomalous) * scale);
  const before = { gold: state.gold, mats: { ...state.materials }, keys: state.bunkerKeys };
  const leveled = /* @__PURE__ */ new Set();
  const rolls = Math.min(kills, 5e3);
  const factor = kills / Math.max(1, rolls);
  const agg = { gold: 0, materials: {}, bunkerKey: false };
  let keys = 0;
  for (let i = 0; i < rolls; i++) {
    const kind = rng() < counts.anomalous / Math.max(1, counts.common + counts.anomalous) ? "anomalous" : "common";
    const l = rollKill(team(state), state.zone, kind, rng);
    agg.gold += l.gold;
    for (const [id, n] of Object.entries(l.materials)) agg.materials[id] = (agg.materials[id] ?? 0) + n;
    if (l.bunkerKey) keys++;
  }
  applyLoot(state, {
    gold: Math.round(agg.gold * factor),
    materials: Object.fromEntries(Object.entries(agg.materials).map(([id, n]) => [id, Math.round(n * factor)])),
    bunkerKey: false
  });
  state.bunkerKeys = Math.min(BALANCE.bunkerKey.maxStored, state.bunkerKeys + Math.round(keys * factor));
  grantXp(state, BALANCE.xp.perKill * state.zone * kills).forEach((id) => leveled.add(id));
  const materials = {};
  for (const [id, n] of Object.entries(state.materials)) {
    const diff = n - (before.mats[id] ?? 0);
    if (diff > 0) materials[id] = diff;
  }
  return {
    seconds,
    kills,
    gold: state.gold - before.gold,
    keys: state.bunkerKeys - before.keys,
    materials,
    leveled: [...leveled]
  };
}
var todayKey = (d = /* @__PURE__ */ new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
function canEnterBunker(state, now = Date.now()) {
  return state.lastBunkerDay !== todayKey(new Date(now)) || state.bunkerKeys > 0;
}
function migrate(old) {
  const base = newGame();
  const s = { ...base, ...old, version: 2 };
  s.heroes = { ...base.heroes, ...old.heroes ?? {} };
  s.equipment = old.equipment ?? {};
  s.items = old.items ?? [];
  s.teamIds = (s.teamIds ?? base.teamIds).filter((id) => heroDef(id));
  if (s.teamIds.length === 0) s.teamIds = base.teamIds;
  if (s.wave > BALANCE.wavesPerZone) s.wave = 1;
  return s;
}

// src/core/synthesis.ts
var FAMILY_STAT = {
  metal: "def",
  tecido: "hp",
  quimicos: "heal",
  eletronica: "speed",
  essencia: "atk"
};
var SLOT_STAT = {
  arma: "atk",
  armadura: "def",
  acessorio: "hp",
  ferramenta: "dropBonus"
};
var MAX_OPTIONAL = 2;
function resolve(ids) {
  return ids.map((id) => {
    const m = materialById(id);
    if (!m) throw new Error(`Material desconhecido: ${id}`);
    return m;
  });
}
function rarityWeights(optionalIds = []) {
  const boost = resolve(optionalIds).reduce((m, mat) => m * (1 + 0.2 * mat.tier), 1);
  const w = { ...BALANCE.synth.rarityWeights };
  for (const r of RARITY_ORDER) if (r !== "comum") w[r] *= boost;
  return w;
}
function synthesize(slot, requiredIds, optionalIds, pityCounter, rng) {
  if (requiredIds.length !== BALANCE.synth.materialsRequired) {
    throw new Error(`Precisa de ${BALANCE.synth.materialsRequired} materiais`);
  }
  if (optionalIds.length > MAX_OPTIONAL) throw new Error(`M\xE1ximo ${MAX_OPTIONAL} opcionais`);
  const mats = resolve(requiredIds);
  const avgTier = mats.reduce((s, m) => s + m.tier, 0) / mats.length;
  const level = Math.max(1, Math.round(avgTier * 10));
  let rarity = weightedPick(rarityWeights(optionalIds), rng);
  const isEpicPlus = RARITY_ORDER.indexOf(rarity) >= RARITY_ORDER.indexOf("epico");
  let nextPity = isEpicPlus ? 0 : pityCounter + 1;
  if (!isEpicPlus && nextPity >= BALANCE.synth.pityEpicAfter) {
    rarity = "epico";
    nextPity = 0;
  }
  const counts = /* @__PURE__ */ new Map();
  mats.forEach((m) => counts.set(m.family, (counts.get(m.family) ?? 0) + 1));
  const mainFamily = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const mult = RARITY_MULT[rarity];
  const roll = (key, share, spread) => Math.max(1, Math.round(level * STAT_SCALE[key] * share * mult * (1 - spread + rng() * spread * 2)));
  const stats = {};
  const primary = SLOT_STAT[slot];
  stats[primary] = roll(primary, 1, 0.1);
  const secondary = FAMILY_STAT[mainFamily];
  stats[secondary] = (stats[secondary] ?? 0) + roll(secondary, 0.5, 0.2);
  return {
    item: { uid: Math.floor(rng() * 1e12).toString(36), slot, rarity, level, stats },
    pityCounter: nextPity
  };
}
var REFINE_INPUT = 3;
var refineCost = (tier) => 10 * tier * tier;
function refine(materials, id, gold) {
  const m = materialById(id);
  if (!m || m.tier >= 4) return null;
  const cost = refineCost(m.tier);
  if ((materials[id] ?? 0) < REFINE_INPUT || gold < cost) return null;
  materials[id] -= REFINE_INPUT;
  const out = materialId(m.family, m.tier + 1);
  materials[out] = (materials[out] ?? 0) + 1;
  return { out, cost };
}

// src/core/bunker.ts
var BUNKER_TYPES = [
  { id: "militar", name: "Bunker Militar", icon: "\u{1FA96}", unlockZone: 1, families: ["metal", "eletronica"], slot: "arma", focus: "Armas \xB7 Metal" },
  { id: "hospital", name: "Hospital", icon: "\u{1F3E5}", unlockZone: 5, families: ["quimicos", "tecido"], slot: "armadura", focus: "Armaduras \xB7 Qu\xEDmicos" },
  { id: "laboratorio", name: "Laborat\xF3rio", icon: "\u{1F9EA}", unlockZone: 10, families: ["essencia", "quimicos"], slot: "acessorio", focus: "Acess\xF3rios \xB7 Ess\xEAncia" },
  { id: "central", name: "Central El\xE9trica", icon: "\u26A1", unlockZone: 15, families: ["eletronica", "metal"], slot: "ferramenta", focus: "Ferramentas \xB7 Eletr\xF4nica" }
];
var bunkerType = (id) => BUNKER_TYPES.find((b) => b.id === id);
var ROOM_WAVES = [2, 4, 6, 8, 9, 10];
var TOTAL_ROOMS = ROOM_WAVES.length;
var BUNKER_ZONE_OFFSET = 3;
var MAX_SECONDS = 6 * 60;
function isUnlocked(state, type) {
  return state.zone >= type.unlockZone;
}
function createBunkerBattle(state, seed, zone) {
  return new Battle({
    team: teamWithLevels(state),
    zone,
    wave: ROOM_WAVES[0],
    script: ROOM_WAVES.slice(1),
    noRevive: true,
    rng: createRng(seed)
  });
}
function chestFor(rooms) {
  return rooms >= TOTAL_ROOMS ? "ouro" : rooms >= 3 ? "ferro" : "madeira";
}
function rollBunkerRewards(type, zone, rooms, rng) {
  const full = rooms >= TOTAL_ROOMS;
  const tier = Math.min(4, tierForZone(zone) + (full ? 1 : 0));
  const materials = {};
  const count = rooms * 2 + (full ? 4 : 0);
  for (let i = 0; i < count; i++) {
    const fam = rng() < 0.7 ? type.families[Math.floor(rng() * type.families.length)] : FAMILIES[Math.floor(rng() * FAMILIES.length)];
    const id = materialId(fam, tier);
    materials[id] = (materials[id] ?? 0) + 1;
  }
  const items = [];
  const itemCount = full ? 2 : rooms >= 3 ? 1 : 0;
  const base = Array(5).fill(materialId(type.families[0], tier));
  const boosters = Array(full ? 2 : 1).fill(materialId("essencia", tier));
  for (let i = 0; i < itemCount; i++) items.push(synthesize(type.slot, base, boosters, 0, rng).item);
  return { gold: 60 * zone * Math.max(1, rooms), materials, items, chest: chestFor(rooms) };
}
function simulateBunker(state, typeId, seed) {
  const zone = state.zone + BUNKER_ZONE_OFFSET;
  const battle = createBunkerBattle(state, seed, zone);
  while (!battle.finished && battle.elapsed < MAX_SECONDS) battle.tick(1);
  battle.drainEvents();
  const roomsCleared = battle.outcome === "cleared" ? TOTAL_ROOMS : battle.room - 1;
  const rewards = rollBunkerRewards(bunkerType(typeId), zone, roomsCleared, createRng(seed ^ 1540483477));
  return { typeId, seed, zone, roomsCleared, duration: battle.elapsed, rewards };
}
function enterBunker(state, typeId, rng, now = Date.now()) {
  const type = bunkerType(typeId);
  if (!isUnlocked(state, type)) throw new Error(`Desbloqueia na zona ${type.unlockZone}`);
  if (!canEnterBunker(state, now)) throw new Error("Sem entradas no Bunker hoje");
  const today = todayKey(new Date(now));
  if (state.lastBunkerDay === today) state.bunkerKeys -= 1;
  else state.lastBunkerDay = today;
  const result = simulateBunker(state, typeId, Math.floor(rng() * 2 ** 31));
  const r = result.rewards;
  state.gold += r.gold;
  for (const [id, n] of Object.entries(r.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  state.items.push(...r.items);
  return result;
}

// src/core/actions.ts
var BATTLE_ACTIONS = /* @__PURE__ */ new Set(["train", "equip", "unequip", "autoEquip", "toggleTeam", "challengeBoss"]);
var ActionError = class extends Error {
};
function fail(msg) {
  throw new ActionError(msg);
}
function countSelected(ids) {
  const c = {};
  for (const id of ids) c[id] = (c[id] ?? 0) + 1;
  return c;
}
function parseAction(raw) {
  if (!raw || typeof raw !== "object") fail("A\xE7\xE3o inv\xE1lida");
  const a = raw;
  const str = (k) => typeof a[k] === "string" && a[k].length < 64 ? a[k] : fail(`Campo ${k} inv\xE1lido`);
  const strArr = (k, max) => Array.isArray(a[k]) && a[k].length <= max && a[k].every((x) => typeof x === "string" && x.length < 64) ? a[k] : fail(`Campo ${k} inv\xE1lido`);
  const slot = () => SLOTS.includes(a.slot) ? a.slot : fail("Slot inv\xE1lido");
  switch (a.type) {
    case "synth":
      return { type: "synth", slot: slot(), required: strArr("required", BALANCE.synth.materialsRequired), optional: strArr("optional", MAX_OPTIONAL) };
    case "refine":
      return { type: "refine", id: str("id") };
    case "dismantle":
      return { type: "dismantle", uid: str("uid") };
    case "train":
      return { type: "train", heroId: str("heroId") };
    case "equip":
      return { type: "equip", heroId: str("heroId"), uid: str("uid") };
    case "unequip":
      return { type: "unequip", heroId: str("heroId"), slot: slot() };
    case "autoEquip":
      return { type: "autoEquip" };
    case "toggleTeam":
      return { type: "toggleTeam", heroId: str("heroId") };
    case "challengeBoss":
      return { type: "challengeBoss" };
    case "bunker": {
      const id = str("typeId");
      if (!["militar", "hospital", "laboratorio", "central"].includes(id)) fail("Bunker inv\xE1lido");
      return { type: "bunker", typeId: id };
    }
    default:
      fail("A\xE7\xE3o desconhecida");
  }
}
function applyAction(state, action, rng, now) {
  const hero = (id) => heroDef(id) ?? fail("Her\xF3i desconhecido");
  switch (action.type) {
    case "synth": {
      const all = [...action.required, ...action.optional];
      for (const [id, n] of Object.entries(countSelected(all))) {
        if ((state.materials[id] ?? 0) < n) fail("Materiais insuficientes");
      }
      const res = synthesize(action.slot, action.required, action.optional, state.pity, rng);
      all.forEach((id) => state.materials[id] -= 1);
      state.items.push(res.item);
      state.pity = res.pityCounter;
      return { type: "synth", item: res.item };
    }
    case "refine": {
      const r = refine(state.materials, action.id, state.gold) ?? fail("N\xE3o d\xE1 para refinar");
      state.gold -= r.cost;
      return { type: "ok" };
    }
    case "dismantle": {
      const r = dismantle(state, action.uid, rng) ?? fail("N\xE3o d\xE1 para desmontar");
      state.gold += r.gold;
      for (const [id, n] of Object.entries(r.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
      return { type: "dismantle", ...r };
    }
    case "train":
      hero(action.heroId);
      if (!trainHero(state, action.heroId)) fail("Ouro insuficiente");
      return { type: "ok" };
    case "equip":
      hero(action.heroId);
      if (!findItem(state, action.uid)) fail("Item n\xE3o existe");
      equip(state, action.heroId, action.uid);
      return { type: "ok" };
    case "unequip":
      hero(action.heroId);
      unequip(state, action.heroId, action.slot);
      return { type: "ok" };
    case "autoEquip":
      autoEquip(state, state.teamIds);
      return { type: "ok" };
    case "toggleTeam":
      hero(action.heroId);
      if (!toggleTeamMember(state, action.heroId)) fail("Equipe cheia ou vazia");
      return { type: "ok" };
    case "challengeBoss":
      if (!state.farmMode) fail("N\xE3o h\xE1 chefe para desafiar");
      challengeBoss(state);
      return { type: "ok" };
    case "bunker":
      try {
        return { type: "bunker", result: enterBunker(state, action.typeId, rng, now) };
      } catch (e) {
        fail(e.message);
      }
  }
}
function recordingRng(source) {
  const rolls = [];
  const rng = () => {
    const v = source();
    rolls.push(v);
    return v;
  };
  return { rng, rolls };
}
function replayRng(rolls) {
  let i = 0;
  return () => {
    if (i >= rolls.length) throw new ActionError("Reprodu\xE7\xE3o sem n\xFAmeros suficientes");
    return rolls[i++];
  };
}

// src/core/session.ts
var STEP_MS = 100;
var GameSession = class _GameSession {
  constructor(windowState, seed) {
    this.seed = seed;
    this.state = structuredClone(windowState);
    this.battle = createBattle(this.state, createRng(seed));
    this.battleKey = `${seed}:0`;
    this.lootRng = createRng((seed ^ 2654435769) >>> 0);
  }
  seed;
  state;
  battle;
  elapsedMs = 0;
  /** Muda quando o combate é recriado (troca de equipe); a cena usa-o para saber que é outra luta. */
  battleKey;
  lootRng;
  rebuilds = 0;
  /** Avança até `ms` desde o início da janela. `onEvents` recebe os eventos (para a cena). */
  advanceTo(ms, onEvents) {
    while (this.elapsedMs + STEP_MS <= ms) {
      this.battle.tick(STEP_MS / 1e3);
      this.elapsedMs += STEP_MS;
      const events = this.battle.drainEvents();
      if (events.length) {
        this.handle(events);
        onEvents?.(events);
      }
    }
  }
  handle(events) {
    for (const e of events) {
      if (e.type === "kill") {
        const { leveled } = onKill(this.state, e.kind, this.lootRng);
        if (leveled.length) this.refreshStats();
      } else if (e.type === "waveCleared") {
        onWaveCleared(this.state, e.wasBoss);
        this.battle.setWave(this.state.zone, this.state.wave);
      } else if (e.type === "teamWiped") {
        onTeamWiped(this.state, e.wasBoss);
        this.battle.zone = this.state.zone;
        this.battle.wave = this.state.wave;
      }
    }
  }
  /** Atualiza atributos dos heróis (nível/itens) sem interromper a luta. */
  refreshStats() {
    const team2 = teamWithLevels(this.state);
    this.battle.heroes.forEach((h, i) => {
      const m = team2[i];
      if (!m || m.def.id !== h.def.id) return;
      const s = heroStats(m.def, m.level, m.bonus);
      const pct = h.maxHp > 0 ? h.hp / h.maxHp : 1;
      Object.assign(h, { level: m.level, maxHp: s.maxHp, atk: s.atk, armor: s.armor, speedMult: s.speedMult, regen: s.regen });
      if (h.alive) h.hp = s.maxHp * pct;
    });
  }
  /** Aplica uma ação gravada no instante atual da sessão. */
  apply(entry, rng = replayRng(entry.rolls)) {
    const result = applyAction(this.state, entry.action, rng, entry.at);
    if (BATTLE_ACTIONS.has(entry.action.type)) this.onBattleAction(entry.action);
    return result;
  }
  onBattleAction(action) {
    if (action.type === "toggleTeam") {
      this.rebuilds++;
      this.battle = createBattle(this.state, createRng((this.seed ^ Math.imul(this.rebuilds, 2246822507)) >>> 0));
      this.battleKey = `${this.seed}:${this.rebuilds}`;
    } else if (action.type === "challengeBoss") {
      this.battle.setWave(this.state.zone, this.state.wave);
    } else {
      this.refreshStats();
    }
  }
  /** Reconstrói uma sessão: estado inicial + ações, até `untilMs`. */
  static replay(windowState, seed, actions, untilMs, onEvents) {
    const s = new _GameSession(windowState, seed);
    for (const a of actions) {
      s.advanceTo(a.t, onEvents);
      s.apply(a);
    }
    s.advanceTo(untilMs, onEvents);
    return s;
  }
};

// src/server/handler.ts
var WINDOW_MAX_MS = 10 * 60 * 1e3;
var ONLINE_GRACE_MS = 90 * 1e3;
var CLOCK_SLACK_MS = 3e3;
var MAX_ACTIONS_PER_WINDOW = 300;
var newSeed = (random) => Math.floor(random() * 2 ** 31);
function sanitizeImport(raw) {
  const s = migrate(raw && typeof raw === "object" ? raw : {});
  const num = (v, max) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
  s.credits = 0;
  s.zone = Math.max(1, num(s.zone, 30));
  s.wave = Math.max(1, num(s.wave, BALANCE.wavesPerZone));
  s.gold = num(s.gold, 1e6);
  s.bunkerKeys = num(s.bunkerKeys, BALANCE.bunkerKey.maxStored);
  s.pity = num(s.pity, BALANCE.synth.pityEpicAfter - 1);
  for (const id of Object.keys(s.heroes)) s.heroes[id] = { level: Math.max(1, num(s.heroes[id]?.level, 80)), xp: num(s.heroes[id]?.xp, 1e9) };
  s.materials = Object.fromEntries(
    Object.entries(s.materials ?? {}).filter(([id]) => /^[a-z]+_t[1-4]$/.test(id)).map(([id, n]) => [id, num(n, 5e3)])
  );
  s.items = (Array.isArray(s.items) ? s.items : []).filter((i) => i && typeof i.uid === "string" && SLOTS.includes(i.slot) && RARITY_ORDER.includes(i.rarity)).slice(0, 200).map((i) => ({
    uid: i.uid.slice(0, 32),
    slot: i.slot,
    rarity: i.rarity,
    level: Math.max(1, num(i.level, 40)),
    stats: Object.fromEntries(Object.entries(i.stats ?? {}).map(([k, v]) => [k, num(v, 500)]))
  }));
  const uids = new Set(s.items.map((i) => i.uid));
  s.equipment = Object.fromEntries(
    Object.entries(s.equipment ?? {}).map(([hero, slots]) => [
      hero,
      Object.fromEntries(Object.entries(slots ?? {}).filter(([, uid]) => typeof uid === "string" && uids.has(uid)))
    ])
  );
  s.lastSeen = Date.now();
  return s;
}
function handleRequest(existing, req, now, random) {
  const logs = [];
  let row;
  if (!existing) {
    const imported = !!req.localState;
    const state = imported ? sanitizeImport(req.localState) : newGame();
    state.lastSeen = now;
    row = { state, window_state: state, battle_seed: newSeed(random), window_start: now, window_actions: [], imported, last_tick: now };
    logs.push({ kind: imported ? "create_import" : "create", payload: { zone: state.zone } });
  } else {
    row = { ...existing, window_state: existing.window_state ?? existing.state, window_actions: existing.window_actions ?? [] };
  }
  const elapsed = Math.max(0, now - row.window_start);
  const onlineUntil = Math.min(elapsed, Math.max(0, row.last_tick - row.window_start) + ONLINE_GRACE_MS);
  const onlineMs = Math.floor(onlineUntil / STEP_MS) * STEP_MS;
  let session = GameSession.replay(row.window_state, row.battle_seed, row.window_actions, onlineMs);
  let offline = null;
  let rotate = elapsed > WINDOW_MAX_MS || row.window_actions.length >= MAX_ACTIONS_PER_WINDOW;
  if (elapsed - onlineUntil > 6e4) {
    session.state.lastSeen = row.window_start + onlineUntil;
    offline = offlineProgress(session.state, now, random);
    if (offline) logs.push({ kind: "offline", payload: { seconds: Math.round(offline.seconds), kills: offline.kills, gold: offline.gold, keys: offline.keys } });
    rotate = true;
  }
  if (rotate) {
    row.window_state = structuredClone(session.state);
    row.battle_seed = newSeed(random);
    row.window_start = now;
    row.window_actions = [];
    session = new GameSession(row.window_state, row.battle_seed);
  }
  const nowMs = Math.floor((now - row.window_start) / STEP_MS) * STEP_MS;
  let result;
  let error;
  if (req.op === "action") {
    try {
      const action = parseAction(req.action);
      const lastT = row.window_actions.at(-1)?.t ?? 0;
      let t = req.seed === row.battle_seed && typeof req.t === "number" && Number.isFinite(req.t) ? req.t : nowMs;
      t = Math.floor(Math.min(Math.max(t, lastT), nowMs + CLOCK_SLACK_MS) / STEP_MS) * STEP_MS;
      const replayed = GameSession.replay(row.window_state, row.battle_seed, row.window_actions, t);
      const { rng, rolls } = recordingRng(random);
      const entry = { t, at: now, action, rolls };
      result = replayed.apply(entry, rng);
      replayed.advanceTo(Math.max(t, nowMs));
      session = replayed;
      row.window_actions = [...row.window_actions, entry];
      logs.push({ kind: `action:${action.type}`, payload: summarize(result) });
    } catch (e) {
      if (!(e instanceof ActionError)) throw e;
      error = e.message;
    }
  }
  session.state.lastSeen = now;
  row.state = session.state;
  row.last_tick = now;
  return {
    row,
    response: {
      windowState: row.window_state,
      seed: row.battle_seed,
      windowStart: row.window_start,
      serverNow: now,
      actions: row.window_actions,
      offline,
      result,
      error
    },
    logs
  };
}
function summarize(r) {
  if (r.type === "synth") return { rarity: r.item.rarity, slot: r.item.slot, level: r.item.level };
  if (r.type === "bunker") return { rooms: r.result.roomsCleared, chest: r.result.rewards.chest, gold: r.result.rewards.gold };
  if (r.type === "dismantle") return { gold: r.gold };
  return {};
}
export {
  ONLINE_GRACE_MS,
  WINDOW_MAX_MS,
  handleRequest,
  sanitizeImport
};
