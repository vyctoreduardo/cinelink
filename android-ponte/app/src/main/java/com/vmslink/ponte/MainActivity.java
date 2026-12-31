package com.vmslink.ponte;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.RandomAccessFile;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

// Tela inicial (boas-vindas, escolha do modo deslizante e painel da ponte) em assets/home.html, estilo vidro.
public class MainActivity extends Activity {
    private WebView web;
    private final Handler h = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        // Bluetooth (procurar e conectar as câmeras) e notificação da ponte
        if (Build.VERSION.SDK_INT >= 31) requestPermissions(Build.VERSION.SDK_INT >= 33
            ? new String[] { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT", "android.permission.POST_NOTIFICATIONS" }
            : new String[] { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT" }, 1);
        else requestPermissions(new String[] { "android.permission.ACCESS_FINE_LOCATION" }, 1);
        // tela de ponta a ponta, com as barras do sistema transparentes sobre o vidro
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        getWindow().setStatusBarColor(Color.TRANSPARENT); getWindow().setNavigationBarColor(Color.TRANSPARENT);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(3, 5, 11));
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Home(), "AndroidHome");
        setContentView(web);
        web.loadUrl("file:///android_asset/home.html");
        // aparelho que só serve de tally: abrir o app já mostra a luz
        if (b == null && "tally".equals(mode())) startActivity(new Intent(this, TallyActivity.class));
    }

    private String mode() { return getSharedPreferences("vmslink", MODE_PRIVATE).getString("modo", ""); }

    private void svc(String action) {
        Intent i = new Intent(this, PonteService.class); if (action != null) i.setAction(action);
        if (action == null) startForegroundService(i); else startService(i);
    }

    class Home {
        @JavascriptInterface public String mode() { return MainActivity.this.mode(); }
        @JavascriptInterface public void setMode(String m) { getSharedPreferences("vmslink", MODE_PRIVATE).edit().putString("modo", m).apply(); if (!"ponte".equals(m)) svc("STOP"); }
        @JavascriptInterface public void direct() { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, WebActivity.class))); }
        @JavascriptInterface public void bridge() { runOnUiThread(() -> svc(null)); }
        @JavascriptInterface public void tally() { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, TallyActivity.class))); }
        @JavascriptInterface public void stop() { runOnUiThread(() -> svc("STOP")); }
        @JavascriptInterface public void update() { runOnUiThread(() -> { svc("STOP"); h.postDelayed(() -> svc(null), 1500); }); }
        @JavascriptInterface public void open() { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, WebActivity.class).putExtra("url", "http://localhost:9911/"))); }
        @JavascriptInterface public String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }
        @JavascriptInterface public String status() {
            try {
                JSONObject o = new JSONObject();
                o.put("status", Arq.readFile(new File(getFilesDir(), "status.txt")));
                o.put("updated", Arq.readFile(new File(getFilesDir(), "atualizado.txt")));
                JSONArray a = new JSONArray(); for (String ip : ips()) a.put(ip); o.put("ips", a);
                o.put("log", tail(new File(getFilesDir(), "ponte.log"), 4000));
                return o.toString();
            } catch (Exception e) { return "{}"; }
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.vmsBack?window.vmsBack():false", (r) -> { if (!"true".equals(r)) MainActivity.super.onBackPressed(); });
    }

    private static java.util.List<String> ips() {
        java.util.List<String> r = new java.util.ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces()))
                for (InetAddress a : Collections.list(n.getInetAddresses()))
                    if (a instanceof Inet4Address && !a.isLoopbackAddress()) r.add(a.getHostAddress());
        } catch (Exception e) { }
        return r;
    }

    private static String tail(File f, int max) {
        if (!f.exists()) return "";
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            long len = r.length(), from = Math.max(0, len - max); r.seek(from);
            byte[] b = new byte[(int) (len - from)]; r.readFully(b); return new String(b, "UTF-8");
        } catch (Exception e) { return ""; }
    }
}
