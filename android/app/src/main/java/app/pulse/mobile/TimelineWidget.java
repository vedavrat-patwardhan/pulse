package app.pulse.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONException;
import org.json.JSONObject;

public final class TimelineWidget extends AppWidgetProvider {
    private static final String REFRESH = "app.pulse.reminders.REFRESH_TIMELINE_WIDGET";
    private static final int FLAGS = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
    private static int accountGeneration;

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        render(context, manager, ids);
        TimelineWidgetRefresh.schedule(context);
        TimelineWidgetRefresh.enqueue(context);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (REFRESH.equals(intent.getAction())) TimelineWidgetRefresh.enqueue(context);
        else super.onReceive(context, intent);
    }

    @Override public void onDisabled(Context context) {
        TimelineWidgetRefresh.cancel(context);
        clear(context, false);
    }

    static int[] ids(Context context, AppWidgetManager manager) {
        return manager.getAppWidgetIds(new ComponentName(context, TimelineWidget.class));
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("timeline-widget", Context.MODE_PRIVATE);
    }

    static synchronized int generation() { return accountGeneration; }

    static synchronized void clear(Context context, boolean signedOut) {
        accountGeneration += 1;
        prefs(context).edit().remove("snapshot").putBoolean("signed-out", signedOut).apply();
        redraw(context);
    }

    static synchronized void accept(Context context, int generation, String snapshot, boolean signedOut) {
        if (accountGeneration != generation) return;
        prefs(context).edit().putString("snapshot", snapshot).putBoolean("signed-out", signedOut).apply();
        redraw(context);
    }

    static JSONObject snapshot(Context context) {
        try {
            var result = new JSONObject(prefs(context).getString("snapshot", "{}"));
            return result.optLong("expiresAt") > System.currentTimeMillis() ? result : null;
        } catch (JSONException invalid) {
            return null;
        }
    }

    static void redraw(Context context) {
        var manager = AppWidgetManager.getInstance(context);
        int[] ids = ids(context, manager);
        if (ids.length > 0) render(context, manager, ids);
    }

    private static void render(Context context, AppWidgetManager manager, int[] ids) {
        var snapshot = snapshot(context);
        var rows = snapshot == null ? null : snapshot.optJSONArray("rows");
        var packageName = context.getPackageName();
        var views = new RemoteViews(packageName, R.layout.timeline_widget);
        views.setRemoteAdapter(R.id.widget_rows, new Intent(context, TimelineWidgetRows.class));
        boolean hasRows = rows != null && rows.length() > 0;
        views.setViewVisibility(R.id.widget_rows, hasRows ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_message, hasRows ? View.GONE : View.VISIBLE);
        int message = rows != null ? R.string.timeline_widget_empty : prefs(context).getBoolean("signed-out", false)
                ? R.string.timeline_widget_sign_in : R.string.timeline_widget_load;
        views.setTextViewText(R.id.widget_message, context.getText(message));
        views.setOnClickPendingIntent(R.id.widget_open_today, open(context, MainActivity.ACTION_REMINDER));
        views.setOnClickPendingIntent(R.id.widget_tempo, open(context, MainActivity.ACTION_WIDGET_TEMPO));
        views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(context, 0,
                new Intent(context, TimelineWidget.class).setAction(REFRESH), FLAGS));
        manager.updateAppWidget(ids, views);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_rows);
    }

    private static PendingIntent open(Context context, String action) {
        return PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class).setAction(action)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP), FLAGS);
    }
}
