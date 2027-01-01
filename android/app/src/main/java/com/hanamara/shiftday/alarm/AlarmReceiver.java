package com.hanamara.shiftday.alarm;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;
import androidx.core.content.ContextCompat;

public class AlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wl = null;
        if (pm != null) {
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shiftday:alarm_receiver_wl");
            wl.acquire(10_000L);
        }

        try {
            Intent serviceIntent = new Intent(context, AlarmRingingService.class);
            serviceIntent.setAction(AlarmRingingService.ACTION_START_RINGING);
            if (intent != null && intent.getExtras() != null) {
                serviceIntent.putExtras(intent.getExtras());
            }
            ContextCompat.startForegroundService(context, serviceIntent);

            // Schedule next occurrence for repeating alarms
            if (intent != null && intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_REPEATING, false)) {
                AlarmScheduler.rescheduleAll(context);
            }
        } finally {
            if (wl != null && wl.isHeld()) {
                wl.release();
            }
        }
    }
}
