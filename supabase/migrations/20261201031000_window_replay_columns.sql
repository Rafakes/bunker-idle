-- Estado no início da janela + ações feitas durante a janela (com os números aleatórios usados).
-- O servidor reconstrói o estado atual simulando a janela; o cliente faz exatamente o mesmo.
alter table public.saves
  add column window_state jsonb,
  add column window_actions jsonb not null default '[]'::jsonb;
