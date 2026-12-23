// Ekspor model berwarna: OBJ+MTL, GLB, PLY, STL, RBXMX (Roblox)
import * as THREE from 'three';
import * as C from './core.js';

export const safeName = (s) => String(s || 'model').replace(/[^\w\-. ]+/g, '_').trim() || 'model';
const hexOf = (o) => {
  const m = C.matOf(o); if (m) { const b = m.nodes.find((n) => n.t === 'BSDF'); if (b) return b.v.base; }
  return o.userData.bl.color || '#cccccc';
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// daftar mesh di koordinat dunia (Z ke atas)
function meshes() {
  return C.allObjs().filter((o) => o.userData.bl.kind === 'MESH' && !o.userData.bl.hide).map((o) => {
    o.updateWorldMatrix(true, false); const m = C.evaluated(o); const flip = o.matrixWorld.determinant() < 0;
    return { o, m, name: o.name.replace(/\s+/g, '_'), color: hexOf(o), v: m.v.map((p) => new THREE.Vector3(...p).applyMatrix4(o.matrixWorld)), f: flip ? m.f.map((f) => f.slice().reverse()) : m.f };
  });
}
const n5 = (x) => +x.toFixed(5);
function toOBJ(base) {
  let obj = `# BlenBonz\nmtllib ${base}.mtl\n`, mtl = '# BlenBonz\n', off = 1; const seen = new Set();
  meshes().forEach((x) => {
    const mn = 'c_' + x.color.slice(1);
    if (!seen.has(mn)) { seen.add(mn); const c = rgb(x.color).map((v) => n5(v / 255)); mtl += `newmtl ${mn}\nKd ${c.join(' ')}\nKa 0 0 0\nKs 0.2 0.2 0.2\nd 1\nillum 2\n`; }
    obj += `o ${x.name}\nusemtl ${mn}\n`; x.v.forEach((p) => { obj += `v ${n5(p.x)} ${n5(p.z)} ${n5(-p.y)}\n`; }); x.f.forEach((f) => { obj += 'f ' + f.map((i) => i + off).join(' ') + '\n'; }); off += x.v.length;
  });
  return [{ name: base + '.obj', data: obj, mime: 'model/obj' }, { name: base + '.mtl', data: mtl, mime: 'model/mtl' }];
}
function toPLY(base) {
  const list = meshes(); const nv = list.reduce((a, x) => a + x.v.length, 0), nf = list.reduce((a, x) => a + x.f.length, 0);
  let s = `ply\nformat ascii 1.0\ncomment BlenBonz\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face ${nf}\nproperty list uchar int vertex_indices\nend_header\n`;
  list.forEach((x) => { const c = rgb(x.color).join(' '); x.v.forEach((p) => { s += `${n5(p.x)} ${n5(p.y)} ${n5(p.z)} ${c}\n`; }); });
  let off = 0; list.forEach((x) => { x.f.forEach((f) => { s += f.length + ' ' + f.map((i) => i + off).join(' ') + '\n'; }); off += x.v.length; });
  return [{ name: base + '.ply', data: s, mime: 'application/octet-stream' }];
}
function toSTL(base) {
  let s = 'solid blenbonz\n';
  meshes().forEach((x) => x.f.forEach((f) => { for (let i = 1; i < f.length - 1; i++) { const a = x.v[f[0]], b = x.v[f[i]], c = x.v[f[i + 1]]; const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); s += `facet normal ${n5(n.x)} ${n5(n.y)} ${n5(n.z)}\n outer loop\n`; [a, b, c].forEach((p) => { s += `  vertex ${n5(p.x)} ${n5(p.y)} ${n5(p.z)}\n`; }); s += ' endloop\nendfacet\n'; } }));
  return [{ name: base + '.stl', data: s + 'endsolid blenbonz\n', mime: 'model/stl' }];
}
async function toGLB(base) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const sc = new THREE.Scene(); const root = new THREE.Group(); root.name = base; root.rotation.x = -Math.PI / 2; sc.add(root);
  C.allObjs().forEach((o) => {
    const bl = o.userData.bl; if (bl.kind !== 'MESH' || bl.hide) return;
    const src = C.matOf(o) && C.matOf(o).m; const b = src || new THREE.MeshStandardMaterial({ color: hexOf(o), roughness: 0.6 });
    const mat = new THREE.MeshStandardMaterial({ color: b.color, roughness: b.roughness, metalness: b.metalness, map: b.map || null, emissive: b.emissive, emissiveIntensity: b.emissiveIntensity, side: THREE.DoubleSide });
    const g = C.buildGeometry(C.evaluated(o)); g.deleteAttribute('onormal'); const mm = new THREE.Mesh(g, mat); mm.name = o.name; o.updateWorldMatrix(true, false); o.matrixWorld.decompose(mm.position, mm.quaternion, mm.scale); root.add(mm);
  });
  const buf = await new Promise((res, rej) => new GLTFExporter().parse(sc, res, rej, { binary: true }));
  return [{ name: base + '.glb', data: buf, mime: 'model/gltf-binary' }];
}
// ---------- Roblox .rbxmx ----------
export const STUD = 4; // 1 meter = 4 stud
const toRbx = (p) => new THREE.Vector3(p.x, p.z, -p.y).multiplyScalar(STUD);
let ref = 0;
function item(cls, name, size, pos, X, Y, Z, col) {
  const [r, g, b] = col; const u = ((255 << 24) >>> 0) + (r << 16) + (g << 8) + b;
  const k = [X.x, Y.x, Z.x, X.y, Y.y, Z.y, X.z, Y.z, Z.z]; const tags = ['R00', 'R01', 'R02', 'R10', 'R11', 'R12', 'R20', 'R21', 'R22'];
  return `<Item class="${cls}" referent="RBX${++ref}"><Properties><string name="Name">${name}</string><bool name="Anchored">true</bool><token name="Material">272</token><Color3uint8 name="Color3uint8">${u}</Color3uint8><Vector3 name="size"><X>${n5(size.x)}</X><Y>${n5(size.y)}</Y><Z>${n5(size.z)}</Z></Vector3><CoordinateFrame name="CFrame"><X>${n5(pos.x)}</X><Y>${n5(pos.y)}</Y><Z>${n5(pos.z)}</Z>${tags.map((t, i) => `<${t}>${n5(k[i])}</${t}>`).join('')}</CoordinateFrame></Properties></Item>\n`;
}
function wedges(a, b, c, col, name) {
  let ab = b.clone().sub(a), ac = c.clone().sub(a), bc = c.clone().sub(b);
  const abd = ab.dot(ab), acd = ac.dot(ac), bcd = bc.dot(bc);
  if (abd > acd && abd > bcd) [c, a] = [a, c]; else if (acd > bcd && acd > abd) [a, b] = [b, a];
  ab = b.clone().sub(a); ac = c.clone().sub(a); bc = c.clone().sub(b);
  const right = ac.clone().cross(ab).normalize(), up = bc.clone().cross(right).normalize(), back = bc.clone().normalize();
  const ht = Math.abs(ab.dot(up)); if (!(ht > 1e-4)) return '';
  const t = 0.05; let s = '';
  const l1 = Math.abs(ab.dot(back)), l2 = Math.abs(ac.dot(back));
  if (l1 > 1e-4) s += item('WedgePart', name, new THREE.Vector3(t, ht, l1), a.clone().add(b).multiplyScalar(0.5), right, up, back, col);
  if (l2 > 1e-4) s += item('WedgePart', name, new THREE.Vector3(t, ht, l2), a.clone().add(c).multiplyScalar(0.5), right.clone().negate(), up, back.clone().negate(), col);
  return s;
}
function asBlock(x) { // kubus utuh -> satu Part
  const m = x.m; if (m.v.length !== 8 || m.f.length !== 6) return null;
  const mn = [0, 1, 2].map((k) => Math.min(...m.v.map((p) => p[k]))), mx = [0, 1, 2].map((k) => Math.max(...m.v.map((p) => p[k])));
  if (!m.v.every((p) => p.every((v, k) => Math.abs(v - mn[k]) < 1e-4 || Math.abs(v - mx[k]) < 1e-4))) return null;
  const o = x.o; const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); o.matrixWorld.decompose(pos, q, sc);
  const center = new THREE.Vector3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2).applyMatrix4(o.matrixWorld);
  const ax = (v) => { const w = v.applyQuaternion(q); return new THREE.Vector3(w.x, w.z, -w.y); };
  const X = ax(new THREE.Vector3(1, 0, 0)), Y = ax(new THREE.Vector3(0, 0, 1)), Z = ax(new THREE.Vector3(0, -1, 0));
  const size = new THREE.Vector3(Math.abs((mx[0] - mn[0]) * sc.x), Math.abs((mx[2] - mn[2]) * sc.z), Math.abs((mx[1] - mn[1]) * sc.y)).multiplyScalar(STUD);
  return item('Part', x.name, size, toRbx(center), X, Y, Z, rgb(x.color));
}
function toRBXMX(base) {
  ref = 0; const list = meshes(); const tris = list.reduce((a, x) => a + (asBlock(x) ? 0 : x.f.reduce((s, f) => s + f.length - 2, 0)), 0); ref = 0;
  if (tris > 12000) throw new Error('Too many triangles for Roblox parts (' + tris + '). Use .glb in Roblox 3D Importer instead.');
  let body = '';
  list.forEach((x) => {
    const blk = asBlock(x); let inner = '';
    if (blk) { body += blk; return; }
    const col = rgb(x.color); x.f.forEach((f) => { for (let i = 1; i < f.length - 1; i++) inner += wedges(toRbx(x.v[f[0]]), toRbx(x.v[f[i]]), toRbx(x.v[f[i + 1]]), col, x.name); });
    body += `<Item class="Model" referent="RBX${++ref}"><Properties><string name="Name">${x.name}</string></Properties>\n${inner}</Item>\n`;
  });
  const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" version="4">\n<Item class="Model" referent="RBX0"><Properties><string name="Name">${base}</string></Properties>\n${body}</Item>\n</roblox>\n`;
  return [{ name: base + '.rbxmx', data: xml, mime: 'application/xml' }];
}
export const FORMATS = [
  { id: 'bbz', ext: '.bbz', label: 'BlenBonz project', note: 'Bisa diedit lagi' },
  { id: 'glb', ext: '.glb', label: 'glTF', note: 'Berwarna, cocok untuk Roblox 3D Importer / game' },
  { id: 'obj', ext: '.obj + .mtl', label: 'Wavefront OBJ', note: 'Berwarna lewat file .mtl' },
  { id: 'rbxmx', ext: '.rbxmx', label: 'Roblox Model', note: 'Berwarna, Insert from File di Studio' },
  { id: 'ply', ext: '.ply', label: 'PLY', note: 'Warna per vertex' },
  { id: 'stl', ext: '.stl', label: 'STL', note: 'Untuk 3D print (tanpa warna)' }
];
export async function buildFiles(id, name) {
  const base = safeName(name); C.S.scene.updateMatrixWorld(true);
  if (id === 'bbz') return [{ name: base + '.bbz', data: JSON.stringify(C.serializeScene(true)), mime: 'application/json' }];
  if (!meshes().length) throw new Error('Tidak ada mesh untuk diekspor');
  return { obj: toOBJ, ply: toPLY, stl: toSTL, glb: toGLB, rbxmx: toRBXMX }[id](base);
}
