// Blender Mobile - MCP relay (tanpa dependensi, Node 18+)
// AI connector --HTTPS POST /mcp/<token>--> relay --WebSocket /app/<token>--> aplikasi di HP
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const PORT = process.env.PORT || 8787;
const TOOLS = JSON.parse(fs.readFileSync(new URL('./tools.json', import.meta.url), 'utf8'));
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': 'Mcp-Session-Id' };
const apps = new Map(); // token -> { ws, pending: Map(id -> fn), seen }
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- WebSocket minimal (RFC 6455) ----------
class WS {
  constructor(sock) { this.sock = sock; this.buf = Buffer.alloc(0); this.open = true; this.frag = []; this.onmessage = null; this.onclose = null; this.alive = true;
    sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); try { this.parse(); } catch (e) { this.close(1002); } });
    sock.on('close', () => this.fin()); sock.on('error', () => this.fin()); sock.setNoDelay(true); sock.setKeepAlive(true, 20000); }
  fin() { if (!this.open) return; this.open = false; this.onclose && this.onclose(); }
  parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return; const fin = !!(b[0] & 0x80), op = b[0] & 0x0f, masked = !!(b[1] & 0x80); let len = b[1] & 0x7f, p = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); p = 4; } else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); p = 10; }
      if (len > 64 * 1024 * 1024) throw new Error('too big');
      const need = p + (masked ? 4 : 0) + len; if (b.length < need) return;
      let payload = b.subarray(p + (masked ? 4 : 0), need); if (masked) { const m = b.subarray(p, p + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
      this.buf = b.subarray(need);
      if (op === 8) { this.close(1000); return; } if (op === 9) { this.frame(10, payload); continue; } if (op === 10) { this.alive = true; continue; }
      if (op === 0 || op === 1 || op === 2) { this.frag.push(payload); if (fin) { const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = []; this.onmessage && this.onmessage(msg); } }
    }
  }
  frame(op, payload) {
    if (!this.open) return; const n = payload.length; let h;
    if (n < 126) h = Buffer.from([0x80 | op, n]); else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
    this.sock.write(Buffer.concat([h, payload]));
  }
  send(s) { this.frame(1, Buffer.from(s)); }
  ping() { this.frame(9, Buffer.alloc(0)); }
  close(code = 1000) { if (!this.open) return; const p = Buffer.alloc(2); p.writeUInt16BE(code); this.frame(8, p); this.sock.end(); this.fin(); }
  get ready() { return this.open; }
}

// ---------- MCP ----------
const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (t, isError = false) => ({ isError, content: [{ type: 'text', text: t }] });
const OFFLINE = 'The Blender Mobile app is not connected. On the phone: open the app, enter the editor, open the logo menu > Server MCP and make sure it shows Online. Then try again.';
async function callApp(token, name, args) {
  const a = apps.get(token); if (!a || !a.ws.ready) return text(OFFLINE, true);
  const id = crypto.randomUUID();
  const p = new Promise((resolve) => { const t = setTimeout(() => { a.pending.delete(id); resolve(text('The app did not answer in time (55 s). Keep the app open in the foreground and retry.', true)); }, 55000); a.pending.set(id, (r) => { clearTimeout(t); resolve(r); }); });
  a.ws.send(JSON.stringify({ t: 'call', id, name, args: args || {} })); return p;
}
async function rpc(token, m) {
  const { id, method, params } = m || {};
  if (method === undefined) return null;
  if (id === undefined || id === null) return null; // notifikasi
  switch (method) {
    case 'initialize': { const want = params && params.protocolVersion; const v = ['2024-11-05', '2025-03-26', '2025-06-18'].includes(want) ? want : '2025-03-26'; return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'blender-mobile', version: '1.0.0' }, instructions: 'Controls a Blender-like 3D editor running on the user\'s phone. Z is up, units are meters. Call get_scene first, then build with add_primitive / set_material / transform_object, and verify with viewport_screenshot or render_image.' }); }
    case 'ping': return ok(id, {});
    case 'tools/list': return ok(id, { tools: TOOLS });
    case 'tools/call': { const r = await callApp(token, params && params.name, params && params.arguments); return ok(id, r); }
    case 'resources/list': return ok(id, { resources: [] });
    case 'prompts/list': return ok(id, { prompts: [] });
    default: return err(id, -32601, 'Method not found: ' + method);
  }
}
const readBody = (req) => new Promise((res, rej) => { const c = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 8e6) { rej(new Error('big')); req.destroy(); } else c.push(d); }); req.on('end', () => res(Buffer.concat(c).toString('utf8'))); req.on('error', rej); });
const send = (res, code, obj, type = 'application/json', extra = {}) => { res.writeHead(code, { 'Content-Type': type, ...CORS, ...extra }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    if (!parts.length || parts[0] === 'health') return send(res, 200, 'Blender Mobile MCP relay: OK', 'text/plain');
    if (parts[0] === 'status' && parts[1]) { const a = apps.get(parts[1]); return send(res, 200, { online: !!(a && a.ws.ready), tools: TOOLS.length }); }
    if (parts[0] === 'mcp' && parts[1]) {
      const token = parts[1];
      if (req.method === 'DELETE') { res.writeHead(200, CORS); return res.end(); }
      if (req.method !== 'POST') return send(res, 405, err(null, -32000, 'Use POST (Streamable HTTP)'), 'application/json', { Allow: 'POST, DELETE, OPTIONS' });
      let body; try { body = JSON.parse(await readBody(req)); } catch (e) { return send(res, 400, err(null, -32700, 'Parse error')); }
      if (Array.isArray(body)) { const out = (await Promise.all(body.map((m) => rpc(token, m)))).filter(Boolean); if (!out.length) { res.writeHead(202, CORS); return res.end(); } return send(res, 200, out); }
      const out = await rpc(token, body); if (!out) { res.writeHead(202, CORS); return res.end(); }
      return send(res, 200, out);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { log('http error', e.message); send(res, 500, { error: 'server error' }); }
});
server.on('upgrade', (req, sock) => {
  const url = new URL(req.url, 'http://x'); const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'app' || !parts[1] || parts[1].length < 16 || !req.headers['sec-websocket-key']) { sock.destroy(); return; }
  const key = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + key + '\r\n\r\n');
  const token = parts[1]; const ws = new WS(sock); const old = apps.get(token); if (old) { try { old.ws.close(4000); } catch (e) { /* abaikan */ } }
  const a = { ws, pending: new Map() }; apps.set(token, a); log('app connected', token.slice(0, 6) + '…');
  ws.onmessage = (s) => { let m; try { m = JSON.parse(s); } catch (e) { return; } if (m.t === 'ping') ws.send('{"t":"pong"}'); else if (m.t === 'result') { const f = a.pending.get(m.id); if (f) { a.pending.delete(m.id); f({ isError: !!m.isError, content: m.content || [{ type: 'text', text: m.error || '' }] }); } } };
  ws.onclose = () => { if (apps.get(token) === a) apps.delete(token); a.pending.forEach((f) => f(text('The app disconnected while working.', true))); a.pending.clear(); log('app disconnected', token.slice(0, 6) + '…'); };
});
setInterval(() => { apps.forEach((a) => { if (!a.ws.alive) { a.ws.close(4001); return; } a.ws.alive = false; a.ws.ping(); }); }, 25000);
server.listen(PORT, '0.0.0.0', () => log('MCP relay listening on', PORT));
