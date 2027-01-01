package com.hanamara.shiftday.calendar;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;

/**
 * Reads Android CalendarProvider (which automatically syncs Google Calendar).
 * Enables zero-manual-copy integration with Gemini chat:
 * User asks Gemini to add/edit/delete a Google Calendar event -> ShiftDay automatically syncs it.
 */
@CapacitorPlugin(
    name = "CalendarSync",
    permissions = {
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR })
    }
)
public class CalendarSyncPlugin extends Plugin {

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        boolean granted =
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_CALENDAR) ==
            PackageManager.PERMISSION_GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestCalendarPermission(PluginCall call) {
        if (
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_CALENDAR) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("calendar", call, "calendarPermsCallback");
    }

    @PermissionCallback
    private void calendarPermsCallback(PluginCall call) {
        boolean granted = getPermissionState("calendar") == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void listCalendars(PluginCall call) {
        Context ctx = getContext();
        if (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALENDAR) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            call.reject("캘린더 읽기 권한이 필요합니다.");
            return;
        }

        JSArray list = new JSArray();
        String[] projection = new String[] {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.CALENDAR_COLOR,
            CalendarContract.Calendars.IS_PRIMARY,
            CalendarContract.Calendars.VISIBLE,
            CalendarContract.Calendars.OWNER_ACCOUNT
        };

        try (
            Cursor cur = ctx.getContentResolver().query(
                CalendarContract.Calendars.CONTENT_URI,
                projection,
                null,
                null,
                CalendarContract.Calendars.IS_PRIMARY + " DESC, " + CalendarContract.Calendars._ID + " ASC"
            )
        ) {
            if (cur != null) {
                while (cur.moveToNext()) {
                    long id = cur.getLong(0);
                    String displayName = safeStr(cur.getString(1));
                    String accountName = safeStr(cur.getString(2));
                    String accountType = safeStr(cur.getString(3));
                    int color = cur.getInt(4);
                    boolean isPrimary = cur.getInt(5) == 1;
                    boolean visible = cur.getInt(6) == 1;
                    String owner = safeStr(cur.getString(7));

                    boolean isHolidayOrContacts =
                        owner.contains("#holiday@group.v.calendar.google.com") ||
                        owner.contains("#contacts@group.v.calendar.google.com") ||
                        displayName.contains("대한민국의 휴일") ||
                        displayName.contains("생일") ||
                        displayName.contains("Birthdays") ||
                        displayName.contains("Holidays");

                    JSObject obj = new JSObject();
                    obj.put("id", String.valueOf(id));
                    obj.put("displayName", displayName.isEmpty() ? accountName : displayName);
                    obj.put("accountName", accountName);
                    obj.put("accountType", accountType);
                    obj.put("colorHex", String.format("#%06X", (0xFFFFFF & color)));
                    obj.put("isPrimary", isPrimary);
                    obj.put("visible", visible);
                    obj.put("isGoogle", "com.google".equals(accountType));
                    obj.put("isRecommended", "com.google".equals(accountType) && !isHolidayOrContacts);
                    list.put(obj);
                }
            }
        } catch (Exception e) {
            call.reject("캘린더 목록 조회 오류: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("calendars", list);
        call.resolve(ret);
    }

    @PluginMethod
    public void fetchEvents(PluginCall call) {
        Context ctx = getContext();
        if (
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_CALENDAR) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            call.reject("캘린더 읽기 권한이 필요합니다.");
            return;
        }

        long nowMs = System.currentTimeMillis();
        long startMs = call.getLong("startMs", nowMs - 7L * 24L * 3600L * 1000L);
        long endMs = call.getLong("endMs", nowMs + 90L * 24L * 3600L * 1000L);

        Set<String> selectedIds = new HashSet<>();
        JSArray idsArr = call.getArray("calendarIds");
        if (idsArr != null) {
            try {
                JSONArray raw = new JSONArray(idsArr.toString());
                for (int i = 0; i < raw.length(); i++) {
                    String s = raw.optString(i, "").trim();
                    if (!s.isEmpty()) selectedIds.add(s);
                }
            } catch (Exception ignored) {}
        }

        // Build calendar metadata map & auto-select recommended Google calendars if none explicitly selected
        Map<String, String> calNames = new HashMap<>();
        Set<String> autoRecommendedIds = new HashSet<>();

        String[] calProj = new String[] {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.ACCOUNT_TYPE,
            CalendarContract.Calendars.OWNER_ACCOUNT
        };
        try (
            Cursor c = ctx.getContentResolver().query(
                CalendarContract.Calendars.CONTENT_URI,
                calProj,
                null,
                null,
                null
            )
        ) {
            if (c != null) {
                while (c.moveToNext()) {
                    String cid = String.valueOf(c.getLong(0));
                    String dname = safeStr(c.getString(1));
                    String acct = safeStr(c.getString(2));
                    String atype = safeStr(c.getString(3));
                    String owner = safeStr(c.getString(4));
                    calNames.put(cid, dname.isEmpty() ? acct : dname);

                    boolean isHolidayOrContacts =
                        owner.contains("#holiday@group.v.calendar.google.com") ||
                        owner.contains("#contacts@group.v.calendar.google.com") ||
                        dname.contains("대한민국의 휴일") ||
                        dname.contains("생일") ||
                        dname.contains("Birthdays") ||
                        dname.contains("Holidays");

                    if ("com.google".equals(atype) && !isHolidayOrContacts) {
                        autoRecommendedIds.add(cid);
                    }
                }
            }
        } catch (Exception ignored) {}

        Set<String> filterIds = selectedIds.isEmpty() ? autoRecommendedIds : selectedIds;

        JSArray eventsOut = new JSArray();
        Uri.Builder builder = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(builder, startMs);
        ContentUris.appendId(builder, endMs);

        String[] instProj = new String[] {
            CalendarContract.Instances.EVENT_ID,
            CalendarContract.Instances.CALENDAR_ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.DESCRIPTION,
            CalendarContract.Instances.EVENT_LOCATION,
            CalendarContract.Instances.STATUS,
            CalendarContract.Instances.SELF_ATTENDEE_STATUS
        };

        try (
            Cursor cur = ctx.getContentResolver().query(
                builder.build(),
                instProj,
                null,
                null,
                CalendarContract.Instances.BEGIN + " ASC"
            )
        ) {
            if (cur != null) {
                while (cur.moveToNext()) {
                    long eventId = cur.getLong(0);
                    String calId = String.valueOf(cur.getLong(1));
                    if (!filterIds.isEmpty() && !filterIds.contains(calId)) {
                        continue;
                    }

                    int status = cur.getInt(8);
                    int attendeeStatus = cur.getInt(9);
                    if (
                        status == CalendarContract.Events.STATUS_CANCELED ||
                        attendeeStatus == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED
                    ) {
                        continue;
                    }

                    String title = safeStr(cur.getString(2));
                    if (title.isEmpty()) continue;

                    long beginMs = cur.getLong(3);
                    long endTimeMs = cur.getLong(4);
                    boolean allDay = cur.getInt(5) == 1;
                    String desc = safeStr(cur.getString(6));
                    String location = safeStr(cur.getString(7));

                    JSObject ev = new JSObject();
                    ev.put("externalId", "gcal:" + eventId + ":" + beginMs);
                    ev.put("eventId", String.valueOf(eventId));
                    ev.put("calendarId", calId);
                    ev.put("calendarName", calNames.containsKey(calId) ? calNames.get(calId) : "Google 캘린더");
                    ev.put("title", title);
                    ev.put("startMs", beginMs);
                    ev.put("endMs", endTimeMs);
                    ev.put("allDay", allDay);
                    ev.put("description", desc);
                    ev.put("location", location);
                    eventsOut.put(ev);
                }
            }
        } catch (Exception e) {
            call.reject("구글 캘린더 일정 조회 오류: " + e.getMessage());
            return;
        }

        JSObject ret = new JSObject();
        ret.put("events", eventsOut);
        ret.put("syncedCalendarCount", filterIds.size());
        ret.put("rangeStartMs", startMs);
        ret.put("rangeEndMs", endMs);
        call.resolve(ret);
    }

    @PluginMethod
    public void openGoogleCalendarApp(PluginCall call) {
        try {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage("com.google.android.calendar");
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launch);
                call.resolve();
                return;
            }
        } catch (Exception ignored) {}

        try {
            Intent cal = new Intent(Intent.ACTION_MAIN);
            cal.addCategory(Intent.CATEGORY_APP_CALENDAR);
            cal.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(cal);
        } catch (Exception ignored) {}
        call.resolve();
    }

    private static String safeStr(String s) {
        return s == null ? "" : s.trim();
    }
}
