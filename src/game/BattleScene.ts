import { chapterOf, isChapterBossZone } from '../data/campaign';
import { HEROES } from '../data/heroes';
import * as Phaser from 'phaser';
import { drawBunkerBackground, drawZoneBackground, GROUND_Y, themeForZone, type Weather } from '../art/backgrounds';
import { gridToCanvas, heroFrames, zombieFrames } from '../art/sprites';
import type { Battle, BattleEvent, ZombieUnit } from '../core/combat';
import type { Element } from '../data/types';
import { sfx } from './sfx';

const ELEMENT_COLOR: Record<Element, number> = {
  fogo: 0xff6a3d,
  gelo: 0x7fd8ff,
  toxico: 0x8bd34a,
  eletrico: 0xffe14d,
  sombra: 0x9b6bff,
};
const ELEMENTS: Element[] = ['fogo', 'gelo', 'toxico', 'eletrico', 'sombra'];
/** Todos os heróis do jogo (gerar a textura de cada um; faltar um = quadrado verde). */
const HERO_IDS = HEROES.map((h) => h.id);

export interface BattleHooks {
  /** Avança o jogo `deltaMs` e devolve os eventos desse intervalo (quem manda é o controlador). */
  step: (deltaMs: number) => BattleEvent[];
  getBattle: () => Battle;
  /** Identidade da luta: se mudar, a cena recria os personagens. */
  battleKey: () => string;
  isBunker: () => boolean;
}

const SCALE = 2;
/** Nº de heróis na luta atual: o 1º da fila (quem apanha) fica mais perto dos zumbis. */
let teamN = 1;
const heroX = (i: number) => 26 + (teamN - 1 - i) * 31;
const zombieX = (i: number) => 236 + i * 44;

interface HeroView {
  sprite: Phaser.GameObjects.Sprite;
  lunge: { x: number };
  flashUntil: number;
  level?: number;
}
interface ZombieView {
  sprite: Phaser.GameObjects.Sprite;
  element: Element;
  enterAt: number;
  lunge: { x: number };
  flashUntil: number;
  dying: boolean;
  slot: number;
  boss: boolean;
}
interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; gravity: number;
}
interface Tracer {
  x1: number; y1: number; x2: number; y2: number; color: number; until: number; width: number;
}
interface Ring {
  x: number; y: number; r: number; max: number; color: number; life: number;
}

/**
 * Cena visual do combate em pixel art. Só desenha o estado do motor (core/combat.ts):
 * nada aqui decide dano ou prêmios.
 */
export class BattleScene extends Phaser.Scene {
  private bg!: Phaser.GameObjects.Image;
  private bgKey = '';
  private under!: Phaser.GameObjects.Graphics;
  private over!: Phaser.GameObjects.Graphics;
  private banner!: Phaser.GameObjects.Text;
  private battleRef: Battle | null = null;
  private boundKey = '';
  private heroViews: HeroView[] = [];
  private zombieViews = new Map<number, ZombieView>();
  private particles: Particle[] = [];
  private weather: Particle[] = [];
  private weatherKind: Weather = 'none';
  private tracers: Tracer[] = [];
  private rings: Ring[] = [];

  constructor(private hooks: BattleHooks) {
    super('battle');
  }

  create() {
    // Texturas dos personagens (2 quadros cada) geradas a partir da pixel art
    for (const id of HERO_IDS) {
      const { frames, palette } = heroFrames(id);
      frames.forEach((f, i) => this.textures.addCanvas(`hero_${id}_${i}`, gridToCanvas(f, palette)));
    }
    for (const el of ELEMENTS) {
      const { frames, palette } = zombieFrames(el);
      frames.forEach((f, i) => this.textures.addCanvas(`zombie_${el}_${i}`, gridToCanvas(f, palette)));
    }
    this.bg = this.add.image(0, 0, '__DEFAULT').setOrigin(0).setDepth(0);
    this.under = this.add.graphics().setDepth(1);
    this.over = this.add.graphics().setDepth(20);
    this.banner = this.add
      .text(180, 46, '', { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#f5b82e', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(30)
      .setAlpha(0);
  }

  update(time: number, delta: number) {
    const events = this.hooks.step(delta);
    const battle = this.hooks.getBattle();
    const key = this.hooks.battleKey();
    if (key !== this.boundKey) this.bindBattle(battle, key);
    else if (battle !== this.battleRef) this.adoptBattle(battle);
    this.updateBackground(battle);
    for (const e of events) this.showEvent(e, battle, time);

    this.syncHeroes(battle, time);
    this.syncZombies(battle, time);
    this.stepParticles(delta / 1000);
    this.drawOverlay(battle, time);
  }

  // ───────── Montagem ─────────

  /** Mesma luta reconstruída (o servidor confirmou): troca a referência sem recriar nada. */
  private adoptBattle(battle: Battle) {
    this.battleRef = battle;
    if (this.heroViews.length !== battle.heroes.length) this.bindBattle(battle, this.boundKey);
  }

  private bindBattle(battle: Battle, key: string) {
    this.battleRef = battle;
    this.boundKey = key;
    this.heroViews.forEach((v) => v.sprite.destroy());
    this.zombieViews.forEach((v) => v.sprite.destroy());
    this.zombieViews.clear();
    teamN = battle.heroes.length;
    this.heroViews = battle.heroes.map((h, i) => ({
      sprite: this.add.sprite(heroX(i), GROUND_Y, `hero_${h.def.id}_0`).setOrigin(0.5, 1).setScale(SCALE).setDepth(5 + i),
      lunge: { x: 0 },
      flashUntil: 0,
    }));
  }

  private updateBackground(battle: Battle) {
    const bunker = this.hooks.isBunker();
    const key = bunker ? 'bg_bunker' : `bg_zone_${battle.zone}`;
    if (key === this.bgKey) return;
    if (!this.textures.exists(key)) {
      this.textures.addCanvas(key, bunker ? drawBunkerBackground() : drawZoneBackground(battle.zone));
    }
    this.bg.setTexture(key);
    this.bgKey = key;
    this.weatherKind = bunker ? 'dust' : themeForZone(battle.zone).weather;
    this.weather = [];
  }

  // ───────── Personagens ─────────

  private syncHeroes(battle: Battle, time: number) {
    battle.heroes.forEach((h, i) => {
      const v = this.heroViews[i];
      if (!v) return;
      const s = v.sprite;
      if (!h.alive) {
        s.setTexture(`hero_${h.def.id}_0`).setAngle(-90).setPosition(heroX(i), GROUND_Y - 2).setAlpha(0.45);
        s.setTint(0x777777).setTintMode(Phaser.TintModes.MULTIPLY);
        return;
      }
      if (v.level && h.level > v.level) this.levelUp(i);
      v.level = h.level;
      const bob = Math.round(Math.sin(time / 260 + i) * 0.8);
      const walking = battle.zombies.length === 0 && battle.reviveIn <= 0;
      const frame = walking ? Math.floor(time / 180) % 2 : 0;
      s.setTexture(`hero_${h.def.id}_${frame}`).setAngle(0).setAlpha(1);
      s.setPosition(heroX(i) + v.lunge.x, GROUND_Y + (walking ? 0 : bob));
      if (time < v.flashUntil) s.setTint(0xff8080).setTintMode(Phaser.TintModes.MULTIPLY);
      else if (h.slowedFor > 0) s.setTint(0x9fdcff).setTintMode(Phaser.TintModes.MULTIPLY);
      else if (h.poison) s.setTint(Math.sin(time / 120) > 0 ? 0xa8ff7a : 0xffffff).setTintMode(Phaser.TintModes.MULTIPLY);
      else s.clearTint();
    });
  }

  private ensureZombie(z: ZombieUnit, slot: number, time: number) {
    let v = this.zombieViews.get(z.id);
    if (!v) {
      const boss = z.kind === 'boss';
      v = {
        sprite: this.add
          .sprite(zombieX(slot) + 140, GROUND_Y, `zombie_${z.def.element}_0`)
          .setOrigin(0.5, 1)
          .setScale(boss ? SCALE * 1.6 : SCALE)
          .setFlipX(true)
          .setDepth(boss ? 10 : 11 + slot),
        element: z.def.element,
        enterAt: time + slot * 120,
        lunge: { x: 0 },
        flashUntil: 0,
        dying: false,
        slot,
        boss,
      };
      this.zombieViews.set(z.id, v);
    }
    return v;
  }

  private syncZombies(battle: Battle, time: number) {
    const present = new Set<number>();
    battle.zombies.forEach((z, slot) => {
      present.add(z.id);
      const v = this.ensureZombie(z, slot, time);
      if (!z.alive) {
        this.killView(v, time);
        return;
      }
      const t = Math.min(1, Math.max(0, (time - v.enterAt) / 650));
      const enter = (1 - t) * 140;
      const frame = Math.floor((time + slot * 90) / 300) % 2;
      const s = v.sprite;
      s.setTexture(`zombie_${z.def.element}_${frame}`);
      s.setPosition(zombieX(slot) + enter + v.lunge.x, GROUND_Y);
      s.setAlpha(z.invisibleFor > 0 ? 0.28 : 1);
      if (time < v.flashUntil) s.setTint(0x555555).setTintMode(Phaser.TintModes.ADD);
      else if (z.kind === 'anomalous') s.setTint(Math.sin(time / 150) > 0 ? 0xffffff : 0xffe7a8).setTintMode(Phaser.TintModes.ADD);
      else s.clearTint();
    });
    // Zumbis que saíram do combate (onda limpa / equipe caiu)
    for (const [id, v] of this.zombieViews) if (!present.has(id)) this.killView(v, time);
  }

  private killView(v: ZombieView, _time: number) {
    if (v.dying) return;
    v.dying = true;
    const s = v.sprite;
    this.burst(s.x, s.y - 14, ELEMENT_COLOR[v.element], v.boss ? 26 : 12, 70);
    s.setTint(0x555555).setTintMode(Phaser.TintModes.MULTIPLY);
    this.tweens.add({
      targets: s,
      angle: 90,
      y: s.y + 4,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeIn',
      onComplete: () => {
        s.destroy();
        for (const [id, view] of this.zombieViews) if (view === v) this.zombieViews.delete(id);
      },
    });
  }

  // ───────── Eventos → efeitos ─────────

  private zombieViewAt(battle: Battle, index: number) {
    const z = battle.zombies[index];
    return z ? this.zombieViews.get(z.id) : undefined;
  }

  private showEvent(e: BattleEvent, b: Battle, time: number) {
    switch (e.type) {
      case 'damage':
        if (e.target === 'zombie') this.onHeroHit(e, b, time);
        else this.onZombieHit(e, b, time);
        break;
      case 'heal': {
        const x = heroX(e.index);
        this.floater(x, GROUND_Y - 44, `+${e.amount}`, '#6dff8a', 10);
        for (let i = 0; i < 10; i++) this.spawn(x + (Math.random() - 0.5) * 16, GROUND_Y - 10 - Math.random() * 20, 0, -20 - Math.random() * 20, 0x6dff8a, 0.8, 1, 0);
        break;
      }
      case 'skill': {
        const hero = b.heroes[e.index];
        this.floater(heroX(e.index), GROUND_Y - 56, e.name, '#f5b82e', 8);
        if (hero?.def.heroClass === 'guarda') this.rings.push({ x: heroX(e.index), y: GROUND_Y - 16, r: 4, max: 26, color: 0xf5b82e, life: 0.4 });
        if (hero?.def.heroClass === 'incendiario') {
          b.zombies.forEach((z, i) => z.alive && this.burst(zombieX(i), GROUND_Y - 6, 0xff7a2f, 14, 50, -40));
        }
        if (hero?.def.heroClass === 'batedor') {
          const v = this.heroViews[e.index];
          if (v) this.tweens.add({ targets: v.lunge, x: 26, duration: 90, yoyo: true });
        }
        break;
      }
      case 'magic': {
        const idx = b.zombies.findIndex((z) => z.id === e.zombieId);
        const v = this.zombieViews.get(e.zombieId);
        const x = v?.sprite.x ?? zombieX(Math.max(0, idx));
        this.floater(x, GROUND_Y - 56, e.name, '#c9a6ff', 8);
        if (e.name === 'Explosão') {
          this.rings.push({ x, y: GROUND_Y - 12, r: 4, max: 60, color: 0xff6a3d, life: 0.45 });
          this.burst(x, GROUND_Y - 12, 0xffb02e, 24, 110);
          this.cameras.main.shake(140, 0.006);
        } else if (e.name === 'Invisível') {
          this.burst(x, GROUND_Y - 16, 0x9b6bff, 10, 30);
        } else if (e.name === 'Atordoado') {
          this.burst(x, GROUND_Y - 20, 0xffe14d, 8, 60);
        }
        break;
      }
      case 'newWave':
        if (e.boss) {
          this.bossName = !this.hooks.isBunker() && isChapterBossZone(b.zone) ? chapterOf(b.zone).boss.toUpperCase() : '';
          this.flash(this.bossName ? `⚠ ${this.bossName} ⚠` : '⚠ CHEFE ⚠');
          sfx.bossWarn();
        }
        break;
      case 'kill':
        if (e.kind === 'boss') {
          this.cameras.main.shake(400, 0.014);
          this.cameras.main.flash(180, 255, 230, 140);
          this.flash(this.bossName ? `${this.bossName} CAIU!` : 'CHEFE DERROTADO!');
          this.bossName = '';
          sfx.boss();
        } else if (e.kind === 'anomalous') {
          this.cameras.main.flash(120, 200, 160, 255);
          sfx.drop();
        } else sfx.kill();
        break;
      case 'teamWiped':
        this.flash(e.wasBoss ? 'O chefe venceu…' : 'Equipe caiu!');
        break;
    }
  }

  private onHeroHit(e: Extract<BattleEvent, { type: 'damage' }>, b: Battle, time: number) {
    const target = this.zombieViewAt(b, e.index);
    const tx = target?.sprite.x ?? zombieX(e.index);
    const ty = GROUND_Y - (target?.boss ? 22 : 16);
    // pisca só se não piscou há pouco (senão o chefe fica sempre branco)
    if (target && time > target.flashUntil + 120) target.flashUntil = time + 50;
    this.floater(tx, GROUND_Y - (target?.boss ? 52 : 40), `${e.amount}`, e.crit ? '#ffe14d' : '#ffffff', e.crit ? 13 : 9);
    if (e.crit) this.cameras.main.shake(90, 0.004);
    sfx.hit(!!e.crit);

    const from = e.from ?? -1;
    const hero = b.heroes[from];
    if (!hero) return;
    const hx = heroX(from) + 8;
    const hy = GROUND_Y - 18;

    if (e.turret) {
      const tx0 = heroX(-1) + 4;
      this.tracers.push({ x1: tx0, y1: GROUND_Y - 8, x2: tx, y2: ty, color: 0xffe14d, until: time + 60, width: 1 });
      return;
    }
    const v = this.heroViews[from];
    if (v && hero.def.heroClass !== 'incendiario') this.tweens.add({ targets: v.lunge, x: 4, duration: 60, yoyo: true });

    switch (hero.def.heroClass) {
      case 'atirador':
        this.tracers.push({ x1: hx + 8, y1: hy + 2, x2: tx, y2: ty, color: e.crit ? 0xffe14d : 0xfff2b0, until: time + 70, width: e.crit ? 2 : 1 });
        this.burst(hx + 10, hy + 2, 0xffe14d, 3, 40);
        break;
      case 'incendiario':
        this.burst(tx, ty, 0xff7a2f, 6, 40, -30);
        break;
      case 'medico':
        this.tracers.push({ x1: hx, y1: hy, x2: tx, y2: ty, color: 0xfff7d6, until: time + 80, width: 2 });
        break;
      default:
        // corte rápido no alvo
        this.tracers.push({ x1: tx - 6, y1: ty - 6, x2: tx + 6, y2: ty + 6, color: 0xffffff, until: time + 70, width: 1 });
        this.burst(tx, ty, ELEMENT_COLOR[hero.def.element], 4, 50);
    }
  }

  private onZombieHit(e: Extract<BattleEvent, { type: 'damage' }>, _b: Battle, time: number) {
    const v = this.heroViews[e.index];
    if (v && time > v.flashUntil + 150) v.flashUntil = time + 70;
    const x = heroX(e.index);
    if (e.dodge) {
      this.floater(x, GROUND_Y - 40, 'Esquiva', '#9be7ff', 8);
      return;
    }
    this.floater(x, GROUND_Y - 40, `${e.amount}`, '#ff8080', 9);
    if (e.from !== undefined) {
      const z = this.zombieViews.get(e.from);
      if (z) this.tweens.add({ targets: z.lunge, x: -6, duration: 80, yoyo: true });
    }
    this.burst(x + 4, GROUND_Y - 18, 0xc0303a, 4, 40);
  }

  // ───────── Partículas e camada de cima ─────────

  private spawn(x: number, y: number, vx: number, vy: number, color: number, life: number, size = 1, gravity = 120) {
    this.particles.push({ x, y, vx, vy, life, max: life, color, size, gravity });
  }

  private burst(x: number, y: number, color: number, n: number, speed: number, lift = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.6);
      this.spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp + lift, color, 0.35 + Math.random() * 0.35, Math.random() < 0.3 ? 2 : 1);
    }
  }

  private stepParticles(dt: number) {
    for (const p of this.particles) {
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < GROUND_Y + 4);
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);

    for (const r of this.rings) {
      r.life -= dt;
      r.r += (r.max / 0.4) * dt;
    }
    this.rings = this.rings.filter((r) => r.life > 0);

    // Clima
    const kind = this.weatherKind;
    if (kind !== 'none' && this.weather.length < 36) {
      const up = kind === 'embers' || kind === 'spores';
      const color = { snow: 0xffffff, embers: 0xff8a3d, spores: 0xb6e83a, ash: 0xb79bff, dust: 0x8a84a8, none: 0 }[kind];
      this.weather.push({
        x: Math.random() * 380 - 10,
        y: up ? GROUND_Y + 2 : -4,
        vx: (Math.random() - 0.5) * 10 + (kind === 'dust' ? 8 : 0),
        vy: up ? -8 - Math.random() * 10 : kind === 'snow' ? 10 + Math.random() * 10 : 6 + Math.random() * 6,
        life: 12, max: 12, color, size: kind === 'snow' && Math.random() < 0.3 ? 2 : 1, gravity: 0,
      });
    }
    for (const w of this.weather) {
      w.x += (w.vx + Math.sin(w.y / 12) * 4) * dt;
      w.y += w.vy * dt;
      w.life -= dt;
    }
    this.weather = this.weather.filter((w) => w.life > 0 && w.y > -6 && w.y < GROUND_Y + 6);
  }

  private drawOverlay(b: Battle, time: number) {
    const g = this.under;
    g.clear();
    // Sombras
    g.fillStyle(0x000000, 0.35);
    b.heroes.forEach((h, i) => h.alive && g.fillEllipse(heroX(i), GROUND_Y + 1, 20, 4));
    for (const v of this.zombieViews.values()) {
      if (v.dying) continue;
      if (v.boss) {
        g.fillStyle(0xff2a2a, 0.18 + Math.sin(time / 200) * 0.06).fillEllipse(v.sprite.x, GROUND_Y, 54, 10);
        g.fillStyle(0x000000, 0.35);
      }
      g.fillEllipse(v.sprite.x, GROUND_Y + 1, v.boss ? 34 : 20, 4);
    }

    const o = this.over;
    o.clear();

    // Clima por trás dos efeitos
    for (const w of this.weather) o.fillStyle(w.color, Math.min(1, w.life / 2) * 0.7).fillRect(Math.round(w.x), Math.round(w.y), w.size, w.size);

    // Torreta do Engenheiro
    if (b.turretFor > 0) {
      const x = heroX(-1) - 2;
      o.fillStyle(0x1a1420).fillRect(x - 1, GROUND_Y - 11, 12, 12);
      o.fillStyle(0x6b7280).fillRect(x, GROUND_Y - 10, 10, 6);
      o.fillStyle(0x9aa3b5).fillRect(x + 6, GROUND_Y - 9, 8, 2);
      o.fillStyle(0x3a3f4a).fillRect(x + 2, GROUND_Y - 4, 6, 4);
      if (Math.floor(time / 150) % 2) o.fillStyle(0xff3b3b).fillRect(x + 2, GROUND_Y - 9, 2, 2);
    }

    // Barricada, atordoado, alvo marcado
    b.heroes.forEach((h, i) => {
      if (!h.alive) return;
      const x = heroX(i);
      if (b.barricadeFor > 0 && b.tauntBy === i) {
        o.lineStyle(1, 0xf5b82e, 0.6 + Math.sin(time / 90) * 0.3).strokeRect(x - 15, GROUND_Y - 38, 30, 40);
      }
      if (h.stunnedFor > 0) {
        for (let k = 0; k < 3; k++) {
          const a = time / 200 + (k * Math.PI * 2) / 3;
          o.fillStyle(0xffe14d).fillRect(Math.round(x + Math.cos(a) * 8), Math.round(GROUND_Y - 38 + Math.sin(a) * 2), 2, 2);
        }
      }
      this.hpBar(x, GROUND_Y - 40, 20, h.hp / h.maxHp, 0x4ec46e);
    });

    b.zombies.forEach((z) => {
      if (!z.alive) return;
      const v = this.zombieViews.get(z.id);
      if (!v || v.dying) return;
      const top = GROUND_Y - (v.boss ? 56 : 36);
      const x = v.sprite.x;
      if (v.boss) {
        // coroa de chefe
        o.fillStyle(0xf5b82e).fillRect(x - 6, top + 2, 12, 3).fillRect(x - 6, top - 1, 2, 3).fillRect(x - 1, top - 2, 2, 4).fillRect(x + 4, top - 1, 2, 3);
        if (z.magics[1]) o.fillStyle(ELEMENT_COLOR[z.magics[1]]).fillRect(x - 1, top + 2, 2, 2);
      }
      if (z.markedFor > 0) o.fillStyle(0xff3b3b).fillTriangle(x - 3, top - 8, x + 3, top - 8, x, top - 4);
      if (z.stunnedFor > 0) {
        for (let k = 0; k < 3; k++) {
          const a = time / 200 + (k * Math.PI * 2) / 3;
          o.fillStyle(0xffe14d).fillRect(Math.round(x + Math.cos(a) * 8), Math.round(top - 4 + Math.sin(a) * 2), 2, 2);
        }
      }
      if (z.dot && Math.random() < 0.3) this.spawn(x - 4 + Math.random() * 8, GROUND_Y - 10 - Math.random() * 16, 0, -20, Math.random() < 0.5 ? 0xff7a2f : 0xb6e83a, 0.4);
      this.hpBar(x, top - (v.boss ? 6 : 0), v.boss ? 36 : 20, z.hp / z.maxHp, 0xe5484d);
    });

    // Tiros, anéis e partículas
    this.tracers = this.tracers.filter((t) => t.until > time);
    for (const t of this.tracers) o.lineStyle(t.width, t.color, 1).lineBetween(t.x1, t.y1, t.x2, t.y2);
    for (const r of this.rings) o.lineStyle(2, r.color, Math.max(0, r.life / 0.45)).strokeCircle(r.x, r.y, r.r);
    for (const p of this.particles) o.fillStyle(p.color, Math.min(1, (p.life / p.max) * 1.5)).fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);

    if (b.reviveIn > 0) o.fillStyle(0x000000, 0.45).fillRect(0, 0, 360, 180);
  }

  private hpBar(cx: number, y: number, w: number, pct: number, color: number) {
    const x = Math.round(cx - w / 2);
    this.over.fillStyle(0x000000, 0.8).fillRect(x - 1, y - 1, w + 2, 4);
    this.over.fillStyle(0x3a1a1a).fillRect(x, y, w, 2);
    this.over.fillStyle(color).fillRect(x, y, Math.round(w * Math.max(0, pct)), 2);
  }

  private floater(x: number, y: number, text: string, color: string, size: number) {
    const t = this.add
      .text(Math.round(x + Phaser.Math.Between(-5, 5)), y, text, { fontFamily: 'monospace', fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(25);
    this.tweens.add({ targets: t, y: y - 16, alpha: 0, duration: 700, onComplete: () => t.destroy() });
  }

  /** Herói subiu de nível: luz dourada a subir. */
  private levelUp(i: number) {
    const x = heroX(i);
    this.floater(x, GROUND_Y - 50, 'NÍVEL!', '#ffe14d', 9);
    for (let k = 0; k < 14; k++) this.spawn(x + (Math.random() - 0.5) * 18, GROUND_Y - Math.random() * 10, 0, -40 - Math.random() * 40, 0xffe14d, 0.9, 1, 0);
    sfx.level();
  }

  /** Nome do chefe de capítulo em luta (vazio nos chefes comuns). */
  private bossName = '';

  private flash(text: string) {
    this.banner.setText(text).setAlpha(1).setScale(1.3);
    this.tweens.add({ targets: this.banner, scale: 1, duration: 200 });
    this.tweens.add({ targets: this.banner, alpha: 0, delay: 1000, duration: 500 });
  }
}
