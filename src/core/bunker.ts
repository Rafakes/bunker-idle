import { materialId } from '../data/materials';
import { FAMILIES } from '../data/materials';
import type { Tier } from '../data/types';
import { tierForZone } from './drops';
import type { Rng } from './rng';
import { canEnterBunker, todayKey, type GameState } from './state';

export interface BunkerReward {
  roomsCleared: number;
  gold: number;
  materials: Record<string, number>;
}

/** Bunker: 5 salas + chefe. Prêmios melhores quanto mais longe a equipe chega. */
export function runBunker(state: GameState, rng: Rng): BunkerReward {
  if (!canEnterBunker(state)) throw new Error('Sem entradas no Bunker hoje');

  if (state.lastBunkerDay === todayKey()) state.bunkerKeys -= 1; // usa chave
  else state.lastBunkerDay = todayKey(); // usa a entrada grátis

  const power = state.zone + rng() * 3;
  const roomsCleared = Math.min(6, Math.max(1, Math.floor(power / 1.5)));
  const tier = Math.min(4, tierForZone(state.zone) + (roomsCleared === 6 ? 1 : 0)) as Tier;

  const reward: BunkerReward = { roomsCleared, gold: 50 * state.zone * roomsCleared, materials: {} };
  for (let i = 0; i < roomsCleared * 2; i++) {
    const id = materialId(FAMILIES[Math.floor(rng() * FAMILIES.length)], tier);
    reward.materials[id] = (reward.materials[id] ?? 0) + 1;
  }

  state.gold += reward.gold;
  for (const [id, n] of Object.entries(reward.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  return reward;
}
