import * as Phaser from 'phaser';
import './style.css';
import { BattleScene } from './game/BattleScene';
import { createRng } from './core/rng';
import { killsPerSecond, load, offlineProgress, processKills, save, team } from './core/state';
import { renderPanel, type Tab } from './ui/panels';

const state = load();
const rng = createRng(state.seed ^ Date.now());
let tab: Tab = 'team';

// Ganhos enquanto estava fora
const offline = offlineProgress(state);
if (offline.kills > 0) {
  const min = Math.round(offline.seconds / 60);
  setTimeout(() => alert(`Enquanto você estava fora (${min} min): ${offline.kills} zumbis, 🪙 ${offline.loot?.gold ?? 0}`), 300);
}

const $ = (id: string) => document.getElementById(id)!;
const panel = $('panel');

function refreshHud() {
  $('gold').textContent = `🪙 ${state.gold.toLocaleString('pt-BR')}`;
  $('credits').textContent = `💠 ${state.credits}`;
  $('keys').textContent = `🗝️ ${state.bunkerKeys}`;
  $('zone-label').textContent = `Zona ${state.zone} · Onda ${state.wave}`;
}

function rerender() {
  refreshHud();
  renderPanel(panel, tab, state, rng, rerender);
}

document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    tab = b.dataset.tab as Tab;
    rerender();
  }),
);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1c1a26',
  pixelArt: true,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: 360, height: 180 },
  scene: new BattleScene({
    getHeroElements: () => team(state).map((h) => h.element),
    getKillsPerSecond: () => killsPerSecond(state),
    onKill: () => {
      processKills(state, 1, rng);
      refreshHud();
      if (tab === 'materials') rerender();
    },
  }),
});

setInterval(() => save(state), 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(state);
});
rerender();
