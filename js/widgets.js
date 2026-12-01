// =====================================================================
// DESKTOP WIDGETS + NEW-POST NOTIFICATIONS
//
// Widgets sit on the desktop behind windows (like macOS). Which ones show
// is a Settings preference; by default Clock, Recently Added and Class
// Activity. They're hidden on small screens (CSS) to keep things tidy.
//
// Notifications: when someone ELSE posts (via Supabase Realtime), a small
// toast appears with a "View" button. Bursts are grouped ("3 new posts")
// and toasts are spaced out so the desktop never gets noisy.
// =====================================================================
import { posts, status, onPostsChange, publishedHere } from "./store.js";
import { getPrefs, onPrefsChange, WIDGETS } from "./prefs.js";
import { notify } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { showInFinder } from "./finder.js";
import { fileIcon } from "./icons.js";
import { el, button, plural, byNewest, timeOf, fmtDate } from "./ui.js";

let container = null;
const waitingText = () => (status.state === "error" ? "Couldn't load posts." : "Loading…");
const parts = {};    // widget id -> { box, render() }

// ---------- Individual widgets ----------
function clockWidget() {
  const box = el("section", "widget w-clock");
  box.setAttribute("aria-label", "Clock");
  const time = el("p", "w-time");
  const date = el("p", "w-date");
  box.append(time, date);
  const render = () => {
    const now = new Date();
    time.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    date.textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  };
  setInterval(() => { if (box.isConnected) render(); }, 10_000);
  return { box, render };
}

function recentWidget() {
  const box = el("section", "widget w-recent");
  box.setAttribute("aria-label", "Recently added posts");
  const list = el("ul", "w-list");
  box.append(el("h2", "w-title", "Recently Added"), list);
  const render = () => {
    const recent = [...posts.values()].sort(byNewest).slice(0, 4);
    if (!recent.length) {
      list.replaceChildren(el("li", "w-empty", status.state === "ready" ? "No posts yet." : waitingText()));
      return;
    }
    list.replaceChildren(...recent.map((p) => {
      const li = el("li");
      const b = button("w-post");
      b.dataset.postId = p.id;
      b.setAttribute("aria-label", `Open “${p.title}” by ${String(p.author ?? "").trim()}`);
      const icon = el("span", "w-post-icon");
      icon.innerHTML = fileIcon(p.kind);          // fixed icon by category
      const text = el("span", "w-post-text");
      text.append(el("span", "w-post-title", p.title ?? "Untitled"),
                  el("span", "w-post-meta", `${String(p.author ?? "").trim()} · ${fmtDate(timeOf(p))}`));
      b.append(icon, text);
      li.append(b);
      return li;
    }));
  };
  list.addEventListener("click", (e) => {
    const b = e.target.closest("[data-post-id]");
    if (b) openPostWindow(/^\d+$/.test(b.dataset.postId) ? Number(b.dataset.postId) : b.dataset.postId);
  });
  return { box, render };
}

function activityWidget() {
  const box = el("section", "widget w-activity");
  box.setAttribute("aria-label", "Class activity");
  const stats = el("dl", "w-stats");
  box.append(el("h2", "w-title", "Class Activity"), stats);
  const stat = (label, value, hint) => {
    const wrap = el("div", "w-stat");
    if (hint) wrap.title = hint;
    wrap.append(el("dd", null, String(value)), el("dt", null, label));
    return wrap;
  };
  const render = () => {
    if (status.state !== "ready") { stats.replaceChildren(el("p", "w-empty", waitingText())); return; }
    const all = [...posts.values()];
    // Names, not verified people — same rule as the Contributors app.
    const names = new Set(all.map((p) => String(p.author ?? "").trim().replace(/\s+/g, " ").toLowerCase()).filter(Boolean));
    const likes = all.reduce((sum, p) => sum + (p.likes ?? 0), 0);
    stats.replaceChildren(
      stat("Posts", all.length),
      stat("Contributors", names.size, "Different names typed on posts (not verified people)"),
      stat("Likes", likes),
    );
  };
  return { box, render };
}

function randomWidget() {
  const box = el("section", "widget w-random");
  box.setAttribute("aria-label", "Random post");
  const b = button("w-random-btn", "Surprise me");
  const note = el("p", "w-random-note", "Opens a random post from the wall.");
  box.append(el("h2", "w-title", "Random Post"), note, b);
  b.addEventListener("click", () => {
    const all = [...posts.values()];
    if (!all.length) return;
    const pick = all[Math.floor(Math.random() * all.length)];
    openPostWindow(pick.id);
  });
  const render = () => { b.disabled = status.state !== "ready" || posts.size === 0; };
  return { box, render };
}

const FACTORIES = { clock: clockWidget, recent: recentWidget, activity: activityWidget, random: randomWidget };

function layout() {
  const enabled = getPrefs().widgets;
  for (const { id } of WIDGETS) {
    if (enabled[id] && !parts[id]) parts[id] = FACTORIES[id]();
    if (parts[id]) parts[id].box.hidden = !enabled[id];
  }
  container.replaceChildren(...WIDGETS.filter((w) => parts[w.id]).map((w) => parts[w.id].box));
  container.hidden = !WIDGETS.some((w) => enabled[w.id]);
  placeBesideIcons();
  renderAll();
}

// Sit just left of the desktop icons, however many columns they wrap into
// (short screens wrap them into two) — or at the edge if icons are hidden.
function placeBesideIcons() {
  const icons = document.getElementById("desktop-icons");
  const used = icons && getComputedStyle(icons).display !== "none" ? icons.offsetWidth + 14 : 0;
  container.style.right = `${used + 16}px`;
}
function renderAll() {
  for (const { id } of WIDGETS) if (parts[id] && !parts[id].box.hidden) parts[id].render();
}

/** True when widgets would actually be visible (used to decide the startup windows). */
export function widgetsWillShow() {
  return innerWidth >= 1100 && Object.values(getPrefs().widgets).some(Boolean);
}

// ---------- Notifications for posts from other visitors ----------
const GROUP_MS = 1500;      // collect posts that arrive close together
const GAP_MS = 8000;        // at most one toast every 8 seconds
let pending = [];
let flushTimer = null;
let lastToast = 0;

function queueNotification(id) {
  pending.push(id);
  if (!flushTimer) flushTimer = setTimeout(flush, Math.max(GROUP_MS, lastToast + GAP_MS - Date.now()));
}

function flush() {
  flushTimer = null;
  // Skip your own posts and posts that were removed meanwhile.
  const ids = [...new Set(pending)].filter((id) => posts.has(id) && !publishedHere.has(id));
  pending = [];
  if (!ids.length || !getPrefs().notifications) return;
  lastToast = Date.now();
  if (ids.length === 1) {
    const p = posts.get(ids[0]);
    notify(`New post: “${p.title}” by ${String(p.author ?? "").trim()}`, {
      actionLabel: "View",
      onAction: () => openPostWindow(p.id),
    });
  } else {
    notify(`${ids.length} new posts on the wall`, {
      actionLabel: "Show",
      onAction: () => showInFinder({ scope: "recent" }),
    });
  }
}

// ---------- Start ----------
export function initWidgets() {
  container = el("aside", "widgets");
  container.setAttribute("aria-label", "Desktop widgets");
  const desktop = document.getElementById("desktop");
  desktop.insertBefore(container, document.getElementById("windows"));   // behind windows
  layout();

  onPrefsChange(layout);
  addEventListener("resize", placeBesideIcons);
  onPostsChange((change) => {
    renderAll();
    if (change.added && change.source === "realtime") queueNotification(change.id);
  });
}
