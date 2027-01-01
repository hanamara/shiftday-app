package com.hanamara.shiftday.alarm;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.hanamara.shiftday.MainActivity;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public class AlarmScheduler {

    public static final String PREFS_NAME = "shiftday_native_alarms";
    public static final String KEY_ALARMS_JSON = "alarms_json";
    public static final String KEY_SCHEDULED_CODES = "scheduled_request_codes";
    public static final String KEY_PENDING_WAKE_MS = "pending_wake_up_ms";
    public static final String KEY_PENDING_WAKE_ALARM_ID = "pending_wake_alarm_id";
    public static final String KEY_BACKUP_KEYS_JSON = "backup_api_keys_json";

    public static final String EXTRA_ALARM_ID = "extra_alarm_id";
    public static final String EXTRA_ALARM_LABEL = "extra_alarm_label";
    public static final String EXTRA_ALARM_TIME = "extra_alarm_time";
    public static final String EXTRA_SNOOZE_MINUTES = "extra_snooze_minutes";
    public static final String EXTRA_AUTO_START_DAY = "extra_auto_start_day";
    public static final String EXTRA_FORCE_VOLUME = "extra_force_volume";
    public static final String EXTRA_IS_REPEATING = "extra_is_repeating";
    public static final String EXTRA_MISSION_TYPE = "extra_mission_type";
    public static final String EXTRA_MISSION_DIFFICULTY = "extra_mission_difficulty";
    public static final String EXTRA_MISSION_COUNT = "extra_mission_count";
    public static final String EXTRA_IS_TEST = "extra_is_test";

    public static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static int syncFromJson(Context context, String alarmsJson) {
        SharedPreferences sp = prefs(context);
        cancelPreviouslyScheduled(context, sp);
        sp.edit().putString(KEY_ALARMS_JSON, alarmsJson).apply();
        return scheduleAllFromStoredJson(context);
    }

    public static int rescheduleAll(Context context) {
        SharedPreferences sp = prefs(context);
        cancelPreviouslyScheduled(context, sp);
        return scheduleAllFromStoredJson(context);
    }

    private static void cancelPreviouslyScheduled(Context context, SharedPreferences sp) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Set<String> oldCodes = sp.getStringSet(KEY_SCHEDULED_CODES, null);
        if (oldCodes == null) return;

        for (String codeStr : oldCodes) {
            try {
                int code = Integer.parseInt(codeStr);
                Intent intent = new Intent(context, AlarmReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    code,
                    intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                );
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            } catch (Exception ignored) {}
        }
        sp.edit().remove(KEY_SCHEDULED_CODES).apply();
    }

    private static int scheduleAllFromStoredJson(Context context) {
        SharedPreferences sp = prefs(context);
        String raw = sp.getString(KEY_ALARMS_JSON, "[]");
        Set<String> newCodes = new HashSet<>();
        int count = 0;

        try {
            JSONArray arr = new JSONArray(raw);
            long nowMs = System.currentTimeMillis();

            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null || !obj.optBoolean("enabled", false)) continue;

                String id = obj.optString("id", "alarm-" + i);
                String label = obj.optString("label", "ShiftDay 기상 알람");
                String time = obj.optString("time", "08:00");
                String targetDate = obj.optString("targetDate", "");
                int snoozeMinutes = obj.optInt("snoozeMinutes", 5);
                boolean autoStartDay = obj.optBoolean("autoStartDay", true);
                String missionType = obj.optString("missionType", "none");
                String missionDifficulty = obj.optString("missionDifficulty", "medium");
                int missionCount = Math.max(1, Math.min(5, obj.optInt("missionCount", 1)));
                JSONArray repeatArr = obj.optJSONArray("repeatDays");

                long triggerMs = computeNextTriggerMillis(time, targetDate, repeatArr, nowMs);
                if (triggerMs <= nowMs) continue;

                int requestCode = Math.abs(id.hashCode() % 100000) + 1000;
                boolean isRepeating = repeatArr != null && repeatArr.length() > 0;

                scheduleExact(
                    context,
                    requestCode,
                    triggerMs,
                    id,
                    label,
                    time,
                    snoozeMinutes,
                    autoStartDay,
                    true,
                    isRepeating,
                    missionType,
                    missionDifficulty,
                    missionCount,
                    false
                );
                newCodes.add(String.valueOf(requestCode));
                count++;
            }
        } catch (Exception ignored) {}

        sp.edit().putStringSet(KEY_SCHEDULED_CODES, newCodes).apply();
        return count;
    }

    public static void scheduleExact(
        Context context,
        int requestCode,
        long triggerAtMs,
        String alarmId,
        String label,
        String timeStr,
        int snoozeMinutes,
        boolean autoStartDay,
        boolean forceVolume,
        boolean isRepeating,
        String missionType,
        String missionDifficulty,
        int missionCount,
        boolean isTest
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent receiverIntent = new Intent(context, AlarmReceiver.class);
        receiverIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        receiverIntent.putExtra(EXTRA_ALARM_LABEL, label);
        receiverIntent.putExtra(EXTRA_ALARM_TIME, timeStr);
        receiverIntent.putExtra(EXTRA_SNOOZE_MINUTES, snoozeMinutes);
        receiverIntent.putExtra(EXTRA_AUTO_START_DAY, autoStartDay);
        receiverIntent.putExtra(EXTRA_FORCE_VOLUME, forceVolume);
        receiverIntent.putExtra(EXTRA_IS_REPEATING, isRepeating);
        receiverIntent.putExtra(EXTRA_MISSION_TYPE, missionType != null ? missionType : "none");
        receiverIntent.putExtra(EXTRA_MISSION_DIFFICULTY, missionDifficulty != null ? missionDifficulty : "medium");
        receiverIntent.putExtra(EXTRA_MISSION_COUNT, Math.max(1, missionCount));
        receiverIntent.putExtra(EXTRA_IS_TEST, isTest);

        PendingIntent operation = PendingIntent.getBroadcast(
            context,
            requestCode,
            receiverIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showAppIntent = new Intent(context, MainActivity.class);
        PendingIntent showPending = PendingIntent.getActivity(
            context,
            requestCode + 500000,
            showAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAtMs, showPending);
            am.setAlarmClock(info, operation);
        } catch (SecurityException e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, operation);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMs, operation);
            }
        }
    }

    public static long computeNextTriggerMillis(
        String timeStr,
        String targetDate,
        JSONArray repeatDays,
        long nowMs
    ) {
        int hour = 8;
        int minute = 0;
        try {
            String[] parts = timeStr.split(":");
            hour = Integer.parseInt(parts[0]);
            minute = Integer.parseInt(parts[1]);
        } catch (Exception ignored) {}

        // Case 1: Repeating weekly days (0=Sun..6=Sat)
        if (repeatDays != null && repeatDays.length() > 0) {
            Set<Integer> allowed = new HashSet<>();
            for (int i = 0; i < repeatDays.length(); i++) {
                allowed.add(repeatDays.optInt(i, -1));
            }
            for (int offset = 0; offset <= 7; offset++) {
                Calendar cal = Calendar.getInstance();
                cal.setTimeInMillis(nowMs);
                cal.add(Calendar.DAY_OF_YEAR, offset);
                cal.set(Calendar.HOUR_OF_DAY, hour);
                cal.set(Calendar.MINUTE, minute);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);

                int jsDayOfWeek = cal.get(Calendar.DAY_OF_WEEK) - 1; // Calendar.SUNDAY=1 -> 0
                if (allowed.contains(jsDayOfWeek) && cal.getTimeInMillis() > nowMs + 1000L) {
                    return cal.getTimeInMillis();
                }
            }
            return -1L;
        }

        // Case 2: One-shot with explicit targetDate ("YYYY-MM-DD")
        if (targetDate != null && targetDate.matches("\\d{4}-\\d{2}-\\d{2}")) {
            try {
                String[] d = targetDate.split("-");
                Calendar cal = Calendar.getInstance();
                cal.set(Calendar.YEAR, Integer.parseInt(d[0]));
                cal.set(Calendar.MONTH, Integer.parseInt(d[1]) - 1);
                cal.set(Calendar.DAY_OF_MONTH, Integer.parseInt(d[2]));
                cal.set(Calendar.HOUR_OF_DAY, hour);
                cal.set(Calendar.MINUTE, minute);
                cal.set(Calendar.SECOND, 0);
                cal.set(Calendar.MILLISECOND, 0);
                return cal.getTimeInMillis();
            } catch (Exception ignored) {}
        }

        // Case 3: One-shot without date -> next occurrence of HH:mm (today or tomorrow)
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(nowMs);
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= nowMs + 1000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    public static void savePendingWakeUp(Context context, long wakeUpMs, String alarmId) {
        prefs(context)
            .edit()
            .putLong(KEY_PENDING_WAKE_MS, wakeUpMs)
            .putString(KEY_PENDING_WAKE_ALARM_ID, alarmId != null ? alarmId : "")
            .apply();
    }
}
