package app.pulse.wear;

import android.os.SystemClock;
import java.util.concurrent.*;
import org.json.*;

/** Only transient progress here. Save & sync still uses UploadJob's durable, account-scoped queue. */
final class LiveLink {
    private static final ExecutorService NETWORK = Executors.newSingleThreadExecutor();
    private long lastSent;
    private int lastStep = -1;
    private boolean paused;
    private volatile boolean sending;
    volatile boolean offline;

    void publish(Session s, boolean discard) {
        if (!s.data.has("transfer") || s.owner.isEmpty()) return;
        long now = SystemClock.elapsedRealtime();
        boolean stopped = !s.clock.running();
        if (!discard && (sending || (lastStep == s.clock.index() && paused == stopped && now-lastSent < 12000))) return;
        try {
            var item = s.clock.current();
            int done = 0;
            for(int i=0;i<s.segments.length();i++){
                var entry = s.segments.getJSONObject(i);
                if(!entry.optBoolean("rest") && !entry.optBoolean("skipped")) done++;
            }
            var event = new JSONObject().put("owner",s.owner).put("transfer",s.data.getString("transfer"))
                .put("id",s.data.getString("id")).put("action",discard ? "discard" : "tick")
                .put("seq",System.currentTimeMillis()).put("completed",done)
                .put("paused",stopped).put("current",item==null?"Review on watch":item.name())
                .put("rest",item!=null && item.rest()).put("reps",s.reps);
            if(item!=null && item.seconds()>0 && !s.clock.waitForTap)event.put("remaining",(s.clock.timeLeft(now)+999)/1000);
            if(s.kg>=0)event.put("kg",s.kg);
            if(s.bpm>=20 && now-s.lastReading<=15000)event.put("bpm",s.bpm);
            lastStep=s.clock.index();
            paused=stopped;
            lastSent=now;
            sending=true;
            NETWORK.execute(()->{
                try {
                    String token=new DeviceKey(s.store).get();
                    if(token==null || !s.owner.equals(s.store.getString("owner","")))return;
                    new WearApi().live(token,event);
                    offline=false;
                } catch(Exception e){offline=true;}
                finally {sending=false;}
            });
        } catch(JSONException ignored){offline=true;}
    }
}
