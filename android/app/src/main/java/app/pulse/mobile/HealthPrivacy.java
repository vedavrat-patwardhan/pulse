package app.pulse.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;

public final class HealthPrivacy extends Activity {
    static final String POLICY = "With your permission Pulse reads daily step totals, the latest weight and resting heart rate from Health Connect. These sync to your signed-in Pulse account for tracking, trends and personalised coaching. Your recorded workouts and available workout heart rate samples are written back to Health Connect, where other apps you authorise can read them.\n\nSync runs while you use Pulse. No location or routes are read. You can choose individual permissions and stop syncing in Me → Wear OS or revoke access in Health Connect. Disconnecting leaves existing copies in each service. Delete those separately in Pulse and Health Connect.";
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        new AlertDialog.Builder(this).setTitle("Pulse and Health Connect").setMessage(POLICY)
            .setPositiveButton("Close",null).setOnDismissListener(d -> finish()).show();
    }
}
