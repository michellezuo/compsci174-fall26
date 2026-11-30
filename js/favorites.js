// =====================================================================
// FAVORITES — private bookmarks, saved in THIS browser only.
//
// Bookmarks are not likes: likes are shared and stored in the database;
// bookmarks are a personal list nobody else sees, kept in localStorage.
// Each bookmark keeps a tiny snapshot (title, author, category) so the
// Favorites app can still name a post that is no longer on the wall.
// =====================================================================
import { posts, onPostsChange } from "./store.js";

const KEY = "showcase-favorites";
const listeners = new Set();
let list = load();           // [{ id, title, author, kind, savedAt }]

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!Array.isArray(raw)) return [];
    // Older versions stored just ids: upgrade them.
    return raw.map((v) => (typeof v === "object" && v !== null
      ? v
      : { id: v, title: null, author: null, kind: null, savedAt: null }));
  } catch {
    return [];
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage blocked: keep in memory */ }
  for (const fn of listeners) fn();
}

const same = (a, b) => String(a) === String(b);

export function isFavorite(id) { return list.some((f) => same(f.id, id)); }
export function favoriteIds() { return new Set(list.map((f) => f.id)); }
/** Newest bookmark first. */
export function favorites() { return [...list].sort((a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? "")); }

export function addFavorite(id) {
  if (isFavorite(id)) return;
  const p = posts.get(id);
  list.push({ id, title: p?.title ?? null, author: p?.author ?? null, kind: p?.kind ?? null, savedAt: new Date().toISOString() });
  save();
}
export function removeFavorite(id) {
  const before = list.length;
  list = list.filter((f) => !same(f.id, id));
  if (list.length !== before) save();
}
export function toggleFavorite(id) {
  if (isFavorite(id)) removeFavorite(id); else addFavorite(id);
  return isFavorite(id);
}

/** fn() runs whenever bookmarks change (in this tab or another tab). */
export function onFavoritesChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Keep the snapshot fresh when a bookmarked post is edited.
// (A post that disappears stays bookmarked: the Favorites app shows it as
// unavailable and lets you remove it, so nothing vanishes silently.)
onPostsChange((change) => {
  if (change.type !== "upsert" && change.type !== "update") return;
  const fav = list.find((f) => same(f.id, change.id));
  const p = posts.get(change.id);
  if (!fav || !p) return;
  if (fav.title !== p.title || fav.author !== p.author || fav.kind !== p.kind) {
    Object.assign(fav, { title: p.title, author: p.author, kind: p.kind });
    save();
  }
});

// Bookmarks changed in another tab of this site.
addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  list = load();
  for (const fn of listeners) fn();
});
