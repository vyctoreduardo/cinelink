package com.vmslink.ponte;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.util.HashMap;
import java.util.Map;

// O VMSLink completo dentro do app (sem Chrome). Arquivos: do GitHub (main), guardados no celular;
// ou da ponte deste celular (modo ponte). Bluetooth, voz e vibração pelo Android.
public class WebActivity extends Activity {
    static final String HOST = "vmslink.app";
    private WebView web; private BleBridge ble; private SysBridge sys; private long lastBack = 0;
    private ValueCallback<Uri[]> fileCb;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        ble = new BleBridge(this, web); sys = new SysBridge(this);
        web.addJavascriptInterface(ble, "AndroidBLE"); web.addJavascriptInterface(sys, "AndroidSys");
        final File base = new File(getFilesDir(), "vmslink");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath(); if (p == null || p.equals("/")) p = "/index.html";
                File f = new File(base, p.substring(1));
                Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("Access-Control-Allow-Origin", "*");
                try {
                    if (!f.getCanonicalPath().startsWith(base.getCanonicalPath()) || !f.isFile()) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, null);
                    return new WebResourceResponse(mime(p), "utf-8", 200, "OK", h, new FileInputStream(f));
                } catch (Exception e) { return null; }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                fileCb = cb; try { startActivityForResult(p.createIntent(), 7); } catch (Exception e) { fileCb = null; return false; } return true;
            }
        });
        setContentView(web);
        startForegroundService(new Intent(this, KeepService.class));
        String url = getIntent().getStringExtra("url");
        if (url != null) web.loadUrl(url);
        else {
            web.loadData("<body style='background:#000;color:#9ab;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:90vh'>Atualizando o VMSLink…</body>", "text/html", "utf-8");
            new Thread(() -> {
                try { Arq.prepare(this, base); } catch (Exception e) { }
                runOnUiThread(() -> web.loadUrl("https://" + HOST + "/index.html"));
            }).start();
        }
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html"; if (p.endsWith(".js")) return "text/javascript"; if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml"; if (p.endsWith(".png")) return "image/png"; if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".webmanifest")) return "application/manifest+json"; if (p.endsWith(".csv")) return "text/csv"; return "application/octet-stream";
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == 7 && fileCb != null) { fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); fileCb = null; }
    }

    // voltar sem querer não pode derrubar as câmeras no meio do REC
    @Override public void onBackPressed() {
        if (System.currentTimeMillis() - lastBack < 2000) { super.onBackPressed(); return; }
        lastBack = System.currentTimeMillis();
        Toast.makeText(this, "Toque voltar de novo para sair (as câmeras desconectam)", Toast.LENGTH_SHORT).show();
    }

    @Override protected void onDestroy() {
        ble.closeAll(); sys.close(); stopService(new Intent(this, KeepService.class)); web.destroy(); super.onDestroy();
    }
}
