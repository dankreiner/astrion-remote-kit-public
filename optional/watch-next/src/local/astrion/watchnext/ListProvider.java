package local.astrion.watchnext;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.media.tv.TvContract;
import android.net.Uri;
import android.os.Binder;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Returns the box's Watch Next list as one base64 JSON value. Only the adb shell (or root) may read it. */
public class ListProvider extends ContentProvider {
  private static final int SHELL = 2000;
  private static final int LIMIT = 40;

  @Override public boolean onCreate() { return true; }

  private static String s(Cursor c, String col) {
    int i = c.getColumnIndex(col);
    String v = i < 0 || c.isNull(i) ? "" : c.getString(i);
    return v == null ? "" : v;
  }
  private static long n(Cursor c, String col) {
    int i = c.getColumnIndex(col);
    return i < 0 || c.isNull(i) ? 0 : c.getLong(i);
  }

  /** A link that also works on another TV, for the apps in OpenActivity.SHARED; "" when there is none. */
  static String portable(String pkg, String link) {
    if ("com.netflix.ninja".equals(pkg)) {
      java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?:%26|&)m(?:%3D|=)(\\d+)").matcher(link);
      return m.find() ? "https://www.netflix.com/watch/" + m.group(1) : "";
    }
    return OpenActivity.SHARED.contains(pkg) && link.startsWith("https://") && !link.contains("#Intent") ? link : "";
  }

  @Override public Cursor query(Uri uri, String[] p, String sel, String[] args, String sort) {
    int uid = Binder.getCallingUid();
    if (uid != SHELL && uid != 0) throw new SecurityException("shell only");
    long token = Binder.clearCallingIdentity();
    JSONObject out = new JSONObject();
    try {
      List<JSONObject> rows = new ArrayList<>();
      // No selection or sort order: the TV provider refuses them from ordinary apps.
      try (Cursor c = getContext().getContentResolver().query(
          TvContract.WatchNextPrograms.CONTENT_URI, null, null, null, null)) {
        while (c != null && c.moveToNext()) {
          JSONObject o = new JSONObject();
          o.put("id", n(c, "_id"));
          o.put("pkg", s(c, "package_name"));
          o.put("title", s(c, "title"));
          o.put("ep", s(c, "episode_title"));
          o.put("s", s(c, "season_display_number"));
          o.put("e", s(c, "episode_display_number"));
          o.put("kind", n(c, "watch_next_type"));
          o.put("t", n(c, "last_engagement_time_utc_millis"));
          o.put("pos", n(c, "last_playback_position_millis"));
          o.put("dur", n(c, "duration_millis"));
          String art = s(c, "poster_art_uri");
          if (art.isEmpty()) art = s(c, "thumbnail_uri");
          o.put("art", art);
          o.put("open", !s(c, "intent_uri").isEmpty());
          o.put("web", portable(s(c, "package_name"), s(c, "intent_uri")));
          rows.add(o);
        }
      }
      rows.sort(new java.util.Comparator<JSONObject>() {
        @Override public int compare(JSONObject a, JSONObject b) { return Long.compare(b.optLong("t"), a.optLong("t")); }
      });
      out.put("total", rows.size());
      out.put("items", new JSONArray(rows.subList(0, Math.min(LIMIT, rows.size()))));
    } catch (Exception e) {
      try { out.put("error", e.toString()); } catch (Exception ignored) { }
    } finally {
      Binder.restoreCallingIdentity(token);
    }
    MatrixCursor m = new MatrixCursor(new String[] {"b64"});
    m.addRow(new Object[] {Base64.encodeToString(out.toString().getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP)});
    return m;
  }

  @Override public String getType(Uri u) { return null; }
  @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
