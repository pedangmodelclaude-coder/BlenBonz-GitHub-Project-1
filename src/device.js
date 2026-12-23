// Jembatan ke fitur HP (penyimpanan). Di browser memakai unduhan biasa.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const native = () => Capacitor.isNativePlatform();
const Dev = native() ? registerPlugin('BBDevice') : null;
const hasDev = () => !!Dev && Capacitor.isPluginAvailable('BBDevice');
const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

export async function storageGranted() { if (!hasDev()) return true; try { return (await Dev.storageStatus()).granted; } catch (e) { return true; } }
export async function requestStorage() { if (hasDev()) { try { await Dev.requestStorage(); } catch (e) { /* ditolak */ } } }
export async function saveFile(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  if (hasDev()) return (await Dev.saveFile({ name, data: await b64(blob), mime })).path;
  if (native()) { const w = await Filesystem.writeFile({ path: name, data: await b64(blob), directory: Directory.Cache }); await Share.share({ title: name, url: w.uri }); return name; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return name;
}
