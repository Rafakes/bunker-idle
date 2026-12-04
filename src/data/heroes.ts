import type { HeroDef, MaterialFamily, Profession } from './types';

/**
 * Heróis por tier: C (comum) · B (incomum) · A (raro) · S (épico) · SS (lendário).
 * Cada um tem perfil de stats e habilidade próprios; tiers altos têm passivas (B/A: 1, S/SS: 2).
 */
export const HEROES: HeroDef[] = [
  // ── Tier C ──
  { id: 'bruno', name: 'Bruno', heroClass: 'guarda', profession: 'mecanico', element: 'gelo', rarity: 'comum',
    baseHp: 260, baseAtk: 14, atkSpeed: 1.2, crit: 0.05, critMult: 1.5, dodge: 0, baseDef: 10,
    skill: { name: 'Barricada', kind: 'taunt', cd: 8, dur: 4, reduce: 0.3, text: 'Por 4 s os zumbis só batem nele e a equipe toma 30% menos dano.' },
    passives: [] },
  { id: 'lia', name: 'Lia', heroClass: 'atirador', profession: 'eletricista', element: 'eletrico', rarity: 'comum',
    baseHp: 120, baseAtk: 22, atkSpeed: 1.3, crit: 0.1, critMult: 2, dodge: 0.05, baseDef: 0,
    skill: { name: 'Tiro na Cabeça', kind: 'snipe', cd: 5, mult: 3, text: 'Tiro de 3× o ataque no zumbi da frente.' },
    passives: [] },
  { id: 'tiago', name: 'Tiago', heroClass: 'incendiario', profession: 'farmaceutico', element: 'fogo', rarity: 'comum',
    baseHp: 140, baseAtk: 16, atkSpeed: 1.1, crit: 0.05, critMult: 1.5, dodge: 0, baseDef: 0,
    skill: { name: 'Coquetel', kind: 'volley', cd: 6, mult: 1.6, burn: 0.3, dur: 3, text: 'Acerta TODOS os zumbis (1,6×) e deixa queimando por 3 s.' },
    passives: [] },
  { id: 'ana', name: 'Dra. Ana', heroClass: 'medico', profession: 'ocultista', element: 'sombra', rarity: 'comum',
    baseHp: 150, baseAtk: 8, atkSpeed: 1.2, crit: 0, critMult: 1.5, dodge: 0, baseDef: 5,
    skill: { name: 'Kit de Trauma', kind: 'heal', cd: 5, mult: 3, pct: 0.12, text: 'Cura o herói mais ferido (3× ataque + 12% da vida) e tira veneno.' },
    passives: [] },
  { id: 'rui', name: 'Rui', heroClass: 'batedor', profession: 'saqueador', element: 'toxico', rarity: 'comum',
    baseHp: 130, baseAtk: 13, atkSpeed: 0.7, crit: 0.1, critMult: 1.5, dodge: 0.15, baseDef: 0,
    skill: { name: 'Emboscada', kind: 'mark', cd: 7, mult: 2, dur: 5, text: 'Golpe de 2× e marca o alvo: +25% de dano nele por 5 s.' },
    passives: [] },

  // ── Tier B ──
  { id: 'ze', name: 'Zé', heroClass: 'guarda', profession: 'saqueador', element: 'toxico', rarity: 'incomum',
    baseHp: 300, baseAtk: 14, atkSpeed: 1.2, crit: 0.05, critMult: 1.5, dodge: 0, baseDef: 15,
    skill: { name: 'Pá na Cara', kind: 'stunHit', cd: 7, mult: 1.8, stun: 2, text: 'Golpe de 1,8× que atordoa o zumbi da frente por 2 s.' },
    passives: [{ id: 'reflect', name: 'Couro Grosso', value: 0.2, text: 'Devolve 20% do dano que leva.' }] },
  { id: 'duda', name: 'Duda', heroClass: 'atirador', profession: 'costureiro', element: 'fogo', rarity: 'incomum',
    baseHp: 130, baseAtk: 24, atkSpeed: 1.0, crit: 0.12, critMult: 2, dodge: 0.05, baseDef: 0,
    skill: { name: 'Rajada', kind: 'barrage', cd: 6, hits: 4, mult: 0.9, text: '4 tiros rápidos de 0,9× no zumbi da frente.' },
    passives: [{ id: 'critBurn', name: 'Pólvora', value: 0.4, text: 'Críticos deixam o alvo queimando por 3 s.' }] },

  // ── Tier A ──
  { id: 'nina', name: 'Nina', heroClass: 'engenheiro', profession: 'costureiro', element: 'eletrico', rarity: 'raro',
    baseHp: 180, baseAtk: 14, atkSpeed: 1.0, crit: 0.08, critMult: 1.5, dodge: 0, baseDef: 10,
    skill: { name: 'Torreta', kind: 'turret', cd: 10, dur: 10, mult: 0.7, text: 'Monta uma torreta que atira 2×/s (0,7×) por 10 s.' },
    passives: [{ id: 'chain', name: 'Faísca em Cadeia', value: 0.4, text: 'Ataques pulam para outro zumbi com 40% do dano.' }] },
  { id: 'dita', name: 'Vó Dita', heroClass: 'medico', profession: 'farmaceutico', element: 'gelo', rarity: 'raro',
    baseHp: 200, baseAtk: 10, atkSpeed: 1.2, crit: 0, critMult: 1.5, dodge: 0, baseDef: 10,
    skill: { name: 'Chá Milagroso', kind: 'healAll', cd: 6, mult: 1.5, pct: 0.12, text: 'Cura TODA a equipe (1,5× ataque + 12% da vida), tira veneno.' },
    passives: [{ id: 'teamRegen', name: 'Sopa da Vó', value: 0.006, text: 'A equipe regenera 0,6% da vida por segundo.' }] },
  { id: 'caio', name: 'Caio', heroClass: 'guarda', profession: 'eletricista', element: 'fogo', rarity: 'raro',
    baseHp: 320, baseAtk: 12, atkSpeed: 1.2, crit: 0.05, critMult: 1.5, dodge: 0, baseDef: 15,
    skill: { name: 'Muralha', kind: 'taunt', cd: 10, dur: 5, reduce: 0.3, text: 'Por 5 s os zumbis só batem nele; a equipe toma 30% menos dano.' },
    passives: [{ id: 'burnAttackers', name: 'Pele em Brasa', value: 0.2, text: 'Quem bate nele fica queimando por 3 s.' }] },

  // ── Tier S ──
  { id: 'mel', name: 'Mel', heroClass: 'atirador', profession: 'ocultista', element: 'sombra', rarity: 'epico',
    baseHp: 150, baseAtk: 30, atkSpeed: 1.2, crit: 0.2, critMult: 2.5, dodge: 0.1, baseDef: 0,
    skill: { name: 'Flecha Sombria', kind: 'snipe', target: 'weakest', cd: 6, mult: 4, text: 'Flecha de 4× no zumbi mais fraco — nunca erra.' },
    passives: [
      { id: 'execute', name: 'Caçadora', value: 0.6, text: '+60% de dano em zumbis com menos de 30% de vida.' },
      { id: 'trueSight', name: 'Olhos da Noite', text: 'Nunca erra zumbis invisíveis.' },
    ] },
  { id: 'beto', name: 'Seu Beto', heroClass: 'engenheiro', profession: 'mecanico', element: 'toxico', rarity: 'epico',
    baseHp: 230, baseAtk: 18, atkSpeed: 1.0, crit: 0.08, critMult: 1.5, dodge: 0, baseDef: 15,
    skill: { name: 'Torreta Pesada', kind: 'turret', aoe: true, cd: 12, dur: 6, mult: 0.5, text: 'Torreta pesada por 6 s: cada tiro acerta TODOS os 3 zumbis (0,5×).' },
    passives: [
      { id: 'poisonHits', name: 'Veneno Industrial', value: 0.25, text: 'Ataques envenenam o alvo por 3 s.' },
      { id: 'teamReduce', name: 'Blindagem Caseira', value: 0.1, text: 'A equipe toma 10% menos dano.' },
    ] },

  // ── Tier SS ──
  { id: 'fenix', name: 'Fênix', heroClass: 'incendiario', profession: 'ocultista', element: 'fogo', rarity: 'lendario',
    baseHp: 250, baseAtk: 32, atkSpeed: 1.0, crit: 0.15, critMult: 2, dodge: 0.05, baseDef: 5,
    skill: { name: 'Chuva de Fogo', kind: 'volley', cd: 6, mult: 2.5, burn: 0.5, dur: 4, text: 'Fogo em TODOS os zumbis (2,5×) e queimadura forte por 4 s.' },
    passives: [
      { id: 'rebirth', name: 'Renascer', text: 'Uma vez por onda, ao cair, volta com 50% da vida.' },
      { id: 'burnHits', name: 'Chamas Eternas', value: 0.3, text: 'Todo ataque deixa o alvo queimando.' },
    ] },
  { id: 'vaz', name: 'Coronel Vaz', heroClass: 'guarda', profession: 'mecanico', element: 'eletrico', rarity: 'lendario',
    baseHp: 460, baseAtk: 19, atkSpeed: 1.1, crit: 0.1, critMult: 1.8, dodge: 0, baseDef: 35,
    skill: { name: 'Fortaleza', kind: 'taunt', cd: 10, dur: 6, reduce: 0.5, stun: 1.5, text: 'Por 6 s puxa os zumbis, a equipe toma 50% menos dano e todos os zumbis ficam atordoados 1,5 s.' },
    passives: [
      { id: 'teamAtk', name: 'Comando', value: 0.15, text: 'A equipe causa +15% de dano enquanto ele estiver de pé.' },
      { id: 'unshakable', name: 'Inabalável', text: 'Imune a atordoar e a lentidão.' },
    ] },
  // Secreta: a cientista do Projeto Aurora. Só vem do Álbum completo.
  { id: 'aurora', name: 'Dra. Aurora', heroClass: 'engenheiro', profession: 'ocultista', element: 'sombra', rarity: 'lendario', secret: true,
    baseHp: 240, baseAtk: 28, atkSpeed: 1, crit: 0.12, critMult: 2, dodge: 0.05, baseDef: 10,
    skill: { name: 'Drone Aurora', kind: 'turret', aoe: true, cd: 10, dur: 6, mult: 0.7, text: 'Drone por 6 s: cada tiro acerta TODOS os zumbis (0,7×).' },
    passives: [
      { id: 'chain', name: 'Soro Instável', value: 0.5, text: 'Ataques pulam para outro zumbi com 50% do dano.' },
      { id: 'teamReduce', name: 'Antídoto', value: 0.15, text: 'A equipe toma 15% menos dano.' },
    ] },
];

/** Heróis que contam no Álbum e saem de baús (sem o secreto). */
export const ALBUM_HEROES = HEROES.filter((h) => !h.secret);

/** Família de material que cada profissão encontra mais. */
export const PROFESSION_FAMILY: Record<Profession, MaterialFamily | 'ouro'> = {
  mecanico: 'metal', costureiro: 'tecido', farmaceutico: 'quimicos', eletricista: 'eletronica', ocultista: 'essencia', saqueador: 'ouro',
};

/** Baú inicial: herói aleatório C ou B que consiga lutar sozinho (sem médicos). */
export const STARTER_POOL = HEROES.filter((h) => (h.rarity === 'comum' || h.rarity === 'incomum') && h.heroClass !== 'medico').map((h) => h.id);
