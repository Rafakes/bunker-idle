import * as Phaser from 'phaser';
import './style.css';
import { BattleScene } from './game/BattleScene';
import { teamPower, type Battle } from './core/combat';
import { bunkerType, createBunkerBattle, enterBunker, TOTAL_ROOMS, type BunkerResult, type BunkerTypeId } from './core/bunker';
import { showChest } from './ui/chest';
import { setupPwa } from './ui/pwa';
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

/** Bunker em curso: o resultado já foi calculado e entregue; a luta é só a reprodução visual. */
let bunker: { result: BunkerResult; battle: Battle; done: boolean; ending: boolean } | null = null;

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

function startBunker(id: BunkerTypeId) {
  if (bunker) return;
  let result: BunkerResult;
  try {
    result = enterBunker(state, id, rng);
  } catch {
    return;
  }
  save(state); // prêmios já são seus, mesmo que feche o jogo agora
  bunker = { result, battle: createBunkerBattle(state, result.seed, result.zone), done: false, ending: false };
  rerender();
}

function finishBunker() {
  if (!bunker || bunker.done) return;
  bunker.done = true;
  const { result } = bunker;
  showChest(result, () => {
    bunker = null;
    rebuildBattle(); // a equipe pode ter itens novos
    rerender();
  });
}

function refreshHud() {
  $('skip-btn').hidden = !bunker || bunker.done;
  if (bunker) {
    const t = bunkerType(bunker.result.typeId);
    const room = Math.min(bunker.battle.room, TOTAL_ROOMS);
    $('zone-label').textContent = `${t.icon} ${t.name} · ${room === TOTAL_ROOMS ? 'CHEFE' : `Sala ${room}/${TOTAL_ROOMS - 1}`}`;
    $('boss-btn').hidden = true;
  }
  // Durante o Bunker, o ouro do baú só aparece quando você o abre.
  const pendingGold = bunker ? bunker.result.rewards.gold : 0;
  $('gold').textContent = `🪙 ${(state.gold - pendingGold).toLocaleString('pt-BR')}`;
  $('credits').textContent = `💠 ${state.credits}`;
  $('keys').textContent = `🗝️ ${state.bunkerKeys}`;
  $('power').textContent = `⚡ ${teamPower(teamWithLevels(state)).toLocaleString('pt-BR')}`;
  if (bunker) return;
  const waveLabel = state.wave === BALANCE.wavesPerZone ? 'CHEFE' : `Onda ${state.wave}/${BALANCE.wavesPerZone - 1}`;
  $('zone-label').textContent = `Zona ${state.zone} · ${waveLabel}${state.farmMode ? ' · farmando' : ''}`;
  $('boss-btn').hidden = !state.farmMode;
}

function rerender() {
  refreshHud();
  renderPanel(panel, tab, { state, rng, rerender, rebuildBattle, startBunker, bunkerRunning: () => !!bunker });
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

$('skip-btn').addEventListener('click', finishBunker);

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
    getBattle: () => bunker?.battle ?? battle,
    isBunker: () => !!bunker,
    onEvents: (events) => {
      if (bunker) {
        // Reprodução do Bunker: os prêmios já foram entregues, só acompanha a luta.
        if (bunker.battle.finished && !bunker.ending) {
          bunker.ending = true;
          setTimeout(finishBunker, 1200);
        }
        if (events.length) refreshHud();
        return;
      }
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
setupPwa();
