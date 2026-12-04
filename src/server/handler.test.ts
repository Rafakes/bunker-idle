import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { GameSession } from '../core/session';
import { teamGame as newGame } from '../core/testing';
import { snapshot, handleRequest, ONLINE_GRACE_MS, type GameResponse, type SaveRow } from './handler';

const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);
const rand = createRng(99);

/** O que o navegador faz com a resposta: reconstrói a janela e avança até agora. */
function clientView(res: GameResponse, now: number) {
  return GameSession.replay(res.windowState, res.seed, res.actions, Math.floor((now - res.windowStart) / 100) * 100);
}

function strongState() {
  const s = newGame();
  s.zone = 3;
  for (const id in s.heroes) s.heroes[id].level = 10;
  s.materials = { metal_t1: 20, tecido_t1: 10, essencia_t1: 10 };
  s.gold = 5000;
  return s;
}

describe('servidor', () => {
  it('conta nova e sincronização: navegador e servidor veem o mesmo', () => {
    const a0 = handleRequest(null, { op: 'sync' }, T0, rand);
    expect(a0.logs[0].kind).toBe('create');
    expect(a0.row.state.recruited).toEqual([]); // conta nova: abre o baú inicial
    const a = handleRequest(a0.row, { op: 'action', seed: a0.response.seed, t: 0, action: { type: 'openStarterChest' } }, T0, rand);
    expect(a.response.result?.type).toBe('heroChest');
    expect(a.row.state.teamIds).toHaveLength(1);
    const b = handleRequest(a.row, { op: 'sync' }, T0 + 45_000, rand);
    const client = clientView(b.response, T0 + 45_000);
    expect(b.row.state.gold).toBeGreaterThan(0);
    expect(client.state).toEqual({ ...b.row.state, lastSeen: client.state.lastSeen });
  });

  it('o navegador em quadros irregulares chega ao mesmo estado que o servidor', () => {
    const start = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const res = start.response;
    const live = new GameSession(res.windowState, res.seed);
    const frames = [16, 33, 7, 50, 120, 16, 16];
    let t = 0;
    for (let i = 0; t < 60_000; i++) {
      t += frames[i % frames.length];
      live.advanceTo(Math.floor(t / 100) * 100);
    }
    const server = handleRequest(start.row, { op: 'sync' }, T0 + live.elapsedMs, rand);
    expect(live.state.gold).toBe(server.row.state.gold);
    expect(live.state.materials).toEqual(server.row.state.materials);
    expect([live.state.zone, live.state.wave]).toEqual([server.row.state.zone, server.row.state.wave]);
  });

  it('síntese: servidor sorteia, navegador reproduz o mesmo item', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const now = T0 + 20_000;
    const b = handleRequest(
      a.row,
      { op: 'action', seed: a.response.seed, t: 20_000, action: { type: 'synth', recipeId: 'facao', catalysts: ['essencia_t1'] } },
      now,
      rand,
    );
    expect(b.response.error).toBeUndefined();
    expect(b.response.result?.type).toBe('synth');
    const client = clientView(b.response, now);
    expect(client.state.items).toEqual(b.row.state.items);
    expect(client.state.materials.metal_t1).toBe(b.row.state.materials.metal_t1);
    expect(b.row.state.items[0].name).toBe('Facão de Sucata');
  });

  it('janela com ação de versão antiga não quebra o servidor', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const broken: SaveRow = { ...a.row, window_actions: [{ t: 1000, at: T0, action: { type: 'synth', slot: 'arma', required: [], optional: [] } as never, rolls: [] }] };
    const b = handleRequest(broken, { op: 'sync' }, T0 + 5000, rand);
    expect(b.logs.some((l) => l.kind === 'window_reset')).toBe(true);
    expect(b.response.actions).toHaveLength(0);
  });

  it('ação inválida não muda nada e devolve erro', () => {
    const a = handleRequest(null, { op: 'sync' }, T0, rand);
    const b = handleRequest(a.row, { op: 'action', action: { type: 'synth', recipeId: 'taco', catalysts: [] } }, T0 + 1000, rand);
    expect(b.response.error).toBe('Materiais insuficientes');
    expect(b.row.state.items).toHaveLength(0);
    const c = handleRequest(a.row, { op: 'action', action: { type: 'hack', gold: 1e9 } }, T0 + 1000, rand);
    expect(c.response.error).toBeTruthy();
  });

  it('regista o custo das ações (ouro gasto ao treinar)', () => {
    const a = handleRequest(null, { op: 'sync', localState: { ...strongState(), gold: 500_000 } }, T0, rand);
    const hero = a.row.state.teamIds[0];
    const b = handleRequest(a.row, { op: 'action', action: { type: 'train', heroId: hero } }, T0 + 1000, rand);
    expect(b.response.error).toBeUndefined();
    const log = b.logs.find((l) => l.kind === 'action:train')!;
    expect(log.payload.heroId).toBe(hero);
    expect(Number(log.payload.goldDelta)).toBeLessThan(0);
  });

  it('guarda eventos da interface limpos e o que o jogador está deixando de fazer', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const ui = [{ t: 10, e: 'tab', d: 'forge' }, { t: 20, e: 'tap', d: 'x'.repeat(200) }, { e: '<script>' }, 'lixo', { t: 30, e: 'tab_left', d: 'team', n: 12.34 }];
    const b = handleRequest(a.row, { op: 'sync', ui }, T0 + 1000, rand);
    const log = b.logs.find((l) => l.kind === 'ui')!;
    const evs = log.payload.events as { e: string; d?: string; n?: number }[];
    expect(evs.map((e) => e.e)).toEqual(['tab', 'tap', 'tab_left']);
    expect(evs[1].d!.length).toBe(60);
    expect(evs[2].n).toBe(12.3);
    const idle = snapshot(b.row.state).idle;
    expect(idle.bunkerFree).toBe(true);
    expect(typeof idle.trainable).toBe('number');
  });

  it('tempo fora conta como offline e recomeça a janela', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const later = T0 + 3 * 3600 * 1000;
    const b = handleRequest(a.row, { op: 'sync' }, later, rand);
    expect(b.response.offline?.kills).toBeGreaterThan(0);
    expect(b.response.windowStart).toBe(later);
    expect(b.response.actions).toHaveLength(0);
    // o tempo "online" depois do último sinal é só o período de tolerância
    expect(b.response.offline!.seconds).toBeGreaterThan(3 * 3600 - ONLINE_GRACE_MS / 1000 - 5);
  });

  it('telemetria: regista zonas novas com tempo ativo e fecha a sessão ao voltar', () => {
    let r = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const logs = [...r.logs];
    for (let t = 30_000; t <= 8 * 60_000; t += 30_000) {
      r = handleRequest(r.row, { op: 'sync' }, T0 + t, rand);
      logs.push(...r.logs);
    }
    const zones = logs.filter((l) => l.kind === 'zone');
    expect(zones.length).toBeGreaterThan(0);
    expect(zones[0].payload.zone).toBe(4); // importou na zona 3
    expect(Number(zones.at(-1)!.payload.activeMin)).toBeLessThanOrEqual(8);
    const snap = zones[0].payload.snap as { gold: number; team: { id: string; dmg: number }[]; power: number };
    expect(snap.power).toBeGreaterThan(0);
    expect(snap.team.length).toBeGreaterThan(0);
    expect(snap.team.some((h) => h.dmg > 0)).toBe(true);
    const back = handleRequest(r.row, { op: 'sync' }, T0 + 3 * 3600_000, rand);
    const session = back.logs.find((l) => l.kind === 'session')!;
    expect(session.payload.minutes).toBe(8);
    expect(back.row.active_ms).toBe(8 * 60_000);
    expect(back.row.session_start).toBe(T0 + 3 * 3600_000);
  });

  it('importação limpa valores absurdos e nunca importa Créditos', () => {
    const hacked = { ...newGame(), gold: 1e12, credits: 99999, zone: 999, bunkerKeys: 50 };
    const a = handleRequest(null, { op: 'sync', localState: hacked }, T0, rand);
    expect(a.row.state.credits).toBe(0);
    expect(a.row.state.zone).toBe(30);
    expect(a.row.state.gold).toBe(25_000); // limite do Armazém Nv1
    expect(a.row.state.bunkerKeys).toBe(3);
    expect(a.row.imported).toBe(true);
  });

  it('bunker pelo servidor: resultado igual no navegador e entrada gasta', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    const b = handleRequest(a.row, { op: 'action', seed: a.response.seed, t: 5000, action: { type: 'bunker', typeId: 'militar' } }, T0 + 5000, rand);
    expect(b.response.result?.type).toBe('bunker');
    const client = clientView(b.response, T0 + 5000);
    expect(client.state.items).toEqual(b.row.state.items);
    const c = handleRequest(b.row, { op: 'action', action: { type: 'bunker', typeId: 'militar' } }, T0 + 6000, rand);
    expect(c.response.error).toBeTruthy(); // sem chave, entrada do dia já usada
  });

  it('trocar equipe recria a luta igual nos dois lados', () => {
    const a = handleRequest(null, { op: 'sync', localState: strongState() }, T0, rand);
    let row: SaveRow = a.row;
    row = handleRequest(row, { op: 'action', seed: a.response.seed, t: 3000, action: { type: 'toggleTeam', heroId: 'tiago' } }, T0 + 3000, rand).row;
    const r = handleRequest(row, { op: 'action', seed: a.response.seed, t: 6000, action: { type: 'toggleTeam', heroId: 'tiago' } }, T0 + 6000, rand);
    const end = handleRequest(r.row, { op: 'sync' }, T0 + 40_000, rand);
    const client = clientView(end.response, T0 + 40_000);
    expect(client.state.teamIds).toContain('tiago');
    expect(client.state.gold).toBe(end.row.state.gold);
  });
});

describe('servidor (etapa 2)', () => {
  it('conta nova recebe missões do dia; abrir baú pelo servidor reproduz igual', () => {
    const s = strongState();
    s.chests = { madeira: 0, ferro: 2, ouro: 0 };
    const a = handleRequest(null, { op: 'sync', localState: s }, T0, rand);
    expect(a.row.state.daily?.missions).toHaveLength(3);
    const b = handleRequest(a.row, { op: 'action', seed: a.response.seed, t: 2000, action: { type: 'openChest', tier: 'ferro' } }, T0 + 2000, rand);
    expect(b.response.result?.type).toBe('openChest');
    const client = clientView(b.response, T0 + 2000);
    expect(client.state.materials).toEqual(b.row.state.materials);
    expect(client.state.chests.ferro).toBe(1);
  });

  it('virar o dia gera missões novas', () => {
    const a = handleRequest(null, { op: 'sync' }, T0, rand);
    const day1 = a.row.state.daily!.day;
    const b = handleRequest(a.row, { op: 'sync' }, T0 + 24 * 3600 * 1000, rand);
    expect(b.row.state.daily!.day).not.toBe(day1);
  });
});
