import { currentGoal, rewardText } from './core/goals';
import { checkCraft } from './core/synthesis';
import { RECIPES } from './data/recipes';
import { atLevelCap } from './core/state';
import * as Phaser from 'phaser';
import './style.css';
import { BattleScene } from './game/BattleScene';
import { GameController } from './game/controller';
import { teamPower, type Battle, type BattleEvent } from './core/combat';
import { bunkerType, createBunkerBattle, TOTAL_ROOMS, type BunkerResult, type BunkerTypeId } from './core/bunker';
import type { Action } from './core/actions';
import { teamWithLevels } from './core/state';
import { BALANCE } from './data/balance';
import { showChest } from './ui/chest';
import { setupPwa } from './ui/pwa';
import { showAccount, toast } from './ui/account';
import { openModal, closeModal } from './ui/common';
import { offlineSummaryHtml, renderPanel, type Tab } from './ui/panels';
import { supabase } from './net/api';
import { recipeById } from './data/recipes';
import { pendingCount, totalChests } from './core/progress';
import { showDaily } from './ui/daily';
import { showStarter } from './ui/starter';
import { isMuted, setMuted, sfx, unlockAudio } from './game/sfx';

const ctrl = new GameController();
let tab: Tab = 'team';

/** Bunker em curso: o resultado já foi decidido (pelo servidor); a luta é só a reprodução visual. */
let bunker: { result: BunkerResult; battle: Battle; done: boolean; ending: boolean } | null = null;

const $ = (id: string) => document.getElementById(id)!;
const panel = $('panel');

// ───────── Ações ─────────

/** Plantas conhecidas: quando aumentam a lutar (chefe/anômalo), avisa. */
let knownBlueprints = -1;
function checkNewBlueprints() {
  const bps = ctrl.state.blueprints;
  if (knownBlueprints >= 0 && bps.length > knownBlueprints) {
    const r = recipeById(bps[bps.length - 1]);
    if (r) toast(`📜 Planta nova: ${r.icon} ${r.name}!`);
  }
  knownBlueprints = bps.length;
}

/** Baús guardados: quando aumentam a lutar, avisa. */
let knownChests = -1;
let knownHero = -1;
let knownRecipe = -1;
function popDaily() {
  const b = $('daily-btn');
  b.classList.remove('pop');
  void b.offsetWidth;
  b.classList.add('pop');
}
function checkNewChests() {
  const st = ctrl.state;
  const n = totalChests(st.chests);
  if (knownHero >= 0 && st.heroChests > knownHero) {
    toast('🧑‍🚀 Baú de Herói! Abra no botão 🎁');
    sfx.chest();
    popDaily();
  } else if (knownRecipe >= 0 && st.recipeChests > knownRecipe) {
    toast('📜 Baú de Receitas! Abra no botão 🎁');
    sfx.drop();
    popDaily();
  } else if (knownChests >= 0 && n > knownChests) {
    toast(`🎁 Caiu um baú! Abra no botão 🎁`);
    sfx.drop();
    popDaily();
  }
  knownChests = n;
  knownHero = st.heroChests;
  knownRecipe = st.recipeChests;
}

/** Conta nova: abrir o baú inicial. */
let starterOpen = false;
function checkStarter() {
  if (ctrl.state.recruited.length) return;
  // se outro modal tapou o baú, reabre
  const btn = document.querySelector('#starter-btn');
  if (starterOpen && (!btn || (btn.closest('.modal') as HTMLElement | null)?.hidden)) starterOpen = false;
  if (starterOpen) return;
  if (ctrl.mode !== 'online' && ctrl.mode !== 'local') return;
  starterOpen = true;
  showStarter(async () => {
    const r = await act({ type: 'openStarterChest' });
    if (!r) starterOpen = false;
    return r?.type === 'heroChest' ? r.result : null;
  });
}

async function act(action: Action) {
  const out = await ctrl.act(action);
  knownChests = totalChests(ctrl.state.chests);
  knownHero = ctrl.state.heroChests;
  knownRecipe = ctrl.state.recipeChests;
  knownBlueprints = ctrl.state.blueprints.length; // plantas vindas de ações (ex.: Bunker) aparecem no baú
  if (!out.ok) {
    toast(out.error);
    sfx.fail();
  } else if (['build', 'promote', 'recruit', 'train'].includes(action.type)) sfx.coin();
  rerender();
  return out.ok ? out.result : null;
}

async function startBunker(id: BunkerTypeId) {
  if (bunker) return;
  const result = await act({ type: 'bunker', typeId: id });
  if (result?.type !== 'bunker') return;
  const r = result.result;
  bunker = { result: r, battle: createBunkerBattle(ctrl.state, r.seed, r.zone), done: false, ending: false };
  rerender();
}

function finishBunker() {
  if (!bunker || bunker.done) return;
  bunker.done = true;
  showChest(bunker.result, () => {
    bunker = null;
    rerender();
  });
}

// ───────── Interface ─────────

function refreshHud() {
  const state = ctrl.state;
  checkStarter();
  $('skip-btn').hidden = !bunker || bunker.done;
  if (bunker) {
    const t = bunkerType(bunker.result.typeId);
    const room = Math.min(bunker.battle.room, TOTAL_ROOMS);
    $('zone-label').textContent = `${t.icon} ${t.name} · ${room === TOTAL_ROOMS ? 'CHEFE' : `Sala ${room}/${TOTAL_ROOMS - 1}`}`;
    $('boss-btn').hidden = true;
  }
  // Durante o Bunker, o ouro do baú só aparece quando você o abre.
  const pendingGold = bunker && !bunker.done ? bunker.result.rewards.gold : 0;
  $('gold').textContent = `🪙 ${(state.gold - pendingGold).toLocaleString('pt-BR')}`;
  $('credits').textContent = `💠 ${state.credits}`;
  $('keys').textContent = `🗝️ ${state.bunkerKeys}`;
  const pending = pendingCount(state);
  const badge = $('daily-badge');
  badge.hidden = pending === 0;
  badge.textContent = String(pending);
  $('power').textContent = `⚡ ${teamPower(teamWithLevels(state)).toLocaleString('pt-BR')}`;
  const net = $('net-btn');
  net.textContent = ctrl.mode === 'online' ? (ctrl.connectionLost ? '🟠' : '🟢') : ctrl.mode === 'local' ? '🟡' : '⏳';
  net.title = ctrl.mode === 'online' ? 'Online' : ctrl.mode === 'local' ? 'Offline (só neste aparelho)' : 'A ligar…';
  if (bunker) return;
  const waveLabel = state.wave === BALANCE.wavesPerZone ? 'CHEFE' : `Onda ${state.wave}/${BALANCE.wavesPerZone - 1}`;
  $('zone-label').textContent = `Zona ${state.zone} · ${waveLabel}${state.farmMode ? ' · farmando' : ''}`;
  $('boss-btn').hidden = !state.farmMode;
  paintGoal();
  paintTabDots();
}

/** Barra do objetivo atual: diz o que fazer agora e onde tocar. */
function paintGoal() {
  const s = ctrl.state;
  const bar = $('goal-bar');
  const g = s.recruited.length ? currentGoal(s) : undefined;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.remove('nudge'));
  if (!g) {
    bar.hidden = true;
    return;
  }
  const done = g.done(s);
  bar.hidden = false;
  bar.classList.toggle('ready', done);
  bar.innerHTML = done
    ? `<b>✅ ${g.text}</b><span class="goal-claim">Recolher ${rewardText(g.reward)}</span>`
    : `<b>🎯 ${g.text}</b><small>${g.hint}</small><span class="goal-reward">${rewardText(g.reward)}</span>`;
  if (!done && g.tab && g.tab !== 'daily' && g.tab !== tab) document.querySelector(`.tabs [data-tab="${g.tab}"]`)?.classList.add('nudge');
  if (!done && g.tab === 'daily') $('daily-btn').classList.add('nudge');
  else $('daily-btn').classList.remove('nudge');
}

/** Pontinho nas abas quando há algo útil para fazer lá. */
function paintTabDots() {
  const s = ctrl.state;
  const canTrain = s.recruited.some((id) => !atLevelCap(s, id) && s.gold >= BALANCE.xp.trainCost(s.heroes[id]?.level ?? 1));
  const canCraft = RECIPES.some((r) => s.blueprints.includes(r.id) && checkCraft(s, r).ok);
  document.querySelector('.tabs [data-tab="team"]')?.classList.toggle('dot', canTrain);
  document.querySelector('.tabs [data-tab="synth"]')?.classList.toggle('dot', canCraft);
}

function rerender() {
  refreshHud();
  renderPanel(panel, tab, {
    get state() {
      return ctrl.state;
    },
    act,
    rerender,
    startBunker: (id) => void startBunker(id),
    bunkerRunning: () => !!bunker,
  });
}

// O painel só se redesenha quando algo visível mudou, e nunca a meio de um toque.
let dirty = false;
let lastSig = '';
let touchBusyUntil = 0;
panel.addEventListener('pointerdown', () => (touchBusyUntil = Infinity));
for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
  panel.addEventListener(ev, () => (touchBusyUntil = performance.now() + 500));

function panelSignature(): string {
  const s = ctrl.state;
  if (tab === 'team') {
    return JSON.stringify([
      s.teamIds,
      s.equipment,
      s.items.length,
      Object.entries(s.heroes).map(([id, h]) => [id, h.level, Math.floor((h.xp / BALANCE.xp.toNext(h.level)) * 10), s.gold >= BALANCE.xp.trainCost(h.level)]),
    ]);
  }
  if (tab === 'materials') return JSON.stringify([s.materials, Math.floor(Math.log10(s.gold + 1) * 4)]);
  return '';
}

setInterval(() => {
  if (!dirty || performance.now() < touchBusyUntil) return;
  dirty = false;
  const sig = panelSignature();
  if (sig && sig !== lastSig) {
    lastSig = sig;
    rerender();
  } else refreshHud();
}, 1000);

document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    tab = b.dataset.tab as Tab;
    rerender();
  }),
);

$('goal-bar').addEventListener('click', async () => {
  const g = currentGoal(ctrl.state);
  if (!g) return;
  if (g.done(ctrl.state)) {
    const r = await act({ type: 'claimGoal' });
    if (r) {
      sfx.coin();
      toast(`🎯 Objetivo concluído! ${rewardText(g.reward)}`);
    }
    return;
  }
  if (g.tab === 'daily') showDaily({ state: () => ctrl.state, act, onChange: rerender });
  else if (g.tab) (document.querySelector(`.tabs [data-tab="${g.tab}"]`) as HTMLButtonElement | null)?.click();
});
$('skip-btn').addEventListener('click', finishBunker);
$('boss-btn').addEventListener('click', () => void act({ type: 'challengeBoss' }));
$('net-btn').addEventListener('click', () => void showAccount(ctrl));
unlockAudio();
const soundBtn = $('sound-btn');
const paintSound = () => (soundBtn.textContent = isMuted() ? '🔇' : '🔊');
paintSound();
soundBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  paintSound();
  sfx.click();
});
$('daily-btn').addEventListener('click', () =>
  showDaily({ state: () => ctrl.state, act, onChange: rerender }),
);

// ───────── Cena ─────────

function step(deltaMs: number): BattleEvent[] {
  if (bunker) {
    // Reprodução do Bunker: a luta normal continua (no servidor e aqui, em silêncio).
    bunker.battle.tick(deltaMs / 1000);
    const ev = bunker.battle.drainEvents();
    if (bunker.battle.finished && !bunker.ending) {
      bunker.ending = true;
      setTimeout(finishBunker, 1200);
    }
    if (ev.length) refreshHud();
    ctrl.frame(() => {});
    return ev;
  }
  const collected: BattleEvent[] = [];
  ctrl.frame((ev) => collected.push(...ev));
  if (collected.some((e) => e.type === 'kill')) {
    checkNewBlueprints();
    checkNewChests();
  }
  if (collected.length) {
    refreshHud();
    if (collected.some((e) => e.type === 'kill')) dirty = true;
  }
  return collected;
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1c1a26',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: 360, height: 180 },
  scene: new BattleScene({
    step,
    getBattle: () => bunker?.battle ?? ctrl.session.battle,
    battleKey: () => (bunker ? `bunker:${bunker.result.seed}` : ctrl.session.battleKey),
    isBunker: () => !!bunker,
  }),
});

// ───────── Arranque ─────────

ctrl.onModeChange = refreshHud;
ctrl.onResync = () => {
  dirty = true;
  if (knownBlueprints < 0) knownBlueprints = ctrl.state.blueprints.length;
  knownChests = totalChests(ctrl.state.chests);
  knownHero = ctrl.state.heroChests;
  knownRecipe = ctrl.state.recipeChests;
};
ctrl.onOffline = (summary) => {
  openModal(offlineSummaryHtml(summary), (box) => {
    box.querySelector('#close-offline')?.addEventListener('click', () => {
      closeModal();
      rerender();
    });
  });
};

// Voltou de um link de email (confirmou a conta / entrou noutro aparelho)
supabase.auth.onAuthStateChange((event) => {
  if (event === 'USER_UPDATED') toast('✅ Conta guardada com email!');
});

rerender();
void ctrl.start().then(rerender);
setupPwa();
