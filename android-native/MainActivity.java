package com.bonzz.blendermobile;

import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(McpTunnelPlugin.class);
        registerPlugin(BBDevicePlugin.class);
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 26) getBridge().getWebView().setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
    }

    // AI tetap bisa bekerja saat user sedang membuka aplikasi lain
    @Override
    public void onPause() { super.onPause(); keepAlive(); }

    @Override
    public void onStop() { super.onStop(); keepAlive(); }

    private void keepAlive() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().onResume();
        getBridge().getWebView().resumeTimers();
    }
}
