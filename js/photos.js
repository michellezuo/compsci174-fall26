// =====================================================================
// PHOTOS — a gallery of image posts.
//
// Only posts with category "image" AND a link that is a secure (https://)
// direct image file (.png .jpg .jpeg .gif .webp .svg) are shown. Many
// image posts link to web pages instead; those can't be embedded, so we
// count them and point to Finder rather than guessing.
// =====================================================================
import { posts, status, onPostsChange } from "./store.js";
import { registerApp, wm } from "./desktop.js";
import { openPostWindow } from "./postwindow.js";
import { showInFinder } from "./finder.js";
import { fileIcon, GLYPHS, ICONS } from "./icons.js";
import { el, button, fmtDate, plural, timeOf, byNewest, imageUrlFor, emptyState } from "./ui.js";

let view = null;      // { root, body, count, lightbox }
let photos = [];      // current list, newest first
let lightboxIndex = -1;
let shownSignature = "";   // what the grid currently shows (skip redraws for likes etc.)

function build() {
  const root = el("div", "ph");
  const toolbar = el("div", "app-toolbar");
  const count = el("span", "app-count");
  toolbar.append(el("p", "ph-intro", "Image posts that link directly to a picture."), count);
  const body = el("div", "app-body ph-body");
  root.append(toolbar, body);

  body.addEventListener("click", (e) => {
    const tile = e.target.closest(".ph-tile[data-index]");
    if (tile) openLightbox(Number(tile.dataset.index));
  });

  view = { root, body, count, lightbox: null };
  shownSignature = "";
  render();
  return root;
}

function tile(post, index) {
  const t = button("ph-tile");
  t.dataset.index = index;
  t.setAttribute("aria-label", `Enlarge “${post.title}” by ${String(post.author ?? "").trim()}`);
  const frame = el("span", "ph-frame");
  const img = document.createElement("img");
  img.alt = "";                       // the button's label describes it
  img.loading = "lazy";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("load", () => frame.classList.add("loaded"), { once: true });
  img.addEventListener("error", () => {
    frame.classList.add("broken");
    const missing = el("span", "ph-missing");
    const icon = el("span", "ph-missing-icon");
    icon.innerHTML = fileIcon("image");
    missing.append(icon, el("span", null, "Image unavailable"));
    img.replaceWith(missing);
  }, { once: true });
  img.src = imageUrlFor(post);
  frame.append(img);
  const cap = el("span", "ph-caption");
  cap.append(el("span", "ph-title", post.title ?? "Untitled"), el("span", "ph-author", String(post.author ?? "").trim()));
  t.append(frame, cap);
  return t;
}

function render() {
  if (!view) return;
  const { body, count } = view;
  if (status.state !== "ready") {
    count.textContent = "";
    body.replaceChildren(emptyState({ iconHTML: ICONS.photos, heading: status.state === "error" ? "Couldn't load posts" : "Loading photos…", text: status.message || "" }));
    return;
  }
  const imagePosts = [...posts.values()].filter((p) => p.kind === "image");
  photos = imagePosts.filter(imageUrlFor).sort(byNewest);
  const notEmbeddable = imagePosts.length - photos.length;
  count.textContent = plural(photos.length, "photo");

  const pageLinksNote = notEmbeddable
    ? `${plural(notEmbeddable, "image post")} ${notEmbeddable === 1 ? "doesn't" : "don't"} have a direct image link (a web page, an insecure address, or no link at all), so ${notEmbeddable === 1 ? "it isn't" : "they aren't"} shown here.`
    : "";

  if (!photos.length) {
    body.replaceChildren(emptyState({
      iconHTML: ICONS.photos,
      heading: "No photos yet",
      text: (pageLinksNote ? pageLinksNote + " " : "") +
        "To add one, post with the Image category and a link that ends in .png, .jpg, .gif, .webp or .svg.",
      actionLabel: notEmbeddable ? "See image posts in Finder" : null,
      onAction: () => showInFinder({ kind: "image" }),
    }));
    closeLightbox();
    return;
  }

  // Likes and other unrelated changes don't alter the gallery: keep the
  // existing tiles (and their loaded images) instead of rebuilding them.
  const signature = photos.map((p) => `${p.id}|${p.title}|${p.author}|${p.link}`).join("|") + `#${notEmbeddable}`;
  if (signature === shownSignature && body.querySelector(".ph-grid")) {
    if (view.lightbox) showInLightbox(photos.findIndex((p) => p.id === view.lightbox.postId), false);
    return;
  }
  shownSignature = signature;

  const grid = el("div", "ph-grid");
  photos.forEach((p, i) => grid.append(tile(p, i)));
  const parts = [grid];
  if (notEmbeddable) {
    const note = el("p", "app-note ph-note", pageLinksNote + " ");
    const link = button("app-link", "See all image posts in Finder");
    link.addEventListener("click", () => showInFinder({ kind: "image" }));
    note.append(link);
    parts.push(note);
  }
  body.replaceChildren(...parts);

  // Keep an open lightbox pointed at the same post (or close it if it's gone).
  if (view.lightbox) {
    const id = view.lightbox.postId;
    const i = photos.findIndex((p) => p.id === id);
    if (i < 0) closeLightbox(); else showInLightbox(i, false);
  }
}

// ---------- Lightbox (click to enlarge) ----------
function openLightbox(index) {
  const win = wm.get("photos");
  if (!win || !photos[index]) return;
  if (!view.lightbox) {
    const box = el("div", "ph-lightbox");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", "Photo viewer");
    const close = button("ph-lb-close", "×");
    close.setAttribute("aria-label", "Close photo viewer");
    const prev = button("ph-lb-nav prev", "‹");
    prev.setAttribute("aria-label", "Previous photo");
    const next = button("ph-lb-nav next", "›");
    next.setAttribute("aria-label", "Next photo");
    const stage = el("div", "ph-lb-stage");
    const info = el("div", "ph-lb-info");
    const title = el("h2", "ph-lb-title");
    const meta = el("p", "ph-lb-meta");
    const actions = el("div", "ph-lb-actions");
    const openPost = button("app-btn primary", "Open post");
    const original = el("a", "app-btn");
    original.target = "_blank";
    original.rel = "noopener noreferrer";
    original.append("Original image ");
    const glyph = el("span", "ph-lb-ext");
    glyph.innerHTML = GLYPHS.link;
    original.append(glyph);
    actions.append(openPost, original);
    info.append(title, meta, actions);
    box.append(close, prev, stage, next, info);
    win.el.append(box);

    close.addEventListener("click", closeLightbox);
    prev.addEventListener("click", () => showInLightbox(lightboxIndex - 1));
    next.addEventListener("click", () => showInLightbox(lightboxIndex + 1));
    openPost.addEventListener("click", () => openPostWindow(photos[lightboxIndex].id));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); closeLightbox(); }
      if (e.key === "ArrowLeft") showInLightbox(lightboxIndex - 1);
      if (e.key === "ArrowRight") showInLightbox(lightboxIndex + 1);
    });
    view.lightbox = { box, stage, title, meta, original, prev, next, close, postId: null, opener: document.activeElement };
  }
  showInLightbox(index);
  view.lightbox.close.focus();
}

function showInLightbox(index, rebuildImage = true) {
  const lb = view?.lightbox;
  if (!lb || !photos.length) return;
  index = (index + photos.length) % photos.length;      // wrap around
  const p = photos[index];
  const changed = lb.postId !== p.id;
  lightboxIndex = index;
  lb.postId = p.id;
  lb.title.textContent = p.title ?? "Untitled";
  lb.meta.textContent = `${String(p.author ?? "").trim()} · ${fmtDate(timeOf(p))} · ${index + 1} of ${photos.length}`;
  lb.original.href = imageUrlFor(p);
  lb.original.setAttribute("aria-label", `Original image of “${p.title}” (opens in a new tab)`);
  lb.prev.hidden = lb.next.hidden = photos.length < 2;
  if (!rebuildImage && !changed) return;

  const img = document.createElement("img");
  img.alt = p.title ?? "";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("error", () => {
    const missing = el("div", "ph-lb-missing");
    const icon = el("span", "ph-missing-icon");
    icon.innerHTML = fileIcon("image");
    missing.append(icon, el("p", null, "This image couldn't be loaded. It may have moved or been deleted."));
    img.replaceWith(missing);
  }, { once: true });
  img.src = imageUrlFor(p);
  lb.stage.replaceChildren(img);
}

function closeLightbox() {
  const lb = view?.lightbox;
  if (!lb) return;
  lb.box.remove();
  view.lightbox = null;
  lightboxIndex = -1;
  const tile = view.body.querySelector(`.ph-tile[data-index]`);
  (lb.opener?.isConnected ? lb.opener : tile)?.focus?.();
}

export function initPhotos() {
  registerApp("photos", {
    build,
    className: "app-scroll app-flush",
    rect: { width: 760, height: 580 },
  });
  onPostsChange(() => { if (view?.root.isConnected) render(); });
}
