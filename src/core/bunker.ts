import { BUNKER_RADIO, bunkerOpen, needText } from './camp';
import { FAMILIES, materialId } from '../data/materials';
import type { Item, ItemSlot, MaterialFamily, Tier } from '../data/types';
import { Battle } from './combat';
import { tierForZone, zoneGold } from './drops';
import { chapterOf } from '../data/campaign';
import { findLore } from './campaign';
import { createRng, type Rng } from './rng';
import { canEnterBunker, grantBlueprint, groupPower, teamWithLevels, todayKey, type GameState } from './state';
import { rollItem } from './synthesis';
import { recipeFor } from '../data/recipes';
import { BALANCE } from '../data/balance';

export type BunkerTypeId = 'militar' | 'hospital' | 'laboratorio' | 'central';

export interface BunkerType {
  id: BunkerTypeId;
  name: string;
  icon: string;
  unlockZone: number;
  /** Famílias de material que caem mais (70%). */
  families: MaterialFamily[];
  /** Tipo de item que o baú pode trazer. */
  slot: ItemSlot;
  focus: string;
}

export const BUNKER_TYPES: BunkerType[] = [
  { id: 'militar', name: 'Bunker Militar', icon: '🪖', unlockZone: 1, families: ['metal', 'eletronica'], slot: 'arma', focus: 'Armas · Metal' },
  { id: 'hospital', name: 'Hospital', icon: '🏥', unlockZone: 5, families: ['quimicos', 'tecido'], slot: 'armadura', focus: 'Armaduras · Químicos' },
  { id: 'laboratorio', name: 'Laboratório', icon: '🧪', unlockZone: 10, families: ['essencia', 'quimicos'], slot: 'acessorio', focus: 'Acessórios · Essência' },
  { id: 'central', name: 'Central Elétrica', icon: '⚡', unlockZone: 15, families: ['eletronica', 'metal'], slot: 'ferramenta', focus: 'Ferramentas · Eletrônica' },
];

export const bunkerType = (id: BunkerTypeId) => BUNKER_TYPES.find((b) => b.id === id)!;

/** Ondas usadas em cada sala: 5 salas cada vez mais duras + chefe. */
export const ROOM_WAVES = [2, 4, 6, 8, 9, 10];
export const TOTAL_ROOMS = ROOM_WAVES.length;
/**
 * O Bunker usa zumbis 2 zonas abaixo da atual: 6 salas seguidas sem reviver são bem mais duras que farmar,
 * e assim quem está travado numa zona ainda consegue o PP mínimo (ver bunkerPowerNeeded).
 */
export const BUNKER_ZONE_OFFSET = -2;
const MAX_SECONDS = 6 * 60;
/** Entre salas, quem está de pé recupera esta fração da vida. */
export const BUNKER_ROOM_HEAL = 0.3;

export const bunkerZone = (state: GameState) => Math.max(1, state.zone + BUNKER_ZONE_OFFSET);

/** PP que a equipe precisa para concluir o Bunker desta zona (arredondado a 50). */
export function bunkerPowerNeeded(zone: number) {
  const { base, growth } = BALANCE.bunkerPower;
  return Math.round((base * growth ** zone) / 50) * 50;
}

/** A equipe tem PP para entrar? */
export const hasBunkerPower = (state: GameState) => groupPower(state) >= bunkerPowerNeeded(bunkerZone(state));

export type { ChestTier } from '../data/types';
import type { ChestTier } from '../data/types';

export interface BunkerRewards {
  gold: number;
  materials: Record<string, number>;
  items: Item[];
  chest: ChestTier;
  /** planta nova que veio no baú (se houver) */
  blueprint?: string | null;
  /** capítulo cujo diário foi achado (limpou as 6 salas pela 1ª vez no capítulo) */
  lore?: number | null;
}

export interface BunkerResult {
  typeId: BunkerTypeId;
  seed: number;
  zone: number;
  roomsCleared: number;
  /** Segundos de luta (para a reprodução visual). */
  duration: number;
  rewards: BunkerRewards;
}

export function isUnlocked(state: GameState, type: BunkerType) {
  return bunkerOpen(state, type.id);
}

/** O que falta para abrir este Bunker ('' se aberto). */
export const bunkerLock = (state: GameState, type: BunkerType) => (isUnlocked(state, type) ? '' : needText(state, 'radio', BUNKER_RADIO[type.id] ?? 0));

/** Cria a luta do Bunker. Mesmo seed → mesma luta (usado no cálculo e na reprodução). */
export function createBunkerBattle(state: GameState, seed: number, zone: number, roomHeal = BUNKER_ROOM_HEAL) {
  return new Battle({
    team: teamWithLevels(state),
    zone,
    wave: ROOM_WAVES[0],
    script: ROOM_WAVES.slice(1),
    noRevive: true,
    roomHeal,
    rng: createRng(seed),
  });
}

export function chestFor(rooms: number): ChestTier {
  return rooms >= TOTAL_ROOMS ? 'ouro' : rooms >= 3 ? 'ferro' : 'madeira';
}

export function rollBunkerRewards(type: BunkerType, zone: number, rooms: number, rng: Rng): BunkerRewards {
  const full = rooms >= TOTAL_ROOMS;
  const tier = tierForZone(zone) as Tier; // mesmo tier da zona (o Bunker agora usa a zona atual)
  const materials: Record<string, number> = {};
  const count = rooms * 2 + (full ? 4 : 0);
  for (let i = 0; i < count; i++) {
    const fam = rng() < 0.7 ? type.families[Math.floor(rng() * type.families.length)] : FAMILIES[Math.floor(rng() * FAMILIES.length)];
    const id = materialId(fam, tier);
    materials[id] = (materials[id] ?? 0) + 1;
  }

  // Itens: o baú usa a mesma síntese, com reforço de raridade (não mexe no pity do jogador).
  const items: Item[] = [];
  const itemCount = full ? 2 : rooms >= 3 ? 1 : 0;
  const boosters = Array(full ? 2 : 1).fill(materialId('essencia', tier));
  for (let i = 0; i < itemCount; i++) items.push(rollItem(recipeFor(type.slot, tier), boosters, 0, rng).item);

  return { gold: zoneGold(zone, 10, 60 * zone) * Math.max(1, rooms), materials, items, chest: chestFor(rooms) };
}

/** Calcula o Bunker inteiro de uma vez (o servidor fará exatamente isto). */
export function simulateBunker(state: GameState, typeId: BunkerTypeId, seed: number): BunkerResult {
  const zone = bunkerZone(state);
  const battle = createBunkerBattle(state, seed, zone);
  while (!battle.finished && battle.elapsed < MAX_SECONDS) battle.tick(1);
  battle.drainEvents();
  const roomsCleared = battle.outcome === 'cleared' ? TOTAL_ROOMS : battle.room - 1;
  const rewards = rollBunkerRewards(bunkerType(typeId), zone, roomsCleared, createRng(seed ^ 0x5bd1e995));
  return { typeId, seed, zone, roomsCleared, duration: battle.elapsed, rewards };
}

/** Gasta a entrada (grátis do dia primeiro, senão uma Chave), calcula e entrega os prêmios. */
export function enterBunker(state: GameState, typeId: BunkerTypeId, rng: Rng, now = Date.now()): BunkerResult {
  if (!state.teamIds.length) throw new Error('Escolha um herói primeiro');
  const type = bunkerType(typeId);
  if (!isUnlocked(state, type)) throw new Error(bunkerLock(state, type));
  if (!canEnterBunker(state, now)) throw new Error('Sem entradas no Bunker hoje');
  const need = bunkerPowerNeeded(bunkerZone(state));
  const have = groupPower(state);
  if (have < need) throw new Error(`Precisa de ${need.toLocaleString('pt-BR')} PP (equipe tem ${have.toLocaleString('pt-BR')})`);

  const today = todayKey(new Date(now));
  if (state.lastBunkerDay === today) state.bunkerKeys -= 1;
  else state.lastBunkerDay = today;

  const result = simulateBunker(state, typeId, Math.floor(rng() * 2 ** 31));
  const r = result.rewards;
  state.gold += r.gold;
  for (const [id, n] of Object.entries(r.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
  state.items.push(...r.items);

  // Planta: garantida no baú de ouro, às vezes no de ferro
  const bpRng = createRng(result.seed ^ 0x27d4eb2d);
  const bpChance = r.chest === 'ouro' ? BALANCE.blueprint.bunkerOuro : r.chest === 'ferro' ? BALANCE.blueprint.bunkerFerro : 0;
  r.blueprint = bpRng() < bpChance ? grantBlueprint(state, tierForZone(result.zone) as Tier, bpRng) : null;
  r.lore = result.roomsCleared >= TOTAL_ROOMS ? findLore(state, chapterOf(state.maxZone).n) : null;
  return result;
}
