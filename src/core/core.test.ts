import { describe, expect, it } from 'vitest';
import { HEROES } from '../data/heroes';
import { BALANCE } from '../data/balance';
import { Battle, elementMult, type BattleEvent } from './combat';
import { familyWeights, rollKill } from './drops';
import { createRng } from './rng';
import { synthesize } from './synthesis';
import { grantXp, migrate, newGame, offlineProgress, onTeamWiped, onWaveCleared, teamWithLevels } from './state';

function simulate(battle: Battle, seconds: number) {
  const events: BattleEvent[] = [];
  for (let t = 0; t < seconds * 10; t++) {
    battle.tick(0.1);
    const evs = battle.drainEvents();
    events.push(...evs);
    if (evs.some((e) => e.type === 'waveCleared')) battle.setWave(battle.zone, battle.wave); // onda seguinte igual

  }
  return events;
}

describe('drops', () => {
  it('profissão aumenta o peso da família certa', () => {
    const w = familyWeights(HEROES.filter((h) => h.profession === 'mecanico'));
    expect(w.metal).toBeGreaterThan(w.tecido);
  });

  it('chefe sempre dá materiais', () => {
    const loot = rollKill(HEROES.slice(0, 5), 1, 'boss', createRng(1));
    expect(Object.values(loot.materials).reduce((s, n) => s + n, 0)).toBe(10);
  });
});

describe('síntese', () => {
  it('pity garante Épico', () => {
    const res = synthesize('arma', Array(5).fill('metal_t1'), 49, () => 0);
    expect(res.item.rarity).toBe('epico');
    expect(res.pityCounter).toBe(0);
  });

  it('recusa poucos materiais', () => {
    expect(() => synthesize('arma', ['metal_t1'], 0, createRng(1))).toThrow();
  });
});

describe('combate', () => {
  it('vantagem elemental: gelo forte contra fogo', () => {
    expect(elementMult('gelo', 'fogo')).toBe(1.5);
    expect(elementMult('fogo', 'toxico')).toBe(1);
  });

  it('equipe inicial limpa a 1ª onda da zona 1', () => {
    const b = new Battle({ team: teamWithLevels(newGame()), zone: 1, wave: 1, rng: createRng(7) });
    const events = simulate(b, 30);
    expect(events.some((e) => e.type === 'waveCleared')).toBe(true);
    expect(events.filter((e) => e.type === 'kill').length).toBeGreaterThanOrEqual(BALANCE.combat.zombiesPerWave);
  });

  it('habilidades são usadas (médico cura, guarda faz barricada)', () => {
    const b = new Battle({ team: teamWithLevels(newGame()), zone: 3, wave: 5, rng: createRng(3) });
    const events = simulate(b, 30);
    expect(events.some((e) => e.type === 'heal')).toBe(true);
    expect(events.some((e) => e.type === 'skill' && e.name === 'Barricada')).toBe(true);
  });

  it('equipe fraca perde para chefe de zona alta', () => {
    const b = new Battle({ team: teamWithLevels(newGame()), zone: 15, wave: 10, rng: createRng(1) });
    const events = simulate(b, 60);
    expect(events.some((e) => e.type === 'teamWiped' && e.wasBoss)).toBe(true);
  });
});

describe('progressão', () => {
  it('vencer o chefe passa de zona', () => {
    const s = newGame();
    s.wave = 10;
    onWaveCleared(s, true);
    expect([s.zone, s.wave]).toEqual([2, 1]);
  });

  it('perder para o chefe ativa modo farm na onda 9', () => {
    const s = newGame();
    s.wave = 10;
    onTeamWiped(s, true);
    expect(s.farmMode).toBe(true);
    onWaveCleared(s, false);
    expect(s.wave).toBe(9);
  });

  it('XP sobe nível', () => {
    const s = newGame();
    grantXp(s, 1000);
    expect(s.heroes[s.teamIds[0]].level).toBeGreaterThan(1);
  });

  it('offline dá ouro e materiais', () => {
    const s = newGame();
    s.lastSeen = Date.now() - 3600 * 1000;
    const r = offlineProgress(s)!;
    expect(r.kills).toBeGreaterThan(0);
    expect(r.gold).toBeGreaterThan(0);
  });

  it('migra save antigo (v1)', () => {
    const s = migrate({ gold: 50, zone: 3, wave: 4 } as never);
    expect(s.gold).toBe(50);
    expect(s.heroes.bruno.level).toBe(1);
    expect(s.farmMode).toBe(false);
  });
});
