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
                try { Arq.prepare(this, base); } catch (Exception e) { Arq.status(this, "erro ao preparar: " + e.getMessage()); }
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

}
