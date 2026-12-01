import { BALANCE } from '../data/balance';
import { heroPortrait } from '../art/sprites';
import { HEROES } from '../data/heroes';
import { FAMILIES, MATERIALS, materialById } from '../data/materials';
import type { ItemSlot, Rarity } from '../data/types';
import { BUNKER_TYPES, BUNKER_ZONE_OFFSET, isUnlocked, TOTAL_ROOMS, type BunkerTypeId } from '../core/bunker';
import { heroStats } from '../core/combat';
import type { Action, ActionResult } from '../core/actions';
import { equippedBy, findItem, heroBonus, itemScore, SLOT_ICON, SLOT_LABEL, SLOTS, STAT_LABEL } from '../core/items';
import { atLevelCap, heroDef, heroMult, todayKey, trainCost, TEAM_SIZE, type GameState } from '../core/state';
import { heroRank, isRecruited, levelCap, MAX_RANK, promoteInfo } from '../core/roster';
import { BUILDINGS, buildCost, offlineHours } from '../core/camp';
import { EVAC_MIN_ZONE, MEDAL_ATK, MEDAL_GOLD, medalsFor } from '../core/prestige';
import { sfx } from '../game/sfx';
import { checkCraft, MAX_CATALYSTS, rarityChances, refineCost, REFINE_INPUT, statRange } from '../core/synthesis';
import { RECIPES, recipeById, type Recipe } from '../data/recipes';
import { FAMILY_ICON, openEnhance, playCraft } from './craft';
import { enhanceInfo } from '../core/enhance';
import { CLASS_LABEL, closeModal, ELEMENT_ICON, FAMILY_LABEL, fmt, itemCard, openModal, PROF_LABEL, RARITY_LABEL } from './common';

export type Tab = 'team' | 'items' | 'materials' | 'synth' | 'bunker' | 'camp';

export interface PanelCtx {
  state: GameState;
  /** Envia uma ação (servidor ou local). Mostra o erro se falhar. */
  act: (action: Action) => Promise<ActionResult | null>;
  rerender: () => void;
  /** Entra num Bunker (gasta entrada, mostra a luta e depois o baú). */
  startBunker: (id: BunkerTypeId) => void;
  bunkerRunning: () => boolean;
}

export function renderPanel(el: HTMLElement, tab: Tab, ctx: PanelCtx) {
  ({ team: renderTeam, items: renderItems, materials: renderMaterials, synth: renderSynth, bunker: renderBunker, camp: renderCamp })[tab](el, ctx);
}

// ───────────────────────── Heróis ─────────────────────────

function renderTeam(el: HTMLElement, ctx: PanelCtx) {
  const { state, act } = ctx;
  const sorted = HEROES.filter((h) => isRecruited(state, h.id)).sort((a, b) => Number(state.teamIds.includes(b.id)) - Number(state.teamIds.includes(a.id)));
  const locked = HEROES.filter((h) => h.recruit && !isRecruited(state, h.id));
  el.innerHTML = `
    <div class="panel-head">
      <p class="muted">Equipe: ${state.teamIds.length}/${TEAM_SIZE}</p>
      <button id="auto-equip" class="gold" ${state.items.length ? '' : 'disabled'}>✨ Melhores itens</button>
    </div>
    <div class="cards">${sorted
      .map((h) => {
        const p = state.heroes[h.id] ?? { level: 1, xp: 0 };
        const st = heroStats(h, p.level, heroBonus(state, h.id), heroMult(state, h));
        const rank = heroRank(state, h);
        const cap = levelCap(rank);
        const capped = atLevelCap(state, h.id);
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
            <div><b>${h.name} <small>Nv. ${p.level}/${cap}</small></b>
            <small class="stars">${'★'.repeat(rank)}<span>${'★'.repeat(MAX_RANK - rank)}</span></small>
            <small>${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} ${h.element}</small></div>
          </div>
          <span>🔧 ${PROF_LABEL[h.profession]} · ✨ ${h.skill}</span>
          <span>⚔️ ${st.atk} · ❤️ ${fmt(st.maxHp)}${st.armor ? ` · 🛡️ ${Math.round(st.armor * 100)}%` : ''}</span>
          <div class="xp ${capped ? 'capped' : ''}"><i style="width:${capped ? 100 : xpPct}%"></i></div>
          <div class="slots">${slots}</div>
          <div class="row2">
            ${capped
              ? `<button data-promote="${h.id}" class="gold" ${rank >= MAX_RANK ? 'disabled' : ''}>${rank >= MAX_RANK ? '★ Máximo' : '★ Promover'}</button>`
              : `<button data-train="${h.id}" ${state.gold < cost ? 'disabled' : ''}>Treinar 🪙${fmt(cost)}</button>`}
            <button data-toggle="${h.id}" class="${inTeam ? 'active' : ''}">${inTeam ? '✓ Equipe' : '+ Equipe'}</button>
          </div>
        </div>`;
      })
      .join('')}</div>
    ${locked.length ? `<h3>🧑‍🤝‍🧑 Sobreviventes para recrutar</h3><div class="cards">${locked.map((h) => {
      const r = h.recruit!;
      const open = state.zone >= r.zone;
      return `<div class="card r-${h.rarity} ${open ? '' : 'locked'}">
        <div class="hero-head">
          <img class="portrait" src="${heroPortrait(h.id)}" alt="" width="40" height="42">
          <div><b>${h.name}</b><small>${RARITY_LABEL[h.rarity]} · ${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]}</small></div>
        </div>
        <span>🔧 ${PROF_LABEL[h.profession]} · ✨ ${h.skill}</span>
        <span>⚔️ ${h.baseAtk} · ❤️ ${h.baseHp} <small class="muted">(nível 1)</small></span>
        <button data-recruit="${h.id}" class="${open ? 'gold' : ''}" ${open && state.gold >= r.gold ? '' : 'disabled'}>${open ? `Recrutar 🪙${fmt(r.gold)}` : `🔒 Zona ${r.zone}`}</button>
      </div>`;
    }).join('')}</div>` : ''}`;

  el.querySelectorAll<HTMLButtonElement>('[data-recruit]').forEach((b) =>
    b.addEventListener('click', () => void act({ type: 'recruit', heroId: b.dataset.recruit! })),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-promote]').forEach((b) =>
    b.addEventListener('click', () => openPromote(ctx, b.dataset.promote!)),
  );
  el.querySelector('#auto-equip')?.addEventListener('click', () => {
    void act({ type: 'autoEquip' });
  });
  el.querySelectorAll<HTMLButtonElement>('[data-train]').forEach((b) =>
    b.addEventListener('click', () => {
      void act({ type: 'train', heroId: b.dataset.train! });
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((b) =>
    b.addEventListener('click', () => {
      void act({ type: 'toggleTeam', heroId: b.dataset.toggle! });
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('.slot').forEach((b) =>
    b.addEventListener('click', () => openSlotPicker(ctx, b.dataset.hero!, b.dataset.slot as ItemSlot)),
  );
}

/** Modal de promoção ★: mostra custo e o que ganha. */
function openPromote(ctx: PanelCtx, heroId: string) {
  const i = promoteInfo(ctx.state, heroId);
  const rows = Object.entries(i.cost.materials)
    .map(([m, n]) => {
      const have = ctx.state.materials[m] ?? 0;
      return `<li class="${have < n ? 'missing' : ''}"><span>${materialById(m)?.name} <small>T${materialById(m)?.tier}</small></span><b>${fmt(have)}/${fmt(n)}</b></li>`;
    })
    .join('');
  const ok = i.goldOk && !i.missing.length;
  openModal(
    `<h2>★ Promover ${i.def.name}</h2>
     <p class="stars big">${'★'.repeat(i.rank)}<b>★</b></p>
     <ul class="list">
       <li><span>Nível máximo</span><b>${i.cap} → ${i.cap + 20}</b></li>
       <li><span>Ataque e vida</span><b>+10%</b></li>
     </ul>
     <h3>Custo</h3>
     <ul class="list">
       <li class="${i.goldOk ? '' : 'missing'}"><span>🪙 Ouro</span><b>${fmt(i.cost.gold)}</b></li>
       ${rows}
     </ul>
     <button class="gold wide" id="promo-go" ${ok ? '' : 'disabled'}>${ok ? 'Promover' : 'Falta material ou ouro'}</button>`,
    (box) => {
      box.querySelector('#promo-go')?.addEventListener('click', async () => {
        const r = await ctx.act({ type: 'promote', heroId });
        closeModal();
        if (r) {
          const card = document.querySelector('#panel');
          card?.classList.add('promoted');
          setTimeout(() => card?.classList.remove('promoted'), 900);
        }
      });
    },
  );
}

/** Modal para escolher o item de um slot de um herói. */
function openSlotPicker(ctx: PanelCtx, heroId: string, slot: ItemSlot) {
  const { state, act } = ctx;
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
          closeModal();
          void act({ type: 'equip', heroId, uid: b.dataset.equip! });
        }),
      );
      box.querySelector('[data-unequip]')?.addEventListener('click', () => {
        closeModal();
        void act({ type: 'unequip', heroId, slot });
      });
    },
  );
}

// ───────────────────────── Itens ─────────────────────────

let itemFilter: ItemSlot | 'all' = 'all';
let confirmDismantle: string | null = null;

function renderItems(el: HTMLElement, ctx: PanelCtx) {
  const { state, act, rerender } = ctx;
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
              const info = enhanceInfo(item);
              const enh = `<button class="${info.maxed ? '' : 'gold'}" data-enhance="${item.uid}" ${info.maxed ? 'disabled' : ''}>${info.maxed ? 'Máx. +10' : `⬆️ +${info.plus + 1}`}</button>`;
              const second = owner
                ? `<button disabled>Com ${heroDef(owner)?.name}</button>`
                : confirmDismantle === item.uid
                  ? `<button class="danger" data-dismantle="${item.uid}">Confirmar?</button>`
                  : `<button data-ask="${item.uid}">♻️ Desmontar</button>`;
              return itemCard(item, '', enh + second);
            })
            .join('')}</div>`
        : '<p class="muted">Sem itens. Fabrique na Síntese ou ganhe no Bunker.</p>'
    }`;

  el.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      itemFilter = b.dataset.filter as ItemSlot | 'all';
      rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-enhance]').forEach((b) =>
    b.addEventListener('click', () => {
      const uid = b.dataset.enhance!;
      openEnhance({
        getItem: () => ctx.state.items.find((i) => i.uid === uid),
        gold: () => ctx.state.gold,
        have: (id) => ctx.state.materials[id] ?? 0,
        run: () => act({ type: 'enhance', uid }),
      });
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
      confirmDismantle = null;
      b.disabled = true;
      void act({ type: 'dismantle', uid: b.dataset.dismantle! });
    }),
  );
}

// ───────────────────────── Materiais ─────────────────────────

function renderMaterials(el: HTMLElement, { state, act }: PanelCtx) {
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
      void act({ type: 'refine', id: b.dataset.refine! });
    }),
  );
}

// ───────────────────────── Síntese (Oficina) ─────────────────────────

let synthFilter: ItemSlot | 'all' = 'all';
let selectedRecipe: string | null = null;
let catalysts: string[] = [];

const TIER_STARS = (t: number) => '★'.repeat(t);

function costChips(state: GameState, recipe: Recipe, extra: string[] = []) {
  const need: Record<string, number> = { ...recipe.cost };
  for (const id of extra) need[id] = (need[id] ?? 0) + 1;
  return Object.entries(need)
    .map(([id, n]) => {
      const m = materialById(id)!;
      const have = state.materials[id] ?? 0;
      return `<span class="cost ${have >= n ? 'ok' : 'bad'}">${FAMILY_ICON[m.family]} ${m.name} <b>${Math.min(have, 999)}/${n}</b></span>`;
    })
    .join('');
}

function renderSynth(el: HTMLElement, ctx: PanelCtx) {
  const { state } = ctx;
  const known = RECIPES.filter((r) => state.blueprints.includes(r.id));
  if (!selectedRecipe || !state.blueprints.includes(selectedRecipe)) {
    selectedRecipe = (known.find((r) => checkCraft(state, r).ok) ?? known[0])?.id ?? null;
    catalysts = [];
  }
  // remove catalisadores que já não tem
  catalysts = catalysts.filter((id, i) => (state.materials[id] ?? 0) > catalysts.slice(0, i).filter((x) => x === id).length);

  const recipe = selectedRecipe ? recipeById(selectedRecipe)! : null;
  const list = RECIPES.filter((r) => synthFilter === 'all' || r.slot === synthFilter);

  let detail = '';
  if (recipe) {
    const check = checkCraft(state, recipe, catalysts);
    const chances = rarityChances(catalysts);
    const essences = MATERIALS.filter((m) => m.family === 'essencia' && (state.materials[m.id] ?? 0) - catalysts.filter((x) => x === m.id).length > 0);
    const reason = !check.known ? 'Planta desconhecida' : check.missing.length ? `Falta: ${check.missing.map((m) => `${m.need - m.have} ${materialById(m.id)!.name}`).join(', ')}` : check.goldMissing ? `Falta 🪙${fmt(check.goldMissing)}` : '';
    const ranges = (['comum', 'incomum', 'raro', 'epico', 'lendario'] as Rarity[])
      .map((r) => {
        const sr = statRange(recipe, r);
        return `<tr><td class="t-${r}">${RARITY_LABEL[r]}</td><td>${chances[r] < 1 ? chances[r].toFixed(1) : chances[r].toFixed(0)}%</td><td>${sr.primaryRange[0]}–${sr.primaryRange[1]}</td><td>${sr.secondaryRange[0]}–${sr.secondaryRange[1]}</td></tr>`;
      })
      .join('');
    const sr0 = statRange(recipe, 'comum');
    detail = `<div class="recipe-detail">
      <div class="rd-head"><span class="rd-icon">${recipe.icon}</span><div><b>${recipe.name}</b><small>${SLOT_LABEL[recipe.slot]} · Nv. ${recipe.tier * 10} · <span class="stars">${TIER_STARS(recipe.tier)}</span></small><small class="muted">${recipe.flavor}</small></div></div>
      <div class="costs">${costChips(state, recipe)}<span class="cost ${state.gold >= recipe.gold ? 'ok' : 'bad'}">🪙 <b>${fmt(recipe.gold)}</b></span></div>
      <table class="ranges"><tr><th>Raridade</th><th>Chance</th><th>${STAT_LABEL[sr0.primary]}</th><th>${STAT_LABEL[sr0.secondary]}</th></tr>${ranges}</table>
      <div class="catalysts">
        <small>🔮 Catalisadores (${catalysts.length}/${MAX_CATALYSTS}) — Essência aumenta a chance de raridade alta:</small>
        <div class="mat-chips">
          ${catalysts.map((id, i) => `<button class="mat-chip on" data-cat-del="${i}">${materialById(id)!.name} ✕</button>`).join('')}
          ${catalysts.length < MAX_CATALYSTS ? essences.map((m) => `<button class="mat-chip" data-cat-add="${m.id}">+ ${m.name} (${(state.materials[m.id] ?? 0) - catalysts.filter((x) => x === m.id).length})</button>`).join('') : ''}
          ${!essences.length && !catalysts.length ? '<small class="muted">Sem Essência. A Ocultista ajuda a encontrar.</small>' : ''}
        </div>
      </div>
      <p class="muted">Épico garantido em ${BALANCE.synth.pityEpicAfter - state.pity} fabricações</p>
      <button id="do-craft" class="gold wide" ${check.ok ? '' : 'disabled'}>${check.ok ? `🔨 Fabricar` : reason}</button>
    </div>`;
  }

  el.innerHTML = `
    <div class="panel-head"><p>📜 Plantas <b>${known.length}/${RECIPES.length}</b></p><small class="muted">Novas plantas: chefes, anômalos e Bunkers</small></div>
    ${detail}
    <div class="chips">
      <button data-rfilter="all" class="${synthFilter === 'all' ? 'active' : ''}">Todas</button>
      ${SLOTS.map((sl) => `<button data-rfilter="${sl}" class="${synthFilter === sl ? 'active' : ''}">${SLOT_ICON[sl]}</button>`).join('')}
    </div>
    <div class="recipes">${list
      .map((r) => {
        if (!state.blueprints.includes(r.id)) {
          return `<div class="recipe locked"><span class="r-icon">🔒</span><div><b>???</b><small>${SLOT_LABEL[r.slot]} · <span class="stars">${TIER_STARS(r.tier)}</span></small></div></div>`;
        }
        const ok = checkCraft(state, r).ok;
        return `<button class="recipe ${r.id === selectedRecipe ? 'active' : ''} ${ok ? 'can' : ''}" data-recipe="${r.id}">
          <span class="r-icon">${r.icon}</span>
          <div><b>${r.name}</b><small>${SLOT_LABEL[r.slot]} · <span class="stars">${TIER_STARS(r.tier)}</span> · 🪙${fmt(r.gold)}</small></div>
          ${ok ? '<span class="r-ready">✓</span>' : ''}
        </button>`;
      })
      .join('')}</div>`;

  el.querySelectorAll<HTMLButtonElement>('[data-rfilter]').forEach((b) =>
    b.addEventListener('click', () => {
      synthFilter = b.dataset.rfilter as ItemSlot | 'all';
      ctx.rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-recipe]').forEach((b) =>
    b.addEventListener('click', () => {
      selectedRecipe = b.dataset.recipe!;
      catalysts = [];
      ctx.rerender();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-cat-add]').forEach((b) =>
    b.addEventListener('click', () => {
      catalysts.push(b.dataset.catAdd!);
      ctx.rerender();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-cat-del]').forEach((b) =>
    b.addEventListener('click', () => {
      catalysts.splice(Number(b.dataset.catDel), 1);
      ctx.rerender();
    }),
  );
  el.querySelector('#do-craft')?.addEventListener('click', () => {
    if (!recipe) return;
    const doCraft = () => {
      const cats = [...catalysts];
      if (!checkCraft(ctx.state, recipe, cats).ok) return;
      const pending = ctx.act({ type: 'synth', recipeId: recipe.id, catalysts: cats });
      void playCraft(recipe, cats, pending, () => doCraft()).then(() => ctx.rerender());
      catalysts = [];
    };
    doCraft();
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

// ───────────────────────── Base ─────────────────────────

function renderCamp(el: HTMLElement, ctx: PanelCtx) {
  const { state, act } = ctx;
  const p = state.prestige;
  const best = Math.max(p.runBest, state.zone);
  const gain = medalsFor(best);
  el.innerHTML = `
    <div class="evac">
      <div class="evac-head"><span class="b-icon">🚁</span>
        <div><b>Evacuação</b> <small class="muted">${p.evacuations ? `feitas: ${p.evacuations}` : ''}</small>
        <small>🎖️ <b>${p.medals}</b> medalhas · +${Math.round(p.medals * MEDAL_ATK * 100)}% força · +${Math.round(p.medals * MEDAL_GOLD * 100)}% ouro</small></div>
      </div>
      <small class="muted">Recomeça na zona 1 com bônus permanente. Mantém itens, ★, Base, heróis, plantas, materiais e baús.</small>
      <button id="evac-go" class="${gain ? 'gold' : ''}" ${gain ? '' : 'disabled'}>${gain ? `Evacuar → +${gain} 🎖️` : `🔒 Chegue à zona ${EVAC_MIN_ZONE}`}</button>
    </div>
    <p class="muted">Melhore o bunker: bônus permanentes para toda a equipe.</p>
    <div class="buildings">${BUILDINGS.map((b) => {
      const lv = state.camp[b.id] ?? 0;
      const maxed = lv >= b.max;
      const cost = buildCost(b, lv, state.zone);
      const mats = Object.entries(cost.materials);
      const ok = !maxed && state.gold >= cost.gold && mats.every(([m, n]) => (state.materials[m] ?? 0) >= n);
      return `<div class="building">
        <span class="b-icon">${b.icon}</span>
        <div class="b-body">
          <b>${b.name} <small>Nv. ${lv}/${b.max}</small></b>
          <small>${b.effect(lv)}${maxed ? '' : ` → <b class="up">${b.effect(lv + 1)}</b>`}</small>
          <div class="bar"><i style="width:${(lv / b.max) * 100}%"></i></div>
          ${maxed ? '' : `<small class="muted">🪙${fmt(cost.gold)} · ${mats.map(([m, n]) => `${materialById(m)?.name} ${fmt(state.materials[m] ?? 0)}/${fmt(n)}`).join(' · ')}</small>`}
        </div>
        <button data-build="${b.id}" class="${ok ? 'gold' : ''}" ${ok ? '' : 'disabled'}>${maxed ? 'Máx.' : 'Melhorar'}</button>
      </div>`;
    }).join('')}</div>
    <p class="muted small">Limite offline atual: ${offlineHours(state)}h</p>`;
  el.querySelector('#evac-go')?.addEventListener('click', () => openEvacuate(ctx, gain, best));
  el.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((b) =>
    b.addEventListener('click', () => void act({ type: 'build', id: b.dataset.build! })),
  );
}

function openEvacuate(ctx: PanelCtx, gain: number, best: number) {
  const s = ctx.state;
  const after = s.prestige.medals + gain;
  openModal(
    `<h2>🚁 Evacuar o bunker?</h2>
     <p>Você chegou à <b>zona ${best}</b>. O helicóptero leva a equipe de volta ao início, mais forte.</p>
     <ul class="list">
       <li><span>🎖️ Medalhas</span><b>${s.prestige.medals} → ${after}</b></li>
       <li><span>⚔️ Força da equipe</span><b>+${Math.round(after * MEDAL_ATK * 100)}%</b></li>
       <li><span>🪙 Ouro ganho</span><b>+${Math.round(after * MEDAL_GOLD * 100)}%</b></li>
     </ul>
     <h3>Recomeça</h3>
     <p class="muted small">Zona 1 · ouro 🪙${fmt(s.gold)} → 0 · níveis dos heróis → 1</p>
     <h3>Fica</h3>
     <p class="muted small">Itens e aprimoramentos, ★, Base, heróis recrutados, plantas, materiais, baús e missões.</p>
     <div class="row2"><button id="evac-no">Ainda não</button><button id="evac-yes" class="gold">Evacuar!</button></div>`,
    (box) => {
      box.querySelector('#evac-no')?.addEventListener('click', closeModal);
      box.querySelector('#evac-yes')?.addEventListener('click', async () => {
        const r = await ctx.act({ type: 'evacuate' });
        closeModal();
        if (r?.type !== 'evacuate') return;
        sfx.evac();
        const fx = document.createElement('div');
        fx.className = 'evac-fx';
        fx.innerHTML = `<span>🚁</span><b>Evacuação!</b><small>+${r.medals} 🎖️</small>`;
        document.body.append(fx);
        setTimeout(() => fx.remove(), 2600);
      });
    },
  );
}

// ───────────────────────── Offline ─────────────────────────

export function offlineSummaryHtml(r: {
  seconds: number; kills: number; gold: number; keys: number; materials: Record<string, number>; leveled: string[]; limitHours?: number;
}) {
  const h = Math.floor(r.seconds / 3600);
  const m = Math.round((r.seconds % 3600) / 60);
  const mats = Object.entries(r.materials)
    .map(([id, n]) => `<li><span>${materialById(id)?.name ?? id}</span><b>+${fmt(n)}</b></li>`)
    .join('');
  const names = r.leveled.map((id) => HEROES.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  return `
    <h2>Enquanto você estava fora</h2>
    <p class="muted">${h > 0 ? `${h}h ` : ''}${m}min · limite ${r.limitHours ?? BALANCE.offlineMaxHours}h</p>
    <ul class="list">
      <li><span>🧟 Zumbis abatidos</span><b>${fmt(r.kills)}</b></li>
      <li><span>🪙 Ouro</span><b>+${fmt(r.gold)}</b></li>
      ${r.keys > 0 ? `<li><span>🗝️ Chave de Bunker</span><b>+${r.keys}</b></li>` : ''}
      ${mats}
    </ul>
    ${names ? `<p>⬆️ Subiram de nível: ${names}</p>` : ''}
    <button id="close-offline" class="gold wide">Coletar</button>`;
}
