/** Modal 🎁: missões do dia + baús guardados. */
import type { Action, ActionResult } from '../core/actions';
import { CHEST_CAP, CHEST_TIERS, MISSION_TEXT, missionIcon, totalChests } from '../core/progress';
import type { GameState } from '../core/state';
import { CHEST_LABEL, revealChest, revealHero, revealRecipe } from './chest';
import { sfx } from '../game/sfx';
import { closeModal, fmt, openModal } from './common';

const CHEST_EMOJI = { madeira: '🟫', ferro: '⬜', ouro: '🟨' } as const;

interface DailyCtx {
  state: () => GameState;
  act: (a: Action) => Promise<ActionResult | null>;
  onChange: () => void;
}

function untilMidnight() {
  const now = new Date();
  const br = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const mins = 24 * 60 - (br.getHours() * 60 + br.getMinutes());
  return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
}

export function showDaily(ctx: DailyCtx) {
  const s = ctx.state();
  const d = s.daily;
  const missions = (d?.missions ?? [])
    .map((m) => {
      const done = m.progress >= m.target;
      const pct = Math.round((m.progress / m.target) * 100);
      const btn = m.claimed
        ? '<span class="muted">✅</span>'
        : `<button class="${done ? 'gold' : ''}" data-claim="${m.id}" ${done ? '' : 'disabled'}>${done ? 'Pegar' : `${fmt(m.progress)}/${fmt(m.target)}`}</button>`;
      return `<li class="mission ${m.claimed ? 'claimed' : ''}">
        <span class="m-icon">${missionIcon(m.kind)}</span>
        <div class="m-body"><span>${MISSION_TEXT[m.kind](m.target)}</span>
          <div class="bar"><i style="width:${pct}%"></i></div>
          <small class="muted">🎁 ${CHEST_LABEL[m.reward]} + 🪙${fmt(m.gold)}</small></div>
        ${btn}</li>`;
    })
    .join('');
  const allClaimed = !!d && d.missions.every((m) => m.claimed);
  const bonus = d?.bonusClaimed
    ? '<p class="muted center">⭐ Bônus do dia recolhido — volte amanhã!</p>'
    : `<button class="wide ${allClaimed ? 'gold' : ''}" data-claim="all" ${allClaimed ? '' : 'disabled'}>⭐ Completar as 3 → ${CHEST_LABEL.ouro} + 🧑‍🚀 Baú de Herói</button>`;

  const chests = CHEST_TIERS.map(
    (t) => `<button class="chest-slot chest-${t}" data-open="${t}" ${s.chests[t] ? '' : 'disabled'}>
      <span>${CHEST_EMOJI[t]} ${CHEST_LABEL[t]}</span><b>×${s.chests[t]}</b></button>`,
  ).join('');

  openModal(
    `<h2>🎁 Missões do dia</h2>
     <p class="muted">Novas missões em ${untilMidnight()}</p>
     <ul class="list missions">${missions || '<li class="muted">A carregar…</li>'}</ul>
     ${bonus}
     <h3>🧰 Seus baús <small class="muted">${totalChests(s.chests)}/${CHEST_CAP}</small></h3>
     <p class="muted small">Caem de chefes e zumbis anômalos ✨. Toque para abrir.</p>
     <div class="chest-row">${chests}</div>
     <div class="chest-row special">
       <button class="chest-slot chest-heroi" data-special="hero" ${s.heroChests ? '' : 'disabled'}><span>🧑‍🚀 Baú de Herói</span><b>×${s.heroChests}</b></button>
       <button class="chest-slot chest-receitas" data-special="recipe" ${s.recipeChests ? '' : 'disabled'}><span>📜 Baú de Receitas</span><b>×${s.recipeChests}</b></button>
     </div>`,
    (box) => {
      box.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach((b) =>
        b.addEventListener('click', async () => {
          b.disabled = true;
          const r = await ctx.act({ type: 'claimMission', id: b.dataset.claim! });
          if (r) sfx.coin();
          ctx.onChange();
          if (r) showDaily(ctx);
        }),
      );
      box.querySelectorAll<HTMLButtonElement>('[data-special]').forEach((b) =>
        b.addEventListener('click', async () => {
          box.querySelectorAll<HTMLButtonElement>('[data-special],[data-open]').forEach((x) => (x.disabled = true));
          b.textContent = 'Abrindo…';
          const hero = b.dataset.special === 'hero';
          const r = await ctx.act({ type: hero ? 'openHeroChest' : 'openRecipeChest' });
          ctx.onChange();
          closeModal();
          if (r?.type === 'heroChest') revealHero(r.result, () => showDaily(ctx));
          else if (r?.type === 'recipeChest') revealRecipe(r.result, () => showDaily(ctx));
          else showDaily(ctx);
        }),
      );
      box.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) =>
        b.addEventListener('click', async () => {
          box.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((x) => (x.disabled = true));
          b.textContent = 'Abrindo…';
          const r = await ctx.act({ type: 'openChest', tier: b.dataset.open as 'madeira' });
          ctx.onChange();
          if (r?.type !== 'openChest') return showDaily(ctx);
          closeModal();
          revealChest('🎁 Baú', '', { ...r.rewards, chest: r.rewards.tier }, () => showDaily(ctx));
        }),
      );
    },
  );
}
