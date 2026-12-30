/* Time tree: data store.
   Everything is kept on this device (IndexedDB), so the app works without internet.
   When a private GitHub repository is connected, this device and the repository merge their changes:
   for each item, the most recent change wins, and deletions are remembered so items don't come back. */
(function () {
  'use strict';
  const T = window.TT;
  const API = 'https://api.github.com';
  const DIR = 'time-tree/';
  // Versions before 2.38 empty a .json file of a kind they don't know. They leave any other file alone, so sprints have one of those.
  const SPRINTS = DIR + 'sprints.data', LIVE = DIR + 'live.data';
  const KINDS_V = 3;                   // goes up with each new kind: the repository is then read once more in full
  const DB_NAME = 'time-tree', DB_STORE = 'kv', LS_FALLBACK = 'time-tree.v3', LS_OLD = 'time-tree.v2';
  const CLEAN = { nodes: T.node, tasks: T.task, tags: T.tag, notes: T.note, sessions: T.session, done: T.task, running: T.timer, dbs: T.dbdef, entries: T.entry, trash: T.trash, scenes: T.scene, themes: T.theme, sprints: T.sprint, live: T.live };
  const MAPS = Object.keys(CLEAN);
  const KEEP_DEAD = 400 * 86400000;   // how long a deletion is remembered
  const PUSH_GAP = 30000;              // at most one upload every 30 seconds
  const POLL = 60000;                  // look for changes from other devices every minute

  const S = {
    nodes: new Map(), tasks: new Map(), tags: new Map(), notes: new Map(),
    sessions: new Map(), done: new Map(), running: new Map(), settings: { stop: true },
    scenes: new Map(),                    // your scenes for the background (edits of the built-in ones, and your own)
    themes: new Map(),                    // your panel colours (edits of the built-in ones, and your own)
    sprints: new Map(),                   // your sprints: the plans, and how each one went
    live: new Map(),                      // the sprint that is running
    trash: new Map(),                     // things you deleted, until you restore them or delete them forever
    dbs: new Map(), entries: new Map(),   // your own databases (and the properties you added to each type), their entries
    ready: false,
    link: null,      // { repo: 'owner/name', branch } once a repository is connected
    sync: 'local',   // 'local' | 'synced' | 'pending' | 'saving' | 'offline' | 'error' | 'blocked' | 'wait'
    syncMsg: '', lastSync: 0
  };
  const subs = new Set(), msgs = new Set();
  let rq = 0;
  const changed = () => { if (rq) return; rq = setTimeout(() => { rq = 0; subs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }, 0); };
  const warn = m => msgs.forEach(f => { try { f(m); } catch (e) { console.error(e); } });
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- items and their change times ---------- */
  // Every item has a key "kind/id". U holds the time of its last change; D holds deleted keys: { u, f } (f = the file it was in).
  const U = new Map(), D = new Map();
  let clock = 0;
  const tick = () => (clock = Math.max(Date.now(), clock + 1));
  const splitKey = k => { const i = k.indexOf('/'); return [k.slice(0, i), k.slice(i + 1)]; };
  const getVal = (kind, id) => kind === 'settings' ? (id === 'main' ? S.settings : undefined) : S[kind].get(id);
  function valid(kind, v) {
    if (!v || typeof v !== 'object') return false;
    if (kind === 'sessions') return Number.isFinite(v.s) && Number.isFinite(v.e);
    if (kind === 'done') return Number.isFinite(v.done);
    if (kind === 'running') return Number.isFinite(v.s);
    if (kind === 'entries') return typeof v.db === 'string' && !!v.db;
    if (kind === 'trash') return Array.isArray(v.items);
    if (kind === 'live') return Array.isArray(v.blocks) && v.blocks.length > 0;
    if (kind === 'scenes' || kind === 'themes' || kind === 'sprints') return typeof v.name === 'string';
    return true;
  }
  function clean(kind, id, v) {
    if (kind === 'settings') return v && typeof v === 'object' ? T.settings(v) : null;
    if (!CLEAN[kind] || !valid(kind, v)) return null;
    return CLEAN[kind]({ ...v, id });
  }
  function setVal(kind, id, v) {
    if (kind === 'settings') { S.settings = v; return; }
    S[kind].set(id, v);
    if (v.no) { const ser = T.series(kind, v); NOS.set(ser + ':' + id, v.no); if (maxNo && v.no > (maxNo.get(ser) || 0)) maxNo.set(ser, v.no); }
  }

  /* ---------- ID numbers (#12): one series each for groups, activities, tasks, sessions and tags ---------- */
  const NOS = new Map();   // "series:id" -> the item's last known number, to give it back if a copy without it arrives
  const SER_KINDS = { group: ['nodes'], activity: ['nodes'], task: ['tasks', 'done'], session: ['sessions'], tag: ['tags'] };
  let maxNo = null, numbered = false;
  function seriesItems(ser, fn) { for (const kind of SER_KINDS[ser]) for (const [id, v] of S[kind]) if (T.series(kind, v) === ser) fn(kind, id, v); }
  // numbers of things in the Trash stay taken, so a restored item keeps its number
  function trashMax(ser) { let m = 0; for (const t of S.trash.values()) for (const i of t.items) if (SER_KINDS[ser].includes(i.k) && T.posInt(i.v.no) && T.series(i.k, i.v) === ser && i.v.no > m) m = i.v.no; return m; }
  function nextNo(ser) {
    if (!maxNo) { maxNo = new Map(); for (const x of Object.keys(SER_KINDS)) { let m = trashMax(x); seriesItems(x, (k, id, v) => { if (v.no > m) m = v.no; }); maxNo.set(x, m); } }
    const n = (maxNo.get(ser) || 0) + 1; maxNo.set(ser, n); return n;
  }
  // Gives a number to every item without one and settles two items sharing a number (from two devices adding
  // things offline). The same data gives the same numbers on every device. An item imported from Simple Time
  // Tracker keeps its number from there; otherwise the older item keeps its number and the newer one gets a new one.
  function ensureNumbers() {
    numbered = true;
    let fixed = 0;
    for (const ser of Object.keys(SER_KINDS)) {
      const items = [];
      seriesItems(ser, (kind, id, v) => items.push({ kind, id, v, at: ser === 'session' ? v.s : ser === 'tag' ? 0 : v.created || 0, own: !!v.no && v.no === T.sttNo(id) }));
      const order = (x, y) => (y.own - x.own) || (x.at - y.at) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
      const used = new Map(), need = [];
      for (const x of items.filter(x => x.v.no).sort(order)) { if (used.has(x.v.no)) need.push(x); else used.set(x.v.no, x); }
      for (const x of items.filter(x => !x.v.no).sort(order)) {
        const c = NOS.get(ser + ':' + x.id) || T.sttNo(x.id);
        if (c && !used.has(c)) { used.set(c, x); x.set = c; } else need.push(x);
      }
      let max = trashMax(ser); for (const n of used.keys()) if (n > max) max = n;
      for (const x of need.sort(order)) x.set = ++max;
      for (const x of items) if (x.set && x.set !== x.v.no) { change(x.kind, x.id, { ...x.v, no: x.set }); fixed++; }
    }
    if (fixed) maxNo = null;
    return fixed;
  }
  function delVal(kind, id) { if (kind === 'settings') S.settings = { stop: true }; else S[kind].delete(id); }
  const ym = ms => { const d = new Date(ms); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  function fileFor(kind, id, v) {
    if (kind === 'sessions') return DIR + 'months/' + ym(v.s) + '.json';
    if (kind === 'done') return DIR + 'months/' + ym(v.done) + '.json';
    if (kind === 'notes') return DIR + 'notes/' + id + '.json';
    if (kind === 'nodes') return DIR + 'groups-and-activities.json';
    if (kind === 'tasks') return DIR + 'tasks.json';
    if (kind === 'tags') return DIR + 'tags.json';
    if (kind === 'scenes') return DIR + 'scenes.json';
    if (kind === 'themes') return DIR + 'panel-colours.json';
    if (kind === 'sprints') return SPRINTS;
    if (kind === 'live') return LIVE;
    if (kind === 'dbs') return DIR + 'databases.json';
    if (kind === 'entries') return DIR + 'entries/' + id + '.json';
    if (kind === 'trash') return DIR + 'trash/' + id + '.json';
    return DIR + 'state.json'; // running timers and settings
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- a change made on this device ---------- */
  let outbox = [], outT = 0;
  function change(kind, id, v) {
    const key = kind + '/' + id;
    const old = getVal(kind, id);
    if (v && old && same(old, v)) return;
    if (!v && !old) return;
    const u = tick();
    const oldF = old ? fileFor(kind, id, old) : null;
    if (v) { setVal(kind, id, v); U.set(key, u); D.delete(key); markDirty(fileFor(kind, id, v)); outbox.push([key, { u, v }, null]); }
    else { delVal(kind, id); U.delete(key); D.set(key, { u, f: oldF }); outbox.push([key, { u, d: 1 }, oldF]); }
    if (oldF) markDirty(oldF);
    if (!outT) outT = setTimeout(flushOutbox, 0);
    saveSoon(); syncSoon(); changed();
  }
  // Another copy of the app (a second tab or window on this device), or a file from GitHub, brings an item.
  function mergeEntry(key, e, f) {
    if (!e || typeof key !== 'string' || !Number.isFinite(e.u)) return false;
    const [kind, id] = splitKey(key);
    if (!id || !(CLEAN[kind] || (kind === 'settings' && id === 'main')) || id !== T.safeId(id)) return false;
    const curU = U.has(key) ? U.get(key) : D.has(key) ? D.get(key).u : -1;
    if (e.u < curU) return false;
    const val = e.v ? clean(kind, id, e.v) : null;
    if (e.v && !val) return false;
    if (e.u === curU) { // same moment on two devices: both pick the same winner, preferring a copy that has its ID number
      const cur = U.has(key) ? getVal(kind, id) : null;
      const mn = cur && cur.no ? 1 : 0, tn = val && val.no ? 1 : 0;
      if (mn !== tn) { if (mn > tn) return false; }
      else if (JSON.stringify(val) <= JSON.stringify(cur)) return false;
    }
    if (e.u < Date.now() + 366 * 86400000) clock = Math.max(clock, e.u);
    if (val) { setVal(kind, id, val); U.set(key, e.u); D.delete(key); }
    else { delVal(kind, id); U.delete(key); D.set(key, { u: e.u, f: f || null }); }
    return true;
  }
  function allEntries(fn) {
    for (const kind of MAPS) for (const [id, v] of S[kind]) { const key = kind + '/' + id; fn(key, { u: U.get(key) || 1, v }, fileFor(kind, id, v)); }
    fn('settings/main', { u: U.get('settings/main') || 1, v: S.settings }, fileFor('settings', 'main'));
    const old = Date.now() - KEEP_DEAD;
    for (const [key, d] of [...D]) { if (d.u < old || !d.f) { D.delete(key); continue; } fn(key, { u: d.u, d: 1 }, d.f); }
  }

  /* ---------- other tabs on this device ---------- */
  let bc = null;
  try { bc = new BroadcastChannel('time-tree'); } catch (e) { bc = null; }
  function flushOutbox() {
    outT = 0;
    const list = outbox; outbox = [];
    if (bc && list.length) { try { bc.postMessage({ t: 'e', list }); } catch (e) { /* ignore */ } }
  }
  if (bc) bc.onmessage = ev => {
    const m = ev.data || {};
    if (m.t === 'e' && Array.isArray(m.list)) {
      let any = false;
      for (const [key, e, f] of m.list) if (mergeEntry(key, e, f)) { any = true; const [kind, id] = splitKey(key); markDirty(e.v ? fileFor(kind, id, getVal(kind, id)) : f); }
      if (any) { saveSoon(); syncSoon(); changed(); }
    } else if (m.t === 'link') loadLink().then(() => { status(); changed(); });
  };

  /* ---------- saving on this device ---------- */
  let dbP = null;
  function db() {
    if (!dbP) dbP = new Promise((res, rej) => {
      if (!('indexedDB' in self)) return rej(new Error('no IndexedDB'));
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocked'));
    });
    return dbP;
  }
  async function kvGet(k) {
    try {
      const d = await db();
      return await new Promise((res, rej) => { const q = d.transaction(DB_STORE).objectStore(DB_STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    } catch (e) { try { return (JSON.parse(localStorage.getItem(LS_FALLBACK) || '{}'))[k]; } catch (e2) { return undefined; } }
  }
  async function kvPut(obj) {
    try {
      const d = await db();
      await new Promise((res, rej) => { const tx = d.transaction(DB_STORE, 'readwrite'); const st = tx.objectStore(DB_STORE); for (const [k, v] of Object.entries(obj)) { if (v === undefined) st.delete(k); else st.put(v, k); } tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
      return true;
    } catch (e) {
      try { const cur = JSON.parse(localStorage.getItem(LS_FALLBACK) || '{}'); for (const [k, v] of Object.entries(obj)) { if (v === undefined) delete cur[k]; else cur[k] = v; } localStorage.setItem(LS_FALLBACK, JSON.stringify(cur)); return true; }
      catch (e2) { return false; }
    }
  }
  const dataRecord = () => ({
    v: 3, nodes: [...S.nodes.values()], tasks: [...S.tasks.values()], tags: [...S.tags.values()], notes: [...S.notes.values()],
    sessions: [...S.sessions.values()], done: [...S.done.values()], running: [...S.running.values()], settings: S.settings,
    dbs: [...S.dbs.values()], entries: [...S.entries.values()], trash: [...S.trash.values()], scenes: [...S.scenes.values()], themes: [...S.themes.values()], sprints: [...S.sprints.values()], live: [...S.live.values()],
    U: [...U], D: [...D], N: [...NOS], clock
  });
  const syncRecord = () => ({ cfg, meta, dirty: [...dirty] });
  let saveT = 0, saving = Promise.resolve(), saveWarned = false;
  function saveNow() {
    clearTimeout(saveT); saveT = 0;
    if (!S.ready) return saving;
    const rec = { data: dataRecord(), sync: syncRecord() };
    saving = saving.then(() => kvPut(rec)).then(ok => {
      if (!ok && !saveWarned) { saveWarned = true; warn('This device could not save your data. Save a backup from the Data tab.'); }
    });
    return saving;
  }
  const saveSoon = () => { if (!saveT) saveT = setTimeout(saveNow, 300); };
  addEventListener('pagehide', saveNow);

  function fill(d) {
    for (const kind of MAPS) for (const x of d[kind] || []) { if (x && x.id) { const v = clean(kind, T.safeId(x.id), x); if (v) S[kind].set(v.id, v); } }
    if (d.settings && typeof d.settings === 'object') S.settings = T.settings(d.settings);
  }

  /* ---------- GitHub connection ---------- */
  let cfg = null;      // { owner, repo, branch, token }
  let meta = { head: null, tree: null, shas: {}, imgs: {}, old: [], k: KINDS_V };
  const dirty = new Map(); // file path -> change number
  let gen = 0;
  function markDirty(p) { if (p) dirty.set(p, ++gen); }
  function markAllDirty() { allEntries((k, e, f) => markDirty(f)); }

  async function loadLink() {
    const r = await kvGet('sync');
    cfg = r && r.cfg && r.cfg.token ? r.cfg : null;
    meta = (r && r.meta) || { head: null, tree: null, shas: {}, imgs: {}, old: [], k: KINDS_V };
    if (!meta.imgs) meta.imgs = {};
    if (meta.k !== KINDS_V) { meta.head = null; meta.old = []; meta.k = KINDS_V; }
    dirty.clear();
    for (const [p, g] of (r && r.dirty) || []) { dirty.set(p, g); gen = Math.max(gen, g); }
    S.link = cfg ? { repo: cfg.owner + '/' + cfg.repo, branch: cfg.branch } : null;
  }

  function ghError(status, msg, res) {
    const e = new Error(msg || ('GitHub error ' + status)); e.status = status;
    if (res && (status === 403 || status === 429)) {
      const rem = res.headers.get('x-ratelimit-remaining'), reset = +res.headers.get('x-ratelimit-reset'), after = +res.headers.get('retry-after');
      if (status === 429 || rem === '0' || after || /rate limit/i.test(msg || '')) {
        e.rate = true; e.until = after ? Date.now() + after * 1000 : reset ? reset * 1000 + 1000 : Date.now() + 60000;
      }
    }
    return e;
  }
  async function gh(method, path, body, token) {
    let res;
    try {
      res = await fetch(API + path, {
        method, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + (token || cfg.token), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) { const x = new Error('No connection to GitHub.'); x.offline = true; throw x; }
    if (res.ok) return res.status === 204 ? null : res.json();
    let msg = '';
    try { msg = (await res.json()).message || ''; } catch (e) { /* no details */ }
    throw ghError(res.status, msg, res);
  }
  const repoPath = () => '/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo);
  const branchPath = () => cfg.branch.split('/').map(encodeURIComponent).join('/');
  const enc = new TextEncoder(), dec = new TextDecoder();
  function b64ToText(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return dec.decode(bytes);
  }
  function textToB64(text) {
    const bytes = enc.encode(text); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  // The same fingerprint Git gives a file, to see whether a file on GitHub already has this content.
  async function blobSha(text) {
    try {
      const body = enc.encode(text), head = enc.encode('blob ' + body.length + '\0');
      const all = new Uint8Array(head.length + body.length); all.set(head); all.set(body, head.length);
      const h = await crypto.subtle.digest('SHA-1', all);
      return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }

  // Files in the repository: {"app":"Time tree","format":1,"entries":{ "kind/id": {"u":time,"v":{...}} or {"u":time,"d":1} }}
  function fileText(list) {
    list.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    return '{"app":"Time tree","format":1,"entries":{\n' + list.map(([k, e]) => JSON.stringify(k) + ':' + JSON.stringify(e.v ? { u: e.u, v: e.v } : { u: e.u, d: 1 })).join(',\n') + '\n}}\n';
  }
  const EMPTY = fileText([]);
  function parseFile(text) {
    try { const d = JSON.parse(text); return d && d.entries && typeof d.entries === 'object' ? d.entries : null; } catch (e) { return null; }
  }
  function buildFiles(paths) {
    const out = new Map();
    for (const p of paths) out.set(p, []);
    allEntries((k, e, f) => { const l = out.get(f); if (l) l.push([k, e]); });
    const texts = new Map();
    for (const [p, l] of out) texts.set(p, fileText(l));
    return texts;
  }
  async function pool(list, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); } }));
  }
  const README = '# Time tree data\n\nThis private repository holds the data of your Time tree app: groups, activities, sessions, tasks, notes, tags, your own databases, your scenes and panel colours, and the Trash.\n' +
    'The app reads and writes these files by itself. Editing them by hand can break the sync.\n' +
    'Every sync is a commit, so the history of this repository keeps every earlier version of your data.\n';

  /* ---------- pictures in notes ----------
     Each picture is kept on this device (IndexedDB, key "img:ID"), and in the repository as time-tree/images/ID.webp
     (or .jpg, .png, .gif). A picture never changes: a new one gets a new ID. Notes point to them as ![caption](img:ID). */
  const IMG = new Set(), imgURL = new Map(), imgWait = new Map(), imgSubs = new Set();
  const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };
  const MIME = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif' };
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => { const tx = d.transaction(DB_STORE, mode); const q = fn(tx.objectStore(DB_STORE)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
  }
  const imgBlob = id => idb('readonly', st => st.get('img:' + id)).catch(() => null);
  const imgPut = (id, blob) => idb('readwrite', st => st.put(blob, 'img:' + id));
  // pictures in notes, and on the pages of groups, activities and tasks
  const usedImages = () => {
    const u = new Set();
    for (const n of S.notes.values()) for (const id of T.noteImages(n.body)) u.add(id);
    for (const n of S.nodes.values()) if (n.body) for (const id of T.noteImages(n.body)) u.add(id);
    for (const m of [S.tasks, S.done]) for (const t of m.values()) if (t.note) for (const id of T.noteImages(t.note)) u.add(id);
    for (const e of S.entries.values()) if (e.body) for (const id of T.noteImages(e.body)) u.add(id);
    // pictures of things in the Trash stay until the Trash is emptied
    for (const t of S.trash.values()) for (const i of t.items) { const v = i.v; for (const b of [v.body, v.note]) if (typeof b === 'string') for (const id of T.noteImages(b)) u.add(id); if (v.props && typeof v.props === 'object') for (const x of Object.values(v.props)) if (Array.isArray(x)) for (const id of x) if (/^img[a-z0-9]{6,40}$/.test(id)) u.add(id); }
    // the pictures of your scenes
    for (const x of S.scenes.values()) if (x.pic) u.add(x.pic);
    // pictures kept in a “Pictures” property
    for (const m of [S.nodes, S.tasks, S.done, S.notes, S.entries]) for (const x of m.values()) if (x.props) for (const v of Object.values(x.props)) if (Array.isArray(v)) for (const id of v) if (/^img[a-z0-9]{6,40}$/.test(id)) u.add(id);
    return u;
  };
  const toUpload = () => [...usedImages()].filter(id => IMG.has(id) && !meta.imgs[id]);
  function blobToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
  function b64ToBytes(b64) { const bin = atob(String(b64 || '').replace(/\s/g, '')); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  async function addImage(blob) {
    if (!blob || !EXT[blob.type]) return null;
    const id = T.uid('img');
    try { await imgPut(id, blob); } catch (e) { return null; }
    IMG.add(id); imgURL.set(id, URL.createObjectURL(blob));
    return id;
  }
  // Brings a picture from the repository when this device doesn't have it yet.
  function fetchImage(id) {
    if (IMG.has(id)) return Promise.resolve(true);
    const r = meta.imgs && meta.imgs[id];
    if (!cfg || !r || !navigator.onLine) return Promise.resolve(false);
    if (imgWait.has(id)) return imgWait.get(id);
    const p = (async () => {
      try {
        const b = await gh('GET', repoPath() + '/git/blobs/' + r.sha);
        const blob = new Blob([b64ToBytes(b.content)], { type: MIME[r.p.split('.').pop()] || 'application/octet-stream' });
        await imgPut(id, blob); IMG.add(id);
        imgSubs.forEach(f => { try { f(id); } catch (e) { /* ignore */ } });
        return true;
      } catch (e) { return false; } finally { imgWait.delete(id); }
    })();
    imgWait.set(id, p);
    return p;
  }
  async function imageURL(id) {
    if (imgURL.has(id)) return imgURL.get(id);
    let blob = IMG.has(id) ? await imgBlob(id) : null;
    if (!blob && await fetchImage(id)) blob = await imgBlob(id);
    if (!blob) return null;
    if (!imgURL.has(id)) imgURL.set(id, URL.createObjectURL(blob));
    return imgURL.get(id);
  }
  // After a sync: bring the pictures that notes use and this device doesn't have, two at a time.
  let prefetching = false;
  async function prefetchImages() {
    if (prefetching || !cfg) return; prefetching = true;
    try { await pool([...usedImages()].filter(id => !IMG.has(id) && meta.imgs[id]), 2, id => fetchImage(id)); } finally { prefetching = false; }
  }
  // Backups: the pictures that notes use, as data URLs.
  async function exportImages() {
    const out = {};
    for (const id of usedImages()) {
      const blob = IMG.has(id) ? await imgBlob(id) : (await fetchImage(id)) ? await imgBlob(id) : null;
      if (blob) out[id] = 'data:' + blob.type + ';base64,' + await blobToB64(blob);
    }
    return out;
  }
  async function importImages(map) {
    let n = 0;
    for (const [id, url] of Object.entries(map || {})) {
      if (IMG.has(id) || id !== T.safeId(id)) continue;
      const m = /^data:(image\/(?:webp|jpeg|png|gif));base64,(.+)$/.exec(url); if (!m) continue;
      try { await imgPut(id, new Blob([b64ToBytes(m[2])], { type: m[1] })); IMG.add(id); n++; } catch (e) { /* skip */ }
    }
    return n;
  }

  async function syncRound() {
    const base = repoPath();
    let head;
    try { head = (await gh('GET', base + '/git/ref/heads/' + branchPath())).object.sha; }
    catch (e) {
      if (e.status === 404) {
        const info = await gh('GET', base); // throws 404 if the repository itself is gone
        if (info.default_branch && info.default_branch !== cfg.branch) { cfg.branch = info.default_branch; S.link = { repo: cfg.owner + '/' + cfg.repo, branch: cfg.branch }; meta = { head: null, tree: null, shas: {}, imgs: {}, old: [], k: KINDS_V }; return 'retry'; }
      }
      if (e.status === 409 || e.status === 404) { // the repository is still empty: add a first file
        try { await gh('PUT', base + '/contents/' + DIR + 'README.md', { message: 'Start Time tree data', content: textToB64(README) }); }
        catch (e2) { throw e; }
        return 'retry';
      }
      throw e;
    }
    if (meta.old.includes(head)) head = meta.head; // GitHub sometimes shows an older state for a few seconds after an upload
    const snap = new Map(dirty);
    if (head === meta.head && !snap.size && !toUpload().length) return 'done';

    let shas = meta.shas, treeSha = meta.tree;
    const texts = new Map(), cand = new Set(snap.keys());
    let gotRemote = false;
    if (head !== meta.head) {
      const commit = await gh('GET', base + '/git/commits/' + head);
      treeSha = commit.tree.sha;
      const tree = await gh('GET', base + '/git/trees/' + treeSha + '?recursive=1');
      shas = {};
      const imgs = {};
      for (const t of tree.tree || []) {
        if (t.type !== 'blob' || !t.path.startsWith(DIR)) continue;
        const im = /^time-tree\/images\/([A-Za-z0-9_-]{1,64})\.(webp|jpg|png|gif)$/.exec(t.path);
        if (im) imgs[im[1]] = { p: t.path, sha: t.sha };
        else if (t.path.endsWith('.json') || t.path === SPRINTS || t.path === LIVE) shas[t.path] = t.sha;
      }
      meta.imgs = imgs;
      const changedPaths = Object.keys(shas).filter(p => shas[p] !== meta.shas[p]);
      await pool(changedPaths, 4, async p => { const b = await gh('GET', base + '/git/blobs/' + shas[p]); texts.set(p, b.encoding === 'base64' ? b64ToText(b.content) : String(b.content || '')); });
      for (const p of changedPaths) {
        const entries = parseFile(texts.get(p));
        if (!entries) continue;
        for (const [k, e] of Object.entries(entries)) if (mergeEntry(k, e, p)) gotRemote = true;
        // something a newer version keeps there: leave that file alone, and read it again after an update
        if (Object.keys(entries).some(k => { const x = splitKey(k)[0]; return x !== 'settings' && !CLEAN[x]; })) { delete shas[p]; cand.delete(p); continue; }
        cand.add(p);
      }
      for (const p of Object.keys(meta.shas)) if (!(p in shas)) cand.add(p); // a file removed on GitHub gets written again
      if (gotRemote) { changed(); saveSoon(); mergedNew = true; }
    }

    const writes = [];
    for (const [p, text] of buildFiles(cand)) {
      if (!(p in shas) && text === EMPTY) continue;
      const sha = await blobSha(text);
      if (sha && sha === shas[p]) continue;
      if (texts.has(p) && texts.get(p) === text) continue;
      writes.push({ p, text, sha });
    }
    // pictures used by notes and not in the repository yet
    const ups = [];
    for (const id of toUpload()) {
      const blob = await imgBlob(id); if (!blob || !EXT[blob.type]) continue;
      const r = await gh('POST', base + '/git/blobs', { content: await blobToB64(blob), encoding: 'base64' });
      ups.push({ id, p: DIR + 'images/' + id + '.' + EXT[blob.type], sha: r.sha });
    }
    const finish = (h, tr, sh) => {
      meta = { head: h, tree: tr, shas: sh, imgs: meta.imgs, old: meta.old, k: KINDS_V };
      for (const [p, g] of snap) if (dirty.get(p) === g) dirty.delete(p);
    };
    if (!writes.length && !ups.length) { finish(head, treeSha, shas); return 'done'; }

    let tr = treeSha, part = [], size = 0;
    const flush = async () => { tr = (await gh('POST', base + '/git/trees', { base_tree: tr, tree: part.map(w => w.text != null ? { path: w.p, mode: '100644', type: 'blob', content: w.text } : { path: w.p, mode: '100644', type: 'blob', sha: w.sha }) })).sha; part = []; size = 0; };
    for (const w of [...writes, ...ups]) { const n = w.text != null ? w.text.length : 100; if (part.length && size + n > 1500000) await flush(); part.push(w); size += n; }
    if (part.length) await flush();
    const cm = await gh('POST', base + '/git/commits', { message: 'Sync from ' + deviceName(), tree: tr, parents: [head] });
    try { await gh('PATCH', base + '/git/refs/heads/' + branchPath(), { sha: cm.sha, force: false }); }
    catch (e) {
      if (e.status === 422 || e.status === 409) { // another device uploaded first: merge its changes, then try again
        meta = { head, tree: treeSha, shas, imgs: meta.imgs, old: meta.old, k: KINDS_V };
        for (const w of writes) markDirty(w.p);
        return 'retry';
      }
      throw e;
    }
    const newShas = { ...shas };
    for (const w of writes) newShas[w.p] = w.sha || '';
    for (const u of ups) meta.imgs[u.id] = { p: u.p, sha: u.sha };
    meta.old = [head, ...meta.old].slice(0, 8);
    finish(cm.sha, tr, newShas);
    pushedAt = Date.now();
    return 'done';
  }
  function deviceName() {
    const ua = navigator.userAgent || '';
    return /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone or iPad' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'a device';
  }

  let mergedNew = false, quiet = false;
  const poll = () => { if (!syncing) quiet = !dirty.size; return syncNow(); }; // a look for changes from other devices, without “Syncing…” each time
  let syncing = null, again = false, syncT = 0, pushedAt = 0, waitUntil = 0, problem = null, lastTry = 0;
  function status() {
    const prev = S.sync;
    S.sync = !cfg ? 'local' : problem && problem.kind === 'blocked' ? 'blocked' : !navigator.onLine ? 'offline' : syncing && !quiet ? 'saving'
      : problem ? problem.kind : dirty.size ? 'pending' : 'synced';
    S.syncMsg = problem ? problem.msg : '';
    if (prev !== S.sync) changed();
  }
  function syncSoon() {
    if (!cfg) return;
    const ms = Math.max(3000, pushedAt + PUSH_GAP - Date.now(), waitUntil - Date.now());
    clearTimeout(syncT); syncT = setTimeout(() => syncNow(), ms);
    status();
  }
  function describe(e) {
    if (e.offline) return { kind: 'offline', msg: 'No connection to GitHub right now. Your changes are kept here and sync when you’re back online.' };
    if (e.rate) return { kind: 'wait', msg: 'GitHub asked Time tree to slow down. Syncing starts again at ' + new Date(e.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' };
    if (e.status === 401) return { kind: 'blocked', msg: 'GitHub refused the key. It may have expired or been deleted. Connect this device again with a new key.' };
    if (e.status === 403) return { kind: 'blocked', msg: 'The key isn’t allowed to change the repository. Make a key with Contents: Read and write for it, then connect again.' };
    if (e.status === 404) return { kind: 'blocked', msg: 'GitHub can’t find the repository ' + (cfg ? cfg.owner + '/' + cfg.repo : '') + '. It may have been renamed or deleted, or the key doesn’t include it.' };
    return { kind: 'error', msg: 'Sync didn’t work this time' + (e.message ? ' (GitHub said: ' + e.message + ')' : '') + '. It tries again in a minute.' };
  }
  function syncNow(force) {
    if (!cfg || !S.ready) return Promise.resolve(false);
    if (syncing) { again = true; return syncing; }
    if (!force && problem && problem.kind === 'blocked') return Promise.resolve(false);
    if (!force && Date.now() < waitUntil) { syncSoon(); return Promise.resolve(false); }
    clearTimeout(syncT); syncT = 0;
    if (!navigator.onLine) { status(); return Promise.resolve(false); }
    lastTry = Date.now();
    const link = cfg;
    syncing = (async () => {
      let ok = false;
      try {
        for (let n = 0; n < 5; n++) {
          if (cfg !== link) return false;
          if (await syncRound() === 'done') { ok = true; break; }
          await sleep(800 * (n + 1) + Math.random() * 800);
        }
        if (cfg !== link) return false;
        if (ok) { problem = null; S.lastSync = Date.now(); }
        else problem = { kind: 'error', msg: 'Other devices kept changing the data during the sync. It tries again in a minute.' };
      } catch (e) {
        if (cfg !== link) return false;
        console.warn('sync', e);
        const p = describe(e);
        if (e.rate) waitUntil = e.until;
        else if (p.kind === 'error') waitUntil = Date.now() + 60000;
        if (p.kind !== 'offline' && (!problem || problem.msg !== p.msg)) warn(p.msg);
        problem = p;
      }
      return ok;
    })();
    status();
    return syncing.finally(() => {
      syncing = null; quiet = false;
      // number items after the first sync (so both devices number the same, merged data), and after merging
      // changes from another device, in case both added items while offline
      if (cfg && (!numbered || mergedNew)) { mergedNew = false; ensureNumbers(); }
      if (cfg && !problem) prefetchImages();
      saveNow(); status();
      if (again || dirty.size) { again = false; if (dirty.size && cfg && (!problem || problem.kind === 'error' || problem.kind === 'wait')) syncSoon(); }
    });
  }
  setInterval(() => { if (cfg && document.visibilityState === 'visible') syncNow(); }, POLL);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveNow(); if (cfg && dirty.size && Date.now() >= waitUntil) syncNow(); }
    else if (cfg && Date.now() - lastTry > 5000) syncNow();
  });
  addEventListener('online', () => { status(); if (cfg) syncNow(); });
  addEventListener('offline', status);

  function parseRepo(text) {
    const s = String(text || '').trim().replace(/\.git$/, '').replace(/\/+$/, '');
    const m = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/);
    return m ? { owner: m[1], repo: m[2] } : null;
  }
  async function connect(repoText, token) {
    const r = parseRepo(repoText);
    if (!r) return { ok: false, error: 'Write the repository as yourname/repository-name.' };
    token = String(token || '').trim();
    if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) return { ok: false, error: 'This doesn’t look like a GitHub key. A key starts with github_pat_ and is about 90 characters long.' };
    if (!navigator.onLine) return { ok: false, error: 'You’re offline. Connect to the internet first.' };
    let info;
    try { info = await gh('GET', '/repos/' + encodeURIComponent(r.owner) + '/' + encodeURIComponent(r.repo), null, token); }
    catch (e) {
      return { ok: false, error: e.offline ? 'Couldn’t reach GitHub. Check your internet connection.'
        : e.status === 401 ? 'GitHub refused this key. Check you copied all of it, and that it hasn’t expired.'
        : e.status === 404 ? 'GitHub can’t find ' + r.owner + '/' + r.repo + ' with this key. Check the name, and that you picked this repository when you made the key.'
        : e.rate ? 'GitHub asked to wait a little. Try again in a few minutes.'
        : 'GitHub answered: ' + e.message };
    }
    if (!info.private) return { ok: false, error: r.owner + '/' + r.repo + ' is public, so anyone could read your data. Use a private repository (see the setup guide).' };
    if (syncing) { try { await syncing; } catch (e) { /* ignore */ } }
    cfg = { owner: info.owner.login, repo: info.name, branch: info.default_branch || 'main', token };
    meta = { head: null, tree: null, shas: {}, imgs: {}, old: [], k: KINDS_V };
    problem = null; waitUntil = 0;
    S.link = { repo: cfg.owner + '/' + cfg.repo, branch: cfg.branch };
    markAllDirty();
    await saveNow();
    if (bc) bc.postMessage({ t: 'link' });
    status(); changed();
    const ok = await syncNow(true);
    return { ok: true, synced: ok, message: ok ? '' : S.syncMsg };
  }
  async function disconnect() {
    cfg = null; meta = { head: null, tree: null, shas: {}, imgs: {}, old: [], k: KINDS_V }; dirty.clear(); problem = null;
    clearTimeout(syncT); S.link = null; S.lastSync = 0;
    await saveNow();
    if (bc) bc.postMessage({ t: 'link' });
    status(); changed();
  }
  // A link that sets up another device: the repository and key travel after "#", which is never sent to any website.
  function pairLink() {
    if (!cfg) return '';
    const data = JSON.stringify({ r: cfg.owner + '/' + cfg.repo, b: cfg.branch, k: cfg.token });
    const b64 = btoa(data).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return location.origin + location.pathname + '#connect=' + b64;
  }
  function readPairLink(hash) {
    const m = String(hash || '').match(/^#?connect=([A-Za-z0-9_-]+)$/);
    if (!m) return null;
    try {
      const s = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const d = JSON.parse(atob(s + '='.repeat((4 - s.length % 4) % 4)));
      if (!d || typeof d.r !== 'string' || typeof d.k !== 'string' || !parseRepo(d.r)) return null;
      return { repo: d.r, token: d.k };
    } catch (e) { return null; }
  }

  /* ---------- the app's changes ---------- */
  const put = kind => obj => {
    const v = clean(kind, T.safeId(obj.id), obj);
    if (!v) return null;
    const ser = T.series(kind, v);
    if (ser && !v.no) { // keep the item's number; a new item gets the next one
      const old = getVal(kind, v.id) || (kind === 'tasks' ? S.done.get(v.id) : kind === 'done' ? S.tasks.get(v.id) : null);
      const keep = old && old.no && T.series(kind, old) === ser ? old.no : NOS.get(ser + ':' + v.id);
      if (keep) v.no = keep; else if (numbered) v.no = nextNo(ser);
    }
    change(kind, v.id, v);
    return S[kind].get(v.id) || v;
  };
  const del = kind => id => change(kind, id, null);
  const putTimer = put('running'), delTimer = del('running');
  function setSettings(s) { change('settings', 'main', T.settings({ ...S.settings, ...s })); }

  // Many changes at once: Simple Time Tracker import and backup restore. replace = remove what the backup doesn't have.
  async function bulk(d, replace, progress) {
    if (d.images) await importImages(d.images);
    if (replace) {
      for (const kind of MAPS) {
        const keep = new Set((d[kind] || []).filter(x => x && x.id).map(x => T.safeId(x.id)));
        for (const id of [...S[kind].keys()]) if (!keep.has(id)) change(kind, id, null);
      }
    }
    for (const kind of MAPS) for (const x of d[kind] || []) { if (x && x.id) { const v = clean(kind, T.safeId(x.id), x); if (v) change(kind, v.id, v); } }
    if (d.settings && typeof d.settings === 'object') setSettings(d.settings);
    if (numbered) ensureNumbers();
    await saveNow();
    if (progress) progress(1);
    if (cfg) syncSoon();
    return { ok: true, pending: !!cfg };
  }
  const dump = () => ({
    v: 2, nodes: [...S.nodes.values()], tasks: [...S.tasks.values()], tags: [...S.tags.values()], notes: [...S.notes.values()],
    sessions: [...S.sessions.values()], done: [...S.done.values()], running: [...S.running.values()], settings: S.settings,
    dbs: [...S.dbs.values()], entries: [...S.entries.values()], trash: [...S.trash.values()], scenes: [...S.scenes.values()], themes: [...S.themes.values()], sprints: [...S.sprints.values()]
  });

  async function init() {
    let d = await kvGet('data');
    let migrated = false;
    if (!d) { // data from the first version of the app, kept in localStorage
      try { d = JSON.parse(localStorage.getItem(LS_OLD) || 'null'); migrated = !!d; } catch (e) { d = null; }
    }
    if (d) {
      fill(d);
      for (const [k, u] of Array.isArray(d.U) ? d.U : []) if (typeof k === 'string' && Number.isFinite(u)) U.set(k, u);
      for (const [k, x] of Array.isArray(d.D) ? d.D : []) if (typeof k === 'string' && x && Number.isFinite(x.u)) D.set(k, { u: x.u, f: x.f || null });
      clock = Math.max(Number.isFinite(d.clock) ? d.clock : 0, 0);
      for (const [k, n] of Array.isArray(d.N) ? d.N : []) if (typeof k === 'string' && T.posInt(n)) NOS.set(k, n);
    }
    await loadLink();
    try { for (const k of await idb('readonly', st => st.getAllKeys())) if (typeof k === 'string' && k.startsWith('img:')) IMG.add(k.slice(4)); } catch (e) { /* no pictures */ }
    S.ready = true;
    if (migrated) { await saveNow(); try { localStorage.removeItem(LS_OLD); } catch (e) { /* ignore */ } }
    status(); changed();
    if (cfg && navigator.onLine) syncNow(); else ensureNumbers();
  }

  window.Store = {
    S, init, on: f => subs.add(f), onMessage: f => msgs.add(f),
    putNode: put('nodes'), delNode: del('nodes'), putTask: put('tasks'), delTask: del('tasks'),
    putTag: put('tags'), delTag: del('tags'), putNote: put('notes'), delNote: del('notes'),
    putSession: put('sessions'), delSession: del('sessions'), putDone: put('done'), delDone: del('done'),
    putTimer, delTimer, setSettings, bulk, dump,
    putDb: put('dbs'), delDb: del('dbs'), putEntry: put('entries'), delEntry: del('entries'),
    putTrash: put('trash'), delTrash: del('trash'), putScene: put('scenes'), delScene: del('scenes'), putTheme: put('themes'), delTheme: del('themes'), putSprint: put('sprints'), delSprint: del('sprints'), putLive: put('live'), delLive: del('live'), poll, gone: k => D.has(k),
    connect, disconnect, syncNow: () => syncNow(true), pairLink, readPairLink, parseRepo,
    addImage, imageURL, hasImage: id => IMG.has(id), onImage: f => imgSubs.add(f), exportImages
  };
})();
