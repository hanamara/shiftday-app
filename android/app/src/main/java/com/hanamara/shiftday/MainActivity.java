package com.hanamara.shiftday;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.hanamara.shiftday.alarm.ShiftAlarmPlugin;
import com.hanamara.shiftday.ocr.NutritionOcrPlugin;
import com.hanamara.shiftday.updater.AppUpdaterPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShiftAlarmPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(NutritionOcrPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
