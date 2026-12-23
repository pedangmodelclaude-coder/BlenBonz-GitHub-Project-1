#!/usr/bin/env python3
"""Membuat public/tutorial.mp4 (+ poster + daftar langkah) untuk Blender Mobile.
Jalankan: python3 tools/make_tutorial.py   (butuh Pillow + ffmpeg)"""
import math, json, subprocess, os, sys
from PIL import Image, ImageDraw, ImageFont

W, H, K, FPS = 960, 432, 2, 15
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FP = '/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf'
_fc = {}
def F(s, b=False):
    k = (s, b)
    if k not in _fc: _fc[k] = ImageFont.truetype(FP % ('-Bold' if b else ''), int(s * K))
    return _fc[k]
def c(h, a=255):
    h = h.lstrip('#'); return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)
BG0, BG1, BG2, BTN, ACC, ORG, TXT, DIM = c('2557d6'), c('eceff7'), c('e7ebf5'), c('dfe4f1'), c('2f6fed'), c('e87d0d'), c('1e273f'), c('586893')
ease = lambda u: u * u * (3 - 2 * u)
lerp = lambda a, b, u: a + (b - a) * u
clamp = lambda v, a=0.0, b=1.0: max(a, min(b, v))
seg = lambda u, a, b: ease(clamp((u - a) / (b - a)))   # sub-interval progress

class Cv:
    def __init__(s):
        s.im = Image.new('RGB', (W * K, H * K), BG0[:3]); s.d = ImageDraw.Draw(s.im, 'RGBA')
    def rect(s, x, y, w, h, fill=None, r=0, outline=None, ow=1):
        b = [x * K, y * K, (x + w) * K, (y + h) * K]
        if r: s.d.rounded_rectangle(b, r * K, fill=fill, outline=outline, width=int(ow * K))
        else: s.d.rectangle(b, fill=fill, outline=outline, width=int(ow * K))
    def text(s, x, y, t, size=9, col=TXT, b=False, anchor='la'):
        if col in (TXT, DIM):
            try:
                px = s.im.getpixel((int(min(max(x, 0), W - 1) * K), int(min(max(y, 0), H - 1) * K)))
                if 0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2] < 150: col = (255, 255, 255, 255)
            except Exception: pass
        s.d.text((x * K, y * K), t, font=F(size, b), fill=col, anchor=anchor)
    def line(s, pts, col=TXT, w=1):
        s.d.line([(x * K, y * K) for x, y in pts], fill=col, width=max(1, int(w * K)), joint='curve')
    def poly(s, pts, fill=None, outline=None, w=1):
        s.d.polygon([(x * K, y * K) for x, y in pts], fill=fill, outline=outline)
        if outline: s.line(pts + [pts[0]], outline, w)
    def circ(s, x, y, r, fill=None, outline=None, w=1):
        s.d.ellipse([(x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K], fill=fill, outline=outline, width=int(w * K))
    def final(s):
        return s.im.resize((W, H), Image.LANCZOS)

# ---------- komponen UI ----------
LOGO = Image.open(os.path.join(ROOT, 'public', 'logo.png')).convert('RGBA')
def paste_logo(cv, x, y, hgt):
    k = hgt * K / LOGO.height; im = LOGO.resize((int(LOGO.width * k), int(LOGO.height * k)), Image.LANCZOS); cv.im.paste(im, (int(x * K), int(y * K)), im)
def logo(cv, x, y, s=1.0, col=ORG):
    pts = [(x + 0 * s, y - 9 * s), (x + 8 * s, y - 4.5 * s), (x + 8 * s, y + 4.5 * s), (x, y + 9 * s), (x - 8 * s, y + 4.5 * s), (x - 8 * s, y - 4.5 * s)]
    cv.line(pts + [pts[0]], col, 1.8 * s); cv.line([pts[5], (x, y), pts[1]], col, 1.5 * s); cv.line([(x, y), (x, y + 9 * s)], col, 1.5 * s); cv.circ(x, y, 2.4 * s, fill=c('4f9beb'))

TABS = ['Layout', 'Modeling', 'Sculpting', 'UV Editing', 'Texture Paint', 'Shading', 'Animation', 'Rendering']
VX0, VY0, VX1, VY1 = 40, 48, 700, 332
def topbar(cv, st):
    cv.rect(0, 0, W, 26, BG0); logo(cv, 15, 13, 0.85)
    x = 32
    for m in ['File', 'Edit', 'Render', 'Window', 'Help']:
        hl = st.get('topmenu') == m
        if hl: cv.rect(x - 4, 3, len(m) * 6.4 + 10, 20, ACC, 4)
        cv.text(x, 13, m, 9, TXT, anchor='lm'); x += len(m) * 6.4 + 14
    cv.rect(x, 5, 1, 16, c('e4e9f4')); x += 8
    for t in TABS:
        on = t == st.get('ws', 'Layout'); w = len(t) * 6 + 16
        if on: cv.rect(x, 4, w, 22, BG2, 4)
        cv.text(x + 8, 14, t, 8.5, TXT if on else DIM, anchor='lm'); x += w + 2
def area_header(cv, st):
    cv.rect(0, 26, VX1 + 10 + 250, 22, BG2); cv.rect(4, 29, 26, 16, BTN, 3); cv.text(10, 37, '▣', 9, TXT, anchor='lm')
    mode = st.get('mode', 'Object Mode'); cv.rect(36, 29, 92, 16, c('e6eaf4'), 3); cv.text(42, 37, mode, 8, TXT, anchor='lm')
    x = 134
    for m in ['View', 'Select', 'Add', 'Mesh' if 'Edit' in mode else 'Object']:
        hl = st.get('hmenu') == m
        if hl: cv.rect(x - 4, 29, len(m) * 6 + 10, 16, ACC, 3)
        cv.text(x, 37, m, 8.5, TXT, anchor='lm'); x += len(m) * 6 + 14
    for i, nm in enumerate(['wire', 'solid', 'prev', 'rend']):
        cv.rect(560 + i * 20, 29, 18, 16, ACC if i == 1 else c('e4e9f4'), 3); cv.circ(569 + i * 20, 37, 4, outline=TXT)
def toolbar(cv, st):
    tools = ['sel', 'cur', 'mov', 'rot', 'scl', 'tra', 'ann', 'mea', 'add']
    cv.rect(3, 51, 30, 21 * len(tools) + 6 + (50 if st.get('edit') else 0), c('eef1f8'), 4)
    for i, t in enumerate(tools):
        y = 54 + i * 21; on = st.get('tool', 'sel') == t
        cv.rect(6, y, 24, 19, ACC if on else c('e8ecf5'), 3); gx, gy = 18, y + 9.5
        if t == 'sel': cv.rect(11, y + 4, 10, 10, None, outline=TXT); cv.poly([(16, y + 9), (24, y + 12), (20, y + 14), (19, y + 17)], fill=TXT)
        elif t == 'cur': cv.circ(gx, gy, 4.5, outline=TXT); cv.line([(gx, gy - 8), (gx, gy - 4)], TXT); cv.line([(gx - 8, gy), (gx - 4, gy)], TXT)
        elif t == 'mov': cv.line([(gx - 7, gy), (gx + 7, gy)], TXT, 1.3); cv.line([(gx, gy - 7), (gx, gy + 7)], TXT, 1.3)
        elif t == 'rot': cv.d.arc([(gx - 6) * K, (gy - 6) * K, (gx + 6) * K, (gy + 6) * K], 40, 330, fill=TXT, width=int(1.5 * K))
        elif t == 'scl': cv.rect(gx - 7, gy - 1, 7, 7, None, outline=TXT); cv.line([(gx, gy - 1), (gx + 7, gy - 8)], TXT)
        elif t == 'tra': cv.circ(gx, gy, 3, outline=TXT); cv.line([(gx - 8, gy), (gx + 8, gy)], TXT); cv.line([(gx, gy - 8), (gx, gy + 8)], TXT)
        elif t == 'ann': cv.line([(gx - 6, gy + 6), (gx + 6, gy - 6)], TXT, 1.6)
        elif t == 'mea': cv.line([(gx - 7, gy + 5), (gx + 7, gy - 5)], TXT, 1.6)
        else: cv.rect(gx - 5, gy - 3, 9, 9, None, outline=TXT); cv.line([(gx + 3, gy - 8), (gx + 3, gy - 3)], TXT)
    if st.get('edit'):
        base = 54 + len(tools) * 21 + 4
        for j in range(2): cv.rect(6, base + j * 22, 24, 20, c('e8ecf5'), 3); cv.rect(12, base + 5 + j * 22, 12, 10, None, outline=TXT)
def grid(cv):
    cv.rect(VX0, VY0, VX1 - VX0, VY1 - VY0, c('e8ebf5'))
    cx, cy = 360, 250
    for i in range(-9, 10):
        a = (cx + i * 38 - 150, cy + 60); b = (cx + i * 38 * 1.0 - 340 * 0 + 0, cy - 58)
        cv.line([(cx + i * 46, cy + 70), (cx + i * 20, cy - 70)], c('dee4f1', 140), 1)
    for j in range(-3, 4):
        yy = cy + j * 22; cv.line([(cx - 330 + abs(j) * 0, yy), (cx + 330, yy)], c('dee4f1', 140), 1)
    cv.line([(cx - 330, cy), (cx + 330, cy)], c('a83c3c', 220), 1.4); cv.line([(cx - 10, cy + 72), (cx + 10, cy - 70)], c('5e9a2a', 220), 1.4)
def shade(base, f):
    return (int(clamp(base[0] * f, 0, 255)), int(clamp(base[1] * f, 0, 255)), int(clamp(base[2] * f, 0, 255)), 255)
def box(cv, cx, cy, sx, sy, sz, yaw, col=(204, 204, 204), sel=False, wire=False, px=0.5):
    pitch = 0.55; cp, sp = math.cos(pitch), math.sin(pitch)
    h = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
    def rot(x, y): return x * math.cos(yaw) - y * math.sin(yaw), x * math.sin(yaw) + y * math.cos(yaw)
    def pr(p):
        xr, yr = rot(p[0] * sx, p[1] * sy); z = p[2] * sz
        return (cx + xr, cy - z * cp - yr * sp), yr
    P = [pr(p) for p in h]
    faces = [([0, 3, 2, 1], (0, 0, -1)), ([4, 5, 6, 7], (0, 0, 1)), ([0, 1, 5, 4], (0, -1, 0)), ([2, 3, 7, 6], (0, 1, 0)), ([0, 4, 7, 3], (-1, 0, 0)), ([1, 2, 6, 5], (1, 0, 0))]
    out = []
    for idx, n in faces:
        nx, ny = rot(n[0], n[1]); nz = n[2]
        if -ny * cp + nz * sp <= 0: continue
        light = 0.62 + 0.28 * nz + 0.18 * nx - 0.1 * ny
        out.append((sum(P[i][1] for i in idx), idx, light))
    out.sort(reverse=True)
    for _, idx, f in out:
        cv.poly([P[i][0] for i in idx], fill=shade(col, f), outline=(ORG if sel else (25, 25, 25, 255)) if not wire else TXT, w=1.8 if sel else 0.8)
    return P
def sphere(cv, cx, cy, r, col=(204, 204, 204), sel=False):
    for i in range(24, 0, -1):
        f = i / 24; rr = r * f; ox = -r * 0.28 * (1 - f); oy = -r * 0.30 * (1 - f)
        cv.circ(cx + ox, cy + oy, rr, fill=shade(col, 0.45 + 0.75 * (1 - f)))
    if sel: cv.circ(cx, cy, r + 1, outline=ORG, w=1.8)
def gizmo(cv, x, y, ang=0.0):
    cv.circ(x, y, 21, fill=c('e7ebf5', 110))
    for lab, col, a in [('Y', '8bdc00', -90 + ang), ('X', 'ff3352', 0 + ang * 0.6), ('Z', '2890ff', -50)]:
        ex, ey = x + 14 * math.cos(math.radians(a)), y + 14 * math.sin(math.radians(a)) * (1 if lab != 'Z' else 1)
        if lab == 'Z': ex, ey = x, y - 15
        cv.line([(x, y), (ex, ey)], c(col), 1.6); cv.circ(ex, ey, 5.2, fill=c(col)); cv.text(ex, ey, lab, 6.5, c('111111'), True, 'mm')
    for dy, ic in [(30, 'z'), (46, 'h'), (62, 'c')]:
        cv.rect(x + 12, y + dy - 5, 18, 16, c('e8ecf5'), 3); cv.circ(x + 21, y + dy + 3, 4.5, outline=TXT)
def right_panels(cv, st):
    cv.rect(712, 48, 248, 120, c('eef0f8')); cv.rect(712, 26, 248, 22, BG2); cv.text(720, 37, 'Outliner', 8.5, DIM, anchor='lm')
    rows = [('Scene Collection', 0, False), ('Collection', 1, False), ('Camera', 2, False), ('Light', 2, False)] + [(n, 2, n == st.get('active')) for n in st.get('objs', ['Cube'])]
    for i, (n, d, a) in enumerate(rows):
        y = 52 + i * 15
        if a: cv.rect(712, y - 1, 248, 14, ACC)
        cv.text(722 + d * 10, y + 6, n, 8, TXT if a or d else DIM, anchor='lm')
    cv.rect(712, 168, 248, 22, BG2); tabs = ['tool', 'render', 'out', 'scene', 'world', 'obj', 'mod', 'data', 'mat']
    pt = st.get('ptab', 'obj'); cv.text(720, 179, {'obj': 'Object', 'mod': 'Modifiers', 'mat': 'Material'}.get(pt, 'Object'), 8.5, TXT, anchor='lm')
    cv.rect(712, 190, 22, 142, c('eff2f8'))
    for i, t in enumerate(tabs):
        on = t == pt; cv.rect(714, 192 + i * 15, 18, 13, c('e2e7f3') if on else None, 3); cv.circ(723, 198.5 + i * 15, 3.5, outline=ORG if on else DIM)
    cv.rect(734, 190, 226, 142, c('eef0f8'))
    if pt == 'obj':
        cv.text(742, 200, 'Transform', 8, DIM)
        for r, lab in enumerate(['Location X', 'Rotation X', 'Scale X']):
            cv.rect(742, 210 + r * 24, 208, 18, BTN, 3); cv.text(750, 219 + r * 24, lab, 8, TXT, anchor='lm'); cv.text(940, 219 + r * 24, st.get('val%d' % r, '0 m'), 8, TXT, anchor='rm')
    elif pt == 'mod':
        cv.rect(742, 198, 208, 18, BTN, 3); cv.text(750, 207, 'Add Modifier', 8, TXT, anchor='lm')
        if st.get('subsurf'):
            cv.rect(742, 224, 208, 20, BG2, 3); cv.text(750, 234, 'Subdivision Surface', 8, TXT, anchor='lm')
            cv.rect(742, 248, 208, 18, ACC, 3, ); cv.text(750, 257, 'Levels Viewport', 8, TXT, anchor='lm'); cv.text(940, 257, '2', 8, TXT, anchor='rm')
    elif pt == 'mat':
        cv.text(742, 200, 'Surface (Principled BSDF)', 8, DIM); cv.rect(742, 210, 208, 18, BTN, 3); cv.text(750, 219, 'Base Color', 8, TXT, anchor='lm')
        col = st.get('mcol', (204, 204, 204)); cv.rect(850, 212, 96, 14, (col[0], col[1], col[2], 255), 3)
        for r, lab in enumerate(['Metallic', 'Roughness']): cv.rect(742, 234 + r * 22, 208, 18, BTN, 3); cv.text(750, 243 + r * 22, lab, 8, TXT, anchor='lm')
def timeline(cv, st):
    y0 = 332; cv.rect(0, y0, W, 84, c('eef0f8')); cv.rect(0, y0, W, 18, BG2)
    for i, ic in enumerate(['|<', '<', '>', '>|']): cv.rect(6 + i * 22, y0 + 2, 20, 14, c('e4e9f4') if not (i == 2 and st.get('playing')) else ACC, 3); cv.text(16 + i * 22, y0 + 9, ic, 7, TXT, anchor='mm')
    cv.text(110, y0 + 9, 'Frame', 8, DIM, anchor='lm'); cv.rect(142, y0 + 2, 40, 14, BTN, 3); cv.text(162, y0 + 9, str(int(st.get('frame', 1))), 8, TXT, anchor='mm')
    cv.rect(188, y0 + 2, 18, 14, ORG if st.get('autokey') else c('e4e9f4'), 3); cv.circ(197, y0 + 9, 3.5, fill=TXT)
    for f in range(0, 61, 10):
        x = 40 + f * 14; cv.line([(x, y0 + 20), (x, y0 + 82)], c('e8ecf5'), 1); cv.text(x + 3, y0 + 27, str(max(1, f)), 7, DIM, anchor='lm')
    for f in st.get('keys', []): x = 40 + f * 14; cv.poly([(x, y0 + 48), (x + 5, y0 + 53), (x, y0 + 58), (x - 5, y0 + 53)], fill=c('e6b24a'), outline=(0, 0, 0, 255))
    px = 40 + st.get('frame', 1) * 14; cv.line([(px, y0 + 18), (px, y0 + 84)], ACC, 1.6); cv.rect(px - 11, y0 + 18, 22, 11, ACC); cv.text(px, y0 + 24, str(int(st.get('frame', 1))), 7, (255, 255, 255, 255), anchor='mm')
def statusbar(cv, st):
    cv.rect(0, 416, W, 16, BG0); cv.text(8, 424, st.get('mode', 'Object Mode'), 7.5, DIM, anchor='lm'); cv.text(120, 424, st.get('active', 'Cube'), 7.5, DIM, anchor='lm')
def popup(cv, x, y, items, hi=None, wd=130):
    cv.rect(x + 2, y + 3, wd, len(items) * 17 + 6, (0, 0, 0, 120), 5); cv.rect(x, y, wd, len(items) * 17 + 6, c('f3f5fa'), 5, c('b8c7ea'))
    for i, t in enumerate(items):
        yy = y + 3 + i * 17
        if hi == i: cv.rect(x + 2, yy, wd - 4, 16, ACC, 3)
        cv.text(x + 9, yy + 8, t, 8.2, (255, 255, 255, 255) if hi == i else TXT, anchor='lm')
        if t.endswith('>'): cv.text(x + wd - 10, yy + 8, '›', 9, DIM, anchor='mm')
def finger(cv, x, y, press=0.0):
    cv.circ(x, y, 15 + 4 * press, fill=(47, 111, 237, int(70 + 60 * press)), outline=(47, 111, 237, 230), w=1.6); cv.circ(x, y, 4, fill=(47, 111, 237, 255))
def pulse(cv, x, y, w, h, u):
    a = int(120 + 120 * abs(math.sin(u * 9))); cv.rect(x - 3, y - 3, w + 6, h + 6, None, 6, (255, 140, 0, a), 2.2)
def editor(cv, st):
    topbar(cv, st); area_header(cv, st); grid(cv); toolbar(cv, st); right_panels(cv, st); timeline(cv, st); statusbar(cv, st)
def caption(cv, n, total, title, lines):
    cv.rect(0, 352, W, 80, (22, 52, 130, 240)); cv.rect(0, 352, W, 2, ORG)
    cv.rect(14, 361, 86, 16, ORG, 8); cv.text(57, 369, 'Langkah %d/%d' % (n, total), 8, c('111111'), True, 'mm')
    cv.text(110, 369, title, 12.5, (255, 255, 255, 255), True, 'lm')
    for i, l in enumerate(lines): cv.text(16, 388 + i * 15, l, 9.5, (226, 236, 255, 255))

# ---------- Definisi langkah ----------
TOTAL = 14
CUBE = (360, 218)
def cube_default(st, yaw=0.62, sel=False, pos=(0, 0), col=(204, 204, 204), size=1.0, ext=0, sub=0):
    x, y = CUBE[0] + pos[0], CUBE[1] + pos[1]
    if sub > 0.5: sphere(st['_cv'], x, y - 8, 52 * size, col, sel)
    else:
        box(st['_cv'], x, y, 46 * size, 46 * size, 46 * size, yaw, col, sel)
        if ext > 0: box(st['_cv'], x, y - 46 * size - ext * 0.5, 22 * size, 22 * size, ext * 0.5 + 6, yaw, col, sel)

def S1(cv, u):  # layar awal
    cv.rect(0, 0, W, H, c('eef3fc'))
    for i in range(14): cv.circ(100 + i * 70, 40 + (i % 3) * 120, 90, fill=(255, 255, 255, 3))
    cv.rect(150, 26, 660, 292, c('eef0f8'), 10, c('b8c7ea')); paste_logo(cv, 172, 34, 84); cv.text(262, 70, 'BlenBonz', 24, TXT, True); cv.text(264, 96, 'Lightweight 3D creation suite', 9, DIM)
    cv.text(176, 128, 'New File', 10, DIM)
    names = ['General', '2D Animation', 'Sculpting', 'VFX', 'Video Editing']
    for i, n in enumerate(names):
        x = 176 + i * 124; cv.rect(x, 140, 112, 74, c('e8ecf5'), 6, ACC if i == 0 and u > 0.5 else None, 2.5); cv.rect(x + 40, 160, 32, 32, None, 3, TXT, 1.5); cv.text(x + 56, 232, n, 9, TXT, anchor='mm')
    cv.text(176, 256, 'Open', 10, DIM); cv.rect(176, 268, 140, 22, BTN, 4); cv.text(246, 279, 'Open...', 9, TXT, anchor='mm'); cv.rect(330, 268, 150, 22, ACC, 4); cv.text(405, 279, '▶  Video Tutorial', 9, TXT, anchor='mm')
    fx = lerp(700, 232, seg(u, 0.0, 0.5)); fy = lerp(360, 178, seg(u, 0.0, 0.5)); finger(cv, fx, fy, seg(u, 0.5, 0.7) * (1 - seg(u, 0.8, 1)))
    if u < 0.5: pulse(cv, 176, 140, 112, 74, u)
def S2(cv, u):  # rotasi ke horizontal
    cv.rect(0, 0, W, H, c('eef3fc'))
    a = seg(u, 0.1, 0.55) * 90; w0, h0 = 120, 214
    cx, cy = 480, 190; ang = math.radians(a)
    pts = [(-w0 / 2, -h0 / 2), (w0 / 2, -h0 / 2), (w0 / 2, h0 / 2), (-w0 / 2, h0 / 2)]
    rp = [(cx + x * math.cos(ang) - y * math.sin(ang), cy + x * math.sin(ang) + y * math.cos(ang)) for x, y in pts]
    cv.poly(rp, fill=c('111111'), outline=c('303e63'), w=3); logo(cv, cx, cy, 1.6)
    cv.text(480, 305, '↻', 40, ORG, True, 'mm') if u < 0.7 else None
    if u > 0.7:
        cv.rect(0, 0, W, H, (238, 243, 252, int(255 * (1 - seg(u, 0.7, 1)))))
def S3(cv, u):  # kenal layar
    st = {'_cv': cv, 'active': 'Cube', 'ws': 'Layout'}; editor(cv, st); cube_default(st)
    labs = [('Top bar + Workspace', 300, 13, 300, 62), ('Toolbar', 18, 120, 120, 120), ('3D Viewport', 360, 150, 400, 128), ('Outliner', 840, 100, 760, 100), ('Properties', 850, 250, 780, 270), ('Timeline', 480, 372, 480, 346)]
    k = clamp(u * len(labs) * 1.15, 0, len(labs))
    for i, (t, ax, ay, tx, ty) in enumerate(labs):
        if i < k:
            a = int(255 * clamp(k - i)); w = len(t) * 6.4 + 16
            cv.line([(tx, ty), (ax, ay)], (255, 140, 0, a), 1.6); cv.circ(ax, ay, 3, fill=(255, 140, 0, a)); cv.rect(tx - w / 2, ty - 9, w, 18, (255, 140, 0, a), 4); cv.text(tx, ty, t, 8.5, (20, 20, 20, a), True, 'mm')
def S4(cv, u):  # navigasi
    yaw = 0.62 + seg(u, 0.1, 0.5) * 1.1; st = {'_cv': cv, 'active': 'Cube'}; editor(cv, st); sc = 1 + 0.35 * seg(u, 0.62, 0.95); cube_default(st, yaw, size=sc); gizmo(cv, 660, 90, seg(u, 0.1, 0.5) * 40)
    if u < 0.55:
        fx = lerp(662, 640, seg(u, 0.1, 0.5)); fy = lerp(86, 100, seg(u, 0.1, 0.5)); finger(cv, fx, fy, 1); pulse(cv, 637, 66, 48, 48, u); cv.text(540, 76, 'Geser gizmo = orbit', 9, (30, 80, 220, 255), True, 'rm')
    else:
        d = seg(u, 0.62, 0.95) * 70; finger(cv, 360 - 30 - d, 210 + d * 0.3, 1); finger(cv, 360 + 30 + d, 190 - d * 0.3, 1); cv.text(360, 112, 'Dua jari: cubit = zoom, geser = pan', 9.5, (30, 80, 220, 255), True, 'mm')
def S5(cv, u):  # pilih objek
    st = {'_cv': cv, 'active': 'Cube' if u > 0.55 else '', 'tool': 'sel'}; editor(cv, st); cube_default(st, sel=u > 0.55)
    if u < 0.55: pulse(cv, 6, 54, 24, 19, u); finger(cv, lerp(300, 18, seg(u, 0, 0.4)), lerp(240, 64, seg(u, 0, 0.4)), 0.6)
    else: finger(cv, lerp(18, 362, seg(u, 0.55, 0.8)), lerp(64, 205, seg(u, 0.55, 0.8)), 1 if u > 0.8 else 0)
    if u > 0.8: cv.text(360, 112, 'Objek terpilih (garis oranye)', 9.5, (30, 80, 220, 255), True, 'mm')
def S6(cv, u):  # transform
    mv = seg(u, 0.3, 0.7); st = {'_cv': cv, 'active': 'Cube', 'tool': 'mov', 'val0': '%.2f m' % (mv * 2.4)}; editor(cv, st); pos = (mv * 140, 0)
    cube_default(st, sel=True, pos=pos); gx, gy = CUBE[0] + pos[0], CUBE[1] + pos[1] - 20
    cv.line([(gx, gy), (gx + 70, gy)], c('ff3352'), 2.4); cv.poly([(gx + 70, gy - 6), (gx + 84, gy), (gx + 70, gy + 6)], fill=c('ff3352')); cv.line([(gx, gy), (gx, gy - 70)], c('2890ff'), 2.4); cv.poly([(gx - 6, gy - 70), (gx, gy - 84), (gx + 6, gy - 70)], fill=c('2890ff')); cv.line([(gx, gy), (gx - 30, gy + 22)], c('8bdc00'), 2.4)
    finger(cv, lerp(gx + 40 - 140 * 0, CUBE[0] + 40 + mv * 140, 1), gy, 1 if 0.25 < u < 0.75 else 0)
    cv.text(480, 76, 'Move / Rotate / Scale: tarik panah gizmo', 9.5, (30, 80, 220, 255), True, 'mm')
    cv.text(480, 96, 'Scale: sisi seberang diam (Pivot = Stretch). Snap = ikon magnet', 8.5, c('212b44'), False, 'mm')
def S7(cv, u):  # tambah objek
    st = {'_cv': cv, 'active': 'Cube' if u < 0.8 else 'Sphere', 'hmenu': 'Add' if u < 0.7 else None, 'objs': ['Cube'] + (['Sphere'] if u >= 0.8 else [])}; editor(cv, st); cube_default(st, pos=(-90, 0) if u > 0.8 else (0, 0), size=1)
    if u > 0.8: sphere(cv, 480, 210, 44, sel=True)
    if u < 0.7:
        cv.rect(214, 30, 70, 16, ACC, 3); items = ['Mesh  >', 'Light  >', 'Camera', 'Empty  >']; popup(cv, 210, 48, items, 0 if u < 0.35 else 0, 110)
        if u > 0.35: popup(cv, 322, 50, ['Plane', 'Cube', 'Circle', 'UV Sphere', 'Ico Sphere', 'Cylinder', 'Cone', 'Torus'], 3, 110)
        finger(cv, lerp(230, 360, seg(u, 0.1, 0.55)), lerp(40, 118, seg(u, 0.1, 0.55)), 1)
    else:
        cv.rect(46, 262, 190, 62, c('2b2bee', 0) if False else c('eef0f8'), 4, c('b8c7ea')); cv.rect(46, 262, 190, 16, BG2, 4); cv.text(54, 270, '▾ Add UV Sphere', 8, TXT, anchor='lm')
        for i, l in enumerate(['Segments  32', 'Rings  16']): cv.rect(52, 282 + i * 19, 178, 16, BTN, 3); cv.text(60, 290 + i * 19, l, 8, TXT, anchor='lm')
        cv.text(480, 76, 'Panel kiri-bawah: ubah ukuran/segmen terakhir', 9, (30, 80, 220, 255), True, 'mm')
def S8(cv, u):  # edit mode + extrude
    edit = u > 0.3; ext = seg(u, 0.7, 0.95) * 38
    st = {'_cv': cv, 'mode': 'Edit Mode' if edit else 'Object Mode', 'edit': edit, 'active': 'Cube', 'hmenu': None, 'tool': 'sel'}; editor(cv, st)
    cube_default(st, sel=not edit, ext=ext)
    if edit:
        P = box(cv, CUBE[0], CUBE[1], 46, 46, 46, 0.62, (204, 204, 204), False, True)
        top = [P[i][0] for i in (4, 5, 6, 7)]
        if u > 0.5 and ext < 1: cv.poly([(x, y - ext) for x, y in top], fill=(255, 140, 0, 110))
        for i, (p, _) in enumerate(P): cv.circ(p[0], p[1] - (ext if i >= 4 else 0), 3, fill=ORG if (i >= 4 and u > 0.5) else (10, 10, 10, 255))
    if u < 0.3:
        cv.rect(36, 29, 92, 16, ACC, 3); popup(cv, 36, 47, ['Object Mode', 'Edit Mode', 'Sculpt Mode', 'Texture Paint'], 1, 100); finger(cv, 80, lerp(36, 66, seg(u, 0.0, 0.25)), 1)
    elif u < 0.7: cv.text(480, 76, 'Face Select + tap sisi atas', 9.5, (30, 80, 220, 255), True, 'mm'); finger(cv, CUBE[0], CUBE[1] - 54, 1 if u > 0.55 else 0)
    else: pulse(cv, 6, 54 + 9 * 21 + 4, 24, 20, u); cv.text(480, 76, 'Extrude Region: sisi menjadi tebal', 9.5, (30, 80, 220, 255), True, 'mm')
def S9(cv, u):  # modifier
    sub = seg(u, 0.55, 0.8)
    st = {'_cv': cv, 'active': 'Cube', 'ptab': 'mod', 'subsurf': u > 0.62}; editor(cv, st); cube_default(st, sel=True, sub=1 if u > 0.66 else 0, size=1.0)
    if u < 0.4: pulse(cv, 714, 192 + 6 * 15, 18, 13, u); finger(cv, lerp(600, 723, seg(u, 0, 0.4)), lerp(250, 291, seg(u, 0, 0.4)), 0.6)
    elif u < 0.62: popup(cv, 742, 214, ['Subdivision Surface', 'Mirror', 'Array', 'Solidify', 'Displace'], 0, 150); finger(cv, 790, 228, 1)
    else: cv.text(480, 76, 'Kubus menjadi halus (bulat) tanpa merusak mesh asli', 9, (30, 80, 220, 255), True, 'mm')
def S10(cv, u):  # material
    k = seg(u, 0.35, 0.8); col = (int(lerp(204, 232, k)), int(lerp(204, 70, k)), int(lerp(204, 50, k)))
    st = {'_cv': cv, 'active': 'Cube', 'ptab': 'mat', 'mcol': col}; editor(cv, st); cube_default(st, sel=True, col=col, sub=1)
    pulse(cv, 714, 192 + 8 * 15, 18, 13, u) if u < 0.3 else None; finger(cv, lerp(600, 880, seg(u, 0, 0.35)), lerp(250, 219, seg(u, 0, 0.35)), 1 if u > 0.3 else 0)
    cv.text(480, 76, 'Properties → Material → Base Color', 9.5, (30, 80, 220, 255), True, 'mm')
def S11(cv, u):  # animasi
    f = 1 if u < 0.25 else lerp(1, 40, seg(u, 0.55, 0.95)); keys = ([1] if u > 0.2 else []) + ([40] if u > 0.5 and u < 0.55 or u >= 0.95 else [])
    x = lerp(0, 150, seg(u, 0.55, 0.95)) if u > 0.5 else (150 if False else 0)
    if 0.25 <= u < 0.5: x = 150 * seg(u, 0.25, 0.4)
    if u >= 0.5: x = 150 * (1 - seg(u, 0.5, 0.95))
    fr = 1 if u < 0.4 else (40 if u < 0.5 else lerp(40, 1, seg(u, 0.5, 0.95)))
    kk = [1] if u > 0.18 else []
    if u > 0.45: kk = [1, 40]
    st = {'_cv': cv, 'active': 'Cube', 'frame': fr, 'keys': kk, 'playing': u > 0.5, 'autokey': False}; editor(cv, st); cube_default(st, sel=True, pos=(x, 0), col=(232, 70, 50), sub=1)
    msg = 'Frame 1: geser Cube lalu tekan Insert Keyframe' if u < 0.3 else ('Frame 40: pindahkan Cube, Insert Keyframe lagi' if u < 0.5 else 'Tekan Play: Cube bergerak sesuai keyframe')
    cv.text(480, 76, msg, 9.5, (30, 80, 220, 255), True, 'mm')
    if u < 0.5: pulse(cv, 6, 334, 100, 16, u)
def S12(cv, u):  # render
    st = {'_cv': cv, 'active': 'Cube', 'topmenu': 'Render' if u < 0.4 else None}; editor(cv, st); cube_default(st, sel=True, col=(232, 70, 50), sub=1)
    if u < 0.4: popup(cv, 66, 24, ['Render Image', 'Render Animation', 'View Render'], 0, 130); finger(cv, 92, lerp(60, 40, seg(u, 0.1, 0.35)), 1)
    elif u < 0.55: cv.text(480, 200, 'Rendering...', 20, (255, 255, 255, 255), True, 'mm')
    else:
        cv.rect(0, 0, W, H, c('eef3fc')); cv.rect(0, 0, W, 24, BG2); cv.text(10, 12, 'Render Result  960x540', 9, TXT, anchor='lm'); cv.rect(800, 3, 70, 18, BTN, 3); cv.text(835, 12, 'Save', 8.5, TXT, anchor='mm'); cv.rect(878, 3, 70, 18, BTN, 3); cv.text(913, 12, 'Close', 8.5, TXT, anchor='mm')
        cv.rect(180, 40, 600, 300, c('050505')); sphere(cv, 480, 190, 90, (232, 70, 50)); cv.rect(180, 300, 600, 40, (255, 255, 255, 10))
        if u > 0.75: pulse(cv, 800, 3, 70, 18, u); finger(cv, 835, 14, 1)
def S13(cv, u):  # simpan
    st = {'_cv': cv, 'active': 'Cube', 'topmenu': 'File'}; editor(cv, st); cube_default(st, sel=True, col=(232, 70, 50), sub=1)
    popup(cv, 30, 24, ['New  >', 'Open...', 'Open Recent  >', 'Rename Project', 'Save', 'Import  >', 'Export  >', 'Quit to Home'], 4 if u > 0.3 else None, 150); finger(cv, 70, lerp(60, 112, seg(u, 0.1, 0.4)), 1)
    if u > 0.55: popup(cv, 184, 112, ['Wavefront (.obj)', 'glTF 2.0 (.glb)', 'STL (.stl)'], 1, 130)
    cv.text(480, 76, 'Project tersimpan otomatis. Simpan sebagai: .bbz .glb .obj .rbxmx .ply .stl', 9, (30, 80, 220, 255), True, 'mm')
def S14(cv, u):  # server MCP
    cv.rect(0, 0, W, H, c('eef3fc'))
    if u < 0.5:
        st = {'_cv': cv, 'active': 'Cube'}; editor(cv, st); cube_default(st, sel=True, col=(232, 70, 50), sub=1)
        popup(cv, 6, 24, ['3D Viewport', 'Outliner', 'Properties', 'Timeline', 'UV Editor', 'Shader Editor', 'Server MCP', 'Tutorial'], 6, 150); finger(cv, 60, lerp(60, 160, seg(u, 0.05, 0.4)), 1 if u > 0.4 else 0)
        pulse(cv, 6, 3, 18, 20, u)
    else:
        cv.rect(0, 0, W, H, c('eef3fc'))
        cv.rect(40, 20, 420, 318, c('eceff7'), 8, c('b8c7ea')); cv.text(56, 40, 'Server MCP', 14, TXT, True); cv.circ(430, 38, 5, fill=c('55d96a')); cv.text(420, 38, 'Online', 8.5, c('55d96a'), True, 'rm')
        cv.text(56, 66, 'MCP URL (salin ke konektor AI)', 8.5, DIM); cv.rect(56, 76, 390, 22, c('f2f4f9'), 4, c('111111')); cv.text(64, 87, 'https://a1b2c3d4e5.lhr.life/mcp/9f3c…', 8.5, TXT, anchor='lm')
        cv.rect(56, 106, 120, 22, ACC, 4); cv.text(116, 117, 'Copy URL', 9, TXT, True, 'mm'); cv.rect(184, 106, 120, 22, BTN, 4); cv.text(244, 117, 'Share', 9, TXT, anchor='mm'); cv.rect(312, 106, 134, 22, BTN, 4); cv.text(379, 117, 'Turn OFF', 9, TXT, anchor='mm')
        cv.text(56, 150, 'URL ini milik perangkatmu sendiri (otomatis, tanpa setting)', 8.5, c('25304c')); cv.text(56, 168, '1. Tekan Copy URL', 8.5, c('25304c')); cv.text(56, 186, '2. Di AI: Settings → Connectors → Add custom', 8.5, c('25304c')); cv.text(56, 204, '    connector → tempel URL (selesai)', 8.5, c('25304c'))
        cv.text(56, 228, 'Tetap buka app di editor saat AI bekerja.', 8.5, (30, 80, 220, 255))
        cv.rect(500, 20, 420, 318, c('f5f1ea'), 8); cv.text(520, 40, 'AI Assistant  ·  Connectors', 11, c('222222'), True); cv.rect(520, 56, 380, 22, c('ffffff'), 4, c('cccccc')); cv.text(528, 67, 'https://a1b2c3d4e5.lhr.life/mcp/9f3c…', 8.5, c('333333'), anchor='lm') if u > 0.62 else None
        cv.rect(520, 88, 120, 22, c('c96442'), 4); cv.text(580, 99, 'Add', 9, (255, 255, 255, 255), True, 'mm')
        if u > 0.82:
            cv.rect(520, 126, 380, 90, c('ffffff'), 6, c('212b44')); cv.text(530, 142, 'Buatkan kubus merah dan sphere di atasnya', 8.5, c('333333')); cv.text(530, 162, '✔ add_primitive → Cube', 8.5, c('2a8a3a')); cv.text(530, 178, '✔ set_material → merah', 8.5, c('2a8a3a')); cv.text(530, 194, '✔ add_primitive → UV Sphere', 8.5, c('2a8a3a'))
            box(cv, 640, 290, 26, 26, 26, 0.6, (232, 70, 50)); sphere(cv, 640, 238, 20, (210, 210, 210))
        finger(cv, lerp(116, 580, seg(u, 0.5, 0.7)), lerp(117, 99, seg(u, 0.5, 0.7)), 1 if 0.55 < u < 0.7 else 0)
def S15(cv, u):  # penutup
    cv.rect(0, 0, W, H, c('eef3fc')); paste_logo(cv, 396, 30, 200); cv.text(480, 262, 'Selamat mencoba!', 24, TXT, True, 'mm'); cv.text(480, 292, 'Buka lagi video ini kapan saja: Home → Video Tutorial, atau logo → Tutorial', 10, DIM, False, 'mm')

STEPS = [  # (fungsi, durasi, judul, baris keterangan)
    (S1, 6.0, 'Buka aplikasi & buat file', ['Di layar awal pilih template New File → General.', 'Tombol Video Tutorial ada di sini kapan pun kamu butuh.']),
    (S2, 4.5, 'Layar otomatis horizontal', ['Begitu masuk editor, layar berputar sendiri ke mode horizontal.', 'Kembali ke Home, layar bebas lagi.']),
    (S3, 8.0, 'Kenali tampilan editor', ['Top bar & Workspace di atas, Toolbar di kiri, 3D Viewport di tengah,', 'Outliner & Properties di kanan, Timeline di bawah. Garis pemisah bisa digeser.']),
    (S4, 7.0, 'Navigasi viewport', ['Geser gizmo X/Y/Z untuk orbit; tap sumbu untuk view Front/Top/dll.', 'Dua jari: cubit untuk zoom dan geser untuk pan. Tombol tangan/kaca pembesar juga bisa digeser.']),
    (S5, 6.0, 'Memilih objek', ['Pilih tool Select Box, lalu tap objek. Seret untuk memilih banyak sekaligus.', 'Tombol Set / Extend / Subtract / Invert di header mengatur cara memilih.']),
    (S6, 7.0, 'Memindah, memutar, memperbesar', ['Pilih tool Move / Rotate / Scale, lalu tarik handle gizmo pada objek.', 'Pivot "Stretch (Opposite Side)": saat Scale, hanya sisi yang ditarik bergerak, sisi seberang diam.']),
    (S7, 7.0, 'Menambah objek', ['Add → Mesh → pilih bentuk (Cube, UV Sphere, Cylinder, Monkey, dll).', 'Panel Adjust Last Operation membuat kamu bisa ubah ukuran langsung.']),
    (S8, 8.0, 'Edit Mode: bentuk mesh', ['Mode menu → Edit Mode. Pilih Vertex / Edge / Face di header.', 'Tombol Extrude, Inset, Loop Cut ada di toolbar kiri.']),
    (S9, 7.0, 'Modifier (non-destruktif)', ['Properties → ikon kunci pas → Add Modifier → Subdivision Surface.', 'Ada juga Mirror, Array, Solidify, Displace, Smooth, Weld.']),
    (S10, 6.0, 'Material & warna', ['Properties → ikon bola (Material) → New → ubah Base Color, Metallic, Roughness.', 'Lihat hasilnya di mode Material Preview atau Rendered.']),
    (S11, 8.0, 'Animasi dengan keyframe', ['Pada frame 1 tekan Insert Keyframe, pindah ke frame 40, geser objek, Insert lagi.', 'Tekan Play di Timeline. Auto Keying (titik merah) membuat keyframe otomatis.']),
    (S12, 8.0, 'Render gambar', ['Menu Render → Render Image. Atur resolusi di Properties → Output.', 'Tekan Save pada hasil render untuk menyimpan atau membagikan PNG.']),
    (S13, 7.0, 'Simpan & ekspor', ['Project tersimpan otomatis dan muncul di Project Saya di layar awal.', 'File → Simpan sebagai: GLB, OBJ, RBXMX (Roblox), PLY (berwarna), atau STL.']),
    (S14, 10.0, 'Server MCP: sambungkan ke AI', ['Tap logo di pojok kiri atas → Server MCP → Copy URL.', 'Tempel URL di konektor AI (Add custom connector) agar AI bisa membuat objek untukmu.']),
]
def main():
    os.makedirs(os.path.join(ROOT, 'public'), exist_ok=True)
    out = os.path.join(ROOT, 'public', 'tutorial.mp4')
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H), '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '27', '-pix_fmt', 'yuv420p', '-profile:v', 'main', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    t = 0.0; steps = []; poster_done = False
    for n, (fn, dur, title, lines) in enumerate(STEPS, 1):
        steps.append({'t': round(t, 2), 'title': title, 'text': ' '.join(lines)})
        nf = int(dur * FPS)
        for i in range(nf):
            u = i / max(1, nf - 1); cv = Cv(); fn(cv, u)
            a = 1.0
            caption(cv, n, len(STEPS), title, lines)
            img = cv.final()
            if i < 6 and n > 1:  # fade-in kecil antar langkah
                img = Image.blend(Image.new('RGB', (W, H), (20, 20, 20)), img, (i + 1) / 7)
            if not poster_done and n == 1 and i == int(nf * 0.45):
                img.save(os.path.join(ROOT, 'public', 'tutorial_poster.jpg'), quality=85); poster_done = True
            ff.stdin.write(img.tobytes())
        t += nf / FPS
    # penutup
    nf = int(4 * FPS); steps.append({'t': round(t, 2), 'title': 'Selesai', 'text': 'Selamat mencoba!'})
    for i in range(nf):
        cv = Cv(); S15(cv, i / (nf - 1)); ff.stdin.write(cv.final().tobytes())
    ff.stdin.close(); ff.wait(); total = t + 4
    json.dump({'duration': round(total, 2), 'steps': steps}, open(os.path.join(ROOT, 'src', 'tutorial_steps.json'), 'w'), ensure_ascii=False, indent=1)
    print('OK', out, round(total, 1), 's', os.path.getsize(out) // 1024, 'KB')
if __name__ == '__main__':
    main()
