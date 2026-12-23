// Alat pemodelan tingkat lanjut untuk AI: tube (badan/ekor/kaki), lathe, seleksi & edit face.
import * as M from './mesh.js';
const V = M.V;
// Catmull-Rom agar tube halus dengan sedikit titik
function spline(pts, rad, sub) {
  if (sub <= 1 || pts.length < 3) return { pts, rad };
  const P = [], R = []; const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < sub; j++) {
    const t = j / sub, t2 = t * t, t3 = t2 * t; const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    P.push([0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)));
    R.push([0, 1].map((k) => rad[i][k] + (rad[i + 1][k] - rad[i][k]) * t));
  }
  P.push(pts[pts.length - 1]); R.push(rad[rad.length - 1]); return { pts: P, rad: R };
}
export function tube({ points, radii, radius = 0.2, sides = 12, smoothness = 3 }) {
  if (!Array.isArray(points) || points.length < 2) throw new Error('points needs at least 2 [x,y,z]');
  sides = Math.max(3, Math.min(48, Math.round(sides)));
  const rad = points.map((_, i) => { const r = radii && radii[Math.min(i, radii.length - 1)]; const v = r === undefined ? radius : r; return Array.isArray(v) ? [+v[0], +v[1]] : [+v, +v]; });
  const s = spline(points.map((p) => p.map(Number)), rad, Math.max(1, Math.min(8, Math.round(smoothness))));
  const n = s.pts.length; const tan = s.pts.map((_, i) => V.norm(V.sub(s.pts[Math.min(n - 1, i + 1)], s.pts[Math.max(0, i - 1)])));
  let side = V.norm(V.cross(tan[0], Math.abs(tan[0][2]) > 0.95 ? [0, 1, 0] : [0, 0, 1]));
  const m = M.newMesh(); m.smooth = true; m.auto = 50; m.uvm = 'cyl'; const rings = [];
  for (let i = 0; i < n; i++) {
    side = V.norm(V.sub(side, V.mul(tan[i], V.dot(side, tan[i])))); const up = V.cross(tan[i], side);
    const [rx, ry] = s.rad[i];
    if ((i === 0 || i === n - 1) && Math.max(rx, ry) < 1e-3) { rings.push([m.v.length]); m.v.push(s.pts[i].slice()); continue; }
    const ring = []; for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2; ring.push(m.v.length); m.v.push(V.add(s.pts[i], V.add(V.mul(side, Math.cos(a) * rx), V.mul(up, Math.sin(a) * ry)))); }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (a.length === 1) m.f.push([a[0], b[k], b[j]]); else if (b.length === 1) m.f.push([a[j], a[k], b[0]]); else m.f.push([a[j], a[k], b[k], b[j]]);
    }
  }
  if (rings[0].length > 1) m.f.push(rings[0].slice().reverse()); if (rings[n - 1].length > 1) m.f.push(rings[n - 1].slice());
  return m;
}
export function lathe({ profile, segments = 24 }) {
  if (!Array.isArray(profile) || profile.length < 2) throw new Error('profile needs at least 2 [radius,z]');
  return tubeFromRings(profile, Math.max(3, Math.min(64, Math.round(segments))));
}
function tubeFromRings(profile, seg) {
  const m = M.newMesh(); m.smooth = true; m.auto = 40; m.uvm = 'cyl';
  const rings = profile.map(([r, z]) => { if (Math.abs(r) < 1e-4) { m.v.push([0, 0, +z]); return [m.v.length - 1]; } const a = []; for (let j = 0; j < seg; j++) { const t = (j / seg) * Math.PI * 2; a.push(m.v.length); m.v.push([r * Math.cos(t), r * Math.sin(t), +z]); } return a; });
  for (let i = 0; i < rings.length - 1; i++) { const a = rings[i], b = rings[i + 1]; if (a.length === 1 && b.length === 1) continue; for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; if (a.length === 1) m.f.push([a[0], b[k], b[j]]); else if (b.length === 1) m.f.push([a[j], a[k], b[0]]); else m.f.push([a[j], a[k], b[k], b[j]]); } }
  return m;
}
export function pickFaces(m, sel) {
  const all = new Set(m.f.map((_, i) => i));
  if (!sel || sel.all) return all;
  if (sel.indices) return new Set(sel.indices.filter((i) => i >= 0 && i < m.f.length));
  if (sel.direction) { const d = V.norm(sel.direction.map(Number)), min = sel.min_dot ?? 0.7; return new Set([...all].filter((i) => V.dot(M.faceNormal(m, m.f[i]), d) >= min)); }
  return all;
}
// operasi berantai; seleksi face hasil operasi diteruskan ke operasi berikutnya
export function editMesh(m, operations) {
  let sel = null; const log = [];
  for (const op of operations) {
    if (op.select) sel = pickFaces(m, op.select);
    if (!sel) sel = pickFaces(m, null);
    if (m.f.length > 40000) throw new Error('Mesh too dense');
    switch (op.op) {
      case 'select': break;
      case 'extrude': { if (!sel.size) throw new Error('No faces selected for extrude'); const r = M.extrudeRegion(m, sel, +op.offset || 0); sel = r.f; if (op.scale !== undefined) scaleSel(m, sel, op.scale); if (op.move) moveSel(m, sel, op.move); break; }
      case 'inset': { if (!sel.size) throw new Error('No faces selected for inset'); const r = M.extrudeRegion(m, sel, +op.depth || 0, true, op.thickness ?? 0.1); sel = r.f; break; }
      case 'subdivide': { const r = M.subdivideFaces(m, sel, Math.max(1, Math.min(3, op.cuts || 1))); sel = r.f; break; }
      case 'scale': scaleSel(m, sel, op.scale ?? 1); break;
      case 'move': moveSel(m, sel, op.move || [0, 0, 0]); break;
      case 'delete': M.deleteSel(m, 'f', { f: sel }); sel = null; break;
      case 'smooth': M.smoothVerts(m, new Set([...sel].flatMap((i) => m.f[i])), op.factor ?? 0.5, Math.min(20, op.repeat || 1)); break;
      case 'merge_by_distance': M.weld(m, op.distance ?? 0.001); sel = null; break;
      case 'flip': M.flipFaces(m, sel); break;
      default: throw new Error('Unknown mesh op: ' + op.op);
    }
    m.uv = null; log.push(op.op);
  }
  return log;
}
const verts = (m, sel) => new Set([...sel].flatMap((i) => m.f[i]));
function scaleSel(m, sel, f) { const k = Array.isArray(f) ? f.map(Number) : [+f, +f, +f]; const vs = verts(m, sel); const c = V.avg([...vs].map((i) => m.v[i])); vs.forEach((i) => { m.v[i] = m.v[i].map((x, a) => c[a] + (x - c[a]) * k[a]); }); }
function moveSel(m, sel, d) { verts(m, sel).forEach((i) => { m.v[i] = V.add(m.v[i], d.map(Number)); }); }
