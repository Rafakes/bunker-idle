import * as Phaser from 'phaser';
import type { Element } from '../data/types';
import { ZOMBIES } from '../data/zombies';

const ELEMENT_COLOR: Record<Element, number> = {
  fogo: 0xff6a3d,
  gelo: 0x7fd8ff,
  toxico: 0x8bd34a,
  eletrico: 0xffe14d,
  sombra: 0x9b6bff,
};

export interface BattleHooks {
  getHeroElements: () => Element[];
  getKillsPerSecond: () => number;
  onKill: () => void;
}

/**
 * Cena visual do combate. Só mostra — quem decide o loot é o core
 * (e no futuro, o servidor). Arte final entra depois (placeholders por agora).
 */
export class BattleScene extends Phaser.Scene {
  private zombies: Phaser.GameObjects.Rectangle[] = [];
  private spawnTimer = 0;

  constructor(private hooks: BattleHooks) {
    super('battle');
  }

  create() {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height - 20, width, 40, 0x2a2533);

    this.hooks.getHeroElements().forEach((el, i) => {
      const hero = this.add.rectangle(30 + i * 26, height - 56, 18, 32, ELEMENT_COLOR[el]).setStrokeStyle(2, 0x000000);
      this.tweens.add({ targets: hero, y: hero.y - 3, duration: 400 + i * 50, yoyo: true, repeat: -1 });
    });
  }

  update(_time: number, delta: number) {
    const { width, height } = this.scale;
    const interval = 1000 / Math.max(0.2, this.hooks.getKillsPerSecond());

    this.spawnTimer += delta;
    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      const def = ZOMBIES[Math.floor(Math.random() * ZOMBIES.length)];
      const z = this.add.rectangle(width + 10, height - 54, 20, 30, ELEMENT_COLOR[def.element]).setStrokeStyle(2, 0x111111);
      this.zombies.push(z);
    }

    for (const z of [...this.zombies]) {
      z.x -= delta * 0.08;
      if (z.x < 170) this.killZombie(z);
    }
  }

  private killZombie(z: Phaser.GameObjects.Rectangle) {
    this.zombies = this.zombies.filter((o) => o !== z);
    this.hooks.onKill();
    this.tweens.add({ targets: z, alpha: 0, scaleY: 0.2, duration: 200, onComplete: () => z.destroy() });
  }
}
