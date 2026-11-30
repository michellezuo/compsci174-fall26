// Safety checks shared by Finder and post windows.
// Anything a person typed is shown with textContent, NEVER innerHTML.
// (Ask in class: why does that matter?)

// Only allow real web links (blocks tricks like "javascript:" links).
export function safeLink(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export function looksLikeImage(url) {
  return /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(url);
}
