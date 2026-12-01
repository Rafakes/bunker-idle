/**
 * Evacuação (prestígio): recomeça da zona 1 e ganha 🎖️ Medalhas, bônus permanente.
 * Fica: itens, ★, Base, heróis recrutados, plantas, materiais, baús e missões.
 * Zera: zona, ouro, níveis/XP dos heróis.
 */
import type { GameState } from './state';

export const EVAC_MIN_ZONE = 10;
export const MEDAL_ATK = 0.02;
export const MEDAL_GOLD = 0.03;

export interface Prestige {
  medals: number;
  evacuations: number;
  /** maior zona alcançada nesta corrida */
  runBest: number;
}

export const emptyPrestige = (): Prestige => ({ medals: 0, evacuations: 0, runBest: 1 });

/** Medalhas por evacuar tendo chegado à zona `zone`. */
export const medalsFor = (zone: number) => (zone < EVAC_MIN_ZONE ? 0 : Math.floor(2 * (zone - EVAC_MIN_ZONE + 1) ** 1.5));

type P = Pick<GameState, 'prestige'>;
export const medals = (s: P) => s.prestige?.medals ?? 0;
export const prestigeStat = (s: P) => 1 + MEDAL_ATK * medals(s);
export const prestigeGold = (s: P) => 1 + MEDAL_GOLD * medals(s);

export class PrestigeError extends Error {}

export function evacuate(state: GameState) {
  const best = Math.max(state.prestige.runBest, state.zone);
  const gain = medalsFor(best);
  if (gain <= 0) throw new PrestigeError(`Chegue à zona ${EVAC_MIN_ZONE} para evacuar`);
  state.prestige.medals += gain;
  state.prestige.evacuations += 1;
  state.prestige.runBest = 1;
  state.zone = 1;
  state.wave = 1;
  state.farmMode = false;
  state.gold = 0;
  for (const p of Object.values(state.heroes)) {
    p.level = 1;
    p.xp = 0;
  }
  return gain;
}
