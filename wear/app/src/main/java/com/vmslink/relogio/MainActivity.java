package com.vmslink.relogio;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Browser;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Atalho do VMSLink no Galaxy Watch: confere a ponte e abre a página do relógio no Samsung Internet.
// O relógio não tem WebView (new WebView() fecha o app), por isso a página abre no navegador.
// Tudo o que é tela de controle vem da ponte, então atualizar o VMSLink não exige reinstalar este APK.
public class MainActivity extends Activity {
    static final String NAVEGADOR = "com.sec.android.app.sbrowser";
    static final int LIMITE_MS = 3000;
    static final int ESPERA_MS = 1000; // tempo mínimo na tela "Abrindo", para dar para tocar em "Trocar IP"

    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private int tentativa = 0; // respostas de tentativas antigas são ignoradas

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("vmslink", MODE_PRIVATE);
        iniciar();
    }

    // Tocar no ícone com o app ainda aberto (singleTask) tenta de novo
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        iniciar();
    }

    @Override
    protected void onDestroy() {
        tentativa++;
        ui.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private void iniciar() {
        String host = prefs.getString("host", "");
        if (host.isEmpty()) telaEndereco(""); else conectar(host);
    }

    // "http://192.168.0.10/x" vira "192.168.0.10:9911"
    static String limpar(String v) {
        v = v.trim().replaceFirst("(?i)^https?://", "").replaceFirst("/.*$", "").trim();
        return v.isEmpty() || v.contains(":") ? v : v + ":9911";
    }

    private void conectar(String host) {
        final int t = ++tentativa;
        final long inicio = System.currentTimeMillis();
        telaAbrindo(host);
        new Thread(() -> {
            // o Wi-Fi do relógio pode estar acordando: tenta duas vezes
            final boolean ok = responde(host) || responde(host);
            long falta = ok ? Math.max(0, ESPERA_MS - (System.currentTimeMillis() - inicio)) : 0;
            ui.postDelayed(() -> {
                if (t != tentativa) return;
                if (ok) abrir(host);
                else telaEndereco("Não achei a ponte em " + curto(host) + ". Confira o IP e o Wi‑Fi.");
            }, falta);
        }).start();
    }

    private static boolean responde(String host) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("http://" + host + "/ping").openConnection();
            c.setConnectTimeout(LIMITE_MS);
            c.setReadTimeout(LIMITE_MS);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return false;
            byte[] r = new byte[7];
            int n = 0;
            try (InputStream in = c.getInputStream()) {
                for (int k; n < r.length && (k = in.read(r, n, r.length - n)) > 0; ) n += k;
            }
            return new String(r, 0, n, "UTF-8").equals("VMSLink");
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void abrir(String host) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("http://" + host + "/relogio.html"))
            .setPackage(NAVEGADOR)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(Browser.EXTRA_APPLICATION_ID, getPackageName()); // pede ao navegador para reusar a mesma aba
        try {
            startActivity(i);
            finish();
        } catch (ActivityNotFoundException | SecurityException e) {
            telaEndereco("Não consegui abrir o Samsung Internet. Instale ou ative esse navegador no relógio.");
        }
    }

    // ---------- telas ----------
    private static String curto(String host) { return host.replaceFirst(":9911$", ""); }

    private void telaAbrindo(String host) {
        LinearLayout l = base();
        l.addView(texto("Abrindo " + curto(host) + "…", 14, 0xFF99AABB));
        l.addView(botao("Trocar IP", 0xFF222A36, v -> { tentativa++; telaEndereco(""); }));
    }

    private void telaEndereco(String erro) {
        LinearLayout l = base();
        if (!erro.isEmpty()) l.addView(texto(erro, 13, 0xFFFF4D5A));
        l.addView(texto("IP do aparelho com a ponte", 13, 0xFF99AABB));
        EditText campo = new EditText(this);
        campo.setId(android.R.id.edit);
        campo.setSingleLine(true);
        campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        campo.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        campo.setHint("192.168.0.10");
        campo.setText(curto(prefs.getString("host", "")));
        campo.setTextSize(17);
        campo.setTextColor(Color.WHITE);
        campo.setHintTextColor(0xFF667788);
        campo.setGravity(Gravity.CENTER);
        campo.setBackground(fundo(0xFF18202C));
        campo.setPadding(dp(8), dp(8), dp(8), dp(8));
        campo.setOnEditorActionListener((v, acao, ev) -> { salvar(campo); return true; });
        l.addView(campo, largura());
        l.addView(botao("Conectar", 0xFF2F7DFF, v -> salvar(campo)));
    }

    private void salvar(EditText campo) {
        String host = limpar(campo.getText().toString());
        if (host.isEmpty()) return;
        prefs.edit().putString("host", host).apply();
        conectar(host);
    }

    // Coluna centralizada que rola; a margem evita a borda redonda do relógio
    private LinearLayout base() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER);
        int m = getResources().getDisplayMetrics().widthPixels / 8;
        l.setPadding(m, m, m, m);
        ScrollView s = new ScrollView(this);
        s.setFillViewport(true);
        s.setBackgroundColor(Color.BLACK);
        s.addView(l);
        setContentView(s);
        TextView t = texto("VMSLink", 19, Color.WHITE);
        t.setTypeface(null, android.graphics.Typeface.BOLD);
        l.addView(t);
        return l;
    }

    private TextView texto(String s, int sp, int cor) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(cor);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, dp(2), 0, dp(4));
        return t;
    }

    private Button botao(String s, int cor, View.OnClickListener f) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(Color.WHITE);
        b.setBackground(fundo(cor));
        b.setOnClickListener(f);
        b.setLayoutParams(largura());
        return b;
    }

    private LinearLayout.LayoutParams largura() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(6);
        return p;
    }

    private GradientDrawable fundo(int cor) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(cor);
        g.setCornerRadius(dp(24));
        return g;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
