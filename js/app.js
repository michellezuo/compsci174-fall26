// Entry point: starts the desktop and Finder, then loads posts from the
// database and keeps them up to date. Finder draws whatever is in store.js.
import { isConfigured, fetchPosts, insertPost, likePostRpc, subscribeToPosts } from "./db.js";
import { initDesktop, registerAction, notify } from "./desktop.js";
import { initFinder } from "./finder.js";
import * as store from "./store.js";

initDesktop();
initFinder({ onLike: likePost });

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

async function likePost(id, btn) {
  btn.disabled = true;
  const { data, error } = await likePostRpc(id);
  btn.disabled = false;
  if (error) { alert("Couldn't like: " + error.message); return; }
  store.setLikes(id, data);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();   // stop the browser from reloading the page
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  statusEl.className = "";
  statusEl.textContent = "Posting…";

  const newPost = {
    author: document.getElementById("author").value.trim(),
    kind:   document.getElementById("kind").value,
    title:  document.getElementById("title").value.trim(),
    body:   document.getElementById("body").value.trim() || null,
    link:   document.getElementById("link").value.trim() || null,
  };

  const { data, error } = await insertPost(newPost);
  button.disabled = false;

  if (error) {
    statusEl.className = "error";
    statusEl.textContent = "Didn't work: " + error.message;
    return;
  }
  statusEl.textContent = "Posted! 🎉";
  store.upsert(data, { fresh: true });
  // Keep the name, clear the rest.
  ["title", "body", "link"].forEach((f) => (document.getElementById(f).value = ""));
});

// ---------- Live updates ----------
// When ANYONE in class posts or likes, the database tells every open page.
subscribeToPosts((change) => {
  if (change.eventType === "DELETE") store.remove(change.old.id);
  else store.upsert(change.new, { fresh: change.eventType === "INSERT" });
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
