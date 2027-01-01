package com.hanamara.shiftday.intent;

import android.content.Intent;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Receives schedules from the installed Gemini app (via Android Share / Deep Link / Calendar Insert)
 * and delivers them straight to ShiftDay's schedule importer.
 */
@CapacitorPlugin(name = "IncomingSchedule")
public class IncomingSchedulePlugin extends Plugin {

    private static IncomingSchedulePlugin activeInstance;
    private static JSObject pendingPayload;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static void captureIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        JSObject payload = null;

        if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                payload = new JSObject();
                payload.put("kind", "share_text");
                payload.put("text", sharedText.trim());
            }
        } else if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
            Uri data = intent.getData();
            if ("shiftday".equalsIgnoreCase(data.getScheme())) {
                payload = new JSObject();
                payload.put("kind", "deep_link");
                payload.put("text", data.toString());
            }
        } else if (Intent.ACTION_INSERT.equals(action)) {
            String title = intent.getStringExtra(CalendarContract.Events.TITLE);
            long beginMs = intent.getLongExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, 0L);
            long endMs = intent.getLongExtra(CalendarContract.EXTRA_EVENT_END_TIME, 0L);
            String desc = intent.getStringExtra(CalendarContract.Events.DESCRIPTION);
            if (title != null || beginMs > 0L) {
                payload = new JSObject();
                payload.put("kind", "calendar_insert");
                payload.put("title", title != null ? title : "중요 일정");
                payload.put("beginMs", beginMs);
                payload.put("endMs", endMs);
                payload.put("memo", desc != null ? desc : "");
            }
        }

        if (payload != null) {
            pendingPayload = payload;
            if (activeInstance != null) {
                activeInstance.notifyListeners("incomingSchedule", payload);
            }
        }
    }

    @PluginMethod
    public void consumePendingIntent(PluginCall call) {
        JSObject ret = pendingPayload != null ? pendingPayload : new JSObject();
        pendingPayload = null;
        call.resolve(ret);
    }

    @PluginMethod
    public void openGeminiApp(PluginCall call) {
        try {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage("com.google.android.apps.bard");
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launch);
                call.resolve();
                return;
            }
        } catch (Exception ignored) {}

        try {
            Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse("https://gemini.google.com"));
            web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(web);
        } catch (Exception ignored) {}
        call.resolve();
    }
}
