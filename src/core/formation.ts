/**
 * Formação da equipe: os zumbis batem no PRIMEIRO herói vivo da fila
 * (exceto Sombrios, que atacam o último). Por isso a ordem importa:
 * Guarda na frente, Médico atrás.
 */
import { HEROES } from '../data/heroes';

export const FRONT_ORDER: Record<string, number> = { guarda: 0, batedor: 1, incendiario: 2, engenheiro: 3, atirador: 4, medico: 5 };

const heroClass = (id: string) => HEROES.find((h) => h.id === id)?.heroClass ?? 'atirador';
export const frontRank = (id: string) => FRONT_ORDER[heroClass(id)] ?? 3;

/** Põe o herói no lugar da sua classe (sem mexer nos outros). */
export function insertByClass(team: string[], id: string): string[] {
  const r = frontRank(id);
  const i = team.findIndex((x) => frontRank(x) > r);
  return i < 0 ? [...team, id] : [...team.slice(0, i), id, ...team.slice(i)];
}

/** Ordem recomendada: Guarda → Batedor → Incendiário → Engenheiro → Atirador → Médico. */
export const sortFormation = (team: string[]) => [...team].sort((a, b) => frontRank(a) - frontRank(b));

export const isRecommended = (team: string[]) => sortFormation(team).every((id, i) => frontRank(id) === frontRank(team[i]));

/** Move um herói uma casa para a frente (-1) ou para trás (+1). */
export function moveInTeam(team: string[], id: string, dir: -1 | 1): string[] | null {
  const i = team.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= team.length) return null;
  const t = [...team];
  [t[i], t[j]] = [t[j], t[i]];
  return t;
}
