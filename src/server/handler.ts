/**
 * Lógica do servidor (pura, sem base de dados): recebe o save e o pedido, devolve o novo save
 * e a resposta. Corre dentro da Edge Function do Supabase e também nos testes.
 *
 * Modelo "janela":
 *   - O save guarda o estado no INÍCIO da janela, o seed do combate e as ações da janela.
 *   - O estado atual = simular a janela até agora (o navegador faz o mesmo e vê a mesma coisa).
 *   - Se o jogador esteve fora (sem sinal de vida), o tempo fora conta como progresso offline.
 *   - A janela recomeça a cada 10 min, depois de tempo offline, ou se ficar com muitas ações.
 */
import { albumReady } from '../core/album';
import { ActionError, parseAction, recordingRng, type ActionResult } from '../core/actions';
import { SLOTS } from '../core/items';
import { GameSession, STEP_MS, type LoggedAction } from '../core/session';
import { createBattle, migrate, newGame, offlineProgress, SAVE_VERSION, teamWithLevels, type GameState } from '../core/state';
import { teamPower } from '../core/combat';
import { createRng } from '../core/rng';
import { equippedBy, heroBonus, itemScore } from '../core/items';
import { currentGoal } from '../core/goals';
import { canEnterBunker, trainCost, atLevelCap } from '../core/state';
import { canPromote, teamSize } from '../core/roster';
import { BUILDINGS, buildCost } from '../core/camp';
import { hasBunkerPower } from '../core/bunker';
import { checkCraft } from '../core/synthesis';
import { RECIPES } from '../data/recipes';
import { ensureDaily, todayKey } from '../core/progress';
import { HEROES } from '../data/heroes';
import { baseRank } from '../core/roster';
import { BALANCE, RARITY_ORDER } from '../data/balance';
import type { Item } from '../data/types';
import { recipeById } from '../data/recipes';

export const WINDOW_MAX_MS = 10 * 60 * 1000;
/** Sem pedidos há mais do que isto → o jogador fechou o jogo. */
export const ONLINE_GRACE_MS = 90 * 1000;
/** Tolerância para o relógio do navegador estar à frente. */
const CLOCK_SLACK_MS = 3000;
const MAX_ACTIONS_PER_WINDOW = 300;

export interface SaveRow {
  state: GameState;
  window_state: GameState | null;
  battle_seed: number;
  window_start: number;
  window_actions: LoggedAction[];
  imported: boolean;
  last_tick: number;
  /** Telemetria de ritmo: início da sessão atual, tempo ativo acumulado e início da partida (ms). */
  session_start?: number | null;
  active_ms?: number | null;
  run_start?: number | null;
}

export interface GameRequest {
  op: 'sync' | 'action';
  action?: unknown;
  /** ms desde o início da janela, segundo o navegador */
  t?: number;
  /** janela que o navegador julga estar a jogar */
  seed?: number;
  /** save local (só usado na criação da conta) */
  localState?: unknown;
  /** eventos da interface desde o último pedido (abas, toques, erros) — só para análise */
  ui?: unknown;
}

export interface OfflineSummary {
  seconds: number;
  kills: number;
  gold: number;
  keys: number;
  materials: Record<string, number>;
  leveled: string[];
}

export interface GameResponse {
  windowState: GameState;
  seed: number;
  windowStart: number;
  serverNow: number;
  actions: LoggedAction[];
  offline?: OfflineSummary | null;
  result?: ActionResult;
  error?: string;
}

export interface Log {
  kind: string;
  payload: Record<string, unknown>;
}

const newSeed = (random: () => number) => Math.floor(random() * 2 ** 31);

/** Limpa um save vindo do navegador (só na criação da conta). Créditos nunca são importados. */
export function sanitizeImport(raw: unknown): GameState {
  const s = migrate((raw && typeof raw === 'object' ? raw : {}) as Partial<GameState>);
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
  s.credits = 0;
  // Baús e missões só se ganham no servidor: o jogo local entra com poucos baús e sem missões
  s.chests = { madeira: num(s.chests?.madeira, 5), ferro: num(s.chests?.ferro, 2), ouro: 0 };
  s.daily = null;
  s.prestige = { medals: 0, evacuations: 0, runBest: 1 }; // medalhas só se ganham no servidor
  // Heróis, fragmentos e baús especiais só se ganham no servidor: entra no máximo com 3 heróis
  s.recruited = s.recruited.filter((id) => !HEROES.find((h) => h.id === id)?.secret).slice(0, 3);
  s.teamIds = s.teamIds.filter((id) => s.recruited.includes(id));
  if (!s.teamIds.length) s.teamIds = s.recruited.slice(0, 3);
  s.fragments = {};
  s.fusionLuck = {};
  s.lore = [];
  s.album = [];
  s.heroChests = 0;
  s.recipeChests = 0;
  for (const k of Object.keys(s.camp) as (keyof typeof s.camp)[]) s.camp[k] = num(s.camp[k], 3);
  s.zone = Math.max(1, num(s.zone, 30));
  s.maxZone = s.zone;
  s.wave = Math.max(1, num(s.wave, BALANCE.wavesPerZone));
  s.gold = num(s.gold, 1_000_000);
  s.bunkerKeys = num(s.bunkerKeys, BALANCE.bunkerKey.maxStored);
  s.pity = num(s.pity, BALANCE.synth.pityEpicAfter - 1);
  for (const id of Object.keys(s.heroes)) {
    const def = HEROES.find((h) => h.id === id);
    const level = Math.max(1, num(s.heroes[id]?.level, 80));
    s.heroes[id] = { level: Math.min(level, 20), xp: 0, rank: def ? baseRank(def) : 0 };
  }
  s.materials = Object.fromEntries(
    Object.entries(s.materials ?? {})
      .filter(([id]) => /^[a-z]+_t[1-4]$/.test(id))
      .map(([id, n]) => [id, num(n, 5000)]),
  );
  s.items = (Array.isArray(s.items) ? s.items : [])
    .filter((i: Item) => i && typeof i.uid === 'string' && SLOTS.includes(i.slot) && RARITY_ORDER.includes(i.rarity))
    .slice(0, 200)
    .map((i: Item) => ({
      uid: i.uid.slice(0, 32),
      slot: i.slot,
      rarity: i.rarity,
      level: Math.max(1, num(i.level, 40)),
      stats: Object.fromEntries(Object.entries(i.stats ?? {}).map(([k, v]) => [k, num(v, 500)])),
      ...(typeof i.recipeId === 'string' && recipeById(i.recipeId) ? { recipeId: i.recipeId, name: recipeById(i.recipeId)!.name } : {}),
      plus: num(i.plus, 10),
    }));
  const uids = new Set(s.items.map((i) => i.uid));
  s.equipment = Object.fromEntries(
    Object.entries(s.equipment ?? {}).map(([hero, slots]) => [
      hero,
      Object.fromEntries(Object.entries(slots ?? {}).filter(([, uid]) => typeof uid === 'string' && uids.has(uid))),
    ]),
  );
  s.lastSeen = Date.now();
  return s;
}

export function handleRequest(
  existing: SaveRow | null,
  req: GameRequest,
  now: number,
  random: () => number,
): { row: SaveRow; response: GameResponse; logs: Log[] } {
  const logs: Log[] = [];

  // 1) Conta nova: cria o save (importa o progresso local uma única vez)
  let row: SaveRow;
  if (!existing) {
    const imported = !!req.localState;
    const state = imported ? sanitizeImport(req.localState) : newGame();
    state.lastSeen = now;
    ensureDaily(state, now, random);
    row = { state, window_state: state, battle_seed: newSeed(random), window_start: now, window_actions: [], imported, last_tick: now, session_start: now, active_ms: 0, run_start: now };
    logs.push({ kind: imported ? 'create_import' : 'create', payload: { zone: state.zone } });
  } else {
    // migrate: saves de versões antigas ganham os campos novos (ex.: plantas iniciais)
    row = {
      ...existing,
      state: migrate(existing.state),
      window_state: migrate(existing.window_state ?? existing.state),
      window_actions: existing.window_actions ?? [],
    };
    // save de uma versão antiga (o jogo recomeçou) ou sem telemetria: a partida conta a partir de agora
    if ((existing.state?.version ?? 1) < SAVE_VERSION || !row.run_start) {
      row.run_start = now;
      row.active_ms = 0;
      row.session_start = now;
    }
  }
  const zoneBefore = row.state.maxZone;

  // 2) Põe a janela em dia
  const elapsed = Math.max(0, now - row.window_start);
  const onlineUntil = Math.min(elapsed, Math.max(0, row.last_tick - row.window_start) + ONLINE_GRACE_MS);
  const onlineMs = Math.floor(onlineUntil / STEP_MS) * STEP_MS;
  let session: GameSession;
  let rotate = elapsed > WINDOW_MAX_MS || row.window_actions.length >= MAX_ACTIONS_PER_WINDOW;
  try {
    session = GameSession.replay(row.window_state!, row.battle_seed, row.window_actions, onlineMs);
  } catch {
    // janela de uma versão antiga do jogo que já não reproduz: recomeça a partir do último estado guardado
    logs.push({ kind: 'window_reset', payload: { actions: row.window_actions.length } });
    row.window_state = row.state;
    row.window_actions = [];
    session = new GameSession(row.state, row.battle_seed);
    rotate = true;
  }
  let offline: OfflineSummary | null = null;

  if (elapsed - onlineUntil > 60_000) {
    // Esteve fora: o tempo depois do último sinal de vida conta como offline
    session.state.lastSeen = row.window_start + onlineUntil;
    offline = offlineProgress(session.state, now, random);
    if (offline) logs.push({ kind: 'offline', payload: { seconds: Math.round(offline.seconds), kills: offline.kills, gold: offline.gold, keys: offline.keys } });
    rotate = true;
    // a sessão anterior acabou no último sinal de vida; começa uma nova
    const lastSession = Math.max(0, row.last_tick - (row.session_start ?? row.last_tick));
    row.active_ms = (row.active_ms ?? 0) + lastSession;
    logs.push({ kind: 'session', payload: { minutes: Math.round(lastSession / 6000) / 10, zone: session.state.maxZone, awayMin: Math.round((now - row.last_tick) / 60000), snap: snapshot(session.state) } });
    row.session_start = now;
  }

  // Dia novo (meia-noite de Brasília): recomeça a janela para gerar as missões
  if (session.state.daily?.day !== todayKey(new Date(now))) rotate = true;

  if (rotate) {
    row.window_state = structuredClone(session.state);
    ensureDaily(row.window_state, now, random);
    row.battle_seed = newSeed(random);
    row.window_start = now;
    row.window_actions = [];
    session = new GameSession(row.window_state, row.battle_seed);
  }
  const nowMs = Math.floor((now - row.window_start) / STEP_MS) * STEP_MS;

  // 3) Ação do jogador
  let result: ActionResult | undefined;
  let error: string | undefined;
  if (req.op === 'action') {
    try {
      const action = parseAction(req.action);
      const lastT = row.window_actions.at(-1)?.t ?? 0;
      // instante pedido pelo navegador (se a janela for a mesma), senão agora
      let t = req.seed === row.battle_seed && typeof req.t === 'number' && Number.isFinite(req.t) ? req.t : nowMs;
      t = Math.floor(Math.min(Math.max(t, lastT), nowMs + CLOCK_SLACK_MS) / STEP_MS) * STEP_MS;

      const replayed = GameSession.replay(row.window_state!, row.battle_seed, row.window_actions, t);
      const { rng, rolls } = recordingRng(random);
      const entry: LoggedAction = { t, at: now, action, rolls };
      const goldBefore = replayed.state.gold;
      result = replayed.apply(entry, rng);
      const goldDelta = replayed.state.gold - goldBefore;
      const after = replayed.state;
      replayed.advanceTo(Math.max(t, nowMs));
      session = replayed;
      row.window_actions = [...row.window_actions, entry];
      logs.push({ kind: `action:${action.type}`, payload: { ...summarize(result), ...actionArgs(action, after), goldDelta } });
    } catch (e) {
      if (!(e instanceof ActionError)) throw e;
      error = e.message;
    }
  }

  // 4) Telemetria: eventos da interface (o que o jogador abre, toca e não consegue fazer)
  const ui = cleanUi(req.ui);
  if (ui.length) logs.push({ kind: 'ui', payload: { events: ui, zone: session.state.maxZone } });

  // Telemetria: zonas novas, com o tempo de partida (relógio) e o tempo ativo
  for (let z = zoneBefore + 1; z <= session.state.maxZone; z++) {
    const st = session.state;
    logs.push({
      kind: 'zone',
      payload: {
        zone: z,
        wallMin: Math.round((now - (row.run_start ?? now)) / 6000) / 10,
        activeMin: Math.round(((row.active_ms ?? 0) + now - (row.session_start ?? now)) / 6000) / 10,
        team: st.teamIds.map((id) => `${id}:${HEROES.find((h) => h.id === id)?.rarity ?? '?'}:${st.heroes[id]?.level ?? 1}`),
        heroes: st.recruited.length,
        evacuations: st.prestige.evacuations,
        snap: snapshot(st),
      },
    });
  }

  // 5) Guarda
  session.state.lastSeen = now;
  row.state = session.state;
  row.last_tick = now;

  return {
    row,
    response: {
      windowState: row.window_state!,
      seed: row.battle_seed,
      windowStart: row.window_start,
      serverNow: now,
      actions: row.window_actions,
      offline,
      result,
      error,
    },
    logs,
  };
}

/** O que a ação pediu (herói, construção, baú…) e o estado que interessa depois dela. */
function actionArgs(a: ReturnType<typeof parseAction>, st: GameState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ('heroId' in a) {
    out.heroId = a.heroId;
    out.level = st.heroes[a.heroId]?.level;
    out.rank = st.heroes[a.heroId]?.rank;
  }
  if (a.type === 'build') out.building = `${a.id}:${st.camp[a.id as keyof typeof st.camp] ?? 0}`;
  if (a.type === 'synth') out.recipe = a.recipeId;
  if (a.type === 'refine') out.material = a.id;
  if (a.type === 'enhance') out.uid = a.uid;
  return out;
}

/**
 * Fotografia do jogador para análise de balanço: economia, heróis, itens e
 * quanto cada herói da equipe contribui numa luta de 60 s na zona atual.
 */
export function snapshot(st: GameState) {
  const members = teamWithLevels(st);
  const share = contribution(st);
  const items = st.items;
  const rar: Record<string, number> = {};
  for (const i of items) rar[i.rarity] = (rar[i.rarity] ?? 0) + 1;
  const mats: Record<string, number> = {};
  for (const [id, n] of Object.entries(st.materials)) if (n > 0) mats[`t${id.slice(-1)}`] = (mats[`t${id.slice(-1)}`] ?? 0) + n;
  return {
    gold: st.gold,
    zone: st.zone,
    wave: st.wave,
    power: teamPower(members),
    team: members.map((m, i) => ({
      id: m.def.id,
      tier: m.def.rarity,
      lvl: m.level,
      rank: st.heroes[m.def.id]?.rank ?? 0,
      items: Object.keys(st.equipment[m.def.id] ?? {}).length,
      bonus: heroBonus(st, m.def.id),
      dmg: share[i]?.dmg ?? 0,
      heal: share[i]?.heal ?? 0,
    })),
    bench: st.recruited.filter((id) => !st.teamIds.includes(id)).map((id) => `${id}:${st.heroes[id]?.level ?? 1}`),
    items: { n: items.length, rar, best: Math.max(0, ...items.map((i) => i.level)), plus: Math.max(0, ...items.map((i) => i.plus ?? 0)) },
    mats,
    camp: st.camp,
    stock: { ...st.chests, hero: st.heroChests, recipe: st.recipeChests, keys: st.bunkerKeys },
    blueprints: st.blueprints.length,
    fragments: Object.values(st.fragments).reduce((a, b) => a + b, 0),
    pity: st.pity,
    medals: st.prestige.medals,
    lore: (st.lore ?? []).length,
    idle: missed(st),
  };
}

/** O que o jogador poderia fazer agora e não está fazendo (recompensas paradas, ouro sem uso…). */
function missed(st: GameState, now = Date.now()) {
  const goal = currentGoal(st);
  const daily = st.daily;
  const team = st.teamIds;
  const betterIdle = st.items.filter((it) => {
    if (equippedBy(st, it.uid)) return false;
    return team.some((h) => {
      const cur = st.equipment[h]?.[it.slot];
      const curItem = cur ? st.items.find((i) => i.uid === cur) : undefined;
      return !curItem || itemScore(it) > itemScore(curItem);
    });
  }).length;
  return {
    goalReady: !!goal && goal.done(st),
    missionsReady: daily ? daily.missions.filter((m) => !m.claimed && m.progress >= m.target).length : 0,
    bonusReady: !!daily && !daily.bonusClaimed && daily.missions.every((m) => m.claimed),
    chests: st.chests.madeira + st.chests.ferro + st.chests.ouro + st.heroChests + st.recipeChests,
    bunkerFree: st.teamIds.length > 0 && st.lastBunkerDay !== todayKey(new Date(now)),
    trainable: team.filter((h) => !atLevelCap(st, h) && trainCost(st, h) <= st.gold).length,
    promotable: team.filter((h) => canPromote(st, h)).length,
    buildable: BUILDINGS.filter((b) => {
      const lv = st.camp[b.id] ?? 0;
      if (lv >= b.max) return false;
      const c = buildCost(b, lv, st.zone);
      return c.gold <= st.gold && Object.entries(c.materials).every(([m, n]) => (st.materials[m] ?? 0) >= n);
    }).map((b) => b.id),
    craftable: RECIPES.filter((r) => st.blueprints.includes(r.id) && checkCraft(st, r, []).ok).length,
    betterItemsIdle: betterIdle,
    freeSlots: Math.max(0, Math.min(teamSize(st), st.recruited.length) - team.length),
    farming: st.farmMode,
    canBunker: canEnterBunker(st, now),
    bunkerPowerOk: hasBunkerPower(st),
    albumReady: albumReady(st).length,
  };
}

/** Eventos da interface: lista curta e limpa (nada que o navegador mande é confiável). */
function cleanUi(raw: unknown): { t: number; e: string; d?: string; n?: number }[] {
  if (!Array.isArray(raw)) return [];
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  return raw.slice(0, 80).flatMap((x) => {
    if (!x || typeof x !== 'object') return [];
    const o = x as Record<string, unknown>;
    const e = str(o.e, 24);
    if (!e || !/^[a-z:_-]+$/i.test(e)) return [];
    const ev: { t: number; e: string; d?: string; n?: number } = { t: typeof o.t === 'number' && Number.isFinite(o.t) ? Math.round(o.t) : 0, e };
    const d = str(o.d, 60);
    if (d) ev.d = d;
    if (typeof o.n === 'number' && Number.isFinite(o.n)) ev.n = Math.round(o.n * 10) / 10;
    return [ev];
  });
}

/** Luta de teste de 60 s (seed fixo, onda normal) contando dano e cura de cada herói da equipe. */
function contribution(st: GameState) {
  if (!st.teamIds.length) return [];
  const probe = structuredClone(st);
  probe.wave = Math.min(probe.wave, BALANCE.wavesPerZone - 1);
  const b = createBattle(probe, createRng(12345));
  const out = probe.teamIds.map(() => ({ dmg: 0, heal: 0 }));
  for (let s = 0; s < 600; s++) {
    b.tick(0.1);
    for (const e of b.drainEvents()) {
      if (e.type === 'damage' && e.target === 'zombie' && typeof e.from === 'number' && out[e.from]) out[e.from].dmg += e.amount;
      if (e.type === 'heal' && typeof e.from === 'number' && out[e.from]) out[e.from].heal += e.amount; // quem curou
      if (e.type === 'waveCleared') b.setWave(probe.zone, probe.wave);
    }
  }
  return out.map((o) => ({ dmg: Math.round(o.dmg), heal: Math.round(o.heal) }));
}

function summarize(r: ActionResult): Record<string, unknown> {
  if (r.type === 'synth') return { rarity: r.item.rarity, slot: r.item.slot, level: r.item.level };
  if (r.type === 'bunker') return { rooms: r.result.roomsCleared, chest: r.result.rewards.chest, gold: r.result.rewards.gold, lore: r.result.rewards.lore ?? null };
  if (r.type === 'dismantle') return { gold: r.gold, count: r.count ?? 1 };
  if (r.type === 'sell') return { gold: r.gold, count: r.count };
  if (r.type === 'album') return { id: r.id, gold: r.gold };
  if (r.type === 'fuse') return { from: r.result.from, success: r.result.success, chance: r.result.chance, level: r.result.item.level };
  if (r.type === 'openChest') return { tier: r.rewards.tier, gold: r.rewards.gold, items: r.rewards.items.length, blueprint: r.rewards.blueprint };
  if (r.type === 'claim') return { chest: r.chest, gold: r.gold };
  if (r.type === 'evacuate') return { medals: r.medals };
  if (r.type === 'heroChest') return { hero: r.result.heroId, isNew: r.result.isNew, fragments: r.result.fragments, tier: HEROES.find((h) => h.id === r.result.heroId)?.rarity };
  if (r.type === 'recipeChest') return { blueprint: r.result.blueprint, consolation: !!r.result.consolation };
  if (r.type === 'goal') return { reward: r.reward };
  if (r.type === 'enhance') return { success: r.success, plus: r.plus };
  return {};
}
