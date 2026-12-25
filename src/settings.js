// Pengaturan: Custom UI (tema) dan Custom Control
import blue from './style.css?inline';
import blender from './style.blender.css?inline';
import simpleCss from './style.simple.css?inline';
import { CFG, saveCfg } from './core.js';
import { h, modal } from './ui.js';

if (!CFG.theme) CFG.theme = 'blenbonz';
if (!CFG.control) CFG.control = 'blender';
let tag = null;
export function applyTheme() {
  if (!tag) { tag = document.createElement('style'); document.head.append(tag); }
  tag.textContent = (CFG.theme === 'blender' ? blender : blue) + simpleCss;
  document.documentElement.dataset.theme = CFG.theme;
}
function group(title, key, options, onChange) {
  const box = h('div', { class: 'setg' }, h('div', { class: 'lbl' }, title));
  const rows = options.map(([v, name, note]) => h('div', { class: 'setr' + (CFG[key] === v ? ' on' : ''), onclick: () => { CFG[key] = v; saveCfg(); rows.forEach((r, i) => r.classList.toggle('on', options[i][0] === v)); onChange(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, name), h('div', { class: 'hint' }, note))));
  box.append(...rows); return box;
}
export function openSettings({ onControl, onMore } = {}) {
  const body = h('div', { class: 'col' },
    group('Custom UI', 'theme', [['blender', 'Blender', 'Gelap seperti Blender'], ['blenbonz', 'BlenBonz', 'Putih biru']], applyTheme),
    group('Custom Control', 'control', [['blender', 'Control Blender', 'Semua menu, workspace, dan tool seperti Blender'], ['simple', 'Control Simpel', 'Tombol besar di bawah, satu jari untuk memutar: mudah di HP Android']], () => onControl && onControl()));
  modal('Pengaturan', body, [...(onMore ? [{ l: 'Performa...', f: onMore }] : []), { l: 'Selesai', pri: true }]);
}
