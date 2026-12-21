package app.lehrertasche;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Vollbild-Erinnerung (wie ein Wecker): Das System startet sie über die Vollbild-Absicht einer Mitteilung, wenn der
 * Bildschirm gesperrt oder aus ist. Sie erscheint über dem Sperrbildschirm.
 *
 * Datenschutz: Solange das Gerät gesperrt ist, zeigt sie nur Art, Tag und Uhrzeit des Termins. Der Titel (und die Klasse)
 * erscheint erst, wenn das Gerät entsperrt ist. Namen von Kindern stehen nie in der Erinnerung. Ist die Code-Sperre der App an,
 * gilt auch hier der Bildschirmschutz (keine Screenshots).
 */
public class ReminderActivity extends Activity {
    static final String EXTRA_NOTIF_ID = "notifId";
    static final String EXTRA_ITEM = "item";

    private static final long AUTO_CLOSE_MS = 10L * 60_000L;
    private static final int NAVY = Color.parseColor("#071A4A");
    private static final int NAVY_LIGHT = Color.parseColor("#0B2A6F");
    private static final int MINT = Color.parseColor("#2FE0B3");

    private final Handler handler = new Handler(Looper.getMainLooper());
    private JSONObject item = new JSONObject();
    private int notifId = -1;
    private boolean revealed;

    private TextView kindView;
    private TextView clockView;
    private TextView titleView;
    private TextView metaView;
    private Button okBtn;
    private Button unlockBtn;
    private Button openBtn;

    private final Runnable autoClose = this::closeNow;
    private final Runnable pollUnlock = new Runnable() {
        @Override
        public void run() {
            if (isFinishing()) return;
            if (!deviceLocked()) {
                render();
                return; // entsperrt: nichts mehr abzufragen
            }
            handler.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        showOverLockScreen();
        if (WidgetStore.isSecure(this)) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
        buildViews();
        readIntent(getIntent());
        handler.postDelayed(autoClose, AUTO_CLOSE_MS);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readIntent(intent);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private void showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void readIntent(Intent intent) {
        notifId = intent == null ? -1 : intent.getIntExtra(EXTRA_NOTIF_ID, -1);
        try {
            item = new JSONObject(intent == null ? "{}" : intent.getStringExtra(EXTRA_ITEM) == null ? "{}" : intent.getStringExtra(EXTRA_ITEM));
        } catch (JSONException e) {
            item = new JSONObject();
        }
        revealed = false;
        render();
    }

    private boolean deviceLocked() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isKeyguardLocked();
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private TextView text(int sp, int color, int style) {
        TextView t = new TextView(this);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(Typeface.DEFAULT, style);
        t.setGravity(Gravity.CENTER);
        t.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return t;
    }

    private Button button(String label, int background, int textColor) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        b.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        b.setTextColor(textColor);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(background);
        bg.setCornerRadius(dp(28));
        b.setBackground(bg);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private void buildViews() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(dp(24), dp(48), dp(24), dp(32));

        kindView = text(17, Color.WHITE, Typeface.BOLD);
        clockView = text(48, MINT, Typeface.BOLD);
        clockView.setMaxLines(1);
        if (Build.VERSION.SDK_INT >= 26) {
            clockView.setAutoSizeTextTypeUniformWithConfiguration(24, 64, 2, TypedValue.COMPLEX_UNIT_SP);
        }
        titleView = text(30, Color.WHITE, Typeface.BOLD);
        titleView.setMaxLines(5);
        metaView = text(18, Color.argb(210, 255, 255, 255), Typeface.NORMAL);

        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(14));
        View space = new View(this);
        space.setLayoutParams(gap);

        okBtn = button("Verstanden", MINT, NAVY);
        unlockBtn = button("Entsperren und anzeigen", Color.argb(40, 255, 255, 255), Color.WHITE);
        openBtn = button("In TeachAssist öffnen", Color.argb(40, 255, 255, 255), Color.WHITE);

        okBtn.setOnClickListener(v -> {
            cancelNotification();
            closeNow();
        });
        openBtn.setOnClickListener(v -> {
            cancelNotification();
            String route = item.optString("route", "");
            Intent open = new Intent(this, MainActivity.class)
                    .setAction(MainActivity.ACTION_OPEN_ROUTE)
                    .putExtra(MainActivity.EXTRA_ROUTE, ReminderScheduler.isValidRoute(route) ? route : "#/")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
            closeNow();
        });
        unlockBtn.setOnClickListener(v -> {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && Build.VERSION.SDK_INT >= 26) {
                km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                    @Override
                    public void onDismissSucceeded() {
                        render();
                    }
                });
            }
        });

        column.addView(kindView);
        column.addView(clockView);
        column.addView(titleView);
        column.addView(metaView);
        column.addView(space);
        column.addView(okBtn);
        column.addView(unlockBtn);
        column.addView(openBtn);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[] {NAVY_LIGHT, NAVY});
        scroll.setBackground(bg);
        column.setGravity(Gravity.CENTER);
        scroll.addView(column, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(scroll);
    }

    /** Zeichnet den aktuellen Stand: gesperrt nur Art, Tag und Uhrzeit, sonst auch Titel und Klasse. */
    private void render() {
        boolean locked = !revealed && deviceLocked();
        if (!locked) revealed = true;
        boolean task = "task".equals(item.optString("kind", "event"));
        String kind = task ? "Aufgabe" : "Termin";
        String clock = item.optString("clock", "");
        String day = item.optString("day", "");
        String cls = item.optString("cls", "");
        kindView.setText(kind);
        clockView.setText(!clock.isEmpty() ? clock : day);
        if (locked) {
            titleView.setText("Details nach dem Entsperren");
            metaView.setText(!clock.isEmpty() ? day : "");
            unlockBtn.setVisibility(Build.VERSION.SDK_INT >= 26 ? View.VISIBLE : View.GONE);
            openBtn.setVisibility(View.GONE);
            handler.removeCallbacks(pollUnlock);
            handler.postDelayed(pollUnlock, 1000);
        } else {
            titleView.setText(item.optString("title", "Erinnerung"));
            StringBuilder meta = new StringBuilder();
            String end = item.optString("end", "");
            if (!clock.isEmpty() && !day.isEmpty()) meta.append(day);
            if (!end.isEmpty()) meta.append(meta.length() > 0 ? " \u00b7 " : "").append("bis ").append(end).append(" Uhr");
            if (!cls.isEmpty()) meta.append(meta.length() > 0 ? " \u00b7 " : "").append(cls);
            metaView.setText(meta.toString());
            unlockBtn.setVisibility(View.GONE);
            openBtn.setVisibility(View.VISIBLE);
        }
        metaView.setVisibility(metaView.getText().length() == 0 ? View.GONE : View.VISIBLE);
    }

    private void cancelNotification() {
        if (notifId < 0) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(notifId);
    }

    private void closeNow() {
        handler.removeCallbacksAndMessages(null);
        finishAndRemoveTask();
    }
}
