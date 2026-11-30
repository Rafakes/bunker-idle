import { describe, expect, it } from 'vitest';
import { HEROES } from '../data/heroes';
import { BALANCE } from '../data/balance';
import { Battle, elementMult, type BattleEvent } from './combat';
import { familyWeights, rollKill } from './drops';
import { createRng } from './rng';
import { rarityChances, refine, synthesize } from './synthesis';
import { autoEquip, dismantle, equip, heroBonus } from './items';
import { heroStats } from './combat';
import type { Item } from '../data/types';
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
    const res = synthesize('arma', Array(5).fill('metal_t1'), [], 49, () => 0);
    expect(res.item.rarity).toBe('epico');
    expect(res.pityCounter).toBe(0);
  });

  it('recusa poucos materiais', () => {
    expect(() => synthesize('arma', ['metal_t1'], [], 0, createRng(1))).toThrow();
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

const sword = (uid: string, atk: number): Item => ({ uid, slot: 'arma', rarity: 'raro', level: 10, stats: { atk } });

describe('itens (Fase 2)', () => {
  it('equipar soma atributos ao herói', () => {
    const s = newGame();
    s.items.push(sword('a', 20));
    equip(s, 'bruno', 'a');
    expect(heroBonus(s, 'bruno').atk).toBe(20);
    const base = heroStats(HEROES[0], 1).atk;
    expect(heroStats(HEROES[0], 1, heroBonus(s, 'bruno')).atk).toBe(base + 20);
  });

  it('equipar noutro herói tira do anterior', () => {
    const s = newGame();
    s.items.push(sword('a', 5));
    equip(s, 'bruno', 'a');
    equip(s, 'lia', 'a');
    expect(heroBonus(s, 'bruno').atk).toBeUndefined();
    expect(heroBonus(s, 'lia').atk).toBe(5);
  });

  it('Melhores itens dá o melhor ao 1º da equipe', () => {
    const s = newGame();
    s.items.push(sword('fraca', 3), sword('forte', 30));
    autoEquip(s, s.teamIds);
    expect(s.equipment[s.teamIds[0]].arma).toBe('forte');
    expect(s.equipment[s.teamIds[1]].arma).toBe('fraca');
  });

  it('não desmonta item equipado', () => {
    const s = newGame();
    s.items.push(sword('a', 5), sword('b', 5));
    equip(s, 'bruno', 'a');
    expect(dismantle(s, 'a', createRng(1))).toBeNull();
    expect(dismantle(s, 'b', createRng(1))!.gold).toBeGreaterThan(0);
    expect(s.items.map((i) => i.uid)).toEqual(['a']);
  });

  it('ferramenta aumenta o bônus de profissão', () => {
    const base = familyWeights([{ profession: 'mecanico' }]).metal;
    const tool = familyWeights([{ profession: 'mecanico', dropBonus: 100 }]).metal;
    expect(tool).toBeGreaterThan(base);
  });

  it('opcionais aumentam a chance de raridade alta', () => {
    expect(rarityChances(['essencia_t4', 'essencia_t4']).epico).toBeGreaterThan(rarityChances().epico);
  });

  it('refinar: 3 → 1 do tier seguinte', () => {
    const mats: Record<string, number> = { metal_t1: 4 };
    const r = refine(mats, 'metal_t1', 1000);
    expect(r?.out).toBe('metal_t2');
    expect(mats).toEqual({ metal_t1: 1, metal_t2: 1 });
    expect(refine(mats, 'metal_t1', 1000)).toBeNull();
  });
});

import { createBunkerBattle, enterBunker, simulateBunker } from './bunker';

describe('bunker (Fase 3)', () => {
  it('mesmo seed → mesmo resultado, e a reprodução visual bate certo', () => {
    const s = newGame();
    s.zone = 12;
    for (const id in s.heroes) s.heroes[id].level = 15;
    const a = simulateBunker(s, 'militar', 1234);
    const b = simulateBunker(s, 'militar', 1234);
    expect(a).toEqual(b);
    // reprodução com FPS irregular (como no celular)
    const replay = createBunkerBattle(s, 1234, a.zone);
    const frames = [0.016, 0.033, 0.05, 0.1, 0.007, 0.2];
    for (let i = 0; !replay.finished && i < 100000; i++) replay.tick(frames[i % frames.length]);
    const rooms = replay.outcome === 'cleared' ? 6 : replay.room - 1;
    expect(rooms).toBe(a.roomsCleared);
  });

  it('gasta a entrada grátis e depois uma chave', () => {
    const s = newGame();
    s.bunkerKeys = 1;
    enterBunker(s, 'militar', createRng(1));
    expect(s.bunkerKeys).toBe(1);
    enterBunker(s, 'militar', createRng(2));
    expect(s.bunkerKeys).toBe(0);
    expect(() => enterBunker(s, 'militar', createRng(3))).toThrow();
  });

  it('bunker bloqueado até a zona certa', () => {
    expect(() => enterBunker(newGame(), 'central', createRng(1))).toThrow();
  });

  it('limpar tudo dá baú de ouro com 2 itens', () => {
    const s = newGame();
    const r = enterBunker(s, 'militar', createRng(1)); // zona 1: fácil
    expect(r.roomsCleared).toBe(6);
    expect(r.rewards.chest).toBe('ouro');
    expect(r.rewards.items).toHaveLength(2);
    expect(s.items).toHaveLength(2);
  });
});
