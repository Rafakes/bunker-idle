/**
 * Todas as ações do jogador num só lugar. Corre igual no navegador e no servidor.
 * O servidor é quem decide: valida, aplica e guarda os números aleatórios usados (rolls),
 * para o navegador conseguir reproduzir exatamente o mesmo resultado.
 */
import { BALANCE } from '../data/balance';
import type { ItemSlot } from '../data/types';
import { enterBunker, type BunkerResult, type BunkerTypeId } from './bunker';
import { autoEquip, dismantle, equip, findItem, SLOTS, unequip } from './items';
import type { Rng } from './rng';
import { challengeBoss, heroDef, toggleTeamMember, trainHero, type GameState } from './state';
import { MAX_OPTIONAL, refine, synthesize } from './synthesis';
import type { Item } from '../data/types';

export type Action =
  | { type: 'synth'; slot: ItemSlot; required: string[]; optional: string[] }
  | { type: 'refine'; id: string }
  | { type: 'dismantle'; uid: string }
  | { type: 'train'; heroId: string }
  | { type: 'equip'; heroId: string; uid: string }
  | { type: 'unequip'; heroId: string; slot: ItemSlot }
  | { type: 'autoEquip' }
  | { type: 'toggleTeam'; heroId: string }
  | { type: 'challengeBoss' }
  | { type: 'bunker'; typeId: BunkerTypeId };

export type ActionResult =
  | { type: 'synth'; item: Item }
  | { type: 'dismantle'; gold: number; materials: Record<string, number> }
  | { type: 'bunker'; result: BunkerResult }
  | { type: 'ok' };

/** Ações que usam sorte: o navegador espera pelo servidor para saber o resultado. */
export const RNG_ACTIONS = new Set<Action['type']>(['synth', 'dismantle', 'bunker']);

/** Ações que mudam o combate (equipe, nível, itens equipados, onda). */
export const BATTLE_ACTIONS = new Set<Action['type']>(['train', 'equip', 'unequip', 'autoEquip', 'toggleTeam', 'challengeBoss']);

export class ActionError extends Error {}

function fail(msg: string): never {
  throw new ActionError(msg);
}

function countSelected(ids: string[]) {
  const c: Record<string, number> = {};
  for (const id of ids) c[id] = (c[id] ?? 0) + 1;
  return c;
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
      return { type: 'synth', slot: slot(), required: strArr('required', BALANCE.synth.materialsRequired), optional: strArr('optional', MAX_OPTIONAL) };
    case 'refine':
      return { type: 'refine', id: str('id') };
    case 'dismantle':
      return { type: 'dismantle', uid: str('uid') };
    case 'train':
      return { type: 'train', heroId: str('heroId') };
    case 'equip':
      return { type: 'equip', heroId: str('heroId'), uid: str('uid') };
    case 'unequip':
      return { type: 'unequip', heroId: str('heroId'), slot: slot() };
    case 'autoEquip':
      return { type: 'autoEquip' };
    case 'toggleTeam':
      return { type: 'toggleTeam', heroId: str('heroId') };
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
  const hero = (id: string) => heroDef(id) ?? fail('Herói desconhecido');

  switch (action.type) {
    case 'synth': {
      const all = [...action.required, ...action.optional];
      for (const [id, n] of Object.entries(countSelected(all))) {
        if ((state.materials[id] ?? 0) < n) fail('Materiais insuficientes');
      }
      const res = synthesize(action.slot, action.required, action.optional, state.pity, rng);
      all.forEach((id) => (state.materials[id] -= 1));
      state.items.push(res.item);
      state.pity = res.pityCounter;
      return { type: 'synth', item: res.item };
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
    case 'train':
      hero(action.heroId);
      if (!trainHero(state, action.heroId)) fail('Ouro insuficiente');
      return { type: 'ok' };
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
    case 'challengeBoss':
      if (!state.farmMode) fail('Não há chefe para desafiar');
      challengeBoss(state);
      return { type: 'ok' };
    case 'bunker':
      try {
        return { type: 'bunker', result: enterBunker(state, action.typeId, rng, now) };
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
