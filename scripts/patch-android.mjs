// Dijalankan setelah "npx cap add android".
//   node scripts/patch-android.mjs --native         -> ikon, splash, layar penuh + plugin Server MCP native
//   node scripts/patch-android.mjs --remove-native  -> cabut plugin native (dipakai bila build native gagal)
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const res = path.resolve('android/app/src/main/res');
const javaDir = path.resolve('android/app/src/main/java/com/bonzz/blendermobile');
const gradle = path.resolve('android/app/build.gradle');
const manifest = path.resolve('android/app/src/main/AndroidManifest.xml');
const DEP = "    implementation 'com.github.mwiede:jsch:0.2.18'";

function copyDir(a, b) {
  fs.mkdirSync(b, { recursive: true });
  for (const f of fs.readdirSync(a, { withFileTypes: true })) {
    const pa = path.join(a, f.name), pb = path.join(b, f.name);
    f.isDirectory() ? copyDir(pa, pb) : fs.copyFileSync(pa, pb);
  }
}
function addPerm(m, perm) { return m.includes(perm) ? m : m.replace('</manifest>', `    <uses-permission android:name="${perm}" />\n</manifest>`); }

if (args.includes('--remove-native')) {
  for (const f of ['McpTunnelPlugin.java', 'McpService.java', 'BBDevicePlugin.java', 'Tunnels.java']) { try { fs.unlinkSync(path.join(javaDir, f)); } catch (e) { /* sudah tidak ada */ } }
  if (fs.existsSync(manifest)) fs.writeFileSync(manifest, fs.readFileSync(manifest, 'utf8').replace(/\s*<service android:name="\.McpService"[\s\S]*?<\/service>/, ''));
  const orig = path.join(javaDir, 'MainActivity.java.orig');
  if (fs.existsSync(orig)) fs.copyFileSync(orig, path.join(javaDir, 'MainActivity.java'));
  if (fs.existsSync(gradle)) fs.writeFileSync(gradle, fs.readFileSync(gradle, 'utf8').split('\n').filter((l) => !l.includes('mwiede:jsch')).join('\n'));
  console.log('Plugin native MCP dicabut (build tanpa tunnel native).');
  process.exit(0);
}

// --- ikon, splash, tema layar penuh ---
for (const d of fs.readdirSync(res)) { if (!d.startsWith('mipmap')) continue; for (const f of fs.readdirSync(path.join(res, d))) { if (/^ic_launcher.*\.(webp|png)$/.test(f) && !d.includes('anydpi')) fs.unlinkSync(path.join(res, d, f)); } }
copyDir(path.resolve('android-res'), res);
for (const d of fs.readdirSync(res)) {
  if (!d.startsWith('drawable')) continue;
  const p = path.join(res, d, 'splash.png');
  if (fs.existsSync(p)) fs.unlinkSync(p);
}
fs.writeFileSync(path.join(res, 'drawable', 'splash.xml'), `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#EAF1FF"/>
</shape>
`);
const styles = path.join(res, 'values', 'styles.xml');
if (fs.existsSync(styles)) {
  let s = fs.readFileSync(styles, 'utf8');
  if (!s.includes('windowFullscreen')) s = s.replace(/(<style name="AppTheme\.NoActionBar"[^>]*>)/, '$1\n        <item name="android:windowFullscreen">true</item>\n        <item name="android:windowBackground">#EAF1FF</item>');
  fs.writeFileSync(styles, s);
}
// --- izin jaringan ---
if (fs.existsSync(manifest)) {
  let m = fs.readFileSync(manifest, 'utf8');
  for (const perm of ['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE', 'android.permission.WAKE_LOCK', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE', 'android.permission.POST_NOTIFICATIONS', 'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', 'android.permission.MANAGE_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.READ_EXTERNAL_STORAGE']) m = addPerm(m, perm);
  fs.writeFileSync(manifest, m);
}
// --- plugin Server MCP native ---
if (args.includes('--native')) {
  fs.mkdirSync(javaDir, { recursive: true });
  const main = path.join(javaDir, 'MainActivity.java');
  if (fs.existsSync(main) && !fs.existsSync(main + '.orig')) fs.copyFileSync(main, main + '.orig');
  for (const f of fs.readdirSync(path.resolve('android-native'))) fs.copyFileSync(path.join(path.resolve('android-native'), f), path.join(javaDir, f));
  let g = fs.readFileSync(gradle, 'utf8');
  if (!g.includes('mwiede:jsch')) g = g.replace(/dependencies\s*\{/, (x) => x + '\n' + DEP);
  fs.writeFileSync(gradle, g);
  let mm = fs.readFileSync(manifest, 'utf8');
  if (!mm.includes('.McpService')) mm = mm.replace('</application>', '    <service android:name=".McpService" android:exported="false" android:foregroundServiceType="specialUse">\n            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Local MCP server for the 3D editor"/>\n        </service>\n    </application>');
  if (!mm.includes('requestLegacyExternalStorage')) mm = mm.replace('<application', '<application android:requestLegacyExternalStorage="true"');
  fs.writeFileSync(manifest, mm);
  console.log('Plugin native MCP dipasang.');
}
console.log('Android project dipatch.');
