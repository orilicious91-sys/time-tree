/* Time tree: screens and actions. Data goes through Store (store.js); helpers are in TT (logic.js). */
{
'use strict';
const T = window.TT, Store = window.Store, S = Store.S;
const APP_VERSION = '2.9.0';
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
  tFilter: '', showDone: false, doneN: 40, nq: '', qAct: '', qTimed: false };
try { Object.assign(ui, JSON.parse(localStorage.getItem('time-tree.ui') || '{}')); } catch (e) { /* defaults */ }
ui.sel = null; ui.selLast = null; ui.asel = null; ui.ksel = null;
ui.view = 'track'; ui.hDays = 14; ui.doneN = 40;
let uiT = 0;
const saveUINow = () => { clearTimeout(uiT); try { const { sel, selLast, asel, ksel, aLast, kLast, ...keep } = ui; localStorage.setItem('time-tree.ui', JSON.stringify(keep)); } catch (e) { /* ignore */ } };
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

function icoInner(a) {
  const i = (a && a.icon) || '';
  const n = Array.from(((a && a.name) || '?').trim())[0] || '?';
  if (i.startsWith('mi:')) return '<span class="mi" aria-hidden="true">' + esc(i.slice(3)) + '</span><span class="mif" aria-hidden="true">' + esc(n.toUpperCase()) + '</span>';
  if (i.startsWith('ms:')) return '<span class="ms" aria-hidden="true">' + esc(i.slice(3)) + '</span><span class="mif" aria-hidden="true">' + esc(n.toUpperCase()) + '</span>';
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
  const W = () => chip ? [chip] : o.types;
  const can = e => o.types.includes(typeOf(e)) && W().includes(typeOf(e)) && !ex.has(e.x.id);
  const inside = e => kidsOf(e).filter(shows);
  const holds = e => [...reachOf(e)].some(t => W().includes(t));
  function shows(e) { return live(e) && (W().includes(typeOf(e)) || holds(e)); }
  const roots = () => {
    const sec = (head, list) => ({ head, items: list.filter(shows) });
    if (chip === 'project') return [sec('', projRoots().map(N))];
    if (chip === 'category') return [sec('', catRoots().map(N))];
    const out = [sec('Projects', projRoots().map(N)), sec('Categories', catRoots().map(N)), sec('Not in a group', (kids.get('') || []).filter(x => !isGroup(x)).map(N))];
    if (wantTasks) out.push(sec('Tasks that belong to nothing', looseTasks.map(K)));
    return out.filter(x => x.items.length);
  };
  const where = e => {
    const ps = e.t === 'k' ? [...parentsOf(e.x).filter(x => S.tasks.has(x)).map(x => S.tasks.get(x).title), ...actsOf(e.x).filter(x => S.nodes.has(x)).map(x => path(x).join(' › '))]
      : parentsOf(e.x).filter(x => S.nodes.has(x)).map(x => path(x).join(' › '));
    return PK[typeOf(e)][1] + (ps.length ? ' · in ' + ps.join(', ') : '');
  };
  const row = (e, line) => {
    const i = items.push(e) - 1, ok = can(e), sel = values.includes(e.x.id), n = q ? 0 : inside(e).length, nm = nameOf(e);
    const sub = line || PK[typeOf(e)][1] + (n ? ' · ' + n + ' inside' : '');
    return '<div class="pkrow' + (sel ? ' on' : '') + (ok ? '' : ' nopick') + '" data-i="' + i + '">' +
      (ok ? '<button type="button" class="pkck" data-pk="tog" aria-pressed="' + sel + '" aria-label="Choose ' + esc(nm) + '">' + checkSVG + '</button>' : '<span class="pkck" aria-hidden="true"></span>') +
      '<button type="button" class="pkmain" data-pk="' + (n ? 'open' : ok ? 'tog' : '') + '"' + (!n && ok ? ' aria-pressed="' + sel + '"' : '') + '>' + (e.t === 'k' ? taskIco : ico(e.x)) +
      '<span class="pknm"><span class="pkn">' + esc(nm) + '</span><small>' + esc(sub) + '</small></span></button>' +
      (n ? '<button type="button" class="pkgo" data-pk="open" aria-label="Open ' + esc(nm) + '">' + chevSVG + '</button>' : '') + '</div>';
  };
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  const types = o.types.filter(t => t !== 'task');
  ov.innerHTML = '<div class="pkbox" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(o.title) + '</h3><button type="button" class="pkx" data-pk="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search ' + esc(o.types.map(t => PK[t][0].toLowerCase()).join(', ')) + '" aria-label="Search"></label>' +
    (types.length > 1 ? '<div class="chips pktypes" role="group" aria-label="Show"><span class="chipg"><button type="button" data-chip="">All</button>' + types.map(t => '<button type="button" data-chip="' + t + '">' + PK[t][0] + '</button>').join('') + '</span></div>' : '') +
    '<div class="pkcrumbs" role="navigation" aria-label="Where you are"></div><div class="pkl"></div>' +
    '<div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-pk="done">Done</button></div></div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  const tray = () => {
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
      const hits = [...nodes().map(N), ...(wantTasks ? [...S.tasks.values()].map(K) : [])].filter(e => can(e) && pkNorm(nameOf(e)).includes(nq))
        .sort((a, b) => (pkNorm(nameOf(a)).startsWith(nq) ? 0 : 1) - (pkNorm(nameOf(b)).startsWith(nq) ? 0 : 1) || nameOf(a).localeCompare(nameOf(b)));
      h = hits.length ? '<div class="pksec">' + plural(hits.length, 'result') + '</div>' + hits.map(e => row(e, where(e))).join('') : '<p class="pkempty">Nothing called “' + esc(q) + '”.</p>';
    } else if (!stack.length) {
      for (const sct of roots()) h += (sct.head ? '<div class="pksec">' + sct.head + '</div>' : '') + sct.items.map(e => row(e)).join('');
      if (!h) h = '<p class="pkempty">Nothing to choose yet.</p>';
    } else {
      const top = stack[stack.length - 1];
      if (can(top)) {
        const sel = values.includes(top.x.id);
        items.push(top);
        h += '<div class="pkrow pkself' + (sel ? ' on' : '') + '" data-i="' + (items.length - 1) + '"><button type="button" class="pkck" data-pk="tog" aria-pressed="' + sel + '" aria-label="Choose ' + esc(nameOf(top)) + '">' + checkSVG + '</button>' +
          '<button type="button" class="pkmain" data-pk="tog" aria-pressed="' + sel + '"><span class="pknm"><span class="pkn">' + esc(nameOf(top)) + ' itself</span><small>Choose this ' + PK[typeOf(top)][1].toLowerCase() + '</small></span></button></div>';
      }
      const ch = inside(top);
      h += ch.length ? '<div class="pksec">Inside</div>' + ch.map(e => row(e)).join('') : '<p class="pkempty">Nothing else inside.</p>';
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
    if (c) { chip = c.dataset.chip; stack = []; draw('pk-in'); return; }
    const cb = e.target.closest('[data-crumb]');
    if (cb) { stack = stack.slice(0, +cb.dataset.crumb + 1); draw('pk-back'); return; }
    const b = e.target.closest('[data-pk]'); if (!b) return;
    const act = b.dataset.pk, r = b.closest('.pkrow'), it = r ? items[+r.dataset.i] : null;
    if (act === 'done') close();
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
  if (f && !(opts && opts.noFocus)) f.focus();
  return sh;
}
function closeSheet() {
  const f = onCloseFn; onCloseFn = null; detailsId = null;
  $('modal').hidden = true; $('sheet').innerHTML = '';
  if (f) { try { f(false); } catch (e) { console.error(e); } }
  if ($('modal').hidden && lastFocus && lastFocus.isConnected && lastFocus.focus) lastFocus.focus();
}
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeSheet(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('.dtp')) return;
  if (!$('modal').hidden) closeSheet();
  else if (ui.sel) { ui.sel = null; drawHist(); }
  else if (ui.asel || ui.ksel) { ui.asel = null; ui.ksel = null; render(); }
});

function confirmSheet(title, text, buttons, back) {
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><p>' + esc(text) + '</p><div class="btns"><button type="button" class="btn" data-x>Cancel</button>' +
    buttons.map((b, i) => '<button type="button" class="btn ' + (b.cls || '') + '" data-i="' + i + '">' + esc(b.label) + '</button>').join('') + '</div>', sh => {
    sh.querySelector('.btns').addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      const fn = buttons[+b.dataset.i].fn; onCloseFn = null; closeSheet(); fn();
    });
  }, { onClose: back ? (replaced => { if (!replaced) back(); }) : null });
}
function menuSheet(title, items, back) {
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
function stopTimer(id, at) {
  const raw = S.running.get(id); if (!raw) return null;
  clearTimeout(runSaveT[id]);
  const t = runView(raw); delete runPatch[id];
  const task = t.k ? (S.tasks.get(t.k) || S.done.get(t.k)) : null;
  const sid = T.uid('r');
  Store.putSession({ id: sid, a: t.a, k: t.k, kt: task ? task.title : '', s: t.s, e: Math.max(at ?? now(), t.s), c: t.c, t: t.t });
  Store.delTimer(id);
  return { sid, t };
}
// A running timer stops without saving any time (Undo brings it back, still counting from when it started).
function cancelTimer(id) {
  const raw = S.running.get(id); if (!raw) return;
  clearTimeout(runSaveT[id]);
  const t = runView(raw); delete runPatch[id];
  Store.delTimer(id);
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
function addTask(f) {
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
function untick(id) {
  const t = S.done.get(id); if (!t) return;
  Store.delDone(id);
  putTask(withParents({ ...t, done: null }, parentsOf(t).filter(p => S.tasks.has(p))));
}
function deleteTask(id) {
  const gone = new Set([id]);
  const kids = taskKids();
  let grew = true;
  while (grew) { // a subtask goes only if all its parent tasks go
    grew = false;
    for (const g of [...gone]) for (const c of kids.get(g) || []) if (!gone.has(c.id) && parentsOf(c).filter(p => S.tasks.has(p)).every(p => gone.has(p))) { gone.add(c.id); grew = true; }
  }
  for (const x of gone) { const r = runList().find(q => q.k === x); if (r) stopTimer(r.id); Store.delTask(x); }
  for (const t of [...S.tasks.values()]) if (parentsOf(t).some(p => gone.has(p))) putTask(withParents(t, parentsOf(t).filter(p => !gone.has(p))));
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
  const all = [...row.parentNode.children], d = +row.dataset.d;
  const ok = x => x.dataset.id && x.dataset.p !== undefined && +x.dataset.d >= d;
  let s = all.indexOf(row);
  while (s > 0 && ok(all[s - 1])) s--;
  const out = [];
  for (let j = s; j < all.length && ok(all[j]); j++) { const x = all[j]; if (+x.dataset.d === d) out.push([x]); else if (out.length) out[out.length - 1].push(x); }
  return out;
}
const dragOK = box => !box ? false : box.id === 'tree' ? !ui.asel && !$('find').value.trim() : box.id === 'gtree' ? !$('gfind').value.trim() : box.id === 'tlist' ? !ui.ksel
  : box.id === 'dbRows' ? dbDragOK() : !!(box.classList && box.classList.contains('pgl'));
const fullOf = row => { const f = row && row.parentNode && LISTS[row.parentNode.id]; return f ? f() : undefined; };
function rowMoves(row) { // the neighbours row would get one place up and one place down
  const bl = sibBlocks(row).map(b => b[0].dataset.id), i = bl.indexOf(row.dataset.id);
  return { up: i > 0 ? [bl[i - 2], bl[i - 1]] : null, down: i >= 0 && i < bl.length - 1 ? [bl[i + 1], bl[i + 2]] : null };
}
function moveRow(row, dir) {
  if (!row || row.dataset.p === undefined) return;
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
  ghost.style.left = r0.left + 'px'; ghost.style.top = r0.top + 'px'; ghost.style.width = r0.width + 'px';
  document.body.append(ghost);
  for (const el of mine) el.classList.add('dragsrc');
  document.documentElement.classList.add('dragging');
  drag = { row, box, mine, others: blocks.filter(b => b !== mine), dy: y0 - r0.top, y, touch, ghost, before: blocks.map(b => b[0].dataset.id).join(), raf: 0 };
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
  if (keep) {
    const order = sibBlocks(d.row).map(b => b[0]), i = order.indexOf(d.row);
    if (order.map(x => x.dataset.id).join() !== d.before) reorder(d.row.dataset.k, d.row.dataset.id, d.row.dataset.p, order[i - 1] && order[i - 1].dataset.id, order[i + 1] && order[i + 1].dataset.id, fullOf(d.row));
  }
  render();
}
const dcancel = () => { if (dpend) { clearTimeout(dpend.timer); dpend = null; } };
function dragWire(box) {
  const rowAt = e => { const r = e.target.closest('[data-p]'); return r && box.contains(r) && (r.parentNode === box || r.parentNode.classList.contains('pgl') || r.parentNode.id === 'dbRows') && dragOK(r.parentNode) && !e.target.closest('input,textarea,select,a,.dbin') ? r : null; };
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
  copyDone('Copy made: “' + root.name + '”' + (bits.length ? ', with ' + bits.join(', ') + ' inside.' : '.'), [...map.values()], [...tmap.values()]);
  return root.id;
}
function askCopyNode(id) {
  const a = S.nodes.get(id); if (!a) return;
  const inside = T.descendants(id, kidsMap()).size + [...S.tasks.values()].filter(t => actsOf(t).includes(id)).length;
  if (!inside) { copyNode(id, false); return; }
  menuSheet('Copy “' + a.name + '”', [['Just “' + a.name + '”', () => copyNode(id, false)], ['With everything inside (no time)', () => copyNode(id, true)]]);
}
function copyTask(id, deep) {
  const t = S.tasks.get(id); if (!t || !guard()) return null;
  const tmap = new Map([[t.id, T.uid('k')]]);
  if (deep) for (const d of T.descendants(t.id, taskKids())) if (S.tasks.has(d)) tmap.set(d, T.uid('k'));
  putTask({ ...fresh(t), id: tmap.get(t.id), title: copyName(t.title), ord: {} });
  afterOriginal('k', tmap.get(t.id), t);
  for (const [oid, nid] of tmap) {
    if (oid === t.id) continue;
    const x = S.tasks.get(oid), ps = parentsOf(x).filter(p => tmap.has(p));
    putTask({ ...withParents(fresh(x), ps.map(p => tmap.get(p))), id: nid, ord: mapOrd(x, tmap, ps) });
  }
  copyDone('Copy made: “' + copyName(t.title) + '”' + (tmap.size > 1 ? ', with ' + plural(tmap.size - 1, 'subtask') + '.' : '.'), [], [...tmap.values()]);
  return tmap.get(t.id);
}
function askCopyTask(id) {
  const t = S.tasks.get(id); if (!t) return;
  const n = [...T.descendants(id, taskKids())].filter(x => S.tasks.has(x)).length;
  if (!n) { copyTask(id, false); return; }
  menuSheet('Copy “' + t.title + '”', [['Just this task', () => copyTask(id, false)], ['With its ' + plural(n, 'subtask'), () => copyTask(id, true)]]);
}
// a note: the copy opens, so you can change it right away (pictures are shared, not duplicated)
function drawNProps() {
  const box = $('nProps'); if (!box) return;
  const a = document.activeElement;
  if (a && box.contains(a) && a.matches('input,textarea')) return;
  const n = S.notes.get(box.dataset.id);
  box.innerHTML = n ? customPropRows(n) : '';
}
function copyNote(id) {
  const n = S.notes.get(id); if (!n || !guard()) return;
  const c = { ...n, id: T.uid('n'), title: copyName(n.title || 'Untitled note'), created: now(), updated: now() };
  delete c.no;
  Store.putNote(c);
  openNote(c.id);
  toast('Copy made: “' + c.title + '”.', 'Undo', () => { if ($('sheet').querySelector('#nEd') && S.notes.get(c.id)) { onCloseFn = null; closeSheet(); } Store.delNote(c.id); toast('The copy is gone.'); });
}

/* ---------- groups and activities ---------- */
function nextOrder(parent) { const sib = nodes().filter(x => (x.parent || null) === (parent || null)); return Math.max(-1, ...sib.map(x => x.o || 0)) + 1; }
function deleteNode(id, withSessions) {
  const a = S.nodes.get(id); if (!a) return;
  for (const c of nodes().filter(x => parentsOf(x).includes(id))) { const rest = parentsOf(c).filter(p => p !== id); putNode(withParents(c, rest.length ? rest : parentsOf(a).filter(p => p !== c.id))); }
  for (const t of runList().filter(t => t.a === id)) { if (withSessions) Store.delTimer(t.id); else stopTimer(t.id); }
  if (withSessions) for (const r of [...S.sessions.values()]) if (r.a === id) Store.delSession(r.id);
  for (const k of [...S.tasks.values()]) if (actsOf(k).includes(id)) putTask(withActs(k, actsOf(k).filter(x => x !== id)));
  for (const n of [...S.notes.values()]) if (linksOf(n).includes(id)) Store.putNote(withLinks(n, linksOf(n).filter(x => x !== id)));
  Store.delNode(id);
}
function askDeleteNode(id) {
  const a = S.nodes.get(id); if (!a) return;
  const n = [...S.sessions.values()].filter(r => r.a === id).length;
  const subs = nodes().filter(x => parentsOf(x).includes(id)).length;
  const subTxt = subs ? ' What’s inside it (' + subs + ') moves up one level.' : '';
  const back = () => showDetails(id);
  if (n) confirmSheet('Delete “' + a.name + '”?', 'It has ' + plural(n, 'session') + ', and deleting it deletes them too. Archiving hides it and keeps its history.' + subTxt,
    [{ label: 'Delete with its sessions', cls: 'warn', fn: () => deleteNode(id, true) }, { label: 'Archive instead', cls: 'pri', fn: () => putNode({ ...a, arch: true }) }], back);
  else confirmSheet('Delete “' + a.name + '”?', 'It has no sessions.' + subTxt, [{ label: 'Delete', cls: 'warn', fn: () => deleteNode(id, false) }], back);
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
      else if (b.dataset.jump != null) { const h = list.querySelector('[data-sec="' + b.dataset.jump + '"]'); if (h) list.scrollTop = h.offsetTop - list.offsetTop; }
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
    '<div class="f"><span>' + (group ? 'Inside these categories or projects' : 'Inside these categories, projects or activities') + '</span><div class="multi" id="fParents"></div></div>' +
    (group ? '<p class="hint" id="fCatHint">A category is permanent, so it has no dates.</p>' : '') +
    '<div id="fPlan"><div class="two"><label class="f">Planned start<input type="date" id="fPs" value="' + esc(cur.ps) + '"></label>' +
    '<label class="f">Planned end<input type="date" id="fPe" value="' + esc(cur.pe) + '"></label></div></div>' +
    (group ? '<div id="fProj"><div class="two"><label class="f">Started on<input type="date" id="fSt" value="' + esc(cur.started) + '"></label>' +
      '<label class="f">Finished on<input type="date" id="fFin" value="' + (cur.finished ? T.dayKey(cur.finished) : '') + '"></label></div>' +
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
      { title: 'Where it goes', types: group ? ['category', 'project'] : ['category', 'project', 'activity'], exclude: ex },
      group ? 'At the top level' : 'Not in a group');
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
    sh.querySelectorAll('input[name=nat]').forEach(r => r.addEventListener('change', () => { projVis(); if (r.value === 'project' && r.checked && !q('#fSt').value) q('#fSt').value = todayStr(); }));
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
  items.push(['Add a task', () => editTask(null, { a: id })]);
  items.push(['Add inside…', () => chooseNew(id)]);
  if (isGroup(a)) items.push(['Choose its activities', () => chooseActivities(id)], ['Choose its tasks', () => chooseTasks(id)]);
  items.push(['Add a note', () => openNote(null, { link: id })]);
  items.push(['Edit', () => editNode(id)]);
  items.push(['Make a copy', () => askCopyNode(id)]);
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
  pickSheet('Activities of ' + g.name, 'Tick the activities that belong to this ' + (isProject(g) ? 'project' : 'category') + '. An activity can be in several groups: ticking adds this one, unticking takes it out of this one only. Sub-activities move with their activity.', items, was, now => {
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
  const items = out.map(([t, d]) => ({ id: t.id, label: t.title, depth: d, sub: (actsOf(t).length ? 'In ' + actsOf(t).map(nodeLabel).join(' · ') : 'Belongs to nothing') + (t.timed ? ' · ⏱ timed' : '') }));
  const was = new Set(out.filter(([t]) => linked(t)).map(([t]) => t.id));
  pickSheet('Tasks of ' + g.name, 'Tick the tasks that belong to this ' + (isProject(g) ? 'project' : 'category') + '. A task can belong to several things: ticking adds this one, unticking takes it out of this one (and of what’s inside it).', items, was, now => {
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
      else if (d === 'addtask') editTask(null, { a: id }, back);
      else if (d === 'addnote') openNote(null, { link: id }, back);
      else if (d === 'note') openNote(x, null, back);
      else if (d === 'tick') tick(x);
      else if (d === 'play') toggleTaskTimer(x);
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

/* ---------- dialogs: tasks ---------- */
function editTask(id, preset, back) {
  if (!guard()) return;
  const k = id ? S.tasks.get(id) : null;
  if (id && !k) return;
  const cur = k ? { ...k } : T.task({ id: 'new', title: '', ...preset, timed: preset && 'timed' in preset ? preset.timed : !!ui.qTimed });
  const ex = new Set(); if (k) { ex.add(k.id); for (const d of T.descendants(k.id, taskKids())) ex.add(d); }
  openSheet('<h3 id="sheetTitle">' + (k ? 'Edit task' + (k.no ? ' ' + idNo(k) : '') : parentsOf(cur).length ? 'New subtask' : 'New task') + '</h3><form novalidate>' +
    '<label class="f">Task<input type="text" id="kTitle" maxlength="500" value="' + esc(cur.title === 'Untitled task' && !k ? '' : cur.title) + '" autofocus></label>' +
    '<div class="f"><span>Belongs to</span><div class="multi" id="kActs"></div></div>' +
    '<label class="chk" style="color:var(--ink);font-weight:600"><input type="checkbox" id="kTimed"' + (cur.timed ? ' checked' : '') + '> Measure time (gives the task a timer)</label>' +
    '<div class="two">' + planField('kPs', 'Planned start', cur.ps, cur.pst) + planField('kPe', 'Due', cur.pe, cur.pet) + '</div>' +
    '<div class="f"><span>Inside these tasks</span><div class="multi" id="kPars"></div></div>' +
    '<label class="f">Details<textarea id="kNote" placeholder="Anything to remember about it"></textarea></label>' +
    '<label class="chk" style="color:var(--ink);font-weight:600"><input type="checkbox" id="kDone"> It’s done</label>' +
    '<div id="kDoneBox" hidden>' + dtField('kAt', 'Finished at') + '<p class="hint" style="margin-top:-4px">Saving ticks the task' + (k && T.descendants(k.id, taskKids()).size ? ' and its subtasks' : '') + ' at this time.</p></div>' +
    '<p class="err" id="kErr" hidden></p>' +
    '<div class="btns">' + (k ? '<button type="button" class="btn warn left" id="kDel">Delete</button><button type="button" class="btn" id="kSub">Add a subtask</button><button type="button" class="btn" id="kCopy">Make a copy</button>' : '') +
    '<button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">' + (k ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    q('#kNote').value = cur.note || '';
    const acts = multiPick(q('#kActs'), actsOf(cur).filter(x => S.nodes.has(x)), nodeLabel, { title: 'What the task belongs to', types: ['activity', 'project', 'category'] }, 'Nothing (a loose task)');
    const pars = multiPick(q('#kPars'), parentsOf(cur).filter(x => S.tasks.has(x) && !ex.has(x)), x => (S.tasks.get(x) || {}).title || 'Deleted task', { title: 'Inside which tasks', types: ['task'], exclude: ex }, 'None: it’s a main task');
    planWire(sh, 'kPs', 'Planned start'); planWire(sh, 'kPe', 'Due');
    const read = () => ({ ...withParents(withActs({}, acts), pars), title: q('#kTitle').value.trim(), timed: q('#kTimed').checked,
      ps: q('#kPs').value, pe: q('#kPe').value, pst: q('#kPs').value ? q('#kPsT').dataset.hm : '', pet: q('#kPe').value ? q('#kPeT').dataset.hm : '', note: q('#kNote').value });
    let at = now();
    const showAt = () => setDT(q('#kAt'), at);
    q('#kDone').addEventListener('change', () => { q('#kDoneBox').hidden = !q('#kDone').checked; if (q('#kDone').checked) { at = now(); showAt(); } });
    q('#kAt').addEventListener('click', async () => { const v = await pickDateTime(at, 'Finished at'); if (v == null || !sh.isConnected) return; at = v; showAt(); });
    q('#kDoneBox').addEventListener('click', ev => {
      const b = ev.target.closest('.qrow button'); if (!b) return;
      if (b.dataset.qm) at += (+b.dataset.qm) * 60000; else if (b.hasAttribute('data-qnow')) at = now();
      showAt();
    });
    if (k) {
      q('#kDel').addEventListener('click', () => {
        const n = T.descendants(k.id, taskKids()).size;
        confirmSheet('Delete “' + k.title + '”?', (n ? 'Its ' + plural(n, 'subtask') + ' are deleted too. ' : '') + 'Time already tracked on it stays in your history. To mark it as done instead, tick it.',
          [{ label: 'Delete', cls: 'warn', fn: () => deleteTask(k.id) }], back);
      });
      q('#kSub').addEventListener('click', () => { const v = read(); if (v.title) putTask({ ...k, ...v }); editTask(null, { parents: [k.id], parent: k.id, acts: v.acts, a: v.a, timed: v.timed }, back); });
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

// A planned date with an optional time: the date box, and a button that adds a time with the clock.
function planField(id, label, d, hm) {
  return '<div class="f"><span id="' + id + 'l">' + label + '</span><div class="dwt"><input type="date" id="' + id + '" value="' + esc(d || '') + '" aria-labelledby="' + id + 'l">' +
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

function taskRow(t, depth, tt, hasKids, noSel, p) {
  const run = runList().find(r => r.k === t.id);
  const st = T.dueStatus(t, now());
  const meta = [];
  const ta = actsOf(t).filter(x => S.nodes.has(x)); if (ta.length) meta.push(esc(ta.map(x => path(x).join(' › ')).join(' · ')));
  if (t.ps) meta.push('starts ' + esc(T.fmtWhen(t.ps, t.pst)));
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
    (t.timed && !sel ? '<button type="button" class="play' + (run ? ' on' : '') + '" data-do="play" data-id="' + esc(t.id) + '" data-run="' + (run ? esc(run.id) : '') + '">' + (run ? '■ ' + T.fmtClock(now() - run.s) : '▶ Start') + '</button>' : '') +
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
function pickDateTime(ms, title, startTab, noSec) {
  return new Promise(resolve => {
    const d0 = new Date(ms);
    let y = d0.getFullYear(), mo = d0.getMonth(), day = d0.getDate(), h = d0.getHours(), mi = d0.getMinutes(), sec = d0.getSeconds();
    let tab = startTab || 'time', mode = 'h', kbd = !!ui.kbdTime, vy = y, vm = mo, done = false;
    const back = document.activeElement;
    const p2 = n => String(n).padStart(2, '0');
    const C = 130, R1 = 104, R2 = 66;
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
      ov.querySelector('.dtpsec').hidden = tab !== 'time' || !!noSec;
      if (tab === 'date') {
        head.innerHTML = '<div class="dtpdate">' + esc(new Date(y, mo, day).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })) + '</div>';
        body.innerHTML = calHTML();
        return;
      }
      headTime();
      const tog = '<button type="button" class="dtog" data-kbd aria-label="' + (kbd ? 'Use the clock' : 'Type the time') + '" title="' + (kbd ? 'Use the clock' : 'Type the time') + '">' + (kbd ? clockSVG : kbdSVG) + '</button>';
      if (kbd) {
        body.innerHTML = '<div class="dkbd"><label>Hour<input type="number" inputmode="numeric" min="0" max="23" class="kh" value="' + p2(h) + '"></label><span>:</span>' +
          '<label>Minute<input type="number" inputmode="numeric" min="0" max="59" class="km" value="' + p2(mi) + '"></label></div>' + tog;
        const kh = body.querySelector('.kh'), km = body.querySelector('.km');
        const rd = () => { const a = parseInt(kh.value, 10), b = parseInt(km.value, 10); if (a >= 0 && a <= 23) h = a; if (b >= 0 && b <= 59) mi = b; const hb = head.querySelectorAll('[data-mode]'); hb[0].textContent = p2(h); hb[1].textContent = p2(mi); };
        kh.addEventListener('input', rd); km.addEventListener('input', rd);
        kh.addEventListener('focus', () => kh.select()); km.addEventListener('focus', () => km.select());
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
    ov.addEventListener('click', e => {
      if (e.target === ov) return finish(null);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; vy = y; vm = mo; draw(); }
      else if (b.dataset.mon) { vm += +b.dataset.mon; if (vm < 0) { vm = 11; vy--; } else if (vm > 11) { vm = 0; vy++; } draw(); }
      else if (b.dataset.day) { y = vy; mo = vm; day = +b.dataset.day; tab = 'time'; draw(); }
      else if (b.dataset.rel != null) { const d = new Date(now() + (+b.dataset.rel) * T.DAY); y = d.getFullYear(); mo = d.getMonth(); day = d.getDate(); tab = 'time'; draw(); }
      else if (b.dataset.mode) { mode = b.dataset.mode; if (kbd) { kbd = false; ui.kbdTime = false; saveUI(); } draw(); }
      else if (b.hasAttribute('data-kbd')) { kbd = !kbd; ui.kbdTime = kbd; saveUI(); draw(); if (kbd) body.querySelector('.kh').focus(); }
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
    if (kbd && tab === 'time') ov.querySelector('.kh').focus(); else ov.querySelector('.dtpbox').focus();
  });
}

// A start or end: the date and time on a big button that opens the picker, and quick changes underneath.
const QUICK = [-30, -5, -1, 1, 5, 30];
const fmtHMS = ms => { const d = new Date(ms); return T.fmtHM(ms) + ':' + String(d.getSeconds()).padStart(2, '0'); };
const shortDate = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function dtField(id, label) {
  return '<div class="f dtf"><span id="' + id + 'l">' + label + '</span>' +
    '<button type="button" class="dtb" id="' + id + '" aria-labelledby="' + id + 'l ' + id + '"><span class="dd"></span><span class="tt"></span></button>' +
    '<div class="qrow" data-q="' + id + '">' + QUICK.map(m => '<button type="button" class="btn sm" data-qm="' + m + '" aria-label="' + Math.abs(m) + ' minute' + (Math.abs(m) > 1 ? 's' : '') + (m < 0 ? ' earlier' : ' later') + '">' + (m < 0 ? '−' : '+') + Math.abs(m) + '</button>').join('') +
    '<button type="button" class="btn sm" data-qnow>Now</button></div></div>';
}
function setDT(btn, ms) {
  btn.querySelector('.dd').textContent = shortDate(ms);
  btn.querySelector('.tt').textContent = fmtHMS(ms);
}

function editSession(id, preset) {
  if (!guard()) return;
  const r = id ? S.sessions.get(id) : null;
  if (id && !r) return;
  const n = now();
  const cur = r ? { ...r } : { a: (preset && preset.a) || null, k: null, kt: '', s: n - 30 * 60000, e: n, c: '', t: [] };
  let tags = [...(cur.t || [])];
  let s = cur.s, e = cur.e;
  openSheet('<h3 id="sheetTitle">' + (r ? 'Edit session' + (r.no ? ' ' + idNo(r) : '') : 'Add a session') + '</h3><form novalidate>' +
    '<div class="prevcard" id="sPrev" aria-live="polite"></div>' +
    '<label class="f">Activity<select id="sAct">' + nodeOptions(cur.a || '', { top: 'No activity' }) + '</select></label>' +
    (cur.k ? '<p class="hint">Task: ' + esc(cur.kt || 'a task') + '</p>' : '') +
    dtField('sS', 'Start') + dtField('sE', 'End') +
    '<div class="f">Or set the length<div class="quick">' + DURS.map(([m, l]) => '<button type="button" class="btn sm" data-dur="' + m + '">' + l + '</button>').join('') + '</div></div>' +
    '<label class="f">Comment<textarea id="sC"></textarea></label>' +
    '<div class="f">Tags<div id="sTags">' + tagPicks(tags) + '</div></div>' +
    '<p class="err" id="sErr" hidden></p>' +
    '<div class="btns">' + (r ? '<button type="button" class="btn warn left" id="sDel">Delete</button>' : '') +
    '<button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">' + (r ? 'Save' : 'Add') + '</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    q('#sC').value = cur.c || '';
    bindPicks(q('#sTags'), () => tags, v => { tags = v; });
    if (r) q('#sDel').addEventListener('click', () => confirmSheet('Delete this session?', path(r.a).join(' › ') + ', ' + hm(r.s) + ' – ' + hm(r.e) + ' on ' + dayTitle(r.s) + '.',
      [{ label: 'Delete', cls: 'warn', fn: () => Store.delSession(r.id) }]));
    const show = () => {
      setDT(q('#sS'), s); setDT(q('#sE'), e);
      const aid = q('#sAct').value, a = S.nodes.get(aid), ok = e > s;
      const name = cur.k ? (cur.kt || 'A task') : aid ? path(aid).join(' › ') : 'No activity';
      q('#sPrev').innerHTML = ico(a || { name }) + '<span class="pn"><b>' + esc(name) + '</b><small>' + fmtHMS(s) + ' – ' + fmtHMS(e) +
        (ok && T.dayStart(s) !== T.dayStart(e) ? ' (' + esc(shortDate(e)) + ')' : '') + '</small></span><span class="pd' + (ok ? '' : ' bad') + '">' + (ok ? durText(e - s) : 'End before start') + '</span>';
      if (ok) q('#sErr').hidden = true;
    };
    q('#sAct').addEventListener('change', show);
    const open = async which => {
      const v = await pickDateTime(which === 's' ? s : e, which === 's' ? 'Start' : 'End');
      if (v == null || !sh.isConnected) return;
      if (which === 's') s = v; else e = v;
      show();
    };
    q('#sS').addEventListener('click', () => open('s'));
    q('#sE').addEventListener('click', () => open('e'));
    sh.querySelector('form').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const row = b.closest('.qrow');
      if (row) {
        const w = row.dataset.q === 'sS' ? 's' : 'e';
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
      const rec = { ...cur, id: r ? r.id : T.uid('r'), a: q('#sAct').value || null, s, e, c: q('#sC').value, t: tags };
      onCloseFn = null; closeSheet();
      Store.putSession(rec);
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
    q('#xS').addEventListener('click', async () => { const x = await pickDateTime(v, 'Started at'); if (x != null && sh.isConnected) { v = x; show(); } });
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
        [{ label: 'Delete', cls: 'warn', fn: () => { for (const r of [...S.sessions.values()]) if ((r.t || []).includes(id)) Store.putSession({ ...r, t: r.t.filter(x => x !== id) }); Store.delTag(id); } }]);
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
  let cur = existing ? { ...existing } : T.note({ id: T.uid('n'), title: '', body: '', links: preset && preset.link ? [preset.link] : [], created: now(), updated: now() });
  let saved = !!existing, saveT = 0;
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
    '<div class="f"><span>Linked to</span><div class="multi" id="nLinks"></div></div>' +
    '<div class="pgprops nprops" id="nProps" data-id="' + esc(cur.id) + '"></div>' +
    '<div class="ntools" role="toolbar" aria-label="Formatting"><button type="button" class="btn sm" data-tk="li">• List</button><button type="button" class="btn sm" data-tk="ol">1. Numbered</button>' +
    '<button type="button" class="btn sm" data-tk="chk">☐ Checkbox</button><button type="button" class="btn sm" data-tk="h1">Heading</button>' +
    '<button type="button" class="btn sm" data-pic>🖼 Picture</button><input type="file" id="nPic" accept="image/*" multiple hidden></div>' +
    '<div id="nEd" data-ph="Write here. Web addresses become links, and pictures sit in the text."></div>' +
    '<div class="btns"><button type="button" class="btn warn left" id="nDel"' + (saved ? '' : ' hidden') + '>Delete</button><button type="button" class="btn" id="nCopy"' + (saved ? '' : ' hidden') + '>Make a copy</button><button type="button" class="btn pri" data-x>Done</button></div></form>', sh => {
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
    multiPick(q('#nLinks'), linksOf(cur).filter(x => S.nodes.has(x)), nodeLabel, { title: 'What the note is about', types: ['activity', 'project', 'category'] }, 'Nothing (a free note)',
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
      confirmSheet('Delete this note?', (cur.title || 'This note') + ' will be deleted.', [{ label: 'Delete', cls: 'warn', fn: () => { saved = false; Store.delNote(cur.id); } }], back);
    });
    q('#nCopy').addEventListener('click', () => { save(); if (saved) copyNote(cur.id); });
    q('#nProps').addEventListener('click', e => {
      const x = S.notes.get(cur.id); if (!x) return;
      const op = e.target.closest('[data-open]'); if (op) { e.preventDefault(); openItem(anyItem(op.dataset.open)); return; }
      if (e.target.closest('a.dburl')) return;
      const b = e.target.closest('[data-pg]'); if (!b) return;
      if (b.dataset.pg === 'cell') { if (!b.classList.contains('editing')) editCell(x, findProp('db-note', b.dataset.pid), 'db-note', b); }
      else if (b.dataset.pg === 'pmenu') propMenu('db-note', b.dataset.pid);
      else if (b.dataset.pg === 'addprop') propEditor('db-note', null);
      else if (b.dataset.pg === 'opendb') openDb('db-note');
    });
    drawNProps();
    if (!existing) q('#nTitle').focus(); else ed.focus();
  }, { noFocus: true, onClose: replaced => { if (saveT) save(); if (!replaced && back) back(); } });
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
  'db-category': ['$title', '$parents', '$week', '$total'],
  'db-project': ['$title', '$parents', '$ps', '$pe', '$started', '$week', '$total'],
  'db-activity': ['$title', '$parents', '$week', '$total', '$open'],
  'db-task': ['$title', '$done', '$acts', '$pe', '$spent'],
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
const dbIdOf = x => !x ? null : S.entries.has(x.id) ? x.db : S.nodes.has(x.id) ? (isGroup(x) ? (isProject(x) ? 'db-project' : 'db-category') : 'db-activity')
  : (S.tasks.has(x.id) || S.done.has(x.id)) ? 'db-task' : S.notes.has(x.id) ? 'db-note' : null;
const emptyView = () => T.viewDef({});
const dbDef = id => S.dbs.get(id) || (BUILTIN_DB[id] ? { id, name: BUILTIN_DB[id].name, icon: '', color: '#888888', props: [], view: emptyView(), created: 0, o: 0 } : null);
const dbName = id => BUILTIN_DB[id] ? BUILTIN_DB[id].name : S.dbs.has(id) ? S.dbs.get(id).name : 'Deleted database';
const dbOne = id => BUILTIN_DB[id] ? BUILTIN_DB[id].one : 'Entry';
const dbItems = id => BUILTIN_DB[id] ? BUILTIN_DB[id].items() : [...S.entries.values()].filter(e => e.db === id);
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

// Worked out once per change of the data: times, task counts, reverse relations.
let dbGen = 0, dbCache = null;
Store.on(() => { dbGen++; });
function dbc() {
  const n = now();
  if (dbCache && dbCache.gen === dbGen && n - dbCache.at < 30000) return dbCache;
  const ses = liveSessions();
  const c = { gen: dbGen, at: n, week: totalsOnce(ses, T.weekStart(n), n + 1), total: totalsOnce(ses, 0, n + 1), spent: taskTime(), openN: new Map(), doneN: new Map(), rev: new Map() };
  for (const t of S.tasks.values()) for (const a of actsOf(t)) c.openN.set(a, (c.openN.get(a) || 0) + 1);
  for (const t of S.done.values()) for (const a of actsOf(t)) c.doneN.set(a, (c.doneN.get(a) || 0) + 1);
  return (dbCache = c);
}

/* ---------- properties ---------- */
// Built-in properties (ids start with $) come from the item itself; most can be shown in tables, some edited.
function builtinProps(dbId) {
  const P = (id, name, type, get, edit) => ({ id, name, type, get, builtin: true, ro: !edit });
  const title = P('$title', dbId === 'db-task' || dbId === 'db-note' || !BUILTIN_DB[dbId] ? 'Title' : 'Name', 'title', x => itemName(x), true);
  if (!BUILTIN_DB[dbId]) return [title, P('$created', 'Created', 'date', x => x.created || null), P('$updated', 'Edited', 'date', x => x.updated || null)];
  if (dbId === 'db-note') return [title, P('$links', 'Linked to', 'nodes', x => linksOf(x).filter(y => S.nodes.has(y)), true),
    P('$updated', 'Edited', 'date', x => x.updated || null), P('$created', 'Created', 'date', x => x.created || null)];
  if (dbId === 'db-task') return [title,
    P('$done', 'Done', 'check', x => S.done.has(x.id), true),
    P('$acts', 'Belongs to', 'nodes', x => actsOf(x).filter(y => S.nodes.has(y)), true),
    P('$tparents', 'Inside', 'tasks', x => parentsOf(x).filter(y => S.tasks.has(y) || S.done.has(y)), true),
    P('$ps', 'Planned start', 'date', x => x.ps ? x.ps + (x.pst ? 'T' + x.pst : '') : null, true),
    P('$pe', 'Due', 'date', x => x.pe ? x.pe + (x.pet ? 'T' + x.pet : '') : null, true),
    P('$timed', 'Measure time', 'check', x => !!x.timed, true),
    P('$spent', 'Time spent', 'dur', x => dbc().spent.get(x.id) || 0),
    P('$doneat', 'Done on', 'date', x => x.done || null),
    P('$no', 'ID', 'number', x => x.no || null),
    P('$created', 'Added', 'date', x => x.created > 1e12 ? x.created : null)];
  const l = [title, P('$parents', 'Inside', 'nodes', x => parentsOf(x).filter(y => S.nodes.has(y)), true)];
  if (dbId !== 'db-category') l.push(P('$ps', 'Planned start', 'date', x => x.ps || null, true), P('$pe', 'Planned end', 'date', x => x.pe || null, true));
  if (dbId === 'db-project') l.push(P('$started', 'Started', 'date', x => x.started || null), P('$finished', 'Finished', 'date', x => x.finished || null));
  l.push(P('$week', 'This week', 'dur', x => dbc().week.get(x.id) || 0), P('$total', 'Time in all', 'dur', x => dbc().total.get(x.id) || 0),
    P('$open', 'Open tasks', 'number', x => dbc().openN.get(x.id) || 0), P('$tdone', 'Tasks done', 'number', x => dbc().doneN.get(x.id) || 0),
    P('$no', 'ID', 'number', x => x.no || null), P('$created', 'Added', 'date', x => x.created > 1e12 ? x.created : null));
  return l;
}
const customProps = dbId => (S.dbs.get(dbId) || { props: [] }).props;
const allProps = dbId => [...builtinProps(dbId), ...customProps(dbId)];
const findProp = (dbId, pid) => allProps(dbId).find(p => p.id === pid) || null;
const PT_NAMES = { text: 'Text', number: 'Number', select: 'Select', multi: 'Multi-select', date: 'Date', check: 'Checkbox', url: 'Web link', relation: 'Relation', rollup: 'Rollup', formula: 'Formula' };
const PT_ICON = { title: 'Aa', text: '≡', number: '#', select: '◉', multi: '☰', date: '▦', check: '☑', url: '🔗', relation: '↗', rollup: 'Σ', formula: 'ƒ', dur: '⏱', nodes: '↗', tasks: '↗' };
const ROLL_NAMES = { count: 'Count all', values: 'Count values', unique: 'Count unique values', sum: 'Sum', avg: 'Average', min: 'Smallest', max: 'Largest', list: 'Show the values', checked: 'Count checked', pct: 'Percent checked', earliest: 'Earliest date', latest: 'Latest date' };
const NUM_NAMES = { plain: 'Number', int: 'Whole number', 1: '1 decimal', 2: '2 decimals', pct: 'Percent' };

const dateMsOf = v => {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return T.atHM(s.slice(0, 10), s.slice(11));
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return T.atHM(s, '');
  return NaN;
};
function fmtDateVal(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return T.fmtDate(T.dayKey(v));
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return T.fmtWhen(s.slice(0, 10), s.slice(11));
  return T.fmtDate(s.slice(0, 10));
}
function fmtNum(v, fmt) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  if (!Number.isFinite(n)) return '';
  if (fmt === 'int') return Math.round(n).toLocaleString();
  if (fmt === '1' || fmt === '2') return n.toLocaleString(undefined, { minimumFractionDigits: +fmt, maximumFractionDigits: +fmt });
  if (fmt === 'pct') return n.toLocaleString(undefined, { maximumFractionDigits: 2 }) + '%';
  return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}
const safeUrl = v => { const s = String(v || '').trim(); if (/^(https?:|mailto:)/i.test(s)) return s; return /^[\w.-]+\.[a-z]{2,}/i.test(s) ? 'https://' + s : ''; };
const shortUrl = v => String(v || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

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
  if (p.type === 'relation') return relIds(x, p);
  if (p.type === 'rollup') return rollup(x, p, dbId, seen);
  if (p.type === 'formula') return formula(x, p, dbId, seen);
  const v = (x.props || {})[p.id];
  return v === undefined ? null : v;
}
const isTyped = v => v && typeof v === 'object' && !Array.isArray(v) && 'rt' in v;
function rollup(x, p, dbId, seen) {
  const rel = customProps(dbId).find(q => q.id === p.rel && q.type === 'relation');
  if (!rel) return { rt: 'err', v: 'Choose a relation for this rollup' };
  const ids = relIds(x, rel), tdb = rel.target, tp = findProp(tdb, p.of) || findProp(tdb, '$title');
  if (!tp) return { rt: 'err', v: 'The property it rolls up was deleted' };
  if (p.fn === 'count') return { rt: 'number', v: ids.length };
  const raw = ids.map(id => pval(anyItem(id), tp, tdb, seen));
  const vals = raw.map(v => isTyped(v) ? (v.v instanceof Date ? v.v.getTime() : v.v) : v);
  const full = vals.filter(v => !(v == null || v === '' || (Array.isArray(v) && !v.length)));
  if (p.fn === 'values') return { rt: 'number', v: full.length };
  if (p.fn === 'unique') return { rt: 'number', v: new Set(full.map(v => JSON.stringify(v))).size };
  if (p.fn === 'checked') return { rt: 'number', v: vals.filter(v => v === true).length };
  if (p.fn === 'pct') return { rt: 'pct', v: ids.length ? vals.filter(v => v === true).length / ids.length * 100 : 0 };
  if (p.fn === 'earliest' || p.fn === 'latest') { const ms = full.map(dateMsOf).filter(Number.isFinite); return { rt: 'date', v: ms.length ? (p.fn === 'earliest' ? Math.min(...ms) : Math.max(...ms)) : null }; }
  if (['sum', 'avg', 'min', 'max'].includes(p.fn)) {
    const nums = full.map(v => typeof v === 'number' ? v : parseFloat(v)).filter(Number.isFinite);
    const rt = tp.type === 'dur' || (isTyped(raw[0]) && raw[0].rt === 'dur') ? 'dur' : 'number';
    if (!nums.length) return { rt, v: p.fn === 'sum' ? 0 : null };
    const s = nums.reduce((a, b) => a + b, 0);
    return { rt, v: p.fn === 'sum' ? s : p.fn === 'avg' ? s / nums.length : p.fn === 'min' ? Math.min(...nums) : Math.max(...nums), fmt: tp.fmt };
  }
  return { rt: 'list', v: ids.map((id, i) => valText(anyItem(id), tp, tdb, raw[i])).filter(Boolean) };
}
const fAst = new Map();
function formula(x, p, dbId, seen) {
  seen = seen || new Set();
  const key = x.id + '|' + p.id;
  if (seen.has(key)) return { rt: 'err', v: 'This formula uses itself' };
  let a = fAst.get(p.expr);
  if (!a) { try { a = { ok: T.parseFormula(p.expr) }; } catch (e) { a = { err: e.message }; } if (fAst.size > 500) fAst.clear(); fAst.set(p.expr, a); }
  if (a.err) return { rt: 'err', v: a.err };
  seen.add(key);
  try {
    const props = allProps(dbId);
    const v = T.evalFormula(a.ok, { now, prop: name => {
      const nm = String(name).trim().toLowerCase(), q = props.find(y => y.name.toLowerCase() === nm);
      if (!q) throw new Error('There is no property called “' + name + '”.');
      return toF(x, q, dbId, seen);
    } });
    return { rt: 'f', v };
  } catch (e) { return { rt: 'err', v: e.message }; } finally { seen.delete(key); }
}
// a value as formulas see it: text, a number (time in hours), true/false, a date, or a list
function toF(x, q, dbId, seen) {
  const v = pval(x, q, dbId, seen);
  if (isTyped(v)) { if (v.rt === 'err') throw new Error('“' + q.name + '”: ' + v.v); if (v.rt === 'dur') return v.v == null ? null : v.v / 3600000; if (v.rt === 'date') return v.v == null ? null : new Date(v.v); return v.v; }
  if (v == null || v === '') return null;
  switch (q.type) {
    case 'number': return typeof v === 'number' ? v : parseFloat(v);
    case 'dur': return v / 3600000;
    case 'check': return !!v;
    case 'date': { const ms = dateMsOf(v); return Number.isFinite(ms) ? new Date(ms) : null; }
    case 'select': { const o = (q.options || []).find(o => o.id === v); return o ? o.name : null; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => ((q.options || []).find(o => o.id === id) || {}).name).filter(Boolean);
    case 'relation': case 'nodes': case 'tasks': return (v || []).map(id => itemName(anyItem(id)));
    default: return String(v);
  }
}
// plain text of a value (CSV, lists, sorting)
function valText(x, p, dbId, v) {
  if (v === undefined) v = pval(x, p, dbId);
  if (isTyped(v)) {
    if (v.rt === 'err') return '';
    if (v.rt === 'dur') return v.v ? T.fmtDur(v.v) : '';
    if (v.rt === 'date') return v.v ? fmtDateVal(v.v) : '';
    if (v.rt === 'pct') return fmtNum(v.v, '1') + '%';
    if (v.rt === 'number') return v.v == null ? '' : fmtNum(v.v, v.fmt || 'plain');
    if (v.rt === 'list') return v.v.join(', ');
    return T.fText(v.v);
  }
  if (v == null || v === '') return '';
  switch (p.type) {
    case 'number': return fmtNum(v, p.fmt);
    case 'dur': return v ? T.fmtDur(v) : '';
    case 'date': return fmtDateVal(v);
    case 'check': return v ? 'Yes' : '';
    case 'select': { const o = (p.options || []).find(o => o.id === v); return o ? o.name : ''; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => ((p.options || []).find(o => o.id === id) || {}).name).filter(Boolean).join(', ');
    case 'relation': case 'nodes': case 'tasks': return (v || []).map(id => itemName(anyItem(id))).join(', ');
    default: return String(v);
  }
}
const pill = o => '<span class="opt o-' + o.color + '">' + esc(o.name) + '</span>';
function typedHTML(v) {
  if (!isTyped(v)) return '';
  if (v.rt === 'err') return '<span class="dberr" title="' + esc(v.v) + '">⚠ ' + esc(v.v) + '</span>';
  if (v.rt === 'f') {
    const r = v.v;
    if (typeof r === 'boolean') return '<span class="dbck' + (r ? ' on' : '') + '" role="img" aria-label="' + (r ? 'Yes' : 'No') + '">' + (r ? checkSVG : '') + '</span>';
    if (r instanceof Date) return esc(T.fText(r));
    if (typeof r === 'number') return Number.isFinite(r) ? esc(fmtNum(r, 'plain')) : '';
    return esc(T.fText(r));
  }
  return esc(valText(null, { type: 'x' }, null, v));
}
function cellHTML(x, p, dbId) {
  const v = pval(x, p, dbId);
  switch (p.type) {
    case 'title': return '<span class="dbt">' + itemIco(x, true) + '<span class="dbtn">' + esc(itemName(x)) + '</span></span>';
    case 'text': return v ? '<span class="dbtxt">' + esc(v) + '</span>' : '';
    case 'url': { const u = safeUrl(v); return v ? (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" class="dburl">' + esc(shortUrl(v)) + '</a>' : esc(v)) : ''; }
    case 'number': return v == null || v === '' ? '' : esc(fmtNum(v, p.fmt));
    case 'select': { const o = (p.options || []).find(o => o.id === v); return o ? pill(o) : ''; }
    case 'multi': return (Array.isArray(v) ? v : []).map(id => (p.options || []).find(o => o.id === id)).filter(Boolean).map(pill).join('');
    case 'date': return v ? esc(fmtDateVal(v)) : '';
    case 'check': return '<span class="dbck' + (v ? ' on' : '') + '" role="img" aria-label="' + (v ? 'Yes' : 'No') + '">' + (v ? checkSVG : '') + '</span>';
    case 'dur': return v ? esc(T.fmtDur(v)) : '';
    case 'relation': case 'nodes': case 'tasks': return (v || []).map(id => { const y = anyItem(id); return y ? '<button type="button" class="dbrel" data-open="' + esc(id) + '">' + itemIco(y, true) + '<span>' + esc(itemName(y)) + '</span></button>' : ''; }).join('');
    case 'rollup': case 'formula': return typedHTML(v);
  }
  return '';
}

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
function openItem(x) {
  if (!x) return;
  if (S.notes.has(x.id)) openNote(x.id); else openPage(x.id);
}
// a box to type a text, a number or a web address, right where the value is
function inlineInput(el, value, kind, save) {
  if (!el || el.querySelector('.dbin')) return;
  const inp = document.createElement(kind === 'text' ? 'textarea' : 'input');
  inp.className = 'dbin';
  if (kind === 'number') { inp.type = 'text'; inp.inputMode = 'decimal'; } else if (kind === 'url') { inp.type = 'url'; inp.inputMode = 'url'; }
  if (kind === 'text') inp.rows = 1;
  inp.value = value == null ? '' : String(value);
  el.classList.add('editing'); el.innerHTML = ''; el.append(inp);
  inp.focus(); try { inp.select(); } catch (e) { /* ignore */ }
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
    if (e.key === 'Enter' && !(kind === 'text' && e.shiftKey)) { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  inp.addEventListener('blur', () => finish(true));
  if (kind === 'text') { const fit = () => { inp.style.height = 'auto'; inp.style.height = inp.scrollHeight + 'px'; }; inp.addEventListener('input', fit); fit(); }
}
// a date, with a time if you want one
function dateSheet(title, v, withTime, save) {
  const s = typeof v === 'number' ? T.dayKey(v) : String(v || '');
  const d = s.slice(0, 10), hm = s.length > 10 ? s.slice(11, 16) : '';
  openSheet('<h3 id="sheetTitle">' + esc(title) + '</h3><form>' + (withTime ? planField('dsD', 'Date', d, hm) : '<label class="f">Date<input type="date" id="dsD" value="' + esc(d) + '"></label>') +
    '<div class="btns"><button type="button" class="btn warn left" id="dsClear">Clear</button><button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    if (withTime) planWire(sh, 'dsD', 'Date');
    sh.querySelector('#dsClear').addEventListener('click', () => { closeSheet(); save(null); });
    sh.querySelector('form').addEventListener('submit', e => {
      e.preventDefault();
      const dv = sh.querySelector('#dsD').value, t = withTime ? sh.querySelector('#dsDT').dataset.hm : '';
      closeSheet(); save(dv ? dv + (t ? 'T' + t : '') : null);
    });
  });
}
function editCell(x, p, dbId, el) {
  x = anyItem(x && x.id); if (!x || !p || !guard()) return;
  if (p.type === 'title') { openItem(x); return; }
  if (p.builtin) {
    if (p.ro) return;
    if (p.id === '$done') { if (S.tasks.has(x.id)) tick(x.id); else { untick(x.id); toast('Back in your open tasks.'); } return; }
    if (p.id === '$timed') { putAny(x, { timed: !x.timed }); return; }
    if (p.id === '$parents') {
      const ex = new Set([x.id, ...T.descendants(x.id, kidsMap())]), values = parentsOf(x).filter(y => S.nodes.has(y) && !ex.has(y));
      openPicker({ title: 'Where it goes', types: isGroup(x) ? ['category', 'project'] : ['category', 'project', 'activity'], exclude: ex, values, back: () => render(), onChange: () => putAny(x, withParents(anyItem(x.id), values)) });
      return;
    }
    if (p.id === '$acts' || p.id === '$links') {
      const links = p.id === '$links', values = (links ? linksOf(x) : actsOf(x)).filter(y => S.nodes.has(y));
      openPicker({ title: links ? 'What the note is about' : 'What the task belongs to', types: ['activity', 'project', 'category'], values, back: () => render(),
        onChange: () => { const y = anyItem(x.id); putAny(y, links ? withLinks(y, values) : withActs(y, values)); } });
      return;
    }
    if (p.id === '$tparents') {
      const ex = new Set([x.id, ...T.descendants(x.id, taskKids())]), values = parentsOf(x).filter(y => S.tasks.has(y) && !ex.has(y));
      openPicker({ title: 'Inside which tasks', types: ['task'], exclude: ex, values, back: () => render(), onChange: () => putAny(x, withParents(anyItem(x.id), values)) });
      return;
    }
    if (p.id === '$ps' || p.id === '$pe') {
      const task = S.tasks.has(x.id) || S.done.has(x.id), k = p.id.slice(1);
      dateSheet(p.name, task ? (x[k] ? x[k] + (x[k + 't'] ? 'T' + x[k + 't'] : '') : '') : x[k], task, v => {
        const y = anyItem(x.id), d = v ? v.slice(0, 10) : '', t = v && v.length > 10 ? v.slice(11, 16) : '';
        const other = k === 'ps' ? y.pe : y.ps;
        if (d && other && (k === 'ps' ? other < d : d < other)) { toast(k === 'ps' ? 'The start would be after the end.' : 'The end would be before the start.'); return; }
        putAny(y, task ? { [k]: d, [k + 't']: t } : { [k]: d });
      });
    }
    return;
  }
  const v = pval(x, p, dbId);
  switch (p.type) {
    case 'text': case 'url': case 'number': inlineInput(el, v, p.type, nv => setProp(x, p.id, nv)); return;
    case 'check': setProp(x, p.id, !v); return;
    case 'date': dateSheet(p.name, v, true, nv => setProp(x, p.id, nv)); return;
    case 'select': case 'multi': optionPicker(dbId, p.id, x); return;
    case 'relation': relPicker(dbId, p, x); return;
  }
}

/* ---------- choosing options (select, multi-select) ---------- */
const NEXT_COLOR = n => T.OPT_COLORS[(n + 2) % T.OPT_COLORS.length];
function saveProp(dbId, def) {
  const d = dbDef(dbId); if (!d) return;
  const has = d.props.some(q => q.id === def.id);
  saveDb(dbId, { props: has ? d.props.map(q => q.id === def.id ? def : q) : [...d.props, def] });
}
function optionPicker(dbId, pid, x) {
  const P = () => customProps(dbId).find(q => q.id === pid);
  if (!P()) return;
  const multi = P().type === 'multi';
  let q = '', editing = null;
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  ov.innerHTML = '<div class="pkbox pkopt" role="dialog" aria-modal="true" aria-label="' + esc(P().name) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(P().name) + '</h3><button type="button" class="pkx" data-k="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search or create an option" aria-label="Search or create an option"></label>' +
    '<div class="pkl"></div><div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-k="done">Done</button></div></div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  const cur = () => { const v = pval(anyItem(x.id), P(), dbId); return multi ? (Array.isArray(v) ? v : []) : v ? [v] : []; };
  const draw = () => {
    const p = P(); if (!p) { close(); return; }
    const sel = cur(), nq = pkNorm(q);
    const opts = (p.options || []).filter(o => !nq || pkNorm(o.name).includes(nq));
    let h = opts.map(o => editing === o.id
      ? '<div class="pkrow pkedit" data-o="' + esc(o.id) + '"><input class="dbin" value="' + esc(o.name) + '" aria-label="Option name"><div class="optcols" role="group" aria-label="Colour">' +
        T.OPT_COLORS.map(c => '<button type="button" class="opt o-' + c + (c === o.color ? ' on' : '') + '" data-c="' + c + '" aria-label="' + c + '" aria-pressed="' + (c === o.color) + '"></button>').join('') +
        '</div><div class="optbtns"><button type="button" class="btn sm warn" data-k="odel">Delete</button><button type="button" class="btn sm pri" data-k="osave">Save</button></div></div>'
      : '<div class="pkrow' + (sel.includes(o.id) ? ' on' : '') + '" data-o="' + esc(o.id) + '"><button type="button" class="pkck" data-k="tog" aria-pressed="' + sel.includes(o.id) + '" aria-label="Choose ' + esc(o.name) + '">' + checkSVG + '</button>' +
        '<button type="button" class="pkmain" data-k="tog">' + pill(o) + '</button><button type="button" class="pkgo" data-k="oedit" aria-label="Edit ' + esc(o.name) + '">' + dotsSVG + '</button></div>').join('');
    if (q.trim() && !(p.options || []).some(o => o.name.toLowerCase() === q.trim().toLowerCase())) h += '<div class="pkrow"><button type="button" class="pkmain pkcreate" data-k="create">' + plusSVG + ' Create <span class="opt o-' + NEXT_COLOR((p.options || []).length) + '">' + esc(q.trim()) + '</span></button></div>';
    if (!h) h = '<p class="pkempty">No options yet. Type a name to create one.</p>';
    list.innerHTML = h;
    ov.querySelector('.pkchosen').innerHTML = sel.length ? '<div class="pkchips">' + sel.map(id => (p.options || []).find(o => o.id === id)).filter(Boolean).map(pill).join('') + '</div>' : '<span class="pkcount none">Nothing chosen</span>';
    const ed = list.querySelector('.pkedit .dbin'); if (ed && document.activeElement !== ed) ed.focus();
  };
  const choose = id => {
    const s = cur();
    if (multi) setProp(x, pid, s.includes(id) ? s.filter(i => i !== id) : [...s, id]);
    else { setProp(x, pid, s[0] === id ? null : id); close(); return; }
    draw();
  };
  const close = () => { document.removeEventListener('keydown', onKey, true); ov.remove(); render(); };
  function onKey(e) {
    if (!ov.isConnected) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (editing) { editing = null; draw(); } else if (q) { q = ''; input.value = ''; draw(); } else close(); }
    else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); const p = P(), m = (p.options || []).find(o => o.name.toLowerCase() === q.trim().toLowerCase()); if (m) choose(m.id); else if (q.trim()) list.querySelector('[data-k=create]').click(); }
  }
  document.addEventListener('keydown', onKey, true);
  ov.addEventListener('click', e => {
    if (e.target === ov) { close(); return; }
    const b = e.target.closest('[data-k],[data-c]'); if (!b) return;
    const row = b.closest('[data-o]'), oid = row && row.dataset.o, p = P();
    if (b.dataset.c && row) { const o = (p.options || []).find(o => o.id === oid); if (o) { saveProp(dbId, { ...p, options: p.options.map(y => y.id === oid ? { ...y, color: b.dataset.c } : y) }); setTimeout(draw, 0); } return; }
    const k = b.dataset.k;
    if (k === 'done') close();
    else if (k === 'tog' && oid) choose(oid);
    else if (k === 'oedit') { editing = oid; draw(); }
    else if (k === 'osave' && row) { const nm = row.querySelector('.dbin').value.trim(); if (nm) saveProp(dbId, { ...p, options: p.options.map(y => y.id === oid ? { ...y, name: nm } : y) }); editing = null; setTimeout(draw, 0); }
    else if (k === 'odel' && row) { saveProp(dbId, { ...p, options: p.options.filter(y => y.id !== oid) }); editing = null; setTimeout(draw, 0); }
    else if (k === 'create') {
      const nm = q.trim(); if (!nm) return;
      const o = { id: T.uid('o'), name: nm, color: NEXT_COLOR((p.options || []).length) };
      saveProp(dbId, { ...p, options: [...(p.options || []), o] });
      q = ''; input.value = '';
      setTimeout(() => choose(o.id), 0);
    }
  });
  ov.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.pkedit .dbin')) { e.preventDefault(); e.target.closest('.pkedit').querySelector('[data-k=osave]').click(); } });
  input.addEventListener('input', () => { q = input.value; draw(); });
  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus(); else ov.querySelector('.pkbox').focus();
}

/* ---------- choosing related entries ---------- */
function relPicker(dbId, p, x) {
  const tdb = p.target;
  if (!tdb || !(BUILTIN_DB[tdb] || S.dbs.has(tdb))) { toast('The database this relation points to was deleted.'); return; }
  const values = relIds(x, p);
  const changed = () => setRel(anyItem(x.id) || x, p, values);
  const types = { 'db-category': ['category'], 'db-project': ['project'], 'db-activity': ['activity'], 'db-task': ['task'] }[tdb];
  if (types) { openPicker({ title: p.name, types, values, back: () => render(), onChange: changed }); return; }
  listPicker({ title: p.name, values, onChange: changed, back: () => render(),
    items: () => dbItems(tdb).map(y => ({ id: y.id, name: itemName(y), ico: itemIco(y, true) })).sort((a, b) => a.name.localeCompare(b.name)),
    create: S.dbs.has(tdb) ? nm => { const e = newEntry(tdb, nm); return e.id; } : null, createLabel: 'New entry in ' + dbName(tdb) });
}
// a searchable list to choose several things from (entries of a database, notes)
function listPicker(o) {
  let q = '';
  const ov = document.createElement('div');
  ov.className = 'dtp pkov';
  ov.innerHTML = '<div class="pkbox" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '" tabindex="-1">' +
    '<div class="pkhead"><h3>' + esc(o.title) + '</h3><button type="button" class="pkx" data-k="done" aria-label="Close">×</button></div>' +
    '<label class="findbox pkfind"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="Search" aria-label="Search"></label>' +
    '<div class="pkl"></div><div class="pktray"><div class="pkchosen"></div><button type="button" class="btn pri" data-k="done">Done</button></div></div>';
  document.body.append(ov);
  const list = ov.querySelector('.pkl'), input = ov.querySelector('input');
  let items = [];
  const draw = () => {
    items = o.items();
    const nq = pkNorm(q), shown = items.filter(it => !nq || pkNorm(it.name).includes(nq));
    let h = shown.map(it => { const on = o.values.includes(it.id); return '<div class="pkrow' + (on ? ' on' : '') + '" data-v="' + esc(it.id) + '"><button type="button" class="pkck" data-k="tog" aria-pressed="' + on + '" aria-label="Choose ' + esc(it.name) + '">' + checkSVG + '</button>' +
      '<button type="button" class="pkmain" data-k="tog" aria-pressed="' + on + '">' + it.ico + '<span class="pknm"><span class="pkn">' + esc(it.name) + '</span></span></button></div>'; }).join('');
    if (o.create && q.trim()) h += '<div class="pkrow"><button type="button" class="pkmain pkcreate" data-k="create">' + plusSVG + ' ' + esc(o.createLabel) + ': “' + esc(q.trim()) + '”</button></div>';
    list.innerHTML = h || '<p class="pkempty">' + (items.length ? 'Nothing called “' + esc(q) + '”.' : 'Nothing here yet.' + (o.create ? ' Type a name to add one.' : '')) + '</p>';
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
    else if (k === 'tog' && row) { const id = row.dataset.v, i = o.values.indexOf(id); if (i >= 0) o.values.splice(i, 1); else o.values.push(id); o.onChange(); draw(); }
    else if (k === 'create') { const id = o.create(q.trim()); q = ''; input.value = ''; if (id) { o.values.push(id); o.onChange(); } setTimeout(draw, 0); }
  });
  input.addEventListener('input', () => { q = input.value; draw(); });
  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus(); else ov.querySelector('.pkbox').focus();
}

/* ---------- making and changing properties ---------- */
function propEditor(dbId, pid, after) {
  if (!guard()) return;
  const d = dbDef(dbId); if (!d) return;
  const old = pid ? d.props.find(q => q.id === pid) : null;
  const p = old ? JSON.parse(JSON.stringify(old)) : { id: T.uid('p'), name: '', type: 'text', options: [] };
  const dbOpts = sel => allDbIds().map(id => '<option value="' + esc(id) + '"' + (id === sel ? ' selected' : '') + '>' + esc(dbName(id)) + '</option>').join('');
  const relProps = () => customProps(dbId).filter(q => q.type === 'relation');
  const area = () => {
    if (p.type === 'number') return '<label class="f">Shown as<select id="peFmt">' + Object.entries(NUM_NAMES).map(([k, v]) => '<option value="' + k + '"' + ((p.fmt || 'plain') === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>';
    if (p.type === 'select' || p.type === 'multi') return '<div class="f"><span>Options</span><div id="peOpts" class="peopts">' + (p.options || []).map((o, i) =>
      '<div class="peopt" data-i="' + i + '"><input value="' + esc(o.name) + '" aria-label="Option name" data-on="' + i + '"><select data-oc="' + i + '" aria-label="Colour">' + T.OPT_COLORS.map(c => '<option value="' + c + '"' + (c === o.color ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      '<span class="opt o-' + o.color + '">' + esc(o.name || '…') + '</span><button type="button" class="dwtx" data-od="' + i + '" aria-label="Delete this option">×</button></div>').join('') +
      '</div><button type="button" class="btn sm" id="peAddOpt">' + plusSVG + ' Add an option</button></div>';
    if (p.type === 'relation') {
      if (old) return '<p class="hint">Related to <b>' + esc(dbName(p.target)) + '</b>' + (p.pair ? ', and shown there too' : '') + '.</p>';
      const t = p.target || 'db-activity';
      return '<label class="f">Related to<select id="peTarget">' + dbOpts(t) + '</select></label>' +
        '<label class="chk"><input type="checkbox" id="peTwo"' + (p.two ? ' checked' : '') + '> Show it on <span id="peTwoName">' + esc(dbName(t)) + '</span> too</label>' +
        '<label class="f" id="peRevF"' + (p.two ? '' : ' hidden') + '>Its name there<input id="peRev" value="' + esc(p.revName || d.name) + '"></label>';
    }
    if (p.type === 'rollup') {
      const rels = relProps();
      if (!rels.length) return '<p class="hint">A rollup gathers values through a relation. Add a relation property first.</p>';
      const rel = rels.find(q => q.id === p.rel) || rels[0]; p.rel = rel.id;
      const tps = allProps(rel.target).filter(q => q.id !== p.id);
      return '<label class="f">Through the relation<select id="peRel">' + rels.map(q => '<option value="' + esc(q.id) + '"' + (q.id === p.rel ? ' selected' : '') + '>' + esc(q.name) + ' (' + esc(dbName(q.target)) + ')</option>').join('') + '</select></label>' +
        '<label class="f">Property<select id="peOf">' + tps.map(q => '<option value="' + esc(q.id) + '"' + (q.id === p.of ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select></label>' +
        '<label class="f">Calculate<select id="peFn">' + Object.entries(ROLL_NAMES).map(([k, v]) => '<option value="' + k + '"' + ((p.fn || 'count') === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>';
    }
    if (p.type === 'formula') {
      return '<label class="f">Formula<textarea id="peExpr" rows="3" spellcheck="false" placeholder=\'e.g. round(prop("Read") / prop("Pages") * 100)\'>' + esc(p.expr || '') + '</textarea></label>' +
        '<div class="pechips" aria-label="Properties you can use">' + allProps(dbId).filter(q => q.id !== p.id).map(q => '<button type="button" class="btn sm" data-ins="' + esc(q.name) + '">' + esc(q.name) + '</button>').join('') + '</div>' +
        '<p class="pepre" id="pePre"></p>' +
        '<details class="pehelp"><summary>What you can write</summary><p>Use <code>prop("Name")</code> for a property. Numbers, <code>"text"</code>, <code>true</code>/<code>false</code>; signs <code>+ - * / % ^</code>, comparisons <code>== != &lt; &gt; &lt;= &gt;=</code>, <code>and</code> <code>or</code> <code>not</code>.</p>' +
        '<p>Functions: <code>if(test, yes, no)</code>, <code>ifs(…)</code>, <code>empty(x)</code>, <code>concat(…)</code>, <code>join(list, ", ")</code>, <code>length(x)</code>, <code>contains(x, y)</code>, <code>lower</code>, <code>upper</code>, <code>replace(text, a, b)</code>, <code>round(x, digits)</code>, <code>floor</code>, <code>ceil</code>, <code>abs</code>, <code>sum(…)</code>, <code>mean(…)</code>, <code>min</code>, <code>max</code>, <code>toNumber(x)</code>, <code>now()</code>, <code>today()</code>, <code>dateAdd(date, 3, "days")</code>, <code>dateBetween(a, b, "days")</code>, <code>formatDate(date, "DD/MM/YYYY")</code>, <code>year</code>, <code>month</code>, <code>day</code>.</p>' +
        '<p>Times (This week, Time in all, Time spent) count in hours.</p></details>';
    }
    return '';
  };
  const typeLocked = old && old.type === 'relation';
  openSheet('<h3 id="sheetTitle">' + (old ? 'Edit the property' : 'New property') + ' <small class="hint">' + esc(dbName(dbId)) + '</small></h3><form id="peForm">' +
    '<label class="f">Name<input id="peName" value="' + esc(p.name) + '" maxlength="100" required placeholder="e.g. Genre, Pages, Rating"></label>' +
    '<label class="f">Type<select id="peType"' + (typeLocked ? ' disabled' : '') + '>' + Object.entries(PT_NAMES).map(([k, v]) => '<option value="' + k + '"' + (p.type === k ? ' selected' : '') + '>' + PT_ICON[k] + '  ' + v + '</option>').join('') + '</select></label>' +
    '<div id="peArea"></div>' +
    '<label class="chk"><input type="checkbox" id="peShow"' + (p.hide ? '' : ' checked') + '> Show it on pages</label>' +
    '<p class="err" id="peErr" hidden></p>' +
    '<div class="btns">' + (old ? '<button type="button" class="btn warn left" id="peDel">Delete</button>' : '') + '<button type="button" class="btn" data-x>Cancel</button><button class="btn pri">Save</button></div></form>', sh => {
    const q = s => sh.querySelector(s);
    const readArea = () => {
      if (q('#peFmt')) p.fmt = q('#peFmt').value;
      if (q('#peTarget')) { p.target = q('#peTarget').value; p.two = q('#peTwo').checked; p.revName = q('#peRev').value; }
      if (q('#peRel')) { p.rel = q('#peRel').value; p.of = q('#peOf') ? q('#peOf').value : p.of; p.fn = q('#peFn').value; }
      if (q('#peExpr')) p.expr = q('#peExpr').value;
    };
    const preview = () => {
      const el = q('#pePre'); if (!el) return;
      const first = dbItems(dbId)[0];
      if (!first) { el.textContent = ''; return; }
      const r = formula(first, { ...p, expr: q('#peExpr').value }, dbId);
      el.innerHTML = r.rt === 'err' ? '<span class="dberr">⚠ ' + esc(r.v) + '</span>' : 'With “' + esc(itemName(first)) + '”: <b>' + typedHTML(r) + '</b>';
    };
    const drawArea = () => {
      q('#peArea').innerHTML = area();
      if (q('#peExpr')) { q('#peExpr').addEventListener('input', preview); preview(); }
    };
    drawArea();
    q('#peType').addEventListener('change', e => { readArea(); p.type = e.target.value; if ((p.type === 'select' || p.type === 'multi') && !p.options) p.options = []; drawArea(); });
    sh.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'peTarget') { readArea(); q('#peTwoName').textContent = dbName(t.value); }
      else if (t.id === 'peTwo') q('#peRevF').hidden = !t.checked;
      else if (t.id === 'peRel') { readArea(); p.of = '$title'; drawArea(); }
      else if (t.dataset.oc != null) { p.options[+t.dataset.oc].color = t.value; drawArea(); }
    });
    sh.addEventListener('input', e => { const t = e.target; if (t.dataset.on != null) { p.options[+t.dataset.on].name = t.value; const pl = t.parentNode.querySelector('.opt'); if (pl) pl.textContent = t.value || '…'; } });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#peAddOpt,[data-od],[data-ins],#peDel'); if (!b) return;
      if (b.id === 'peAddOpt') { readArea(); p.options = [...(p.options || []), { id: T.uid('o'), name: '', color: NEXT_COLOR((p.options || []).length) }]; drawArea(); const ins = sh.querySelectorAll('#peOpts input'); if (ins.length) ins[ins.length - 1].focus(); }
      else if (b.dataset.od != null) { p.options.splice(+b.dataset.od, 1); drawArea(); }
      else if (b.dataset.ins != null) { const ta = q('#peExpr'); const ins = 'prop("' + b.dataset.ins + '")'; const s0 = ta.selectionStart ?? ta.value.length; ta.value = ta.value.slice(0, s0) + ins + ta.value.slice(ta.selectionEnd ?? s0); ta.focus(); ta.selectionStart = ta.selectionEnd = s0 + ins.length; preview(); }
      else if (b.id === 'peDel') { onCloseFn = null; closeSheet(); deleteProp(dbId, old.id); }
    });
    q('#peForm').addEventListener('submit', e => {
      e.preventDefault(); readArea();
      const err = m => { q('#peErr').textContent = m; q('#peErr').hidden = false; };
      p.name = q('#peName').value.trim();
      if (!p.name) return err('Give the property a name.');
      if (allProps(dbId).some(y => y.id !== p.id && y.name.toLowerCase() === p.name.toLowerCase())) return err('There is already a property called “' + p.name + '” here.');
      if (p.type === 'select' || p.type === 'multi') p.options = (p.options || []).filter(o => o.name.trim()).map(o => ({ ...o, name: o.name.trim() }));
      if (p.type === 'rollup' && !p.rel) return err('Add a relation property first.');
      if (p.type === 'formula') { try { T.parseFormula(p.expr || ''); } catch (x) { return err('The formula has a problem: ' + x.message); } }
      p.hide = !q('#peShow').checked;
      const def = { ...p }; delete def.two; delete def.revName;
      if (p.type === 'relation' && !old) {
        def.own = true;
        if (p.two) {
          const pairId = T.uid('p'), tname = (p.revName || d.name).trim() || d.name;
          def.pair = pairId;
          saveProp(dbId, T.propDef(def));
          let nm = tname; const taken = new Set(allProps(p.target).map(y => y.name.toLowerCase())); for (let i = 2; taken.has(nm.toLowerCase()); i++) nm = tname + ' ' + i;
          saveProp(p.target, T.propDef({ id: pairId, name: nm, type: 'relation', target: dbId, own: false, pair: def.id }));
          closeSheet(); if (after) after(def.id); return;
        }
      }
      if (old && old.type !== def.type && old.type === 'relation') return err('A relation can’t change type.');
      saveProp(dbId, T.propDef(def));
      closeSheet(); if (after) after(def.id);
    });
    if (!old) q('#peName').focus();
  });
}
function deleteProp(dbId, pid) {
  const p = customProps(dbId).find(q => q.id === pid); if (!p) return;
  const pairDb = p.type === 'relation' && p.pair ? p.target : null;
  confirmSheet('Delete “' + p.name + '”?', 'It goes from every ' + dbOne(dbId).toLowerCase() + (BUILTIN_DB[dbId] ? '' : ' of ' + dbName(dbId)) + ', with its values.' +
    (pairDb && p.own !== false ? ' Its other side in ' + dbName(pairDb) + ' goes too.' : ''), [{ label: 'Delete', cls: 'warn', fn: () => {
      const strip = (id, gone) => { const d = dbDef(id); const v = d.view; saveDb(id, { props: d.props.filter(q => !gone.includes(q.id)).map(q => q.type === 'relation' && gone.includes(q.pair) ? { ...q, pair: undefined, own: true } : q),
        view: { ...v, sort: v.sort.filter(s => !gone.includes(s.p)), filter: v.filter.filter(f => !gone.includes(f.p)), hidden: v.hidden.filter(h => !gone.includes(h)), order: v.order.filter(h => !gone.includes(h)) } }); };
      if (pairDb && p.own !== false) { if (pairDb === dbId) strip(dbId, [pid, p.pair]); else { strip(dbId, [pid]); strip(pairDb, [p.pair]); } }
      else { strip(dbId, [pid]); if (pairDb) strip(pairDb, []); }
      toast('Property deleted.');
    } }]);
}
function propMenu(dbId, pid) {
  const p = customProps(dbId).find(q => q.id === pid); if (!p) return;
  menuSheet(p.name, [['Edit the property', () => propEditor(dbId, pid)], [p.hide ? 'Show it on pages' : 'Hide it on pages', () => saveProp(dbId, { ...p, hide: !p.hide })],
    ['Open the database', () => openDb(dbId)], ['Delete the property', () => deleteProp(dbId, pid), 'warn']]);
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
function newEntry(dbId, title) {
  const list = dbItems(dbId);
  const e = T.entry({ id: T.uid('e'), db: dbId, title: title || '', created: now(), updated: now(), ord: { '#db': list.length ? Math.max(...list.map((y, i) => Number.isFinite((y.ord || {})['#db']) ? y.ord['#db'] : i)) + 1 : 0 } });
  Store.putEntry(e);
  return e;
}
function newDatabase() {
  if (!guard()) return;
  let icon = '', color = T.PALETTE ? T.PALETTE[(customDbs().length * 5 + 3) % T.PALETTE.length] : '#2196f3';
  openSheet('<h3 id="sheetTitle">New database</h3><form><div class="fic"><button type="button" class="btn icbtn" id="ndIcon" aria-label="Choose an icon"></button><label class="f" style="flex:1">Name<input id="ndName" required maxlength="200" placeholder="e.g. Comics, Recipes, Game ideas"></label></div>' +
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
    openSheet('<h3 id="sheetTitle">Import “' + esc(file.name) + '”</h3><form><label class="f">Name of the database<input id="imName" required value="' + esc(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+[0-9a-f]{32}$/i, '').trim() || 'Imported') + '"></label>' +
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

/* ---------- one database, as a table ---------- */
const DB_W = { title: 260, text: 210, url: 190, number: 110, select: 150, multi: 210, date: 140, check: 90, dur: 120, relation: 220, nodes: 220, tasks: 200, rollup: 140, formula: 170 };
let dbState = { id: null, built: null, q: '' };
function dbColumns(dbId) {
  const d = dbDef(dbId), v = d.view, props = allProps(dbId);
  const vis = p => p.id === '$title' || (!v.hidden.includes(p.id) && (p.builtin ? (v.order.length ? v.order.includes(p.id) : (BUILTIN_SHOWN[dbId] || ['$title']).includes(p.id)) : true));
  const idx = id => { const i = v.order.indexOf(id); return i < 0 ? 1e6 : i; };
  return props.map((p, i) => [p, i]).filter(([p]) => vis(p)).sort((a, b) => (a[0].id === '$title' ? -1 : b[0].id === '$title' ? 1 : 0) || idx(a[0].id) - idx(b[0].id) || a[1] - b[1]).map(([p]) => p);
}
function setColumns(dbId, cols) { const d = dbDef(dbId); saveDb(dbId, { view: { ...d.view, order: cols.map(p => p.id), hidden: d.view.hidden.filter(h => !cols.some(p => p.id === h)) } }); }
function filterKind(p) {
  if (['title', 'text', 'url'].includes(p.type)) return 'text';
  if (p.type === 'number' || p.type === 'dur') return 'num';
  if (p.type === 'rollup') return ['earliest', 'latest'].includes(p.fn) ? 'date' : p.fn === 'list' ? 'text' : 'num';
  if (p.type === 'formula') return 'formula';
  if (['relation', 'nodes', 'tasks'].includes(p.type)) return 'rel';
  return p.type; // select, multi, date, check
}
const OPS = {
  text: [['has', 'contains'], ['nothas', 'does not contain'], ['is', 'is'], ['isnot', 'is not'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  num: [['eq', '='], ['ne', '≠'], ['gt', '>'], ['lt', '<'], ['ge', '≥'], ['le', '≤'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  formula: [['has', 'contains'], ['is', 'is'], ['gt', '>'], ['lt', '<'], ['checked', 'is true'], ['unchecked', 'is not true'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  select: [['is', 'is'], ['isnot', 'is not'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  multi: [['has', 'has'], ['nothas', 'does not have'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  date: [['is', 'is on'], ['before', 'is before'], ['after', 'is after'], ['onbefore', 'is on or before'], ['onafter', 'is on or after'], ['empty', 'is empty'], ['notempty', 'is not empty']],
  check: [['checked', 'is checked'], ['unchecked', 'is not checked']],
  rel: [['has', 'contains'], ['nothas', 'does not contain'], ['empty', 'is empty'], ['notempty', 'is not empty']]
};
function sortVal(x, p, dbId) {
  let v = pval(x, p, dbId);
  if (isTyped(v)) { if (v.rt === 'err') return null; v = v.v; if (v instanceof Date) return v.getTime(); if (typeof v === 'boolean') return v ? 1 : 0; if (typeof v === 'number') return Number.isFinite(v) ? v : null; if (Array.isArray(v)) return v.join(', ').toLowerCase() || null; return v == null || v === '' ? null : String(v).toLowerCase(); }
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return p.type === 'check' ? 0 : null;
  switch (p.type) {
    case 'number': return typeof v === 'number' ? v : parseFloat(v);
    case 'dur': return v || null;
    case 'date': { const t = dateMsOf(v); return Number.isFinite(t) ? t : null; }
    case 'check': return v ? 1 : 0;
    case 'select': { const i = (p.options || []).findIndex(o => o.id === v); return i < 0 ? null : i; }
    case 'multi': { const i = (p.options || []).findIndex(o => o.id === v[0]); return i < 0 ? null : i; }
    default: return valText(x, p, dbId, v).toLowerCase() || null;
  }
}
function matches(x, f, dbId) {
  const p = findProp(dbId, f.p); if (!p) return true;
  const k = filterKind(p);
  let v = pval(x, p, dbId);
  if (isTyped(v)) v = v.rt === 'err' ? null : v.v;
  const empty = v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));
  if (f.op === 'empty') return k === 'check' ? !v : empty;
  if (f.op === 'notempty') return k === 'check' ? !!v : !empty;
  if (f.op === 'checked') return v === true || (k !== 'check' && T.fText(v) === 'true');
  if (f.op === 'unchecked') return !(v === true || (k !== 'check' && T.fText(v) === 'true'));
  const fv = f.v;
  if (k === 'num' || (k === 'formula' && ['gt', 'lt', 'ge', 'le', 'eq', 'ne'].includes(f.op))) {
    if (empty) return f.op === 'ne';
    let a = typeof v === 'number' ? v : v instanceof Date ? v.getTime() : parseFloat(v), b = parseFloat(fv);
    if (p.type === 'dur' || (p.type === 'rollup' && isTyped(pval(x, p, dbId)) && pval(x, p, dbId).rt === 'dur')) b = b * 3600000;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return { eq: a === b, ne: a !== b, gt: a > b, lt: a < b, ge: a >= b, le: a <= b }[f.op];
  }
  if (k === 'date') {
    if (empty) return false;
    const a = T.dayKey(dateMsOf(v instanceof Date ? v.getTime() : v)), b = String(fv || '').slice(0, 10);
    if (!b) return true;
    return { is: a === b, before: a < b, after: a > b, onbefore: a <= b, onafter: a >= b }[f.op] ?? true;
  }
  if (k === 'select') return f.op === 'is' ? v === fv : v !== fv;
  if (k === 'multi') { const has = (Array.isArray(v) ? v : []).includes(fv); return f.op === 'has' ? has : !has; }
  if (k === 'rel') { const has = (Array.isArray(v) ? v : []).includes(fv); return f.op === 'has' ? has : !has; }
  const t = pkNorm(isTyped(v) ? T.fText(v) : valText(x, p, dbId)), s = pkNorm(fv);
  if (f.op === 'has') return t.includes(s);
  if (f.op === 'nothas') return !t.includes(s);
  if (f.op === 'is') return t === s;
  if (f.op === 'isnot') return t !== s;
  return true;
}
function dbRows(dbId) {
  const d = dbDef(dbId), v = d.view;
  let list = dbItems(dbId);
  // with no sort: your own order for your databases, the app's order for its own
  if (!BUILTIN_DB[dbId]) {
    const rank = new Map([...list].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map((y, i) => [y.id, i]));
    const k = y => Number.isFinite((y.ord || {})['#db']) ? y.ord['#db'] : rank.get(y.id);
    list.sort((a, b) => k(a) - k(b) || rank.get(a.id) - rank.get(b.id));
  } else if (dbId === 'db-activity') list = actList();
  else if (dbId === 'db-task') list = [...[...S.tasks.values()].sort(byKey('')), ...[...S.done.values()].sort((a, b) => b.done - a.done)];
  else if (dbId === 'db-note') list.sort((a, b) => b.updated - a.updated);
  else list = dbId === 'db-project' ? projRoots().concat(list.filter(x => !projRoots().includes(x))) : catRoots().concat(list.filter(x => !catRoots().includes(x)));
  list = [...new Set(list)];
  for (const f of v.filter) list = list.filter(x => matches(x, f, dbId));
  const q = pkNorm(dbState.id === dbId ? dbState.q : '');
  if (q) list = list.filter(x => pkNorm(itemName(x)).includes(q));
  if (v.sort.length) {
    const ps = v.sort.map(s => [findProp(dbId, s.p), s.dir === 'desc' ? -1 : 1]).filter(s => s[0]);
    const keys = new Map(list.map(x => [x.id, ps.map(([p]) => sortVal(x, p, dbId))]));
    list = [...list].sort((a, b) => {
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
  return list;
}
const dbDragOK = () => { const id = dbState.id; return !!id && !BUILTIN_DB[id] && !dbDef(id).view.sort.length && !dbState.q; };
function buildDb(dbId) {
  const d = dbDef(dbId), mine = !BUILTIN_DB[dbId];
  $('dbv').innerHTML = '<div class="dbhead"><button type="button" class="pgicon" data-db="icon"' + (mine ? ' aria-label="Change the icon"' : ' disabled') + '>' + dbIco(dbId, true) + '</button>' +
    (mine ? '<input class="dbname" id="dbName" maxlength="200" aria-label="Name of the database" value="' + esc(d.name) + '">' : '<h2 class="dbname">' + esc(d.name) + '</h2>') + '</div>' +
    (mine ? '' : '<p class="hint dbnote">These are your ' + esc(d.name.toLowerCase()) + '. Add your own properties here; they show on every ' + esc(dbOne(dbId).toLowerCase()) + '’s page too.</p>') +
    '<div class="dbbar"><label class="findbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" id="dbFind" placeholder="Search" aria-label="Search this database"></label>' +
    '<button type="button" class="btn sm" data-db="filter" id="dbFilterB">Filter</button><button type="button" class="btn sm" data-db="sort" id="dbSortB">Sort</button>' +
    '<button type="button" class="btn sm" data-db="props">Properties</button><button type="button" class="btn sm pri" data-db="new">' + plusSVG + ' New</button></div>' +
    '<div class="dbrules" id="dbRules"></div><div class="dbwrap" id="dbWrap"></div><p class="dbcount" id="dbCount"></p>';
  $('dbFind').value = dbState.q;
  dbState.built = dbId;
}
function drawDb() {
  const dbId = dbState.id, d = dbDef(dbId);
  $('dbCrumbs').innerHTML = '<button type="button" data-db="home">Databases</button><span class="sep" aria-hidden="true">›</span><span class="cur" aria-current="page">' + esc(d ? d.name : '…') + '</span>';
  if (!d) { dbState.built = null; $('dbv').innerHTML = '<p class="empty">This database doesn’t exist any more.</p><p style="text-align:center"><button type="button" class="btn" data-db="home">Go back</button></p>'; return; }
  if (dbState.built !== dbId) buildDb(dbId);
  const nm = $('dbName'); if (nm && document.activeElement !== nm && nm.value !== d.name) nm.value = d.name;
  document.title = d.name + ' · Time tree';
  const v = d.view;
  $('dbFilterB').innerHTML = 'Filter' + (v.filter.length ? ' <span class="nb">' + v.filter.length + '</span>' : '');
  $('dbSortB').innerHTML = 'Sort' + (v.sort.length ? ' <span class="nb">' + v.sort.length + '</span>' : '');
  $('dbRules').innerHTML = [...v.sort.map((s, i) => { const p = findProp(dbId, s.p); return p ? '<span class="rchip"><button type="button" data-db="sort">' + (s.dir === 'desc' ? '↓ ' : '↑ ') + esc(p.name) + '</button><button type="button" data-rmsort="' + i + '" aria-label="Remove this sort">×</button></span>' : ''; }),
    ...v.filter.map((f, i) => { const p = findProp(dbId, f.p); return p ? '<span class="rchip f"><button type="button" data-db="filter">' + esc(ruleText(dbId, f)) + '</button><button type="button" data-rmfilter="' + i + '" aria-label="Remove this filter">×</button></span>' : ''; })].join('');
  if (document.activeElement && document.activeElement.matches('#dbWrap .dbin')) return; // typing in a cell
  const cols = dbColumns(dbId), rows = dbRows(dbId), drag = dbDragOK();
  const wrap = $('dbWrap'), sx = wrap.scrollLeft, sy = window.scrollY;
  const grid = cols.map(p => (DB_W[p.type] || 160) + 'px').join(' ') + ' 44px';
  const gs = ' style="grid-template-columns:' + grid + '"';
  wrap.innerHTML = '<div class="dbtable" role="table" aria-label="' + esc(d.name) + '">' +
    '<div class="dbhr" role="row"' + gs + '>' + cols.map(p => '<button type="button" class="dbh" role="columnheader" data-col="' + esc(p.id) + '"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span>' + esc(p.name) + '</span>' +
      (v.sort.find(s => s.p === p.id) ? '<span class="sorted" aria-label="sorted">' + (v.sort.find(s => s.p === p.id).dir === 'desc' ? '↓' : '↑') + '</span>' : '') + '</button>').join('') +
      '<button type="button" class="dbh dbplus" data-db="addprop" aria-label="Add a property" title="Add a property">' + plusSVG + '</button></div>' +
    '<div class="dbrows" id="dbRows" role="rowgroup">' + rows.map(x => '<div class="dbr' + (S.done.has(x.id) ? ' done' : '') + '" role="row" data-id="' + esc(x.id) + '"' + (drag ? ' data-k="e" data-p="#db" data-d="0"' : '') + gs + '>' +
      cols.map(p => '<div class="dbc t-' + p.type + (p.ro || p.type === 'rollup' || p.type === 'formula' ? ' ro' : '') + '" role="cell" data-c="' + esc(p.id) + '"' + (p.ro || p.type === 'rollup' || p.type === 'formula' ? '' : ' tabindex="0"') + '>' + cellHTML(x, p, dbId) + '</div>').join('') + '<div class="dbc dbend" role="cell"></div></div>').join('') + '</div>' +
    '<button type="button" class="dbadd" data-db="new">' + plusSVG + ' New</button></div>';
  wrap.scrollLeft = sx; if (Math.abs(window.scrollY - sy) > 2) window.scrollTo(0, sy);
  const all = dbItems(dbId).length;
  $('dbCount').textContent = rows.length === all ? plural(all, BUILTIN_DB[dbId] ? 'item' : 'entry', BUILTIN_DB[dbId] ? 'items' : 'entries') : rows.length + ' of ' + all + ' shown';
}
LISTS.dbRows = () => dbRows(dbState.id);
function ruleText(dbId, f) {
  const p = findProp(dbId, f.p); if (!p) return '';
  const k = filterKind(p), op = (OPS[k].find(o => o[0] === f.op) || ['', f.op])[1];
  if (['empty', 'notempty', 'checked', 'unchecked'].includes(f.op)) return p.name + ' ' + op;
  let val = f.v;
  if (k === 'select' || k === 'multi') val = ((p.options || []).find(o => o.id === f.v) || {}).name || '…';
  else if (k === 'rel') val = itemName(anyItem(f.v)) || '…';
  else if (k === 'date') val = f.v ? T.fmtDate(f.v) : '…';
  else if (p.type === 'dur' || (p.type === 'rollup' && filterKind(p) === 'num')) val = f.v + (p.type === 'dur' ? ' h' : '');
  return p.name + ' ' + op + ' ' + (val === '' ? '…' : val);
}
function filterSheet(dbId) {
  const d = dbDef(dbId), rules = d.view.filter.map(f => ({ ...f })), props = allProps(dbId);
  const valField = (f, i) => {
    const p = props.find(q => q.id === f.p); if (!p) return '';
    const k = filterKind(p);
    if (['empty', 'notempty', 'checked', 'unchecked'].includes(f.op)) return '';
    if (k === 'select' || k === 'multi') return '<select data-fv="' + i + '"><option value="">Choose…</option>' + (p.options || []).map(o => '<option value="' + esc(o.id) + '"' + (f.v === o.id ? ' selected' : '') + '>' + esc(o.name) + '</option>').join('') + '</select>';
    if (k === 'rel') { const tdb = p.type === 'relation' ? p.target : p.type === 'tasks' ? 'db-task' : null; const opts = tdb ? dbItems(tdb) : nodes(); return '<select data-fv="' + i + '"><option value="">Choose…</option>' + opts.map(y => '<option value="' + esc(y.id) + '"' + (f.v === y.id ? ' selected' : '') + '>' + esc(S.nodes.has(y.id) ? nodeLabel(y.id) : itemName(y)) + '</option>').join('') + '</select>'; }
    if (k === 'date') return '<input type="date" data-fv="' + i + '" value="' + esc(f.v || '') + '">';
    if (k === 'num') return '<input type="text" inputmode="decimal" data-fv="' + i + '" value="' + esc(f.v ?? '') + '" placeholder="' + (p.type === 'dur' ? 'hours' : 'number') + '">';
    return '<input type="text" data-fv="' + i + '" value="' + esc(f.v ?? '') + '" placeholder="text">';
  };
  const html = () => '<h3 id="sheetTitle">Filter</h3><p class="hint">Only the rows that match every rule are shown.</p><div class="frules">' + (rules.length ? rules.map((f, i) => {
    const p = props.find(q => q.id === f.p), k = p ? filterKind(p) : 'text';
    return '<div class="frule"><select data-fp="' + i + '" aria-label="Property">' + props.map(q => '<option value="' + esc(q.id) + '"' + (q.id === f.p ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select>' +
      '<select data-fo="' + i + '" aria-label="Rule">' + OPS[k].map(([o, l]) => '<option value="' + o + '"' + (o === f.op ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select>' + valField(f, i) +
      '<button type="button" class="dwtx" data-fd="' + i + '" aria-label="Remove this rule">×</button></div>';
  }).join('') : '<p class="pgnone">No rules yet.</p>') + '</div><button type="button" class="btn sm" id="fAdd">' + plusSVG + ' Add a rule</button>' +
    '<div class="btns"><button type="button" class="btn left" id="fClear">Clear all</button><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="fSave">Apply</button></div>';
  openSheet(html(), sh => {
    const redraw = () => { sh.innerHTML = html(); };
    sh.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.fp != null) { const f = rules[+t.dataset.fp], p = props.find(q => q.id === t.value); f.p = t.value; f.op = OPS[filterKind(p)][0][0]; f.v = ''; redraw(); }
      else if (t.dataset.fo != null) { rules[+t.dataset.fo].op = t.value; redraw(); }
      else if (t.dataset.fv != null) rules[+t.dataset.fv].v = t.value;
    });
    sh.addEventListener('input', e => { const t = e.target; if (t.dataset.fv != null) rules[+t.dataset.fv].v = t.value; });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#fAdd,[data-fd],#fClear,#fSave'); if (!b) return;
      if (b.id === 'fAdd') { const p = props.find(q => q.id !== '$title' && !q.builtin) || props[0]; rules.push({ p: p.id, op: OPS[filterKind(p)][0][0], v: '' }); redraw(); }
      else if (b.dataset.fd != null) { rules.splice(+b.dataset.fd, 1); redraw(); }
      else if (b.id === 'fClear') { closeSheet(); saveDb(dbId, { view: { ...dbDef(dbId).view, filter: [] } }); }
      else { closeSheet(); saveDb(dbId, { view: { ...dbDef(dbId).view, filter: rules.filter(f => ['empty', 'notempty', 'checked', 'unchecked'].includes(f.op) || f.v !== '') } }); }
    });
  });
}
function sortSheet(dbId) {
  const rules = dbDef(dbId).view.sort.map(s => ({ ...s })), props = allProps(dbId);
  const html = () => '<h3 id="sheetTitle">Sort</h3>' + (BUILTIN_DB[dbId] ? '' : '<p class="hint">With no sort, the table keeps the order you drag the rows into.</p>') + '<div class="frules">' + (rules.length ? rules.map((s, i) =>
    '<div class="frule"><select data-sp="' + i + '" aria-label="Property">' + props.map(q => '<option value="' + esc(q.id) + '"' + (q.id === s.p ? ' selected' : '') + '>' + esc(q.name) + '</option>').join('') + '</select>' +
    '<select data-sd="' + i + '" aria-label="Direction"><option value="asc"' + (s.dir === 'asc' ? ' selected' : '') + '>Ascending ↑</option><option value="desc"' + (s.dir === 'desc' ? ' selected' : '') + '>Descending ↓</option></select>' +
    '<button type="button" class="dwtx" data-sx="' + i + '" aria-label="Remove">×</button></div>').join('') : '<p class="pgnone">No sort.</p>') + '</div>' +
    '<button type="button" class="btn sm" id="sAdd">' + plusSVG + ' Add a sort</button><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn pri" id="sSave">Apply</button></div>';
  openSheet(html(), sh => {
    const redraw = () => { sh.innerHTML = html(); };
    sh.addEventListener('change', e => { const t = e.target; if (t.dataset.sp != null) rules[+t.dataset.sp].p = t.value; else if (t.dataset.sd != null) rules[+t.dataset.sd].dir = t.value; });
    sh.addEventListener('click', e => {
      const b = e.target.closest('#sAdd,[data-sx],#sSave'); if (!b) return;
      if (b.id === 'sAdd') { rules.push({ p: '$title', dir: 'asc' }); redraw(); }
      else if (b.dataset.sx != null) { rules.splice(+b.dataset.sx, 1); redraw(); }
      else { closeSheet(); saveDb(dbId, { view: { ...dbDef(dbId).view, sort: rules } }); }
    });
  });
}
function propsSheet(dbId) {
  const html = () => {
    const cols = dbColumns(dbId), shown = new Set(cols.map(p => p.id));
    const rest = allProps(dbId).filter(p => !shown.has(p.id));
    const row = (p, on, i) => '<div class="psrow"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span><span class="psn">' + esc(p.name) + (p.builtin ? '' : ' <small>' + PT_NAMES[p.type] + (p.hide ? ' · hidden on pages' : '') + '</small>') + '</span>' +
      (on && p.id !== '$title' ? '<button type="button" class="dwtx" data-pm="' + i + '" data-dir="-1" aria-label="Move left"' + (i <= 1 ? ' disabled' : '') + '>↑</button><button type="button" class="dwtx" data-pm="' + i + '" data-dir="1" aria-label="Move right"' + (i >= cols.length - 1 ? ' disabled' : '') + '>↓</button>' : '') +
      (p.id === '$title' ? '' : '<button type="button" class="btn sm" data-ps="' + esc(p.id) + '">' + (on ? 'Hide' : 'Show') + '</button>') +
      (p.builtin ? '' : '<button type="button" class="btn sm" data-pe="' + esc(p.id) + '">Edit</button>') + '</div>';
    return '<h3 id="sheetTitle">Properties of ' + esc(dbName(dbId)) + '</h3><p class="hint">Shown in the table, in this order:</p><div class="pslist">' + cols.map((p, i) => row(p, true, i)).join('') + '</div>' +
      (rest.length ? '<p class="hint">Hidden in the table:</p><div class="pslist">' + rest.map(p => row(p, false, -1)).join('') + '</div>' : '') +
      '<div class="btns"><button type="button" class="btn left" id="psNew">' + plusSVG + ' New property</button><button type="button" class="btn pri" data-x>Done</button></div>';
  };
  openSheet(html(), sh => {
    const redraw = () => { const y = sh.scrollTop; sh.innerHTML = html(); sh.scrollTop = y; };
    sh.addEventListener('click', e => {
      const b = e.target.closest('[data-pm],[data-ps],[data-pe],#psNew'); if (!b) return;
      if (b.id === 'psNew') { closeSheet(); propEditor(dbId, null); return; }
      if (b.dataset.pe) { closeSheet(); propEditor(dbId, b.dataset.pe); return; }
      const cols = dbColumns(dbId);
      if (b.dataset.pm != null) { const i = +b.dataset.pm, j = i + +b.dataset.dir; if (j < 1 || j >= cols.length) return; [cols[i], cols[j]] = [cols[j], cols[i]]; setColumns(dbId, cols); }
      else if (b.dataset.ps) {
        const pid = b.dataset.ps, on = cols.some(p => p.id === pid);
        if (on) { const d = dbDef(dbId); setColumns(dbId, cols.filter(p => p.id !== pid)); saveDb(dbId, { view: { ...dbDef(dbId).view, hidden: [...new Set([...d.view.hidden, pid])] } }); }
        else setColumns(dbId, [...cols, findProp(dbId, pid)]);
      }
      setTimeout(redraw, 0);
    });
  });
}
function colMenu(dbId, pid) {
  const p = findProp(dbId, pid); if (!p) return;
  const d = dbDef(dbId), cols = dbColumns(dbId), i = cols.findIndex(c => c.id === pid);
  const sortBy = dir => saveDb(dbId, { view: { ...d.view, sort: [{ p: pid, dir }] } });
  const items = [['Sort ascending ↑', () => sortBy('asc')], ['Sort descending ↓', () => sortBy('desc')],
    ['Filter by ' + p.name, () => { const k = filterKind(p); saveDb(dbId, { view: { ...d.view, filter: [...d.view.filter, { p: pid, op: OPS[k][0][0], v: '' }] } }); setTimeout(() => filterSheet(dbId), 0); }]];
  if (pid !== '$title') {
    if (i > 1) items.push(['Move left', () => { [cols[i - 1], cols[i]] = [cols[i], cols[i - 1]]; setColumns(dbId, cols); }]);
    if (i >= 1 && i < cols.length - 1) items.push(['Move right', () => { [cols[i + 1], cols[i]] = [cols[i], cols[i + 1]]; setColumns(dbId, cols); }]);
    items.push(['Hide in the table', () => { setColumns(dbId, cols.filter(c => c.id !== pid)); saveDb(dbId, { view: { ...dbDef(dbId).view, hidden: [...new Set([...dbDef(dbId).view.hidden, pid])] } }); }]);
  }
  if (!p.builtin) items.push(['Edit the property', () => propEditor(dbId, pid)], ['Delete the property', () => deleteProp(dbId, pid), 'warn']);
  menuSheet(p.name, items);
}
function dbAddNew(dbId) {
  if (!guard()) return;
  if (dbId === 'db-category') editNode(null, { kind: 'group', nature: 'category' });
  else if (dbId === 'db-project') editNode(null, { kind: 'group', nature: 'project' });
  else if (dbId === 'db-activity') editNode(null, { kind: 'activity' });
  else if (dbId === 'db-task') editTask(null);
  else if (dbId === 'db-note') openNote(null);
  else { const e = newEntry(dbId, ''); openPage(e.id); }
}
function dbMenu(dbId) {
  const mine = !BUILTIN_DB[dbId], items = [['Properties', () => propsSheet(dbId)], ['New property', () => propEditor(dbId, null)], ['Save as a CSV file', () => exportDb(dbId)]];
  if (mine) items.push(['Change the icon', () => dbIcon(dbId)], ['Delete the database', () => {
    const n = dbItems(dbId).length;
    confirmSheet('Delete “' + dbName(dbId) + '”?', 'Its ' + plural(n, 'entry', 'entries') + ' and their pages are deleted too. Relations pointing to it stop working.', [{ label: 'Delete', cls: 'warn', fn: () => {
      for (const e of dbItems(dbId)) Store.delEntry(e.id);
      for (const id of allDbIds()) if (id !== dbId) { const d = dbDef(id); if (d.props.some(p => p.type === 'relation' && p.target === dbId)) saveDb(id, { props: d.props.filter(p => !(p.type === 'relation' && p.target === dbId)) }); }
      Store.delDb(dbId); toast('Database deleted.'); location.hash = '#dbs';
    } }]);
  }, 'warn']);
  menuSheet(dbName(dbId), items);
}
async function dbIcon(dbId) { const d = dbDef(dbId); const r = await pickIcon(d.icon, d.color); if (r) saveDb(dbId, { icon: r.icon || '', color: r.color || d.color }); }
function exportDb(dbId) {
  const cols = dbColumns(dbId), rows = dbRows(dbId);
  const cell = v => { const s = String(v ?? ''); return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const text = [cols.map(p => cell(p.name)).join(','), ...rows.map(x => cols.map(p => cell(p.type === 'title' ? itemName(x) : p.type === 'check' ? (pval(x, p, dbId) ? 'Yes' : 'No') : valText(x, p, dbId))).join(','))].join('\r\n');
  download(dbName(dbId).replace(/[^\p{L}\p{N} _.-]/gu, '').trim() + '.csv', '\uFEFF' + text, 'text/csv;charset=utf-8');
}
$('dbTop').addEventListener('click', e => {
  const b = e.target.closest('[data-db]'); if (!b) return;
  if (b.dataset.db === 'back' || b.dataset.db === 'home') { if (history.state && history.state.tt) history.back(); else location.hash = '#dbs'; }
  else if (b.dataset.db === 'menu' && dbState.id && dbDef(dbState.id)) dbMenu(dbState.id);
});
$('dbv').addEventListener('click', e => {
  const dbId = dbState.id; if (!dbId) return;
  const op = e.target.closest('[data-open]');
  if (op) { e.stopPropagation(); openItem(anyItem(op.dataset.open)); return; }
  if (e.target.closest('a.dburl')) return;
  const rs = e.target.closest('[data-rmsort]'), rf = e.target.closest('[data-rmfilter]');
  if (rs || rf) { const v = dbDef(dbId).view; saveDb(dbId, { view: rs ? { ...v, sort: v.sort.filter((s, i) => i !== +rs.dataset.rmsort) } : { ...v, filter: v.filter.filter((s, i) => i !== +rf.dataset.rmfilter) } }); return; }
  const b = e.target.closest('[data-db]');
  if (b) {
    const k = b.dataset.db;
    if (k === 'home') { location.hash = '#dbs'; return; }
    if (k === 'icon') { if (!BUILTIN_DB[dbId]) dbIcon(dbId); return; }
    if (k === 'filter') filterSheet(dbId); else if (k === 'sort') sortSheet(dbId); else if (k === 'props') propsSheet(dbId);
    else if (k === 'new') dbAddNew(dbId); else if (k === 'addprop') propEditor(dbId, null);
    return;
  }
  const h = e.target.closest('[data-col]'); if (h) { colMenu(dbId, h.dataset.col); return; }
  const c = e.target.closest('.dbc[data-c]'); if (!c || c.classList.contains('editing')) return;
  const row = c.closest('.dbr'), x = anyItem(row && row.dataset.id), p = findProp(dbId, c.dataset.c);
  if (x && p) editCell(x, p, dbId, c);
});
$('dbv').addEventListener('keydown', e => {
  const c = e.target.closest && e.target.closest('.dbc[data-c]');
  if (c && (e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); c.click(); }
});
$('dbv').addEventListener('input', e => {
  if (e.target.id === 'dbFind') { dbState.q = e.target.value; render(); }
  else if (e.target.id === 'dbName') { clearTimeout(dbState.nameT); const v = e.target.value.trim(), id = dbState.id; dbState.nameT = setTimeout(() => { if (v && S.dbs.has(id) && S.dbs.get(id).name !== v) saveDb(id, { name: v }); }, 500); }
});
$('dbsList').addEventListener('click', e => { const b = e.target.closest('[data-open-db]'); if (b) openDb(b.dataset.openDb); });
$('dbNew').addEventListener('click', newDatabase);
$('dbImport').addEventListener('click', () => $('dbCsv').click());
$('dbCsv').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f && guard()) importCSV(f); });

/* ---------- your properties on pages ---------- */
function customPropRows(x) {
  const dbId = dbIdOf(x); if (!dbId) return '';
  const props = customProps(dbId).filter(p => !p.hide);
  return props.map(p => '<div class="pgprop pgcp"><span class="pgk"><button type="button" class="pgpk" data-pg="pmenu" data-pid="' + esc(p.id) + '" title="' + esc(PT_NAMES[p.type]) + '"><span class="pti" aria-hidden="true">' + PT_ICON[p.type] + '</span>' + esc(p.name) + '</button></span>' +
    '<div class="pgv pgcell t-' + p.type + (p.type === 'rollup' || p.type === 'formula' ? ' ro' : '') + '" data-pg="cell" data-pid="' + esc(p.id) + '"' + (p.type === 'rollup' || p.type === 'formula' ? '' : ' tabindex="0" role="button" aria-label="Change ' + esc(p.name) + '"') + '>' +
    (cellHTML(x, p, dbId) || '<span class="pgempty">Empty</span>') + '</div></div>').join('') +
    '<div class="pgprop pgaddp"><span class="pgk"></span><div class="pgv"><button type="button" class="btn sm pgaddprop" data-pg="addprop">' + plusSVG + ' Add a property</button>' +
    (customProps(dbId).some(p => p.hide) ? '<button type="button" class="btn sm" data-pg="opendb">' + plural(customProps(dbId).filter(p => p.hide).length, 'hidden property', 'hidden properties') + '</button>' : '') + '</div></div>';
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

/* ---------- pages: groups, activities and tasks open as pages, like in Notion ---------- */
// #page/<id>. The title and the text save as you type, the properties change in place, and the lists under them
// follow every change. Back (or the phone's back button) returns to where you were.
const pg = { id: null, built: null, ed: null, body: null, saveT: 0, titleT: 0 };
const pageItem = id => S.nodes.get(id) || S.tasks.get(id) || S.done.get(id) || S.entries.get(id) || null;
const isTaskItem = x => !!x && (S.tasks.has(x.id) || S.done.has(x.id));
const rawName = x => S.nodes.has(x.id) ? x.name : x.title;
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
    '<div class="pgprops" id="pgProps"></div>' +
    '<section class="pgbody" aria-label="Page text"><div class="ntools" role="toolbar" aria-label="Formatting">' +
    '<button type="button" class="btn sm" data-tk="li">• List</button><button type="button" class="btn sm" data-tk="ol">1. Numbered</button>' +
    '<button type="button" class="btn sm" data-tk="chk">☐ Checkbox</button><button type="button" class="btn sm" data-tk="h1">Heading</button>' +
    '<button type="button" class="btn sm" data-pic>🖼 Picture</button><input type="file" id="pgPic" accept="image/*" multiple hidden></div>' +
    '<div id="pgEd"></div></section>' +
    '<div id="pgMore"></div></article>';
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

const pgRow = (label, html, cls) => '<div class="pgprop' + (cls ? ' ' + cls : '') + '"><span class="pgk">' + label + '</span><div class="pgv">' + html + '</div></div>';
const pgChips = (ids, labelOf, rm, add, empty) => '<div class="pgchips">' + (ids.length ? ids.map(v => '<span class="mchip">' + pkIcon(v) + '<span class="mct">' + esc(labelOf(v)) + '</span><button type="button" data-pg="' + rm + '" data-id="' + esc(v) + '" aria-label="Remove ' + esc(labelOf(v)) + '">×</button></span>').join('') : '<span class="pgnone">' + esc(empty) + '</span>') +
  '<button type="button" class="mpadd sm" data-pg="' + add + '">' + plusSVG + (ids.length ? 'Add' : 'Choose') + '</button></div>';
const pgDate = (key, v) => '<input type="date" class="pgdate" data-pg="' + key + '" value="' + esc(v || '') + '" aria-label="' + (key === 'ps' ? 'Planned start' : 'Planned end') + '">';

function pageProps(x) {
  const n = now(), task = isTaskItem(x);
  if (isEntry(x)) return customPropRows(x) + pgRow('Database', '<button type="button" class="btn sm" data-pg="opendb">' + dbIco(x.db) + ' ' + esc(dbName(x.db)) + '</button>') +
    pgRow('Created', esc(x.created ? new Date(x.created).toLocaleDateString() : '—') + (x.updated > x.created + 60000 ? ' · edited ' + esc(new Date(x.updated).toLocaleDateString()) : ''), 'pgdim');
  if (!task) {
    const kids = kidsMap(), ids = new Set([x.id, ...T.descendants(x.id, kids)]);
    const ses = [...S.sessions.values()].concat(runList().map(t => ({ a: t.a, k: t.k, s: t.s, e: n })));
    const sum = from => { let t = 0; for (const r of ses) if (sesActs(r).some(y => ids.has(y))) { const a = Math.max(r.s, from), b = Math.min(r.e, n); if (b > a) t += b - a; } return t; };
    const doneN = [...S.done.values()].filter(t => actsOf(t).some(y => ids.has(y))).length;
    const g = isGroup(x), running = runList().some(t => t.a === x.id && !t.k);
    let h = pgRow('Type', g ? '<span class="seg pgseg" role="group" aria-label="Type"><button type="button" data-pg="nature" data-v="category" aria-pressed="' + !isProject(x) + '">Category</button><button type="button" data-pg="nature" data-v="project" aria-pressed="' + isProject(x) + '">Project</button></span>' : 'Activity');
    h += pgRow('Inside', pgChips(parentsOf(x).filter(y => S.nodes.has(y)), nodeLabel, 'rmpar', 'pars', 'Nothing: it’s at the top'));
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
  h += pgRow('Belongs to', pgChips(actsOf(x).filter(y => S.nodes.has(y)), nodeLabel, 'rmact', 'acts', 'Nothing (a loose task)'));
  h += pgRow('Inside', pgChips(parentsOf(x).filter(y => (S.tasks.has(y) || S.done.has(y)) && !ex.has(y)), y => (pageItem(y) || {}).title || 'Deleted task', 'rmpar', 'tpars', 'Nothing: it’s a main task'));
  const pf = (id, label, d, t) => '<div class="dwt"><input type="date" id="' + id + '" value="' + esc(d || '') + '" aria-label="' + label + '"><span class="dwtt"><button type="button" class="btn sm dwtb" id="' + id + 'T" data-hm="' + esc(d && T.isHM(t) ? t : '') + '"></button>' +
    '<button type="button" class="dwtx" id="' + id + 'X" aria-label="Remove the time" title="Remove the time">×</button></span></div>';
  h += pgRow('Planned start', pf('pgPs', 'Planned start', x.ps, x.pst));
  h += pgRow('Due', pf('pgPe', 'Due', x.pe, x.pet) + (x.ps && x.pe && T.atHM(x.pe, x.pet, true) < T.atHM(x.ps, x.pst) ? '<p class="err" style="margin:4px 0 0">The due date is before the planned start.</p>' : ''));
  h += pgRow('Measure time', '<label class="chk pgtog"><input type="checkbox" data-pg="timed"' + (x.timed ? ' checked' : '') + '> Gives the task a timer</label>' +
    (x.timed && !done ? '<button type="button" class="btn sm ' + (run ? 'hot' : 'pri') + '" data-pg="ttimer">' + (run ? '■ Stop' : '▶ Start') + '</button>' : ''));
  h += pgRow('Time spent', tot ? '<b>' + T.fmtDur(tot) + '</b>' + (spent.length ? ' in ' + plural(spent.length, 'session') : '') + (run ? ' · running now' : '') : '<span class="pgnone">None yet</span>');
  h += customPropRows(x);
  h += pgRow('ID', (x.no ? '#' + x.no : '—') + (x.created > 1e12 ? ' · added ' + esc(new Date(x.created).toLocaleDateString()) : ''), 'pgdim');
  return h;
}

function pageSections(x) {
  const out = [], n = now(), tt = taskTime(), closed = ui.pgc || (ui.pgc = {});
  // every part folds (remembered on this device for every page); drag the rows of a part to put them in order
  const sec = (key, title, count, tools, body) => {
    const shut = !!closed[key];
    out.push('<section class="pgsec' + (shut ? ' shut' : '') + '"><div class="pgsh"><button type="button" class="pgst" data-pg="sec" data-sec="' + key + '" aria-expanded="' + !shut + '">' + chevSVG +
      '<h2>' + title + (count != null ? ' <span>' + count + '</span>' : '') + '</h2></button>' + (tools || '') + '</div>' + (shut ? '' : '<div class="pgsb">' + body + '</div>') + '</section>');
  };
  const list = (key, rows, all) => { if (all) LISTS['pgl-' + key] = all; else delete LISTS['pgl-' + key]; return '<div class="pgl" id="pgl-' + key + '">' + rows + '</div>'; };
  const sesRows = l => l.sort((a, b) => b.s - a.s).slice(0, 8).map(r => '<button type="button" class="pgses" data-pg="ses" data-id="' + esc(r.id) + '"><span>' + esc(shortDay(r.s)) + ' · ' + esc(hm(r.s)) + '–' + esc(hm(r.e)) + '</span><b>' + T.fmtDur(r.e - r.s) + '</b>' +
    (r.c ? '<small>' + esc(r.c.slice(0, 120)) + '</small>' : '') + '</button>').join('');
  const links = () => {
    const bl = backlinks(x); if (!bl.length) return;
    sec('links', 'Linked from', bl.reduce((s, g) => s + g.items.length, 0), '', bl.map(g => '<div class="pgblh">' + esc(g.label) + '</div>' + g.items.map(y =>
      '<button type="button" class="pgopen pgbl" data-pg="bl" data-id="' + esc(y.id) + '">' + itemIco(y, true) + '<span><b>' + esc(itemName(y)) + '</b></span></button>').join('')).join(''));
  };
  if (isEntry(x)) { links(); return out.join(''); }
  if (!isTaskItem(x)) {
    const kids = kidsMap(), inside = (kids.get(x.id) || []).filter(y => !y.arch);
    const run = new Set(runList().filter(t => !t.k).map(t => t.a));
    const week = totalsOnce(liveSessions(), T.weekStart(n), n + 1);
    sec('inside', 'Inside', inside.length, '<button type="button" class="btn sm" data-pg="addin">' + plusSVG + ' Add</button>', inside.length ? list('inside', inside.map(c => '<div class="pgitem" data-id="' + esc(c.id) + '" data-k="n" data-p="' + esc(x.id) + '" data-d="0"><button type="button" class="pgopen" data-pg="open" data-id="' + esc(c.id) + '">' + ico(c, true) +
      '<span><b>' + esc(c.name) + listNo(c) + '</b><small>' + (isProject(c) ? 'Project' : isGroup(c) ? 'Category' : 'Activity') + (week.get(c.id) ? ' · ' + T.fmtDur(week.get(c.id)) + ' this week' : '') + '</small></span></button>' +
      (isGroup(c) ? '' : '<button type="button" class="btn sm ' + (run.has(c.id) ? 'hot' : '') + '" data-pg="actgo" data-id="' + esc(c.id) + '">' + (run.has(c.id) ? '■ Stop' : '▶ Start') + '</button>') + '</div>').join('')) : '<p class="pgnone">Nothing inside yet.</p>');
    const ids = new Set([x.id, ...T.descendants(x.id, kids)]), key = '@' + x.id;
    const openAll = () => { const l = [...S.tasks.values()].filter(t => actsOf(t).some(y => ids.has(y))).sort(byKey('')); return ownOrder(l, key, l); };
    const open = openAll();
    sec('tasks', 'Tasks', open.length, '', '<input type="text" class="pgadd" data-pg="addtask" placeholder="+ Add a task, then press Enter" aria-label="Add a task">' + list('tasks', open.map(t => taskRow(t, 0, tt, false, true, key)).join(''), openAll));
    const notesAll = () => { const l = [...S.notes.values()].filter(y => linksOf(y).includes(x.id)).sort((a, b) => b.updated - a.updated); return ownOrder(l, key, l); };
    const notes = notesAll();
    sec('notes', 'Notes', notes.length, '<button type="button" class="btn sm" data-pg="addnote">' + plusSVG + ' New note</button>', notes.length ? list('notes', notes.map(y => '<button type="button" class="nlink pgnote" data-pg="note" data-id="' + esc(y.id) + '" data-k="o" data-p="' + esc(key) + '" data-d="0"><b>' + esc(y.title || 'Untitled note') + '</b><small>' + esc(T.notePreview(y.body, 90)) + '</small></button>').join(''), notesAll) : '<p class="pgnone">No notes linked here yet.</p>');
    links();
    const recs = [...S.sessions.values()].filter(r => sesActs(r).some(y => ids.has(y)));
    sec('time', 'Recent time', null, recs.length ? '<button type="button" class="btn sm" data-pg="records">See all in Records</button>' : '', recs.length ? sesRows(recs) : '<p class="pgnone">No time recorded yet.</p>');
  } else {
    const subs = (taskKids().get(x.id) || []);
    const doneSubs = [...S.done.values()].filter(t => parentsOf(t).includes(x.id));
    sec('subs', 'Subtasks', subs.length + (doneSubs.length ? ' + ' + doneSubs.length + ' done' : ''), '', '<input type="text" class="pgadd" data-pg="addsub" placeholder="+ Add a subtask, then press Enter" aria-label="Add a subtask">' +
      list('subs', subs.map(t => taskRow(t, 0, tt, false, true, x.id)).join('')) + doneSubs.map(t => '<button type="button" class="pgdone" data-pg="open" data-id="' + esc(t.id) + '">✓ ' + esc(t.title) + '</button>').join(''));
    links();
    const recs = [...S.sessions.values()].filter(r => r.k === x.id);
    if (recs.length || x.timed) sec('recs', 'Time records', recs.length, '', recs.length ? sesRows(recs) : '<p class="pgnone">No time recorded yet.</p>');
  }
  return out.join('');
}
function drawPage() {
  const box = $('pg'), x = pageItem(pg.id);
  if (!x) {
    pg.built = null; pg.ed = null;
    $('pgCrumbs').innerHTML = '';
    box.innerHTML = '<div class="pgw"><p class="empty">This page doesn’t exist any more.</p><p style="text-align:center"><button type="button" class="btn" data-pg="home">Go back</button></p></div>';
    return;
  }
  const task = isTaskItem(x);
  if (pg.built !== x.id) buildPage(x);
  const name = rawName(x), ti = $('pgTitle');
  if (document.activeElement !== ti && !pg.titleT && ti.value !== name) { ti.value = name; fitTitle(); }
  const body = (task ? x.note : x.body) || '';
  if (!pg.saveT && body !== pg.body && !$('pgEd').contains(document.activeElement)) mountEditor(body);
  $('pgIco').innerHTML = task ? '<button type="button" class="pgtick' + (S.done.has(x.id) ? ' on' : '') + '" data-pg="tick" aria-pressed="' + S.done.has(x.id) + '" aria-label="' + (S.done.has(x.id) ? 'Done. Tap to put it back in your open tasks' : 'Mark as done') + '">' + checkSVG + '</button>'
    : isEntry(x) ? '<button type="button" class="pgicon" data-pg="eicon" title="Change the icon" aria-label="Change the icon">' + itemIco(x) + '</button>'
    : '<button type="button" class="pgicon" data-pg="look" title="Change the icon and colour" aria-label="Change the icon and colour">' + ico(x) + '</button>';
  const props = $('pgProps'), fa = document.activeElement;
  const typing = fa && props.contains(fa) && fa.matches('input:not([type=checkbox]), textarea, select');
  if (!typing && !document.querySelector('.dtp')) {
    const was = fa && props.contains(fa) && fa.dataset ? fa.dataset.pg || fa.id : null, wasId = fa && fa.dataset ? fa.dataset.id || '' : '';
    props.innerHTML = pageProps(x);
    if (task) { planWire(props, 'pgPs', 'Planned start', () => pageDates()); planWire(props, 'pgPe', 'Due', () => pageDates()); }
    if (was) { const el = [...props.querySelectorAll('[data-pg],[id]')].find(e => (e.dataset.pg || e.id) === was && (e.dataset.id || '') === wasId); if (el) el.focus({ preventScroll: true }); }
  }
  const y = window.scrollY, act = document.activeElement;
  const keep = act && act.matches && act.matches('#pgMore .pgadd') ? { k: act.dataset.pg, v: act.value, a: act.selectionStart, b: act.selectionEnd } : null;
  $('pgMore').innerHTML = pageSections(x);
  if (keep) { const el = $('pgMore').querySelector('.pgadd[data-pg="' + keep.k + '"]'); if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.a, keep.b); } catch (e) { /* ignore */ } } }
  if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  $('pgCrumbs').innerHTML = pageCrumbs(x);
  document.title = (name || 'Untitled') + ' · Time tree';
}
function pageDates() {
  const q = s => $('pgProps').querySelector(s);
  const ps = q('#pgPs').value, pe = q('#pgPe').value;
  pageSave({ ps, pe, pst: ps ? q('#pgPsT').dataset.hm : '', pet: pe ? q('#pgPeT').dataset.hm : '' });
}
function taskMenu(id) {
  const t = pageItem(id); if (!t) return;
  const open = S.tasks.has(id), items = [];
  if (open) items.push(['Mark as done', () => tick(id)]); else items.push(['Put back in open tasks', () => { untick(id); toast('Back in your open tasks.'); }]);
  if (open && t.timed) items.push([runList().some(r => r.k === id) ? 'Stop the timer' : 'Start the timer', () => toggleTaskTimer(id)]);
  if (open) items.push(['Add a subtask', () => editTask(null, { parents: [id], parent: id, acts: actsOf(t), a: t.a, timed: t.timed })]);
  if (open) items.push(['Make a copy', () => askCopyTask(id)]);
  if (open) items.push(['Edit in a window', () => editTask(id)]);
  items.push(['Delete', () => {
    if (!open) { confirmSheet('Delete “' + t.title + '”?', 'It’s a finished task. Time tracked on it stays in your history.', [{ label: 'Delete', cls: 'warn', fn: () => Store.delDone(id) }]); return; }
    const n = T.descendants(id, taskKids()).size;
    confirmSheet('Delete “' + t.title + '”?', (n ? 'Its ' + plural(n, 'subtask') + ' are deleted too. ' : '') + 'Time already tracked on it stays in your history.', [{ label: 'Delete', cls: 'warn', fn: () => deleteTask(id) }]);
  }, 'warn']);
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
    openPicker({ title: 'What the task belongs to', types: ['activity', 'project', 'category'], values, back,
      onChange: () => { const y = pageItem(pg.id); if (y) pageSave(withActs(y, values)); } });
  } else if (kind === 'tpars') {
    const ex = new Set([x.id, ...T.descendants(x.id, taskKids())]);
    const values = parentsOf(x).filter(y => S.tasks.has(y) && !ex.has(y));
    openPicker({ title: 'Inside which tasks', types: ['task'], exclude: ex, values, back,
      onChange: () => { const y = pageItem(pg.id); if (y) pageSave(withParents(y, values)); } });
  }
  void task;
}
$('pgTop').addEventListener('click', e => {
  const b = e.target.closest('[data-pg]'); if (!b) return;
  const d = b.dataset.pg;
  if (d === 'home' || d === 'back') pageBack();
  else if (d === 'open') { pageFlush(); openPage(b.dataset.id); }
  else if (d === 'menu') { const x = pageItem(pg.id); if (x) { if (isTaskItem(x)) taskMenu(x.id); else if (isEntry(x)) entryMenu(x.id); else nodeMenu(x.id); } }
  else if (d === 'opendb') { const x = pageItem(pg.id); if (x) { pageFlush(); openDb(dbIdOf(x)); } }
});
function entryMenu(id) {
  const e = S.entries.get(id); if (!e) return;
  menuSheet(e.title || 'Untitled', [
    ['Make a copy', () => { const c = T.entry({ ...e, id: T.uid('e'), title: copyName(e.title || 'Untitled'), created: now(), updated: now(), ord: { ...(e.ord || {}), '#db': okey(e, '#db') + 0.5 } }); Store.putEntry(c); toast('Copy made: “' + c.title + '”.', 'Undo', () => Store.delEntry(c.id)); }],
    ['Open the database', () => openDb(e.db)],
    ['Delete', () => confirmSheet('Delete “' + (e.title || 'Untitled') + '”?', 'Its page goes too.', [{ label: 'Delete', cls: 'warn', fn: () => { const back = { ...e }; Store.delEntry(id); toast('Deleted.', 'Undo', () => Store.putEntry(back)); } }]), 'warn']]);
}
dragWire($('pg')); dragWire($('dbv'));
$('pg').addEventListener('click', e => {
  const t = e.target.closest('[data-do]');
  if (t && !t.closest('.sheet')) { // task rows on the page
    const d = t.dataset.do, id = t.dataset.id;
    if (d === 'tick') tick(id); else if (d === 'play') toggleTaskTimer(id); else if (d === 'task') { pageFlush(); openPage(id); }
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
  else if (d === 'rmpar') pageSave(withParents(x, parentsOf(x).filter(y => y !== id)));
  else if (d === 'rmact') pageSave(withActs(x, actsOf(x).filter(y => y !== id)));
  else if (d === 'finish') pageSave({ finished: x.finished ? null : now() });
  else if (d === 'timer') toggleActivity(x.id);
  else if (d === 'ttimer') toggleTaskTimer(x.id);
  else if (d === 'actgo') toggleActivity(id);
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
    if (ps && pe && pe < ps) { toast('The planned end is before the start.'); el.value = el.dataset.pg === 'ps' ? x.ps : x.pe; return; }
    pageSave({ ps, pe }); el.blur();
  } else if (el.matches('[data-pg=timed]')) pageSave({ timed: el.checked });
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
function draw() {
  if (drag) return; // dragEnd draws
  drawSync();
  if (ui.view === 'track') { drawNow(); drawTree(); drawToday(); }
  else if (ui.view === 'groups') drawGroups();
  else if (ui.view === 'tasks') drawTasks();
  else if (ui.view === 'notes') drawNotes();
  else if (ui.view === 'history') drawHist();
  else if (ui.view === 'totals') drawTotals();
  else if (ui.view === 'page') drawPage();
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
  const list = actList().filter(a => !hiddenBy(a) && (!q || pkNorm(a.name + ' ' + where(a)).includes(q)));
  box.innerHTML = list.length ? list.map(a => activityRow(a, 0, 0, false, tot, runAct, runUp, openTasks, where(a), '#act')).join('')
    : '<p class="empty">' + (q ? 'No activity matches “' + esc($('find').value.trim()) + '”.' : 'No activities yet. Use “Add an activity”. You can sort them into categories and projects from the Groups tab.') + '</p>';
  drawSelBar('a');
}

/* ---------- selecting several activities or tasks ---------- */
// kind 'a': activities (Activities tab), 'k': open tasks (Tasks tab)
const SELS = {
  a: { key: 'asel', bar: 'aBar', btn: 'aSelBtn', help: 'aSelHelp', view: 'v-track', rows: () => [...document.querySelectorAll('#tree .node[data-id]')].map(x => x.dataset.id), has: id => S.nodes.has(id), word: ['activity', 'activities'] },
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
    h += '<button type="button" class="btn sm" data-sb="move"' + off + '>Move to…</button><button type="button" class="btn sm" data-sb="copy"' + off + '>Copy</button>' +
      '<button type="button" class="btn sm" data-sb="arch"' + off + '>' + (allArch ? 'Unarchive' : 'Archive') + '</button>';
  } else {
    h += '<button type="button" class="btn sm" data-sb="tick"' + off + '>Mark as done</button><button type="button" class="btn sm" data-sb="move"' + off + '>Move to…</button><button type="button" class="btn sm" data-sb="copy"' + off + '>Copy</button>' +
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
  else bulkTasks(w);
}
function bulkActs(w) {
  const list = [...ui.asel].map(id => S.nodes.get(id)).filter(Boolean); if (!list.length) return;
  const ids = new Set(list.map(a => a.id));
  const n = list.length, what = plural(n, 'activity', 'activities');
  if (w === 'copy') { // each one, just itself, right after the original
    const made = []; for (const a of list) { const c = copyNode(a.id, false); if (c) made.push(c); }
    ui.asel.clear();
    copyDone('Copied ' + what + '.', made, []);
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
    if (ses) confirmSheet('Delete ' + what + '?', 'They have ' + plural(ses, 'session') + ', and deleting them deletes those too. Archiving hides them and keeps their history.' + extra,
      [{ label: 'Delete with their sessions', cls: 'warn', fn: () => { for (const a of list) deleteNode(a.id, true); done(); toast(what + ' deleted.'); } },
       { label: 'Archive instead', cls: 'pri', fn: () => { for (const a of list) putNode({ ...a, arch: true }); toast(what + ' archived.'); } }]);
    else confirmSheet('Delete ' + what + '?', 'They have no sessions.' + extra, [{ label: 'Delete', cls: 'warn', fn: () => { for (const a of list) deleteNode(a.id, false); done(); toast(what + ' deleted.'); } }]);
  }
}
function bulkTasks(w) {
  const list = [...ui.ksel].map(id => S.tasks.get(id)).filter(Boolean); if (!list.length) return;
  const n = list.length, what = plural(n, 'task');
  const withSubs = () => { const all = new Set(); const kk = taskKids(); for (const t of list) { all.add(t.id); for (const d of T.descendants(t.id, kk)) all.add(d); } return [...all].map(id => S.tasks.get(id)).filter(Boolean); };
  if (w === 'copy') { // each one with its subtasks (a subtask whose task is also selected comes along with it)
    const kk = taskKids(), inSel = new Set(); for (const t of list) for (const d of T.descendants(t.id, kk)) inSel.add(d);
    const tops = list.filter(t => !inSel.has(t.id)), before = new Set(S.tasks.keys());
    for (const t of tops) copyTask(t.id, true);
    ui.ksel.clear();
    const made = [...S.tasks.keys()].filter(id => !before.has(id));
    copyDone('Copied ' + plural(tops.length, 'task') + (made.length > tops.length ? ' with ' + plural(made.length - tops.length, 'subtask') : '') + '.', [], made);
  } else if (w === 'tick') {
    const all = withSubs(), at = now();
    for (const t of all) { const r = runList().find(q => q.k === t.id); if (r) stopTimer(r.id, at); Store.putDone({ ...t, done: at }); Store.delTask(t.id); }
    ui.ksel.clear();
    toast('Done: ' + plural(all.length, 'task') + '.', 'Undo', () => { for (const t of all) untick(t.id); toast('Back in your open tasks.'); });
  } else if (w === 'move') {
    openSheet('<h3 id="sheetTitle">Move ' + esc(what) + '</h3><form novalidate>' +
      '<label class="f">Belongs to<select id="mvTo">' + nodeOptions('', { top: 'Belongs to nothing' }) + '</select></label>' +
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
    openSheet('<h3 id="sheetTitle">Dates for ' + esc(what) + '</h3><form novalidate><p class="hint">Leave a date empty to remove it.</p>' +
      '<div class="two"><label class="f">Planned start<input type="date" id="bdS"></label><label class="f">Planned end (due)<input type="date" id="bdE"></label></div>' +
      '<p class="err" id="bdErr" hidden></p><div class="btns"><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Apply</button></div></form>', sh => {
      sh.querySelector('form').addEventListener('submit', ev => {
        ev.preventDefault();
        const ps = sh.querySelector('#bdS').value, pe = sh.querySelector('#bdE').value;
        if (ps && pe && pe < ps) { const er = sh.querySelector('#bdErr'); er.textContent = 'The end is before the start.'; er.hidden = false; return; }
        const before = list.map(t => ({ ...t }));
        onCloseFn = null; closeSheet();
        for (const t of list) putTask({ ...t, ps, pe });
        toast('Dates set for ' + what + '.', 'Undo', () => { for (const t of before) putTask(t); toast('Undone.'); });
      });
    });
  } else if (w === 'del') {
    const all = withSubs(), subs = all.length - n;
    confirmSheet('Delete ' + what + '?', (subs ? 'Their subtasks (' + subs + ') are deleted too. ' : '') + 'You can undo it right after.', [{ label: 'Delete', cls: 'warn', fn: () => {
      const before = all.map(t => ({ ...t }));
      for (const t of list) deleteTask(t.id);
      ui.ksel.clear();
      toast('Deleted ' + plural(before.length, 'task') + '.', 'Undo', () => { for (const t of before) putTask(t); toast('Tasks restored.'); });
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
      (p !== null ? ' data-k="n" data-p="' + esc(p) + '" data-d="' + d + '"' : '') + (key ? ' data-key="' + esc(key) + '"' : '') + ' style="--d:' + Math.min(d, 8) + '">' +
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
    const hits = nodes().filter(x => gShown(x) && (!kind ? true : kind === 'project' ? isProject(x) : isCat(x)) && x.name.toLowerCase().includes(q))
      .sort((a, b) => path(a.id).join('/').localeCompare(path(b.id).join('/')));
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
    const ch = (kids.get(x.id) || []).filter(gShown);
    const k = key + '/' + x.id, open = ch.length > 0 && !!exp[k];
    out.push(row(x, d, p, k, ch.length, open, line));
    if (open) for (const c of ch) walk(c, d + 1, x.id, k);
  };
  const section = (sk, title, list, rootKey, add, addLabel, empty) => {
    out.push(head(title, list.length, add, addLabel));
    if (!list.length) out.push('<p class="gempty">' + empty + '</p>');
    for (const x of list) walk(x, 0, rootKey, sk, inLine(x));
  };
  if (kind !== 'category') section('p', 'Projects', projRoots().filter(gShown), '#proj', 'project', 'Add a project', nFin && !ui.fin ? 'No open projects. Tap “Finished” above to see the finished ones.' : 'No projects yet.');
  if (kind !== 'project') section('c', 'Categories', catRoots().filter(gShown), '#cat', 'category', 'Add a category', 'No categories yet.');
  if (!kind) {
    const loose = (kids.get('') || []).filter(x => !isGroup(x) && gShown(x));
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

function drawTasks() {
  setOptions($('qAct'), nodeOptions(ui.qAct, { top: 'Belongs to nothing' }), S.nodes.has(ui.qAct) ? ui.qAct : '');
  $('qTimed').checked = !!ui.qTimed;
  setOptions($('tFilter'), nodeOptions(ui.tFilter, { top: 'All tasks' }), S.nodes.has(ui.tFilter) ? ui.tFilter : '');
  $('showDone').checked = !!ui.showDone;
  const filterIds = ui.tFilter && S.nodes.has(ui.tFilter) ? new Set([ui.tFilter, ...T.descendants(ui.tFilter, kidsMap())]) : null;
  const pass = t => !filterIds || actsOf(t).some(x => filterIds.has(x));
  const open = [...S.tasks.values()].filter(pass);
  const ids = new Set(open.map(t => t.id));
  const kids = new Map();
  for (const [p, l] of T.childrenMap(open)) kids.set(p, l.filter(t => ids.has(t.id)));
  const tt = taskTime();
  const n = now();
  const sections = { overdue: [], today: [], later: [], none: [] };
  for (const t of kids.get('') || []) sections[T.dueStatus(t, n)].push(t);
  // inside each section the tasks keep the order you give them (drag them, or Alt+↑/↓)
  const rows = (t, d, p) => { const ch = kids.get(t.id) || []; return taskRow(t, d, tt, ch.length > 0, false, p) + (ch.length && !ui.tclosed[t.id] ? ch.map(c => rows(c, d + 1, t.id)).join('') : ''); };
  const names = { overdue: 'Overdue', today: 'Today', later: 'Coming up', none: 'No date' };
  let html = '';
  for (const k of ['overdue', 'today', 'later', 'none']) {
    if (!sections[k].length) continue;
    html += '<div class="sec' + (k === 'overdue' ? ' over' : '') + '">' + names[k] + ' <span>' + sections[k].length + '</span></div>' + sections[k].map(t => rows(t, 0, '')).join('');
  }
  $('tlist').innerHTML = html || '<p class="empty">' + (!S.ready ? 'Loading…' : filterIds ? 'No open tasks here.' : 'No open tasks. Add one above, written however you like.') + '</p>';
  if (ui.showDone) {
    const done = [...S.done.values()].filter(pass).sort((a, b) => b.done - a.done);
    $('tdone').innerHTML = '<div class="sec">Finished <span>' + done.length + '</span></div>' + (done.length ? done.slice(0, ui.doneN).map(t =>
      '<div class="task done"><button type="button" class="tick" data-do="untick" data-id="' + esc(t.id) + '" aria-label="Mark “' + esc(t.title) + '” as not done"><i></i></button>' +
      '<button type="button" class="tb" data-do="donesheet" data-id="' + esc(t.id) + '"><span class="tt">' + esc(t.title) + listNo(t) + '</span><span class="tm">Done ' + esc(shortDay(t.done)) + ' at ' + esc(hm(t.done)) + (actsOf(t).some(x => S.nodes.has(x)) ? ' · ' + esc(actsOf(t).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ')) : '') +
      (tt.get(t.id) ? ' · ⏱ ' + T.fmtDur(tt.get(t.id)) : '') + '</span></button></div>').join('') +
      (done.length > ui.doneN ? '<button type="button" class="btn" data-do="moredone" style="margin-top:10px">Show more</button>' : '') : '<p class="hint">None yet.</p>');
  } else $('tdone').innerHTML = '';
  drawSelBar('k');
}

function drawNotes() {
  const q = ui.nq.trim().toLowerCase();
  const list = [...S.notes.values()].filter(n => !q || (n.title + '\n' + n.body).toLowerCase().includes(q)).sort((a, b) => b.updated - a.updated);
  $('nlist').innerHTML = list.length ? '<div class="ncards">' + list.map(n => {
    const ls = linksOf(n).filter(x => S.nodes.has(x)), l = ls.length ? S.nodes.get(ls[0]) : null;
    const cover = T.noteImages(n.body)[0];
    return '<button type="button" class="ncard" data-note="' + esc(n.id) + '">' + (cover ? '<img class="ncover" data-img="' + esc(cover) + '" alt="">' : '') + '<b>' + esc(n.title || 'Untitled note') + '</b><p>' + esc(T.notePreview(n.body, 160) || 'Empty') + '</p>' +
      '<small>' + (l ? '<span class="tag" style="--c:' + T.safeColor(l.color) + '">' + esc(l.name) + '</span> ' + (ls.length > 1 ? '+' + (ls.length - 1) + ' ' : '') : '') + esc(shortDay(n.updated)) + '</small></button>';
  }).join('') + '</div>' : '<p class="empty">' + (!S.ready ? 'Loading…' : q ? 'No note matches “' + esc(q) + '”.' : 'No notes yet. A note can stand alone, or be linked to a group, a project or an activity.') + '</p>';
  fillImages($('nlist'));
}

// Records: every session (of an activity, or of a task with a timer), and every task ticked off without a timer.
function records() {
  const out = [], withSes = new Set();
  for (const r of S.sessions.values()) { out.push({ key: 's:' + r.id, kind: 's', type: r.k ? 'task' : 'activity', at: r.s, a: r.a, r }); if (r.k) withSes.add(r.k); }
  for (const t of S.done.values()) if (!withSes.has(t.id)) out.push({ key: 'd:' + t.id, kind: 'd', type: 'task', at: t.done, a: t.a, t });
  return out.sort((x, y) => y.at - x.at);
}
function recHTML(x, sel) {
  const typ = x.type === 'task' ? 'Task' : 'Activity', tcls = x.type === 'task' ? 't-task' : 't-act';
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
    time = 'Done at ' + hm(t.done); dur = '—';
    extra = t.note ? esc(T.notePreview(t.note, 120)) : '';
    icon = ico(a || { name }, true);
  }
  return '<button type="button" class="rec" data-key="' + esc(x.key) + '" data-day="' + T.dayKey(x.at) + '"' + (sel ? ' aria-pressed="' + sel.has(x.key) + '"' : '') + '>' +
    '<span class="box"></span><span class="ty ' + tcls + '">' + typ + '</span>' + icon +
    '<span class="nm">' + esc(name) + listNo(x.kind === 's' ? x.r : x.t) + '<small><span class="ty2 ' + tcls + '">' + typ + '</span>' + (sub ? ' ' + esc(sub) : '') + '</small></span>' +
    '<span class="tm">' + time + '</span><span class="du">' + dur + '</span><span class="ex">' + extra + '</span></button>';
}
function drawHist() {
  setOptions($('hAct'), nodeOptions(ui.hAct, { top: 'All activities and groups' }), S.nodes.has(ui.hAct) ? ui.hAct : '');
  $('hType').value = ui.hType || '';
  let list = records();
  if (ui.hAct && S.nodes.has(ui.hAct)) { const ids = new Set([ui.hAct, ...T.descendants(ui.hAct, kidsMap())]); list = list.filter(x => (x.kind === 's' ? sesActs(x.r) : actsOf(x.t)).some(y => ids.has(y))); }
  if (ui.hType) list = list.filter(x => x.type === ui.hType);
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
  $('hist').innerHTML = days.size ? head + [...days.values()].map(xs => {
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

/* ---------- a task ticked off without a timer ---------- */
function doneSheet(id) {
  const t = S.done.get(id); if (!t) return;
  let at = t.done;
  openSheet('<h3 id="sheetTitle">Finished task' + (t.no ? ' ' + idNo(t) : '') + '</h3><form novalidate><p style="margin:0 0 4px"><b>' + esc(t.title) + '</b> <span class="ty2 t-task">Task</span></p>' +
    '<p class="hint">' + esc(actsOf(t).filter(x => S.nodes.has(x)).map(x => path(x).join(' › ')).join(' · ') || 'No activity') + '</p>' +
    dtField('dAt', 'Finished at') +
    '<p class="hint" style="margin-top:-4px">It’s the moment you ticked the task, unless you change it here.</p>' +
    (t.note ? '<p>' + esc(t.note) + '</p>' : '') +
    '<p class="err" id="dErr" hidden></p>' +
    '<div class="btns"><button type="button" class="btn warn left" id="dDel">Delete</button><button type="button" class="btn" id="dUn">Mark as not done</button><button type="button" class="btn" data-x>Cancel</button><button type="submit" class="btn pri">Save</button></div></form>', sh => {
    const q = x => sh.querySelector(x);
    const late = () => at > now() + 60000;
    const show = () => { setDT(q('#dAt'), at); q('#dErr').textContent = 'That time is in the future.'; q('#dErr').hidden = !late(); };
    q('#dAt').addEventListener('click', async () => { const v = await pickDateTime(at, 'Finished at'); if (v == null || !sh.isConnected) return; at = v; show(); });
    q('form').addEventListener('click', ev => {
      const b = ev.target.closest('.qrow button'); if (!b) return;
      if (b.dataset.qm) at += (+b.dataset.qm) * 60000; else if (b.hasAttribute('data-qnow')) at = now();
      show();
    });
    q('form').addEventListener('submit', ev => {
      ev.preventDefault();
      if (late()) { show(); return; }
      onCloseFn = null; closeSheet();
      const cur = S.done.get(id); if (!cur || at === cur.done) return;
      Store.putDone({ ...cur, done: at });
      toast('Finished time changed to ' + dayTitle(at) + ' at ' + hm(at) + '.', 'Undo', () => Store.putDone(cur));
    });
    show();
    sh.querySelector('#dUn').addEventListener('click', () => { onCloseFn = null; closeSheet(); untick(id); toast('Back in your tasks: ' + t.title, 'Undo', () => tick(id)); });
    sh.querySelector('#dDel').addEventListener('click', () => confirmSheet('Delete this task?', '“' + t.title + '” is removed from your records.', [{ label: 'Delete', cls: 'warn', fn: () => { Store.delDone(id); toast('Task deleted.', 'Undo', () => Store.putDone(t)); } }]));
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
  confirmSheet('Delete ' + plural(n, 'record') + '?', 'You can undo it right after.', [{ label: 'Delete', cls: 'warn', fn: () => {
    const bs = ses.map(r => ({ ...r })), bd = done.map(t => ({ ...t }));
    for (const r of ses) Store.delSession(r.id);
    for (const t of done) Store.delDone(t.id);
    ui.sel.clear(); ui.selLast = null;
    toast('Deleted ' + plural(n, 'record') + '.', 'Undo', () => { for (const r of bs) Store.putSession(r); for (const t of bd) Store.putDone(t); toast('Records restored.'); });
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
function drawTotals() {
  $('tRange').innerHTML = RANGES.map(([k, l]) => '<button type="button" data-r="' + k + '" aria-pressed="' + (ui.range === k) + '">' + l + '</button>').join('');
  $('tCustom').hidden = ui.range !== 'custom';
  if (ui.range === 'custom') {
    if (!ui.from) ui.from = T.dayKey(T.monthStart(now()));
    if (!ui.to) ui.to = todayStr();
    if (document.activeElement !== $('tFrom')) $('tFrom').value = ui.from;
    if (document.activeElement !== $('tTo')) $('tTo').value = ui.to;
  }
  const [f, t] = rangeBounds();
  const ses = liveSessions();
  const own = T.ownTotals(ses, f, t, sesActs);
  const kids = kidsMap();
  const tot = totalsOnce(ses, f, t);
  const cnt = T.rollupOnce(S.nodes, [...S.done.values()].filter(x => x.done >= f && x.done < t).map(x => ({ ids: actsOf(x), v: 1 })));
  const grand = ses.reduce((a, r) => a + Math.max(0, Math.min(r.e, t) - Math.max(r.s, f)), 0);
  const nSes = ses.filter(r => Math.min(r.e, t) > Math.max(r.s, f)).length;
  const nDone = [...S.done.values()].filter(x => x.done >= f && x.done < t).length;
  const has = id => (tot.get(id) || 0) > 0 || (cnt.get(id) || 0) > 0;
  const top = (kids.get('') || []).filter(a => has(a.id)).sort((a, b) => (tot.get(b.id) || 0) - (tot.get(a.id) || 0));
  const best = top[0];
  $('tSum').innerHTML = '<div><span class="big">' + T.fmtDur(grand) + '</span><small>tracked</small></div>' +
    '<div><span class="big mid">' + nSes + '</span><small>' + (nSes === 1 ? 'session' : 'sessions') + '</small></div>' +
    '<div><span class="big mid">' + nDone + '</span><small>tasks done</small></div>' +
    (best && tot.get(best.id) ? '<div><span class="big mid">' + esc(best.name) + '</span><small>largest, ' + T.fmtDur(tot.get(best.id)) + '</small></div>' : '');
  const out = [];
  const walk = (list, d) => {
    for (const a of list) {
      const tv = tot.get(a.id) || 0, cv = cnt.get(a.id) || 0;
      const ch = (kids.get(a.id) || []).filter(c => has(c.id)).sort((x, y) => (tot.get(y.id) || 0) - (tot.get(x.id) || 0));
      const open = !!ui.topen[a.id];
      const pct = grand ? Math.round(1000 * tv / grand) / 10 : 0;
      const ownT = own.get(a.id) || 0;
      const small = [pct + '%'];
      if (cv) small.push(plural(cv, 'task') + ' done');
      if (ch.length && ownT) small.push(T.fmtDur(ownT) + ' directly');
      out.push('<div class="tn" data-id="' + esc(a.id) + '" style="--d:' + Math.min(d, 8) + ';--c:' + T.safeColor(a.color) + '">' +
        (ch.length ? '<button type="button" class="chev" data-act="chev" aria-expanded="' + open + '" aria-label="' + (open ? 'Collapse ' : 'Expand ') + esc(a.name) + '">' + chevSVG + '</button>' : '<span></span>') +
        '<span class="tl">' + ico(a, true) + esc(a.name) + '</span><span class="tv">' + T.fmtDur(tv) + '<small>' + esc(small.join(' · ')) + '</small></span>' +
        '<span class="barw"><i style="width:' + Math.max(pct, 0.5) + '%"></i></span></div>');
      if (open) walk(ch, d + 1);
    }
  };
  walk(top, 0);
  const loose = ses.filter(r => !sesActs(r).some(x => S.nodes.has(x))).reduce((a, r) => a + Math.max(0, Math.min(r.e, t) - Math.max(r.s, f)), 0);
  if (loose) out.push('<div class="tn" style="--c:#888"><span></span><span class="tl">' + ico({ name: '?' }, true) + 'No activity</span><span class="tv">' + T.fmtDur(loose) + '</span><span class="barw"><i style="width:' + Math.max(grand ? 100 * loose / grand : 0, 0.5) + '%"></i></span></div>');
  $('tTree').innerHTML = out.length ? out.join('') : '<p class="empty">' + (S.ready ? 'Nothing tracked in this period.' : 'Loading…') + '</p>';

  const projects = nodes().filter(isProject).sort((a, b) => (a.finished ? 1 : 0) - (b.finished ? 1 : 0) || (b.finished || 0) - (a.finished || 0) || a.name.localeCompare(b.name));
  const allTot = totalsOnce(ses, 0, now() + 1);
  const span = (a, b) => plural(Math.max(1, Math.round((b - a) / T.DAY) + 1), 'day');
  $('projects').innerHTML = projects.length ? '<div class="scroll"><table class="pj stack"><thead><tr><th>Project</th><th>Status</th><th>Planned</th><th>Actual</th><th>Time</th></tr></thead><tbody>' +
    projects.map(p => {
      const planned = p.ps || p.pe ? (p.ps ? T.fmtDate(p.ps, true) : '…') + ' → ' + (p.pe ? T.fmtDate(p.pe, true) : '…') + (p.ps && p.pe ? '<small>' + span(T.dateMs(p.ps), T.dateMs(p.pe)) + '</small>' : '') : '—';
      const st = p.started ? T.dateMs(p.started) : NaN;
      const actual = (p.started ? T.fmtDate(p.started, true) : '…') + ' → ' + (p.finished ? esc(new Date(p.finished).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })) : 'now') +
        (Number.isFinite(st) ? '<small>' + span(st, T.dayStart(p.finished || now())) + (p.finished ? '' : ' so far') + '</small>' : '');
      const status = p.finished ? '<span class="badge fin">Finished</span>' : (p.pe && T.dateMs(p.pe) < T.dayStart(now()) ? '<span class="badge" style="color:var(--coralink)">Past planned end</span>' : '<span class="badge proj">In progress</span>');
      return '<tr><td data-l="Project"><b>' + esc(p.name) + '</b></td><td data-l="Status">' + status + '</td><td data-l="Planned">' + planned + '</td><td data-l="Actual">' + actual + '</td><td data-l="Time">' + T.fmtDur(allTot.get(p.id) || 0) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="hint">No projects yet. To make one, add a group and choose “Project”.</p>';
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
  const n = e.target.closest('[data-note]'); if (n) { openNote(n.dataset.note); return; }
  const tg = e.target.closest('[data-tagid]'); if (tg) { editTag(tg.dataset.tagid); }
});
$('find').addEventListener('input', render);
$('addNode').addEventListener('click', () => { if (guard()) editNode(null, { kind: 'activity' }); });
$('showArch').addEventListener('change', e => { ui.arch = e.target.checked; saveUI(); render(); });
$('showFin').addEventListener('change', e => { ui.fin = e.target.checked; saveUI(); render(); });

$('qadd').addEventListener('submit', e => {
  e.preventDefault();
  if (!guard()) return;
  const title = $('qTitle').value.trim();
  if (!title) { $('qTitle').focus(); return; }
  addTask({ title, a: $('qAct').value || null, timed: $('qTimed').checked });
  $('qTitle').value = ''; $('qTitle').focus();
});
$('qAct').addEventListener('change', e => { ui.qAct = e.target.value; saveUI(); });
$('qTimed').addEventListener('change', e => { ui.qTimed = e.target.checked; saveUI(); });
$('tFilter').addEventListener('change', e => { ui.tFilter = e.target.value; saveUI(); render(); });
$('showDone').addEventListener('change', e => { ui.showDone = e.target.checked; ui.doneN = 40; saveUI(); render(); });
const taskClicks = e => {
  const b = e.target.closest('[data-do]'); if (!b || b.closest('.sheet')) return;
  const d = b.dataset.do, id = b.dataset.id;
  if (d === 'ksel') { toggleSel2('k', id, e.shiftKey); return; }
  if (d === 'tick') tick(id);
  else if (d === 'untick') { untick(id); toast('Back in your open tasks.'); }
  else if (d === 'donesheet') doneSheet(id);
  else if (d === 'play') toggleTaskTimer(id);
  else if (d === 'task') openPage(id);
  else if (d === 'tchev') { ui.tclosed[id] = !ui.tclosed[id]; saveUI(); render(); }
  else if (d === 'moredone') { ui.doneN += 40; render(); }
};
$('tlist').addEventListener('click', taskClicks);
$('tdone').addEventListener('click', taskClicks);

$('nq').addEventListener('input', e => { ui.nq = e.target.value; render(); });
$('addNote').addEventListener('click', () => openNote(null, null));

$('hAct').addEventListener('change', e => { ui.hAct = e.target.value; ui.hDays = 14; saveUI(); render(); });
$('hType').addEventListener('change', e => { ui.hType = e.target.value; ui.hDays = 14; saveUI(); render(); });
$('hAdd').addEventListener('click', () => editSession(null, { a: ui.hAct || null }));
$('hSel').addEventListener('click', () => { ui.sel = new Set(); ui.selLast = null; drawHist(); });
$('aSelBtn').addEventListener('click', () => { ui.asel = new Set(); ui.aLast = null; render(); });
$('kSelBtn').addEventListener('click', () => { ui.ksel = new Set(); ui.kLast = null; render(); });
$('aBar').addEventListener('click', e => selBarClick('a', e));
$('kBar').addEventListener('click', e => selBarClick('k', e));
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

$('tRange').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; ui.range = b.dataset.r; saveUI(); render(); });
$('tFrom').addEventListener('change', e => { ui.from = e.target.value; saveUI(); render(); });
$('tTo').addEventListener('change', e => { ui.to = e.target.value; saveUI(); render(); });
$('tTree').addEventListener('click', e => { const b = e.target.closest('[data-act=chev]'); if (!b) return; const id = b.closest('.tn').dataset.id; ui.topen[id] = !ui.topen[id]; saveUI(); render(); });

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
  const withSes = new Set([...S.sessions.values()].filter(r => r.k).map(r => r.k));
  const done = [...S.done.values()].filter(t => t.done >= from && !withSes.has(t.id));
  if (!list.length && !done.length) { toast('No records in that period.'); return; }
  download('time-tree-records-' + todayStr() + '.csv', T.recordsCSV(list, done, S.nodes, S.tags, id => (S.tasks.get(id) || S.done.get(id) || {}).no), 'text/csv');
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
// The icon pictures come from two fonts downloaded from Google. Until a font has arrived (slow or no connection),
// icons show their first letter; as soon as it arrives, even minutes later, the pictures come back.
const watchFont = (font, text, cls) => {
  const fs = document.fonts, fam = font.replace(/^\S+\s+/, '').replace(/["']/g, '');
  const has = () => { try { return [...fs].some(f => f.status === 'loaded' && f.family.replace(/["']/g, '') === fam); } catch (e) { return false; } };
  const set = () => { document.body.classList.toggle(cls, !has()); };
  fs.load(font, text).then(set, set);
  setTimeout(set, 6000);
  fs.addEventListener('loadingdone', () => { if (has()) document.body.classList.remove(cls); });
  addEventListener('online', () => { if (!has()) fs.load(font, text).then(set, set); });
};
try {
  if (document.fonts && document.fonts.load) {
    watchFont('20px "Material Icons"', 'brush', 'nomi');
    watchFont('24px "Material Symbols Rounded"', 'home', 'noms');
  }
} catch (e) { /* keep icons as they are */ }

/* ---------- routing and start ---------- */
const VIEWS = ['groups', 'track', 'tasks', 'history', 'notes', 'dbs', 'totals', 'data'];
let routed = false;
function route() {
  const h = location.hash.slice(1), start = look().start;
  if (h.startsWith('db/')) { // one database, as a table
    const id = decodeURIComponent(h.slice(3));
    if (ui.view === 'page') { pageFlush(); pg.id = null; pg.built = null; pg.ed = null; $('v-page').hidden = true; $('pg').innerHTML = ''; }
    if (dbState.id !== id || ui.view !== 'db') { dbState = { id, built: null, q: dbState.id === id ? dbState.q : '' }; window.scrollTo(0, 0); }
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
    $('v-db').hidden = true; dbState.built = null;
    if (pg.id !== id) { pageFlush(); pg.id = id; pg.built = null; window.scrollTo(0, 0); }
    ui.view = 'page'; routed = true; ui.sel = null; ui.asel = null; ui.ksel = null;
    $('ptitle').hidden = true;
    for (const v of VIEWS) $('v-' + v).hidden = true;
    $('v-page').hidden = false;
    for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === ui.pageFrom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    render();
    return;
  }
  if (ui.view === 'page') { pageFlush(); pg.id = null; pg.built = null; pg.ed = null; $('v-page').hidden = true; $('pg').innerHTML = ''; }
  $('v-db').hidden = true; dbState.built = null;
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
  for (const v of VIEWS) $('v-' + v).hidden = v !== ui.view;
  for (const a of document.querySelectorAll('.tabs a')) { if (a.dataset.v === ui.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  const curTab = document.querySelector('.tabs a[aria-current=page]');
  if (curTab) { const nav = curTab.parentElement; const l = curTab.offsetLeft, r = l + curTab.offsetWidth; if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = l - 16; }
  render();
}
addEventListener('hashchange', route);

/* ---------- appearance (Data → Appearance; kept on this device) ---------- */
const LOOK0 = { mode: 'auto', theme: 'default', accent: '#2383e2', font: 'default', size: 'm', density: 'cozy', icons: 'soft', width: 'normal', nav: 'side', pnav: 'top', hide: [], start: 'last' };
const ACCENTS = [['#2383e2', 'Blue'], ['#0a6aa1', 'Sea'], ['#0f7b6c', 'Teal'], ['#448361', 'Green'], ['#9065b0', 'Purple'], ['#c14c8a', 'Pink'],
  ['#d44c47', 'Red'], ['#e0603a', 'Coral'], ['#d9730d', 'Orange'], ['#9f6b53', 'Brown'], ['#55534e', 'Graphite']];
const THEMES = [['default', 'Default', '#ffffff,#191919', '#f7f7f5,#202020', '#37352f,#e6e5e3'], ['warm', 'Warm', '#fbf9f5,#1c1a17', '#f3efe7,#23201c', '#3d3731,#ece6dc'],
  ['sea', 'Sea', '#f8fbfd,#0b141c', '#e8f1f7,#0f1d29', '#0b1a24,#e6f0f6'], ['rose', 'Rose', '#fffafa,#1b1517', '#faedf0,#241b1e', '#3b2e32,#f1e4e7'],
  ['forest', 'Forest', '#f9fbf8,#121814', '#ebf2e8,#18201a', '#26332a,#e2ece4'], ['lavender', 'Lavender', '#fbfaff,#16141d', '#efedfa,#1d1a28', '#2f2b3d,#e8e5f3']];
const look = () => { const L = { ...LOOK0, ...(ui.look || {}) }; if (!Array.isArray(L.hide)) L.hide = []; return L; };
function applyLook() {
  const L = look(), d = document.documentElement;
  // "data-lk-…" so these never clash with buttons inside the app that carry data-mode and the like
  for (const k of ['mode', 'theme', 'font', 'size', 'density', 'icons', 'width', 'nav', 'pnav']) { d.removeAttribute('data-' + k); d.setAttribute('data-lk-' + k, L[k]); }
  d.style.setProperty('--accent', T.safeColor(L.accent));
  for (const a of document.querySelectorAll('.tabs a')) a.hidden = a.dataset.v !== 'data' && L.hide.includes(a.dataset.v);
  requestAnimationFrame(() => {
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = getComputedStyle(document.body).backgroundColor;
  });
}
function setLook(k, v) { ui.look = { ...look(), [k]: v }; applyLook(); saveUI(); }
function openLook() {
  const seg = (k, opts, cls) => '<div class="lseg' + (cls ? ' ' + cls : '') + '" role="group">' + opts.map(([v, label, style]) =>
    '<button type="button" data-lk="' + k + '" data-v="' + v + '"' + (style ? ' style="' + style + '"' : '') + '>' + label + '</button>').join('') + '</div>';
  const tabs = [...document.querySelectorAll('.tabs a')].map(a => [a.dataset.v, a.querySelector('span').textContent]);
  openSheet('<h3 id="sheetTitle">Appearance</h3><p class="hint" style="margin:-6px 0 16px">Changes show right away. They’re kept on this device, so your phone and computer can each look their own way.</p>' +
    '<div class="lk"><span class="lkl">Mode</span>' + seg('mode', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['black', 'Black']]) + '</div>' +
    '<div class="lk"><span class="lkl">Theme</span><div class="lthemes">' + THEMES.map(([v, name, bg, side, ink]) =>
      '<button type="button" data-lk="theme" data-v="' + v + '" style="--pbg:light-dark(' + bg + ');--pside:light-dark(' + side + ');--pink:light-dark(' + ink + ')"><span class="pv"><i></i><b></b></span><span>' + name + '</span></button>').join('') + '</div></div>' +
    '<div class="lk"><span class="lkl">Accent colour</span><div class="lsw">' + ACCENTS.map(([c, name]) =>
      '<button type="button" data-lk="accent" data-v="' + c + '" style="background:' + c + ';--c:' + c + '" aria-label="' + name + '" title="' + name + '"></button>').join('') + '</div></div>' +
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
    const sync = () => {
      const L = look();
      for (const b of sh.querySelectorAll('[data-lk]')) b.setAttribute('aria-pressed', String(String(L[b.dataset.lk]).toLowerCase() === b.dataset.v.toLowerCase()));
      for (const c of sh.querySelectorAll('[data-tab]')) if (c.dataset.tab !== 'data') c.checked = !L.hide.includes(c.dataset.tab);
      sh.querySelector('#lkStart').value = L.start;
    };
    sh.addEventListener('click', e => { const b = e.target.closest('[data-lk]'); if (b) { setLook(b.dataset.lk, b.dataset.v); sync(); } });
    sh.addEventListener('change', e => {
      const c = e.target.closest('[data-tab]');
      if (c) { const hide = new Set(look().hide); if (c.checked) hide.delete(c.dataset.tab); else hide.add(c.dataset.tab); setLook('hide', [...hide]); }
      if (e.target.id === 'lkStart') setLook('start', e.target.value);
    });
    sh.querySelector('#lkReset').addEventListener('click', () => { ui.look = { ...LOOK0 }; applyLook(); saveUI(); sync(); toast('Back to the default look.'); });
    sync();
  }, { cls: 'lookm', noFocus: true });
}
$('lookBtn').addEventListener('click', openLook);
$('lookOpen').addEventListener('click', openLook);
applyLook();
setInterval(() => {
  for (const el of document.querySelectorAll('#now .run')) { const t = S.running.get(el.dataset.id); if (t) el.querySelector('.rt').textContent = T.fmtClock(now() - t.s); }
  for (const el of document.querySelectorAll('.play.on')) { const t = S.running.get(el.dataset.run); if (t) el.textContent = '■ ' + T.fmtClock(now() - t.s); }
}, 1000);
setInterval(() => { if (S.running.size) render(); }, 30000);
$('showArch').checked = !!ui.arch; $('showFin').checked = !!ui.fin; $('nq').value = ui.nq || '';
const pairHash = location.hash.startsWith('#connect=') ? location.hash : '';
if (pairHash) history.replaceState(null, '', location.pathname + location.search);
route();
Store.init().then(() => { if (pairHash) pairFromLink(Store.readPairLink(pairHash)); render(); });
}
