import {
  ready, ownerSet, db, auth, OWNER_UID, SITE_NAME,
  collection, doc, getDoc, setDoc, deleteDoc, onSnapshot, query, orderBy,
  serverTimestamp, runTransaction, writeBatch,
  onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
} from "./firebase.js";
import { esc, initials, slugify } from "./lib/text.js";
import { cleanRapper, validateRapper, normalizeUsername, REGIONS, RELEASE_TYPES } from "./lib/rapper.js";
import { ageAtDeath, yearOf } from "./lib/dates.js";
import { shrinkImage } from "./lib/image.js";

{
  const $ = (id) => document.getElementById(id);
  const SECTIONS = ["loading", "s-setup", "s-signin", "s-username", "s-waiting", "s-dash"];
  const show = (id) => SECTIONS.forEach((s) => { $(s).hidden = s !== id; });
  const form = $("rform");
  document.title = `Admin — ${SITE_NAME}`;

  let me = null;          // { uid, username, owner }
  let rappers = [];
  let editing = null;     // rapper being edited, or null for a new one
  let photoData;          // undefined: unchanged, string: new picture, null: removed
  let unsubs = [];

  const AUTH_ERRORS = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account with that email. Press “Create account”.",
    "auth/email-already-in-use": "There's already an account with that email. Press “Sign in”.",
    "auth/weak-password": "The password needs at least 6 characters.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/missing-password": "Type a password.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
    "auth/unauthorized-domain": "This website's address isn't allowed to sign in yet. See SETUP.md, step 3.",
    "auth/operation-not-allowed": "This sign-in method isn't turned on yet. See SETUP.md, step 3.",
    "auth/popup-blocked": "The sign-in window was blocked. Allow pop-ups for this site and try again.",
  };
  const authMsg = (e) => AUTH_ERRORS[e?.code] || `Something went wrong (${e?.code || e?.message || "unknown"}).`;

  // ---------- confirm dialog ----------
  function ask(title, text, yes = "Delete") {
    const d = $("confirm");
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = text;
    $("confirm-yes").textContent = yes;
    d.showModal();
    return new Promise((res) => {
      const done = (v) => { d.close(); $("confirm-yes").onclick = $("confirm-no").onclick = null; res(v); };
      $("confirm-yes").onclick = () => done(true);
      $("confirm-no").onclick = () => done(false);
      d.oncancel = () => done(false);
    });
  }

  // ---------- auth state ----------
  async function handleUser(user) {
    unsubs.forEach((u) => u());
    unsubs = [];
    me = null;
    $("signout").hidden = !user;
    if (!user) return show("s-signin");
    show("loading");
    try {
      const u = await getDoc(doc(db, "users", user.uid));
      if (!u.exists()) return show("s-username");
      const owner = ownerSet && user.uid === OWNER_UID;
      me = { uid: user.uid, username: u.data().username, owner };
      $("signout").textContent = `Sign out (${me.username})`;
      const admin = owner || (await getDoc(doc(db, "admins", user.uid))).exists();
      if (!admin) {
        $("me-name").textContent = me.username;
        $("owner-help").hidden = ownerSet;
        $("my-uid").textContent = user.uid;
        return show("s-waiting");
      }
      startDashboard();
    } catch (e) {
      show("s-waiting");
      $("me-name").textContent = "…";
      $("owner-help").hidden = false;
      $("my-uid").textContent = user.uid;
      console.error(e);
    }
  }

  // ---------- sign in ----------
  const signinMsg = (t) => { $("signin-msg").textContent = t; };
  $("google").addEventListener("click", async () => {
    signinMsg("");
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) { if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") signinMsg(authMsg(e)); }
  });
  $("email-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    signinMsg("");
    try { await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value); }
    catch (err) { signinMsg(authMsg(err)); }
  });
  $("email-up").addEventListener("click", async () => {
    signinMsg("");
    if (!$("email-form").reportValidity()) return;
    try { await createUserWithEmailAndPassword(auth, $("email").value.trim(), $("password").value); }
    catch (err) { signinMsg(authMsg(err)); }
  });
  $("email-reset").addEventListener("click", async () => {
    const email = $("email").value.trim();
    if (!email) return signinMsg("Type your email first, then press “Forgot password”.");
    try { await sendPasswordResetEmail(auth, email); signinMsg("Check your email for a link to reset your password."); }
    catch (err) { signinMsg(authMsg(err)); }
  });
  $("signout").addEventListener("click", () => signOut(auth));

  // ---------- username ----------
  $("username-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("username-msg");
    const name = normalizeUsername($("username").value);
    if (!name) return (msg.textContent = "Use 3–20 characters: lowercase letters, numbers and _.");
    const uid = auth.currentUser.uid;
    msg.textContent = "Saving…";
    try {
      await runTransaction(db, async (tx) => {
        const taken = await tx.get(doc(db, "usernames", name));
        if (taken.exists()) throw new Error("taken");
        tx.set(doc(db, "usernames", name), { uid });
        tx.set(doc(db, "users", uid), { username: name });
      });
      msg.textContent = "";
      handleUser(auth.currentUser);
    } catch (err) {
      msg.textContent = err.message === "taken"
        ? "That username is taken. Try another."
        : `Couldn't save it (${err.code || err.message}).`;
    }
  });

  $("copy-uid").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText($("my-uid").textContent); e.target.textContent = "Copied"; }
    catch { e.target.textContent = "Select and copy it"; }
  });

  // ---------- dashboard ----------
  function startDashboard() {
    show("s-dash");
    $("s-admins").hidden = !me.owner;
    $("s-form").hidden = true;
    unsubs.push(onSnapshot(query(collection(db, "rappers"), orderBy("deathDate", "desc")), (snap) => {
      rappers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderList();
    }, (e) => { $("rempty").hidden = false; $("rempty").textContent = `Couldn't load the list (${e.code || e.message}).`; }));
    if (me.owner) {
      unsubs.push(onSnapshot(collection(db, "admins"), (snap) => renderAdmins(snap.docs.map((d) => ({ uid: d.id, ...d.data() })))));
    }
  }

  function renderList() {
    const q = $("filter").value.trim().toLowerCase();
    const list = rappers.filter((r) => !q || r.stageName.toLowerCase().includes(q) || (r.realName || "").toLowerCase().includes(q));
    $("rcount").textContent = `(${rappers.length})`;
    $("rempty").hidden = rappers.length > 0;
    $("rlist").innerHTML = list.map((r) => `
      <li>
        <span class="thumb" aria-hidden="true">${esc(initials(r.stageName))}</span>
        <span class="grow"><strong>${esc(r.stageName)}</strong><br><span class="hint">${esc(r.birthDate ? `${yearOf(r.birthDate)} – ${yearOf(r.deathDate)}` : `Died ${yearOf(r.deathDate)}`)}${r.from ? ` · ${esc(r.from)}` : ""}</span></span>
        <button type="button" data-edit="${esc(r.id)}">Edit</button>
        <button type="button" class="danger" data-del="${esc(r.id)}">Delete</button>
      </li>`).join("");
  }
  $("filter").addEventListener("input", renderList);

  $("rlist").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const r = rappers.find((x) => x.id === (b.dataset.edit || b.dataset.del));
    if (!r) return;
    $("list-msg").textContent = "";
    if (b.dataset.edit) return openForm(r);
    if (await ask(`Delete ${r.stageName}?`, "This removes them from the wall for everyone, with their picture and candles. It can't be undone.")) {
      const batch = writeBatch(db);
      batch.delete(doc(db, "rappers", r.id));
      batch.delete(doc(db, "photos", r.id));
      try { await batch.commit(); if (editing?.id === r.id) closeForm(); }
      catch (err) { $("list-msg").textContent = `Couldn't delete (${err.code || err.message}).`; }
    }
  });

  // ---------- form rows ----------
  const typeOptions = (sel) => RELEASE_TYPES.map((t) => `<option${t === sel ? " selected" : ""}>${esc(t)}</option>`).join("");
  const removeBtn = `<button type="button" data-remove aria-label="Remove this row">✕</button>`;
  const ROW = {
    aff: (v = "") => `<div class="row one"><input data-f="name" value="${esc(v)}" placeholder="Crew, group or label" aria-label="Affiliation">${removeBtn}</div>`,
    rel: (v = {}) => `<div class="row"><input data-f="title" value="${esc(v.title || "")}" placeholder="Title" aria-label="Release title">
      <input data-f="year" type="number" inputmode="numeric" min="1970" max="2100" value="${esc(v.year ?? "")}" placeholder="Year" aria-label="Release year">
      <select data-f="type" aria-label="Release type">${typeOptions(v.type || "Album")}</select>${removeBtn}</div>`,
    song: (v = {}) => `<div class="row song-row"><input data-f="title" value="${esc(v.title || "")}" placeholder="Song title" aria-label="Song title">
      <input data-f="url" type="url" value="${esc(v.url || "")}" placeholder="https://youtu.be/…" aria-label="YouTube link">${removeBtn}</div>`,
  };
  const addRow = (kind, v) => $(`${kind === "aff" ? "aff" : kind === "rel" ? "rel" : "song"}-rows`).insertAdjacentHTML("beforeend", ROW[kind](v));
  $("aff-add").addEventListener("click", () => addRow("aff"));
  $("rel-add").addEventListener("click", () => addRow("rel"));
  $("song-add").addEventListener("click", () => addRow("song"));
  form.addEventListener("click", (e) => { if (e.target.closest("[data-remove]")) e.target.closest(".row").remove(); });
  const rowsOf = (id) => [...$(id).querySelectorAll(".row")].map((row) =>
    Object.fromEntries([...row.querySelectorAll("[data-f]")].map((i) => [i.dataset.f, i.value])));

  form.region.insertAdjacentHTML("beforeend", REGIONS.map((r) => `<option>${esc(r)}</option>`).join(""));

  const yearOnly = $("year-only");
  const deathValue = () => (yearOnly.checked ? form.deathYear.value.trim() : form.deathDate.value);
  const syncYearOnly = () => {
    $("death-date-wrap").hidden = yearOnly.checked;
    $("death-year-wrap").hidden = !yearOnly.checked;
    syncAge();
  };
  yearOnly.addEventListener("change", syncYearOnly);

  const syncAge = () => {
    const a = ageAtDeath(form.birthDate.value, deathValue());
    if (a != null) form.age.value = a;
    form.age.readOnly = a != null;
  };
  form.birthDate.addEventListener("change", syncAge);
  form.deathDate.addEventListener("change", syncAge);
  form.deathYear.addEventListener("input", syncAge);

  // ---------- picture ----------
  function setPreview(url) {
    $("preview").hidden = !url;
    $("remove-photo").hidden = !url;
    if (url) $("preview").src = url; else $("preview").removeAttribute("src");
  }
  form.photo.addEventListener("change", async () => {
    const f = form.photo.files[0];
    if (!f) return;
    try {
      photoData = await shrinkImage(f);
      setPreview(photoData);
      showErrors([]);
    } catch (e) {
      form.photo.value = "";
      showErrors([e.message]);
    }
  });
  $("remove-photo").addEventListener("click", () => { photoData = null; form.photo.value = ""; setPreview(null); });

  // ---------- open / close / save ----------
  function openForm(r = null) {
    editing = r;
    photoData = undefined;
    form.reset();
    showErrors([]);
    $("form-title").textContent = r ? `Edit ${r.stageName}` : "Add a rapper";
    for (const k of ["stageName", "realName", "birthDate", "deathDate", "from", "region", "causeOfDeath", "bio"]) form[k].value = r?.[k] ?? "";
    const yo = /^\d{4}$/.test(r?.deathDate || "");
    yearOnly.checked = yo;
    form.deathYear.value = yo ? r.deathDate : "";
    if (yo) form.deathDate.value = "";
    form.age.value = r?.age ?? "";
    syncYearOnly();
    for (const id of ["aff-rows", "rel-rows", "song-rows"]) $(id).replaceChildren();
    (r?.affiliations?.length ? r.affiliations : [""]).forEach((v) => addRow("aff", v));
    (r?.releases?.length ? r.releases : [{}]).forEach((v) => addRow("rel", v));
    (r?.songs?.length ? r.songs : [{}]).forEach((v) => addRow("song", v));
    setPreview(null);
    if (r?.hasPhoto) {
      getDoc(doc(db, "photos", r.id)).then((s) => {
        const url = s.exists() ? s.data().data : null;
        if (editing === r && photoData === undefined && typeof url === "string" && url.startsWith("data:image/")) setPreview(url);
      }).catch(() => {});
    }
    $("s-form").hidden = false;
    $("s-form").scrollIntoView({ behavior: "smooth", block: "start" });
    form.stageName.focus({ preventScroll: true });
  }
  function closeForm() {
    editing = null;
    $("s-form").hidden = true;
  }
  $("add").addEventListener("click", () => openForm(null));
  $("cancel").addEventListener("click", closeForm);

  function showErrors(list) {
    $("form-errors").innerHTML = list.map((e) => `<li>${esc(e)}</li>`).join("");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const c = cleanRapper({
      stageName: form.stageName.value, realName: form.realName.value,
      birthDate: form.birthDate.value, deathDate: deathValue(), age: form.age.value,
      region: form.region.value, from: form.from.value, causeOfDeath: form.causeOfDeath.value, bio: form.bio.value,
      affiliations: rowsOf("aff-rows").map((x) => x.name),
      releases: rowsOf("rel-rows"),
      songs: rowsOf("song-rows"),
    });
    const v = validateRapper(c);
    if (!v.ok) return showErrors(v.errors);
    showErrors([]);

    const save = $("save");
    save.disabled = true;
    save.textContent = "Saving…";
    const id = editing?.id || `${slugify(c.stageName)}-${Math.random().toString(36).slice(2, 6)}`;
    const hasPhoto = photoData === undefined ? !!editing?.hasPhoto : !!photoData;
    const data = { ...c, hasPhoto, updatedAt: serverTimestamp(), updatedBy: me.username };
    try {
      const batch = writeBatch(db);
      if (typeof photoData === "string") batch.set(doc(db, "photos", id), { data: photoData });
      if (photoData === null) batch.delete(doc(db, "photos", id));
      if (editing) batch.update(doc(db, "rappers", id), data);
      else batch.set(doc(db, "rappers", id), { ...data, candles: 0, createdAt: serverTimestamp() });
      await batch.commit();
      closeForm();
    } catch (err) {
      showErrors([`Couldn't save (${err.code || err.message}). Check your connection and try again.`]);
    } finally {
      save.disabled = false;
      save.textContent = "Save";
    }
  });

  // ---------- admins (owner only) ----------
  function renderAdmins(list) {
    $("alist").innerHTML = list.length
      ? list.map((a) => `<li><span class="grow"><strong>${esc(a.username)}</strong></span>
          <button type="button" class="danger" data-uid="${esc(a.uid)}" data-name="${esc(a.username)}">Remove</button></li>`).join("")
      : `<li class="hint">No admins yet. It's just you.</li>`;
  }
  $("admin-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("admin-msg");
    const name = normalizeUsername($("admin-name").value);
    if (!name) return (msg.textContent = "That isn't a valid username.");
    msg.textContent = "Looking them up…";
    try {
      const s = await getDoc(doc(db, "usernames", name));
      if (!s.exists()) return (msg.textContent = `No one has the username “${name}” yet. They need to sign in on this page once first.`);
      const uid = s.data().uid;
      if (uid === me.uid) return (msg.textContent = "That's you. You're the owner already.");
      await setDoc(doc(db, "admins", uid), { username: name, addedAt: serverTimestamp() });
      $("admin-name").value = "";
      msg.textContent = `${name} is now an admin.`;
    } catch (err) {
      msg.textContent = `Couldn't add them (${err.code || err.message}).`;
    }
  });
  $("alist").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-uid]");
    if (!b) return;
    if (await ask(`Remove ${b.dataset.name}?`, "They won't be able to add or edit rappers any more. What they already added stays.", "Remove")) {
      try { await deleteDoc(doc(db, "admins", b.dataset.uid)); }
      catch (err) { $("admin-msg").textContent = `Couldn't remove them (${err.code || err.message}).`; }
    }
  });

  // ---------- start ----------
  if (!ready) show("s-setup");
  else onAuthStateChanged(auth, handleUser);
}
