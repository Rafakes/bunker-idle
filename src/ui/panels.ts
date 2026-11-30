import { BALANCE } from '../data/balance';
import { HEROES } from '../data/heroes';
import { materialById } from '../data/materials';
import type { ItemSlot } from '../data/types';
import { runBunker } from '../core/bunker';
import { heroStats } from '../core/combat';
import type { Rng } from '../core/rng';
import { canEnterBunker, todayKey, toggleTeamMember, trainCost, trainHero, TEAM_SIZE, type GameState } from '../core/state';
import { synthesize } from '../core/synthesis';

export type Tab = 'team' | 'materials' | 'synth' | 'bunker';

export interface PanelCtx {
  state: GameState;
  rng: Rng;
  rerender: () => void;
  rebuildBattle: () => void;
}

const PROF_LABEL: Record<string, string> = {
  mecanico: 'Mecânico', costureiro: 'Costureiro', farmaceutico: 'Farmacêutico',
  eletricista: 'Eletricista', ocultista: 'Ocultista', saqueador: 'Saqueador',
};
const CLASS_LABEL: Record<string, string> = {
  guarda: 'Guarda', atirador: 'Atirador', incendiario: 'Incendiário',
  medico: 'Médico', engenheiro: 'Engenheiro', batedor: 'Batedor',
};
const ELEMENT_ICON: Record<string, string> = { fogo: '🔥', gelo: '❄️', toxico: '☣️', eletrico: '⚡', sombra: '🌑' };

export function renderPanel(el: HTMLElement, tab: Tab, ctx: PanelCtx) {
  ({ team: renderTeam, materials: renderMaterials, synth: renderSynth, bunker: renderBunker })[tab](el, ctx);
}

function renderTeam(el: HTMLElement, { state, rerender, rebuildBattle }: PanelCtx) {
  const sorted = [...HEROES].sort((a, b) => Number(state.teamIds.includes(b.id)) - Number(state.teamIds.includes(a.id)));
  el.innerHTML = `
    <p class="muted">Equipe: ${state.teamIds.length}/${TEAM_SIZE} · toque em "Equipe" para trocar</p>
    <div class="cards">${sorted
      .map((h) => {
        const p = state.heroes[h.id] ?? { level: 1, xp: 0 };
        const st = heroStats(h, p.level);
        const inTeam = state.teamIds.includes(h.id);
        const cost = trainCost(state, h.id);
        const xpPct = Math.round((p.xp / BALANCE.xp.toNext(p.level)) * 100);
        return `<div class="card r-${h.rarity} ${inTeam ? '' : 'bench'}">
          <b>${h.name} <small>Nv. ${p.level}</small></b>
          <small>${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} ${h.element}</small>
          <span>🔧 ${PROF_LABEL[h.profession]}</span>
          <span>✨ ${h.skill}</span>
          <span>⚔️ ${st.atk} · ❤️ ${st.maxHp}</span>
          <div class="xp"><i style="width:${xpPct}%"></i></div>
          <div class="row2">
            <button data-train="${h.id}" ${state.gold < cost ? 'disabled' : ''}>Treinar 🪙${cost.toLocaleString('pt-BR')}</button>
            <button data-toggle="${h.id}" class="${inTeam ? 'active' : ''}">${inTeam ? '✓ Equipe' : '+ Equipe'}</button>
          </div>
        </div>`;
      })
      .join('')}</div>`;

  el.querySelectorAll<HTMLButtonElement>('[data-train]').forEach((b) =>
    b.addEventListener('click', () => {
      if (trainHero(state, b.dataset.train!)) {
        rebuildBattle();
        rerender();
      }
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((b) =>
    b.addEventListener('click', () => {
      if (toggleTeamMember(state, b.dataset.toggle!)) {
        rebuildBattle();
        rerender();
      }
    }),
  );
}

function renderMaterials(el: HTMLElement, { state }: PanelCtx) {
  const rows = Object.entries(state.materials)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `<li><span>${materialById(id)?.name ?? id} <small>T${materialById(id)?.tier}</small></span><b>${n}</b></li>`);
  el.innerHTML = rows.length ? `<ul class="list">${rows.join('')}</ul>` : '<p class="muted">Ainda sem materiais. Deixe os heróis lutarem!</p>';
}

function renderSynth(el: HTMLElement, { state, rng, rerender }: PanelCtx) {
  const need = BALANCE.synth.materialsRequired;
  const total = Object.values(state.materials).reduce((s, n) => s + n, 0);
  const last = state.items[state.items.length - 1];
  el.innerHTML = `
    <p>Use ${need} materiais (os que você tem mais) → item aleatório.</p>
    <div class="row">${(['arma', 'armadura', 'acessorio', 'ferramenta'] as ItemSlot[])
      .map((s) => `<button data-slot="${s}" ${total < need ? 'disabled' : ''}>${s}</button>`)
      .join('')}</div>
    <p class="muted">Épico garantido em ${BALANCE.synth.pityEpicAfter - state.pity} sínteses · Itens: ${state.items.length}</p>
    ${last ? `<div class="card r-${last.rarity}"><b>Último: ${last.slot} (${last.rarity})</b><small>Nv. ${last.level}</small><span>${JSON.stringify(last.stats)}</span></div>` : ''}`;
  el.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) =>
    b.addEventListener('click', () => {
      const picked = pickMaterials(state, need);
      const res = synthesize(b.dataset.slot as ItemSlot, picked, state.pity, rng);
      picked.forEach((id) => (state.materials[id] -= 1));
      state.items.push(res.item);
      state.pity = res.pityCounter;
      rerender();
    }),
  );
}

function renderBunker(el: HTMLElement, { state, rng, rerender }: PanelCtx) {
  const free = state.lastBunkerDay !== todayKey();
  el.innerHTML = `
    <p>Entrada grátis hoje: <b>${free ? 'disponível' : 'usada'}</b> · Chaves: <b>${state.bunkerKeys}</b></p>
    <button id="enter-bunker" ${canEnterBunker(state) ? '' : 'disabled'}>Entrar no Bunker</button>
    <div id="bunker-result"></div>`;
  el.querySelector('#enter-bunker')?.addEventListener('click', () => {
    const r = runBunker(state, rng);
    rerender();
    const mats = Object.entries(r.materials).map(([id, n]) => `${materialById(id)?.name} ×${n}`).join(', ');
    el.querySelector('#bunker-result')!.innerHTML = `<p>Salas: ${r.roomsCleared}/6 · 🪙 ${r.gold}<br>${mats}</p>`;
  });
}

function pickMaterials(state: GameState, n: number): string[] {
  const pool = Object.entries(state.materials).flatMap(([id, c]) => Array(Math.max(0, c)).fill(id) as string[]);
  pool.sort((a, b) => (state.materials[b] ?? 0) - (state.materials[a] ?? 0));
  return pool.slice(0, n);
}

/** Resumo dos ganhos offline. */
export function offlineSummaryHtml(r: {
  seconds: number; kills: number; gold: number; keys: number; materials: Record<string, number>; leveled: string[];
}) {
  const h = Math.floor(r.seconds / 3600);
  const m = Math.round((r.seconds % 3600) / 60);
  const mats = Object.entries(r.materials)
    .map(([id, n]) => `<li><span>${materialById(id)?.name ?? id}</span><b>+${n}</b></li>`)
    .join('');
  const names = r.leveled.map((id) => HEROES.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  return `
    <h2>Enquanto você estava fora</h2>
    <p class="muted">${h > 0 ? `${h}h ` : ''}${m}min · limite ${BALANCE.offlineMaxHours}h</p>
    <ul class="list">
      <li><span>🧟 Zumbis abatidos</span><b>${r.kills.toLocaleString('pt-BR')}</b></li>
      <li><span>🪙 Ouro</span><b>+${r.gold.toLocaleString('pt-BR')}</b></li>
      ${r.keys > 0 ? `<li><span>🗝️ Chave de Bunker</span><b>+${r.keys}</b></li>` : ''}
      ${mats}
    </ul>
    ${names ? `<p>⬆️ Subiram de nível: ${names}</p>` : ''}
    <button id="close-offline">Coletar</button>`;
}
