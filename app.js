'use strict';
/* Książki — prosta aplikacja do śledzenia czytania. Dane tylko w tym urządzeniu (IndexedDB). */

// ---------- pamięć (IndexedDB) ----------
const DB_NAME = 'ksiazki', STORE = 'kv';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbGet(key) {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).get(key);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}
async function dbSet(key, val) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, 'readwrite');
    t.objectStore(STORE).put(val, key);
    t.oncomplete = () => res(); t.onerror = () => rej(t.error);
  });
}

const EMPTY = () => ({ books: [], sessions: [], settings: { activeId: null, lastBackup: null, remind: true, timer: null } });
let D = EMPTY();
let saveQ = Promise.resolve();
function persist() { const copy = JSON.parse(JSON.stringify(D)); saveQ = saveQ.then(() => dbSet('data', copy)).catch((e) => toast('Błąd zapisu: ' + e.message)); }

// ---------- stan interfejsu ----------
const now0 = new Date();
const ui = {
  tab: 'czytam', sheet: '', f: {},
  calY: now0.getFullYear(), calM: now0.getMonth(),
  filter: 'year', onlyTop: false,
  addMode: 'szukaj', results: null, searching: false, scanMsg: ''
};

// ---------- pomocnicze ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayIso = () => iso(new Date());
const parseIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
const int = (v, def) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; };
const MON = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MON_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
const MON_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MON_SH = ['STY', 'LUT', 'MAR', 'KWI', 'MAJ', 'CZE', 'LIP', 'SIE', 'WRZ', 'PAŹ', 'LIS', 'GRU'];
const WD = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
const fmtClock = (sec) => pad(Math.floor(sec / 3600)) + ':' + pad(Math.floor((sec % 3600) / 60)) + ':' + pad(sec % 60);
const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min');
const hhmm = (ts) => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const plural = (n, one, few, many) => (n === 1 ? one : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)) ? few : many);

function toast(msg) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}

// ---------- ikony ----------
const IC = {
  flame: (c = 'currentColor', s = 22, w = 1.6) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5c1.2 4.2 5.5 6.2 5.5 11.5a5.5 5.5 0 0 1-11 0c0-2.3 1.1-3.9 2.2-5 0 2.2 1.1 3.3 2.2 3.3 0-3.3-1.1-6.4 1.1-9.8z"/></svg>`,
  plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#EEF2F5" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  book: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/></svg>',
  shelf: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="16" rx="1"/><path d="M17 5.5l3.5-1 3 15-3.5 1z"/></svg>',
  cloud: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 11v6M9.5 14.5L12 17l2.5-2.5"/></svg>',
  play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="#10150E" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>',
  stop: '<svg width="12" height="12" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>',
  down: (c) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 19h16"/></svg>`,
  up: (c) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 19h16"/></svg>`,
  camera: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#AEB8C2" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  star: (c, s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${c}" d="M12 2l3 6.6 7.2.7-5.4 4.9 1.6 7.1L12 17.6 5.6 21.3l1.6-7.1L1.8 9.3 9 8.6z"/></svg>`
};
const ACC = '#C5E89A', DIM = '#2C3540';
const starsRow = (n, s = 11) => [1, 2, 3, 4, 5].map((i) => IC.star(i <= n ? ACC : DIM, s)).join('');
const rateRow = (n, act, size = 36, cls = '') => `<div class="rate ${cls}">${[1, 2, 3, 4, 5].map((i) => `<button data-a="${act}" data-x="${i}" aria-label="Ocena ${i} z 5">${IC.star(i <= n ? ACC : DIM, size)}</button>`).join('')}</div>`;

// okładka zastępcza: kolor z tytułu
const PALETTE = [['#F3F1EA', '#1C1B19'], ['#2E3A4A', '#E6ECFF'], ['#8E1B1E', '#FFFFFF'], ['#1E2466', '#F3E3B0'], ['#E9A21A', '#2A1A00'], ['#3C93A8', '#0E2230'], ['#2B1E3A', '#F0C9A0'], ['#D9534A', '#1A1A1A'], ['#3BA34A', '#FFFFFF'], ['#F3D24A', '#173F78']];
function coverHtml(b, cls = '', style = '') {
  let h = 0; for (const ch of b.title || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = PALETTE[h % PALETTE.length];
  const img = b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<div class="cover ${cls}" style="background:${bg};color:${fg};${style}"><div class="ct">${esc(b.title)}</div><div class="ca">${esc(b.author)}</div>${img}`;
}

// ---------- logika danych ----------
const bookById = (id) => D.books.find((b) => b.id === id);
const sessionsOf = (id) => D.sessions.filter((s) => s.bookId === id).sort((a, b) => (a.date === b.date ? a.ts - b.ts : a.date < b.date ? -1 : 1));
function pageOf(b) { const ss = sessionsOf(b.id); return ss.length ? ss[ss.length - 1].to : (b.startPage || 0); }
const reading = () => D.books.filter((b) => b.status === 'reading').sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
const done = () => D.books.filter((b) => b.status === 'done');
function activeBook() {
  const t = D.settings.timer; if (t && bookById(t.bookId)) return bookById(t.bookId);
  const a = bookById(D.settings.activeId); if (a && a.status === 'reading') return a;
  return reading()[0] || null;
}
function readDays() { const s = new Set(); D.sessions.forEach((x) => { if (x.minutes > 0) s.add(x.date); }); return s; }
function streakInfo() {
  const days = readDays(); const t = todayIso();
  let cur = 0, d = days.has(t) ? t : addDays(t, -1);
  while (days.has(d)) { cur++; d = addDays(d, -1); }
  let best = 0, run = 0, prev = null;
  [...days].sort().forEach((x) => { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; });
  return { cur, best, today: days.has(t) };
}
function median(arr) { if (arr.length < 3) return 30; const a = [...arr].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; }
function normFor(s) { return median(D.sessions.filter((x) => x.id !== s.id && x.minutes > 0 && !isFlaggedRaw(x)).map((x) => x.minutes)); }
function isFlaggedRaw(s) { return !s.checked && s.minutes >= 120; }
function isFlagged(s) { return isFlaggedRaw(s) && s.minutes > 3 * normFor(s); }
const flagged = () => D.sessions.filter(isFlagged).sort((a, b) => (a.date < b.date ? 1 : -1));
function finishedYear(b) { return b.finished ? int(b.finished.slice(0, 4), null) : null; }
function finishedLabel(b) {
  if (!b.finished) return 'przeczytana dawno';
  const p = b.finished.split('-');
  if (p.length >= 3) return 'przeczytana ' + int(p[2]) + '.' + p[1] + '.' + p[0];
  if (p.length === 2) return 'przeczytana ' + p[1] + '.' + p[0];
  return 'przeczytana ' + p[0];
}
function timerSecs() {
  const t = D.settings.timer; if (!t) return 0;
  const n = Date.now(); return Math.max(0, Math.floor((n - t.start - t.paused - (t.pausedAt ? n - t.pausedAt : 0)) / 1000));
}

// ---------- ekrany ----------
function header(eyebrow, l1, l2, right = '') {
  return `<div class="row between" style="align-items:flex-end"><div><div class="eyebrow">${eyebrow}</div><h1 class="title">${l1}<br><span>${l2}</span></h1></div>${right}</div>`;
}

function viewCzytam() {
  const st = streakInfo(); const b = activeBook(); const d = new Date(); const t = D.settings.timer;
  const right = `<div class="row" style="gap:8px"><button class="pill-btn" data-a="tab" data-x="seria" aria-label="Seria: ${st.cur} dni">${IC.flame(ACC, 14, 2)} ${st.cur}</button><button class="icon-btn" data-a="openAdd" aria-label="Dodaj książkę">${IC.plus}</button></div>`;
  let h = `<div class="stack g26">` + header(WD[d.getDay()].toUpperCase() + ' · ' + d.getDate() + ' ' + MON_SH[d.getMonth()], 'Czytam.', st.cur ? 'Dzień ' + st.cur + '.' : 'Zacznij serię.', right);
  if (!b) {
    h += `<div class="card" style="padding:22px" ><div class="stack g14"><div style="font-size:18px;font-weight:600">Nic teraz nie czytasz</div><div class="empty">Dodaj książkę, którą zaczynasz, a potem stuknij Start.</div><button class="btn acc" data-a="openAdd">Dodaj książkę</button></div></div>`;
    return h + backupNag() + '</div>';
  }
  const T = b.pages || 0, p = pageOf(b), pct = T ? Math.min(100, Math.round((p / T) * 100)) : 0, left = T - p;
  h += `<div class="card cur"><button data-a="editBook" data-x="${b.id}" aria-label="Edytuj książkę" style="border:0;padding:0;background:none">${coverHtml(b, 'big')}</div></button>
    <div class="info"><div class="stack" style="gap:6px"><div class="t">${esc(b.title)}</div><div class="muted" style="font-size:14px">${esc(b.author)}</div></div>
    <div class="stack g8"><div class="row between" style="align-items:baseline"><span style="font-size:18px;font-variant-numeric:tabular-nums">${p}<span class="muted"> / ${T || '?'}</span></span><span style="font-size:13px;color:${ACC}">${pct}%</span></div>
    <div class="bar"><div style="width:${pct}%"></div></div>
    <div class="row between small muted"><span>${T ? (left > 0 ? 'zostało ' + left + ' ' + plural(left, 'strona', 'strony', 'stron') : 'książka skończona') : 'brak liczby stron'}</span>${t ? '' : `<button class="link" data-a="openPick">Zmień</button>`}</div></div></div></div>`;
  const run = !!t, paused = t && t.pausedAt;
  h += `<div class="timer"><div class="lbl" style="color:${run && !paused ? ACC : 'var(--mute)'}">${run ? (paused ? 'PAUZA' : 'CZYTASZ') : 'SESJA'}</div>
    <div class="time" id="time">${fmtClock(timerSecs())}</div>
    ${run ? `<div class="row" style="gap:10px;width:100%"><button class="btn ghost" data-a="pause" style="flex:1">${paused ? 'Wznów' : 'Pauza'}</button><button class="btn red" data-a="stop" style="flex:1">${IC.stop} Stop</button></div>`
      : `<button class="btn acc" data-a="start">${IC.play} Start</button>`}
    <div style="font-size:13px;text-align:center" class="muted">${esc(lastTxt(b))}</div></div>`;
  return h + backupNag() + '</div>';
}
function dayWord(date) {
  const t = todayIso(); if (date === t) return 'Dziś'; if (date === addDays(t, -1)) return 'Wczoraj';
  const d = parseIso(date); return d.getDate() + '.' + pad(d.getMonth() + 1);
}
function lastTxt(b) {
  const ss = sessionsOf(b.id); if (!ss.length) return 'Jeszcze bez sesji. Stuknij Start, gdy zaczniesz czytać.';
  const s = ss[ss.length - 1]; return dayWord(s.date) + ' · ' + fmtMin(s.minutes) + ' · ' + Math.max(0, s.to - s.from) + ' str · str. ' + s.from + ' → ' + s.to;
}
function backupNag() {
  if (!D.settings.remind || !D.books.length) return '';
  const lb = D.settings.lastBackup; if (lb && Date.now() - lb < 7 * 864e5) return '';
  return `<button class="flagbtn" data-a="tab" data-x="kopia"><span class="dot" style="background:${ACC}"></span><span style="flex:1"><span style="display:block;font-size:14px;font-weight:600">Czas na kopię</span><span style="display:block;font-size:12px;color:var(--mute2);margin-top:2px">${lb ? 'Ostatnia: ' + new Date(lb).toLocaleDateString('pl-PL') : 'Nie masz jeszcze kopii danych.'}</span></span><span style="font-size:18px;color:${ACC}">›</span></button>`;
}

function viewSeria() {
  const st = streakInfo(); const days = readDays(); const t = todayIso(); const now = new Date();
  const monthCount = [...days].filter((x) => x.startsWith(now.getFullYear() + '-' + pad(now.getMonth() + 1))).length;
  let h = `<div class="stack g22"><div><div class="eyebrow">Seria</div><h1 class="title" style="margin-bottom:14px">Dzień po dniu.<br><span>${st.cur ? 'Seria rośnie.' : 'Zacznij od dziś.'}</span></h1>
    <div class="row" style="align-items:baseline;gap:10px;margin-top:6px"><span style="font-size:72px;font-weight:800;letter-spacing:-.05em;line-height:.9;color:${ACC}">${st.cur}</span><span class="muted" style="font-size:16px">${plural(st.cur, 'dzień', 'dni', 'dni')} z rzędu</span></div></div>
    <div class="kpis"><div><div class="v">${st.best}</div><div class="k">rekord</div></div><div><div class="v">${monthCount}/${now.getDate()}</div><div class="k">dni w ${MON_LOC[now.getMonth()]}</div></div><div><div class="v">${st.today ? 'tak' : 'nie'}</div><div class="k">dziś</div></div></div>`;
  const fl = flagged();
  if (fl.length) {
    const f = fl[0], d = parseIso(f.date);
    h += `<button class="flagbtn" data-a="openDay" data-x="${f.date}"><span class="dot" style="background:var(--red)"></span><span style="flex:1"><span style="display:block;font-size:14px;font-weight:600">${fl.length} ${plural(fl.length, 'sesja', 'sesje', 'sesji')} do sprawdzenia</span><span style="display:block;font-size:12px;color:var(--mute2);margin-top:2px">${d.getDate()}.${pad(d.getMonth() + 1)} · ${fmtMin(f.minutes)}. Zapomniany Stop?</span></span><span style="font-size:18px;color:${ACC}">›</span></button>`;
  }
  const y = ui.calY, m = ui.calM, first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
  const flagDays = new Set(fl.map((x) => x.date));
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div></div>';
  for (let dd = 1; dd <= dim; dd++) {
    const ds = y + '-' + pad(m + 1) + '-' + pad(dd), rd = days.has(ds), fut = ds > t, tod = ds === t;
    cells += `<button ${fut ? 'disabled' : `data-a="openDay" data-x="${ds}"`} aria-label="${dd} ${MON_GEN[m]}${rd ? ', czytane' : ''}${flagDays.has(ds) ? ', do sprawdzenia' : ''}" style="background:${rd ? '#1F2A1A' : 'transparent'};color:${rd ? ACC : fut ? '#7A8490' : 'var(--ink)'};border:${tod ? '1px solid ' + ACC : '0'}">${dd}${flagDays.has(ds) ? '<span class="fl"></span>' : ''}</button>`;
  }
  const isNow = y === now.getFullYear() && m === now.getMonth();
  h += `<div><div class="row between" style="margin-bottom:8px"><div style="font-weight:600;font-size:15px">${MON[m][0].toUpperCase() + MON[m].slice(1)} ${y}</div><div class="row">
    <button data-a="calPrev" aria-label="Poprzedni miesiąc" class="icon-btn" style="border:0;font-size:20px;color:var(--mute)">‹</button>
    <button data-a="calNext" aria-label="Następny miesiąc" class="icon-btn" style="border:0;font-size:20px;color:var(--mute)" ${isNow ? 'disabled' : ''}>›</button></div></div>
    <div class="cal" style="margin-bottom:6px">${['PN', 'WT', 'ŚR', 'CZ', 'PT', 'SO', 'ND'].map((x) => `<div class="wd">${x}</div>`).join('')}</div>
    <div class="cal">${cells}</div><div class="small muted" style="margin-top:14px">Stuknij dzień, żeby poprawić lub usunąć sesję.</div></div></div>`;
  return h;
}

function viewPrzeczytane() {
  const Y = new Date().getFullYear();
  let list = done();
  if (ui.filter === 'year') list = list.filter((b) => finishedYear(b) === Y);
  const all = list;
  if (ui.onlyTop) list = list.filter((b) => b.top);
  list = list.slice().sort((a, b) => ((b.finished || '') > (a.finished || '') ? 1 : (b.finished || '') < (a.finished || '') ? -1 : (b.added || 0) - (a.added || 0)));
  const rated = all.filter((b) => b.rating > 0);
  const avg = rated.length ? (rated.reduce((a, b) => a + b.rating, 0) / rated.length).toFixed(1).replace('.', ',') : '–';
  let h = `<div class="stack g20">` + header('Biblioteka', 'Przeczytane.', 'Zapamiętane.', `<button class="icon-btn" data-a="openAdd" aria-label="Dodaj książkę">${IC.plus}</button>`);
  h += `<div class="tabs"><button class="${ui.filter === 'year' ? 'on' : ''}" data-a="filter" data-x="year">${Y}</button><button class="${ui.filter === 'all' ? 'on' : ''}" data-a="filter" data-x="all">Wszystkie</button><button class="${ui.onlyTop ? 'on' : ''}" data-a="onlyTop">Tylko TOP</button></div>`;
  h += `<div class="kpis bigv"><div><div class="v">${all.length}</div><div class="k">${plural(all.length, 'książka', 'książki', 'książek')}</div></div><div><div class="v">${avg}</div><div class="k">średnia ocena</div></div><div><div class="v" style="color:${ACC}">${all.filter((b) => b.top).length}</div><div class="k">TOP</div></div></div>`;
  if (!list.length) h += `<div class="empty">${ui.onlyTop ? 'Brak książek z TOP w tym widoku.' : 'Tu pojawią się skończone książki.'}</div>`;
  else h += `<div class="shelf">${list.map((b) => `<button data-a="openBook" data-x="${b.id}" aria-label="${esc(b.title)}">${coverHtml(b)}${b.top ? '<div class="toptag">TOP</div>' : ''}</div><div class="stars">${b.rating > 0 ? starsRow(b.rating) : `<span style="font-size:11px;color:${ACC};font-weight:500">Oceń ›</span>`}</div></button>`).join('')}</div>`;
  h += `<button class="btn sec" data-a="openAddPast">+ Dodaj przeczytaną z poprzednich lat</button></div>`;
  return h;
}

function viewKopia() {
  const lb = D.settings.lastBackup, r = reading().length;
  return `<div class="stack g22"><div><div class="eyebrow">Dane</div><h1 class="title">Twoje dane.<br><span>Twój plik.</span></h1></div>
  <div style="font-size:15px;color:var(--mute2);line-height:1.55">Wszystko jest w tym telefonie, bez konta. Kopia to jeden plik, który trzymasz w iCloud Drive.</div>
  <div class="card" style="padding:0 18px;border-radius:22px">
    <div class="row between" style="padding:14px 0;border-bottom:1px solid var(--line2);font-size:14px"><span class="muted">Ostatnia kopia</span><span>${lb ? (todayIso() === iso(new Date(lb)) ? 'dziś' : new Date(lb).toLocaleDateString('pl-PL')) : 'brak'}</span></div>
    <div class="row between" style="padding:14px 0;border-bottom:1px solid var(--line2);font-size:14px"><span class="muted">Zawartość</span><span>${done().length} ${plural(done().length, 'książka', 'książki', 'książek')} + ${r} w trakcie</span></div>
    <div class="row between" style="padding:8px 0;font-size:14px"><label for="przyp" class="muted">Przypomnienie co tydzień</label><input id="przyp" type="checkbox" data-a="remind" ${D.settings.remind ? 'checked' : ''} style="width:24px;height:24px;accent-color:${ACC};margin:10px 0"></div>
  </div>
  <button class="btn acc" data-a="export" style="font-size:16px">${IC.down('#10150E')} Zapisz kopię do pliku</button>
  <button class="btn ghost" data-a="import" style="font-size:16px;margin-top:-10px">${IC.up('#EEF2F5')} Wczytaj kopię z pliku</button>
  ${ui.exported ? `<div class="info-ok">Gotowe: ${esc(ui.exported)}. Wybierz „Zachowaj w Plikach”, folder iCloud Drive.</div>` : ''}
  <div class="small muted" style="line-height:1.5">Wczytanie kopii zastępuje dane w telefonie. Tym samym plikiem przeniesiesz książki na nowy iPhone.</div></div>`;
}

function tabbar() {
  const t = (k, label, icon) => `<button class="${ui.tab === k ? 'on' : ''}" data-a="tab" data-x="${k}">${icon}${label}</button>`;
  return t('czytam', 'Czytam', IC.book) + t('seria', 'Seria', IC.flame()) + t('przeczytane', 'Przeczytane', IC.shelf) + t('kopia', 'Kopia', IC.cloud);
}

// ---------- arkusze ----------
const sheetWrap = (inner, gap = 16) => `<div class="overlay" data-a="bg"><div class="panel" style="gap:${gap}px"><div class="grip"></div>${inner}</div></div>`;
const closeBtn = '<button class="icon-btn" data-a="close" aria-label="Zamknij">✕</button>';

function sheetStop() {
  const b = activeBook(), f = ui.f, T = b.pages || 0;
  return sheetWrap(`<div class="ptitle">Koniec sesji</div>
  <div class="stack g8"><div class="row between" style="align-items:baseline"><label for="minIn" class="eyebrow">Czas czytania</label><span class="small muted">licznik: ${fmtMin(f.counter)}</span></div>
    <div class="stepper"><button data-a="minStep" data-x="-5" aria-label="Odejmij 5 minut">−</button><div class="mid"><input id="minIn" type="number" inputmode="numeric" data-b="min" value="${esc(f.min)}"><span class="muted" style="font-size:14px">min</span></div><button data-a="minStep" data-x="5" aria-label="Dodaj 5 minut">+</button></div></div>
  <div class="stack g8"><div class="row between" style="align-items:baseline"><label for="pageIn" class="eyebrow">Strona</label><span class="small muted">ostatnio: ${pageOf(b)}</span></div>
    <input id="pageIn" class="pagein" type="number" inputmode="numeric" data-b="page" value="${esc(f.page)}" placeholder="${pageOf(b)}">
    <div class="chips"><button data-a="pageStep" data-x="5">+5</button><button data-a="pageStep" data-x="10">+10</button>${T ? `<button data-a="pageEnd" style="flex:2">Koniec · ${T}</button>` : ''}</div></div>
  <button class="btn acc" data-a="saveSession">Zapisz</button>
  <button class="textbtn" data-a="discard" style="color:var(--red2)">Nie zapisuj tej sesji</button>`);
}

function viewGrat() {
  const b = bookById(ui.f.bookId), f = ui.f, Y = new Date().getFullYear();
  const days = new Set(sessionsOf(b.id).map((s) => s.date)).size;
  const n = done().filter((x) => finishedYear(x) === Y).length;
  return `<div class="full" style="gap:22px"><div><div class="eyebrow" style="color:${ACC}">Ukończona · ${new Date().toLocaleDateString('pl-PL')}</div>
    <div style="font-size:34px;font-weight:600;letter-spacing:-.03em;line-height:1.05;margin-top:10px">${esc(b.title)}</div><div class="muted" style="font-size:15px;margin-top:6px">${esc(b.author)}</div>
    <div style="font-size:15px;margin-top:14px;color:${ACC}">Gratulacje! Kolejna książka na półce.</div></div>
  <div class="kpis"><div><div class="v" style="font-weight:700;font-size:22px">${b.pages || '–'}</div><div class="k">stron</div></div><div><div class="v" style="font-weight:700;font-size:22px">${days}</div><div class="k">${plural(days, 'dzień', 'dni', 'dni')}</div></div><div><div class="v" style="font-weight:700;font-size:22px">${n}.</div><div class="k">książka w ${Y}</div></div></div>
  ${rateForm(f)}
  <button class="btn acc" data-a="saveRating">Zapisz na półce</button></div>`;
}
function rateForm(f) {
  return `<div class="stack g10"><div class="eyebrow">Ocena</div>${rateRow(f.rating || 0, 'rate')}</div>
  <button class="toggle ${f.top ? 'on' : ''}" data-a="toggleTop"><span>Dodaj do TOP</span><span class="st">${f.top ? 'TAK' : 'NIE'}</span></button>
  <div class="stack g8"><label for="notka" class="eyebrow">Notka</label><textarea id="notka" class="ta" rows="3" data-b="note" placeholder="Jedno zdanie: co zostaje w głowie?">${esc(f.note || '')}</textarea></div>`;
}

function sheetPick() {
  const a = activeBook();
  return sheetWrap(`<div class="row between"><div class="ptitle">W trakcie</div>${closeBtn}</div>
  <div class="stack">${reading().map((b) => `<button class="list-row" data-a="pick" data-x="${b.id}">${coverHtml(b)}</div><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:15px">${esc(b.title)}</div><div class="small muted" style="margin-top:3px">${pageOf(b)} / ${b.pages || '?'}</div></div>${a && a.id === b.id ? `<span class="dot" style="background:${ACC}"></span>` : ''}</button>`).join('')}</div>
  <button class="btn sec" data-a="openAdd" style="margin-top:6px">+ Zacznij nową książkę</button>`, 10);
}

function sheetDay() {
  const ds = ui.f.day, d = parseIso(ds);
  const ss = D.sessions.filter((s) => s.date === ds).sort((a, b) => a.ts - b.ts);
  let h = `<div class="row between"><div class="ptitle">${d.getDate()}.${pad(d.getMonth() + 1)} · ${WD[d.getDay()]}</div>${closeBtn}</div>`;
  if (!ss.length && !ui.f.adding) h += `<div class="empty">Brak sesji tego dnia.</div>`;
  ss.forEach((s) => {
    const b = bookById(s.bookId), e = ui.f.edit[s.id], warn = isFlagged(s);
    h += `<div class="sessbox"><div class="row between" style="align-items:baseline;gap:10px"><div style="font-weight:600;font-size:15px;min-width:0">${esc(b ? b.title : 'Usunięta książka')}</div><div class="muted" style="font-size:13px;flex:none">${s.manual ? 'dodana ręcznie' : hhmm(s.start) + '–' + hhmm(s.end)}</div></div>
      ${warn ? `<div class="row" style="gap:10px;align-items:flex-start;font-size:13px;line-height:1.45"><span class="dot" style="background:var(--red);margin-top:6px"></span><span>${fmtMin(s.minutes)} odbiega od Twojej normy (ok. ${normFor(s)} min). Prawdopodobnie zapomniany Stop. Wpisz faktyczny czas.</span></div>` : ''}
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">
        ${['min:Minuty', 'from:Od strony', 'to:Do strony'].map((x) => { const [k, l] = x.split(':'); return `<div class="stack" style="gap:6px"><label class="lab" for="e${k}${s.id}">${l}</label><input id="e${k}${s.id}" class="field ${k === 'min' && warn ? 'warn' : ''}" type="number" inputmode="numeric" data-b="edit.${s.id}.${k}" value="${esc(e[k])}"></div>`; }).join('')}
      </div>
      <div class="row" style="gap:10px"><button data-a="delSession" data-x="${s.id}" style="flex:1;height:50px;border-radius:25px;border:1px solid #4A2526;background:transparent;font:500 15px Inter,sans-serif;color:var(--red2)">Usuń</button><button data-a="saveEdit" data-x="${s.id}" style="flex:2;height:50px;border-radius:25px;border:0;background:${ACC};font:600 15px Inter,sans-serif;color:var(--accInk)">Zapisz</button></div></div>`;
  });
  if (ui.f.adding) {
    const n = ui.f.n, books = D.books.slice().sort((a, b) => (a.status === 'reading' ? 0 : 1) - (b.status === 'reading' ? 0 : 1) || (b.lastAt || 0) - (a.lastAt || 0));
    h += books.length ? `<div class="sessbox"><div class="eyebrow">Nowa sesja</div>
      <select class="sel" data-b="n.bookId" aria-label="Książka">${books.map((b) => `<option value="${b.id}" ${b.id === n.bookId ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select>
      <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">${['min:Minuty', 'from:Od strony', 'to:Do strony'].map((x) => { const [k, l] = x.split(':'); return `<div class="stack" style="gap:6px"><label class="lab" for="n${k}">${l}</label><input id="n${k}" class="field" type="number" inputmode="numeric" data-b="n.${k}" value="${esc(n[k])}"></div>`; }).join('')}</div>
      <button class="btn acc" data-a="addSession" style="height:50px;font-size:15px">Dodaj sesję</button></div>` : `<div class="empty">Najpierw dodaj książkę, którą czytasz.</div>`;
  } else h += `<button data-a="newSession" style="height:48px;border-radius:24px;border:1px solid var(--btnline);background:transparent;font:500 14px Inter,sans-serif">+ Dodaj sesję ręcznie</button>`;
  return sheetWrap(h);
}

function sheetBook() {
  const b = bookById(ui.f.bookId);
  return sheetWrap(`<div class="row" style="gap:16px;align-items:flex-start">${coverHtml(b, '', 'width:84px;height:126px')}</div>
    <div class="stack" style="gap:6px;flex:1;min-width:0"><div style="font-size:20px;font-weight:600;line-height:1.2;letter-spacing:-.02em">${esc(b.title)}</div><div class="muted" style="font-size:14px">${esc(b.author)}</div><div class="small muted">${finishedLabel(b)}${b.pages ? ' · ' + b.pages + ' str.' : ''}</div><div class="row" style="gap:2px;margin-top:4px">${starsRow(b.rating || 0, 18)}</div></div></div>
    <div class="note">${b.note ? esc(b.note) : '<span class="muted">Bez notki. Stuknij „Edytuj”, żeby ją dopisać.</span>'}</div>
    <div class="row" style="gap:10px"><button class="topbtn ${b.top ? 'on' : ''}" data-a="bookTop" style="flex:1;height:50px;border-radius:25px;font-size:13px">TOP</button><button data-a="editBook" data-x="${b.id}" style="flex:2;height:50px;border-radius:25px;border:1px solid var(--btnline);background:transparent;font:500 14px Inter,sans-serif">Edytuj ocenę i notkę</button></div>
    <button class="textbtn muted" data-a="close" style="color:var(--mute)">Zamknij</button>`, 18);
}

function sheetEdit() {
  const f = ui.f, b = bookById(f.bookId), isDone = b.status === 'done';
  return `<div class="full"><div class="row between" style="align-items:flex-end"><div><div class="eyebrow">Edycja</div><div class="title2">${isDone ? 'Ocena i notka.' : 'Dane książki.'}</div></div>${closeBtn}</div>
  ${bookFields(f)}
  <button class="btn sec" data-a="coverSearch">${ui.coverBusy ? 'Szukam okładek…' : 'Szukaj okładki w sieci'}</button>
  ${ui.coverRes ? (ui.coverRes.length ? `<div class="shelf" style="grid-template-columns:repeat(4,minmax(0,1fr));gap:10px">${ui.coverRes.map((r, i) => `<button data-a="coverPick" data-x="${i}" aria-label="Wybierz okładkę ${i + 1}"><div class="cover" style="width:100%;aspect-ratio:2/3;padding:0;background:#222A33"><img src="${esc(r.cover)}" alt="" onerror="this.parentNode.parentNode.remove()"></div></button>`).join('')}</div>` : '<div class="empty">Nie znalazłem okładek. Stuknij ramkę okładki, żeby zrobić zdjęcie lub wybrać obrazek z galerii.</div>') : ''}
  ${isDone ? rateForm(f) + yearMonth(f) : ''}
  <button class="btn acc" data-a="saveBook">Zapisz</button>
  ${isDone ? '' : `<button class="btn ghost" data-a="markDone" style="height:50px;font-size:15px">Oznacz jako przeczytaną</button>`}
  <button class="textbtn" data-a="delBook" style="color:var(--red2)">Usuń książkę</button></div>`;
}
function bookFields(f) {
  return `<div class="row" style="gap:16px;align-items:stretch"><button class="photo" data-a="photo" aria-label="Zdjęcie okładki">${f.cover ? `<img src="${esc(f.cover)}" alt="">` : IC.camera + 'Zdjęcie lub<br>z galerii'}</button>
    <div class="stack" style="flex:1;min-width:0"><input class="uline" aria-label="Tytuł" placeholder="Tytuł" data-b="title" value="${esc(f.title)}"><input class="uline" aria-label="Autor" placeholder="Autor" data-b="author" value="${esc(f.author)}"><input class="uline" aria-label="Liczba stron" placeholder="Liczba stron" type="number" inputmode="numeric" data-b="pages" value="${esc(f.pages)}"></div></div>`;
}
function yearMonth(f) {
  const Y = new Date().getFullYear(); const years = []; for (let y = Y; y >= Y - 15; y--) years.push(y);
  return `<div class="row" style="gap:10px"><div class="stack" style="flex:1;gap:6px"><label for="mies" class="eyebrow">Miesiąc</label><select id="mies" class="sel" data-b="month"><option value="">nie pamiętam</option>${MON.map((m, i) => `<option value="${pad(i + 1)}" ${f.month === pad(i + 1) ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    <div class="stack" style="flex:1;gap:6px"><label for="rok" class="eyebrow">Rok</label><select id="rok" class="sel" data-b="year">${years.map((y) => `<option value="${y}" ${String(f.year) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}<option value="" ${f.year === '' ? 'selected' : ''}>wcześniej</option></select></div></div>`;
}

function sheetAdd() {
  const f = ui.f, m = ui.addMode;
  let h = `<div class="full"><div class="row between" style="align-items:flex-end"><div><div class="eyebrow">Nowa pozycja</div><div class="title2">Nowa książka.<br><span>Trzy sposoby.</span></div></div>${closeBtn}</div>
  <div class="tabs"><button class="${m === 'szukaj' ? 'on' : ''}" data-a="mode" data-x="szukaj">Szukaj</button><button class="${m === 'skan' ? 'on' : ''}" data-a="mode" data-x="skan">Skanuj ISBN</button><button class="${m === 'reczne' ? 'on' : ''}" data-a="mode" data-x="reczne">Ręcznie</button></div>`;
  if (m === 'szukaj') {
    h += `<form class="stack g14" data-a="search" onsubmit="return false"><input class="search" type="search" enterkeyhint="search" aria-label="Tytuł, autor lub ISBN" placeholder="Tytuł, autor lub ISBN" data-b="q" value="${esc(f.q || '')}">`;
    if (ui.searching) h += `<div class="empty">Szukam…</div>`;
    else if (ui.results) {
      h += `<div class="eyebrow">Wyniki · Google Books, Open Library</div>`;
      if (!ui.results.length) h += `<div class="empty">Nic nie znalazłem. Spróbuj innej pisowni albo dodaj ręcznie.</div>`;
      h += ui.results.map((r, i) => `<div class="res">${coverHtml(r)}</div><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:15px">${esc(r.title)}</div><div class="small muted" style="margin-top:3px">${esc(r.author || 'autor nieznany')}${r.pages ? ' · ' + r.pages + ' str.' : ''}${r.lang ? ' · ' + esc(r.lang.toUpperCase()) : ''}</div></div><button type="button" class="addb" data-a="pickResult" data-x="${i}">Dodaj</button></div>`).join('');
      h += `<div class="small muted">Brak okładki w wynikach? Po dodaniu zrobisz jej zdjęcie.</div>`;
    } else h += `<div class="small muted">Wpisz tytuł lub autora i stuknij Szukaj na klawiaturze.</div>`;
    h += `</form>`;
  } else if (m === 'skan') {
    h += `<div class="stack g14"><div class="scanbox"><div id="reader"></div><div class="scanframe"><div></div></div><div class="scanhint">${esc(ui.scanMsg || 'Kod kreskowy z tyłu książki')}</div></div>
      <label for="isbn" class="eyebrow">Albo wpisz ISBN</label>
      <form class="row" style="gap:10px" data-a="isbnLookup" onsubmit="return false"><input id="isbn" class="search" inputmode="numeric" enterkeyhint="search" placeholder="978…" data-b="isbn" value="${esc(f.isbn || '')}"><button class="addb" style="height:54px;border-radius:27px;padding:0 18px;border:0;background:${ACC};color:var(--accInk);font:600 14px Inter,sans-serif">Szukaj</button></form></div>`;
  } else {
    h += `<div class="stack g16">${bookFields(f)}
      <div class="seg"><button class="${f.past ? '' : 'on'}" data-a="past" data-x="0">Zaczynam czytać</button><button class="${f.past ? 'on' : ''}" data-a="past" data-x="1">Już przeczytana</button></div>
      ${f.past ? `<div class="stack g14">${yearMonth(f)}<div class="row between"><div>${rateRow(f.rating || 0, 'rate', 28, 'sm')}</div><button class="topbtn ${f.top ? 'on' : ''}" data-a="toggleTop">TOP</button></div><textarea class="ta" aria-label="Notka" rows="2" placeholder="Notka (opcjonalnie)" data-b="note" style="padding:12px 14px">${esc(f.note || '')}</textarea></div>` : ''}
      <button class="btn acc" data-a="addBook">Dodaj książkę</button></div>`;
  }
  return h + '</div>';
}

// ---------- render ----------
let scanner = null, scanStarting = null;
function render() {
  $('#screen').innerHTML = ui.tab === 'seria' ? viewSeria() : ui.tab === 'przeczytane' ? viewPrzeczytane() : ui.tab === 'kopia' ? viewKopia() : viewCzytam();
  $('#tabbar').innerHTML = tabbar();
  const wantScan = ui.sheet === 'add' && ui.addMode === 'skan';
  const s = ui.sheet;
  if (scanner && !wantScan) stopScan();
  if (wantScan && (scanner || scanStarting) && $('#reader')) return; // nie ruszaj działającej kamery
  $('#sheet').innerHTML = s === 'stop' ? sheetStop() : s === 'grat' ? viewGrat() : s === 'pick' ? sheetPick() : s === 'day' ? sheetDay() : s === 'book' ? sheetBook() : s === 'edit' ? sheetEdit() : s === 'add' ? sheetAdd() : '';
  if (wantScan) startScan();
}
function tick() { const el = $('#time'); if (el && D.settings.timer) el.textContent = fmtClock(timerSecs()); }

// ---------- skaner ISBN ----------
function loadScript(src) {
  return new Promise((res, rej) => { if (window.Html5Qrcode) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Nie udało się wczytać skanera')); document.head.appendChild(s); });
}
async function startScan() {
  if (scanner || scanStarting) return;
  scanStarting = (async () => {
    try {
      await loadScript('vendor/html5-qrcode.min.js');
      if (!$('#reader') || ui.addMode !== 'skan' || ui.sheet !== 'add') return;
      const h = new Html5Qrcode('reader', { formatsToSupport: [Html5QrcodeSupportedFormats.EAN_13], verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
      await h.start({ facingMode: 'environment' }, { fps: 10, aspectRatio: 1.333 }, (text) => onIsbn(text), () => {});
      scanner = h;
      if (ui.addMode !== 'skan' || ui.sheet !== 'add') stopScan();
    } catch (e) {
      ui.scanMsg = 'Brak dostępu do aparatu. Wpisz ISBN poniżej.';
      const hint = document.querySelector('.scanhint'); if (hint) hint.textContent = ui.scanMsg;
    } finally { scanStarting = null; }
  })();
}
function stopScan() { const h = scanner; scanner = null; if (h) h.stop().then(() => h.clear()).catch(() => {}); }
async function onIsbn(text) {
  const isbn = String(text).replace(/[^0-9X]/gi, '');
  if (!/^(97[89])?\d{9}[\dX]$/i.test(isbn)) return;
  stopScan(); ui.f.isbn = isbn; ui.scanMsg = 'Szukam ' + isbn + '…'; render();
  const r = await lookupIsbn(isbn);
  if (r) { fillFromResult(r); toast('Znaleziono. Sprawdź dane i dodaj.'); }
  else { ui.f = Object.assign(newBookForm(ui.f.past), { isbn }); ui.addMode = 'reczne'; toast('Nie znalazłem tego ISBN. Wpisz dane ręcznie.'); }
  ui.scanMsg = ''; render();
}

// ---------- wyszukiwanie online ----------
async function fetchJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); }
function fromGoogle(it) {
  const v = it.volumeInfo || {}; const ids = v.industryIdentifiers || [];
  const isbn = (ids.find((x) => x.type === 'ISBN_13') || ids.find((x) => x.type === 'ISBN_10') || {}).identifier || '';
  const img = v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail);
  return { title: v.title || '', author: (v.authors || []).join(', '), pages: v.pageCount || '', cover: img ? img.replace('http://', 'https://').replace('&edge=curl', '') : '', isbn, lang: v.language || '' };
}
function fromOL(d) {
  return { title: d.title, author: (d.author_name || []).slice(0, 2).join(', '), pages: d.number_of_pages_median || '', cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', isbn: (d.isbn || [])[0] || '', lang: (d.language || [])[0] === 'pol' ? 'pl' : '' };
}
async function searchOnline(q) {
  const g = fetchJson('https://www.googleapis.com/books/v1/volumes?maxResults=12&printType=books&q=' + encodeURIComponent(q)).then((j) => (j.items || []).map(fromGoogle)).catch(() => []);
  const o = fetchJson('https://openlibrary.org/search.json?limit=8&fields=title,author_name,number_of_pages_median,cover_i,isbn,language&q=' + encodeURIComponent(q)).then((j) => (j.docs || []).map(fromOL)).catch(() => []);
  const [a, b] = await Promise.all([g, o]);
  const seen = new Set(), out = [];
  [...a, ...b].forEach((r) => { const k = (r.title + '|' + r.author).toLowerCase(); if (r.title && !seen.has(k)) { seen.add(k); out.push(r); } });
  out.sort((x, y) => (y.lang === 'pl') - (x.lang === 'pl'));
  return out.slice(0, 15);
}
async function lookupIsbn(isbn) {
  try { const j = await fetchJson('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn); if (j.items && j.items.length) { const r = fromGoogle(j.items[0]); if (!r.cover) r.cover = `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`; return r; } } catch (e) { /* dalej */ }
  try {
    const j = await fetchJson('https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=ISBN:' + isbn); const d = j['ISBN:' + isbn];
    if (d) return { title: d.title, author: (d.authors || []).map((a) => a.name).join(', '), pages: d.number_of_pages || '', cover: d.cover ? (d.cover.medium || d.cover.large || '') : '', isbn };
  } catch (e) { /* brak */ }
  return null;
}
function fillFromResult(r) {
  ui.f = Object.assign(newBookForm(ui.f.past), { title: r.title || '', author: r.author || '', pages: r.pages ? String(r.pages) : '', cover: r.cover || '', isbn: r.isbn || '' });
  ui.addMode = 'reczne';
}
// próba zapisania okładki w telefonie (działa offline); jeśli serwer nie pozwala, zostaje link
async function inlineCover(url) {
  if (!url || url.startsWith('data:')) return url;
  try {
    const r = await fetch(url); if (!r.ok) return url;
    const blob = await r.blob(); if (!blob.type.startsWith('image/') || blob.size < 1200) return '';
    return await shrinkImage(blob);
  } catch (e) { return url; }
}
function shrinkImage(blob) {
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(blob);
    img.onload = () => {
      const H = 600, sc = Math.min(1, H / img.height); const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      res(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Zły obraz')); };
    img.src = u;
  });
}

// automatyczne okładki dla książek bez okładki
let coversRunning = false;
async function findCover(b) {
  // zwraca {cover,...} | null (nic nie ma) ; rzuca wyjątek gdy obie usługi niedostępne
  let errs = 0, lastErr = '';
  const au = b.author ? b.author.split(/[ ,]+/).filter(Boolean).pop() : '';
  try {
    const j = await fetchJson('https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&q=' + encodeURIComponent('intitle:"' + b.title + '"' + (au ? ' inauthor:' + au : '')));
    let hit = (j.items || []).map(fromGoogle).find((r) => r.cover);
    if (!hit) { const j2 = await fetchJson('https://www.googleapis.com/books/v1/volumes?maxResults=10&printType=books&q=' + encodeURIComponent(b.title + ' ' + (b.author || ''))); hit = (j2.items || []).map(fromGoogle).find((r) => r.cover); }
    if (hit) return hit;
  } catch (e) { errs++; lastErr = 'Google ' + e.message; }
  try {
    const j = await fetchJson('https://openlibrary.org/search.json?limit=5&fields=title,author_name,number_of_pages_median,cover_i,isbn,language&title=' + encodeURIComponent(b.title) + (au ? '&author=' + encodeURIComponent(au) : ''));
    const hit = (j.docs || []).map(fromOL).find((r) => r.cover);
    if (hit) return hit;
  } catch (e) { errs++; lastErr += (lastErr ? ', ' : '') + 'Open Library ' + e.message; }
  if (errs === 2) throw new Error(lastErr);
  return null;
}
async function autoCovers() {
  if (coversRunning || !navigator.onLine) return;
  const todo = D.books.filter((x) => !x.cover && !x.coverSearched);
  if (!todo.length) return;
  coversRunning = true; let found = 0, err = '';
  toast('Szukam okładek: ' + todo.length + '…');
  try {
    for (const b of todo) {
      let r = null;
      try { r = await findCover(b); } catch (e) { err = e.message; break; }
      b.coverSearched = true;
      if (r) { found++; b.cover = await inlineCover(r.cover); if (!b.pages && r.pages) b.pages = int(r.pages, 0); }
      persist(); if (!ui.sheet) render();
      await new Promise((res) => setTimeout(res, 700));
    }
  } finally { coversRunning = false; }
  toast(err ? 'Okładki: znaleziono ' + found + '. Błąd sieci (' + err + '), spróbuję przy następnym otwarciu.' : 'Okładki: znaleziono ' + found + ' z ' + todo.length + '.');
}

// ---------- akcje ----------
const newBookForm = (past) => ({ title: '', author: '', pages: '', cover: '', isbn: '', past: !!past, rating: 0, top: false, note: '', month: '', year: String(new Date().getFullYear() - (past ? 1 : 0)) });
function finishedFrom(f) { return f.year ? (f.month ? f.year + '-' + f.month : String(f.year)) : ''; }
function splitFinished(b) { const p = (b.finished || '').split('-'); return { year: p[0] || '', month: p[1] || '' }; }

const A = {
  tab: (x) => { ui.tab = x; ui.sheet = ''; $('#screen').scrollTop = 0; },
  close: () => { ui.sheet = ''; },
  bg: (x, el, ev) => { if (ev.target === el && ui.sheet !== 'stop') ui.sheet = ''; else return false; },
  openAdd: () => { ui.sheet = 'add'; ui.addMode = 'szukaj'; ui.results = null; ui.f = newBookForm(false); },
  openAddPast: () => { ui.sheet = 'add'; ui.addMode = 'szukaj'; ui.results = null; ui.f = newBookForm(true); },
  mode: (x) => { ui.addMode = x; ui.scanMsg = ''; },
  past: (x) => { ui.f.past = x === '1'; if (ui.f.past && ui.f.year === String(new Date().getFullYear())) ui.f.year = String(new Date().getFullYear() - 1); },
  rate: (x) => { ui.f.rating = ui.f.rating === +x ? 0 : +x; },
  toggleTop: () => { ui.f.top = !ui.f.top; },
  search: async () => {
    const q = (ui.f.q || '').trim(); if (!q) return false;
    document.activeElement && document.activeElement.blur();
    if (/^[\d-]{10,17}$/.test(q)) { ui.f.isbn = q.replace(/-/g, ''); return A.isbnLookup(); }
    ui.searching = true; render();
    ui.results = await searchOnline(q); ui.searching = false;
    if (!navigator.onLine) toast('Brak internetu.');
  },
  pickResult: (x) => { const r = ui.results[+x]; const keep = ui.f.past; fillFromResult(r); ui.f.past = keep; toast('Sprawdź dane i dodaj.'); },
  isbnLookup: async () => {
    const isbn = (ui.f.isbn || '').replace(/[^0-9X]/gi, ''); if (isbn.length < 10) { toast('ISBN ma 10 lub 13 cyfr.'); return false; }
    document.activeElement && document.activeElement.blur();
    return onIsbn(isbn).then(() => false);
  },
  photo: () => { $('#fileCover').click(); return false; },
  coverSearch: async () => {
    const f = ui.f; ui.coverBusy = true; ui.coverRes = null; render();
    try {
      const au = (f.author || '').split(/[ ,]+/).filter(Boolean).pop() || '';
      const [a, b] = await Promise.all([searchOnline(f.title + ' ' + au), searchOnline('intitle:' + f.title)]);
      const seen = new Set(); ui.coverRes = [...a, ...b].filter((r) => r.cover && !seen.has(r.cover) && seen.add(r.cover)).slice(0, 12);
    } finally { ui.coverBusy = false; }
  },
  coverPick: async (x) => { const r = ui.coverRes[+x]; ui.coverRes = null; ui.f.cover = r.cover; render(); ui.f.cover = await inlineCover(r.cover); },
  addBook: async () => {
    const f = ui.f; const title = (f.title || '').trim();
    if (!title) { toast('Wpisz tytuł.'); return false; }
    const b = { id: uid(), title, author: (f.author || '').trim(), pages: int(f.pages, 0), cover: f.cover || '', isbn: f.isbn || '', added: Date.now(), lastAt: Date.now(), status: f.past ? 'done' : 'reading', startPage: 0, rating: 0, top: false, note: '', finished: '' };
    if (f.past) Object.assign(b, { rating: f.rating || 0, top: !!f.top, note: (f.note || '').trim(), finished: finishedFrom(f) });
    D.books.push(b);
    if (!f.past) D.settings.activeId = b.id;
    persist(); ui.sheet = ''; ui.tab = f.past ? 'przeczytane' : 'czytam';
    toast(f.past ? 'Dodano na półkę.' : 'Dodano. Możesz zaczynać.');
    if (b.cover && !b.cover.startsWith('data:')) inlineCover(b.cover).then((c) => { if (c !== b.cover) { b.cover = c; persist(); render(); } });
  },
  openPick: () => { ui.sheet = 'pick'; },
  pick: (x) => { D.settings.activeId = x; const b = bookById(x); b.lastAt = Date.now(); persist(); ui.sheet = ''; },
  start: () => { const b = activeBook(); if (!b) return false; D.settings.timer = { bookId: b.id, start: Date.now(), paused: 0, pausedAt: null }; persist(); },
  pause: () => { const t = D.settings.timer; if (!t) return false; if (t.pausedAt) { t.paused += Date.now() - t.pausedAt; t.pausedAt = null; } else t.pausedAt = Date.now(); persist(); },
  stop: () => {
    const b = activeBook(); const secs = timerSecs(); const t = D.settings.timer;
    if (t && !t.pausedAt) t.pausedAt = Date.now();
    persist();
    const m = Math.max(1, Math.round(secs / 60));
    ui.f = { counter: m, min: String(m), page: '' }; ui.sheet = 'stop';
  },
  minStep: (x) => { ui.f.min = String(Math.max(1, int(ui.f.min, 0) + int(x, 0))); },
  pageStep: (x) => { const b = activeBook(); let p = int(ui.f.page, pageOf(b)) + int(x, 0); if (b.pages) p = Math.min(b.pages, p); ui.f.page = String(p); },
  pageEnd: () => { ui.f.page = String(activeBook().pages); },
  discard: () => { D.settings.timer = null; persist(); ui.sheet = ''; },
  saveSession: () => {
    const b = activeBook(), t = D.settings.timer; const from = pageOf(b);
    let to = int(ui.f.page, from); if (b.pages) to = Math.min(b.pages, to); to = Math.max(0, to);
    const min = Math.max(1, int(ui.f.min, 1)); const end = t ? (t.pausedAt || Date.now()) : Date.now(); const start = t ? t.start : end - min * 60000;
    D.sessions.push({ id: uid(), bookId: b.id, date: iso(new Date(start)), ts: start, start, end, minutes: min, from, to, checked: min !== ui.f.counter });
    D.settings.timer = null; b.lastAt = Date.now();
    if (b.pages && to >= b.pages) {
      b.status = 'done'; b.finished = todayIso(); D.settings.activeId = (reading()[0] || {}).id || null;
      ui.f = { bookId: b.id, rating: 0, top: false, note: '' }; ui.sheet = 'grat';
    } else { ui.sheet = ''; toast('Zapisano · ' + min + ' min · +' + Math.max(0, to - from) + ' str.'); }
    persist();
  },
  saveRating: () => { const b = bookById(ui.f.bookId); Object.assign(b, { rating: ui.f.rating || 0, top: !!ui.f.top, note: (ui.f.note || '').trim() }); persist(); ui.sheet = ''; ui.tab = 'przeczytane'; ui.filter = 'year'; },
  calPrev: () => { if (--ui.calM < 0) { ui.calM = 11; ui.calY--; } },
  calNext: () => { if (++ui.calM > 11) { ui.calM = 0; ui.calY++; } },
  openDay: (x) => {
    const edit = {}; D.sessions.filter((s) => s.date === x).forEach((s) => { edit[s.id] = { min: String(s.minutes), from: String(s.from), to: String(s.to) }; });
    ui.f = { day: x, edit, adding: false }; ui.sheet = 'day';
  },
  saveEdit: (x) => {
    const s = D.sessions.find((z) => z.id === x), e = ui.f.edit[x];
    s.minutes = Math.max(0, int(e.min, s.minutes)); s.from = Math.max(0, int(e.from, s.from)); s.to = Math.max(0, int(e.to, s.to)); s.checked = true;
    persist(); toast('Sesja poprawiona.'); A.openDay(ui.f.day);
  },
  delSession: (x) => { if (!confirm('Usunąć tę sesję?')) return false; D.sessions = D.sessions.filter((z) => z.id !== x); persist(); A.openDay(ui.f.day); },
  newSession: () => { const b = activeBook() || reading()[0] || D.books[0]; const p = b ? pageOf(b) : 0; ui.f.adding = true; ui.f.n = { bookId: b ? b.id : '', min: '30', from: String(p), to: '' }; },
  addSession: () => {
    const n = ui.f.n, b = bookById(n.bookId); if (!b) return false;
    const from = int(n.from, 0), to = int(n.to, from), min = Math.max(1, int(n.min, 30));
    const ts = parseIso(ui.f.day).getTime() + 12 * 3600e3;
    D.sessions.push({ id: uid(), bookId: b.id, date: ui.f.day, ts, start: ts, end: ts + min * 60000, minutes: min, from, to, manual: true, checked: true });
    persist(); toast('Sesja dodana.'); A.openDay(ui.f.day);
  },
  filter: (x) => { ui.filter = x; },
  onlyTop: () => { ui.onlyTop = !ui.onlyTop; },
  openBook: (x) => { ui.f = { bookId: x }; ui.sheet = 'book'; },
  bookTop: () => { const b = bookById(ui.f.bookId); b.top = !b.top; persist(); },
  editBook: (x) => { ui.coverRes = null; const b = bookById(x); ui.f = Object.assign({ bookId: x, title: b.title, author: b.author, pages: b.pages ? String(b.pages) : '', cover: b.cover, rating: b.rating, top: b.top, note: b.note }, splitFinished(b)); ui.sheet = 'edit'; },
  saveBook: () => {
    const f = ui.f, b = bookById(f.bookId); if (!(f.title || '').trim()) { toast('Wpisz tytuł.'); return false; }
    Object.assign(b, { title: f.title.trim(), author: (f.author || '').trim(), pages: int(f.pages, 0), cover: f.cover || '' });
    if (b.status === 'done') Object.assign(b, { rating: f.rating || 0, top: !!f.top, note: (f.note || '').trim(), finished: finishedFrom(f) });
    persist(); if (b.status === 'done') { ui.f = { bookId: b.id }; ui.sheet = 'book'; } else ui.sheet = '';
  },
  markDone: () => { const b = bookById(ui.f.bookId); if (D.settings.timer && D.settings.timer.bookId === b.id) { toast('Najpierw zatrzymaj licznik.'); return false; } Object.assign(b, { title: (ui.f.title || b.title).trim(), status: 'done', finished: todayIso() }); D.settings.activeId = (reading()[0] || {}).id || null; persist(); ui.f = { bookId: b.id, rating: 0, top: false, note: '' }; ui.sheet = 'grat'; },
  delBook: () => {
    const b = bookById(ui.f.bookId); if (!confirm('Usunąć „' + b.title + '” razem z jej sesjami?')) return false;
    D.books = D.books.filter((x) => x.id !== b.id); D.sessions = D.sessions.filter((s) => s.bookId !== b.id);
    if (D.settings.timer && D.settings.timer.bookId === b.id) D.settings.timer = null;
    persist(); ui.sheet = '';
  },
  remind: (x, el) => { D.settings.remind = el.checked; persist(); },
  export: async () => {
    const name = 'ksiazki-' + todayIso() + '.json';
    const data = { app: 'ksiazki', version: 1, exportedAt: new Date().toISOString(), books: D.books, sessions: D.sessions, settings: Object.assign({}, D.settings, { timer: null }) };
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    let ok = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); ok = true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
    if (!ok) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
    D.settings.lastBackup = Date.now(); persist(); ui.exported = name;
  },
  import: () => { $('#fileImport').click(); return false; }
};

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-a]'); if (!el || el.tagName === 'FORM' || el.disabled) return;
  if (el.tagName === 'INPUT' && el.type !== 'checkbox') return;
  const fn = A[el.dataset.a]; if (!fn) return;
  const r = await fn(el.dataset.x, el, ev);
  if (r !== false) render();
});
document.addEventListener('submit', async (ev) => {
  const el = ev.target.closest('form[data-a]'); if (!el) return; ev.preventDefault();
  const r = await A[el.dataset.a](); if (r !== false) render();
});
document.addEventListener('input', (ev) => {
  const k = ev.target.dataset && ev.target.dataset.b; if (!k) return;
  const path = k.split('.'); let o = ui.f; for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  o[path[path.length - 1]] = ev.target.value;
});
document.addEventListener('change', (ev) => { if (ev.target.tagName === 'SELECT' && ev.target.dataset.b) ev.target.dispatchEvent(new Event('input', { bubbles: true })); });

$('#fileCover').addEventListener('change', async (ev) => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try { ui.f.cover = await shrinkImage(file); render(); } catch (e) { toast('Nie udało się wczytać zdjęcia.'); }
});
$('#fileImport').addEventListener('change', async (ev) => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (!Array.isArray(j.books) || !Array.isArray(j.sessions)) throw new Error('To nie jest plik kopii.');
    if (!confirm('Wczytać kopię? ' + j.books.length + ' książek zastąpi dane w telefonie.')) return;
    D = { books: j.books, sessions: j.sessions, settings: Object.assign(EMPTY().settings, j.settings || {}, { timer: null }) };
    persist(); toast('Kopia wczytana.'); ui.tab = 'czytam'; render(); autoCovers();
  } catch (e) { toast('Błąd: ' + e.message); }
});

// ---------- start ----------
(async function init() {
  try { const d = await dbGet('data'); if (d && d.books) D = Object.assign(EMPTY(), d, { settings: Object.assign(EMPTY().settings, d.settings || {}) }); } catch (e) { toast('Nie mogę otworzyć danych: ' + e.message); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  render();
  setInterval(tick, 1000);
  autoCovers();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
})();
