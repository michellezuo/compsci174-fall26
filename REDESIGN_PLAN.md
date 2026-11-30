# Redesign Plan: macOS-Inspired Desktop

Stage 1 audit of the Class Showcase Wall, done before redesigning it as a macOS-style interactive desktop. This stage only adds documentation. No application code changes.

---

## 1. Existing architecture

**Repository contents:** just `index.html` and `README.md`. There is no build step, package manifest, separate CSS/JS, Supabase config folder, migrations or tests.

**Hosting:** a static site served by GitHub Pages from `main` / root. Each student forks the repo, and every fork reads from and writes to **one shared Supabase project**.

`index.html` is a single file in three sections:

| Section | Lines | What it does |
|---|---|---|
| CSS | 12–136 | Theme tokens in `:root` (`--bg`, `--card`, `--ink`, `--muted`, `--accent`, `--radius`, `--font`); a two-column grid (form + wall) that collapses at 800px; card styles |
| HTML | 143–183 | `<header>`, a `<form id="post-form">` with fields `author`, `kind`, `title`, `body`, `link`, `#status`, and `<section id="wall">` |
| JS (inline `type="module"`) | 188–378 | Supabase client, rendering, insert, like, realtime |

### Data flow

```
loadPosts()  ── select * order created_at desc limit 200 ──►  posts (Map id→row) ─► drawWall()
form submit  ── insert(newPost).select().single() ─────────►  posts.set ─► drawWall()
like button  ── rpc("like_post", { post_id }) → new count ─►  post.likes = data ─► drawWall()
realtime     ── channel "wall", postgres_changes, event "*", public.posts
                INSERT/UPDATE → posts.set(new) · DELETE → posts.delete(old.id) ─► drawWall()
```

- **Client:** `@supabase/supabase-js@2` loaded as ESM from jsDelivr. Only the major version is pinned.
- **Credentials:** `SUPABASE_URL` and `SUPABASE_KEY` (lines 200–201). The key is a **publishable** (anon) key, so it is safe to be public. Row Level Security in the database is what actually protects the data. There is a guard for unconfigured `PASTE…` values (line 207).
- **State:** an in-memory `Map` called `posts`, keyed by `id`. `drawWall()` rebuilds the whole wall, newest first, on every change.

### Post schema (confirmed with a read-only query on 2026-11-30)

| Column | Type / notes |
|---|---|
| `id` | integer (identity) |
| `created_at` | timestamptz (default set by the database) |
| `author` | text, required. Client `maxlength=30` |
| `kind` | text. **Only `story`, `song`, `image`, `data`, `other`** (enforced by the database, according to the README and code comment) |
| `title` | text, required. Client `maxlength=100` |
| `body` | text or null. Client `maxlength=2000`; empty becomes `null` |
| `link` | text or null. Client `maxlength=500`, `type=url`; empty becomes `null` |
| `likes` | integer, changed only through `like_post` |

At the time of the audit the table held about 13–14 rows. Kinds in use: `data`, `image`, `story`, `song`.

### Validation and rendering rules (must be kept)

- **Input:** HTML `required`/`maxlength`/`type=url`, plus `.trim()` and `|| null` in JS. There is **no other client validation**. Database constraints are the real backstop. Their exact length limits are not in the repo.
- **Output:** every user-supplied string goes through `textContent`. `innerHTML` is used only with fixed literal strings (lines 208, 296, 312).
- **Links:** `safeLink()` accepts only `https:` URLs. Link-outs get `target=_blank rel="noopener noreferrer"`.
- **Images:** shown inline only when `kind === "image"`, the link is safe, and the URL ends in png/jpg/jpeg/gif/webp/svg.

---

## 2. Files to modify

| File | Change |
|---|---|
| `index.html` | Replace the layout with desktop markup: menu bar, desktop area, windows and dock. Keep every `DATABASE` line exactly as it is |
| `css/desktop.css` *(new)* | Window chrome, menu bar, dock, desktop icons, light/dark tokens, mobile fallback |
| `js/db.js` *(new)* | **All** Supabase code moved here **unchanged in behavior**: client, `loadPosts`, insert, `like_post`, realtime. This is the only file with `DATABASE` items |
| `js/render.js` *(new)* | `renderPost`, `safeLink`, `looksLikeImage`, all `textContent`-only |
| `js/desktop.js` *(new)* | Window manager (open/close/minimize, drag, focus/z-index), dock, keyboard shortcuts |
| `README.md` | Update the "How to edit" and LLM sections, because there are now several files. Keep the DATABASE rules list |

These are plain static ES modules, so GitHub Pages needs no build step. Putting the database code in one module makes it harder to break by accident during UI work.

**Trade-off:** the README's "paste the whole `index.html` into an LLM" workflow no longer covers everything. The README must say which file to paste.

---

## 3. Database limitations for future editing

1. **Anonymous users cannot UPDATE or DELETE.** The code comment (lines 327–328) and README "Things to notice" #2 say the database rejects updates. Likes work only because `like_post` is a database function, almost certainly `SECURITY DEFINER`. This was not tested with a write, by design.
2. **There is no ownership data:** no `user_id`, no edit token, and no auth. Nothing tells the database who posted a row, so an "edit my post" feature cannot be authorized with today's schema.
3. **There are no migrations in the repo.** The table, constraints, RLS policies and `like_post` live only in the instructor's Supabase project. Any schema change needs dashboard/admin access, which a student fork probably does not have.
4. **The database is shared by the whole class.** Any change to it affects every fork, so it has to be strictly additive.

**If editing is wanted later**, the least invasive approach that still needs no login is:

- Add a nullable `edit_token_hash` column.
- Add a `SECURITY DEFINER` `create_post(...)` that returns a one-time edit token, plus `edit_post(post_id, token, title, body, link)` that checks the hash and keeps the existing `kind` values.
- Keep the token in the poster's `localStorage`.
- Existing posts have no token, so they stay read-only, which meets the "don't modify existing posts" rule.

Realtime already handles `UPDATE` events (`posts.set(change.new.id, change.new)`), so edits made this way would reach every open page automatically. All of this needs the instructor's sign-off. **Until then, the redesign must not include server-side editing.** It could only offer local drafts.

> **Update (Nov 30, 2026):** implemented with a separate `post_edit_keys` table instead of a column on `posts`, so hashes never appear in `select *` or Realtime. The migration is in `supabase/migrations/` and is applied manually; see `docs/POST_EDITING.md`.

---

## 4. Security and compatibility concerns

- **XSS:** the new UI (window titles, Finder lists, Quick Look previews, tooltips, `alt`, `title` attributes) must keep using `textContent` and attribute setters only. Do not use `innerHTML` or template-literal HTML with post data.
- **Credentials:** keep the two `SUPABASE_` lines exactly as they are. Do not commit any service or secret key. Secret keys bypass RLS.
- **Category values:** the `<option value>`s must stay `story|song|image|data|other`. Labels and icons can change. If the UI shows `kind` anywhere else, map it for display without rewriting the value.
- **Other forks:** rows can come from any classmate's fork. The UI must handle a long title, an empty body, a missing or non-https link and unknown extra columns without breaking the layout.
- **Inline images:** `<img src>` loads any https URL a user entered. This allows hotlinking and tracking pixels. The behavior already exists, so it is acceptable to keep, but the new UI should not widen it (for example, by auto-loading every link as an image).
- **Like spam:** `like_post` has no rate limit. Disabling the button while a request runs (as the current code does) should stay. Rate limiting belongs on the server.
- **Unpinned CDN version:** `supabase-js@2` can resolve to new minor versions. Consider pinning an exact version.
- **Performance:** `drawWall()` rebuilds everything on each realtime event, and windows make that more expensive. Update individual post nodes by `id` instead, and keep open-window state (position, focus, scroll) across redraws.
- **Phones:** a draggable desktop does not work at phone width. Below about 800px, fall back to stacked full-screen windows or the existing single-column layout. Desktop layout must not cause horizontal scrolling.
- **Accessibility:** windows need keyboard focus order, `Esc` to close, ARIA roles (`dialog`/`toolbar`), and visible focus rings. Respect `prefers-reduced-motion` for genie or bounce animations.
- **Branding:** the design should be "macOS-inspired" with original icons and assets. Do not copy Apple icons, wallpapers or trademarks.

---

## 5. Implementation sequence

1. **Refactor without changing visuals:** split `index.html` into `css/`, `js/db.js`, `js/render.js` and `js/desktop.js` with **identical behavior**. Check it against the test checklist below.
2. **Desktop shell:** menu bar (title, clock), wallpaper, dock with app icons, and a light/dark theme. The old layout stays reachable.
3. **Window manager:** reusable window component (traffic-light buttons, drag, focus, minimize to dock), keyboard support and the mobile fallback.
4. **Apps backed by existing features:**
   - "Showcase" Finder-style window: grid or list of posts, filter by `kind`, sort newest/most-liked.
   - "New Post" window: the existing form, same fields, IDs and validation.
   - Post detail / Quick Look window: like button, safe link.
5. **Realtime polish:** update posts one at a time, show a dock badge or notification for new posts, and keep window state when the list refreshes.
6. **README update** and a final pass against the security and compatibility list above.
7. *(Later, only if the instructor approves a schema change)* token-based editing as described in §3.

---

## 6. Running and testing

There are no automated tests and no build step.

**Run locally:** ES modules need a web server, not `file://`.

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000`. This was checked on 2026-11-30: the page loaded live posts from Supabase with no console errors. **Deployed:** push to `main` on a fork with Pages enabled, then wait about a minute.

**Warning: local runs use the live, shared class database.** Posts and likes made while testing are real, visible to the whole class, and cannot be deleted from the client. Test reads and realtime freely, but keep write tests to a minimum and keep them clearly labeled.

**Manual regression checklist (run after every stage):**

- [ ] Posts load newest first (at most 200), with kind badge, title, body, link, author and date
- [ ] Submitting with author and title only works. Body and link are saved as `null`
- [ ] The `kind` dropdown sends one of the five values exactly
- [ ] `<b>x</b>` typed into any field shows up as literal text
- [ ] A `javascript:` or `http:` link is not rendered as a link
- [ ] An image post with a `.png`/`.jpg` https link shows inline
- [ ] Like increases the count. The button is disabled while the request runs
- [ ] A post or like made in a second tab appears in the first tab without reloading
- [ ] No console errors. The layout works at 375px width
