// =====================================================================
// PREFERENCES — wallpaper, appearance, motion, desktop options.
// Saved in THIS browser only (localStorage). Nothing here touches the
// shared class database, and other visitors never see your choices.
// Applied the moment this module loads, so the page never flashes.
// =====================================================================

const KEY = "showcase-settings";

// Fixed list: only these files/colors can ever be used as wallpaper.
export const WALLPAPERS = [
  { id: "valley",   name: "Lavender Valley", url: "assets/wallpaper.svg" },
  { id: "midnight", name: "Midnight Pines",  url: "assets/wallpapers/midnight.svg" },
  { id: "sunrise",  name: "Sunrise Hills",   url: "assets/wallpapers/sunrise.svg" },
  { id: "coast",    name: "Sea Breeze",      url: "assets/wallpapers/coast.svg" },
  { id: "plain",    name: "Plain Lavender",  color: "#b9c0de" },
];

export const WIDGETS = [
  { id: "clock",    name: "Clock" },
  { id: "recent",   name: "Recently Added" },
  { id: "activity", name: "Class Activity" },
  { id: "random",   name: "Random Post" },
];

export const DEFAULTS = Object.freeze({
  wallpaper: "valley",
  theme: "light",            // light | dark | system
  motion: "system",          // system | reduce | full
  overlay: true,             // soft tint over the wallpaper
  showIcons: true,
  notifications: true,       // toast when someone else posts
  widgets: { clock: true, recent: true, activity: true, random: false },
});

const listeners = new Set();
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const systemReduce = matchMedia("(prefers-reduced-motion: reduce)");

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* blocked or corrupt */ }
  // Older versions kept the overlay choice under its own key.
  try { if (saved.overlay === undefined && localStorage.getItem("showcase-overlay") === "off") saved.overlay = false; } catch { /* ignore */ }
  const p = { ...DEFAULTS, ...saved, widgets: { ...DEFAULTS.widgets, ...(saved.widgets ?? {}) } };
  // Ignore anything unexpected (e.g. edited by hand).
  if (!WALLPAPERS.some((w) => w.id === p.wallpaper)) p.wallpaper = DEFAULTS.wallpaper;
  if (!["light", "dark", "system"].includes(p.theme)) p.theme = DEFAULTS.theme;
  if (!["system", "reduce", "full"].includes(p.motion)) p.motion = DEFAULTS.motion;
  return p;
}

let prefs = load();

export function getPrefs() { return structuredClone(prefs); }

export function setPref(key, value) {
  prefs = key === "widgets" ? { ...prefs, widgets: { ...prefs.widgets, ...value } } : { ...prefs, [key]: value };
  save();
}

export function resetPrefs() {
  prefs = structuredClone(DEFAULTS);
  save();
}

export function onPrefsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* keep for this visit only */ }
  apply();
  for (const fn of listeners) fn(getPrefs());
}

export function isDark() {
  return prefs.theme === "dark" || (prefs.theme === "system" && systemDark.matches);
}
export function motionReduced() {
  return prefs.motion === "reduce" || (prefs.motion === "system" && systemReduce.matches);
}

function apply() {
  const root = document.documentElement;
  root.dataset.theme = isDark() ? "dark" : "light";
  root.classList.toggle("reduce-motion", motionReduced());
  root.classList.toggle("motion-full", prefs.motion === "full");

  const body = document.body;
  if (body) {
    body.classList.toggle("no-overlay", !prefs.overlay);
    body.classList.toggle("hide-desktop-icons", !prefs.showIcons);
  }
  // Each wallpaper id has a CSS rule in css/system.css.
  root.dataset.wallpaper = (WALLPAPERS.find((w) => w.id === prefs.wallpaper) ?? WALLPAPERS[0]).id;
}

// Follow the system when set to "system"; sync other tabs of this site.
systemDark.addEventListener("change", () => { apply(); for (const fn of listeners) fn(getPrefs()); });
systemReduce.addEventListener("change", () => { apply(); for (const fn of listeners) fn(getPrefs()); });
addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  prefs = load();
  apply();
  for (const fn of listeners) fn(getPrefs());
});

apply();
