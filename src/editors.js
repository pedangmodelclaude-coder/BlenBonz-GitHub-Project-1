import * as THREE from 'three';
import * as M from './mesh.js';
import * as C from './core.js';
import { S, E, bus, R } from './core.js';
import { h, icon, popup, dropdown, num, check, color, text, btn, ibtn, panel, ask, toast, longpress, PSTATE } from './ui.js';
import { vp, setMode, updatePivot, OBJ } from './viewport.js';
import { runScript } from './script.js';

const D = Math.PI / 180;
const KIND_I = { MESH: 'mesh', LIGHT: 'light', CAMERA: 'cam', EMPTY: 'empty' };
const q = (fn) => { let t = false; return () => { if (t) return; t = true; requestAnimationFrame(() => { t = false; fn(); }); }; };
const subs = (list, fn) => { const f = q(fn); const off = list.map((e) => bus.on(e, f)); return () => off.forEach((x) => x()); };
// ================= OUTLINER =================
const expanded = new Set();
export function outliner() {
  const body = h('div', { class: 'outl' });
  const row = (o, d) => {
    const bl = o.userData.bl; const kids = o.children.filter((c) => c.userData.bl); const sel = S.sel.has(o);
    const r = h('div', { class: 'orow' + (sel ? ' sel' : '') + (o === S.active ? ' act' : ''), style: { paddingLeft: 4 + d * 12 + 'px' } },
      kids.length ? h('span', { class: 'exp', onclick: (e) => { e.stopPropagation(); expanded.has(bl.id) ? expanded.delete(bl.id) : expanded.add(bl.id); draw(); } }, icon(expanded.has(bl.id) ? 'chevd' : 'chevr', 9)) : h('span', { class: 'exp' }),
      h('span', { class: 'oi k-' + bl.kind }, icon(KIND_I[bl.kind], 12)), h('span', { class: 'on' }, o.name),
      h('span', { class: 'oa', onclick: (e) => { e.stopPropagation(); C.pushUndo('Hide'); bl.hide = !bl.hide; o.visible = !bl.hide; C.applyShading(o); draw(); R.dirty(); } }, icon(bl.hide ? 'eyeoff' : 'eye', 12)),
      h('span', { class: 'oa', onclick: (e) => { e.stopPropagation(); bl.hideR = !bl.hideR; draw(); } }, icon('camera', 12)));
    r.addEventListener('click', () => { C.select(o, 'set'); updatePivot(); });
    r.addEventListener('dblclick', () => ask('Rename', o.name, (v) => { if (v) { C.pushUndo('Rename'); o.name = v; bus.emit('scene'); } }));
    longpress(r, (e) => { if (!S.sel.has(o)) C.select(o, 'set'); popup({ x: e.clientX, y: e.clientY }, [{ l: 'Rename', f: () => ask('Rename', o.name, (v) => { if (v) { o.name = v; bus.emit('scene'); } }) }, { l: 'Duplicate', f: OBJ.dup }, { l: 'Delete', f: OBJ.del }, { l: bl.hide ? 'Show' : 'Hide', f: () => { bl.hide = !bl.hide; o.visible = !bl.hide; bus.emit('scene'); R.dirty(); } }]); });
    body.append(r); if (kids.length && expanded.has(bl.id)) kids.forEach((k) => row(k, d + 1));
  };
  function draw() {
    body.innerHTML = ''; body.append(h('div', { class: 'orow coll' }, icon('chevd', 9), icon('grid', 12), h('span', { class: 'on' }, 'Scene Collection')), h('div', { class: 'orow coll', style: { paddingLeft: '16px' } }, icon('chevd', 9), icon('folder', 12), h('span', { class: 'on' }, 'Collection')));
    S.scene.children.filter((c) => c.userData.bl).forEach((o) => row(o, 2));
  }
  draw(); return { body, head: [], destroy: subs(['scene', 'select', 'mode'], draw) };
}
// ================= PROPERTIES =================
let ptab = 'object';
const TABS = [['tool', 'tool', 'Tool'], ['render', 'render', 'Render'], ['output', 'output', 'Output'], ['viewlayer', 'viewlayer', 'View Layer'], ['scene', 'scene', 'Scene'], ['world', 'world', 'World'], ['object', 'object', 'Object'], ['mod', 'modifier', 'Modifiers'], ['data', 'data', 'Data'], ['mat', 'material', 'Material']];
const F3 = (title, get, set, step, unit, o) => { const c = h('div', { class: 'col' }, h('div', { class: 'lbl' }, title)); ['X', 'Y', 'Z'].forEach((a, i) => c.append(num({ l: a, v: get(i), step, unit, start: () => C.pushUndo(title), cb: (v) => { set(i, v); updatePivot(); bus.emit('xform'); R.dirty(); } }))); return c; };
const U = (l) => C.pushUndo(l);
export function properties() {
  const root = h('div', { class: 'props' }); const tabs = h('div', { class: 'ptabs' }); const body = h('div', { class: 'pbody' }); root.append(tabs, body);
  const ob = () => S.active;
  function content(t) {
    const o = ob(); const bl = o && o.userData.bl; const out = [];
    const P = (title, kids, open = true) => out.push(panel(title, kids, PSTATE['p_' + t + title] ?? open, 'p_' + t + title));
    if (t === 'tool') { P('Active Tool', [h('div', { class: 'hint' }, S.tool), check('Snap', S.snap, (v) => { S.snap = v; updatePivot(); }), check('Proportional Editing', S.prop, (v) => { S.prop = v; }), num({ l: 'Proportional Size', v: S.propSize, min: 0.01, max: 100, cb: (v) => { S.propSize = v; } })]); P('Workspace', [dropdown(S.shading, [{ v: 'wire', l: 'Wireframe' }, { v: 'solid', l: 'Solid' }, { v: 'preview', l: 'Material Preview' }, { v: 'render', l: 'Rendered' }], (v) => vp.setShadingMode(v))]); }
    if (t === 'render') {
      P('Render Engine', [dropdown(S.render.engine, ['EEVEE', 'Cycles', 'Workbench'], (v) => { S.render.engine = v; S.render.samples = v === 'Cycles' ? 128 : 64; draw(); })]);
      P('Sampling', [num({ l: 'Viewport', v: S.render.vsamples, min: 1, max: 256, int: true, cb: (v) => { S.render.vsamples = v; } }), num({ l: 'Render', v: S.render.samples, min: 1, max: 1024, int: true, cb: (v) => { S.render.samples = v; } }), h('div', { class: 'hint' }, 'Samples \u2265128 render with 2x supersampling.')]);
      P('Effects', [check('Shadows', S.render.shadows, (v) => { S.render.shadows = v; vp.syncShading(); }), check('Ambient Occlusion', S.render.ao, (v) => { S.render.ao = v; }), check('Bloom', S.render.bloom, (v) => { S.render.bloom = v; })]);
      P('Color Management', [dropdown(S.render.vt, ['Standard', 'Filmic', 'AgX'], (v) => { S.render.vt = v; vp.syncShading(); }), num({ l: 'Exposure', v: S.render.exposure, min: -5, max: 5, step: 0.05, slider: true, cb: (v) => { S.render.exposure = v; vp.syncShading(); } })]);
    }
    if (t === 'output') {
      P('Format', [num({ l: 'Resolution X', v: S.render.resX, min: 64, max: 8192, int: true, step: 4, cb: (v) => { S.render.resX = v; vp.syncCamAll(); } }), num({ l: 'Resolution Y', v: S.render.resY, min: 64, max: 8192, int: true, step: 4, cb: (v) => { S.render.resY = v; vp.syncCamAll(); } }), num({ l: 'Resolution %', v: S.render.pct, min: 1, max: 100, int: true, slider: true, cb: (v) => { S.render.pct = v; } }), dropdown('Preset', [{ v: 'p', l: 'Preset...' }, 'HD 1080p', '4K UHD', 'Square 1:1', 'Portrait 9:16'], (v) => { const m = { 'HD 1080p': [1920, 1080], '4K UHD': [3840, 2160], 'Square 1:1': [1080, 1080], 'Portrait 9:16': [1080, 1920] }[v]; if (m) { S.render.resX = m[0]; S.render.resY = m[1]; vp.syncCamAll(); draw(); } })]);
      P('Frame Range', [num({ l: 'Frame Start', v: S.fs, int: true, cb: (v) => { S.fs = v; bus.emit('frame'); } }), num({ l: 'End', v: S.fe, int: true, cb: (v) => { S.fe = v; bus.emit('frame'); } }), num({ l: 'Frame Rate', v: S.fps, min: 1, max: 120, int: true, cb: (v) => { S.fps = v; } })]);
      P('Output', [dropdown(S.render.fmt, ['PNG', 'JPEG'], (v) => { S.render.fmt = v; }), text('Path', S.render.path, (v) => { S.render.path = v; })]);
    }
    if (t === 'viewlayer') P('View Layer', [check('Use for Rendering', true, () => {}), h('div', { class: 'hint' }, 'Passes: Combined')]);
    if (t === 'scene') {
      const cams = C.allObjs().filter((x) => x.userData.bl.kind === 'CAMERA'); P('Scene', [dropdown(S.sceneCam ? S.sceneCam.name : 'None', cams.length ? cams.map((c) => c.name) : ['None'], (v) => { S.sceneCam = cams.find((c) => c.name === v) || null; })]);
      P('Units', [dropdown(S.unit.sys, ['Metric', 'Imperial', 'None'], (v) => { S.unit.sys = v; }), num({ l: 'Unit Scale', v: S.unit.scale, min: 0.001, max: 1000, cb: (v) => { S.unit.scale = v; } })]);
      P('Animation', [check('Auto Keying', S.autokey, (v) => { S.autokey = v; bus.emit('play'); })]);
      P('Compositing', [check('Use Nodes', S.useComp, (v) => { S.useComp = v; })]);
    }
    if (t === 'world') P('Surface', [color('Color', S.world.color, (v) => { S.world.color = v; vp.syncShading(); }, () => U('World')), num({ l: 'Strength', v: S.world.strength, min: 0, max: 10, step: 0.05, cb: (v) => { S.world.strength = v; vp.syncShading(); } })]);
    if (!o && ['object', 'mod', 'data', 'mat'].includes(t)) out.push(h('div', { class: 'hint pad' }, 'No active object'));
    else if (o && t === 'object') {
      P('Transform', [F3('Location', (i) => o.position.getComponent(i), (i, v) => o.position.setComponent(i, v), 0.02, ' m'), F3('Rotation', (i) => [o.rotation.x, o.rotation.y, o.rotation.z][i] / D, (i, v) => { const r = [o.rotation.x, o.rotation.y, o.rotation.z]; r[i] = v * D; o.rotation.set(...r); }, 1, '\u00b0'), F3('Scale', (i) => o.scale.getComponent(i), (i, v) => o.scale.setComponent(i, v), 0.02, '')]);
      const par = ['None', ...C.allObjs().filter((x) => x !== o).map((x) => x.name)]; P('Relations', [dropdown(o.parent && o.parent.userData.bl ? o.parent.name : 'None', par, (v) => { U('Parent'); if (v === 'None') C.clearParent([o]); else C.setParent([o], C.allObjs().find((x) => x.name === v)); })], false);
      P('Visibility', [check('Show in Viewports', !bl.hide, (v) => { bl.hide = !v; o.visible = v; R.dirty(); bus.emit('scene'); }), check('Show in Renders', !bl.hideR, (v) => { bl.hideR = !v; })], false);
      P('Viewport Display', [color('Color', bl.color || '#26314e', (v) => { bl.color = v; C.applyShading(o); R.dirty(); }, () => U('Color'))], false);
      P('Animation', [btn('Insert Keyframe', () => OBJ.key(), { i: 'key' }), btn('Clear Keyframes', () => OBJ.clearKeys())], false);
    } else if (o && t === 'mod') {
      if (bl.kind !== 'MESH') { out.push(h('div', { class: 'hint pad' }, 'Modifiers need a mesh')); } else {
        out.push(h('div', { class: 'pad' }, dropdown('Add Modifier', [{ v: 'x', l: 'Add Modifier' }, ...Object.keys(M.MODS).map((k) => ({ v: k, l: M.MODS[k].label }))], (v) => { if (M.MODS[v]) { U('Add Modifier'); bl.mods.push({ type: v, name: M.MODS[v].label, show: true, p: { ...M.MODS[v].p } }); C.refreshObject(o); draw(); } }, 'full')));
        bl.mods.forEach((md, idx) => {
          const def = M.MODS[md.type]; const fields = def.ui.map(([k, l, ty, mn, mx]) => (ty === 'bool' ? check(l, md.p[k], (v) => { U('Modifier'); md.p[k] = v; C.refreshObject(o); }) : num({ l, v: md.p[k], min: mn, max: mx, int: ty === 'int', step: 0.02, slider: ty === 'int' || (mx - mn <= 10), start: () => U('Modifier'), cb: (v) => { md.p[k] = v; C.refreshObject(o); } })));
          fields.push(h('div', { class: 'rowf' }, btn('Apply', () => { U('Apply Modifier'); const solo = M.evalMods(bl.mesh, [md]); bl.mesh = M.cloneMesh(solo); bl.mods.splice(idx, 1); C.refreshObject(o); draw(); }), btn('Up', () => { if (idx) { [bl.mods[idx - 1], bl.mods[idx]] = [bl.mods[idx], bl.mods[idx - 1]]; C.refreshObject(o); draw(); } })));
          const pn = panel(md.name, fields, true); pn.firstChild.append(h('span', { class: 'sp' }), h('span', { class: 'oa', onclick: (e) => { e.stopPropagation(); md.show = !md.show; C.refreshObject(o); draw(); } }, icon(md.show ? 'eye' : 'eyeoff', 12)), h('span', { class: 'oa', onclick: (e) => { e.stopPropagation(); U('Remove Modifier'); bl.mods.splice(idx, 1); C.refreshObject(o); draw(); } }, icon('close', 11))); out.push(pn);
        });
      }
    } else if (o && t === 'data') {
      if (bl.kind === 'MESH') {
        const m = bl.mesh; P('Normals', [check('Shade Smooth', m.smooth, (v) => { U('Shade'); m.smooth = v; C.refreshObject(o); }), num({ l: 'Auto Smooth Angle', v: m.auto || 0, min: 0, max: 180, int: true, slider: true, unit: '\u00b0', start: () => U('Shade'), cb: (v) => { m.auto = v; if (v) m.smooth = true; C.refreshObject(o); } })]);
        P('UV Maps', [h('div', { class: 'hint' }, 'UVMap  (' + (m.uvm || 'box') + ')'), ...[['box', 'Smart UV Project'], ['cyl', 'Cylinder'], ['sphere', 'Sphere'], ['planar', 'Planar']].map(([k, l]) => btn('Unwrap: ' + l, () => R.hooks.unwrap(k)))]);
        const e = bl.eval || m; P('Statistics', [h('div', { class: 'hint' }, `Vertices ${e.v.length}  Faces ${e.f.length}`)], false);
      } else if (bl.kind === 'LIGHT') {
        const li = bl.light; P('Light', [dropdown(li.type, [{ v: 'POINT', l: 'Point' }, { v: 'SUN', l: 'Sun' }, { v: 'SPOT', l: 'Spot' }, { v: 'AREA', l: 'Area' }], (v) => { if (v === li.type) return; U('Light Type'); const n = C.construct('LIGHT', o.name, { light: { ...li, type: v, energy: v === 'SUN' ? 1 : li.type === 'SUN' ? 1000 : li.energy } }); n.userData.bl.id = bl.id; n.position.copy(o.position); n.quaternion.copy(o.quaternion); n.scale.copy(o.scale); C.removeObject(o); C.addToScene(n); }),
          color('Color', li.color, (v) => { li.color = v; C.lightSync(o); }, () => U('Light')), num({ l: li.type === 'SUN' ? 'Strength' : 'Power', v: li.energy, min: 0, max: 100000, step: li.type === 'SUN' ? 0.05 : 5, unit: li.type === 'SUN' ? '' : ' W', start: () => U('Light'), cb: (v) => { li.energy = v; C.lightSync(o); } }),
          ...(li.type === 'SPOT' ? [num({ l: 'Spot Size', v: li.spot, min: 1, max: 180, unit: '\u00b0', cb: (v) => { li.spot = v; C.lightSync(o); } }), num({ l: 'Blend', v: li.blend, min: 0, max: 1, slider: true, cb: (v) => { li.blend = v; C.lightSync(o); } })] : []), ...(li.type === 'AREA' ? [num({ l: 'Size', v: li.size, min: 0.1, max: 50, cb: (v) => { li.size = v; C.lightSync(o); } })] : []), check('Cast Shadow', li.shadow, (v) => { li.shadow = v; C.lightSync(o); })]);
      } else if (bl.kind === 'CAMERA') {
        const ca = bl.cam; P('Lens', [num({ l: 'Focal Length', v: ca.lens, min: 8, max: 300, unit: ' mm', start: () => U('Camera'), cb: (v) => { ca.lens = v; C.camSync(o); } }), num({ l: 'Clip Start', v: ca.clipS, min: 0.001, max: 100, cb: (v) => { ca.clipS = v; C.camSync(o); } }), num({ l: 'Clip End', v: ca.clipE, min: 1, max: 5000, cb: (v) => { ca.clipE = v; C.camSync(o); } })]);
        P('Camera', [btn('Set as Scene Camera', () => { S.sceneCam = o; toast(o.name + ' is the scene camera'); }, { pri: S.sceneCam === o })]);
      } else out.push(h('div', { class: 'hint pad' }, 'Empty has no data'));
    } else if (o && t === 'mat') {
      if (bl.kind !== 'MESH') out.push(h('div', { class: 'hint pad' }, 'Materials need a mesh')); else {
        const mat = C.matOf(o);
        P('Slot', [h('div', { class: 'rowf' }, dropdown(mat ? mat.name : 'None', [{ v: -1, l: 'None' }, ...S.mats.map((m, i) => ({ v: i, l: m.name }))], (v) => { U('Material'); bl.mat = +v; C.applyShadingAll(); draw(); }), btn('New', () => { U('New Material'); bl.mat = C.newMat('Material'); C.applyShadingAll(); draw(); })), mat ? text('Name', mat.name, (v) => { mat.name = v; draw(); }) : null]);
        if (mat) {
          const b = mat.nodes.find((n) => n.t === 'BSDF'); const lk = (s) => mat.links.some((l) => l.tn === b.id && l.ts === s); const ch = () => { C.syncMat(mat); R.dirty(); bus.emit('nodes'); };
          if (b) P('Surface (Principled BSDF)', [lk('base') ? h('div', { class: 'hint' }, 'Base Color: linked (texture)') : color('Base Color', b.v.base, (v) => { b.v.base = v; ch(); }, () => U('Material')), ...[['metal', 'Metallic', 0, 1], ['rough', 'Roughness', 0, 1], ['ior', 'IOR', 1, 3], ['alpha', 'Alpha', 0, 1], ['trans', 'Transmission', 0, 1]].map(([k, l, a, z]) => num({ l, v: b.v[k], min: a, max: z, step: 0.02, slider: true, start: () => U('Material'), cb: (v) => { b.v[k] = v; ch(); } })), color('Emission', b.v.emit, (v) => { b.v.emit = v; ch(); }, () => U('Material')), num({ l: 'Emission Strength', v: b.v.estr, min: 0, max: 20, step: 0.05, cb: (v) => { b.v.estr = v; ch(); } })]);
          P('Settings', [check('Backface Culling', mat.back, (v) => { mat.back = v; ch(); })], false);
          P('Texture', [btn('Create Paint Texture', () => { U('Paint Texture'); if (!mat.tex) { const cv = document.createElement('canvas'); cv.width = cv.height = C.CFG.quality === 'low' ? 512 : S.texSize; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); mat.tex = cv; let im = mat.nodes.find((n) => n.t === 'IMAGE'); if (!im) { im = { id: mat.nid++, t: 'IMAGE', x: -230, y: 20, v: {} }; mat.nodes.push(im); } mat.links = mat.links.filter((l) => !(l.tn === b.id && l.ts === 'base')); mat.links.push({ fn: im.id, fs: 'col', tn: b.id, ts: 'base' }); ch(); draw(); } }), h('div', { class: 'hint' }, mat.tex ? 'Texture ' + mat.tex.width + 'px (use Texture Paint mode)' : 'No texture')], false);
        }
      }
    }
    return out;
  }
  let timer = 0;
  function draw() {
    tabs.innerHTML = ''; TABS.forEach(([id, i, t]) => tabs.append(h('div', { class: 'ptab' + (ptab === id ? ' on' : ''), title: t, onclick: () => { ptab = id; draw(); } }, icon(i, 14))));
    const st = body.scrollTop; body.innerHTML = ''; body.append(h('div', { class: 'ptitle' }, (S.active && ['object', 'mod', 'data', 'mat'].includes(ptab) ? S.active.name + '  \u203a  ' : '') + TABS.find((x) => x[0] === ptab)[2]), ...content(ptab)); body.scrollTop = st; clearTimeout(timer);
  }
  let busy = false; const refresh = q(() => { if (busy || body.querySelector('.editing')) return; draw(); });
  body.addEventListener('pointerdown', () => { busy = true; }); const rel = () => { if (busy) { busy = false; refresh(); } }; body.addEventListener('pointerup', rel); body.addEventListener('pointercancel', rel);
  const off = [bus.on('select', refresh), bus.on('scene', refresh), bus.on('mode', refresh), bus.on('undo', refresh), bus.on('xform', () => { if (ptab === 'object') refresh(); })];
  draw(); return { body: root, head: [], destroy: () => off.forEach((f) => f()) };
}
// ================= TIMELINE / DOPE SHEET =================
function keyCanvas(mode) {
  const cv = h('canvas', { class: 'tl' }); const g = cv.getContext('2d'); const LW = mode === 'ds' ? 96 : 0; let f0 = S.fs - 2, f1 = S.fe + 2, W = 300, Hh = 80; let drag = null;
  const x2f = (x) => f0 + ((x - LW) / (W - LW)) * (f1 - f0), f2x = (f) => LW + ((f - f0) / (f1 - f0)) * (W - LW);
  const rowsOf = () => { const objs = (S.sel.size ? [...S.sel] : S.active ? [S.active] : []); if (mode === 'tl') return [{ label: '', keys: objs.flatMap((o) => Object.values(o.userData.bl.keys).flat()) }]; const r = []; objs.forEach((o) => { r.push({ label: o.name, keys: Object.values(o.userData.bl.keys).flat(), head: true }); [['loc', 'Location'], ['rot', 'Rotation'], ['scl', 'Scale']].forEach(([k, l]) => { if ((o.userData.bl.keys[k] || []).length) r.push({ label: '  ' + l, keys: o.userData.bl.keys[k] }); }); }); return r; };
  function draw() {
    const r = cv.parentElement ? cv.parentElement.getBoundingClientRect() : { width: 300, height: 80 }; W = Math.max(60, Math.floor(r.width)); Hh = Math.max(40, Math.floor(r.height)); if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
    g.fillStyle = '#eceff7'; g.fillRect(0, 0, W, Hh); g.fillStyle = '#e7ebf5'; g.fillRect(0, 0, W, 16); g.font = '9px sans-serif'; g.textBaseline = 'middle'; const span = f1 - f0; const stp = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => (s / span) * (W - LW) > 28) || 100;
    g.fillStyle = '#eef1f8'; g.fillRect(f2x(f0), 16, f2x(S.fs) - f2x(f0), Hh); g.fillRect(f2x(S.fe), 16, W, Hh);
    for (let f = Math.ceil(f0 / stp) * stp; f <= f1; f += stp) { const x = f2x(f); g.strokeStyle = '#e8ecf5'; g.beginPath(); g.moveTo(x, 16); g.lineTo(x, Hh); g.stroke(); g.fillStyle = '#303e63'; g.fillText(String(f), x + 3, 8); }
    const rows = rowsOf(); rows.forEach((rw, i) => {
      const y = 22 + i * 18 + 9; if (y > Hh) return; if (mode === 'ds') { g.fillStyle = i % 2 ? '#eef0f8' : '#eceff7'; g.fillRect(0, y - 9, W, 18); g.fillStyle = rw.head ? '#ffaa40' : '#26314e'; g.fillText(rw.label.slice(0, 14), 6, y); }
      rw.keys.forEach((k) => { const x = f2x(k.f); if (x < LW) return; g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillStyle = k.sel ? '#ffd24a' : '#e6b24a'; g.strokeStyle = '#000'; g.fillRect(-4, -4, 8, 8); g.strokeRect(-4, -4, 8, 8); g.restore(); if (k.sel) { g.fillStyle = '#fff'; g.fillRect(x - 1, y - 1, 2, 2); } });
    });
    if (mode === 'ds') { g.fillStyle = '#e7ebf5'; g.fillRect(0, 0, LW, 16); g.fillStyle = '#26314e'; g.fillText('Summary', 6, 8); }
    const x = f2x(S.frame); g.strokeStyle = '#2f6fed'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, Hh); g.stroke(); g.fillStyle = '#2f6fed'; g.fillRect(x - 12, 0, 24, 14); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(String(S.frame), x, 7); g.textAlign = 'left';
  }
  const hit = (x, y) => { const rows = rowsOf(); for (let i = 0; i < rows.length; i++) { const yy = 22 + i * 18 + 9; if (Math.abs(y - yy) < 10) { const k = rows[i].keys.find((k) => Math.abs(f2x(k.f) - x) < 8); if (k) return { k, rows }; } } return null; };
  cv.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; cv.setPointerCapture(e.pointerId); const ht = y > 16 ? hit(x, y) : null;
    if (ht) { const all = Object.values(S.active ? S.active.userData.bl.keys : {}).flat(); if (!ht.k.sel) { S.sel.forEach((o) => Object.values(o.userData.bl.keys).flat().forEach((k) => { k.sel = false; })); all.forEach((k) => { k.sel = false; }); ht.k.sel = true; } drag = { t: 'keys', x, last: x }; C.pushUndo('Move Keys'); }
    else if (x > LW) { drag = { t: 'scrub' }; C.setFrame(Math.round(x2f(x))); updatePivot(); } draw(); });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left; if (drag.t === 'scrub') { C.setFrame(Math.round(x2f(x))); updatePivot(); } else { const df = Math.round(x2f(x) - x2f(drag.last)); if (df) { S.sel.forEach((o) => Object.values(o.userData.bl.keys).flat().forEach((k) => { if (k.sel) k.f += df; })); drag.last = x; } } draw(); });
  cv.addEventListener('pointerup', () => { if (drag && drag.t === 'keys') S.sel.forEach((o) => Object.values(o.userData.bl.keys).forEach((a) => a.sort((p, q2) => p.f - q2.f))); drag = null; C.evalAnim(); draw(); });
  return { cv, draw, zoom: (k) => { const c = (f0 + f1) / 2, hw = ((f1 - f0) / 2) * k; f0 = c - hw; f1 = c + hw; draw(); }, fit: () => { f0 = S.fs - 2; f1 = S.fe + 2; draw(); } };
}
function playHead() {
  const el = [ibtn('first', 'Jump to Start', () => { C.setFrame(S.fs); updatePivot(); }), ibtn('prevkey', 'Previous Frame', () => { C.setFrame(S.frame - 1); updatePivot(); })];
  const pl = ibtn('play', 'Play', () => { S.playing = !S.playing; bus.emit('play'); }); el.push(pl, ibtn('nextkey', 'Next Frame', () => { C.setFrame(S.frame + 1); updatePivot(); }), ibtn('last', 'Jump to End', () => { C.setFrame(S.fe); updatePivot(); }));
  const cur = num({ l: 'Frame', v: S.frame, int: true, cb: (v) => { C.setFrame(v); updatePivot(); } }); const st = num({ l: 'Start', v: S.fs, int: true, cb: (v) => { S.fs = v; bus.emit('frame'); } }); const en = num({ l: 'End', v: S.fe, int: true, cb: (v) => { S.fe = v; bus.emit('frame'); } });
  const rec = ibtn('rec', 'Auto Keying', () => { S.autokey = !S.autokey; bus.emit('play'); }, S.autokey); const key = ibtn('key', 'Insert Keyframe', () => OBJ.key());
  const sync = () => { pl.innerHTML = ''; pl.append(icon(S.playing ? 'pause' : 'play', 14)); pl.classList.toggle('on', S.playing); rec.classList.toggle('on', S.autokey); cur.set(S.frame); st.set(S.fs); en.set(S.fe); };
  sync(); return { el: [...el, key, rec, cur, st, en], sync };
}
export function timeline(mode = 'tl') {
  const body = h('div', { class: 'tlbody' }); const k = keyCanvas(mode); body.append(k.cv); const ph = playHead(); const head = [...ph.el, ibtn('zoom', 'Fit Range', () => k.fit()), ibtn('plus', 'Zoom In', () => k.zoom(0.7)), ibtn('minus', 'Zoom Out', () => k.zoom(1.4))];
  if (mode === 'ds') head.push(btn('Delete Keys', () => { C.pushUndo('Delete Keys'); S.sel.forEach((o) => { const ks = o.userData.bl.keys; for (const c in ks) ks[c] = ks[c].filter((x) => !x.sel); }); k.draw(); }), dropdown('Interpolation', [{ v: 'x', l: 'Interpolation' }, { v: 'linear', l: 'Linear' }, { v: 'bezier', l: 'Bezier' }], (v) => { if (v === 'x') return; S.sel.forEach((o) => Object.values(o.userData.bl.keys).flat().forEach((x) => { if (x.sel) x.i = v; })); C.evalAnim(); }));
  const upd = q(() => { ph.sync(); k.draw(); }); const off = [bus.on('frame', upd), bus.on('keys', upd), bus.on('select', upd), bus.on('play', upd), bus.on('scene', upd)]; const ro = new ResizeObserver(() => k.draw()); setTimeout(() => { ro.observe(body); k.draw(); }, 0);
  return { body, head, destroy: () => { off.forEach((f) => f()); ro.disconnect(); } };
}
// ================= UV EDITOR =================
export function uvEditor() {
  const cv = h('canvas', { class: 'uvc' }); const g = cv.getContext('2d'); const body = h('div', { class: 'uvb' }, cv); const view = { x: 30, y: 20, s: 200 }; let tool = 'select', W = 300, Hh = 200, drag = null; const ptr = new Map();
  const obj = () => (S.active && S.active.userData.bl.mesh ? S.active : null);
  const uvs = () => { const o = obj(); if (!o) return null; const m = o.userData.bl.mesh; if (!m.uv || m.uv.length !== m.f.length) m.uv = M.genUV(m, m.uvm || 'box'); return m; };
  const P = (u) => [view.x + u[0] * view.s, view.y + (1 - u[1]) * view.s];
  function draw() {
    const r = body.getBoundingClientRect(); W = Math.max(50, Math.floor(r.width)); Hh = Math.max(50, Math.floor(r.height)); if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
    g.fillStyle = '#f0f3f9'; g.fillRect(0, 0, W, Hh); const m = uvs(); const o = obj(); const mat = o && C.matOf(o);
    g.save(); g.fillStyle = '#edf0f7'; g.fillRect(view.x, view.y, view.s, view.s); if (mat && mat.tex) { g.globalAlpha = 0.9; g.drawImage(mat.tex, view.x, view.y, view.s, view.s); g.globalAlpha = 1; } g.restore();
    g.strokeStyle = '#dee4f1'; g.lineWidth = 1; g.strokeRect(view.x, view.y, view.s, view.s); for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(view.x + (view.s * i) / 4, view.y); g.lineTo(view.x + (view.s * i) / 4, view.y + view.s); g.moveTo(view.x, view.y + (view.s * i) / 4); g.lineTo(view.x + view.s, view.y + (view.s * i) / 4); g.stroke(); }
    if (!m) { g.fillStyle = '#586893'; g.font = '11px sans-serif'; g.fillText('Select a mesh object', 10, 20); return; }
    m.uv.forEach((f, fi) => { const sel = S.mode === 'EDIT' && E.sel.f.has(fi); g.beginPath(); f.forEach((u, i) => { const p = P(u); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); if (sel) { g.fillStyle = 'rgba(255,140,0,.28)'; g.fill(); } g.strokeStyle = sel ? '#ffa000' : '#111'; g.lineWidth = 1; g.stroke(); });
    S.uvSel.forEach((k) => { const [fi, li] = k.split(':').map(Number); if (!m.uv[fi]) return; const p = P(m.uv[fi][li]); g.fillStyle = '#ffa000'; g.fillRect(p[0] - 2.5, p[1] - 2.5, 5, 5); });
  }
  const dirty = (fn) => { const m = uvs(); if (!m) return; C.pushUndo('UV'); fn(m); m.uvEdited = true; C.rebuildGeo(obj()); draw(); };
  const center = (m) => { let sx = 0, sy = 0, n = 0; S.uvSel.forEach((k) => { const [fi, li] = k.split(':').map(Number); sx += m.uv[fi][li][0]; sy += m.uv[fi][li][1]; n++; }); return n ? [sx / n, sy / n] : [0.5, 0.5]; };
  const tf = (fn) => dirty((m) => { const c = center(m); S.uvSel.forEach((k) => { const [fi, li] = k.split(':').map(Number); const u = m.uv[fi][li]; const [a, b] = fn(u[0] - c[0], u[1] - c[1]); u[0] = c[0] + a; u[1] = c[1] + b; }); });
  const ptrs = new Map();
  body.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); const r = body.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; body.setPointerCapture(e.pointerId);
    if (ptrs.size === 2) { const p = [...ptrs.values()]; drag = { t: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: view.s }; return; }
    drag = { t: tool === 'grab' && S.uvSel.size ? 'grab' : 'sel', x, y, x0: x, y0: y, moved: false, undo: false };
  });
  body.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!drag) return; const r = body.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
    if (drag.t === 'pinch' && ptrs.size >= 2) { const p = [...ptrs.values()]; view.s = Math.max(40, Math.min(2000, (drag.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / drag.d)); draw(); return; }
    if (Math.hypot(x - drag.x0, y - drag.y0) > 5) drag.moved = true;
    if (drag.t === 'grab' && drag.moved) { const m = uvs(); if (!drag.undo) { C.pushUndo('UV Move'); drag.undo = true; } const dx = (x - drag.x) / view.s, dy = -(y - drag.y) / view.s; S.uvSel.forEach((k) => { const [fi, li] = k.split(':').map(Number); m.uv[fi][li][0] += dx; m.uv[fi][li][1] += dy; }); m.uvEdited = true; drag.x = x; drag.y = y; draw(); }
    else if (drag.t === 'sel' && drag.moved && tool === 'pan') { view.x += x - drag.x; view.y += y - drag.y; drag.x = x; drag.y = y; draw(); }
    else if (drag.t === 'sel' && drag.moved && tool === 'select') { draw(); g.strokeStyle = '#fff'; g.setLineDash([4, 3]); g.strokeRect(drag.x0, drag.y0, x - drag.x0, y - drag.y0); g.setLineDash([]); drag.bx = x; drag.by = y; }
  });
  const end = (e) => {
    ptrs.delete(e.pointerId); if (!drag) return; const d = drag; if (ptrs.size) return; drag = null; const m = uvs(); if (!m) return;
    if (d.t === 'grab') { if (d.undo) { C.rebuildGeo(obj()); } draw(); return; }
    if (d.t !== 'sel') return; const x0 = Math.min(d.x0, d.bx ?? d.x0), x1 = Math.max(d.x0, d.bx ?? d.x0), y0 = Math.min(d.y0, d.by ?? d.y0), y1 = Math.max(d.y0, d.by ?? d.y0);
    if (!d.moved) { let best = null, bd = 16; m.uv.forEach((f, fi) => f.forEach((u, li) => { const p = P(u); const dd = Math.hypot(p[0] - d.x0, p[1] - d.y0); if (dd < bd) { bd = dd; best = fi + ':' + li; } })); if (S.selOp === 'set') S.uvSel.clear(); if (best) S.uvSel.add(best); }
    else if (tool === 'select') { if (S.selOp === 'set') S.uvSel.clear(); m.uv.forEach((f, fi) => f.forEach((u, li) => { const p = P(u); if (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1) S.uvSel.add(fi + ':' + li); })); }
    draw();
  };
  body.addEventListener('pointerup', end); body.addEventListener('pointercancel', end);
  const tools = h('div', { class: 'seg' }); const tb = {}; [['select', 'select', 'Select Box'], ['grab', 'move', 'Move'], ['pan', 'hand', 'Pan View']].forEach(([k, i, t]) => { tb[k] = ibtn(i, t, () => { tool = k; Object.values(tb).forEach((b) => b.setOn(false)); tb[k].setOn(true); }, k === tool); tools.append(tb[k]); });
  const uvm = h('div', { class: 'hm', onclick: () => popup(uvm, [['box', 'Smart UV Project'], ['box', 'Cube Projection'], ['cyl', 'Cylinder Projection'], ['sphere', 'Sphere Projection'], ['planar', 'Reset (Planar)']].map(([k, l]) => ({ l, f: () => { R.hooks.unwrap(k); draw(); } }))) }, 'UV');
  const sm = h('div', { class: 'hm', onclick: () => popup(sm, [{ l: 'Select All', f: () => { const m = uvs(); if (!m) return; m.uv.forEach((f, fi) => f.forEach((_, li) => S.uvSel.add(fi + ':' + li))); draw(); } }, { l: 'Select None', f: () => { S.uvSel.clear(); draw(); } }, { l: 'Scale x1.25', f: () => tf((a, b) => [a * 1.25, b * 1.25]) }, { l: 'Scale x0.8', f: () => tf((a, b) => [a * 0.8, b * 0.8]) }, { l: 'Rotate 90\u00b0', f: () => tf((a, b) => [-b, a]) }, { l: 'Flip Horizontal', f: () => tf((a, b) => [-a, b]) }, { l: 'Flip Vertical', f: () => tf((a, b) => [a, -b]) }, { l: 'Fit Selection to 0-1', f: () => dirty((m) => { let mn = [1e9, 1e9], mx = [-1e9, -1e9]; const l = S.uvSel.size ? [...S.uvSel] : m.uv.flatMap((f, fi) => f.map((_, li) => fi + ':' + li)); l.forEach((k) => { const [fi, li] = k.split(':').map(Number); const u = m.uv[fi][li]; mn = [Math.min(mn[0], u[0]), Math.min(mn[1], u[1])]; mx = [Math.max(mx[0], u[0]), Math.max(mx[1], u[1])]; }); const w = mx[0] - mn[0] || 1, hh = mx[1] - mn[1] || 1; l.forEach((k) => { const [fi, li] = k.split(':').map(Number); const u = m.uv[fi][li]; u[0] = (u[0] - mn[0]) / w; u[1] = (u[1] - mn[1]) / hh; }); }) }]) }, 'Select');
  const off = subs(['select', 'edit', 'uv', 'scene', 'undo', 'mode'], draw); const ro = new ResizeObserver(draw); setTimeout(() => { ro.observe(body); draw(); }, 0);
  return { body, head: [tools, sm, uvm], destroy: () => { off(); ro.disconnect(); } };
}
// ================= IMAGE EDITOR =================
export function imageEditor() {
  const cv = h('canvas', { class: 'imgc' }); const g = cv.getContext('2d'); const body = h('div', { class: 'uvb' }, cv); const view = { x: 10, y: 10, s: 0, auto: true }; let src = 'render'; const ptr = new Map(); let drag = null;
  const img = () => (src === 'render' ? R.lastRender : S.active && C.matOf(S.active) ? C.matOf(S.active).tex : null);
  function draw() {
    const r = body.getBoundingClientRect(); const W = Math.max(50, Math.floor(r.width)), Hh = Math.max(50, Math.floor(r.height)); if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
    g.fillStyle = '#f3f5fa'; g.fillRect(0, 0, W, Hh); const im = img(); if (!im) { g.fillStyle = '#586893'; g.font = '11px sans-serif'; g.fillText(src === 'render' ? 'No render yet. Use Render > Render Image.' : 'No paint texture on this material.', 10, 20); return; }
    if (view.auto) { view.s = Math.min((W - 20) / im.width, (Hh - 20) / im.height); view.x = (W - im.width * view.s) / 2; view.y = (Hh - im.height * view.s) / 2; }
    g.imageSmoothingEnabled = view.s < 2; g.drawImage(im, view.x, view.y, im.width * view.s, im.height * view.s); g.strokeStyle = '#000'; g.strokeRect(view.x, view.y, im.width * view.s, im.height * view.s);
  }
  body.addEventListener('pointerdown', (e) => { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); body.setPointerCapture(e.pointerId); const p = [...ptr.values()]; drag = p.length === 2 ? { t: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: view.s } : { t: 'pan', x: e.clientX, y: e.clientY }; });
  body.addEventListener('pointermove', (e) => { if (ptr.has(e.pointerId)) ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (!drag) return; view.auto = false; if (drag.t === 'pan' && ptr.size === 1) { view.x += e.clientX - drag.x; view.y += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; } else if (drag.t === 'pinch' && ptr.size >= 2) { const p = [...ptr.values()]; view.s = Math.max(0.05, (drag.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / drag.d); } draw(); });
  const e2 = (e) => { ptr.delete(e.pointerId); if (!ptr.size) drag = null; }; body.addEventListener('pointerup', e2); body.addEventListener('pointercancel', e2);
  const head = [dropdown('render', [{ v: 'render', l: 'Render Result' }, { v: 'tex', l: 'Paint Texture' }], (v) => { src = v; view.auto = true; draw(); }), btn('Fit', () => { view.auto = true; draw(); }), btn('Save As', () => { const im = img(); if (im) R.hooks.saveCanvas(im, 'image.' + (S.render.fmt === 'JPEG' ? 'jpg' : 'png')); else toast('Nothing to save'); }, { i: 'save' })];
  const off = [bus.on('render', draw), bus.on('prop', draw)]; const ro = new ResizeObserver(draw); setTimeout(() => { ro.observe(body); draw(); }, 0);
  return { body, head, destroy: () => { off.forEach((f) => f()); ro.disconnect(); } };
}
// ================= TEXT EDITOR + CONSOLE =================
const SAMPLE = '# Mini Python (bpy subset). Press Run Script.\nimport bpy\nfor i in range(5):\n    bpy.ops.mesh.primitive_cube_add(size=1, location=(i*2, 0, 0))\n';
export function textEditor() {
  const ta = h('textarea', { class: 'code', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' }); ta.value = localStorage.getItem('bm_script') || SAMPLE; ta.addEventListener('input', () => localStorage.setItem('bm_script', ta.value));
  ta.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('    ', s, ta.selectionEnd, 'end'); } });
  const head = [btn('New', () => { ta.value = ''; localStorage.setItem('bm_script', ''); }, { i: 'newfile' }), btn('Run Script', () => { const ok = runScript(ta.value, (t) => { R.hooks.consolePrint && R.hooks.consolePrint(t); }); toast(ok ? 'Script finished' : 'Script error: see Console'); updatePivot(); }, { pri: true, i: 'play' })];
  return { body: h('div', { class: 'uvb' }, ta), head, destroy() {} };
}
const clog = []; let cwire = null;
R.hooks.consolePrint = (t) => { clog.push(t); if (clog.length > 200) clog.shift(); cwire && cwire(); };
export function consoleEditor() {
  const out = h('div', { class: 'conout' }); const inp = h('input', { class: 'conin', placeholder: 'bpy.ops.mesh.primitive_cube_add()', spellcheck: 'false', autocapitalize: 'off' }); const hist = []; let hi = 0;
  const body = h('div', { class: 'con' }, out, h('div', { class: 'conrow' }, h('span', { class: 'prompt' }, '>>>'), inp));
  const paint = () => { out.innerHTML = ''; clog.forEach((t) => out.append(h('div', { class: t.startsWith('>>>') ? 'cin' : t.startsWith('Error') ? 'cerr' : 'cout' }, t))); out.scrollTop = out.scrollHeight; }; cwire = paint;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const v = inp.value; if (!v.trim()) return; hist.push(v); hi = hist.length; clog.push('>>> ' + v); runScript(v, (t) => clog.push(t)); inp.value = ''; paint(); updatePivot(); } else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); inp.value = hist[hi] || ''; } else if (e.key === 'ArrowDown') { hi = Math.min(hist.length, hi + 1); inp.value = hist[hi] || ''; } });
  if (!clog.length) clog.push('Python-style console (bpy subset). Try: bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0,0,2))'); paint();
  return { body, head: [btn('Clear', () => { clog.length = 0; paint(); })], destroy: () => { cwire = null; } };
}
