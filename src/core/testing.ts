/** Só para testes: um jogo com 5 heróis na equipe e as receitas de tier 1 conhecidas. */
import { RECIPES } from '../data/recipes';
import { newGame } from './state';
import { BUILDINGS } from './camp';

export const TEST_TEAM = ['bruno', 'lia', 'tiago', 'ana', 'rui'];

export function teamGame() {
  const s = newGame();
  s.recruited = [...TEST_TEAM, 'nina'];
  s.teamIds = [...TEST_TEAM];
  s.maxZone = 10;
  // Base no máximo: os testes antigos testam as regras sem as travas da Base
  for (const b of BUILDINGS) s.camp[b.id] = b.max;
  s.blueprints = Array.from(new Set([...s.blueprints, ...RECIPES.filter((r) => r.tier === 1).map((r) => r.id)]));
  return s;
}
