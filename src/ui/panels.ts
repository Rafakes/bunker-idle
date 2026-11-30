import { BALANCE } from '../data/balance';
import { materialById } from '../data/materials';
import type { ItemSlot } from '../data/types';
import { runBunker } from '../core/bunker';
import type { Rng } from '../core/rng';
import { canEnterBunker, team, todayKey, type GameState } from '../core/state';
import { synthesize } from '../core/synthesis';

export type Tab = 'team' | 'materials' | 'synth' | 'bunker';

const PROF_LABEL: Record<string, string> = {
  mecanico: 'Mecânico', costureiro: 'Costureiro', farmaceutico: 'Farmacêutico',
  eletricista: 'Eletricista', ocultista: 'Ocultista', saqueador: 'Saqueador',
};

export function renderPanel(el: HTMLElement, tab: Tab, state: GameState, rng: Rng, rerender: () => void) {
  if (tab === 'team') {
    el.innerHTML = `<div class="cards">${team(state)
      .map(
        (h) => `<div class="card r-${h.rarity}">
          <b>${h.name}</b><small>${h.heroClass} · ${h.element}</small>
          <span>🔧 ${PROF_LABEL[h.profession]}</span><span>✨ ${h.skill}</span>
          <span>⚔️ ${h.baseAtk} · ❤️ ${h.baseHp}</span></div>`,
      )
      .join('')}</div>`;
    return;
  }

  if (tab === 'materials') {
    const rows = Object.entries(state.materials)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => `<li><span>${materialById(id)?.name ?? id} <small>T${materialById(id)?.tier}</small></span><b>${n}</b></li>`);
    el.innerHTML = rows.length ? `<ul class="list">${rows.join('')}</ul>` : '<p class="muted">Ainda sem materiais. Deixe os heróis lutarem!</p>';
    return;
  }

  if (tab === 'synth') {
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
    return;
  }

  // bunker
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
