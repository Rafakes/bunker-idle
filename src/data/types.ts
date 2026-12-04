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
  /** segundos entre ataques básicos */
  atkSpeed: number;
  /** chance de crítico (0–1) e multiplicador */
  crit: number;
  critMult: number;
  /** chance de esquivar golpe de zumbi (0–1) */
  dodge: number;
  /** defesa base (soma com a dos itens) */
  baseDef: number;
  skill: HeroSkill;
  passives: HeroPassive[];
  /** Herói secreto: só vem do Álbum completo (nunca de baús). */
  secret?: boolean;
}

export type SkillKind = 'taunt' | 'snipe' | 'volley' | 'heal' | 'healAll' | 'turret' | 'mark' | 'stunHit' | 'barrage';

/** Habilidade ativa, única de cada herói. */
export interface HeroSkill {
  name: string;
  text: string;
  kind: SkillKind;
  /** recarga em segundos */
  cd: number;
  mult?: number;
  dur?: number;
  /** taunt: redução de dano da equipe */
  reduce?: number;
  /** atordoar (s) */
  stun?: number;
  /** queimadura: fração do ataque por segundo (dura `dur`) */
  burn?: number;
  /** cura: fração da vida máxima do alvo */
  pct?: number;
  hits?: number;
  aoe?: boolean;
  target?: 'front' | 'weakest';
}

export type PassiveId =
  | 'reflect' | 'critBurn' | 'chain' | 'teamRegen' | 'burnAttackers' | 'execute'
  | 'trueSight' | 'teamReduce' | 'poisonHits' | 'rebirth' | 'burnHits' | 'teamAtk' | 'unshakable';

export interface HeroPassive {
  id: PassiveId;
  name: string;
  text: string;
  value?: number;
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
