/**
 * Progresso "à volta" do combate: baús guardados e missões diárias.
 * Funções puras sobre um estado mínimo (sem importar state.ts, para não haver ciclos).
 */
import type { ChestTier } from '../data/types';
import type { Rng } from './rng';
import { zoneGold } from './drops';

export type Chests = Record<ChestTier, number>;
export const CHEST_CAP = 20;
export const CHEST_TIERS: ChestTier[] = ['madeira', 'ferro', 'ouro'];
export const emptyChests = (): Chests => ({ madeira: 0, ferro: 0, ouro: 0 });

export type MissionKind = 'kill' | 'boss' | 'anomalous' | 'gold' | 'craft' | 'enhance' | 'open' | 'bunker';

export interface Mission {
  id: string;
  kind: MissionKind;
  target: number;
  progress: number;
  claimed: boolean;
  reward: ChestTier;
  gold: number;
}

export interface Daily {
  day: string;
  missions: Mission[];
  bonusClaimed: boolean;
}

interface ProgressState {
  zone: number;
  chests: Chests;
  daily: Daily | null;
  gold: number;
  heroChests?: number;
  recipeChests?: number;
}

/** Dia do jogo (reset à meia-noite de Brasília). */
export const todayKey = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

export const totalChests = (c: Chests) => c.madeira + c.ferro + c.ouro;

/** Guarda um baú (até ao limite). Devolve false se o depósito estiver cheio. */
export function addChest(s: ProgressState, tier: ChestTier, n = 1): boolean {
  if (totalChests(s.chests) + n > CHEST_CAP) return false;
  s.chests[tier] += n;
  return true;
}

export const MISSION_TEXT: Record<MissionKind, (n: number) => string> = {
  kill: (n) => `Abata ${n} zumbis`,
  boss: (n) => (n === 1 ? 'Vença 1 chefe' : `Vença ${n} chefes`),
  anomalous: (n) => `Abata ${n} zumbis anômalos ✨`,
  gold: (n) => `Junte 🪙${n.toLocaleString('pt-BR')} em combate`,
  craft: (n) => `Fabrique ${n} itens na Oficina`,
  enhance: (n) => `Tente aprimorar ${n} vezes`,
  open: (n) => `Abra ${n} baús`,
  bunker: () => 'Entre no Bunker',
};

const MISSION_ICON: Record<MissionKind, string> = {
  kill: '🧟', boss: '👑', anomalous: '✨', gold: '🪙', craft: '🔨', enhance: '⬆️', open: '🎁', bunker: '🏚️',
};
export const missionIcon = (k: MissionKind) => MISSION_ICON[k];

function target(kind: MissionKind, zone: number): number {
  switch (kind) {
    case 'kill': return 600;
    case 'boss': return 2;
    case 'anomalous': return 2;
    case 'gold': return Math.round(zoneGold(zone, 300, 3000 * zone) / 100) * 100;
    case 'craft': return 5;
    case 'enhance': return 3;
    case 'open': return 3;
    case 'bunker': return 1;
  }
}

const POOL: MissionKind[] = ['kill', 'boss', 'anomalous', 'gold', 'craft', 'enhance', 'open', 'bunker'];

/** Gera as 3 missões do dia, se ainda não existirem para `day`. */
export function ensureDaily(s: ProgressState, now: number, rng: Rng) {
  const day = todayKey(new Date(now));
  if (s.daily?.day === day) return false;
  const pool = [...POOL];
  const missions: Mission[] = [];
  for (let i = 0; i < 3; i++) {
    const kind = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    missions.push({ id: `${day}:${kind}`, kind, target: target(kind, s.zone), progress: 0, claimed: false, reward: 'ferro', gold: zoneGold(s.zone, 30, 150 * s.zone) });
  }
  s.daily = { day, missions, bonusClaimed: false };
  return true;
}

/** Soma progresso às missões do tipo `kind`. */
export function track(s: ProgressState, kind: MissionKind, amount = 1) {
  if (!s.daily) return;
  for (const m of s.daily.missions) if (m.kind === kind && !m.claimed) m.progress = Math.min(m.target, m.progress + amount);
}

export class MissionError extends Error {}

/** Recolhe a recompensa de uma missão (ou o bônus 'all' quando as 3 estão recolhidas). */
export function claimMission(s: ProgressState, id: string) {
  const d = s.daily ?? (() => { throw new MissionError('Sem missões hoje'); })();
  if (id === 'all') {
    if (d.bonusClaimed) throw new MissionError('Bônus já recolhido');
    if (!d.missions.every((m) => m.claimed)) throw new MissionError('Complete as 3 missões primeiro');
    if (!addChest(s, 'ouro')) throw new MissionError('Depósito de baús cheio');
    d.bonusClaimed = true;
    s.heroChests = (s.heroChests ?? 0) + 1; // bônus do dia: também um baú de herói
    return { chest: 'ouro' as ChestTier, gold: 0, hero: true };
  }
  const m = d.missions.find((x) => x.id === id) ?? (() => { throw new MissionError('Missão não existe'); })();
  if (m.claimed) throw new MissionError('Já recolhida');
  if (m.progress < m.target) throw new MissionError('Missão ainda não completa');
  if (!addChest(s, m.reward)) throw new MissionError('Depósito de baús cheio — abra alguns');
  m.claimed = true;
  s.gold += m.gold;
  return { chest: m.reward, gold: m.gold };
}

/** Quantas coisas há para recolher/abrir (para o aviso no botão 🎁). */
export function pendingCount(s: ProgressState) {
  const ready = s.daily?.missions.filter((m) => !m.claimed && m.progress >= m.target).length ?? 0;
  const bonus = s.daily && !s.daily.bonusClaimed && s.daily.missions.every((m) => m.claimed) ? 1 : 0;
  return ready + bonus + totalChests(s.chests) + (s.heroChests ?? 0) + (s.recipeChests ?? 0);
}
