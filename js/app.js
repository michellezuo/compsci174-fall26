// Entry point: starts the desktop, then the Showcase Wall (posts + form).
import { isConfigured, fetchPosts, insertPost, likePostRpc, subscribeToPosts } from "./db.js";
import { renderPost } from "./render.js";
import { initDesktop, registerAction, notify } from "./desktop.js";

initDesktop();

const wall = document.getElementById("wall");
const form = document.getElementById("post-form");
const statusEl = document.getElementById("status");
const countEl = document.getElementById("wall-count");

if (!isConfigured) {
  wall.innerHTML = '<p class="empty">Not connected yet: paste the project URL and key into js/db.js.</p>';
  throw new Error("Supabase not configured");
}

// All posts we know about, keyed by id.
const posts = new Map();

// Redraw the whole wall, newest first.
// TRY: sort by likes instead, or filter by kind.
function drawWall() {
  const sorted = [...posts.values()].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
  countEl.textContent = `${sorted.length} ${sorted.length === 1 ? "item" : "items"}`;
  wall.replaceChildren();
  if (sorted.length === 0) {
    wall.innerHTML = '<p class="empty">No posts yet. Be the first!</p>';
    return;
  }
  for (const post of sorted) wall.append(renderPost(post, likePost));
}

async function loadPosts() {
  const { data, error } = await fetchPosts();

  if (error) {
    wall.innerHTML = "";
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Couldn't load posts: " + error.message;
    wall.append(p);
    return;
  }
  posts.clear();
  for (const post of data) posts.set(post.id, post);
  drawWall();
}

async function likePost(id, btn) {
  btn.disabled = true;
  const { data, error } = await likePostRpc(id);
  btn.disabled = false;
  if (error) { alert("Couldn't like: " + error.message); return; }
  const post = posts.get(id);
  if (post) { post.likes = data; drawWall(); }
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
  posts.set(data.id, data);
  drawWall();
  // Keep the name, clear the rest.
  ["title", "body", "link"].forEach((f) => (document.getElementById(f).value = ""));
});

// ---------- Live updates ----------
subscribeToPosts((change) => {
  if (change.eventType === "DELETE") posts.delete(change.old.id);
  else posts.set(change.new.id, change.new);
  drawWall();
});

// ---------- Menu bar actions that need the wall ----------
registerAction("refresh", async () => {
  await loadPosts();
  notify("Showcase Wall refreshed");
});
registerAction("clear-form", () => {
  ["title", "body", "link"].forEach((f) => (document.getElementById(f).value = ""));
  statusEl.className = "";
  statusEl.textContent = "";
});

loadPosts();
