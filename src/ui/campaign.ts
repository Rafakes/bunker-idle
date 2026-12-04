/** Campanha na interface: mapa dos capítulos, cenas de capítulo, vitória e diários. */
import { CAMPAIGN_END, CHAPTERS, campaignWon, chapterOf, chaptersDone, ZONES_PER_CHAPTER } from '../data/campaign';
import { chapterReward } from '../core/campaign';
import type { GameState } from '../core/state';
import { closeModal, fmt, openModal } from './common';
import { icon } from '../art/icons';

const SEEN_KEY = 'bunker-idle-campaign';

/** Texto curto do capítulo para o topo da batalha. */
export function chapterLabel(state: GameState) {
  if (state.zone > CAMPAIGN_END) return '♾️ Modo infinito';
  const ch = chapterOf(state.zone);
  return `${ch.icon} Cap. ${ch.n} · ${ch.name}`;
}

function rewardLine(n: number) {
  const r = chapterReward(n);
  return `${icon('coin', 14)} ${fmt(r.gold)} ${r.ouro ? ' · baú de ouro' : ''}${r.recipeChests ? ' · baú de receitas' : ''}${r.heroChests ? ' · baú de herói' : ''}`;
}

/** Mapa: os 6 capítulos, o atual em destaque, diários achados. */
export function openCampaignMap(state: GameState) {
  const done = chaptersDone(state.maxZone);
  const lore = state.lore ?? [];
  const rows = CHAPTERS.map((ch) => {
    const status = ch.n <= done ? 'done' : ch.n === done + 1 ? 'now' : 'locked';
    const inCh = Math.min(ZONES_PER_CHAPTER, Math.max(0, state.maxZone - ch.first + 1));
    const pct = status === 'done' ? 100 : status === 'now' ? Math.round(((inCh - 1) / ZONES_PER_CHAPTER) * 100) : 0;
    return `<button class="chap ${status}" data-chap="${ch.n}" ${status === 'locked' ? 'disabled' : ''}>
      <span class="chap-icon">${status === 'locked' ? icon('lock', 22) : ch.icon}</span>
      <span class="chap-body">
        <b>Cap. ${ch.n} · ${status === 'locked' ? '???' : ch.name}</b>
        <small>Zonas ${ch.first}–${ch.last} · Chefe: ${status === 'locked' ? '???' : ch.boss} ${status === 'done' ? '✅' : ''}</small>
        <small>${lore.includes(ch.n) ? '📜 Diário achado' : status === 'locked' ? '' : '📜 Diário: limpe as 6 salas de um Bunker'}</small>
        ${status === 'now' ? `<span class="chap-bar"><i style="width:${pct}%"></i></span>` : ''}
      </span>
    </button>`;
  }).join('');
  openModal(
    `<h2>🗺️ Rumo à Base Militar</h2>
     <p class="why">💡 <b>Objetivo:</b> atravessar 6 capítulos e derrotar o <b>Paciente Zero</b> na zona ${CAMPAIGN_END}. Travou num chefe? Promova ★, melhore itens ou <b>evacue</b> e volte mais forte.</p>
     ${campaignWon(state.maxZone) ? '<p class="win-line">🏆 Campanha vencida! Agora é modo infinito.</p>' : ''}
     <div class="chap-list">${rows}</div>
     <button data-close class="wide">Fechar</button>`,
    (box) => box.querySelectorAll<HTMLButtonElement>('[data-chap]').forEach((b) =>
      b.addEventListener('click', () => openChapterStory(state, Number(b.dataset.chap))),
    ),
  );
}

function openChapterStory(state: GameState, n: number) {
  const ch = CHAPTERS[n - 1];
  const done = n <= chaptersDone(state.maxZone);
  const found = (state.lore ?? []).includes(n);
  openModal(
    `<h2>${ch.icon} Cap. ${n} · ${ch.name}</h2>
     <p class="story">${ch.intro}</p>
     ${done ? `<p class="story">${ch.outro}</p>` : `<p class="muted small">Chefe do capítulo: <b>${ch.boss}</b> (zona ${ch.last}). Prêmio: ${rewardLine(n)}</p>`}
     ${found ? `<p class="story lore">📜 ${ch.lore}</p>` : ''}
     <button id="chap-back" class="wide">Voltar ao mapa</button>`,
    (box) => box.querySelector('#chap-back')?.addEventListener('click', () => openCampaignMap(state)),
  );
}

/** Cenas automáticas: apresentação da campanha (1ª vez), capítulo vencido e vitória final. */
export function checkCampaignScenes(state: GameState) {
  const modal = document.getElementById('modal');
  if (!modal || !modal.hidden || !state.recruited.length) return;
  const done = chaptersDone(state.maxZone);
  const raw = localStorage.getItem(SEEN_KEY);
  const seen = raw === null ? -1 : Number(raw);
  if (seen >= done) return;
  localStorage.setItem(SEEN_KEY, String(done));

  if (seen < 0) {
    // Primeira vez (inclui quem já jogava antes da campanha existir)
    const ch = chapterOf(state.zone);
    openModal(
      `<h2>📻 Rumo à Base Militar</h2>
       <p class="story">${CHAPTERS[0].intro}</p>
       <p class="why">💡 <b>Seu objetivo:</b> atravessar <b>6 capítulos</b> e derrotar o <b>Paciente Zero</b> na zona ${CAMPAIGN_END}. Cada capítulo termina num chefe com prêmio grande.</p>
       ${done > 0 ? `<p class="muted small">Você já venceu ${done} capítulo${done > 1 ? 's' : ''}. Agora: <b>${ch.icon} ${ch.name}</b>.</p>` : ''}
       <div class="row2"><button id="scene-map">🗺️ Ver mapa</button><button data-close class="gold">Vamos!</button></div>`,
      (box) => box.querySelector('#scene-map')?.addEventListener('click', () => openCampaignMap(state)),
    );
    return;
  }

  const ch = CHAPTERS[done - 1];
  if (campaignWon(state.maxZone)) {
    openModal(
      `<div class="victory"><span>🚁</span><h2>VITÓRIA!</h2></div>
       <p class="story">${ch.outro}</p>
       <p class="muted small">Prêmio: ${rewardLine(done)}</p>
       <p class="why">💡 O jogo continua no <b>modo infinito</b>: zonas sem fim e medalhas para quem evacuar mais longe.</p>
       <button data-close class="gold wide">Continuar</button>`,
    );
    return;
  }
  const next = CHAPTERS[done];
  openModal(
    `<h2>${ch.icon} Capítulo ${ch.n} vencido!</h2>
     <p class="story">${ch.outro}</p>
     <p class="muted small">Prêmio: ${rewardLine(done)}</p>
     <h3>${next.icon} Cap. ${next.n} · ${next.name}</h3>
     <p class="story">${next.intro}</p>
     <div class="row2"><button id="scene-map">🗺️ Mapa</button><button data-close class="gold">Seguir</button></div>`,
    (box) => box.querySelector('#scene-map')?.addEventListener('click', () => openCampaignMap(state)),
  );
}

/** Diário achado no Bunker. */
export function showLore(n: number, onClose?: () => void) {
  const ch = CHAPTERS[n - 1];
  openModal(
    `<h2>📜 Diário encontrado</h2>
     <p class="muted small">${ch.icon} Cap. ${n} · ${ch.name}</p>
     <p class="story lore">${ch.lore}</p>
     <button id="lore-ok" class="gold wide">Guardar no mapa</button>`,
    (box) => box.querySelector('#lore-ok')?.addEventListener('click', () => {
      closeModal();
      onClose?.();
    }),
  );
}
