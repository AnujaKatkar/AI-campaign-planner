/*
# One post on several channels

1. Modified Tables
- calendar_items: new `also_on` column, the extra channels a post goes out on besides `channel`
  (for example a post on Instagram that is also shared to LinkedIn). Existing posts start with none,
  so `channel` stays the main channel and nothing else changes.

2. Notes
- Safe to re-run (IF NOT EXISTS).
*/

alter table public.calendar_items
  add column if not exists also_on text[] not null default '{}'::text[];
