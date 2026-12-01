// =====================================================================
// NEW POST — the public submission app. No account needed.
//
// Same database flow as before: create_post (with an edit key) when the
// editing migration exists, otherwise the original public insert.
// Extras here: counters, inline checks, category cards, link/image check,
// a preview, an auto-saved draft and a remembered first name — all kept in
// this browser only.
// =====================================================================
import { insertPost, createPostWithKey, isMissingFunction } from "./db.js";
import { generateEditKey, saveEditKey, markEditingAvailable } from "./ownership.js";
import * as store from "./store.js";
import { registerAction, notify, wm } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { safeLink, looksLikeImage } from "./render.js";
import { fileIcon, ICONS } from "./icons.js";
import { el, kindLabel, friendlyError } from "./ui.js";

const LIMITS = { author: 30, title: 100, body: 2000, link: 500 };
const DRAFT_KEY = "showcase-newpost-draft";
const NAME_KEY = "showcase-author";

const $ = (id) => document.getElementById(id);
let form, statusEl, publishBtn;
let publishing = false;       // one submission at a time
const touched = new Set();    // show a field's error only after you've left it (or pressed Publish)

// ---------- Small storage helpers (never break the form if storage is blocked) ----------
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { if (value == null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* ignore */ } };

// ---------- Reading & checking the form ----------
function values() {
  return {
    author: $("author").value.trim(),
    kind:   form.elements.kind.value,
    title:  $("title").value.trim(),
    body:   $("body").value.trim() || null,
    link:   $("link").value.trim() || null,
  };
}

function check(v) {
  const errors = {};
  if (!v.author) errors.author = "Please enter your first name.";
  else if (v.author.length > LIMITS.author) errors.author = `Keep your name under ${LIMITS.author} characters.`;
  if (!v.title) errors.title = "Give your post a title.";
  else if (v.title.length > LIMITS.title) errors.title = `Keep the title under ${LIMITS.title} characters.`;
  if ((v.body ?? "").length > LIMITS.body) errors.body = `Keep the text under ${LIMITS.body} characters.`;
  if (v.link) {
    let url = null;
    try { url = new URL(v.link); } catch { /* not a URL */ }
    if (v.link.length > LIMITS.link) errors.link = `Keep the link under ${LIMITS.link} characters.`;
    else if (url?.protocol === "http:") errors.link = "Use a secure link that starts with https:// (not http://).";
    else if (!safeLink(v.link) || !url.hostname.includes(".")) errors.link = "That doesn't look like a web address. It should start with https://";
  }
  return errors;
}

function showErrors(errors, all = false) {
  for (const name of ["author", "title", "body", "link"]) {
    const msg = (all || touched.has(name)) ? errors[name] : null;
    const box = $(`${name}-error`);
    box.textContent = msg ?? "";
    box.hidden = !msg;
    $(name).setAttribute("aria-invalid", String(!!msg));
  }
}

function updateCounters() {
  for (const name of ["author", "title", "body"]) {
    const n = $(name).value.length;
    const c = $(`${name}-count`);
    c.textContent = `${n} / ${LIMITS[name]}`;
    c.classList.toggle("near", n >= LIMITS[name] * 0.9);
  }
}

// Link hints + image preview (only real https image files are previewed).
function updateLinkPreview() {
  const box = $("np-link-preview");
  const hint = $("link-hint");
  const raw = $("link").value.trim();
  const href = raw ? safeLink(raw) : null;
  const isImage = !!href && looksLikeImage(href);
  const kind = form.elements.kind.value;

  hint.textContent = !raw ? "Optional. Must start with https://"
    : !href ? ""
    : isImage && kind !== "image" ? "This looks like a picture. Choose the Image category to show it as one."
    : !isImage && kind === "image" ? "This will show as a link, not a picture. Pictures need a direct image link (ending in .png, .jpg, .gif, .webp or .svg)."
    : isImage ? "This picture will appear on your post." : "This will appear as a link on your post.";

  const showImg = isImage && kind === "image";
  if (!showImg) { box.hidden = true; box.replaceChildren(); box.dataset.src = ""; return; }
  if (box.dataset.src === href) return;          // already showing it
  box.dataset.src = href;
  box.hidden = false;
  const img = document.createElement("img");
  img.alt = "Preview of the linked image";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("error", () => {
    box.replaceChildren(el("p", "np-preview-missing", "Couldn't load this image. Check that the link opens the picture itself."));
  }, { once: true });
  img.src = href;
  box.replaceChildren(img);
}

// ---------- Preview (exactly how post windows show text: plain paragraphs) ----------
function renderPreview() {
  const v = values();
  const box = $("np-preview");
  const root = el("article", "pv np-preview-card");
  const kind = el("p", "pv-kind", kindLabel(v.kind));
  const title = el("h1", "pv-title", v.title || "Untitled");
  const by = el("p", "pv-byline");
  by.append("by ", el("strong", "pv-author", v.author || "Your name"));
  root.append(kind, title, by);
  const link = v.link ? safeLink(v.link) : null;
  if (link && v.kind === "image" && looksLikeImage(link)) {
    const fig = el("figure", "pv-figure");
    const img = document.createElement("img");
    img.alt = v.title;
    img.src = link;
    img.referrerPolicy = "no-referrer";
    fig.append(img);
    root.append(fig);
  }
  const body = el("div", "pv-body");
  const text = (v.body ?? "").trim();
  if (text) for (const para of text.split(/\n\s*\n/)) body.append(el("p", null, para.trim()));
  else body.append(el("p", "pv-muted", "No description yet."));
  root.append(body);
  if (link) root.append(el("p", "np-preview-link", `Link: ${new URL(link).host}`));
  box.replaceChildren(root);
}

function setTab(tab) {
  const writing = tab === "write";
  $("np-tab-write").setAttribute("aria-selected", String(writing));
  $("np-tab-preview").setAttribute("aria-selected", String(!writing));
  $("body").hidden = !writing;
  $("np-preview").hidden = writing;
  if (!writing) renderPreview();
}

// ---------- Draft (title, text, link, category) ----------
let draftTimer = null;
function saveDraftSoon() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    const v = values();
    const hasContent = v.title || v.body || v.link;
    write(DRAFT_KEY, hasContent ? JSON.stringify({ kind: v.kind, title: $("title").value, body: $("body").value, link: $("link").value }) : null);
    $("np-saved").textContent = hasContent ? "Draft saved" : "";
  }, 400);
}

function restoreDraft() {
  let d = null;
  try { d = JSON.parse(read(DRAFT_KEY)); } catch { /* corrupt */ }
  if (!d || !(d.title || d.body || d.link)) return;
  $("title").value = d.title ?? "";
  $("body").value = d.body ?? "";
  $("link").value = d.link ?? "";
  const radio = form.querySelector(`input[name="kind"][value="${CSS.escape(d.kind ?? "")}"]`);
  if (radio) radio.checked = true;
  $("np-draft").hidden = false;
}

function clearContent() {
  for (const f of ["title", "body", "link"]) $(f).value = "";
  write(DRAFT_KEY, null);
  $("np-draft").hidden = true;
  $("np-saved").textContent = "";
  touched.clear();
  showErrors({});
  updateCounters();
  updateLinkPreview();
  setTab("write");
}

function setStatus(text, kind = "") {
  statusEl.className = `np-status ${kind}`.trim();
  statusEl.textContent = text;
}

// ---------- Publishing ----------
async function publish() {
  const v = values();
  const errors = check(v);
  ["author", "title", "body", "link"].forEach((f) => touched.add(f));
  showErrors(errors, true);
  const first = ["author", "title", "body", "link"].find((f) => errors[f]);
  if (first) {
    setTab("write");
    setStatus("Please fix the highlighted fields.", "error");
    $(first).focus();
    return;
  }

  setStatus("Publishing…");
  const editKey = generateEditKey();
  let { data, error } = await createPostWithKey(v, editKey);
  let editable = !error;
  if (error && isMissingFunction(error)) {
    // Editing migration not installed: nothing was saved, so use the
    // original public insert.
    markEditingAvailable(false);
    ({ data, error } = await insertPost(v));
    editable = false;
  }
  if (error || !data) {
    setStatus(friendlyError(error, "publish your post") + " Your post is still here.", "error");
    return;
  }

  if (editable) { markEditingAvailable(true); saveEditKey(data.id, editKey); }
  write(NAME_KEY, v.author);                       // remembered for next time
  store.publishedHere.add(data.id);
  store.upsert(data, { fresh: true });             // shows in Finder right away
  clearContent();
  setStatus(editable ? "Published! You can edit or delete it from its window on this device." : "Published!", "ok");
  notify(`Published “${data.title}”`, { actionLabel: "View post", onAction: () => openPostWindow(data.id) });
}

// ---------- Start ----------
export function initNewPost() {
  form = $("post-form");
  statusEl = $("status");
  publishBtn = form.querySelector("button[type=submit]");

  // Fixed icons (category cards + header)
  form.querySelector(".np-head-icon").innerHTML = ICONS.newpost;
  for (const span of form.querySelectorAll(".np-kind-icon")) span.innerHTML = fileIcon(span.dataset.kind);

  const remembered = read(NAME_KEY);
  if (remembered && !$("author").value) $("author").value = remembered;
  restoreDraft();
  updateCounters();
  updateLinkPreview();

  form.addEventListener("input", (e) => {
    updateCounters();
    if (e.target.id === "link" || e.target.name === "kind") updateLinkPreview();
    if (e.target.id !== "author") saveDraftSoon();
    showErrors(check(values()));
    if (statusEl.classList.contains("error")) setStatus("");
  });
  form.addEventListener("change", (e) => { if (e.target.name === "kind") { updateLinkPreview(); saveDraftSoon(); } });
  form.addEventListener("focusout", (e) => {
    if (["author", "title", "body", "link"].includes(e.target.id) && e.target.value.trim()) {
      touched.add(e.target.id);
      showErrors(check(values()));
    }
  });
  // ⌘/Ctrl + Enter publishes from anywhere in the form.
  form.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.requestSubmit(); }
  });

  $("np-tab-write").addEventListener("click", () => setTab("write"));
  $("np-tab-preview").addEventListener("click", () => setTab("preview"));
  $("np-discard").addEventListener("click", () => { clearContent(); setStatus("Draft discarded."); $("title").focus(); });
  $("np-cancel").addEventListener("click", () => {
    const v = values();
    if (v.title || v.body || v.link) notify("Draft saved. It'll be here when you open New Post again.");
    wm.close("newpost");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (publishing) return;                 // repeated clicks / Enter presses are ignored
    publishing = true;
    publishBtn.disabled = true;
    publishBtn.setAttribute("aria-busy", "true");
    publishBtn.textContent = "Publishing…";
    try {
      await publish();
    } finally {
      publishing = false;
      publishBtn.disabled = false;
      publishBtn.removeAttribute("aria-busy");
      publishBtn.textContent = "Publish";
    }
  });

  registerAction("clear-form", () => { clearContent(); setStatus(""); });
}
