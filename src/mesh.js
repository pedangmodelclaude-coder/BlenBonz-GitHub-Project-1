// Pustaka mesh murni (tanpa three.js). Mesh = {v:[[x,y,z]], f:[[i..]], e:[[a,b]] (edge lepas), smooth, auto, uvm, uv}
export const edgeKey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
export const parseKey = (k) => k.split('_').map(Number);
export const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  avg: (l) => { const r = [0, 0, 0]; for (const p of l) { r[0] += p[0]; r[1] += p[1]; r[2] += p[2]; } const n = l.length || 1; return [r[0] / n, r[1] / n, r[2] / n]; }
};
export const newMesh = () => ({ v: [], f: [], e: [], smooth: false, auto: 0, uvm: 'box', uv: null });
export const cloneMesh = (m) => ({
  ...m,
  v: m.v.map((p) => p.slice()), f: m.f.map((f) => f.slice()), e: (m.e || []).map((e) => e.slice()),
  uv: m.uv ? m.uv.map((a) => a.map((u) => u.slice())) : null
});
export function newell(m, f) {
  const n = [0, 0, 0];
  for (let i = 0; i < f.length; i++) {
    const a = m.v[f[i]], b = m.v[f[(i + 1) % f.length]];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
export const faceNormal = (m, f) => V.norm(newell(m, f));
export const faceCenter = (m, f) => V.avg(f.map((i) => m.v[i]));
export function bbox(vs) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of vs) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
  if (!vs.length) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min: mn, max: mx };
}
export function edgeMap(m) {
  const em = new Map();
  m.f.forEach((f, fi) => f.forEach((a, k) => {
    const b = f[(k + 1) % f.length], key = edgeKey(a, b);
    let e = em.get(key);
    if (!e) { e = { a: Math.min(a, b), b: Math.max(a, b), f: [] }; em.set(key, e); }
    e.f.push(fi);
  }));
  (m.e || []).forEach(([a, b]) => { const key = edgeKey(a, b); if (!em.has(key)) em.set(key, { a: Math.min(a, b), b: Math.max(a, b), f: [] }); });
  return em;
}
export function vertexNormals(m) {
  const n = m.v.map(() => [0, 0, 0]);
  m.f.forEach((f) => { const nv = newell(m, f); f.forEach((i) => { n[i][0] += nv[0]; n[i][1] += nv[1]; n[i][2] += nv[2]; }); });
  return n.map(V.norm);
}
export function transformMesh(m, fn) { m.v = m.v.map((p) => fn(p)); m.uv = null; return m; }
export function mergeMeshes(list) {
  const o = newMesh();
  for (const m of list) {
    const off = o.v.length;
    m.v.forEach((p) => o.v.push(p.slice()));
    m.f.forEach((f) => o.f.push(f.map((i) => i + off)));
    (m.e || []).forEach((e) => o.e.push([e[0] + off, e[1] + off]));
  }
  return o;
}
function orient(m) { // pastikan normal menghadap keluar (untuk bentuk cembung)
  const c = V.avg(m.v);
  m.f = m.f.map((f) => (V.dot(faceNormal(m, f), V.sub(faceCenter(m, f), c)) < 0 ? f.slice().reverse() : f));
  return m;
}
// ---------- Primitif ----------
export const PRIMS = {
  plane({ size = 2 } = {}) {
    const s = size / 2; const m = newMesh(); m.uvm = 'planar';
    m.v = [[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0]]; m.f = [[0, 1, 2, 3]]; return m;
  },
  cube({ size = 2 } = {}) {
    const s = size / 2; const m = newMesh();
    m.v = [[-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s], [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s]];
    m.f = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 7, 3], [1, 2, 6, 5]]; return m;
  },
  circle({ verts = 32, radius = 1, fill = 'none' } = {}) {
    const m = newMesh(); m.uvm = 'planar';
    for (let i = 0; i < verts; i++) { const a = (i / verts) * Math.PI * 2; m.v.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]); }
    if (fill === 'ngon') m.f.push(m.v.map((_, i) => i));
    else for (let i = 0; i < verts; i++) m.e.push([i, (i + 1) % verts]);
    return m;
  },
  grid({ xd = 10, yd = 10, size = 2 } = {}) {
    const m = newMesh(); m.uvm = 'planar'; const s = size / 2;
    for (let j = 0; j <= yd; j++) for (let i = 0; i <= xd; i++) m.v.push([-s + (size * i) / xd, -s + (size * j) / yd, 0]);
    for (let j = 0; j < yd; j++) for (let i = 0; i < xd; i++) { const a = j * (xd + 1) + i; m.f.push([a, a + 1, a + xd + 2, a + xd + 1]); }
    return m;
  },
  uvsphere({ segments = 32, rings = 16, radius = 1 } = {}) {
    const m = newMesh(); m.uvm = 'sphere'; m.smooth = true;
    m.v.push([0, 0, radius]);
    for (let i = 1; i < rings; i++) {
      const t = (Math.PI * i) / rings;
      for (let j = 0; j < segments; j++) { const p = (2 * Math.PI * j) / segments; m.v.push([radius * Math.sin(t) * Math.cos(p), radius * Math.sin(t) * Math.sin(p), radius * Math.cos(t)]); }
    }
    m.v.push([0, 0, -radius]);
    const ring = (i, j) => 1 + (i - 1) * segments + (((j % segments) + segments) % segments);
    for (let j = 0; j < segments; j++) m.f.push([0, ring(1, j), ring(1, j + 1)]);
    for (let i = 1; i < rings - 1; i++) for (let j = 0; j < segments; j++) m.f.push([ring(i, j), ring(i + 1, j), ring(i + 1, j + 1), ring(i, j + 1)]);
    const last = m.v.length - 1;
    for (let j = 0; j < segments; j++) m.f.push([last, ring(rings - 1, j + 1), ring(rings - 1, j)]);
    return m;
  },
  icosphere({ subdivisions = 2, radius = 1 } = {}) {
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(V.norm);
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let s = 1; s < subdivisions; s++) {
      const cache = new Map(), nf = [];
      const mid = (a, b) => { const k = edgeKey(a, b); if (!cache.has(k)) { cache.set(k, v.length); v.push(V.norm(V.avg([v[a], v[b]]))); } return cache.get(k); };
      f.forEach(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); });
      f = nf;
    }
    const m = newMesh(); m.uvm = 'sphere'; m.smooth = true; m.v = v.map((p) => V.mul(p, radius)); m.f = f; return orient(m);
  },
  cylinder({ verts = 32, radius = 1, depth = 2 } = {}) {
    const m = newMesh(); m.uvm = 'cyl'; const h = depth / 2;
    for (let i = 0; i < verts; i++) { const a = (i / verts) * Math.PI * 2; m.v.push([Math.cos(a) * radius, Math.sin(a) * radius, -h]); }
    for (let i = 0; i < verts; i++) { const a = (i / verts) * Math.PI * 2; m.v.push([Math.cos(a) * radius, Math.sin(a) * radius, h]); }
    for (let i = 0; i < verts; i++) { const j = (i + 1) % verts; m.f.push([i, j, j + verts, i + verts]); }
    m.f.push(Array.from({ length: verts }, (_, i) => i + verts)); m.f.push(Array.from({ length: verts }, (_, i) => verts - 1 - i));
    return m;
  },
  cone({ verts = 32, radius1 = 1, radius2 = 0, depth = 2 } = {}) {
    const m = newMesh(); m.uvm = 'cyl'; const h = depth / 2;
    for (let i = 0; i < verts; i++) { const a = (i / verts) * Math.PI * 2; m.v.push([Math.cos(a) * radius1, Math.sin(a) * radius1, -h]); }
    if (radius2 > 1e-6) {
      for (let i = 0; i < verts; i++) { const a = (i / verts) * Math.PI * 2; m.v.push([Math.cos(a) * radius2, Math.sin(a) * radius2, h]); }
      for (let i = 0; i < verts; i++) { const j = (i + 1) % verts; m.f.push([i, j, j + verts, i + verts]); }
      m.f.push(Array.from({ length: verts }, (_, i) => i + verts));
    } else {
      m.v.push([0, 0, h]);
      for (let i = 0; i < verts; i++) m.f.push([i, (i + 1) % verts, verts]);
    }
    m.f.push(Array.from({ length: verts }, (_, i) => verts - 1 - i));
    return m;
  },
  torus({ major = 1, minor = 0.25, ms = 48, ns = 12 } = {}) {
    const m = newMesh(); m.uvm = 'cyl'; m.smooth = true;
    for (let i = 0; i < ms; i++) for (let j = 0; j < ns; j++) {
      const a = (i / ms) * Math.PI * 2, b = (j / ns) * Math.PI * 2, r = major + minor * Math.cos(b);
      m.v.push([r * Math.cos(a), r * Math.sin(a), minor * Math.sin(b)]);
    }
    const id = (i, j) => (i % ms) * ns + (j % ns);
    for (let i = 0; i < ms; i++) for (let j = 0; j < ns; j++) m.f.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    return m;
  },
  monkey({ size = 2 } = {}) {
    const S = (r, sx, sy, sz, tx, ty, tz) => { const m = PRIMS.uvsphere({ segments: 14, rings: 9, radius: r }); m.v = m.v.map((p) => [p[0] * sx + tx, p[1] * sy + ty, p[2] * sz + tz]); return m; };
    const parts = [S(0.8, 1, 0.95, 0.85, 0, 0, 0), S(0.3, 0.3, 0.8, 1, 0.9, 0.05, 0.1), S(0.3, 0.3, 0.8, 1, -0.9, 0.05, 0.1), S(0.34, 1.1, 0.9, 0.8, 0, -0.62, -0.28),
      S(0.14, 1, 1, 1, 0.3, -0.7, 0.28), S(0.14, 1, 1, 1, -0.3, -0.7, 0.28), S(0.2, 1.8, 0.8, 0.5, 0.3, -0.55, 0.5), S(0.2, 1.8, 0.8, 0.5, -0.3, -0.55, 0.5)];
    const m = mergeMeshes(parts); const k = size / 2; m.v = m.v.map((p) => V.mul(p, k)); m.smooth = true; m.uvm = 'sphere'; return orient(m);
  }
};
export const PRIM_UI = {
  plane: [['size', 'Size', 2, 0.001]], cube: [['size', 'Size', 2, 0.001]], circle: [['verts', 'Vertices', 32, 3, 256, 1], ['radius', 'Radius', 1, 0.001]],
  grid: [['xd', 'X Subdivisions', 10, 1, 100, 1], ['yd', 'Y Subdivisions', 10, 1, 100, 1], ['size', 'Size', 2, 0.001]],
  uvsphere: [['segments', 'Segments', 32, 3, 128, 1], ['rings', 'Rings', 16, 3, 64, 1], ['radius', 'Radius', 1, 0.001]],
  icosphere: [['subdivisions', 'Subdivisions', 2, 1, 5, 1], ['radius', 'Radius', 1, 0.001]],
  cylinder: [['verts', 'Vertices', 32, 3, 128, 1], ['radius', 'Radius', 1, 0.001], ['depth', 'Depth', 2, 0.001]],
  cone: [['verts', 'Vertices', 32, 3, 128, 1], ['radius1', 'Radius 1', 1, 0], ['radius2', 'Radius 2', 0, 0], ['depth', 'Depth', 2, 0.001]],
  torus: [['major', 'Major Radius', 1, 0.001], ['minor', 'Minor Radius', 0.25, 0.001], ['ms', 'Major Segments', 48, 3, 128, 1], ['ns', 'Minor Segments', 12, 3, 64, 1]],
  monkey: [['size', 'Size', 2, 0.001]]
};
// ---------- UV ----------
export function genUV(m, method = 'box') {
  const bb = bbox(m.v); const sz = [0, 1, 2].map((k) => bb.max[k] - bb.min[k] || 1);
  const c = [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2);
  return m.f.map((f) => {
    const pts = f.map((i) => m.v[i]);
    if (method === 'sphere' || method === 'cyl') {
      let us = pts.map((p) => (Math.hypot(p[0] - c[0], p[1] - c[1]) < 1e-5 ? null : Math.atan2(p[1] - c[1], p[0] - c[0]) / (2 * Math.PI) + 0.5));
      const ok = us.filter((u) => u !== null); const av = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : 0.5;
      us = us.map((u) => (u === null ? av : u));
      if (Math.max(...us) - Math.min(...us) > 0.5) us = us.map((u) => (u < 0.5 ? u + 1 : u));
      const rad = Math.max(sz[2] / 2, 1e-6);
      return pts.map((p, i) => [us[i], method === 'sphere' ? Math.acos(Math.max(-1, Math.min(1, (p[2] - c[2]) / rad))) / Math.PI : (p[2] - bb.min[2]) / sz[2]]).map(([u, v]) => [u, method === 'sphere' ? 1 - v : v]);
    }
    if (method === 'planar') return pts.map((p) => [(p[0] - bb.min[0]) / sz[0], (p[1] - bb.min[1]) / sz[1]]);
    const n = faceNormal(m, f); const ax = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])]; const d = ax[0] >= ax[1] && ax[0] >= ax[2] ? 0 : ax[1] >= ax[2] ? 1 : 2;
    const [a, b] = d === 0 ? [1, 2] : d === 1 ? [0, 2] : [0, 1]; const row = n[d] < 0 ? 1 : 0;
    return pts.map((p) => [(d + 0.02 + 0.96 * ((p[a] - bb.min[a]) / sz[a])) / 3, 1 - (row + 0.02 + 0.96 * ((p[b] - bb.min[b]) / sz[b])) / 2]);
  });
}
// ---------- Seleksi turunan ----------
export function selFromV(m, vs) {
  const e = new Set(), f = new Set(); const em = edgeMap(m);
  em.forEach((ed, k) => { if (vs.has(ed.a) && vs.has(ed.b)) e.add(k); });
  m.f.forEach((fc, i) => { if (fc.every((x) => vs.has(x))) f.add(i); });
  return { v: vs, e, f };
}
export function selFromF(m, fs) {
  const v = new Set(), e = new Set();
  fs.forEach((i) => { const f = m.f[i]; f.forEach((a, k) => { v.add(a); e.add(edgeKey(a, f[(k + 1) % f.length])); }); });
  return { v, e, f: fs };
}
export function selFromE(m, es) {
  const v = new Set(), f = new Set();
  es.forEach((k) => parseKey(k).forEach((x) => v.add(x)));
  m.f.forEach((fc, i) => { if (fc.every((a, k) => es.has(edgeKey(a, fc[(k + 1) % fc.length])))) f.add(i); });
  return { v, e: es, f };
}
export function flushSel(m, sel, mode) {
  if (mode === 'f') return selFromF(m, sel.f);
  if (mode === 'e') return selFromE(m, sel.e);
  return selFromV(m, sel.v);
}
// ---------- Operasi edit ----------
export function removeVerts(m, rm) {
  const map = new Int32Array(m.v.length).fill(-1); const nv = [];
  m.v.forEach((p, i) => { if (!rm.has(i)) { map[i] = nv.length; nv.push(p); } });
  m.f = m.f.filter((f) => f.every((i) => map[i] >= 0)).map((f) => f.map((i) => map[i]));
  m.e = (m.e || []).filter((e) => map[e[0]] >= 0 && map[e[1]] >= 0).map((e) => [map[e[0]], map[e[1]]]);
  m.v = nv; m.uv = null; return map;
}
function usedVerts(m) { const u = new Set(); m.f.forEach((f) => f.forEach((i) => u.add(i))); (m.e || []).forEach((e) => { u.add(e[0]); u.add(e[1]); }); return u; }
// Extrude region / inset. Mengembalikan {f:Set faceBaru, v:Set vertexBaru}
export function extrudeRegion(m, fs, amount = 0, inset = false, thick = 0) {
  const fl = [...fs]; const vset = new Set(); fl.forEach((i) => m.f[i].forEach((v) => vset.add(v)));
  const em = new Map();
  fl.forEach((i) => { const f = m.f[i]; f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = edgeKey(a, b); const o = em.get(key); if (o) o.n++; else em.set(key, { a, b, n: 1 }); }); });
  const vn = new Map(), vc = new Map(), cnt = new Map();
  fl.forEach((i) => { const n = faceNormal(m, m.f[i]), c = faceCenter(m, m.f[i]); m.f[i].forEach((v) => { vn.set(v, V.add(vn.get(v) || [0, 0, 0], n)); vc.set(v, V.add(vc.get(v) || [0, 0, 0], c)); cnt.set(v, (cnt.get(v) || 0) + 1); }); });
  const map = new Map();
  vset.forEach((v) => {
    const p = m.v[v], n = V.norm(vn.get(v)); let q = p.slice();
    if (inset) { const d = V.sub(V.mul(vc.get(v), 1 / cnt.get(v)), p), L = V.len(d); q = L > 1e-9 ? V.add(p, V.mul(d, Math.min(thick / L, 0.95))) : p.slice(); }
    q = V.add(q, V.mul(n, amount)); map.set(v, m.v.length); m.v.push(q);
  });
  const side = []; em.forEach((e) => { if (e.n === 1) side.push([e.a, e.b, map.get(e.b), map.get(e.a)]); });
  const keep = m.f.filter((_, i) => !fs.has(i)); const top = fl.map((i) => m.f[i].map((v) => map.get(v)));
  m.f = [...keep, ...side, ...top]; m.uv = null;
  const first = keep.length + side.length; const used = usedVerts(m); const orphan = new Set();
  vset.forEach((v) => { if (!used.has(v)) orphan.add(v); });
  const newV = new Set(map.values()); const nf = new Set(top.map((_, i) => first + i));
  const rm = removeVerts(m, orphan);
  const nv2 = new Set(); newV.forEach((v) => nv2.add(rm[v]));
  return { f: nf, v: nv2 };
}
export function extrudeEdges(m, keys) {
  const map = new Map(), em = edgeMap(m); const nv = new Set();
  const dup = (v) => { if (!map.has(v)) { map.set(v, m.v.length); m.v.push(m.v[v].slice()); nv.add(m.v.length - 1); } return map.get(v); };
  keys.forEach((k) => {
    const [a, b] = parseKey(k); const a2 = dup(a), b2 = dup(b); const ed = em.get(k);
    let quad = [a, b, b2, a2];
    if (ed && ed.f.length) { const f = m.f[ed.f[0]]; const i = f.indexOf(a); if (f[(i + 1) % f.length] === b) quad = [b, a, a2, b2]; }
    m.f.push(quad);
  });
  m.uv = null; return { v: nv };
}
export function extrudeVerts(m, vs) {
  const nv = new Set(); vs.forEach((v) => { m.v.push(m.v[v].slice()); m.e.push([v, m.v.length - 1]); nv.add(m.v.length - 1); }); return { v: nv };
}
export function deleteSel(m, kind, sel) {
  if (kind === 'v') { removeVerts(m, sel.v); return; }
  if (kind === 'e') {
    const ks = sel.e; m.f = m.f.filter((f) => !f.some((a, k) => ks.has(edgeKey(a, f[(k + 1) % f.length]))));
    m.e = m.e.filter((e) => !ks.has(edgeKey(e[0], e[1]))); m.uv = null; return;
  }
  const rm = new Set(); sel.f.forEach((i) => m.f[i].forEach((v) => rm.add(v)));
  m.f = m.f.filter((_, i) => !sel.f.has(i)); m.uv = null;
  const used = usedVerts(m); const orphan = new Set(); rm.forEach((v) => { if (!used.has(v)) orphan.add(v); });
  removeVerts(m, orphan);
}
// gabungkan vertex: groupMap old->old(index perwakilan), pos opsional
export function remapVerts(m, rep) {
  const map = new Int32Array(m.v.length); const nv = []; const idx = new Map();
  for (let i = 0; i < m.v.length; i++) { const r = rep(i); if (!idx.has(r)) { idx.set(r, nv.length); nv.push(m.v[r]); } map[i] = idx.get(r); }
  m.f = m.f.map((f) => { const o = []; f.forEach((i) => { const j = map[i]; if (o[o.length - 1] !== j) o.push(j); }); if (o.length > 1 && o[0] === o[o.length - 1]) o.pop(); return o; }).filter((f) => f.length >= 3 && new Set(f).size === f.length);
  m.e = m.e.map((e) => [map[e[0]], map[e[1]]]).filter((e) => e[0] !== e[1]); m.v = nv; m.uv = null; return map;
}
export function mergeCenter(m, vs) {
  const list = [...vs]; if (list.length < 2) return null; const c = V.avg(list.map((i) => m.v[i])); const r = list[0]; m.v[r] = c;
  const map = remapVerts(m, (i) => (vs.has(i) ? r : i)); return new Set([map[r]]);
}
export function weld(m, dist) {
  const g = new Map(), rep = new Int32Array(m.v.length); const d = Math.max(dist, 1e-7);
  m.v.forEach((p, i) => { const k = Math.round(p[0] / d) + ',' + Math.round(p[1] / d) + ',' + Math.round(p[2] / d); if (g.has(k)) rep[i] = g.get(k); else { g.set(k, i); rep[i] = i; } });
  remapVerts(m, (i) => rep[i]);
}
export function fillFace(m, vs) {
  const l = [...vs]; if (l.length < 3) return null; const c = V.avg(l.map((i) => m.v[i]));
  const n = V.norm(V.cross(V.sub(m.v[l[1]], m.v[l[0]]), V.sub(m.v[l[2]], m.v[l[0]])));
  const u = V.norm(V.sub(m.v[l[0]], c)), w = V.cross(n, u);
  l.sort((a, b) => { const pa = V.sub(m.v[a], c), pb = V.sub(m.v[b], c); return Math.atan2(V.dot(pa, w), V.dot(pa, u)) - Math.atan2(V.dot(pb, w), V.dot(pb, u)); });
  m.f.push(l); m.uv = null; return new Set([m.f.length - 1]);
}
export function duplicateSel(m, sel) {
  const vs = new Set(sel.v), map = new Map(), nv = new Set(); const fl = [...sel.f];
  vs.forEach((v) => { map.set(v, m.v.length); nv.add(m.v.length); m.v.push(m.v[v].slice()); });
  const nf = new Set();
  fl.forEach((i) => { nf.add(m.f.length); m.f.push(m.f[i].map((v) => map.get(v))); });
  sel.e.forEach((k) => { const [a, b] = parseKey(k); const inFace = fl.some((i) => m.f[i] && false); if (!inFace && !fl.length) m.e.push([map.get(a), map.get(b)]); });
  m.uv = null; return { v: nv, f: nf };
}
export function separateSel(m, fs) {
  const o = newMesh(); o.smooth = m.smooth; o.uvm = m.uvm; const map = new Map();
  fs.forEach((i) => o.f.push(m.f[i].map((v) => { if (!map.has(v)) { map.set(v, o.v.length); o.v.push(m.v[v].slice()); } return map.get(v); })));
  deleteSel(m, 'f', { f: fs }); return o;
}
export function flipFaces(m, fs) { fs.forEach((i) => { m.f[i] = m.f[i].slice().reverse(); }); m.uv = null; }
function insertSplits(m, f, cuts) { // sisipkan titik potong pada loop face
  const o = [];
  f.forEach((a, k) => {
    const b = f[(k + 1) % f.length]; o.push(a); const key = edgeKey(a, b); const c = cuts.get(key);
    if (c) { const ord = a < b ? c : c.slice().reverse(); ord.forEach((x) => o.push(x)); }
  });
  return o;
}
export function subdivideFaces(m, fs, times = 1) {
  let cur = new Set(fs); const newV = new Set();
  for (let t = 0; t < times; t++) {
    const cuts = new Map(); const fl = [...cur];
    fl.forEach((i) => { const f = m.f[i]; f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = edgeKey(a, b); if (!cuts.has(key)) { cuts.set(key, [m.v.length]); newV.add(m.v.length); m.v.push(V.avg([m.v[a], m.v[b]])); } }); });
    const out = [], nsel = new Set();
    m.f.forEach((f, i) => {
      if (!cur.has(i)) { out.push(insertSplits(m, f, cuts)); return; }
      const c = V.avg(f.map((x) => m.v[x])); const ci = m.v.length; m.v.push(c); newV.add(ci);
      f.forEach((a, k) => {
        const b = f[(k + 1) % f.length], p = f[(k + f.length - 1) % f.length];
        nsel.add(out.length); out.push([a, cuts.get(edgeKey(a, b))[0], ci, cuts.get(edgeKey(p, a))[0]]);
      });
    });
    m.f = out; cur = nsel;
  }
  m.uv = null; return { f: cur, v: newV };
}
function opposite(m, f, key) { // sisi seberang pada quad
  const i = f.findIndex((a, k) => edgeKey(a, f[(k + 1) % 4]) === key); return edgeKey(f[(i + 2) % 4], f[(i + 3) % 4]);
}
export function edgeRing(m, key) {
  const em = edgeMap(m); const edges = new Set([key]), faces = new Set(); const stack = [];
  (em.get(key)?.f || []).forEach((fi) => stack.push([fi, key]));
  while (stack.length) {
    const [fi, k] = stack.pop(); const f = m.f[fi]; if (f.length !== 4 || faces.has(fi)) continue;
    faces.add(fi); const o = opposite(m, f, k); edges.add(o);
    (em.get(o)?.f || []).forEach((g) => { if (g !== fi) stack.push([g, o]); });
  }
  return { edges, faces };
}
export function loopCut(m, key, n = 1) {
  const { edges, faces } = edgeRing(m, key); if (faces.size === 0) return null;
  const cuts = new Map(), nv = new Set();
  edges.forEach((k) => {
    const [a, b] = parseKey(k); const ids = [];
    for (let i = 1; i <= n; i++) { ids.push(m.v.length); nv.add(m.v.length); m.v.push(V.lerp(m.v[a], m.v[b], i / (n + 1))); }
    cuts.set(k, ids);
  });
  const out = []; const sel = new Set();
  const pt = (k, a, b, i) => { const c = cuts.get(k); const [x] = parseKey(k); const ord = a === x ? c : c.slice().reverse(); return i === 0 ? a : i === n + 1 ? b : ord[i - 1]; };
  m.f.forEach((f, fi) => {
    if (!faces.has(fi)) { out.push(insertSplits(m, f, cuts)); return; }
    const k1 = [...edges].find((k) => { const i = f.findIndex((a, q) => edgeKey(a, f[(q + 1) % 4]) === k); return i >= 0 && edges.has(opposite(m, f, k)); });
    const i0 = f.findIndex((a, q) => edgeKey(a, f[(q + 1) % 4]) === k1);
    const r = [f[i0], f[(i0 + 1) % 4], f[(i0 + 2) % 4], f[(i0 + 3) % 4]]; const k2 = edgeKey(r[2], r[3]);
    for (let i = 0; i <= n; i++) {
      const A0 = pt(k1, r[0], r[1], i), A1 = pt(k1, r[0], r[1], i + 1), B1 = pt(k2, r[3], r[2], i + 1), B0 = pt(k2, r[3], r[2], i);
      out.push([A0, A1, B1, B0]);
    }
  });
  m.f = out; m.uv = null; return { v: nv };
}
export function edgeLoop(m, key) {
  const em = edgeMap(m); const adj = new Map(); em.forEach((e, k) => { [e.a, e.b].forEach((v) => { if (!adj.has(v)) adj.set(v, []); adj.get(v).push(k); }); });
  const res = new Set([key]);
  const go = (v, k) => {
    for (let guard = 0; guard < 4096; guard++) {
      const l = adj.get(v) || []; if (l.length !== 4) return;
      const fs = new Set(em.get(k).f); const nxt = l.find((x) => x !== k && !em.get(x).f.some((f) => fs.has(f))); if (!nxt || res.has(nxt)) return;
      res.add(nxt); const e = em.get(nxt); v = e.a === v ? e.b : e.a; k = nxt;
    }
  };
  const e0 = em.get(key); go(e0.a, key); go(e0.b, key); return res;
}
export function linkedFrom(m, v0) {
  const adj = new Map(); const add = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
  m.f.forEach((f) => f.forEach((a, k) => { const b = f[(k + 1) % f.length]; add(a, b); add(b, a); })); (m.e || []).forEach(([a, b]) => { add(a, b); add(b, a); });
  const seen = new Set([v0]), st = [v0]; while (st.length) { const v = st.pop(); (adj.get(v) || []).forEach((w) => { if (!seen.has(w)) { seen.add(w); st.push(w); } }); } return seen;
}
export function growVerts(m, vs, grow = true) {
  const em = edgeMap(m); const out = new Set(vs);
  if (grow) em.forEach((e) => { if (vs.has(e.a) || vs.has(e.b)) { out.add(e.a); out.add(e.b); } });
  else { const bad = new Set(); em.forEach((e) => { if (vs.has(e.a) !== vs.has(e.b)) { bad.add(e.a); bad.add(e.b); } }); bad.forEach((v) => out.delete(v)); }
  return out;
}
export function smoothVerts(m, vs, factor = 0.5, iter = 1) {
  const em = edgeMap(m); const nb = m.v.map(() => []); em.forEach((e) => { nb[e.a].push(e.b); nb[e.b].push(e.a); });
  for (let k = 0; k < iter; k++) {
    const np = m.v.map((p) => p.slice());
    m.v.forEach((p, i) => { if (vs && !vs.has(i)) return; if (!nb[i].length) return; np[i] = V.lerp(p, V.avg(nb[i].map((j) => m.v[j])), factor); });
    m.v = np;
  }
}
// ---------- Modifier ----------
function cc(m) {
  const nv = m.v.length; const faces = m.f; const em = new Map();
  faces.forEach((f, fi) => f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = edgeKey(a, b); let e = em.get(key); if (!e) { e = { a: Math.min(a, b), b: Math.max(a, b), fs: [] }; em.set(key, e); } e.fs.push(fi); }));
  const fp = faces.map((f) => V.avg(f.map((i) => m.v[i]))); const fidx = faces.map((_, i) => nv + i); let c = nv + faces.length; const eidx = new Map(); const edgePts = [];
  em.forEach((e, k) => {
    eidx.set(k, c++); const A = m.v[e.a], B = m.v[e.b]; e.mid = V.mul(V.add(A, B), 0.5);
    edgePts.push(e.fs.length === 2 ? V.mul(V.add(V.add(A, B), V.add(fp[e.fs[0]], fp[e.fs[1]])), 0.25) : e.mid);
  });
  const ve = Array.from({ length: nv }, () => []), vf = Array.from({ length: nv }, () => []);
  em.forEach((e) => { ve[e.a].push(e); ve[e.b].push(e); }); faces.forEach((f, fi) => f.forEach((i) => vf[i].push(fi)));
  const nvs = m.v.map((p) => p.slice());
  for (let i = 0; i < nv; i++) {
    const P = m.v[i], ed = ve[i], n = ed.length; if (!n || !vf[i].length) continue;
    const bnd = ed.filter((e) => e.fs.length === 1);
    if (bnd.length >= 2) { const o = bnd.slice(0, 2).map((e) => m.v[e.a === i ? e.b : e.a]); nvs[i] = V.mul(V.add(V.add(o[0], o[1]), V.mul(P, 6)), 1 / 8); }
    else if (bnd.length === 0 && n >= 3) { const Fv = V.avg(vf[i].map((fi) => fp[fi])); const R = V.avg(ed.map((e) => e.mid)); nvs[i] = V.mul(V.add(V.add(Fv, V.mul(R, 2)), V.mul(P, n - 3)), 1 / n); }
  }
  const out = { ...m, v: [...nvs, ...fp, ...edgePts], f: [], e: [], uv: null };
  faces.forEach((f, fi) => { const k = f.length; f.forEach((v, i) => { const nx = f[(i + 1) % k], pv = f[(i + k - 1) % k]; out.f.push([v, eidx.get(edgeKey(v, nx)), fidx[fi], eidx.get(edgeKey(pv, v))]); }); });
  return out;
}
const hash3 = (x, y, z) => (Math.sin(x * 1.7 + Math.sin(y * 2.1)) + Math.sin(y * 1.3 + Math.sin(z * 1.9)) + Math.sin(z * 1.1 + Math.sin(x * 2.3))) / 6 + 0.5;
export const MODS = {
  SUBSURF: { label: 'Subdivision Surface', icon: 'sphere', p: { levels: 1 }, ui: [['levels', 'Levels Viewport', 'int', 0, 4]],
    run: (m, p) => { let o = m; for (let i = 0; i < p.levels; i++) { if (o.f.length > 40000) break; o = cc(o); } o.smooth = true; return o; } },
  MIRROR: { label: 'Mirror', icon: 'ortho', p: { x: true, y: false, z: false, merge: true, thr: 0.001 }, ui: [['x', 'Axis X', 'bool'], ['y', 'Axis Y', 'bool'], ['z', 'Axis Z', 'bool'], ['merge', 'Merge', 'bool'], ['thr', 'Merge Distance', 'float', 0, 1]],
    run: (m, p) => { let o = m; [p.x, p.y, p.z].forEach((on, ax) => { if (!on) return; const n = o.v.length, out = cloneMesh(o), map = []; for (let i = 0; i < n; i++) { if (p.merge && Math.abs(o.v[i][ax]) <= p.thr) { map[i] = i; out.v[i][ax] = 0; } else { const q = o.v[i].slice(); q[ax] = -q[ax]; map[i] = out.v.length; out.v.push(q); } } o.f.forEach((f) => out.f.push(f.map((i) => map[i]).reverse())); out.uv = null; o = out; }); return o; } },
  ARRAY: { label: 'Array', icon: 'grid', p: { count: 2, rx: 1, ry: 0, rz: 0 }, ui: [['count', 'Count', 'int', 1, 50], ['rx', 'Relative X', 'float', -5, 5], ['ry', 'Relative Y', 'float', -5, 5], ['rz', 'Relative Z', 'float', -5, 5]],
    run: (m, p) => { const bb = bbox(m.v); const s = [0, 1, 2].map((k) => bb.max[k] - bb.min[k]); const parts = []; for (let i = 0; i < p.count; i++) { const c = cloneMesh(m); c.v = c.v.map((q) => [q[0] + s[0] * p.rx * i, q[1] + s[1] * p.ry * i, q[2] + s[2] * p.rz * i]); parts.push(c); } const o = mergeMeshes(parts); o.smooth = m.smooth; o.uvm = m.uvm; return o; } },
  SOLIDIFY: { label: 'Solidify', icon: 'cube', p: { thickness: 0.1, offset: -1 }, ui: [['thickness', 'Thickness', 'float', -2, 2], ['offset', 'Offset', 'float', -1, 1]],
    run: (m, p) => {
      const n = m.v.length, vn = vertexNormals(m), o = cloneMesh(m); const s1 = (p.thickness * (p.offset + 1)) / 2, s2 = (p.thickness * (p.offset - 1)) / 2;
      o.v = [...m.v.map((q, i) => V.add(q, V.mul(vn[i], s1))), ...m.v.map((q, i) => V.add(q, V.mul(vn[i], s2)))];
      o.f = [...m.f.map((f) => f.slice()), ...m.f.map((f) => f.map((i) => i + n).reverse())];
      edgeMap(m).forEach((e) => {
        if (e.f.length !== 1) return; const f = m.f[e.f[0]]; const i = f.indexOf(e.a);
        const [x, y] = f[(i + 1) % f.length] === e.b ? [e.a, e.b] : [e.b, e.a];
        o.f.push([y, x, x + n, y + n]);
      });
      o.uv = null; return o;
    } },
  TRIANGULATE: { label: 'Triangulate', icon: 'mesh', p: {}, ui: [], run: (m) => { const o = cloneMesh(m); o.f = []; m.f.forEach((f) => { for (let i = 1; i < f.length - 1; i++) o.f.push([f[0], f[i], f[i + 1]]); }); o.uv = null; return o; } },
  DISPLACE: { label: 'Displace', icon: 'sculpt', p: { strength: 0.5, scale: 1, mid: 0.5 }, ui: [['strength', 'Strength', 'float', -5, 5], ['scale', 'Noise Scale', 'float', 0.1, 10], ['mid', 'Midlevel', 'float', 0, 1]],
    run: (m, p) => { const o = cloneMesh(m), vn = vertexNormals(m); o.v = m.v.map((q, i) => V.add(q, V.mul(vn[i], (hash3(q[0] * p.scale, q[1] * p.scale, q[2] * p.scale) - p.mid) * p.strength))); return o; } },
  SMOOTH: { label: 'Smooth', icon: 'smoothtool', p: { factor: 0.5, repeat: 1 }, ui: [['factor', 'Factor', 'float', -1, 1], ['repeat', 'Repeat', 'int', 1, 30]],
    run: (m, p) => { const o = cloneMesh(m); smoothVerts(o, null, p.factor, p.repeat); return o; } },
  WELD: { label: 'Weld', icon: 'link', p: { dist: 0.001 }, ui: [['dist', 'Distance', 'float', 0, 1]], run: (m, p) => { const o = cloneMesh(m); weld(o, p.dist); return o; } }
};
export function evalMods(mesh, mods) {
  let m = mesh;
  for (const md of mods || []) { if (!md.show || !MODS[md.type]) continue; try { m = MODS[md.type].run(m === mesh ? cloneMesh(m) : m, md.p); } catch (e) { console.warn('mod', e); } }
  return m;
}
