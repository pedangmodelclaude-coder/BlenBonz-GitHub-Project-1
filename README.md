# BlenBonz

Editor 3D ringan bergaya Blender untuk Android (three.js + Capacitor). Ikon semuanya SVG buatan sendiri (tanpa emoji), warna UI mengikuti tema gelap Blender.

## Fitur
- Layar awal (New File: General, 2D Animation, Sculpting, VFX, Video Editing / Open / Recent / Recover Last Session)
- Masuk editor = layar otomatis **horizontal** (keluar ke Home = bebas)
- Top bar: File, Edit, Render, Window, Help + 11 Workspace (Layout, Modeling, Sculpting, UV Editing, Texture Paint, Shading, Animation, Rendering, Compositing, Geometry Nodes, Scripting)
- Area bisa diganti tipenya (3D Viewport, Outliner, Properties, Timeline, Dope Sheet, UV Editor, Image Editor, Shader Editor, Compositor, Geometry Node Editor, Text Editor, Python Console) dan splitter bisa digeser
- 3D Viewport: orbit lewat axis gizmo, pan/zoom, view Front/Back/Right/Left/Top/Bottom/Camera, Perspective/Ortho, Wireframe/Solid/Material Preview/Rendered, X-Ray, Overlays, N-panel, panel "Adjust Last Operation"
- Tools: Select Box (Set/Extend/Subtract/Invert), Cursor, Move/Rotate/Scale/Transform gizmo, Annotate, Measure, Add Cube, Snap, Proportional Editing, Pivot, Orientation
- Add: Plane, Cube, Circle, UV Sphere, Ico Sphere, Cylinder, Cone, Torus, Grid, Monkey, Light (Point/Sun/Spot/Area), Camera, Empty
- Edit Mode: vertex/edge/face, Extrude, Inset, Loop Cut, Subdivide, Delete, Merge, Fill, Duplicate, Separate, Flip, Smooth, Select Linked/More/Less/Loop
- Modifier: Subdivision Surface, Mirror, Array, Solidify, Triangulate, Displace, Smooth, Weld
- Sculpt Mode (Draw, Clay, Smooth, Inflate, Grab, Flatten, Pinch, Crease + simetri XYZ), Texture Paint, UV Editor
- Material (Principled BSDF) + Shader Editor, Compositor (filter), Geometry Nodes, Timeline/Dope Sheet + keyframe, Render Image/Animation, Python-mini console
- Undo/Redo, auto-save, Save (.bmob), Import OBJ, Export OBJ/GLB/STL

## Tutorial & Server MCP
- **Video Tutorial** (14 langkah, ±1,5 menit, daftar langkah bisa diketuk): tombol di Home, menu Help, dan menu logo (pojok kiri atas). Video dibuat oleh `tools/make_tutorial.py` -> `public/tutorial.mp4`.
- **Server MCP** (ada di dalam app, tanpa server buatanmu): tap logo di kiri atas -> *Server MCP* -> tunggu beberapa detik sampai URL muncul -> **Copy URL** -> tempel di konektor AI (Add custom connector). URL dibuat otomatis oleh tiap perangkat (server MCP lokal + tunnel SSH gratis tanpa akun: localhost.run, cadangan pinggy). Jaga app tetap terbuka di editor. Bila URL berubah (setelah app dimulai ulang), salin lagi.
- Scale: Pivot **Stretch (Opposite Side)** (default) membuat hanya sisi yang ditarik yang bergerak.

## Build APK lewat GitHub
1. Upload isi folder ini ke repo GitHub (branch `main`).
2. Buka tab **Actions** > **Build APK** > tunggu hijau (atau tekan *Run workflow*).
3. Unduh artifact **BlenderMobile-apk** > ekstrak > pasang `BlenderMobile.apk`.
(Tag `v1.0` juga akan membuat Release berisi APK.)

## Jalankan lokal
```
npm install
npm run dev
```

## Baru di 1.1
- **Project Saya** di layar awal: simpan otomatis (tetap ada walau HP mati), ganti nama, duplikat, hapus.
- **Simpan sebagai**: .bbz, .glb, .obj+.mtl, .rbxmx (Roblox, 1 m = 4 stud), .ply, .stl. File masuk ke Download/BlenBonz.
- Izin penyimpanan diminta saat pertama dibuka; tombol kembali di ruang edit meminta konfirmasi.
- Server MCP tetap hidup saat pindah aplikasi (notifikasi aktif). Izinkan notifikasi dan "abaikan penghemat baterai".
- Alat AI: batch, add_tube, add_lathe, edit_mesh, get_mesh, mirror_object, join_objects, screenshot dari depan/samping/atas/iso.
- Ikon konektor di Claude ditentukan oleh Claude (biasanya ikon domain tunnel), bukan oleh app.
