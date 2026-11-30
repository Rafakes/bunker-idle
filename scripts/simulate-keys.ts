/**
 * Quantas Chaves de Bunker um jogador ganha por semana?
 * Simula o combate real em alguns pontos do jogo e projeta:
 *   2h/dia de jogo ativo (com chefes) + 8h/dia offline (sem chefes).
 * Uso: npx tsx scripts/simulate-keys.ts
 */
import { BALANCE } from '../src/data/balance';
import { Battle } from '../src/core/combat';
import { createRng } from '../src/core/rng';
import { newGame, teamWithLevels } from '../src/core/state';

const ACTIVE_H = 2;
const OFFLINE_H = 8;
const SAMPLE_S = 600;

const scenarios = [
  { label: 'início (zona 3, nv 5)', zone: 3, level: 5 },
  { label: 'meio (zona 10, nv 20)', zone: 10, level: 20 },
  { label: 'avançado (zona 16, nv 30)', zone: 16, level: 30 },
];

const k = BALANCE.bunkerKey;
console.log(`Taxas: comum ${k.common} · chefe ${k.boss} · anômalo ${k.anomalous}\n`);

for (const sc of scenarios) {
  const s = newGame();
  for (const id in s.heroes) s.heroes[id].level = sc.level;
  const b = new Battle({ team: teamWithLevels(s), zone: sc.zone, wave: 1, rng: createRng(42) });
  const counts = { common: 0, boss: 0, anomalous: 0 };
  let wave = 1;
  for (let t = 0; t < SAMPLE_S; t++) {
    b.tick(1);
    for (const e of b.drainEvents()) {
      if (e.type === 'kill') counts[e.kind]++;
      if (e.type === 'waveCleared') {
        wave = wave >= BALANCE.wavesPerZone ? 1 : wave + 1;
        b.setWave(sc.zone, wave);
      }
    }
  }
  const perHour = (n: number) => (n / SAMPLE_S) * 3600;
  const activeKeys =
    ACTIVE_H * (perHour(counts.common) * k.common + perHour(counts.boss) * k.boss + perHour(counts.anomalous) * k.anomalous);
  const offlineKeys = OFFLINE_H * (perHour(counts.common) * k.common + perHour(counts.anomalous) * k.anomalous);
  const week = (activeKeys + offlineKeys) * 7;
  console.log(
    `${sc.label.padEnd(28)} ${Math.round(perHour(counts.common + counts.anomalous + counts.boss))} abates/h → ${week.toFixed(2)} chaves/semana`,
  );
}
