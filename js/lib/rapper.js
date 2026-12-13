import { youtubeId } from "./youtube.js";
import { ageAtDeath, isIsoDate, isYearOnly } from "./dates.js";

export const REGIONS = ["East Coast", "West Coast", "South", "Midwest", "International"];
export const RELEASE_TYPES = ["Album", "Mixtape", "EP", "Single"];

/** "  Kaio_RIP " → "kaio_rip"; null unless 3–20 of a–z, 0–9, _. */
export function normalizeUsername(raw) {
  const s = String(raw ?? "").trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(s) ? s : null;
}

const str = (v) => (v == null ? "" : String(v).trim());
const num = (v) => {
  const s = str(v);
  return s === "" ? null : Number(s);
};

/** Trim every field, drop empty list rows and work out the age from the dates when possible. */
export function cleanRapper(r = {}) {
  const birthDate = str(r.birthDate);
  const deathDate = str(r.deathDate);
  const fromDates = ageAtDeath(birthDate, deathDate);
  return {
    stageName: str(r.stageName),
    realName: str(r.realName),
    birthDate,
    deathDate,
    age: fromDates ?? num(r.age),
    region: str(r.region),
    from: str(r.from),
    causeOfDeath: str(r.causeOfDeath),
    affiliations: (r.affiliations || []).map(str).filter(Boolean),
    bio: str(r.bio),
    releases: (r.releases || [])
      .map((x) => ({ title: str(x.title), year: num(x.year), type: str(x.type) || "Album" }))
      .filter((x) => x.title),
    songs: (r.songs || [])
      .map((x) => ({ title: str(x.title), url: str(x.url) }))
      .filter((x) => x.title || x.url),
  };
}

/** Check a cleaned rapper. Errors are written for the person filling the form. */
export function validateRapper(r) {
  const e = [];
  if (!r.stageName) e.push("Add a stage name.");
  if (r.stageName.length > 80) e.push("The stage name is too long (80 characters at most).");
  if (!r.deathDate) e.push("Add a death date.");
  const deathOk = isIsoDate(r.deathDate) || isYearOnly(r.deathDate);
  if (r.deathDate && !deathOk) e.push("The death date isn't a real date.");
  if (r.birthDate && !isIsoDate(r.birthDate)) e.push("The birth date isn't a real date.");
  else if (r.birthDate && deathOk && r.birthDate.slice(0, r.deathDate.length) > r.deathDate)
    e.push("The birth date is after the death date.");
  if (r.age != null && !(Number.isInteger(r.age) && r.age >= 0 && r.age <= 120))
    e.push("The age must be a whole number from 0 to 120.");
  if (r.region && !REGIONS.includes(r.region)) e.push("Pick a region from the list.");
  if (r.bio.length > 3000) e.push("The bio is too long (3000 characters at most).");
  r.releases.forEach((x, i) => {
    if (!RELEASE_TYPES.includes(x.type)) e.push(`Release ${i + 1}: pick a type from the list.`);
    if (x.year != null && !(Number.isInteger(x.year) && x.year >= 1970 && x.year <= 2100))
      e.push(`Release ${i + 1}: the year must be between 1970 and 2100.`);
  });
  r.songs.forEach((x, i) => {
    if (!x.title) e.push(`Song ${i + 1}: add the song title.`);
    if (!youtubeId(x.url)) e.push(`Song ${i + 1}: that isn't a YouTube video link.`);
  });
  return { ok: e.length === 0, errors: e };
}
