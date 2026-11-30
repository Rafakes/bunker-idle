import { BALANCE } from '../data/balance';
import { HEROES } from '../data/heroes';
import type { HeroDef, Item } from '../data/types';
import { rollKill, type KillKind, type KillLoot } from './drops';
import { createRng, type Rng } from './rng';

export interface GameState {
  version: 1;
  gold: number;
  credits: number; // só via compra — no protótipo fica sempre 0
  bunkerKeys: number;
  zone: number;
  wave: number;
  teamIds: string[];
  materials: Record<string, number>;
  items: Item[];
  pity: number;
  lastBunkerDay: string | null;
  lastSeen: number;
  seed: number;
}

const SAVE_KEY = 'bunker-idle-save';

export function newGame(): GameState {
  return {
    version: 1,
    gold: 0,
    credits: 0,
    bunkerKeys: 0,
    zone: 1,
    wave: 1,
    teamIds: HEROES.slice(0, 5).map((h) => h.id),
    materials: {},
    items: [],
    pity: 0,
    lastBunkerDay: null,
    lastSeen: Date.now(),
    seed: Math.floor(Math.random() * 2 ** 31),
  };
}

export function team(state: GameState): HeroDef[] {
  return state.teamIds.map((id) => HEROES.find((h) => h.id === id)!).filter(Boolean);
}

/** Abates por segundo (modelo simplificado, serve também para o offline). */
export function killsPerSecond(state: GameState): number {
  const dps = team(state).reduce((s, h) => s + h.baseAtk, 0);
  const zombieHp = 55 * BALANCE.zombieHpGrowth ** (state.zone - 1);
  return dps / zombieHp;
}

export function applyLoot(state: GameState, loot: KillLoot) {
  state.gold += loot.gold;
  for (const [id, n] of Object.entries(loot.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  if (loot.bunkerKey) state.bunkerKeys = Math.min(BALANCE.bunkerKey.maxStored, state.bunkerKeys + 1);
}

/** Processa N abates, avançando ondas/zona. Retorna o loot somado. */
export function processKills(state: GameState, kills: number, rng: Rng): KillLoot {
  const total: KillLoot = { gold: 0, materials: {}, bunkerKey: false };
  for (let i = 0; i < kills; i++) {
    const isBoss = state.wave === BALANCE.wavesPerZone;
    const kind: KillKind = isBoss ? 'boss' : rng() < 0.01 ? 'anomalous' : 'common';
    const loot = rollKill(team(state), state.zone, kind, rng);
    applyLoot(state, loot);
    total.gold += loot.gold;
    for (const [id, n] of Object.entries(loot.materials)) total.materials[id] = (total.materials[id] ?? 0) + n;
    total.bunkerKey ||= loot.bunkerKey;

    state.wave += 1;
    if (state.wave > BALANCE.wavesPerZone) {
      state.wave = 1;
      state.zone += 1;
    }
  }
  return total;
}

export function offlineProgress(state: GameState, now = Date.now()) {
  const seconds = Math.min((now - state.lastSeen) / 1000, BALANCE.offlineMaxHours * 3600);
  const kills = Math.floor(seconds * killsPerSecond(state));
  const rng = createRng(state.seed ^ now);
  const loot = kills > 0 ? processKills(state, kills, rng) : null;
  state.lastSeen = now;
  return { seconds, kills, loot };
}

export const todayKey = (d = new Date()) =>
  d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // reset 00:00 de Brasília

export function canEnterBunker(state: GameState) {
  return state.lastBunkerDay !== todayKey() || state.bunkerKeys > 0;
}

export function save(state: GameState) {
  state.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    /* armazenamento indisponível — ignora */
  }
}

export function load(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return JSON.parse(raw) as GameState;
  } catch {
    /* save corrompido — começa de novo */
  }
  return newGame();
}
