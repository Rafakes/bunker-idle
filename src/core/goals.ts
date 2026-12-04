/**
 * Objetivos guiados do começo: um de cada vez, com dica de onde tocar e um prêmio
 * que destrava o passo seguinte. Recolher é uma ação sem sorte (o servidor confirma).
 */
import { STARTING_RECIPES } from '../data/recipes';
import type { ChestTier } from '../data/types';
import { addChest } from './progress';
import { HEROES } from '../data/heroes';
import { baseRank } from './roster';
import { campLevel } from './camp';
import type { GameState } from './state';

export type GoalTab = 'team' | 'synth' | 'bunker' | 'daily' | 'camp';

export interface GoalReward {
  gold?: number;
  materials?: Record<string, number>;
  chest?: ChestTier;
  heroChests?: number;
  recipeChests?: number;
}

export interface Goal {
  text: string;
  hint: string;
  tab?: GoalTab;
  done: (s: GameState) => boolean;
  reward: GoalReward;
}

const maxLevel = (s: GameState) => Math.max(1, ...s.recruited.map((id) => s.heroes[id]?.level ?? 1));
const equippedAny = (s: GameState) => Object.values(s.equipment).some((e) => Object.keys(e ?? {}).length > 0);

export const GOALS: Goal[] = [
  { text: 'Suba o herói ao nível 3', hint: 'Toque em Treinar — ou espere: ele ganha XP lutando.', tab: 'team', done: (s) => maxLevel(s) >= 3, reward: { gold: 60, materials: { metal_t1: 3 } } },
  { text: 'Fabrique o seu primeiro item', hint: 'Forja → Taco com Pregos (já tem o material).', tab: 'synth', done: (s) => s.items.length >= 1, reward: { gold: 60, materials: { tecido_t1: 3 } } },
  { text: 'Equipe o item no herói', hint: 'Heróis → ✨ Melhores itens.', tab: 'team', done: equippedAny, reward: { gold: 150 } },
  { text: 'Derrote o chefe da zona 1', hint: 'Se perder, o herói treina na onda 9 e tenta de novo sozinho.', done: (s) => s.maxZone >= 2, reward: { gold: 200, chest: 'madeira' } },
  { text: 'Abra o baú de receitas 📜', hint: 'Aba Baús, no menu de baixo.', tab: 'daily', done: (s) => s.blueprints.length > STARTING_RECIPES.length, reward: { gold: 300 } },
  { text: 'Tenha 3 itens', hint: 'Fabrique os outros básicos: Jaqueta, Pulseira, Lanterna.', tab: 'synth', done: (s) => s.items.length >= 3, reward: { gold: 200, materials: { essencia_t1: 2 } } },
  { text: 'Chegue à zona 3 — tem um baú de herói lá!', hint: 'Treine e equipe para ficar mais forte.', tab: 'team', done: (s) => s.maxZone >= 3, reward: { gold: 400 } },
  { text: 'Abra o baú de herói 🧑‍🚀', hint: 'Aba Baús — o novo herói entra na equipe.', tab: 'daily', done: (s) => s.recruited.length >= 2, reward: { gold: 400 } },
  { text: 'Recolha uma missão diária', hint: 'Na aba Baús estão as 3 missões do dia.', tab: 'daily', done: (s) => !!s.daily?.missions.some((m) => m.claimed), reward: { chest: 'ferro' } },
  { text: 'Entre no Bunker Militar', hint: '1 entrada grátis por dia (precisa do PP mínimo) — dá itens e materiais.', tab: 'bunker', done: (s) => s.lastBunkerDay !== null, reward: { gold: 800 } },
  { text: 'Chegue à zona 5', hint: 'Mais heróis e itens = mais ⚡.', tab: 'team', done: (s) => s.maxZone >= 5, reward: { gold: 1500, recipeChests: 1 } },
  // v5: a Base libera tudo. O QG só sobe vencendo o chefe de cada capítulo.
  { text: 'Suba o QG 🏛️ para o Nv2', hint: 'Vença o chefe da zona 5 (fim do Capítulo 1) e vá em Base → QG: ele deixa os outros prédios subirem.', tab: 'camp', done: (s) => campLevel(s, 'qg') >= 2, reward: { gold: 1500 } },
  { text: 'Suba a Oficina 🔨 para o Nv2', hint: 'Base → Oficina: libera ✨ Fundir, receitas T2 e aprimorar até +4.', tab: 'camp', done: (s) => campLevel(s, 'oficina') >= 2, reward: { materials: { metal_t1: 10 } } },
  { text: 'Suba o Quartel 🪖 para o Nv2', hint: 'Base → Quartel: +1 vaga na equipe (4 heróis lutando).', tab: 'camp', done: (s) => campLevel(s, 'quartel') >= 2, reward: { materials: { tecido_t1: 10 } } },
  { text: 'Chegue à zona 7', hint: 'Lá tem outro baú de herói.', tab: 'team', done: (s) => s.maxZone >= 7, reward: { gold: 2500 } },
  { text: 'Abra o Bunker Hospital 📻', hint: 'Base → Rádio Nv1. Cada nível do Rádio abre um Bunker novo.', tab: 'camp', done: (s) => campLevel(s, 'radio') >= 1, reward: { gold: 3000 } },
  { text: 'Vença o chefe da zona 10 — fim do Capítulo 2', hint: 'Vencer libera o QG Nv3 (Oficina T3, mais vagas e ★).', tab: 'team', done: (s) => s.maxZone >= 11, reward: { heroChests: 1 } },
  // depois da zona 10 (o save guarda o índice: mexer aqui só afeta quem ainda não chegou;
  // 'Promova' entrou antes de 'Aprimore' em 03/12 porque a promoção travava jogadores na zona 15)
  { text: 'Equipe completa: 5 heróis lutando', hint: 'Base → Quartel Nv3 dá 5 vagas. Depois: Heróis → reserva → Pôr na equipe.', tab: 'team', done: (s) => s.teamIds.length >= 5, reward: { recipeChests: 1 } },
  { text: 'Suba o Armazém 📦 para o Nv2', hint: 'Guarda mais ouro, materiais e itens — e rende mais horas fora. Ouro cheio = ouro perdido.', tab: 'camp', done: (s) => campLevel(s, 'armazem') >= 2, reward: { gold: 3000 } },
  { text: 'Construa o Arsenal ou a Enfermaria 💪', hint: 'Base → Bônus da equipe: +4% de ataque ou de vida por nível.', tab: 'camp', done: (s) => campLevel(s, 'arsenal') + campLevel(s, 'enfermaria') > 0, reward: { gold: 3000 } },
  { text: 'Promova um herói ★', hint: 'Herói no nível máximo? Toque nele → ★ Promover: +20 níveis e +10% de força.', tab: 'team', done: (s) => HEROES.some((h) => (s.heroes[h.id]?.rank ?? 0) > baseRank(h)), reward: { gold: 5000 } },
  // 'Álbum' entrou aqui em 04/12 (o único jogador avançado estava no objetivo anterior)
  { text: 'Pegue um prêmio do Álbum 📖', hint: 'Aba Baús → Álbum: prêmios por colecionar heróis, receitas, chefes e diários.', tab: 'daily', done: (s) => (s.album?.length ?? 0) >= 1, reward: { gold: 3000 } },
  { text: 'Aprimore um item até +3', hint: 'Toque num herói → no item equipado → ⬆️ Aprimorar. Comece pela arma de quem mais bate.', tab: 'synth', done: (s) => s.items.some((i) => (i.plus ?? 0) >= 3), reward: { chest: 'ferro' } },
  { text: 'Chegue à zona 12', hint: 'Base, aprimorar e ★ deixam a equipe mais forte.', tab: 'team', done: (s) => s.maxZone >= 12, reward: { gold: 8000 } },
  { text: 'Vença o chefe da zona 15 — fim do Capítulo 3', hint: 'Libera o QG Nv4 (Oficina T4). Travou? Suba Oficina, Quartel e Armazém.', tab: 'camp', done: (s) => s.maxZone >= 16, reward: { heroChests: 1 } },
  // Campanha (04/12): objetivos até o Paciente Zero
  { text: 'Evacue uma vez 🚁', hint: 'Base → Evacuar. Volta à zona 1 com 🎖️ medalhas (força para sempre) e sobe rápido de novo.', tab: 'camp', done: (s) => (s.prestige?.evacuations ?? 0) >= 1, reward: { recipeChests: 1 } },
  { text: 'Promova um herói a ★★', hint: 'Precisa 🪖 Quartel Nv3. Cada ★ libera mais 20 níveis — e a ★ fica ao evacuar.', tab: 'team', done: (s) => HEROES.some((h) => (s.heroes[h.id]?.rank ?? 0) >= baseRank(h) + 2), reward: { chest: 'ouro' } },
  { text: 'Vença o Incinerador (zona 20)', hint: 'Chefe do Capítulo 4. Travou? Evacue e volte mais forte.', tab: 'team', done: (s) => s.maxZone >= 21, reward: { gold: 20000 } },
  { text: 'Ache 3 diários nos Bunkers 📜', hint: 'Limpe as 6 salas de um Bunker: cada capítulo esconde um diário.', tab: 'bunker', done: (s) => (s.lore?.length ?? 0) >= 3, reward: { recipeChests: 1 } },
  { text: 'Aprimore um item até +6', hint: 'Toque num herói → no item equipado → ⬆️ Aprimorar.', tab: 'team', done: (s) => s.items.some((i) => (i.plus ?? 0) >= 6), reward: { chest: 'ouro' } },
  { text: 'Vença o Sem-Rosto (zona 25)', hint: 'Chefe do Capítulo 5. A Base Militar está logo à frente.', tab: 'team', done: (s) => s.maxZone >= 26, reward: { heroChests: 1 } },
  { text: 'Derrote o Paciente Zero (zona 30)', hint: 'O chefe final. Vença e salve a cidade!', tab: 'team', done: (s) => s.maxZone >= 31, reward: { heroChests: 1 } },
];

export const currentGoal = (s: GameState): Goal | undefined => GOALS[s.goal ?? 0];

export function rewardText(r: GoalReward): string {
  const parts: string[] = [];
  if (r.gold) parts.push(`🪙${r.gold}`);
  if (r.materials) parts.push('🔩 materiais');
  if (r.chest) parts.push(r.chest === 'ferro' ? '📦 Baú de Ferro' : '📦 Baú de Madeira');
  if (r.recipeChests) parts.push('📜 Baú de Receitas');
  if (r.heroChests) parts.push('🧑‍🚀 Baú de Herói');
  return parts.join(' + ');
}

export class GoalError extends Error {}

export function claimGoal(s: GameState): GoalReward {
  const g = currentGoal(s);
  if (!g) throw new GoalError('Sem objetivos');
  if (!g.done(s)) throw new GoalError('Objetivo ainda não completo');
  const r = g.reward;
  if (r.chest && !addChest(s, r.chest)) throw new GoalError('Depósito de baús cheio — abra alguns');
  s.gold += r.gold ?? 0;
  for (const [m, n] of Object.entries(r.materials ?? {})) s.materials[m] = (s.materials[m] ?? 0) + n;
  s.heroChests += r.heroChests ?? 0;
  s.recipeChests += r.recipeChests ?? 0;
  s.goal = (s.goal ?? 0) + 1;
  return r;
}
