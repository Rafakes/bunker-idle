// Calibração do PP do Bunker: npx tsx scripts/bunker-cal.ts > out.csv (poder da equipe × salas limpas por zona)
import { PROFILES, simulatePacing } from '../src/sim/pacing';
import { teamPower } from '../src/core/combat';
import { teamWithLevels } from '../src/core/state';
import { createBunkerBattle, TOTAL_ROOMS } from '../src/core/bunker';

const rows: string[] = [];
for (const p of PROFILES) {
  simulatePacing(p, 30, 7, (st, min) => {
    if (min % 10 && min > 40) return;
    if (min % 2) return;
    const pw = teamPower(teamWithLevels(st));
    for (const heal of [0, 0.3, 0.5]) for (const off of [-3, -2, -1, 0, 1]) {
      const bz = st.zone + off;
      if (bz < 1) continue;
      let full = 0, rooms = 0;
      for (const seed of [1, 2, 3]) {
        const b = createBunkerBattle(st, seed, bz, heal);
        while (!b.finished && b.elapsed < 360) b.tick(1);
        const r = b.outcome === 'cleared' ? TOTAL_ROOMS : b.room - 1;
        rooms += r; if (r === TOTAL_ROOMS) full++;
      }
      rows.push([p.id, min, st.zone, heal, off, bz, pw, rooms / 3, full].join(','));
    }
  });
}
console.log('profile,min,zone,heal,off,bz,power,rooms,full\n' + rows.join('\n'));
