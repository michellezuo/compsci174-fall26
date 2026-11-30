// Original app icons as inline SVG strings.
// These are fixed strings written by us (never user data), so it is safe to
// insert them with innerHTML.

const tile = (fill, inner) =>
  `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
     <rect x="3" y="3" width="58" height="58" rx="14" fill="${fill}"/>
     <rect x="3" y="3" width="58" height="29" rx="14" fill="#fff" opacity=".14"/>
     ${inner}
   </svg>`;

export const ICONS = {
  finder: tile("#6C91CF", `
    <path d="M13 22a4 4 0 0 1 4-4h10l4 4h16a4 4 0 0 1 4 4v3H13z" fill="#a9c2ea"/>
    <rect x="13" y="26" width="38" height="22" rx="4" fill="#dbe6f8"/>
    <circle cx="26" cy="35" r="2" fill="#4f6fa8"/><circle cx="38" cy="35" r="2" fill="#4f6fa8"/>
    <path d="M26 41q6 4 12 0" stroke="#4f6fa8" stroke-width="2" fill="none" stroke-linecap="round"/>`),

  newpost: tile("#F5F5F7", `
    <rect x="15" y="12" width="28" height="38" rx="3" fill="#fff" stroke="#c9cad8" stroke-width="1.5"/>
    <path d="M20 21h18M20 27h18M20 33h12" stroke="#9fa0b4" stroke-width="2" stroke-linecap="round"/>
    <path d="M47 24l5 5-17 17-7 2 2-7z" fill="#f2c46b" stroke="#24242A" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M47 24l5 5" stroke="#e07a8c" stroke-width="4"/>`),

  contributors: tile("#D8D9E8", `
    <circle cx="25" cy="25" r="7" fill="#9aa6d6"/>
    <path d="M12 47c1-8 6-12 13-12s12 4 13 12z" fill="#9aa6d6"/>
    <circle cx="39" cy="27" r="8" fill="#6C91CF"/>
    <path d="M25 50c1-9 7-13 14-13s13 4 14 13z" fill="#6C91CF"/>`),

  favorites: tile("#f4d9e1", `
    <path d="M32 49S14 38 14 26a9 9 0 0 1 18-3 9 9 0 0 1 18 3c0 12-18 23-18 23z" fill="#e06b8b"/>
    <path d="M21 24a5 5 0 0 1 6-4" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".7"/>`),

  photos: tile("#ffffff", `
    <rect x="12" y="13" width="40" height="38" rx="3" fill="#F5F5F7" stroke="#c9cad8" stroke-width="1.5"/>
    <rect x="16" y="17" width="32" height="24" fill="#c3cdea"/>
    <circle cx="40" cy="24" r="3.5" fill="#fcefe2"/>
    <path d="M16 41l10-12 7 8 5-5 10 9z" fill="#759484"/>`),

  terminal: tile("#24242A", `
    <path d="M16 27l9 7-9 7" stroke="#9fe0a5" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M30 43h16" stroke="#9fe0a5" stroke-width="3.5" stroke-linecap="round"/>`),

  settings: tile("#b4b5c4", `
    <g transform="translate(32 32)" fill="#ececf3">
      ${[0, 45, 90, 135].map((r) => `<rect x="-4" y="-21" width="8" height="42" rx="2" transform="rotate(${r})"/>`).join("")}
      <circle r="15"/>
    </g>
    <circle cx="32" cy="32" r="6" fill="#8d8ea0"/>`),

  help: tile("#6C91CF", `
    <text x="32" y="44" text-anchor="middle" font-size="34" font-weight="700" fill="#fff" font-family="Georgia, serif">?</text>`),

  // Small menu bar glyphs
  logo: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15V8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M8 9C8 5 5 3 2 3c0 4 2 6 6 6zM8 8c0-3 2-5 6-5 0 3-2 5-6 5z" fill="currentColor"/></svg>`,
  wifi: `<svg viewBox="0 0 18 14" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M1.5 5a11 11 0 0 1 15 0"/><path d="M4.3 8a7 7 0 0 1 9.4 0"/></g><circle cx="9" cy="11.2" r="1.7" fill="currentColor"/></svg>`,
  battery: `<svg viewBox="0 0 26 13" aria-hidden="true"><rect x=".75" y=".75" width="21.5" height="11.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="2.5" y="2.5" width="14" height="8" rx="1.6" fill="currentColor"/><path d="M24 4.5v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
};

// ---------- Finder: category "document" icons ----------
// `kind` comes from the database, so it is only used to LOOK UP one of these
// fixed strings — it is never inserted into the SVG itself.
export const KIND_COLORS = {
  story: "#6C91CF", song: "#b57fc4", image: "#5f9b78", data: "#d99a4e", other: "#8e8fa3",
};
const EMBLEMS = {
  story: `<path d="M22 29h20M22 35h20M22 41h13" stroke="{c}" stroke-width="2.6" stroke-linecap="round"/>`,
  song:  `<circle cx="26.5" cy="42" r="4.2" fill="{c}"/><circle cx="38.5" cy="39" r="4.2" fill="{c}"/><path d="M30.5 42V28l12-3v14" stroke="{c}" stroke-width="2.6" fill="none" stroke-linejoin="round"/>`,
  image: `<rect x="20" y="26" width="24" height="18" rx="2.5" fill="none" stroke="{c}" stroke-width="2.4"/><circle cx="37" cy="31.5" r="2.3" fill="{c}"/><path d="M21.5 43l7-8 5 5 3-3 6 6z" fill="{c}"/>`,
  data:  `<path d="M23 43v-7M29.5 43V30M36 43v-9M42.5 43V27" stroke="{c}" stroke-width="3.6" stroke-linecap="round"/>`,
  other: `<circle cx="24" cy="35" r="2.8" fill="{c}"/><circle cx="32" cy="35" r="2.8" fill="{c}"/><circle cx="40" cy="35" r="2.8" fill="{c}"/>`,
};

export function fileIcon(kind) {
  const k = Object.hasOwn(KIND_COLORS, kind) ? kind : "other";
  const c = KIND_COLORS[k];
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <path d="M15 5h25l13 13v39a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" fill="#fff" stroke="#c4c5d4" stroke-width="1.5"/>
    <path d="M40 5v10a3 3 0 0 0 3 3h10" fill="#ececf3" stroke="#c4c5d4" stroke-width="1.5" stroke-linejoin="round"/>
    ${EMBLEMS[k].replaceAll("{c}", c)}
    <rect x="18" y="50" width="29" height="4" rx="2" fill="${c}" opacity=".35"/>
  </svg>`;
}

// ---------- Finder: small UI glyphs (16px, use currentColor) ----------
const g = (inner, fill = "none") =>
  `<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="${fill}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export const GLYPHS = {
  search:  g(`<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>`),
  grid:    g(`<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>`),
  list:    g(`<path d="M5.5 4h8.5M5.5 8h8.5M5.5 12h8.5"/><circle cx="2.5" cy="4" r=".6" fill="currentColor"/><circle cx="2.5" cy="8" r=".6" fill="currentColor"/><circle cx="2.5" cy="12" r=".6" fill="currentColor"/>`),
  filter:  g(`<path d="M2 3.5h12l-4.5 5.2V13l-3-1.5V8.7z"/>`),
  all:     g(`<rect x="2.5" y="4.5" width="11" height="9" rx="1.5"/><path d="M4.5 2.5h7"/>`),
  recent:  g(`<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>`),
  popular: g(`<path d="M8 14.5c3 0 5-2 5-4.8C13 6 9.5 4.8 9 1.5 7 3 6.5 5 7 7 5.8 6.6 5.2 5.6 5 4.5 3.8 5.8 3 7.6 3 9.7c0 2.8 2 4.8 5 4.8z"/>`),
  star:    g(`<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>`),
  starFill: g(`<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>`, "currentColor"),
  heart:   g(`<path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z"/>`),
  link:    g(`<path d="M6.5 3.5H3.5v9h9v-3M9 2.5h4.5V7M13.5 2.5L7.5 8.5"/>`),
  chevron: g(`<path d="M5 6.5l3 3 3-3"/>`),
};
