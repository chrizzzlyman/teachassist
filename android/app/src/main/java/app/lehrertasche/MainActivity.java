package app.lehrertasche;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContract;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;

/**
 * TeachAssist als Android-App: eine WebView zeigt die Web-App aus den mitgelieferten Dateien.
 * Es gibt keinen Server. Anfragen ins Internet werden blockiert, damit keine Daten das Gerät verlassen.
 */
public class MainActivity extends ComponentActivity {
    static final String ACTION_OPEN_HOME = "app.lehrertasche.OPEN_HOME";
    /** Tipp auf eine Mitteilung: öffnet die App an der Stelle der Erinnerung (Extra EXTRA_ROUTE, z. B. "#/aufgaben"). */
    static final String ACTION_OPEN_ROUTE = "app.lehrertasche.OPEN_ROUTE";
    static final String EXTRA_ROUTE = "route";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + HOST + "/assets/www/index.html";

    private WebView webView;
    private WebViewAssetLoader assetLoader;

    /** Die Activity, solange sie vorn ist (sonst null). Damit kann eine fällige Vollbild-Erinnerung in der App erscheinen. */
    private static volatile MainActivity foreground;

    private ActivityResultLauncher<String[]> openDoc;
    private ActivityResultLauncher<String[]> createDoc;
    private ActivityResultLauncher<String> notifPermission;
    private ValueCallback<Uri[]> filePathCallback;

    private String pendingId;
    private byte[] pendingBytes;

    /** Dialog "Speichern unter": Eingabe { Dateiname, MIME-Typ }, Ergebnis die Adresse der neuen Datei oder null. */
    private static final class CreateDocContract extends ActivityResultContract<String[], Uri> {
        @Override
        public Intent createIntent(Context context, String[] input) {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(input[1]);
            intent.putExtra(Intent.EXTRA_TITLE, input[0]);
            return intent;
        }

        @Override
        public Uri parseResult(int resultCode, Intent intent) {
            return resultCode == RESULT_OK && intent != null ? intent.getData() : null;
        }
    }

    /** Eine feste Wahl (hell oder dunkel) gilt für alle Ressourcen dieser Activity, bevor das erste Bild erscheint. */
    @Override
    protected void attachBaseContext(Context base) {
        super.attachBaseContext(base);
        String scheme = WidgetStore.scheme(base);
        if ("auto".equals(scheme)) return;
        Configuration c = new Configuration();
        c.fontScale = 0; // 0 = Schriftgröße des Geräts beibehalten
        c.uiMode = "dark".equals(scheme) ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO;
        applyOverrideConfiguration(c);
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySecure(WidgetStore.isSecure(this)); // schon vor dem ersten Bild, wenn der Code-Schutz an ist

        openDoc = registerForActivityResult(new ActivityResultContracts.OpenDocument(), uri -> {
            ValueCallback<Uri[]> cb = filePathCallback;
            filePathCallback = null;
            if (cb != null) cb.onReceiveValue(uri == null ? null : new Uri[]{uri});
        });
        createDoc = registerForActivityResult(new CreateDocContract(), this::onDocCreated);
        notifPermission = registerForActivityResult(new ActivityResultContracts.RequestPermission(),
                granted -> notifyNotificationPermission(granted ? "granted" : "denied"));

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        setContentView(webView);
        applyScheme();

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) {
                    WebResourceResponse r = assetLoader.shouldInterceptRequest(u);
                    return r != null ? r : empty(404, "Not Found");
                }
                String scheme = u.getScheme();
                if ("blob".equals(scheme) || "data".equals(scheme) || "about".equals(scheme)) return null;
                return empty(403, "Blocked"); // nichts verlässt das Gerät
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String scheme = u.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u)); // Links öffnen im Browser, nicht in der App
                    } catch (ActivityNotFoundException ignored) {
                        // kein Browser installiert
                    }
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    openDoc.launch(new String[]{"*/*"});
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(this), "KopfnotenAndroid");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        boolean restored = savedInstanceState != null && webView.restoreState(savedInstanceState) != null;
        if (!restored) webView.loadUrl(APP_URL + startRoute(getIntent()));
        ReminderScheduler.createChannel(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = this;
    }

    @Override
    protected void onPause() {
        if (foreground == this) foreground = null;
        super.onPause();
    }

    /**
     * Ist TeachAssist gerade vorn, fragt sie die Web-App, ob sie die Vollbild-Erinnerung selbst zeigt (nicht bei gesperrter App).
     * Rückgabe: true = die Anfrage läuft, fallback wird nur ausgeführt, wenn die Web-App ablehnt. false = App nicht vorn, kein fallback.
     */
    static boolean offerInApp(String itemJson, Runnable fallback) {
        final MainActivity a = foreground;
        if (a == null) return false;
        a.runOnUiThread(() -> {
            if (a.webView == null) {
                fallback.run();
                return;
            }
            a.webView.evaluateJavascript(
                    "(function(){try{return !!(window.__kopfReminderDue&&window.__kopfReminderDue(" + itemJson + "));}catch(e){return false;}})()",
                    value -> {
                        if (!"true".equals(value)) fallback.run();
                    });
        });
        return true;
    }

    /** Öffnet die Einstellung "Vollbild-Benachrichtigungen" (Android 14 und neuer), sonst die App-Einstellungen. */
    void openFullScreenSettings() {
        Uri pkg = Uri.parse("package:" + getPackageName());
        Intent i = Build.VERSION.SDK_INT >= 34
                ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        try {
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg));
            } catch (ActivityNotFoundException ignored) {
                // keine Einstellungen-App: nichts zu tun
            }
        }
    }

    /** Beim Start über eine Mitteilung: die Stelle, an der die App öffnen soll (sonst leer). */
    private static String startRoute(Intent intent) {
        if (intent == null || !ACTION_OPEN_ROUTE.equals(intent.getAction())) return "";
        String route = intent.getStringExtra(EXTRA_ROUTE);
        return ReminderScheduler.isValidRoute(route) ? route : "";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    /** Ein Tipp aufs Widget führt zum Startmenü (die Code-Sperre der App bleibt davon unberührt). */
    private void handleIntent(Intent intent) {
        if (intent == null || webView == null) return;
        if (ACTION_OPEN_HOME.equals(intent.getAction())) {
            webView.evaluateJavascript("if (location.hash !== '#/' && location.hash !== '') { location.hash = '#/'; }", null);
        } else if (ACTION_OPEN_ROUTE.equals(intent.getAction())) {
            String route = startRoute(intent); // geprüft: nur "#/" und Buchstaben, Ziffern, "-", "_", "/"
            if (!route.isEmpty()) webView.evaluateJavascript("location.hash = " + JSONObject.quote(route), null);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    // ---------------------------------------------------------------- Brücke: Speichern, Bildschirmschutz

    /** Merkt sich die Daten und öffnet den Dialog "Speichern unter". */
    void requestSave(String id, String name, String mime, byte[] bytes) {
        runOnUiThread(() -> {
            if (pendingBytes != null) {
                notifySave(id, "error"); // es läuft schon ein Speichern
                return;
            }
            pendingId = id;
            pendingBytes = bytes;
            try {
                createDoc.launch(new String[]{name, mime == null || mime.isEmpty() ? "application/octet-stream" : mime});
            } catch (RuntimeException e) {
                pendingId = null;
                pendingBytes = null;
                notifySave(id, "error");
            }
        });
    }

    private void onDocCreated(Uri uri) {
        final String id = pendingId;
        final byte[] bytes = pendingBytes;
        pendingId = null;
        pendingBytes = null;
        if (id == null || bytes == null) return;
        if (uri == null) {
            notifySave(id, "cancelled");
            return;
        }
        new Thread(() -> {
            boolean ok = true;
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Kein Ausgabestrom");
                out.write(bytes);
                out.flush();
            } catch (IOException | RuntimeException e) {
                ok = false;
            }
            final String status = ok ? "saved" : "error";
            runOnUiThread(() -> notifySave(id, status));
        }).start();
    }

    /** Meldet der Web-App das Ergebnis: "saved", "cancelled" oder "error". */
    void notifySave(String id, String status) {
        if (webView == null) return;
        webView.evaluateJavascript("window.__kopfSaveDone && window.__kopfSaveDone("
                + JSONObject.quote(id) + "," + JSONObject.quote(status) + ")", null);
    }

    /** Fragt nach der Erlaubnis für Mitteilungen (Android 13 und neuer). */
    void requestNotificationPermission() {
        ReminderScheduler.markAsked(this);
        ReminderScheduler.createChannel(this);
        if (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            notifyNotificationPermission(ReminderScheduler.permissionState(this));
            return;
        }
        try {
            notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS);
        } catch (RuntimeException e) {
            notifyNotificationPermission("denied");
        }
    }

    private void notifyNotificationPermission(String state) {
        if (webView == null) return;
        webView.evaluateJavascript("window.__kopfNotifPerm && window.__kopfNotifPerm(" + JSONObject.quote(state) + ")", null);
    }

    static boolean deviceDark(Context app) {
        int night = app.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return night == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Status- und Navigationsleiste sowie der Hintergrund folgen der Wahl in der App, bei "auto" dem Gerät. */
    @SuppressWarnings("deprecation")
    void applyScheme() {
        String scheme = WidgetStore.scheme(this);
        boolean dark = "dark".equals(scheme) || ("auto".equals(scheme) && deviceDark(getApplicationContext()));

        Configuration c = new Configuration(getApplicationContext().getResources().getConfiguration());
        c.uiMode = (c.uiMode & ~Configuration.UI_MODE_NIGHT_MASK)
                | (dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO);
        Context colors = getApplicationContext().createConfigurationContext(c);
        int surface = colors.getColor(R.color.app_surface);
        int background = colors.getColor(R.color.app_background);

        Window w = getWindow();
        w.setStatusBarColor(surface);
        w.setNavigationBarColor(background);
        w.setBackgroundDrawable(new ColorDrawable(background));
        if (webView != null) webView.setBackgroundColor(background);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = w.getInsetsController();
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (bars != null) bars.setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            View decor = w.getDecorView();
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) light |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            else w.setNavigationBarColor(0xFF000000); // Android 7 zeichnet dort immer weiße Symbole
            int flags = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(dark ? flags & ~light : flags | light);
        }
    }

    /** Das Gerät hat zwischen hell und dunkel gewechselt: Hülle und Web-App ziehen nach. */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyScheme();
        if (webView != null) webView.evaluateJavascript("window.__kopfDeviceScheme && window.__kopfDeviceScheme()", null);
    }

    void applyKeepScreenOn(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    void applySecure(boolean on) {
        if (on) getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private static WebResourceResponse empty(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }
}
