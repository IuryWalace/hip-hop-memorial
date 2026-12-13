const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

function parts(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === "string" ? s : "");
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { y, mo, d };
}

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(s) {
  return parts(s) !== null;
}

/** Whole years between birth and death, or null when birth is missing, invalid or later. */
export function ageAtDeath(birth, death) {
  const b = parts(birth), d = parts(death);
  if (!b || !d) return null;
  let age = d.y - b.y;
  if (d.mo < b.mo || (d.mo === b.mo && d.d < b.d)) age--;
  return age < 0 ? null : age;
}

export function yearOf(date) {
  return String(date).slice(0, 4);
}

export function decadeOf(date) {
  return `${Math.floor(+yearOf(date) / 10) * 10}s`;
}

/** True for a year on its own, used when only the year of death is known. */
export function isYearOnly(s) {
  return typeof s === "string" && /^\d{4}$/.test(s);
}

/** "September 13, 1996", or "2003" when only the year is known. */
export function formatDate(date) {
  if (isYearOnly(date)) return date;
  const p = parts(date);
  return p ? `${MONTHS[p.mo - 1]} ${p.d}, ${p.y}` : "";
}
