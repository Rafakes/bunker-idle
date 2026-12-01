-- só conta quem abriu o baú inicial (contas vazias são testes ou quem desistiu antes de começar)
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
  and jsonb_array_length(coalesce(s.state->'recruited', '[]'::jsonb)) > 0
order by max_zone;

-- contas que entraram mas nunca abriram o baú inicial
create or replace view analytics.never_started as
select count(*)::int as accounts,
       count(*) filter (where created_at > now() - interval '7 days')::int as last_7_days
from public.saves
where jsonb_array_length(coalesce(state->'recruited', '[]'::jsonb)) = 0;
