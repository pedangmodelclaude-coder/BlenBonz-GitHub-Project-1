import * as THREE from 'three';
import { Capacitor, registerPlugin } from '@capacitor/core';
import * as C from './core.js';
import * as M from './mesh.js';
import { S, bus, R } from './core.js';
import TOOLS from '../mcp-server/tools.json';
import { RELAY_URL } from './relay.config.js';
import { tube, lathe, editMesh } from './modeling.js';
import { setJoint, animate } from './rig.js';
import { setMode, setShading, setView, setIso, frameAll, frameSelected, renderToCanvas, snapshotViewport, updatePivot } from './viewport.js';
import { runScript, mkPrim, PRIM_KEYS } from './script.js';
import { h, icon, btn, toast, text as textField } from './ui.js';

const KEY = 'bm_mcp';
const DEFAULT_RELAY = ((import.meta.env && import.meta.env.VITE_MCP_RELAY) || RELAY_URL || '').trim().replace(/\/+$/, '');
const rnd = () => { const a = new Uint8Array(16); (crypto || window.crypto).getRandomValues(a); return [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
const cfg = Object.assign({ relay: '', token: '', on: true, ver: 0 }, load());
if (cfg.ver !== 2) { cfg.ver = 2; cfg.on = true; }
if (!cfg.token) cfg.token = rnd();
if (DEFAULT_RELAY && (!cfg.relay || cfg.relay === cfg.auto)) { cfg.relay = DEFAULT_RELAY; cfg.auto = DEFAULT_RELAY; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* abaikan */ } };
save();
export const normRelay = (v) => { v = String(v || '').trim().replace(/\s+/g, ''); if (!v) return ''; v = v.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://'); if (!/^https?:\/\//i.test(v)) v = 'https://' + v; return v.replace(/\/(mcp|app|health|status)(\/.*)?$/i, '').replace(/\/+$/, ''); };
const Tunnel = Capacitor.isNativePlatform() ? registerPlugin('McpTunnel') : null;
export const deviceMode = () => !!Tunnel && Capacitor.isPluginAvailable('McpTunnel');
let devUrl = '';
export const mcpUrl = () => (deviceMode() ? (devUrl ? devUrl + '/mcp/' + cfg.token : '') : cfg.relay ? cfg.relay + '/mcp/' + cfg.token : '');
// ---------- Status ----------
export const MCP = { state: cfg.on ? 'connecting' : 'off', tries: 0, log: [], detail: '', verified: false, checks: [], fails: 0 };
const setState = (s, d = '') => { MCP.state = s; MCP.detail = d; bus.emit('mcp'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws = null, timer = null, hb = null, openTimer = null, gen = 0;
const wsUrl = () => cfg.relay.replace(/^http/i, 'ws') + '/app/' + cfg.token;
// Cek relay dengan fetch sungguhan (BUKAN navigator.onLine yang sering salah di Android WebView)
async function probe(maxMs = 65000) {
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < maxMs) {
    n++; const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), Math.min(25000, maxMs)); 
    try { const r = await fetch(cfg.relay + '/health?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal }); clearTimeout(to); if (r.ok) return { ok: true, ms: Date.now() - t0 }; } catch (e) { clearTimeout(to); }
    await sleep(Math.min(4000, 700 * n));
  }
  return { ok: false };
}
function cleanup() { clearInterval(hb); clearTimeout(openTimer); if (ws) { ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch (e) { /* abaikan */ } ws = null; } }
async function connect() {
  if (!cfg.on || !cfg.relay) return; const my = ++gen; cleanup(); clearTimeout(timer);
  setState(MCP.tries > 0 ? 'retry' : 'connecting', 'attempt ' + (MCP.tries + 1));
  if (MCP.tries >= 2) { setState('waking', 'Waking up the relay (free hosts can take up to a minute)'); const p = await probe(70000); if (my !== gen || !cfg.on) return; if (!p.ok) { setState('unreachable', 'Relay did not answer. Check the address. Retrying automatically.'); return schedule(); } }
  try { ws = new WebSocket(wsUrl()); } catch (e) { return schedule(); }
  openTimer = setTimeout(() => { if (ws && ws.readyState !== 1) { try { ws.close(); } catch (e) { /* abaikan */ } } }, 25000);
  ws.onopen = () => { if (my !== gen) return; clearTimeout(openTimer); MCP.tries = 0; setState('online', ''); ws.send(JSON.stringify({ t: 'hello', v: 1, tools: TOOLS.length })); clearInterval(hb); hb = setInterval(() => { if (ws && ws.readyState === 1) ws.send('{"t":"ping"}'); }, 20000); };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t === 'call') runCall(m); };
  ws.onclose = () => { if (my !== gen) return; clearInterval(hb); if (cfg.on) schedule(); };
  ws.onerror = () => { /* onclose menangani */ };
}
function schedule() { if (!cfg.on) return; MCP.tries++; const d = Math.min(15000, 700 * 2 ** Math.min(MCP.tries, 5)); setState(MCP.tries > 2 ? 'waking' : 'retry', 'Reconnecting in ' + Math.round(d / 1000) + 's'); clearTimeout(timer); timer = setTimeout(connect, d); }
export function mcpStart() { cfg.on = true; save(); MCP.tries = 0; if (deviceMode()) return startDevice(); if (!cfg.relay) { setState('norelay'); return; } connect(); }
export function mcpStop() { cfg.on = false; save(); gen++; cleanup(); clearTimeout(timer); if (deviceMode()) { Tunnel.stop().catch(() => {}); devUrl = ''; MCP.verified = false; } setState('off'); }
export function mcpBoot() { if (!cfg.on) return; if (deviceMode()) startDevice(); else if (cfg.relay) connect(); }
// ---------- Mode perangkat: server MCP di dalam app + tunnel otomatis ----------
let devWired = false, devProv = '';
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
// Meniru cara AI (Claude) memeriksa server MCP: initialize -> initialized -> tools/list
export async function selfTest(url) {
  const steps = []; const H = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  const post = async (body, ms = 20000) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { method: 'POST', headers: H, body: JSON.stringify(body), cache: 'no-store', signal: c.signal }); const txt = await r.text(); return { r, txt }; } finally { clearTimeout(t); } };
  let init = null, err = '';
  for (let i = 0; i < 4 && !init; i++) {
    try { const { r, txt } = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'selftest', version: '1' } } }); const ct = r.headers.get('content-type') || ''; if (r.ok && /json/.test(ct)) { const j = JSON.parse(txt); if (j.result && j.result.protocolVersion) { init = j; break; } err = 'Answered, but not an MCP reply'; } else err = 'HTTP ' + r.status + (ct.includes('html') ? ' (web page: tunnel warning page?)' : ' ' + ct); }
    catch (e) { err = 'Could not read the answer (blocked page or tunnel not ready)'; }
    await sleepMs(2000);
  }
  steps.push({ n: 'initialize', ok: !!init, info: init ? 'ok' : err }); if (!init) return { ok: false, steps, reason: 'initialize: ' + err };
  try { const { r } = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }); steps.push({ n: 'initialized', ok: [200, 202, 204].includes(r.status), info: 'HTTP ' + r.status }); } catch (e) { steps.push({ n: 'initialized', ok: false, info: String(e.message) }); }
  try { const { txt } = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); const j = JSON.parse(txt); const n = j.result && j.result.tools ? j.result.tools.length : 0; steps.push({ n: 'tools/list', ok: n > 0, info: n + ' tools' }); } catch (e) { steps.push({ n: 'tools/list', ok: false, info: String(e.message) }); }
  const bad = steps.find((x) => !x.ok); return { ok: !bad, steps, reason: bad ? bad.n + ': ' + bad.info : '' };
}
async function wireDevice() {
  if (devWired) return; devWired = true;
  await Tunnel.addListener('state', (e) => {
    if (e.state === 'online') { const changed = devUrl && devUrl !== e.url; devUrl = e.url; MCP.tries = 0; MCP.verified = !!e.verified; setState('online', 'via ' + e.detail + (e.verified ? ' - lolos uji' : ' - sedang diuji')); if (changed) toast('URL MCP berubah. Salin lagi ke konektor AI.', 6000); }
    else if (e.state === 'connecting') { devUrl = ''; MCP.verified = false; setState('connecting', 'Membuka ' + e.detail); }
    else { devUrl = ''; MCP.verified = false; setState('retry', e.detail || 'Menyambung ulang'); }
  });
  await Tunnel.addListener('call', async (m) => {
    let args = {}; try { args = JSON.parse(m.args || '{}'); } catch (e) { /* kosong */ }
    const r = await execTool(m.name, args);
    try { await Tunnel.result({ id: m.id, isError: r.isError, content: JSON.stringify(r.content) }); } catch (e) { /* abaikan */ }
  });
}
async function startDevice() {
  try { await wireDevice(); setState('connecting', 'Starting your device server'); await Tunnel.start({ token: cfg.token, tools: JSON.stringify(TOOLS) }); }
  catch (e) { setState('unreachable', 'Could not start the server: ' + (e && e.message ? e.message : e)); }
}
const wake = () => { if (cfg.on && cfg.relay && !(ws && ws.readyState === 1)) { MCP.tries = Math.min(MCP.tries, 1); connect(); } };
window.addEventListener('online', wake); document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
// ---------- Tool ----------
const T = (t) => [{ type: 'text', text: t }];
const J = (o) => T(JSON.stringify(o, null, 1));
const v3 = (a, d = [0, 0, 0]) => (Array.isArray(a) && a.length >= 3 ? a.slice(0, 3).map(Number) : d);
const find = (n) => { const o = C.allObjs().find((x) => x.name === n); if (!o) throw new Error('Object not found: "' + n + '". Existing: ' + C.allObjs().map((x) => x.name).join(', ')); return o; };
const hex = (c) => '#' + new THREE.Color(c).getHexString();
const D2R = Math.PI / 180;
const objMode = () => { if (S.mode !== 'OBJECT') setMode('OBJECT'); };
const info = (o) => { const bl = o.userData.bl; return { name: o.name, type: bl.kind, location: o.position.toArray().map((x) => +x.toFixed(4)), rotation_deg: [o.rotation.x, o.rotation.y, o.rotation.z].map((x) => +(x / D2R).toFixed(3)), scale: o.scale.toArray().map((x) => +x.toFixed(4)), parent: o.parent && o.parent.userData.bl ? o.parent.name : null, material: bl.mat >= 0 ? S.mats[bl.mat].name : null, modifiers: bl.mods.map((m) => m.type), vertices: bl.mesh ? bl.mesh.v.length : undefined, faces: bl.mesh ? bl.mesh.f.length : undefined, hidden: bl.hide }; };
const jpeg = (cv) => ({ type: 'image', data: cv.toDataURL('image/jpeg', 0.85).split(',')[1], mimeType: 'image/jpeg' });
const done = () => { updatePivot(); bus.emit('scene'); R.dirty(); };
const colorize = (o, c) => { if (!c) return; const bl = o.userData.bl; if (bl.mat < 0) { const hx = hex(c); const found = S.mats.findIndex((m) => m.name === 'col_' + hx.slice(1)); if (found >= 0) bl.mat = found; else { bl.mat = C.newMat('col_' + hx.slice(1)); const b = S.mats[bl.mat].nodes.find((n) => n.t === 'BSDF'); b.v.base = hx; C.syncMat(S.mats[bl.mat]); } bl.color = hx; C.applyShading(o); } };
const addMesh = (mesh, a, def) => { objMode(); C.pushUndo('MCP mesh'); const o = C.makeMeshObj(mesh, a.name || def, new THREE.Vector3(...v3(a.location))); C.addToScene(o); colorize(o, a.color); done(); return J(info(o)); };
const IMPL = {
  batch: async (a) => {
    const ops = Array.isArray(a.operations) ? a.operations.slice(0, 300) : []; if (!ops.length) throw new Error('operations is empty');
    objMode(); C.pushUndo('MCP batch'); const out = []; let failed = 0; R.bulk = true; bus.hold();
    try {
      for (let i = 0; i < ops.length; i++) {
        const { tool, args } = ops[i]; const f = IMPL[tool];
        try { if (!f || tool === 'batch') throw new Error('unknown tool ' + tool); await f(args || {}); out.push(i + ' ' + tool + ': ok'); }
        catch (e) { failed++; out.push(i + ' ' + tool + ': ERROR ' + e.message); }
        if (i % 12 === 11) await sleep(0); // beri napas ke layar
      }
    } finally { R.bulk = false; C.selVisuals(); bus.release(); done(); }
    return T((ops.length - failed) + ' of ' + ops.length + ' operations succeeded.\n' + out.filter((x) => x.includes('ERROR')).slice(0, 20).join('\n'));
  },
  add_tube: (a) => addMesh(tube(a), a, 'Tube'),
  add_lathe: (a) => addMesh(lathe(a), a, 'Lathe'),
  edit_mesh: (a) => { objMode(); const o = find(a.name); if (!o.userData.bl.mesh) throw new Error('Not a mesh'); C.pushUndo('MCP edit_mesh'); const m = M.cloneMesh(o.userData.bl.mesh); const log = editMesh(m, a.operations || []); o.userData.bl.mesh = m; C.refreshObject(o); done(); return T('Applied: ' + log.join(', ') + '. Now ' + m.v.length + ' vertices, ' + m.f.length + ' faces.'); },
  get_mesh: (a) => { const o = find(a.name); const m = o.userData.bl.mesh; if (!m) throw new Error('Not a mesh'); const lim = Math.min(400, a.limit || 100); const r = (p) => p.map((x) => +x.toFixed(3)); return J({ vertex_count: m.v.length, face_count: m.f.length, vertices: m.v.slice(0, lim).map(r), faces: m.f.slice(0, lim).map((f, i) => ({ i, v: f, normal: r(M.faceNormal(m, f)), center: r(M.faceCenter(m, f)) })) }); },
  mirror_object: (a) => {
    objMode(); const src = find(a.name); if (!src.userData.bl.mesh) throw new Error('Not a mesh'); C.pushUndo('MCP mirror'); const k = 'xyz'.indexOf(a.axis); if (k < 0) throw new Error('axis must be x, y or z'); src.updateWorldMatrix(true, false);
    const ev = C.evaluated(src); const m = M.cloneMesh(ev); m.v = m.v.map((p) => { const w = new THREE.Vector3(...p).applyMatrix4(src.matrixWorld).toArray(); w[k] = -w[k]; return w; }); m.f = m.f.map((f) => f.slice().reverse()); m.uv = null;
    const o = C.makeMeshObj(m, a.new_name || src.name + '_mirror', new THREE.Vector3()); o.userData.bl.mat = src.userData.bl.mat; o.userData.bl.color = src.userData.bl.color; C.addToScene(o); done(); return J(info(o));
  },
  set_joint: (a) => { objMode(); const c = find(a.name), pa = find(a.parent); C.pushUndo('MCP joint'); setJoint(c, pa, a.pivot ? new THREE.Vector3(...v3(a.pivot)) : null); done(); return T(c.name + ' is now jointed to ' + pa.name); },
  animate: (a) => { const o = find(a.name); C.pushUndo('MCP animate'); animate(o, a.keys || []); if (a.end_frame) S.fe = +a.end_frame; bus.emit('frame'); done(); return T('Animated ' + o.name); },
  play: (a) => { S.playing = !!a.on; bus.emit('play'); return T(S.playing ? 'playing' : 'stopped'); },
  join_objects: (a) => {
    objMode(); const list = (a.names || []).map(find).filter((o) => o.userData.bl.mesh); if (list.length < 2) throw new Error('Need 2+ meshes'); C.pushUndo('MCP join');
    const parts = list.map((o) => { o.updateWorldMatrix(true, false); const m = M.cloneMesh(C.evaluated(o)); m.v = m.v.map((p) => new THREE.Vector3(...p).applyMatrix4(o.matrixWorld).toArray()); return m; });
    const j = M.mergeMeshes(parts); j.smooth = list[0].userData.bl.mesh.smooth; const o = C.makeMeshObj(j, a.new_name || list[0].name + '_joined', new THREE.Vector3()); o.userData.bl.mat = list[0].userData.bl.mat; o.userData.bl.color = list[0].userData.bl.color; list.forEach((x) => C.removeObject(x)); C.addToScene(o); done(); return J(info(o));
  },
  get_scene: () => J({ objects: C.allObjs().map(info), active: S.active ? S.active.name : null, selected: [...S.sel].map((o) => o.name), mode: S.mode, frame: S.frame, frame_range: [S.fs, S.fe], scene_camera: S.sceneCam ? S.sceneCam.name : null, shading: S.shading }),
  add_primitive: (a) => {
    objMode(); const t = PRIM_KEYS[a.type]; if (!t) throw new Error('Unknown primitive type: ' + a.type); C.pushUndo('MCP add_primitive');
    const o = mkPrim(t, { size: a.size, radius: a.radius, radius1: a.radius1, radius2: a.radius2, depth: a.depth, vertices: a.vertices, segments: a.segments, ring_count: a.rings, subdivisions: a.subdivisions, major_radius: a.major_radius, minor_radius: a.minor_radius, location: a.location && v3(a.location), rotation: a.rotation_deg && v3(a.rotation_deg).map((x) => x * D2R), scale: a.scale && v3(a.scale, [1, 1, 1]) });
    if (a.name) o.name = C.uniqueName(a.name); colorize(o, a.color); done(); return J(info(o));
  },
  create_mesh: (a) => {
    objMode(); const vs = (a.vertices || []).map((p) => v3(p)); const fs = (a.faces || []).map((f) => f.map(Number));
    if (!vs.length || !fs.length) throw new Error('vertices and faces are required'); fs.forEach((f) => f.forEach((i) => { if (!(i >= 0 && i < vs.length)) throw new Error('face index out of range: ' + i); }));
    C.pushUndo('MCP create_mesh'); const m = M.newMesh(); m.v = vs; m.f = fs; m.smooth = !!a.smooth; const o = C.makeMeshObj(m, a.name || 'Mesh', new THREE.Vector3(...v3(a.location))); C.addToScene(o); done(); return J(info(o));
  },
  add_light: (a) => { objMode(); C.pushUndo('MCP add_light'); const o = C.addLight(a.type || 'POINT', new THREE.Vector3(...v3(a.location, [0, 0, 4]))); if (a.rotation_deg) o.rotation.set(...v3(a.rotation_deg).map((x) => x * D2R)); const li = o.userData.bl.light; if (a.energy !== undefined) li.energy = +a.energy; if (a.color) li.color = hex(a.color); C.lightSync(o); if (a.name) o.name = C.uniqueName(a.name); done(); return J(info(o)); },
  add_camera: (a) => { objMode(); C.pushUndo('MCP add_camera'); const o = C.addCamera(new THREE.Vector3(...v3(a.location, [6, -6, 4]))); if (a.rotation_deg) o.rotation.set(...v3(a.rotation_deg).map((x) => x * D2R)); if (a.lens) { o.userData.bl.cam.lens = +a.lens; C.camSync(o); } if (a.set_active !== false) S.sceneCam = o; if (a.name) o.name = C.uniqueName(a.name); done(); return J(info(o)); },
  transform_object: (a) => { objMode(); const o = find(a.name); C.pushUndo('MCP transform'); if (a.location) o.position.set(...v3(a.location)); if (a.rotation_deg) o.rotation.set(...v3(a.rotation_deg).map((x) => x * D2R)); if (a.scale) o.scale.set(...v3(a.scale, [1, 1, 1])); done(); return J(info(o)); },
  rename_object: (a) => { const o = find(a.name); C.pushUndo('MCP rename'); o.name = C.uniqueName(a.new_name); done(); return T('Renamed to ' + o.name); },
  delete_object: (a) => { objMode(); const o = find(a.name); C.pushUndo('MCP delete'); C.deleteObjects([o]); done(); return T('Deleted ' + a.name); },
  duplicate_object: (a) => { objMode(); const o = find(a.name); C.pushUndo('MCP duplicate'); const n = C.duplicateObjects([o])[0]; if (a.offset) n.position.add(new THREE.Vector3(...v3(a.offset))); done(); return J(info(n)); },
  set_parent: (a) => { const o = find(a.name); C.pushUndo('MCP parent'); if (a.parent) C.setParent([o], find(a.parent)); else C.clearParent([o]); done(); return J(info(o)); },
  set_material: (a) => {
    const o = find(a.name); const bl = o.userData.bl; if (bl.kind !== 'MESH') throw new Error('Not a mesh'); C.pushUndo('MCP material'); if (bl.mat < 0) bl.mat = C.newMat(o.name + '_mat');
    const mat = S.mats[bl.mat]; const b = mat.nodes.find((n) => n.t === 'BSDF'); if (a.base_color) { b.v.base = hex(a.base_color); bl.color = b.v.base; } if (a.metallic !== undefined) b.v.metal = +a.metallic; if (a.roughness !== undefined) b.v.rough = +a.roughness; if (a.alpha !== undefined) b.v.alpha = +a.alpha;
    if (a.emission_color) b.v.emit = hex(a.emission_color); if (a.emission_strength !== undefined) b.v.estr = +a.emission_strength; C.syncMat(mat); C.applyShadingAll(); done(); return T('Material updated on ' + o.name + ' (use shading "preview" or "render" to see it)');
  },
  add_modifier: (a) => { const o = find(a.name); const d = M.MODS[a.type]; if (!d || o.userData.bl.kind !== 'MESH') throw new Error('Bad modifier or object'); C.pushUndo('MCP modifier'); o.userData.bl.mods.push({ type: a.type, name: d.label, show: true, p: { ...d.p, ...(a.params || {}) } }); C.refreshObject(o); done(); return J(info(o)); },
  set_shade: (a) => { const o = find(a.name); const m = o.userData.bl.mesh; if (!m) throw new Error('Not a mesh'); C.pushUndo('MCP shade'); m.smooth = !!a.smooth; m.auto = a.auto_smooth_angle ? +a.auto_smooth_angle : 0; C.refreshObject(o); done(); return T('ok'); },
  select_objects: (a) => { objMode(); if (!a.extend) C.select(null, 'set'); (a.names || []).forEach((n) => C.select(find(n), 'add')); done(); return T('Selected: ' + [...S.sel].map((o) => o.name).join(', ')); },
  set_viewport: (a) => { if (a.shading) setShading(a.shading); if (a.view) setView(a.view); if (a.frame_selected) frameSelected(); R.dirty(); return T('ok'); },
  set_frame: (a) => { if (a.start) S.fs = +a.start; if (a.end) S.fe = +a.end; if (a.fps) S.fps = +a.fps; if (a.frame !== undefined) C.setFrame(+a.frame); bus.emit('frame'); return T('frame ' + S.frame + ' range ' + S.fs + '-' + S.fe); },
  insert_keyframe: (a) => { const o = find(a.name); C.pushUndo('MCP keyframe'); C.insertKey(o, undefined, a.frame !== undefined ? +a.frame : S.frame); return T('Keyframe inserted for ' + o.name); },
  render_image: (a) => {
    if (!S.sceneCam) throw new Error('No scene camera. Use add_camera first.'); objMode(); let w = Math.min(1280, Math.max(64, +a.width || 640)), hh = Math.min(1280, Math.max(64, +a.height || Math.round((w * S.render.resY) / S.render.resX)));
    const cv = renderToCanvas(w, hh); if (!cv) throw new Error('Render failed'); return [jpeg(cv), { type: 'text', text: 'Rendered ' + w + 'x' + hh }];
  },
  viewport_screenshot: (a) => { if (a.view && a.view !== 'current') { if (a.view === 'iso') setIso(); else setView(a.view); frameAll(); } const cv = snapshotViewport(900); return [jpeg(cv), { type: 'text', text: 'Viewport ' + cv.width + 'x' + cv.height + ' (' + S.shading + ')' }]; },
  run_script: (a) => { const out = []; const ok = runScript(String(a.code || ''), (t) => out.push(t)); done(); const t = out.join('\n') || (ok ? 'Script finished.' : 'Script failed.'); if (!ok) throw new Error(t); return T(t); },
  new_scene: (a) => { objMode(); C.newScene(a.template || 'general'); done(); return T('New scene created'); },
  undo: () => { const ok = C.undo(); done(); return T(ok ? 'Undone' : 'Nothing to undo'); },
  redo: () => { const ok = C.redo(); done(); return T(ok ? 'Redone' : 'Nothing to redo'); }
};
export async function execTool(name, args) {
  const t0 = performance.now(); let res;
  try { const f = IMPL[name]; if (!f) throw new Error('Unknown tool: ' + name); const content = await f(args || {}); res = { isError: false, content }; MCP.log.unshift({ n: name, ok: true, ms: Math.round(performance.now() - t0) }); }
  catch (e) { res = { isError: true, content: T('Error: ' + (e && e.message ? e.message : e)) }; MCP.log.unshift({ n: name, ok: false, ms: Math.round(performance.now() - t0) }); }
  MCP.log.length = Math.min(MCP.log.length, 8); bus.emit('mcp'); return res;
}
async function runCall(m) {
  const r = await execTool(m.name, m.args || {});
  try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'result', id: m.id, isError: r.isError, content: r.content })); } catch (e) { /* koneksi putus: relay akan memberi timeout */ }
}
// ---------- UI ----------
async function copy(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* fallback */ }
  try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0'; document.body.append(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, 99999); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e) { return false; }
}
const LABEL = { checking: ['Checking that AI can reach your URL...', '#e6b24a'], off: ['Disabled', '#777'], norelay: ['Enter the relay address', '#e6b24a'], connecting: ['Connecting...', '#e6b24a'], retry: ['Reconnecting...', '#e6b24a'], waking: ['Waking up relay server...', '#e6b24a'], unreachable: ['Relay not reachable (retrying)', '#e5594f'], online: ['Online - AI can use this scene', '#55d96a'] };
export function openMcpDialog() {
  const back = h('div', { class: 'mcpd-back' }); const box = h('div', { class: 'mcpd' }); back.append(box); document.body.append(back);
  const close = () => { off(); back.remove(); };
  const dot = h('span', { class: 'mdot' }), stText = h('span', { class: 'mst' }), det = h('div', { class: 'hint' });
  const relayIn = h('input', { class: 'txt', placeholder: 'https://your-relay.onrender.com', value: cfg.relay, inputmode: 'url', autocapitalize: 'off', spellcheck: 'false' });
  const urlIn = h('input', { class: 'txt mono', readonly: true }); const logBox = h('div', { class: 'mlog' }); const chkBox = h('div', { class: 'mlog' }); const msg = h('div', { class: 'hint' });
  const note = h('div', { class: 'mnote' }, h('b', {}, 'The built-in server is not available in this build. '), 'The native part failed to build (see the GitHub Actions log of the first build step). Reinstall a build where it succeeds.');
  const tog = h('div', { class: 'btn' }); const render = () => {
    const l = LABEL[MCP.state] || LABEL.off; dot.style.background = l[1]; stText.textContent = l[0]; det.textContent = MCP.detail; urlIn.value = mcpUrl() || (deviceMode() ? '(creating and checking your URL, please wait...)' : '(this build has no built-in server)'); tog.textContent = cfg.on ? 'Turn OFF' : 'Turn ON'; tog.classList.toggle('pri', !cfg.on);
    note.style.display = (!deviceMode() && !cfg.relay) ? 'block' : 'none';
    chkBox.innerHTML = ''; MCP.checks.forEach((x) => chkBox.append(h('div', { class: 'lrow ' + (x.ok ? 'ok' : 'bad') }, h('span', {}, (x.ok ? '\u2714 ' : '\u2716 ') + x.n), h('span', { class: 'ms' }, x.info))));
    logBox.innerHTML = ''; if (!MCP.log.length) logBox.append(h('div', { class: 'hint' }, 'No AI activity yet.')); MCP.log.forEach((x) => logBox.append(h('div', { class: 'lrow ' + (x.ok ? 'ok' : 'bad') }, h('span', {}, (x.ok ? '\u2714 ' : '\u2716 ') + x.n), h('span', { class: 'ms' }, x.ms + ' ms'))));
  };
  const off = bus.on('mcp', render);
  const applyRelay = () => { const v = normRelay(relayIn.value); relayIn.value = v; if (v !== cfg.relay) { cfg.relay = v; cfg.auto = ''; save(); if (cfg.on) { MCP.tries = 0; connect(); } } render(); return v; };
  relayIn.addEventListener('change', applyRelay); relayIn.addEventListener('blur', applyRelay);
  tog.addEventListener('click', () => { if (cfg.on) mcpStop(); else mcpStart(); render(); });
  const copyBtn = btn('Copy URL', async () => { if (!mcpUrl()) { msg.textContent = cfg.on ? 'Your URL is still being created. Wait a few seconds and tap again.' : 'Turn the server ON first.'; if (!cfg.on) mcpStart(); return; } if (!cfg.on) mcpStart(); const ok = await copy(mcpUrl()); msg.textContent = ok ? 'Copied! Paste it into your AI connector.' : 'Copy was blocked: press and hold the URL box, select all, copy.'; if (!ok) { urlIn.focus(); urlIn.select(); } toast(ok ? 'URL copied' : 'Select the URL and copy it manually'); }, { pri: true, i: 'copy' });
  const shareBtn = btn('Share', async () => { if (!mcpUrl()) return; try { if (navigator.share) await navigator.share({ title: 'BlenBonz MCP', text: mcpUrl() }); else toast('Share not supported, use Copy URL'); } catch (e) { /* dibatalkan */ } }, { i: 'link' });
  const newTok = btn('New Token', () => { if (!confirm('Create a new URL? The old URL (and connector) stops working.')) return; cfg.token = rnd(); save(); if (cfg.on) { MCP.tries = 0; if (deviceMode()) startDevice(); else connect(); } render(); }, { i: 'clear' });
  const test = btn('Test Connection', async () => {
    if (deviceMode()) { if (!devUrl) { msg.textContent = 'Still creating your URL...'; return; } msg.textContent = 'Running the same checks an AI does...'; const r = await selfTest(devUrl + '/mcp/' + cfg.token); MCP.checks = r.steps; if (r.ok) { MCP.verified = true; MCP.fails = 0; } msg.textContent = r.ok ? 'All good: an AI can initialize and list the tools.' : 'Failed: ' + r.reason; bus.emit('mcp'); return; }
    if (!cfg.relay) { msg.textContent = 'No relay configured in this build.'; return; } msg.textContent = 'Checking (a sleeping free server may need up to a minute)...';
    const p = await probe(70000); if (!p.ok) { msg.textContent = 'The relay server did not answer. This is not your internet: the relay may be offline or its address is wrong.'; return; }
    let on = false; try { const r = await fetch(cfg.relay + '/status/' + cfg.token, { cache: 'no-store' }); on = (await r.json()).online; } catch (e) { /* abaikan */ }
    msg.textContent = on ? 'All good (' + p.ms + ' ms). Your device is online and ready for AI.' : 'Relay reachable (' + p.ms + ' ms). ' + (cfg.on ? 'Connecting your device...' : 'Turn the server ON.'); if (cfg.on && !on) wake();
  }, { i: 'zoom' });
  box.append(h('div', { class: 'mh' }, h('span', { class: 'mt2' }, 'Server MCP'), h('div', { class: 'sp' }), h('div', { class: 'ib', onclick: close }, icon('close', 14))),
    h('div', { class: 'mbody' }, note,
      h('div', { class: 'mrow' }, dot, stText, h('div', { class: 'sp' }), tog), det,
      h('div', { class: 'lbl' }, 'Your device\'s own MCP URL \u2192 copy it into your AI connector'), urlIn, h('div', { class: 'rowf mbtns' }, copyBtn, shareBtn), msg,
      h('div', { class: 'lbl' }, 'How to connect'),
      h('ol', { class: 'msteps' }, h('li', {}, 'Tap ', h('b', {}, 'Copy URL'), '.'), h('li', {}, 'In your AI app: Settings \u2192 Connectors \u2192 Add custom connector \u2192 paste the URL.'), h('li', {}, 'Keep this app open in the editor, then ask the AI to build something.')), h('div', { class: 'hint' }, 'This URL is created automatically by your device. If it changes (after the app restarts), copy it again.'),
      h('details', { class: 'adv' }, h('summary', {}, 'Advanced'),
        ...(deviceMode() ? [] : [h('div', { class: 'lbl' }, 'Relay address (fallback mode)'), relayIn]), h('div', { class: 'rowf mbtns' }, test, newTok),
        h('div', { class: 'lbl' }, 'Tools available to the AI (' + TOOLS.length + ')'), h('div', { class: 'mtools' }, TOOLS.map((t) => h('span', { class: 'chip', title: t.description }, t.name))),
        h('div', { class: 'lbl' }, 'URL checks (what an AI tries first)'), chkBox, h('div', { class: 'lbl' }, 'Recent AI activity'), logBox)));
  render(); return close;
}
