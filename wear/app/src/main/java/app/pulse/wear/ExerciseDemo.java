package app.pulse.wear;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.*;
import android.widget.ImageView;
import java.io.*;
import java.util.Locale;
import org.json.*;

/** Only decode the two small frames for the currently visible exercise. */
final class ExerciseDemo {
    private static JSONObject index;

    static String key(String name) {
        String key = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return switch (key) {
            case "squats", "bodyweightsquats", "airsquat", "airsquats" -> "bodyweightsquat";
            case "gobletsquats" -> "gobletsquat";
            case "pushup", "regularpushups" -> "pushups";
            case "inclinepushups" -> "inclinepushup";
            case "glutebridge", "glutebridges", "bridgepose" -> "buttliftbridge";
            case "seatedcablerow" -> "seatedcablerows";
            case "hipthrust" -> "barbellhipthrust";
            case "splitsquat" -> "splitsquatwithdumbbells";
            case "sideplank" -> "sidebridge";
            case "chestflies", "chestfly", "dumbbellflies" -> "dumbbellflyes";
            case "chestpress", "machinechestpress" -> "leveragechestpress";
            case "shoulderpress", "dbshoulderpress" -> "dumbbellshoulderpress";
            case "bicepcurl", "bicepcurls", "bicepscurl", "dumbbellbicepscurl" -> "dumbbellbicepcurl";
            case "lateralraise", "dumbbelllateralraise" -> "sidelateralraise";
            case "farmercarry", "farmerscarry" -> "farmerswalk";
            case "hammercurl" -> "hammercurls";
            case "latpulldown" -> "widegriplatpulldown";
            case "lyinglegcurl" -> "lyinglegcurls";
            case "inclinedumbbellbenchpress", "inclinedbpress" -> "inclinedumbbellpress";
            case "onearmdbrow" -> "onearmdumbbellrow";
            case "dbbenchpress" -> "dumbbellbenchpress";
            case "balasana", "childsposebalasana" -> "childspose";
            case "catcow", "catcowpose", "catcamel" -> "catstretch";
            default -> key;
        };
    }

    static ImageView create(Context context, String name, boolean animate) {
        try {
            var assets = context.getAssets();
            if (index == null) {
                try (var in = new BufferedReader(new InputStreamReader(assets.open("guides.json")))) {
                    index = new JSONObject(in.readLine());
                }
            }
            JSONArray frames = index.optJSONArray(key(name));
            if (frames == null) return null;
            var loop = new AnimationDrawable();
            try (var fd = assets.openFd("guides.bin"); var in = fd.createInputStream()) {
                in.getChannel().position(fd.getStartOffset() + frames.getJSONArray(0).getLong(0));
                for (int i = 0; i < frames.length(); i++) {
                    var bytes = new byte[frames.getJSONArray(i).getInt(1)];
                    new DataInputStream(in).readFully(bytes);
                    Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (bitmap == null) return null;
                    loop.addFrame(new BitmapDrawable(context.getResources(), bitmap), 1100);
                }
            }
            var image = new ImageView(context);
            image.setContentDescription(name + " · movement demonstration");
            image.setImageDrawable(loop);
            if (animate) image.post(loop::start);
            return image;
        } catch (IOException | JSONException e) { return null; }
    }
}
