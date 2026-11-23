/*
# Brand kit

1. Modified Tables
- profiles: the owner's saved brand, filled in from their website or by hand on the My brand page.
  - website_url: the site the brand was read from
  - business_brief, target_audience: prefill the matching brief questions
  - default_tone: one of the brief tones (Bold, Playful, Premium, Warm, Witty)
  - brand_voice (already existed): a few sentences on how the brand sounds
  - words_avoid: words and phrases the copy should never use
  - brand_colors: hex colours like '#D6286A', most important first
  - brand_fonts: font names found on the site
  - logo_path: the logo's file in the brand-assets bucket
  - brand_updated_at: when the brand was last saved

2. Storage
- New private bucket `brand-assets` for logos (JPEG, PNG or WebP, up to 5 MB each; SVGs are skipped because they can carry scripts).
- Files live under a folder named after the owner's user id. The app shows them through
  short-lived signed links, so nothing in the bucket is public.

3. Security
- profiles keeps its existing policies: each user can read and update only their own row.
- Signed-in users can read, add, replace and delete only files inside their own brand folder.
- Anonymous visitors get no access.

4. Notes
- Safe to re-run: columns, bucket and policies are created with IF NOT EXISTS / ON CONFLICT or dropped first.
*/

alter table public.profiles
  add column if not exists website_url      text,
  add column if not exists business_brief   text,
  add column if not exists target_audience  text,
  add column if not exists default_tone     text,
  add column if not exists words_avoid      text[] not null default '{}',
  add column if not exists brand_colors     text[] not null default '{}',
  add column if not exists brand_fonts      text[] not null default '{}',
  add column if not exists logo_path        text,
  add column if not exists brand_updated_at timestamptz;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-assets', 'brand-assets', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "brand_assets_owner_select" on storage.objects;
create policy "brand_assets_owner_select" on storage.objects for select to authenticated
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "brand_assets_owner_insert" on storage.objects;
create policy "brand_assets_owner_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "brand_assets_owner_update" on storage.objects;
create policy "brand_assets_owner_update" on storage.objects for update to authenticated
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "brand_assets_owner_delete" on storage.objects;
create policy "brand_assets_owner_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'brand-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
