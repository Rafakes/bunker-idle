/**
 * GameSession: o laço do jogo (combate + recompensas + ações) para UMA janela de tempo.
 *
 * O servidor e o navegador criam a mesma sessão a partir de:
 *   - o estado no início da janela,
 *   - o seed do combate,
 *   - a lista de ações feitas na janela (com o instante e os números aleatórios usados).
 * Como tudo avança em passos fixos de 100 ms, os dois chegam exatamente ao mesmo resultado.
 * O navegador só mostra; o que conta é o que o servidor calcula.
 */
import { anomalousChance } from './camp';
import { BATTLE_ACTIONS, applyAction, replayRng, type Action, type ActionResult } from './actions';
import { heroStats, type Battle, type BattleEvent } from './combat';
import { createRng, type Rng } from './rng';
import { createBattle, onKill, onTeamWiped, onWaveCleared, teamWithLevels, type GameState } from './state';

export const STEP_MS = 100;

export interface LoggedAction {
  /** ms desde o início da janela (múltiplo de 100) */
  t: number;
  /** hora do servidor (para o reset diário do Bunker) */
  at: number;
  action: Action;
  /** números aleatórios usados (gravados pelo servidor) */
  rolls: number[];
}

export class GameSession {
  state: GameState;
  battle: Battle;
  elapsedMs = 0;
  /** Muda quando o combate é recriado (troca de equipe); a cena usa-o para saber que é outra luta. */
  battleKey: string;
  private lootRng: Rng;
  private rebuilds = 0;

  constructor(
    windowState: GameState,
    readonly seed: number,
  ) {
    this.state = structuredClone(windowState);
    this.battle = createBattle(this.state, createRng(seed));
    this.battleKey = `${seed}:0`;
    this.lootRng = createRng((seed ^ 0x9e3779b9) >>> 0);
  }

  /** Avança até `ms` desde o início da janela. `onEvents` recebe os eventos (para a cena). */
  advanceTo(ms: number, onEvents?: (e: BattleEvent[]) => void) {
    while (this.elapsedMs + STEP_MS <= ms) {
      this.battle.tick(STEP_MS / 1000);
      this.elapsedMs += STEP_MS;
      const events = this.battle.drainEvents();
      if (events.length) {
        this.handle(events);
        onEvents?.(events);
      }
    }
  }

  private handle(events: BattleEvent[]) {
    for (const e of events) {
      if (e.type === 'kill') {
        const { leveled } = onKill(this.state, e.kind, this.lootRng);
        if (leveled.length) this.refreshStats();
      } else if (e.type === 'waveCleared') {
        onWaveCleared(this.state, e.wasBoss);
        this.battle.setWave(this.state.zone, this.state.wave);
      } else if (e.type === 'teamWiped') {
        onTeamWiped(this.state, e.wasBoss);
        this.battle.zone = this.state.zone;
        this.battle.wave = this.state.wave; // a nova onda nasce quando a equipe reviver
      }
    }
  }

  /** Atualiza atributos dos heróis (nível/itens) sem interromper a luta. */
  refreshStats() {
    const team = teamWithLevels(this.state);
    this.battle.anomalousChance = anomalousChance(this.state);
    this.battle.heroes.forEach((h, i) => {
      const m = team[i];
      if (!m || m.def.id !== h.def.id) return;
      const s = heroStats(m.def, m.level, m.bonus, m.mult);
      const pct = h.maxHp > 0 ? h.hp / h.maxHp : 1;
      Object.assign(h, { level: m.level, maxHp: s.maxHp, atk: s.atk, armor: s.armor, speedMult: s.speedMult, regen: s.regen });
      if (h.alive) h.hp = s.maxHp * pct;
    });
  }

  /** Aplica uma ação gravada no instante atual da sessão. */
  apply(entry: LoggedAction, rng: Rng = replayRng(entry.rolls)): ActionResult {
    const result = applyAction(this.state, entry.action, rng, entry.at);
    if (BATTLE_ACTIONS.has(entry.action.type)) this.onBattleAction(entry.action);
    return result;
  }

  private onBattleAction(action: Action) {
    if (action.type === 'toggleTeam' || action.type === 'moveHero' || action.type === 'autoFormation' || action.type === 'evacuate' || action.type === 'openStarterChest' || action.type === 'openHeroChest') {
      // equipe diferente (ou evacuação) → luta nova (seed derivado, igual nos dois lados)
      this.rebuilds++;
      this.battle = createBattle(this.state, createRng((this.seed ^ Math.imul(this.rebuilds, 0x85ebca6b)) >>> 0));
      this.battleKey = `${this.seed}:${this.rebuilds}`;
    } else if (action.type === 'challengeBoss') {
      this.battle.setWave(this.state.zone, this.state.wave);
    } else {
      this.refreshStats();
    }
  }

  /** Reconstrói uma sessão: estado inicial + ações, até `untilMs`. */
  static replay(windowState: GameState, seed: number, actions: LoggedAction[], untilMs: number, onEvents?: (e: BattleEvent[]) => void) {
    const s = new GameSession(windowState, seed);
    for (const a of actions) {
      s.advanceTo(a.t, onEvents);
      s.apply(a);
    }
    s.advanceTo(untilMs, onEvents);
    return s;
  }
}
