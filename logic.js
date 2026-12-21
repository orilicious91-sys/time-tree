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
  function dueStatus(t, now) {
    const due = isDate(t.pe), d = due ? t.pe : isDate(t.ps) ? t.ps : '';
    if (!d) return 'none';
    const ms = dateMs(d), today = dayStart(now);
    if (ms < today) return 'overdue';
    if (ms < addDays(today, 1)) return due && isHM(t.pet) && atHM(d, t.pet) < now ? 'overdue' : 'today'; // its due time has passed
    return 'later';
  }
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
  function node(n) {
    const kind = n.kind === 'group' ? 'group' : 'activity';
    return first({ no: posInt(n.no), id: safeId(n.id), kind, nature: kind === 'group' ? (n.nature === 'project' ? 'project' : 'category') : '',
      name: str(n.name, 200) || 'Untitled', parent: null, parents: idList(n.parents, n.parent, safeId(n.id)), icon: str(n.icon, 60), color: safeColor(n.color),
      arch: !!n.arch, o: Number.isFinite(n.o) ? n.o : 0, ord: ordMap(n.ord), ps: dateOr(n.ps), pe: dateOr(n.pe), started: dateOr(n.started),
      finished: num(n.finished), created: num(n.created) ?? 0, body: str(n.body, 100000), props: propsMap(n.props) }, 'parent', 'parents');
  }
  function first(o, k, l) { o[k] = o[l][0] || null; return o; }
  function task(t) {
    return first(first({ no: posInt(t.no), id: safeId(t.id), title: str(t.title, 500) || 'Untitled task', a: null, acts: idList(t.acts, t.a), parent: null, parents: idList(t.parents, t.parent, safeId(t.id)), timed: !!t.timed,
      ps: dateOr(t.ps), pe: dateOr(t.pe), pst: isDate(t.ps) && isHM(t.pst) ? t.pst : '', pet: isDate(t.pe) && isHM(t.pet) ? t.pet : '', note: str(t.note, 100000), o: Number.isFinite(t.o) ? t.o : 0, ord: ordMap(t.ord), props: propsMap(t.props),
      created: num(t.created) ?? 0, done: num(t.done) }, 'a', 'acts'), 'parent', 'parents');
  }
  const strIds = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && x).map(safeId))] : [];
  function session(r) {
    return { no: posInt(r.no), id: safeId(r.id), a: optId(r.a), k: optId(r.k), kt: str(r.kt, 500), s: r.s, e: r.e, c: str(r.c, 20000), t: strIds(r.t) };
  }
  function timer(t) {
    return { id: safeId(t.id), a: optId(t.a), k: optId(t.k), s: t.s, c: str(t.c, 20000), t: strIds(t.t) };
  }
  const tag = t => ({ no: posInt(t.no), id: safeId(t.id), name: str(t.name, 80) || 'Tag', color: safeColor(t.color) });
  function note(n) {
    return first({ id: safeId(n.id), title: str(n.title, 300), body: str(n.body, 200000), link: null, links: idList(n.links, n.link),
      created: num(n.created) ?? 0, updated: num(n.updated) ?? 0, props: propsMap(n.props), ord: ordMap(n.ord) }, 'link', 'links');
  }

  /* ---------- your own properties and databases ---------- */
  // A property value: text, a number, true/false, or a list of ids (multi-select options, related entries).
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
  const PTYPES = ['text', 'number', 'select', 'multi', 'date', 'check', 'url', 'relation', 'rollup', 'formula'];
  const OPT_COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
  const ROLL_FNS = ['count', 'values', 'unique', 'sum', 'avg', 'min', 'max', 'list', 'checked', 'pct', 'earliest', 'latest'];
  const NUM_FMTS = ['plain', 'int', '1', '2', 'pct', 'money'];
  const pkey = v => typeof v === 'string' && /^\$?[A-Za-z0-9_-]{1,100}$/.test(v) ? v : '';
  function propDef(p) {
    if (!p || typeof p !== 'object') return null;
    const id = pkey(p.id); if (!id || id[0] === '$') return null;
    const type = PTYPES.includes(p.type) ? p.type : 'text';
    const d = { id, name: str(p.name, 100).trim() || 'Property', type };
    if (type === 'select' || type === 'multi') {
      const seen = new Set();
      d.options = (Array.isArray(p.options) ? p.options : []).slice(0, 300).filter(o => o && typeof o === 'object')
        .map(o => ({ id: pkey(o.id), name: str(o.name, 100).trim(), color: OPT_COLORS.includes(o.color) ? o.color : 'gray' }))
        .filter(o => o.id && o.name && !seen.has(o.id) && seen.add(o.id));
    }
    if (type === 'number') d.fmt = NUM_FMTS.includes(p.fmt) ? p.fmt : 'plain';
    if (type === 'relation') { d.target = pkey(p.target); d.own = p.own !== false; if (pkey(p.pair)) d.pair = pkey(p.pair); }
    if (type === 'rollup') { d.rel = pkey(p.rel); d.of = pkey(p.of) || '$title'; d.fn = ROLL_FNS.includes(p.fn) ? p.fn : 'count'; }
    if (type === 'formula') d.expr = str(p.expr, 4000);
    if (p.hide) d.hide = true;
    return d;
  }
  const FILTER_OPS = ['has', 'nothas', 'is', 'isnot', 'empty', 'notempty', 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'before', 'after', 'onbefore', 'onafter', 'checked', 'unchecked'];
  function viewDef(v) {
    v = v && typeof v === 'object' ? v : {};
    const val = x => typeof x === 'string' ? x.slice(0, 500) : typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'boolean' ? x : Array.isArray(x) ? x.filter(s => typeof s === 'string').slice(0, 50) : '';
    return {
      sort: (Array.isArray(v.sort) ? v.sort : []).slice(0, 5).map(s => s && pkey(s.p) ? { p: s.p, dir: s.dir === 'desc' ? 'desc' : 'asc' } : null).filter(Boolean),
      filter: (Array.isArray(v.filter) ? v.filter : []).slice(0, 20).map(f => f && pkey(f.p) && FILTER_OPS.includes(f.op) ? { p: f.p, op: f.op, v: val(f.v) } : null).filter(Boolean),
      hidden: (Array.isArray(v.hidden) ? v.hidden : []).filter(pkey).slice(0, 200),
      order: (Array.isArray(v.order) ? v.order : []).filter(pkey).slice(0, 200)
    };
  }
  function dbdef(d) {
    const seen = new Set();
    return { id: safeId(d.id), name: str(d.name, 200).trim() || 'Untitled database', icon: str(d.icon, 60), color: safeColor(d.color),
      props: (Array.isArray(d.props) ? d.props : []).slice(0, 150).map(propDef).filter(p => p && !seen.has(p.id) && seen.add(p.id)),
      view: viewDef(d.view), created: num(d.created) ?? 0, o: Number.isFinite(d.o) ? d.o : 0 };
  }
  function entry(e) {
    return { id: safeId(e.id), db: e.db ? safeId(e.db) : '', title: str(e.title, 500), icon: str(e.icon, 60), body: str(e.body, 100000),
      props: propsMap(e.props), created: num(e.created) ?? 0, updated: num(e.updated) ?? 0, ord: ordMap(e.ord) };
  }

  /* ---------- formulas ---------- */
  // A small, safe formula language, close to Notion's: prop("Name"), numbers, "text", true/false,
  // + - * / % ^, == != < > <= >=, and/or/not, and functions such as if(), round(), dateBetween(), concat().
  function parseFormula(src) {
    const s = String(src || ''), toks = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] || ''))) { const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if (c === '"' || c === '\'' || c === '“' || c === '”') {
        const close = c === '“' ? '”' : c; let j = i + 1, out = '';
        while (j < s.length && s[j] !== close && !(close === '"' && s[j] === '”')) { if (s[j] === '\\' && j + 1 < s.length) { out += s[j + 1]; j += 2; } else out += s[j++]; }
        if (j >= s.length) throw new Error('A text in quotes is not closed.');
        toks.push({ t: 'str', v: out }); i = j + 1; continue;
      }
      if (/[A-Za-z_]/.test(c)) { const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)); toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
      const two = s.slice(i, i + 2);
      if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/%^<>!(),='.includes(c)) { toks.push({ t: 'op', v: c === '=' ? '==' : c }); i++; continue; }
      throw new Error('Unexpected “' + c + '”.');
    }
    let k = 0;
    const peek = () => toks[k], next = () => toks[k++];
    const isOp = v => peek() && peek().t === 'op' && peek().v === v;
    const isWord = v => peek() && peek().t === 'id' && peek().v.toLowerCase() === v;
    const BIN = [[['or', '||'], 1], [['and', '&&'], 2], [['==', '!='], 3], [['<', '>', '<=', '>='], 4], [['+', '-'], 5], [['*', '/', '%'], 6], [['^'], 7]];
    const prec = () => { const t = peek(); if (!t) return 0; const v = t.t === 'op' ? t.v : t.t === 'id' ? t.v.toLowerCase() : null; for (const [ops, p] of BIN) if (ops.includes(v)) return p; return 0; };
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
      return primary();
    }
    function primary() {
      const t = next();
      if (!t) throw new Error('The formula ends too early.');
      if (t.t === 'num' || t.t === 'str') return { t: t.t, v: t.v };
      if (t.t === 'op' && t.v === '(') { const e = expr(1); if (!isOp(')')) throw new Error('A “)” is missing.'); next(); return e; }
      if (t.t === 'id') {
        const w = t.v.toLowerCase();
        if (w === 'true' || w === 'false') return { t: 'bool', v: w === 'true' };
        if (!isOp('(')) throw new Error('“' + t.v + '” is unknown. Write prop("' + t.v + '") to use a property.');
        next();
        const args = [];
        if (!isOp(')')) for (;;) { args.push(expr(1)); if (isOp(',')) { next(); continue; } break; }
        if (!isOp(')')) throw new Error('A “)” is missing after ' + t.v + '(…');
        next();
        return { t: 'call', f: w, args };
      }
      throw new Error('Unexpected “' + t.v + '”.');
    }
    if (!toks.length) return { t: 'str', v: '' };
    const ast = expr(1);
    if (k < toks.length) throw new Error('Unexpected “' + toks[k].v + '”.');
    return ast;
  }
  const UNIT_MS = { minute: 60000, hour: 3600000, day: 86400000, week: 604800000 };
  const unitOf = u => { u = String(u || 'days').toLowerCase().replace(/s$/, ''); return ['year', 'month', 'week', 'day', 'hour', 'minute'].includes(u) ? u : null; };
  function addUnits(d, n, u) {
    const x = new Date(d.getTime());
    if (u === 'year') x.setFullYear(x.getFullYear() + n); else if (u === 'month') x.setMonth(x.getMonth() + n);
    else if (u === 'day') x.setDate(x.getDate() + n); else if (u === 'week') x.setDate(x.getDate() + 7 * n);
    else x.setTime(x.getTime() + n * UNIT_MS[u]);
    return x;
  }
  const isD = v => v instanceof Date;
  function fText(v) {
    if (v == null) return '';
    if (isD(v)) return fmtDate(dayKey(v.getTime())) + (v.getHours() || v.getMinutes() ? ' ' + String(v.getHours()).padStart(2, '0') + ':' + String(v.getMinutes()).padStart(2, '0') : '');
    if (Array.isArray(v)) return v.map(fText).join(', ');
    if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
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
    throw new Error('“' + v + '” is not a number.');
  }
  const fEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));
  const fTrue = v => !fEmpty(v) && v !== false && v !== 0;
  const fDate = v => { if (isD(v)) return v; if (typeof v === 'number') return new Date(v); if (typeof v === 'string') { const t = /^\d{4}-\d{2}-\d{2}/.test(v) ? (v.length > 10 ? atHM(v.slice(0, 10), v.slice(11, 16)) : dateMs(v)) : NaN; if (Number.isFinite(t)) return new Date(t); } throw new Error('A date is needed.'); };
  function fEq(a, b) { if (isD(a) || isD(b)) { try { return fDate(a).getTime() === fDate(b).getTime(); } catch (e) { return false; } } if (typeof a === 'number' || typeof b === 'number') { try { return fNum(a) === fNum(b); } catch (e) { return false; } } return fText(a) === fText(b); }
  function fCmp(a, b) { if (isD(a) || isD(b)) return fDate(a) - fDate(b); if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b); return fNum(a) - fNum(b); }
  const flat = args => args.flatMap(x => Array.isArray(x) ? x : [x]);
  function evalFormula(ast, env) {
    let steps = 0;
    const ev = n => {
      if (++steps > 20000) throw new Error('The formula is too long to work out.');
      switch (n.t) {
        case 'num': case 'str': case 'bool': return n.v;
        case 'un': { const a = ev(n.a); return n.op === '-' ? -fNum(a) : !fTrue(a); }
        case 'bin': {
          if (n.op === 'and') return fTrue(ev(n.a)) && fTrue(ev(n.b));
          if (n.op === 'or') return fTrue(ev(n.a)) || fTrue(ev(n.b));
          const a = ev(n.a), b = ev(n.b);
          switch (n.op) {
            case '+': if (typeof a === 'string' || typeof b === 'string' || Array.isArray(a) || Array.isArray(b)) return fText(a) + fText(b); if (isD(a) || isD(b)) throw new Error('Use dateAdd() to change a date.'); return fNum(a) + fNum(b);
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
          const f = n.f, A = n.args, arg = i => (i < A.length ? ev(A[i]) : undefined);
          const need = (m, x) => { if (A.length < m || (x != null && A.length > x)) throw new Error(f + '() needs ' + m + (x != null && x !== m ? ' to ' + x : '') + ' value' + (m === 1 && x === 1 ? '' : 's') + '.'); };
          switch (f) {
            case 'prop': need(1, 1); return env.prop(fText(arg(0)));
            case 'if': need(3, 3); return fTrue(arg(0)) ? arg(1) : arg(2);
            case 'ifs': { for (let i = 0; i + 1 < A.length; i += 2) if (fTrue(ev(A[i]))) return ev(A[i + 1]); return A.length % 2 ? ev(A[A.length - 1]) : null; }
            case 'and': return A.every(x => fTrue(ev(x)));
            case 'or': return A.some(x => fTrue(ev(x)));
            case 'not': need(1, 1); return !fTrue(arg(0));
            case 'empty': need(1, 1); return fEmpty(arg(0));
            case 'concat': return A.map(x => fText(ev(x))).join('');
            case 'join': { need(1, 2); const l = arg(0); return (Array.isArray(l) ? l : [l]).map(fText).join(A.length > 1 ? fText(arg(1)) : ', '); }
            case 'length': { need(1, 1); const v = arg(0); return Array.isArray(v) ? v.length : fText(v).length; }
            case 'contains': { need(2, 2); const v = arg(0), x = arg(1); return Array.isArray(v) ? v.some(y => fEq(y, x)) : fText(v).toLowerCase().includes(fText(x).toLowerCase()); }
            case 'lower': need(1, 1); return fText(arg(0)).toLowerCase();
            case 'upper': need(1, 1); return fText(arg(0)).toUpperCase();
            case 'trim': need(1, 1); return fText(arg(0)).trim();
            case 'replace': need(3, 3); return fText(arg(0)).split(fText(arg(1))).join(fText(arg(2)));
            case 'slice': case 'substring': { need(2, 3); const t = fText(arg(0)); return A.length > 2 ? t.slice(fNum(arg(1)), fNum(arg(2))) : t.slice(fNum(arg(1))); }
            case 'format': case 'text': need(1, 1); return fText(arg(0));
            case 'tonumber': case 'number': { need(1, 1); const v = arg(0); try { return fNum(v); } catch (e) { return NaN; } }
            case 'round': { need(1, 2); const p = Math.pow(10, A.length > 1 ? fNum(arg(1)) : 0); return Math.round(fNum(arg(0)) * p) / p; }
            case 'floor': need(1, 1); return Math.floor(fNum(arg(0)));
            case 'ceil': need(1, 1); return Math.ceil(fNum(arg(0)));
            case 'abs': need(1, 1); return Math.abs(fNum(arg(0)));
            case 'sqrt': need(1, 1); return Math.sqrt(fNum(arg(0)));
            case 'pow': need(2, 2); return Math.pow(fNum(arg(0)), fNum(arg(1)));
            case 'sum': return flat(A.map(ev)).reduce((s, x) => s + fNum(x), 0);
            case 'mean': case 'avg': case 'average': { const l = flat(A.map(ev)); return l.length ? l.reduce((s, x) => s + fNum(x), 0) / l.length : 0; }
            case 'min': case 'max': { const l = flat(A.map(ev)).map(fNum); if (!l.length) return null; return f === 'min' ? Math.min(...l) : Math.max(...l); }
            case 'now': return new Date(env.now());
            case 'today': { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; }
            case 'date': if (!A.length) { const d = new Date(env.now()); d.setHours(0, 0, 0, 0); return d; } need(1, 1); return fDate(arg(0)).getDate();
            case 'todate': case 'parsedate': need(1, 1); return fDate(arg(0));
            case 'year': need(1, 1); return fDate(arg(0)).getFullYear();
            case 'month': need(1, 1); return fDate(arg(0)).getMonth() + 1;
            case 'day': need(1, 1); return fDate(arg(0)).getDay();
            case 'hour': need(1, 1); return fDate(arg(0)).getHours();
            case 'minute': need(1, 1); return fDate(arg(0)).getMinutes();
            case 'dateadd': case 'datesubtract': { need(3, 3); const u = unitOf(arg(2)); if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).'); return addUnits(fDate(arg(0)), (f === 'dateadd' ? 1 : -1) * fNum(arg(1)), u); }
            case 'datebetween': {
              need(3, 3); const a = fDate(arg(0)), b = fDate(arg(1)), u = unitOf(arg(2));
              if (!u) throw new Error('Unknown unit “' + fText(arg(2)) + '” (years, months, weeks, days, hours, minutes).');
              if (u === 'year' || u === 'month') { let m = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth(); if (m > 0 && a.getDate() < b.getDate()) m--; else if (m < 0 && a.getDate() > b.getDate()) m++; return u === 'year' ? Math.trunc(m / 12) : m; }
              return Math.trunc((a - b) / UNIT_MS[u]);
            }
            case 'formatdate': {
              need(1, 2); const d = fDate(arg(0)); const p = A.length > 1 ? fText(arg(1)) : 'YYYY-MM-DD';
              const z = (v, n) => String(v).padStart(n, '0');
              return p.replace(/YYYY|MM|DD|HH|mm/g, t => t === 'YYYY' ? d.getFullYear() : t === 'MM' ? z(d.getMonth() + 1, 2) : t === 'DD' ? z(d.getDate(), 2) : t === 'HH' ? z(d.getHours(), 2) : z(d.getMinutes(), 2));
            }
          }
          throw new Error(n.f + '() is not a known function.');
        }
      }
      throw new Error('Something in the formula is not understood.');
    };
    return ev(ast);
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

  // Records for Notion: sessions (Type "Activity", or "Task" for a task's timer) and tasks ticked off without a timer (Type "Task").
  function recordsCSV(sessions, done, nodesById, tagsById, taskNoOf) {
    const taskNo = id => taskNoOf ? taskNoOf(id) : null;
    const head = ['Type', 'ID', 'Task ID', 'Activity ID', 'Activity', 'Path', 'Top level', 'Task', 'Date', 'Start', 'End', 'Duration (min)', 'Duration', 'Comment', 'Tags'];
    const rows = [head.join(',')];
    const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const aNo = a => (nodesById.get(a) || {}).no || '';
    const names = a => { const p = a ? pathNames(a, nodesById) : []; const name = p.length ? p[p.length - 1] : a ? 'Unknown activity' : 'No activity'; return [name, p.join(' / ') || name, p[0] || name]; };
    const items = [...sessions.map(r => ({ at: r.s, r })), ...done.map(t => ({ at: t.done, t }))].sort((x, y) => x.at - y.at);
    for (const { r, t } of items) {
      if (r) rows.push([r.k ? 'Task' : 'Activity', r.no || '', r.k ? (taskNo(r.k) || '') : '', aNo(r.a), ...names(r.a), r.kt || '', dayKey(r.s), dayKey(r.s) + ' ' + hm(r.s), dayKey(r.e) + ' ' + hm(r.e),
        ((r.e - r.s) / 60000).toFixed(2), fmtClock(r.e - r.s), r.c || '', (r.t || []).map(id => (tagsById.get(id) || {}).name || '').filter(Boolean).join(', ')].map(csvCell).join(','));
      else rows.push(['Task', '', t.no || '', aNo(t.a), ...names(t.a), t.title || '', dayKey(t.done), '', dayKey(t.done) + ' ' + hm(t.done), '', '', t.note || '', ''].map(csvCell).join(','));
    }
    return '\ufeff' + rows.join('\n') + '\n';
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
        settings: d.settings && typeof d.settings === 'object' ? { stop: d.settings.stop !== false } : null,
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
        sessions, running, settings: d.settings && typeof d.settings === 'object' ? { stop: d.settings.stop !== false } : null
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
    ownTotals, doneCounts, rollup, dueStatus, parseSTT, node, task, session, timer, tag, note, csvCell, sessionsCSV, readBackup,
    escHTML, renderNote, editorHTML, toggleCheck, notePreview, noteImages, inline, parseTime, parseDur, fmtHM, atTime, recordsCSV, isHM, atHM, fmtWhen,
    propsMap, propDef, dbdef, entry, viewDef, parseFormula, evalFormula, fText, parseCSV, OPT_COLORS, PTYPES, ROLL_FNS };
  if (typeof module !== 'undefined' && module.exports) module.exports = TT; else root.TT = TT;
})(typeof window !== 'undefined' ? window : globalThis);
