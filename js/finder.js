// =====================================================================
// FINDER — browse, search, filter and sort the class posts.
//
// Everything here works on the posts already loaded in store.js, so typing
// in search or changing a filter never makes a database request. New posts
// arriving through realtime show up automatically.
//
// Anything a person typed is shown with textContent (or text nodes), NEVER
// innerHTML. innerHTML is only used for our own fixed SVG icon strings.
// =====================================================================
import { posts, status, onPostsChange } from "./store.js";
import { safeLink, looksLikeImage } from "./render.js";
import { fileIcon, GLYPHS, KIND_COLORS } from "./icons.js";
import { wm, launchApp } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { isFavorite, toggleFavorite, favoriteIds, onFavoritesChange } from "./favorites.js";

// DATABASE: these `value`s are what the database stores. Only labels may change.
export const KINDS = [
  { value: "story", label: "Story" },
  { value: "song",  label: "Song / Video" },
  { value: "image", label: "Image" },
  { value: "data",  label: "Data Website" },
  { value: "other", label: "Other" },
];
const KIND_LABEL = Object.fromEntries(KINDS.map((k) => [k.value, k.label]));
const kindLabel = (kind) => KIND_LABEL[kind] ?? String(kind ?? "");

const SCOPES = [
  { id: "all",       label: "All Posts", glyph: "all" },
  { id: "recent",    label: "Recent",    glyph: "recent",  hint: "The 20 newest posts" },
  { id: "popular",   label: "Popular",   glyph: "popular", hint: "The 20 most liked posts" },
  { id: "favorites", label: "Favorites", glyph: "star",    hint: "Posts you starred (saved in this browser)" },
];
const DATES = [
  { id: "all",   label: "All time" },
  { id: "today", label: "Today" },
  { id: "week",  label: "This week",  hint: "Last 7 days" },
  { id: "month", label: "This month", hint: "Last 30 days" },
];
const POPULARITY = [
  { id: "any",   label: "Any" },
  { id: "most",  label: "10 most liked" },
  { id: "least", label: "10 least liked" },
];
const TYPES = [
  { id: "image", label: "Has an image" },
  { id: "link",  label: "Has an external link" },
  { id: "text",  label: "Text only" },
];
const SORT_LABELS = {
  "date:desc": "Newest first", "date:asc": "Oldest first",
  "likes:desc": "Most liked", "likes:asc": "Least liked",
  "title:asc": "Title A → Z", "title:desc": "Title Z → A",
  "author:asc": "Author A → Z", "author:desc": "Author Z → A",
  "kind:asc": "Category A → Z", "kind:desc": "Category Z → A",
};
const DEFAULT_DIR = { date: "desc", likes: "desc", title: "asc", author: "asc", kind: "asc" };

const PAGE = 120;          // items drawn at a time (more load as you scroll)
const RECENT_N = 20;
const POPULAR_N = 20;
const RANK_N = 10;         // "10 most / least liked"
const NEW_BADGE_MS = 60_000;
const DAY = 86_400_000;

// ---------- State ----------
const state = {
  scope: "all",
  query: "",
  kinds: new Set(),
  authors: new Set(),       // normalized author keys
  date: "all",
  popularity: "any",
  types: new Set(),
  sort: { key: "date", dir: "desc" },
  view: readPref("showcase-finder-view", "grid") === "list" ? "list" : "grid",
  limit: PAGE,
  selectedId: null,
};
const freshUntil = new Map();   // post id -> time its "New" badge expires
let onLike = () => {};
let renderQueued = false;

// ---------- Elements ----------
const $ = (id) => document.getElementById(id);
let els;

// ---------- Small helpers ----------
function readPref(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function writePref(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage blocked: fine */ }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// Case- and accent-insensitive text for matching.
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Per-post cached values (rows are replaced, never mutated, so a WeakMap is safe).
const cache = new WeakMap();
function info(p) {
  let c = cache.get(p);
  if (!c) {
    const link = p.link ? safeLink(p.link) : null;
    const image = link && p.kind === "image" && looksLikeImage(link) ? link : null;
    c = {
      time: new Date(p.created_at).getTime() || 0,
      authorKey: norm(String(p.author ?? "").trim()),
      text: norm([p.title, p.body, p.author, p.kind, kindLabel(p.kind)].join("\n")),
      link, image,
    };
    cache.set(p, c);
  }
  return c;
}

const fmtDate = (t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
const fmtDateTime = (t) => new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---------- Filtering & sorting (all in memory) ----------
function queryTerms() {
  return norm(state.query).split(/\s+/).filter(Boolean);
}

function dateSince(id) {
  const now = Date.now();
  if (id === "today") { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
  if (id === "week") return now - 7 * DAY;
  if (id === "month") return now - 30 * DAY;
  return 0;
}

const byNewest = (a, b) => info(b).time - info(a).time || String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function comparator({ key, dir }) {
  const sign = dir === "asc" ? 1 : -1;
  const by = {
    date:   (a, b) => info(a).time - info(b).time,
    likes:  (a, b) => (a.likes ?? 0) - (b.likes ?? 0),
    title:  (a, b) => collator.compare(a.title ?? "", b.title ?? ""),
    author: (a, b) => collator.compare(a.author ?? "", b.author ?? ""),
    kind:   (a, b) => collator.compare(kindLabel(a.kind), kindLabel(b.kind)),
  }[key];
  return (a, b) => sign * by(a, b) || byNewest(a, b);
}

function scopeList(scope) {
  const all = [...posts.values()];
  if (scope === "recent") return all.sort(byNewest).slice(0, RECENT_N);
  if (scope === "popular") return all.filter((p) => p.likes > 0).sort(comparator({ key: "likes", dir: "desc" })).slice(0, POPULAR_N);
  if (scope === "favorites") { const ids = favoriteIds(); return all.filter((p) => ids.has(p.id)); }
  return all;
}

function compute() {
  const base = scopeList(state.scope);
  const terms = queryTerms();
  const since = dateSince(state.date);

  let list = base.filter((p) => {
    const c = info(p);
    if (state.kinds.size && !state.kinds.has(p.kind)) return false;
    if (state.authors.size && !state.authors.has(c.authorKey)) return false;
    if (since && c.time < since) return false;
    if (state.types.size) {
      const has = { image: !!c.image, link: !!c.link && !c.image, text: !c.link };
      if (![...state.types].some((t) => has[t])) return false;
    }
    if (terms.length && !terms.every((t) => c.text.includes(t))) return false;
    return true;
  });

  if (state.popularity !== "any") {
    const dir = state.popularity === "most" ? "desc" : "asc";
    list = list.sort(comparator({ key: "likes", dir })).slice(0, RANK_N);
  }
  list.sort(comparator(state.sort));
  return { list, baseCount: base.length, terms };
}

function activeFilterCount() {
  return state.kinds.size + state.authors.size + state.types.size
    + (state.date !== "all") + (state.popularity !== "any");
}

// ---------- Highlighting search matches (safe: text nodes + <mark>) ----------
function setHighlighted(node, text, terms) {
  text = String(text ?? "");
  node.replaceChildren();
  if (!terms.length || !text) { node.textContent = text; return; }
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) node.append(text.slice(last, m.index));
    node.append(el("mark", null, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) node.append(text.slice(last));
}

// A short description; when searching, centred on the first match.
function snippet(body, terms, max = 140) {
  const text = String(body ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  let start = 0;
  if (terms.length) {
    const lower = text.toLowerCase();
    const hits = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0);
    if (hits.length) start = Math.max(0, Math.min(...hits) - 40);
  }
  if (start > 0) start = text.indexOf(" ", start) + 1 || start;
  const end = Math.min(text.length, start + max);
  return (start > 0 ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}

// ---------- Building items ----------
function likeButton(p) {
  const b = el("button", "f-like");
  b.type = "button";
  b.dataset.action = "like";
  b.dataset.id = p.id;
  b.setAttribute("aria-label", `Like “${p.title}” (${p.likes ?? 0} likes)`);
  b.innerHTML = GLYPHS.heart;
  b.append(el("span", null, String(p.likes ?? 0)));
  return b;
}

function favButton(p) {
  const on = isFavorite(p.id);
  const b = el("button", "f-fav" + (on ? " on" : ""));
  b.type = "button";
  b.dataset.action = "fav";
  b.dataset.id = p.id;
  b.setAttribute("aria-pressed", String(on));
  b.setAttribute("aria-label", on ? "Remove from Favorites" : "Add to Favorites");
  b.title = on ? "Remove from Favorites" : "Add to Favorites";
  b.innerHTML = on ? GLYPHS.starFill : GLYPHS.star;
  return b;
}

function openLink(p) {
  const href = info(p).link;
  if (!href) return null;
  const a = el("a", "f-open");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.setAttribute("aria-label", `Open “${p.title}” in a new tab`);
  a.title = "Open link";
  a.innerHTML = GLYPHS.link;
  return a;
}

function newBadge(p) {
  return (freshUntil.get(p.id) ?? 0) > Date.now() ? el("span", "f-new", "New") : null;
}

function thumb(p) {
  const box = el("div", "f-thumb");
  const src = info(p).image;
  if (src) {
    box.classList.add("has-photo");
    const img = document.createElement("img");
    img.src = src;
    img.alt = p.title ?? "";
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", () => {       // broken image → document icon
      box.classList.remove("has-photo");
      box.innerHTML = fileIcon(p.kind);
    }, { once: true });
    const badge = el("span", "f-kind-badge");
    badge.innerHTML = fileIcon(p.kind);
    box.append(img, badge);
  } else {
    box.innerHTML = fileIcon(p.kind);
  }
  return box;
}

function gridItem(p, terms) {
  const c = info(p);
  const item = el("article", "f-item");
  item.dataset.id = p.id;
  item.setAttribute("role", "listitem");
  item.tabIndex = 0;                                  // Enter opens it
  item.setAttribute("aria-label", `Open post: ${p.title}`);
  item.title = "Open post";
  if (state.selectedId === p.id) item.classList.add("selected");

  const name = el("h3", "f-name");
  setHighlighted(name, p.title, terms);

  const meta = el("p", "f-meta");
  const who = el("span", "f-author");
  setHighlighted(who, p.author, terms);
  const time = el("time", null, fmtDate(c.time));
  time.dateTime = p.created_at;
  meta.append(who, " · ", time);

  const kind = el("p", "f-kindline", kindLabel(p.kind));
  kind.style.setProperty("--kind", KIND_COLORS[p.kind] ?? KIND_COLORS.other);

  item.append(thumb(p), name, meta, kind);
  if (p.body) {
    const desc = el("p", "f-desc");
    setHighlighted(desc, snippet(p.body, terms), terms);
    item.append(desc);
  }

  const actions = el("div", "f-actions");
  actions.append(likeButton(p), favButton(p));
  const open = openLink(p);
  if (open) actions.append(open);
  const badge = newBadge(p);
  if (badge) item.append(badge);
  item.append(actions);
  return item;
}

function listRow(p, terms) {
  const c = info(p);
  const tr = el("tr", "f-row");
  tr.dataset.id = p.id;
  tr.tabIndex = 0;                                    // Enter opens it
  tr.title = "Open post";
  if (state.selectedId === p.id) tr.classList.add("selected");

  const nameCell = el("td", "c-title");
  const icon = el("span", "f-row-icon");
  icon.innerHTML = fileIcon(p.kind);
  const title = el("span", "f-row-title");
  setHighlighted(title, p.title, terms);
  nameCell.append(icon, title);
  const badge = newBadge(p);
  if (badge) nameCell.append(badge);
  const open = openLink(p);
  if (open) nameCell.append(open);

  const author = el("td", "c-author");
  setHighlighted(author, p.author, terms);
  const kind = el("td", "c-kind", kindLabel(p.kind));
  const date = el("td", "c-date", fmtDateTime(c.time));
  const likes = el("td", "c-likes");
  likes.append(likeButton(p));
  const fav = el("td", "c-fav");
  fav.append(favButton(p));

  tr.append(nameCell, author, kind, date, likes, fav);
  return tr;
}

const COLUMNS = [
  { key: "title", label: "Title", cls: "c-title" },
  { key: "author", label: "Author", cls: "c-author" },
  { key: "kind", label: "Category", cls: "c-kind" },
  { key: "date", label: "Date", cls: "c-date" },
  { key: "likes", label: "Likes", cls: "c-likes" },
];

function listTable(list, terms) {
  const table = el("table", "f-table");
  const thead = el("thead");
  const hr = el("tr");
  for (const col of COLUMNS) {
    const th = el("th", col.cls);
    th.scope = "col";
    const active = state.sort.key === col.key;
    th.setAttribute("aria-sort", active ? (state.sort.dir === "asc" ? "ascending" : "descending") : "none");
    const b = el("button", "f-sort" + (active ? " active" : ""), col.label);
    b.type = "button";
    b.dataset.sort = col.key;
    if (active) b.append(el("span", "f-sort-arrow", state.sort.dir === "asc" ? "▲" : "▼"));
    th.append(b);
    hr.append(th);
  }
  const favTh = el("th", "c-fav");
  favTh.append(el("span", "sr-only", "Favorite"));
  hr.append(favTh);
  thead.append(hr);
  const tbody = el("tbody");
  for (const p of list) tbody.append(listRow(p, terms));
  table.append(thead, tbody);
  return table;
}

function emptyState({ terms }) {
  const box = el("div", "f-empty");
  const icon = el("span", "f-empty-icon");
  icon.innerHTML = GLYPHS.search;
  box.append(icon);

  if (status.state === "loading") { box.append(el("h3", null, "Loading posts…")); return box; }
  if (status.state === "error") {
    box.append(el("h3", null, "Couldn't show posts"), el("p", null, status.message));
    return box;
  }

  const filtered = activeFilterCount() > 0;
  let heading = "No posts match";
  let text = "Try a different search or remove a filter.";
  if (terms.length && !filtered) heading = `No results for “${state.query.trim()}”`;
  if (!terms.length && !filtered) {
    if (state.scope === "favorites") { heading = "No favorites yet"; text = "Click the ☆ on any post to keep it here. Favorites are saved in this browser."; icon.innerHTML = GLYPHS.star; }
    else if (state.scope === "popular") { heading = "No liked posts yet"; text = "Posts show up here once someone likes them."; }
    else { heading = "No posts yet"; text = "Be the first — open New Post."; }
  }
  box.append(el("h3", null, heading), el("p", null, text));

  const actions = el("div", "f-empty-actions");
  if (terms.length) actions.append(actionButton("Clear search", () => setQuery("")));
  if (filtered) actions.append(actionButton("Clear filters", clearFilters));
  if (state.scope !== "all") actions.append(actionButton("Show all posts", () => setScope("all")));
  if (actions.childElementCount) box.append(actions);
  return box;
}

function actionButton(label, fn) {
  const b = el("button", "f-btn", label);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

// ---------- Rendering ----------
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; render(); });
}

function render() {
  const { list, baseCount, terms } = compute();

  // Remember which button had focus so a redraw doesn't lose it.
  const focused = document.activeElement;
  const refocus = els.content.contains(focused) && focused.dataset.action
    ? `[data-action="${focused.dataset.action}"][data-id="${CSS.escape(focused.dataset.id)}"]` : null;

  els.content.classList.toggle("is-list", state.view === "list");
  els.content.replaceChildren();
  if (list.length === 0) {
    els.content.append(emptyState({ terms }));
  } else {
    const shown = list.slice(0, state.limit);
    if (state.view === "grid") {
      const grid = el("div", "f-grid");
      grid.setAttribute("role", "list");
      for (const p of shown) grid.append(gridItem(p, terms));
      els.content.append(grid);
    } else {
      els.content.append(listTable(shown, terms));
    }
    if (list.length > shown.length) {
      const more = actionButton(`Show more (${list.length - shown.length} more)`, () => { state.limit += PAGE; render(); });
      more.classList.add("f-more");
      els.content.append(more);
      moreObserver.observe(more);
    }
  }
  if (refocus) els.content.querySelector(refocus)?.focus();

  // Count
  const total = posts.size;
  const narrowed = terms.length || activeFilterCount() || state.scope !== "all";
  els.count.textContent = status.state !== "ready" ? ""
    : narrowed ? `${list.length} of ${plural(baseCount, "post")}` : plural(total, "post");

  renderSidebar();
  renderChips();
  renderToolbar();
}

// Auto-load the next page when "Show more" scrolls into view (set up in initFinder).
let moreObserver;

function sidebarButton({ label, glyphHTML, count, active, onClick, hint, color }) {
  const li = el("li");
  const b = el("button", "f-side" + (active ? " active" : ""));
  b.type = "button";
  if (active) b.setAttribute("aria-current", "true");
  if (hint) b.title = hint;
  const icon = el("span", "f-side-icon");
  if (glyphHTML) icon.innerHTML = glyphHTML;
  if (color) { icon.classList.add("dot"); icon.style.setProperty("--kind", color); }
  b.append(icon, el("span", "f-side-label", label), el("span", "f-side-count", String(count)));
  b.addEventListener("click", onClick);
  li.append(b);
  return li;
}

function renderSidebar() {
  const singleKind = state.scope === "all" && state.kinds.size === 1 ? [...state.kinds][0] : null;
  els.library.replaceChildren(...SCOPES.map((s) => sidebarButton({
    label: s.label,
    glyphHTML: GLYPHS[s.glyph],
    count: scopeList(s.id).length,
    active: state.scope === s.id && !singleKind,
    hint: s.hint,
    onClick: () => { if (s.id === "all") state.kinds.clear(); setScope(s.id); },
  })));

  const counts = {};
  for (const p of posts.values()) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
  els.categories.replaceChildren(...KINDS.map((k) => sidebarButton({
    label: k.label,
    color: KIND_COLORS[k.value],
    count: counts[k.value] ?? 0,
    active: singleKind === k.value,
    onClick: () => { state.kinds = new Set([k.value]); setScope("all"); },
  })));
}

function chip(label, onRemove) {
  const b = el("button", "f-chip");
  b.type = "button";
  b.setAttribute("aria-label", `Remove filter: ${label}`);
  b.append(el("span", null, label), el("span", "f-chip-x", "×"));
  b.addEventListener("click", onRemove);
  return b;
}

function renderChips() {
  const chips = [];
  if (state.query.trim()) chips.push(chip(`Search: “${state.query.trim()}”`, () => setQuery("")));
  for (const k of state.kinds) chips.push(chip(`Category: ${kindLabel(k)}`, () => { state.kinds.delete(k); changed(); }));
  for (const a of state.authors) chips.push(chip(`Author: ${authorName(a)}`, () => { state.authors.delete(a); changed(); }));
  if (state.date !== "all") chips.push(chip(`Date: ${DATES.find((d) => d.id === state.date).label}`, () => { state.date = "all"; changed(); }));
  if (state.popularity !== "any") chips.push(chip(`Popularity: ${POPULARITY.find((d) => d.id === state.popularity).label}`, () => { state.popularity = "any"; changed(); }));
  for (const t of state.types) chips.push(chip(`Type: ${TYPES.find((d) => d.id === t).label}`, () => { state.types.delete(t); changed(); }));

  els.chips.hidden = chips.length === 0;
  if (chips.length) {
    const clear = el("button", "f-clear-all", "Clear All");
    clear.type = "button";
    clear.addEventListener("click", () => { clearFilters(); setQuery(""); });
    els.chips.replaceChildren(...chips, clear);
  } else {
    els.chips.replaceChildren();
  }
}

function renderToolbar() {
  for (const b of els.viewButtons) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
  els.sort.value = `${state.sort.key}:${state.sort.dir}`;
  const n = activeFilterCount();
  els.filterBadge.hidden = n === 0;
  els.filterBadge.textContent = String(n);
  els.filterBtn.classList.toggle("has-filters", n > 0);
  els.searchClear.hidden = !state.query;
  if (!els.filters.hidden) renderFilterPanel();
}

// ---------- Filter panel ----------
function authorList() {
  const map = new Map();   // key -> { name, count }
  for (const p of posts.values()) {
    const key = info(p).authorKey;
    if (!key) continue;
    const entry = map.get(key) ?? { name: String(p.author).trim(), count: 0 };
    entry.count++;
    map.set(key, entry);
  }
  return [...map.entries()].sort((a, b) => collator.compare(a[1].name, b[1].name));
}
function authorName(key) {
  for (const p of posts.values()) if (info(p).authorKey === key) return String(p.author).trim();
  return key;
}

// Rebuilt only when the data changes (e.g. a new contributor); otherwise the
// existing checkboxes are just synced, so keyboard focus is never lost.
let panelBuiltFor = null;
function renderFilterPanel() {
  const signature = JSON.stringify(authorList().map(([key, a]) => [key, a.count]));
  if (panelBuiltFor === signature) return syncFilterPanel();
  panelBuiltFor = signature;

  const section = (title, body) => {
    const fs = el("fieldset", "f-fieldset");
    fs.append(el("legend", null, title), body);
    return fs;
  };
  const checkbox = (name, value, label, checked, onChange, extra) => {
    const lab = el("label", "f-check");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = name;
    input.value = value;
    input.checked = checked;
    input.addEventListener("change", () => onChange(input.checked));
    lab.append(input, el("span", null, label));
    if (extra) lab.append(el("span", "f-check-count", extra));
    return lab;
  };
  const radio = (name, value, label, checked, onChange, hint) => {
    const lab = el("label", "f-check");
    if (hint) lab.title = hint;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = value;
    input.checked = checked;
    input.addEventListener("change", () => input.checked && onChange());
    lab.append(input, el("span", null, label));
    return lab;
  };
  const toggleIn = (set, value) => (on) => { if (on) set.add(value); else set.delete(value); changed(); };

  const kinds = el("div", "f-options");
  for (const k of KINDS) kinds.append(checkbox("kind", k.value, k.label, state.kinds.has(k.value), toggleIn(state.kinds, k.value)));

  const authors = el("div", "f-options f-authors");
  const list = authorList();
  if (!list.length) authors.append(el("p", "f-muted", "No contributors yet."));
  for (const [key, { name, count }] of list) {
    authors.append(checkbox("author", key, name, state.authors.has(key), toggleIn(state.authors, key), String(count)));
  }

  const dates = el("div", "f-options");
  for (const d of DATES) dates.append(radio("date", d.id, d.label, state.date === d.id, () => { state.date = d.id; changed(); }, d.hint));

  const pop = el("div", "f-options");
  for (const d of POPULARITY) pop.append(radio("popularity", d.id, d.label, state.popularity === d.id, () => { state.popularity = d.id; changed(); }));

  const types = el("div", "f-options");
  for (const t of TYPES) types.append(checkbox("type", t.id, t.label, state.types.has(t.id), toggleIn(state.types, t.id)));

  const footer = el("div", "f-filter-footer");
  footer.append(actionButton("Clear All", () => { clearFilters(); setQuery(""); }));
  const done = actionButton("Done", () => toggleFilters(false));
  done.classList.add("primary");
  footer.append(done);

  els.filters.replaceChildren(
    el("h3", "f-filter-title", "Filters"),
    el("div", "f-filter-grid"),
    footer,
  );
  els.filters.querySelector(".f-filter-grid").append(
    section("Category", kinds),
    section("Date", dates),
    section("Popularity", pop),
    section("Content type", types),
    section("Author", authors),
  );
}

function toggleFilters(open = els.filters.hidden) {
  els.filters.hidden = !open;
  els.filterBtn.setAttribute("aria-expanded", String(open));
  if (open) {
    panelBuiltFor = null;
    renderFilterPanel();
    els.filters.querySelector("input")?.focus();
  }
}

function syncFilterPanel() {
  for (const input of els.filters.querySelectorAll("input")) {
    const v = input.value;
    input.checked = {
      kind: () => state.kinds.has(v),
      author: () => state.authors.has(v),
      type: () => state.types.has(v),
      date: () => state.date === v,
      popularity: () => state.popularity === v,
    }[input.name]();
  }
}

// ---------- State changes ----------
function changed() {
  state.limit = PAGE;
  scheduleRender();
}
function setScope(scope) {
  state.scope = scope;
  els.content.scrollTop = 0;
  changed();
}
function setQuery(q) {
  state.query = q;
  if (els.search.value !== q) els.search.value = q;
  els.content.scrollTop = 0;
  changed();
}
function clearFilters() {
  state.kinds.clear();
  state.authors.clear();
  state.types.clear();
  state.date = "all";
  state.popularity = "any";
  changed();
}
function setSort(key, dir) {
  state.sort = { key, dir: dir ?? DEFAULT_DIR[key] };
  changed();
}
function setView(view) {
  state.view = view;
  writePref("showcase-finder-view", view);
  changed();
}

// Used by Settings (the same preference as Finder's grid/list buttons).
export function getFinderView() { return state.view; }
export function setFinderView(view) {
  if (view !== "grid" && view !== "list") return;
  setView(view);
}

// Find the post id from a data-id string (ids are numbers in this database).
function idFrom(str) {
  const n = Number(str);
  return posts.has(n) ? n : str;
}

// Select an item and open its post in its own window (or focus that window).
function openItem(item) {
  const id = idFrom(item.dataset.id);
  if (id !== state.selectedId) {
    state.selectedId = id;
    els.content.querySelectorAll(".selected").forEach((n) => n.classList.remove("selected"));
    item.classList.add("selected");
  }
  openPostWindow(id);
}

/** Open Finder showing one category or sidebar section (used by Photos, notifications). */
export function showInFinder({ kind, scope = "all" } = {}) {
  const win = wm.get("finder");
  if (win?.open) wm.open("finder"); else launchApp("finder");
  state.kinds = new Set(kind ? [kind] : []);
  setScope(scope);
}

/** Open Finder (if needed) and put the cursor in its search box. */
export function focusFinderSearch() {
  const win = wm.get("finder");
  if (win?.open) wm.open("finder"); else launchApp("finder");
  els.search.focus();
  els.search.select();
}

// ---------- Start ----------
export function initFinder({ onLike: likeHandler }) {
  onLike = likeHandler;
  els = {
    library: $("finder-library"),
    categories: $("finder-categories"),
    content: $("finder-content"),
    count: $("finder-count"),
    chips: $("finder-chips"),
    search: $("finder-search"),
    searchClear: $("finder-search-clear"),
    sort: $("finder-sort"),
    filterBtn: $("finder-filter-btn"),
    filterBadge: $("finder-filter-badge"),
    filters: $("finder-filters"),
    viewButtons: [...document.querySelectorAll("#win-finder [data-view]")],
  };

  moreObserver = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { moreObserver.disconnect(); state.limit += PAGE; scheduleRender(); }
  }, { root: els.content, rootMargin: "300px" });

  // Toolbar glyphs (fixed strings)
  document.querySelector("#win-finder .f-search-glyph").innerHTML = GLYPHS.search;
  document.querySelector('#win-finder [data-view="grid"]').innerHTML = GLYPHS.grid;
  document.querySelector('#win-finder [data-view="list"]').innerHTML = GLYPHS.list;
  els.filterBtn.querySelector(".f-filter-glyph").innerHTML = GLYPHS.filter;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  document.querySelector("#win-finder .f-kbd").textContent = isMac ? "⌘K" : "Ctrl K";

  // Sort menu
  els.sort.replaceChildren(...Object.entries(SORT_LABELS).map(([value, label]) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    return o;
  }));
  els.sort.addEventListener("change", () => { const [key, dir] = els.sort.value.split(":"); setSort(key, dir); });

  // Search: live as you type
  els.search.addEventListener("input", () => setQuery(els.search.value));
  els.search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && els.search.value) { e.preventDefault(); e.stopPropagation(); setQuery(""); }
  });
  els.searchClear.addEventListener("click", () => { setQuery(""); els.search.focus(); });

  for (const b of els.viewButtons) b.addEventListener("click", () => setView(b.dataset.view));

  els.filterBtn.addEventListener("click", () => toggleFilters());
  document.addEventListener("pointerdown", (e) => {
    if (!els.filters.hidden && !els.filters.contains(e.target) && !els.filterBtn.contains(e.target)) toggleFilters(false);
  });
  els.filters.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { toggleFilters(false); els.filterBtn.focus(); }
  });

  // One click handler for every item (event delegation).
  els.content.addEventListener("click", (e) => {
    const sortBtn = e.target.closest("[data-sort]");
    if (sortBtn) {
      const key = sortBtn.dataset.sort;
      const dir = state.sort.key === key ? (state.sort.dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[key];
      return setSort(key, dir);
    }
    const action = e.target.closest("[data-action]");
    if (action) {
      const id = idFrom(action.dataset.id);
      if (action.dataset.action === "like") onLike(id, action);
      if (action.dataset.action === "fav") toggleFavorite(id);
      return;
    }
    if (e.target.closest("a")) return;
    const item = e.target.closest("[data-id]");
    if (!item) return;
    openItem(item);
  });
  // Keyboard: Enter / Space on a focused item opens it.
  els.content.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-id].f-item, tr[data-id]")) {
      e.preventDefault();
      openItem(e.target);
    }
  });

  // Cmd/Ctrl + K anywhere: jump to Finder search.
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      focusFinderSearch();
    }
  });

  // Redraw when posts change; give brand-new posts a "New" badge for a minute.
  onPostsChange((change) => {
    if (change.added) {
      freshUntil.set(change.id, Date.now() + NEW_BADGE_MS);
      setTimeout(scheduleRender, NEW_BADGE_MS + 50);
    }
    if (change.type === "reset" || change.type === "remove") panelBuiltFor = null;
    scheduleRender();
  });
  onFavoritesChange(scheduleRender);   // stars toggled in post windows / Favorites app

  render();
}
