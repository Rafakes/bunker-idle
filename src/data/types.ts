export type Element = 'fogo' | 'gelo' | 'toxico' | 'eletrico' | 'sombra';
export type HeroClass = 'guarda' | 'atirador' | 'incendiario' | 'medico' | 'engenheiro' | 'batedor';
export type Profession = 'mecanico' | 'costureiro' | 'farmaceutico' | 'eletricista' | 'ocultista' | 'saqueador';
export type MaterialFamily = 'metal' | 'tecido' | 'quimicos' | 'eletronica' | 'essencia';
export type Rarity = 'comum' | 'incomum' | 'raro' | 'epico' | 'lendario';
export type ItemSlot = 'arma' | 'armadura' | 'acessorio' | 'ferramenta';
export type Tier = 1 | 2 | 3 | 4;

export interface HeroDef {
  id: string;
  name: string;
  heroClass: HeroClass;
  profession: Profession;
  element: Element;
  rarity: Rarity;
  baseHp: number;
  baseAtk: number;
  skill: string;
  /** Herói bloqueado: recruta-se a partir desta zona, pagando ouro. */
  recruit?: { zone: number; gold: number };
}

export interface ZombieDef {
  id: string;
  name: string;
  element: Element;
  magic: string;
  hp: number;
  atk: number;
}

export interface MaterialDef {
  id: string;
  name: string;
  family: MaterialFamily;
  tier: Tier;
}

export interface Item {
  uid: string;
  slot: ItemSlot;
  rarity: Rarity;
  level: number;
  element?: Element;
  /** atributos base (sem aprimoramento) */
  stats: ItemStats;
  /** receita que o criou (itens antigos não têm) */
  recipeId?: string;
  name?: string;
  /** aprimoramento +0 a +10 (cada + soma 10% dos atributos base) */
  plus?: number;
}

export type StatKey = 'atk' | 'def' | 'hp' | 'speed' | 'heal' | 'dropBonus';
export type ItemStats = Partial<Record<StatKey, number>>;

export type ChestTier = 'madeira' | 'ferro' | 'ouro';
