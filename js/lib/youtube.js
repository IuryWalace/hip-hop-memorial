const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const ID = /^[A-Za-z0-9_-]{11}$/;

/** The 11-character video id of a YouTube link, or null. */
export function youtubeId(raw) {
  if (typeof raw !== "string") return null;
  let u;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;

  let id = null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (host.endsWith("youtu.be")) id = parts[0];
  else if (parts[0] === "watch") id = u.searchParams.get("v");
  else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1];

  return id && ID.test(id) ? id : null;
}

export function embedUrl(id) {
  return `https://www.youtube-nocookie.com/embed/${id}`;
}
