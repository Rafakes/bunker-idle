/**
 * Receitas (plantas). Cada uma fabrica um item específico; a sorte decide só a raridade
 * e o valor exato dos atributos (as faixas são mostradas antes de fabricar).
 * Só as 4 básicas vêm conhecidas; as outras saem de baús de receitas, baús e Bunkers.
 */
import type { ItemSlot, StatKey, Tier } from './types';

export interface Recipe {
  id: string;
  name: string;
  icon: string;
  slot: ItemSlot;
  tier: Tier;
  /** atributo extra (o principal vem do tipo de item) */
  secondary: StatKey;
  /** materiais: id → quantidade */
  cost: Record<string, number>;
  gold: number;
  flavor: string;
  /** Receita básica (improvisada): item mais fraco, barata, conhecida desde o início. */
  basic?: boolean;
  /** Nível do item (por omissão tier × 10). */
  level?: number;
}

const GOLD: Record<Tier, number> = { 1: 200, 2: 1500, 3: 8000, 4: 30000 };

function r(id: string, name: string, icon: string, slot: ItemSlot, tier: Tier, secondary: StatKey, cost: Record<string, number>, flavor: string): Recipe {
  return { id, name, icon, slot, tier, secondary, cost, gold: GOLD[tier], flavor };
}

/** Itens improvisados do começo: baratos e fracos, para os primeiros minutos. */
function basic(id: string, name: string, icon: string, slot: ItemSlot, secondary: StatKey, cost: Record<string, number>, flavor: string): Recipe {
  return { id, name, icon, slot, tier: 1, secondary, cost, gold: 40, flavor, basic: true, level: 4 };
}

export const RECIPES: Recipe[] = [
  // ── Básicas (conhecidas desde o início)
  basic('taco', 'Taco com Pregos', '🏏', 'arma', 'speed', { metal_t1: 3 }, 'Não é bonito, mas resolve.'),
  basic('jaqueta_rasgada', 'Jaqueta Rasgada', '👕', 'armadura', 'hp', { tecido_t1: 3 }, 'Melhor que nada. Um pouco.'),
  basic('pulseira', 'Pulseira de Arame', '➰', 'acessorio', 'atk', { metal_t1: 2, essencia_t1: 1 }, 'Formiga um pouco no pulso.'),
  basic('lanterna', 'Lanterna Velha', '🔦', 'ferramenta', 'def', { eletronica_t1: 2, metal_t1: 1 }, 'Pisca quando há zumbi perto.'),

  // ── Armas (ataque)
  r('facao', 'Facão de Sucata', '🔪', 'arma', 1, 'speed', { metal_t1: 4, tecido_t1: 2 }, 'Afiado numa pedra de calçada.'),
  r('besta', 'Besta Improvisada', '🏹', 'arma', 2, 'atk', { metal_t2: 5, eletronica_t2: 2, tecido_t2: 1 }, 'Dispara pregos com elástico de pneu.'),
  r('lancachamas', 'Lança-chamas Caseiro', '🔥', 'arma', 3, 'atk', { metal_t3: 5, quimicos_t3: 4, eletronica_t3: 1 }, 'Funciona. Na maior parte das vezes.'),
  r('plasma', 'Rifle de Plasma', '⚡', 'arma', 4, 'speed', { metal_t4: 5, eletronica_t4: 5, essencia_t4: 2 }, 'Tecnologia de antes da queda.'),
  // ── Armaduras (defesa)
  r('colete_pneu', 'Colete de Pneu', '🛞', 'armadura', 1, 'hp', { tecido_t1: 3, metal_t1: 3 }, 'Cheira a borracha queimada.'),
  r('jaqueta', 'Jaqueta de Couro Reforçada', '🧥', 'armadura', 2, 'hp', { tecido_t2: 5, metal_t2: 3 }, 'Placas de metal cosidas por dentro.'),
  r('kevlar', 'Colete de Kevlar', '🦺', 'armadura', 3, 'heal', { tecido_t3: 6, quimicos_t3: 2, metal_t3: 2 }, 'Tirado de uma esquadra abandonada.'),
  r('exo', 'Armadura Exo', '🤖', 'armadura', 4, 'speed', { metal_t4: 6, eletronica_t4: 4, tecido_t4: 2 }, 'Motores nos joelhos. Ruído incluído.'),
  // ── Acessórios (vida)
  r('amuleto', 'Amuleto de Ossos', '🦴', 'acessorio', 1, 'atk', { essencia_t1: 3, tecido_t1: 3 }, 'Os zumbis parecem evitá-lo.'),
  r('radio', 'Rádio de Pulso', '📻', 'acessorio', 2, 'speed', { eletronica_t2: 4, metal_t2: 2, essencia_t2: 2 }, 'Sintonizado numa frequência que acalma.'),
  r('soro', 'Frasco de Soro', '🧪', 'acessorio', 3, 'heal', { quimicos_t3: 6, essencia_t3: 4 }, 'Um gole fecha qualquer ferida.'),
  r('cristal', 'Cristal Mutante Lapidado', '💎', 'acessorio', 4, 'atk', { essencia_t4: 7, quimicos_t4: 3, metal_t4: 2 }, 'Pulsa no mesmo ritmo que o coração.'),
  // ── Ferramentas (bônus de profissão)
  r('chave', 'Chave Inglesa Velha', '🔧', 'ferramenta', 1, 'def', { metal_t1: 4, eletronica_t1: 2 }, 'Abre quase tudo. Inclusive cabeças.'),
  r('kit_saque', 'Kit de Saque', '🎒', 'ferramenta', 2, 'speed', { tecido_t2: 4, metal_t2: 2, eletronica_t2: 2 }, 'Pé de cabra, lanterna e muita esperança.'),
  r('detector', 'Detector de Metais', '📡', 'ferramenta', 3, 'def', { eletronica_t3: 6, metal_t3: 4 }, 'Apita perto de sucata… e de zumbis.'),
  r('scanner', 'Scanner Mutante', '🔬', 'ferramenta', 4, 'heal', { eletronica_t4: 6, essencia_t4: 4, quimicos_t4: 2 }, 'Lê a magia dos zumbis.'),
];

export const recipeById = (id: string) => RECIPES.find((x) => x.id === id);
export const STARTING_RECIPES = RECIPES.filter((x) => x.basic).map((x) => x.id);
export const recipeFor = (slot: ItemSlot, tier: Tier) => RECIPES.find((x) => x.slot === slot && x.tier === tier && !x.basic)!;

export const recipeLevel = (r: Recipe) => r.level ?? r.tier * 10;

/** Receita bem abaixo da melhor que o jogador já tem para o mesmo espaço: o item sai fraco demais. */
export function isWeakRecipe(blueprints: string[], r: Recipe) {
  const best = Math.max(0, ...RECIPES.filter((x) => x.slot === r.slot && blueprints.includes(x.id)).map(recipeLevel));
  return recipeLevel(r) <= best - 15;
}

export const bestRecipeLevel = (blueprints: string[], slot: Recipe['slot']) =>
  Math.max(0, ...RECIPES.filter((x) => x.slot === slot && blueprints.includes(x.id)).map(recipeLevel));
