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
import { safeLink } from "./render.js";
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

const form = document.getElementById("post-form");
const statusEl = document.getElementById("status");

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
// Plain-language error text for database / network problems.
function friendlyError(error, action) {
  const msg = String(error?.message ?? "");
  if (!error) return `Couldn't ${action}: no response from the class database.`;
  if (/fetch|network|load failed/i.test(msg)) return `Couldn't reach the class database to ${action}. Check your internet connection and try again.`;
  return `Couldn't ${action}: ${msg.replace(/[.!?]?$/, ".")}`;
}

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

  // Checks the browser's own form validation misses ("   " counts as filled
  // in; type="url" accepts http: and even javascript: links).
  const problem = !newPost.author ? ["author", "Please enter your first name."]
    : !newPost.title ? ["title", "Please give your post a title."]
    : newPost.link && !safeLink(newPost.link) ? ["link", "Links must be secure web addresses that start with https://"]
    : null;
  if (problem) {
    statusEl.className = "error";
    statusEl.textContent = problem[1];
    document.getElementById(problem[0]).focus();
    return;
  }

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
    statusEl.textContent = friendlyError(error, "publish your post") + " Your post is still in the form.";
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
