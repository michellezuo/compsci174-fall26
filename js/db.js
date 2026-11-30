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

// Newest 200 posts.
export function fetchPosts() {
  return db
    .from("posts")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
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

// When ANYONE in class posts or likes, the database tells every open
// page, so the wall updates without refreshing.
export function subscribeToPosts(onChange) {
  return db
    .channel("wall")
    .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, onChange)
    .subscribe();
}
