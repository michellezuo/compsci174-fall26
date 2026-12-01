// =====================================================================
// DATABASE — everything that talks to Supabase lives in this file.
// Don't change anything marked DATABASE. The database expects these exact
// names: table "posts"; columns author, kind, title, body, link, likes,
// created_at; function "like_post".
// =====================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// DATABASE: your instructor gives you these two values. They point at the
// SHARED class database. (Yes, it's fine that this key is public —
// ask in class why!)
const SUPABASE_URL = "https://bpairtdwmmvhvzicysyg.supabase.co";
const SUPABASE_KEY = "sb_publishable_Tqgj-0TD68-Q5d5bZHWPzw_PNMooDjR";

export const isConfigured = !SUPABASE_URL.startsWith("PASTE");

const db = isConfigured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// All posts, newest first, fetched in pages of 1000 (Supabase's default
// maximum per request). A class wall usually needs just one request.
// Resolves to { data, error } like other Supabase calls.
const PAGE_SIZE = 1000;
const MAX_POSTS = 5000;   // safety cap
export async function fetchPosts() {
  const rows = [];
  for (let from = 0; from < MAX_POSTS; from += PAGE_SIZE) {
    const { data, error } = await db
      .from("posts")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })        // stable order across pages
      .range(from, from + PAGE_SIZE - 1);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return { data: rows, error: null };
}

// newPost = { author, kind, title, body, link }
export function insertPost(newPost) {
  return db.from("posts").insert(newPost).select().single();
}

// "rpc" calls a function that lives inside the database.
// We can't just change the likes number directly — the database
// doesn't allow updates. (Why might that be a good rule?)
// Resolves to { data: newLikeCount, error }.
export function likePostRpc(id) {
  return db.rpc("like_post", { post_id: id });
}

// ---------------------------------------------------------------------
// DATABASE: editing & deleting your own posts.
// These functions only exist after the migration in
// supabase/migrations/20261130120000_post_edit_keys.sql has been applied.
// The database checks the edit key — the website can't skip that check.
// ---------------------------------------------------------------------

// Publish a post together with its edit key (only a hash is stored).
// Resolves to { data: newPostRow, error }.
export function createPostWithKey(newPost, editKey) {
  return db.rpc("create_post", {
    p_author: newPost.author,
    p_kind: newPost.kind,
    p_title: newPost.title,
    p_body: newPost.body,
    p_link: newPost.link,
    p_edit_key: editKey,
  });
}

// fields = { kind, title, body, link }. Resolves to { data: updatedRow, error }.
export function updatePostRpc(id, editKey, fields) {
  return db.rpc("update_post", {
    p_post_id: id,
    p_edit_key: editKey,
    p_kind: fields.kind,
    p_title: fields.title,
    p_body: fields.body,
    p_link: fields.link,
  });
}

// Resolves to { data: true, error }.
export function deletePostRpc(id, editKey) {
  return db.rpc("delete_post", { p_post_id: id, p_edit_key: editKey });
}

// True when an error means "that database function doesn't exist (yet)".
export function isMissingFunction(error) {
  return error?.code === "PGRST202" || /could not find the function/i.test(error?.message ?? "");
}

// When ANYONE in class posts or likes, the database tells every open
// page, so the wall updates without refreshing.
export function subscribeToPosts(onChange) {
  return db
    .channel("wall")
    .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, onChange)
    .subscribe();
}
