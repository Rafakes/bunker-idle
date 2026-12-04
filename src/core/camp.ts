/**
 * Base: o coração da progressão.
 * O QG sobe só depois de vencer chefes de capítulo e decide até onde os outros prédios podem ir.
 * Os prédios LIBERAM coisas (tiers de fabricação, fusão, vagas, ★, Bunkers, estoque),
 * e o Armazém põe teto no ouro, materiais e itens: o que passa do teto se perde.
 */
import { BALANCE } from '../data/balance';
import { materialId } from '../data/materials';
import { CHAPTERS, chaptersDone } from '../data/campaign';
import type { MaterialFamily, Tier } from '../data/types';
import type { GameState } from './state';
import { tierForZone } from './drops';

export type BuildingId = 'qg' | 'oficina' | 'quartel' | 'armazem' | 'radio' | 'arsenal' | 'enfermaria';

export interface Building {
  id: BuildingId;
  name: string;
  icon: string;
  max: number;
  /** nível com que a conta começa */
  start: number;
  baseGold: number;
  growth: number;
  family: MaterialFamily;
  /** nível máximo permitido para cada nível do QG (índice 0 = QG Nv1); o QG usa os capítulos vencidos */
  maxByQg: number[];
  /** O que o prédio dá no nível `lv` (texto curto). */
  effect: (lv: number) => string;
}

export const QG_MAX = CHAPTERS.length + 1;
const UNLOCKERS: BuildingId[] = ['qg', 'oficina', 'quartel', 'armazem'];

export const goldCapAt = (lv: number) => Math.round(25_000 * 3 ** (Math.max(1, lv) - 1));
export const matCapAt = (lv: number) => 100 * 2 ** (Math.max(1, lv) - 1);
export const itemCapAt = (lv: number) => 15 + 5 * Math.max(1, lv);
export const offlineHoursAt = (lv: number) => 6 + Math.max(1, lv);
export const teamSlotsAt = (lv: number) => Math.min(BALANCE.team.full, BALANCE.team.start - 1 + Math.max(1, lv));
/** ★ máxima: Quartel 1–2 → ★1, depois +1 por nível (Quartel 10 → ★9). */
export const rankCapAt = (lv: number) => Math.max(1, Math.max(1, lv) - 1);
export const craftTierAt = (lv: number) => Math.min(4, Math.max(1, lv));
export const enhanceCapAt = (lv: number) => Math.min(10, 2 * Math.max(1, lv));
export const FUSE_OFICINA = 2;
/** Rádio necessário para cada tipo de Bunker. */
export const BUNKER_RADIO: Record<string, number> = { militar: 0, hospital: 1, laboratorio: 2, central: 3 };

const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

export const BUILDINGS: Building[] = [
  {
    id: 'qg', name: 'QG', icon: '🏛️', max: QG_MAX, start: 1, baseGold: 2_000, growth: 3.2, family: 'essencia', maxByQg: [],
    effect: (lv) => `Prédios até o nível do QG ${lv}`,
  },
  {
    id: 'oficina', name: 'Oficina', icon: '🔨', max: 5, start: 1, baseGold: 1_000, growth: 3.5, family: 'metal', maxByQg: [1, 2, 3, 4, 4, 5, 5],
    effect: (lv) => `Fabrica até T${craftTierAt(lv)}${lv >= FUSE_OFICINA ? ' · Fundir' : ''} · Aprimorar até +${enhanceCapAt(lv)}`,
  },
  {
    id: 'quartel', name: 'Quartel', icon: '🪖', max: 10, start: 1, baseGold: 1_500, growth: 3, family: 'tecido', maxByQg: [1, 3, 4, 5, 6, 8, 10],
    effect: (lv) => `${teamSlotsAt(lv)} vagas na equipe · promover até ★${rankCapAt(lv)}`,
  },
  {
    id: 'armazem', name: 'Armazém', icon: '📦', max: 8, start: 1, baseGold: 4_000, growth: 3, family: 'eletronica', maxByQg: [2, 3, 4, 5, 6, 7, 8],
    effect: (lv) => `Ouro ${short(goldCapAt(lv))} · ${short(matCapAt(lv))}/material · ${itemCapAt(lv)} itens · ${offlineHoursAt(lv)}h offline`,
  },
  {
    id: 'radio', name: 'Rádio', icon: '📻', max: 10, start: 0, baseGold: 10_000, growth: 2.2, family: 'eletronica', maxByQg: [1, 2, 3, 4, 6, 8, 10],
    effect: (lv) => `Bunkers: ${['Militar', 'Hospital', 'Laboratório', 'Central'].slice(0, Math.min(4, lv + 1)).join(', ')} · ${(1 + lv * 0.2).toFixed(1).replace('.', ',')}% anômalos`,
  },
  {
    id: 'arsenal', name: 'Arsenal', icon: '🔫', max: 20, start: 0, baseGold: 5_000, growth: 1.6, family: 'metal', maxByQg: [3, 6, 9, 12, 15, 18, 20],
    effect: (lv) => `+${lv * 4}% ataque da equipe`,
  },
  {
    id: 'enfermaria', name: 'Enfermaria', icon: '🏥', max: 20, start: 0, baseGold: 5_000, growth: 1.6, family: 'quimicos', maxByQg: [3, 6, 9, 12, 15, 18, 20],
    effect: (lv) => `+${lv * 4}% vida da equipe`,
  },
];

export const buildingById = (id: string) => BUILDINGS.find((b) => b.id === id);
export const emptyCamp = (): Record<BuildingId, number> =>
  Object.fromEntries(BUILDINGS.map((b) => [b.id, b.start])) as Record<BuildingId, number>;

type CampState = Pick<GameState, 'camp'>;
export const campLevel = (s: CampState, id: BuildingId) => {
  const b = buildingById(id)!;
  return Math.max(b.start, s.camp?.[id] ?? b.start);
};

// ── efeitos e travas ──
export const campAtk = (s: CampState) => 1 + 0.04 * campLevel(s, 'arsenal');
export const campHp = (s: CampState) => 1 + 0.04 * campLevel(s, 'enfermaria');
export const anomalousChance = (s: CampState) => BALANCE.combat.anomalousChance + 0.002 * campLevel(s, 'radio');
export const offlineHours = (s: CampState) => offlineHoursAt(campLevel(s, 'armazem'));
export const goldCap = (s: CampState) => goldCapAt(campLevel(s, 'armazem'));
export const matCap = (s: CampState) => matCapAt(campLevel(s, 'armazem'));
export const itemCap = (s: CampState) => itemCapAt(campLevel(s, 'armazem'));
export const teamSlots = (s: CampState) => teamSlotsAt(campLevel(s, 'quartel'));
export const craftTier = (s: CampState) => craftTierAt(campLevel(s, 'oficina'));
export const canFuseHere = (s: CampState) => campLevel(s, 'oficina') >= FUSE_OFICINA;
export const enhanceCap = (s: CampState) => enhanceCapAt(campLevel(s, 'oficina'));
/** ★ máxima que o Quartel deixa promover. */
export const rankCap = (s: CampState) => rankCapAt(campLevel(s, 'quartel'));
export const bunkerOpen = (s: CampState, typeId: string) => campLevel(s, 'radio') >= (BUNKER_RADIO[typeId] ?? 0);

/** Nível máximo que um prédio pode ter agora. */
export function maxLevelNow(s: Pick<GameState, 'camp' | 'maxZone'>, b: Building) {
  if (b.id === 'qg') return Math.min(b.max, 1 + chaptersDone(s.maxZone));
  return Math.min(b.max, b.maxByQg[campLevel(s, 'qg') - 1] ?? b.max);
}

/** QG necessário para um prédio chegar ao nível `lv`. */
export const qgFor = (b: Building, lv: number) => (b.id === 'qg' ? lv : Math.max(1, b.maxByQg.findIndex((m) => m >= lv) + 1));

/** Caminho até destravar: "QG Nv3 (vença a Rainha do Pântano)". */
export function lockPath(s: Pick<GameState, 'camp' | 'maxZone'>, b: Building, lv: number) {
  const qg = qgFor(b, lv);
  if (b.id !== 'qg' && campLevel(s, 'qg') >= qg) return '';
  const needCh = qg - 1;
  const boss = CHAPTERS[needCh - 1];
  const bossTxt = boss && chaptersDone(s.maxZone) < needCh ? ` — vença ${boss.boss} (zona ${boss.last})` : '';
  return b.id === 'qg' ? (bossTxt ? `Vença ${boss.boss} (zona ${boss.last})` : '') : `Precisa QG Nv${qg}${bossTxt}`;
}

/** Texto curto do que trava `id` no nível `lv`, ou '' se já tem. Para cadeados no resto do jogo. */
export function needText(s: Pick<GameState, 'camp' | 'maxZone'>, id: BuildingId, lv: number) {
  const b = buildingById(id)!;
  if (campLevel(s, id) >= lv) return '';
  const path = lockPath(s, b, lv);
  return `${b.icon} ${b.name} Nv${lv}${path ? ` · ${path}` : ''}`;
}

/** Material pedido: o tier que caía 2 zonas atrás (já tem estoque ao mudar de tier), ou o do nível, o maior. */
export function buildCost(b: Building, level: number, zone = 1) {
  const tier = Math.min(4, Math.max(1 + Math.floor(level / 5), tierForZone(Math.max(1, zone - 2)))) as Tier;
  // prédios que liberam pedem menos material (o ouro é o gargalo); os de bônus pedem mais
  const qty = (UNLOCKERS.includes(b.id) ? 5 : 10) * (level + 1);
  return { gold: Math.round(b.baseGold * b.growth ** level), materials: { [materialId(b.family, tier)]: qty } };
}

export class CampError extends Error {}

/** Tiers acima também servem (1 por 1): nunca trava por um material que já não cai. */
function matIds(id: string) {
  const [fam, t] = id.split('_t');
  return [1, 2, 3, 4].filter((x) => x >= Number(t)).map((x) => `${fam}_t${x}`);
}
/** Quanto tem deste material, contando os tiers acima. */
export const matHave = (mats: Record<string, number>, id: string) => matIds(id).reduce((s, x) => s + (mats[x] ?? 0), 0);
export const hasMat = (mats: Record<string, number>, id: string, n: number) => matHave(mats, id) >= n;
function payMat(mats: Record<string, number>, id: string, n: number) {
  for (const x of matIds(id)) {
    const take = Math.min(n, mats[x] ?? 0);
    mats[x] = (mats[x] ?? 0) - take;
    n -= take;
    if (!n) return;
  }
}

export function canBuild(state: GameState, b: Building) {
  const level = campLevel(state, b.id);
  if (level >= maxLevelNow(state, b)) return false;
  const c = buildCost(b, level, state.zone);
  return state.gold >= c.gold && c.gold <= goldCap(state) && Object.entries(c.materials).every(([m, n]) => hasMat(state.materials, m, n));
}

export function build(state: GameState, id: string) {
  const b = buildingById(id) ?? (() => { throw new CampError('Construção desconhecida'); })();
  const level = campLevel(state, b.id);
  if (level >= b.max) throw new CampError('Já está no máximo');
  if (level >= maxLevelNow(state, b)) throw new CampError(lockPath(state, b, level + 1) || 'Bloqueado');
  const cost = buildCost(b, level, state.zone);
  if (cost.gold > goldCap(state)) throw new CampError('Custa mais do que o Armazém guarda — suba o Armazém');
  if (state.gold < cost.gold) throw new CampError('Ouro insuficiente');
  for (const [m, n] of Object.entries(cost.materials)) if (!hasMat(state.materials, m, n)) throw new CampError('Materiais insuficientes');
  state.gold -= cost.gold;
  for (const [m, n] of Object.entries(cost.materials)) payMat(state.materials, m, n);
  state.camp[b.id] = level + 1;
  return level + 1;
}

/** Corta o que passa do Armazém. Itens a mais (não equipados, sem +, nem épicos) viram ouro. */
export function clampCaps(state: GameState) {
  const gCap = goldCap(state);
  if (state.gold > gCap) state.gold = gCap;
  const mCap = matCap(state);
  for (const [id, n] of Object.entries(state.materials)) if (n > mCap) state.materials[id] = mCap;
  const iCap = itemCap(state);
  if (state.items.length > iCap) {
    const equipped = new Set(Object.values(state.equipment).flatMap((e) => Object.values(e ?? {})));
    const keep = (i: GameState['items'][number]) => equipped.has(i.uid) || (i.plus ?? 0) > 0 || i.rarity === 'epico' || i.rarity === 'lendario';
    const extra = state.items.filter((i) => !keep(i)).sort((a, b) => a.level - b.level);
    while (state.items.length > iCap && extra.length) {
      const it = extra.shift()!;
      state.items = state.items.filter((x) => x.uid !== it.uid);
      state.gold = Math.min(gCap, state.gold + it.level * 5);
    }
  }
}
