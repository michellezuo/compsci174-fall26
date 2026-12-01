// =====================================================================
// CONTRIBUTORS — who has posted, built only from the shared posts.
//
// IMPORTANT LIMITATION: posts only record the first name someone typed.
// There are no accounts, so "Maya" on two posts may be two different
// people. We group posts by the typed name (ignoring capital letters and
// extra spaces) and always call it "posts signed …", never a verified
// person. Where we *can* tell something more, we say so:
//   • different spellings that were grouped together are listed, and
//   • posts published from THIS browser (it holds their edit key) are
//     marked as yours.
// No photos, bios or other personal details are invented — avatars are
// just initials on a neutral color.
// =====================================================================
import { posts, status, onPostsChange } from "./store.js";
import { registerApp, wm } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { getEditKey } from "./ownership.js";
import { fileIcon, ICONS, GLYPHS, KIND_COLORS } from "./icons.js";
import { el, button, KINDS, kindLabel, fmtDate, plural, byNewest, timeOf, avatar, emptyState } from "./ui.js";

const IDENTITY_NOTE = "Grouped by the name typed on each post. Names aren't verified — two people who use the same name appear together.";

// "  Maya " and "maya" → "maya". Accents are kept (José ≠ Jose).
const nameKey = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

function buildGroups() {
  const groups = new Map();
  for (const p of posts.values()) {
    const key = nameKey(p.author);
    if (!key) continue;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { key, spellings: new Map(), posts: [] });
    const spelled = String(p.author).trim().replace(/\s+/g, " ");
    g.spellings.set(spelled, (g.spellings.get(spelled) ?? 0) + 1);
    g.posts.push(p);
  }
  for (const g of groups.values()) {
    g.posts.sort(byNewest);
    // Show the most used spelling (ties: the most recent one).
    g.name = [...g.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0];
    g.kinds = new Map();
    for (const p of g.posts) g.kinds.set(p.kind, (g.kinds.get(p.kind) ?? 0) + 1);
    g.latest = g.posts[0];
    g.mine = g.posts.filter((p) => getEditKey(p.id)).length;
  }
  return groups;
}

function kindDots(kinds) {
  const wrap = el("span", "ct-kinds");
  for (const [value, label] of KINDS) {
    if (!kinds.has(value)) continue;
    const dot = el("span", "ct-kind");
    dot.innerHTML = fileIcon(value);          // fixed icon by category
    dot.title = `${label}: ${kinds.get(value)}`;
    dot.setAttribute("aria-label", `${label} (${kinds.get(value)})`);
    wrap.append(dot);
  }
  return wrap;
}

// ---------- The Contributors window ----------
const listState = { query: "", sort: "recent" };
let listRoot = null;

function buildList() {
  const root = el("div", "ct");
  const toolbar = el("div", "app-toolbar");
  const search = document.createElement("input");
  search.type = "search";
  search.className = "app-search";
  search.placeholder = "Filter names";
  search.setAttribute("aria-label", "Filter contributors by name");
  search.value = listState.query;
  const sort = document.createElement("select");
  sort.className = "app-select";
  sort.setAttribute("aria-label", "Sort contributors");
  for (const [v, label] of [["recent", "Most recent"], ["count", "Most posts"], ["name", "Name A → Z"]]) {
    const o = el("option", null, label);
    o.value = v;
    sort.append(o);
  }
  sort.value = listState.sort;
  const count = el("span", "app-count");
  toolbar.append(search, sort, count);

  const note = el("p", "app-note", IDENTITY_NOTE);
  const body = el("div", "app-body ct-body");
  root.append(toolbar, note, body);

  search.addEventListener("input", () => { listState.query = search.value; renderList(); });
  sort.addEventListener("change", () => { listState.sort = sort.value; renderList(); });
  body.addEventListener("click", (e) => {
    const card = e.target.closest("[data-key]");
    if (card) openProfile(card.dataset.key);
  });

  listRoot = { root, body, count };
  renderList();
  return root;
}

function renderList() {
  if (!listRoot) return;
  const { body, count } = listRoot;
  if (status.state !== "ready") {
    count.textContent = "";
    body.replaceChildren(emptyState({ iconHTML: ICONS.contributors, heading: status.state === "error" ? "Couldn't load posts" : "Loading contributors…", text: status.message || "" }));
    return;
  }
  const all = [...buildGroups().values()];
  const q = nameKey(listState.query);
  const groups = all.filter((g) => !q || g.key.includes(q) || [...g.spellings.keys()].some((s) => s.toLowerCase().includes(q)));
  const sorters = {
    recent: (a, b) => byNewest(a.latest, b.latest),
    count: (a, b) => b.posts.length - a.posts.length || byNewest(a.latest, b.latest),
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  };
  groups.sort(sorters[listState.sort]);
  count.textContent = q ? `${groups.length} of ${plural(all.length, "name")}` : plural(all.length, "name");

  if (!all.length) {
    body.replaceChildren(emptyState({ iconHTML: ICONS.contributors, heading: "No contributors yet", text: "Once people post to the wall, they'll show up here." }));
    return;
  }
  if (!groups.length) {
    body.replaceChildren(emptyState({ iconHTML: GLYPHS.search, heading: `No names match “${listState.query.trim()}”`, text: "Try a different spelling." }));
    return;
  }

  const grid = el("div", "ct-grid");
  grid.setAttribute("role", "list");
  for (const g of groups) {
    const card = button("ct-card");
    card.dataset.key = g.key;
    card.setAttribute("role", "listitem");
    card.setAttribute("aria-label", `${g.name}: ${plural(g.posts.length, "post")}. Open profile.`);
    const text = el("span", "ct-text");
    const name = el("span", "ct-name", g.name);
    const meta = el("span", "ct-meta", plural(g.posts.length, "post"));
    if (g.spellings.size > 1) meta.append(" · ", el("span", "ct-variants", `${g.spellings.size} spellings`));
    if (g.mine) meta.append(" · ", el("span", "ct-mine", "includes yours"));
    const latest = el("span", "ct-latest");
    latest.append("Latest: ", el("span", "ct-latest-title", g.latest.title ?? "Untitled"), ` · ${fmtDate(timeOf(g.latest))}`);
    text.append(name, meta, kindDots(g.kinds), latest);
    card.append(avatar(g.name, g.key), text);
    grid.append(card);
  }
  body.replaceChildren(grid);
}

// ---------- Profile windows (one per name) ----------
const profiles = new Map();   // key -> { root }

export function openProfile(key) {
  const winId = `contributor:${key}`;
  if (wm.get(winId)) { wm.open(winId); wm.focusContent(winId); return; }
  const g = buildGroups().get(key);
  const root = el("div", "ct-profile");
  profiles.set(key, { root });
  renderProfile(key);
  wm.open(winId, { appId: "contributors", title: g?.name ?? key, content: root, className: "app-scroll", rect: { width: 560, height: 600 } });
  wm.focusContent(winId);
}

function postRow(p) {
  const row = button("ct-post");
  row.dataset.postId = p.id;
  const icon = el("span", "ct-post-icon");
  icon.innerHTML = fileIcon(p.kind);
  const text = el("span", "ct-post-text");
  const kind = el("span", "ct-post-kind", kindLabel(p.kind));
  kind.style.setProperty("--kind", KIND_COLORS[p.kind] ?? KIND_COLORS.other);
  text.append(el("span", "ct-post-title", p.title ?? "Untitled"), kind);
  const date = el("span", "ct-post-date", fmtDate(timeOf(p)));
  const likes = el("span", "ct-post-likes", `♥ ${p.likes ?? 0}`);
  likes.setAttribute("aria-label", plural(p.likes ?? 0, "like"));
  row.append(icon, text, date, likes);
  row.setAttribute("aria-label", `Open “${p.title}”`);
  return row;
}

function renderProfile(key) {
  const entry = profiles.get(key);
  if (!entry) return;
  const g = buildGroups().get(key);
  const { root } = entry;
  const win = wm.get(`contributor:${key}`);
  root.replaceChildren();

  if (!g) {
    root.append(emptyState({ iconHTML: ICONS.contributors, heading: "No posts with this name right now", text: "Posts signed with this name are no longer on the wall." }));
    return;
  }
  if (win) win.el.querySelector(".title").textContent = g.name;

  const header = el("header", "ct-head");
  const info = el("div", "ct-head-text");
  info.append(el("h1", "ct-head-name", g.name));
  const oldest = g.posts[g.posts.length - 1];
  info.append(el("p", "ct-head-meta",
    `${plural(g.posts.length, "post")} · latest ${fmtDate(timeOf(g.latest))}` +
    (g.posts.length > 1 ? ` · first ${fmtDate(timeOf(oldest))}` : "")));
  header.append(avatar(g.name, g.key, "large"), info);
  root.append(header);

  // What we can and can't tell about this name.
  const facts = el("div", "ct-facts");
  facts.append(el("p", "app-note", IDENTITY_NOTE));
  if (g.spellings.size > 1) {
    facts.append(el("p", "ct-fact", `Signed as: ${[...g.spellings.keys()].join(", ")}`));
  }
  if (g.mine) {
    facts.append(el("p", "ct-fact mine", `${plural(g.mine, "post")} here ${g.mine === 1 ? "was" : "were"} published from this browser (you hold the edit key).`));
  }
  root.append(facts);

  // Categories
  const cats = el("section", "ct-section");
  cats.append(el("h2", null, "Categories"));
  const chips = el("div", "ct-chips");
  for (const [value, label] of KINDS) {
    if (!g.kinds.has(value)) continue;
    const chip = el("span", "ct-chip");
    chip.style.setProperty("--kind", KIND_COLORS[value]);
    chip.append(el("span", "ct-chip-dot"), `${label} · ${g.kinds.get(value)}`);
    chips.append(chip);
  }
  cats.append(chips);
  root.append(cats);

  // Most recent (up to 3), then everything
  const recent = el("section", "ct-section");
  recent.append(el("h2", null, "Most recent"));
  const recentList = el("div", "ct-posts");
  for (const p of g.posts.slice(0, 3)) recentList.append(postRow(p));
  recent.append(recentList);
  root.append(recent);

  if (g.posts.length > 3) {
    const all = el("section", "ct-section");
    all.append(el("h2", null, `All posts (${g.posts.length})`));
    const list = el("div", "ct-posts");
    for (const p of g.posts) list.append(postRow(p));
    all.append(list);
    root.append(all);
  }
}

export function initContributors() {
  registerApp("contributors", {
    build: buildList,
    className: "app-scroll app-flush",
    rect: { width: 660, height: 540 },
  });

  // Post rows in profiles open the post window.
  document.addEventListener("click", (e) => {
    const row = e.target.closest(".ct-profile .ct-post[data-post-id]");
    if (!row) return;
    const raw = row.dataset.postId;
    openPostWindow(posts.has(Number(raw)) ? Number(raw) : raw);
  });

  // Realtime: new posts, edits, likes and deletions redraw open windows.
  onPostsChange(() => {
    if (listRoot?.root.isConnected) renderList();
    for (const key of [...profiles.keys()]) {
      if (!wm.get(`contributor:${key}`)) { profiles.delete(key); continue; }   // closed
      renderProfile(key);
    }
  });
}
