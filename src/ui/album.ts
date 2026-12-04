/** Álbum na interface: resumo na aba Baús e a coleção completa num modal. */
import { ALBUM_CATS, albumCount, albumGold, albumReady, albumTotal, isClaimed, MILESTONES, SECRET_HERO, type AlbumCat, type AlbumReward, type Milestone } from '../core/album';
import type { GameState } from '../core/state';
import type { Action, ActionResult } from '../core/actions';
import { ALBUM_HEROES, HEROES } from '../data/heroes';
import { RECIPES } from '../data/recipes';
import { CHAPTERS, chaptersDone } from '../data/campaign';
import { heroPortrait } from '../art/sprites';
import { chestIcon, icon, slotIcon, TIER_TINT } from '../art/icons';
import { CHEST_LABEL } from './chest';
import { fmt, openModal, tierBadge } from './common';
import { toast } from './account';

interface AlbumCtx {
  state: GameState;
  act: (a: Action) => Promise<ActionResult | null>;
}

export function rewardLabel(r: AlbumReward, state: GameState) {
  const parts: string[] = [];
  if (r.chest) parts.push(`${chestIcon(r.chest, 14)} ${CHEST_LABEL[r.chest]}`);
  if (r.heroChests) parts.push(`${chestIcon('heroi', 14)} Baú de herói`);
  if (r.recipeChests) parts.push(`${chestIcon('receitas', 14)} Baú de receitas`);
  if (r.gold) parts.push(`${icon('coin', 14)} ${fmt(albumGold(state))}`);
  if (r.secret) parts.push('🔒 Heroína secreta');
  return parts.join(' + ');
}

const catLabel = (cat: Milestone['cat']) => (cat === 'all' ? 'Álbum completo' : ALBUM_CATS.find((c) => c.id === cat)!.label);

function milestoneRow(state: GameState, m: Milestone) {
  const claimed = isClaimed(state, m.id);
  const have = m.cat === 'all' ? ALBUM_CATS.filter((c) => albumCount(state, c.id) >= albumTotal(c.id)).length : albumCount(state, m.cat);
  const need = m.cat === 'all' ? ALBUM_CATS.length : m.need;
  const ready = !claimed && have >= need;
  const label = m.cat === 'all' ? '⭐ Complete as 4 coleções' : `${catLabel(m.cat)}: ${m.need}`;
  return `<li class="mission ${claimed ? 'claimed' : ''} ${ready ? 'ready' : ''}">
    <div class="m-body"><span>${label}</span>
      <div class="bar"><i style="width:${Math.min(100, Math.round((have / need) * 100))}%"></i></div>
      <small class="muted">${rewardLabel(m.reward, state)}</small></div>
    ${claimed ? '<span class="claimed-mark">✅</span>' : `<button class="${ready ? 'gold' : ''}" data-album="${m.id}" ${ready ? '' : 'disabled'}>${ready ? 'Pegar' : `${Math.min(have, need)}/${need}`}</button>`}
  </li>`;
}

async function claim(ctx: AlbumCtx, id: string) {
  const r = await ctx.act({ type: 'claimAlbum', id });
  if (r?.type !== 'album') return false;
  if (r.reward.secret) {
    const h = HEROES.find((x) => x.id === SECRET_HERO)!;
    openModal(
      `<div class="victory"><img class="portrait big-portrait" src="${heroPortrait(h.id)}" alt="" width="96" height="102"><h2>${h.name}</h2></div>
       <p class="story">“Fui eu que criei o Projeto Aurora. Agora vou ajudar a acabar com ele.” A cientista entra na sua equipe.</p>
       <p class="muted small">${tierBadge(h.rarity)} ${h.skill.name}: ${h.skill.text}</p>
       <button data-close class="gold wide">Bem-vinda!</button>`,
    );
  } else toast(`📖 Álbum: ${rewardLabel(r.reward, ctx.state).replace(/<[^>]+>/g, '').trim()}`);
  return true;
}

/** Bloco do Álbum na aba Baús. */
export function albumSection(state: GameState) {
  const ready = albumReady(state);
  const bars = ALBUM_CATS.map((c) => {
    const n = albumCount(state, c.id);
    const t = albumTotal(c.id);
    return `<div class="alb-bar"><span>${c.icon} ${c.label}</span><b>${n}/${t}</b><div class="bar"><i style="width:${Math.round((n / t) * 100)}%"></i></div></div>`;
  }).join('');
  return `<div class="section-head"><h2>📖 Álbum ${ready.length ? `<i class="dot-n">${ready.length}</i>` : ''}</h2><button id="album-open" class="small-btn">Ver coleção</button></div>
    <div class="alb-bars">${bars}</div>
    ${ready.length ? `<ul class="list missions">${ready.map((m) => milestoneRow(state, m)).join('')}</ul>` : '<p class="hint">Colecione heróis, receitas, chefes e diários para ganhar prêmios. Complete tudo e conheça uma heroína secreta.</p>'}`;
}

export function bindAlbumSection(el: HTMLElement, ctx: AlbumCtx, rerender: () => void) {
  el.querySelector('#album-open')?.addEventListener('click', () => openAlbum(ctx, 'heroes'));
  el.querySelectorAll<HTMLButtonElement>('.alb-bars ~ .missions [data-album]').forEach((b) =>
    b.addEventListener('click', async () => {
      b.disabled = true;
      await claim(ctx, b.dataset.album!);
      rerender();
    }),
  );
}

function page(state: GameState, cat: AlbumCat) {
  if (cat === 'heroes') {
    const secret = HEROES.find((h) => h.id === SECRET_HERO)!;
    const got = state.recruited.includes(secret.id);
    return `<div class="alb-grid">${ALBUM_HEROES.map((h) => {
      const has = state.recruited.includes(h.id);
      return `<div class="alb-card ${has ? 'has' : ''}"><img class="portrait ${has ? '' : 'shadow'}" src="${heroPortrait(h.id)}" alt="" width="48" height="51"><small>${has ? h.name : '???'}</small>${tierBadge(h.rarity)}</div>`;
    }).join('')}
      <div class="alb-card secret ${got ? 'has' : ''}"><img class="portrait ${got ? '' : 'shadow'}" src="${heroPortrait(secret.id)}" alt="" width="48" height="51"><small>${got ? secret.name : 'Secreta'}</small><i class="tag">⭐</i></div>
    </div>`;
  }
  if (cat === 'recipes') {
    return `<div class="alb-grid">${RECIPES.map((r) => {
      const has = state.blueprints.includes(r.id);
      return `<div class="alb-card ${has ? 'has' : ''}">${has ? slotIcon(r.slot, TIER_TINT[r.tier], 32) : icon('lock', 26)}<small>${has ? r.name : `T${r.tier}`}</small></div>`;
    }).join('')}</div>`;
  }
  if (cat === 'bosses') {
    const done = chaptersDone(state.maxZone);
    return `<div class="alb-grid wide">${CHAPTERS.map((c) => `<div class="alb-card ${c.n <= done ? 'has' : ''}"><span class="alb-emoji">${c.n <= done ? c.icon : '❔'}</span><small>${c.n <= done ? c.boss : '???'}</small><small class="muted">zona ${c.last}</small></div>`).join('')}</div>`;
  }
  const lore = state.lore ?? [];
  return `<div class="alb-diaries">${CHAPTERS.map((c) => lore.includes(c.n)
    ? `<p class="story lore"><b>${c.icon} Cap. ${c.n}</b><br>${c.lore}</p>`
    : `<p class="story locked">🔒 Cap. ${c.n} — limpe as 6 salas de um Bunker</p>`).join('')}</div>`;
}

export function openAlbum(ctx: AlbumCtx, cat: AlbumCat) {
  const s = ctx.state;
  const tabs = ALBUM_CATS.map((c) => `<button data-acat="${c.id}" class="${c.id === cat ? 'active' : ''}">${c.icon} ${albumCount(s, c.id)}/${albumTotal(c.id)}</button>`).join('');
  const ms = MILESTONES.filter((m) => m.cat === cat || m.cat === 'all');
  openModal(
    `<h2>📖 Álbum</h2>
     <div class="seg seg4">${tabs}</div>
     ${page(s, cat)}
     <h3>Prêmios</h3>
     <ul class="list missions">${ms.map((m) => milestoneRow(s, m)).join('')}</ul>
     <button data-close class="wide">Fechar</button>`,
    (box) => {
      box.querySelectorAll<HTMLButtonElement>('[data-acat]').forEach((b) => b.addEventListener('click', () => openAlbum(ctx, b.dataset.acat as AlbumCat)));
      box.querySelectorAll<HTMLButtonElement>('[data-album]').forEach((b) =>
        b.addEventListener('click', async () => {
          b.disabled = true;
          const secret = MILESTONES.find((m) => m.id === b.dataset.album)?.reward.secret;
          if ((await claim(ctx, b.dataset.album!)) && !secret) openAlbum(ctx, cat);
        }),
      );
    },
  );
}
