// Building post cards. Anything a person typed is shown with textContent,
// NEVER innerHTML. (Ask in class: why does that matter?)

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

// Build ONE post card. onLike(post.id, button) is called when ♥ is clicked.
export function renderPost(post, onLike) {
  const card = document.createElement("article");
  card.className = "post";

  const kind = document.createElement("span");
  kind.className = "kind";
  kind.textContent = post.kind;
  card.append(kind);

  const title = document.createElement("h3");
  title.textContent = post.title;
  card.append(title);

  const link = post.link ? safeLink(post.link) : null;
  if (link && post.kind === "image" && looksLikeImage(link)) {
    const img = document.createElement("img");
    img.src = link;
    img.alt = post.title;
    img.loading = "lazy";
    card.append(img);
  }

  if (post.body) {
    const body = document.createElement("p");
    body.className = "body";
    body.textContent = post.body;
    card.append(body);
  }

  if (link) {
    const a = document.createElement("a");
    a.href = link;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Open ↗";
    card.append(a);
  }

  const footer = document.createElement("footer");
  const who = document.createElement("span");
  const when = new Date(post.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  who.textContent = `${post.author} · ${when}`;

  const likeBtn = document.createElement("button");
  likeBtn.className = "like";
  likeBtn.type = "button";
  likeBtn.textContent = `♥ ${post.likes}`;
  likeBtn.addEventListener("click", () => onLike(post.id, likeBtn));

  footer.append(who, likeBtn);
  card.append(footer);
  return card;
}
