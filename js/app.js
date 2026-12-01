// Entry point: starts the desktop and Finder, then loads posts from the
// database and keeps them up to date. Finder draws whatever is in store.js.
import { isConfigured, fetchPosts, insertPost, likePostRpc, subscribeToPosts, createPostWithKey, isMissingFunction } from "./db.js";
import { generateEditKey, saveEditKey, markEditingAvailable } from "./ownership.js";
import { initDesktop, registerAction, notify } from "./desktop.js";
import { initFinder } from "./finder.js";
import { initPostWindows } from "./postwindow.js";
import { initContributors } from "./contributors.js";
import { initFavoritesApp } from "./favoritesapp.js";
import { initPhotos } from "./photos.js";
import * as store from "./store.js";
import { initWidgets, widgetsWillShow } from "./widgets.js";
import { initSettings } from "./settings.js";
import { initTerminal } from "./terminal.js";

initDesktop({ startWithNewPost: !widgetsWillShow() });
initFinder({
  onLike: async (id, btn) => {
    const { ok, error } = await likePost(id, btn);
    if (!ok && error) alert("Couldn't like: " + error.message);
  },
});
initPostWindows({ onLike: likePost });   // post windows show errors inline
initContributors();
initFavoritesApp();
initPhotos();
initSettings();
initTerminal();
initWidgets();

const form = document.getElementById("post-form");
const statusEl = document.getElementById("status");

if (!isConfigured) {
  store.setStatus("error", "Not connected yet: paste the project URL and key into js/db.js.");
  throw new Error("Supabase not configured");
}

async function loadPosts() {
  const { data, error } = await fetchPosts();
  if (error) {
    store.setStatus("error", "Couldn't load posts: " + error.message);
    return;
  }
  store.replaceAll(data);
}

// Likes always go through the database's like_post function (never a direct
// update). The button is disabled while the request runs.
// Resolves to { ok, error }; the caller decides how to show an error.
async function likePost(id, btn) {
  if (btn.disabled) return { ok: false };
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  let data, error;
  try {
    ({ data, error } = await likePostRpc(id));
  } catch (e) {
    error = e;   // network failure etc.
  }
  btn.disabled = false;
  btn.removeAttribute("aria-busy");
  if (error) return { ok: false, error };
  store.setLikes(id, data);
  return { ok: true };
}

let publishing = false;   // one submission at a time (a disabled button alone isn't enough)

form.addEventListener("submit", async (event) => {
  event.preventDefault();   // stop the browser from reloading the page
  if (publishing) return;
  publishing = true;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await publish();
  } finally {
    publishing = false;
    button.disabled = false;
  }
});

async function publish() {
  statusEl.className = "";
  statusEl.textContent = "Posting…";

  const newPost = {
    author: document.getElementById("author").value.trim(),
    kind:   document.getElementById("kind").value,
    title:  document.getElementById("title").value.trim(),
    body:   document.getElementById("body").value.trim() || null,
    link:   document.getElementById("link").value.trim() || null,
  };

  // Publish with an edit key (so you can edit/delete it later). If the
  // database hasn't been upgraded yet, create_post doesn't exist — nothing
  // was saved — so fall back to the original public insert.
  const editKey = generateEditKey();
  let { data, error } = await createPostWithKey(newPost, editKey);
  let editable = !error;
  if (error && isMissingFunction(error)) {
    markEditingAvailable(false);
    ({ data, error } = await insertPost(newPost));
    editable = false;
  }

  if (error || !data) {
    statusEl.className = "error";
    statusEl.textContent = "Didn't work: " + (error?.message ?? "no response from the database");
    return;
  }
  if (editable) {
    markEditingAvailable(true);
    saveEditKey(data.id, editKey);
  }
  statusEl.textContent = editable
    ? "Posted! 🎉 You can edit or delete it from its window (on this device)."
    : "Posted! 🎉";
  store.publishedHere.add(data.id);
  store.upsert(data, { fresh: true });
  // Keep the name, clear the rest.
  ["title", "body", "link"].forEach((f) => (document.getElementById(f).value = ""));
}

// ---------- Live updates ----------
// When ANYONE in class posts or likes, the database tells every open page.
subscribeToPosts((change) => {
  if (change.eventType === "DELETE") store.remove(change.old.id);
  else store.upsert(change.new, { fresh: change.eventType === "INSERT", source: "realtime" });
});

// ---------- Menu bar actions ----------
registerAction("refresh", async () => {
  await loadPosts();
  notify("Posts refreshed");
});
registerAction("clear-form", () => {
  ["title", "body", "link"].forEach((f) => (document.getElementById(f).value = ""));
  statusEl.className = "";
  statusEl.textContent = "";
});

loadPosts();
