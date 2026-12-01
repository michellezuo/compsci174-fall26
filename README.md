# Class Showcase Wall

You'll create a web app where everyone in class posts the work they made this semester (stories, songs, images and data websites) and reacts to each other's posts. The data is central, each web page is different, you'll create that page with the help of an LLM.

**How it works:** every student has their *own copy* of the website and can redesign it however they like. All the copies read from and write to *one shared database*, so a post made on anyone's site shows up on everyone's.

```
 your site  ─┐
 their site ─┼──►  shared class database (Supabase)
 my site  ───┘   
```

---

## Part 1: Get your own live copy (about 10 minutes)

1. **Sign in to GitHub.** Make an account at github.com first if you don't have one.
2. **Fork this repository.** Click **Fork** (top right) → **Create fork**. You now have your own copy.
3. **Turn on your website.** In *your* fork, go to **Settings → Pages**.
   If you don't see settings, look at row with Code, Issues, Pull requests ... and then More with an arrow. Choose More and settings.
   Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: `main`**, folder **`/ (root)`**, then click **Save**.
5. **Wait about a minute**, then _refresh that Settings_ page. Your site's address appears at the top:
   `https://YOUR-USERNAME.github.io/REPO-NAME/`
   Open it, and bookmark it. Enter the URL on this form [https://forms.cloud.microsoft/r/5sHyM84wrA](https://forms.cloud.microsoft/r/5sHyM84wrA).
6. **Post something!** Add one piece of your work to the wall. Choose image or text that you've created. Song/Videos will be added later.


---

## Part 2: Make it yours

### Where things live
The site looks like a little computer desktop (menu bar, icons, windows, Dock). It is split into a few plain files, with no build step:

| File | What it holds |
|---|---|
| `index.html` | The page structure: menu bar, windows, the New Post form |
| `css/desktop.css` | Colors, wallpaper, menu bar, icons, windows, Dock |
| `css/apps.css` | What's inside windows: the New Post form, post windows, Help |
| `css/finder.css` | The Finder app: sidebar, toolbar, filters, grid and list views |
| `js/desktop.js` | Which app opens what; desktop icons; menus; the Dock |
| `js/windows.js` | The window manager: dragging, focusing, minimizing, maximizing, closing |
| `js/render.js` | Safety checks: only `https://` links, and which links are images |
| `js/postwindow.js` | One window per post: full text, image preview, link, likes |
| `js/app.js` | Loading posts, posting, liking, live updates |
| `js/store.js` | The loaded posts, shared by every app (filled only from the database) |
| `js/finder.js` | Finder: search, filters, sorting, grid/list views (all in the browser, no extra database requests) |
| `js/contributors.js` | Contributors app and profile windows (grouped by the typed name, not verified people) |
| `js/favorites.js` | Your private bookmarks, saved in this browser (separate from Likes) |
| `js/favoritesapp.js` | The Favorites app window |
| `js/photos.js` | Photos gallery: image posts with a direct https image link, plus a viewer |
| `js/ui.js` | Small shared helpers (initials avatars, dates, safe image check) |
| `css/collections.css` | Styles for Contributors, Favorites and Photos |
| `css/system.css` | Settings, Terminal, desktop widgets, wallpaper choices |
| `css/theme.css` | The dark appearance (new values for the color tokens) |
| `js/prefs.js` | Your Settings (wallpaper, theme, motion…), saved in this browser only |
| `js/settings.js` | The Settings app |
| `js/widgets.js` | Desktop widgets and "new post" notifications |
| `js/terminal.js` | A pretend Terminal that reads the wall (it can't run anything on your computer) |
| `assets/wallpapers/` | Extra wallpapers (original SVG illustrations) |
| `js/db.js` | **DATABASE**: everything that talks to Supabase |
| `js/ownership.js` | Edit keys: how your browser proves a post is yours |
| `supabase/migrations/` | **DATABASE** changes an admin applies by hand (see `docs/POST_EDITING.md`) |

### How to edit
1. In your fork on github.com, click **`index.html`**.
2. Click the **✏️ pencil** icon (top right of the file) to edit. Choose Edit file in place.
3. Make a change: edit the title on line 6 (and the window title marked `TRY`) to include either your name(s) or an adjective describing the wall.
5. Click the green **Commit changes…** button. Type a short message describing your change (for example, *"change title"*), then click **Commit changes**.
6. About a minute later, refresh your live site to see the change.

Every commit is a **save point**. If you break something, you can always go back.

### Working with an AI/LLM assistant
1. Copy the **entire** file you want to change into the LLM chat (see *Where things live*; for looks, usually `index.html` plus a CSS file).
2. Ask for **one** change at a time, e.g.
   *"Here is my web app. Add a dropdown that filters posts by kind. Give me the complete updated file."*
3. Back in GitHub, edit the `index.html` (pencil icon), replace everything with the new version, then commit with a clear message. To replace the whole index.html file in GitHub: Copy (**Ctrl+C** / **⌘C**) the now edited file from the LLM, then click in the GitHub editor, select all (**Ctrl+A** / **⌘A**), then paste.
4. Test it. If it's broken, tell the AI exactly what you see (an error message or a blank page). Or undo your change.

**Rules for the LLM/AI's code:**

A good sentence to add to every LLM request: *"Don't change anything marked DATABASE."*
Anything a person typed must be displayed with `textContent`, **never** `innerHTML`.
  
- Don't change anything the **database depends on**. Look for comments marked `DATABASE`:
  - everything in `js/db.js`, especially the two `SUPABASE_` lines
  - the `value="…"` of each option in *What is it?* (`story`, `song`, `image`, `data`, `other`). You *can* change the words people see, like `>Song / lyrics<`.
  - the names `posts`, `author`, `kind`, `title`, `body`, `link`, `likes` and `like_post`
  - the edit functions `create_post`, `update_post`, `delete_post` and anything in `supabase/`
  

### Feature menu (pick some!)
- 🎨 A complete theme makeover: colors, fonts, layout
- 🌙 A dark-mode toggle
- 🔎 Filter posts by kind (story / song / image / data)
- 📊 Sort by newest ↔ most liked
- 🎲 A "Surprise me" button that highlights a random post
- 🔢 A character counter under the text box
- 🏷️ Show how many posts of each kind there are

---

### Editing & deleting your own posts
After an admin applies the database migration, each post you publish gets a secret **edit key** kept in your browser. Open your post from Finder to **Edit** or **Delete** it. The database checks the key, so nobody else can change your post. Details, and how to turn it on: [`docs/POST_EDITING.md`](docs/POST_EDITING.md).

## Things to notice (we'll discuss these)

1. **The key in `js/db.js` is public.** Anyone can read it. Why is that OK? What actually stops someone from deleting your post?
2. **Try to delete or edit a post** (ask the AI how to do it with Supabase). What happens, and why?
3. **`textContent` vs `innerHTML`**: what could go wrong if posts were displayed with `innerHTML`?
4. **Your commit history.** Look at it under *Commits*. Could someone else understand what you did, just from your messages?
5. **What did the AI get wrong?** How did you notice?

**This wall is public at this point.** Use first names only, and don't post anything you wouldn't put on a classroom wall.
