import * as M from './mesh.js';
// Warna header node ala Blender
export const CAT = { input: '#a8453f', output: '#7a2f2f', shader: '#3b9a3d', texture: '#e0731a', converter: '#2d7a9e', geo: '#00b88f', color: '#b9a620', filter: '#6a53ad' };
const F = (s, n, d = 0, min, max) => ({ s, n, t: 'f', d, min, max });
const I = (s, n, d = 0, min, max) => ({ s, n, t: 'i', d, min, max });
const C = (s, n, d) => ({ s, n, t: 'c', d });
const B = (s, n, d) => ({ s, n, t: 'b', d });
const G = (s = 'geo', n = 'Geometry') => ({ s, n, t: 'g' });
const IMG = (s = 'img', n = 'Image') => ({ s, n, t: 'm' });
export const NDEFS = {
  shader: {
    BSDF: { n: 'Principled BSDF', c: 'shader', in: [C('base', 'Base Color', '#cccccc'), F('metal', 'Metallic', 0, 0, 1), F('rough', 'Roughness', 0.5, 0, 1), F('ior', 'IOR', 1.45, 1, 3), F('alpha', 'Alpha', 1, 0, 1), F('trans', 'Transmission', 0, 0, 1), C('emit', 'Emission Color', '#000000'), F('estr', 'Emission Strength', 0, 0, 20)], out: [{ s: 'bsdf', n: 'BSDF', t: 's' }] },
    OUT: { n: 'Material Output', c: 'output', in: [{ s: 'surf', n: 'Surface', t: 's' }], out: [] },
    RGB: { n: 'RGB', c: 'input', in: [{ ...C('color', 'Color', '#ff5a3c'), field: true }], out: [{ s: 'c', n: 'Color', t: 'c' }] },
    VALUE: { n: 'Value', c: 'input', in: [{ ...F('val', 'Value', 0.5), field: true }], out: [{ s: 'v', n: 'Value', t: 'f' }] },
    CHECKER: { n: 'Checker Texture', c: 'texture', in: [C('c1', 'Color1', '#ffffff'), C('c2', 'Color2', '#2b2b2b'), F('scale', 'Scale', 8, 1, 64)], out: [{ s: 'col', n: 'Color', t: 'c' }] },
    IMAGE: { n: 'Image Texture', c: 'texture', in: [], out: [{ s: 'col', n: 'Color', t: 'c' }] }
  },
  comp: {
    RL: { n: 'Render Layers', c: 'input', in: [], out: [IMG('img', 'Image')] },
    COMP: { n: 'Composite', c: 'output', in: [IMG('img', 'Image')], out: [] },
    BC: { n: 'Brightness/Contrast', c: 'color', in: [IMG(), F('bright', 'Bright', 0, -1, 1), F('contrast', 'Contrast', 0, -1, 1)], out: [IMG()] },
    BLUR: { n: 'Blur', c: 'filter', in: [IMG(), F('size', 'Size', 2, 0, 30)], out: [IMG()] },
    INV: { n: 'Invert Color', c: 'color', in: [IMG(), F('fac', 'Fac', 1, 0, 1)], out: [IMG()] },
    HUE: { n: 'Hue/Saturation/Value', c: 'color', in: [IMG(), F('hue', 'Hue', 0, -180, 180), F('sat', 'Saturation', 1, 0, 2), F('val', 'Value', 1, 0, 2)], out: [IMG()] },
    SEPIA: { n: 'Sepia', c: 'color', in: [IMG(), F('fac', 'Fac', 1, 0, 1)], out: [IMG()] }
  },
  geo: {
    GIN: { n: 'Group Input', c: 'input', in: [], out: [G()] },
    GOUT: { n: 'Group Output', c: 'output', in: [G()], out: [] },
    XFORM: { n: 'Transform Geometry', c: 'geo', in: [G(), F('tx', 'Translation X', 0), F('ty', 'Translation Y', 0), F('tz', 'Translation Z', 0), F('rx', 'Rotation X', 0), F('ry', 'Rotation Y', 0), F('rz', 'Rotation Z', 0), F('sx', 'Scale X', 1), F('sy', 'Scale Y', 1), F('sz', 'Scale Z', 1)], out: [G()] },
    SUBD: { n: 'Subdivision Surface', c: 'geo', in: [G(), I('level', 'Level', 1, 0, 4)], out: [G()] },
    MIRRORN: { n: 'Mirror', c: 'geo', in: [G(), B('x', 'X', true), B('y', 'Y', false), B('z', 'Z', false)], out: [G()] },
    ARRAYN: { n: 'Array', c: 'geo', in: [G(), I('count', 'Count', 3, 1, 50), F('rx', 'Offset X', 1.2), F('ry', 'Offset Y', 0), F('rz', 'Offset Z', 0)], out: [G()] },
    SOLIDN: { n: 'Extrude (Solidify)', c: 'geo', in: [G(), F('t', 'Thickness', 0.1, -2, 2)], out: [G()] },
    DISPN: { n: 'Set Position (Noise)', c: 'geo', in: [G(), F('str', 'Strength', 0.3, -5, 5), F('scale', 'Scale', 1, 0.1, 10)], out: [G()] },
    TRIN: { n: 'Triangulate', c: 'geo', in: [G()], out: [G()] },
    SMOOTHN: { n: 'Smooth', c: 'geo', in: [G(), F('f', 'Factor', 0.5, -1, 1), I('n', 'Repeat', 1, 1, 20)], out: [G()] }
  }
};
export const defVals = (kind, t) => { const v = {}; (NDEFS[kind][t].in || []).forEach((i) => { v[i.s] = i.d; }); return v; };
export const mkNode = (g, kind, t, x, y) => ({ id: g.nid++, t, x, y, v: defVals(kind, t) });
export const defShader = () => ({ nodes: [{ id: 1, t: 'BSDF', x: 10, y: 10, v: defVals('shader', 'BSDF') }, { id: 2, t: 'OUT', x: 290, y: 20, v: {} }], links: [{ fn: 1, fs: 'bsdf', tn: 2, ts: 'surf' }], nid: 3 });
export const defGeo = () => ({ on: true, nodes: [{ id: 1, t: 'GIN', x: 10, y: 20, v: {} }, { id: 2, t: 'GOUT', x: 300, y: 20, v: {} }], links: [{ fn: 1, fs: 'geo', tn: 2, ts: 'geo' }], nid: 3 });
export const defComp = () => ({ nodes: [{ id: 1, t: 'RL', x: 10, y: 20, v: {} }, { id: 2, t: 'COMP', x: 300, y: 20, v: {} }], links: [{ fn: 1, fs: 'img', tn: 2, ts: 'img' }], nid: 3 });
const rot = (p, rx, ry, rz) => {
  let [x, y, z] = p; let c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(rz); s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c]; return [x, y, z];
};
export function evalGeo(g, mesh) {
  const out = g.nodes.find((n) => n.t === 'GOUT'); if (!out) return mesh;
  const upstream = (n) => { const l = g.links.find((k) => k.tn === n.id && k.ts === 'geo'); return l && g.nodes.find((x) => x.id === l.fn); };
  const run = (n, depth) => {
    if (depth > 60) return M.cloneMesh(mesh);
    if (n.t === 'GIN') return M.cloneMesh(mesh);
    const src = upstream(n); let m = src ? run(src, depth + 1) : M.cloneMesh(mesh); const v = n.v;
    switch (n.t) {
      case 'XFORM': { const D = Math.PI / 180; m.v = m.v.map((p) => { const q = rot([p[0] * v.sx, p[1] * v.sy, p[2] * v.sz], v.rx * D, v.ry * D, v.rz * D); return [q[0] + v.tx, q[1] + v.ty, q[2] + v.tz]; }); m.uv = null; return m; }
      case 'SUBD': return M.MODS.SUBSURF.run(m, { levels: v.level });
      case 'MIRRORN': return M.MODS.MIRROR.run(m, { x: v.x, y: v.y, z: v.z, merge: true, thr: 0.001 });
      case 'ARRAYN': return M.MODS.ARRAY.run(m, { count: v.count, rx: v.rx, ry: v.ry, rz: v.rz });
      case 'SOLIDN': return M.MODS.SOLIDIFY.run(m, { thickness: v.t, offset: -1 });
      case 'DISPN': return M.MODS.DISPLACE.run(m, { strength: v.str, scale: v.scale, mid: 0.5 });
      case 'TRIN': return M.MODS.TRIANGULATE.run(m, {});
      case 'SMOOTHN': return M.MODS.SMOOTH.run(m, { factor: v.f, repeat: v.n });
      default: return m;
    }
  };
  const s = upstream(out); return s ? run(s, 0) : mesh;
}
// Compositor -> string filter CSS
export function evalComp(g) {
  const out = g.nodes.find((n) => n.t === 'COMP'); if (!out) return '';
  const f = []; let cur = out;
  for (let i = 0; i < 40; i++) {
    const l = g.links.find((k) => k.tn === cur.id && k.ts === 'img'); if (!l) break;
    const n = g.nodes.find((x) => x.id === l.fn); if (!n || n.t === 'RL') break; const v = n.v;
    if (n.t === 'BC') f.unshift(`brightness(${1 + v.bright}) contrast(${1 + v.contrast})`);
    else if (n.t === 'BLUR') f.unshift(`blur(${v.size}px)`);
    else if (n.t === 'INV') f.unshift(`invert(${v.fac})`);
    else if (n.t === 'HUE') f.unshift(`hue-rotate(${v.hue}deg) saturate(${v.sat}) brightness(${v.val})`);
    else if (n.t === 'SEPIA') f.unshift(`sepia(${v.fac})`);
    cur = n;
  }
  return f.join(' ');
}
