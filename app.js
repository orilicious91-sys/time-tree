/* Time tree: screens and actions. Data goes through Store (store.js); helpers are in TT (logic.js). */
{
'use strict';
const T = window.TT, Store = window.Store, S = Store.S;
const APP_VERSION = '2.42.0';
const $ = id => document.getElementById(id);
const esc = T.escHTML;
const now = () => Date.now();
const chevSVG = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const dotsSVG = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>';
const hm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayTitle = ms => new Date(ms).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = ms => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });
const todayStr = () => T.dayKey(now());
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

/* ---------- screen state (remembered on this device) ---------- */
const ui = { view: 'track', open: {}, topen: {}, tclosed: {}, arch: false, fin: false, hAct: '', hDays: 14, range: 'today', from: '', to: '',
  tFilter: '', showDone: false, doneN: 40, nq: '', qAct: '', qTimed: false, rscope: [], rchart: 'bars', rmetric: 'time', roff: 0, cq: '', ck: 'all', cN: 150, xq: '' };
try { Object.assign(ui, JSON.parse(localStorage.getItem('time-tree.ui') || '{}')); } catch (e) { /* defaults */ }
ui.sel = null; ui.selLast = null; ui.asel = null; ui.ksel = null; ui.nsel = null;
ui.view = 'track'; ui.hDays = 14; ui.doneN = 40;
let uiT = 0;
const saveUINow = () => { clearTimeout(uiT); try { const { sel, selLast, asel, ksel, nsel, aLast, kLast, nLast, ...keep } = ui; localStorage.setItem('time-tree.ui', JSON.stringify(keep)); } catch (e) { /* ignore */ } };
const saveUI = () => { clearTimeout(uiT); uiT = setTimeout(saveUINow, 400); };
addEventListener('pagehide', saveUINow);

/* ---------- small helpers ---------- */
let toastT = 0, toastFn = null;
function toast(msg, action, fn, ms) {
  $('toastMsg').textContent = msg;
  const b = $('toastBtn');
  b.hidden = !action; b.textContent = action || ''; toastFn = fn || null;
  $('toast').hidden = false;
  clearTimeout(toastT);
  if (ms !== 0) toastT = setTimeout(() => { $('toast').hidden = true; }, ms || (action ? 7000 : 4500));
}
$('toastBtn').addEventListener('click', () => { $('toast').hidden = true; const f = toastFn; toastFn = null; if (f) f(); });
Store.onMessage(m => toast(m));
function guard() { if (!S.ready) { toast('Still loading your data…'); return false; } return true; }

const nodes = () => [...S.nodes.values()];
const kidsMap = () => T.childrenMap(nodes());
const nodeName = id => (S.nodes.get(id) || {}).name || '';
const path = id => { if (!id) return ['No activity']; const p = T.pathNames(id, S.nodes); return p.length ? p : ['Deleted item']; };
const runList = () => [...S.running.values()].sort((a, b) => a.s - b.s);
const isGroup = n => n && n.kind === 'group';
const isProject = n => n && n.kind === 'group' && n.nature === 'project';

// Which of the two icon fonts draws this name: the one it was chosen from, or else the other ('' if neither has it).
// A drawn icon is exactly 1em wide; a name the font doesn't have would show as cut-off text.
const ICO_FAM = { mi: 'Material Icons', ms: 'Material Symbols Rounded' }, icoReady = { mi: false, ms: false }, icoHas = new Map();
let icoCtx = null;
function icoFits(k, name) {
  const key = k + ':' + name; if (icoHas.has(key)) return icoHas.get(key);
  let ok = true;
  try { icoCtx = icoCtx || document.createElement('canvas').getContext('2d'); icoCtx.font = '24px "' + ICO_FAM[k] + '"'; const w = icoCtx.measureText(name).width; ok = w > 16 && w < 32; } catch (e) { /* trust it */ }
  icoHas.set(key, ok); return ok;
}
function icoFont(k, name) {
  const o = k === 'mi' ? 'ms' : 'mi';
  if (!icoReady[k]) return icoReady[o] && icoFits(o, name) ? o : k; // its own font isn't here yet
  if (icoFits(k, name)) return k;
  return !icoReady[o] || icoFits(o, name) ? o : '';
}
// the first character as people see it: a flag or a combined emoji is one, not its first piece
let segm = null;
function firstChar(t) {
  try { segm = segm || new Intl.Segmenter(undefined, { granularity: 'grapheme' }); for (const x of segm.segment(t)) return x.segment; } catch (e) { /* older browsers */ }
  return Array.from(t)[0] || '';
}
function icoInner(a) {
  const i = (a && a.icon) || '';
  const n = firstChar(((a && a.name) || '?').trim()) || '?';
  if (/^m[is]:/.test(i)) {
    const nm = i.slice(3), k = icoFont(i.slice(0, 2), nm);
    if (k) return '<span class="' + k + '" aria-hidden="true">' + esc(nm) + '</span><span class="mif" aria-hidden="true">' + esc(n.toUpperCase()) + '</span>';
    return '<span aria-hidden="true">' + esc(n.toUpperCase()) + '</span>';
  }
  if (i) return '<span class="em" aria-hidden="true">' + esc(i) + '</span>';
  return '<span aria-hidden="true">' + esc(n.toUpperCase()) + '</span>';
}
const ico = (a, sm) => '<span class="ico' + (sm ? ' sm' : '') + (isGroup(a) ? ' grp' : '') + '" style="--c:' + T.safeColor(a && a.color) + '">' + icoInner(a) + '</span>';
const iconValue = v => { v = String(v || '').trim(); if (!v) return ''; return /^[a-z0-9_]+$/.test(v) ? 'mi:' + v : v; };
/* ---------- several parents ----------
   Groups, activities and tasks can sit in several parents, tasks can belong to several activities, and notes can be
   linked to several things. Lists are kept in parents / acts / links; the first one also in parent / a / link. */
const parentsOf = T.parentsOf;
const withParents = (x, l) => ({ ...x, parents: [...l], parent: l[0] || null });
const withActs = (x, l) => ({ ...x, acts: [...l], a: l[0] || null });
const withLinks = (x, l) => ({ ...x, links: [...l], link: l[0] || null });
const actsOf = t => !t ? [] : Array.isArray(t.acts) && t.acts.length ? t.acts : t.a ? [t.a] : [];
const linksOf = n => !n ? [] : Array.isArray(n.links) && n.links.length ? n.links : n.link ? [n.link] : [];
const insideOf = (id, gid) => T.ancestors(id, S.nodes).has(gid);
// which activities a session counts for: its own, plus every activity of its task
const sesActs = r => { const k = r.k ? (S.tasks.get(r.k) || S.done.get(r.k)) : null; const l = r.a ? [r.a] : []; for (const x of actsOf(k)) if (!l.includes(x)) l.push(x); return l; };
const totalsOnce = (ses, from, to) => T.rollupOnce(S.nodes, ses.map(r => ({ ids: sesActs(r), v: Math.max(0, Math.min(r.e, to) - Math.max(r.s, from)) })));
// the names between an item and one of the groups it sits in, along the shortest way
function chainTo(id, gid) {
  const prev = new Map([[id, null]]), q = [id];
  while (q.length) { const x = q.shift(); if (x === gid) break; for (const p of parentsOf(S.nodes.get(x))) if (S.nodes.has(p) && !prev.has(p)) { prev.set(p, x); q.push(p); } }
  if (!prev.has(gid)) return [];
  const out = []; let x = prev.get(gid);
  while (x && x !== id) { out.push(S.nodes.get(x).name); x = prev.get(x); }
  return out;
}
// Several choices: each one a chip with ×, and a drop-down to add another. optionsFn(chosen) returns <option>s.
// A list of chosen things (parents, activities, links) as chips, with a button that opens the picker.
// pick: { title, types: ['category','project','activity'] or ['task'], exclude: Set of ids that can't be chosen }
function multiPick(box, values, labelOf, pick, emptyText, onChange) {
  const draw = () => {
    box.innerHTML = '<div class="mchips">' + (values.length ? values.map(v => '<span class="mchip">' + pkIcon(v) + '<span class="mct">' + esc(labelOf(v)) + '</span><button type="button" data-rm="' + esc(v) + '" aria-label="Remove ' + esc(labelOf(v)) + '">×</button></span>').join('')
      : '<span class="hint" style="margin:0">' + esc(emptyText) + '</span>') + '</div>' +
      '<button type="button" class="mpadd" data-pick aria-haspopup="dialog">' + plusSVG + (values.length ? 'Add another' : 'Choose') + '</button>';
  };
  const changed = () => { draw(); if (onChange) onChange(values); };
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (b) { const i = values.indexOf(b.dataset.rm); if (i >= 0) values.splice(i, 1); changed(); return; }
    if (e.target.closest('[data-pick]')) openPicker({ ...pick, values, onChange: changed, back: () => { const a = box.querySelector('[data-pick]'); if (a) a.focus(); } });
  });
  draw();
  return values;
}
const plusSVG = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const checkSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const taskIco = '<span class="ico pkt" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 12.3l2.4 2.4 4.6-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
const pkIcon = id => S.nodes.has(id) ? ico(S.nodes.get(id), true) : S.tasks.has(id) || S.done.has(id) ? taskIco : '';

/* ---------- the picker: open groups like folders, filter by kind, or search ---------- */
const PK = { category: ['Categories', 'Category'], project: ['Projects', 'Project'], activity: ['Activities', 'Activity'], task: ['Tasks', 'Task'] };
const pkNorm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function openPicker(o) {
  const wantTasks = o.types.includes('task'), ex = o.exclude || new Set(), values = o.values;
  const kids = kidsMap(), tk = taskKids();
  const N = x => ({ t: 'n', x }), K = x => ({ t: 'k', x });
  const typeOf = e => e.t === 'k' ? 'task' : isProject(e.x) ? 'project' : isGroup(e.x) ? 'category' : 'activity';
  const nameOf = e => e.t === 'k' ? e.x.title : e.x.name;
  const key = e => e.t + ':' + e.x.id;
  // tasks sit inside the activities (or groups) they belong to; a subtask inside its task
  const tasksIn = new Map(), looseTasks = [];
  if (wantTasks) for (const t of [...S.tasks.values()].sort(byKey(''))) {
    const ps = parentsOf(t).filter(x => S.tasks.has(x)), as = actsOf(t).filter(x => S.nodes.has(x));
    if (!as.length && !ps.length) looseTasks.push(t);
    for (const a of as) if (!ps.some(x => actsOf(S.tasks.get(x)).includes(a))) { if (!tasksIn.has(a)) tasksIn.set(a, []); tasksIn.get(a).push(t); }
  }
  const kidsOf = e => e.t === 'k' ? (tk.get(e.x.id) || []).map(K) : [...(kids.get(e.x.id) || []).map(N), ...(tasksIn.get(e.x.id) || []).map(K)];
  const live = e => !ex.has(e.x.id) && !(e.t === 'n' && (e.x.arch || (isProject(e.x) && e.x.finished)));
  const reach = new Map();
  const reachOf = (e, d = 0) => { // the kinds of things somewhere inside e
    const k = key(e); if (reach.has(k)) return reach.get(k);
    const r = new Set(); reach.set(k, r);
    if (d < 80) for (const c of kidsOf(e)) if (live(c)) { r.add(typeOf(c)); for (const t of reachOf(c, d + 1)) r.add(t); }
    return r;
  };
  let chip = '', stack = [], q = '', items = [];
  const W = () => chip && !o.flat ? [chip] : o.types; // o.flat: a filter lists every item of that kind, and opening one shows all it holds
  const can = e => o.types.includes(typeOf(e)) && W().includes(typeOf(e)) && !ex.has(e.x.id);
  const inside = e => kidsOf(e).filter(shows);
  const holds = e => [...reachOf(e)].some(t => W().includes(t));
  function shows(e) { return live(e) && (W().includes(typeOf(e)) || holds(e)); }
  const roots = () => {
    const sec = (head, list) => ({ head, items: list.filter(shows) });
    if (chip === 'project') return [sec('', projRoots().map(N))];
    if (chip === 'category') return [sec('', catRoots().map(N))];
    const out = [sec('Projects', projRoots().map(N)), sec('Categories', catRoots().map(N)), sec('Not in a group', (kids.get('') || []).filter(x => !isGroup(x)).map(N))];
    if (wantTasks) out.push(sec('Tasks with no parent', looseTasks.map(K)));
    return out.filter(x => x.items.length);
  };
  const flatList = () => {
    if (chip === 'task') {
      const td = todayStr(), all = [...S.tasks.values()].sort(byKey('')).map(K).filter(e => can(e) && live(e)), due = e => (e.x.pe && e.x.pe <= td) || (e.x.ps && e.x.ps <= td);
      const today = all.filter(due).sort((x, y) => (x.x.pe || '9').localeCompare(y.x.pe || '9') || (x.x.ps || '9').localeCompare(y.x.ps || '9'));
      return [{ head: 'For today', items: today }, { head: today.length ? 'Other tasks' : '', items: all.filter(e => !due(e)) }].filter(x => x.items.length);
    }
    const seen = new Set(), out = []; // in the order of your groups
    const walk = (n, d) => { const e = N(n); if (seen.has(n.id) || d > 80 || !live(e)) return; seen.add(n.id); if (typeOf(e) === chip) out.push(e); for (const c of kids.get(n.id) || []) walk(c, d + 1); };
    for (const n of [...projRoots(), ...catRoots(), ...(kids.get('') || [])]) walk(n, 0);
    return out.length ? [{ head: '', items: out }] : [];
  };
  const flatLine = e => { const l = where(e).split(' · '), n = inside(e).length; return [l.slice(1).join(' · ') || l[0], ...(n ? [n + ' inside'] : [])].join(' · '); };
  const where = e => {
    const ps = e.t === 'k' ? [...parentsOf(e.x).filter(x => S.tasks.has(x)).map(x => S.tasks.get(x).title), ...actsOf(e.x).filter(x => S.nodes.has(x)).map(x => path(x).join(' › '))]
      : parentsOf(e.x).filter(x => S.nodes.has(x)).map(x => path(x).join(' › '));
    return PK[typeOf(e)][1] + (ps.length ? ' · in ' + ps.join(', ') : '');
  };
  const row = (e, line) => {
    const i = items.push(e) - 1, ok = can(e), sel = values.includes(e.x.id), n = q ? 0 : inside(e).length, nm = nameOf(e);
    const sub = line || PK[typeOf(e)][1] + (n ? ' · ' + plural(n, 'child', 'children') : '');
    return '<div class="pkrow' + (sel ? ' on' : '') + (ok ? '' : ' nopick') + '" data-i="' + i + '">' +
      (ok ? '<button type="button" class="pkck" data-pk="tog" aria-pressed="' + sel + '" aria-label="Choose ' + esc(nm) + '">' + checkSVG + '</button>' : '<span class="pkck" aria-hidden="true"></span>') +
      '<button type="button" class="pkmain" data-pk="' + (n ? 'open' : ok ? 'tog' : '') + '"' + (!n && ok ? ' aria-pressed="' + sel + '"' : '') + '>' + (e.t === 'k' ? taskIco : ico(e.x)) +
      '<span class="pknm"><span class="pkn">' + esc(nm) + '</span><small>' + esc(sub) + '</small></span></button>' +
      (n ? '<button type="button" class="pkgo" data-pk="open" aria-label="Open ' + esc(nm) + '">' + chevSVG + '</button>' : '') + '</div>';
  };
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  const types = o.flat ? o.types : o.types.filter(t => t !== 'task');
  ov.innerHTML = '<div class="pkbox" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(o.title) + '</h3><button type="button" class="pkx" data-pk="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search ' + esc(o.types.map(t => PK[t][0].toLowerCase()).join(', ')) + '" aria-label="Search"></label>' +
    (types.length > 1 ? '<div class="chips pktypes" role="group" aria-label="Show"><span class="chipg"><button type="button" data-chip="">All</button>' + types.map(t => '<button type="button" data-chip="' + t + '">' + PK[t][0] + '</button>').join('') + '</span></div>' : '') +
    '<div class="pkcrumbs" role="navigation" aria-label="Where you are"></div><div class="pkl"></div>' +
    (o.single ? '' : '<div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-pk="done">Done</button></div>') + '</div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  const tray = () => {
    if (o.single) return;
    ov.querySelector('.pkchosen').innerHTML = values.length ? '<span class="pkcount">' + values.length + ' chosen</span><div class="pkchips">' + values.map(v => {
      const x = S.nodes.get(v) || S.tasks.get(v) || S.done.get(v), nm = x ? x.name || x.title : 'Deleted';
      return '<span class="mchip">' + pkIcon(v) + '<span class="mct">' + esc(nm) + '</span><button type="button" data-rm="' + esc(v) + '" aria-label="Remove ' + esc(nm) + '">×</button></span>';
    }).join('') + '</div>' : '<span class="pkcount none">Nothing chosen yet</span>';
  };
  const draw = anim => {
    for (const b of ov.querySelectorAll('[data-chip]')) b.setAttribute('aria-pressed', String(b.dataset.chip === chip));
    items = [];
    let h = '';
    if (q) {
      const nq = pkNorm(q);
      const hits = [...nodes().map(N), ...(wantTasks ? [...S.tasks.values()].map(K) : [])].filter(e => can(e) && (!o.flat || (live(e) && (!chip || typeOf(e) === chip))) && pkNorm(nameOf(e)).includes(nq))
        .sort((a, b) => (pkNorm(nameOf(a)).startsWith(nq) ? 0 : 1) - (pkNorm(nameOf(b)).startsWith(nq) ? 0 : 1) || nameOf(a).localeCompare(nameOf(b)));
      h = hits.length ? '<div class="pksec">' + plural(hits.length, 'result') + '</div>' + hits.map(e => row(e, where(e))).join('') : '<p class="pkempty">' + (o.flat && chip ? 'No ' + PK[chip][1].toLowerCase() : 'Nothing') + ' called “' + esc(q) + '”.</p>';
    } else if (!stack.length) {
      if (o.none) h += '<div class="pkrow pknone' + (values.length ? '' : ' on') + '"><button type="button" class="pkck" data-pk="none" aria-pressed="' + !values.length + '" aria-label="Choose ' + esc(o.none) + '">' + checkSVG + '</button>' +
        '<button type="button" class="pkmain" data-pk="none" aria-pressed="' + !values.length + '"><span class="pknm"><span class="pkn">' + esc(o.none) + '</span><small>No filter</small></span></button></div>';
      const flat = o.flat && chip;
      for (const sct of flat ? flatList() : roots()) h += (sct.head ? '<div class="pksec">' + sct.head + '</div>' : '') + sct.items.map(e => flat ? row(e, flatLine(e)) : row(e)).join('');
      if (!h) h = '<p class="pkempty">' + (flat ? 'No ' + PK[chip][0].toLowerCase() + ' yet.' : 'Nothing to choose yet.') + '</p>';
    } else {
      const top = stack[stack.length - 1];
      if (can(top)) {
        const sel = values.includes(top.x.id);
        items.push(top);
        h += '<div class="pkrow pkself' + (sel ? ' on' : '') + '" data-i="' + (items.length - 1) + '"><button type="button" class="pkck" data-pk="tog" aria-pressed="' + sel + '" aria-label="Choose ' + esc(nameOf(top)) + '">' + checkSVG + '</button>' +
          '<button type="button" class="pkmain" data-pk="tog" aria-pressed="' + sel + '"><span class="pknm"><span class="pkn">' + esc(nameOf(top)) + ' itself</span><small>Choose this ' + PK[typeOf(top)][1].toLowerCase() + '</small></span></button></div>';
      }
      const ch = inside(top);
      h += ch.length ? '<div class="pksec">Children</div>' + ch.map(e => row(e)).join('') : '<p class="pkempty">No children.</p>';
    }
    list.innerHTML = h;
    if (anim) { list.classList.remove('pk-in', 'pk-back'); void list.offsetWidth; list.classList.add(anim); list.scrollTop = 0; }
    const root = chip ? PK[chip][0] : 'All';
    const cr = ov.querySelector('.pkcrumbs');
    cr.hidden = !!q || !stack.length;
    cr.innerHTML = (stack.length ? '<button type="button" class="pkback" data-pk="back" aria-label="Back">' + chevSVG + '</button>' : '') +
      (stack.length ? '<button type="button" data-crumb="-1">' + root + '</button>' : '<span class="cur">' + root + '</span>') +
      stack.map((e, i) => '<span class="sep" aria-hidden="true">›</span>' + (i < stack.length - 1 ? '<button type="button" data-crumb="' + i + '">' + esc(nameOf(e)) + '</button>' : '<span class="cur" aria-current="location">' + esc(nameOf(e)) + '</span>')).join('');
    cr.scrollLeft = cr.scrollWidth;
    tray();
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); if (o.back) o.back(); };
  const toggle = id => {
    if (o.single) { values.splice(0, values.length, id); o.onChange(); close(); return; }
    const i = values.indexOf(id);
    if (i >= 0) values.splice(i, 1); else values.push(id);
    o.onChange();
    const on = values.includes(id);
    for (const r of list.querySelectorAll('.pkrow')) if (items[+r.dataset.i] && items[+r.dataset.i].x.id === id) {
      r.classList.toggle('on', on);
      for (const b of r.querySelectorAll('[aria-pressed]')) b.setAttribute('aria-pressed', String(on));
    }
    tray();
    if (!ov.contains(document.activeElement)) ov.querySelector('.pkbox').focus({ preventScroll: true });
  };
  ov.addEventListener('click', e => {
    if (e.target === ov) { close(); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { toggle(rm.dataset.rm); return; }
    const c = e.target.closest('[data-chip]');
    if (c) { chip = c.dataset.chip; stack = []; if (o.flat) input.placeholder = 'Search ' + (chip ? [chip] : o.types).map(t => PK[t][0].toLowerCase()).join(', '); draw('pk-in'); return; }
    const cb = e.target.closest('[data-crumb]');
    if (cb) { stack = stack.slice(0, +cb.dataset.crumb + 1); draw('pk-back'); return; }
    const b = e.target.closest('[data-pk]'); if (!b) return;
    const act = b.dataset.pk, r = b.closest('.pkrow'), it = r ? items[+r.dataset.i] : null;
    if (act === 'done') close();
    else if (act === 'none') { values.splice(0); o.onChange(); close(); }
    else if (act === 'back') { stack.pop(); draw('pk-back'); }
    else if (act === 'open' && it) { stack.push(it); draw('pk-in'); }
    else if (act === 'tog' && it) toggle(it.x.id);
  });
  input.addEventListener('input', () => { q = input.value.trim(); draw(); });
  function onKey(e) { // while the picker is open, its keys come first (even if the focus got lost)
    if (!ov.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (q) { input.value = ''; q = ''; draw(); } else close(); }
    else if (e.key === 'Backspace' && stack.length && !q && document.activeElement !== input) { e.preventDefault(); stack.pop(); draw('pk-back'); }
  }
  document.addEventListener('keydown', onKey, true);
  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus(); else ov.querySelector('.pkbox').focus();
}
const nodeLabel = id => S.nodes.has(id) ? path(id).join(' › ') + (S.nodes.get(id).arch ? ' (archived)' : '') : 'Deleted item';
/* ---------- parents and children: one idea for everything ---------- */
// A category, project or activity has parent groups. A task's parents can be activities, projects, categories or
// other tasks (kept in its acts and parents); a subtask also carries its parent task's activities, so its time counts
// there, but its parent is the task. A note's parents are what it's about. The children of an item are everything
// directly under it.
const isTaskId = id => S.tasks.has(id) || S.done.has(id);
const taskParentIds = t => parentsOf(t).filter(isTaskId);
// the activities a task has of its own (not the ones it gets from its parent task)
const ownActs = t => { const ps = taskParentIds(t).map(p => S.tasks.get(p) || S.done.get(p)); return actsOf(t).filter(a => S.nodes.has(a) && !ps.some(p => actsOf(p).includes(a))); };
function parentIds(x) {
  if (!x) return [];
  if (S.nodes.has(x.id)) return parentsOf(x).filter(y => S.nodes.has(y));
  if (isTaskId(x.id)) return [...ownActs(x), ...taskParentIds(x)];
  if (S.notes.has(x.id)) return linksOf(x).filter(y => S.nodes.has(y) || isTaskId(y));
  return [];
}
// a new list of parents, kept where each kind keeps it
function withParentIds(x, ids) {
  if (S.nodes.has(x.id)) return withParents(x, ids.filter(y => S.nodes.has(y)));
  if (S.notes.has(x.id) || !('acts' in x || isTaskId(x.id))) return withLinks(x, ids.filter(y => S.nodes.has(y) || isTaskId(y)));
  const ps = ids.filter(isTaskId), inherit = ps.flatMap(p => actsOf(S.tasks.get(p) || S.done.get(p)));
  return withParents(withActs(x, [...new Set([...ids.filter(y => S.nodes.has(y)), ...inherit])]), ps);
}
const itemLabel = id => S.nodes.has(id) ? nodeLabel(id) : isTaskId(id) ? ((S.tasks.get(id) || S.done.get(id)).title || 'Untitled task') : 'Deleted item';
// what a parent can be, and what it can't (itself, or anything under it)
function parentChoice(x) {
  const node = S.nodes.has(x.id), task = isTaskId(x.id), ex = new Set([x.id]);
  if (node) for (const d of T.descendants(x.id, kidsMap())) ex.add(d);
  if (task) for (const d of T.descendants(x.id, taskKids())) ex.add(d);
  return { types: node ? (isGroup(x) ? ['category', 'project'] : ['category', 'project', 'activity']) : ['category', 'project', 'activity', 'task'], exclude: ex };
}
function parentPicker(x, back) {
  const c = parentChoice(x), values = parentIds(x).filter(y => !c.exclude.has(y));
  openPicker({ title: 'Parent', ...c, values, back: back || (() => render()), onChange: () => { const y = anyItem(x.id); if (y) putAny(y, withParentIds(y, values)); } });
}
// everything directly under each item (worked out once per change): groups and activities, tasks, notes, then finished tasks
function childMap() {
  const m = new Map(), add = (p, id) => { const l = m.get(p); if (l) l.push(id); else m.set(p, [id]); };
  for (const x of nodes()) if (!x.arch) for (const p of parentsOf(x)) if (S.nodes.has(p)) add(p, x.id);
  const task = t => { for (const a of ownActs(t)) add(a, t.id); for (const p of taskParentIds(t)) add(p, t.id); };
  for (const t of S.tasks.values()) task(t);
  for (const o of S.notes.values()) for (const l of linksOf(o)) if (S.nodes.has(l) || isTaskId(l)) add(l, o.id);
  for (const t of S.done.values()) task(t);
  return m;
}


// ID numbers (#12): always in the dialogs, and in the lists when "Show ID numbers" is on (Data → Settings)
const idNo = v => v && v.no ? '<span class="idno">#' + v.no + '</span>' : '';
const listNo = v => ui.showNo && v && v.no ? ' ' + idNo(v) : '';
const tagChips = ids => (ids || []).map(id => S.tags.get(id)).filter(Boolean).map(t => '<span class="tag" style="--c:' + T.safeColor(t.color) + '">' + esc(t.name) + '</span>').join('');

// <option>s for the tree. filter(n) decides which nodes can be picked; others show only to keep the shape.
function nodeOptions(selected, { filter, exclude, top } = {}) {
  const kids = kidsMap(); const out = [];
  if (top !== undefined) out.push('<option value="">' + esc(top) + '</option>');
  if (selected && !S.nodes.has(selected)) out.push('<option value="' + esc(selected) + '" selected>Deleted item</option>');
  const walk = (p, d) => {
    for (const a of kids.get(p) || []) {
      if (exclude && exclude.has(a.id)) continue;
      const ok = !filter || filter(a);
      out.push('<option value="' + esc(a.id) + '"' + (a.id === selected ? ' selected' : '') + (ok ? '' : ' disabled') + '>' + '\u00a0\u00a0\u00a0'.repeat(d) + esc(a.name) +
        (isProject(a) ? ' (project' + (a.finished ? ', finished' : '') + ')' : '') + (a.arch ? ' (archived)' : '') + '</option>');
      walk(a.id, d + 1);
    }
  };
  walk('', 0);
  return out.join('');
}
function parentOptions(selected, groupsOnly, exclude) {
  const all = nodes().filter(n => !(exclude && exclude.has(n.id)) && (!groupsOnly || isGroup(n)));
  const label = n => path(n.id).join(' › ') + (n.finished ? ' (finished)' : '') + (n.arch ? ' (archived)' : '');
  const sect = (title, list) => list.length ? '<optgroup label="' + title + '">' + list.map(n => [label(n), n]).sort((x, y) => x[0].localeCompare(y[0]))
    .map(([l, n]) => '<option value="' + esc(n.id) + '"' + (n.id === selected ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</optgroup>' : '';
  return '<option value="">' + (groupsOnly ? 'None (top level)' : 'Not in a group') + '</option>' +
    sect('Categories', all.filter(n => isGroup(n) && !isProject(n))) + sect('Projects', all.filter(isProject)) + (groupsOnly ? '' : sect('Activities', all.filter(n => !isGroup(n))));
}
function setOptions(sel, html, value) {
  if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
  sel.value = value;
  if (sel.value !== value) sel.value = '';
}

/* ---------- sheets (dialogs) ---------- */
let lastFocus = null, onCloseFn = null, detailsId = null;
function openSheet(html, onMount, opts) {
  if (!$('modal').hidden && onCloseFn) { const f = onCloseFn; onCloseFn = null; try { f(true); } catch (e) { console.error(e); } }
  if ($('modal').hidden) lastFocus = document.activeElement;
  detailsId = null;
  const old = $('sheet'); const sh = old.cloneNode(false); old.replaceWith(sh);
  sh.innerHTML = html;
  sh.addEventListener('click', e => { if (e.target.closest('[data-x]')) closeSheet(); });
  onCloseFn = (opts && opts.onClose) || null;
  $('modal').className = 'modal' + (opts && opts.cls ? ' ' + opts.cls : '');
  $('modal').hidden = false;
  if (onMount) onMount(sh);
  const f = sh.querySelector('[autofocus]') || sh.querySelector('input:not([type=checkbox]),select,textarea,button');
  if (f && !(opts && opts.noFocus) && !sh.contains(document.activeElement)) f.focus();
  return sh;
}
function closeSheet() {
  const f = onCloseFn; onCloseFn = null; detailsId = null;
  $('modal').hidden = true; $('sheet').innerHTML = '';
  if (f) { try { f(false); } catch (e) { console.error(e); } }
  if ($('modal').hidden && lastFocus && lastFocus.isConnected && lastFocus.focus) lastFocus.focus();
}
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeSheet(); });
/* ---------- the Enter key on phones (2.18) ----------
   Android keyboards turn Enter into “Next” when another field follows: it jumps to that field and never sends Enter.
   Giving each one-line field an Enter-key hint makes the key send Enter, so “press Enter” works as on a computer. */
const ENTER_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'number', 'password']);
function enterHint(el) {
  if (!el || el.tagName !== 'INPUT' || el.hasAttribute('enterkeyhint')) return;
  const ty = (el.getAttribute('type') || '').toLowerCase();
  if (ENTER_TYPES.has(ty)) el.setAttribute('enterkeyhint', ty === 'search' ? 'search' : 'done');
}
for (const ev of ['pointerdown', 'touchstart', 'focusin']) document.addEventListener(ev, e => enterHint(e.target), { capture: true, passive: true });
// on a touch screen, Enter in a field that has nothing to do with it closes the keyboard, like Done
document.addEventListener('keydown', e => {
  const el = e.target;
  if (e.key !== 'Enter' || e.defaultPrevented || !el || el.tagName !== 'INPUT' || el.form || !matchMedia('(pointer:coarse)').matches) return;
  if (ENTER_TYPES.has((el.getAttribute('type') || '').toLowerCase())) el.blur();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.dtp')) return;
  if (!$('modal').hidden) closeSheet();
  else if (ui.sel) { ui.sel = null; drawHist(); }
  else if (ui.asel || ui.ksel || ui.nsel) { ui.asel = null; ui.ksel = null; ui.nsel = null; render(); }
});

/* ---------- drop-downs: the app's own menu, never the phone's plain list ---------- */
// Every <select> stays in the page (the code still reads it and listens to it), but out of sight: a button takes its
// place, shows the choice, and opens a menu that matches the app: a search box for long lists, indented groups,
// a sheet with big rows on a phone, a small menu under the button on a computer.
const SELB = new WeakMap();
const selLabel = s => s.getAttribute('aria-label') || (s.labels && s.labels[0] ? [...s.labels[0].childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim() : '') || s.title || '';
const selText = o => o ? o.textContent.replace(/^[\s\u00a0]+/, '').trim() : '';
const selDepth = o => { const m = /^[\u00a0 ]+/.exec(o.textContent || ''); return m ? Math.min(6, Math.floor(m[0].length / 3)) : 0; };
const selChev = '<svg class="selc" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function selSync(s) {
  const b = SELB.get(s); if (!b) return;
  if (!s.isConnected) { if (b.isConnected) b.remove(); return; }
  if (s.nextSibling !== b) s.after(b);
  const so = s.options[s.selectedIndex], t = so && so.dataset.full || selText(so), l = selLabel(s);
  const v = b.firstChild; if (v.textContent !== (t || '\u00a0')) v.textContent = t || '\u00a0';
  if (b.disabled !== s.disabled) b.disabled = s.disabled;
  if (b.hidden !== s.hidden) b.hidden = s.hidden;
  const al = (l ? l + ': ' : '') + (t || 'nothing chosen'); if (b.getAttribute('aria-label') !== al) b.setAttribute('aria-label', al);
}
function selEnhance(s) {
  if (s.multiple || s.size > 1 || s.hasAttribute('data-native')) return;
  let b = SELB.get(s);
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'selb';
    b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
    b.innerHTML = '<span class="selv"></span>' + selChev;
    if (s.getAttribute('style')) b.setAttribute('style', s.getAttribute('style'));
    s.classList.add('natsel'); s.tabIndex = -1; s.setAttribute('aria-hidden', 'true');
    SELB.set(s, b); b._sel = s;
  }
  selSync(s);
}
new MutationObserver(ms => {
  for (const m of ms) {
    const t = m.target;
    if (m.type === 'attributes') { if (t.tagName === 'SELECT') selSync(t); continue; }
    const inSel = t.tagName === 'SELECT' ? t : t.tagName === 'OPTGROUP' ? t.closest('select') : null;
    if (inSel) { selSync(inSel); continue; }
    for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.tagName === 'SELECT') selEnhance(n); else if (n.firstElementChild) for (const x of n.querySelectorAll('select')) selEnhance(x); }
    for (const n of m.removedNodes) if (n.nodeType === 1 && n.tagName === 'SELECT' && !n.isConnected) { const b = SELB.get(n); if (b && b.isConnected) b.remove(); }
  }
}).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
for (const s of document.querySelectorAll('select')) selEnhance(s);
// the code sets choices with .value, .selectedIndex or option.selected: the button follows
for (const [P, k] of [[HTMLSelectElement.prototype, 'value'], [HTMLSelectElement.prototype, 'selectedIndex'], [HTMLOptionElement.prototype, 'selected']]) {
  const d = Object.getOwnPropertyDescriptor(P, k);
  if (d && d.set) Object.defineProperty(P, k, { ...d, set(v) { d.set.call(this, v); const s = this.tagName === 'SELECT' ? this : this.closest && this.closest('select'); if (s && SELB.has(s)) selSync(s); } });
}
document.addEventListener('change', e => { if (e.target.tagName === 'SELECT') selSync(e.target); }, true);
document.addEventListener('focusin', e => { const s = e.target; if (s.tagName === 'SELECT' && SELB.has(s)) { const b = SELB.get(s); if (b.isConnected && !b.hidden && !b.disabled) b.focus(); } }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.selb'); if (!b || !b._sel) return;
  e.preventDefault(); e.stopPropagation(); selOpen(b._sel, b);
}, true);
document.addEventListener('keydown', e => {
  const b = e.target.closest && e.target.closest('.selb'); if (!b || !b._sel) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); selOpen(b._sel, b); }
}, true);
function selOpen(s, b) {
  if (s.disabled || document.querySelector('.selm')) return;
  const opts = [];
  for (const c of s.children) {
    if (c.tagName === 'OPTGROUP') { for (const o of c.children) if (o.tagName === 'OPTION' && !o.hidden) opts.push({ o, g: c.label }); }
    else if (c.tagName === 'OPTION' && !c.hidden) opts.push({ o: c, g: '' });
  }
  const phone = matchMedia('(pointer: coarse)').matches || innerWidth < 600, many = opts.length > 9, name = selLabel(s);
  const ov = document.createElement('div');
  ov.className = 'dtp selm' + (phone ? ' selsheet' : '');
  ov.innerHTML = '<div class="selbox" role="dialog" aria-modal="true" aria-label="' + esc(name || 'Choose') + '">' +
    (phone ? '<div class="selh"><b>' + esc(name || 'Choose') + '</b><button type="button" class="pkx" data-selx aria-label="Close">×</button></div>' : '') +
    (many ? '<label class="findbox selq"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search" aria-label="Search the choices" autocomplete="off"></label>' : '') +
    '<div class="sell" role="listbox" aria-label="' + esc(name || 'Choices') + '"></div></div>';
  document.body.append(ov);
  const box = ov.querySelector('.selbox'), list = ov.querySelector('.sell'), qIn = ov.querySelector('.selq input');
  let q = '';
  const draw = () => {
    const nq = pkNorm(q);
    let h = '', g = null, n = 0;
    opts.forEach(({ o, g: gr }, i) => {
      const t = selText(o);
      if (nq && !nq.split(/\s+/).every(w => pkNorm(gr + ' ' + t).includes(w))) return; // “comics status” finds Status of Comics
      if (gr !== g) { g = gr; if (gr) h += '<div class="selg" role="presentation">' + esc(gr) + '</div>'; }
      n++;
      h += '<button type="button" role="option" class="selo' + (o.disabled ? ' dis' : '') + '" data-i="' + i + '" aria-selected="' + o.selected + '"' + (o.disabled ? ' aria-disabled="true"' : '') +
        (nq ? '' : ' style="--d:' + selDepth(o) + '"') + '>' + '<span class="selk" aria-hidden="true">' + (o.selected ? checkSVG : '') + '</span><span class="selt">' + esc(t || '—') + '</span></button>';
    });
    list.innerHTML = h || '<p class="pkempty">Nothing called “' + esc(q) + '”.</p>';
  };
  draw();
  const place = () => { // on a computer: a menu just under the button (or above it when there's no room below)
    if (phone) return;
    const r = b.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    box.style.minWidth = Math.max(r.width, 200) + 'px'; box.style.maxWidth = Math.min(440, W - 16) + 'px';
    const below = H - r.bottom - 10, above = r.top - 10, up = below < 220 && above > below;
    box.style.maxHeight = Math.max(150, Math.min(420, up ? above : below)) + 'px';
    const bw = box.offsetWidth, bh = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(r.left, W - bw - 8)) + 'px';
    box.style.top = (up ? Math.max(8, r.top - 4 - bh) : r.bottom + 4) + 'px';
  };
  place();
  b.setAttribute('aria-expanded', 'true');
  const enabled = () => [...list.querySelectorAll('.selo:not(.dis)')];
  const close = back => {
    if (!ov.isConnected) return;
    ov.remove(); b.setAttribute('aria-expanded', 'false');
    document.removeEventListener('scroll', onScroll, true); removeEventListener('resize', onResize);
    if (back !== false && b.isConnected) b.focus({ preventScroll: true });
  };
  const pick = i => {
    const it = opts[i]; if (!it || it.o.disabled) return;
    close();
    let sel = s;
    if (!sel.isConnected && sel.id) { const r = document.getElementById(sel.id); if (r && r.tagName === 'SELECT') sel = r; } // redrawn while the menu was open
    if (!sel.isConnected) return;
    const o = sel === s ? it.o : [...sel.options].find(x => x.value === it.o.value);
    if (!o || o.selected) return;
    o.selected = true;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const onScroll = e => { if (!phone && !ov.contains(e.target)) close(false); };
  const onResize = () => { if (!phone) close(false); };
  document.addEventListener('scroll', onScroll, true); addEventListener('resize', onResize);
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('[data-selx]')) { close(); return; }
    const o = e.target.closest('.selo'); if (o && !o.classList.contains('dis')) pick(+o.dataset.i);
  });
  ov.addEventListener('keydown', e => {
    e.stopPropagation();
    const l = enabled(), i = l.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); if (q && qIn) { qIn.value = ''; q = ''; draw(); qIn.focus(); } else close(); }
    else if (e.key === 'Tab') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const n = l[i < 0 ? 0 : Math.min(l.length - 1, i + 1)]; if (n) n.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0 && qIn) qIn.focus(); else if (l[Math.max(0, i - 1)]) l[Math.max(0, i - 1)].focus(); }
    else if (e.key === 'Home' && i >= 0) { e.preventDefault(); l[0].focus(); }
    else if (e.key === 'End' && i >= 0) { e.preventDefault(); l[l.length - 1].focus(); }
    else if (e.key === 'Enter' && document.activeElement === qIn) { e.preventDefault(); if (l.length) pick(+l[0].dataset.i); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement !== qIn) {
      if (qIn) { qIn.focus(); return; } // the letter goes into the search box
      const k = pkNorm(e.key), from = i + 1, all = [...l.slice(from), ...l.slice(0, from)], hit = all.find(x => pkNorm(x.textContent).startsWith(k));
      if (hit) { e.preventDefault(); hit.focus(); }
    }
  });
  if (qIn) qIn.addEventListener('input', () => { q = qIn.value.trim(); draw(); place(); });
  const cur = list.querySelector('.selo[aria-selected="true"]') || enabled()[0];
  if (cur) list.scrollTop = Math.max(0, cur.offsetTop - (list.clientHeight - cur.offsetHeight) / 2);
  if (qIn && !phone) qIn.focus(); else if (cur) cur.focus({ preventScroll: true }); else box.focus();
}

function confirmSheet(title, text, buttons, back) {
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><p>' + esc(text) + '</p><div class="btns"><button type="button" class="btn" data-x>Cancel</button>' +
    buttons.map((b, i) => '<button type="button" class="btn ' + (b.cls || '') + '" data-i="' + i + '">' + esc(b.label) + '</button>').join('') + '</div>', sh => {
    sh.querySelector('.btns').addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const fn = buttons[+b.dataset.i].fn; onCloseFn = null; closeSheet(); fn();
    });
  }, { onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}
let menuFirst = null; // items to put first in the next menu (the page's ⋯ menu adds “Customize page”)
function menuSheet(title, items, back) {
  if (menuFirst) { items = [...menuFirst, ...items]; menuFirst = null; }
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><div class="menu">' +
    items.map((it, i) => '<button type="button" data-i="' + i + '" class="' + (it[2] || '') + '">' + esc(it[0]) + '</button>').join('') +
    '</div><div class="btns"><button type="button" class="btn" data-x>Close</button></div>', sh => {
    sh.querySelector('.menu').addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const it = items[+b.dataset.i]; onCloseFn = null; closeSheet(); it[1]();
    });
  }, { onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}

/* ---------- timers ---------- */
const runPatch = {}, runSaveT = {};
const runView = t => ({ ...t, ...(runPatch[t.id] || {}) });
const runName = t => { const k = t.k ? S.tasks.get(t.k) || S.done.get(t.k) : null; return k ? k.title : nodeName(t.a) || 'The timer'; };
// Starting a timer shows a message with Cancel, for a timer started by mistake: it goes away without saving any
// time, and a timer it stopped runs again as if nothing happened.
function startTimer(a, k) {
  if (!guard()) return;
  const t0 = now(), stopped = [];
  if (S.settings.stop !== false) for (const t of runList()) { const x = stopTimer(t.id, t0); if (x) stopped.push(x); }
  const id = T.uid('t');
  Store.putTimer({ id, a: a || null, k: k || null, s: t0, c: '', t: [] });
  const me = S.running.get(id);
  toast('“' + (me ? runName(me) : 'Timer') + '” started' + (stopped.length ? ', “' + runName(stopped[0].t) + '” stopped.' : '.'), 'Cancel', () => {
    if (S.running.get(id)) { clearTimeout(runSaveT[id]); delete runPatch[id]; Store.delTimer(id); }
    for (const x of stopped) { Store.delSession(x.sid); if (!S.running.has(x.t.id)) Store.putTimer(x.t); }
    toast(stopped.length ? 'Cancelled. “' + runName(stopped[0].t) + '” is running again.' : 'Cancelled. No time was saved.');
  });
}
function stopTimer(id, at, rid) {
  const raw = S.running.get(id); if (!raw) return null;
  clearTimeout(runSaveT[id]);
  const t = runView(raw); delete runPatch[id];
  const task = t.k ? (S.tasks.get(t.k) || S.done.get(t.k)) : null;
  const sid = rid || T.uid('r');
  const no = t.was && t.was.no && ![...S.sessions.values()].some(r => r.no === t.was.no) ? { no: t.was.no } : {}; // a continued record keeps its number
  Store.putSession({ id: sid, ...no, a: t.a, k: t.k, kt: task ? task.title : (t.was && t.was.kt) || '', s: t.s, e: Math.max(at ?? now(), t.s), c: t.c, t: t.t });
  Store.delTimer(id);
  return { sid, t };
}
/* ---------- Continue and Repeat (2.27), as in Simple Time Tracker ----------
   Continue: the record goes, and its timer runs again from the record's own start.
   Repeat: the record stays, and a new timer starts now with the same activity or task, comment and tags. */
function resumeRecord(rid, v, how) {
  if (!guard()) return false;
  const r = S.sessions.get(rid); if (!r) return false;
  const K = 'k' in v ? v.k || null : r.k || null; // it may have been given another task, or none
  const t0 = now(), cont = how === 'continue', name = runName({ a: v.a, k: K });
  if (cont && v.s > t0) { toast('This record starts later than now, so it can’t be continued.'); return false; }
  if (runList().some(t => (t.k || null) === K && (t.a || null) === (v.a || null))) { toast('“' + name + '” is already running. Stop it first.'); return false; }
  const stopped = [];
  if (S.settings.stop !== false) for (const t of runList()) { const x = stopTimer(t.id, t0); if (x) stopped.push(x); }
  const id = T.uid('t');
  Store.putTimer({ id, a: v.a || null, k: K, s: cont ? v.s : t0, c: v.c || '', t: v.t || [], ...(cont ? { was: r } : {}) });
  if (cont) Store.delSession(rid);
  toast('“' + name + '” ' + (cont ? 'continues from ' + (T.dayStart(v.s) === T.dayStart(t0) ? '' : shortDate(v.s) + ', ') + hm(v.s) : 'started') + (stopped.length ? '; “' + runName(stopped[0].t) + '” stopped.' : '.'), 'Undo', () => {
    if (S.running.get(id)) { clearTimeout(runSaveT[id]); delete runPatch[id]; Store.delTimer(id); }
    if (cont && !S.sessions.has(rid)) Store.putSession(r);
    for (const x of stopped) { Store.delSession(x.sid); if (!S.running.has(x.t.id)) Store.putTimer(x.t); }
    toast('Undone. ' + (cont ? 'The record is back as it was.' : 'No time was saved.'));
  });
  return true;
}
// A running timer stops without saving any time (Undo brings it back, still counting from when it started).
function cancelTimer(id) {
  const raw = S.running.get(id); if (!raw) return;
  clearTimeout(runSaveT[id]);
  const t = runView(raw); delete runPatch[id];
  Store.delTimer(id);
  if (t.was && !S.sessions.has(t.was.id)) { // it continued a record: only the added time goes
    Store.putSession(t.was);
    toast('“' + runName(t) + '” cancelled. The record you continued is back as it was.', 'Undo', () => { if (!S.running.has(t.id)) { Store.delSession(t.was.id); Store.putTimer(t); } toast('The timer is running again.'); });
    return;
  }
  toast('“' + runName(t) + '” cancelled. No time was saved.', 'Undo', () => { if (!S.running.has(t.id)) Store.putTimer(t); toast('The timer is running again.'); });
}
function toggleActivity(aid) { if (!guard()) return; const r = runList().find(t => t.a === aid && !t.k); if (r) stopTimer(r.id); else startTimer(aid, null); }
function toggleTaskTimer(kid) {
  if (!guard()) return;
  const k = S.tasks.get(kid); if (!k) return;
  const r = runList().find(t => t.k === kid);
  if (r) stopTimer(r.id); else startTimer(k.a, kid);
}
function patchRun(id, patch) {
  runPatch[id] = { ...(runPatch[id] || {}), ...patch };
  clearTimeout(runSaveT[id]);
  runSaveT[id] = setTimeout(() => { const t = S.running.get(id); if (t) { Store.putTimer(runView(t)); delete runPatch[id]; } }, 700);
}

/* ---------- tasks ---------- */
const taskKids = () => T.childrenMap([...S.tasks.values()]);
function addTask(f) { // a new task starts today unless you say otherwise (or its due date is already past)
  if (!('ps' in f)) f = { ...f, ps: f.pe && f.pe < todayStr() ? '' : todayStr() };
  const sib = [...S.tasks.values()].filter(x => (x.parent || null) === (f.parent || null));
  return putTask({ id: T.uid('k'), created: now(), o: Math.max(-1, ...sib.map(x => x.o || 0)) + 1, ...f });
}
function tick(id, when) {
  if (!guard()) return;
  const k = S.tasks.get(id); if (!k) return;
  const ids = [id, ...T.descendants(id, taskKids())];
  const at = Number.isFinite(when) ? when : now();
  for (const x of ids) {
    const t = S.tasks.get(x); if (!t) continue;
    const r = runList().find(q => q.k === x); if (r) stopTimer(r.id, at > r.s ? at : now());
    Store.putDone({ ...t, done: at }); Store.delTask(x);
  }
  toast('Done: ' + k.title + (ids.length > 1 ? ' (and ' + plural(ids.length - 1, 'subtask') + ')' : ''), 'Undo', () => ids.forEach(untick));
}
function deleteDone(id) {
  const t = S.done.get(id); if (!t) return;
  const tid = toTrash('task', t.title, [['done', t]]);
  Store.delDone(id);
  trashToast(tid, '“' + t.title + '” moved to the Trash.');
}
function untick(id) {
  const t = S.done.get(id); if (!t) return;
  Store.delDone(id);
  putTask(withParents({ ...t, done: null }, parentsOf(t).filter(p => S.tasks.has(p))));
}
/* ---------- Trash (2.17): what you delete waits there until you restore it or delete it forever ---------- */
const TRASH_PUT = { nodes: 'putNode', tasks: 'putTask', done: 'putDone', notes: 'putNote', sessions: 'putSession', tags: 'putTag', dbs: 'putDb', entries: 'putEntry' };
const TRASH_ORDER = ['dbs', 'nodes', 'tags', 'tasks', 'done', 'notes', 'entries', 'sessions'];
let trashBag = null;
// items: [[kind, value]…]; refs: links other things had to what went, to give back on restore:
// { k, id, f: 'parents' | 'acts' | 'links' | 'tags' | 'props', add: ids to add back, drop: ids the deletion added, props: property definitions }
function toTrash(what, label, items, refs) {
  items = items.filter(x => x[1] && x[1].id);
  if (trashBag) { trashBag.items.push(...items); trashBag.refs.push(...(refs || [])); return null; }
  if (!items.length) return null;
  const t = T.trash({ id: T.uid('x'), at: now(), what, label: String(label || '').slice(0, 300), items: items.map(([k, v]) => ({ k, v: JSON.parse(JSON.stringify(v)) })), refs: refs || [] });
  Store.putTrash(t);
  return t.id;
}
// several deletions at once make one entry in the Trash
function trashMany(what, label, fn) {
  const bag = trashBag = { items: [], refs: [] };
  try { fn(); } finally { trashBag = null; }
  return toTrash(what, label, bag.items, bag.refs);
}
function trashToast(tid, msg) {
  if (tid) toast(msg || 'Moved to the Trash.', 'Undo', () => restoreTrash(tid, true));
  else if (msg) toast(msg);
}
const liveAny = id => S.nodes.has(id) || S.tasks.has(id) || S.done.has(id) || S.notes.has(id) || S.tags.has(id) || S.entries.has(id) || S.dbs.has(id);
const liveHas = (k, id) => k === 'tasks' || k === 'done' ? S.tasks.has(id) || S.done.has(id) : S[k].has(id);
function restoreTrash(id, quiet) {
  const t = S.trash.get(id); if (!t || !guard()) return false;
  for (const k of TRASH_ORDER) for (const i of t.items) if (i.k === k && !liveHas(k, i.v.id)) Store[TRASH_PUT[k]](i.v);
  const get = { parents: parentsOf, acts: actsOf, links: linksOf, tags: x => x.t || [] };
  const set = { parents: withParents, acts: withActs, links: withLinks, tags: (x, l) => ({ ...x, t: l }) };
  for (const r of t.refs) {
    const done = r.k === 'tasks' && !S.tasks.has(r.id) && S.done.has(r.id);
    const cur = done ? S.done.get(r.id) : S[r.k] && S[r.k].get(r.id);
    if (!cur) continue;
    const putFn = Store[done ? 'putDone' : TRASH_PUT[r.k]];
    if (r.f === 'props') {
      const have = new Set((cur.props || []).map(p => p.id)), add = (r.props || []).filter(p => !have.has(p.id));
      if (add.length) putFn({ ...cur, props: [...cur.props, ...add] });
      continue;
    }
    const drop = new Set(r.drop || []), was = get[r.f](cur);
    const l = [...new Set([...was.filter(x => !drop.has(x)), ...r.add.filter(liveAny)])];
    if (l.join() !== was.join()) putFn(set[r.f](cur, l));
  }
  Store.delTrash(id);
  if (!quiet) toast('Restored: ' + (t.label || 'it') + '.');
  else toast('Back where it was.');
  return true;
}
function forgetTrash(ids) { for (const id of ids) Store.delTrash(id); }

function deleteTask(id) {
  if (!S.tasks.has(id)) return null;
  const gone = new Set([id]);
  const kids = taskKids();
  let grew = true;
  while (grew) { // a subtask goes only if all its parent tasks go
    grew = false;
    for (const g of [...gone]) for (const c of kids.get(g) || []) if (!gone.has(c.id) && parentsOf(c).filter(p => S.tasks.has(p)).every(p => gone.has(p))) { gone.add(c.id); grew = true; }
  }
  const first = S.tasks.get(id), items = [...gone].map(x => ['tasks', S.tasks.get(x)]), refs = [];
  for (const x of gone) { const r = runList().find(q => q.k === x); if (r) stopTimer(r.id); Store.delTask(x); }
  for (const t of [...S.tasks.values()]) if (parentsOf(t).some(p => gone.has(p))) { refs.push({ k: 'tasks', id: t.id, f: 'parents', add: parentsOf(t).filter(p => gone.has(p)) }); putTask(withParents(t, parentsOf(t).filter(p => !gone.has(p)))); }
  for (const n of [...S.notes.values()]) if (linksOf(n).some(l => gone.has(l))) { refs.push({ k: 'notes', id: n.id, f: 'links', add: linksOf(n).filter(l => gone.has(l)) }); Store.putNote(withLinks(n, linksOf(n).filter(l => !gone.has(l)))); }
  return toTrash('task', (first ? first.title : 'A task') + (gone.size > 1 ? ' (with ' + plural(gone.size - 1, 'subtask') + ')' : ''), items, refs);
}
const taskTime = () => { const m = new Map(); for (const r of S.sessions.values()) if (r.k) m.set(r.k, (m.get(r.k) || 0) + r.e - r.s); return m; };

/* ---------- order ---------- */
// Every list keeps its own order, so an activity in two groups has a place in each, and dragging a row changes only
// its place in the list where it was dragged. Keys: a parent's id, '' for the top level, '#proj' and '#cat' for the
// Projects and Categories lists of the Groups tab.
const okey = (x, p) => T.orderKey(x, p);
// The Activities tab is one list of every activity. Until you reorder it, it follows the order of the groups.
const isActN = n => n && !isGroup(n);
function actList() {
  const kids = kidsMap(), rank = new Map(); let i = 0;
  const walk = (p, d) => { for (const x of kids.get(p) || []) { if (isActN(x) && !rank.has(x.id)) rank.set(x.id, i++); if (d < 60) walk(x.id, d + 1); } };
  walk('', 0);
  const k = x => x.ord && Number.isFinite(x.ord['#act']) ? x.ord['#act'] : (rank.get(x.id) ?? 1e9);
  return nodes().filter(isActN).sort((a, b) => k(a) - k(b) || (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9) || a.name.localeCompare(b.name));
}
const actAllSet = () => nodes().filter(isActN).every(x => x.ord && Number.isFinite(x.ord['#act']));
const byKey = p => (a, b) => okey(a, p) - okey(b, p) || String(a.name || a.title).localeCompare(String(b.name || b.title));
const hasAbove = (g, test) => [...T.ancestors(g.id, S.nodes)].some(x => { const y = S.nodes.get(x); return y && test(y) && !hiddenBy(y); });
const isCat = n => isGroup(n) && !isProject(n);
const projRoots = () => nodes().filter(g => isProject(g) && !hasAbove(g, isProject)).sort(byKey('#proj'));
const catRoots = () => nodes().filter(g => isCat(g) && !hasAbove(g, isCat)).sort(byKey('#cat'));
function listOf(kind, p) {
  if (kind === 'k') return taskKids().get(p) || [];
  if (p === '#proj') return projRoots();
  if (p === '#cat') return catRoots();
  if (p === '#act') return actList();
  return kidsMap().get(p) || [];
}
const placeKeys = (kind, y) => { const ps = parentsOf(y); const k = ps.length ? [...ps] : ['']; if (kind === 'n') k.push(isGroup(y) ? (isProject(y) ? '#proj' : '#cat') : '#act'); return k; };
// Something new in a list goes to its end; places in lists it left are forgotten.
function placed(kind, x) {
  if (!x || !x.id) return x;
  const old = kind === 'k' ? S.tasks.get(x.id) || S.done.get(x.id) : S.nodes.get(x.id);
  const had = new Set(old ? placeKeys(kind, old) : []);
  const ord = { ...(x.ord || {}) };
  let ch = false;
  for (const p of placeKeys(kind, x)) {
    if (had.has(p) || Number.isFinite(ord[p])) continue;
    if (p === '#act' && !nodes().filter(y => isActN(y) && y.id !== x.id).every(y => y.ord && Number.isFinite(y.ord['#act']))) continue; // the list still follows the groups
    const l = listOf(kind, p).filter(y => y.id !== x.id);
    ord[p] = l.length ? Math.max(...l.map(y => okey(y, p))) + 1 : 0; ch = true;
  }
  const ps = parentsOf(x);
  for (const p of Object.keys(ord)) if (p && p[0] !== '#' && p[0] !== '@' && !ps.includes(p)) { delete ord[p]; ch = true; }
  return ch ? { ...x, ord } : x;
}
const putNode = x => Store.putNode(placed('n', x));
const putTask = x => Store.putTask(placed('k', x));
// Put id between prevId and nextId (either can be missing) in list p.
// kinds of rows: n group or activity, k task, o note, e entry of a database
const KGET = { n: id => S.nodes.get(id), k: id => S.tasks.get(id) || S.done.get(id), o: id => S.notes.get(id), e: id => S.entries.get(id) };
const KPUT = { n: x => Store.putNode(x), k: x => (S.tasks.has(x.id) ? Store.putTask(x) : Store.putDone(x)), o: x => Store.putNote(x), e: x => Store.putEntry(x) };
// Lists with an order of their own (a page's tasks or notes, a database table) say here how to get all their rows.
const LISTS = {};
const ownOrder = (list, p, fallback) => { const rank = new Map(fallback.map((y, i) => [y.id, i])); const k = y => Number.isFinite((y.ord || {})[p]) ? y.ord[p] : rank.get(y.id) ?? 1e9; return [...list].sort((a, b) => k(a) - k(b) || (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0)); };
function reorder(kind, id, p, prevId, nextId, full) {
  const get = KGET[kind] || KGET.n, put = KPUT[kind] || KPUT.n;
  const me = get(id); if (!me) return;
  const prev = prevId ? get(prevId) : null, next = nextId ? get(nextId) : null;
  const set = (x, v) => put({ ...x, ord: { ...(x.ord || {}), [p]: v } });
  const kp = prev ? okey(prev, p) : 0, kn = next ? okey(next, p) : 0;
  const own = p === '#act' || p === '#db' || p[0] === '@', base = full || listOf(kind, p);
  const ready = !own || base.every(x => x.ord && Number.isFinite(x.ord[p])); // the first move in such a list numbers it all
  if (ready && (!prev || !next || kn - kp > 1e-6)) { set(me, prev && next ? (kp + kn) / 2 : prev ? kp + 1 : next ? kn - 1 : 0); return; }
  // two neighbours with the same place (lists from before 2.4): number the whole list again
  const list = base.filter(x => x.id !== id);
  let i = next ? list.findIndex(x => x.id === next.id) : -1;
  if (i < 0) { i = prev ? list.findIndex(x => x.id === prev.id) + 1 : 0; if (i <= 0 && prev) i = list.length; }
  list.splice(i, 0, me);
  list.forEach((x, n) => { if (!(x.ord && x.ord[p] === n)) set(x, n); });
}

/* ---------- dragging rows to reorder ---------- */
// Press and hold a row on a phone (or drag it with the mouse) to move it among the rows of the same list.
// Rows that can move carry data-k (n: group or activity, k: task), data-p (the list) and data-d (depth).
let drag = null, dpend = null, dragEndAt = 0, refocus = null;
function sibBlocks(row) { // the rows of row's list, each with the rows shown inside it
  // (in a table in groups, the group headers count as rows that stay put; calculations and buttons are passed over)
  const all = [...row.parentNode.children].filter(x => x.dataset.skip === undefined), d = +row.dataset.d;
  const ok = x => (x.dataset.id || x.dataset.gh !== undefined) && x.dataset.p !== undefined && +x.dataset.d >= d;
  let s = all.indexOf(row);
  while (s > 0 && ok(all[s - 1])) s--;
  const out = [];
  for (let j = s; j < all.length && ok(all[j]); j++) { const x = all[j]; if (+x.dataset.d === d) out.push([x]); else if (out.length) out[out.length - 1].push(x); }
  return out;
}
const dragOK = box => !box ? false : box.id === 'tree' ? !ui.asel && !$('find').value.trim() : box.id === 'gtree' ? !$('gfind').value.trim() : box.id === 'tlist' ? !ui.ksel
  : isDbBox(box) ? dbDragOK() : !!(box.classList && box.classList.contains('pgl'));
const fullOf = row => { const f = row && row.parentNode && LISTS[row.parentNode.id]; return f ? f(row.dataset.p) : undefined; };
const inGroups = row => !!row && row.parentNode && row.parentNode.dataset && row.parentNode.dataset.grouped !== undefined;
function rowMoves(row) { // the neighbours row would get one place up and one place down
  const bl = sibBlocks(row).map(b => b[0].dataset.id), i = bl.indexOf(row.dataset.id);
  return { up: i > 0 ? [bl[i - 2], bl[i - 1]] : null, down: i >= 0 && i < bl.length - 1 ? [bl[i + 1], bl[i + 2]] : null };
}
function moveRow(row, dir) {
  if (!row || row.dataset.p === undefined) return;
  if (isDbBox(row.parentNode)) { const bl = sibBlocks(row), i = bl.findIndex(b => b[0] === row), j = i + dir; if (i < 0 || j < 0 || j >= bl.length) return; const mine = bl[i]; if (dir < 0) for (const el of mine) bl[j][0].before(el); else { let at = bl[j][bl[j].length - 1]; for (const el of mine) { at.after(el); at = el; } } refocus = { box: row.parentNode.id, id: row.dataset.id, p: row.dataset.p }; dbRowDropped(row); render(); return; }
  const m = rowMoves(row)[dir < 0 ? 'up' : 'down']; if (!m) return;
  refocus = { box: row.parentNode.id, id: row.dataset.id, p: row.dataset.p };
  reorder(row.dataset.k, row.dataset.id, row.dataset.p, m[0], m[1], fullOf(row));
}
function dragStart(row, y0, y, touch) {
  const box = row.parentNode, blocks = sibBlocks(row), mine = blocks.find(b => b[0] === row);
  if (!mine || blocks.length < 2) return;
  const r0 = mine[0].getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'dragghost'; ghost.setAttribute('aria-hidden', 'true');
  for (const el of mine) ghost.append(el.cloneNode(true));
  const g = getComputedStyle(row).getPropertyValue('--g'); if (g) ghost.style.setProperty('--g', g);
  ghost.style.left = r0.left + 'px'; ghost.style.top = r0.top + 'px'; ghost.style.width = r0.width + 'px';
  document.body.append(ghost);
  for (const el of mine) el.classList.add('dragsrc');
  document.documentElement.classList.add('dragging');
  drag = { row, box, mine, others: blocks.filter(b => b !== mine), dy: y0 - r0.top, y, touch, ghost, before: blocks.map(b => b[0].dataset.id || '#').join(), raf: 0 };
  if (touch && navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* no vibration */ }
  dragLoop();
}
function dragLoop() {
  const d = drag; if (!d) return;
  const t = document.querySelector('.top').getBoundingClientRect();
  const top = (t.width < innerWidth / 2 ? 0 : Math.max(0, t.bottom)) + 48, bot = innerHeight - 48;
  const v = d.y < top ? -Math.min(20, (top - d.y) / 3 + 3) : d.y > bot ? Math.min(20, (d.y - bot) / 3 + 3) : 0;
  if (v) window.scrollBy(0, v);
  const gy = d.y - d.dy;
  d.ghost.style.top = gy + 'px';
  const cy = gy + d.ghost.offsetHeight / 2;
  let idx = 0;
  for (const b of d.others) { const a = b[0].getBoundingClientRect(), z = b[b.length - 1].getBoundingClientRect(); if ((a.top + z.bottom) / 2 < cy) idx++; }
  const ref = idx < d.others.length ? d.others[idx][0] : null;
  if (ref) { if (d.mine[d.mine.length - 1].nextElementSibling !== ref) for (const el of d.mine) ref.before(el); }
  else { const last = d.others[d.others.length - 1]; let at = last[last.length - 1]; if (at.nextElementSibling !== d.mine[0]) for (const el of d.mine) { at.after(el); at = el; } }
  d.raf = requestAnimationFrame(dragLoop);
}
function dragEnd(keep) {
  const d = drag; if (!d) return;
  drag = null; cancelAnimationFrame(d.raf); dragEndAt = Date.now();
  d.ghost.remove(); document.documentElement.classList.remove('dragging');
  for (const el of d.mine) el.classList.remove('dragsrc');
  if (keep && isDbBox(d.box)) { const order = sibBlocks(d.row).map(b => b[0]).map(x => x.dataset.id || '#').join(); if (order !== d.before) dbRowDropped(d.row); }
  else if (keep) {
    const order = sibBlocks(d.row).map(b => b[0]), i = order.indexOf(d.row);
    if (order.map(x => x.dataset.id).join() !== d.before) reorder(d.row.dataset.k, d.row.dataset.id, d.row.dataset.p, order[i - 1] && order[i - 1].dataset.id, order[i + 1] && order[i + 1].dataset.id, fullOf(d.row));
  }
  render();
}
const dcancel = () => { if (dpend) { clearTimeout(dpend.timer); dpend = null; } };
function dragWire(box) {
  const rowAt = e => { const r = e.target.closest('[data-p]'); return r && r.dataset.gh === undefined && box.contains(r) && !e.target.closest('[data-rz],.dbsel,[data-btn],.dbopen,#dbFill,[data-open]') && (r.parentNode === box || r.parentNode.classList.contains('pgl') || isDbBox(r.parentNode)) && (e.pointerType !== 'mouse' || r.parentNode.id !== 'dbRows' || !!e.target.closest('.dbgrip')) && dragOK(r.parentNode) && !e.target.closest('input,textarea,select,a,.dbin') ? r : null; };
  box.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || drag) return;
    const row = rowAt(e); if (row) dpend = { row, x: e.clientX, y: e.clientY };
  });
  box.addEventListener('touchstart', e => {
    dcancel(); if (drag || e.touches.length !== 1) return;
    const row = rowAt(e); if (!row) return;
    const t = e.touches[0];
    dpend = { row, x: t.clientX, y: t.clientY, touch: true };
    dpend.timer = setTimeout(() => { const p = dpend; dpend = null; if (p && p.row.isConnected) dragStart(p.row, p.y, p.y, true); }, 380);
  }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (drag && drag.touch) { e.preventDefault(); drag.y = e.touches[0].clientY; return; }
    if (dpend && dpend.touch) { const t = e.touches[0]; if (Math.hypot(t.clientX - dpend.x, t.clientY - dpend.y) > 10) dcancel(); }
  }, { passive: false });
  box.addEventListener('contextmenu', e => { if (drag || dpend) e.preventDefault(); });
  box.addEventListener('keydown', e => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const row = rowAt(e); if (!row) return;
    e.preventDefault(); moveRow(row, e.key === 'ArrowUp' ? -1 : 1);
  });
}
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  if (drag && !drag.touch) { drag.y = e.clientY; return; }
  if (dpend && !dpend.touch && Math.hypot(e.clientX - dpend.x, e.clientY - dpend.y) > 6) { const p = dpend; dpend = null; if (p.row.isConnected) dragStart(p.row, p.y, e.clientY, false); }
});
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (dpend && !dpend.touch) dpend = null; if (drag && !drag.touch) dragEnd(true); });
addEventListener('touchend', () => { dcancel(); if (drag && drag.touch) dragEnd(true); });
addEventListener('touchcancel', () => { dcancel(); if (drag && drag.touch) dragEnd(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && drag) { e.stopPropagation(); dragEnd(false); } }, true);
addEventListener('blur', () => { dcancel(); if (drag) dragEnd(false); });
// the click that ends a drag does nothing else
document.addEventListener('click', e => { if (drag || Date.now() - dragEndAt < 300) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------- copies ---------- */
// A copy goes right after the original in every list the original is in, with “(copy)” after its name.
// “With everything inside” also copies the groups, activities, open tasks and subtasks inside. Time is never copied.
const copyName = v => { const m = / \(copy(?: (\d+))?\)$/.exec(v); return m ? v.slice(0, m.index) + ' (copy ' + ((+m[1] || 1) + 1) + ')' : v + ' (copy)'; };
function afterOriginal(kind, id, orig) {
  for (const p of placeKeys(kind, orig)) {
    const l = listOf(kind, p), i = l.findIndex(x => x.id === orig.id);
    if (i < 0) continue;
    const next = l.slice(i + 1).find(x => x.id !== id);
    reorder(kind, id, p, orig.id, next ? next.id : null);
  }
}
const fresh = x => { const c = { ...x, created: now() }; delete c.no; return c; };
const mapOrd = (x, map, parents) => { // the copies keep the order the originals had among themselves
  const ord = {};
  for (const p of parents) ord[map.get(p)] = okey(x, p);
  return ord;
};
// copy the open tasks (and their subtasks) that belong to copied groups and activities; map: old → new node ids
function copyTasksOf(map, tmap) {
  const tk = taskKids();
  const add = t => { if (tmap.has(t.id)) return; tmap.set(t.id, T.uid('k')); for (const c of tk.get(t.id) || []) add(c); };
  for (const t of [...S.tasks.values()]) if (actsOf(t).some(x => map.has(x))) add(t);
  for (const [oid, nid] of tmap) {
    const t = S.tasks.get(oid); if (!t) continue;
    const ps = parentsOf(t).filter(p => tmap.has(p));
    const ord = mapOrd(t, tmap, ps);
    if (!ps.length) ord[''] = okey(t, '');
    putTask({ ...withActs(withParents(fresh(t), ps.map(p => tmap.get(p))), actsOf(t).map(x => map.get(x) || x).filter(x => S.nodes.has(x))), id: nid, ord });
  }
}
function copyDone(what, nodesMade, tasksMade) {
  toast(what, 'Undo', () => { for (const id of tasksMade) Store.delTask(id); for (const id of nodesMade) Store.delNode(id); toast('The copy is gone.'); });
}
function copyNode(id, deep) {
  const a = S.nodes.get(id); if (!a || !guard()) return null;
  const root = { ...fresh(a), id: T.uid(isGroup(a) ? 'g' : 'a'), name: copyName(a.name), ord: {}, arch: false, finished: null };
  if (isProject(a)) root.started = a.started ? todayStr() : '';
  putNode(root); afterOriginal('n', root.id, a);
  const map = new Map([[a.id, root.id]]), tmap = new Map();
  if (deep) {
    const desc = [...T.descendants(a.id, kidsMap())].map(x => S.nodes.get(x)).filter(Boolean);
    for (const x of desc) map.set(x.id, T.uid(isGroup(x) ? 'g' : 'a'));
    for (const x of desc) {
      const ps = parentsOf(x).filter(p => map.has(p));
      putNode({ ...withParents(fresh(x), ps.map(p => map.get(p))), id: map.get(x.id), ord: mapOrd(x, map, ps) });
    }
    copyTasksOf(map, tmap);
  }
  const g = [...map.keys()].filter(x => x !== a.id).map(x => S.nodes.get(x)).filter(Boolean);
  const bits = [plural(g.filter(x => isGroup(x)).length, 'group'), plural(g.filter(x => !isGroup(x)).length, 'activity', 'activities'), plural(tmap.size, 'open task')].filter(x => !/^0 /.test(x));
  copyDone('Duplicated: “' + root.name + '”' + (bits.length ? ', with ' + bits.join(', ') + ' inside.' : '.'), [...map.values()], [...tmap.values()]);
  return root.id;
}
function askCopyNode(id) {
  const a = S.nodes.get(id); if (!a) return;
  const inside = T.descendants(id, kidsMap()).size + [...S.tasks.values()].filter(t => actsOf(t).includes(id)).length;
  if (!inside) { copyNode(id, false); return; }
  menuSheet('Duplicate “' + a.name + '”', [['Just “' + a.name + '”', () => copyNode(id, false)], ['With everything inside (no time)', () => copyNode(id, true)]]);
}
// A duplicated task is a task you make today (2.37): a planned start already past becomes today, and a due date already past isn't kept.
// Dates to come stay. A finished task can be duplicated too: its copy is open.
function copyDates(t) {
  const td = todayStr(), c = { ...t, done: null };
  if (c.ps && c.ps < td) { c.ps = td; if (T.isHM(c.pst) && T.atHM(td, c.pst) < now()) c.pst = ''; }
  if (c.pe && c.pe < td) { c.pe = ''; c.pet = ''; }
  return c;
}
// “Hands (copy)”, then “Hands (copy 2)”, “Hands (copy 3)”…
const freeCopyName = v => { const used = new Set([...S.tasks.values()].map(x => x.title)); let n = copyName(v), i = 0; while (used.has(n) && i++ < 200) n = copyName(n); return n; };
const anyTask = id => S.tasks.get(id) || S.done.get(id);
function copyTask(id, deep, many) { // many: one of several, the message comes after the last
  const t = anyTask(id); if (!t || !guard()) return null;
  const tmap = new Map([[t.id, T.uid('k')]]), here = ui.view === 'page' && pg.id === t.id, open = S.tasks.has(id);
  if (deep) for (const d of T.descendants(t.id, taskKids())) if (S.tasks.has(d)) tmap.set(d, T.uid('k'));
  const nid = tmap.get(t.id), title = freeCopyName(t.title);
  putTask({ ...withParents(copyDates(fresh(t)), parentsOf(t).filter(p => S.tasks.has(p))), id: nid, title, ord: {}, ...(open ? {} : { o: Math.max(-1, ...[...S.tasks.values()].map(x => x.o || 0)) + 1 }) });
  if (open) afterOriginal('k', nid, t);
  for (const [oid, n] of tmap) {
    if (oid === t.id) continue;
    const x = S.tasks.get(oid), ps = parentsOf(x).filter(p => tmap.has(p));
    putTask({ ...withParents(copyDates(fresh(x)), ps.map(p => tmap.get(p))), id: n, ord: mapOrd(x, tmap, ps) });
  }
  if (many) return nid;
  if (here) { pageFlush(); openPage(nid); } // from its own page, the copy opens
  const hid = here || ui.view !== 'tasks' ? '' : tkHidden(S.tasks.get(nid));
  toast('Duplicated: “' + title + '”' + (tmap.size > 1 ? ', with ' + plural(tmap.size - 1, 'subtask') : '') + '.' + (hid ? ' ' + hid : ''), 'Undo', () => {
    if (ui.view === 'page' && tmap.size && [...tmap.values()].includes(pg.id)) pageBack();
    for (const x of tmap.values()) Store.delTask(x); toast('The copy is gone.');
  });
  if (!here && !hid) showRow(nid);
  return nid;
}
// a task that the filter or a hidden group of the Tasks tab doesn't show: why, in a few words
function tkHidden(t) {
  const tree = tkTree(), M = tgModel(tgBy()), ks = M.keysOf(t), hid = tgLayout(M).filter(g => g.keys.some(x => ks.includes(x)));
  return treeCount(tree) && !tkPass(t, tree) ? 'The filter hides it.' : hid.length && hid.every(g => g.hide) ? 'It’s in “' + hid[0].title + '”, which is hidden.' : '';
}
// brings a new row into view and lights it up for a moment
function showRow(id) {
  setTimeout(() => {
    const el = [...document.querySelectorAll('.task[data-id="' + CSS.escape(id) + '"]')].find(x => x.offsetParent); if (!el) return;
    el.scrollIntoView({ block: 'nearest' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
  }, 120);
}
function askCopyTask(id) {
  const t = anyTask(id); if (!t) return;
  const n = [...T.descendants(id, taskKids())].filter(x => S.tasks.has(x)).length;
  if (!n) { copyTask(id, false); return; }
  menuSheet('Duplicate “' + t.title + '”', [['Just this task', () => copyTask(id, false)], ['With its ' + plural(n, 'subtask'), () => copyTask(id, true)]]);
}
// several tasks at once, each with its subtasks (a subtask whose task is also chosen comes along with it)
function copyTasks(ids) {
  const kk = taskKids(), inside = new Set(); for (const id of ids) for (const d of T.descendants(id, kk)) inside.add(d);
  const tops = ids.filter(id => anyTask(id) && !inside.has(id)), before = new Set(S.tasks.keys()); if (!tops.length || !guard()) return;
  for (const id of tops) copyTask(id, true, true);
  const made = [...S.tasks.keys()].filter(id => !before.has(id));
  copyDone('Duplicated ' + plural(tops.length, 'task') + (made.length > tops.length ? ' with ' + plural(made.length - tops.length, 'subtask') : '') + '.', [], made);
  if (made.length) showRow(made[0]);
}
// a note: the copy opens, so you can change it right away (pictures are shared, not duplicated)
function drawNProps() {
  const box = $('nProps'); if (!box) return;
  const a = document.activeElement;
  if (a && box.contains(a) && a.matches('input,textarea')) return;
  const n = S.notes.get(box.dataset.id) || (noteDraft && noteDraft.id === box.dataset.id ? noteDraft : null);
  box.innerHTML = n ? customPropRows(n) : '';
}
function copyNote(id) {
  const n = S.notes.get(id); if (!n || !guard()) return;
  const c = { ...n, id: T.uid('n'), title: copyName(n.title || 'Untitled note'), created: now(), updated: now() };
  delete c.no;
  Store.putNote(c);
  openNote(c.id);
  toast('Duplicated: “' + c.title + '”.', 'Undo', () => { if ($('sheet').querySelector('#nEd') && S.notes.get(c.id)) { onCloseFn = null; closeSheet(); } Store.delNote(c.id); toast('The copy is gone.'); });
}

/* ---------- groups and activities ---------- */
function nextOrder(parent) { const sib = nodes().filter(x => (x.parent || null) === (parent || null)); return Math.max(-1, ...sib.map(x => x.o || 0)) + 1; }
function deleteNode(id, withSessions) {
  const a = S.nodes.get(id); if (!a) return null;
  const items = [['nodes', a]], refs = [];
  for (const c of nodes().filter(x => parentsOf(x).includes(id))) {
    const rest = parentsOf(c).filter(p => p !== id), np = rest.length ? rest : parentsOf(a).filter(p => p !== c.id);
    refs.push({ k: 'nodes', id: c.id, f: 'parents', add: [id], drop: np.filter(p => !parentsOf(c).includes(p)) });
    putNode(withParents(c, np));
  }
  for (const t of runList().filter(t => t.a === id)) { if (withSessions) Store.delTimer(t.id); else stopTimer(t.id); }
  if (withSessions) for (const r of [...S.sessions.values()]) if (r.a === id) { items.push(['sessions', r]); Store.delSession(r.id); }
  for (const k of [...S.tasks.values()]) if (actsOf(k).includes(id)) { refs.push({ k: 'tasks', id: k.id, f: 'acts', add: [id] }); putTask(withActs(k, actsOf(k).filter(x => x !== id))); }
  for (const n of [...S.notes.values()]) if (linksOf(n).includes(id)) { refs.push({ k: 'notes', id: n.id, f: 'links', add: [id] }); Store.putNote(withLinks(n, linksOf(n).filter(x => x !== id))); }
  Store.delNode(id);
  const ns = items.length - 1;
  return toTrash(isProject(a) ? 'project' : isGroup(a) ? 'group' : 'activity', a.name + (ns ? ' (with ' + plural(ns, 'session') + ')' : ''), items, refs);
}
function askDeleteNode(id) {
  const a = S.nodes.get(id); if (!a) return;
  const n = [...S.sessions.values()].filter(r => r.a === id).length;
  const subs = nodes().filter(x => parentsOf(x).includes(id)).length;
  const subTxt = subs ? ' What’s inside it (' + subs + ') moves up one level.' : '';
  const back = () => showDetails(id), gone = '“' + a.name + '” moved to the Trash.';
  if (n) confirmSheet('Delete “' + a.name + '”?', 'It has ' + plural(n, 'session') + '; they go to the Trash with it. Archiving hides it and keeps its history.' + subTxt,
    [{ label: 'Delete with its sessions', cls: 'warn', fn: () => trashToast(deleteNode(id, true), gone) }, { label: 'Archive instead', cls: 'pri', fn: () => putNode({ ...a, arch: true }) }], back);
  else confirmSheet('Delete “' + a.name + '”?', 'It goes to the Trash, where you can restore it.' + subTxt, [{ label: 'Delete', cls: 'warn', fn: () => trashToast(deleteNode(id, false), gone) }], back);
}

/* ---------- icon picker: Emoji and Icons tabs, by category, with search ---------- */
// Which names the icon font really has: a drawn icon is exactly 1em wide, a missing one shows as wider text.
let msAvail = null, msProm = null;
function msCheck() {
  if (msProm) return msProm;
  msProm = (async () => {
    try {
      if (!document.fonts || !document.fonts.load) return null;
      const f = await document.fonts.load('24px "Material Symbols Rounded"', 'home');
      if (!f.length) return null;
      const names = [...new Set(((window.ICONS || {}).icons || []).flatMap(c => c[1]))];
      const box = document.createElement('div');
      box.setAttribute('aria-hidden', 'true');
      box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap';
      box.innerHTML = names.map(n => '<span class="msm">' + n + '</span>').join('');
      document.body.append(box);
      const ok = new Set();
      [...box.children].forEach((x, i) => { const w = x.getBoundingClientRect().width; if (w > 16 && w < 32) ok.add(names[i]); });
      box.remove();
      return ok.size > 50 ? ok : null;
    } catch (e) { return null; }
  })().then(v => { msAvail = v; if (!v) msProm = null; return v; });
  return msProm;
}
function pickIcon(current, color) {
  return new Promise(resolve => {
    const IC = window.ICONS || { emoji: [], icons: [] };
    let tab = current ? (/^m[is]:/.test(current) ? 'icons' : 'emoji') : (ui.iconTab || 'emoji');
    let col = T.safeColor(color), done = false;
    const back = document.activeElement;
    const ov = document.createElement('div');
    ov.className = 'dtp icp';
    ov.innerHTML = '<div class="dtpbox icbox" role="dialog" aria-modal="true" tabindex="-1" aria-label="Choose an icon">' +
      '<div class="dtptabs" role="tablist"><button type="button" role="tab" data-itab="emoji">Emoji</button><button type="button" role="tab" data-itab="icons">Icons</button></div>' +
      '<div class="ichead"><input type="search" class="icq" placeholder="Search" aria-label="Search"><button type="button" class="btn sm" data-irm>Remove</button></div>' +
      '<div class="iccol" hidden><span>Colour</span>' + T.PALETTE.map(c => '<button type="button" data-ic="' + c + '" style="background:' + c + '" aria-label="Colour ' + c + '"></button>').join('') + '</div>' +
      '<div class="iccats"></div><div class="iclist"></div>' +
      '<div class="btns"><button type="button" class="btn" data-dx>Cancel</button></div></div>';
    document.body.append(ov);
    const qIn = ov.querySelector('.icq'), cats = ov.querySelector('.iccats'), list = ov.querySelector('.iclist');
    const onEsc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); } };
    const finish = v => {
      if (done) return; done = true; document.removeEventListener('keydown', onEsc, true); ov.remove();
      if (document.fonts) document.fonts.removeEventListener('loadingdone', reCheck);
      if (v && v.icon) { ui.recentIcons = [v.icon, ...(ui.recentIcons || []).filter(x => x !== v.icon)].slice(0, 24); saveUI(); }
      if (back && back.isConnected && back.focus) back.focus();
      resolve(v);
    };
    document.addEventListener('keydown', onEsc, true);
    const btn = (val, inner, title) => '<button type="button" data-icon="' + esc(val) + '" title="' + esc(title) + '" aria-label="' + esc(title) + '" aria-pressed="' + (val === current) + '">' + inner + '</button>';
    const emojiBtn = ([e, kw]) => btn(e, e, kw || e);
    const iconBtn = v => { const k = v.slice(0, 2), n = v.slice(3); return btn(v, '<span class="' + k + '" aria-hidden="true">' + esc(n) + '</span><span class="mif" aria-hidden="true">' + esc(n[0].toUpperCase()) + '</span>', n.replace(/_/g, ' ')); };
    const draw = () => {
      for (const b of ov.querySelectorAll('[data-itab]')) b.setAttribute('aria-selected', String(b.dataset.itab === tab));
      ov.querySelector('.iccol').hidden = tab !== 'icons';
      for (const b of ov.querySelectorAll('[data-ic]')) b.setAttribute('aria-pressed', String(b.dataset.ic === col));
      list.style.setProperty('--icc', col);
      const t = qIn.value.trim().toLowerCase();
      const sections = [];
      const recent = (ui.recentIcons || []).filter(v => tab === 'icons' ? /^m[is]:/.test(v) : !/^m[is]:/.test(v));
      if (tab === 'emoji') {
        if (!t && recent.length) sections.push(['Recent', recent.map(e => { const f = IC.emoji.flatMap(c => c[1]).find(x => x[0] === e); return emojiBtn(f || [e, '']); })]);
        for (const [c, items] of IC.emoji) { const m = t ? items.filter(([e, kw]) => kw.includes(t) || c.toLowerCase().includes(t)) : items; if (m.length) sections.push([c, m.map(emojiBtn)]); }
      } else {
        if (!t && recent.length) sections.push(['Recent', recent.map(iconBtn)]);
        for (const [c, all] of IC.icons) {
          const items = msAvail ? all.filter(n => msAvail.has(n)) : all;
          const m = t ? items.filter(n => n.replace(/_/g, ' ').includes(t) || c.toLowerCase().includes(t)) : items;
          if (m.length) sections.push([c, m.map(n => iconBtn('ms:' + n))]);
        }
      }
      cats.hidden = !!t;
      cats.innerHTML = sections.map(([c], i) => '<button type="button" class="btn sm" data-jump="' + i + '">' + esc(c) + '</button>').join('');
      list.innerHTML = (tab === 'icons' ? '<p class="icwait">The icon pictures are still downloading (they need an internet connection the first time), so each one shows its first letter for now. They appear by themselves once downloaded. Emoji work right away.</p>' : '') +
        (sections.length ? sections.map(([c, b], i) => '<h4 data-sec="' + i + '">' + esc(c) + '</h4><div class="icgrid">' + b.join('') + '</div>').join('')
        : '<p class="empty">Nothing matches “' + esc(t) + '”.' + (tab === 'emoji' ? ' Try the Icons tab, or type an emoji in the box under the icon.' : ' Try the Emoji tab.') + '</p>');
      list.scrollTop = 0;
    };
    qIn.addEventListener('input', draw);
    const reCheck = () => { if (!msAvail) msCheck().then(v => { if (v && !done && tab === 'icons') draw(); }); };
    reCheck();
    if (document.fonts) document.fonts.addEventListener('loadingdone', reCheck);
    ov.addEventListener('click', e => {
      if (e.target === ov) return finish(null);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.itab) { tab = b.dataset.itab; ui.iconTab = tab; saveUI(); draw(); }
      else if (b.dataset.jump != null) { // the category's title goes to the top of the list (its icons start right under it)
        const h = list.querySelector('[data-sec="' + b.dataset.jump + '"]'), g = h && h.nextElementSibling;
        if (g) list.scrollTop = Math.max(0, g.offsetTop - h.offsetHeight);
      }
      else if (b.dataset.ic) { col = b.dataset.ic; draw(); }
      else if (b.dataset.icon) finish({ icon: b.dataset.icon, color: col });
      else if (b.hasAttribute('data-irm')) finish({ icon: '', color: col });
      else if (b.hasAttribute('data-dx')) finish(null);
    });
    draw();
    ov.querySelector('.icbox').focus();
  });
}

/* ---------- dialogs: groups and activities ---------- */
function chooseNew(parentId) {
  const p = parentId ? S.nodes.get(parentId) : null;
  const items = [];
  if (!p || isGroup(p)) items.push(['A category (a permanent group)', () => editNode(null, { kind: 'group', nature: 'category', parent: parentId })]);
  if (!p || isGroup(p)) items.push(['A project (a group with dates)', () => editNode(null, { kind: 'group', nature: 'project', parent: parentId })]);
  items.push([p && !isGroup(p) ? 'A sub-activity' : 'An activity', () => editNode(null, { kind: 'activity', parent: parentId })]);
  menuSheet(p ? 'Add inside “' + p.name + '”' : 'Add', items);
}

function editNode(id, preset) {
  if (!guard()) return;
  const a = id ? S.nodes.get(id) : null;
  const cur = a ? { ...a } : T.node({ id: 'new', name: '', created: now(), color: T.PALETTE[(S.nodes.size * 5) % T.PALETTE.length], ...preset,
    started: preset && preset.nature === 'project' ? todayStr() : '' });
  const group = cur.kind === 'group';
  const ex = new Set();
  if (a) { ex.add(a.id); for (const d of T.descendants(a.id, kidsMap())) ex.add(d); }
  let iconVal = cur.icon || '';
  const iconText = /^m[is]:/.test(iconVal) ? '' : iconVal;
  const word = !group ? 'activity' : cur.nature === 'project' ? 'project' : 'category';
  openSheet('<h3 id="sheetTitle">' + (a ? 'Edit ' : 'New ') + word + (a && a.no ? ' ' + idNo(a) : '') + '</h3><form novalidate>' +
    '<label class="f">Name<input type="text" id="fName" maxlength="200" value="' + esc(a ? cur.name : '') + '" autofocus></label>' +
    (group ? '<div class="f">This group is a<div class="radio"><label><input type="radio" name="nat" value="category"' + (cur.nature !== 'project' ? ' checked' : '') + '> Category</label>' +
      '<label><input type="radio" name="nat" value="project"' + (cur.nature === 'project' ? ' checked' : '') + '> Project</label></div></div>' : '') +
    '<div class="f"><span>Parent</span><div class="multi" id="fParents"></div></div>' +
    (group ? '<p class="hint" id="fCatHint">A category is permanent, so it has no dates.</p>' : '') +
    '<div id="fPlan"><div class="two"><label class="f">Planned start' + dateBox('id="fPs"', cur.ps, 'planned start') + '</label>' +
    '<label class="f">Planned end' + dateBox('id="fPe"', cur.pe, 'planned end') + '</label></div></div>' +
    (group ? '<div id="fProj"><div class="two"><label class="f">Started on' + dateBox('id="fSt"', cur.started, 'start date') + '</label>' +
      '<label class="f">Finished on' + dateBox('id="fFin"', cur.finished ? T.dayKey(cur.finished) : '', 'finish date') + '</label></div>' +
      '<p class="hint">A project stays in your history when it’s finished, with when it started and ended.</p></div>' : '') +
    '<div class="f">Icon<span class="iconrow"><button type="button" class="icbtn" id="fIconBtn" aria-label="Choose an icon"><span id="fPrev"></span></button>' +
      '<button type="button" class="btn sm" id="fIconPick">Choose an icon</button>' +
      '<input type="text" id="fIcon" maxlength="60" value="' + esc(iconText) + '" placeholder="or type an emoji" aria-label="Icon: type an emoji or an icon name"></span></div>' +
    '<div class="f">Colour<span class="iconrow"><input type="color" id="fColor" value="' + T.safeColor(cur.color) + '" aria-label="Pick any colour"><span class="sw" id="fSw">' +
    T.PALETTE.map(c => '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="Colour ' + c + '"></button>').join('') + '</span></span></div>' +
    '<p class="err" id="fErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">' + (a ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    const prev = () => {
      q('#fPrev').innerHTML = ico({ kind: cur.kind, name: q('#fName').value || '?', icon: iconVal, color: q('#fColor').value });
      for (const b of q('#fSw').children) b.setAttribute('aria-pressed', String(b.dataset.c === q('#fColor').value.toLowerCase()));
    };
    const projVis = () => {
      if (!group) return;
      const proj = (sh.querySelector('input[name=nat]:checked') || {}).value === 'project';
      q('#fProj').hidden = !proj; q('#fPlan').hidden = !proj; q('#fCatHint').hidden = proj;
      q('#sheetTitle').innerHTML = (a ? 'Edit ' : 'New ') + (proj ? 'project' : 'category') + (a && a.no ? ' ' + idNo(a) : '');
    };
    prev(); projVis();
    const parents = multiPick(q('#fParents'), parentsOf(cur).filter(x => S.nodes.has(x) && !ex.has(x)), nodeLabel,
      { title: 'Parent', types: group ? ['category', 'project'] : ['category', 'project', 'activity'], exclude: ex },
      'No parent: it’s at the top');
    for (const s of ['#fName', '#fColor']) q(s).addEventListener('input', prev);
    q('#fIcon').addEventListener('input', () => { iconVal = iconValue(q('#fIcon').value); prev(); });
    const choose = async () => {
      const r = await pickIcon(iconVal, q('#fColor').value);
      if (!r || !sh.isConnected) return;
      iconVal = r.icon;
      q('#fIcon').value = /^m[is]:/.test(r.icon) ? '' : r.icon;
      if (r.color) q('#fColor').value = r.color;
      prev();
    };
    q('#fIconBtn').addEventListener('click', choose);
    q('#fIconPick').addEventListener('click', choose);
    sh.querySelectorAll('input[name=nat]').forEach(r => r.addEventListener('change', () => { projVis(); if (r.value === 'project' && r.checked && !q('#fSt').value) { q('#fSt').value = todayStr(); dclSync(q('#fSt')); } }));
    q('#fSw').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; q('#fColor').value = b.dataset.c; prev(); });
    q('form').addEventListener('submit', e => {
      e.preventDefault();
      const name = q('#fName').value.trim();
      const err = m => { q('#fErr').textContent = m; q('#fErr').hidden = false; };
      if (!name) { err('Give it a name.'); q('#fName').focus(); return; }
      const parent = parents[0] || null;
      const nature = group ? ((sh.querySelector('input[name=nat]:checked') || {}).value || 'category') : '';
      const dated = !group || nature === 'project'; // categories have no dates
      const ps = dated ? q('#fPs').value : '', pe = dated ? q('#fPe').value : '';
      if (ps && pe && pe < ps) return err('The planned end is before the planned start.');
      const fin = group && nature === 'project' ? q('#fFin').value : '';
      const n = { ...withParents(cur, parents), id: a ? a.id : T.uid(group ? 'g' : 'a'), name, nature, ps, pe,
        started: group && nature === 'project' ? q('#fSt').value : '',
        finished: fin ? (a && a.finished && T.dayKey(a.finished) === fin ? a.finished : T.dateMs(fin) + 12 * 3600000) : null,
        icon: iconVal, color: T.safeColor(q('#fColor').value),
        o: a && (a.parent || null) === parent ? a.o : nextOrder(parent) };
      for (const x of parents) ui.open[x] = true;
      onCloseFn = null; closeSheet();
      putNode(n);
      if (!a) toast((group ? (nature === 'project' ? 'Project' : 'Category') : 'Activity') + ' added: ' + name);
    });
  });
}

function nodeMenu(id, row) {
  const a = S.nodes.get(id); if (!a) return;
  const mv = row && row.dataset.p !== undefined && dragOK(row.parentNode) ? rowMoves(row) : null, kind = row && row.dataset.k, p = row && row.dataset.p;
  const items = [];
  if (!isGroup(a)) items.push([runList().some(t => t.a === id && !t.k) ? 'Stop the timer' : 'Start the timer', () => toggleActivity(id)]);
  if (!(ui.view === 'page' && pg.id === id)) items.unshift(['Open page', () => openPage(id)]);
  items.push(['Add a task', () => newTask({ a: id })]);
  items.push(['Add to a sprint', () => spAddItem(id)]);
  items.push(['Add inside…', () => chooseNew(id)]);
  if (isGroup(a)) items.push(['Choose its activities', () => chooseActivities(id)], ['Choose its tasks', () => chooseTasks(id)]);
  items.push(['Add a note', () => openNote(null, { link: id })]);
  items.push(['Edit', () => editNode(id)]);
  items.push(['Duplicate', () => askCopyNode(id)]);
  if (isProject(a)) items.push([a.finished ? 'Reopen the project' : 'Mark the project as finished', () => putNode({ ...a, finished: a.finished ? null : now() })]);
  if (mv && mv.up) items.push(['Move up', () => reorder(kind, id, p, mv.up[0], mv.up[1])]);
  if (mv && mv.down) items.push(['Move down', () => reorder(kind, id, p, mv.down[0], mv.down[1])]);
  items.push([a.arch ? 'Unarchive' : 'Archive', () => putNode({ ...a, arch: !a.arch })]);
  items.push(['Delete', () => askDeleteNode(id), 'warn']);
  menuSheet(a.name, items);
}

function planLine(n) {
  const bits = [];
  if ((n.ps || n.pe) && (!isGroup(n) || isProject(n))) bits.push('Planned ' + (n.ps ? T.fmtDate(n.ps) : '…') + ' → ' + (n.pe ? T.fmtDate(n.pe) : '…'));
  if (isProject(n)) {
    if (n.finished) {
      bits.push('Finished ' + new Date(n.finished).toLocaleDateString());
      if (n.started) bits.push('took ' + plural(Math.max(1, Math.round((T.dayStart(n.finished) - T.dateMs(n.started)) / T.DAY) + 1), 'day'));
    } else if (n.started) bits.push('Started ' + T.fmtDate(n.started));
    if (n.pe && !n.finished && T.dateMs(n.pe) < T.dayStart(now())) bits.push('past its planned end');
  }
  return bits.join(' · ');
}

/* ---------- choosing a category's or project's activities and tasks ---------- */
function pickSheet(title, hint, items, chosen, onSave, back) {
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><p class="hint">' + esc(hint) + '</p>' +
    (items.length > 5 ? '<input type="search" class="pkq" placeholder="Find" aria-label="Find in the list">' : '') +
    (items.length > 1 ? '<div class="pkall"><button type="button" class="btn sm" data-pk="1">Select all</button><button type="button" class="btn sm" data-pk="0">Deselect all</button></div>' : '') +
    '<div class="pklist">' + items.map(it => '<label class="pk" style="--d:' + Math.min(it.depth || 0, 6) + '" data-q="' + esc((it.label + ' ' + (it.sub || '')).toLowerCase()) + '">' +
      '<input type="checkbox" value="' + esc(it.id) + '"' + (chosen.has(it.id) ? ' checked' : '') + '>' + (it.icon || '') +
      '<span><b>' + esc(it.label) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span></label>').join('') + '</div>' +
    (items.length ? '' : '<p class="empty">Nothing to choose from yet.</p>') +
    '<p class="hint" id="pkCount" aria-live="polite"></p>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="pkSave">Save</button></div>', sh => {
    const count = () => { sh.querySelector('#pkCount').textContent = sh.querySelectorAll('.pk input:checked').length + ' chosen'; };
    count();
    sh.querySelector('.pklist').addEventListener('change', count);
    const all = sh.querySelector('.pkall');
    if (all) all.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return; for (const l of sh.querySelectorAll('.pk')) if (!l.hidden) l.querySelector('input').checked = b.dataset.pk === '1'; count(); });
    const fq = sh.querySelector('.pkq');
    if (fq) fq.addEventListener('input', () => { const t = fq.value.trim().toLowerCase(); for (const l of sh.querySelectorAll('.pk')) l.hidden = !!t && !l.dataset.q.includes(t); });
    sh.querySelector('#pkSave').addEventListener('click', () => {
      const set = new Set([...sh.querySelectorAll('.pk input:checked')].map(x => x.value));
      onCloseFn = null; closeSheet(); onSave(set); if (back) back();
    });
  }, { noFocus: true, onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}
function chooseActivities(gid, back) {
  const g = S.nodes.get(gid); if (!g || !isGroup(g)) return;
  const acts = nodes().filter(a => !isGroup(a)).sort((a, b) => path(a.id).join('/').localeCompare(path(b.id).join('/')));
  const items = acts.map(a => { const ps = parentsOf(a).filter(x => S.nodes.has(x)); return { id: a.id, label: a.name, icon: ico(a, true), sub: (ps.length ? 'In ' + ps.map(x => path(x).join(' › ')).join(' · ') : 'Not in a group') + (a.arch ? ' · archived' : '') }; });
  const was = new Set(acts.filter(a => insideOf(a.id, gid)).map(a => a.id));
  pickSheet('Activities of ' + g.name, 'Tick the activities whose parent is this ' + (isProject(g) ? 'project' : 'category') + '. An activity can have several parents: ticking adds this one, unticking takes away this one only. Its children move with it.', items, was, now => {
    const before = [];
    const willIn = id => now.has(id);
    for (const a of acts) {
      const ps = parentsOf(a), viaAct = ps.some(x => { const p = S.nodes.get(x); return p && !isGroup(p) && willIn(p.id); });
      if (!was.has(a.id) && willIn(a.id)) { if (viaAct) continue; before.push({ ...a }); putNode(withParents(a, [...ps, gid])); }
      else if (was.has(a.id) && !willIn(a.id)) { if (!ps.includes(gid)) continue; before.push({ ...a }); putNode(withParents(a, ps.filter(x => x !== gid))); }
    }
    if (before.length) toast(plural(before.length, 'activity', 'activities') + ' changed.', 'Undo', () => { for (const a of before) putNode(a); toast('Moves undone.'); });
  }, back);
}
function chooseTasks(gid, back) {
  const g = S.nodes.get(gid); if (!g || !isGroup(g)) return;
  const kids = taskKids(), out = [];
  const walk = (p, d) => { for (const t of kids.get(p) || []) { out.push([t, d]); walk(t.id, d + 1); } };
  walk('', 0);
  const linked = t => actsOf(t).some(x => x === gid || insideOf(x, gid));
  const items = out.map(([t, d]) => ({ id: t.id, label: t.title, depth: d, sub: (actsOf(t).length ? 'In ' + actsOf(t).map(nodeLabel).join(' · ') : 'No parent') + (t.timed ? ' · ⏱ timed' : '') }));
  const was = new Set(out.filter(([t]) => linked(t)).map(([t]) => t.id));
  pickSheet('Tasks of ' + g.name, 'Tick the tasks whose parent is this ' + (isProject(g) ? 'project' : 'category') + '. A task can have several parents: ticking adds this one, unticking takes away this one (and what’s under it).', items, was, now => {
    const before = [];
    for (const [t] of out) {
      if (!was.has(t.id) && now.has(t.id)) { before.push({ ...t }); putTask(withActs(t, [...actsOf(t), gid])); }
      else if (was.has(t.id) && !now.has(t.id)) { before.push({ ...t }); putTask(withActs(t, actsOf(t).filter(x => x !== gid && !insideOf(x, gid)))); }
    }
    if (before.length) toast(plural(before.length, 'task') + ' changed.', 'Undo', () => { for (const t of before) putTask(t); toast('Changes undone.'); });
  }, back);
}

function showDetails(id) { openPage(id); }
function showDetailsSheet(id) {
  const a = S.nodes.get(id); if (!a) return;
  openSheet(detailsHTML(id), sh => {
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-do]'); if (!b) return;
      const d = b.dataset.do, x = b.dataset.id;
      const back = () => showDetails(id);
      if (d === 'timer') toggleActivity(id);
      else if (d === 'edit') editNode(id);
      else if (d === 'finish') { const n = S.nodes.get(id); putNode({ ...n, finished: n.finished ? null : now() }); }
      else if (d === 'addtask') { onCloseFn = null; closeSheet(); newTask({ a: id }); }
      else if (d === 'addnote') openNote(null, { link: id }, back);
      else if (d === 'note') openNote(x, null, back);
      else if (d === 'tick') tick(x);
      else if (d === 'play') toggleTaskTimer(x);
      else if (d === 'tmenu') { onCloseFn = null; closeSheet(); taskMenu(x); }
      else if (d === 'task') editTask(x, null, back);
      else if (d === 'menu') nodeMenu(id);
      else if (d === 'pickacts') chooseActivities(id, back);
      else if (d === 'picktasks') chooseTasks(id, back);
      else if (d === 'actgo') toggleActivity(x);
    });
  }, { noFocus: true });
  detailsId = id;
}
function groupActs(gid, kids) {
  const run = new Set(runList().filter(t => !t.k).map(t => t.a));
  const list = [...T.descendants(gid, kids)].map(x => S.nodes.get(x)).filter(a => a && !isGroup(a) && !a.arch)
    .sort((a, b) => path(a.id).join('/').localeCompare(path(b.id).join('/')));
  if (!list.length) return '<p class="hint">No activities in it yet.</p>';
  return list.map(a => { const sub = chainTo(a.id, gid);
    return '<button type="button" class="nlink dact" data-do="actgo" data-id="' + esc(a.id) + '">' + ico(a, true) + '<span><b>' + esc(a.name) + listNo(a) + '</b>' + (sub.length ? '<small>' + esc(sub.join(' › ')) + '</small>' : '') + '</span>' +
      '<span class="go' + (run.has(a.id) ? ' on' : '') + '">' + (run.has(a.id) ? '■ Stop' : '▶ Start') + '</span></button>'; }).join('');
}
function detailsHTML(id) {
  const a = S.nodes.get(id);
  const kids = kidsMap();
  const ids = new Set([id, ...T.descendants(id, kids)]);
  const n = now();
  const ses = [...S.sessions.values()].concat(runList().map(t => ({ a: t.a, s: t.s, e: n })));
  const sum = from => { let t = 0; for (const r of ses) if (sesActs(r).some(x => ids.has(x))) { const s = Math.max(r.s, from), e = Math.min(r.e, n); if (e > s) t += e - s; } return t; };
  const doneN = [...S.done.values()].filter(t => actsOf(t).some(x => ids.has(x))).length;
  const open = [...S.tasks.values()].filter(t => actsOf(t).some(x => ids.has(x)));
  const notes = [...S.notes.values()].filter(x => linksOf(x).includes(id)).sort((x, y) => y.updated - x.updated);
  const p = parentsOf(a).filter(x => S.nodes.has(x)).map(x => path(x).join(' › '));
  const kind = isProject(a) ? '<span class="badge proj">Project</span>' + (a.finished ? ' <span class="badge fin">Finished</span>' : '') : isGroup(a) ? '<span class="badge">Category</span>' : '<span class="badge">Activity</span>';
  const running = runList().some(t => t.a === id && !t.k);
  const tt = taskTime();
  return '<div style="display:flex;gap:12px;align-items:center;margin-bottom:8px">' + ico(a) + '<div><h3 id="sheetTitle" style="margin:0">' + esc(a.name) + (a.no ? ' ' + idNo(a) : '') + '</h3>' +
    '<div class="hint" style="margin:2px 0 0">' + kind + (p.length ? ' in ' + esc(p.join(' · ')) : '') + (a.arch ? ' · archived' : '') + '</div></div></div>' +
    (planLine(a) ? '<p class="hint">' + esc(planLine(a)) + '</p>' : '') +
    '<div class="stats"><div><b>' + T.fmtDur(sum(0)) + '</b><small>all time</small></div><div><b>' + T.fmtDur(sum(T.weekStart(n))) + '</b><small>this week</small></div>' +
    '<div><b>' + doneN + '</b><small>tasks done</small></div></div>' +
    '<div class="btns" style="justify-content:flex-start;margin-top:0">' + (isGroup(a) ? '' : '<button type="button" class="btn ' + (running ? 'hot' : 'pri') + '" data-do="timer">' + (running ? 'Stop the timer' : 'Start the timer') + '</button>') +
    (isProject(a) ? '<button type="button" class="btn" data-do="finish">' + (a.finished ? 'Reopen' : 'Mark as finished') + '</button>' : '') +
    '<button type="button" class="btn" data-do="edit">Edit</button><button type="button" class="btn" data-do="menu" aria-label="More options">' + dotsSVG + '</button></div>' +
    (isGroup(a) ? '<div class="dsec">Activities <button type="button" class="btn sm" data-do="pickacts">Choose activities</button></div>' + groupActs(id, kids) : '') +
    '<div class="dsec">Tasks <span class="dbtns">' + (isGroup(a) ? '<button type="button" class="btn sm" data-do="picktasks">Choose tasks</button>' : '') + '<button type="button" class="btn sm" data-do="addtask">Add a task</button></span></div>' +
    (open.length ? open.sort(byKey('')).map(t => taskRow(t, 0, tt, false, true)).join('') : '<p class="hint">No open tasks.</p>') +
    '<div class="dsec">Notes <button type="button" class="btn sm" data-do="addnote">Add a note</button></div>' +
    (notes.length ? notes.map(x => '<button type="button" class="nlink" data-do="note" data-id="' + esc(x.id) + '"><b>' + esc(x.title || 'Untitled note') + '</b><small>' + esc(T.notePreview(x.body, 90)) + '</small></button>').join('') : '<p class="hint">No notes linked here yet.</p>') +
    '<div class="btns"><button type="button" class="btn" data-x>Close</button></div>';
}

/* ---------- a new task opens its page (2.33) ----------
   The task exists right away, with its planned start today; if you leave without writing anything, it isn't kept. */
let freshTask = null; // { id, snap: how it was made, tab: made from the Tasks tab }
const taskSnap = t => JSON.stringify([t.title, actsOf(t), parentsOf(t), t.ps, t.pst, t.pe, t.pet, !!t.timed, t.note, t.props, t.layout]);
function newTask(preset, fromDb) {
  if (!guard()) return;
  const tab = ui.view === 'tasks', prev = freshTask, t = addTask({ title: '', timed: !!ui.qTimed, ...(preset || {}) });
  if (prev) { pageFlush(); freshLeft(); }
  ui.fresh = freshTask = { id: t.id, snap: taskSnap(S.tasks.get(t.id)), tab }; saveUINow(); // remembered, in case the app is closed on it
  openItem(S.tasks.get(t.id), fromDb);
  draw(); // now, so its title is there to type in (and the phone opens its keyboard)
  const ti = $('pgTitle'); if (ti && pg.id === t.id) ti.focus();
}
function freshLeft(quiet) {
  const f = freshTask; freshTask = null; if (ui.fresh) { delete ui.fresh; saveUI(); }
  const t = f && S.tasks.get(f.id); if (!t) return;
  const used = [...S.sessions.values(), ...runList()].some(r => r.k === t.id) || [...S.tasks.values(), ...S.done.values()].some(x => parentsOf(x).includes(t.id)) || [...S.notes.values()].some(n => parentIds(n).includes(t.id));
  if (!used && taskSnap(t) === f.snap) { Store.delTask(t.id); if (!quiet) toast('Nothing was written, so the new task wasn’t kept.'); return; }
  if (!f.tab || quiet) return;
  // kept, but not in what the Tasks tab shows now: say so
  const tree = tkTree(), M = tgModel(tgBy()), ks = M.keysOf(t), hid = tgLayout(M).filter(g => g.keys.some(x => ks.includes(x)));
  if (treeCount(tree) && !tkPass(t, tree)) toast('Added. The filter hides it.', 'Clear the filter', () => setTkTree({}));
  else if (hid.length && hid.every(g => g.hide)) toast('Added to “' + hid[0].title + '”, which is hidden.');
}
/* when each task was really started: its first time tracked, or that of a subtask */
let firstMemo = null;
function taskFirst() {
  if (firstMemo && firstMemo.gen === dbGen) return firstMemo.m;
  const m = new Map();
  for (const r of [...S.sessions.values(), ...S.running.values()]) {
    if (!r.k) continue; const q = [r.k], seen = new Set();
    while (q.length) { const id = q.pop(); if (seen.has(id)) continue; seen.add(id); if (!(m.get(id) <= r.s)) m.set(id, r.s); const t = S.tasks.get(id) || S.done.get(id); if (t) q.push(...parentsOf(t).filter(isTaskId)); }
  }
  firstMemo = { gen: dbGen, m }; return m;
}
const startedLate = t => T.startedLate(t, taskFirst().get(t.id));
const lateText = t => { const f = taskFirst().get(t.id), h = T.isHM(t.pst); return 'started late: ' + T.fmtWhen(T.dayKey(f), h ? T.fmtHM(f) : '') + ' instead of ' + T.fmtWhen(t.ps, t.pst); };

/* ---------- dialogs: tasks ---------- */
function editTask(id, preset, back) {
  if (!guard()) return;
  const k = id ? S.tasks.get(id) : null;
  if (id && !k) return;
  const cur = k ? { ...k } : T.task({ id: 'new', title: '', ...preset, timed: preset && 'timed' in preset ? preset.timed : !!ui.qTimed });
  const ex = new Set(); if (k) { ex.add(k.id); for (const d of T.descendants(k.id, taskKids())) ex.add(d); }
  openSheet('<h3 id="sheetTitle">' + (k ? 'Edit task' + (k.no ? ' ' + idNo(k) : '') : parentsOf(cur).length ? 'New subtask' : 'New task') + '</h3><form novalidate>' +
    '<label class="f">Task<input type="text" id="kTitle" maxlength="500" value="' + esc(cur.title === 'Untitled task' && !k ? '' : cur.title) + '" autofocus></label>' +
    '<div class="f"><span>Parent</span><div class="multi" id="kParent"></div></div>' +
    '<label class="chk" style="color:var(--ink);font-weight:600"><input type="checkbox" id="kTimed"' + (cur.timed ? ' checked' : '') + '> Measure time (gives the task a timer)</label>' +
    '<div class="two">' + planField('kPs', 'Planned start', cur.ps, cur.pst) + planField('kPe', 'Due', cur.pe, cur.pet) + '</div>' +
    '<label class="f">Details<textarea id="kNote" placeholder="Anything to remember about it"></textarea></label>' +
    '<label class="chk" style="color:var(--ink);font-weight:600"><input type="checkbox" id="kDone"> It’s done</label>' +
    '<div id="kDoneBox" hidden>' + dtField('kAt', 'Finished at') + '<p class="hint" style="margin-top:-4px">Saving ticks the task' + (k && T.descendants(k.id, taskKids()).size ? ' and its subtasks' : '') + ' at this time.</p></div>' +
    '<p class="err" id="kErr" hidden></p>' +
    '<div class="btns">' + (k ? '<button type="button" class="btn warn left" id="kDel">Delete</button><button type="button" class="btn" id="kSub">Add a subtask</button><button type="button" class="btn" id="kCopy">Duplicate</button>' : '') +
    '<button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">' + (k ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    q('#kNote').value = cur.note || '';
    const tps = parentsOf(cur).filter(x => isTaskId(x) && !ex.has(x)), inh = new Set(tps.flatMap(p => actsOf(S.tasks.get(p) || S.done.get(p))));
    const par = multiPick(q('#kParent'), [...actsOf(cur).filter(x => S.nodes.has(x) && !inh.has(x)), ...tps], itemLabel, { title: 'Parent', types: ['category', 'project', 'activity', 'task'], exclude: ex }, 'No parent (a loose task)');
    planWire(sh, 'kPs', 'Planned start'); planWire(sh, 'kPe', 'Due');
    const read = () => ({ ...withParentIds({ acts: [] }, par), title: q('#kTitle').value.trim(), timed: q('#kTimed').checked,
      ps: q('#kPs').value, pe: q('#kPe').value, pst: q('#kPs').value ? q('#kPsT').dataset.hm : '', pet: q('#kPe').value ? q('#kPeT').dataset.hm : '', note: q('#kNote').value });
    let at = now();
    const showAt = () => setDT(q('#kAt'), at);
    q('#kDone').addEventListener('change', () => { q('#kDoneBox').hidden = !q('#kDone').checked; if (q('#kDone').checked) { at = now(); showAt(); } });
    dtWire(q('#kAt'), 'Finished at', { get: () => at, set: v => { at = v; showAt(); }, show: showAt });
    q('#kDoneBox').addEventListener('click', ev => {
      const b = ev.target.closest('.qrow button'); if (!b) return;
      if (b.dataset.qm) at += (+b.dataset.qm) * 60000; else if (b.hasAttribute('data-qnow')) at = now();
      showAt();
    });
    if (k) {
      q('#kDel').addEventListener('click', () => {
        const n = T.descendants(k.id, taskKids()).size;
        confirmSheet('Delete “' + k.title + '”?', (n ? 'Its ' + plural(n, 'subtask') + ' go with it. ' : '') + 'It goes to the Trash; time already tracked on it stays in your history. To mark it as done instead, tick it.',
          [{ label: 'Delete', cls: 'warn', fn: () => trashToast(deleteTask(k.id), '“' + k.title + '” moved to the Trash.') }], back);
      });
      q('#kSub').addEventListener('click', () => { const v = read(); if (v.title) putTask({ ...k, ...v }); onCloseFn = null; closeSheet(); newTask({ parents: [k.id], parent: k.id, acts: v.acts, a: v.a, timed: v.timed }); });
      q('#kCopy').addEventListener('click', () => { // keeps what you changed here, then copies
        const v = read(); if (v.title) putTask({ ...k, ...v });
        onCloseFn = null; closeSheet(); askCopyTask(k.id);
      });
    }
    q('form').addEventListener('submit', e => {
      e.preventDefault();
      const v = read();
      if (!v.title) { q('#kErr').textContent = 'Write the task first.'; q('#kErr').hidden = false; return; }
      if (v.ps && v.pe && T.atHM(v.pe, v.pet, true) < T.atHM(v.ps, v.pst)) { q('#kErr').textContent = 'The due date is before the planned start.'; q('#kErr').hidden = false; return; }
      const done = q('#kDone').checked;
      if (done && at > now() + 60000) { q('#kErr').textContent = 'The finish time is in the future.'; q('#kErr').hidden = false; return; }
      onCloseFn = null; closeSheet();
      const saved = k ? putTask({ ...k, ...v }) : addTask(v);
      if (done && saved) tick(saved.id, at);
      if (back) back();
    });
  }, { onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}

// A date box with a × that clears it (2.26): phones show no other way to empty a date.
function dateBox(attrs, v, what) {
  return '<span class="dcl' + (v ? ' has' : '') + '"><input type="date" ' + attrs + ' value="' + esc(v || '') + '"><button type="button" class="dclx" data-dclear="' + esc(what) + '" aria-label="Clear the ' + esc(what) + '" title="Clear">×</button></span>';
}
const dclSync = inp => { const b = inp && inp.closest('.dcl'); if (b) b.classList.toggle('has', !!inp.value); };
for (const ev of ['input', 'change']) document.addEventListener(ev, e => { if (e.target.type === 'date') dclSync(e.target); }, true);
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-dclear]'); if (!b) return;
  e.preventDefault();
  const inp = b.parentElement.querySelector('input'); if (!inp || !inp.value) return;
  const x = b.closest('#pg') ? pageItem(pg.id) : null, was = x && { ps: x.ps || '', pe: x.pe || '', pst: x.pst || '', pet: x.pet || '' };
  inp.value = '';
  inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  // on a page it's saved right away, so offer a way back
  if (x) clearedToast(x, was, b.dataset.dclear);
});
function clearedToast(x, was, what) {
  const patch = isTaskItem(x) ? was : { ps: was.ps, pe: was.pe };
  toast(what[0].toUpperCase() + what.slice(1) + ' cleared.', 'Undo', () => { const y = anyItem(x.id); if (y) putAny(y, patch); });
}
// A planned date with an optional time: the date box, and a button that adds a time with the clock.
function planField(id, label, d, hm) {
  return '<div class="f"><span id="' + id + 'l">' + label + '</span><div class="dwt">' + dateBox('id="' + id + '" aria-labelledby="' + id + 'l"', d, label === 'Due' ? 'due date' : label.toLowerCase()) +
    '<span class="dwtt"><button type="button" class="btn sm dwtb" id="' + id + 'T" data-hm="' + esc(d && T.isHM(hm) ? hm : '') + '"></button>' +
    '<button type="button" class="dwtx" id="' + id + 'X" aria-label="Remove the time" title="Remove the time">×</button></span></div></div>';
}
function planWire(sh, id, label, onChange) {
  const inp = sh.querySelector('#' + id), tb = sh.querySelector('#' + id + 'T'), x = sh.querySelector('#' + id + 'X');
  const show = () => {
    if (!inp.value) tb.dataset.hm = '';
    const hm = tb.dataset.hm;
    tb.innerHTML = hm ? clockSVG + '<span>' + hm + '</span>' : '+ Time';
    tb.setAttribute('aria-label', hm ? label + ' time: ' + hm + '. Change it' : 'Add a time to the ' + label.toLowerCase());
    tb.classList.toggle('on', !!hm); x.hidden = !hm;
  };
  tb.addEventListener('click', async () => {
    const d = inp.value || todayStr();
    let ms = T.atHM(d, tb.dataset.hm);
    if (!tb.dataset.hm) { const n = new Date(now()); n.setMinutes(0, 0, 0); n.setHours(n.getHours() + 1); const [y, m, dd] = d.split('-').map(Number); ms = new Date(y, m - 1, dd, n.getHours(), 0).getTime(); }
    const v = await pickDateTime(ms, label, 'time', true);
    if (v == null || !inp.isConnected) return;
    inp.value = T.dayKey(v); tb.dataset.hm = T.fmtHM(v);
    inp.dispatchEvent(new Event('input', { bubbles: true })); show();
    if (onChange) onChange();
  });
  x.addEventListener('click', () => { tb.dataset.hm = ''; show(); tb.focus(); if (onChange) onChange(); });
  inp.addEventListener('input', show); inp.addEventListener('change', () => { show(); if (onChange) { onChange(); inp.blur(); } });
  show();
}

const tmoreBtn = t => '<button type="button" class="tmore" data-do="tmenu" data-id="' + esc(t.id) + '" aria-label="Options for “' + esc(t.title) + '”: duplicate, delete and more">' + dotsSVG + '</button>';
function taskRow(t, depth, tt, hasKids, noSel, p, partOf) {
  const run = runList().find(r => r.k === t.id);
  const first = taskFirst().get(t.id), st = T.dueStatus(t, now(), first);
  const meta = [];
  const ta = actsOf(t).filter(x => S.nodes.has(x)); if (ta.length) meta.push(esc(ta.map(x => path(x).join(' › ')).join(' · ')));
  if (partOf) meta.push('part of “' + esc(partOf) + '”');
  if (t.ps) { // when it starts; in red when that's late, like an overdue date
    const w = esc(T.fmtWhen(t.ps, t.pst));
    if (T.startedLate(t, first)) meta.push('<span class="late">' + esc(lateText(t)) + '</span>');
    else if (first) meta.push('started ' + esc(T.fmtDate(T.dayKey(first))));
    else if (t.ps >= todayStr()) meta.push('starts ' + w);
    else meta.push(st === 'overdue' && !t.pe ? '<span class="late">not started, planned ' + w + '</span>' : 'planned start ' + w);
  }
  if (t.pe) meta.push(st === 'overdue' ? '<span class="late">due ' + esc(T.fmtWhen(t.pe, t.pet)) + '</span>' : 'due ' + esc(T.fmtWhen(t.pe, t.pet)));
  const spent = (tt.get(t.id) || 0) + (run ? now() - run.s : 0);
  if (t.timed) meta.push('⏱ ' + (spent ? T.fmtDur(spent) : 'timed'));
  if (t.note) meta.push('has details');
  const closed = ui.tclosed[t.id], sel = ui.ksel && !noSel;
  return '<div class="task" style="--d:' + Math.min(depth, 6) + '" data-id="' + esc(t.id) + '"' + (p !== undefined ? ' data-k="k" data-p="' + esc(p) + '" data-d="' + depth + '"' : '') + (sel ? ' aria-selected="' + ui.ksel.has(t.id) + '"' : '') + '>' +
    (sel ? '<button type="button" class="tick ksel" data-do="ksel" data-id="' + esc(t.id) + '" aria-pressed="' + ui.ksel.has(t.id) + '" aria-label="Select “' + esc(t.title) + '”"><span class="box"></span></button>'
      : '<button type="button" class="tick" data-do="tick" data-id="' + esc(t.id) + '" aria-label="Mark “' + esc(t.title) + '” as done"><i></i></button>') +
    (hasKids ? '<button type="button" class="chev" data-do="tchev" data-id="' + esc(t.id) + '" aria-expanded="' + !closed + '" aria-label="Show subtasks">' + chevSVG + '</button>' : '') +
    '<button type="button" class="tb" data-do="' + (sel ? 'ksel' : 'task') + '" data-id="' + esc(t.id) + '"><span class="tt">' + esc(t.title) + listNo(t) + '</span>' + (meta.length ? '<span class="tm">' + meta.join(' · ') + '</span>' : '') + '</button>' +
    (t.timed && !sel ? '<button type="button" class="play' + (run ? ' on' : '') + '" data-do="play" data-id="' + esc(t.id) + '" data-run="' + (run ? esc(run.id) : '') + '">' + (run ? '■ ' + T.fmtClock(now() - run.s) : '▶ Start') + '</button>' : '') + (sel ? '' : tmoreBtn(t)) +
    '</div>';
}

/* ---------- dialogs: sessions, timers, tags ---------- */
function tagPicks(selected) {
  const tags = [...S.tags.values()].sort((a, b) => a.name.localeCompare(b.name));
  return '<div class="picks">' + tags.map(t => '<button type="button" data-tag="' + esc(t.id) + '" aria-pressed="' + selected.includes(t.id) + '" style="--c:' + T.safeColor(t.color) + '">' + esc(t.name) + '</button>').join('') +
    '<button type="button" data-newtag style="--c:var(--mut)">+ New tag</button></div>';
}
function bindPicks(box, get, set) {
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-tag]');
    if (b) { const id = b.dataset.tag; const cur = get(); const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]; set(next); b.setAttribute('aria-pressed', String(next.includes(id))); return; }
    if (e.target.closest('[data-newtag]')) {
      const row = box.querySelector('.newtag');
      if (row) { row.querySelector('input').focus(); return; }
      const div = document.createElement('div');
      div.className = 'newtag iconrow';
      div.innerHTML = '<input type="text" maxlength="80" placeholder="Tag name" aria-label="New tag name"><button type="button" class="btn sm pri">Add</button>';
      box.append(div);
      const inp = div.querySelector('input'); inp.focus();
      const add = () => {
        const v = inp.value.trim(); if (!v) return;
        const t = Store.putTag({ id: T.uid('tag'), name: v, color: T.PALETTE[(S.tags.size * 7) % T.PALETTE.length] });
        set([...get(), t.id]);
        const picks = box.querySelector('.picks'); picks.outerHTML = tagPicks(get()); div.remove();
      };
      div.querySelector('button').addEventListener('click', add);
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });
    }
  });
}

const DURS = [[15, '15m'], [30, '30m'], [45, '45m'], [60, '1h'], [90, '1h 30m'], [120, '2h']];
// A length for the duration field: "45m", "1h 30m", or with seconds when there are some.
function durText(ms) {
  const t = Math.round(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sec = t % 60;
  return [h ? h + 'h' : '', m ? m + 'm' : '', sec ? sec + 's' : ''].filter(Boolean).join(' ') || '0m';
}
/* ---------- date and time picker: Date and Time tabs, a clock dial or typed numbers, and seconds ---------- */
const kbdSVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 9h1.5M9.25 9h1.5M12.5 9H14M15.75 9h1.5M6 12h1.5M9.25 12h1.5M12.5 12H14M15.75 12h1.5M8 15.2h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const clockSVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3.2 2.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
// A field for a time of day (2.42): you write 235623 and it becomes 23:56:23; you can also paste "22:05:33" or "1 janv. 22:05:33".
// o.groups: 3 with seconds, 2 without. o.live(t): the time so far is whole. o.paste(w): a pasted time, maybe with its date.
const US_DATES = (() => { try { return new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric' }).formatToParts(new Date(2024, 0, 20)).find(x => x.type !== 'literal').type === 'month'; } catch (e) { return false; } })();
function timeField(i, o) {
  const n = o.groups || 3; // a tap selects it all, so you can write or copy at once; a double click selects just the hours, minutes or seconds
  i.addEventListener('focus', () => setTimeout(() => { if (document.activeElement === i) i.select(); }, 0));
  i.addEventListener('click', () => setTimeout(() => { if (document.activeElement === i && i.selectionStart === i.selectionEnd) i.select(); }, 0));
  i.addEventListener('input', e => {
    let v = i.value, c = i.selectionStart == null ? v.length : i.selectionStart; const del = /^delete/.test(e.inputType || '');
    if (del) { if (c === v.length && /:$/.test(v)) i.value = v.slice(0, -1); }
    else if (c >= v.length) { const x = T.maskTime(v, n); if (x !== v) i.value = x; }
    else if (/\d{3}/.test(v) && /\d/.test(v[c - 1] || '')) { // a digit written inside replaces the one that follows
      if (/\d/.test(v[c])) v = v.slice(0, c) + v.slice(c + 1);
      else { const g = v[c - 1]; v = v.slice(0, c - 1) + v.slice(c); v = v.slice(0, c) + g + v.slice(c + 1); c++; }
      i.value = v; i.setSelectionRange(c, c);
    }
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(i.value)) { const t = T.parseTime(i.value); if (t) { o.live(t); return; } }
    o.part();
  });
  i.addEventListener('paste', e => {
    const x = e.clipboardData ? e.clipboardData.getData('text') : '', k = T.parseWhen(x, o.base(), US_DATES); if (!x.trim()) return;
    e.preventDefault(); if (k) o.paste(k); else o.bad(x.trim());
  });
}
const copySVG = '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.500V6A2.500 2.500 0 0 0 13 3.500H6A2.500 2.500 0 0 0 3.500 6v7A2.500 2.500 0 0 0 6 15.500h2.500"/></svg>';
async function copyPlain(x) {
  try { await navigator.clipboard.writeText(x); } catch (e) { const i = document.createElement('textarea'); i.value = x; i.style.cssText = 'position:fixed;opacity:0'; document.body.append(i); i.select(); try { document.execCommand('copy'); } catch (er) { /* not possible here */ } i.remove(); }
}
function pickDateTime(ms, title, startTab, noSec) {
  return new Promise(resolve => {
    const d0 = new Date(ms);
    let y = d0.getFullYear(), mo = d0.getMonth(), day = d0.getDate(), h = d0.getHours(), mi = d0.getMinutes(), sec = d0.getSeconds();
    let tab = startTab || 'time', mode = 'h', kbd = !!ui.kbdTime, vy = y, vm = mo, done = false;
    const back = document.activeElement;
    const p2 = n => String(n).padStart(2, '0');
    const C = 130, R1 = 104, R2 = 66; let readKbd = () => true;
    const ov = document.createElement('div');
    ov.className = 'dtp';
    ov.innerHTML = '<div class="dtpbox" role="dialog" aria-modal="true" tabindex="-1" aria-label="' + esc(title) + '">' +
      '<div class="dtptabs" role="tablist"><button type="button" role="tab" data-tab="date">Date</button><button type="button" role="tab" data-tab="time">Time</button></div>' +
      '<div class="dtphead"></div><div class="dtpbody"></div>' +
      '<div class="dtpsec"><label class="f">Seconds<input type="number" inputmode="numeric" min="0" max="59" class="dsec"></label></div>' +
      '<div class="btns"><button type="button" class="btn" data-dx>Cancel</button><button type="button" class="btn pri" data-dok>OK</button></div></div>';
    document.body.append(ov);
    const head = ov.querySelector('.dtphead'), body = ov.querySelector('.dtpbody'), secIn = ov.querySelector('.dsec');
    secIn.value = sec;
    const onEsc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); } };
    const finish = v => { if (done) return; done = true; document.removeEventListener('keydown', onEsc, true); ov.remove(); if (back && back.isConnected && back.focus) back.focus(); resolve(v); };
    document.addEventListener('keydown', onEsc, true);
    const pos = (a, r) => [C + r * Math.sin(a * Math.PI / 180), C - r * Math.cos(a * Math.PI / 180)];
    const num = (v, label, a, r, ring) => { const [x, yy] = pos(a, r); return '<text x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" class="dn ' + ring + '" data-v="' + v + '" text-anchor="middle" dominant-baseline="central">' + label + '</text>'; };
    const headTime = () => {
      head.innerHTML = '<div class="dtptime"><button type="button" data-mode="h" aria-pressed="' + (mode === 'h' && !kbd) + '" aria-label="Hour ' + h + '">' + p2(h) + '</button><span>:</span>' +
        '<button type="button" data-mode="m" aria-pressed="' + (mode === 'm' && !kbd) + '" aria-label="Minute ' + mi + '">' + p2(mi) + '</button></div>';
    };
    const updDial = () => {
      const svg = body.querySelector('svg.dial'); if (!svg) return;
      let a, r, small = false;
      if (mode === 'h') { small = h === 0 || h > 12; a = (h % 12) * 30; r = small ? R2 : R1; } else { a = mi * 6; r = R1; }
      const [x, yy] = pos(a, r);
      const hand = svg.querySelector('.dhand'), knob = svg.querySelector('.dknob');
      hand.setAttribute('x2', x.toFixed(1)); hand.setAttribute('y2', yy.toFixed(1));
      knob.setAttribute('cx', x.toFixed(1)); knob.setAttribute('cy', yy.toFixed(1)); knob.setAttribute('r', small ? 17 : 20);
      const cur = mode === 'h' ? h : mi;
      for (const t of svg.querySelectorAll('.dn')) t.classList.toggle('sel', +t.dataset.v === cur);
      svg.setAttribute('aria-valuenow', cur); svg.setAttribute('aria-valuetext', (mode === 'h' ? 'Hour ' : 'Minute ') + cur);
      const hb = head.querySelectorAll('[data-mode]'); if (hb.length) { hb[0].textContent = p2(h); hb[1].textContent = p2(mi); }
    };
    const calHTML = () => {
      const lead = (new Date(vy, vm, 1).getDay() + 6) % 7, n = new Date(vy, vm + 1, 0).getDate(), td = new Date();
      const wk = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }));
      let cells = '';
      for (let i = 0; i < lead; i++) cells += '<span></span>';
      for (let dd = 1; dd <= n; dd++) {
        const isT = td.getFullYear() === vy && td.getMonth() === vm && td.getDate() === dd;
        cells += '<button type="button" data-day="' + dd + '" aria-pressed="' + (vy === y && vm === mo && dd === day) + '"' + (isT ? ' class="today"' : '') + '>' + dd + '</button>';
      }
      return '<div class="calnav"><button type="button" data-mon="-1" aria-label="Previous month">‹</button><b>' + esc(new Date(vy, vm, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) + '</b>' +
        '<button type="button" data-mon="1" aria-label="Next month">›</button></div><div class="calgrid">' + wk.map(w => '<span class="wk">' + esc(w) + '</span>').join('') + cells + '</div>' +
        '<div class="calq"><button type="button" class="btn sm" data-rel="0">Today</button><button type="button" class="btn sm" data-rel="-1">Yesterday</button></div>';
    };
    const draw = () => {
      for (const b of ov.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
      ov.querySelector('.dtpsec').hidden = tab !== 'time' || !!noSec || kbd; readKbd = () => true;
      if (tab === 'date') {
        head.innerHTML = '<div class="dtpdate">' + esc(new Date(y, mo, day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })) + '</div>';
        body.innerHTML = calHTML();
        return;
      }
      headTime();
      const tog = '<button type="button" class="dtog" data-kbd aria-label="' + (kbd ? 'Use the clock' : 'Type the time') + '" title="' + (kbd ? 'Use the clock' : 'Type the time') + '">' + (kbd ? clockSVG : kbdSVG) + '</button>';
      if (kbd) {
        const txt = () => p2(h) + ':' + p2(mi) + (noSec ? '' : ':' + p2(sec));
        body.innerHTML = '<div class="dkbd"><input type="text" inputmode="numeric" autocomplete="off" class="kt" maxlength="12" aria-label="' + (noSec ? 'Time: hours and minutes' : 'Time: hours, minutes, seconds') + '" value="' + txt() + '"></div><p class="dkmsg" aria-live="polite">' + (noSec ? '2356 becomes 23:56.' : '235623 becomes 23:56:23.') + '</p>' + tog;
        const kt = body.querySelector('.kt'), msg = body.querySelector('.dkmsg');
        const say = x => { msg.textContent = x; msg.classList.toggle('bad', !!x); };
        const to = t => { h = t.h; mi = t.m; sec = noSec ? 0 : t.s; secIn.value = sec; const hb = head.querySelectorAll('[data-mode]'); hb[0].textContent = p2(h); hb[1].textContent = p2(mi); };
        timeField(kt, { groups: noSec ? 2 : 3, base: () => new Date(y, mo, day).getTime(), live: t => { to(t); say(''); }, part: () => say(''),
          paste: k => { to(k.t); if (k.day != null) { const d = new Date(k.day); y = d.getFullYear(); mo = d.getMonth(); day = d.getDate(); vy = y; vm = mo; } kt.value = txt(); say(k.day != null ? '' : ''); if (k.day != null) { msg.textContent = 'Date: ' + new Date(y, mo, day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' }) + '.'; } },
          bad: x => say('“' + x.slice(0, 30) + '” isn’t a time.') });
        readKbd = () => { const t = T.parseTime(kt.value); if (!t) { say('Write a time like ' + (noSec ? '23:56' : '23:56:23') + '.'); kt.focus(); return false; } to(t); return true; };
        return;
      }
      let t = '';
      if (mode === 'h') for (let i = 0; i < 12; i++) { t += num(i === 0 ? 12 : i, i === 0 ? '12' : String(i), i * 30, R1, 'o'); t += num(i === 0 ? 0 : i + 12, i === 0 ? '00' : String(i + 12), i * 30, R2, 'i'); }
      else for (let i = 0; i < 12; i++) t += num(i * 5, p2(i * 5), i * 30, R1, 'o');
      body.innerHTML = '<svg class="dial" viewBox="0 0 260 260" role="slider" tabindex="0" aria-label="' + (mode === 'h' ? 'Hour' : 'Minute') + '" aria-valuemin="0" aria-valuemax="' + (mode === 'h' ? 23 : 59) + '">' +
        '<circle cx="130" cy="130" r="127" class="dbg"/><line class="dhand" x1="130" y1="130" x2="130" y2="130"/><circle class="dknob" r="20" cx="130" cy="130"/><circle cx="130" cy="130" r="4" class="dctr"/>' + t + '</svg>' + tog;
      const svg = body.querySelector('svg.dial');
      let drag = false;
      const pick = e => {
        const rc = svg.getBoundingClientRect(), k = 260 / rc.width;
        const dx = (e.clientX - rc.left) * k - C, dy = (e.clientY - rc.top) * k - C;
        const ang = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
        if (mode === 'h') { const i = Math.round(ang / 30) % 12, inner = Math.hypot(dx, dy) < (R1 + R2) / 2; h = inner ? (i === 0 ? 0 : i + 12) : (i === 0 ? 12 : i); }
        else mi = Math.round(ang / 6) % 60;
        updDial();
      };
      svg.addEventListener('pointerdown', e => { e.preventDefault(); drag = true; try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } pick(e); });
      svg.addEventListener('pointermove', e => { if (drag) pick(e); });
      const up = e => { if (!drag) return; drag = false; pick(e); if (mode === 'h') { mode = 'm'; draw(); } };
      svg.addEventListener('pointerup', up);
      svg.addEventListener('pointercancel', () => { drag = false; });
      svg.addEventListener('keydown', e => {
        const st = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
        if (st) { e.preventDefault(); if (mode === 'h') h = (h + st + 24) % 24; else mi = (mi + st + 60) % 60; updDial(); }
        else if (e.key === 'Enter' && mode === 'h') { e.preventDefault(); mode = 'm'; draw(); body.querySelector('svg.dial').focus(); }
      });
      updDial();
    };
    secIn.addEventListener('input', () => { const v = parseInt(secIn.value, 10); if (v >= 0 && v <= 59) sec = v; });
    ov.addEventListener('click', e => {
      if (e.target === ov) return finish(null);
      const b = e.target.closest('button'); if (!b) return;
      if (!b.hasAttribute('data-dx') && !readKbd()) return;
      if (b.dataset.tab) { tab = b.dataset.tab; vy = y; vm = mo; draw(); }
      else if (b.dataset.mon) { vm += +b.dataset.mon; if (vm < 0) { vm = 11; vy--; } else if (vm > 11) { vm = 0; vy++; } draw(); }
      else if (b.dataset.day) { y = vy; mo = vm; day = +b.dataset.day; tab = 'time'; draw(); }
      else if (b.dataset.rel != null) { const d = new Date(now() + (+b.dataset.rel) * T.DAY); y = d.getFullYear(); mo = d.getMonth(); day = d.getDate(); tab = 'time'; draw(); }
      else if (b.dataset.mode) { mode = b.dataset.mode; if (kbd) { kbd = false; ui.kbdTime = false; saveUI(); } draw(); }
      else if (b.hasAttribute('data-kbd')) { kbd = !kbd; ui.kbdTime = kbd; saveUI(); draw(); if (kbd) body.querySelector('.kt').focus(); }
      else if (b.hasAttribute('data-dok')) { const sv = parseInt(secIn.value, 10); sec = !noSec && sv >= 0 && sv <= 59 ? sv : 0; finish(new Date(y, mo, day, h, mi, sec).getTime()); }
      else if (b.hasAttribute('data-dx')) finish(null);
      if (!done && !ov.contains(document.activeElement)) ov.querySelector('.dtpbox').focus();
    });
    ov.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); ov.querySelector('[data-dok]').click(); return; }
      if (e.key === 'Tab') { // keep the keyboard inside the picker
        const f = [...ov.querySelectorAll('button,input,svg[tabindex]')].filter(x => !x.closest('[hidden]'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    draw();
    if (kbd && tab === 'time') ov.querySelector('.kt').focus(); else ov.querySelector('.dtpbox').focus();
  });
}

/* ---------- picking a day by touch: the app's own calendar, because Android's has no Clear (2.29) ---------- */
let lastPtr = '';
const ownCal = () => lastPtr === 'touch' || matchMedia('(pointer: coarse)').matches;
document.addEventListener('pointerdown', e => {
  lastPtr = e.pointerType;
  if (ownCal()) { const l = e.target.closest && e.target.closest('label'), i = e.target.type === 'date' ? e.target : l && l.control; if (i && i.type === 'date') i.readOnly = true; } // so the phone's own window never opens
}, true);
document.addEventListener('click', e => {
  const i = e.target; if (i.type !== 'date' || i.tagName !== 'INPUT' || i.disabled) return;
  if (!ownCal()) { i.readOnly = false; return; }
  e.preventDefault(); e.stopPropagation(); i.readOnly = true; pickDay(i);
}, true);
function pickDay(inp) {
  if (document.querySelector('.dtp.dayp')) return;
  const box = inp.closest('.dcl'), x = box && box.querySelector('.dclx'), clearable = inp.id !== 'tFrom' && inp.id !== 'tTo';
  const lab = inp.getAttribute('aria-labelledby'), what = inp.getAttribute('aria-label') || (lab && $(lab) ? $(lab).textContent : '') || (x ? x.dataset.dclear.replace(/^./, c => c.toUpperCase()) : '') || 'Date';
  const again = ['pg', 'fdd', 'part'].filter(k => inp.dataset[k] != null).map(k => '[data-' + k + '="' + CSS.escape(inp.dataset[k]) + '"]').join('');
  // the field may have been drawn again while the calendar was open
  const field = () => inp.isConnected ? inp : inp.id ? document.getElementById(inp.id) : again ? document.querySelector('input[type=date]' + again) : null;
  let v = T.dayKey(T.dateMs(inp.value)) === inp.value && inp.value ? inp.value : '', months = false, done = false;
  const d0 = new Date(v ? T.dateMs(v) : now()); let vy = d0.getFullYear(), vm = d0.getMonth();
  const ov = document.createElement('div'); ov.className = 'dtp dayp';
  ov.innerHTML = '<div class="dtpbox" role="dialog" aria-modal="true" tabindex="-1" aria-label="' + esc(what) + '"><div class="dtphead"></div><div class="dtpbody"></div>' +
    '<div class="btns">' + (clearable ? '<button type="button" class="btn dayclr" data-dclr' + (v ? '' : ' disabled') + '>Clear</button>' : '') + '<button type="button" class="btn" data-dx>Cancel</button><button type="button" class="btn pri" data-dok>OK</button></div></div>';
  document.body.append(ov);
  const draw = () => {
    ov.querySelector('.dtphead').innerHTML = '<div><small>' + esc(what) + '</small><div class="dtpdate">' + (v ? esc(new Date(T.dateMs(v)).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })) : 'No date') + '</div></div>';
    ov.querySelector('[data-dok]').disabled = !v;
    const nav = (l, t) => '<div class="calnav"><button type="button" data-mon="-1" aria-label="' + (months ? 'Previous year' : 'Previous month') + '">‹</button><button type="button" class="calttl" data-months aria-expanded="' + months + '" aria-label="' + esc(t) + '">' + esc(l) + ' <span aria-hidden="true">' + (months ? '▴' : '▾') + '</span></button><button type="button" data-mon="1" aria-label="' + (months ? 'Next year' : 'Next month') + '">›</button></div>';
    let g = '';
    if (months) {
      for (let m = 0; m < 12; m++) g += '<button type="button" data-m="' + m + '" aria-pressed="' + (m === vm) + '">' + esc(new Date(2024, m, 1).toLocaleDateString(undefined, { month: 'short' })) + '</button>';
      ov.querySelector('.dtpbody').innerHTML = nav(String(vy), 'Back to the days') + '<div class="calmon">' + g + '</div>'; return;
    }
    const lead = (new Date(vy, vm, 1).getDay() + 6) % 7, n = new Date(vy, vm + 1, 0).getDate(), td = todayStr();
    for (let i = 0; i < 7; i++) g += '<span class="wk">' + esc(new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' })) + '</span>';
    for (let i = 0; i < lead; i++) g += '<span></span>';
    for (let d = 1; d <= n; d++) { const k = T.dayKey(new Date(vy, vm, d).getTime()); g += '<button type="button" data-d="' + k + '" aria-pressed="' + (k === v) + '"' + (k === td ? ' class="today"' : '') + '>' + d + '</button>'; }
    ov.querySelector('.dtpbody').innerHTML = nav(new Date(vy, vm, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), 'Choose a month and a year') + '<div class="calgrid">' + g + '</div>' +
      '<div class="calq"><button type="button" class="btn sm" data-rel="0">Today</button><button type="button" class="btn sm" data-rel="1">Tomorrow</button><button type="button" class="btn sm" data-rel="7">In a week</button></div>';
  };
  let cw = null; try { if (window.CloseWatcher) { cw = new CloseWatcher(); cw.onclose = () => close(); } } catch (e) { cw = null; } // the phone's Back button closes the calendar
  const close = () => { if (done) return; done = true; document.removeEventListener('keydown', onEsc, true); ov.remove(); if (cw) { try { cw.destroy(); } catch (e) { /* already closed */ } } const f = field(); if (f) f.focus({ preventScroll: true }); };
  const onEsc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onEsc, true);
  const set = val => {
    const f = field(); close(); if (!f || f.value === val) return;
    const cx = !val && f.closest('.dcl') && f.closest('.dcl').querySelector('.dclx');
    if (cx) { cx.click(); return; } // the same as the × beside the date, with its Undo
    f.value = val; f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
  };
  ov.addEventListener('click', e => {
    e.stopPropagation(); if (e.target === ov) return close();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const step = +b.dataset.mon;
    if (step) { if (months) vy += step; else { const d = new Date(vy, vm + step, 1); vy = d.getFullYear(); vm = d.getMonth(); } draw(); }
    else if (b.hasAttribute('data-months')) { months = !months; draw(); }
    else if (b.dataset.m) { vm = +b.dataset.m; months = false; draw(); }
    else if (b.dataset.d) { v = b.dataset.d; draw(); }
    else if (b.dataset.rel) { const d = new Date(T.addDays(T.dayStart(now()), +b.dataset.rel)); v = T.dayKey(d.getTime()); vy = d.getFullYear(); vm = d.getMonth(); draw(); }
    else if (b.hasAttribute('data-dclr')) set('');
    else if (b.hasAttribute('data-dok')) set(v);
    else if (b.hasAttribute('data-dx')) close();
    if (!done && !ov.contains(document.activeElement)) ov.querySelector('.dtpbox').focus();
  });
  ov.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...ov.querySelectorAll('button:not(:disabled)')];
    if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === ov.querySelector('.dtpbox'))) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
  draw(); ov.querySelector('.dtpbox').focus();
}

// A start or end: the date (opens the calendar), the time you can write, copy or paste, the clock, and quick changes underneath.
const QUICK = [-30, -5, -1, 1, 5, 30];
const fmtHMS = ms => { const d = new Date(ms); return T.fmtHM(ms) + ':' + String(d.getSeconds()).padStart(2, '0'); };
const shortDate = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function dtField(id, label) {
  return '<div class="f dtf"><span id="' + id + 'l">' + label + '</span>' +
    '<div class="dtb" id="' + id + '" role="group" aria-labelledby="' + id + 'l"><button type="button" class="dd" title="Change the date"></button>' +
    '<input type="text" inputmode="numeric" class="tt" autocomplete="off" maxlength="12" placeholder="HH:MM:SS" enterkeyhint="done" aria-label="' + label + ': hours, minutes, seconds">' +
    '<span class="dtbs"><button type="button" class="dtcp" aria-label="Copy the time" title="Copy the time">' + copySVG + '</button><button type="button" class="dtck" aria-label="Choose with the clock" title="Choose with the clock">' + clockSVG + '</button></span></div>' +
    '<p class="dtmsg" id="' + id + 'M" aria-live="polite" hidden></p>' +
    '<div class="qrow" data-q="' + id + '">' + QUICK.map(m => '<button type="button" class="btn sm" data-qm="' + m + '" aria-label="' + Math.abs(m) + ' minute' + (Math.abs(m) > 1 ? 's' : '') + (m < 0 ? ' earlier' : ' later') + '">' + (m < 0 ? '−' : '+') + Math.abs(m) + '</button>').join('') +
    '<button type="button" class="btn sm" data-qnow>Now</button></div></div>';
}
function setDT(box, ms) { // ms null: not set yet
  const dd = box.querySelector('.dd'), i = box.querySelector('.tt'), no = ms == null;
  dd.textContent = no ? 'Not set' : shortDate(ms); dd.setAttribute('aria-label', no ? 'No date. Choose one' : 'Date: ' + shortDate(ms) + '. Change it');
  if (!box.dataset.typing) i.value = no ? '' : fmtHMS(ms);
  box.querySelector('.dtcp').disabled = no;
}
/* What you write in such a field. o.get(): the time now (or the one to begin with); o.set(ms): the new one; o.after(): for an
   end, its start. A time alone keeps the day, except where that can't be: later than now is the day before, and an end
   just before its start is after midnight. It then says that the date changed. */
function dtWire(box, title, o) {
  const i = box.querySelector('.tt'), m = box.nextElementSibling; let base = null;
  const say = (x, bad) => { m.hidden = !x; m.textContent = x || ''; m.classList.toggle('bad', !!bad); };
  const begin = () => { if (!box.dataset.typing) { box.dataset.typing = '1'; base = o.get(); } };
  const place = t => {
    const st = o.after ? o.after() : null, late = now() + 60000, same = st != null && base - st < T.DAY && base > st;
    let v = T.atTime(same || (st != null && base <= st) ? st : base, t);
    if (st != null && v <= st) { const nx = T.addDays(v, 1); if (nx - st <= T.DAY / 2 && nx <= late) v = nx; }
    if (v > late && T.dayStart(v) === T.dayStart(now())) v = T.addDays(v, -1);
    return v;
  };
  const put = (v, was) => { o.set(v); say(T.dayStart(v) !== T.dayStart(was) ? 'The date is now ' + shortDate(v).replace(/\.$/, '') + '.' : ''); };
  const end = () => { // leaving the field
    if (!box.dataset.typing) return; const t = T.parseTime(i.value), x = i.value.trim(); delete box.dataset.typing;
    if (t) put(place(t), base); else { o.show(); if (x) say('“' + x + '” isn’t a time, so nothing changed. Write it like 23:56:23.', true); }
  };
  timeField(i, { base: () => o.get(), live: t => { begin(); put(place(t), base); }, part: () => { begin(); say(''); },
    paste: k => { begin(); const was = base; delete box.dataset.typing; put(k.day != null ? T.atTime(k.day, k.t) : place(k.t), was); setTimeout(() => i.select(), 0); },
    bad: x => say('“' + x.slice(0, 40) + '” isn’t a time.', true) });
  i.addEventListener('blur', end);
  i.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); end(); if (matchMedia('(pointer:coarse)').matches) i.blur(); else i.select(); });
  const open = async tab => { const v = await pickDateTime(o.get(), title, tab); if (v == null || !box.isConnected) return; say(''); o.set(v); };
  box.querySelector('.dd').addEventListener('click', () => open('date'));
  box.querySelector('.dtck').addEventListener('click', () => open('time'));
  box.querySelector('.dtcp').addEventListener('click', () => { const x = fmtHMS(o.get()); copyPlain(x); toast('Copied ' + x + '.'); });
}

/* ---------- what a record is: an activity, a task, a project or a category (2.35) ---------- */
const REC_KINDS = [['activity', 'Activity'], ['task', 'Task'], ['project', 'Project'], ['category', 'Category']];
const REC_NAME = Object.fromEntries(REC_KINDS);
const nodeKind = n => !n ? 'activity' : isProject(n) ? 'project' : isGroup(n) ? 'category' : 'activity';
const recType = r => r.k ? 'task' : nodeKind(S.nodes.get(r.a));
const REC_CLS = { activity: 't-act', task: 't-task', project: 't-proj', category: 't-cat' };
const aName = k => (k === 'activity' ? 'an ' : 'a ') + k;
// the part of the record window that says what it is and its name; an item that doesn't exist yet is made when you save
const recWhatHTML = () => '<div class="f"><span id="rkL">What is it?</span><div class="lseg rkseg" role="group" aria-labelledby="rkL">' + REC_KINDS.map(([k, l]) => '<button type="button" data-rk="' + k + '">' + l + '</button>').join('') + '</div></div>' +
  '<div class="f rnf"><label for="sName">Name</label><div class="rnrow"><input type="text" id="sName" maxlength="300" autocomplete="off" enterkeyhint="done"><button type="button" class="btn" id="sPick">Choose…</button></div>' +
  '<div class="rsug" id="sSug"></div><p class="hint" id="sSay" aria-live="polite"></p></div>' +
  '<div class="f" id="sInF" hidden><span>Parent (optional)</span><div class="multi" id="sIn"></div></div>' +
  '<label class="chk" id="sDoneF" hidden><input type="checkbox" id="sDoneC"> This task is finished</label>';
function recWhat(sh, cur, changed) {
  const q = x => sh.querySelector(x), T0 = id => S.tasks.get(id) || S.done.get(id), nameOf = id => S.nodes.has(id) ? S.nodes.get(id).name : (T0(id) || {}).title || '';
  const was = { kind: recType(cur), id: cur.k || cur.a || null }; was.name = cur.k ? nameOf(cur.k) || cur.kt || 'A task' : was.id ? nameOf(was.id) || 'Deleted item' : '';
  let kind = was.kind, id = was.id, forced = false, typing = false, par = [];
  const pool = k => k === 'task' ? [...S.tasks.values()] : nodes().filter(n => nodeKind(n) === k && !n.arch);
  const label = x => x.title || x.name || '';
  const exact = t => { const n = pkNorm(t.trim()); if (!n || forced) return null; if (was.id && kind === was.kind && pkNorm(was.name) === n) return was.id; const x = pool(kind).find(y => pkNorm(label(y).trim()) === n); return x ? x.id : null; };
  const text = () => q('#sName').value.trim(), target = () => id || exact(text());
  const inside = i => { const x = S.nodes.get(i) || T0(i); if (!x) return ''; const p = S.nodes.has(i) ? parentsOf(x).filter(y => S.nodes.has(y)).map(y => path(y).join(' › ')) : [...parentsOf(x).filter(T0).map(y => T0(y).title), ...actsOf(x).filter(y => S.nodes.has(y)).map(y => path(y).join(' › '))]; return p.join(' · '); };
  const parPick = () => { par = multiPick(freshBox(), par.filter(x => parTypes().includes(isTaskId(x) ? 'task' : nodeKind(S.nodes.get(x)))), itemLabel, { title: 'Parent', types: parTypes() }, 'No parent'); };
  const parTypes = () => kind === 'task' ? ['category', 'project', 'activity', 'task'] : kind === 'activity' ? ['category', 'project', 'activity'] : ['category', 'project'];
  const freshBox = () => { const o = q('#sIn'), n = o.cloneNode(false); o.replaceWith(n); return n; };
  const draw = () => {
    for (const b of sh.querySelectorAll('[data-rk]')) b.setAttribute('aria-pressed', String(b.dataset.rk === kind));
    const t = text(), to = target(), made = !to && !!t, x = to && (S.nodes.get(to) || T0(to));
    q('#sName').placeholder = 'Write the name of the ' + kind;
    q('#sSay').innerHTML = to ? (x ? 'Goes with the ' + kind + ' “' + esc(label(x)) + '”' + (inside(to) ? ', in ' + esc(inside(to)) : '') + (S.done.has(to) ? ' (finished)' : '') + '.' : 'This ' + kind + ' was deleted; the record keeps its name.') + (!id && to !== was.id ? ' <button type="button" class="linkb" data-rnew>Make a new one instead</button>' : '')
      : made ? '<b>New:</b> ' + aName(kind) + ' named “' + esc(t) + '” is made when you ' + (cur.id ? 'save.' : 'start or add it.') : 'Write a name or choose one. If it doesn’t exist yet, it’s made for you.';
    q('#sInF').hidden = !made; q('#sDoneF').hidden = !(kind === 'task' && (made || S.tasks.has(to)));
    const n = pkNorm(t), sug = typing && n && !id ? pool(kind).filter(y => y.id !== to && pkNorm(label(y)).includes(n)).sort((a, b) => (pkNorm(label(a)).startsWith(n) ? 0 : 1) - (pkNorm(label(b)).startsWith(n) ? 0 : 1) || label(a).localeCompare(label(b))).slice(0, 5) : [];
    q('#sSug').innerHTML = sug.map(y => '<button type="button" data-rs="' + esc(y.id) + '">' + (S.nodes.has(y.id) ? ico(y, true) : taskIco) + '<span>' + esc(label(y)) + (inside(y.id) ? '<small>in ' + esc(inside(y.id)) + '</small>' : '') + '</span></button>').join('');
    changed();
  };
  const choose = i => { id = i; forced = false; typing = false; q('#sName').value = nameOf(i); draw(); };
  q('#sName').value = was.name;
  q('#sName').addEventListener('input', () => { id = null; forced = false; typing = true; draw(); });
  sh.querySelector('.rkseg').addEventListener('click', e => { const b = e.target.closest('[data-rk]'); if (!b || b.dataset.rk === kind) return; kind = b.dataset.rk; id = null; forced = false; parPick(); draw(); });
  sh.querySelector('.rnf').addEventListener('click', e => {
    const s = e.target.closest('[data-rs]'); if (s) { choose(s.dataset.rs); q('#sName').focus({ preventScroll: true }); return; }
    if (e.target.closest('[data-rnew]')) { forced = true; typing = false; draw(); return; }
    if (e.target.closest('#sPick')) { const vals = target() ? [target()] : []; openPicker({ title: 'Choose ' + aName(kind), types: [kind], values: vals, single: true, back: () => { if (sh.isConnected && q('#sPick')) q('#sPick').focus(); }, onChange: () => { if (vals[0]) choose(vals[0]); } }); }
  });
  q('#sDoneC').addEventListener('change', changed);
  parPick();
  return {
    draw,
    view: () => { const to = target(), x = to && (S.nodes.get(to) || T0(to)), t = text(), n = x ? label(x) : to ? was.name : t || 'No name'; return { name: S.nodes.has(to) ? path(to).join(' › ') : n, ico: kind === 'task' && !(x && S.nodes.has(x.a)) ? taskIco : ico(S.nodes.get(kind === 'task' ? x && x.a : to) || { kind: kind === 'activity' ? 'activity' : 'group', name: n }), kind }; },
    isNew: () => !target() && !!text(),
    // what the record points to; makes the item if it's new. undo(): takes back what was made
    finished: () => !q('#sDoneF').hidden && q('#sDoneC').checked,
    commit(s, e, run) {
      const to = target(), t = text(), fin = !run && this.finished();
      if (to) {
        if (to === was.id && kind === was.kind && !fin) return { a: cur.a || null, k: cur.k || null, kt: cur.kt || '', undo: null };
        if (kind !== 'task') return { a: to, k: null, kt: '', undo: null };
        const x = T0(to), o = { a: (x && x.a) || (to === was.id ? cur.a : null) || null, k: to, kt: x ? x.title : was.name, undo: null };
        if (fin && S.tasks.has(to)) { const l = [to, ...T.descendants(to, taskKids())].map(y => S.tasks.get(y)).filter(Boolean); for (const y of l) { const r = runList().find(z => z.k === y.id); if (r) stopTimer(r.id); Store.putDone({ ...y, done: e }); Store.delTask(y.id); } o.undo = () => { for (const y of l) untick(y.id); }; o.msg = 'Task “' + x.title + '” finished.'; }
        return o;
      }
      if (!t) return { a: null, k: null, kt: '', undo: null };
      if (kind === 'task') {
        const nid = T.uid('k'); addTask({ ...withParentIds({ acts: [] }, par), id: nid, title: t, timed: true, ps: T.dayKey(s) });
        const x = S.tasks.get(nid); if (fin) { Store.putDone({ ...x, done: e }); Store.delTask(nid); }
        return { a: x.a || null, k: nid, kt: x.title, undo: () => { Store.delTask(nid); if (S.done.has(nid)) Store.delDone(nid); }, msg: 'Task “' + x.title + '” made, with this record in it.' };
      }
      const nid = T.uid(kind === 'activity' ? 'a' : 'g');
      putNode({ ...withParents(T.node({ id: nid, name: t, kind: kind === 'activity' ? 'activity' : 'group', nature: kind === 'activity' ? '' : kind, created: now(), color: T.PALETTE[(S.nodes.size * 5) % T.PALETTE.length], started: kind === 'project' ? T.dayKey(s) : '' }), par), o: nextOrder(par[0] || null) });
      return { a: nid, k: null, kt: '', undo: () => Store.delNode(nid), msg: REC_NAME[kind] + ' “' + t + '” made, with this record in it.' };
    }
  };
}
// a new record that starts instead of being added: a timer with its name, comment and tags (2.36). v.s: when it started
function startRecord(o, v) {
  const t0 = now(), name = runName({ a: o.a, k: o.k }), late = t0 - v.s >= 60000;
  if (runList().some(t => (t.k || null) === (o.k || null) && (t.a || null) === (o.a || null))) { toast('“' + name + '” is already running. Stop it first.'); return false; }
  const stopped = [];
  if (S.settings.stop !== false) for (const t of runList()) { const x = stopTimer(t.id, t0); if (x) stopped.push(x); }
  const id = T.uid('t');
  Store.putTimer({ id, a: o.a || null, k: o.k || null, s: late ? v.s : t0, c: v.c || '', t: v.t || [] });
  toast('“' + name + '” started' + (late ? ', counting from ' + (T.dayStart(v.s) === T.dayStart(t0) ? '' : shortDate(v.s) + ', ') + hm(v.s) : '') + (stopped.length ? '; “' + runName(stopped[0].t) + '” stopped.' : '.'), 'Undo', () => {
    if (S.running.get(id)) { clearTimeout(runSaveT[id]); delete runPatch[id]; Store.delTimer(id); }
    for (const x of stopped) { Store.delSession(x.sid); if (!S.running.has(x.t.id)) Store.putTimer(x.t); }
    if (o.undo) o.undo();
    toast('Undone. No time was saved.');
  });
  return true;
}
function editSession(id, preset) {
  if (!guard()) return;
  const r = id ? S.sessions.get(id) : null;
  if (id && !r) return;
  const n = now();
  const cur = r ? { ...r } : { a: (preset && preset.a) || null, k: null, kt: '', s: n - 30 * 60000, e: n, c: '', t: [] };
  let tags = [...(cur.t || [])];
  let s = cur.s, e = cur.e, own = false; // own: you chose the start yourself
  openSheet('<h3 id="sheetTitle">' + (r ? 'Edit session' + (r.no ? ' ' + idNo(r) : '') : 'Add a session') + '</h3><form novalidate>' +
    '<div class="prevcard" id="sPrev" aria-live="polite"></div>' +
    (r ? '<div class="resume"><button type="button" class="btn" id="sCont"><b>▶ Continue</b><small id="sContH"></small></button>' +
      '<button type="button" class="btn" id="sRep"><b>↻ Repeat</b><small>New timer from now, same details</small></button></div>' : '') +
    recWhatHTML() +
    dtField('sS', 'Start') + dtField('sE', 'End') +
    '<div class="f">Or set the length<div class="quick">' + DURS.map(([m, l]) => '<button type="button" class="btn sm" data-dur="' + m + '">' + l + '</button>').join('') + '</div></div>' +
    '<label class="f">Comment<textarea id="sC"></textarea></label>' +
    '<div class="f">Tags<div id="sTags">' + tagPicks(tags) + '</div></div>' +
    '<p class="err" id="sErr" hidden></p>' +
    '<div class="btns' + (r ? '' : ' stick') + '">' + (r ? '<button type="button" class="btn warn left" id="sDel">Delete</button>' : '') +
    '<button type="button" class="btn" data-x>Cancel</button>' + (r ? '' : '<button type="button" class="btn sgo" id="sGo"><b>▶ Start</b><small id="sGoH">now</small></button>') + '<button type="submit" class="btn pri">' + (r ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    q('#sC').value = cur.c || '';
    bindPicks(q('#sTags'), () => tags, v => { tags = v; });
    if (r) q('#sDel').addEventListener('click', () => confirmSheet('Delete this session?', path(r.a).join(' › ') + ', ' + hm(r.s) + ' – ' + hm(r.e) + ' on ' + dayTitle(r.s) + '.',
      [{ label: 'Delete', cls: 'warn', fn: () => { const tid = toTrash('session', path(r.a).join(' › ') + ', ' + hm(r.s) + ' – ' + hm(r.e) + ', ' + shortDay(r.s), [['sessions', S.sessions.get(r.id) || r]]); Store.delSession(r.id); trashToast(tid, 'Session moved to the Trash.'); } }]));
    let W = null; // what it is, and its name
    const show = () => {
      setDT(q('#sS'), s); setDT(q('#sE'), e);
      const ok = e > s, V = W ? W.view() : { name: '', ico: '' }, name = V.name;
      q('#sPrev').innerHTML = V.ico + '<span class="pn"><b>' + esc(name) + '</b><small>' + fmtHMS(s) + ' – ' + fmtHMS(e) +
        (ok && T.dayStart(s) !== T.dayStart(e) ? ' (' + esc(shortDate(e)) + ')' : '') + '</small></span><span class="pd' + (ok ? '' : ' bad') + '">' + (ok ? durText(e - s) : 'End before start') + '</span>';
      if (ok) q('#sErr').hidden = true;
      if (!r) q('#sGoH').textContent = own && Math.abs(now() - s) >= 60000 ? 'from ' + (T.dayStart(s) === T.dayStart(now()) ? '' : shortDate(s) + ', ') + hm(s) : 'now';
      if (r) { const gap = now() - e; q('#sContH').textContent = 'Timer runs again from ' + (T.dayStart(s) === T.dayStart(now()) ? '' : shortDate(s) + ', ') + hm(s) + (gap >= 60000 ? '; adds the ' + durText(Math.floor(gap / 60000) * 60000) + ' since it ended' : ''); }
    };
    if (r) for (const [bid, how] of [['#sCont', 'continue'], ['#sRep', 'repeat']]) q(bid).addEventListener('click', () => {
      if (how === 'continue' && s > now()) { toast('This record starts later than now, so it can’t be continued.'); return; }
      const o = W.commit(s, e); if (resumeRecord(r.id, { a: o.a, k: o.k, kt: o.kt, s, c: q('#sC').value, t: tags }, how)) { onCloseFn = null; closeSheet(); }
    });
    W = recWhat(sh, cur, show); W.draw();
    if (!r) q('#sGo').addEventListener('click', () => {
      const bad = own && s - now() >= 60000 ? 'This start is later than now. Choose an earlier one, or tap “Now” under Start.' : W.finished() ? 'This task is marked as finished. Untick that to start it, or tap Add.' : '';
      if (bad) { q('#sErr').textContent = bad; q('#sErr').hidden = false; q('#sErr').scrollIntoView({ block: 'nearest' }); return; }
      const from = own ? Math.min(s, now()) : now();
      if (startRecord(W.commit(from, from, true), { s: from, c: q('#sC').value, t: tags })) { onCloseFn = null; closeSheet(); }
    });
    dtWire(q('#sS'), 'Start', { get: () => s, set: v => { s = v; own = true; show(); }, show });
    dtWire(q('#sE'), 'End', { get: () => e, set: v => { e = v; show(); }, show, after: () => s });
    sh.querySelector('form').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const row = b.closest('.qrow');
      if (row) {
        const w = row.dataset.q === 'sS' ? 's' : 'e'; if (w === 's') own = true;
        if (b.dataset.qm) { const d = (+b.dataset.qm) * 60000; if (w === 's') s += d; else e += d; }
        else if (b.hasAttribute('data-qnow')) { if (w === 's') s = now(); else e = now(); }
        show(); return;
      }
      if (b.dataset.dur) { e = s + (+b.dataset.dur) * 60000; show(); }
    });
    show();
    q('form').addEventListener('submit', ev => {
      ev.preventDefault();
      if (!(e > s)) { q('#sErr').textContent = 'The end has to be after the start.'; q('#sErr').hidden = false; return; }
      const o = W.commit(s, e), rec = { ...cur, id: r ? r.id : T.uid('r'), a: o.a, k: o.k, kt: o.kt, s, e, c: q('#sC').value, t: tags };
      onCloseFn = null; closeSheet();
      Store.putSession(rec);
      if (o.undo) toast(o.msg || 'Saved.', 'Undo', () => { if (r) Store.putSession(r); else Store.delSession(rec.id); o.undo(); toast('Undone.'); });
    });
  });
}

function editStart(tid) {
  const t = S.running.get(tid); if (!t) return;
  let v = t.s;
  openSheet('<h3 id="sheetTitle">Change the start time</h3><form novalidate>' + dtField('xS', 'Started at') +
    '<p class="hint" id="xSum" aria-live="polite"></p><p class="err" id="xErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn warn left" id="xDrop">Cancel the timer</button><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Save</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    const show = () => {
      setDT(q('#xS'), v);
      const ok = v <= now();
      q('#xSum').textContent = ok ? 'Started ' + dayTitle(v) + ' at ' + fmtHMS(v) + ' · running for ' + T.fmtDur(now() - v) : 'That’s later than now.';
      if (ok) q('#xErr').hidden = true;
    };
    dtWire(q('#xS'), 'Started at', { get: () => v, set: x => { v = x; show(); }, show });
    q('form').addEventListener('click', ev => {
      const b = ev.target.closest('.qrow button'); if (!b) return;
      if (b.dataset.qm) v += (+b.dataset.qm) * 60000; else v = now();
      show();
    });
    show();
    q('#xDrop').addEventListener('click', () => { onCloseFn = null; closeSheet(); cancelTimer(tid); });
    q('form').addEventListener('submit', ev => {
      ev.preventDefault();
      const er = q('#xErr');
      if (!Number.isFinite(v) || v > now()) { er.textContent = 'Pick a time that has already passed.'; er.hidden = false; return; }
      onCloseFn = null; closeSheet();
      const c2 = S.running.get(tid); if (c2) Store.putTimer({ ...runView(c2), s: v });
    });
  });
}

function runTagSheet(tid) {
  const t = S.running.get(tid); if (!t) return;
  let tags = [...(runView(t).t || [])];
  openSheet('<h3 id="sheetTitle">Tags for this timer</h3><div id="rTags">' + tagPicks(tags) + '</div><div class="btns"><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    bindPicks(sh.querySelector('#rTags'), () => tags, v => { tags = v; patchRun(tid, { t: v }); render(); });
  }, { noFocus: true });
}

function editTag(id) {
  const t = id ? S.tags.get(id) : null;
  const cur = t || { name: '', color: T.PALETTE[(S.tags.size * 7) % T.PALETTE.length] };
  openSheet('<h3 id="sheetTitle">' + (t ? 'Edit tag' + (t.no ? ' ' + idNo(t) : '') : 'New tag') + '</h3><form novalidate><label class="f">Name<input type="text" id="gName" maxlength="80" value="' + esc(cur.name) + '" autofocus></label>' +
    '<div class="f">Colour<span class="iconrow"><input type="color" id="gColor" value="' + T.safeColor(cur.color) + '" aria-label="Pick any colour"><span class="sw" id="gSw">' +
    T.PALETTE.map(c => '<button type="button" data-c="' + c + '" style="background:' + c + '" aria-label="Colour ' + c + '"></button>').join('') + '</span></span></div>' +
    '<p class="err" id="gErr" hidden></p><div class="btns">' + (t ? '<button type="button" class="btn warn left" id="gDel">Delete</button>' : '') +
    '<button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">' + (t ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    q('#gSw').addEventListener('click', e => { const b = e.target.closest('button'); if (b) q('#gColor').value = b.dataset.c; });
    if (t) q('#gDel').addEventListener('click', () => {
      const n = [...S.sessions.values()].filter(r => (r.t || []).includes(id)).length;
      confirmSheet('Delete the tag “' + t.name + '”?', n ? 'It comes off the ' + plural(n, 'session') + ' that have it. The sessions stay.' : 'No session uses it.',
        [{ label: 'Delete', cls: 'warn', fn: () => {
          const refs = [];
          for (const r of [...S.sessions.values()]) if ((r.t || []).includes(id)) { refs.push({ k: 'sessions', id: r.id, f: 'tags', add: [id] }); Store.putSession({ ...r, t: r.t.filter(x => x !== id) }); }
          const tid = toTrash('tag', t.name, [['tags', S.tags.get(id) || t]], refs); Store.delTag(id); trashToast(tid, 'Tag moved to the Trash.');
        } }]);
    });
    q('form').addEventListener('submit', e => {
      e.preventDefault();
      const name = q('#gName').value.trim();
      if (!name) { q('#gErr').textContent = 'Give the tag a name.'; q('#gErr').hidden = false; return; }
      const color = T.safeColor(q('#gColor').value);
      onCloseFn = null; closeSheet();
      Store.putTag({ id: t ? t.id : T.uid('tag'), name, color });
    });
  });
}

/* ---------- notes ---------- */
/* ---------- pictures in notes ---------- */
// Makes a picture lighter before keeping it: at most 1600 pixels on its longest side, saved as WebP (or JPEG).
async function shrinkImage(file) {
  if (file.type === 'image/gif' && file.size < 3e6) return file;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { try { bmp = await createImageBitmap(file); } catch (e2) { return null; } }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0, w, h); if (bmp.close) bmp.close();
  const enc = (type, q) => new Promise(r => c.toBlob(r, type, q));
  let out = await enc('image/webp', 0.82);
  if (!out || out.type !== 'image/webp') { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); out = await enc('image/jpeg', 0.85); }
  if (out && k === 1 && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= out.size) return file;
  return out;
}
function fillImages(root) {
  for (const im of root.querySelectorAll('img[data-img]:not([src])')) {
    if (im.dataset.loading) continue;
    im.dataset.loading = '1';
    Store.imageURL(im.dataset.img).then(u => {
      delete im.dataset.loading;
      const ph = im.nextElementSibling && im.nextElementSibling.classList.contains('nmiss') ? im.nextElementSibling : null;
      if (u) { im.src = u; im.hidden = false; if (ph) ph.remove(); return; }
      im.hidden = true;
      if (!ph && !im.closest('.ncard,.nthumb')) im.insertAdjacentHTML('afterend', '<div class="nmiss">' + (S.link ? 'This picture is on its way from your other device.' : 'This picture isn’t on this device.') + '</div>');
    });
  }
}
Store.onImage(() => fillImages(document));
function viewImage(src, alt) {
  const ov = document.createElement('div');
  ov.className = 'imgview'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Picture');
  ov.innerHTML = '<img alt=""><button type="button" class="btn" aria-label="Close">✕</button>';
  ov.querySelector('img').src = src; ov.querySelector('img').alt = alt || 'Picture';
  const close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  ov.addEventListener('click', close); document.addEventListener('keydown', key, true);
  document.body.append(ov); ov.querySelector('button').focus();
}

/* ---------- the note editor: like a word processor ----------
   One block per line (paragraph, heading, list item, numbered item, checkbox, picture). What you see is what's saved:
   the blocks are turned back into the note's text on every change, so sync, search and previews keep working. */
const ED_LIST = ['li', 'ol', 'chk'];
function edBlock(k) { const d = document.createElement('div'); d.dataset.k = k; if (ED_LIST.includes(k)) d.dataset.ind = '0'; if (k === 'chk') { d.dataset.on = '0'; d.append(edCb()); } d.append(document.createElement('br')); return d; }
function edCb() { const s = document.createElement('span'); s.className = 'cb'; s.contentEditable = 'false'; return s; }
function edText(node) {
  let s = '';
  for (const c of node.childNodes) {
    if (c.nodeType === 3) s += c.nodeValue;
    else if (c.nodeType === 1 && !c.classList.contains('cb') && c.tagName !== 'BR') {
      if (c.tagName === 'A') { const t = c.textContent, h = c.getAttribute('href') || ''; s += !h || /^(https?:\/\/|www\.)/i.test(t.trim()) ? t : '[' + t + '](' + h + ')'; }
      else s += edText(c);
    }
  }
  return s.replace(/[\u200b\r\n]/g, '').replace(/\u00a0/g, ' ');
}
function edSerialize(ed) {
  const out = []; let n = 0;
  for (const b of ed.children) {
    const k = b.dataset.k || 'p';
    if (k === 'img') { out.push('![' + (b.dataset.w ? b.dataset.w + '%' : b.dataset.cap || '') + '](' + b.dataset.src + ')'); n = 0; continue; }
    const t = edText(b), ind = '  '.repeat(Math.min(6, +b.dataset.ind || 0));
    if (k === 'ol') { out.push(ind + (++n) + '. ' + t); continue; }
    n = 0;
    if (k === 'li') out.push(ind + '- ' + t);
    else if (k === 'chk') out.push(ind + '- [' + (b.dataset.on === '1' ? 'x' : ' ') + '] ' + t);
    else if (/^h[123]$/.test(k)) out.push('#'.repeat(+k[1]) + ' ' + t);
    else out.push(t);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return out.join('\n');
}
// keeps the blocks tidy after the browser edits them: every line a block, checkboxes with their box, empty lines tall
function edNormalize(ed) {
  for (const n of [...ed.childNodes]) {
    if (n.nodeType === 3) { if (!n.nodeValue.replace(/[\u200b\s]/g, '')) { n.remove(); continue; } const d = edBlock('p'); d.textContent = ''; n.replaceWith(d); d.append(n); continue; }
    if (n.nodeType !== 1) { n.remove(); continue; }
    if (n.tagName === 'FIGURE') { n.dataset.k = 'img'; n.contentEditable = 'false'; continue; }
    if (n.tagName !== 'DIV') { if (n.tagName === 'BR') { n.replaceWith(edBlock('p')); continue; } const d = edBlock('p'); d.textContent = ''; n.replaceWith(d); d.append(n); continue; }
    for (const c of [...n.children].reverse()) if (c.tagName === 'DIV' || c.tagName === 'FIGURE' || c.tagName === 'P') n.after(c); // nested blocks come out
    const k = n.dataset.k || (n.dataset.k = 'p');
    const cbs = n.querySelectorAll('.cb');
    if (k === 'chk') { for (let i = 1; i < cbs.length; i++) cbs[i].remove(); if (!cbs.length) n.prepend(edCb()); else if (n.firstChild !== cbs[0]) n.prepend(cbs[0]); }
    else cbs.forEach(c => c.remove());
    for (const x of n.querySelectorAll('*:not(a):not(br):not(.cb)')) x.replaceWith(...x.childNodes); // no hidden formatting
    if (!edText(n) && !n.querySelector('br')) n.append(document.createElement('br'));
  }
  if (!ed.firstElementChild) ed.append(edBlock('p'));
  if (ed.lastElementChild.dataset.k === 'img') ed.append(edBlock('p'));
}
const edBlockOf = (ed, node) => { while (node && node.parentNode !== ed) node = node.parentNode; return node && node.parentNode === ed ? node : null; };
function edCaretBlock(ed) { const s = getSelection(); return s.rangeCount && ed.contains(s.anchorNode) ? edBlockOf(ed, s.anchorNode) : null; }
function edStart(b) { const r = document.createRange(); const cb = b.querySelector(':scope > .cb'); if (cb) r.setStartAfter(cb); else r.setStart(b, 0); return r; }
function edCaretOffset(b) {
  const s = getSelection(); if (!s.rangeCount || !b.contains(s.anchorNode)) return -1;
  const r = edStart(b); r.setEnd(s.anchorNode, s.anchorOffset); return r.toString().replace(/\u200b/g, '').length;
}
function edPlace(b, off) { // put the caret off characters into a block (-1: at the end)
  const sel = getSelection(), r = document.createRange();
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest && n.parentNode.closest('.cb') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n, left = off, last = null;
  while ((n = w.nextNode())) { last = n; if (off >= 0 && left <= n.nodeValue.length) { r.setStart(n, left); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); return; } left -= n.nodeValue.length; }
  if (last && off < 0) { r.setStart(last, last.nodeValue.length); }
  else { const br = b.querySelector(':scope > br'); if (br) r.setStartBefore(br); else { const st = edStart(b); r.setStart(st.startContainer, st.startOffset); } }
  r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
}
const ED_URL = /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}]/gi;
function edLinkify(b, skipCaret) { // web addresses typed or pasted become links
  const off = skipCaret ? edCaretOffset(b) : -2;
  const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest('a,.cb') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = []; let n; while ((n = w.nextNode())) nodes.push(n);
  let changed = false, pos = 0;
  const starts = new Map(); { const w2 = edStart(b); let acc = 0; const w3 = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let t; while ((t = w3.nextNode())) { if (t.parentNode.closest('.cb')) continue; starts.set(t, acc); acc += t.nodeValue.length; } void w2; void pos; }
  for (const tn of nodes) {
    const text = tn.nodeValue, hits = []; let m; ED_URL.lastIndex = 0;
    while ((m = ED_URL.exec(text))) { const at = (starts.get(tn) || 0) + m.index; if (off >= at && off <= at + m[0].length) continue; hits.push([m.index, m.index + m[0].length, m[0]]); }
    for (const [s0, e0, u] of hits.reverse()) {
      const r = document.createRange(); r.setStart(tn, s0); r.setEnd(tn, e0);
      const a = document.createElement('a'); a.href = /^www\./i.test(u) ? 'https://' + u : u; a.target = '_blank'; a.rel = 'noopener noreferrer';
      r.surroundContents(a); changed = true;
    }
  }
  if (changed && off >= 0) edPlace(b, off);
  return changed;
}
function edSetKind(b, k) {
  const cb = b.querySelector(':scope > .cb');
  b.dataset.k = k;
  if (ED_LIST.includes(k)) { if (!b.dataset.ind) b.dataset.ind = '0'; } else delete b.dataset.ind;
  if (k === 'chk') { if (!cb) b.prepend(edCb()); if (!b.dataset.on) b.dataset.on = '0'; } else { if (cb) cb.remove(); delete b.dataset.on; }
}
function edFigure(src, w) {
  const f = document.createElement('figure'); f.className = 'nimg'; f.contentEditable = 'false'; f.dataset.k = 'img'; f.dataset.src = src; if (w) f.dataset.w = w;
  const im = document.createElement('img'); im.alt = 'Picture';
  if (src.startsWith('img:')) im.dataset.img = src.slice(4); else { im.src = src; im.referrerPolicy = 'no-referrer'; }
  f.append(im); return f;
}

// The editor in box. onChange(text) runs after every change. Returns { insertImages(ids), focus() }.
function noteEditor(box, body, onChange) {
  const ed = box;
  ed.className = 'ned'; ed.contentEditable = 'true'; ed.spellcheck = true;
  ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', 'Note text');
  ed.innerHTML = body.trim() ? T.editorHTML(body) : '';
  edNormalize(ed); fillImages(ed);
  let lastBlock = ed.firstElementChild, lastOff = 0;
  const changed = () => { edNormalize(ed); ed.classList.toggle('empty', !edSerialize(ed)); onChange(edSerialize(ed)); };
  ed.classList.toggle('empty', !body.trim());
  document.addEventListener('selectionchange', () => { const b = edCaretBlock(ed); if (b) { lastBlock = b; lastOff = edCaretOffset(b); } });
  const here = () => edCaretBlock(ed) || (lastBlock && lastBlock.isConnected ? lastBlock : ed.lastElementChild);
  const split = () => {
    const sel = getSelection(); if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0); if (!r.collapsed) r.deleteContents();
    const b = edBlockOf(ed, r.startContainer); if (!b) return;
    if (b.dataset.k === 'img') { const p = edBlock('p'); b.after(p); edPlace(p, 0); changed(); return; }
    const k = b.dataset.k || 'p';
    if (ED_LIST.includes(k) && !edText(b).trim()) { // Enter on an empty list line leaves the list
      if (+b.dataset.ind > 0) b.dataset.ind = String(+b.dataset.ind - 1); else edSetKind(b, 'p');
      edPlace(b, 0); changed(); return;
    }
    edLinkify(b, false);
    const s2 = getSelection().getRangeAt(0);
    const tail = document.createRange(); tail.setStart(s2.startContainer, s2.startOffset); tail.setEnd(b, b.childNodes.length);
    const frag = tail.extractContents();
    const nb = edBlock(/^h/.test(k) ? 'p' : k); nb.textContent = ''; if (k === 'chk') nb.append(edCb()); if (b.dataset.ind) nb.dataset.ind = b.dataset.ind;
    for (const c of frag.querySelectorAll ? frag.querySelectorAll('.cb') : []) c.remove();
    nb.append(frag);
    b.after(nb);
    edNormalize(ed);
    edPlace(nb, 0); nb.scrollIntoView({ block: 'nearest' });
    changed();
  };
  ed.addEventListener('beforeinput', e => {
    const t = e.inputType;
    if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); split(); return; }
    if (t && t.startsWith('format')) { e.preventDefault(); return; }
    if (t === 'deleteContentBackward') {
      const sel = getSelection(), b = edCaretBlock(ed);
      if (!b || !sel.isCollapsed || edCaretOffset(b) !== 0) return;
      if (b.dataset.k !== 'p') { e.preventDefault(); if (ED_LIST.includes(b.dataset.k) && +b.dataset.ind > 0) b.dataset.ind = String(+b.dataset.ind - 1); else edSetKind(b, 'p'); edPlace(b, 0); changed(); return; }
      const prev = b.previousElementSibling;
      if (prev && prev.dataset.k === 'img') { e.preventDefault(); removePic(prev); return; }
    }
  });
  ed.addEventListener('input', e => {
    const b = edCaretBlock(ed);
    if (b && e.inputType === 'insertText' && e.data === ' ') {
      const off = edCaretOffset(b), head = edText(b).slice(0, off);
      const kinds = { '- ': 'li', '* ': 'li', '1. ': 'ol', '1) ': 'ol', '[] ': 'chk', '[ ] ': 'chk', '- [ ] ': 'chk', '# ': 'h1', '## ': 'h2', '### ': 'h3' };
      if ((b.dataset.k === 'p' || (b.dataset.k === 'li' && head === '[ ] ')) && kinds[head.replace(/\u00a0/g, ' ')]) { // typing shortcuts, like in Notion
        const r = edStart(b); const s = getSelection(); r.setEnd(s.anchorNode, s.anchorOffset); r.deleteContents();
        edSetKind(b, kinds[head.replace(/\u00a0/g, ' ')]); edNormalize(ed); edPlace(b, 0);
      } else edLinkify(b, true);
    }
    changed();
  });
  ed.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const b = edCaretBlock(ed); if (!b || !ED_LIST.includes(b.dataset.k)) return;
    e.preventDefault();
    const off = edCaretOffset(b);
    b.dataset.ind = String(Math.max(0, Math.min(6, (+b.dataset.ind || 0) + (e.shiftKey ? -1 : 1))));
    edPlace(b, off); changed();
  });
  ed.addEventListener('focusout', () => { let any = false; for (const b of ed.children) if (b.dataset.k !== 'img' && edLinkify(b, false)) any = true; if (any) changed(); });
  // links open; checkboxes tick; pictures show their buttons
  ed.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (a && ed.contains(a)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); return; }
    const cb = e.target.closest('.cb');
    if (cb) { const b = cb.parentNode; b.dataset.on = b.dataset.on === '1' ? '0' : '1'; changed(); return; }
    const bt = e.target.closest('[data-pw]');
    if (bt) { const f = bt.closest('figure'); const w = bt.dataset.pw; if (w === 'view') { const im = f.querySelector('img'); if (im && im.src) viewImage(im.src, im.alt); } else if (w === 'del') removePic(f); else { if (w === '100') delete f.dataset.w; else f.dataset.w = w; changed(); } return; }
    const f = e.target.closest('figure.nimg');
    for (const x of ed.querySelectorAll('figure.sel')) if (x !== f) { x.classList.remove('sel'); const t = x.querySelector('.ptools'); if (t) t.remove(); }
    if (f && !f.classList.contains('sel')) {
      f.classList.add('sel');
      f.insertAdjacentHTML('beforeend', '<span class="ptools"><button type="button" data-pw="33">Small</button><button type="button" data-pw="50">Medium</button><button type="button" data-pw="100">Full width</button>' +
        '<button type="button" data-pw="view" aria-label="Open the picture full screen">⤢</button><button type="button" data-pw="del" aria-label="Remove the picture">Remove</button></span>');
    }
  });
  const removePic = f => {
    const next = f.nextElementSibling, prev = f.previousElementSibling, keep = f;
    f.remove(); edNormalize(ed); changed();
    toast('Picture removed from the note.', 'Undo', () => { keep.classList.remove('sel'); const t = keep.querySelector('.ptools'); if (t) t.remove(); if (next && next.isConnected) next.before(keep); else if (prev && prev.isConnected) prev.after(keep); else ed.append(keep); changed(); });
  };
  // pasting: pictures are added, text comes in plain (web addresses become links)
  ed.addEventListener('paste', e => {
    const files = e.clipboardData ? [...e.clipboardData.files].filter(x => /^image\//.test(x.type)) : [];
    e.preventDefault();
    if (files.length) { addPicsFrom(files); return; }
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (!text) return;
    const lines = text.replace(/\r/g, '').split('\n');
    document.execCommand('insertText', false, lines[0]);
    let b = edCaretBlock(ed);
    if (lines.length > 1 && b) {
      const off = edCaretOffset(b);
      const tail = document.createRange(); const s = getSelection(); tail.setStart(s.anchorNode, s.anchorOffset); tail.setEnd(b, b.childNodes.length);
      const rest = tail.extractContents();
      const tmp = document.createElement('div'); tmp.innerHTML = T.editorHTML(lines.slice(1).join('\n'));
      const blocks = [...tmp.children]; let after = b;
      for (const x of blocks) { after.after(x); after = x; }
      const lastText = after.dataset.k === 'img' ? (() => { const p = edBlock('p'); p.textContent = ''; after.after(p); return p; })() : after;
      const end = edText(lastText).length; lastText.append(rest);
      edNormalize(ed); fillImages(ed); edPlace(lastText, end); void off;
    }
    for (const x of ed.children) if (x.dataset.k !== 'img') edLinkify(x, true);
    changed();
  });
  ed.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  ed.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addPicsFrom(e.dataTransfer.files); } });
  let addPicsFrom = () => {};
  return {
    setAdder(fn) { addPicsFrom = fn; },
    insertImages(ids) { // pictures go in at the line you're on, each on its own line
      let b = here(), after = b;
      const emptyLine = b && b.dataset.k === 'p' && !edText(b);
      for (const id of ids) { const f = edFigure('img:' + id); if (emptyLine) b.before(f); else { after.after(f); after = f; } }
      edNormalize(ed); fillImages(ed);
      const target = emptyLine ? b : (after.nextElementSibling && after.nextElementSibling.dataset.k === 'p' && !edText(after.nextElementSibling) ? after.nextElementSibling : (() => { const p = edBlock('p'); after.after(p); return p; })());
      ed.focus(); edPlace(target, 0); changed();
    },
    toggle(k) { // toolbar: list, numbered, checkbox, heading
      const b = here(); if (!b || b.dataset.k === 'img') return;
      const off = Math.max(0, b === lastBlock ? lastOff : edCaretOffset(b));
      edSetKind(b, b.dataset.k === k ? 'p' : k); edNormalize(ed);
      ed.focus(); edPlace(b, Math.min(off, edText(b).length)); changed();
    },
    focus() { ed.focus(); edPlace(ed.lastElementChild.dataset.k === 'img' ? ed.lastElementChild.previousElementSibling || ed.lastElementChild : ed.lastElementChild, -1); }
  };
}

function openNote(id, preset, back) {
  if (!guard()) return;
  const existing = id ? S.notes.get(id) : null;
  if (id && !existing) return;
  let cur = existing ? { ...existing } : T.note({ id: T.uid('n'), title: '', body: '', links: preset && preset.links ? preset.links : preset && preset.link ? [preset.link] : [], props: (preset && preset.props) || {}, created: now(), updated: now() });
  let saved = !!existing, saveT = 0, bare = false; noteDraft = existing ? null : cur; // bare: saved only because a property was opened
  const blank = () => { const x = S.notes.get(cur.id) || cur; return !cur.title.trim() && !cur.body.trim() && !linksOf(cur).length && Object.values(x.props || {}).every(v => v == null || v === '' || v === false || (Array.isArray(v) && !v.length)); };
  const save = () => {
    clearTimeout(saveT); saveT = 0;
    if (!saved && !cur.title.trim() && !cur.body.trim()) return;
    const st = S.notes.get(cur.id); if (st) { cur.props = st.props; cur.ord = st.ord; } // changed elsewhere while the note is open
    cur.updated = now(); Store.putNote(cur); saved = true; drawNProps();
    for (const d of $('sheet').querySelectorAll('#nDel,#nCopy')) d.hidden = false;
  };
  const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 600); };
  openSheet('<form novalidate onsubmit="return false"><input type="text" id="nTitle" maxlength="300" placeholder="Title" aria-label="Note title" style="font-size:22px;font-weight:700;border:0;padding-left:0" value="' + esc(cur.title) + '">' +
    '<span id="sheetTitle" hidden>Note</span>' +
    '<div class="f"><span>Parent</span><div class="multi" id="nLinks"></div></div>' +
    '<div class="pgprops nprops" id="nProps" data-id="' + esc(cur.id) + '"></div>' +
    '<div class="ntools" role="toolbar" aria-label="Formatting"><button type="button" class="btn sm" data-tk="li">• List</button><button type="button" class="btn sm" data-tk="ol">1. Numbered</button>' +
    '<button type="button" class="btn sm" data-tk="chk">☐ Checkbox</button><button type="button" class="btn sm" data-tk="h1">Heading</button>' +
    '<button type="button" class="btn sm" data-pic>🖼 Picture</button><input type="file" id="nPic" accept="image/*" multiple hidden></div>' +
    '<div id="nEd" data-ph="Write here. Web addresses become links, and pictures sit in the text."></div>' +
    '<div class="btns"><button type="button" class="btn warn left" id="nDel"' + (saved ? '' : ' hidden') + '>Delete</button><button type="button" class="btn" id="nCopy"' + (saved ? '' : ' hidden') + '>Duplicate</button><button type="button" class="btn pri" data-x>Done</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    const ed = noteEditor(q('#nEd'), cur.body, text => { cur.body = text; later(); });
    const addPics = async files => {
      files = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(f.name || ''));
      if (!files.length) return;
      if (files.length > 1 || files[0].size > 1e6) toast('Adding ' + plural(files.length, 'picture') + '…');
      const ids = []; let failed = 0;
      for (const f of files) { const blob = await shrinkImage(f).catch(() => null); const pid = blob && await Store.addImage(blob); if (pid) ids.push(pid); else failed++; }
      if (!sh.isConnected) return;
      if (ids.length) { ed.insertImages(ids); save(); }
      if (failed) toast(failed === files.length ? 'This picture couldn’t be added. Try a JPEG or PNG.' : plural(failed, 'picture') + ' couldn’t be added.');
    };
    ed.setAdder(addPics);
    q('#nPic').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; addPics(f); });
    q('#nTitle').addEventListener('input', e => { cur.title = e.target.value; later(); });
    q('#nTitle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } });
    multiPick(q('#nLinks'), linksOf(cur).filter(x => S.nodes.has(x) || isTaskId(x)), itemLabel, { title: 'Parent', types: ['category', 'project', 'activity', 'task'] }, 'No parent (a free note)',
      l => { cur = withLinks(cur, l); save(); });
    const tools = q('.ntools');
    tools.addEventListener('pointerdown', e => { if (e.target.closest('[data-tk]')) e.preventDefault(); }); // keep the cursor in the text
    tools.addEventListener('mousedown', e => { if (e.target.closest('[data-tk]')) e.preventDefault(); });
    tools.addEventListener('click', e => {
      const t = e.target.closest('[data-tk]'); if (t) { ed.toggle(t.dataset.tk); return; }
      if (e.target.closest('[data-pic]')) q('#nPic').click();
    });
    q('#nDel').addEventListener('click', () => {
      clearTimeout(saveT);
      confirmSheet('Delete this note?', (cur.title || 'This note') + ' goes to the Trash, where you can restore it.', [{ label: 'Delete', cls: 'warn', fn: () => { saved = false; const tid = toTrash('note', cur.title || 'Untitled note', [['notes', S.notes.get(cur.id)]]); Store.delNote(cur.id); trashToast(tid, 'Note moved to the Trash.'); } }], back);
    });
    q('#nCopy').addEventListener('click', () => { save(); if (saved) copyNote(cur.id); });
    q('#nProps').addEventListener('click', e => {
      if (!saved && e.target.closest('[data-pg=cell]')) { clearTimeout(saveT); saveT = 0; const pid = e.target.closest('[data-pg=cell]').dataset.pid; Store.putNote(cur); saved = true; bare = true; noteDraft = null; drawNProps(); const c = q('#nProps [data-pg=cell][data-pid="' + CSS.escape(pid) + '"]'); if (c) c.click(); return; }
      if (!S.notes.has(cur.id) && noteDraft) { const b = e.target.closest('[data-pg]'), w = b && b.dataset.pg; if (w === 'moreprops') { ui.pgMore = !ui.pgMore; drawNProps(); } else if (w === 'opendb') openDb('db-note'); else if (w === 'addprop' || w === 'pmenu') { Store.putNote(cur); saved = true; if (w === 'pmenu') propMenu('db-note', b.dataset.pid); else propEditor('db-note', null); } return; }
      const x = S.notes.get(cur.id); if (!x) return;
      const op = e.target.closest('[data-open]'); if (op) { e.preventDefault(); openItem(anyItem(op.dataset.open)); return; }
      if (e.target.closest('a.dburl')) return;
      const b = e.target.closest('[data-pg]'); if (!b) return;
      if (b.dataset.pg === 'cell') { if (!b.classList.contains('editing')) editCell(x, findProp('db-note', b.dataset.pid), 'db-note', b); }
      else if (b.dataset.pg === 'pmenu') propMenu('db-note', b.dataset.pid);
      else if (b.dataset.pg === 'moreprops') { ui.pgMore = !ui.pgMore; drawNProps(); }
      else if (b.dataset.pg === 'addprop') propEditor('db-note', null);
      else if (b.dataset.pg === 'opendb') openDb('db-note');
    });
    drawNProps();
    if (!existing) q('#nTitle').focus(); else ed.focus();
  }, { noFocus: true, onClose: replaced => { if (saveT) save(); noteDraft = null; if (!replaced && bare && blank() && S.notes.has(cur.id)) Store.delNote(cur.id); if (!replaced && back) back(); } });
}

/* ---------- databases ----------
   Every kind of item is a database (Categories, Projects, Activities, Tasks, Notes) to which you can add your own
   properties, and you can make databases of your own (Comics, Recipes…) whose entries are pages. A database keeps its
   properties and its table settings in S.dbs; built-in databases get a record there the first time you change them. */
const BUILTIN_DB = {
  'db-category': { name: 'Categories', one: 'Category', items: () => nodes().filter(isCat) },
  'db-project': { name: 'Projects', one: 'Project', items: () => nodes().filter(isProject) },
  'db-activity': { name: 'Activities', one: 'Activity', items: () => nodes().filter(isActN) },
  'db-task': { name: 'Tasks', one: 'Task', items: () => [...S.tasks.values(), ...S.done.values()] },
  'db-note': { name: 'Notes', one: 'Note', items: () => [...S.notes.values()] }
};
const BUILTIN_SHOWN = {
  'db-category': ['$title', '$parents', '$kids', '$week', '$total'],
  'db-project': ['$title', '$parents', '$kids', '$ps', '$pe', '$started', '$finished', '$week', '$total'],
  'db-activity': ['$title', '$parents', '$kids', '$week', '$total', '$open'],
  'db-task': ['$title', '$done', '$parent', '$kids', '$pe', '$spent', '$doneat'],
  'db-note': ['$title', '$links', '$updated']
};
const DB_SVG = {
  'db-category': '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  'db-project': '<path d="M6 21V4M6 4.5h10.5l-2 3.5 2 3.5H6"/>',
  'db-activity': '<circle cx="12" cy="12" r="8.5"/><path d="M10.2 8.6v6.8l5.4-3.4z"/>',
  'db-task': '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.3 12.3l2.6 2.6 4.8-5.6"/>',
  'db-note': '<path d="M7 3.5h6.8l4.7 4.7V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.8v4.7h4.7M8.8 13h6.4M8.8 16.5h6.4"/>'
};
const tableSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M9.5 9.5v10"/></svg>';
const noteIco = '<span class="ico pkt" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3.5h6.8l4.7 4.7V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" fill="none" stroke="currentColor" stroke-width="2"/></svg></span>';
const isEntry = x => !!x && S.entries.has(x.id);
const anyItem = id => S.nodes.get(id) || S.tasks.get(id) || S.done.get(id) || S.notes.get(id) || S.entries.get(id) || null;
const itemName = x => !x ? '' : ((S.nodes.has(x.id) ? x.name : x.title) || 'Untitled');
let noteDraft = null; // a new note that isn't saved yet
const dbIdOf = x => x && noteDraft && x.id === noteDraft.id && !S.notes.has(x.id) ? 'db-note' : !x ? null : S.entries.has(x.id) ? x.db : S.nodes.has(x.id) ? (isGroup(x) ? (isProject(x) ? 'db-project' : 'db-category') : 'db-activity')
  : (S.tasks.has(x.id) || S.done.has(x.id)) ? 'db-task' : S.notes.has(x.id) ? 'db-note' : null;
const emptyView = () => T.viewDef({ id: 'v0', name: 'Table' });
const dbDef = id => S.dbs.get(id) || (BUILTIN_DB[id] ? T.dbdef({ id, name: BUILTIN_DB[id].name, color: '#888888' }) : null);
const dbName = id => BUILTIN_DB[id] ? BUILTIN_DB[id].name : S.dbs.has(id) ? S.dbs.get(id).name : 'Deleted database';
const dbOne = id => BUILTIN_DB[id] ? BUILTIN_DB[id].one : 'Entry';
// templates are entries too, kept apart: they never show in tables, relations or rollups
const dbItems = id => BUILTIN_DB[id] ? BUILTIN_DB[id].items() : [...S.entries.values()].filter(e => e.db === id && !e.tpl);
const dbTpls = id => [...S.entries.values()].filter(e => e.db === id && e.tpl).sort((a, b) => a.created - b.created);
const isTpl = x => !!x && S.entries.has(x.id) && !!S.entries.get(x.id).tpl;
const customDbs = () => [...S.dbs.values()].filter(d => !BUILTIN_DB[d.id]).sort((a, b) => a.o - b.o || a.created - b.created);
const allDbIds = () => [...Object.keys(BUILTIN_DB), ...customDbs().map(d => d.id)];
const dbIco = (id, big) => BUILTIN_DB[id] ? '<span class="ico dbbi' + (big ? '' : ' sm') + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + DB_SVG[id] + '</svg></span>'
  : ico({ icon: (S.dbs.get(id) || {}).icon, name: dbName(id), color: (S.dbs.get(id) || {}).color }, !big);
function itemIco(x, sm) {
  if (!x) return '';
  if (S.nodes.has(x.id)) return ico(x, sm);
  if (S.entries.has(x.id)) return ico({ icon: x.icon, name: x.title || '?', color: (S.dbs.get(x.db) || {}).color }, sm);
  if (S.notes.has(x.id)) return noteIco;
  return taskIco;
}
function saveDb(id, patch) {
  const d = dbDef(id); if (!d) return;
  Store.putDb({ ...d, ...patch, id, created: d.created || now() });
}
const locked = id => !!(S.dbs.get(id) || {}).lock;
const unlocked = id => { if (!locked(id)) return true; toast('“' + dbName(id) + '” is locked. Unlock it from its ⋯ menu to change its properties and views.'); return false; };
// views: each database has one or more (tabs); the one you look at is remembered on this device
const curView = dbId => { const d = dbDef(dbId); if (!d) return emptyView(); const want = (ui.dbView || {})[dbId]; return d.views.find(v => v.id === want) || d.views[0]; };
function setCurView(dbId, vid) { ui.dbView = { ...(ui.dbView || {}), [dbId]: vid }; saveUI(); if (dbState.id === dbId) { dbState.sel = new Set(); dbState.more = {}; dbState.cell = null; } render(); }
function saveView(dbId, vid, patch) {
  if (!unlocked(dbId)) return false;
  const d = dbDef(dbId); if (!d) return false;
  saveDb(dbId, { views: d.views.map(v => v.id === vid ? { ...v, ...(typeof patch === 'function' ? patch(v) : patch) } : v) });
  return true;
}
const vOrdKey = v => v.id === 'v0' ? '#db' : '@' + v.id; // the order you drag rows into, for each view

// Worked out once per change of the data: times, task counts, reverse relations.
let dbGen = 0, dbCache = null, calScope = null; // calScope: only this period counts (a chart with a calendar date)
Store.on(() => { dbGen++; });
function dbc() {
  if (calScope) return dbcIn(calScope);
  const n = now();
  if (dbCache && dbCache.gen === dbGen && n - dbCache.at < 30000) return dbCache;
  const ses = liveSessions();
  const c = { gen: dbGen, at: n, week: totalsOnce(ses, T.weekStart(n), n + 1), total: totalsOnce(ses, 0, n + 1), spent: taskTime(), openN: new Map(), doneN: new Map(), rev: new Map() };
  const above = t => { const s = new Set(), q = actsOf(t).slice(); while (q.length) { const id = q.pop(); if (s.has(id) || !S.nodes.has(id)) continue; s.add(id); q.push(...parentsOf(S.nodes.get(id))); } return s; };
  for (const t of S.tasks.values()) for (const a of above(t)) c.openN.set(a, (c.openN.get(a) || 0) + 1);
  for (const t of S.done.values()) for (const a of above(t)) c.doneN.set(a, (c.doneN.get(a) || 0) + 1);
  c.kids = childMap();
  return (dbCache = c);
}

/* ---------- properties ---------- */
// Built-in properties (ids start with $) come from the item itself; most can be shown in tables, some edited.
function builtinProps(dbId) {
  const P = (id, name, type, get, edit) => ({ id, name, type, get, builtin: true, ro: !edit });
  const tn = BUILTIN_DB[dbId] ? (dbId === 'db-task' || dbId === 'db-note' ? 'Title' : 'Name') : ((S.dbs.get(dbId) || {}).titleName || 'Title');
  const title = P('$title', tn, 'title', x => itemName(x), true);
  if (!BUILTIN_DB[dbId]) return [title, P('$created', 'Created', 'created', x => x.created || null), P('$updated', 'Edited', 'edited', x => x.updated || x.created || null)];
  const kids = P('$kids', 'Children', 'items', x => [...(dbc().kids.get(x.id) || [])]);
  if (dbId === 'db-note') return [title, P('$links', 'Parent', 'items', x => parentIds(x), true),
    P('$updated', 'Edited', 'edited', x => x.updated || null), P('$created', 'Created', 'created', x => x.created || null)];
  if (dbId === 'db-task') return [title,
    P('$done', 'Done', 'check', x => S.done.has(x.id), true),
    P('$parent', 'Parent', 'items', x => parentIds(x), true), kids,
    P('$acts', 'Parent activity', 'nodes', x => actsOf(x).filter(y => S.nodes.has(y)), true),
    P('$tparents', 'Parent task', 'tasks', x => parentsOf(x).filter(y => S.tasks.has(y) || S.done.has(y)), true),
    P('$ps', 'Planned start', 'date', x => x.ps ? x.ps + (x.pst ? 'T' + x.pst : '') : null, true),
    P('$pe', 'Due', 'date', x => x.pe ? x.pe + (x.pet ? 'T' + x.pet : '') : null, true),
    P('$first', 'Started', 'date', x => { const f = taskFirst().get(x.id); return f ? T.dayKey(f) + 'T' + T.fmtHM(f) : null; }), P('$lates', 'Started late', 'check', x => startedLate(x)),
    P('$timed', 'Measure time', 'check', x => !!x.timed, true),
    P('$spent', 'Time spent', 'dur', x => dbc().spent.get(x.id) || 0),
    { ...P('$doneat', 'Completed time', 'completed', x => x.done || null), alias: ['done on'] },
    P('$no', 'ID', 'number', x => x.no || null),
    P('$created', 'Added', 'created', x => x.created > 1e12 ? x.created : null)];
  const l = [title, P('$parents', 'Parent', 'nodes', x => parentsOf(x).filter(y => S.nodes.has(y)), true), kids];
  if (dbId !== 'db-category') l.push(P('$ps', 'Planned start', 'date', x => x.ps || null, true), P('$pe', 'Planned end', 'date', x => x.pe || null, true));
  if (dbId === 'db-project') l.push(P('$started', 'Started', 'date', x => x.started || null), { ...P('$finished', 'Completed time', 'completed', x => x.finished || null), alias: ['finished'] });
  l.push(P('$week', 'This week', 'dur', x => dbc().week.get(x.id) || 0), P('$total', 'Time in all', 'dur', x => dbc().total.get(x.id) || 0),
    P('$open', 'Open tasks', 'number', x => dbc().openN.get(x.id) || 0), P('$tdone', 'Tasks done', 'number', x => dbc().doneN.get(x.id) || 0),
    P('$no', 'ID', 'number', x => x.no || null), P('$created', 'Added', 'created', x => x.created > 1e12 ? x.created : null));
  return l;
}
const customProps = dbId => (S.dbs.get(dbId) || { props: [] }).props;
const allProps = dbId => [...builtinProps(dbId), ...customProps(dbId)];
const findProp = (dbId, pid) => allProps(dbId).find(p => p.id === pid) || null;
const PT_ORDER = ['text', 'number', 'select', 'multi', 'status', 'date', 'check', 'url', 'email', 'phone', 'files', 'relation', 'rollup', 'formula', 'created', 'edited', 'completed', 'uid', 'button'];
const PT_NAMES = { text: 'Text', number: 'Number', select: 'Select', multi: 'Multi-select', status: 'Status', date: 'Date', check: 'Checkbox', url: 'Web link', email: 'Email', phone: 'Phone',
  files: 'Pictures', relation: 'Relation', rollup: 'Rollup', formula: 'Formula', created: 'Created time', edited: 'Edited time', completed: 'Completed time', uid: 'ID', button: 'Button' };
const PT_ICON = { title: 'Aa', text: '≡', number: '#', select: '◉', multi: '☰', status: '◐', date: '▦', check: '☑', url: '🔗', email: '@', phone: '☏', files: '▣', relation: '↗', rollup: 'Σ',
  formula: 'ƒ', created: '◷', edited: '◶', completed: '◵', uid: '№', button: '▶', dur: '⏱', nodes: '↗', tasks: '↗', items: '↗' };
const PT_HELP = { text: 'Words, notes', number: 'Amounts, scores, prices', select: 'One choice from a list', multi: 'Several choices from a list', status: 'To do, in progress, done',
  date: 'A day, a time, or from … to …', check: 'Yes or no', url: 'A web address', email: 'An email address', phone: 'A phone number', files: 'Pictures you add',
  relation: 'Links to entries of a database', rollup: 'Counts or sums through a relation', formula: 'Worked out from other properties', created: 'When each entry was made',
  edited: 'When each entry last changed', completed: 'When each entry was completed: checked, or set to a Complete status', uid: 'A number for each entry: TASK-12', button: 'Does something when you tap it' };
const ROLL_NAMES = { list: 'Show the values', ulist: 'Show unique values', count: 'Count all', values: 'Count values', unique: 'Count unique values', empty: 'Count empty', notempty: 'Count not empty',
  pctempty: 'Percent empty', pctnotempty: 'Percent not empty', sum: 'Sum', avg: 'Average', median: 'Median', min: 'Smallest', max: 'Largest', range: 'Range (largest − smallest)',
  checked: 'Count checked', unchecked: 'Count unchecked', pct: 'Percent checked', pctun: 'Percent unchecked', earliest: 'Earliest date', latest: 'Latest date', drange: 'Date range' };
const CALC_SHORT = { count: 'Count', values: 'Values', unique: 'Unique', empty: 'Empty', notempty: 'Not empty', pctempty: 'Empty', pctnotempty: 'Not empty', sum: 'Sum', avg: 'Average',
  median: 'Median', min: 'Min', max: 'Max', range: 'Range', earliest: 'Earliest', latest: 'Latest', drange: 'Range', checked: 'Checked', unchecked: 'Unchecked', pct: 'Checked', pctun: 'Unchecked' };
const NUM_NAMES = { plain: 'Number', int: 'Whole number', 1: '1 decimal', 2: '2 decimals', pct: 'Percent', money: 'Money' };
const DFMT_NAMES = { full: 'Full date (Mar 2, 2026)', short: 'Short (Mar 2)', dmy: 'Day/Month/Year (02/03/2026)', mdy: 'Month/Day/Year (03/02/2026)', ymd: 'Year-Month-Day (2026-03-02)', rel: 'Relative (today, in 3 days)' };
const STATUS_NAMES = { todo: 'To-do', doing: 'In progress', done: 'Complete' };
const OPT_TYPES = ['select', 'multi', 'status'];

/* ---------- dates, numbers ---------- */
// a date value: "2026-03-02", "2026-03-02T14:30", or from … to …: "2026-03-02/2026-03-05"
const dateMsOf = v => {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  const s = String(v).split('/')[0];
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return T.atHM(s.slice(0, 10), s.slice(11));
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return T.atHM(s, '');
  return NaN;
};
function dParts(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? { s: v, st: false } : null;
  const [a, b] = String(v).split('/');
  const sa = dateMsOf(a); if (!Number.isFinite(sa)) return null;
  const r = { s: sa, st: a.length > 10, a: a.slice(0, 10), at: a.length > 10 ? a.slice(11, 16) : '' };
  if (b) { const sb = dateMsOf(b); if (Number.isFinite(sb)) { r.e = sb; r.et = b.length > 10; r.b = b.slice(0, 10); r.bt = b.length > 10 ? b.slice(11, 16) : ''; } }
  return r;
}
const z2 = n => String(n).padStart(2, '0');
function fmtHM(ms, t12) { const d = new Date(ms), h = d.getHours(), m = z2(d.getMinutes()); return t12 ? ((h % 12) || 12) + ':' + m + ' ' + (h < 12 ? 'AM' : 'PM') : z2(h) + ':' + m; }
function fmtDay(ms, f) {
  const d = new Date(ms);
  if (f === 'dmy') return z2(d.getDate()) + '/' + z2(d.getMonth() + 1) + '/' + d.getFullYear();
  if (f === 'mdy') return z2(d.getMonth() + 1) + '/' + z2(d.getDate()) + '/' + d.getFullYear();
  if (f === 'ymd') return T.dayKey(ms);
  if (f === 'short') return T.fmtDate(T.dayKey(ms));
  if (f === 'rel') {
    const n = Math.round((T.dateMs(T.dayKey(ms)) - T.dateMs(T.dayKey(now()))) / 86400000);
    if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
    if (Math.abs(n) < 8) return n > 0 ? 'In ' + n + ' days' : n * -1 + ' days ago';
    return T.fmtDate(T.dayKey(ms));
  }
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
const fmtMs = (ms, withT, p) => fmtDay(ms, p && p.dfmt) + (withT ? ' ' + fmtHM(ms, p && p.t12) : '');
function fmtDateVal(v, p) {
  const d = dParts(v); if (!d) return '';
  return fmtMs(d.s, d.st, p) + (d.e != null ? ' → ' + fmtMs(d.e, d.et, p) : '');
}
function fmtNum(v, fmt, cur) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  if (!Number.isFinite(n)) return '';
  if (fmt === 'int') return Math.round(n).toLocaleString();
  if (fmt === '1' || fmt === '2') return n.toLocaleString(undefined, { minimumFractionDigits: +fmt, maximumFractionDigits: +fmt });
  if (fmt === 'pct') return n.toLocaleString(undefined, { maximumFractionDigits: 2 }) + '%';
  if (fmt === 'money') { try { return n.toLocaleString(undefined, { style: 'currency', currency: cur || 'XOF' }); } catch (e) { return n.toLocaleString() + ' ' + (cur || ''); } }
  return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}
function numShow(n, p) {
  const t = esc(fmtNum(n, p.fmt, p.cur)), pct = Math.max(0, Math.min(100, n / (p.div || 100) * 100));
  if (p.show === 'bar') return '<span class="nshow"><span class="nbar"><i class="o-' + p.col + '" style="width:' + pct.toFixed(1) + '%"></i></span><span class="nv">' + t + '</span></span>';
  if (p.show === 'ring') return '<span class="nshow"><svg class="nring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" class="nr0"/><circle cx="10" cy="10" r="7.5" class="nr1 o-' + p.col + '" stroke-dasharray="' + (pct * 0.4712).toFixed(2) + ' 47.12" transform="rotate(-90 10 10)"/></svg><span class="nv">' + t + '</span></span>';
  return t;
}
const safeUrl = v => { const s = String(v || '').trim(); if (/^(https?:|mailto:)/i.test(s)) return s; return /^[\w.-]+\.[a-z]{2,}/i.test(s) ? 'https://' + s : ''; };
const shortUrl = v => String(v || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const uidText = (p, v) => v == null || v === '' ? '' : (p.pre ? p.pre + '-' : '') + v;

/* ---------- values ---------- */
// The other side of a two-way relation is worked out from the side that keeps it.
function relIds(x, p) {
  if (p.own === false && p.pair) {
    const key = p.target + '|' + p.pair, c = dbc();
    if (!c.rev.has(key)) {
      const m = new Map();
      for (const y of dbItems(p.target)) for (const id of ((y.props || {})[p.pair] || [])) { if (!m.has(id)) m.set(id, []); m.get(id).push(y.id); }
      c.rev.set(key, m);
    }
    return c.rev.get(key).get(x.id) || [];
  }
  const v = (x.props || {})[p.id];
  return (Array.isArray(v) ? v : []).filter(id => anyItem(id));
}
function pval(x, p, dbId, seen) {
  if (!x || !p) return null;
  if (p.builtin) return p.get(x);
  switch (p.type) {
    case 'relation': return relIds(x, p);
    case 'rollup': return rollup(x, p, dbId, seen);
    case 'formula': return formula(x, p, dbId, seen);
    case 'created': return x.created > 1e11 ? x.created : null;
    case 'edited': return x.updated > 1e11 ? x.updated : x.created > 1e11 ? x.created : null;
    case 'completed': { const t = (x.props || {})[p.id]; return typeof t === 'number' && t > 1e11 ? t : null; }
    case 'button': return null;
  }
  const v = (x.props || {})[p.id];
  return v === undefined ? null : v;
}
const isTyped = v => v && typeof v === 'object' && !Array.isArray(v) && 'rt' in v;
const isEmptyV = v => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v)) || (isTyped(v) && (v.rt === 'err' || isEmptyV(v.v)));
// many values into one: rollups, and the calculations under a table's columns
function aggregate(raw, tp, fn) {
  const plain = raw.map(v => isTyped(v) ? (v.rt === 'err' ? null : v.v) : v);
  const n = raw.length, full = plain.filter(v => !isEmptyV(v));
  const typed0 = raw.find(isTyped), dur = tp.type === 'dur' || (typed0 && typed0.rt === 'dur');
  const yes = plain.filter(v => v === true).length;
  const date = ['date', 'created', 'edited', 'completed'].includes(tp.type) || (typed0 && typed0.rt === 'date') || full.some(v => v instanceof Date);
  switch (fn) {
    case 'count': return { rt: 'number', v: n };
    case 'values': case 'notempty': return { rt: 'number', v: full.length };
    case 'empty': return { rt: 'number', v: n - full.length };
    case 'unique': return { rt: 'number', v: new Set(full.flatMap(v => Array.isArray(v) ? v : [v]).map(v => v instanceof Date ? v.getTime() : v instanceof T.FPage ? v.id : typeof v === 'object' ? JSON.stringify(v) : String(v))).size };
    case 'pctempty': return { rt: 'pct', v: n ? (n - full.length) / n * 100 : 0 };
    case 'pctnotempty': return { rt: 'pct', v: n ? full.length / n * 100 : 0 };
    case 'checked': return { rt: 'number', v: yes };
    case 'unchecked': return { rt: 'number', v: n - yes };
    case 'pct': return { rt: 'pct', v: n ? yes / n * 100 : 0 };
    case 'pctun': return { rt: 'pct', v: n ? (n - yes) / n * 100 : 0 };
    case 'earliest': case 'latest': case 'drange': {
      const ms = full.map(v => v instanceof Date ? v.getTime() : dateMsOf(v)).filter(Number.isFinite);
      if (fn === 'drange') { if (ms.length < 2) return { rt: 'text', v: '' }; const days = Math.round((Math.max(...ms) - Math.min(...ms)) / 86400000); return { rt: 'text', v: days < 61 ? plural(days, 'day') : days < 730 ? plural(Math.round(days / 30.44), 'month') : plural(Math.round(days / 365.25), 'year') }; }
      return { rt: 'date', v: ms.length ? (fn === 'earliest' ? Math.min(...ms) : Math.max(...ms)) : null };
    }
    case 'sum': case 'avg': case 'median': case 'min': case 'max': case 'range': {
      if (date && fn !== 'sum' && fn !== 'avg') return aggregate(raw, tp, fn === 'min' ? 'earliest' : fn === 'max' ? 'latest' : 'drange');
      const nums = full.map(v => typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : parseFloat(v)).filter(Number.isFinite);
      const rt = dur ? 'dur' : 'number', fmt = tp.fmt || (typed0 && typed0.fmt), cur = tp.cur || (typed0 && typed0.cur);
      if (!nums.length) return { rt, v: fn === 'sum' ? 0 : null, fmt, cur };
      const s = nums.reduce((a, b) => a + b, 0), lo = Math.min(...nums), hi = Math.max(...nums);
      const srt = [...nums].sort((a, b) => a - b), m = srt.length >> 1;
      return { rt, fmt, cur, v: fn === 'sum' ? s : fn === 'avg' ? s / nums.length : fn === 'median' ? (srt.length % 2 ? srt[m] : (srt[m - 1] + srt[m]) / 2) : fn === 'min' ? lo : fn === 'max' ? hi : hi - lo };
    }
  }
  return { rt: 'number', v: n };
}
function rollup(x, p, dbId, seen) {
  const rel = customProps(dbId).find(q => q.id === p.rel && q.type === 'relation');
  if (!rel) return { rt: 'err', v: 'Choose a relation for this rollup' };
  const ids = relIds(x, rel), tdb = rel.target, tp = findProp(tdb, p.of) || findProp(tdb, '$title');
  if (!tp) return { rt: 'err', v: 'The property it rolls up was deleted' };
  if (p.fn === 'count') return { rt: 'number', v: ids.length };
  const items = ids.map(anyItem).filter(Boolean), raw = items.map(y => pval(y, tp, tdb, seen));
  if (p.fn === 'list' || p.fn === 'ulist') {
    let pairs = items.map((y, i) => [y, raw[i]]);
    if (p.fn === 'ulist') { const s = new Set(); pairs = pairs.filter(([y, v]) => { const k = tp.type === 'title' ? itemName(y) : JSON.stringify(isTyped(v) ? v.v : v); return !s.has(k) && s.add(k); }); }
    return { rt: 'vals', v: pairs, p: tp, db: tdb };
  }
  return aggregate(raw, tp, p.fn);
}
const fAst = new Map();
const astOf = src => { let a = fAst.get(src); if (!a) { try { a = { ok: T.parseFormula(src) }; } catch (e) { a = { err: e.message }; } if (fAst.size > 500) fAst.clear(); fAst.set(src, a); } return a; };
function propByName(dbId, name, where) {
  const nm = String(name).trim().toLowerCase(), l = allProps(dbId), q = l.find(y => y.name.toLowerCase() === nm) || l.find(y => (y.alias || []).includes(nm)); // old names still work in formulas
  if (!q) throw new Error('There is no property called “' + name + '”' + (where ? ' in ' + dbName(dbId) : '') + '.');
  return q;
}
function fEnv(x, dbId, seen, extra) {
  return { now, id: () => x.id,
    prop: name => toF(x, propByName(dbId, name), dbId, seen),
    pageProp: (pgv, name) => { const y = anyItem(pgv.id); if (!y) return null; const d2 = dbIdOf(y); return toF(y, propByName(d2, name, true), d2, seen); },
    row: f => rowInfo(x, dbId, f), rank: (node, dir) => rankOf(x, dbId, node, dir),
    ...(extra || {}) };
}
function formula(x, p, dbId, seen) {
  seen = seen || new Set();
  const key = x.id + '|' + p.id;
  if (seen.has(key)) return { rt: 'err', v: 'This formula uses itself' };
  const a = astOf(p.expr);
  if (a.err) return { rt: 'err', v: a.err };
  seen.add(key);
  try { return { rt: 'f', v: T.evalFormula(a.ok, fEnv(x, dbId, seen)) }; }
  catch (e) { return { rt: 'err', v: e.message }; } finally { seen.delete(key); }
}
// a value as formulas see it: text, a number (time in hours), true/false, a date, a page, or a list
const fPage = id => { const y = anyItem(id); return y ? new T.FPage(id, itemName(y)) : null; };
function toF(x, q, dbId, seen) {
  const v = pval(x, q, dbId, seen);
  if (isTyped(v)) {
    if (v.rt === 'err') throw new Error('“' + q.name + '”: ' + v.v);
    if (v.rt === 'dur') return v.v == null ? null : v.v / 3600000;
    if (v.rt === 'date') return v.v == null ? null : new Date(v.v);
    if (v.rt === 'vals') return v.v.map(([y, w]) => { try { return toFv(y, v.p, v.db, w); } catch (e) { return null; } });
    return v.v;
  }
  return toFv(x, q, dbId, v);
}
function toFv(x, q, dbId, v) {
  if (isTyped(v)) return v.rt === 'date' ? (v.v == null ? null : new Date(v.v)) : v.rt === 'dur' ? (v.v == null ? null : v.v / 3600000) : v.rt === 'err' ? null : v.v;
  if (q.type === 'title') return itemName(x);
  if (q.type === 'check') return !!v;
  if (v == null || v === '') return null;
  switch (q.type) {
    case 'number': return typeof v === 'number' ? v : parseFloat(v);
    case 'uid': return q.pre ? uidText(q, v) : v;
    case 'dur': return v / 3600000;
    case 'date': { const d = dParts(v); return !d ? null : d.e != null ? new T.FRange(new Date(d.s), new Date(d.e)) : new Date(d.s); }
    case 'created': case 'edited': case 'completed': return new Date(v);
    case 'select': case 'status': { const o = (q.options || []).find(o => o.id === v); return o ? o.name : null; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => ((q.options || []).find(o => o.id === id) || {}).name).filter(Boolean);
    case 'relation': case 'nodes': case 'tasks': case 'items': return (v || []).map(fPage).filter(Boolean);
    case 'files': return Array.isArray(v) ? v : [];
    default: return String(v);
  }
}
const optOf = (p, id) => (p.options || []).find(o => o.id === id) || null;
// plain text of a value (CSV, search, sorting, groups)
function valText(x, p, dbId, v) {
  if (v === undefined) v = pval(x, p, dbId);
  if (isTyped(v)) {
    if (v.rt === 'err') return '';
    if (v.rt === 'dur') return v.v ? T.fmtDur(v.v) : '';
    if (v.rt === 'date') return v.v ? fmtMs(v.v, false, p) : '';
    if (v.rt === 'pct') return fmtNum(v.v, '1') + '%';
    if (v.rt === 'number') return v.v == null ? '' : fmtNum(v.v, v.fmt || 'plain', v.cur);
    if (v.rt === 'vals') return v.v.map(([y, w]) => valText(y, v.p, v.db, w)).filter(Boolean).join(', ');
    return T.fText(v.v);
  }
  if (p.type === 'title') return itemName(x);
  if (v == null || v === '') return '';
  switch (p.type) {
    case 'number': return fmtNum(v, p.fmt, p.cur);
    case 'dur': return v ? T.fmtDur(v) : '';
    case 'date': return fmtDateVal(v, p);
    case 'created': case 'edited': case 'completed': return fmtMs(v, true, p);
    case 'check': return v ? 'Yes' : '';
    case 'uid': return uidText(p, v);
    case 'select': case 'status': { const o = optOf(p, v); return o ? o.name : ''; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => (optOf(p, id) || {}).name).filter(Boolean).join(', ');
    case 'relation': case 'nodes': case 'tasks': case 'items': return (v || []).map(id => itemName(anyItem(id))).join(', ');
    case 'files': return Array.isArray(v) && v.length ? plural(v.length, 'picture') : '';
    case 'button': return '';
    default: return String(v);
  }
}
const pill = o => '<span class="opt o-' + o.color + (o.g ? ' st' : '') + '">' + esc(o.name) + '</span>';
const relChip = id => { const y = anyItem(id); return y ? '<button type="button" class="dbrel" data-open="' + esc(id) + '">' + itemIco(y, true) + '<span>' + esc(itemName(y)) + '</span></button>' : ''; };
const checkBox = v => '<span class="dbck' + (v ? ' on' : '') + '" role="img" aria-label="' + (v ? 'Yes' : 'No') + '">' + (v ? checkSVG : '') + '</span>';
function fResultHTML(r) {
  if (r == null) return '';
  if (typeof r === 'boolean') return checkBox(r);
  if (r instanceof T.FPage) return relChip(r.id);
  if (Array.isArray(r)) return r.length && r.every(y => y instanceof T.FPage) ? r.map(y => relChip(y.id)).join('') : esc(T.fText(r));
  if (typeof r === 'number') return Number.isFinite(r) ? esc(fmtNum(r, 'plain')) : '';
  return '<span class="dbtxt">' + esc(T.fText(r)) + '</span>';
}
function typedHTML(v) {
  if (!isTyped(v)) return '';
  if (v.rt === 'err') return '<span class="dberr" title="' + esc(v.v) + '">⚠ ' + esc(v.v) + '</span>';
  if (v.rt === 'f') return fResultHTML(v.v);
  if (v.rt === 'vals') return v.v.map(([y, w]) => valHTML(w, v.p, v.db, y)).filter(Boolean).join(v.p.type === 'relation' || v.p.type === 'title' || OPT_TYPES.includes(v.p.type) ? '' : '<span class="dbsep">, </span>');
  return esc(valText(null, { type: 'x' }, null, v));
}
// how a value looks in a table cell or on a page
function valHTML(v, p, dbId, x) {
  switch (p.type) {
    case 'title': return '<span class="dbt">' + itemIco(x, true) + '<span class="dbtn">' + esc(itemName(x) || 'Untitled') + '</span></span>';
    case 'text': return v ? '<span class="dbtxt">' + esc(v) + '</span>' : '';
    case 'url': { const u = safeUrl(v); return v ? (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" class="dburl">' + esc(shortUrl(v)) + '</a>' : esc(v)) : ''; }
    case 'email': return v ? '<a href="mailto:' + esc(String(v).trim()) + '" class="dburl">' + esc(v) + '</a>' : '';
    case 'phone': return v ? '<a href="tel:' + esc(String(v).replace(/[^\d+]/g, '')) + '" class="dburl">' + esc(v) + '</a>' : '';
    case 'number': return v == null || v === '' ? '' : p.show ? numShow(+v, p) : esc(fmtNum(v, p.fmt, p.cur));
    case 'uid': return esc(uidText(p, v));
    case 'select': case 'status': { const o = optOf(p, v); return o ? pill(o) : ''; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => optOf(p, id)).filter(Boolean).map(pill).join('');
    case 'date': return v ? esc(fmtDateVal(v, p)) : '';
    case 'created': case 'edited': case 'completed': return v ? esc(fmtMs(v, true, p)) : '';
    case 'check': return checkBox(v);
    case 'dur': return v ? esc(T.fmtDur(v)) : '';
    case 'files': return (Array.isArray(v) ? v : []).map(id => '<img class="dbimg" data-img="' + esc(id) + '" alt="">').join('');
    case 'button': return '<button type="button" class="btn sm dbbtn" data-btn="' + esc(p.id) + '">' + esc(p.label || p.name) + '</button>';
    case 'relation': case 'nodes': case 'tasks': case 'items': return (v || []).map(relChip).join('');
    case 'rollup': case 'formula': return typedHTML(v);
  }
  return '';
}
const cellHTML = (x, p, dbId) => valHTML(pval(x, p, dbId), p, dbId, x);
const ROTYPES = ['rollup', 'formula', 'created', 'edited', 'completed', 'uid'];
const isRO = p => !!p.ro || ROTYPES.includes(p.type);

// ID numbers: every entry gets the next one, in the order the entries were made
let uidT = 0;
function fixUids() {
  uidT = 0;
  for (const d of S.dbs.values()) for (const p of d.props) {
    if (p.type !== 'uid') continue;
    const list = dbItems(d.id); let max = 0;
    for (const y of list) { const n = (y.props || {})[p.id]; if (typeof n === 'number' && n > max) max = n; }
    for (const y of [...list].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))) if (typeof (y.props || {})[p.id] !== 'number') setProp(y, p.id, ++max);
  }
}
Store.on(() => { if (!uidT && S.ready) uidT = setTimeout(fixUids, 60); });

/* ---------- changing values ---------- */
function putAny(x, patch) {
  const id = x.id;
  if (S.nodes.has(id)) return putNode({ ...S.nodes.get(id), ...patch });
  if (S.tasks.has(id)) return putTask({ ...S.tasks.get(id), ...patch });
  if (S.done.has(id)) return Store.putDone({ ...S.done.get(id), ...patch });
  if (S.notes.has(id)) return Store.putNote({ ...S.notes.get(id), ...patch, updated: now() });
  if (S.entries.has(id)) return Store.putEntry({ ...S.entries.get(id), ...patch, updated: now() });
}
function setProp(x, pid, v) {
  const cur = anyItem(x.id); if (!cur) return;
  const props = { ...(cur.props || {}) };
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete props[pid]; else props[pid] = v;
  putAny(cur, { props });
}
function setRel(x, p, ids) {
  if (p.own === false && p.pair) { // change the entries on the side that keeps the relation
    for (const y of dbItems(p.target)) {
      const cur = ((y.props || {})[p.pair] || []), has = cur.includes(x.id), want = ids.includes(y.id);
      if (has !== want) setProp(y, p.pair, want ? [...cur, x.id] : cur.filter(i => i !== x.id));
    }
  } else setProp(x, p.id, [...ids]);
}
function openItem(x, fromDb) {
  if (!x) return;
  ui.peek = fromDb && dbState.id && curView(dbState.id).open === 'side' && innerWidth >= 900 ? dbState.id : null;
  if (S.notes.has(x.id)) openNote(x.id); else openPage(x.id);
}
// a box to type a text, a number, a web address… right where the value is
function inlineInput(el, value, kind, save, opts) {
  if (!el || el.querySelector('.dbin')) return;
  const inp = document.createElement(kind === 'text' ? 'textarea' : 'input');
  inp.className = 'dbin';
  if (kind === 'number') { inp.type = 'text'; inp.inputMode = 'decimal'; } else if (kind === 'url') { inp.type = 'url'; inp.inputMode = 'url'; }
  else if (kind === 'email') { inp.type = 'email'; inp.inputMode = 'email'; } else if (kind === 'phone') { inp.type = 'tel'; inp.inputMode = 'tel'; }
  if (kind === 'text') inp.rows = 1;
  if (kind === 'title') inp.placeholder = 'Untitled';
  inp.value = value == null ? '' : String(value);
  el.classList.add('editing'); el.innerHTML = ''; el.append(inp);
  inp.focus(); try { if (opts && opts.end) { const n = inp.value.length; inp.setSelectionRange(n, n); } else inp.select(); } catch (e) { /* ignore */ }
  let done = false;
  const finish = ok => {
    if (done) return; done = true;
    const v = inp.value;
    inp.remove(); el.classList.remove('editing');
    if (ok) {
      if (kind === 'number') { const t = v.trim().replace(/\s/g, '').replace(',', '.'); if (t && !Number.isFinite(parseFloat(t))) { toast('“' + v + '” is not a number.'); render(); return; } save(t === '' ? null : parseFloat(t)); }
      else save(kind === 'text' ? v.replace(/\s+$/, '') : v.trim());
    }
    render();
  };
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !(kind === 'text' && e.shiftKey)) { e.preventDefault(); finish(true); if (opts && opts.after) opts.after('Enter', e.shiftKey); }
    else if (e.key === 'Tab' && opts && opts.after) { e.preventDefault(); finish(true); opts.after('Tab', e.shiftKey); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (opts && opts.after) focusCellSoon(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
  if (kind === 'text') { const fit = () => { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 'px'; }; inp.addEventListener('input', fit); fit(); }
}
// a date, with a time and an end if you want them: "2026-03-02T10:00/2026-03-05"
function dateSheet(title, v, withTime, save, noEnd) {
  const d = dParts(v) || {};
  const a = d.a || (typeof v === 'number' ? T.dayKey(v) : ''), at = d.at || '', b = d.b || '', bt = d.bt || '';
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><form>' + (withTime ? planField('dsD', 'Date', a, at) : '<label class="f">Date' + dateBox('id="dsD"', a, 'date') + '</label>') +
    (noEnd ? '' : '<label class="chk"><input type="checkbox" id="dsHasE"' + (b ? ' checked' : '') + '> End date</label><div id="dsEw"' + (b ? '' : ' hidden') + '>' +
      (withTime ? planField('dsE', 'End', b, bt) : '<label class="f">End' + dateBox('id="dsE"', b, 'end') + '</label>') + '</div>') +
    '<p class="err" id="dsErr" hidden></p><div class="btns"><button type="button" class="btn warn left" id="dsClear">Clear</button><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    if (withTime) { planWire(sh, 'dsD', 'Date'); if (q('#dsE')) planWire(sh, 'dsE', 'End'); }
    if (q('#dsHasE')) q('#dsHasE').addEventListener('change', e => { q('#dsEw').hidden = !e.target.checked; if (e.target.checked && !q('#dsE').value) { q('#dsE').value = q('#dsD').value; dclSync(q('#dsE')); } });
    q('#dsClear').addEventListener('click', () => { closeSheet(); save(null); });
    q('form').addEventListener('submit', e => {
      e.preventDefault();
      const one = id => { const dv = q('#' + id).value, t = withTime && q('#' + id + 'T') ? q('#' + id + 'T').dataset.hm : ''; return dv ? dv + (t ? 'T' + t : '') : ''; };
      const s = one('dsD'), en = q('#dsHasE') && q('#dsHasE').checked ? one('dsE') : '';
      if (!s && en) { q('#dsErr').textContent = 'Choose the start date too.'; q('#dsErr').hidden = false; return; }
      if (s && en && dateMsOf(en) < dateMsOf(s)) { q('#dsErr').textContent = 'The end is before the start.'; q('#dsErr').hidden = false; return; }
      closeSheet(); save(s ? s + (en ? '/' + en : '') : null);
    });
  });
}
// the pictures of a “Pictures” property
function filesSheet(x, p) {
  const ids = () => { const y = anyItem(x.id); return y && Array.isArray((y.props || {})[p.id]) ? y.props[p.id] : []; };
  openSheet('<h3 id="sheetTitle">' + esc(p.name) + '</h3><div class="fsgrid" id="fsGrid"></div><input type="file" id="fsIn" accept="image/*" multiple hidden>' +
    '<div class="btns"><button type="button" class="btn left" id="fsAdd">' + plusSVG + ' Add pictures</button><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    const q = s => sh.querySelector(s);
    const draw = () => {
      const l = ids();
      q('#fsGrid').innerHTML = l.length ? l.map((id, i) => '<figure class="fsfig"><button type="button" class="fsimg" data-fv="' + esc(id) + '" aria-label="See the picture"><img data-img="' + esc(id) + '" alt=""></button>' +
        '<div class="fsbtns"><button type="button" class="dwtx" data-fl="' + i + '" aria-label="Move left"' + (i ? '' : ' disabled') + '>‹</button><button type="button" class="dwtx" data-fr="' + i + '" aria-label="Remove this picture">×</button></div></figure>').join('')
        : '<p class="pgnone">No pictures yet.</p>';
      fillImages(q('#fsGrid'));
    };
    draw();
    q('#fsAdd').addEventListener('click', () => q('#fsIn').click());
    q('#fsIn').addEventListener('change', async e => {
      const files = [...e.target.files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(f.name || '')); e.target.value = '';
      if (!files.length) return;
      if (files.length > 1 || files[0].size > 1e6) toast('Adding ' + plural(files.length, 'picture') + '…');
      const add = []; let failed = 0;
      for (const f of files) { const blob = await shrinkImage(f).catch(() => null); const id = blob && await Store.addImage(blob); if (id) add.push(id); else failed++; }
      if (add.length) setProp(x, p.id, [...ids(), ...add]);
      if (failed) toast(failed === files.length ? 'This picture couldn’t be added. Try a JPEG or PNG.' : plural(failed, 'picture') + ' couldn’t be added.');
      if (sh.isConnected) draw();
    });
    q('#fsGrid').addEventListener('click', e => {
      const v = e.target.closest('[data-fv]'), r = e.target.closest('[data-fr]'), l = e.target.closest('[data-fl]');
      if (v) { const im = v.querySelector('img'); if (im && im.src) viewImage(im.src, p.name); }
      else if (r) { const a = ids().filter((y, i) => i !== +r.dataset.fr); setProp(x, p.id, a); draw(); }
      else if (l) { const a = [...ids()], i = +l.dataset.fl; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setProp(x, p.id, a); draw(); }
    });
  });
}
// a button property: sets values (and may open the page)
function runButton(x, p, dbId) {
  x = anyItem(x.id); if (!x || !guard()) return;
  if (!p.acts.length && !p.open) { toast('This button does nothing yet: edit the property to give it actions.'); return; }
  const before = { ...(x.props || {}) }, props = { ...before };
  for (const a of p.acts) {
    const q = customProps(dbId).find(y => y.id === a.p); if (!q || isRO(q) || q.type === 'button' || (q.type === 'relation' && q.own === false)) continue;
    const cur = props[q.id];
    if (a.how === 'clear') delete props[q.id];
    else if (a.how === 'toggle') props[q.id] = !cur;
    else if (a.how === 'today') props[q.id] = T.dayKey(now());
    else if (a.how === 'now') { const n = new Date(now()); props[q.id] = T.dayKey(now()) + 'T' + z2(n.getHours()) + ':' + z2(n.getMinutes()); }
    else if (a.how === 'add') {
      if (q.type === 'multi' || q.type === 'relation') { const l = Array.isArray(cur) ? cur : [], add = Array.isArray(a.v) ? a.v : a.v ? [a.v] : []; props[q.id] = [...new Set([...l, ...add])]; }
      else props[q.id] = (typeof cur === 'number' ? cur : parseFloat(cur) || 0) + (parseFloat(a.v) || 0);
    } else { // set
      let v = a.v;
      if (q.type === 'number') v = v === '' ? null : parseFloat(v);
      if ((q.type === 'multi' || q.type === 'relation') && !Array.isArray(v)) v = v ? [v] : [];
      if (q.type === 'check') v = v === true || v === 'true';
      if (v == null || v === '' || (Array.isArray(v) && !v.length) || Number.isNaN(v)) delete props[q.id]; else props[q.id] = v;
    }
  }
  if (p.acts.length) { putAny(x, { props }); toast('“' + (p.label || p.name) + '” done.', 'Undo', () => { const y = anyItem(x.id); if (y) putAny(y, { props: before }); }); }
  if (p.open) openItem(anyItem(x.id));
}
function editCell(x, p, dbId, el) {
  x = anyItem(x && x.id); if (!x || !p || !guard()) return;
  if (p.type === 'title') { openItem(x, el && !!el.closest('#dbv')); return; }
  if (p.builtin) {
    if (p.ro) return;
    if (p.id === '$done') { if (S.tasks.has(x.id)) tick(x.id); else { untick(x.id); toast('Back in your open tasks.'); } return; }
    if (p.id === '$timed') { putAny(x, { timed: !x.timed }); return; }
    if (p.id === '$parents' || p.id === '$parent' || p.id === '$links') { parentPicker(x); return; }
    if (p.id === '$acts') {
      const values = actsOf(x).filter(y => S.nodes.has(y));
      openPicker({ title: 'Parent activity', types: ['activity', 'project', 'category'], values, back: () => render(), onChange: () => { const y = anyItem(x.id); putAny(y, withActs(y, values)); } });
      return;
    }
    if (p.id === '$tparents') {
      const ex = new Set([x.id, ...T.descendants(x.id, taskKids())]), values = parentsOf(x).filter(y => S.tasks.has(y) && !ex.has(y));
      openPicker({ title: 'Parent task', types: ['task'], exclude: ex, values, back: () => render(), onChange: () => putAny(x, withParents(anyItem(x.id), values)) });
      return;
    }
    if (p.id === '$ps' || p.id === '$pe') {
      const task = S.tasks.has(x.id) || S.done.has(x.id), k = p.id.slice(1);
      dateSheet(p.name, task ? (x[k] ? x[k] + (x[k + 't'] ? 'T' + x[k + 't'] : '') : '') : x[k], task, v => {
        const y = anyItem(x.id), d = v ? v.slice(0, 10) : '', t = v && v.length > 10 ? v.slice(11, 16) : '';
        const other = k === 'ps' ? y.pe : y.ps;
        if (d && other && (k === 'ps' ? other < d : d < other)) { toast(k === 'ps' ? 'The start would be after the end.' : 'The end would be before the start.'); return; }
        putAny(y, task ? { [k]: d, [k + 't']: t } : { [k]: d });
      }, true);
    }
    return;
  }
  const v = pval(x, p, dbId);
  switch (p.type) {
    case 'text': case 'url': case 'number': case 'email': case 'phone': inlineInput(el, v, p.type, nv => setProp(x, p.id, nv)); return;
    case 'check': setProp(x, p.id, !v); return;
    case 'date': dateSheet(p.name, v, true, nv => setProp(x, p.id, nv)); return;
    case 'select': case 'multi': case 'status': optionPicker(dbId, p.id, x); return;
    case 'relation': relPicker(dbId, p, x); return;
    case 'files': filesSheet(x, p); return;
    case 'button': runButton(x, p, dbId); return;
    case 'formula': case 'rollup': propEditor(dbId, p.id, null, null, { item: x }); return;
  }
}

/* ---------- choosing options (select, multi-select, status) ---------- */
const NEXT_COLOR = n => T.OPT_COLORS[(n + 2) % T.OPT_COLORS.length];
/* ---------- Completed time (2.22): filled in when an entry becomes complete, cleared when it stops being complete ---------- */
const doneSources = dbId => customProps(dbId).filter(y => y.type === 'check' || y.type === 'status');
function doneSourceOf(d, p) { return d.props.find(y => y.id === p.of && (y.type === 'check' || y.type === 'status')) || d.props.find(y => y.type === 'status') || d.props.find(y => y.type === 'check') || null; }
function entryComplete(e, src) {
  if (!e || !src) return false;
  const v = (e.props || {})[src.id];
  if (src.type === 'check') return v === true;
  const o = optOf(src, v); return !!o && o.g === 'done';
}
function stampCompleted(e) {
  const d = e && e.db && S.dbs.get(e.db); if (!d) return e;
  const cps = d.props.filter(p => p.type === 'completed'); if (!cps.length) return e;
  let props = e.props || {}, ch = false;
  for (const p of cps) {
    const on = entryComplete(e, doneSourceOf(d, p)), has = typeof props[p.id] === 'number';
    if (on && !has) { const old = S.entries.get(e.id), was = old && typeof (old.props || {})[p.id] === 'number' ? old.props[p.id] : null; props = { ...props, [p.id]: was || now() }; ch = true; }
    else if (!on && p.id in props) { props = { ...props }; delete props[p.id]; ch = true; }
  }
  return ch ? { ...e, props } : e;
}
const putEntryRaw = Store.putEntry;
Store.putEntry = e => putEntryRaw(stampCompleted(e));
// a new Completed time property, or one that now follows another property: the entries already complete get their last edit time
function restampCompleted(dbId, pid) {
  const d = S.dbs.get(dbId), p = d && d.props.find(y => y.id === pid); if (!p) return;
  const src = doneSourceOf(d, p);
  for (const e of [...S.entries.values()]) {
    if (e.db !== dbId) continue;
    const on = entryComplete(e, src), v = (e.props || {})[pid];
    if (on && typeof v !== 'number') putEntryRaw({ ...e, props: { ...e.props, [pid]: e.updated || e.created || now() } });
    else if (!on && v !== undefined) { const props = { ...e.props }; delete props[pid]; putEntryRaw({ ...e, props }); }
  }
}
function saveProp(dbId, def) {
  if (!unlocked(dbId)) return false;
  const d = dbDef(dbId); if (!d) return false;
  const has = d.props.some(q => q.id === def.id);
  saveDb(dbId, { props: has ? d.props.map(q => q.id === def.id ? def : q) : [...d.props, def] });
  return true;
}
const sortedOpts = p => p.abc ? [...(p.options || [])].sort((a, b) => a.name.localeCompare(b.name)) : (p.options || []);
// one picker for a value, or (with o.pick) to choose options for a filter, a button or many entries at once
function optionPicker(dbId, pid, x, o) {
  o = o || {};
  const P = () => customProps(dbId).find(q => q.id === pid);
  if (!P()) return;
  const multi = o.multi != null ? o.multi : P().type === 'multi', status = P().type === 'status';
  let q = o.q || '', editing = null;
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  ov.innerHTML = '<div class="pkbox pkopt" role="dialog" aria-modal="true" aria-label="' + esc(P().name) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(o.title || P().name) + '</h3><button type="button" class="pkx" data-k="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search' + (o.pick ? '' : ' or create') + ' an option" aria-label="Search or create an option"></label>' +
    '<div class="pkl"></div><div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-k="done">Done</button></div></div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  input.value = q;
  const cur = () => { if (o.pick) return o.values; const v = pval(anyItem(x.id), P(), dbId); return multi ? (Array.isArray(v) ? v : []) : v ? [v] : []; };
  const optRow = (op, sel) => editing === op.id
    ? '<div class="pkrow pkedit" data-o="' + esc(op.id) + '"><input class="dbin" value="' + esc(op.name) + '" aria-label="Option name"><div class="optcols" role="group" aria-label="Colour">' +
      T.OPT_COLORS.map(c => '<button type="button" class="opt o-' + c + (c === op.color ? ' on' : '') + '" data-c="' + c + '" aria-label="' + c + '" aria-pressed="' + (c === op.color) + '"></button>').join('') +
      '</div>' + (status ? '<select class="stg" aria-label="Group">' + T.STATUS_G.map(g => '<option value="' + g + '"' + (op.g === g ? ' selected' : '') + '>' + STATUS_NAMES[g] + '</option>').join('') + '</select>' : '') +
      '<div class="optbtns"><button type="button" class="btn sm warn" data-k="odel">Delete</button><button type="button" class="btn sm pri" data-k="osave">Save</button></div></div>'
    : '<div class="pkrow' + (sel.includes(op.id) ? ' on' : '') + '" data-o="' + esc(op.id) + '"><button type="button" class="pkck" data-k="tog" aria-pressed="' + sel.includes(op.id) + '" aria-label="Choose ' + esc(op.name) + '">' + checkSVG + '</button>' +
      '<button type="button" class="pkmain" data-k="tog">' + pill(op) + '</button>' + (o.pick ? '' : '<button type="button" class="pkgo" data-k="oedit" aria-label="Edit ' + esc(op.name) + '">' + dotsSVG + '</button>') + '</div>';
  const draw = () => {
    const p = P(); if (!p) { close(); return; }
    const sel = cur(), nq = pkNorm(q);
    const opts = sortedOpts(p).filter(op => !nq || pkNorm(op.name).includes(nq));
    let h = status ? T.STATUS_G.map(g => { const l = opts.filter(op => op.g === g); return l.length ? '<div class="pkgh">' + STATUS_NAMES[g] + '</div>' + l.map(op => optRow(op, sel)).join('') : ''; }).join('') : opts.map(op => optRow(op, sel)).join('');
    if (!o.pick && q.trim() && !(p.options || []).some(op => op.name.toLowerCase() === q.trim().toLowerCase())) h += '<div class="pkrow"><button type="button" class="pkmain pkcreate" data-k="create">' + plusSVG + ' Create <span class="opt o-' + NEXT_COLOR((p.options || []).length) + '">' + esc(q.trim()) + '</span></button></div>';
    if (!h) h = '<p class="pkempty">No options yet.' + (o.pick ? '' : ' Type a name to create one.') + '</p>';
    list.innerHTML = h;
    ov.querySelector('.pkchosen').innerHTML = sel.length ? '<div class="pkchips">' + sel.map(id => optOf(p, id)).filter(Boolean).map(pill).join('') + '</div>' : '<span class="pkcount none">Nothing chosen</span>';
    const ed = list.querySelector('.pkedit .dbin'); if (ed && document.activeElement !== ed) ed.focus();
  };
  const choose = id => {
    const s = cur();
    if (o.pick) { const i = s.indexOf(id); if (i >= 0) s.splice(i, 1); else if (multi) s.push(id); else s.splice(0, s.length, id); if (o.onChange) o.onChange(); if (!multi) { close(); return; } draw(); return; }
    if (multi) setProp(x, pid, s.includes(id) ? s.filter(i => i !== id) : [...s, id]);
    else { setProp(x, pid, s[0] === id ? null : id); close(); return; }
    draw();
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); if (o.back) o.back(); else render(); };
  function onKey(e) {
    if (!ov.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (editing) { editing = null; draw(); } else if (q) { q = ''; input.value = ''; draw(); } else close(); }
    else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); const p = P(), m = (p.options || []).find(op => op.name.toLowerCase() === q.trim().toLowerCase()); if (m) choose(m.id); else if (q.trim() && list.querySelector('[data-k=create]')) list.querySelector('[data-k=create]').click(); }
  }
  document.addEventListener('keydown', onKey, true);
  ov.addEventListener('click', e => {
    if (e.target === ov) { close(); return; }
    const b = e.target.closest('[data-k],[data-c]'); if (!b) return;
    const row = b.closest('[data-o]'), oid = row && row.dataset.o, p = P();
    if (b.dataset.c && row) { if (optOf(p, oid)) { saveProp(dbId, { ...p, options: p.options.map(y => y.id === oid ? { ...y, color: b.dataset.c } : y) }); setTimeout(draw, 0); } return; }
    const k = b.dataset.k;
    if (k === 'done') close();
    else if (k === 'tog' && oid) choose(oid);
    else if (k === 'oedit') { editing = oid; draw(); }
    else if (k === 'osave' && row) { const nm = row.querySelector('.dbin').value.trim(), g = row.querySelector('.stg'); if (nm) saveProp(dbId, { ...p, options: p.options.map(y => y.id === oid ? { ...y, name: nm, ...(g ? { g: g.value } : {}) } : y) }); editing = null; setTimeout(draw, 0); }
    else if (k === 'odel' && row) { if (status && p.options.length <= 1) { toast('A status keeps at least one option.'); return; } saveProp(dbId, { ...p, options: p.options.filter(y => y.id !== oid) }); editing = null; setTimeout(draw, 0); }
    else if (k === 'create') {
      const nm = q.trim(); if (!nm) return;
      const op = { id: T.uid('o'), name: nm, color: NEXT_COLOR((p.options || []).length), ...(status ? { g: 'todo' } : {}) };
      if (!saveProp(dbId, { ...p, options: [...(p.options || []), op] })) return;
      q = ''; input.value = '';
      setTimeout(() => choose(op.id), 0);
    }
  });
  ov.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.pkedit .dbin')) { e.preventDefault(); e.target.closest('.pkedit').querySelector('[data-k=osave]').click(); } });
  input.addEventListener('input', () => { q = input.value; draw(); });
  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus(); else ov.querySelector('.pkbox').focus();
}

/* ---------- choosing related entries ---------- */
// A relation can offer only some items: those matching rules, and/or a formula where prop("…") is the item offered
// and page("…") the page you are filling in. (Notion can't do this.)
function relOffer(dbId, p, x) {
  const ch = p.ch; if (!ch) return null;
  const tdb = p.target, a = ch.x && ch.x.trim() ? astOf(ch.x) : null;
  if (a && a.err) return null;
  const here = x ? name => toF(anyItem(x.id) || x, propByName(dbId, name), dbId, new Set()) : null;
  return y => {
    if (ch.f.rules.length && !matchTree(y, ch.f, tdb)) return false;
    if (a) { try { return T.fTrue(T.evalFormula(a.ok, fEnv(y, tdb, new Set(), { here }))); } catch (e) { return false; } }
    return true;
  };
}
// the entries below or above an entry through its sub-items relation (so an entry can't sit inside itself)
function subFamily(dbId, x, down) {
  const d = dbDef(dbId), sp = d && d.sub ? customProps(dbId).find(q => q.id === d.sub) : null, out = new Set();
  if (!sp) return out;
  const items = dbItems(dbId);
  const parentsOfE = y => relIds(y, sp), kidsOfE = y => items.filter(z => relIds(z, sp).includes(y.id));
  const walk = (y, n) => { if (n > 40) return; for (const z of (down ? kidsOfE(y) : parentsOfE(y).map(anyItem).filter(Boolean))) if (!out.has(z.id)) { out.add(z.id); walk(z, n + 1); } };
  walk(x, 0);
  return out;
}
function relPicker(dbId, p, x, o) {
  o = o || {};
  const tdb = p.target;
  if (!tdb || !(BUILTIN_DB[tdb] || S.dbs.has(tdb))) { toast('The database this relation points to was deleted.'); return; }
  const values = o.values || relIds(x, p);
  const changed = () => { if (o.onChange) o.onChange(); else setRel(anyItem(x.id) || x, p, values); };
  const offer = o.all ? null : relOffer(dbId, p, x);
  const one = p.lim === 1 && !o.all;
  let ex = new Set();
  const d = dbDef(dbId);
  if (x && tdb === dbId && d.sub) { // sub-items: not itself, nor what is inside it (for a parent) or above it (for a sub-item)
    const sp = customProps(dbId).find(q => q.id === d.sub);
    if (sp) ex = new Set([x.id, ...subFamily(dbId, x, p.id === sp.id)]);
  }
  const types = { 'db-category': ['category'], 'db-project': ['project'], 'db-activity': ['activity'], 'db-task': ['task'] }[tdb];
  if (types) {
    const exclude = new Set(ex);
    if (offer) for (const y of dbItems(tdb)) if (!values.includes(y.id) && !offer(y)) exclude.add(y.id);
    openPicker({ title: o.title || p.name, types, values, exclude, back: o.back || (() => render()), onChange: () => { if (one && values.length > 1) values.splice(0, values.length - 1); changed(); } });
    return;
  }
  listPicker({ title: o.title || p.name, values, onChange: changed, back: o.back || (() => render()), one,
    items: () => dbItems(tdb).filter(y => !ex.has(y.id)).map(y => ({ id: y.id, name: itemName(y), ico: itemIco(y, true), off: offer && !values.includes(y.id) && !offer(y) })).sort((a, b) => a.name.localeCompare(b.name)),
    offered: !!offer,
    create: S.dbs.has(tdb) && !o.all ? nm => { const e = newEntry(tdb, nm); return e.id; } : null, createLabel: 'New entry in ' + dbName(tdb) });
}
// a searchable list to choose things from (entries of a database, notes)
function listPicker(o) {
  let q = '', all = false;
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  ov.innerHTML = '<div class="pkbox" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(o.title) + '</h3><button type="button" class="pkx" data-k="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search" aria-label="Search"></label>' +
    '<div class="pkl"></div><div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-k="done">Done</button></div></div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  const draw = () => {
    const items = o.items(), nq = pkNorm(q);
    const hidden = items.filter(it => it.off).length;
    const shown = items.filter(it => (all || !it.off) && (!nq || pkNorm(it.name).includes(nq)));
    let h = shown.map(it => { const on = o.values.includes(it.id); return '<div class="pkrow' + (on ? ' on' : '') + (it.off ? ' pkoff' : '') + '" data-v="' + esc(it.id) + '"><button type="button" class="pkck" data-k="tog" aria-pressed="' + on + '" aria-label="Choose ' + esc(it.name) + '">' + checkSVG + '</button>' +
      '<button type="button" class="pkmain" data-k="tog" aria-pressed="' + on + '">' + it.ico + '<span class="pknm"><span class="pkn">' + esc(it.name) + '</span>' + (it.off ? '<small>Doesn’t match the rule of this relation</small>' : '') + '</span></button></div>'; }).join('');
    if (o.create && q.trim()) h += '<div class="pkrow"><button type="button" class="pkmain pkcreate" data-k="create">' + plusSVG + ' ' + esc(o.createLabel) + ': “' + esc(q.trim()) + '”</button></div>';
    if (hidden) h += '<p class="pkmore"><button type="button" class="btn sm" data-k="all">' + (all ? 'Show only the ' + (items.length - hidden) + ' offered' : 'Show ' + plural(hidden, 'other', 'others') + ' that don’t match') + '</button></p>';
    list.innerHTML = h || '<p class="pkempty">' + (items.length ? (q ? 'Nothing called “' + esc(q) + '”.' : 'Nothing matches the rule of this relation.') : 'Nothing here yet.' + (o.create ? ' Type a name to add one.' : '')) + '</p>';
    if (!h && hidden) list.innerHTML += '<p class="pkmore"><button type="button" class="btn sm" data-k="all">Show ' + plural(hidden, 'other', 'others') + '</button></p>';
    ov.querySelector('.pkchosen').innerHTML = o.values.length ? '<span class="pkcount">' + o.values.length + ' chosen</span>' : '<span class="pkcount none">Nothing chosen yet</span>';
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); if (o.back) o.back(); };
  function onKey(e) {
    if (!ov.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q) { q = ''; input.value = ''; draw(); } else close(); }
  }
  document.addEventListener('keydown', onKey, true);
  ov.addEventListener('click', e => {
    if (e.target === ov) { close(); return; }
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k, row = b.closest('[data-v]');
    if (k === 'done') close();
    else if (k === 'all') { all = !all; draw(); }
    else if (k === 'tog' && row) {
      const id = row.dataset.v, i = o.values.indexOf(id);
      if (i >= 0) o.values.splice(i, 1); else if (o.one) o.values.splice(0, o.values.length, id); else o.values.push(id);
      o.onChange(); if (o.one && i < 0) { close(); return; } draw();
    }
    else if (k === 'create') { const id = o.create(q.trim()); q = ''; input.value = ''; if (id) { if (o.one) o.values.splice(0, o.values.length, id); else o.values.push(id); o.onChange(); } if (o.one) { close(); return; } setTimeout(draw, 0); }
  });
  input.addEventListener('input', () => { q = input.value; draw(); });
  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus(); else ov.querySelector('.pkbox').focus();
}

/* ---------- making and changing properties ---------- */
// what an existing value becomes when a property changes type
function convertValues(dbId, old, def) {
  const items = dbItems(dbId), names = id => (optOf(old, id) || {}).name;
  const text = v => OPT_TYPES.includes(old.type) ? (Array.isArray(v) ? v.map(names).filter(Boolean).join(', ') : names(v) || '') : Array.isArray(v) ? '' : typeof v === 'boolean' ? (v ? 'Yes' : '') : String(v);
  let opts = [...(def.options || [])];
  const optFor = nm => { nm = String(nm).trim(); if (!nm) return null; let o = opts.find(y => y.name.toLowerCase() === nm.toLowerCase()); if (!o) { o = { id: T.uid('o') + opts.length, name: nm.slice(0, 100), color: NEXT_COLOR(opts.length) }; if (def.type === 'status') o.g = 'todo'; opts.push(o); } return o.id; };
  const out = [];
  for (const y of items) {
    const v = (y.props || {})[old.id]; if (v == null) continue;
    let nv = null;
    if (OPT_TYPES.includes(def.type)) {
      const l = OPT_TYPES.includes(old.type) ? (Array.isArray(v) ? v : [v]).map(names).filter(Boolean) : def.type === 'multi' ? text(v).split(/\s*,\s*/) : [text(v)];
      const ids = l.map(optFor).filter(Boolean);
      nv = def.type === 'multi' ? ids : ids[0] || null;
    } else if (def.type === 'number' || def.type === 'uid') { const n = typeof v === 'number' ? v : parseFloat(String(text(v)).replace(',', '.')); nv = Number.isFinite(n) ? n : null; }
    else if (def.type === 'check') nv = typeof v === 'boolean' ? v : /^(yes|true|oui|x|1|✓)$/i.test(text(v).trim());
    else if (def.type === 'date') { const t = text(v).trim(); nv = /^\d{4}-\d{2}-\d{2}/.test(t) ? t : null; }
    else if (['text', 'url', 'email', 'phone'].includes(def.type)) nv = text(v) || null;
    else if (def.type === 'files') nv = Array.isArray(v) && v.every(s => /^img/.test(s)) ? v : null;
    out.push([y, nv]);
  }
  if (OPT_TYPES.includes(def.type) && opts.length !== (def.options || []).length) { def.options = opts; saveProp(dbId, T.propDef(def)); }
  for (const [y, nv] of out) setProp(y, def.id, nv);
}
const editableTypes = ['text', 'number', 'select', 'multi', 'status', 'date', 'check', 'url', 'email', 'phone', 'relation'];
function propEditor(dbId, pid, after, preset, opts) {
  opts = opts || {};
  if (!guard() || !unlocked(dbId)) return;
  const d = dbDef(dbId); if (!d) return;
  const old = pid ? d.props.find(q => q.id === pid) : null;
  const p = old ? JSON.parse(JSON.stringify(old)) : { id: T.uid('p'), name: '', type: 'text', options: [], ...(preset || {}) };
  if (old && old.type === 'relation') p.two = !!old.pair;
  const dbOpts = sel => allDbIds().map(id => '<option value="' + esc(id) + '"' + (id === sel ? ' selected' : '') + '>' + esc(dbName(id)) + '</option>').join('');
  const relProps = () => customProps(dbId).filter(q => q.type === 'relation');
  const sel = (id, map, cur) => '<select id="' + id + '">' + Object.entries(map).map(([k, v]) => '<option value="' + esc(k) + '"' + (String(cur) === k ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select>';
  const colors = cur => Object.fromEntries(T.OPT_COLORS.map(c => [c, c[0].toUpperCase() + c.slice(1)]));
  let chTree = p.ch ? T.filterTree(p.ch.f) : T.filterTree({});
  const area = () => {
    if (p.type === 'number') return '<label class="f">Format' + sel('peFmt', NUM_NAMES, p.fmt || 'plain') + '</label>' +
      (p.fmt === 'money' ? '<label class="f">Currency' + sel('peCur', Object.fromEntries(T.CURRENCIES.map(c => [c, c])), p.cur || 'XOF') + '</label>' : '') +
      '<label class="f">Show as' + sel('peShowAs', { num: 'Number', bar: 'Bar', ring: 'Ring' }, p.show || 'num') + '</label>' +
      (p.show === 'bar' || p.show === 'ring' ? '<div class="frow"><label class="f">Full at<input type="text" id="peDiv" type="text" inputmode="decimal" value="' + esc(p.div || 100) + '"></label><label class="f">Colour' + sel('peCol', colors(), p.col || 'green') + '</label></div>' : '');
    if (OPT_TYPES.includes(p.type)) return '<div class="f"><span>Options</span><div id="peOpts" class="peopts">' + (p.options || []).map((o, i) =>
      '<div class="peopt" data-i="' + i + '"><input type="text" value="' + esc(o.name) + '" aria-label="Option name" data-on="' + i + '"><select data-oc="' + i + '" aria-label="Colour">' + T.OPT_COLORS.map(c => '<option value="' + c + '"' + (c === o.color ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      (p.type === 'status' ? '<select data-og="' + i + '" aria-label="Group">' + T.STATUS_G.map(g => '<option value="' + g + '"' + (o.g === g ? ' selected' : '') + '>' + STATUS_NAMES[g] + '</option>').join('') + '</select>' : '') +
      '<span class="opt o-' + o.color + '">' + esc(o.name || '…') + '</span><button type="button" class="dwtx" data-od="' + i + '" aria-label="Delete this option">×</button></div>').join('') +
      '</div><button type="button" class="btn sm" id="peAddOpt">' + plusSVG + ' Add an option</button></div>' +
      '<label class="chk"><input type="checkbox" id="peAbc"' + (p.abc ? ' checked' : '') + '> List the options from A to Z</label>';
    if (p.type === 'date') return '<label class="f">Date format' + sel('peDfmt', DFMT_NAMES, p.dfmt || 'full') + '</label><label class="chk"><input type="checkbox" id="peT12"' + (p.t12 ? ' checked' : '') + '> Times in 12 hours (2:30 PM)</label>';
    if (p.type === 'uid') return '<label class="f">Prefix (optional)<input type="text" id="peUidPre" maxlength="12" value="' + esc(p.pre || '') + '" placeholder="e.g. COM gives COM-12"></label><p class="hint">Every entry gets the next number, in the order they were made. New entries get theirs on their own.</p>';
    if (p.type === 'relation') {
      const t = p.target || 'db-activity';
      let h = old ? '<p class="hint">Related to <b>' + esc(dbName(p.target)) + '</b>.</p>' : '<label class="f">Related to<select id="peTarget">' + dbOpts(t) + '</select></label>';
      if (!old || old.own !== false) h += '<label class="chk"><input type="checkbox" id="peTwo"' + (p.two ? ' checked' : '') + '> <span>Show it on <span id="peTwoName">' + esc(dbName(t)) + '</span> too</span></label>' +
        '<label class="f" id="peRevF"' + (p.two && !(old && old.pair) ? '' : ' hidden') + '>Its name there<input type="text" id="peRev" value="' + esc(p.revName || d.name) + '"></label>';
      else h += '<p class="hint">This is the other side of “' + esc((customProps(p.target).find(q => q.id === p.pair) || {}).name || '…') + '” in ' + esc(dbName(p.target)) + '.</p>';
      h += '<label class="chk"><input type="checkbox" id="peLim"' + (p.lim === 1 ? ' checked' : '') + '> Only one item</label>' +
        '<details class="pech"' + (p.ch ? ' open' : '') + '><summary>Which items to offer when you choose</summary>' +
        '<p class="hint">Leave this empty to offer everything. Otherwise only the items that match are offered (you can still show the others).</p><div id="peChF" class="fed"></div>' +
        '<label class="f">And/or a formula<textarea id="peChX" rows="2" spellcheck="false" placeholder=\'e.g. prop("Kind") == page("Type")\'>' + esc(p.ch ? p.ch.x : '') + '</textarea></label>' +
        '<p class="hint"><code>prop("…")</code> is a property of the item offered, <code>page("…")</code> a property of the page you are filling in.</p><p class="pepre" id="peChPre"></p></details>';
      return h;
    }
    if (p.type === 'rollup') {
      const rels = relProps();
      if (!rels.length) return '<p class="hint">A rollup gathers values through a relation. Add a relation property first.</p>';
      const rel = rels.find(q => q.id === p.rel) || rels[0]; p.rel = rel.id;
      const tps = allProps(rel.target).filter(q => q.id !== p.id && q.type !== 'button');
      return '<label class="f">Through the relation<select id="peRel">' + rels.map(q => '<option value="' + esc(q.id) + '"' + (q.id === p.rel ? ' selected' : '') + '>' + esc(q.name) + ' (' + esc(dbName(q.target)) + ')</option>').join('') + '</select></label>' +
        '<label class="f">Property<select id="peOf">' + tps.map(q => '<option value="' + esc(q.id) + '"' + (q.id === p.of ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select></label>' +
        '<label class="f">Calculate' + sel('peFn', ROLL_NAMES, p.fn || 'count') + '</label>';
    }
    if (p.type === 'formula') {
      return '<label class="f">Formula<textarea id="peExpr" rows="3" spellcheck="false" placeholder=\'e.g. round(prop("Read") / prop("Pages") * 100)\'>' + esc(p.expr || '') + '</textarea></label>' +
        '<div class="pechips" id="pechips" aria-label="Properties you can use">' + allProps(dbId).filter(q => q.id !== p.id && q.type !== 'button').map(q => '<button type="button" class="btn sm" data-ins="' + esc(q.name) + '">' + esc(q.name) + '</button>').join('') + '</div>' +
        '<p class="pepre" id="pePre"></p>' +
        '<details class="pehelp"><summary>What you can write</summary><p>Use <code>prop("Name")</code> for a property. Numbers, <code>"text"</code>, <code>true</code>/<code>false</code>, lists <code>[1, 2, 3]</code>; signs <code>+ - * / % ^</code>, comparisons <code>== != &lt; &gt; &lt;= &gt;=</code>, <code>and</code> <code>or</code> <code>not</code>, and <code>test ? yes : no</code>.</p>' +
        '<p>Functions can be written <code>round(x, 1)</code> or <code>x.round(1)</code>: <code>if</code>, <code>ifs</code>, <code>empty</code>, <code>concat</code>, <code>join</code>, <code>split</code>, <code>length</code>, <code>contains</code>, <code>lower</code>, <code>upper</code>, <code>trim</code>, <code>replace</code>, <code>replaceAll</code>, <code>test</code>, <code>match</code>, <code>slice</code>, <code>repeat</code>, <code>padStart</code>, <code>round</code>, <code>floor</code>, <code>ceil</code>, <code>abs</code>, <code>sqrt</code>, <code>pow</code>, <code>mod</code>, <code>sum</code>, <code>mean</code>, <code>median</code>, <code>min</code>, <code>max</code>, <code>toNumber</code>, <code>format</code>.</p>' +
        '<p>Lists: <code>map</code>, <code>filter</code>, <code>find</code>, <code>some</code>, <code>every</code>, <code>count</code>, <code>sort</code>, <code>reverse</code>, <code>unique</code>, <code>first</code>, <code>last</code>, <code>at</code>, <code>flat</code>, with <code>current</code> and <code>index</code>: <code>prop("Genre").map(current.prop("Kind"))</code>. Names: <code>let(x, 2, x * x)</code>, <code>lets(a, 1, b, 2, a + b)</code>.</p>' +
        '<p>Dates: <code>now()</code>, <code>today()</code>, <code>dateAdd(date, 3, "days")</code>, <code>dateSubtract</code>, <code>dateBetween(a, b, "days")</code>, <code>dateStart</code>, <code>dateEnd</code>, <code>formatDate(date, "DD/MM/YYYY")</code>, <code>parseDate</code>, <code>year</code>, <code>month</code>, <code>week</code>, <code>day</code> (1 Monday … 7 Sunday), <code>hour</code>, <code>minute</code>, <code>timestamp</code>.</p>' +
        '<p>Places: <code>row()</code> is where the row is in the table (1 for the first, after its filters, sorts and your order), <code>groupRow()</code> its place in its group, <code>rows()</code> how many rows there are; <code>rank(prop("Score"))</code> gives 1 to the largest (<code>rank(prop("Score"), "asc")</code>: to the smallest).</p>' +
        '<p>Times (This week, Time in all, Time spent) count in hours. A relation gives a list of pages: <code>current.prop("…")</code> reads their properties.</p></details>';
    }
    if (p.type === 'button') {
      const targets = customProps(dbId).filter(q => editableTypes.includes(q.type) && !(q.type === 'relation' && q.own === false));
      const hows = q => !q ? {} : q.type === 'check' ? { toggle: 'Tick or untick', set: 'Set to', clear: 'Clear' } : q.type === 'date' ? { today: 'Set to today', now: 'Set to now', clear: 'Clear' }
        : q.type === 'number' ? { add: 'Add', set: 'Set to', clear: 'Clear' } : q.type === 'multi' || q.type === 'relation' ? { add: 'Add', set: 'Set to', clear: 'Clear' } : { set: 'Set to', clear: 'Clear' };
      const valField = (a, i) => {
        const q = targets.find(y => y.id === a.p); if (!q || ['clear', 'toggle', 'today', 'now'].includes(a.how)) return '';
        if (OPT_TYPES.includes(q.type)) { const v = Array.isArray(a.v) ? a.v[0] : a.v; return '<select data-bv="' + i + '"><option value="">Choose…</option>' + sortedOpts(q).map(o => '<option value="' + esc(o.id) + '"' + (v === o.id ? ' selected' : '') + '>' + esc(o.name) + '</option>').join('') + '</select>'; }
        if (q.type === 'check') return '<select data-bv="' + i + '"><option value="true"' + (a.v === true || a.v === 'true' ? ' selected' : '') + '>Ticked</option><option value="false"' + (a.v === false || a.v === 'false' ? ' selected' : '') + '>Not ticked</option></select>';
        if (q.type === 'relation') { const v = Array.isArray(a.v) ? a.v : []; return '<button type="button" class="btn sm" data-brel="' + i + '">' + (v.length ? esc(v.map(id => itemName(anyItem(id))).filter(Boolean).join(', ')) : 'Choose…') + '</button>'; }
        return '<input type="text" data-bv="' + i + '" value="' + esc(Array.isArray(a.v) ? '' : a.v ?? '') + '"' + (q.type === 'number' ? ' inputmode="decimal" placeholder="e.g. 1"' : ' placeholder="Value"') + '>';
      };
      return '<label class="f">Text on the button<input type="text" id="peLabel" maxlength="60" value="' + esc(p.label || '') + '" placeholder="' + esc(p.name || 'e.g. +1 chapter') + '"></label>' +
        '<div class="f"><span>When you tap it</span><div class="frules">' + ((p.acts || []).map((a, i) => { const q = targets.find(y => y.id === a.p); return '<div class="frule"><select data-bp="' + i + '" aria-label="Property">' + targets.map(y => '<option value="' + esc(y.id) + '"' + (y.id === a.p ? ' selected' : '') + '>' + esc(y.name) + '</option>').join('') + '</select>' +
          '<select data-bh="' + i + '" aria-label="What to do">' + Object.entries(hows(q)).map(([k, v]) => '<option value="' + k + '"' + (k === a.how ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' + valField(a, i) +
          '<button type="button" class="dwtx" data-bx="' + i + '" aria-label="Remove">×</button></div>'; }).join('') || '<p class="pgnone">Nothing yet.</p>') + '</div>' +
        (targets.length ? '<button type="button" class="btn sm" id="peAddAct">' + plusSVG + ' Change a property</button>' : '<p class="hint">Add a property to change first (a number, a checkbox, a date…).</p>') + '</div>' +
        '<label class="chk"><input type="checkbox" id="peOpen"' + (p.open ? ' checked' : '') + '> Then open the page</label>';
    }
    if (['created', 'edited'].includes(p.type)) return '<p class="hint">Filled in on its own.</p>';
    if (p.type === 'completed') {
      const srcs = doneSources(dbId);
      if (!srcs.length) return '<p class="hint">Add a checkbox or a status property first. The completed time is filled in when an entry is checked, or set to a Complete status.</p>';
      const cur = srcs.find(y => y.id === p.of) || srcs.find(y => y.type === 'status') || srcs[0];
      const what = y => y.type === 'check' ? '“' + y.name + '” is checked' : '“' + y.name + '” is ' + ((y.options || []).filter(o => o.g === 'done').map(o => o.name).join(' or ') || 'Complete (it has no Complete option yet)');
      return '<label class="f">Completed when<select id="peOfDone">' + srcs.map(y => '<option value="' + esc(y.id) + '"' + (y === cur ? ' selected' : '') + '>' + esc(what(y)) + '</option>').join('') + '</select></label>' +
        '<p class="hint">Filled in on its own when an entry becomes complete, and cleared if it stops being complete. Entries that are already complete get the last time they were edited.</p>';
    }
    return '';
  };
  const typeLocked = old && old.type === 'relation';
  const typeOpts = PT_ORDER.filter(k => (!old || old.type === 'relation' || k !== 'relation') && (k !== 'completed' || !BUILTIN_DB[dbId])).map(k => '<option value="' + k + '"' + (p.type === k ? ' selected' : '') + '>' + PT_ICON[k] + '  ' + PT_NAMES[k] + ' — ' + PT_HELP[k] + '</option>').join('');
  openSheet('<h3 id="sheetTitle">' + (old ? 'Edit the property' : 'New property') + ' <small class="hint">' + esc(dbName(dbId)) + '</small></h3><form id="peForm">' +
    '<label class="f">Name<input type="text" id="peName" value="' + esc(p.name) + '" maxlength="100" required placeholder="e.g. Genre, Pages, Rating"></label>' +
    '<label class="f">Type<select id="peType"' + (typeLocked ? ' disabled' : '') + '>' + typeOpts + '</select></label>' +
    '<div id="peArea"></div>' +
    '<label class="f">Description (optional)<input type="text" id="peDesc" maxlength="300" value="' + esc(p.desc || '') + '" placeholder="Shown when you point at its name"></label>' +
    '<label class="f">On pages<select id="peVis"><option value="show"' + (!p.hide && !p.auto ? ' selected' : '') + '>Always show</option><option value="auto"' + (p.auto ? ' selected' : '') + '>Hide when empty</option><option value="hide"' + (p.hide ? ' selected' : '') + '>Always hide</option></select></label>' +
    '<p class="err" id="peErr" hidden></p>' +
    '<div class="btns">' + (old ? '<button type="button" class="btn warn left" id="peDel">Delete</button>' : '') + '<button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    const readArea = () => {
      if (q('#peFmt')) p.fmt = q('#peFmt').value;
      if (q('#peCur')) p.cur = q('#peCur').value;
      if (q('#peShowAs')) p.show = q('#peShowAs').value === 'num' ? undefined : q('#peShowAs').value;
      if (q('#peDiv')) { const n = parseFloat(q('#peDiv').value.replace(',', '.')); p.div = Number.isFinite(n) && n > 0 ? n : 100; }
      if (q('#peCol')) p.col = q('#peCol').value;
      if (q('#peAbc')) p.abc = q('#peAbc').checked;
      if (q('#peDfmt')) { p.dfmt = q('#peDfmt').value; p.t12 = q('#peT12').checked; }
      if (q('#peUidPre')) p.pre = q('#peUidPre').value.trim();
      if (q('#peTarget')) p.target = q('#peTarget').value;
      if (q('#peTwo')) { p.two = q('#peTwo').checked; if (q('#peRev')) p.revName = q('#peRev').value; }
      if (q('#peLim')) p.lim = q('#peLim').checked ? 1 : undefined;
      if (q('#peChX')) p.ch = { f: chTree, x: q('#peChX').value };
      if (q('#peRel')) { p.rel = q('#peRel').value; p.of = q('#peOf') ? q('#peOf').value : p.of; p.fn = q('#peFn').value; }
      if (q('#peExpr')) p.expr = q('#peExpr').value;
      if (q('#peLabel')) { p.label = q('#peLabel').value; p.open = q('#peOpen').checked; }
      if (q('#peOfDone')) p.of = q('#peOfDone').value;
    };
    const preview = () => {
      const el = q('#pePre'); if (!el) return;
      const first = (opts.item && anyItem(opts.item.id)) || dbItems(dbId)[0];
      if (!first) { el.textContent = ''; return; }
      const r = formula(first, { ...p, expr: q('#peExpr').value }, dbId);
      el.innerHTML = r.rt === 'err' ? '<span class="dberr">⚠ ' + esc(r.v) + '</span>' : 'With “' + esc(itemName(first)) + '”: <b>' + (typedHTML(r) || '<i>empty</i>') + '</b>';
    };
    const chPreview = () => {
      const el = q('#peChPre'); if (!el) return;
      readArea();
      const tdb = p.target || (q('#peTarget') && q('#peTarget').value), all = dbItems(tdb), first = (opts.item && anyItem(opts.item.id)) || dbItems(dbId)[0];
      if (p.ch && p.ch.x.trim()) { const a = astOf(p.ch.x); if (a.err) { el.innerHTML = '<span class="dberr">⚠ ' + esc(a.err) + '</span>'; return; } }
      const off = relOffer(dbId, T.propDef({ ...p, target: tdb, id: p.id }), first);
      const n = off ? all.filter(off).length : all.length;
      el.innerHTML = all.length ? (first ? 'For “' + esc(itemName(first)) + '”: ' : '') + '<b>' + n + ' of ' + all.length + '</b> offered.' : '';
    };
    const drawArea = () => {
      q('#peArea').innerHTML = area();
      if (q('#peExpr')) { q('#peExpr').addEventListener('input', preview); preview(); }
      if (q('#peChF')) { filterEditor(q('#peChF'), p.target || q('#peTarget').value, chTree, chPreview); q('#peChX').addEventListener('input', chPreview); chPreview(); }
    };
    drawArea();
    q('#peType').addEventListener('change', e => {
      readArea(); p.type = e.target.value;
      if (OPT_TYPES.includes(p.type) && !(p.options || []).length) p.options = p.type === 'status' ? T.propDef({ id: 'x', type: 'status' }).options : [];
      if (p.type === 'status') p.options = (p.options || []).map(o => ({ ...o, g: o.g || 'todo' }));
      if (p.type === 'button' && !p.acts) p.acts = [];
      drawArea();
    });
    sh.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'peTarget') { readArea(); chTree = T.filterTree({}); drawArea(); }
      else if (t.id === 'peTwo') { if (q('#peRevF')) q('#peRevF').hidden = !t.checked || !!(old && old.pair); }
      else if (t.id === 'peRel') { readArea(); p.of = '$title'; drawArea(); }
      else if (t.id === 'peFmt' || t.id === 'peShowAs') { readArea(); drawArea(); }
      else if (t.dataset.oc != null) { p.options[+t.dataset.oc].color = t.value; drawArea(); }
      else if (t.dataset.og != null) p.options[+t.dataset.og].g = t.value;
      else if (t.dataset.bp != null) { readArea(); const a = p.acts[+t.dataset.bp]; a.p = t.value; const qq = customProps(dbId).find(y => y.id === t.value); a.how = qq && qq.type === 'check' ? 'toggle' : qq && qq.type === 'date' ? 'today' : qq && qq.type === 'number' ? 'add' : 'set'; a.v = ''; drawArea(); }
      else if (t.dataset.bh != null) { readArea(); p.acts[+t.dataset.bh].how = t.value; drawArea(); }
      else if (t.dataset.bv != null) { const a = p.acts[+t.dataset.bv], qq = customProps(dbId).find(y => y.id === a.p); a.v = qq && qq.type === 'multi' ? (t.value ? [t.value] : []) : qq && qq.type === 'check' ? t.value === 'true' : t.value; }
    });
    sh.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.on != null) { p.options[+t.dataset.on].name = t.value; const pl = t.parentNode.querySelector('.opt'); if (pl) pl.textContent = t.value || '…'; }
      else if (t.dataset.bv != null && t.tagName === 'INPUT') p.acts[+t.dataset.bv].v = t.value;
    });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#peAddOpt,[data-od],[data-ins],#peDel,#peAddAct,[data-bx],[data-brel]'); if (!b) return;
      if (b.id === 'peAddOpt') { readArea(); p.options = [...(p.options || []), { id: T.uid('o'), name: '', color: NEXT_COLOR((p.options || []).length), ...(p.type === 'status' ? { g: 'todo' } : {}) }]; drawArea(); const ins = sh.querySelectorAll('#peOpts input'); if (ins.length) ins[ins.length - 1].focus(); }
      else if (b.dataset.od != null) { readArea(); p.options.splice(+b.dataset.od, 1); drawArea(); }
      else if (b.dataset.ins != null) { const ta = q('#peExpr'); const ins = 'prop("' + b.dataset.ins + '")'; const s0 = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, s0) + ins + ta.value.slice(ta.selectionEnd ?? s0); ta.focus(); ta.selectionStart = ta.selectionEnd = s0 + ins.length; preview(); }
      else if (b.id === 'peAddAct') { readArea(); const t0 = customProps(dbId).find(y => editableTypes.includes(y.type) && !(y.type === 'relation' && y.own === false)); p.acts = [...(p.acts || []), { p: t0.id, how: t0.type === 'check' ? 'toggle' : t0.type === 'date' ? 'today' : t0.type === 'number' ? 'add' : 'set', v: '' }]; drawArea(); }
      else if (b.dataset.bx != null) { readArea(); p.acts.splice(+b.dataset.bx, 1); drawArea(); }
      else if (b.dataset.brel != null) { readArea(); const a = p.acts[+b.dataset.brel], rp = customProps(dbId).find(y => y.id === a.p); if (!rp) return; a.v = Array.isArray(a.v) ? a.v : []; relPicker(dbId, rp, null, { values: a.v, all: true, title: rp.name, onChange: () => {}, back: () => drawArea() }); }
      else if (b.id === 'peDel') { onCloseFn = null; closeSheet(); deleteProp(dbId, old.id); }
    });
    q('#peForm').addEventListener('submit', e => {
      e.preventDefault(); readArea();
      const err = m => { q('#peErr').textContent = m; q('#peErr').hidden = false; };
      p.name = q('#peName').value.trim();
      p.desc = q('#peDesc').value.trim();
      const vis = q('#peVis').value; p.hide = vis === 'hide'; p.auto = vis === 'auto';
      if (!p.name) return err('Give the property a name.');
      if (allProps(dbId).some(y => y.id !== p.id && y.name.toLowerCase() === p.name.toLowerCase())) return err('There is already a property called “' + p.name + '” here.');
      if (OPT_TYPES.includes(p.type)) p.options = (p.options || []).filter(o => o.name.trim()).map(o => ({ ...o, name: o.name.trim() }));
      if (p.type === 'status' && !p.options.length) return err('A status needs at least one option.');
      if (p.type === 'rollup' && !p.rel) return err('Add a relation property first.');
      if (p.type === 'completed' && !doneSources(dbId).length) return err('Add a checkbox or a status property first.');
      if (p.type === 'completed' && !doneSources(dbId).some(y => y.id === p.of)) p.of = (doneSources(dbId).find(y => y.type === 'status') || doneSources(dbId)[0]).id;
      if (p.type === 'formula') { try { T.parseFormula(p.expr || ''); } catch (x) { return err('The formula has a problem: ' + x.message); } }
      if (p.type === 'relation' && p.ch && p.ch.x.trim()) { try { T.parseFormula(p.ch.x); } catch (x) { return err('The formula of “Which items to offer” has a problem: ' + x.message); } }
      if (p.type === 'button') p.acts = (p.acts || []).filter(a => a.p);
      const def = { ...p }; delete def.two; delete def.revName;
      if (old && old.type !== def.type && (old.type === 'relation' || def.type === 'relation')) return err('A relation can’t change type.');
      if (p.type === 'relation') {
        const tdb = p.target;
        if (!old) def.own = true;
        const wantPair = p.two && def.own !== false, hasPair = !!(old && old.pair);
        if (wantPair && !hasPair) { // make the other side
          const pairId = T.uid('p'), tname = (p.revName || d.name).trim() || d.name;
          def.pair = pairId;
          if (!saveProp(dbId, T.propDef(def))) return;
          let nm = tname; const taken = new Set(allProps(tdb).map(y => y.name.toLowerCase())); for (let i = 2; taken.has(nm.toLowerCase()); i++) nm = tname + ' ' + i;
          saveProp(tdb, T.propDef({ id: pairId, name: nm, type: 'relation', target: dbId, own: false, pair: def.id }));
          closeSheet(); if (after) after(def.id); return;
        }
        if (!wantPair && hasPair && def.own !== false) { // drop the other side; the values stay here
          const pairId = old.pair; delete def.pair;
          saveProp(dbId, T.propDef(def));
          const td = dbDef(tdb); if (td) saveDb(tdb, { props: td.props.filter(q2 => q2.id !== pairId) });
          closeSheet(); if (after) after(def.id); return;
        }
      }
      const changed = old && old.type !== def.type;
      const clean = T.propDef(def);
      if (!saveProp(dbId, clean)) return;
      if (changed && clean.type !== 'completed') convertValues(dbId, old, clean);
      if (clean.type === 'completed' && (!old || old.type !== 'completed' || old.of !== clean.of)) restampCompleted(dbId, clean.id);
      closeSheet(); if (after) after(def.id);
    });
    if (!old) q('#peName').focus();
    else if (opts.item && q('#peExpr')) { const ta = q('#peExpr'); ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; ta.scrollIntoView({ block: 'center' }); }
    else if (opts.item && q('#peRel')) q('#peRel').focus();
  });
}
// removes a property, and every trace of it in the views
function stripProps(id, gone) {
  const d = dbDef(id); if (!d) return;
  const keep = pid => !gone.includes(pid);
  const tree = f => ({ op: f.op, rules: f.rules.map(r => r.rules ? tree(r) : r).filter(r => r.rules ? true : keep(r.p)) });
  const om = o => Object.fromEntries(Object.entries(o).filter(([k]) => keep(k)));
  saveDb(id, { props: d.props.filter(q => keep(q.id)).map(q => q.type === 'relation' && gone.includes(q.pair) ? { ...q, pair: undefined, own: true } : q.type === 'rollup' && gone.includes(q.rel) ? { ...q, rel: '' } : q.type === 'button' ? { ...q, acts: q.acts.filter(a => keep(a.p)) } : q),
    sub: keep(d.sub) ? d.sub : '',
    views: d.views.map(v => ({ ...v, sort: v.sort.filter(s => keep(s.p)), filter: tree(v.filter), hidden: v.hidden.filter(keep), order: v.order.filter(keep), widths: om(v.widths), wrap: om(v.wrap), calc: om(v.calc),
      group: v.group && keep(v.group.p) ? v.group : null, freeze: keep(v.freeze) ? v.freeze : '$title', colors: v.colors.map(c => ({ ...c, f: tree(c.f), p: keep(c.p) ? c.p : '' })), show: v.show.filter(keep), cover: keep(v.cover) ? v.cover : '' })) });
}
function deleteProp(dbId, pid) {
  if (!unlocked(dbId)) return;
  const p = customProps(dbId).find(q => q.id === pid); if (!p) return;
  const pairDb = p.type === 'relation' && p.pair ? p.target : null;
  confirmSheet('Delete “' + p.name + '”?', 'It goes from every ' + dbOne(dbId).toLowerCase() + (BUILTIN_DB[dbId] ? '' : ' of ' + dbName(dbId)) + ', with its values.' +
    (pairDb && p.own !== false ? ' Its other side in ' + dbName(pairDb) + ' goes too.' : ''), [{ label: 'Delete', cls: 'warn', fn: () => {
      if (pairDb && p.own !== false) { if (pairDb === dbId) stripProps(dbId, [pid, p.pair]); else { stripProps(dbId, [pid]); stripProps(pairDb, [p.pair]); } }
      else { stripProps(dbId, [pid]); if (pairDb) stripProps(pairDb, []); }
      toast('Property deleted.');
    } }]);
}
function dupProp(dbId, pid, v) {
  if (!unlocked(dbId)) return;
  const p = customProps(dbId).find(q => q.id === pid); if (!p) return;
  let nm = p.name + ' (copy)'; const taken = new Set(allProps(dbId).map(y => y.name.toLowerCase())); for (let i = 2; taken.has(nm.toLowerCase()); i++) nm = p.name + ' (copy ' + i + ')';
  const c = T.propDef({ ...JSON.parse(JSON.stringify(p)), id: T.uid('p'), name: nm, pair: undefined, own: true });
  if (!saveProp(dbId, c)) return;
  if (!ROTYPES.includes(p.type) && p.type !== 'button') for (const y of dbItems(dbId)) { const val = p.type === 'relation' ? relIds(y, p) : (y.props || {})[pid]; if (val != null && !(Array.isArray(val) && !val.length)) setProp(y, c.id, val); }
  if (v) { const cols = dbColumns(dbId, v).map(q => q.id), i = cols.indexOf(pid); cols.splice(i + 1, 0, c.id); saveView(dbId, v.id, { order: cols }); }
  toast('“' + nm + '” made.');
}
function propMenu(dbId, pid) {
  const p = customProps(dbId).find(q => q.id === pid); if (!p) return;
  const mark = on => on ? '✓ ' : '    ';
  menuSheet(p.name, [['Edit the property', () => propEditor(dbId, pid)],
    [mark(!p.hide && !p.auto) + 'Always show it on pages', () => saveProp(dbId, { ...p, hide: false, auto: false })],
    [mark(p.auto) + 'Hide it when empty', () => saveProp(dbId, T.propDef({ ...p, hide: false, auto: true }))],
    [mark(p.hide) + 'Always hide it on pages', () => saveProp(dbId, T.propDef({ ...p, hide: true, auto: false }))],
    ['Open the database', () => openDb(dbId)], ['Delete the property', () => deleteProp(dbId, pid), 'warn']]);
}

/* ---------- filters ---------- */
function filterKind(p) {
  if (!p) return 'text';
  if (['title', 'text', 'url', 'email', 'phone'].includes(p.type)) return 'text';
  if (['number', 'dur', 'uid'].includes(p.type)) return 'num';
  if (p.type === 'rollup') return ['earliest', 'latest'].includes(p.fn) ? 'date' : ['list', 'ulist', 'drange'].includes(p.fn) ? 'text' : 'num';
  if (p.type === 'formula') return 'formula';
  if (['relation', 'nodes', 'tasks', 'items'].includes(p.type)) return 'rel';
  if (p.type === 'select' || p.type === 'status') return 'select';
  if (['date', 'created', 'edited', 'completed'].includes(p.type)) return 'date';
  if (p.type === 'files' || p.type === 'button') return 'files';
  return p.type; // multi, check
}
const OPS = {
  text: [['has', 'contains'], ['nothas', 'does not contain'], ['is', 'is'], ['isnot', 'is not'], ['starts', 'starts with'], ['ends', 'ends with'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  num: [['eq', '='], ['ne', '≠'], ['gt', '>'], ['lt', '<'], ['ge', '≥'], ['le', '≤'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  formula: [['has', 'contains'], ['nothas', 'does not contain'], ['is', 'is'], ['isnot', 'is not'], ['eq', '='], ['gt', '>'], ['lt', '<'], ['ge', '≥'], ['le', '≤'], ['checked', 'is true'], ['unchecked', 'is not true'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  select: [['is', 'is any of'], ['isnot', 'is none of'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  multi: [['has', 'has any of'], ['all', 'has all of'], ['nothas', 'has none of'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  date: [['is', 'is'], ['before', 'is before'], ['after', 'is after'], ['onbefore', 'is on or before'], ['onafter', 'is on or after'], ['between', 'is between'], ['within', 'is within'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  check: [['checked', 'is checked'], ['unchecked', 'is not checked']],
  rel: [['has', 'contains any of'], ['all', 'contains all of'], ['nothas', 'contains none of'], ['starts', 'has one whose name contains'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  files: [['notempty', 'is not empty'], ['empty', 'is empty']]
};
const NOVAL = ['empty', 'notempty', 'checked', 'unchecked'];
const DATE_REL = { today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday', wago: 'One week ago', wnext: 'One week from now', mago: 'One month ago', mnext: 'One month from now' };
const DATE_WITHIN = { pweek: 'the past week', pmonth: 'the past month', pyear: 'the past year', tweek: 'this week', tmonth: 'this month', tyear: 'this year', nweek: 'the next week', nmonth: 'the next month', nyear: 'the next year' };
function relDay(v) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (!DATE_REL[v]) return '';
  const d = new Date(now()); d.setHours(0, 0, 0, 0);
  if (v === 'tomorrow') d.setDate(d.getDate() + 1); else if (v === 'yesterday') d.setDate(d.getDate() - 1);
  else if (v === 'wago') d.setDate(d.getDate() - 7); else if (v === 'wnext') d.setDate(d.getDate() + 7);
  else if (v === 'mago') d.setMonth(d.getMonth() - 1); else if (v === 'mnext') d.setMonth(d.getMonth() + 1);
  return T.dayKey(d.getTime());
}
function withinRange(v) {
  const d = new Date(now()); d.setHours(0, 0, 0, 0);
  const t = T.dayKey(d.getTime()), add = (f, n) => { const x = new Date(d); if (f === 'd') x.setDate(x.getDate() + n); else if (f === 'm') x.setMonth(x.getMonth() + n); else x.setFullYear(x.getFullYear() + n); return T.dayKey(x.getTime()); };
  switch (v) {
    case 'pweek': return [add('d', -7), t]; case 'pmonth': return [add('m', -1), t]; case 'pyear': return [add('y', -1), t];
    case 'nweek': return [t, add('d', 7)]; case 'nmonth': return [t, add('m', 1)]; case 'nyear': return [t, add('y', 1)];
    case 'tweek': { const s = T.weekStart(d.getTime()); return [T.dayKey(s), T.dayKey(s + 6 * 86400000 + 3600000)]; }
    case 'tmonth': { const a = new Date(d.getFullYear(), d.getMonth(), 1), b = new Date(d.getFullYear(), d.getMonth() + 1, 0); return [T.dayKey(a.getTime()), T.dayKey(b.getTime())]; }
    case 'tyear': return [d.getFullYear() + '-01-01', d.getFullYear() + '-12-31'];
  }
  return null;
}
const ruleSet = r => NOVAL.includes(r.op) || (Array.isArray(r.v) ? r.v.length > 0 : r.v !== '' && r.v != null);
const listOfV = v => Array.isArray(v) ? v : v === '' || v == null ? [] : [v];
const upAll = (ids, p) => { const w = TV_PAR[p.id], s = new Set(), q = [...ids]; while (q.length) { const id = q.pop(); if (s.has(id) || !anyItem(id)) continue; s.add(id); q.push(...parentIds(anyItem(id))); } return [...s].filter(id => w === 1 || (w === 'n' ? S.nodes.has(id) : isTaskId(id))); };
function matches(x, f, dbId, up) { // up: a parent stands for everything inside it
  const p = findProp(dbId, f.p); if (!p) return true;
  if (!ruleSet(f)) return true; // a rule still being written lets everything through
  const k = filterKind(p);
  let raw = pval(x, p, dbId), v = raw;
  if (isTyped(v)) v = v.rt === 'err' ? null : v.rt === 'vals' ? v.v.map(([y, w]) => valText(y, v.p, v.db, w)) : v.v;
  const empty = v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));
  if (f.op === 'empty') return k === 'check' ? !v : empty;
  if (f.op === 'notempty') return k === 'check' ? !!v : !empty;
  if (f.op === 'checked') return v === true || (k !== 'check' && T.fText(v) === 'true');
  if (f.op === 'unchecked') return !(v === true || (k !== 'check' && T.fText(v) === 'true'));
  const fv = f.v;
  if (k === 'num' || (k === 'formula' && ['gt', 'lt', 'ge', 'le', 'eq', 'ne'].includes(f.op))) {
    if (empty) return f.op === 'ne';
    let a = typeof v === 'number' ? v : v instanceof Date ? v.getTime() : parseFloat(v), b = parseFloat(String(fv).replace(',', '.'));
    if (p.type === 'dur' || (isTyped(raw) && raw.rt === 'dur')) b = b * 3600000;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return { eq: a === b, ne: a !== b, gt: a > b, lt: a < b, ge: a >= b, le: a <= b }[f.op];
  }
  if (k === 'date') {
    if (empty) return false;
    const a = T.dayKey(v instanceof Date ? v.getTime() : dateMsOf(v));
    if (f.op === 'within') { const r = withinRange(fv); return !r || (a >= r[0] && a <= r[1]); }
    if (f.op === 'between') { const [s, e] = String(fv).split('/').map(relDay); return (!s || a >= s) && (!e || a <= e); }
    const b = relDay(String(fv));
    if (!b) return true;
    return { is: a === b, before: a < b, after: a > b, onbefore: a <= b, onafter: a >= b }[f.op] ?? true;
  }
  if (k === 'select') { const l = listOfV(fv); return f.op === 'is' ? l.includes(v) : !l.includes(v); }
  if (k === 'multi' || k === 'rel') {
    const have = !Array.isArray(v) ? [] : up && p.builtin && TV_PAR[p.id] ? upAll(v, p) : v, l = listOfV(fv);
    if (f.op === 'starts') { const s = pkNorm(fv); return have.some(id => pkNorm(itemName(anyItem(id))).includes(s)); }
    if (f.op === 'all') return l.every(id => have.includes(id));
    const any = l.some(id => have.includes(id));
    return f.op === 'nothas' ? !any : any;
  }
  const t = pkNorm(Array.isArray(v) ? v.join(', ') : k === 'formula' ? T.fText(v) : valText(x, p, dbId)), s = pkNorm(fv);
  if (f.op === 'has') return t.includes(s);
  if (f.op === 'nothas') return !t.includes(s);
  if (f.op === 'is') return t === s;
  if (f.op === 'isnot') return t !== s;
  if (f.op === 'starts') return t.startsWith(s);
  if (f.op === 'ends') return t.endsWith(s);
  return true;
}
function matchTree(x, tree, dbId, up) {
  const rules = tree.rules.filter(r => r.rules ? r.rules.length : ruleSet(r));
  if (!rules.length) return true;
  const ok = r => r.rules ? matchTree(x, r, dbId, up) : matches(x, r, dbId, up);
  return tree.op === 'or' ? rules.some(ok) : rules.every(ok);
}
const treeCount = t => t.rules.reduce((n, r) => n + (r.rules ? treeCount(r) : ruleSet(r) ? 1 : 0), 0);
function ruleText(dbId, f) {
  const p = findProp(dbId, f.p); if (!p) return '';
  const k = filterKind(p), op = (OPS[k].find(o => o[0] === f.op) || ['', f.op])[1];
  if (NOVAL.includes(f.op)) return p.name + ' ' + op;
  let val = f.v;
  if (k === 'select' || k === 'multi') val = listOfV(f.v).map(id => (optOf(p, id) || {}).name).filter(Boolean).join(', ');
  else if (k === 'rel' && f.op !== 'starts') val = listOfV(f.v).map(id => itemName(anyItem(id))).filter(Boolean).join(', ');
  else if (k === 'date') val = f.op === 'within' ? DATE_WITHIN[f.v] || '…' : f.op === 'between' ? String(f.v).split('/').map(s => DATE_REL[s] || (s ? T.fmtDate(s) : '…')).join(' and ') : DATE_REL[f.v] || (f.v ? T.fmtDate(f.v) : '…');
  else if (p.type === 'dur') val = f.v + ' h';
  return p.name + ' ' + op + ' ' + (val === '' || val == null ? '…' : val);
}
// A rules editor (used by view filters, colour rules and the items a relation offers). It changes `tree` in place.
function filterEditor(box, dbId, tree, onChange) {
  const props = () => allProps(dbId).filter(p => p.type !== 'button');
  const at = path => { const ix = path.split('.').filter(s => s !== '').map(Number); let g = tree; for (let i = 0; i < ix.length - 1; i++) g = g.rules[ix[i]]; return { g, i: ix[ix.length - 1] }; };
  const node = path => { if (path === '') return tree; const { g, i } = at(path); return g.rules[i]; };
  const firstRule = () => { const ps = props(), p = ps.find(q => !q.builtin) || ps[0]; return { p: p.id, op: OPS[filterKind(p)][0][0], v: '' }; };
  const valField = (f, path) => {
    const p = props().find(q => q.id === f.p); if (!p || NOVAL.includes(f.op)) return '';
    const k = filterKind(p);
    if (k === 'select' || k === 'multi') { const l = listOfV(f.v); return '<button type="button" class="btn sm fpick" data-fopt="' + path + '">' + (l.length ? l.map(id => optOf(p, id)).filter(Boolean).map(pill).join('') : 'Choose…') + '</button>'; }
    if (k === 'rel' && f.op !== 'starts') { const l = listOfV(f.v); return '<button type="button" class="btn sm fpick" data-frel="' + path + '">' + (l.length ? esc(l.map(id => itemName(anyItem(id))).filter(Boolean).join(', ')) : 'Choose…') + '</button>'; }
    if (k === 'date') {
      if (f.op === 'within') return '<select data-fv="' + path + '"><option value="">Choose…</option>' + Object.entries(DATE_WITHIN).map(([a, b]) => '<option value="' + a + '"' + (f.v === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select>';
      const one = (v, key) => { const exact = /^\d{4}-\d{2}-\d{2}$/.test(v) || v === ''; return '<select data-fdr="' + path + '" data-part="' + key + '"><option value="exact"' + (exact ? ' selected' : '') + '>Exact date</option>' + Object.entries(DATE_REL).map(([a, b]) => '<option value="' + a + '"' + (v === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select>' +
        (exact ? '<input type="date" data-fdd="' + path + '" data-part="' + key + '" value="' + esc(v) + '">' : ''); };
      if (f.op === 'between') { const [a, b] = String(f.v || '/').split('/'); return one(a || '', 0) + '<span class="fand">and</span>' + one(b || '', 1); }
      return one(String(f.v || ''), -1);
    }
    if (k === 'num') return '<input type="text" inputmode="decimal" data-fv="' + path + '" value="' + esc(f.v ?? '') + '" placeholder="' + (p.type === 'dur' ? 'hours' : 'number') + '">';
    return '<input type="text" data-fv="' + path + '" value="' + esc(f.v ?? '') + '" placeholder="' + (k === 'rel' ? 'part of a name' : 'text') + '">';
  };
  const group = (g, path, depth) => {
    const pre = path === '' ? '' : path + '.';
    const joiner = i => i === 0 ? '<span class="fwhere">Where</span>' : i === 1 ? '<select class="fjoin" data-gop="' + path + '" aria-label="And or or"><option value="and"' + (g.op === 'and' ? ' selected' : '') + '>And</option><option value="or"' + (g.op === 'or' ? ' selected' : '') + '>Or</option></select>' : '<span class="fwhere">' + (g.op === 'or' ? 'Or' : 'And') + '</span>';
    return g.rules.map((r, i) => {
      const me = pre + i;
      if (r.rules) return '<div class="frule fsubg">' + joiner(i) + '<div class="fgbox">' + group(r, me, depth + 1) + '</div><button type="button" class="dwtx" data-frm="' + me + '" aria-label="Remove this group">×</button></div>';
      const p = props().find(q => q.id === r.p), k = filterKind(p);
      return '<div class="frule">' + joiner(i) + '<select data-fp="' + me + '" aria-label="Property">' + props().map(q => '<option value="' + esc(q.id) + '"' + (q.id === r.p ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select>' +
        '<select data-fo="' + me + '" aria-label="Rule">' + OPS[k].map(([o, l]) => '<option value="' + o + '"' + (o === r.op ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>' + valField(r, me) +
        '<button type="button" class="dwtx" data-frm="' + me + '" aria-label="Remove this rule">×</button></div>';
    }).join('') + '<div class="fadds"><button type="button" class="btn sm" data-fadd="' + path + '">' + plusSVG + ' Add a rule</button>' + (depth < 2 ? '<button type="button" class="btn sm" data-fgadd="' + path + '">' + plusSVG + ' Add a group</button>' : '') + '</div>';
  };
  const draw = () => { box.innerHTML = '<div class="frules">' + (tree.rules.length ? '' : '<p class="pgnone">No rules yet.</p>') + group(tree, '', 0) + '</div>'; };
  const changed = redraw => { if (redraw) draw(); if (onChange) onChange(); };
  if (!box.dataset.fe) {
    box.dataset.fe = '1';
    box.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.fp != null) { const r = node(t.dataset.fp), p = props().find(q => q.id === t.value); r.p = t.value; r.op = OPS[filterKind(p)][0][0]; r.v = ''; changed(true); }
      else if (t.dataset.fo != null) { const r = node(t.dataset.fo), was = r.op; r.op = t.value; if ((was === 'starts') !== (t.value === 'starts') || t.value === 'within' || was === 'within' || t.value === 'between' || was === 'between') r.v = ''; changed(true); }
      else if (t.dataset.gop != null) { node(t.dataset.gop).op = t.value; changed(true); }
      else if (t.dataset.fdr != null) {
        const r = node(t.dataset.fdr), part = +t.dataset.part, v = t.value === 'exact' ? '' : t.value;
        if (part < 0) r.v = v; else { const l = String(r.v || '/').split('/'); l[part] = v; r.v = l.join('/'); if (r.v === '/') r.v = ''; }
        changed(true);
      }
      else if (t.dataset.fdd != null) { const r = node(t.dataset.fdd), part = +t.dataset.part; if (part < 0) r.v = t.value; else { const l = String(r.v || '/').split('/'); l[part] = t.value; r.v = l.join('/'); if (r.v === '/') r.v = ''; } changed(false); }
      else if (t.dataset.fv != null) { node(t.dataset.fv).v = t.value; changed(false); }
    });
    box.addEventListener('input', e => { const t = e.target; if (t.dataset.fv != null && t.tagName === 'INPUT') { node(t.dataset.fv).v = t.value; changed(false); } });
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-fadd],[data-fgadd],[data-frm],[data-fopt],[data-frel]'); if (!b) return;
      if (b.dataset.fadd != null) { node(b.dataset.fadd).rules.push(firstRule()); changed(true); }
      else if (b.dataset.fgadd != null) { node(b.dataset.fgadd).rules.push({ op: 'and', rules: [firstRule()] }); changed(true); }
      else if (b.dataset.frm != null) { const { g, i } = at(b.dataset.frm); g.rules.splice(i, 1); changed(true); }
      else if (b.dataset.fopt != null) {
        const r = node(b.dataset.fopt); r.v = listOfV(r.v);
        optionPicker(dbId, r.p, null, { pick: true, multi: true, values: r.v, title: (findProp(dbId, r.p) || {}).name, onChange: () => changed(false), back: () => draw() });
      } else if (b.dataset.frel != null) {
        const r = node(b.dataset.frel), p = findProp(dbId, r.p); r.v = listOfV(r.v);
        if (p.type === 'relation') relPicker(dbId, p, null, { values: r.v, all: true, title: p.name, onChange: () => changed(false), back: () => draw() });
        else if (p.type === 'tasks') openPicker({ title: p.name, types: ['task'], values: r.v, back: () => draw(), onChange: () => changed(false) });
        else if (p.type === 'items') openPicker({ title: p.name, types: ['category', 'project', 'activity', 'task'], values: r.v, back: () => draw(), onChange: () => changed(false) });
        else openPicker({ title: p.name, types: ['activity', 'project', 'category'], values: r.v, back: () => draw(), onChange: () => changed(false) });
      }
    });
  }
  draw();
}
function filterSheet(dbId, v) {
  v = v || curView(dbId);
  const tree = JSON.parse(JSON.stringify(v.filter));
  if (!tree.rules.length) tree.rules.push({ p: (allProps(dbId).find(q => !q.builtin) || allProps(dbId)[0]).id, op: '', v: '' }), tree.rules[0].op = OPS[filterKind(findProp(dbId, tree.rules[0].p))][0][0];
  openSheet('<h3 id="sheetTitle">Filter <small class="hint">' + esc(v.name) + '</small></h3><p class="hint">Only the rows that match are shown. Join the rules with “and” or “or”, and put rules in groups for more.</p><div id="fEd" class="fed"></div>' +
    '<div class="btns"><button type="button" class="btn left" id="fClear">Clear all</button><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="fSave">Apply</button></div>', sh => {
    filterEditor(sh.querySelector('#fEd'), dbId, tree);
    sh.addEventListener('click', e => {
      const b = e.target.closest('#fClear,#fSave'); if (!b) return;
      if (b.id === 'fClear') { closeSheet(); saveView(dbId, v.id, { filter: T.filterTree({}) }); }
      else { closeSheet(); saveView(dbId, v.id, { filter: T.filterTree(tree) }); }
    });
  });
}

/* ---------- one database, as a table ---------- */
const DB_W = { title: 260, text: 210, url: 190, email: 200, phone: 150, number: 120, select: 150, status: 150, multi: 210, date: 150, created: 170, edited: 170, check: 90, dur: 120,
  relation: 220, nodes: 220, tasks: 200, items: 230, rollup: 150, formula: 170, files: 150, uid: 100, button: 150 };
let dbState = { id: null, built: null, q: '' };
let GUT = 46;
// tables set up before 2.14 showed “Belongs to” and “Inside”: they now show Parent, with Children next to it
function viewOrder(dbId, v) {
  let o = v.order;
  if (!BUILTIN_DB[dbId] || !o.some(id => id[0] === '$')) return o;
  const has = id => o.includes(id) || v.hidden.includes(id);
  if (dbId === 'db-task' && !has('$parent')) { const i = o.findIndex(id => id === '$acts' || id === '$tparents'); if (i >= 0) o = [...o.slice(0, i), '$parent', ...o.slice(i).filter(id => id !== '$acts' && id !== '$tparents')]; }
  if (dbId !== 'db-note' && !has('$kids')) { const i = o.indexOf(dbId === 'db-task' ? '$parent' : '$parents'); if (i >= 0) o = [...o.slice(0, i + 1), '$kids', ...o.slice(i + 1)]; }
  return o;
}
function dbColumns(dbId, v) {
  v = v || curView(dbId);
  const props = allProps(dbId), order = viewOrder(dbId, v);
  const vis = p => p.id === '$title' || (!v.hidden.includes(p.id) && (p.builtin ? (order.includes(p.id) || (!order.some(id => id[0] === '$') && (BUILTIN_SHOWN[dbId] || ['$title']).includes(p.id))) : true));
  const idx = id => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
  return props.map((p, i) => [p, i]).filter(([p]) => vis(p)).sort((a, b) => (a[0].id === '$title' ? -1 : b[0].id === '$title' ? 1 : 0) || idx(a[0].id) - idx(b[0].id) || a[1] - b[1]).map(([p]) => p);
}
function setColumns(dbId, v, cols) { return saveView(dbId, v.id, x => ({ order: cols.map(p => p.id), hidden: x.hidden.filter(h => !cols.some(p => p.id === h)) })); }
const colW = (v, p) => v.widths[p.id] || DB_W[p.type] || 160;
// the order you drag rows into (each view keeps its own; the first view's is the database's)
function sortVal(x, p, dbId) {
  let v = pval(x, p, dbId);
  if (isTyped(v)) { if (v.rt === 'err') return null; if (v.rt === 'vals') return valText(x, p, dbId, v).toLowerCase() || null; v = v.v; if (v instanceof Date) return v.getTime(); if (v instanceof T.FRange) return v.s.getTime(); if (typeof v === 'boolean') return v ? 1 : 0; if (typeof v === 'number') return Number.isFinite(v) ? v : null; if (Array.isArray(v)) return T.fText(v).toLowerCase() || null; return v == null || v === '' ? null : String(v).toLowerCase(); }
  if (p.type === 'title') return itemName(x).toLowerCase() || null;
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return p.type === 'check' ? 0 : null;
  switch (p.type) {
    case 'number': case 'uid': return typeof v === 'number' ? v : parseFloat(v);
    case 'dur': return v || null;
    case 'date': case 'created': case 'edited': case 'completed': { const t = dateMsOf(v); return Number.isFinite(t) ? t : null; }
    case 'check': return v ? 1 : 0;
    case 'select': case 'status': { const l = sortedOpts(p), i = l.findIndex(o => o.id === v); return i < 0 ? null : i; }
    case 'multi': { const l = sortedOpts(p), i = l.findIndex(o => o.id === v[0]); return i < 0 ? null : i; }
    case 'files': return v.length;
    default: return valText(x, p, dbId, v).toLowerCase() || null;
  }
}
function sortRows(list, dbId, sort) {
  const ps = sort.map(s => [findProp(dbId, s.p), s.dir === 'desc' ? -1 : 1]).filter(s => s[0]);
  if (!ps.length) return list;
  const keys = new Map(list.map(x => [x.id, ps.map(([p]) => sortVal(x, p, dbId))]));
  return [...list].sort((a, b) => {
    const ka = keys.get(a.id), kb = keys.get(b.id);
    for (let i = 0; i < ps.length; i++) {
      const x = ka[i], y = kb[i];
      if (x === y) continue; if (x == null) return 1; if (y == null) return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      if (c) return c * ps[i][1];
    }
    return 0;
  });
}
function dbRows(dbId, v, all) {
  v = v || curView(dbId);
  let list = manualOrder(dbId, v);
  list = list.filter(x => matchTree(x, v.filter, dbId));
  const q = all ? '' : pkNorm(dbState.id === dbId ? dbState.q : '');
  if (q) list = list.filter(x => pkNorm(itemName(x)).includes(q));
  return sortRows(list, dbId, v.sort);
}

/* ---------- groups ---------- */
const GROUPABLE = p => p && !['title', 'files', 'button', 'uid'].includes(p.type);
function bucket(ms, by) {
  if (!Number.isFinite(ms)) return '';
  const k = T.dayKey(ms);
  if (by === 'day') return k;
  if (by === 'week') return T.dayKey(T.weekStart(ms));
  if (by === 'year') return k.slice(0, 4);
  if (by === 'rel') { const n = Math.round((T.dateMs(k) - T.dateMs(T.dayKey(now()))) / 86400000); return n < -30 ? 'r1' : n < -7 ? 'r2' : n < -1 ? 'r3' : n === -1 ? 'r4' : n === 0 ? 'r5' : n === 1 ? 'r6' : n <= 7 ? 'r7' : n <= 30 ? 'r8' : 'r9'; }
  return k.slice(0, 7); // month
}
const REL_GROUPS = { r1: 'Older', r2: 'Past 30 days', r3: 'Past 7 days', r4: 'Yesterday', r5: 'Today', r6: 'Tomorrow', r7: 'Next 7 days', r8: 'Next 30 days', r9: 'Later' };
function dbGroupKeys(x, p, dbId, g) {
  let v = pval(x, p, dbId);
  const date = ['date', 'created', 'edited', 'completed'].includes(p.type) || (isTyped(v) && v.rt === 'date') || (isTyped(v) && v.rt === 'f' && v.v instanceof Date);
  if (date) { const ms = isTyped(v) ? (v.v instanceof Date ? v.v.getTime() : v.v) : dateMsOf(v); return [bucket(ms, g.by || 'month')]; }
  if (isTyped(v)) { if (v.rt === 'f' && typeof v.v === 'boolean') return [v.v ? '1' : '0']; if ((v.rt === 'number' || v.rt === 'dur' || (v.rt === 'f' && typeof v.v === 'number')) && Number.isFinite(v.v)) v = v.v; else return [valText(x, p, dbId, v)]; }
  switch (p.type) {
    case 'select': case 'status': return [v || ''];
    case 'multi': case 'relation': case 'nodes': case 'tasks': case 'items': return Array.isArray(v) && v.length ? v : [''];
    case 'check': return [v ? '1' : '0'];
  }
  if (typeof v === 'number' || p.type === 'number' || p.type === 'dur' || p.type === 'rollup' || p.type === 'formula') {
    const n = typeof v === 'number' ? v : parseFloat(v); if (!Number.isFinite(n)) return [''];
    const size = p.type === 'dur' ? g.size * 3600000 : g.size; return ['#' + Math.floor(n / size) * size];
  }
  const t = valText(x, p, dbId, v); return [t ? t.toLowerCase().slice(0, 190) : ''];
}
function groupLabel(key, p, g, sample) {
  if (key === '') return '<span class="gnone">No ' + esc(p.name) + '</span>';
  if (OPT_TYPES.includes(p.type)) { const o = optOf(p, key); return o ? pill(o) : '<span class="gnone">Deleted option</span>'; }
  if (p.type === 'check' || (sample && sample.rt === 'f' && typeof sample.v === 'boolean')) return checkBox(key === '1') + ' <span>' + (key === '1' ? 'Checked' : 'Unchecked') + '</span>';
  if (['relation', 'nodes', 'tasks', 'items'].includes(p.type)) return relChip(key);
  if (key[0] === '#') { const n = +key.slice(1), size = g.size; return p.type === 'dur' ? esc(T.fmtDur(n) + ' – ' + T.fmtDur(n + size * 3600000)) : esc(fmtNum(n) + ' – ' + fmtNum(n + size)); }
  if (g.by === 'rel' && REL_GROUPS[key]) return esc(REL_GROUPS[key]);
  if (/^\d{4}$/.test(key)) return esc(key);
  if (/^\d{4}-\d{2}$/.test(key)) return esc(new Date(+key.slice(0, 4), +key.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return esc((g.by === 'week' ? 'Week of ' : '') + T.fmtDate(key));
  return esc(sample && sample.text || key);
}
function groupRows(rows, dbId, v) {
  const g = v.group, p = findProp(dbId, g.p); if (!p) return null;
  const m = new Map();
  for (const x of rows) for (const k of dbGroupKeys(x, p, dbId, g)) { if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  let keys = [...m.keys()];
  if (OPT_TYPES.includes(p.type)) keys = ['', ...sortedOpts(p).map(o => o.id), ...keys.filter(k => k && !optOf(p, k))];
  else if (p.type === 'check') keys = ['0', '1'];
  if (!OPT_TYPES.includes(p.type) && p.type !== 'check') {
    const val = k => k === '' ? null : k[0] === '#' ? +k.slice(1) : ['relation', 'nodes', 'tasks', 'items'].includes(p.type) ? itemName(anyItem(k)).toLowerCase() : k;
    keys.sort((a, b) => { const x = val(a), y = val(b); if (x === y) return 0; if (x == null) return -1; if (y == null) return 1; return typeof x === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); });
  }
  if (g.dir === 'desc') keys.reverse();
  if (g.dir && (OPT_TYPES.includes(p.type))) { const nm = k => k ? (optOf(p, k) || {}).name || '' : ''; keys.sort((a, b) => (a === '' ? -1 : b === '' ? 1 : 0) || nm(a).localeCompare(nm(b)) * (g.dir === 'desc' ? -1 : 1)); }
  const out = keys.map(k => ({ key: k, rows: m.get(k) || [] }));
  return { p, groups: g.hideEmpty ? out.filter(x => x.rows.length) : out.filter(x => x.rows.length || x.key !== '' || OPT_TYPES.includes(p.type)) };
}
// can a row be dragged from one group to another (which changes its value)?
const groupMovable = (dbId, p) => !!p && !p.builtin && (['select', 'status', 'multi', 'check'].includes(p.type) || (p.type === 'relation'));
function moveToGroup(x, dbId, p, from, to) {
  x = anyItem(x.id); if (!x) return;
  if (p.type === 'select' || p.type === 'status') setProp(x, p.id, to || null);
  else if (p.type === 'check') setProp(x, p.id, to === '1');
  else if (p.type === 'multi') { const l = ((x.props || {})[p.id] || []).filter(id => id !== from); if (to && !l.includes(to)) l.push(to); setProp(x, p.id, l); }
  else if (p.type === 'relation') { const l = relIds(x, p).filter(id => id !== from); if (to && !l.includes(to)) l.push(to); if (p.lim === 1) l.splice(0, l.length - 1); setRel(x, p, l); }
}
// the values a new row gets: its group, and the simple rules of the filter (like Notion)
function presetFor(dbId, v, gk) {
  const props = {};
  if (v.filter.op === 'and') for (const r of v.filter.rules) {
    if (r.rules || !ruleSet(r)) continue;
    const p = customProps(dbId).find(q => q.id === r.p); if (!p) continue;
    const l = listOfV(r.v);
    if ((p.type === 'select' || p.type === 'status') && r.op === 'is' && l.length) props[p.id] = l[0];
    else if ((p.type === 'multi' || (p.type === 'relation' && p.own !== false)) && (r.op === 'has' || r.op === 'all') && l.length) props[p.id] = r.op === 'all' ? l : [l[0]];
    else if (p.type === 'check' && r.op === 'checked') props[p.id] = true;
    else if (['text', 'url', 'email', 'phone'].includes(p.type) && r.op === 'is') props[p.id] = r.v;
    else if (p.type === 'number' && r.op === 'eq') props[p.id] = parseFloat(r.v);
  }
  let rel = null;
  if (v.group && gk != null) {
    const p = findProp(dbId, v.group.p);
    if (p && !p.builtin && gk !== '') {
      if (p.type === 'select' || p.type === 'status') props[p.id] = gk;
      else if (p.type === 'check') props[p.id] = gk === '1';
      else if (p.type === 'multi') props[p.id] = [gk];
      else if (p.type === 'relation') { if (p.own !== false) props[p.id] = [gk]; else rel = [p, gk]; }
      else if (p.type === 'date' && v.group.by === 'day') props[p.id] = gk;
    }
  }
  return { props, rel };
}

/* ---------- calculations under the columns ---------- */
function calcFns(p) {
  const k = filterKind(p), base = ['count', 'values', 'unique', 'empty', 'notempty', 'pctempty', 'pctnotempty'];
  if (p.type === 'check' || (p.type === 'formula')) return p.type === 'check' ? ['count', 'checked', 'unchecked', 'pct', 'pctun'] : [...base, 'sum', 'avg', 'median', 'min', 'max', 'range', 'checked', 'unchecked'];
  if (k === 'num') return [...base, 'sum', 'avg', 'median', 'min', 'max', 'range'];
  if (k === 'date') return [...base, 'earliest', 'latest', 'drange'];
  return base;
}
function calcHTML(rows, p, dbId, fn) {
  const r = fn === 'count' ? { rt: 'number', v: rows.length } : aggregate(rows.map(x => pval(x, p, dbId)), p, fn);
  let t = r.rt === 'date' ? (r.v ? fmtMs(r.v, false, p) : '–') : r.rt === 'pct' ? fmtNum(r.v, '1') + '%' : r.rt === 'dur' ? (r.v ? T.fmtDur(r.v) : '0') : r.rt === 'text' ? r.v || '–' : r.v == null ? '–' : fmtNum(r.v, r.fmt || (p.type === 'number' ? p.fmt : 'plain'), r.cur || p.cur);
  return '<small>' + esc(CALC_SHORT[fn]) + '</small> <b>' + esc(t) + '</b>';
}
function calcMenu(dbId, v, p) {
  menuSheet('Calculate “' + p.name + '”', [['None', () => saveView(dbId, v.id, x => { const c = { ...x.calc }; delete c[p.id]; return { calc: c }; })],
    ...calcFns(p).map(f => [(v.calc[p.id] === f ? '✓ ' : '') + (f === 'pct' ? 'Percent checked' : f === 'pctun' ? 'Percent unchecked' : ROLL_NAMES[f] || f), () => saveView(dbId, v.id, x => ({ calc: { ...x.calc, [p.id]: f } }))])]);
}

/* ---------- drawing the table ---------- */
function buildDb(dbId) {
  const d = dbDef(dbId), mine = !BUILTIN_DB[dbId];
  $('dbv').innerHTML = '<div class="dbtopc"><div class="dbhead"><button type="button" class="pgicon" data-db="icon"' + (mine ? ' aria-label="Change the icon"' : ' disabled') + '>' + dbIco(dbId, true) + '</button>' +
    (mine ? '<input class="dbname" id="dbName" maxlength="200" aria-label="Name of the database" value="' + esc(d.name) + '">' : '<h2 class="dbname">' + esc(d.name) + '</h2>') + '<span class="dblock" id="dbLock" hidden>🔒 Locked</span></div>' +
    (mine ? '<textarea class="dbdesc" id="dbDesc" rows="1" maxlength="2000" placeholder="Add a description" aria-label="Description of the database"></textarea>' : '<p class="hint dbnote">These are your ' + esc(d.name.toLowerCase()) + '. Add your own properties here; they show on every ' + esc(dbOne(dbId).toLowerCase()) + '’s page too.</p>') +
    '<div class="dbtabs" id="dbTabs" role="tablist" aria-label="Views"></div>' +
    '<div class="dbbar"><label class="findbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" id="dbFind" placeholder="Search" aria-label="Search this database"></label>' +
    '<button type="button" class="btn sm" data-db="filter" id="dbFilterB">Filter</button><button type="button" class="btn sm" data-db="sort" id="dbSortB">Sort</button><button type="button" class="btn sm" data-db="group" id="dbGroupB">Group</button><button type="button" class="btn sm" data-db="chart" id="dbChartB" hidden>' + chartSVG + ' Chart</button>' +
    '<button type="button" class="btn sm" data-db="props">Properties</button><button type="button" class="btn sm" data-db="vopts" aria-label="Options of this view" title="Options of this view">' + dotsSVG + '</button>' +
    '<span class="dbnewb"><button type="button" class="btn sm pri" data-db="new">' + plusSVG + ' New</button>' + (mine ? '<button type="button" class="btn sm pri" data-db="newmenu" aria-label="New from a template">▾</button>' : '') + '</span></div>' +
    '<div class="dbrules" id="dbRules"></div><div class="dbbulk" id="dbBulk" hidden></div>' +
    '<div class="dbfx" id="dbFx" hidden><span class="fxl" aria-hidden="true">ƒx</span><b class="fxn" id="dbFxName"></b><input type="text" class="fxi" id="dbFxIn" spellcheck="false" autocomplete="off" aria-label="Formula of this column (Enter saves it for every row)">' +
    '<span class="fxt" id="dbFxText" hidden></span><span class="fxr" id="dbFxRes" aria-live="polite"></span><button type="button" class="btn sm" id="dbFxOpen">Bigger…</button></div></div>' +
    '<div class="dbwrap" id="dbWrap"></div><p class="dbcount" id="dbCount"></p>';
  $('dbFind').value = dbState.q;
  dbState.built = dbId;
}
function drawDb() {
  const dbId = dbState.id, d = dbDef(dbId);
  if (!dbState.sel) dbState.sel = new Set();
  if (!dbState.more) dbState.more = {};
  $('dbCrumbs').innerHTML = '<button type="button" data-db="home">Databases</button><span class="sep" aria-hidden="true">›</span><span class="cur" aria-current="page">' + esc(d ? d.name : '…') + '</span>';
  if (!d) { dbState.built = null; $('dbv').innerHTML = '<p class="empty">This database doesn’t exist any more.</p><p style="text-align:center"><button type="button" class="btn" data-db="home">Go back</button></p>'; return; }
  if (dbState.built !== dbId) buildDb(dbId);
  const nm = $('dbName'); if (nm && document.activeElement !== nm && nm.value !== d.name) nm.value = d.name;
  const ds = $('dbDesc'); if (ds && document.activeElement !== ds && ds.value !== d.desc) { ds.value = d.desc; ds.style.height = 'auto'; ds.style.height = ds.scrollHeight + 'px'; }
  $('dbLock').hidden = !d.lock;
  if (ui.view === 'db') document.title = d.name + ' · Time tree';
  const v = curView(dbId);
  $('dbTabs').innerHTML = d.views.map(w => '<button type="button" role="tab" class="dbtab" data-vt="' + esc(w.id) + '" aria-selected="' + (w.id === v.id) + '">' + vtIco(w.type) + '<span>' + esc(w.name) + '</span>' + (w.id === v.id ? '<span class="dbtabm" aria-hidden="true">▾</span>' : '') + '</button>').join('') +
    '<button type="button" class="dbtab dbtabadd" data-db="addview" aria-label="Add a view" title="Add a view">' + plusSVG + '</button>';
  const nf = treeCount(v.filter), isChart = v.type === 'chart';
  $('dbSortB').hidden = $('dbGroupB').hidden = isChart; $('dbChartB').hidden = !isChart;
  $('dbFilterB').innerHTML = 'Filter' + (nf ? ' <span class="nb">' + nf + '</span>' : '');
  $('dbSortB').innerHTML = 'Sort' + (v.sort.length ? ' <span class="nb">' + v.sort.length + '</span>' : '');
  $('dbGroupB').innerHTML = 'Group' + (v.group ? ' <span class="nb">1</span>' : '');
  const simple = v.filter.op === 'and' && v.filter.rules.every(r => !r.rules);
  $('dbRules').innerHTML = [...(isChart ? [] : v.sort).map((s, i) => { const p = findProp(dbId, s.p); return p ? '<span class="rchip"><button type="button" data-db="sort">' + (s.dir === 'desc' ? '↓ ' : '↑ ') + esc(p.name) + '</button><button type="button" data-rmsort="' + i + '" aria-label="Remove this sort">×</button></span>' : ''; }),
    ...(simple ? v.filter.rules.map((f, i) => ruleSet(f) && findProp(dbId, f.p) ? '<span class="rchip f"><button type="button" data-db="filter">' + esc(ruleText(dbId, f)) + '</button><button type="button" data-rmfilter="' + i + '" aria-label="Remove this filter">×</button></span>' : '')
      : nf ? ['<span class="rchip f"><button type="button" data-db="filter">' + plural(nf, 'rule') + ' (' + (v.filter.op === 'or' ? 'any' : 'all') + ')</button><button type="button" data-rmfilter="all" aria-label="Remove the filter">×</button></span>'] : []),
    v.group && !isChart ? '<span class="rchip g"><button type="button" data-db="group">Grouped by ' + esc((findProp(dbId, v.group.p) || {}).name || '…') + '</button><button type="button" data-rmgroup="1" aria-label="Stop grouping">×</button></span>' : ''].join('');
  drawBulk(dbId);
  if (document.activeElement && document.activeElement.matches('#dbWrap .dbin')) return; // typing in a cell
  if (v.type === 'chart') drawChart(dbId, v); else if (v.type === 'gallery') drawGallery(dbId, v); else if (v.type === 'list') drawList(dbId, v); else drawTable(dbId, v);
  if (v.type !== 'table') drawCellBar();
  drawFxBar();
}
// on a narrow screen (a phone), the columns kept in place get narrower, so they never cover more than about half
// of the table and the columns you scroll to stay readable; the widths you chose are kept for wider screens
function shownWidths(dbId, v, cols, fi) {
  const ws = cols.map(c => colW(v, c)), W = $('dbWrap') ? $('dbWrap').clientWidth : 0;
  if (fi < 0 || !W) return ws;
  const room = Math.max(110, Math.round(W * 0.55) - GUT), tot = ws.slice(0, fi + 1).reduce((a, b) => a + b, 0);
  if (tot <= room) return ws;
  for (let i = 0; i <= fi; i++) ws[i] = Math.max(70, Math.floor(ws[i] * room / tot));
  return ws;
}
let shownW = 0;
addEventListener('resize', () => { // turning a phone or resizing the window: redraw only when the width changed
  const w = $('dbWrap') ? $('dbWrap').clientWidth : 0; if (!w || Math.abs(w - shownW) < 2) return; shownW = w;
  if (dbState.id && !$('v-db').hidden && curView(dbState.id).type === 'table' && !document.querySelector('#dbWrap .dbin')) drawTable(dbState.id, curView(dbState.id));
  else if (dbState.id && !$('v-db').hidden && curView(dbState.id).type === 'chart') drawChart(dbState.id, curView(dbState.id));
});
function drawTable(dbId, v) {
  GUT = COARSE.matches ? 34 : 46;
  const d = dbDef(dbId), cols = dbColumns(dbId, v), rows = dbRows(dbId, v), mine = !BUILTIN_DB[dbId];
  const wrap = $('dbWrap'), sx = wrap.scrollLeft, sy = window.scrollY;
  const hadFocus = !!(document.activeElement && document.activeElement.matches && document.activeElement.matches('#dbRows .dbc[data-c]'));
  const fi = v.freeze === 'none' ? -1 : cols.findIndex(p => p.id === v.freeze);
  const ws = shownWidths(dbId, v, cols, fi), lefts = []; let acc = GUT; cols.forEach((p, i) => { lefts[i] = acc; acc += ws[i]; });
  const frz = i => i <= fi ? ' frz' + (i === fi ? ' frzl' : '') : '', frzS = i => i <= fi ? ' style="left:' + lefts[i] + 'px"' : '';
  const gut = fi >= 0 ? ' frz' : '';
  const tmpl = GUT + 'px ' + ws.map(w => w + 'px').join(' ') + ' 44px';
  const sel = dbState.sel;
  // rows in groups, nested under their parents (sub-items), or flat
  const gr = v.group ? groupRows(rows, dbId, v) : null;
  const subP = !gr ? nestOf(dbId, v) : null;
  const searching = !!pkNorm(dbState.q);
  const gp = gr ? gr.p : null, gmove = gr && mine && !searching && groupMovable(dbId, gp);
  const drag = !searching;
  const key = vOrdKey(v);
  const colorOf = x => { for (const c of v.colors) if (!c.p && treeCount(c.f) && matchTree(x, c.f, dbId)) return c.color; return ''; };
  const cellColor = (x, p) => { for (const c of v.colors) if (c.p === p.id && treeCount(c.f) && matchTree(x, c.f, dbId)) return ' cc o-' + c.color; return ''; };
  const wrapOf = p => v.wrapAll || v.wrap[p.id] ? ' wrap' : '';
  const rowHTML = (x, depth, p, extra) => {
    const rc = colorOf(x), on = sel.has(x.id);
    return '<div class="dbr' + (S.done.has(x.id) ? ' done' : '') + (rc ? ' rc o-' + rc : '') + (on ? ' sel' : '') + '" role="row" data-id="' + esc(x.id) + '"' + (drag ? ' data-k="' + kindOf(x) + '" data-p="' + esc(p) + '" data-d="' + depth + '"' : '') + (extra || '') + '>' +
      '<div class="dbc dbg' + gut + '" role="cell">' + (drag && !COARSE.matches ? '<span class="dbgrip" title="Drag to move the row" aria-hidden="true">⠿</span>' : '') + '<button type="button" class="dbsel" data-sel="' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="Select “' + esc(itemName(x)) + '”">' + checkSVG + '</button></div>' +
      cols.map((c, i) => {
        const ro = isRO(c) && !['button', 'formula', 'rollup'].includes(c.type);
        let inner;
        if (c.type === 'title') {
          const kids = subP ? (subKids.get(x.id) || []) : [];
          inner = (subP ? '<span class="dbsub" style="--sd:' + depth + '">' + (kids.length ? '<button type="button" class="dbsubt" data-subtog="' + esc(x.id) + '" aria-expanded="' + !!(ui.dbSubOpen || {})[x.id] + '" aria-label="Show the sub-items">' + chevSVG + '</button>' : '<span class="dbsubt"></span>') + '</span>' : '') +
            '<span class="dbt">' + (v.icons ? itemIco(x, true) : '') + '<span class="dbtn">' + esc(itemName(x) || 'Untitled') + '</span>' + (kids.length ? '<small class="dbsubn">' + kids.length + '</small>' : '') + '</span><button type="button" class="dbopen" data-openrow="' + esc(x.id) + '" title="Open the page">Open</button>';
        } else inner = cellHTML(x, c, dbId);
        return '<div class="dbc t-' + c.type + (ro ? ' ro' : '') + wrapOf(c) + frz(i) + cellColor(x, c) + '" role="cell" data-c="' + esc(c.id) + '"' + frzS(i) + ' tabindex="-1">' + inner + '</div>';
      }).join('') + '<div class="dbc dbend" role="cell"></div></div>';
  };
  const calcRow = (list, gk) => {
    const any = cols.some(p => v.calc[p.id]);
    return '<div class="dbcalc' + (any ? '' : ' none') + '" role="row" data-skip>' + '<div class="dbc dbg' + gut + '" role="cell"></div>' + cols.map((p, i) => '<button type="button" class="dbcc' + frz(i) + '" role="cell" data-calc="' + esc(p.id) + '"' + frzS(i) + '>' +
      (v.calc[p.id] ? calcHTML(list, p, dbId, v.calc[p.id]) : '<span class="dbcph">Calculate</span>') + '</button>').join('') + '<div class="dbc dbend" role="cell"></div></div>';
  };
  const limit = v.limit || 1e9;
  const capped = (list, gk) => { const n = limit + (dbState.more[gk] || 0); return [list.slice(0, n), list.length - n]; };
  const moreRow = (left, gk) => left > 0 ? '<button type="button" class="dbmore" data-skip data-more="' + esc(gk) + '">Load ' + Math.min(left, limit) + ' more <small>(' + left + ' not shown)</small></button>' : '';
  const newRow = gk => mine ? '<button type="button" class="dbadd" data-skip data-db="addrow"' + (gk != null ? ' data-gk="' + esc(gk) + '"' : '') + '>' + plusSVG + ' New</button>' : '';
  let body = '', subKids = new Map();
  if (gr) {
    const closed = new Set(v.group.closed);
    for (const g of gr.groups) {
      const shut = closed.has(g.key), sample = g.rows[0] ? pval(g.rows[0], gp, dbId) : null;
      body += '<div class="dbgh' + (shut ? ' shut' : '') + '" role="row" data-gh="' + esc(g.key) + '"' + (drag ? ' data-p="' + esc(key) + '" data-d="0"' : '') + '><span class="dbghi"><button type="button" class="dbghb" data-gtog="' + esc(g.key) + '" aria-expanded="' + !shut + '">' + chevSVG +
        '<span class="dbghl">' + groupLabel(g.key, gp, v.group, isTyped(sample) ? { rt: sample.rt, v: sample.v, text: valText(g.rows[0], gp, dbId, sample) } : sample && !['select', 'status', 'multi', 'check', 'relation', 'nodes', 'tasks', 'items'].includes(gp.type) ? { text: valText(g.rows[0], gp, dbId, sample) } : null) + '</span><span class="gsn">' + g.rows.length + '</span></button>' +
        (mine ? '<button type="button" class="dbgadd" data-db="addrow" data-gk="' + esc(g.key) + '" aria-label="New in this group">' + plusSVG + '</button>' : '') + '</span></div>';
      if (shut) continue;
      const [show, left] = capped(g.rows, g.key);
      body += show.map(x => rowHTML(x, 0, key, ' data-g="' + esc(g.key) + '"')).join('') + moreRow(left, g.key) + newRow(g.key) + calcRow(g.rows, g.key);
    }
  } else if (subP) {
    const shown = new Set(rows.map(x => x.id)), tops = [];
    for (const x of rows) { const par = subP(x).find(id => shown.has(id) && id !== x.id); if (par) { if (!subKids.has(par)) subKids.set(par, []); subKids.get(par).push(x); } else tops.push(x); }
    const open = ui.dbSubOpen || {}, seen = new Set();
    const emit = (x, depth, p) => {
      if (seen.has(x.id) || depth > 12) return ''; seen.add(x.id);
      let h = rowHTML(x, depth, p);
      const kids = subKids.get(x.id);
      if (kids && open[x.id]) h += (v.sort.length ? kids : ownOrder(kids, x.id, kids)).map(c => emit(c, depth + 1, x.id)).join('') +
        (mine || dbId === 'db-task' ? '<button type="button" class="dbadd dbaddsub" data-skip data-db="addsub" data-parent="' + esc(x.id) + '" style="--sd:' + (depth + 1) + '">' + plusSVG + (mine ? ' New sub-item' : ' New subtask') + '</button>' : '');
      return h;
    };
    const [show, left] = capped(tops, '');
    body = show.map(x => emit(x, 0, key)).join('') + moreRow(left, '') + newRow(null) + calcRow(rows, '');
  } else {
    const [show, left] = capped(rows, '');
    body = show.map(x => rowHTML(x, 0, key)).join('') + moreRow(left, '') + newRow(null) + calcRow(rows, '');
  }
  const allSel = rows.length && rows.every(x => sel.has(x.id));
  wrap.innerHTML = '<div class="dbtable' + (v.lines ? '' : ' nolines') + (sel.size ? ' selecting' : '') + '" role="table" aria-label="' + esc(d.name) + '" style="--g:' + tmpl + '">' +
    '<div class="dbhr" role="row"><div class="dbh dbg' + gut + '" role="columnheader"><button type="button" class="dbsel" data-selall aria-pressed="' + !!allSel + '" aria-label="Select all">' + checkSVG + '</button></div>' +
    cols.map((p, i) => '<div class="dbh' + frz(i) + '" role="columnheader" data-col="' + esc(p.id) + '"' + frzS(i) + '><button type="button" class="dbhb" data-colm="' + esc(p.id) + '"' + (p.desc ? ' title="' + esc(p.desc) + '"' : '') + '><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span class="dbhn">' + esc(p.name) + '</span>' +
      (v.sort.find(s => s.p === p.id) ? '<span class="sorted" aria-label="sorted">' + (v.sort.find(s => s.p === p.id).dir === 'desc' ? '↓' : '↑') + '</span>' : '') + '</button><span class="dbrz" data-rz="' + esc(p.id) + '" title="Drag to change the width; double-click to fit it to the content"></span></div>').join('') +
      '<button type="button" class="dbh dbplus" data-db="addprop" aria-label="Add a property" title="Add a property">' + plusSVG + '</button></div>' +
    '<div class="dbrows" id="dbRows" role="rowgroup"' + (gr ? ' data-grouped' : '') + '>' + body + '</div></div>';
  fillImages(wrap);
  wrap.scrollLeft = sx; wrap.classList.toggle('hscr', wrap.scrollLeft > 1); if (Math.abs(window.scrollY - sy) > 2 && ui.view === 'db') window.scrollTo(0, sy);
  paintCells(!!dbState.wantFocus || hadFocus); dbState.wantFocus = false;
  if (!dbState.cell) { const first = wrap.querySelector('#dbRows .dbc[data-c]'); if (first) first.tabIndex = 0; }
  const all = dbItems(dbId).length;
  $('dbCount').textContent = rows.length === all ? plural(all, BUILTIN_DB[dbId] ? 'item' : 'entry', BUILTIN_DB[dbId] ? 'items' : 'entries') : rows.length + ' of ' + all + ' shown';
}
// the rows of one list, in order: what a drag numbers when it has to
LISTS.dbRows = p => {
  const dbId = dbState.id; if (!dbId) return [];
  const v = curView(dbId);
  if (p === vOrdKey(v)) return manualOrder(dbId, v);
  const par = nestOf(dbId, v, true);
  const kids = par ? dbItems(dbId).filter(y => par(y).includes(p)) : [];
  return ownOrder(kids, p, kids);
};
const dbDragOK = () => !!dbState.id && !pkNorm(dbState.q);
// a row dropped among groups: its group (and so its value) and its place

/* ---------- sorts, groups, properties, view options ---------- */
function sortSheet(dbId, v) {
  v = v || curView(dbId);
  const rules = v.sort.map(s => ({ ...s })), props = allProps(dbId).filter(p => p.type !== 'button');
  const html = () => '<h3 id="sheetTitle">Sort <small class="hint">' + esc(v.name) + '</small></h3>' + (BUILTIN_DB[dbId] ? '' : '<p class="hint">With no sort, the table keeps the order you drag the rows into. The first sort counts most.</p>') + '<div class="frules">' + (rules.length ? rules.map((s, i) =>
    '<div class="frule"><select data-sp="' + i + '" aria-label="Property">' + props.map(q => '<option value="' + esc(q.id) + '"' + (q.id === s.p ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select>' +
    '<select data-sd="' + i + '" aria-label="Direction"><option value="asc"' + (s.dir === 'asc' ? ' selected' : '') + '>Ascending ↑</option><option value="desc"' + (s.dir === 'desc' ? ' selected' : '') + '>Descending ↓</option></select>' +
    '<button type="button" class="dwtx" data-sm="' + i + '" data-dir="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="dwtx" data-sm="' + i + '" data-dir="1" aria-label="Move down"' + (i < rules.length - 1 ? '' : ' disabled') + '>↓</button>' +
    '<button type="button" class="dwtx" data-sx="' + i + '" aria-label="Remove">×</button></div>').join('') : '<p class="pgnone">No sort.</p>') + '</div>' +
    '<button type="button" class="btn sm" id="sAdd">' + plusSVG + ' Add a sort</button><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="sSave">Apply</button></div>';
  openSheet(html(), sh => {
    const redraw = () => { sh.innerHTML = html(); };
    sh.addEventListener('change', e => { const t = e.target; if (t.dataset.sp != null) rules[+t.dataset.sp].p = t.value; else if (t.dataset.sd != null) rules[+t.dataset.sd].dir = t.value; });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#sAdd,[data-sx],[data-sm],#sSave'); if (!b) return;
      if (b.id === 'sAdd') { rules.push({ p: (props.find(q => !rules.some(r => r.p === q.id)) || props[0]).id, dir: 'asc' }); redraw(); }
      else if (b.dataset.sx != null) { rules.splice(+b.dataset.sx, 1); redraw(); }
      else if (b.dataset.sm != null) { const i = +b.dataset.sm, j = i + +b.dataset.dir; [rules[i], rules[j]] = [rules[j], rules[i]]; redraw(); }
      else { closeSheet(); saveView(dbId, v.id, { sort: rules }); }
    });
  });
}
function groupSheet(dbId, v) {
  v = v || curView(dbId);
  const g = v.group ? { ...v.group } : { p: '', by: 'month', size: 10, hideEmpty: false, dir: '', closed: [] };
  const props = allProps(dbId).filter(GROUPABLE);
  const html = () => {
    const p = props.find(q => q.id === g.p), k = p ? filterKind(p) : '';
    return '<h3 id="sheetTitle">Group <small class="hint">' + esc(v.name) + '</small></h3><p class="hint">Rows are shown in groups, one per value. Drag a row to another group to change its value.</p><form>' +
      '<label class="f">Group by<select id="gP"><option value="">Nothing</option>' + props.map(q => '<option value="' + esc(q.id) + '"' + (q.id === g.p ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select></label>' +
      (k === 'date' ? '<label class="f">One group per<select id="gBy">' + [['rel', 'Relative (today, past 7 days…)'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([a, b]) => '<option value="' + a + '"' + ((g.by || 'month') === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>' : '') +
      (k === 'num' || (p && (p.type === 'formula' || p.type === 'rollup')) ? '<label class="f">Size of each group' + (p && p.type === 'dur' ? ' (hours)' : '') + '<input id="gSize" type="text" inputmode="decimal" value="' + esc(g.size) + '"></label>' : '') +
      (p ? '<label class="f">Order of the groups<select id="gDir"><option value=""' + (!g.dir ? ' selected' : '') + '>' + (OPT_TYPES.includes(p.type) ? 'As the options are' : 'Smallest or oldest first') + '</option><option value="asc"' + (g.dir === 'asc' ? ' selected' : '') + '>A → Z</option><option value="desc"' + (g.dir === 'desc' ? ' selected' : '') + '>Z → A (or newest first)</option></select></label>' +
        '<label class="chk"><input type="checkbox" id="gHide"' + (g.hideEmpty ? ' checked' : '') + '> Hide the empty groups</label>' : '') +
      '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Apply</button></div></form>';
  };
  openSheet(html(), sh => {
    const read = () => { const q = s => sh.querySelector(s); if (q('#gBy')) g.by = q('#gBy').value; if (q('#gSize')) { const n = parseFloat(q('#gSize').value.replace(',', '.')); g.size = n > 0 ? n : 10; } if (q('#gDir')) g.dir = q('#gDir').value; if (q('#gHide')) g.hideEmpty = q('#gHide').checked; };
    sh.addEventListener('change', e => { if (e.target.id === 'gP') { read(); g.p = e.target.value; g.closed = []; if (g.p) { const p = props.find(q => q.id === g.p); if (filterKind(p) === 'date' && !g.by) g.by = 'month'; } sh.innerHTML = html(); } });
    sh.addEventListener('submit', e => { e.preventDefault(); read(); closeSheet(); saveView(dbId, v.id, { group: g.p ? g : null }); });
  });
}
function cardPropsSheet(dbId) {
  const html = () => {
    const v = curView(dbId), on = v.show.map(id => findProp(dbId, id)).filter(p => p && p.id !== '$title'), rest = allProps(dbId).filter(p => p.id !== '$title' && !v.show.includes(p.id));
    const row = (p, i) => '<div class="psrow"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span class="psn">' + esc(p.name) + (p.builtin ? '' : ' <small>' + PT_NAMES[p.type] + '</small>') + '</span>' +
      (i >= 0 ? '<button type="button" class="dwtx" data-cm="' + i + '" data-dir="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="dwtx" data-cm="' + i + '" data-dir="1" aria-label="Move down"' + (i < on.length - 1 ? '' : ' disabled') + '>↓</button>' : '') +
      '<button type="button" class="btn sm" data-cs="' + esc(p.id) + '">' + (i >= 0 ? 'Hide' : 'Show') + '</button>' + (p.builtin ? '' : '<button type="button" class="btn sm" data-pe="' + esc(p.id) + '">Edit</button>') + '</div>';
    return '<h3 id="sheetTitle">Properties <small class="hint">' + esc(v.name) + '</small></h3><p class="hint">Shown on the ' + (v.type === 'gallery' ? 'cards' : 'items') + ' under the title, in this order (empty values are left out):</p><div class="pslist">' + (on.length ? on.map(row).join('') : '<p class="pgnone">Only the title.</p>') + '</div>' +
      '<p class="hint">Not shown:</p><div class="pslist">' + rest.map(p => row(p, -1)).join('') + '</div>' +
      '<div class="btns"><button type="button" class="btn left" id="psNew">' + plusSVG + ' New property</button><button type="button" class="btn pri" data-x>Done</button></div>';
  };
  openSheet(html(), sh => {
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-cm],[data-cs],[data-pe],#psNew'); if (!b) return;
      if (b.id === 'psNew') { closeSheet(); propEditor(dbId, null, nid => saveView(dbId, curView(dbId).id, x => ({ show: [...x.show, nid] }))); return; }
      if (b.dataset.pe) { closeSheet(); propEditor(dbId, b.dataset.pe); return; }
      const v = curView(dbId), l = v.show.filter(id => findProp(dbId, id) && id !== '$title');
      if (b.dataset.cm != null) { const i = +b.dataset.cm, j = i + +b.dataset.dir; [l[i], l[j]] = [l[j], l[i]]; saveView(dbId, v.id, { show: l }); }
      else { const id = b.dataset.cs; saveView(dbId, v.id, { show: l.includes(id) ? l.filter(y => y !== id) : [...l, id] }); }
      setTimeout(() => { const y = sh.scrollTop; sh.innerHTML = html(); sh.scrollTop = y; }, 0);
    });
  });
}
function propsSheet(dbId) {
  if (curView(dbId).type !== 'table') return cardPropsSheet(dbId);
  const v0 = curView(dbId);
  const html = () => {
    const v = curView(dbId), cols = dbColumns(dbId, v), shown = new Set(cols.map(p => p.id));
    const rest = allProps(dbId).filter(p => !shown.has(p.id));
    const row = (p, on, i) => '<div class="psrow"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span class="psn">' + esc(p.name) + (p.builtin ? '' : ' <small>' + PT_NAMES[p.type] + (p.hide ? ' · hidden on pages' : p.auto ? ' · hidden on pages when empty' : '') + '</small>') + '</span>' +
      (on && p.id !== '$title' ? '<button type="button" class="dwtx" data-pm="' + i + '" data-dir="-1" aria-label="Move left"' + (i <= 1 ? ' disabled' : '') + '>↑</button><button type="button" class="dwtx" data-pm="' + i + '" data-dir="1" aria-label="Move right"' + (i >= cols.length - 1 ? ' disabled' : '') + '>↓</button>' : '') +
      (p.id === '$title' ? '' : '<button type="button" class="btn sm" data-ps="' + esc(p.id) + '">' + (on ? 'Hide' : 'Show') + '</button>') +
      (p.builtin ? '' : '<button type="button" class="btn sm" data-pe="' + esc(p.id) + '">Edit</button>') + '</div>';
    return '<h3 id="sheetTitle">Properties <small class="hint">' + esc(v.name) + '</small></h3><p class="hint">Shown in this view, in this order:</p><div class="pslist">' + cols.map((p, i) => row(p, true, i)).join('') + '</div>' +
      (rest.length ? '<p class="hint">Hidden in this view:</p><div class="pslist">' + rest.map(p => row(p, false, -1)).join('') + '</div>' : '') +
      '<div class="btns"><button type="button" class="btn left" id="psNew">' + plusSVG + ' New property</button><button type="button" class="btn pri" data-x>Done</button></div>';
  };
  openSheet(html(), sh => {
    const redraw = () => { const y = sh.scrollTop; sh.innerHTML = html(); sh.scrollTop = y; };
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-pm],[data-ps],[data-pe],#psNew'); if (!b) return;
      if (b.id === 'psNew') { closeSheet(); propEditor(dbId, null); return; }
      if (b.dataset.pe) { closeSheet(); propEditor(dbId, b.dataset.pe); return; }
      const v = curView(dbId), cols = dbColumns(dbId, v);
      if (b.dataset.pm != null) { const i = +b.dataset.pm, j = i + +b.dataset.dir; if (j < 1 || j >= cols.length) return; [cols[i], cols[j]] = [cols[j], cols[i]]; setColumns(dbId, v, cols); }
      else if (b.dataset.ps) {
        const id = b.dataset.ps, on = cols.some(p => p.id === id);
        if (on) saveView(dbId, v.id, x => ({ order: cols.filter(p => p.id !== id).map(p => p.id), hidden: [...new Set([...x.hidden, id])] }));
        else saveView(dbId, v.id, x => ({ order: [...cols.map(p => p.id), id], hidden: x.hidden.filter(h => h !== id) }));
      }
      setTimeout(redraw, 0);
    });
  });
  return v0;
}
// options of a view: how rows load and look, colours, how pages open
function viewOptions(dbId, vid) {
  const v = () => dbDef(dbId).views.find(w => w.id === vid) || curView(dbId);
  const d = dbDef(dbId), cols = dbColumns(dbId, v());
  const html = () => {
    const w = v();
    const tab = w.type === 'table', files = customProps(dbId).filter(p => p.type === 'files');
    return '<h3 id="sheetTitle">View options</h3><form id="voForm"><label class="f">Name<input type="text" id="voName" maxlength="80" value="' + esc(w.name) + '"></label>' +
      '<label class="f">Layout<select id="voType">' + Object.entries(VT_NAMES).map(([a, b]) => '<option value="' + a + '"' + (w.type === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>' +
      (w.type === 'chart' ? '<p><button type="button" class="btn sm" id="voChart">' + chartSVG + ' Chart settings…</button></p>' : '') +
      (w.type === 'gallery' ? '<label class="f">Size of the cards<select id="voCard">' + [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([a, b]) => '<option value="' + a + '"' + (w.card === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>' +
        '<label class="f">Picture on the cards<select id="voCover"><option value=""' + (!w.cover ? ' selected' : '') + '>The first picture in the page</option>' + files.map(p => '<option value="' + esc(p.id) + '"' + (w.cover === p.id ? ' selected' : '') + '>The first of “' + esc(p.name) + '”</option>').join('') + '<option value="none"' + (w.cover === 'none' ? ' selected' : '') + '>No picture</option></select></label>' +
        '<label class="chk"><input type="checkbox" id="voFit"' + (w.fit ? ' checked' : '') + '> Show the whole picture (don’t crop it)</label>' : '') +
      '<label class="f">Show at first<select id="voLimit">' + [[25, '25 rows'], [50, '50 rows'], [100, '100 rows'], [0, 'All the rows']].map(([a, b]) => '<option value="' + a + '"' + (w.limit === a ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>' +
      (tab ? '<label class="f">Keep in place when you scroll sideways<select id="voFreeze"><option value="none"' + (w.freeze === 'none' ? ' selected' : '') + '>No column</option>' + cols.map(p => '<option value="' + esc(p.id) + '"' + (w.freeze === p.id ? ' selected' : '') + '>Up to “' + esc(p.name) + '”</option>').join('') + '</select></label>' +
      '<label class="chk"><input type="checkbox" id="voWrap"' + (w.wrapAll ? ' checked' : '') + '> Wrap the text of every column</label>' : '') +
      '<label class="chk"><input type="checkbox" id="voIcons"' + (w.icons ? ' checked' : '') + '> Show the icons of the pages</label>' +
      (tab ? '<label class="chk"><input type="checkbox" id="voLines"' + (w.lines ? ' checked' : '') + '> Lines between the columns</label>' : '') +
      '<label class="f">Open the pages<select id="voOpen"><option value="page"' + (w.open === 'page' ? ' selected' : '') + '>As a full page</option><option value="side"' + (w.open === 'side' ? ' selected' : '') + '>In a side panel (on a wide screen)</option></select></label>' +
      ((d.sub || NEST_DB[dbId]) && tab ? '<label class="f">' + (BUILTIN_DB[dbId] ? 'Children' : 'Sub-items') + '<select id="voSubs"><option value="nested"' + (w.subs === 'nested' ? ' selected' : '') + '>Under their parent</option><option value="flat"' + (w.subs === 'flat' ? ' selected' : '') + '>All in one list</option></select></label>' : '') +
      '<div class="f"><span>Colours</span><div class="pslist">' + (w.colors.length ? w.colors.map((c, i) => '<div class="psrow"><span class="opt o-' + c.color + '">' + esc(c.color) + '</span><span class="psn">' + (c.p ? 'The “' + esc((findProp(dbId, c.p) || {}).name || '…') + '” cell' : tab ? 'The whole row' : 'The whole ' + (w.type === 'gallery' ? 'card' : 'item')) + ' when ' + esc(treeText(dbId, c.f) || 'always') + '</span>' +
        '<button type="button" class="btn sm" data-ce="' + i + '">Edit</button><button type="button" class="dwtx" data-cx="' + i + '" aria-label="Remove">×</button></div>').join('') : '<p class="pgnone">No colours. Colour the rows (or one cell) that match rules.</p>') + '</div>' +
      '<button type="button" class="btn sm" id="voAddC">' + plusSVG + ' Add a colour</button></div>' +
      '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>';
  };
  openSheet(html(), sh => {
    const q = s => sh.querySelector(s);
    const read = () => ({ name: q('#voName').value.trim() || v().name, type: q('#voType').value, limit: +q('#voLimit').value, icons: q('#voIcons').checked, open: q('#voOpen').value,
      ...(q('#voFreeze') ? { freeze: q('#voFreeze').value, wrapAll: q('#voWrap').checked, lines: q('#voLines').checked } : {}),
      ...(q('#voSubs') ? { subs: q('#voSubs').value } : {}), ...(q('#voCard') ? { card: q('#voCard').value, cover: q('#voCover').value, fit: q('#voFit').checked } : {}) });
    sh.addEventListener('change', e => { if (e.target.id === 'voType') { const r = read(); saveView(dbId, vid, x => ({ ...r, ...(r.type === 'chart' && !x.chart.x ? { chart: { ...x.chart, ...chartDefaults(dbId) } } : {}) })); sh.innerHTML = html(); } });
    sh.addEventListener('click', e => {
      if (e.target.closest('#voChart')) { saveView(dbId, vid, read()); chartSheet(dbId, vid); return; }
      const b = e.target.closest('[data-ce],[data-cx],#voAddC'); if (!b) return;
      const patch = read();
      if (b.dataset.cx != null) { saveView(dbId, vid, x => ({ ...patch, colors: x.colors.filter((c, i) => i !== +b.dataset.cx) })); sh.innerHTML = html(); return; }
      saveView(dbId, vid, patch);
      colorRule(dbId, vid, b.dataset.ce != null ? +b.dataset.ce : -1);
    });
    sh.addEventListener('submit', e => { e.preventDefault(); const patch = read(); closeSheet(); saveView(dbId, vid, patch); });
  });
}
function treeText(dbId, t) {
  const parts = t.rules.map(r => r.rules ? '(' + treeText(dbId, r) + ')' : ruleSet(r) ? ruleText(dbId, r) : '').filter(Boolean);
  return parts.join(t.op === 'or' ? ' or ' : ' and ');
}
function colorRule(dbId, vid, i) {
  const v = dbDef(dbId).views.find(w => w.id === vid); if (!v) return;
  const c = i >= 0 ? JSON.parse(JSON.stringify(v.colors[i])) : { color: 'yellow', p: '', f: T.filterTree({}) };
  if (!c.f.rules.length) { const p = allProps(dbId).find(q => !q.builtin) || allProps(dbId)[0]; c.f.rules.push({ p: p.id, op: OPS[filterKind(p)][0][0], v: '' }); }
  openSheet('<h3 id="sheetTitle">' + (i >= 0 ? 'Change the colour' : 'New colour') + '</h3><form><div class="f"><span>Colour</span><div class="optcols" id="crCols">' + T.OPT_COLORS.map(k => '<button type="button" class="opt o-' + k + (k === c.color ? ' on' : '') + '" data-cc="' + k + '" aria-label="' + k + '" aria-pressed="' + (k === c.color) + '"></button>').join('') + '</div></div>' +
    '<label class="f">What it colours<select id="crP"><option value="">The whole ' + (v.type === 'table' ? 'row' : v.type === 'gallery' ? 'card' : 'item') + '</option>' + (v.type === 'table' ? dbColumns(dbId, v) : []).map(p => '<option value="' + esc(p.id) + '"' + (c.p === p.id ? ' selected' : '') + '>The “' + esc(p.name) + '” cell</option>').join('') + '</select></label>' +
    '<p class="hint">When the row matches:</p><div id="crEd" class="fed"></div><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    filterEditor(sh.querySelector('#crEd'), dbId, c.f);
    sh.querySelector('#crCols').addEventListener('click', e => { const b = e.target.closest('[data-cc]'); if (!b) return; c.color = b.dataset.cc; for (const x of sh.querySelectorAll('[data-cc]')) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); } });
    sh.addEventListener('submit', e => {
      e.preventDefault(); c.p = sh.querySelector('#crP').value;
      closeSheet();
      saveView(dbId, vid, x => ({ colors: i >= 0 ? x.colors.map((y, j) => j === i ? c : y) : [...x.colors, c] }));
      viewOptions(dbId, vid);
    });
  }, { onClose: replaced => { if (!replaced) setTimeout(() => { if ($('modal').hidden) viewOptions(dbId, vid); }, 0); } });
}
function addView(dbId) {
  if (!unlocked(dbId)) return;
  const d = dbDef(dbId);
  openSheet('<h3 id="sheetTitle">New view</h3><form><div class="f"><span>Layout</span><div class="vtpick" role="radiogroup">' + Object.entries(VT_NAMES).map(([k, n], i) => '<label class="vtopt"><input type="radio" name="nvType" value="' + k + '"' + (i ? '' : ' checked') + '>' + vtIco(k) + '<span>' + n + '</span></label>').join('') + '</div></div>' +
    '<label class="f">Name<input type="text" id="nvName" maxlength="80" value="Table ' + (d.views.length + 1) + '" required></label>' +
    '<p class="hint">A view is another way to look at the same entries, with its own filters, sorts, groups and order.</p>' +
    '<label class="chk"><input type="checkbox" id="nvCopy"> Start from the settings of “' + esc(curView(dbId).name) + '”</label>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Make it</button></div></form>', sh => {
    sh.addEventListener('change', e => { if (e.target.name === 'nvType') { const nm = sh.querySelector('#nvName'); if (/^(Table|Gallery|List|Chart)( \d+)?$/.test(nm.value)) nm.value = VT_NAMES[e.target.value] + ' ' + (d.views.length + 1); } });
    sh.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const type = (sh.querySelector('[name=nvType]:checked') || {}).value || 'table', name = sh.querySelector('#nvName').value.trim() || VT_NAMES[type], id = T.uid('v');
      const base = sh.querySelector('#nvCopy').checked ? { ...JSON.parse(JSON.stringify(curView(dbId))), group: curView(dbId).group ? { ...curView(dbId).group } : null } : {};
      closeSheet();
      const chart = type === 'chart' ? { ...chartDefaults(dbId), ...(base.chart && base.chart.x ? base.chart : {}) } : base.chart;
      saveDb(dbId, { views: [...dbDef(dbId).views, T.viewDef({ ...base, id, name, type, ...(chart ? { chart } : {}) })] });
      setCurView(dbId, id);
      if (type === 'chart') setTimeout(() => chartSheet(dbId, id), 0);
    });
  });
}
function viewMenu(dbId, vid) {
  const d = dbDef(dbId), v = d.views.find(w => w.id === vid), i = d.views.indexOf(v); if (!v) return;
  const move = j => { if (!unlocked(dbId)) return; const l = [...d.views]; [l[i], l[j]] = [l[j], l[i]]; saveDb(dbId, { views: l }); };
  const items = [['View options…', () => viewOptions(dbId, vid)],
    ['Duplicate this view', () => { if (!unlocked(dbId)) return; const id = T.uid('v'); saveDb(dbId, { views: [...d.views.slice(0, i + 1), T.viewDef({ ...JSON.parse(JSON.stringify(v)), id, name: copyName(v.name) }), ...d.views.slice(i + 1)] }); setCurView(dbId, id); }]];
  if (i > 0) items.push(['Move left', () => move(i - 1)]);
  if (i < d.views.length - 1) items.push(['Move right', () => move(i + 1)]);
  if (d.views.length > 1) items.push(['Delete this view', () => { if (!unlocked(dbId)) return; confirmSheet('Delete the view “' + v.name + '”?', 'Only the view goes: its filters, sorts and settings. The entries stay.', [{ label: 'Delete', cls: 'warn', fn: () => { const l = dbDef(dbId).views.filter(w => w.id !== vid); saveDb(dbId, { views: l }); setCurView(dbId, l[Math.max(0, i - 1)].id); } }]); }, 'warn']);
  menuSheet(v.name, items);
}
function colMenu(dbId, pid) {
  const p = findProp(dbId, pid); if (!p) return;
  const v = curView(dbId), cols = dbColumns(dbId, v), i = cols.findIndex(c => c.id === pid), mine = !BUILTIN_DB[dbId];
  const items = [];
  if (!p.builtin) items.push(['Edit the property', () => propEditor(dbId, pid)]);
  if (pid === '$title' && mine) items.push(['Rename the title column', () => renameTitle(dbId)]);
  if (p.desc) items.push(['ⓘ ' + p.desc, () => {}]);
  items.push(['Sort ascending ↑', () => saveView(dbId, v.id, { sort: [{ p: pid, dir: 'asc' }] })], ['Sort descending ↓', () => saveView(dbId, v.id, { sort: [{ p: pid, dir: 'desc' }] })]);
  if (p.type !== 'button') items.push(['Filter by “' + p.name + '”', () => { const k = filterKind(p); if (saveView(dbId, v.id, x => ({ filter: { op: x.filter.op, rules: [...x.filter.rules, { p: pid, op: OPS[k][0][0], v: '' }] } }))) setTimeout(() => filterSheet(dbId), 0); }]);
  if (GROUPABLE(p)) items.push(v.group && v.group.p === pid ? ['Stop grouping', () => saveView(dbId, v.id, { group: null })] : ['Group by “' + p.name + '”', () => saveView(dbId, v.id, { group: { p: pid, by: 'month', size: 10, hideEmpty: false, dir: '', closed: [] } })]);
  if (p.type !== 'button') items.push(['Calculate…', () => calcMenu(dbId, v, p)]);
  items.push([v.wrap[pid] ? 'Don’t wrap the text' : 'Wrap the text', () => saveView(dbId, v.id, x => { const w = { ...x.wrap }; if (w[pid]) delete w[pid]; else w[pid] = true; return { wrap: w }; })]);
  items.push(v.freeze === pid ? ['Unfreeze', () => saveView(dbId, v.id, { freeze: 'none' })] : ['Freeze up to here', () => saveView(dbId, v.id, { freeze: pid })]);
  items.push(['Fit the width to the content', () => fitCols(dbId, [pid])], ['Fit every column to its content', () => fitCols(dbId, cols.map(c => c.id))]);
  if (v.widths[pid]) items.push(['Back to the normal width', () => saveView(dbId, v.id, x => { const w = { ...x.widths }; delete w[pid]; return { widths: w }; })]);
  const insert = at => propEditor(dbId, null, nid => { const l = dbColumns(dbId, curView(dbId)).map(c => c.id).filter(id => id !== nid), j = Math.max(1, Math.min(l.length, at)); l.splice(j, 0, nid); saveView(dbId, curView(dbId).id, { order: l }); });
  if (pid !== '$title') items.push(['Insert a property on the left', () => insert(i)]);
  items.push(['Insert a property on the right', () => insert(i + 1)]);
  if (pid !== '$title') {
    if (i > 1) items.push(['Move left', () => { [cols[i - 1], cols[i]] = [cols[i], cols[i - 1]]; setColumns(dbId, v, cols); }]);
    if (i >= 1 && i < cols.length - 1) items.push(['Move right', () => { [cols[i + 1], cols[i]] = [cols[i], cols[i + 1]]; setColumns(dbId, v, cols); }]);
    items.push(['Hide in this view', () => saveView(dbId, v.id, x => ({ order: cols.filter(c => c.id !== pid).map(c => c.id), hidden: [...new Set([...x.hidden, pid])] }))]);
  }
  if (!p.builtin) items.push(['Duplicate the property', () => dupProp(dbId, pid, v)], ['Delete the property', () => deleteProp(dbId, pid), 'warn']);
  menuSheet(p.name, items);
}
function renameTitle(dbId) {
  if (!unlocked(dbId)) return;
  openSheet('<h3 id="sheetTitle">Rename the title column</h3><form><label class="f">Name<input type="text" id="rtName" maxlength="100" value="' + esc(findProp(dbId, '$title').name) + '"></label><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    sh.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const nm = sh.querySelector('#rtName').value.trim(); closeSheet(); if (nm && !customProps(dbId).some(p => p.name.toLowerCase() === nm.toLowerCase())) saveDb(dbId, { titleName: nm === 'Title' ? '' : nm }); else if (nm) toast('There is already a property called “' + nm + '”.'); });
  });
}
// dragging the edge of a column header changes its width (for this view)
function startResize(e, h) {
  const dbId = dbState.id, v = curView(dbId), pid = h.dataset.rz, p = findProp(dbId, pid); if (!p || locked(dbId)) return;
  e.preventDefault(); e.stopPropagation();
  const table = h.closest('.dbtable'), cols = dbColumns(dbId, v), i = cols.findIndex(c => c.id === pid);
  const ws = shownWidths(dbId, v, cols, v.freeze === 'none' ? -1 : cols.findIndex(c => c.id === v.freeze)), x0 = e.clientX, w0 = ws[i];
  const set = () => table.style.setProperty('--g', GUT + 'px ' + ws.map(w => w + 'px').join(' ') + ' 44px');
  h.setPointerCapture && h.setPointerCapture(e.pointerId);
  document.documentElement.classList.add('resizing');
  const move = ev => { ws[i] = Math.max(60, Math.min(1200, Math.round(w0 + ev.clientX - x0))); set(); };
  const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); document.documentElement.classList.remove('resizing'); dragEndAt = Date.now(); if (ws[i] !== w0) saveView(dbId, v.id, x => ({ widths: { ...x.widths, [pid]: ws[i] } })); };
  h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
}

/* ---------- choosing many rows ---------- */
function drawBulk(dbId) {
  const box = $('dbBulk'), sel = dbState.sel || new Set();
  for (const id of [...sel]) if (!anyItem(id)) sel.delete(id);
  box.hidden = !sel.size;
  if (!sel.size) { box.innerHTML = ''; return; }
  const mine = !BUILTIN_DB[dbId];
  box.innerHTML = '<b>' + sel.size + ' selected</b><button type="button" class="btn sm" data-bulk="edit">Change a property</button>' +
    (mine ? '<button type="button" class="btn sm" data-bulk="dup">Duplicate</button><button type="button" class="btn sm warn" data-bulk="del">Delete</button>' : '') +
    (dbId === 'db-task' ? '<button type="button" class="btn sm" data-bulk="tdup">Duplicate</button>' : '') +
    '<button type="button" class="btn sm" data-bulk="none">Clear</button>';
}
function bulkEdit(dbId, ids) {
  const props = customProps(dbId).filter(p => editableTypes.includes(p.type));
  if (!props.length) { toast('There is no property to change here yet.'); return; }
  const items = () => ids.map(anyItem).filter(Boolean);
  const each = fn => { for (const x of items()) fn(x); toast(plural(ids.length, 'row') + ' changed.'); };
  menuSheet('Change a property of ' + plural(ids.length, 'row'), props.map(p => [p.name, () => {
    if (p.type === 'check') menuSheet(p.name, [['Tick them all', () => each(x => setProp(x, p.id, true))], ['Untick them all', () => each(x => setProp(x, p.id, false))]]);
    else if (p.type === 'select' || p.type === 'status') menuSheet(p.name, [...sortedOpts(p).map(o => [o.name, () => each(x => setProp(x, p.id, o.id))]), ['Clear', () => each(x => setProp(x, p.id, null)), 'warn']]);
    else if (p.type === 'multi') { const vals = []; optionPicker(dbId, p.id, null, { pick: true, multi: true, values: vals, title: p.name + ': set for ' + plural(ids.length, 'row'), back: () => { each(x => setProp(x, p.id, [...vals])); render(); } }); }
    else if (p.type === 'relation') { const vals = []; relPicker(dbId, p, null, { values: vals, all: true, title: p.name + ': set for ' + plural(ids.length, 'row'), onChange: () => {}, back: () => { each(x => setRel(x, p, p.lim === 1 ? vals.slice(-1) : [...vals])); render(); } }); }
    else if (p.type === 'date') dateSheet(p.name, null, true, nv => each(x => setProp(x, p.id, nv)));
    else openSheet('<h3 id="sheetTitle">' + esc(p.name) + '</h3><form><label class="f">For ' + plural(ids.length, 'row') + '<input type="text" id="beV"' + (p.type === 'number' ? ' inputmode="decimal"' : '') + '></label><p class="hint">Leave it empty to clear it.</p><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
      sh.querySelector('form').addEventListener('submit', e => {
        e.preventDefault(); const raw = sh.querySelector('#beV').value.trim(); let v = raw;
        if (p.type === 'number' && raw) { v = parseFloat(raw.replace(',', '.')); if (!Number.isFinite(v)) { toast('“' + raw + '” is not a number.'); return; } }
        closeSheet(); each(x => setProp(x, p.id, raw === '' ? null : v));
      });
    });
  }]));
}
function dbBulkDelete(dbId, ids) {
  const keep = ids.map(id => S.entries.get(id)).filter(Boolean);
  confirmSheet('Delete ' + plural(keep.length, 'entry', 'entries') + '?', 'They go to the Trash with their pages.', [{ label: 'Delete', cls: 'warn', fn: () => {
    const tid = toTrash(keep.length > 1 ? 'entries' : 'entry', keep.length > 1 ? plural(keep.length, 'entry', 'entries') + ' from ' + dbName(dbId) : (keep[0].title || 'Untitled'), keep.map(e => ['entries', e]));
    for (const e of keep) Store.delEntry(e.id);
    dbState.sel = new Set();
    trashToast(tid, plural(keep.length, 'entry', 'entries') + ' moved to the Trash.');
  } }]);
}
function copyEntry(e, extra) {
  const c = T.entry({ ...JSON.parse(JSON.stringify(e)), id: T.uid('e'), title: e.tpl ? e.title : copyName(e.title || 'Untitled'), created: now(), updated: now(), ...(extra || {}) });
  for (const p of customProps(e.db)) if (p.type === 'uid') delete c.props[p.id];
  Store.putEntry(c);
  return c;
}
function bulkDup(dbId, ids) {
  const v = curView(dbId), made = [];
  for (const id of ids) { const e = S.entries.get(id); if (!e) continue; const c = copyEntry(e); made.push(c.id); const l = manualOrder(dbId, v), i = l.findIndex(y => y.id === e.id); reorder('e', c.id, vOrdKey(v), e.id, l[i + 1] && l[i + 1].id !== c.id ? l[i + 1].id : null, l); }
  dbState.sel = new Set(made);
  toast(plural(made.length, 'copy', 'copies') + ' made.', 'Undo', () => { for (const id of made) Store.delEntry(id); dbState.sel = new Set(); });
}

/* ---------- new entries, templates ---------- */
// o: { tpl: template id (null for an empty page; missing: the default template), props, rel: [relation, id] }
function newEntry(dbId, title, o) {
  o = o || {};
  const list = dbItems(dbId), d = dbDef(dbId);
  const tplId = o.tpl === undefined ? d.defTpl : o.tpl, tpl = tplId ? S.entries.get(tplId) : null;
  const base = tpl && tpl.tpl && tpl.db === dbId ? JSON.parse(JSON.stringify(tpl)) : {};
  const props = { ...(base.props || {}), ...(o.props || {}) };
  for (const p of customProps(dbId)) if (p.type === 'uid') delete props[p.id];
  const e = T.entry({ id: T.uid('e'), db: dbId, title: title || base.title || '', icon: base.icon || '', body: base.body || '', props, created: now(), updated: now(),
    ord: { '#db': list.length ? Math.max(...list.map((y, i) => Number.isFinite((y.ord || {})['#db']) ? y.ord['#db'] : i)) + 1 : 0 }, ...(o.asTpl ? { tpl: true } : {}) });
  Store.putEntry(e);
  if (o.rel) setRel(e, o.rel[0], [...relIds(e, o.rel[0]), o.rel[1]]);
  return e;
}
function newMenu(dbId) {
  const d = dbDef(dbId), tpls = dbTpls(dbId), v = curView(dbId);
  const make = tpl => { const pre = presetFor(dbId, v); const e = newEntry(dbId, '', { tpl, props: pre.props }); openItem(e, true); };
  menuSheet('New in ' + d.name, [['Empty page', () => make(null)],
    ...tpls.map(t => [(d.defTpl === t.id ? '★ ' : '') + 'From “' + (t.title || 'Untitled template') + '”', () => make(t.id)]),
    ['New template…', () => { const e = newEntry(dbId, '', { tpl: null, asTpl: true }); openPage(e.id); }],
    ...(tpls.length ? [['Manage the templates…', () => tplSheet(dbId)]] : [])]);
}
function tplSheet(dbId) {
  const html = () => { const d = dbDef(dbId), tpls = dbTpls(dbId); return '<h3 id="sheetTitle">Templates of ' + esc(d.name) + '</h3><p class="hint">A new entry made from a template starts with its title, icon, properties and text. The default one is used by “+ New”.</p><div class="pslist">' +
    (tpls.length ? tpls.map(t => '<div class="psrow">' + itemIco(t, true) + '<span class="psn">' + esc(t.title || 'Untitled template') + (d.defTpl === t.id ? ' <small>default</small>' : '') + '</span>' +
      '<button type="button" class="btn sm" data-te="' + esc(t.id) + '">Edit</button><button type="button" class="btn sm" data-td="' + esc(t.id) + '">' + (d.defTpl === t.id ? 'No default' : 'Default') + '</button>' +
      '<button type="button" class="btn sm" data-tc="' + esc(t.id) + '">Copy</button><button type="button" class="dwtx" data-tx="' + esc(t.id) + '" aria-label="Delete">×</button></div>').join('') : '<p class="pgnone">No templates.</p>') +
    '</div><div class="btns"><button type="button" class="btn left" id="tNew">' + plusSVG + ' New template</button><button type="button" class="btn pri" data-x>Done</button></div>'; };
  openSheet(html(), sh => {
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-te],[data-td],[data-tc],[data-tx],#tNew'); if (!b) return;
      if (b.id === 'tNew') { closeSheet(); const t = newEntry(dbId, '', { tpl: null, asTpl: true }); openPage(t.id); return; }
      if (b.dataset.te) { closeSheet(); openPage(b.dataset.te); return; }
      if (b.dataset.td) { const d = dbDef(dbId); saveDb(dbId, { defTpl: d.defTpl === b.dataset.td ? '' : b.dataset.td }); }
      else if (b.dataset.tc) { const t = S.entries.get(b.dataset.tc); if (t) copyEntry(t, { title: copyName(t.title || 'Template') }); }
      else if (b.dataset.tx) { const t = S.entries.get(b.dataset.tx); if (t) { const tid = toTrash('template', t.title || 'Untitled template', [['entries', t]]); Store.delEntry(t.id); if (dbDef(dbId).defTpl === t.id) saveDb(dbId, { defTpl: '' }); trashToast(tid, 'Template moved to the Trash.'); } }
      setTimeout(() => { if (sh.isConnected) sh.innerHTML = html(); }, 0);
    });
  });
}
// which rows go under which (the parent's id for each row), when the view shows sub-items under their parent
const NEST_DB = { 'db-task': x => parentsOf(x).filter(isTaskId), 'db-category': x => parentsOf(x).filter(y => S.nodes.has(y) && isCat(S.nodes.get(y))),
  'db-project': x => parentsOf(x).filter(y => S.nodes.has(y) && isProject(S.nodes.get(y))), 'db-activity': x => parentsOf(x).filter(y => S.nodes.has(y) && isActN(S.nodes.get(y))) };
function nestOf(dbId, v, any) {
  if (!any && v.subs !== 'nested') return null;
  if (NEST_DB[dbId]) return NEST_DB[dbId];
  const d = dbDef(dbId), sp = d && d.sub ? customProps(dbId).find(p => p.id === d.sub && p.type === 'relation') : null;
  return sp ? x => relIds(x, sp) : null;
}
// in the Tasks table: “+ New subtask” under an open task becomes a box to type its title
function addSubtaskRow(parent) {
  const b = document.querySelector('#dbRows .dbaddsub[data-parent="' + CSS.escape(parent) + '"]'); if (!b) return;
  const inp = document.createElement('input');
  inp.type = 'text'; inp.className = 'dbin dbsubin'; inp.placeholder = 'New subtask, then Enter'; inp.setAttribute('aria-label', 'New subtask');
  inp.style.setProperty('--sd', b.style.getPropertyValue('--sd'));
  b.replaceWith(inp); inp.focus({ preventScroll: true });
  let done = false;
  const finish = more => {
    if (done) return; done = true;
    const t = inp.value.trim(), p = S.tasks.get(parent) || S.done.get(parent);
    inp.remove(); // first: the table doesn't redraw while you type in it
    if (t && p) addTask(withParents(withActs({ title: t, timed: !!p.timed }, actsOf(p)), [parent]));
    draw();
    if (t && more) addSubtaskRow(parent); // ready for the next one
  };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); inp.value = ''; finish(false); } });
  inp.addEventListener('blur', () => finish(false));
}
// a new row right in the table: you type its title where it is
function addRow(dbId, gk, parent) {
  if (!guard()) return;
  if (BUILTIN_DB[dbId]) { if (dbId === 'db-task' && parent) addSubtaskRow(parent); return; }
  const v = curView(dbId), pre = presetFor(dbId, v, gk == null ? null : gk);
  if (parent) { const sp = customProps(dbId).find(q => q.id === dbDef(dbId).sub); if (sp) pre.props[sp.id] = [parent]; ui.dbSubOpen = { ...(ui.dbSubOpen || {}), [parent]: true }; saveUI(); }
  const e = newEntry(dbId, '', { props: pre.props, rel: pre.rel });
  if (parent) { const kids = LISTS.dbRows(parent).filter(y => y.id !== e.id); if (kids.length) reorder('e', e.id, parent, kids[kids.length - 1].id, null, LISTS.dbRows(parent)); }
  else { const l = manualOrder(dbId, v), last = l.filter(y => y.id !== e.id).pop(); if (vOrdKey(v) !== '#db' && last) reorder('e', e.id, vOrdKey(v), last.id, null, l); }
  draw(); // now, so the new row is there to type in
  const cell = document.querySelector('#dbRows .dbr[data-id="' + e.id + '"] .dbc[data-c="$title"]');
  if (cell) inlineInput(cell, '', 'title', t => { if (t) putAny(e, { title: t }); });
}

/* ---------- sub-items, lock, copies of a database ---------- */
function toggleSubs(dbId) {
  if (!unlocked(dbId)) return;
  const d = dbDef(dbId);
  if (d.sub) { saveDb(dbId, { sub: '' }); toast('Sub-items are off. The “Parent item” and “Sub-items” properties stay; delete them if you don’t need them.'); return; }
  const old = customProps(dbId).find(p => p.type === 'relation' && p.target === dbId && p.own !== false && p.pair && p.lim === 1);
  if (old) { saveDb(dbId, { sub: old.id }); return; }
  const a = T.uid('p'), b = T.uid('p') + 's', taken = new Set(allProps(dbId).map(p => p.name.toLowerCase()));
  const nm = n => { let s = n; for (let i = 2; taken.has(s.toLowerCase()); i++) s = n + ' ' + i; taken.add(s.toLowerCase()); return s; };
  saveDb(dbId, { props: [...d.props, T.propDef({ id: a, name: nm('Parent item'), type: 'relation', target: dbId, own: true, pair: b, lim: 1 }), T.propDef({ id: b, name: nm('Sub-items'), type: 'relation', target: dbId, own: false, pair: a })], sub: a });
  toast('Sub-items are on: give an entry a “Parent item”, or use “+ New sub-item” under an open entry.');
}
function copyDb(dbId) {
  const d = dbDef(dbId), id = T.uid('d'), pm = new Map(d.props.map(p => [p.id, T.uid('p') + Math.random().toString(36).slice(2, 4)])), em = new Map();
  const items = [...S.entries.values()].filter(e => e.db === dbId);
  for (const e of items) em.set(e.id, T.uid('e') + Math.random().toString(36).slice(2, 4));
  const P = pid => pm.get(pid) || pid;
  const props = d.props.map(p => {
    const q = JSON.parse(JSON.stringify(p)); q.id = P(p.id);
    if (q.type === 'relation') { if (p.target === dbId) { q.target = id; if (p.pair) q.pair = P(p.pair); } else { if (p.own === false) return null; delete q.pair; q.own = true; } if (q.ch) q.ch = { ...q.ch, f: p.target === dbId ? tree(q.ch.f) : q.ch.f }; }
    if (q.type === 'rollup') q.rel = P(p.rel);
    if (q.type === 'button') q.acts = q.acts.map(a => ({ ...a, p: P(a.p) }));
    return q;
  }).filter(Boolean);
  function tree(t) { return { op: t.op, rules: t.rules.map(r => r.rules ? tree(r) : { ...r, p: P(r.p) }) }; }
  const om = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [P(k), x]));
  const views = d.views.map(v => ({ ...JSON.parse(JSON.stringify(v)), sort: v.sort.map(s => ({ ...s, p: P(s.p) })), filter: tree(v.filter), hidden: v.hidden.map(P), order: v.order.map(P), widths: om(v.widths), wrap: om(v.wrap), calc: om(v.calc),
    group: v.group ? { ...v.group, p: P(v.group.p), closed: [] } : null, freeze: P(v.freeze), colors: v.colors.map(c => ({ ...c, f: tree(c.f), p: c.p ? P(c.p) : '' })), show: v.show.map(P), cover: v.cover ? P(v.cover) : '' }));
  Store.putDb(T.dbdef({ ...d, id, name: copyName(d.name), props, views, sub: d.sub ? P(d.sub) : '', defTpl: d.defTpl ? em.get(d.defTpl) || '' : '', created: now(), o: customDbs().length, lock: false }));
  for (const e of items) {
    const props2 = {};
    for (const [k, x] of Object.entries(e.props || {})) { if (!pm.has(k)) continue; const p = d.props.find(q => q.id === k); props2[P(k)] = p && p.type === 'relation' && p.target === dbId && Array.isArray(x) ? x.map(i => em.get(i) || i) : x; }
    const ord = {}; for (const [k, x] of Object.entries(e.ord || {})) ord[em.get(k) || k] = x;
    Store.putEntry(T.entry({ ...e, id: em.get(e.id), db: id, props: props2, ord, created: e.created, updated: now() }));
  }
  toast('“' + copyName(d.name) + '” made.'); openDb(id);
}
function dbMenu(dbId) {
  const mine = !BUILTIN_DB[dbId], d = dbDef(dbId);
  const items = [['Properties', () => propsSheet(dbId)], ['New property', () => propEditor(dbId, null)], ['View options…', () => viewOptions(dbId, curView(dbId).id)]];
  if (mine) items.push([d.sub ? 'Turn off sub-items' : 'Turn on sub-items', () => toggleSubs(dbId)], ['Templates…', () => tplSheet(dbId)]);
  items.push([d.lock ? 'Unlock the database' : 'Lock the database', () => saveDb(dbId, { lock: !d.lock })], ['Save this view as a CSV file', () => exportDb(dbId)]);
  if (mine) items.push(['Change the icon', () => dbIcon(dbId)], ['Duplicate (with its entries)', () => copyDb(dbId)], ['Delete the database', () => {
    const n = dbItems(dbId).length;
    confirmSheet('Delete “' + dbName(dbId) + '”?', 'It goes to the Trash with its ' + plural(n, 'entry', 'entries') + ' and their pages. Relations pointing to it stop working until you restore it.', [{ label: 'Delete', cls: 'warn', fn: () => {
      const ents = [...S.entries.values()].filter(e => e.db === dbId), refs = [];
      const items = [['dbs', S.dbs.get(dbId)], ...ents.map(e => ['entries', e])];
      for (const e of ents) Store.delEntry(e.id);
      for (const id of allDbIds()) if (id !== dbId) { const od = dbDef(id); const rel = od.props.filter(p => p.type === 'relation' && p.target === dbId); if (rel.length) { if (S.dbs.has(id)) refs.push({ k: 'dbs', id, f: 'props', add: [], props: rel }); stripProps(id, rel.map(p => p.id)); } }
      const tid = toTrash('database', dbName(dbId) + (ents.length ? ' (with ' + plural(ents.length, 'entry', 'entries') + ')' : ''), items, refs);
      Store.delDb(dbId); trashToast(tid, 'Database moved to the Trash.'); location.hash = '#dbs';
    } }]);
  }, 'warn']);
  menuSheet(dbName(dbId), items);
}
async function dbIcon(dbId) { const d = dbDef(dbId); const r = await pickIcon(d.icon, d.color); if (r) saveDb(dbId, { icon: r.icon || '', color: r.color || d.color }); }
function exportDb(dbId) {
  const v = curView(dbId), cols = viewProps(dbId, v).filter(p => p.type !== 'button'), rows = dbRows(dbId, v);
  const cell = x => { const s = String(x ?? ''); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [cols.map(p => cell(p.name)).join(','), ...rows.map(x => cols.map(p => cell(p.type === 'check' ? (pval(x, p, dbId) ? 'Yes' : 'No') : p.type === 'date' ? String(pval(x, p, dbId) || '') : valText(x, p, dbId))).join(','))].join('\r\n');
  download(dbName(dbId).replace(/[^\p{L}\p{N} _.-]/gu, '').trim() + (dbDef(dbId).views.length > 1 ? ' - ' + v.name.replace(/[^\p{L}\p{N} _.-]/gu, '') : '') + '.csv', '\uFEFF' + text, 'text/csv;charset=utf-8');
}

/* ---------- what you click and type in a database ---------- */
$('dbTop').addEventListener('click', e => {
  const b = e.target.closest('[data-db]'); if (!b) return;
  if (b.dataset.db === 'back' || b.dataset.db === 'home') { if (history.state && history.state.tt) history.back(); else location.hash = '#dbs'; }
  else if (b.dataset.db === 'menu' && dbState.id && dbDef(dbState.id)) dbMenu(dbState.id);
});
$('dbv').addEventListener('pointerdown', e => { const h = e.target.closest('[data-rz]'); if (h) startResize(e, h); });
$('dbv').addEventListener('dblclick', e => { const h = e.target.closest('[data-rz]'); if (h && dbState.id) { e.stopPropagation(); fitCols(dbState.id, [h.dataset.rz]); } });
$('dbv').addEventListener('click', e => {
  const dbId = dbState.id; if (!dbId) return;
  if (e.target.closest('[data-rz]')) return;
  const op = e.target.closest('[data-open]');
  if (op) { e.stopPropagation(); if (op.closest('#dbRows') && chipSel && Date.now() - chipSel < 700) { chipSel = 0; return; } openItem(anyItem(op.dataset.open), true); return; }
  if (e.target.closest('a.dburl')) return;
  const v = curView(dbId);
  const vt = e.target.closest('[data-vt]');
  if (vt) { if (vt.dataset.vt === v.id) viewMenu(dbId, v.id); else setCurView(dbId, vt.dataset.vt); return; }
  const rs = e.target.closest('[data-rmsort]'), rf = e.target.closest('[data-rmfilter]'), rg = e.target.closest('[data-rmgroup]');
  if (rs) { saveView(dbId, v.id, x => ({ sort: x.sort.filter((s, i) => i !== +rs.dataset.rmsort) })); return; }
  if (rf) { saveView(dbId, v.id, x => ({ filter: rf.dataset.rmfilter === 'all' ? T.filterTree({}) : { op: x.filter.op, rules: x.filter.rules.filter((s, i) => i !== +rf.dataset.rmfilter) } })); return; }
  if (rg) { saveView(dbId, v.id, { group: null }); return; }
  const sb = e.target.closest('[data-sel],[data-selall]');
  if (sb) {
    const sel = dbState.sel;
    if (sb.dataset.selall !== undefined) { const rows = dbRows(dbId, v); if (rows.length && rows.every(x => sel.has(x.id))) sel.clear(); else for (const x of rows) sel.add(x.id); }
    else if (sel.has(sb.dataset.sel)) sel.delete(sb.dataset.sel); else sel.add(sb.dataset.sel);
    render(); return;
  }
  const bk = e.target.closest('[data-bulk]');
  if (bk) { const ids = [...dbState.sel], k = bk.dataset.bulk; if (k === 'none') { dbState.sel = new Set(); render(); } else if (k === 'edit') bulkEdit(dbId, ids); else if (k === 'del') dbBulkDelete(dbId, ids); else if (k === 'dup') bulkDup(dbId, ids); else if (k === 'tdup') { if (ids.length === 1) askCopyTask(ids[0]); else copyTasks(ids); dbState.sel = new Set(); render(); } return; }
  const gt = e.target.closest('[data-gtog]');
  if (gt) { const k = gt.dataset.gtog; saveView(dbId, v.id, x => { const c = new Set(x.group ? x.group.closed : []); if (c.has(k)) c.delete(k); else c.add(k); return { group: { ...x.group, closed: [...c] } }; }) || (locked(dbId) && null); return; }
  const st = e.target.closest('[data-subtog]');
  if (st) { const id = st.dataset.subtog; ui.dbSubOpen = { ...(ui.dbSubOpen || {}) }; if (ui.dbSubOpen[id]) delete ui.dbSubOpen[id]; else ui.dbSubOpen[id] = true; saveUI(); render(); return; }
  const mo = e.target.closest('[data-more]');
  if (mo) { dbState.more[mo.dataset.more] = (dbState.more[mo.dataset.more] || 0) + (v.limit || 50); render(); return; }
  const cc = e.target.closest('[data-calc]');
  if (cc) { const p = findProp(dbId, cc.dataset.calc); if (p) calcMenu(dbId, v, p); return; }
  const bt = e.target.closest('[data-btn]');
  if (bt) { const row = bt.closest('.dbr,.dbcard,.dbli'), x = anyItem(row && row.dataset.id), p = findProp(dbId, bt.dataset.btn); if (x && p) runButton(x, p, dbId); return; }
  const orow = e.target.closest('[data-openrow]');
  if (orow) { openItem(anyItem(orow.dataset.openrow), true); return; }
  const ck = e.target.closest('#dbRows .dbc[data-c] .dbck');
  if (ck) { const cell = ck.closest('.dbc'), row = cell.closest('.dbr'), x = anyItem(row.dataset.id), p = findProp(dbId, cell.dataset.c); if (x && p && p.type === 'check' && writable(p) && guard()) { setCell(rkey(row), p.id, false, true); cellWrite([[x, p, !pval(x, p, dbId)]]); } return; }
  const card = e.target.closest('.dbcard[data-id], .dbli[data-id]');
  if (card) { openItem(anyItem(card.dataset.id), true); return; }
  const b = e.target.closest('[data-db]');
  if (b) {
    const k = b.dataset.db;
    if (k === 'home') { location.hash = '#dbs'; return; }
    if (k === 'icon') { if (!BUILTIN_DB[dbId]) dbIcon(dbId); return; }
    if (k === 'filter') filterSheet(dbId); else if (k === 'sort') sortSheet(dbId); else if (k === 'group') groupSheet(dbId); else if (k === 'props') propsSheet(dbId);
    else if (k === 'vopts') viewOptions(dbId, v.id); else if (k === 'addview') addView(dbId); else if (k === 'chart') chartSheet(dbId, v.id);
    else if (k === 'new') dbAddNew(dbId); else if (k === 'newmenu') newMenu(dbId); else if (k === 'addprop') propEditor(dbId, null);
    else if (k === 'addrow') addRow(dbId, b.dataset.gk, null); else if (k === 'addsub') addRow(dbId, null, b.dataset.parent); else if (k === 'addcard') addCard(dbId, b.dataset.gk);
    return;
  }
  const h = e.target.closest('[data-colm]');
  if (h) { clearTimeout(hdrT); if (e.detail > 1) return; const pid = h.dataset.colm; if (!e.detail) colMenu(dbId, pid); else hdrT = setTimeout(() => { if (h.isConnected && !document.querySelector('.dbhren')) colMenu(dbId, pid); }, 280); return; }
  // the cells themselves: see “cells, like a spreadsheet”
});
$('dbv').addEventListener('keydown', e => {
  const it = e.target.closest && e.target.closest('.dbcard[data-id], .dbli[data-id]');
  if (it && e.target === it && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openItem(anyItem(it.dataset.id), true); }
});

$('dbv').addEventListener('input', e => {
  if (e.target.id === 'dbFind') { dbState.q = e.target.value; render(); }
  else if (e.target.id === 'dbName') { clearTimeout(dbState.nameT); const v = e.target.value.trim(), id = dbState.id; dbState.nameT = setTimeout(() => { if (v && S.dbs.has(id) && S.dbs.get(id).name !== v) saveDb(id, { name: v }); }, 500); }
  else if (e.target.id === 'dbDesc') { const t = e.target; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; clearTimeout(dbState.descT); const v = t.value, id = dbState.id; dbState.descT = setTimeout(() => { if (S.dbs.has(id) && S.dbs.get(id).desc !== v) saveDb(id, { desc: v }); }, 600); }
});
$('dbsList').addEventListener('click', e => { const b = e.target.closest('[data-open-db]'); if (b) openDb(b.dataset.openDb); });
$('dbNew').addEventListener('click', newDatabase);
$('dbImport').addEventListener('click', () => $('dbCsv').click());
$('dbCsv').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f && guard()) importCSV(f); });
function dbAddNew(dbId) {
  if (!guard()) return;
  if (dbId === 'db-category') editNode(null, { kind: 'group', nature: 'category' });
  else if (dbId === 'db-project') editNode(null, { kind: 'group', nature: 'project' });
  else if (dbId === 'db-activity') editNode(null, { kind: 'activity' });
  else if (dbId === 'db-task') newTask({ props: presetFor(dbId, curView(dbId)).props }, true);
  else if (dbId === 'db-note') openNote(null);
  else { const v = curView(dbId), pre = presetFor(dbId, v); const e = newEntry(dbId, '', { props: pre.props, rel: pre.rel }); openItem(e, true); }
}

/* ---------- the Databases tab ---------- */
function openDb(id) {
  if (!(BUILTIN_DB[id] || S.dbs.has(id))) return;
  history.pushState({ tt: 1 }, '', '#db/' + id);
  route();
}
function drawDbs() {
  const box = $('dbsList');
  if (!S.ready) { box.innerHTML = ''; return; }
  const row = id => { const n = dbItems(id).length, np = customProps(id).length;
    return '<button type="button" class="dbsrow" data-open-db="' + esc(id) + '">' + dbIco(id) + '<span class="dbsn"><b>' + esc(dbName(id)) + '</b><small>' + plural(n, BUILTIN_DB[id] ? 'item' : 'entry', BUILTIN_DB[id] ? 'items' : 'entries') + (np ? ' · ' + plural(np, 'property', 'properties') + ' of yours' : '') + '</small></span>' + chevSVG + '</button>'; };
  const mine = customDbs();
  box.innerHTML = '<div class="gsec"><span class="gst">Your databases</span><span class="gsn">' + mine.length + '</span></div>' +
    (mine.length ? mine.map(d => row(d.id)).join('') : '<p class="gempty">Make a database for anything: comics, recipes, game ideas… Each entry is a page with your own properties.</p>') +
    '<div class="gsec"><span class="gst">The app’s own</span><span class="gsn">5</span></div>' + Object.keys(BUILTIN_DB).map(row).join('') +
    '<p class="hint gtip">Open one to see it as a table and to add your own properties to it. Properties you add to Activities show on every activity’s page, and so on.</p>';
}
function newDatabase() {
  if (!guard()) return;
  let icon = '', color = T.PALETTE ? T.PALETTE[(customDbs().length * 5 + 3) % T.PALETTE.length] : '#2196f3';
  openSheet('<h3 id="sheetTitle">New database</h3><form><div class="fic"><button type="button" class="btn icbtn" id="ndIcon" aria-label="Choose an icon"></button><label class="f" style="flex:1">Name<input type="text" id="ndName" required maxlength="200" placeholder="e.g. Comics, Recipes, Game ideas"></label></div>' +
    '<p class="hint">You add its properties next: genre, rating, pages… Each entry is a page you can write on.</p>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Make it</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    const show = () => { q('#ndIcon').innerHTML = ico({ icon, name: q('#ndName').value || '?', color }); };
    show(); q('#ndName').addEventListener('input', show);
    q('#ndIcon').addEventListener('click', async () => { const r = await pickIcon(icon, color); if (r) { icon = r.icon || ''; if (r.color) color = r.color; show(); } });
    q('form').addEventListener('submit', e => {
      e.preventDefault();
      const name = q('#ndName').value.trim(); if (!name) return;
      const id = T.uid('d');
      Store.putDb(T.dbdef({ id, name, icon, color, created: now(), o: customDbs().length, props: [], view: {} }));
      closeSheet(); openDb(id);
    });
  });
}
// a CSV file becomes a database; the first column (or one called Name or Title) gives the titles
function importCSV(file) {
  file.text().then(text => {
    const rows = T.parseCSV(text);
    if (rows.length < 2) { toast('This file has no rows to import.'); return; }
    const head = rows[0].map((h, i) => String(h || '').trim() || 'Column ' + (i + 1)), data = rows.slice(1);
    const clean = v => String(v || '').replace(/\s*\(https?:\/\/(www\.)?notion\.so\/[^)]*\)/g, '').trim();
    const ti = Math.max(0, head.findIndex(h => /^(name|title|nom|titre)$/i.test(h)));
    const loose = v => { // a date written in many ways → YYYY-MM-DD
      let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(v); if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
      m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(v); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
      if (/[a-z]/i.test(v) && /\d{4}/.test(v)) { const t = Date.parse(v.replace(/(\d)(st|nd|rd|th)/g, '$1')); if (Number.isFinite(t)) return T.dayKey(t); }
      return null;
    };
    const guess = i => {
      const vals = data.map(r => clean(r[i])).filter(Boolean);
      if (!vals.length) return 'text';
      if (vals.every(v => /^(yes|no|true|false|oui|non|x|✓|✔)$/i.test(v))) return 'check';
      if (vals.every(v => /^-?\d+([.,]\d+)?%?$/.test(v.replace(/[\s\u00a0]/g, '')))) return 'number';
      if (vals.every(v => /^https?:\/\//i.test(v))) return 'url';
      if (vals.every(v => loose(v))) return 'date';
      const parts = vals.flatMap(v => v.split(/\s*,\s*/)).filter(Boolean), distinct = new Set(parts.map(v => v.toLowerCase()));
      if (vals.some(v => v.includes(',')) && distinct.size <= 60 && distinct.size < parts.length) return 'multi';
      const dv = new Set(vals.map(v => v.toLowerCase()));
      if (dv.size <= 40 && dv.size < vals.length) return 'select';
      return 'text';
    };
    const types = head.map((h, i) => i === ti ? 'title' : guess(i));
    openSheet('<h3 id="sheetTitle">Import “' + esc(file.name) + '”</h3><form><label class="f">Name of the database<input type="text" id="imName" required value="' + esc(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+[0-9a-f]{32}$/i, '').trim() || 'Imported') + '"></label>' +
      '<p class="hint">' + plural(data.length, 'row') + '. Each row becomes an entry. Check the type of each column:</p><div class="imcols">' +
      head.map((h, i) => '<label class="imcol"><span>' + esc(h) + '</span>' + (i === ti ? '<b>Title</b>' : '<select data-col="' + i + '">' + ['text', 'number', 'select', 'multi', 'date', 'check', 'url', 'skip'].map(t => '<option value="' + t + '"' + (types[i] === t ? ' selected' : '') + '>' + (t === 'skip' ? 'Leave out' : PT_NAMES[t]) + '</option>').join('') + '</select>') + '</label>').join('') +
      '</div><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Import</button></div></form>', sh => {
      sh.querySelector('form').addEventListener('submit', e => {
        e.preventDefault();
        const name = sh.querySelector('#imName').value.trim() || 'Imported';
        for (const s of sh.querySelectorAll('[data-col]')) types[+s.dataset.col] = s.value;
        const id = T.uid('d'), props = [], map = [];
        head.forEach((h, i) => {
          if (i === ti || types[i] === 'skip') return;
          const p = { id: T.uid('p') + i, name: h, type: types[i], options: [] };
          if (p.type === 'select' || p.type === 'multi') {
            const seen = new Map();
            for (const r of data) for (const v of (p.type === 'multi' ? clean(r[i]).split(/\s*,\s*/) : [clean(r[i])])) if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), { id: T.uid('o') + seen.size, name: v.slice(0, 100), color: NEXT_COLOR(seen.size) });
            p.options = [...seen.values()];
          }
          props.push(T.propDef(p)); map.push([i, props[props.length - 1]]);
        });
        Store.putDb(T.dbdef({ id, name, icon: '', color: '#2196f3', created: now(), o: customDbs().length, props, view: {} }));
        data.forEach((r, n) => {
          const vals = {};
          for (const [i, p] of map) {
            const v = clean(r[i]); if (!v) continue;
            if (p.type === 'number') { const x = parseFloat(v.replace(/[\s\u00a0%]/g, '').replace(',', '.')); if (Number.isFinite(x)) vals[p.id] = x; }
            else if (p.type === 'check') vals[p.id] = /^(yes|true|oui|x|✓|✔)$/i.test(v);
            else if (p.type === 'date') { const d = loose(v); if (d) vals[p.id] = d; }
            else if (p.type === 'select') { const o = p.options.find(o => o.name.toLowerCase() === v.toLowerCase()); if (o) vals[p.id] = o.id; }
            else if (p.type === 'multi') vals[p.id] = v.split(/\s*,\s*/).map(s => (p.options.find(o => o.name.toLowerCase() === s.toLowerCase()) || {}).id).filter(Boolean);
            else vals[p.id] = v;
          }
          Store.putEntry(T.entry({ id: T.uid('e') + n, db: id, title: clean(r[ti]) || 'Untitled', props: vals, created: now() + n, updated: now(), ord: { '#db': n } }));
        });
        closeSheet(); toast('Imported ' + plural(data.length, 'entry', 'entries') + ' into “' + name + '”.'); openDb(id);
      });
    });
  }).catch(() => toast('This file couldn’t be read.'));
}


/* ---------- your properties on pages ---------- */
// Hidden properties (always, or when empty) stay out of the way; “N more properties” shows them on this device.
function customPropRows(x) {
  const dbId = dbIdOf(x); if (!dbId) return '';
  const all = customProps(dbId);
  const empty = p => p.type !== 'button' && isEmptyV(pval(x, p, dbId));
  const shown = all.filter(p => !p.hide && !(p.auto && empty(p))), more = all.filter(p => !shown.includes(p)), open = !!ui.pgMore;
  const ro = p => isRO(p) && p.type !== 'formula' && p.type !== 'rollup';
  const row = p => '<div class="pgprop pgcp" data-pk="' + esc(p.id) + '"><span class="pgk"><button type="button" class="pgpk" data-pg="pmenu" data-pid="' + esc(p.id) + '" title="' + esc(p.desc || PT_NAMES[p.type]) + '"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span>' + esc(p.name) + '</button></span>' +
    '<div class="pgv pgcell t-' + p.type + (ro(p) ? ' ro' : '') + '" data-pg="cell" data-pid="' + esc(p.id) + '"' + (ro(p) ? '' : ' tabindex="0" role="button" aria-label="' + (p.type === 'button' ? esc(p.label || p.name) : p.type === 'formula' ? 'Edit the formula of ' + esc(p.name) : p.type === 'rollup' ? 'Edit the rollup ' + esc(p.name) : 'Change ' + esc(p.name)) + '"') + (p.type === 'formula' || p.type === 'rollup' ? ' title="' + (p.type === 'formula' ? 'Click to edit the formula' : 'Click to edit the rollup') + '"' : '') + '>' +
    (cellHTML(x, p, dbId) || '<span class="pgempty">Empty</span>') + (p.type === 'date' && !ro(p) && !empty(p) ? '<button type="button" class="dclx on" data-pg="clearprop" data-id="' + esc(p.id) + '" aria-label="Clear ' + esc(p.name) + '" title="Clear">×</button>' : '') + '</div></div>';
  return [...shown, ...(open ? more : [])].map(row).join('') +
    '<div class="pgprop pgaddp"><span class="pgk"></span><div class="pgv"><button type="button" class="btn sm pgaddprop" data-pg="addprop">' + plusSVG + ' Add a property</button>' +
    (more.length ? '<button type="button" class="btn sm" data-pg="moreprops" aria-expanded="' + open + '">' + (open ? 'Hide ' + plural(more.length, 'property', 'properties') : plural(more.length, 'more property', 'more properties')) + '</button>' : '') + '</div></div>';
}
// what links here (relations kept on the other side, unless that side shows them as a property)
function backlinks(x) {
  const me = dbIdOf(x), out = [];
  for (const id of allDbIds()) for (const p of customProps(id)) {
    if (p.type !== 'relation' || p.own === false || p.target !== me) continue;
    if (p.pair && customProps(me).some(q => q.id === p.pair)) continue;
    const from = dbItems(id).filter(y => ((y.props || {})[p.id] || []).includes(x.id));
    if (from.length) out.push({ label: dbName(id) + ' › ' + p.name, items: from });
  }
  return out;
}

/* ---------- your own order, in every view ---------- */
const kindOf = x => S.nodes.has(x.id) ? 'n' : (S.tasks.has(x.id) || S.done.has(x.id)) ? 'k' : S.notes.has(x.id) ? 'o' : 'e';
// the order items come in before you move any
function natOrder(dbId) {
  if (!BUILTIN_DB[dbId]) return dbItems(dbId).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
  if (dbId === 'db-activity') return actList();
  if (dbId === 'db-task') return [...[...S.tasks.values()].sort(byKey('')), ...[...S.done.values()].sort((a, b) => b.done - a.done)];
  if (dbId === 'db-note') return dbItems(dbId).sort((a, b) => b.updated - a.updated);
  const l = dbItems(dbId), r = dbId === 'db-project' ? projRoots() : catRoots();
  return [...new Set(r.concat(l.filter(x => !r.includes(x))))];
}
// numbered items by their number; items that came later go after them
function byOrd(list, key) {
  const rank = new Map(list.map((y, i) => [y.id, i])), has = y => y.ord && Number.isFinite(y.ord[key]);
  let max = -1; for (const y of list) if (has(y) && y.ord[key] > max) max = y.ord[key];
  const k = y => has(y) ? y.ord[key] : max + 1 + rank.get(y.id);
  return [...list].sort((a, b) => k(a) - k(b) || rank.get(a.id) - rank.get(b.id));
}
function manualOrder(dbId, v) {
  const list = byOrd(natOrder(dbId), '#db'), key = vOrdKey(v);
  return key === '#db' ? list : byOrd(list, key);
}
// a row, card or list item put somewhere by hand: maybe in another group (its value changes), at that place in the view
function dbPlace(dbId, v, id, o) {
  const x = anyItem(id); if (!x || !guard()) { render(); return; }
  if (v.group && o.toG != null && o.toG !== o.fromG) {
    const p = findProp(dbId, v.group.p);
    if (!groupMovable(dbId, p)) { toast('Rows can’t move between these groups.'); render(); return; }
    moveToGroup(x, dbId, p, o.fromG, o.toG);
    if (v.sort.length) return; // the sort decides where it goes in its group
  }
  if (v.sort.length) { askUnsort(dbId, v, id, o.prev, o.next); return; }
  reorder(kindOf(x), id, o.key || vOrdKey(v), o.prev, o.next, o.full || manualOrder(dbId, v));
}
// like Notion: moving a row by hand in a sorted view removes the sort, and keeps the order you see
function askUnsort(dbId, v, id, prev, next) {
  const names = v.sort.map(s => '“' + ((findProp(dbId, s.p) || {}).name || '…') + '”').join(', ');
  confirmSheet('Keep the rows where you put them?', 'This view is sorted by ' + names + '. To keep your order, its sort is removed. Your other views don’t change.', [{ label: 'Remove the sort', cls: 'pri', fn: () => {
    const me = anyItem(id); if (!me) return;
    const shown = dbRows(dbId, v, true).filter(y => y.id !== id);
    let i = next ? shown.findIndex(y => y.id === next) : -1;
    if (i < 0) i = prev ? shown.findIndex(y => y.id === prev) + 1 : 0;
    if (i < 0) i = shown.length;
    shown.splice(i, 0, me);
    const seen = new Set(shown.map(y => y.id)), key = vOrdKey(v);
    [...shown, ...manualOrder(dbId, v).filter(y => !seen.has(y.id))].forEach((y, n) => { const cur = anyItem(y.id); if (cur && !(cur.ord && cur.ord[key] === n)) KPUT[kindOf(cur)]({ ...cur, ord: { ...(cur.ord || {}), [key]: n } }); });
    saveView(dbId, v.id, { sort: [] });
  } }]);
  render();
}
const isDbBox = box => !!box && (box.id === 'dbRows' || box.id === 'dbList');
// a row dropped (or moved with Alt+arrows) in a table or a list
function dbRowDropped(row) {
  const dbId = dbState.id; if (!dbId) return;
  const v = curView(dbId), blocks = sibBlocks(row).map(b => b[0]), i = blocks.indexOf(row);
  const nb = j => { const el = blocks[j]; return el && el.dataset.id ? el.dataset.id : null; }; // a group header ends the group
  let toG = null;
  if (inGroups(row)) {
    let h = row.previousElementSibling; while (h && h.dataset.gh === undefined) h = h.previousElementSibling;
    if (!h) { h = row.nextElementSibling; while (h && h.dataset.gh === undefined) h = h.nextElementSibling; }
    toG = h ? h.dataset.gh : row.dataset.g;
  }
  if (+row.dataset.d > 0 && v.sort.length) { toast('This view is sorted: remove its sort to put sub-items in your order.'); return; }
  dbPlace(dbId, v, row.dataset.id, { fromG: row.dataset.g, toG, prev: nb(i - 1), next: nb(i + 1), key: row.dataset.p, full: fullOf(row) });
}

/* ---------- row(), rank(): where a row is ---------- */
const posCache = new Map(), posBusy = new Set();
function positions(dbId) {
  const v = curView(dbId), key = dbId + '|' + v.id;
  const c = posCache.get(key);
  if (c && c.gen === dbGen && now() - c.at < 30000) return c;
  if (posBusy.has(key)) return null; // still working them out: a filter or sort of this view uses row()
  posBusy.add(key);
  try {
    const list = dbRows(dbId, v, true), m = new Map(), gm = new Map();
    if (v.group) { const gr = groupRows(list, dbId, v); let n = 0; for (const g of gr ? gr.groups : []) { let k = 0; for (const x of g.rows) { k++; if (!m.has(x.id)) { m.set(x.id, ++n); gm.set(x.id, k); } } } }
    else list.forEach((x, i) => { m.set(x.id, i + 1); gm.set(x.id, i + 1); });
    const out = { gen: dbGen, at: now(), m, gm, n: list.length, list, vid: v.id };
    posCache.set(key, out);
    return out;
  } finally { posBusy.delete(key); }
}
function rowInfo(x, dbId, f) {
  if (!dbId) return null;
  const c = positions(dbId);
  if (!c) { const l = manualOrder(dbId, curView(dbId)), i = l.findIndex(y => y.id === x.id); return f === 'rows' ? l.length : i < 0 ? null : i + 1; }
  if (f === 'rows') return c.n;
  return (f === 'grouprow' ? c.gm : c.m).get(x.id) ?? null;
}
const rankCache = new WeakMap(), rankBusy = new Set();
function rankOf(x, dbId, node, dir) {
  const c = positions(dbId), list = c ? c.list : manualOrder(dbId, curView(dbId));
  const key = (c ? c.gen + '|' + c.vid : 'all|' + dbGen) + '|' + dbId + '|' + dir;
  let rc = rankCache.get(node);
  if (!rc || rc.key !== key) {
    if (rankBusy.has(node)) throw new Error('rank() can’t rank a value that uses this same rank.');
    rankBusy.add(node);
    try {
      const vals = list.map(y => { try { const r = T.evalFormula(node, fEnv(y, dbId, new Set())); const n = r instanceof Date ? r.getTime() : typeof r === 'number' ? r : typeof r === 'boolean' ? (r ? 1 : 0) : r == null || r === '' ? NaN : parseFloat(r); return Number.isFinite(n) ? n : null; } catch (e) { return null; } });
      const nums = vals.filter(n => n != null).sort((a, b) => dir === 'asc' ? a - b : b - a), m = new Map();
      list.forEach((y, i) => { const n = vals[i]; if (n != null) m.set(y.id, nums.indexOf(n) + 1); });
      rc = { key, m }; rankCache.set(node, rc);
    } finally { rankBusy.delete(node); }
  }
  return rc.m.get(x.id) ?? null;
}

/* ---------- cells, like a spreadsheet ---------- */
// Click a cell to choose it, click it again (or double-click, Enter, or just type) to change it. Shift or a drag chooses
// several; copy, cut and paste them (from and to Excel or Google Sheets too), Delete clears them, Ctrl+D fills down,
// the little square at the corner fills by dragging, Ctrl+Z undoes.
const COARSE = matchMedia('(pointer: coarse)');
const rowEls = () => [...document.querySelectorAll('#dbRows .dbr')];
const rkey = r => r.dataset.id + '|' + (r.dataset.g || '');
const colIds = () => [...document.querySelectorAll('#dbWrap .dbhr .dbh[data-col]')].map(h => h.dataset.col);
const cellIn = (r, c) => r ? r.querySelector('.dbc[data-c="' + CSS.escape(c) + '"]') : null;
function selBox() {
  const s = dbState.cell; if (!s || !$('dbRows')) return null;
  const rows = rowEls(), cols = colIds();
  const ra = rows.findIndex(r => rkey(r) === s.a.k), ca = cols.indexOf(s.a.c);
  if (ra < 0 || ca < 0) return null;
  let rb = rows.findIndex(r => rkey(r) === s.e.k), cb = cols.indexOf(s.e.c); if (rb < 0) rb = ra; if (cb < 0) cb = ca;
  return { rows, cols, ra, ca, rb, cb, r0: Math.min(ra, rb), r1: Math.max(ra, rb), c0: Math.min(ca, cb), c1: Math.max(ca, cb) };
}
function paintCells(focus) {
  for (const el of document.querySelectorAll('#dbRows .dbc.act, #dbRows .dbc.insel, #dbRows .dbc.fillpre')) el.classList.remove('act', 'insel', 'fillpre');
  const old = $('dbFill'); if (old) old.remove();
  const b = selBox();
  if (!b) { if (dbState.cell && $('dbRows')) dbState.cell = null; drawCellBar(); drawFxBar(); return; }
  drawFxBar();
  const multi = b.r0 !== b.r1 || b.c0 !== b.c1;
  if (multi) for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) { const el = cellIn(b.rows[r], b.cols[c]); if (el) el.classList.add('insel'); }
  const act = cellIn(b.rows[b.ra], b.cols[b.ca]);
  if (act) {
    act.classList.add('act');
    for (const el of document.querySelectorAll('#dbRows .dbc[tabindex="0"]')) if (el !== act) el.tabIndex = -1;
    act.tabIndex = 0;
    if (focus && document.activeElement !== act && $('modal').hidden && !document.querySelector('.pkov,.dtp') && !(document.activeElement && document.activeElement.matches('.dbin'))) act.focus();
  }
  if (!locked(dbState.id)) { const h = document.createElement('span'); h.id = 'dbFill'; h.className = 'dbfill'; h.title = 'Drag to fill'; h.setAttribute('aria-hidden', 'true'); const t = b.rows[0].closest('.dbtable'); if (t) { t.append(h); placeFill(); } }
  drawCellBar();
}
function placeFill() {
  const h = $('dbFill'), b = selBox(); if (!h || !b) return;
  const br = cellIn(b.rows[b.r1], b.cols[b.c1]); if (!br) { h.remove(); return; }
  const t = h.parentNode.getBoundingClientRect(), r = br.getBoundingClientRect();
  h.style.left = (r.right - t.left - 5) + 'px'; h.style.top = (r.bottom - t.top - 5) + 'px';
}
function setCell(k, c, extend, focus) {
  if (extend && dbState.cell) dbState.cell = { a: dbState.cell.a, e: { k, c } };
  else dbState.cell = { a: { k, c }, e: { k, c } };
  paintCells(focus);
}
function moveCell(dr, dc, extend, edge) {
  const b = selBox(); if (!b) return;
  let r = extend ? b.rb : b.ra, c = extend ? b.cb : b.ca;
  if (edge) { if (dr) r = dr < 0 ? 0 : b.rows.length - 1; if (dc) c = dc < 0 ? 0 : b.cols.length - 1; }
  else { r = Math.max(0, Math.min(b.rows.length - 1, r + dr)); c = Math.max(0, Math.min(b.cols.length - 1, c + dc)); }
  setCell(rkey(b.rows[r]), b.cols[c], extend, true);
  const el = cellIn(b.rows[r], b.cols[c]); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const focusCellSoon = () => { dbState.wantFocus = true; };
// writing values, with undo
const titlePatch = (x, t) => S.nodes.has(x.id) ? { name: t || x.name } : { title: t };
const snapItem = x => ({ id: x.id, props: JSON.parse(JSON.stringify(x.props || {})), t: S.nodes.has(x.id) ? x.name : x.title, done: S.done.has(x.id), timed: x.timed, ps: x.ps, pst: x.pst, pe: x.pe, pet: x.pet });
function restoreSnap(s) {
  let x = anyItem(s.id); if (!x) return;
  if (S.tasks.has(s.id) || S.done.has(s.id)) { if (s.done && S.tasks.has(s.id)) tick(s.id); else if (!s.done && S.done.has(s.id)) untick(s.id); x = anyItem(s.id); }
  const patch = { props: s.props, ...titlePatch(x, s.t) };
  if (S.tasks.has(s.id) || S.done.has(s.id) || S.nodes.has(s.id)) Object.assign(patch, { ps: s.ps, pe: s.pe, ...(S.nodes.has(s.id) ? {} : { pst: s.pst, pet: s.pet, timed: s.timed }) });
  putAny(x, patch);
}
const cellHist = { undo: [], redo: [] };
// op: { snaps: items as they were, add: entries to put back, del: entries to take away }
function applyOp(op) {
  const inv = { snaps: op.snaps.map(s => anyItem(s.id)).filter(Boolean).map(snapItem), add: op.del.map(id => S.entries.get(id)).filter(Boolean), del: op.add.map(e => e.id) };
  for (const e of op.add) Store.putEntry(e);
  for (const s of op.snaps) restoreSnap(s);
  for (const id of op.del) Store.delEntry(id);
  return inv;
}
function undoCells(redo) {
  const from = redo ? cellHist.redo : cellHist.undo, to = redo ? cellHist.undo : cellHist.redo;
  const op = from.pop(); if (!op) { toast(redo ? 'Nothing to redo.' : 'Nothing to undo in this table.'); return; }
  to.push(applyOp(op)); focusCellSoon();
}
// changes: [item, property, value]; made: entries just made (undo takes them away)
function cellWrite(changes, made) {
  if (!changes.length && !(made || []).length) return;
  const ids = new Set(changes.map(([x]) => x.id));
  for (const [x, p] of changes) if (p.type === 'relation' && p.own === false && p.pair) for (const y of dbItems(p.target)) ids.add(y.id);
  const snaps = [...ids].map(anyItem).filter(Boolean).filter(x => !(made || []).some(e => e.id === x.id)).map(snapItem);
  for (const [x, p, v] of changes) writeVal(x, p, v);
  cellHist.undo.push({ snaps, add: [], del: (made || []).map(e => e.id) });
  if (cellHist.undo.length > 60) cellHist.undo.shift();
  cellHist.redo = [];
}
function writeVal(x, p, v) {
  x = anyItem(x.id); if (!x) return;
  if (p.type === 'title') { putAny(x, titlePatch(x, v == null ? '' : String(v))); return; }
  if (p.builtin) {
    if (p.id === '$done') { if (!!v !== S.done.has(x.id)) { if (v) tick(x.id); else untick(x.id); } }
    else if (p.id === '$timed') putAny(x, { timed: !!v });
    else if (p.id === '$ps' || p.id === '$pe') { const k = p.id.slice(1), task = S.tasks.has(x.id) || S.done.has(x.id), s = v ? String(v).split('/')[0] : ''; putAny(x, task ? { [k]: s.slice(0, 10), [k + 't']: s.length > 10 ? s.slice(11, 16) : '' } : { [k]: s.slice(0, 10) }); }
    return;
  }
  if (p.type === 'relation') { setRel(x, p, Array.isArray(v) ? v : []); return; }
  setProp(x, p.id, v);
}
const writable = p => !!p && p.type !== 'button' && p.type !== 'files' && (p.type === 'title' || (p.builtin ? ['$done', '$timed', '$ps', '$pe'].includes(p.id) : !isRO(p)));
// a value as it is kept (to copy and paste inside the app)
function rawOf(x, p, dbId) {
  if (p.type === 'title') return itemName(x);
  if (p.builtin || ROTYPES.includes(p.type)) { const v = pval(x, p, dbId); return isTyped(v) ? (v.rt === 'f' ? v.v : v.v) : v; }
  if (p.type === 'relation') return [...relIds(x, p)];
  const v = (x.props || {})[p.id];
  return v == null ? null : JSON.parse(JSON.stringify(v));
}
// a value as text, the way Excel and Google Sheets read it
function copyText(x, p, dbId) {
  const v = pval(x, p, dbId);
  if (p.type === 'title') return itemName(x);
  if (p.type === 'check' || (isTyped(v) && v.rt === 'f' && typeof v.v === 'boolean')) return (isTyped(v) ? v.v : v) ? 'TRUE' : 'FALSE';
  if (p.type === 'number' || p.type === 'dur') return v == null || v === '' ? '' : p.type === 'dur' ? String(Math.round(v / 36000) / 100) : String(v);
  if (p.type === 'date') { const d = dParts(v); return !d ? '' : typeof v === 'number' ? T.dayKey(v) : String(v).replace('/', ' → ').replace(/T/g, ' '); }
  if (p.type === 'created' || p.type === 'edited' || p.type === 'completed') { if (!v) return ''; const d = new Date(v); return T.dayKey(v) + ' ' + z2(d.getHours()) + ':' + z2(d.getMinutes()); }
  if (isTyped(v) && (v.rt === 'number' || v.rt === 'pct') && v.v != null) return String(Math.round(v.v * 1e6) / 1e6);
  if (isTyped(v) && v.rt === 'f' && typeof v.v === 'number') return Number.isFinite(v.v) ? String(Math.round(v.v * 1e6) / 1e6) : '';
  if (isTyped(v) && v.rt === 'f' && v.v instanceof Date) return T.dayKey(v.v.getTime());
  return valText(x, p, dbId, v);
}
const tsvCell = s => /[\t\n\r"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
function parseTSV(s) {
  s = String(s || '').replace(/\r\n?/g, '\n'); if (s.endsWith('\n')) s = s.slice(0, -1);
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows;
}
function parseNum(t) {
  let s = String(t).trim().replace(/[\s\u00a0\u202f]/g, '').replace(/[^\d.,\-+eE%]/g, '');
  if (!s) return NaN;
  const pct = s.endsWith('%'); s = s.replace('%', '');
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = /,\d{3}$/.test(s) && s.indexOf(',') !== c ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : NaN;
}
// "2026-03-02", "02/03/2026", "Mar 2, 2026", "2026-03-02 14:30", "… → …", or an Excel date number
function parseDateText(t, p) {
  t = String(t).trim(); if (!t) return null;
  const parts = t.split(/\s*(?:→|->)\s*/);
  if (parts.length === 1 && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?\/\d{4}-\d{2}-\d{2}/.test(t)) parts.splice(0, 1, ...t.split('/'));
  const one = s => {
    s = s.trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s))) return mk(+m[1], +m[2], +m[3], m[4], m[5]);
    if ((m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(s))) {
      let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
      const mdy = a <= 12 && (b > 12 || (p && p.dfmt === 'mdy'));
      return mdy ? mk(y, a, b, m[4], m[5]) : mk(y, b, a, m[4], m[5]);
    }
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 20000 && +s < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000); return mk(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
    const ms = Date.parse(s); if (Number.isFinite(ms)) { const d = new Date(ms); return mk(d.getFullYear(), d.getMonth() + 1, d.getDate(), /\d:\d\d/.test(s) ? d.getHours() : null, /\d:\d\d/.test(s) ? d.getMinutes() : null); }
    return null;
  };
  function mk(y, mo, d, h, mi) {
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 999)) return null;
    const dt = new Date(y, mo - 1, d); if (dt.getMonth() !== mo - 1) return null;
    return y + '-' + z2(mo) + '-' + z2(d) + (h != null && h !== undefined && h !== '' && mi != null ? 'T' + z2(+h) + ':' + z2(+mi) : '');
  }
  const a = one(parts[0]); if (!a) return undefined;
  if (parts[1]) { const b = one(parts[1]); if (b && dateMsOf(b) >= dateMsOf(a)) return a + '/' + b; }
  return a;
}
// text pasted into a cell, as a value of that property (new options are made as needed; undefined: leave the cell)
function parseCell(dbId, p, text, acc) {
  const raw = String(text ?? ''), t = raw.trim();
  const optId = nm => {
    const all = [...(p.options || []), ...(acc[p.id] || [])];
    let o = all.find(y => y.name.toLowerCase() === nm.toLowerCase());
    if (!o) { o = { id: T.uid('o') + all.length, name: nm.slice(0, 100), color: NEXT_COLOR(all.length), ...(p.type === 'status' ? { g: 'todo' } : {}) }; (acc[p.id] = acc[p.id] || []).push(o); }
    return o.id;
  };
  const yes = s => /^(true|yes|oui|vrai|x|✓|✔|1|checked|☑)$/i.test(s);
  if (p.type === 'title') return t;
  if (p.builtin) {
    if (p.id === '$done' || p.id === '$timed') return yes(t);
    if (p.id === '$ps' || p.id === '$pe') { const d = t ? parseDateText(t, p) : null; return d === undefined ? undefined : d ? d.split('/')[0] : null; }
    return undefined;
  }
  switch (p.type) {
    case 'text': return raw.replace(/\s+$/, '') || null;
    case 'url': case 'email': case 'phone': return t || null;
    case 'number': { if (!t) return null; const n = parseNum(t); return Number.isFinite(n) ? n : undefined; }
    case 'check': return yes(t);
    case 'select': case 'status': { if (!t) return null; const whole = [...(p.options || []), ...(acc[p.id] || [])].some(y => y.name.toLowerCase() === t.toLowerCase()); return optId(whole ? t : t.split(/\s*[,;]\s*/)[0]); }
    case 'multi': return t ? [...new Set(t.split(/\s*[,;]\s*/).filter(Boolean).map(optId))] : [];
    case 'date': return t ? parseDateText(t, p) : null;
    case 'relation': {
      if (!t) return [];
      const items = dbItems(p.target), out = [];
      for (const nm of t.split(/\s*[,;]\s*/)) { const y = items.find(z => itemName(z).toLowerCase() === nm.toLowerCase()); if (y && !out.includes(y.id)) out.push(y.id); }
      return out;
    }
  }
  return undefined;
}
let cellClip = null;
function copyCells() {
  const b = selBox(); if (!b) return null;
  const dbId = dbState.id, lines = [], grid = [];
  for (let r = b.r0; r <= b.r1; r++) {
    const x = anyItem(b.rows[r].dataset.id), line = [], g = [];
    for (let c = b.c0; c <= b.c1; c++) { const p = findProp(dbId, b.cols[c]); if (!x || !p) { line.push(''); g.push(null); continue; } line.push(tsvCell(copyText(x, p, dbId))); g.push({ id: p.id, type: p.type, target: p.target, v: rawOf(x, p, dbId) }); }
    lines.push(line.join('\t')); grid.push(g);
  }
  const text = lines.join('\n');
  cellClip = { text, grid };
  return text;
}
function clearCells() {
  const b = selBox(); if (!b || !guard()) return;
  const dbId = dbState.id, ch = [];
  for (let r = b.r0; r <= b.r1; r++) {
    const x = anyItem(b.rows[r].dataset.id); if (!x) continue;
    for (let c = b.c0; c <= b.c1; c++) { const p = findProp(dbId, b.cols[c]); if (!writable(p) || (p.type === 'title' && S.nodes.has(x.id))) continue; ch.push([x, p, p.type === 'check' || p.builtin && p.type === 'check' ? false : p.type === 'relation' || p.type === 'multi' ? [] : p.type === 'title' ? '' : null]); }
  }
  cellWrite(ch); focusCellSoon();
}
function pasteCells(text) {
  const b = selBox(); if (!b || !guard()) return;
  const grid = parseTSV(text); if (!grid.length || (grid.length === 1 && grid[0].length === 1 && grid[0][0] === '' && !text)) return;
  const dbId = dbState.id, v = curView(dbId), mine = !BUILTIN_DB[dbId];
  const inner = cellClip && cellClip.text === text ? cellClip.grid : null;
  const one = grid.length === 1 && grid[0].length === 1, multi = b.r0 !== b.r1 || b.c0 !== b.c1;
  const targets = []; // [row index or item, column index, text, copied value]
  if (one && multi) { for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) targets.push([r, c, grid[0][0], inner ? inner[0][0] : null]); }
  else grid.forEach((line, i) => line.forEach((t, j) => targets.push([b.r0 + i, b.c0 + j, t, inner && inner[i] ? inner[i][j] : null])));
  // more rows than the table: new entries at the end (in a database of yours)
  const made = [], extra = Math.max(0, b.r0 + grid.length - b.rows.length);
  if (extra && !one) {
    if (!mine) toast('Only the rows already here were filled: new ones can’t be made here.');
    else { const pre = presetFor(dbId, v); for (let i = 0; i < extra; i++) { const e = newEntry(dbId, '', { props: pre.props }); made.push(e); } }
  }
  const itemAt = r => r < b.rows.length ? anyItem(b.rows[r].dataset.id) : made[r - b.rows.length] ? anyItem(made[r - b.rows.length].id) : null;
  const acc = {}, ch = [];
  for (const [r, c, t, cv] of targets) {
    if (c >= b.cols.length) continue;
    const x = itemAt(r), p = findProp(dbId, b.cols[c]); if (!x || !writable(p)) continue;
    let val;
    if (cv && cv.id === p.id) val = JSON.parse(JSON.stringify(cv.v ?? null));
    else if (cv && cv.type === p.type && !OPT_TYPES.includes(p.type) && !(p.type === 'relation' && cv.target !== p.target) && !p.builtin) val = JSON.parse(JSON.stringify(cv.v ?? null));
    else val = parseCell(dbId, p, t, acc);
    if (val === undefined) continue;
    if (p.type === 'relation' && p.lim === 1 && Array.isArray(val)) val = val.slice(0, 1);
    ch.push([x, p, val]);
  }
  for (const pid of Object.keys(acc)) { const p = customProps(dbId).find(q => q.id === pid); if (p) saveProp(dbId, T.propDef({ ...p, options: [...(p.options || []), ...acc[pid]] })); }
  cellWrite(ch, made);
  // choose what was pasted
  const lastR = one && multi ? b.r1 : b.r0 + grid.length - 1, lastC = one && multi ? b.c1 : Math.min(b.cols.length - 1, b.c0 + Math.max(...grid.map(l => l.length)) - 1);
  render();
  requestAnimationFrame(() => requestAnimationFrame(() => { const rows = rowEls(); const r = rows[Math.min(lastR, rows.length - 1)]; if (r) { dbState.cell = { a: { k: rkey(b.rows[b.r0]), c: b.cols[b.c0] }, e: { k: rkey(r), c: b.cols[lastC] } }; paintCells(true); } }));
  if (made.length) toast(plural(made.length, 'new row') + ' made for what you pasted.');
}
// filling: a copy of the chosen cells, or a series for numbers and dates (1, 2 → 3, 4…)
function fillRows(b, to) {
  const dbId = dbState.id, down = to > b.r1, from = down ? b.r1 + 1 : to, till = down ? to : b.r0 - 1;
  if (till < from) return;
  const src = b.rows.slice(b.r0, b.r1 + 1).map(r => anyItem(r.dataset.id)), ch = [];
  for (let c = b.c0; c <= b.c1; c++) {
    const p = findProp(dbId, b.cols[c]); if (!writable(p)) continue;
    const vals = src.map(x => x ? rawOf(x, p, dbId) : null), n = vals.length;
    let step = null, kind = '';
    if (n >= 2 && vals.every(v => typeof v === 'number')) { step = vals[1] - vals[0]; if (!vals.every((v, i) => !i || Math.abs(v - vals[i - 1] - step) < 1e-9)) step = null; else kind = 'n'; }
    if (n >= 2 && p.type === 'date' && vals.every(v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v))) { const ds = vals.map(v => Math.round(T.dateMs(v) / 86400000)); step = ds[1] - ds[0]; if (!ds.every((d, i) => !i || d - ds[i - 1] === step)) step = null; else kind = 'd'; }
    for (let r = from; r <= till; r++) {
      const x = anyItem(b.rows[r].dataset.id); if (!x || (p.type === 'title' && S.nodes.has(x.id) && !vals[0])) continue;
      const k = down ? r - b.r1 : b.r0 - r; // 1, 2, 3… away from the chosen cells
      let val;
      if (kind === 'n') val = down ? vals[n - 1] + step * k : vals[0] - step * k;
      else if (kind === 'd') { const base = down ? vals[n - 1] : vals[0], d = new Date(T.dateMs(base)); d.setDate(d.getDate() + (down ? 1 : -1) * step * k); val = T.dayKey(d.getTime()); }
      else val = JSON.parse(JSON.stringify(down ? vals[(k - 1) % n] : vals[n - 1 - ((k - 1) % n)]));
      ch.push([x, p, val]);
    }
  }
  cellWrite(ch);
  dbState.cell = { a: { k: rkey(b.rows[down ? b.r0 : b.r1]), c: b.cols[b.c0] }, e: { k: rkey(b.rows[down ? till : from]), c: b.cols[b.c1] } };
  focusCellSoon();
}
function fillDown() {
  const b = selBox(); if (!b || b.r0 === b.r1 || !guard()) { if (b && b.r0 === b.r1) toast('Choose the cells to fill first: the first row is copied into the others.'); return; }
  const dbId = dbState.id, top = anyItem(b.rows[b.r0].dataset.id), ch = [];
  for (let c = b.c0; c <= b.c1; c++) {
    const p = findProp(dbId, b.cols[c]); if (!writable(p) || !top) continue;
    const v = rawOf(top, p, dbId);
    for (let r = b.r0 + 1; r <= b.r1; r++) { const x = anyItem(b.rows[r].dataset.id); if (x && !(p.type === 'title' && S.nodes.has(x.id) && !v)) ch.push([x, p, JSON.parse(JSON.stringify(v))]); }
  }
  cellWrite(ch); focusCellSoon();
}
// changing the chosen cell: ch is the key you typed, if you started by typing
let editAt = 0;
function editActive(ch) {
  const b = selBox(); if (!b || !guard()) return;
  editAt = Date.now();
  const r = b.rows[b.ra], col = b.cols[b.ca], el = cellIn(r, col), x = anyItem(r.dataset.id), dbId = dbState.id, p = findProp(dbId, col);
  if (!x || !p || !el) return;
  if (b.r0 !== b.r1 || b.c0 !== b.c1) { dbState.cell = { a: dbState.cell.a, e: dbState.cell.a }; paintCells(false); }
  const after = (key, shift) => { focusCellSoon(); if (key === 'Enter') requestAnimationFrame(() => requestAnimationFrame(() => moveCell(shift ? -1 : 1, 0))); else if (key === 'Tab') requestAnimationFrame(() => requestAnimationFrame(() => moveCell(0, shift ? -1 : 1))); };
  if (p.type === 'title' && !p.ro) { inlineInput(el, ch != null ? ch : itemName(x), 'title', t => { if (t !== itemName(x) && (t || !S.nodes.has(x.id))) cellWrite([[x, p, t]]); }, { end: ch != null, after }); return; }
  if (!p.builtin && ['text', 'number', 'url', 'email', 'phone'].includes(p.type)) { const v = pval(x, p, dbId); inlineInput(el, ch != null ? ch : v, p.type, nv => { if (nv !== v && !(nv == null && (v == null || v === ''))) cellWrite([[x, p, nv]]); }, { end: ch != null, after }); return; }
  if (!p.builtin && OPT_TYPES.includes(p.type)) { optionPicker(dbId, p.id, x, { q: ch && ch.trim() ? ch : '', back: () => { focusCellSoon(); render(); } }); return; }
  // a formula: change it in the formula bar (on a phone, in its settings); a rollup: in its settings
  if (!p.builtin && p.type === 'formula') {
    const inp = $('dbFxIn'); drawFxBar();
    if (inp && !inp.hidden && !COARSE.matches) { inp.focus(); const n = inp.value.length; inp.setSelectionRange(n, n); } else propEditor(dbId, p.id, null, null, { item: x });
    return;
  }
  if (!p.builtin && p.type === 'rollup') { propEditor(dbId, p.id, null, null, { item: x }); return; }
  if (ch != null && p.type === 'check') return;
  if (p.type === 'check' && !p.ro) { cellWrite([[x, p, !pval(x, p, dbId)]]); focusCellSoon(); return; }
  focusCellSoon();
  editCell(x, p, dbId, el);
}
function cellMenu() {
  const b = selBox(); if (!b) return;
  const dbId = dbState.id, v = curView(dbId), x = anyItem(b.rows[b.ra].dataset.id), mine = !BUILTIN_DB[dbId], n = b.r1 - b.r0 + 1;
  const items = [['Change it', () => editActive()], ['Copy', () => clipWrite()], ['Cut', () => { if (clipWrite()) clearCells(); }], ['Paste', () => clipRead()], ['Clear', () => clearCells()]];
  if (n > 1) items.push(['Fill down (copy the first row)', () => fillDown()]);
  if (x) items.push(['Open the page', () => openItem(x, true)]);
  if (mine && x && n === 1) items.push(['Insert a row above', () => insertRow(dbId, v, x, -1)], ['Insert a row below', () => insertRow(dbId, v, x, 1)]);
  if (mine) items.push([n > 1 ? 'Duplicate these rows' : 'Duplicate the row', () => bulkDup(dbId, [...new Set(b.rows.slice(b.r0, b.r1 + 1).map(r => r.dataset.id))])],
    [n > 1 ? 'Delete these rows' : 'Delete the row', () => dbBulkDelete(dbId, [...new Set(b.rows.slice(b.r0, b.r1 + 1).map(r => r.dataset.id))]), 'warn']);
  if (dbId === 'db-task' && x) items.push([n > 1 ? 'Duplicate these tasks' : 'Duplicate the task', () => { const ids = [...new Set(b.rows.slice(b.r0, b.r1 + 1).map(r => r.dataset.id))]; if (ids.length > 1) copyTasks(ids); else askCopyTask(ids[0]); }]);
  items.push(['Undo', () => undoCells(false)], ['Redo', () => undoCells(true)]);
  menuSheet(n > 1 || b.c0 !== b.c1 ? (n * (b.c1 - b.c0 + 1)) + ' cells' : (findProp(dbId, b.cols[b.ca]) || {}).name || 'Cell', items);
}
function insertRow(dbId, v, x, dir) {
  if (v.sort.length) toast('This view is sorted: the new row goes where its sort puts it.');
  const pre = presetFor(dbId, v), e = newEntry(dbId, '', { props: pre.props, rel: pre.rel });
  const l = manualOrder(dbId, v).filter(y => y.id !== e.id), i = l.findIndex(y => y.id === x.id);
  if (i >= 0) reorder('e', e.id, vOrdKey(v), dir < 0 ? (l[i - 1] || {}).id : x.id, dir < 0 ? x.id : (l[i + 1] || {}).id, manualOrder(dbId, v));
  cellHist.undo.push({ snaps: [], add: [], del: [e.id] }); cellHist.redo = [];
  draw();
  const row = document.querySelector('#dbRows .dbr[data-id="' + e.id + '"]');
  if (row) { setCell(rkey(row), '$title', false, true); editActive(''); }
}
// the clipboard, from buttons and menus (the keyboard uses the copy, cut and paste events)
function clipWrite() {
  const t = copyCells(); if (t == null) return false;
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => toast('Copied.'), () => toast('Copied (inside the app).'));
  else toast('Copied (inside the app).');
  return true;
}
async function clipRead() {
  let t = null;
  try { if (navigator.clipboard && navigator.clipboard.readText) t = await navigator.clipboard.readText(); } catch (e) { t = null; }
  if (t == null) { if (cellClip) t = cellClip.text; else { toast('Paste with Ctrl+V (or ⌘V), or allow the app to read the clipboard.'); return; } }
  pasteCells(t);
}
// on a phone: a bar of buttons for the chosen cells
let cellMore = false;
function drawCellBar() {
  let bar = $('dbCellBar');
  const b = dbState.cell && ui.view === 'db' && COARSE.matches && curView(dbState.id).type === 'table' ? selBox() : null;
  if (!b) { if (bar) bar.hidden = true; return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'dbCellBar'; bar.className = 'dbcellbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Cells'); document.body.append(bar); bar.addEventListener('click', cellBarClick); }
  const n = (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1);
  bar.innerHTML = '<span class="cbn">' + (n > 1 ? n + ' cells' : esc((findProp(dbState.id, b.cols[b.ca]) || {}).name || '')) + '</span>' +
    '<button type="button" data-cb="edit">Change</button><button type="button" data-cb="more" aria-pressed="' + cellMore + '">Select more</button><button type="button" data-cb="copy">Copy</button><button type="button" data-cb="paste">Paste</button>' +
    '<button type="button" data-cb="clear">Clear</button>' + (b.r0 !== b.r1 ? '<button type="button" data-cb="fill">Fill down</button>' : '') + '<button type="button" data-cb="menu" aria-label="More">' + dotsSVG + '</button><button type="button" data-cb="x" aria-label="Done">×</button>';
  bar.hidden = false;
}
function cellBarClick(e) {
  const b = e.target.closest('[data-cb]'); if (!b) return;
  const k = b.dataset.cb;
  if (k === 'edit') editActive(); else if (k === 'copy') clipWrite(); else if (k === 'paste') clipRead(); else if (k === 'clear') clearCells(); else if (k === 'fill') fillDown(); else if (k === 'menu') cellMenu();
  else if (k === 'more') { cellMore = !cellMore; drawCellBar(); }
  else if (k === 'x') { cellMore = false; dbState.cell = null; paintCells(false); }
}
// choosing cells with the mouse or a finger
let cellDown = null, cellTap = null, fillDrag = null, chipSel = 0;
$('dbv').addEventListener('pointerdown', e => {
  if (e.button !== 0 || drag || gd) return;
  if (e.target.closest('#dbFill')) { startFill(e); return; }
  const c = e.target.closest('#dbRows .dbc[data-c]'); if (!c || c.classList.contains('editing')) return;
  // a related entry in a cell opens its page only once the cell is chosen
  if (e.target.closest('[data-open]')) { if (c.classList.contains('act')) { chipSel = 0; return; } chipSel = Date.now(); }
  else if (e.target.closest('a,button,input,textarea,select,.dbck')) return;
  const r = c.closest('.dbr'), k = rkey(r), col = c.dataset.c, s = dbState.cell;
  const same = !!s && s.a.k === k && s.a.c === col && s.e.k === k && s.e.c === col;
  if (e.pointerType === 'mouse') {
    if (e.shiftKey && s) { e.preventDefault(); setCell(k, col, true, true); return; }
    e.preventDefault();
    cellDown = { k, c: col, same, moved: false };
    setCell(k, col, false, true);
  } else cellTap = { k, c: col, same, x: e.clientX, y: e.clientY, t: Date.now() };
});
addEventListener('pointermove', e => {
  if (fillDrag) { moveFill(e); return; }
  if (!cellDown || e.pointerType !== 'mouse' || !(e.buttons & 1)) return;
  const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest('#dbRows .dbc[data-c]');
  if (!c) return;
  const k = rkey(c.closest('.dbr'));
  if (k === dbState.cell.e.k && c.dataset.c === dbState.cell.e.c) return;
  cellDown.moved = true; setCell(k, c.dataset.c, true, false);
});
addEventListener('pointerup', e => {
  if (fillDrag) { endFill(true); return; }
  if (cellDown && e.pointerType === 'mouse') { const d = cellDown; cellDown = null; if (!d.moved && d.same && !e.shiftKey) editActive(); return; }
  if (cellTap && e.pointerType !== 'mouse') {
    const t = cellTap; cellTap = null;
    if (drag || Date.now() - dragEndAt < 300 || Date.now() - t.t > 600 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return;
    if (cellMore && dbState.cell) setCell(t.k, t.c, true, false);
    else if (t.same) editActive();
    else setCell(t.k, t.c, false, false);
  }
});
addEventListener('pointercancel', () => { cellDown = null; cellTap = null; if (fillDrag) endFill(false); });
$('dbv').addEventListener('dblclick', e => { const c = e.target.closest('#dbRows .dbc[data-c]'); if (c && !e.target.closest('a,button,.dbck,[data-open],.dbin') && Date.now() - editAt > 600 && !document.querySelector('.pkov,.dtp')) { e.preventDefault(); editActive(); } });
$('dbv').addEventListener('contextmenu', e => {
  const c = e.target.closest('#dbRows .dbc[data-c]'); if (!c || drag || dpend || COARSE.matches) return;
  e.preventDefault();
  const k = rkey(c.closest('.dbr')), b = selBox();
  const inside = b && (() => { const rows = b.rows, i = rows.indexOf(c.closest('.dbr')), j = b.cols.indexOf(c.dataset.c); return i >= b.r0 && i <= b.r1 && j >= b.c0 && j <= b.c1; })();
  if (!inside) setCell(k, c.dataset.c, false, true);
  cellMenu();
});
document.addEventListener('scroll', e => { if (e.target && e.target.id === 'dbWrap') { placeFill(); e.target.classList.toggle('hscr', e.target.scrollLeft > 1); } }, { capture: true, passive: true });
addEventListener('resize', placeFill);
// the fill handle
function startFill(e) {
  const b = selBox(); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  fillDrag = { b, to: null };
  document.documentElement.classList.add('filling');
}
function moveFill(e) {
  const d = fillDrag; if (!d) return;
  if (e.clientY > innerHeight - 40) window.scrollBy(0, 12); else if (e.clientY < 90) window.scrollBy(0, -12);
  const el = document.elementFromPoint(e.clientX, e.clientY), r = el && el.closest('#dbRows .dbr');
  if (!r) return;
  const rows = rowEls(), i = rows.indexOf(r);
  d.to = i > d.b.r1 || i < d.b.r0 ? i : null;
  for (const c of document.querySelectorAll('#dbRows .dbc.fillpre')) c.classList.remove('fillpre');
  if (d.to == null) return;
  const lo = Math.min(d.to, d.b.r0), hi = Math.max(d.to, d.b.r1);
  for (let k = lo; k <= hi; k++) if (k < d.b.r0 || k > d.b.r1) for (let c = d.b.c0; c <= d.b.c1; c++) { const cell = cellIn(rows[k], d.b.cols[c]); if (cell) cell.classList.add('fillpre'); }
}
function endFill(keep) {
  const d = fillDrag; fillDrag = null; document.documentElement.classList.remove('filling'); dragEndAt = Date.now();
  for (const c of document.querySelectorAll('#dbRows .dbc.fillpre')) c.classList.remove('fillpre');
  if (keep && d && d.to != null && guard()) fillRows({ ...d.b, rows: rowEls() }, d.to);
}
// the keyboard on a chosen cell
$('dbv').addEventListener('keydown', e => {
  const c = e.target.closest && e.target.closest('#dbRows .dbc[data-c]');
  if (!c || e.target !== c || e.altKey) return;
  if (!dbState.cell || !selBox()) setCell(rkey(c.closest('.dbr')), c.dataset.c, false, false);
  const mod = e.ctrlKey || e.metaKey, k = e.key;
  const go = (dr, dc) => { e.preventDefault(); moveCell(dr, dc, e.shiftKey, mod); };
  if (k === 'ArrowUp') go(-1, 0); else if (k === 'ArrowDown') go(1, 0); else if (k === 'ArrowLeft') go(0, -1); else if (k === 'ArrowRight') go(0, 1);
  else if (k === 'Tab') { e.preventDefault(); moveCell(0, e.shiftKey ? -1 : 1, false, false); }
  else if (k === 'Home' || k === 'End') { e.preventDefault(); moveCell(mod ? (k === 'Home' ? -1 : 1) : 0, k === 'Home' ? -1 : 1, e.shiftKey, true); }
  else if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); moveCell(k === 'PageUp' ? -10 : 10, 0, e.shiftKey, false); }
  else if (k === 'Enter' || k === 'F2') { e.preventDefault(); editActive(); }
  else if (k === 'Escape') { if (dbState.cell) { dbState.cell = { a: dbState.cell.a, e: dbState.cell.a }; paintCells(true); } }
  else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearCells(); }
  else if (mod && k.toLowerCase() === 'a') { e.preventDefault(); const rows = rowEls(), cols = colIds(); if (rows.length) { dbState.cell = { a: { k: rkey(rows[0]), c: cols[0] }, e: { k: rkey(rows[rows.length - 1]), c: cols[cols.length - 1] } }; paintCells(true); } }
  else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); fillDown(); }
  else if (mod && (k.toLowerCase() === 'y' || (k.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); undoCells(true); }
  else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); undoCells(false); }
  else if (k === ' ' && (findProp(dbState.id, c.dataset.c) || {}).type === 'check') { e.preventDefault(); editActive(); }
  else if (k.length === 1 && !mod) { e.preventDefault(); editActive(k); }
});
const cellsFocused = () => { const a = document.activeElement; return !!(a && a.matches && a.matches('#dbRows .dbc[data-c]') && dbState.cell); };
document.addEventListener('copy', e => { if (!cellsFocused()) return; const t = copyCells(); if (t == null) return; e.preventDefault(); e.clipboardData.setData('text/plain', t); });
document.addEventListener('cut', e => { if (!cellsFocused()) return; const t = copyCells(); if (t == null) return; e.preventDefault(); e.clipboardData.setData('text/plain', t); clearCells(); });
document.addEventListener('paste', e => { if (!cellsFocused()) return; e.preventDefault(); pasteCells(e.clipboardData.getData('text/plain')); });

/* ---------- gallery and list views ---------- */
const VT_NAMES = { table: 'Table', gallery: 'Gallery', list: 'List', chart: 'Chart' };
const galSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="7.5" height="7" rx="1.5"/><rect x="13" y="4" width="7.5" height="7" rx="1.5"/><rect x="3.5" y="13" width="7.5" height="7" rx="1.5"/><rect x="13" y="13" width="7.5" height="7" rx="1.5"/></svg>';
const listSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12"/><circle cx="4.5" cy="6.5" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17.5" r="1"/></svg>';
const vtIco = t => t === 'gallery' ? galSVG : t === 'list' ? listSVG : t === 'chart' ? chartSVG : tableSVG;
// the properties a view shows: the table's columns, or the ones chosen for cards and lists
function viewProps(dbId, v) {
  if (v.type === 'table') return dbColumns(dbId, v);
  return [findProp(dbId, '$title'), ...v.show.map(id => findProp(dbId, id)).filter(p => p && p.id !== '$title')];
}
function coverOf(x, v, dbId) {
  if (v.cover === 'none') return null;
  if (v.cover) { const p = customProps(dbId).find(q => q.id === v.cover && q.type === 'files'), l = p ? pval(x, p, dbId) : null; return Array.isArray(l) && l.length ? l[0] : ''; }
  const ids = T.noteImages(x.body || x.note || '');
  return ids.length ? ids[0] : '';
}
const rowColor = (x, v, dbId) => { for (const c of v.colors) if (!c.p && treeCount(c.f) && matchTree(x, c.f, dbId)) return c.color; return ''; };
function capRows(list, gk, v) { const lim = v.limit || 1e9, n = lim + ((dbState.more || {})[gk] || 0); return [list.slice(0, n), list.length - n]; }
const moreBtn = (left, gk, v) => left > 0 ? '<button type="button" class="dbmore" data-skip data-more="' + esc(gk) + '">Load ' + Math.min(left, v.limit || left) + ' more <small>(' + left + ' not shown)</small></button>' : '';
function groupHead(g, gp, v, dbId, mine, attrs) {
  const shut = v.group.closed.includes(g.key), sample = g.rows[0] ? pval(g.rows[0], gp, dbId) : null;
  const info = isTyped(sample) ? { rt: sample.rt, v: sample.v, text: valText(g.rows[0], gp, dbId, sample) } : sample != null && !['select', 'status', 'multi', 'check', 'relation', 'nodes', 'tasks', 'items'].includes(gp.type) ? { text: valText(g.rows[0], gp, dbId, sample) } : null;
  return '<div class="dbgh' + (shut ? ' shut' : '') + '" role="heading" aria-level="3" data-gh="' + esc(g.key) + '"' + (attrs || '') + '><span class="dbghi"><button type="button" class="dbghb" data-gtog="' + esc(g.key) + '" aria-expanded="' + !shut + '">' + chevSVG +
    '<span class="dbghl">' + groupLabel(g.key, gp, v.group, info) + '</span><span class="gsn">' + g.rows.length + '</span></button>' +
    (mine ? '<button type="button" class="dbgadd" data-db="' + (v.type === 'table' ? 'addrow' : 'addcard') + '" data-gk="' + esc(g.key) + '" aria-label="New in this group">' + plusSVG + '</button>' : '') + '</span></div>';
}
function cardHTML(x, dbId, v, props, gk) {
  const cov = coverOf(x, v, dbId), rc = rowColor(x, v, dbId), on = dbState.sel.has(x.id);
  return '<div class="dbcard' + (rc ? ' rc o-' + rc : '') + (on ? ' sel' : '') + (S.done.has(x.id) ? ' done' : '') + '" role="listitem" tabindex="0" data-id="' + esc(x.id) + '"' + (gk != null ? ' data-g="' + esc(gk) + '"' : '') + '>' +
    '<button type="button" class="dbsel" data-sel="' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="Select “' + esc(itemName(x)) + '”">' + checkSVG + '</button>' +
    (cov === null ? '' : '<div class="dbcov' + (v.fit ? ' fit' : '') + '">' + (cov ? '<img data-img="' + esc(cov) + '" alt="">' : '') + '</div>') +
    '<div class="dbcb"><div class="dbct">' + (v.icons ? itemIco(x, true) : '') + '<span class="dbtn">' + esc(itemName(x) || 'Untitled') + '</span></div>' +
    props.filter(p => p.id !== '$title').map(p => {
      const val = pval(x, p, dbId); if (p.type !== 'button' && p.type !== 'check' && isEmptyV(val)) return '';
      const label = ['number', 'formula', 'rollup', 'dur', 'uid', 'date', 'created', 'edited', 'completed'].includes(p.type) ? '<small class="dbcpk">' + esc(p.name) + '</small>' : '';
      return '<div class="dbcp t-' + p.type + '" title="' + esc(p.name) + '">' + label + valHTML(val, p, dbId, x) + (p.type === 'check' ? '<span>' + esc(p.name) + '</span>' : '') + '</div>';
    }).join('') + '</div></div>';
}
/* ---------- the chart view (2.20), like Notion's: bars, horizontal bars, a line or a donut ---------- */
const chartSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="6" width="3" height="11.5" rx="1"/><rect x="15.5" y="9" width="3" height="8.5" rx="1"/></svg>';
const CH_KINDS = [['bar', 'Vertical bars'], ['hbar', 'Horizontal bars'], ['line', 'Line'], ['donut', 'Donut']];
const CH_KIND_SVG = {
  bar: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="6" width="3" height="11.5" rx="1"/><rect x="15.5" y="9" width="3" height="8.5" rx="1"/>',
  hbar: '<path d="M4 4v16"/><rect x="6.5" y="5.5" width="10" height="3" rx="1"/><rect x="6.5" y="10.5" width="13" height="3" rx="1"/><rect x="6.5" y="15.5" width="6" height="3" rx="1"/>',
  line: '<path d="M4 20h16"/><path d="M4.5 15.5l4.5-5 4 3 6.5-7.5"/>',
  donut: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 4.5V8.5M18.5 15.8l-3.4-2"/>'
};
const CH_FNS = [['sum', 'Sum'], ['avg', 'Average'], ['median', 'Median'], ['min', 'Smallest'], ['max', 'Largest']];
const CH_H = { s: 220, m: 320, l: 440, xl: 580 };
const OPT_HEX = { gray: '#8c8c8c', brown: '#a0705a', orange: '#e07b24', yellow: '#d5a413', green: '#3f9a5c', blue: '#3a7fd2', purple: '#8e5cc5', pink: '#d0569c', red: '#d8504a' };
const CH_REL = ['relation', 'nodes', 'tasks', 'items'];
const chXProps = dbId => allProps(dbId).filter(p => p.id === '$title' || GROUPABLE(p));
const chYProps = dbId => allProps(dbId).filter(p => p.type !== 'title' && calcFns(p).includes('sum'));
const chDateProp = (p, rows, dbId) => ['date', 'created', 'edited', 'completed'].includes(p.type) || (p.type === 'rollup' && filterKind(p) === 'date') ||
  (p.type === 'formula' && rows.slice(0, 20).some(x => { const v = pval(x, p, dbId); return isTyped(v) && (v.rt === 'date' || v.v instanceof Date); }));
// a chart for a new view: along X a choice property if there is one, else a relation, else when entries were made
function chartDefaults(dbId) {
  const ps = chXProps(dbId);
  const x = ps.find(p => p.type === 'status') || ps.find(p => p.type === 'select') || ps.find(p => p.type === 'multi') || ps.find(p => CH_REL.includes(p.type) && !p.builtin) || ps.find(p => p.type === 'created') || ps.find(p => CH_REL.includes(p.type)) || ps[0];
  return { kind: 'bar', x: x ? x.id : '', xBy: 'month', y: 'count', fn: 'sum' };
}
// the dates between the first and the last bucket, so a line over time has no holes
function chFillDates(keys, by) {
  const ks = keys.filter(k => k).sort(); if (ks.length < 2) return keys;
  const out = [], last = ks[ks.length - 1];
  let k = ks[0];
  const next = k2 => by === 'year' ? String(+k2 + 1) : by === 'month' ? (() => { let [y, m] = k2.split('-').map(Number); m++; if (m > 12) { m = 1; y++; } return y + '-' + String(m).padStart(2, '0'); })()
    : T.dayKey(T.addDays(T.dateMs(k2), by === 'week' ? 7 : 1));
  while (k <= last && out.length < 400) { out.push(k); k = next(k); }
  return keys.includes('') ? ['', ...out] : out;
}
function chLabel(key, p, by, rows, dbId) {
  if (p.id === '$title') return itemName(anyItem(key)) || 'Untitled';
  if (key === '') return 'No ' + p.name;
  if (OPT_TYPES.includes(p.type)) { const o = optOf(p, key); return o ? o.name : 'Deleted option'; }
  if (p.type === 'check') return key === '1' ? 'Checked' : 'Unchecked';
  if (CH_REL.includes(p.type)) return itemName(anyItem(key)) || 'Deleted';
  if (key[0] === '#') { const n = +key.slice(1); return p.type === 'dur' ? T.fmtDur(n) + ' – ' + T.fmtDur(n + (p.size || 10) * 3600000) : fmtNum(n) + ' – ' + fmtNum(n + (p.size || 10)); }
  if (by === 'rel' && REL_GROUPS[key]) return REL_GROUPS[key];
  if (/^\d{4}$/.test(key)) return key;
  if (/^\d{4}-\d{2}$/.test(key)) return new Date(+key.slice(0, 4), +key.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) { const d = new Date(T.dateMs(key)); return (by === 'week' ? 'Week of ' : '') + d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); }
  const x = rows && rows[0]; return x ? (valText(x, p, dbId) || key) : key;
}
const chOptHex = (p, key) => { if (!p || !OPT_TYPES.includes(p.type)) return null; const o = optOf(p, key); return o && OPT_HEX[o.color] || null; };
/* ---------- chart parameters (2.34) ----------
   Above a chart: any property, or the calendar date, with the value you want to see. Which parameters a chart has is part
   of the view (so it's the same on your devices); the value chosen now stays on this device.
   The calendar date isn't a property: it's every day there is, also those where nothing was done. */
const CAL_PROP = { id: '$cal', name: 'Calendar date', type: 'date', builtin: true, cal: true, ro: true, get: () => null };
const chProp = (dbId, id) => id === '$cal' ? CAL_PROP : findProp(dbId, id);
const chPs = v => v.chart.ps || []; // views saved before 2.34 have none
const chParams = (dbId, v) => chPs(v).filter(q => chProp(dbId, q.p));
const cpVals = (dbId, v) => ((ui.chp || {})[dbId + '|' + v.id]) || {};
// what holds the parameters: the view of a database, or the Notes tab (2.35)
const cpView = (dbId, vid) => vid === '@notes' ? NOTES_VIEW() : dbDef(dbId).views.find(w => w.id === vid);
const cpRows = (dbId, v) => v.id === '@notes' ? noteBase() : dbRows(dbId, v);
function cpSave(dbId, vid, fn) { if (vid !== '@notes') return saveView(dbId, vid, fn); if (!guard()) return false; putNt({ ps: fn(NOTES_VIEW()).chart.ps }); return true; }
function setCp(dbId, vid, pid, val) {
  const k = dbId + '|' + vid, m = { ...((ui.chp || {})[k] || {}) };
  if (val) m[pid] = val; else delete m[pid];
  ui.chp = { ...(ui.chp || {}), [k]: m }; if (!Object.keys(m).length) delete ui.chp[k];
  saveUI(); render();
}
// time and finished tasks as they were in one period: everything read inside fn counts only that period
function withCal(sc, fn) { const was = calScope; calScope = sc || null; try { return fn(); } finally { calScope = was; } }
let sesMemo = null;
function sesIn(f, t) {
  if (!sesMemo || sesMemo.gen !== dbGen || now() - sesMemo.at > 30000) { const l = liveSessions().sort((a, b) => a.s - b.s); sesMemo = { gen: dbGen, at: now(), l, max: l.reduce((m, r) => Math.max(m, r.e - r.s), 0) }; }
  const l = sesMemo.l; let a = 0, b = l.length; const from = f - sesMemo.max;
  while (a < b) { const m = (a + b) >> 1; if (l[m].s < from) a = m + 1; else b = m; }
  const out = []; for (let i = a; i < l.length && l[i].s < t; i++) if (l[i].e > f) out.push(l[i]);
  return out;
}
function nodesAbove(t) { const s = new Set(), q = actsOf(t).slice(); while (q.length) { const id = q.pop(); if (s.has(id) || !S.nodes.has(id)) continue; s.add(id); q.push(...parentsOf(S.nodes.get(id))); } return s; }
function dbcIn(sc) {
  if (sc.c && sc.c.gen === dbGen) return sc.c;
  const base = withCal(null, dbc), c = { ...base }, memo = {}, lazy = (k, fn) => ({ enumerable: true, get: () => memo[k] || (memo[k] = fn()) });
  Object.defineProperties(c, {
    total: lazy('total', () => totalsOnce(sesIn(sc.f, sc.t), sc.f, sc.t)),
    spent: lazy('spent', () => { const m = new Map(); for (const r of sesIn(sc.f, sc.t)) if (r.k) m.set(r.k, (m.get(r.k) || 0) + Math.min(r.e, sc.t) - Math.max(r.s, sc.f)); return m; }),
    doneN: lazy('doneN', () => { const m = new Map(); for (const t of S.done.values()) if (t.done >= sc.f && t.done < sc.t) for (const a of nodesAbove(t)) m.set(a, (m.get(a) || 0) + 1); return m; })
  });
  return (sc.c = c);
}
/* a chosen date: { m: day, week, month, year, range, last or none, d: a day or 'today' (it then moves with the days), e: the last day, n: how many days } */
const cpDay = d => d === 'today' || !T.isDate(d) ? todayStr() : d;
function chPeriod(val) {
  if (!val || val.m === 'none') return null;
  const f = T.dateMs(cpDay(val.d)), x = new Date(f);
  if (val.m === 'week') { const s = T.weekStart(f); return { f: s, t: T.addDays(s, 7) }; }
  if (val.m === 'month') return { f: new Date(x.getFullYear(), x.getMonth(), 1).getTime(), t: new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime() };
  if (val.m === 'year') return { f: new Date(x.getFullYear(), 0, 1).getTime(), t: new Date(x.getFullYear() + 1, 0, 1).getTime() };
  if (val.m === 'last') { const td = T.dateMs(todayStr()); return { f: T.addDays(td, 1 - (val.n || 7)), t: T.addDays(td, 1) }; }
  if (val.m === 'range') { const e = T.dateMs(cpDay(val.e || val.d)); return { f: Math.min(f, e), t: T.addDays(Math.max(f, e), 1) }; }
  return { f, t: T.addDays(f, 1) };
}
const cpFmt = (ms, o) => new Date(ms).toLocaleDateString(undefined, o);
function cpDateText(val, p) {
  if (val.m === 'none') return 'No ' + p.name;
  const { f, t } = chPeriod(val), z = T.addDays(t, -1), D = { day: 'numeric', month: 'short', year: 'numeric' }, mv = val.d === 'today' || val.m === 'last';
  const s = val.m === 'month' ? cpFmt(f, { month: 'long', year: 'numeric' }) : val.m === 'year' ? cpFmt(f, { year: 'numeric' }) : val.m === 'day' ? cpFmt(f, { weekday: 'short', ...D }) : cpFmt(f, new Date(f).getFullYear() === new Date(z).getFullYear() ? { day: 'numeric', month: 'short' } : D) + ' – ' + cpFmt(z, mv && new Date(f).getFullYear() === new Date(z).getFullYear() ? { day: 'numeric', month: 'short' } : D);
  return mv ? ({ day: 'Today', week: 'This week', month: 'This month', year: 'This year' }[val.m] || 'Last ' + (val.n || 7) + ' days') + ' · ' + s : s;
}
function cpStepDate(val, dir) {
  const { f, t } = chPeriod(val), x = new Date(f), k = ms => T.dayKey(ms);
  if (val.m === 'day') return { m: 'day', d: k(T.addDays(f, dir)) };
  if (val.m === 'week') return { m: 'week', d: k(T.addDays(f, 7 * dir)) };
  if (val.m === 'month') return { m: 'month', d: k(new Date(x.getFullYear(), x.getMonth() + dir, 1).getTime()) };
  if (val.m === 'year') return { m: 'year', d: k(new Date(x.getFullYear() + dir, 0, 1).getTime()) };
  const n = Math.round((t - f) / T.DAY); return { m: 'range', d: k(T.addDays(f, n * dir)), e: k(T.addDays(f, n * dir + n - 1)) };
}
/* what puts an entry on a calendar date: time tracked, finished, a tracked or finished item linked to it, or any of its dates */
const cpDateProps = dbId => allProps(dbId).filter(p => p.type === 'date' || ['created', 'edited', 'completed'].includes(p.type));
function calWays(dbId) {
  const w = [];
  if (dbId === 'db-task') w.push(['$trk', 'Time tracked on it'], ['$fin', 'Finished']);
  else if (BUILTIN_DB[dbId] && dbId !== 'db-note') w.push(['$trk', 'Time tracked in it'], ['$fin', 'A task finished in it']);
  else if (!BUILTIN_DB[dbId] && calRels(dbId).length) w.push(['$rel', 'A linked task or activity was tracked or finished']);
  return [...w, ...cpDateProps(dbId).filter(p => !(dbId === 'db-task' && p.id === '$doneat')).map(p => [p.id, p.name])];
}
function calOn(dbId, on) {
  const ways = calWays(dbId).map(w => w[0]), l = (on || []).filter(id => ways.includes(id)); if (l.length) return l;
  if (BUILTIN_DB[dbId]) return dbId === 'db-note' ? ['$created', '$updated'] : ['$trk', '$fin'];
  const d = [...ways.filter(id => id === '$rel'), ...customProps(dbId).filter(p => p.type === 'date').map(p => p.id)];
  return d.length ? d : ['$created'];
}
// the links between a database of yours and your tasks, activities and groups, whichever side keeps them
function calRels(dbId) {
  const out = [];
  for (const b of ['db-task', 'db-activity', 'db-project', 'db-category']) {
    for (const p of customProps(dbId)) if (p.type === 'relation' && p.target === b) out.push([b, p, true]);
    for (const p of customProps(b)) if (p.type === 'relation' && p.target === dbId && !p.pair) out.push([b, p, false]);
  }
  return out;
}
let calMemo = null;
function calIndex(dbId, on) { // day → the ids on it
  on = calOn(dbId, on);
  if (!calMemo || calMemo.gen !== dbGen || now() - calMemo.at > 30000) calMemo = { gen: dbGen, at: now(), m: new Map() };
  const mk = dbId + '|' + on.join(), hit = calMemo.m.get(mk); if (hit) return hit;
  const ix = new Map(), put = (k, id) => { let s = ix.get(k); if (!s) ix.set(k, s = new Set()); s.add(id); };
  const span = (a, b, ids) => { let d = T.dayStart(a), n = 0; do { const k = T.dayKey(d); for (const id of ids) put(k, id); d = T.addDays(d, 1); } while (d < b && ++n < 4000); };
  if (on.includes('$trk')) {
    const up = new Map(), lift = id => { let s = up.get(id); if (!s) { s = T.ancestors(id, S.nodes); s.add(id); up.set(id, s); } return s; };
    for (const r of [...S.sessions.values(), ...runList().map(x => ({ ...x, e: Math.max(now(), x.s) }))]) {
      if (dbId === 'db-task') { if (r.k) span(r.s, r.e, [r.k]); } else { const ids = new Set(); for (const a of sesActs(r)) if (S.nodes.has(a)) for (const y of lift(a)) ids.add(y); if (ids.size) span(r.s, r.e, ids); }
    }
  }
  if (on.includes('$fin')) {
    for (const t of S.done.values()) if (t.done) { const k = T.dayKey(t.done); if (dbId === 'db-task') put(k, t.id); else for (const a of nodesAbove(t)) put(k, a); }
    if (dbId === 'db-project') for (const x of dbItems(dbId)) if (x.finished) span(T.dateMs(T.isDate(x.finished) ? x.finished : T.dayKey(x.finished)), 0, [x.id]);
  }
  if (on.includes('$rel')) for (const [b, p, mine] of calRels(dbId)) {
    const to = new Map(), link = (y, x) => { if (!to.has(y)) to.set(y, []); to.get(y).push(x); };
    if (mine) for (const x of dbItems(dbId)) for (const y of relIds(x, p)) link(y, x.id); else for (const y of dbItems(b)) for (const x of relIds(y, p)) link(y.id, x);
    if (to.size) for (const [k, s] of calIndex(b, ['$trk', '$fin'])) for (const y of s) for (const x of to.get(y) || []) put(k, x);
  }
  for (const p of cpDateProps(dbId)) if (on.includes(p.id)) for (const x of dbItems(dbId)) { const d = cpDate(pval(x, p, dbId)); if (d) span(d[0], d[1], [x.id]); }
  calMemo.m.set(mk, ix); return ix;
}
function calIds(ix, per) { const out = new Set(); for (const [k, s] of ix) { const ms = T.dateMs(k); if (ms >= per.f && ms < per.t) for (const id of s) out.add(id); } return out; }
// a date value as [start, just after its start or end]
function cpDate(v) {
  if (isTyped(v)) { if (v.rt === 'err') return null; v = v.v; if (v instanceof T.FRange) return [v.s.getTime(), v.e.getTime() + 1]; if (Array.isArray(v)) return null; }
  if (v instanceof Date) v = v.getTime();
  const d = dParts(v); return d ? [d.s, (d.e != null ? d.e : d.s) + 1] : null;
}
/* the values of a property, as keys */
function cpKind(p, rows, dbId) {
  if (p.cal || chDateProp(p, rows, dbId)) return 'date';
  if (['number', 'dur', 'uid'].includes(p.type)) return 'num';
  if (p.type === 'rollup' || p.type === 'formula') { for (const x of rows.slice(0, 40)) { const v = pval(x, p, dbId); if (!isTyped(v) || v.v == null || v.rt === 'err') continue; return typeof v.v === 'number' ? 'num' : 'vals'; } }
  return 'vals';
}
const cpNum = v => { if (isTyped(v)) v = v.rt === 'err' ? null : v.v; const n = typeof v === 'number' ? v : v == null || v === '' ? NaN : parseFloat(v); return Number.isFinite(n) ? n : null; };
const cpIsDur = (p, rows, dbId) => p.type === 'dur' || rows.slice(0, 40).some(x => { const v = pval(x, p, dbId); return isTyped(v) && v.rt === 'dur'; });
function cpKeys(x, p, dbId, kind) {
  if (p.id === '$title') return [x.id];
  if (p.type === 'files') { const v = pval(x, p, dbId); return [Array.isArray(v) && v.length ? '1' : '']; }
  if (kind === 'num') { const n = cpNum(pval(x, p, dbId)); return [n == null ? '' : '=' + n]; }
  if (p.builtin && TV_PAR[p.id]) { const l = upAll(pval(x, p, dbId) || [], p); return l.length ? l : ['']; } // a parent stands for everything inside it
  return dbGroupKeys(x, p, dbId, { by: 'day', size: 10 });
}
function cpLabel(k, p, x, dbId) {
  if (p.type === 'files') return k ? 'With pictures' : 'Without pictures';
  if (p.id === '$title' || CH_REL.includes(p.type)) return k === '' ? 'No ' + p.name : itemName(anyItem(k)) || 'Deleted';
  if (k === '') return 'No ' + p.name;
  if (OPT_TYPES.includes(p.type)) return (optOf(p, k) || {}).name || 'Deleted option';
  if (p.type === 'check' || (!x && (k === '1' || k === '0'))) return k === '1' ? 'Checked' : 'Unchecked';
  if (x) { const v = pval(x, p, dbId); if (isTyped(v) && typeof v.v === 'boolean') return k === '1' ? 'Checked' : 'Unchecked'; return valText(x, p, dbId, v) || k; }
  return k[0] === '=' ? fmtNum(+k.slice(1), p.fmt, p.cur) : k;
}
function cpValues(dbId, p, rows) { // every value there is, also those no entry has now
  const kind = cpKind(p, rows, dbId), m = new Map();
  const add = (k, x) => { let e = m.get(k); if (!e) m.set(k, e = { k, n: 0, x: null }); if (x) { e.n++; e.x = e.x || x; } };
  if (OPT_TYPES.includes(p.type)) for (const o of sortedOpts(p)) add(o.id);
  if (p.type === 'check') { add('1'); add('0'); }
  if (p.type === 'files') { add('1'); add(''); }
  if (p.type === 'relation') for (const y of dbItems(p.target)) add(y.id);
  for (const x of rows) for (const k of new Set(cpKeys(x, p, dbId, kind))) add(k, x);
  const l = [...m.values()].map(e => ({ ...e, name: cpLabel(e.k, p, e.x, dbId) }));
  if (OPT_TYPES.includes(p.type) || p.type === 'check' || p.type === 'files') return [...l.filter(e => e.k !== '' || p.type === 'files'), ...l.filter(e => e.k === '' && p.type !== 'files')];
  const nm = kind === 'num' ? (a, b) => +a.k.slice(1) - +b.k.slice(1) : (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  return [...l.filter(e => e.k !== '').sort(nm), ...l.filter(e => e.k === '')];
}
function cpText(dbId, p, val, rows) {
  if (!val) return p.cal || val === undefined && ['date', 'created', 'edited', 'completed'].includes(p.type) ? 'All dates' : 'All';
  if (val.m) return cpDateText(val, p);
  if (!val.k) { const u = cpIsDur(p, rows, dbId) ? ' h' : ''; return val.min != null && val.max != null ? val.min + ' – ' + val.max + u : val.min != null ? '≥ ' + val.min + u : '≤ ' + val.max + u; }
  const kind = cpKind(p, rows, dbId), nm = val.k.map(k => cpLabel(k, p, CH_REL.includes(p.type) || OPT_TYPES.includes(p.type) || p.id === '$title' ? null : rows.find(x => cpKeys(x, p, dbId, kind).includes(k)), dbId));
  return nm.slice(0, 2).join(', ') + (nm.length > 2 ? ' +' + (nm.length - 2) : '');
}
// does an entry have the chosen value?
function cpTest(dbId, q, val, rows) {
  const p = chProp(dbId, q.p);
  if (p.cal) { const ids = calIds(calIndex(dbId, q.on), chPeriod(val)); return x => ids.has(x.id); }
  if (val.m === 'none') return x => !cpDate(pval(x, p, dbId));
  if (val.m) { const per = chPeriod(val); return x => { const d = cpDate(pval(x, p, dbId)); return !!d && d[0] < per.t && d[1] > per.f; }; }
  if (!val.k) { const u = cpIsDur(p, rows, dbId) ? 3600000 : 1; return x => { const n = cpNum(pval(x, p, dbId)); return n != null && (val.min == null || n >= val.min * u) && (val.max == null || n <= val.max * u); }; }
  const kind = cpKind(p, rows, dbId), ks = new Set(val.k); return x => cpKeys(x, p, dbId, kind).some(k => ks.has(k));
}
// every day, week, month or year of a period
function chPeriodKeys(per, by) {
  const out = []; let d = by === 'week' ? T.weekStart(per.f) : per.f;
  while (d < per.t && out.length < 1500) { out.push(bucket(d, by)); const x = new Date(d); d = by === 'year' ? new Date(x.getFullYear() + 1, 0, 1).getTime() : by === 'month' ? new Date(x.getFullYear(), x.getMonth() + 1, 1).getTime() : T.addDays(d, by === 'week' ? 7 : 1); }
  return out;
}
const chKeyPeriod = (k, by) => chPeriod({ m: by, d: k.length === 4 ? k + '-01-01' : k.length === 7 ? k + '-01' : k });
// the calendar along X: each day with what was on it, and the empty days too
function chCalCats(dbId, c, rows, on, per) {
  const by = c.xBy === 'rel' ? 'day' : c.xBy, ix = calIndex(dbId, on), byId = new Map(rows.map(x => [x.id, x])), m = new Map(); let a = '', b = '';
  for (const [k, s] of ix) {
    if (per && (T.dateMs(k) < per.f || T.dateMs(k) >= per.t)) continue;
    const g = bucket(T.dateMs(k), by); let set = m.get(g);
    for (const id of s) if (byId.has(id)) { if (!set) m.set(g, set = new Set()); set.add(id); if (!a || k < a) a = k; if (k > b) b = k; }
  }
  if (!per) { const td = todayStr(); per = a ? { f: T.dateMs(a), t: T.addDays(T.dateMs(b > td ? b : td), 1) } : chPeriod({ m: 'month', d: 'today' }); }
  return chPeriodKeys(per, by).map(k => { const q = chKeyPeriod(k, by); return { key: k, rows: [...(m.get(k) || [])].map(id => byId.get(id)), sc: { f: Math.max(q.f, per.f), t: Math.min(q.t, per.t) } }; });
}
const cpNothing = (dbId, on, vals, rows) => 'Nothing ' + on.map(q => { const p = chProp(dbId, q.p), t = cpText(dbId, p, vals[q.p], rows); return p.cal ? 'on this date (' + t + ')' : 'for ' + p.name + ': ' + t; }).join(', ') + '.';
/* the row of parameters above the chart */
function chParBar(dbId, v) {
  const ps = chParams(dbId, v), vals = cpVals(dbId, v), rows = ps.length ? cpRows(dbId, v) : [];
  return '<div class="chps" role="group" aria-label="Parameters">' + ps.map(q => {
    const p = chProp(dbId, q.p), val = vals[q.p], id = esc(q.p), step = val && val.m !== 'none' && (val.m || (val.k && val.k.length === 1));
    return '<span class="chp' + (val ? ' on' : '') + '" data-cp="' + id + '">' + (step ? '<button type="button" data-cpb="-1" aria-label="' + esc(p.name) + ': the one before">‹</button>' : '') +
      '<button type="button" class="chpv" data-cpo aria-haspopup="dialog"><small>' + esc(p.name) + '</small><b>' + esc(cpText(dbId, p, val, rows)) + '</b></button>' +
      (step ? '<button type="button" data-cpb="1" aria-label="' + esc(p.name) + ': the next one">›</button>' : '') + (val ? '<button type="button" data-cpx aria-label="' + esc(p.name) + ': show all again">×</button>' : '') + '</span>';
  }).join('') + '<button type="button" class="chpadd" data-cpadd>' + plusSVG + ' Parameter</button></div>';
}
function cpAdd(dbId, vid, pid, val) {
  const w = cpView(dbId, vid); if (!w) return false;
  if (chPs(w).some(q => q.p === pid)) { if (val) setCp(dbId, vid, pid, val); return true; }
  if (chPs(w).length >= 12) { toast('Up to 12 parameters fit here.'); return false; }
  if (!cpSave(dbId, vid, x => ({ chart: { ...x.chart, ps: [...chPs(x), { p: pid, on: [] }] } }))) return false;
  if (val) setCp(dbId, vid, pid, val); return true;
}
function cpRemove(dbId, vid, pid) { if (!cpSave(dbId, vid, x => ({ chart: { ...x.chart, ps: chPs(x).filter(q => q.p !== pid) } }))) return false; setCp(dbId, vid, pid, null); return true; }
const cpBack = back => ({ noFocus: COARSE.matches, onClose: back ? replaced => { if (!replaced) back(); } : null });
// choosing a new parameter: the calendar date, or any property
function cpAddSheet(dbId, vid, back) {
  const v = cpView(dbId, vid); if (!v || (vid !== '@notes' && !unlocked(dbId)) || !guard()) return;
  const has = new Set(chPs(v).map(q => q.p)), l = [CAL_PROP, ...allProps(dbId).filter(p => p.type !== 'button')].filter(p => !has.has(p.id));
  cpList('Add a parameter', l.map(p => ({ k: p.id, name: p.name, ico: PT_ICON[p.type] || '', sub: p.cal ? 'Any day, week, month or year, even when nothing was done' : p.id === '$title' ? 'One entry at a time' : '' })), {
    hint: 'Then choose which value to show.', back, pick: k => { if (cpAdd(dbId, vid, k)) cpSheet(dbId, vid, k, back); } });
}
// a list to search and tap; several: with check marks
function cpList(title, items, o) {
  const sel = new Set(o.sel || []); let q = '', many = !!o.many && sel.size > 1;
  const row = it => '<button type="button" class="cprow" data-k="' + esc(it.k) + '" aria-pressed="' + sel.has(it.k) + '">' + (many ? '<span class="cpck">' + checkSVG + '</span>' : '') + (it.ico ? '<span class="cpi" aria-hidden="true">' + esc(it.ico) + '</span>' : '') + (it.html || '') +
    '<span class="cpn">' + esc(it.name) + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' + (it.n != null ? '<small class="cpc">' + it.n + '</small>' : '') + (!many && sel.has(it.k) ? '<span class="cpon">' + checkSVG + '</span>' : '') + '</button>';
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3>' + (o.hint ? '<p class="hint" style="margin-top:-6px">' + esc(o.hint) + '</p>' : '') + (o.top || '') +
    (items.length > 8 ? '<input type="search" id="cpQ" placeholder="Search" aria-label="Search">' : '') + '<div class="cplist"></div>' +
    (o.many ? '<label class="chk"><input type="checkbox" id="cpMany"' + (many ? ' checked' : '') + '> Choose several</label>' : '') +
    '<div class="btns">' + (o.remove ? '<button type="button" class="btn left" id="cpRm">Remove this parameter</button>' : '') + (o.all ? '<button type="button" class="btn" id="cpAll">' + esc(o.all) + '</button>' : '') + '<button type="button" class="btn pri" id="cpOk">Close</button></div>', sh => {
    const draw = () => {
      const nq = pkNorm(q), l = items.filter(it => !nq || pkNorm(it.name).includes(nq));
      sh.querySelector('.cplist').innerHTML = l.slice(0, 300).map(row).join('') + (l.length > 300 ? '<p class="hint">And ' + (l.length - 300) + ' more: search to find them.</p>' : !l.length ? '<p class="hint">Nothing with that name.</p>' : '');
      sh.querySelector('#cpOk').textContent = many ? 'Done' : 'Close';
    };
    if (o.mount) o.mount(sh);
    sh.addEventListener('input', e => { if (e.target.id === 'cpQ') { q = e.target.value; draw(); } });
    sh.addEventListener('change', e => { if (e.target.id === 'cpMany') { many = e.target.checked; draw(); } });
    sh.addEventListener('click', e => {
      const b = e.target.closest('.cprow,#cpRm,#cpAll,#cpOk'); if (!b) return;
      if (b.id === 'cpOk') { closeSheet(); return; }
      if (b.id === 'cpRm') { onCloseFn = null; closeSheet(); o.remove(); return; }
      if (b.id === 'cpAll') { onCloseFn = null; closeSheet(); o.onAll(); return; }
      const k = b.dataset.k;
      if (many) { if (sel.has(k)) sel.delete(k); else sel.add(k); const st = sh.querySelector('.cplist').scrollTop; draw(); sh.querySelector('.cplist').scrollTop = st; const n = sh.querySelector('.cprow[data-k="' + CSS.escape(k) + '"]'); if (n) n.focus({ preventScroll: true }); o.set([...sel]); return; }
      onCloseFn = null; closeSheet(); if (o.pick) o.pick(k);
    });
    draw(); const on = sh.querySelector('.cprow[aria-pressed=true]'); if (on) on.scrollIntoView({ block: 'nearest' });
  }, cpBack(o.back));
}
// choosing the value of a parameter
function cpSheet(dbId, vid, pid, back) {
  const v = cpView(dbId, vid), p = chProp(dbId, pid); if (!v || !p) return;
  const rows = cpRows(dbId, v), val = cpVals(dbId, v)[pid], kind = cpKind(p, rows, dbId);
  const go = x => { setCp(dbId, vid, pid, x); if (back) back(); }, rm = () => { cpRemove(dbId, vid, pid); if (back) back(); };
  if (kind === 'date') { cpDateSheet(dbId, vid, pid, back, go, rm); return; }
  const items = cpValues(dbId, p, rows).map(e => { const y = CH_REL.includes(p.type) || p.id === '$title' ? anyItem(e.k) : null, o = OPT_TYPES.includes(p.type) ? optOf(p, e.k) : null; return { ...e, n: p.id === '$title' ? null : e.n, html: y ? itemIco(y, true) : o ? '<i class="cpdot o-' + o.color + '"></i>' : '' }; });
  const dur = kind === 'num' && cpIsDur(p, rows, dbId), num = s => { const n = parseFloat(String(s).replace(',', '.')); return Number.isFinite(n) ? n : null; };
  cpList(p.name, dur ? [] : items, { sel: val && val.k, many: !dur, back, remove: rm, all: 'Show all', onAll: () => go(null), pick: k => go({ k: [k] }), set: l => setCp(dbId, vid, pid, l.length ? { k: l } : null),
    top: kind === 'num' ? '<form class="cprange" id="cpRange"><label>From<input type="text" inputmode="decimal" id="cpMin" value="' + (val && val.min != null ? val.min : '') + '"></label><label>to<input type="text" inputmode="decimal" id="cpMax" value="' + (val && val.max != null ? val.max : '') + '"></label>' + (dur ? '<span>hours</span>' : '') + '<button class="btn pri">Show</button></form>' + (dur ? '' : '<p class="hint" style="margin:10px 0 0">Or one value:</p>') : '',
    mount: sh => { if (dur) sh.querySelector('.cplist').hidden = true; const f = sh.querySelector('#cpRange'); if (f) f.addEventListener('submit', e => { e.preventDefault(); const a = num(sh.querySelector('#cpMin').value), b = num(sh.querySelector('#cpMax').value); onCloseFn = null; closeSheet(); go(a == null && b == null ? null : { min: a, max: b }); }); } });
}
const CP_MODES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['range', 'Period']];
function cpDateSheet(dbId, vid, pid, back, go, rm) {
  const V = () => cpView(dbId, vid), p = chProp(dbId, pid), cur = cpVals(dbId, V())[pid], rows = cpRows(dbId, V()), mine = new Set(rows.map(x => x.id));
  let mode = cur && cur.m !== 'none' ? (cur.m === 'last' ? 'range' : cur.m) : 'day', a = '', per = cur ? chPeriod(cur) : null;
  const d0 = new Date(per ? per.t - 1 : now()); let vy = d0.getFullYear(), vm = d0.getMonth(), days = null;
  const count = () => { // how many entries each day has
    days = new Map();
    if (p.cal) { const q = chPs(V()).find(y => y.p === pid); for (const [k, s] of calIndex(dbId, q && q.on)) { let n = 0; for (const id of s) if (mine.has(id)) n++; if (n) days.set(k, n); } }
    else for (const x of rows) { const d = cpDate(pval(x, p, dbId)); if (!d) continue; let ms = T.dayStart(d[0]), n = 0; do { const k = T.dayKey(ms); days.set(k, (days.get(k) || 0) + 1); ms = T.addDays(ms, 1); } while (ms < d[1] && ++n < 4000); }
  };
  const inn = k => per && T.dateMs(k) >= per.f && T.dateMs(k) < per.t;
  const nav = (l, w) => '<div class="calnav"><button type="button" data-mon="-1" aria-label="Previous ' + w + '">‹</button><b aria-live="polite">' + esc(l) + '</b><button type="button" data-mon="1" aria-label="Next ' + w + '">›</button></div>';
  const cell = (k, l, on, n, x) => '<button type="button" data-d="' + k + '" aria-pressed="' + !!on + '" class="' + (n ? 'has' : '') + (x || '') + '" aria-label="' + esc(cpFmt(T.dateMs(k), mode === 'year' ? { year: 'numeric' } : mode === 'month' ? { month: 'long', year: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (n ? ', ' + plural(n, 'entry', 'entries') : ', nothing')) + '">' + l + '</button>';
  const body = () => {
    if (mode === 'year') { const ys = [...days.keys()].map(k => +k.slice(0, 4)), y0 = vy - 7; let g = ''; for (let y = y0; y < y0 + 12; y++) g += cell(y + '-01-01', y, per && new Date(per.f).getFullYear() === y && cur && cur.m === 'year', ys.includes(y)); return nav(y0 + ' – ' + (y0 + 11), 'years') + '<div class="calmon">' + g + '</div>'; }
    if (mode === 'month') { let g = ''; for (let m = 0; m < 12; m++) { const k = vy + '-' + z2(m + 1); g += cell(k + '-01', esc(cpFmt(new Date(vy, m, 1).getTime(), { month: 'short' })), cur && cur.m === 'month' && inn(k + '-01'), [...days.keys()].some(d => d.startsWith(k))); } return nav(String(vy), 'year') + '<div class="calmon">' + g + '</div>'; }
    const lead = (new Date(vy, vm, 1).getDay() + 6) % 7, n = new Date(vy, vm + 1, 0).getDate(), td = todayStr(); let g = '';
    for (let i = 0; i < 7; i++) g += '<span class="wk">' + esc(cpFmt(new Date(2024, 0, 1 + i).getTime(), { weekday: 'narrow' })) + '</span>';
    for (let i = 0; i < lead; i++) g += '<span></span>';
    for (let d = 1; d <= n; d++) { const k = vy + '-' + z2(vm + 1) + '-' + z2(d); g += cell(k, d, a ? k === a : inn(k), days.get(k), k === td ? ' today' : ''); }
    return nav(cpFmt(new Date(vy, vm, 1).getTime(), { month: 'long', year: 'numeric' }), 'month') + '<div class="calgrid">' + g + '</div>';
  };
  const quick = () => ({ day: [['Today', { m: 'day', d: 'today' }], ['Yesterday', { m: 'day', d: T.dayKey(T.addDays(T.dateMs(todayStr()), -1)) }]], week: [['This week', { m: 'week', d: 'today' }], ['Last week', cpStepDate({ m: 'week', d: 'today' }, -1)]],
    month: [['This month', { m: 'month', d: 'today' }], ['Last month', cpStepDate({ m: 'month', d: 'today' }, -1)]], year: [['This year', { m: 'year', d: 'today' }], ['Last year', cpStepDate({ m: 'year', d: 'today' }, -1)]],
    range: [['Last 7 days', { m: 'last', n: 7 }], ['Last 30 days', { m: 'last', n: 30 }], ['Last 90 days', { m: 'last', n: 90 }]] })[mode];
  const ways = p.cal ? calWays(dbId) : [];
  openSheet('<h3 id="sheetTitle">' + esc(p.name) + '</h3><div class="lseg cpmode" role="group" aria-label="How long">' + CP_MODES.map(([k, l]) => '<button type="button" data-cpm="' + k + '">' + l + '</button>').join('') + '</div><p class="hint cph"></p><div class="cpcal"></div><div class="calq cpq"></div>' +
    (ways.length ? '<details class="cpways"><summary>What counts on a date</summary>' + ways.map(([id, l]) => '<label class="chk"><input type="checkbox" data-way="' + esc(id) + '"> ' + esc(l) + '</label>').join('') + '</details>' : '') +
    '<div class="btns"><button type="button" class="btn left" id="cpRm">Remove this parameter</button>' + (p.cal ? '' : '<button type="button" class="btn" id="cpNone">No date</button>') + '<button type="button" class="btn" id="cpAll">All dates</button><button type="button" class="btn pri" data-x>Close</button></div>', sh => {
    const q = s => sh.querySelector(s);
    const draw = () => {
      for (const b of sh.querySelectorAll('[data-cpm]')) b.setAttribute('aria-pressed', b.dataset.cpm === mode);
      q('.cph').textContent = mode === 'range' ? (a ? 'Now tap the last day.' : 'Tap the first day, then the last.') : 'Any ' + mode + ' can be chosen. A dot marks those with something.';
      q('.cpcal').innerHTML = body(); q('.cpq').innerHTML = quick().map((x, i) => '<button type="button" class="btn sm" data-qk="' + i + '">' + x[0] + '</button>').join('');
      if (ways.length) { const y = chPs(V()).find(z => z.p === pid), on = calOn(dbId, y && y.on); for (const c of sh.querySelectorAll('[data-way]')) c.checked = on.includes(c.dataset.way); }
    };
    const done = x => { onCloseFn = null; closeSheet(); go(x); };
    sh.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cpm) { mode = b.dataset.cpm; a = ''; draw(); return; }
      if (b.dataset.mon) { const s = +b.dataset.mon; if (mode === 'year') vy += 12 * s; else if (mode === 'month') vy += s; else { const d = new Date(vy, vm + s, 1); vy = d.getFullYear(); vm = d.getMonth(); } draw(); q('[data-mon="' + b.dataset.mon + '"]').focus(); return; }
      if (b.dataset.qk != null) { done(quick()[+b.dataset.qk][1]); return; }
      if (b.id === 'cpAll') { done(null); return; } if (b.id === 'cpNone') { done({ m: 'none' }); return; } if (b.id === 'cpRm') { onCloseFn = null; closeSheet(); rm(); return; }
      if (b.dataset.d) { const k = b.dataset.d; if (mode !== 'range') done({ m: mode, d: k }); else if (!a) { a = k; draw(); q('[data-d="' + k + '"]').focus(); } else done(a <= k ? { m: 'range', d: a, e: k } : { m: 'range', d: k, e: a }); }
    });
    sh.addEventListener('change', e => { // what puts an entry on a date
      if (!e.target.dataset.way) return; const l = [...sh.querySelectorAll('[data-way]')].filter(c => c.checked).map(c => c.dataset.way);
      if (!l.length) { e.target.checked = true; toast('At least one of these has to count.'); return; }
      if (cpSave(dbId, vid, x => ({ chart: { ...x.chart, ps: chPs(x).map(y => y.p === pid ? { ...y, on: l } : y) } }))) count(); draw();
    });
    count(); draw();
  }, cpBack(back));
}
$('dbv').addEventListener('click', e => { const b = e.target.closest('#dbWrap .chps button'); if (!b) return; $('dbTip').hidden = true; cpClick(b, dbState.id, curView(dbState.id)); });
$('nPars').addEventListener('click', e => { const b = e.target.closest('.chps button'); if (b) cpClick(b, 'db-note', NOTES_VIEW()); });
function cpClick(b, dbId, v) {
  if (b.hasAttribute('data-cpadd')) { cpAddSheet(dbId, v.id); return; }
  const pid = b.closest('[data-cp]').dataset.cp, p = chProp(dbId, pid), val = cpVals(dbId, v)[pid]; if (!p) return;
  if (b.hasAttribute('data-cpx')) setCp(dbId, v.id, pid, null);
  else if (b.dataset.cpb && val) {
    const dir = +b.dataset.cpb; if (val.m) { setCp(dbId, v.id, pid, cpStepDate(val, dir)); return; }
    const l = cpValues(dbId, p, cpRows(dbId, v)), i = l.findIndex(x => x.k === val.k[0]); if (l.length) setCp(dbId, v.id, pid, { k: [l[(i + dir + l.length) % l.length].k] });
  } else cpSheet(dbId, v.id, pid);
}

// works out what the chart shows: the buckets along X, the series, and a value for each
function chartData(dbId, v) {
  const all = dbRows(dbId, v), vals = cpVals(dbId, v), on = chParams(dbId, v).filter(q => vals[q.p]), per = on.some(q => q.p === '$cal') ? chPeriod(vals.$cal) : null;
  const sc = per ? { f: per.f, t: per.t } : null; // a calendar date: the times and the finished tasks are those of that date
  return withCal(sc, () => chartIn(dbId, v, all, on, vals, sc));
}
function chartIn(dbId, v, all, on, vals, sc) {
  const c = v.chart, par = on.length > 0; let rows = all;
  for (const q of on) rows = rows.filter(cpTest(dbId, q, vals[q.p], all));
  const has = par ? new Set(rows.map(x => x.id)) : null, xp = chProp(dbId, c.x);
  if (!xp) return { rows, all, err: 'Choose what goes along the X axis.' };
  const yp = c.y === 'count' ? null : findProp(dbId, c.y);
  const sp = c.kind !== 'donut' && c.s && c.s !== c.x ? findProp(dbId, c.s) : null;
  const value = list => { if (!yp) return { rt: 'number', v: list.length }; const r = aggregate(list.map(x => pval(x, yp, dbId)), yp, c.fn); return { ...r, v: Number.isFinite(r.v) ? r.v : 0 }; };
  // along X
  const xPar = on.find(q => q.p === xp.id), xVal = xPar && vals[xPar.p], isDate = xp.id !== '$title' && !xp.cal && chDateProp(xp, all, dbId) && c.xBy !== 'rel';
  let cats, bare = 0;
  if (xp.cal) { const q = chPs(v).find(y => y.p === '$cal'); cats = chCalCats(dbId, c, rows, q && q.on, sc); }
  else if (xp.id === '$title') cats = rows.map(x => ({ key: x.id, rows: [x] }));
  else {
    const g = groupRows(all, dbId, { group: { p: xp.id, by: c.xBy, size: c.xSize, hideEmpty: false, dir: '', closed: [] } });
    cats = g ? g.groups : [];
    if (par) { // the same bars whatever is chosen, at 0 when there is nothing, unless there are many
      cats = cats.map((g2, i) => ({ key: g2.key, rows: g2.rows.filter(x => has.has(x.id)), slot: i }));
      const live = cats.filter(g2 => g2.rows.length);
      if (isDate || (xVal && (TV_PAR[xp.id] || !xVal.k))) cats = live;
      else if (xVal) { cats = cats.filter(g2 => xVal.k.includes(g2.key) || (cpKind(xp, all, dbId) === 'num' && g2.rows.length)); if (CH_REL.includes(xp.type) || OPT_TYPES.includes(xp.type)) for (const k of xVal.k) if (!cats.some(g2 => g2.key === k)) cats.push({ key: k, rows: [], slot: cats.length }); }
      else if (cats.length > 15) { bare = live.length ? cats.length - live.length : 0; cats = live.length ? live : cats.slice(0, 15); }
    }
    if (isDate && !c.zero) {
      const m = new Map(cats.map(g2 => [g2.key, g2.rows])), per = xVal && xVal.m ? chPeriod(xVal) : par && !rows.length ? sc || on.map(q => vals[q.p].m ? chPeriod(vals[q.p]) : null).find(Boolean) : null;
      const ks = per ? [...new Set([...cats.map(g2 => g2.key), ...chPeriodKeys(per, c.xBy)])].sort() : chFillDates(cats.map(g2 => g2.key), c.xBy);
      cats = ks.map(k => ({ key: k, rows: m.get(k) || [] }));
    }
  }
  let undated = 0;
  cats = cats.filter(g => g.key !== '' || (g.rows.length && !c.noNone));
  if (isDate) {
    const none = cats.find(g => g.key === '');
    if (none) { cats = cats.filter(g => g !== none); if (c.kind === 'line') undated = none.rows.length; else cats.push(none); }
  }
  // the series (“Group by”), at most 8 and the rest together, so each keeps its own colour
  const single = [{ key: '*', name: yp ? (CH_FNS.find(f => f[0] === c.fn) || ['', ''])[1] + ' of ' + yp.name : 'Count', ids: null }];
  let series = single;
  if (sp) {
    const g = groupRows(all, dbId, { group: { p: sp.id, by: c.sBy, size: 10, hideEmpty: true, dir: '', closed: [] } });
    let ss = (g ? g.groups : []).filter(s => s.rows.length && !(c.noNone && s.key === ''));
    const other = ss.length > 8 ? ss.slice(7) : [];
    if (other.length) ss = ss.slice(0, 7);
    series = ss.map((s, i) => ({ key: s.key, name: chLabel(s.key, sp, c.sBy, s.rows, dbId), ids: new Set(s.rows.map(x => x.id)), hex: chOptHex(sp, s.key), slot: i }));
    if (other.length) series.push({ key: '\u0000other', name: 'Other (' + other.length + ')', ids: new Set(other.flatMap(s => s.rows.map(x => x.id))), other: true });
    if (par) { // the colours stay with their groups whatever is chosen
      const sq = on.find(q => q.p === sp.id), sk = sq && vals[sp.id].k, live = series.filter(s => (!sk || TV_PAR[sp.id] || s.other || sk.includes(s.key) || cpKind(sp, all, dbId) === 'num') && [...s.ids].some(id => has.has(id)));
      if (live.length) series = live;
    }
    if (!series.length) series = single;
  }
  let rt = 'number', fmt = '', cur = '';
  // a wide chart has room for more dates; a calendar keeps the latest ones
  const lim = (xp.cal || isDate) && c.kind !== 'hbar' && c.kind !== 'donut' ? Math.max(100, Math.min(400, Math.floor((($('dbWrap') || {}).clientWidth || 600) / 2.6))) : 100;
  let cutEnd = 0; if (xp.cal && c.kind !== 'donut' && cats.length > lim) { cutEnd = cats.length - lim; cats = cats.slice(-lim); }
  for (const cat of cats) {
    cat.name = chLabel(cat.key, xp, c.xBy, cat.rows, dbId);
    cat.hex = chOptHex(xp, cat.key);
    const work = () => { cat.vals = series.map(s => { const r = value(s.ids ? cat.rows.filter(x => s.ids.has(x.id)) : cat.rows); if (r.rt) rt = r.rt; if (r.fmt) fmt = r.fmt; if (r.cur) cur = r.cur; return r.v; }); };
    if (cat.sc) withCal(cat.sc, work); else work();
    cat.total = c.fn === 'avg' || c.fn === 'median' || c.fn === 'min' || c.fn === 'max' ? (sp ? cat.vals.reduce((a, b) => a + b, 0) : cat.vals[0]) : cat.vals.reduce((a, b) => a + b, 0);
  }
  if (c.zero) cats = cats.filter(g => g.rows.length && g.total !== 0);
  if (c.sort === 'x-desc') cats.reverse();
  else if (c.sort === 'y' || c.sort === 'y-desc') cats.sort((a, b) => (a.total - b.total) * (c.sort === 'y' ? 1 : -1));
  const all2 = cats.length;
  if (c.kind === 'donut') {
    cats = cats.filter(g => g.total > 0);
    if (cats.length > 8) {
      const keep = [...cats].sort((a, b) => b.total - a.total).slice(0, 7), set = new Set(keep), rest = cats.filter(g => !set.has(g));
      cats = cats.filter(g => set.has(g));
      cats.push({ key: '\u0000other', name: 'Other (' + rest.length + ')', other: true, rows: rest.flatMap(g => g.rows), vals: [rest.reduce((a, g) => a + g.total, 0)], total: rest.reduce((a, g) => a + g.total, 0) });
    }
  } else if (cats.length > lim) cats = cats.slice(0, lim);
  if (c.kind === 'line' && c.cum) { const run = series.map(() => 0); for (const cat of cats) { cat.vals = cat.vals.map((x, i) => (run[i] += x)); cat.total = cat.vals.reduce((a, b) => a + b, 0); } }
  return { rows, all, xp, yp, sp, cats, series, rt, fmt, cur, sc, par, bare, cutEnd, cut: all2 - (c.kind === 'donut' ? all2 : cats.length), undated, whole: !yp || ['count'].includes(c.fn) || (rt === 'number' && fmt === 'int'),
    msg: par && !rows.length && all.length ? withCal(null, () => cpNothing(dbId, on, vals, all)) : '' };
}
const chFmt = (D, v) => D.rt === 'dur' ? (!v ? '0' : v >= 3600000 ? T.fmtDur(v) : v >= 60000 ? Math.round(v / 60000) + 'm' : Math.round(v / 1000) + 's') : D.rt === 'pct' ? fmtNum(v, '1') + '%' : fmtNum(Math.round(v * 100) / 100, D.fmt, D.cur);
function chTicks(max, dur, whole) {
  if (dur) return repTicks(max, true);
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  if (whole) step = Math.max(1, Math.round(step)); // counts go 0, 1, 2…, never 0.5
  const top = Math.ceil(max / step - 1e-9) * step, ticks = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { top, ticks };
}
const chTick = (D, v) => D.rt === 'dur' ? repTick(v, true) : Math.abs(v) >= 1e6 ? fmtNum(Math.round(v / 1e5) / 10) + 'M' : Math.abs(v) >= 1e4 ? fmtNum(Math.round(v / 100) / 10) + 'k' : fmtNum(v);
const chEsc = s => esc(String(s));
const chCut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
// a bar with its far end rounded (4px), anchored square on the axis
function chBarPath(x, y, w, h, r, horiz) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z';
  return horiz ? 'M' + x + ' ' + y + 'h' + (w - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r + 'h' + -(w - r) + 'Z'
    : 'M' + x + ' ' + (y + h) + 'v' + -(h - r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - r) + 'Z';
}
let chLast = null; // what the chart on screen shows, for tooltips and clicks
const W0 = el => Math.max(260, (el.clientWidth || 600) - 4);
function drawChart(dbId, v) {
  const c = v.chart, D = chartData(dbId, v), wrap = $('dbWrap');
  dbCount(dbId, D.rows);
  const set = '<button type="button" class="btn sm" data-db="chart">' + chartSVG + ' Chart settings</button>', nil = D.msg ? '<p class="chnil" role="status">' + esc(D.msg) + '</p>' : '';
  // redrawing keeps your place in the row of parameters (the arrows, one after the other)
  const fe = document.activeElement, fc = fe && fe.closest && fe.closest('#dbWrap .chp'), fk = fc ? '#dbWrap .chp[data-cp="' + CSS.escape(fc.dataset.cp) + '"] ' + (fe.dataset.cpb ? '[data-cpb="' + fe.dataset.cpb + '"]' : '[data-cpo]') : fe && fe.matches && fe.matches('#dbWrap [data-cpadd]') ? '#dbWrap [data-cpadd]' : '';
  if (fk) setTimeout(() => { const el = document.querySelector(fk) || document.querySelector('#dbWrap [data-cpo]'); if (el && (!document.activeElement || document.activeElement === document.body)) el.focus({ preventScroll: true }); }, 0);
  const bar = chParBar(dbId, v);
  if (!D.err && D.msg && c.kind === 'donut' && !D.cats.length) { // an empty ring
    const z = Math.min(CH_H[c.height], W0(wrap)), R = z / 2 - 6; chLast = null;
    wrap.innerHTML = '<div class="dbchart">' + bar + nil + '<div class="chdonut"><svg class="chsvg" width="' + z + '" height="' + z + '" viewBox="0 0 ' + z + ' ' + z + '" role="img" aria-label="' + esc(D.msg) + '"><circle cx="' + z / 2 + '" cy="' + z / 2 + '" r="' + (R * 0.81).toFixed(1) + '" fill="none" stroke="var(--line)" stroke-width="' + (R * 0.38).toFixed(1) + '"/><text x="' + z / 2 + '" y="' + (z / 2 + 8) + '" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor">0</text></svg></div></div>';
    return;
  }
  if (D.err || !D.all.length || !D.cats.length) {
    chLast = null;
    wrap.innerHTML = '<div class="dbchart">' + bar + '<p class="empty">' + (D.err ? esc(D.err) : D.msg ? esc(D.msg) : !D.all.length ? 'Nothing to chart: no entries are in this view.' : 'Nothing to chart with these settings.') + '</p><p style="text-align:center">' + set + '</p></div>';
    return;
  }
  const th = repTheme(), W = W0(wrap), multi = D.series.length > 1;
  const colorOf = (cat, si) => {
    const s = D.series[si];
    if (multi) return s.other ? th.other : c.color === 'auto' && s.hex ? s.hex : th.pal[s.slot % th.pal.length];
    if (c.kind === 'donut') return cat.other ? th.other : c.color === 'auto' && cat.hex ? cat.hex : th.pal[(cat.slot != null ? cat.slot : D.cats.indexOf(cat)) % th.pal.length];
    return c.color === 'auto' && cat.hex ? cat.hex : 'var(--accent)';
  };
  D.colorOf = colorOf;
  const font = 'font-size="11.5" fill="currentColor"';
  let svg = '', H, legend = multi || c.kind === 'donut';
  const yName = D.series.length === 1 ? D.series[0].name : (D.yp ? (CH_FNS.find(f => f[0] === c.fn) || ['', ''])[1] + ' of ' + D.yp.name : 'Count');
  if (c.kind === 'donut') {
    H = CH_H[c.height];
    const wide = W >= 560, size = Math.min(H, wide ? W * 0.5 : W), R = size / 2 - 6, r0 = R * 0.62, cx = wide ? size / 2 : W / 2, cy = size / 2;
    const tot = D.cats.reduce((a, g) => a + g.total, 0);
    let a = -Math.PI / 2, paths = '';
    D.cats.forEach((g, i) => {
      const da = tot ? g.total / tot * Math.PI * 2 : 0, col = colorOf(g, 0);
      paths += '<path class="chm" data-ci="' + i + '" d="' + arcPath(cx, cy, r0, R, a, a + da) + '" style="fill:' + col + ';stroke:var(--bg)" stroke-width="2" tabindex="0" role="button" aria-label="' + chEsc(g.name + ': ' + chFmt(D, g.total) + ', ' + Math.round(g.total / tot * 100) + '%') + '"/>';
      if (c.labels && da > 0.35) { const m = a + da / 2, lr = (R + r0) / 2, col2 = col.startsWith('var') ? '#ffffff' : inkOn(col); paths += '<text x="' + (cx + lr * Math.cos(m)).toFixed(1) + '" y="' + (cy + lr * Math.sin(m) + 4).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="' + col2 + '" pointer-events="none">' + Math.round(g.total / tot * 100) + '%</text>'; }
      a += da;
    });
    svg = '<svg class="chsvg" width="' + (wide ? size : W) + '" height="' + size + '" viewBox="0 0 ' + (wide ? size : W) + ' ' + size + '" role="group" aria-label="' + chEsc(yName + ' by ' + D.xp.name) + '">' + paths +
      '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor">' + chEsc(chFmt(D, tot)) + '</text><text x="' + cx + '" y="' + (cy + 18) + '" text-anchor="middle" ' + font + ' opacity=".7">' + chEsc(chCut(yName, 22)) + '</text></svg>';
    const leg = '<ul class="chleg chlegd">' + D.cats.map((g, i) => '<li><button type="button" data-ci="' + i + '"><i style="background:' + colorOf(g, 0) + '"></i><span>' + chEsc(g.name) + '</span><b>' + chEsc(chFmt(D, g.total)) + '</b><small>' + (tot ? Math.round(g.total / tot * 100) : 0) + '%</small></button></li>').join('') + '</ul>';
    wrap.innerHTML = '<div class="dbchart">' + bar + '<div class="chdonut' + (wide ? ' wide' : '') + '">' + svg + (c.legend ? leg : '') + '</div>' + chTable(D) + chNote(D) + '</div>';
    chLast = { dbId, vid: v.id, D };
    return;
  }
  const stacked = multi && (c.kind !== 'line') && c.stack;
  const max = Math.max(0, ...D.cats.map(g => stacked ? g.vals.reduce((a, b) => a + Math.max(0, b), 0) : Math.max(...g.vals)));
  const tk = chTicks(max, D.rt === 'dur', D.whole), tickW = Math.max(...tk.ticks.map(t => chTick(D, t).length)) * 6.6 + 10;
  if (c.kind === 'hbar') {
    const n = D.cats.length, row = multi && !stacked ? Math.max(26, 10 + D.series.length * 10) : 28;
    const lw = Math.min(Math.round(W * 0.36), Math.max(60, Math.max(...D.cats.map(g => Math.min(g.name.length, 28))) * 6.6 + 12));
    const top = 6 + (c.axes ? 18 : 0), padR = c.labels ? 56 : 16, pw = W - lw - padR;
    H = top + n * row + 26;
    const X = val => lw + (tk.top ? val / tk.top * pw : 0);
    let g = '';
    if (c.grid) g += tk.ticks.map(t => '<line x1="' + X(t).toFixed(1) + '" x2="' + X(t).toFixed(1) + '" y1="' + top + '" y2="' + (top + n * row) + '" class="chgrid"/>').join('');
    g += tk.ticks.map(t => '<text x="' + X(t).toFixed(1) + '" y="' + (top + n * row + 16) + '" text-anchor="middle" ' + font + ' opacity=".7">' + chEsc(chTick(D, t)) + '</text>').join('');
    D.cats.forEach((cat, i) => {
      const y0 = top + i * row;
      g += '<rect class="chhit" data-ci="' + i + '" x="0" y="' + y0 + '" width="' + W + '" height="' + row + '"/>';
      g += '<text x="' + (lw - 8) + '" y="' + (y0 + row / 2 + 4) + '" text-anchor="end" ' + font + '>' + chEsc(chCut(cat.name, 28)) + '</text>';
      if (stacked) {
        let acc = 0; const bh = 18, by = y0 + (row - bh) / 2, last = cat.vals.reduce((l, x, k) => x > 0 ? k : l, -1);
        cat.vals.forEach((val, si) => { if (val <= 0) return; const x0 = X(acc), w = X(acc + val) - x0 - (si === last ? 0 : 2); acc += val; if (w > 0.5) g += '<path class="chm" data-ci="' + i + '" data-si="' + si + '" d="' + chBarPath(x0, by, w, bh, si === last ? 4 : 0, true) + '" style="fill:' + colorOf(cat, si) + '"/>'; });
      } else {
        const k = cat.vals.length, bh = k > 1 ? Math.max(6, (row - 8) / k - 2) : 18;
        cat.vals.forEach((val, si) => { const w = X(Math.max(0, val)) - lw, by = y0 + (row - (bh + 2) * k + 2) / 2 + si * (bh + 2); if (w > 0.5) g += '<path class="chm" data-ci="' + i + '" data-si="' + si + '" d="' + chBarPath(lw, by, w, bh, 4, true) + '" style="fill:' + colorOf(cat, si) + '"/>'; });
      }
      if (c.labels) g += '<text x="' + (X(cat.total) + 6).toFixed(1) + '" y="' + (y0 + row / 2 + 4) + '" ' + font + ' font-weight="600">' + chEsc(chFmt(D, stacked || !multi ? cat.total : Math.max(...cat.vals))) + '</text>';
    });
    g += '<line x1="' + lw + '" x2="' + lw + '" y1="' + top + '" y2="' + (top + n * row) + '" class="chaxis"/>';
    if (c.axes) g += '<text x="' + (lw + pw / 2) + '" y="12" text-anchor="middle" ' + font + ' font-weight="600">' + chEsc(yName) + '</text>';
    svg = '<svg class="chsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + chEsc(yName + ' by ' + D.xp.name) + '">' + g + '</svg>';
  } else {
    H = CH_H[c.height];
    const n = D.cats.length, right = 12;
    let left = tickW + (c.axes ? 18 : 0), plotW = W - left - right, band = plotW / n;
    const maxLab = Math.max(...D.cats.map(g => Math.min(g.name.length, 18)));
    const rot = maxLab * 6.4 + 8 > band;
    let every = rot ? Math.max(1, Math.ceil(24 / band)) : 1;
    const bottom = (rot ? Math.min(96, maxLab * 4.6 + 18) : 24) + (c.axes ? 18 : 0), top = c.labels ? 20 : 10, plotH = H - top - bottom;
    if (rot) { // the first label leans left past the axis: make room for it
      const need = Math.min(90, Math.min(D.cats[0].name.length, 18) * 6.4 * 0.77 + 6) - band / 2;
      if (need > left) { left = need; plotW = W - left - right; band = plotW / n; every = Math.max(1, Math.ceil(24 / band)); }
    }
    const Y = val => top + plotH - (tk.top ? val / tk.top * plotH : 0);
    let g = '';
    if (c.grid) g += tk.ticks.map(t => '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '" class="chgrid"/>').join('');
    g += tk.ticks.map(t => '<text x="' + (left - 8) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end" ' + font + ' opacity=".7">' + chEsc(chTick(D, t)) + '</text>').join('');
    D.cats.forEach((cat, i) => {
      const cx = left + band * (i + 0.5);
      if (i % every === 0) g += rot ? '<text transform="translate(' + cx.toFixed(1) + ' ' + (top + plotH + 12) + ') rotate(-40)" text-anchor="end" ' + font + '>' + chEsc(chCut(cat.name, 18)) + '</text>'
        : '<text x="' + cx.toFixed(1) + '" y="' + (top + plotH + 17) + '" text-anchor="middle" ' + font + '>' + chEsc(chCut(cat.name, Math.max(3, Math.floor(band / 6.4)))) + '</text>';
      g += '<rect class="chhit" data-ci="' + i + '" x="' + (left + band * i).toFixed(1) + '" y="' + top + '" width="' + band.toFixed(1) + '" height="' + plotH + '"/>';
    });
    if (c.kind === 'bar') {
      D.cats.forEach((cat, i) => {
        const x0 = left + band * i;
        if (stacked) {
          const bw = Math.min(56, band * 0.66), bx = x0 + (band - bw) / 2, last = cat.vals.reduce((l, x, k) => x > 0 ? k : l, -1);
          let acc = 0;
          cat.vals.forEach((val, si) => { if (val <= 0) return; const y1 = Y(acc + val), h = Y(acc) - y1 - (si === last ? 0 : 2); acc += val; if (h > 0.5) g += '<path class="chm" data-ci="' + i + '" data-si="' + si + '" d="' + chBarPath(bx, y1 + (si === last ? 0 : 2), bw, h, si === last ? 4 : 0) + '" style="fill:' + colorOf(cat, si) + '"/>'; });
          if (c.labels && cat.total) g += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (Y(acc) - 6).toFixed(1) + '" text-anchor="middle" ' + font + ' font-weight="600">' + chEsc(chFmt(D, cat.total)) + '</text>';
        } else {
          const k = cat.vals.length, gw = Math.min(k > 1 ? 22 * k : 56, band * (k > 1 ? 0.84 : 0.66)), bw = (gw - (k - 1) * 2) / k, gx = x0 + (band - gw) / 2;
          cat.vals.forEach((val, si) => {
            const bx = gx + si * (bw + 2), y1 = Y(Math.max(0, val)), h = Y(0) - y1;
            if (h > 0.5) g += '<path class="chm" data-ci="' + i + '" data-si="' + si + '" d="' + chBarPath(bx, y1, bw, h, 4) + '" style="fill:' + colorOf(cat, si) + '"/>';
            if (c.labels && val && (k === 1 || bw >= 18)) g += '<text x="' + (bx + bw / 2).toFixed(1) + '" y="' + (y1 - 6).toFixed(1) + '" text-anchor="middle" font-size="' + (k > 1 ? 10 : 11.5) + '" fill="currentColor" font-weight="600">' + chEsc(chFmt(D, val)) + '</text>';
          });
        }
      });
    } else { // line
      const pts = si => D.cats.map((cat, i) => [left + band * (i + 0.5), Y(Math.max(0, cat.vals[si]))]);
      const pathOf = p => {
        if (!c.smooth || p.length < 3) return p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('');
        const n2 = p.length, dx = [], m = [], t = [];
        for (let i = 0; i < n2 - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
        t[0] = m[0]; t[n2 - 1] = m[n2 - 2];
        for (let i = 1; i < n2 - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 2 / (1 / m[i - 1] + 1 / m[i]);
        let d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1);
        for (let i = 0; i < n2 - 1; i++) d += 'C' + (p[i][0] + dx[i] / 3).toFixed(1) + ' ' + (p[i][1] + t[i] * dx[i] / 3).toFixed(1) + ' ' + (p[i + 1][0] - dx[i] / 3).toFixed(1) + ' ' + (p[i + 1][1] - t[i + 1] * dx[i] / 3).toFixed(1) + ' ' + p[i + 1][0].toFixed(1) + ' ' + p[i + 1][1].toFixed(1);
        return d;
      };
      D.series.forEach((s, si) => {
        const p = pts(si), col = colorOf(D.cats[0], si), d = pathOf(p);
        if (!multi) g += '<path d="' + d + 'L' + p[p.length - 1][0].toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + p[0][0].toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z" style="fill:' + col + '" opacity=".12" pointer-events="none"/>';
        g += '<path d="' + d + '" fill="none" style="stroke:' + col + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>';
        if (D.cats.length <= 60) g += p.map((q, i) => '<circle class="chm" data-ci="' + i + '" data-si="' + si + '" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="4" style="fill:' + col + ';stroke:var(--bg)" stroke-width="2"/>').join('');
        const le = Math.max(1, Math.ceil(30 / band));
        if (c.labels) g += p.map((q, i) => i % le ? '' : '<text x="' + q[0].toFixed(1) + '" y="' + (q[1] - 9).toFixed(1) + '" text-anchor="middle" font-size="10.5" fill="currentColor" font-weight="600" pointer-events="none">' + chEsc(chFmt(D, D.cats[i].vals[si])) + '</text>').join('');
      });
      g += '<line class="chcross" x1="0" x2="0" y1="' + top + '" y2="' + (top + plotH) + '" hidden/>';
    }
    g += '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '" class="chaxis"/>';
    if (c.axes) g += '<text transform="translate(12 ' + (top + plotH / 2) + ') rotate(-90)" text-anchor="middle" ' + font + ' font-weight="600">' + chEsc(chCut(yName, 40)) + '</text>' +
      '<text x="' + (left + plotW / 2) + '" y="' + (H - 4) + '" text-anchor="middle" ' + font + ' font-weight="600">' + chEsc(D.xp.name) + '</text>';
    svg = '<svg class="chsvg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="' + chEsc(yName + ' by ' + D.xp.name) + '">' + g + '</svg>';
  }
  const leg = legend && c.legend ? '<ul class="chleg">' + D.series.map((s, si) => '<li><i style="background:' + colorOf(D.cats[0], si) + '"></i><span>' + chEsc(s.name) + '</span></li>').join('') + '</ul>' : '';
  wrap.innerHTML = '<div class="dbchart">' + bar + nil + leg + '<div class="chplot">' + svg + '</div>' + chTable(D) + chNote(D) + '</div>';
  chLast = { dbId, vid: v.id, D };
}
function chNote(D) {
  return (D.cut > 0 ? '<p class="hint chnote">Showing the first ' + D.cats.length + ' of ' + (D.cats.length + D.cut) + '. A filter on this view keeps the chart readable.</p>' : '') +
    (D.cutEnd ? '<p class="hint chnote">Showing the last ' + D.cats.length + ' of ' + (D.cats.length + D.cutEnd) + '. Choose a shorter period, or go by week or month in the settings.</p>' : '') +
    (D.bare ? '<p class="hint chnote">' + D.bare + ' more ' + (D.bare === 1 ? 'has' : 'have') + ' nothing for this choice, so ' + (D.bare === 1 ? 'it isn’t' : 'they aren’t') + ' shown.</p>' : '') +
    (D.undated ? '<p class="hint chnote">' + plural(D.undated, 'entry', 'entries') + ' without “' + esc(D.xp.name) + '” ' + (D.undated === 1 ? 'isn’t' : 'aren’t') + ' on the line.</p>' : '');
}
// the numbers behind the chart, as a table you can open
function chTable(D) {
  const multi = D.series.length > 1;
  return '<details class="chdata"><summary>See the numbers</summary><div class="chtw"><table><thead><tr><th>' + chEsc(D.xp.name) + '</th>' + D.series.map(s => '<th>' + chEsc(s.name) + '</th>').join('') + (multi ? '<th>Total</th>' : '') + '<th>Entries</th></tr></thead><tbody>' +
    D.cats.map(g => '<tr><td>' + chEsc(g.name) + '</td>' + g.vals.map(x => '<td>' + chEsc(chFmt(D, x)) + '</td>').join('') + (multi ? '<td><b>' + chEsc(chFmt(D, g.total)) + '</b></td>' : '') + '<td>' + g.rows.length + '</td></tr>').join('') + '</tbody></table></div></details>';
}
// the entries behind a bar, a point or a slice
function chartEntries(ci, si) {
  const L = chLast, g = L && L.D.cats[ci]; if (g) withCal(g.sc || L.D.sc, () => chartEntriesIn(ci, si)); // with the times of the chosen date
}
function chartEntriesIn(ci, si) {
  const L = chLast;
  const D = L.D, cat = D.cats[ci]; if (!cat) return;
  const s = si != null && D.series.length > 1 ? D.series[si] : null;
  const list = s && s.ids ? cat.rows.filter(x => s.ids.has(x.id)) : cat.rows;
  const val = s ? cat.vals[si] : cat.total;
  openSheet('<h3 id="sheetTitle">' + chEsc(cat.name) + (s ? ' · ' + chEsc(s.name) : '') + '</h3><p class="hint" style="margin-top:-6px">' + chEsc((D.series.length > 1 && !s ? 'Total' : D.series[s ? si : 0].name) + ': ' + chFmt(D, val)) + ' · ' + plural(list.length, 'entry', 'entries') + '</p>' +
    '<div class="chents">' + list.slice(0, 300).map(x => '<button type="button" class="chent" data-open="' + esc(x.id) + '">' + itemIco(x, true) + '<span>' + esc(itemName(x) || 'Untitled') + '</span>' + (D.yp ? '<small>' + esc(valText(x, D.yp, L.dbId) || '') + '</small>' : '') + '</button>').join('') + '</div>' +
    (list.length > 300 ? '<p class="hint">And ' + (list.length - 300) + ' more.</p>' : '') + '<div class="btns"><button type="button" class="btn pri" data-x>Close</button></div>', sh => {
    sh.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (!b) return; const x = anyItem(b.dataset.open); closeSheet(); if (x) openItem(x, true); });
  });
}
function chartTip(el, cx, cy) {
  const L = chLast; if (!L) return;
  const D = L.D, ci = +el.dataset.ci, cat = D.cats[ci]; if (!cat) return;
  const tip = $('dbTip');
  if (D.series.length > 1) {
    const rows = D.series.map((s, si) => ({ color: D.colorOf(cat, si), v: chFmt(D, cat.vals[si]), n: s.name })).filter((r, si) => cat.vals[si]);
    if (curView(L.dbId).chart.kind !== 'line') rows.push({ v: chFmt(D, cat.total), n: 'Total' });
    tipShow(cx, cy, cat.name, rows, tip);
  } else {
    const tot = D.cats.reduce((a, g) => a + g.total, 0);
    tipShow(cx, cy, cat.name, [{ color: D.colorOf(cat, 0), v: chFmt(D, cat.total), n: D.series[0].name + (curView(L.dbId).chart.kind === 'donut' && tot ? ' · ' + Math.round(cat.total / tot * 100) + '%' : '') }, { v: String(cat.rows.length), n: cat.rows.length === 1 ? 'entry' : 'entries' }], tip);
  }
}
// the chart's settings: they apply as you change them, like in Notion
function chartSheet(dbId, vid) {
  const V = () => dbDef(dbId).views.find(w => w.id === vid) || curView(dbId);
  const opt = (val, label, cur) => '<option value="' + esc(val) + '"' + (val === cur ? ' selected' : '') + '>' + esc(label) + '</option>';
  const html = () => {
    const v = V(), c = v.chart, rows = dbRows(dbId, v), xp = chProp(dbId, c.x), sp = findProp(dbId, c.s), donut = c.kind === 'donut';
    const byOpts = p => p && chDateProp(p, rows, dbId) ? [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ...(p.cal ? [] : [['rel', 'Relative (today, this week…)']])] : null;
    const xb = byOpts(xp), sb = byOpts(sp), xNum = xp && !xb && ['num', 'formula'].includes(filterKind(xp)) && xp.id !== '$title';
    const ck = (id, label, on) => '<label class="chk"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + label + '</label>';
    return '<h3 id="sheetTitle">Chart <small class="hint">' + esc(v.name) + '</small></h3><form id="chForm" novalidate>' +
      '<div class="f"><span>Type</span><div class="chkinds" role="radiogroup">' + CH_KINDS.map(([k, n]) => '<button type="button" role="radio" data-ck="' + k + '" aria-checked="' + (c.kind === k) + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + CH_KIND_SVG[k] + '</svg><span>' + n + '</span></button>').join('') + '</div></div>' +
      '<label class="f">' + (donut ? 'Slices' : c.kind === 'hbar' ? 'Y axis (the bars)' : 'X axis') + '<select id="chX">' + (xp ? '' : opt('', 'Choose a property', '')) + opt('$cal', 'Calendar date (every day, empty ones too)', c.x) + chXProps(dbId).map(p => opt(p.id, p.name, c.x)).join('') + '</select></label>' +
      (xb ? '<label class="f">By<select id="chXBy">' + xb.map(([a, b]) => opt(a, b, c.xBy)).join('') + '</select></label>' : '') +
      (xNum ? '<label class="f">Size of each range<input type="number" id="chXSize" min="0" step="any" value="' + c.xSize + '"></label>' : '') +
      '<div class="chrow"><label class="f">' + (donut ? 'Size of the slices' : c.kind === 'hbar' ? 'X axis (the length)' : 'Y axis') + '<select id="chY">' + opt('count', 'Count of entries', c.y) + chYProps(dbId).map(p => opt(p.id, p.name, c.y)).join('') + '</select></label>' +
        (c.y !== 'count' ? '<label class="f">Calculation<select id="chFn">' + CH_FNS.map(([a, b]) => opt(a, b, c.fn)).join('') + '</select></label>' : '') + '</div>' +
      (donut ? '' : '<label class="f">Group by<select id="chS">' + opt('', 'Nothing', c.s) + chXProps(dbId).filter(p => p.id !== '$title' && p.id !== c.x).map(p => opt(p.id, p.name, c.s)).join('') + '</select></label>' +
        (sb ? '<label class="f">By<select id="chSBy">' + sb.map(([a, b]) => opt(a, b, c.sBy)).join('') + '</select></label>' : '') +
        (sp && c.kind !== 'line' ? '<div class="f"><span>Groups</span><div class="lseg" role="group"><button type="button" data-cs="1" aria-pressed="' + c.stack + '">Stacked</button><button type="button" data-cs="0" aria-pressed="' + !c.stack + '">Side by side</button></div></div>' : '')) +
      '<div class="f"><span>Parameters above the chart</span><div class="chpset">' + chParams(dbId, v).map(q => '<span class="rchip"><button type="button" data-cpg="' + esc(q.p) + '">' + esc(chProp(dbId, q.p).name) + '</button><button type="button" data-cpd="' + esc(q.p) + '" aria-label="Remove the parameter ' + esc(chProp(dbId, q.p).name) + '">×</button></span>').join('') + '<button type="button" class="btn sm" data-cpn>' + plusSVG + ' Add a parameter</button></div>' +
        '<small class="hint">Any property or the calendar date: then choose above the chart which value or date to show.</small></div>' +
      '<label class="f">Sort<select id="chSort">' + [['x', 'In the order of the ' + (donut ? 'slices' : 'axis')], ['x-desc', 'In the reverse order'], ['y-desc', 'Biggest first'], ['y', 'Smallest first']].map(([a, b]) => opt(a, b, c.sort)).join('') + '</select></label>' +
      '<div class="f"><span>Colours</span><div class="lseg" role="group"><button type="button" data-cc="auto" aria-pressed="' + (c.color === 'auto') + '">Colours of the options</button><button type="button" data-cc="one" aria-pressed="' + (c.color === 'one') + '">' + (donut || sp ? 'A set of colours' : 'One colour') + '</button></div></div>' +
      (c.kind !== 'hbar' ? '<div class="f"><span>Height</span><div class="lseg" role="group">' + [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['xl', 'Extra large']].map(([a, b]) => '<button type="button" data-chh="' + a + '" aria-pressed="' + (c.height === a) + '">' + b + '</button>').join('') + '</div></div>' : '') +
      '<div class="f"><span>Show</span>' +
        ck('chLabels', donut ? 'Percentages on the slices' : 'The values on the chart', c.labels) +
        (donut ? '' : ck('chGrid', 'Grid lines', c.grid) + ck('chAxes', 'The names of the axes', c.axes)) +
        ck('chLegend', 'The legend', c.legend) +
        ck('chZero', 'Hide empty ' + (donut ? 'slices' : 'groups'), c.zero) + (xp && xp.cal ? '' : ck('chNone', 'Hide “No ' + esc(xp ? xp.name : 'value') + '”', c.noNone)) +
        (c.kind === 'line' ? ck('chCum', 'Cumulative (each point adds the ones before)', c.cum) + ck('chSmooth', 'A smooth line', c.smooth) : '') + '</div>' +
      '<p class="hint">The chart uses the entries this view shows, so the view’s filter and the search apply. Tap a bar, a point or a slice to see its entries.</p>' +
      '<div class="btns"><button type="button" class="btn pri" data-x>Done</button></div></form>';
  };
  openSheet(html(), sh => {
    const q = s => sh.querySelector(s);
    const save = patch => { if (saveView(dbId, vid, x => ({ chart: { ...x.chart, ...patch } }))) { const st = sh.scrollTop; sh.innerHTML = html(); sh.scrollTop = st; } };
    sh.addEventListener('click', e => {
      const g = e.target.closest('[data-cpn],[data-cpg],[data-cpd]'), again = () => chartSheet(dbId, vid);
      if (g) { if (g.dataset.cpg) cpSheet(dbId, vid, g.dataset.cpg, again); else if (g.dataset.cpd) { if (cpRemove(dbId, vid, g.dataset.cpd)) save({}); } else cpAddSheet(dbId, vid, again); return; }
      const b = e.target.closest('[data-ck],[data-cs],[data-cc],[data-chh]'); if (!b) return;
      if (b.dataset.ck) save({ kind: b.dataset.ck }); else if (b.dataset.cs) save({ stack: b.dataset.cs === '1' }); else if (b.dataset.cc) save({ color: b.dataset.cc }); else save({ height: b.dataset.chh });
    });
    sh.addEventListener('change', e => {
      const t = e.target, id = t.id;
      const m = { chX: 'x', chXBy: 'xBy', chY: 'y', chFn: 'fn', chS: 's', chSBy: 'sBy', chSort: 'sort' };
      const b = { chLabels: 'labels', chGrid: 'grid', chAxes: 'axes', chLegend: 'legend', chZero: 'zero', chNone: 'noNone', chCum: 'cum', chSmooth: 'smooth' };
      if (id === 'chX' && t.value === '$cal') { // the calendar along X: by day, over a month you can change above the chart
        const had = chPs(V()).some(q => q.p === '$cal'); save({ x: '$cal', xBy: 'day', ...(had ? {} : { ps: [...chPs(V()), { p: '$cal', on: [] }].slice(-12) }) });
        if (V().chart.x === '$cal' && !cpVals(dbId, V()).$cal) setCp(dbId, vid, '$cal', { m: 'month', d: 'today' });
      } else if (m[id]) save({ [m[id]]: t.value }); else if (b[id]) save({ [b[id]]: t.checked }); else if (id === 'chXSize') { const n = parseFloat(t.value); if (n > 0) save({ xSize: n }); }
    });
    sh.addEventListener('submit', e => e.preventDefault());
  }, { noFocus: true, cls: 'lookm' });
}
// hovering and tapping the chart
$('dbv').addEventListener('pointermove', e => {
  const L = chLast; if (!L || e.pointerType === 'touch') return;
  const m = e.target.closest && e.target.closest('#dbWrap .chsvg [data-ci], #dbWrap .chleg [data-ci]');
  const svg = e.target.closest && e.target.closest('#dbWrap .chsvg');
  const cross = svg && svg.querySelector('.chcross');
  if (!m) { $('dbTip').hidden = true; if (cross) cross.setAttribute('hidden', ''); return; }
  chartTip(m, e.clientX, e.clientY);
  if (cross && m.classList.contains('chhit')) { const r = m.getBBox(); cross.setAttribute('x1', r.x + r.width / 2); cross.setAttribute('x2', r.x + r.width / 2); cross.removeAttribute('hidden'); }
});
$('dbv').addEventListener('pointerleave', () => { const t = $('dbTip'); if (t) t.hidden = true; });
$('dbv').addEventListener('click', e => {
  const m = e.target.closest('#dbWrap .chsvg [data-ci], #dbWrap .chleg [data-ci]'); if (!m || !chLast) return;
  $('dbTip').hidden = true;
  chartEntries(+m.dataset.ci, m.dataset.si != null ? +m.dataset.si : null);
}, true);
$('dbv').addEventListener('keydown', e => {
  const m = e.target.closest && e.target.closest('#dbWrap .chsvg [data-ci]');
  if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); chartEntries(+m.dataset.ci, m.dataset.si != null ? +m.dataset.si : null); }
});
$('dbv').addEventListener('focusin', e => {
  const m = e.target.closest && e.target.closest('#dbWrap .chsvg [data-ci]'); if (!m) return;
  const r = m.getBoundingClientRect(); chartTip(m, r.left + r.width / 2, r.top);
});
$('dbv').addEventListener('focusout', () => { const t = $('dbTip'); if (t) t.hidden = true; });

function drawGallery(dbId, v) {
  const rows = dbRows(dbId, v), mine = !BUILTIN_DB[dbId], props = viewProps(dbId, v), gr = v.group ? groupRows(rows, dbId, v) : null;
  const grid = (list, gk) => { const [show, left] = capRows(list, gk == null ? '' : gk, v); return '<div class="dbgal c-' + v.card + '" role="list"' + (gk != null ? ' data-grp data-gk="' + esc(gk) + '"' : '') + '>' + show.map(x => cardHTML(x, dbId, v, props, gk)).join('') +
    (mine ? '<button type="button" class="dbcard dbcnew" data-db="addcard"' + (gk != null ? ' data-gk="' + esc(gk) + '"' : '') + '>' + plusSVG + ' New</button>' : '') + '</div>' + moreBtn(left, gk == null ? '' : gk, v); };
  const body = gr ? gr.groups.map(g => groupHead(g, gr.p, v, dbId, mine) + (v.group.closed.includes(g.key) ? '' : grid(g.rows, g.key))).join('') : grid(rows, null);
  $('dbWrap').innerHTML = '<div class="dbgalw">' + (rows.length || mine || gr ? body : '<p class="empty">Nothing here.</p>') + '</div>';
  fillImages($('dbWrap'));
  dbCount(dbId, rows);
}
function drawList(dbId, v) {
  const rows = dbRows(dbId, v), mine = !BUILTIN_DB[dbId], props = viewProps(dbId, v).filter(p => p.id !== '$title'), gr = v.group ? groupRows(rows, dbId, v) : null;
  const drag = !pkNorm(dbState.q), key = vOrdKey(v);
  const item = (x, gk) => {
    const rc = rowColor(x, v, dbId), on = dbState.sel.has(x.id);
    return '<div class="dbli' + (rc ? ' rc o-' + rc : '') + (on ? ' sel' : '') + (S.done.has(x.id) ? ' done' : '') + '" role="listitem" tabindex="0" data-id="' + esc(x.id) + '"' + (drag ? ' data-k="' + kindOf(x) + '" data-p="' + esc(key) + '" data-d="0"' : '') + (gk != null ? ' data-g="' + esc(gk) + '"' : '') + '>' +
      '<button type="button" class="dbsel" data-sel="' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="Select “' + esc(itemName(x)) + '”">' + checkSVG + '</button>' +
      '<span class="dbt">' + (v.icons ? itemIco(x, true) : '') + '<span class="dbtn">' + esc(itemName(x) || 'Untitled') + '</span></span><span class="dblp">' +
      props.map(p => { const val = pval(x, p, dbId); if (p.type !== 'button' && isEmptyV(val)) return ''; return '<span class="dblv t-' + p.type + '" title="' + esc(p.name) + '">' + valHTML(val, p, dbId, x) + '</span>'; }).join('') + '</span></div>';
  };
  const addB = gk => mine ? '<button type="button" class="dbadd" data-skip data-db="addcard"' + (gk != null ? ' data-gk="' + esc(gk) + '"' : '') + '>' + plusSVG + ' New</button>' : '';
  let body = '';
  if (gr) for (const g of gr.groups) {
    body += groupHead(g, gr.p, v, dbId, mine, drag ? ' data-p="' + esc(key) + '" data-d="0"' : '');
    if (v.group.closed.includes(g.key)) continue;
    const [show, left] = capRows(g.rows, g.key, v);
    body += show.map(x => item(x, g.key)).join('') + moreBtn(left, g.key, v) + addB(g.key);
  } else { const [show, left] = capRows(rows, '', v); body = show.map(x => item(x, null)).join('') + moreBtn(left, '', v) + addB(null); }
  $('dbWrap').innerHTML = '<div class="dblist" id="dbList" role="list"' + (gr ? ' data-grouped' : '') + '>' + body + '</div>';
  fillImages($('dbWrap'));
  dbCount(dbId, rows);
}
LISTS.dbList = p => LISTS.dbRows(p);
function dbCount(dbId, rows) {
  const all = dbItems(dbId).length;
  $('dbCount').textContent = rows.length === all ? plural(all, BUILTIN_DB[dbId] ? 'item' : 'entry', BUILTIN_DB[dbId] ? 'items' : 'entries') : rows.length + ' of ' + all + ' shown';
}
function addCard(dbId, gk) {
  if (!guard()) return;
  const v = curView(dbId), pre = presetFor(dbId, v, gk == null ? null : gk);
  const e = newEntry(dbId, '', { props: pre.props, rel: pre.rel });
  if (vOrdKey(v) !== '#db') { const l = manualOrder(dbId, v), last = l.filter(y => y.id !== e.id).pop(); if (last) reorder('e', e.id, vOrdKey(v), last.id, null, l); }
  openItem(e, true);
}
// dragging cards: press and hold on a phone, or drag with the mouse
let gd = null, gpend = null;
function gStart(card, x, y, touch) {
  const r = card.getBoundingClientRect();
  const ghost = card.cloneNode(true); ghost.classList.add('gghost'); ghost.setAttribute('aria-hidden', 'true');
  ghost.style.width = r.width + 'px'; ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
  document.body.append(ghost);
  const mark = document.createElement('div'); mark.className = 'gmark'; mark.hidden = true; document.body.append(mark);
  card.classList.add('dragsrc'); document.documentElement.classList.add('dragging');
  gd = { card, ghost, mark, dx: x - r.left, dy: y - r.top, x, y, touch, drop: null, raf: 0 };
  if (touch && navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* no vibration */ }
  gLoop();
}
function gLoop() {
  const d = gd; if (!d) return;
  const t = document.querySelector('.top').getBoundingClientRect(), top = (t.width < innerWidth / 2 ? 0 : Math.max(0, t.bottom)) + 48, bot = innerHeight - 48;
  const sv = d.y < top ? -Math.min(20, (top - d.y) / 3 + 3) : d.y > bot ? Math.min(20, (d.y - bot) / 3 + 3) : 0;
  if (sv) window.scrollBy(0, sv);
  d.ghost.style.left = (d.x - d.dx) + 'px'; d.ghost.style.top = (d.y - d.dy) + 'px';
  d.ghost.style.visibility = 'hidden'; const el = document.elementFromPoint(d.x, d.y); d.ghost.style.visibility = '';
  let grid = el && el.closest('.dbgal');
  if (!grid && el) { const h = el.closest('.dbgh'); if (h && h.nextElementSibling && h.nextElementSibling.classList.contains('dbgal')) grid = h.nextElementSibling; }
  d.drop = null; d.mark.hidden = true;
  if (grid && $('dbWrap').contains(grid)) {
    const cards = [...grid.querySelectorAll('.dbcard[data-id]')].filter(c => c !== d.card);
    let index = cards.length;
    for (let i = 0; i < cards.length; i++) { const r = cards[i].getBoundingClientRect(); if (d.y < r.top || (d.y <= r.bottom && d.x < r.left + r.width / 2)) { index = i; break; } }
    d.drop = { grid, index, ids: cards.map(c => c.dataset.id) };
    const ref = cards[index] || cards[cards.length - 1], r = ref ? ref.getBoundingClientRect() : grid.getBoundingClientRect();
    const x = ref ? (cards[index] ? r.left - 6 : r.right + 4) : r.left;
    Object.assign(d.mark.style, { left: x + 'px', top: r.top + 'px', height: (ref ? r.height : 60) + 'px' });
    d.mark.hidden = false;
  }
  d.raf = requestAnimationFrame(gLoop);
}
function gEnd(keep) {
  const d = gd; if (!d) return;
  gd = null; cancelAnimationFrame(d.raf); dragEndAt = Date.now();
  d.ghost.remove(); d.mark.remove(); d.card.classList.remove('dragsrc'); document.documentElement.classList.remove('dragging');
  if (keep && d.drop) {
    const { grid, index, ids } = d.drop, prev = ids[index - 1] || null, next = ids[index] || null;
    const fromG = d.card.dataset.g, toG = grid.dataset.grp !== undefined ? grid.dataset.gk : undefined;
    const old = [...d.card.parentNode.querySelectorAll('.dbcard[data-id]')].map(c => c.dataset.id), i = old.indexOf(d.card.dataset.id);
    const same = d.card.parentNode === grid && (old[i - 1] || null) === prev && (old[i + 1] || null) === next;
    if (!same) { dbPlace(dbState.id, curView(dbState.id), d.card.dataset.id, { fromG, toG, prev, next }); return; }
  }
  render();
}
const cardAt = e => { const c = e.target.closest('.dbcard[data-id]'); return c && $('dbWrap').contains(c) && !e.target.closest('.dbsel,a,button,[data-open],input') && !pkNorm(dbState.q) ? c : null; };
$('dbv').addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0 || gd) return; const c = cardAt(e); if (c) gpend = { card: c, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  if (gd && !gd.touch) { gd.x = e.clientX; gd.y = e.clientY; return; }
  if (gpend && !gpend.touch && Math.hypot(e.clientX - gpend.x, e.clientY - gpend.y) > 6) { const p = gpend; gpend = null; if (p.card.isConnected) gStart(p.card, p.x, p.y, false); }
});
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (gpend && !gpend.touch) gpend = null; if (gd && !gd.touch) gEnd(true); });
$('dbv').addEventListener('touchstart', e => {
  if (gpend) { clearTimeout(gpend.timer); gpend = null; }
  if (gd || e.touches.length !== 1) return;
  const c = cardAt(e); if (!c) return;
  const t = e.touches[0];
  gpend = { card: c, x: t.clientX, y: t.clientY, touch: true };
  gpend.timer = setTimeout(() => { const p = gpend; gpend = null; if (p && p.card.isConnected) gStart(p.card, p.x, p.y, true); }, 380);
}, { passive: true });
$('dbv').addEventListener('touchmove', e => {
  if (gd && gd.touch) { e.preventDefault(); gd.x = e.touches[0].clientX; gd.y = e.touches[0].clientY; return; }
  if (gpend && gpend.touch) { const t = e.touches[0]; if (Math.hypot(t.clientX - gpend.x, t.clientY - gpend.y) > 10) { clearTimeout(gpend.timer); gpend = null; } }
}, { passive: false });
addEventListener('touchend', () => { if (gpend && gpend.touch) { clearTimeout(gpend.timer); gpend = null; } if (gd && gd.touch) gEnd(true); });
addEventListener('touchcancel', () => { if (gpend) { clearTimeout(gpend.timer); gpend = null; } if (gd) gEnd(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && gd) { e.stopPropagation(); gEnd(false); } }, true);
$('dbv').addEventListener('contextmenu', e => { if (gd || gpend) e.preventDefault(); });

/* ---------- formulas: the formula bar above a table, and a sheet to change one ---------- */
// One formula works out every row: changing it in the bar (or the sheet) changes the whole column, like in Notion.
const rollupText = (dbId, p) => {
  const rel = customProps(dbId).find(q => q.id === p.rel), of = rel ? findProp(rel.target, p.of) : null;
  return rel ? ROLL_NAMES[p.fn] + (p.fn === 'count' ? '' : ' of “' + (of ? of.name : '…') + '”') + ' through “' + rel.name + '”' : 'Choose a relation for this rollup';
};
// the bar shows the formula (or rollup) of the chosen cell's column; click it, or click the cell again, to change it
function drawFxBar() {
  const bar = $('dbFx'); if (!bar) return;
  // like Excel, the bar stays in place (so nothing jumps when you click), but only in tables that have a formula or a rollup
  const dbId = dbState.id, v = dbId ? curView(dbId) : null;
  const fx = c => !c.builtin && (c.type === 'formula' || c.type === 'rollup');
  if (!v || v.type !== 'table' || !dbColumns(dbId, v).some(fx)) { bar.hidden = true; bar.dataset.pid = ''; return; }
  bar.hidden = false;
  const b = dbState.cell ? selBox() : null;
  const p = b ? findProp(dbId, b.cols[b.ca]) : null, x = b ? anyItem(b.rows[b.ra].dataset.id) : null;
  const inp = $('dbFxIn'), typing = document.activeElement === inp;
  if (!p || !x || !fx(p)) {
    if (typing) return;
    bar.dataset.pid = ''; bar.classList.add('idle'); $('dbFxName').textContent = ''; inp.hidden = true; $('dbFxOpen').hidden = true; $('dbFxRes').innerHTML = '';
    $('dbFxText').hidden = false; $('dbFxText').textContent = 'Choose a formula or rollup cell to see how it’s worked out.';
    return;
  }
  bar.classList.remove('idle'); $('dbFxOpen').hidden = false;
  if (!typing || bar.dataset.pid !== p.id) { bar.dataset.pid = p.id; bar.dataset.row = x.id; }
  $('dbFxName').textContent = p.name;
  if (p.type === 'formula') {
    inp.hidden = false; $('dbFxText').hidden = true;
    if (!typing) { inp.value = p.expr || ''; bar.dataset.row = x.id; }
    fxPreview();
  } else { inp.hidden = true; $('dbFxText').hidden = false; $('dbFxText').textContent = 'Rollup: ' + rollupText(dbId, p); $('dbFxRes').innerHTML = ''; }
  $('dbFxOpen').textContent = p.type === 'formula' ? 'Bigger…' : 'Change…';
}
function fxPreview() {
  const bar = $('dbFx'), dbId = dbState.id, p = customProps(dbId).find(q => q.id === bar.dataset.pid), x = anyItem(bar.dataset.row);
  if (!p || !x) { $('dbFxRes').innerHTML = ''; return; }
  const r = formula(x, { ...p, expr: $('dbFxIn').value }, dbId);
  $('dbFxRes').innerHTML = r.rt === 'err' ? '<span class="dberr" title="' + esc(r.v) + '">⚠ ' + esc(r.v) + '</span>' : '= ' + (typedHTML(r) || '<i>empty</i>');
}
function fxSave(keepFocus) {
  const bar = $('dbFx'), inp = $('dbFxIn'), dbId = dbState.id, p = customProps(dbId).find(q => q.id === bar.dataset.pid);
  if (!p || p.type !== 'formula') return true;
  if (inp.value === (p.expr || '')) return true;
  try { T.parseFormula(inp.value); } catch (e) { $('dbFxRes').innerHTML = '<span class="dberr">⚠ ' + esc(e.message) + '</span>'; if (keepFocus) inp.focus(); return false; }
  if (!saveProp(dbId, { ...p, expr: inp.value })) { inp.value = p.expr || ''; return false; }
  toast('The formula of “' + p.name + '” changed for every row.');
  return true;
}
$('dbv').addEventListener('input', e => { if (e.target.id === 'dbFxIn') fxPreview(); });
$('dbv').addEventListener('keydown', e => {
  if (e.target.id !== 'dbFxIn') return;
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); if (fxSave(true)) { focusCellSoon(); render(); } }
  else if (e.key === 'Escape') { e.preventDefault(); const p = customProps(dbState.id).find(q => q.id === $('dbFx').dataset.pid); e.target.value = p ? p.expr || '' : ''; fxPreview(); focusCellSoon(); render(); }
});
$('dbv').addEventListener('focusout', e => { if (e.target.id === 'dbFxIn' && !e.relatedTarget?.closest?.('#dbFx')) fxSave(false); });
$('dbv').addEventListener('focusin', e => { if (e.target.id === 'dbFxIn' && dbState.id && locked(dbState.id)) { e.target.blur(); unlocked(dbState.id); } });
$('dbv').addEventListener('click', e => {
  const b = e.target.closest('#dbFxOpen'); if (!b) return;
  const bar = $('dbFx'), dbId = dbState.id, p = customProps(dbId).find(q => q.id === bar.dataset.pid); if (!p) return;
  if (p.type === 'formula' && $('dbFxIn').value !== (p.expr || '') && !fxSave(true)) return;
  propEditor(dbId, p.id, null, null, { item: anyItem(bar.dataset.row) });
});

/* ---------- column headers: rename with a double-click, drag to reorder, fit to the content ---------- */
let hdrT = 0;
function renameCol(dbId, pid, hb) {
  const p = findProp(dbId, pid); if (!p || !hb) return;
  if (p.builtin && !(pid === '$title' && !BUILTIN_DB[dbId])) { toast('The app’s own properties keep their names.'); return; }
  if (!unlocked(dbId) || !guard()) return;
  const inp = document.createElement('input');
  inp.type = 'text'; inp.className = 'dbin dbhren'; inp.value = p.name; inp.maxLength = 100; inp.setAttribute('aria-label', 'Name of the property');
  hb.hidden = true; hb.after(inp); inp.focus(); inp.select();
  let done = false;
  const finish = ok => {
    if (done) return; done = true;
    const v = inp.value.trim();
    inp.remove(); hb.hidden = false;
    if (ok && v && v !== p.name) {
      if (allProps(dbId).some(q => q.id !== pid && q.name.toLowerCase() === v.toLowerCase())) toast('There is already a property called “' + v + '”.');
      else if (pid === '$title') saveDb(dbId, { titleName: v === 'Title' ? '' : v });
      else saveProp(dbId, { ...customProps(dbId).find(q => q.id === pid), name: v });
    }
    render();
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  inp.addEventListener('blur', () => finish(true));
  for (const t of ['pointerdown', 'click', 'dblclick', 'touchstart']) inp.addEventListener(t, e => e.stopPropagation());
}
// fit columns to their content (the longest value shown, or the name), like a double-click in Excel
function fitCols(dbId, pids) {
  const v = curView(dbId), table = document.querySelector('#dbWrap .dbtable');
  if (!table || !pids.length || !unlocked(dbId)) return;
  const cols = dbColumns(dbId, v), want = new Set(pids);
  const old = table.style.getPropertyValue('--g');
  table.style.setProperty('--g', GUT + 'px ' + cols.map(p => want.has(p.id) ? 'max-content' : colW(v, p) + 'px').join(' ') + ' 44px');
  const ws = {};
  for (const pid of pids) {
    let w = 0;
    for (const el of table.querySelectorAll('.dbh[data-col="' + CSS.escape(pid) + '"], #dbRows .dbc[data-c="' + CSS.escape(pid) + '"], .dbcc[data-calc="' + CSS.escape(pid) + '"]')) w = Math.max(w, el.getBoundingClientRect().width);
    if (w) ws[pid] = Math.max(60, Math.min(1200, Math.ceil(w) + 6));
  }
  table.style.setProperty('--g', old);
  if (Object.keys(ws).length) saveView(dbId, v.id, x => ({ widths: { ...x.widths, ...ws } }));
}
// dragging a header moves the column (press and hold on a phone)
let hd = null, hpend = null;
function hStart(h, x, touch) {
  const dbId = dbState.id; if (!dbId || !unlocked(dbId)) return;
  const r = h.getBoundingClientRect();
  const ghost = h.cloneNode(true); ghost.classList.add('hghost'); ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  document.body.append(ghost);
  const mark = document.createElement('div'); mark.className = 'hmark'; document.body.append(mark);
  h.classList.add('dragsrc'); document.documentElement.classList.add('dragging');
  hd = { h, pid: h.dataset.col, ghost, mark, dx: x - r.left, x, touch, to: null, raf: 0 };
  if (touch && navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* no vibration */ }
  hLoop();
}
function hLoop() {
  const d = hd; if (!d) return;
  const wrap = $('dbWrap'), wr = wrap.getBoundingClientRect();
  if (d.x < wr.left + 50) wrap.scrollLeft -= 14; else if (d.x > wr.right - 50) wrap.scrollLeft += 14;
  d.ghost.style.left = (d.x - d.dx) + 'px';
  const heads = [...document.querySelectorAll('#dbWrap .dbhr .dbh[data-col]')].filter(el => el.dataset.col !== '$title');
  let idx = heads.length;
  for (let i = 0; i < heads.length; i++) { const r = heads[i].getBoundingClientRect(); if (d.x < r.left + r.width / 2) { idx = i; break; } }
  d.to = idx;
  const ref = heads[idx] || heads[heads.length - 1];
  if (ref) {
    const r = ref.getBoundingClientRect(), t = d.h.closest('.dbtable').getBoundingClientRect(), top = Math.max(t.top, 0);
    Object.assign(d.mark.style, { left: ((heads[idx] ? r.left : r.right) - 2) + 'px', top: top + 'px', height: Math.max(30, Math.min(t.bottom, innerHeight) - top) + 'px' });
  }
  d.raf = requestAnimationFrame(hLoop);
}
function hEnd(keep) {
  const d = hd; if (!d) return;
  hd = null; cancelAnimationFrame(d.raf); dragEndAt = Date.now();
  d.ghost.remove(); d.mark.remove(); d.h.classList.remove('dragsrc'); document.documentElement.classList.remove('dragging');
  if (keep && d.to != null) {
    const dbId = dbState.id, v = curView(dbId), cols = dbColumns(dbId, v), ids = cols.map(p => p.id).filter(id => id !== '$title');
    const from = ids.indexOf(d.pid);
    if (from >= 0) {
      const to = d.to > from ? d.to - 1 : d.to, moved = ids.filter(id => id !== d.pid);
      moved.splice(to, 0, d.pid);
      if (moved.join() !== ids.join()) setColumns(dbId, v, [findProp(dbId, '$title'), ...moved.map(id => findProp(dbId, id))]);
    }
  }
  render();
}
const headAt = e => { const h = e.target.closest('#dbWrap .dbhr .dbh[data-col]'); return h && h.dataset.col !== '$title' && !e.target.closest('[data-rz],.dbhren') ? h : null; };
$('dbv').addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0 || hd) return; const h = headAt(e); if (h) hpend = { h, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  if (hd && !hd.touch) { hd.x = e.clientX; return; }
  if (hpend && !hpend.touch && Math.abs(e.clientX - hpend.x) > 6) { const p = hpend; hpend = null; if (p.h.isConnected) hStart(p.h, p.x, false); }
});
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (hpend && !hpend.touch) hpend = null; if (hd && !hd.touch) hEnd(true); });
$('dbv').addEventListener('touchstart', e => {
  if (hpend) { clearTimeout(hpend.timer); hpend = null; }
  if (hd || e.touches.length !== 1) return;
  const h = headAt(e); if (!h) return;
  const t = e.touches[0];
  hpend = { h, x: t.clientX, y: t.clientY, touch: true };
  hpend.timer = setTimeout(() => { const p = hpend; hpend = null; if (p && p.h.isConnected) hStart(p.h, p.x, true); }, 380);
}, { passive: true });
$('dbv').addEventListener('touchmove', e => {
  if (hd && hd.touch) { e.preventDefault(); hd.x = e.touches[0].clientX; return; }
  if (hpend && hpend.touch) { const t = e.touches[0]; if (Math.hypot(t.clientX - hpend.x, t.clientY - hpend.y) > 10) { clearTimeout(hpend.timer); hpend = null; } }
}, { passive: false });
addEventListener('touchend', () => { if (hpend && hpend.touch) { clearTimeout(hpend.timer); hpend = null; } if (hd && hd.touch) hEnd(true); });
addEventListener('touchcancel', () => { if (hpend) { clearTimeout(hpend.timer); hpend = null; } if (hd) hEnd(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && hd) { e.stopPropagation(); hEnd(false); } }, true);
$('dbv').addEventListener('contextmenu', e => { if (hd || (hpend && hpend.touch)) e.preventDefault(); });
$('dbv').addEventListener('dblclick', e => {
  const hb = e.target.closest('#dbWrap .dbhr .dbhb'); if (!hb || !dbState.id) return;
  clearTimeout(hdrT); e.preventDefault();
  renameCol(dbState.id, hb.dataset.colm, hb);
});

/* ---------- pages: groups, activities and tasks open as pages, like in Notion ---------- */
// #page/<id>. The title and the text save as you type, the properties change in place, and the lists under them
// follow every change. Back (or the phone's back button) returns to where you were.
const pg = { id: null, built: null, ed: null, body: null, saveT: 0, titleT: 0 };
const pageItem = id => S.nodes.get(id) || S.tasks.get(id) || S.done.get(id) || S.entries.get(id) || null;
const isTaskItem = x => !!x && (S.tasks.has(x.id) || S.done.has(x.id));
const rawName = x => S.nodes.has(x.id) ? x.name : isTaskItem(x) && x.title === 'Untitled task' ? '' : x.title;
function openPage(id) {
  if (!pageItem(id)) return;
  if (ui.view === 'page' && pg.id === id) return;
  history.pushState({ tt: 1 }, '', '#page/' + id);
  route();
}
function pageBack() {
  pageFlush();
  if (history.state && history.state.tt) history.back();
  else location.hash = '#' + (ui.pageFrom || 'groups');
}
function pageSave(patch) {
  const x = pageItem(pg.id); if (!x) return;
  if (S.nodes.has(x.id)) putNode({ ...x, ...patch });
  else if (S.tasks.has(x.id)) putTask({ ...x, ...patch });
  else if (S.entries.has(x.id)) Store.putEntry({ ...x, ...patch, updated: now() });
  else Store.putDone({ ...x, ...patch });
}
function pageFlush() {
  if (pg.titleT) { clearTimeout(pg.titleT); pg.titleT = 0; saveTitle(); }
  if (pg.saveT) { clearTimeout(pg.saveT); pg.saveT = 0; saveBody(); }
}
function saveTitle() {
  const x = pageItem(pg.id), el = $('pgTitle'); if (!x || !el) return;
  const v = el.value.replace(/\s*\n\s*/g, ' ').trim(); if (!v) return;
  if (S.nodes.has(x.id)) { if (v !== x.name) pageSave({ name: v }); } else if (v !== x.title) pageSave({ title: v });
}
function saveBody() {
  const x = pageItem(pg.id); if (!x || pg.body == null) return;
  if (isTaskItem(x)) { if ((x.note || '') !== pg.body) pageSave({ note: pg.body }); } else if ((x.body || '') !== pg.body) pageSave({ body: pg.body });
}
const fitTitle = () => { const t = $('pgTitle'); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };

function buildPage(x) {
  const task = isTaskItem(x);
  $('pg').innerHTML = '<article class="pgw">' +
    '<div class="pghead"><div id="pgIco"></div>' +
    '<textarea id="pgTitle" class="pgtitle" rows="1" maxlength="' + (task ? 500 : 200) + '" placeholder="Untitled" aria-label="' + (task ? 'Task' : 'Name') + '" spellcheck="true"></textarea></div>' +
    '<div class="pglay" id="pgLay"><div class="pgmain" id="pgMain"><div class="pgprops" id="pgProps"></div>' +
    '<section class="pgbody" id="pgBody" aria-label="Page text"><div class="ntools" role="toolbar" aria-label="Formatting">' +
    '<button type="button" class="btn sm" data-tk="li">• List</button><button type="button" class="btn sm" data-tk="ol">1. Numbered</button>' +
    '<button type="button" class="btn sm" data-tk="chk">☐ Checkbox</button><button type="button" class="btn sm" data-tk="h1">Heading</button>' +
    '<button type="button" class="btn sm" data-pic>🖼 Picture</button><input type="file" id="pgPic" accept="image/*" multiple hidden></div>' +
    '<div id="pgEd"></div></section></div>' +
    '<aside class="pgside" id="pgSide" aria-label="Panel" hidden><button type="button" class="pgsidet" data-pg="panel" aria-expanded="true">' + chevSVG + '<span>Panel</span></button>' +
    '<div class="pgsideb" id="pgSideB"><div class="pgprops pgprops2" id="pgPropsS"></div></div></aside></div></article>';
  pg.el = { lay: $('pgLay'), main: $('pgMain'), side: $('pgSide'), sideB: $('pgSideB'), props: $('pgProps'), propsS: $('pgPropsS'), body: $('pgBody') };
  pg.parts = {};
  const ti = $('pgTitle');
  ti.value = rawName(x); fitTitle();
  ti.addEventListener('input', () => { fitTitle(); clearTimeout(pg.titleT); pg.titleT = setTimeout(() => { pg.titleT = 0; saveTitle(); }, 500); });
  ti.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pageFlush(); if (pg.ed) pg.ed.focus(); } });
  ti.addEventListener('blur', () => { pageFlush(); const y = pageItem(pg.id); if (y && !ti.value.trim()) { ti.value = rawName(y); fitTitle(); } });
  const tools = $('pg').querySelector('.ntools');
  tools.addEventListener('pointerdown', e => { if (e.target.closest('[data-tk]')) e.preventDefault(); });
  tools.addEventListener('mousedown', e => { if (e.target.closest('[data-tk]')) e.preventDefault(); });
  tools.addEventListener('click', e => {
    const t = e.target.closest('[data-tk]'); if (t && pg.ed) { pg.ed.toggle(t.dataset.tk); return; }
    if (e.target.closest('[data-pic]')) $('pgPic').click();
  });
  $('pgPic').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; pageAddPics(f); });
  mountEditor((task ? x.note : x.body) || '');
  pg.built = x.id;
}
function mountEditor(body) {
  const old = $('pgEd'), box = document.createElement('div');
  box.id = 'pgEd'; box.dataset.ph = 'Write anything here: ideas, links, pictures, checklists…';
  old.replaceWith(box);
  pg.body = body;
  pg.ed = noteEditor(box, body, text => { pg.body = text; clearTimeout(pg.saveT); pg.saveT = setTimeout(() => { pg.saveT = 0; saveBody(); }, 700); });
  pg.ed.setAdder(pageAddPics);
  box.setAttribute('aria-label', 'Page text');
}
async function pageAddPics(files) {
  files = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(f.name || ''));
  if (!files.length) return;
  const id = pg.id;
  if (files.length > 1 || files[0].size > 1e6) toast('Adding ' + plural(files.length, 'picture') + '…');
  const ids = []; let failed = 0;
  for (const f of files) { const blob = await shrinkImage(f).catch(() => null); const pid = blob && await Store.addImage(blob); if (pid) ids.push(pid); else failed++; }
  if (pg.id !== id || !pg.ed || !$('pgEd')) return;
  if (ids.length) { pg.ed.insertImages(ids); clearTimeout(pg.saveT); pg.saveT = 0; saveBody(); }
  if (failed) toast(failed === files.length ? 'This picture couldn’t be added. Try a JPEG or PNG.' : plural(failed, 'picture') + ' couldn’t be added.');
}

// the line of links at the top: the tab you came from, then where the item sits
function pageCrumbs(x) {
  const out = [];
  const tab = document.querySelector('.tabs a[data-v="' + (ui.pageFrom || 'groups') + '"] span');
  out.push('<button type="button" data-pg="home">' + esc(tab ? tab.textContent : 'Back') + '</button>');
  const chain = [];
  const up = (id, n) => { let c = S.nodes.get(id), k = 0; const l = []; while (c && k++ < 30) { l.unshift(c); const p = parentsOf(c).find(y => S.nodes.has(y)); c = p ? S.nodes.get(p) : null; } return l; };
  if (isTaskItem(x)) {
    const ts = []; let c = x, k = 0;
    while (c && k++ < 30) { const p = parentsOf(c).find(y => S.tasks.has(y) || S.done.has(y)); c = p ? S.tasks.get(p) || S.done.get(p) : null; if (c) ts.unshift(c); }
    const root = ts[0] || x, a = actsOf(root).find(y => S.nodes.has(y));
    if (a) chain.push(...up(a));
    chain.push(...ts);
  } else if (isEntry(x)) out.push('<span class="sep" aria-hidden="true">›</span><button type="button" data-pg="opendb">' + esc(dbName(x.db)) + '</button>');
  else { const p = parentsOf(x).find(y => S.nodes.has(y)); if (p) chain.push(...up(p)); }
  for (const c of chain) out.push('<span class="sep" aria-hidden="true">›</span><button type="button" data-pg="open" data-id="' + esc(c.id) + '">' + esc(c.name || c.title) + '</button>');
  out.push('<span class="sep" aria-hidden="true">›</span><span class="cur" aria-current="page">' + esc((rawName(x) || 'Untitled').slice(0, 60)) + '</span>');
  return out.join('');
}

const pgRow = (label, html, cls) => '<div class="pgprop' + (cls ? ' ' + cls : '') + '" data-pk="b:' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '"><span class="pgk">' + label + '</span><div class="pgv">' + html + '</div></div>';
const pgChips = (ids, labelOf, rm, add, empty) => '<div class="pgchips">' + (ids.length ? ids.map(v => '<span class="mchip">' + pkIcon(v) + '<span class="mct">' + esc(labelOf(v)) + '</span><button type="button" data-pg="' + rm + '" data-id="' + esc(v) + '" aria-label="Remove ' + esc(labelOf(v)) + '">×</button></span>').join('') : '<span class="pgnone">' + esc(empty) + '</span>') +
  '<button type="button" class="mpadd sm" data-pg="' + add + '">' + plusSVG + (ids.length ? 'Add' : 'Choose') + '</button></div>';
const pgDate = (key, v) => dateBox('class="pgdate" data-pg="' + key + '" aria-label="' + (key === 'ps' ? 'Planned start' : 'Planned end') + '"', v, key === 'ps' ? 'planned start' : 'planned end');

function pageProps(x) {
  const n = now(), task = isTaskItem(x);
  if (isEntry(x)) return (x.tpl ? '<div class="pgtpl">Template of <b>' + esc(dbName(x.db)) + '</b>' + (dbDef(x.db) && dbDef(x.db).defTpl === x.id ? ' (the default)' : '') + '. New entries made from it start with its title, icon, properties and text.</div>' : '') + customPropRows(x) + pgRow('Database', '<button type="button" class="btn sm" data-pg="opendb">' + dbIco(x.db) + ' ' + esc(dbName(x.db)) + '</button>') +
    pgRow('Created', esc(x.created ? new Date(x.created).toLocaleDateString() : '—') + (x.updated > x.created + 60000 ? ' · edited ' + esc(new Date(x.updated).toLocaleDateString()) : ''), 'pgdim');
  if (!task) {
    const kids = kidsMap(), ids = new Set([x.id, ...T.descendants(x.id, kids)]);
    const ses = [...S.sessions.values()].concat(runList().map(t => ({ a: t.a, k: t.k, s: t.s, e: n })));
    const sum = from => { let t = 0; for (const r of ses) if (sesActs(r).some(y => ids.has(y))) { const a = Math.max(r.s, from), b = Math.min(r.e, n); if (b > a) t += b - a; } return t; };
    const doneN = [...S.done.values()].filter(t => actsOf(t).some(y => ids.has(y))).length;
    const g = isGroup(x), running = runList().some(t => t.a === x.id && !t.k);
    let h = pgRow('Type', g ? '<span class="seg pgseg" role="group" aria-label="Type"><button type="button" data-pg="nature" data-v="category" aria-pressed="' + !isProject(x) + '">Category</button><button type="button" data-pg="nature" data-v="project" aria-pressed="' + isProject(x) + '">Project</button></span>' : 'Activity');
    h += pgRow('Parent', pgChips(parentIds(x), itemLabel, 'rmparent', 'parent', 'No parent: it’s at the top'));
    if (!g || isProject(x)) h += pgRow('Planned', '<div class="pgdates">' + pgDate('ps', x.ps) + '<span aria-hidden="true">→</span>' + pgDate('pe', x.pe) + '</div>');
    if (isProject(x)) h += pgRow('Status', '<span>' + (x.finished ? 'Finished ' + esc(new Date(x.finished).toLocaleDateString()) : x.started ? 'Started ' + esc(T.fmtDate(x.started)) : 'Not started') + '</span><button type="button" class="btn sm" data-pg="finish">' + (x.finished ? 'Reopen' : 'Mark as finished') + '</button>');
    if (!g) h += pgRow('Timer', '<button type="button" class="btn sm ' + (running ? 'hot' : 'pri') + '" data-pg="timer">' + (running ? '■ Stop the timer' : '▶ Start the timer') + '</button>');
    h += pgRow('Time', '<span class="pgtime"><span><b>' + T.fmtDur(sum(T.dayStart(n))) + '</b> today</span><span><b>' + T.fmtDur(sum(T.weekStart(n))) + '</b> this week</span><span><b>' + T.fmtDur(sum(0)) + '</b> in all</span><span><b>' + doneN + '</b> ' + (doneN === 1 ? 'task' : 'tasks') + ' done</span></span>');
    h += customPropRows(x);
    h += pgRow('Icon and colour', '<button type="button" class="btn sm" data-pg="look">' + ico(x, true) + ' Change</button>');
    if (x.arch) h += pgRow('Archived', '<button type="button" class="btn sm" data-pg="unarch">Unarchive</button>');
    h += pgRow('ID', (x.no ? '#' + x.no : '—') + (x.created > 1e12 ? ' · added ' + esc(new Date(x.created).toLocaleDateString()) : ''), 'pgdim');
    return h;
  }
  const done = !S.tasks.has(x.id), run = runList().find(r => r.k === x.id);
  const spent = [...S.sessions.values()].filter(r => r.k === x.id);
  const tot = spent.reduce((a, r) => a + r.e - r.s, 0) + (run ? n - run.s : 0);
  const ex = new Set([x.id, ...T.descendants(x.id, taskKids())]);
  let h = '';
  if (done) h += pgRow('Done', '<span>' + esc(shortDay(x.done)) + ' at ' + esc(hm(x.done)) + '</span><button type="button" class="btn sm" data-pg="donetime">Change</button>');
  h += pgRow('Parent', pgChips(parentIds(x).filter(y => !ex.has(y)), itemLabel, 'rmparent', 'parent', 'No parent (a loose task)'));
  const pf = (id, label, d, t) => '<div class="dwt">' + dateBox('id="' + id + '" aria-label="' + label + '"', d, label === 'Due' ? 'due date' : label.toLowerCase()) + '<span class="dwtt"><button type="button" class="btn sm dwtb" id="' + id + 'T" data-hm="' + esc(d && T.isHM(t) ? t : '') + '"></button>' +
    '<button type="button" class="dwtx" id="' + id + 'X" aria-label="Remove the time" title="Remove the time">×</button></span></div>';
  h += pgRow('Planned start', pf('pgPs', 'Planned start', x.ps, x.pst) + (startedLate(x) ? '<p class="pglate">' + esc(lateText(x).replace(/^s/, 'S')) + '</p>' : ''));
  h += pgRow('Due', pf('pgPe', 'Due', x.pe, x.pet) + (x.ps && x.pe && T.atHM(x.pe, x.pet, true) < T.atHM(x.ps, x.pst) ? '<p class="err" style="margin:4px 0 0">The due date is before the planned start.</p>' : ''));
  h += pgRow('Measure time', '<label class="chk pgtog"><input type="checkbox" data-pg="timed"' + (x.timed ? ' checked' : '') + '> Gives the task a timer</label>' +
    (x.timed && !done ? '<button type="button" class="btn sm ' + (run ? 'hot' : 'pri') + '" data-pg="ttimer">' + (run ? '■ Stop' : '▶ Start') + '</button>' : ''));
  h += pgRow('Time spent', tot ? '<b>' + T.fmtDur(tot) + '</b>' + (spent.length ? ' in ' + plural(spent.length, 'session') : '') + (run ? ' · running now' : '') : '<span class="pgnone">None yet</span>');
  h += customPropRows(x);
  h += pgRow('ID', (x.no ? '#' + x.no : '—') + (x.created > 1e12 ? ' · added ' + esc(new Date(x.created).toLocaleDateString()) : ''), 'pgdim');
  return h;
}

/* ---------- the page's layout: the order of its parts, and a side panel (Customize page) ---------- */
// A layout is shared by every page of a kind (every category, every task, every entry of a database), and any page
// can have its own. Without one, a page shows its properties, then its parts (Inside, Tasks…), then its text.
const PG_PARTS = { props: 'Properties', body: 'Page text', inside: 'Children', tasks: 'Tasks', notes: 'Notes', links: 'Linked from', time: 'Recent time', subs: 'Subtasks', recs: 'Time records' };
const psideOf = L => { const s = new Set(L ? L.pside : []); if (s.has('b:inside') || s.has('b:belongs-to')) s.add('b:parent'); return s; };
const pageLay = x => (x && x.layout) || (dbDef(dbIdOf(x)) || {}).layout || null;
// the saved order, with any part it doesn't know yet placed after the part it normally follows
function layOrder(L, keys) {
  const out = ((L && L.order) || []).filter(k => keys.includes(k));
  keys.forEach((k, i) => { if (out.includes(k)) return; let j = -1; for (let p = i - 1; p >= 0 && j < 0; p--) j = out.indexOf(keys[p]); out.splice(j + 1, 0, k); });
  return out;
}
// puts exactly these nodes in this parent, in this order, and moves nothing when it's already right
function arrange(parent, list) {
  const kids = [...parent.children];
  if (kids.length === list.length && kids.every((k, i) => k === list[i])) return;
  for (const k of kids) if (!list.includes(k)) k.remove();
  list.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null); });
}
// the button at the top of a page: shows or hides the panel; with nothing in it yet, puts every property there
function pagePanelButton() {
  const x = pageItem(pg.id); if (!x) return;
  if (!pg.el.side.hidden) { ui.pgPanelShut = !ui.pgPanelShut; saveUI(); render(); return; }
  if (allPropsTo(x, true)) { ui.pgPanelShut = false; saveUI(); toast('All the properties are in the panel now. “Customize page” in ⋯ changes what goes there.'); }
}
function allPropsTo(x, side) { // in the layout this page follows: its own, or the one of its kind
  const dbId = dbIdOf(x), L = pageLay(x) || { order: [], side: [], pside: [] }, t = document.createElement('template');
  t.innerHTML = pageProps(x);
  const keys = [...t.content.querySelectorAll('.pgprop[data-pk]')].map(r => r.dataset.pk);
  const nl = { order: L.order || [], side: L.side || [], pside: side ? [...new Set([...(L.pside || []), ...keys])] : (L.pside || []).filter(k => !keys.includes(k) && k !== 'b:inside' && k !== 'b:belongs-to') };
  if (x.layout) { putAny(x, { layout: nl }); return true; }
  if (!unlocked(dbId)) return false;
  saveDb(dbId, { layout: nl }); return true;
}
function placePage(x, parts) {
  const E = pg.el, L = pageLay(x), side = new Set(L ? L.side : []);
  const keys = ['props', ...parts.map(p => p[0]), 'body'], order = layOrder(L, keys);
  const sideProps = E.propsS.childElementCount > 0, mainL = [], sideL = [];
  for (const k of order) {
    if (k === 'props') { mainL.push(E.props); if (sideProps) sideL.push(E.propsS); }
    else (side.has(k) ? sideL : mainL).push(k === 'body' ? E.body : pg.parts[k]);
  }
  arrange(E.main, mainL); arrange(E.sideB, sideL);
  const has = sideL.length > 0, shut = !!ui.pgPanelShut;
  E.side.hidden = !has;
  E.lay.classList.toggle('two', has); E.lay.classList.toggle('shut', has && shut);
  $('v-page').classList.toggle('haspanel', has);
  const t = E.side.querySelector('.pgsidet'); t.setAttribute('aria-expanded', String(!shut));
  t.title = shut ? 'Show the panel' : 'Hide the panel';
  const pb = $('pgPanelBtn');
  if (pb) { pb.setAttribute('aria-pressed', String(has && !shut)); pb.setAttribute('aria-label', !has ? 'Put the properties in a panel' : shut ? 'Show the panel' : 'Hide the panel'); pb.title = pb.getAttribute('aria-label'); }
  fitPanel();
}
// beside the page when there's room for both, otherwise a box that folds at the top
function fitPanel() { const E = pg.el; if (E && E.lay.isConnected) E.lay.classList.toggle('wide', $('pg').clientWidth >= 840); }
if (window.ResizeObserver) new ResizeObserver(() => fitPanel()).observe($('pg'));

function customizePage() {
  const x0 = pageItem(pg.id); if (!x0) return;
  const id = x0.id, dbId = dbIdOf(x0), kind = dbName(dbId);
  let scope = x0.layout ? 'own' : 'shared';
  const item = () => pageItem(id);
  const parts = () => { const x = item(); return x ? ['props', ...pageSections(x).map(p => p[0]), 'body'] : []; };
  const props = () => { // the properties this page shows: [key, name]
    const x = item(); if (!x) return [];
    const t = document.createElement('template'); t.innerHTML = pageProps(x);
    return [...t.content.querySelectorAll('.pgprop[data-pk]')].map(r => [r.dataset.pk, (r.querySelector('.pgk') || r).textContent.trim()]);
  };
  const grip = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
  const seg = (attr, k, name, inSide) => '<span class="seg lyseg" role="group" aria-label="Where ' + esc(name) + ' goes"><button type="button" ' + attr + '="' + esc(k) + '" data-to="main" aria-pressed="' + !inSide + '">Page</button>' +
    '<button type="button" ' + attr + '="' + esc(k) + '" data-to="side" aria-pressed="' + inSide + '">Panel</button></span>';
  const draw = () => {
    const x = item(); if (!x) { closeSheet(); return; }
    const L = scope === 'own' ? x.layout : (dbDef(dbId) || {}).layout, side = new Set(L ? L.side : []), pside = psideOf(L);
    const sh = $('sheet');
    for (const b of sh.querySelectorAll('[data-scope]')) b.setAttribute('aria-pressed', String(b.dataset.scope === scope));
    sh.querySelector('.lyhint').textContent = scope === 'own' ? 'Only this page changes. Choose “All pages of ' + kind + '” to follow the shared layout again.'
      : 'Changes apply to every page of ' + kind + (BUILTIN_DB[dbId] ? '' : ' (its entries)') + ' that doesn’t have its own layout.';
    sh.querySelector('#lyParts').innerHTML = layOrder(L, parts()).map(k => '<div class="lyrow" data-k="' + esc(k) + '"><button type="button" class="lygrip" aria-label="Move ' + esc(PG_PARTS[k] || k) + ' (arrow keys)" title="Drag to move">' + grip + '</button>' +
      '<span class="lyn">' + esc(PG_PARTS[k] || k) + '</span>' + (k === 'props' ? '<span class="lynote">Each one below</span>' : seg('data-lyk', k, PG_PARTS[k] || k, side.has(k))) + '</div>').join('');
    const ps = props();
    sh.querySelector('#lyProps').innerHTML = ps.length ? ps.map(([k, n]) => '<div class="lyrow"><span class="lyn">' + esc(n) + '</span>' + seg('data-lyq', k, n, pside.has(k)) + '</div>').join('') : '<p class="pgnone">This page has no properties.</p>';
    sh.querySelector('[data-ly="reset"]').hidden = scope === 'shared' && !(dbDef(dbId) || {}).layout;
    const qs = [...sh.querySelectorAll('[data-lyq][data-to="side"]')], inSide = qs.filter(o => o.getAttribute('aria-pressed') === 'true').length;
    for (const o of sh.querySelectorAll('[data-lyall]')) o.setAttribute('aria-pressed', String(qs.length > 0 && (o.dataset.lyall === 'side' ? inSide === qs.length : inSide === 0)));
  };
  // what the sheet shows is the layout: read it back and save it where it belongs
  const read = () => {
    const sh = $('sheet');
    return { order: [...sh.querySelectorAll('#lyParts .lyrow')].map(r => r.dataset.k),
      side: [...sh.querySelectorAll('[data-lyk][data-to="side"][aria-pressed="true"]')].map(b => b.dataset.lyk),
      pside: [...sh.querySelectorAll('[data-lyq][data-to="side"][aria-pressed="true"]')].map(b => b.dataset.lyq) };
  };
  const save = L => {
    const x = item(); if (!x) return;
    if (scope === 'own') putAny(x, { ...x, layout: L });
    else { if (!unlocked(dbId)) { draw(); return; } saveDb(dbId, { layout: L }); }
  };
  openSheet('<h3 id="sheetTitle">Customize page</h3>' +
    '<div class="seg lyscope" role="group" aria-label="Which pages"><button type="button" data-scope="shared">All pages of ' + esc(kind) + '</button><button type="button" data-scope="own">Only this page</button></div>' +
    '<p class="hint lyhint"></p>' +
    '<h4 class="lyh">Order, and what goes in the panel</h4><p class="hint">Drag <span aria-hidden="true">⠿</span> to change the order. “Panel” puts it in the column on the right (at the top, folded, on a phone).</p>' +
    '<div class="lylist" id="lyParts"></div><h4 class="lyh">Properties</h4><div class="lyall"><span>Every property at once</span><span class="seg lyseg" role="group" aria-label="Where every property goes"><button type="button" data-lyall="main">Page</button><button type="button" data-lyall="side">Panel</button></span></div><div class="lylist" id="lyProps"></div>' +
    '<div class="btns"><button type="button" class="btn" data-ly="reset">Back to the usual layout</button><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    draw();
    sh.addEventListener('click', e => {
      const sc = e.target.closest('[data-scope]');
      if (sc && sc.dataset.scope !== scope) {
        const x = item(); if (!x) return;
        if (sc.dataset.scope === 'own') { scope = 'own'; putAny(x, { ...x, layout: read() }); } // starts as a copy of what it shows now
        else { scope = 'shared'; putAny(x, { ...x, layout: null }); toast('This page follows the layout of all pages of ' + kind + ' again.'); }
        draw(); return;
      }
      const b = e.target.closest('[data-to]');
      if (b) { for (const o of b.parentNode.children) o.setAttribute('aria-pressed', String(o === b)); save(read()); draw(); return; }
      const all = e.target.closest('[data-lyall]');
      if (all) { for (const o of $('sheet').querySelectorAll('[data-lyq]')) o.setAttribute('aria-pressed', String(o.dataset.to === all.dataset.lyall)); save(read()); draw(); return; }
      if (e.target.closest('[data-ly="reset"]')) { save(scope === 'own' ? { order: [], side: [], pside: [] } : null); draw(); }
    });
    // drag a row by its handle (mouse or finger), or move it with the arrow keys
    sh.addEventListener('pointerdown', e => {
      const g = e.target.closest('.lygrip'); if (!g || e.button > 0) return;
      e.preventDefault();
      const row = g.closest('.lyrow'), list = row.parentNode, before0 = read().order.join();
      row.classList.add('lydrag'); // the whole page listens: moving the row would end a capture on the handle
      const move = ev => {
        let to = null;
        for (const r of list.children) { if (r === row) continue; const bx = r.getBoundingClientRect(); if (ev.clientY < bx.top + bx.height / 2) { to = r; break; } }
        if (to !== row.nextElementSibling && !(to === null && list.lastElementChild === row)) list.insertBefore(row, to);
      };
      const up = () => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
        row.classList.remove('lydrag');
        if (read().order.join() !== before0) save(read());
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    });
    sh.addEventListener('keydown', e => {
      const g = e.target.closest('.lygrip'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const row = g.closest('.lyrow'), sib = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling; if (!sib) return;
      if (e.key === 'ArrowUp') sib.before(row); else sib.after(row);
      g.focus(); save(read());
    });
  });
}

function pageSections(x) {
  const out = [], n = now(), tt = taskTime(), closed = ui.pgc || (ui.pgc = {});
  // every part folds (remembered on this device for every page); drag the rows of a part to put them in order
  const sec = (key, title, count, tools, body) => {
    const shut = !!closed[key];
    out.push([key, '<section class="pgsec' + (shut ? ' shut' : '') + '"><div class="pgsh"><button type="button" class="pgst" data-pg="sec" data-sec="' + key + '" aria-expanded="' + !shut + '">' + chevSVG +
      '<h2>' + title + (count != null ? ' <span>' + count + '</span>' : '') + '</h2></button>' + (tools || '') + '</div>' + (shut ? '' : '<div class="pgsb">' + body + '</div>') + '</section>']);
  };
  const list = (key, rows, all) => { if (all) LISTS['pgl-' + key] = all; else delete LISTS['pgl-' + key]; return '<div class="pgl" id="pgl-' + key + '">' + rows + '</div>'; };
  const sesRows = l => l.sort((a, b) => b.s - a.s).slice(0, 8).map(r => '<button type="button" class="pgses" data-pg="ses" data-id="' + esc(r.id) + '"><span>' + esc(shortDay(r.s)) + ' · ' + esc(hm(r.s)) + '–' + esc(hm(r.e)) + '</span><b>' + T.fmtDur(r.e - r.s) + '</b>' +
    (r.c ? '<small>' + esc(r.c.slice(0, 120)) + '</small>' : '') + '</button>').join('');
  const notesPart = key => { // the notes whose parent is this page
    const notesAll = () => { const l = [...S.notes.values()].filter(y => linksOf(y).includes(x.id)).sort((a, b) => b.updated - a.updated); return ownOrder(l, key, l); };
    const notes = notesAll();
    sec('notes', 'Notes', notes.length, '<button type="button" class="btn sm" data-pg="addnote">' + plusSVG + ' New note</button>', notes.length ? list('notes', notes.map(y => '<button type="button" class="nlink pgnote" data-pg="note" data-id="' + esc(y.id) + '" data-k="o" data-p="' + esc(key) + '" data-d="0"><b>' + esc(y.title || 'Untitled note') + '</b><small>' + esc(T.notePreview(y.body, 90)) + '</small></button>').join(''), notesAll) : '<p class="pgnone">No notes here yet.</p>');
  };
  const links = () => {
    const bl = backlinks(x); if (!bl.length) return;
    sec('links', 'Linked from', bl.reduce((s, g) => s + g.items.length, 0), '', bl.map(g => '<div class="pgblh">' + esc(g.label) + '</div>' + g.items.map(y =>
      '<button type="button" class="pgopen pgbl" data-pg="bl" data-id="' + esc(y.id) + '">' + itemIco(y, true) + '<span><b>' + esc(itemName(y)) + '</b></span></button>').join('')).join(''));
  };
  if (isEntry(x)) { links(); return out; }
  if (!isTaskItem(x)) {
    const kids = kidsMap(), inside = (kids.get(x.id) || []).filter(y => !y.arch);
    const run = new Set(runList().filter(t => !t.k).map(t => t.a));
    const week = totalsOnce(liveSessions(), T.weekStart(n), n + 1);
    sec('inside', 'Children', inside.length, '<button type="button" class="btn sm" data-pg="addin">' + plusSVG + ' Add</button>', inside.length ? list('inside', inside.map(c => '<div class="pgitem" data-id="' + esc(c.id) + '" data-k="n" data-p="' + esc(x.id) + '" data-d="0"><button type="button" class="pgopen" data-pg="open" data-id="' + esc(c.id) + '">' + ico(c, true) +
      '<span><b>' + esc(c.name) + listNo(c) + '</b><small>' + (isProject(c) ? 'Project' : isGroup(c) ? 'Category' : 'Activity') + (week.get(c.id) ? ' · ' + T.fmtDur(week.get(c.id)) + ' this week' : '') + '</small></span></button>' +
      (isGroup(c) ? '' : '<button type="button" class="btn sm ' + (run.has(c.id) ? 'hot' : '') + '" data-pg="actgo" data-id="' + esc(c.id) + '">' + (run.has(c.id) ? '■ Stop' : '▶ Start') + '</button>') + '</div>').join('')) : '<p class="pgnone">No children yet.</p>');
    const ids = new Set([x.id, ...T.descendants(x.id, kids)]), key = '@' + x.id;
    const openAll = () => { const l = [...S.tasks.values()].filter(t => actsOf(t).some(y => ids.has(y))).sort(byKey('')); return ownOrder(l, key, l); };
    const open = openAll();
    sec('tasks', 'Tasks', open.length, '', '<input type="text" class="pgadd" data-pg="addtask" placeholder="+ Add a task, then press Enter" aria-label="Add a task">' + list('tasks', open.map(t => taskRow(t, 0, tt, false, true, key)).join(''), openAll));
    notesPart(key);
    links();
    const recs = [...S.sessions.values()].filter(r => sesActs(r).some(y => ids.has(y)));
    sec('time', 'Recent time', null, recs.length ? '<button type="button" class="btn sm" data-pg="records">See all in Records</button>' : '', recs.length ? sesRows(recs) : '<p class="pgnone">No time recorded yet.</p>');
  } else {
    const subs = (taskKids().get(x.id) || []);
    const doneSubs = [...S.done.values()].filter(t => parentsOf(t).includes(x.id));
    sec('subs', 'Subtasks', subs.length + (doneSubs.length ? ' + ' + doneSubs.length + ' done' : ''), '', '<input type="text" class="pgadd" data-pg="addsub" placeholder="+ Add a subtask, then press Enter" aria-label="Add a subtask">' +
      list('subs', subs.map(t => taskRow(t, 0, tt, false, true, x.id)).join('')) + doneSubs.map(t => '<button type="button" class="pgdone" data-pg="open" data-id="' + esc(t.id) + '">✓ ' + esc(t.title) + '</button>').join(''));
    notesPart('@' + x.id);
    links();
    const recs = [...S.sessions.values()].filter(r => r.k === x.id);
    if (recs.length || x.timed) sec('recs', 'Time records', recs.length, '', recs.length ? sesRows(recs) : '<p class="pgnone">No time recorded yet.</p>');
  }
  return out;
}
function drawPage() {
  const box = $('pg'), x = pageItem(pg.id);
  if (!x) {
    pg.built = null; pg.ed = null;
    $('pgCrumbs').innerHTML = ''; $('pgDup').hidden = true;
    box.innerHTML = '<div class="pgw"><p class="empty">This page doesn’t exist any more.</p><p style="text-align:center"><button type="button" class="btn" data-pg="home">Go back</button></p></div>';
    return;
  }
  const task = isTaskItem(x);
  $('pgDup').hidden = !task;
  if (pg.built !== x.id) buildPage(x);
  const name = rawName(x), ti = $('pgTitle');
  if (document.activeElement !== ti && !pg.titleT && ti.value !== name) { ti.value = name; fitTitle(); }
  const body = (task ? x.note : x.body) || '';
  if (!pg.saveT && body !== pg.body && !$('pgEd').contains(document.activeElement)) mountEditor(body);
  $('pgIco').innerHTML = task ? '<button type="button" class="pgtick' + (S.done.has(x.id) ? ' on' : '') + '" data-pg="tick" aria-pressed="' + S.done.has(x.id) + '" aria-label="' + (S.done.has(x.id) ? 'Done. Tap to put it back in your open tasks' : 'Mark as done') + '">' + checkSVG + '</button>'
    : isEntry(x) ? '<button type="button" class="pgicon" data-pg="eicon" title="Change the icon" aria-label="Change the icon">' + itemIco(x) + '</button>'
    : '<button type="button" class="pgicon" data-pg="look" title="Change the icon and colour" aria-label="Change the icon and colour">' + ico(x) + '</button>';
  const E = pg.el, fa = document.activeElement, inProps = fa && (E.props.contains(fa) || E.propsS.contains(fa));
  const typing = inProps && fa.matches('input:not([type=checkbox]), textarea, select');
  if (!typing && !document.querySelector('.dtp')) {
    const was = inProps && fa.dataset ? fa.dataset.pg || fa.id : null, wasId = fa && fa.dataset ? fa.dataset.id || '' : '';
    const L = pageLay(x), pside = psideOf(L), t = document.createElement('template');
    t.innerHTML = pageProps(x);
    E.propsS.replaceChildren(...[...t.content.querySelectorAll('.pgprop[data-pk]')].filter(r => pside.has(r.dataset.pk)));
    if (E.propsS.childElementCount && !t.content.querySelector('.pgprop[data-pk]')) E.propsS.append(...t.content.children);
    E.props.replaceChildren(t.content);
    if (task) { planWire($('pg'), 'pgPs', 'Planned start', () => pageDates()); planWire($('pg'), 'pgPe', 'Due', () => pageDates()); }
    if (was) { const el = [...$('pg').querySelectorAll('.pgprops [data-pg], .pgprops [id]')].find(e => (e.dataset.pg || e.id) === was && (e.dataset.id || '') === wasId); if (el) el.focus({ preventScroll: true }); }
  }
  const y = window.scrollY, act = document.activeElement;
  const keep = act && act.matches && act.matches('.pgpart .pgadd') ? { k: act.dataset.pg, v: act.value, a: act.selectionStart, b: act.selectionEnd } : null;
  const parts = pageSections(x);
  for (const k of Object.keys(pg.parts)) if (!parts.some(p => p[0] === k)) { pg.parts[k].remove(); delete pg.parts[k]; }
  for (const [k, h] of parts) { const b = pg.parts[k] || (pg.parts[k] = document.createElement('div')); b.className = 'pgpart'; b.dataset.part = k; b.innerHTML = h; }
  placePage(x, parts);
  if (keep) { const el = $('pg').querySelector('.pgpart .pgadd[data-pg="' + keep.k + '"]'); if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.a, keep.b); } catch (e) { /* ignore */ } } }
  if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  $('pgCrumbs').innerHTML = pageCrumbs(x);
  document.title = (name || 'Untitled') + ' · Time tree';
}
function pageDates() {
  const q = s => $('pg').querySelector(s);
  const ps = q('#pgPs').value, pe = q('#pgPe').value;
  pageSave({ ps, pe, pst: ps ? q('#pgPsT').dataset.hm : '', pet: pe ? q('#pgPeT').dataset.hm : '' });
}
function taskMenu(id) {
  const t = pageItem(id); if (!t) return;
  const open = S.tasks.has(id), items = [];
  if (open) items.push(['Mark as done', () => tick(id)]); else items.push(['Put back in open tasks', () => { untick(id); toast('Back in your open tasks.'); }]);
  if (open && t.timed) items.push([runList().some(r => r.k === id) ? 'Stop the timer' : 'Start the timer', () => toggleTaskTimer(id)]);
  if (open) items.push(['Add a subtask', () => newTask({ parents: [id], parent: id, acts: actsOf(t), a: t.a, timed: t.timed })]);
  if (open) items.push(['Add to a sprint', () => spAddItem(id)]);
  items.push(['Duplicate', () => askCopyTask(id)]);
  if (open) items.push(['Edit in a window', () => editTask(id)]);
  items.push(['Delete', () => {
    if (!open) { confirmSheet('Delete “' + t.title + '”?', 'It’s a finished task; it goes to the Trash. Time tracked on it stays in your history.', [{ label: 'Delete', cls: 'warn', fn: () => deleteDone(id) }]); return; }
    const n = T.descendants(id, taskKids()).size;
    confirmSheet('Delete “' + t.title + '”?', (n ? 'Its ' + plural(n, 'subtask') + ' go with it. ' : '') + 'It goes to the Trash; time already tracked on it stays in your history.', [{ label: 'Delete', cls: 'warn', fn: () => trashToast(deleteTask(id), '“' + t.title + '” moved to the Trash.') }]);
  }, 'warn']);
  if (t.ps || t.pe) items.splice(Math.max(1, items.length - 1), 0, [t.ps && t.pe ? 'Clear its dates' : t.pe ? 'Clear the due date' : 'Clear the planned start', () => {
    const y = anyItem(id); if (!y) return;
    const was = { ps: y.ps || '', pe: y.pe || '', pst: y.pst || '', pet: y.pet || '' };
    putAny(y, { ps: '', pe: '', pst: '', pet: '' }); clearedToast(y, was, was.ps && was.pe ? 'dates' : was.pe ? 'due date' : 'planned start');
  }]);
  menuSheet(t.title, items);
}
function pagePick(kind) {
  const x = pageItem(pg.id); if (!x) return;
  const task = isTaskItem(x);
  const back = () => render();
  if (kind === 'pars') {
    const ex = new Set([x.id, ...T.descendants(x.id, kidsMap())]);
    const values = parentsOf(x).filter(y => S.nodes.has(y) && !ex.has(y));
    openPicker({ title: 'Where it goes', types: isGroup(x) ? ['category', 'project'] : ['category', 'project', 'activity'], exclude: ex, values, back,
      onChange: () => { const y = pageItem(pg.id); if (y) pageSave(withParents(y, values)); } });
  } else if (kind === 'acts') {
    const values = actsOf(x).filter(y => S.nodes.has(y));
    openPicker({ title: 'Parent activity', types: ['activity', 'project', 'category'], values, back,
      onChange: () => { const y = pageItem(pg.id); if (y) pageSave(withActs(y, values)); } });
  } else if (kind === 'tpars') {
    const ex = new Set([x.id, ...T.descendants(x.id, taskKids())]);
    const values = parentsOf(x).filter(y => S.tasks.has(y) && !ex.has(y));
    openPicker({ title: 'Parent task', types: ['task'], exclude: ex, values, back,
      onChange: () => { const y = pageItem(pg.id); if (y) pageSave(withParents(y, values)); } });
  }
  void task;
}
$('pgTop').addEventListener('click', e => {
  const b = e.target.closest('[data-pg]'); if (!b) return;
  const d = b.dataset.pg;
  if (d === 'home' || d === 'back') pageBack();
  else if (d === 'open') { pageFlush(); openPage(b.dataset.id); }
  else if (d === 'dup') { pageFlush(); askCopyTask(pg.id); }
  else if (d === 'panelbtn') pagePanelButton();
  else if (d === 'menu') { const x = pageItem(pg.id); if (x) { menuFirst = [['Customize page', () => customizePage()]]; try { if (isTaskItem(x)) taskMenu(x.id); else if (isEntry(x)) entryMenu(x.id); else nodeMenu(x.id); } finally { menuFirst = null; } } }
  else if (d === 'opendb') { const x = pageItem(pg.id); if (x) { pageFlush(); openDb(dbIdOf(x)); } }
});
function entryMenu(id) {
  const e = S.entries.get(id); if (!e) return;
  if (e.tpl) {
    const d = dbDef(e.db), def = d && d.defTpl === id;
    menuSheet(e.title || 'Untitled template', [[def ? 'Stop being the default' : 'Make it the default template', () => saveDb(e.db, { defTpl: def ? '' : id })],
      ['New entry from this template', () => { const n = newEntry(e.db, '', { tpl: id }); openPage(n.id); }],
      ['Duplicate', () => { const c = copyEntry(e, { title: copyName(e.title || 'Template') }); toast('Duplicated.', 'Undo', () => Store.delEntry(c.id)); }],
      ['Open the database', () => openDb(e.db)],
      ['Delete the template', () => { const tid = toTrash('template', e.title || 'Untitled template', [['entries', e]]); Store.delEntry(id); if (def) saveDb(e.db, { defTpl: '' }); pageBack(); trashToast(tid, 'Template moved to the Trash.'); }, 'warn']]);
    return;
  }
  menuSheet(e.title || 'Untitled', [
    ['Duplicate', () => { const c = T.entry({ ...e, id: T.uid('e'), title: copyName(e.title || 'Untitled'), created: now(), updated: now(), ord: { ...(e.ord || {}), '#db': okey(e, '#db') + 0.5 } }); Store.putEntry(c); toast('Duplicated: “' + c.title + '”.', 'Undo', () => Store.delEntry(c.id)); }],
    ['Open the database', () => openDb(e.db)],
    ['Delete', () => confirmSheet('Delete “' + (e.title || 'Untitled') + '”?', 'It goes to the Trash with its page.', [{ label: 'Delete', cls: 'warn', fn: () => { const tid = toTrash('entry', e.title || 'Untitled', [['entries', e]]); Store.delEntry(id); trashToast(tid, 'Moved to the Trash.'); } }]), 'warn']]);
}
dragWire($('pg')); dragWire($('dbv'));
$('pg').addEventListener('click', e => {
  const t = e.target.closest('[data-do]');
  if (t && !t.closest('.sheet')) { // task rows on the page
    const d = t.dataset.do, id = t.dataset.id;
    if (d === 'tick') tick(id); else if (d === 'play') toggleTaskTimer(id); else if (d === 'tmenu') taskMenu(id); else if (d === 'task') { pageFlush(); openPage(id); }
    return;
  }
  const op = e.target.closest('[data-open]');
  if (op) { pageFlush(); openItem(anyItem(op.dataset.open)); return; }
  if (e.target.closest('a.dburl')) return;
  const b = e.target.closest('[data-pg]'); if (!b || b.matches('input')) return;
  const x = pageItem(pg.id); if (!x) { if (b.dataset.pg === 'home') pageBack(); return; }
  if (b.dataset.pg === 'cell') { if (!b.classList.contains('editing')) { const db = dbIdOf(x); editCell(x, findProp(db, b.dataset.pid), db, b); } return; }
  if (b.dataset.pg === 'sec') { const k = b.dataset.sec; ui.pgc = ui.pgc || {}; if (ui.pgc[k]) delete ui.pgc[k]; else ui.pgc[k] = true; saveUI(); render(); return; }
  if (b.dataset.pg === 'pmenu') { propMenu(dbIdOf(x), b.dataset.pid); return; }
  if (b.dataset.pg === 'panel') { ui.pgPanelShut = !ui.pgPanelShut; saveUI(); render(); return; }
  if (b.dataset.pg === 'moreprops') { ui.pgMore = !ui.pgMore; render(); return; }
  if (b.dataset.pg === 'addprop') { propEditor(dbIdOf(x), null); return; }
  if (b.dataset.pg === 'opendb') { pageFlush(); openDb(dbIdOf(x)); return; }
  if (b.dataset.pg === 'bl') { pageFlush(); openItem(anyItem(b.dataset.id)); return; }
  if (b.dataset.pg === 'eicon') { pickIcon(x.icon, (dbDef(x.db) || {}).color).then(r => { if (r) pageSave({ icon: r.icon || '' }); }); return; }
  const d = b.dataset.pg, id = b.dataset.id;
  if (d === 'home') pageBack();
  else if (d === 'open') { pageFlush(); openPage(id); }
  else if (d === 'look') editNode(x.id);
  else if (d === 'tick') { if (S.tasks.has(x.id)) tick(x.id); else { untick(x.id); toast('Back in your open tasks.'); } }
  else if (d === 'nature') { if ((b.dataset.v === 'project') !== isProject(x)) pageSave({ nature: b.dataset.v, started: b.dataset.v === 'project' && !x.started ? todayStr() : x.started }); }
  else if (d === 'pars' || d === 'acts' || d === 'tpars') pagePick(d);
  else if (d === 'parent') parentPicker(x, () => render());
  else if (d === 'rmparent') pageSave(withParentIds(x, parentIds(x).filter(y => y !== id)));
  else if (d === 'rmpar') pageSave(withParents(x, parentsOf(x).filter(y => y !== id)));
  else if (d === 'rmact') pageSave(withActs(x, actsOf(x).filter(y => y !== id)));
  else if (d === 'finish') pageSave({ finished: x.finished ? null : now() });
  else if (d === 'timer') toggleActivity(x.id);
  else if (d === 'ttimer') toggleTaskTimer(x.id);
  else if (d === 'actgo') toggleActivity(id);
  else if (d === 'clearprop') {
    const p = findProp(dbIdOf(x), id), was = (x.props || {})[id]; if (!p) return;
    setProp(x, id, null); toast('“' + p.name + '” cleared.', 'Undo', () => { const y = anyItem(x.id); if (y) setProp(y, id, was); });
  }
  else if (d === 'unarch') pageSave({ arch: false });
  else if (d === 'donetime') doneSheet(x.id);
  else if (d === 'addin') chooseNew(x.id);
  else if (d === 'addnote') openNote(null, { link: x.id });
  else if (d === 'note') openNote(id);
  else if (d === 'ses') editSession(id);
  else if (d === 'records') { ui.hAct = x.id; ui.hDays = 14; saveUI(); location.hash = '#history'; }
});
$('pg').addEventListener('change', e => {
  const el = e.target, x = pageItem(pg.id); if (!x) return;
  if (el.matches('.pgdate')) {
    const ps = el.dataset.pg === 'ps' ? el.value : x.ps, pe = el.dataset.pg === 'pe' ? el.value : x.pe;
    if (ps && pe && pe < ps) { toast('The planned end is before the start.'); el.value = (el.dataset.pg === 'ps' ? x.ps : x.pe) || ''; dclSync(el); return; }
    pageSave({ ps, pe }); el.blur();
  } else if (el.matches('[data-pg=timed]')) { pageSave({ timed: el.checked }); if (freshTask && freshTask.id === x.id) { ui.qTimed = el.checked; saveUI(); } } // the next new task starts like this one
  else if (el.matches('#pgPs, #pgPe')) { pageDates(); el.blur(); }
});
$('pg').addEventListener('keydown', e => {
  const el = e.target;
  if (el.matches && el.matches('.pgcell[data-pg=cell]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); return; }
  if (!el.matches('.pgadd') || e.key !== 'Enter') return;
  e.preventDefault();
  const v = el.value.trim(), x = pageItem(pg.id); if (!v || !x) return;
  if (el.dataset.pg === 'addtask') addTask(withActs({ title: v, timed: !!ui.qTimed }, [x.id]));
  else if (S.tasks.has(x.id)) addTask(withParents(withActs({ title: v, timed: x.timed }, actsOf(x)), [x.id]));
  el.value = '';
  requestAnimationFrame(() => { const n = $('pg').querySelector('.pgadd[data-pg="' + el.dataset.pg + '"]'); if (n) n.focus(); });
});
addEventListener('beforeunload', pageFlush);
addEventListener('pagehide', pageFlush);

/* ---------- drawing ---------- */
let rq = 0;
function render() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; draw(); }); }
Store.on(render);
Store.on(() => { if (S.ready) try { applyLook(); } catch (e) { /* still starting */ } });
function draw() {
  if (drag) return; // dragEnd draws
  drawSync();
  if (ui.view === 'track') { drawNow(); drawTree(); drawToday(); }
  else if (ui.view === 'groups') drawGroups();
  else if (ui.view === 'tasks') drawTasks();
  else if (ui.view === 'notes') drawNotes();
  else if (ui.view === 'sprint') drawSprint();
  else if (ui.view === 'history') drawHist();
  else if (ui.view === 'totals') drawTotals();
  else if (ui.view === 'completed') drawCompleted();
  else if (ui.view === 'trash') drawTrash();
  else if (ui.view === 'page') { drawPage(); if (document.body.classList.contains('peek') && dbState.id) drawDb(); }
  else if (ui.view === 'dbs') drawDbs();
  else if (ui.view === 'db') drawDb();
  else drawData();
  if ($('nProps')) drawNProps();
  if (refocus) {
    const r = refocus; refocus = null;
    const el = [...document.querySelectorAll('#' + r.box + ' > [data-id]')].find(x => x.dataset.id === r.id && x.dataset.p === r.p);
    if (el) (el.querySelector('.hit,.tb') || el).focus();
  }
  if (detailsId && !$('modal').hidden) {
    if (!S.nodes.has(detailsId)) closeSheet();
    else { const sh = $('sheet'); const y = sh.scrollTop; sh.innerHTML = detailsHTML(detailsId); sh.scrollTop = y; }
  }
}

function drawSync() {
  const el = $('sync');
  const set = (t, c) => { if (el.textContent !== t) el.textContent = t; el.className = 'sync ' + (c || ''); };
  if (!S.ready) return set('Loading…');
  if (S.sync === 'local') return set('Saved on this device');
  if (S.sync === 'synced') return set('Synced', 'ok');
  if (S.sync === 'pending') return set('Saved · syncs soon', 'saving');
  if (S.sync === 'saving') return set('Syncing…', 'saving');
  if (S.sync === 'offline') return set('Offline · syncs later', 'off');
  return set('Sync problem · see Data', 'off');
}

function drawNow() {
  const box = $('now');
  const list = runList();
  const ids = new Set(list.map(t => t.id));
  for (const el of [...box.querySelectorAll('.run')]) if (!ids.has(el.dataset.id)) el.remove();
  let idle = box.querySelector('.idle');
  if (!list.length) {
    if (!idle) { idle = document.createElement('div'); idle.className = 'idle'; box.append(idle); }
    idle.textContent = !S.ready ? 'Loading your data…' : S.nodes.size ? 'Nothing is running. Tap an activity to start its timer, or start a task from Tasks.'
      : 'Start by adding a group or an activity, or bring in your Simple Time Tracker backup from the Data tab.';
    return;
  }
  if (idle) idle.remove();
  for (const raw of list) {
    const t = runView(raw);
    let el = [...box.querySelectorAll('.run')].find(x => x.dataset.id === t.id);
    if (!el) {
      el = document.createElement('div'); el.className = 'run'; el.dataset.id = t.id;
      el.innerHTML = '<span class="ri"></span><span class="rp"></span><button type="button" class="rs" data-do="start"></button><span class="rt"></span>' +
        '<div class="rf"><textarea class="rc" rows="2" placeholder="Add a comment" aria-label="Comment"></textarea><div class="rtags"></div></div>' +
        '<div class="rbt"><button type="button" class="btn hot stop" data-do="stop">Stop</button><button type="button" class="btn sm rx" data-do="cancel" title="Stop without saving any time">Cancel</button></div>';
      box.append(el);
    }
    const a = S.nodes.get(t.a), k = t.k ? (S.tasks.get(t.k) || S.done.get(t.k)) : null;
    el.style.setProperty('--c', T.safeColor(a && a.color));
    el.querySelector('.ri').innerHTML = ico(a || { name: k ? k.title : '?' });
    el.querySelector('.rp').innerHTML = k ? esc(k.title) + '<small>' + esc(path(t.a).join(' › ')) + '</small>' : esc(path(t.a).join(' › '));
    el.querySelector('.rs').textContent = 'Started at ' + hm(t.s) + (T.dayStart(t.s) !== T.dayStart(now()) ? ' on ' + new Date(t.s).toLocaleDateString() : '') + ' · change';
    const c = el.querySelector('.rc'); if (document.activeElement !== c && c.value !== (t.c || '')) c.value = t.c || '';
    el.querySelector('.rtags').innerHTML = tagChips(t.t) + '<button type="button" class="btn sm" data-do="tags">' + ((t.t || []).length ? 'Change tags' : 'Add tags') + '</button>';
    el.querySelector('.rt').textContent = T.fmtClock(now() - t.s);
  }
}

const liveSessions = () => [...S.sessions.values(), ...runList().map(x => ({ a: x.a, s: x.s, e: Math.max(now(), x.s) }))];

// Is a node hidden because it, or a group it's in, is archived or a finished project?
function hiddenBy(a, seen) {
  if (!a) return false;
  seen = seen || new Set();
  if (seen.has(a.id)) return false;
  seen.add(a.id);
  if (a.arch && !ui.arch) return true;
  if (isProject(a) && a.finished && !ui.fin) return true;
  const ps = parentsOf(a).map(x => S.nodes.get(x)).filter(Boolean);
  return ps.length > 0 && ps.every(p => hiddenBy(p, new Set(seen)));
}
function activityRow(a, d, ch, open, tot, runAct, runUp, openTasks, sub0, p) {
  const on = runAct.has(a.id), inside = !on && runUp.has(a.id) && !open, sel = ui.asel;
  const tt = tot.get(a.id) || 0;
  const sub = sub0 ? [sub0] : [];
  if (a.ps || a.pe) sub.push('Planned ' + (a.ps ? T.fmtDate(a.ps) : '…') + ' → ' + (a.pe ? T.fmtDate(a.pe) : '…'));
  if (openTasks.get(a.id)) sub.push(plural(openTasks.get(a.id), 'task'));
  return '<div class="node' + (on ? ' on' : '') + (a.arch ? ' arch' : '') + '" data-id="' + esc(a.id) + '"' + (p !== undefined ? ' data-k="n" data-p="' + esc(p) + '" data-d="' + d + '"' : '') + ' style="--d:' + Math.min(d, 8) + '">' +
    (ch ? '<button type="button" class="chev" data-act="chev" aria-expanded="' + open + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + esc(a.name) + '">' + chevSVG + '</button>' : '<span class="sp"></span>') +
    (sel ? '<button type="button" class="hit" data-act="asel" aria-pressed="' + sel.has(a.id) + '"><span class="box"></span>' + ico(a)
      : '<button type="button" class="hit" data-act="go" title="' + (on ? 'Stop the timer' : 'Start the timer') + '">' + ico(a)) +
    '<span class="nm">' + (on || inside ? '<span class="dot" title="' + (on ? 'Running' : 'One of its tasks is running') + '"></span>' : '') + esc(a.name) + listNo(a) +
    (sub.length ? '<small>' + esc(sub.join(' · ')) + '</small>' : '') + '</span>' +
    '<span class="td">' + (tt ? T.fmtDur(tt) : '') + '</span></button>' +
    '<button type="button" class="more" data-act="menu" aria-label="Options for ' + esc(a.name) + '">' + dotsSVG + '</button></div>';
}
// Activities tab: one list of every activity, each once, with the groups it is in on a small line under it.
// Tap one to start or stop its timer; drag one to change the order of this list.
function drawTree() {
  const box = $('tree');
  if (!S.ready) { box.innerHTML = ''; return; }
  const tot = totalsOnce(liveSessions(), T.dayStart(now()), now() + 1);
  const q = pkNorm($('find').value.trim());
  const runAct = new Set(runList().filter(t => !t.k).map(t => t.a));
  const runUp = new Set();
  for (const t of runList()) if (t.k) for (const id of sesActs(t)) runUp.add(id);
  const openTasks = new Map(); for (const k of S.tasks.values()) for (const x of actsOf(k)) openTasks.set(x, (openTasks.get(x) || 0) + 1);
  const where = a => parentsOf(a).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ');
  const srt = srtRules('track').length > 0; srtBtn('track');
  const list = srtList('track', actList().filter(a => !hiddenBy(a) && (!q || pkNorm(a.name + ' ' + where(a)).includes(q))));
  box.innerHTML = list.length ? list.map(a => activityRow(a, 0, 0, false, tot, runAct, runUp, openTasks, where(a), srt ? undefined : '#act')).join('')
    : '<p class="empty">' + (q ? 'No activity matches “' + esc($('find').value.trim()) + '”.' : 'No activities yet. Use “Add an activity”. You can sort them into categories and projects from the Groups tab.') + '</p>';
  drawSelBar('a');
}

/* ---------- selecting several activities or tasks ---------- */
// kind 'a': activities (Activities tab), 'k': open tasks (Tasks tab)
const SELS = {
  a: { key: 'asel', bar: 'aBar', btn: 'aSelBtn', help: 'aSelHelp', view: 'v-track', rows: () => [...document.querySelectorAll('#tree .node[data-id]')].map(x => x.dataset.id), has: id => S.nodes.has(id), word: ['activity', 'activities'] },
  n: { key: 'nsel', bar: 'nBar', btn: 'nSelBtn', help: 'nSelHelp', view: 'v-notes', rows: () => [...document.querySelectorAll('#nlist .ncard[data-note]')].map(x => x.dataset.note), has: id => S.notes.has(id), word: ['note', 'notes'] },
  k: { key: 'ksel', bar: 'kBar', btn: 'kSelBtn', help: 'kSelHelp', view: 'v-tasks', rows: () => [...document.querySelectorAll('#tlist .task[data-id]')].map(x => x.dataset.id), has: id => S.tasks.has(id), word: ['task', 'tasks'] }
};
function drawSelBar(k) {
  const c = SELS[k], sel = ui[c.key];
  if (sel) for (const id of [...sel]) if (!c.has(id)) sel.delete(id);
  $(c.view).classList.toggle(k + 'selmode', !!sel);
  $(c.btn).hidden = !!sel; $(c.help).hidden = !sel;
  const bar = $(c.bar); bar.hidden = !sel;
  if (!sel) return;
  const n = sel.size, off = n ? '' : ' disabled';
  let h = '<b>' + (n ? plural(n, c.word[0], c.word[1]) + ' selected' : 'None selected') + '</b>' +
    '<button type="button" class="btn sm" data-sb="all">Select all</button><button type="button" class="btn sm" data-sb="none"' + off + '>Deselect all</button>';
  if (k === 'a') {
    const allArch = n && [...sel].every(id => (S.nodes.get(id) || {}).arch);
    h += '<button type="button" class="btn sm" data-sb="move"' + off + '>Move to…</button><button type="button" class="btn sm" data-sb="copy"' + off + '>Duplicate</button>' +
      '<button type="button" class="btn sm" data-sb="arch"' + off + '>' + (allArch ? 'Unarchive' : 'Archive') + '</button>';
  } else if (k === 'n') {
    h += '<button type="button" class="btn sm" data-sb="parent"' + off + '>Parent…</button><button type="button" class="btn sm" data-sb="copy"' + off + '>Duplicate</button>';
  } else {
    h += '<button type="button" class="btn sm" data-sb="tick"' + off + '>Mark as done</button><button type="button" class="btn sm" data-sb="move"' + off + '>Move to…</button><button type="button" class="btn sm" data-sb="copy"' + off + '>Duplicate</button>' +
      '<button type="button" class="btn sm" data-sb="dates"' + off + '>Dates</button>';
  }
  h += '<button type="button" class="btn sm warn" data-sb="del"' + off + '>Delete</button><button type="button" class="btn sm pri" data-sb="close">Close</button>';
  if (bar.dataset.sig !== h) { bar.innerHTML = h; bar.dataset.sig = h; }
}
function toggleSel2(k, id, range) {
  const c = SELS[k], sel = ui[c.key]; if (!sel) return;
  const lk = k + 'Last';
  if (range && ui[lk] && ui[lk] !== id) {
    const ids = c.rows(), a = ids.indexOf(ui[lk]), b = ids.indexOf(id);
    if (a >= 0 && b >= 0) { for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) sel.add(x); ui[lk] = id; render(); return; }
  }
  if (sel.has(id)) sel.delete(id); else sel.add(id);
  ui[lk] = id; render();
}
function selBarClick(k, e) {
  const b = e.target.closest('[data-sb]'); if (!b || b.disabled) return;
  const c = SELS[k], sel = ui[c.key], w = b.dataset.sb;
  if (w === 'all') { for (const id of c.rows()) sel.add(id); render(); }
  else if (w === 'none') { sel.clear(); render(); }
  else if (w === 'close') { ui[c.key] = null; render(); }
  else if (k === 'a') bulkActs(w);
  else if (k === 'n') bulkNotes(w);
  else bulkTasks(w);
}
// several notes at once (2.23): a parent for all of them, copies, or the Trash
function bulkNotes(w) {
  const list = [...ui.nsel].map(id => S.notes.get(id)).filter(Boolean); if (!list.length || !guard()) return;
  const n = list.length, what = plural(n, 'note');
  if (w === 'copy') {
    const made = [];
    for (const x of list) { const c = { ...x, id: T.uid('n'), title: copyName(x.title || 'Untitled note'), created: now(), updated: now() }; delete c.no; Store.putNote(c); made.push(c.id); }
    ui.nsel.clear();
    toast('Duplicated ' + what + '.', 'Undo', () => { for (const id of made) Store.delNote(id); toast('The copies are gone.'); });
  } else if (w === 'parent') {
    const before = list.map(x => ({ ...x })), values = parentIds(list[0]).filter(id => list.every(x => parentIds(x).includes(id)));
    let changed = false;
    openPicker({ title: 'Parent of ' + what, ...parentChoice(list[0]), values,
      onChange: () => { changed = true; for (const x of list) { const y = S.notes.get(x.id); if (y) Store.putNote({ ...withParentIds(y, values), updated: now() }); } },
      back: () => { render(); if (changed) toast('Parent set for ' + what + '.', 'Undo', () => { for (const x of before) Store.putNote(x); toast('Undone.'); }); } });
  } else if (w === 'del') {
    confirmSheet('Delete ' + what + '?', 'They go to the Trash, where you can restore them.', [{ label: 'Delete', cls: 'warn', fn: () => {
      const tid = toTrash(n > 1 ? 'notes' : 'note', n > 1 ? list.map(x => x.title || 'Untitled note').slice(0, 4).join(', ') + (n > 4 ? '…' : '') + ' (' + what + ')' : (list[0].title || 'Untitled note'), list.map(x => ['notes', x]));
      for (const x of list) Store.delNote(x.id);
      ui.nsel.clear();
      trashToast(tid, what + ' moved to the Trash.');
    } }]);
  }
}
function bulkActs(w) {
  const list = [...ui.asel].map(id => S.nodes.get(id)).filter(Boolean); if (!list.length) return;
  const ids = new Set(list.map(a => a.id));
  const n = list.length, what = plural(n, 'activity', 'activities');
  if (w === 'copy') { // each one, just itself, right after the original
    const made = []; for (const a of list) { const c = copyNode(a.id, false); if (c) made.push(c); }
    ui.asel.clear();
    copyDone('Duplicated ' + what + '.', made, []);
  } else if (w === 'arch') {
    const to = !list.every(a => a.arch), before = list.map(a => ({ ...a }));
    for (const a of list) putNode({ ...a, arch: to });
    toast(what + (to ? ' archived.' : ' unarchived.'), 'Undo', () => { for (const a of before) putNode(a); toast('Undone.'); });
  } else if (w === 'move') {
    const bad = new Set(); for (const a of list) { bad.add(a.id); for (const d of T.descendants(a.id, kidsMap())) bad.add(d); }
    openSheet('<h3 id="sheetTitle">Move ' + esc(what) + '</h3><form novalidate><p class="hint">Sub-activities move with their activity.</p>' +
      '<label class="f">Move into<select id="mvTo">' + nodeOptions('', { exclude: bad, top: 'Not in a group' }) + '</select></label>' +
      '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Move</button></div></form>', sh => {
      sh.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        const to = sh.querySelector('#mvTo').value || null, before = [];
        onCloseFn = null; closeSheet();
        for (const a of list) { if (parentsOf(a).some(p => ids.has(p))) continue; before.push({ ...a }); putNode({ ...withParents(a, to ? [to] : []), o: nextOrder(to) }); }
        if (to) ui.open[to] = true;
        toast(what + ' moved.', 'Undo', () => { for (const a of before) putNode(a); toast('Moves undone.'); });
      });
    });
  } else if (w === 'del') {
    const ses = [...S.sessions.values()].filter(r => ids.has(r.a)).length;
    const kidsOut = nodes().filter(x => parentsOf(x).some(p => ids.has(p)) && !ids.has(x.id)).length;
    const extra = kidsOut ? ' What’s inside them (' + kidsOut + ') moves up one level.' : '';
    const done = () => { ui.asel.clear(); };
    const go = withSes => { const tid = trashMany(list.every(isGroup) ? 'groups' : 'activities', list.map(a => a.name).slice(0, 4).join(', ') + (list.length > 4 ? '…' : ''), () => { for (const a of list) deleteNode(a.id, withSes); }); done(); trashToast(tid, what + ' moved to the Trash.'); };
    if (ses) confirmSheet('Delete ' + what + '?', 'They have ' + plural(ses, 'session') + '; those go to the Trash with them. Archiving hides them and keeps their history.' + extra,
      [{ label: 'Delete with their sessions', cls: 'warn', fn: () => go(true) },
       { label: 'Archive instead', cls: 'pri', fn: () => { for (const a of list) putNode({ ...a, arch: true }); toast(what + ' archived.'); } }]);
    else confirmSheet('Delete ' + what + '?', 'They go to the Trash, where you can restore them.' + extra, [{ label: 'Delete', cls: 'warn', fn: () => go(false) }]);
  }
}
function bulkTasks(w) {
  const list = [...ui.ksel].map(id => S.tasks.get(id)).filter(Boolean); if (!list.length) return;
  const n = list.length, what = plural(n, 'task');
  const withSubs = () => { const all = new Set(); const kk = taskKids(); for (const t of list) { all.add(t.id); for (const d of T.descendants(t.id, kk)) all.add(d); } return [...all].map(id => S.tasks.get(id)).filter(Boolean); };
  if (w === 'copy') { // each one with its subtasks (a subtask whose task is also selected comes along with it)
    copyTasks(list.map(t => t.id)); ui.ksel.clear(); render();
  } else if (w === 'tick') {
    const all = withSubs(), at = now();
    for (const t of all) { const r = runList().find(q => q.k === t.id); if (r) stopTimer(r.id, at); Store.putDone({ ...t, done: at }); Store.delTask(t.id); }
    ui.ksel.clear();
    toast('Done: ' + plural(all.length, 'task') + '.', 'Undo', () => { for (const t of all) untick(t.id); toast('Back in your open tasks.'); });
  } else if (w === 'move') {
    openSheet('<h3 id="sheetTitle">Move ' + esc(what) + '</h3><form novalidate>' +
      '<label class="f">Parent<select id="mvTo">' + nodeOptions('', { top: 'No parent' }) + '</select></label>' +
      '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Move</button></div></form>', sh => {
      sh.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        const a = sh.querySelector('#mvTo').value || null, before = list.map(t => ({ ...t }));
        onCloseFn = null; closeSheet();
        for (const t of list) putTask({ ...t, a });
        toast(what + ' moved.', 'Undo', () => { for (const t of before) putTask(t); toast('Undone.'); });
      });
    });
  } else if (w === 'dates') {
    openSheet('<h3 id="sheetTitle">Dates for ' + esc(what) + '</h3><form novalidate><p class="hint">A date you leave empty stays as it is on each task. Tick Clear to remove it from all of them.</p>' +
      '<div class="two"><div><label class="f">Planned start' + dateBox('id="bdS"', '', 'planned start') + '</label><label class="chk"><input type="checkbox" id="bdSc"> Clear the planned start</label></div>' +
      '<div><label class="f">Due' + dateBox('id="bdE"', '', 'due date') + '</label><label class="chk"><input type="checkbox" id="bdEc"> Clear the due date</label></div></div>' +
      '<p class="err" id="bdErr" hidden></p><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Apply</button></div></form>', sh => {
      for (const k of ['S', 'E']) { const c = sh.querySelector('#bd' + k + 'c'), i = sh.querySelector('#bd' + k); c.addEventListener('change', () => { if (c.checked) i.value = ''; dclSync(i); }); i.addEventListener('input', () => { if (i.value) c.checked = false; }); }
      sh.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        const ps = sh.querySelector('#bdS').value, pe = sh.querySelector('#bdE').value, cs = sh.querySelector('#bdSc').checked, ce = sh.querySelector('#bdEc').checked;
        const er = sh.querySelector('#bdErr'), err = m => { er.textContent = m; er.hidden = false; };
        if (!ps && !pe && !cs && !ce) return err('Choose a date, or tick Clear.');
        const patch = { ...(cs ? { ps: '', pst: '' } : ps ? { ps } : {}), ...(ce ? { pe: '', pet: '' } : pe ? { pe } : {}) };
        const bad = list.filter(t => { const y = { ...t, ...patch }; return y.ps && y.pe && y.pe < y.ps; }).length;
        if (bad) return err(ps && pe ? 'The due date is before the start.' : 'On ' + plural(bad, 'task') + ', the due date would be before the start.');
        const before = list.map(t => ({ ...t }));
        onCloseFn = null; closeSheet();
        for (const t of list) putTask({ ...t, ...patch });
        toast('Dates ' + (ps || pe ? 'changed' : 'cleared') + ' for ' + what + '.', 'Undo', () => { for (const t of before) putTask(t); toast('Undone.'); });
      });
    });
  } else if (w === 'del') {
    const all = withSubs(), subs = all.length - n;
    confirmSheet('Delete ' + what + '?', (subs ? 'Their subtasks (' + subs + ') go with them. ' : '') + 'They go to the Trash, where you can restore them.', [{ label: 'Delete', cls: 'warn', fn: () => {
      const tid = trashMany('tasks', list.map(t => t.title).slice(0, 4).join(', ') + (list.length > 4 ? '…' : '') + ' (' + plural(all.length, 'task') + ')', () => { for (const t of list) deleteTask(t.id); });
      ui.ksel.clear();
      trashToast(tid, plural(all.length, 'task') + ' moved to the Trash.');
    } }]);
  }
}

// Groups tab: categories and projects, with their subgroups.
function groupInfo(g, kids) {
  const inside = new Set(T.descendants(g.id, kids));
  const acts = [...inside].filter(id => { const x = S.nodes.get(id); return x && !isGroup(x); }).length;
  const bits = [];
  if (isProject(g)) {
    if (g.finished) bits.push('Finished ' + new Date(g.finished).toLocaleDateString());
    else if (g.started) bits.push('Started ' + T.fmtDate(g.started));
    else bits.push('Not started');
    if (g.ps || g.pe) bits.push('planned ' + (g.ps ? T.fmtDate(g.ps) : '…') + ' → ' + (g.pe ? T.fmtDate(g.pe) : '…'));
    if (g.pe && !g.finished && T.dateMs(g.pe) < T.dayStart(now())) bits.push('past its planned end');
  }
  bits.push(plural(acts, 'activity', 'activities'));
  const open = [...S.tasks.values()].filter(t => actsOf(t).some(x => x === g.id || inside.has(x))).length;
  if (open) bits.push(plural(open, 'open task'));
  return bits.join(' · ');
}
// Groups tab: Projects, then Categories, then activities in no group. Groups open like folders, with their
// activities inside. Something with several parents shows under each of them.
const gShown = x => !(x.arch && !ui.arch) && !(isProject(x) && x.finished && !ui.fin);
function groupKeys() { // every row of the Groups tab that has something inside (for “Open all”)
  const kids = kidsMap(), keys = {};
  const walk = (x, key, n) => { const ch = (kids.get(x.id) || []).filter(gShown); const k = key + '/' + x.id; if (ch.length && n < 4000) { keys[k] = true; for (const c of ch) n = walk(c, k, n + 1); } return n; };
  let n = 0;
  for (const x of projRoots().filter(gShown)) n = walk(x, 'p', n);
  for (const x of catRoots().filter(gShown)) n = walk(x, 'c', n);
  for (const x of (kids.get('') || []).filter(x => !isGroup(x) && gShown(x))) n = walk(x, 'l', n);
  return keys;
}
function addNew(n) {
  if (!guard()) return;
  if (n === 'activity') editNode(null, { kind: 'activity' });
  else if (n) editNode(null, { kind: 'group', nature: n });
  else menuSheet('Add', [['A project', () => addNew('project')], ['A category', () => addNew('category')], ['An activity', () => addNew('activity')]]);
}
function drawGroups() {
  const box = $('gtree');
  for (const b of $('gKind').children) b.setAttribute('aria-pressed', String((ui.gk || '') === b.dataset.k));
  const nArch = nodes().filter(x => x.arch).length, nFin = nodes().filter(x => isProject(x) && x.finished).length;
  $('gArch').setAttribute('aria-pressed', String(!!ui.arch)); $('gArch').innerHTML = 'Archived' + (nArch ? ' <span>' + nArch + '</span>' : '');
  $('gFin').setAttribute('aria-pressed', String(!!ui.fin)); $('gFin').innerHTML = 'Finished' + (nFin ? ' <span>' + nFin + '</span>' : '');
  const exp = ui.gexp || (ui.gexp = {});
  $('gAll').textContent = Object.keys(exp).length ? 'Close all' : 'Open all';
  const srt = srtRules('groups').length > 0, by = l => srt ? srtList('groups', l) : l; srtBtn('groups');
  document.querySelector('#v-groups .gtip').textContent = srt ? 'Sorted, so rows can’t be dragged. For your own order, tap the sort and choose “My own order”. Tap a name for its details, tasks and notes.' : 'To change the order, drag a row (on a phone, press and hold it first). Tap a name for its details, tasks and notes.';
  if (!S.ready) { box.innerHTML = ''; return; }
  const kids = kidsMap();
  const tot = totalsOnce(liveSessions(), T.weekStart(now()), now() + 1);
  const q = $('gfind').value.trim().toLowerCase();
  const kind = ui.gk || '';
  const runAct = new Set(runList().filter(t => !t.k).map(t => t.a));
  const openTasks = new Map(); for (const k of S.tasks.values()) for (const x of actsOf(k)) openTasks.set(x, (openTasks.get(x) || 0) + 1);
  const inLine = x => { const ps = parentsOf(x).filter(y => S.nodes.has(y)); return ps.length ? 'In ' + ps.map(y => path(y).join(' › ')).join(' · ') : ''; };
  const row = (x, d, p, key, nch, open, line) => {
    const g = isGroup(x), tt = tot.get(x.id) || 0, on = !g && runAct.has(x.id);
    const sub = line ? [line] : [];
    if (g) sub.push(groupInfo(x, kids));
    else { if (x.ps || x.pe) sub.push('Planned ' + (x.ps ? T.fmtDate(x.ps) : '…') + ' → ' + (x.pe ? T.fmtDate(x.pe) : '…')); if (openTasks.get(x.id)) sub.push(plural(openTasks.get(x.id), 'open task')); }
    return '<div class="node ' + (g ? 'grp' : 'act') + (x.arch ? ' arch' : '') + (x.finished ? ' fin' : '') + (on ? ' on' : '') + '" data-id="' + esc(x.id) + '"' +
      (p !== null && !srt ? ' data-k="n" data-p="' + esc(p) + '" data-d="' + d + '"' : '') + (key ? ' data-key="' + esc(key) + '"' : '') + ' style="--d:' + Math.min(d, 8) + '">' +
      (nch ? '<button type="button" class="chev" data-act="chev" aria-expanded="' + open + '" aria-label="' + (open ? 'Close ' : 'Open ') + esc(x.name) + '">' + chevSVG + '</button>' : '<span class="sp"></span>') +
      '<button type="button" class="hit" data-act="det" title="Details, tasks and notes">' + ico(x) +
      '<span class="nm">' + (on ? '<span class="dot" title="Running"></span>' : '') + esc(x.name) + listNo(x) +
      (g ? ' ' + (isProject(x) ? '<span class="badge proj">Project</span>' + (x.finished ? ' <span class="badge fin">Finished</span>' : '') : '<span class="badge">Category</span>') : '') +
      (x.arch ? ' <span class="badge">Archived</span>' : '') + (sub.length ? '<small>' + esc(sub.join(' · ')) + '</small>' : '') + '</span>' +
      '<span class="td">' + (tt ? T.fmtDur(tt) : '') + '</span></button>' +
      '<button type="button" class="more" data-act="menu" aria-label="Options for ' + esc(x.name) + '">' + dotsSVG + '</button></div>';
  };
  const out = [];
  let weekShown = false;
  const head = (title, n, add, addLabel) => {
    const h = '<div class="gsec"><span class="gst">' + title + '</span><span class="gsn">' + n + '</span>' +
      (add ? '<button type="button" class="gadd" data-act="add" data-n="' + add + '" aria-label="' + addLabel + '" title="' + addLabel + '">+</button>' : '') +
      (weekShown ? '' : '<span class="gsw">This week</span>') + '</div>';
    weekShown = true; return h;
  };
  if (q) { // a flat list of what matches
    const hits = by(nodes().filter(x => gShown(x) && (!kind ? true : kind === 'project' ? isProject(x) : isCat(x)) && x.name.toLowerCase().includes(q))
      .sort((a, b) => path(a.id).join('/').localeCompare(path(b.id).join('/'))));
    if (hits.length) out.push(head('Found', hits.length));
    for (const x of hits) out.push(row(x, 0, null, '', 0, false, inLine(x)));
    box.innerHTML = out.length ? out.join('') : '<p class="empty">Nothing matches “' + esc(q) + '”.</p>';
    return;
  }
  if (!nodes().length) {
    box.innerHTML = '<div class="gintro"><p>A <b>category</b> is a permanent area, like Cooking or Health. A <b>project</b> has a beginning and an end, and planned dates. Activities go inside them, and a group can hold other groups.</p>' +
      '<div class="acts"><button type="button" class="btn pri" data-act="add" data-n="project">Add a project</button><button type="button" class="btn" data-act="add" data-n="category">Add a category</button></div></div>';
    return;
  }
  const walk = (x, d, p, key, line) => {
    const ch = by((kids.get(x.id) || []).filter(gShown));
    const k = key + '/' + x.id, open = ch.length > 0 && !!exp[k];
    out.push(row(x, d, p, k, ch.length, open, line));
    if (open) for (const c of ch) walk(c, d + 1, x.id, k);
  };
  const section = (sk, title, list, rootKey, add, addLabel, empty) => {
    out.push(head(title, list.length, add, addLabel));
    if (!list.length) out.push('<p class="gempty">' + empty + '</p>');
    for (const x of list) walk(x, 0, rootKey, sk, inLine(x));
  };
  if (kind !== 'category') section('p', 'Projects', by(projRoots().filter(gShown)), '#proj', 'project', 'Add a project', nFin && !ui.fin ? 'No open projects. Tap “Finished” above to see the finished ones.' : 'No projects yet.');
  if (kind !== 'project') section('c', 'Categories', by(catRoots().filter(gShown)), '#cat', 'category', 'Add a category', 'No categories yet.');
  if (!kind) {
    const loose = by((kids.get('') || []).filter(x => !isGroup(x) && gShown(x)));
    if (loose.length) { out.push(head('Not in a group', loose.length, 'activity', 'Add an activity')); for (const x of loose) walk(x, 0, '', 'l'); }
  }
  box.innerHTML = out.join('');
}

function sesHTML(r, sel) {
  const a = S.nodes.get(r.a);
  return '<button type="button" class="ses" data-rid="' + esc(r.id) + '"' + (sel ? ' data-day="' + T.dayKey(r.s) + '" aria-pressed="' + sel.has(r.id) + '"><span class="box"></span>' : '>') + ico(a || { name: r.kt || '?' }, true) +
    '<span class="sp1">' + esc(path(r.a).join(' › ')) + (r.kt ? ' · ' + esc(r.kt) : '') + listNo(r) + '</span><span class="sd">' + T.fmtDur(r.e - r.s) + '</span>' +
    '<span class="st">' + hm(r.s) + ' – ' + hm(r.e) + (T.dayStart(r.s) !== T.dayStart(r.e) ? ' (next day)' : '') + '</span>' +
    (r.c ? '<span class="sc">' + esc(r.c) + '</span>' : '') + ((r.t || []).length ? '<span class="st">' + tagChips(r.t) + '</span>' : '') + '</button>';
}
const sessionsDesc = () => [...S.sessions.values()].sort((a, b) => b.s - a.s);

function drawToday() {
  const t0 = T.dayStart(now());
  const list = sessionsDesc().filter(r => r.e > t0);
  const total = list.reduce((s, r) => s + (r.e - Math.max(r.s, t0)), 0) + runList().reduce((s, t) => s + Math.max(0, now() - Math.max(t.s, t0)), 0);
  const doneToday = [...S.done.values()].filter(t => t.done >= t0).length;
  $('today').innerHTML = '<p class="hint">' + (total ? T.fmtDur(total) + ' tracked so far today' : 'Nothing tracked yet today') + (doneToday ? ' · ' + plural(doneToday, 'task') + ' done' : '') + '.</p>' + list.map(r => sesHTML(r)).join('');
}

/* ---------- a sort for each list (2.35) ----------
   Activities, Groups, Tasks and Notes: by any property, several one after the other. Kept on this device, like the filters.
   With no sort, a list keeps your own order (the one you drag), which is never lost. */
const SRT_X = { $last: { id: '$last', name: 'Last tracked', type: 'date' }, $today: { id: '$today', name: 'Time today', type: 'dur' } };
const SRT = {
  track: { db: ['db-activity'], x: ['$last', '$today'], word: 'activities', btn: 'aSort', own: 'My own order (drag the rows)' },
  groups: { db: ['db-category', 'db-project', 'db-activity'], x: ['$last', '$today'], word: 'groups', btn: 'gSort', own: 'My own order (drag the rows)' },
  tasks: { db: ['db-task'], x: ['$last'], word: 'tasks', btn: 'kSort', own: 'My own order (drag the rows)' },
  notes: { db: ['db-note'], x: [], word: 'notes', btn: 'nSort', own: 'Last edited first (the usual order)' }
};
const srtSame = (p, q) => p.type === q.type && pkNorm(p.name) === pkNorm(q.name);
function srtProps(tab) { // in the Groups tab: the properties of categories, projects and activities, each name once
  const W = SRT[tab], out = W.x.map(id => SRT_X[id]);
  for (const id of W.db) for (const p of allProps(id)) if (p.type !== 'button' && !out.some(q => q.id === p.id || (!p.builtin && !q.builtin && srtSame(p, q)))) out.push(p);
  return out;
}
const srtRules = tab => { const l = ((ui.sorts || {})[tab]) || []; if (!l.length) return l; const ps = srtProps(tab); return l.filter(r => ps.some(p => p.id === r.p)); };
let srtMemo = null;
function srtTimes() { // when each thing was last tracked, and its time today
  if (srtMemo && srtMemo.gen === dbGen && now() - srtMemo.at < 30000) return srtMemo;
  const last = new Map(), up = new Map(), put = (id, ms) => { if (!(last.get(id) >= ms)) last.set(id, ms); };
  const lift = id => { let s = up.get(id); if (!s) { s = T.ancestors(id, S.nodes); s.add(id); up.set(id, s); } return s; };
  for (const r of [...S.sessions.values(), ...runList().map(x => ({ ...x, e: Math.max(now(), x.s) }))]) { if (r.k) put(r.k, r.e); for (const a of sesActs(r)) if (S.nodes.has(a)) for (const y of lift(a)) put(y, r.e); }
  return (srtMemo = { gen: dbGen, at: now(), last, today: totalsOnce(liveSessions(), T.dayStart(now()), now() + 1) });
}
function srtList(tab, list) {
  const rules = srtRules(tab); if (!rules.length) return list;
  const all = srtProps(tab), of = rules.map(() => new Map());
  const get = (x, i) => {
    const id = rules[i].p;
    if (id === '$last') return srtTimes().last.get(x.id) ?? null;
    if (id === '$today') return srtTimes().today.get(x.id) || null;
    const db = dbIdOf(x); // the same property, in the database of this item
    if (!of[i].has(db)) { const src = all.find(p => p.id === id); of[i].set(db, findProp(db, id) || (src && !src.builtin && customProps(db).find(p => srtSame(p, src))) || null); }
    const p = of[i].get(db); return p ? sortVal(x, p, db) : null;
  };
  const keys = new Map(list.map(x => [x.id, rules.map((r, i) => get(x, i))]));
  return [...list].sort((a, b) => {
    const ka = keys.get(a.id), kb = keys.get(b.id);
    for (let i = 0; i < rules.length; i++) {
      const x = ka[i], y = kb[i]; if (x === y) continue; if (x == null) return 1; if (y == null) return -1; // nothing there: at the end, both ways
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      if (c) return rules[i].dir === 'desc' ? -c : c;
    }
    return 0;
  });
}
const srtDown = p => p.id === '$last' || ['created', 'edited', 'completed', 'dur'].includes(p.type) || (p.type === 'number' && p.id !== '$no');
const srtDirs = p => ['date', 'created', 'edited', 'completed'].includes(p.type) ? ['Oldest first', 'Newest first'] : ['number', 'dur', 'uid', 'files'].includes(p.type) ? ['Smallest first', 'Largest first'] :
  p.type === 'check' ? ['Not ticked first', 'Ticked first'] : OPT_TYPES.includes(p.type) ? ['In the order of its options', 'In the opposite order'] : ['rollup', 'formula'].includes(p.type) ? ['Smallest or A first', 'Largest or Z first'] : ['A to Z', 'Z to A'];
const srtSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14M3.5 15.5L7 19l3.5-3.5M17 19V5M13.500 8.500L17 5l3.500 3.500"/></svg>';
function srtBtn(tab) {
  const b = $(SRT[tab].btn), l = srtRules(tab), p = l.length ? srtProps(tab).find(q => q.id === l[0].p) : null;
  const h = srtSVG + '<span>' + (p ? esc(p.name) + ' ' + (l[0].dir === 'desc' ? '↓' : '↑') + (l.length > 1 ? ' +' + (l.length - 1) : '') : 'Sort') + '</span>';
  if (b._h !== h) { b.innerHTML = h; b._h = h; b.classList.toggle('srton', !!p); b.setAttribute('aria-label', p ? 'Sort: by ' + p.name + ', ' + srtDirs(p)[l[0].dir === 'desc' ? 1 : 0].toLowerCase() : 'Sort the ' + SRT[tab].word); }
}
function srtSheet(tab) {
  const W = SRT[tab], props = srtProps(tab), cur = () => srtRules(tab);
  const set = l => { ui.sorts = { ...(ui.sorts || {}), [tab]: l }; if (!l.length) delete ui.sorts[tab]; saveUI(); render(); };
  const opts = (sel, first) => (first ? '<option value=""' + (sel ? '' : ' selected') + '>' + esc(W.own) + '</option>' : '') + props.map(p => '<option value="' + esc(p.id) + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('');
  const html = () => {
    const l = cur(), rows = l.length ? l : [null];
    return '<h3 id="sheetTitle">Sort the ' + W.word + '</h3><div class="srtl">' + rows.map((r, i) => {
      const p = r && props.find(q => q.id === r.p), d = p ? srtDirs(p) : null;
      return '<div class="srtr"><span class="srtn">' + (i ? 'Then by' : 'Sort by') + '</span><select data-sp="' + i + '" aria-label="' + (i ? 'Then by' : 'Sort by') + '">' + opts(r && r.p, !i) + '</select>' +
        (p ? '<select data-sd="' + i + '" aria-label="Which way"><option value="asc"' + (r.dir !== 'desc' ? ' selected' : '') + '>' + d[0] + '</option><option value="desc"' + (r.dir === 'desc' ? ' selected' : '') + '>' + d[1] + '</option></select>' : '') +
        (l.length > 1 ? '<span class="srtm"><button type="button" class="dwtx" data-sm="' + i + '" data-dir="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="dwtx" data-sm="' + i + '" data-dir="1" aria-label="Move down"' + (i < l.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="dwtx" data-sx="' + i + '" aria-label="Remove">×</button></span>' : '') + '</div>';
    }).join('') + '</div>' + (l.length && l.length < 5 ? '<button type="button" class="btn sm" id="srAdd">' + plusSVG + ' Then by…</button>' : '') +
      '<p class="hint">' + (l.length ? (tab === 'notes' ? 'What has no value goes at the end.' : 'What has no value goes at the end. Rows can’t be dragged while a sort is on; your own order is kept, and comes back when you choose it here.') : 'Choose any property. It applies straight away, on this device.') + (tab === 'groups' ? ' It sorts inside each group too.' : tab === 'tasks' ? ' It sorts inside each part of the list, and the subtasks too.' : '') + '</p>' +
      '<div class="btns">' + (l.length ? '<button type="button" class="btn left" id="srOwn">Stop sorting</button>' : '') + '<button type="button" class="btn pri" data-x>Done</button></div>';
  };
  openSheet(html(), sh => {
    const redraw = sel => { sh.innerHTML = html(); const f = sel && sh.querySelector(sel); if (f) { const b = f.matches('select') ? f.nextElementSibling && f.nextElementSibling.matches('.selb') ? f.nextElementSibling : f : f; if (b.focus) b.focus({ preventScroll: true }); } };
    sh.addEventListener('change', e => {
      const t = e.target, l = cur().map(r => ({ ...r }));
      if (t.dataset.sp != null) { const i = +t.dataset.sp, p = props.find(q => q.id === t.value); if (!p) { set([]); redraw(); return; } l[i] = { p: p.id, dir: srtDown(p) ? 'desc' : 'asc' }; set(l.filter((r, j) => j === i || r.p !== p.id)); redraw('[data-sd]'); }
      else if (t.dataset.sd != null) { l[+t.dataset.sd].dir = t.value; set(l); redraw('[data-sd="' + t.dataset.sd + '"]'); }
    });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#srAdd,#srOwn,[data-sx],[data-sm]'); if (!b) return; const l = cur().map(r => ({ ...r }));
      if (b.id === 'srOwn') set([]);
      else if (b.id === 'srAdd') { const p = props.find(q => !l.some(r => r.p === q.id) && !SRT_X[q.id]); if (p) l.push({ p: p.id, dir: srtDown(p) ? 'desc' : 'asc' }); set(l); redraw('[data-sp="' + (l.length - 1) + '"]'); return; }
      else if (b.dataset.sx != null) { l.splice(+b.dataset.sx, 1); set(l); }
      else { const i = +b.dataset.sm, j = i + +b.dataset.dir; [l[i], l[j]] = [l[j], l[i]]; set(l); }
      redraw('[data-sp]');
    });
  }, { noFocus: true });
}

/* ---------- the Notes tab: parameters, a filter, a sort, and properties on the cards (2.35) ----------
   The parameters of the tab and the properties on the cards are in the settings, so they sync: S.settings.notes = { ps, show }.
   The value chosen for a parameter, the filter and the sort stay on this device. */
const ntSet = () => S.settings.notes || {};
const putNt = o => { Store.setSettings({ notes: { ...ntSet(), ...o } }); render(); };
const NOTES_VIEW = () => ({ id: '@notes', name: 'Notes', chart: { ps: ntSet().ps || [] } });
const nTree = () => T.filterTree(ui.nTree || {});
const setNTree = t => { ui.nTree = T.filterTree(t); saveUI(); render(); };
function noteBase() { // what the search and the filter leave
  const q = ui.nq.trim().toLowerCase(), tree = nTree(), n = treeCount(tree);
  return [...S.notes.values()].filter(x => (!q || (x.title + '\n' + x.body).toLowerCase().includes(q)) && (!n || matchTree(x, tree, 'db-note', true)));
}
function noteRows() { // …and the parameters
  const v = NOTES_VIEW(), vals = cpVals('db-note', v), on = chParams('db-note', v).filter(q => vals[q.p]), base = noteBase(); let l = base;
  for (const q of on) l = l.filter(cpTest('db-note', q, vals[q.p], base));
  return { list: l, on, vals, base };
}
const ntShown = () => (ntSet().show || customProps('db-note').map(p => p.id)).map(id => findProp('db-note', id)).filter(p => p && p.type !== 'button' && p.id !== '$title');
function noteBits(n, ps) { // the filled-in properties of a note, for its card
  const out = [];
  for (const p of ps) {
    const v = pval(n, p, 'db-note'); if (isEmptyV(v) || (p.type === 'check' && !v)) continue;
    if (OPT_TYPES.includes(p.type)) out.push((Array.isArray(v) ? v : [v]).map(k => optOf(p, k)).filter(Boolean).map(pill).join(' '));
    else if (p.type === 'check') out.push('<span class="ncv">✓ ' + esc(p.name) + '</span>');
    else { const t = p.type === 'files' ? plural(v.length, 'picture') : valText(n, p, 'db-note', v); if (t) out.push('<span class="ncv"><i>' + esc(p.name) + '</i> ' + esc(t.length > 70 ? t.slice(0, 69) + '…' : t) + '</span>'); }
  }
  return out.length ? '<span class="ncps">' + out.join(' ') + '</span>' : '';
}
function drawNoteTools(tree) {
  const n = treeCount(tree), b = $('nfBtn').querySelector('.nb'); b.hidden = !n; b.textContent = n || '';
  const h = ruleChips('db-note', tree, 'nf'); if ($('nRules')._h !== h) { $('nRules').innerHTML = h; $('nRules')._h = h; }
  const box = $('nPars'), fe = document.activeElement, fc = fe && fe.closest && fe.closest('#nPars .chp'), p = chParBar('db-note', NOTES_VIEW());
  if (box._h !== p) {
    const fk = fc ? '.chp[data-cp="' + CSS.escape(fc.dataset.cp) + '"] ' + (fe.dataset.cpb ? '[data-cpb="' + fe.dataset.cpb + '"]' : '[data-cpo]') : '';
    box.innerHTML = p; box._h = p; if (fk) { const el = box.querySelector(fk) || box.querySelector('[data-cpo]'); if (el) el.focus({ preventScroll: true }); }
  }
}
// the rules of a filter as chips: tap one to change them, × to take it away
function ruleChips(dbId, tree, k) {
  const n = treeCount(tree), simple = tree.op === 'and' && tree.rules.every(r => !r.rules); if (!n) return '';
  return simple ? tree.rules.map((f, i) => ruleSet(f) && findProp(dbId, f.p) ? '<span class="rchip f"><button type="button" data-' + k + '="edit">' + esc(ruleText(dbId, f)) + '</button><button type="button" data-' + k + '="' + i + '" aria-label="Remove this rule">×</button></span>' : '').join('')
    : '<span class="rchip f"><button type="button" data-' + k + '="edit">' + plural(n, 'rule') + ' (' + (tree.op === 'or' ? 'any' : 'all') + ')</button><button type="button" data-' + k + '="all" aria-label="Remove the filter">×</button></span>';
}
function noteFilterSheet() {
  if (!guard()) return;
  const tree = JSON.parse(JSON.stringify(nTree())), first = customProps('db-note').find(p => p.type !== 'button') || findProp('db-note', '$links');
  if (!tree.rules.length) tree.rules.push({ p: first.id, op: OPS[filterKind(first)][0][0], v: '' });
  openSheet('<h3 id="sheetTitle">Filter the notes</h3><p class="hint">Only the notes that match are shown. Join the rules with “and” or “or”. A parent also counts for everything inside it.</p><div id="fEd" class="fed"></div><p class="hint" id="fN" role="status"></p>' +
    '<div class="btns"><button type="button" class="btn left" id="fClear">Clear all</button><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="fSave">Apply</button></div>', sh => {
    const count = () => { const t = T.filterTree(tree); sh.querySelector('#fN').textContent = treeCount(t) ? 'Matches ' + [...S.notes.values()].filter(x => matchTree(x, t, 'db-note', true)).length + ' of ' + plural(S.notes.size, 'note') + '.' : ''; };
    filterEditor(sh.querySelector('#fEd'), 'db-note', tree, count); count();
    sh.addEventListener('click', e => { const b = e.target.closest('#fClear,#fSave'); if (!b) return; closeSheet(); setNTree(b.id === 'fClear' ? {} : tree); });
  });
}
function notePropsSheet() { // the properties of your notes: new ones, and which show on the cards
  if (!guard()) return;
  const html = () => {
    const on = new Set(ntShown().map(p => p.id)), l = allProps('db-note').filter(p => p.id !== '$title' && p.type !== 'button').sort((a, b) => !!a.builtin - !!b.builtin);
    return '<h3 id="sheetTitle">Properties of your notes</h3><p class="hint">Every note can have them. You fill them in when a note is open, under its title.</p>' + (customProps('db-note').length ? '' : '<p class="pgnone">You have none of your own yet: a subject, a mood, a date, a rating…</p>') +
      '<div class="pslist">' + l.map(p => '<div class="psrow"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span class="psn">' + esc(p.name) + (p.builtin ? '' : ' <small>' + PT_NAMES[p.type] + '</small>') + '</span>' + (p.builtin ? '' : '<button type="button" class="btn sm" data-pe="' + esc(p.id) + '">Edit</button>') +
        '<label class="chk"><input type="checkbox" data-ns="' + esc(p.id) + '"' + (on.has(p.id) ? ' checked' : '') + ' aria-label="Show ' + esc(p.name) + ' on the cards"> On the cards</label></div>').join('') + '</div>' +
      '<div class="btns"><button type="button" class="btn left" id="ntNew">' + plusSVG + ' New property</button><button type="button" class="btn pri" data-x>Done</button></div>';
  };
  openSheet(html(), sh => {
    sh.addEventListener('change', e => { const id = e.target.dataset.ns; if (!id) return; const l = ntShown().map(p => p.id).filter(x => x !== id); if (e.target.checked) l.push(id); putNt({ show: l }); });
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-pe],#ntNew'); if (!b) return; onCloseFn = null; closeSheet();
      if (b.dataset.pe) propEditor('db-note', b.dataset.pe); else propEditor('db-note', null, id => { if (ntSet().show && id) putNt({ show: [...ntSet().show, id] }); });
    });
  }, { noFocus: true });
}
// a note made while something is chosen gets it, so that it shows where you are
function newNote() {
  const { on, vals } = noteRows(), tree = nTree(), props = {}, links = [];
  Object.assign(props, presetFor('db-note', { filter: tree, group: null }).props);
  for (const q of on) {
    const p = findProp('db-note', q.p), v = vals[q.p]; if (!p || !v) continue;
    if (p.id === '$links' && v.k && v.k.length === 1 && v.k[0]) links.push(v.k[0]);
    if (p.builtin || isRO(p)) continue;
    if (v.k && v.k.length === 1 && v.k[0] !== '') { const k = v.k[0]; if (p.type === 'select' || p.type === 'status') props[p.id] = k; else if (p.type === 'multi' || (p.type === 'relation' && p.own !== false)) props[p.id] = [k]; else if (p.type === 'check') props[p.id] = k === '1'; else if (p.type === 'number' && k[0] === '=') props[p.id] = +k.slice(1); }
    else if (p.type === 'date' && v.m === 'day') props[p.id] = cpDay(v.d);
  }
  openNote(null, { links, props });
}
function clearNotes() { ui.nq = ''; $('nq').value = ''; ui.nTree = {}; if (ui.chp) delete ui.chp['db-note|@notes']; saveUI(); render(); }

/* ---------- the groups of the Tasks tab, arranged your way (2.33) ----------
   “Group by” cuts the tasks into parts: the parts of the date (overdue, today…), the categories, or the values of any
   property. A group shows one part or several together. How you arrange them (together, order, names, hidden) is saved in the
   settings and syncs, once for each “Group by”: S.settings.tg.sets[by] = [{ id, name, keys, hide }]. */
const TG_DATE = [['overdue', 'Overdue'], ['today', 'Today'], ['doing', 'In progress'], ['tomorrow', 'Tomorrow'], ['week', 'Next 7 days'], ['later', 'Later'], ['none', 'No date']];
const TG_OWN = { date: 'Date', top: 'Top group', category: 'Category', project: 'Project', none: 'Nothing' };
const tgProps = () => allProps('db-task').filter(p => !['button', 'title'].includes(p.type) && p.id !== '$done' && p.id !== '$doneat');
const tgBy = () => { const b = ui.tBy || 'date'; return TG_OWN[b] || tgProps().some(p => p.id === b) ? b : 'date'; };
function tgDateKey(t) {
  const st = T.dueStatus(t, now(), taskFirst().get(t.id)); if (st !== 'later') return st;
  const ms = T.dateMs(t.pe && T.dayKey(T.dateMs(t.pe)) === t.pe ? t.pe : t.ps), d0 = T.dayStart(now());
  return ms < T.addDays(d0, 2) ? 'tomorrow' : ms < T.addDays(d0, 8) ? 'week' : 'later';
}
// the parts for one “Group by”: { id, keysOf(task), list: [{ k, name, hex }] in their natural order }
function tgModel(by) {
  const open = [...S.tasks.values()], hexOf = id => S.nodes.has(id) ? T.safeColor(S.nodes.get(id).color) : '';
  if (by === 'none') return { by, id: 'none', keysOf: () => ['all'], list: [{ k: 'all', name: 'All tasks' }] };
  if (by === 'date') return { by, id: 'date', keysOf: t => [tgDateKey(t)], list: TG_DATE.map(([k, name]) => ({ k, name })) };
  const G = tvGraph(), found = new Map(); let keysOf, label, hex, id = by, rank = null, kind = '';
  if (by === 'top' || by === 'category' || by === 'project') {
    const kind1 = by === 'category' ? isCat : by === 'project' ? isProject : null;
    keysOf = t => { // up through its parents only: the nearest category or project, or the top one
      const out = new Set(), seen = new Set(), q = [...parentIds(t)];
      while (q.length) {
        const id = q.pop(), x = anyItem(id); if (seen.has(id) || !x) continue; seen.add(id);
        const node = S.nodes.has(id), ps = parentIds(x).filter(p => anyItem(p));
        if (node && (kind1 ? kind1(x) : !ps.some(p => S.nodes.has(p)))) out.add(id); else q.push(...ps);
      }
      return out.size ? [...out] : [''];
    };
    label = k => k ? nodeName(k) : by === 'top' ? 'No parent' : 'No ' + by; hex = hexOf;
  } else {
    const p = findProp('db-task', by), sub = (ui.tSub || {})[by] || '';
    const X = tvAxis(G, { db: 'db-task', p }, sub || (['date', 'created', 'edited', 'completed'].includes(p.type) ? 'rel' : '')); kind = X.kind;
    if (sub) id = by + '~' + sub;
    keysOf = p.builtin && TV_PAR[p.id] ? t => dbGroupKeys(t, p, 'db-task', { p: p.id }) : t => tvKeysOf(G, X, t);
    label = (k, t) => tvLabel(X, k, t); hex = k => k ? tvHex(X, k) || hexOf(k) : '';
    const add = k => { if (!found.has(k)) found.set(k, { k, name: label(k), hex: hex(k) || '' }); };
    if (OPT_TYPES.includes(p.type)) { sortedOpts(p).forEach(o => add(o.id)); add(''); rank = new Map([...found.keys()].map((k, i) => [k, i])); }
    if (p.type === 'check') { add('1'); add('0'); rank = new Map([['1', 0], ['0', 1]]); }
  }
  for (const t of open) for (const k of keysOf(t)) if (!found.has(k)) found.set(k, { k, name: label(k, t), hex: hex(k) || '' });
  const val = x => x.k === '' ? null : rank ? rank.get(x.k) ?? 1e6 : /^[#=]/.test(x.k) && Number.isFinite(+x.k.slice(1)) ? +x.k.slice(1) : kind === 'date' ? x.k : x.name.toLowerCase();
  const list = [...found.values()].sort((a, b) => { const x = val(a), y = val(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); });
  return { by, id, keysOf, list };
}
const tgSets = () => (S.settings.tg && S.settings.tg.sets) || {};
const tgAnd = l => l.length < 2 ? l.join('') : l.length > 3 ? l.slice(0, 2).join(', ') + ' and ' + (l.length - 2) + ' more' : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
// the groups as they stand: yours, then any part that isn't in one of them yet
function tgLayout(M) {
  const saved = tgSets()[M.id], part = new Map(M.list.map(x => [x.k, x])), used = new Set();
  let gs = saved ? saved.map(g => ({ ...g, keys: [...g.keys] })) : M.by === 'date' ? [{ id: 'overdue', name: '', keys: ['overdue'] }, { id: 'today', name: '', keys: ['today'] }, { id: 'doing', name: '', keys: ['doing'] }, { id: 'later', name: 'Coming up', keys: ['tomorrow', 'week', 'later'] }, { id: 'none', name: '', keys: ['none'] }] : [];
  for (const g of gs) { g.keys = g.keys.filter(k => !used.has(k)); for (const k of g.keys) used.add(k); }
  const rest = M.list.filter(x => !used.has(x.k)).map(x => ({ id: 'k:' + x.k, name: '', keys: [x.k] }));
  if (saved && rest.length) { const l = gs[gs.length - 1], at = l && l.keys.length === 1 && (l.keys[0] === '' || l.keys[0] === 'none') ? gs.length - 1 : gs.length; gs.splice(at, 0, ...rest); } else gs = gs.concat(rest);
  for (const g of gs) { g.parts = g.keys.map(k => part.get(k)).filter(Boolean); g.title = g.name || tgAnd(g.parts.map(p => p.name)) || 'Group'; }
  return gs;
}
function tgPut(id, gs) { // gs null: the usual groups again
  const sets = { ...tgSets() }; if (gs) sets[id] = gs.filter(g => g.keys.length).map(g => ({ id: g.id, name: g.name || '', keys: g.keys, ...(g.hide ? { hide: true } : {}) })); else delete sets[id];
  Store.setSettings({ tg: { sets } });
}
// change the arrangement; fn gets the groups and returns them (or changes them in place)
function tgEdit(fn, msg) {
  if (!guard()) return;
  const M = tgModel(tgBy()), was = tgSets()[M.id] || null, gs = tgLayout(M), out = fn(gs, M) || gs;
  tgPut(M.id, out); render();
  if (msg) toast(msg, 'Undo', () => { tgPut(M.id, was); render(); });
}
function tgTogether(gs, id, others) { // the others join id, at its place
  const g = gs.find(x => x.id === id), more = gs.filter(x => others.includes(x.id)); if (!g || !more.length) return gs;
  const all = [g, ...more], order = gs.filter(x => all.includes(x));
  g.name = all.some(x => x.name) ? tgAnd(order.map(x => x.title)) : ''; g.keys = order.flatMap(x => x.keys); g.hide = false;
  return gs.filter(x => !others.includes(x.id));
}
function tgApart(gs, id) {
  const i = gs.findIndex(x => x.id === id); if (i < 0) return gs;
  gs.splice(i, 1, ...gs[i].keys.map(k => ({ id: 'k:' + k, name: '', keys: [k] }))); return gs;
}
const tgSwap = (gs, i, j) => { if (i >= 0 && j >= 0 && i < gs.length && j < gs.length) [gs[i], gs[j]] = [gs[j], gs[i]]; return gs; };
// choose one or several from a list
function tgPick(title, hint, items, done, onDone, back) {
  const sel = new Set();
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><p class="hint">' + esc(hint) + '</p><div class="menu tgpick">' + items.map(x => '<button type="button" data-v="' + esc(x.v) + '" aria-pressed="false"><span class="box"></span>' + (x.hex ? '<i class="sw" style="background:' + x.hex + '"></i>' : '') + '<span>' + esc(x.name) + '</span><small>' + (x.n || '') + '</small></button>').join('') +
    '</div><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="tgOk" disabled>' + esc(done) + '</button></div>', sh => {
    sh.querySelector('.tgpick').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; const v = b.dataset.v; if (sel.has(v)) sel.delete(v); else sel.add(v); b.setAttribute('aria-pressed', String(sel.has(v))); sh.querySelector('#tgOk').disabled = !sel.size; });
    sh.querySelector('#tgOk').addEventListener('click', () => { onCloseFn = null; closeSheet(); onDone([...sel]); if (back) back(); });
  }, { onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}
const tgCounts = M => { const n = new Map(); for (const t of S.tasks.values()) if (!parentsOf(t).some(p => S.tasks.has(p))) for (const k of new Set(M.keysOf(t))) n.set(k, (n.get(k) || 0) + 1); return n; };
const tgTotal = (g, n) => g.keys.reduce((s, k) => s + (n.get(k) || 0), 0);
function tgMergeSheet(id) {
  const M = tgModel(tgBy()), gs = tgLayout(M), g = gs.find(x => x.id === id), n = tgCounts(M); if (!g) return;
  tgPick('Put “' + g.title + '” together with…', 'Choose one or several groups. They become one group, and you can take it apart again.', gs.filter(x => x.id !== id && x.parts.length).map(x => ({ v: x.id, name: x.title, hex: x.parts.length === 1 ? x.parts[0].hex : '', n: tgTotal(x, n) || '' })), 'Put together',
    l => tgEdit(cur => tgTogether(cur, id, l), 'Now one group.'));
}
function tgRename(id) {
  const g = tgLayout(tgModel(tgBy())).find(x => x.id === id); if (!g) return;
  openSheet('<h3 id="sheetTitle">Rename the group</h3><form novalidate><label class="f">Name<input type="text" id="tgName" maxlength="80" enterkeyhint="done"></label><p class="hint">Leave it empty for the usual name.</p>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Save</button></div></form>', sh => {
    const i = sh.querySelector('#tgName'); i.value = g.name; i.placeholder = tgAnd(g.parts.map(p => p.name)); i.focus();
    sh.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = i.value.trim(); closeSheet(); tgEdit(gs => { gs.find(x => x.id === id).name = v; }); });
  });
}
function tgMenu(id) {
  const gs = tgLayout(tgModel(tgBy())), shown = [...document.querySelectorAll('#tlist [data-tg]')].map(x => x.dataset.tg), i = shown.indexOf(id), g = gs.find(x => x.id === id); if (!g) return;
  const at = x => gs.findIndex(y => y.id === x), items = [];
  if (gs.length > 1) items.push(['Put together with another group…', () => tgMergeSheet(id)]);
  if (g.parts.length > 1) items.push(['Take it apart', () => tgEdit(l => tgApart(l, id), '“' + g.title + '” is in ' + g.parts.length + ' groups now.')]);
  items.push(['Rename…', () => tgRename(id)]);
  // up and down go past the group you see there, whatever empty groups are in between
  const move = j => tgEdit(l => { const a = l.findIndex(x => x.id === id), b = l.findIndex(x => x.id === shown[j]), [x] = l.splice(a, 1); l.splice(b, 0, x); });
  if (i > 0) items.push(['Move up', () => move(i - 1)]);
  if (i >= 0 && i < shown.length - 1) items.push(['Move down', () => move(i + 1)]);
  items.push(['Hide this group', () => tgEdit(l => { l[at(id)].hide = true; }, '“' + g.title + '” is hidden.')]);
  items.push(['Arrange all the groups…', () => tgArrange()]);
  menuSheet(g.title, items);
}
const tgByOptions = bare => { const o = (k, n, f) => tvOpt(k, n, bare ? '' : f || 'Group by: ' + n); return Object.entries(TG_OWN).filter(([k]) => k !== 'none').map(([k, n]) => o(k, n)).join('') + o('none', 'Nothing, one list', 'Not grouped') +
  tvGrp('Properties of your tasks', tgProps().map(p => o(p.id, p.name)).join('')); };
const setTgBy = v => { ui.tBy = v; saveUI(); render(); };
// everything about the groups in one window; it applies as you change it
function tgArrange() {
  if (!guard()) return;
  openSheet('<h3 id="sheetTitle">Arrange the groups</h3><div class="tgtop"><label class="f">Group by<select id="taBy" aria-label="Group by"></select></label><label class="f" id="taSubF">In steps of<select id="taSub" aria-label="In steps of"></select></label></div>' +
    '<p class="hint" id="taHint"></p><div id="taList"></div><div class="btns"><button type="button" class="btn left" id="taReset">Back to the usual groups</button><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    const q = x => sh.querySelector(x);
    const draw = () => {
      const by = tgBy(), M = tgModel(by), gs = tgLayout(M).filter(g => g.parts.length), n = tgCounts(M), p = findProp('db-task', by);
      tvFill('taBy', by, tgByOptions(true));
      const X = p ? tvAxis(tvGraph(), { db: 'db-task', p }, '') : {}, subs = X.kind === 'date' ? [['', 'Today, past 7 days…'], ['day', 'Days'], ['week', 'Weeks'], ['month', 'Months'], ['year', 'Years']] : X.kind === 'num' ? (X.dur ? [['', 'Automatic'], ...[1, 2, 5, 10].map(h => [String(h), h + 'h'])] : [['', 'Automatic'], ['each', 'Each value'], ...[1, 5, 10, 25, 50, 100].map(h => [String(h), String(h)])]) : null;
      q('#taSubF').hidden = !subs; if (subs) tvFill('taSub', (ui.tSub || {})[by] || '', subs.map(([v, l]) => tvOpt(v, l)).join(''));
      q('#taHint').textContent = by === 'none' ? 'All your tasks are in one list.' : 'Use “+ Add” to put several together in one group. They stay this way on all your devices.';
      q('#taReset').hidden = !tgSets()[M.id];
      q('#taList').innerHTML = by === 'none' ? '' : gs.map((g, i) => '<div class="tga' + (g.hide ? ' off' : '') + '" data-g="' + esc(g.id) + '"><div class="tgah"><span class="tgmv"><button type="button" data-ta="up"' + (i ? '' : ' disabled') + ' aria-label="Move “' + esc(g.title) + '” up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button><button type="button" data-ta="down"' + (i < gs.length - 1 ? '' : ' disabled') + ' aria-label="Move “' + esc(g.title) + '” down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></span>' +
        '<input type="text" data-taname maxlength="80" enterkeyhint="done" value="' + esc(g.name) + '" placeholder="' + esc(tgAnd(g.parts.map(x => x.name))) + '" aria-label="Name of the group"><small>' + (tgTotal(g, n) || '') + '</small><button type="button" class="btn sm" data-ta="hide">' + (g.hide ? 'Show' : 'Hide') + '</button></div>' +
        '<div class="tgac">' + g.parts.map(x => '<span class="rchip"><span>' + (x.hex ? '<i class="sw" style="background:' + x.hex + '"></i>' : '') + esc(x.name) + '</span>' + (g.parts.length > 1 ? '<button type="button" data-ta="out" data-key="' + esc(x.k) + '" aria-label="Take “' + esc(x.name) + '” out">×</button>' : '') + '</span>').join('') + (gs.length > 1 ? '<button type="button" class="btn sm" data-ta="add">+ Add</button>' : '') + '</div></div>').join('');
    };
    q('#taBy').addEventListener('change', e => { setTgBy(e.target.value); draw(); });
    q('#taSub').addEventListener('change', e => { ui.tSub = { ...(ui.tSub || {}), [tgBy()]: e.target.value }; saveUI(); render(); draw(); });
    q('#taReset').addEventListener('click', () => { const M = tgModel(tgBy()), was = tgSets()[M.id]; tgPut(M.id, null); render(); draw(); toast('Back to the usual groups.', 'Undo', () => { tgPut(M.id, was); render(); if (sh.isConnected && q('#taList')) draw(); }); });
    q('#taList').addEventListener('change', e => { if (e.target.dataset.taname == null) return; const id = e.target.closest('[data-g]').dataset.g, v = e.target.value.trim(); tgEdit(gs => { gs.find(x => x.id === id).name = v; }); draw(); });
    q('#taList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.taname != null) { e.preventDefault(); e.target.blur(); } });
    q('#taList').addEventListener('click', e => {
      const b = e.target.closest('[data-ta]'); if (!b) return; const id = b.closest('[data-g]').dataset.g, w = b.dataset.ta;
      if (w === 'add') {
        const M = tgModel(tgBy()), gs = tgLayout(M), n = tgCounts(M), g = gs.find(x => x.id === id);
        tgPick('Add to “' + g.title + '”', 'Each one leaves the group it is in now.', gs.filter(x => x.id !== id).flatMap(x => x.parts.map(p => ({ v: p.k, name: p.name, hex: p.hex, n: n.get(p.k) || '' }))), 'Add', l => tgEdit(cur => {
          const me = cur.find(x => x.id === id); for (const x of cur) if (x !== me) x.keys = x.keys.filter(k => !l.includes(k)); me.keys.push(...l);
          me.keys = [...M.list.map(x => x.k).filter(k => me.keys.includes(k)), ...me.keys.filter(k => !M.list.some(x => x.k === k))]; return cur.filter(x => x.keys.length);
        }), tgArrange);
        return;
      }
      tgEdit((gs, M) => {
        const i = gs.findIndex(x => x.id === id), seen = gs.map((x, k) => x.parts.length ? k : -1).filter(k => k >= 0), at = seen.indexOf(i);
        if (w === 'up') return tgSwap(gs, i, seen[at - 1] ?? -1);
        if (w === 'down') return tgSwap(gs, i, seen[at + 1] ?? -1);
        if (w === 'hide') gs[i].hide = !gs[i].hide;
        if (w === 'out') { const k = b.dataset.key; gs[i].keys = gs[i].keys.filter(x => x !== k); if (gs[i].keys.length === 1) gs[i].name = ''; gs.splice(i + 1, 0, { id: 'k:' + k + (gs.some(x => x.id === 'k:' + k) ? '~' : ''), name: '', keys: [k] }); }
      });
      draw(); const f = q('[data-g="' + CSS.escape(id) + '"] [data-ta="' + w + '"]:not(:disabled)'); if (f) f.focus({ preventScroll: true });
    });
    draw();
  }, { noFocus: true });
}

/* ---------- a filter on any property, for the Tasks tab (2.33): the same rules as in the databases ---------- */
const tkTree = () => T.filterTree(ui.tTree || {});
const setTkTree = t => { ui.tTree = T.filterTree(t); saveUI(); render(); };
// here a parent also stands for everything inside it: “Parent contains Art” finds the tasks of the activities in Art
const tkPass = (t, tree) => matchTree(t, tree, 'db-task', true);
function drawTkFilter(tree) {
  const n = treeCount(tree), b = $('tfBtn').querySelector('.nb'); b.hidden = !n; b.textContent = n || '';
  const simple = tree.op === 'and' && tree.rules.every(r => !r.rules);
  const h = !n ? '' : (simple ? tree.rules.map((f, i) => ruleSet(f) && findProp('db-task', f.p) ? '<span class="rchip f"><button type="button" data-tkf="edit">' + esc(ruleText('db-task', f)) + '</button><button type="button" data-tkf="' + i + '" aria-label="Remove this rule">×</button></span>' : '').join('')
    : '<span class="rchip f"><button type="button" data-tkf="edit">' + plural(n, 'rule') + ' (' + (tree.op === 'or' ? 'any' : 'all') + ')</button><button type="button" data-tkf="all" aria-label="Remove the filter">×</button></span>');
  if ($('tRules')._h !== h) { $('tRules').innerHTML = h; $('tRules')._h = h; }
}
function tkFilterSheet() {
  if (!guard()) return;
  const tree = JSON.parse(JSON.stringify(tkTree())), first = tgProps().find(p => !p.builtin) || findProp('db-task', '$pe');
  if (!tree.rules.length) tree.rules.push({ p: first.id, op: OPS[filterKind(first)][0][0], v: '' });
  openSheet('<h3 id="sheetTitle">Filter the tasks</h3><p class="hint">Only the tasks that match are shown. Join the rules with “and” or “or”. A parent also counts for everything inside it.</p><div id="fEd" class="fed"></div><p class="hint" id="fN" role="status"></p>' +
    '<div class="btns"><button type="button" class="btn left" id="fClear">Clear all</button><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="fSave">Apply</button></div>', sh => {
    const count = () => { const t = T.filterTree(tree); sh.querySelector('#fN').textContent = treeCount(t) ? 'Matches ' + [...S.tasks.values()].filter(x => tkPass(x, t)).length + ' of ' + plural(S.tasks.size, 'open task') + '.' : ''; };
    filterEditor(sh.querySelector('#fEd'), 'db-task', tree, count); count();
    sh.addEventListener('click', e => { const b = e.target.closest('#fClear,#fSave'); if (!b) return; closeSheet(); setTkTree(b.id === 'fClear' ? {} : tree); });
  });
}
// the filter of the Tasks tab: a chip for each top group (one tap), and “Choose…” opens the folders to pick anything inside
function drawTFilter(fit) { // fit: the ids that pass the filter on properties, or null
  const box = $('tFilter'), cur = S.nodes.has(ui.tFilter) ? ui.tFilter : '', kids = kidsMap();
  const roots = (kids.get('') || []).filter(n => !n.arch && !(isProject(n) && n.finished));
  const tk = taskKids();
  const count = id => { // the open tasks the filter shows: those that belong there, with their subtasks
    const ids = new Set([id, ...T.descendants(id, kids)]), got = new Set();
    for (const t of S.tasks.values()) if (actsOf(t).some(a => ids.has(a))) { got.add(t.id); for (const d of T.descendants(t.id, tk)) if (S.tasks.has(d)) got.add(d); }
    return fit ? [...got].filter(x => fit.has(x)).length : got.size;
  };
  const chip = (id, label, icon, n, x) => '<button type="button" class="tfc' + (id === cur ? ' on' : '') + '" data-tf="' + esc(id) + '" aria-pressed="' + (id === cur) + '"' + (x ? ' title="Show all tasks again"' : '') + '>' + (icon || '') +
    '<span class="tfn">' + esc(label) + '</span>' + (n != null ? '<span class="tfk">' + n + '</span>' : '') + (x ? '<span class="tfx" aria-hidden="true">×</span>' : '') + '</button>';
  let h = chip('', 'All tasks', '', fit ? fit.size : S.tasks.size);
  if (cur && !roots.some(r => r.id === cur)) h += chip(cur, path(cur).join(' › '), ico(S.nodes.get(cur), true), count(cur), true);
  h += roots.map(r => [r, count(r.id)]).filter(([r, n]) => n || r.id === cur).map(([r, n]) => chip(r.id, r.name, ico(r, true), n)).join(''); // groups with no open task stay in “Choose…”
  h += '<button type="button" class="tfc tfmore" data-tf="@pick"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><span class="tfn">Choose…</span></button>';
  if (box.innerHTML !== h) {
    box.innerHTML = h;
    const on = box.querySelector('.tfc.on'); // scroll only when the chosen chip is out of sight
    if (on && (on.offsetLeft - box.offsetLeft < box.scrollLeft || on.offsetLeft - box.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth)) box.scrollLeft = Math.max(0, on.offsetLeft - box.offsetLeft - 40);
  }
}
function drawTasks() {
  const tree = tkTree(), fit = treeCount(tree) ? new Set([...S.tasks.values()].filter(t => tkPass(t, tree)).map(t => t.id)) : null;
  drawTFilter(fit); drawTkFilter(tree); tvFill('tgBy', tgBy(), tgByOptions()); $('tgArr').hidden = tgBy() === 'none';
  const srt = srtRules('tasks').length > 0; srtBtn('tasks');
  $('showDone').checked = !!ui.showDone;
  const filterIds = ui.tFilter && S.nodes.has(ui.tFilter) ? new Set([ui.tFilter, ...T.descendants(ui.tFilter, kidsMap())]) : null;
  const pass = t => (!filterIds || actsOf(t).some(x => filterIds.has(x))) && (!fit || !S.done.has(t.id) || tkPass(t, tree));
  // with a filter: the tasks that belong there, with their subtasks (a subtask whose parent is left out shows on its own)
  let open = [...S.tasks.values()];
  if (filterIds) { const tk = taskKids(), keep = new Set(); for (const t of open) if (pass(t)) { keep.add(t.id); for (const d of T.descendants(t.id, tk)) keep.add(d); } open = open.filter(t => keep.has(t.id)); }
  if (fit) open = open.filter(t => fit.has(t.id)); // each task on its own: a subtask shows only when it matches
  const ids = new Set(open.map(t => t.id));
  const kids = new Map();
  for (const [p, l] of T.childrenMap(open)) kids.set(p, l.filter(t => ids.has(t.id)));
  if (filterIds || fit) { const top = kids.get('') || []; for (const t of open) if (!top.includes(t) && !parentsOf(t).some(p => ids.has(p))) top.push(t); kids.set('', top); }
  const tt = taskTime();
  const n = now();
  // inside each group the tasks keep the order you give them (drag them, or Alt+↑/↓)
  const part = t => { const p = parentsOf(t).map(x => S.tasks.get(x)).filter(Boolean); return p.length ? p.map(x => x.title).join(', ') : ''; }; // its parent task is left out of the list
  const rows = (t, d, p) => { const ch = srtList('tasks', kids.get(t.id) || []); return taskRow(t, d, tt, ch.length > 0, false, srt ? undefined : p, d ? '' : part(t)) + (ch.length && !ui.tclosed[t.id] ? ch.map(c => rows(c, d + 1, t.id)).join('') : ''); };
  const M = tgModel(tgBy()), tops = srtList('tasks', kids.get('') || []).map(t => [t, M.keysOf(t)]);
  let html = '', nh = 0, th = 0;
  for (const g of tgLayout(M)) {
    const list = tops.filter(([, ks]) => ks.some(k => g.keys.includes(k))).map(x => x[0]); if (!list.length) continue;
    if (g.hide) { nh++; th += list.length; continue; }
    const shut = !!(ui.tgc || {})[M.id + '/' + g.id], id = esc(g.id), hex = g.parts.length === 1 && g.parts[0].hex;
    if (M.by !== 'none') html += '<div class="sec tgs' + (M.by === 'date' && g.keys.every(k => k === 'overdue') ? ' over' : '') + '" data-tg="' + id + '"><button type="button" class="tgt" data-tgt="' + id + '" aria-expanded="' + !shut + '">' + chevSVG + (hex ? '<i class="sw" style="background:' + hex + '"></i>' : '') + '<b>' + esc(g.title) + '</b> <span>' + list.length + '</span></button>' +
      '<button type="button" class="tgm" data-tgm="' + id + '" aria-label="Arrange the group “' + esc(g.title) + '”">' + dotsSVG + '</button></div>';
    if (!shut) html += list.map(t => rows(t, 0, '')).join('');
  }
  if (nh) html += '<button type="button" class="btn sm tghid" data-tghid>' + plural(nh, 'group') + ' hidden, with ' + plural(th, 'task') + '</button>';
  $('tlist').innerHTML = html || '<p class="empty">' + (!S.ready ? 'Loading…' : fit ? 'No open task matches the filter. <button type="button" class="btn sm" data-tgclear>Clear the filter</button>' : filterIds ? 'No open tasks here.' : 'No open tasks. Tap “New task” to add one.') + '</p>';
  if (ui.showDone) {
    const done = [...S.done.values()].filter(pass).sort((a, b) => b.done - a.done);
    $('tdone').innerHTML = '<div class="sec">Finished <span>' + done.length + '</span></div>' + (done.length ? done.slice(0, ui.doneN).map(t =>
      '<div class="task done"><button type="button" class="tick" data-do="untick" data-id="' + esc(t.id) + '" aria-label="Mark “' + esc(t.title) + '” as not done"><i></i></button>' +
      '<button type="button" class="tb" data-do="donesheet" data-id="' + esc(t.id) + '"><span class="tt">' + esc(t.title) + listNo(t) + '</span><span class="tm">Done ' + esc(shortDay(t.done)) + ' at ' + esc(hm(t.done)) + (actsOf(t).some(x => S.nodes.has(x)) ? ' · ' + esc(actsOf(t).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ')) : '') +
      (tt.get(t.id) ? ' · ⏱ ' + T.fmtDur(tt.get(t.id)) : '') + '</span></button>' + tmoreBtn(t) + '</div>').join('') +
      (done.length > ui.doneN ? '<button type="button" class="btn" data-do="moredone" style="margin-top:10px">Show more</button>' : '') : '<p class="hint">None yet.</p>');
  } else $('tdone').innerHTML = '';
  drawSelBar('k');
}

function drawNotes() {
  const tree = nTree(), { list: l0, base, on } = noteRows(), ps = ntShown(), q = ui.nq.trim(), some = !!(q || treeCount(tree) || on.length);
  const list = srtList('notes', l0.sort((a, b) => b.updated - a.updated));
  drawNoteTools(tree); srtBtn('notes');
  $('nlist').innerHTML = list.length ? '<div class="ncards">' + list.map(n => {
    const ls = parentIds(n), l = ls.length ? anyItem(ls[0]) : null;
    const cover = T.noteImages(n.body)[0];
    return '<button type="button" class="ncard" data-note="' + esc(n.id) + '"' + (ui.nsel ? ' aria-pressed="' + ui.nsel.has(n.id) + '"' : '') + '><span class="nbox" aria-hidden="true"></span>' + (cover ? '<img class="ncover" data-img="' + esc(cover) + '" alt="">' : '') + '<b>' + esc(n.title || 'Untitled note') + '</b><p>' + esc(T.notePreview(n.body, 160) || 'Empty') + '</p>' + noteBits(n, ps) +
      '<small>' + (l ? '<span class="tag" style="--c:' + T.safeColor(S.nodes.has(l.id) ? l.color : '#78909c') + '">' + esc(itemName(l)) + '</span> ' + (ls.length > 1 ? '+' + (ls.length - 1) + ' ' : '') : '') + esc(shortDay(n.updated)) + '</small></button>';
  }).join('') + '</div>' : '<p class="empty">' + (!S.ready ? 'Loading…' : some && S.notes.size ? 'No note matches' + (q ? ' “' + esc(q) + '”' : '') + (treeCount(tree) || on.length ? ' what you chose' : '') + '. <button type="button" class="btn sm" data-nclear>Show all the notes</button>' : 'No notes yet. A note can stand alone, or have a parent: a category, a project, an activity or a task.') + '</p>';
  fillImages($('nlist'));
  drawSelBar('n');
}

/* ---------- Completed (2.17): ticked tasks and finished projects ---------- */
function dayHead(ms) {
  const d = T.dayStart(ms), t = T.dayStart(now());
  return d === t ? 'Today' : d === T.addDays(t, -1) ? 'Yesterday' : dayTitle(ms);
}
function reopenDone(id) {
  const t = S.done.get(id); if (!t) return;
  untick(id);
  toast('Back in your open tasks: ' + t.title, 'Undo', () => { if (S.tasks.has(id)) { Store.delTask(id); Store.putDone(t); } });
}
function reopenProject(id) {
  const n = S.nodes.get(id); if (!n || !n.finished) return;
  const was = n.finished;
  putNode({ ...n, finished: null });
  toast('“' + n.name + '” is open again.', 'Undo', () => { const x = S.nodes.get(id); if (x) putNode({ ...x, finished: was }); });
}
function drawCompleted() {
  const qi = $('cq'); if (document.activeElement !== qi && qi.value !== ui.cq) qi.value = ui.cq;
  const k = ['all', 'tasks', 'projects'].includes(ui.ck) ? ui.ck : 'all';
  for (const b of document.querySelectorAll('#cKinds [data-ck]')) b.setAttribute('aria-pressed', String(b.dataset.ck === k));
  const q = ui.cq.trim().toLowerCase(), tt = taskTime();
  const where = x => { const a = actsOf(x).filter(y => S.nodes.has(y)); return a.length ? a.map(y => path(y).join(' › ')).join(' · ') : ''; };
  let items = [];
  if (k !== 'projects') for (const t of S.done.values()) items.push({ p: false, at: t.done, x: t, name: t.title, sub: where(t) });
  if (k !== 'tasks') for (const n of S.nodes.values()) if (isProject(n) && n.finished) items.push({ p: true, at: n.finished, x: n, name: n.name, sub: path(n.id).slice(0, -1).join(' › ') });
  if (q) items = items.filter(i => (i.name + '\n' + i.sub).toLowerCase().includes(q));
  items.sort((a, b) => b.at - a.at);
  const nt = items.filter(i => !i.p).length, np = items.length - nt;
  $('cSum').textContent = !S.ready || !items.length ? '' : [nt ? plural(nt, 'task') : '', np ? plural(np, 'project') : ''].filter(Boolean).join(' and ') + (q ? ' match.' : ' finished.');
  if (!items.length) { $('clist').innerHTML = '<p class="empty">' + (!S.ready ? 'Loading…' : q ? 'Nothing finished matches “' + esc(ui.cq.trim()) + '”.' : k === 'projects' ? 'No finished projects yet. Mark a project as finished and it lands here.' : 'Nothing finished yet. Tick a task, or mark a project as finished, and it lands here.') + '</p>'; return; }
  let html = '', day = null;
  const dots = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
  for (const i of items.slice(0, ui.cN)) {
    const d = T.dayStart(i.at);
    if (d !== day) { day = d; const n = items.filter(j => T.dayStart(j.at) === d).length; html += '<div class="sec">' + esc(dayHead(i.at)) + ' <span>' + n + '</span></div>'; }
    const x = i.x, id = esc(x.id);
    if (i.p) html += '<div class="task done crow proj" data-id="' + id + '"><button type="button" class="tick" data-c="reopenp" aria-label="Reopen “' + esc(x.name) + '”"><i></i></button>' +
      '<button type="button" class="tb" data-c="open"><span class="tt"><span class="ckind">Project</span>' + esc(x.name) + listNo(x) + '</span><span class="tm">Finished at ' + esc(hm(i.at)) + (i.sub ? ' · ' + esc(i.sub) : '') + '</span></button>' +
      '<button type="button" class="cmore" data-c="menu" aria-label="More for “' + esc(x.name) + '”">' + dots + '</button></div>';
    else html += '<div class="task done crow" data-id="' + id + '"><button type="button" class="tick" data-c="reopen" aria-label="Mark “' + esc(x.title) + '” as not done"><i></i></button>' +
      '<button type="button" class="tb" data-c="open"><span class="tt">' + esc(x.title) + listNo(x) + '</span><span class="tm">Done at ' + esc(hm(i.at)) + (i.sub ? ' · ' + esc(i.sub) : '') + (tt.get(x.id) ? ' · ⏱ ' + T.fmtDur(tt.get(x.id)) : '') + '</span></button>' +
      '<button type="button" class="cmore" data-c="menu" aria-label="More for “' + esc(x.title) + '”">' + dots + '</button></div>';
  }
  if (items.length > ui.cN) html += '<button type="button" class="btn" data-c="more" style="margin-top:12px">Show more</button>';
  $('clist').innerHTML = html;
}

/* ---------- the Trash view ---------- */
const TRASH_WHAT = { task: 'Task', tasks: 'Tasks', group: 'Group', groups: 'Groups', project: 'Project', activity: 'Activity', activities: 'Activities', note: 'Note', notes: 'Notes', session: 'Session',
  records: 'Records', tag: 'Tag', database: 'Database', entry: 'Entry', entries: 'Entries', template: 'Template' };
const TRASH_KIND_NAME = { nodes: ['item', 'items'], tasks: ['task', 'tasks'], done: ['finished task', 'finished tasks'], notes: ['note', 'notes'], sessions: ['session', 'sessions'], tags: ['tag', 'tags'], dbs: ['database', 'databases'], entries: ['entry', 'entries'] };
function trashIcon(what) {
  const p = /^task/.test(what) ? '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.3 12.3l2.6 2.6 4.8-5.6"/>'
    : /^(group|project)/.test(what) ? '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'
    : /^activit/.test(what) ? '<circle cx="12" cy="12" r="8.5"/><path d="M10.2 8.6v6.8l5.4-3.4z"/>'
    : /^note/.test(what) ? '<path d="M7 3.5h6.8l4.7 4.7V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.8v4.7h4.7"/>'
    : what === 'session' || what === 'records' ? '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'
    : what === 'tag' ? '<path d="M3.8 12.2V4.8a1 1 0 0 1 1-1h7.4l8 8-8.4 8.4z"/><circle cx="8.3" cy="8.3" r="1.4"/>'
    : '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M9.5 9.5v10"/>';
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
}
function trashCounts(t) {
  const c = {};
  for (const i of t.items) { const k = i.k === 'nodes' ? (i.v.kind === 'group' ? (i.v.nature === 'project' ? 'project' : 'group') : 'activity') : i.k; c[k] = (c[k] || 0) + 1; }
  const names = { group: ['group', 'groups'], project: ['project', 'projects'], activity: ['activity', 'activities'], ...TRASH_KIND_NAME };
  return Object.entries(c).map(([k, n]) => n + ' ' + (names[k] || [k, k])[n === 1 ? 0 : 1]);
}
function drawTrash() {
  const qi = $('xq'); if (document.activeElement !== qi && qi.value !== ui.xq) qi.value = ui.xq;
  const q = ui.xq.trim().toLowerCase();
  let list = [...S.trash.values()].sort((a, b) => b.at - a.at);
  $('xEmpty').disabled = !list.length;
  if (q) list = list.filter(t => (t.label + '\n' + (TRASH_WHAT[t.what] || '') + '\n' + t.items.map(i => i.v.title || i.v.name || '').join('\n')).toLowerCase().includes(q));
  if (!list.length) { $('xlist').innerHTML = '<p class="empty">' + (!S.ready ? 'Loading…' : q ? 'Nothing in the Trash matches “' + esc(ui.xq.trim()) + '”.' : 'The Trash is empty. What you delete waits here, so you can bring it back.') + '</p>'; return; }
  const bin = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M10 10.5v6.5M14 10.5v6.5"/></svg>';
  let html = '', day = null;
  for (const t of list) {
    const d = T.dayStart(t.at);
    if (d !== day) { day = d; html += '<div class="sec">' + esc(dayHead(t.at)) + ' <span>' + list.filter(j => T.dayStart(j.at) === d).length + '</span></div>'; }
    const cnt = t.items.length > 1 ? ' · ' + trashCounts(t).join(', ') : '';
    html += '<div class="xrow" data-id="' + esc(t.id) + '"><span class="xico">' + trashIcon(t.what) + '</span>' +
      '<button type="button" class="xtx linkish" data-x="what" style="border:0;background:none;padding:0;text-align:start;color:inherit"><b>' + esc(t.label || 'Untitled') + '</b><small>' + esc((TRASH_WHAT[t.what] || 'Item') + ' · deleted at ' + hm(t.at) + cnt) + '</small></button>' +
      '<button type="button" class="btn xres" data-x="restore">Restore</button>' +
      '<button type="button" class="xdel" data-x="forget" aria-label="Delete “' + esc(t.label || 'this') + '” forever" title="Delete forever">' + bin + '</button></div>';
  }
  $('xlist').innerHTML = html;
}
// what a Trash entry holds, before you restore it
function trashSheet(id) {
  const t = S.trash.get(id); if (!t) return;
  const order = ['dbs', 'nodes', 'tasks', 'done', 'notes', 'entries', 'tags', 'sessions'];
  const rows = [...t.items].sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k)).slice(0, 60).map(i => {
    const v = i.v, name = i.k === 'sessions' ? path(v.a).join(' › ') + ', ' + shortDay(v.s) + ' ' + hm(v.s) + ' – ' + hm(v.e) : (v.title || v.name || 'Untitled');
    return '<li>' + esc(name) + (v.no ? ' <span class="hint">#' + v.no + '</span>' : '') + '</li>';
  }).join('');
  openSheet('<h3 id="sheetTitle">' + esc(t.label || 'In the Trash') + '</h3><p class="hint" style="margin-top:-6px">' + esc((TRASH_WHAT[t.what] || 'Item') + ' · deleted ' + dayTitle(t.at) + ' at ' + hm(t.at)) + '</p>' +
    '<p style="margin:10px 0 4px">' + esc(trashCounts(t).join(', ')) + '</p><ul class="xitems">' + rows + (t.items.length > 60 ? '<li class="hint">and ' + (t.items.length - 60) + ' more</li>' : '') + '</ul>' +
    '<div class="btns"><button type="button" class="btn warn left" id="xsForget">Delete forever</button><button type="button" class="btn" data-x>Close</button><button type="button" class="btn pri" id="xsBack">Restore</button></div>', sh => {
    sh.querySelector('#xsBack').addEventListener('click', () => { closeSheet(); restoreTrash(id); });
    sh.querySelector('#xsForget').addEventListener('click', () => confirmSheet('Delete forever?', '“' + (t.label || 'This') + '” can’t be restored after this.', [{ label: 'Delete forever', cls: 'warn', fn: () => { forgetTrash([id]); toast('Deleted forever.'); } }]));
  });
}

// Records: every session (of an activity, or of a task with a timer), and every task ticked off without a timer.
function records() {
  const out = [], withSes = new Set();
  for (const r of S.sessions.values()) { out.push({ key: 's:' + r.id, kind: 's', type: recType(r), at: r.s, a: r.a, r }); if (r.k) withSes.add(r.k); }
  for (const t of S.done.values()) if (!withSes.has(t.id)) out.push({ key: 'd:' + t.id, kind: 'd', type: 'task', at: t.done, a: t.a, t });
  return out.sort((x, y) => y.at - x.at);
}
function recHTML(x, sel) {
  const typ = REC_NAME[x.type], tcls = REC_CLS[x.type];
  let name, sub, time, dur, extra, icon;
  if (x.kind === 's') {
    const r = x.r, p = path(r.a), a = S.nodes.get(r.a);
    const task = r.k ? (S.tasks.get(r.k) || S.done.get(r.k)) : null;
    name = r.k ? (task ? task.title : r.kt || 'A task') : p[p.length - 1];
    sub = r.k ? (r.a ? p.join(' › ') : 'No activity') : p.slice(0, -1).join(' › ');
    time = hm(r.s) + ' – ' + hm(r.e) + (T.dayStart(r.s) !== T.dayStart(r.e) ? ' (next day)' : '');
    dur = T.fmtDur(r.e - r.s);
    extra = ((r.t || []).length ? tagChips(r.t) + ' ' : '') + (r.c ? esc(r.c) : '');
    icon = ico(a || { name }, true);
  } else {
    const t = x.t, a = S.nodes.get(t.a);
    name = t.title; sub = actsOf(t).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ') || 'No activity';
    time = 'Done at ' + hm(t.done); dur = sel ? '—' : '<span class="addt">+ time</span>';
    extra = t.note ? esc(T.notePreview(t.note, 120)) : '';
    icon = ico(a || { name }, true);
  }
  return '<button type="button" class="rec" data-key="' + esc(x.key) + '" data-day="' + T.dayKey(x.at) + '"' + (sel ? ' aria-pressed="' + sel.has(x.key) + '"' : '') + '>' +
    '<span class="box"></span><span class="ty ' + tcls + '">' + typ + '</span>' + icon +
    '<span class="nm">' + esc(name) + listNo(x.kind === 's' ? x.r : x.t) + '<small><span class="ty2 ' + tcls + '">' + typ + '</span>' + (sub ? ' ' + esc(sub) : '') + '</small></span>' +
    '<span class="tm">' + time + '</span><span class="du">' + dur + '</span><span class="ex">' + extra + '</span></button>';
}
/* ---------- running timers at the top of the records (2.31) ---------- */
function liveHTML(raw, off) {
  const t = runView(raw), k = t.k ? (S.tasks.get(t.k) || S.done.get(t.k)) : null, a = S.nodes.get(t.a), p = path(t.a), typ = REC_NAME[recType(t)], tcls = REC_CLS[recType(t)];
  const name = t.k ? (k ? k.title : 'A task') : p[p.length - 1], sub = t.k ? (t.a ? p.join(' › ') : 'No activity') : p.slice(0, -1).join(' › ');
  return '<div class="livew"><button type="button" class="rec live" data-live="' + esc(t.id) + '"' + (off ? ' disabled' : '') + '><span class="box"></span><span class="ty ' + tcls + '">' + typ + '</span>' + ico(a || { name }, true) +
    '<span class="nm">' + esc(name) + '<small><span class="ty2 ' + tcls + '">' + typ + '</span>' + (sub ? ' ' + esc(sub) : '') + '</small></span>' +
    '<span class="tm">' + (T.dayStart(t.s) === T.dayStart(now()) ? '' : esc(shortDate(t.s)) + ', ') + hm(t.s) + ' – now</span><span class="du">' + T.fmtClock(now() - t.s) + '</span>' +
    '<span class="ex">' + ((t.t || []).length ? tagChips(t.t) + ' ' : '') + (t.c ? esc(t.c) : '') + '</span></button>' +
    (off ? '' : '<button type="button" class="btn hot sm" data-livestop="' + esc(t.id) + '" aria-label="Stop “' + esc(name) + '”">Stop</button>') + '</div>';
}
// a running timer opened from the records: its start, comment and tags, and Stop
function liveSheet(tid) {
  if (!guard()) return;
  const raw = S.running.get(tid); if (!raw) return;
  const t = runView(raw), a = S.nodes.get(t.a), name = runName(t); let s = t.s, tags = [...(t.t || [])];
  openSheet('<h3 id="sheetTitle">Running now</h3><form novalidate><div class="prevcard" id="lvPrev"></div>' + dtField('lvS', 'Started at') +
    '<label class="f">Comment<textarea id="lvC"></textarea></label><div class="f">Tags<div id="lvTags">' + tagPicks(tags) + '</div></div><p class="err" id="lvErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn warn left" id="lvDrop">Cancel the timer</button><button type="button" class="btn" data-x>Close</button><button type="button" class="btn hot" id="lvStop">Stop</button><button type="submit" class="btn pri">Save</button></div></form>', sh => {
    const q = x => sh.querySelector(x); q('#lvC').value = t.c || '';
    bindPicks(q('#lvTags'), () => tags, v => { tags = v; });
    const show = () => {
      const ok = s <= now(); setDT(q('#lvS'), s);
      q('#lvPrev').innerHTML = ico(a || { name }) + '<span class="pn"><b>' + esc(name) + '</b><small>since ' + (T.dayStart(s) === T.dayStart(now()) ? '' : esc(shortDate(s)) + ', ') + hm(s) + '</small></span><span class="pd' + (ok ? '' : ' bad') + '">' + (ok ? T.fmtClock(now() - s) : 'Later than now') + '</span>';
      if (ok) q('#lvErr').hidden = true;
    };
    show();
    const iv = setInterval(() => { if (!sh.isConnected || !q('#lvPrev')) return clearInterval(iv); const d = q('#lvPrev .pd'); if (d && s <= now()) d.textContent = T.fmtClock(now() - s); }, 1000);
    dtWire(q('#lvS'), 'Started at', { get: () => s, set: v => { s = v; show(); }, show });
    q('form').addEventListener('click', ev => { const b = ev.target.closest('.qrow button'); if (!b) return; if (b.dataset.qm) s += (+b.dataset.qm) * 60000; else if (b.hasAttribute('data-qnow')) s = now(); show(); });
    const save = () => { // false: the start isn't possible; null: it was stopped meanwhile, on another device for example
      if (!Number.isFinite(s) || s > now()) { q('#lvErr').textContent = 'Pick a start time that has already passed.'; q('#lvErr').hidden = false; return false; }
      const c = S.running.get(tid), text = q('#lvC').value; onCloseFn = null; closeSheet();
      if (!c) { toast('This timer was already stopped. Its record is in the list.'); return null; }
      clearTimeout(runSaveT[tid]); const v = { ...runView(c), s, c: text, t: tags }; delete runPatch[tid]; Store.putTimer(v); return true;
    };
    q('form').addEventListener('submit', ev => { ev.preventDefault(); save(); });
    q('#lvStop').addEventListener('click', () => { if (save()) stopTimer(tid); });
    q('#lvDrop').addEventListener('click', () => { onCloseFn = null; closeSheet(); cancelTimer(tid); });
  }, { noFocus: true });
}
function drawHist() {
  setOptions($('hAct'), nodeOptions(ui.hAct, { top: 'All activities and groups' }), S.nodes.has(ui.hAct) ? ui.hAct : '');
  $('hType').value = ui.hType || '';
  let list = records();
  if (ui.hAct && S.nodes.has(ui.hAct)) { const ids = new Set([ui.hAct, ...T.descendants(ui.hAct, kidsMap())]); list = list.filter(x => (x.kind === 's' ? sesActs(x.r) : actsOf(x.t)).some(y => ids.has(y))); }
  if (ui.hType) list = list.filter(x => x.type === ui.hType);
  let live = runList().sort((x, y) => y.s - x.s);
  if (ui.hAct && S.nodes.has(ui.hAct)) { const ids = new Set([ui.hAct, ...T.descendants(ui.hAct, kidsMap())]); live = live.filter(t => sesActs(t).some(y => ids.has(y))); }
  if (ui.hType) live = live.filter(t => recType(t) === ui.hType);
  const days = new Map(); let more = false;
  for (const x of list) {
    const k = T.dayKey(x.at);
    if (!days.has(k)) { if (days.size >= ui.hDays) { more = true; break; } days.set(k, []); }
    days.get(k).push(x);
  }
  const sel = ui.sel;
  if (sel) { const keys = new Set(records().map(x => x.key)); for (const k of [...sel]) if (!keys.has(k)) sel.delete(k); }
  $('v-history').classList.toggle('selmode', !!sel);
  const head = '<div class="rec rhead" aria-hidden="true"><span class="box"></span><span class="ty">Type</span><span class="ico sm" style="visibility:hidden"></span><span class="nm">Name</span><span class="tm">Time</span><span class="du">Duration</span><span class="ex">Tags and comment</span></div>';
  const run = live.length ? '<div class="day livehd"><b>Running now</b><span class="dr"><span>' + plural(live.length, 'timer') + '</span></span></div>' + live.map(t => liveHTML(t, !!sel)).join('') : '';
  $('hist').innerHTML = days.size || run ? head + run + [...days.values()].map(xs => {
    const k = T.dayKey(xs[0].at), all = sel && xs.every(x => sel.has(x.key));
    const t = xs.reduce((n, x) => n + (x.kind === 's' ? x.r.e - x.r.s : 0), 0), nd = xs.filter(x => x.type === 'task').length;
    return '<div class="day"><b>' + esc(dayTitle(xs[0].at)) + '</b><span class="dr"><span>' + [t ? T.fmtDur(t) : '', nd ? plural(nd, 'task') : ''].filter(Boolean).join(' · ') + '</span>' +
      (sel ? '<button type="button" class="btn sm" data-selday="' + k + '">' + (all ? 'Unselect day' : 'Select day') + '</button>' : '') + '</span></div>' +
      xs.map(x => recHTML(x, sel)).join('');
  }).join('') : '<p class="empty">' + (!S.ready ? 'Loading…' : ui.hAct || ui.hType ? 'No records match these filters.' : 'No records yet. Start a timer, add a session, or tick off a task.') + '</p>';
  $('hMore').hidden = !more;
  $('hSel').hidden = !!sel; $('hSelHelp').hidden = !sel;
  const bar = $('hBar');
  bar.hidden = !sel;
  if (sel) {
    const n = sel.size, off = n ? '' : ' disabled', nses = [...sel].filter(k => k[0] === 's').length;
    const h = '<b>' + (n ? plural(n, 'record') + ' selected' : 'None selected') + '</b>' +
      '<button type="button" class="btn sm" data-bulk="all">Select all shown</button>' +
      '<button type="button" class="btn sm" data-bulk="none"' + off + '>Deselect all</button>' +
      '<button type="button" class="btn sm" data-bulk="act"' + off + '>Activity</button>' +
      '<button type="button" class="btn sm" data-bulk="tags"' + (nses ? '' : ' disabled title="Only sessions have tags"') + '>Tags</button>' +
      '<button type="button" class="btn sm warn" data-bulk="del"' + off + '>Delete</button>' +
      '<button type="button" class="btn sm pri" data-bulk="done">Close</button>';
    if (bar.dataset.sig !== h) { bar.innerHTML = h; bar.dataset.sig = h; }
  }
}

/* ---------- a finished task: when it was finished, and the time it took if you want it (2.35) ---------- */
function doneSheet(id) {
  const t = S.done.get(id); if (!t) return;
  let at = t.done, len = 0; const had = [...S.sessions.values()].filter(r => r.k === id), hadT = had.reduce((n, r) => n + r.e - r.s, 0), a0 = S.nodes.get(t.a);
  openSheet('<h3 id="sheetTitle">Finished task' + (t.no ? ' ' + idNo(t) : '') + '</h3><form novalidate><div class="prevcard" id="dPrev" aria-live="polite"></div>' +
    '<p class="hint" style="margin-top:-6px">' + esc(actsOf(t).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ') || 'No activity') + (had.length ? ' · ' + T.fmtDur(hadT) + ' already tracked in ' + plural(had.length, 'record') : '') + '</p>' +
    dtField('dAt', 'Finished at (end)') +
    '<div class="f">' + (had.length ? 'Add more time' : 'How long it took') + '<div class="quick dlen"><button type="button" class="btn sm" data-dlen="0">Not timed</button>' + DURS.map(([m, l]) => '<button type="button" class="btn sm" data-dlen="' + m + '">' + l + '</button>').join('') + '</div>' +
      '<div class="durin"><label><input type="text" inputmode="numeric" id="dH" maxlength="3" aria-label="Hours"> h</label><label><input type="text" inputmode="numeric" id="dM" maxlength="4" aria-label="Minutes"> min</label></div></div>' +
    dtField('dSt', 'Started at') +
    '<p class="hint" style="margin-top:-4px">Give the length or the start: the other follows. The time then counts in its activity and in Totals.</p>' +
    (t.note ? '<p>' + esc(t.note) + '</p>' : '') +
    '<p class="err" id="dErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn warn left" id="dDel">Delete</button><button type="button" class="btn" id="dUn">Mark as not done</button><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Save</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    const bad = () => at > now() + 60000 ? 'That time is in the future.' : len < 0 ? 'The start has to be before the end.' : '';
    const show = src => {
      setDT(q('#dAt'), at);
      setDT(q('#dSt'), len ? at - len : null);
      for (const b of sh.querySelectorAll('[data-dlen]')) b.setAttribute('aria-pressed', String(+b.dataset.dlen * 60000 === len));
      if (src !== 'typed') { const m = Math.max(0, Math.round(len / 60000)); q('#dH').value = len > 0 ? Math.floor(m / 60) : ''; q('#dM').value = len > 0 ? m % 60 : ''; }
      q('#dPrev').innerHTML = (a0 ? ico(a0) : taskIco) + '<span class="pn"><b>' + esc(t.title) + '</b><small>' + (len > 0 ? (T.dayStart(at - len) === T.dayStart(at) ? '' : esc(shortDate(at - len)) + ', ') + fmtHMS(at - len) + ' – ' + fmtHMS(at) : 'Done at ' + fmtHMS(at)) + '</small></span><span class="pd' + (len < 0 ? ' bad' : '') + '">' + (len > 0 ? durText(len) : len < 0 ? 'Start after end' : 'No time') + '</span>';
      q('#dErr').textContent = bad(); q('#dErr').hidden = !bad();
    };
    dtWire(q('#dAt'), 'Finished at', { get: () => at, set: v => { at = v; show(); }, show });
    dtWire(q('#dSt'), 'Started at', { get: () => at - (len || 30 * 60000), set: v => { len = at - v; show(); }, show });
    q('form').addEventListener('click', ev => {
      const d = ev.target.closest('[data-dlen]'); if (d) { len = +d.dataset.dlen * 60000; show(); return; }
      const b = ev.target.closest('.qrow button'); if (!b) return; const st = b.closest('.qrow').dataset.q === 'dSt';
      if (st) len = b.dataset.qm ? len - (+b.dataset.qm) * 60000 : at - now(); // the start moves, the end stays
      else if (b.dataset.qm) at += (+b.dataset.qm) * 60000; else if (b.hasAttribute('data-qnow')) at = now();
      show();
    });
    for (const i of ['#dH', '#dM']) q(i).addEventListener('input', () => { const n = s => { const x = parseFloat(String(s).replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : 0; }; len = Math.round((n(q('#dH').value) * 60 + n(q('#dM').value)) * 60000); show('typed'); });
    q('form').addEventListener('submit', ev => {
      ev.preventDefault();
      if (bad()) { show(); return; }
      onCloseFn = null; closeSheet();
      const cur = S.done.get(id); if (!cur || (at === cur.done && !len)) return;
      if (at !== cur.done) Store.putDone({ ...cur, done: at });
      if (!len) { toast('Finished time changed to ' + dayTitle(at) + ' at ' + hm(at) + '.', 'Undo', () => Store.putDone(cur)); return; }
      const rid = T.uid('r'); Store.putSession({ id: rid, a: cur.a || null, k: id, kt: cur.title, s: at - len, e: at, c: '', t: [] });
      toast(durText(len) + ' added to “' + cur.title + '”, ' + hm(at - len) + ' – ' + hm(at) + '.', 'Undo', () => { Store.delSession(rid); if (S.done.has(id)) Store.putDone(cur); toast('The time is gone again.'); });
    });
    show();
    sh.querySelector('#dUn').addEventListener('click', () => { onCloseFn = null; closeSheet(); untick(id); toast('Back in your tasks: ' + t.title, 'Undo', () => tick(id)); });
    sh.querySelector('#dDel').addEventListener('click', () => confirmSheet('Delete this task?', '“' + t.title + '” leaves your records and goes to the Trash.', [{ label: 'Delete', cls: 'warn', fn: () => deleteDone(id) }]));
  }, { noFocus: true });
}

/* ---------- selecting several records ---------- */
function selItems() {
  const out = { ses: [], done: [] };
  for (const k of ui.sel || []) { const id = k.slice(2); if (k[0] === 's') { const r = S.sessions.get(id); if (r) out.ses.push(r); } else { const t = S.done.get(id); if (t) out.done.push(t); } }
  return out;
}
function toggleSel(key, range) {
  const sel = ui.sel; if (!sel) return;
  if (range && ui.selLast && ui.selLast !== key) {
    const keys = [...document.querySelectorAll('#hist .rec[data-key]')].map(b => b.dataset.key);
    const a = keys.indexOf(ui.selLast), b = keys.indexOf(key);
    if (a >= 0 && b >= 0) { for (const x of keys.slice(Math.min(a, b), Math.max(a, b) + 1)) sel.add(x); ui.selLast = key; drawHist(); return; }
  }
  if (sel.has(key)) sel.delete(key); else sel.add(key);
  ui.selLast = key; drawHist();
}
function bulkChange(fnSes, fnDone, msg) {
  const { ses, done } = selItems(); if (!ses.length && !done.length) return;
  const bs = ses.map(r => ({ ...r })), bd = done.map(t => ({ ...t }));
  if (fnSes) for (const r of ses) Store.putSession(fnSes(r));
  if (fnDone) for (const t of done) Store.putDone(fnDone(t));
  toast(msg, 'Undo', () => { for (const r of bs) Store.putSession(r); for (const t of bd) Store.putDone(t); toast('Changes undone.'); });
}
function bulkActivity() {
  const { ses, done } = selItems(), n = ses.length + done.length; if (!n) return;
  openSheet('<h3 id="sheetTitle">Change the activity</h3><form novalidate><p class="hint">For the ' + plural(n, 'selected record') + '.</p>' +
    '<label class="f">Activity<select id="bA">' + nodeOptions('', { top: 'No activity' }) + '</select></label>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Apply</button></div></form>', sh => {
    sh.querySelector('form').addEventListener('submit', ev => {
      ev.preventDefault();
      const a = sh.querySelector('#bA').value || null;
      onCloseFn = null; closeSheet();
      bulkChange(r => ({ ...r, a }), t => ({ ...t, a }), 'Activity changed for ' + plural(n, 'record') + '.');
    });
  });
}
function bulkTags() {
  const { ses, done } = selItems(), n = ses.length; if (!n) return;
  let picked = [];
  openSheet('<h3 id="sheetTitle">Tags</h3><p class="hint">Pick tags, then add them to the ' + plural(n, 'selected session') + ' or remove them.' + (done.length ? ' Tasks ticked off without a timer have no tags, so they’re left as they are.' : '') + '</p>' +
    '<div id="bTags">' + tagPicks([]) + '</div><p class="err" id="bErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn" id="bRem">Remove from all</button><button type="button" class="btn pri" id="bAdd">Add to all</button></div>', sh => {
    bindPicks(sh.querySelector('#bTags'), () => picked, v => { picked = v; });
    const go = add => {
      if (!picked.length) { const er = sh.querySelector('#bErr'); er.textContent = 'Pick at least one tag.'; er.hidden = false; return; }
      const ids = [...picked];
      onCloseFn = null; closeSheet();
      bulkChange(r => ({ ...r, t: add ? [...new Set([...(r.t || []), ...ids])] : (r.t || []).filter(x => !ids.includes(x)) }), null,
        (add ? 'Tags added to ' : 'Tags removed from ') + plural(n, 'session') + '.');
    };
    sh.querySelector('#bAdd').addEventListener('click', () => go(true));
    sh.querySelector('#bRem').addEventListener('click', () => go(false));
  });
}
function bulkDelete() {
  const { ses, done } = selItems(), n = ses.length + done.length; if (!n) return;
  confirmSheet('Delete ' + plural(n, 'record') + '?', 'They go to the Trash, where you can restore them.', [{ label: 'Delete', cls: 'warn', fn: () => {
    const tid = toTrash(n > 1 ? 'records' : ses.length ? 'session' : 'task', plural(n, 'record'), [...ses.map(r => ['sessions', r]), ...done.map(t => ['done', t])]);
    for (const r of ses) Store.delSession(r.id);
    for (const t of done) Store.delDone(t.id);
    ui.sel.clear(); ui.selLast = null;
    trashToast(tid, plural(n, 'record') + ' moved to the Trash.');
  } }]);
}

const RANGES = [['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['all', 'All time'], ['custom', 'Pick dates']];
function rangeBounds() {
  const n = now();
  switch (ui.range) {
    case 'today': return [T.dayStart(n), n + 1];
    case 'week': return [T.weekStart(n), n + 1];
    case 'month': return [T.monthStart(n), n + 1];
    case 'year': return [T.yearStart(n), n + 1];
    case 'all': return [0, n + 1];
    default: {
      let f = T.dateMs(ui.from), t = T.dateMs(ui.to);
      if (!Number.isFinite(f)) f = T.monthStart(n);
      if (!Number.isFinite(t)) t = T.dayStart(n);
      return [f, T.addDays(t, 1)];
    }
  }
}
/* ---------- Totals: an interactive report ---------- */
// A period (step back and forth through earlier ones), time or tasks done, and a chart. Click anything to go inside:
// groups → their groups and activities → an activity's tasks → a task's subtasks. Every chart has its table below.
const REP_CHARTS = [['bars', 'Bars'], ['columns', 'Columns'], ['lines', 'Lines'], ['pie', 'Pie'], ['donut', 'Donut'], ['sunburst', 'Sunburst'], ['treemap', 'Treemap'], ['calendar', 'Calendar']];
const REP_ICONS = {
  bars: '<path d="M4 6h11M4 12h16M4 18h7"/>', columns: '<path d="M6 20v-8M12 20V5M18 20v-5"/>', lines: '<path d="M3 17l5-6 4 3 7-8"/>',
  pie: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.4a9 9 0 0 1 5.6 5.6H15z"/>', donut: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  sunburst: '<circle cx="12" cy="12" r="3"/><path d="M12 3a9 9 0 0 1 9 9M3 12a9 9 0 0 1 9-9M12 21a9 9 0 0 1-9-9M21 12a9 9 0 0 1-9 9"/>',
  treemap: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M12 12h9"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' };
// tasks have no colour of their own: they take these, in a fixed order (by ID number), never by rank
const REP_PAL = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] };
const hexRGB = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); const n = parseInt(h.slice(0, 6), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgbHex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const cssHex = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p.length > 3 && p[3] === 0 ? null : rgbHex(p.slice(0, 3)); };
const lum = h => { const [r, g, b] = hexRGB(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const mixHex = (a, b, p) => { const x = hexRGB(a), y = hexRGB(b); return rgbHex(x.map((v, i) => v * p + y[i] * (1 - p))); };
const inkOn = h => lum(h) > 0.4 ? '#1a1a1a' : '#ffffff'; // text set inside a coloured fill
function repTheme() {
  // on light or dark item cards, a chart takes the colours that suit the card, not the page behind it (2.24)
  const ink = document.documentElement.dataset.lkCards === '1' ? document.documentElement.dataset.lkCardink : '';
  if (ink === 'dark' || ink === 'light') { const dk = ink === 'light'; return { bg: dk ? '#141414' : '#ffffff', dark: dk, pal: dk ? REP_PAL.dark : REP_PAL.light, other: dk ? '#6f6f6f' : '#b9b9b9', self: dk ? '#7d8a97' : '#8794a1' }; }
  const bg = cssHex(getComputedStyle($('v-totals')).backgroundColor) || cssHex(getComputedStyle(document.body).backgroundColor) || cssHex(getComputedStyle(document.documentElement).backgroundColor) || '#ffffff', dark = lum(bg) < 0.25;
  return { bg, dark, pal: dark ? REP_PAL.dark : REP_PAL.light, other: dark ? '#6f6f6f' : '#b9b9b9', self: dark ? '#7d8a97' : '#8794a1' };
}

// the period, its name, and the period before it (to compare)
function repPeriod() {
  const n = now(), o = ui.roff || 0, M = (y, m) => new Date(y, m, 1).getTime();
  const fmt = (ms, opt) => new Date(ms).toLocaleDateString([], opt);
  let f, t, label;
  switch (ui.range) {
    case 'today': f = T.addDays(T.dayStart(n), o); t = T.addDays(f, 1);
      label = o === 0 ? 'Today' : o === -1 ? 'Yesterday' : fmt(f, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); break;
    case 'week': f = T.addDays(T.weekStart(n), 7 * o); t = T.addDays(f, 7);
      label = o === 0 ? 'This week' : o === -1 ? 'Last week' : fmt(f, { day: 'numeric', month: 'short' }) + ' – ' + fmt(T.addDays(t, -1), { day: 'numeric', month: 'short', year: 'numeric' }); break;
    case 'month': { const d = new Date(T.monthStart(n)); f = M(d.getFullYear(), d.getMonth() + o); const e = new Date(f); t = M(e.getFullYear(), e.getMonth() + 1); label = fmt(f, { month: 'long', year: 'numeric' }); break; }
    case 'year': { const y = new Date(n).getFullYear() + o; f = M(y, 0); t = M(y + 1, 0); label = String(y); break; }
    case 'all': { let m = n; for (const r of S.sessions.values()) if (r.s < m) m = r.s; for (const x of S.done.values()) if (x.done < m) m = x.done; for (const x of runList()) if (x.s < m) m = x.s;
      f = T.dayStart(m); t = T.addDays(T.dayStart(n), 1); label = 'All time'; break; }
    default: {
      let a = T.dateMs(ui.from), b = T.dateMs(ui.to);
      if (!Number.isFinite(a)) a = T.monthStart(n); if (!Number.isFinite(b)) b = T.dayStart(n); if (b < a) [a, b] = [b, a];
      f = a; t = T.addDays(b, 1); label = a === b ? fmt(a, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : fmt(a, { day: 'numeric', month: 'short' }) + ' – ' + fmt(b, { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }
  const days = Math.max(1, Math.round((t - f) / T.DAY));
  let pf = null, pt = null, before = '';
  if (ui.range === 'month') { const d = new Date(f); pf = M(d.getFullYear(), d.getMonth() - 1); pt = f; before = o === 0 ? 'last month' : 'the month before'; }
  else if (ui.range === 'year') { pf = M(new Date(f).getFullYear() - 1, 0); pt = f; before = o === 0 ? 'last year' : 'the year before'; }
  else if (ui.range !== 'all') { pf = T.addDays(f, -days); pt = f; before = ui.range === 'today' ? (o === 0 ? 'yesterday' : 'the day before') : ui.range === 'week' ? (o === 0 ? 'last week' : 'the week before') : 'the ' + plural(days, 'day') + ' before'; }
  return { f, t, label, pf, pt, before, steps: ui.range !== 'all' && ui.range !== 'custom', elapsed: Math.max(1, Math.ceil((Math.min(t, n) - f) / T.DAY)) };
}

// what happened in the period: time records (sessions, and timers still running) or tasks done
function repRecs(f, t, tasks) {
  const out = [];
  if (tasks) { for (const x of S.done.values()) if (x.done >= f && x.done < t) out.push({ acts: actsOf(x).filter(a => S.nodes.has(a)), k: x.id, s: x.done, e: x.done, v: 1, n: 0 }); return out; }
  for (const r of [...S.sessions.values(), ...runList().map(x => ({ a: x.a, k: x.k, s: x.s, e: Math.max(now(), x.s) }))]) {
    const v = Math.min(r.e, t) - Math.max(r.s, f);
    if (v > 0) out.push({ acts: sesActs(r).filter(a => S.nodes.has(a)), k: r.k || null, s: r.s, e: r.e, v, n: 1 });
  }
  return out;
}
function repCtx() {
  const kids = kidsMap(), anc = new Map(), tanc = new Map(), roots = new Set((kids.get('') || []).map(x => x.id));
  const taskOf = id => S.tasks.get(id) || S.done.get(id);
  const ancOf = id => {
    let s = anc.get(id); if (s) return s;
    s = new Set(); anc.set(id, s);
    const q = parentsOf(S.nodes.get(id)).slice();
    while (q.length) { const p = q.pop(); if (!S.nodes.has(p) || s.has(p)) continue; s.add(p); q.push(...parentsOf(S.nodes.get(p))); }
    return s;
  };
  const tps = id => { const t = taskOf(id); return t ? taskParentIds(t) : []; };
  const tAncOf = id => {
    let s = tanc.get(id); if (s) return s;
    s = new Set(); tanc.set(id, s);
    const q = tps(id).slice();
    while (q.length) { const p = q.pop(); if (s.has(p)) continue; s.add(p); q.push(...tps(p)); }
    return s;
  };
  const rootTask = id => { let x = id; const seen = new Set([x]); for (;;) { const p = tps(x)[0]; if (!p || seen.has(p)) return x; seen.add(p); x = p; } };
  const toward = (K, k) => { // the direct subtask of K on the way up from k
    const q = [k], seen = new Set([k]);
    while (q.length) { const x = q.shift(); for (const p of tps(x)) { if (p === K) return x; if (!seen.has(p)) { seen.add(p); q.push(p); } } }
    return null;
  };
  return { kids, roots, taskOf, ancOf, tAncOf, rootTask, toward };
}
// which parts of the scope a record counts for (a record can count for two, when an activity has two parents)
function repKeys(C, scope, r) {
  if (!scope) {
    if (!r.acts.length) return ['none'];
    const ks = new Set();
    for (const a of r.acts) { if (C.roots.has(a)) ks.add(a); for (const p of C.ancOf(a)) if (C.roots.has(p)) ks.add(p); }
    return ks.size ? [...ks] : ['none'];
  }
  if (scope.startsWith('k:')) {
    const K = scope.slice(2);
    if (!r.k) return [];
    if (r.k === K) return ['self'];
    const c = C.toward(K, r.k); return c ? ['k:' + c] : [];
  }
  const ks = new Set(), kids = C.kids.get(scope) || [];
  for (const a of r.acts) {
    if (a === scope) ks.add(r.k ? 'k:' + C.rootTask(r.k) : 'self');
    else if (C.ancOf(a).has(scope)) for (const c of kids) if (c.id === a || C.ancOf(a).has(c.id)) ks.add(c.id);
  }
  return [...ks];
}
function repItems(C, scope, recs) {
  const m = new Map(); let total = 0, count = 0;
  for (const r of recs) {
    const ks = repKeys(C, scope, r); if (!ks.length) continue;
    total += r.v; count += r.n;
    for (const k of ks) { const x = m.get(k); if (x) { x.v += r.v; x.n += r.n; } else m.set(k, { v: r.v, n: r.n }); }
  }
  return { m, total, count };
}
const repName = (C, key) => !key ? 'Everything' : key.startsWith('k:') ? ((C.taskOf(key.slice(2)) || {}).title || 'Deleted task') : (S.nodes.get(key) || {}).name || 'Deleted item';
function repScope(C) {
  if (!S.ready) return ''; // still loading: keep where you were
  const st = Array.isArray(ui.rscope) ? ui.rscope : [];
  let i = 0;
  for (; i < st.length; i++) { const k = st[i]; if (typeof k !== 'string' || (k.startsWith('k:') ? !C.taskOf(k.slice(2)) : !S.nodes.has(k))) break; }
  if (i < st.length || !Array.isArray(ui.rscope)) ui.rscope = st.slice(0, i);
  return ui.rscope.length ? ui.rscope[ui.rscope.length - 1] : '';
}

function repModel() {
  const P = repPeriod(), C = repCtx(), scope = repScope(C), time = ui.rmetric !== 'tasks', TH = repTheme();
  const tRecs = repRecs(P.f, P.t, false), dRecs = repRecs(P.f, P.t, true), recs = time ? tRecs : dRecs;
  const A = repItems(C, scope, recs), At = time ? A : repItems(C, scope, tRecs), Ad = time ? repItems(C, scope, dRecs) : A;
  const prev = P.pf == null ? null : repItems(C, scope, repRecs(P.pf, P.pt, !time)).total;
  // a task keeps its colour: its place among the tasks of the same parent, by ID number
  const sib = scope.startsWith('k:') ? [...S.tasks.values(), ...S.done.values()].filter(t => taskParentIds(t).includes(scope.slice(2)))
    : scope ? [...S.tasks.values(), ...S.done.values()].filter(t => actsOf(t).includes(scope) && !taskParentIds(t).length) : [];
  sib.sort((a, b) => (a.no || 0) - (b.no || 0) || (a.created || 0) - (b.created || 0));
  const slot = new Map(sib.map((t, i) => ['k:' + t.id, i % 8]));
  const drillMemo = new Map(), all = [...tRecs, ...dRecs];
  const drill = k => {
    if (k === 'self' || k === 'none' || k === 'other') return false;
    if (!drillMemo.has(k)) { const s = repItems(C, k, all); drillMemo.set(k, [...s.m.keys()].some(x => x !== 'self')); }
    return drillMemo.get(k);
  };
  const meta = k => {
    if (k === 'other') return { name: 'Other', color: TH.other, drill: false };
    if (k === 'none') return { name: 'No activity', color: TH.self, drill: false };
    if (k === 'self') return { name: scope.startsWith('k:') ? 'On the task itself' : 'Directly on ' + repName(C, scope), color: TH.self, drill: false };
    if (k.startsWith('k:')) { const t = C.taskOf(k.slice(2)); return { name: t ? t.title || 'Untitled task' : 'Deleted task', color: TH.pal[slot.has(k) ? slot.get(k) : Math.abs([...k].reduce((h, c) => h * 31 + c.charCodeAt(0) | 0, 7)) % 8], drill: drill(k), task: t, done: t && S.done.has(t.id) }; }
    const n = S.nodes.get(k); return { name: n ? n.name : 'Deleted item', color: n ? T.safeColor(n.color) : TH.other, drill: drill(k), node: n };
  };
  const keys = [...A.m.keys()].sort((a, b) => A.m.get(b).v - A.m.get(a).v);
  return { P, C, scope, time, TH, tRecs, dRecs, recs, A, At, Ad, prev, keys, meta, drill };
}
const repVal = (M, v) => M.fmt ? M.fmt(v) : M.time ? T.fmtDur(v) : String(Math.round(v));
const repPct = (v, tot) => tot ? (v / tot * 100 >= 10 ? Math.round(v / tot * 100) : Math.round(v / tot * 1000) / 10) + '%' : '—';
// the biggest parts, and the rest folded into “Other”
function repTop(M, n) {
  const top = M.keys.slice(0, n), rest = M.keys.slice(n);
  const items = top.map(k => ({ k, v: M.A.m.get(k).v, ...M.meta(k) }));
  if (rest.length) items.push({ k: 'other', v: M.merge ? M.merge(rest) || 0 : rest.reduce((a, k) => a + M.A.m.get(k).v, 0), ...M.meta('other'), more: rest.length });
  return items;
}

/* time buckets for the charts over time */
function repBuckets(f, t, want) {
  const len = t - f, D = T.DAY, list = [], size = { hour: 3600e3, day: D, week: 7 * D, month: 28 * D, year: 365 * D }[want];
  const unit = size && len / size <= 398 ? want : len <= D + 3600e3 ? 'hour' : len <= 35 * D ? 'day' : len <= 200 * D ? 'week' : len <= 4 * 366 * D ? 'month' : 'year';
  const next = s => { const d = new Date(s); return unit === 'hour' ? s + 3600e3 : unit === 'day' ? T.addDays(s, 1) : unit === 'week' ? T.addDays(s, 7) : unit === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() : new Date(d.getFullYear() + 1, 0, 1).getTime(); };
  let s = unit === 'week' ? T.weekStart(f) : unit === 'month' ? T.monthStart(f) : unit === 'year' ? T.yearStart(f) : f;
  const years = new Date(f).getFullYear() !== new Date(t - 1).getFullYear();
  while (s < t && list.length < 400) {
    const e = next(s), d = new Date(s);
    const short = unit === 'hour' ? pad2(d.getHours()) : unit === 'day' ? String(d.getDate()) : unit === 'week' ? d.toLocaleDateString([], { day: 'numeric', month: 'short' })
      : unit === 'month' ? d.toLocaleDateString([], years ? { month: 'short', year: '2-digit' } : { month: 'short' }) : String(d.getFullYear());
    const long = unit === 'hour' ? pad2(d.getHours()) + ':00 – ' + pad2((d.getHours() + 1) % 24) + ':00' : unit === 'day' ? d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
      : unit === 'week' ? 'Week of ' + d.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : unit === 'month' ? d.toLocaleDateString([], { month: 'long', year: 'numeric' }) : String(d.getFullYear());
    list.push({ s: Math.max(s, f), e: Math.min(e, t), short, long }); s = e;
  }
  return { unit, list };
}
const pad2 = n => String(n).padStart(2, '0');
// adds a record to the buckets it covers (a time record is shared out by the time in each; a task done is a point)
function repSpread(B, r, f, t, add) {
  const L = B.list, s = Math.max(r.s, f), e = r.n ? Math.min(r.e, t) : r.s;
  let lo = 0, hi = L.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].e <= s) lo = m + 1; else hi = m; }
  if (!r.n) { if (L[lo] && s >= L[lo].s && s < L[lo].e) add(lo, r.v); return; }
  for (let i = lo; i < L.length && L[i].s < e; i++) { const v = Math.min(e, L[i].e) - Math.max(s, L[i].s); if (v > 0) add(i, v); }
}
function repSeries(M, n) {
  const B = repBuckets(M.P.f, M.P.t), items = repTop(M, n), idx = new Map(items.map((x, i) => [x.k, i]));
  const vals = items.map(() => new Float64Array(B.list.length)), totals = new Float64Array(B.list.length), oi = idx.get('other');
  for (const r of M.recs) {
    const ks = repKeys(M.C, M.scope, r); if (!ks.length) continue;
    const into = new Set(ks.map(k => idx.has(k) ? idx.get(k) : oi).filter(i => i != null));
    repSpread(B, r, M.P.f, M.P.t, (b, v) => { totals[b] += v; for (const i of into) vals[i][b] += v; });
  }
  return { B, items: items.map((x, i) => ({ ...x, vals: vals[i] })), totals };
}
// round ticks for an axis of time or of counts
function repTicks(max, time) {
  const H = 3600e3, steps = time ? [60e3, 5 * 60e3, 10 * 60e3, 15 * 60e3, 30 * 60e3, H, 2 * H, 3 * H, 4 * H, 6 * H, 12 * H, 24 * H, 48 * H, 120 * H, 240 * H, 480 * H, 1200 * H, 2400 * H]
    : [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  let step = steps.find(s => max / s <= 5); if (!step) step = steps[steps.length - 1] * Math.ceil(max / steps[steps.length - 1] / 5);
  const top = Math.max(step, Math.ceil(max / step) * step), out = [];
  for (let v = 0; v <= top + 1e-9; v += step) out.push(v);
  return { top, ticks: out };
}
const repTick = (v, time) => !time ? String(v) : v === 0 ? '0' : v >= 3600e3 ? Math.round(v / 3600e3 * 10) / 10 + 'h' : Math.round(v / 60e3) + 'm';

/* ---------- the charts ---------- */
const markAttrs = (M, it, label) => ' data-k="' + esc(it.k) + '" tabindex="0" role="' + (it.drill ? 'button' : 'img') + '" aria-label="' + esc(label) + '"' + (it.drill ? '' : ' data-nodrill="1"');
const itemLabel2 = (M, it) => it.name + ': ' + repVal(M, it.v) + (M.free && !(M.add && !M.neg) ? '' : ', ' + repPct(it.v, M.A.total)) + (it.drill ? '. Opens what’s inside.' : '');
function repBars(M) {
  const items = (M.ord || M.keys).slice(0, M.free ? 200 : undefined).map(k => ({ k, v: M.A.m.get(k).v, ...M.meta(k) })), min = items.reduce((a, x) => Math.min(a, x.v), 0), max = (items.reduce((a, x) => Math.max(a, x.v), 0) - min) || 1;
  return '<div class="rbars" role="list">' + items.map(it => '<div class="rbar" role="listitem"><button type="button" class="rbb' + (it.drill ? '' : ' leaf') + '" data-k="' + esc(it.k) + '"' + (it.drill ? '' : ' data-nodrill="1"') + ' aria-label="' + esc(itemLabel2(M, it)) + '">' +
    '<span class="rbn"><i class="sw" style="background:' + it.color + '"></i><span class="rbnt">' + esc(it.name) + '</span>' + (it.done ? ' <small class="rdone">done</small>' : '') + '</span>' +
    '<span class="rbt"><i style="' + (min < 0 ? 'margin-left:calc((100% - 92px) * ' + ((Math.min(0, it.v) - min) / max).toFixed(4) + ');' : '') + 'width:calc((100% - 92px) * ' + (Math.abs(it.v) / max).toFixed(4) + ');background:' + it.color + '"></i><b>' + repVal(M, it.v) + '</b></span>' +
    '<span class="rgo" aria-hidden="true">' + (it.drill ? chevSVG : '') + '</span></button></div>').join('') + '</div>';
}
function repAxis(M, W, H, ml, mt, pw, ph, top, ticks, B) {
  let h = '';
  for (const v of ticks) { const y = mt + ph - v / top * ph; h += '<line class="rgrid" x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text class="rtick" x="' + (ml - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + repTick(v, M.time) + '</text>'; }
  const slotW = pw / B.list.length, every = Math.max(1, Math.ceil(38 / slotW));
  B.list.forEach((b, i) => { if (i % every === 0) h += '<text class="rtick" x="' + (ml + slotW * (i + 0.5)).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(b.short) + '</text>'; });
  return h;
}
function repColumns(M, W) {
  const S0 = repSeries(M, 7), B = S0.B, nb = B.list.length, H = 260, ml = 46, mr = 8, mt = 10, mb = 26, pw = W - ml - mr, ph = H - mt - mb;
  let max = 0; for (let b = 0; b < nb; b++) max = Math.max(max, S0.items.reduce((a, it) => a + it.vals[b], 0));
  const { top, ticks } = repTicks(max || (M.time ? 3600e3 : 1), M.time), slotW = pw / nb, cw = Math.min(24, Math.max(2, slotW * 0.64));
  let h = repAxis(M, W, H, ml, mt, pw, ph, top, ticks, B);
  for (let b = 0; b < nb; b++) {
    let y = mt + ph; const x = ml + slotW * b + (slotW - cw) / 2;
    const segs = S0.items.map((it, i) => ({ it, v: it.vals[b] })).filter(s => s.v > 0), last = segs.length - 1;
    segs.forEach((s, j) => {
      const hh = s.v / top * ph, g = j < last ? Math.min(2, hh / 2) : 0, y0 = y - hh, r = j === last ? Math.min(4, cw / 2, hh) : 0;
      const hgt = Math.max(0.5, hh - g);
      h += '<path class="rseg" data-k="' + esc(s.it.k) + '" d="M' + x.toFixed(1) + ' ' + (y0 + hgt).toFixed(1) + 'V' + (y0 + r).toFixed(1) + (r ? 'Q' + x.toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x + r).toFixed(1) + ' ' + y0.toFixed(1) + 'H' + (x + cw - r).toFixed(1) + 'Q' + (x + cw).toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x + cw).toFixed(1) + ' ' + (y0 + r).toFixed(1) : 'H' + (x + cw).toFixed(1)) +
        'V' + (y0 + hgt).toFixed(1) + 'Z" fill="' + s.it.color + '"/>';
      y = y0;
    });
  }
  h += '<rect class="rcross" x="0" y="' + mt + '" width="' + slotW.toFixed(1) + '" height="' + ph + '" hidden/>';
  return { html: '<svg class="rsvg rplot" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc((M.time ? 'Time' : 'Tasks done') + ' by ' + B.unit + ', stacked by part. Use the arrow keys to read each ' + B.unit + '.') + '" data-plot="columns" data-ml="' + ml + '" data-sw="' + slotW + '">' + h + '</svg>' + repLegend(M, S0.items), S0 };
}
function repLines(M, W) {
  const S0 = repSeries(M, 5), B = S0.B, nb = B.list.length, H = 260, ml = 46, mr = 12, mt = 12, mb = 26, pw = W - ml - mr, ph = H - mt - mb;
  const single = S0.items.length <= 1, lines = single ? [{ k: S0.items[0] ? S0.items[0].k : 'all', name: S0.items[0] ? S0.items[0].name : 'Total', color: S0.items[0] ? S0.items[0].color : M.TH.self, vals: S0.totals }] : S0.items;
  const max = lines.reduce((m, l) => Math.max(m, ...l.vals), 0), { top, ticks } = repTicks(max || (M.time ? 3600e3 : 1), M.time), slotW = pw / nb;
  const X = i => ml + slotW * (i + 0.5), Y = v => mt + ph - v / top * ph;
  let h = repAxis(M, W, H, ml, mt, pw, ph, top, ticks, B);
  for (const l of lines) {
    const pts = [...l.vals].map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1));
    if (single) h += '<path class="rarea" d="M' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + pts.join('L') + 'L' + X(nb - 1).toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z" fill="' + l.color + '"/>';
    h += '<path class="rline" d="M' + pts.join('L') + '" stroke="' + l.color + '"/>';
    const lv = l.vals[nb - 1]; h += '<circle class="rdot" cx="' + X(nb - 1).toFixed(1) + '" cy="' + Y(lv).toFixed(1) + '" r="4" fill="' + l.color + '"/>';
  }
  h += '<line class="rcrossl" x1="0" x2="0" y1="' + mt + '" y2="' + (mt + ph) + '" hidden/>';
  return { html: '<svg class="rsvg rplot" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc((M.time ? 'Time' : 'Tasks done') + ' by ' + B.unit + '. Use the arrow keys to read each ' + B.unit + '.') + '" data-plot="lines" data-ml="' + ml + '" data-sw="' + slotW + '">' + h + '</svg>' + (single ? '' : repLegend(M, S0.items)), S0: single ? { ...S0, items: lines } : S0 };
}
function repLegend(M, items, sum) {
  const of = sum || M.A.total;
  return '<div class="rlegend" role="list">' + items.map(it => '<button type="button" class="rlg' + (it.drill ? '' : ' leaf') + '" role="listitem" data-k="' + esc(it.k) + '"' + (it.drill ? '' : ' data-nodrill="1"') + ' aria-label="' + esc(itemLabel2(M, it)) + '"><i class="sw" style="background:' + it.color + '"></i><span>' + esc(it.name) + (it.more ? ' (' + it.more + ' more)' : '') + '</span><b>' + repVal(M, it.v) + '</b><small>' + repPct(it.v, of) + '</small></button>').join('') + '</div>';
}
const arcPath = (cx, cy, r0, r1, a0, a1) => {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) { // a whole ring
    const m = a0 + Math.PI;
    return arcPath(cx, cy, r0, r1, a0, m) + arcPath(cx, cy, r0, r1, m, a1);
  }
  const p = (r, a) => (cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2), big = a1 - a0 > Math.PI ? 1 : 0;
  return 'M' + p(r1, a0) + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 1 ' + p(r1, a1) + (r0 > 0 ? 'L' + p(r0, a1) + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + p(r0, a0) : 'L' + cx + ' ' + cy) + 'Z';
};
function repPie(M, W, donut) {
  const items = repTop(M, 7), sum = items.reduce((a, x) => a + x.v, 0) || 1, D = Math.min(W, 300), R = D / 2 - 4, c = D / 2, r0 = donut ? R * 0.6 : 0;
  let a = -Math.PI / 2, h = '';
  for (const it of items) {
    const a1 = a + it.v / sum * Math.PI * 2;
    h += '<path class="rslice" d="' + arcPath(c, c, r0, R, a, a1) + '" fill="' + it.color + '"' + markAttrs(M, it, itemLabel2(M, it)) + '/>';
    if (it.v / sum >= 0.07) { const am = (a + a1) / 2, rr = donut ? (r0 + R) / 2 : R * 0.64, hex = it.color.startsWith('#') ? it.color : M.TH.other;
      h += '<text class="rin" x="' + (c + rr * Math.cos(am)).toFixed(1) + '" y="' + (c + rr * Math.sin(am) + 4).toFixed(1) + '" text-anchor="middle" fill="' + inkOn(hex) + '">' + Math.round(it.v / sum * 100) + '%</text>'; }
    a = a1;
  }
  if (donut) h += '<text class="rctr" x="' + c + '" y="' + (c - 2) + '" text-anchor="middle">' + esc(repVal(M, M.A.total)) + '</text><text class="rctr2" x="' + c + '" y="' + (c + 18) + '" text-anchor="middle">' + (M.unit || (M.time ? 'in total' : 'tasks done')) + '</text>';
  return { html: '<div class="rround"><svg class="rsvg" viewBox="0 0 ' + D + ' ' + D + '" width="' + D + '" height="' + D + '" role="group" aria-label="' + (donut ? 'Donut' : 'Pie') + ' chart">' + h + '</svg>' + repLegend(M, items, sum) + '</div>', sum };
}
function repSunburst(M, W) {
  const items = repTop(M, 10), sum = items.reduce((a, x) => a + x.v, 0) || 1, D = Math.min(W, 340), R = D / 2 - 4, c = D / 2, r0 = R * 0.3, r1 = R * 0.66;
  let a = -Math.PI / 2, h = '';
  for (const it of items) {
    const a1 = a + it.v / sum * Math.PI * 2, hex = it.color.startsWith('#') ? it.color : M.TH.other;
    h += '<path class="rslice" d="' + arcPath(c, c, r0, r1, a, a1) + '" fill="' + it.color + '"' + markAttrs(M, it, itemLabel2(M, it)) + '/>';
    if (M.sub && it.k !== 'other' && it.k !== 'none' && a1 - a > 0.02 && (it.drill || M.X.kind === 'groups')) {
      const sub = M.sub(it.k).filter(s => s.v > 0), ss = sub.reduce((s, x) => s + x.v, 0) || 1; let b = a;
      sub.forEach((s, j) => { const b1 = b + s.v / ss * (a1 - a); h += '<path class="rslice rout" d="' + arcPath(c, c, r1, R, b, b1) + '" fill="' + mixHex(hex, M.TH.bg, j % 2 ? 0.55 : 0.75) + '" data-k="' + esc(it.k) + '" data-sub="' + esc(s.name) + '" data-sv="' + s.v + '" role="img" aria-label="' + esc(s.name + ' (in ' + it.name + '): ' + repVal(M, s.v)) + '"/>'; b = b1; });
    } else if (!M.sub && it.drill && a1 - a > 0.02) { // the next level, in the outer ring
      const sub = repItems(M.C, it.k, M.recs), ks = [...sub.m.keys()].sort((x, y) => sub.m.get(y).v - sub.m.get(x).v), ss = ks.reduce((s, k) => s + sub.m.get(k).v, 0) || 1;
      let b = a;
      ks.forEach((k, j) => {
        const v = sub.m.get(k).v, b1 = b + v / ss * (a1 - a), n = S.nodes.get(k);
        const col = n ? T.safeColor(n.color) : mixHex(hex, M.TH.bg, j % 2 ? 0.55 : 0.75);
        const nm = k === 'self' ? 'Directly on ' + it.name : k.startsWith('k:') ? ((M.C.taskOf(k.slice(2)) || {}).title || 'Task') : n ? n.name : '';
        h += '<path class="rslice rout" d="' + arcPath(c, c, r1, R, b, b1) + '" fill="' + col + '" data-k="' + esc(it.k) + '" data-sub="' + esc(nm) + '" data-sv="' + v + '" role="img" aria-label="' + esc(nm + ' (in ' + it.name + '): ' + repVal(M, v)) + '"/>';
        b = b1;
      });
    }
    a = a1;
  }
  const isIn = M.scope || (M.free && M.path.length), up = isIn ? ' data-upone="1" tabindex="0" role="button" aria-label="Up to ' + esc(repUpName(M)) + '"' : '';
  h += '<circle class="rhub' + (isIn ? ' up' : '') + '" cx="' + c + '" cy="' + c + '" r="' + (r0 - 3).toFixed(1) + '"' + up + '/>' +
    '<text class="rctr" x="' + c + '" y="' + (c - 1) + '" text-anchor="middle" pointer-events="none">' + esc(repVal(M, M.A.total)) + '</text><text class="rctr2" x="' + c + '" y="' + (c + 16) + '" text-anchor="middle" pointer-events="none">' + (isIn ? '↑ up' : M.unit || (M.time ? 'in total' : 'tasks')) + '</text>';
  return { html: '<div class="rround"><svg class="rsvg" viewBox="0 0 ' + D + ' ' + D + '" width="' + D + '" height="' + D + '" role="group" aria-label="Sunburst: the parts, and what’s inside them in the outer ring">' + h + '</svg>' + repLegend(M, items, sum) + '</div>', sum };
}
// rectangles as close to squares as possible, biggest first
function squarify(vals, x, y, w, h) {
  const out = [], tot = vals.reduce((a, b) => a + b, 0) || 1, area = vals.map(v => v / tot * w * h);
  let i = 0;
  while (i < area.length) {
    const short = Math.min(w, h); let row = [area[i]], j = i + 1;
    const worst = r => { const s = r.reduce((a, b) => a + b, 0), mx = Math.max(...r), mn = Math.min(...r); return Math.max(short * short * mx / (s * s), s * s / (short * short * mn)); };
    while (j < area.length && worst([...row, area[j]]) <= worst(row)) { row.push(area[j]); j++; }
    const s = row.reduce((a, b) => a + b, 0);
    if (w >= h) { const cw = s / h; let yy = y; for (const a of row) { const hh = a / cw; out.push([x, yy, cw, hh]); yy += hh; } x += cw; w -= cw; }
    else { const ch = s / w; let xx = x; for (const a of row) { const ww = a / ch; out.push([xx, y, ww, ch]); xx += ww; } y += ch; h -= ch; }
    i = j;
  }
  return out;
}
function repTreemap(M, W) {
  const items = repTop(M, 14).filter(x => x.v > 0), H = Math.max(220, Math.min(380, W * 0.55)), rects = squarify(items.map(x => x.v), 0, 0, W, H);
  let h = '';
  items.forEach((it, i) => {
    const [x, y, w, hh] = rects[i], g = 1, hex = it.color.startsWith('#') ? it.color : M.TH.other, ink = inkOn(hex);
    h += '<g' + markAttrs(M, it, itemLabel2(M, it)) + ' class="rtile"><rect x="' + (x + g).toFixed(1) + '" y="' + (y + g).toFixed(1) + '" width="' + Math.max(0, w - 2 * g).toFixed(1) + '" height="' + Math.max(0, hh - 2 * g).toFixed(1) + '" rx="4" fill="' + it.color + '"/>';
    if (w > 64 && hh > 36) {
      const max = Math.floor((w - 16) / 7.2), nm = it.name.length > max ? it.name.slice(0, Math.max(1, max - 1)) + '…' : it.name;
      h += '<text x="' + (x + 9).toFixed(1) + '" y="' + (y + 21).toFixed(1) + '" fill="' + ink + '" class="rtl">' + esc(nm) + '</text><text x="' + (x + 9).toFixed(1) + '" y="' + (y + 38).toFixed(1) + '" fill="' + ink + '" class="rtv">' + esc(repVal(M, it.v)) + '</text>';
    }
    h += '</g>';
  });
  return { html: '<svg class="rsvg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="group" aria-label="Treemap: each part as a rectangle, sized by ' + (M.free ? esc(M.yName) : M.time ? 'time' : 'tasks done') + '">' + h + '</svg>' + repLegend(M, items, items.reduce((a, x) => a + x.v, 0)) };
}
function repCalendar(M, W) {
  const P = M.P, inScope = M.recs.filter(r => repKeys(M.C, M.scope, r).length), hue = M.scope && S.nodes.has(M.scope) ? T.safeColor(S.nodes.get(M.scope).color) : M.TH.pal[0];
  const steps = [0.22, 0.45, 0.7, 1].map(p => mixHex(hue, M.TH.bg, p)), empty = M.TH.dark ? mixHex('#ffffff', M.TH.bg, 0.08) : mixHex('#000000', M.TH.bg, 0.06);
  const level = (v, max) => v <= 0 ? empty : steps[Math.min(3, Math.floor(v / max * 4 - 1e-9))];
  const legend = '<div class="rscale" aria-hidden="true"><span>Less</span>' + [empty, ...steps].map(c => '<i style="background:' + c + '"></i>').join('') + '<span>More</span></div>';
  if (!M.dayOf && P.t - P.f <= T.DAY + 3600e3) { // one day: its hours
    const B = repBuckets(P.f, P.t), v = new Float64Array(B.list.length);
    for (const r of inScope) repSpread(B, r, P.f, P.t, (b, x) => { v[b] += x; });
    const max = Math.max(...v) || 1, cw = Math.max(12, Math.min(34, (W - 8) / 24 - 3));
    return '<div class="rhours" role="list">' + B.list.map((b, i) => '<div class="rhour" role="listitem" tabindex="0" data-tipt="' + esc(b.long) + '" data-tipv="' + esc(repVal(M, v[i])) + '" aria-label="' + esc(b.long + ': ' + repVal(M, v[i])) + '" style="width:' + cw + 'px;background:' + level(v[i], max) + '"><small>' + (i % 3 === 0 ? b.short : '') + '</small></div>').join('') + '</div>' + legend;
  }
  let f = P.f; const t = P.t; let note = '';
  if (t - f > 371 * T.DAY) { f = T.addDays(T.dayStart(t - 1), -370); note = '<p class="hint">The calendar shows the last 53 weeks of the period.</p>'; }
  const days = new Map();
  const B = { list: [] }; for (let d = T.dayStart(f); d < t; d = T.addDays(d, 1)) B.list.push({ s: d, e: T.addDays(d, 1) });
  if (M.dayOf) B.list.forEach((d, i) => days.set(i, M.dayOf(d.s)));
  else for (const r of inScope) repSpread(B, r, f, t, (b, x) => days.set(b, (days.get(b) || 0) + x));
  const dn = ms => Math.round((ms - w0) / T.DAY), max = Math.max(0, ...days.values()) || 1, w0 = T.weekStart(f);
  const weeks = Math.floor(dn(B.list[B.list.length - 1].s) / 7) + 1, ml = 30, mt = 18, g = 3, c = Math.max(14, Math.min(40, Math.floor((W - ml - 4) / weeks) - g));
  const Wd = ml + weeks * (c + g), Hd = mt + 7 * (c + g);
  let h = '', lastM = -1;
  B.list.forEach((d, i) => {
    const dd = new Date(d.s), wk = Math.floor(dn(d.s) / 7), wd = (dd.getDay() + 6) % 7, x = ml + wk * (c + g), y = mt + wd * (c + g), v = days.get(i) || 0;
    if (dd.getMonth() !== lastM && (dd.getDate() <= 7 || i === 0)) { lastM = dd.getMonth(); h += '<text class="rtick" x="' + x + '" y="11">' + esc(dd.toLocaleDateString([], { month: 'short' })) + '</text>'; }
    const fill = level(v, max);
    h += '<rect class="rday" x="' + x + '" y="' + y + '" width="' + c + '" height="' + c + '" rx="' + (c > 24 ? 6 : 3) + '" fill="' + fill + '"' + (M.dayOf && !M.st.usesP ? '' : ' data-day="' + T.dayKey(d.s) + '"') + ' data-tipt="' + esc(dd.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) + '" data-tipv="' + esc(repVal(M, v)) + '"/>';
    if (c >= 26) h += '<text class="rdn" x="' + (x + c / 2) + '" y="' + (y + c / 2 + 4) + '" text-anchor="middle" fill="' + (v > 0 ? inkOn(fill) : 'currentColor') + '">' + dd.getDate() + '</text>';
  });
  ['Mon', '', 'Wed', '', 'Fri', '', ''].forEach((l, i) => { if (l) h += '<text class="rtick" x="0" y="' + (mt + i * (c + g) + c / 2 + 4) + '">' + l + '</text>'; });
  return '<div class="rcalw"><svg class="rsvg" viewBox="0 0 ' + Wd + ' ' + Hd + '" width="' + Wd + '" height="' + Hd + '" role="img" aria-label="Calendar: ' + esc((M.free ? M.yName : M.time ? 'time' : 'tasks done') + ' each day; the table below has the numbers. Click a day to see only that day.') + '">' + h + '</svg></div>' + legend + note;
}
function repTable(M) {
  const ks = [...new Set([...M.At.m.keys(), ...M.Ad.m.keys()])], v = k => (M.A.m.get(k) || { v: 0 }).v;
  ks.sort((a, b) => v(b) - v(a) || ((M.At.m.get(b) || { v: 0 }).v - (M.At.m.get(a) || { v: 0 }).v));
  if (!ks.length) return '';
  const row = k => { const m = M.meta(k), t = M.At.m.get(k) || { v: 0, n: 0 }, d = M.Ad.m.get(k) || { v: 0 };
    return '<tr><th scope="row"><span class="rtn"><i class="sw" style="background:' + m.color + '"></i>' + esc(m.name) + (m.done ? ' <small class="rdone">done</small>' : '') + '</span></th><td>' + T.fmtDur(t.v) + '</td><td>' + repPct(v(k), M.A.total) + '</td><td>' + t.n + '</td><td>' + d.v + '</td>' +
      '<td class="rgo2">' + (m.drill ? '<button type="button" class="btn sm" data-k="' + esc(k) + '" aria-label="Open what’s inside ' + esc(m.name) + '">Inside ' + chevSVG + '</button>' : '') + '</td></tr>'; };
  return '<div class="scroll"><table class="rtab"><thead><tr><th scope="col">' + (M.scope ? 'Inside ' + esc(repName(M.C, M.scope)) : 'Top groups') + '</th><th scope="col">Time</th><th scope="col">Share</th><th scope="col">Sessions</th><th scope="col">Tasks done</th><th scope="col"><span class="vh">Open</span></th></tr></thead><tbody>' +
    ks.map(row).join('') + '</tbody><tfoot><tr><th scope="row">Total</th><td>' + T.fmtDur(M.At.total) + '</td><td>100%</td><td>' + M.At.count + '</td><td>' + M.Ad.total + '</td><td></td></tr></tfoot></table></div>';
}
function repKpis(M) {
  const P = M.P, tot = M.A.total;
  let delta = '';
  if (M.prev != null) {
    const d = tot - M.prev, pct = M.prev ? Math.round(Math.abs(d) / M.prev * 100) : null;
    delta = '<div class="rk"><span class="rkv">' + (d === 0 ? 'Same' : (d > 0 ? '↑ ' : '↓ ') + (M.time ? T.fmtDur(Math.abs(d)) : Math.abs(d)) + (pct != null ? ' <small>(' + pct + '%)</small>' : '')) + '</span><small>' + (d > 0 ? 'more than ' : d < 0 ? 'less than ' : 'as ') + esc(P.before) + '</small></div>';
  }
  // the busiest day of the period
  const inScope = M.tRecs.filter(r => repKeys(M.C, M.scope, r).length), B = { list: [] };
  for (let d = T.dayStart(P.f); d < P.t && B.list.length < 4000; d = T.addDays(d, 1)) B.list.push({ s: d, e: T.addDays(d, 1) });
  const days = new Float64Array(B.list.length); for (const r of inScope) repSpread(B, r, P.f, P.t, (b, x) => { days[b] += x; });
  let bi = -1; days.forEach((v, i) => { if (v > 0 && (bi < 0 || v > days[bi])) bi = i; });
  return '<div class="rk rhero"><span class="big">' + esc(repVal(M, tot)) + '</span><small>' + (M.time ? 'tracked' : 'tasks done') + (M.scope ? ' in ' + esc(repName(M.C, M.scope)) : '') + '</small></div>' + delta +
    '<div class="rk"><span class="rkv">' + M.At.count + '</span><small>' + (M.At.count === 1 ? 'session' : 'sessions') + '</small></div>' +
    '<div class="rk"><span class="rkv">' + M.Ad.total + '</span><small>' + (M.Ad.total === 1 ? 'task done' : 'tasks done') + '</small></div>' +
    (P.t - P.f > T.DAY + 3600e3 ? '<div class="rk"><span class="rkv">' + T.fmtDur(M.At.total / P.elapsed) + '</span><small>a day on average</small></div>' : '') +
    (bi >= 0 && P.t - P.f > T.DAY + 3600e3 ? '<div class="rk"><span class="rkv">' + T.fmtDur(days[bi]) + '</span><small>busiest day, ' + esc(new Date(B.list[bi].s).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })) + '</small></div>' : '');
}
/* ---------- Totals: any property along X, any property up Y (2.28) ----------
   X can be the groups, the date, or a property of any database. Y can be the tracked time, the sessions, the tasks
   done, the number of entries of a database, or any of its properties (summed, averaged, counted…).
   What Y measures is a list of facts: time records, tasks done, or the entries of a database. Each fact is placed along X
   through the item it's about: itself, then its parents, then what is linked to it by a relation.
   ui.rx: '' (automatic), 'groups', 'date' or 'database|property'; ui.rmetric: 'time', 'tasks', 'ses' or 'database|property'. */
const TV_ADD = ['count', 'values', 'notempty', 'empty', 'checked', 'unchecked', 'sum']; // these add up; an average doesn't
const TV_FN = { sum: 'Sum', avg: 'Average', median: 'Median', min: 'Smallest', max: 'Largest', range: 'Range', values: 'How many have a value', unique: 'How many different values', empty: 'How many are empty',
  pctnotempty: '% with a value', pctempty: '% empty', checked: 'How many are ticked', unchecked: 'How many aren’t ticked', pct: '% ticked', pctun: '% not ticked' };
const TV_PLOT = ['columns', 'lines'], TV_SLICES = ['pie', 'donut', 'sunburst', 'treemap'];
const tvDbIds = () => [...Object.keys(BUILTIN_DB), ...customDbs().map(d => d.id)];
const tvDbName = id => BUILTIN_DB[id] ? BUILTIN_DB[id].name : (S.dbs.get(id) || {}).name || 'Untitled database';
const tvIsRec = y => !y || y === 'time' || y === 'tasks' || y === 'ses';
// 'database|property' → what it is, or null when it was deleted
function tvSel(s, y) {
  if (typeof s !== 'string') return null;
  const i = s.indexOf('|'); if (i < 0) return null;
  const db = s.slice(0, i), pid = s.slice(i + 1);
  if (!BUILTIN_DB[db] && !S.dbs.has(db)) return null;
  if (y && pid === '#') return { db, p: null, id: s };
  const p = findProp(db, pid); return p && p.type !== 'button' ? { db, p, id: s } : null;
}
// what is linked to what, kept until something changes
let tvMemo = null;
function tvGraph() {
  if (tvMemo && tvMemo.gen === dbGen) return tvMemo;
  const rel = new Map(), notes = new Map(), direct = new Set(), add = (m, a, b) => { const l = m.get(a); if (l) l.add(b); else m.set(a, new Set([b])); };
  const edge = (a, b, via) => { const l = rel.get(a); if (l) l.push([b, via]); else rel.set(a, [[b, via]]); };
  for (const db of tvDbIds()) for (const p of customProps(db)) if (p.type === 'relation') {
    direct.add(db + '>' + p.target); direct.add(p.target + '>' + db);
    if (p.own !== false) for (const x of dbItems(db)) for (const id of relIds(x, p)) { edge(x.id, id, db + '|' + p.id); edge(id, x.id, db + '|' + p.id); }
  }
  for (const o of S.notes.values()) for (const id of parentIds(o)) add(notes, id, o.id);
  return (tvMemo = { gen: dbGen, rel, notes, direct, kids: childMap(), links: new Map(), vals: new Map() });
}
// the items of database A that some items are about: themselves, or the nearest ones up through parents and relations;
// for an entry of a database, failing that, the ones inside it
// roll: also every item of A above those (an activity in a project in a category counts for the category too)
function tvLink(G, ids, A, down, roll) {
  const mk = A + (down ? '<' : '|') + (roll ? '^' : '') + ids.join(','); let out = G.links.get(mk); if (out) return out;
  const isA = id => A === '@nodes' ? S.nodes.has(id) : dbIdOf(anyItem(id)) === A;
  out = [];
  const direct = down && ids.length === 1 && G.direct.has(dbIdOf(anyItem(ids[0])) + '>' + A);
  let level = ids.filter(anyItem).map(id => [id, 0, '']); /* [item, relations crossed, the last one] */ const seen = new Set(level.map(l => l[0]));
  for (let depth = 0; level.length && depth < (direct ? 2 : 9); depth++) {
    out = level.filter(l => isA(l[0])).map(l => l[0]);
    if (out.length) {
      if (roll && (depth || !down)) { const got = new Set(out), q = level.map(l => l[0]), sn = new Set(q); while (q.length) for (const p of parentIds(anyItem(q.pop()))) if (!sn.has(p) && anyItem(p)) { sn.add(p); q.push(p); if (isA(p)) got.add(p); } out = [...got]; }
      break;
    }
    const next = [], push = (id, h, via) => { if (!seen.has(id) && anyItem(id)) { seen.add(id); next.push([id, h, via]); } };
    for (const [id, h, last] of level) {
      for (const p of parentIds(anyItem(id))) push(p, h, last);
      if (h < 2) for (const [r, via] of G.rel.get(id) || []) if (via !== last) push(r, h + 1, via); // never back through the same property: that leads to a neighbour
      if (A === 'db-note') for (const n of G.notes.get(id) || []) push(n, h, last);
    }
    level = next;
  }
  if (!out.length && down && !direct) {
    const seen2 = new Set(ids), q = ids.map(id => [id, 0]); let n = 0;
    while (q.length && n++ < 5000) {
      const [id, h] = q.pop();
      if (isA(id)) { out.push(id); continue; }
      for (const c of G.kids.get(id) || []) if (!seen2.has(c)) { seen2.add(c); q.push([c, h]); }
      if (h < 1) for (const [r] of G.rel.get(id) || []) if (!seen2.has(r)) { seen2.add(r); q.push([r, h + 1]); }
    }
  }
  G.links.set(mk, out); return out;
}
const tvRaw = (G, x, p, db) => { const k = db + '|' + p.id; let m = G.vals.get(k); if (!m) G.vals.set(k, m = new Map()); if (!m.has(x.id)) m.set(x.id, pval(x, p, db)); return m.get(x.id); };
const tvNum = v => { if (isTyped(v)) v = v.rt === 'err' ? null : v.v; if (typeof v === 'number') return v; if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v)) return +v; return NaN; };
const tvMs = v => isTyped(v) ? (v.v instanceof Date ? v.v.getTime() : v.rt === 'date' ? v.v : NaN) : dateMsOf(v);
// how a property is laid out along X: dates in periods, numbers in ranges, anything else value by value
function tvAxis(G, sel, by) {
  const { db, p } = sel, items = dbItems(db), X = { ...sel, kind: 'cat', by: '', dur: p.type === 'dur' };
  if (p.id === '$title') { X.kind = 'title'; return X; }
  if (p.type === 'uid' || p.id === '$no') { X.kind = 'id'; return X; }
  if (chDateProp(p, items, db)) { X.kind = 'date'; X.by = ['day', 'week', 'month', 'year', 'rel'].includes(by) ? by : 'month'; return X; }
  const raw = items.slice(0, 400).map(x => tvRaw(G, x, p, db)), full = raw.filter(v => !isEmptyV(v));
  if (p.type === 'number' || p.type === 'dur' || (['rollup', 'formula'].includes(p.type) && full.length && full.every(v => isTyped(v) && ['number', 'dur', 'pct', 'f'].includes(v.rt) && typeof v.v === 'number'))) {
    X.kind = 'num'; if (full.some(v => isTyped(v) && v.rt === 'dur')) X.dur = true;
    const ns = items.map(x => tvNum(tvRaw(G, x, p, db))).filter(Number.isFinite), unit = X.dur ? 3600e3 : 1;
    if (by === 'each') X.size = 0;
    else if (+by > 0) X.size = +by * unit;
    else { // automatic: every value when there are few, else about eight ranges
      const lo = Math.min(...ns) / unit, hi = Math.max(...ns) / unit;
      if (!ns.length || (!X.dur && new Set(ns).size <= 12) || hi === lo) X.size = X.dur ? unit : 0;
      else { const r = (hi - lo) / 8, mag = Math.pow(10, Math.floor(Math.log10(r))), f = r / mag; X.size = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag * unit; }
    }
  }
  return X;
}
const TV_PAR = { $parent: 1, $parents: 1, $links: 1, $acts: 'n', $tparents: 't' }, TV_ROLLED = ['$week', '$total', '$open', '$tdone'];
function tvKeysOf(G, X, x) {
  const v = tvRaw(G, x, X.p, X.db);
  if (X.p.builtin && TV_PAR[X.p.id]) { // a parent: and its own parents, all the way up
    const w = TV_PAR[X.p.id], ok = id => w === 1 || (w === 'n' ? S.nodes.has(id) : isTaskId(id)), s = new Set(), q = [...(v || [])];
    while (q.length) { const id = q.pop(); if (s.has(id) || !anyItem(id)) continue; s.add(id); q.push(...parentIds(anyItem(id))); }
    const l = [...s].filter(ok); return l.length ? l : [''];
  }
  if (X.kind === 'title') return [x.id];
  if (X.kind === 'id') return [isEmptyV(v) ? '' : '=' + v];
  if (X.p.type === 'files') return [Array.isArray(v) && v.length ? '1' : '0'];
  if (X.kind === 'num') { const n = tvNum(v); return [!Number.isFinite(n) ? '' : '#' + (X.size ? Math.round(Math.floor(n / X.size + 1e-9) * X.size * 1e6) / 1e6 : n)]; }
  return dbGroupKeys(x, X.p, X.db, { p: X.p.id, by: X.by || 'month', size: 10 });
}
function tvLabel(X, key, x) {
  const p = X.p;
  if (X.kind === 'title') return itemName(anyItem(key)) || 'Untitled';
  if (key === '') return 'No ' + p.name;
  if (X.kind === 'id') return p.type === 'uid' ? uidText(p, key.slice(1)) : '#' + key.slice(1);
  if (p.type === 'files') return key === '1' ? 'With pictures' : 'Without pictures';
  if (X.kind === 'num') { const n = +key.slice(1), f = a => X.dur ? (a ? T.fmtDur(a) : '0') : fmtNum(a, p.fmt, p.cur); return X.size ? f(n) + ' – ' + f(Math.round((n + X.size) * 1e6) / 1e6) : f(n); }
  return chLabel(key, p, X.by, x ? [x] : [], X.db);
}
const tvHex = (X, key) => chOptHex(X.p, key) || (S.nodes.has(key) && (X.kind === 'title' || CH_REL.includes(X.p.type)) ? T.safeColor(S.nodes.get(key).color) : null);

// what a choice of calculation starts with: numbers are added up, percentages averaged, the rest counted
function tvFns(p) { return calcFns(p).filter(f => TV_FN[f] && f !== 'notempty'); }
function tvFnFor(G, Y, fn) {
  if (!Y.p) return 'count';
  const l = tvFns(Y.p); if (l.includes(fn)) return fn;
  if (Y.p.type === 'check') return 'checked';
  if (Y.p.type === 'formula' || Y.p.type === 'rollup') {
    const v = dbItems(Y.db).slice(0, 60).map(x => tvRaw(G, x, Y.p, Y.db)).find(v2 => !isEmptyV(v2)), u = isTyped(v) ? v.v : v;
    if (typeof u === 'boolean' && l.includes('checked')) return 'checked';
    return typeof u === 'number' ? (Y.p.type === 'rollup' && l.includes('sum') ? 'sum' : l.includes('avg') ? 'avg' : 'values') : 'values';
  }
  return Y.p.fmt === 'pct' && l.includes('avg') ? 'avg' : l.includes('sum') ? 'sum' : 'values';
}
const tvDateProps = db => { const it = dbItems(db); return allProps(db).filter(p => chDateProp(p, it, db)); };

// the choices as they stand (what was deleted falls back to the automatic choice)
function tvState() {
  const G = tvGraph(), st = { G, rec: tvIsRec(ui.rmetric), chart: ui.rchart };
  st.Y = st.rec ? null : tvSel(ui.rmetric, true);
  if (!st.rec && !st.Y) st.rec = true;
  st.y = st.Y ? st.Y.id : tvIsRec(ui.rmetric) ? ui.rmetric || 'time' : 'time';
  st.plot = TV_PLOT.includes(st.chart);
  let x = ui.rx || ''; if (x && x !== 'groups' && x !== 'date' && !tvSel(x)) x = ''; if (x === 'date' && !st.rec) x = '';
  if (ui.rin && !Array.isArray(ui.rin.path)) ui.rin = null;
  if (!x && ui.rin && (ui.rin.x === 'groups' || (ui.rin.x === 'date' && st.rec) || tvSel(ui.rin.x))) x = ui.rin.x; // inside something: X stays what it was
  st.auto = !x;
  if (!x) x = st.rec ? (st.plot ? 'date' : 'groups') : st.Y.db + '|' + (chartDefaults(st.Y.db).x || '$title');
  st.x = x;
  let s = ui.rsp || ''; if (s && s !== 'groups' && s !== '-' && !tvSel(s)) s = '';
  if (!s) s = st.rec && x === 'date' ? 'groups' : '-';
  st.s = s === x ? '-' : s;
  st.fn = st.Y ? tvFnFor(G, st.Y, ui.rfn) : 'sum';
  st.dt = st.Y && ui.rdate ? tvDateProps(st.Y.db).find(p => p.id === ui.rdate) || null : null;
  st.usesP = st.rec || !!st.dt; // does the period at the top count?
  // the report as it always was: time or tasks done, by group
  st.classic = st.rec && st.y !== 'ses' && (st.plot ? !ui.rx && (!ui.rsp || ui.rsp === 'groups') && (!ui.rxb || ui.rxb === 'auto') : x === 'groups');
  if (ui.rin && ui.rin.x !== x) ui.rin = null;
  if (ui.rin && S.ready) { // something on the way was deleted: stop before it
    const gone = ui.rin.path.findIndex(s => (s.t === 'i' || s.t === 's') && s.k !== 'none' && !anyItem(s.k.replace(/^[vk]:/, '')));
    if (gone >= 0) ui.rin = gone ? { x, path: ui.rin.path.slice(0, gone) } : null;
  }
  if (ui.rin) st.classic = false;
  return st;
}
const tvYName = st => st.y === 'time' ? 'Time' : st.y === 'ses' ? 'Sessions' : st.y === 'tasks' ? 'Tasks done' : !st.Y.p ? tvDbName(st.Y.db)
  : { sum: 'Sum of ', avg: 'Average ', median: 'Median ', min: 'Smallest ', max: 'Largest ', range: 'Range of ', values: 'With ', unique: 'Different values of ', empty: 'Without ', pctnotempty: '% with ', pctempty: '% without ' }[st.fn] != null
    ? { sum: 'Sum of ', avg: 'Average ', median: 'Median ', min: 'Smallest ', max: 'Largest ', range: 'Range of ', values: 'With ', unique: 'Different values of ', empty: 'Without ', pctnotempty: '% with ', pctempty: '% without ' }[st.fn] + st.Y.p.name
    : st.Y.p.name + { checked: ': ticked', unchecked: ': not ticked', pct: ': % ticked', pctun: ': % not ticked' }[st.fn];
const tvXName = (x, ydb) => { // “Status”, or “Status (Comics)” when it comes from another database than Y
  if (x === 'groups') return 'group'; if (x === 'date') return 'date';
  const a = tvSel(x); if (!a) return '?';
  return a.p.id === '$title' ? (BUILTIN_DB[a.db] ? BUILTIN_DB[a.db].one.toLowerCase() : a.db === ydb ? 'entry' : tvDbName(a.db)) : a.p.name + (a.db === ydb ? '' : ' (' + tvDbName(a.db) + ')');
};

// the facts between two moments: { ids: what it's about, rec: how it counts in the groups, x: the entry }
function tvFacts(st, f, t) {
  if (st.rec) return repRecs(f, t, st.y === 'tasks').map(r => ({ rec: st.y === 'ses' ? { ...r, v: 1, n: 0, s: Math.max(r.s, f) } : r, ids: r.k && (S.tasks.has(r.k) || S.done.has(r.k)) ? [r.k, ...r.acts] : r.acts, x: null }));
  const { db } = st.Y, G = st.G; let l = dbItems(db);
  if (st.dt && f != null) l = l.filter(x => { const ms = tvMs(tvRaw(G, x, st.dt, db)); return ms >= f && ms < t; });
  return l.map(x => ({ x, ids: [x.id], rec: null }));
}
const tvRec = (st, a) => a.rec || (a.rec = { acts: isTaskId(a.x.id) ? actsOf(a.x).filter(i => S.nodes.has(i)) : tvLink(st.G, [a.x.id], '@nodes', false), k: isTaskId(a.x.id) ? a.x.id : null });
function tvModel(st) {
  const P = repPeriod(), C = repCtx(), scope = repScope(C), TH = repTheme(), G = st.G, rec = st.rec;
  const path = ui.rin ? ui.rin.path : [], hr = path.find(s => s.t === 'h');
  const P0 = hr ? [hr.a, hr.b] : st.usesP ? [P.f, P.t] : [null, null];
  const mkAxis = (s, by) => s === '-' ? null : s === 'groups' ? { kind: 'groups' } : s === 'date' ? { kind: 'time', B: repBuckets(P.f, P.t, by) } : tvAxis(G, tvSel(s), by);
  const X0 = mkAxis(st.x, ui.rxb), Z = st.plot ? mkAxis(st.s, 'month') : null;
  const titles = db => ({ db, p: findProp(db, '$title'), kind: 'title', by: '', id: db + '|$title' });
  // the keys of a fact along an axis, with how much of it belongs to each
  const keysOf = (a, ax) => {
    if (ax.kind === 'groups') return repKeys(C, ax.vs != null ? ax.vs : scope, tvRec(st, a)).map(k => [k, null]);
    if (ax.kind === 'units') { const q = tvRec(st, a); return (q.k ? ['k:' + q.k] : q.acts.length ? q.acts : ['none']).map(k => [k, null]); }
    if (ax.kind === 'time') { const out = []; repSpread(ax.B, a.rec, P.f, P.t, (b, v) => out.push(['t:' + b, v])); return out; }
    const its = tvLink(G, a.ids, ax.db, !rec, ax.kind === 'title' && !ax.only); if (!its.length) return [['none', null]];
    if (!ax.memo) ax.memo = new Map(); if (ax.memo.has(its)) return ax.memo.get(its); // the same items always give the same values
    const ks = new Set(); if (!ax.eg) ax.eg = new Map();
    for (const id of its) { const it = anyItem(id); if (ax.only && !tvKeysOf(G, ax.only.ax, it).includes(ax.only.k)) continue; for (const k of tvKeysOf(G, ax, it)) { const vk = 'v:' + k; ks.add(vk); if (!ax.eg.has(vk)) ax.eg.set(vk, it); } }
    const res = [...ks].map(k => [k, null]); ax.memo.set(its, res); return res;
  };
  // Going inside, step by step, down to the tasks and activities (or the entries). A step is { t, k }: k is the part that was
  // opened, t what it is: v a value of a property, i an item, s an item seen from the groups, g its records or entries, h an hour.
  const axisAfter = (s, l) => {
    if (s.t === 'v') return { ...titles(X0.db), only: { ax: X0, k: s.k.slice(2) } };
    if (s.t === 's') return { kind: 'groups', vs: s.k };
    if (s.t === 'h') return { kind: 'units' };
    if (!rec) return titles(st.Y.db);
    const id = s.t === 'i' && s.k !== 'none' ? s.k.slice(2) : '', vs = S.nodes.has(id) ? id : isTaskId(id) ? 'k:' + id : null;
    return vs && l.every(a => repKeys(C, vs, tvRec(st, a)).length) ? { kind: 'groups', vs } : { kind: 'units' };
  };
  const has = (a, ax, k) => keysOf(a, ax).some(q => q[0] === k), base = (f, t) => scope ? tvFacts(st, f, t).filter(a => repKeys(C, scope, tvRec(st, a)).length) : tvFacts(st, f, t);
  const axes = [X0]; let all = base(...P0);
  for (const s of path) { const ax = axes[axes.length - 1]; if (s.t !== 'h') all = all.filter(a => has(a, ax, s.k)); axes.push(axisAfter(s, all)); }
  const X = axes[axes.length - 1], take = (f, t) => path.reduce((l, s, i) => s.t === 'h' ? l : l.filter(a => has(a, axes[i], s.k)), base(f, t));
  // many facts into one number
  let rt = st.y === 'time' ? 'dur' : 'number', fmt = '', cur = '';
  const value = l => { // l: [fact, part] pairs
    if (rec) return l.reduce((s, [a, v]) => s + (v == null ? a.rec.v : v), 0);
    if (!st.Y.p || st.fn === 'count') return l.length;
    if (st.fn === 'sum' && TV_ROLLED.includes(st.Y.p.id)) { const ids = new Set(l.map(([a]) => a.x.id)); l = l.filter(([a]) => ![...C.ancOf(a.x.id)].some(p => ids.has(p))); } // a group's number already has what's inside it
    const r = aggregate(l.map(([a]) => tvRaw(G, a.x, st.Y.p, st.Y.db)), st.Y.p, st.fn);
    if (r.rt === 'dur' || r.rt === 'pct') rt = r.rt; if (r.fmt) fmt = r.fmt; if (r.cur) cur = r.cur;
    return Number.isFinite(r.v) ? r.v : null;
  };
  const cells = new Map(), pairs = all.map(a => [a, null]);
  for (const a of all) for (const [k, v] of keysOf(a, X)) { let l = cells.get(k); if (!l) cells.set(k, l = []); l.push([a, v]); }
  const m = new Map(); let blank = 0;
  for (const [k, l] of cells) { const v = value(l); if (v == null) { blank += l.length; continue; } m.set(k, { v, n: l.length }); }
  const total = value(pairs), add = rec || TV_ADD.includes(st.fn);
  const seqOf = ax => ax.kind === 'date' || ax.kind === 'num' || ax.kind === 'id' || ax.kind === 'time';
  const rank = ax => { // the natural order of the values
    const oi = ax.p && OPT_TYPES.includes(ax.p.type) ? new Map(sortedOpts(ax.p).map((o, i) => ['v:' + o.id, i])) : null;
    const val = k => ax.kind === 'time' ? +k.slice(2) : k === 'none' || k === 'v:' || k === 'self' ? null : oi ? (oi.has(k) ? oi.get(k) : 1e9) : /^v:[#=]/.test(k) && Number.isFinite(+k.slice(3)) ? +k.slice(3) : ax.kind === 'date' ? k : nameOf(ax, k).toLowerCase();
    return (a, b) => { const x = val(a), y = val(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); };
  };
  function nameOf(ax, k) {
    const names = ax.names || (ax.names = new Map()); if (names.has(k)) return names.get(k);
    const vs = ax.vs != null ? ax.vs : scope;
    const nm = k === 'none' ? (ax.kind === 'groups' ? 'No group' : ax.kind === 'units' ? 'No activity' : BUILTIN_DB[ax.db] ? 'No ' + BUILTIN_DB[ax.db].one.toLowerCase() : 'Not linked to ' + tvDbName(ax.db))
      : k === 'self' ? (vs.startsWith('k:') ? 'On the task itself' : 'Directly on ' + repName(C, vs)) : ax.kind === 'groups' || ax.kind === 'units' ? repName(C, k)
      : ax.kind === 'time' ? ax.B.list[+k.slice(2)].long : tvLabel(ax, k.slice(2), ax.eg && ax.eg.get(k));
    names.set(k, nm); return nm;
  }
  const keys = [...m.keys()].sort((a, b) => m.get(b).v - m.get(a).v || (nameOf(X, a) < nameOf(X, b) ? -1 : 1));
  // the colour of a value is its own (a choice, a group) or the next free one, in the natural order, never by rank
  const paint = (ax, ks, flat) => {
    const own = new Map(), free = [];
    for (const k of ks) {
      if (k === 'none' || k === 'self' || k === 'v:') { own.set(k, TH.self); continue; }
      const n = (ax.kind === 'groups' || ax.kind === 'units') && S.nodes.get(k), h = n ? T.safeColor(n.color) : ax.p ? tvHex(ax, k.slice(2)) : null;
      if (h) own.set(k, h); else free.push(k);
    }
    const first = new Set(free.slice(0, 8)), ord = rank(ax), seq = [...free.filter(k => first.has(k)).sort(ord), ...free.filter(k => !first.has(k)).sort(ord)];
    seq.forEach((k, i) => own.set(k, flat ? TH.pal[0] : TH.pal[i % TH.pal.length]));
    return own;
  };
  const colors = paint(X, keys, !TV_SLICES.includes(st.show));
  const stepMemo = new Map();
  const findStep = k => { // what opens when a part is opened; null for the smallest parts
    const l = (cells.get(k) || []).map(c => c[0]); if (!l.length) return null;
    const useful = ax => l.some(a => keysOf(a, ax).some(q => q[0] !== 'self' && q[0] !== 'none' && q[0] !== k));
    if (X.kind === 'units') return null;
    if (X.kind === 'time') { const b = X.B.list[+k.slice(2)]; return { t: X.B.unit === 'hour' ? 'h' : 'p', k, a: b.s, b: b.e, n: b.long }; }
    if (X.kind === 'groups') {
      if (k !== 'self' && k !== 'none' && useful({ kind: 'groups', vs: k })) return { t: !path.length ? 'S' : 's', k };
      if (rec) return k === 'none' && useful({ kind: 'units' }) ? { t: 'g', k } : null;
      return l.length === 1 && (k === l[0].x.id || k === 'k:' + l[0].x.id) ? null : { t: 'g', k };
    }
    if (X.kind !== 'title' && k !== 'none') return { t: 'v', k };
    if (!rec) return X.db === st.Y.db ? null : { t: 'i', k };
    return useful(axisAfter({ t: 'i', k }, l)) ? { t: 'i', k } : null;
  };
  const stepFor = k => { if (k === 'other') return null; if (!stepMemo.has(k)) stepMemo.set(k, findStep(k)); return stepMemo.get(k); }, drill = k => !!stepFor(k);
  const hm = ms => T.fmtHM(ms), stepNames = path.map((s, i) => s.t === 'h' ? hm(s.a) + ' – ' + hm(s.b) : (s.t === 'v' && (['num', 'id'].includes(X0.kind) || X0.p.type === 'check') ? X0.p.name + ': ' : '') + nameOf(axes[i], s.k));
  const inner = X.kind === 'units' || (X.kind === 'groups' && X.vs != null);
  const meta = k => k === 'other' ? { name: 'Other', color: TH.other, drill: false } : { name: nameOf(X, k), color: colors.get(k) || TH.pal[0], drill: drill(k) };
  const D = { rt, fmt, cur }, num = v => v == null ? '–' : st.y === 'time' || rt === 'dur' ? T.fmtDur(v) : chFmt(D, v);
  let prev = null;
  if (st.usesP && P.pf != null && !hr) prev = value(take(P.pf, P.pt).map(a => [a, null]));
  return { free: true, st, P, C, scope, time: rt === 'dur', TH, D, G, X, X0, Z, path, stepFor, stepNames, inner, all, cells, keys, ord: seqOf(X) || (X.p && OPT_TYPES.includes(X.p.type) && st.plot) ? [...keys].sort(rank(X)) : [...keys.filter(k => k !== 'none'), ...keys.filter(k => k === 'none')], seq: seqOf(X), rank, nameOf, paint, keysOf, value,
    A: { m, total: total == null ? 0 : total, count: all.length }, total, meta, drill, fmt: num, add, blank, prev, recs: rec ? all.map(a => a.rec) : [], neg: [...m.values()].some(x => x.v < 0),
    yName: tvYName(st), xName: inner ? 'activity or task' : path.length ? BUILTIN_DB[X.db] ? BUILTIN_DB[X.db].one.toLowerCase() : 'entry' : tvXName(st.x, st.Y && st.Y.db), unit: st.y === 'time' ? 'in total' : st.y === 'ses' ? 'sessions' : st.y === 'tasks' ? 'tasks done' : 'in total',
    merge: ks => value([...new Map(ks.flatMap(k => cells.get(k) || []).map(p => [p[0].x || p[0].rec, p])).values()]),
    // the outer ring of the sunburst: what a value is made of
    sub: k => {
      const s = stepFor(k); if (!s || s.t === 'p' || s.t === 'h') return [];
      const l = cells.get(k), ax = s.t === 'S' ? { kind: 'groups', vs: k } : axisAfter(s, l.map(c => c[0])), o = new Map();
      for (const c of l) for (const [q] of keysOf(c[0], ax)) { const g = o.get(q); if (g) g.push(c); else o.set(q, [c]); }
      return [...o].map(([q, g]) => ({ name: nameOf(ax, q), v: value(g) || 0 })).sort((x, y) => y.v - x.v).slice(0, 60);
    } };
}
// ticks from below zero when there are negative values
function tvTicks(lo, hi, dur, whole) {
  if (!(lo < 0)) { const k = chTicks(hi, dur, whole); return { lo: 0, top: k.top, ticks: k.ticks }; }
  const k = chTicks(Math.max(hi, -lo), dur, whole), step = k.ticks[1] - k.ticks[0], out = [];
  for (let i = Math.floor(lo / step + 1e-9); i <= Math.ceil(hi / step - 1e-9); i++) out.push(Math.round(i * step * 1e6) / 1e6);
  if (out.length < 2) out.push(out[0] + step);
  return { lo: out[0], top: out[out.length - 1], ticks: out };
}
// columns or a line, with X along the bottom
function tvPlot(M, W, line) {
  const { X, Z, st } = M; let ks = M.ord.slice(), other = null, note = '';
  if (M.seq && X.by !== 'rel') { // no holes in the dates
    if (X.kind === 'time') ks = X.B.list.map((b, i) => 't:' + i);
    else if (X.kind === 'date') { const none = ks.filter(k => k === 'none' || k === 'v:'); ks = chFillDates(ks.filter(k => k !== 'none' && k !== 'v:').map(k => k.slice(2)), X.by).map(k => 'v:' + k); if (!line) ks.push(...none); else if (none.length) note = 'Entries without a date aren’t on the line.'; }
    if (ks.length > 400) { ks = ks.slice(-400); note = 'Only the last 400 are drawn; the table has them all.'; }
  } else {
    const max = Math.max(6, Math.floor((W - 60) / (line ? 30 : 26)));
    if (ks.length > max) { const keep = new Set(M.keys.slice(0, max - 1)), rest = ks.filter(k => !keep.has(k)); ks = ks.filter(k => keep.has(k)); other = rest; }
  }
  // the colours: one series for each value of the third property
  let ser = [{ k: '*', name: M.yName, color: line || M.seq ? M.TH.pal[0] : null }]; const zcell = new Map();
  if (Z) {
    const tot = new Map();
    for (const k of new Set([...ks, ...(other || [])])) for (const p of M.cells.get(k) || []) for (const [z, zv] of M.keysOf(p[0], Z)) { const id = k + '\u0001' + z, l = zcell.get(id) || []; l.push([p[0], p[1] == null ? zv : p[1]]); zcell.set(id, l); const q = tot.get(z) || []; q.push(p); tot.set(z, q); }
    const zs = [...tot.keys()].sort((a, b) => (M.add ? (M.value(tot.get(b)) || 0) - (M.value(tot.get(a)) || 0) : tot.get(b).length - tot.get(a).length)), n = line ? 5 : 7, top = zs.slice(0, zs.length > n + 1 ? n : n + 1), rest = zs.slice(top.length), col = M.paint(Z, top, false);
    ser = top.map(z => ({ k: z, name: M.nameOf(Z, z), color: col.get(z), zs: [z] })); if (rest.length) ser.push({ k: 'other', name: 'Other', more: rest.length, color: M.TH.other, zs: rest });
  }
  const cats = ks.map(k => ({ k, from: [k], name: X.kind === 'time' ? X.B.list[+k.slice(2)].long : M.nameOf(X, k), short: X.kind === 'time' ? X.B.list[+k.slice(2)].short : M.nameOf(X, k) }));
  if (other) cats.push({ k: 'other', from: other, name: 'Other (' + other.length + ' more)', short: 'Other' });
  const uniq = l => [...new Map(l.map(p => [p[0], p])).values()], none = M.add ? 0 : null;
  for (const c of cats) {
    const own = c.from.flatMap(k => M.cells.get(k) || []); c.n = own.length;
    c.total = own.length ? M.value(other && c.k === 'other' ? uniq(own) : own) : none;
    c.vals = ser.map(s => { if (!s.zs) return c.total; const l = c.from.flatMap(k => s.zs.flatMap(z => zcell.get(k + '\u0001' + z) || [])); return l.length ? M.value(c.k === 'other' || s.k === 'other' ? uniq(l) : l) : none; });
  }
  if (Z && M.add && cats.some(c => c.vals.reduce((s, v) => s + (v || 0), 0) > c.total * 1.001 && c.total > 0)) note = [note, 'Some of it has more than one colour (an activity with two groups, for example), so ' + (line ? 'the lines add up to' : 'a column can be taller than its total. The table shows') + (line ? ' more than the total.' : ' the real totals.')].filter(Boolean).join(' ');
  const multi = ser.length > 1, stack = multi && !line && M.add && !cats.some(c => c.vals.some(v => v < 0));
  const flat = cats.flatMap(c => stack ? [c.vals.reduce((a, b) => a + (b || 0), 0)] : c.vals).filter(v => v != null), whole = M.D.rt === 'number' && (st.rec || M.add && st.fn !== 'sum' || M.D.fmt === 'int' || flat.every(Number.isInteger));
  const tk = tvTicks(Math.min(0, ...flat), Math.max(0, ...flat), M.time, whole), n = cats.length || 1, H = 300, mr = 10, mt = 12;
  let ml = Math.max(34, Math.max(...tk.ticks.map(t => chTick(M.D, t).length)) * 6.6 + 12), pw = W - ml - mr, sw = pw / n;
  const longest = Math.max(1, ...cats.map(c => Math.min(c.short.length, 18))), few = X.kind === 'time', rot = !few && longest * 6.4 + 8 > sw, mb = rot ? Math.min(96, longest * 4.6 + 20) : 28;
  if (rot) { const need = Math.min(90, Math.min((cats[0] || { short: '' }).short.length, 18) * 4.9 + 8) - sw / 2; if (need > ml) { ml = need; pw = W - ml - mr; sw = pw / n; } }
  const every = Math.max(1, Math.ceil((few ? 38 : rot ? 22 : 1) / sw)), ph = H - mt - mb, Y = v => mt + ph - (v - tk.lo) / (tk.top - tk.lo || 1) * ph;
  let h = tk.ticks.map(t => '<line class="rgrid" x1="' + ml.toFixed(1) + '" x2="' + (ml + pw).toFixed(1) + '" y1="' + Y(t).toFixed(1) + '" y2="' + Y(t).toFixed(1) + '"' + (t === 0 && tk.lo < 0 ? ' style="stroke:currentColor;opacity:.5"' : '') + '/><text class="rtick" x="' + (ml - 7).toFixed(1) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end">' + esc(chTick(M.D, t)) + (M.D.rt === 'pct' ? '%' : '') + '</text>').join('');
  cats.forEach((c, i) => {
    if (i % every) return; const cx = ml + sw * (i + 0.5);
    h += rot ? '<text class="rtick" transform="translate(' + cx.toFixed(1) + ' ' + (mt + ph + 13) + ') rotate(-40)" text-anchor="end">' + esc(chCut(c.short, 18)) + '</text>' : '<text class="rtick" x="' + cx.toFixed(1) + '" y="' + (mt + ph + 18) + '" text-anchor="middle">' + esc(few ? c.short : chCut(c.short, Math.max(3, Math.floor(sw / 6.2)))) + '</text>';
  });
  const at = c => ' data-k="' + esc(c.k) + '"' + (c.k === 'other' || !M.drill(c.k) ? ' data-nodrill="1"' : '');
  h += cats.map((c, i) => c.k !== 'other' && M.drill(c.k) ? '<rect class="rhit"' + at(c) + ' x="' + (ml + sw * i).toFixed(1) + '" y="' + mt + '" width="' + sw.toFixed(1) + '" height="' + (H - mt) + '"/>' : '').join('');
  if (!line) cats.forEach((c, i) => {
    const colOf = si => ser[si].color || (c.k === 'other' ? M.TH.other : M.meta(c.k).color), x0 = ml + sw * i;
    if (stack) {
      const cw = Math.min(44, Math.max(2, sw * 0.64)), x = x0 + (sw - cw) / 2, last = c.vals.reduce((l, v, j) => v > 0 ? j : l, -1); let acc = 0;
      c.vals.forEach((v, si) => { if (!(v > 0)) return; const y1 = Y(acc + v), y2 = Y(acc), g = si === last ? 0 : Math.min(2, (y2 - y1) / 2); acc += v; h += '<path class="rseg"' + at(c) + ' d="' + chBarPath(+x.toFixed(1), +(y1 + g).toFixed(1), +cw.toFixed(1), Math.max(0.5, +(y2 - y1 - g).toFixed(1)), si === last ? 4 : 0) + '" fill="' + colOf(si) + '"/>'; });
    } else {
      const k = ser.length, gw = Math.min(k > 1 ? 22 * k : 44, sw * (k > 1 ? 0.84 : 0.64)), cw = Math.max(1.5, (gw - (k - 1) * 2) / k), gx = x0 + (sw - gw) / 2;
      c.vals.forEach((v, si) => { if (v == null || v === 0) return; const a = Y(Math.max(0, v)), b = Y(Math.min(0, v)), hh = Math.max(0.5, b - a), x = +(gx + si * (cw + 2)).toFixed(1), w = +cw.toFixed(1);
        h += '<path class="rseg"' + at(c) + ' d="' + (v > 0 ? chBarPath(x, +a.toFixed(1), w, +hh.toFixed(1), 4) : chBarPath(x, +a.toFixed(1), w, +hh.toFixed(1), 0)) + '" fill="' + colOf(si) + '"/>'; });
    }
  });
  else ser.forEach((s, si) => {
    const run = []; let cur = []; // an average with nothing to average leaves a gap
    cats.forEach((c, i) => { const v = c.vals[si]; if (v == null) { if (cur.length) run.push(cur); cur = []; } else cur.push([ml + sw * (i + 0.5), Y(v), c]); }); if (cur.length) run.push(cur);
    for (const r of run) {
      const d = 'M' + r.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');
      if (!multi && r.length > 1) h += '<path class="rarea" d="' + d + 'L' + r[r.length - 1][0].toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + r[0][0].toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z" fill="' + s.color + '"/>';
      h += '<path class="rline" d="' + d + '" stroke="' + s.color + '"/>';
      if (n <= 60) h += r.map(q => '<circle class="rdot"' + at(q[2]) + ' cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="4" fill="' + s.color + '"/>').join('');
    }
  });
  h += line ? '<line class="rcrossl" x1="0" x2="0" y1="' + mt + '" y2="' + (mt + ph) + '" hidden/>' : '<rect class="rcross" x="0" y="' + mt + '" width="' + sw.toFixed(1) + '" height="' + ph + '" hidden/>';
  const leg = multi ? '<div class="rlegend" role="list">' + ser.map(s => '<span class="rlg leaf" role="listitem"><i class="sw" style="background:' + s.color + '"></i><span>' + esc(s.name) + (s.more ? ' (' + s.more + ' more)' : '') + '</span></span>').join('') + '</div>' : '';
  return { html: '<svg class="rsvg rplot" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc(M.yName + ' by ' + M.xName + '. Use the arrow keys to read each one.') + '" data-plot="' + (line ? 'lines' : 'columns') + '" data-ml="' + ml + '" data-sw="' + sw + '">' + h + '</svg>' + leg, note,
    S0: { B: { list: cats.map(c => ({ long: c.name })) }, items: ser.map((s, i) => ({ ...s, color: s.color || M.TH.pal[0], vals: cats.map(c => c.vals[i]) })), totals: M.add && multi ? cats.map(c => c.total) : null } };
}
// the calendar of a property: each day has the entries dated that day
function tvCalendar(M, W) {
  const { st, G } = M, p = M.X0.kind === 'date' && M.X0.db === st.Y.db ? M.X0.p : st.dt; if (!p) return null;
  const by = new Map(); let lo = Infinity, hi = -Infinity;
  for (const a of M.all) { const ms = tvMs(tvRaw(G, a.x, p, st.Y.db)); if (!Number.isFinite(ms)) continue; const d = T.dayStart(ms), l = by.get(d) || []; l.push([a, null]); by.set(d, l); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  if (!by.size) return '<p class="empty">No entry has a date in “' + esc(p.name) + '”.</p>';
  const f = st.usesP ? M.P.f : T.monthStart(lo), e = new Date(hi), t = st.usesP ? M.P.t : new Date(e.getFullYear(), e.getMonth() + 1, 1).getTime();
  return repCalendar({ ...M, P: { ...M.P, f, t }, dayOf: d => by.has(d) ? M.value(by.get(d)) || 0 : 0 }, W);
}
function tvKpis(M) {
  const { st, P } = M, s = (v, l) => '<div class="rk"><span class="rkv">' + v + '</span><small>' + l + '</small></div>', kn = M.all.length;
  let h = '<div class="rk rhero"><span class="big">' + esc(M.fmt(M.total)) + '</span><small>' + esc(st.y === 'time' ? 'tracked' : st.y === 'ses' ? 'sessions' : st.y === 'tasks' ? 'tasks done' : st.Y.p ? M.yName : kn === 1 ? 'entry in ' + M.yName : 'entries in ' + M.yName) + (M.scope ? ' in ' + esc(repName(M.C, M.scope)) : '') + (M.path.length ? ' · ' + esc(tvInName(M)) : '') + '</small></div>';
  if (M.prev != null && M.total != null) { const d = M.total - M.prev; h += s(d === 0 ? 'Same' : (d > 0 ? '↑ ' : '↓ ') + esc(M.fmt(Math.abs(d))), (d > 0 ? 'more than ' : d < 0 ? 'less than ' : 'as ') + esc(P.before)); }
  if (st.y === 'time') h += s(kn, kn === 1 ? 'session' : 'sessions'); else if (st.Y && st.Y.p) h += s(kn, (kn === 1 ? 'entry' : 'entries') + ' in ' + esc(tvDbName(st.Y.db)));
  const ks = M.keys.filter(k => k !== 'none' && k !== 'v:' && k !== 'self');
  if (ks.length > 1 && M.A.m.get(ks[0]).v > M.A.m.get(ks[ks.length - 1]).v) h += s(esc(chCut(M.nameOf(M.X, ks[0]), 28)), 'the most: ' + esc(M.fmt(M.A.m.get(ks[0]).v)));
  return h;
}
const tvInName = M => M.stepNames[M.stepNames.length - 1];
function tvTable(M) {
  if (!M.keys.length) return '';
  const { st } = M, big = 300, ks = M.ord.slice(0, big), what = st.y === 'ses' ? '' : st.y === 'time' ? 'Sessions' : st.y === 'tasks' || !st.Y.p ? '' : 'Entries', cap = s => s.charAt(0).toUpperCase() + s.slice(1), share = M.add && !M.neg;
  const row = k => { const m = M.meta(k), c = M.A.m.get(k), id = M.X.kind === 'title' && k !== 'none' ? k.slice(2) : (M.X.kind === 'groups' || M.X.kind === 'units') && anyItem(k.replace(/^k:/, '')) ? k.replace(/^k:/, '') : null;
    return '<tr><th scope="row"><span class="rtn"><i class="sw" style="background:' + m.color + '"></i>' + esc(m.name) + '</span></th><td>' + esc(M.fmt(c.v)) + '</td>' + (share ? '<td>' + repPct(c.v, M.A.total) + '</td>' : '') + (what ? '<td>' + c.n + '</td>' : '') +
      '<td class="rgo2">' + (m.drill ? '<button type="button" class="btn sm" data-k="' + esc(k) + '" aria-label="Open what’s inside ' + esc(m.name) + '">Inside ' + chevSVG + '</button>' : id ? '<button type="button" class="btn sm" data-open="' + esc(id) + '" aria-label="Open the page of ' + esc(m.name) + '">Open</button>' : '') + '</td></tr>'; };
  return '<div class="scroll"><table class="rtab"><thead><tr><th scope="col">' + esc(cap(M.xName)) + '</th><th scope="col">' + esc(M.yName) + '</th>' + (share ? '<th scope="col">Share</th>' : '') + (what ? '<th scope="col">' + what + '</th>' : '') + '<th scope="col"><span class="vh">Open</span></th></tr></thead><tbody>' +
    ks.map(row).join('') + '</tbody><tfoot><tr><th scope="row">' + (M.add ? 'Total' : 'All together') + '</th><td>' + esc(M.fmt(M.total)) + '</td>' + (share ? '<td>100%</td>' : '') + (what ? '<td>' + M.all.length + '</td>' : '') + '<td></td></tr></tfoot></table></div>' +
    (M.keys.length > big ? '<p class="hint">The first ' + big + ' of ' + M.keys.length + '.</p>' : '');
}
/* the pickers above the chart */
function tvFill(id, val, html) { const s = $(id); if (s._h !== html) { s.innerHTML = html; s._h = html; } if (s.value !== val) s.value = val; }
const tvOpt = (v, l, full) => '<option value="' + esc(v) + '"' + (full ? ' data-full="' + esc(full) + '"' : '') + '>' + esc(l) + '</option>';
const tvGrp = (l, o) => '<optgroup label="' + esc(l) + '">' + o + '</optgroup>';
function drawPickers(st) {
  const dbs = tvDbIds().map(id => ({ id, name: tvDbName(id), props: allProps(id).filter(p => p.type !== 'button') }));
  const props = d => d.props.map(p => tvOpt(d.id + '|' + p.id, p.name, d.name + ' · ' + p.name)).join('');
  tvFill('tX', st.x, tvGrp('Time tracked', tvOpt('groups', 'Groups') + (st.rec ? tvOpt('date', 'Date') : '')) + dbs.map(d => tvGrp(d.name, props(d))).join(''));
  tvFill('tY', st.y, tvGrp('Time tracked', tvOpt('time', 'Time') + tvOpt('ses', 'Sessions') + tvOpt('tasks', 'Tasks done')) + dbs.map(d => tvGrp(d.name, tvOpt(d.id + '|#', 'Number of entries', d.name + ' · Number of entries') + props(d))).join(''));
  // how X is cut up: dates in periods, numbers in ranges
  const X = st.x === 'date' ? { kind: 'time' } : st.x === 'groups' ? { kind: '' } : tvAxis(st.G, tvSel(st.x), ui.rxb);
  const bys = X.kind === 'time' ? [['auto', 'Automatic'], ['hour', 'By hour'], ['day', 'By day'], ['week', 'By week'], ['month', 'By month'], ['year', 'By year']] : X.kind === 'date' ? [['day', 'By day'], ['week', 'By week'], ['month', 'By month'], ['year', 'By year'], ['rel', 'Today, past 7 days…']]
    : X.kind === 'num' ? (X.dur ? [['auto', 'Automatic'], ...[1, 2, 5, 10, 50, 100].map(n => [String(n), 'Every ' + n + 'h'])] : [['auto', 'Automatic'], ['each', 'Each value'], ...[1, 5, 10, 25, 50, 100, 500, 1000].map(n => [String(n), 'Every ' + n])]) : null;
  $('tXbF').hidden = !bys || (ui.rin && ui.rin.x === st.x);
  if (bys) { const cur = X.kind === 'date' ? X.by : bys.some(b => b[0] === ui.rxb) ? ui.rxb : 'auto'; tvFill('tXb', cur, bys.map(([v, l]) => tvOpt(v, l)).join('')); }
  $('tFnF').hidden = !(st.Y && st.Y.p); if (st.Y && st.Y.p) tvFill('tFn', st.fn, tvFns(st.Y.p).map(f => tvOpt(f, TV_FN[f])).join(''));
  $('tSpF').hidden = !st.plot; if (st.plot) tvFill('tSp', st.s, tvOpt('-', 'One colour') + tvGrp('Time tracked', tvOpt('groups', 'Groups')) + dbs.map(d => tvGrp(d.name, props(d))).join(''));
  $('tDtF').hidden = !st.Y; if (st.Y) tvFill('tDt', st.dt ? st.dt.id : '', tvOpt('', 'Every entry, any date') + tvDateProps(st.Y.db).map(p => tvOpt(p.id, 'By “' + p.name + '”')).join(''));
  $('tXYr').hidden = !(ui.rx || ui.rsp || ui.rxb || ui.rdate || !tvIsRec(ui.rmetric) || ui.rmetric === 'ses');
}
// does anything Y measures lead to that database?
function tvAny(y, A) {
  const st = { G: tvGraph(), rec: tvIsRec(y), y, Y: tvIsRec(y) ? null : tvSel(y, true), dt: null }; if (!st.rec && !st.Y) return false;
  if (st.Y && st.Y.db === A) return true;
  const fs = st.rec ? tvFacts(st, 0, now() + 1) : tvFacts(st);
  return !fs.length || fs.some(a => tvLink(st.G, a.ids, A, !st.rec).length);
}
function tvPick(id, v) {
  ui.rin = null;
  if (id === 'tX') {
    ui.rx = v; ui.rxb = ''; const s = tvSel(v);
    if (s && !tvAny(ui.rmetric, s.db)) { const was = tvYName(tvState()); ui.rmetric = s.db + '|#'; ui.rfn = ''; ui.rdate = ''; ui.rsp = ''; ui.rscope = []; toast('Nothing links “' + was + '” to ' + tvDbName(s.db) + ', so Y now counts its entries.'); }
  } else if (id === 'tY') {
    const s = tvSel(v, true), old = tvSel(ui.rmetric, true); ui.rmetric = v; ui.rfn = ''; if (!s || !old || s.db !== old.db) ui.rdate = '';
    if (!tvIsRec(v) && ui.rx === 'date') { ui.rx = ''; ui.rxb = ''; }
    for (const k of ['rx', 'rsp']) { const a = tvSel(ui[k]); if (a && !tvAny(v, a.db)) { if (k === 'rx') { ui.rxb = ''; toast('Nothing links ' + tvDbName(a.db) + ' to that, so X changed too.'); } ui[k] = ''; } }
  } else if (id === 'tXb') ui.rxb = v; else if (id === 'tFn') ui.rfn = v; else if (id === 'tSp') ui.rsp = v; else if (id === 'tDt') ui.rdate = v;
  saveUI(); tipHide(); render();
}
let repSig = '', repLast = null;
function drawTotals() {
  const W = Math.max(260, Math.floor(($('tChart').clientWidth || $('v-totals').clientWidth || 640)));
  $('tRange').innerHTML = RANGES.map(([k, l]) => '<button type="button" data-r="' + k + '" aria-pressed="' + (ui.range === k) + '">' + l + '</button>').join('');
  $('tCustom').hidden = ui.range !== 'custom';
  if (ui.range === 'custom') {
    if (!ui.from) ui.from = T.dayKey(T.monthStart(now()));
    if (!ui.to) ui.to = todayStr();
    if (document.activeElement !== $('tFrom')) $('tFrom').value = ui.from;
    if (document.activeElement !== $('tTo')) $('tTo').value = ui.to;
  }
  if (!REP_CHARTS.some(c => c[0] === ui.rchart)) ui.rchart = 'bars';
  const st = tvState();
  st.show = st.chart; // an average can't be cut into slices: bars instead
  if (TV_SLICES.includes(st.chart) && !st.rec && !TV_ADD.includes(st.fn)) st.show = 'bars';
  let M = st.classic ? repModel() : tvModel(st);
  if (M.free && M.neg && TV_SLICES.includes(st.show)) { st.show = 'bars'; M = tvModel(st); }
  repLast = M; drawPickers(st);
  for (const id of ['tRange', 'tStep']) $(id).hidden = !st.usesP; document.querySelector('#v-totals .rfilters').hidden = !st.usesP; if (!st.usesP) $('tCustom').hidden = true;
  if (st.usesP) $('tStep').hidden = !M.P.steps; $('tLabel').textContent = M.P.label; $('tNext').disabled = (ui.roff || 0) >= 0;
  // where you are
  const sc = ui.rscope, inn = M.free && M.path.length > 0, last = inn ? M.path[M.path.length - 1] : null, lastId = last && (last.t === 'i' || last.t === 's' || last.t === 'g') && last.k !== 'none' && last.k !== 'self' ? last.k.replace(/^[vk]:/, '') : '';
  $('tCrumbs').innerHTML = '<ol><li><button type="button" data-up="-1"' + (sc.length || inn ? '' : ' aria-current="page"') + '>Everything</button></li>' +
    sc.map((k, i) => '<li><span aria-hidden="true">›</span><button type="button" data-up="' + i + '"' + (i === sc.length - 1 && !inn ? ' aria-current="page"' : '') + '>' + esc(repName(M.C, k)) + '</button></li>').join('') +
    (inn ? M.stepNames.map((n, i) => '<li><span aria-hidden="true">›</span><button type="button" data-up="' + (sc.length + i) + '"' + (i === M.stepNames.length - 1 ? ' aria-current="page"' : '') + '>' + esc(n) + '</button></li>').join('') : '') + '</ol>' +
    (lastId && anyItem(lastId) || (sc.length && !inn) ? '<button type="button" class="btn sm" data-open="' + esc(lastId || sc[sc.length - 1].replace(/^k:/, '')) + '">Open its page</button>' : '');
  $('tUp').hidden = !repDepth(); if (repDepth()) { const nm = 'Up to ' + repUpName(M); if ($('tUp').lastChild.textContent !== nm) $('tUp').lastChild.textContent = nm; }
  $('tSum').innerHTML = M.free ? tvKpis(M) : repKpis(M);
  $('tTypes').innerHTML = REP_CHARTS.map(([k, l]) => '<button type="button" data-ct="' + k + '" aria-pressed="' + (ui.rchart === k) + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + REP_ICONS[k] + '</svg><span>' + l + '</span></button>').join('');
  $('tChartTitle').textContent = M.free ? M.yName + (st.chart === 'calendar' ? ' by day' : M.inner ? '' : ' by ' + M.xName) + (inn ? ' in ' + tvInName(M) : '') : (M.time ? 'Time' : 'Tasks done') + (M.scope ? ' in ' + repName(M.C, M.scope) : ' by group');
  let html = '', note = '';
  if (M.free) {
    const c = st.show, r = !M.all.length ? { html: '<p class="empty">' + (!S.ready ? 'Loading…' : st.rec ? (st.y === 'tasks' ? 'No task done in this period.' : 'Nothing tracked in this period.') : 'No entries in ' + esc(tvDbName(st.Y.db)) + (st.usesP ? ' with “' + esc(st.dt.name) + '” in this period.' : ' yet.')) + '</p>' }
      : c === 'calendar' ? { html: st.rec ? repCalendar(M, W) : tvCalendar(M, W) || '<p class="empty">The calendar needs a date. Choose a date property for X, or under Dates.</p>' }
      : !M.keys.length ? { html: '<p class="empty">None of these entries has a value in “' + esc(st.Y && st.Y.p ? st.Y.p.name : M.yName) + '”.</p>' }
      : c === 'columns' ? tvPlot(M, W, false) : c === 'lines' ? tvPlot(M, W, true) : TV_SLICES.includes(c) && !M.keys.some(k => M.A.m.get(k).v > 0) ? { html: '<p class="empty">Everything here is 0, so there’s nothing to draw.</p>' }
      : c === 'pie' ? repPie(M, W, false) : c === 'donut' ? repPie(M, W, true) : c === 'sunburst' ? repSunburst(M, W) : c === 'treemap' ? repTreemap(M, W) : { html: repBars(M) };
    html = r.html; repLast.series = r.S0 || null;
    const parts = M.keys.reduce((a, k) => a + M.A.m.get(k).v, 0), notes = [];
    if (st.show !== st.chart) notes.push(M.add ? 'Values below zero can’t be cut into slices, so this shows bars.' : 'This kind of number doesn’t add up to a whole, so it can’t be cut into slices. This shows bars instead.');
    if (r.note) notes.push(r.note);
    if (M.add && !M.neg && parts > M.A.total * 1.001 && c !== 'calendar') notes.push('Some of it counts more than once: what’s inside an item also counts for everything above it, and an item can have several parents or values. So the parts add up to more than the total.');
    if (M.blank && c !== 'calendar') notes.push(plural(M.blank, 'entry', 'entries') + ' without a value ' + (M.blank === 1 ? 'is' : 'are') + ' left out.');
    if (c === 'bars' && M.keys.length > 200) notes.push('Only 200 of ' + M.keys.length + ' are drawn; the table shows more.');
    note = notes.join(' ');
  } else if (!M.A.total) html = '<p class="empty">' + (S.ready ? (M.time ? 'Nothing tracked' : 'No task done') + (M.scope ? ' in ' + esc(repName(M.C, M.scope)) : '') + ' in this period.' : 'Loading…') + '</p>';
  else {
    const c = ui.rchart, r = c === 'bars' ? { html: repBars(M) } : c === 'columns' ? repColumns(M, W) : c === 'lines' ? repLines(M, W) : c === 'pie' ? repPie(M, W, false) : c === 'donut' ? repPie(M, W, true)
      : c === 'sunburst' ? repSunburst(M, W) : c === 'treemap' ? repTreemap(M, W) : { html: repCalendar(M, W) };
    html = r.html; repLast.series = r.S0 || null;
    const parts = M.keys.reduce((a, k) => a + M.A.m.get(k).v, 0);
    if (parts > M.A.total * 1.001 && c !== 'calendar' && c !== 'lines') note = 'Some of it counts twice: an activity with two parents counts in both, so the parts add up to more than the total.';
  }
  const sig = W + '|' + html;
  if (sig !== repSig) {
    const fk = document.activeElement && document.activeElement.closest && document.activeElement.closest('#tChart [data-k]') ? document.activeElement.dataset.k : null;
    $('tChart').innerHTML = html; repSig = sig; tipHide();
    if (fk) { const el = $('tChart').querySelector('[data-k="' + CSS.escape(fk) + '"]'); if (el) el.focus({ preventScroll: true }); }
  }
  $('tNote').hidden = !note; $('tNote').textContent = note;
  const tb = M.free ? tvTable(M) : repTable(M); if ($('tTable').dataset.sig !== tb) { $('tTable').innerHTML = tb || '<p class="hint">Nothing in this period.</p>'; $('tTable').dataset.sig = tb; }
  drawProjects();
}
// the tooltip: the value first, then what it is
function tipShow(x, y, title, rows, el) {
  const t = el || $('tTip'); t.replaceChildren();
  if (title) { const h = document.createElement('b'); h.className = 'rtt'; h.textContent = title; t.append(h); }
  for (const r of rows) {
    const d = document.createElement('div'); d.className = 'rtr';
    if (r.color) { const k = document.createElement('i'); k.style.background = r.color; d.append(k); }
    const v = document.createElement('strong'); v.textContent = r.v; const n = document.createElement('span'); n.textContent = r.n;
    d.append(v, n); t.append(d);
  }
  t.hidden = false;
  const W = innerWidth, H = innerHeight, bw = t.offsetWidth, bh = t.offsetHeight;
  t.style.left = Math.max(6, Math.min(x + 14, W - bw - 6)) + 'px';
  t.style.top = Math.max(6, y + bh + 20 > H ? y - bh - 12 : y + 16) + 'px';
}
function tipHide() { const t = $('tTip'); if (t) t.hidden = true; for (const x of document.querySelectorAll('#tChart .rcross, #tChart .rcrossl')) x.setAttribute('hidden', ''); }
function repTipFor(el, x, y) {
  const M = repLast; if (!M) return;
  if (el.dataset.tipt) { tipShow(x, y, el.dataset.tipt, [{ v: el.dataset.tipv, n: M.free ? M.yName : M.time ? 'tracked' : 'tasks done' }]); return; }
  if (el.dataset.sub != null) { tipShow(x, y, '', [{ v: repVal(M, +el.dataset.sv), n: el.dataset.sub }]); return; }
  const k = el.dataset.k; if (!k) return;
  const n = { treemap: 14, sunburst: 10, lines: 5 }[ui.rchart] || 7, ot = k === 'other' ? repTop(M, n).find(i => i.k === 'other') : null;
  const it = M.A.m.get(k), m = M.meta(k), v = ot ? ot.v : it ? it.v : 0;
  if (M.free) {
    const fr = [{ color: m.color, v: repVal(M, v), n: m.name }];
    if (M.add && !M.neg) fr.push({ v: repPct(v, M.A.total), n: 'of the total' });
    if (it && !ot && (M.st.y === 'time' || M.st.Y && M.st.Y.p)) fr.push({ v: String(it.n), n: M.st.y === 'time' ? (it.n === 1 ? 'session' : 'sessions') : it.n === 1 ? 'entry' : 'entries' });
    if (m.drill) fr.push({ v: '', n: 'Click to see what’s inside' });
    tipShow(x, y, '', fr); return;
  }
  const t = M.At.m.get(k), d = M.Ad.m.get(k), rows = [{ color: m.color, v: repVal(M, v), n: m.name }, { v: repPct(v, M.A.total), n: 'of ' + (M.scope ? repName(M.C, M.scope) : 'everything') }];
  if (M.time && d && d.v) rows.push({ v: String(d.v), n: d.v === 1 ? 'task done' : 'tasks done' });
  if (!M.time && t && t.v) rows.push({ v: T.fmtDur(t.v), n: 'tracked' });
  if (m.drill) rows.push({ v: '', n: 'Click to see what’s inside' });
  tipShow(x, y, '', rows);
}
function repTipBucket(svg, b, x, y) {
  const M = repLast, S0 = M && M.series; if (!S0 || !S0.B.list[b]) return;
  const ml = +svg.dataset.ml, sw = +svg.dataset.sw, scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
  const cr = svg.querySelector('.rcross'), cl = svg.querySelector('.rcrossl');
  if (cr) { cr.setAttribute('x', (ml + sw * b).toFixed(1)); cr.removeAttribute('hidden'); }
  if (cl) { const cx = (ml + sw * (b + 0.5)).toFixed(1); cl.setAttribute('x1', cx); cl.setAttribute('x2', cx); cl.removeAttribute('hidden'); }
  const rows = S0.items.map(it => ({ color: it.color, v: repVal(M, it.vals[b]), n: it.name, raw: it.vals[b] })).filter(r => M.free ? r.raw != null && (r.raw !== 0 || S0.items.length === 1) : r.raw > 0).sort((p, q) => q.raw - p.raw);
  if (S0.items.length > 1 && S0.totals) rows.push({ v: repVal(M, S0.totals[b]), n: 'in all' });
  if (!rows.length) rows.push({ v: M.free && !M.add ? '–' : repVal(M, 0), n: '' });
  const r = svg.getBoundingClientRect();
  tipShow(x != null ? x : r.left + (ml + sw * (b + 0.5)) * scale, y != null ? y : r.top + 20, S0.B.list[b].long, rows);
}
/* ---------- going back up (2.29) ----------
   Each step inside (a group, a value, a day of the calendar) is one level. The Up button, the path at the top, the middle
   of the sunburst and the phone's Back button all go up the same way. ui.rday remembers the period before a day was opened. */
const repDays = () => { // the periods opened one inside the other
  let l = Array.isArray(ui.rday) ? ui.rday : []; const d = l[l.length - 1];
  if (d && !(ui.range === 'custom' && ui.from === d.df && ui.to === d.dt)) l = [];
  ui.rday = l; return l;
};
const repDay = () => { const l = repDays(); return l[l.length - 1] || null; };
const repIn = () => (ui.rscope || []).length + (ui.rin && ui.rin.path ? ui.rin.path.length : 0);
const repDepth = () => repIn() + repDays().length;
function repPop() { // one level up, the last one entered first
  const d = repDay(), n = repIn();
  if (d && d.at >= n) Object.assign(ui, { range: d.range, roff: d.roff, from: d.from, to: d.to, rxb: d.rxb || '', rday: ui.rday.slice(0, -1) });
  else if (ui.rin) ui.rin = ui.rin.path.length > 1 ? { x: ui.rin.x, path: ui.rin.path.slice(0, -1) } : null;
  else if (n) ui.rscope = ui.rscope.slice(0, -1); else return false;
  return true;
}
function repOpenPeriod(df, dt) { // a day, a week, a month… from the calendar or from the dates along X
  if (ui.range === 'custom' && ui.from === df && ui.to === dt) return false;
  const l = repDays(), was = { df, dt, range: ui.range, roff: ui.roff || 0, from: ui.from, to: ui.to, rxb: ui.rxb || '', name: repPeriod().label, at: repIn() };
  repPush(); Object.assign(ui, { rday: [...l, was], range: 'custom', from: df, to: dt, roff: 0, rxb: '' });
  return true;
}
function repUpTo(depth) { while (repDepth() > depth && repPop()); saveUI(); tipHide(); render(); }
function repPush() { // called just before going inside, so that Back comes back here
  const at = repDepth(), st = history.state || {}, base = st.rd === at && st.rb != null ? st.rb : at;
  history.replaceState({ ...st, rd: at, rb: base }, ''); history.pushState({ rd: at + 1, rb: base }, '');
}
function repGo(depth) { // through the history when we came that way, so Back doesn't have to undo it again
  const at = repDepth(), st = history.state; if (depth >= at) return;
  if (st && st.rd === at && st.rb != null && depth >= st.rb) history.go(depth - at);
  else { history.replaceState({ ...(st || {}), rd: depth, rb: depth }, ''); repUpTo(depth); }
}
addEventListener('popstate', () => { const st = history.state; if (location.hash === '#totals' && st && st.rd != null && repDepth() > st.rd) repUpTo(st.rd); });
// where one level up leads
function repUpName(M) {
  const d = repDay(), sc = ui.rscope, p = ui.rin ? ui.rin.path : [];
  if (d && d.at >= repIn()) return d.name;
  if (p.length > 1) return M.stepNames[p.length - 2];
  const l = p.length ? sc : sc.slice(0, -1); return l.length ? repName(M.C, l[l.length - 1]) : 'Everything';
}
function repDrill(k) {
  const M = repLast; if (!M || !k || !M.meta(k).drill) return false;
  const s = M.free ? M.stepFor(k) : { t: 'S', k };
  if (s.t === 'p') { if (!repOpenPeriod(T.dayKey(s.a), T.dayKey(s.b - 1))) return false; }
  else { repPush(); if (s.t === 'S') ui.rscope = [...ui.rscope, k]; else ui.rin = { x: M.st.x, path: [...M.path, s.t === 'h' ? { t: 'h', k, a: s.a, b: s.b } : { t: s.t, k }] }; }
  saveUI(); tipHide(); render();
  requestAnimationFrame(() => { const c = $('tCrumbs').querySelector('[aria-current]'); if (c) c.focus({ preventScroll: true }); });
  return true;
}
function drawProjects() {
  const projects = nodes().filter(isProject).sort((a, b) => (a.finished ? 1 : 0) - (b.finished ? 1 : 0) || (b.finished || 0) - (a.finished || 0) || a.name.localeCompare(b.name));
  const allTot = totalsOnce(liveSessions(), 0, now() + 1);
  const span = (a, b) => plural(Math.max(1, Math.round((b - a) / T.DAY) + 1), 'day');
  const h = projects.length ? '<div class="scroll"><table class="pj stack"><thead><tr><th>Project</th><th>Status</th><th>Planned</th><th>Actual</th><th>Time</th></tr></thead><tbody>' +
    projects.map(p => {
      const planned = p.ps || p.pe ? (p.ps ? T.fmtDate(p.ps, true) : '…') + ' → ' + (p.pe ? T.fmtDate(p.pe, true) : '…') + (p.ps && p.pe ? '<small>' + span(T.dateMs(p.ps), T.dateMs(p.pe)) + '</small>' : '') : '—';
      const st = p.started ? T.dateMs(p.started) : NaN;
      const actual = (p.started ? T.fmtDate(p.started, true) : '…') + ' → ' + (p.finished ? esc(new Date(p.finished).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })) : 'now') +
        (Number.isFinite(st) ? '<small>' + span(st, T.dayStart(p.finished || now())) + (p.finished ? '' : ' so far') + '</small>' : '');
      const status = p.finished ? '<span class="badge fin">Finished</span>' : (p.pe && T.dateMs(p.pe) < T.dayStart(now()) ? '<span class="badge" style="color:var(--coralink)">Past planned end</span>' : '<span class="badge proj">In progress</span>');
      return '<tr><td data-l="Project"><b>' + esc(p.name) + '</b></td><td data-l="Status">' + status + '</td><td data-l="Planned">' + planned + '</td><td data-l="Actual">' + actual + '</td><td data-l="Time">' + T.fmtDur(allTot.get(p.id) || 0) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="hint">No projects yet. To make one, add a group and choose “Project”.</p>';
  if ($('projects').dataset.sig !== h) { $('projects').innerHTML = h; $('projects').dataset.sig = h; }
}
{ // the report's controls
  const V = $('v-totals');
  V.addEventListener('click', e => {
    const r = e.target.closest('[data-r]'); if (r) { ui.range = r.dataset.r; ui.roff = 0; saveUI(); render(); return; }
    if (e.target.closest('#tPrev')) { ui.roff = (ui.roff || 0) - 1; saveUI(); render(); return; }
    if (e.target.closest('#tNext')) { ui.roff = Math.min(0, (ui.roff || 0) + 1); saveUI(); render(); return; }
    if (e.target.closest('#tXYr')) { Object.assign(ui, { rx: '', rxb: '', rsp: '', rdate: '', rfn: '', rin: null }); if (!tvIsRec(ui.rmetric) || ui.rmetric === 'ses') ui.rmetric = 'time'; saveUI(); render(); return; }
    const ct = e.target.closest('[data-ct]'); if (ct) { ui.rchart = ct.dataset.ct; saveUI(); render(); return; }
    const up = e.target.closest('[data-up]'); if (up) { const n = +up.dataset.up + 1; repGo(n + repDays().filter(d => d.at <= n).length); return; }
    if (e.target.closest('[data-upone]')) { repGo(repDepth() - 1); return; }
    const op = e.target.closest('[data-open]'); if (op) { openPage(op.dataset.open); return; }
    const day = e.target.closest('[data-day]'); if (day) { if (repOpenPeriod(day.dataset.day, day.dataset.day)) { saveUI(); render(); } return; }
    const k = e.target.closest('[data-k]'); if (k && !k.dataset.nodrill) repDrill(k.dataset.k);
  });
  V.addEventListener('change', e => { const s = e.target; if (s.tagName === 'SELECT' && s.closest('#tXY')) tvPick(s.id, s.value); });
  V.addEventListener('keydown', e => {
    const k = e.target.closest && e.target.closest('#tChart [data-k], #tChart [data-upone]');
    if (k && (e.key === 'Enter' || e.key === ' ') && k.tagName !== 'BUTTON') { e.preventDefault(); if (k.dataset.upone) repGo(repDepth() - 1); else repDrill(k.dataset.k); return; }
    const plot = e.target.closest && e.target.closest('.rplot');
    if (plot && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
      e.preventDefault(); const n = repLast && repLast.series ? repLast.series.B.list.length : 0; if (!n) return;
      let b = plot._b == null ? (e.key === 'ArrowLeft' ? n : -1) : plot._b;
      b = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : Math.max(0, Math.min(n - 1, b + (e.key === 'ArrowLeft' ? -1 : 1)));
      plot._b = b; repTipBucket(plot, b);
    }
    if (e.key === 'Escape') tipHide();
  });
  const chart = $('tChart');
  addEventListener('pointerdown', () => chart.classList.add('ptr'), true); addEventListener('keydown', () => chart.classList.remove('ptr'), true);
  chart.addEventListener('pointermove', e => {
    const plot = e.target.closest('.rplot');
    if (plot) {
      const r = plot.getBoundingClientRect(), sc = r.width / plot.viewBox.baseVal.width, x = (e.clientX - r.left) / sc;
      const n = repLast && repLast.series ? repLast.series.B.list.length : 0, b = Math.floor((x - +plot.dataset.ml) / +plot.dataset.sw);
      if (b >= 0 && b < n) { plot._b = b; repTipBucket(plot, b, e.clientX, e.clientY); } else tipHide();
      return;
    }
    const el = e.target.closest('[data-k], [data-tipt], [data-sub]');
    if (el && chart.contains(el)) repTipFor(el, e.clientX, e.clientY); else tipHide();
  });
  chart.addEventListener('pointerleave', tipHide);
  chart.addEventListener('focusin', e => {
    const el = e.target.closest('[data-k], [data-tipt]'); if (!el || el.classList.contains('rplot')) return;
    const r = el.getBoundingClientRect(); repTipFor(el, r.left + r.width / 2, r.bottom);
  });
  chart.addEventListener('focusout', () => tipHide());
  if (window.ResizeObserver) { let w0 = 0; new ResizeObserver(() => { const w = chart.clientWidth; if (Math.abs(w - w0) > 16 && ui.view === 'totals') { w0 = w; render(); } }).observe(chart); }
}

function drawData() {
  const acc = $('account');
  let h = '<h2>Sync</h2>';
  if (!S.link) {
    h += '<p>Your data is saved on this device only. To sync it with your other devices, connect it to your private GitHub repository. The setup guide shows how to make one.</p>' +
      '<div class="acts"><button type="button" class="btn pri" id="ghConnect">Connect to GitHub</button></div>';
  } else {
    const bad = ['error', 'blocked', 'wait'].includes(S.sync);
    const st = bad ? S.syncMsg : { synced: 'Everything is synced.', pending: 'Your latest changes sync in a moment.', saving: 'Syncing now…', offline: 'You’re offline. Changes are kept here and sync when you reconnect.' }[S.sync] || '';
    h += '<p>This device syncs with your private repository <b>' + esc(S.link.repo) + '</b> on GitHub.' + (S.lastSync ? ' Last sync at ' + hm(S.lastSync) + '.' : '') + '</p>' +
      (st ? '<p class="' + (bad ? 'err' : 'hint') + '">' + esc(st) + '</p>' : '') +
      '<div class="acts">' + (S.sync === 'blocked' ? '<button type="button" class="btn pri" id="ghConnect">Enter a new key</button>' : '<button type="button" class="btn pri" id="ghSync">Sync now</button>') +
      '<button type="button" class="btn" id="ghPair">Connect another device</button><button type="button" class="btn" id="ghOff">Disconnect this device</button></div>';
  }
  if (acc.dataset.sig !== h) { acc.innerHTML = h; acc.dataset.sig = h; }
  const tags = [...S.tags.values()].sort((a, b) => a.name.localeCompare(b.name));
  $('tagList').innerHTML = tags.length ? tags.map(t => '<button type="button" data-tagid="' + esc(t.id) + '"><span class="tag" style="--c:' + T.safeColor(t.color) + '">' + esc(t.name) + '</span>' + listNo(t) + '</button>').join('') : '<p class="hint">No tags yet.</p>';
  $('setStop').checked = S.settings.stop !== false;
  $('setNos').checked = !!ui.showNo;
  $('about').textContent = 'Time tree ' + APP_VERSION;
}

/* ---------- events ---------- */
$('tree').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'gsel') { const g = b.dataset.g || null; const ids = [...new Set([...document.querySelectorAll('#tree .node[data-id]')].map(x => x.dataset.id))].filter(id => { const a = S.nodes.get(id); if (!a) return false; return g ? insideOf(id, g) : ![...T.ancestors(id, S.nodes)].some(x => isGroup(S.nodes.get(x))); });
    const all = ids.every(id => ui.asel.has(id)); for (const id of ids) { if (all) ui.asel.delete(id); else ui.asel.add(id); } render(); return; }
  if (b.dataset.act === 'asel') { toggleSel2('a', b.closest('.node').dataset.id, e.shiftKey); return; }
  const gh = b.closest('.ghead');
  if (gh) { const g = gh.dataset.g; if (!g) return; if (b.dataset.act === 'gshut') { ui.gshut = ui.gshut || {}; ui.gshut[g] = !ui.gshut[g]; saveUI(); render(); } else showDetails(g); return; }
  const id = b.closest('.node').dataset.id;
  if (b.dataset.act === 'chev') { ui.open[id] = !ui.open[id]; saveUI(); render(); }
  else if (b.dataset.act === 'go') toggleActivity(id);
  else nodeMenu(id, b.closest('.node'));
});
$('gtree').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  if (b.dataset.act === 'add') { addNew(b.dataset.n); return; }
  const row = b.closest('.node'), id = row.dataset.id;
  if (b.dataset.act === 'chev') { const k = row.dataset.key, ex = ui.gexp || (ui.gexp = {}); if (ex[k]) delete ex[k]; else ex[k] = true; saveUI(); render(); }
  else if (b.dataset.act === 'det') showDetails(id);
  else nodeMenu(id, row);
});
$('gfind').addEventListener('input', render);
$('gKind').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b) return; ui.gk = b.dataset.k; saveUI(); render(); });
$('gNew').addEventListener('click', () => addNew());
$('gArch').addEventListener('click', () => { ui.arch = !ui.arch; $('showArch').checked = ui.arch; saveUI(); render(); });
$('gFin').addEventListener('click', () => { ui.fin = !ui.fin; $('showFin').checked = ui.fin; saveUI(); render(); });
$('gAll').addEventListener('click', () => { ui.gexp = Object.keys(ui.gexp || {}).length ? {} : groupKeys(); saveUI(); render(); });
dragWire($('gtree')); dragWire($('tree')); dragWire($('tlist'));
$('now').addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const id = b.closest('.run').dataset.id;
  if (b.dataset.do === 'stop') stopTimer(id); else if (b.dataset.do === 'cancel') cancelTimer(id); else if (b.dataset.do === 'tags') runTagSheet(id); else editStart(id);
});
$('now').addEventListener('input', e => { const run = e.target.closest('.run'); if (run && e.target.classList.contains('rc')) patchRun(run.dataset.id, { c: e.target.value }); });
document.addEventListener('click', e => {
  const s = e.target.closest('.ses');
  if (s && !s.closest('.sheet')) { editSession(s.dataset.rid); return; }
  const rc = e.target.closest('.rec[data-key]');
  if (rc) { const k = rc.dataset.key; if (ui.sel) toggleSel(k, e.shiftKey); else if (k[0] === 's') editSession(k.slice(2)); else doneSheet(k.slice(2)); return; }
  const sd = e.target.closest('[data-selday]');
  if (sd && ui.sel) { const rows = [...document.querySelectorAll('#hist .rec[data-day="' + sd.dataset.selday + '"]')].map(b => b.dataset.key); const all = rows.every(k => ui.sel.has(k)); for (const k of rows) { if (all) ui.sel.delete(k); else ui.sel.add(k); } drawHist(); return; }
  const n = e.target.closest('[data-note]'); if (n) { if (ui.nsel) toggleSel2('n', n.dataset.note, e.shiftKey); else openNote(n.dataset.note); return; }
  const tg = e.target.closest('[data-tagid]'); if (tg) { editTag(tg.dataset.tagid); }
});
$('find').addEventListener('input', render);
$('addNode').addEventListener('click', () => { if (guard()) editNode(null, { kind: 'activity' }); });
$('showArch').addEventListener('change', e => { ui.arch = e.target.checked; saveUI(); render(); });
$('showFin').addEventListener('change', e => { ui.fin = e.target.checked; saveUI(); render(); });

$('tkNew').addEventListener('click', () => { // its parent and values come from what the tab shows
  const at = S.nodes.has(ui.tFilter) ? { a: ui.tFilter } : {};
  newTask({ ...at, props: presetFor('db-task', { filter: tkTree(), group: null }).props });
});
$('tFilter').addEventListener('click', e => {
  const b = e.target.closest('[data-tf]'); if (!b) return;
  const set = id => { ui.tFilter = id; saveUI(); render(); };
  if (b.dataset.tf === '@pick') {
    const values = S.nodes.has(ui.tFilter) ? [ui.tFilter] : [];
    openPicker({ title: 'Show the tasks of', types: ['category', 'project', 'activity'], values, single: true, none: 'All tasks', back: () => { const c = $('tFilter').querySelector('.tfc.on') || b; if (c && c.isConnected) c.focus(); }, onChange: () => set(values[0] || '') });
  } else set(b.dataset.tf === ui.tFilter ? '' : b.dataset.tf); // tapping the chosen one again shows everything
});
$('showDone').addEventListener('change', e => { ui.showDone = e.target.checked; ui.doneN = 40; saveUI(); render(); });
const taskClicks = e => {
  const b = e.target.closest('[data-do]'); if (!b || b.closest('.sheet')) return;
  const d = b.dataset.do, id = b.dataset.id;
  if (d === 'ksel') { toggleSel2('k', id, e.shiftKey); return; }
  if (d === 'tick') tick(id);
  else if (d === 'untick') { untick(id); toast('Back in your open tasks.'); }
  else if (d === 'donesheet') doneSheet(id);
  else if (d === 'play') toggleTaskTimer(id);
  else if (d === 'tmenu') taskMenu(id);
  else if (d === 'task') openPage(id);
  else if (d === 'tchev') { ui.tclosed[id] = !ui.tclosed[id]; saveUI(); render(); }
  else if (d === 'moredone') { ui.doneN += 40; render(); }
};
$('tlist').addEventListener('click', taskClicks);
for (const id of ['tlist', 'tdone']) $(id).addEventListener('contextmenu', e => { // the right button of a mouse opens the same menu
  const x = e.target.closest('.task[data-id],.task [data-id]'); if (!x || e.pointerType !== 'mouse' || ui.ksel) return; e.preventDefault(); taskMenu(x.dataset.id);
});
$('tlist').addEventListener('click', e => {
  const t = e.target.closest('[data-tgt]'), m = e.target.closest('[data-tgm]');
  if (t) { const id = t.dataset.tgt, k = tgModel(tgBy()).id + '/' + id; ui.tgc = { ...(ui.tgc || {}) }; if (ui.tgc[k]) delete ui.tgc[k]; else ui.tgc[k] = true; saveUI(); render(); const b = $('tlist').querySelector('[data-tgt="' + CSS.escape(id) + '"]'); if (b) b.focus({ preventScroll: true }); }
  else if (m) tgMenu(m.dataset.tgm);
  else if (e.target.closest('[data-tghid]')) tgArrange();
  else if (e.target.closest('[data-tgclear]')) setTkTree({});
});
$('tgBy').addEventListener('change', e => setTgBy(e.target.value));
$('tgArr').addEventListener('click', () => tgArrange());
$('tfBtn').addEventListener('click', () => tkFilterSheet());
$('tRules').addEventListener('click', e => { const b = e.target.closest('[data-tkf]'); if (!b) return; const w = b.dataset.tkf, t = tkTree(); if (w === 'edit') tkFilterSheet(); else setTkTree(w === 'all' ? {} : { op: t.op, rules: t.rules.filter((x, i) => i !== +w) }); });
$('tdone').addEventListener('click', taskClicks);

$('nq').addEventListener('input', e => { ui.nq = e.target.value; render(); });
$('cq').addEventListener('input', e => { ui.cq = e.target.value; ui.cN = 150; render(); });
$('xq').addEventListener('input', e => { ui.xq = e.target.value; render(); });
$('cKinds').addEventListener('click', e => { const b = e.target.closest('[data-ck]'); if (!b) return; ui.ck = b.dataset.ck; ui.cN = 150; saveUI(); render(); });
$('clist').addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  const row = b.closest('[data-id]'), id = row && row.dataset.id, c = b.dataset.c;
  if (c === 'more') { ui.cN += 150; render(); return; }
  if (!id) return;
  const t = S.done.get(id), n = S.nodes.get(id);
  if (c === 'open') { if (pageItem(id)) openPage(id); }
  else if (c === 'reopen' && t) reopenDone(id);
  else if (c === 'reopenp' && n) reopenProject(id);
  else if (c === 'menu') {
    if (t) menuSheet(t.title, [['Open its page', () => openPage(id)], ['Details and time', () => doneSheet(id)], ['Back to my open tasks', () => reopenDone(id)], ['Delete', () => deleteDone(id), 'warn']]);
    else if (n) menuSheet(n.name, [['Open its page', () => openPage(id)], ['Reopen the project', () => reopenProject(id)], ['Delete', () => askDeleteNode(id), 'warn']]);
  }
});
$('xlist').addEventListener('click', e => {
  const b = e.target.closest('[data-x]'); if (!b) return;
  const row = b.closest('[data-id]'), t = row && S.trash.get(row.dataset.id); if (!t) return;
  if (b.dataset.x === 'restore') restoreTrash(t.id);
  else if (b.dataset.x === 'forget') confirmSheet('Delete forever?', '“' + (t.label || 'This') + '” can’t be restored after this.', [{ label: 'Delete forever', cls: 'warn', fn: () => { forgetTrash([t.id]); toast('Deleted forever.'); } }]);
  else if (b.dataset.x === 'what') trashSheet(t.id);
});
$('xEmpty').addEventListener('click', () => {
  const n = S.trash.size; if (!n) return;
  confirmSheet('Empty the Trash?', plural(n, 'thing') + ' will be deleted forever, on every device. This can’t be undone.', [{ label: 'Delete forever', cls: 'warn', fn: () => { forgetTrash([...S.trash.keys()]); toast('The Trash is empty.'); } }]);
});
$('addNote').addEventListener('click', () => newNote());
$('nfBtn').addEventListener('click', () => noteFilterSheet());
$('nSort').addEventListener('click', () => srtSheet('notes')); $('aSort').addEventListener('click', () => srtSheet('track')); $('gSort').addEventListener('click', () => srtSheet('groups')); $('kSort').addEventListener('click', () => srtSheet('tasks'));
$('nPropB').addEventListener('click', () => notePropsSheet());
$('nRules').addEventListener('click', e => { const b = e.target.closest('[data-nf]'); if (!b) return; const w = b.dataset.nf, t = nTree(); if (w === 'edit') noteFilterSheet(); else setNTree(w === 'all' ? {} : { op: t.op, rules: t.rules.filter((x, i) => i !== +w) }); });
$('nlist').addEventListener('click', e => { if (e.target.closest('[data-nclear]')) clearNotes(); });

$('hAct').addEventListener('change', e => { ui.hAct = e.target.value; ui.hDays = 14; saveUI(); render(); });
$('hType').addEventListener('change', e => { ui.hType = e.target.value; ui.hDays = 14; saveUI(); render(); });
$('hAdd').addEventListener('click', () => editSession(null, { a: ui.hAct || null }));
$('hSel').addEventListener('click', () => { ui.sel = new Set(); ui.selLast = null; drawHist(); });
$('aSelBtn').addEventListener('click', () => { ui.asel = new Set(); ui.aLast = null; render(); });
$('kSelBtn').addEventListener('click', () => { ui.ksel = new Set(); ui.kLast = null; render(); });
$('aBar').addEventListener('click', e => selBarClick('a', e));
$('kBar').addEventListener('click', e => selBarClick('k', e));
$('nBar').addEventListener('click', e => selBarClick('n', e));
$('nSelBtn').addEventListener('click', () => { ui.nsel = new Set(); ui.nLast = null; render(); });
$('hist').addEventListener('click', e => {
  const s = e.target.closest('[data-livestop]'); if (s) { if (guard()) stopTimer(s.dataset.livestop); return; }
  const l = e.target.closest('[data-live]'); if (l) liveSheet(l.dataset.live);
});
$('hBar').addEventListener('click', e => {
  const b = e.target.closest('[data-bulk]'); if (!b || b.disabled) return;
  const k = b.dataset.bulk;
  if (k === 'all') { for (const x of document.querySelectorAll('#hist .rec[data-key]')) ui.sel.add(x.dataset.key); drawHist(); }
  else if (k === 'none') { ui.sel.clear(); ui.selLast = null; drawHist(); }
  else if (k === 'act') bulkActivity();
  else if (k === 'tags') bulkTags();
  else if (k === 'del') bulkDelete();
  else { ui.sel = null; drawHist(); }
});
$('hMore').addEventListener('click', () => { ui.hDays += 14; render(); });

$('tFrom').addEventListener('change', e => { ui.from = e.target.value; saveUI(); render(); });
$('tTo').addEventListener('change', e => { ui.to = e.target.value; saveUI(); render(); });

$('account').addEventListener('click', e => {
  if (e.target.closest('#ghConnect')) connectSheet(S.link ? S.link.repo : '');
  else if (e.target.closest('#ghSync')) Store.syncNow().then(ok => { if (ok) toast('Everything is synced.'); });
  else if (e.target.closest('#ghPair')) pairSheet();
  else if (e.target.closest('#ghOff')) confirmSheet('Disconnect this device?', 'Your data stays on this device and in your repository. This device stops syncing until you connect it again.',
    [{ label: 'Disconnect', cls: 'pri', fn: () => Store.disconnect().then(() => toast('This device is no longer syncing.')) }]);
});

/* ---------- GitHub sync: connecting devices ---------- */
function connectSheet(repo, key, intro) {
  openSheet('<h3 id="sheetTitle">Connect to GitHub</h3><form novalidate>' +
    '<p class="hint">' + esc(intro || 'Use your private repository and the key you made for it (setup guide, part 1). Whatever is already on this device is added to what’s in the repository.') + '</p>' +
    '<label class="f">Repository<input type="text" id="cRepo" placeholder="yourname/time-tree-data" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(repo || '') + '"' + (repo ? '' : ' autofocus') + '></label>' +
    '<label class="f">Key<input type="password" id="cKey" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(key || '') + '"' + (repo ? ' autofocus' : '') + '></label>' +
    '<p class="err" id="cErr" hidden></p><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri" id="cGo">Connect</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    q('form').addEventListener('submit', async e => {
      e.preventDefault();
      const go = q('#cGo'); if (go.disabled) return;
      go.disabled = true; go.textContent = 'Connecting…'; q('#cErr').hidden = true;
      const r = await Store.connect(q('#cRepo').value, q('#cKey').value);
      if (!sh.isConnected) return;
      if (!r.ok) { go.disabled = false; go.textContent = 'Connect'; q('#cErr').textContent = r.error; q('#cErr').hidden = false; return; }
      closeSheet();
      toast(r.synced ? 'Connected. Your data is synced with ' + S.link.repo + '.' : 'Connected to ' + S.link.repo + '. ' + (r.message || 'It syncs in a moment.'));
    });
  });
}
function qrSVG(text) {
  const qr = new window.QRCode(-1, window.QRCode.Level.M);
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), m = 4, w = n + m * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
  return '<svg viewBox="0 0 ' + w + ' ' + w + '" role="img" aria-label="QR code that connects another device" shape-rendering="crispEdges"><rect width="' + w + '" height="' + w + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}
function pairSheet() {
  const link = Store.pairLink();
  if (!link) return;
  let code = '';
  try { code = qrSVG(link); } catch (e) { console.error(e); }
  openSheet('<h3 id="sheetTitle">Connect another device</h3>' +
    '<p>On your phone, open the camera and point it at this code, then open the link it shows. Time tree opens in the browser and asks to connect. After that, install it from that page.</p>' +
    (code ? '<div class="qr">' + code + '</div>' : '') +
    '<p class="hint">No camera? Copy the link and open it on the other device, in the browser you’ll install Time tree from.</p>' +
    '<p class="caution">This code and this link contain your key. Anyone who has them can read and change your Time tree data, so show them only to your own devices.</p>' +
    '<textarea id="pLink" rows="3" readonly hidden></textarea>' +
    '<div class="btns"><button type="button" class="btn" id="pCopy">Copy the link</button><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    sh.querySelector('#pCopy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(link); toast('Link copied. Paste it only on your own device.'); }
      catch (e) { const t = sh.querySelector('#pLink'); t.value = link; t.hidden = false; t.focus(); t.select(); toast('Select the link and copy it.'); }
    });
  }, { noFocus: true });
}
function pairFromLink(p) {
  if (!p) { toast('This connection link is incomplete. Copy it again from your other device.'); return; }
  if (S.link && S.link.repo.toLowerCase() === p.repo.toLowerCase() && S.sync !== 'blocked') { toast('This device is already connected to ' + S.link.repo + '.'); return; }
  connectSheet(p.repo, p.token, 'This link connects this device to the repository ' + p.repo + ' on GitHub. Only continue if it came from your own Time tree. Whatever is already on this device is added to what’s in the repository.' +
    (S.link ? ' This device stops syncing with ' + S.link.repo + '.' : ''));
}
$('addTag').addEventListener('click', () => editTag(null));
$('setNos').addEventListener('change', e => { ui.showNo = e.target.checked; saveUI(); render(); });
$('setStop').addEventListener('change', e => { if (!guard()) { e.target.checked = S.settings.stop !== false; return; } Store.setSettings({ stop: e.target.checked }); });

/* ---------- files ---------- */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Saved ' + name + ' to your downloads.');
}
async function runBulk(out, data, replace, doneMsg) {
  if (!guard()) return;
  for (const b of out.querySelectorAll('button')) b.disabled = true;
  const meter = out.querySelector('.meter'), bar = meter && meter.firstElementChild;
  if (meter) meter.hidden = false;
  const res = await Store.bulk(data, replace, p => { if (bar) bar.style.width = Math.round(100 * p) + '%'; });
  if (bar) bar.style.width = '100%';
  const msg = document.createElement('p');
  if (res.ok) msg.textContent = doneMsg + (res.pending ? ' It syncs to GitHub in a moment.' : '');
  else { msg.className = 'err'; msg.textContent = 'Part of it couldn’t be saved (' + ((res.error && res.error.code) || 'error') + '). Try again; nothing gets duplicated.'; }
  out.querySelector('.out').append(msg);
}
$('sttFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const out = $('sttOut');
  let r = null;
  try { r = T.parseSTT(await f.text()); } catch (err) { r = null; }
  const c = r && r.counts;
  if (!c || (!c.activities && !c.sessions && !c.categories)) { out.innerHTML = '<div class="out"><p class="err">This file doesn’t look like a Simple Time Tracker backup: no activities or sessions were found in it.</p></div>'; return; }
  const unk = Object.entries(c.unknown);
  out.innerHTML = '<div class="out"><b>In ' + esc(f.name) + '</b><ul>' +
    '<li>' + plural(c.categories, 'category', 'categories') + ', which become groups</li><li>' + plural(c.activities, 'activity', 'activities') + '</li>' +
    '<li>' + plural(c.sessions, 'session') + (c.skipped ? ' (' + c.skipped + ' unreadable ones skipped)' : '') + '</li><li>' + plural(c.tags, 'tag') + ', with their colours</li>' +
    (c.missing ? '<li>' + plural(c.missing, 'activity', 'activities') + ' deleted in Simple Time Tracker but still used by sessions. They come in as “Deleted activity”, which you can rename.</li>' : '') +
    (c.multi ? '<li>' + plural(c.multi, 'activity', 'activities') + ' in several categories, and go into each of them.</li>' : '') + '</ul>' +
    (unk.length ? '<p class="hint">Not imported: ' + unk.map(([k, n]) => esc(k) + ' (' + n + ')').join(', ') + '.</p>' : '') +
    '<div class="acts"><button type="button" class="btn pri" id="sttGo">Import</button></div><div class="meter" hidden><i></i></div></div>';
  $('sttGo').addEventListener('click', () => runBulk(out, { nodes: r.nodes, tags: r.tags, sessions: r.sessions }, false, 'Done: your Simple Time Tracker data is in Time tree.'));
});
$('bkSave').addEventListener('click', async () => {
  if (!guard()) return;
  const d = Store.dump();
  d.images = await Store.exportImages();
  download('time-tree-backup-' + todayStr() + '.json', JSON.stringify({ app: 'Time tree', version: 2, exported: new Date().toISOString(), ...d }, null, 1), 'application/json');
});
$('bkFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const out = $('bkOut');
  const b = T.readBackup(await f.text());
  if (b.error) { out.innerHTML = '<div class="out"><p class="err">' + esc(b.error) + '</p></div>'; return; }
  out.innerHTML = '<div class="out"><b>' + esc(f.name) + '</b> holds ' + [plural(b.nodes.length, 'group or activity', 'groups and activities'), plural(b.sessions.length, 'session'),
    plural(b.tasks.length + b.done.length, 'task'), plural(b.notes.length, 'note')].concat(Object.keys(b.images || {}).length ? [plural(Object.keys(b.images).length, 'picture')] : []).join(', ') + '.' +
    '<p class="hint">Add it to what you have, or replace everything with it.</p><div class="acts"><button type="button" class="btn pri" id="bkAdd">Add to my data</button><button type="button" class="btn warn" id="bkRep">Replace everything</button></div><div class="meter" hidden><i></i></div></div>';
  const data = { nodes: b.nodes, tasks: b.tasks, tags: b.tags, notes: b.notes, sessions: b.sessions, done: b.done, running: b.running, settings: b.settings, images: b.images || {} };
  $('bkAdd').addEventListener('click', () => runBulk(out, { ...data, running: [], settings: null }, false, 'Done: the backup was added.'));
  $('bkRep').addEventListener('click', () => confirmSheet('Replace everything?', 'Everything you have now (groups, activities, tasks, notes, tags and sessions) is deleted and replaced by this backup. Save a backup first if you might want it back.',
    [{ label: 'Replace everything', cls: 'warn', fn: () => runBulk(out, data, true, 'Done: your data now matches the backup.') }]));
});
$('csvSave').addEventListener('click', () => {
  if (!guard()) return;
  const v = $('csvRange').value, n = now();
  const from = v === 'month' ? T.monthStart(n) : v === 'last30' ? T.addDays(T.dayStart(n), -29) : v === 'year' ? T.yearStart(n) : 0;
  const list = [...S.sessions.values()].filter(r => r.s >= from);
  const withSes = new Set([...S.sessions.values()].filter(r => r.k).map(r => r.k)), timing = new Set(runList().map(t => t.k).filter(Boolean));
  const done = [...S.done.values()].filter(t => t.done >= from && !withSes.has(t.id));
  const open = [...S.tasks.values()].filter(t => !withSes.has(t.id) && (t.created || 0) >= from); // open tasks with no time yet (or only a running timer)
  if (!list.length && !done.length && !open.length) { toast('No records in that period.'); return; }
  // where a task is: Done (ticked), In Progress (time has been measured for it, or its timer runs), Not started
  const statusOf = id => S.done.has(id) ? 'Done' : S.tasks.has(id) ? (withSes.has(id) || timing.has(id) ? 'In Progress' : 'Not started') : '';
  const kids = childMap(), named = y => S.nodes.has(y) ? [S.nodes.get(y).name, S.nodes.get(y).no || ''] : isTaskId(y) ? [(S.tasks.get(y) || S.done.get(y)).title, (S.tasks.get(y) || S.done.get(y)).no || ''] : null;
  const family = (kind, id) => { // the direct parents and children (notes have no ID number, so they're left out)
    const x = kind === 'task' ? S.tasks.get(id) || S.done.get(id) : S.nodes.get(id); if (!x) return null;
    return { parents: parentIds(x).map(named).filter(Boolean), children: (kids.get(id) || []).map(named).filter(Boolean) };
  };
  download('time-tree-records-' + todayStr() + '.csv', T.recordsCSV(list, done, S.nodes, S.tags, id => (S.tasks.get(id) || S.done.get(id) || {}).no,
    { open, statusOf, family, joined: $('csvFam').value === 'joined' }), 'text/csv');
});

/* ---------- installing and updating ---------- */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { $('install').hidden = true; installEvt = null; });
$('installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* ignore */ } installEvt = null; $('install').hidden = true; });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const ask = w => toast('A new version of Time tree is ready.', 'Update', () => w.postMessage('skipWaiting'), 0);
    if (reg.waiting && hadController) ask(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); }); });
    setInterval(() => reg.update().catch(() => {}), 3600000);
  }).catch(e => console.warn('Offline support unavailable', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloading) return; reloading = true; location.reload(); });
}
// The icon pictures come from two font files that are part of the app. If one can't be read (a slow connection the first
// time, or a file left out of an upload), icons show their first letter meanwhile, and the app keeps trying: its own
// file again, then Google's copy.
function iconFont(k, file, cls, google) {
  const fs = document.fonts, fam = ICO_FAM[k];
  let n = 0, timer = 0;
  const has = () => { try { return [...fs].some(f => f.status === 'loaded' && f.family.replace(/["']/g, '') === fam); } catch (e) { return false; } };
  const check = () => {
    const ok = has(); document.body.classList.toggle(cls, !ok);
    if (ok && !icoReady[k]) { icoReady[k] = true; clearTimeout(timer); if (S.ready) render(); }
    return ok;
  };
  const again = () => { clearTimeout(timer); if (!check()) timer = setTimeout(attempt, Math.min(60000, 3000 * 2 ** n)); };
  const attempt = () => {
    if (check()) return;
    n++;
    if (n === 2) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = google; l.onload = () => fs.load('24px "' + fam + '"', 'home').then(check, () => {}); document.head.append(l); }
    const f = new FontFace(fam, 'url(' + file + ') format("woff2")', { display: 'block' });
    f.load().then(() => { fs.add(f); check(); }, again);
  };
  fs.load('24px "' + fam + '"', 'home').then(again, again);
  setTimeout(check, 6000);
  fs.addEventListener('loadingdone', check);
  const now2 = () => { if (!icoReady[k]) { n = Math.min(n, 2); clearTimeout(timer); attempt(); } };
  addEventListener('online', now2);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) now2(); });
}
try {
  if (document.fonts && document.fonts.load && window.FontFace) {
    iconFont('mi', 'font-icons.woff2', 'nomi', 'https://fonts.googleapis.com/icon?family=Material+Icons');
    iconFont('ms', 'font-symbols.woff2', 'noms', 'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400,0,0&display=block');
    // Windows has no flag emoji: it writes a flag as two letters (CI for Côte d’Ivoire). The app's own font draws them there.
    if (/Win/i.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''))
      document.fonts.add(new FontFace('Time tree flags', 'url(font-flags.woff2) format("woff2")', { unicodeRange: 'U+1F1E6-1F1FF,U+1F3F4,U+E0062-E0063,U+E0065,U+E0067,U+E006C,U+E006E,U+E0073-E0074,U+E0077,U+E007F' }));
  }
} catch (e) { /* keep icons as they are */ }

/* ---------- Sprint (2.38) ----------
   A length (say an hour) cut into slots (say 4 minutes). Each row of the plan takes one slot or several, with one task or
   activity or several in it. A Fun row ends with a loud alarm and no snooze; a Hard row ends with a soft chime and a
   question: stay or move on. The time goes to normal records. The plans sync (kind "sprints"), and so does the sprint that
   is running (2.40, kind "live"): each thing you do writes it, so every device shows it. What the clock brings by itself
   (the alarm, the question, the end) each device works out alone and never writes: a phone that wakes up late can't undo
   what you did on the computer. Only the device where you last did something rings. */
const SP_KEY = 'time-tree.sprint';
const SP_ME = (() => { try { let v = localStorage.getItem('time-tree.device'); if (!v) { v = T.uid('d'); localStorage.setItem('time-tree.device', v); } return v; } catch (e) { return T.uid('d'); } })();
let spReady = false, spPT = 0, spSeen = 0, spWait = 0, spPolled = 0, spBusy = false;
let spAheadK = '', sp = null, spMine = false, spFree = null, spShown = '', spDown = false, spBeat = 0, spTitle0 = null, spTitle1 = '', spAC = null, spLock = null;
const spLive = id => S.nodes.has(id) || S.tasks.has(id);
const spName = id => S.nodes.has(id) ? nodeName(id) : (S.tasks.get(id) || S.done.get(id) || {}).title || 'Deleted item';
const spNames = (ids, max) => { const l = ids.map(spName); return !l.length ? 'Nothing' : l.length <= (max || 2) ? l.join(' + ') : l[0] + ' + ' + (l.length - 1) + ' more'; };
const spFmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), z = n => String(n).padStart(2, '0'); return h ? h + ':' + z(Math.floor(s % 3600 / 60)) + ':' + z(s % 60) : Math.floor(s / 60) + ':' + z(s % 60); };
const spMin = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '') : m + ' min';
const spPhone = () => matchMedia('(pointer:coarse)').matches;

/* the plans */
const spPlans = () => [...S.sprints.values()].filter(x => x.type === 'plan').sort((a, b) => a.created - b.created);
const spRuns = () => [...S.sprints.values()].filter(x => x.type === 'run').sort((a, b) => b.at - a.at);
const spPlan = () => { const x = S.sprints.get(ui.spPlan); return x && x.type === 'plan' ? x : spPlans()[0] || T.sprint({ id: 'new', type: 'plan', name: 'My sprint', created: 0 }); };
const spSlots = p => Math.max(1, Math.floor(p.len / p.slot));
const spUsed = p => p.blocks.reduce((n, b) => n + b.n, 0);
function spSave(p) {
  if (!guard()) return null;
  if (p.id === 'new') p = { ...p, id: T.uid('p'), created: now() };
  const v = T.sprint(p); ui.spPlan = v.id; saveUI(); Store.putSprint(v); render(); return v;
}
const spEdit = fn => { const p = JSON.parse(JSON.stringify(spPlan())); fn(p); return spSave(p); };
// the first row is Fun, to get you going; the others are Hard. Tap to change.
const spBlock = (p, items, n) => ({ id: T.uid('b'), n: n || 1, items, fun: !p.blocks.length, step: '' });
function spPick(title, values, then) {
  const v = [...values];
  openPicker({ title, types: ['task', 'activity', 'project', 'category'], flat: true, values: v, onChange: () => {}, back: () => then(v) });
}
function spFull(p) { toast('All ' + spSlots(p) + ' slots are taken. Make the total longer, or give a row fewer slots.'); }
function spAdd() {
  const p = spPlan(), free = spSlots(p) - spUsed(p);
  if (free < 1) { spFull(p); return; }
  spPick('What goes in the sprint?', [], v => {
    if (!v.length) return;
    const each = () => { const fit = v.slice(0, free); spEdit(q => { for (const x of fit) q.blocks.push(spBlock(q, [x])); }); if (fit.length < v.length) toast('Only ' + fit.length + ' of ' + v.length + ' fit in the free slots.'); };
    if (v.length === 1) { each(); return; }
    menuSheet(plural(v.length, 'thing') + ' to do', [['One after the other, a slot each', each], ['Together, in the same slot', () => spEdit(q => { q.blocks.push(spBlock(q, v)); })]]);
  });
}
// open tasks planned or due by today that aren't in the sprint yet
function spToday(p) {
  const td = todayStr(), inn = new Set(p.blocks.flatMap(b => b.items)), kk = taskKids();
  return [...S.tasks.values()].filter(t => !inn.has(t.id) && ((t.pe && t.pe <= td) || (t.ps && t.ps <= td)) && !(kk.get(t.id) || []).length)
    .sort((a, b) => (a.pe || '9').localeCompare(b.pe || '9') || (a.ps || '9').localeCompare(b.ps || '9') || (a.o || 0) - (b.o || 0));
}
function spFill() {
  const p = spPlan(), free = spSlots(p) - spUsed(p), l = spToday(p).slice(0, Math.max(0, free)); if (!l.length) { spFull(p); return; }
  const was = p.id === 'new' ? null : p;
  const v = spEdit(q => { for (const t of l) q.blocks.push(spBlock(q, [t.id])); });
  toast('Added ' + plural(l.length, 'task') + ' for today.', 'Undo', () => { if (was) Store.putSprint(was); else if (v) Store.delSprint(v.id); render(); });
}
function spAddItem(id) { // from the ⋯ menu of a task or an activity
  const p = spPlan(), was = p.id === 'new' ? null : p;
  if (spSlots(p) <= spUsed(p)) { spFull(p); return; }
  const v = spEdit(q => { q.blocks.push(spBlock(q, [id])); }); if (!v) return;
  toast('“' + spName(id) + '” is in “' + v.name + '”.', 'Undo', () => { if (was) Store.putSprint(was); else Store.delSprint(v.id); toast('Taken out.'); });
}
function spMove(i, to) { spEdit(p => { if (to < 0 || to >= p.blocks.length) return; const [b] = p.blocks.splice(i, 1); p.blocks.splice(to, 0, b); }); }
function spDrop(i) {
  const was = spPlan(), b = was.blocks[i]; if (!b) return;
  spEdit(p => { p.blocks.splice(i, 1); });
  toast('“' + spNames(b.items) + '” is out of the sprint.', 'Undo', () => { Store.putSprint(was); });
}
function spItems(i) { const b = spPlan().blocks[i]; if (!b) return; spPick('What’s in this row?', b.items, v => { if (!v.length) spDrop(i); else spEdit(p => { if (p.blocks[i]) p.blocks[i].items = v; }); }); }
function spRowMenu(i) {
  const p = spPlan(), b = p.blocks[i]; if (!b) return;
  const l = [['Change what’s in it', () => spItems(i)]];
  if (i) l.push(['Move up', () => spMove(i, i - 1)]);
  if (i < p.blocks.length - 1) l.push(['Move down', () => spMove(i, i + 1)]);
  l.push(['Duplicate', () => { if (spUsed(p) + b.n > spSlots(p)) spFull(p); else spEdit(q => { q.blocks.splice(i + 1, 0, { ...b, items: [...b.items], id: T.uid('b') }); }); }]);
  l.push(['Take it out', () => spDrop(i), 'warn']);
  menuSheet(spNames(b.items), l);
}
function spNew(from) {
  const l = spPlans(), used = new Set(l.map(x => x.name)); let name = from ? copyName(from.name) : 'Sprint ' + (l.length + 1), n = l.length + 1;
  while (used.has(name)) name = from ? copyName(name) : 'Sprint ' + (++n);
  spSave({ ...(from ? JSON.parse(JSON.stringify(from)) : { type: 'plan', len: spPlan().len, slot: spPlan().slot, fix: spPlan().fix, blocks: [] }), id: 'new', name });
}
function spPlanMenu() {
  const p = spPlan(), l = [['New sprint', () => spNew()]];
  if (p.id !== 'new') {
    l.push(['Duplicate this sprint', () => spNew(p)]);
    if (p.blocks.some(b => b.items.some(x => S.done.has(x)))) l.push(['Take out what’s done', () => { const g = spClear(p.id); render(); toast(plural(g.length, 'finished task') + ' taken out.', 'Undo', () => Store.putSprint(p)); }]);
    if (p.blocks.length) l.push(['Empty its slots', () => { spEdit(q => { q.blocks = []; }); toast('The slots are empty.', 'Undo', () => Store.putSprint(p)); }]);
    l.push(['Delete this sprint', () => { Store.delSprint(p.id); render(); toast('“' + p.name + '” is deleted.', 'Undo', () => { Store.putSprint(p); ui.spPlan = p.id; render(); }); }, 'warn']);
  }
  menuSheet(p.name, l);
}

/* sounds: made by the app, so there is no file to load. Loud for Fun, soft for Hard */
function spAudio() {
  try { spAC = spAC || new (window.AudioContext || window.webkitAudioContext)(); if (spAC.state !== 'running') spAC.resume().catch(() => {}); } catch (e) { spAC = null; }
  return spAC;
}
function spTone(f, at, len, type, vol) {
  const c = spAC, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.setValueAtTime(vol, t + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + len + 0.02);
}
function spBeep() { spBeat = now(); if (spAudio()) { try { [0, 0.2, 0.4, 0.6].forEach((x, i) => spTone(i % 2 ? 1245 : 932, x, 0.17, 'square', 0.6)); } catch (e) { /* no sound */ } } try { if (navigator.vibrate) navigator.vibrate([350, 120, 350]); } catch (e) { /* no vibration */ } }
function spChime() { if (spAudio()) { try { [[523, 0], [659, 0.22], [784, 0.44]].forEach(([f, x]) => spTone(f, x, 0.9, 'sine', 0.22)); } catch (e) { /* no sound */ } } try { if (navigator.vibrate) navigator.vibrate(180); } catch (e) { /* no vibration */ } }

/* the corner message of Windows (or the phone), when Time tree isn't in front of you */
const spCanAsk = () => 'Notification' in window && 'serviceWorker' in navigator;
async function spNotify(title, body, loud, actions) {
  try {
    if (!spCanAsk() || Notification.permission !== 'granted' || (!document.hidden && document.hasFocus())) return;
    const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return;
    await reg.showNotification(title, { body, tag: 'time-tree-sprint', renotify: true, requireInteraction: loud, icon: 'icon-192.png', actions });
  } catch (e) { /* the sound and the screen still tell you */ }
}
async function spQuiet() { try { const reg = await navigator.serviceWorker.getRegistration(); for (const n of await reg.getNotifications({ tag: 'time-tree-sprint' })) n.close(); } catch (e) { /* none */ } }
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const w = e.data && e.data.sprint; if (!w) return;
  if (location.hash !== '#sprint') location.hash = '#sprint';
  if (w === 'next') spDo(spNext); else if (w === 'stay') spDo(() => { if (sp.over) spStay(); });
});

/* the clock: a worker ticks at the right time even when the window is minimized, where the page's own timers get slow */
(() => {
  const slow = () => setInterval(spTick, 500);
  try {
    const u = URL.createObjectURL(new Blob(['let t=0;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}'], { type: 'text/javascript' }));
    const w = new Worker(u); let ok = false;
    w.onmessage = () => { ok = true; spTick(); }; w.onerror = () => { if (!ok) slow(); };
    w.postMessage(500);
  } catch (e) { slow(); }
})();
// only one window at a time runs the sprint; if you close it, another open one takes over
function spHold() {
  if (spMine || spLock) return;
  if (!navigator.locks) { spMine = true; return; }
  spLock = navigator.locks.request('time-tree-sprint', () => { if (!spHere()) { spLock = null; return; } spMine = true; return new Promise(res => { spFree = res; }); }).catch(() => { spMine = true; });
}
function spRelease() { spMine = false; spLock = null; if (spFree) { spFree(); spFree = null; } }
let spWL = null;
async function spWake() { // keeps a phone's screen on while a sprint runs
  const want = spHere() && sp.ph !== 'pause' && ui.spAwake !== false && spPhone() && !document.hidden;
  try {
    if (want && !spWL && navigator.wakeLock) { spWL = await navigator.wakeLock.request('screen'); spWL.addEventListener('release', () => { spWL = null; }); }
    else if (!want && spWL) { const l = spWL; spWL = null; await l.release(); }
  } catch (e) { spWL = null; }
}
document.addEventListener('visibilitychange', () => { if (sp) { spWake(); spTick(); } });

/* running it */
const spKeep = () => { try { if (sp) localStorage.setItem(SP_KEY, JSON.stringify(sp)); else localStorage.removeItem(SP_KEY); } catch (e) { /* only in memory */ } };
const spB = () => sp.blocks[sp.i];
const spHere = () => !!sp && sp.by === SP_ME;
const spWhere = () => sp.on === (spPhone() ? 'phone' : 'computer') ? 'another device' : 'your ' + sp.on;
const spNet = () => !!S.link && navigator.onLine;
// when the timer of this row stops: now, or on time if the row (or the whole sprint) was already over
const spStopAt = () => sp.ph !== 'ring' ? now() : sp.fin && !spB().fun ? sp.stop : Math.min(sp.end, sp.stop || Infinity);
function spShare() { // you did something here: every device gets it, and this one rings from now on
  if (sp.ph === 'ring') spStop(spStopAt());
  sp.by = SP_ME; sp.on = spPhone() ? 'phone' : 'computer'; sp.rev = (sp.rev || 0) + 1; sp.gone = 0;
  Store.putLive(T.live(sp)); spHold();
  clearTimeout(spPT); if (S.link) spPT = setTimeout(() => Store.poll(), 500);
  spDone();
}
const spFrom = x => ({ ...JSON.parse(JSON.stringify(x)), over: false, ask: 0, gone: 0 });
function spPull() { // what another device (or another window) did with it
  const all = [...S.live.values()].sort((x, y) => y.at - x.at), x = all[0];
  if (x && x.by === SP_ME) for (const o of all.slice(1)) { if (o.tid && S.running.has(o.tid)) stopTimer(o.tid, now(), 'r' + o.tid); Store.delLive(o.id); } // two devices started one at the same time: the last one stays
  if (!x) { if (sp) { sp = null; spKeep(); spRelease(); spQuiet(); spWake(); spPaint(); render(); toast('The sprint has ended.'); } return; }
  if (sp && sp.id === x.id && sp.rev === x.rev && sp.by === x.by) return;
  const was = spHere(); sp = spFrom(x);
  if (spHere()) spHold(); else { spRelease(); spQuiet(); if (was && !document.hidden) toast('The sprint now runs on ' + spWhere() + '.'); }
  spDone();
}
// a button of the sprint: when another device may have done something meanwhile, look there first
async function spDo(fn) {
  if (!sp || spBusy) return;
  if (spNet() && (!spHere() || now() < spWait)) {
    const id = sp.id, rev = sp.rev, by = sp.by; spBusy = true; document.body.classList.add('spbusy');
    try { spPolled = now(); await Promise.race([Store.poll(), new Promise(res => setTimeout(res, 4000))]); } catch (e) { /* the state here is the best there is */ }
    spBusy = false; document.body.classList.remove('spbusy'); spPull();
    if (!sp) return;
    if (sp.id !== id || sp.rev !== rev || sp.by !== by) { toast('It had already changed on ' + (spHere() ? 'this device' : spWhere()) + '. This is where it is now.'); return; }
  }
  fn();
}
function spStop(at) { // the time so far goes to a normal record (under ten seconds is a slip, not a record)
  if (!sp || !sp.tid) return;
  const r = S.running.get(sp.tid), ms = Math.max(0, at - (r ? r.s : sp.ts));
  if (r) { if (ms < 10000) { clearTimeout(runSaveT[r.id]); delete runPatch[r.id]; Store.delTimer(r.id); } else stopTimer(r.id, at, 'r' + r.id); } // the same record, should two devices stop it
  spB().spent += ms; sp.tid = null;
}
function spTimer(item, t) {
  spStop(t);
  const k = S.tasks.get(item), a = k ? k.a || null : item;
  for (const r of runList()) if (S.settings.stop !== false || ((r.k || null) === (k ? item : null) && (r.a || null) === a)) stopTimer(r.id, t);
  sp.tid = T.uid('t'); sp.ts = t; sp.cur = item; sp.gone = 0;
  Store.putTimer({ id: sp.tid, a, k: k ? item : null, s: t, c: '', t: [] });
}
function spStart(plan) {
  if (!guard()) return;
  const p = plan || spPlan(), blocks = p.blocks.map(b => ({ n: b.n, items: b.items.filter(spLive), fun: b.fun, step: b.step, spent: 0 })).filter(b => b.items.length);
  if (!blocks.length) { toast(p.blocks.length ? 'Everything in this sprint is already done. Put something new in it.' : 'Put something in the slots first.'); return; }
  spAudio();
  if (spCanAsk() && Notification.permission === 'default') { try { Notification.requestPermission().then(() => render()); } catch (e) { /* asked another way */ } }
  const t0 = now();
  for (const x of [...S.live.values()]) Store.delLive(x.id);
  sp = { id: T.uid('v'), by: SP_ME, rev: 0, plan: p.id, name: p.name, slot: p.slot, blocks, at: t0, stop: p.fix ? t0 + p.len * 60000 : 0, i: 0, ph: 'run' };
  spHold(); if (ui.view !== 'sprint') location.hash = '#sprint';
  spBegin(0); window.scrollTo(0, 0);
}
/* What comes from row "from" on when it starts at t, each with the time it gets. With a fixed end (2.39), the time you took
   extra comes out of it: free slots go first, then the longest row gives a slot, and so on. Each keeps one slot while there
   is room for it, then the last ones drop out. */
function spAhead(from, t) {
  const one = sp.slot * 60000, out = sp.fin ? [] : sp.blocks.map((b, i) => ({ b, i, ms: b.n * one })).filter(x => x.i >= from && x.b.items.some(spLive));
  if (!sp.stop) return out;
  let lack = out.reduce((n, x) => n + x.ms, 0) - Math.max(0, sp.stop - t);
  while (lack > 0 && out.length) {
    const big = out.reduce((m, x) => x.ms >= m.ms ? x : m), last = out[out.length - 1];
    if (big.ms > one) { const c = Math.min(lack, one, big.ms - one); big.ms -= c; lack -= c; }
    else if (last.ms - lack >= one / 2) { last.ms -= lack; lack = 0; }
    else { lack -= last.ms; out.pop(); }
  }
  return out;
}
const spThen = () => sp.ph === 'run' && !sp.over ? sp.end : sp.ph === 'pause' ? now() + sp.left : now(); // when the next row can start
const spMs = ms => spMin(Math.max(1, Math.round(ms / 60000)));
const spStayMs = () => sp.stop ? Math.max(0, Math.min(sp.slot * 60000, sp.stop - now())) : sp.slot * 60000;
function spCost() { // with a fixed end: what staying takes from the rows that follow
  if (!sp.stop) return '';
  const t = now(), is = spAhead(sp.i + 1, t), then = spAhead(sp.i + 1, t + spStayMs()), get = x => then.find(y => y.i === x.i), gone = is.filter(x => !get(x));
  if (gone.length) return 'If you stay, there’s no time left for “' + spNames(gone.map(x => x.b.items).flat(), 1) + '”.';
  const less = is.find(x => spMs(get(x).ms) !== spMs(x.ms)); return less ? 'If you stay, “' + spNames(less.b.items) + '” gets ' + spMs(get(less).ms) + ' instead of ' + spMs(less.ms) + '.' : '';
}
function spBegin(i) {
  while (i < sp.blocks.length && !sp.blocks[i].items.some(spLive)) { sp.blocks[i].skip = true; i++; }
  if (i >= sp.blocks.length) { spFinish(); return; }
  const t = now(), got = spAhead(i, t)[0]; if (!got) { spFinish(); return; }
  sp.i = i; sp.ph = 'run'; sp.all = got.ms; sp.end = t + got.ms; sp.over = false; sp.ask = 0; sp.cur = null; sp.tid = null;
  spTimer(spB().items.find(spLive), t);
  spShare();
}
const spDone = () => { spKeep(); spWake(); spPaint(); render(); };
function spNext() { // move on, from a Hard row, from the alarm, or before the time is up
  if (!sp) return;
  spQuiet(); spStop(spStopAt());
  if (sp.fin || sp.i + 1 >= sp.blocks.length) spFinish(); else spBegin(sp.i + 1);
}
function spStay() { if (!sp || sp.ph !== 'run') return; spQuiet(); sp.over = false; sp.ask = 0; sp.all = spStayMs(); sp.end = now() + sp.all; spShare(); }
function spPause() { if (!sp || sp.ph !== 'run') return; spQuiet(); sp.left = Math.max(0, sp.end - now()); spStop(now()); sp.ph = 'pause'; sp.over = false; spShare(); }
function spResume() {
  if (!sp || sp.ph !== 'pause') return;
  spAudio(); const t = now(), b = spB(), it = b.items.includes(sp.cur) && spLive(sp.cur) ? sp.cur : b.items.find(spLive);
  sp.ph = 'run'; sp.end = Math.min(sp.stop || Infinity, t + Math.max(30000, sp.left || 0)); sp.ask = 0; sp.over = false; if (it) spTimer(it, t); spShare();
}
function spSwitch(id) { if (!sp || !spLive(id)) return; if (sp.ph === 'pause') { sp.cur = id; spResume(); return; } if (sp.ph !== 'run' || (sp.cur === id && sp.tid)) return; spTimer(id, now()); spShare(); }
function spRing(quiet) { // a Fun row is over: its time stops by itself, on time
  const late = now() - sp.end, b = spB(), nx = spNextB(); if (!quiet) spStop(sp.end); sp.ph = 'ring'; sp.rung = now(); sp.mute = quiet || late > 600000; spBeat = 0;
  if (!sp.mute) { spBeep(); spNotify('Time’s up: ' + spNames(b.items), nx ? 'Next: ' + spNames(nx.items) + (nx.step ? '. First step: ' + nx.step : '') : 'That was the last one.', true, [{ action: 'next', title: nx ? 'Start the next one' : 'Finish' }]); }
  spDone();
}
function spOver(quiet) { // the fixed end: everything stops, whatever is running
  const late = now() - sp.stop; if (!quiet && sp.ph === 'run') spStop(spB().fun ? Math.min(sp.end, sp.stop) : sp.stop);
  sp.ph = 'ring'; sp.fin = true; sp.over = false; sp.rung = now(); sp.mute = quiet || late > 600000; spBeat = 0;
  if (!sp.mute) { spBeep(); spNotify('The sprint is over', 'It’s ' + hm(sp.stop) + ', the end you set.', true, [{ action: 'next', title: 'Finish' }]); }
  spDone();
}
function spNudge(quiet) { // a Hard row is over: a soft chime, then again after each slot while you stay
  const nx = spNextB(), first = !sp.over; sp.over = true; sp.ask = now() + sp.slot * 60000; if (quiet) { spDone(); return; }
  spChime();
  spNotify('Stay or move on?', (first ? 'The time for ' : 'You’re still on ') + spNames(spB().items) + (first ? ' is up.' : '.') + (nx ? ' Next: ' + spNames(nx.items) + (nx.step ? '. First step: ' + nx.step : '') : ' It’s the last one.') + (spCost() ? ' ' + spCost() : ''), true,
    [{ action: 'stay', title: 'Stay ' + spMs(spStayMs()) }, { action: 'next', title: nx ? 'Move on' : 'Finish' }]);
  spDone();
}
const spNextB = () => { const x = spAhead(sp.i + 1, spThen())[0]; return x ? x.b : null; };
// the timer was stopped somewhere else: a ticked task hands over to the next one of the row, anything else pauses the sprint
function spWatch() {
  if (!spHere() || !spMine || !S.ready || sp.ph !== 'run' || !sp.tid || S.running.has(sp.tid)) return;
  const ticked = S.done.has(sp.cur);
  if (!ticked) { sp.gone = sp.gone || now(); if (now() - sp.gone < 1500) return; }
  const t = ticked ? Math.max(sp.ts, S.done.get(sp.cur).done) : sp.gone; spB().spent += Math.max(0, t - sp.ts); sp.tid = null; sp.gone = 0;
  if (ticked) { const nx = spB().items.find(spLive); if (nx) spTimer(nx, now()); else sp.cur = null; }
  else { sp.left = Math.max(0, sp.end - t); sp.ph = 'pause'; sp.over = false; toast('The sprint is paused, because its timer was stopped.'); }
  spShare();
}
// the tasks you ticked off leave the plan, and a row with nothing left in it gives its slots back (2.41). Gives the names of what left
function spClear(id) {
  const p = S.sprints.get(id); if (!p || p.type !== 'plan') return [];
  const gone = [...new Set(p.blocks.flatMap(b => b.items.filter(x => S.done.has(x))))]; if (!gone.length) return [];
  Store.putSprint({ ...p, blocks: p.blocks.map(b => ({ ...b, items: b.items.filter(x => !S.done.has(x)) })).filter(b => b.items.length) });
  return gone.map(spName);
}
function spFinish(early) {
  if (!sp) return;
  spStop(spStopAt());
  const s = sp, run = T.sprint({ id: 'p' + sp.id, type: 'run', name: s.name, plan: s.plan, at: s.at, end: now(), early: !!early,
    blocks: s.blocks.map(b => ({ name: spNames(b.items), fun: b.fun, plan: b.n * s.slot * 60000, spent: Math.round(b.spent), ticked: b.items.filter(x => (S.done.get(x) || {}).done >= s.at).length })) });
  sp = null; spKeep(); spRelease(); spQuiet(); spWake(); Store.delLive(s.id); clearTimeout(spPT); if (S.link) spPT = setTimeout(() => Store.poll(), 500);
  if (run.blocks.some(b => b.spent)) { Store.putSprint(run); for (const x of spRuns().slice(200)) Store.delSprint(x.id); }
  const gone = spClear(s.plan);
  spPaint(); render(); spRunSheet(run, true, gone);
}
function spRunSheet(r, fresh, gone) {
  const spent = r.blocks.reduce((n, b) => n + b.spent, 0), ticked = r.blocks.reduce((n, b) => n + b.ticked, 0), p0 = S.sprints.get(r.plan), plan = p0 && p0.blocks.some(b => b.items.some(spLive)) ? p0 : null;
  openSheet('<h3 id="sheetTitle">' + (fresh ? (r.early ? 'Sprint ended' : 'Sprint finished') : esc(r.name)) + '</h3><p>' + esc(shortDate(r.at) + ', ' + hm(r.at) + '–' + hm(r.end) + '. ' + T.fmtDur(spent) + ' recorded' + (ticked ? ', ' + plural(ticked, 'task') + ' ticked off' : '') + '.') + '</p>' +
    '<table class="sptab"><thead><tr><th></th><th>Planned</th><th>Spent</th></tr></thead><tbody>' + r.blocks.map(b => '<tr class="' + (b.fun ? 'fun' : 'hard') + '"><td><i class="spdot" aria-hidden="true"></i>' + esc(b.name) + (b.ticked ? ' <span class="spok">✓</span>' : '') + '</td><td>' + T.fmtDur(b.plan) + '</td><td>' + (b.spent ? T.fmtDur(b.spent) : '–') + '</td></tr>').join('') + '</tbody></table>' +
    (gone && gone.length ? '<p class="spgone">' + esc(gone.length > 3 ? gone.length + ' finished tasks' : gone.map(x => '“' + x + '”').join(gone.length === 2 ? ' and ' : ', ')) + (gone.length > 1 ? ' are out of the sprint.' : ' is out of the sprint.') + (p0 ? ' Free slots now: ' + Math.max(0, spSlots(p0) - spUsed(p0)) + '.' : '') + '</p>' : '') +
    '<div class="btns">' + (fresh ? '' : '<button type="button" class="btn left" data-del>Delete</button>') + (plan ? '<button type="button" class="btn" data-again>Do it again</button>' : '') + '<button type="button" class="btn pri" data-x>Close</button></div>', sh => {
    const g = sh.querySelector('[data-again]'), d = sh.querySelector('[data-del]');
    if (g) g.addEventListener('click', () => { closeSheet(); if (sp) toast('A sprint is already running.'); else spStart(plan); });
    if (d) d.addEventListener('click', () => { closeSheet(); Store.delSprint(r.id); toast('Deleted from your past sprints. The records stay.', 'Undo', () => Store.putSprint(r)); });
  }, { noFocus: true });
}
function spTick() {
  if (!spReady) return;
  const t = now(), gap = t - spSeen, net = spNet(), look = () => { spPolled = t; return Store.poll(); }; spSeen = t;
  if (net && !document.hidden && (sp || ui.view === 'sprint') && t - spPolled > 15000) look(); // what your other devices did
  if (!sp) return;
  if (net && gap > 15000) { spWait = t + 6000; look().finally(() => { spWait = 0; }); } // just woken up: first see whether it went on elsewhere
  const here = spHere(), act = here && spMine;
  if (act && net && sp.ph === 'run' && t < sp.end && t >= sp.end - 8000 && sp.chk !== sp.end) { sp.chk = sp.end; look(); }
  if (t >= spWait && (act || !here)) {
    if (act) spWatch(); if (!sp) return;
    if (sp.stop && t >= sp.stop && !sp.fin) spOver(!act);
    else if (sp.ph === 'run' && t >= sp.end) { if (spB().fun) spRing(!act); else if (!sp.over || t >= sp.ask) spNudge(!act); }
    else if (act && sp.ph === 'ring' && !sp.mute && t - spBeat >= 1500 && t - sp.rung < 300000) spBeep();
  }
  // with a fixed end, the time left for what follows melts while you stay or pause: the tab shows it minute by minute
  if (sp.stop && ui.view === 'sprint') { const k = spAhead(sp.i + 1, spThen()).map(x => x.i + ':' + spMs(x.ms)).join(); if (k !== spAheadK) { spAheadK = k; render(); } }
  spPaint();
}
const spLeft = () => sp.ph === 'pause' ? spFmt(sp.left) : sp.ph === 'ring' ? '0:00' : now() < sp.end ? spFmt(sp.end - now()) : '+' + spFmt(now() - sp.end);
// what changes every second, wherever you are in the app: the tab, the window's title, the clock, the alarm and the question
function spPaint() {
  const tab = $('spTab'), run = !!sp, left = run ? spLeft() : ''; tab.hidden = !run; if (run) tab.textContent = left;
  if (run) { if (document.title !== spTitle1) spTitle0 = document.title; spTitle1 = (sp.ph === 'pause' ? 'Paused' : left) + ' · ' + spNames(sp.cur && sp.ph !== 'ring' ? [sp.cur] : spB().items); if (document.title !== spTitle1) document.title = spTitle1; }
  else if (spTitle0 !== null) { if (document.title === spTitle1) document.title = spTitle0; spTitle0 = null; spTitle1 = ''; }
  const unmet = run && sp.fin ? sp.blocks.slice(sp.i + 1).flatMap(x => x.items.filter(spLive)) : [];
  const ring = run && sp.ph === 'ring' && spHere(), ask = run && sp.ph === 'run' && sp.over && (spHere() || ui.view === 'sprint'), nx = ring || ask ? spNextB() : null;
  const step = nx && nx.step ? '<p class="spstep1">First step: <b>' + esc(nx.step) + '</b></p>' : '';
  const put = (el, on, h) => { if (el.hidden === on) el.hidden = !on; h = on ? h : ''; if (el._h !== h) { el.innerHTML = h; el._h = h; return on; } return false; };
  if (put($('spOv'), ring, !ring ? '' : '<div class="spovb" role="alertdialog" aria-modal="true" aria-labelledby="spOvT" tabindex="-1"><p class="spk">Time’s up' + (sp.fin ? ' · ' + hm(sp.stop) : '') + '</p><h2 id="spOvT">' + (sp.fin ? 'The sprint is over' : esc(spNames(spB().items)) + ' is over') + '</h2>' +
    (sp.fin ? (unmet.length ? '<p class="spnx">Not reached: <b>' + esc(spNames(unmet, 3)) + '</b>. Still in your plan for next time.</p>' : '<p class="spnx">You set it to stop now.</p>') : nx ? '<p class="spnx">Next: <b>' + esc(spNames(nx.items)) + '</b></p>' + step : '<p class="spnx">That was the last one.</p>') +
    '<button type="button" class="btn pri spgo" data-sp="next">' + (nx ? 'Start the next one' : 'Finish the sprint') + '</button>' + (nx ? '<button type="button" class="btn spend" data-sp="end">End the sprint here</button>' : '') + '</div>')) $('spOv').firstChild.focus({ preventScroll: true });
  put($('spAsk'), ask, !ask ? '' : '<div class="spaskt"><b>Stay or move on?</b><span>' + (nx ? 'Next: ' + esc(spNames(nx.items)) + (nx.step ? '. First step: ' + esc(nx.step) : '') : 'It’s the last one.') + (spCost() ? ' <em>' + esc(spCost()) + '</em>' : '') + '</span></div><div class="spaskb"><button type="button" class="btn" data-sp="stay">Stay ' + spMs(spStayMs()) + '</button><button type="button" class="btn pri" data-sp="next">' + (nx ? 'Move on' : 'Finish') + '</button></div>');
  document.body.classList.toggle('spasking', !!ask);
  const c = $('spClock'); if (c && run && c.textContent !== left) c.textContent = left;
  const bar = $('spCur'); if (bar && run) { const all = sp.all || spB().n * sp.slot * 60000; bar.style.width = (sp.ph === 'ring' || sp.over ? 100 : Math.min(100, Math.max(0, 100 - 100 * (sp.ph === 'pause' ? sp.left : sp.end - now()) / all))) + '%'; }
}

/* the Sprint tab */
function drawSprint() {
  const box = $('spBox'); if (spDown || !S.ready) return;
  const ae = document.activeElement; if (ae && ae.tagName === 'INPUT' && ae.type !== 'checkbox' && box.contains(ae)) return; // you're typing here: it's drawn when you leave the field
  const h = sp ? spRunHTML() : spPlanHTML();
  if (h !== spShown || !box.firstChild) {
    const f = ae && box.contains(ae) && ae.dataset.sp ? [ae.dataset.sp, ae.dataset.b, ae.dataset.id] : null;
    box.innerHTML = h; spShown = h;
    if (f) { const el = [...box.querySelectorAll('[data-sp]')].find(x => x.dataset.sp === f[0] && x.dataset.b === f[1] && x.dataset.id === f[2] && !x.disabled); if (el) el.focus({ preventScroll: true }); }
  }
  spPaint();
}
function spPlanHTML() {
  const p = spPlan(), all = spPlans(), slots = spSlots(p), used = spUsed(p), free = slots - used, today = free > 0 ? spToday(p).length : 0;
  let no = 0;
  const strip = p.blocks.map((b, i) => Array.from({ length: b.n }, (_, j) => '<button type="button" class="spsq ' + (b.fun ? 'fun' : 'hard') + (j ? ' more' : '') + (++no > slots ? ' out' : '') + '" data-sp="row" data-b="' + i + '"' + (j ? ' tabindex="-1" aria-hidden="true"' : ' aria-label="' + esc(spNames(b.items)) + ', ' + plural(b.n, 'slot') + '"') + '>' + (j ? '' : i + 1) + '</button>').join('')).join('') +
    Array.from({ length: Math.max(0, Math.min(free, 150)) }, (_, j) => '<button type="button" class="spsq free" data-sp="add"' + (j ? ' tabindex="-1" aria-hidden="true"' : ' aria-label="Fill a free slot"') + '>' + (j ? '' : '+') + '</button>').join('');
  const row = (b, i) => {
    const names = b.items.map(x => spLive(x) ? esc(spName(x)) : '<s>' + esc(spName(x)) + '</s>').join(' <span class="spplus">+</span> ');
    return '<div class="spb ' + (b.fun ? 'fun' : 'hard') + '" data-b="' + i + '"><button type="button" class="spgrip" data-b="' + i + '" aria-label="Move “' + esc(spNames(b.items)) + '”: drag it, or use the up and down arrows"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g></svg></button>' +
      '<span class="spno" aria-hidden="true">' + (i + 1) + '</span>' +
      '<button type="button" class="spbt" data-sp="items" data-b="' + i + '">' + names + '</button>' +
      '<button type="button" class="tmore spdots" data-sp="row" data-b="' + i + '" aria-label="Options for “' + esc(spNames(b.items)) + '”">' + dotsSVG + '</button>' +
      '<div class="spctl"><span class="spnum"><button type="button" data-sp="less" data-b="' + i + '" aria-label="One slot less"' + (b.n < 2 ? ' disabled' : '') + '>−</button><span>' + plural(b.n, 'slot') + '<small>' + spMin(b.n * p.slot) + '</small></span><button type="button" data-sp="plus" data-b="' + i + '" aria-label="One slot more"' + (free < 1 ? ' disabled' : '') + '>+</button></span>' +
      '<span class="spkind" role="group" aria-label="How it ends"><button type="button" data-sp="fun" data-b="' + i + '" aria-pressed="' + b.fun + '">Fun</button><button type="button" data-sp="hard" data-b="' + i + '" aria-pressed="' + !b.fun + '">Hard</button></span></div>' +
      '<input type="text" class="spstep" data-f="step" data-b="' + i + '" value="' + esc(b.step) + '" maxlength="300" placeholder="First tiny step, like “open the file”" aria-label="First tiny step of “' + esc(spNames(b.items)) + '”"></div>';
  };
  const chips = all.length ? '<div class="chips spchips" role="group" aria-label="Your sprints">' + all.map(x => '<button type="button" class="tfc" data-sp="plan" data-id="' + esc(x.id) + '" aria-pressed="' + (x.id === p.id) + '">' + esc(x.name) + '</button>').join('') + '<button type="button" class="tfc spnew" data-sp="new">+ New sprint</button></div>' : '';
  const runs = spRuns();
  return chips + '<div class="card spplan"><div class="sphead"><input type="text" class="spname" data-f="name" value="' + esc(p.name) + '" maxlength="120" aria-label="Name of the sprint"><button type="button" class="tmore" data-sp="pmenu" aria-label="Options for this sprint">' + dotsSVG + '</button></div>' +
    '<div class="spnums"><label>In total <input type="number" inputmode="numeric" data-f="len" min="1" max="600" value="' + p.len + '"> min</label><label>Each slot <input type="number" inputmode="numeric" data-f="slot" min="1" max="120" value="' + p.slot + '"> min</label>' +
    '<span class="spsum">' + plural(slots, 'slot') + (free > 0 ? ', ' + free + ' free' : free < 0 ? ', ' + (-free) + ' too many' : ', all filled') + '</span></div>' +
    '<label class="chk spfix"><input type="checkbox" data-f="fix"' + (p.fix ? ' checked' : '') + '><span><b>Fixed end time</b><small>' + (p.fix ? 'It always stops ' + spMin(p.len) + ' after the start. If you stay longer on a task, the ones after it get less time.' : 'If you stay longer on a task, the sprint ends later.') + '</small></span></label>' +
    '<div class="spstrip" role="group" aria-label="The slots">' + strip + '</div>' +
    (free < 0 ? '<p class="err">' + spMin(-free * p.slot) + ' more than the total. ' + (p.fix ? 'The rows will get less time, so that it still stops at the end.' : 'The sprint will just last longer.') + '</p>' : '') +
    (p.blocks.length ? '<div class="spbs" id="spRows">' + p.blocks.map(row).join('') + '</div>' : '<p class="spempty">Put tasks or activities in the slots. Start with something you enjoy: it gets you going.</p>') +
    '<div class="acts spacts"><button type="button" class="btn" data-sp="add">+ Add to the sprint</button>' + (today ? '<button type="button" class="btn" data-sp="fill">Fill with today’s tasks</button>' : '') + '</div>' +
    (p.blocks.length ? '<p class="hint"><b>Fun</b> ends with a loud alarm, no snooze. <b>Hard</b> ends with a soft chime: you stay or move on.</p>' : '') +
    '<button type="button" class="btn pri spgo" data-sp="start"' + (p.blocks.length ? '' : ' disabled') + '>▶ Start' + (used ? ' · ' + spMin(used * p.slot) : '') + '</button></div>' +
    spAlertsHTML() +
    (runs.length ? '<div class="card"><h2>Past sprints</h2><div class="spruns">' + runs.slice(0, ui.spMore ? 200 : 6).map(r => { const s = r.blocks.reduce((n, b) => n + b.spent, 0), pl = r.blocks.reduce((n, b) => n + b.plan, 0), k = r.blocks.reduce((n, b) => n + b.ticked, 0);
      return '<button type="button" class="sprow" data-sp="past" data-id="' + esc(r.id) + '"><span><b>' + esc(r.name) + '</b><small>' + esc(shortDate(r.at) + ', ' + hm(r.at)) + (k ? ' · ' + plural(k, 'task') + ' ticked off' : '') + '</small></span><span class="spr2">' + T.fmtDur(s) + '<small>of ' + T.fmtDur(pl) + '</small></span></button>'; }).join('') + '</div>' +
      (runs.length > 6 && !ui.spMore ? '<button type="button" class="btn sm" data-sp="more">Show all ' + runs.length + '</button>' : '') + '</div>' : '');
}
function spAlertsHTML() {
  const ph = spPhone(), perm = spCanAsk() ? Notification.permission : 'none';
  return '<div class="card"><h2>Alerts on this ' + (ph ? 'phone' : 'computer') + '</h2><p>' + (ph ? 'A locked phone can silence Time tree, so set your own alarm too: each slot shows the time it ends.' : 'Keep Time tree open. It can be minimized or behind other windows, and it still rings. If you close it, it can’t ring.') + '</p>' +
    (S.link ? '<p>A sprint shows on all your devices. It rings on the one where you last tapped a button.</p>' : '') +
    (perm === 'granted' ? '<p>Notifications are on.' + (ph ? '' : ' If you don’t see them, check “Do not disturb” in Windows.') + '</p>' : perm === 'denied' ? '<p class="err">Notifications are blocked for Time tree. ' + (ph ? 'Allow them in the phone’s settings for the app.' : 'Allow them in the site settings of the app’s window (⋮ at the top, then App info).') + ' The sound still works.</p>' : '') +
    '<div class="acts">' + (perm === 'default' ? '<button type="button" class="btn" data-sp="allow">Allow notifications</button>' : '') + '<button type="button" class="btn" data-sp="loud">Hear the loud alarm</button><button type="button" class="btn" data-sp="soft">Hear the soft chime</button></div>' +
    (ph && navigator.wakeLock ? '<label class="chk"><input type="checkbox" data-f="awake"' + (ui.spAwake !== false ? ' checked' : '') + '> Keep the screen on during a sprint</label>' : '') + '</div>';
}
function spRunHTML() {
  const b = spB(), nx = spNextB(), ring = sp.ph === 'ring', pause = sp.ph === 'pause', live = b.items.filter(spLive);
  const ahead = spAhead(sp.i + 1, spThen()), rest = ahead.reduce((n, x) => n + x.ms, 0), get = new Map(ahead.map(x => [x.b, x.ms])), plan = x => x.n * sp.slot * 60000;
  const after = sp.fin ? [] : sp.blocks.slice(sp.i + 1).filter(x => x !== nx && x.items.some(spLive)), cut = x => get.has(x) && spMs(get.get(x)) !== spMs(plan(x));
  const bar = sp.blocks.map((x, i) => '<i class="' + (x.fun ? 'fun' : 'hard') + (i < sp.i ? ' past' : i === sp.i ? ' cur' : sp.stop && !get.has(x) ? ' none' : '') + '" style="flex:' + (get.has(x) ? get.get(x) / 60000 / sp.slot : x.n) + '">' + (i === sp.i ? '<u id="spCur"></u>' : '') + '</i>').join('');
  const list = b.items.map(id => {
    const task = S.tasks.has(id) || S.done.has(id), done = S.done.has(id), on = sp.cur === id && !!sp.tid;
    return '<li class="' + (done ? 'done' : on ? 'on' : '') + '">' + (task ? '<button type="button" class="tick" data-sp="' + (done ? 'untick' : 'tick') + '" data-id="' + esc(id) + '" aria-label="' + (done ? 'Put back' : 'Tick off') + ' “' + esc(spName(id)) + '”"><i>' + (done ? checkSVG : '') + '</i></button>' : '<span class="tick" aria-hidden="true"></span>') +
      '<span class="spin">' + esc(spName(id)) + '</span>' + (on ? '<span class="spon">now</span>' : !done && spLive(id) && b.items.length > 1 && !ring ? '<button type="button" class="btn sm" data-sp="switch" data-id="' + esc(id) + '">Switch to this</button>' : !on && !done && spLive(id) && sp.ph === 'run' ? '<button type="button" class="btn sm" data-sp="switch" data-id="' + esc(id) + '">Start</button>' : '') + '</li>';
  }).join('');
  const away = spHere() ? '' : '<div class="spaway"><span>' + (pause ? 'Paused on ' + spWhere() + '. You can go on here.' : 'It’s running on ' + spWhere() + ', and rings there.') + '</span>' + (pause ? '' : '<button type="button" class="btn sm" data-sp="here">Go on here</button>') + '</div>';
  return '<div class="card sprun ' + (b.fun ? 'fun' : 'hard') + '">' + away + '<div class="spbar" role="img" aria-label="Part ' + (sp.i + 1) + ' of ' + sp.blocks.length + '">' + bar + '</div>' +
    '<p class="spk">' + (b.fun ? 'Fun' : 'Hard') + ' · ' + (sp.i + 1) + ' of ' + sp.blocks.length + (pause ? ' · paused' : '') + '</p><h2 class="spnow">' + esc(live.length ? sp.cur && spLive(sp.cur) ? spName(sp.cur) : spNames(live) : 'All ticked off') + '</h2>' +
    '<div class="spclock' + (sp.over ? ' over' : '') + '" id="spClock" role="timer"></div>' +
    '<p class="spends">' + (pause ? 'Paused' : ring ? 'Time’s up' : (sp.over ? 'The time was up at ' : b.fun || (sp.stop && sp.end >= sp.stop - 1000) ? 'The alarm rings at ' : 'Until ') + hm(sp.end)) + (sp.stop ? (ring ? '' : '. The sprint stops at <b>' + hm(sp.stop) + '</b>.') : rest && !pause && !ring && !sp.over ? ', the whole sprint until about ' + hm(sp.end + rest) : '') + '</p>' +
    (b.step ? '<p class="spstep1">First step: <b>' + esc(b.step) + '</b></p>' : '') +
    (b.items.length > 1 || b.items.some(isTaskId) ? '<ul class="splist">' + list + '</ul>' : '') +
    '<div class="spbtns">' + (pause ? '<button type="button" class="btn pri" data-sp="resume">▶ Go on</button>' : '<button type="button" class="btn' + (live.length ? '' : ' pri') + '" data-sp="next">' + (!nx ? 'Finish' : ring ? 'Start the next one' : 'Move on') + '</button>' + (ring ? '' : '<button type="button" class="btn" data-sp="pause">Pause</button>')) + (nx || pause ? '<button type="button" class="btn spend" data-sp="end" aria-label="End the sprint">End</button>' : '') + '</div></div>' +
    (nx ? '<div class="card spnextc ' + (nx.fun ? 'fun' : 'hard') + '"><button type="button" class="tmore" data-sp="later" data-b="' + sp.blocks.indexOf(nx) + '" aria-label="Options for what’s next">' + dotsSVG + '</button><p class="spk">Next · ' + spMs(get.get(nx)) + (cut(nx) ? ' instead of ' + spMs(plan(nx)) : '') + '</p><h2>' + esc(spNames(nx.items, 4)) + '</h2>' + (nx.step ? '<p class="spstep1">First step: <b>' + esc(nx.step) + '</b></p>' : '') + '</div>' : '') +
    (after.length ? '<div class="card"><h2>' + (nx ? 'After that' : 'Not reached') + '</h2><div class="spruns">' + after.map(x => '<button type="button" class="sprow ' + (x.fun ? 'fun' : 'hard') + '" data-sp="later" data-b="' + sp.blocks.indexOf(x) + '"><span><b><i class="spdot" aria-hidden="true"></i>' + esc(spNames(x.items, 3)) + '</b></span><span class="spr2">' + (get.has(x) ? spMs(get.get(x)) + (cut(x) ? '<small>instead of ' + spMs(plan(x)) + '</small>' : '') : '<small>no time left</small>') + '</span></button>').join('') + '</div></div>' : '');
}
function spEnd() {
  if (!sp) return;
  if (!spNextB()) { spFinish(); return; }
  if (sp.ph === 'ring') { spFinish(true); return; }
  confirmSheet('End the sprint now?', 'The time so far is kept in your records.', [{ label: 'End the sprint', cls: 'pri', fn: () => spFinish(true) }]);
}
function spLater(i) {
  const b = sp && sp.blocks[i]; if (!b || i <= sp.i) return;
  const l = [];
  if (b !== spNextB()) l.push(['Do it next', () => { if (!sp || sp.blocks[i] !== b) return; sp.blocks.splice(i, 1); sp.blocks.splice(sp.i + 1, 0, b); spShare(); }]);
  l.push(['Skip it this time', () => { const j = sp ? sp.blocks.indexOf(b) : -1; if (j > sp.i) { sp.blocks.splice(j, 1); spShare(); } }]);
  menuSheet(spNames(b.items), l);
}
function spClick(e) {
  const b = e.target.closest('[data-sp]'); if (!b || b.disabled) return;
  const w = b.dataset.sp, i = +b.dataset.b, id = b.dataset.id;
  if (w === 'add') spAdd(); else if (w === 'fill') spFill(); else if (w === 'items') spItems(i); else if (w === 'row') spRowMenu(i);
  else if (w === 'less') spEdit(p => { if (p.blocks[i]) p.blocks[i].n--; }); else if (w === 'plus') { const p = spPlan(); if (spUsed(p) >= spSlots(p)) spFull(p); else spEdit(q => { if (q.blocks[i]) q.blocks[i].n++; }); }
  else if (w === 'fun' || w === 'hard') spEdit(p => { if (p.blocks[i]) p.blocks[i].fun = w === 'fun'; });
  else if (w === 'plan') { ui.spPlan = id; saveUI(); render(); } else if (w === 'new') spNew(); else if (w === 'pmenu') spPlanMenu();
  else if (w === 'start') spStart(); else if (['next', 'stay', 'pause', 'resume', 'end', 'switch', 'tick', 'later', 'here'].includes(w)) {
    spAudio(); const row = sp && sp.blocks[i];
    spDo({ next: spNext, stay: spStay, pause: spPause, resume: spResume, end: spEnd, switch: () => spSwitch(id), later: () => spLater(sp.blocks.indexOf(row)),
      tick: () => { if (!spHere()) spShare(); tick(id); }, here: () => { spShare(); toast('The sprint goes on here, and rings here.'); } }[w]);
  } else if (w === 'untick') untick(id);
  else if (w === 'loud') { spAudio(); spBeep(); } else if (w === 'soft') spChime(); else if (w === 'allow') Notification.requestPermission().then(() => render());
  else if (w === 'past') { const r = S.sprints.get(id); if (r) spRunSheet(r); } else if (w === 'more') { ui.spMore = true; render(); }
}
$('spBox').addEventListener('click', spClick); $('spOv').addEventListener('click', spClick); $('spAsk').addEventListener('click', spClick);
$('spBox').addEventListener('change', e => {
  const f = e.target.dataset.f, v = e.target.value, i = +e.target.dataset.b; if (!f) return;
  if (f === 'awake') { ui.spAwake = e.target.checked; saveUI(); return; }
  if (f === 'fix') { const on = e.target.checked; spEdit(p => { p.fix = on; }); return; }
  if (f === 'step') spEdit(p => { if (p.blocks[i]) p.blocks[i].step = v.trim(); });
  else if (f === 'name') spEdit(p => { p.name = v.trim() || 'My sprint'; });
  else { const n = Math.round(+v); if (n > 0) spEdit(p => { p[f] = n; if (p.slot > p.len) p[f === 'len' ? 'slot' : 'len'] = n; }); else spShown = ''; }
});
$('spBox').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
$('spBox').addEventListener('focusout', e => { if (e.target.tagName === 'INPUT') setTimeout(render, 0); });
// a tap that starts while a field is being left must not lose its button: the tab is drawn again after the tap
$('spBox').addEventListener('pointerdown', () => { spDown = true; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { if (spDown) setTimeout(() => { spDown = false; render(); }, 60); }, true);
// moving a row: by its handle, with a finger or the mouse, or with the arrow keys
$('spBox').addEventListener('pointerdown', e => {
  const g = e.target.closest('.spgrip'); if (!g) return; e.preventDefault();
  const row = g.closest('.spb'), rows = [...row.parentNode.children], from = rows.indexOf(row), y0 = e.clientY, mid = rows.map(r => { const c = r.getBoundingClientRect(); return c.top + c.height / 2; }), h = row.offsetHeight + 8;
  let to = from; g.setPointerCapture(e.pointerId); row.classList.add('drag');
  const mv = ev => { const dy = ev.clientY - y0, c = mid[from] + dy; row.style.transform = 'translateY(' + dy + 'px)'; to = mid.filter((m, k) => k !== from && m < c).length; rows.forEach((r, k) => { if (k !== from) r.style.transform = k > from && k <= to ? 'translateY(-' + h + 'px)' : k < from && k >= to ? 'translateY(' + h + 'px)' : ''; }); };
  const end = ev => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); row.classList.remove('drag'); for (const r of rows) r.style.transform = ''; if (ev.type === 'pointerup' && to !== from) { spShown = ''; spMove(from, to); } };
  g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
});
$('spBox').addEventListener('keydown', e => {
  const g = e.target.closest('.spgrip'); if (!g || !['ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault();
  const i = +g.dataset.b, to = i + (e.key === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= spPlan().blocks.length) return;
  spMove(i, to); setTimeout(() => { const x = $('spBox').querySelector('.spgrip[data-b="' + to + '"]'); if (x) x.focus(); }, 60);
});
// the sprint carries on after the app was closed, reloaded or updated. What this device worked out by itself (the alarm, the
// question) is kept in the browser; the sprint itself is in the store, like everything else
const spRead = t => { try { const x = JSON.parse(t || 'null'); return x && Array.isArray(x.blocks) && x.blocks[x.i] ? x : null; } catch (e) { return null; } };
function spLoad() {
  let t = null; try { t = localStorage.getItem(SP_KEY); } catch (e) { /* none */ }
  const mine = spRead(t), x = [...S.live.values()].sort((p, q) => q.at - p.at)[0]; spReady = true;
  if (mine && !mine.rev) { sp = mine; sp.id = T.uid('v'); spShare(); } // started before 2.40, when a sprint stayed on its own device
  else if (mine && mine.by === SP_ME && !Store.gone('live/' + mine.id) && (!x || (x.id === mine.id && x.rev < mine.rev))) { sp = mine; Store.putLive(T.live(sp)); } // closed right after a tap
  else if (x) sp = mine && mine.id === x.id && mine.rev === x.rev && mine.by === x.by ? mine : spFrom(x);
  // the same for its timer: it's put back from its own start
  if (spHere() && sp.ph === 'run' && sp.tid && !S.running.has(sp.tid) && spLive(sp.cur) && ![...S.sessions.values()].some(r => r.s === sp.ts)) { const k = S.tasks.get(sp.cur); Store.putTimer({ id: sp.tid, a: k ? k.a || null : sp.cur, k: k ? sp.cur : null, s: sp.ts, c: '', t: [] }); }
  if (sp) { if (spHere()) spHold(); addEventListener('pointerdown', () => spAudio(), { once: true, capture: true }); }
  spKeep(); spWake(); spPaint(); render();
}
Store.on(() => { if (!S.ready || !spReady) return; spPull(); if (sp) spWatch(); });

/* ---------- routing and start ---------- */
const VIEWS = ['groups', 'track', 'tasks', 'sprint', 'history', 'notes', 'dbs', 'totals', 'completed', 'trash', 'data'];
let routed = false;
function route() {
  const h = location.hash.slice(1), start = look().start;
  if (freshTask && h !== 'page/' + freshTask.id) { pageFlush(); freshLeft(); } // leaving a task just made
  if (h.startsWith('db/')) { // one database, as a table
    const id = decodeURIComponent(h.slice(3));
    const fromPeek = document.body.classList.contains('peek') && dbState.id === id;
    document.body.classList.remove('peek'); ui.peek = null;
    if (ui.view === 'page') { pageFlush(); pg.id = null; pg.built = null; pg.ed = null; $('v-page').hidden = true; $('pg').innerHTML = ''; }
    if (dbState.id !== id || (ui.view !== 'db' && !fromPeek)) { dbState = { id, built: null, q: dbState.id === id ? dbState.q : '', sel: new Set(), more: {} }; window.scrollTo(0, 0); }
    ui.view = 'db'; routed = true; ui.sel = null; ui.asel = null; ui.ksel = null;
    $('ptitle').hidden = true;
    for (const v of VIEWS) $('v-' + v).hidden = true;
    $('v-page').hidden = true; $('v-db').hidden = false;
    for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === 'dbs') a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    render();
    return;
  }
  if (h.startsWith('page/')) { // a page: the tab you came from stays marked
    const id = decodeURIComponent(h.slice(5));
    if (ui.view !== 'page') ui.pageFrom = ui.view === 'db' ? 'dbs' : routed && VIEWS.includes(ui.view) ? ui.view : VIEWS.includes(ui.lastView) ? ui.lastView : 'groups';
    const peek = !!ui.peek && ui.peek === dbState.id && innerWidth >= 900 && !!dbDef(ui.peek) && (ui.view === 'db' || document.body.classList.contains('peek'));
    document.body.classList.toggle('peek', peek);
    if (!peek) { ui.peek = null; $('v-db').hidden = true; dbState.built = null; }
    if (pg.id !== id) { pageFlush(); pg.id = id; pg.built = null; if (peek) $('v-page').scrollTop = 0; else window.scrollTo(0, 0); }
    ui.view = 'page'; routed = true; ui.sel = null; ui.asel = null; ui.ksel = null;
    $('ptitle').hidden = true;
    for (const v of VIEWS) $('v-' + v).hidden = true;
    $('v-page').hidden = false;
    for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === ui.pageFrom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    render();
    return;
  }
  if (ui.view === 'page') { pageFlush(); pg.id = null; pg.built = null; pg.ed = null; $('v-page').hidden = true; $('pg').innerHTML = ''; }
  $('v-db').hidden = true; dbState.built = null; document.body.classList.remove('peek'); ui.peek = null;
  $('ptitle').hidden = false;
  ui.view = VIEWS.includes(h) ? h : !routed && VIEWS.includes(start) ? start : VIEWS.includes(ui.lastView) ? ui.lastView : 'groups';
  routed = true;
  const tab = document.querySelector('.tabs a[data-v="' + ui.view + '"] span');
  $('ptitle').textContent = tab ? tab.textContent : '';
  document.title = (tab ? tab.textContent + ' · ' : '') + 'Time tree';
  if (ui.lastView !== ui.view) { ui.lastView = ui.view; saveUI(); }
  if (ui.view !== 'history') ui.sel = null;
  if (ui.view !== 'track') ui.asel = null;
  if (ui.view !== 'tasks') ui.ksel = null;
  if (ui.view !== 'notes') ui.nsel = null;
  for (const v of VIEWS) $('v-' + v).hidden = v !== ui.view;
  for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === ui.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  const curTab = document.querySelector('.tabs a[aria-current=page]');
  if (curTab) { const nav = curTab.parentElement; const l = curTab.offsetLeft, r = l + curTab.offsetWidth; if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = l - 16; }
  render();
}
addEventListener('hashchange', route);

/* ---------- appearance (Data → Appearance; kept on this device) ---------- */
const LOOK0 = { mode: 'auto', theme: 'default', accent: '#2383e2', font: 'default', size: 'm', density: 'cozy', icons: 'soft', width: 'normal', nav: 'side', pnav: 'top', hide: [], start: 'last',
  bg: 'none', scene: 'bluehour', blur: 0, fade: 0, glass: null, side: 'plain', pic: false, picSw: [] };
const ACCENTS = [['#2383e2', 'Blue'], ['#0a6aa1', 'Sea'], ['#0f7b6c', 'Teal'], ['#448361', 'Green'], ['#9065b0', 'Purple'], ['#c14c8a', 'Pink'],
  ['#d44c47', 'Red'], ['#e0603a', 'Coral'], ['#d9730d', 'Orange'], ['#9f6b53', 'Brown'], ['#55534e', 'Graphite']];
const THEMES = [['default', 'Default', '#ffffff,#191919', '#f7f7f5,#202020', '#37352f,#e6e5e3'], ['warm', 'Warm', '#fbf9f5,#1c1a17', '#f3efe7,#23201c', '#3d3731,#ece6dc'],
  ['sea', 'Sea', '#f8fbfd,#0b141c', '#e8f1f7,#0f1d29', '#0b1a24,#e6f0f6'], ['rose', 'Rose', '#fffafa,#1b1517', '#faedf0,#241b1e', '#3b2e32,#f1e4e7'],
  ['forest', 'Forest', '#f9fbf8,#121814', '#ebf2e8,#18201a', '#26332a,#e2ece4'], ['lavender', 'Lavender', '#fbfaff,#16141d', '#efedfa,#1d1a28', '#2f2b3d,#e8e5f3'],
  ['sky', 'Sky', '#f7fbff,#0c1520', '#e6f1fc,#111d2b', '#10253a,#e3eef9'], ['mint', 'Mint', '#f7fcfa,#0f1816', '#e3f4ee,#14201d', '#183229,#e0f0ea'],
  ['peach', 'Peach', '#fffaf6,#1c1613', '#fdebdf,#251c18', '#3e2c24,#f2e6df'], ['sand', 'Sand', '#fbf8f1,#1a1814', '#f1e9d8,#221f19', '#3a3426,#ebe4d5'],
  ['slate', 'Slate', '#f8f9fb,#121417', '#e9ecf1,#181b20', '#1f2630,#e3e7ed'], ['grape', 'Grape', '#fdf9fe,#18121b', '#f3e8f7,#211826', '#352840,#efe4f4']];
const look = () => {
  const L = { ...LOOK0, ...(ui.look || {}) };
  if (!Array.isArray(L.hide)) L.hide = [];
  if (!Array.isArray(L.picSw)) L.picSw = [];
  if (!['none', 'scene', 'pic'].includes(L.bg)) L.bg = 'none';
  if (typeof L.scene !== 'string' || !L.scene) L.scene = LOOK0.scene;
  const n = (v, a, b, d) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;
  // on a phone the panel covers the whole width, so by default it lets more of the background through
  // 2.21: the panels can let the picture through much more (up to 95%), with less frosting by default, so you see the picture clearly
  L.blur = n(L.blur, 0, 30, 0); L.fade = n(L.fade, 0, 85, 0); L.glass = n(ui.look && ui.look.glass != null ? ui.look.glass : innerWidth < 900 ? 45 : 30, 0, 95, 30);
  L.frost = n(ui.look && ui.look.frost != null ? ui.look.frost : 4, 0, 30, 4);
  // item cards (2.23)
  L.cards = !!L.cards; if (!/^(bg|white|black|accent|#[0-9a-f]{6})$/i.test(L.cardc || '')) L.cardc = 'bg';
  L.cardop = n(L.cardop, 0, 100, 78); L.cardblur = n(L.cardblur, 0, 20, 0); L.cardr = n(L.cardr, 0, 24, 14);
  return L;
};
/* colour helpers for the custom accent and the picture's colours */
const lumHex = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function hexHSL(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(T.safeColor(hex).slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
  return [h, s, l];
}
function hslHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
/* your own picture: kept on this device only, in its own little database (it never goes to GitHub) */
function lookDB() {
  return new Promise((res, rej) => { const r = indexedDB.open('time-tree-look', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function lookPicGet() {
  try { const d = await lookDB(); return await new Promise(res => { const q = d.transaction('kv').objectStore('kv').get('pic'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; }
}
async function lookPicPut(blob) {
  const d = await lookDB();
  await new Promise((res, rej) => { const tx = d.transaction('kv', 'readwrite'); if (blob) tx.objectStore('kv').put(blob, 'pic'); else tx.objectStore('kv').delete('pic'); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}
let lookPicURL = null, lookPicLoaded = false;
async function loadLookPic() {
  const b = await lookPicGet();
  if (lookPicURL) URL.revokeObjectURL(lookPicURL);
  lookPicURL = b ? URL.createObjectURL(b) : null; lookPicLoaded = true;
  document.documentElement.style.setProperty('--lkpic', lookPicURL ? 'url("' + lookPicURL + '")' : 'none');
  applyLook();
}
// shrinks the picture (at most 2400 px wide or high), and reads its colours: how dark it is, and a few vivid colours for the accent
async function readPicture(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { bmp = await createImageBitmap(file); }
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
  const sm = document.createElement('canvas'); sm.width = 64; sm.height = 64;
  const g = sm.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, 64, 64);
  const px = g.getImageData(0, 0, 64, 64).data;
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let lum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gg = px[i + 1], b = px[i + 2];
    lum += (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255;
    const [h, s, l] = hexHSL('#' + [r, gg, b].map(v => v.toString(16).padStart(2, '0')).join(''));
    if (s < 0.22 || l < 0.12 || l > 0.9) continue;
    const bin = bins[Math.floor(h / 15) % 24], w = s * (1 - Math.abs(l - 0.5));
    bin.w += w; bin.r += r * w; bin.g += gg * w; bin.b += b * w;
  }
  const order = bins.map((x, i) => ({ ...x, i })).filter(x => x.w > 0).sort((a, b) => b.w - a.w), picked = [];
  for (const x of order) { if (picked.length >= 6) break; if (picked.some(p => Math.min(Math.abs(p.i - x.i), 24 - Math.abs(p.i - x.i)) < 2)) continue; picked.push(x); }
  const sw = picked.map(x => { const [h, s] = hexHSL('#' + [x.r, x.g, x.b].map(v => Math.round(v / x.w).toString(16).padStart(2, '0')).join('')); return hslHex(h, Math.min(0.85, Math.max(0.45, s)), 0.46); });
  return { blob, dark: lum / (64 * 64) < 0.5, sw };
}
// the scenes that come with the app (2.18: you can edit, delete or add scenes; edits sync between your devices)
const SCENE_BUILTIN = [
  { id: 'bluehour', name: 'Blue hour', mode: 'dark', accent: '#6a7fdb', theme: 'sky', dir: 'down', stops: ['#09152e', '#122852', '#29467f', '#6668a8', '#c497b3'], fx: [{ t: 'stars', c: '#ffffff' }, { t: 'glow', c: '#ffb096' }] },
  { id: 'sunrise', name: 'Sunrise', mode: 'light', accent: '#e0603a', theme: 'peach', dir: 'down', stops: ['#7ea6dc', '#b6c3e5', '#f1c6b9', '#f6a676', '#f5c58c', '#f2e0c0'], fx: [{ t: 'sun', c: '#ffe39c' }] },
  { id: 'santorini', name: 'Santorini', mode: 'light', accent: '#1f6fb8', theme: 'sky', dir: 'down', stops: ['#e6f3fc', '#c4e2f7'], fx: [{ t: 'sea', c: '#3e93d3' }, { t: 'hills', c: '#ffffff' }, { t: 'dome', c: '#1f5fae' }] },
  { id: 'tropical', name: 'Tropical sea', mode: 'light', accent: '#0b8fa3', theme: 'mint', dir: 'down', stops: ['#a8e6f3', '#5ad3e2', '#1db8cb', '#0b98b0', '#087f9a'], fx: [{ t: 'ripples', c: '#ffffff' }, { t: 'sand', c: '#f3e0b5' }] },
  { id: 'storm', name: 'Storm', mode: 'dark', accent: '#6f8fc0', theme: 'slate', dir: 'down', stops: ['#191e27', '#2a313d', '#3a414d', '#1e232c'], fx: [{ t: 'clouds', c: '#8c96aa' }, { t: 'flash', c: '#c4d2ff' }] },
  { id: 'pool', name: 'Pool party', mode: 'light', accent: '#d63f86', theme: 'sky', dir: 'diag', stops: ['#63e2f0', '#25c4e1', '#14a5d3'], fx: [{ t: 'ripples', c: '#ffffff' }, { t: 'ring', c: '#ff7fb5' }] },
  { id: 'aurora', name: 'Aurora', mode: 'dark', accent: '#14a08a', theme: 'mint', dir: 'down', stops: ['#050f1d', '#0a1c2d', '#0d2234'], fx: [{ t: 'stars', c: '#ffffff' }, { t: 'aurora', c: '#3ce6aa' }] },
  { id: 'dunes', name: 'Dunes', mode: 'light', accent: '#c26a2b', theme: 'sand', dir: 'down', stops: ['#f6e6cf', '#f3d3a8', '#eab880'], fx: [{ t: 'hills', c: '#c98a4f' }, { t: 'moon', c: '#fffaeb' }] },
  { id: 'night', name: 'Starry night', mode: 'dark', accent: '#4a7fe0', theme: 'sea', dir: 'down', stops: ['#050a1a', '#0c1834', '#18294d'], fx: [{ t: 'stars', c: '#ffffff' }, { t: 'moon', c: '#fff8dc' }] }
];
const SCENE_FX_NAMES = { sun: 'Sun', moon: 'Moon', stars: 'Stars', glow: 'Glow', clouds: 'Clouds', flash: 'Lightning', aurora: 'Aurora', sea: 'Sea', sand: 'Sand', hills: 'Hills', ripples: 'Ripples', ring: 'Float ring', dome: 'Dome' };
// every scene to choose from: the built-in ones (as you edited them, unless you deleted them), then your own
function sceneList() {
  const out = [];
  SCENE_BUILTIN.forEach((b, i) => { const o = S.scenes.get(b.id); if (o && o.hidden) return; out.push({ ...b, order: i, ...(o || {}), builtin: true, edited: !!o }); });
  for (const s of S.scenes.values()) if (!s.hidden && !SCENE_BUILTIN.some(b => b.id === s.id)) out.push(s);
  return out.sort((a, b) => a.order - b.order);
}
function sceneById(id) { return sceneList().find(s => s.id === id) || null; }
const rgbaHex = (hex, a) => 'rgba(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',') + ',' + a + ')';
function shadeHex(hex, dl) { const [h, s, l] = hexHSL(hex); return hslHex(h, s, Math.min(0.97, Math.max(0.03, l + dl))); }
function hueHex(hex, dh) { const [h, s, l] = hexHSL(hex); return hslHex((h + dh + 360) % 360, s, l); }
const STARS = [['18% 12%', 1.5, 0.85], ['63% 8%', 1.2, 0.7], ['82% 20%', 1.4, 0.75], ['40% 24%', 1, 0.6], ['10% 34%', 1.2, 0.65], ['29% 6%', 1.1, 0.7], ['52% 17%', 1.3, 0.8], ['74% 31%', 1, 0.6], ['91% 9%', 1.4, 0.8], ['6% 8%', 1, 0.55]];
const FX_CSS = {
  stars: c => STARS.map(([p, r, a]) => 'radial-gradient(' + r + 'px ' + r + 'px at ' + p + ',' + rgbaHex(c, a) + ',transparent)').join(','),
  ring: c => 'radial-gradient(circle at 78% 22%,transparent 0 4%,' + c + ' 4.2% 6.6%,transparent 6.8%)',
  ripples: c => 'radial-gradient(ellipse 30% 6% at 30% 32%,' + rgbaHex(c, 0.48) + ',transparent 70%),radial-gradient(ellipse 26% 5% at 66% 56%,' + rgbaHex(c, 0.4) + ',transparent 70%),radial-gradient(ellipse 34% 6% at 42% 80%,' + rgbaHex(c, 0.36) + ',transparent 70%)',
  dome: c => 'radial-gradient(circle at 26% 67%,' + c + ' 0 3.4%,transparent 3.6%),radial-gradient(ellipse 34% 14% at 26% 75%,#ffffff 0 62%,transparent 63%)',
  hills: c => 'radial-gradient(ellipse 95% 30% at 14% 104%,' + c + ' 0 62%,transparent 63%),radial-gradient(ellipse 60% 22% at 86% 102%,' + shadeHex(c, 0.08) + ' 0 62%,transparent 63%)',
  sand: c => 'radial-gradient(ellipse 150% 48% at 50% 118%,' + c + ' 0 42%,transparent 43%)',
  sea: c => 'linear-gradient(180deg,transparent 0 52%,' + c + ' 52.3%,' + shadeHex(c, -0.22) + ' 100%)',
  moon: c => 'radial-gradient(circle at 82% 14%,' + c + ' 0 2.4%,' + rgbaHex(c, 0.16) + ' 3%,transparent 9%)',
  sun: c => 'radial-gradient(circle at 50% 80%,#fffaf0 0,' + c + ' 3.5%,' + rgbaHex(c, 0.72) + ' 9%,' + rgbaHex(c, 0) + ' 34%)',
  flash: c => 'radial-gradient(circle at 70% 46%,' + rgbaHex(c, 0.34) + ',transparent 22%)',
  clouds: c => 'radial-gradient(ellipse 70% 38% at 24% 16%,' + rgbaHex(c, 0.55) + ',transparent 70%),radial-gradient(ellipse 62% 34% at 80% 28%,' + rgbaHex(shadeHex(c, -0.12), 0.6) + ',transparent 70%)',
  aurora: c => 'radial-gradient(ellipse 60% 34% at 30% 30%,' + rgbaHex(c, 0.5) + ',transparent 70%),radial-gradient(ellipse 50% 30% at 72% 22%,' + rgbaHex(hueHex(c, 95), 0.45) + ',transparent 70%),radial-gradient(ellipse 85% 20% at 50% 46%,' + rgbaHex(hueHex(c, 20), 0.25) + ',transparent 70%)',
  glow: c => 'radial-gradient(120% 55% at 50% 108%,' + rgbaHex(c, 0.6) + ' 0%,' + rgbaHex(c, 0.3) + ' 38%,transparent 64%)'
};
const FX_ORDER = ['stars', 'ring', 'ripples', 'dome', 'hills', 'sand', 'sea', 'moon', 'sun', 'flash', 'clouds', 'aurora', 'glow'];
// the pictures of scenes, once this device has them (they come from GitHub the first time on another device)
const scenePics = new Map();
let lookSync = null; // redraws the Appearance sheet or the scene editor when a picture arrives
function scenePicURL(id) {
  if (!id) return null;
  if (scenePics.has(id)) return scenePics.get(id);
  scenePics.set(id, null);
  Store.imageURL(id).then(u => {
    if (!u) { scenePics.delete(id); return; }
    scenePics.set(id, u); sceneShown = ''; applyLook(); if (lookSync) lookSync();
  }).catch(() => scenePics.delete(id));
  return null;
}
// the CSS background of a scene: your picture with the colours laid over it as strongly as you chose,
// or (with no picture) the colours, with the drawn details of the scenes that came with the app on top
function sceneCSS(sc) {
  const st = a => sc.stops.map((c, i) => (a == null ? c : rgbaHex(c, a)) + ' ' + Math.round(i / (sc.stops.length - 1) * 100) + '%').join(',');
  const grad = a => sc.dir === 'radial' ? 'radial-gradient(ellipse 120% 90% at 50% 35%,' + st(a) + ')' : 'linear-gradient(' + (sc.dir === 'diag' ? 150 : 180) + 'deg,' + st(a) + ')';
  if (sc.pic) {
    const url = scenePicURL(sc.pic);
    if (!url) return grad();
    return [sc.tint > 0 ? grad(sc.tint / 100) : '', "url('" + url + "') " + (sc.px ?? 50) + '% ' + (sc.py ?? 50) + '% / cover no-repeat', grad()].filter(Boolean).join(',');
  }
  const fx = new Map((sc.fx || []).map(f => [f.t, f.c]));
  const layers = FX_ORDER.filter(t => fx.has(t)).map(t => FX_CSS[t](fx.get(t)));
  layers.push(grad());
  return layers.join(',');
}
let sceneDraft = null; // a scene being edited, shown behind the app while you edit it
let sceneShown = '';
function applyScene(L) {
  const lay = $('lkbg'); if (!lay) return;
  const sc = sceneDraft || (L.bg === 'scene' ? sceneById(L.scene) || (S.ready ? sceneList()[0] : null) : null);
  const css = sc ? sceneCSS(sc) : '';
  if (css !== sceneShown) { sceneShown = css; lay.style.background = css; lay.style.backgroundSize = 'cover'; }
  if (L.bg === 'scene') document.documentElement.style.setProperty('--lkblur', (sc && sc.pic && scenePics.get(sc.pic) ? sc.blur || 0 : 0) + 'px');
}
// a colour picker: colour, shade and strength sliders, and a hex box
function colourPicker(box, hex, onChange, extra, fine) {
  box.innerHTML = '<label class="lrange"><span>Colour</span><input type="range" class="lhue" min="0" max="359" step="1"><output></output></label>' +
    '<label class="lrange"><span>Shade</span><input type="range" class="lshade" ' + (fine ? 'min="0" max="100" step="0.5"' : 'min="4" max="97" step="1"') + '><output></output></label>' +
    '<label class="lrange"><span>Strength</span><input type="range" class="lsat" min="0" max="100" step="1"><output></output></label>' +
    '<label class="lhex"><i></i><span>Hex</span><input type="text" class="hexin" maxlength="7" spellcheck="false" autocomplete="off" enterkeyhint="done"></label>' + (extra || '');
  const [hu, sd, st] = ['.lhue', '.lshade', '.lsat'].map(x => box.querySelector(x)), hx = box.querySelector('.hexin');
  let cur = T.safeColor(hex), H = 0, Sa = 0, Li = 0;
  // white, black and grey have no hue of their own: the sliders keep the last one
  const read = first => { const [h, s, l] = hexHSL(cur); if (first || s > 0) H = h; if (first || (l > 0.004 && l < 0.996)) Sa = s; Li = l; };
  read(true);
  const show = () => {
    const h = H, s = Sa, l = Li;
    const put = (r, v, t) => { if (document.activeElement !== r) r.value = v; r.nextElementSibling.textContent = t; };
    put(hu, Math.round(h), Math.round(h) + '°'); put(sd, Math.round(l * 200) / 2, Math.round(l * 100) + '%'); put(st, Math.round(s * 100), Math.round(s * 100) + '%');
    sd.style.setProperty('--sd0', hslHex(h, s, 0.1)); sd.style.setProperty('--sd1', hslHex(h, s, 0.5)); sd.style.setProperty('--sd2', hslHex(h, s, 0.95));
    st.style.setProperty('--st0', hslHex(h, 0, l)); st.style.setProperty('--st1', hslHex(h, 1, l));
    if (document.activeElement !== hx) hx.value = cur;
    box.querySelector('.lhex i').style.background = cur;
  };
  box.addEventListener('input', e => {
    if (e.target === hx) { const m = /^#?([0-9a-f]{6})$/i.exec(hx.value.trim()); if (!m) return; cur = '#' + m[1].toLowerCase(); read(); }
    else if ([hu, sd, st].includes(e.target)) { if (e.target === hu) H = +hu.value; else if (e.target === st) Sa = +st.value / 100; else Li = +sd.value / 100; cur = hslHex(H, Sa, Li); }
    else return;
    show(); onChange(cur);
  });
  show();
  return { set(h) { cur = T.safeColor(h); read(); show(); } };
}
/* ---------- your own panel colours (2.32) ----------
   Every set of panel colours can be edited or deleted, and you can add your own. A set has its own colours for the light and
   the dark mode; the parts left empty are worked out from the others. They sync (kind "themes"), like the scenes. */
const THEME_PARTS = [['bg', 'Page', 'Behind your lists, pages and windows'], ['side', 'Menu', 'The sidebar on a computer, the top bar on a phone'],
  ['ink', 'Text', 'Names and titles'], ['mut', 'Quiet text', 'Dates, hints and labels'], ['sink', 'Menu text', 'The names of the tabs'],
  ['soft', 'Boxes', 'Highlighted rows and small boxes'], ['field', 'Fields', 'Where you type or choose'], ['line', 'Lines', 'Borders and separators']];
const THEME_AUTO = ['mut', 'sink', 'soft', 'field', 'line'];
const THEME_BUILTIN = THEMES.map(([id, name, bg, side, ink], i) => { const at = n => ({ bg: bg.split(',')[n], side: side.split(',')[n], ink: ink.split(',')[n] }); return { id, name, order: i, light: at(0), dark: at(1), builtin: true }; });
function themeList() {
  const out = [];
  for (const b of THEME_BUILTIN) { const o = S.themes.get(b.id); if (o && o.hidden) continue; out.push(o ? { ...o, order: b.order, builtin: true, edited: true } : b); }
  for (const t of S.themes.values()) if (!t.hidden && !THEME_BUILTIN.some(b => b.id === t.id)) out.push({ ...t, edited: true });
  return out.sort((a, b) => a.order - b.order);
}
// the colours a scene or this device asks for; a deleted built-in set still works for the scenes that use it
function themeGet(id) {
  const o = S.themes.get(id); if (o && !o.hidden) return { ...o, edited: true };
  const c = ui.look && ui.look.themeC; if (!S.ready && c && c.id === id && c.light && c.dark) return { ...c, edited: true }; // while the app starts
  const b = THEME_BUILTIN.find(x => x.id === id); if (b) return b;
  const d = S.themes.get('default'); return d && !d.hidden ? { ...d, edited: true } : THEME_BUILTIN[0];
}
const lookDark = L => L.mode === 'dark' || L.mode === 'black' || (L.mode !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
const contrastHex = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// the same colour, lighter or darker until it can be read on another one
function readableOn(hex, on, want) {
  if (contrastHex(hex, on) >= want) return hex;
  const [h, s] = hexHSL(hex), up = contrastHex('#ffffff', on) > contrastHex('#000000', on); let [, , l] = hexHSL(hex), c = hex;
  for (let i = 0; i < 100 && contrastHex(c, on) < want; i++) { l = Math.min(1, Math.max(0, l + (up ? 0.02 : -0.02))); c = hslHex(h, Math.min(s, 0.6), l); if (l === 0 || l === 1) break; }
  return c;
}
// every colour of a set, with the automatic ones worked out
function themeSet(t, dark) {
  const c = dark ? t.dark : t.light, dk = lum(c.bg) < 0.2;
  const sink = c.sink || (contrastHex(c.ink, c.side) >= 4.5 ? c.ink : readableOn(c.ink, c.side, 9)), plain = k => mixHex(c.ink, c.bg, k);
  // the automatic ones always go with the text: when the menu's tint would hide it, they come from the page instead
  const good = (x, k) => contrastHex(c.ink, x) >= Math.min(4.5, contrastHex(c.ink, c.bg) * 0.8) ? x : plain(k);
  return { bg: c.bg, side: c.side, ink: c.ink, sink, mut: c.mut || plain(0.65), soft: c.soft || good(dk ? mixHex(c.side, c.ink, 0.97) : mixHex(c.side, c.bg, 0.7), 0.07),
    field: c.field || good(dk ? mixHex('#ffffff', c.bg, 0.04) : mixHex('#ffffff', c.bg, 0.75), 0.05), line: c.line || plain(0.15),
    smut: mixHex(sink, c.side, 0.7), lineA: c.line || rgbaHex(c.ink, 0.14), dk };
}
// the colours of one mode from those of the other: the same tints, dark instead of light or light instead of dark
function themeFlip(c, toDark) {
  const tone = (hex, l) => { const [h, s, l0] = hexHSL(hex), chroma = s * (1 - Math.abs(2 * l0 - 1)); return hslHex(h, Math.min(0.75, chroma * 1.25 / Math.max(0.04, 1 - Math.abs(2 * l - 1))), l); };
  const lb = hexHSL(c.bg)[2], ls = hexHSL(c.side)[2], lim = (v, a, b) => Math.min(b, Math.max(a, v));
  const bg = toDark ? tone(c.bg, lim(0.09 + (1 - lb) * 0.35, 0.05, 0.24)) : tone(c.bg, lim(0.985 - (lb - 0.09) * 0.7, 0.75, 0.99));
  const side = toDark ? tone(c.side, lim(0.115 + (1 - ls) * 0.35, 0.05, 0.3)) : tone(c.side, lim(0.95 - (ls - 0.12) * 0.7, 0.62, 0.98));
  const [h, s] = hexHSL(c.ink), ink = readableOn(hslHex(h, Math.min(s, 0.35), toDark ? 0.91 : 0.17), bg, 7);
  return { bg, side, ink };
}
// a whole set from one colour; deep 0–100: from a hint of it to a lot of it
function themeFrom(hex, deep) {
  const [h, s0] = hexHSL(hex), k = deep / 100, s = Math.min(0.95, s0), page = l => { let c = hslHex(h, s, l); while (contrastHex('#000000', c) < 9 && l < 0.98) c = hslHex(h, s, l += 0.02); return c; }, bg = page(0.985 - 0.29 * k), side = hslHex(h, s, 0.95 - 0.38 * k);
  const light = { bg, side, ink: readableOn(hslHex(h, Math.min(0.35, s), 0.16), bg, 7) }; return { light, dark: themeFlip(light, true) };
}
const PEN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1-4.2L15.8 5a1.8 1.8 0 0 1 2.5 0l.7.7a1.8 1.8 0 0 1 0 2.5L8.7 18.5z"/><path d="M13.8 7l3.2 3.2"/></svg>';
// the tiles to choose from, in the Appearance window (attr "lk") and in the scene editor (attr "set")
function themeCards(attr, dark, cur) {
  return themeList().map(t => { const c = themeSet(t, dark); return '<div class="ltm"><button type="button" class="lt" data-' + attr + '="theme" data-v="' + esc(t.id) + '" aria-pressed="' + (t.id === cur) + '" style="--pbg:' + c.bg + ';--pside:' + c.side + ';--pink:' + c.ink + '"><span class="pv"><i></i><b></b></span><span class="ltn">' + esc(t.name) + '</span></button>' +
    '<button type="button" class="lscedit" data-tedit="' + esc(t.id) + '" aria-label="Edit the colours of “' + esc(t.name) + '”" title="Edit">' + PEN_SVG + '</button></div>'; }).join('') +
    '<button type="button" class="lt ltnew" data-tnew><span class="pv">+</span><span class="ltn">New colours</span></button>';
}
let themeDraft = null; // the set being edited, shown on the app behind while you edit it
/* edit a set, or make a new one (id null: starts from the set in use). from: { scene, d } when it was opened from the scene editor */
function editTheme(id, from) {
  const src = themeGet(id || (from ? from.d.theme : look().theme)), old = id ? src : null, copy = c => { const o = {}; for (const [k] of THEME_PARTS) o[k] = c[k] || ''; return o; };
  const d = { name: old ? old.name : 'My colours', light: copy(src.light), dark: copy(src.dark) }, was = JSON.stringify(d);
  let tab = (from ? from.d.mode === 'dark' : lookDark(look())) ? 'dark' : 'light', pick = null, seed = { c: T.safeColor(from ? from.d.accent : look().accent), deep: 35 };
  const back = () => { if (from) editScene(from.scene, from.d, true); else openLook('colour'); };
  openSheet('<h3 id="sheetTitle">' + (old ? 'Edit the panel colours' : 'New panel colours') + '</h3>' +
    '<div class="teprev" id="teP"></div><p class="hint teph">Tap a part of the picture above, or a line below, to change its colour. The app behind changes too.</p>' +
    '<label class="f">Name<input type="text" id="teName" maxlength="40" enterkeyhint="done" value="' + esc(d.name) + '"></label>' +
    '<div class="lk"><button type="button" class="btn teseed" id="teSeed" aria-expanded="false"><i></i> Make them all from one colour</button><div class="lcol" id="teSeedPick" hidden></div></div>' +
    '<div class="lk"><span class="lkl">Colours for</span><div class="lseg" role="group"><button type="button" data-ttab="light">Light mode</button><button type="button" data-ttab="dark">Dark mode</button></div>' +
      (!from && look().mode === 'black' ? '<p class="hint" style="margin-top:8px">Your mode is Black, which keeps its own black panels. Choose Light, Dark or Auto to use these colours.</p>' : '') + '</div>' +
    '<div class="teparts" id="teParts"></div><div class="lcol tepick" id="tePick" hidden></div>' +
    '<div class="tewarn" id="teWarn" role="status" hidden></div>' +
    '<button type="button" class="btn" id="teMatch"></button>' +
    '<div class="btns sebtns">' + (old ? '<button type="button" class="btn warn left" id="teDel">Delete</button>' + (old.builtin && old.edited || THEME_BUILTIN.some(b => b.id === id) && old.edited ? '<button type="button" class="btn" id="teOrig">Back to the original</button>' : '') + '<button type="button" class="btn" id="teCopy">Save as new colours</button>' : '') +
      '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="teSave">Save</button></div>', sh => {
    const q = x => sh.querySelector(x), box = q('#tePick'), seedBox = q('#teSeedPick');
    const problems = () => { const c = themeSet(d, tab === 'dark'), out = [];
      if (contrastHex(c.ink, c.bg) < 4.5) out.push(['ink', 'the text on the page']); if (contrastHex(c.sink, c.side) < 4.5) out.push(['sink', 'the text of the menu']); if (contrastHex(c.mut, c.bg) < 3) out.push(['mut', 'the quiet text']); if (contrastHex(c.ink, c.soft) < 3) out.push(['soft', 'the text in boxes']); if (contrastHex(c.ink, c.field) < 3) out.push(['field', 'the text in fields']); return out; };
    const live = () => {
      themeDraft = { ...d, tab }; if (from) sceneDraft = { ...from.d }; applyLook();
      const c = themeSet(d, tab === 'dark'), P = q('#teP');
      for (const k of ['bg', 'side', 'ink', 'sink', 'mut', 'smut', 'soft', 'field', 'line']) P.style.setProperty('--p' + k, c[k]);
      for (const b of sh.querySelectorAll('#teParts [data-part]')) { const k = b.dataset.part; b.querySelector('i').style.background = c[k]; b.querySelector('em').textContent = d[tab][k] || 'Automatic'; }
      const w = problems(), el = q('#teWarn'); el.hidden = !w.length;
      const h = w.length ? '<span>Hard to read: ' + w.map(x => x[1]).join(', ') + '.</span><button type="button" class="btn sm" id="teFix">Make it readable</button>' : ''; if (el._h !== h) { el.innerHTML = h; el._h = h; }
    };
    const draw = () => {
      if (box.parentNode !== sh) sh.insertBefore(box, q('#teWarn')); // out of the list before it is drawn again
      q('#teParts').innerHTML = THEME_PARTS.map(([k, name, what]) => '<button type="button" class="tepart" data-part="' + k + '" aria-expanded="' + (pick === k) + '"><i></i><span><b>' + name + '</b><small>' + what + '</small></span><em></em></button>').join('');
      if (pick) q('#teParts [data-part="' + pick + '"]').after(box); box.hidden = !pick;
      for (const b of sh.querySelectorAll('[data-ttab]')) b.setAttribute('aria-pressed', String(b.dataset.ttab === tab));
      q('#teMatch').textContent = tab === 'light' ? 'Make the dark mode colours match these' : 'Make the light mode colours match these';
      q('#teSeed i').style.background = seed.c;
      live();
    };
    const openPart = (k, keep) => {
      pick = pick === k && !keep ? null : k; draw(); if (!pick) return;
      const auto = THEME_AUTO.includes(k), had = !!d[tab][k];
      colourPicker(box, themeSet(d, tab === 'dark')[k], c => { d[tab][k] = c; const a = box.querySelector('#teAuto'); if (a) a.hidden = false; live(); },
        auto ? '<div class="lpacts"><button type="button" class="btn sm" id="teAuto"' + (had ? '' : ' hidden') + '>Back to automatic</button></div>' : '', true);
    };
    const reseed = () => { const t = themeFrom(seed.c, seed.deep); d.light = copy(t.light); d.dark = copy(t.dark); q('#teSeed i').style.background = seed.c; if (pick) { pick = null; draw(); } else live(); };
    q('#teP').innerHTML = '<div class="tes" data-part="side"><span data-part="sink"><u></u>Tasks</span><span data-part="sink" class="q"><u></u>Notes</span><span data-part="sink" class="q"><u></u>Totals</span></div>' +
      '<div class="tem" data-part="bg"><b data-part="ink">Your page</b><small data-part="mut">Today, 14:00</small><div class="teb" data-part="soft"><span data-part="ink">A box</span></div><div class="tel" data-part="line"></div><div class="tef"><span data-part="field">A field</span><strong>Button</strong></div></div>';
    lookSync = () => { if (q('#teP') && q('#teP').isConnected) live(); else lookSync = null; };
    sh.addEventListener('click', e => {
      const b = e.target.closest('button,[data-part]'); if (!b) return;
      if (b.dataset.part) { const inPrev = b.closest('#teP'); openPart(b.dataset.part, !!inPrev); if (inPrev) q('#teParts [data-part="' + b.dataset.part + '"]').scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      else if (b.dataset.ttab) { tab = b.dataset.ttab; const p = pick; if (p) openPart(p, true); else draw(); }
      else if (b.id === 'teAuto') { d[tab][pick] = ''; openPart(pick, true); }
      else if (b.id === 'teSeed') {
        const open = seedBox.hidden; seedBox.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (!open) return;
        colourPicker(seedBox, seed.c, c => { seed.c = c; reseed(); }, '<label class="lrange"><span>Depth</span><input type="range" id="teDeep" min="0" max="100" step="1" value="' + seed.deep + '"><output id="teDeepO">' + seed.deep + '%</output></label><p class="hint" style="margin:0">It replaces the colours below, for both modes. Depth goes from a hint of the colour to a lot of it.</p>');
        if (JSON.stringify({ ...d, name: '' }) === JSON.stringify({ ...JSON.parse(was), name: '' })) reseed(); // nothing of yours to lose yet
      }
      else if (b.id === 'teMatch') { const o = tab === 'light' ? 'dark' : 'light'; d[o] = copy(themeFlip(d[tab], o === 'dark')); live(); toast('Done. Tap “' + (o === 'dark' ? 'Dark' : 'Light') + ' mode” to see them.'); }
      else if (b.id === 'teFix') {
        for (const [k] of problems()) { const c = themeSet(d, tab === 'dark'); d[tab][k] = k === 'soft' || k === 'field' ? '' : readableOn(c[k], k === 'sink' ? c.side : c.bg, k === 'mut' ? 4.5 : 7); }
        if (pick) openPart(pick, true); else live();
      }
      else if (b.id === 'teSave' || b.id === 'teCopy') {
        d.name = q('#teName').value.trim() || 'My colours';
        const asNew = !old || b.id === 'teCopy', nid = asNew ? T.uid('thm') : id;
        const menu = JSON.parse(was); if (look().side === 'tint' && ['light', 'dark'].some(m => menu[m].side !== d[m].side || menu[m].sink !== d[m].sink)) ui.look = { ...look(), side: 'plain' }; // your menu colour instead of the accent's tint
        if (asNew || JSON.stringify(d) !== was) Store.putTheme({ id: nid, name: asNew && old && d.name === old.name ? d.name + ' (copy)' : d.name, order: asNew ? Math.max(THEME_BUILTIN.length - 1, ...[...S.themes.values()].map(t => t.order)) + 1 : old.order, light: d.light, dark: d.dark });
        themeDraft = null; lookSync = null;
        if (from) from.d.theme = nid; else setLooks({ theme: nid });
        back(); toast((asNew ? 'Panel colours added.' : 'Panel colours saved.') + (from ? ' Save the scene to use them in it.' : ''));
      }
      else if (b.id === 'teOrig') { const o = S.themes.get(id); Store.delTheme(id); themeDraft = null; back(); toast('Back to the original colours.', 'Undo', () => { if (o) Store.putTheme(o); }); }
      else if (b.id === 'teDel') deleteTheme(id, from);
    });
    sh.addEventListener('input', e => { if (e.target.id === 'teDeep') { seed.deep = +e.target.value; q('#teDeepO').textContent = seed.deep + '%'; reseed(); } });
    q('#teName').addEventListener('input', e => { d.name = e.target.value; });
    q('#teName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    draw();
  }, { cls: 'lookm', noFocus: true, onClose: replaced => { themeDraft = null; sceneDraft = null; lookSync = null; applyLook(); if (!replaced) setTimeout(back, 0); } });
}
function deleteTheme(id, from) {
  const t = themeGet(id), back = () => { if (from) editScene(from.scene, from.d, true); else openLook('colour'); };
  if (themeList().length < 2) { toast('Keep at least one set of panel colours.'); return; }
  const used = sceneList().filter(s => s.theme === id && !THEME_BUILTIN.some(b => b.id === id));
  confirmSheet('Delete “' + t.name + '”?', 'It’s deleted on all your devices. You can undo it right after.' + (used.length ? ' ' + (used.length === 1 ? 'The scene “' + used[0].name + '” uses it and gets' : used.length + ' scenes use it and get') + ' the Default panel colours instead.' : ''), [{ label: 'Delete', cls: 'warn', fn: () => {
    const was = S.themes.get(id) || null, inUse = look().theme === id, inScene = from && from.d.theme === id;
    if (THEME_BUILTIN.some(b => b.id === id)) Store.putTheme({ id, name: t.name, order: t.order, hidden: true }); else Store.delTheme(id);
    const next = (themeList().find(x => x.id === 'default') || themeList()[0]).id;
    if (inUse && !from) setLooks({ theme: next }); if (inScene) from.d.theme = next;
    themeDraft = null; applyLook(); setTimeout(back, 0);
    toast('“' + t.name + '” deleted.', 'Undo', () => { if (was) Store.putTheme(was); else Store.delTheme(id); if (inUse && !from) setLooks({ theme: id }); if (inScene) from.d.theme = id; if (lookSync) setTimeout(() => lookSync && lookSync(), 30); });
  } }], () => editTheme(id, from));
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyLook(); if (lookSync) lookSync(); });

// edit a scene, or make a new one (id null: a copy of the scene shown now, to start from); resume: back from the panel colours, with what was changed
function editScene(id, resume, atThemes) {
  const old = id ? sceneById(id) : null;
  const base = old || sceneById(look().scene) || sceneList()[0] || SCENE_BUILTIN[0];
  const d = resume || JSON.parse(JSON.stringify({ name: old ? old.name : 'My scene', mode: base.mode, accent: base.accent, theme: base.theme, dir: base.dir, stops: base.stops, fx: base.fx || [],
    pic: base.pic || '', blur: base.blur || 0, tint: base.tint || 0, px: base.px ?? 50, py: base.py ?? 50, picSw: base.picSw || [] }));
  let pick = null; // what the colour picker is changing: { k: 'stop', i } | { k: 'acc' }
  sceneDraft = { ...d }; applyLook();
  const seg = (k, opts) => '<div class="lseg" role="group">' + opts.map(([v, l]) => '<button type="button" data-set="' + k + '" data-v="' + v + '">' + l + '</button>').join('') + '</div>';
  const rng = (rid, label, min, max) => '<label class="lrange"><span>' + label + '</span><input type="range" id="' + rid + '" min="' + min + '" max="' + max + '" step="1"><output id="' + rid + 'O"></output></label>';
  openSheet('<h3 id="sheetTitle">' + (old ? 'Edit the scene' : 'New scene') + '</h3>' +
    '<div class="seprev" id="seP"><i class="sepbg"></i><span></span></div>' +
    '<label class="f">Name<input type="text" id="seName" maxlength="40" enterkeyhint="done" value="' + esc(d.name) + '"></label>' +
    '<div class="lk"><span class="lkl">Picture <small>a photo of your own as the background</small></span>' +
      '<div class="lpacts"><button type="button" class="btn" id="sePick">Choose a picture</button><button type="button" class="btn warn" id="seNoPic" hidden>Remove the picture</button></div>' +
      '<input type="file" id="seFile" accept="image/*" hidden>' +
      '<div id="sePicOpts" hidden>' + rng('seBlur', 'Blur', 0, 30) + rng('seTint', 'Colours on top', 0, 100) + rng('sePx', 'Left – right', 0, 100) + rng('sePy', 'Top – bottom', 0, 100) + '</div>' +
      '<p class="hint" id="sePicHint"></p></div>' +
    '<div class="lk"><span class="lkl">Colours <small id="seStopsHint"></small></span><div class="sestops" id="seStops"></div><div class="lcol" id="seStopPick" hidden></div></div>' +
    '<div class="lk"><span class="lkl">Blend</span>' + seg('dir', [['down', 'Top to bottom'], ['diag', 'Slanted'], ['radial', 'From the middle']]) + '</div>' +
    '<div class="sefxn hint" id="seFxNote"></div>' +
    '<div class="lk"><span class="lkl">Text</span>' + seg('mode', [['light', 'Dark text, for a light scene'], ['dark', 'Light text, for a dark scene']]) + '</div>' +
    '<div class="lk"><span class="lkl">Accent colour</span><div class="lsw" id="seAcc"></div><div class="lcol" id="seAccPick" hidden></div></div>' +
    '<div class="lk"><span class="lkl">Panel colours</span><div class="lthemes sethemes" id="seThemes"></div><p class="hint" style="margin-top:8px">Tap ✎ to change every colour of a set, or make your own.</p></div>' +
    '<div class="btns sebtns">' + (old ? '<button type="button" class="btn warn left" id="seDel">Delete</button><button type="button" class="btn" id="seCopy">Save as a new scene</button>' : '') +
      '<button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="seSave">Save</button></div>', sh => {
    const q = x => sh.querySelector(x);
    const picker = { stop: q('#seStopPick'), acc: q('#seAccPick') };
    const live = () => {
      sceneDraft = { ...d }; applyLook();
      const bg = q('#seP .sepbg'), on = d.pic && scenePics.get(d.pic);
      bg.style.background = sceneCSS(d); bg.style.backgroundSize = 'cover';
      const k = on ? d.blur * 0.35 : 0; bg.style.filter = k ? 'blur(' + k + 'px)' : ''; bg.style.inset = k ? -k * 2 + 'px' : '0';
      q('#seP span').textContent = d.name || 'Scene'; q('#seP').dataset.mode = d.mode;
    };
    const putR = (rid, v, txt) => { const r = q('#' + rid); if (document.activeElement !== r) r.value = v; q('#' + rid + 'O').textContent = txt; };
    const draw = () => {
      const has = !!d.pic;
      q('#sePick').textContent = has ? 'Change the picture' : 'Choose a picture';
      q('#seNoPic').hidden = !has; q('#sePicOpts').hidden = !has;
      q('#sePicHint').textContent = has ? (scenePics.get(d.pic) ? 'It’s kept with your other pictures, so your other devices get it when they sync.' : 'Loading the picture…')
        : 'A photo from your phone or computer. It syncs with the scene, so your other devices show it too.';
      putR('seBlur', d.blur, d.blur + ' px'); putR('seTint', d.tint, d.tint + '%'); putR('sePx', d.px, d.px + '%'); putR('sePy', d.py, d.py + '%');
      q('#seStopsHint').textContent = has ? 'laid over the picture as strongly as “Colours on top” says, and shown while the picture loads' : 'from the top of the screen to the bottom';
      q('#seStops').innerHTML = d.stops.map((c, i) => '<button type="button" class="sechip" data-stop="' + i + '" style="background:' + c + '" aria-label="Colour ' + (i + 1) + ' of ' + d.stops.length + '" aria-pressed="' + (!!pick && pick.k === 'stop' && pick.i === i) + '"></button>').join('') +
        (d.stops.length < 6 ? '<button type="button" class="seadd" data-stopadd aria-label="Add a colour" title="Add a colour">+</button>' : '');
      const fxn = q('#seFxNote');
      fxn.hidden = has || !d.fx.length;
      fxn.innerHTML = d.fx.length ? '<span>This scene also has drawn details: ' + esc(d.fx.map(f => SCENE_FX_NAMES[f.t].toLowerCase()).join(', ')) + '.</span><button type="button" class="btn sm" id="seFxDrop">Remove them</button>' : '';
      const fromStops = d.stops.map(c => { const [h, s2] = hexHSL(c); return s2 > 0.15 ? hslHex(h, Math.min(0.85, Math.max(0.45, s2)), 0.46) : null; }).filter(Boolean);
      const accs = [...new Set([...(has ? d.picSw : []), ...fromStops, ...ACCENTS.map(a => a[0])])].slice(0, 16);
      q('#seAcc').innerHTML = accs.map(c => '<button type="button" data-set="accent" data-v="' + c + '" style="background:' + c + ';--c:' + c + '" aria-label="' + c + '" title="' + c + '"></button>').join('') +
        '<button type="button" class="lcust" id="seAccC" aria-expanded="' + (!!pick && pick.k === 'acc') + '" aria-label="Your own colour" title="Your own colour"></button>';
      const th = themeCards('set', d.mode === 'dark', d.theme), tb = q('#seThemes'); if (tb._h !== th) { tb.innerHTML = th; tb._h = th; }
      for (const b of sh.querySelectorAll('[data-set]')) b.setAttribute('aria-pressed', String(String(d[b.dataset.set]).toLowerCase() === b.dataset.v.toLowerCase()));
      for (const [k, el] of Object.entries(picker)) el.hidden = !pick || pick.k !== k;
      live();
    };
    lookSync = () => { if (q('#seP') && q('#seP').isConnected) draw(); else lookSync = null; };
    const openPick = p => {
      pick = p;
      const cur = p.k === 'stop' ? d.stops[p.i] : d.accent;
      const extra = p.k === 'stop' ? '<div class="lpacts"><button type="button" class="btn sm" data-sm="-1"' + (p.i === 0 ? ' disabled' : '') + '>Move up</button><button type="button" class="btn sm" data-sm="1"' + (p.i === d.stops.length - 1 ? ' disabled' : '') + '>Move down</button>' +
        '<button type="button" class="btn sm warn" data-srm' + (d.stops.length <= 2 ? ' disabled' : '') + '>Remove this colour</button></div>' : '';
      colourPicker(picker[p.k], cur, c => {
        if (pick.k === 'stop') d.stops[pick.i] = c; else d.accent = c;
        const chip = pick.k === 'stop' ? q('[data-stop="' + pick.i + '"]') : null;
        if (chip) chip.style.background = c;
        for (const b of sh.querySelectorAll('[data-set=accent]')) b.setAttribute('aria-pressed', String(b.dataset.v === d.accent));
        live();
      }, extra);
      draw();
    };
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-stop],[data-stopadd],[data-set],#seAccC,[data-sm],[data-srm],#sePick,#seNoPic,#seFxDrop,#seSave,#seCopy,#seDel,[data-tedit],[data-tnew]'); if (!b) return;
      if (b.dataset.tedit) { d.name = q('#seName').value; editTheme(b.dataset.tedit, { scene: id, d }); return; }
      if (b.dataset.tnew != null) { d.name = q('#seName').value; editTheme(null, { scene: id, d }); return; }
      if (b.dataset.stop != null) { const i = +b.dataset.stop; if (pick && pick.k === 'stop' && pick.i === i) { pick = null; draw(); } else openPick({ k: 'stop', i }); }
      else if (b.dataset.stopadd != null) { d.stops.push(shadeHex(d.stops[d.stops.length - 1], hexHSL(d.stops[d.stops.length - 1])[2] > 0.5 ? -0.12 : 0.12)); openPick({ k: 'stop', i: d.stops.length - 1 }); }
      else if (b.dataset.sm != null) { const i = pick.i, j = i + +b.dataset.sm; [d.stops[i], d.stops[j]] = [d.stops[j], d.stops[i]]; openPick({ k: 'stop', i: j }); }
      else if (b.dataset.srm != null) { if (d.stops.length > 2) { d.stops.splice(pick.i, 1); pick = null; draw(); } }
      else if (b.dataset.set) { d[b.dataset.set] = b.dataset.v; if (b.dataset.set === 'accent' && pick && pick.k === 'acc') pick = null; draw(); }
      else if (b.id === 'seAccC') { if (pick && pick.k === 'acc') { pick = null; draw(); } else openPick({ k: 'acc' }); }
      else if (b.id === 'sePick') q('#seFile').click();
      else if (b.id === 'seNoPic') { d.pic = ''; d.picSw = []; draw(); }
      else if (b.id === 'seFxDrop') { d.fx = []; draw(); }
      else if (b.id === 'seSave' || b.id === 'seCopy') {
        d.name = q('#seName').value.trim() || 'My scene';
        const asNew = !old || b.id === 'seCopy';
        const nid = asNew ? T.uid('scn') : old.id;
        const order = asNew ? Math.max(SCENE_BUILTIN.length - 1, ...sceneList().map(s => s.order), ...[...S.scenes.values()].map(s => s.order)) + 1 : old.order;
        Store.putScene({ ...d, id: nid, order, name: asNew && b.id === 'seCopy' && d.name === old.name ? d.name + ' (copy)' : d.name });
        sceneDraft = null; lookSync = null;
        setLooks({ bg: 'scene', scene: nid, mode: d.mode, accent: d.accent, theme: d.theme });
        openLook('scene');
        toast(asNew ? 'Scene added.' : 'Scene saved.');
      }
      else if (b.id === 'seDel') deleteScene(old.id, true);
    });
    q('#seFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      if (!guard()) return;
      try {
        toast('Reading your picture…');
        const r = await readPicture(f);
        const pid = await Store.addImage(r.blob);
        if (!pid) throw new Error('not kept');
        await Store.imageURL(pid).then(u => { if (u) scenePics.set(pid, u); });
        Object.assign(d, { pic: pid, picSw: r.sw, mode: r.dark ? 'dark' : 'light' }, r.sw[0] ? { accent: r.sw[0] } : {});
        if (!q('#seP') || !q('#seP').isConnected) return;
        pick = null; draw();
        toast('Picture added. ' + (r.dark ? 'It’s dark, so the text is light.' : 'It’s light, so the text is dark.') + ' Save to keep it.');
      } catch (err) { toast('That picture couldn’t be read. Try a JPEG or PNG.'); }
    });
    sh.addEventListener('input', e => {
      const m = { seBlur: 'blur', seTint: 'tint', sePx: 'px', sePy: 'py' }[e.target.id];
      if (!m) return;
      d[m] = +e.target.value;
      putR(e.target.id, d[m], d[m] + (m === 'blur' ? ' px' : '%'));
      live();
    });
    q('#seName').addEventListener('input', e => { d.name = e.target.value; live(); });
    q('#seName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    draw();
    if (atThemes) requestAnimationFrame(() => { const x = q('#seThemes'); if (x) x.scrollIntoView({ block: 'center' }); });
  }, { cls: 'lookm', noFocus: true, onClose: replaced => { sceneDraft = null; lookSync = null; applyLook(); if (!replaced) setTimeout(() => openLook('scene'), 0); } });
}
function deleteScene(id, fromEditor) {
  const sc = sceneById(id); if (!sc) return;
  confirmSheet('Delete “' + sc.name + '”?', 'It’s deleted on all your devices. You can undo it right after.', [{ label: 'Delete', cls: 'warn', fn: () => {
    const was = S.scenes.get(id) || null;
    if (sc.builtin) Store.putScene({ id, name: sc.name, order: sc.order, hidden: true }); else Store.delScene(id);
    if (look().scene === id) { const next = sceneList()[0]; if (look().bg === 'scene' && next) setLooks({ scene: next.id, mode: next.mode, accent: next.accent, theme: next.theme }); else if (look().bg === 'scene') setLooks({ bg: 'none' }); }
    sceneDraft = null; applyLook();
    setTimeout(() => openLook('scene'), 0);
    toast('“' + sc.name + '” deleted.', 'Undo', () => { if (was) Store.putScene(was); else if (sc.builtin) Store.delScene(id); else Store.putScene(sc); });
  } }], () => fromEditor ? editScene(id) : openLook('scene'));
}

function applyLook() {
  const L0 = look(), d = document.documentElement;
  const L = sceneDraft ? { ...L0, bg: 'scene', mode: sceneDraft.mode, accent: sceneDraft.accent, theme: sceneDraft.theme } : { ...L0 };
  if (themeDraft) { L.mode = themeDraft.tab; L.side = 'plain'; }
  const bg = L.bg === 'pic' && !lookPicURL && lookPicLoaded ? 'none' : L.bg === 'scene' && S.ready && !sceneDraft && !sceneList().length ? 'none' : L.bg;
  // "data-lk-…" so these never clash with buttons inside the app that carry data-mode and the like
  for (const k of ['mode', 'theme', 'font', 'size', 'density', 'icons', 'width', 'nav', 'pnav', 'scene', 'side']) { d.removeAttribute('data-' + k); d.setAttribute('data-lk-' + k, L[k]); }
  // panel colours of your own: every part is set here; an untouched built-in set comes from the stylesheet
  const th = themeDraft || themeGet(L.theme), own = !!(themeDraft || th.edited) && L.mode !== 'black';
  d.setAttribute('data-lk-theme', own ? 'own' : th.id && THEME_BUILTIN.some(b => b.id === th.id) ? th.id : 'default');
  const tc = own ? themeSet(th, lookDark(L)) : null, tint = L.side === 'tint';
  for (const k of ['bg', 'side', 'ink', 'mut', 'soft', 'field', 'lineA', 'sink', 'smut']) { const v = tc && (tint && k === 'sink' ? tc.ink : tint && k === 'smut' ? tc.mut : tc[k]); if (v) d.style.setProperty('--t' + k, v); else d.style.removeProperty('--t' + k); }
  d.style.colorScheme = tc ? (tc.dk ? 'dark' : 'light') : ''; if (tc) d.style.setProperty('--tscheme', tint ? (tc.dk ? 'dark' : 'light') : lum(tc.side) < 0.2 ? 'dark' : 'light'); else d.style.removeProperty('--tscheme');
  if (S.ready && !themeDraft) { // remembered on this device, so the app opens in these colours right away
    const keep = L0.theme && S.themes.get(L0.theme), c = keep && !keep.hidden ? { id: keep.id, light: keep.light, dark: keep.dark } : null;
    if (JSON.stringify(c) !== JSON.stringify((ui.look && ui.look.themeC) || null)) { ui.look = { ...(ui.look || {}), themeC: c }; saveUI(); }
  }
  d.setAttribute('data-lk-bg', bg);
  d.style.setProperty('--accent', T.safeColor(L.accent));
  d.style.setProperty('--lkblur', (L.bg === 'pic' ? L.blur : 0) + 'px');
  d.style.setProperty('--lkfade', String(bg === 'pic' ? L.fade / 100 : 0));
  d.style.setProperty('--lkglass', (100 - L.glass) + '%');
  d.style.setProperty('--lkfrost', L.frost + 'px');
  // very see-through panels: a soft glow behind the text keeps it readable on a busy picture
  d.setAttribute('data-lk-halo', bg !== 'none' && L.glass >= 40 ? '1' : '0');
  d.setAttribute('data-lk-cards', L.cards ? '1' : '0');
  const cc = L.cardc === 'white' ? '#ffffff' : L.cardc === 'black' ? '#141414' : L.cardc === 'accent' ? 'color-mix(in srgb,var(--accent) 22%,var(--bg))' : L.cardc[0] === '#' ? L.cardc : 'var(--bg)';
  d.style.setProperty('--lkcardc', cc); d.style.setProperty('--lkcardop', L.cardop + '%'); d.style.setProperty('--lkbarop', Math.max(L.cardop, 75) + '%'); d.style.setProperty('--lkbarblur', Math.max(L.cardblur, 10) + 'px'); d.style.setProperty('--lkcardblur', L.cardblur + 'px'); d.style.setProperty('--lkcardr', L.cardr + 'px');
  // the text on the cards follows how light the card colour is; with the panel colour it follows the mode
  d.setAttribute('data-lk-cardink', L.cardc === 'white' ? 'dark' : L.cardc === 'black' ? 'light' : L.cardc[0] === '#' ? (lumHex(L.cardc) > 0.5 ? 'dark' : 'light') : 'auto');
  applyScene({ ...L, bg });
  for (const a of document.querySelectorAll('.tabs a')) a.hidden = a.dataset.v !== 'data' && L.hide.includes(a.dataset.v);
  requestAnimationFrame(() => {
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(d).backgroundColor : getComputedStyle(document.body).backgroundColor;
  });
}
function lookNow() { return { ...look(), picLoaded: !!lookPicURL }; } // the look as it is now (for checks)
const eyeSVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;vertical-align:-4px"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
// hides the app for a moment so you see the whole picture behind it; a tap or any key brings it back
function peekPicture() {
  if (document.documentElement.classList.contains('lkpeek')) return;
  const x = document.createElement('button'); x.type = 'button'; x.id = 'lkPeekX';
  x.innerHTML = '<span>Tap anywhere to come back</span>'; x.setAttribute('aria-label', 'Come back to the app');
  document.documentElement.classList.add('lkpeek'); document.documentElement.append(x);
  const back = () => { document.documentElement.classList.remove('lkpeek'); x.remove(); removeEventListener('keydown', key, true); };
  const key = e => { e.preventDefault(); e.stopPropagation(); back(); };
  x.addEventListener('click', back); addEventListener('keydown', key, true);
  setTimeout(() => x.focus(), 50);
}
// on a phone the Appearance sheet covers the screen: while you move a slider it fades, so you see what you change
document.addEventListener('pointerdown', e => {
  const r = e.target.closest && e.target.closest('.lookm input[type=range]'); if (!r || !matchMedia('(max-width: 899px)').matches) return;
  const m = $('modal'); m.classList.add('lksliding');
  const up = () => { setTimeout(() => m.classList.remove('lksliding'), 350); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}, true);
function setLook(k, v) { ui.look = { ...look(), [k]: v }; applyLook(); saveUI(); }
function setLooks(o) { ui.look = { ...look(), ...o }; applyLook(); saveUI(); }
function openLook(start) {
  const seg = (k, opts, cls) => '<div class="lseg' + (cls ? ' ' + cls : '') + '" role="group">' + opts.map(([v, label, style]) =>
    '<button type="button" data-lk="' + k + '" data-v="' + v + '"' + (style ? ' style="' + style + '"' : '') + '>' + label + '</button>').join('') + '</div>';
  const range = (id, label, min, max, unit) => '<label class="lrange"><span>' + label + '</span><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="1"><output id="' + id + 'O"></output></label>';
  const tabs = [...document.querySelectorAll('.tabs a')].map(a => [a.dataset.v, a.querySelector('span').textContent]);
  let pane = typeof start === 'string' ? start : look().bg === 'none' ? 'colour' : look().bg === 'scene' ? 'scene' : 'pic', custOpen = false;
  openSheet('<h3 id="sheetTitle">Appearance</h3><p class="hint" style="margin:-6px 0 16px">Changes show right away. They’re kept on this device, so your phone and computer can each look their own way.</p>' +
    '<div class="lk"><span class="lkl">Mode</span>' + seg('mode', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['black', 'Black']]) + '</div>' +
    '<div class="lk"><span class="lkl">Theme</span>' +
      '<div class="lseg lbgseg" role="tablist"><button type="button" role="tab" data-pane="colour">Colour</button><button type="button" role="tab" data-pane="scene">Scene</button><button type="button" role="tab" data-pane="pic">My picture</button></div>' +
      '<div class="lpane" data-p="colour"><div class="lthemes" id="lkThemes"></div>' +
        '<p class="hint" style="margin-top:8px">A plain background in these colours. A scene or your own picture uses them for the panels on top. Tap ✎ to change every colour of a set, or make your own. They sync between your devices.</p></div>' +
      '<div class="lpane" data-p="scene"><div class="lscenes" id="lkScenes"></div>' +
        '<p class="hint" style="margin-top:8px">Picking a scene also picks the mode, accent and panel colours that suit it. Tap ✎ to change a scene’s name, colours or picture, or to delete it. Your scenes sync between your devices.</p>' +
        '</div>' +
      '<div class="lpane" data-p="pic"><div class="lpic"><div class="lpv" id="lkPv"></div>' +
        '<div class="lpacts"><button type="button" class="btn" id="lkPick">Choose a picture</button><button type="button" class="btn" id="lkUse" hidden>Use it</button><button type="button" class="btn warn" id="lkDrop" hidden>Remove it</button></div>' +
        '<input type="file" id="lkFile" accept="image/*" hidden>' +
        range('lkBlur', 'Blur', 0, 30) + range('lkFade', 'Fade', 0, 85) +
        '<div id="lkSwBox"><div class="lsub">Accent colours from your picture</div><div class="lsw" id="lkSw"></div></div>' +
        '<p class="hint">The picture fills the back, behind see-through panels. It stays on this device and never goes to GitHub.</p></div></div>' +
      '<div id="lkGlassBox" style="margin-top:12px">' + range('lkGlass', 'See-through', 0, 95) + range('lkFrost', 'Frosted glass', 0, 30) +
        '<p class="hint" style="margin:2px 0 8px">More see-through and less frosted glass show the picture more clearly behind the app. Past 40% see-through, the text gets a soft glow so it stays readable.</p>' +
        '<button type="button" class="btn" id="lkPeek">' + eyeSVG + ' Look at the whole picture</button></div>' +
    '</div>' +
    '<div class="lk"><span class="lkl">Item cards</span>' + seg('cards', [['false', 'Off'], ['true', 'On']]) +
      '<div class="lcards" id="lkCards"><div class="lsw" id="lkCardSw"></div><div class="lcol" id="lkCardPick" hidden></div>' +
        range('lkCardOp', 'Opacity', 0, 100) + range('lkCardBlur', 'Frosted', 0, 20) + range('lkCardR', 'Corners', 0, 24) +
        '<p class="hint">Tasks, records, notes, charts and the parts of a page sit on their own cards, like in TickTick. With a scene or a picture, a high See-through lets the cards stand right on it.</p></div></div>' +
    '<div class="lk"><span class="lkl">Accent colour</span><div class="lsw">' + ACCENTS.map(([c, name]) =>
      '<button type="button" data-lk="accent" data-v="' + c + '" style="background:' + c + ';--c:' + c + '" aria-label="' + name + '" title="' + name + '"></button>').join('') +
      '<button type="button" class="lcust" id="lkCust" aria-expanded="false" aria-label="Your own colour" title="Your own colour"></button></div>' +
      '<div class="lcol" id="lkCol" hidden>' + range('lkHue', 'Colour', 0, 359) + range('lkShade', 'Shade', 25, 70) + range('lkSat', 'Strength', 20, 100) +
        '<label class="lhex"><i></i><span>Hex</span><input type="text" id="lkHex" maxlength="7" spellcheck="false" autocomplete="off"></label></div></div>' +
    '<div class="lk"><span class="lkl">Sidebar</span>' + seg('side', [['plain', 'Plain'], ['tint', 'Tinted with the accent']]) + '</div>' +
    '<div class="lk"><span class="lkl">Font</span>' + seg('font', [['default', 'Aa<small>Default</small>', 'font-family:ui-sans-serif,-apple-system,Segoe UI,Roboto,sans-serif'],
      ['rounded', 'Aa<small>Rounded</small>', 'font-family:Figtree,sans-serif'], ['serif', 'Aa<small>Serif</small>', 'font-family:Georgia,ui-serif,serif'],
      ['mono', 'Aa<small>Mono</small>', 'font-family:ui-monospace,Consolas,monospace']], 'fonts') + '</div>' +
    '<div class="lk"><span class="lkl">Size</span>' + seg('size', [['s', 'Small'], ['m', 'Default'], ['l', 'Large'], ['xl', 'Extra large']]) + '</div>' +
    '<div class="lk"><span class="lkl">Spacing</span>' + seg('density', [['cozy', 'Comfortable'], ['compact', 'Compact']]) + '</div>' +
    '<div class="lk"><span class="lkl">Icons</span>' + seg('icons', [['soft', 'Soft'], ['filled', 'Filled']]) + '</div>' +
    '<div class="lk"><span class="lkl">Page width</span>' + seg('width', [['normal', 'Normal'], ['full', 'Full width']]) + '</div>' +
    '<div class="lk"><span class="lkl">Menu on a phone</span>' + seg('pnav', [['top', 'At the top'], ['bottom', 'At the bottom']]) + '</div>' +
    '<div class="lk"><span class="lkl">Menu on a computer</span>' + seg('nav', [['side', 'Sidebar'], ['top', 'Top bar']]) + '</div>' +
    '<div class="lk"><span class="lkl">Tabs to show</span><div class="ltabs">' + tabs.map(([v, name]) =>
      '<label class="chk"><input type="checkbox" data-tab="' + v + '"' + (v === 'data' ? ' checked disabled' : '') + '> ' + esc(name) + '</label>').join('') + '</div>' +
      '<p class="hint">Data always shows: Appearance and your sync settings live there.</p></div>' +
    '<div class="lk"><label><span class="lkl">Open the app on</span><select id="lkStart"><option value="last">The last tab I used</option>' +
      tabs.map(([v, name]) => '<option value="' + v + '">' + esc(name) + '</option>').join('') + '</select></label></div>' +
    '<div class="btns"><button type="button" class="btn left" id="lkReset">Back to the default look</button><button type="button" class="btn pri" data-x>Done</button></div>', sh => {
    const q = x => sh.querySelector(x);
    const sync = () => {
      const L = look(), th = themeCards('lk', lookDark(L), L.theme), tb = q('#lkThemes'); if (tb._h !== th) { tb.innerHTML = th; tb._h = th; }
      for (const b of sh.querySelectorAll('[data-lk]')) b.setAttribute('aria-pressed', String(String(L[b.dataset.lk]).toLowerCase() === b.dataset.v.toLowerCase()));
      for (const b of sh.querySelectorAll('[data-pane]')) { b.setAttribute('aria-selected', String(b.dataset.pane === pane)); b.setAttribute('aria-pressed', String(b.dataset.pane === pane)); }
      for (const p of sh.querySelectorAll('.lpane')) p.hidden = p.dataset.p !== pane;
      const pen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1-4.2L15.8 5a1.8 1.8 0 0 1 2.5 0l.7.7a1.8 1.8 0 0 1 0 2.5L8.7 18.5z"/><path d="M13.8 7l3.2 3.2"/></svg>';
      const scs = sceneList(), cur = L.bg === 'scene' ? (scs.find(x => x.id === L.scene) || null) : null;
      q('#lkScenes').innerHTML = scs.map(x => '<div class="lscn"><button type="button" data-scene="' + esc(x.id) + '" aria-pressed="' + (cur === x) + '"><span class="sv" style="background:' + sceneCSS(x) + '"></span><span>' + esc(x.name) + '</span></button>' +
        '<button type="button" class="lscedit" data-sedit="' + esc(x.id) + '" aria-label="Edit “' + esc(x.name) + '”" title="Edit">' + pen + '</button></div>').join('') +
        '<button type="button" class="lscnew" data-snew><span class="sv">+</span><span>New scene</span></button>';
      if (pane === 'colour') for (const b of sh.querySelectorAll('[data-lk=theme]')) if (L.bg !== 'none') b.setAttribute('aria-pressed', String(b.dataset.v === L.theme));
      q('#lkGlassBox').hidden = pane === 'colour';
      const has = !!lookPicURL;
      q('#lkPv').style.backgroundImage = has ? 'url("' + lookPicURL + '")' : '';
      q('#lkPv').innerHTML = has ? '' : '<button type="button" id="lkPick2">Choose a picture from this device</button>';
      q('#lkPick').textContent = has ? 'Change the picture' : 'Choose a picture';
      q('#lkUse').hidden = !has || L.bg === 'pic';
      q('#lkDrop').hidden = !has;
      for (const id of ['lkBlur', 'lkFade']) q('#' + id).closest('.lrange').hidden = !has;
      q('#lkSwBox').hidden = !has || !L.picSw.length;
      q('#lkSw').innerHTML = L.picSw.map(c => '<button type="button" data-lk="accent" data-v="' + c + '" style="background:' + c + ';--c:' + c + '" aria-label="' + c + '" title="' + c + '" aria-pressed="' + (c.toLowerCase() === L.accent.toLowerCase()) + '"></button>').join('');
      const put = (id, v, txt) => { const r = q('#' + id); if (document.activeElement !== r) r.value = v; q('#' + id + 'O').textContent = txt; };
      put('lkBlur', L.blur, L.blur + ' px'); put('lkFade', L.fade, L.fade + '%'); put('lkGlass', L.glass, L.glass + '%'); put('lkFrost', L.frost, L.frost + ' px');
      const [h, s, l] = hexHSL(L.accent);
      put('lkHue', Math.round(h), Math.round(h) + '°'); put('lkShade', Math.round(l * 100), Math.round(l * 100) + '%'); put('lkSat', Math.round(s * 100), Math.round(s * 100) + '%');
      const sh2 = q('#lkShade'); sh2.classList.add('lshade'); q('#lkHue').classList.add('lhue');
      sh2.style.setProperty('--sd0', hslHex(h, s, 0.25)); sh2.style.setProperty('--sd1', hslHex(h, s, 0.48)); sh2.style.setProperty('--sd2', hslHex(h, s, 0.7));
      const st = q('#lkSat'); st.classList.add('lsat'); st.style.setProperty('--st0', hslHex(h, 0.2, l)); st.style.setProperty('--st1', hslHex(h, 1, l));
      if (document.activeElement !== q('#lkHex')) q('#lkHex').value = L.accent;
      q('#lkCol').hidden = !custOpen; q('#lkCust').setAttribute('aria-expanded', String(custOpen));
      q('#lkCards').hidden = !L.cards;
      const cardSw = [['bg', 'The panel colour', 'var(--bg)'], ['white', 'White', '#ffffff'], ['black', 'Black', '#141414'], ['accent', 'A tint of the accent', 'color-mix(in srgb,var(--accent) 22%,var(--bg))']];
      q('#lkCardSw').innerHTML = cardSw.map(([v, name, c]) => '<button type="button" data-cardc="' + v + '" style="background:' + c + ';--c:var(--ink);box-shadow:inset 0 0 0 1px var(--line)" aria-label="' + name + '" title="' + name + '" aria-pressed="' + (L.cardc === v) + '"></button>').join('') +
        '<button type="button" class="lcust" id="lkCardC" aria-expanded="' + !q('#lkCardPick').hidden + '" aria-pressed="' + (L.cardc[0] === '#') + '" aria-label="Your own colour" title="Your own colour"' + (L.cardc[0] === '#' ? ' style="background:' + L.cardc + '"' : '') + '></button>';
      put('lkCardOp', L.cardop, L.cardop + '%'); put('lkCardBlur', L.cardblur, L.cardblur + ' px'); put('lkCardR', L.cardr, L.cardr + ' px');
      for (const c of sh.querySelectorAll('[data-tab]')) if (c.dataset.tab !== 'data') c.checked = !L.hide.includes(c.dataset.tab);
      sh.querySelector('#lkStart').value = L.start;
    };
    lookSync = () => { if (q('#lkScenes') && q('#lkScenes').isConnected) sync(); else lookSync = null; };
    const pickFile = () => q('#lkFile').click();
    sh.addEventListener('click', e => {
      if (e.target.closest('#lkPeek')) { peekPicture(); return; }
      const cb = e.target.closest('[data-cardc]');
      if (cb) { setLook('cardc', cb.dataset.cardc); q('#lkCardPick').hidden = true; sync(); return; }
      if (e.target.closest('#lkCardC')) {
        const box = q('#lkCardPick');
        if (!box.hidden) { box.hidden = true; sync(); return; }
        const L0 = look(), start = L0.cardc[0] === '#' ? L0.cardc : '#ffffff';
        box.hidden = false; colourPicker(box, start, c => { setLook('cardc', c); const b2 = q('#lkCardC'); if (b2) { b2.style.background = c; b2.setAttribute('aria-pressed', 'true'); } for (const x of sh.querySelectorAll('[data-cardc]')) x.setAttribute('aria-pressed', 'false'); });
        setLook('cardc', start); sync(); return;
      }
      const cardsOn = e.target.closest('[data-lk=cards]');
      if (cardsOn) {
        const on = cardsOn.dataset.v === 'true', L0 = look();
        if (on && !L0.cards && L0.bg !== 'none' && L0.glass < 80) { setLooks({ cards: true, glass: 90 }); toast('Cards on. See-through is now 90%, so the cards stand on the picture; change it any time.'); }
        else setLook('cards', on);
        sync(); return;
      }
      const b = e.target.closest('[data-lk],[data-pane],[data-scene],[data-sedit],[data-snew],[data-tedit],[data-tnew],#lkCust,#lkPick,#lkPick2,#lkUse,#lkDrop'); if (!b) return;
      if (b.dataset.sedit) { editScene(b.dataset.sedit); return; }
      if (b.dataset.snew != null) { editScene(null); return; }
      if (b.dataset.tedit) { editTheme(b.dataset.tedit); return; }
      if (b.dataset.tnew != null) { editTheme(null); return; }
      if (b.dataset.lk) { if (b.dataset.lk === 'theme') setLooks({ theme: b.dataset.v, bg: pane === 'colour' ? 'none' : look().bg }); else setLook(b.dataset.lk, b.dataset.v); }
      else if (b.dataset.pane) { pane = b.dataset.pane; if (pane === 'scene' && look().bg !== 'scene') { const sc = sceneById(look().scene) || sceneList()[0]; if (sc) setLooks({ bg: 'scene', scene: sc.id, mode: sc.mode, accent: sc.accent, theme: sc.theme }); } else if (pane === 'pic' && lookPicURL) setLook('bg', 'pic'); }
      else if (b.dataset.scene) { const sc = sceneById(b.dataset.scene); if (sc) setLooks({ bg: 'scene', scene: sc.id, mode: sc.mode, accent: sc.accent, theme: sc.theme }); }
      else if (b.id === 'lkCust') custOpen = !custOpen;
      else if (b.id === 'lkPick' || b.id === 'lkPick2') { pickFile(); return; }
      else if (b.id === 'lkUse') setLook('bg', 'pic');
      else if (b.id === 'lkDrop') { lookPicPut(null).then(loadLookPic).then(() => { setLooks({ bg: 'none', pic: false, picSw: [] }); pane = 'colour'; sync(); toast('Picture removed.'); }); return; }
      sync();
    });
    q('#lkFile').addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        toast('Reading your picture…');
        const r = await readPicture(f);
        await lookPicPut(r.blob); await loadLookPic();
        const mode = look().mode === 'black' && r.dark ? 'black' : r.dark ? 'dark' : 'light';
        setLooks({ bg: 'pic', pic: true, picSw: r.sw, mode, ...(r.sw[0] ? { accent: r.sw[0] } : {}) });
        pane = 'pic'; sync();
        toast('Your picture is the background. ' + (r.dark ? 'It’s dark, so the mode is Dark.' : 'It’s light, so the mode is Light.'));
      } catch (err) { toast('That picture couldn’t be read. Try a JPEG or PNG.'); }
    });
    sh.addEventListener('input', e => {
      const id = e.target.id, v = +e.target.value;
      if (id === 'lkBlur') setLook('blur', v);
      else if (id === 'lkFade') setLook('fade', v);
      else if (id === 'lkGlass') setLook('glass', v);
      else if (id === 'lkFrost') setLook('frost', v);
      else if (id === 'lkCardOp') setLook('cardop', v);
      else if (id === 'lkCardBlur') setLook('cardblur', v);
      else if (id === 'lkCardR') setLook('cardr', v);
      else if (id === 'lkHue' || id === 'lkShade' || id === 'lkSat') setLook('accent', hslHex(+q('#lkHue').value, +q('#lkSat').value / 100, +q('#lkShade').value / 100));
      else if (id === 'lkHex') { const m = /^#?([0-9a-f]{6})$/i.exec(e.target.value.trim()); if (m) setLook('accent', '#' + m[1].toLowerCase()); }
      else return;
      sync();
    });
    sh.addEventListener('change', e => {
      const c = e.target.closest('[data-tab]');
      if (c) { const hide = new Set(look().hide); if (c.checked) hide.delete(c.dataset.tab); else hide.add(c.dataset.tab); setLook('hide', [...hide]); }
      if (e.target.id === 'lkStart') setLook('start', e.target.value);
    });
    sh.querySelector('#lkReset').addEventListener('click', () => { const keep = look(); ui.look = { ...LOOK0, pic: keep.pic, picSw: keep.picSw }; pane = 'colour'; custOpen = false; applyLook(); saveUI(); sync(); toast('Back to the default look. Your picture is still there if you want it again.'); });
    sync();
  }, { cls: 'lookm', noFocus: true });
}
$('lookBtn').addEventListener('click', openLook);
$('lookOpen').addEventListener('click', openLook);
applyLook();
if (look().pic || look().bg === 'pic') loadLookPic(); else lookPicLoaded = true;
setInterval(() => {
  for (const el of document.querySelectorAll('#now .run')) { const t = S.running.get(el.dataset.id); if (t) el.querySelector('.rt').textContent = T.fmtClock(now() - t.s); }
  for (const el of document.querySelectorAll('#hist .live')) { const t = S.running.get(el.dataset.live); if (t) el.querySelector('.du').textContent = T.fmtClock(now() - runView(t).s); }
  for (const el of document.querySelectorAll('.play.on')) { const t = S.running.get(el.dataset.run); if (t) el.textContent = '■ ' + T.fmtClock(now() - t.s); }
}, 1000);
setInterval(() => { if (S.running.size) render(); }, 30000);
$('showArch').checked = !!ui.arch; $('showFin').checked = !!ui.fin; $('nq').value = ui.nq || '';
const pairHash = location.hash.startsWith('#connect=') ? location.hash : '';
if (pairHash) history.replaceState(null, '', location.pathname + location.search);
route();
Store.init().then(() => { spLoad(); if (pairHash) pairFromLink(Store.readPairLink(pairHash)); if (ui.fresh && !freshTask) { freshTask = ui.fresh; if (location.hash !== '#page/' + freshTask.id) freshLeft(true); } render(); });
}
