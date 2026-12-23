import { ic } from './icons.js';

export const h = (t, a = {}, ...c) => {
  const e = document.createElement(t);
  for (const k in a) {
    const v = a[k];
    if (k === 'class') e.className = v; else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  c.flat(Infinity).forEach((x) => { if (x != null && x !== false) e.append(x.nodeType ? x : document.createTextNode(x)); });
  return e;
};
export const icon = (n, s = 14) => { const d = h('span', { class: 'ico' }); d.innerHTML = ic(n, s); return d; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Toast
let toastEl, toastT;
export function toast(msg, ms = 2200) {
  if (!toastEl) { toastEl = h('div', { class: 'toast' }); document.body.append(toastEl); }
  toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms);
}
// Popup menu (mendukung submenu akordeon)
let openMenu = null;
export function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
export function popup(anchor, items, opt = {}) {
  closeMenu();
  const back = h('div', { class: 'menu-back', onpointerdown: (e) => { if (e.target === back) closeMenu(); } });
  const box = h('div', { class: 'menu' });
  const render = (list, host, depth) => {
    list.forEach((it) => {
      if (!it) return;
      if (it === '-') { host.append(h('div', { class: 'msep' })); return; }
      if (it.title) { host.append(h('div', { class: 'mtitle' }, it.title)); return; }
      const row = h('div', { class: 'mi' + (it.dis ? ' dis' : '') + (it.on ? ' on' : ''), style: { paddingLeft: 8 + depth * 12 + 'px' } },
        it.i ? icon(it.i, 13) : h('span', { class: 'ico sp' }), h('span', { class: 'ml' }, it.l), it.k ? h('span', { class: 'mk' }, it.k) : null,
        it.sub ? icon('chevr', 11) : (it.on !== undefined ? h('span', { class: 'chk' + (it.on ? ' y' : '') }, it.on ? icon('check', 11) : null) : null));
      host.append(row);
      if (it.sub) {
        const sub = h('div', { class: 'msub' }); sub.style.display = 'none'; host.append(sub); render(it.sub, sub, depth + 1);
        row.addEventListener('click', () => { const o = sub.style.display === 'none'; sub.style.display = o ? 'block' : 'none'; row.classList.toggle('open', o); });
      } else if (!it.dis) row.addEventListener('click', () => { if (!it.keep) closeMenu(); it.f && it.f(); });
    });
  };
  render(items, box, 0); back.append(box); document.body.append(back); openMenu = back;
  const vw = innerWidth, vh = innerHeight;
  let x, y;
  if (anchor && anchor.getBoundingClientRect) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 1; } else { x = anchor.x; y = anchor.y; }
  box.style.maxHeight = vh - 10 + 'px';
  const bw = box.offsetWidth, bh = box.offsetHeight;
  if (x + bw > vw - 4) x = Math.max(4, vw - bw - 4);
  if (y + bh > vh - 4) y = Math.max(4, anchor.getBoundingClientRect ? Math.min(vh - bh - 4, y) : vh - bh - 4);
  box.style.left = x + 'px'; box.style.top = Math.max(2, y) + 'px';
  return box;
}
export function dropdown(val, options, cb, cls = '') {
  const label = () => { const o = options.find((x) => (x.v ?? x) === val); return o ? (o.l ?? o) : String(val); };
  const b = h('div', { class: 'btn dd ' + cls }, h('span', { class: 'ml' }, label()), icon('chevd', 10));
  b.addEventListener('click', () => popup(b, options.map((o) => ({ l: o.l ?? o, i: o.i, on: (o.v ?? o) === val, f: () => { val = o.v ?? o; b.firstChild.textContent = label(); cb(val); } }))));
  b.set = (v) => { val = v; b.firstChild.textContent = label(); };
  return b;
}
// Modal input
export function ask(title, value, cb) {
  const inp = h('input', { class: 'txt', value, type: 'text' });
  const back = h('div', { class: 'modal-back' });
  const done = (ok) => { back.remove(); if (ok) cb(inp.value); };
  const box = h('div', { class: 'modal' }, h('div', { class: 'mt' }, title), inp, h('div', { class: 'row' }, h('div', { class: 'btn', onclick: () => done(false) }, 'Cancel'), h('div', { class: 'btn pri', onclick: () => done(true) }, 'OK')));
  back.append(box); document.body.append(back); inp.focus(); inp.select();
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); });
}
export function modal(title, content, buttons) {
  const back = h('div', { class: 'modal-back' }); const close = () => back.remove();
  const box = h('div', { class: 'modal' }, h('div', { class: 'mt' }, title), content, h('div', { class: 'row' }, (buttons || [{ l: 'Close' }]).map((b) => h('div', { class: 'btn' + (b.pri ? ' pri' : ''), onclick: () => { close(); b.f && b.f(); } }, b.l))));
  back.append(box); document.body.append(back); return close;
}
// Field angka (drag untuk ubah, tap untuk ketik)
export function num(o) {
  const { l = '', min = -Infinity, max = Infinity, step = 0.1, prec = 3, unit = '', slider = false, int = false, cb, start } = o; let v = o.v ?? 0;
  const fill = h('div', { class: 'nfill' }); const lab = h('span', { class: 'nl' }, l); const val = h('span', { class: 'nv' });
  const el = h('div', { class: 'num' + (slider ? ' sl' : '') }, fill, lab, val);
  const fmt = (x) => (int ? String(Math.round(x)) : (+x.toFixed(prec)).toString()) + unit;
  const paint = () => { val.textContent = fmt(v); if (slider && isFinite(min) && isFinite(max)) fill.style.width = clamp(((v - min) / (max - min)) * 100, 0, 100) + '%'; };
  const set = (x, fire = true) => { x = clamp(int ? Math.round(x) : x, min, max); v = x; paint(); fire && cb && cb(v); };
  let sx = 0, sv = 0, drag = false, down = false;
  el.addEventListener('pointerdown', (e) => { if (el.classList.contains('editing')) return; down = true; drag = false; sx = e.clientX; sv = v; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => {
    if (!down) return; const dx = e.clientX - sx; if (!drag && Math.abs(dx) > 5) { drag = true; start && start(); }
    if (drag) set(slider && isFinite(min) && isFinite(max) ? sv + (dx / el.offsetWidth) * (max - min) : sv + dx * step * (int ? 0.1 : 0.5));
  });
  el.addEventListener('pointerup', () => {
    if (!down) return; down = false;
    if (!drag) {
      el.classList.add('editing'); const inp = h('input', { class: 'ninp', value: String(+v.toFixed(prec)), inputmode: 'decimal' }); el.append(inp); inp.focus(); inp.select();
      let fin = false; const end = (ok) => { if (fin) return; fin = true; el.classList.remove('editing'); inp.remove(); if (ok) { let t = inp.value.replace(/[^0-9+\-*/().eE]/g, ''); let x; try { x = Function('"use strict";return (' + t + ')')(); } catch (e) { x = NaN; } if (isFinite(x)) { start && start(); set(x); } } };
      inp.addEventListener('blur', () => end(true)); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') end(false); });
    }
  });
  paint(); el.set = (x) => { v = x; paint(); }; el.get = () => v; return el;
}
export function check(label, val, cb) {
  const bx = h('span', { class: 'cbx' + (val ? ' on' : '') }, icon('check', 11));
  const el = h('div', { class: 'chkrow' }, bx, h('span', {}, label));
  el.addEventListener('click', () => { val = !val; bx.classList.toggle('on', val); cb(val); });
  el.set = (v) => { val = v; bx.classList.toggle('on', v); }; return el;
}
export function color(l, val, cb, start) {
  const inp = h('input', { type: 'color', value: val.length === 7 ? val : '#cccccc' });
  inp.addEventListener('input', () => { cb(inp.value); }); inp.addEventListener('pointerdown', () => start && start());
  const el = h('div', { class: 'colrow' }, h('span', { class: 'nl' }, l), inp); el.set = (v) => { inp.value = v; }; return el;
}
export function text(l, val, cb) {
  const inp = h('input', { class: 'txt', value: val }); inp.addEventListener('change', () => cb(inp.value));
  return h('div', { class: 'txtrow' }, l ? h('span', { class: 'nl' }, l) : null, inp);
}
export function btn(label, f, o = {}) { return h('div', { class: 'btn' + (o.pri ? ' pri' : '') + (o.cls ? ' ' + o.cls : ''), onclick: f }, o.i ? icon(o.i, 13) : null, label ? h('span', {}, label) : null); }
export function ibtn(i, title, f, on = false) { const b = h('div', { class: 'ib' + (on ? ' on' : ''), title, onclick: f }, icon(i, 14)); b.setOn = (x) => b.classList.toggle('on', x); return b; }
export function panel(title, body, open = true, id) {
  const head = h('div', { class: 'ph' }, icon(open ? 'chevd' : 'chevr', 10), h('span', {}, title));
  const content = h('div', { class: 'pb' }, body); content.style.display = open ? 'block' : 'none';
  const el = h('div', { class: 'panel' }, head, content);
  head.addEventListener('click', () => { const o = content.style.display === 'none'; content.style.display = o ? 'block' : 'none'; head.firstChild.replaceWith(icon(o ? 'chevd' : 'chevr', 10)); if (id) PSTATE[id] = o; });
  return el;
}
export const PSTATE = {};
export const col2 = (...c) => h('div', { class: 'col' }, c);
export const rowOf = (...c) => h('div', { class: 'rowf' }, c);
export function longpress(el, fn, ms = 500) {
  let t, sx, sy; el.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; t = setTimeout(() => fn(e), ms); });
  const c = () => clearTimeout(t); el.addEventListener('pointerup', c); el.addEventListener('pointercancel', c);
  el.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) c(); });
}
