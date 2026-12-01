/** Só para testes: um jogo com 5 heróis na equipe e as receitas de tier 1 conhecidas. */
import { RECIPES } from '../data/recipes';
import { newGame } from './state';

export const TEST_TEAM = ['bruno', 'lia', 'tiago', 'ana', 'rui'];

export function teamGame() {
  const s = newGame();
  s.recruited = [...TEST_TEAM, 'nina'];
  s.teamIds = [...TEST_TEAM];
  s.maxZone = 10;
  s.blueprints = Array.from(new Set([...s.blueprints, ...RECIPES.filter((r) => r.tier === 1).map((r) => r.id)]));
  return s;
}
