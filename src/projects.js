// Penyimpanan project: Filesystem (HP) atau IndexedDB (browser). Tulis ke .tmp dulu agar aman bila HP mati.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';

const native = () => Capacitor.isNativePlatform();
const DIR = 'projects';
function idb(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('blenbonz', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => rej(r.error);
    r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', mode); const q = fn(tx.objectStore('kv')); tx.oncomplete = () => { db.close(); res(q.result); }; tx.onerror = () => { db.close(); rej(tx.error); }; };
  });
}
const at = (p) => ({ path: DIR + '/' + p, directory: Directory.Data });
async function put(key, str) {
  if (!native()) return idb('readwrite', (s) => s.put(str, key));
  try { await Filesystem.mkdir({ path: DIR, directory: Directory.Data, recursive: true }); } catch (e) { /* sudah ada */ }
  await Filesystem.writeFile({ ...at(key + '.tmp'), data: str, encoding: Encoding.UTF8 });
  try { await Filesystem.deleteFile(at(key)); } catch (e) { /* belum ada */ }
  await Filesystem.rename({ from: DIR + '/' + key + '.tmp', to: DIR + '/' + key, directory: Directory.Data, toDirectory: Directory.Data });
}
async function get(key) {
  if (!native()) return (await idb('readonly', (s) => s.get(key))) || null;
  for (const k of [key, key + '.tmp']) { try { const r = await Filesystem.readFile({ ...at(k), encoding: Encoding.UTF8 }); JSON.parse(r.data); return r.data; } catch (e) { /* coba berikutnya */ } }
  return null;
}
async function del(key) { if (!native()) return idb('readwrite', (s) => s.delete(key)); try { await Filesystem.deleteFile(at(key)); } catch (e) { /* abaikan */ } }

let chain = Promise.resolve(); // semua penulisan antre agar indeks tidak saling menimpa
const queue = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
const readIndex = async () => { try { return JSON.parse((await get('index.json')) || '[]'); } catch (e) { return []; } };
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const list = () => queue(async () => (await readIndex()).sort((a, b) => b.updated - a.updated));
export const load = (id) => queue(async () => { const d = await get(id + '.json'); return d ? JSON.parse(d) : null; });
export const save = (id, name, data, thumb) => queue(async () => {
  await put(id + '.json', JSON.stringify(data));
  const ix = await readIndex(); const old = ix.find((x) => x.id === id); const e = { id, name, updated: Date.now(), thumb: thumb || (old && old.thumb) || '' };
  await put('index.json', JSON.stringify([e, ...ix.filter((x) => x.id !== id)]));
});
export const rename = (id, name) => queue(async () => { const ix = await readIndex(); const e = ix.find((x) => x.id === id); if (e) { e.name = name; await put('index.json', JSON.stringify(ix)); } });
export const remove = (id) => queue(async () => { await del(id + '.json'); await put('index.json', JSON.stringify((await readIndex()).filter((x) => x.id !== id))); });
export const duplicate = (id) => queue(async () => { const ix = await readIndex(); const e = ix.find((x) => x.id === id); const d = await get(id + '.json'); if (!e || !d) return; const nid = newId(); await put(nid + '.json', d); await put('index.json', JSON.stringify([{ ...e, id: nid, name: e.name + ' copy', updated: Date.now() }, ...ix])); });
export async function uniqueProjectName(base) { const names = new Set((await list()).map((x) => x.name)); if (!names.has(base)) return base; let i = 2; while (names.has(base + ' ' + i)) i++; return base + ' ' + i; }
