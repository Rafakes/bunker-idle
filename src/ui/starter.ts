/** Conta nova: baú inicial grátis com 1 herói aleatório. */
import { chestIcon } from '../art/icons';
import type { HeroChestResult } from '../core/roster';
import { sfx } from '../game/sfx';
import { heroPrize } from './chest';
import { closeModal, openModal } from './common';

export function showStarter(open: () => Promise<HeroChestResult | null>) {
  openModal(
    `<h2>🧟 O bunker precisa de você</h2>
     <p>Um sobrevivente deixou este baú na porta. Abra para conhecer o seu primeiro herói — os outros vêm de <b>baús de herói</b> pelo caminho.</p>
     <button class="chest chest-heroi chest-starter" id="starter-btn" aria-label="Abrir baú inicial">
       <span class="chest-icon">${chestIcon('heroi', 80)}</span>
       <span class="chest-label">Baú do Sobrevivente</span>
       <small>Toque para abrir</small>
     </button>
     <p class="muted small odds">Tier <b class="t-comum">C</b> 75% · Tier <b class="t-incomum">B</b> 25%</p>
     <div id="starter-prize" hidden></div>`,
    (box) => {
      if (box.parentElement) box.parentElement.onclick = null; // não fecha tocando fora
      const btn = box.querySelector<HTMLButtonElement>('#starter-btn')!;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.classList.add('opening');
        sfx.chest();
        const [r] = await Promise.all([open(), new Promise((ok) => setTimeout(ok, 800))]);
        if (!r) {
          btn.disabled = false;
          btn.classList.remove('opening');
          return;
        }
        btn.classList.add('opened');
        box.querySelector('.odds')?.remove();
        const prize = box.querySelector<HTMLElement>('#starter-prize')!;
        prize.innerHTML = `<div class="special-prize reveal">${heroPrize(r)}</div><button class="gold wide" id="starter-go">Começar</button>`;
        prize.hidden = false;
        sfx.level();
        prize.querySelector('#starter-go')!.addEventListener('click', () => closeModal());
      });
    },
  );
}
