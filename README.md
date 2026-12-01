# Class Showcase Wall

A web app where everyone in class posts the work they made this semester (stories, songs, images and data websites) and reacts to each other's posts. This version presents the wall as a **little macOS-inspired computer**: a menu bar, desktop icons, floating windows and a Dock.

**How it works:** every student has their *own copy* of the website and can redesign it however they like. All the copies read from and write to *one shared database*, so a post made on anyone's site shows up on everyone's, live.

```
 your site  ─┐
 their site ─┼──►  shared class database (Supabase)
 my site  ───┘
```

**This wall is public.** Use first names only, and don't post anything you wouldn't put on a classroom wall.

---

## Features

| App / feature | What it does |
|---|---|
| **Desktop** | Menu bar (File, Edit, View, Help, clock), desktop icons (double-click, or tap on phones), a Dock with running/active indicators, and floating windows you can drag, resize, minimize, maximize and close. Several windows can be open at once; ⌘K / Ctrl K searches from anywhere. |
| **Finder** | Browse every post as file icons (grid) or a sortable table (list). Live search across titles, text, names and categories; combinable filters (category, date, popularity, content type) shown as removable chips; 10 sort orders. All in the browser, with no extra database requests. |
| **Post windows** | Each post opens in its own window: full text, image preview (for direct image links), safe external link, Like button, and a private Favorite star. |
| **New Post** | The public submission app (no account needed): category cards, a name counter, checks as you type (including `https://` links), an image preview for picture links, a Preview tab, an auto-saved draft and a remembered first name. Publish can't be sent twice. |
| **Editing & deleting** | Contributors can edit or delete **their own** posts, proven by a secret per-post edit key (needs a one-time database migration, see below). |
| **Contributors** | Everyone who has posted, grouped by the name typed on each post, with a profile window per name. |
| **Favorites** | Your private bookmarks, saved in this browser only (separate from Likes, which are public). |
| **Photos** | Gallery of image posts that link directly to a picture, with a click-to-enlarge viewer. |
| **Terminal** | A *pretend* command line (`help`, `ls`, `posts`, `recent`, `popular`, `search`, `open`, `clear`…) that reads the wall. It cannot run anything on your computer. |
| **Settings** | Light/dark appearance, 5 wallpapers, reduced animations, Finder view, desktop icons, widgets, notifications. Saved in your browser only. |
| **Widgets & notifications** | Clock, Recently Added, Class Activity and Random Post widgets; a small notification when someone else posts. |
| **Responsive** | Floating windows on laptops and desktops; on tablets Finder starts large beside the icons; on phones, full-screen windows, an app-launcher home screen and a touch-friendly Dock. |
| **Accessible** | Keyboard-operable menus (arrow keys), Dock, icons and windows; focus moves into windows you open and back when you close them; labelled controls; main and secondary text colors meet 4.5:1 contrast; respects "reduce motion". |

---

## Part 1: Get your own live copy (about 10 minutes)

1. **Sign in to GitHub.** Make an account at github.com first if you don't have one.
2. **Fork this repository.** Click **Fork** (top right) → **Create fork**. You now have your own copy.
3. **Turn on your website.** In *your* fork, go to **Settings → Pages**.
   If you don't see settings, look at the row with Code, Issues, Pull requests ... and then More with an arrow. Choose More and Settings.
   Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, then click **Save**.
4. **Wait about a minute**, then _refresh that Settings_ page. Your site's address appears at the top:
   `https://YOUR-USERNAME.github.io/REPO-NAME/`
   Open it, and bookmark it. Enter the URL on this form [https://forms.cloud.microsoft/r/5sHyM84wrA](https://forms.cloud.microsoft/r/5sHyM84wrA).
5. **Post something!** Open **New Post** from the Dock and add one piece of your work to the wall.

> **After every change you publish:** GitHub Pages lets browsers reuse files for up to 10 minutes. If the site looks half-updated (for example, an empty Finder), press **Ctrl+Shift+R** (Windows) or **⌘+Shift+R** (Mac) once.

---

## Run it on your own computer

There's no build step and nothing to install. The page uses JavaScript modules, which browsers only load from a web server (not by double-clicking `index.html`). From the project folder:

```
python -m http.server 8000
```

Then open <http://localhost:8000>. A local copy talks to the **real shared database**: posts and likes you make while testing are real and visible to the class.

---

## Part 2: Make it yours

### Where things live

| File | What it holds |
|---|---|
| `index.html` | Page structure: menu bar, the Finder / New Post / Help windows, Dock |
| `css/desktop.css` | Color tokens, wallpaper, menu bar, desktop icons, windows, Dock |
| `css/apps.css` | New Post form, post windows, Help |
| `css/finder.css` | Finder: sidebar, toolbar, filters, grid and list |
| `css/collections.css` | Contributors, Favorites, Photos |
| `css/system.css` | Settings, Terminal, widgets, wallpaper choices, notifications |
| `css/theme.css` | Dark appearance (new values for the color tokens; loaded last) |
| `js/app.js` | Starts everything; loading posts, publishing, liking, live updates |
| `js/db.js` | **DATABASE**: everything that talks to Supabase |
| `js/store.js` | The loaded posts, shared by every app (filled only from the database) |
| `js/desktop.js` | App registry, desktop icons, Dock, menu bar, notifications |
| `js/windows.js` | The window manager (open, focus, drag, minimize, maximize, close) |
| `js/finder.js` | Finder |
| `js/postwindow.js` | One window per post, plus Edit/Delete for owners |
| `js/ownership.js` | Edit keys: how your browser proves a post is yours |
| `js/contributors.js`, `js/favorites.js`, `js/favoritesapp.js`, `js/photos.js` | Contributors, bookmarks, Favorites app, Photos |
| `js/newpost.js` | The New Post app: checks, preview, draft, publishing |
| `js/terminal.js`, `js/settings.js`, `js/prefs.js`, `js/widgets.js` | Terminal, Settings app, saved preferences, widgets |
| `js/ui.js` | Shared helpers, and the **one** list of category values |
| `js/render.js` | Safety checks: only `https://` links; which links are images |
| `js/icons.js` | Original SVG icons |
| `assets/` | Wallpapers (original SVG illustrations) |
| `supabase/migrations/` | **DATABASE** changes an admin applies by hand |
| `docs/POST_EDITING.md` | How editing works and how to switch it on |

CSS class names use a short prefix per app: `f-` Finder, `pv-` post window, `ct-` Contributors, `fv-` Favorites, `ph-` Photos, `st-` Settings, `term-` Terminal, `w-` widgets.

### How to edit
1. In your fork on github.com, click the file you want to change (for example **`index.html`**).
2. Click the **✏️ pencil** icon (top right of the file) to edit.
3. A first change: edit the title on line 6 (and the window title marked `TRY`) to include your name(s) or an adjective describing the wall.
4. Click the green **Commit changes…** button. Type a short message describing your change (for example, *"change title"*), then click **Commit changes**.
5. About a minute later, refresh your live site (Ctrl+Shift+R) to see the change.

Every commit is a **save point**. If you break something, you can always go back.

### Working with an AI/LLM assistant
1. Copy the **entire** file you want to change into the LLM chat (see *Where things live*; for looks, usually a CSS file).
2. Ask for **one** change at a time, e.g. *"Here is css/desktop.css. Change the accent color to green. Give me the complete updated file."*
3. Back in GitHub, edit that file (pencil icon), select all (**Ctrl+A** / **⌘A**), paste the new version, and commit with a clear message.
4. Test it. If it's broken, tell the AI exactly what you see (an error message or a blank page). Or undo your change.

**Rules for the LLM/AI's code.** A good sentence to add to every request: *"Don't change anything marked DATABASE."*

- Anything a person typed must be displayed with `textContent`, **never** `innerHTML`.
- Don't change anything the **database depends on** (look for comments marked `DATABASE`):
  - everything in `js/db.js`, especially the two `SUPABASE_` lines
  - the category **values** `story`, `song`, `image`, `data`, `other` (in `index.html`'s New Post *Category* choices and in `js/ui.js`). You *can* change the words people see, like `Song / Video`.
  - the names `posts`, `author`, `kind`, `title`, `body`, `link`, `likes`, `created_at`, `like_post`, `create_post`, `update_post`, `delete_post`, and anything in `supabase/`

### Ideas to try
- 🎨 Your own wallpaper (add an SVG to `assets/wallpapers/`, then list it in `js/prefs.js` and `css/system.css`)
- 🖥️ A new Terminal command (add an entry to `COMMANDS` in `js/terminal.js`)
- 🧩 A new desktop widget (`js/widgets.js`)
- 🌈 A third color theme (copy the token block in `css/theme.css`)

---

## Supabase: configuration and database

### Configuration
The project URL and the **publishable** key are the two `SUPABASE_` lines in `js/db.js`. The publishable key is meant to be public: what visitors may do is decided by the database's permissions (Row Level Security and grants), not by hiding the key. **Never** put a secret / service-role key in this repository.

### The `posts` table (already set up by the instructor)

| Column | Notes |
|---|---|
| `id` | number, created by the database |
| `created_at` | set by the database; never changed |
| `author` | first name (≤ 30 characters) |
| `kind` | one of `story`, `song`, `image`, `data`, `other` |
| `title` | required; no length limit on this site |
| `body` | optional text; no length limit on this site |
| `link` | optional; shown only if it starts with `https://` |
| `likes` | changed only by the `like_post` function |
| `updated_at` | *added by the editing migration*: when a post was last edited |

Visitors can **read** and **insert** posts, and call `like_post`. They **cannot update or delete** rows directly. Supabase **Realtime** sends inserts, updates and deletes to every open page.

### How public submissions work
No account is needed. New Post sends the post to the database:
1. If the editing migration is installed, through `create_post`, which also stores a hash of a fresh edit key (so you can edit later).
2. Otherwise, as a normal public insert (exactly as the original site did).

Before sending, the site checks for a name, a title, and an `https://` link (if any). Publish can't be triggered twice at once. The new post appears in Finder immediately and reaches everyone else through Realtime. On failure, nothing is pretended: the error is shown and your text stays in the form.

The site loads all posts on startup (in pages of 1,000; one request for a class-sized wall). Search, filters, sorting, Contributors, Photos and the Terminal all work on that loaded copy, so they cause no extra database requests.

### Database migration for editing & deleting (manual, admin only)
File: [`supabase/migrations/20261130120000_post_edit_keys.sql`](supabase/migrations/20261130120000_post_edit_keys.sql). It is **not** applied automatically. It only adds things: an `updated_at` column, a locked `post_edit_keys` table, and the `create_post` / `update_post` / `delete_post` functions. It never modifies or deletes existing posts, and it is safe to run twice.

To apply it: Supabase dashboard → **SQL Editor** → paste the whole file → **Run**, then run the five check queries in [`docs/POST_EDITING.md`](docs/POST_EDITING.md). Until it's applied, the site works as before and simply shows no Edit/Delete buttons.

### How editing authorization works
- When you publish, your browser creates a random 256-bit **edit key** and keeps it (`localStorage`, this site only).
- The database stores only a **SHA-256 hash** of it, in a table visitors can't read.
- To edit or delete, the key is sent to `update_post` / `delete_post`, which compare hashes **inside the database**. A post id or any browser-side flag is never trusted.
- Edits can change title, category, text and link; never the author, likes or original date.
- **Copy edit key** in a post window lets you edit from another device ("Edit with a key…").
- Posts made before the migration, or from copies of the site without this code, have no key and stay read-only.

Full details and the reasoning: [`docs/POST_EDITING.md`](docs/POST_EDITING.md).

---

## Deployment

The site is static files; GitHub Pages serves them straight from `main` (see Part 1). To deploy a change, commit to `main` and wait about a minute. Any other static host works too: upload the folder as-is. No build or server code is required.

---

## Things to notice (we'll discuss these)

1. **The key in `js/db.js` is public.** Anyone can read it. Why is that OK? What actually stops someone from deleting your post?
2. **Try to delete or edit a post directly** (ask the AI how to do it with Supabase). What happens, and why? How do the edit keys get around that safely?
3. **`textContent` vs `innerHTML`**: what could go wrong if posts were displayed with `innerHTML`?
4. **Your commit history.** Look at it under *Commits*. Could someone else understand what you did, just from your messages?
5. **What did the AI get wrong?** How did you notice?

---

## Known limitations
- **Names aren't identities.** Posts record a typed first name only, so two people named "Maya" look the same; Contributors groups by name and says so. Group names match in any order ("Diego and Austin" = "Austin & Diego").
- **Personal data stays in one browser.** Edit keys, Favorites and Settings live in this browser's storage. Clearing site data loses them, so copy edit keys you want to keep.
- **Photos only shows direct image links** (`.png`, `.jpg`, `.gif`, `.webp`, `.svg` over `https://`). Links to pages such as Google Docs can't be embedded.
- **Deleted while you were away:** a bookmarked post that has been deleted shows as unavailable in Favorites; it can't be recovered.
- **Stale files after an update:** see the Ctrl+Shift+R tip in Part 1.
