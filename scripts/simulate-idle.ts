/** Jogador "parado": só deixa lutar (ou só treina, com o argumento train). Uso: npx tsx scripts/simulate-idle.ts [train] */
const TRAIN = process.argv[2] === 'train';
import { GameSession } from '../src/core/session';
import { newGame, trainHero } from '../src/core/state';
for (const hero of ['bruno','lia','tiago','rui','ze','duda']) {
  const s = newGame(); s.recruited=[hero]; s.teamIds=[hero];
  const g = new GameSession(s, 11);
  const marks: string[] = [];
  let z = 1;
  for (let t = 0; t <= 60*60*1000; t += 1000) { g.advanceTo(t); if (TRAIN && t % 5000 === 0 && trainHero(g.state, hero)) g.refreshStats(); if (g.state.zone>z){z=g.state.zone; marks.push(`z${z}@${Math.round(t/60000)}m`);} }
  console.log(hero, marks.join(' '), 'lv', g.state.heroes[hero].level, 'ouro', g.state.gold);
}
