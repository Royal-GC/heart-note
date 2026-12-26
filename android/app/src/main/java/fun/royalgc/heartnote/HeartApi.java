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
    static final String CHAT_FONT = "chat-font";
    static final String CHAT_BACKGROUND = "chat-background";
    static final String WALLPAPER_MODE = "wallpaper-mode";
    static final String WALLPAPER_COLOR = "wallpaper-color";
    static final String WALLPAPER_TRANSPARENCY = "wallpaper-transparency";
    static final String CHAT_SPACING = "chat-spacing";
    static final String HAPTICS = "haptics";
    static final String PRIVATE_NOTIFY = "private-notify";

    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("inbox", Context.MODE_PRIVATE);
    }

    static JSONObject request(String path, String token, JSONObject payload) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(SITE + "api" + path).openConnection();
        try {
            // Widget broadcasts have a short running window. A vault write can
            // take longer than a text request even on a healthy connection.
            boolean summary = path.startsWith("/widget/cards");
            boolean photo = payload != null && (path.equals("/meals") || path.equals("/photos")
                    || path.equals("/vault") || path.equals("/widget/cover"));
            connection.setConnectTimeout(summary ? 3000 : 8000);
            connection.setReadTimeout(summary ? 4200 : photo ? 34000 : path.contains("wait=") ? 32000 : 10000);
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
            case "photo": return "照片";
            case "voice": return "语音";
            case "retracted": return "消息已撤回";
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
                case "photo_too_large": return "图片太大，请选一张较小的图片。";
                case "invalid_photo": return "这张图片无法发送，请换一张试试。";
                case "photo_quota_exceeded": return "双人信箱的照片空间已用完。";
                case "photo_storage_low": return "服务器照片空间不足，请稍后重试。";
                case "vault_quota_exceeded": return "私密相册的云端空间已用完。";
                case "vault_unavailable": case "vault_storage_unavailable": return "云端相册暂时不可用。可以稍后再同步。";
                case "vault_photo_removed": return "这张照片的云端副本已删除。本机照片仍在。";
                case "vault_photo_conflict": return "照片与原云端版本不同。本机照片仍在。";
                case "meal_quota_exceeded": return "吃饭打卡的照片空间已用完。";
                case "meal_slot_taken": case "meal_not_current": case "meal_conflict": return "这餐的照片已经变更，请查看后再试。";
                case "meal_day_closed": return "这一天的打卡已归档，可以查看或保存照片。";
                case "invalid_voice": return "这段录音无法发送，请重录一段。";
                case "voice_too_large": return "录音文件太大，请录短一些。";
                case "voice_quota_exceeded": return "双人信箱的语音空间已用完。";
                case "message_not_found": return "这条消息已经找不到了。";
                case "not_message_author": return "只能撤回自己发出的消息。";
            }
            if (api.status == 413) return "文件太大，请换一个较小的文件。";
            if (api.status == 507) return "服务器空间不足，请稍后重试。";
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
