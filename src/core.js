import * as THREE from 'three';
import * as M from './mesh.js';
import { defShader, evalGeo } from './ndefs.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

export const bus = {
  m: {},
  on(e, f) { (this.m[e] = this.m[e] || []).push(f); return () => { this.m[e] = this.m[e].filter((x) => x !== f); }; },
  held: null,
  emit(e, a) { if (this.held) { this.held.set(e, a); return; } (this.m[e] || []).slice().forEach((f) => f(a)); },
  hold() { if (!this.held) this.held = new Map(); },
  release() { const h = this.held; this.held = null; if (h) h.forEach((a, e) => this.emit(e, a)); }
};
export const R = { hooks: {}, dirty: () => {} };
const loadCfg = () => { try { return JSON.parse(localStorage.getItem('bm_cfg') || '{}'); } catch (e) { return {}; } };
export const CFG = Object.assign({ ui: 1, quality: 'auto', tips: true }, loadCfg());
export const saveCfg = () => { try { localStorage.setItem('bm_cfg', JSON.stringify(CFG)); } catch (e) { /* abaikan */ } };

export const S = {
  scene: new THREE.Scene(),
  sel: new Set(), active: null, mode: 'OBJECT', tool: 'select', selMode: 'v', selOp: 'set',
  shading: 'solid', xray: false, ov: { grid: true, axes: true, stats: false, outline: true, wire: true, text: true },
  pivot: 'edge', orient: 'global', snap: false, prop: false, propSize: 1,
  frame: 1, fs: 1, fe: 250, fps: 24, playing: false, autokey: false,
  mats: [], world: { color: '#050505', strength: 1 },
  render: { engine: 'EEVEE', vsamples: 16, samples: 64, ao: false, bloom: false, shadows: true, vt: 'AgX', exposure: 0, resX: 1920, resY: 1080, pct: 50, fmt: 'PNG', path: '//render_' },
  cursor: new THREE.Vector3(), camView: false, persp: true, workspace: 'Layout', nid: 1,
  comp: null, useComp: false, sceneCam: null, name: 'Untitled', texSize: 1024,
  brush: { type: 'draw', radius: 0.5, strength: 0.5, sub: false, sym: [false, false, false], color: '#ff5a3c', blend: 'mix' },
  uvSel: new Set(), unit: { scale: 1, sys: 'Metric' }
};
export const E = { obj: null, sel: { v: new Set(), e: new Set(), f: new Set() }, act: null };
export const DEFMAT = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.5, metalness: 0 });
THREE.ColorManagement.enabled = true;

export const allObjs = () => { const a = []; S.scene.traverse((o) => { if (o.userData.bl) a.push(o); }); return a; };
export const isSel = (o) => S.sel.has(o);
export function uniqueName(base) {
  const names = new Set(allObjs().map((o) => o.name)); if (!names.has(base)) return base;
  let i = 1; while (names.has(base + '.' + String(i).padStart(3, '0'))) i++; return base + '.' + String(i).padStart(3, '0');
}
const baseInfo = (kind) => ({ id: S.nid++, kind, mat: -1, mods: [], keys: {}, hide: false, hideR: false, gn: null, color: '#cccccc' });

// ---------- Material ----------
const texCache = new WeakMap();
export function texFor(cv) {
  let t = texCache.get(cv); if (!t) { t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; texCache.set(cv, t); }
  return t;
}
const chk = new Map();
export function checkerCanvas(c1, c2, n) {
  const k = c1 + c2 + n; if (chk.has(k)) return chk.get(k);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); const s = 256 / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? c2 : c1; g.fillRect(x * s, y * s, s + 1, s + 1); }
  chk.set(k, cv); return cv;
}
export function newMat(name) {
  const m = { name: name || 'Material', ...defShader(), back: false, tex: null, m: null };
  m.name = name || 'Material'; S.mats.push(m); syncMat(m); return S.mats.length - 1;
}
function sock(mat, n, s) {
  const l = mat.links.find((k) => k.tn === n.id && k.ts === s); const src = l && mat.nodes.find((x) => x.id === l.fn);
  if (!src) return { v: n.v[s] };
  if (src.t === 'RGB') return { v: src.v.color }; if (src.t === 'VALUE') return { v: src.v.val };
  if (src.t === 'CHECKER') return { tex: checkerCanvas(src.v.c1, src.v.c2, Math.round(src.v.scale)) };
  if (src.t === 'IMAGE') return { tex: mat.tex || checkerCanvas('#ffffff', '#bdbdbd', 8) };
  return { v: n.v[s] };
}
export function syncMat(mat) {
  if (!mat.m) mat.m = new THREE.MeshPhysicalMaterial({ color: 0xcccccc });
  const m = mat.m; const out = mat.nodes.find((n) => n.t === 'OUT'); const l = out && mat.links.find((k) => k.tn === out.id && k.ts === 'surf');
  const b = l && mat.nodes.find((n) => n.id === l.fn && n.t === 'BSDF');
  m.side = mat.back ? THREE.FrontSide : THREE.DoubleSide;
  if (!b) { m.color.set('#ff00ff'); m.map = null; m.needsUpdate = true; return; }
  const base = sock(mat, b, 'base'); const t0 = m.map;
  if (base.tex) { m.color.set('#ffffff'); m.map = texFor(base.tex); } else { m.color.set(base.v); m.map = null; }
  if ((t0 === null) !== (m.map === null)) m.needsUpdate = true;
  m.metalness = +sock(mat, b, 'metal').v; m.roughness = +sock(mat, b, 'rough').v; m.ior = +sock(mat, b, 'ior').v;
  const al = +sock(mat, b, 'alpha').v; m.opacity = al; m.transparent = al < 1; m.transmission = +sock(mat, b, 'trans').v;
  const es = +sock(mat, b, 'estr').v; m.emissive.set(sock(mat, b, 'emit').v); m.emissiveIntensity = es; if (es <= 0) m.emissive.set('#000000');
}
export const matOf = (o) => { const i = o.userData.bl.mat; return i >= 0 ? S.mats[i] : null; };

// ---------- Geometri ----------
function triangulate(m, f, n) {
  if (f.length === 3) return [[0, 1, 2]];
  if (f.length === 4) return [[0, 1, 2], [0, 2, 3]];
  const ax = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])]; const d = ax[0] > ax[1] && ax[0] > ax[2] ? 0 : ax[1] > ax[2] ? 1 : 2;
  const [a, b] = d === 0 ? [1, 2] : d === 1 ? [0, 2] : [0, 1];
  const pts = f.map((i) => new THREE.Vector2(m.v[i][a], m.v[i][b]));
  let tr = THREE.ShapeUtils.triangulateShape(pts, []);
  if (!tr.length) tr = f.slice(2).map((_, i) => [0, i + 1, i + 2]);
  return tr.map((t) => { const A = m.v[f[t[0]]], B = m.v[f[t[1]]], C = m.v[f[t[2]]]; return M.V.dot(M.V.cross(M.V.sub(B, A), M.V.sub(C, A)), n) < 0 ? [t[0], t[2], t[1]] : t; });
}
export function buildGeometry(m) {
  const fn = m.f.map((f) => M.newell(m, f)), nf = fn.map(M.V.norm);
  const vf = m.v.map(() => []); m.f.forEach((f, i) => f.forEach((v) => vf[v].push(i)));
  const vn = m.v.map((_, i) => { let n = [0, 0, 0]; vf[i].forEach((fi) => { n = M.V.add(n, fn[fi]); }); return M.V.norm(n); });
  if (!m.uv || m.uv.length !== m.f.length) m.uv = M.genUV(m, m.uvm || 'box');
  const pos = [], nor = [], uvs = [], on = [], tf = []; const cosA = m.auto > 0 ? Math.cos((m.auto * Math.PI) / 180) : null;
  m.f.forEach((f, fi) => {
    triangulate(m, f, nf[fi]).forEach((t) => {
      t.forEach((li) => {
        const vi = f[li], p = m.v[vi]; pos.push(p[0], p[1], p[2]); let n = nf[fi];
        if (m.smooth) { if (cosA !== null) { let a = [0, 0, 0]; vf[vi].forEach((g) => { if (M.V.dot(nf[g], nf[fi]) >= cosA) a = M.V.add(a, fn[g]); }); n = M.V.norm(a); } else n = vn[vi]; }
        nor.push(n[0], n[1], n[2]); const u = (m.uv[fi] && m.uv[fi][li]) || [0, 0]; uvs.push(u[0], u[1]); on.push(vn[vi][0], vn[vi][1], vn[vi][2]);
      });
      tf.push(fi);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('onormal', new THREE.Float32BufferAttribute(on, 3));
  g.userData.triFace = tf; g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
export function evaluated(o) {
  const bl = o.userData.bl; let m = bl.mesh; if (!m) return null;
  m = M.evalMods(m, bl.mods); if (bl.gn && bl.gn.on) m = evalGeo(bl.gn, m); return m;
}
export const isEditing = (o) => (S.mode === 'EDIT' || S.mode === 'SCULPT' || S.mode === 'PAINT') && S.active === o;
export function rebuildGeo(o) {
  const bl = o.userData.bl; if (!bl.mesh) return;
  const m = isEditing(o) ? bl.mesh : evaluated(o);
  const g = buildGeometry(m); if (o.geometry) o.geometry.dispose(); o.geometry = g;
  if (o.userData.outline) o.userData.outline.geometry = g;
  bl.eval = m; R.dirty();
}
export function refreshObject(o) { rebuildGeo(o); applyShading(o); bus.emit('geo', o); }

// Material matcap prosedural untuk mode Solid
let matcapTex = null;
function getMatcap() {
  if (matcapTex) return matcapTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(46, 40, 4, 64, 64, 66); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, '#d6d6d6'); gr.addColorStop(0.75, '#7d7d7d'); gr.addColorStop(1, '#3a3a3a');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); matcapTex = new THREE.CanvasTexture(cv); matcapTex.colorSpace = THREE.SRGBColorSpace; return matcapTex;
}
export function applyShading(o) {
  const bl = o.userData.bl; if (bl.kind !== 'MESH') return; const sh = S.shading; let mat;
  if (sh === 'wire') { mat = bl._wm || (bl._wm = new THREE.MeshBasicMaterial({ wireframe: true, color: 0 })); mat.color.set(S.sel.has(o) ? (o === S.active ? 0xffaa40 : 0xed5700) : 0x111111); }
  else if (sh === 'solid') {
    mat = bl._sm || (bl._sm = new THREE.MeshMatcapMaterial({ matcap: getMatcap(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    mat.color.set(bl.color || '#cccccc'); mat.transparent = S.xray; mat.opacity = S.xray ? 0.4 : 1; mat.depthWrite = !S.xray;
  } else { const m = matOf(o); mat = m ? m.m : DEFMAT; }
  o.material = mat; o.castShadow = o.receiveShadow = sh === 'render'; o.visible = !bl.hide;
}
export const applyShadingAll = () => { allObjs().forEach(applyShading); R.dirty(); };

// Outline seleksi (hull terbalik)
const olU = { res: { value: new THREE.Vector2(800, 400) } };
export const olRes = olU.res;
const olMat = (c) => new THREE.ShaderMaterial({
  uniforms: { res: olU.res, col: { value: new THREE.Color(c) } }, side: THREE.BackSide,
  vertexShader: 'attribute vec3 onormal; uniform vec2 res; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vec4 p=projectionMatrix*mv; vec3 n=normalize(normalMatrix*onormal); vec4 q=projectionMatrix*(mv+vec4(n,0.)); vec2 d=(q.xy/q.w-p.xy/p.w)*res; float l=length(d); d=l>1e-6?d/l:vec2(0.); p.xy+=d*(2.2/res)*p.w; gl_Position=p; }',
  fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.); }'
});
let olSel, olAct;
function setOutline(o, on, active) {
  let ol = o.userData.outline;
  if (!on) { if (ol) { o.remove(ol); o.userData.outline = null; } return; }
  olSel = olSel || olMat(0xed5700); olAct = olAct || olMat(0xffaa40);
  if (!ol) { ol = new THREE.Mesh(o.geometry, olSel); ol.raycast = () => {}; ol.userData.isOutline = true; o.add(ol); o.userData.outline = ol; }
  ol.material = active ? olAct : olSel; ol.geometry = o.geometry;
}
export function selVisuals() {
  if (R.bulk) return;
  allObjs().forEach((o) => {
    const bl = o.userData.bl; const s = S.sel.has(o), a = o === S.active;
    if (bl.kind === 'MESH') setOutline(o, s && S.shading !== 'wire' && S.ov.outline && !(S.mode === 'SCULPT' || S.mode === 'PAINT'), a);
    (o.userData.hm || []).forEach((m) => m.color.set(s ? (a ? 0xffaa40 : 0xed5700) : 0x000000));
    applyShading(o);
  });
  R.dirty();
}

// ---------- Pembuatan objek ----------
function addProxy(o, r) { const p = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); p.userData.proxy = o; o.add(p); }
function lines(pts, mat) { const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))); const l = new THREE.LineSegments(g, mat); l.raycast = () => {}; l.userData.helper = true; return l; }
const circle = (r, n, fn) => { const a = []; for (let i = 0; i < n; i++) { const t1 = (i / n) * Math.PI * 2, t2 = ((i + 1) / n) * Math.PI * 2; a.push(fn(Math.cos(t1) * r, Math.sin(t1) * r), fn(Math.cos(t2) * r, Math.sin(t2) * r)); } return a; };
export function construct(kind, name, extra = {}) {
  let o; const bl = { ...baseInfo(kind), ...(extra.bl || {}) };
  if (kind === 'MESH') {
    const mesh = extra.mesh; o = new THREE.Mesh(new THREE.BufferGeometry(), DEFMAT); bl.mesh = mesh;
  } else if (kind === 'LIGHT') {
    const li = Object.assign({ type: 'POINT', color: '#ffffff', energy: 1000, radius: 0.1, spot: 45, blend: 0.15, size: 2, shadow: true }, extra.light || {});
    if (li.type === 'SUN') { o = new THREE.DirectionalLight(0xffffff, 3); o.add(o.target); o.target.position.set(0, 0, -1); }
    else if (li.type === 'SPOT') { o = new THREE.SpotLight(0xffffff, 40, 0, Math.PI / 4, 0.15, 2); o.add(o.target); o.target.position.set(0, 0, -1); }
    else if (li.type === 'AREA') o = new THREE.RectAreaLight(0xffffff, 5, 2, 2);
    else o = new THREE.PointLight(0xffffff, 40, 0, 2);
    bl.light = li; const hm = new THREE.LineBasicMaterial({ color: 0 }); o.userData.hm = [hm];
    const L = (pts) => o.add(lines(pts, hm));
    if (li.type === 'SUN') { L(circle(0.25, 24, (x, y) => [x, y, 0])); const r = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; r.push([Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0], [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0]); } L(r); L([[0, 0, 0], [0, 0, -2]]); }
    else if (li.type === 'SPOT') { const a = Math.tan((li.spot * Math.PI) / 360); L([...circle(a * 1.5, 24, (x, y) => [x, y, -1.5]), [0, 0, 0], [a * 1.5, 0, -1.5], [0, 0, 0], [-a * 1.5, 0, -1.5], [0, 0, 0], [0, a * 1.5, -1.5], [0, 0, 0], [0, -a * 1.5, -1.5]]); }
    else if (li.type === 'AREA') { L([[-1, -1, 0], [1, -1, 0], [1, -1, 0], [1, 1, 0], [1, 1, 0], [-1, 1, 0], [-1, 1, 0], [-1, -1, 0], [0, 0, 0], [0, 0, -0.6]]); }
    else { L([...circle(0.22, 20, (x, y) => [x, y, 0]), ...circle(0.22, 20, (x, y) => [x, 0, y]), ...circle(0.22, 20, (x, y) => [0, x, y])]); }
    addProxy(o, 0.35);
  } else if (kind === 'CAMERA') {
    const ca = Object.assign({ lens: 50, ortho: false, clipS: 0.1, clipE: 100, sensor: 36, oscale: 6 }, extra.cam || {});
    o = new THREE.PerspectiveCamera(39.6, 16 / 9, ca.clipS, ca.clipE); bl.cam = ca; const hm = new THREE.LineBasicMaterial({ color: 0 }); o.userData.hm = [hm];
    const hw = 0.8, hh = 0.45, d = 1.3; const c = [[-hw, -hh, -d], [hw, -hh, -d], [hw, hh, -d], [-hw, hh, -d]];
    const pts = []; c.forEach((p, i) => { pts.push([0, 0, 0], p, p, c[(i + 1) % 4]); }); pts.push(c[3], [0, hh * 1.6, -d], [0, hh * 1.6, -d], c[2]);
    o.add(lines(pts, hm)); addProxy(o, 0.4);
  } else {
    o = new THREE.Object3D(); const hm = new THREE.LineBasicMaterial({ color: 0 }); o.userData.hm = [hm];
    o.add(lines([[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]], hm)); addProxy(o, 0.5);
  }
  bl.kind = kind; o.userData.bl = bl; o.name = name; return o;
}
export function lightSync(o) {
  const li = o.userData.bl.light; o.color.set(li.color); const on = S.shading === 'render' ? 1 : 0;
  if (li.type === 'SUN') o.intensity = li.energy * 3 * on; else if (li.type === 'AREA') { o.intensity = li.energy * 0.012 * on; o.width = o.height = li.size; } else o.intensity = li.energy * 0.04 * on;
  if (li.type === 'SPOT') { o.angle = (li.spot * Math.PI) / 360; o.penumbra = li.blend; }
  o.castShadow = !!li.shadow && S.shading === 'render' && li.type !== 'AREA';
  if (o.castShadow && o.shadow) { o.shadow.mapSize.set(CFG.quality === 'low' ? 512 : 1024, CFG.quality === 'low' ? 512 : 1024); o.shadow.bias = -0.0005; if (li.type === 'SUN') { const c = o.shadow.camera; c.left = c.bottom = -14; c.right = c.top = 14; c.far = 80; } }
  R.dirty();
}
export function camSync(o) {
  const ca = o.userData.bl.cam, asp = S.render.resX / S.render.resY;
  o.fov = (2 * Math.atan(18 / ca.lens / asp) * 180) / Math.PI; o.aspect = asp; o.near = ca.clipS; o.far = ca.clipE; o.updateProjectionMatrix(); R.dirty();
}
export function addToScene(o, select = true) {
  S.scene.add(o); const bl = o.userData.bl;
  if (bl.kind === 'MESH') { rebuildGeo(o); applyShading(o); } if (bl.kind === 'LIGHT') lightSync(o); if (bl.kind === 'CAMERA') { camSync(o); if (!S.sceneCam) S.sceneCam = o; }
  if (select) { S.sel.clear(); S.sel.add(o); S.active = o; }
  selVisuals(); bus.emit('scene'); bus.emit('select'); return o;
}
export function makeMeshObj(mesh, name, pos) {
  const o = construct('MESH', uniqueName(name), { mesh }); if (pos) o.position.copy(pos); return o;
}
export function addPrimitive(type, params, pos) {
  const mesh = M.PRIMS[type](params); const nm = { plane: 'Plane', cube: 'Cube', circle: 'Circle', grid: 'Grid', uvsphere: 'Sphere', icosphere: 'Icosphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Torus', monkey: 'Suzanne' }[type];
  const o = makeMeshObj(mesh, nm, pos || S.cursor); o.userData.bl.prim = type; return addToScene(o);
}
export function addLight(type, pos) { const o = construct('LIGHT', uniqueName({ POINT: 'Point', SUN: 'Sun', SPOT: 'Spot', AREA: 'Area' }[type]), { light: { type, energy: type === 'SUN' ? 1 : 1000 } }); o.position.copy(pos || S.cursor); return addToScene(o); }
export function addCamera(pos) { const o = construct('CAMERA', uniqueName('Camera')); o.position.copy(pos || S.cursor); o.rotation.set(Math.PI / 2, 0, 0); return addToScene(o); }
export function addEmpty(pos) { const o = construct('EMPTY', uniqueName('Empty')); o.position.copy(pos || S.cursor); return addToScene(o); }

// ---------- Seleksi & hapus ----------
export function select(o, op = 'set') {
  if (op === 'set') { S.sel.clear(); if (o) { S.sel.add(o); S.active = o; } }
  else if (op === 'add') { if (o) { S.sel.add(o); S.active = o; } }
  else if (op === 'sub') { S.sel.delete(o); if (S.active === o) S.active = [...S.sel].pop() || S.active; }
  else if (op === 'toggle') { if (S.sel.has(o)) S.sel.delete(o); else { S.sel.add(o); S.active = o; } }
  selVisuals(); bus.emit('select');
}
export function selectAll(on = true) { S.sel.clear(); if (on) allObjs().forEach((o) => { if (!o.userData.bl.hide) S.sel.add(o); }); if (on && !S.active) S.active = [...S.sel][0] || null; selVisuals(); bus.emit('select'); }
export function removeObject(o) {
  [...o.children].forEach((c) => { if (c.userData.bl) { S.scene.attach(c); } });
  o.parent && o.parent.remove(o); if (o.geometry && o.userData.bl.kind === 'MESH') o.geometry.dispose();
  S.sel.delete(o); if (S.active === o) S.active = null; if (S.sceneCam === o) S.sceneCam = allObjs().find((x) => x.userData.bl.kind === 'CAMERA') || null;
}
export function deleteObjects(list) { list.forEach(removeObject); selVisuals(); bus.emit('scene'); bus.emit('select'); }
export function serObj(o) {
  const bl = o.userData.bl; const r = (a) => a.map((x) => +x.toFixed(5));
  const d = { id: bl.id, name: o.name, kind: bl.kind, pos: r(o.position.toArray()), rot: r([o.rotation.x, o.rotation.y, o.rotation.z]), scl: r(o.scale.toArray()),
    parent: o.parent && o.parent.userData.bl ? o.parent.userData.bl.id : null, mat: bl.mat, mods: bl.mods, keys: bl.keys, hide: bl.hide, hideR: bl.hideR, gn: bl.gn, color: bl.color, prim: bl.prim, disp: bl.disp, joint: bl.joint, rest: bl.rest };
  if (bl.mesh) { const m = bl.mesh; d.mesh = { v: m.v.map(r), f: m.f, e: m.e, smooth: m.smooth, auto: m.auto, uvm: m.uvm, uv: m.uvEdited ? m.uv.map((f) => f.map((u) => r(u))) : null, uvEdited: !!m.uvEdited }; }
  if (bl.light) d.light = bl.light; if (bl.cam) d.cam = bl.cam; return d;
}
function build(d) {
  const o = construct(d.kind, d.name, { mesh: d.mesh ? { ...d.mesh, e: d.mesh.e || [] } : null, light: d.light, cam: d.cam });
  const bl = o.userData.bl; bl.id = d.id; bl.mat = d.mat; bl.mods = d.mods || []; bl.keys = d.keys || {}; bl.hide = !!d.hide; bl.hideR = !!d.hideR; bl.gn = d.gn || null; bl.color = d.color || '#cccccc'; bl.prim = d.prim; bl.disp = d.disp; bl.joint = d.joint; bl.rest = d.rest;
  o.position.fromArray(d.pos); o.rotation.set(d.rot[0], d.rot[1], d.rot[2]); o.scale.fromArray(d.scl); return o;
}
export function duplicateObjects(list) {
  const map = new Map(), out = [];
  list.forEach((src) => {
    const d = JSON.parse(JSON.stringify(serObj(src))); d.id = S.nid++; d.name = uniqueName(src.name); const o = build(d); map.set(src, o);
    const par = src.parent && map.get(src.parent); (par || src.parent || S.scene).add(o); if (src.parent && !par && src.parent.userData.bl) src.parent.add(o);
    const bl = o.userData.bl; if (bl.kind === 'MESH') { rebuildGeo(o); applyShading(o); } if (bl.kind === 'LIGHT') lightSync(o); if (bl.kind === 'CAMERA') camSync(o); out.push(o);
  });
  S.sel.clear(); out.forEach((o) => S.sel.add(o)); S.active = out[out.length - 1] || S.active; selVisuals(); bus.emit('scene'); bus.emit('select'); return out;
}
export function setParent(children, parent) { children.forEach((c) => { if (c !== parent) parent.attach(c); }); bus.emit('scene'); }
export function clearParent(list) { list.forEach((c) => { if (c.parent !== S.scene) S.scene.attach(c); }); bus.emit('scene'); }

// ---------- Animasi ----------
const ease = (t) => t * t * (3 - 2 * t);
function interp(a, f) {
  if (f <= a[0].f) return a[0].v; const L = a[a.length - 1]; if (f >= L.f) return L.v;
  for (let i = 0; i < a.length - 1; i++) {
    if (f >= a[i].f && f <= a[i + 1].f) { let t = (f - a[i].f) / (a[i + 1].f - a[i].f); if (a[i].i !== 'linear') t = ease(t); return a[i].v.map((x, k) => x + (a[i + 1].v[k] - x) * t); }
  }
  return L.v;
}
export function insertKey(o, chs = ['loc', 'rot', 'scl'], f = S.frame) {
  const k = o.userData.bl.keys; const val = { loc: o.position.toArray(), rot: [o.rotation.x, o.rotation.y, o.rotation.z], scl: o.scale.toArray() };
  chs.forEach((c) => { const a = k[c] || (k[c] = []); const e = a.find((x) => x.f === f); if (e) e.v = val[c].slice(); else { a.push({ f, v: val[c].slice(), i: 'bezier' }); a.sort((x, y) => x.f - y.f); } });
  bus.emit('keys');
}
export function clearKeys(o) { o.userData.bl.keys = {}; bus.emit('keys'); }
export function evalAnim(f = S.frame) {
  allObjs().forEach((o) => {
    const k = o.userData.bl.keys; for (const c in k) { const a = k[c]; if (!a || !a.length) continue; const v = interp(a, f); if (c === 'loc') o.position.fromArray(v); else if (c === 'rot') o.rotation.set(v[0], v[1], v[2]); else o.scale.fromArray(v); }
  });
  R.dirty();
}
export function setFrame(f) { S.frame = Math.round(f); evalAnim(); bus.emit('frame'); }
export const hasKeys = (o) => Object.keys(o.userData.bl.keys || {}).some((c) => o.userData.bl.keys[c].length);

// ---------- Undo & serialisasi ----------
export function serializeScene(full = false) {
  const d = {
    ver: 1, nid: S.nid, objs: allObjs().map(serObj), active: S.active ? S.active.userData.bl.id : null, sel: [...S.sel].map((o) => o.userData.bl.id),
    cam: S.sceneCam ? S.sceneCam.userData.bl.id : null, world: S.world, render: S.render, frame: S.frame, fs: S.fs, fe: S.fe, fps: S.fps, cursor: S.cursor.toArray(), comp: S.comp, useComp: S.useComp, name: S.name,
    mats: S.mats.map((m) => ({ name: m.name, nodes: m.nodes, links: m.links, nid: m.nid, back: m.back, tex: full && m.tex ? m.tex.toDataURL('image/png') : null }))
  };
  return d;
}
function clearScene() {
  allObjs().forEach((o) => { if (o.geometry && o.userData.bl.kind === 'MESH') o.geometry.dispose(); });
  [...S.scene.children].forEach((c) => S.scene.remove(c)); S.sel.clear(); S.active = null; S.sceneCam = null;
}
export function loadScene(d, texs) {
  clearScene(); S.nid = d.nid; S.world = d.world || S.world; Object.assign(S.render, d.render || {}); S.frame = d.frame; S.fs = d.fs; S.fe = d.fe; S.fps = d.fps; S.cursor.fromArray(d.cursor || [0, 0, 0]);
  S.comp = d.comp || null; S.useComp = !!d.useComp; S.name = d.name || S.name;
  S.mats = (d.mats || []).map((m, i) => {
    const mm = { name: m.name, nodes: m.nodes, links: m.links, nid: m.nid, back: m.back, tex: texs ? texs[i] || null : null, m: null };
    if (!texs && m.tex) { const cv = document.createElement('canvas'); cv.width = cv.height = S.texSize; const im = new Image(); im.onload = () => { cv.width = im.width; cv.height = im.height; cv.getContext('2d').drawImage(im, 0, 0); syncMat(mm); applyShadingAll(); }; im.src = m.tex; mm.tex = cv; }
    syncMat(mm); return mm;
  });
  const map = new Map();
  d.objs.forEach((od) => { const o = build(od); map.set(od.id, o); (od.parent && map.get(od.parent) ? map.get(od.parent) : S.scene).add(o); });
  map.forEach((o) => { const bl = o.userData.bl; if (bl.kind === 'MESH') { rebuildGeo(o); } if (bl.kind === 'LIGHT') lightSync(o); if (bl.kind === 'CAMERA') camSync(o); });
  S.active = map.get(d.active) || null; (d.sel || []).forEach((id) => { if (map.get(id)) S.sel.add(map.get(id)); }); S.sceneCam = map.get(d.cam) || allObjs().find((o) => o.userData.bl.kind === 'CAMERA') || null;
  allObjs().forEach(applyShading); selVisuals(); bus.emit('scene'); bus.emit('select'); bus.emit('frame'); R.dirty();
}
const U = { st: [], re: [], last: 0, lab: '' };
const snap = () => ({ d: JSON.stringify(serializeScene()), texs: S.mats.map((m) => m.tex), mode: S.mode, edit: S.mode === 'EDIT' ? { v: [...E.sel.v], e: [...E.sel.e], f: [...E.sel.f] } : null });
export function pushUndo(label = 'Action') {
  if (R.hooks.changed) R.hooks.changed(); if (R.bulk) return;
  const now = performance.now(); if (label === U.lab && now - U.last < 700) { U.last = now; return; }
  U.lab = label; U.last = now; U.st.push(snap()); if (U.st.length > 40) U.st.shift(); U.re = []; bus.emit('undo');
}
function restore(s) {
  const hadEdit = S.mode === 'EDIT'; if (hadEdit) R.hooks.exitEdit && R.hooks.exitEdit(true);
  loadScene(JSON.parse(s.d), s.texs);
  if (s.mode === 'EDIT' && S.active) { R.hooks.enterEdit && R.hooks.enterEdit(s.edit); }
  bus.emit('undo');
}
export function undo() { if (!U.st.length) return false; if (R.hooks.changed) R.hooks.changed(); U.re.push(snap()); restore(U.st.pop()); U.lab = ''; return true; }
export function redo() { if (!U.re.length) return false; if (R.hooks.changed) R.hooks.changed(); U.st.push(snap()); restore(U.re.pop()); U.lab = ''; return true; }
export const undoInfo = () => ({ u: U.st.length, r: U.re.length });

// ---------- Template / reset ----------
export function newScene(kind = 'general') {
  if (S.mode !== 'OBJECT') R.hooks.setMode && R.hooks.setMode('OBJECT');
  clearScene(); S.mats = []; S.nid = 1; S.frame = 1; S.fs = 1; S.fe = 250; S.fps = 24; S.cursor.set(0, 0, 0); S.name = 'Untitled'; S.comp = null; S.useComp = false; S.world = { color: '#050505', strength: 1 };
  S.render.resX = 1920; S.render.resY = 1080; S.render.pct = 50; S.uvSel.clear();
  const cam = construct('CAMERA', 'Camera'); cam.position.set(7.36, -6.93, 4.96); cam.rotation.set(1.1093, 0, 0.8149); addToScene(cam, false);
  const lt = construct('LIGHT', 'Light', { light: { type: 'POINT', energy: 1000 } }); lt.position.set(4.08, 1.01, 5.9); addToScene(lt, false);
  if (kind === 'general' || kind === 'vfx' || kind === 'video') { if (kind !== 'vfx') { const c = makeMeshObj(M.PRIMS.cube(), 'Cube'); addToScene(c, true); } }
  if (kind === 'sculpt') { const s = makeMeshObj(M.PRIMS.uvsphere({ segments: 48, rings: 24, radius: 1.2 }), 'Sphere'); s.userData.bl.mesh.smooth = true; addToScene(s, true); }
  if (kind === '2d') { const p = makeMeshObj(M.PRIMS.plane({ size: 4 }), 'Plane'); p.rotation.x = Math.PI / 2; addToScene(p, true); }
  S.active = [...S.sel][0] || null; selVisuals(); U.st = []; U.re = []; bus.emit('scene'); bus.emit('select'); bus.emit('frame'); bus.emit('undo'); R.dirty();
}
export function stats() {
  let v = 0, e = 0, f = 0, t = 0, o = 0; allObjs().forEach((x) => { o++; const m = x.userData.bl.eval || x.userData.bl.mesh; if (m && x.userData.bl.kind === 'MESH' && !x.userData.bl.hide) { v += m.v.length; e += M.edgeMap(m).size; f += m.f.length; m.f.forEach((p) => { t += p.length - 2; }); } });
  return { o, v, e, f, t };
}
