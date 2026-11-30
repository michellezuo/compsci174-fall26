// =====================================================================
// POST WINDOWS — one window per post, opened from Finder.
//
// Window id is "post:<post id>", so opening a post that is already open
// focuses (or restores) its window instead of making a duplicate.
// Windows update in place when the post changes (e.g. realtime likes).
//
// Owners (this browser holds the post's edit key) also get Edit, Delete and
// Copy edit key. The DATABASE checks the key on every edit/delete; the
// buttons appearing here is never treated as permission.
//
// Everything a person typed is shown with textContent — never innerHTML.
// innerHTML is only used for our own fixed SVG icon strings.
// =====================================================================
import { posts, onPostsChange, upsert, remove } from "./store.js";
import { safeLink, looksLikeImage } from "./render.js";
import { fileIcon, GLYPHS, KIND_COLORS } from "./icons.js";
import { wm, notify } from "./desktop.js";
import { updatePostRpc, deletePostRpc, isMissingFunction } from "./db.js";
import { getEditKey, saveEditKey, forgetEditKey, looksLikeEditKey, editingAvailable } from "./ownership.js";
import { isFavorite, toggleFavorite, onFavoritesChange } from "./favorites.js";

// DATABASE: keys are the stored category values; only labels may change.
const KINDS = [
  ["story", "Story"], ["song", "Song / Video"], ["image", "Image"], ["data", "Data Website"], ["other", "Other"],
];
const KIND_LABEL = Object.fromEntries(KINDS);
const kindLabel = (k) => KIND_LABEL[k] ?? String(k ?? "");
const LIMITS = { title: 100, body: 2000, link: 500 };

const open = new Map();   // post id -> { winId, refs }
let likeHandler = async () => ({ ok: false });

const winIdFor = (postId) => `post:${postId}`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(className, text, type = "button") {
  const b = el("button", className, text);
  b.type = type;
  return b;
}

function imageFor(post) {
  const link = post.link ? safeLink(post.link) : null;
  return link && post.kind === "image" && looksLikeImage(link) ? link : null;
}

// Turn a database / network error into something a person can act on.
function explain(error, action) {
  if (!error) return `Couldn't ${action}. Please try again.`;
  if (error.code === "42501") return `This browser's edit key doesn't match this post, so it can't ${action}. (Only the person who published it can.)`;
  if (error.code === "22023") return `The database didn't accept that: ${error.message}`;
  if (isMissingFunction(error)) return "Editing isn't set up in the class database yet.";
  if (/fetch|network|load failed/i.test(error.message ?? "")) return `Couldn't reach the class database to ${action}. Check your connection and try again.`;
  return `Couldn't ${action}: ${error.message}`;
}

// ---------- Building the reader view ----------
function build(post) {
  const root = el("article", "pv");

  // Reader
  const view = el("div", "pv-view");
  const header = el("header", "pv-header");
  const icon = el("span", "pv-icon");
  const heading = el("div", "pv-heading");
  const kind = el("p", "pv-kind");
  const title = el("h1", "pv-title");
  const byline = el("p", "pv-byline");
  const author = el("strong", "pv-author");
  const time = el("time", "pv-date");
  const edited = el("span", "pv-edited");
  byline.append("by ", author, " · ", time, edited);
  heading.append(kind, title, byline);
  header.append(icon, heading);
  const media = el("div", "pv-media");
  const body = el("div", "pv-body");
  const linkBox = el("div", "pv-linkbox");
  view.append(header, media, body, linkBox);

  // Footer: likes + owner tools
  const footer = el("footer", "pv-footer");
  const likeBtn = button("pv-like");
  likeBtn.innerHTML = GLYPHS.heart;          // fixed icon
  likeBtn.append(el("span", null, "Like"));
  const likeCount = el("span", "pv-like-count");
  // Bookmark (private, this browser) — separate from the shared Like.
  const favBtn = button("pv-fav");
  const owner = el("div", "pv-owner");
  owner.hidden = true;
  const editBtn = button("pv-tool", "Edit");
  const deleteBtn = button("pv-tool danger", "Delete");
  const copyKeyBtn = button("pv-tool subtle", "Copy edit key");
  copyKeyBtn.title = "Save this key to edit the post from another device";
  owner.append(editBtn, deleteBtn, copyKeyBtn);
  const keyLink = button("pv-keylink", "Edit with a key…");
  keyLink.hidden = true;
  const status = el("p", "pv-status");
  status.setAttribute("role", "status");
  footer.append(likeBtn, likeCount, favBtn, owner, keyLink, status);

  root.append(view, footer);

  const refs = {
    postId: post.id, root, view, footer, icon, kind, title, author, time, edited, media, body, linkBox,
    likeBtn, likeCount, favBtn, owner, editBtn, deleteBtn, copyKeyBtn, keyLink, status, shownLink: undefined, editor: null,
  };

  likeBtn.addEventListener("click", async () => {
    setStatus(refs, "");
    const { ok, error } = await likeHandler(post.id, likeBtn);
    if (!ok && error) setStatus(refs, `Couldn't like this post: ${error.message ?? "please try again."}`, true);
  });
  editBtn.addEventListener("click", () => startEditing(refs));
  deleteBtn.addEventListener("click", () => confirmDelete(refs));
  copyKeyBtn.addEventListener("click", async () => {
    const key = getEditKey(refs.postId);
    if (!key) return renderOwner(refs);
    try {
      await navigator.clipboard.writeText(key);
      notify("Edit key copied — keep it somewhere private.");
    } catch {
      setStatus(refs, "Couldn't copy automatically. Your edit key is: " + key);
    }
  });
  keyLink.addEventListener("click", () => askForKey(refs));
  favBtn.addEventListener("click", () => toggleFavorite(refs.postId));
  renderFav(refs);

  update(refs, post);
  renderOwner(refs);
  return refs;
}

function renderFav(refs) {
  const on = isFavorite(refs.postId);
  refs.favBtn.classList.toggle("on", on);
  refs.favBtn.setAttribute("aria-pressed", String(on));
  refs.favBtn.title = on ? "Remove from your Favorites (only you see these)" : "Add to your Favorites (only you see these)";
  refs.favBtn.innerHTML = on ? GLYPHS.starFill : GLYPHS.star;          // fixed icon
  refs.favBtn.append(el("span", null, on ? "Favorited" : "Favorite"));
}

function setStatus(refs, text, isError = false) {
  refs.status.textContent = text;
  refs.status.classList.toggle("error", isError);
}

// Fill / refresh every part of the view from the latest post data.
function update(refs, post) {
  refs.icon.innerHTML = fileIcon(post.kind);
  refs.kind.textContent = kindLabel(post.kind);
  refs.kind.style.setProperty("--kind", KIND_COLORS[post.kind] ?? KIND_COLORS.other);
  refs.title.textContent = post.title ?? "Untitled";
  refs.author.textContent = String(post.author ?? "").trim() || "Anonymous";
  const when = new Date(post.created_at);
  refs.time.dateTime = post.created_at ?? "";
  refs.time.textContent = isNaN(when) ? "" : when.toLocaleString([], {
    weekday: "short", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
  const editedAt = post.updated_at ? new Date(post.updated_at) : null;
  refs.edited.textContent = editedAt && !isNaN(editedAt) ? " · edited" : "";
  refs.edited.title = editedAt && !isNaN(editedAt) ? `Edited ${editedAt.toLocaleString()}` : "";

  // Body: paragraphs split on blank lines; single line breaks kept by CSS.
  const text = String(post.body ?? "").trim();
  refs.body.replaceChildren();
  if (text) {
    for (const para of text.split(/\n\s*\n/)) refs.body.append(el("p", null, para.trim()));
  } else {
    refs.body.append(el("p", "pv-muted", "No description was added to this post."));
  }

  // Link and image only rebuilt when the link (or category) actually changes.
  const linkState = `${post.kind}|${post.link}`;
  if (refs.shownLink !== linkState) {
    refs.shownLink = linkState;
    renderMedia(refs, post);
    renderLink(refs, post);
  }

  const likes = post.likes ?? 0;
  refs.likeCount.textContent = `${likes} ${likes === 1 ? "like" : "likes"}`;
  refs.likeBtn.setAttribute("aria-label", `Like “${post.title}” (currently ${likes} ${likes === 1 ? "like" : "likes"})`);
}

function renderMedia(refs, post) {
  refs.media.replaceChildren();
  const src = imageFor(post);
  if (!src) { refs.media.hidden = true; return; }
  refs.media.hidden = false;

  const figure = el("figure", "pv-figure loading");
  const img = document.createElement("img");
  img.alt = post.title ?? "";
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("load", () => figure.classList.remove("loading"), { once: true });
  img.addEventListener("error", () => {
    const missing = el("div", "pv-missing");
    const glyph = el("span", "pv-missing-icon");
    glyph.innerHTML = fileIcon("image");
    missing.append(glyph, el("p", null, "This image couldn't be loaded. It may have moved or been deleted."));
    figure.replaceWith(missing);
  }, { once: true });
  img.src = src;
  figure.append(img);
  refs.media.append(figure);
}

function renderLink(refs, post) {
  refs.linkBox.replaceChildren();
  if (!post.link) { refs.linkBox.hidden = true; return; }
  refs.linkBox.hidden = false;
  const href = safeLink(post.link);
  if (!href) {
    // Not https:// (or not a URL at all) — never turned into a clickable link.
    refs.linkBox.append(el("p", "pv-muted", "This post has a link that isn't a secure https:// address, so it isn't shown."));
    return;
  }
  const label = imageFor(post) ? "Open full image" : "Open link";
  const host = new URL(href).host;
  const a = el("a", "pv-link");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  const icon = el("span", "pv-link-icon");
  icon.innerHTML = GLYPHS.link;
  const text = el("span", "pv-link-text");
  text.append(el("span", "pv-link-label", label), el("span", "pv-link-host", host));
  a.append(icon, text);
  a.setAttribute("aria-label", `${label} on ${host} (opens in a new tab)`);
  refs.linkBox.append(a);
}

// ---------- Owner tools ----------
function renderOwner(refs) {
  const hasKey = !!getEditKey(refs.postId);
  refs.owner.hidden = !hasKey;
  refs.keyLink.hidden = true;
  if (!hasKey) {
    // Offer "Edit with a key…" only once the database supports editing.
    editingAvailable().then((yes) => {
      if (yes && !getEditKey(refs.postId) && !refs.root.classList.contains("removed")) refs.keyLink.hidden = false;
    });
  }
}

// Someone with a key from another device can paste it here. It is only
// SAVED locally; the database decides whether it's right when they save.
function askForKey(refs) {
  if (refs.footer.querySelector(".pv-keyform")) return;
  const form = el("form", "pv-keyform");
  const label = el("label", null, "Edit key");
  const input = document.createElement("input");
  input.type = "password";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = "Paste the key you copied when you posted";
  input.id = `pv-key-${refs.postId}`;
  label.htmlFor = input.id;
  const use = button("pv-tool", "Use key", "submit");
  const cancel = button("pv-tool subtle", "Cancel");
  form.append(label, input, use, cancel);
  refs.keyLink.hidden = true;
  refs.footer.insertBefore(form, refs.status);
  input.focus();
  cancel.addEventListener("click", () => { form.remove(); renderOwner(refs); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const key = input.value.trim();
    if (!looksLikeEditKey(key)) {
      setStatus(refs, "That doesn't look like an edit key (it should be a long code of letters, numbers, - and _).", true);
      return;
    }
    saveEditKey(refs.postId, key);
    form.remove();
    renderOwner(refs);
    setStatus(refs, "Key saved in this browser. The database will check it when you save or delete.");
  });
}

function validateFields(f) {
  const errors = {};
  if (!f.title) errors.title = "Please give your post a title.";
  else if (f.title.length > LIMITS.title) errors.title = `Keep the title under ${LIMITS.title} characters.`;
  if ((f.body ?? "").length > LIMITS.body) errors.body = `Keep the text under ${LIMITS.body} characters.`;
  if (!KIND_LABEL[f.kind]) errors.kind = "Choose a category.";
  if (f.link) {
    let url = null;
    try { url = new URL(f.link); } catch { /* invalid */ }
    if (f.link.length > LIMITS.link) errors.link = `Keep the link under ${LIMITS.link} characters.`;
    else if (url?.protocol === "http:") errors.link = "Use a secure link that starts with https:// (not http://).";
    else if (!url || url.protocol !== "https:" || !url.hostname.includes(".")) errors.link = "That doesn't look like a web address. Links must start with https://";
  }
  return errors;
}

function field(labelText, control, id, hint) {
  const wrap = el("div", "pv-field");
  const label = el("label", null, labelText);
  label.htmlFor = id;
  control.id = id;
  const error = el("p", "pv-field-error");
  error.id = `${id}-error`;
  error.hidden = true;
  control.setAttribute("aria-describedby", error.id);
  wrap.append(label, control);
  if (hint) wrap.append(el("p", "pv-field-hint", hint));
  wrap.append(error);
  return { wrap, error };
}

function startEditing(refs) {
  const post = posts.get(refs.postId);
  if (!post || refs.editor) return;
  const key = getEditKey(refs.postId);
  if (!key) return renderOwner(refs);
  const id = `pe-${refs.postId}`;

  const form = el("form", "pv-editor");
  form.noValidate = true;
  form.append(el("h2", "pv-editor-title", "Edit post"),
              el("p", "pv-editor-note", "Your name, likes and the original date stay the same."));

  const title = document.createElement("input");
  title.maxLength = LIMITS.title;
  title.value = post.title ?? "";
  const kind = document.createElement("select");
  for (const [value, label] of KINDS) {          // DATABASE: values must stay exactly these
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    kind.append(o);
  }
  kind.value = KIND_LABEL[post.kind] ? post.kind : "other";
  const body = document.createElement("textarea");
  body.maxLength = LIMITS.body;
  body.rows = 8;
  body.value = post.body ?? "";
  const link = document.createElement("input");
  link.type = "url";
  link.maxLength = LIMITS.link;
  link.placeholder = "https://…";
  link.value = post.link ?? "";

  const fTitle = field("Title", title, `${id}-title`);
  const fKind = field("Category", kind, `${id}-kind`);
  const fBody = field("Description", body, `${id}-body`, `Up to ${LIMITS.body} characters. Blank lines start new paragraphs.`);
  const fLink = field("Link (optional)", link, `${id}-link`, "Must start with https://");
  const formError = el("p", "pv-status error");
  formError.setAttribute("role", "alert");

  const actions = el("div", "pv-editor-actions");
  const cancel = button("pv-tool subtle", "Cancel");
  const save = button("pv-save", "Save Changes", "submit");
  actions.append(cancel, save);
  form.append(fTitle.wrap, fKind.wrap, fBody.wrap, fLink.wrap, formError, actions);

  refs.editor = form;
  refs.view.hidden = true;
  refs.footer.hidden = true;
  refs.root.insertBefore(form, refs.footer);
  title.focus();

  const stop = () => {
    form.remove();
    refs.editor = null;
    refs.view.hidden = false;
    refs.footer.hidden = false;
    renderOwner(refs);
  };
  cancel.addEventListener("click", stop);
  form.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); stop(); } });

  let saving = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;                                   // no double saves
    const fields = {
      kind: kind.value,
      title: title.value.trim(),
      body: body.value.trim() || null,
      link: link.value.trim() || null,
    };
    const errors = validateFields(fields);
    for (const [name, f, control] of [["title", fTitle, title], ["kind", fKind, kind], ["body", fBody, body], ["link", fLink, link]]) {
      f.error.textContent = errors[name] ?? "";
      f.error.hidden = !errors[name];
      control.setAttribute("aria-invalid", String(!!errors[name]));
    }
    formError.textContent = "";
    const firstBad = [["title", title], ["kind", kind], ["body", body], ["link", link]].find(([n]) => errors[n]);
    if (firstBad) { firstBad[1].focus(); return; }

    saving = true;
    save.disabled = cancel.disabled = true;
    save.textContent = "Saving…";
    let data, error;
    try {
      ({ data, error } = await updatePostRpc(refs.postId, getEditKey(refs.postId), fields));
    } catch (err) { error = err; }
    saving = false;
    save.disabled = cancel.disabled = false;
    save.textContent = "Save Changes";

    if (error || !data) {
      formError.textContent = explain(error, "save these changes");
      if (error?.code === "42501") forgetEditKey(refs.postId);   // wrong key: don't keep offering it
      return;
    }
    upsert(data);           // Finder + every open window update now; realtime tells everyone else
    stop();
    notify("Changes saved");
  });
}

function confirmDelete(refs) {
  const win = wm.get(winIdFor(refs.postId));
  const post = posts.get(refs.postId);
  if (!win || !post || win.el.querySelector(".pv-sheet-backdrop")) return;

  const backdrop = el("div", "pv-sheet-backdrop");
  const sheet = el("div", "pv-sheet");
  sheet.setAttribute("role", "alertdialog");
  sheet.setAttribute("aria-modal", "true");
  const titleId = `pv-del-title-${refs.postId}`;
  const descId = `pv-del-desc-${refs.postId}`;
  sheet.setAttribute("aria-labelledby", titleId);
  sheet.setAttribute("aria-describedby", descId);
  const h = el("h2", null, `Delete “${post.title}”?`);
  h.id = titleId;
  const p = el("p", null, "This permanently removes the post — and its likes — from the class wall for everyone. It can't be undone.");
  p.id = descId;
  const err = el("p", "pv-status error");
  err.setAttribute("role", "alert");
  const actions = el("div", "pv-sheet-actions");
  const cancel = button("pv-tool subtle", "Cancel");
  const confirm = button("pv-delete-confirm", "Delete Post");
  actions.append(cancel, confirm);
  sheet.append(h, p, err, actions);
  backdrop.append(sheet);
  win.el.append(backdrop);
  cancel.focus();                                         // safe default

  const close = () => { backdrop.remove(); refs.deleteBtn.focus(); };
  cancel.addEventListener("click", close);
  backdrop.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !confirm.disabled) { e.preventDefault(); close(); }
    if (e.key === "Tab") {                                // keep focus inside the sheet
      e.preventDefault();
      (document.activeElement === cancel ? confirm : cancel).focus();
    }
  });

  let deleting = false;
  confirm.addEventListener("click", async () => {
    if (deleting) return;
    deleting = true;
    confirm.disabled = cancel.disabled = true;
    confirm.textContent = "Deleting…";
    err.textContent = "";
    let data, error;
    try {
      ({ data, error } = await deletePostRpc(refs.postId, getEditKey(refs.postId)));
    } catch (e) { error = e; }
    if (error || data !== true) {
      deleting = false;
      confirm.disabled = cancel.disabled = false;
      confirm.textContent = "Delete Post";
      err.textContent = explain(error, "delete this post");
      if (error?.code === "42501") { forgetEditKey(refs.postId); renderOwner(refs); }
      return;
    }
    forgetEditKey(refs.postId);
    open.delete(refs.postId);
    remove(refs.postId);    // Finder + Favorites update now; realtime tells everyone else
    wm.close(win.id);
    notify("Post deleted");
  });
}

function markRemoved(refs) {
  refs.root.classList.add("removed");
  refs.likeBtn.disabled = true;
  refs.owner.hidden = true;
  refs.keyLink.hidden = true;
  refs.editor?.remove();
  refs.editor = null;
  refs.view.hidden = false;
  refs.footer.hidden = false;
  setStatus(refs, "This post is no longer on the wall.", true);
}

// ---------- Public ----------
/** Open (or focus) the window for one post. */
export function openPostWindow(postId) {
  const winId = winIdFor(postId);
  const existing = open.get(postId);
  if (existing && wm.get(winId)) {
    wm.open(winId);           // focus / restore — no duplicate
    return wm.get(winId);
  }
  const post = posts.get(postId);
  if (!post) return null;

  const refs = build(post);
  open.set(postId, { winId, refs });
  return wm.open(winId, {
    appId: "finder",
    title: post.title ?? "Post",
    content: refs.root,
    className: "pv-body-scroll",
    rect: { width: 580, height: 640 },
  });
}

export function initPostWindows({ onLike }) {
  likeHandler = onLike;
  onFavoritesChange(() => { for (const { refs } of open.values()) renderFav(refs); });

  onPostsChange((change) => {
    for (const [postId, entry] of open) {
      const win = wm.get(entry.winId);
      if (!win) { open.delete(postId); continue; }           // window was closed
      if (change.id !== undefined && change.id !== postId) continue;

      const post = posts.get(postId);
      if (!post) { if (change.type === "remove" || change.type === "reset") markRemoved(entry.refs); continue; }
      update(entry.refs, post);
      win.el.querySelector(".title").textContent = post.title ?? "Post";
    }
  });
}
