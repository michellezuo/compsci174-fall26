// =====================================================================
// POST WINDOWS — one window per post, opened from Finder.
//
// Window id is "post:<post id>", so opening a post that is already open
// focuses (or restores) its window instead of making a duplicate.
// Windows update in place when the post changes (e.g. realtime likes).
//
// Everything a person typed is shown with textContent — never innerHTML.
// innerHTML is only used for our own fixed SVG icon strings.
// =====================================================================
import { posts, onPostsChange } from "./store.js";
import { safeLink, looksLikeImage } from "./render.js";
import { fileIcon, GLYPHS, KIND_COLORS } from "./icons.js";
import { wm } from "./desktop.js";

// DATABASE: keys are the stored category values; only labels may change.
const KIND_LABEL = { story: "Story", song: "Song / Video", image: "Image", data: "Data Website", other: "Other" };
const kindLabel = (k) => KIND_LABEL[k] ?? String(k ?? "");

const open = new Map();   // post id -> { winId, refs, post }
let likeHandler = async () => ({ ok: false });

const winIdFor = (postId) => `post:${postId}`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function imageFor(post) {
  const link = post.link ? safeLink(post.link) : null;
  return link && post.kind === "image" && looksLikeImage(link) ? link : null;
}

// ---------- Building the reader view ----------
function build(post) {
  const root = el("article", "pv");

  const header = el("header", "pv-header");
  const icon = el("span", "pv-icon");
  const heading = el("div", "pv-heading");
  const kind = el("p", "pv-kind");
  const title = el("h1", "pv-title");
  const byline = el("p", "pv-byline");
  const author = el("strong", "pv-author");
  const time = el("time", "pv-date");
  byline.append("by ", author, " · ", time);
  heading.append(kind, title, byline);
  header.append(icon, heading);

  const media = el("div", "pv-media");      // image preview goes here
  const body = el("div", "pv-body");
  const linkBox = el("div", "pv-linkbox");

  const footer = el("footer", "pv-footer");
  const likeBtn = el("button", "pv-like");
  likeBtn.type = "button";
  likeBtn.innerHTML = GLYPHS.heart;          // fixed icon
  likeBtn.append(el("span", null, "Like"));
  const likeCount = el("span", "pv-like-count");
  const status = el("p", "pv-status");
  status.setAttribute("role", "status");
  footer.append(likeBtn, likeCount, status);

  root.append(header, media, body, linkBox, footer);

  const refs = { root, icon, kind, title, author, time, media, body, linkBox, likeBtn, likeCount, status, shownLink: undefined };

  likeBtn.addEventListener("click", async () => {
    const entry = open.get(post.id);
    status.textContent = "";
    status.classList.remove("error");
    const { ok, error } = await likeHandler(post.id, likeBtn);
    if (!ok && entry) {
      status.textContent = `Couldn't like this post: ${error?.message ?? "please try again."}`;
      status.classList.add("error");
    }
  });

  update(refs, post);
  return refs;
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

  // Body: paragraphs split on blank lines; single line breaks kept by CSS.
  const text = String(post.body ?? "").trim();
  refs.body.replaceChildren();
  if (text) {
    for (const para of text.split(/\n\s*\n/)) refs.body.append(el("p", null, para.trim()));
  } else {
    refs.body.append(el("p", "pv-muted", "No description was added to this post."));
  }

  // Link and image only rebuilt when the link actually changes.
  if (refs.shownLink !== post.link) {
    refs.shownLink = post.link;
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
  const a = el("a", "pv-link");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  const icon = el("span", "pv-link-icon");
  icon.innerHTML = GLYPHS.link;
  const text = el("span", "pv-link-text");
  text.append(el("span", "pv-link-label", imageFor(post) ? "Open full image" : "Open link"),
              el("span", "pv-link-host", new URL(href).host));
  a.append(icon, text);
  a.setAttribute("aria-label", `${imageFor(post) ? "Open full image" : "Open link"} on ${new URL(href).host} (opens in a new tab)`);
  refs.linkBox.append(a);
}

function markRemoved(refs) {
  refs.root.classList.add("removed");
  refs.likeBtn.disabled = true;
  refs.status.classList.add("error");
  refs.status.textContent = "This post is no longer on the wall.";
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
