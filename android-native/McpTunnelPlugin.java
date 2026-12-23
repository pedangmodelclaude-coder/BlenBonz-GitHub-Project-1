package com.bonzz.blendermobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.os.PowerManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.jcraft.jsch.ChannelShell;
import com.jcraft.jsch.JSch;
import com.jcraft.jsch.Session;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Server MCP di dalam aplikasi: HTTP server lokal + tunnel SSH otomatis (tanpa akun, tanpa server buatan sendiri).
 * AI connector -> https://xxxx.(lhr.life|pinggy.link)/mcp/TOKEN -> tunnel -> server lokal ini -> JavaScript (tool) -> hasil.
 */
@CapacitorPlugin(name = "McpTunnel")
public class McpTunnelPlugin extends Plugin {
    private ServerSocket server;
    private volatile boolean running = false;
    private Thread acceptThread, tunnelThread;
    private volatile Session session;
    private volatile ChannelShell shell;
    private String token = "";
    private String toolsJson = "[]";
    private int port;
    private PowerManager.WakeLock wake;
    private JSObject lastState = new JSObject();
    private final java.util.Set<String> banned = java.util.Collections.synchronizedSet(new java.util.HashSet<String>());
    private final ConcurrentHashMap<String, ArrayBlockingQueue<JSONObject>> pending = new ConcurrentHashMap<>();
    private final ExecutorService pool = Executors.newCachedThreadPool();

    // ---------------- Plugin API ----------------
    @PluginMethod
    public void start(PluginCall call) {
        stopInternal(); banned.clear();
        token = call.getString("token", "");
        toolsJson = call.getString("tools", "[]");
        if (token.length() < 16) { call.reject("token too short"); return; }
        try {
            server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
            port = server.getLocalPort();
        } catch (Exception e) { call.reject("server: " + e.getMessage()); return; }
        running = true;
        startKeepAlive();
        try {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "blendermobile:mcp");
            wake.setReferenceCounted(false);
            wake.acquire();
        } catch (Throwable ignored) { /* izin/OS tidak mengizinkan: lanjut tanpa wake lock */ }
        acceptThread = new Thread(new Runnable() { public void run() { acceptLoop(); } }, "mcp-accept");
        acceptThread.setDaemon(true); acceptThread.start();
        tunnelThread = new Thread(new Runnable() { public void run() { tunnelLoop(); } }, "mcp-tunnel");
        tunnelThread.setDaemon(true); tunnelThread.start();
        JSObject r = new JSObject(); r.put("port", port); call.resolve(r);
    }

    @PluginMethod
    public void ban(PluginCall call) {
        String h = call.getString("provider", "");
        if (h.length() > 0) banned.add(h);
        closeSession();
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) { stopInternal(); call.resolve(); }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(lastState); }

    @PluginMethod
    public void result(PluginCall call) {
        String id = call.getString("id", "");
        ArrayBlockingQueue<JSONObject> q = pending.get(id);
        if (q != null) {
            try {
                JSONObject r = new JSONObject();
                r.put("isError", call.getBoolean("isError", false));
                r.put("content", new JSONArray(call.getString("content", "[]")));
                q.offer(r);
            } catch (Exception e) { /* abaikan */ }
        }
        call.resolve();
    }

    private void stopInternal() {
        running = false;
        try { getContext().stopService(new Intent(getContext(), McpService.class)); } catch (Throwable ignored) { }
        try { if (server != null) server.close(); } catch (Exception ignored) { }
        server = null;
        closeSession();
        try { if (wake != null && wake.isHeld()) wake.release(); } catch (Throwable ignored) { }
        for (ArrayBlockingQueue<JSONObject> q : pending.values()) {
            try { JSONObject r = new JSONObject(); r.put("isError", true); r.put("content", new JSONArray("[{\"type\":\"text\",\"text\":\"Server stopped\"}]")); q.offer(r); } catch (Exception ignored) { }
        }
    }

    private void startKeepAlive() {
        try {
            Intent i = new Intent(getContext(), McpService.class);
            if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(i); else getContext().startService(i);
        } catch (Throwable ignored) { /* sistem menolak: server tetap jalan selama app terbuka */ }
        try { // sekali saja: izin notifikasi + jangan dibatasi penghemat baterai
            SharedPreferences sp = getContext().getSharedPreferences("blenbonz", Context.MODE_PRIVATE);
            if (sp.getBoolean("asked", false) || getActivity() == null) return;
            sp.edit().putBoolean("asked", true).apply();
            if (Build.VERSION.SDK_INT >= 33) getActivity().requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 77);
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            if (!pm.isIgnoringBatteryOptimizations(getContext().getPackageName()))
                getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName())));
        } catch (Throwable ignored) { }
    }

    private byte[] icon() {
        try (InputStream in = getContext().getAssets().open("public/logo_mark.png")) {
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[4096]; int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toByteArray();
        } catch (Exception e) { return new byte[0]; }
    }

    private void emit(String state, String url, String detail) {
        JSObject ev = new JSObject();
        ev.put("state", state); ev.put("url", url == null ? "" : url); ev.put("detail", detail == null ? "" : detail);
        lastState = ev;
        notifyListeners("state", ev);
    }

    // ---------------- HTTP server lokal ----------------
    private void acceptLoop() {
        while (running) {
            try {
                final Socket s = server.accept();
                pool.execute(new Runnable() { public void run() { handle(s); } });
            } catch (Exception e) { if (!running) return; }
        }
    }

    private static String readLine(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) { if (c == '\n') break; if (c != '\r') b.write(c); }
        if (c == -1 && b.size() == 0) return null;
        return b.toString("UTF-8");
    }

    private void handle(Socket s) {
        try {
            s.setSoTimeout(60000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            String line = readLine(in);
            if (line == null) return;
            String[] rl = line.split(" ");
            String method = rl[0], path = rl.length > 1 ? rl[1] : "/";
            int q = path.indexOf('?'); if (q >= 0) path = path.substring(0, q);
            String host = ""; int clen = 0; boolean chunked = false, expect = false; String h;
            while ((h = readLine(in)) != null && h.length() > 0) {
                int c = h.indexOf(':'); if (c <= 0) continue;
                String k = h.substring(0, c).trim().toLowerCase(), v = h.substring(c + 1).trim();
                if (k.equals("x-forwarded-host") || (k.equals("host") && host.length() == 0)) host = v;
                if (k.equals("content-length")) clen = Integer.parseInt(v);
                else if (k.equals("transfer-encoding") && v.toLowerCase().contains("chunked")) chunked = true;
                else if (k.equals("expect") && v.toLowerCase().contains("100")) expect = true;
            }
            OutputStream out = s.getOutputStream();
            if (expect) { out.write("HTTP/1.1 100 Continue\r\n\r\n".getBytes()); out.flush(); }
            byte[] body = new byte[0];
            if (chunked) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                while (true) {
                    String sz = readLine(in); if (sz == null) break;
                    int n = Integer.parseInt(sz.split(";")[0].trim(), 16);
                    if (n == 0) { while ((h = readLine(in)) != null && h.length() > 0) { /* trailer */ } break; }
                    byte[] buf = new byte[n]; int off = 0; while (off < n) { int r = in.read(buf, off, n - off); if (r < 0) break; off += r; }
                    bo.write(buf, 0, off); readLine(in);
                }
                body = bo.toByteArray();
            } else if (clen > 0) {
                body = new byte[clen]; int off = 0; while (off < clen) { int r = in.read(body, off, clen - off); if (r < 0) break; off += r; }
            }
            String[] parts = path.split("/");
            if (method.equals("OPTIONS")) { reply(out, 204, "text/plain", ""); return; }
            if (path.equals("/") || path.equals("/health")) { reply(out, 200, "text/plain", "Blender Mobile MCP: OK"); return; }
            if (method.equals("GET") && (path.equals("/favicon.ico") || path.equals("/icon.png") || path.equals("/favicon.png"))) {
                byte[] png = icon();
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: " + png.length + "\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n").getBytes()); out.write(png); out.flush(); return;
            }
            if (parts.length >= 3 && parts[1].equals("mcp") && parts[2].equals(token)) {
                if (method.equals("DELETE")) { reply(out, 200, "text/plain", ""); return; }
                if (!method.equals("POST")) { reply(out, 405, "application/json", "{\"jsonrpc\":\"2.0\",\"error\":{\"code\":-32000,\"message\":\"Use POST\"},\"id\":null}"); return; }
                String txt = new String(body, StandardCharsets.UTF_8).trim();
                String resp;
                if (txt.startsWith("[")) {
                    JSONArray in2 = new JSONArray(txt), outArr = new JSONArray();
                    for (int i = 0; i < in2.length(); i++) { JSONObject r = rpc(in2.getJSONObject(i), host); if (r != null) outArr.put(r); }
                    resp = outArr.length() == 0 ? null : outArr.toString();
                } else { JSONObject r = rpc(new JSONObject(txt), host); resp = r == null ? null : r.toString(); }
                if (resp == null) reply(out, 202, "text/plain", ""); else reply(out, 200, "application/json", resp);
                return;
            }
            reply(out, 404, "application/json", "{\"error\":\"not found\"}");
        } catch (Throwable e) {
            try { reply(s.getOutputStream(), 400, "application/json", "{\"jsonrpc\":\"2.0\",\"error\":{\"code\":-32700,\"message\":\"Parse error\"},\"id\":null}"); } catch (Throwable ignored) { }
        } finally { try { s.close(); } catch (Throwable ignored) { } }
    }

    private void reply(OutputStream out, int code, String type, String body) throws Exception {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        String st = code == 200 ? "OK" : code == 202 ? "Accepted" : code == 204 ? "No Content" : code == 404 ? "Not Found" : code == 405 ? "Method Not Allowed" : "Bad Request";
        String head = "HTTP/1.1 " + code + " " + st + "\r\nContent-Type: " + type + "\r\nContent-Length: " + b.length
                + "\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: GET,POST,DELETE,OPTIONS\r\nConnection: close\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.UTF_8)); out.write(b); out.flush();
    }

    // ---------------- JSON-RPC (MCP) ----------------
    private JSONObject rpc(JSONObject m, String host) throws Exception {
        if (!m.has("method") || !m.has("id") || m.isNull("id")) return null; // notifikasi
        Object id = m.get("id"); String method = m.getString("method"); JSONObject params = m.optJSONObject("params");
        JSONObject res = new JSONObject(); res.put("jsonrpc", "2.0"); res.put("id", id);
        if (method.equals("initialize")) {
            String want = params != null ? params.optString("protocolVersion", "") : "";
            String v = (want.equals("2024-11-05") || want.equals("2025-03-26") || want.equals("2025-06-18")) ? want : "2025-03-26";
            JSONObject r = new JSONObject(); r.put("protocolVersion", v);
            r.put("capabilities", new JSONObject("{\"tools\":{\"listChanged\":false}}"));
            JSONObject info = new JSONObject(); info.put("name", "BlenBonz"); info.put("title", "BlenBonz"); info.put("version", "1.1.0");
            if (host.length() > 0) { JSONObject ic = new JSONObject(); ic.put("src", "https://" + host + "/icon.png"); ic.put("mimeType", "image/png"); info.put("icons", new JSONArray().put(ic)); }
            r.put("serverInfo", info);
            r.put("instructions", "BlenBonz is a Blender-like 3D editor on the user's phone. Z is up, units are meters, front view looks toward +Y. Work like a skilled Blender artist: 1) get_scene. 2) Plan proportions, then block out ALL parts with ONE batch call (never dozens of single calls). Use add_tube for organic forms (body, neck, tail, limbs, fingers, horns; vary radii per point), add_lathe for round objects, create_mesh or edit_mesh (extrude, inset, subdivide) for hard-surface detail, mirror_object for symmetry, add_modifier SUBSURF sparingly. 3) Give every part a color. 4) Add details: eyes, teeth, claws, panels, trims. 5) Check viewport_screenshot with view front, right and iso, fix floating or intersecting parts, then report briefly. Keep total faces under about 20000 so the phone stays smooth.");
            res.put("result", r);
        } else if (method.equals("ping")) res.put("result", new JSONObject());
        else if (method.equals("tools/list")) { JSONObject r = new JSONObject(); r.put("tools", new JSONArray(toolsJson)); res.put("result", r); }
        else if (method.equals("resources/list")) res.put("result", new JSONObject("{\"resources\":[]}"));
        else if (method.equals("prompts/list")) res.put("result", new JSONObject("{\"prompts\":[]}"));
        else if (method.equals("tools/call")) {
            String id2 = UUID.randomUUID().toString(); ArrayBlockingQueue<JSONObject> q = new ArrayBlockingQueue<>(1); pending.put(id2, q);
            JSObject ev = new JSObject(); ev.put("id", id2); ev.put("name", params == null ? "" : params.optString("name", ""));
            JSONObject args = params == null ? null : params.optJSONObject("arguments"); ev.put("args", args == null ? "{}" : args.toString());
            notifyListeners("call", ev);
            JSONObject r = q.poll(55, TimeUnit.SECONDS); pending.remove(id2);
            if (r == null) r = new JSONObject("{\"isError\":true,\"content\":[{\"type\":\"text\",\"text\":\"The app did not answer in time. Keep Blender Mobile open in the foreground and retry.\"}]}");
            res.put("result", r);
        } else { JSONObject e = new JSONObject(); e.put("code", -32601); e.put("message", "Method not found: " + method); res.put("error", e); }
        return res;
    }

    // ---------------- Tunnel SSH otomatis ----------------
    private void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { } }

    private void tunnelLoop() {
        int fail = 0;
        // {host, port, user, remotePort, auth, regexURL}
        final String[][] providers = {
            { "localhost.run", "22", "nokey", "80", "none", "https://(?!admin)[a-z0-9-]+\\.lhr\\.life" },
            { "localhost.run", "443", "nokey", "80", "none", "https://(?!admin)[a-z0-9-]+\\.lhr\\.life" },
            { "serveo.net", "22", "serveo", "80", "none", "https://[a-z0-9.-]+\\.(?:serveousercontent\\.com|serveo\\.net)" },
            { "a.pinggy.io", "443", "free", "0", "pw", "https://[a-z0-9.-]+\\.pinggy\\.(?:link|io|online)" }
        };
        while (running) {
            boolean ok = false; StringBuilder errs = new StringBuilder(); int tried = 0;
            for (String[] p : providers) {
                if (!running) break;
                if (banned.contains(p[0])) continue;
                tried++;
                try {
                    emit("connecting", "", p[0] + ":" + p[1]);
                    String url = openTunnel(p);
                    if (url != null) {
                        ok = true; emit("online", url, p[0]);
                        while (running && session != null && session.isConnected()) sleep(2000);
                        emit("retry", "", "Tunnel closed, reconnecting");
                    } else errs.append(p[0]).append(':').append(p[1]).append(" gave no URL | ");
                } catch (Throwable e) { errs.append(p[0]).append(':').append(p[1]).append(' ').append(String.valueOf(e.getMessage())).append(" | "); }
                closeSession();
                if (ok) break;
            }
            if (!running) break;
            if (tried == 0) { banned.clear(); emit("retry", "", "No tunnel provider passed the AI reachability check. Retrying all."); }
            if (ok) fail = 0; else if (tried > 0) { fail++; emit("retry", "", errs.toString()); }
            sleep(Math.min(30000L, 1500L * (fail + 1)));
        }
    }

    private String openTunnel(String[] p) throws Exception {
        JSch jsch = new JSch();
        Session s = null; Exception last = null;
        String[] pws = p[4].equals("pw") ? new String[] { "", "free" } : new String[] { null };
        for (String pw : pws) {
            try {
                s = jsch.getSession(p[2], p[0], Integer.parseInt(p[1]));
                s.setConfig("StrictHostKeyChecking", "no");
                if (pw != null) { s.setPassword(pw); s.setConfig("PreferredAuthentications", "password"); }
                s.setServerAliveInterval(25000); s.setServerAliveCountMax(3);
                s.connect(15000);
                last = null; break;
            } catch (Exception e) { last = e; try { if (s != null) s.disconnect(); } catch (Throwable ignored) { } s = null; }
        }
        if (s == null) throw (last != null ? last : new Exception("connect failed"));
        session = s;
        s.setPortForwardingR(Integer.parseInt(p[3]), "127.0.0.1", port);
        ChannelShell ch = (ChannelShell) s.openChannel("shell"); shell = ch;
        final InputStream in = ch.getInputStream();
        ch.connect(10000);
        Pattern pat = Pattern.compile(p[5]);
        StringBuilder sb = new StringBuilder(); long end = System.currentTimeMillis() + 25000; String url = null;
        while (System.currentTimeMillis() < end && running && url == null) {
            while (in.available() > 0) { int c = in.read(); if (c < 0) break; sb.append((char) c); }
            Matcher m = pat.matcher(sb); if (m.find()) { url = m.group(); break; }
            if (!s.isConnected()) break; sleep(200);
        }
        if (url != null) {
            Thread drain = new Thread(new Runnable() { public void run() { try { while (in.read() >= 0) { /* buang output */ } } catch (Throwable ignored) { } } });
            drain.setDaemon(true); drain.start();
        }
        return url;
    }

    private void closeSession() {
        try { if (shell != null) shell.disconnect(); } catch (Throwable ignored) { }
        try { if (session != null) session.disconnect(); } catch (Throwable ignored) { }
        shell = null; session = null;
    }
}
