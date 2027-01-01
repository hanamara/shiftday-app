package com.hanamara.shiftday;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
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

        // Ensure WebView never draws underneath the status bar (clock/notch) or navigation bar
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(Color.parseColor("#020617"));
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (v, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentView);
        }

        IncomingSchedulePlugin.captureIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        IncomingSchedulePlugin.captureIntent(intent);
    }
}
