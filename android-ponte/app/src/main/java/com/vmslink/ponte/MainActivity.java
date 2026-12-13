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

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 1);
        LinearLayout col = new LinearLayout(this); col.setOrientation(LinearLayout.VERTICAL); col.setPadding(40, 60, 40, 40); col.setBackgroundColor(Color.BLACK);
        TextView t = new TextView(this); t.setText("VMSLink Ponte"); t.setTextSize(26); t.setTextColor(Color.rgb(47, 125, 255)); t.setTypeface(null, Typeface.BOLD); col.addView(t);
        info = new TextView(this); info.setTextColor(Color.WHITE); info.setTextSize(15); info.setPadding(0, 20, 0, 20); col.addView(info);
        col.addView(btn("Abrir o VMSLink neste celular", Color.rgb(47, 125, 255), v -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("http://localhost:9911/")))));
        col.addView(btn("Atualizar agora (GitHub)", Color.rgb(24, 48, 90), v -> { svc("STOP"); h.postDelayed(() -> svc(null), 1500); }));
        col.addView(btn("Ligar", Color.rgb(24, 48, 90), v -> svc(null)));
        col.addView(btn("Parar a ponte", Color.rgb(58, 20, 24), v -> svc("STOP")));
        log = new TextView(this); log.setTextColor(Color.rgb(150, 170, 190)); log.setTypeface(Typeface.MONOSPACE); log.setTextSize(11); log.setPadding(0, 24, 0, 0);
        col.addView(log);
        ScrollView sv = new ScrollView(this); sv.addView(col); sv.setBackgroundColor(Color.BLACK);
        setContentView(sv);
        svc(null);
        h.post(new Runnable() { public void run() { refresh(); h.postDelayed(this, 1000); } });
    }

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
