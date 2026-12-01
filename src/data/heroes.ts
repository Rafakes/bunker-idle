import type { HeroDef, Profession, MaterialFamily } from './types';

/** Heróis iniciais do protótipo. Valores a balancear. */
export const HEROES: HeroDef[] = [
  { id: 'bruno', name: 'Bruno', heroClass: 'guarda', profession: 'mecanico', element: 'gelo', rarity: 'comum', baseHp: 260, baseAtk: 14, skill: 'Barricada' },
  { id: 'lia', name: 'Lia', heroClass: 'atirador', profession: 'eletricista', element: 'eletrico', rarity: 'comum', baseHp: 120, baseAtk: 22, skill: 'Tiro na Cabeça' },
  { id: 'tiago', name: 'Tiago', heroClass: 'incendiario', profession: 'farmaceutico', element: 'fogo', rarity: 'comum', baseHp: 140, baseAtk: 16, skill: 'Coquetel' },
  { id: 'ana', name: 'Dra. Ana', heroClass: 'medico', profession: 'ocultista', element: 'sombra', rarity: 'comum', baseHp: 150, baseAtk: 7, skill: 'Kit de Trauma' },
  { id: 'rui', name: 'Rui', heroClass: 'batedor', profession: 'saqueador', element: 'toxico', rarity: 'comum', baseHp: 130, baseAtk: 14, skill: 'Emboscada' },
  // Incomuns
  { id: 'ze', name: 'Zé', heroClass: 'guarda', profession: 'saqueador', element: 'toxico', rarity: 'incomum', baseHp: 290, baseAtk: 13, skill: 'Pá na Cara' },
  { id: 'duda', name: 'Duda', heroClass: 'atirador', profession: 'costureiro', element: 'fogo', rarity: 'incomum', baseHp: 130, baseAtk: 24, skill: 'Rajada' },
  { id: 'nina', name: 'Nina', heroClass: 'engenheiro', profession: 'costureiro', element: 'eletrico', rarity: 'raro', baseHp: 160, baseAtk: 12, skill: 'Torreta' },
  // Só aparecem em baús de herói
  { id: 'dita', name: 'Vó Dita', heroClass: 'medico', profession: 'farmaceutico', element: 'gelo', rarity: 'raro', baseHp: 175, baseAtk: 9, skill: 'Chá Milagroso' },
  { id: 'caio', name: 'Caio', heroClass: 'guarda', profession: 'eletricista', element: 'fogo', rarity: 'raro', baseHp: 300, baseAtk: 10, skill: 'Muralha' },
  { id: 'mel', name: 'Mel', heroClass: 'atirador', profession: 'ocultista', element: 'sombra', rarity: 'epico', baseHp: 140, baseAtk: 28, skill: 'Flecha Sombria' },
  { id: 'beto', name: 'Seu Beto', heroClass: 'engenheiro', profession: 'mecanico', element: 'toxico', rarity: 'epico', baseHp: 200, baseAtk: 16, skill: 'Torreta Pesada' },
  // Lendários — muito raros
  { id: 'fenix', name: 'Fênix', heroClass: 'incendiario', profession: 'ocultista', element: 'fogo', rarity: 'lendario', baseHp: 220, baseAtk: 30, skill: 'Chuva de Fogo' },
  { id: 'vaz', name: 'Coronel Vaz', heroClass: 'guarda', profession: 'mecanico', element: 'eletrico', rarity: 'lendario', baseHp: 420, baseAtk: 18, skill: 'Fortaleza' },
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

/** Baú inicial: herói aleatório Comum ou Incomum que consiga lutar sozinho (sem médicos). */
export const STARTER_POOL = HEROES.filter((h) => (h.rarity === 'comum' || h.rarity === 'incomum') && h.heroClass !== 'medico').map((h) => h.id);
