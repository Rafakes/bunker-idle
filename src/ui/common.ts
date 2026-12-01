import type { Item, Rarity, StatKey } from '../data/types';
import { itemScore, itemStats, SLOT_ICON, SLOT_LABEL, STAT_LABEL } from '../core/items';
import { recipeById } from '../data/recipes';
import { RARITY_TINT, slotIcon } from '../art/icons';

export const PROF_LABEL: Record<string, string> = {
  mecanico: 'Mecânico', costureiro: 'Costureiro', farmaceutico: 'Farmacêutico',
  eletricista: 'Eletricista', ocultista: 'Ocultista', saqueador: 'Saqueador',
};
export const CLASS_LABEL: Record<string, string> = {
  guarda: 'Guarda', atirador: 'Atirador', incendiario: 'Incendiário',
  medico: 'Médico', engenheiro: 'Engenheiro', batedor: 'Batedor',
};
export const ELEMENT_ICON: Record<string, string> = { fogo: '🔥', gelo: '❄️', toxico: '☣️', eletrico: '⚡', sombra: '🌑' };
export const RARITY_LABEL: Record<Rarity, string> = {
  comum: 'Comum', incomum: 'Incomum', raro: 'Raro', epico: 'Épico', lendario: 'Lendário',
};
/** Tier dos heróis (a raridade interna continua comum…lendario). */
export const TIER_LABEL: Record<Rarity, string> = { comum: 'C', incomum: 'B', raro: 'A', epico: 'S', lendario: 'SS' };
export const tierBadge = (r: Rarity, big = false) => `<span class="tier tier-${r} ${big ? 'big' : ''}">${TIER_LABEL[r]}</span>`;

export const FAMILY_LABEL: Record<string, string> = {
  metal: '⚙️ Metal', tecido: '🧵 Tecido', quimicos: '🧪 Químicos', eletronica: '🔌 Eletrônica', essencia: '🔮 Essência',
};

export const fmt = (n: number) => Math.round(n).toLocaleString('pt-BR');

export function statLines(stats: Item['stats']) {
  return (Object.entries(stats) as [StatKey, number][])
    .map(([k, v]) => `<span>${STAT_LABEL[k]} <b>+${fmt(v)}</b></span>`)
    .join('');
}

export const itemIcon = (item: Item) => (item.recipeId && recipeById(item.recipeId)?.icon) || SLOT_ICON[item.slot];
export const itemName = (item: Item) => `${item.name ?? SLOT_LABEL[item.slot]}${item.plus ? ` +${item.plus}` : ''}`;

/** Cartão de item reutilizável. `actions` é HTML extra (botões). */
export function itemCard(item: Item, extra = '', actions = '') {
  return `<div class="card item r-${item.rarity}">
    <div class="item-head"><span class="item-px r-${item.rarity}">${slotIcon(item.slot, RARITY_TINT[item.rarity], 32)}${item.plus ? `<i>+${item.plus}</i>` : ''}</span>
      <div><b>${itemName(item)}</b>
      <small><span class="t-${item.rarity}">${RARITY_LABEL[item.rarity]}</span> · Nv ${item.level} · ⭐ ${fmt(itemScore(item))}</small></div></div>
    <div class="item-stats">${statLines(itemStats(item))}</div>
    ${extra}
    ${actions ? `<div class="row2">${actions}</div>` : ''}
  </div>`;
}

const modal = () => document.getElementById('modal')!;

export function openModal(html: string, bind?: (box: HTMLElement) => void) {
  const m = modal();
  const box = m.querySelector<HTMLElement>('.modal-box')!;
  box.innerHTML = html;
  m.hidden = false;
  m.onclick = (e) => {
    if (e.target === m) closeModal();
  };
  box.querySelector('[data-close]')?.addEventListener('click', closeModal);
  bind?.(box);
}

export function closeModal() {
  modal().hidden = true;
}
