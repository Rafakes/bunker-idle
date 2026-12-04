/**
 * Todas as ações do jogador num só lugar. Corre igual no navegador e no servidor.
 * O servidor é quem decide: valida, aplica e guarda os números aleatórios usados (rolls),
 * para o navegador conseguir reproduzir exatamente o mesmo resultado.
 */
import { clampCaps } from './camp';
import { moveInTeam, sortFormation } from './formation';
import { claimGoal, GoalError, type GoalReward } from './goals';
import type { ItemSlot } from '../data/types';
import { enterBunker, type BunkerResult, type BunkerTypeId } from './bunker';
import { autoEquip, dismantle, equip, extraItems, findItem, SLOTS, unequip } from './items';
import type { Rng } from './rng';
import { challengeBoss, heroDef, toggleTeamMember, trainHero, atLevelCap, type GameState } from './state';
import { CraftError, MAX_CATALYSTS, craft, refine, SELL_KEEP, sellExtras } from './synthesis';
import { AlbumError, claimAlbum, type AlbumReward } from './album';
import { enhance, EnhanceError } from './enhance';
import { ChestError, openChest, openRecipeChest, type ChestRewards, type RecipeChestResult } from './chests';
import { claimMission, MissionError, track } from './progress';
import { openStarterChest, isRecruited, openHeroChest, promote, RosterError, type HeroChestResult } from './roster';
import { build, CampError } from './camp';
import { evacuate, PrestigeError } from './prestige';
import type { ChestTier } from '../data/types';
import type { Item } from '../data/types';
import { fuse, FusionError, type FusionResult } from './fusion';

export type Action =
  | { type: 'synth'; recipeId: string; catalysts: string[] }
  | { type: 'enhance'; uid: string }
  | { type: 'openChest'; tier: ChestTier }
  | { type: 'claimMission'; id: string }
  | { type: 'promote'; heroId: string }
  | { type: 'openStarterChest' }
  | { type: 'openHeroChest' }
  | { type: 'openRecipeChest' }
  | { type: 'build'; id: string }
  | { type: 'evacuate' }
  | { type: 'refine'; id: string }
  | { type: 'dismantle'; uid: string }
  | { type: 'dismantleExtras' }
  | { type: 'sellExtras' }
  | { type: 'claimAlbum'; id: string }
  | { type: 'fuse'; uids: string[] }
  | { type: 'train'; heroId: string }
  | { type: 'equip'; heroId: string; uid: string }
  | { type: 'unequip'; heroId: string; slot: ItemSlot }
  | { type: 'autoEquip' }
  | { type: 'toggleTeam'; heroId: string }
  | { type: 'moveHero'; heroId: string; dir: 'front' | 'back' }
  | { type: 'autoFormation' }
  | { type: 'challengeBoss' }
  | { type: 'claimGoal' }
  | { type: 'bunker'; typeId: BunkerTypeId };

export type ActionResult =
  | { type: 'synth'; item: Item }
  | { type: 'enhance'; success: boolean; plus: number }
  | { type: 'openChest'; rewards: ChestRewards }
  | { type: 'claim'; chest: ChestTier; gold: number; hero?: boolean }
  | { type: 'evacuate'; medals: number }
  | { type: 'goal'; reward: GoalReward }
  | { type: 'heroChest'; result: HeroChestResult }
  | { type: 'recipeChest'; result: RecipeChestResult }
  | { type: 'dismantle'; gold: number; materials: Record<string, number>; count?: number }
  | { type: 'sell'; gold: number; count: number }
  | { type: 'album'; id: string; gold: number; reward: AlbumReward }
  | { type: 'fuse'; result: FusionResult }
  | { type: 'bunker'; result: BunkerResult }
  | { type: 'ok' };

/** Ações que usam sorte: o navegador espera pelo servidor para saber o resultado. */
export const RNG_ACTIONS = new Set<Action['type']>(['synth', 'enhance', 'dismantle', 'dismantleExtras', 'fuse', 'bunker', 'openChest', 'openHeroChest', 'openRecipeChest', 'openStarterChest']);

/** Ações que mudam o combate (equipe, nível, itens equipados, onda). */
export const BATTLE_ACTIONS = new Set<Action['type']>(['train', 'equip', 'unequip', 'autoEquip', 'toggleTeam', 'moveHero', 'autoFormation', 'challengeBoss', 'promote', 'build', 'evacuate', 'openStarterChest', 'openHeroChest']);

export class ActionError extends Error {}

function fail(msg: string): never {
  throw new ActionError(msg);
}

/** Valida a forma da ação (dados vindos da rede). */
export function parseAction(raw: unknown): Action {
  if (!raw || typeof raw !== 'object') fail('Ação inválida');
  const a = raw as Record<string, unknown>;
  const str = (k: string) => (typeof a[k] === 'string' && (a[k] as string).length < 64 ? (a[k] as string) : fail(`Campo ${k} inválido`));
  const strArr = (k: string, max: number) =>
    Array.isArray(a[k]) && (a[k] as unknown[]).length <= max && (a[k] as unknown[]).every((x) => typeof x === 'string' && x.length < 64)
      ? (a[k] as string[])
      : fail(`Campo ${k} inválido`);
  const slot = () => (SLOTS.includes(a.slot as ItemSlot) ? (a.slot as ItemSlot) : fail('Slot inválido'));
  switch (a.type) {
    case 'synth':
      return { type: 'synth', recipeId: str('recipeId'), catalysts: strArr('catalysts', MAX_CATALYSTS) };
    case 'enhance':
      return { type: 'enhance', uid: str('uid') };
    case 'openChest': {
      const t = str('tier');
      if (!['madeira', 'ferro', 'ouro'].includes(t)) fail('Baú inválido');
      return { type: 'openChest', tier: t as ChestTier };
    }
    case 'claimMission':
      return { type: 'claimMission', id: str('id') };
    case 'refine':
      return { type: 'refine', id: str('id') };
    case 'dismantle':
      return { type: 'dismantle', uid: str('uid') };
    case 'dismantleExtras':
      return { type: 'dismantleExtras' };
    case 'sellExtras':
      return { type: 'sellExtras' };
    case 'claimAlbum':
      return { type: 'claimAlbum', id: str('id') };
    case 'fuse':
      return { type: 'fuse', uids: strArr('uids', 3) };
    case 'train':
      return { type: 'train', heroId: str('heroId') };
    case 'promote':
      return { type: 'promote', heroId: str('heroId') };
    case 'openStarterChest':
      return { type: 'openStarterChest' };
    case 'claimGoal':
      return { type: 'claimGoal' };
    case 'openHeroChest':
      return { type: 'openHeroChest' };
    case 'openRecipeChest':
      return { type: 'openRecipeChest' };
    case 'build':
      return { type: 'build', id: str('id') };
    case 'evacuate':
      return { type: 'evacuate' };
    case 'equip':
      return { type: 'equip', heroId: str('heroId'), uid: str('uid') };
    case 'unequip':
      return { type: 'unequip', heroId: str('heroId'), slot: slot() };
    case 'autoEquip':
      return { type: 'autoEquip' };
    case 'toggleTeam':
      return { type: 'toggleTeam', heroId: str('heroId') };
    case 'moveHero': {
      const dir = str('dir');
      if (dir !== 'front' && dir !== 'back') fail('Direção inválida');
      return { type: 'moveHero', heroId: str('heroId'), dir };
    }
    case 'autoFormation':
      return { type: 'autoFormation' };
    case 'challengeBoss':
      return { type: 'challengeBoss' };
    case 'bunker': {
      const id = str('typeId');
      if (!['militar', 'hospital', 'laboratorio', 'central'].includes(id)) fail('Bunker inválido');
      return { type: 'bunker', typeId: id as BunkerTypeId };
    }
    default:
      fail('Ação desconhecida');
  }
}

/** Aplica uma ação ao estado. Lança ActionError se não for permitida. */
export function applyAction(state: GameState, action: Action, rng: Rng, now: number): ActionResult {
  const r = applyActionRaw(state, action, rng, now);
  clampCaps(state);
  return r;
}

function applyActionRaw(state: GameState, action: Action, rng: Rng, now: number): ActionResult {
  const hero = (id: string) => heroDef(id) ?? fail('Herói desconhecido');

  switch (action.type) {
    case 'synth':
      try {
        const item = craft(state, action.recipeId, action.catalysts, rng);
        track(state, 'craft');
        return { type: 'synth', item };
      } catch (e) {
        if (e instanceof CraftError) fail(e.message);
        throw e;
      }
    case 'enhance':
      try {
        const r = enhance(state, action.uid, rng);
        track(state, 'enhance');
        return { type: 'enhance', ...r };
      } catch (e) {
        if (e instanceof EnhanceError) fail(e.message);
        throw e;
      }
    case 'openChest':
      try {
        return { type: 'openChest', rewards: openChest(state, action.tier, rng) };
      } catch (e) {
        if (e instanceof ChestError) fail(e.message);
        throw e;
      }
    case 'claimMission':
      try {
        return { type: 'claim', ...claimMission(state, action.id) };
      } catch (e) {
        if (e instanceof MissionError) fail(e.message);
        throw e;
      }
    case 'refine': {
      const r = refine(state.materials, action.id, state.gold) ?? fail('Não dá para refinar');
      state.gold -= r.cost;
      return { type: 'ok' };
    }
    case 'dismantle': {
      const r = dismantle(state, action.uid, rng) ?? fail('Não dá para desmontar');
      state.gold += r.gold;
      for (const [id, n] of Object.entries(r.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
      return { type: 'dismantle', ...r };
    }
    case 'fuse':
      try {
        const result = fuse(state, action.uids, rng);
        track(state, 'craft');
        return { type: 'fuse', result };
      } catch (e) {
        if (e instanceof FusionError) fail(e.message);
        throw e;
      }
    case 'claimAlbum':
      try {
        return { type: 'album', ...claimAlbum(state, action.id) };
      } catch (e) {
        if (e instanceof AlbumError) fail(e.message);
        throw e;
      }
    case 'sellExtras': {
      const r = sellExtras(state) ?? fail(`Nada acima de ${SELL_KEEP} para vender`);
      return { type: 'sell', gold: r.gold, count: r.count };
    }
    case 'dismantleExtras': {
      const extras = extraItems(state);
      if (!extras.length) fail('Nenhuma sobra para desmontar');
      const total = { gold: 0, materials: {} as Record<string, number> };
      for (const it of extras) {
        const r = dismantle(state, it.uid, rng)!;
        total.gold += r.gold;
        for (const [id, n] of Object.entries(r.materials)) total.materials[id] = (total.materials[id] ?? 0) + n;
      }
      state.gold += total.gold;
      for (const [id, n] of Object.entries(total.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
      return { type: 'dismantle', ...total, count: extras.length };
    }
    case 'train':
      hero(action.heroId);
      if (!isRecruited(state, action.heroId)) fail('Herói não recrutado');
      if (atLevelCap(state, action.heroId)) fail('Nível máximo — promova o herói ★');
      if (!trainHero(state, action.heroId)) fail('Ouro insuficiente');
      return { type: 'ok' };
    case 'evacuate':
      try {
        return { type: 'evacuate', medals: evacuate(state) };
      } catch (e) {
        if (e instanceof PrestigeError) fail(e.message);
        throw e;
      }
    case 'openHeroChest':
      try {
        return { type: 'heroChest', result: openHeroChest(state, rng) };
      } catch (e) {
        if (e instanceof RosterError) fail(e.message);
        throw e;
      }
    case 'claimGoal':
      try {
        return { type: 'goal', reward: claimGoal(state) };
      } catch (e) {
        if (e instanceof GoalError) fail(e.message);
        throw e;
      }
    case 'openStarterChest':
      try {
        return { type: 'heroChest', result: openStarterChest(state, rng) };
      } catch (e) {
        if (e instanceof RosterError) fail(e.message);
        throw e;
      }
    case 'openRecipeChest':
      try {
        return { type: 'recipeChest', result: openRecipeChest(state, rng) };
      } catch (e) {
        if (e instanceof ChestError) fail(e.message);
        throw e;
      }
    case 'promote':
    case 'build':
      try {
        if (action.type === 'promote') promote(state, action.heroId);
        else build(state, action.id);
        return { type: 'ok' };
      } catch (e) {
        if (e instanceof RosterError || e instanceof CampError) fail(e.message);
        throw e;
      }
    case 'equip':
      hero(action.heroId);
      if (!findItem(state, action.uid)) fail('Item não existe');
      equip(state, action.heroId, action.uid);
      return { type: 'ok' };
    case 'unequip':
      hero(action.heroId);
      unequip(state, action.heroId, action.slot);
      return { type: 'ok' };
    case 'autoEquip':
      autoEquip(state, state.teamIds);
      return { type: 'ok' };
    case 'toggleTeam':
      hero(action.heroId);
      if (!toggleTeamMember(state, action.heroId)) fail('Equipe cheia ou vazia');
      return { type: 'ok' };
    case 'moveHero': {
      const t = moveInTeam(state.teamIds, action.heroId, action.dir === 'front' ? -1 : 1) ?? fail('Não dá para mover');
      state.teamIds = t;
      return { type: 'ok' };
    }
    case 'autoFormation':
      state.teamIds = sortFormation(state.teamIds);
      return { type: 'ok' };
    case 'challengeBoss':
      if (!state.farmMode) fail('Não há chefe para desafiar');
      challengeBoss(state);
      return { type: 'ok' };
    case 'bunker':
      try {
        const result = enterBunker(state, action.typeId, rng, now);
        track(state, 'bunker');
        return { type: 'bunker', result };
      } catch (e) {
        fail((e as Error).message);
      }
  }
}

/** RNG que grava os números que sai (servidor). */
export function recordingRng(source: () => number) {
  const rolls: number[] = [];
  const rng: Rng = () => {
    const v = source();
    rolls.push(v);
    return v;
  };
  return { rng, rolls };
}

/** RNG que devolve números gravados (navegador a reproduzir uma ação do servidor). */
export function replayRng(rolls: number[]): Rng {
  let i = 0;
  return () => {
    if (i >= rolls.length) throw new ActionError('Reprodução sem números suficientes');
    return rolls[i++];
  };
}
