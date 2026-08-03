/* =========================================================
   Through My Eyes — app logic
   ========================================================= */
"use strict";
const $ = id => document.getElementById(id);
const KEY_STATE = "tme_state_v1";
const KEY_MEMS  = "tme_memories_v1";

/* ---------- tiny helpers ---------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const svg = (i, w = 22) => `<svg style="width:${w}px;height:${w}px"><use href="#i-${i}"/></svg>`;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = iso => { if (!iso) return "someday"; const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : "")); if (isNaN(d)) return iso; return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };
const timeGreeting = () => { const h = new Date().getHours(); return h < 5 ? "Still up, love" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

let toastTimer;
function toast(msg, ms = 2600) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms);
}

/* ---------- state ---------- */
function defaultState() {
  return {
    visited: false, hisName: "", herName: "",
    passEnabled: false, passHash: "", passSalt: "",
    favorites: [], wins: [], moodCount: 0,
    reasonsShuffle: false, reasonIdx: 0, reasonOrder: null
  };
}
let state = loadState();
function loadState() {
  try { const p = JSON.parse(localStorage.getItem(KEY_STATE)); return p ? Object.assign(defaultState(), p) : defaultState(); }
  catch (e) { return defaultState(); }
}
function save() { try { localStorage.setItem(KEY_STATE, JSON.stringify(state)); } catch (e) { toast("Storage is full — try exporting & removing some photos"); } }
let memories = loadMems();
function loadMems() { try { return JSON.parse(localStorage.getItem(KEY_MEMS)) || []; } catch (e) { return []; } }
function saveMems() { try { localStorage.setItem(KEY_MEMS, JSON.stringify(memories)); } catch (e) { toast("Couldn't save — storage is full"); } }

/* ---------- IndexedDB media vault ---------- */
const mediaDB = (() => {
  let db = null;
  function open() {
    return new Promise((res, rej) => {
      if (db) return res(db);
      const r = indexedDB.open("tme-media", 1);
      r.onupgradeneeded = e => e.target.result.createObjectStore("media");
      r.onsuccess = e => { db = e.target.result; res(db); };
      r.onerror = () => rej(r.error);
    });
  }
  function tx(mode) { return open().then(d => { const t = d.transaction("media", mode); return { t, store: t.objectStore("media") }; }); }
  return {
    put(key, blob) { return tx("readwrite").then(({ t, store }) => { store.put(blob, key); return new Promise(res => { t.oncomplete = res; }); }); },
    get(key) { return tx("readonly").then(({ t, store }) => new Promise((res, rej) => { const g = store.get(key); g.onsuccess = () => res(g.result || null); g.onerror = () => rej(g.error); })); },
    del(key) { return tx("readwrite").then(({ t, store }) => { store.delete(key); return new Promise(res => { t.oncomplete = res; }); }); },
    clear() { return tx("readwrite").then(({ t, store }) => { store.clear(); return new Promise(res => { t.oncomplete = res; }); }); }
  };
})();

/* ---------- passcode (SHA-256 via WebCrypto) ---------- */
async function hashPass(code, salt) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + "::" + code));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    let h = 5381, s = salt + "::" + code;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return "f" + h.toString(16);
  }
}

/* ---------- favorites ---------- */
function isFav(type, key) { return state.favorites.some(f => f.type === type && f.key === key); }
function favKey(type, text) { return type + "|" + text; }
function toggleFav(type, key, text, extra) {
  const i = state.favorites.findIndex(f => f.type === type && f.key === key);
  if (i >= 0) { state.favorites.splice(i, 1); save(); toast("Removed from favorites"); return false; }
  state.favorites.push(Object.assign({ type, key, text }, extra || {})); save();
  toast("Kept close to you 🤍"); return true;
}

/* ---------- routing ---------- */
const SCREENS = ["home", "openwhen", "letters", "memories", "more", "reasons", "wins", "moods", "affirmations", "favorites", "settings"];
const NAV = { home: "home", openwhen: "openwhen", letters: "letters", memories: "memories", more: "more" };
let rendered = {};
function go(name) {
  if (!SCREENS.includes(name)) name = "home";
  SCREENS.forEach(s => $("screen-" + s).classList.toggle("active", s === name));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", NAV[b.dataset.nav] === name));
  window.scrollTo({ top: 0, behavior: "instant" });
  if (name === "home") paintHome();
  if (name === "openwhen" && !rendered.ow) { rendered.ow = true; renderOpenWhen(); }
  if (name === "letters" && !rendered.letters) { rendered.letters = true; renderLetters(); }
  if (name === "memories") renderMemories();
  if (name === "reasons" && !rendered.reasons) { rendered.reasons = true; renderReason(); }
  if (name === "wins") renderWins();
  if (name === "moods") renderMoods();
  if (name === "affirmations" && !rendered.aff) { rendered.aff = true; renderAffirmations(); }
  if (name === "favorites") renderFavorites();
  if (name === "settings") renderSettings();
}

/* ---------- floating hearts ---------- */
function startHearts() {
  const wrap = $("floatHearts");
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const glyphs = ["❤", "🤍", "💗", "💛", "💜", "🩷"];
  for (let i = 0; i < 14; i++) {
    const el = document.createElement("i");
    el.textContent = glyphs[i % glyphs.length];
    el.style.left = (4 + Math.random() * 92) + "%";
    el.style.fontSize = (12 + Math.random() * 16) + "px";
    el.style.animationDuration = (14 + Math.random() * 16) + "s";
    el.style.animationDelay = (-Math.random() * 26) + "s";
    wrap.appendChild(el);
  }
}

/* ---------- confetti ---------- */
function confetti(n = 70) {
  const wrap = $("confetti");
  const colors = ["#E89A8F", "#F1CF9B", "#A9B79E", "#D98263", "#C3A9D8", "#F6D79B"];
  for (let i = 0; i < n; i++) {
    const c = document.createElement("div");
    c.className = "conf";
    c.style.left = Math.random() * 100 + "vw";
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = (2.2 + Math.random() * 2) + "s";
    c.style.animationDelay = (Math.random() * 0.8) + "s";
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    wrap.appendChild(c);
    setTimeout(() => c.remove(), 6200);
  }
}

/* =========================================================
   HOME
   ========================================================= */
const dayOfYear = () => { const n = new Date(); return Math.floor((n - new Date(n.getFullYear(), 0, 0)) / 864e5); };
function todayAff() { return AFFIRMATIONS[dayOfYear() % AFFIRMATIONS.length]; }

function paintHome() {
  const name = state.hisName ? ", " + state.hisName : "";
  $("homeDate").textContent = timeGreeting() + name + " ❤️";
  const aff = todayAff();
  const affEl = $("affText"); if (affEl.textContent !== aff) affEl.textContent = aff;
  $("affHeart").classList.toggle("on", isFav("affirmation", aff));
  paintQuickMoods();
  paintQuickGrid();
}

function paintQuickMoods() {
  const picks = ["anxious", "sad", "overwhelmed", "lonely", "happy"];
  $("moodQuick").innerHTML = picks.map(m => {
    const mood = MOODS.find(x => x.id === m);
    return `<button class="chip" data-mood="${m}"><span class="e">${mood.emoji}</span>${mood.name}</button>`;
  }).join("");
  document.querySelectorAll("#moodQuick .chip").forEach(c => c.addEventListener("click", () => startMood(c.dataset.mood)));
}

function paintQuickGrid() {
  const tiles = [
    { n: "reasons", label: "Reasons I Love You", sub: "100 of them", cls: "ti-rose", icon: "heart" },
    { n: "openwhen", label: "Open When…", sub: "letters for real moments", cls: "ti-tea", icon: "env" },
    { n: "letters", label: "Letters to You", sub: "straight from my heart", cls: "ti-lav", icon: "book" },
    { n: "memories", label: "Our Timeline", sub: "happiest moments", cls: "ti-blu", icon: "cam" },
    { n: "wins", label: "Your Wins", sub: "celebrate every one", cls: "ti-sand", icon: "spark" },
    { n: "favorites", label: "Your Favorites", sub: "what helped the most", cls: "ti-sage", icon: "heart-o" }
  ];
  $("quickGrid").innerHTML = tiles.map(t =>
    `<button class="tile" data-nav2="${t.n}"><div class="ti ${t.cls}">${svg(t.icon, 22)}</div><div><div class="tl">${t.label}</div><div class="ts">${t.sub}</div></div></button>`
  ).join("");
  document.querySelectorAll("#quickGrid [data-nav2]").forEach(b => b.addEventListener("click", () => go(b.dataset.nav2)));
}

function paintMoreGrid() {
  const tiles = [
    { n: "moods", label: "Mood Check-in", sub: "I'll hold it with you", cls: "ti-rose", icon: "spark" },
    { n: "affirmations", label: "Daily Affirmations", sub: "what you must remember", cls: "ti-tea", icon: "spark" },
    { n: "reasons", label: "Reasons I Love You", sub: "100 of them", cls: "ti-sand", icon: "heart" },
    { n: "favorites", label: "Your Favorites", sub: "kept close", cls: "ti-sage", icon: "heart-o" },
    { n: "settings", label: "Passcode & Privacy", sub: "keep us private", cls: "ti-blu", icon: "lock" },
    { n: "settings", label: "Backup & Reset", sub: "your data, your rules", cls: "ti-lav", icon: "dl" }
  ];
  $("moreGrid").innerHTML = tiles.map(t =>
    `<button class="tile" data-nav2="${t.n}"><div class="ti ${t.cls}">${svg(t.icon, 22)}</div><div><div class="tl">${t.label}</div><div class="ts">${t.sub}</div></div></button>`
  ).join("");
  document.querySelectorAll("#moreGrid [data-nav2]").forEach(b => b.addEventListener("click", () => go(b.dataset.nav2)));
}

/* =========================================================
   I NEED YOU RIGHT NOW
   ========================================================= */
let needCurrent = null;
function needYou() {
  const options = [{ type: "message", w: 5 }];
  if (REASONS.length) options.push({ type: "reason", w: 2 });
  if (memories.length) options.push({ type: "memory", w: 2 });
  options.push({ type: "letter", w: 2 });
  let total = options.reduce((a, o) => a + o.w, 0), r = Math.random() * total, pick = options[0];
  for (const o of options) { r -= o.w; if (r <= 0) { pick = o; break; } }

  $("needBadge").textContent = { message: "a message from me", reason: "a reason I love you", memory: "a memory of ours", letter: "a piece of a letter" }[pick.type];
  $("needCaption").hidden = true;

  if (pick.type === "reason") {
    const i = Math.floor(Math.random() * REASONS.length);
    needCurrent = { type: "reason", text: REASONS[i], key: "reason-" + i, meta: `reason #${i + 1} of ${REASONS.length}` };
  } else if (pick.type === "memory") {
    const m = memories[Math.floor(Math.random() * memories.length)];
    needCurrent = { type: "memory", key: "memory-" + m.id, text: m.caption || m.title, title: m.title, meta: fmtDate(m.date) };
    needCaption(m);
  } else if (pick.type === "letter") {
    const l = LETTERS[Math.floor(Math.random() * LETTERS.length)];
    const ps = l.paragraphs.slice(0, -1);
    const p = ps[Math.floor(Math.random() * ps.length)];
    needCurrent = { type: "letter", key: "letter-" + l.id, text: p, meta: "from: “" + l.title + "”", letter: l };
  } else {
    needCurrent = { type: "message", key: "message-" + uid(), text: RIGHT_NOW[Math.floor(Math.random() * RIGHT_NOW.length)], meta: "just me, thinking of you" };
  }

  $("needText").textContent = needCurrent.text;
  $("needMeta").textContent = needCurrent.meta;
  const fav = $("btnNeedFav");
  fav.classList.toggle("on", isFav(needCurrent.type, needCurrent.key));
  fav.innerHTML = svg(fav.classList.contains("on") ? "heart" : "heart-o", 18) + (fav.classList.contains("on") ? " Saved" : " Save");
  $("needOverlay").classList.add("open");
  void $("needText").offsetWidth;
  $("needText").style.animation = "none";
}

function needCaption(m) {
  const c = $("needCaption");
  if (!m.caption) { c.hidden = true; return; }
  c.hidden = false; c.textContent = "“" + m.caption + "”";
}
function showMemCover(memEl, key, kind) {
  if (!key) return;
  mediaDB.get(key).then(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const img = memEl; img.src = url;
    if (kind === "video") img.style.display = "none";
  });
}

/* =========================================================
   OPEN WHEN
   ========================================================= */
function renderOpenWhen() {
  $("owList").innerHTML = OPEN_WHEN.map((c, i) =>
    `<button class="ow-card ${c.cls}" data-ow="${i}" style="animation-delay:${i * 60}ms">
       <div class="ow-emoji">${c.emoji}</div>
       <div style="flex:1"><div class="ow-name">${c.name}</div><div class="ow-desc">${c.desc}</div></div>
       <div class="ow-arrow">${svg("chev", 18)}</div>
     </button>`
  ).join("");
  document.querySelectorAll("[data-ow]").forEach(b => b.addEventListener("click", () => openEnvelope(+b.dataset.ow)));
}

let owIdx = 0, owMsgIdx = 0, owOpened = false;
function openEnvelope(i) {
  owIdx = i; owMsgIdx = 0; owOpened = false;
  const cat = OPEN_WHEN[i];
  $("envCat").textContent = cat.emoji + "  " + cat.name;
  paintEnvMsg();
  $("envBox").classList.remove("env-open");
  $("envActions").hidden = true;
  $("envHint").textContent = "tap the envelope to open it 🤍";
  $("envOverlay").classList.add("open");
}
function paintEnvMsg() {
  const cat = OPEN_WHEN[owIdx];
  $("envMsg").textContent = cat.messages[owMsgIdx];
  $("envDots").innerHTML = cat.messages.map((_, i) => `<span class="env-dot ${i === owMsgIdx ? "on" : ""}"></span>`).join("");
  const key = "ow-" + cat.id + "-" + owMsgIdx;
  const on = isFav("ow", key);
  $("envFav").classList.toggle("on", on);
  $("envFav").innerHTML = svg(on ? "heart" : "heart-o", 18) + (on ? " Saved" : " Save");
}
function openEnvelopeNow() {
  if (owOpened) return;
  owOpened = true;
  $("envBox").classList.add("env-open");
  $("envActions").hidden = false;
  $("envHint").textContent = OPEN_WHEN[owIdx].messages.length > 1 ? "there's more inside — tap “another”" : "this one is yours alone 🤍";
}

/* =========================================================
   LETTERS
   ========================================================= */
function renderLetters() {
  $("lettersList").innerHTML = LETTERS.map((l, i) =>
    `<button class="letter-card" data-letter="${i}" style="animation-delay:${i * 70}ms">
       <div class="letter-ico">${l.emoji}</div>
       <div><div class="letter-name">${l.title}</div><div class="letter-line">${l.date}</div></div>
       <div style="margin-left:auto;color:var(--rose-deep)">${svg("chev", 18)}</div>
     </button>`
  ).join("");
  document.querySelectorAll("[data-letter]").forEach(b => b.addEventListener("click", () => openLetter(+b.dataset.letter)));
}
function openLetter(i) {
  const l = LETTERS[i];
  $("letterTitle").textContent = l.title;
  $("letterDate").textContent = l.date;
  $("letterBody").innerHTML = l.paragraphs.map((p, pi) => `<p class="${pi === 0 ? "drop" : ""}">${esc(p)}</p>`).join("")
    + `<div class="sig">${esc(l.closing || "— yours")}</div>`
    + `<div class="close-line">🤍 ${esc(l.title)} 🤍</div>`;
  const lf = isFav("letter", "letter-" + l.id);
  $("letterFav").classList.toggle("on", lf);
  $("letterFav").innerHTML = svg(lf ? "heart" : "heart-o", 19);
  $("letterOverlay").classList.add("open");
}

/* =========================================================
   MEMORIES
   ========================================================= */
function renderMemories() {
  const wrap = $("memWrap");
  if (!memories.length) {
    wrap.innerHTML = `<div class="mem-empty">
      <div class="big">📸</div>
      <h4>No memories yet</h4>
      <p>This is where our happiest moments will live. Tap the <b>＋</b> above to add the first one — a photo, a caption, even a voice note of a moment I never want to forget.</p>
    </div>`;
    return;
  }
  wrap.innerHTML = memories.map((m, i) => `
    <div class="mem-item stagger" data-mem="${m.id}" style="animation-delay:${Math.min(i, 6) * 60}ms">
      <div class="mem-media" id="mm-${m.id}">${coverFallback(m)}</div>
      <div class="mem-body">
        <div class="mem-title">${esc(m.title)}</div>
        <div class="mem-caption">${esc(m.caption) || ""}</div>
        <div class="mem-meta">
          <span class="mem-date">${svg("cal", 13)} ${fmtDate(m.date)}</span>
          <div class="mem-actions">
            ${m.audioKey ? `<button class="mini-btn" data-play="${m.id}" aria-label="Play voice note">${svg("play", 15)}</button>` : ""}
            <button class="mini-btn star ${isFav("memory", "memory-" + m.id) ? "on" : ""}" data-fav="${m.id}" aria-label="Favorite">${svg("heart-o", 15)}</button>
          </div>
        </div>
      </div>
    </div>`).join("");

  memories.forEach(m => loadMemMedia(m));
  wrap.querySelectorAll("[data-fav]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const m = memories.find(x => x.id === b.dataset.fav);
    const on = toggleFav("memory", "memory-" + m.id, m.title, { memoryId: m.id });
    b.classList.toggle("on", on);
    b.innerHTML = svg(on ? "heart" : "heart-o", 15);
  }));
  wrap.querySelectorAll("[data-play]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const m = memories.find(x => x.id === b.dataset.play);
    playAudio(m.audioKey);
  }));
  wrap.querySelectorAll("[data-mem]").forEach(el => el.addEventListener("click", () => openMemDetail(el.dataset.mem)));
}
function coverFallback(m) {
  const glyph = m.emoji || "🤍";
  return `<span class="mem-media nophoto">${glyph}</span>`;
}
function loadMemMedia(m) {
  if (!m.mediaKey) return;
  mediaDB.get(m.mediaKey).then(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const el = $("mm-" + m.id); if (!el) return;
    const isVid = m.kind === "video";
    el.innerHTML = "";
    if (isVid) {
      const v = document.createElement("video"); v.src = url; v.controls = false; v.muted = true; v.preload = "metadata";
      v.style.cssText = "width:100%;height:200px;object-fit:cover;background:#000";
      v.addEventListener("loadedmetadata", () => { v.currentTime = Math.min(0.2, (v.duration || 0) / 2); });
      el.appendChild(v);
    } else {
      const img = document.createElement("img"); img.src = url; img.alt = m.title; img.className = "mem-media";
      el.appendChild(img);
    }
  });
}
function openMemDetail(id) {
  const m = memories.find(x => x.id === id); if (!m) return;
  $("memDetTitle").textContent = m.title;
  $("memDetCaption").textContent = m.caption || "";
  $("memDetDate").innerHTML = svg("cal", 13) + " " + fmtDate(m.date);
  const media = $("memDetMedia");
  media.innerHTML = "";
  if (m.mediaKey) {
    mediaDB.get(m.mediaKey).then(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      if (m.kind === "video") {
        const v = document.createElement("video"); v.src = url; v.controls = true; v.style.cssText = "width:100%;height:230px;object-fit:cover";
        media.appendChild(v);
      } else {
        const img = document.createElement("img"); img.src = url; img.alt = m.title; img.className = "mem-media";
        media.appendChild(img);
      }
    });
  } else media.innerHTML = coverFallback(m).replace("nophoto", "nophoto");
  if (m.audioKey) {
    const b = document.createElement("button");
    b.className = "btn btn-soft btn-sm"; b.textContent = "🎧 Listen to my voice";
    b.style.width = "100%"; b.style.margin = "10px 0 0";
    b.addEventListener("click", () => playAudio(m.audioKey));
    media.appendChild(b);
  }
  const fav = $("memDetFav");
  fav.classList.toggle("on", isFav("memory", "memory-" + m.id));
  fav.innerHTML = svg(isFav("memory", "memory-" + m.id) ? "heart" : "heart-o", 15);
  $("memDetail").classList.add("open");
  $("memDetDel").onclick = async () => {
    if (!confirm("Delete this memory forever?")) return;
    if (m.mediaKey) mediaDB.del(m.mediaKey).catch(() => {});
    if (m.audioKey) mediaDB.del(m.audioKey).catch(() => {});
    state.favorites = state.favorites.filter(f => !(f.type === "memory" && f.memoryId === m.id));
    memories = memories.filter(x => x.id !== m.id);
    saveMems(); save(); closeOverlays(); renderMemories(); toast("Memory set free, kept in our hearts");
  };
  $("memDetFav").onclick = () => {
    const on = toggleFav("memory", "memory-" + m.id, m.title, { memoryId: m.id });
    fav.classList.toggle("on", on); fav.innerHTML = svg(on ? "heart" : "heart-o", 15);
  };
}
function playAudio(key) {
  mediaDB.get(key).then(blob => {
    if (!blob) { toast("Can't find that voice note"); return; }
    const a = new Audio(URL.createObjectURL(blob)); a.play().catch(() => toast("Tap again to play"));
    toast("Playing 🤍");
  });
}

/* ---------- add memory ---------- */
let memDraftMedia = null, memDraftKind = null, memDraftAudio = null;
let mediaRec = null, recChunks = [], recStream = null;

function openMemModal() {
  memDraftMedia = null; memDraftKind = null; memDraftAudio = null;
  $("memTitle").value = ""; $("memCaption").value = "";
  $("memDate").value = todayISO();
  $("memFile").value = ""; $("memFileHint").textContent = "Tap to choose from your gallery 📷"; $("memFilePrev").innerHTML = "";
  $("recState").textContent = "Not recorded yet"; $("btnPlayRec").style.display = "none";
  $("memModal").classList.add("open");
}
function handleMemFile(file) {
  const isVid = file.type.startsWith("video");
  if (isVid) {
    if (file.size > 20 * 1024 * 1024) { toast("Videos under 20 MB work best"); return; }
    memDraftMedia = file; memDraftKind = "video";
    const url = URL.createObjectURL(file);
    $("memFilePrev").innerHTML = `<video src="${url}" controls></video>`; $("memFileHint").textContent = file.name;
    return;
  }
  if (!file.type.startsWith("image")) { toast("Choose a photo or video"); return; }
  const img = new Image();
  const url0 = URL.createObjectURL(file);
  img.onload = () => {
    const MAX = 1000;
    let { width: w, height: h } = img;
    if (w > MAX || h > MAX) { const s = Math.min(MAX / w, MAX / h); w = Math.round(w * s); h = Math.round(h * s); }
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(img, 0, 0, w, h);
    cv.toBlob(b => {
      memDraftMedia = b; memDraftKind = "photo";
      $("memFilePrev").innerHTML = `<img src="${URL.createObjectURL(b)}">`;
      $("memFileHint").textContent = file.name;
    }, "image/jpeg", 0.74);
  };
  img.src = url0;
}
async function startRec() {
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast("Voice notes aren't supported in this browser yet"); return; }
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) { toast("Microphone needs permission"); return; }
  const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find(m => MediaRecorder.isTypeSupported(m)) || "";
  mediaRec = new MediaRecorder(recStream, mime ? { mimeType: mime } : undefined);
  recChunks = [];
  mediaRec.ondataavailable = e => { if (e.data.size) recChunks.push(e.data); };
  mediaRec.onstop = () => {
    const blob = new Blob(recChunks, { type: mediaRec.mimeType || "audio/webm" });
    memDraftAudio = blob;
    $("recState").textContent = "Recorded ✓ (" + Math.max(1, Math.round(blob.size / 16000)) + "s)";
    $("btnPlayRec").style.display = "inline-flex";
    recStream.getTracks().forEach(t => t.stop());
  };
  mediaRec.start();
  const btn = $("btnRec");
  btn.textContent = "⏹ Stop";
  let sec = 0;
  btn.onclick = () => stopRec();
  const timer = setInterval(() => {
    sec++;
    $("recState").textContent = "Recording… " + sec + "s";
    if (sec >= 60) stopRec();
  }, 1000);
  window.__recTimer = timer;
  btn.onclick = () => { clearInterval(timer); stopRec(); };
  toast("Recording… tap Stop when done");
}
function stopRec() {
  if (window.__recTimer) { clearInterval(window.__recTimer); window.__recTimer = null; }
  if (mediaRec && mediaRec.state !== "inactive") mediaRec.stop();
  $("btnRec").textContent = "🎙️ Record";
}
async function saveMemory() {
  const title = $("memTitle").value.trim() || "A memory of us";
  const caption = $("memCaption").value.trim();
  const date = $("memDate").value || todayISO();
  const m = { id: uid(), title, caption, date, kind: memDraftKind || "note", createdAt: Date.now() };
  try {
    if (memDraftMedia) { m.mediaKey = "media-" + m.id; await mediaDB.put(m.mediaKey, memDraftMedia); }
    if (memDraftAudio) { m.audioKey = "voice-" + m.id; await mediaDB.put(m.audioKey, memDraftAudio); }
  } catch (e) { toast("Couldn't save media — storage full?"); return; }
  memories.unshift(m);
  saveMems();
  $("memModal").classList.remove("open");
  renderMemories();
  confetti(40);
  toast("Kept forever, my love 💗");
}

/* =========================================================
   WINS
   ========================================================= */
function renderWins() {
  const wrap = $("winsWrap");
  const n = state.wins.length;
  if (!n) {
    wrap.innerHTML = `<div class="mem-empty"><div class="big">🌟</div><h4>No wins celebrated yet</h4><p>Every little thing counts — getting out of bed, sending that message, choosing to try again. Add your first win and I'll celebrate it with you.</p></div>`;
    return;
  }
  wrap.innerHTML = `<div class="badge-count">💛 ${n} win${n > 1 ? "s" : ""} so far — I'm counting every one</div>` +
    state.wins.slice().reverse().map((w, i) => `
    <div class="win-item" style="animation-delay:${Math.min(i, 6) * 50}ms">
      <div class="win-trophy">🌟</div>
      <div style="flex:1"><div class="win-text">${esc(w.text)}</div><div class="win-date">${svg("cal", 12)} ${fmtDate(w.date)}</div></div>
      <button class="mini-btn win-del" data-wdel="${w.id}" aria-label="Delete win">${svg("trash", 15)}</button>
    </div>`).join("");
  wrap.querySelectorAll("[data-wdel]").forEach(b => b.addEventListener("click", () => {
    state.wins = state.wins.filter(x => x.id !== b.dataset.wdel); save(); renderWins(); toast("Removed (you're still amazing)");
  }));
}
function addWin() {
  const text = $("winText").value.trim();
  if (!text) { toast("Tell me what you did — even small"); return; }
  state.wins.push({ id: uid(), text, date: todayISO() });
  save();
  $("winModal").classList.remove("open");
  $("winText").value = "";
  renderWins();
  confetti(90);
  toast("I'M SO PROUD OF YOU 💛");
}

/* =========================================================
   MOODS
   ========================================================= */
function renderMoods() {
  $("moodsGrid").innerHTML = MOODS.map((m, i) =>
    `<button class="mood-tile" data-mood="${m.id}" style="animation-delay:${i * 35}ms"><span class="e">${m.emoji}</span>${m.name}</button>`
  ).join("");
  document.querySelectorAll("[data-mood]").forEach(b => b.addEventListener("click", () => startMood(b.dataset.mood)));
  $("moodHistory").textContent = state.moodCount ? `You've checked in ${state.moodCount} time${state.moodCount > 1 ? "s" : ""} — I've been here every time 🤍` : "";
}
function startMood(id) {
  const mood = MOODS.find(x => x.id === id); if (!mood) return;
  state.moodCount++; save();
  $("moodRespEmoji").textContent = mood.emoji;
  $("moodRespName").textContent = mood.name;
  $("moodRespMsg").textContent = mood.message;
  $("moodRespTouch").textContent = "🫂 " + mood.touch;
  $("moodRespAction").innerHTML = "💫 <b>Try this:</b> " + mood.action;
  $("moodRespAff").textContent = mood.affirmation;
  const on = isFav("affirmation", mood.affirmation);
  $("moodAffFav").classList.toggle("on", on);
  $("moodOverlay").classList.add("open");
  $("moodResp").hidden = true;
  $("breatheCircle").style.display = "grid";
  const circle = $("breatheCircle"), hint = $("breatheHint");
  circle.textContent = "breathe";
  hint.textContent = "in…";
  let t = 0;
  const tick = setInterval(() => {
    t++;
    hint.textContent = t <= 2 ? "in…" : t === 3 ? "hold…" : t === 4 ? "and out…" : "one more…";
    if (t === 3) circle.textContent = "hold";
    if (t === 4) circle.textContent = "out";
    if (t > 6) { clearInterval(tick); circle.style.display = "none"; $("moodResp").hidden = false; }
  }, 1000);
  $("moodAffFav").onclick = () => {
    const on2 = toggleFav("affirmation", mood.affirmation, mood.affirmation);
    $("moodAffFav").classList.toggle("on", on2);
  };
}

/* =========================================================
   AFFIRMATIONS
   ========================================================= */
function renderAffirmations() {
  const today = todayAff();
  $("affList").innerHTML = "<div class='aff-card' style='margin-bottom:18px'>" +
    "<div class='aff-label'>today's whisper</div>" +
    `<div class='aff-text'>${esc(today)}</div>` +
    "<div class='aff-sub'>Repeat it once. I'll wait.</div></div>" +
    AFFIRMATIONS.map((a, i) => `
    <div class="fav-item" style="animation-delay:${i * 30}ms">
      <span class="fav-type">affirmation</span>
      <div class="fav-text">${esc(a)}</div>
      <button class="mini-btn star ${isFav("affirmation", a) ? "on" : ""}" data-aff="${i}" aria-label="Favorite">${svg(isFav("affirmation", a) ? "heart" : "heart-o", 15)}</button>
    </div>`).join("");
  document.querySelectorAll("[data-aff]").forEach(b => b.addEventListener("click", () => {
    const a = AFFIRMATIONS[+b.dataset.aff];
    const on = toggleFav("affirmation", a, a);
    b.classList.toggle("on", on); b.innerHTML = svg(on ? "heart" : "heart-o", 15);
  }));
}

/* =========================================================
   FAVORITES
   ========================================================= */
const FAV_BADGE = { affirmation: "affirmation", reason: "reason", message: "message", letter: "letter", ow: "open-when", memory: "memory" };
function renderFavorites() {
  const wrap = $("favWrap");
  if (!state.favorites.length) {
    wrap.innerHTML = `<div class="mem-empty"><div class="big">🤍</div><h4>Nothing saved yet</h4><p>When you find a message that helps, tap the heart and I'll keep it safe here for you — like a shelf of everything that worked.</p></div>`;
    return;
  }
  wrap.innerHTML = state.favorites.slice().reverse().map((f, i) => {
    let body = `<div class="fav-text">${esc(f.text)}</div>`;
    if (f.type === "letter") body = `<div><div class="letter-name">${esc(f.text)}</div><div class="letter-line">tap to read the whole letter 📖</div></div>`;
    return `<div class="fav-item" data-favopen="${f.type}:${esc(f.key)}" style="animation-delay:${Math.min(i, 6) * 50}ms">
      <span class="fav-type">${FAV_BADGE[f.type] || f.type}</span>${body}
      <button class="mini-btn star on" data-favdel="${esc(f.key)}" aria-label="Remove">${svg("heart", 15)}</button>
    </div>`;
  }).join("");
  wrap.querySelectorAll("[data-favdel]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const f = state.favorites.find(x => x.key === b.dataset.favdel);
    if (f) toggleFav(f.type, f.key, f.text);
    renderFavorites();
  }));
  wrap.querySelectorAll("[data-favopen]").forEach(el => el.addEventListener("click", () => {
    const [type, key] = el.dataset.favopen.split(":");
    const f = state.favorites.find(x => x.type === type && x.key === key);
    if (!f) return;
    if (type === "letter") { const li = LETTERS.findIndex(l => l.id === f.key.replace("letter-", "")); if (li >= 0) openLetter(li); }
    else if (type === "memory" && f.memoryId) openMemDetail(f.memoryId);
    else if (type === "ow") { /* read again from the source */ }
  }));
}

/* =========================================================
   SETTINGS
   ========================================================= */
function renderSettings() {
  $("setHisName").value = state.hisName;
  $("setHerName").value = state.herName;
  $("passState").textContent = state.passEnabled ? "On — this world is ours alone" : "Off";
  $("switchPass").classList.toggle("on", state.passEnabled);
  $("switchPass").setAttribute("aria-checked", state.passEnabled ? "true" : "false");
  $("rowChangePass").hidden = !state.passEnabled;
}

/* ---------- passcode ---------- */
let passFlow = null, passEntry = [];
function buildKeypad(el, onDigit) {
  el.innerHTML = "";
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
  keys.forEach(k => {
    const b = document.createElement("button");
    b.className = "key" + (k === "⌫" ? " key-back" : "");
    b.textContent = k;
    if (k === "") { b.style.visibility = "hidden"; }
    b.addEventListener("click", () => onDigit(k));
    el.appendChild(b);
  });
}
function paintDots(el, filled, err) {
  el.innerHTML = "";
  const n = passFlow === "unlock" ? 4 : 4;
  for (let i = 0; i < n; i++) {
    const d = document.createElement("span");
    d.className = "gate-dot" + (i < filled ? " on" : "") + ((err && i === filled) ? " err" : "");
    el.appendChild(d);
  }
}
function openPassFlow(mode) {
  passFlow = mode; passEntry = [];
  const modal = $("passModal");
  if (mode === "unlock") {
    $("passModalTitle").textContent = "Welcome back, love";
    $("passModalSub").textContent = "Enter your passcode";
  } else if (mode === "set") {
    $("passModalTitle").textContent = "Set your passcode";
    $("passModalSub").textContent = "4 digits, just for this little world";
  } else if (mode === "confirm") {
    $("passModalTitle").textContent = "One more time";
    $("passModalSub").textContent = "Confirm your passcode";
  } else if (mode === "verify") {
    $("passModalTitle").textContent = "Your current passcode";
    $("passModalSub").textContent = "Just to be sure it's you";
  }
  paintDots($("passDots"), 0, false);
  modal.classList.add("open");
}
async function onPassDigit(k) {
  if (k === "⌫") { passEntry.pop(); paintDots($("passDots"), passEntry.length, false); return; }
  if (k === "" ) return;
  passEntry.push(k);
  paintDots($("passDots"), passEntry.length, false);
  if (passEntry.length === 4) {
    const code = passEntry.join("");
    if (passFlow === "set") {
      passFlow = "confirm"; passEntry = []; paintDots($("passDots"), 0, false);
      $("passModalTitle").textContent = "One more time";
      $("passModalSub").textContent = "Confirm your passcode";
      window.__firstPass = code;
      return;
    }
    if (passFlow === "confirm") {
      if (code === window.__firstPass) {
        const salt = Math.random().toString(36).slice(2, 10);
        state.passHash = await hashPass(code, salt);
        state.passSalt = salt;
        state.passEnabled = true;
        save();
        $("passModal").classList.remove("open");
        renderSettings();
        toast("Locked with love 🔒");
      } else {
        paintDots($("passDots"), 4, true);
        setTimeout(() => { paintDots($("passDots"), 0, false); passEntry = []; $("passModalSub").textContent = "Didn't match — try again"; }, 500);
      }
      return;
    }
    if (passFlow === "verify") {
      const h = await hashPass(code, state.passSalt);
      if (h === state.passHash) {
        $("passModal").classList.remove("open");
        openPassFlow("set");
      } else {
        paintDots($("passDots"), 4, true);
        setTimeout(() => { paintDots($("passDots"), 0, false); passEntry = []; $("passModalSub").textContent = "That wasn't it"; }, 500);
      }
      return;
    }
    if (passFlow === "unlock") {
      const h = await hashPass(code, state.passSalt);
      if (h === state.passHash) {
        $("passModal").classList.remove("open");
        toast("Welcome back, love 🤍");
      } else {
        paintDots($("passDots"), 4, true);
        setTimeout(() => { paintDots($("passDots"), 0, false); passEntry = []; }, 500);
      }
    }
  }
}

/* ---------- gate ---------- */
function showGate() {
  $("gate").classList.add("show");
  paintDots($("gateDots"), 0, false);
  buildKeypad($("gateKeypad"), onGateDigit);
  if (!$("gateReset")) {
    const b = document.createElement("button");
    b.id = "gateReset";
    b.textContent = "Forgot? Start fresh";
    b.style.cssText = "margin-top:26px;font-size:12.5px;font-weight:700;color:var(--muted);text-decoration:underline";
    b.addEventListener("click", () => { if (confirm("Reset all data — this clears everything on this device, including the passcode and memories?")) { localStorage.removeItem(KEY_STATE); localStorage.removeItem(KEY_MEMS); mediaDB.clear().catch(() => {}); location.reload(); } });
    $("gate").appendChild(b);
  }
}
async function onGateDigit(k) {
  if (k === "⌫") { gateEntry.pop(); paintDots($("gateDots"), gateEntry.length, false); return; }
  if (k === "") return;
  gateEntry.push(k);
  paintDots($("gateDots"), gateEntry.length, false);
  if (gateEntry.length === 4) {
    const h = await hashPass(gateEntry.join(""), state.passSalt);
    if (h === state.passHash) { $("gate").classList.remove("show"); toast("Welcome back, love 🤍"); }
    else {
      paintDots($("gateDots"), 4, true);
      gateEntry = [];
      setTimeout(() => { paintDots($("gateDots"), 0, false); $("gateSub" ) && null; }, 480);
    }
  }
}
let gateEntry = [];

/* ---------- export / reset ---------- */
function exportData() {
  const data = {
    app: "Through My Eyes",
    exportedAt: new Date().toISOString(),
    greeting: "made with love, for you",
    names: { hisName: state.hisName, herName: state.herName },
    favorites: state.favorites,
    wins: state.wins,
    moodCheckins: state.moodCount,
    memories: memories.map(m => ({ title: m.title, caption: m.caption, date: m.date, kind: m.kind, hasMedia: !!m.mediaKey, hasVoice: !!m.audioKey })),
    reasons: REASONS.length,
    affirmations: AFFIRMATIONS.length
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "through-my-eyes-backup.json";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast("Backup downloaded 💾 (photos & voice notes stay on device)");
}

/* =========================================================
   BOOT
   ========================================================= */
function boot() {
  // static icons
  $("btnSettings").innerHTML = svg("lock", 19);
  $("btnMemAdd").innerHTML = svg("plus", 20);
  $("btnNeedClose").innerHTML = svg("x", 18);
  $("envClose").innerHTML = svg("x", 18);
  $("memModalClose").innerHTML = svg("x", 18);
  $("winModalClose").innerHTML = svg("x", 18);
  $("btnMoodClose").innerHTML = svg("x", 18);
  $("btnReasonShuffle").innerHTML = svg("shuf", 17);
  $("btnReasonFav").innerHTML = svg("heart-o", 17);
  $("btnReasonPrev").innerHTML = svg("back", 17);
  $("btnReasonNext").innerHTML = svg("chev", 17);
  $("letterFav").innerHTML = svg("heart-o", 19);
  $("envFav").innerHTML = svg("heart-o", 18) + " Save";
  $("btnNeedFav").innerHTML = svg("heart-o", 18) + " Save";
  $("affHeart").innerHTML = svg("heart-o", 18);

  // nav
  document.querySelectorAll(".nav-item").forEach(b => b.addEventListener("click", () => go(b.dataset.nav)));

  // home actions
  $("btnNeed").addEventListener("click", needYou);
  $("btnNeedAgain").addEventListener("click", needYou);
  $("btnNeedClose").addEventListener("click", () => $("needOverlay").classList.remove("open"));
  $("btnNeedFav").addEventListener("click", () => {
    if (!needCurrent) return;
    const on = toggleFav(needCurrent.type, needCurrent.key, needCurrent.text, needCurrent.letter ? { letterId: needCurrent.letter.id } : {});
    $("btnNeedFav").classList.toggle("on", on);
    $("btnNeedFav").innerHTML = svg(on ? "heart" : "heart-o", 18) + (on ? " Saved" : " Save");
  });
  $("affHeart").addEventListener("click", () => {
    const a = todayAff();
    const on = toggleFav("affirmation", a, a);
    $("affHeart").classList.toggle("on", on);
    $("affHeart").innerHTML = svg(on ? "heart" : "heart-o", 18);
  });
  $("btnSettings").addEventListener("click", () => go("settings"));

  // open when
  $("envBox").addEventListener("click", openEnvelopeNow);
  $("envClose").addEventListener("click", () => $("envOverlay").classList.remove("open"));
  $("envNext").addEventListener("click", () => {
    const cat = OPEN_WHEN[owIdx];
    owMsgIdx = (owMsgIdx + 1) % cat.messages.length;
    paintEnvMsg();
    const m = $("envMsg");
    m.style.animation = "none"; void m.offsetWidth; m.style.animation = "rise .45s ease both";
  });
  $("envFav").addEventListener("click", () => {
    const cat = OPEN_WHEN[owIdx];
    const key = "ow-" + cat.id + "-" + owMsgIdx;
    const on = toggleFav("ow", key, cat.messages[owMsgIdx]);
    $("envFav").classList.toggle("on", on);
    $("envFav").innerHTML = svg(on ? "heart" : "heart-o", 18) + (on ? " Saved" : " Save");
  });

  // letters
  $("letterClose").addEventListener("click", () => $("letterOverlay").classList.remove("open"));
  $("letterFav").addEventListener("click", () => {
    const li = LETTERS.findIndex(l => l.title === $("letterTitle").textContent);
    if (li < 0) return;
    const l = LETTERS[li];
    const on = toggleFav("letter", "letter-" + l.id, l.title);
    $("letterFav").classList.toggle("on", on);
    $("letterFav").innerHTML = svg(on ? "heart" : "heart-o", 19);
  });
  document.querySelectorAll(".overlay").forEach(o => o.addEventListener("click", e => {
    if (e.target === o && o.id !== "envOverlay" && o.id !== "moodOverlay") o.classList.remove("open");
  }));

  // memories
  $("btnMemAdd").addEventListener("click", openMemModal);
  $("memModalClose").addEventListener("click", () => { stopRec(); $("memModal").classList.remove("open"); });
  $("memFile").addEventListener("change", e => { const f = e.target.files && e.target.files[0]; if (f) handleMemFile(f); });
  $("btnRec").addEventListener("click", () => { if (mediaRec && mediaRec.state === "recording") stopRec(); else startRec(); });
  $("btnPlayRec").addEventListener("click", () => { if (memDraftAudio) playAudioTmp(memDraftAudio); });
  $("btnMemSave").addEventListener("click", saveMemory);
  $("memDetClose").addEventListener("click", () => $("memDetail").classList.remove("open"));

  // wins
  $("btnWinAdd").addEventListener("click", () => $("winModal").classList.add("open"));
  $("winModalClose").addEventListener("click", () => $("winModal").classList.remove("open"));
  $("btnWinSave").addEventListener("click", addWin);

  // moods
  $("btnMoodClose").addEventListener("click", () => $("moodOverlay").classList.remove("open"));
  $("btnMoodDone").addEventListener("click", () => $("moodOverlay").classList.remove("open"));

  // reasons
  $("btnReasonNext").addEventListener("click", () => stepReason(1));
  $("btnReasonPrev").addEventListener("click", () => stepReason(-1));
  $("btnReasonSurprise").addEventListener("click", () => { state.reasonIdx = Math.floor(Math.random() * REASONS.length); save(); renderReason(); toast("One of the truest ones 💌"); });
  $("btnReasonShuffle").addEventListener("click", () => {
    state.reasonsShuffle = !state.reasonsShuffle;
    if (state.reasonsShuffle) { state.reasonOrder = shuffle(Object.keys(REASONS).map(Number)); state.reasonIdx = 0; }
    save(); renderReason();
    toast(state.reasonsShuffle ? "Shuffled — like our hearts 🔀" : "Back in order 🤍");
  });
  $("btnReasonFav").addEventListener("click", () => {
    const r = reasonItem();
    const on = toggleFav("reason", "reason-" + r.idx, r.text);
    $("btnReasonFav").classList.toggle("on", on);
    $("btnReasonFav").innerHTML = svg(on ? "heart" : "heart-o", 17);
  });

  // settings
  $("setHisName").addEventListener("input", e => { state.hisName = e.target.value.trim(); save(); });
  $("setHerName").addEventListener("input", e => { state.herName = e.target.value.trim(); save(); });
  $("switchPass").addEventListener("click", () => {
    if (state.passEnabled) {
      if (confirm("Turn off the passcode?")) { state.passEnabled = false; state.passHash = ""; state.passSalt = ""; save(); renderSettings(); toast("Passcode off"); }
    } else openPassFlow("set");
  });
  $("btnChangePass").addEventListener("click", () => openPassFlow("verify"));
  $("passCancel").addEventListener("click", () => $("passModal").classList.remove("open"));
  buildKeypad($("passKeypad"), onPassDigit);
  $("btnExport").addEventListener("click", exportData);
  $("btnReset").addEventListener("click", () => {
    if (confirm("Erase ALL data on this device — wins, favorites, memories, everything? This can't be undone.")) {
      localStorage.removeItem(KEY_STATE); localStorage.removeItem(KEY_MEMS);
      mediaDB.clear().catch(() => {});
      location.reload();
    }
  });

  paintMoreGrid();
  startHearts();

  // first-run or lock
  if (state.passEnabled) { showGate(); }
  else if (!state.visited) {
    $("welcome").classList.add("show");
    $("btnWelcome").addEventListener("click", () => { $("welcome").classList.remove("show"); state.visited = true; save(); });
  }
  go("home");
}
function playAudioTmp(blob) {
  const a = new Audio(URL.createObjectURL(blob));
  a.play().then(() => toast("Playing 🤍")).catch(() => toast("Tap again to play"));
}
function reasonItem() {
  if (state.reasonsShuffle && state.reasonOrder) return { idx: state.reasonOrder[state.reasonIdx], rawIdx: state.reasonIdx };
  return { idx: state.reasonIdx, rawIdx: state.reasonIdx };
}
function stepReason(d) {
  const n = REASONS.length;
  state.reasonIdx = (state.reasonIdx + d + n) % n;
  save();
  renderReason();
  const t = $("reasonText");
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "rise .5s ease both";
}
function renderReason() {
  const n = REASONS.length;
  const cur = Math.min(state.reasonIdx, n - 1);
  const text = REASONS[state.reasonsShuffle && state.reasonOrder ? state.reasonOrder[cur] : cur];
  $("reasonText").textContent = text;
  $("reasonBar").style.width = ((cur + 1) / n * 100) + "%";
  $("reasonCount").textContent = "reason " + (cur + 1) + " of " + n;
  const f = isFav("reason", "reason-" + (state.reasonsShuffle && state.reasonOrder ? state.reasonOrder[cur] : cur));
  $("btnReasonFav").classList.toggle("on", f);
  $("btnReasonFav").innerHTML = svg(f ? "heart" : "heart-o", 17);
  if (state.reasonsShuffle) $("btnReasonShuffle").style.color = "var(--rose-deep)";
  else $("btnReasonShuffle").style.color = "";
}
function closeOverlays() {
  document.querySelectorAll(".overlay.open").forEach(o => o.classList.remove("open"));
}

boot();
