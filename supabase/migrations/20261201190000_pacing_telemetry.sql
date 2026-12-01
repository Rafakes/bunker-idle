-- Telemetria de ritmo: sessão atual, tempo ativo acumulado e início da partida
alter table public.saves
  add column session_start timestamptz,
  add column active_ms bigint not null default 0,
  add column run_start timestamptz;

create index reward_log_kind_created_idx on public.reward_log (kind, created_at desc);

-- Análises num schema próprio (não exposto pela API; só se lê pelo painel do Supabase/SQL)
create schema if not exists analytics;
revoke all on schema analytics from anon, authenticated;

-- Cada vez que um jogador chega pela primeira vez a uma zona
create view analytics.zone_times as
select user_id,
       (payload->>'zone')::int as zone,
       (payload->>'activeMin')::numeric as active_min,
       (payload->>'wallMin')::numeric as wall_min,
       (payload->>'heroes')::int as heroes,
       payload->'team' as team,
       created_at
from public.reward_log
where kind = 'zone';

-- Funil: quantos chegam a cada zona e em quanto tempo (mediana e p75)
create view analytics.pacing_funnel as
select zone,
       count(distinct user_id) as players,
       round(percentile_cont(0.5) within group (order by active_min)::numeric, 1) as active_min_median,
       round(percentile_cont(0.75) within group (order by active_min)::numeric, 1) as active_min_p75,
       round(percentile_cont(0.5) within group (order by wall_min)::numeric / 60, 1) as wall_hours_median
from analytics.zone_times
group by zone
order by zone;

-- Sessões (registadas quando o jogador volta depois de estar fora)
create view analytics.sessions as
select user_id,
       (payload->>'minutes')::numeric as minutes,
       (payload->>'awayMin')::numeric as away_min,
       (payload->>'zone')::int as zone,
       created_at
from public.reward_log
where kind = 'session';

-- Onde os jogadores estão parados agora: zona máxima e há quanto tempo não sobem
create view analytics.stuck_now as
select s.user_id,
       (s.state->>'maxZone')::int as max_zone,
       round(extract(epoch from (now() - coalesce(greatest(z.last_zone_at, s.run_start), s.created_at))) / 3600, 1) as hours_since_new_zone,
       round(extract(epoch from (now() - s.last_tick)) / 3600, 1) as hours_since_seen
from public.saves s
left join lateral (
  select max(created_at) as last_zone_at from public.reward_log r where r.user_id = s.user_id and r.kind = 'zone'
) z on true
order by max_zone;

-- (aplicado em seguida) stuck_now só conta saves da versão atual
create or replace view analytics.stuck_now as
select s.user_id,
       (s.state->>'maxZone')::int as max_zone,
       round(extract(epoch from (now() - coalesce(greatest(z.last_zone_at, s.run_start), s.created_at))) / 3600, 1) as hours_since_new_zone,
       round(extract(epoch from (now() - s.last_tick)) / 3600, 1) as hours_since_seen
from public.saves s
left join lateral (
  select max(created_at) as last_zone_at from public.reward_log r where r.user_id = s.user_id and r.kind = 'zone'
) z on true
where coalesce((s.state->>'version')::int, 1) >= 4
order by max_zone;
