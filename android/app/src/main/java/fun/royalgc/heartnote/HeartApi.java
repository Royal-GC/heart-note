package fun.royalgc.heartnote;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

final class HeartApi {
    static final String SITE = "https://royalgc.fun/heart-note/";
    static final String TOKEN = "token";
    static final String BACKGROUND = "background";
    static final String NOTIFIED = "notified";

    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("inbox", Context.MODE_PRIVATE);
    }

    static JSONObject request(String path, String token, JSONObject payload) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(SITE + "api" + path).openConnection();
        try {
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(path.contains("wait=") ? 32000 : 10000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/json");
            if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
            if (payload != null) {
                byte[] data = payload.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setFixedLengthStreamingMode(data.length);
                try (java.io.OutputStream output = connection.getOutputStream()) {
                    output.write(data);
                }
            }
            int status = connection.getResponseCode();
            boolean success = status >= 200 && status < 300;
            InputStream response = success ? connection.getInputStream() : connection.getErrorStream();
            if (response == null) throw new ApiException(status, "");
            try (InputStream input = response; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                byte[] block = new byte[2048];
                for (int count; (count = input.read(block)) != -1; ) {
                    if (buffer.size() + count > 256 * 1024) throw new IOException("Response too large");
                    buffer.write(block, 0, count);
                }
                JSONObject body;
                try {
                    body = new JSONObject(buffer.toString("UTF-8"));
                } catch (JSONException invalid) {
                    if (success) throw invalid;
                    throw new ApiException(status, "");
                }
                if (!success) throw new ApiException(status, body.optString("error"));
                return body;
            }
        } finally {
            connection.disconnect();
        }
    }

    static String caption(JSONObject message) {
        switch (message.optString("kind")) {
            case "miss": return "想你了";
            case "hug": return "抱抱你";
            case "goodnight": return "晚安，好梦";
            case "home": return "我到家啦";
            default: return message.optString("text");
        }
    }

    static String explain(Exception error, String fallback) {
        if (error instanceof ApiException) {
            ApiException api = (ApiException) error;
            switch (api.code) {
                case "invalid_invite": return "配对码似乎输错了，再核对一下。";
                case "invite_expired": return "配对码已过期，请对方打开信箱查看新码。";
                case "room_full": return "这个配对码已经用过了。";
                case "invalid_reply": return "找不到引用的消息，请取消引用后再试。";
                case "not_paired": return "先等对方完成配对。";
                case "unauthorized": return "信箱凭证已失效。";
                case "rate_limited": return "操作有点频繁，稍等一下再试。";
            }
            if (api.status == 429 || api.status == 503) return "稍等一下再试。";
        }
        return fallback;
    }

    static final class ApiException extends IOException {
        final int status;
        final String code;

        ApiException(int status, String code) {
            super("HTTP " + status);
            this.status = status;
            this.code = code;
        }
    }

    private HeartApi() {}
}
