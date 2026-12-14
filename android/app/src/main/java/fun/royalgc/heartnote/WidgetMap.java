package fun.royalgc.heartnote;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.SystemClock;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;

/**
 * Small static preview for RemoteViews, which cannot host the interactive WebView.
 * The vector source uses WGS84 Web Mercator, so do not shift its points to GCJ-02.
 * Only visible z13 tile numbers are sent, never app headers or user coordinates.
 * OpenFreeMap / OpenMapTiles / OpenStreetMap attribution is drawn after cropping.
 */
final class WidgetMap {
    private static final int SIZE = 512, LEVEL = 13, COUNT = 1 << LEVEL;
    private static final double SPAN = 0.49;
    private static final String SOURCE = "https://tiles.openfreemap.org/planet";
    private static final ExecutorService TILES = Executors.newFixedThreadPool(4);
    private static final LinkedHashMap<String, byte[]> CACHE = new LinkedHashMap<>();
    private static String template;
    private static long loaded;
    private final Bitmap image = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888);
    private final Canvas canvas = new Canvas(image);
    private final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final List<Label> labels = new ArrayList<>();
    private final double x, y;

    static final class Snapshot {
        final Bitmap image;
        final String name;
        Snapshot(Bitmap image, String name) { this.image = image; this.name = name; }
    }

    private WidgetMap(double lat, double lon) {
        x = (lon + 180) / 360 * COUNT;
        double s = Math.sin(Math.toRadians(lat));
        y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * COUNT;
        canvas.drawColor(0xfff6f3ea);
        brush.setStrokeCap(Paint.Cap.ROUND);
        brush.setStrokeJoin(Paint.Join.ROUND);
    }

    static Snapshot draw(double lat, double lon) {
        if (Math.abs(lat) > 85.05) return null;
        try { return new WidgetMap(lat, lon).render(); }
        catch (Exception unavailable) { return null; }
    }

    private static byte[] bounded(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] block = new byte[8192];
        for (int n; (n = in.read(block)) != -1;) {
            if (n + out.size() > limit) throw new IOException("Large map");
            out.write(block, 0, n);
        }
        return out.toByteArray();
    }

    private static byte[] download(String url) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        try {
            http.setRequestProperty("User-Agent", "HeartNote/2.13 (+https://royalgc.fun/heart-note/)");
            http.setConnectTimeout(3000);
            http.setReadTimeout(3500);
            http.setInstanceFollowRedirects(false);
            if (http.getResponseCode() != 200) throw new IOException("Map unavailable");
            byte[] bytes;
            try (InputStream in = http.getInputStream()) { bytes = bounded(in, 1500000); }
            if (bytes.length > 2 && bytes[0] == 31 && (bytes[1] & 255) == 139) {
                try (GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(bytes))) {
                    return bounded(gzip, 1500000);
                }
            }
            return bytes;
        } finally { http.disconnect(); }
    }

    private static synchronized String endpoint() throws Exception {
        if (template == null || SystemClock.elapsedRealtime() - loaded > 86400000L) {
            JSONObject index = new JSONObject(new String(download(SOURCE), StandardCharsets.UTF_8));
            String value = index.getJSONArray("tiles").getString(0);
            if (!value.startsWith(SOURCE + "/") || !value.endsWith("/{z}/{x}/{y}.pbf"))
                throw new IOException("Unknown map source");
            template = value;
            loaded = SystemClock.elapsedRealtime();
        }
        return template;
    }

    private static byte[] tile(String path) throws IOException {
        synchronized (CACHE) { if (CACHE.containsKey(path)) return CACHE.get(path); }
        byte[] bytes = download(path);
        if (bytes.length < 480000) synchronized (CACHE) {
            if (CACHE.size() >= 8) CACHE.remove(CACHE.keySet().iterator().next());
            CACHE.put(path, bytes);
        }
        return bytes;
    }

    private Snapshot render() throws Exception {
        String base = endpoint().replace("{z}", String.valueOf(LEVEL));
        List<Future<byte[]>> jobs = new ArrayList<>();
        List<int[]> coordinates = new ArrayList<>();
        for (int tx = (int) Math.floor(x - SPAN / 2); tx <= x + SPAN / 2; tx++) {
            for (int ty = (int) Math.floor(y - SPAN / 2); ty <= y + SPAN / 2; ty++) {
                if (ty < 0 || ty >= COUNT) continue;
                String url = base.replace("{x}", String.valueOf(Math.floorMod(tx, COUNT))).replace("{y}", String.valueOf(ty));
                coordinates.add(new int[]{tx, ty});
                jobs.add(TILES.submit(() -> tile(url)));
            }
        }
        long stop = SystemClock.elapsedRealtime() + 6700;
        for (int i = 0; i < jobs.size(); i++) {
            byte[] bytes = jobs.get(i).get(Math.max(1, stop - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
            int[] t = coordinates.get(i);
            float ox = (float) ((.5 + (t[0] - x) / SPAN) * SIZE);
            float oy = (float) ((.5 + (t[1] - y) / SPAN) * SIZE);
            canvas.save();
            canvas.clipRect(ox, oy, ox + (float) (SIZE / SPAN), oy + (float) (SIZE / SPAN));
            List<Layer> layers = new ArrayList<>();
            Proto p = new Proto(bytes, 0, bytes.length);
            while (p.more()) {
                int tag = p.number();
                if (tag == 26) { if (layers.size() >= 48) throw new IOException(); layers.add(new Layer(p.slice())); }
                else p.skip(tag);
            }
            if (layers.isEmpty()) return null;
            for (String name : new String[]{"landcover", "landuse", "park", "water", "waterway", "building",
                    "transportation", "transportation_name", "water_name", "place", "poi"}) {
                for (Layer layer : layers) if (name.equals(layer.name)) paint(layer, ox, oy);
            }
            canvas.restore();
        }
        return new Snapshot(image, drawLabels());
    }

    private static final class Label {
        final float x, y;
        final String text;
        final double distance;
        Label(float x, float y, String text) {
            this.x = x; this.y = y; this.text = text;
            distance = Math.hypot(x - SIZE / 2f, y - SIZE / 2f);
        }
    }

    private String drawLabels() {
        labels.sort((a,b) -> Double.compare(a.distance,b.distance));
        brush.setTextAlign(Paint.Align.CENTER);
        brush.setTextSize(21f);
        List<RectF> taken = new ArrayList<>();
        taken.add(new RectF(204, 204, 308, 308));
        List<String> placed = new ArrayList<>();
        for (Label l : labels) {
            if (placed.size() >= 10) break;
            if (placed.contains(l.text)) continue;
            float half = brush.measureText(l.text) * .5f + 8;
            RectF box = new RectF(l.x - half, l.y - 24, l.x + half, l.y + 13);
            if (box.left < 0 || box.right > SIZE || box.top < 0 || box.bottom > SIZE - 48) continue;
            boolean free = true;
            for (RectF other : taken) if (RectF.intersects(box, other)) free = false;
            if (!free) continue;
            taken.add(box);
            placed.add(l.text);
            brush.setStrokeWidth(4f);
            brush.setStyle(Paint.Style.STROKE); brush.setColor(0xeeffffff);
            canvas.drawText(l.text, l.x, l.y, brush);
            brush.setStyle(Paint.Style.FILL); brush.setColor(0xff3d615a);
            canvas.drawText(l.text, l.x, l.y, brush);
        }
        return labels.isEmpty() ? null : labels.get(0).text;
    }

    private void paint(Layer l, float ox, float oy) throws IOException {
        float scale = (float) (SIZE / SPAN / l.extent);
        boolean text = l.name.endsWith("_name") || "place".equals(l.name) || "poi".equals(l.name);
        for (Proto feature : l.features) {
            int type = 0;
            Proto points = null;
            String kind = "", name = null;
            while (feature.more()) {
                int tag = feature.number();
                if (tag == 18) {
                    Proto attributes = feature.slice();
                    while (attributes.more()) {
                        int k = attributes.number(), v = attributes.number();
                        if (k < 0 || v < 0 || k >= l.keys.size() || v >= l.values.size()) continue;
                        String key = l.keys.get(k), value = l.values.get(v);
                        if ("class".equals(key)) kind = value;
                        if ("name:zh".equals(key) || ("name".equals(key) && name == null)) name = value;
                    }
                } else if (tag == 24) type = feature.number();
                else if (tag == 34) points = feature.slice();
                else feature.skip(tag);
            }
            if (points == null || (text && (name == null || name.isEmpty() || name.length() > 18))) continue;
            int color = 0xffdfebd5;
            float stroke = 0;
            if ("water".equals(l.name)) color = 0xffaddae7;
            else if ("waterway".equals(l.name)) { color = 0xffaddae7; stroke = 3; }
            else if ("building".equals(l.name)) color = 0xffe1d9d0;
            else if ("landuse".equals(l.name)) {
                switch (kind) {
                    case "residential": case "commercial": color = 0xffece9e1; break;
                    case "school": case "college": color = 0xffeee2c9; break;
                    case "industrial": color = 0xffece5e9; break;
                    default: continue;
                }
            } else if ("transportation".equals(l.name)) {
                switch (kind) {
                    case "motorway": case "trunk": case "primary": color = 0xffffbb88; stroke = 9; break;
                    case "secondary": case "tertiary": color = 0xffffd59a; stroke = 7; break;
                    case "rail": case "transit": color = 0xffbab0b1; stroke = 2; break;
                    case "path": color = 0xffc4b398; stroke = 1.5f; break;
                    default: color = 0xfffefefe; stroke = 4;
                }
            }
            if (!text && type != 2 && type != 3) continue;
            if (type == 2 && stroke == 0 && !text) continue;
            Path path = new Path();
            path.setFillType(Path.FillType.EVEN_ODD);
            int vx = 0, vy = 0;
            double distance = Double.MAX_VALUE;
            Label near = null;
            float xmin = SIZE, xmax = 0, ymin = SIZE, ymax = 0;
            while (points.more()) {
                int instruction = points.number(), cmd = instruction & 7, repeat = instruction >>> 3;
                if (repeat == 0 || repeat > 80000) throw new IOException("Geometry");
                if (cmd == 7) { path.close(); continue; }
                if (cmd != 1 && cmd != 2) throw new IOException("Geometry type");
                for (int j = 0; j < repeat; j++) {
                    vx += points.delta(); vy += points.delta();
                    if (Math.abs((long)vx) > 1000000 || Math.abs((long)vy) > 1000000) throw new IOException();
                    float px = ox + scale * vx, py = oy + scale * vy;
                    if (text) {
                        if (px < 0 || px >= SIZE || py < 0 || py >= SIZE) continue;
                        double d = Math.hypot(px - SIZE / 2f, py - SIZE / 2f);
                        if (d < distance) { near = new Label(px, py, name); distance = d; }
                    } else {
                        if (cmd == 1) path.moveTo(px, py); else path.lineTo(px, py);
                        xmin = Math.min(px, xmin); xmax = Math.max(px, xmax);
                        ymin = Math.min(py, ymin); ymax = Math.max(py, ymax);
                    }
                }
            }
            if (text) {
                if (near != null && labels.size() < 1500) labels.add(near);
            } else if (xmax > 0 && ymax > 0 && xmin < SIZE && ymin < SIZE) {
                brush.setColor(color);
                brush.setStrokeWidth(stroke);
                brush.setStyle(stroke > 0 ? Paint.Style.STROKE : Paint.Style.FILL);
                canvas.drawPath(path, brush);
            }
        }
    }

    // Only the length-delimited strings, tag pairs and point commands needed
    // for a Mapbox Vector Tile are retained. All slices share one bounded input.
    private static final class Layer {
        String name = "";
        int extent = 4096;
        final List<Proto> features = new ArrayList<>();
        final List<String> keys = new ArrayList<>(), values = new ArrayList<>();
        Layer(Proto p) throws IOException {
            while (p.more()) {
                int tag = p.number();
                if (tag == 10) name = p.string();
                else if (tag == 18) features.add(p.slice());
                else if (tag == 26) keys.add(p.string());
                else if (tag == 34) {
                    Proto value = p.slice();
                    values.add(value.more() && value.number() == 10 ? value.string() : "");
                } else if (tag == 40) extent = p.number();
                else p.skip(tag);
                if (features.size() + values.size() + keys.size() > 40000) throw new IOException();
            }
            if (extent <= 0 || extent > 65536) throw new IOException();
        }
    }

    private static final class Proto {
        final byte[] bytes;
        final int end;
        int cursor;
        Proto(byte[] bytes, int start, int end) { this.bytes = bytes; this.cursor = start; this.end = end; }
        boolean more() { return cursor < end; }
        int number() throws IOException {
            int value = 0;
            for (int shift = 0; shift < 70 && more(); shift += 7) {
                int octet = bytes[cursor++] & 255;
                if (shift < 32) value |= (octet & 127) << shift;
                if (octet < 128) return value;
            }
            throw new IOException("Invalid map");
        }
        int delta() throws IOException { int n = number(); return (n >>> 1) ^ -(n & 1); }
        Proto slice() throws IOException {
            int size = number();
            if (size < 0 || size > end - cursor) throw new IOException("Invalid map");
            int start = cursor; cursor += size;
            return new Proto(bytes, start, cursor);
        }
        String string() throws IOException {
            Proto p = slice();
            return new String(bytes, p.cursor, p.end - p.cursor, StandardCharsets.UTF_8);
        }
        void skip(int tag) throws IOException {
            switch (tag & 7) {
                case 0: number(); break;
                case 1: cursor += 8; break;
                case 2: slice(); break;
                case 5: cursor += 4; break;
                default: throw new IOException("Invalid map");
            }
            if (cursor > end) throw new IOException();
        }
    }
}
