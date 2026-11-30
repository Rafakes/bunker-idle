import type { HeroDef, Profession, MaterialFamily } from './types';

/** Heróis iniciais do protótipo. Valores a balancear. */
export const HEROES: HeroDef[] = [
  { id: 'bruno', name: 'Bruno', heroClass: 'guarda', profession: 'mecanico', element: 'gelo', rarity: 'comum', baseHp: 260, baseAtk: 8, skill: 'Barricada' },
  { id: 'lia', name: 'Lia', heroClass: 'atirador', profession: 'eletricista', element: 'eletrico', rarity: 'comum', baseHp: 120, baseAtk: 22, skill: 'Tiro na Cabeça' },
  { id: 'tiago', name: 'Tiago', heroClass: 'incendiario', profession: 'farmaceutico', element: 'fogo', rarity: 'comum', baseHp: 140, baseAtk: 16, skill: 'Coquetel' },
  { id: 'ana', name: 'Dra. Ana', heroClass: 'medico', profession: 'ocultista', element: 'sombra', rarity: 'comum', baseHp: 150, baseAtk: 7, skill: 'Kit de Trauma' },
  { id: 'rui', name: 'Rui', heroClass: 'batedor', profession: 'saqueador', element: 'toxico', rarity: 'comum', baseHp: 130, baseAtk: 14, skill: 'Emboscada' },
  { id: 'nina', name: 'Nina', heroClass: 'engenheiro', profession: 'costureiro', element: 'eletrico', rarity: 'raro', baseHp: 160, baseAtk: 12, skill: 'Torreta' },
];

/** Família de material que cada profissão favorece. */
export const PROFESSION_FAMILY: Record<Profession, MaterialFamily | 'ouro'> = {
  mecanico: 'metal',
  costureiro: 'tecido',
  farmaceutico: 'quimicos',
  eletricista: 'eletronica',
  ocultista: 'essencia',
  saqueador: 'ouro',
};
