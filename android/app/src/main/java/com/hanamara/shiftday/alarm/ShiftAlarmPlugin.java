package com.hanamara.shiftday.alarm;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

@CapacitorPlugin(
    name = "ShiftAlarm",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class ShiftAlarmPlugin extends Plugin {

    @PluginMethod
    public void syncAlarms(PluginCall call) {
        String alarmsJson = call.getString("alarmsJson", "[]");
        int count = AlarmScheduler.syncFromJson(getContext(), alarmsJson);
        JSObject ret = new JSObject();
        ret.put("scheduledCount", count);
        call.resolve(ret);
    }

    @PluginMethod
    public void consumePendingWakeUp(PluginCall call) {
        SharedPreferences sp = AlarmScheduler.prefs(getContext());
        long wakeMs = sp.getLong(AlarmScheduler.KEY_PENDING_WAKE_MS, 0L);
        String alarmId = sp.getString(AlarmScheduler.KEY_PENDING_WAKE_ALARM_ID, "");
        if (wakeMs > 0L) {
            sp.edit()
                .remove(AlarmScheduler.KEY_PENDING_WAKE_MS)
                .remove(AlarmScheduler.KEY_PENDING_WAKE_ALARM_ID)
                .apply();
        }
        JSObject ret = new JSObject();
        ret.put("wakeUpAtMs", wakeMs);
        ret.put("alarmId", alarmId);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context ctx = getContext();

        boolean notifGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifGranted =
                ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED;
        }

        boolean exactAlarmGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            exactAlarmGranted = am != null && am.canScheduleExactAlarms();
        }

        boolean batteryIgnored = true;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            batteryIgnored = pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }

        boolean fullScreenGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                fullScreenGranted = nm.canUseFullScreenIntent();
            }
        }

        JSObject ret = new JSObject();
        ret.put("androidSdk", Build.VERSION.SDK_INT);
        ret.put("notificationsGranted", notifGranted);
        ret.put("exactAlarmGranted", exactAlarmGranted);
        ret.put("ignoringBatteryOptimizations", batteryIgnored);
        ret.put("fullScreenIntentGranted", fullScreenGranted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
    }

    @PermissionCallback
    private void notificationsPermsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", getPermissionState("notifications") == PermissionState.GRANTED);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve();
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleTestAlarm(PluginCall call) {
        int delaySeconds = call.getInt("delaySeconds", 5);
        String label = call.getString("label", "삼각형 개수 세기 테스트");
        boolean forceVolume = call.getBoolean("forceVolume", true);
        String missionType = call.getString("missionType", "triangle_count");
        String missionDifficulty = call.getString("missionDifficulty", "medium");
        int missionCount = Math.max(1, call.getInt("missionCount", 1));

        long triggerMs = System.currentTimeMillis() + Math.max(2, delaySeconds) * 1000L;
        String timeStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(triggerMs));

        AlarmScheduler.scheduleExact(
            getContext(),
            88888,
            triggerMs,
            "native-test",
            label,
            timeStr,
            5,
            false,
            forceVolume,
            false,
            missionType,
            missionDifficulty,
            missionCount,
            true
        );
        call.resolve();
    }

    @PluginMethod
    public void saveApiKeysBackup(PluginCall call) {
        String keysJson = call.getString("keysJson", "{}");
        AlarmScheduler.prefs(getContext())
            .edit()
            .putString(AlarmScheduler.KEY_BACKUP_KEYS_JSON, keysJson)
            .apply();
        call.resolve();
    }

    @PluginMethod
    public void loadApiKeysBackup(PluginCall call) {
        String keysJson = AlarmScheduler.prefs(getContext())
            .getString(AlarmScheduler.KEY_BACKUP_KEYS_JSON, "{}");
        JSObject ret = new JSObject();
        ret.put("keysJson", keysJson);
        call.resolve(ret);
    }
}
