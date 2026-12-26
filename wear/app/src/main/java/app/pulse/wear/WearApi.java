package app.pulse.wear;

import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONException;
import org.json.JSONObject;

final class WearApi {
    private static final String BASE = "https://pulse-vpp.vercel.app/api/v1/wear";
    private static final int MAX_RESPONSE_CHARS = 512_000;

    static final class ApiException extends IOException {
        final int status;
        ApiException(int status, String message) {
            super(message);
            this.status = status;
        }
    }

    JSONObject pair(String code) throws IOException, JSONException {
        return call("/pair", null, new JSONObject().put("code", code));
    }

    JSONObject workouts(String token) throws IOException, JSONException {
        return call("/workouts", token, null);
    }

    JSONObject live(String token, JSONObject message) throws IOException, JSONException {
        return call("/live",token,message);
    }

    JSONObject upload(String token, JSONObject workout) throws IOException, JSONException {
        return call("/sessions", token, workout);
    }

    JSONObject reminders(String token) throws IOException, JSONException {
        return call("/reminders", token, null);
    }

    private JSONObject call(String path, String token, JSONObject body) throws IOException, JSONException {
        var connection = (HttpsURLConnection) new URL(BASE + path).openConnection();
        connection.setConnectTimeout(9_000);
        connection.setReadTimeout(12_000);
        connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Accept", "application/json");
        if (token != null) connection.setRequestProperty("Authorization", "Bearer " + token);
        try {
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (var output = connection.getOutputStream()) {
                    output.write(bytes);
                }
            }
            int status = connection.getResponseCode();
            if (status != 200) {
                String message = switch (status) {
                    case 400 -> "Check the pairing code.";
                    case 401 -> token == null ? "Code expired or already used." : "Pair your watch again.";
                    case 429 -> "Wait a minute and retry.";
                    default -> "Pulse is temporarily unavailable.";
                };
                throw new ApiException(status, message);
            }
            try (var reader = new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)) {
                var text = new StringBuilder();
                char[] buffer = new char[2048];
                for (int n; (n = reader.read(buffer)) != -1;) {
                    if (text.length() + n > MAX_RESPONSE_CHARS) throw new IOException("Response too large");
                    text.append(buffer, 0, n);
                }
                return new JSONObject(text.toString());
            }
        } finally {
            connection.disconnect();
        }
    }
}
