// Small shared helpers for the Contributors, Favorites and Photos apps.
// Anything a person typed goes through textContent — never innerHTML.
import { safeLink, looksLikeImage } from "./render.js";

// DATABASE: the ONE list of category values for the whole site. The database
// only accepts these five values — change the labels, never the values.
// (index.html's New Post category choices must use the same values.)
export const KINDS = [
  ["story", "Story"], ["song", "Song / Video"], ["image", "Image"], ["data", "Data Website"], ["other", "Other"],
];
const KIND_LABEL = Object.fromEntries(KINDS);
export const kindLabel = (k) => KIND_LABEL[k] ?? String(k ?? "");

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
export function button(className, text) {
  const b = el("button", className, text);
  b.type = "button";
  return b;
}

export const timeOf = (p) => new Date(p.created_at).getTime() || 0;
export const fmtDate = (t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const byNewest = (a, b) => timeOf(b) - timeOf(a);

/** A safe https:// image URL for image posts, or null. Never assumes a link is an image. */
export function imageUrlFor(post) {
  if (post?.kind !== "image" || !post.link) return null;
  const href = safeLink(post.link);
  return href && looksLikeImage(href) ? href : null;
}

// ---------- Neutral avatars: initials on a soft color (no photos) ----------
const AVATAR_COLORS = ["#c9d3ee", "#d9cdea", "#cfe3d6", "#f0dcc7", "#e7d0d8", "#d4dde3", "#e4e0c8", "#d0d9f0"];

export function initials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter((w) => /\p{L}|\p{N}/u.test(w) && !/^(and|&|y|et|und)$/i.test(w));
  if (!words.length) return "?";
  const first = [...words[0]][0];
  const last = words.length > 1 ? [...words[words.length - 1]][0] : "";
  return (first + last).toUpperCase();
}

export function avatar(name, key, size = "") {
  const a = el("span", `avatar ${size}`.trim(), initials(name));
  let h = 0;
  for (const ch of String(key ?? name)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  a.style.background = AVATAR_COLORS[h % AVATAR_COLORS.length];
  a.setAttribute("aria-hidden", "true");
  return a;
}

export function emptyState({ iconHTML, heading, text, actionLabel, onAction }) {
  const box = el("div", "app-empty");
  if (iconHTML) {
    const icon = el("span", "app-empty-icon");
    icon.innerHTML = iconHTML;           // fixed SVG strings only
    box.append(icon);
  }
  box.append(el("h3", null, heading), el("p", null, text));
  if (actionLabel) {
    const b = button("app-btn", actionLabel);
    b.addEventListener("click", onAction);
    box.append(b);
  }
  return box;
}

// Plain-language error text for database / network problems.
export function friendlyError(error, action) {
  const msg = String(error?.message ?? "");
  if (!error) return `Couldn't ${action}: no response from the class database.`;
  if (/fetch|network|load failed/i.test(msg)) return `Couldn't reach the class database to ${action}. Check your internet connection and try again.`;
  return `Couldn't ${action}: ${msg.replace(/[.!?]?$/, ".")}`;
}

// Who a post is "by", for grouping: ignores capitals and extra spaces, and
// treats a group's names in any order as the same group, so
// "Diego and Austin", "austin & diego" and "Austin, Diego" all match.
// (Still just typed names, not verified people. Accents are kept.)
export function nameKey(name) {
  const people = String(name ?? "")
    .toLowerCase()
    .split(/\s*(?:,|&|\+|\/|\band\b)\s*/)
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  return [...new Set(people)].sort().join(" & ");
}

// Shorten text for small spaces (notifications, dialogs): "A very long titl…"
export function shorten(text, max = 60) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}
