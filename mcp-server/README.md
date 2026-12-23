# Relay Server MCP (OPSIONAL, hanya cadangan)

> Aplikasi sudah punya server MCP sendiri di dalam app (URL otomatis). Folder ini hanya cadangan untuk yang ingin URL tetap/permanen lewat server sendiri. **Tidak perlu** untuk pemakaian biasa.

> **Dikerjakan SATU KALI oleh pemilik aplikasi, bukan oleh pengguna.** Setelah alamat relay dipasang ke APK, setiap HP otomatis punya URL MCP sendiri (token acak per perangkat). Pengguna tinggal buka logo → Server MCP → Copy URL.

Agar AI (Claude, dll. lewat *custom connector*) bisa mengendalikan app di HP, dibutuhkan alamat **HTTPS publik**.
HP tidak bisa menjadi server publik sendiri, jadi relay kecil ini menjadi jembatan:

```
AI connector --HTTPS POST /mcp/<token>--> RELAY --WebSocket /app/<token>--> app BlenBonz (HP)
```

Tanpa dependensi (hanya Node 18+). Token acak ada di URL, jadi **jangan bagikan URL MCP ke orang lain**.

## Deploy gratis di Render (paling mudah)
1. Upload seluruh project ini ke GitHub.
2. render.com → **New → Blueprint** → pilih repo (file `mcp-server/render.yaml` terbaca otomatis)
   atau **New → Web Service**: Root Directory `mcp-server`, Build `echo ok`, Start `node server.js`.
3. Setelah live, alamatnya mis. `https://blender-mobile-mcp.onrender.com`. Cek `…/health` → tulisan OK.
4. Pasang alamat itu ke APK: GitHub repo → Settings → Secrets and variables → Actions → **Variables** → buat `MCP_RELAY_URL` = alamat Render tadi (atau isi `src/relay.config.js`). Jalankan ulang workflow *Build APK*.
5. Selesai. Pengguna: logo → **Server MCP** → **Copy URL** → tempel di konektor AI.

Tips: server gratis Render "tidur" bila tidak dipakai; app otomatis membangunkan (status *Waking up…*, bisa sampai ±1 menit) dan menyambung ulang sendiri.

## Opsi lain
- Railway / Fly.io / VPS: `node mcp-server/server.js` (variabel `PORT` dipakai bila ada). Ada `Dockerfile`.
- Termux + tunnel: `PORT=8787 node server.js` lalu `cloudflared tunnel --url http://localhost:8787` dan pakai alamat https yang muncul.
- Agar alamat relay otomatis terisi di APK: di GitHub repo → Settings → Secrets and variables → Actions → **Variables** → buat `MCP_RELAY_URL`.

## Endpoint
`GET /health` · `GET /status/<token>` · `POST /mcp/<token>` (Streamable HTTP, JSON-RPC) · `WS /app/<token>`

## Tool untuk AI
get_scene, add_primitive, create_mesh, add_light, add_camera, transform_object, rename_object, delete_object, duplicate_object, set_parent, set_material, add_modifier, set_shade, select_objects, set_viewport, set_frame, insert_keyframe, render_image, viewport_screenshot, run_script, new_scene, undo, redo.
