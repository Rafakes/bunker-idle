import { describe, expect, it } from 'vitest';
import { HEROES } from '../data/heroes';
import { BALANCE } from '../data/balance';
import { Battle, elementMult, type BattleEvent } from './combat';
import { familyWeights, rollKill } from './drops';
import { createRng } from './rng';
import { craft, rarityChances, refine, rollItem, statRange } from './synthesis';
import { recipeById } from '../data/recipes';
import { enhance, enhanceInfo } from './enhance';
import { autoEquip, dismantle, equip, heroBonus } from './items';
import { heroStats } from './combat';
import type { Item } from '../data/types';
import { createBattle, grantXp, migrate, newGame as freshGame, offlineProgress, onKill, onTeamWiped, onWaveCleared, teamWithLevels } from './state';
import { teamGame as newGame } from './testing';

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
    const res = rollItem(recipeById('facao')!, [], 49, () => 0);
    expect(res.item.rarity).toBe('epico');
    expect(res.pityCounter).toBe(0);
  });

  it('fabrica pela receita: gasta materiais e ouro, item com nome', () => {
    const s = newGame();
    s.materials = { metal_t1: 5, tecido_t1: 2 };
    s.gold = 300;
    const item = craft(s, 'facao', [], createRng(3));
    expect(item.name).toBe('Facão de Sucata');
    expect(item.slot).toBe('arma');
    expect(s.materials).toEqual({ metal_t1: 1, tecido_t1: 0 });
    expect(s.gold).toBe(100);
  });

  it('recusa sem materiais, sem ouro ou sem planta', () => {
    const s = newGame();
    expect(() => craft(s, 'facao', [], createRng(1))).toThrow('Materiais');
    s.materials = { metal_t1: 9, tecido_t1: 9 };
    expect(() => craft(s, 'facao', [], createRng(1))).toThrow('Ouro');
    s.gold = 1e6;
    expect(() => craft(s, 'plasma', [], createRng(1))).toThrow('planta');
  });

  it('atributos ficam dentro das faixas mostradas', () => {
    const recipe = recipeById('kevlar')!;
    for (let seed = 1; seed < 200; seed++) {
      const { item } = rollItem(recipe, [], 0, createRng(seed));
      const r = statRange(recipe, item.rarity);
      expect(item.stats[r.primary]).toBeGreaterThanOrEqual(r.primaryRange[0]);
      expect(item.stats[r.primary]).toBeLessThanOrEqual(r.primaryRange[1]);
    }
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

  it('save antigo (antes da v3) recomeça do zero; v3 é mantido', () => {
    const old = migrate({ gold: 50, zone: 3, wave: 4, version: 2 } as never);
    expect(old.gold).toBe(0);
    expect(old.recruited).toEqual([]);
    const s = migrate({ ...newGame(), gold: 50, zone: 3 });
    expect(s.gold).toBe(50);
    expect(s.teamIds).toHaveLength(5);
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

  it('Melhores itens pega os itens de quem está no banco', () => {
    const s = newGame();
    s.teamIds = ['bruno'];
    s.items.push(sword('forte', 30));
    equip(s, 'lia', 'forte'); // Lia no banco segura a melhor arma
    autoEquip(s, s.teamIds);
    expect(s.equipment.bruno.arma).toBe('forte');
    expect(s.equipment.lia?.arma).toBeUndefined();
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
    expect(() => rarityChances(['metal_t1'])).toThrow();
  });

  it('refinar: 3 → 1 do tier seguinte', () => {
    const mats: Record<string, number> = { metal_t1: 4 };
    const r = refine(mats, 'metal_t1', 1000);
    expect(r?.out).toBe('metal_t2');
    expect(mats).toEqual({ metal_t1: 1, metal_t2: 1 });
    expect(refine(mats, 'metal_t1', 1000)).toBeNull();
  });
});

import { bunkerPowerNeeded, bunkerZone, createBunkerBattle, enterBunker, simulateBunker } from './bunker';
import { groupPower, heroPower } from './state';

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

  it('Bunker Central fechado sem Rádio Nv3', () => {
    const s = newGame();
    s.camp.radio = 2;
    expect(() => enterBunker(s, 'central', createRng(1))).toThrow(/Rádio Nv3/);
  });

  it('sem o PP mínimo não entra (e não gasta a entrada)', () => {
    const s = newGame();
    s.zone = 15;
    expect(groupPower(s)).toBeLessThan(bunkerPowerNeeded(bunkerZone(s)));
    expect(() => enterBunker(s, 'militar', createRng(1))).toThrow(/PP/);
    expect(s.lastBunkerDay).toBeNull();
  });

  it('PP da equipe é a soma do PP de cada herói, e itens/nível aumentam', () => {
    const s = newGame();
    expect(groupPower(s)).toBe(s.teamIds.reduce((t, id) => t + heroPower(s, id), 0));
    const id = s.teamIds[0];
    const before = heroPower(s, id);
    s.heroes[id].level += 5;
    expect(heroPower(s, id)).toBeGreaterThan(before);
  });

  it('com o PP mínimo a equipe costuma concluir o Bunker', () => {
    let full = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const s = newGame();
      s.zone = 8;
      // sobe a equipe até ter o PP pedido
      while (groupPower(s) < bunkerPowerNeeded(bunkerZone(s))) for (const id of s.teamIds) s.heroes[id].level++;
      if (simulateBunker(s, 'militar', seed).roomsCleared === 6) full++;
    }
    expect(full).toBeGreaterThanOrEqual(7);
  });

  it('limpar tudo dá baú de ouro com 2 itens', () => {
    const s = newGame();
    for (const id in s.heroes) s.heroes[id].level = 12;
    const r = enterBunker(s, 'militar', createRng(1)); // zona 1 com equipe nível 12: fácil
    expect(r.roomsCleared).toBe(6);
    expect(r.rewards.chest).toBe('ouro');
    expect(r.rewards.items).toHaveLength(2);
    expect(s.items).toHaveLength(2);
  });
});

describe('aprimorar (etapa 1)', () => {
  it('sobe +1 e gasta ouro e material; +10 é o máximo', () => {
    const s = newGame();
    s.items.push({ uid: 'x', slot: 'arma', rarity: 'raro', level: 10, stats: { atk: 10 } });
    s.gold = 1e9;
    s.materials = { metal_t1: 1000 };
    const r = enhance(s, 'x', () => 0); // rng 0 → sempre sucesso
    expect(r).toEqual({ success: true, plus: 1 });
    for (let i = 0; i < 9; i++) enhance(s, 'x', () => 0);
    expect(enhanceInfo(s.items[0]).maxed).toBe(true);
    expect(() => enhance(s, 'x', () => 0)).toThrow('máximo');
  });

  it('falhar gasta mas não baixa o nível', () => {
    const s = newGame();
    s.items.push({ uid: 'x', slot: 'arma', rarity: 'raro', level: 10, stats: { atk: 10 }, plus: 5 });
    s.gold = 1e9;
    s.materials = { metal_t1: 1000 };
    const before = s.gold;
    const r = enhance(s, 'x', () => 0.99);
    expect(r).toEqual({ success: false, plus: 5 });
    expect(s.gold).toBeLessThan(before);
  });

  it('cada + aumenta 10% dos atributos no herói', () => {
    const s = newGame();
    s.items.push({ uid: 'x', slot: 'arma', rarity: 'raro', level: 10, stats: { atk: 20 }, plus: 5 });
    equip(s, 'bruno', 'x');
    expect(heroBonus(s, 'bruno').atk).toBe(30);
  });

  it('plantas: chefe dá baú de receitas; abrir dá planta nova até o tier da zona', () => {
    const fresh = freshGame();
    expect(fresh.blueprints).toEqual(['taco', 'jaqueta_rasgada', 'pulseira', 'lanterna']);
    const s = newGame();
    s.zone = s.maxZone = 6;
    const rng = createRng(5);
    for (let i = 0; i < 40; i++) onKill(s, 'boss', rng);
    expect(s.recipeChests).toBeGreaterThan(0);
    const before = s.blueprints.length;
    const r = openRecipeChest(s, rng);
    expect(r.blueprint).not.toBeNull();
    expect(s.blueprints.length).toBe(before + 1);
    expect(recipeById(r.blueprint!)!.tier).toBeLessThanOrEqual(3);
  });
});

import { openChest, openRecipeChest } from './chests';
import { addChest, CHEST_CAP, claimMission, ensureDaily, pendingCount, track } from './progress';

describe('baús e missões (etapa 2)', () => {
  it('chefe dá sempre um baú; anômalo às vezes', () => {
    const s = newGame();
    const rng = createRng(11);
    for (let i = 0; i < 10; i++) expect(onKill(s, 'boss', rng).chest).not.toBeNull();
    expect(s.chests.madeira + s.chests.ferro).toBe(10);
  });

  it('depósito de baús tem limite', () => {
    const s = newGame();
    for (let i = 0; i < CHEST_CAP; i++) addChest(s, 'madeira');
    expect(addChest(s, 'madeira')).toBe(false);
  });

  it('abrir baú de ouro dá materiais, ouro e item', () => {
    const s = newGame();
    s.zone = 8;
    s.chests.ouro = 1;
    const r = openChest(s, 'ouro', createRng(3));
    expect(s.chests.ouro).toBe(0);
    expect(r.items).toHaveLength(1);
    expect(r.gold).toBeGreaterThan(0);
    expect(Object.values(r.materials).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(12);
    expect(() => openChest(s, 'ouro', createRng(3))).toThrow();
  });

  it('missões: 3 por dia, progridem, dão baú; completar tudo dá baú de ouro', () => {
    const s = newGame();
    ensureDaily(s, Date.UTC(2026, 11, 1, 15), createRng(1));
    expect(s.daily!.missions).toHaveLength(3);
    expect(ensureDaily(s, Date.UTC(2026, 11, 1, 16), createRng(1))).toBe(false); // mesmo dia
    for (const m of s.daily!.missions) {
      expect(() => claimMission(s, m.id)).toThrow('não completa');
      track(s, m.kind, m.target);
    }
    expect(pendingCount(s)).toBe(3);
    for (const m of s.daily!.missions) claimMission(s, m.id);
    expect(s.chests.ferro).toBe(3);
    claimMission(s, 'all');
    expect(s.chests.ouro).toBe(1);
    expect(() => claimMission(s, 'all')).toThrow();
    expect(ensureDaily(s, Date.UTC(2026, 11, 2, 15), createRng(1))).toBe(true); // dia seguinte
  });
});

import { openStarterChest, levelCap, openHeroChest, promote, promoteInfo, teamSize } from './roster';
import { build, buildCost, BUILDINGS, campAtk } from './camp';
import { atLevelCap, trainHero } from './state';
import { teamPower } from './combat';

describe('heróis e Base (etapa 3)', () => {
  it('nível para no teto da ★ e promoção abre mais 20 níveis', () => {
    const s = newGame();
    grantXp(s, 1e9);
    expect(s.heroes.bruno.level).toBe(levelCap(0)); // 20
    expect(atLevelCap(s, 'bruno')).toBe(true);
    expect(trainHero(s, 'bruno')).toBe(false);
    s.gold = 1e6;
    s.materials.metal_t1 = 999;
    s.materials.essencia_t1 = 999;
    const before = teamPower(teamWithLevels(s));
    expect(promote(s, 'bruno')).toBe(1);
    expect(teamPower(teamWithLevels(s))).toBeGreaterThan(before);
    grantXp(s, 1e9);
    expect(s.heroes.bruno.level).toBe(40);
  });

  it('baú inicial: 1 herói aleatório comum/incomum (sem médico); 3 vagas até a zona 10, depois 5', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const g = freshGame();
      const r = openStarterChest(g, createRng(seed));
      const def = HEROES.find((h) => h.id === r.heroId)!;
      expect(['comum', 'incomum']).toContain(def.rarity);
      expect(def.heroClass).not.toBe('medico');
      expect(g.teamIds).toEqual([r.heroId]);
      seen.add(r.heroId);
    }
    expect(seen.size).toBeGreaterThan(4); // varia
    const s = freshGame();
    openStarterChest(s, createRng(3));
    expect(() => openStarterChest(s, createRng(4))).toThrow('Já abriu');
    expect(teamSize(s)).toBe(3);
    s.camp.quartel = 2;
    expect(teamSize(s)).toBe(4);
    s.camp.quartel = 3;
    expect(teamSize(s)).toBe(5);
  });

  it('baú de herói: com vaga dá herói novo; repetido vira fragmentos para ★', () => {
    const s = freshGame();
    openStarterChest(s, createRng(1));
    s.heroChests = 2;
    const a = openHeroChest(s, createRng(1));
    expect(a.isNew).toBe(true);
    expect(s.teamIds).toContain(a.heroId);
    // todos os heróis comuns já na coleção → o próximo comum é repetido
    s.recruited = HEROES.map((h) => h.id);
    s.teamIds = s.teamIds.slice(0, 3);
    let dupe = null;
    for (let seed = 0; seed < 20 && !dupe; seed++) {
      s.heroChests = 1;
      const r = openHeroChest(s, createRng(seed));
      if (!r.isNew) dupe = r;
    }
    expect(dupe!.fragments).toBeGreaterThan(0);
    expect(s.fragments[dupe!.heroId]).toBe(dupe!.fragments);
  });

  it('promoção ★1→★2 pede fragmentos', () => {
    const s = newGame();
    s.heroes.bruno.rank = 1;
    s.heroes.bruno.level = 40;
    s.gold = 1e7;
    s.materials = { metal_t1: 999, essencia_t1: 999, metal_t2: 999, essencia_t2: 999 };
    expect(promoteInfo(s, 'bruno').fragsOk).toBe(false);
    expect(() => promote(s, 'bruno')).toThrow('fragmentos');
    s.fragments.bruno = 3;
    expect(promote(s, 'bruno')).toBe(2);
    expect(s.fragments.bruno).toBe(0);
  });

  it('construir sobe o nível, gasta ouro e materiais e dá bônus', () => {
    const s = newGame();
    s.camp.arsenal = 0;
    const arsenal = BUILDINGS.find((b) => b.id === 'arsenal')!;
    s.gold = buildCost(arsenal, 0).gold;
    s.materials.metal_t1 = 10;
    build(s, 'arsenal');
    expect(s.camp.arsenal).toBe(1);
    expect(s.gold).toBe(0);
    expect(campAtk(s)).toBeCloseTo(1.04);
    expect(() => build(s, 'arsenal')).toThrow();
  });


});

import { evacuate, medalsFor, prestigeGold } from './prestige';

describe('Evacuação (etapa 4)', () => {
  it('antes da zona 10 não dá; depois zera corrida e guarda o resto', () => {
    const s = newGame();
    s.zone = 9;
    expect(() => evacuate(s)).toThrow('zona 10');
    s.zone = 13;
    s.gold = 5000;
    s.heroes.bruno.level = 50;
    s.camp.arsenal = 3;
    s.blueprints.push('besta');
    const gain = evacuate(s);
    expect(gain).toBe(medalsFor(13));
    expect(s.prestige.medals).toBe(gain);
    expect(s.zone).toBe(1);
    expect(s.gold).toBe(0);
    expect(s.heroes.bruno.level).toBe(1);
    expect(s.camp.arsenal).toBe(3);
    expect(s.blueprints).toContain('besta');
    expect(prestigeGold(s)).toBeGreaterThan(1);
  });

  it('medalhas deixam a equipe mais forte', () => {
    const a = newGame();
    const b = newGame();
    b.prestige.medals = 20;
    expect(teamPower(teamWithLevels(b))).toBeGreaterThan(teamPower(teamWithLevels(a)));
  });
});

import { claimGoal, currentGoal, GOALS } from './goals';

describe('começo guiado', () => {
  it('objetivos: só recolhe quando completo, dá o prêmio e passa ao seguinte', () => {
    const s = freshGame();
    openStarterChest(s, createRng(2));
    expect(currentGoal(s)).toBe(GOALS[0]);
    expect(() => claimGoal(s)).toThrow('ainda não');
    s.heroes[s.recruited[0]].level = 3;
    const gold = s.gold;
    claimGoal(s);
    expect(s.gold).toBe(gold + (GOALS[0].reward.gold ?? 0));
    expect(s.materials.metal_t1).toBe(3);
    expect(s.goal).toBe(1);
  });

  it('depois de perder para o chefe, tenta de novo sozinho após algumas ondas', () => {
    const s = freshGame();
    s.wave = BALANCE.wavesPerZone;
    onTeamWiped(s, true);
    expect(s.farmMode).toBe(true);
    for (let i = 0; i < BALANCE.autoBossAfter - 1; i++) onWaveCleared(s, false);
    expect(s.farmMode).toBe(true);
    onWaveCleared(s, false);
    expect(s.farmMode).toBe(false);
    expect(s.wave).toBe(BALANCE.wavesPerZone);
  });
});

import { insertByClass, isRecommended, moveInTeam, sortFormation } from './formation';

describe('formação', () => {
  it('guarda na frente, médico atrás; novos entram no lugar da classe', () => {
    expect(sortFormation(['lia', 'ana', 'bruno', 'tiago', 'rui'])).toEqual(['bruno', 'rui', 'tiago', 'lia', 'ana']);
    expect(insertByClass(['lia', 'ana'], 'bruno')).toEqual(['bruno', 'lia', 'ana']);
    expect(insertByClass(['bruno', 'lia'], 'ana')).toEqual(['bruno', 'lia', 'ana']);
    expect(isRecommended(['lia', 'bruno'])).toBe(false);
    expect(moveInTeam(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveInTeam(['a', 'b'], 'a', -1)).toBeNull();
  });

  it('zumbis batem no primeiro da fila', () => {
    const s = freshGame();
    s.recruited = ['bruno', 'lia']; s.teamIds = ['lia', 'bruno'];
    const b = createBattle(s, createRng(1));
    b.zombies.forEach((z) => (z.def = { ...z.def, element: 'gelo' }));
    b.tick(3);
    expect(b.heroes[0].hp).toBeLessThan(b.heroes[0].maxHp); // Lia (frente) apanha
  });
});

import { extraItems } from './items';
import { applyAction } from './actions';

describe('melhorias da avaliação', () => {
  it('Desmontar sobras fica com os 5 melhores de cada tipo, equipados, aprimorados e épicos', () => {
    const s = newGame();
    for (let i = 0; i < 9; i++) s.items.push({ uid: `a${i}`, slot: 'arma', rarity: 'comum', level: 10 + i, stats: { atk: 10 + i } });
    s.items.push({ uid: 'plus', slot: 'arma', rarity: 'comum', level: 1, stats: { atk: 1 }, plus: 1 });
    s.items.push({ uid: 'epic', slot: 'arma', rarity: 'epico', level: 1, stats: { atk: 1 } });
    equip(s, s.teamIds[0], 'a0'); // o pior, mas equipado
    const extras = extraItems(s).map((i) => i.uid).sort();
    expect(extras).toEqual(['a1', 'a2', 'a3']);
    const r = applyAction(s, { type: 'dismantleExtras' }, createRng(1), Date.now());
    expect(r.type === 'dismantle' && r.count).toBe(3);
    expect(s.items).toHaveLength(8);
    expect(extraItems(s)).toHaveLength(0);
  });

  it('objetivos ensinam a Base na ordem (v5 zerou os saves)', () => {
    const at = (t: string) => GOALS.findIndex((g) => g.text.includes(t));
    expect(at('QG')).toBeGreaterThan(at('zona 5'));
    expect(at('Oficina')).toBeGreaterThan(at('QG'));
    expect(at('zona 10')).toBeLessThan(at('Equipe completa'));
    expect(GOALS.some((g) => g.tab === 'camp')).toBe(true);
  });

  it('a cura conta para quem curou', () => {
    const def = HEROES.find((h) => h.id === 'ana')!;
    const tank = HEROES.find((h) => h.id === 'bruno')!;
    const b = new Battle({ team: [{ def: tank, level: 5 }, { def, level: 5 }], zone: 3, wave: 5, rng: createRng(3) });
    const heals: BattleEvent[] = [];
    for (let i = 0; i < 600; i++) {
      b.tick(0.1);
      heals.push(...b.drainEvents().filter((e) => e.type === 'heal'));
    }
    expect(heals.length).toBeGreaterThan(0);
    expect(heals.every((e) => e.type === 'heal' && e.from === 1)).toBe(true);
  });
});

import { autoPick, fuse, fusionGroups } from './fusion';

describe('fusão', () => {
  const mk = (uid: string, level: number, extra: Partial<Item> = {}): Item => ({ uid, slot: 'arma', rarity: 'comum', level, stats: { atk: level }, recipeId: 'facao', name: 'Facão de Sucata', ...extra });

  it('3 iguais viram 1 da raridade seguinte (nível do melhor) e vai para quem usava o melhor', () => {
    const s = newGame();
    s.gold = 10_000;
    s.items.push(mk('a', 10), mk('b', 8), mk('c', 6));
    equip(s, s.teamIds[0], 'a');
    const r = fuse(s, ['a', 'b', 'c'], () => 0); // rng 0 = sucesso
    expect(r.success).toBe(true);
    expect(r.item.rarity).toBe('incomum');
    expect(r.item.level).toBe(10);
    expect(s.items.map((i) => i.uid)).toEqual([r.item.uid]);
    expect(s.equipment[s.teamIds[0]].arma).toBe(r.item.uid);
    expect(s.fusionLuck?.comum).toBe(0);
  });

  it('se falhar, o melhor volta, os outros somem e a próxima ganha +10%', () => {
    const s = newGame();
    s.gold = 10_000;
    s.items.push(mk('a', 10), mk('b', 8), mk('c', 6));
    const r = fuse(s, ['a', 'b', 'c'], () => 0.99);
    expect(r.success).toBe(false);
    expect(s.items.map((i) => i.uid)).toEqual(['a']);
    expect(s.fusionLuck?.comum).toBe(1);
  });

  it('a escolha automática nunca tira item de outro herói', () => {
    const s = newGame();
    s.items.push(mk('a', 10), mk('b', 8), mk('c', 6));
    equip(s, s.teamIds[0], 'b');
    expect(autoPick(s, s.items)).toBeNull(); // só sobram 1 fora de uso além do melhor
    expect(fusionGroups(s)).toHaveLength(0);
    s.items.push(mk('d', 4));
    expect(autoPick(s, s.items)).toEqual(['a', 'd', 'c']);
  });

  it('recusa tipos ou raridades diferentes e lendário', () => {
    const s = newGame();
    s.gold = 1e6;
    s.items.push(mk('a', 10), mk('b', 8), mk('c', 6, { slot: 'armadura' }), mk('l1', 10, { rarity: 'lendario' }), mk('l2', 10, { rarity: 'lendario' }), mk('l3', 10, { rarity: 'lendario' }));
    expect(() => fuse(s, ['a', 'b', 'c'], () => 0)).toThrow(/mesmo tipo/);
    expect(() => fuse(s, ['l1', 'l2', 'l3'], () => 0)).toThrow(/máxima/);
  });
});

import { killGold, zoneGold } from './drops';
import { materialPrice, sellExtras, SELL_KEEP } from './synthesis';
import { canPromote } from './roster';
import { isWeakRecipe, RECIPES as ALL_RECIPES } from '../data/recipes';

describe('terceira avaliação', () => {
  it('prêmios de ouro crescem com a zona e nunca caem abaixo do antigo', () => {
    expect(zoneGold(1, 40, 100)).toBe(100);
    expect(zoneGold(16, 40, 1600)).toBe(Math.round(40 * killGold(16)));
    expect(zoneGold(16, 40, 1600)).toBeGreaterThan(5 * 1600);
  });

  it('vender sobras deixa SELL_KEEP de cada e paga mais por tier alto', () => {
    const s = { gold: 0, materials: { metal_t3: 200, metal_t4: 30, tecido_t1: 51 } as Record<string, number> };
    const r = sellExtras(s)!;
    expect(s.materials).toEqual({ metal_t3: SELL_KEEP, metal_t4: 30, tecido_t1: SELL_KEEP });
    expect(r.count).toBe(151);
    expect(s.gold).toBe(150 * materialPrice('metal_t3') + materialPrice('tecido_t1'));
    expect(materialPrice('metal_t4')).toBeGreaterThan(materialPrice('metal_t1') * 20);
    expect(sellExtras(s)).toBeNull();
  });

  it('canPromote só com herói no nível máximo e custo pago', () => {
    const s = newGame();
    s.recruited = ['tiago'];
    expect(canPromote(s, 'tiago')).toBe(false);
    s.heroes.tiago.level = 20;
    s.gold = 1e6;
    s.materials = { quimicos_t1: 99, essencia_t1: 99, quimicos_t2: 99, essencia_t2: 99 };
    expect(canPromote(s, 'tiago')).toBe(true);
  });

  it('receita básica fica "fraca" quando já tem uma 2 tiers acima', () => {
    const basic = ALL_RECIPES.find((r) => r.id === 'jaqueta_rasgada')!;
    expect(isWeakRecipe(['jaqueta_rasgada', 'colete_pneu'], basic)).toBe(false);
    expect(isWeakRecipe(['jaqueta_rasgada', 'jaqueta'], basic)).toBe(true);
    expect(isWeakRecipe(['jaqueta_rasgada', 'jaqueta'], ALL_RECIPES.find((r) => r.id === 'jaqueta')!)).toBe(false);
  });
});

import { CHAPTERS, chapterOf, chaptersDone, isChapterBossZone } from '../data/campaign';
import { chapterReward } from './campaign';
import { onWaveCleared as waveCleared } from './state';

describe('campanha', () => {
  it('6 capítulos de 5 zonas, chefe nas zonas 5, 10 … 30', () => {
    expect(CHAPTERS).toHaveLength(6);
    expect(chapterOf(1).n).toBe(1);
    expect(chapterOf(5).n).toBe(1);
    expect(chapterOf(6).n).toBe(2);
    expect(chapterOf(30).n).toBe(6);
    expect(chapterOf(45).n).toBe(6);
    expect([5, 10, 30].every(isChapterBossZone)).toBe(true);
    expect(isChapterBossZone(35)).toBe(false);
    expect(chaptersDone(1)).toBe(0);
    expect(chaptersDone(6)).toBe(1);
    expect(chaptersDone(31)).toBe(6);
  });

  it('vencer o chefe de capítulo pela 1ª vez dá o prêmio (e só uma vez)', () => {
    const s = newGame();
    s.zone = 15; s.maxZone = 15; s.wave = 10; s.gold = 0;
    s.chests = { madeira: 0, ferro: 0, ouro: 0 };
    const recipes = s.recipeChests;
    waveCleared(s, true);
    expect(s.zone).toBe(16);
    expect(s.chests.ouro).toBe(1);
    expect(s.recipeChests).toBe(recipes + 1 + (BALANCE.zoneRewards[16] === 'receitas' ? 1 : 0));
    expect(s.gold).toBe(chapterReward(3).gold);
    // de novo depois de evacuar: maxZone já passou, sem prêmio
    s.zone = 15; s.wave = 10;
    waveCleared(s, true);
    expect(s.chests.ouro).toBe(1);
    expect(chapterReward(1)).toMatchObject({ ouro: 0, recipeChests: 0 });
  });

  it('chefe de capítulo é mais forte que um chefe comum (fora do Bunker)', () => {
    const team = teamWithLevels(newGame());
    const boss = (zone: number) => new Battle({ team, zone, wave: 10, rng: createRng(1) }).zombies[0];
    const b19 = boss(19), b20 = boss(20);
    expect(b20.maxHp / b19.maxHp).toBeGreaterThan(BALANCE.zombieHpGrowth * 1.2);
  });
});

import { findLore } from './campaign';
describe('diários', () => {
  it('cada Bunker limpo acha o próximo diário que falta, até o capítulo alcançado', () => {
    const s: { lore?: number[] } = {};
    expect(findLore(s, 2)).toBe(1);
    expect(findLore(s, 2)).toBe(2);
    expect(findLore(s, 2)).toBeNull();
    expect(findLore(s, 6)).toBe(3);
  });
});

import { albumCount, albumReady, claimAlbum, MILESTONES, SECRET_HERO } from './album';
import { ALBUM_HEROES } from '../data/heroes';
import { RECIPES as ALB_RECIPES } from '../data/recipes';
import { openHeroChest as openHC } from './roster';

describe('álbum', () => {
  it('conta coleções e libera marcos uma vez', () => {
    const s = newGame();
    s.chests = { madeira: 0, ferro: 0, ouro: 0 };
    expect(albumCount(s, 'heroes')).toBe(s.recruited.length);
    s.recruited = ALBUM_HEROES.slice(0, 3).map((h) => h.id);
    expect(albumReady(s).map((m) => m.id)).toContain('h3');
    claimAlbum(s, 'h3');
    expect(s.chests.ferro).toBe(1);
    expect(() => claimAlbum(s, 'h3')).toThrow();
    expect(() => claimAlbum(s, 'h5')).toThrow();
  });

  it('completar tudo libera a heroína secreta', () => {
    const s = newGame();
    s.recruited = ALBUM_HEROES.map((h) => h.id);
    s.blueprints = ALB_RECIPES.map((r) => r.id);
    s.maxZone = 31;
    s.lore = [1, 2, 3, 4, 5, 6];
    expect(albumReady(s).some((m) => m.id === 'all')).toBe(true);
    claimAlbum(s, 'all');
    expect(s.recruited).toContain(SECRET_HERO);
    expect(MILESTONES.find((m) => m.id === 'all')?.reward.secret).toBe(true);
  });

  it('a heroína secreta nunca sai de baú de herói', () => {
    const s = newGame();
    s.recruited = ALBUM_HEROES.map((h) => h.id);
    s.maxZone = 30;
    s.heroChests = 300;
    const rng = createRng(5);
    for (let i = 0; i < 300; i++) expect(openHC(s, rng).heroId).not.toBe(SECRET_HERO);
  });
});

import { campLevel, clampCaps, goldCap, itemCap, lockPath, maxLevelNow, needText } from './camp';
import { checkCraft as checkCraft2 } from './synthesis';

describe('Base que libera (v5)', () => {
  const fresh = () => {
    const s = newGame();
    for (const b of BUILDINGS) s.camp[b.id] = b.start;
    return s;
  };

  it('conta nova: QG 1, Oficina 1, Quartel 1 (3 vagas), Armazém 1, Rádio 0', () => {
    const s = fresh();
    expect(campLevel(s, 'qg')).toBe(1);
    expect(teamSize(s)).toBe(3);
    expect(goldCap(s)).toBe(25_000);
  });

  it('QG só sobe depois do chefe de capítulo; os outros param no teto do QG', () => {
    const s = fresh();
    s.maxZone = 5;
    const qg = BUILDINGS.find((b) => b.id === 'qg')!;
    const of = BUILDINGS.find((b) => b.id === 'oficina')!;
    expect(maxLevelNow(s, qg)).toBe(1);
    expect(maxLevelNow(s, of)).toBe(1);
    expect(lockPath(s, of, 2)).toMatch(/QG Nv2.*Açougueiro/);
    s.maxZone = 6;
    expect(maxLevelNow(s, qg)).toBe(2);
    s.gold = 25_000;
    s.materials.essencia_t2 = 50;
    s.zone = 6;
    build(s, 'qg');
    expect(maxLevelNow(s, of)).toBe(2);
  });

  it('Oficina trava receitas acima do tier e a fusão', () => {
    const s = fresh();
    s.blueprints.push('besta');
    s.gold = 20_000;
    s.materials = { metal_t2: 50, eletronica_t2: 50, tecido_t2: 50 };
    const c = checkCraft2(s, recipeById('besta')!);
    expect(c.ok).toBe(false);
    expect(c.locked).toMatch(/Oficina Nv2/);
    expect(needText(s, 'oficina', 1)).toBe('');
  });

  it('Armazém corta ouro, materiais e itens a mais', () => {
    const s = fresh();
    s.gold = 1e9;
    s.materials = { metal_t1: 5000 };
    for (let i = 0; i < 40; i++) s.items.push({ uid: `i${i}`, slot: 'arma', rarity: 'comum', level: 4, stats: { atk: 1 } });
    clampCaps(s);
    expect(s.items.length).toBe(itemCap(s));
    expect(s.gold).toBe(goldCap(s));
    expect(s.materials.metal_t1).toBe(100);
  });
});
