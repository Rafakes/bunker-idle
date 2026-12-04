import { BALANCE } from '../data/balance';
import type { Element, HeroDef, ItemStats, PassiveId, ZombieDef } from '../data/types';
import { STRONG_AGAINST, ZOMBIES } from '../data/zombies';
import type { KillKind } from './drops';
import type { Rng } from './rng';
import { isChapterBossZone } from '../data/campaign';

/**
 * Motor de combate determinístico (mesmo RNG → mesmo resultado).
 * Não sabe nada de Phaser: a cena só lê o estado e os eventos.
 * O mesmo código vai correr no servidor (Fase 4).
 */

const C = BALANCE.combat;

/** Segunda magia dos chefes, por zona. */
const BOSS_SECOND_MAGIC: Element[] = ['gelo', 'toxico', 'eletrico', 'sombra', 'fogo'];

const passive = (def: HeroDef, id: PassiveId) => def.passives.find((p) => p.id === id);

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
  crit: number;
  critMult: number;
  dodge: number;
  alive: boolean;
  attackTimer: number;
  skillTimer: number;
  attackCount: number;
  slowedFor: number;
  stunnedFor: number;
  poison: { dps: number; left: number } | null;
  /** Renascer (Fênix): já usou nesta onda */
  reborn: boolean;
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
  stunnedFor: number;
  /** queimadura/veneno causado pelos heróis */
  dot: { dps: number; left: number } | null;
}

export type BattleEvent =
  /** from: índice do herói (alvo zumbi) ou id do zumbi (alvo herói); turret = veio da torreta */
  | { type: 'damage'; target: 'hero' | 'zombie'; index: number; amount: number; crit?: boolean; from?: number; turret?: boolean; dodge?: boolean }
  | { type: 'heal'; index: number; amount: number; from?: number }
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
  /** Modo Bunker: fração da vida que os heróis vivos recuperam entre salas. */
  roomHeal?: number;
  /** Chance de zumbi anômalo (a Base/Rádio aumenta). */
  anomalousChance?: number;
}

export function heroStats(def: HeroDef, level: number, bonus: ItemStats = {}, m: StatMult = { atk: 1, hp: 1 }) {
  const mult = 1 + C.heroLevelGrowth * (level - 1);
  const d = (bonus.def ?? 0) + def.baseDef;
  return {
    maxHp: Math.round((def.baseHp * mult + (bonus.hp ?? 0)) * m.hp),
    atk: Math.round((def.baseAtk * mult + (bonus.atk ?? 0)) * m.atk * 10) / 10,
    armor: d / (d + 100),
    speedMult: 1 + (bonus.speed ?? 0) / 100,
    regen: bonus.heal ?? 0,
    crit: def.crit,
    critMult: def.critMult,
    dodge: def.dodge,
    /** ataques por segundo (para mostrar) */
    aps: (1 + (bonus.speed ?? 0) / 100) / def.atkSpeed,
  };
}

export function elementMult(attacker: Element, defender: Element) {
  return STRONG_AGAINST[attacker] === defender ? C.elementBonus : 1;
}

interface HitOpts {
  crit?: boolean;
  turret?: boolean;
  /** nunca erra invisíveis */
  sure?: boolean;
  /** golpe que já veio de uma cadeia/reflexo (não encadeia de novo) */
  echo?: boolean;
}

export class Battle {
  heroes: HeroUnit[];
  zombies: ZombieUnit[] = [];
  zone: number;
  wave: number;
  events: BattleEvent[] = [];
  /** Provocação (Barricada & cia): quem puxa, quanto tempo e quanto reduz */
  barricadeFor = 0;
  tauntBy = -1;
  tauntReduce = 0;
  /** Torreta: de quem, por quanto tempo, força e se acerta todos */
  turretFor = 0;
  turretTimer = 0;
  turretOwner = -1;
  turretMult = 0;
  turretAoe = false;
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
  private roomHeal: number;
  private accMs = 0;
  private nextId = 1;
  private rng: Rng;

  constructor(opts: BattleOptions) {
    this.rng = opts.rng;
    this.script = opts.script ? [...opts.script] : undefined;
    this.noRevive = !!opts.noRevive;
    this.roomHeal = opts.roomHeal ?? 0;
    this.anomalousChance = opts.anomalousChance ?? C.anomalousChance;
    this.zone = opts.zone;
    this.wave = opts.wave;
    this.heroes = opts.team.map(({ def, level, bonus, mult }) => {
      const s = heroStats(def, level, bonus, mult);
      return {
        def, level, hp: s.maxHp, maxHp: s.maxHp, atk: s.atk, armor: s.armor, speedMult: s.speedMult, regen: s.regen,
        crit: s.crit, critMult: s.critMult, dodge: s.dodge, alive: true,
        attackTimer: this.rng() * 0.5, skillTimer: def.skill.cd * 0.5,
        attackCount: 0, slowedFor: 0, stunnedFor: 0, poison: null, reborn: false,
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
    const hpScale = (C.zombieHpMult ?? 1) * BALANCE.zombieHpGrowth ** (this.zone - 1) * (1 + C.waveHpGrowth * (this.wave - 1)) * (C.earlyHp[this.zone - 1] ?? 1);
    const atkScale = C.zombieAtkGrowth ** (this.zone - 1) * (C.earlyAtk[this.zone - 1] ?? 1);
    this.zombies = [];
    for (const h of this.heroes) h.reborn = false;
    for (let i = 0; i < C.zombiesPerWave; i++) {
      const def = ZOMBIES[Math.floor(this.rng() * ZOMBIES.length)];
      const isBoss = boss && i === 0;
      const kind: KillKind = isBoss ? 'boss' : this.rng() < this.anomalousChance ? 'anomalous' : 'common';
      const chapter = isBoss && !this.script && isChapterBossZone(this.zone) && this.zone >= C.chapterBoss.fromZone;
      const hpMult = isBoss ? C.boss.hpMult * (chapter ? C.chapterBoss.hpMult : 1) : kind === 'anomalous' ? 3 : 1;
      const atkMult = isBoss ? C.boss.atkMult * (chapter ? C.chapterBoss.atkMult : 1) : kind === 'anomalous' ? 1.5 : 1;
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
        invisibleFor: 0, invisibleTimer: 3 + this.rng() * 3, markedFor: 0, stunnedFor: 0, dot: null,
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

  /** Soma de uma passiva de equipe entre os heróis vivos. */
  private teamBonus(id: PassiveId) {
    return this.heroes.reduce((s, h) => s + (h.alive ? passive(h.def, id)?.value ?? 0 : 0), 0);
  }

  private step(dt: number) {
    if (!this.heroes.length) return; // sem heróis (antes do baú inicial): nada acontece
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
          if (this.roomHeal > 0) for (const h of this.aliveHeroes()) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * this.roomHeal);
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
      Object.assign(h, { alive: true, hp: h.maxHp, slowedFor: 0, stunnedFor: 0, poison: null, reborn: false });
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
    const regen = h.regen + h.maxHp * this.teamBonus('teamRegen');
    if (regen > 0) h.hp = Math.min(h.maxHp, h.hp + regen * dt);
    h.slowedFor = Math.max(0, h.slowedFor - dt);
    if (h.stunnedFor > 0) {
      h.stunnedFor -= dt;
      return;
    }
    if (this.aliveZombies().length === 0) return;

    // Habilidade ativa (única de cada herói)
    h.skillTimer += dt;
    if (h.skillTimer >= h.def.skill.cd && this.useSkill(h, i)) h.skillTimer = 0;

    // Ataque básico
    h.attackTimer += (dt * h.speedMult) / (h.slowedFor > 0 ? 1.5 : 1);
    if (h.attackTimer >= h.def.atkSpeed) {
      h.attackTimer = 0;
      h.attackCount++;
      const target = this.frontZombie();
      if (!target) return;
      const crit = h.crit > 0 && this.rng() < h.crit;
      this.hitZombie(target, h.atk * (crit ? h.critMult : 1), h, { crit });
    }
  }

  private useSkill(h: HeroUnit, i: number): boolean {
    const s = h.def.skill;
    const mult = s.mult ?? 1;
    const front = this.frontZombie();
    switch (s.kind) {
      case 'taunt':
        this.barricadeFor = s.dur ?? 4;
        this.tauntBy = i;
        this.tauntReduce = s.reduce ?? 0.3;
        if (s.stun) for (const z of this.aliveZombies()) z.stunnedFor = Math.max(z.stunnedFor, s.stun);
        break;
      case 'snipe': {
        const t = s.target === 'weakest' ? [...this.aliveZombies()].sort((a, b) => a.hp - b.hp)[0] : front;
        if (!t) return false;
        this.hitZombie(t, h.atk * mult, h, { crit: true, sure: s.target === 'weakest' });
        break;
      }
      case 'volley':
        for (const z of this.aliveZombies()) {
          this.hitZombie(z, h.atk * mult, h);
          if (s.burn && z.alive) this.addDot(z, h.atk * s.burn, s.dur ?? 3);
        }
        break;
      case 'heal': {
        const hurt = this.aliveHeroes().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!hurt || hurt.hp >= hurt.maxHp) return false; // guarda a cura
        this.healHero(hurt, h.atk * mult + hurt.maxHp * (s.pct ?? 0.1), i);
        break;
      }
      case 'healAll': {
        const team = this.aliveHeroes();
        if (team.every((x) => x.hp >= x.maxHp && !x.poison)) return false;
        for (const x of team) this.healHero(x, h.atk * mult + x.maxHp * (s.pct ?? 0.08), i);
        break;
      }
      case 'turret':
        this.turretFor = s.dur ?? 10;
        this.turretTimer = 0;
        this.turretOwner = i;
        this.turretMult = mult;
        this.turretAoe = !!s.aoe;
        break;
      case 'mark':
        if (!front) return false;
        front.markedFor = s.dur ?? 5;
        this.hitZombie(front, h.atk * mult, h);
        break;
      case 'stunHit':
        if (!front) return false;
        front.stunnedFor = Math.max(front.stunnedFor, s.stun ?? 1.5);
        this.hitZombie(front, h.atk * mult, h);
        break;
      case 'barrage':
        for (let k = 0; k < (s.hits ?? 3); k++) {
          const t = this.frontZombie();
          if (t) this.hitZombie(t, h.atk * mult, h);
        }
        break;
      default:
        return false;
    }
    this.events.push({ type: 'skill', index: i, name: s.name });
    return true;
  }

  private healHero(x: HeroUnit, amount: number, from?: number) {
    const a = Math.round(amount);
    x.hp = Math.min(x.maxHp, x.hp + a);
    x.poison = null;
    this.events.push({ type: 'heal', index: this.heroes.indexOf(x), amount: a, from });
  }

  private stepTurret(dt: number) {
    if (this.turretFor <= 0) return;
    this.turretFor -= dt;
    this.turretTimer += dt;
    const owner = this.heroes[this.turretOwner];
    if (this.turretTimer >= 0.5 && owner) {
      this.turretTimer = 0;
      const targets = this.turretAoe ? this.aliveZombies() : [this.frontZombie()].filter((z): z is ZombieUnit => !!z);
      for (const t of targets) this.hitZombie(t, owner.atk * this.turretMult, owner, { turret: true });
    }
  }

  private frontZombie(): ZombieUnit | undefined {
    return this.aliveZombies()[0];
  }

  private addDot(z: ZombieUnit, dps: number, dur: number) {
    if (!z.dot || z.dot.dps * z.dot.left < dps * dur) z.dot = { dps, left: dur };
  }

  private hitZombie(z: ZombieUnit, base: number, from: HeroUnit, o: HitOpts = {}) {
    if (!z.alive) return;
    const sees = o.sure || from.def.heroClass === 'medico' || !!passive(from.def, 'trueSight');
    // Sombra: 50% de falhar enquanto invisível, exceto quem enxerga no escuro
    if (z.invisibleFor > 0 && !sees && this.rng() < 0.5) return;
    let mult = elementMult(from.def.element, z.def.element);
    if (from.def.heroClass === 'medico' && z.def.element === 'sombra') mult = C.elementBonus;
    if (z.markedFor > 0) mult *= 1.25;
    const exe = passive(from.def, 'execute');
    if (exe && z.hp / z.maxHp < 0.3) mult *= 1 + (exe.value ?? 0);
    mult *= 1 + this.teamBonus('teamAtk');
    const amount = Math.max(1, Math.round(base * mult));
    z.hp -= amount;
    const fromIndex = this.heroes.indexOf(from);
    this.events.push({ type: 'damage', target: 'zombie', index: this.zombies.indexOf(z), amount, crit: o.crit, from: fromIndex, turret: o.turret });
    if (z.hp <= 0) {
      this.killZombie(z);
    } else {
      const poison = passive(from.def, 'poisonHits');
      if (poison) this.addDot(z, from.atk * (poison.value ?? 0.2), 3);
      const burn = passive(from.def, 'burnHits');
      if (burn) this.addDot(z, from.atk * (burn.value ?? 0.3), 3);
      const cb = passive(from.def, 'critBurn');
      if (cb && o.crit) this.addDot(z, from.atk * (cb.value ?? 0.4), 3);
    }
    // Faísca em cadeia: pula para outro zumbi
    const chain = passive(from.def, 'chain');
    if (chain && !o.echo) {
      const other = this.aliveZombies().find((x) => x !== z);
      if (other) this.hitZombie(other, base * (chain.value ?? 0.4), from, { echo: true, sure: true });
    }
  }

  private killZombie(z: ZombieUnit) {
    if (!z.alive) return;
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

    if (z.dot) {
      z.hp -= z.dot.dps * dt;
      z.dot.left -= dt;
      if (z.dot.left <= 0) z.dot = null;
      if (z.hp <= 0) {
        this.killZombie(z);
        return;
      }
    }

    if (z.magics.includes('sombra')) {
      z.invisibleFor = Math.max(0, z.invisibleFor - dt);
      z.invisibleTimer -= dt;
      if (z.invisibleTimer <= 0) {
        z.invisibleFor = 2;
        z.invisibleTimer = 6;
        this.events.push({ type: 'magic', zombieId: z.id, name: 'Invisível' });
      }
    }

    if (z.stunnedFor > 0) {
      z.stunnedFor -= dt;
      return;
    }

    z.attackTimer -= dt;
    if (z.attackTimer > 0) return;
    z.attackTimer = 1.2;
    z.attackCount++;

    const targetIndex = this.zombieTarget(z);
    if (targetIndex < 0) return;
    const h = this.heroes[targetIndex];
    this.hurtHero(targetIndex, z.atk, true, z);
    if (!h.alive) return;

    const steady = !!passive(h.def, 'unshakable');
    if (z.magics.includes('gelo') && !steady) h.slowedFor = 3;
    if (z.magics.includes('toxico')) h.poison = { dps: z.atk * 0.3, left: 3 };
    if (z.magics.includes('eletrico') && z.attackCount % 3 === 0 && !steady) {
      h.stunnedFor = 1.5;
      this.events.push({ type: 'magic', zombieId: z.id, name: 'Atordoado' });
    }
  }

  /**
   * Provocação puxa os golpes para quem a usou. Senão: Sombrios (não-chefe) atacam o
   * ÚLTIMO herói vivo (pegam quem fica atrás); os outros atacam o PRIMEIRO.
   */
  private zombieTarget(z: { def: { element: string }; kind: string }): number {
    if (this.barricadeFor > 0 && this.heroes[this.tauntBy]?.alive) return this.tauntBy;
    if (z.def.element === 'sombra' && z.kind !== 'boss') {
      for (let i = this.heroes.length - 1; i >= 0; i--) if (this.heroes[i].alive) return i;
      return -1;
    }
    return this.heroes.findIndex((h) => h.alive);
  }

  private hurtHero(index: number, base: number, show: boolean, from?: ZombieUnit) {
    const h = this.heroes[index];
    if (!h.alive) return;
    if (from && h.dodge > 0 && this.rng() < h.dodge) {
      this.events.push({ type: 'damage', target: 'hero', index, amount: 0, from: from.id, dodge: true });
      return;
    }
    const reduce = Math.min(0.75, (this.barricadeFor > 0 ? this.tauntReduce : 0) + this.teamBonus('teamReduce'));
    const amount = base * (1 - reduce) * (1 - h.armor);
    h.hp -= amount;
    if (show) this.events.push({ type: 'damage', target: 'hero', index, amount: Math.round(amount), from: from?.id });
    if (from?.alive) {
      const refl = passive(h.def, 'reflect');
      if (refl) this.hitZombie(from, amount * (refl.value ?? 0.2), h, { echo: true, sure: true });
      const ember = passive(h.def, 'burnAttackers');
      if (ember && from.alive) this.addDot(from, h.atk * (ember.value ?? 0.5), 3);
    }
    if (h.hp <= 0) {
      if (passive(h.def, 'rebirth') && !h.reborn) {
        h.reborn = true;
        h.hp = h.maxHp * 0.5;
        h.poison = null;
        this.events.push({ type: 'skill', index, name: 'Renascer!' });
        return;
      }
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
      const effHp = st.maxHp / (1 - st.armor) / (1 - st.dodge) + st.regen * 30;
      const dps = st.atk * st.aps * (1 + st.crit * (st.critMult - 1));
      return s + dps * 12 + effHp + def.passives.length * 40 * level;
    }, 0),
  );
}
