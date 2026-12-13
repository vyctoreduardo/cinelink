package com.vmslink.ponte;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

// Mantém o VMSLink vivo com a tela apagada ou em segundo plano (o Bluetooth com as câmeras não cai)
public class KeepService extends Service {
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent intent, int flags, int id) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel("app", "VMSLink ativo", NotificationManager.IMPORTANCE_LOW));
        PendingIntent pi = PendingIntent.getActivity(this, 0, new Intent(this, WebActivity.class).addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "app").setContentTitle("VMSLink ativo").setContentText("Câmeras conectadas continuam ligadas")
            .setSmallIcon(R.drawable.ic_ponte).setContentIntent(pi).setOngoing(true).build();
        startForeground(2, n, Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0);
        return START_STICKY;
    }
}
