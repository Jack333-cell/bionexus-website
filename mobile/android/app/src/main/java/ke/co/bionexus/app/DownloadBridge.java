package ke.co.bionexus.app;

import android.app.Activity;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Saves files created in the page (blob: downloads such as report PDFs) to the phone's Downloads folder. */
public class DownloadBridge {
    private final Activity activity;

    DownloadBridge(Activity activity) { this.activity = activity; }

    static String script(String blobUrl, String fileName) {
        String safeName = fileName.replace("\\", "").replace("'", "");
        return "(async function(){try{const r=await fetch('" + blobUrl + "');const b=await r.blob();"
            + "const fr=new FileReader();fr.onloadend=function(){BioNexusDownloads.save(fr.result,'" + safeName + "',b.type||'application/octet-stream');};"
            + "fr.readAsDataURL(b);}catch(e){BioNexusDownloads.failed(String(e));}})();";
    }

    @JavascriptInterface
    public void save(String dataUrl, String fileName, String mime) {
        try {
            byte[] bytes = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            String name = (fileName == null || fileName.isEmpty()) ? "bionexus_download" : fileName;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = activity.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream out = activity.getContentResolver().openOutputStream(uri)) { out.write(bytes); }
            } else {
                File dir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                try (FileOutputStream out = new FileOutputStream(new File(dir, name))) { out.write(bytes); }
            }
            toast("Saved to Downloads: " + name);
        } catch (Exception e) {
            toast("Could not save the file");
        }
    }

    @JavascriptInterface
    public void failed(String message) { toast("Could not save the file"); }

    private void toast(String msg) {
        activity.runOnUiThread(() -> Toast.makeText(activity, msg, Toast.LENGTH_LONG).show());
    }
}
