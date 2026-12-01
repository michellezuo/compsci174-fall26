// =====================================================================
// SETTINGS — personal preferences for this browser (see prefs.js).
// Every control applies immediately; nothing is shared with the class.
// =====================================================================
import { WALLPAPERS, WIDGETS, getPrefs, setPref, resetPrefs, onPrefsChange } from "./prefs.js";
import { registerApp, notify } from "./desktop.js";
import { getFinderView, setFinderView } from "./finder.js";
import { el, button } from "./ui.js";

let root = null;
let uid = 0;

function section(title, hint) {
  const s = el("section", "st-section");
  s.append(el("h2", "st-title", title));
  if (hint) s.append(el("p", "st-hint", hint));
  return s;
}

// A row of radio "pills" (role=radiogroup) — keyboard works natively.
function choice(name, label, options, current, onPick) {
  const group = el("div", "st-choice");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  for (const [value, text] of options) {
    const id = `st-${name}-${value}-${uid++}`;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = `st-${name}`;
    input.id = id;
    input.value = value;
    input.checked = value === current;
    input.addEventListener("change", () => input.checked && onPick(value));
    const lab = el("label", null, text);
    lab.htmlFor = id;
    group.append(input, lab);
  }
  return group;
}

function toggle(label, checked, onChange, hint) {
  const id = `st-t-${uid++}`;
  const row = el("div", "st-toggle");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.role = "switch";
  input.id = id;
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  const lab = el("label", null, label);
  lab.htmlFor = id;
  row.append(input, lab);
  if (hint) row.append(el("span", "st-toggle-hint", hint));
  return row;
}

function render() {
  if (!root) return;
  const p = getPrefs();
  const scrollTop = root.parentElement?.scrollTop ?? 0;
  root.replaceChildren();

  root.append(el("p", "st-banner", "These settings are saved in this browser only. They don't change anything for other visitors."));

  // Appearance
  const look = section("Appearance");
  look.append(choice("theme", "Appearance", [["light", "Light"], ["dark", "Dark"], ["system", "Match system"]], p.theme,
    (v) => setPref("theme", v)));
  root.append(look);

  // Wallpaper
  const wall = section("Wallpaper");
  const grid = el("div", "st-wallpapers");
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", "Wallpaper");
  for (const w of WALLPAPERS) {
    const id = `st-wp-${w.id}-${uid++}`;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "st-wallpaper";
    input.id = id;
    input.value = w.id;
    input.checked = w.id === p.wallpaper;
    input.addEventListener("change", () => input.checked && setPref("wallpaper", w.id));
    const lab = el("label", "st-wp");
    lab.htmlFor = id;
    const swatch = el("span", "st-wp-swatch");
    swatch.dataset.wallpaper = w.id;          // preview image comes from CSS
    lab.append(swatch, el("span", "st-wp-name", w.name));
    grid.append(input, lab);
  }
  wall.append(grid, toggle("Soft tint over the wallpaper (easier to read icon labels)", p.overlay, (v) => setPref("overlay", v)));
  root.append(wall);

  // Motion
  const motion = section("Motion", "Window, Dock and menu animations.");
  motion.append(choice("motion", "Animations", [["system", "Match system"], ["reduce", "Reduce"], ["full", "Full"]], p.motion,
    (v) => setPref("motion", v)));
  root.append(motion);

  // Finder
  const finder = section("Finder", "How posts are shown when Finder opens.");
  finder.append(choice("finderview", "Finder view", [["grid", "Grid"], ["list", "List"]], getFinderView(),
    (v) => { setFinderView(v); }));
  root.append(finder);

  // Desktop
  const desk = section("Desktop");
  desk.append(toggle("Show desktop icons", p.showIcons, (v) => setPref("showIcons", v), "The Dock always stays."));
  desk.append(el("h3", "st-subtitle", "Widgets"));
  for (const w of WIDGETS) {
    desk.append(toggle(w.name, !!p.widgets[w.id], (v) => setPref("widgets", { [w.id]: v })));
  }
  desk.append(el("p", "st-hint", "Widgets sit on the desktop behind windows. They're hidden on small screens."));
  desk.append(el("h3", "st-subtitle", "Notifications"));
  desk.append(toggle("Tell me when someone posts something new", p.notifications, (v) => setPref("notifications", v)));
  root.append(desk);

  const footer = el("div", "st-footer");
  const reset = button("app-btn", "Restore Defaults");
  reset.addEventListener("click", () => {
    resetPrefs();
    setFinderView("grid");
    notify("Settings restored to defaults");
  });
  footer.append(reset);
  root.append(footer);

  if (root.parentElement) root.parentElement.scrollTop = scrollTop;
}

function build() {
  root = el("div", "st");
  render();
  return root;
}

export function initSettings() {
  registerApp("settings", { build, className: "app-scroll st-body", rect: { width: 460, height: 600 } });
  // Re-render when prefs change (from here, another tab or the View menu),
  // keeping keyboard focus on the same control.
  onPrefsChange(() => {
    if (!root?.isConnected) return;
    const active = document.activeElement;
    const key = root.contains(active) ? (active.name ? `[name="${active.name}"][value="${active.value}"]` : null) : null;
    const label = root.contains(active) && active.type === "checkbox" ? active.labels?.[0]?.textContent : null;
    render();
    if (key) root.querySelector(key)?.focus();
    else if (label) [...root.querySelectorAll(".st-toggle")].find((r) => r.textContent.startsWith(label))?.querySelector("input")?.focus();
  });
}
