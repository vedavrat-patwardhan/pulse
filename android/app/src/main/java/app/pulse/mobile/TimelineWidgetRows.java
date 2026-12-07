package app.pulse.mobile;

import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;

public final class TimelineWidgetRows extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new RemoteViewsFactory() {
            private JSONArray rows = new JSONArray();

            @Override public void onCreate() { onDataSetChanged(); }
            @Override public void onDataSetChanged() {
                var snapshot = TimelineWidget.snapshot(TimelineWidgetRows.this);
                var loaded = snapshot == null ? null : snapshot.optJSONArray("rows");
                rows = loaded == null ? new JSONArray() : loaded;
            }
            @Override public void onDestroy() { rows = new JSONArray(); }
            @Override public int getCount() { return rows.length(); }
            @Override public RemoteViews getViewAt(int position) {
                var row = rows.optJSONObject(position);
                if (row == null) return null;
                var views = new RemoteViews(getPackageName(), R.layout.timeline_widget_row);
                views.setTextViewText(R.id.widget_row_time, row.optString("time"));
                views.setTextViewText(R.id.widget_row_title, row.optString("title"));
                var status = row.optString("status");
                views.setTextViewText(R.id.widget_row_status, getText(switch (status) {
                    case "completed" -> R.string.timeline_widget_completed;
                    case "in_progress" -> R.string.timeline_widget_active;
                    case "paused" -> R.string.timeline_widget_paused;
                    case "skipped" -> R.string.timeline_widget_skipped;
                    case "logged" -> R.string.timeline_widget_logged;
                    default -> R.string.timeline_widget_upcoming;
                }));
                if ("completed".equals(status) || "logged".equals(status)) views.setTextColor(R.id.widget_row_status, 0xffc8f382);
                return views;
            }
            @Override public RemoteViews getLoadingView() { return null; }
            @Override public int getViewTypeCount() { return 1; }
            @Override public long getItemId(int position) { return position; }
            @Override public boolean hasStableIds() { return false; }
        };
    }
}
