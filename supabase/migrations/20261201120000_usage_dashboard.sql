/*
# OpenAI usage dashboard

1. Modified Tables
- generations: new columns so every OpenAI call can be priced and failures counted.
  - status: 'ok' or 'error' (existing rows are 'ok').
  - error_code: the HTTP status OpenAI returned when a call failed.
  - images, image_size, image_quality: how many pictures a call drew and at what size/quality
    (image pricing depends on these).

2. New Tables
- model_prices: dollars per 1M input/output tokens, and per image, for each model.
  Edit these rows when OpenAI changes prices; the dashboard reprices history from them.
- admin_users: who may open the usage dashboard. Nobody is an admin until a row is added:
    insert into public.admin_users (user_id)
    select id from auth.users where email = 'you@example.com';

3. New Functions
- is_admin(): true when the signed-in user is in admin_users.
- admin_usage(p_days): the whole dashboard as one JSON object. Raises "forbidden" for anyone
  who is not an admin, so the data stays private even if someone finds the page.

4. Security
- model_prices and admin_users get no grants: the app can't read or change them directly.
- Both functions are SECURITY DEFINER with a fixed search_path, and only signed-in users may call them.
*/

alter table public.generations
  add column if not exists status        text not null default 'ok',
  add column if not exists error_code    int,
  add column if not exists images        int,
  add column if not exists image_size    text,
  add column if not exists image_quality text;

do $$ begin
  alter table public.generations add constraint generations_status_check check (status in ('ok', 'error'));
exception when duplicate_object then null; end $$;

create index if not exists generations_created_idx on public.generations(created_at desc);

-- ---------- Prices -----------------------------------------------------
create table if not exists public.model_prices (
  model          text primary key,
  input_per_1m   numeric,   -- USD per 1M input tokens
  output_per_1m  numeric,   -- USD per 1M output tokens
  per_image      numeric,   -- USD per image, used when a call has no token counts
  updated_at     timestamptz not null default now()
);
alter table public.model_prices enable row level security;
revoke all on public.model_prices from anon, authenticated;

-- Check https://openai.com/api/pricing and update these when prices change.
insert into public.model_prices (model, input_per_1m, output_per_1m, per_image) values
  ('gpt-4.1-mini',        0.40, 1.60, null),
  ('gpt-5-mini',          0.25, 2.00, null),
  ('gpt-image-2.5-flare', null, null, null)  -- fill in from the pricing page
on conflict (model) do nothing;

-- ---------- Admins -----------------------------------------------------
create table if not exists public.admin_users (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  added_at  timestamptz not null default now()
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------- Dashboard data ---------------------------------------------
create or replace function public.admin_usage(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := date_trunc('day', now()) - make_interval(days => greatest(1, least(p_days, 365)) - 1);
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with g as (
    select g.*,
      (g.prompt_tokens is not null or g.completion_tokens is not null
        or (coalesce(g.images, 0) > 0 and p.per_image is not null)) as priced,
      coalesce(g.prompt_tokens, 0)     * coalesce(p.input_per_1m, 0)  / 1e6
      + coalesce(g.completion_tokens, 0) * coalesce(p.output_per_1m, 0) / 1e6
      + case when g.prompt_tokens is null and g.completion_tokens is null
             then coalesce(g.images, 0) * coalesce(p.per_image, 0) else 0 end as cost
    from public.generations g
    left join public.model_prices p on p.model = g.model
    where g.created_at >= since
  )
  select jsonb_build_object(
    'since', since,
    'days', greatest(1, least(p_days, 365)),
    'totals', (select jsonb_build_object(
        'calls', count(*),
        'errors', count(*) filter (where status = 'error'),
        'input_tokens', coalesce(sum(prompt_tokens), 0),
        'output_tokens', coalesce(sum(completion_tokens), 0),
        'images', coalesce(sum(images), 0),
        'cost', round(coalesce(sum(cost), 0)::numeric, 4),
        'priced_calls', count(*) filter (where priced),
        'users', count(distinct user_id),
        'avg_ms', round(avg(latency_ms)),
        'p95_ms', round((percentile_cont(0.95) within group (order by latency_ms))::numeric)
      ) from g),
    'daily', (select coalesce(jsonb_agg(d order by d.day), '[]'::jsonb) from (
        select to_char(day, 'YYYY-MM-DD') as day,
          count(g.id) as calls,
          count(g.id) filter (where g.status = 'error') as errors,
          round(coalesce(sum(g.cost), 0)::numeric, 4) as cost
        from generate_series(since, date_trunc('day', now()), interval '1 day') as day
        left join g on date_trunc('day', g.created_at) = day
        group by day) d),
    'features', (select coalesce(jsonb_agg(f order by f.calls desc), '[]'::jsonb) from (
        select kind, model,
          count(*) as calls,
          count(*) filter (where status = 'error') as errors,
          coalesce(sum(prompt_tokens), 0) as input_tokens,
          coalesce(sum(completion_tokens), 0) as output_tokens,
          coalesce(sum(images), 0) as images,
          round(coalesce(sum(cost), 0)::numeric, 4) as cost,
          count(*) filter (where priced) as priced_calls,
          round(avg(latency_ms)) as avg_ms,
          round((percentile_cont(0.95) within group (order by latency_ms))::numeric) as p95_ms
        from g group by kind, model) f),
    'users', (select coalesce(jsonb_agg(u order by u.cost desc, u.calls desc), '[]'::jsonb) from (
        select coalesce(a.email, 'deleted user') as email,
          count(*) as calls,
          count(*) filter (where g.kind = 'full_campaign' and g.status = 'ok') as campaigns,
          coalesce(sum(g.images), 0) as images,
          count(*) filter (where g.status = 'error') as errors,
          round(coalesce(sum(g.cost), 0)::numeric, 4) as cost,
          max(g.created_at) as last_seen
        from g left join auth.users a on a.id = g.user_id
        group by a.email
        order by cost desc, calls desc
        limit 10) u),
    'missing_prices', (select coalesce(jsonb_agg(distinct g.model), '[]'::jsonb)
        from g left join public.model_prices p on p.model = g.model
        where g.model is not null
          and (p.model is null
            or (coalesce(g.images, 0) > 0 and p.per_image is null and p.input_per_1m is null)
            or (coalesce(g.images, 0) = 0 and p.input_per_1m is null)))
  ) into result;

  return result;
end $$;
revoke all on function public.admin_usage(int) from public, anon;
grant execute on function public.admin_usage(int) to authenticated;
