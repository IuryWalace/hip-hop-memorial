import {
  ready, db, SITE_NAME, collection, doc, getDoc, onSnapshot, query, orderBy, updateDoc, increment,
} from "./firebase.js";
import { esc, initials } from "./lib/text.js";
import { youtubeId, embedUrl } from "./lib/youtube.js";
import { decadeOf, yearOf, formatDate } from "./lib/dates.js";
import { REGIONS } from "./lib/rapper.js";

{
  const $ = (id) => document.getElementById(id);
  const wall = $("wall"), timeline = $("timeline"), status = $("status"), panel = $("panel");
  let all = [];
  let view = "wall";
  let openId = null;
  let firstData = true;
  let lastSig = "";
  const photoCache = new Map(); // key -> Promise<string|null>

  $("site-name").textContent = SITE_NAME;
  document.title = `${SITE_NAME} — a memorial to the rappers we lost`;
  $("region").insertAdjacentHTML("beforeend", REGIONS.map((r) => `<option>${esc(r)}</option>`).join(""));

  const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const say = (text) => { status.textContent = text; status.hidden = !text; };
  const flameSvg = `<svg width="14" height="20" viewBox="-15 -54 30 56" aria-hidden="true"><path d="M0,-52 C15,-30 13,-9 0,-4 C-13,-9 -15,-30 0,-52 Z" fill="currentColor"/></svg>`;

  function years(r) {
    const d = yearOf(r.deathDate);
    if (r.birthDate) return `${yearOf(r.birthDate)} – ${d}`;
    return r.age != null ? `Died ${d}, age ${r.age}` : `Died ${d}`;
  }

  function filtered() {
    const q = fold($("q").value.trim());
    const dec = $("decade").value, reg = $("region").value;
    return all.filter((r) =>
      (!q || fold(r.stageName).includes(q) || fold(r.realName).includes(q)) &&
      (!dec || decadeOf(r.deathDate) === dec) &&
      (!reg || r.region === reg));
  }

  // ---------- pictures ----------
  function photo(r) {
    if (!r.hasPhoto) return Promise.resolve(null);
    const key = `${r.id}@${r.updatedAt?.seconds ?? ""}`;
    if (!photoCache.has(key)) {
      photoCache.set(key, getDoc(doc(db, "photos", r.id))
        .then((s) => {
          const url = s.exists() ? s.data().data : null;
          return typeof url === "string" && url.startsWith("data:image/") ? url : null;
        })
        .catch(() => null));
    }
    return photoCache.get(key);
  }

  function fillPortrait(el, r) {
    photo(r).then((url) => {
      if (!url || !el.isConnected || el.querySelector("img")) return;
      const img = new Image();
      img.alt = `Portrait of ${r.stageName}`;
      img.decoding = "async";
      img.src = url;
      el.replaceChildren(img);
    });
  }

  const lazy = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      lazy.unobserve(e.target);
      const r = all.find((x) => x.id === e.target.dataset.photo);
      if (r) fillPortrait(e.target, r);
    }
  }, { rootMargin: "300px" });

  const portrait = (r) =>
    `<div class="portrait" data-photo="${esc(r.id)}"><span class="ini" aria-hidden="true">${esc(initials(r.stageName))}</span></div>`;

  // ---------- wall and timeline ----------
  function render() {
    const list = filtered();
    const n = all.length;
    $("count").textContent = n ? `${n} ${n === 1 ? "name" : "names"} on the wall` : "";

    if (!n) say("No names on the wall yet.");
    else if (!list.length) say("No one matches that search.");
    else say("");

    wall.hidden = view !== "wall";
    timeline.hidden = view !== "timeline";

    if (view === "wall") {
      lazy.disconnect();
      wall.innerHTML = list.map((r) => `
        <button class="card" type="button" data-id="${esc(r.id)}">
          ${portrait(r)}
          <div class="meta">
            <h3>${esc(r.stageName)}</h3>
            <div class="years">${esc(years(r))}</div>
            ${r.from ? `<div class="from">${esc(r.from)}</div>` : ""}
          </div>
        </button>`).join("");
      wall.querySelectorAll("[data-photo]").forEach((el) => lazy.observe(el));
    } else {
      const byYear = new Map();
      for (const r of list) {
        const y = yearOf(r.deathDate);
        if (!byYear.has(y)) byYear.set(y, []);
        byYear.get(y).push(r);
      }
      timeline.innerHTML = [...byYear].map(([y, rs]) => `
        <div class="tl-year">
          <h3>${esc(y)}</h3>
          <div class="tl-names">${rs.map((r) =>
            `<button type="button" data-id="${esc(r.id)}">${esc(r.stageName)}</button>`).join("")}</div>
        </div>`).join("");
    }
  }

  function updateDecades() {
    const sel = $("decade"), keep = sel.value;
    const decs = [...new Set(all.map((r) => decadeOf(r.deathDate)))].sort().reverse();
    sel.innerHTML = `<option value="">All decades</option>` +
      decs.map((d) => `<option${d === keep ? " selected" : ""}>${esc(d)}</option>`).join("");
  }

  // ---------- panel ----------
  const lit = (id) => { try { return localStorage.getItem(`lit:${id}`) === "1"; } catch { return false; } };

  function panelHtml(r) {
    const facts = [
      ["Real name", r.realName],
      ["Born", r.birthDate && formatDate(r.birthDate)],
      ["Died", formatDate(r.deathDate)],
      ["Age", r.age != null ? String(r.age) : ""],
      ["From", r.from],
      ["Region", r.region],
      ["Cause of death", r.causeOfDeath],
      ["Affiliations", (r.affiliations || []).join(", ")],
    ].filter(([, v]) => v);
    const songs = (r.songs || []).map((s) => ({ ...s, vid: youtubeId(s.url) })).filter((s) => s.vid);
    const releases = r.releases || [];
    const candles = r.candles || 0;

    return `
      <div class="panel-top">
        ${portrait(r)}
        <div>
          <h2 id="panel-name">${esc(r.stageName)}</h2>
          ${r.realName ? `<div class="real">${esc(r.realName)}</div>` : ""}
          <div class="dates">${esc(years(r))}</div>
          <dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
          <div class="panel-actions">
            <button type="button" id="candle" class="primary"${lit(r.id) ? " disabled" : ""}>
              ${flameSvg} ${lit(r.id) ? "Candle lit" : "Light a candle"}</button>
            <span id="candle-count">${esc(candles)} ${candles === 1 ? "candle" : "candles"}</span>
            <button type="button" id="share">Copy link</button>
          </div>
        </div>
      </div>
      ${r.bio ? `<section><h3>About</h3><p class="bio">${esc(r.bio)}</p></section>` : ""}
      ${releases.length ? `<section><h3>Notable releases</h3><ul class="releases">${releases.map((x) => `
        <li><span class="yr">${esc(x.year ?? "")}</span><span>${esc(x.title)}</span><span class="ty">${esc(x.type)}</span></li>`).join("")}</ul></section>` : ""}
      ${songs.length ? `<section><h3>Songs</h3><div class="songs">${songs.map((s) => `
        <div class="song">
          <iframe src="${embedUrl(s.vid)}" title="${esc(s.title)}" loading="lazy"
            allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
          <p>${esc(s.title)}</p>
        </div>`).join("")}</div></section>` : ""}`;
  }

  function openPanel(id) {
    const r = all.find((x) => x.id === id);
    if (!r) return;
    openId = id;
    $("panel-body").innerHTML = panelHtml(r);
    fillPortrait($("panel-body").querySelector("[data-photo]"), r);
    if (!panel.open) panel.showModal();
    if (location.hash.slice(1) !== id) history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  }

  function refreshCandles() {
    const r = all.find((x) => x.id === openId);
    const el = $("candle-count");
    if (r && el) el.textContent = `${r.candles || 0} ${(r.candles || 0) === 1 ? "candle" : "candles"}`;
  }

  panel.addEventListener("close", () => {
    openId = null;
    $("panel-body").replaceChildren();
    history.replaceState(null, "", location.pathname + location.search);
  });
  panel.addEventListener("click", async (e) => {
    if (e.target === panel) return panel.close();
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.id === "panel-close") panel.close();
    if (btn.id === "candle" && openId) {
      const id = openId;
      btn.disabled = true;
      try {
        await updateDoc(doc(db, "rappers", id), { candles: increment(1) });
        try { localStorage.setItem(`lit:${id}`, "1"); } catch {}
        btn.innerHTML = `${flameSvg} Candle lit`;
      } catch {
        btn.disabled = false;
        btn.textContent = "Couldn't light it. Try again";
      }
    }
    if (btn.id === "share") {
      try {
        await navigator.clipboard.writeText(location.href);
        btn.textContent = "Link copied";
      } catch {
        btn.textContent = location.href;
      }
    }
  });

  function openFromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && id !== openId) openPanel(id);
  }
  window.addEventListener("hashchange", openFromHash);

  // ---------- controls ----------
  const pick = (e) => {
    const b = e.target.closest("[data-id]");
    if (b) openPanel(b.dataset.id);
  };
  wall.addEventListener("click", pick);
  timeline.addEventListener("click", pick);
  $("q").addEventListener("input", render);
  $("decade").addEventListener("change", render);
  $("region").addEventListener("change", render);
  for (const v of ["wall", "timeline"]) {
    $(`view-${v}`).addEventListener("click", () => {
      view = v;
      $("view-wall").setAttribute("aria-pressed", v === "wall");
      $("view-timeline").setAttribute("aria-pressed", v === "timeline");
      render();
    });
  }

  // ---------- data ----------
  if (!ready) {
    say("This memorial isn't set up yet.");
  } else {
    const slow = setTimeout(() => say("Still loading… check your connection."), 10000);
    onSnapshot(query(collection(db, "rappers"), orderBy("deathDate", "desc")), (snap) => {
      clearTimeout(slow);
      all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      // A candle lit by someone else changes only "candles": update the count, don't rebuild the wall.
      const sig = JSON.stringify(all.map(({ candles, ...rest }) => rest));
      if (sig === lastSig) return refreshCandles();
      lastSig = sig;
      updateDecades();
      render();
      if (firstData) { firstData = false; openFromHash(); }
      else if (openId) {
        if (all.some((x) => x.id === openId)) refreshCandles();
        else panel.close();
      }
    }, () => {
      clearTimeout(slow);
      say("Couldn't load the memorial right now. Please try again later.");
    });
  }
}
