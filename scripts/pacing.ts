/**
 * Relatório de ritmo: simula os 3 perfis de sorte e compara com a curva alvo.
 * Uso: npx tsx scripts/pacing.ts [horas=PACING_HOURS]   (grava docs/pacing.json)
 */
import { writeFileSync } from 'node:fs';
import { PROFILES, PACING_SEEDS, medianPacing, checkPacing, checkSpread, PACING_HOURS } from '../src/sim/pacing';

const HOURS = Number(process.argv[2] ?? PACING_HOURS);
const SEEDS = PACING_SEEDS;

const results = PROFILES.map((p) => medianPacing(p, HOURS, SEEDS));
const checks = checkPacing(results);

const fmt = (m?: number) => (m === undefined ? '—' : m < 120 ? `${m} min` : `${(m / 60).toFixed(1)} h`);
console.log(`Ritmo · ${HOURS}h ativas · mediana dos seeds ${SEEDS.join(', ')}\n`);
console.log('zona | alvo (normal)  | azarado  | normal   | sortudo  | ');
for (const c of checks) {
  console.log(`${String(c.zone).padStart(4)} | ${`${fmt(c.target[0])}–${fmt(c.target[1])}`.padEnd(14)} | ${fmt(c.azar).padEnd(8)} | ${fmt(c.normal).padEnd(8)} | ${fmt(c.sorte).padEnd(8)} | ${c.problems.length ? '⚠ ' + c.problems.join('; ') : 'ok'}`);
}
const spread = checkSpread(results);
console.log(spread.length ? '\n⚠ Sorte:\n  ' + spread.join('\n  ') : '\nSorte: ok (azarado ≤ 1,8× · sortudo ≤ 2× mais rápido)');
console.log('');
for (const r of results) console.log(`${r.profile}: zona final ${r.finalZone}, maior parada ${r.longestStall.minutes} min na zona ${r.longestStall.zone}`);

writeFileSync('docs/pacing.json', JSON.stringify({ hours: HOURS, seeds: SEEDS, generated: new Date().toISOString().slice(0, 10), results, checks }, null, 1));
