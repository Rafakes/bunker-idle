import { chestIcon, icon, materialIcon, slotIcon, TIER_TINT } from '../art/icons';
import { bunkerType, TOTAL_ROOMS, type BunkerResult } from '../core/bunker';
import { materialById } from '../data/materials';
import { recipeById } from '../data/recipes';
import { sfx } from '../game/sfx';
import { CLASS_LABEL, closeModal, ELEMENT_ICON, fmt, itemCard, openModal, PROF_LABEL, tierBadge } from './common';
import { HEROES } from '../data/heroes';
import { heroPortrait } from '../art/sprites';
import { SLOT_LABEL } from '../core/items';
import type { HeroChestResult } from '../core/roster';
import type { RecipeChestResult } from '../core/chests';
import type { ChestTier, Item } from '../data/types';

export const CHEST_LABEL = { madeira: 'Baú de Madeira', ferro: 'Baú de Ferro', ouro: 'Baú de Ouro' } as const;

export interface RevealRewards {
  chest: ChestTier;
  gold: number;
  materials: Record<string, number>;
  items: Item[];
  blueprint?: string | null;
}

/** Modal genérico do baú: toque para abrir → treme → prêmios aparecem um a um. */
export function revealChest(title: string, subtitle: string, r: RevealRewards, onClose: () => void) {
  const rewards = [
    `<li class="reveal"><span>${icon('coin', 18)} Ouro</span><b>+${fmt(r.gold)}</b></li>`,
    ...Object.entries(r.materials).map(([id, n]) => {
      const m = materialById(id);
      return `<li class="reveal"><span>${m ? materialIcon(m.family, m.tier, 18) : ''} ${m?.name} <small>T${m?.tier}</small></span><b>+${n}</b></li>`;
    }),
  ];
  const items = r.items.map((it) => `<div class="reveal">${itemCard(it)}</div>`);
  const bp = r.blueprint ? recipeById(r.blueprint) : null;
  if (bp) rewards.unshift(`<li class="reveal blueprint"><span>${icon('scroll', 18)} Receita nova!</span><b>${slotIcon(bp.slot, TIER_TINT[bp.tier], 18)} ${bp.name}</b></li>`);

  openModal(
    `<h2>${title}</h2>
     ${subtitle ? `<p class="muted">${subtitle}</p>` : ''}
     <button class="chest chest-${r.chest}" id="chest-btn" aria-label="Abrir baú">
       <span class="chest-icon">${chestIcon(r.chest, 80)}</span>
       <span class="chest-label">${CHEST_LABEL[r.chest]}</span>
       <small>Toque para abrir</small>
     </button>
     <div id="chest-rewards" hidden>
       <ul class="list">${rewards.join('')}</ul>
       ${items.length ? `<div class="cards">${items.join('')}</div>` : ''}
       <button class="gold wide" id="chest-close">Coletar</button>
     </div>`,
    (box) => {
      const btn = box.querySelector<HTMLButtonElement>('#chest-btn')!;
      btn.addEventListener(
        'click',
        () => {
          btn.classList.add('opening');
          sfx.chest();
          setTimeout(() => {
            btn.classList.add('opened');
            const list = box.querySelector<HTMLElement>('#chest-rewards')!;
            list.hidden = false;
            list.querySelectorAll<HTMLElement>('.reveal').forEach((el, i) => (el.style.animationDelay = `${i * 0.12}s`));
          }, 700);
        },
        { once: true },
      );
      box.querySelector('#chest-close')?.addEventListener('click', () => {
        closeModal();
        onClose();
      });
    },
  );
}

/** Baú do fim do Bunker. */
export function showChest(result: BunkerResult, onClose: () => void) {
  const type = bunkerType(result.typeId);
  const won = result.roomsCleared >= TOTAL_ROOMS;
  revealChest(
    `${type.icon} ${type.name}`,
    `${won ? '🏆 Chefe derrotado!' : `A equipe caiu na sala ${result.roomsCleared + 1}`} · Salas ${result.roomsCleared}/${TOTAL_ROOMS}`,
    result.rewards,
    onClose,
  );
}

/** Baú especial (herói/receitas): toque para abrir → revela um único prêmio grande. */
function revealSpecial(cls: string, label: string, title: string, prize: string, onClose: () => void, rarity?: string) {
  openModal(
    `<h2>${title}</h2>
     <button class="chest ${cls}" id="chest-btn" aria-label="Abrir baú">
       <span class="chest-icon">${chestIcon(cls === 'chest-heroi' ? 'heroi' : 'receitas', 80)}</span>
       <span class="chest-label">${label}</span>
       <small>Toque para abrir</small>
     </button>
     <div id="chest-rewards" hidden>
       <div class="special-prize reveal">${prize}</div>
       <button class="gold wide" id="chest-close">Coletar</button>
     </div>`,
    (box) => {
      const btn = box.querySelector<HTMLButtonElement>('#chest-btn')!;
      btn.addEventListener(
        'click',
        () => {
          btn.classList.add('opening');
          sfx.chest();
          setTimeout(() => {
            btn.classList.add('opened');
            box.querySelector<HTMLElement>('#chest-rewards')!.hidden = false;
            if (rarity === 'epico' || rarity === 'lendario') {
              sfx.level();
              navigator.vibrate?.(rarity === 'lendario' ? [80, 60, 160] : 60);
            }
          }, 700);
        },
        { once: true },
      );
      box.querySelector('#chest-close')?.addEventListener('click', () => {
        closeModal();
        onClose();
      });
    },
  );
}

/** Prêmio de herói com a cor e o brilho da raridade. */
export function heroPrize(r: HeroChestResult) {
  const h = HEROES.find((x) => x.id === r.heroId)!;
  const head = `${tierBadge(h.rarity, true)}
    <div class="hero-glow g-${h.rarity}"><img class="portrait big" src="${heroPortrait(h.id)}" alt="" width="80" height="84"></div>`;
  return r.isNew
    ? `<b class="new-tag">NOVO HERÓI!</b>${head}
       <b>${h.name}</b><small>${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} · 🔧 ${PROF_LABEL[h.profession]}</small>
       <small>⚔️ ${h.baseAtk} · ❤️ ${h.baseHp} · ✨ ${h.skill.name}</small>
       <small class="muted">${h.skill.text}</small>
       ${h.passives.map((p) => `<small class="passive-line">◆ <b>${p.name}</b> — ${p.text}</small>`).join('')}`
    : `${head}<b>${h.name} repetido</b><b class="frag-tag">🧩 +${r.fragments} fragmentos</b>
       <small class="muted">Fragmentos são usados para promover ★ este herói.</small>`;
}

export function revealHero(r: HeroChestResult, onClose: () => void) {
  const rare = HEROES.find((x) => x.id === r.heroId)!.rarity;
  revealSpecial('chest-heroi', 'Baú de Herói', '🧑‍🚀 Baú de Herói', heroPrize(r), () => onClose(), rare);
}

export function revealRecipe(r: RecipeChestResult, onClose: () => void) {
  const bp = r.blueprint ? recipeById(r.blueprint) : null;
  const prize = bp
    ? `<b class="new-tag">RECEITA NOVA!</b><span class="bp-icon">${slotIcon(bp.slot, TIER_TINT[bp.tier], 64)}</span><b>${bp.name}</b>
       <small>${SLOT_LABEL[bp.slot]} · Tier ${bp.tier} · 🪙${fmt(bp.gold)} para fabricar</small><small class="muted">${bp.flavor}</small>`
    : `<b>Já conhece todas as plantas deste nível</b><small>🪙 +${fmt(r.consolation!.gold)} · ${materialById(r.consolation!.essence)?.name} +3${r.consolation!.upMat ? ` · ${materialById(r.consolation!.upMat)?.name} +2` : ''}</small>`;
  revealSpecial('chest-receitas', 'Baú de Receitas', '📜 Baú de Receitas', prize, onClose);
}
