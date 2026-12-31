package com.vmslink.ponte;

import android.app.ActivityOptions;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.hardware.display.DisplayManager;
import android.widget.RemoteViews;

// Widget da tela de fora do Galaxy Z Flip. O toque abre o tally ali mesmo, sem abrir o celular
// (jeito descrito pela Samsung: developer.samsung.com/galaxy-z/flex_window.html).
public class TallyWidget extends AppWidgetProvider {
    static final int TELA_DE_FORA = 1;

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        ActivityOptions o = ActivityOptions.makeBasic();
        if (((DisplayManager) c.getSystemService(Context.DISPLAY_SERVICE)).getDisplay(TELA_DE_FORA) != null) o.setLaunchDisplayId(TELA_DE_FORA);
        Intent i = new Intent(c, TallyActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.tally_widget);
        v.setOnClickPendingIntent(R.id.tally, PendingIntent.getActivity(c, 3, i, PendingIntent.FLAG_CANCEL_CURRENT | PendingIntent.FLAG_IMMUTABLE, o.toBundle()));
        m.updateAppWidget(ids, v);
    }
}
