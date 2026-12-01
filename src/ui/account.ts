import { currentUser, linkEmail, signInWithEmail, signOut } from '../net/api';
import type { GameController } from '../game/controller';
import { closeModal, openModal } from './common';

/** Modal ⚙️: estado da ligação e conta (convidado → guardar com email). */
export async function showAccount(ctrl: GameController) {
  const status =
    ctrl.mode === 'online'
      ? ctrl.connectionLost
        ? '🟠 Sem conexão — a tentar de novo'
        : '🟢 Online — o progresso fica guardado na sua conta'
      : ctrl.mode === 'local'
        ? '🟡 Offline — o progresso fica só neste aparelho'
        : '⏳ A ligar…';

  const user = ctrl.mode === 'online' ? await currentUser().catch(() => null) : null;
  const guest = !user || user.is_anonymous;
  const email = user?.email ?? user?.new_email ?? '';

  openModal(
    `<h2>⚙️ Conta</h2>
     <p>${status}</p>
     ${
       ctrl.mode !== 'online'
         ? '<p class="muted">Sem ligação ao servidor. Quando voltar a ter internet, recarregue o jogo.</p>'
         : guest
           ? `<p><b>Conta de convidado.</b> Se apagar os dados do navegador ou trocar de aparelho, perde o progresso.</p>
              ${email ? `<p class="muted">Confirmação enviada para ${email}. Abra o email para terminar.</p>` : ''}
              <label class="field">Guardar com email<input id="acc-email" type="email" autocomplete="email" placeholder="voce@email.com"></label>
              <button class="gold wide" id="acc-link">💾 Guardar progresso</button>
              <details><summary>Já tenho conta noutro aparelho</summary>
                <label class="field">Email<input id="acc-login-email" type="email" autocomplete="email"></label>
                <button class="wide" id="acc-login">Enviar link para entrar</button>
                <p class="muted">Atenção: entrar noutra conta troca o progresso deste aparelho pelo dessa conta.</p>
              </details>`
           : `<p>Conta: <b>${email}</b></p><button class="wide" id="acc-out">Sair</button>`
     }
     <p class="muted" id="acc-msg"></p>
     <button data-close>Fechar</button>`,
    (box) => {
      const msg = box.querySelector<HTMLElement>('#acc-msg')!;
      const run = async (fn: () => Promise<void>, ok: string) => {
        msg.textContent = 'A enviar…';
        try {
          await fn();
          msg.textContent = ok;
        } catch (e) {
          msg.textContent = `Erro: ${(e as Error).message}`;
        }
      };
      box.querySelector('#acc-link')?.addEventListener('click', () => {
        const v = box.querySelector<HTMLInputElement>('#acc-email')!.value.trim();
        if (v) void run(() => linkEmail(v), '📧 Enviámos um email. Abra o link para confirmar — o progresso continua o mesmo.');
      });
      box.querySelector('#acc-login')?.addEventListener('click', () => {
        const v = box.querySelector<HTMLInputElement>('#acc-login-email')!.value.trim();
        if (v) void run(() => signInWithEmail(v), '📧 Enviámos um link de entrada para o seu email.');
      });
      box.querySelector('#acc-out')?.addEventListener('click', async () => {
        await signOut();
        closeModal();
        location.reload();
      });
    },
  );
}

let toastTimer = 0;
export function toast(text: string) {
  const el = document.getElementById('toast')!;
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 2600);
}
