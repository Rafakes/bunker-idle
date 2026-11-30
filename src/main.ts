import * as Phaser from 'phaser';
import './style.css';
import { BattleScene } from './game/BattleScene';
import { teamPower, type Battle } from './core/combat';
import { createRng } from './core/rng';
import {
  challengeBoss, createBattle, load, offlineProgress, onKill, onTeamWiped, onWaveCleared, save, teamWithLevels,
} from './core/state';
import { BALANCE } from './data/balance';
import { offlineSummaryHtml, renderPanel, type Tab } from './ui/panels';

const state = load();
const rng = createRng(state.seed ^ Date.now());
let tab: Tab = 'team';
let battle: Battle = createBattle(state, rng);

const $ = (id: string) => document.getElementById(id)!;
const panel = $('panel');

function rebuildBattle() {
  battle = createBattle(state, rng);
}

/** Subiu de nível: atualiza os atributos sem interromper a luta. */
function refreshHeroStats() {
  const fresh = createBattle(state, rng);
  battle.heroes.forEach((h, i) => {
    const f = fresh.heroes[i];
    if (!f) return;
    const pct = h.hp / h.maxHp;
    Object.assign(h, { level: f.level, maxHp: f.maxHp, atk: f.atk, hp: h.alive ? f.maxHp * pct : 0 });
  });
}

function refreshHud() {
  $('gold').textContent = `🪙 ${state.gold.toLocaleString('pt-BR')}`;
  $('credits').textContent = `💠 ${state.credits}`;
  $('keys').textContent = `🗝️ ${state.bunkerKeys}`;
  const waveLabel = state.wave === BALANCE.wavesPerZone ? 'CHEFE' : `Onda ${state.wave}/${BALANCE.wavesPerZone - 1}`;
  $('zone-label').textContent = `Zona ${state.zone} · ${waveLabel}${state.farmMode ? ' · farmando' : ''}`;
  $('power').textContent = `⚡ ${teamPower(teamWithLevels(state)).toLocaleString('pt-BR')}`;
  $('boss-btn').hidden = !state.farmMode;
}

function rerender() {
  refreshHud();
  renderPanel(panel, tab, { state, rng, rerender, rebuildBattle });
}

// O painel atualiza no máximo 1x/segundo, para não "roubar" toques.
let dirty = false;
setInterval(() => {
  if (dirty && (tab === 'materials' || tab === 'team')) rerender();
  dirty = false;
}, 1000);

document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    tab = b.dataset.tab as Tab;
    rerender();
  }),
);

$('boss-btn').addEventListener('click', () => {
  challengeBoss(state);
  battle.setWave(state.zone, state.wave);
  refreshHud();
});

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1c1a26',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: 360, height: 180 },
  scene: new BattleScene({
    getBattle: () => battle,
    onEvents: (events) => {
      for (const e of events) {
        if (e.type === 'kill') {
          const { leveled } = onKill(state, e.kind, rng);
          if (leveled.length) refreshHeroStats();
          dirty = true;
        } else if (e.type === 'waveCleared') {
          onWaveCleared(state, e.wasBoss);
          battle.setWave(state.zone, state.wave);
        } else if (e.type === 'teamWiped') {
          onTeamWiped(state, e.wasBoss);
          battle.zone = state.zone;
          battle.wave = state.wave; // a nova onda nasce quando a equipe reviver
        }
      }
      if (events.length) refreshHud();
    },
  }),
});

// Ganhos offline
const offline = offlineProgress(state);
if (offline && offline.kills > 0) {
  const modal = $('modal');
  modal.querySelector('.modal-box')!.innerHTML = offlineSummaryHtml(offline);
  modal.hidden = false;
  modal.querySelector('#close-offline')!.addEventListener('click', () => {
    modal.hidden = true;
    rebuildBattle();
    rerender();
  });
}

setInterval(() => save(state), 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(state);
});
rerender();
