import { currentGoal, rewardText } from './core/goals';
import { checkCraft } from './core/synthesis';
import { isWeakRecipe, RECIPES } from './data/recipes';
import { atLevelCap, todayKey } from './core/state';
import { canPromote } from './core/roster';
import { albumReady } from './core/album';
import * as Phaser from 'phaser';
import './style.css';
import { BattleScene } from './game/BattleScene';
import { GameController } from './game/controller';
import { type Battle, type BattleEvent } from './core/combat';
import { bunkerType, createBunkerBattle, hasBunkerPower, TOTAL_ROOMS, type BunkerResult, type BunkerTypeId } from './core/bunker';
import { BUILDINGS, canBuild, goldCap } from './core/camp';
import type { Action } from './core/actions';
import { groupPower } from './core/state';
import { BALANCE } from './data/balance';
import { showChest } from './ui/chest';
import { setupPwa } from './ui/pwa';
import { showAccount, toast } from './ui/account';
import { openModal, closeModal } from './ui/common';
import { offlineSummaryHtml, renderPanel, setForgeSub, type Tab } from './ui/panels';
import { icon } from './art/icons';
import { chapterLabel, checkCampaignScenes, openCampaignMap, showLore } from './ui/campaign';
import '@fontsource/pixelify-sans/500.css';
import '@fontsource/pixelify-sans/700.css';
import { supabase } from './net/api';
import { logTab, logUi, startUiLog } from './net/uiLog';
import { recipeById } from './data/recipes';
import { pendingCount, totalChests } from './core/progress';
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
  const b = document.querySelector<HTMLElement>('.tabs [data-tab="chests"]')!;
  b.classList.remove('pop');
  void b.offsetWidth;
  b.classList.add('pop');
}
function checkNewChests() {
  const st = ctrl.state;
  const n = totalChests(st.chests);
  if (knownHero >= 0 && st.heroChests > knownHero) {
    toast('🧑‍🚀 Baú de Herói! Abra na aba Baús');
    sfx.chest();
    popDaily();
  } else if (knownRecipe >= 0 && st.recipeChests > knownRecipe) {
    toast('📜 Baú de Receitas! Abra na aba Baús');
    sfx.drop();
    popDaily();
  } else if (knownChests >= 0 && n > knownChests) {
    toast('🎁 Caiu um baú! Abra na aba Baús');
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
    logUi('fail', `${action.type}:${out.error}`);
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
  const lore = bunker.result.rewards.lore;
  showChest(bunker.result, () => {
    bunker = null;
    rerender();
    if (lore) showLore(lore);
  });
}

// ───────── Interface ─────────

function refreshHud() {
  const state = ctrl.state;
  checkStarter();
  $('skip-btn').hidden = !bunker || bunker.done;
  // Durante o Bunker, o ouro do baú só aparece quando você o abre.
  const pendingGold = bunker && !bunker.done ? bunker.result.rewards.gold : 0;
  // Ouro com o limite do Armazém: fica vermelho quando está cheio (o que entrar se perde).
  const cap = goldCap(state);
  const gold = state.gold - pendingGold;
  const goldEl = $('gold');
  goldEl.innerHTML = `${icon('coin', 18)}<b>${fmtShort(gold)}</b><small class="cap">/${fmtShort(cap)}</small><i class="cap-bar"><i style="width:${Math.min(100, (gold / cap) * 100)}%"></i></i>`;
  goldEl.classList.toggle('full', gold >= cap * 0.98);
  goldEl.title = gold >= cap * 0.98 ? 'Armazém cheio — gaste ou suba o Armazém' : `Armazém guarda até ${cap.toLocaleString('pt-BR')}`;
  $('credits').innerHTML = `${icon('gem', 18)}<b>${state.credits}</b>`;
  $('keys').innerHTML = `${icon('key', 18)}<b>${state.bunkerKeys}</b>`;
  $('power').innerHTML = `${icon('bolt', 16)}<b>${groupPower(state).toLocaleString('pt-BR')}</b><i class="pp-tag">PP</i>`;
  const net = $('net-btn');
  net.dataset.state = ctrl.mode === 'online' ? (ctrl.connectionLost ? 'lost' : 'on') : ctrl.mode === 'local' ? 'local' : 'wait';
  net.title = ctrl.mode === 'online' ? 'Online' : ctrl.mode === 'local' ? 'Offline (só neste aparelho)' : 'A ligar…';
  paintTabDots();
  if (bunker) {
    const t = bunkerType(bunker.result.typeId);
    const room = Math.min(bunker.battle.room, TOTAL_ROOMS);
    $('zone-label').textContent = `${t.icon} ${t.name}`;
    $('theme-label').textContent = room === TOTAL_ROOMS ? 'CHEFE!' : `Sala ${room}/${TOTAL_ROOMS - 1}`;
    paintPips(room, TOTAL_ROOMS);
    $('boss-btn').hidden = true;
    $('goal-bar').hidden = true;
    return;
  }
  $('zone-label').textContent = `Zona ${state.zone}`;
  $('theme-label').textContent = state.farmMode ? 'Treinando antes do chefe' : `${chapterLabel(state)} ›`;
  checkCampaignScenes(state);
  paintPips(state.wave, BALANCE.wavesPerZone);
  $('boss-btn').hidden = !state.farmMode;
  paintGoal();
}

const fmtShort = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')}M` : n >= 1e4 ? `${Math.floor(n / 1e3)}k` : Math.floor(n).toLocaleString('pt-BR'));

/** Ondas da zona: bolinhas + caveira do chefe no fim. */
let pipsSig = '';
function paintPips(current: number, total: number) {
  const sig = `${current}/${total}`;
  if (sig === pipsSig) return;
  pipsSig = sig;
  $('wave-pips').innerHTML = Array.from({ length: total }, (_, i) => {
    const n = i + 1;
    const cls = n < current ? 'done' : n === current ? 'now' : '';
    return n === total ? `<i class="boss ${cls}">${icon('skull', 14)}</i>` : `<i class="${cls}"></i>`;
  }).join('');
}

const GOAL_TAB: Record<string, Tab> = { team: 'team', synth: 'forge', bunker: 'bunker', daily: 'chests', camp: 'camp' };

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
    ? `<span class="g-ico">${icon('star', 26)}</span><b>${g.text}</b><span class="goal-claim">Pegar</span><small>${rewardText(g.reward)}</small>`
    : `<span class="g-ico">${icon('target', 26)}</span><b>${g.text}</b><span class="goal-reward">${rewardText(g.reward)}</span><small>${g.hint}</small>`;
  const t = g.tab ? GOAL_TAB[g.tab] : undefined;
  if (!done && t && t !== tab) document.querySelector(`.tabs [data-tab="${t}"]`)?.classList.add('nudge');
}

/** Contadores nas abas quando há algo útil para fazer lá. */
function paintTabDots() {
  const s = ctrl.state;
  const train = s.recruited.filter((id) => !atLevelCap(s, id) && s.gold >= BALANCE.xp.trainCost(s.heroes[id]?.level ?? 1)).length;
  const craft = RECIPES.filter((r) => s.blueprints.includes(r.id) && !isWeakRecipe(s.blueprints, r) && checkCraft(s, r).ok).length;
  const badge = (t: Tab, n: number) => {
    const el = document.querySelector<HTMLElement>(`.tabs [data-tab="${t}"] .t-badge`);
    if (!el) return;
    el.hidden = n <= 0;
    el.textContent = n > 9 ? '9+' : String(n);
  };
  const promo = s.recruited.filter((id) => canPromote(s, id)).length;
  badge('team', train + promo);
  document.querySelector('.tabs [data-tab="team"] .t-badge')?.classList.toggle('star', promo > 0);
  badge('forge', craft);
  badge('chests', pendingCount(s) + albumReady(s).length);
  badge('bunker', !bunker && (s.lastBunkerDay !== todayKey() || s.bunkerKeys > 0) && hasBunkerPower(s) ? 1 : 0);
  // Base: quantas construções dá para subir agora (ouro + materiais)
  badge('camp', BUILDINGS.filter((b) => canBuild(s, b)).length);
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
  if (tab === 'forge') return JSON.stringify([Object.keys(s.materials).length, s.items.length, RECIPES.filter((r) => s.blueprints.includes(r.id) && checkCraft(s, r).ok).length]);
  if (tab === 'chests') return JSON.stringify([s.chests, s.heroChests, s.recipeChests, s.daily?.missions.map((m) => [m.progress >= m.target, m.claimed])]);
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
    logTab(tab);
    sfx.click();
    rerender();
    $('panel').scrollTop = 0;
  }),
);

$('theme-label').addEventListener('click', () => {
  if (bunker) return;
  logUi('tap', 'campaign-map');
  openCampaignMap(ctrl.state);
});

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
  if (g.tab === 'synth') setForgeSub('synth');
  const t = g.tab ? GOAL_TAB[g.tab] : undefined;
  if (t) (document.querySelector(`.tabs [data-tab="${t}"]`) as HTMLButtonElement | null)?.click();
});
$('skip-btn').addEventListener('click', finishBunker);
$('boss-btn').innerHTML = `${icon('skull', 18)} Desafiar chefe`;
$('boss-btn').addEventListener('click', () => void act({ type: 'challengeBoss' }));
document.querySelectorAll<HTMLElement>('.t-ico').forEach((el) => {
  const name = el.dataset.ico!;
  el.innerHTML = name === 'chest' ? icon('chest', 26, ['#f5b82e', '#c47f12']) : icon(name, 26);
});
$('net-btn').addEventListener('click', () => void showAccount(ctrl));
unlockAudio();
const soundBtn = $('sound-btn');
const paintSound = () => (soundBtn.innerHTML = icon(isMuted() ? 'mute' : 'sound', 20));
paintSound();
soundBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  paintSound();
  sfx.click();
});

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
startUiLog();
logTab(tab);
void ctrl.start().then(rerender);
setupPwa();
