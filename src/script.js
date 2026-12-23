import * as THREE from 'three';
import * as C from './core.js';
import { S, bus } from './core.js';
import { MODS } from './mesh.js';

const KW = { True: 'true', False: 'false', None: 'null', and: '&&', or: '||', not: '!' };
function match(s, i) { const o = s[i], c = { '(': ')', '[': ']', '{': '}' }[o]; let d = 0; for (let j = i; j < s.length; j++) { const ch = s[j]; if (ch === '"' || ch === "'") { j++; while (j < s.length && s[j] !== ch) { if (s[j] === '\\') j++; j++; } continue; } if (ch === o) d++; else if (ch === c) { d--; if (!d) return j; } } return s.length - 1; }
function splitTop(s) { const out = []; let d = 0, cur = ''; for (let i = 0; i < s.length; i++) { const ch = s[i]; if (ch === '"' || ch === "'") { let j = i + 1; while (j < s.length && s[j] !== ch) { if (s[j] === '\\') j++; j++; } cur += s.slice(i, j + 1); i = j; continue; } if ('([{'.includes(ch)) d++; if (')]}'.includes(ch)) d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }
function conv(s) {
  let out = '', i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"' || c === "'") { let j = i + 1; while (j < s.length && s[j] !== c) { if (s[j] === '\\') j++; j++; } out += s.slice(i, j + 1); i = j + 1; continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i; while (/\w/.test(s[j] || '')) j++; const w = s.slice(i, j); out += KW[w] ?? w; i = j; continue; }
    if (c === '(') {
      const j = match(s, i), inner = s.slice(i + 1, j), parts = splitTop(inner); const prev = out.trimEnd(); const isCall = /[\w\])]$/.test(prev) && !/(&&|\|\||!)$/.test(prev);
      if (isCall) { const pos = [], kw = []; parts.forEach((p) => { const m = p.match(/^\s*([A-Za-z_]\w*)\s*=(?!=)([\s\S]*)$/); if (m) kw.push(m[1] + ':' + conv(m[2])); else if (p.trim()) pos.push(conv(p)); }); out += '(' + [...pos, kw.length ? '{' + kw.join(',') + '}' : ''].filter(Boolean).join(',') + ')'; }
      else { const items = parts.filter((p) => p.trim()).map(conv); out += parts.length > 1 || inner.trim() === '' ? '[' + items.join(',') + ']' : '(' + items[0] + ')'; }
      i = j + 1; continue;
    }
    if (c === '[') { const j = match(s, i); out += '[' + conv(s.slice(i + 1, j)) + ']'; i = j + 1; continue; }
    if (c === '/' && s[i + 1] === '/') { out += '/'; i += 2; continue; }
    out += c; i++;
  }
  return out;
}
export function transpile(src) {
  const lines = src.split('\n'); const js = []; const st = [];
  for (let raw of lines) {
    let q = null, cut = -1; for (let i = 0; i < raw.length; i++) { const ch = raw[i]; if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '#') { cut = i; break; } } if (cut >= 0) raw = raw.slice(0, cut);
    if (!raw.trim()) continue; const ind = raw.match(/^\s*/)[0].replace(/\t/g, '    ').length; const t = raw.trim(); const isElse = /^(elif\b|else\s*:)/.test(t);
    if (isElse) { while (st.length && ind < st[st.length - 1]) { js.push('}'); st.pop(); } } else { while (st.length && ind <= st[st.length - 1]) { js.push('}'); st.pop(); } }
    let m;
    if (/^(import|from)\s/.test(t) || t === 'pass') continue;
    if ((m = t.match(/^for\s+(.+?)\s+in\s+(.+):$/))) { const tg = m[1].includes(',') ? '[' + m[1] + ']' : m[1]; js.push(`for(const ${tg} of ${conv(m[2])}){`); st.push(ind); }
    else if ((m = t.match(/^if\s+(.+):$/))) { js.push(`if(${conv(m[1])}){`); st.push(ind); }
    else if ((m = t.match(/^elif\s+(.+):$/))) { js.push(`}else if(${conv(m[1])}){`); }
    else if (/^else\s*:$/.test(t)) js.push('}else{');
    else if ((m = t.match(/^while\s+(.+):$/))) { js.push(`while(${conv(m[1])}){`); st.push(ind); }
    else if ((m = t.match(/^def\s+(\w+)\((.*)\)\s*:$/))) { js.push(`function ${m[1]}(${m[2]}){`); st.push(ind); }
    else if ((m = t.match(/^([A-Za-z_]\w*)\s*=(?!=)(.*)$/))) js.push(`var ${m[1]}=${conv(m[2])};`);
    else js.push(conv(t) + ';');
  }
  while (st.length) { js.push('}'); st.pop(); } return js.join('\n');
}
const vec = (get, set) => {
  const v = {}; ['x', 'y', 'z'].forEach((a, i) => Object.defineProperty(v, a, { get: () => get()[i], set: (n) => { const t = get(); t[i] = n; set(t); }, enumerable: true }));
  [0, 1, 2].forEach((i) => Object.defineProperty(v, i, { get: () => get()[i], set: (n) => { const t = get(); t[i] = n; set(t); } }));
  v[Symbol.iterator] = function* () { yield* get(); }; v.toString = () => '(' + get().map((x) => (+x).toFixed(4)).join(', ') + ')'; v.length = 3; return v;
};
const wraps = new WeakMap();
function wrap(o) {
  if (!o) return null; if (wraps.has(o)) return wraps.get(o); const bl = o.userData.bl; const w = {};
  Object.defineProperty(w, 'name', { get: () => o.name, set: (n) => { o.name = n; bus.emit('scene'); } });
  w.location = vec(() => o.position.toArray(), (a) => { o.position.fromArray(a); C.R.dirty(); }); w.scale = vec(() => o.scale.toArray(), (a) => { o.scale.fromArray(a); C.R.dirty(); });
  w.rotation_euler = vec(() => [o.rotation.x, o.rotation.y, o.rotation.z], (a) => { o.rotation.set(a[0], a[1], a[2]); C.R.dirty(); });
  Object.defineProperty(w, 'location', { get: () => w._l || (w._l = vec(() => o.position.toArray(), (a) => { o.position.fromArray(a); C.R.dirty(); })), set: (a) => { o.position.set(a[0], a[1], a[2]); C.R.dirty(); } });
  Object.defineProperty(w, 'scale', { get: () => w._s || (w._s = vec(() => o.scale.toArray(), (a) => { o.scale.fromArray(a); C.R.dirty(); })), set: (a) => { o.scale.set(a[0], a[1], a[2]); C.R.dirty(); } });
  Object.defineProperty(w, 'rotation_euler', { get: () => w._r || (w._r = vec(() => [o.rotation.x, o.rotation.y, o.rotation.z], (a) => { o.rotation.set(a[0], a[1], a[2]); C.R.dirty(); })), set: (a) => { o.rotation.set(a[0], a[1], a[2]); C.R.dirty(); } });
  w.type = bl.kind; w.select_set = (b) => C.select(o, b ? 'add' : 'sub'); w.keyframe_insert = () => C.insertKey(o);
  w.modifiers = { new: (name, o2) => { const t = (o2 && o2.type) || 'SUBSURF'; const d = MODS[t]; if (d) { bl.mods.push({ type: t, name, show: true, p: { ...d.p } }); C.refreshObject(o); } } };
  Object.defineProperty(w, 'hide_viewport', { get: () => bl.hide, set: (b) => { bl.hide = b; o.visible = !b; C.R.dirty(); } });
  w.__o = o; wraps.set(o, w); return w;
}
const P = { cube: 'cube', uv_sphere: 'uvsphere', ico_sphere: 'icosphere', plane: 'plane', cylinder: 'cylinder', cone: 'cone', torus: 'torus', circle: 'circle', grid: 'grid', monkey: 'monkey' };
export const PRIM_KEYS = P;
export function mkPrim(type, k = {}) {
  const p = { size: k.size, radius: k.radius, verts: k.vertices, segments: k.segments, rings: k.ring_count, depth: k.depth, subdivisions: k.subdivisions, radius1: k.radius1 ?? (type === 'cone' ? k.radius : undefined), radius2: k.radius2, major: k.major_radius, minor: k.minor_radius, ms: k.major_segments, ns: k.minor_segments, xd: k.x_subdivisions, yd: k.y_subdivisions };
  if (type === 'cylinder') p.radius = k.radius; Object.keys(p).forEach((q) => p[q] === undefined && delete p[q]);
  const loc = k.location ? new THREE.Vector3(...k.location) : S.cursor.clone(); const o = C.addPrimitive(type, p, loc); if (k.rotation) o.rotation.set(...k.rotation); if (k.scale) o.scale.set(...k.scale); return o;
}
function mkApi(print) {
  const prim = {}; Object.keys(P).forEach((n) => { prim['primitive_' + n + '_add'] = (k) => mkPrim(P[n], k); });
  const sel = () => [...S.sel];
  const bpy = {
    ops: {
      mesh: prim,
      object: {
        delete: () => C.deleteObjects(sel()), duplicate: () => C.duplicateObjects(sel()), select_all: (k) => C.selectAll((k && k.action) !== 'DESELECT'),
        shade_smooth: () => sel().forEach((o) => { if (o.userData.bl.mesh) { o.userData.bl.mesh.smooth = true; C.refreshObject(o); } }), shade_flat: () => sel().forEach((o) => { if (o.userData.bl.mesh) { o.userData.bl.mesh.smooth = false; C.refreshObject(o); } }),
        modifier_add: (k) => { const t = (k && k.type) || 'SUBSURF'; const d = MODS[t]; if (d && S.active) { S.active.userData.bl.mods.push({ type: t, name: d.label, show: true, p: { ...d.p } }); C.refreshObject(S.active); } },
        light_add: (k) => C.addLight((k && k.type) || 'POINT', k && k.location ? new THREE.Vector3(...k.location) : undefined), camera_add: (k) => C.addCamera(k && k.location ? new THREE.Vector3(...k.location) : undefined), empty_add: (k) => C.addEmpty(k && k.location ? new THREE.Vector3(...k.location) : undefined)
      },
      transform: {
        translate: (k) => sel().forEach((o) => o.position.add(new THREE.Vector3(...k.value))), rotate: (k) => sel().forEach((o) => { o.rotation.z += k.value; }), resize: (k) => sel().forEach((o) => o.scale.multiply(new THREE.Vector3(...k.value)))
      }
    },
    context: {
      get object() { return wrap(S.active); }, get active_object() { return wrap(S.active); }, get selected_objects() { return sel().map(wrap); },
      scene: { get frame_current() { return S.frame; }, set frame_current(v) { C.setFrame(v); }, get frame_start() { return S.fs; }, set frame_start(v) { S.fs = v; }, get frame_end() { return S.fe; }, set frame_end(v) { S.fe = v; } }
    },
    data: { get objects() { const arr = C.allObjs().map(wrap); return new Proxy(arr, { get(t, p) { if (typeof p === 'string' && isNaN(+p) && !(p in t)) return t.find((x) => x.name === p); return t[p]; } }); } }
  };
  const str = (x) => (Array.isArray(x) ? '(' + x.map(str).join(', ') + ')' : typeof x === 'number' ? (Number.isInteger(x) ? String(x) : String(+x.toFixed(5))) : x === true ? 'True' : x === false ? 'False' : x == null ? 'None' : String(x));
  const lib = {
    bpy, print: (...a) => print(a.map(str).join(' ')), range: (a, b, st = 1) => { const r = []; if (b === undefined) { b = a; a = 0; } for (let i = a; st > 0 ? i < b : i > b; i += st) r.push(i); return r; },
    len: (x) => x.length, abs: Math.abs, min: Math.min, max: Math.max, round: (x, n = 0) => +x.toFixed(n), int: (x) => Math.trunc(+x), float: (x) => +x, str, list: (x) => [...x], enumerate: (l) => [...l].map((v, i) => [i, v]), sum: (l) => [...l].reduce((a, b) => a + b, 0),
    Vector: (a) => [...a], math: { pi: Math.PI, sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, radians: (d) => (d * Math.PI) / 180, degrees: (r) => (r * 180) / Math.PI, floor: Math.floor, ceil: Math.ceil, pow: Math.pow, atan2: Math.atan2 },
    random: { random: Math.random, uniform: (a, b) => a + Math.random() * (b - a), randint: (a, b) => a + Math.floor(Math.random() * (b - a + 1)) }
  };
  lib.radians = lib.math.radians; return lib;
}
export function runScript(src, print) {
  let js; try { js = transpile(src); } catch (e) { print('SyntaxError: ' + e.message); return false; }
  const api = mkApi(print); const names = Object.keys(api);
  try { C.pushUndo('Script'); new Function(...names, '"use strict";\n' + js.replace(/^"use strict";/, ''))(...names.map((n) => api[n])); C.selVisuals(); bus.emit('scene'); return true; }
  catch (e) { print('Error: ' + e.message); return false; }
}
