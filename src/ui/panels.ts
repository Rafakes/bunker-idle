import { BALANCE } from '../data/balance';
import { heroPortrait } from '../art/sprites';
import { HEROES } from '../data/heroes';
import { FAMILIES, MATERIALS, materialById } from '../data/materials';
import type { ItemSlot, Rarity } from '../data/types';
import { BUNKER_TYPES, BUNKER_ZONE_OFFSET, isUnlocked, TOTAL_ROOMS, type BunkerTypeId } from '../core/bunker';
import { heroStats } from '../core/combat';
import { autoEquip, dismantle, equip, equippedBy, findItem, heroBonus, itemScore, SLOT_ICON, SLOT_LABEL, SLOTS, STAT_LABEL, unequip } from '../core/items';
import type { Rng } from '../core/rng';
import { heroDef, todayKey, toggleTeamMember, trainCost, trainHero, TEAM_SIZE, type GameState } from '../core/state';
import { MAX_OPTIONAL, rarityChances, refine, refineCost, REFINE_INPUT, previewStats, synthesize } from '../core/synthesis';
import { CLASS_LABEL, closeModal, ELEMENT_ICON, FAMILY_LABEL, fmt, itemCard, openModal, PROF_LABEL, RARITY_LABEL } from './common';

export type Tab = 'team' | 'items' | 'materials' | 'synth' | 'bunker';

export interface PanelCtx {
  state: GameState;
  rng: Rng;
  rerender: () => void;
  /** Recria o combate (mudou equipe, nível ou itens). */
  rebuildBattle: () => void;
  /** Entra num Bunker (gasta entrada, mostra a luta e depois o baú). */
  startBunker: (id: BunkerTypeId) => void;
  bunkerRunning: () => boolean;
}

export function renderPanel(el: HTMLElement, tab: Tab, ctx: PanelCtx) {
  ({ team: renderTeam, items: renderItems, materials: renderMaterials, synth: renderSynth, bunker: renderBunker })[tab](el, ctx);
}

// ───────────────────────── Heróis ─────────────────────────

function renderTeam(el: HTMLElement, ctx: PanelCtx) {
  const { state, rerender, rebuildBattle } = ctx;
  const sorted = [...HEROES].sort((a, b) => Number(state.teamIds.includes(b.id)) - Number(state.teamIds.includes(a.id)));
  el.innerHTML = `
    <div class="panel-head">
      <p class="muted">Equipe: ${state.teamIds.length}/${TEAM_SIZE}</p>
      <button id="auto-equip" class="gold" ${state.items.length ? '' : 'disabled'}>✨ Melhores itens</button>
    </div>
    <div class="cards">${sorted
      .map((h) => {
        const p = state.heroes[h.id] ?? { level: 1, xp: 0 };
        const st = heroStats(h, p.level, heroBonus(state, h.id));
        const inTeam = state.teamIds.includes(h.id);
        const cost = trainCost(state, h.id);
        const xpPct = Math.round((p.xp / BALANCE.xp.toNext(p.level)) * 100);
        const slots = SLOTS.map((slot) => {
          const uid = state.equipment[h.id]?.[slot];
          const item = uid ? findItem(state, uid) : undefined;
          return `<button class="slot ${item ? `r-${item.rarity}` : 'empty'}" data-hero="${h.id}" data-slot="${slot}" aria-label="${SLOT_LABEL[slot]}">${SLOT_ICON[slot]}</button>`;
        }).join('');
        return `<div class="card r-${h.rarity} ${inTeam ? '' : 'bench'}">
          <div class="hero-head">
            <img class="portrait" src="${heroPortrait(h.id)}" alt="" width="40" height="42">
            <div><b>${h.name} <small>Nv. ${p.level}</small></b>
            <small>${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} ${h.element}</small></div>
          </div>
          <span>🔧 ${PROF_LABEL[h.profession]} · ✨ ${h.skill}</span>
          <span>⚔️ ${st.atk} · ❤️ ${fmt(st.maxHp)}${st.armor ? ` · 🛡️ ${Math.round(st.armor * 100)}%` : ''}</span>
          <div class="xp"><i style="width:${xpPct}%"></i></div>
          <div class="slots">${slots}</div>
          <div class="row2">
            <button data-train="${h.id}" ${state.gold < cost ? 'disabled' : ''}>Treinar 🪙${fmt(cost)}</button>
            <button data-toggle="${h.id}" class="${inTeam ? 'active' : ''}">${inTeam ? '✓ Equipe' : '+ Equipe'}</button>
          </div>
        </div>`;
      })
      .join('')}</div>`;

  el.querySelector('#auto-equip')?.addEventListener('click', () => {
    autoEquip(state, state.teamIds);
    rebuildBattle();
    rerender();
  });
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
  el.querySelectorAll<HTMLButtonElement>('.slot').forEach((b) =>
    b.addEventListener('click', () => openSlotPicker(ctx, b.dataset.hero!, b.dataset.slot as ItemSlot)),
  );
}

/** Modal para escolher o item de um slot de um herói. */
function openSlotPicker(ctx: PanelCtx, heroId: string, slot: ItemSlot) {
  const { state, rerender, rebuildBattle } = ctx;
  const current = state.equipment[heroId]?.[slot];
  const options = state.items.filter((i) => i.slot === slot).sort((a, b) => itemScore(b) - itemScore(a));
  const list = options
    .map((item) => {
      const owner = equippedBy(state, item.uid);
      const ownerName = owner ? heroDef(owner)?.name : '';
      const isCurrent = item.uid === current;
      return itemCard(
        item,
        ownerName ? `<small>Com: ${ownerName}</small>` : '',
        isCurrent ? `<button data-unequip>Remover</button>` : `<button class="gold" data-equip="${item.uid}">Equipar</button>`,
      );
    })
    .join('');
  openModal(
    `<h2>${SLOT_ICON[slot]} ${SLOT_LABEL[slot]} · ${heroDef(heroId)?.name}</h2>
     ${options.length ? `<div class="cards scroll">${list}</div>` : '<p class="muted">Nenhum item deste tipo. Faça um na Síntese!</p>'}
     <button data-close>Fechar</button>`,
    (box) => {
      box.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((b) =>
        b.addEventListener('click', () => {
          equip(state, heroId, b.dataset.equip!);
          rebuildBattle();
          closeModal();
          rerender();
        }),
      );
      box.querySelector('[data-unequip]')?.addEventListener('click', () => {
        unequip(state, heroId, slot);
        rebuildBattle();
        closeModal();
        rerender();
      });
    },
  );
}

// ───────────────────────── Itens ─────────────────────────

let itemFilter: ItemSlot | 'all' = 'all';
let confirmDismantle: string | null = null;

function renderItems(el: HTMLElement, ctx: PanelCtx) {
  const { state, rng, rerender, rebuildBattle } = ctx;
  const items = state.items
    .filter((i) => itemFilter === 'all' || i.slot === itemFilter)
    .sort((a, b) => itemScore(b) - itemScore(a));

  el.innerHTML = `
    <div class="chips">
      <button data-filter="all" class="${itemFilter === 'all' ? 'active' : ''}">Todos (${state.items.length})</button>
      ${SLOTS.map((s) => `<button data-filter="${s}" class="${itemFilter === s ? 'active' : ''}">${SLOT_ICON[s]}</button>`).join('')}
    </div>
    ${
      items.length
        ? `<div class="cards">${items
            .map((item) => {
              const owner = equippedBy(state, item.uid);
              const action = owner
                ? `<button disabled>Com ${heroDef(owner)?.name}</button>`
                : confirmDismantle === item.uid
                  ? `<button class="danger" data-dismantle="${item.uid}">Confirmar?</button>`
                  : `<button data-ask="${item.uid}">♻️ Desmontar</button>`;
              return itemCard(item, '', action);
            })
            .join('')}</div>`
        : '<p class="muted">Sem itens. Use a Síntese para criar.</p>'
    }`;

  el.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      itemFilter = b.dataset.filter as ItemSlot | 'all';
      rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-ask]').forEach((b) =>
    b.addEventListener('click', () => {
      confirmDismantle = b.dataset.ask!;
      rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-dismantle]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = dismantle(state, b.dataset.dismantle!, rng);
      confirmDismantle = null;
      if (r) {
        state.gold += r.gold;
        for (const [id, n] of Object.entries(r.materials)) state.materials[id] = (state.materials[id] ?? 0) + n;
        rebuildBattle();
      }
      rerender();
    }),
  );
}

// ───────────────────────── Materiais ─────────────────────────

function renderMaterials(el: HTMLElement, { state, rerender }: PanelCtx) {
  const groups = FAMILIES.map((fam) => {
    const rows = MATERIALS.filter((m) => m.family === fam && (state.materials[m.id] ?? 0) > 0).map((m) => {
      const n = state.materials[m.id];
      const canRefine = m.tier < 4 && n >= REFINE_INPUT && state.gold >= refineCost(m.tier);
      return `<li><span>${m.name} <small>T${m.tier}</small></span><b>${fmt(n)}</b>
        ${m.tier < 4 ? `<button class="mini" data-refine="${m.id}" ${canRefine ? '' : 'disabled'}>${REFINE_INPUT}→1 🪙${refineCost(m.tier)}</button>` : '<span class="mini"></span>'}</li>`;
    });
    return rows.length ? `<h3>${FAMILY_LABEL[fam]}</h3><ul class="list mats">${rows.join('')}</ul>` : '';
  }).join('');

  el.innerHTML = groups
    ? `<p class="muted">Refinar: ${REFINE_INPUT} iguais → 1 do tier seguinte.</p>${groups}`
    : '<p class="muted">Ainda sem materiais. Deixe os heróis lutarem!</p>';

  el.querySelectorAll<HTMLButtonElement>('[data-refine]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = refine(state.materials, b.dataset.refine!, state.gold);
      if (r) state.gold -= r.cost;
      rerender();
    }),
  );
}

// ───────────────────────── Síntese ─────────────────────────

const synthSel: { slot: ItemSlot; required: string[]; optional: string[] } = { slot: 'arma', required: [], optional: [] };
let lastSynth: string | null = null;

function available(state: GameState, id: string) {
  const used = [...synthSel.required, ...synthSel.optional].filter((x) => x === id).length;
  return (state.materials[id] ?? 0) - used;
}

/** Remove escolhas que já não existem no inventário (ex.: depois de refinar). */
function validateSelection(state: GameState) {
  for (const list of [synthSel.required, synthSel.optional]) {
    for (let i = list.length - 1; i >= 0; i--) if (available(state, list[i]) < 0) list.splice(i, 1);
  }
}

function renderSynth(el: HTMLElement, { state, rng, rerender }: PanelCtx) {
  validateSelection(state);
  const need = BALANCE.synth.materialsRequired;
  const chances = rarityChances(synthSel.optional);
  const preview = previewStats(synthSel.slot, synthSel.required);
  const chip = (id: string, i: number, kind: string) =>
    `<button class="mat-chip" data-remove="${kind}:${i}">${materialById(id)?.name} <small>T${materialById(id)?.tier}</small> ✕</button>`;
  const owned = MATERIALS.filter((m) => (state.materials[m.id] ?? 0) > 0);
  const last = lastSynth ? findItem(state, lastSynth) : undefined;

  el.innerHTML = `
    <div class="chips">${SLOTS.map((s) => `<button data-slot="${s}" class="${synthSel.slot === s ? 'active' : ''}">${SLOT_ICON[s]} ${SLOT_LABEL[s]}</button>`).join('')}</div>

    <h3>Obrigatórios ${synthSel.required.length}/${need} <button class="mini" id="auto-fill">Auto</button></h3>
    <div class="mat-chips">${synthSel.required.map((id, i) => chip(id, i, 'r')).join('') || '<small class="muted">Toque em "+" num material abaixo</small>'}</div>
    <h3>Opcionais ${synthSel.optional.length}/${MAX_OPTIONAL} <small class="muted">aumentam a raridade</small></h3>
    <div class="mat-chips">${synthSel.optional.map((id, i) => chip(id, i, 'o')).join('') || '<small class="muted">—</small>'}</div>

    <div class="odds">${(Object.entries(chances) as [Rarity, number][])
      .map(([r, p]) => `<span class="t-${r}">${RARITY_LABEL[r]} ${p < 1 ? p.toFixed(1) : p.toFixed(0)}%</span>`)
      .join('')}</div>
    ${preview ? `<p class="muted">Item Nv. ${preview.level} · principal ${STAT_LABEL[preview.primary]} · extra ${STAT_LABEL[preview.secondary]}</p>` : ''}
    <p class="muted">Épico garantido em ${BALANCE.synth.pityEpicAfter - state.pity} sínteses</p>
    <button id="do-synth" class="gold wide" ${synthSel.required.length === need ? '' : 'disabled'}>🧪 Sintetizar</button>
    ${last ? `<h3>Resultado</h3>${itemCard(last)}` : ''}

    <h3>Seus materiais</h3>
    <ul class="list mats">${owned
      .map((m) => {
        const left = available(state, m.id);
        return `<li><span>${m.name} <small>T${m.tier}</small></span><b>${left}</b>
          <span class="pair">
            <button class="mini" data-add="r:${m.id}" ${left > 0 && synthSel.required.length < need ? '' : 'disabled'}>+</button>
            <button class="mini" data-add="o:${m.id}" ${left > 0 && synthSel.optional.length < MAX_OPTIONAL ? '' : 'disabled'}>+ opc</button>
          </span></li>`;
      })
      .join('')}</ul>`;

  el.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) =>
    b.addEventListener('click', () => {
      synthSel.slot = b.dataset.slot as ItemSlot;
      rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) =>
    b.addEventListener('click', () => {
      const [kind, id] = b.dataset.add!.split(':');
      (kind === 'r' ? synthSel.required : synthSel.optional).push(id);
      rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) =>
    b.addEventListener('click', () => {
      const [kind, i] = b.dataset.remove!.split(':');
      (kind === 'r' ? synthSel.required : synthSel.optional).splice(Number(i), 1);
      rerender();
    }),
  );
  el.querySelector('#auto-fill')?.addEventListener('click', () => {
    // completa com os materiais que você tem em maior quantidade
    while (synthSel.required.length < need) {
      const best = owned.map((m) => m.id).sort((a, b) => available(state, b) - available(state, a))[0];
      if (!best || available(state, best) <= 0) break;
      synthSel.required.push(best);
    }
    rerender();
  });
  el.querySelector('#do-synth')?.addEventListener('click', () => {
    const res = synthesize(synthSel.slot, synthSel.required, synthSel.optional, state.pity, rng);
    [...synthSel.required, ...synthSel.optional].forEach((id) => (state.materials[id] -= 1));
    state.items.push(res.item);
    state.pity = res.pityCounter;
    lastSynth = res.item.uid;
    synthSel.required = [];
    synthSel.optional = [];
    rerender();
  });
}

// ───────────────────────── Bunker ─────────────────────────

function renderBunker(el: HTMLElement, { state, startBunker, bunkerRunning }: PanelCtx) {
  const free = state.lastBunkerDay !== todayKey();
  const running = bunkerRunning();
  const entry = free ? 'Grátis' : state.bunkerKeys > 0 ? '🗝️ 1' : null;
  el.innerHTML = `
    <p>Entrada grátis hoje: <b>${free ? '✅ disponível' : 'usada'}</b> · Chaves: <b>🗝️ ${state.bunkerKeys}/${BALANCE.bunkerKey.maxStored}</b></p>
    <p class="muted">${TOTAL_ROOMS - 1} salas + chefe · inimigos da zona ${state.zone + BUNKER_ZONE_OFFSET} · a vida não recupera entre salas. Quanto mais longe, melhor o baú.</p>
    <div class="cards">${BUNKER_TYPES.map((t) => {
      const open = isUnlocked(state, t);
      return `<div class="card bunker ${open ? '' : 'locked'}">
        <b>${t.icon} ${t.name}</b>
        <small>${t.focus}</small>
        ${
          open
            ? `<button class="gold" data-bunker="${t.id}" ${entry && !running ? '' : 'disabled'}>${running ? 'Em curso…' : entry ? `Entrar · ${entry}` : 'Sem entradas'}</button>`
            : `<button disabled>🔒 Zona ${t.unlockZone}</button>`
        }
      </div>`;
    }).join('')}</div>
    ${!entry ? '<p class="muted">Nova entrada grátis à meia-noite (horário de Brasília). Chaves de Bunker caem raramente dos zumbis.</p>' : ''}`;
  el.querySelectorAll<HTMLButtonElement>('[data-bunker]').forEach((b) =>
    b.addEventListener('click', () => startBunker(b.dataset.bunker as BunkerTypeId)),
  );
}

// ───────────────────────── Offline ─────────────────────────

export function offlineSummaryHtml(r: {
  seconds: number; kills: number; gold: number; keys: number; materials: Record<string, number>; leveled: string[];
}) {
  const h = Math.floor(r.seconds / 3600);
  const m = Math.round((r.seconds % 3600) / 60);
  const mats = Object.entries(r.materials)
    .map(([id, n]) => `<li><span>${materialById(id)?.name ?? id}</span><b>+${fmt(n)}</b></li>`)
    .join('');
  const names = r.leveled.map((id) => HEROES.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  return `
    <h2>Enquanto você estava fora</h2>
    <p class="muted">${h > 0 ? `${h}h ` : ''}${m}min · limite ${BALANCE.offlineMaxHours}h</p>
    <ul class="list">
      <li><span>🧟 Zumbis abatidos</span><b>${fmt(r.kills)}</b></li>
      <li><span>🪙 Ouro</span><b>+${fmt(r.gold)}</b></li>
      ${r.keys > 0 ? `<li><span>🗝️ Chave de Bunker</span><b>+${r.keys}</b></li>` : ''}
      ${mats}
    </ul>
    ${names ? `<p>⬆️ Subiram de nível: ${names}</p>` : ''}
    <button id="close-offline" class="gold wide">Coletar</button>`;
}
