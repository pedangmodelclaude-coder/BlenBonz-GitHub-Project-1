// Sendi ala Blender: origin objek dipindah ke titik sendi lalu di-parent. Rotasi anak = gerak sendi.
import * as THREE from 'three';
import * as C from './core.js';
import { S, bus } from './core.js';

const box = (o) => { o.updateWorldMatrix(true, false); if (o.geometry && o.userData.bl.kind === 'MESH') { o.geometry.computeBoundingBox(); return o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); } const p = o.getWorldPosition(new THREE.Vector3()); return new THREE.Box3(p, p.clone()); };
// titik sendi otomatis: titik pada anak yang paling dekat ke pusat induk
export function autoPivot(child, parent) { const c = box(child), pc = box(parent).getCenter(new THREE.Vector3()); return c.clampPoint(pc, new THREE.Vector3()); }
export function setOrigin(o, world) {
  o.updateWorldMatrix(true, true); const bl = o.userData.bl; const local = o.worldToLocal(world.clone());
  if (bl.mesh) { bl.mesh.v = bl.mesh.v.map((p) => [p[0] - local.x, p[1] - local.y, p[2] - local.z]); bl.mesh.uv = null; }
  const shift = local.clone().multiply(o.scale).applyQuaternion(o.quaternion); o.position.add(shift);
  o.children.forEach((ch) => { if (ch.userData.bl) ch.position.sub(local); });
  if (bl.mesh) C.rebuildGeo(o); o.updateWorldMatrix(false, true);
}
export function setJoint(child, parent, pivot) {
  if (child === parent) throw new Error('child and parent must differ');
  for (let p = parent; p; p = p.parent) if (p === child) throw new Error('joint would create a loop');
  if (child.parent && child.parent.userData.bl) S.scene.attach(child);
  setOrigin(child, pivot || autoPivot(child, parent)); parent.updateWorldMatrix(true, false); parent.attach(child); child.userData.bl.joint = true; bus.emit('scene');
}
export function animate(o, keys) {
  const D = Math.PI / 180; const keep = { p: o.position.clone(), r: o.rotation.clone() };
  if (!o.userData.bl.rest) o.userData.bl.rest = { p: keep.p.toArray(), r: [keep.r.x, keep.r.y, keep.r.z] };
  const rest = o.userData.bl.rest;
  [...keys].sort((a, b) => a.frame - b.frame).forEach((k) => {
    const ch = [];
    if (k.rotation_deg) { o.rotation.set(rest.r[0] + k.rotation_deg[0] * D, rest.r[1] + k.rotation_deg[1] * D, rest.r[2] + k.rotation_deg[2] * D); ch.push('rot'); }
    if (k.move) { o.position.set(rest.p[0] + k.move[0], rest.p[1] + k.move[1], rest.p[2] + k.move[2]); ch.push('loc'); }
    if (ch.length) C.insertKey(o, ch, Math.round(k.frame));
  });
  C.evalAnim(S.frame);
}
