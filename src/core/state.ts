import { insertByClass } from './formation';
import { BALANCE } from '../data/balance';
import { HEROES } from '../data/heroes';
import { anomalousChance, campAtk, campHp, clampCaps, emptyCamp, offlineHours, type BuildingId } from './camp';
import { emptyPrestige, prestigeGold, prestigeStat, type Prestige } from './prestige';
import { baseRank, heroRank, isRecruited, levelCap, RANK_STAT, teamSize } from './roster';
import type { HeroDef, Item, ItemSlot, Rarity, Tier } from '../data/types';
import { RECIPES, STARTING_RECIPES } from '../data/recipes';
import { addChest, emptyChests, track, type Chests, type Daily } from './progress';
import type { ChestTier } from '../data/types';
import { Battle, teamPower, type TeamMember } from './combat';
import { heroBonus } from './items';
import { rollKill, type DropHero, type KillKind, type KillLoot } from './drops';
import { createRng, type Rng } from './rng';
import { chapterOf, isChapterBossZone } from '../data/campaign';
import { grantChapter } from './campaign';

export interface HeroProgress {
  level: number;
  xp: number;
  /** ★ de promoção (nível máximo = 20 × (★+1)) */
  rank?: number;
}

export interface GameState {
  version: 5;
  gold: number;
  credits: number; // só via compra — no protótipo fica sempre 0
  bunkerKeys: number;
  zone: number;
  wave: number;
  /** Perdeu para o chefe: fica a farmar a onda 9 até o jogador desafiar de novo. */
  farmMode: boolean;
  /** ondas limpas no farm desde a última tentativa ao chefe (tenta de novo sozinho) */
  farmClears: number;
  /** índice do objetivo guiado atual (ver goals.ts) */
  goal: number;
  teamIds: string[];
  heroes: Record<string, HeroProgress>;
  materials: Record<string, number>;
  items: Item[];
  /** heroId → slot → uid do item equipado */
  equipment: Record<string, Partial<Record<ItemSlot, string>>>;
  pity: number;
  /** fusões falhadas seguidas por raridade (cada uma dá +10% na próxima) */
  fusionLuck?: Partial<Record<Rarity, number>>;
  /** receitas (plantas) conhecidas */
  blueprints: string[];
  /** baús guardados por abrir */
  chests: Chests;
  /** missões do dia */
  daily: Daily | null;
  /** heróis que o jogador tem (vêm da escolha inicial e de baús de herói) */
  recruited: string[];
  /** fragmentos por herói (de repetidos no baú) — pedidos na promoção ★ */
  fragments: Record<string, number>;
  /** Capítulos cujo diário já foi achado num Bunker (1–6). */
  lore?: number[];
  /** Marcos do Álbum já recolhidos */
  album?: string[];
  /** baús especiais por abrir */
  heroChests: number;
  recipeChests: number;
  /** maior zona alcançada em todas as corridas (libera as 5 vagas) */
  maxZone: number;
  /** níveis das construções da Base */
  camp: Record<BuildingId, number>;
  /** Evacuação: medalhas e melhor zona da corrida */
  prestige: Prestige;
  lastBunkerDay: string | null;
  lastSeen: number;
  seed: number;
}

const SAVE_KEY = 'bunker-idle-save';

export function newGame(): GameState {
  return {
    version: 5,
    gold: 0,
    credits: 0,
    bunkerKeys: 0,
    zone: 1,
    wave: 1,
    farmMode: false,
    farmClears: 0,
    goal: 0,
    teamIds: [],
    heroes: Object.fromEntries(HEROES.map((h) => [h.id, { level: 1, xp: 0, rank: baseRank(h) }])),
    materials: {},
    items: [],
    equipment: {},
    pity: 0,
    blueprints: [...STARTING_RECIPES],
    chests: emptyChests(),
    daily: null,
    recruited: [],
    fragments: {},
    lore: [],
    album: [],
    heroChests: 0,
    recipeChests: 0,
    maxZone: 1,
    camp: emptyCamp(),
    prestige: emptyPrestige(),
    lastBunkerDay: null,
    lastSeen: Date.now(),
    seed: Math.floor(Math.random() * 2 ** 31),
  };
}

export function heroDef(id: string): HeroDef | undefined {
  return HEROES.find((h) => h.id === id);
}

export function teamDefs(state: GameState): HeroDef[] {
  return state.teamIds.map(heroDef).filter((h): h is HeroDef => !!h);
}

/** Equipe com nível e bônus dos itens — usada no combate e no Poder. */
export function teamWithLevels(state: GameState): TeamMember[] {
  return teamDefs(state).map((def) => ({ def, level: state.heroes[def.id]?.level ?? 1, bonus: heroBonus(state, def.id), mult: heroMult(state, def) }));
}

/** Pontos de poder (PP) de um herói: nível, itens, ★ e Base. Serve também para heróis na reserva. */
export function heroPower(state: GameState, id: string) {
  const def = HEROES.find((h) => h.id === id);
  if (!def) return 0;
  return teamPower([{ def, level: state.heroes[id]?.level ?? 1, bonus: heroBonus(state, id), mult: heroMult(state, def) }]);
}

/** PP depois de uma mudança hipotética (para mostrar "+X PP" antes de o jogador decidir). */
export function powerIf(state: GameState, change: (s: GameState) => void, heroId?: string) {
  const s = structuredClone(state);
  change(s);
  return heroId ? heroPower(s, heroId) : groupPower(s);
}

/** PP da equipe que luta (soma do PP de cada herói, para bater com o que aparece em cada um). */
export const groupPower = (state: GameState) => state.teamIds.reduce((t, id) => t + heroPower(state, id), 0);

/** Multiplicador de ataque/vida de um herói: ★ de promoção × Base. */
export function heroMult(state: GameState, def: HeroDef) {
  const r = 1 + RANK_STAT * (heroRank(state, def) - baseRank(def));
  const p = prestigeStat(state);
  return { atk: r * campAtk(state) * p, hp: r * campHp(state) * p };
}

/** Equipe vista pelos drops: profissão, nível e bônus da ferramenta. */
export function team(state: GameState): DropHero[] {
  return teamWithLevels(state).map(({ def, level, bonus }) => ({ profession: def.profession, level, dropBonus: bonus?.dropBonus ?? 0 }));
}

export function createBattle(state: GameState, rng: Rng) {
  return new Battle({ team: teamWithLevels(state), zone: state.zone, wave: state.wave, rng, anomalousChance: anomalousChance(state) });
}

// ───────── Recompensas e progressão ─────────

export function applyLoot(state: GameState, loot: KillLoot) {
  state.gold += loot.gold;
  for (const [id, n] of Object.entries(loot.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  if (loot.bunkerKey) state.bunkerKeys = Math.min(BALANCE.bunkerKey.maxStored, state.bunkerKeys + 1);
}

/** Dá XP a todos os heróis da equipe. Retorna os ids que subiram de nível. */
export function grantXp(state: GameState, amount: number): string[] {
  const leveled: string[] = [];
  for (const id of state.teamIds) {
    const p = (state.heroes[id] ??= { level: 1, xp: 0 });
    const def = heroDef(id);
    const cap = def ? levelCap(heroRank(state, def)) : Infinity;
    if (p.level >= cap) {
      p.xp = 0; // no teto: precisa de promoção
      continue;
    }
    p.xp += amount;
    while (p.xp >= BALANCE.xp.toNext(p.level)) {
      if (p.level >= cap) {
        p.xp = 0;
        break;
      }
      p.xp -= BALANCE.xp.toNext(p.level);
      p.level++;
      if (!leveled.includes(id)) leveled.push(id);
    }
  }
  return leveled;
}

/**
 * Dá uma planta nova de tier ≤ maxTier (preferindo a do tier mais alto que falta).
 * Devolve o id ou null se já conhece todas até esse tier.
 */
export function grantBlueprint(state: GameState, maxTier: Tier, rng: Rng): string | null {
  const unknown = RECIPES.filter((r) => r.tier <= maxTier && !state.blueprints.includes(r.id));
  if (!unknown.length) return null;
  const top = Math.max(...unknown.map((r) => r.tier));
  const pool = unknown.filter((r) => r.tier === top);
  const pick = pool[Math.floor(rng() * pool.length)];
  state.blueprints.push(pick.id);
  return pick.id;
}

export function onKill(state: GameState, kind: KillKind, rng: Rng) {
  const loot = rollKill(team(state), state.zone, kind, rng);
  loot.gold = Math.round(loot.gold * prestigeGold(state));
  applyLoot(state, loot);
  // Baús especiais (receitas e herói) só de inimigos fortes
  let recipeChest = false;
  let heroChest = false;
  if (kind !== 'common') {
    if (rng() < BALANCE.recipeChest[kind]) recipeChest = true;
    if (rng() < BALANCE.heroChest[kind]) heroChest = true;
  }
  if (recipeChest) state.recipeChests++;
  if (heroChest) state.heroChests++;
  // Baús: chefe dá sempre um; anômalo às vezes
  let chest: ChestTier | null = null;
  if (kind === 'boss') chest = rng() < BALANCE.chestDrop.bossFerro ? 'ferro' : 'madeira';
  else if (kind === 'anomalous' && rng() < BALANCE.chestDrop.anomalous) chest = 'madeira';
  if (chest && !addChest(state, chest)) chest = null;

  track(state, 'kill');
  track(state, 'gold', loot.gold);
  if (kind === 'anomalous') track(state, 'anomalous');

  const mult = kind === 'boss' ? 10 : kind === 'anomalous' ? 4 : 1;
  const leveled = grantXp(state, BALANCE.xp.perKill * (state.zone + 1) * mult);
  clampCaps(state);
  return { loot, leveled, chest, recipeChest, heroChest };
}

export function onWaveCleared(state: GameState, wasBoss: boolean) {
  if (wasBoss) {
    track(state, 'boss');
    state.zone++;
    state.prestige.runBest = Math.max(state.prestige.runBest, state.zone);
    if (state.zone > state.maxZone) {
      state.maxZone = state.zone;
      const prize = BALANCE.zoneRewards[state.zone];
      if (prize === 'heroi') state.heroChests++;
      if (prize === 'receitas') state.recipeChests++;
      // Venceu o chefe de capítulo (zona 5, 10 … 30)
      if (isChapterBossZone(state.zone - 1)) grantChapter(state, chapterOf(state.zone - 1).n);
    }
    state.wave = 1;
    state.farmMode = false;
  } else if (state.farmMode && state.wave >= BALANCE.wavesPerZone - 1) {
    state.wave = BALANCE.wavesPerZone - 1; // continua a farmar antes do chefe
    state.farmClears = (state.farmClears ?? 0) + 1;
    if (state.farmClears >= BALANCE.autoBossAfter) challengeBoss(state); // tenta o chefe de novo sozinho
  } else {
    state.wave++;
  }
  clampCaps(state);
}

export function onTeamWiped(state: GameState, wasBoss: boolean) {
  if (wasBoss) {
    state.farmMode = true;
    state.wave = BALANCE.wavesPerZone - 1;
  } else {
    state.wave = Math.max(1, state.wave - 1);
  }
}

export function challengeBoss(state: GameState) {
  state.farmMode = false;
  state.farmClears = 0;
  state.wave = BALANCE.wavesPerZone;
}

export function trainCost(state: GameState, id: string) {
  return BALANCE.xp.trainCost(state.heroes[id]?.level ?? 1);
}

export function atLevelCap(state: GameState, id: string) {
  const def = heroDef(id);
  return !!def && (state.heroes[id]?.level ?? 1) >= levelCap(heroRank(state, def));
}

export function trainHero(state: GameState, id: string): boolean {
  const cost = trainCost(state, id);
  if (state.gold < cost || atLevelCap(state, id) || !isRecruited(state, id)) return false;
  state.gold -= cost;
  state.heroes[id].level++;
  state.heroes[id].xp = 0;
  return true;
}

export function toggleTeamMember(state: GameState, id: string): boolean {
  if (state.teamIds.includes(id)) {
    if (state.teamIds.length <= 1) return false;
    state.teamIds = state.teamIds.filter((x) => x !== id);
  } else {
    if (state.teamIds.length >= teamSize(state) || !isRecruited(state, id)) return false;
    state.teamIds = insertByClass(state.teamIds, id);
  }
  return true;
}

// ───────── Offline ─────────

/**
 * Progresso offline: simula 2 min de combate na onda atual (sem passar chefes),
 * mede abates/segundo e aplica ao tempo fora. No servidor será igual.
 */
export function offlineProgress(state: GameState, now = Date.now(), rngIn?: Rng) {
  const seconds = Math.min(Math.max(0, (now - state.lastSeen) / 1000), offlineHours(state) * 3600);
  state.lastSeen = now;
  if (seconds < 60) return null;

  const rng = rngIn ?? createRng(state.seed ^ Math.floor(now / 1000));
  const farmWave = state.wave === BALANCE.wavesPerZone ? BALANCE.wavesPerZone - 1 : state.wave;
  const battle = new Battle({ team: teamWithLevels(state), zone: state.zone, wave: farmWave, rng, anomalousChance: anomalousChance(state) });
  const SAMPLE = 120;
  const counts: Record<KillKind, number> = { common: 0, boss: 0, anomalous: 0 };
  for (let t = 0; t < SAMPLE; t++) {
    battle.tick(1);
    for (const e of battle.drainEvents()) {
      if (e.type === 'kill') counts[e.kind]++;
      if (e.type === 'waveCleared') battle.setWave(state.zone, farmWave);
    }
  }

  const scale = seconds / SAMPLE;
  const kills = Math.floor((counts.common + counts.anomalous) * scale);
  const before = { gold: state.gold, mats: { ...state.materials }, keys: state.bunkerKeys };
  const leveled = new Set<string>();

  // Rola o loot abate a abate até 5000; acima disso multiplica a amostra (barato no celular).
  const rolls = Math.min(kills, 5000);
  const factor = kills / Math.max(1, rolls);
  const agg: KillLoot = { gold: 0, materials: {}, bunkerKey: false };
  let keys = 0;
  for (let i = 0; i < rolls; i++) {
    const kind: KillKind = rng() < counts.anomalous / Math.max(1, counts.common + counts.anomalous) ? 'anomalous' : 'common';
    const l = rollKill(team(state), state.zone, kind, rng);
    agg.gold += l.gold;
    for (const [id, n] of Object.entries(l.materials)) agg.materials[id] = (agg.materials[id] ?? 0) + n;
    if (l.bunkerKey) keys++;
  }
  applyLoot(state, {
    gold: Math.round(agg.gold * factor * BALANCE.offlineGoldRate * prestigeGold(state)),
    materials: Object.fromEntries(Object.entries(agg.materials).map(([id, n]) => [id, Math.round(n * factor)])),
    bunkerKey: false,
  });
  state.bunkerKeys = Math.min(BALANCE.bunkerKey.maxStored, state.bunkerKeys + Math.round(keys * factor));
  grantXp(state, BALANCE.xp.perKill * (state.zone + 1) * kills).forEach((id) => leveled.add(id));
  const rawGold = state.gold - before.gold;
  clampCaps(state);
  track(state, 'kill', kills);
  track(state, 'gold', state.gold - before.gold);

  const materials: Record<string, number> = {};
  for (const [id, n] of Object.entries(state.materials)) {
    const diff = n - (before.mats[id] ?? 0);
    if (diff > 0) materials[id] = diff;
  }
  return {
    seconds,
    kills,
    gold: state.gold - before.gold,
    keys: state.bunkerKeys - before.keys,
    materials,
    leveled: [...leveled],
    limitHours: offlineHours(state),
    /** ouro que não coube no Armazém */
    lostGold: Math.max(0, rawGold - (state.gold - before.gold)),
  };
}

// ───────── Bunker diário ─────────

export { todayKey } from './progress';
import { todayKey } from './progress';

export function canEnterBunker(state: GameState, now = Date.now()) {
  return state.lastBunkerDay !== todayKey(new Date(now)) || state.bunkerKeys > 0;
}

// ───────── Save ─────────

export function save(state: GameState) {
  state.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    /* armazenamento indisponível — ignora */
  }
}

/** Carrega o save e completa campos que não existiam em versões antigas. */
export function load(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    /* save corrompido — começa de novo */
  }
  return newGame();
}

/** Versão do save. Saves anteriores à 3 recomeçam do zero (ritmo novo do jogo). */
export const SAVE_VERSION = 5; // 5: Base com prédios que liberam e Armazém com limites (recomeço)

export function migrate(old: Partial<GameState> & { version?: number }): GameState {
  const base = newGame();
  if ((old.version ?? 1) < SAVE_VERSION) return base;
  const s = { ...base, ...old, version: SAVE_VERSION as 5 };
  s.heroes = { ...base.heroes, ...(old.heroes ?? {}) };
  s.equipment = old.equipment ?? {};
  s.goal = old.goal ?? 0;
  s.farmClears = old.farmClears ?? 0;
  s.items = old.items ?? [];
  s.chests = { ...emptyChests(), ...(old.chests ?? {}) };
  s.daily = old.daily ?? null;
  s.camp = { ...emptyCamp(), ...(old.camp ?? {}) };
  s.prestige = { ...emptyPrestige(), ...(old.prestige ?? {}) };
  s.prestige.runBest = Math.max(s.prestige.runBest, s.zone);
  s.fragments = { ...(old.fragments ?? {}) };
  s.lore = Array.isArray(old.lore) ? old.lore.filter((n: unknown) => typeof n === 'number') : [];
  s.album = Array.isArray(old.album) ? old.album.filter((n: unknown) => typeof n === 'string') : [];
  s.heroChests = old.heroChests ?? 0;
  s.recipeChests = old.recipeChests ?? 0;
  s.maxZone = Math.max(old.maxZone ?? 1, s.zone);
  s.recruited = ((old.recruited ?? []) as string[]).filter((id, k, a) => heroDef(id) && a.indexOf(id) === k);
  for (const h of HEROES) {
    const p = (s.heroes[h.id] ??= { level: 1, xp: 0 });
    p.rank = Math.min(9, Math.max(p.rank ?? 0, baseRank(h)));
  }
  s.teamIds = (s.teamIds ?? []).filter((id) => s.recruited.includes(id)).slice(0, teamSize(s));
  if (!s.teamIds.length && s.recruited.length) s.teamIds = s.recruited.slice(0, teamSize(s));
  s.blueprints = Array.from(new Set([...STARTING_RECIPES, ...((old.blueprints ?? []) as string[]).filter((id) => RECIPES.some((r) => r.id === id))]));
  if (s.wave > BALANCE.wavesPerZone) s.wave = 1;
  return s;
}
