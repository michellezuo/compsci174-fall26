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
