const MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape a value for use inside HTML text or a quoted attribute. */
export function esc(v) {
  return v == null ? "" : String(v).replace(/[&<>"']/g, (c) => MAP[c]);
}

const SKIP = new Set(["the", "a", "an", "lil", "da"]);

/** Up to two characters for a picture-less portrait: "The Notorious B.I.G." → "NB". */
export function initials(name) {
  const words = String(name || "")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  const kept = words.filter((w) => !SKIP.has(w.toLowerCase()));
  const use = kept.length ? kept : words;
  if (!use.length) return "?";
  if (use.length === 1) return use[0].slice(0, 2).toUpperCase();
  return (use[0][0] + use[1][0]).toUpperCase();
}

/** "Big L" → "big-l" */
export function slugify(name) {
  const s = String(name || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return s || "rapper";
}

/** The link itself if it is https, otherwise null. */
export function safeHttps(url) {
  return typeof url === "string" && /^https:\/\//i.test(url.trim()) ? url.trim() : null;
}
