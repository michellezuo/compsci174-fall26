// Entry point: starts the desktop and Finder, then loads posts from the
// database and keeps them up to date. Finder draws whatever is in store.js.
import { isConfigured, fetchPosts, likePostRpc, subscribeToPosts } from "./db.js";
import { initDesktop, registerAction, notify } from "./desktop.js";
import { initFinder } from "./finder.js";
import { initPostWindows } from "./postwindow.js";
import { initContributors } from "./contributors.js";
import { initFavoritesApp } from "./favoritesapp.js";
import { initPhotos } from "./photos.js";
import * as store from "./store.js";
import { friendlyError } from "./ui.js";
import { initNewPost } from "./newpost.js";
import { initWidgets, widgetsWillShow } from "./widgets.js";
import { initSettings } from "./settings.js";
import { initTerminal } from "./terminal.js";

// New Post also opens at startup on wide screens, unless widgets use that space.
initDesktop({ startWithNewPost: innerWidth >= 1100 && !widgetsWillShow() });
initFinder({
  onLike: async (id, btn) => {
    const { ok, error } = await likePost(id, btn);
    if (!ok && error) notify(`Couldn't like that post: ${error.message ?? "please try again."}`);
  },
});
initPostWindows({ onLike: likePost });   // post windows show errors inline
initContributors();
initFavoritesApp();
initPhotos();
initSettings();
initTerminal();
initWidgets();
initNewPost();

if (!isConfigured) {
  store.setStatus("error", "Not connected yet: paste the project URL and key into js/db.js.");
  throw new Error("Supabase not configured");
}

async function loadPosts() {
  const { data, error } = await fetchPosts();
  if (error) {
    store.setStatus("error", friendlyError(error, "load posts"));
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

loadPosts();
