package com.vmslink.ponte;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.File;

// Tally de tela cheia (tally.html). Fica separado do VMSLink para poder abrir na tela de fora do Galaxy Z Flip:
// o toque no widget (TallyWidget) traz esta tela para lá. Ao trocar de tela o Android a recria, e a página religa
// sozinha na ponte, já com a câmera escolhida.
public class TallyActivity extends Activity {
    private WebView web; private long voltou = 0;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        web = new WebView(this); web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        final File base = new File(getFilesDir(), "vmslink");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !WebActivity.HOST.equals(r.getUrl().getHost()); }
            // se o Android derrubar a página (pouca memória), a tela é refeita em vez de o app fechar
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return WebActivity.arquivo(base, r.getUrl()); }
        });
        setContentView(web); telaCheia();
        final boolean fora = fora(), ponte = "ponte".equals(getSharedPreferences("vmslink", MODE_PRIVATE).getString("modo", "")), nova = b == null;
        new Thread(() -> {
            // não troca os arquivos com o VMSLink ou a ponte abertos neste celular
            boolean livre = !WebActivity.aberta && !ponte;
            if (livre || !new File(base, "tally.html").isFile()) try { Arq.installLocal(this, base); } catch (Exception e) { }
            runOnUiThread(() -> { if (!isDestroyed()) web.loadUrl("https://" + WebActivity.HOST + "/tally.html?app=1" + (fora ? "&fora=1" : "") + "&nome=" + android.net.Uri.encode(Build.MODEL) + (ponte ? "&ponte=localhost:9911" : "")); });
            if (livre && nova && !fora) Arq.download(this);
        }).start();
    }

    // tela 0 = a de dentro; no Z Flip a de fora é outra
    private boolean fora() { return getWindowManager().getDefaultDisplay().getDisplayId() != 0; }

    // fica preso na câmera sem ninguém por perto: um esbarrão no voltar não pode fechar
    @Override public void onBackPressed() {
        if (System.currentTimeMillis() - voltou < 2000) { super.onBackPressed(); return; }
        voltou = System.currentTimeMillis(); android.widget.Toast.makeText(this, "Toque voltar de novo para sair do tally", android.widget.Toast.LENGTH_SHORT).show();
    }

    private void telaCheia() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) telaCheia(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
