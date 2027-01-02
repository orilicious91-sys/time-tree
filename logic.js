/* Time tree: pure helpers (no page or network access). Used by the app and by tests. */
(function (root) {
  'use strict';

  // Close to Simple Time Tracker's preset colours, by palette index.
  const PALETTE = ['#f44336', '#e91e63', '#9c27b0', '#673ab7', '#3f51b5', '#2196f3', '#03a9f4', '#00bcd4',
    '#009688', '#4caf50', '#8bc34a', '#cddc39', '#ffeb3b', '#ffc107', '#ff9800', '#ff5722', '#795548',
    '#9e9e9e', '#607d8b'];
  const DAY = 86400000;
  const pad = n => String(n).padStart(2, '0');

  function intToHex(v) {
    if (v === undefined || v === null || String(v).trim() === '') return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    return '#' + ((n >>> 0) & 0xffffff).toString(16).padStart(6, '0');
  }
  function pickColor(idx, custom) {
    const c = intToHex(custom);
    if (c) return c;
    const i = parseInt(idx, 10);
    return PALETTE[(Number.isFinite(i) && i >= 0 ? i : 0) % PALETTE.length];
  }
  const safeColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? String(c).toLowerCase() : '#888888';

  // "ic_brush_24px" -> "mi:brush"; an emoji or other text stays as it is.
  function sttIcon(s) {
    s = String(s || '').trim();
    if (!s) return '';
    const m = s.match(/^ic_([a-z0-9_]+?)(?:_\d+px)?$/);
    return m ? 'mi:' + m[1] : s;
  }
  // Ids are used as database document names and field names: letters, digits, - and _ only.
  const safeId = s => String(s).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 100) || 'x';
  const uid = prefix => (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ---------- time ---------- */
  // Sessions and finished tasks are stored in about-weekly groups, by UTC date so every device agrees.
  function bkey(ms) {
    const d = new Date(ms);
    const p = Math.min(4, Math.floor((d.getUTCDate() - 1) / 8) + 1);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + p;
  }
  function fmtDur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h) return h + 'h ' + pad(m) + 'm';
    if (m) return m + 'm ' + pad(sec) + 's';
    return sec + 's';
  }
  function fmtClock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  }
  const dayStart = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const addDays = (ms, n) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
  const weekStart = ms => { const d = new Date(dayStart(ms)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const monthStart = ms => { const d = new Date(dayStart(ms)); d.setDate(1); return d.getTime(); };
  const yearStart = ms => { const d = new Date(dayStart(ms)); d.setMonth(0, 1); return d.getTime(); };
  const dayKey = ms => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  function toLocalInput(ms) {
    const d = new Date(ms);
    return dayKey(ms) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function fromLocalInput(v) {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime() : NaN;
  }
  // A typed time of day: "8", "8:30", "830", "0830", "8h30", "8.30", "20:15:05", "8:30 pm". Returns {h, m, s} or null.
  function parseTime(v) {
    let t = String(v || '').trim().toLowerCase();
    if (!t) return null;
    let pm = null;
    const ap = t.match(/\s*([ap])\.?\s*m?\.?$/);
    if (ap && /\d/.test(t.slice(0, ap.index))) { pm = ap[1] === 'p'; t = t.slice(0, ap.index).trim(); }
    let h, m = 0, sec = 0, x;
    if ((x = t.match(/^(\d{1,2})(?:\s*[:h.,]\s*(\d{1,2})(?:\s*[:.,m]\s*(\d{1,2})\s*s?)?\s*(?:m|min)?)?\s*h?$/))) { h = +x[1]; m = x[2] != null ? +x[2] : 0; sec = x[3] != null ? +x[3] : 0; }
    else if ((x = t.match(/^(\d{1,2})\s+(\d{2})$/))) { h = +x[1]; m = +x[2]; }
    else if ((x = t.match(/^\d{3,4}$/))) { const d = x[0].padStart(4, '0'); h = +d.slice(0, 2); m = +d.slice(2); }
    else if ((x = t.match(/^\d{5,6}$/))) { const d = x[0].padStart(6, '0'); h = +d.slice(0, 2); m = +d.slice(2, 4); sec = +d.slice(4); }
    else return null;
    if (pm !== null) { if (h < 1 || h > 12) return null; h = h % 12 + (pm ? 12 : 0); }
    if (h > 23 || m > 59 || sec > 59) return null;
    return { h, m, s: sec };
  }
  // While you type a time: "235623" becomes "23:56:23", "9" becomes "09", "8h30" becomes "08:30". groups: 3 with seconds, 2 without (2.42)
  function maskTime(v, groups) {
    const n = groups || 3, bits = String(v || '').split(/\D+/), out = [];
    bits.forEach((d, k) => {
      while (d && out.length < n) {
        const cap = out.length ? 59 : 23; let g = d.slice(0, 2);
        if (g.length === 2 ? +g > cap : +g > Math.floor(cap / 10)) g = '0' + d[0]; // 7 can only be 07
        d = d.slice(g[0] === '0' && d[0] !== '0' ? 1 : g.length); out.push(g);
      }
      if (k < bits.length - 1 && out.length && out[out.length - 1].length === 1) out[out.length - 1] = '0' + out[out.length - 1];
    });
    return out.join(':') + (/\d\D+$/.test(String(v || '')) && out.length && out.length < n ? ':' : '');
  }
  // A pasted time, with its date if there is one: "22:05:33", "220533", "1 janv. 22:05:33", "Jan 1, 10:05 PM", "01/01/2027 22:05", "2027-01-01T22:05:33".
  // Gives { t: {h, m, s}, day: start of the day or null }, or null. Without a year it's the one closest to base.
  function parseWhen(v, base, monthFirst) {
    let t = String(v || '').normalize('NFD').replace(/[\u0300-\u036f\u200e\u200f]/g, '').replace(/\s+/g, ' ').toLowerCase().trim(), y = 0, mo = 0, d = 0, x;
    if (!t || t.length > 80) return null;
    const MON = [['juil', 7], ['jul', 7], ['juin', 6], ['jun', 6], ['jan', 1], ['fev', 2], ['feb', 2], ['mar', 3], ['avr', 4], ['apr', 4], ['mai', 5], ['may', 5], ['aou', 8], ['aug', 8], ['sep', 9], ['oct', 10], ['nov', 11], ['dec', 12]];
    const mon = s => (MON.find(([k]) => s.startsWith(k)) || [0, 0])[1], cut = () => { t = (t.slice(0, x.index) + ' ' + t.slice(x.index + x[0].length)).trim(); };
    if ((x = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})t?/))) { y = +x[1]; mo = +x[2]; d = +x[3]; cut(); }
    else if ((x = t.match(/(?:^|[^\d:.])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d:])/))) { y = +x[3]; if (y < 100) y += 2000; d = +x[1]; mo = +x[2]; if ((monthFirst && d <= 12) || mo > 12) { const k = d; d = mo; mo = k; } cut(); }
    else if ((x = t.match(/(\d{1,2})(?:er|st|nd|rd|th)? ([a-z]{3,9})\.?,?(?: ((?:19|20)\d{2})(?![\d:]))?/)) && mon(x[2])) { d = +x[1]; mo = mon(x[2]); y = +(x[3] || 0); cut(); }
    else if ((x = t.match(/([a-z]{3,9})\.? (\d{1,2})(?:er|st|nd|rd|th)?(?![\d:h])(?:,? ((?:19|20)\d{2})(?![\d:]))?/)) && mon(x[1])) { d = +x[2]; mo = mon(x[1]); y = +(x[3] || 0); cut(); }
    x = t.match(/\d{1,2} ?[:h] ?\d{1,2}(?: ?[:m] ?\d{1,2})?(?: ?[ap]\.? ?m\b\.?)?/) || t.match(/(?:^|[^\d:])(\d{3,6})(?![\d:])(?: ?[ap]\.? ?m\b\.?)?/);
    const time = x ? parseTime(x[0].replace(/^\D+/, '')) : parseTime(t); if (!time) return null;
    let day = null;
    if (mo) {
      const mk = yy => { const q = new Date(yy, mo - 1, d); return q.getMonth() === mo - 1 && q.getDate() === d ? q.getTime() : NaN; }, b = Number.isFinite(base) ? base : Date.now(), by = new Date(b).getFullYear();
      day = y ? mk(y) : [by, by - 1, by + 1].map(mk).filter(Number.isFinite).sort((p, q) => Math.abs(p - b) - Math.abs(q - b))[0];
      if (!Number.isFinite(day)) return null;
    }
    return { t: time, day };
  }
  // A typed length of time: "45" (minutes), "1h30", "1h 30m", "1.5h", "1:30", "45m", "30m 00s". Returns milliseconds, or NaN.
  function parseDur(v) {
    const t = String(v || '').trim().toLowerCase().replace(/,/g, '.');
    if (!t) return NaN;
    let x;
    if ((x = t.match(/^\d+(?:\.\d+)?$/))) return Math.round(+x[0] * 60000);
    if ((x = t.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/))) return ((+x[1] * 60 + +x[2]) * 60 + +(x[3] || 0)) * 1000;
    x = t.match(/^(?:(\d+(?:\.\d+)?)\s*h[a-z]*)?\s*(?:(\d+)\s*(?:m(?:in[a-z]*)?)?)?\s*(?:(\d+)\s*s[a-z]*)?$/);
    if (!x || (x[1] == null && x[2] == null && x[3] == null)) return NaN;
    return Math.round(((+(x[1] || 0) * 60 + +(x[2] || 0)) * 60 + +(x[3] || 0)) * 1000);
  }
  const fmtHM = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  // The same day as `ms`, at the time `t` ({h, m, s}).
  function atTime(ms, t) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.h, t.m, t.s || 0).getTime(); }

  // Dates without a time are kept as "YYYY-MM-DD" text, read as local days.
  const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const isHM = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '');
  // a planned date with an optional time ('HH:MM'); with no time: the start of the day (or its end, when end is set)
  const atHM = (d, hm, end) => { if (!isDate(d)) return NaN; const [y, m, dd] = d.split('-').map(Number); if (!isHM(hm)) return end ? new Date(y, m - 1, dd, 23, 59, 59).getTime() : new Date(y, m - 1, dd).getTime(); const [h, mi] = hm.split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
  const dateMs = v => { if (!isDate(v)) return NaN; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  function fmtDate(v, withYear) {
    const ms = dateMs(v);
    if (!Number.isFinite(ms)) return '';
    const o = { day: 'numeric', month: 'short' };
    if (withYear || new Date(ms).getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return new Date(ms).toLocaleDateString([], o);
  }

  /* ---------- tree ----------
     Groups, activities and tasks can each have several parents (a list), as long as nothing is inside itself. */
  const parentsOf = x => !x ? [] : Array.isArray(x.parents) ? x.parents : x.parent ? [x.parent] : [];
  function childrenMap(items) {
    const m = new Map();
    const ids = new Set(items.map(a => a.id));
    const add = (p, a) => { if (!m.has(p)) m.set(p, []); m.get(p).push(a); };
    for (const a of items) {
      const ps = parentsOf(a).filter(p => p !== a.id && ids.has(p));
      if (ps.length) for (const p of ps) add(p, a); else add('', a);
    }
    for (const [p, l] of m) l.sort((x, y) => orderKey(x, p) - orderKey(y, p) || String(x.name || x.title).localeCompare(String(y.name || y.title)));
    // A loop can only come from two devices each putting one thing inside the other at the same time. The link that
    // closes it is left out, and anything only reachable through a loop is shown at the top, so nothing disappears.
    const stack = new Set(), done = new Set();
    const dfs = p => {
      stack.add(p);
      const l = m.get(p) || [];
      for (let i = 0; i < l.length; i++) { const c = l[i]; if (stack.has(c.id)) { l.splice(i--, 1); continue; } if (!done.has(c.id)) dfs(c.id); }
      stack.delete(p); done.add(p);
    };
    dfs('');
    for (const a of items) if (!done.has(a.id)) { add('', a); dfs(a.id); }
    return m;
  }
  // Each list keeps its own order: ord[parent] is the item's place under that parent ('' = the top level,
  // '#proj' / '#cat' = the Projects and Categories lists of the Groups tab, '#act' = the Activities list). Items from before 2.4 use o.
  function orderKey(x, p) {
    const o = x && x.ord;
    if (o) { if (Number.isFinite(o[p])) return o[p]; if (p && (p[0] === '#' || p[0] === '@') && Number.isFinite(o[''])) return o['']; }
    return x && Number.isFinite(x.o) ? x.o : 0;
  }
  function ordMap(v) {
    const out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    let n = 0;
    for (const k of Object.keys(v)) {
      if (n >= 60) break;
      const ok = k === '' || k === '#proj' || k === '#cat' || k === '#act' || k === '#db' || (k !== '__proto__' && /^@?[A-Za-z0-9_-]{1,100}$/.test(k));
      if (ok && Number.isFinite(v[k])) { out[k] = v[k]; n++; }
    }
    return out;
  }
  function ancestors(id, byId) {
    const out = new Set();
    const walk = x => { for (const p of parentsOf(byId.get(x))) if (p !== id && !out.has(p) && byId.has(p)) { out.add(p); walk(p); } };
    walk(id);
    return out;
  }
  // Parents that can be chosen for an item: anything except itself and what is inside it.
  const canParent = (id, p, kids) => !!p && p !== id && !descendants(id, kids).has(p);
  function descendants(id, kids) {
    const out = new Set();
    const walk = p => { for (const c of kids.get(p) || []) if (!out.has(c.id)) { out.add(c.id); walk(c.id); } };
    walk(id);
    return out;
  }
  function pathNames(id, byId) {
    const out = [], seen = new Set();
    let a = byId.get(id);
    while (a && !seen.has(a.id)) { seen.add(a.id); out.unshift(a.name); const p = parentsOf(a).find(x => byId.has(x)); a = p ? byId.get(p) : null; }
    return out;
  }
  // Time directly on each activity inside [from, to), sessions clipped to the range. ids(r) says which activities
  // a session counts for (a task's session counts for each of the task's activities); '' = no activity.
  const clip = (r, from, to) => Math.max(0, Math.min(r.e, to) - Math.max(r.s, from));
  function ownTotals(sessions, from, to, ids) {
    const own = new Map();
    for (const r of sessions) {
      const v = clip(r, from, to); if (!v) continue;
      const l = ids ? ids(r) : [r.a || ''];
      for (const id of (l.length ? l : [''])) own.set(id, (own.get(id) || 0) + v);
    }
    return own;
  }
  // Finished tasks per activity inside [from, to).
  function doneCounts(done, from, to, ids) {
    const m = new Map();
    for (const t of done) if (t.done >= from && t.done < to) { const l = ids ? ids(t) : [t.a || '']; for (const id of (l.length ? l : [''])) m.set(id, (m.get(id) || 0) + 1); }
    return m;
  }
  // Totals per group and activity, counting each item once per group even when an activity sits in several
  // groups, or a task belongs to several activities. items: [{ ids: [activity ids], v: value }].
  function rollupOnce(byId, items) {
    const tot = new Map(), up = new Map();
    const lift = id => { let s = up.get(id); if (!s) { s = ancestors(id, byId); s.add(id); up.set(id, s); } return s; };
    for (const it of items) {
      if (!it.v) continue;
      const all = new Set();
      for (const id of it.ids) if (byId.has(id)) for (const x of lift(id)) all.add(x);
      for (const x of all) tot.set(x, (tot.get(x) || 0) + it.v);
    }
    return tot;
  }
  // A node's own value plus the values of everything inside it, each inside item counted once.
  function rollup(kids, own) {
    const tot = new Map();
    for (const list of kids.values()) for (const a of list) {
      if (tot.has(a.id)) continue;
      let t = own.get(a.id) || 0;
      for (const d of descendants(a.id, kids)) t += own.get(d) || 0;
      tot.set(a.id, t);
    }
    return tot;
  }
  // Where a task falls in the task list, from its due date (or planned start).
  // first: when it was really started (its first time tracked), if it was.
  function dueStatus(t, now, first) {
    const due = isDate(t.pe), d = due ? t.pe : isDate(t.ps) ? t.ps : '';
    if (!d) return 'none';
    const ms = dateMs(d), today = dayStart(now);
    if (ms < today) return !due && Number.isFinite(first) && !startedLate(t, first) ? 'doing' : 'overdue'; // no due date, and started in time: in progress
    if (ms < addDays(today, 1)) return due && isHM(t.pet) && atHM(d, t.pet) < now ? 'overdue' : 'today'; // its due time has passed
    return 'later';
  }
  // started after its planned start: after that day, or after that time when it has one
  const startedLate = (t, first) => isDate(t.ps) && Number.isFinite(first) && first >= (isHM(t.pst) ? atHM(t.ps, t.pst) + 60000 : addDays(dateMs(t.ps), 1));
  const fmtWhen = (d, hm) => fmtDate(d) + (isDate(d) && isHM(hm) ? ' ' + hm : '');

  /* ---------- Simple Time Tracker import ---------- */
  function parseSTT(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const types = new Map(), cats = new Map(), tags = new Map();
    const recs = [], tc = [], rt = [], unknown = {};
    for (const line of lines) {
      if (!line.trim()) continue;
      const f = line.split('\t');
      const k = f[0];
      if (!k) continue; // a broken or partial line
      if (k === 'recordType') { if (f[1]) types.set(f[1], { id: f[1], name: f[2] || '', icon: f[3] || '', pal: f[4], arch: f[5] === '1', color: f[7] }); }
      else if (k === 'category') { if (f[1]) cats.set(f[1], { id: f[1], name: f[2] || '', pal: f[3], color: f[4] }); }
      else if (k === 'recordTag') { if (f[1]) tags.set(f[1], { id: f[1], name: f[3] || '', pal: f[5], color: f[6] }); }
      else if (k === 'record') recs.push({ id: f[1], type: f[2], s: Number(f[3]), e: Number(f[4]), c: f[5] || '' });
      else if (k === 'typeCategory') tc.push([f[1], f[2]]);
      else if (k === 'recordToRecordTag') rt.push([f[1], f[2]]);
      else unknown[k] = (unknown[k] || 0) + 1;
    }
    // Link lines: accept either field order, whichever matches known ids.
    const typeCats = new Map();
    for (let [x, y] of tc) {
      if (!(types.has(x) && cats.has(y)) && types.has(y) && cats.has(x)) [x, y] = [y, x];
      if (types.has(x) && cats.has(y)) {
        if (!typeCats.has(x)) typeCats.set(x, []);
        if (!typeCats.get(x).includes(y)) typeCats.get(x).push(y);
      }
    }
    const recIds = new Set(recs.map(r => r.id));
    const recTags = new Map();
    for (let [x, y] of rt) {
      if (!(recIds.has(x) && tags.has(y)) && recIds.has(y) && tags.has(x)) [x, y] = [y, x];
      if (recIds.has(x) && tags.has(y)) {
        if (!recTags.has(x)) recTags.set(x, []);
        const tid = safeId('stt-t-' + y);
        if (!recTags.get(x).includes(tid)) recTags.get(x).push(tid);
      }
    }
    const now = Date.now();
    const nodes = [];
    let o = 0, multi = 0;
    for (const c of cats.values()) {
      nodes.push(node({ no: posInt(c.id), id: safeId('stt-c-' + c.id), kind: 'group', nature: 'category', name: c.name || 'Category ' + c.id, color: pickColor(c.pal, c.color), o: o++, created: now }));
    }
    for (const t of types.values()) {
      const cs = typeCats.get(t.id) || [];
      if (cs.length > 1) multi++;
      nodes.push(node({ no: posInt(t.id), id: safeId('stt-a-' + t.id), kind: 'activity', name: t.name || 'Activity ' + t.id, parents: cs.map(c => safeId('stt-c-' + c)),
        icon: sttIcon(t.icon), color: pickColor(t.pal, t.color), arch: t.arch, o: o++, created: now }));
    }
    const tagList = [...tags.values()].map(t => ({ no: posInt(t.id), id: safeId('stt-t-' + t.id), name: t.name || 'Tag ' + t.id, color: pickColor(t.pal, t.color) }));
    const missing = new Set();
    const sessions = [];
    let skipped = 0;
    for (const r of recs) {
      if (!r.id || !Number.isFinite(r.s) || !Number.isFinite(r.e) || r.e < r.s || r.s <= 0) { skipped++; continue; }
      if (!types.has(r.type)) missing.add(r.type);
      sessions.push(session({ no: posInt(r.id), id: safeId('stt-r-' + r.id), a: safeId('stt-a-' + r.type), s: r.s, e: r.e, c: r.c.replace(/\u2424/g, '\n'), t: recTags.get(r.id) || [] }));
    }
    for (const m of missing) nodes.push(node({ no: posInt(m), id: safeId('stt-a-' + m), kind: 'activity', name: 'Deleted activity ' + m, color: '#9e9e9e', o: o++, created: now }));
    return { nodes, tags: tagList, sessions,
      counts: { categories: cats.size, activities: types.size, tags: tags.size, sessions: sessions.length, skipped, missing: missing.size, multi, unknown } };
  }

  /* ---------- clean shapes (every field present, no undefined) ---------- */
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n || 500) : '';
  const optId = v => typeof v === 'string' && v ? safeId(v) : null;
  const dateOr = v => isDate(v) ? v : '';
  const num = v => Number.isFinite(v) ? v : null;
  // ID number shown to the person (#12), separate from the internal id. Each series counts on its own:
  // groups (categories and projects), activities, tasks, sessions and tags, like Simple Time Tracker.
  const posInt = v => { const x = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v; return Number.isInteger(x) && x > 0 && x < 1e9 ? x : null; };
  const series = (kind, v) => kind === 'nodes' ? (v && v.kind === 'group' ? 'group' : 'activity') : kind === 'tasks' || kind === 'done' ? 'task' : kind === 'sessions' ? 'session' : kind === 'tags' ? 'tag' : '';
  const sttNo = id => { const m = /^stt-[cart]-(\d+)$/.exec(id || ''); return m ? posInt(m[1]) : null; };
  // A list of ids (parents, a task's activities, a note's links). The first one is also kept in the old single field
  // (parent, a, link) so older copies of the app still see it. Setting only the single field replaces the list.
  function idList(list, one, self) {
    let out = [];
    if (Array.isArray(list)) for (const x of list) { const v = optId(x); if (v && v !== self && !out.includes(v) && out.length < 50) out.push(v); }
    if (one !== undefined && (optId(one) || null) !== (out[0] || null)) { const o = optId(one); out = o && o !== self ? [o] : []; }
    return out;
  }
  // How a page is laid out (2.13): the order of its parts, which parts and which properties sit in the side panel.
  // Kept on a database (shared by all its pages) or on one page (its own). Keys are short names: 'props', 'body',
  // a part ('tasks', 'notes'…), a built-in property ('b:due') or a property's id.
  function pageLayout(l) {
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null;
    const keys = (a, n) => Array.isArray(a) ? [...new Set(a.filter(k => typeof k === 'string' && /^[\w$:@.-]{1,80}$/.test(k)))].slice(0, n) : [];
    return { order: keys(l.order, 60), side: keys(l.side, 60), pside: keys(l.pside, 200) };
  }
  const withLayout = (o, l) => { const v = pageLayout(l); if (v) o.layout = v; return o; };
  function node(n) {
    const kind = n.kind === 'group' ? 'group' : 'activity';
    return withLayout(first({ no: posInt(n.no), id: safeId(n.id), kind, nature: kind === 'group' ? (n.nature === 'project' ? 'project' : 'category') : '',
      name: str(n.name, 200) || 'Untitled', parent: null, parents: idList(n.parents, n.parent, safeId(n.id)), icon: str(n.icon, 60), color: safeColor(n.color),
      arch: !!n.arch, o: Number.isFinite(n.o) ? n.o : 0, ord: ordMap(n.ord), ps: dateOr(n.ps), pe: dateOr(n.pe), started: dateOr(n.started),
      finished: num(n.finished), created: num(n.created) ?? 0, body: str(n.body, 100000), props: propsMap(n.props) }, 'parent', 'parents'), n.layout);
  }
  function first(o, k, l) { o[k] = o[l][0] || null; return o; }
  function task(t) {
    return withLayout(first(first({ no: posInt(t.no), id: safeId(t.id), title: str(t.title, 500) || 'Untitled task', a: null, acts: idList(t.acts, t.a), parent: null, parents: idList(t.parents, t.parent, safeId(t.id)), timed: !!t.timed,
      ps: dateOr(t.ps), pe: dateOr(t.pe), pst: isDate(t.ps) && isHM(t.pst) ? t.pst : '', pet: isDate(t.pe) && isHM(t.pet) ? t.pet : '', note: str(t.note, 100000), o: Number.isFinite(t.o) ? t.o : 0, ord: ordMap(t.ord), props: propsMap(t.props),
      created: num(t.created) ?? 0, done: num(t.done) }, 'a', 'acts'), 'parent', 'parents'), t.layout);
  }
  const strIds = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x).map(safeId))] : [];
  function session(r) {
    return { no: posInt(r.no), id: safeId(r.id), a: optId(r.a), k: optId(r.k), kt: str(r.kt, 500), s: r.s, e: r.e, c: str(r.c, 20000), t: strIds(r.t) };
  }
  function timer(t) {
    const o = { id: safeId(t.id), a: optId(t.a), k: optId(t.k), s: t.s, c: str(t.c, 20000), t: strIds(t.t) };
    // a continued record (2.27): what it was, so its number is kept and cancelling the timer brings it back
    const w = t.was; if (w && typeof w === 'object' && Number.isFinite(w.s) && Number.isFinite(w.e) && w.e >= w.s) o.was = session(w);
    return o;
  }
  const tag = t => ({ no: posInt(t.no), id: safeId(t.id), name: str(t.name, 80) || 'Tag', color: safeColor(t.color) });
  function note(n) {
    return first({ id: safeId(n.id), title: str(n.title, 300), body: str(n.body, 200000), link: null, links: idList(n.links, n.link),
      created: num(n.created) ?? 0, updated: num(n.updated) ?? 0, props: propsMap(n.props), ord: ordMap(n.ord) }, 'link', 'links');
  }

  /* ---------- your own properties and databases ---------- */
  // A property value: text, a number, true/false, or a list of ids (multi-select options, related entries, pictures).
  function propsMap(v) {
    const out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    let n = 0;
    for (const k of Object.keys(v)) {
      if (n >= 150) break;
      if (k === '__proto__' || !/^[A-Za-z0-9_-]{1,100}$/.test(k)) continue;
      const x = v[k];
      let y;
      if (typeof x === 'string') y = x.slice(0, 10000);
      else if (typeof x === 'number') { if (!Number.isFinite(x)) continue; y = x; }
      else if (typeof x === 'boolean') y = x;
      else if (Array.isArray(x)) y = x.filter(s => typeof s === 'string' && s.length <= 200).slice(0, 2000);
      else continue;
      out[k] = y; n++;
    }
    return out;
  }
  const PTYPES = ['text', 'number', 'select', 'multi', 'status', 'date', 'check', 'url', 'email', 'phone', 'files', 'relation', 'rollup', 'formula', 'created', 'edited', 'completed', 'uid', 'button'];
  const OPT_COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  const ROLL_FNS = ['list', 'ulist', 'count', 'values', 'unique', 'empty', 'notempty', 'pctempty', 'pctnotempty', 'sum', 'avg', 'median', 'min', 'max', 'range',
    'checked', 'unchecked', 'pct', 'pctun', 'earliest', 'latest', 'drange'];
  const CALC_FNS = ['count', 'values', 'unique', 'empty', 'notempty', 'pctempty', 'pctnotempty', 'sum', 'avg', 'median', 'min', 'max', 'range',
    'earliest', 'latest', 'drange', 'checked', 'unchecked', 'pct', 'pctun'];
  const NUM_FMTS = ['plain', 'int', '1', '2', 'pct', 'money'];
  const CURRENCIES = ['XOF', 'XAF', 'EUR', 'USD', 'GBP', 'CAD', 'CHF', 'JPY', 'CNY', 'KRW', 'INR', 'NGN', 'GHS', 'MAD', 'ZAR', 'BRL'];
  const DATE_FMTS = ['full', 'short', 'dmy', 'mdy', 'ymd', 'rel'];
  const STATUS_G = ['todo', 'doing', 'done'];
  const BTN_HOW = ['set', 'add', 'now', 'today', 'toggle', 'clear'];
  const pkey = v => typeof v === 'string' && /^\$?[A-Za-z0-9_-]{1,100}$/.test(v) ? v : '';
  const fval = x => typeof x === 'string' ? x.slice(0, 500) : typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'boolean' ? x
    : Array.isArray(x) ? x.filter(s => typeof s === 'string' && s.length <= 200).slice(0, 100) : '';
  const FILTER_OPS = ['has', 'nothas', 'is', 'isnot', 'empty', 'notempty', 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'before', 'after', 'onbefore', 'onafter',
    'checked', 'unchecked', 'starts', 'ends', 'within', 'between', 'all'];
  // Filters: rules joined by “and” or “or”, and groups of rules inside (two levels deep, like Notion).
  function filterTree(f, depth) {
    depth = depth || 0;
    if (Array.isArray(f)) f = { op: 'and', rules: f };
    if (!f || typeof f !== 'object') f = {};
    const rules = (Array.isArray(f.rules) ? f.rules : []).slice(0, 40).map(r => {
      if (r && typeof r === 'object' && Array.isArray(r.rules)) return depth < 2 ? filterTree(r, depth + 1) : null;
      return r && typeof r === 'object' && pkey(r.p) && FILTER_OPS.includes(r.op) ? { p: r.p, op: r.op, v: fval(r.v) } : null;
    }).filter(Boolean);
    return { op: f.op === 'or' ? 'or' : 'and', rules };
  }
  function propDef(p) {
    if (!p || typeof p !== 'object') return null;
    const id = pkey(p.id); if (!id || id[0] === '$') return null;
    const type = PTYPES.includes(p.type) ? p.type : 'text';
    const d = { id, name: str(p.name, 100).trim() || 'Property', type };
    if (type === 'select' || type === 'multi' || type === 'status') {
      const seen = new Set();
      d.options = (Array.isArray(p.options) ? p.options : []).slice(0, 300).filter(o => o && typeof o === 'object')
        .map(o => { const y = { id: pkey(o.id), name: str(o.name, 100).trim(), color: OPT_COLORS.includes(o.color) ? o.color : 'gray' }; if (type === 'status') y.g = STATUS_G.includes(o.g) ? o.g : 'todo'; return y; })
        .filter(o => o.id && o.name && !seen.has(o.id) && seen.add(o.id));
      if (type === 'status' && !Array.isArray(p.options)) d.options = [{ id: 'st-todo', name: 'Not started', color: 'gray', g: 'todo' }, { id: 'st-doing', name: 'In progress', color: 'blue', g: 'doing' }, { id: 'st-done', name: 'Done', color: 'green', g: 'done' }];
      if (p.abc) d.abc = true; // options listed from A to Z
    }
    if (type === 'number') {
      d.fmt = NUM_FMTS.includes(p.fmt) ? p.fmt : 'plain';
      if (d.fmt === 'money') d.cur = CURRENCIES.includes(p.cur) ? p.cur : 'XOF';
      if (p.show === 'bar' || p.show === 'ring') { d.show = p.show; d.div = Number.isFinite(p.div) && p.div > 0 && p.div < 1e15 ? p.div : 100; d.col = OPT_COLORS.includes(p.col) ? p.col : 'green'; }
    }
    if (type === 'date') { d.dfmt = DATE_FMTS.includes(p.dfmt) ? p.dfmt : 'full'; if (p.t12) d.t12 = true; }
    if (type === 'relation') {
      d.target = pkey(p.target); d.own = p.own !== false; if (pkey(p.pair)) d.pair = pkey(p.pair);
      if (p.lim === 1) d.lim = 1;
      if (p.ch && typeof p.ch === 'object') { const ch = { f: filterTree(p.ch.f), x: str(p.ch.x, 3000) }; if (ch.f.rules.length || ch.x.trim()) d.ch = ch; }
    }
    if (type === 'rollup') { d.rel = pkey(p.rel); d.of = pkey(p.of) || '$title'; d.fn = ROLL_FNS.includes(p.fn) ? p.fn : 'count'; }
    if (type === 'formula') d.expr = str(p.expr, 4000);
    if (type === 'completed') d.of = pkey(p.of); // the checkbox or status that means “complete” (2.22)
    if (type === 'uid') d.pre = str(p.pre, 12).replace(/[^A-Za-z0-9_-]/g, '');
    if (type === 'button') {
      d.label = str(p.label, 60).trim();
      d.acts = (Array.isArray(p.acts) ? p.acts : []).slice(0, 10).map(a => a && pkey(a.p) && BTN_HOW.includes(a.how) ? { p: a.p, how: a.how, v: fval(a.v) } : null).filter(Boolean);
      if (p.open) d.open = true;
    }
    const desc = str(p.desc, 300).trim(); if (desc) d.desc = desc;
    if (p.hide) d.hide = true; else if (p.auto) d.auto = true;
    return d;
  }
  const VIEW_TYPES = ['table', 'gallery', 'list', 'chart'];
  const vkey = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : '';
  function viewDef(v, i) {
    v = v && typeof v === 'object' ? v : {};
    const pmap = (o, fn) => { const out = {}; if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o).slice(0, 200)) { if (!pkey(k)) continue; const y = fn(o[k]); if (y != null) out[k] = y; } return out; };
    const g = v.group && typeof v.group === 'object' && pkey(v.group.p) ? v.group : null;
    const ch = v.chart && typeof v.chart === 'object' ? v.chart : {}, BYS = ['day', 'week', 'month', 'year', 'rel'];
    return {
      id: vkey(v.id) || 'v' + (i || 0), name: str(v.name, 80).trim() || 'Table', type: VIEW_TYPES.includes(v.type) ? v.type : 'table',
      sort: (Array.isArray(v.sort) ? v.sort : []).slice(0, 10).map(s => s && pkey(s.p) ? { p: s.p, dir: s.dir === 'desc' ? 'desc' : 'asc' } : null).filter(Boolean),
      filter: filterTree(v.filter),
      hidden: (Array.isArray(v.hidden) ? v.hidden : []).filter(pkey).slice(0, 200),
      order: (Array.isArray(v.order) ? v.order : []).filter(pkey).slice(0, 200),
      widths: pmap(v.widths, w => Number.isFinite(w) ? Math.max(60, Math.min(1200, Math.round(w))) : null),
      wrap: pmap(v.wrap, w => w === true ? true : null),
      wrapAll: !!v.wrapAll,
      freeze: v.freeze === 'none' ? 'none' : pkey(v.freeze) || '$title',
      calc: pmap(v.calc, f => CALC_FNS.includes(f) ? f : null),
      group: g ? { p: g.p, by: ['day', 'week', 'month', 'year', 'rel'].includes(g.by) ? g.by : '', size: Number.isFinite(g.size) && g.size > 0 && g.size < 1e12 ? g.size : 10,
        hideEmpty: !!g.hideEmpty, dir: g.dir === 'desc' || g.dir === 'asc' ? g.dir : '',
        closed: (Array.isArray(g.closed) ? g.closed : []).filter(s => typeof s === 'string' && s.length <= 200).slice(0, 300) } : null,
      limit: [0, 25, 50, 100].includes(v.limit) ? v.limit : 50,
      colors: (Array.isArray(v.colors) ? v.colors : []).slice(0, 20).map(c => c && typeof c === 'object' && OPT_COLORS.includes(c.color) ? { f: filterTree(c.f), color: c.color, p: pkey(c.p) } : null).filter(Boolean),
      icons: v.icons !== false, lines: v.lines !== false,
      open: v.open === 'side' ? 'side' : 'page',
      subs: v.subs === 'flat' ? 'flat' : 'nested',
      card: ['s', 'm', 'l'].includes(v.card) ? v.card : 'm', cover: v.cover === 'none' || pkey(v.cover) ? v.cover : '', fit: !!v.fit,
      show: (Array.isArray(v.show) ? v.show : []).filter(pkey).slice(0, 200),
      // the chart view (2.20): what goes along X, what the bars measure, and how it looks
      chart: { kind: ['bar', 'hbar', 'line', 'donut'].includes(ch.kind) ? ch.kind : 'bar',
        x: pkey(ch.x), xBy: BYS.includes(ch.xBy) ? ch.xBy : 'month', xSize: Number.isFinite(ch.xSize) && ch.xSize > 0 && ch.xSize < 1e12 ? ch.xSize : 10,
        y: ch.y === 'count' || !pkey(ch.y) ? 'count' : ch.y, fn: ['sum', 'avg', 'median', 'min', 'max'].includes(ch.fn) ? ch.fn : 'sum',
        ps: (() => { const seen = new Set(); return (Array.isArray(ch.ps) ? ch.ps : []).map(q => q && pkey(q.p) && !seen.has(q.p) && seen.add(q.p) ? { p: q.p, on: (Array.isArray(q.on) ? q.on : []).filter(pkey).slice(0, 80) } : null).filter(Boolean).slice(0, 12); })(), // its parameters (2.34)
        s: pkey(ch.s), sBy: BYS.includes(ch.sBy) ? ch.sBy : 'month', stack: ch.stack !== false,
        sort: ['x', 'x-desc', 'y', 'y-desc'].includes(ch.sort) ? ch.sort : 'x',
        zero: !!ch.zero, noNone: !!ch.noNone, labels: !!ch.labels, grid: ch.grid !== false, axes: !!ch.axes, legend: ch.legend !== false, cum: !!ch.cum, smooth: !!ch.smooth,
        height: ['s', 'm', 'l', 'xl'].includes(ch.height) ? ch.height : 'm', color: ch.color === 'one' ? 'one' : 'auto' }
    };
  }
  function dbdef(d) {
    const seen = new Set(), vs = new Set();
    const src = Array.isArray(d.views) && d.views.length ? d.views : [{ ...(d.view && typeof d.view === 'object' ? d.view : {}), id: 'v0', name: 'Table' }];
    return { id: safeId(d.id), name: str(d.name, 200).trim() || 'Untitled database', icon: str(d.icon, 60), color: safeColor(d.color),
      props: (Array.isArray(d.props) ? d.props : []).slice(0, 150).map(propDef).filter(p => p && !seen.has(p.id) && seen.add(p.id)),
      views: src.slice(0, 30).map((v, i) => viewDef(v, i)).filter(v => !vs.has(v.id) && vs.add(v.id)),
      desc: str(d.desc, 2000), titleName: str(d.titleName, 100).trim(), lock: !!d.lock, sub: pkey(d.sub), defTpl: vkey(d.defTpl) ? d.defTpl : '',
      created: num(d.created) ?? 0, o: Number.isFinite(d.o) ? d.o : 0, ...(pageLayout(d.layout) ? { layout: pageLayout(d.layout) } : {}) };
  }
  function entry(e) {
    const x = { id: safeId(e.id), db: e.db ? safeId(e.db) : '', title: str(e.title, 500), icon: str(e.icon, 60), body: str(e.body, 100000),
      props: propsMap(e.props), created: num(e.created) ?? 0, updated: num(e.updated) ?? 0, ord: ordMap(e.ord) };
    if (e.tpl) x.tpl = true; // a template: new entries can start from it
    return withLayout(x, e.layout);
  }

  // a scene behind the app (2.18): its colours from the top of the screen to the bottom, and extras drawn on top
  const SCENE_FX = ['sun', 'moon', 'stars', 'glow', 'clouds', 'flash', 'aurora', 'sea', 'sand', 'hills', 'ripples', 'ring', 'dome'];
  function scene(x) {
    const hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
    const o = { id: safeId(x.id), name: str(x.name, 60).trim() || 'Scene', order: num(x.order) ?? 0 };
    if (x.hidden) return { ...o, hidden: true };
    o.mode = x.mode === 'dark' ? 'dark' : 'light';
    o.accent = hex(x.accent) || '#2383e2';
    o.theme = typeof x.theme === 'string' && /^[A-Za-z0-9_-]{2,60}$/.test(x.theme) ? x.theme : 'default';
    o.dir = ['down', 'diag', 'radial'].includes(x.dir) ? x.dir : 'down';
    o.stops = (Array.isArray(x.stops) ? x.stops : []).map(hex).filter(Boolean).slice(0, 6);
    while (o.stops.length < 2) o.stops.push(o.stops[0] || '#a8c8ec');
    const seen = new Set();
    o.fx = (Array.isArray(x.fx) ? x.fx : []).filter(f => f && SCENE_FX.includes(f.t) && !seen.has(f.t) && seen.add(f.t)).map(f => ({ t: f.t, c: hex(f.c) || '#ffffff' }));
    // your own picture (2.19): kept with your other pictures, so it syncs; how blurred it is, how much of the colours lie on top, and which part shows
    const pct = (v, d, mx) => Number.isFinite(+v) ? Math.min(mx || 100, Math.max(0, Math.round(+v))) : d;
    o.pic = typeof x.pic === 'string' && /^img[a-z0-9]{6,40}$/.test(x.pic) ? x.pic : '';
    o.blur = pct(x.blur, 0, 30); o.tint = pct(x.tint, 0); o.px = pct(x.px, 50); o.py = pct(x.py, 50);
    o.picSw = (Array.isArray(x.picSw) ? x.picSw : []).map(hex).filter(Boolean).slice(0, 6);
    return o;
  }

  // the settings: one timer at a time, and the groups of the Tasks tab (2.33)
  function settings(x) {
    x = x && typeof x === 'object' ? x : {}; const o = { stop: x.stop !== false }, src = x.tg && typeof x.tg === 'object' && x.tg.sets && typeof x.tg.sets === 'object' ? x.tg.sets : null;
    if (src) {
      const key = k => typeof k === 'string' && k.length <= 220, sets = {};
      for (const [by, l] of Object.entries(src).slice(0, 80)) if (/^[\w$~.:-]{1,220}$/.test(by) && by !== '__proto__' && Array.isArray(l))
        sets[by] = l.slice(0, 400).filter(g => g && typeof g === 'object' && key(g.id) && Array.isArray(g.keys)).map(g => ({ id: g.id, name: str(g.name, 80).trim(), keys: g.keys.filter(key).slice(0, 600), ...(g.hide ? { hide: true } : {}) })).filter(g => g.keys.length);
      if (Object.keys(sets).length) o.tg = { sets };
    }
    const nt = x.notes && typeof x.notes === 'object' ? x.notes : null, id = k => typeof k === 'string' && /^[\w$-]{1,100}$/.test(k); // the Notes tab (2.35)
    if (nt) {
      const seen = new Set(), ps = (Array.isArray(nt.ps) ? nt.ps : []).map(q => q && id(q.p) && !seen.has(q.p) && seen.add(q.p) ? { p: q.p, on: (Array.isArray(q.on) ? q.on : []).filter(id).slice(0, 80) } : null).filter(Boolean).slice(0, 12);
      const show = Array.isArray(nt.show) ? [...new Set(nt.show.filter(id))].slice(0, 80) : null;
      if (ps.length || show) o.notes = { ps, ...(show ? { show } : {}) };
    }
    return o;
  }

  // your own panel colours (2.32): a colour for each part, for the light and the dark mode; '' = worked out from the others
  function theme(x) {
    const hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : '';
    const o = { id: safeId(x.id), name: str(x.name, 60).trim() || 'Colours', order: num(x.order) ?? 0 };
    if (x.hidden) return { ...o, hidden: true };
    const base = { light: ['#ffffff', '#f7f7f5', '#37352f'], dark: ['#191919', '#202020', '#e6e5e3'] };
    for (const m of ['light', 'dark']) {
      const c = x[m] && typeof x[m] === 'object' ? x[m] : {};
      o[m] = { bg: hex(c.bg) || base[m][0], side: hex(c.side) || base[m][1], ink: hex(c.ink) || base[m][2] };
      for (const k of ['mut', 'sink', 'soft', 'field', 'line']) o[m][k] = hex(c[k]);
    }
    return o;
  }

  // a sprint (2.38): the plan (its length and slots in minutes, and what goes in them), or how one of them went (type "run")
  function sprint(x) {
    const whole = (v, lo, hi, d) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d, ms = v => Number.isFinite(v) && v > 0 ? Math.round(v) : 0, l = (Array.isArray(x.blocks) ? x.blocks : []).filter(b => b && typeof b === 'object').slice(0, 200);
    const o = { id: safeId(x.id), type: x.type === 'run' ? 'run' : 'plan', name: str(x.name, 120).trim() || 'My sprint' };
    if (o.type === 'run') return { ...o, plan: typeof x.plan === 'string' ? safeId(x.plan) : '', at: ms(x.at), end: ms(x.end), early: !!x.early,
      blocks: l.map(b => ({ name: str(b.name, 300) || 'Nothing', fun: !!b.fun, plan: ms(b.plan), spent: ms(b.spent), ticked: whole(b.ticked, 0, 999, 0) })) };
    return { ...o, len: whole(x.len, 1, 600, 60), slot: whole(x.slot, 1, 120, 4), fix: !!x.fix, created: ms(x.created),
      blocks: l.map(b => ({ id: safeId(b.id), n: whole(b.n, 1, 600, 1), items: strIds(b.items).slice(0, 50), fun: !!b.fun, step: str(b.step, 300) })) };
  }

  // the sprint that is running (2.40): where it is, and the device where you last did something with it
  function live(x) {
    const n = v => Number.isFinite(v) && v > 0 ? Math.round(v) : 0, id = v => typeof v === 'string' && v ? safeId(v) : null, whole = (v, lo, hi, d) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
    const blocks = (Array.isArray(x.blocks) ? x.blocks : []).filter(b => b && typeof b === 'object').slice(0, 200).map(b => ({ n: whole(b.n, 1, 600, 1), items: strIds(b.items).slice(0, 50), fun: !!b.fun, step: str(b.step, 300), spent: n(b.spent), ...(b.skip ? { skip: true } : {}) }));
    return { id: safeId(x.id), name: str(x.name, 120).trim() || 'My sprint', plan: id(x.plan) || '', slot: whole(x.slot, 1, 120, 4), at: n(x.at), stop: n(x.stop), i: whole(x.i, 0, Math.max(0, blocks.length - 1), 0),
      ph: x.ph === 'pause' ? 'pause' : 'run', end: n(x.end), left: n(x.left), all: n(x.all), cur: id(x.cur), tid: id(x.tid), ts: n(x.ts), by: id(x.by) || '', on: x.on === 'phone' ? 'phone' : 'computer', rev: n(x.rev), blocks };
  }

  // something you deleted, kept in the Trash until you restore it or delete it forever (2.17)
  const TRASH_KINDS = ['nodes', 'tasks', 'done', 'notes', 'sessions', 'tags', 'dbs', 'entries'];
  function trash(x) {
    const items = (Array.isArray(x.items) ? x.items : []).slice(0, 20000)
      .filter(i => i && TRASH_KINDS.includes(i.k) && i.v && typeof i.v === 'object' && typeof i.v.id === 'string')
      .map(i => ({ k: i.k, v: i.v }));
    const ids = l => (Array.isArray(l) ? l : []).filter(a => typeof a === 'string').slice(0, 200).map(safeId);
    const refs = (Array.isArray(x.refs) ? x.refs : []).slice(0, 5000)
      .filter(r => r && TRASH_KINDS.includes(r.k) && typeof r.id === 'string' && ['parents', 'links', 'acts', 'tags', 'props'].includes(r.f))
      .map(r => {
        const o = { k: r.k, id: safeId(r.id), f: r.f, add: ids(r.add) };
        if (Array.isArray(r.drop) && r.drop.length) o.drop = ids(r.drop);
        if (r.f === 'props') o.props = (Array.isArray(r.props) ? r.props : []).slice(0, 150).map(propDef).filter(Boolean);
        return o;
      });
    return { id: safeId(x.id), at: num(x.at) ?? 0, what: str(x.what, 40), label: str(x.label, 300), items, refs };
  }

  /* ---------- formulas ---------- */
  // A safe formula language, like Notion's (formulas 2.0): prop("Name"), numbers, "text", true/false, [lists],
  // + - * / % ^, == != < > <= >=, and/or/not, functions such as if(), round(), dateBetween(), concat(),
  // and the dot form: prop("Genre").map(current.prop("Kind")).join(", ").
  function FPage(id, name) { this.id = id; this.name = name; }
  FPage.prototype.toString = function () { return this.name; };
  function FRange(s, e) { this.s = s; this.e = e; }
  const isPg = v => v instanceof FPage, isRg = v => v instanceof FRange;
  function parseFormula(src) {
    const s = String(src || ''), toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && s[i + 1] === '*') { const j = s.indexOf('*/', i + 2); i = j < 0 ? s.length : j + 2; continue; } // a comment
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (c === '"' || c === '\'' || c === '“' || c === '”') {
        const close = c === '“' ? '”' : c; let j = i + 1, out = '';
        while (j < s.length && s[j] !== close && !(close === '"' && s[j] === '”')) { if (s[j] === '\\' && j + 1 < s.length) { const n = s[j + 1]; out += n === 'n' ? '\n' : n; j += 2; } else out += s[j++]; }
        if (j >= s.length) throw new Error('A text in quotes is not closed.');
        toks.push({ t: 'str', v: out }); i = j + 1; continue;
      }
      if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
      const two = s.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/%^<>!(),=[].?:'.includes(c)) { toks.push({ t: 'op', v: c === '=' ? '==' : c }); i++; continue; }
      throw new Error('Unexpected “' + c + '”.');
    }
    let k = 0;
    const peek = () => toks[k], next = () => toks[k++];
    const isOp = v => peek() && peek().t === 'op' && peek().v === v;
    const isWord = v => peek() && peek().t === 'id' && peek().v.toLowerCase() === v;
    const BIN = [[['or', '||'], 1], [['and', '&&'], 2], [['==', '!='], 3], [['<', '>', '<=', '>='], 4], [['+', '-'], 5], [['*', '/', '%'], 6], [['^'], 7]];
    const prec = () => { const t = peek(); if (!t) return 0; const v = t.t === 'op' ? t.v : t.t === 'id' ? t.v.toLowerCase() : null; for (const [ops, p] of BIN) if (ops.includes(v)) return p; return 0; };
    function full() { // a ? b : c
      const a = expr(1);
      if (isOp('?')) { next(); const b = full(); if (!isOp(':')) throw new Error('A “:” is missing after “?”.'); next(); const c = full(); return { t: 'call', f: 'if', args: [a, b, c] }; }
      return a;
    }
    function expr(min) {
      let a = unary();
      for (;;) {
        const p = prec(); if (!p || p < min) return a;
        let op = next().v; op = op.toLowerCase ? op.toLowerCase() : op;
        if (op === '||') op = 'or'; if (op === '&&') op = 'and';
        const b = expr(op === '^' ? p : p + 1);
        a = { t: 'bin', op, a, b };
      }
    }
    function unary() {
      if (isOp('-')) { next(); return { t: 'un', op: '-', a: unary() }; }
      if (isOp('+')) { next(); return unary(); }
      if (isOp('!') || isWord('not')) { next(); return { t: 'un', op: 'not', a: unary() }; }
      return postfix();
    }
    const args = (name) => {
      const out = [];
      if (!isOp(')')) for (;;) { out.push(full()); if (isOp(',')) { next(); continue; } break; }
      if (!isOp(')')) throw new Error('A “)” is missing after ' + name + '(…');
      next(); return out;
    };
    function postfix() {
      let a = primary();
      while (isOp('.')) {
        next(); const t = next();
        if (!t || t.t !== 'id') throw new Error('A function name is missing after “.”.');
        let A = [];
        if (isOp('(')) { next(); A = args(t.v); }
        a = { t: 'call', f: t.v.toLowerCase(), args: [a, ...A] };
      }
      return a;
    }
    function primary() {
      const t = next();
      if (!t) throw new Error('The formula ends too early.');
      if (t.t === 'num' || t.t === 'str') return { t: t.t, v: t.v };
      if (t.t === 'op' && t.v === '(') { const e = full(); if (!isOp(')')) throw new Error('A “)” is missing.'); next(); return e; }
      if (t.t === 'op' && t.v === '[') {
        const items = [];
        if (!isOp(']')) for (;;) { items.push(full()); if (isOp(',')) { next(); continue; } break; }
        if (!isOp(']')) throw new Error('A “]” is missing.'); next();
        return { t: 'list', items };
      }
      if (t.t === 'id') {
        const w = t.v.toLowerCase();
        if (w === 'true' || w === 'false') return { t: 'bool', v: w === 'true' };
        if (isOp('(')) { next(); return { t: 'call', f: w, args: args(t.v) }; }
        return { t: 'var', v: t.v };
      }
      throw new Error('Unexpected “' + t.v + '”.');
    }
    if (!toks.length) return { t: 'str', v: '' };
    const ast = full();
    if (k < toks.length) throw new Error('Unexpected “' + toks[k].v + '”.');
    return ast;
  }
  const UNIT_MS = { minute: 60000, hour: 3600000, day: 86400000, week: 604800000 };
  const unitOf = u => { u = String(u || 'days').toLowerCase().replace(/s$/, ''); return ['year', 'quarter', 'month', 'week', 'day', 'hour', 'minute'].includes(u) ? u : null; };
  function addUnits(d, n, u) {
    const x = new Date(d.getTime());
    if (u === 'year') x.setFullYear(x.getFullYear() + n); else if (u === 'month') x.setMonth(x.getMonth() + n); else if (u === 'quarter') x.setMonth(x.getMonth() + 3 * n);
    else if (u === 'day') x.setDate(x.getDate() + n); else if (u === 'week') x.setDate(x.getDate() + 7 * n);
    else x.setTime(x.getTime() + n * UNIT_MS[u]);
    return x;
  }
  const isD = v => v instanceof Date;
  function fText(v) {
    if (v == null) return '';
    if (isD(v)) return fmtDate(dayKey(v.getTime())) + (v.getHours() || v.getMinutes() ? ' ' + String(v.getHours()).padStart(2, '0') + ':' + String(v.getMinutes()).padStart(2, '0') : '');
    if (isRg(v)) return fText(v.s) + ' → ' + fText(v.e);
    if (isPg(v)) return v.name;
    if (Array.isArray(v)) return v.map(fText).join(', ');
    if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    return String(v);
  }
  function fNum(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (isD(v)) return v.getTime();
    if (Array.isArray(v)) return v.length;
    const n = parseFloat(String(v).replace(',', '.'));
    if (Number.isFinite(n)) return n;
    throw new Error('“' + fText(v) + '” is not a number.');
  }
  const fEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));
  const fTrue = v => !fEmpty(v) && v !== false && v !== 0;
  const fDate = v => {
    if (isD(v)) return v; if (isRg(v)) return v.s; if (typeof v === 'number') return new Date(v);
    if (typeof v === 'string') { const t = /^\d{4}-\d{2}-\d{2}/.test(v) ? (v.length > 10 ? atHM(v.slice(0, 10), v.slice(11, 16)) : dateMs(v)) : Date.parse(v); if (Number.isFinite(t)) return new Date(t); }
    throw new Error('A date is needed.');
  };
  function fEq(a, b) {
    if (isPg(a) || isPg(b)) return isPg(a) && isPg(b) ? a.id === b.id : fText(a) === fText(b);
    if (isD(a) || isD(b)) { try { return fDate(a).getTime() === fDate(b).getTime(); } catch (e) { return false; } }
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => fEq(x, b[i]));
    if (typeof a === 'number' || typeof b === 'number') { try { return fNum(a) === fNum(b); } catch (e) { return false; } }
    return fText(a) === fText(b);
  }
  function fCmp(a, b) { if (isD(a) || isD(b)) return fDate(a) - fDate(b); if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, undefined, { numeric: true }); if (isPg(a) || isPg(b)) return fText(a).localeCompare(fText(b)); return fNum(a) - fNum(b); }
  const flat = args => args.flatMap(x => Array.isArray(x) ? x : [x]);
  const asList = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const median = l => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const reOf = (p, flags) => { p = fText(p); if (p.length > 300) throw new Error('This pattern is too long.'); try { return new RegExp(p, flags); } catch (e) { return new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags); } };
  const isoWeek = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7)); const w1 = new Date(x.getFullYear(), 0, 4); return 1 + Math.round(((x - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7); };
  function evalFormula(ast, env) {
    let steps = 0;
    const ev = (n, sc) => {
      if (++steps > 300000) throw new Error('The formula is too long to work out.');
      switch (n.t) {
        case 'num': case 'str': case 'bool': return n.v;
        case 'list': return n.items.map(x => ev(x, sc));
        case 'var': {
          if (sc && n.v in sc) return sc[n.v];
          const w = n.v.toLowerCase();
          if (w === 'current' || w === 'index') throw new Error('“' + n.v + '” only works inside map(), filter(), find(), some() or every().');
          throw new Error('“' + n.v + '” is unknown. Write prop("' + n.v + '") to use a property.');
        }
        case 'un': { const a = ev(n.a, sc); return n.op === '-' ? -fNum(a) : !fTrue(a); }
        case 'bin': {
          if (n.op === 'and') return fTrue(ev(n.a, sc)) && fTrue(ev(n.b, sc));
          if (n.op === 'or') return fTrue(ev(n.a, sc)) || fTrue(ev(n.b, sc));
          const a = ev(n.a, sc), b = ev(n.b, sc);
          switch (n.op) {
            case '+': if (typeof a === 'string' || typeof b === 'string' || Array.isArray(a) || Array.isArray(b) || isPg(a) || isPg(b)) return fText(a) + fText(b); if (isD(a) || isD(b)) throw new Error('Use dateAdd() to change a date.'); return fNum(a) + fNum(b);
            case '-': return fNum(a) - fNum(b);
            case '*': return fNum(a) * fNum(b);
            case '/': { const d = fNum(b); if (d === 0) throw new Error('Division by zero.'); return fNum(a) / d; }
            case '%': { const d = fNum(b); if (d === 0) throw new Error('Division by zero.'); return fNum(a) % d; }
            case '^': return Math.pow(fNum(a), fNum(b));
            case '==': return fEq(a, b);
            case '!=': return !fEq(a, b);
            case '<': return fCmp(a, b) < 0; case '>': return fCmp(a, b) > 0;
            case '<=': return fCmp(a, b) <= 0; case '>=': return fCmp(a, b) >= 0;
          }
          throw new Error('Unknown sign ' + n.op);
        }
        case 'call': {
          const f = n.f, A = n.args, arg = i => (i < A.length ? ev(A[i], sc) : undefined);
          const need = (m, x) => { if (A.length < m || (x != null && A.length > x)) throw new Error(f + '() needs ' + m + (x != null && x !== m ? ' to ' + x : '') + ' value' + (m === 1 && x === 1 ? '' : 's') + '.'); };
          const each = (fn) => { need(2, 2); const l = asList(arg(0)); return fn(l, (c, i) => { const s2 = Object.create(sc || null); s2.current = c; s2.index = i; return ev(A[1], s2); }); };
          switch (f) {
            case 'prop': {
              need(1, 2);
              if (A.length === 2) { const pgv = arg(0); if (!isPg(pgv)) throw new Error('prop("…") after a dot needs a page, e.g. current.prop("Name").'); return env.pageProp(pgv, fText(arg(1))); }
              return env.prop(fText(arg(0)));
            }
            case 'page': need(1, 1); if (!env.here) throw new Error('page("…") only works in the filter of a relation.'); return env.here(fText(arg(0)));
            case 'id': { if (!A.length) return env.id ? env.id() : ''; const v = arg(0); return isPg(v) ? v.id : ''; }
            // where the row is in the table: 1 for the first row (after filters, sorts and your own order)
            case 'row': case 'grouprow': case 'rows': need(0, 0); if (!env.row) throw new Error(f + '() only works in a database.'); return env.row(f);
            // rank(value): 1 for the largest value of the table (rank(value, "asc"): 1 for the smallest); equal values share their rank
            case 'rank': {
              need(1, 2); if (!env.rank) throw new Error('rank() only works in a database.');
              const dir = A.length > 1 ? fText(arg(1)).toLowerCase() : 'desc';
              if (dir !== 'asc' && dir !== 'desc') throw new Error('rank(value, "desc") gives 1 to the largest, rank(value, "asc") to the smallest.');
              return env.rank(A[0], dir, sc);
            }
            case 'let': { need(3, 3); if (A[0].t !== 'var') throw new Error('let() needs a name first, e.g. let(x, 2, x * 3).'); const s2 = Object.create(sc || null); s2[A[0].v] = ev(A[1], sc); return ev(A[2], s2); }
            case 'lets': {
              if (A.length < 3 || A.length % 2 === 0) throw new Error('lets() needs names and values, then the result: lets(a, 1, b, 2, a + b).');
              let s2 = sc;
              for (let i = 0; i + 1 < A.length; i += 2) { if (A[i].t !== 'var') throw new Error('lets() needs a name before each value.'); const s3 = Object.create(s2 || null); s3[A[i].v] = ev(A[i + 1], s2); s2 = s3; }
              return ev(A[A.length - 1], s2);
            }
            case 'if': need(3, 3); return fTrue(arg(0)) ? arg(1) : arg(2);
            case 'ifs': { for (let i = 0; i + 1 < A.length; i += 2) if (fTrue(ev(A[i], sc))) return ev(A[i + 1], sc); return A.length % 2 ? ev(A[A.length - 1], sc) : null; }
            case 'and': return A.every(x => fTrue(ev(x, sc)));
            case 'or': return A.some(x => fTrue(ev(x, sc)));
            case 'not': need(1, 1); return !fTrue(arg(0));
            case 'empty': need(1, 1); return fEmpty(arg(0));
            // lists
            case 'map': return each((l, g) => l.map(g));
            case 'filter': return each((l, g) => l.filter((c, i) => fTrue(g(c, i))));
            case 'find': return each((l, g) => { const i = l.findIndex((c, j) => fTrue(g(c, j))); return i < 0 ? null : l[i]; });
            case 'findindex': return each((l, g) => l.findIndex((c, j) => fTrue(g(c, j))));
            case 'some': return each((l, g) => l.some((c, i) => fTrue(g(c, i))));
            case 'every': return each((l, g) => l.every((c, i) => fTrue(g(c, i))));
            case 'count': { need(1, 2); if (A.length === 1) return asList(arg(0)).length; return each((l, g) => l.filter((c, i) => fTrue(g(c, i))).length); }
            case 'at': { need(2, 2); const l = arg(0), i = Math.trunc(fNum(arg(1))); if (Array.isArray(l)) return l[i < 0 ? l.length + i : i] ?? null; const t = fText(l); return t[i < 0 ? t.length + i : i] ?? ''; }
            case 'first': { need(1, 1); const l = arg(0); return Array.isArray(l) ? l[0] ?? null : fText(l)[0] ?? ''; }
            case 'last': { need(1, 1); const l = arg(0); return Array.isArray(l) ? l[l.length - 1] ?? null : fText(l).slice(-1); }
            case 'sort': {
              need(1, 2); const l = [...asList(arg(0))];
              if (A.length === 1) return l.sort(fCmp);
              const keys = l.map((c, i) => { const s2 = Object.create(sc || null); s2.current = c; s2.index = i; return ev(A[1], s2); });
              return l.map((c, i) => [c, keys[i]]).sort((a, b) => fCmp(a[1], b[1])).map(x => x[0]);
            }
            case 'reverse': { need(1, 1); const v = arg(0); return Array.isArray(v) ? [...v].reverse() : [...fText(v)].reverse().join(''); }
            case 'unique': { need(1, 1); const out = []; for (const x of asList(arg(0))) if (!out.some(y => fEq(x, y))) out.push(x); return out; }
            case 'flat': need(1, 1); return asList(arg(0)).flat(3);
            case 'includes': case 'contains': { need(2, 2); const v = arg(0), x = arg(1); return Array.isArray(v) ? v.some(y => fEq(y, x)) : fText(v).toLowerCase().includes(fText(x).toLowerCase()); }
            case 'concat': { const vs = A.map(x => ev(x, sc)); if (vs.length && vs.every(Array.isArray)) return vs.flat(); return vs.map(fText).join(''); }
            case 'join': { need(1, 2); const l = arg(0); return asList(l).map(fText).join(A.length > 1 ? fText(arg(1)) : ', '); }
            case 'split': { need(1, 2); const t = fText(arg(0)); return A.length > 1 ? t.split(fText(arg(1))) : t.split(''); }
            case 'length': { need(1, 1); const v = arg(0); return Array.isArray(v) ? v.length : fText(v).length; }
            // text
            case 'lower': need(1, 1); return fText(arg(0)).toLowerCase();
            case 'upper': need(1, 1); return fText(arg(0)).toUpperCase();
            case 'trim': need(1, 1); return fText(arg(0)).trim();
            case 'replace': case 'replaceall': { need(3, 3); const t = fText(arg(0)).slice(0, 20000); return t.replace(reOf(arg(1), f === 'replaceall' ? 'g' : ''), fText(arg(2))); }
            case 'test': { need(2, 2); return reOf(arg(1), 'i').test(fText(arg(0)).slice(0, 20000)); }
            case 'match': { need(2, 2); return fText(arg(0)).slice(0, 20000).match(reOf(arg(1), 'g')) || []; }
            case 'startswith': need(2, 2); return fText(arg(0)).toLowerCase().startsWith(fText(arg(1)).toLowerCase());
            case 'endswith': need(2, 2); return fText(arg(0)).toLowerCase().endsWith(fText(arg(1)).toLowerCase());
            case 'repeat': { need(2, 2); const t = fText(arg(0)), n = Math.max(0, Math.min(1000, Math.trunc(fNum(arg(1))))); return t.repeat(n).slice(0, 10000); }
            case 'padstart': case 'padend': { need(2, 3); const t = fText(arg(0)), w = Math.min(1000, Math.trunc(fNum(arg(1)))), p = A.length > 2 ? fText(arg(2)) : ' '; return f === 'padstart' ? t.padStart(w, p) : t.padEnd(w, p); }
            case 'slice': case 'substring': { need(2, 3); const v = arg(0); if (Array.isArray(v)) return A.length > 2 ? v.slice(fNum(arg(1)), fNum(arg(2))) : v.slice(fNum(arg(1))); const t = fText(v); return A.length > 2 ? t.slice(fNum(arg(1)), fNum(arg(2))) : t.slice(fNum(arg(1))); }
            case 'format': case 'text': need(1, 1); return fText(arg(0));
            case 'style': case 'unstyle': case 'link': need(1); return fText(arg(0));
            case 'tonumber': case 'number': { need(1, 1); const v = arg(0); if (isD(v)) return v.getTime(); try { return fNum(v); } catch (e) { return NaN; } }
            // numbers
            case 'round': { need(1, 2); const p = Math.pow(10, A.length > 1 ? fNum(arg(1)) : 0); return Math.round(fNum(arg(0)) * p) / p; }
            case 'floor': need(1, 1); return Math.floor(fNum(arg(0)));
            case 'ceil': need(1, 1); return Math.ceil(fNum(arg(0)));
            case 'abs': need(1, 1); return Math.abs(fNum(arg(0)));
            case 'sign': need(1, 1); return Math.sign(fNum(arg(0)));
            case 'sqrt': need(1, 1); return Math.sqrt(fNum(arg(0)));
            case 'cbrt': need(1, 1); return Math.cbrt(fNum(arg(0)));
            case 'exp': need(1, 1); return Math.exp(fNum(arg(0)));
            case 'ln': need(1, 1); return Math.log(fNum(arg(0)));
            case 'log10': need(1, 1); return Math.log10(fNum(arg(0)));
            case 'log2': need(1, 1); return Math.log2(fNum(arg(0)));
            case 'pow': need(2, 2); return Math.pow(fNum(arg(0)), fNum(arg(1)));
            case 'mod': { need(2, 2); const d = fNum(arg(1)); if (d === 0) throw new Error('Division by zero.'); return fNum(arg(0)) % d; }
            case 'pi': return Math.PI;
            case 'e': return Math.E;
            case 'sum': return flat(A.map(x => ev(x, sc))).reduce((s, x) => s + fNum(x), 0);
            case 'mean': case 'avg': case 'average': { const l = flat(A.map(x => ev(x, sc))); return l.length ? l.reduce((s, x) => s + fNum(x), 0) / l.length : 0; }
            case 'median': return median(flat(A.map(x => ev(x, sc))).map(fNum));
            case 'min': case 'max': { const l = flat(A.map(x => ev(x, sc))); if (!l.length) return null; if (l.some(isD)) { const ms = l.map(x => fDate(x).getTime()); return new Date(f === 'min' ? Math.min(...ms) : Math.max(...ms)); } const ns = l.map(fNum); return f === 'min' ? Math.min(...ns) : Math.max(...ns); }
            // dates
            case 'now': return new Date(env.now());
            case 'today': { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; }
            case 'date': if (!A.length) { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; } need(1, 1); return fDate(arg(0)).getDate();
            case 'todate': case 'parsedate': need(1, 1); return fDate(arg(0));
            case 'fromtimestamp': need(1, 1); return new Date(fNum(arg(0)));
            case 'timestamp': need(1, 1); return fDate(arg(0)).getTime();
            case 'year': need(1, 1); return fDate(arg(0)).getFullYear();
            case 'month': need(1, 1); return fDate(arg(0)).getMonth() + 1;
            case 'week': need(1, 1); return isoWeek(fDate(arg(0)));
            case 'day': need(1, 1); return ((fDate(arg(0)).getDay() + 6) % 7) + 1; // 1 = Monday … 7 = Sunday
            case 'hour': need(1, 1); return fDate(arg(0)).getHours();
            case 'minute': need(1, 1); return fDate(arg(0)).getMinutes();
            case 'datestart': { need(1, 1); const v = arg(0); return isRg(v) ? v.s : fDate(v); }
            case 'dateend': { need(1, 1); const v = arg(0); return isRg(v) ? v.e : fDate(v); }
            case 'daterange': need(2, 2); return new FRange(fDate(arg(0)), fDate(arg(1)));
            case 'dateadd': case 'datesubtract': { need(3, 3); const u = unitOf(arg(2)); if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).'); return addUnits(fDate(arg(0)), (f === 'dateadd' ? 1 : -1) * fNum(arg(1)), u); }
            case 'datebetween': {
              need(3, 3); const a = fDate(arg(0)), b = fDate(arg(1)), u = unitOf(arg(2));
              if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).');
              if (u === 'year' || u === 'month' || u === 'quarter') { let m = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth(); if (m > 0 && a.getDate() < b.getDate()) m--; else if (m < 0 && a.getDate() > b.getDate()) m++; return u === 'year' ? Math.trunc(m / 12) : u === 'quarter' ? Math.trunc(m / 3) : m; }
              return Math.trunc((a - b) / UNIT_MS[u]);
            }
            case 'formatdate': {
              need(1, 2); const d = fDate(arg(0)); const p = A.length > 1 ? fText(arg(1)) : 'YYYY-MM-DD';
              const z = (v, n) => String(v).padStart(n, '0');
              const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
              return p.replace(/YYYY|MMMM|MMM|MM|DD|D|dddd|ddd|HH|mm/g, t => t === 'YYYY' ? d.getFullYear() : t === 'D' ? d.getDate() : t === 'MMMM' ? MON[d.getMonth()] : t === 'MMM' ? MON[d.getMonth()].slice(0, 3) : t === 'MM' ? z(d.getMonth() + 1, 2)
                : t === 'DD' ? z(d.getDate(), 2) : t === 'dddd' ? DAY[d.getDay()] : t === 'ddd' ? DAY[d.getDay()].slice(0, 3) : t === 'HH' ? z(d.getHours(), 2) : z(d.getMinutes(), 2));
            }
          }
          throw new Error(n.f + '() is not a known function.');
        }
      }
      throw new Error('Something in the formula is not understood.');
    };
    return ev(ast, null);
  }

  /* ---------- reading a CSV file (for importing a database, e.g. from Notion) ---------- */
  function parseCSV(text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    const sep = (() => { const line = text.split(/\r?\n/)[0] || ''; const c = { ',': 0, ';': 0, '\t': 0 }; let q = false; for (const ch of line) { if (ch === '"') q = !q; else if (!q && ch in c) c[ch]++; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(c).sort((a, b) => b[1] - a[1])[0][0] : ','; })();
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
      if (ch === '"' && cell === '') { q = true; continue; }
      if (ch === sep) { row.push(cell); cell = ''; continue; }
      if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x !== '')) rows.push(row); row = []; continue; }
      cell += ch;
    }
    row.push(cell); if (row.some(x => x !== '')) rows.push(row);
    return rows;
  }

  /* ---------- export ---------- */
  const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function sessionsCSV(sessions, nodesById, tagsById) {
    const head = ['ID', 'Activity ID', 'Activity', 'Path', 'Top level', 'Task', 'Date', 'Start', 'End', 'Duration (min)', 'Duration', 'Comment', 'Tags'];
    const rows = [head.join(',')];
    const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    for (const r of [...sessions].sort((a, b) => a.s - b.s)) {
      const p = r.a ? pathNames(r.a, nodesById) : [];
      const name = p.length ? p[p.length - 1] : r.a ? 'Unknown activity' : 'No activity';
      rows.push([r.no || '', (nodesById.get(r.a) || {}).no || '', name, p.join(' / ') || name, p[0] || name, r.kt || '', dayKey(r.s), dayKey(r.s) + ' ' + hm(r.s), dayKey(r.e) + ' ' + hm(r.e),
        ((r.e - r.s) / 60000).toFixed(2), fmtClock(r.e - r.s), r.c || '', (r.t || []).map(id => (tagsById.get(id) || {}).name || '').filter(Boolean).join(', ')]
        .map(csvCell).join(','));
    }
    return '\ufeff' + rows.join('\n') + '\n';
  }

  // Records for Notion, one row each: sessions (Type "Activity", "Project" or "Category", or "Task" for a task's timer), tasks ticked off without
  // a timer, and (o.open) tasks with no time yet. Status says where a task is: "Not started", "In Progress" (time has
  // been measured) or "Done". Parent and Child: the direct parents and children of the row's activity or task, with
  // their ID numbers, in numbered columns (Parent 1, Parent ID 1, Parent 2…) or, with o.joined, one column each with
  // the values separated by commas. o.family(kind, id) → { parents: [[name, no]], children: [[name, no]] }.
  function recordsCSV(sessions, done, nodesById, tagsById, taskNoOf, o) {
    o = o || {};
    const taskNo = id => taskNoOf ? taskNoOf(id) : null;
    const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const aNo = a => (nodesById.get(a) || {}).no || '';
    const kindName = a => { const n = nodesById.get(a); return n && n.kind === 'group' ? (n.nature === 'project' ? 'Project' : 'Category') : 'Activity'; }; // a record can belong to a project itself (2.35)
    const names = a => { const p = a ? pathNames(a, nodesById) : []; const name = p.length ? p[p.length - 1] : a ? 'Unknown activity' : 'No activity'; return [name, p.join(' / ') || name]; };
    const tagNames = l => (l || []).map(id => (tagsById.get(id) || {}).name || '').filter(Boolean).join(', ');
    const status = id => (id && o.statusOf ? o.statusOf(id) : '') || '';
    const fam = (kind, id) => (id && o.family ? o.family(kind, id) : null) || { parents: [], children: [] };
    const items = [...sessions.map(r => ({ at: r.s, r })), ...done.map(t => ({ at: t.done, t }))].sort((x, y) => x.at - y.at);
    const open = [...(o.open || [])].sort((x, y) => (x.created || 0) - (y.created || 0));
    const rows = [];
    for (const { r, t } of items) {
      if (r) rows.push({ f: r.k ? fam('task', r.k) : fam('node', r.a), c: [r.k ? 'Task' : kindName(r.a), r.no || '', r.k ? (taskNo(r.k) || '') : '', r.k ? status(r.k) : '', aNo(r.a), ...names(r.a), r.kt || '',
        dayKey(r.s), dayKey(r.s) + ' ' + hm(r.s), dayKey(r.e) + ' ' + hm(r.e), ((r.e - r.s) / 60000).toFixed(2), fmtClock(r.e - r.s), r.c || '', tagNames(r.t)] });
      else rows.push({ f: fam('task', t.id), c: ['Task', '', t.no || '', status(t.id) || 'Done', aNo(t.a), ...names(t.a), t.title || '', dayKey(t.done), '', dayKey(t.done) + ' ' + hm(t.done), '', '', t.note || '', ''] });
    }
    for (const t of open) rows.push({ f: fam('task', t.id), c: ['Task', '', t.no || '', status(t.id) || 'Not started', aNo(t.a), ...names(t.a), t.title || '', '', '', '', '', '', t.note || '', ''] });
    const head = ['Type', 'ID', 'Task ID', 'Status', 'Activity ID', 'Activity', 'Path', 'Task', 'Date', 'Start', 'End', 'Duration (min)', 'Duration', 'Comment', 'Tags'];
    let extra;
    if (o.joined) {
      head.push('Parent', 'Parent ID', 'Child', 'Child ID');
      const j = (l, i) => l.map(x => x[i] ?? '').join(', ');
      extra = f => [j(f.parents, 0), j(f.parents, 1), j(f.children, 0), j(f.children, 1)];
    } else {
      // as many numbered columns as the row with the most parents (or children) needs; just “Parent” when one is enough
      const most = k => rows.reduce((m, x) => Math.max(m, x.f[k].length), 0);
      const cols = (n, name) => { const h = []; for (let i = 1; i <= Math.max(1, n); i++) h.push(n > 1 ? name + ' ' + i : name, n > 1 ? name + ' ID ' + i : name + ' ID'); return h; };
      const np = Math.max(1, most('parents')), nc = Math.max(1, most('children'));
      head.push(...cols(np, 'Parent'), ...cols(nc, 'Child'));
      const fill = (l, n) => { const out = []; for (let i = 0; i < n; i++) out.push(l[i] ? l[i][0] ?? '' : '', l[i] ? l[i][1] ?? '' : ''); return out; };
      extra = f => [...fill(f.parents, np), ...fill(f.children, nc)];
    }
    return '\ufeff' + [head.join(','), ...rows.map(x => [...x.c, ...extra(x.f)].map(csvCell).join(','))].join('\n') + '\n';
  }

  // Read a backup from this app (version 2) or from the earlier Time tree page (version 1).
  function readBackup(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { return { error: 'This file is not a Time tree backup (it is not valid JSON).' }; }
    if (!d || typeof d !== 'object') return { error: 'This file is not a Time tree backup.' };
    const arr = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && typeof x.id === 'string') : [];
    const okSpan = r => Number.isFinite(r.s) && Number.isFinite(r.e) && r.e >= r.s;
    if (Array.isArray(d.nodes)) {
      return {
        nodes: arr(d.nodes).map(node), tasks: arr(d.tasks).filter(t => !t.done).map(task), tags: arr(d.tags).map(tag),
        notes: arr(d.notes).map(note), sessions: arr(d.sessions).filter(okSpan).map(session),
        done: arr(d.done).filter(t => Number.isFinite(t.done)).map(task),
        running: arr(d.running).filter(t => Number.isFinite(t.s)).map(timer),
        dbs: arr(d.dbs).map(dbdef), entries: arr(d.entries).filter(e => typeof e.db === 'string' && e.db).map(entry),
        scenes: arr(d.scenes).filter(s => typeof s.name === 'string').map(scene), themes: arr(d.themes).filter(t => typeof t.name === 'string').map(theme), sprints: arr(d.sprints).map(sprint),
        settings: d.settings && typeof d.settings === 'object' ? settings(d.settings) : null,
        images: d.images && typeof d.images === 'object' ? Object.fromEntries(Object.entries(d.images).filter(([k, v]) => k === safeId(k) && typeof v === 'string' && /^data:image\/(webp|jpeg|png|gif);base64,[A-Za-z0-9+/=]+$/.test(v))) : {}
      };
    }
    if (Array.isArray(d.activities) && Array.isArray(d.sessions)) {
      // Version 1: activities only, tags stored as names.
      const tagIds = new Map();
      const tagFor = name => { if (!tagIds.has(name)) tagIds.set(name, 'tag-' + safeId(name.toLowerCase()).slice(0, 40) + '-' + tagIds.size); return tagIds.get(name); };
      const sessions = arr(d.sessions).filter(okSpan).map(r => session({ ...r, t: (Array.isArray(r.t) ? r.t : []).filter(x => typeof x === 'string').map(tagFor) }));
      const running = arr(d.running).filter(t => Number.isFinite(t.s)).map(t => timer({ ...t, t: (Array.isArray(t.t) ? t.t : []).filter(x => typeof x === 'string').map(tagFor) }));
      return {
        nodes: arr(d.activities).map(a => node({ ...a, kind: 'activity' })), tasks: [], notes: [], done: [],
        tags: [...tagIds].map(([name, id], i) => tag({ id, name, color: PALETTE[(i * 5) % PALETTE.length] })),
        sessions, running, settings: d.settings && typeof d.settings === 'object' ? settings(d.settings) : null
      };
    }
    return { error: 'This file is not a Time tree backup.' };
  }

  /* ---------- notes: text with headings, lists and checkboxes ---------- */
  const escHTML = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CHECK = /^(\s*)(?:[-*]\s+)?\[( |x|X)\]\s?(.*)$/;
  // Web addresses become links: "https://…", "www.…" and [label](https://…). Only http and https.
  const URLRE = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)|\b((?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}])/gi;
  function inline(t) {
    t = String(t); let out = '', last = 0;
    t.replace(URLRE, (m, label, href, bare, off) => {
      if (off < last) return m;
      if (bare) { // keep a closing bracket that belongs to the address, as in …/wiki/Time_(unit)
        let k = off + m.length;
        while (t[k] === ')' && (bare.split('(').length > bare.split(')').length)) { bare += ')'; m += ')'; k++; }
      }
      out += escHTML(t.slice(last, off));
      const url = href || (/^www\./i.test(bare) ? 'https://' + bare : bare);
      out += '<a href="' + escHTML(url) + '" target="_blank" rel="noopener noreferrer">' + escHTML(label || bare) + '</a>';
      last = off + m.length; return m;
    });
    return out + escHTML(t.slice(last));
  }
  // A picture is a line of its own: ![caption](img:ID) for a picture stored by Time tree, or ![caption](https://…).
  const IMGLINE = /^\s*!\[([^\]\n]{0,300})\]\((img:[A-Za-z0-9_-]{1,64}|https:\/\/[^\s)]+)\)\s*$/;
  const IMGREF = /!\[[^\]\n]{0,300}\]\(img:([A-Za-z0-9_-]{1,64})\)/g;
  const noteImages = body => [...new Set([...String(body || '').matchAll(IMGREF)].map(m => m[1]))];
  function renderNote(body) {
    const lines = String(body || '').replace(/\r/g, '').split('\n');
    const out = [];
    let list = null; // 'ul' | 'ol'
    const close = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    lines.forEach((line, i) => {
      let m;
      if ((m = line.match(IMGLINE))) {
        close();
        const src = m[2], cap = m[1].trim();
        out.push('<figure class="nimg">' + (src.startsWith('img:') ? '<img data-img="' + escHTML(src.slice(4)) + '" alt="' + escHTML(cap || 'Picture') + '">'
          : '<img src="' + escHTML(src) + '" alt="' + escHTML(cap || 'Picture') + '" loading="lazy" referrerpolicy="no-referrer">') + (cap ? '<figcaption>' + inline(cap) + '</figcaption>' : '') + '</figure>');
      } else if ((m = line.match(CHECK))) {
        close();
        const on = m[2].toLowerCase() === 'x';
        out.push('<label class="nchk' + (on ? ' on' : '') + '" style="margin-left:' + Math.min(6, Math.floor(m[1].length / 2)) * 18 + 'px"><input type="checkbox" data-line="' + i + '"' + (on ? ' checked' : '') + '> <span>' + inline(m[3]) + '</span></label>');
      } else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) {
        if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(m[1]) + '</li>');
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; }
        out.push('<li>' + inline(m[1]) + '</li>');
      } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
        close();
        const h = m[1].length + 2;
        out.push('<h' + h + '>' + inline(m[2]) + '</h' + h + '>');
      } else if (!line.trim()) {
        close(); out.push('<div class="nsp"></div>');
      } else {
        close(); out.push('<p>' + inline(line) + '</p>');
      }
    });
    close();
    return out.join('');
  }
  // The note as editable blocks for the editor (one block per line). The editor turns them back into the same text,
  // so sync, search and previews keep working: "- " list, "1. " numbered, "- [ ] " checkbox, "# " heading, ![](img:ID).
  function editorHTML(body) {
    const lines = String(body || '').replace(/\r/g, '').split('\n');
    while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
    const ind = sp => Math.min(6, Math.floor(sp.replace(/\t/g, '  ').length / 2));
    const txt = t => inline(t) || '<br>';
    return lines.map(line => {
      let m;
      if ((m = line.match(IMGLINE))) {
        const src = m[2], cap = m[1].trim(), w = /^(\d{2,3})%$/.exec(cap);
        return '<figure class="nimg" contenteditable="false" data-k="img" data-src="' + escHTML(src) + '"' + (w ? ' data-w="' + w[1] + '"' : cap ? ' data-cap="' + escHTML(cap) + '"' : '') + '>' +
          (src.startsWith('img:') ? '<img data-img="' + escHTML(src.slice(4)) + '" alt="' + escHTML(w ? 'Picture' : cap || 'Picture') + '">' : '<img src="' + escHTML(src) + '" alt="' + escHTML(cap || 'Picture') + '" referrerpolicy="no-referrer">') + '</figure>';
      }
      if ((m = line.match(CHECK))) return '<div data-k="chk" data-on="' + (m[2].toLowerCase() === 'x' ? 1 : 0) + '" data-ind="' + ind(m[1]) + '"><span class="cb" contenteditable="false"></span>' + txt(m[3]) + '</div>';
      if ((m = line.match(/^(\s*)[-*]\s+(.*)$/))) return '<div data-k="li" data-ind="' + ind(m[1]) + '">' + txt(m[2]) + '</div>';
      if ((m = line.match(/^(\s*)\d+[.)]\s+(.*)$/))) return '<div data-k="ol" data-ind="' + ind(m[1]) + '">' + txt(m[2]) + '</div>';
      if ((m = line.match(/^(#{1,3})\s+(.*)$/))) return '<div data-k="h' + m[1].length + '">' + txt(m[2]) + '</div>';
      return '<div data-k="p">' + txt(line) + '</div>';
    }).join('');
  }
  function toggleCheck(body, i) {
    const lines = String(body || '').replace(/\r/g, '').split('\n');
    const m = (lines[i] || '').match(/^(\s*(?:[-*]\s+)?\[)( |x|X)(\].*)$/);
    if (!m) return body;
    lines[i] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3];
    return lines.join('\n');
  }
  // First non-empty text of a note, without list markers.
  function notePreview(body, n) {
    return String(body || '').split('\n').map(l => l.replace(IMGLINE, '').replace(/\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/g, '$1').replace(CHECK, '$3').replace(/^\s*([-*]|\d+[.)]|#{1,3})\s+/, '').trim()).filter(Boolean).join(' · ').slice(0, n || 140);
  }

  const TT = { posInt, series, sttNo, PALETTE, DAY, intToHex, pickColor, safeColor, sttIcon, safeId, uid, bkey, fmtDur, fmtClock, dayStart, addDays, weekStart,
    monthStart, yearStart, dayKey, toLocalInput, fromLocalInput, isDate, dateMs, fmtDate, childrenMap, descendants, pathNames, parentsOf, ancestors, canParent, rollupOnce, idList, orderKey,
    ownTotals, doneCounts, rollup, dueStatus, startedLate, parseSTT, node, task, session, timer, tag, note, csvCell, sessionsCSV, readBackup,
    escHTML, renderNote, editorHTML, toggleCheck, notePreview, noteImages, inline, parseTime, maskTime, parseWhen, parseDur, fmtHM, atTime, recordsCSV, isHM, atHM, fmtWhen,
    propsMap, propDef, dbdef, entry, trash, TRASH_KINDS, scene, SCENE_FX, theme, sprint, live, settings, pageLayout, viewDef, filterTree, parseFormula, evalFormula, fText, fTrue, fEmpty, FPage, FRange, parseCSV, OPT_COLORS, PTYPES, ROLL_FNS, CALC_FNS, CURRENCIES, DATE_FMTS, STATUS_G, BTN_HOW, FILTER_OPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = TT; else root.TT = TT;
})(typeof window !== 'undefined' ? window : globalThis);
