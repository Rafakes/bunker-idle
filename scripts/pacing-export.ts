/** Converte docs/pacing.json em linhas para o painel de ritmo (docs/pacing-rows.json). */
import { readFileSync, writeFileSync } from 'node:fs';
const p = JSON.parse(readFileSync('docs/pacing.json', 'utf8'));
const by = Object.fromEntries(p.results.map((r: { profile: string }) => [r.profile, r]));
const zones = [...new Set(p.results.flatMap((r: { zones: Record<string, number> }) => Object.keys(r.zones).map(Number)))].sort((a, b) => a - b).filter((z) => z >= 2);
const target = Object.fromEntries(p.checks.map((c: { zone: number; target: [number, number] }) => [c.zone, c.target]));
const rows = zones.map((zone) => ({
  zona: zone,
  alvo_min: target[zone]?.[0] ?? null,
  alvo_max: target[zone]?.[1] ?? null,
  azarado: by.azar?.zones[zone] ?? null,
  normal: by.normal?.zones[zone] ?? null,
  sortudo: by.sorte?.zones[zone] ?? null,
}));
const meta = [
  { label: 'Comando', value: `npx tsx scripts/pacing.ts ${p.hours} && npx tsx scripts/pacing-export.ts` },
  { label: 'Gerado em', value: p.generated },
  { label: 'Seeds (mediana)', value: p.seeds.join(', ') },
  { label: 'src/sim/pacing.ts', value: readFileSync('src/sim/pacing.ts', 'utf8'), type: 'code', lang: 'typescript' },
  { label: 'scripts/pacing-export.ts', value: readFileSync('scripts/pacing-export.ts', 'utf8'), type: 'code', lang: 'typescript' },
];
writeFileSync('docs/pacing-rows.json', JSON.stringify({ rows, meta }));
console.log(rows);
