package com.hanamara.shiftday.alarm;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import com.hanamara.shiftday.MainActivity;
import com.hanamara.shiftday.R;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Foreground service that forces alarm audio through STREAM_ALARM (USAGE_ALARM)
 * and continuous vibration even when the device is in Silent or Vibrate mode.
 */
public class AlarmRingingService extends Service {

    public static final String CHANNEL_ID = "shiftday_alarm_channel_v1";
    public static final int NOTIFICATION_ID = 9401;

    public static final String ACTION_START_RINGING = "com.hanamara.shiftday.ACTION_START_RINGING";
    public static final String ACTION_DISMISS_AND_WAKE = "com.hanamara.shiftday.ACTION_DISMISS_AND_WAKE";
    public static final String ACTION_DISMISS_ONLY = "com.hanamara.shiftday.ACTION_DISMISS_ONLY";
    public static final String ACTION_SNOOZE = "com.hanamara.shiftday.ACTION_SNOOZE";

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;
    private int previousAlarmVolume = -1;

    private String currentAlarmId = "";
    private String currentLabel = "ShiftDay 기상 알람";
    private String currentTimeStr = "";
    private int currentSnoozeMin = 5;
    private String currentMissionType = "none";
    private String currentMissionDifficulty = "medium";
    private int currentMissionCount = 1;
    private boolean currentIsTest = false;

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_DISMISS_AND_WAKE.equals(action)) {
            if (!currentIsTest) {
                AlarmScheduler.savePendingWakeUp(this, System.currentTimeMillis(), currentAlarmId);
            }
            stopAlarmPlayback();
            openMainApp();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_SNOOZE.equals(action)) {
            int snoozeMin = intent.getIntExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, currentSnoozeMin);
            if (snoozeMin < 1) snoozeMin = 5;
            long triggerMs = System.currentTimeMillis() + snoozeMin * 60_000L;
            String snoozeTimeStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(triggerMs));
            AlarmScheduler.scheduleExact(
                this,
                89999,
                triggerMs,
                currentAlarmId + "-snooze",
                currentLabel + " (스누즈)",
                snoozeTimeStr,
                snoozeMin,
                true,
                true,
                false,
                currentMissionType,
                currentMissionDifficulty,
                currentMissionCount,
                currentIsTest
            );
            stopAlarmPlayback();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_DISMISS_ONLY.equals(action)) {
            stopAlarmPlayback();
            stopSelf();
            return START_NOT_STICKY;
        }

        // Start ringing
        currentAlarmId = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_ID);
        if (currentAlarmId == null) currentAlarmId = "";
        currentLabel = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_LABEL);
        if (currentLabel == null || currentLabel.isEmpty()) currentLabel = "ShiftDay 기상 알람";
        currentTimeStr = intent.getStringExtra(AlarmScheduler.EXTRA_ALARM_TIME);
        if (currentTimeStr == null || currentTimeStr.isEmpty()) {
            currentTimeStr = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());
        }
        currentSnoozeMin = intent.getIntExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, 5);
        currentMissionType = intent.getStringExtra(AlarmScheduler.EXTRA_MISSION_TYPE);
        if (currentMissionType == null) currentMissionType = "none";
        currentMissionDifficulty = intent.getStringExtra(AlarmScheduler.EXTRA_MISSION_DIFFICULTY);
        if (currentMissionDifficulty == null) currentMissionDifficulty = "medium";
        currentMissionCount = Math.max(1, intent.getIntExtra(AlarmScheduler.EXTRA_MISSION_COUNT, 1));
        currentIsTest = intent.getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false);
        boolean forceVolume = intent.getBooleanExtra(AlarmScheduler.EXTRA_FORCE_VOLUME, true);

        createNotificationChannel();
        Notification notification = buildAlarmNotification();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        acquireWakeLock();
        startAlarmSound(forceVolume);
        startVibration();
        launchLockscreenActivity();

        return START_STICKY;
    }

    private void createNotificationChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
            CHANNEL_ID,
            "ShiftDay 기상 알람",
            NotificationManager.IMPORTANCE_HIGH
        );
        ch.setDescription("화면이 꺼져 있거나 무음 모드에서도 울리는 기상 알람 채널입니다.");
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        // Disable channel sound so MediaPlayer (USAGE_ALARM) handles sound cleanly without overlap
        ch.setSound(null, null);
        ch.enableVibration(false);
        nm.createNotificationChannel(ch);
    }

    private Intent createRingingActivityIntent() {
        Intent i = new Intent(this, AlarmRingingActivity.class);
        i.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        i.putExtra(AlarmScheduler.EXTRA_ALARM_ID, currentAlarmId);
        i.putExtra(AlarmScheduler.EXTRA_ALARM_LABEL, currentLabel);
        i.putExtra(AlarmScheduler.EXTRA_ALARM_TIME, currentTimeStr);
        i.putExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, currentSnoozeMin);
        i.putExtra(AlarmScheduler.EXTRA_MISSION_TYPE, currentMissionType);
        i.putExtra(AlarmScheduler.EXTRA_MISSION_DIFFICULTY, currentMissionDifficulty);
        i.putExtra(AlarmScheduler.EXTRA_MISSION_COUNT, currentMissionCount);
        i.putExtra(AlarmScheduler.EXTRA_IS_TEST, currentIsTest);
        return i;
    }

    private Notification buildAlarmNotification() {
        Intent fullScreenIntent = createRingingActivityIntent();
        PendingIntent fullScreenPi = PendingIntent.getActivity(
            this,
            9402,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent wakeIntent = new Intent(this, AlarmRingingService.class);
        wakeIntent.setAction(ACTION_DISMISS_AND_WAKE);
        PendingIntent wakePi = PendingIntent.getService(
            this,
            9403,
            wakeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(this, AlarmRingingService.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, currentSnoozeMin);
        PendingIntent snoozePi = PendingIntent.getService(
            this,
            9404,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        boolean hasMission = !"none".equals(currentMissionType);
        String missionHint = "math".equals(currentMissionType)
            ? currentTimeStr + " · 탭하여 암산 미션을 풀고 알람을 끄세요!"
            : currentTimeStr + " · 탭하여 삼각형 세기 미션을 풀고 알람을 끄세요!";
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("⏰ " + currentLabel)
            .setContentText(
                hasMission
                    ? missionHint
                    : currentTimeStr + " · 탭하여 알람을 끄고 오늘 하루(T₀)를 시작하세요"
            )
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setFullScreenIntent(fullScreenPi, true)
            .setContentIntent(fullScreenPi);

        if (!hasMission && !currentIsTest) {
            builder.addAction(0, "☀️ 기상 시작", wakePi);
            builder.addAction(0, currentSnoozeMin + "분 스누즈", snoozePi);
        }
        return builder.build();
    }

    private void launchLockscreenActivity() {
        try {
            startActivity(createRingingActivityIntent());
        } catch (Exception ignored) {
            // Full-screen intent notification handles launch on Android 14+ when restricted
        }
    }

    private void acquireWakeLock() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm == null) return;
        if (wakeLock == null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "shiftday:alarm_ringing_wl");
        }
        if (!wakeLock.isHeld()) {
            wakeLock.acquire(10 * 60 * 1000L); // max 10 min safety cap
        }
    }

    private void startAlarmSound(boolean forceVolume) {
        stopMediaPlayer();

        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (am != null && forceVolume) {
            try {
                int currentVol = am.getStreamVolume(AudioManager.STREAM_ALARM);
                int maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                int minTarget = Math.max(1, (int) Math.round(maxVol * 0.7));
                if (currentVol < minTarget) {
                    previousAlarmVolume = currentVol;
                    am.setStreamVolume(AudioManager.STREAM_ALARM, minTarget, 0);
                }
            } catch (Exception ignored) {}
        }

        Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (alarmUri == null) alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (alarmUri == null) alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);

        if (alarmUri == null) return;

        try {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setDataSource(this, alarmUri);
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            mediaPlayer.setAudioAttributes(attrs);
            mediaPlayer.setLooping(true);
            mediaPlayer.prepare();
            mediaPlayer.start();
        } catch (Exception ignored) {
            stopMediaPlayer();
        }
    }

    private void startVibration() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) vibrator = vm.getDefaultVibrator();
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;

            long[] pattern = new long[] { 0, 650, 350, 650, 800 };
            VibrationEffect effect = VibrationEffect.createWaveform(pattern, 0);
            AudioAttributes vibAttrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            vibrator.vibrate(effect, vibAttrs);
        } catch (Exception ignored) {}
    }

    private void stopMediaPlayer() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
    }

    private void stopAlarmPlayback() {
        stopMediaPlayer();

        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {}
            vibrator = null;
        }

        if (previousAlarmVolume >= 0) {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                try {
                    am.setStreamVolume(AudioManager.STREAM_ALARM, previousAlarmVolume, 0);
                } catch (Exception ignored) {}
            }
            previousAlarmVolume = -1;
        }

        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }

        stopForeground(STOP_FOREGROUND_REMOVE);
    }

    private void openMainApp() {
        Intent mainIntent = new Intent(this, MainActivity.class);
        mainIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        startActivity(mainIntent);
    }

    @Override
    public void onDestroy() {
        stopAlarmPlayback();
        super.onDestroy();
    }
}
