import * as C from './core.js';
import { S, bus, R } from './core.js';
import { NDEFS, CAT, mkNode, defShader, defGeo, defComp } from './ndefs.js';
import { h, icon, popup, num, color, check, btn, text } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const STYPE = { c: '#c7c729', f: '#a1a1a1', i: '#598c5c', b: '#cca6d6', s: '#63c763', g: '#00d6a3', m: '#c7c729' };
export function nodeEditor(kind) {
  const body = h('div', { class: 'ne' }); const world = h('div', { class: 'ne-w' }); const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ne-l'); world.append(svg); body.append(world);
  const view = { x: 20, y: 20, z: 1 }; let g = null; const head = []; let temp = null;
  const getG = () => {
    if (kind === 'comp') { if (!S.comp) S.comp = defComp(); return S.comp; }
    const o = S.active; if (!o) return null; if (kind === 'shader') return o.userData.bl.kind === 'MESH' ? C.matOf(o) : null;
    return o.userData.bl.gn || null;
  };
  const apply = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`; };
  function changed() {
    if (kind === 'shader') { const m = C.matOf(S.active); if (m) { C.syncMat(m); C.applyShadingAll(); } } else if (kind === 'geo') C.refreshObject(S.active);
    R.dirty(); bus.emit('nodes');
  }
  const sockPos = (n, s, d) => { const el = world.querySelector(`.sock[data-n="${n}"][data-s="${s}"][data-d="${d}"]`); if (!el) return null; const r = el.getBoundingClientRect(), w = world.getBoundingClientRect(); return [(r.left + r.width / 2 - w.left) / view.z, (r.top + r.height / 2 - w.top) / view.z]; };
  const path = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) / 2); return `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`; };
  function links() {
    svg.innerHTML = ''; if (!g) return;
    g.links.forEach((l) => { const a = sockPos(l.fn, l.fs, 'out'), b = sockPos(l.tn, l.ts, 'in'); if (!a || !b) return; const p = document.createElementNS(NS, 'path'); p.setAttribute('d', path(a, b)); const nd = g.nodes.find((x) => x.id === l.fn); const o = nd && NDEFS[kind][nd.t].out.find((q) => q.s === l.fs); p.setAttribute('stroke', STYPE[o ? o.t : 'f']); p.setAttribute('class', 'lk'); svg.append(p); });
    if (temp) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', path(temp.a, temp.b)); p.setAttribute('class', 'lk tmp'); svg.append(p); }
  }
  function draw() {
    world.querySelectorAll('.node,.nmsg').forEach((n) => n.remove()); g = getG();
    if (!g) { world.append(h('div', { class: 'nmsg' }, kind === 'shader' ? 'No material. Select a mesh and press New.' : 'No node tree. Press New.')); svg.innerHTML = ''; return; }
    g.nodes.forEach((n) => {
      const def = NDEFS[kind][n.t]; if (!def) return; const el = h('div', { class: 'node', style: { left: n.x + 'px', top: n.y + 'px' } });
      const hd = h('div', { class: 'nh', style: { background: CAT[def.c] } }, h('span', {}, def.n)); if (!/^(OUT|GOUT|COMP|GIN|RL)$/.test(n.t)) hd.append(h('span', { class: 'nx', onclick: (e) => { e.stopPropagation(); C.pushUndo('Delete Node'); g.nodes = g.nodes.filter((x) => x !== n); g.links = g.links.filter((l) => l.fn !== n.id && l.tn !== n.id); changed(); draw(); } }, icon('close', 9)));
      el.append(hd); hd.dataset.nid = n.id;
      def.out.forEach((o) => el.append(h('div', { class: 'nrow out' }, h('span', {}, o.n), h('span', { class: 'sock', 'data-n': n.id, 'data-s': o.s, 'data-d': 'out', style: { background: STYPE[o.t] } }))));
      def.in.forEach((i) => {
        const linked = g.links.some((l) => l.tn === n.id && l.ts === i.s); const row = h('div', { class: 'nrow in' });
        if (!i.field) row.append(h('span', { class: 'sock', 'data-n': n.id, 'data-s': i.s, 'data-d': 'in', style: { background: STYPE[i.t] } }));
        if (linked || ['g', 'm', 's'].includes(i.t)) row.append(h('span', { class: 'nl2' }, i.n));
        else if (i.t === 'c') row.append(color(i.n, n.v[i.s], (v) => { n.v[i.s] = v; changed(); }, () => C.pushUndo('Node')));
        else if (i.t === 'b') row.append(check(i.n, !!n.v[i.s], (v) => { C.pushUndo('Node'); n.v[i.s] = v; changed(); }));
        else row.append(num({ l: i.n, v: n.v[i.s], min: i.min ?? -Infinity, max: i.max ?? Infinity, slider: i.min !== undefined && i.max !== undefined, int: i.t === 'i', step: 0.02, start: () => C.pushUndo('Node'), cb: (v) => { n.v[i.s] = v; changed(); } }));
        el.append(row);
      });
      if (n.t === 'IMAGE') el.append(h('div', { class: 'nrow' }, h('span', { class: 'nl2' }, C.matOf(S.active) && C.matOf(S.active).tex ? 'Paint Texture' : 'Default checker')));
      world.append(el);
    }); requestAnimationFrame(links);
  }
  // Interaksi
  const ptr = new Map(); let mode = null;
  body.addEventListener('pointerdown', (e) => {
    const sock = e.target.closest('.sock'), nh = e.target.closest('.nh'), inp = e.target.closest('input,.num,.colrow,.chkrow'); if (e.target.closest('.nx')) return;
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 2) { mode = { t: 'pinch', d: pdist(), z: view.z }; return; }
    if (sock && g) {
      const n = +sock.dataset.n, s = sock.dataset.s, d = sock.dataset.d; body.setPointerCapture(e.pointerId);
      if (d === 'in') { const l = g.links.find((k) => k.tn === n && k.ts === s); if (l) { C.pushUndo('Unlink'); g.links = g.links.filter((k) => k !== l); mode = { t: 'link', n: l.fn, s: l.fs }; draw(); changed(); } else return; }
      else mode = { t: 'link', n, s }; return;
    }
    if (inp) return;
    if (nh && g) { const n = g.nodes.find((x) => x.id === +nh.dataset.nid); mode = { t: 'node', n, x: e.clientX, y: e.clientY, el: nh.parentElement }; body.setPointerCapture(e.pointerId); C.pushUndo('Move Node'); return; }
    mode = { t: 'pan', x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; body.setPointerCapture(e.pointerId);
  });
  const pdist = () => { const p = [...ptr.values()]; return p.length < 2 ? 1 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); };
  body.addEventListener('pointermove', (e) => {
    if (ptr.has(e.pointerId)) ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!mode) return;
    if (mode.t === 'pinch' && ptr.size >= 2) { view.z = Math.min(2, Math.max(0.35, (mode.z * pdist()) / mode.d)); apply(); links(); return; }
    if (mode.t === 'pan') { view.x = mode.vx + e.clientX - mode.x; view.y = mode.vy + e.clientY - mode.y; apply(); }
    else if (mode.t === 'node') { mode.n.x += (e.clientX - mode.x) / view.z; mode.n.y += (e.clientY - mode.y) / view.z; mode.x = e.clientX; mode.y = e.clientY; mode.el.style.left = mode.n.x + 'px'; mode.el.style.top = mode.n.y + 'px'; links(); }
    else if (mode.t === 'link') { const a = sockPos(mode.n, mode.s, 'out'), r = world.getBoundingClientRect(); if (a) { temp = { a, b: [(e.clientX - r.left) / view.z, (e.clientY - r.top) / view.z] }; links(); } }
  });
  const end = (e) => {
    ptr.delete(e.pointerId);
    if (mode && mode.t === 'link') {
      temp = null; const t = document.elementFromPoint(e.clientX, e.clientY); const so = t && t.closest && t.closest('.sock');
      if (so && so.dataset.d === 'in' && g) {
        const tn = +so.dataset.n, ts = so.dataset.s; if (tn !== mode.n) { const fd = g.nodes.find((x) => x.id === mode.n), td = g.nodes.find((x) => x.id === tn); const ot = NDEFS[kind][fd.t].out.find((q) => q.s === mode.s).t, it = NDEFS[kind][td.t].in.find((q) => q.s === ts).t;
          const ok = ot === it || ('cfi'.includes(ot) && 'cfib'.includes(it) && it !== 'b' && ot !== 'b'); if (ok) { C.pushUndo('Link'); g.links = g.links.filter((k) => !(k.tn === tn && k.ts === ts)); g.links.push({ fn: mode.n, fs: mode.s, tn, ts }); changed(); } }
      }
      draw();
    }
    if (mode && mode.t === 'node') { bus.emit('nodes'); } if (ptr.size < 2 && mode && mode.t === 'pinch') mode = null; if (ptr.size === 0) mode = null;
  };
  body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  body.addEventListener('wheel', (e) => { e.preventDefault(); view.z = Math.min(2, Math.max(0.35, view.z * (e.deltaY < 0 ? 1.1 : 0.9))); apply(); links(); }, { passive: false });
  // Header
  const addBtn = h('div', { class: 'hm', onclick: () => { if (!g) return; const keys = Object.keys(NDEFS[kind]).filter((k) => !/^(OUT|GOUT|COMP|GIN|RL)$/.test(k)); popup(addBtn, keys.map((k) => ({ l: NDEFS[kind][k].n, f: () => { C.pushUndo('Add Node'); const r = body.getBoundingClientRect(); g.nodes.push(mkNode(g, kind, k, (r.width / 2 - view.x) / view.z - 60, (r.height / 2 - view.y) / view.z - 40)); draw(); changed(); } }))); } }, 'Add');
  head.push(addBtn);
  if (kind === 'shader') head.push(btn('New', () => { const o = S.active; if (!o || o.userData.bl.kind !== 'MESH') return; C.pushUndo('New Material'); o.userData.bl.mat = C.newMat('Material'); C.applyShadingAll(); bus.emit('prop'); draw(); }));
  if (kind === 'geo') head.push(btn('New', () => { const o = S.active; if (!o || o.userData.bl.kind !== 'MESH') return; C.pushUndo('New Node Tree'); o.userData.bl.gn = defGeo(); C.refreshObject(o); draw(); }), check('Enabled', true, (v) => { const o = S.active; if (o && o.userData.bl.gn) { o.userData.bl.gn.on = v; C.refreshObject(o); } }));
  if (kind === 'comp') head.push(check('Use Nodes', S.useComp, (v) => { S.useComp = v; }));
  const off = [bus.on('select', draw), bus.on('scene', draw), bus.on('undo', draw)]; apply(); setTimeout(draw, 0);
  return { head, body, destroy: () => off.forEach((f) => f()) };
}
