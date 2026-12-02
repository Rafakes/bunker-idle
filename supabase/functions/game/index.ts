// Edge Function "game": o servidor do Bunker Idle.
// A lógica do jogo vem de src/ (mesmo código do navegador), empacotada em logic.js
// com `npm run build:server`. Este ficheiro só trata de login, base de dados e HTTP.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleRequest } from './logic.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function secretKey() {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (keys.default) return keys.default as string;
  } catch {
    /* usa a chave antiga */
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), { auth: { persistSession: false } });

const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const ms = (v: string) => new Date(v).getTime();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  // Quem é o jogador? (token da sessão do Supabase Auth)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError || !auth.user) return json({ error: 'Sessão inválida' }, 401);
  const userId = auth.user.id;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Pedido inválido' }, 400);
  }
  if (JSON.stringify(body).length > 200_000) return json({ error: 'Pedido grande demais' }, 413);
  const request = {
    op: body.op === 'action' ? 'action' : 'sync',
    action: body.action,
    t: typeof body.t === 'number' ? body.t : undefined,
    seed: typeof body.seed === 'number' ? body.seed : undefined,
    localState: body.localState,
    ui: body.ui,
  } as const;

  // Até 3 tentativas se outro pedido do mesmo jogador gravar ao mesmo tempo
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error } = await admin.from('saves').select('*').eq('user_id', userId).maybeSingle();
    if (error) return json({ error: 'Erro na base de dados' }, 500);

    const existing = row
      ? {
          state: row.state,
          window_state: row.window_state,
          battle_seed: Number(row.battle_seed),
          window_start: ms(row.window_start),
          window_actions: row.window_actions ?? [],
          imported: row.imported,
          last_tick: ms(row.last_tick),
          session_start: row.session_start ? ms(row.session_start) : null,
          active_ms: row.active_ms === null || row.active_ms === undefined ? null : Number(row.active_ms),
          run_start: row.run_start ? ms(row.run_start) : null,
        }
      : null;

    const now = Date.now();
    const { row: next, response, logs } = handleRequest(existing, request, now, random);
    const record = {
      user_id: userId,
      state: next.state,
      window_state: next.window_state,
      battle_seed: next.battle_seed,
      window_start: new Date(next.window_start).toISOString(),
      window_actions: next.window_actions,
      imported: next.imported,
      last_tick: new Date(next.last_tick).toISOString(),
      session_start: next.session_start ? new Date(next.session_start).toISOString() : null,
      active_ms: Math.round(next.active_ms ?? 0),
      run_start: next.run_start ? new Date(next.run_start).toISOString() : null,
      updated_at: new Date(now).toISOString(),
    };

    let saved: unknown[] | null = null;
    if (row) {
      const r = await admin.from('saves').update(record).eq('user_id', userId).eq('updated_at', row.updated_at).select('user_id');
      saved = r.data;
    } else {
      const r = await admin.from('saves').insert(record).select('user_id');
      saved = r.error ? null : r.data;
    }
    if (!saved || saved.length === 0) continue; // conflito: tenta de novo

    if (logs.length) await admin.from('reward_log').insert(logs.map((l) => ({ user_id: userId, kind: l.kind, payload: l.payload })));
    return json(response, response.error ? 422 : 200);
  }
  return json({ error: 'Tente de novo' }, 409);
});
