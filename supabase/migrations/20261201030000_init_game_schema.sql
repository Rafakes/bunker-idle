-- Save de cada jogador. Só o servidor (Edge Function com service role) escreve.
create table public.saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  -- janela de combate atual: o cliente e o servidor simulam a mesma luta com este seed
  battle_seed bigint not null,
  window_start timestamptz not null default now(),
  imported boolean not null default false,
  last_tick timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Registo de recompensas e ações (auditoria / anti-trapaça)
create table public.reward_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index reward_log_user_created_idx on public.reward_log (user_id, created_at desc);

alter table public.saves enable row level security;
alter table public.reward_log enable row level security;

-- O jogador só pode LER o próprio save. Sem políticas de insert/update/delete:
-- escrever só é possível pelo servidor.
create policy "ler o próprio save" on public.saves
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "ler o próprio registo" on public.reward_log
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke insert, update, delete on public.saves from anon, authenticated;
revoke insert, update, delete on public.reward_log from anon, authenticated;
