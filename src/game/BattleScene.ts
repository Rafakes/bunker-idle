import * as Phaser from 'phaser';
import type { Battle, BattleEvent } from '../core/combat';
import type { Element } from '../data/types';

const ELEMENT_COLOR: Record<Element, number> = {
  fogo: 0xff6a3d,
  gelo: 0x7fd8ff,
  toxico: 0x8bd34a,
  eletrico: 0xffe14d,
  sombra: 0x9b6bff,
};

export interface BattleHooks {
  getBattle: () => Battle;
  onEvents: (events: BattleEvent[]) => void;
}

const GROUND = 150;
const heroX = (i: number) => 28 + i * 30;
const zombieX = (i: number) => 230 + i * 44;

/**
 * Cena visual: só desenha o estado do motor de combate.
 * Placeholders (retângulos) até entrarem os sprites pixel art.
 */
export class BattleScene extends Phaser.Scene {
  private gfx!: Phaser.GameObjects.Graphics;
  private banner!: Phaser.GameObjects.Text;
  private walkIn = 0;

  constructor(private hooks: BattleHooks) {
    super('battle');
  }

  create() {
    this.gfx = this.add.graphics();
    this.banner = this.add
      .text(180, 40, '', { fontFamily: 'system-ui', fontSize: '18px', fontStyle: 'bold', color: '#f5b82e', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setAlpha(0);
  }

  update(_time: number, delta: number) {
    const battle = this.hooks.getBattle();
    battle.tick(delta / 1000);
    const events = battle.drainEvents();
    for (const e of events) this.showEvent(e, battle);
    this.hooks.onEvents(events);

    this.walkIn = Math.max(0, this.walkIn - delta / 400);
    this.draw(battle);
  }

  private draw(b: Battle) {
    const g = this.gfx;
    g.clear();
    g.fillStyle(0x2a2533).fillRect(0, GROUND + 14, 360, 40);

    // Torreta do Engenheiro
    if (b.turretFor > 0) g.fillStyle(0x9aa3b5).fillRect(heroX(b.heroes.length) - 2, GROUND, 12, 12);

    b.heroes.forEach((h, i) => {
      const x = heroX(i);
      const bob = Math.sin(this.time.now / 250 + i) * 1.5;
      g.fillStyle(ELEMENT_COLOR[h.def.element], h.alive ? 1 : 0.25);
      g.fillRect(x - 9, GROUND - 32 + bob, 18, 32);
      g.lineStyle(2, h.stunnedFor > 0 ? 0xffffff : 0x000000).strokeRect(x - 9, GROUND - 32 + bob, 18, 32);
      if (h.slowedFor > 0) g.fillStyle(0x7fd8ff, 0.35).fillRect(x - 9, GROUND - 32 + bob, 18, 32);
      if (h.poison) g.fillStyle(0x8bd34a).fillCircle(x + 8, GROUND - 36, 2.5);
      if (b.barricadeFor > 0 && h.def.heroClass === 'guarda') g.lineStyle(2, 0xf5b82e).strokeCircle(x, GROUND - 16, 22);
      if (h.alive) this.hpBar(x, GROUND - 42, 22, h.hp / h.maxHp, 0x4ec46e);
    });

    const offset = this.walkIn * 120;
    b.zombies.forEach((z, i) => {
      if (!z.alive) return;
      const boss = z.kind === 'boss';
      const w = boss ? 30 : 20;
      const hgt = boss ? 46 : 30;
      const x = zombieX(i) + offset;
      const alpha = z.invisibleFor > 0 ? 0.3 : 1;
      g.fillStyle(ELEMENT_COLOR[z.def.element], alpha).fillRect(x - w / 2, GROUND - hgt, w, hgt);
      if (z.magics.length > 1) g.fillStyle(ELEMENT_COLOR[z.magics[1]], alpha).fillRect(x - w / 2, GROUND - hgt, w, 6);
      g.lineStyle(2, z.kind === 'anomalous' ? 0xffffff : 0x111111, alpha).strokeRect(x - w / 2, GROUND - hgt, w, hgt);
      if (z.markedFor > 0) g.fillStyle(0xff3b3b).fillTriangle(x - 4, GROUND - hgt - 14, x + 4, GROUND - hgt - 14, x, GROUND - hgt - 8);
      this.hpBar(x, GROUND - hgt - 6, boss ? 36 : 24, z.hp / z.maxHp, 0xe5484d);
    });

    if (b.reviveIn > 0) {
      g.fillStyle(0x000000, 0.5).fillRect(0, 0, 360, 180);
    }
  }

  private hpBar(cx: number, y: number, w: number, pct: number, color: number) {
    this.gfx.fillStyle(0x000000, 0.7).fillRect(cx - w / 2 - 1, y - 1, w + 2, 5);
    this.gfx.fillStyle(color).fillRect(cx - w / 2, y, w * Math.max(0, pct), 3);
  }

  private showEvent(e: BattleEvent, b: Battle) {
    switch (e.type) {
      case 'damage': {
        const x = e.target === 'hero' ? heroX(e.index) : zombieX(e.index);
        const color = e.target === 'hero' ? '#ff8080' : e.crit ? '#f5b82e' : '#ffffff';
        this.floater(x, GROUND - 50, `${e.amount}`, color, e.crit ? 14 : 10);
        break;
      }
      case 'heal':
        this.floater(heroX(e.index), GROUND - 50, `+${e.amount}`, '#4ec46e', 11);
        break;
      case 'skill':
        this.floater(heroX(e.index), GROUND - 64, b.heroes[e.index]?.def.skill ?? '', '#f5b82e', 9);
        break;
      case 'magic': {
        const i = b.zombies.findIndex((z) => z.id === e.zombieId);
        this.floater(zombieX(Math.max(0, i)), GROUND - 64, e.name, '#c9a6ff', 9);
        break;
      }
      case 'newWave':
        this.walkIn = 1;
        if (e.boss) this.flash('⚠ CHEFE ⚠');
        break;
      case 'teamWiped':
        this.flash(e.wasBoss ? 'O chefe venceu…' : 'Equipe caiu!');
        break;
    }
  }

  private floater(x: number, y: number, text: string, color: string, size: number) {
    const t = this.add
      .text(x + Phaser.Math.Between(-6, 6), y, text, { fontFamily: 'system-ui', fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5);
    this.tweens.add({ targets: t, y: y - 18, alpha: 0, duration: 700, onComplete: () => t.destroy() });
  }

  private flash(text: string) {
    this.banner.setText(text).setAlpha(1);
    this.tweens.add({ targets: this.banner, alpha: 0, delay: 900, duration: 500 });
  }
}
