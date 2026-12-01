import { BALANCE } from '../data/balance';
import type { Element, HeroClass, HeroDef, ItemStats, ZombieDef } from '../data/types';
import { STRONG_AGAINST, ZOMBIES } from '../data/zombies';
import type { KillKind } from './drops';
import type { Rng } from './rng';

/**
 * Motor de combate determinístico (mesmo RNG → mesmo resultado).
 * Não sabe nada de Phaser: a cena só lê o estado e os eventos.
 * O mesmo código vai correr no servidor (Fase 4).
 */

const C = BALANCE.combat;

const ATTACK_INTERVAL: Record<HeroClass, number> = {
  guarda: 1.2, atirador: 1.3, incendiario: 1.1, medico: 1.2, engenheiro: 1.0, batedor: 0.7,
};
const SKILL_COOLDOWN: Record<HeroClass, number> = {
  guarda: 8, atirador: 0, incendiario: 6, medico: 5, engenheiro: 10, batedor: 7,
};

/** Segunda magia dos chefes, por zona. */
const BOSS_SECOND_MAGIC: Element[] = ['gelo', 'toxico', 'eletrico', 'sombra', 'fogo'];

export interface HeroUnit {
  def: HeroDef;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  /** redução de dano 0–1 (da Defesa) */
  armor: number;
  speedMult: number;
  regen: number;
  alive: boolean;
  attackTimer: number;
  skillTimer: number;
  attackCount: number;
  slowedFor: number;
  stunnedFor: number;
  poison: { dps: number; left: number } | null;
}

export interface ZombieUnit {
  id: number;
  def: ZombieDef;
  kind: KillKind;
  magics: Element[];
  hp: number;
  maxHp: number;
  atk: number;
  alive: boolean;
  attackTimer: number;
  attackCount: number;
  invisibleFor: number;
  invisibleTimer: number;
  markedFor: number;
}

export type BattleEvent =
  /** from: índice do herói (alvo zumbi) ou id do zumbi (alvo herói); turret = veio da torreta */
  | { type: 'damage'; target: 'hero' | 'zombie'; index: number; amount: number; crit?: boolean; from?: number; turret?: boolean }
  | { type: 'heal'; index: number; amount: number }
  | { type: 'skill'; index: number; name: string }
  | { type: 'magic'; zombieId: number; name: string }
  | { type: 'kill'; zombieId: number; kind: KillKind }
  | { type: 'waveCleared'; wasBoss: boolean }
  | { type: 'teamWiped'; wasBoss: boolean }
  | { type: 'newWave'; boss: boolean };

export interface TeamMember {
  def: HeroDef;
  level: number;
  bonus?: ItemStats;
  /** Multiplicadores de promoção (★) e da Base. */
  mult?: StatMult;
}

export interface StatMult {
  atk: number;
  hp: number;
}

export interface BattleOptions {
  team: TeamMember[];
  zone: number;
  wave: number;
  rng: Rng;
  /** Modo Bunker: ondas das salas seguintes (a 1ª é `wave`). Avança sozinho, sem pausa. */
  script?: number[];
  /** Modo Bunker: sem reviver — se a equipe cair, acabou. */
  noRevive?: boolean;
  /** Chance de zumbi anômalo (a Base/Rádio aumenta). */
  anomalousChance?: number;
}

export function heroStats(def: HeroDef, level: number, bonus: ItemStats = {}, m: StatMult = { atk: 1, hp: 1 }) {
  const mult = 1 + C.heroLevelGrowth * (level - 1);
  const d = bonus.def ?? 0;
  return {
    maxHp: Math.round((def.baseHp * mult + (bonus.hp ?? 0)) * m.hp),
    atk: Math.round((def.baseAtk * mult + (bonus.atk ?? 0)) * m.atk * 10) / 10,
    armor: d / (d + 100),
    speedMult: 1 + (bonus.speed ?? 0) / 100,
    regen: bonus.heal ?? 0,
  };
}

export function elementMult(attacker: Element, defender: Element) {
  return STRONG_AGAINST[attacker] === defender ? C.elementBonus : 1;
}

export class Battle {
  heroes: HeroUnit[];
  zombies: ZombieUnit[] = [];
  zone: number;
  wave: number;
  events: BattleEvent[] = [];
  /** Buffs de equipe */
  barricadeFor = 0;
  turretFor = 0;
  turretTimer = 0;
  reviveIn = 0;
  /** Bunker: sala atual (1…), se terminou e como. */
  room = 1;
  finished = false;
  outcome: 'cleared' | 'wiped' | null = null;
  /** Tempo simulado em segundos. */
  elapsed = 0;
  anomalousChance: number;
  private script?: number[];
  private noRevive: boolean;
  private accMs = 0;
  private nextId = 1;
  private rng: Rng;

  constructor(opts: BattleOptions) {
    this.rng = opts.rng;
    this.script = opts.script ? [...opts.script] : undefined;
    this.noRevive = !!opts.noRevive;
    this.anomalousChance = opts.anomalousChance ?? C.anomalousChance;
    this.zone = opts.zone;
    this.wave = opts.wave;
    this.heroes = opts.team.map(({ def, level, bonus, mult }) => {
      const s = heroStats(def, level, bonus, mult);
      return {
        def, level, hp: s.maxHp, maxHp: s.maxHp, atk: s.atk, armor: s.armor, speedMult: s.speedMult, regen: s.regen, alive: true,
        attackTimer: this.rng() * 0.5, skillTimer: SKILL_COOLDOWN[def.heroClass] * 0.5,
        attackCount: 0, slowedFor: 0, stunnedFor: 0, poison: null,
      };
    });
    this.spawnWave();
  }

  get isBossWave() {
    return this.wave === BALANCE.wavesPerZone;
  }

  /** Muda zona/onda (chamado de fora depois de waveCleared/teamWiped). */
  setWave(zone: number, wave: number) {
    this.zone = zone;
    this.wave = wave;
    this.spawnWave();
  }

  spawnWave() {
    const boss = this.isBossWave;
    const hpScale = BALANCE.zombieHpGrowth ** (this.zone - 1) * (1 + C.waveHpGrowth * (this.wave - 1)) * (C.earlyHp[this.zone - 1] ?? 1);
    const atkScale = C.zombieAtkGrowth ** (this.zone - 1) * (C.earlyAtk[this.zone - 1] ?? 1);
    this.zombies = [];
    for (let i = 0; i < C.zombiesPerWave; i++) {
      const def = ZOMBIES[Math.floor(this.rng() * ZOMBIES.length)];
      const isBoss = boss && i === 0;
      const kind: KillKind = isBoss ? 'boss' : this.rng() < this.anomalousChance ? 'anomalous' : 'common';
      const hpMult = isBoss ? C.boss.hpMult : kind === 'anomalous' ? 3 : 1;
      const atkMult = isBoss ? C.boss.atkMult : kind === 'anomalous' ? 1.5 : 1;
      const maxHp = Math.round(def.hp * hpScale * hpMult);
      const magics: Element[] = [def.element];
      if (isBoss) {
        const second = BOSS_SECOND_MAGIC[(this.zone - 1) % BOSS_SECOND_MAGIC.length];
        if (second !== def.element) magics.push(second);
        else magics.push(BOSS_SECOND_MAGIC[this.zone % BOSS_SECOND_MAGIC.length]);
      }
      this.zombies.push({
        id: this.nextId++, def, kind, magics, hp: maxHp, maxHp,
        atk: Math.round(def.atk * atkScale * atkMult * 10) / 10, alive: true,
        attackTimer: 0.8 + this.rng() * 0.6, attackCount: 0,
        invisibleFor: 0, invisibleTimer: 3 + this.rng() * 3, markedFor: 0,
      });
    }
    this.events.push({ type: 'newWave', boss });
  }

  drainEvents(): BattleEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /**
   * Avança a simulação. Usa sempre passos fixos de 100 ms (o resto fica guardado),
   * por isso o mesmo seed dá exatamente o mesmo resultado, seja qual for o FPS.
   * É isto que permite calcular o Bunker de uma vez e depois "reproduzir" a luta.
   */
  tick(dt: number) {
    this.accMs += Math.round(Math.min(dt, 1) * 1000);
    while (this.accMs >= 100) {
      this.accMs -= 100;
      if (this.finished) continue;
      this.step(0.1);
      this.elapsed += 0.1;
    }
  }

  private aliveHeroes() {
    return this.heroes.filter((h) => h.alive);
  }
  private aliveZombies() {
    return this.zombies.filter((z) => z.alive);
  }

  private step(dt: number) {
    if (!this.heroes.length) return; // sem heróis (antes da escolha inicial): nada acontece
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
      this.events.push({ type: 'waveCleared', wasBoss });
      if (this.script) {
        const next = this.script.shift();
        if (next === undefined) {
          this.finished = true;
          this.outcome = 'cleared';
        } else {
          this.room++;
          this.wave = next;
          this.spawnWave();
        }
      }
    } else if (this.aliveHeroes().length === 0) {
      const wasBoss = this.isBossWave;
      this.events.push({ type: 'teamWiped', wasBoss });
      this.zombies = [];
      if (this.noRevive) {
        this.finished = true;
        this.outcome = 'wiped';
      } else {
        this.reviveIn = C.reviveSeconds;
      }
    }
  }

  private reviveAll() {
    for (const h of this.heroes) {
      Object.assign(h, { alive: true, hp: h.maxHp, slowedFor: 0, stunnedFor: 0, poison: null });
    }
    this.barricadeFor = 0;
    this.turretFor = 0;
    if (this.zombies.length === 0) this.spawnWave();
  }

  // ───────── Heróis ─────────

  private stepHero(h: HeroUnit, i: number, dt: number) {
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

    // Habilidade ativa
    const cd = SKILL_COOLDOWN[h.def.heroClass];
    if (cd > 0) {
      h.skillTimer += dt;
      if (h.skillTimer >= cd && this.useSkill(h, i)) h.skillTimer = 0;
    }

    // Ataque básico
    h.attackTimer += (dt * h.speedMult) / (h.slowedFor > 0 ? 1.5 : 1);
    if (h.attackTimer >= ATTACK_INTERVAL[h.def.heroClass]) {
      h.attackTimer = 0;
      h.attackCount++;
      const target = this.frontZombie();
      if (!target) return;
      let mult = 1;
      let crit = false;
      if (h.def.heroClass === 'atirador' && h.attackCount % 5 === 0) {
        mult = 3;
        crit = true;
        this.events.push({ type: 'skill', index: i, name: h.def.skill });
      }
      this.hitZombie(target, h.atk * mult, h, crit);
    }
  }

  private useSkill(h: HeroUnit, i: number): boolean {
    switch (h.def.heroClass) {
      case 'guarda':
        this.barricadeFor = 4;
        break;
      case 'incendiario':
        for (const z of this.aliveZombies()) this.hitZombie(z, h.atk * 2, h);
        break;
      case 'medico': {
        const hurt = this.aliveHeroes().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!hurt || hurt.hp >= hurt.maxHp) return false; // guarda a cura
        const amount = Math.round(h.atk * 3 + hurt.maxHp * 0.1);
        hurt.hp = Math.min(hurt.maxHp, hurt.hp + amount);
        hurt.poison = null;
        this.events.push({ type: 'heal', index: this.heroes.indexOf(hurt), amount });
        break;
      }
      case 'engenheiro':
        this.turretFor = 10;
        this.turretTimer = 0;
        break;
      case 'batedor': {
        const t = this.frontZombie();
        if (!t) return false;
        t.markedFor = 5;
        this.hitZombie(t, h.atk * 2, h);
        break;
      }
      default:
        return false;
    }
    this.events.push({ type: 'skill', index: i, name: h.def.skill });
    return true;
  }

  private stepTurret(dt: number) {
    if (this.turretFor <= 0) return;
    this.turretFor -= dt;
    this.turretTimer += dt;
    const eng = this.heroes.find((h) => h.def.heroClass === 'engenheiro');
    if (this.turretTimer >= 0.5 && eng) {
      this.turretTimer = 0;
      const t = this.frontZombie();
      if (t) this.hitZombie(t, eng.atk * 0.6, eng, false, true);
    }
  }

  private frontZombie(): ZombieUnit | undefined {
    return this.aliveZombies()[0];
  }

  private hitZombie(z: ZombieUnit, base: number, from: HeroUnit, crit = false, turret = false) {
    if (!z.alive) return;
    // Sombra: 50% de falhar enquanto invisível, exceto o Médico (luz)
    if (z.invisibleFor > 0 && from.def.heroClass !== 'medico' && this.rng() < 0.5) return;
    let mult = elementMult(from.def.element, z.def.element);
    if (from.def.heroClass === 'medico' && z.def.element === 'sombra') mult = C.elementBonus;
    if (z.markedFor > 0) mult *= 1.25;
    const amount = Math.max(1, Math.round(base * mult));
    z.hp -= amount;
    this.events.push({ type: 'damage', target: 'zombie', index: this.zombies.indexOf(z), amount, crit, from: this.heroes.indexOf(from), turret });
    if (z.hp <= 0) this.killZombie(z);
  }

  private killZombie(z: ZombieUnit) {
    z.alive = false;
    z.hp = 0;
    this.events.push({ type: 'kill', zombieId: z.id, kind: z.kind });
    if (z.magics.includes('fogo')) {
      this.events.push({ type: 'magic', zombieId: z.id, name: 'Explosão' });
      this.aliveHeroes().forEach((h) => this.hurtHero(this.heroes.indexOf(h), z.atk * 1.5, true));
    }
  }

  // ───────── Zumbis ─────────

  private stepZombie(z: ZombieUnit, dt: number) {
    if (!z.alive) return;
    z.markedFor = Math.max(0, z.markedFor - dt);

    if (z.magics.includes('sombra')) {
      z.invisibleFor = Math.max(0, z.invisibleFor - dt);
      z.invisibleTimer -= dt;
      if (z.invisibleTimer <= 0) {
        z.invisibleFor = 2;
        z.invisibleTimer = 6;
        this.events.push({ type: 'magic', zombieId: z.id, name: 'Invisível' });
      }
    }

    z.attackTimer -= dt;
    if (z.attackTimer > 0) return;
    z.attackTimer = 1.2;
    z.attackCount++;

    const targetIndex = this.zombieTarget(z);
    if (targetIndex < 0) return;
    const h = this.heroes[targetIndex];
    this.hurtHero(targetIndex, z.atk, true, z.id);
    if (!h.alive) return;

    if (z.magics.includes('gelo')) h.slowedFor = 3;
    if (z.magics.includes('toxico')) h.poison = { dps: z.atk * 0.3, left: 3 };
    if (z.magics.includes('eletrico') && z.attackCount % 3 === 0) {
      h.stunnedFor = 1.5;
      this.events.push({ type: 'magic', zombieId: z.id, name: 'Atordoado' });
    }
  }

  /**
   * Barricada puxa a atenção para o Guarda. Senão: Sombrios (não-chefe) atacam o
   * ÚLTIMO herói vivo (pegam quem fica atrás); os outros atacam o PRIMEIRO.
   */
  private zombieTarget(z: { def: { element: string }; kind: string }): number {
    if (this.barricadeFor > 0) {
      const g = this.heroes.findIndex((h) => h.alive && h.def.heroClass === 'guarda');
      if (g >= 0) return g;
    }
    if (z.def.element === 'sombra' && z.kind !== 'boss') {
      for (let i = this.heroes.length - 1; i >= 0; i--) if (this.heroes[i].alive) return i;
      return -1;
    }
    return this.heroes.findIndex((h) => h.alive);
  }

  private hurtHero(index: number, base: number, show: boolean, fromZombie?: number) {
    const h = this.heroes[index];
    if (!h.alive) return;
    const amount = base * (this.barricadeFor > 0 ? 0.7 : 1) * (1 - h.armor);
    h.hp -= amount;
    if (show) this.events.push({ type: 'damage', target: 'hero', index, amount: Math.round(amount), from: fromZombie });
    if (h.hp <= 0) {
      h.hp = 0;
      h.alive = false;
    }
  }
}

/** Poder (⚡): resumo da força da equipe. */
export function teamPower(team: TeamMember[]) {
  return Math.round(
    team.reduce((s, { def, level, bonus, mult }) => {
      const st = heroStats(def, level, bonus, mult);
      const effHp = st.maxHp / (1 - st.armor) + st.regen * 30;
      return s + st.atk * st.speedMult * 10 + effHp;
    }, 0),
  );
}
