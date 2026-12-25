import * as THREE from 'three';
import * as M from './mesh.js';
import * as C from './core.js';
import { S, E, bus, R, CFG, saveCfg } from './core.js';
import { h, icon, popup, dropdown, num, check, btn, ibtn, toast, modal, ask } from './ui.js';
import { logo } from './icons.js';
import { vp, root as vpRoot, header as vpHeader, initViewport, applyControl, setTool, OBJ, renderToCanvas, snapshotViewport, setMode, setShading, updatePivot, frameSelected, buildHeader, buildToolbar } from './viewport.js';
import { outliner, properties, timeline, uvEditor, imageEditor, textEditor, consoleEditor } from './editors.js';
import { nodeEditor } from './nodes.js';
import { evalComp } from './ndefs.js';
import './edit.js';
import { applyTheme, openSettings } from './settings.js';
import { setJoint } from './rig.js';
import { App } from '@capacitor/app';
import * as P from './projects.js';
import { buildFiles, FORMATS } from './export.js';
import { saveFile, storageGranted, requestStorage } from './device.js';
import { openMcpDialog, mcpBoot, execTool } from './mcp.js';
import TUT from './tutorial_steps.json';

// ---------- Platform ----------
let Cap = null;
const native = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
async function plug() {
  if (Cap || !native()) return Cap;
  try { const [so, fs, sh, sb] = await Promise.all([import('@capacitor/screen-orientation'), import('@capacitor/filesystem'), import('@capacitor/share'), import('@capacitor/status-bar')]); Cap = { so: so.ScreenOrientation, fs: fs.Filesystem, Directory: fs.Directory, share: sh.Share, sb: sb.StatusBar }; } catch (e) { Cap = null; }
  return Cap;
}
export async function lockLandscape(on) {
  try { const p = await plug(); if (p) { if (on) await p.so.lock({ orientation: 'landscape' }); else await p.so.unlock(); try { p.sb && p.sb.hide(); } catch (e) { /* abaikan */ } } else if (screen.orientation && screen.orientation.lock) { on ? await screen.orientation.lock('landscape') : screen.orientation.unlock(); } } catch (e) { /* tidak didukung */ }
}
async function saveBlob(blob, name) {
  try { toast('Tersimpan: ' + (await saveFile(name, blob, blob.type)), 4000); } catch (e) { toast('Gagal menyimpan'); }
}
R.hooks.saveCanvas = (cv, name) => cv.toBlob((b) => saveBlob(b, name), name.endsWith('jpg') ? 'image/jpeg' : 'image/png', 0.92);
// ---------- Project & autosave ----------
let cur = null, openData = null, dirty = false, saving = null;
const inEditor = () => !!document.getElementById('editor');
R.hooks.changed = () => { dirty = true; };
['xform', 'edit', 'nodes', 'keys', 'prop', 'scene', 'uv'].forEach((e) => bus.on(e, () => { dirty = true; }));
async function flush(force) {
  if (!cur || !inEditor() || (!dirty && !force)) return;
  if (saving) await saving; dirty = false;
  const data = C.serializeScene(true); let thumb = ''; try { thumb = snapshotViewport(220).toDataURL('image/jpeg', 0.6); } catch (e) { /* tanpa gambar */ }
  saving = P.save(cur.id, cur.name, data, thumb).catch(() => { dirty = true; toast('Gagal menyimpan otomatis'); }); await saving; saving = null;
}
setInterval(() => flush(false), 2000);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); }); window.addEventListener('pagehide', () => flush(true));
async function openProject(id, name) {
  const d = await P.load(id); if (!d) { toast('Project tidak bisa dibuka'); return; }
  if (S.mode !== 'OBJECT') setMode('OBJECT'); C.loadScene(d); S.name = name; cur = { id, name }; openData = d; dirty = false; await enterEditor();
}
async function createProject(kind, label) {
  if (S.mode !== 'OBJECT') setMode('OBJECT'); C.newScene(kind); const name = await P.uniqueProjectName(label); S.name = name; cur = { id: P.newId(), name }; openData = null; S.workspace = kind === 'sculpt' ? 'Sculpting' : 'Layout'; await enterEditor(S.workspace); dirty = true; setTimeout(() => flush(true), 600);
}
function renameCurrent() { ask('Nama project', S.name, (v) => { v = v.trim(); if (!v) return; S.name = v; if (cur) { cur.name = v; dirty = true; bus.emit('select'); } }); }
// ---------- Simpan / ekspor ----------
async function doExport(id) {
  try {
    if (S.mode === 'EDIT') setMode('OBJECT');
    const files = await buildFiles(id, S.name); const paths = []; for (const f of files) paths.push(await saveFile(f.name, f.data, f.mime));
    toast('Tersimpan: ' + paths.join(', '), 5000);
  } catch (e) { toast(e && e.message ? e.message : 'Gagal menyimpan', 4500); }
}
async function saveDialog() {
  if (!(await storageGranted())) { askStorage(() => saveDialog()); return; }
  let close; const body = h('div', { class: 'fmts' }, FORMATS.map((f) => h('div', { class: 'fmt', onclick: () => { close(); flush(true); doExport(f.id); } }, h('b', {}, f.ext), h('div', {}, h('div', {}, f.label), h('div', { class: 'hint' }, f.note)))));
  close = modal('Simpan sebagai', body, [{ l: 'Batal' }]);
}
function askStorage(then) {
  modal('Izinkan penyimpanan', h('div', { class: 'guide' }, h('p', {}, 'BlenBonz perlu akses penyimpanan untuk menyimpan dan membuka file di HP kamu (folder Download/BlenBonz).')), [{ l: 'Nanti' }, { l: 'Izinkan', pri: true, f: async () => { await requestStorage(); if (then) setTimeout(then, 800); } }]);
}
function openFile() {
  const i = h('input', { type: 'file' });
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return; const t = await f.text(); const base = f.name.replace(/\.\w+$/, '');
    try {
      if (/\.obj$/i.test(f.name)) { if (!inEditor()) await createProject('vfx', base); importOBJ(t, base); }
      else { const d = JSON.parse(t); if (!Array.isArray(d.objs)) throw new Error('bad'); const id = P.newId(); const name = await P.uniqueProjectName(base); await P.save(id, name, d, ''); if (inEditor()) await flush(true); await openProject(id, name); }
    } catch (e) { toast('File tidak bisa dibuka (.bbz atau .obj)'); }
  };
  i.click();
}
function importOBJ(txt, name) {
  const v = [], faces = [];
  txt.split('\n').forEach((l) => { const p = l.trim().split(/\s+/); if (p[0] === 'v') v.push([+p[1], -p[3], +p[2]]); else if (p[0] === 'f') faces.push(p.slice(1).map((s) => { const i = +s.split('/')[0]; return i < 0 ? v.length + i : i - 1; })); });
  if (!v.length) { toast('OBJ has no vertices'); return; } const m = M.newMesh(); m.v = v; m.f = faces.filter((f) => f.length >= 3); C.pushUndo('Import OBJ'); const o = C.makeMeshObj(m, name || 'Imported', new THREE.Vector3()); C.addToScene(o); frameSelected(); toast('Imported ' + m.f.length + ' faces');
}
// ---------- Keluar ----------
function confirmExit() {
  if (document.querySelector('.exitq')) return;
  const back = h('div', { class: 'modal-back exitq' }); const close = () => back.remove();
  back.append(h('div', { class: 'modal' }, h('div', { class: 'mt' }, 'Keluar dari ruang edit?'), h('div', { class: 'hint' }, '"' + S.name + '"'),
    h('div', { class: 'btn pri', onclick: async () => { close(); await flush(true); goHome(); } }, 'Simpan & keluar'),
    h('div', { class: 'btn', onclick: async () => { close(); dirty = false; if (saving) await saving; if (openData) await P.save(cur.id, cur.name, openData, ''); else await P.remove(cur.id); goHome(); } }, 'Keluar tanpa simpan'),
    h('div', { class: 'btn', onclick: close }, 'Batal')));
  document.body.append(back);
}
function onBack() {
  const layers = document.querySelectorAll('.menu-back,.modal-back,.mcpd-back,.rview,.tutv'); if (layers.length) { layers[layers.length - 1].remove(); return; }
  if (inEditor()) confirmExit(); else modal('Tutup BlenBonz?', h('div', { class: 'hint' }, 'Project kamu sudah tersimpan.'), [{ l: 'Batal' }, { l: 'Tutup', pri: true, f: () => App.exitApp() }]);
}
if (native()) App.addListener('backButton', onBack);
// ---------- Render ----------
let rendering = false;
async function renderImage() {
  if (!S.sceneCam) { toast('No scene camera. Add > Camera'); return; } if (rendering) return; rendering = true; toast('Rendering...', 6000); await new Promise((r) => setTimeout(r, 60));
  let w = Math.round((S.render.resX * S.render.pct) / 100), hh = Math.round((S.render.resY * S.render.pct) / 100); const mx = CFG.quality === 'low' ? 1920 : 3072; const k = Math.min(1, mx / Math.max(w, hh)); w = Math.max(16, Math.round(w * k)); hh = Math.max(16, Math.round(hh * k));
  const ss = S.render.samples >= 128 && w * hh < 2500000 ? 2 : 1; let cv = renderToCanvas(w * ss, hh * ss);
  if (cv) { const out = document.createElement('canvas'); out.width = w; out.height = hh; const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; if (S.useComp) { const f = evalComp(S.comp || { nodes: [], links: [] }); if (f) g.filter = f; } g.drawImage(cv, 0, 0, w, hh); g.filter = 'none';
    if (S.render.bloom || S.render.ao) { g.globalCompositeOperation = 'multiply'; const gr = g.createRadialGradient(w / 2, hh / 2, Math.min(w, hh) * 0.35, w / 2, hh / 2, Math.max(w, hh) * 0.75); gr.addColorStop(0, '#fff'); gr.addColorStop(1, S.render.ao ? '#c8c8c8' : '#fff'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); g.globalCompositeOperation = 'source-over'; }
    R.lastRender = out; bus.emit('render'); showRender(out); }
  rendering = false;
}
function showRender(cv) {
  const back = h('div', { class: 'rview' }); const show = h('canvas', {}); show.width = cv.width; show.height = cv.height; show.getContext('2d').drawImage(cv, 0, 0);
  back.append(h('div', { class: 'rbar' }, h('span', {}, `Render Result  ${cv.width}x${cv.height}`), h('div', { class: 'sp' }), btn('Save', () => R.hooks.saveCanvas(cv, 'render.' + (S.render.fmt === 'JPEG' ? 'jpg' : 'png')), { i: 'save' }), btn('Close', () => back.remove(), { i: 'close' })), h('div', { class: 'rbody' }, show)); document.body.append(back);
}
async function renderAnimation() {
  if (!S.sceneCam) { toast('No scene camera'); return; } if (typeof MediaRecorder === 'undefined') { toast('Video recording not supported here'); return; }
  const w = Math.min(1280, Math.round((S.render.resX * S.render.pct) / 100) & ~1), hh = Math.min(720, Math.round((S.render.resY * S.render.pct) / 100) & ~1); const cvo = document.createElement('canvas'); cvo.width = w; cvo.height = hh; const g = cvo.getContext('2d');
  const st = cvo.captureStream(S.fps); const mime = ['video/webm;codecs=vp9', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)); const rec = new MediaRecorder(st, { mimeType: mime }); const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; }); rec.start(); const f0 = S.frame; const prog = h('div', { class: 'toast on' }, ''); document.body.append(prog);
  for (let f = S.fs; f <= S.fe; f++) { C.setFrame(f); prog.textContent = `Rendering frame ${f}/${S.fe}`; const c = renderToCanvas(w, hh); if (c) g.drawImage(c, 0, 0); await new Promise((r) => setTimeout(r, 1000 / S.fps)); }
  rec.stop(); await done; prog.remove(); C.setFrame(f0); saveBlob(new Blob(chunks, { type: 'video/webm' }), S.name + '.webm');
}
// ---------- Workspaces & area ----------
const AREA = {
  VIEW3D: { l: '3D Viewport', i: 'view3d' }, OUTLINER: { l: 'Outliner', i: 'outliner', make: outliner }, PROPERTIES: { l: 'Properties', i: 'props', make: properties }, TIMELINE: { l: 'Timeline', i: 'timeline', make: () => timeline('tl') },
  DOPESHEET: { l: 'Dope Sheet', i: 'dopesheet', make: () => timeline('ds') }, UV: { l: 'UV Editor', i: 'uv', make: uvEditor }, IMAGE: { l: 'Image Editor', i: 'image', make: imageEditor }, SHADER: { l: 'Shader Editor', i: 'shader', make: () => nodeEditor('shader') },
  COMPOSITOR: { l: 'Compositor', i: 'compositor', make: () => nodeEditor('comp') }, GEONODES: { l: 'Geometry Node Editor', i: 'geonodes', make: () => nodeEditor('geo') }, TEXT: { l: 'Text Editor', i: 'text', make: textEditor }, CONSOLE: { l: 'Python Console', i: 'console', make: consoleEditor }
};
const A = (k) => ({ t: 'a', k }); const Sp = (d, r, a, b) => ({ t: 's', d, r, a, b });
const side = () => Sp('v', 0.38, A('OUTLINER'), A('PROPERTIES'));
const WS = {
  Layout: () => Sp('v', 0.78, Sp('h', 0.8, A('VIEW3D'), side()), A('TIMELINE')), Modeling: () => Sp('h', 0.8, A('VIEW3D'), side()), Sculpting: () => Sp('h', 0.8, A('VIEW3D'), side()),
  'UV Editing': () => Sp('h', 0.78, Sp('h', 0.5, A('UV'), A('VIEW3D')), side()), 'Texture Paint': () => Sp('h', 0.8, A('VIEW3D'), Sp('v', 0.5, A('IMAGE'), A('PROPERTIES'))),
  Shading: () => Sp('v', 0.52, Sp('h', 0.78, A('VIEW3D'), side()), A('SHADER')), Animation: () => Sp('v', 0.7, Sp('h', 0.8, A('VIEW3D'), side()), A('DOPESHEET')), Rendering: () => Sp('h', 0.72, A('IMAGE'), side()),
  Compositing: () => Sp('v', 0.6, A('COMPOSITOR'), Sp('h', 0.7, A('VIEW3D'), side())), 'Geometry Nodes': () => Sp('v', 0.52, Sp('h', 0.78, A('VIEW3D'), side()), A('GEONODES')), Scripting: () => Sp('h', 0.55, Sp('v', 0.6, A('VIEW3D'), A('CONSOLE')), Sp('v', 0.7, A('TEXT'), A('PROPERTIES')))
};
const WSMODE = { Modeling: 'EDIT', Sculpting: 'SCULPT', 'Texture Paint': 'PAINT' };
const trees = {}; let instances = [];
function disposeAll() { instances.forEach((i) => { try { i.destroy && i.destroy(); } catch (e) { /* abaikan */ } }); instances = []; }
let wsHost;
function buildNode(n, parent) {
  if (n.t === 'a') return buildArea(n);
  const el = h('div', { class: 'split ' + (n.d === 'h' ? 'sh' : 'sv') }); const a = buildNode(n.a), b = buildNode(n.b); a.style.flex = `${n.r} 1 0`; b.style.flex = `${1 - n.r} 1 0`;
  const bar = h('div', { class: 'splitter' }); let drag = null;
  bar.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; bar.setPointerCapture(e.pointerId); e.stopPropagation(); });
  bar.addEventListener('pointermove', (e) => { if (!drag) return; const r = el.getBoundingClientRect(); n.r = Math.min(0.9, Math.max(0.1, n.d === 'h' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height)); a.style.flex = `${n.r} 1 0`; b.style.flex = `${1 - n.r} 1 0`; vp.invalidate(); });
  bar.addEventListener('pointerup', () => { drag = null; window.dispatchEvent(new Event('resize')); }); el.append(a, bar, b); return el;
}
let focusArea = null;
function setAreaType(n, k) {
  if (k === 'VIEW3D') { const other = findArea(trees[S.workspace], 'VIEW3D'); if (other && other !== n) other.k = 'OUTLINER'; }
  n.k = k; mountWorkspace(S.workspace, true);
}
function buildArea(n) {
  const el = h('div', { class: 'area' }); el.addEventListener('pointerdown', () => { focusArea = n; }, true); const head = h('div', { class: 'ahead' }); const body = h('div', { class: 'abody' }); el.append(head, body);
  const typeBtn = h('div', { class: 'btn dd atype' }, icon(AREA[n.k].i, 13), icon('chevd', 9)); typeBtn.addEventListener('click', () => popup(typeBtn, Object.keys(AREA).map((k) => ({ l: AREA[k].l, i: AREA[k].i, on: n.k === k, f: () => setAreaType(n, k) }))));
  head.append(typeBtn);
  if (n.k === 'VIEW3D') { const hw = h('div', { class: 'hscroll' }); hw.append(vpHeader); head.append(hw); body.append(vpRoot); }
  else { const inst = AREA[n.k].make(); instances.push(inst); const hw = h('div', { class: 'hscroll' }, h('div', { class: 'hdr-items' }, inst.head)); head.append(hw); body.append(inst.body); }
  return el;
}
function findArea(n, k) { if (!n) return null; if (n.t === 'a') return n.k === k ? n : null; return findArea(n.a, k) || findArea(n.b, k); }
function mountWorkspace(name, keep) {
  disposeAll(); if (!trees[name]) trees[name] = WS[name](); if (!findArea(trees[name], 'VIEW3D')) { const a = findArea(trees[name], 'OUTLINER'); if (a) a.k = 'VIEW3D'; }
  S.workspace = name; wsHost.innerHTML = ''; wsHost.append(buildNode(trees[name])); document.querySelectorAll('.wtab').forEach((t) => t.classList.toggle('on', t.dataset.w === name));
  if (!keep && WSMODE[name] && S.active && S.active.userData.bl.kind === 'MESH') setMode(WSMODE[name]); else if (!keep && !WSMODE[name] && S.mode !== 'OBJECT' && ['Layout', 'Shading', 'Animation', 'Rendering', 'Compositing', 'Geometry Nodes', 'Scripting', 'UV Editing'].includes(name)) { if (S.mode !== 'EDIT' || name !== 'UV Editing') setMode('OBJECT'); }
  buildHeader(); buildToolbar(); setTimeout(() => { window.dispatchEvent(new Event('resize')); vp.invalidate(); }, 30);
}
// ---------- Top bar ----------
function firstLeaf(n, skip) { if (!n) return null; if (n.t === 'a') return n.k === skip ? null : n; return firstLeaf(n.a, skip) || firstLeaf(n.b, skip); }
function logoMenu(a) {
  const tgt = (focusArea && findArea(trees[S.workspace], focusArea.k) ? focusArea : null) || firstLeaf(trees[S.workspace], 'VIEW3D') || findArea(trees[S.workspace], 'VIEW3D');
  const cur = tgt ? tgt.k : '';
  popup(a, [{ title: 'Switch tapped area to' }, ...Object.keys(AREA).map((k) => ({ l: AREA[k].l, i: AREA[k].i, on: cur === k, f: () => { if (tgt) setAreaType(tgt, k); } })), '-',
    { l: 'Server MCP', i: 'link', f: openMcpDialog }, { l: 'Pengaturan (UI & Control)', i: 'gear', f: settingsDialog }, { l: 'Video Tutorial', i: 'play', f: tutorial }, { l: 'Quick Guide', i: 'help', f: guide }, { l: 'Start Screen (Home)', i: 'home', f: confirmExit }, { l: 'About BlenBonz', i: 'info', f: about }]);
}
function tutorial() {
  const src = './tutorial.mp4'; const v = h('video', { controls: true, playsinline: true, preload: 'metadata', poster: './tutorial_poster.jpg', src, class: 'tutvid' }); const list = h('div', { class: 'tutlist' }); const items = [];
  const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  TUT.steps.forEach((st, i) => { const it = h('div', { class: 'tuti', onclick: () => { v.currentTime = st.t; v.play().catch(() => {}); } }, h('div', { class: 'tn' }, i + 1 > TUT.steps.length - 1 ? '\u2605' : String(i + 1)), h('div', { class: 'tt' }, h('div', { class: 'tti' }, st.title), h('div', { class: 'ttx' }, st.text)), h('div', { class: 'tm' }, fmt(st.t))); items.push(it); list.append(it); });
  v.addEventListener('timeupdate', () => { let k = 0; TUT.steps.forEach((st, i) => { if (v.currentTime >= st.t - 0.05) k = i; }); items.forEach((it, i) => it.classList.toggle('on', i === k)); const a = items[k]; if (a && !v.paused) a.scrollIntoView({ block: 'nearest' }); });
  const back = h('div', { class: 'tutv' }, h('div', { class: 'rbar' }, icon('play', 14), h('span', {}, 'Video Tutorial \u2013 step by step'), h('div', { class: 'sp' }), btn('Close', () => { v.pause(); back.remove(); }, { i: 'close' })), h('div', { class: 'tutb' }, h('div', { class: 'tutl' }, v, h('div', { class: 'hint pad' }, 'Tap a step on the right to jump straight to it.')), list));
  document.body.append(back); localStorage.setItem('bm_tut_seen', '1');
}
function fileMenu(a) {
  popup(a, [{ l: 'New', i: 'newfile', sub: [['general', 'General'], ['2d', '2D Animation'], ['sculpt', 'Sculpting'], ['vfx', 'VFX'], ['video', 'Video Editing']].map(([k, l]) => ({ l, f: async () => { await flush(true); await createProject(k, l); } })) },
    { l: 'Open...', i: 'open', f: openFile }, '-', { l: 'Save', k: 'Ctrl S', i: 'save', f: async () => { await flush(true); toast('Project tersimpan'); } }, { l: 'Simpan sebagai / Export...', i: 'output', f: saveDialog }, { l: 'Rename Project', f: renameCurrent }, '-', { l: 'Quit to Home', i: 'home', f: confirmExit }]);
}
function editMenu(a) {
  const u = C.undoInfo(); popup(a, [{ l: 'Undo', k: 'Ctrl Z', i: 'undo', dis: !u.u, f: () => { C.undo(); updatePivot(); } }, { l: 'Redo', k: 'Ctrl Shift Z', i: 'redo', dis: !u.r, f: () => { C.redo(); updatePivot(); } }, '-',
    { l: 'Rename Active Item', k: 'F2', f: () => { const o = S.active; if (o) ask('Rename', o.name, (v) => { if (v) { C.pushUndo('Rename'); o.name = v; bus.emit('scene'); } }); } }, '-', { l: 'Pengaturan...', i: 'gear', f: settingsDialog }]);
}
function renderMenu(a) { popup(a, [{ l: 'Render Image', k: 'F12', i: 'render', f: renderImage }, { l: 'Render Animation', k: 'Ctrl F12', i: 'play', f: renderAnimation }, '-', { l: 'View Render', f: () => { if (R.lastRender) showRender(R.lastRender); else toast('No render yet'); } }]); }
function windowMenu(a) { popup(a, [{ l: 'Toggle Fullscreen', f: () => { const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else d.requestFullscreen && d.requestFullscreen(); } }, { l: 'Statistics', on: S.ov.stats, f: () => { S.ov.stats = !S.ov.stats; vp.updateInfo(); } }, { l: 'Reset Workspace Layout', f: () => { delete trees[S.workspace]; mountWorkspace(S.workspace, true); } }]); }
function helpMenu(a) { popup(a, [{ l: 'Video Tutorial', i: 'play', f: tutorial }, { l: 'Quick Guide', i: 'help', f: guide }, { l: 'Server MCP (connect AI)', i: 'link', f: openMcpDialog }, { l: 'About', i: 'info', f: about }]); }
function guide() { modal('Quick Guide', h('div', { class: 'guide' }, h('p', {}, 'Navigate: drag the axis gizmo to orbit; two fingers pan/zoom; hand and magnifier buttons drag to pan and zoom.'), h('p', {}, 'Select: Select Box tool taps or drags a box. Use the header Set/Extend/Subtract/Invert buttons for multi-select.'), h('p', {}, 'Transform: pick Move / Rotate / Scale and drag the gizmo handles. Snap and Proportional Editing are in the header.'), h('p', {}, 'Edit Mode: switch from the mode menu. Extrude / Inset / Loop Cut live in the toolbar and Mesh menu.'), h('p', {}, 'Tip: a panel at the bottom-left lets you adjust the last operation.')), [{ l: 'Got it' }]); }
function about() { modal('BlenBonz', h('div', { class: 'guide' }, h('p', {}, 'A lightweight, touch-first 3D editor with a white-blue interface. Built with three.js. Version 1.0.')), [{ l: 'OK' }]); }
function prefs() {
  const body = h('div', { class: 'col' }, num({ l: 'Resolution Scale', v: CFG.ui, min: 0.8, max: 1.6, step: 0.02, slider: true, prec: 2, cb: (v) => { CFG.ui = v; applyUI(); saveCfg(); } }), h('div', { class: 'lbl' }, 'Performance'), dropdown(CFG.quality, [{ v: 'low', l: 'Low (fastest)' }, { v: 'auto', l: 'Balanced' }, { v: 'high', l: 'High quality' }], (v) => { CFG.quality = v; saveCfg(); toast('Restart the app to apply'); }), h('div', { class: 'hint' }, 'Low: 1x pixel ratio, no antialiasing, smaller shadow maps.'));
  modal('Preferences', body, [{ l: 'Close' }]);
}
const applyUI = () => { document.documentElement.style.setProperty('--ui', CFG.ui); document.documentElement.style.fontSize = 11 * CFG.ui + 'px'; };
// ---------- Editor shell ----------
let appEl, statusOff = [];
function mountEditor() {
  appEl.innerHTML = ''; const top = h('div', { class: 'topbar' }); const lg = h('div', { class: 'tlogo', title: 'Menu' }); lg.innerHTML = '<img src="./logo_mark.png" height="24" alt="" style="display:block;filter:drop-shadow(0 0 1px #fff)">'; lg.addEventListener('click', () => logoMenu(lg));
  const mk = (l, f) => { const b = h('div', { class: 'hm', onclick: () => f(b) }, l); return b; };
  const wtabs = h('div', { class: 'wtabs' }); Object.keys(WS).forEach((w) => wtabs.append(h('div', { class: 'wtab' + (w === S.workspace ? ' on' : ''), 'data-w': w, onclick: () => mountWorkspace(w) }, w)));
  top.append(lg, mk('File', fileMenu), mk('Edit', editMenu), mk('Render', renderMenu), mk('Window', windowMenu), mk('Help', helpMenu), h('div', { class: 'wsep' }), wtabs, ibtn('undo', 'Undo', () => { C.undo(); updatePivot(); }), ibtn('redo', 'Redo', () => { C.redo(); updatePivot(); }), ibtn('save', 'Simpan', saveDialog));
  wsHost = h('div', { class: 'ws' }); const status = h('div', { class: 'status' }); const upd = () => { const t = C.stats(); status.innerHTML = `<span>${S.mode === 'OBJECT' ? 'Object Mode' : S.mode === 'EDIT' ? 'Edit Mode' : S.mode === 'SCULPT' ? 'Sculpt Mode' : 'Texture Paint'}</span><span>${S.active ? S.active.name : '-'}</span><span>Verts ${t.v}</span><span>Faces ${t.f}</span><span class="r">${S.name}</span>`; };
  upd(); let uq = false; const later = () => { if (uq) return; uq = true; setTimeout(() => { uq = false; if (status.isConnected) upd(); }, 120); }; statusOff.forEach((f) => f()); statusOff = ['select', 'scene', 'mode', 'edit'].map((e) => bus.on(e, later));
  const ed = h('div', { id: 'editor' }, top, wsHost, status); appEl.append(ed);
}
export async function enterEditor(ws) {
  await lockLandscape(true); if (CFG.control === 'simple') { initEditorOnce(); mountSimple(); } else { mountEditor(); initEditorOnce(); mountWorkspace(ws || S.workspace || 'Layout'); } applyControl(); setTimeout(() => { C.selVisuals(); vp.frameAllNow && vp.frameAllNow(); }, 80);
}
let inited = false; function initEditorOnce() { if (!inited) { inited = true; initViewport(); } }
// ---------- Control Simpel ----------
function settingsDialog() {
  openSettings({ onMore: prefs, onControl: () => { if (inEditor()) { if (S.mode !== 'OBJECT') setMode('OBJECT'); disposeAll(); enterEditor(); } } });
}
const COLORS = ['#ffffff', '#c9c9c9', '#6b6b6b', '#1f1f1f', '#e5484d', '#f28a0f', '#ffd43b', '#4f9a3c', '#2b8a3e', '#22b8cf', '#2f6fed', '#1b3a8a', '#7048e8', '#e64980', '#f1c27d', '#c68642', '#8d5524', '#5c3a21'];
function pickColor() {
  if (!S.sel.size) { toast('Ketuk objek dulu'); return; }
  const grid = h('div', { class: 'sw' }, COLORS.map((c) => h('div', { style: { background: c }, onclick: () => { close(); C.pushUndo('Warna'); S.sel.forEach((o) => { if (o.userData.bl.kind !== 'MESH') return; const i = C.newMat('col_' + c.slice(1)); const b = S.mats[i].nodes.find((n) => n.t === 'BSDF'); b.v.base = c; C.syncMat(S.mats[i]); o.userData.bl.mat = i; o.userData.bl.color = c; }); C.applyShadingAll(); bus.emit('prop'); } })));
  const close = modal('Pilih warna', grid, [{ l: 'Batal' }]);
}
function pickJoint(anchor) {
  const child = S.active; if (!child || !S.sel.has(child)) { toast('Ketuk bagian yang mau digerakkan (mis. kaki)'); return; }
  popup(anchor, [{ title: 'Sambungkan ' + child.name + ' ke:' }, ...C.allObjs().filter((o) => o !== child && o.userData.bl.kind === 'MESH').map((o) => ({ l: o.name, f: () => { C.pushUndo('Sendi'); try { setJoint(child, o); toast('Sendi dibuat. Putar ' + o.name + ', ' + child.name + ' ikut.'); } catch (e) { toast('Tidak bisa: sendi akan berputar balik'); } updatePivot(); } }))]);
}
function mountSimple() {
  appEl.innerHTML = ''; statusOff.forEach((f) => f());
  const sb = (i, label, f) => { const b = h('div', { class: 'sb', onclick: () => f(b) }, icon(i, 20), h('span', {}, label)); return b; };
  const tools = { select: sb('select', 'Pilih', () => tool('select')), move: sb('move', 'Geser', () => tool('move')), rotate: sb('rotate', 'Putar', () => tool('rotate')), scale: sb('scale', 'Ukuran', () => tool('scale')) };
  const mark = () => Object.entries(tools).forEach(([k, b]) => b.classList.toggle('on', S.tool === k)); const tool = (t) => { setTool(t); mark(); };
  const add = (b) => popup(b, [['cube', 'Kubus'], ['uvsphere', 'Bola'], ['cylinder', 'Tabung'], ['cone', 'Kerucut'], ['torus', 'Donat'], ['plane', 'Bidang'], ['monkey', 'Kepala monyet']].map(([k, l]) => ({ l, f: () => { R.hooks.addPrim(k); tool('move'); } })));
  const play = sb('play', 'Animasi', () => { S.playing = !S.playing; play.classList.toggle('on', S.playing); });
  const nm = h('div', { class: 'nm' }, S.name);
  const top = h('div', { class: 'stop' }, sb('chevl', 'Keluar', confirmExit), nm, sb('undo', 'Undo', () => { C.undo(); updatePivot(); }), sb('redo', 'Redo', () => { C.redo(); updatePivot(); }), sb('link', 'AI', openMcpDialog), sb('save', 'Simpan', saveDialog), sb('gear', 'Atur', settingsDialog));
  const main = h('div', { class: 'smain' }, vpRoot);
  const bar = h('div', { class: 'sbar' }, tools.select, tools.move, tools.rotate, tools.scale, sb('plus', 'Tambah', add), sb('paint', 'Warna', pickColor), sb('copy', 'Salin', () => { OBJ.dup(); tool('move'); }), sb('trash', 'Hapus', OBJ.del), sb('parent', 'Sendi', pickJoint), sb('key', 'Rekam', () => { if (!S.sel.size) { toast('Ketuk objek dulu'); return; } OBJ.key(); }), sb('nextkey', '+10 frame', () => { C.setFrame(S.frame >= 41 ? 1 : S.frame + 10); toast('Frame ' + S.frame); updatePivot(); }), play);
  appEl.append(h('div', { id: 'editor', class: 'simple' }, top, main, bar)); setTool('select'); mark(); setTimeout(() => vp.invalidate(), 50);
}
async function goHome() { await lockLandscape(false); disposeAll(); appEl.innerHTML = ''; home(); }
// ---------- Home ----------
function home() {
  const tpl = [['general', 'General', 'cube'], ['2d', '2D Animation', 'annotate'], ['sculpt', 'Sculpting', 'sculpt'], ['vfx', 'VFX', 'sun'], ['video', 'Video Editing', 'timeline']];
  const lg = h('div', { class: 'hlogo' }); lg.innerHTML = '<img src="./logo.png" height="72" alt="BlenBonz" style="display:block">';
  const grid = h('div', { class: 'projs' }, h('div', { class: 'hint' }, 'Memuat project...'));
  const fill = async () => {
    const all = await P.list(); grid.innerHTML = '';
    if (!all.length) { grid.append(h('div', { class: 'hint' }, 'Belum ada project. Pilih template di atas.')); return; }
    all.forEach((r) => {
      const img = r.thumb ? h('img', { src: r.thumb, alt: '' }) : h('div', { class: 'noimg' }, icon('cube', 28));
      const more = h('div', { class: 'ib pm', onclick: (e) => { e.stopPropagation(); popup(more, [{ l: 'Ganti nama', f: () => ask('Nama project', r.name, async (v) => { if (v.trim()) { await P.rename(r.id, v.trim()); fill(); } }) }, { l: 'Duplikat', i: 'copy', f: async () => { await P.duplicate(r.id); fill(); } }, { l: 'Hapus', i: 'trash', f: () => modal('Hapus project?', h('div', { class: 'hint' }, r.name), [{ l: 'Batal' }, { l: 'Hapus', pri: true, f: async () => { await P.remove(r.id); fill(); } }]) }]); } }, icon('more', 14));
      grid.append(h('div', { class: 'proj', onclick: () => openProject(r.id, r.name) }, img, h('div', { class: 'pinfo' }, h('div', { class: 'pn' }, r.name), h('div', { class: 'hint' }, new Date(r.updated).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))), more));
    });
  };
  const page = h('div', { class: 'home' }, h('div', { class: 'hcard' }, h('div', { class: 'hhead' }, lg, h('div', {}, h('div', { class: 'ht' }, 'BlenBonz'), h('div', { class: 'hs' }, 'Lightweight 3D creation suite'))),
    h('div', { class: 'hbtns' }, btn('Video Tutorial', tutorial, { i: 'play', pri: true }), btn('Buka File', openFile, { i: 'open' }), btn('Server MCP', openMcpDialog, { i: 'link' }), btn('Pengaturan', settingsDialog, { i: 'gear' })),
    h('div', { class: 'hsec' }, 'Project Baru'), h('div', { class: 'tpls' }, tpl.map(([k, l, i]) => h('div', { class: 'tpl', onclick: () => createProject(k, l) }, h('div', { class: 'timg' }, icon(i, 26)), h('div', { class: 'tl' }, l)))),
    h('div', { class: 'hsec' }, 'Project Saya'), grid));
  appEl.append(page); fill();
}
async function migrateOld() {
  try { const d = localStorage.getItem('bm_session'); if (d && !(await P.list()).length) await P.save(P.newId(), 'Project lama', JSON.parse(d), ''); localStorage.removeItem('bm_session'); Object.keys(localStorage).filter((k) => k.startsWith('bm_f_')).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* abaikan */ }
}
export function boot(el) {
  applyTheme();
  if (!native()) window.__bb = { mcp: execTool, S, C, P, buildFiles };
  appEl = el; applyUI(); document.addEventListener('contextmenu', (e) => e.preventDefault());
  R.hooks.consolePrint = R.hooks.consolePrint || (() => {});
  C.newScene('general'); migrateOld().then(() => { home(); }); mcpBoot();
  setTimeout(async () => { if (!(await storageGranted())) askStorage(); }, 2600);
  if (!localStorage.getItem('bm_tut_seen')) setTimeout(() => modal('Welcome to BlenBonz', h('div', { class: 'guide' }, h('p', {}, 'Watch the short step-by-step video tutorial first? (about 1.5 minutes)')), [{ l: 'Later', f: () => localStorage.setItem('bm_tut_seen', '1') }, { l: 'Watch Tutorial', pri: true, f: tutorial }]), 1400);
  const spl = document.getElementById('splash'); if (spl) { setTimeout(() => { spl.classList.add('off'); setTimeout(() => spl.remove(), 500); }, 700); }
}
