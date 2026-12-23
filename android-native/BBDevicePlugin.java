package com.bonzz.blendermobile;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Izin penyimpanan dan simpan file ke Download/BlenBonz. */
@CapacitorPlugin(name = "BBDevice")
public class BBDevicePlugin extends Plugin {
    private boolean granted() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return getContext().checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void storageStatus(PluginCall call) { JSObject r = new JSObject(); r.put("granted", granted()); call.resolve(r); }

    @PluginMethod
    public void requestStorage(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                try { getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()))); }
                catch (Exception e) { getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); }
            } else getActivity().requestPermissions(new String[] { Manifest.permission.WRITE_EXTERNAL_STORAGE, Manifest.permission.READ_EXTERNAL_STORAGE }, 41);
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "model.bin").replaceAll("[\\\\/]", "_");
        String mime = call.getString("mime", "application/octet-stream");
        try {
            byte[] data = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            String path;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime.startsWith("image/") ? mime : "application/octet-stream");
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/BlenBonz");
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new Exception("Tidak bisa membuat file");
                try (OutputStream o = cr.openOutputStream(uri)) { o.write(data); }
                path = "Download/BlenBonz/" + name;
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "BlenBonz");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Izin penyimpanan belum diberikan");
                File f = new File(dir, name);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                path = "Download/BlenBonz/" + name;
            }
            JSObject r = new JSObject(); r.put("path", path); call.resolve(r);
        } catch (Exception e) { call.reject("Gagal menyimpan: " + e.getMessage()); }
    }
}
