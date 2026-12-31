package il.co.mti.catalog;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * One site only: the MTI catalog (catalog.mtibath.co.il). No address bar, and no other page opens,
 * not by a link, not by the page itself and not from another app. The phone it is for has no browser, on purpose.
 */
public class MainActivity extends Activity {
    static final String HOST = "catalog.mtibath.co.il";
    static final String HOME = "https://" + HOST + "/";
    /** What the catalog page itself loads: styling, the PDF library, the shower photos, fonts and statistics. Never opened as a page. */
    static final Set<String> PARTS = new HashSet<>(Arrays.asList(
            "cdn.tailwindcss.com", "cdnjs.cloudflare.com", "api.github.com", "raw.githubusercontent.com",
            "fonts.googleapis.com", "fonts.gstatic.com", "www.googletagmanager.com", "www.google-analytics.com",
            "region1.google-analytics.com", "analytics.google.com"));

    /**
     * The catalog makes its PDF inside the page (html2pdf) and hands it over as a blob: link the phone cannot fetch.
     * This catches that link with its file name and passes the PDF here instead.
     */
    static final String CATCH_PDF = "(function(){if(window.__mtiPdf)return;window.__mtiPdf=1;"
            + "function send(a){var n=a.download||'MTI.pdf';fetch(a.href).then(function(r){return r.blob()}).then(function(b){"
            + "var f=new FileReader();f.onload=function(){MTIApp.save(n,String(f.result).split(',')[1]||'')};f.readAsDataURL(b)})"
            + ".catch(function(){MTIApp.failed()})}"
            + "function mine(a,e){return a instanceof HTMLAnchorElement&&a.hasAttribute('download')&&/^(blob|data):/.test(a.href)&&(!e||e.type==='click')}"
            + "var c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(mine(this))return send(this);return c.apply(this,arguments)};"
            + "var d=EventTarget.prototype.dispatchEvent;EventTarget.prototype.dispatchEvent=function(e){if(mine(this,e)){send(this);return false}return d.apply(this,arguments)};"
            + "})();";

    private WebView web;

    static boolean page(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost()) && (u.getPort() == -1 || u.getPort() == 443);
    }

    static boolean part(Uri u) {
        return page(u) || ("https".equals(u.getScheme()) && PARTS.contains(u.getHost()));
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setBuiltInZoomControls(true);     // pinch to look closer at a model or a glass
        s.setDisplayZoomControls(false);
        s.setUserAgentString(s.getUserAgentString() + " MTICatalogApp/1");
        // no "search the web" or "share" on marked text
        s.setDisabledActionModeMenuItems(WebSettings.MENU_ITEM_SHARE | WebSettings.MENU_ITEM_WEB_SEARCH | WebSettings.MENU_ITEM_PROCESS_TEXT);
        web.addJavascriptInterface(new Bridge(), "MTIApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new WebChromeClient());      // without it the page's "are you sure?" questions answer no by themselves
        web.setDownloadListener((url, agent, disposition, mime, size) -> {
            // a blob the page script did not catch: fetch it the same way
            if (url.startsWith("blob:")) {
                web.evaluateJavascript(CATCH_PDF + "(function(){var a=document.createElement('a');a.href=" + jsString(url)
                        + ";a.download='MTI.pdf';a.click()})()", null);
            }
        });
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(HOME);
    }

    static String jsString(String s) {
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'";
    }

    private class Bridge {
        @JavascriptInterface
        public void save(String name, String base64) {
            runOnUiThread(() -> savePdf(name, base64));
        }

        @JavascriptInterface
        public void failed() {
            runOnUiThread(() -> say("הקובץ לא נשמר. נסו שוב"));
        }
    }

    /** Saves the order form in Downloads/MTI and opens it, so it can be sent on from there. */
    private void savePdf(String name, String base64) {
        if (!page(Uri.parse(web.getUrl() == null ? "" : web.getUrl()))) return;
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\n\\r]", "_").trim();
        if (safe.isEmpty()) safe = "MTI.pdf";
        if (!safe.toLowerCase().endsWith(".pdf")) safe += ".pdf";
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            Uri saved;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MTI");
                saved = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (saved == null) throw new IllegalStateException("no uri");
                try (OutputStream o = getContentResolver().openOutputStream(saved)) { o.write(bytes); }
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File f = new File(dir, safe);
                try (FileOutputStream o = new FileOutputStream(f)) { o.write(bytes); }
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                @SuppressWarnings("deprecation")
                long id = dm.addCompletedDownload(safe, "MTI", true, "application/pdf", f.getAbsolutePath(), f.length(), true);
                saved = dm.getUriForDownloadedFile(id);
            }
            say("הטופס נשמר בהורדות");
            openPdf(saved);
        } catch (Exception e) {
            say("הקובץ לא נשמר");
        }
    }

    /** Opens the PDF in the phone's viewer; with no viewer, the share menu (WhatsApp, mail) instead. */
    private void openPdf(Uri u) {
        if (u == null) return;
        Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(view); return; } catch (Exception ignored) { }
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, u)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(Intent.createChooser(send, "שליחת הטופס")); } catch (Exception e) { say("הטופס נמצא בתיקיית ההורדות"); }
    }

    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    private class Client extends WebViewClient {
        /** Phone numbers open the dialer and wa.me opens WhatsApp. Everything else outside the catalog stays shut. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (page(u)) return false;
            if (!r.isForMainFrame()) return true;
            if ("tel".equals(u.getScheme())) {
                if (!open(new Intent(Intent.ACTION_DIAL, u))) say("אין חייגן בטלפון");
            } else if ("https".equals(u.getScheme()) && ("wa.me".equals(u.getHost()) || "api.whatsapp.com".equals(u.getHost()))) {
                if (!open(new Intent(Intent.ACTION_VIEW, u).setPackage("com.whatsapp"))
                        && !open(new Intent(Intent.ACTION_VIEW, u).setPackage("com.whatsapp.w4b"))) say("וואטסאפ לא מותקן בטלפון");
            } else {
                say("הקישור הזה נפתח רק במחשב");
            }
            return true;
        }

        private boolean open(Intent i) {
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            String sc = u.getScheme();
            if ("data".equals(sc) || "blob".equals(sc) || "about".equals(sc) || part(u)) return null;
            return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (page(Uri.parse(url))) v.evaluateJavascript(CATCH_PDF, null);
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) problem(v, String.valueOf(e.getDescription()));
        }

        @Override
        public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
            h.cancel();
            problem(v, "SSL " + e.getPrimaryError());
        }

        private void problem(WebView v, String why) {
            String html = "<!doctype html><html dir='rtl'><meta name='viewport' content='width=device-width'><body style='font-family:sans-serif;text-align:center;padding:60px 20px;font-size:20px'>"
                    + "<b>הקטלוג לא נפתח</b><p>אין אינטרנט, או שהסינון חוסם את האתר.</p><a href='" + HOME
                    + "' style='display:inline-block;background:#8C7454;color:#fff;padding:14px 34px;border-radius:10px;text-decoration:none'>נסו שוב</a>"
                    + "<p style='color:#777;font-size:14px;direction:ltr'>" + why.replace("<", "") + "</p></body></html>";
            v.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        }
    }
}
