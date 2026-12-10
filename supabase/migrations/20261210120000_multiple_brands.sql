/*
# Several brands per account

1. New Tables
- brands: one row per brand an owner saves on the My brand page. Same fields the single brand had on profiles.

2. Modified Tables
- campaigns: new `brand_id`, the brand a campaign follows. Null means no brand.
  Deleting a brand keeps its campaigns and sets this back to null.

3. Data
- Each brand saved on profiles is copied into brands.
- A campaign is linked to its owner's copied brand only when the business names match; the rest get no brand.
- The old brand columns on profiles stay, so nothing is lost and older copies of the app keep working.

4. Security
- Signed-in users can read, add, change and delete only their own brands. Anonymous visitors get no access.
*/

create table if not exists public.brands (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  website_url      text,
  business_name    text,
  business_brief   text,
  target_audience  text,
  default_tone     text,
  brand_voice      text,
  words_avoid      text[] not null default '{}',
  brand_colors     text[] not null default '{}',
  brand_fonts      text[] not null default '{}',
  logo_path        text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists brands_user_idx on public.brands(user_id, created_at);

alter table public.brands enable row level security;
revoke all on public.brands from anon;
grant select, insert, update, delete on public.brands to authenticated;

drop policy if exists "brand_owner_all" on public.brands;
create policy "brand_owner_all" on public.brands for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter table public.campaigns
  add column if not exists brand_id uuid references public.brands(id) on delete set null;
create index if not exists campaigns_brand_idx on public.campaigns(brand_id);

-- Copy each saved brand once. Only accounts with no brands yet are touched.
insert into public.brands (user_id, website_url, business_name, business_brief, target_audience, default_tone,
                           brand_voice, words_avoid, brand_colors, brand_fonts, logo_path, created_at, updated_at)
select p.id, p.website_url, p.business_name, p.business_brief, p.target_audience, p.default_tone,
       p.brand_voice, p.words_avoid, p.brand_colors, p.brand_fonts, p.logo_path, p.brand_updated_at, p.brand_updated_at
from public.profiles p
where p.brand_updated_at is not null
  and not exists (select 1 from public.brands b where b.user_id = p.id);

update public.campaigns c
set brand_id = b.id
from public.brands b
where c.brand_id is null
  and b.user_id = c.user_id
  and lower(trim(b.business_name)) = lower(trim(c.business_name));
