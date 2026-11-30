import type { ZombieDef, Element } from './types';

export const ZOMBIES: ZombieDef[] = [
  { id: 'carbonizado', name: 'Carbonizado', element: 'fogo', magic: 'Explode ao morrer', hp: 60, atk: 6 },
  { id: 'gelido', name: 'Gélido', element: 'gelo', magic: 'Diminui o ataque dos heróis', hp: 70, atk: 5 },
  { id: 'putrido', name: 'Pútrido', element: 'toxico', magic: 'Veneno contínuo', hp: 55, atk: 7 },
  { id: 'faisca', name: 'Faísca', element: 'eletrico', magic: 'Atordoa um herói', hp: 50, atk: 8 },
  { id: 'sombrio', name: 'Sombrio', element: 'sombra', magic: 'Fica invisível', hp: 45, atk: 9 },
];

/** Vantagem elemental: atacante → elemento contra o qual causa +50%. */
export const STRONG_AGAINST: Record<Element, Element> = {
  gelo: 'fogo',
  fogo: 'gelo',
  eletrico: 'toxico',
  toxico: 'eletrico',
  sombra: 'sombra',
};
