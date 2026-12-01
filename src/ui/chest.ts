import { bunkerType, TOTAL_ROOMS, type BunkerResult } from '../core/bunker';
import { materialById } from '../data/materials';
import { recipeById } from '../data/recipes';
import { sfx } from '../game/sfx';
import { closeModal, fmt, itemCard, openModal } from './common';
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
    `<li class="reveal"><span>🪙 Ouro</span><b>+${fmt(r.gold)}</b></li>`,
    ...Object.entries(r.materials).map(
      ([id, n]) => `<li class="reveal"><span>${materialById(id)?.name} <small>T${materialById(id)?.tier}</small></span><b>+${n}</b></li>`,
    ),
  ];
  const items = r.items.map((it) => `<div class="reveal">${itemCard(it)}</div>`);
  const bp = r.blueprint ? recipeById(r.blueprint) : null;
  if (bp) rewards.unshift(`<li class="reveal blueprint"><span>📜 Planta nova!</span><b>${bp.icon} ${bp.name}</b></li>`);

  openModal(
    `<h2>${title}</h2>
     ${subtitle ? `<p class="muted">${subtitle}</p>` : ''}
     <button class="chest chest-${r.chest}" id="chest-btn" aria-label="Abrir baú">
       <span class="chest-icon">🧰</span>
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
