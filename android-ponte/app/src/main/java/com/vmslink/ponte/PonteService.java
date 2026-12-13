package com.vmslink.ponte;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

// Roda a ponte (Node.js) num processo próprio (":node"). Para parar ou atualizar, o processo é encerrado
// e um novo é criado, porque o Node só pode ser iniciado uma vez por processo.
public class PonteService extends Service {
    static { System.loadLibrary("node"); System.loadLibrary("native-lib"); }
    public static native int startNode(String[] args, String logPath);

    static final String REPO_ZIP = "https://codeload.github.com/vyctoreduardo/cinelink/zip/refs/heads/main";
    static final String[] SKIP = { "wear/", "android-ponte/", "descarga/", "companion/", ".github/" };
    private static boolean started = false;
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP".equals(intent.getAction())) {
            Arq.status(this, "parada");
            stopForeground(true); stopSelf();
            android.os.Process.killProcess(android.os.Process.myPid());
            return START_NOT_STICKY;
        }
        startForeground(1, notif(), Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        if (!started) {
            started = true;
            wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vmslink:ponte");
            wake.acquire();
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "vmslink:ponte");
            wifi.acquire();
            new Thread(() -> {
                File base = new File(getFilesDir(), "vmslink");
                try { prepare(base); } catch (Exception e) { Arq.status(this, "erro ao preparar: " + e.getMessage()); }
                Arq.status(this, "ligada");
                int r = startNode(new String[] { "node", new File(base, "ponte/ponte.js").getAbsolutePath() }, new File(getFilesDir(), "ponte.log").getAbsolutePath());
                Arq.status(this, "a ponte parou (código " + r + ")");
            }, "node").start();
        }
        return START_STICKY;
    }

    private Notification notif() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel("ponte", "Ponte VMSLink", NotificationManager.IMPORTANCE_LOW));
        PendingIntent pi = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "ponte").setContentTitle("VMSLink Ponte ligada")
            .setContentText("Câmeras, ATEM, celular e relógio pela porta 9911").setSmallIcon(R.drawable.ic_ponte)
            .setContentIntent(pi).setOngoing(true).build();
    }

    // 1) primeira vez (ou APK novo): copia a versão que veio dentro do APK, com as dependências
    // 2) toda vez que liga: baixa o main do GitHub e atualiza os arquivos (sem internet, segue com o que tem)
    private void prepare(File base) throws Exception {
        String stamp = readAsset("bundle.txt");
        File st = new File(getFilesDir(), "bundle.txt");
        if (!base.exists() || !stamp.equals(Arq.readFile(st))) {
            Arq.status(this, "instalando…");
            try (InputStream in = getAssets().open("bundle.zip")) { unzip(in, base, false); }
            Arq.write(st, stamp);
        }
        Arq.status(this, "procurando atualização no GitHub…");
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(REPO_ZIP).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(20000);
            if (c.getResponseCode() == 200) {
                File tmp = new File(getCacheDir(), "main.zip");
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) { copy(in, out); }
                try (InputStream in = new java.io.FileInputStream(tmp)) { unzip(in, base, true); }
                Arq.write(new File(getFilesDir(), "atualizado.txt"), new java.text.SimpleDateFormat("dd/MM HH:mm").format(new java.util.Date()));
            }
        } catch (Exception e) { Arq.write(new File(getFilesDir(), "atualizado.txt"), "sem internet: usando a versão guardada"); }
    }

    private void unzip(InputStream in, File base, boolean stripTop) throws Exception {
        try (ZipInputStream z = new ZipInputStream(in)) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName();
                if (stripTop) { int i = n.indexOf('/'); if (i < 0) continue; n = n.substring(i + 1); }
                if (n.isEmpty() || n.contains("..")) continue;
                boolean skip = false; for (String s : SKIP) if (n.startsWith(s)) skip = true;
                if (skip) continue;
                File f = new File(base, n);
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                try (OutputStream out = new FileOutputStream(f)) { copy(z, out); }
            }
        }
    }

    private String readAsset(String n) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open(n)))) { return r.readLine().trim(); } catch (Exception e) { return "?"; }
    }
    private static void copy(InputStream in, OutputStream out) throws java.io.IOException { byte[] b = new byte[65536]; int k; while ((k = in.read(b)) > 0) out.write(b, 0, k); }
}
