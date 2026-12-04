/**
 * Teste de ritmo: se uma mudança de balanço tirar o jogo da curva alvo, este teste avisa.
 * Para ver a tabela completa: npx tsx scripts/pacing.ts
 */
import { describe, expect, it } from 'vitest';
import { PACING_HOURS, PROFILES, medianPacing, checkPacing, checkSpread } from './pacing';

describe('ritmo do jogo', () => {
  it('segue a curva alvo (zonas 2–15) nos três perfis de sorte', () => {
    const results = PROFILES.map((p) => medianPacing(p, PACING_HOURS));
    const problems = [...checkPacing(results).flatMap((c) => c.problems), ...checkSpread(results)];
    expect(problems).toEqual([]);
  }, 400_000);
});
