// The desktop: menu bar, desktop icons, the Dock, and which app opens what.
// Window behavior (drag, focus, minimize, …) lives in windows.js.
// No database code here — see db.js for that.
import { ICONS } from "./icons.js";
import { WindowManager } from "./windows.js";
import { getPrefs, setPref } from "./prefs.js";

// ---------- App registry ----------
// Apps either live in index.html (finder, newpost, help) or register their
// own window content with registerApp() from their module.
export const APPS = [
  { id: "finder",       name: "Finder" },
  { id: "newpost",      name: "New Post" },
  { id: "contributors", name: "Contributors" },
  { id: "favorites",    name: "Favorites" },
  { id: "photos",       name: "Photos" },
  { id: "terminal",     name: "Terminal",     placeholder: "A playful command line for exploring the wall." },
  { id: "settings",     name: "Settings",     placeholder: "Wallpapers, themes and other preferences." },
  { id: "help",         name: "Help",         hidden: true },
];
const APP = Object.fromEntries(APPS.map((a) => [a.id, a]));

const desktop = document.getElementById("desktop");
const actions = {};          // name -> function, used by menu items

export const wm = new WindowManager({
  layer: document.getElementById("windows"),
  bounds: desktop,
  template: document.getElementById("window-template"),
  dockTarget: (appId) => document.querySelector(`.dock-item[data-app="${appId}"] .dock-btn`),
  onChange: () => { updateDock(); updateMenuApp(); },
});

// Default size/position for each app's first window (desktop sizes).
function defaultRect(appId) {
  const W = desktop.clientWidth, H = desktop.clientHeight;
  const iconsW = 120; // keep the right-hand icon column visible
  const tablet = W < 1100;   // narrower screens: one main window at a time
  if (appId === "finder" && tablet) {
    return { x: 16, y: 12, width: W - iconsW - 32, height: H - 24 };
  }
  if (appId === "newpost" && tablet) {
    const width = Math.min(420, W - iconsW - 32);
    return { x: Math.max(16, (W - iconsW - width) / 2), y: 24, width, height: Math.min(640, H - 48) };
  }
  if (appId === "finder") {
    const width = Math.max(480, Math.min(1000, W - iconsW - 470));  // leave room for New Post
    return { x: 24, y: 16, width, height: Math.min(660, H - 32) };
  }
  if (appId === "newpost") {
    return { x: Math.max(40, W - iconsW - 424), y: 24, width: 400, height: Math.min(700, H - 40) };
  }
  if (appId === "help") {
    const width = 460, height = Math.min(470, H - 40);
    return { x: (W - width) / 2, y: Math.max(20, (H - height) / 3), width, height };
  }
  return { width: 400, height: 330 };  // other apps cascade
}

export function registerAction(name, fn) { actions[name] = fn; }

// Apps built in their own module: registerApp("photos", { build: () => node, rect, className })
const registered = {};
export function registerApp(appId, spec) { registered[appId] = spec; }

export function runAction(action) {
  const [name, arg] = action.split(":");
  if (name === "open") return launchApp(arg);
  actions[name]?.(arg);
}

// ---------- Launching apps (icons, Dock, menus) ----------
// Re-use what's already open instead of creating duplicates:
//  • no windows yet          → open the app's main window
//  • app already in front    → bring back its most recently minimized window
//  • visible windows         → focus the front-most one
//  • only minimized windows  → restore the most recently minimized one
export function launchApp(appId) {
  const wins = wm.windowsOf(appId);
  const visible = wins.filter((w) => !w.minimized);
  const minimized = wins.filter((w) => w.minimized).sort((a, b) => b.minimizedAt - a.minimizedAt);
  if (wins.length === 0) openMainWindow(appId);
  else if (visible.length && wm.focused?.appId === appId && minimized.length) wm.restore(minimized[0].id);
  else if (visible.length) wm.focus(visible[0].id);
  else wm.restore(minimized[0].id);
  // Keyboard focus follows: the app you opened is where you type next.
  if (wm.focusedId) wm.focusContent(wm.focusedId);
}

function openMainWindow(appId) {
  const app = APP[appId];
  if (!app) return;
  const rect = wm.get(appId)?.placed ? undefined : (registered[appId]?.rect ?? defaultRect(appId));
  if (registered[appId]) {
    const spec = registered[appId];
    return wm.open(appId, { appId, title: spec.title ?? app.name, content: spec.build(), className: spec.className, rect });
  }
  return wm.open(appId, { rect });   // finder / newpost / help live in index.html
}

// ---------- Notifications (top-right toast) ----------
// Optional { actionLabel, onAction } adds a button, e.g. "View" for a new post.
export function notify(text, { actionLabel, onAction } = {}) {
  const box = document.getElementById("notifications");
  const toast = document.createElement("div");
  toast.className = "toast" + (actionLabel ? " has-action" : "");
  toast.setAttribute("role", "status");
  const msg = document.createElement("span");
  msg.className = "toast-text";
  msg.textContent = text;
  toast.append(msg);
  const stay = actionLabel ? 7000 : 2600;
  if (actionLabel) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = actionLabel;
    btn.addEventListener("click", () => { onAction?.(); toast.remove(); });
    toast.append(btn);
  }
  box.append(toast);
  setTimeout(() => toast.classList.add("leaving"), stay);
  setTimeout(() => toast.remove(), stay + 400);
}

// ---------- Desktop icons ----------
function buildDesktopIcons() {
  const list = document.getElementById("desktop-icons");
  for (const app of APPS.filter((a) => !a.hidden)) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "desktop-icon";
    btn.dataset.app = app.id;
    btn.setAttribute("aria-label", `${app.name} (double-click to open)`);
    const img = document.createElement("span");
    img.className = "icon-img";
    img.innerHTML = ICONS[app.id];
    const label = document.createElement("span");
    label.className = "icon-label";
    label.textContent = app.name;
    btn.append(img, label);
    li.append(btn);
    list.append(li);

    btn.addEventListener("click", (e) => {
      selectIcon(btn);
      // Touch screens have no double-click: a single tap opens.
      if (e.pointerType === "touch" || e.pointerType === "pen") launchApp(app.id);
    });
    btn.addEventListener("dblclick", () => launchApp(app.id));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); launchApp(app.id); }
    });
  }
  // Clicking empty desktop clears the selection.
  desktop.addEventListener("pointerdown", (e) => {
    if (e.target === desktop || e.target.id === "desktop-icons") selectIcon(null);
  });
}

function selectIcon(btn) {
  document.querySelectorAll(".desktop-icon.selected").forEach((b) => b.classList.remove("selected"));
  btn?.classList.add("selected");
}

// ---------- Dock ----------
function buildDock() {
  const list = document.getElementById("dock-list");
  for (const app of APPS.filter((a) => !a.hidden)) {
    const li = document.createElement("li");
    li.className = "dock-item";
    li.dataset.app = app.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dock-btn";
    btn.setAttribute("aria-label", app.name);
    const img = document.createElement("span");
    img.className = "dock-icon";
    img.innerHTML = ICONS[app.id];
    const label = document.createElement("span");
    label.className = "dock-label";
    label.textContent = app.name;
    label.setAttribute("aria-hidden", "true");
    const dot = document.createElement("span");
    dot.className = "dock-dot";
    btn.append(img);
    li.append(label, btn, dot);
    list.append(li);
    btn.addEventListener("click", () => {
      if (wm.windowsOf(app.id).length === 0) bounce(li);
      launchApp(app.id);
    });
  }
}

// Dot = app has open windows; strong dot = app in front;
// hollow dot = every window of that app is minimized.
function updateDock() {
  const activeApp = wm.focused?.appId ?? null;
  document.querySelectorAll(".dock-item").forEach((li) => {
    const wins = wm.windowsOf(li.dataset.app);
    const running = wins.length > 0;
    li.classList.toggle("running", running);
    li.classList.toggle("active", li.dataset.app === activeApp);
    li.classList.toggle("all-minimized", running && wins.every((w) => w.minimized));
    const btn = li.querySelector(".dock-btn");
    const name = APP[li.dataset.app].name;
    btn.setAttribute("aria-label", !running ? name
      : wins.every((w) => w.minimized) ? `${name} (minimized)` : `${name} (open)`);
  });
}

function updateMenuApp() {
  const appId = wm.focused?.appId;
  document.getElementById("active-app").textContent = appId ? APP[appId]?.name ?? "" : "Desktop";
}

function bounce(li) {
  li.classList.remove("bouncing");
  void li.offsetWidth; // restart the animation
  li.classList.add("bouncing");
}

// ---------- Menu bar ----------
function initMenus() {
  const triggers = [...document.querySelectorAll(".menu-trigger")];
  let openMenu = null;

  const close = () => {
    if (!openMenu) return;
    openMenu.setAttribute("aria-expanded", "false");
    openMenu.nextElementSibling.hidden = true;
    openMenu = null;
  };
  const show = (trigger, focusItem) => {
    close();
    trigger.setAttribute("aria-expanded", "true");
    trigger.nextElementSibling.hidden = false;
    openMenu = trigger;
    if (focusItem) items(trigger).at(focusItem === "last" ? -1 : 0)?.focus();
  };
  const items = (trigger) => [...trigger.nextElementSibling.querySelectorAll("[role=menuitem]")];
  const visibleTriggers = () => triggers.filter((t) => t.offsetParent !== null);
  const sibling = (t, step) => { const v = visibleTriggers(); return v[(v.indexOf(t) + step + v.length) % v.length]; };

  for (const t of triggers) {
    t.addEventListener("click", () => (openMenu === t ? close() : show(t)));
    // Like a real menu bar: once one menu is open, hovering switches menus.
    t.addEventListener("pointerenter", () => { if (openMenu && openMenu !== t) show(t); });
    // Keyboard: ↓/Enter/Space open the menu on its first item, ↑ on its last.
    t.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") { e.preventDefault(); show(t, "first"); }
      else if (e.key === "ArrowUp") { e.preventDefault(); show(t, "last"); }
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); sibling(t, e.key === "ArrowRight" ? 1 : -1).focus(); }
    });
    // Inside an open menu: ↑/↓ move, ←/→ switch menus, Home/End, Tab closes.
    t.nextElementSibling.addEventListener("keydown", (e) => {
      const list = items(t);
      const i = list.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      else if (e.key === "Home") { e.preventDefault(); list[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); list.at(-1).focus(); }
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); show(sibling(t, e.key === "ArrowRight" ? 1 : -1), "first"); }
      else if (e.key === "Tab") close();
    });
  }
  document.querySelectorAll(".menu-list [data-action]").forEach((item) => {
    item.addEventListener("click", () => { close(); runAction(item.dataset.action); });
  });
  document.addEventListener("pointerdown", (e) => {
    if (openMenu && !e.target.closest(".menu")) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openMenu) { const t = openMenu; close(); t.focus(); }
  });
}

function startClock() {
  const dateEl = document.getElementById("clock-date");
  const timeEl = document.getElementById("clock-time");
  const tick = () => {
    const now = new Date();
    dateEl.textContent = now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    timeEl.textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };
  tick();
  setInterval(tick, 10_000);
}

// ---------- Wallpaper overlay (a Settings preference; also in the View menu) ----------
function initOverlay() {
  registerAction("toggle-overlay", () => {
    const on = !getPrefs().overlay;
    setPref("overlay", on);
    notify(on ? "Readability overlay on" : "Readability overlay off");
  });
}

// ---------- Start ----------
// Hover effects (like the Dock's magnify) are switched on by actually seeing a
// mouse or trackpad move, and off again after a finger tap. Browsers' own
// "can this device hover?" answer is wrong on some touchscreen laptops.
function trackPointerKind() {
  const root = document.documentElement;
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") root.classList.add("has-mouse"); }, { passive: true });
  addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") root.classList.remove("has-mouse"); }, { passive: true });
}

export function initDesktop({ startWithNewPost = true } = {}) {
  trackPointerKind();
  // Static menu bar glyphs (fixed strings).
  document.querySelector(".menu-logo .glyph").innerHTML = ICONS.logo;
  document.getElementById("wifi").innerHTML = ICONS.wifi;
  document.getElementById("battery").innerHTML = ICONS.battery;

  // Windows that are written in index.html (they hold the form and the wall).
  for (const el of document.querySelectorAll("#windows > .window[data-app]")) {
    wm.adopt(el, { id: el.dataset.app, appId: el.dataset.app });
  }

  buildDesktopIcons();
  buildDock();
  initMenus();
  startClock();
  initOverlay();

  registerAction("close-window", () => wm.focusedId && wm.close(wm.focusedId));
  registerAction("minimize-window", () => wm.focusedId && wm.minimize(wm.focusedId));
  registerAction("maximize-window", () => wm.focusedId && wm.toggleMaximize(wm.focusedId));
  registerAction("arrange", () => wm.arrange((win) => (win.id === win.appId ? defaultRect(win.appId) : {})));
  registerAction("copy-link", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      notify("Link copied to clipboard");
    } catch {
      notify("Couldn't copy the link");
    }
  });

  // Start with Finder open. On wider screens also open New Post — unless the
  // desktop widgets are using that space (it's one click away in the Dock).
  if (startWithNewPost && !matchMedia("(max-width: 700px)").matches) openMainWindow("newpost");
  openMainWindow("finder");
}
