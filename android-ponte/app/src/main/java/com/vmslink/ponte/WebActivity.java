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

// O VMSLink completo dentro do app (sem Chrome). A interface vem dentro do APK e fica guardada no celular:
// abre na hora, mesmo sem internet. Atualizações do GitHub (main) são baixadas em segundo plano e entram
// na próxima abertura (nunca no meio de uma gravação). Bluetooth, voz, vibração e arquivos pelo Android.
public class WebActivity extends Activity {
    static final String HOST = "vmslink.app";
    private WebView web; private BleBridge ble; private SysBridge sys; private long lastBack = 0;
    private ValueCallback<Uri[]> fileCb; private int dpi;
    static boolean aberta = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b); aberta = true; dpi = getResources().getConfiguration().densityDpi;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // sem a permissão de Bluetooth o Android não acha as câmeras: pede de novo aqui se faltar
        String[] perms = android.os.Build.VERSION.SDK_INT >= 31
            ? new String[] { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT" }
            : new String[] { "android.permission.ACCESS_FINE_LOCATION" };
        for (String pm : perms) if (checkSelfPermission(pm) != android.content.pm.PackageManager.PERMISSION_GRANTED) { requestPermissions(perms, 2); break; }
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        ble = new BleBridge(this, web); sys = new SysBridge(this);
        web.addJavascriptInterface(ble, "AndroidBLE"); web.addJavascriptInterface(sys, "AndroidSys");
        final File base = new File(getFilesDir(), "vmslink");
        web.setWebViewClient(new WebViewClient() {
            // links para fora (GitHub, planilha…) abrem no app certo do celular; o VMSLink fica onde está
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String h = u.getHost() == null ? "" : u.getHost();
                if (HOST.equals(h) || h.equals("localhost") || h.equals("127.0.0.1") || h.matches("^(10|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\..*")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return arquivo(base, r.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                fileCb = cb; try { startActivityForResult(p.createIntent(), 7); } catch (Exception e) { fileCb = null; return false; } return true;
            }
        });
        setContentView(web);
        // borda esquerda (meio da tela) fica para o app: arrastar abre o menu lateral sem disparar o "voltar" do Android
        if (android.os.Build.VERSION.SDK_INT >= 29) web.addOnLayoutChangeListener((vv, l0, t0, r0, b0, ol0, ot0, or0, ob0) -> {
            float dd = getResources().getDisplayMetrics().density; int hh = b0 - t0, exx = (int) (200 * dd);
            vv.setSystemGestureExclusionRects(java.util.Collections.singletonList(new android.graphics.Rect(0, Math.max(0, (hh - exx) / 2), (int) (40 * dd), Math.min(hh, (hh + exx) / 2))));
        });
        startForegroundService(new Intent(this, KeepService.class));
        String url = getIntent().getStringExtra("url");
        if (url != null) { web.loadUrl(url); return; }
        // abre já com a cópia do aparelho; a rede só é usada depois, em segundo plano
        new Thread(() -> {
            try { Arq.installLocal(this, base); } catch (Exception e) { }
            runOnUiThread(() -> web.loadUrl("https://" + HOST + "/index.html"));
            if (Arq.download(this)) runOnUiThread(() -> Toast.makeText(this, "VMSLink: versão nova baixada. Entra na próxima vez que abrir o app.", Toast.LENGTH_LONG).show());
        }).start();
    }

    // entrega um arquivo guardado no celular como se fosse https://vmslink.app/…
    static WebResourceResponse arquivo(File base, Uri u) {
        if (!HOST.equals(u.getHost())) return null;
        String p = u.getPath(); if (p == null || p.equals("/")) p = "/index.html";
        File f = new File(base, p.substring(1));
        Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("Access-Control-Allow-Origin", "*");
        try {
            if (!f.getCanonicalPath().startsWith(base.getCanonicalPath()) || !f.isFile()) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, null);
            return new WebResourceResponse(mime(p), "utf-8", 200, "OK", h, new FileInputStream(f));
        } catch (Exception e) { return null; }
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

    // Celular dobrável: ao mudar de tela, a página e o Bluetooth continuam. O WebView só acerta a escala se for recolocado.
    @Override public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        if (c.densityDpi == dpi) return;
        dpi = c.densityDpi; android.view.ViewGroup p = (android.view.ViewGroup) web.getParent();
        if (p != null) { p.removeView(web); p.addView(web); }
    }

    @Override protected void onDestroy() {
        aberta = false;
        ble.closeAll(); sys.close(); stopService(new Intent(this, KeepService.class)); web.destroy(); super.onDestroy();
    }
}
