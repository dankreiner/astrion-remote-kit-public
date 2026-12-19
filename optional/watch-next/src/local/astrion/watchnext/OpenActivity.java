package local.astrion.watchnext;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.media.tv.TvContract;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * Opens one Watch Next item by its row id: am start -n local.astrion.watchnext/.OpenActivity --el id 12
 * or a link from another TV's list: ... --es pkg com.netflix.ninja --es web64 BASE64
 */
public class OpenActivity extends Activity {
  static final Set<String> SHARED = new HashSet<>(Arrays.asList(
      "com.netflix.ninja", "com.disney.disneyplus", "com.amazon.amazonvideo.livingroom"));

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    try {
      Intent i = getIntent().hasExtra("web64") ? fromLink() : fromRow(getIntent().getLongExtra("id", -1));
      if (i != null) {
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);  // also drops any URI-permission grants
        startActivity(i);
        Log.i("AstrionWatchNext", "opened " + i.getPackage());
      }
    } catch (Exception e) {
      Log.w("AstrionWatchNext", "open failed", e);
    }
    finish();
  }

  private Intent fromLink() {
    String pkg = getIntent().getStringExtra("pkg");
    String web = new String(Base64.decode(getIntent().getStringExtra("web64"), Base64.DEFAULT), StandardCharsets.UTF_8);
    if (!SHARED.contains(pkg) || !web.startsWith("https://")) { Log.w("AstrionWatchNext", "link refused"); return null; }
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(web));
    if ("com.netflix.ninja".equals(pkg)) {
      i.setClassName(pkg, pkg + ".MainActivity");
      i.putExtra("source", "30");
    } else {
      i.setPackage(pkg);
    }
    return i;
  }

  private Intent fromRow(long id) throws Exception {
    try (Cursor c = getContentResolver().query(TvContract.buildWatchNextProgramUri(id), null, null, null, null)) {
      if (c == null || !c.moveToFirst()) { Log.w("AstrionWatchNext", "no item " + id); return null; }
      Intent i = Intent.parseUri(c.getString(c.getColumnIndexOrThrow("intent_uri")), Intent.URI_INTENT_SCHEME);
      i.setSelector(null);
      if (i.getComponent() == null && i.getPackage() == null) i.setPackage(c.getString(c.getColumnIndexOrThrow("package_name")));
      return i;
    }
  }
}
