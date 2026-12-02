import { createClient, type Session } from '@supabase/supabase-js';
import type { GameRequest, GameResponse } from '../server/handler';
import { GAME_FUNCTION_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config';
import { drainUi, requeueUi } from './uiLog';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export class NetworkError extends Error {}

/** Garante uma sessão: usa a guardada ou cria um jogador convidado. */
export async function ensureSession(): Promise<Session> {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: anon, error } = await supabase.auth.signInAnonymously();
  if (error || !anon.session) throw new NetworkError(error?.message ?? 'Não foi possível entrar');
  return anon.session;
}

/** Chama o servidor do jogo. */
export async function callGame(body: GameRequest, timeoutMs = 12000): Promise<GameResponse> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new NetworkError('Sem sessão');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const ui = drainUi();
  try {
    const res = await fetch(GAME_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify(ui.length ? { ...body, ui } : body),
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => null);
    if (res.status === 422 && json) return json as GameResponse; // ação recusada, mas com o estado certo
    if (!res.ok || !json) {
      requeueUi(ui);
      throw new NetworkError(json?.error ?? `Erro ${res.status}`);
    }
    return json as GameResponse;
  } catch (e) {
    if (e instanceof NetworkError) throw e;
    requeueUi(ui);
    throw new NetworkError('Sem conexão');
  } finally {
    clearTimeout(timer);
  }
}

export async function currentUser() {
  const { data } = await supabase.auth.getUser();
  return data.user;
}

/** Guarda a conta de convidado com um email (o progresso fica o mesmo). */
export async function linkEmail(email: string) {
  const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: location.origin });
  if (error) throw new Error(error.message);
}

/** Entrar numa conta existente noutro aparelho (link mágico por email). */
export async function signInWithEmail(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin } });
  if (error) throw new Error(error.message);
}

export async function signOut() {
  await supabase.auth.signOut();
}
