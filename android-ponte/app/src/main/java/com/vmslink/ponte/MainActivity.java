package com.vmslink.ponte;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.File;
import java.io.RandomAccessFile;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;

// Tela da ponte: liga/para, atualiza pelo GitHub, mostra os endereços e o registro.
public class MainActivity extends Activity {
    private TextView info, log;
    private final Handler h = new Handler(Looper.getMainLooper());

    private LinearLayout col;
    private boolean panel = false;
    private static final String WEB = "https://vyctoreduardo.github.io/cinelink/";

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        // Bluetooth (procurar e conectar as câmeras) e notificação da ponte
        if (Build.VERSION.SDK_INT >= 31) requestPermissions(Build.VERSION.SDK_INT >= 33
            ? new String[] { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT", "android.permission.POST_NOTIFICATIONS" }
            : new String[] { "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT" }, 1);
        else requestPermissions(new String[] { "android.permission.ACCESS_FINE_LOCATION" }, 1);
        col = new LinearLayout(this); col.setOrientation(LinearLayout.VERTICAL); col.setPadding(40, 60, 40, 40); col.setBackgroundColor(Color.BLACK);
        ScrollView sv = new ScrollView(this); sv.addView(col); sv.setBackgroundColor(Color.BLACK);
        setContentView(sv);
        if ("ponte".equals(getSharedPreferences("vmslink", MODE_PRIVATE).getString("modo", ""))) showPonte(); else showChooser();
        h.post(new Runnable() { public void run() { if (panel) refresh(); h.postDelayed(this, 1000); } });
    }

    private void title(String sub) {
        col.removeAllViews();
        TextView t = new TextView(this); t.setText("VMSLink"); t.setTextSize(28); t.setTextColor(Color.rgb(47, 125, 255)); t.setTypeface(null, Typeface.BOLD); col.addView(t);
        TextView s = new TextView(this); s.setText(sub); s.setTextColor(Color.rgb(150, 170, 190)); s.setTextSize(15); s.setPadding(0, 6, 0, 24); col.addView(s);
    }

    private void note(String txt) { TextView n = new TextView(this); n.setText(txt); n.setTextColor(Color.rgb(150, 170, 190)); n.setTextSize(13); n.setPadding(4, 0, 4, 24); col.addView(n); }

    // Tela inicial: escolher como este celular trabalha
    private void showChooser() {
        panel = false; mode("");
        title("Como este celular vai trabalhar?");
        col.addView(btn("📷  Câmeras direto (sem ponte)", Color.rgb(47, 125, 255), v -> startActivity(new Intent(this, WebActivity.class))));
        note("O VMSLink completo aqui no app, com as câmeras no Bluetooth deste celular. Atualiza sozinho pelo GitHub e funciona sem internet.");
        col.addView(btn("🔗  Ser a ponte", Color.rgb(24, 48, 90), v -> showPonte()));
        note("Liga a ponte neste celular: ATEM, outros celulares, relógio e Stream Deck se conectam a ele. As câmeras no Bluetooth deste celular também entram.");
    }

    private void showPonte() {
        panel = true; mode("ponte");
        title("Modo ponte");
        info = new TextView(this); info.setTextColor(Color.WHITE); info.setTextSize(15); info.setPadding(0, 0, 0, 20); col.addView(info);
        col.addView(btn("Abrir o VMSLink neste celular", Color.rgb(47, 125, 255), v -> startActivity(new Intent(this, WebActivity.class).putExtra("url", "http://localhost:9911/"))));
        col.addView(btn("Atualizar agora (GitHub)", Color.rgb(24, 48, 90), v -> { svc("STOP"); h.postDelayed(() -> svc(null), 1500); }));
        col.addView(btn("Parar a ponte", Color.rgb(58, 20, 24), v -> svc("STOP")));
        col.addView(btn("◀ Trocar o modo", Color.rgb(40, 40, 40), v -> { svc("STOP"); showChooser(); }));
        log = new TextView(this); log.setTextColor(Color.rgb(150, 170, 190)); log.setTypeface(Typeface.MONOSPACE); log.setTextSize(11); log.setPadding(0, 24, 0, 0);
        col.addView(log);
        svc(null); refresh();
    }

    private void mode(String m) { getSharedPreferences("vmslink", MODE_PRIVATE).edit().putString("modo", m).apply(); }

    // Chrome tem Bluetooth no navegador; se não houver Chrome, usa o navegador padrão
    private void openWeb(String url) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); i.setPackage("com.android.chrome");
        try { startActivity(i); } catch (Exception e) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
    }

    @Override
    public void onBackPressed() { if (panel) showChooser(); else super.onBackPressed(); }

    private Button btn(String s, int bg, android.view.View.OnClickListener l) {
        Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setTextSize(17); b.setTextColor(Color.WHITE); b.setBackgroundColor(bg); b.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, 150); p.setMargins(0, 12, 0, 12); b.setLayoutParams(p); b.setOnClickListener(l); return b;
    }

    private void svc(String action) {
        Intent i = new Intent(this, PonteService.class); if (action != null) i.setAction(action);
        if (action == null) startForegroundService(i); else startService(i);
    }

    private void refresh() {
        StringBuilder s = new StringBuilder();
        s.append("Situação: ").append(Arq.readFile(new File(getFilesDir(), "status.txt"))).append('\n');
        String up = Arq.readFile(new File(getFilesDir(), "atualizado.txt"));
        if (!up.isEmpty()) s.append("Atualizado: ").append(up).append('\n');
        s.append("\nNeste celular (Bluetooth funciona): http://localhost:9911\n");
        for (String ip : ips()) s.append("\nOutros aparelhos: http://").append(ip).append(":9911\nRelógio: http://").append(ip).append(":9911/relogio.html  (IP ").append(ip).append(")\n");
        info.setText(s.toString());
        log.setText(tail(new File(getFilesDir(), "ponte.log"), 3000));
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
