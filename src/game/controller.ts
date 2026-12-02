/**
 * Controlador do jogo: liga a sessão de jogo (core/session.ts) ao servidor.
 *
 * Online: o servidor manda. O navegador reproduz a mesma janela (mesmo seed + ações)
 *         e por isso mostra exatamente o que o servidor calcula.
 * Local:  sem internet/servidor, joga só neste aparelho (save no navegador).
 */
import { ActionError, RNG_ACTIONS, type Action, type ActionResult } from '../core/actions';
import type { BattleEvent } from '../core/combat';
import { createRng } from '../core/rng';
import { GameSession, type LoggedAction } from '../core/session';
import { load, offlineProgress, save, type GameState } from '../core/state';
import { ensureDaily } from '../core/progress';
import type { GameResponse, OfflineSummary } from '../server/handler';
import { callGame, ensureSession, NetworkError } from '../net/api';

export type Mode = 'connecting' | 'online' | 'local';
export type ActOutcome = { ok: true; result: ActionResult } | { ok: false; error: string };

const HEARTBEAT_MS = 30_000;
const IMPORTED_KEY = 'bunker-idle-imported';

export class GameController {
  mode: Mode = 'connecting';
  /** online mas o último pedido falhou */
  connectionLost = false;
  session: GameSession;
  busy = false;
  onModeChange?: () => void;
  onOffline?: (s: OfflineSummary) => void;
  /** chamado quando o servidor corrigiu o estado (para a UI se atualizar) */
  onResync?: () => void;

  private windowStartLocal = performance.now();
  private seed = 0;
  private windowState: GameState | null = null;
  private actions: LoggedAction[] = [];
  private heartbeat?: number;
  private localRng = createRng((Math.random() * 2 ** 31) | 0);

  constructor() {
    const s = load();
    this.session = new GameSession(s, (Math.random() * 2 ** 31) | 0);
  }

  get state(): GameState {
    return this.session.state;
  }

  // ───────── Arranque ─────────

  async start(): Promise<void> {
    try {
      await ensureSession();
      const alreadyImported = (() => {
        try {
          return localStorage.getItem(IMPORTED_KEY) === '1';
        } catch {
          return true;
        }
      })();
      const res = await callGame({ op: 'sync', localState: alreadyImported ? undefined : this.session.state });
      try {
        localStorage.setItem(IMPORTED_KEY, '1');
      } catch {
        /* ignora */
      }
      this.adopt(res);
      this.setMode('online');
      if (res.offline && res.offline.kills > 0) this.onOffline?.(res.offline);
      this.heartbeat = window.setInterval(() => void this.sync(), HEARTBEAT_MS);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void this.sync();
      });
    } catch {
      this.startLocal();
    }
  }

  private startLocal() {
    const s = load();
    const offline = offlineProgress(s);
    ensureDaily(s, Date.now(), Math.random);
    this.session = new GameSession(s, (Math.random() * 2 ** 31) | 0);
    this.windowStartLocal = performance.now();
    this.setMode('local');
    if (offline && offline.kills > 0) this.onOffline?.(offline);
    setInterval(() => save(this.session.state), 5000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) save(this.session.state);
    });
  }

  private setMode(m: Mode) {
    this.mode = m;
    this.onModeChange?.();
  }

  // ───────── Tempo ─────────

  /** Avança a sessão até "agora". `onEvents` recebe os eventos para a cena. */
  frame(onEvents: (e: BattleEvent[]) => void) {
    const target = Math.floor((performance.now() - this.windowStartLocal) / 100) * 100;
    // voltou de segundo plano: avança em silêncio (sem mostrar mil efeitos)
    if (target - this.session.elapsedMs > 3000) this.session.advanceTo(target - 300);
    this.session.advanceTo(target, onEvents);
  }

  /** Recebe a verdade do servidor e reconstrói a janela até agora. */
  private adopt(res: GameResponse) {
    this.seed = res.seed;
    this.windowState = res.windowState;
    this.actions = res.actions;
    this.windowStartLocal = performance.now() - (res.serverNow - res.windowStart);
    const target = Math.floor((res.serverNow - res.windowStart) / 100) * 100;
    this.session = GameSession.replay(res.windowState, res.seed, res.actions, target);
    save(structuredClone(this.session.state)); // cópia local: abre já com os números certos
    this.onResync?.();
  }

  private async sync() {
    if (this.mode !== 'online' || this.busy) return;
    try {
      const res = await callGame({ op: 'sync' });
      this.setLost(false);
      const changed = res.seed !== this.seed || res.actions.length !== this.actions.length;
      if (changed) this.adopt(res);
      if (res.offline && res.offline.kills > 0) this.onOffline?.(res.offline);
    } catch (e) {
      if (e instanceof NetworkError) this.setLost(true);
    }
  }

  private setLost(v: boolean) {
    if (this.connectionLost === v) return;
    this.connectionLost = v;
    this.onModeChange?.();
  }

  // ───────── Ações ─────────

  async act(action: Action, retried = false): Promise<ActOutcome> {
    if (this.mode === 'local') return this.actLocal(action);
    if (this.mode !== 'online') return { ok: false, error: 'A ligar ao servidor…' };
    // outra ação com sorte ainda a caminho: espera um pouco em vez de recusar o toque
    for (let i = 0; this.busy && i < 30; i++) await new Promise((r) => setTimeout(r, 100));
    if (this.busy) return { ok: false, error: 'Aguarde…' };

    const t = this.session.elapsedMs;
    const usesLuck = RNG_ACTIONS.has(action.type);

    // Ações sem sorte: aplica já (resposta instantânea); o servidor confirma a seguir.
    let optimistic: ActionResult | null = null;
    if (!usesLuck) {
      try {
        optimistic = this.session.apply({ t, at: Date.now(), action, rolls: [] });
      } catch (e) {
        if (e instanceof ActionError) return { ok: false, error: e.message };
        throw e;
      }
    }

    this.busy = usesLuck;
    try {
      const res = await callGame({ op: 'action', action, t, seed: this.seed });
      this.setLost(false);
      this.adopt(res);
      // o relógio do servidor pode estar um instante atrás do da tela: tenta o objetivo de novo
      if (res.error && action.type === 'claimGoal' && !retried) {
        await new Promise((r) => setTimeout(r, 1500));
        return this.act(action, true);
      }
      if (res.error) return { ok: false, error: res.error };
      return { ok: true, result: res.result ?? optimistic ?? { type: 'ok' } };
    } catch {
      this.setLost(true);
      // sem servidor: desfaz a previsão (reconstrói só com as ações confirmadas)
      if (optimistic && this.windowState) {
        this.session = GameSession.replay(this.windowState, this.seed, this.actions, this.session.elapsedMs);
        this.onResync?.();
      }
      return { ok: false, error: 'Sem conexão. Tente de novo.' };
    } finally {
      this.busy = false;
    }
  }

  private actLocal(action: Action): ActOutcome {
    ensureDaily(this.session.state, Date.now(), Math.random);
    try {
      const result = this.session.apply({ t: this.session.elapsedMs, at: Date.now(), action, rolls: [] }, this.localRng);
      save(this.session.state);
      return { ok: true, result };
    } catch (e) {
      if (e instanceof ActionError) return { ok: false, error: e.message };
      throw e;
    }
  }

  stop() {
    if (this.heartbeat) clearInterval(this.heartbeat);
  }
}
