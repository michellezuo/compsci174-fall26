# Editing & deleting posts — how it works and how to turn it on

Contributors can fix or remove **their own** posts without creating an account.
The website code is ready. **Editing only works after a project admin applies
one database migration** (below). Until then the site behaves exactly as before:
anyone can post and like, and no Edit or Delete buttons appear.

---

## What we found in the database (Nov 30, 2026)

Checked with the public key only, using requests that could not change anything
(for example, "update post id −1"):

| Check | Result |
|---|---|
| `UPDATE` on `posts` as a visitor | **denied** (`42501 permission denied for table posts`) |
| `DELETE` on `posts` as a visitor | **denied** (same) |
| `like_post` | works without update permission, so it is a `SECURITY DEFINER` function |
| Edit functions | none existed |
| RLS policies, constraints | not readable with the public key (the migration doesn't depend on them) |

So Edit or Delete buttons that wrote to the table directly could never work. They
need database functions that check ownership first.

## The design: per-post edit keys

1. When you publish, your browser generates a random **edit key** (256 bits).
2. `create_post()` saves the post **and a SHA-256 hash of the key** in one step.
   The key itself is never stored in the database.
3. Your browser keeps the key (in `localStorage`, under this site only).
4. To edit or delete, the browser sends the key. `update_post()` / `delete_post()`
   hash it and compare it **on the server**. A post id, or anything else the browser
   claims, is never trusted.

**Why the hashes live in a separate table.** The obvious place is a new column on
`posts`, but every copy of the site reads posts with `select *`, and Realtime sends
whole rows to every visitor. A column there would publish everyone's hashes. The
`post_edit_keys` table has RLS on, no policies and no grants, so visitors can't read
or write it at all. Only the three functions can.

**Why plain SHA-256 is enough.** The key is 256 random bits, so it can't be guessed.
Slow, salted password hashes (bcrypt and the like) protect *human-chosen* passwords.
They wouldn't add anything here.

**Why not "post normally, then claim it".** Anyone could claim someone else's post
(or an old one). `create_post` creates the post and its key together, so a key can
only ever belong to the post it was made with.

**Alternatives considered.** Supabase Auth (accounts or magic links) would be the
standard way to own things, but it requires sign-in, and posting must stay
account-free. Anonymous sign-ins still need the project's auth settings changed and
tie ownership to one browser session anyway. Edit keys need no settings changes and
can be copied to another device.

## What the migration changes

File: [`supabase/migrations/20261130120000_post_edit_keys.sql`](../supabase/migrations/20261130120000_post_edit_keys.sql)

| Change | Why | Risk to existing data |
|---|---|---|
| `create extension if not exists pgcrypto` | provides `digest()` for SHA-256 | none (usually already installed on Supabase) |
| `posts.updated_at timestamptz` (nullable) | shows "edited" on changed posts | none: added column, existing rows get `NULL` |
| `post_edit_keys` table (`post_id`, `key_hash`) | stores hashes, unreadable through the API | none: new table; deleting a post removes its key row |
| `create_post(...)` | publish + register key atomically | none: the old direct insert still works |
| `update_post(...)` | edit title, category, text, link **if the key matches**; never touches author, likes or `created_at` | only rows whose key matches |
| `delete_post(...)` | delete **if the key matches** | only rows whose key matches |
| 3 private helper functions | validation, hashing, key check | not callable by visitors |
| Grants | visitors may run only the 3 public functions | none |

- **Nothing is deleted or rewritten.** Every statement is `if not exists` / `create or replace`, so the file can safely be run again.
- **Existing posts and other forks are unaffected.** Existing posts have no key, so they stay read-only. Other students' copies of the site keep posting through the old direct insert; those posts just aren't editable.
- **`like_post` is unchanged.**
- **The functions re-check the website's rules** (category is one of the five values, a title is required (no maximum length), no limit on the description, link empty or `https://…` ≤ 500, name 1–30). `SECURITY DEFINER` skips RLS policies, so the functions never allow more than the website does.

## How to apply it (project admin, manually)

> The class database is shared. Applying this affects every fork, so do it on
> purpose, ideally with the instructor. Nothing in this repo runs it
> automatically.

1. Open the Supabase dashboard for the class project → **SQL Editor** → **New query**.
2. Paste the whole migration file and click **Run**. It runs in a transaction, so either all of it applies or none of it does.
3. Check it worked. Each query should return the value in its comment:

   ```sql
   select count(*) from pg_proc where proname in ('create_post','update_post','delete_post');      -- 3
   select has_function_privilege('anon','public.update_post(bigint,text,text,text,text,text)','execute'); -- true
   select has_table_privilege('anon','public.post_edit_keys','select');                              -- false
   select has_function_privilege('anon','public._edit_key_matches(bigint,text)','execute');         -- false
   select pubupdate, pubdelete from pg_publication where pubname = 'supabase_realtime';             -- true, true
   ```

   If the last query shows `false`, Realtime isn't broadcasting edits or deletions.
   Enable "Update" and "Delete" for the `posts` table under **Database → Publications**.
4. Reload the website. Publish a test post, open it from Finder, and you should see **Edit**, **Delete** and **Copy edit key**.

Rollback statements (drop the functions, the key table and, optionally,
`updated_at`) are at the bottom of the migration file, commented out. Rolling back
removes editing but never removes posts.

## Using it

- **Edit:** open your post from Finder → **Edit** → change the title, category, text or link → **Save Changes**. Finder, open windows and everyone else's screens (via Realtime) update. The original date and likes are kept, and an "edited" label appears.
- **Delete:** **Delete** → a confirmation sheet explains it's permanent → **Delete Post**. The post disappears from Finder, Favorites and every visitor's wall.
- **Another device:** use **Copy edit key** and keep the key somewhere private. On the other device, open the post → **Edit with a key…** → paste it. The database checks it when you save or delete; a wrong key is refused and forgotten.

### Limits to know

- Keys live in one browser. Clearing site data, or using another browser, loses them unless you copied the key. Nobody (not even the instructor through the website) can recover a lost key.
- Anyone who has a post's key can edit or delete that post. Treat it like a password.
- Posts made before the migration, or from forks without this code, have no key and stay read-only.
- After the migration, "Edit with a key…" shows on every post. The database can't reveal which posts have keys without exposing them, and a wrong key is simply refused.

## How it was tested

- **Database (40 checks):** the migration was run twice on a real Postgres engine (PGlite), on a mock of this schema with the same permissions as found above. The checks, all passing:
  - existing posts unchanged
  - the old insert still works
  - only hashes stored
  - visitors can't read keys or call the helpers
  - right key edits and deletes; wrong, missing, empty or another post's key is refused
  - invalid fields refused
  - `created_at`, author and likes kept
  - key rows deleted with their post
  - `like_post` works

  The suite was also run against deliberately broken copies of the migration, and it caught each one.
- **Website, end to end:** the real page ran against that database, with posts still read from the class database. Checked:
  - publishing, owner tools, editing and validation
  - wrong and malformed keys, delete confirmation
  - Favorites cleanup
  - Realtime edits and deletes from other visitors
  - existing posts, likes
  - pending states and double-click protection
  - error messages
  - before-migration behavior against the real class database (posting still works, no edit controls)
