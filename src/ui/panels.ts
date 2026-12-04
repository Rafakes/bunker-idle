import { BALANCE } from '../data/balance';
import { heroPortrait } from '../art/sprites';
import { drawBunkerBackground } from '../art/backgrounds';
import { chestIcon, icon, materialIcon, RARITY_TINT, slotIcon, TIER_TINT } from '../art/icons';
import { ALBUM_HEROES, HEROES } from '../data/heroes';
import { albumSection, bindAlbumSection } from './album';
import { FAMILIES, MATERIALS, materialById } from '../data/materials';
import type { ItemSlot, Rarity } from '../data/types';
import { BUNKER_TYPES, bunkerPowerNeeded, bunkerZone, isUnlocked, TOTAL_ROOMS, type BunkerTypeId } from '../core/bunker';
import { heroStats } from '../core/combat';
import type { Action, ActionResult } from '../core/actions';
import { toast } from './account';
import { autoPick, fusionChance, fusionCost, fusionGroups, nextRarity } from '../core/fusion';
import { equip as equipItem, equippedBy, extraItems, findItem, heroBonus, itemScore, SLOT_LABEL, SLOTS, STAT_LABEL } from '../core/items';
import { atLevelCap, groupPower, heroDef, heroMult, heroPower, powerIf, todayKey, trainCost, type GameState } from '../core/state';
import { canPromote, heroRank, isRecruited, levelCap, MAX_RANK, promoteInfo, teamSize } from '../core/roster';
import { BUILDINGS, buildCost, campLevel, canBuild, goldCap, itemCap, lockPath, matCap, matHave, maxLevelNow, needText, teamSlotsAt, type Building } from '../core/camp';
import { bunkerLock } from '../core/bunker';
import { enhanceLock } from '../core/enhance';
import { EVAC_MIN_ZONE, MEDAL_ATK, MEDAL_GOLD, medalsFor } from '../core/prestige';
import { CHEST_CAP, CHEST_TIERS, MISSION_TEXT, missionIcon, totalChests } from '../core/progress';
import { sfx } from '../game/sfx';
import { isRecommended } from '../core/formation';
import { checkCraft, MAX_CATALYSTS, rarityChances, refineCost, REFINE_INPUT, SELL_KEEP, sellPreview, statRange } from '../core/synthesis';
import { bestRecipeLevel, isWeakRecipe, RECIPES, recipeById, recipeLevel, type Recipe } from '../data/recipes';
import { openEnhance, playCraft } from './craft';
import { enhanceInfo } from '../core/enhance';
import { CHEST_LABEL, revealChest, revealHero, revealRecipe } from './chest';
import { CLASS_LABEL, closeModal, ELEMENT_ICON, fmt, itemCard, itemName, openModal, PROF_LABEL, RARITY_LABEL, tierBadge } from './common';

export type Tab = 'team' | 'forge' | 'chests' | 'bunker' | 'camp';
export type ForgeSub = 'synth' | 'fuse' | 'items' | 'materials';

export interface PanelCtx {
  state: GameState;
  /** Envia uma ação (servidor ou local). Mostra o erro se falhar. */
  act: (action: Action) => Promise<ActionResult | null>;
  rerender: () => void;
  /** Entra num Bunker (gasta entrada, mostra a luta e depois o baú). */
  startBunker: (id: BunkerTypeId) => void;
  bunkerRunning: () => boolean;
}

const TIER_ORDER = ['comum', 'incomum', 'raro', 'epico', 'lendario'];

export let forgeSub: ForgeSub = 'synth';
export const setForgeSub = (s: ForgeSub) => (forgeSub = s);

export function renderPanel(el: HTMLElement, tab: Tab, ctx: PanelCtx) {
  ({ team: renderTeam, forge: renderForge, chests: renderChests, bunker: renderBunker, camp: renderCamp })[tab](el, ctx);
}

/** O que cada classe faz, em poucas palavras. */
export const ROLE: Record<string, { icon: string; short: string; text: string }> = {
  guarda: { icon: '🛡️', short: 'Tanque', text: 'Aguenta pancada e protege a equipe. Melhor na frente.' },
  batedor: { icon: '💨', short: 'Rápido', text: 'Ataca muito rápido e esquiva bem.' },
  incendiario: { icon: '🔥', short: 'Área', text: 'Dano em área: acerta vários zumbis de uma vez.' },
  engenheiro: { icon: '🔧', short: 'Torreta', text: 'Monta torretas que atiram sozinhas.' },
  atirador: { icon: '🎯', short: 'Dano', text: 'Muito dano num alvo e críticos fortes. Frágil: melhor atrás.' },
  medico: { icon: '➕', short: 'Cura', text: 'Cura a equipe e acerta Sombrios invisíveis. Melhor no fim da fila.' },
};
const EL_NAME: Record<string, string> = { fogo: 'Fogo', gelo: 'Gelo', toxico: 'Tóxico', eletrico: 'Elétrico', sombra: 'Sombra' };
const FIND: Record<string, string> = { mecanico: 'Metal', costureiro: 'Tecido', farmaceutico: 'Químicos', eletricista: 'Eletrônica', ocultista: 'Essência', saqueador: 'Ouro' };

const coin = (n: number, size = 14) => `${icon('coin', size)}${fmt(n)}`;
/** Pontos de poder: ⚡ 1.234 PP */
/** "+123 PP" verde (ganho de poder de uma melhoria). */
const ppGain = (n: number) => (n > 0 ? `<i class="pp-gain">+${n.toLocaleString('pt-BR')} PP</i>` : '');
/** Linha "para que serve" no topo de cada sistema. */
const why = (html: string) => `<p class="why">💡 ${html}</p>`;
const pp = (n: number, size = 12) => `<span class="pp">${icon('bolt', size)}${n.toLocaleString('pt-BR')}<i>PP</i></span>`;
const stars = (rank: number, size = 'sm') =>
  `<span class="stars ${size}">${'★'.repeat(rank)}<span>${'★'.repeat(MAX_RANK - rank)}</span></span>`;
const tierTint = (r: Recipe) => (r.basic ? TIER_TINT[1] : TIER_TINT[r.tier]);

// ───────────────────────── Heróis ─────────────────────────

function renderTeam(el: HTMLElement, ctx: PanelCtx) {
  const { state, act } = ctx;
  const slots = teamSize(state);
  const owned = HEROES.filter((h) => isRecruited(state, h.id));
  const locked = ALBUM_HEROES.filter((h) => !isRecruited(state, h.id));

  // Fila da batalha: o 1º apanha. Desenhada da direita (frente, perto dos zumbis) para a esquerda.
  const strip = Array.from({ length: BALANCE.team.full }, (_, i) => {
    if (i >= slots) {
      let lv = 1;
      while (teamSlotsAt(lv) < i + 1) lv++;
      return `<div class="slot-big locked">${icon('lock', 22)}<small>🪖 Quartel Nv${lv}</small></div>`;
    }
    const id = state.teamIds[i];
    const h = id ? heroDef(id) : undefined;
    if (!h) return `<div class="slot-big empty"><b>+</b><small>Vaga</small></div>`;
    return `<button class="slot-big r-${h.rarity} ${i === 0 ? 'front' : ''}" data-hero="${h.id}">
      <i class="pos">${i + 1}</i><i class="role">${ROLE[h.heroClass].icon}</i>
      <img class="portrait" src="${heroPortrait(h.id)}" alt="" width="44" height="46"><small>${pp(heroPower(state, h.id), 10)}</small></button>`;
  }).reverse().join('');
  const team = state.teamIds.map((id) => heroDef(id)!).filter(Boolean);
  const front = team[0];
  const has = (c: string) => team.some((h) => h.heroClass === c);
  const recommended = isRecommended(state.teamIds);
  const warn = front && !recommended
    ? `<div class="warn">⚠️ <b>${front.name}</b> está na frente e apanha mais. ${has('guarda') ? 'Ponha o Guarda na frente.' : ''}
       <button id="auto-form" class="gold small-btn">Organizar</button></div>`
    : '';
  const cover = [
    ['🛡️ Tanque', has('guarda')], ['➕ Cura', has('medico')], ['🔥 Área', has('incendiario')],
  ].map(([t, ok]) => `<span class="${ok ? 'ok' : 'no'}">${t} ${ok ? '✓' : '✗'}</span>`).join('');

  const grid = owned
    .sort((a, b) => Number(state.teamIds.includes(b.id)) - Number(state.teamIds.includes(a.id)) || TIER_ORDER.indexOf(b.rarity) - TIER_ORDER.indexOf(a.rarity))
    .map((h) => {
      const p = state.heroes[h.id] ?? { level: 1, xp: 0 };
      const rank = heroRank(state, h);
      const capped = atLevelCap(state, h.id);
      const canTrain = !capped && state.gold >= trainCost(state, h.id);
      const xpPct = capped ? 100 : Math.round((p.xp / BALANCE.xp.toNext(p.level)) * 100);
      const inTeam = state.teamIds.includes(h.id);
      const promo = canPromote(state, h.id);
      return `<button class="hero-tile r-${h.rarity} ${inTeam ? 'in-team' : ''} ${promo ? 'can-promote' : ''}" data-hero="${h.id}">
        ${inTeam ? '' : '<i class="tag-team bench">RESERVA</i>'}
        ${canTrain ? `<i class="tag-up">${icon('up', 14)}</i>` : capped && rank < MAX_RANK ? '<i class="tag-star">★</i>' : ''}
        <i class="tile-tier">${tierBadge(h.rarity)}</i>
        <div class="glow g-${h.rarity}"><img class="portrait" src="${heroPortrait(h.id)}" alt="" width="56" height="60"></div>
        <b>${h.name}</b>
        <small>${ROLE[h.heroClass].icon} ${ROLE[h.heroClass].short} · Nv ${p.level} · ${ELEMENT_ICON[h.element]}</small>
        ${pp(heroPower(state, h.id))}
        ${rank ? stars(rank) : ''}
        ${capped && rank < MAX_RANK ? `<small class="cap-note">${promo ? '★ Promover agora!' : 'Nv máx · ★ promover'}</small>` : `<div class="xp"><i style="width:${xpPct}%"></i></div>`}
      </button>`;
    })
    .join('');

  el.innerHTML = `
    <div class="section-head">
      <h2>${icon('team', 20)} Equipe <small>${state.teamIds.length}/${slots}</small></h2>
      <span class="group-pp" title="Pontos de poder da equipe">${pp(groupPower(state), 16)}</span>
      <button id="auto-equip" class="gold small-btn" ${state.items.length ? '' : 'disabled'}>✨ Melhores itens</button>
    </div>
    <div class="front-label"><span>⬅ Trás</span><span>Frente ➜ 🧟</span></div>
    <div class="team-strip">${strip}</div>
    <div class="cover">${cover}</div>
    ${warn}
    <p class="hint">Os zumbis batem em quem está na <b>frente</b> (os Sombrios pegam o último). Toque num herói para detalhes e trocar a ordem.</p>
    ${why('<b>PP</b> = força. Sobe com <b>nível</b> (Treinar), <b>itens</b> (Forja), <b>★</b> (Promover) e <b>Base</b>. Mais PP = zonas mais longe e Bunker liberado.')}
    <div class="hero-grid">${grid}</div>
    ${locked.length ? `<div class="section-head"><h2>📖 Coleção <small>${owned.filter((h) => !h.secret).length}/${ALBUM_HEROES.length}</small></h2></div>
    <p class="hint">Novos heróis saem de ${chestIcon('heroi', 16)} baús de herói. Repetidos viram 🧩 fragmentos.</p>
    <div class="collection">${locked.map((h) => `<div class="locked-hero r-${h.rarity}" title="${h.name}">
      <img class="portrait silhouette" src="${heroPortrait(h.id)}" alt="" width="40" height="42">${tierBadge(h.rarity)}</div>`).join('')}</div>` : ''}`;

  el.querySelector('#auto-equip')?.addEventListener('click', () => void act({ type: 'autoEquip' }));
  el.querySelector('#auto-form')?.addEventListener('click', async () => {
    if (await act({ type: 'autoFormation' })) sfx.click();
  });
  el.querySelectorAll<HTMLButtonElement>('[data-hero]').forEach((b) => b.addEventListener('click', () => openHero(ctx, b.dataset.hero!)));
}

/** Ficha do herói: status, equipamento, treinar/promover, equipe. */
export function openHero(ctx: PanelCtx, heroId: string) {
  const state = ctx.state;
  const h = heroDef(heroId);
  if (!h) return;
  const p = state.heroes[h.id] ?? { level: 1, xp: 0 };
  const st = heroStats(h, p.level, heroBonus(state, h.id), heroMult(state, h));
  const rank = heroRank(state, h);
  const cap = levelCap(rank);
  const capped = atLevelCap(state, h.id);
  const cost = trainCost(state, h.id);
  const inTeam = state.teamIds.includes(h.id);
  const xpPct = capped ? 100 : Math.round((p.xp / BALANCE.xp.toNext(p.level)) * 100);
  const frags = state.fragments[h.id] ?? 0;
  const pos = state.teamIds.indexOf(h.id);
  const nowPP = heroPower(state, h.id);
  const trainGain = capped ? 0 : powerIf(state, (s) => { s.heroes[h.id].level += 1; }, h.id) - nowPP;
  const promoteGain = capped && rank < MAX_RANK ? powerIf(state, (s) => { s.heroes[h.id].rank = rank + 1; }, h.id) - nowPP : 0;
  const equip = SLOTS.map((slot) => {
    const uid = state.equipment[h.id]?.[slot];
    const item = uid ? findItem(state, uid) : undefined;
    return `<button class="equip-slot ${item ? `r-${item.rarity}` : 'empty'}" data-slot="${slot}">
      ${slotIcon(slot, item ? RARITY_TINT[item.rarity] : ['#5a5470', '#3a3550'], 30)}
      <small>${item ? itemName(item) : SLOT_LABEL[slot]}</small></button>`;
  }).join('');

  openModal(
    `<div class="sheet-head">
       <div class="glow big g-${h.rarity}"><img class="portrait" src="${heroPortrait(h.id)}" alt="" width="84" height="90"></div>
       <div class="sheet-info">
         <h2>${tierBadge(h.rarity, true)} ${h.name}</h2>
         <small>${ROLE[h.heroClass].icon} ${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} ${EL_NAME[h.element]}</small>
         ${rank ? stars(rank, 'md') : ''}${frags ? ` <i class="frags">🧩 ${frags}</i>` : ''}
         <div class="sheet-pp">${pp(heroPower(state, h.id), 14)} <small>nível + itens + ★ aumentam</small></div>
       </div>
     </div>
     <div class="skill-box">
       <div class="skill-head"><b>✨ ${h.skill.name}</b><small>a cada ${h.skill.cd} s</small></div>
       <p>${h.skill.text}</p>
       ${h.passives.map((ps) => `<p class="passive-line">◆ <b>${ps.name}</b> — ${ps.text}</p>`).join('')}
       ${h.passives.length ? '' : '<p class="muted small">Sem passivas — heróis de tier B ou maior têm.</p>'}
     </div>
     <div class="explain">
       <p><b>${ROLE[h.heroClass].icon} ${ROLE[h.heroClass].short}</b> — ${ROLE[h.heroClass].text}</p>
       <p><b>🔧 ${PROF_LABEL[h.profession]}</b> — acha mais <b>${FIND[h.profession]}</b> (+${Math.round(50 * (1 + 0.02 * (p.level - 1)))}%).</p>
       <p><b>${ELEMENT_ICON[h.element]} ${EL_NAME[h.element]}</b> — dano ×1,5 em zumbis de ${({ gelo: 'fogo 🔥', fogo: 'gelo ❄️', eletrico: 'tóxico ☣️', toxico: 'elétrico ⚡', sombra: 'sombra 🌑' } as Record<string, string>)[h.element]}.</p>
     </div>
     ${inTeam ? `<div class="order-row"><button data-move="back" ${pos >= state.teamIds.length - 1 ? 'disabled' : ''}>⬅ Para trás</button>
       <b>${pos === 0 ? 'Na frente' : `${pos + 1}º da fila`}</b>
       <button data-move="front" ${pos <= 0 ? 'disabled' : ''}>Para frente ➜</button></div>` : ''}
     <div class="stat-row">
       <span>${icon('sword', 18, RARITY_TINT.comum)}<b>${st.atk}</b><small>Ataque</small></span>
       <span>${icon('heart', 18)}<b>${fmt(st.maxHp)}</b><small>Vida</small></span>
       <span>${icon('shield', 18, RARITY_TINT.raro)}<b>${Math.round(st.armor * 100)}%</b><small>Defesa</small></span>
       <span>💨<b>${st.aps.toFixed(1).replace('.', ',')}</b><small>Ataques/s</small></span>
       <span>💥<b>${Math.round(st.crit * 100)}%</b><small>Crítico ×${String(st.critMult).replace('.', ',')}</small></span>
       <span>🌀<b>${Math.round(st.dodge * 100)}%</b><small>Esquiva</small></span>
     </div>
     <div class="lvl-row"><b>Nv ${p.level}<small>/${cap}</small></b><div class="xp big"><i style="width:${xpPct}%"></i></div></div>
     ${capped && rank < MAX_RANK ? `<div class="cap-banner">🔒 <b>Nível máximo (${cap}).</b> ${h.name} parou de evoluir — treinar não sobe mais.<br>
       <b>Promova ★</b> para liberar <b>+20 níveis</b> e ganhar <b>+10% de ataque e vida</b> na hora.</div>` : ''}
     <h3>Equipamento <small class="muted">· toque para trocar ou ⬆️ aprimorar</small></h3>
     <div class="equip-grid">${equip}</div>
     <div class="row2 sheet-actions">
       ${capped
         ? `<button data-promote class="gold pulse" ${rank >= MAX_RANK ? 'disabled' : ''}>${rank >= MAX_RANK ? '★ Máximo' : `★ Promover ${ppGain(promoteGain)}`}</button>`
         : `<button data-train class="gold" ${state.gold < cost ? 'disabled' : ''}>${icon('up', 16)} Treinar · ${coin(cost)} ${ppGain(trainGain)}</button>`}
       <button data-toggle class="${inTeam ? 'active' : ''}">${inTeam ? '✓ Na equipe' : '+ Pôr na equipe'}</button>
     </div>
     <button data-close>Fechar</button>`,
    (box) => {
      box.querySelector('[data-train]')?.addEventListener('click', async () => {
        if (await ctx.act({ type: 'train', heroId })) openHero(ctx, heroId);
      });
      box.querySelector('[data-toggle]')?.addEventListener('click', async () => {
        await ctx.act({ type: 'toggleTeam', heroId });
        openHero(ctx, heroId);
      });
      box.querySelector('[data-promote]')?.addEventListener('click', () => openPromote(ctx, heroId));
      box.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((b) =>
        b.addEventListener('click', async () => {
          await ctx.act({ type: 'moveHero', heroId, dir: b.dataset.move as 'front' | 'back' });
          openHero(ctx, heroId);
        }),
      );
      box.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) =>
        b.addEventListener('click', () => openSlotPicker(ctx, heroId, b.dataset.slot as ItemSlot)),
      );
    },
  );
}

/** Modal de promoção ★: mostra custo e o que ganha. */
function openPromote(ctx: PanelCtx, heroId: string, back?: () => void) {
  const i = promoteInfo(ctx.state, heroId);
  const rows = Object.entries(i.cost.materials)
    .map(([m, n]) => {
      const mat = materialById(m)!;
      const have = ctx.state.materials[m] ?? 0;
      return `<li class="${have < n ? 'missing' : ''}"><span>${materialIcon(mat.family, mat.tier, 16)} ${mat.name}</span><b>${fmt(have)}/${fmt(n)}</b></li>`;
    })
    .join('');
  const ok = i.goldOk && i.fragsOk && !i.missing.length && i.quartelOk;
  const now = heroPower(ctx.state, heroId);
  const after = powerIf(ctx.state, (s) => { s.heroes[heroId].rank = i.rank + 1; }, heroId);
  const potential = powerIf(ctx.state, (s) => { s.heroes[heroId].rank = i.rank + 1; s.heroes[heroId].level = i.cap + 20; }, heroId);
  openModal(
    `<h2>★ Promover ${i.def.name}</h2>
     <p class="stars big">${'★'.repeat(i.rank)}<b>★</b></p>
     ${why(`${i.def.name} está no <b>nível máximo</b>. Promover é o único jeito de continuar ficando mais forte.`)}
     <h3>O que você ganha</h3>
     <ul class="list gains">
       <li><span>⚡ Na hora (+10% ataque e vida)</span><b>${now.toLocaleString('pt-BR')} → ${after.toLocaleString('pt-BR')} PP ${ppGain(after - now)}</b></li>
       <li><span>📈 Nível máximo</span><b>${i.cap} → ${i.cap + 20}</b></li>
       <li><span>🏁 Treinando até o Nv ${i.cap + 20}</span><b>até ${potential.toLocaleString('pt-BR')} PP ${ppGain(potential - now)}</b></li>
     </ul>
     <small class="muted">Nada se perde: nível, itens e XP continuam.</small>
     <h3>Custo</h3>
     <ul class="list">
       <li class="${i.goldOk ? '' : 'missing'}"><span>${icon('coin', 16)} Ouro</span><b>${fmt(i.cost.gold)}</b></li>
       ${i.cost.fragments ? `<li class="${i.fragsOk ? '' : 'missing'}"><span>🧩 Fragmentos</span><b>${i.frags}/${i.cost.fragments}</b></li>` : ''}
       ${rows}
     </ul>
     ${i.quartelOk ? '' : `<p class="lock-note">${icon('lock', 14)} ${i.quartelNeed}</p>`}
     <button class="gold wide" id="promo-go" ${ok ? '' : 'disabled'}>${ok ? 'Promover' : !i.quartelOk ? '🔒 Suba o Quartel' : !i.fragsOk ? 'Faltam fragmentos 🧩' : 'Falta material ou ouro'}</button>
     <button id="promo-back">Voltar</button>`,
    (box) => {
      const done = back ?? (() => openHero(ctx, heroId));
      box.querySelector('#promo-back')?.addEventListener('click', done);
      box.querySelector('#promo-go')?.addEventListener('click', async () => {
        const r = await ctx.act({ type: 'promote', heroId });
        if (r) sfx.level();
        done();
      });
    },
  );
}

/** Escolher o item de um espaço do herói. */
function openSlotPicker(ctx: PanelCtx, heroId: string, slot: ItemSlot) {
  const { state, act } = ctx;
  const current = state.equipment[heroId]?.[slot];
  const options = state.items.filter((i) => i.slot === slot).sort((a, b) => itemScore(b) - itemScore(a));
  const list = options
    .map((item) => {
      const owner = equippedBy(state, item.uid);
      const ownerName = owner ? heroDef(owner)?.name : '';
      return itemCard(
        item,
        ownerName ? `<small>Com: ${ownerName}</small>` : '',
        item.uid === current
          ? `${enhanceInfo(item).maxed ? '' : `<button class="gold" data-enh="${item.uid}">⬆️ Aprimorar +${(item.plus ?? 0) + 1} ${ppGain(powerIf(state, (s) => { const it = s.items.find((x) => x.uid === item.uid)!; it.plus = (it.plus ?? 0) + 1; }, heroId) - heroPower(state, heroId))}</button>`}<button data-unequip>Remover</button>`
          : `<button class="gold" data-equip="${item.uid}">Equipar ${ppGain(powerIf(state, (s) => equipItem(s, heroId, item.uid), heroId) - heroPower(state, heroId))}</button>`,
      );
    })
    .join('');
  openModal(
    `<h2>${slotIcon(slot, RARITY_TINT.comum, 20)} ${SLOT_LABEL[slot]} · ${heroDef(heroId)?.name}</h2>
     ${why('Itens dão atributos ao herói. <b>Aprimorar</b> (+1 até +10) aumenta os atributos do item em 10% por nível.')}
     ${options.length ? `<div class="cards scroll">${list}</div>` : '<p class="muted">Nenhum item deste tipo. Faça um na Forja!</p>'}
     <button id="slot-back">Voltar</button>`,
    (box) => {
      box.querySelector('#slot-back')?.addEventListener('click', () => openHero(ctx, heroId));
      box.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((b) =>
        b.addEventListener('click', async () => {
          await act({ type: 'equip', heroId, uid: b.dataset.equip! });
          openHero(ctx, heroId);
        }),
      );
      box.querySelector<HTMLButtonElement>('[data-enh]')?.addEventListener('click', (e) => {
        const uid = (e.currentTarget as HTMLButtonElement).dataset.enh!;
        openEnhance({
          getItem: () => ctx.state.items.find((i) => i.uid === uid),
          gold: () => ctx.state.gold,
          have: (id) => ctx.state.materials[id] ?? 0,
          run: () => act({ type: 'enhance', uid }),
          lock: (it) => enhanceLock(ctx.state, it),
          onClose: () => openSlotPicker(ctx, heroId, slot),
        });
      });
      box.querySelector('[data-unequip]')?.addEventListener('click', async () => {
        await act({ type: 'unequip', heroId, slot });
        openHero(ctx, heroId);
      });
    },
  );
}

// ───────────────────────── Forja (Fabricar · Itens · Materiais) ─────────────────────────

function renderForge(el: HTMLElement, ctx: PanelCtx) {
  const s = ctx.state;
  const canCraft = RECIPES.filter((r) => s.blueprints.includes(r.id) && !isWeakRecipe(s.blueprints, r) && checkCraft(s, r).ok).length;
  const matCount = Object.values(s.materials).filter((n) => n > 0).length;
  const canFuse = needText(s, 'oficina', 2) ? 0 : fusionGroups(s).length;
  el.innerHTML = `<div class="seg seg4">
      <button data-sub="synth" class="${forgeSub === 'synth' ? 'active' : ''}">${icon('hammer', 18)} Fabricar${canCraft ? ` <i class="dot-n">${canCraft}</i>` : ''}</button>
      <button data-sub="fuse" class="${forgeSub === 'fuse' ? 'active' : ''}">${needText(s, 'oficina', 2) ? icon('lock', 14) : '✨'} Fundir${canFuse ? ` <i class="dot-n">${canFuse}</i>` : ''}</button>
      <button data-sub="items" class="${forgeSub === 'items' ? 'active' : ''}">${icon('sword', 18, RARITY_TINT.raro)} Itens <small class="${s.items.length >= itemCap(s) ? 'bad' : ''}">${s.items.length}/${itemCap(s)}</small></button>
      <button data-sub="materials" class="${forgeSub === 'materials' ? 'active' : ''}">${icon('gear', 18, TIER_TINT[1])} Materiais <small>${matCount}</small></button>
    </div><div id="forge-body"></div>`;
  el.querySelectorAll<HTMLButtonElement>('[data-sub]').forEach((b) =>
    b.addEventListener('click', () => {
      forgeSub = b.dataset.sub as ForgeSub;
      ctx.rerender();
    }),
  );
  const body = el.querySelector<HTMLElement>('#forge-body')!;
  ({ synth: renderSynth, fuse: renderFuse, items: renderItems, materials: renderMaterials })[forgeSub](body, ctx);
}

function renderFuse(el: HTMLElement, ctx: PanelCtx) {
  const { state, act } = ctx;
  const order = (r: string) => -['comum', 'incomum', 'raro', 'epico'].indexOf(r);
  const groups = fusionGroups(state).sort((a, b) => order(a[0].rarity) - order(b[0].rarity) || SLOTS.indexOf(a[0].slot) - SLOTS.indexOf(b[0].slot));
  const fuseLock = needText(state, 'oficina', 2);
  if (fuseLock) {
    el.innerHTML = `<div class="empty-state">${icon('lock', 40)}<p><b>Fundir está trancado</b><br>${fuseLock}</p></div>`;
    return;
  }
  const intro = `${why('Raridade maior = atributos maiores (Raro ≈ 1,7×, Épico ≈ 2,3× do Comum). Fundir transforma repetidos em raridade melhor.')}<p class="hint">3 itens do <b>mesmo tipo</b> e <b>mesma raridade</b> → 1 da raridade seguinte. Se falhar, o <b>melhor volta</b> e a próxima ganha <b>+10%</b>.</p>`;
  if (!groups.length) {
    el.innerHTML = `${intro}<div class="empty-state">✨<p>Nenhum grupo de 3 ainda.<br>Fabrique itens repetidos ou ganhe nos baús e no Bunker.</p></div>`;
    return;
  }
  el.innerHTML = `${intro}<div class="fuse-list">${groups.map((g, gi) => {
    const uids = autoPick(state, g)!;
    const picked = uids.map((u) => g.find((i) => i.uid === u)!);
    const rarity = g[0].rarity;
    const to = nextRarity(rarity)!;
    const chance = Math.round(fusionChance(state, rarity) * 100);
    const luck = state.fusionLuck?.[rarity] ?? 0;
    const cost = fusionCost(picked);
    const essOk = !cost.essence || (state.materials[cost.essence.id] ?? 0) >= cost.essence.qty;
    const ok = state.gold >= cost.gold && essOk;
    const plus = picked.some((i) => (i.plus ?? 0) > 0);
    return `<div class="fuse-card">
      <div class="fuse-head">${slotIcon(g[0].slot, RARITY_TINT[rarity], 26)}
        <span><b style="color:${RARITY_TINT[rarity]}">${g.length}× ${RARITY_LABEL[rarity]}</b> → <b style="color:${RARITY_TINT[to]}">${RARITY_LABEL[to]}</b></span>
        <em class="fuse-chance">${chance}%${luck ? ` <small>(+${luck * 10}% sorte)</small>` : ''}</em></div>
      <ul class="fuse-items">${picked.map((i, k) => `<li>${itemName(i)} · Nv ${i.level}${equippedBy(state, i.uid) ? ` · com ${heroDef(equippedBy(state, i.uid)!)?.name}` : ''}${k === 0 ? ' <i>(fica se falhar)</i>' : ''}</li>`).join('')}</ul>
      ${plus ? `<small class="warn">⚠ Itens aprimorados: o resultado volta a +0.</small>` : ''}
      <button class="gold" data-fuse="${gi}" ${ok ? '' : 'disabled'}>✨ Fundir · ${coin(cost.gold, 12)}${cost.essence ? ` · ${materialById(cost.essence.id)?.name} ×${cost.essence.qty}` : ''}</button>
    </div>`;
  }).join('')}</div>`;
  el.querySelectorAll<HTMLButtonElement>('[data-fuse]').forEach((b) =>
    b.addEventListener('click', async () => {
      const g = groups[Number(b.dataset.fuse)];
      const uids = autoPick(ctx.state, g)!;
      b.disabled = true;
      const r = await act({ type: 'fuse', uids });
      if (r?.type !== 'fuse') return;
      const it = r.result.item;
      toast(r.result.success
        ? `✨ Deu certo! ${itemName(it)} ${RARITY_LABEL[it.rarity]} · Nv ${it.level}`
        : `💥 Falhou (${Math.round(r.result.chance * 100)}%). ${itemName(it)} voltou — próxima +10%.`);
    }),
  );
}

let itemFilter: ItemSlot | 'all' = 'all';
let confirmDismantle: string | null = null;
let confirmExtras = false;

function slotChips(attr: string, current: string, all: string) {
  return `<div class="chips">
    <button data-${attr}="all" class="${current === 'all' ? 'active' : ''}">${all}</button>
    ${SLOTS.map((s) => `<button data-${attr}="${s}" class="${current === s ? 'active' : ''}">${slotIcon(s, RARITY_TINT.comum, 18)}</button>`).join('')}
  </div>`;
}

function renderItems(el: HTMLElement, ctx: PanelCtx) {
  const { state, act, rerender } = ctx;
  const items = state.items.filter((i) => itemFilter === 'all' || i.slot === itemFilter).sort((a, b) => itemScore(b) - itemScore(a));
  const extras = extraItems(state).length;
  const extrasBtn = extras
    ? `<div class="extras-row">${confirmExtras
        ? `<button class="danger" id="extras-go">♻️ Confirmar: desmontar ${extras} ${extras === 1 ? 'item' : 'itens'}</button><button id="extras-no">Cancelar</button>`
        : `<button id="extras-ask">♻️ Desmontar sobras (${extras})</button>`}
        <small>Fica com os 5 melhores de cada tipo, os equipados, os aprimorados e épicos+.${fusionGroups(state).length ? ' <b>Dica: antes, veja ✨ Fundir.</b>' : ''}</small></div>`
    : '';
  const full = state.items.length >= itemCap(state) ? `<p class="lock-note">🎒 Mochila cheia (${state.items.length}/${itemCap(state)}) — itens novos fracos viram ouro. Funda, desmonte ou suba o 📦 Armazém.</p>` : '';
  el.innerHTML = `${full}${why('<b>⬆️ Aprimorar</b>: cada +1 dá +10% nos atributos do item. A 🔨 Oficina decide até que + dá. Comece pela arma de quem mais bate.')}${extrasBtn}${slotChips('filter', itemFilter, `Todos (${state.items.length})`)}
    ${items.length
      ? `<div class="cards">${items.map((item) => {
          const owner = equippedBy(state, item.uid);
          const info = enhanceInfo(item);
          const locked = !info.maxed && !!enhanceLock(state, item);
          const enh = `<button class="${info.maxed || locked ? '' : 'gold'}" data-enhance="${item.uid}" ${info.maxed ? 'disabled' : ''}>${info.maxed ? 'Máx. +10' : locked ? `${icon('lock', 12)} +${info.plus + 1}` : `⬆️ +${info.plus + 1}`}</button>`;
          const second = owner
            ? `<button disabled>Com ${heroDef(owner)?.name}</button>`
            : confirmDismantle === item.uid
              ? `<button class="danger" data-dismantle="${item.uid}">Confirmar?</button>`
              : `<button data-ask="${item.uid}">♻️ Desmontar</button>`;
          return itemCard(item, '', enh + second);
        }).join('')}</div>`
      : `<div class="empty-state">${icon('sword', 48, RARITY_TINT.comum)}<p>Sem itens ainda.<br>Fabrique em <b>Fabricar</b> ou ganhe no Bunker.</p></div>`}`;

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
        lock: (it) => enhanceLock(ctx.state, it),
      });
    }),
  );
  el.querySelector('#extras-ask')?.addEventListener('click', () => {
    confirmExtras = true;
    rerender();
  });
  el.querySelector('#extras-no')?.addEventListener('click', () => {
    confirmExtras = false;
    rerender();
  });
  el.querySelector<HTMLButtonElement>('#extras-go')?.addEventListener('click', async (e) => {
    confirmExtras = false;
    (e.currentTarget as HTMLButtonElement).disabled = true;
    const r = await act({ type: 'dismantleExtras' });
    if (r?.type === 'dismantle') {
      const mats = Object.values(r.materials).reduce((a, b) => a + b, 0);
      toast(`♻️ ${r.count} itens desmontados: +${r.gold.toLocaleString('pt-BR')} ouro e ${mats} materiais`);
    }
  });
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

function renderMaterials(el: HTMLElement, { state, act }: PanelCtx) {
  const sale = sellPreview(state.materials);
  const groups = FAMILIES.map((fam) => {
    const tiles = MATERIALS.filter((m) => m.family === fam && (state.materials[m.id] ?? 0) > 0).map((m) => {
      const n = state.materials[m.id];
      const canRefine = m.tier < 4 && n >= REFINE_INPUT && state.gold >= refineCost(m.tier);
      return `<div class="mat-tile t${m.tier}">
        ${materialIcon(m.family, m.tier, 32)}
        <b>${fmt(n)}</b><small>${m.name}</small><i class="tier">T${m.tier}</i>
        ${m.tier < 4 ? `<button class="mini" data-refine="${m.id}" ${canRefine ? '' : 'disabled'}>${REFINE_INPUT}→1 · ${coin(refineCost(m.tier), 12)}</button>` : ''}
      </div>`;
    });
    return tiles.length ? tiles.join('') : '';
  }).join('');
  el.innerHTML = groups
    ? `${why('Materiais servem para <b>fabricar</b>, <b>aprimorar</b>, <b>promover ★</b> e <b>construir na Base</b>. Sobrando? Refine em tier maior.')}<p class="hint">Refinar: ${REFINE_INPUT} iguais → 1 do tier seguinte (cor mais rara).</p>
       ${sale.count ? `<div class="extras-row"><span>📦 <b>${fmt(sale.count)}</b> sobrando (acima de ${SELL_KEEP} de cada)</span><button id="sell-extras" class="gold small-btn">Vender · ${coin(sale.gold, 12)}</button></div>` : ''}
       <div class="mat-grid">${groups}</div>`
    : `<div class="empty-state">${materialIcon('metal', 1, 48)}<p>Ainda sem materiais.<br>Deixe os heróis lutarem!</p></div>`;
  el.querySelectorAll<HTMLButtonElement>('[data-refine]').forEach((b) =>
    b.addEventListener('click', () => void act({ type: 'refine', id: b.dataset.refine! })),
  );
  el.querySelector('#sell-extras')?.addEventListener('click', () =>
    openModal(
      `<h2>📦 Vender sobras</h2>
       <p>Vende <b>${fmt(sale.count)}</b> materiais por <b>${coin(sale.gold, 16)}</b>.</p>
       ${why(`Fica <b>${SELL_KEEP} de cada</b> para fabricar, aprimorar e promover. O ouro vira ★, Base e treino.`)}
       <div class="row2"><button id="sell-no">Agora não</button><button id="sell-yes" class="gold">Vender</button></div>`,
      (box) => {
        box.querySelector('#sell-no')?.addEventListener('click', closeModal);
        box.querySelector('#sell-yes')?.addEventListener('click', async () => {
          const r = await act({ type: 'sellExtras' });
          closeModal();
          if (r?.type === 'sell') toast(`+${fmt(r.gold)} de ouro`);
        });
      },
    ),
  );
}

let synthFilter: ItemSlot | 'all' = 'all';
let selectedRecipe: string | null = null;
let catalysts: string[] = [];
/** Receita fraca com essência boa: o primeiro toque em Fabricar só avisa. */
let wasteConfirm = false;

function costChips(state: GameState, recipe: Recipe, extra: string[] = []) {
  const need: Record<string, number> = { ...recipe.cost };
  for (const id of extra) need[id] = (need[id] ?? 0) + 1;
  return Object.entries(need)
    .map(([id, n]) => {
      const m = materialById(id)!;
      const have = state.materials[id] ?? 0;
      return `<span class="cost ${have >= n ? 'ok' : 'bad'}">${materialIcon(m.family, m.tier, 16)} ${m.name} <b>${Math.min(have, 999)}/${n}</b></span>`;
    })
    .join('');
}

function renderSynth(el: HTMLElement, ctx: PanelCtx) {
  const { state } = ctx;
  const known = RECIPES.filter((r) => state.blueprints.includes(r.id));
  if (!selectedRecipe || !state.blueprints.includes(selectedRecipe)) {
    const strong = known.filter((r) => !isWeakRecipe(state.blueprints, r));
    selectedRecipe = (strong.find((r) => checkCraft(state, r).ok) ?? strong[0] ?? known[0])?.id ?? null;
    catalysts = [];
  }
  catalysts = catalysts.filter((id, i) => (state.materials[id] ?? 0) > catalysts.slice(0, i).filter((x) => x === id).length);
  const recipe = selectedRecipe ? recipeById(selectedRecipe)! : null;
  const list = RECIPES.filter((r) => synthFilter === 'all' || r.slot === synthFilter);

  let detail = '';
  if (recipe) {
    const check = checkCraft(state, recipe, catalysts);
    const chances = rarityChances(catalysts);
    const essences = MATERIALS.filter((m) => m.family === 'essencia' && (state.materials[m.id] ?? 0) - catalysts.filter((x) => x === m.id).length > 0);
    const reason = check.locked ? '🔒 Suba a Oficina' : check.missing.length ? 'Falta material' : check.goldMissing ? `Falta ${fmt(check.goldMissing)} de ouro` : '';
    const weak = isWeakRecipe(state.blueprints, recipe);
    const strongCats = catalysts.filter((id) => (materialById(id)?.tier ?? 1) >= 2);
    wasteConfirm = weak && strongCats.length > 0;
    const weakNote = weak
      ? `<p class="warn-line">⚠️ Item <b>Nv ${recipeLevel(recipe)}</b> — você já tem receita de <b>Nv ${bestRecipeLevel(state.blueprints, recipe.slot)}</b> para ${SLOT_LABEL[recipe.slot].toLowerCase()}. Sai fraco; só serve para fundir ou desmontar.${strongCats.length ? ' <b>Não gaste essência boa nele.</b>' : ''}</p>`
      : '';
    const bars = (['comum', 'incomum', 'raro', 'epico', 'lendario'] as Rarity[])
      .map((r) => `<i class="b-${r}" style="flex:${Math.max(chances[r], 0.4)}" title="${RARITY_LABEL[r]} ${chances[r].toFixed(1)}%"></i>`)
      .join('');
    const sr = statRange(recipe, 'comum');
    const srL = statRange(recipe, 'lendario');
    detail = `<div class="recipe-detail">
      <div class="rd-head">
        <div class="rd-icon">${slotIcon(recipe.slot, tierTint(recipe), 44)}</div>
        <div><b>${recipe.name}${weak ? '<i class="weak-tag">fraco</i>' : ''}</b><small>${SLOT_LABEL[recipe.slot]} · Nv ${recipeLevel(recipe)} · ${recipe.basic ? 'Básico' : `T${recipe.tier}`}</small>
        <small>${STAT_LABEL[sr.primary]} <b>${sr.primaryRange[0]}–${srL.primaryRange[1]}</b></small></div>
      </div>
      <div class="costs">${costChips(state, recipe)}<span class="cost ${state.gold >= recipe.gold ? 'ok' : 'bad'}">${icon('coin', 16)} <b>${fmt(recipe.gold)}</b></span></div>
      <div class="chance-bar">${bars}</div>
      <div class="chance-legend">${(['comum', 'incomum', 'raro', 'epico', 'lendario'] as Rarity[]).map((r) => `<span class="t-${r}">${RARITY_LABEL[r]} ${chances[r] < 1 ? chances[r].toFixed(1) : chances[r].toFixed(0)}%</span>`).join('')}</div>
      <div class="catalysts">
        <small>${icon('crystal', 14, TIER_TINT[2])} Catalisadores ${catalysts.length}/${MAX_CATALYSTS} — Essência aumenta a chance de raridade alta</small>
        <div class="mat-chips">
          ${catalysts.map((id, i) => `<button class="mat-chip on" data-cat-del="${i}">${materialById(id)!.name} ✕</button>`).join('')}
          ${catalysts.length < MAX_CATALYSTS ? essences.map((m) => `<button class="mat-chip" data-cat-add="${m.id}">${materialIcon(m.family, m.tier, 14)} + ${m.name} (${(state.materials[m.id] ?? 0) - catalysts.filter((x) => x === m.id).length})</button>`).join('') : ''}
        </div>
      </div>
      ${weakNote}
      ${check.locked ? `<p class="lock-note">${icon('lock', 14)} T${recipe.tier}: ${check.locked}</p>` : ''}
      ${state.items.length >= itemCap(state) ? `<p class="lock-note">🎒 Mochila cheia (${state.items.length}/${itemCap(state)}) — funda, desmonte ou suba o 📦 Armazém.</p>` : ''}
      <button id="do-craft" class="${wasteConfirm ? '' : 'gold'} wide big-btn" ${check.ok ? '' : 'disabled'}>${check.ok ? `${icon('hammer', 20)} ${wasteConfirm ? 'Fabricar mesmo assim' : 'Fabricar'}` : reason}</button>
      <small class="muted center block">Épico garantido em ${BALANCE.synth.pityEpicAfter - state.pity} fabricações</small>
    </div>`;
  }

  el.innerHTML = `${detail}
    <div class="section-head"><h2>${icon('scroll', 18)} Receitas <small>${known.length}/${RECIPES.length}</small></h2></div>
    ${slotChips('rfilter', synthFilter, 'Todas')}
    <div class="recipe-grid">${list.map((r) => {
      if (!state.blueprints.includes(r.id)) return `<div class="recipe-tile locked">${icon('lock', 26)}<small>${SLOT_LABEL[r.slot]} T${r.tier}</small></div>`;
      const tierLock = !!checkCraft(state, r).locked;
      const weakR = isWeakRecipe(state.blueprints, r);
      const ok = checkCraft(state, r).ok && !weakR;
      return `<button class="recipe-tile ${r.id === selectedRecipe ? 'active' : ''} ${ok ? 'can' : ''} ${weakR ? 'weak' : ''}" data-recipe="${r.id}">
        ${ok ? '<i class="tag-ok">✓</i>' : ''}${slotIcon(r.slot, tierTint(r), 32)}<small>${r.name}</small>${weakR ? '<i class="weak-tag">fraco</i>' : ''}${tierLock ? `<i class="weak-tag lock-tag">🔒T${r.tier}</i>` : ''}</button>`;
    }).join('')}</div>
    <p class="hint">Receitas novas saem de ${chestIcon('receitas', 16)} baús de receitas.</p>
    ${why('Itens deixam os heróis mais fortes (+PP). Receita de tier maior = item de nível maior. <b>Essência</b> como catalisador aumenta a chance de raridade alta.')}`;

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
      document.getElementById('panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

// ───────────────────────── Baús e missões ─────────────────────────

function untilMidnight() {
  const now = new Date();
  const br = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const mins = 24 * 60 - (br.getHours() * 60 + br.getMinutes());
  return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
}

function renderChests(el: HTMLElement, ctx: PanelCtx) {
  const s = ctx.state;
  const d = s.daily;
  const missions = (d?.missions ?? []).map((m) => {
    const done = m.progress >= m.target;
    const pct = Math.round((m.progress / m.target) * 100);
    const btn = m.claimed
      ? '<span class="claimed-mark">✅</span>'
      : `<button class="${done ? 'gold' : ''}" data-claim="${m.id}" ${done ? '' : 'disabled'}>${done ? 'Pegar' : `${pct}%`}</button>`;
    return `<li class="mission ${m.claimed ? 'claimed' : ''} ${done && !m.claimed ? 'ready' : ''}">
      <span class="m-icon">${missionIcon(m.kind)}</span>
      <div class="m-body"><span>${MISSION_TEXT[m.kind](m.target)}</span>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <small class="muted">${chestIcon(m.reward, 14)} ${CHEST_LABEL[m.reward]} + ${coin(m.gold, 12)}</small></div>
      ${btn}</li>`;
  }).join('');
  const allClaimed = !!d && d.missions.every((m) => m.claimed);
  const bonus = d?.bonusClaimed
    ? '<p class="muted center">⭐ Bônus do dia recolhido — volte amanhã!</p>'
    : `<button class="wide ${allClaimed ? 'gold' : ''}" data-claim="all" ${allClaimed ? '' : 'disabled'}>⭐ Completar as 3 → ${chestIcon('ouro', 18)} + ${chestIcon('heroi', 18)}</button>`;

  const tile = (kind: string, label: string, n: number, attr: string) =>
    `<button class="chest-tile c-${kind} ${n ? 'has' : ''}" ${attr} ${n ? '' : 'disabled'}>
      ${n ? `<i class="count">×${n}</i>` : ''}${chestIcon(kind, 48)}<small>${label}</small></button>`;

  el.innerHTML = `
    <div class="section-head"><h2>${icon('chest', 20, ['#f5b82e', '#c47f12'])} Seus baús <small>${totalChests(s.chests)}/${CHEST_CAP}</small></h2></div>
    <div class="chest-grid">
      ${tile('heroi', 'Herói', s.heroChests, 'data-special="hero"')}
      ${tile('receitas', 'Receitas', s.recipeChests, 'data-special="recipe"')}
      ${CHEST_TIERS.map((t) => tile(t, CHEST_LABEL[t].replace('Baú de ', ''), s.chests[t], `data-open="${t}"`)).join('')}
    </div>
    <p class="hint">Caem de chefes, zumbis anômalos ✨, missões e objetivos. Toque para abrir.</p>
    ${why('Baús dão ouro, materiais, itens e <b>receitas novas</b>. Baú de herói traz heróis novos ou 🧩 fragmentos (para promover ★ heróis raros).')}
    ${albumSection(s)}
    <div class="section-head"><h2>${icon('target', 20)} Missões do dia</h2><small class="muted">novas em ${untilMidnight()}</small></div>
    <ul class="list missions">${missions || '<li class="muted">A carregar…</li>'}</ul>
    ${bonus}`;

  bindAlbumSection(el, ctx, ctx.rerender);
  const busy = () => el.querySelectorAll<HTMLButtonElement>('[data-special],[data-open],[data-claim]').forEach((x) => (x.disabled = true));
  el.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      if (await ctx.act({ type: 'claimMission', id: b.dataset.claim! })) sfx.coin();
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-special]').forEach((b) =>
    b.addEventListener('click', async () => {
      busy();
      b.classList.add('opening');
      const r = await ctx.act({ type: b.dataset.special === 'hero' ? 'openHeroChest' : 'openRecipeChest' });
      if (r?.type === 'heroChest') revealHero(r.result, ctx.rerender);
      else if (r?.type === 'recipeChest') revealRecipe(r.result, ctx.rerender);
    }),
  );
  el.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) =>
    b.addEventListener('click', async () => {
      busy();
      b.classList.add('opening');
      const r = await ctx.act({ type: 'openChest', tier: b.dataset.open as 'madeira' });
      if (r?.type === 'openChest') revealChest('🎁 Baú', '', { ...r.rewards, chest: r.rewards.tier }, ctx.rerender);
    }),
  );
}

// ───────────────────────── Bunker ─────────────────────────

let bunkerArt = '';
function renderBunker(el: HTMLElement, { state, startBunker, bunkerRunning }: PanelCtx) {
  bunkerArt ||= drawBunkerBackground().toDataURL();
  const free = state.lastBunkerDay !== todayKey();
  const running = bunkerRunning();
  const entry = free ? 'Grátis' : state.bunkerKeys > 0 ? `${icon('key', 14)} 1` : null;
  const zone = bunkerZone(state);
  const need = bunkerPowerNeeded(zone);
  const have = groupPower(state);
  const strong = have >= need;
  const pct = Math.min(100, Math.round((have / need) * 100));
  el.innerHTML = `
    <div class="entry-row">
      <span class="pill ${free ? 'ok' : ''}">${free ? '✅ Entrada grátis hoje' : '⏳ Grátis usada'}</span>
      <span class="pill">${icon('key', 16)} ${state.bunkerKeys}/${BALANCE.bunkerKey.maxStored}</span>
    </div>
    <div class="pp-need ${strong ? 'ok' : ''}">
      <div class="pp-row"><span>Precisa ${pp(need, 14)}</span><span>Sua equipe ${pp(have, 14)}</span></div>
      <div class="pp-bar"><i style="width:${pct}%"></i></div>
      <small>${strong ? '✅ Equipe forte o bastante para concluir.' : `🔒 Faltam <b>${(need - have).toLocaleString('pt-BR')} PP</b> — treine, equipe itens ou promova ★.`}</small>
    </div>
    ${why('1 entrada grátis por dia. Limpar as 6 salas dá <b>baú de ouro</b>, <b>2 itens</b> e <b>uma receita nova</b> garantida.')}
    <p class="hint">${TOTAL_ROOMS - 1} salas + chefe · zumbis da zona ${zone} · entre salas recupera 30% da vida. Mais longe = baú melhor.</p>
    <div class="bunker-list">${BUNKER_TYPES.map((t) => {
      const open = isUnlocked(state, t);
      return `<div class="bunker-card ${open ? '' : 'locked'}" style="background-image:linear-gradient(90deg,#14121cee 30%,#14121c66),url(${bunkerArt})">
        <span class="b-big">${t.icon}</span>
        <div class="b-text"><b>${t.name}</b><small>${t.focus}</small></div>
        ${open
          ? `<button class="gold" data-bunker="${t.id}" ${entry && strong && !running ? '' : 'disabled'}>${running ? 'Em curso…' : !strong ? `${icon('lock', 14)} PP baixo` : entry ? `Entrar · ${entry}` : 'Sem entradas'}</button>`
          : `<button disabled class="lock-btn">${icon('lock', 14)} ${bunkerLock(state, t)}</button>`}
      </div>`;
    }).join('')}</div>
    ${!entry ? '<p class="hint">Nova entrada grátis à meia-noite (Brasília). Chaves caem raramente dos zumbis.</p>' : ''}`;
  el.querySelectorAll<HTMLButtonElement>('[data-bunker]').forEach((b) => b.addEventListener('click', () => startBunker(b.dataset.bunker as BunkerTypeId)));
}

// ───────────────────────── Base ─────────────────────────

const BUILD_ICON: Record<string, string> = {
  arsenal: icon('sword', 36, RARITY_TINT.lendario),
  enfermaria: icon('heart', 36),
  radio: icon('chip', 36, TIER_TINT[3]),
  armazem: icon('chest', 36, ['#b07a40', '#6a4520']),
  oficina: icon('hammer', 36),
};

/** Linha de custo: ouro + material (tiers acima também servem). */
function costLine(state: GameState, b: Building, lv: number) {
  const cost = buildCost(b, lv, state.zone);
  const cap = goldCap(state);
  const mats = Object.entries(cost.materials).map(([m, n]) => {
    const mt = materialById(m)!;
    const have = matHave(state.materials, m);
    return `<span class="${have >= n ? '' : 'bad'}">${materialIcon(mt.family, mt.tier, 12)}${fmt(have)}/${fmt(n)}</span>`;
  });
  const goldTxt = `<span class="${state.gold >= cost.gold ? '' : 'bad'}">${coin(cost.gold, 12)}</span>`;
  const overCap = cost.gold > cap ? `<small class="lock-note">📦 Custa mais do que o Armazém guarda (${fmt(cap)}) — suba o Armazém</small>` : '';
  return `<small class="muted cost-line">${goldTxt} · ${mats.join(' ')} <i>(ou tier melhor)</i></small>${overCap}`;
}

/** O que o próximo QG libera nos outros prédios. */
function qgUnlocks(lv: number) {
  return BUILDINGS.filter((x) => x.id !== 'qg' && (x.maxByQg[lv] ?? 0) > (x.maxByQg[lv - 1] ?? 0))
    .map((x) => `${x.icon} ${x.name} até Nv${x.maxByQg[lv]}`)
    .join(' · ');
}

function buildingCard(state: GameState, b: Building) {
  const lv = campLevel(state, b.id);
  const cap = maxLevelNow(state, b);
  const maxed = lv >= b.max;
  const blocked = !maxed && lv >= cap;
  const ok = canBuild(state, b);
  const lock = blocked ? lockPath(state, b, lv + 1) : '';
  const isQg = b.id === 'qg';
  const now = isQg ? `Capítulos vencidos: ${lv - 1}` : lv > 0 ? b.effect(lv) : 'Não construído';
  const next = maxed ? '' : isQg ? `🔓 ${qgUnlocks(lv) || 'tudo no máximo'}` : `→ <b class="up">${b.effect(lv + 1)}</b>`;
  return `<div class="building ${ok ? 'can' : ''} ${blocked ? 'blocked' : ''} ${isQg ? 'qg' : ''}">
    <span class="b-icon">${BUILD_ICON[b.id] ?? b.icon}</span>
    <div class="b-body">
      <b>${b.name} <small>Nv ${lv}${isQg ? `/${b.max}` : `/${cap}${cap < b.max ? ` <i class="muted">(máx. ${b.max})</i>` : ''}`}</small></b>
      <small>${now}</small>
      ${next ? `<small>${next} ${maxed || isQg ? '' : buildWhy(state, b.id)}</small>` : ''}
      <div class="bar"><i style="width:${(lv / b.max) * 100}%"></i></div>
      ${maxed ? '' : blocked ? `<small class="lock-note">${icon('lock', 12)} ${lock || 'Suba o QG'}</small>` : costLine(state, b, lv)}
    </div>
    <button data-build="${b.id}" class="${ok ? 'gold' : ''}" ${ok ? '' : 'disabled'}>${maxed ? 'Máx.' : blocked ? icon('lock', 18) : icon('up', 18)}</button>
  </div>`;
}

function renderCamp(el: HTMLElement, ctx: PanelCtx) {
  const { state, act } = ctx;
  const p = state.prestige;
  const best = Math.max(p.runBest, state.zone);
  const gain = medalsFor(best);
  const gCap = goldCap(state);
  const mCap = matCap(state);
  const fullMats = Object.values(state.materials).filter((n) => n >= mCap).length;
  const iCap = itemCap(state);
  const unlockers = BUILDINGS.filter((b) => ['qg', 'oficina', 'quartel', 'armazem', 'radio'].includes(b.id));
  const bonus = BUILDINGS.filter((b) => !unlockers.includes(b));
  el.innerHTML = `
    <div class="section-head"><h2>${icon('house', 20)} Base</h2></div>
    ${why('Cada prédio <b>libera</b> algo. O 🏛️ <b>QG</b> só sobe vencendo o <b>chefe de cada capítulo</b> — e decide até onde os outros sobem.')}
    <div class="storage">
      <span class="${state.gold >= gCap * 0.98 ? 'bad' : ''}">${icon('coin', 16)} ${fmt(state.gold)}/${fmt(gCap)}</span>
      <span class="${fullMats ? 'bad' : ''}">${icon('gear', 16, TIER_TINT[1])} ${fmt(mCap)} por material${fullMats ? ` · ${fullMats} cheio${fullMats > 1 ? 's' : ''}` : ''}</span>
      <span class="${state.items.length >= iCap ? 'bad' : ''}">🎒 ${state.items.length}/${iCap} itens</span>
      <span>🌙 ${campLevel(state, 'armazem') + 6}h fora</span>
    </div>
    <div class="buildings">${unlockers.map((b) => buildingCard(state, b)).join('')}</div>
    <div class="section-head"><h2>💪 Bônus da equipe</h2></div>
    <div class="buildings">${bonus.map((b) => buildingCard(state, b)).join('')}</div>
    <div class="evac">
      <div class="evac-head">${icon('medal', 40)}
        <div><b>Evacuação</b>
        <small><b class="gold-t">${p.medals}</b> medalhas · +${Math.round(p.medals * MEDAL_ATK * 100)}% força · +${Math.round(p.medals * MEDAL_GOLD * 100)}% ouro</small></div>
      </div>
      <small class="muted">Recomeça na zona 1 com bônus para sempre. Mantém itens, ★, Base, heróis, receitas e baús.</small>
      <button id="evac-go" class="${gain ? 'gold' : ''}" ${gain ? '' : 'disabled'}>${gain ? `🚁 Evacuar → +${gain} 🎖️` : `${icon('lock', 14)} Chegue à zona ${EVAC_MIN_ZONE}`}</button>
    </div>`;
  el.querySelector('#evac-go')?.addEventListener('click', () => openEvacuate(ctx, gain, best));
  el.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((b) => b.addEventListener('click', () => void act({ type: 'build', id: b.dataset.build! })));
}

/** O que cada construção dá, em termos que o jogador sente. */
function buildWhy(state: GameState, id: string) {
  if (id === 'arsenal' || id === 'enfermaria') return ppGain(powerIf(state, (s) => { s.camp[id] = (s.camp[id] ?? 0) + 1; }) - groupPower(state));
  return '';
}

function openEvacuate(ctx: PanelCtx, gain: number, best: number) {
  const s = ctx.state;
  const after = s.prestige.medals + gain;
  // O ouro some ao evacuar, mas ★ e Base ficam: avisa o que dá para comprar antes.
  const promos = s.recruited.filter((id) => canPromote(s, id)).map((id) => heroDef(id)!);
  const builds = BUILDINGS.filter((b) => canBuild(s, b));
  const warn = promos.length || builds.length
    ? `<div class="evac-warn">⚠️ Você vai perder <b>${fmt(s.gold)} de ouro</b>. Gaste antes no que <b>fica para sempre</b>:
         <ul>${promos.map((h) => `<li>★ Promover <b>${h.name}</b></li>`).join('')}${builds.map((b) => `<li>${b.icon} ${b.name} Nv ${campLevel(s, b.id) + 1}</li>`).join('')}</ul>
         <div class="row2">${promos.length ? `<button id="evac-promo" class="gold">★ Promover ${promos[0].name}</button>` : ''}${builds.length ? `<button id="evac-build" class="gold">${builds[0].icon} Construir</button>` : ''}</div>
       </div>`
    : '';
  openModal(
    `<h2>🚁 Evacuar o bunker?</h2>
     <p>Você chegou à <b>zona ${best}</b>. O helicóptero leva a equipe de volta ao início, mais forte.</p>
     ${warn}
     <ul class="list">
       <li><span>🎖️ Medalhas</span><b>${s.prestige.medals} → ${after}</b></li>
       <li><span>⚔️ Força da equipe</span><b>+${Math.round(after * MEDAL_ATK * 100)}%</b></li>
       <li><span>${icon('coin', 16)} Ouro ganho</span><b>+${Math.round(after * MEDAL_GOLD * 100)}%</b></li>
     </ul>
     <h3>Recomeça</h3>
     <p class="muted small">Zona 1 · ouro ${fmt(s.gold)} → 0 · níveis dos heróis → 1</p>
     <h3>Fica</h3>
     <p class="muted small">Itens e aprimoramentos, ★, Base, heróis, receitas, materiais, baús e missões.</p>
     <div class="row2"><button id="evac-no">Ainda não</button><button id="evac-yes" class="${warn ? '' : 'gold'}">${warn ? 'Evacuar mesmo assim' : 'Evacuar!'}</button></div>`,
    (box) => {
      box.querySelector('#evac-no')?.addEventListener('click', closeModal);
      box.querySelector('#evac-promo')?.addEventListener('click', () => openPromote(ctx, promos[0].id, () => openEvacuate(ctx, gain, best)));
      box.querySelector('#evac-build')?.addEventListener('click', async () => {
        await ctx.act({ type: 'build', id: builds[0].id });
        openEvacuate(ctx, gain, best);
      });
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
  seconds: number; kills: number; gold: number; keys: number; materials: Record<string, number>; leveled: string[]; limitHours?: number; lostGold?: number;
}) {
  const h = Math.floor(r.seconds / 3600);
  const m = Math.round((r.seconds % 3600) / 60);
  const mats = Object.entries(r.materials)
    .map(([id, n]) => {
      const mt = materialById(id);
      return `<div class="mat-tile mini-tile">${mt ? materialIcon(mt.family, mt.tier, 24) : ''}<b>+${fmt(n)}</b><small>${mt?.name ?? id}</small></div>`;
    })
    .join('');
  const names = r.leveled.map((id) => HEROES.find((x) => x.id === id)?.name).filter(Boolean).join(', ');
  return `
    <h2>Enquanto você estava fora</h2>
    <p class="muted">${h > 0 ? `${h}h ` : ''}${m}min · limite ${r.limitHours ?? BALANCE.offlineMaxHours}h (📦 Armazém)</p>
    <div class="big-gains">
      <span>🧟<b>${fmt(r.kills)}</b><small>abatidos</small></span>
      <span>${icon('coin', 28)}<b>+${fmt(r.gold)}</b><small>ouro</small></span>
      ${r.keys > 0 ? `<span>${icon('key', 28)}<b>+${r.keys}</b><small>chave</small></span>` : ''}
    </div>
    ${r.lostGold ? `<p class="lock-note">📦 Armazém cheio: <b>${fmt(r.lostGold)}</b> de ouro não coube. Suba o Armazém na Base.</p>` : ''}
    ${mats ? `<div class="mat-grid small">${mats}</div>` : ''}
    ${names ? `<p>${icon('up', 16)} Subiram de nível: <b>${names}</b></p>` : ''}
    <button id="close-offline" class="gold wide">Coletar</button>`;
}
