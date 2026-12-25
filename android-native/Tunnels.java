package com.bonzz.blendermobile;

import com.jcraft.jsch.ChannelShell;
import com.jcraft.jsch.JSch;
import com.jcraft.jsch.Session;
import com.jcraft.jsch.UserInfo;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Membuka semua tunnel sekaligus; yang tercepat dipakai. Java murni agar bisa diuji di luar Android. */
final class Tunnels {
    interface Listener { void state(String state, String url, String detail, boolean verified); }

    static final class Provider {
        final String name, host, user, regex; final int port, remotePort; final boolean password;
        Provider(String name, String host, int port, String user, int remotePort, boolean password, String regex) {
            this.name = name; this.host = host; this.port = port; this.user = user; this.remotePort = remotePort; this.password = password; this.regex = regex;
        }
    }

    static Provider[] defaults() {
        return new Provider[] {
            new Provider("pinggy", "a.pinggy.io", 443, "free", 0, true, "https://[a-z0-9.-]+\\.pinggy\\.(?:link|io|online)"),
            new Provider("localhost.run", "localhost.run", 22, "nokey", 80, false, "https://(?!admin)[a-z0-9-]+\\.lhr\\.life"),
            new Provider("serveo", "serveo.net", 22, "serveo", 80, false, "https://[a-z0-9.-]+\\.(?:serveousercontent\\.com|serveo\\.net)")
        };
    }

    private static final class Link { Session session; ChannelShell shell; String url; }

    private final Provider[] providers; private final Listener listener; private final int localPort; private final String path;
    private volatile boolean running = true;
    private Link winner; private String winnerName = ""; private boolean winnerVerified; private int failedChecks;
    private final Map<String, String> errors = new LinkedHashMap<>();
    private final List<Session> sessions = new ArrayList<>();

    Tunnels(Provider[] providers, int localPort, String path, Listener listener) {
        this.providers = providers; this.localPort = localPort; this.path = path; this.listener = listener;
    }

    void start() {
        listener.state("connecting", "", "semua tunnel sekaligus", false);
        for (final Provider p : providers) {
            Thread t = new Thread(new Runnable() { public void run() { work(p); } }, "tunnel-" + p.name);
            t.setDaemon(true); t.start();
        }
    }

    void stop() {
        running = false;
        synchronized (sessions) { for (Session s : sessions) { try { s.disconnect(); } catch (Throwable ignored) { } } sessions.clear(); }
        synchronized (this) { winner = null; }
    }

    private static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException ignored) { } }
    private synchronized boolean hasWinner() { return winner != null && winner.session.isConnected(); }

    private void work(Provider p) {
        int fail = 0;
        while (running) {
            if (hasWinner()) { sleep(1000); continue; }
            Link link = null;
            try {
                link = open(p);
                if (!claim(link, p)) { close(link); sleep(1000); continue; } // yang lain lebih cepat
                boolean ok = verify(link.url + path);
                synchronized (this) {
                    if (winner != link) { close(link); continue; }
                    if (ok) { winnerVerified = true; failedChecks = 0; listener.state("online", link.url, p.name, true); }
                    else if (++failedChecks <= providers.length) { winner = null; fail += 3; errors.put(p.name, "URL tidak lolos uji AI"); report(); }
                }
                while (running && winner == link && link.session.isConnected()) sleep(1000);
                synchronized (this) {
                    if (winner == link) { winner = null; if (running) listener.state("retry", "", "Tunnel " + p.name + " putus, menyambung ulang", false); }
                }
                close(link);
            } catch (Throwable e) {
                close(link);
                synchronized (this) { errors.put(p.name, String.valueOf(e.getMessage())); report(); }
                fail++;
            }
            sleep(Math.min(15000L, 700L * (fail + 1)));
        }
    }

    private synchronized boolean claim(Link link, Provider p) {
        if (!running || hasWinner()) return false;
        winner = link; winnerName = p.name; winnerVerified = false;
        listener.state("online", link.url, p.name, false);
        return true;
    }

    private synchronized void report() {
        if (!running || hasWinner()) return;
        StringBuilder b = new StringBuilder();
        for (Map.Entry<String, String> e : errors.entrySet()) b.append(e.getKey()).append(": ").append(e.getValue()).append("  |  ");
        listener.state("retry", "", b.toString(), false);
    }

    private Link open(Provider p) throws Exception {
        final StringBuilder out = new StringBuilder();
        String[] passwords = p.password ? new String[] { "", "free" } : new String[] { null };
        Session s = null; Exception last = null;
        for (String pw : passwords) {
            try {
                s = new JSch().getSession(p.user, p.host, p.port);
                s.setConfig("StrictHostKeyChecking", "no");
                if (pw != null) { s.setPassword(pw); s.setConfig("PreferredAuthentications", "password"); }
                s.setUserInfo(new UserInfo() {
                    public String getPassphrase() { return null; }
                    public String getPassword() { return null; }
                    public boolean promptPassword(String m) { return false; }
                    public boolean promptPassphrase(String m) { return false; }
                    public boolean promptYesNo(String m) { return true; }
                    public void showMessage(String m) { synchronized (out) { out.append(m).append('\n'); } }
                });
                s.setServerAliveInterval(20000); s.setServerAliveCountMax(3);
                s.connect(10000);
                break;
            } catch (Exception e) { last = e; if (s != null) s.disconnect(); s = null; }
        }
        if (s == null) throw (last != null ? last : new Exception("tidak bisa tersambung"));
        Link link = new Link(); link.session = s;
        synchronized (sessions) { if (!running) { s.disconnect(); throw new Exception("dihentikan"); } sessions.add(s); }
        try {
            s.setPortForwardingR(p.remotePort, "127.0.0.1", localPort);
            InputStream in = null; Exception channelError = null;
            for (boolean pty : new boolean[] { false, true }) {
                try {
                    ChannelShell ch = (ChannelShell) s.openChannel("shell"); ch.setPty(pty);
                    InputStream i = ch.getInputStream(); ch.connect(9000); in = i; link.shell = ch; break;
                } catch (Exception e) { channelError = e; }
            }
            Pattern pat = Pattern.compile(p.regex);
            long end = System.currentTimeMillis() + 15000;
            while (running && System.currentTimeMillis() < end) {
                synchronized (out) {
                    while (in != null && in.available() > 0) { int c = in.read(); if (c < 0) break; out.append((char) c); }
                    Matcher m = pat.matcher(out); if (m.find()) { link.url = m.group(); break; }
                }
                if (!s.isConnected()) break;
                sleep(100);
            }
            if (link.url == null) throw (channelError != null && in == null ? channelError : new Exception("tidak memberi URL"));
            if (in != null) {
                final InputStream rest = in;
                Thread d = new Thread(new Runnable() { public void run() { try { while (rest.read() >= 0) { /* buang */ } } catch (Throwable ignored) { } } });
                d.setDaemon(true); d.start();
            }
            return link;
        } catch (Exception e) { close(link); throw e; }
    }

    private void close(Link link) {
        if (link == null) return;
        try { if (link.shell != null) link.shell.disconnect(); } catch (Throwable ignored) { }
        try { link.session.disconnect(); } catch (Throwable ignored) { }
        synchronized (sessions) { sessions.remove(link.session); }
    }

    /** Uji dari sisi server (tanpa CORS), meniru klien MCP sungguhan. */
    private boolean verify(String url) {
        byte[] body = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-03-26\",\"capabilities\":{},\"clientInfo\":{\"name\":\"check\",\"version\":\"1\"}}}".getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < 3 && running; i++) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(6000); c.setReadTimeout(6000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setInstanceFollowRedirects(false);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("Accept", "application/json, text/event-stream");
                c.setRequestProperty("User-Agent", "python-httpx/0.27 mcp");
                try (OutputStream o = c.getOutputStream()) { o.write(body); }
                if (c.getResponseCode() == 200) {
                    try (InputStream in = c.getInputStream()) {
                        byte[] buf = new byte[4096]; StringBuilder b = new StringBuilder(); int n;
                        while ((n = in.read(buf)) > 0 && b.length() < 20000) b.append(new String(buf, 0, n, StandardCharsets.UTF_8));
                        if (b.indexOf("protocolVersion") >= 0) return true;
                    }
                }
            } catch (Exception ignored) { /* coba lagi */ }
            finally { if (c != null) c.disconnect(); }
            sleep(800);
        }
        return false;
    }
}
