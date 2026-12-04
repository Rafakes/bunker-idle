/**
 * Simulador de ritmo: um "bot" joga de forma razoável (sem offline) e mede quanto tempo
 * ativo leva a chegar a cada zona. Usado por scripts/pacing.ts e pelo teste de ritmo.
 *
 * Política do bot (a cada 5 s de jogo):
 *  - recolhe objetivos; abre baús; desafia o chefe 60 s depois de cair para o farm;
 *  - fabrica o melhor item conhecido de cada tipo quando melhora o equipado;
 *  - promove ★ quando pode; treina o herói mais fraco; constrói Arsenal/Enfermaria com o que sobra;
 *  - entra no Bunker a cada 2 h de jogo ativo (≈ 1 dia real de quem joga 2 h/dia), se tiver o PP.
 */
import { ActionError, type Action } from '../core/actions';
import { GameSession } from '../core/session';
import { createRng } from '../core/rng';
import { newGame, trainCost, atLevelCap, type GameState } from '../core/state';
import { RECIPES } from '../data/recipes';
import { HEROES } from '../data/heroes';
import { baseRank, promoteInfo, teamSize } from '../core/roster';
import { checkCraft } from '../core/synthesis';
import { autoPick, fusionGroups } from '../core/fusion';
import { CHEST_TIERS } from '../core/progress';
import { BUILDINGS, buildCost, campLevel, canBuild, goldCap, hasMat, itemCap, maxLevelNow } from '../core/camp';

/** Perfis de sorte: herói inicial e quem chega em cada zona (nos baús de herói garantidos). */
export interface Profile {
  id: string;
  name: string;
  start: string;
  /** zona → herói recrutado ao chegar lá. Sem isto, abre os baús de herói de verdade. */
  at?: Record<number, string>;
  /** false = não usa a fusão (para comparar) */
  fuse?: boolean;
}

export const PROFILES: Profile[] = [
  { id: 'azar', name: 'Azarado (só tier C)', start: 'bruno', at: { 3: 'ana', 7: 'lia', 10: 'tiago', 11: 'rui', 15: 'ze' } },
  { id: 'normal', name: 'Normal (C/B/A)', start: 'lia', at: { 3: 'ze', 7: 'dita', 10: 'tiago', 11: 'duda', 15: 'nina' } },
  // S só sai de baús a partir da zona 8 e SS a partir da 15
  { id: 'sorte', name: 'Sortudo (A/S/SS)', start: 'duda', at: { 3: 'caio', 7: 'dita', 10: 'mel', 11: 'beto', 15: 'fenix' } },
];

/**
 * Curva alvo em minutos de jogo ATIVO para o perfil normal: [mínimo, máximo].
 * Mais rápido que o mínimo = fácil demais; mais lento que o máximo = trava.
 */
export const PACING_HOURS = 12;

export const TARGETS: Record<number, [number, number]> = {
  2: [1, 6],
  // começo rápido de propósito (o jogador não pode ficar parado nos primeiros minutos)
  3: [1, 12],
  5: [4, 35],
  7: [20, 60],
  10: [40, 100],
  // v5 (Base que libera): as zonas 11–15 pedem QG 3, Oficina 3 e Armazém; ficou de propósito mais lento
  12: [80, 240],
  15: [200, 720],
};
/**
 * O azarado pode levar até isto × o tempo do normal; o sortudo pelo menos isto ×.
 * Alvo: sortudo ~2× mais rápido. Com a fusão ele chega a 2,1× nas zonas 12–13 (aceito em 02/12/2026),
 * então o teste tolera até 2,15×.
 */
export const SPREAD = { azar: 1.8, sorte: 1 / 2.15 };

export interface PacingResult {
  profile: string;
  hours: number;
  /** zona → minutos ativos até lá chegar */
  zones: Record<number, number>;
  finalZone: number;
  heroes: string[];
  /** maior tempo seguido na mesma zona (minutos) e qual */
  longestStall: { zone: number; minutes: number };
  evacuations?: number;
}

const BUNKER_EVERY_MS = 2 * 3600_000;

export interface PacingOpts {
  /** Evacua quando fica este tempo (min) parado na mesma zona, a partir da zona 12. Sem isto, nunca evacua. */
  evacuateAfterMin?: number;
}

export function simulatePacing(profile: Profile, hours: number, seed = 7, probe?: (st: GameState, minutes: number) => void, opts: PacingOpts = {}): PacingResult {
  const session = new GameSession(newGame(), seed);
  const rng = createRng(seed * 31 + 1);
  const s = () => session.state;
  const t0 = Date.UTC(2026, 0, 5, 12); // segunda-feira ao meio-dia
  let now = t0;

  const act = (action: Action) => {
    try {
      session.apply({ t: session.elapsedMs, at: now, action, rolls: [] }, rng);
      return true;
    } catch (e) {
      if (e instanceof ActionError) return false;
      throw e;
    }
  };

  const recruit = (id: string) => {
    const st = s();
    if (st.recruited.includes(id)) return;
    const def = HEROES.find((h) => h.id === id)!;
    st.recruited.push(id);
    st.heroes[id] = { level: 1, xp: 0, rank: baseRank(def) };
    act({ type: 'toggleTeam', heroId: id });
  };

  // herói inicial fixo (no jogo real sai aleatório do baú inicial)
  s().recruited.push(profile.start);
  s().heroes[profile.start] = { level: 1, xp: 0, rank: baseRank(HEROES.find((h) => h.id === profile.start)!) };
  s().teamIds.push(profile.start);
  act({ type: 'autoFormation' });

  const zones: Record<number, number> = { 1: 0 };
  let farmSince = -1;
  let lastBunkerDay = -1;
  let stall = { zone: 1, minutes: 0 };
  let zoneSince = 0;
  let runZone = 1;
  let runZoneSince = 0;
  let evacuations = 0;

  const STEP = 5000;
  const END = hours * 3600_000;
  for (let t = STEP; t <= END; t += STEP) {
    session.advanceTo(t);
    now = t0 + t;
    const st = s();

    if (zones[st.maxZone] === undefined) {
      const stayed = (t - zoneSince) / 60000;
      if (stayed > stall.minutes) stall = { zone: st.maxZone - 1, minutes: Math.round(stayed) };
      zoneSince = t;
      zones[st.maxZone] = Math.round(t / 60000);
      const id = profile.at?.[st.maxZone];
      if (id) recruit(id);
    }

    if (probe && t % 60_000 === 0) probe(st, t / 60000);
    if (st.zone !== runZone) {
      runZone = st.zone;
      runZoneSince = t;
    } else if (opts.evacuateAfterMin && st.zone >= 12 && t - runZoneSince >= opts.evacuateAfterMin * 60_000 && act({ type: 'evacuate' })) {
      evacuations++;
      runZone = 1;
      runZoneSince = t;
    }
    while (act({ type: 'claimGoal' }));

    if (st.farmMode) {
      if (farmSince < 0) farmSince = t;
      else if (t - farmSince >= 60_000) {
        act({ type: 'challengeBoss' });
        farmSince = -1;
      }
    } else farmSince = -1;

    // baús (com perfil fixo os heróis vêm do perfil, não dos baús)
    if (!profile.at) while (st.heroChests > 0) act({ type: 'openHeroChest' });
    while (st.recipeChests > 0) act({ type: 'openRecipeChest' });
    for (const tier of CHEST_TIERS) while (st.chests[tier] > 0 && act({ type: 'openChest', tier }));

    // vagas novas na equipe
    for (const id of st.recruited) if (st.teamIds.length < teamSize(st) && !st.teamIds.includes(id)) act({ type: 'toggleTeam', heroId: id });

    // Bunker: 1 entrada grátis por dia; quem joga ~2 h ativas por dia ganha uma a cada 2 h de jogo
    const day = Math.floor(t / BUNKER_EVERY_MS);
    if (day !== lastBunkerDay && act({ type: 'bunker', typeId: 'militar' })) {
      lastBunkerDay = day;
      act({ type: 'autoEquip' });
    }

    // mochila cheia: desmonta as sobras
    if (st.items.length >= itemCap(st) - 2) act({ type: 'dismantleExtras' });

    // fabricar
    for (const slot of ['arma', 'armadura', 'acessorio', 'ferramenta'] as const) {
      const best = RECIPES.filter((r) => r.slot === slot && st.blueprints.includes(r.id)).sort((a, b) => (b.level ?? b.tier * 10) - (a.level ?? a.tier * 10))[0];
      if (!best) continue;
      const lvl = best.level ?? best.tier * 10;
      const equipped = st.teamIds.map((id) => {
        const uid = st.equipment[id]?.[slot];
        return uid ? (st.items.find((i) => i.uid === uid)?.level ?? 0) : 0;
      });
      if (Math.min(...equipped) >= lvl || !checkCraft(st, best, []).ok) continue;
      if (act({ type: 'synth', recipeId: best.id, catalysts: [] })) act({ type: 'autoEquip' });
    }

    // fundir os itens que sobram (baús, Bunker, fabricação)
    if (profile.fuse !== false) {
      for (let n = 0; n < 6; n++) {
        // só funde o que vai servir: o melhor do grupo é pelo menos tão bom quanto o pior equipado daquele tipo
        const g = fusionGroups(st).find((grp) => {
          const slot = grp[0].slot;
          const lv = st.teamIds.map((id) => {
            const uid = st.equipment[id]?.[slot];
            return uid ? (st.items.find((i) => i.uid === uid)?.level ?? 0) : 0;
          });
          return Math.max(...grp.map((i) => i.level)) >= Math.min(...lv);
        });
        const uids = g && autoPick(st, g);
        if (!uids || !act({ type: 'fuse', uids })) break;
        act({ type: 'autoEquip' });
      }
    }

    // promover
    for (const id of st.teamIds) if (atLevelCap(st, id)) {
      const i = promoteInfo(st, id);
      if (i.goldOk && i.fragsOk && !i.missing.length) act({ type: 'promote', heroId: id });
    }

    // Base que libera: QG sempre que der; Quartel até 5 vagas ou quando trava uma ★; Oficina até o tier das receitas; Armazém quando enche
    const bld = (id: string) => BUILDINGS.find((b) => b.id === id)!;
    const starBlocked = st.teamIds.some((id) => atLevelCap(st, id) && !promoteInfo(st, id).quartelOk);
    const bestTier = Math.max(1, ...RECIPES.filter((r) => st.blueprints.includes(r.id)).map((r) => r.tier));
    const wanted = [
      ...(campLevel(st, 'oficina') < bestTier ? ['oficina'] : []),
      'qg',
      ...(teamSize(st) < 5 || starBlocked ? ['quartel'] : []),
      ...(campLevel(st, 'oficina') < 2 ? ['oficina'] : []),
    ];
    // guarda ouro para o próximo destravamento (como um jogador faria), em vez de gastar tudo em treino
    let saving = false;
    for (const id of wanted) {
      const b = bld(id);
      const lvl = campLevel(st, b.id);
      if (lvl >= maxLevelNow(st, b)) continue;
      if (canBuild(st, b)) { act({ type: 'build', id }); continue; }
      const c = buildCost(b, lvl, st.zone);
      const matsOk = Object.entries(c.materials).every(([m, n]) => hasMat(st.materials, m, n));
      if (c.gold > goldCap(st)) { if (canBuild(st, bld('armazem'))) act({ type: 'build', id: 'armazem' }); continue; }
      if (matsOk) saving = true;
    }
    if (st.gold >= 0.6 * goldCap(st) && canBuild(st, bld('armazem'))) act({ type: 'build', id: 'armazem' });

    // base: Arsenal/Enfermaria quando custam pouco perto de um treino (a base usa os materiais que sobram)
    const weakest = [...st.teamIds].filter((x) => !atLevelCap(st, x)).sort((a, b) => st.heroes[a].level - st.heroes[b].level)[0];
    const bId = st.camp.arsenal <= st.camp.enfermaria ? 'arsenal' : 'enfermaria';
    const bCost = buildCost(BUILDINGS.find((b) => b.id === bId)!, st.camp[bId], st.zone).gold;
    if (!saving && (!weakest || bCost <= 3 * trainCost(st, weakest))) act({ type: 'build', id: bId });

    // treinar o mais fraco
    for (let k = 0; k < 20 && !saving; k++) {
      const id = [...st.teamIds].filter((x) => !atLevelCap(st, x)).sort((a, b) => st.heroes[a].level - st.heroes[b].level)[0];
      if (!id || st.gold < trainCost(st, id)) break;
      act({ type: 'train', heroId: id });
    }
  }

  const st = s();
  const last = (END - zoneSince) / 60000;
  if (last > stall.minutes) stall = { zone: st.maxZone, minutes: Math.round(last) };
  return { profile: profile.id, hours, zones, finalZone: st.maxZone, heroes: [...st.recruited], longestStall: stall, evacuations };
}

/** Mediana de vários seeds (a sorte de cada luta muda muito uma zona isolada). */
/** Mediana de 9 seeds: cada mudança de sorte embaralha tudo, e 5 seeds ainda oscilavam ±20% numa zona. */
export const PACING_SEEDS = [3, 7, 11, 19, 23, 29, 31, 37, 41];

export function medianPacing(profile: Profile, hours: number, seeds = PACING_SEEDS): PacingResult {
  const runs = seeds.map((sd) => simulatePacing(profile, hours, sd));
  const zones: Record<number, number> = {};
  const maxZ = Math.max(...runs.map((r) => r.finalZone));
  for (let z = 1; z <= maxZ; z++) {
    const ts = runs.map((r) => r.zones[z]).filter((v): v is number => v !== undefined).sort((a, b) => a - b);
    if (ts.length * 2 > runs.length) zones[z] = ts[Math.floor((runs.length - 1) / 2)] ?? ts[0];
  }
  const finalZone = Math.max(...Object.keys(zones).map(Number));
  const stall = runs.map((r) => r.longestStall).sort((a, b) => a.minutes - b.minutes)[Math.floor(runs.length / 2)];
  return { profile: profile.id, hours, zones, finalZone, heroes: runs[0].heroes, longestStall: stall };
}

export interface PacingCheck {
  zone: number;
  target: [number, number];
  normal?: number;
  azar?: number;
  sorte?: number;
  problems: string[];
}

/** Compara os resultados com a curva alvo. Devolve uma linha por zona alvo. */
export function checkPacing(results: PacingResult[]): PacingCheck[] {
  const by = Object.fromEntries(results.map((r) => [r.profile, r]));
  return Object.entries(TARGETS).map(([z, target]) => {
    const zone = Number(z);
    const normal = by.normal?.zones[zone];
    const azar = by.azar?.zones[zone];
    const sorte = by.sorte?.zones[zone];
    const problems: string[] = [];
    if (normal === undefined) problems.push(`normal não chegou à zona ${zone}`);
    else {
      if (normal < target[0]) problems.push(`zona ${zone} rápida demais (${normal} min < ${target[0]})`);
      if (normal > target[1]) problems.push(`zona ${zone} lenta demais (${normal} min > ${target[1]})`);
    }
    return { zone, target, normal, azar, sorte, problems };
  });
}

/** Diferença de sorte em TODAS as zonas de 5 a 15 (não só nas zonas alvo). */
export function checkSpread(results: PacingResult[]): string[] {
  const by = Object.fromEntries(results.map((r) => [r.profile, r]));
  const out: string[] = [];
  for (let z = 5; z <= 15; z++) {
    const normal = by.normal?.zones[z];
    if (normal === undefined) continue;
    const azar = by.azar?.zones[z];
    const sorte = by.sorte?.zones[z];
    if (azar !== undefined && azar > Math.max(normal * SPREAD.azar, normal + 5)) out.push(`zona ${z}: azarado ${azar} min — mais de ${SPREAD.azar}× o normal (${normal})`);
    if (sorte !== undefined && sorte < Math.min(normal * SPREAD.sorte, normal - 5)) out.push(`zona ${z}: sortudo ${sorte} min — mais de ${(1 / SPREAD.sorte).toFixed(2).replace('.', ',')}× mais rápido que o normal (${normal})`);
  }
  return out;
}
