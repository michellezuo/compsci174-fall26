// =====================================================================
// FAVORITES APP — your private bookmarks (see favorites.js).
// Bookmarks live in this browser only and are separate from Likes.
// =====================================================================
import { posts, status, onPostsChange } from "./store.js";
import { registerApp, launchApp } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { favorites, removeFavorite, onFavoritesChange } from "./favorites.js";
import { fileIcon, GLYPHS, ICONS, KIND_COLORS } from "./icons.js";
import { el, button, kindLabel, fmtDate, plural, timeOf, emptyState } from "./ui.js";

let view = null;   // { root, body, count }

function build() {
  const root = el("div", "fv");
  const toolbar = el("div", "app-toolbar");
  const intro = el("p", "fv-intro");
  intro.append(el("strong", null, "Private bookmarks"), " · saved in this browser only. Unlike Likes, nobody else sees these.");
  const count = el("span", "app-count");
  toolbar.append(intro, count);
  const body = el("div", "app-body fv-body");
  root.append(toolbar, body);

  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-action]");
    if (!b) return;
    const raw = b.dataset.id;
    const id = /^\d+$/.test(raw) ? Number(raw) : raw;   // ids are numbers in this database
    if (b.dataset.action === "open") openPostWindow(id);
    if (b.dataset.action === "remove") removeFavorite(id);
  });

  view = { root, body, count };
  render();
  return root;
}

function row(fav) {
  const post = posts.get(fav.id) ?? posts.get(Number(fav.id));
  const available = !!post;
  const p = post ?? fav;   // fall back to the saved snapshot
  const item = el("div", "fv-row" + (available ? "" : " unavailable"));
  item.setAttribute("role", "listitem");

  const icon = el("span", "fv-icon");
  icon.innerHTML = fileIcon(p.kind);
  const text = el("div", "fv-text");
  const title = el("p", "fv-title", p.title ?? `Post #${fav.id}`);
  const meta = el("p", "fv-meta");
  if (available) {
    const kind = el("span", "fv-kind", kindLabel(post.kind));
    kind.style.setProperty("--kind", KIND_COLORS[post.kind] ?? KIND_COLORS.other);
    meta.append(`${String(post.author ?? "").trim() || "Anonymous"} · ${fmtDate(timeOf(post))} · `, kind);
  } else {
    meta.append(el("span", "fv-gone", "No longer on the wall — it may have been deleted."));
  }
  if (fav.savedAt) meta.append(el("span", "fv-saved", ` · saved ${fmtDate(new Date(fav.savedAt).getTime())}`));
  text.append(title, meta);

  const actions = el("div", "fv-actions");
  if (available) {
    const open = button("app-btn primary", "Open");
    open.dataset.action = "open";
    open.dataset.id = fav.id;
    open.setAttribute("aria-label", `Open “${post.title}”`);
    actions.append(open);
  }
  const remove = button("app-btn", "Remove");
  remove.dataset.action = "remove";
  remove.dataset.id = fav.id;
  remove.setAttribute("aria-label", `Remove “${p.title ?? "this post"}” from Favorites`);
  actions.append(remove);

  item.append(icon, text, actions);
  return item;
}

function render() {
  if (!view) return;
  const { body, count } = view;
  const favs = favorites();
  count.textContent = plural(favs.length, "favorite");

  if (!favs.length) {
    body.replaceChildren(emptyState({
      iconHTML: GLYPHS.star,
      heading: "No favorites yet",
      text: "Click ☆ Favorite on any post — in Finder or in a post window — to save it here. Only you can see your favorites.",
      actionLabel: "Browse posts in Finder",
      onAction: () => launchApp("finder"),
    }));
    return;
  }
  if (status.state !== "ready") {
    // Don't call anything "deleted" before the posts have loaded.
    body.replaceChildren(emptyState({ iconHTML: ICONS.favorites, heading: status.state === "error" ? "Couldn't load posts" : "Loading your favorites…", text: status.message || "" }));
    return;
  }
  const list = el("div", "fv-list");
  list.setAttribute("role", "list");
  for (const fav of favs) list.append(row(fav));
  const missing = favs.filter((f) => !posts.has(f.id) && !posts.has(Number(f.id))).length;
  if (missing) {
    const note = el("p", "app-note", `${plural(missing, "bookmarked post")} ${missing === 1 ? "isn't" : "aren't"} available any more. You can remove ${missing === 1 ? "it" : "them"} below.`);
    body.replaceChildren(note, list);
  } else {
    body.replaceChildren(list);
  }
}

export function initFavoritesApp() {
  registerApp("favorites", {
    build,
    className: "app-scroll app-flush",
    rect: { width: 560, height: 520 },
  });
  const refresh = () => { if (view?.root.isConnected) render(); };
  onFavoritesChange(refresh);
  onPostsChange(refresh);
}
