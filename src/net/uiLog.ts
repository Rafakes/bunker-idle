/**
 * Registo leve do que o jogador faz na interface (abas, toques, erros, sair/voltar).
 * Vai junto com o próximo pedido ao servidor; serve só para perceber o que é confuso,
 * o que ninguém usa e onde o jogador desiste. Nada aqui muda o jogo.
 */
export interface UiEvent {
  /** ms desde que a página abriu */
  t: number;
  e: string;
  d?: string;
  n?: number;
}

const MAX = 80;
const t0 = performance.now();
let queue: UiEvent[] = [];
let tabName = '';
let tabSince = 0;

export function logUi(e: string, d?: string, n?: number) {
  if (queue.length >= MAX) queue.shift();
  const ev: UiEvent = { t: Math.round(performance.now() - t0), e };
  if (d) ev.d = d.slice(0, 60);
  if (n !== undefined) ev.n = Math.round(n * 10) / 10;
  queue.push(ev);
}

/** Tira os eventos para enviar (se o envio falhar, devolva-os com `requeueUi`). */
export function drainUi(): UiEvent[] {
  const out = queue;
  queue = [];
  return out;
}

export function requeueUi(evs: UiEvent[]) {
  queue = [...evs, ...queue].slice(-MAX);
}

/** Troca de aba: regista quanto tempo ficou na anterior. */
export function logTab(name: string) {
  const now = performance.now();
  if (tabName) logUi('tab_left', tabName, (now - tabSince) / 1000);
  tabName = name;
  tabSince = now;
  logUi('tab', name);
}

/** Nome curto e estável para um botão tocado. */
function buttonName(b: HTMLElement): string {
  if (b.id) return `#${b.id}`;
  for (const k of ['tab', 'act', 'hero', 'recipe', 'tier', 'slot', 'id']) {
    const v = b.dataset[k];
    if (v) return `${k}:${v}`;
  }
  const area = b.closest('[id]')?.id ?? '';
  const txt = (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28);
  return area ? `${area}/${txt}` : txt;
}

/** Liga os ouvintes globais (uma vez, no arranque). */
export function startUiLog() {
  logUi('open', `${innerWidth}x${innerHeight}`);
  document.addEventListener(
    'click',
    (ev) => {
      const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>('button, [role="button"], .hero-tile, a');
      if (el) logUi('tap', buttonName(el));
    },
    { capture: true, passive: true },
  );
  document.addEventListener('visibilitychange', () => logUi(document.hidden ? 'hide' : 'show', tabName));
}
