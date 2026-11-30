// =====================================================================
// EDIT KEYS — how you prove a post is yours, without an account.
//
// When you publish, this browser makes a random secret "edit key".
// The database stores only a scrambled (hashed) copy, so even the
// database can't reveal it. Your browser keeps the real key here.
// To edit or delete, the key is sent and the DATABASE checks it.
// Having a key saved here is never treated as proof by itself.
//
// Keys live in this browser only. Clearing site data loses them; use
// "Copy edit key" in a post window to keep a backup.
// =====================================================================
import { updatePostRpc, isMissingFunction } from "./db.js";

const STORAGE_KEY = "showcase-edit-keys";
let memory = {};   // fallback when localStorage is blocked

function readAll() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}; } catch { return { ...memory }; }
}
function writeAll(all) {
  memory = all;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(all)); } catch { /* memory only */ }
}

/** 256 random bits, base64url (43 characters). */
export function generateEditKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function looksLikeEditKey(key) {
  return typeof key === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(key.trim());
}

export function getEditKey(postId) { return readAll()[postId] ?? null; }
export function saveEditKey(postId, key) { writeAll({ ...readAll(), [postId]: key }); }
export function forgetEditKey(postId) {
  const all = readAll();
  delete all[postId];
  writeAll(all);
}

// Is editing set up in the database? Checked once, only when needed, by
// asking update_post to edit post -1 with an empty key. That can never
// change anything: the database answers "key doesn't match" (42501) if the
// function exists, or "function not found" before the migration. Any other
// answer (e.g. offline) counts as "not available" and is retried next time.
let availability = null;
export function editingAvailable() {
  availability ??= updatePostRpc(-1, "", { kind: "other", title: "x", body: null, link: null })
    .then(({ error }) => {
      if (error?.code === "42501") return true;
      if (!isMissingFunction(error)) availability = null;   // unclear: ask again later
      return false;
    })
    .catch(() => { availability = null; return false; });
  return availability;
}
export function markEditingAvailable(yes) { availability = Promise.resolve(yes); }
