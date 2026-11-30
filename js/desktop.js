// The desktop: menu bar, desktop icons, floating windows and the Dock.
// No database code here — see db.js for that.
import { ICONS } from "./icons.js";

// ---------- App registry ----------
// `placeholder` apps get a "coming soon" window for now.
export const APPS = [
  { id: "finder",       name: "Finder",       title: "Showcase Wall" },
  { id: "newpost",      name: "New Post",     title: "New Post" },
  { id: "contributors", name: "Contributors", placeholder: "See everyone who has shared work on the wall." },
  { id: "favorites",    name: "Favorites",    placeholder: "Keep a collection of the posts you love most." },
  { id: "photos",       name: "Photos",       placeholder: "Browse every image post as a gallery." },
  { id: "terminal",     name: "Terminal",     placeholder: "A playful command line for exploring the wall." },
  { id: "settings",     name: "Settings",     placeholder: "Wallpapers, themes and other preferences." },
  { id: "help",         name: "Help",         title: "About Class Showcase", hidden: true },
];
const APP = Object.fromEntries(APPS.map((a) => [a.id, a]));

const desktop = document.getElementById("desktop");
const mobile = matchMedia("(max-width: 700px)");
const windows = {};          // id -> { el, open, minimized, placed }
const actions = {};          // name -> function, used by menu items
let zTop = 10;
let focusedId = null;

export function registerAction(name, fn) { actions[name] = fn; }

export function runAction(action) {
  const [name, arg] = action.split(":");
  if (name === "open") return openApp(arg);
  actions[name]?.(arg);
}

// ---------- Notifications (top-right toast) ----------
export function notify(text) {
  const box = document.getElementById("notifications");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.textContent = text;
  box.append(toast);
  setTimeout(() => toast.classList.add("leaving"), 2600);
  setTimeout(() => toast.remove(), 3000);
}

// ---------- Windows ----------
function desktopSize() {
  return { W: desktop.clientWidth, H: desktop.clientHeight };
}

// Default position and size for each window, based on the desktop size.
function placeDefault(id) {
  const { el } = windows[id];
  const { W, H } = desktopSize();
  const iconsW = 120; // keep the right-hand icon column visible
  let w, h, x, y;
  if (id === "finder") {
    w = Math.min(760, W - iconsW - 380); w = Math.max(w, 420);
    h = Math.min(620, H - 40);
    x = 28; y = 20;
  } else if (id === "newpost") {
    w = 340; h = Math.min(580, H - 40);
    x = Math.max(40, W - iconsW - w - 24); y = 44;
  } else if (id === "help") {
    w = 460; h = Math.min(470, H - 40);
    x = (W - w) / 2; y = Math.max(20, (H - h) / 3);
  } else {
    const n = APPS.findIndex((a) => a.id === id);
    w = 400; h = 330;
    x = 150 + n * 30; y = 50 + n * 26;
  }
  Object.assign(el.style, { width: `${w}px`, height: `${h}px` });
  setPos(el, x, y);
  windows[id].placed = true;
}

// Move a window, keeping its title bar reachable.
function setPos(el, x, y) {
  const { W, H } = desktopSize();
  const minX = -(el.offsetWidth - 100);
  x = Math.min(Math.max(x, minX), W - 100);
  y = Math.min(Math.max(y, 0), H - 40);
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
}

function isVisible(id) {
  const w = windows[id];
  return w && w.open && !w.minimized;
}

export function openApp(id) {
  const w = windows[id];
  if (!w) return;
  const launching = !w.open;
  w.open = true;
  w.minimized = false;
  w.el.hidden = false;
  if (!w.placed) placeDefault(id);
  focusApp(id);
  if (launching) bounce(id);
  updateDock();
}

function closeApp(id) {
  const w = windows[id];
  if (!w || !w.open) return;
  w.open = false;
  w.minimized = false;
  w.el.hidden = true;
  w.el.classList.remove("maximized");
  focusTopmost();
  updateDock();
}

function minimizeApp(id) {
  const w = windows[id];
  if (!w || !w.open) return;
  w.minimized = true;
  w.el.hidden = true;
  focusTopmost();
  updateDock();
}

function toggleZoom(id) {
  windows[id].el.classList.toggle("maximized");
  focusApp(id);
}

function focusApp(id) {
  focusedId = id;
  for (const [key, w] of Object.entries(windows)) {
    w.el.classList.toggle("focused", key === id);
  }
  if (id) windows[id].el.style.zIndex = ++zTop;
  document.getElementById("active-app").textContent = id ? APP[id].name : "Desktop";
  updateDock();
}

function focusTopmost() {
  const visible = Object.keys(windows).filter(isVisible);
  visible.sort((a, b) => (+windows[b].el.style.zIndex || 0) - (+windows[a].el.style.zIndex || 0));
  focusApp(visible[0] ?? null);
}

function arrangeWindows() {
  for (const [id, w] of Object.entries(windows)) {
    w.el.classList.remove("maximized");
    if (w.open) placeDefault(id); else w.placed = false;
  }
}

function wireWindow(el) {
  const id = el.dataset.app;
  windows[id] = { el, open: false, minimized: false, placed: false };

  el.addEventListener("pointerdown", () => { if (focusedId !== id) focusApp(id); });
  el.querySelector(".tl.close").addEventListener("click", () => closeApp(id));
  el.querySelector(".tl.min").addEventListener("click", () => minimizeApp(id));
  el.querySelector(".tl.zoom").addEventListener("click", () => toggleZoom(id));

  // Drag by the title bar (not on phones, not while maximized).
  const bar = el.querySelector(".titlebar");
  bar.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) toggleZoom(id); });
  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button") || mobile.matches || el.classList.contains("maximized")) return;
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const ox = el.offsetLeft, oy = el.offsetTop;
    bar.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
    const move = (ev) => setPos(el, ox + ev.clientX - startX, oy + ev.clientY - startY);
    const up = () => {
      el.classList.remove("dragging");
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  });
}

// Placeholder windows are cloned from <template id="placeholder-template">.
function buildPlaceholderWindows() {
  const tpl = document.getElementById("placeholder-template");
  const layer = document.getElementById("windows");
  for (const app of APPS.filter((a) => a.placeholder)) {
    const el = tpl.content.firstElementChild.cloneNode(true);
    el.dataset.app = app.id;
    el.id = `win-${app.id}`;
    el.setAttribute("aria-labelledby", `win-${app.id}-title`);
    el.querySelector(".title").id = `win-${app.id}-title`;
    el.querySelector(".title").textContent = app.name;
    el.querySelector(".placeholder-icon").innerHTML = ICONS[app.id];
    el.querySelector(".placeholder-name").textContent = app.name;
    el.querySelector(".placeholder-text").textContent = app.placeholder;
    layer.append(el);
  }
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
      if (e.pointerType === "touch" || matchMedia("(hover: none)").matches) openApp(app.id);
    });
    btn.addEventListener("dblclick", () => openApp(app.id));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openApp(app.id); }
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
    btn.addEventListener("click", () => openApp(app.id));
  }
}

function updateDock() {
  document.querySelectorAll(".dock-item").forEach((li) => {
    const w = windows[li.dataset.app];
    li.classList.toggle("running", !!w?.open);
    li.classList.toggle("active", li.dataset.app === focusedId);
    li.querySelector(".dock-btn").setAttribute("aria-pressed", String(!!w?.open));
  });
}

function bounce(id) {
  const li = document.querySelector(`.dock-item[data-app="${id}"]`);
  if (!li) return;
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
  const show = (trigger) => {
    close();
    trigger.setAttribute("aria-expanded", "true");
    trigger.nextElementSibling.hidden = false;
    openMenu = trigger;
  };

  for (const t of triggers) {
    t.addEventListener("click", () => (openMenu === t ? close() : show(t)));
    // Like a real menu bar: once one menu is open, hovering switches menus.
    t.addEventListener("pointerenter", () => { if (openMenu && openMenu !== t) show(t); });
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

// ---------- Wallpaper overlay (remembered per browser) ----------
function initOverlay() {
  try {
    if (localStorage.getItem("showcase-overlay") === "off") document.body.classList.add("no-overlay");
  } catch { /* storage blocked: use default */ }
  registerAction("toggle-overlay", () => {
    const off = document.body.classList.toggle("no-overlay");
    try { localStorage.setItem("showcase-overlay", off ? "off" : "on"); } catch { /* ignore */ }
    notify(off ? "Readability overlay off" : "Readability overlay on");
  });
}

// ---------- Start ----------
export function initDesktop() {
  // Static menu bar glyphs (fixed strings).
  document.querySelector(".menu-logo .glyph").innerHTML = ICONS.logo;
  document.getElementById("wifi").innerHTML = ICONS.wifi;
  document.getElementById("battery").innerHTML = ICONS.battery;

  buildPlaceholderWindows();
  document.querySelectorAll(".window").forEach(wireWindow);
  buildDesktopIcons();
  buildDock();
  initMenus();
  startClock();
  initOverlay();

  registerAction("close-window", () => focusedId && closeApp(focusedId));
  registerAction("minimize-window", () => focusedId && minimizeApp(focusedId));
  registerAction("arrange", arrangeWindows);
  registerAction("copy-link", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      notify("Link copied to clipboard");
    } catch {
      notify("Couldn't copy the link");
    }
  });

  // Keep windows on screen when the browser is resized.
  addEventListener("resize", () => {
    for (const w of Object.values(windows)) if (w.placed) setPos(w.el, w.el.offsetLeft, w.el.offsetTop);
  });

  // Start with the wall open; on wider screens, the New Post window too.
  if (!mobile.matches) openApp("newpost");
  openApp("finder");
}
