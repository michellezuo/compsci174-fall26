// The posts we know about, shared by every part of the page.
// Filled ONLY from Supabase (initial load, your own new posts, realtime).
// Finder and other apps read from here, so searching and filtering never
// need another database request.

export const posts = new Map();                         // id -> post row
export const status = { state: "loading", message: "" }; // loading | ready | error

const listeners = new Set();

/** fn({ type: "reset" | "upsert" | "update" | "remove" | "status", id, added }) */
export function onPostsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(change) {
  for (const fn of listeners) fn(change);
}

export function replaceAll(rows) {
  posts.clear();
  for (const row of rows) posts.set(row.id, row);
  status.state = "ready";
  status.message = "";
  emit({ type: "reset" });
}

// `fresh` = it just arrived (your post, or someone's via realtime).
export function upsert(row, { fresh = false } = {}) {
  const added = !posts.has(row.id);
  posts.set(row.id, row);
  emit({ type: "upsert", id: row.id, added: added && fresh });
}

export function setLikes(id, likes) {
  const post = posts.get(id);
  if (!post) return;
  posts.set(id, { ...post, likes });
  emit({ type: "update", id });
}

export function remove(id) {
  if (posts.delete(id)) emit({ type: "remove", id });
}

export function setStatus(state, message = "") {
  status.state = state;
  status.message = message;
  emit({ type: "status" });
}
