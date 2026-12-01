/** Conta nova: o jogador escolhe 1 de 3 heróis para começar. */
import { heroPortrait } from '../art/sprites';
import { HEROES, STARTER_CHOICES } from '../data/heroes';
import { CLASS_LABEL, closeModal, ELEMENT_ICON, openModal, PROF_LABEL } from './common';

const PITCH: Record<string, string> = {
  bruno: 'Aguenta muito, bate devagar. Começo seguro e mais lento.',
  lia: 'Muito dano num alvo, mas frágil. Tiro na cabeça a cada 5 ataques.',
  tiago: 'Dano em área com coquetéis. Bom contra grupos.',
};

export function showStarter(choose: (heroId: string) => Promise<boolean>) {
  const cards = STARTER_CHOICES.map((id) => {
    const h = HEROES.find((x) => x.id === id)!;
    return `<button class="starter-card" data-hero="${id}">
      <img class="portrait big" src="${heroPortrait(id)}" alt="" width="80" height="84">
      <b>${h.name}</b>
      <small>${CLASS_LABEL[h.heroClass]} · ${ELEMENT_ICON[h.element]} · 🔧 ${PROF_LABEL[h.profession]}</small>
      <span>⚔️ ${h.baseAtk} · ❤️ ${h.baseHp}</span>
      <small class="muted">${PITCH[id]}</small>
    </button>`;
  }).join('');
  openModal(
    `<h2>🧟 O bunker precisa de você</h2>
     <p>Escolha o primeiro sobrevivente. Os outros você encontra em <b>baús de herói</b> pelo caminho.</p>
     <div class="starter-row">${cards}</div>`,
    (box) => {
      if (box.parentElement) box.parentElement.onclick = null; // não fecha tocando fora
      box.querySelectorAll<HTMLButtonElement>('.starter-card').forEach((b) =>
        b.addEventListener('click', async () => {
          box.querySelectorAll<HTMLButtonElement>('.starter-card').forEach((x) => (x.disabled = true));
          b.classList.add('picked');
          if (await choose(b.dataset.hero!)) closeModal();
          else box.querySelectorAll<HTMLButtonElement>('.starter-card').forEach((x) => (x.disabled = false));
        }),
      );
    },
  );
}
