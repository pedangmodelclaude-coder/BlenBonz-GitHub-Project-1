import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import * as M from './mesh.js';
import { setJoint } from './rig.js';
import * as C from './core.js';
import { S, E, bus, R, CFG } from './core.js';
import { h, icon, popup, dropdown, num, toast, check, btn, ibtn, panel } from './ui.js';

RectAreaLightUniformsLib.init();
export const vp = {};
const D2R = Math.PI / 180;
export const root = h('div', { class: 'vp' });
export const header = h('div', { class: 'hdr-items' });
const wrap = h('div', { class: 'vp-wrap' });
const dom = (() => { const r = new THREE.WebGLRenderer({ antialias: CFG.quality !== 'low', alpha: true, powerPreference: 'high-performance' }); vp.renderer = r; return r.domElement; })();
const renderer = vp.renderer;
renderer.autoClear = false; renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ovScene = new THREE.Scene(); const camP = new THREE.PerspectiveCamera(39.6, 1, 0.05, 2000); const camO = new THREE.OrthographicCamera(-5, 5, 5, -5, -500, 2000);
let cam = camP; camP.position.set(7.36, -6.93, 4.96); camP.up.set(0, 0, 1); camP.lookAt(0, 0, 0);
let ctl, W = 800, H = 400, dirty = true, viewName = null;
const rc = new THREE.Raycaster(); rc.params.Line = { threshold: 0.1 }; rc.params.Points = { threshold: 0.1 };
vp.cam = () => cam; vp.dom = dom; vp.rc = rc; vp.size = () => [W, H]; vp.ctl = () => ctl;
export const invalidate = () => { dirty = true; }; R.dirty = invalidate; vp.invalidate = invalidate;
// Grid, sumbu, kursor 3D
const grid = new THREE.Group(); {
  const pts = [], axx = []; const N = 24;
  for (let i = -N; i <= N; i++) { if (i === 0) continue; const a = i % 5 === 0 ? 0.0 : 0; void a; pts.push(i, -N, 0, i, N, 0, -N, i, 0, N, i, 0); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7f93c2, transparent: true, opacity: 0.5 })); l.raycast = () => {}; grid.add(l);
  const mk = (p, c) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const ll = new THREE.Line(gg, new THREE.LineBasicMaterial({ color: c })); ll.raycast = () => {}; return ll; };
  void axx; grid.add(mk([-N, 0, 0, N, 0, 0], 0xa83c3c), mk([0, -N, 0, 0, N, 0], 0x5e9a2a));
}
ovScene.add(grid);
const cursorSpr = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.lineWidth = 4;
  g.strokeStyle = '#fff'; g.beginPath(); g.arc(32, 32, 14, 0, 7); g.stroke(); g.strokeStyle = '#e03c3c'; g.setLineDash([7, 7]); g.beginPath(); g.arc(32, 32, 14, 0, 7); g.stroke(); g.setLineDash([]);
  g.strokeStyle = '#000'; [[32, 4, 32, 16], [32, 48, 32, 60], [4, 32, 16, 32], [48, 32, 60, 32]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true, sizeAttenuation: false })); s.scale.set(0.07, 0.07, 1); s.renderOrder = 999; s.raycast = () => {}; return s;
})();
ovScene.add(cursorSpr);
// Pivot + gizmo transform
export const pivot = new THREE.Object3D(); ovScene.add(pivot);
const tcs = ['translate', 'rotate', 'scale'].map((m) => { const t = new TransformControls(camP, dom); t.setMode(m); t.setSize(m === 'translate' ? 0.9 : m === 'rotate' ? 0.7 : 0.55); ovScene.add(t); return t; });
vp.tcs = tcs;
let downX = 0, downY = 0; dom.addEventListener('pointerdown', (e) => { downX = e.clientX; downY = e.clientY; }, true);
// Lingkungan
let env = null, ambient = null; const pm = new THREE.PMREMGenerator(renderer);
function syncShading() {
  const sh = S.shading;
  if (sh === 'preview' && !env) env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  S.scene.environment = sh === 'preview' ? env : null;
  S.scene.background = sh === 'render' ? new THREE.Color(S.world.color) : null;
  if (!ambient) ambient = new THREE.AmbientLight(0xffffff, 0); if (ambient.parent !== S.scene) S.scene.add(ambient);
  ambient.visible = sh === 'render'; ambient.color.set(S.world.color); ambient.intensity = S.world.strength * 1.5;
  renderer.toneMapping = sh === 'solid' || sh === 'wire' ? THREE.NoToneMapping : ({ Standard: THREE.NoToneMapping, Filmic: THREE.ACESFilmicToneMapping, AgX: THREE.AgXToneMapping }[S.render.vt] || THREE.NoToneMapping);
  renderer.toneMappingExposure = 2 ** S.render.exposure; renderer.shadowMap.enabled = sh === 'render' && S.render.shadows;
  C.allObjs().forEach((o) => { if (o.userData.bl.kind === 'LIGHT') C.lightSync(o); });
  grid.visible = S.ov.grid && !S.camView; invalidate();
}
bus.on('scene', syncShading); vp.syncShading = syncShading;
export function setShading(s) { S.shading = s; C.applyShadingAll(); C.selVisuals(); syncShading(); buildHeader(); }
// Kontrol orbit
function mkCtl() {
  const tgt = ctl ? ctl.target.clone() : new THREE.Vector3(0, 0, 0); if (ctl) ctl.dispose();
  ctl = new OrbitControls(cam, dom); ctl.screenSpacePanning = true; ctl.zoomSpeed = 1.1; ctl.rotateSpeed = 0.9; ctl.minDistance = 0.05; ctl.maxDistance = 800;
  const simple = CFG.control === 'simple'; ctl.mouseButtons = { LEFT: simple ? THREE.MOUSE.ROTATE : -1, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }; ctl.touches = { ONE: simple ? THREE.TOUCH.ROTATE : -1, TWO: THREE.TOUCH.DOLLY_PAN };
  ctl.target.copy(tgt); ctl.addEventListener('change', () => { invalidate(); if (!settingView) viewName = null; updateInfo(); }); ctl.enabled = !S.camView; ctl.update();
  tcs.forEach((t) => { t.camera = cam; });
}
let settingView = false;
const dist = () => cam.position.distanceTo(ctl.target);
function orthoSize(d) { const hh = d * Math.tan(camP.fov * D2R / 2); const a = W / H; camO.top = hh; camO.bottom = -hh; camO.left = -hh * a; camO.right = hh * a; camO.updateProjectionMatrix(); }
export function togglePersp() {
  const tgt = ctl.target.clone(); const dir = cam.position.clone().sub(tgt).normalize();
  if (S.persp) { const d = dist(); orthoSize(d); camO.zoom = 1; camO.position.copy(cam.position); camO.quaternion.copy(cam.quaternion); cam = camO; }
  else { const d = camO.top / Math.tan(camP.fov * D2R / 2) / camO.zoom; camP.position.copy(tgt).addScaledVector(dir, d); camP.quaternion.copy(camO.quaternion); cam = camP; }
  S.persp = !S.persp; cam.up.set(0, 0, 1); mkCtl(); invalidate(); updateInfo(); buildNav();
}
export function setView(name) {
  const v = { front: [-Math.PI / 2, 0], back: [Math.PI / 2, 0], right: [0, 0], left: [Math.PI, 0], top: [-Math.PI / 2, Math.PI / 2 - 0.001], bottom: [-Math.PI / 2, -Math.PI / 2 + 0.001] }[name]; if (!v) return;
  if (S.camView) toggleCamView(); if (S.persp && name) togglePersp();
  settingView = true; const d = dist(), t = ctl.target; const [az, el] = v;
  cam.position.set(t.x + d * Math.cos(el) * Math.cos(az), t.y + d * Math.cos(el) * Math.sin(az), t.z + d * Math.sin(el)); ctl.update(); settingView = false; viewName = name; invalidate(); updateInfo();
}
function orbitBy(dx, dy) {
  const t = ctl.target, off = cam.position.clone().sub(t), r = off.length(); let az = Math.atan2(off.y, off.x), el = Math.asin(THREE.MathUtils.clamp(off.z / r, -1, 1));
  az -= dx * 0.009; el = THREE.MathUtils.clamp(el + dy * 0.009, -1.55, 1.55); off.set(r * Math.cos(el) * Math.cos(az), r * Math.cos(el) * Math.sin(az), r * Math.sin(el)); cam.position.copy(t).add(off); ctl.update();
}
function panBy(dx, dy) {
  const d = dist(); const k = S.persp ? (2 * d * Math.tan(camP.fov * D2R / 2)) / H : (camO.top * 2) / camO.zoom / H;
  const r = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0), u = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1); const v = r.multiplyScalar(-dx * k).add(u.multiplyScalar(dy * k));
  cam.position.add(v); ctl.target.add(v); ctl.update();
}
function zoomBy(dy) { const f = Math.exp(dy * 0.008); if (S.persp) { const t = ctl.target; cam.position.sub(t).multiplyScalar(f).add(t); } else cam.zoom = THREE.MathUtils.clamp(cam.zoom / f, 0.01, 500); cam.updateProjectionMatrix(); ctl.update(); }
export function frameBox(box) {
  if (box.isEmpty()) { box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(4, 4, 4)); }
  const c = box.getCenter(new THREE.Vector3()), r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.3); const dir = cam.position.clone().sub(ctl.target).normalize();
  const d = r / Math.sin((camP.fov * D2R) / 2) * 0.9; ctl.target.copy(c);
  if (S.persp) cam.position.copy(c).addScaledVector(dir, d); else { cam.position.copy(c).addScaledVector(dir, 100); orthoSize(r * 1.2); cam.zoom = 1; cam.updateProjectionMatrix(); }
  ctl.update(); invalidate();
}
export function applyControl() { const simple = CFG.control === 'simple'; tcs.forEach((t, i) => t.setSize([0.9, 0.7, 0.55][i] * (simple ? 1.35 : 1))); if (ctl) mkCtl(); buildNav(); invalidate(); }
export function frameAll() { const b = new THREE.Box3(); C.allObjs().forEach((o) => { if (o.userData.bl.kind === 'MESH' && !o.userData.bl.hide) { o.updateWorldMatrix(true, false); o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); frameBox(b); }
export function setIso() { if (S.camView) toggleCamView(); if (!S.persp) togglePersp(); const d = cam.position.distanceTo(ctl.target); cam.position.copy(ctl.target).add(new THREE.Vector3(0.66, -0.66, 0.42).normalize().multiplyScalar(d)); ctl.update(); viewName = null; invalidate(); }
export function frameSelected() {
  const b = new THREE.Box3();
  if (S.mode === 'EDIT' && R.hooks.editBox) R.hooks.editBox(b); else { const l = S.sel.size ? [...S.sel] : C.allObjs(); l.forEach((o) => { if (o.userData.bl.kind === 'MESH' && o.geometry.boundingBox) { const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); b.union(bb); } else b.expandByPoint(o.getWorldPosition(new THREE.Vector3())); }); }
  frameBox(b);
}
export function toggleCamView() {
  if (!S.sceneCam) { toast('No active camera in scene'); return; } S.camView = !S.camView; ctl.enabled = !S.camView; syncShading(); updatePivot(); buildNav(); updateInfo(); invalidate();
}
// ---------- Resize ----------
const ro = new ResizeObserver(() => {
  const r = wrap.getBoundingClientRect(); if (r.width < 2) return; W = Math.floor(r.width); H = Math.floor(r.height);
  const dpr = CFG.quality === 'low' ? 1 : Math.min(devicePixelRatio, CFG.quality === 'high' ? 2 : 1.5); renderer.setPixelRatio(dpr); renderer.setSize(W, H);
  camP.aspect = W / H; camP.updateProjectionMatrix(); orthoSize(camO.top / camO.zoom * 1 || 5); C.olRes.value.set(W * dpr, H * dpr); anno.width = W; anno.height = H; invalidate();
});
// ---------- Transform ----------
let X = null;
const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3();
export const hasEditSel = () => (E.sel.v.size > 0);
export function updatePivot() {
  const edit = S.mode === 'EDIT'; const show = !S.camView && ['move', 'rotate', 'scale', 'transform'].includes(S.tool) && ((S.mode === 'OBJECT' && S.sel.size > 0) || (edit && hasEditSel()));
  if (!show) { tcs.forEach((t) => t.detach()); invalidate(); return; }
  const pos = new THREE.Vector3();
  if (S.pivot === 'cursor') pos.copy(S.cursor);
  else if (edit) { const o = E.obj; const l = [...E.sel.v].map((i) => new THREE.Vector3(...o.userData.bl.mesh.v[i]).applyMatrix4(o.matrixWorld)); l.forEach((p) => pos.add(p)); pos.multiplyScalar(1 / (l.length || 1)); }
  else if (S.pivot === 'active' && S.active) S.active.getWorldPosition(pos); else { const l = [...S.sel]; l.forEach((o) => pos.add(o.getWorldPosition(tmpV.clone()))); pos.multiplyScalar(1 / l.length); }
  pivot.position.copy(pos); pivot.scale.set(1, 1, 1); pivot.quaternion.identity();
  if (S.orient === 'local' && (S.active || E.obj)) pivot.quaternion.copy((edit ? E.obj : S.active).getWorldQuaternion(new THREE.Quaternion()));
  if (S.orient === 'normal' && edit && R.hooks.editNormal) { const n = R.hooks.editNormal(); if (n) pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); }
  pivot.updateMatrixWorld(true);
  const sp = S.orient === 'global' ? 'world' : 'local';
  tcs.forEach((t, i) => { t.attach(pivot); t.setSpace(sp); const mode = ['translate', 'rotate', 'scale'][i]; const on = S.tool === 'transform' || ({ move: 'translate', rotate: 'rotate', scale: 'scale' }[S.tool] === mode); t.visible = on; t.enabled = on; t.setTranslationSnap(S.snap ? 1 : null); t.setRotationSnap(S.snap ? 5 * D2R : null); t.setScaleSnap(S.snap ? 0.1 : null); });
  if (S.tool === 'transform') { tcs[2].visible = false; tcs[2].enabled = false; tcs[1].setSize(0.62); }
  invalidate();
}
vp.updatePivot = updatePivot;
let anyDrag = false;
function scaleAnchor(axis) {
  const c = pivot.position.clone(); const ai = 'XYZ'.indexOf(axis); const dir = new THREE.Vector3(ai === 0 ? 1 : 0, ai === 1 ? 1 : 0, ai === 2 ? 1 : 0); if (S.orient !== 'global') dir.applyQuaternion(pivot.quaternion);
  const pts = []; const addBox = (b) => { for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); };
  if (S.mode === 'OBJECT') X.objs.forEach(({ o }) => { if (o.geometry && o.geometry.boundingBox && o.userData.bl.kind === 'MESH') addBox(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); else pts.push(o.getWorldPosition(new THREE.Vector3())); });
  else if (X.v0) X.v0.forEach((p) => pts.push(new THREE.Vector3(...p).applyMatrix4(X.o.matrixWorld)));
  let mn = Infinity, mx = -Infinity; pts.forEach((p) => { const t = p.dot(dir); if (t < mn) mn = t; if (t > mx) mx = t; }); if (!isFinite(mn)) return null;
  const sp = toScreen(c), sd = toScreen(c.clone().add(dir)); const r = dom.getBoundingClientRect(); const side = ((downX - r.left - sp[0]) * (sd[0] - sp[0]) + (downY - r.top - sp[1]) * (sd[1] - sp[1])) >= 0 ? 1 : -1;
  return c.clone().addScaledVector(dir, (side > 0 ? mn : mx) - c.dot(dir));
}
function startXform(tc) {
  C.pushUndo('Transform'); pivot.updateMatrixWorld(true); X = { p0: pivot.matrixWorld.clone(), objs: [] };
  if (S.mode === 'OBJECT') {
    const sel = [...S.sel]; sel.forEach((o) => { let p = o.parent, skip = false; while (p) { if (S.sel.has(p)) skip = true; p = p.parent; } if (!skip) X.objs.push({ o, w0: o.matrixWorld.clone() }); });
  } else if (S.mode === 'EDIT') {
    const o = E.obj, m = o.userData.bl.mesh; X.o = o; X.v0 = new Map(); E.sel.v.forEach((i) => X.v0.set(i, m.v[i].slice()));
    X.all = null;
    if (S.prop) { const cen = new THREE.Vector3(); const sel = [...E.sel.v].map((i) => m.v[i]); const c = M.V.avg(sel); cen.set(c[0], c[1], c[2]); const rad = S.propSize / Math.max(o.scale.x, 1e-6); X.all = new Map(); const ss = sel.length * m.v.length < 3e6 ? sel : [c];
      m.v.forEach((p, i) => { if (E.sel.v.has(i)) return; let d = Infinity; for (const q of ss) { const dd = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (dd < d) d = dd; } if (d < rad) { const t = 1 - d / rad; X.all.set(i, { p: p.slice(), w: t * t * (3 - 2 * t) }); } }); }
  }
}
let liveQ = false;
function setAnchor(tc) { X.anchor = null; if (S.pivot === 'edge' && tc && tc.mode === 'scale' && /^[XYZ]$/.test(tc.axis || '')) X.anchor = scaleAnchor(tc.axis); }
function applyXform() {
  if (!X) return; pivot.updateMatrixWorld(true); let Dm = tmpM.copy(pivot.matrixWorld).multiply(X.p0.clone().invert()).clone();
  if (X.anchor) { const c = new THREE.Vector3().setFromMatrixPosition(X.p0), a = X.anchor; Dm = new THREE.Matrix4().makeTranslation(a.x - c.x, a.y - c.y, a.z - c.z).multiply(Dm).multiply(new THREE.Matrix4().makeTranslation(c.x - a.x, c.y - a.y, c.z - a.z)); }
  if (S.mode === 'OBJECT') {
    X.objs.forEach(({ o, w0 }) => { const wm = Dm.clone().multiply(w0); const pi = o.parent ? o.parent.matrixWorld.clone().invert() : new THREE.Matrix4(); pi.multiply(wm).decompose(o.position, o.quaternion, o.scale); });
    bus.emit('xform');
  } else if (S.mode === 'EDIT') {
    const o = X.o, m = o.userData.bl.mesh; o.updateMatrixWorld(true); const ow = o.matrixWorld, Lm = ow.clone().invert().multiply(Dm).multiply(ow); const v = new THREE.Vector3();
    X.v0.forEach((p0, i) => { v.set(p0[0], p0[1], p0[2]).applyMatrix4(Lm); m.v[i] = [v.x, v.y, v.z]; });
    if (X.all) X.all.forEach((e, i) => { v.set(e.p[0], e.p[1], e.p[2]).applyMatrix4(Lm); m.v[i] = [e.p[0] + (v.x - e.p[0]) * e.w, e.p[1] + (v.y - e.p[1]) * e.w, e.p[2] + (v.z - e.p[2]) * e.w]; });
    if (!liveQ) { liveQ = true; requestAnimationFrame(() => { liveQ = false; if (S.mode === 'EDIT') { C.rebuildGeo(o); R.hooks.editOverlay && R.hooks.editOverlay(); } }); }
  }
  invalidate();
}
function endXform() {
  if (S.mode === 'OBJECT' && S.autokey) X && X.objs.forEach(({ o }) => C.insertKey(o));
  if (S.mode === 'EDIT') { const o = X.o; C.rebuildGeo(o); R.hooks.editOverlay && R.hooks.editOverlay(); }
  X = null; updatePivot(); bus.emit('xform'); bus.emit('prop');
}
tcs.forEach((t) => {
  t.addEventListener('dragging-changed', (e) => { anyDrag = e.value; ctl.enabled = !e.value && !S.camView; if (e.value) { startXform(t); setAnchor(t); } else if (X) endXform(); });
  t.addEventListener('objectChange', applyXform);
});
// ---------- Pick ----------
const ndc = (e) => { const r = dom.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); };
vp.ndc = ndc;
function pickables() { const a = []; C.allObjs().forEach((o) => { const bl = o.userData.bl; if (bl.hide) return; if (bl.kind === 'MESH') a.push(o); o.children.forEach((c) => { if (c.userData.proxy) a.push(c); }); }); return a; }
export function pickObject(e) {
  rc.setFromCamera(ndc(e), cam); const hits = rc.intersectObjects(pickables(), false);
  for (const hh of hits) { const o = hh.object.userData.proxy || hh.object; if (o.userData.bl) return { o, hit: hh }; } return null;
}
vp.pickObject = pickObject;
export function toScreen(p) { const v = p.clone().project(cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, v.z]; }
vp.toScreen = toScreen;
function objSelectBox(x0, y0, x1, y1, op) {
  const hit = []; C.allObjs().forEach((o) => { const bl = o.userData.bl; if (bl.hide) return; const p = new THREE.Vector3(); if (bl.kind === 'MESH' && o.geometry.boundingBox) o.geometry.boundingBox.getCenter(p).applyMatrix4(o.matrixWorld); else o.getWorldPosition(p); const s = toScreen(p); if (s[2] < 1 && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1) hit.push(o); });
  if (op === 'set') C.select(null, 'set'); hit.forEach((o) => C.select(o, op === 'sub' ? 'sub' : op === 'inv' ? 'toggle' : 'add'));
}
function planePoint(e) { rc.setFromCamera(ndc(e), cam); const p = new THREE.Vector3(); const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -S.cursor.z * 0); return rc.ray.intersectPlane(pl, p) ? p : null; }
// ---------- Gesture ----------
const boxEl = h('div', { class: 'selbox' }); const anno = h('canvas', { class: 'anno' }); const actx = anno.getContext('2d');
let strokes = [], measure = [];
const ptrs = new Map(); let G = null;
function worldHit(e) { const p = pickObject(e); if (p && p.hit.point) return p.hit.point.clone(); return planePoint(e); }
dom.addEventListener('pointerdown', (e) => {
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size > 1) { G = null; boxEl.style.display = 'none'; R.hooks.strokeEnd && R.hooks.strokeEnd(); return; } if (anyDrag || S.camView) return;
  const r = dom.getBoundingClientRect(); G = { x: e.clientX - r.left, y: e.clientY - r.top, cx: e.clientX, cy: e.clientY, box: false, moved: false, id: e.pointerId, pts: [] };
  if (S.mode === 'SCULPT' || S.mode === 'PAINT') { R.hooks.stroke && R.hooks.stroke(e, 'start'); G.stroke = true; return; }
  if (S.tool === 'annotate') { G.stroke = true; strokes.push([[G.x, G.y]]); }
});
dom.addEventListener('pointermove', (e) => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!G || e.pointerId !== G.id) return; const r = dom.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
  if (G.stroke) { if (S.tool === 'annotate' && S.mode !== 'SCULPT' && S.mode !== 'PAINT') { strokes[strokes.length - 1].push([x, y]); invalidate(); } else R.hooks.stroke && R.hooks.stroke(e, 'move'); return; }
  if (Math.hypot(e.clientX - G.cx, e.clientY - G.cy) > 8) G.moved = true;
  if (G.moved && S.tool === 'select' && CFG.control !== 'simple') { G.box = true; boxEl.style.display = 'block'; Object.assign(boxEl.style, { left: Math.min(G.x, x) + 'px', top: Math.min(G.y, y) + 'px', width: Math.abs(x - G.x) + 'px', height: Math.abs(y - G.y) + 'px' }); G.x2 = x; G.y2 = y; }
});
const up = (e) => {
  ptrs.delete(e.pointerId); if (!G || e.pointerId !== G.id) return; const g = G; G = null; boxEl.style.display = 'none';
  if (g.stroke) { if (S.mode === 'SCULPT' || S.mode === 'PAINT') R.hooks.stroke && R.hooks.stroke(e, 'end'); return; }
  const op = { set: 'set', add: 'add', sub: 'sub', inv: 'inv' }[S.selOp] || 'set';
  if (g.box) { const x0 = Math.min(g.x, g.x2), x1 = Math.max(g.x, g.x2), y0 = Math.min(g.y, g.y2), y1 = Math.max(g.y, g.y2); if (S.mode === 'EDIT') R.hooks.editBoxSel && R.hooks.editBoxSel(x0, y0, x1, y1, op); else objSelectBox(x0, y0, x1, y1, op); updatePivot(); return; }
  if (g.moved) return;
  const t = S.tool;
  if (t === 'cursor') { const p = worldHit(e); if (p) { S.cursor.copy(p); cursorSpr.position.copy(p); invalidate(); bus.emit('prop'); } return; }
  if (t === 'measure') { const p = worldHit(e); if (p) { if (measure.length >= 2) measure = []; measure.push(p); invalidate(); if (measure.length === 2) toast('Distance: ' + measure[0].distanceTo(measure[1]).toFixed(3) + ' m'); } return; }
  if (t === 'addcube') { const p = worldHit(e); if (p) { C.pushUndo('Add Cube'); S.cursor.copy(p); R.hooks.addPrim('cube'); } return; }
  if (t === 'loopcut') { R.hooks.editLoopCut && R.hooks.editLoopCut(e); return; }
  if (S.mode === 'EDIT') { R.hooks.editPick && R.hooks.editPick(e, op); updatePivot(); return; }
  if (S.mode !== 'OBJECT') return;
  const p = pickObject(e); if (p) C.select(p.o, op === 'set' ? 'set' : op === 'add' ? 'add' : op === 'sub' ? 'sub' : 'toggle'); else if (op === 'set') C.select(null, 'set');
  updatePivot();
};
dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
// ---------- Loop render ----------
let last = performance.now(), acc = 0;
function drawNav() {
  const g = navCtx; if (!g) return; g.clearRect(0, 0, 90, 90); const q = cam.quaternion.clone().invert();
  g.fillStyle = CFG.theme === 'blender' ? 'rgba(70,70,70,.6)' : 'rgba(255,255,255,.72)'; g.beginPath(); g.arc(45, 45, 42, 0, 7); g.fill();
  const ax = [[1, 0, 0, '#ff3352', 'X'], [0, 1, 0, '#8bdc00', 'Y'], [0, 0, 1, '#2890ff', 'Z']]; const it = [];
  ax.forEach(([x, y, z, c, l]) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(q); it.push({ v, c, l, p: true }); const n = v.clone().multiplyScalar(-1); it.push({ v: n, c, l: '', p: false }); });
  it.sort((a, b) => a.v.z - b.v.z); navItems = it;
  it.forEach((a) => { const px = 45 + a.v.x * 27, py = 45 - a.v.y * 27; a.px = px; a.py = py; if (a.p) { g.strokeStyle = a.c; g.lineWidth = 2; g.beginPath(); g.moveTo(45, 45); g.lineTo(px, py); g.stroke(); }
    g.beginPath(); g.arc(px, py, 8.5, 0, 7); g.fillStyle = a.p ? a.c : CFG.theme === 'blender' ? 'rgba(45,45,45,.9)' : 'rgba(255,255,255,.92)'; g.globalAlpha = a.p ? 1 : 0.8; g.fill(); g.globalAlpha = 1; if (!a.p) { g.strokeStyle = '#586893'; g.lineWidth = 1; g.stroke(); }
    if (a.l) { g.fillStyle = '#111'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.l, px, py + 0.5); } });
}
function drawJoints() {
  if (S.camView) return;
  C.allObjs().forEach((o) => { if (!o.userData.bl.joint || !o.parent || !o.parent.userData.bl || o.userData.bl.hide) return; const pa = o.parent, pc = pa.getWorldPosition(new THREE.Vector3()); if (pa.userData.bl.kind === 'MESH') { if (!pa.geometry.boundingBox) pa.geometry.computeBoundingBox(); pa.geometry.boundingBox.getCenter(pc).applyMatrix4(pa.matrixWorld); }
    const a = toScreen(pc), b = toScreen(o.getWorldPosition(new THREE.Vector3())); if (a[2] > 1 || b[2] > 1) return;
    actx.strokeStyle = 'rgba(232,125,13,.85)'; actx.lineWidth = 2; actx.beginPath(); actx.moveTo(a[0], a[1]); actx.lineTo(b[0], b[1]); actx.stroke(); actx.fillStyle = o === S.active ? '#2f6fed' : '#e87d0d'; actx.beginPath(); actx.arc(b[0], b[1], 4.5, 0, 7); actx.fill(); });
}
function drawAnno() {
  actx.clearRect(0, 0, W, H); drawJoints(); actx.lineCap = 'round'; actx.lineJoin = 'round'; actx.strokeStyle = '#ffd24a'; actx.lineWidth = 2.5;
  strokes.forEach((s) => { actx.beginPath(); s.forEach((p, i) => (i ? actx.lineTo(p[0], p[1]) : actx.moveTo(p[0], p[1]))); actx.stroke(); });
  if (measure.length) { const pts = measure.map((p) => toScreen(p)); actx.strokeStyle = '#fff'; actx.fillStyle = '#fff'; actx.lineWidth = 1.5; actx.beginPath(); pts.forEach((p, i) => (i ? actx.lineTo(p[0], p[1]) : actx.moveTo(p[0], p[1]))); actx.stroke(); pts.forEach((p) => { actx.beginPath(); actx.arc(p[0], p[1], 3.5, 0, 7); actx.fill(); });
    if (pts.length === 2) { actx.font = '12px sans-serif'; actx.fillStyle = '#ffd24a'; actx.fillText(measure[0].distanceTo(measure[1]).toFixed(3) + ' m', (pts[0][0] + pts[1][0]) / 2 + 6, (pts[0][1] + pts[1][1]) / 2 - 6); } }
  if (S.camView && S.sceneCam) { const a = S.render.resX / S.render.resY, fw = Math.min(W * 0.92, H * 0.92 * a), fh = fw / a; actx.strokeStyle = 'rgba(0,0,0,.9)'; actx.lineWidth = 1; actx.strokeRect((W - fw) / 2, (H - fh) / 2, fw, fh); }
}
function hideHelpers(on, forRender) {
  S.scene.traverse((o) => { if (o.userData.helper || o.userData.isOutline || o.userData.edit) o.visible = !on; if (forRender && o.userData.bl) o.visible = on ? !o.userData.bl.hideR : !o.userData.bl.hide; });
}
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (S.playing) { acc += dt * S.fps; if (acc >= 1) { const n = Math.floor(acc); acc -= n; let f = S.frame + n; if (f > S.fe) f = S.fs; C.setFrame(f); if (S.mode === 'OBJECT') updatePivot(); } }
  if (!dirty) return; dirty = false; if (W < 2) return; renderFrame();
}
function renderFrame() {
  S.scene.updateMatrixWorld(); const rcam = S.camView && S.sceneCam ? S.sceneCam : cam; renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.clear();
  if (S.camView && S.sceneCam) { const a = S.render.resX / S.render.resY, fw = Math.min(W * 0.92, H * 0.92 * a), fh = fw / a; S.sceneCam.aspect = a; S.sceneCam.updateProjectionMatrix(); renderer.setScissorTest(true); renderer.setViewport((W - fw) / 2, (H - fh) / 2, fw, fh); renderer.setScissor((W - fw) / 2, (H - fh) / 2, fw, fh); }
  renderer.render(S.scene, rcam);
  cursorSpr.visible = !S.camView; grid.visible = S.ov.grid && !S.camView; ovScene.children.forEach((c) => { if (c.isLine || c.isLineSegments) c.visible = grid.visible; });
  renderer.render(ovScene, rcam); renderer.setScissorTest(false); drawNav(); drawAnno();
}
export function snapshotViewport(maxW = 900) {
  renderFrame(); const src = renderer.domElement; const k = Math.min(1, maxW / src.width); const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(src.width * k)); cv.height = Math.max(2, Math.round(src.height * k));
  const g = cv.getContext('2d'); g.fillStyle = '#e8ecf5'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(src, 0, 0, cv.width, cv.height); g.drawImage(anno, 0, 0, cv.width, cv.height); return cv;
}
requestAnimationFrame(frame);
// Render ke canvas (dipakai render.js)
export function renderToCanvas(w, hh) {
  const cm = S.sceneCam; if (!cm) return null; const prev = S.shading; S.shading = 'render'; C.applyShadingAll(); syncShading(); hideHelpers(true, true);
  const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(w, hh, false); renderer.setScissorTest(false); renderer.setViewport(0, 0, w, hh);
  cm.aspect = w / hh; cm.updateProjectionMatrix(); S.scene.updateMatrixWorld(true); renderer.setClearColor(new THREE.Color(S.world.color), 1); renderer.clear(); renderer.render(S.scene, cm);
  const out = document.createElement('canvas'); out.width = w; out.height = hh; out.getContext('2d').drawImage(renderer.domElement, 0, 0);
  renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(pr); renderer.setSize(W, H); hideHelpers(false, true); S.shading = prev; C.applyShadingAll(); syncShading(); C.selVisuals(); camSyncAll(); invalidate(); return out;
}
const camSyncAll = () => C.allObjs().forEach((o) => { if (o.userData.bl.kind === 'CAMERA') C.camSync(o); });
// ---------- Aksi objek ----------
export const OBJ = {
  del() { if (!S.sel.size) return; C.pushUndo('Delete'); C.deleteObjects([...S.sel]); updatePivot(); },
  dup() { if (!S.sel.size) return; C.pushUndo('Duplicate'); C.duplicateObjects([...S.sel]); updatePivot(); toast('Duplicated. Use Move tool to place.'); },
  join() {
    const meshes = [...S.sel].filter((o) => o.userData.bl.kind === 'MESH'); const a = S.active; if (!a || meshes.length < 2) { toast('Select 2+ meshes'); return; } C.pushUndo('Join'); a.updateMatrixWorld(true); const inv = a.matrixWorld.clone().invert(); const parts = [];
    meshes.forEach((o) => { const m = M.cloneMesh(o.userData.bl.mesh); const mm = inv.clone().multiply(o.matrixWorld); m.v = m.v.map((p) => { const v = new THREE.Vector3(...p).applyMatrix4(mm); return [v.x, v.y, v.z]; }); parts.push(m); });
    const j = M.mergeMeshes(parts); j.smooth = a.userData.bl.mesh.smooth; j.uvm = a.userData.bl.mesh.uvm; a.userData.bl.mesh = j; meshes.forEach((o) => { if (o !== a) C.removeObject(o); }); C.refreshObject(a); C.select(a, 'set'); bus.emit('scene');
  },
  shade(on) { C.pushUndo('Shade'); S.sel.forEach((o) => { const m = o.userData.bl.mesh; if (m) { m.smooth = on; C.refreshObject(o); } }); },
  autoSmooth(a) { C.pushUndo('Auto Smooth'); S.sel.forEach((o) => { const m = o.userData.bl.mesh; if (m) { m.smooth = true; m.auto = a; C.refreshObject(o); } }); },
  clear(kind) { C.pushUndo('Clear'); S.sel.forEach((o) => { if (kind === 'loc') o.position.set(0, 0, 0); if (kind === 'rot') o.rotation.set(0, 0, 0); if (kind === 'scl') o.scale.set(1, 1, 1); }); updatePivot(); bus.emit('xform'); invalidate(); },
  apply(kind) {
    C.pushUndo('Apply'); S.sel.forEach((o) => {
      const m = o.userData.bl.mesh; if (!m) return; o.updateMatrix(); const mat = new THREE.Matrix4();
      if (kind === 'all') mat.compose(new THREE.Vector3(), o.quaternion, o.scale); else if (kind === 'rot') mat.makeRotationFromQuaternion(o.quaternion); else if (kind === 'scl') mat.makeScale(o.scale.x, o.scale.y, o.scale.z);
      if (kind !== 'loc') { m.v = m.v.map((p) => { const v = new THREE.Vector3(...p).applyMatrix4(mat); return [v.x, v.y, v.z]; }); m.uv = null; if (kind === 'rot' || kind === 'all') o.rotation.set(0, 0, 0); if (kind === 'scl' || kind === 'all') o.scale.set(1, 1, 1); }
      if (kind === 'loc' || kind === 'all') { const p = o.position.clone(); m.v = m.v.map((q) => [q[0] + 0, q[1], q[2]]); void p; if (kind === 'all') { m.v = m.v.map((q) => q); } o.position.copy(o.position); }
      C.refreshObject(o);
    }); updatePivot(); bus.emit('xform');
  },
  applyMods() { C.pushUndo('Apply Modifiers'); S.sel.forEach((o) => { const bl = o.userData.bl; if (!bl.mesh) return; const m = C.evaluated(o); bl.mesh = M.cloneMesh(m); bl.mods = []; bl.gn = null; C.refreshObject(o); }); bus.emit('prop'); },
  origin(kind) {
    C.pushUndo('Set Origin'); S.sel.forEach((o) => {
      const m = o.userData.bl.mesh; if (!m) return; o.updateMatrixWorld(true); let c;
      if (kind === 'geo') { const b = M.bbox(m.v); c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2); } else c = o.worldToLocal(S.cursor.clone());
      m.v = m.v.map((p) => [p[0] - c.x, p[1] - c.y, p[2] - c.z]); const w = c.clone().multiply(o.scale).applyQuaternion(o.quaternion); o.position.add(w); o.children.forEach((ch) => { if (ch.userData.bl) ch.position.sub(c); }); C.refreshObject(o);
    }); updatePivot(); bus.emit('xform');
  },
  toCursor() { C.pushUndo('Snap'); S.sel.forEach((o) => { const p = S.cursor.clone(); if (o.parent) o.parent.worldToLocal(p); o.position.copy(p); }); updatePivot(); bus.emit('xform'); },
  cursorTo() { const l = [...S.sel]; if (!l.length) return; const p = new THREE.Vector3(); l.forEach((o) => p.add(o.getWorldPosition(new THREE.Vector3()))); p.multiplyScalar(1 / l.length); S.cursor.copy(p); cursorSpr.position.copy(p); invalidate(); bus.emit('prop'); },
  cursorOrigin() { S.cursor.set(0, 0, 0); cursorSpr.position.set(0, 0, 0); invalidate(); bus.emit('prop'); },
  toOrigin() { C.pushUndo('Snap'); S.sel.forEach((o) => o.position.set(0, 0, 0)); updatePivot(); bus.emit('xform'); },
  parent() { const a = S.active; const ch = [...S.sel].filter((o) => o !== a); if (!a || !ch.length) { toast('Select children, then parent last (active)'); return; } C.pushUndo('Parent'); C.setParent(ch, a); },
  unparent() { C.pushUndo('Clear Parent'); C.clearParent([...S.sel]); },
  hide(un) { C.pushUndo('Hide'); const l = un ? C.allObjs().filter((o) => !S.sel.has(o)) : [...S.sel]; l.forEach((o) => { o.userData.bl.hide = true; o.visible = false; }); C.selVisuals(); bus.emit('scene'); },
  unhide() { C.pushUndo('Unhide'); C.allObjs().forEach((o) => { o.userData.bl.hide = false; o.visible = true; }); C.applyShadingAll(); bus.emit('scene'); },
  key() { C.pushUndo('Keyframe'); S.sel.forEach((o) => C.insertKey(o)); toast('Keyframe inserted at ' + S.frame); },
  clearKeys() { C.pushUndo('Clear Keys'); S.sel.forEach((o) => C.clearKeys(o)); }
};
OBJ.apply = OBJ.apply.bind(OBJ);
// ---------- Last operator ----------
let last$ = null; const lastBox = h('div', { class: 'lastop' });
export function setLast(spec) { last$ = spec; renderLast(); }
function renderLast() {
  lastBox.innerHTML = ''; if (!last$ || !last$.fields.length) { lastBox.style.display = 'none'; return; } lastBox.style.display = 'block';
  const body = h('div', { class: 'lb' }); lastBox.append(h('div', { class: 'lh' + (lastBox.dataset.c === '1' ? ' c' : ''), onclick: () => { lastBox.dataset.c = lastBox.dataset.c === '1' ? '0' : '1'; renderLast(); } }, icon(lastBox.dataset.c === '1' ? 'chevr' : 'chevd', 9), h('span', {}, last$.name)), body);
  if (lastBox.dataset.c === '1') { body.style.display = 'none'; return; }
  last$.fields.forEach((f) => { body.append(f.bool ? check(f.l, last$.vals[f.k], (v) => { last$.vals[f.k] = v; last$.redo(last$.vals); }) : num({ l: f.l, v: last$.vals[f.k], min: f.min ?? -Infinity, max: f.max ?? Infinity, step: f.step ?? 0.05, int: f.int, cb: (v) => { last$.vals[f.k] = v; last$.redo(last$.vals); } })); });
}
vp.setLast = setLast; vp.clearLast = () => { last$ = null; renderLast(); };
// ---------- Tools / mode ----------
export function setTool(t) { S.tool = t; if (S.mode === 'SCULPT' && ['draw', 'clay', 'smooth', 'inflate', 'grab', 'flatten', 'pinch', 'crease'].includes(t)) S.brush.type = t; buildToolbar(); buildHeader(); updatePivot(); invalidate(); }
export function setMode(m) {
  if (m === S.mode) return; const a = S.active;
  if ((m !== 'OBJECT') && (!a || a.userData.bl.kind !== 'MESH')) { toast('Select a mesh object first'); return; }
  const was = S.mode;
  if (was === 'EDIT') R.hooks.exitEdit();
  S.mode = m;
  if (was === 'EDIT' && a) C.refreshObject(a);
  if (m === 'EDIT') { S.tool = ['select', 'move', 'rotate', 'scale', 'transform', 'cursor', 'annotate', 'measure', 'addcube', 'loopcut'].includes(S.tool) ? S.tool : 'select'; R.hooks.enterEdit(); }
  else if (m === 'SCULPT') { S.tool = S.brush.type; C.rebuildGeo(a); R.hooks.enterSculpt && R.hooks.enterSculpt(); }
  else if (m === 'PAINT') { S.tool = 'paint'; C.rebuildGeo(a); R.hooks.enterPaint && R.hooks.enterPaint(); }
  else { if (['draw', 'clay', 'smooth', 'inflate', 'grab', 'flatten', 'pinch', 'crease', 'paint', 'erase', 'fill', 'loopcut'].includes(S.tool)) S.tool = 'select'; if (was === 'SCULPT' || was === 'PAINT') C.refreshObject(a); }
  C.selVisuals(); buildHeader(); buildToolbar(); updatePivot(); updateInfo(); bus.emit('mode'); invalidate();
}
R.hooks.setMode = setMode;
// ---------- UI: header ----------
const MODES = [['OBJECT', 'Object Mode', 'object'], ['EDIT', 'Edit Mode', 'mesh'], ['SCULPT', 'Sculpt Mode', 'sculpt'], ['PAINT', 'Texture Paint', 'paint']];
const sub = (arr) => arr;
function primItems() { return [['plane', 'Plane', 'plane'], ['cube', 'Cube', 'cube'], ['circle', 'Circle', 'circle'], ['uvsphere', 'UV Sphere', 'sphere'], ['icosphere', 'Ico Sphere', 'ico'], ['cylinder', 'Cylinder', 'cylinder'], ['cone', 'Cone', 'cone'], ['torus', 'Torus', 'torus'], ['grid', 'Grid', 'gridmesh'], ['monkey', 'Monkey', 'monkey']].map(([k, l, i]) => ({ l, i, f: () => R.hooks.addPrim(k) })); }
function menuView(a) {
  popup(a, [{ l: 'Sidebar', k: 'N', on: sidebarOn, f: () => toggleSidebar() }, { l: 'Toolbar', on: toolbarOn, f: () => { toolbarOn = !toolbarOn; tb.style.display = toolbarOn ? 'flex' : 'none'; invalidate(); } }, '-',
    { l: 'Perspective / Orthographic', k: '5', i: 'persp', f: togglePersp }, { l: 'Viewpoint', sub: [['Front', 'front'], ['Back', 'back'], ['Right', 'right'], ['Left', 'left'], ['Top', 'top'], ['Bottom', 'bottom']].map(([l, n]) => ({ l, f: () => setView(n) })).concat([{ l: 'Camera', i: 'camera', f: toggleCamView }]) },
    { l: 'Cameras', sub: [{ l: 'Set Active Object as Camera', f: () => { const o = S.active; if (o && o.userData.bl.kind === 'CAMERA') { S.sceneCam = o; toast(o.name + ' is now the scene camera'); bus.emit('prop'); } else toast('Active object is not a camera'); } }, { l: 'Align Active Camera to View', f: () => { const c = S.sceneCam; if (!c) return; C.pushUndo('Align Camera'); c.position.copy(cam.position); c.quaternion.copy(cam.quaternion); updatePivot(); bus.emit('xform'); } }] }, '-',
    { l: 'Frame Selected', k: 'Num .', i: 'zoom', f: frameSelected }, { l: 'Frame All', k: 'Home', f: () => { const b = new THREE.Box3(); C.allObjs().forEach((o) => b.expandByObject(o)); frameBox(b); } }, '-',
    { l: 'Toggle X-Ray', k: 'Alt Z', i: 'xray', on: S.xray, f: () => { S.xray = !S.xray; C.applyShadingAll(); buildHeader(); } }, { l: 'Wireframe', k: 'Shift Z', on: S.shading === 'wire', f: () => setShading(S.shading === 'wire' ? 'solid' : 'wire') }]);
}
function menuSelect(a) {
  const ed = S.mode === 'EDIT';
  popup(a, [{ l: 'All', k: 'A', f: () => (ed ? R.hooks.editAll(true) : C.selectAll(true)) }, { l: 'None', k: 'Alt A', f: () => (ed ? R.hooks.editAll(false) : C.selectAll(false)) }, { l: 'Invert', k: 'Ctrl I', f: () => (ed ? R.hooks.editInvert() : (C.allObjs().forEach((o) => C.select(o, 'toggle')))) },
    ...(ed ? ['-', { l: 'Select Linked', k: 'L', f: () => R.hooks.editLinked() }, { l: 'More', k: 'Ctrl +', f: () => R.hooks.editGrow(true) }, { l: 'Less', k: 'Ctrl -', f: () => R.hooks.editGrow(false) }, { l: 'Edge Loop (active edge)', f: () => R.hooks.editLoopSel() }] : [])]);
}
function menuAdd(a) {
  const ed = S.mode === 'EDIT';
  const items = [{ l: 'Mesh', i: 'mesh', sub: primItems() }];
  if (!ed) items.push({ l: 'Light', i: 'light', sub: [['POINT', 'Point', 'light'], ['SUN', 'Sun', 'sun'], ['SPOT', 'Spot', 'spot'], ['AREA', 'Area', 'area']].map(([k, l, i]) => ({ l, i, f: () => { C.pushUndo('Add Light'); C.addLight(k); updatePivot(); } })) },
    { l: 'Camera', i: 'cam', f: () => { C.pushUndo('Add Camera'); C.addCamera(); updatePivot(); } }, { l: 'Empty', i: 'empty', sub: [{ l: 'Plain Axes', f: () => { C.pushUndo('Add Empty'); C.addEmpty(); updatePivot(); } }] });
  popup(a, items);
}
function menuObject(a) {
  popup(a, [
    { l: 'Transform', sub: [{ l: 'Clear Location', k: 'Alt G', f: () => OBJ.clear('loc') }, { l: 'Clear Rotation', k: 'Alt R', f: () => OBJ.clear('rot') }, { l: 'Clear Scale', k: 'Alt S', f: () => OBJ.clear('scl') }] },
    { l: 'Snap', sub: [{ l: 'Selection to World Origin', f: OBJ.toOrigin }, { l: 'Selection to Cursor', f: OBJ.toCursor }, { l: 'Cursor to Selected', f: OBJ.cursorTo }, { l: 'Cursor to World Origin', f: OBJ.cursorOrigin }] },
    { l: 'Set Origin', sub: [{ l: 'Origin to Geometry', f: () => OBJ.origin('geo') }, { l: 'Origin to 3D Cursor', f: () => OBJ.origin('cursor') }] }, '-',
    { l: 'Duplicate Objects', k: 'Shift D', i: 'copy', f: OBJ.dup }, { l: 'Delete', k: 'X', i: 'trash', f: OBJ.del }, { l: 'Join', k: 'Ctrl J', f: OBJ.join }, '-',
    { l: 'Sendi (pivot = 3D Cursor)', i: 'link', f: () => { const a = S.active; const ch = [...S.sel].filter((o) => o !== a); if (!a || !ch.length) { toast('Pilih anak dulu, lalu induk terakhir'); return; } C.pushUndo('Joint'); ch.forEach((c) => setJoint(c, a, S.cursor.clone())); updatePivot(); } },
    { l: 'Parent', i: 'parent', sub: [{ l: 'Object (Keep Transform)', f: OBJ.parent }, { l: 'Clear Parent', f: OBJ.unparent }] },
    { l: 'Shade Smooth', f: () => OBJ.shade(true) }, { l: 'Shade Flat', f: () => OBJ.shade(false) }, { l: 'Shade Auto Smooth (30\u00b0)', f: () => OBJ.autoSmooth(30) }, '-',
    { l: 'Apply', sub: [['loc', 'Location'], ['rot', 'Rotation'], ['scl', 'Scale'], ['all', 'All Transforms']].map(([k, l]) => ({ l, f: () => OBJ.apply(k) })).concat([{ l: 'Visual Geometry to Mesh', f: OBJ.applyMods }]) },
    { l: 'Animation', sub: [{ l: 'Insert Keyframe', k: 'I', i: 'key', f: OBJ.key }, { l: 'Clear Keyframes', f: OBJ.clearKeys }] },
    { l: 'Show/Hide', sub: [{ l: 'Hide Selected', k: 'H', f: () => OBJ.hide(false) }, { l: 'Hide Unselected', k: 'Shift H', f: () => OBJ.hide(true) }, { l: 'Reveal Hidden', k: 'Alt H', f: OBJ.unhide }] }]);
}
function menuMesh(a) { R.hooks.meshMenu(a); }
function menuMisc(a) { R.hooks.miscMenu && R.hooks.miscMenu(a); }
const hbtn = (l, f) => { const b = h('div', { class: 'hm', onclick: () => f(b) }, l); return b; };
export function buildHeader() {
  header.innerHTML = '';
  const cur = MODES.find((m) => m[0] === S.mode);
  const mdd = h('div', { class: 'btn dd mode' }, icon(cur[2], 13), h('span', {}, cur[1]), icon('chevd', 10)); mdd.addEventListener('click', () => popup(mdd, MODES.map(([k, l, i]) => ({ l, i, on: S.mode === k, f: () => setMode(k) })))); header.append(mdd);
  header.append(hbtn('View', menuView));
  if (S.mode === 'SCULPT') header.append(hbtn('Sculpt', menuMisc), hbtn('Add', menuAdd)); else if (S.mode === 'PAINT') header.append(hbtn('Paint', menuMisc));
  else { header.append(hbtn('Select', menuSelect), hbtn('Add', menuAdd), hbtn(S.mode === 'EDIT' ? 'Mesh' : 'Object', S.mode === 'EDIT' ? menuMesh : menuObject)); }
  header.append(h('div', { class: 'sp' }));
  if (S.tool === 'select' && S.mode !== 'SCULPT' && S.mode !== 'PAINT') { const ops = [['set', 'Set'], ['add', 'Extend'], ['sub', 'Subtract'], ['inv', 'Invert']]; const g = h('div', { class: 'seg' }); ops.forEach(([k, t]) => g.append(h('div', { class: 'ib' + (S.selOp === k ? ' on' : ''), title: t, onclick: () => { S.selOp = k; buildHeader(); } }, h('span', { class: 'sm' }, t[0] + (k === 'add' ? '+' : k === 'sub' ? '-' : k === 'inv' ? '~' : ''))))); header.append(g); }
  if (S.tool === 'annotate') header.append(btn('Erase All', () => { strokes = []; invalidate(); }));
  if (S.tool === 'measure') header.append(btn('Clear', () => { measure = []; invalidate(); }));
  if (S.mode === 'EDIT') { const g = h('div', { class: 'seg' }); [['v', 'vert'], ['e', 'edge'], ['f', 'face']].forEach(([k, i]) => g.append(ibtn(i, { v: 'Vertex Select', e: 'Edge Select', f: 'Face Select' }[k], () => R.hooks.editMode(k), S.selMode === k))); header.append(g); }
  if (S.mode === 'SCULPT' && R.hooks.sculptHeader) R.hooks.sculptHeader(header);
  if (S.mode === 'PAINT' && R.hooks.paintHeader) R.hooks.paintHeader(header);
  if (S.mode === 'OBJECT' || S.mode === 'EDIT') {
    header.append(dropdown(S.orient, [{ v: 'global', l: 'Global' }, { v: 'local', l: 'Local' }, ...(S.mode === 'EDIT' ? [{ v: 'normal', l: 'Normal' }] : [])], (v) => { S.orient = v; updatePivot(); }, 'sm'));
    header.append(dropdown(S.pivot, [{ v: 'edge', l: 'Stretch (Opposite Side)' }, { v: 'median', l: 'Median Point' }, { v: 'active', l: 'Active Element' }, { v: 'cursor', l: '3D Cursor' }], (v) => { S.pivot = v; updatePivot(); }, 'sm'));
    header.append(ibtn('magnet', 'Snap', () => { S.snap = !S.snap; updatePivot(); buildHeader(); }, S.snap), ibtn('prop', 'Proportional Editing', () => { S.prop = !S.prop; buildHeader(); }, S.prop));
    if (S.prop) header.append(num({ l: 'Size', v: S.propSize, min: 0.01, max: 100, step: 0.05, cb: (v) => { S.propSize = v; } }));
  }
  const ovb = h('div', { class: 'ib', title: 'Overlays' }, icon('overlay', 14), icon('chevd', 8)); ovb.addEventListener('click', () => popup(ovb, [{ l: 'Grid', on: S.ov.grid, keep: false, f: () => { S.ov.grid = !S.ov.grid; syncShading(); } }, { l: 'Statistics', on: S.ov.stats, f: () => { S.ov.stats = !S.ov.stats; updateInfo(); } }, { l: 'Text Info', on: S.ov.text, f: () => { S.ov.text = !S.ov.text; updateInfo(); } }, { l: 'Outline', on: S.ov.outline, f: () => { S.ov.outline = !S.ov.outline; C.selVisuals(); } }, { l: 'Wireframe in Edit Mode', on: S.ov.wire, f: () => { S.ov.wire = !S.ov.wire; R.hooks.editOverlay && R.hooks.editOverlay(); } }]));
  header.append(ovb, ibtn('xray', 'X-Ray', () => { S.xray = !S.xray; C.applyShadingAll(); buildHeader(); }, S.xray));
  const sg = h('div', { class: 'seg' }); [['wire', 'wire', 'Wireframe'], ['solid', 'solid', 'Solid'], ['preview', 'matprev', 'Material Preview'], ['render', 'rendered', 'Rendered']].forEach(([k, i, t]) => sg.append(ibtn(i, t, () => setShading(k), S.shading === k))); header.append(sg);
}
// ---------- UI: toolbar ----------
const tb = h('div', { class: 'toolbar' }); let toolbarOn = true;
export function buildToolbar() {
  tb.innerHTML = ''; const T = (id, i, t) => tb.append(ibtn(i, t, () => setTool(id), S.tool === id));
  if (S.mode === 'SCULPT') { [['draw', 'draw', 'Draw'], ['clay', 'clay', 'Clay'], ['smooth', 'smoothtool', 'Smooth'], ['inflate', 'inflate', 'Inflate'], ['grab', 'grab', 'Grab'], ['flatten', 'flatten', 'Flatten'], ['pinch', 'pinch', 'Pinch'], ['crease', 'crease', 'Crease']].forEach((a) => T(...a)); return; }
  if (S.mode === 'PAINT') { [['paint', 'brush', 'Draw'], ['erase', 'clear', 'Erase'], ['fill', 'texture', 'Fill']].forEach((a) => T(...a)); return; }
  [['select', 'select', 'Select Box'], ['cursor', 'cursor', 'Cursor'], ['move', 'move', 'Move'], ['rotate', 'rotate', 'Rotate'], ['scale', 'scale', 'Scale'], ['transform', 'transform', 'Transform'], ['annotate', 'annotate', 'Annotate'], ['measure', 'measure', 'Measure'], ['addcube', 'addcube', 'Add Cube']].forEach((a) => T(...a));
  if (S.mode === 'EDIT') { tb.append(h('div', { class: 'tsep' })); T('loopcut', 'loopcut', 'Loop Cut'); tb.append(ibtn('extrude', 'Extrude Region', () => R.hooks.editExtrude()), ibtn('inset', 'Inset Faces', () => R.hooks.editInset()), ibtn('smoothtool', 'Smooth Vertices', () => R.hooks.editSmooth())); }
}
// ---------- UI: nav ----------
const nav = h('div', { class: 'nav' }); const navCv = h('canvas', { width: 90, height: 90, class: 'gz' }); const navCtx = navCv.getContext('2d'); let navItems = [];
function dragBtn(i, title, fn) {
  const b = ibtn(i, title, () => {}); let id = null, lx = 0, ly = 0;
  b.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; ly = e.clientY; b.setPointerCapture(id); e.stopPropagation(); });
  b.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; fn(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; invalidate(); });
  b.addEventListener('pointerup', () => { id = null; }); return b;
}
export function buildNav() {
  nav.innerHTML = ''; nav.append(navCv);
  const col = h('div', { class: 'ncol' }, dragBtn('zoom', 'Zoom (drag)', (dx, dy) => zoomBy(dy)), dragBtn('hand', 'Pan (drag)', (dx, dy) => panBy(dx, dy)), ibtn('camera', 'Camera View', toggleCamView, S.camView), ibtn(S.persp ? 'persp' : 'ortho', 'Perspective/Orthographic', togglePersp));
  nav.append(col);
}
let gz = null;
navCv.addEventListener('pointerdown', (e) => { gz = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; navCv.setPointerCapture(e.pointerId); e.stopPropagation(); });
navCv.addEventListener('pointermove', (e) => { if (!gz || e.pointerId !== gz.id) return; const dx = e.clientX - gz.x, dy = e.clientY - gz.y; if (Math.hypot(dx, dy) > 3) gz.moved = true; if (gz.moved) { if (S.camView) return; orbitBy(dx, dy); gz.x = e.clientX; gz.y = e.clientY; invalidate(); } });
navCv.addEventListener('pointerup', (e) => {
  if (gz && !gz.moved) { const r = navCv.getBoundingClientRect(); const x = (e.clientX - r.left) * (90 / r.width), y = (e.clientY - r.top) * (90 / r.height); const hit = [...navItems].reverse().find((a) => Math.hypot(a.px - x, a.py - y) < 11);
    if (hit) { const idx = hit.p ? 1 : -1; const ax = ['x', 'y', 'z']; void ax; const v = hit.v; void v; const a = navItems.indexOf(hit); void a;
      const which = hit.c === '#ff3352' ? 0 : hit.c === '#8bdc00' ? 1 : 2; const names = [['right', 'left'], ['back', 'front'], ['top', 'bottom']]; setView(names[which][idx === 1 ? 0 : 1]); } }
  gz = null;
});
// ---------- UI: info + sidebar ----------
const info = h('div', { class: 'vinfo' });
export function updateInfo() {
  if (!info) return; if (!S.ov.text) { info.innerHTML = ''; return; }
  const vn = S.camView ? 'Camera Perspective' : viewName ? { front: 'Front', back: 'Back', right: 'Right', left: 'Left', top: 'Top', bottom: 'Bottom' }[viewName] + ' Orthographic' : S.persp ? 'User Perspective' : 'User Orthographic';
  const nm = S.active ? S.active.name : ''; let html = `<div>${vn}</div><div class="d">(${S.frame}) Collection | ${nm}</div>`;
  if (S.ov.stats) { const t = C.stats(); const ed = S.mode === 'EDIT'; html += `<div class="st">${ed ? `Vertices ${E.sel.v.size}/${t.v}<br>Edges ${E.sel.e.size}/${t.e}<br>Faces ${E.sel.f.size}/${t.f}` : `Objects ${S.sel.size}/${t.o}<br>Vertices ${t.v}<br>Edges ${t.e}<br>Faces ${t.f}<br>Triangles ${t.t}`}</div>`; }
  info.innerHTML = html;
}
let sidebarOn = false; const sbEl = h('div', { class: 'sidebar' }); const sbTab = h('div', { class: 'sbtab', onclick: () => toggleSidebar() }, icon('chevl', 10));
let sbTabIdx = 0;
export function toggleSidebar() { sidebarOn = !sidebarOn; sbEl.style.display = sidebarOn ? 'block' : 'none'; sbTab.style.right = sidebarOn ? '186px' : '0'; sbTab.innerHTML = ''; sbTab.append(icon(sidebarOn ? 'chevr' : 'chevl', 10)); if (sidebarOn) buildSidebar(); }
export function buildSidebar() {
  if (!sidebarOn) return; sbEl.innerHTML = ''; const tabs = h('div', { class: 'sbtabs' }); ['Item', 'Tool', 'View'].forEach((t, i) => tabs.append(h('div', { class: 'sbt' + (i === sbTabIdx ? ' on' : ''), onclick: () => { sbTabIdx = i; buildSidebar(); } }, t))); sbEl.append(tabs);
  const body = h('div', { class: 'sbb' }); sbEl.append(body); const o = S.mode === 'EDIT' ? null : S.active;
  if (sbTabIdx === 0) {
    if (!o) { body.append(h('div', { class: 'hint' }, S.mode === 'EDIT' ? 'Median: ' + (E.sel.v.size ? E.sel.v.size + ' vertices' : 'nothing selected') : 'No active object')); return; }
    const mk = (title, get, set, step, unit) => { const c = h('div', { class: 'col' }, h('div', { class: 'lbl' }, title)); ['X', 'Y', 'Z'].forEach((a, i) => c.append(num({ l: a, v: get(i), step, unit, prec: 3, start: () => C.pushUndo('Transform'), cb: (v) => { set(i, v); updatePivot(); bus.emit('xform'); invalidate(); } }))); return c; };
    body.append(mk('Location', (i) => o.position.getComponent(i), (i, v) => o.position.setComponent(i, v), 0.02, ' m'), mk('Rotation', (i) => [o.rotation.x, o.rotation.y, o.rotation.z][i] / D2R, (i, v) => { const r = [o.rotation.x, o.rotation.y, o.rotation.z]; r[i] = v * D2R; o.rotation.set(...r); }, 1, '\u00b0'), mk('Scale', (i) => o.scale.getComponent(i), (i, v) => o.scale.setComponent(i, v), 0.02, ''));
    if (o.geometry && o.geometry.boundingBox) { const sz = o.geometry.boundingBox.getSize(new THREE.Vector3()); body.append(mk('Dimensions', (i) => sz.getComponent(i) * o.scale.getComponent(i), (i, v) => { const b = sz.getComponent(i) || 1; o.scale.setComponent(i, v / b); }, 0.02, ' m')); }
  } else if (sbTabIdx === 1) { body.append(h('div', { class: 'lbl' }, 'Active Tool'), h('div', { class: 'hint' }, S.tool), h('div', { class: 'hint' }, S.mode === 'OBJECT' ? 'Tip: drag the axis gizmo to orbit, two fingers to pan/zoom.' : '')); }
  else {
    body.append(h('div', { class: 'lbl' }, '3D Cursor'));
    ['X', 'Y', 'Z'].forEach((a, i) => body.append(num({ l: a, v: S.cursor.getComponent(i), step: 0.02, cb: (v) => { S.cursor.setComponent(i, v); cursorSpr.position.copy(S.cursor); invalidate(); } })));
    body.append(h('div', { class: 'lbl' }, 'View'), num({ l: 'Focal Length', v: (18 / Math.tan((camP.fov * D2R * camP.aspect) ? Math.atan(Math.tan(camP.fov * D2R / 2) * camP.aspect) : 1)), min: 10, max: 300, step: 1, unit: ' mm', cb: (v) => { camP.fov = (2 * Math.atan(18 / v / camP.aspect)) / D2R; camP.updateProjectionMatrix(); invalidate(); } }), num({ l: 'Clip Start', v: camP.near, min: 0.001, max: 100, step: 0.01, cb: (v) => { camP.near = v; camP.updateProjectionMatrix(); invalidate(); } }));
  }
}
let sbBusy = false; sbEl.addEventListener('pointerdown', () => { sbBusy = true; }); const sbRel = () => { if (sbBusy) { sbBusy = false; buildSidebar(); } }; sbEl.addEventListener('pointerup', sbRel); sbEl.addEventListener('pointercancel', sbRel);
let sbQ = false; ['select', 'xform', 'frame', 'mode', 'prop', 'scene'].forEach((e) => bus.on(e, () => { updateInfo(); if (sidebarOn && !sbQ && !sbBusy) { sbQ = true; requestAnimationFrame(() => { sbQ = false; buildSidebar(); }); } }));
// ---------- Init ----------
export function initViewport() {
  wrap.append(dom, anno, boxEl); root.append(wrap, tb, nav, info, sbEl, sbTab, lastBox); buildHeader(); buildToolbar(); buildNav(); mkCtl(); ro.observe(wrap); syncShading(); updateInfo();
  bus.on('select', () => { updatePivot(); }); bus.on('frame', () => { invalidate(); }); bus.on('undo', () => { updatePivot(); updateInfo(); });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return; const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z') { e.shiftKey ? C.redo() : C.undo(); e.preventDefault(); } else if (k === 'tab') { e.preventDefault(); setMode(S.mode === 'EDIT' ? 'OBJECT' : 'EDIT'); } else if (k === 'n') toggleSidebar();
    else if (k === 'x' || k === 'delete') { S.mode === 'EDIT' ? R.hooks.editDelete && R.hooks.editDelete() : OBJ.del(); } else if (k === 'g') setTool('move'); else if (k === 'r') setTool('rotate'); else if (k === 's' && !e.ctrlKey) setTool('scale'); else if (k === 'a') (S.mode === 'EDIT' ? R.hooks.editAll(true) : C.selectAll(true)); else if (k === 'b') setTool('select');
    else if (e.shiftKey && k === 'd') OBJ.dup(); else if (k === 'i' && S.mode === 'OBJECT') OBJ.key(); else if (k === ' ') { S.playing = !S.playing; bus.emit('play'); e.preventDefault(); }
  });
}
vp.setShadingMode = setShading; vp.frame = () => {}; vp.hideHelpers = hideHelpers; vp.cursorSpr = cursorSpr; vp.updateInfo = updateInfo; vp.syncCamAll = camSyncAll;
