import * as THREE from 'three';
import * as M from './mesh.js';
import * as C from './core.js';
import { S, E, bus, R } from './core.js';
import { vp, setLast, invalidate, updatePivot, setMode, buildHeader, setTool, buildToolbar } from './viewport.js';
import { h, popup, num, check, toast, btn, ibtn, icon } from './ui.js';

const mesh = () => E.obj.userData.bl.mesh;
const cloneSel = (s = E.sel) => ({ v: new Set(s.v), e: new Set(s.e), f: new Set(s.f) });
let ov = null;
function clearOv() { if (ov) { [ov.pts, ov.lines, ov.fac].forEach((x) => { if (x.parent) x.parent.remove(x); x.geometry.dispose(); }); ov = null; } }
export function overlay() {
  const o = E.obj; if (!o) return; clearOv(); const m = mesh(); const em = M.edgeMap(m);
  const lp = [], lc = []; em.forEach((e, k) => { const s = E.sel.e.has(k); const c = s ? [1, 0.62, 0] : [0, 0, 0]; lp.push(...m.v[e.a], ...m.v[e.b]); lc.push(...c, ...c); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: !S.xray, transparent: true, opacity: S.ov.wire || S.selMode !== 'v' ? 1 : 0.55 }));
  const pp = [], pc = []; if (S.selMode === 'v') m.v.forEach((p, i) => { pp.push(...p); const s = E.sel.v.has(i); pc.push(...(s ? [1, 0.62, 0] : [0, 0, 0])); });
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, depthTest: !S.xray }));
  const fp = []; E.sel.f.forEach((fi) => { const f = m.f[fi]; for (let i = 1; i < f.length - 1; i++) fp.push(...m.v[f[0]], ...m.v[f[i]], ...m.v[f[i + 1]]); });
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  const fac = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xff8c00, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, depthTest: !S.xray }));
  [lines, pts, fac].forEach((x) => { x.userData.edit = true; x.raycast = () => {}; x.renderOrder = 10; x.frustumCulled = false; o.add(x); }); ov = { pts, lines, fac }; invalidate();
}
const setSel = (s) => { const m = mesh(); if (s.f && s.f.size) E.sel = M.selFromF(m, s.f); else if (s.e && s.e.size) E.sel = M.selFromE(m, s.e); else E.sel = M.selFromV(m, s.v || new Set()); };
function commit(sel) { if (sel) setSel(sel); C.rebuildGeo(E.obj); overlay(); updatePivot(); bus.emit('edit'); vp.updateInfo(); invalidate(); }
R.hooks.editOverlay = overlay;
R.hooks.enterEdit = (sel) => {
  E.obj = S.active; const m = mesh(); E.act = null;
  if (sel) { const v = new Set(sel.v); E.sel = S.selMode === 'f' ? M.selFromF(m, new Set(sel.f)) : S.selMode === 'e' ? M.selFromE(m, new Set(sel.e)) : M.selFromV(m, v); } else E.sel = { v: new Set(), e: new Set(), f: new Set() };
  if (sel && S.mode !== 'EDIT') S.mode = 'EDIT'; C.rebuildGeo(E.obj); overlay(); bus.emit('edit');
};
R.hooks.exitEdit = () => { clearOv(); E.obj = null; E.sel = { v: new Set(), e: new Set(), f: new Set() }; vp.clearLast(); };
function lastEdit(name, fields, vals, fn) {
  const base = { m: M.cloneMesh(mesh()), sel: cloneSel() }; fn(vals);
  setLast({ name, fields, vals, redo: (v) => { E.obj.userData.bl.mesh = M.cloneMesh(base.m); E.sel = cloneSel(base.sel); fn(v); } });
}
const need = (k, msg) => { if (!E.sel[k].size) { toast(msg); return false; } return true; };
R.hooks.editExtrude = () => {
  if (!E.sel.v.size) { toast('Select something to extrude'); return; } C.pushUndo('Extrude');
  lastEdit('Extrude Region', [{ k: 'offset', l: 'Move Z', step: 0.05 }], { offset: 0 }, (v) => {
    const m = mesh(); let r;
    if (E.sel.f.size) { r = M.extrudeRegion(m, E.sel.f, v.offset); commit({ f: r.f }); }
    else if (E.sel.e.size) { r = M.extrudeEdges(m, E.sel.e); commit({ v: r.v }); }
    else { r = M.extrudeVerts(m, E.sel.v); commit({ v: r.v }); }
  });
  S.orient = 'normal'; setTool('move'); buildHeader();
};
R.hooks.editInset = () => {
  if (!need('f', 'Select faces to inset')) return; C.pushUndo('Inset');
  lastEdit('Inset Faces', [{ k: 't', l: 'Thickness', min: 0, step: 0.02 }, { k: 'd', l: 'Depth', step: 0.02 }], { t: 0.1, d: 0 }, (v) => { const r = M.extrudeRegion(mesh(), E.sel.f, v.d, true, v.t); commit({ f: r.f }); });
};
R.hooks.editSmooth = () => { if (!E.sel.v.size) return; C.pushUndo('Smooth'); lastEdit('Smooth Vertices', [{ k: 'f', l: 'Factor', min: 0, max: 1, step: 0.05 }, { k: 'n', l: 'Repeat', min: 1, max: 20, int: true }], { f: 0.5, n: 1 }, (v) => { M.smoothVerts(mesh(), E.sel.v, v.f, v.n); commit(); }); };
R.hooks.editDelete = (a) => {
  if (!E.sel.v.size) return; const go = (k) => { C.pushUndo('Delete'); M.deleteSel(mesh(), k, E.sel); commit({ v: new Set() }); };
  popup(a || { x: innerWidth / 2 - 60, y: innerHeight / 3 }, [{ title: 'Delete' }, { l: 'Vertices', f: () => go('v') }, { l: 'Edges', f: () => go('e') }, { l: 'Faces', f: () => go('f') }]);
};
R.hooks.editAll = (on) => { const m = mesh(); E.sel = on ? M.selFromV(m, new Set(m.v.map((_, i) => i))) : { v: new Set(), e: new Set(), f: new Set() }; overlay(); updatePivot(); bus.emit('edit'); vp.updateInfo(); };
R.hooks.editInvert = () => { const m = mesh(); const nv = new Set(); m.v.forEach((_, i) => { if (!E.sel.v.has(i)) nv.add(i); }); E.sel = M.selFromV(m, nv); overlay(); updatePivot(); vp.updateInfo(); };
R.hooks.editLinked = () => { if (!E.sel.v.size) return; const m = mesh(); const all = new Set(); E.sel.v.forEach((v) => M.linkedFrom(m, v).forEach((x) => all.add(x))); E.sel = M.selFromV(m, all); overlay(); updatePivot(); };
R.hooks.editGrow = (g) => { const m = mesh(); E.sel = M.selFromV(m, M.growVerts(m, E.sel.v, g)); overlay(); updatePivot(); };
R.hooks.editLoopSel = () => { if (!E.act) { toast('Tap an edge first'); return; } S.selMode = 'e'; E.sel = M.selFromE(mesh(), M.edgeLoop(mesh(), E.act)); overlay(); updatePivot(); buildHeader(); };
R.hooks.editMode = (k) => { S.selMode = k; if (E.obj) { E.sel = M.flushSel(mesh(), E.sel, k); overlay(); } buildHeader(); updatePivot(); };
R.hooks.editBox = (b) => { const o = E.obj, m = mesh(); const l = E.sel.v.size ? [...E.sel.v] : m.v.map((_, i) => i); l.forEach((i) => b.expandByPoint(new THREE.Vector3(...m.v[i]).applyMatrix4(o.matrixWorld))); };
R.hooks.editNormal = () => {
  const o = E.obj, m = mesh(); let n = [0, 0, 0]; if (E.sel.f.size) E.sel.f.forEach((i) => { n = M.V.add(n, M.faceNormal(m, m.f[i])); }); else { const vn = M.vertexNormals(m); E.sel.v.forEach((i) => { n = M.V.add(n, vn[i]); }); }
  if (M.V.len(n) < 1e-9) return null; return new THREE.Vector3(...n).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(o.matrixWorld)).normalize();
};
// ---- pick ----
function occluded(o, v3, px) {
  if (S.xray) return false; const rc = vp.rc; rc.setFromCamera(vp.ndc({ clientX: px[0] + vp.dom.getBoundingClientRect().left, clientY: px[1] + vp.dom.getBoundingClientRect().top }), vp.cam());
  const hit = rc.intersectObject(o, false)[0]; if (!hit) return false; const dv = v3.clone().sub(rc.ray.origin).dot(rc.ray.direction); return dv > hit.distance + Math.max(0.02, hit.distance * 0.015);
}
function applyOp(set, key, op) { if (op === 'set') set.clear(); if (op === 'sub') set.delete(key); else if (op === 'inv') { if (set.has(key)) set.delete(key); else set.add(key); } else set.add(key); }
R.hooks.editPick = (e, op) => {
  const o = E.obj, m = mesh(); o.updateMatrixWorld(true); const r = vp.dom.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top;
  const W3 = m.v.map((p) => new THREE.Vector3(...p).applyMatrix4(o.matrixWorld)); const sc = W3.map((p) => vp.toScreen(p));
  let found = null;
  if (S.selMode === 'v') {
    const c = []; sc.forEach((s, i) => { const d = Math.hypot(s[0] - px, s[1] - py); if (d < 28 && s[2] < 1) c.push([d, i]); }); c.sort((a, b) => a[0] - b[0]);
    for (const [, i] of c.slice(0, 6)) if (!occluded(o, W3[i], sc[i])) { found = i; break; }
    if (found !== null) { applyOp(E.sel.v, found, op); E.sel = M.selFromV(m, E.sel.v); } else if (op === 'set') E.sel = { v: new Set(), e: new Set(), f: new Set() };
  } else if (S.selMode === 'e') {
    const c = []; M.edgeMap(m).forEach((ed, k) => { const a = sc[ed.a], b = sc[ed.b]; const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)); const d = Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py); if (d < 24 && a[2] < 1 && b[2] < 1) c.push([d, k, t]); });
    c.sort((a, b) => a[0] - b[0]); for (const [, k] of c.slice(0, 5)) { const [a, b] = M.parseKey(k); if (!occluded(o, W3[a].clone().lerp(W3[b], 0.5), [(sc[a][0] + sc[b][0]) / 2, (sc[a][1] + sc[b][1]) / 2])) { found = k; break; } }
    if (found) { E.act = found; applyOp(E.sel.e, found, op); E.sel = M.selFromE(m, E.sel.e); } else if (op === 'set') E.sel = { v: new Set(), e: new Set(), f: new Set() };
  } else {
    vp.rc.setFromCamera(vp.ndc(e), vp.cam()); const hit = vp.rc.intersectObject(o, false)[0];
    if (hit) { found = hit.object.geometry.userData.triFace[hit.faceIndex]; applyOp(E.sel.f, found, op); E.sel = M.selFromF(m, E.sel.f); } else if (op === 'set') E.sel = { v: new Set(), e: new Set(), f: new Set() };
  }
  overlay(); bus.emit('edit'); vp.updateInfo();
};
R.hooks.editBoxSel = (x0, y0, x1, y1, op) => {
  const o = E.obj, m = mesh(); o.updateMatrixWorld(true); const sc = m.v.map((p) => vp.toScreen(new THREE.Vector3(...p).applyMatrix4(o.matrixWorld))); const inb = (s) => s[2] < 1 && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1;
  const set = op === 'set' ? new Set() : new Set(S.selMode === 'v' ? E.sel.v : S.selMode === 'e' ? E.sel.e : E.sel.f);
  const add = (k) => { if (op === 'sub') set.delete(k); else if (op === 'inv') { set.has(k) ? set.delete(k) : set.add(k); } else set.add(k); };
  if (S.selMode === 'v') { sc.forEach((s, i) => { if (inb(s)) add(i); }); E.sel = M.selFromV(m, set); }
  else if (S.selMode === 'e') { M.edgeMap(m).forEach((ed, k) => { if (inb(sc[ed.a]) && inb(sc[ed.b])) add(k); }); E.sel = M.selFromE(m, set); }
  else { m.f.forEach((f, i) => { const c = M.faceCenter(m, f); const s = vp.toScreen(new THREE.Vector3(...c).applyMatrix4(o.matrixWorld)); if (inb(s)) add(i); }); E.sel = M.selFromF(m, set); }
  overlay(); bus.emit('edit'); vp.updateInfo();
};
R.hooks.editLoopCut = (e) => {
  const o = E.obj, m = mesh(); o.updateMatrixWorld(true); const r = vp.dom.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top; const sc = m.v.map((p) => vp.toScreen(new THREE.Vector3(...p).applyMatrix4(o.matrixWorld)));
  let best = null, bd = 40; M.edgeMap(m).forEach((ed, k) => { const a = sc[ed.a], b = sc[ed.b]; const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)); const d = Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py); if (d < bd && ed.f.length) { bd = d; best = k; } });
  if (!best) { toast('Tap near an edge of a quad loop'); return; } C.pushUndo('Loop Cut');
  lastEdit('Loop Cut and Slide', [{ k: 'n', l: 'Number of Cuts', min: 1, max: 20, int: true }], { n: 1 }, (v) => { const r2 = M.loopCut(mesh(), best, v.n); if (!r2) { toast('Loop cut needs quads'); return; } commit({ v: r2.v }); S.selMode = 'v'; buildHeader(); });
};
// ---- menu ----
function unwrap(method) { C.pushUndo('Unwrap'); const m = S.mode === 'EDIT' ? mesh() : S.active.userData.bl.mesh; m.uvm = method; m.uv = null; m.uvEdited = false; if (S.mode === 'EDIT') commit(); else C.refreshObject(S.active); bus.emit('uv'); }
R.hooks.unwrap = unwrap;
R.hooks.meshMenu = (a) => popup(a, [
  { l: 'Extrude Region', k: 'E', i: 'extrude', f: R.hooks.editExtrude }, { l: 'Inset Faces', k: 'I', i: 'inset', f: R.hooks.editInset }, { l: 'Loop Cut and Slide', k: 'Ctrl R', i: 'loopcut', f: () => setTool('loopcut') }, '-',
  { l: 'Subdivide', f: () => { if (!E.sel.f.size && !E.sel.v.size) { toast('Select faces'); return; } if (!need('f', 'Select faces to subdivide')) return; C.pushUndo('Subdivide'); lastEdit('Subdivide', [{ k: 'n', l: 'Number of Cuts', min: 1, max: 4, int: true }], { n: 1 }, (v) => { const r = M.subdivideFaces(mesh(), E.sel.f, v.n); commit({ f: r.f }); }); } },
  { l: 'Delete', k: 'X', i: 'trash', f: () => R.hooks.editDelete() }, { l: 'Merge', sub: [{ l: 'At Center', f: () => { if (E.sel.v.size < 2) return; C.pushUndo('Merge'); const r = M.mergeCenter(mesh(), E.sel.v); commit({ v: r }); } }, { l: 'By Distance', f: () => { C.pushUndo('Merge'); M.weld(mesh(), 0.001); commit({ v: new Set() }); } }] },
  { l: 'Fill (Make Face)', k: 'F', f: () => { if (E.sel.v.size < 3) { toast('Select 3+ vertices'); return; } C.pushUndo('Fill'); const r = M.fillFace(mesh(), E.sel.v); commit({ f: r }); } },
  { l: 'Duplicate', k: 'Shift D', i: 'copy', f: () => { if (!E.sel.v.size) return; C.pushUndo('Duplicate'); const r = M.duplicateSel(mesh(), E.sel); commit(r.f.size ? { f: r.f } : { v: r.v }); setTool('move'); } },
  { l: 'Separate Selection', k: 'P', f: () => { if (!need('f', 'Select faces')) return; C.pushUndo('Separate'); const o = E.obj, nm = M.separateSel(mesh(), E.sel.f); const no = C.makeMeshObj(nm, o.name + '.sep'); no.position.copy(o.position); no.quaternion.copy(o.quaternion); no.scale.copy(o.scale); S.scene.add(no); C.rebuildGeo(no); C.applyShading(no); commit({ v: new Set() }); bus.emit('scene'); } },
  { l: 'Flip Normals', f: () => { if (!need('f', 'Select faces')) return; C.pushUndo('Flip'); M.flipFaces(mesh(), E.sel.f); commit(); } }, { l: 'Smooth Vertices', f: R.hooks.editSmooth }, '-',
  { l: 'Shade Smooth', f: () => { C.pushUndo('Shade'); mesh().smooth = true; commit(); } }, { l: 'Shade Flat', f: () => { C.pushUndo('Shade'); mesh().smooth = false; commit(); } }, { l: 'Auto Smooth 30\u00b0', f: () => { C.pushUndo('Shade'); mesh().smooth = true; mesh().auto = 30; commit(); } }, '-',
  { l: 'UV Unwrap', sub: [['box', 'Smart UV Project'], ['box', 'Cube Projection'], ['cyl', 'Cylinder Projection'], ['sphere', 'Sphere Projection'], ['planar', 'Project from Top']].map(([k, l]) => ({ l, f: () => unwrap(k) })) }]);
// Tambah primitif
const PN = { plane: 'Plane', cube: 'Cube', circle: 'Circle', grid: 'Grid', uvsphere: 'UV Sphere', icosphere: 'Ico Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus', monkey: 'Monkey' };
R.hooks.addPrim = (type) => {
  const ui = M.PRIM_UI[type]; const vals = {}; ui.forEach((f) => { vals[f[0]] = f[2]; }); const fields = ui.map((f) => ({ k: f[0], l: f[1], min: f[3], max: f[4], int: f[5] === 1, step: 0.05 })); const pos = S.cursor.clone();
  if (S.mode === 'EDIT') {
    C.pushUndo('Add ' + PN[type]); const o = E.obj; o.updateMatrixWorld(true); const loc = o.worldToLocal(pos.clone());
    lastEdit('Add ' + PN[type], fields, vals, (v) => { const m = mesh(); const pm = M.PRIMS[type](v); const off = m.v.length; pm.v.forEach((p) => m.v.push([p[0] + loc.x, p[1] + loc.y, p[2] + loc.z])); pm.f.forEach((f) => m.f.push(f.map((i) => i + off))); pm.e.forEach((e) => m.e.push([e[0] + off, e[1] + off])); m.uv = null; commit({ v: new Set(pm.v.map((_, i) => i + off)) }); });
    return;
  }
  C.pushUndo('Add ' + PN[type]); let cur = C.addPrimitive(type, vals, pos); updatePivot();
  setLast({ name: 'Add ' + PN[type], fields, vals, redo: (v) => { C.removeObject(cur); cur = C.addPrimitive(type, v, pos); updatePivot(); } });
};
// ---------- Sculpt ----------
let SC = null; let rebuildQ = false;
const lazyRebuild = () => { if (rebuildQ) return; rebuildQ = true; requestAnimationFrame(() => { rebuildQ = false; if (S.active) C.rebuildGeo(S.active); invalidate(); }); };
R.hooks.enterSculpt = () => { const m = S.active.userData.bl.mesh; if (m.f.length < 400) toast('Low poly mesh: use Sculpt > Subdivide for more detail', 3200); m.smooth = true; C.rebuildGeo(S.active); };
function nbOf(m) { const em = M.edgeMap(m); const nb = m.v.map(() => []); em.forEach((e) => { nb[e.a].push(e.b); nb[e.b].push(e.a); }); return nb; }
function dab(o, m, hit, nrm, sc, flip) {
  const b = S.brush, sgn = b.sub ? -1 : 1; const r = b.radius / Math.max(sc, 1e-6), st = b.strength; const idx = []; const R2 = r * r;
  const hx = hit[0], hy = hit[1], hz = hit[2];
  for (let i = 0; i < m.v.length; i++) { const p = m.v[i]; const dx = p[0] - hx, dy = p[1] - hy, dz = p[2] - hz; const d2 = dx * dx + dy * dy + dz * dz; if (d2 < R2) { const t = 1 - Math.sqrt(d2) / r; idx.push([i, t * t * (3 - 2 * t)]); } }
  if (!idx.length) return; let n = nrm; if (flip) n = [flip[0] * n[0], flip[1] * n[1], flip[2] * n[2]];
  const vn = SC.vn; let ca = [0, 0, 0]; let wsum = 0; idx.forEach(([i, w]) => { ca = M.V.add(ca, M.V.mul(m.v[i], w)); wsum += w; }); ca = M.V.mul(ca, 1 / (wsum || 1));
  const np = []; idx.forEach(([i, w]) => {
    const p = m.v[i]; let q = p; const f = w * st * r * 0.18 * sgn;
    switch (b.type) {
      case 'draw': q = M.V.add(p, M.V.mul(n, f)); break;
      case 'clay': { const dd = M.V.dot(M.V.sub(p, ca), n); q = M.V.add(M.V.sub(p, M.V.mul(n, dd * w * Math.min(1, st * 0.8))), M.V.mul(n, f * 0.5)); break; }
      case 'inflate': q = M.V.add(p, M.V.mul(vn[i], f)); break;
      case 'smooth': { const nb = SC.nb[i]; if (nb.length) q = M.V.lerp(p, M.V.avg(nb.map((j) => m.v[j])), Math.min(1, w * st)); break; }
      case 'flatten': { const dd = M.V.dot(M.V.sub(p, ca), n); q = M.V.sub(p, M.V.mul(n, dd * w * Math.min(1, st))); break; }
      case 'pinch': { const d = M.V.sub(hit, p); const dn = M.V.dot(d, n); q = M.V.add(p, M.V.mul(M.V.sub(d, M.V.mul(n, dn)), w * st * 0.25 * sgn)); break; }
      case 'crease': { const d = M.V.sub(hit, p); const dn = M.V.dot(d, n); q = M.V.add(M.V.add(p, M.V.mul(M.V.sub(d, M.V.mul(n, dn)), w * st * 0.2 * sgn)), M.V.mul(n, -f * 0.6)); break; }
      default: break;
    }
    np.push([i, q]);
  }); np.forEach(([i, q]) => { m.v[i] = q; });
}
function sculptHit(e) { const o = S.active; vp.rc.setFromCamera(vp.ndc(e), vp.cam()); const hh = vp.rc.intersectObject(o, false)[0]; return hh || null; }
R.hooks.stroke = (e, ph) => {
  const o = S.active; if (!o) return;
  if (S.mode === 'PAINT') return paintStroke(e, ph);
  const m = o.userData.bl.mesh; o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(); const sc = (o.scale.x + o.scale.y + o.scale.z) / 3;
  if (ph === 'start') { C.pushUndo('Sculpt'); SC = { vn: M.vertexNormals(m), nb: nbOf(m), last: null, grab: null }; const hh = sculptHit(e); if (hh) { SC.last = hh.point.clone(); if (S.brush.type === 'grab') grabStart(o, m, hh, sc); else strokeDab(o, m, hh, inv, sc); } return; }
  if (!SC) return;
  if (ph === 'move') { const hh = sculptHit(e); if (S.brush.type === 'grab') { if (SC.grab) grabMove(e, o, m, inv); return; } if (!hh) return; if (SC.last && SC.last.distanceTo(hh.point) < S.brush.radius * 0.22) return; SC.last = hh.point.clone(); strokeDab(o, m, hh, inv, sc); }
  if (ph === 'end') { SC = null; C.rebuildGeo(o); bus.emit('edit'); }
};
function faceN(m, hh, o) { const ti = hh.faceIndex, fi = hh.object.geometry.userData.triFace[ti]; return M.faceNormal(m, m.f[fi]); }
function strokeDab(o, m, hh, inv, sc) {
  const lp = hh.point.clone().applyMatrix4(inv); const n = faceN(m, hh, o); const hit = [lp.x, lp.y, lp.z]; dab(o, m, hit, n, sc, null);
  const sy = S.brush.sym; [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((ax, k) => { if (sy[k]) { const f = [1, 1, 1]; f[k] = -1; dab(o, m, [hit[0] * f[0], hit[1] * f[1], hit[2] * f[2]], n, sc, f); } });
  lazyRebuild();
}
function grabStart(o, m, hh, sc) {
  const lp = hh.point.clone().applyMatrix4(o.matrixWorld.clone().invert()); const r = S.brush.radius / Math.max(sc, 1e-6); const sel = [];
  m.v.forEach((p, i) => { const d = Math.hypot(p[0] - lp.x, p[1] - lp.y, p[2] - lp.z); if (d < r) { const t = 1 - d / r; sel.push([i, t * t * (3 - 2 * t), p.slice()]); } });
  const cam = vp.cam(); const nrm = new THREE.Vector3(); cam.getWorldDirection(nrm); SC.grab = { sel, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(nrm, hh.point.clone()), p0: hh.point.clone() };
}
function grabMove(e, o, m, inv) {
  vp.rc.setFromCamera(vp.ndc(e), vp.cam()); const p = new THREE.Vector3(); if (!vp.rc.ray.intersectPlane(SC.grab.plane, p)) return;
  const d = p.clone().sub(SC.grab.p0); const l0 = SC.grab.p0.clone().applyMatrix4(inv), l1 = SC.grab.p0.clone().add(d).applyMatrix4(inv); const dl = l1.sub(l0).multiplyScalar(S.brush.strength * 1.2 > 1 ? 1 : 0.5 + S.brush.strength / 2);
  SC.grab.sel.forEach(([i, w, p0]) => { m.v[i] = [p0[0] + dl.x * w, p0[1] + dl.y * w, p0[2] + dl.z * w]; }); lazyRebuild();
}
R.hooks.sculptHeader = (hd) => {
  hd.append(num({ l: 'Radius', v: S.brush.radius, min: 0.02, max: 5, step: 0.02, slider: true, cb: (v) => { S.brush.radius = v; } }), num({ l: 'Strength', v: S.brush.strength, min: 0.02, max: 1, step: 0.02, slider: true, cb: (v) => { S.brush.strength = v; } }),
    h('div', { class: 'btn' + (S.brush.sub ? ' pri' : ''), onclick: () => { S.brush.sub = !S.brush.sub; buildHeader(); } }, S.brush.sub ? 'Subtract' : 'Add'));
  const g = h('div', { class: 'seg' }); ['X', 'Y', 'Z'].forEach((a, i) => g.append(h('div', { class: 'ib' + (S.brush.sym[i] ? ' on' : ''), onclick: () => { S.brush.sym[i] = !S.brush.sym[i]; buildHeader(); } }, h('span', { class: 'sm' }, a)))); hd.append(g);
};
// ---------- Paint ----------
function ensurePaintTex(o) {
  const bl = o.userData.bl; if (bl.mat < 0) bl.mat = C.newMat('Material'); const mat = S.mats[bl.mat];
  if (!mat.tex) {
    const sz = C.CFG.quality === 'low' ? 512 : S.texSize; const cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, sz, sz); mat.tex = cv;
    let im = mat.nodes.find((n) => n.t === 'IMAGE'); if (!im) { im = { id: mat.nid++, t: 'IMAGE', x: -230, y: 20, v: {} }; mat.nodes.push(im); }
    const b = mat.nodes.find((n) => n.t === 'BSDF'); if (b) { mat.links = mat.links.filter((l) => !(l.tn === b.id && l.ts === 'base')); mat.links.push({ fn: im.id, fs: 'col', tn: b.id, ts: 'base' }); }
    C.syncMat(mat); C.applyShadingAll(); bus.emit('prop');
  }
  return mat;
}
R.hooks.enterPaint = () => { const o = S.active; ensurePaintTex(o); if (S.shading === 'solid' || S.shading === 'wire') vp.setShadingMode && vp.setShadingMode('preview'); C.rebuildGeo(o); C.applyShading(o); };
let PL = null;
function paintStroke(e, ph) {
  const o = S.active, mat = ensurePaintTex(o), cv = mat.tex, g = cv.getContext('2d'); if (ph === 'end') { PL = null; return; }
  if (ph === 'start') C.pushUndo('Paint'); vp.rc.setFromCamera(vp.ndc(e), vp.cam()); const hh = vp.rc.intersectObject(o, false)[0]; if (!hh || !hh.uv) return;
  if (S.tool === 'fill') { if (ph === 'start') { g.fillStyle = S.brush.color; g.fillRect(0, 0, cv.width, cv.height); C.texFor(cv).needsUpdate = true; invalidate(); } return; }
  const x = hh.uv.x * cv.width, y = (1 - hh.uv.y) * cv.height, rad = Math.max(2, S.brush.radius * cv.width * 0.06); const col = S.tool === 'erase' ? '#ffffff' : S.brush.color;
  const stamp = (px, py) => { const gr = g.createRadialGradient(px, py, 0, px, py, rad); gr.addColorStop(0, col); gr.addColorStop(0.55, col); gr.addColorStop(1, col + '00'); g.globalAlpha = Math.min(1, S.brush.strength * 0.9 + 0.1); g.fillStyle = gr; g.beginPath(); g.arc(px, py, rad, 0, 7); g.fill(); g.globalAlpha = 1; };
  if (PL && Math.hypot(PL[0] - x, PL[1] - y) < cv.width * 0.15) { const d = Math.hypot(PL[0] - x, PL[1] - y), n = Math.ceil(d / (rad * 0.35)); for (let i = 1; i <= n; i++) stamp(PL[0] + ((x - PL[0]) * i) / n, PL[1] + ((y - PL[1]) * i) / n); } else stamp(x, y);
  PL = [x, y]; C.texFor(cv).needsUpdate = true; invalidate();
}
R.hooks.paintHeader = (hd) => {
  const ci = h('input', { type: 'color', class: 'cpick', value: S.brush.color }); ci.addEventListener('input', () => { S.brush.color = ci.value; });
  hd.append(ci, num({ l: 'Radius', v: S.brush.radius, min: 0.1, max: 5, step: 0.05, slider: true, cb: (v) => { S.brush.radius = v; } }), num({ l: 'Strength', v: S.brush.strength, min: 0.05, max: 1, step: 0.05, slider: true, cb: (v) => { S.brush.strength = v; } }));
};
R.hooks.miscMenu = (a) => {
  if (S.mode === 'SCULPT') popup(a, [{ l: 'Subdivide Mesh (Catmull-Clark)', f: () => { const o = S.active, m = o.userData.bl.mesh; if (m.f.length > 12000) { toast('Mesh is already dense'); return; } C.pushUndo('Subdivide'); const n = M.MODS.SUBSURF.run(M.cloneMesh(m), { levels: 1 }); n.smooth = true; n.e = []; o.userData.bl.mesh = n; C.rebuildGeo(o); toast(n.f.length + ' faces'); } }, { l: 'Smooth Entire Mesh', f: () => { const o = S.active; C.pushUndo('Smooth'); M.smoothVerts(o.userData.bl.mesh, null, 0.5, 1); C.rebuildGeo(o); } }, { l: 'Shade Flat', f: () => { S.active.userData.bl.mesh.smooth = false; C.rebuildGeo(S.active); } }]);
  else popup(a, [{ l: 'Fill Texture with Color', f: () => { const mat = ensurePaintTex(S.active); C.pushUndo('Fill'); const g = mat.tex.getContext('2d'); g.fillStyle = S.brush.color; g.fillRect(0, 0, mat.tex.width, mat.tex.height); C.texFor(mat.tex).needsUpdate = true; invalidate(); } }, { l: 'Clear Texture (white)', f: () => { const mat = ensurePaintTex(S.active); const g = mat.tex.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, mat.tex.width, mat.tex.height); C.texFor(mat.tex).needsUpdate = true; invalidate(); } }, { l: 'Save Texture as PNG', f: () => { const mat = ensurePaintTex(S.active); R.hooks.saveCanvas && R.hooks.saveCanvas(mat.tex, 'texture.png'); } }]);
};
bus.on('mode', buildToolbar);
