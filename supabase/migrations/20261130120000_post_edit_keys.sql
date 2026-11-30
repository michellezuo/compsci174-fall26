-- =====================================================================
-- Secure post editing & deletion with per-post edit keys
-- =====================================================================
-- NOT applied automatically. A project admin runs this once in the
-- Supabase SQL editor (see docs/POST_EDITING.md).
--
-- Safe by design:
--   * Additive only. No existing post is modified or deleted.
--   * Re-runnable: "if not exists" / "create or replace" everywhere.
--   * Existing posts have no edit key, so they stay read-only.
--   * Public posting is unchanged: the existing direct insert into
--     public.posts keeps working exactly as before (other forks rely on it).
--   * like_post is not touched.
--
-- How ownership works (no accounts):
--   1. The browser generates a random 256-bit edit key for each new post.
--   2. create_post() inserts the post AND the SHA-256 hash of the key in
--      one transaction. Only the hash is stored, never the key itself.
--   3. The browser keeps the key (localStorage). Editing or deleting sends
--      the key; update_post()/delete_post() hash it and compare on the
--      server. A post id alone, or any client-side flag, is never trusted.
--   SHA-256 without salt is fine here because the key is 256 random bits
--   (unguessable); slow password hashes exist for human-chosen passwords.
-- =====================================================================

begin;

-- digest() for SHA-256. Supabase keeps extensions in the "extensions" schema.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. "Last edited" time (nullable, additive). created_at is never changed.
-- ---------------------------------------------------------------------
alter table public.posts add column if not exists updated_at timestamptz;

-- ---------------------------------------------------------------------
-- 2. Edit-key hashes, in their OWN table that the API cannot read.
--    (A column on posts would be exposed by `select *` and broadcast to
--    every visitor by Realtime.)  Deleting a post deletes its key row.
-- ---------------------------------------------------------------------
create table if not exists public.post_edit_keys (
  post_id    bigint primary key references public.posts (id) on delete cascade,
  key_hash   text        not null check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

-- RLS on with NO policies, plus no grants = no direct access for anon or
-- authenticated users. Only the SECURITY DEFINER functions below touch it.
alter table public.post_edit_keys enable row level security;
revoke all on table public.post_edit_keys from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Internal helpers (not callable through the API)
-- ---------------------------------------------------------------------

-- Same rules the app enforces. SECURITY DEFINER functions skip RLS
-- policies, so the functions re-check everything themselves and are never
-- looser than the website's own form. Table CHECK constraints still apply.
create or replace function public._post_fields_valid(
  p_kind text, p_title text, p_body text, p_link text
) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_kind in ('story', 'song', 'image', 'data', 'other')
     and length(btrim(coalesce(p_title, ''))) between 1 and 100
     and length(coalesce(p_body, '')) <= 2000
     and (nullif(btrim(coalesce(p_link, '')), '') is null
          or (length(btrim(p_link)) <= 500 and btrim(p_link) ~* '^https://[^\s/]+\.[^\s]+'));
$$;

create or replace function public._edit_key_hash(p_key text)
returns text
language sql immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_key, 'UTF8'), 'sha256'), 'hex');
$$;

create or replace function public._edit_key_matches(p_post_id bigint, p_key text)
returns boolean
language sql stable
security definer
set search_path = ''
as $$
  select p_key is not null
     and length(p_key) between 32 and 128
     and exists (
       select 1 from public.post_edit_keys k
       where k.post_id = p_post_id
         and k.key_hash = public._edit_key_hash(p_key)
     );
$$;

-- ---------------------------------------------------------------------
-- 4. create_post: publish a post and register its edit key (atomically)
-- ---------------------------------------------------------------------
create or replace function public.create_post(
  p_author   text,
  p_kind     text,
  p_title    text,
  p_body     text default null,
  p_link     text default null,
  p_edit_key text default null
) returns public.posts
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_post public.posts;
begin
  if p_edit_key is null or length(p_edit_key) not between 32 and 128 then
    raise exception 'A valid edit key is required.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_author, ''))) not between 1 and 30
     or not public._post_fields_valid(p_kind, p_title, p_body, p_link) then
    raise exception 'Some fields are missing or invalid.' using errcode = '22023';
  end if;

  insert into public.posts (author, kind, title, body, link)
  values (btrim(p_author), p_kind, btrim(p_title),
          nullif(btrim(coalesce(p_body, '')), ''),
          nullif(btrim(coalesce(p_link, '')), ''))
  returning * into new_post;

  insert into public.post_edit_keys (post_id, key_hash)
  values (new_post.id, public._edit_key_hash(p_edit_key));

  return new_post;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. update_post: change title / category / text / link of YOUR post.
--    Author, likes and created_at are never changed.
-- ---------------------------------------------------------------------
create or replace function public.update_post(
  p_post_id  bigint,
  p_edit_key text,
  p_kind     text,
  p_title    text,
  p_body     text default null,
  p_link     text default null
) returns public.posts
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated public.posts;
begin
  -- Same answer for "wrong key" and "no such post": reveals nothing.
  if not public._edit_key_matches(p_post_id, p_edit_key) then
    raise exception 'This edit key does not match this post.' using errcode = '42501';
  end if;
  if not public._post_fields_valid(p_kind, p_title, p_body, p_link) then
    raise exception 'Some fields are missing or invalid.' using errcode = '22023';
  end if;

  update public.posts
     set kind       = p_kind,
         title      = btrim(p_title),
         body       = nullif(btrim(coalesce(p_body, '')), ''),
         link       = nullif(btrim(coalesce(p_link, '')), ''),
         updated_at = now()
   where id = p_post_id
  returning * into updated;

  return updated;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. delete_post: permanently remove YOUR post (its key row cascades).
-- ---------------------------------------------------------------------
create or replace function public.delete_post(
  p_post_id  bigint,
  p_edit_key text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._edit_key_matches(p_post_id, p_edit_key) then
    raise exception 'This edit key does not match this post.' using errcode = '42501';
  end if;
  delete from public.posts where id = p_post_id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Permissions
--    Supabase grants EXECUTE on new public functions to anon/authenticated
--    by default, so revoke first, then grant only the three public RPCs.
-- ---------------------------------------------------------------------
revoke all on function public._post_fields_valid(text, text, text, text) from public, anon, authenticated;
revoke all on function public._edit_key_hash(text)                      from public, anon, authenticated;
revoke all on function public._edit_key_matches(bigint, text)           from public, anon, authenticated;

revoke all on function public.create_post(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.update_post(bigint, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.delete_post(bigint, text)                      from public, anon, authenticated;

grant execute on function public.create_post(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.update_post(bigint, text, text, text, text, text) to anon, authenticated;
grant execute on function public.delete_post(bigint, text)                      to anon, authenticated;

commit;

-- Make the new functions visible to the API right away.
notify pgrst, 'reload schema';

-- =====================================================================
-- ROLLBACK (manual, only if ever needed — NOT run by this file).
-- Removes editing; posts themselves are untouched.
--
--   drop function if exists public.delete_post(bigint, text);
--   drop function if exists public.update_post(bigint, text, text, text, text, text);
--   drop function if exists public.create_post(text, text, text, text, text, text);
--   drop function if exists public._edit_key_matches(bigint, text);
--   drop function if exists public._edit_key_hash(text);
--   drop function if exists public._post_fields_valid(text, text, text, text);
--   drop table    if exists public.post_edit_keys;
--   -- (optional) alter table public.posts drop column if exists updated_at;
-- =====================================================================
