package com.hanamara.shiftday;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.hanamara.shiftday.alarm.ShiftAlarmPlugin;
import com.hanamara.shiftday.calendar.CalendarSyncPlugin;
import com.hanamara.shiftday.health.HealthConnectPlugin;
import com.hanamara.shiftday.intent.IncomingSchedulePlugin;
import com.hanamara.shiftday.ocr.NutritionOcrPlugin;
import com.hanamara.shiftday.storage.AppStateStoragePlugin;
import com.hanamara.shiftday.updater.AppUpdaterPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppStateStoragePlugin.class);
        registerPlugin(CalendarSyncPlugin.class);
        registerPlugin(HealthConnectPlugin.class);
        registerPlugin(ShiftAlarmPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(NutritionOcrPlugin.class);
        registerPlugin(IncomingSchedulePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        IncomingSchedulePlugin.captureIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        IncomingSchedulePlugin.captureIntent(intent);
    }
}
