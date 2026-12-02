package app.pulse.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationManager;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.widget.Button;
import android.widget.Chronometer;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.UUID;

public final class ReminderWalkActivity extends Activity {
    private String owner;
    private String id;
    private long started;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        owner = new ReminderAlarms(this).owner();
        if (owner == null || !owner.equals(getIntent().getStringExtra("owner"))) {
            finish();
            return;
        }
        getSystemService(NotificationManager.class).cancel(2);

        var walk = getPreferences(MODE_PRIVATE);
        if (owner.equals(walk.getString("owner", null))) {
            id = walk.getString("id", null);
            started = walk.getLong("start", 0);
        }
        if (id == null || started <= 0 || started > System.currentTimeMillis()) {
            id = UUID.randomUUID().toString();
            started = System.currentTimeMillis();
            walk.edit().putString("owner", owner).putString("id", id).putLong("start", started).apply();
        }

        var root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(24, 24, 24, 24);
        var title = new TextView(this);
        title.setText(R.string.walk_timer);
        title.setTextSize(24);
        root.addView(title);

        var clock = new Chronometer(this);
        clock.setTextSize(48);
        clock.setBase(SystemClock.elapsedRealtime() - (System.currentTimeMillis() - started));
        clock.start();
        root.addView(clock);

        var done = new Button(this);
        done.setText(R.string.finish_walk);
        done.setAllCaps(false);
        done.setOnClickListener(view -> finishWalk());
        root.addView(done);
        setContentView(root);
    }

    private void finishWalk() {
        long now = System.currentTimeMillis();
        if (now <= started || !owner.equals(new ReminderAlarms(this).owner())
                || !new ReminderLogs(this).save(owner, id, "walk", started, now)) {
            Toast.makeText(this, R.string.reminder_save_error, Toast.LENGTH_SHORT).show();
            return;
        }
        getPreferences(MODE_PRIVATE).edit().clear().apply();
        Toast.makeText(this, R.string.walk_saved, Toast.LENGTH_SHORT).show();
        finish();
    }

    @Override
    public void onBackPressed() {
        new AlertDialog.Builder(this).setMessage(R.string.discard_walk_question)
                .setNegativeButton(android.R.string.cancel, null)
                .setPositiveButton(R.string.discard_walk, (dialog, which) -> {
                    getPreferences(MODE_PRIVATE).edit().clear().apply();
                    finish();
                }).show();
    }
}
