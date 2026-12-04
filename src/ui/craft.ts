/** Animações da oficina: fabricar (materiais → bancada → carta) e aprimorar (martelo). */
import type { ActionResult } from '../core/actions';
import { enhanceInfo } from '../core/enhance';
import { itemStats, STAT_LABEL } from '../core/items';
import { materialById } from '../data/materials';
import type { Recipe } from '../data/recipes';
import type { Item, StatKey } from '../data/types';
import { sfx } from '../game/sfx';
import { RARITY_ORDER } from '../data/balance';
import { closeModal, fmt, itemCard, itemName, openModal, RARITY_LABEL } from './common';

export const FAMILY_ICON: Record<string, string> = { metal: '⚙️', tecido: '🧵', quimicos: '🧪', eletronica: '🔌', essencia: '🔮' };
const MIN_ANIM_MS = 1500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const vibrate = (p: number | number[]) => {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* sem vibração */
  }
};

/**
 * Mostra a bancada a trabalhar enquanto o servidor sorteia, e revela o item.
 * `pending` é a ação já enviada. `again` (opcional) fabrica outro igual.
 */
export async function playCraft(recipe: Recipe, catalysts: string[], pending: Promise<ActionResult | null>, again?: () => void) {
  const mats = [...Object.entries(recipe.cost).flatMap(([id, n]) => Array(Math.min(n, 4)).fill(id)), ...catalysts];
  const flying = mats
    .map((id, i) => {
      const fam = materialById(id)?.family ?? 'metal';
      const angle = (i / mats.length) * Math.PI * 2;
      return `<span class="fly" style="--dx:${Math.round(Math.cos(angle) * 130)}px;--dy:${Math.round(Math.sin(angle) * 110 + 40)}px;animation-delay:${i * 70}ms">${FAMILY_ICON[fam]}</span>`;
    })
    .join('');

  openModal(
    `<h2>${recipe.icon} ${recipe.name}</h2>
     <div class="forge" id="forge">
       <div class="forge-bench" id="bench"><span class="anvil">🛠️</span><div class="sparks"></div></div>
       ${flying}
       <div class="flash" id="flash"></div>
       <div class="rays" id="rays"></div>
     </div>
     <p class="muted center" id="forge-msg">Fabricando…</p>
     <div id="forge-result"></div>`,
  );
  const box = document.querySelector<HTMLElement>('#modal .modal-box')!;
  box.classList.add('forge-box');

  const [result] = await Promise.all([pending, sleep(MIN_ANIM_MS)]);
  const msg = box.querySelector<HTMLElement>('#forge-msg')!;
  const out = box.querySelector<HTMLElement>('#forge-result')!;
  if (!result || result.type !== 'synth') {
    box.querySelector('#bench')!.classList.add('broke');
    sfx.fail();
    msg.textContent = 'Não foi possível fabricar.';
    out.innerHTML = '<button data-close class="wide">Fechar</button>';
    out.querySelector('[data-close]')!.addEventListener('click', closeModal);
    return;
  }

  const item = result.item;
  const forge = box.querySelector<HTMLElement>('#forge')!;
  forge.classList.add('done', `fx-${item.rarity}`);
  sfx.craft(RARITY_ORDER.indexOf(item.rarity));
  if (item.rarity === 'lendario') vibrate([60, 40, 120, 40, 200]);
  else if (item.rarity === 'epico') vibrate([50, 30, 120]);
  else vibrate(30);
  await sleep(450);
  msg.innerHTML = `<b class="t-${item.rarity} big">${RARITY_LABEL[item.rarity]}!</b>`;
  out.innerHTML = `<div class="reveal-card">${itemCard(item)}</div>
    <div class="row2">
      ${again ? '<button class="gold" id="forge-again">🔨 Outro</button>' : ''}
      <button data-close>Fechar</button>
    </div>`;
  out.querySelector('[data-close]')!.addEventListener('click', closeModal);
  out.querySelector('#forge-again')?.addEventListener('click', () => again?.());
}

export interface EnhanceCtx {
  getItem: () => Item | undefined;
  gold: () => number;
  have: (materialId: string) => number;
  run: () => Promise<ActionResult | null>;
  /** trava da Oficina ('' = livre) */
  lock?: (item: Item) => string;
  /** se houver, o botão de baixo vira "Voltar" e chama isto */
  onClose?: () => void;
}

/** Janela de aprimorar: mostra custo, chance e prévia; martela e mostra o resultado. */
export function openEnhance(ctx: EnhanceCtx) {
  const render = (flash?: 'ok' | 'fail') => {
    const item = ctx.getItem();
    if (!item) return closeModal();
    const info = enhanceInfo(item);
    const now = itemStats(item);
    const next = itemStats({ ...item, plus: info.plus + 1 });
    const rows = (Object.keys(now) as StatKey[])
      .map((k) => `<li><span>${STAT_LABEL[k]}</span><b>${fmt(now[k]!)}${info.maxed ? '' : ` → <span class="t-incomum">${fmt(next[k]!)}</span>`}</b></li>`)
      .join('');
    const haveMat = ctx.have(info.material);
    const lock = info.maxed ? '' : (ctx.lock?.(item) ?? '');
    const canPay = !lock && ctx.gold() >= info.gold && haveMat >= info.materialQty;
    openModal(
      `<h2>⬆️ Aprimorar</h2>
       <div class="enhance-card ${flash ? `hit-${flash}` : ''}">${itemCard(item)}${flash ? `<div class="enhance-pop ${flash}">${flash === 'ok' ? `+${info.plus}!` : 'Falhou!'}</div>` : ''}</div>
       ${
         info.maxed
           ? '<p class="center"><b class="t-lendario">Máximo (+10)!</b></p>'
           : `<ul class="list">${rows}</ul>
              <ul class="list">
                <li><span>Chance</span><b class="${info.chance < 70 ? 't-lendario' : 't-incomum'}">${info.chance}%</b></li>
                <li><span>🪙 Ouro</span><b class="${ctx.gold() >= info.gold ? '' : 'bad'}">${fmt(info.gold)}</b></li>
                <li><span>${FAMILY_ICON[materialById(info.material)?.family ?? 'metal']} ${materialById(info.material)?.name}</span><b class="${haveMat >= info.materialQty ? '' : 'bad'}">${haveMat}/${info.materialQty}</b></li>
              </ul>
              <p class="muted">Se falhar, gasta o custo mas o item não perde nível.</p>
              ${lock ? `<p class="lock-note">🔒 +${info.plus + 1} precisa ${lock}</p>` : ''}
              <button class="gold wide" id="enh-go" ${canPay ? '' : 'disabled'}>${lock ? '🔒 Suba a Oficina' : `🔨 ${itemName(item)} → +${info.plus + 1}`}</button>`
       }
       ${ctx.onClose ? '<button id="enh-back">Voltar</button>' : '<button data-close>Fechar</button>'}`,
      (box) => {
        box.querySelector('#enh-back')?.addEventListener('click', () => ctx.onClose!());
        box.querySelector('#enh-go')?.addEventListener('click', async (ev) => {
          const btn = ev.currentTarget as HTMLButtonElement;
          btn.disabled = true;
          btn.textContent = '🔨 …';
          box.querySelector('.enhance-card')?.classList.add('hammering');
          const [res] = await Promise.all([ctx.run(), sleep(650)]);
          if (res?.type === 'enhance') {
            vibrate(res.success ? 40 : [80, 40, 80]);
            if (res.success) sfx.craft(Math.min(4, Math.floor(res.plus / 2)));
            else sfx.fail();
            render(res.success ? 'ok' : 'fail');
          } else render();
        });
      },
    );
  };
  render();
}
