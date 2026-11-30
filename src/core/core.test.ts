import { describe, expect, it } from 'vitest';
import { HEROES } from '../data/heroes';
import { familyWeights, rollKill } from './drops';
import { createRng } from './rng';
import { synthesize } from './synthesis';
import { newGame, processKills } from './state';

describe('drops', () => {
  it('profissão aumenta o peso da família certa', () => {
    const mecanicos = HEROES.filter((h) => h.profession === 'mecanico');
    const w = familyWeights(mecanicos);
    expect(w.metal).toBeGreaterThan(w.tecido);
  });

  it('chefe sempre dá materiais', () => {
    const loot = rollKill(HEROES.slice(0, 5), 1, 'boss', createRng(1));
    expect(Object.values(loot.materials).reduce((s, n) => s + n, 0)).toBe(10);
  });
});

describe('síntese', () => {
  it('pity garante Épico', () => {
    const mats = Array(5).fill('metal_t1');
    const res = synthesize('arma', mats, 49, () => 0); // rng 0 → sempre "comum"
    expect(res.item.rarity).toBe('epico');
    expect(res.pityCounter).toBe(0);
  });

  it('recusa poucos materiais', () => {
    expect(() => synthesize('arma', ['metal_t1'], 0, createRng(1))).toThrow();
  });
});

describe('progressão', () => {
  it('10 abates avançam uma zona', () => {
    const s = newGame();
    processKills(s, 10, createRng(42));
    expect(s.zone).toBe(2);
    expect(s.gold).toBeGreaterThan(0);
  });
});
