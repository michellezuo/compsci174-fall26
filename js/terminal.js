// =====================================================================
// TERMINAL — a pretend command line for exploring the wall.
//
// This is NOT a real terminal. Nothing typed here runs on anyone's
// computer: each command is just a name looked up in the COMMANDS table
// below, which reads the posts already loaded on this page (store.js) or
// opens a window. There is no eval, no shell, and no database writes.
// =====================================================================
import { posts, status } from "./store.js";
import { registerApp, wm } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { motionReduced } from "./prefs.js";
import { el, KINDS, kindLabel, plural, byNewest, timeOf, fmtDate } from "./ui.js";

const PROMPT = "guest@showcase ~ %";
const MAX_LIST = 20;
let term = null;         // { root, out, input, cursor }
const history = [];      // commands typed this visit
let historyIndex = 0;
let busy = Promise.resolve();

// ---------- Output ----------
// A line is a list of parts: plain strings, or { text, cls } / { text, postId }.
function lineNode(parts, cls) {
  const line = el("div", "term-line" + (cls ? ` ${cls}` : ""));
  for (const part of [].concat(parts)) {
    if (typeof part === "string") line.append(part);
    else if (part.postId !== undefined) {
      const b = el("button", "term-link", part.text);
      b.type = "button";
      b.dataset.postId = part.postId;
      b.title = "Open this post";
      line.append(b);
    } else line.append(el("span", part.cls ?? "", part.text));
  }
  return line;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Print lines one after another (a subtle "typing" feel); instant if the
// visitor prefers less motion. Timing is based on elapsed time, so if the
// browser slows timers (background tab) output catches up instead of stalling.
async function print(lines, cls) {
  const perLine = motionReduced() ? 0 : (lines.length > 12 ? 6 : 18);
  const start = performance.now();
  let shown = 0;
  while (shown < lines.length) {
    if (!term?.root.isConnected) return;
    const due = perLine ? Math.min(lines.length, Math.floor((performance.now() - start) / perLine) + 1) : lines.length;
    for (; shown < due; shown++) term.out.append(lineNode(lines[shown], cls));
    term.out.scrollTop = term.out.scrollHeight;
    if (shown < lines.length) await sleep(perLine);
  }
}

// Type one line character by character (used for the welcome banner).
async function typeLine(text, cls) {
  if (motionReduced()) return print([[text]], cls);
  const line = lineNode([""], cls);
  term.out.append(line);
  const chars = [...text];
  const start = performance.now();
  while (line.textContent.length < text.length) {
    if (!term?.root.isConnected) return;
    const due = Math.min(chars.length, Math.floor((performance.now() - start) / 14) + 1);
    line.textContent = chars.slice(0, due).join("");
    if (due < chars.length) await sleep(14);
  }
}

// ---------- Helpers over the loaded posts ----------
const all = () => [...posts.values()];
const authorOf = (p) => String(p.author ?? "").trim() || "Anonymous";
const short = (s, n = 42) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function postLine(p) {
  return [{ text: `#${p.id}`, postId: p.id }, "  ", { text: short(p.title), cls: "term-strong" },
          { text: `  — ${authorOf(p)} · ${kindLabel(p.kind)} · ♥${p.likes ?? 0}`, cls: "term-dim" }];
}

function countArg(arg, fallback = 5) {
  const n = parseInt(arg, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_LIST) : fallback;
}

function needPosts() {
  if (status.state === "ready") return null;
  return [[{ text: status.state === "error" ? `Couldn't load posts: ${status.message}` : "Posts are still loading — try again in a moment.", cls: "term-err" }]];
}

// ---------- Commands ----------
const COMMANDS = {
  help: {
    usage: "help",
    about: "Show this list",
    run: () => [
      ["Commands (this is a pretend terminal — it only reads the class wall):"],
      ...Object.entries(COMMANDS).map(([name, c]) => [{ text: c.usage.padEnd(18), cls: "term-cmd" }, { text: c.about, cls: "term-dim" }]),
      [{ text: "Tip: ↑/↓ for history, Tab to complete, click a #number to open a post.", cls: "term-dim" }],
    ],
  },
  ls: {
    usage: "ls [category]",
    about: "List categories, or the posts in one",
    run: (args) => {
      const wait = needPosts(); if (wait) return wait;
      if (!args[0]) {
        const counts = Object.fromEntries(KINDS.map(([v]) => [v, 0]));
        for (const p of all()) if (p.kind in counts) counts[p.kind]++;
        return [
          ...KINDS.map(([v, label]) => [{ text: `${v}/`.padEnd(10), cls: "term-dir" }, { text: `${String(counts[v]).padStart(3)}  ${label}`, cls: "term-dim" }]),
          [{ text: "Try: ls image", cls: "term-dim" }],
        ];
      }
      const want = norm(args.join(" ")).replace(/\/$/, "");
      const kind = KINDS.find(([v, label]) => v === want || norm(label) === want || norm(label).startsWith(want));
      if (!kind) return [[{ text: `ls: no category “${args.join(" ")}”. Categories: ${KINDS.map(([v]) => v).join(", ")}`, cls: "term-err" }]];
      const list = all().filter((p) => p.kind === kind[0]).sort(byNewest);
      if (!list.length) return [[{ text: `${kind[1]}: no posts yet.`, cls: "term-dim" }]];
      return [[`${kind[1]} — ${plural(list.length, "post")}:`], ...list.slice(0, MAX_LIST).map(postLine),
              ...(list.length > MAX_LIST ? [[{ text: `…and ${list.length - MAX_LIST} more (see Finder)`, cls: "term-dim" }]] : [])];
    },
  },
  posts: {
    usage: "posts",
    about: "How many posts are on the wall",
    run: () => {
      const wait = needPosts(); if (wait) return wait;
      const list = all();
      const names = new Set(list.map((p) => authorOf(p).toLowerCase().replace(/\s+/g, " ")));
      const likes = list.reduce((s, p) => s + (p.likes ?? 0), 0);
      const counts = KINDS.map(([v, label]) => `${label} ${list.filter((p) => p.kind === v).length}`);
      return [
        [{ text: plural(list.length, "post"), cls: "term-strong" }, ` from ${plural(names.size, "contributor name")} · ${plural(likes, "like")} in total`],
        [{ text: counts.join(" · "), cls: "term-dim" }],
      ];
    },
  },
  recent: {
    usage: "recent [n]",
    about: "The newest posts (default 5)",
    run: (args) => {
      const wait = needPosts(); if (wait) return wait;
      const list = all().sort(byNewest).slice(0, countArg(args[0]));
      if (!list.length) return [[{ text: "No posts yet.", cls: "term-dim" }]];
      return list.map((p) => [...postLine(p), { text: `  ${fmtDate(timeOf(p))}`, cls: "term-dim" }]);
    },
  },
  popular: {
    usage: "popular [n]",
    about: "The most liked posts (default 5)",
    run: (args) => {
      const wait = needPosts(); if (wait) return wait;
      const list = all().filter((p) => (p.likes ?? 0) > 0)
        .sort((a, b) => b.likes - a.likes || byNewest(a, b)).slice(0, countArg(args[0]));
      if (!list.length) return [[{ text: "No posts have likes yet — be the first to ♥ one!", cls: "term-dim" }]];
      return list.map(postLine);
    },
  },
  search: {
    usage: "search <words>",
    about: "Search titles, text, names and categories",
    run: (args) => {
      const wait = needPosts(); if (wait) return wait;
      const terms = norm(args.join(" ")).split(/\s+/).filter(Boolean);
      if (!terms.length) return [[{ text: "usage: search <words>   e.g. search duke", cls: "term-err" }]];
      const hits = all().filter((p) => {
        const hay = norm([p.title, p.body, p.author, p.kind, kindLabel(p.kind)].join(" "));
        return terms.every((t) => hay.includes(t));
      }).sort(byNewest);
      if (!hits.length) return [[{ text: `No posts match “${args.join(" ")}”.`, cls: "term-dim" }]];
      return [[`${hits.length} ${hits.length === 1 ? "match" : "matches"}:`], ...hits.slice(0, 10).map(postLine),
              ...(hits.length > 10 ? [[{ text: `…and ${hits.length - 10} more. Press ⌘K / Ctrl K to search in Finder.`, cls: "term-dim" }]] : [])];
    },
  },
  open: {
    usage: "open <post id>",
    about: "Open a post in its own window",
    run: (args) => {
      const raw = String(args[0] ?? "").replace(/^#/, "");
      if (!raw) return [[{ text: "usage: open <post id>   e.g. open 24  (ids are shown as #24)", cls: "term-err" }]];
      const id = /^\d+$/.test(raw) ? Number(raw) : raw;
      const p = posts.get(id);
      if (!p) return [[{ text: `open: no post with id ${raw}. Try “recent” to see some ids.`, cls: "term-err" }]];
      openPostWindow(id);
      return [[`Opening `, { text: `#${p.id}`, postId: p.id }, ` “${short(p.title)}”…`]];
    },
  },
  history: {
    usage: "history",
    about: "Commands you typed this visit",
    run: () => history.length
      ? history.map((h, i) => [{ text: String(i + 1).padStart(4) + "  ", cls: "term-dim" }, h])
      : [[{ text: "No commands yet.", cls: "term-dim" }]],
  },
  clear: {
    usage: "clear",
    about: "Clear the screen",
    run: () => { term.out.replaceChildren(); return []; },
  },
  whoami: {
    usage: "whoami",
    about: "Who you are here",
    run: () => [["guest — no account needed. This terminal can't see or touch your computer."]],
  },
  exit: {
    usage: "exit",
    about: "Close the Terminal",
    run: () => { setTimeout(() => wm.close("terminal"), 150); return [[{ text: "Bye!", cls: "term-dim" }]]; },
  },
};

async function runCommand(line) {
  const trimmed = line.trim();
  await print([[{ text: PROMPT, cls: "term-prompt" }, " ", trimmed]]);
  if (!trimmed) return;
  history.push(trimmed);
  if (history.length > 100) history.shift();
  historyIndex = history.length;

  const [name, ...args] = trimmed.split(/\s+/);
  const cmd = COMMANDS[name.toLowerCase()];
  if (!cmd) {
    await print([[{ text: `command not found: ${name}`, cls: "term-err" }, { text: "  — type “help” to see what you can do.", cls: "term-dim" }]]);
    return;
  }
  await print(cmd.run(args));
}

// ---------- Input line with a blinking block cursor ----------
function placeCursor() {
  const { input, cursor } = term;
  const pos = input.selectionStart ?? input.value.length;
  cursor.style.transform = `translateX(calc(${pos}ch - ${input.scrollLeft}px))`;
  cursor.textContent = input.value[pos] ?? " ";
  term.root.classList.add("typing");                    // solid while typing
  clearTimeout(term.typingTimer);
  term.typingTimer = setTimeout(() => term.root.classList.remove("typing"), 600);
}

function build() {
  const root = el("div", "term");
  const out = el("div", "term-out");
  out.setAttribute("role", "log");
  out.setAttribute("aria-live", "polite");
  out.setAttribute("aria-label", "Terminal output");
  const form = el("form", "term-input-line");
  const prompt = el("span", "term-prompt", PROMPT);
  const field = el("span", "term-field");
  const input = document.createElement("input");
  input.className = "term-input";
  input.dataset.autofocus = "";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("aria-label", "Type a command, then press Enter");
  const cursor = el("span", "term-cursor", " ");
  cursor.setAttribute("aria-hidden", "true");
  field.append(input, cursor);
  form.append(prompt, field);
  root.append(out, form);
  term = { root, out, input, cursor, typingTimer: null };

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value;
    input.value = "";
    placeCursor();
    busy = busy.then(() => runCommand(value));
  });
  input.addEventListener("input", placeCursor);
  input.addEventListener("keyup", placeCursor);
  input.addEventListener("click", placeCursor);
  input.addEventListener("scroll", placeCursor);
  input.addEventListener("focus", () => root.classList.add("focused"));
  input.addEventListener("blur", () => root.classList.remove("focused"));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      if (!history.length) return;
      historyIndex = Math.max(0, Math.min(history.length, historyIndex + (e.key === "ArrowUp" ? -1 : 1)));
      input.value = history[historyIndex] ?? "";
      requestAnimationFrame(() => { input.setSelectionRange(input.value.length, input.value.length); placeCursor(); });
    } else if (e.key === "Tab") {
      e.preventDefault();
      const word = input.value.trimStart();
      if (!word || word.includes(" ")) return;
      const matches = Object.keys(COMMANDS).filter((c) => c.startsWith(word.toLowerCase()));
      if (matches.length === 1) input.value = matches[0] + " ";
      else if (matches.length > 1) print([[{ text: matches.join("   "), cls: "term-dim" }]]);
      placeCursor();
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      out.replaceChildren();
    }
  });
  // Clicking anywhere (except a #id link or a text selection) focuses the prompt.
  root.addEventListener("click", (e) => {
    const link = e.target.closest(".term-link");
    if (link) { const raw = link.dataset.postId; openPostWindow(/^\d+$/.test(raw) ? Number(raw) : raw); return; }
    if (!String(getSelection())) input.focus();
  });

  // Welcome banner — starts once the window is on the page (after build() returns).
  busy = Promise.resolve().then(async () => {
    await typeLine("Showcase Terminal — a pretend command line for the class wall.", "term-strong");
    await print([[{ text: "Nothing here runs on your computer. Type “help” to begin.", cls: "term-dim" }], [""]]);
  });
  setTimeout(() => { input.focus(); placeCursor(); }, 50);
  return root;
}

export function initTerminal() {
  registerApp("terminal", { build, className: "term-body", rect: { width: 640, height: 420 } });
}
