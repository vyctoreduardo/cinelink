package com.vmslink.relogio;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

// Casca do VMSLink para o Galaxy Watch: abre a página do relógio servida pela ponte.
// Tudo o que é tela vem da ponte (do GitHub), então atualizar o VMSLink não exige reinstalar este APK.
public class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;
    private float acc = 0;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("vmslink", MODE_PRIVATE);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView v, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) v.loadUrl("file:///android_asset/setup.html?erro=1");
            }
        });
        setContentView(web);
        web.requestFocus();
        String host = prefs.getString("host", "");
        web.loadUrl(host.isEmpty() ? "file:///android_asset/setup.html" : "http://" + host + "/relogio.html");
    }

    // Aro giratório (Wear OS): vira passos de + / − na página
    @Override
    public boolean onGenericMotionEvent(MotionEvent ev) {
        if (ev.getAction() == MotionEvent.ACTION_SCROLL && ev.isFromSource(InputDevice.SOURCE_ROTARY_ENCODER)) {
            acc += -ev.getAxisValue(MotionEvent.AXIS_SCROLL);
            if (Math.abs(acc) >= 0.9f) {
                int d = acc > 0 ? 1 : -1;
                acc = 0;
                web.evaluateJavascript("window.vmsStep&&window.vmsStep(" + d + ")", null);
            }
            return true;
        }
        return super.onGenericMotionEvent(ev);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.vmsBack?window.vmsBack():false", (r) -> { if (!"true".equals(r)) MainActivity.super.onBackPressed(); });
    }

    class Bridge {
        @JavascriptInterface
        public void save(String host) {
            prefs.edit().putString("host", host).apply();
            runOnUiThread(() -> web.loadUrl("http://" + host + "/relogio.html"));
        }
        @JavascriptInterface
        public String host() { return prefs.getString("host", ""); }
        @JavascriptInterface
        public void setup() { runOnUiThread(() -> web.loadUrl("file:///android_asset/setup.html")); }
        @JavascriptInterface
        public void vibrate(String pattern) {
            try {
                String[] p = pattern.split(",");
                long[] t = new long[p.length + 1];
                t[0] = 0;
                for (int i = 0; i < p.length; i++) t[i + 1] = Long.parseLong(p[i].trim());
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) v.vibrate(VibrationEffect.createWaveform(t, -1));
            } catch (Exception e) { }
        }
    }
}
