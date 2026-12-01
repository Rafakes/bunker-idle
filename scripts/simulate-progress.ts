/**
 * Simula um jogador ativo (sem offline) para medir o ritmo do jogo.
 * Uso: npx tsx scripts/simulate-progress.ts [horas] [heroiInicial] [seed]
 *
 * Política do "bot" (a cada 5 s de jogo):
 *  - abre todos os baús; desafia o chefe 60 s depois de cair para o farm;
 *  - fabrica o melhor item conhecido de cada tipo se tiver material+ouro e for melhor que o equipado;
 *  - promove ★ quando pode; depois treina o herói de nível mais baixo com o ouro que sobrar.
 */
import { applyAction, ActionError, type Action } from '../src/core/actions';
import { itemScore } from '../src/core/items';
import { GameSession } from '../src/core/session';
import { createRng } from '../src/core/rng';
import { newGame, trainCost, atLevelCap } from '../src/core/state';
import { RECIPES } from '../src/data/recipes';
import { promoteInfo } from '../src/core/roster';
import { checkCraft } from '../src/core/synthesis';
import { CHEST_TIERS } from '../src/core/progress';

const HOURS = Number(process.argv[2] ?? 12);
const STARTER = process.argv[3] ?? 'bruno';
const SEED = Number(process.argv[4] ?? 7);

const session = new GameSession(newGame(), SEED);
const rng = createRng(SEED * 31 + 1);
const s = () => session.state;

function act(a: Action) {
  try {
    applyAction(s(), a, rng, Date.now());
    if (['toggleTeam', 'openStarterChest', 'openHeroChest', 'evacuate'].includes(a.type)) {
      // mesma reconstrução que a sessão faz
      (session as unknown as { onBattleAction(a: Action): void }).onBattleAction(a);
    } else if (['train', 'equip', 'autoEquip', 'promote', 'build'].includes(a.type)) session.refreshStats();
    else if (a.type === 'challengeBoss') session.battle.setWave(s().zone, s().wave);
    return true;
  } catch (e) {
    if (e instanceof ActionError) return false;
    throw e;
  }
}

// herói inicial fixo (no jogo real sai aleatório do baú inicial)
s().recruited.push(STARTER);
s().teamIds.push(STARTER);
(session as unknown as { onBattleAction(a: Action): void }).onBattleAction({ type: 'openStarterChest' });

const reached: Record<number, { min: number; lv: string; gold: number; heroes: number; items: string; bp: number }> = {};
let farmSince = -1;
let goldEarned = 0;
let goldOnTrain = 0;
let goldOnCraft = 0;
let lastGold = 0;

const STEP = 5000;
const END = HOURS * 3600_000;
for (let t = STEP; t <= END; t += STEP) {
  session.advanceTo(t);
  const st = s();
  if (st.gold > lastGold) goldEarned += st.gold - lastGold;

  if (!reached[st.zone]) {
    reached[st.zone] = {
      min: Math.round(t / 60000),
      lv: st.teamIds.map((id) => st.heroes[id].level).join('/'),
      gold: st.gold,
      heroes: st.recruited.length,
      items: st.items.map((i) => i.level).sort((a, b) => b - a).slice(0, 4).join(','),
      bp: st.blueprints.length,
    };
  }

  // chefe
  if (st.farmMode) {
    if (farmSince < 0) farmSince = t;
    else if (t - farmSince >= 60_000) {
      act({ type: 'challengeBoss' });
      farmSince = -1;
    }
  } else farmSince = -1;

  // baús
  while (st.heroChests > 0) act({ type: 'openHeroChest' });
  while (st.recipeChests > 0) act({ type: 'openRecipeChest' });
  for (const tier of CHEST_TIERS) while (st.chests[tier] > 0) act({ type: 'openChest', tier });

  // fabricar: melhor receita conhecida de cada tipo, se melhorar o pior equipado desse tipo
  for (const slot of ['arma', 'armadura', 'acessorio', 'ferramenta'] as const) {
    const known = RECIPES.filter((r) => r.slot === slot && st.blueprints.includes(r.id)).sort((a, b) => (b.level ?? b.tier * 10) - (a.level ?? a.tier * 10));
    const best = known[0];
    if (!best) continue;
    const lvl = best.level ?? best.tier * 10;
    const equippedLevels = st.teamIds.map((id) => {
      const uid = st.equipment[id]?.[slot];
      const it = uid ? st.items.find((i) => i.uid === uid) : undefined;
      return it ? it.level : 0;
    });
    if (Math.min(...equippedLevels) >= lvl) continue;
    if (!checkCraft(st, best, []).ok) continue;
    const g0 = st.gold;
    if (act({ type: 'synth', recipeId: best.id, catalysts: [] })) {
      goldOnCraft += g0 - st.gold;
      act({ type: 'autoEquip' });
    }
  }

  // promover
  for (const id of st.teamIds) if (atLevelCap(st, id)) {
    const i = promoteInfo(st, id);
    if (i.goldOk && i.fragsOk && !i.missing.length) act({ type: 'promote', heroId: id });
  }

  // treinar o mais fraco
  for (let k = 0; k < 20; k++) {
    const id = [...st.teamIds].filter((x) => !atLevelCap(st, x)).sort((a, b) => st.heroes[a].level - st.heroes[b].level)[0];
    if (!id || st.gold < trainCost(st, id)) break;
    const g0 = st.gold;
    act({ type: 'train', heroId: id });
    goldOnTrain += g0 - st.gold;
  }
  lastGold = st.gold;
}

const st = s();
console.log(`Herói inicial: ${STARTER} · ${HOURS}h ativo · seed ${SEED}`);
console.log('zona | min   | níveis          | ouro     | heróis | itens (níveis) | plantas');
for (const [z, r] of Object.entries(reached)) {
  console.log(`${z.padStart(4)} | ${String(r.min).padStart(5)} | ${r.lv.padEnd(15)} | ${String(r.gold).padStart(8)} | ${String(r.heroes).padStart(6)} | ${r.items.padEnd(14)} | ${r.bp}`);
}
console.log(`\nFim: zona ${st.zone}, heróis ${st.recruited.join(',')}, ouro ganho ${goldEarned}, treino ${goldOnTrain}, fabricar ${goldOnCraft}`);
console.log('Melhor item:', Math.max(0, ...st.items.map(itemScore)));
