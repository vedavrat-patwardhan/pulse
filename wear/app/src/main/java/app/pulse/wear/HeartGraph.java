package app.pulse.wear;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;
import org.json.JSONArray;

final class HeartGraph extends View {
    private final JSONArray samples;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private int span;

    HeartGraph(Context context, JSONArray samples, int span) {
        super(context);
        this.samples = samples;
        this.span = Math.max(1, span);
        setContentDescription("Heart rate over time");
        paint.setStrokeCap(Paint.Cap.ROUND);
    }

    void update(int seconds) {
        if (seconds == span || seconds <= 0) return;
        span = seconds;
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        int min = 250, max = 0;
        for (int i = 0; i < samples.length(); i++) {
            int rate = samples.optJSONArray(i).optInt(1);
            min = Math.min(min, rate);
            max = Math.max(max, rate);
        }
        float width = getWidth() - 12, h = getHeight() - 16;
        int last = -100;
        float px = 0, py = 0;
        paint.setColor(0xff344437);
        paint.setStrokeWidth(2);
        for (int i = 0; i <= 2; i++) canvas.drawLine(6, 8+h*i/2, width+6, 8+h*i/2, paint);
        paint.setColor(0xffff9583);
        paint.setStrokeWidth(5);
        for (int i = 0; i < samples.length(); i++) {
            var sample = samples.optJSONArray(i);
            int time = sample.optInt(0);
            float x = 6 + width * time / span;
            float y = 8 + h * (max + 3 - sample.optInt(1)) / (max - min + 6);
            if (time - last <= 15) canvas.drawLine(px, py, x, y, paint);
            else canvas.drawCircle(x, y, 4, paint);
            last = time; px = x; py = y;
        }
    }
}
