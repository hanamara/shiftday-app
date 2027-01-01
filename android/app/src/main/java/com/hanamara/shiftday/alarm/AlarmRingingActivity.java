package com.hanamara.shiftday.alarm;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;

/**
 * Full-screen lock-screen alarm UI shown even when screen is off or locked.
 */
public class AlarmRingingActivity extends AppCompatActivity {

    private int snoozeMinutes = 5;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHEN_SCREEN_ON
        );

        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            km.requestDismissKeyguard(this, null);
        }

        String label = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_LABEL);
        if (label == null || label.isEmpty()) label = "ShiftDay 기상 알람";
        String timeStr = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_TIME);
        if (timeStr == null || timeStr.isEmpty()) timeStr = "알람";
        snoozeMinutes = getIntent().getIntExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, 5);

        setContentView(buildUi(timeStr, label));
    }

    private LinearLayout buildUi(String timeStr, String label) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#020617"));
        int pad = dp(28);
        root.setPadding(pad, pad, pad, pad);

        TextView badge = new TextView(this);
        badge.setText("⏰ SHIFTDAY ALARM · 무음 모드 돌파 재생 중");
        badge.setTextColor(Color.parseColor("#FBBF24"));
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView timeView = new TextView(this);
        timeView.setText(timeStr);
        timeView.setTextColor(Color.WHITE);
        timeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 64);
        timeView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        timeView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams timeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        timeLp.topMargin = dp(12);
        root.addView(timeView, timeLp);

        TextView labelView = new TextView(this);
        labelView.setText(label);
        labelView.setTextColor(Color.parseColor("#CBD5E1"));
        labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        labelView.setTypeface(Typeface.DEFAULT_BOLD);
        labelView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        labelLp.topMargin = dp(8);
        labelLp.bottomMargin = dp(44);
        root.addView(labelView, labelLp);

        // Primary CTA: Stop alarm & Start Day T0
        Button wakeBtn = makeRoundedButton(
            "☀️  알람 끄고 오늘 하루(T₀) 시작",
            "#F59E0B",
            "#020617",
            17
        );
        wakeBtn.setOnClickListener(v -> {
            Intent svc = new Intent(this, AlarmRingingService.class);
            svc.setAction(AlarmRingingService.ACTION_DISMISS_AND_WAKE);
            startService(svc);
            finish();
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(60)
        );
        btnLp.bottomMargin = dp(14);
        root.addView(wakeBtn, btnLp);

        // Secondary CTA: Snooze
        Button snoozeBtn = makeRoundedButton(
            "⏰  " + snoozeMinutes + "분 뒤 다시 울림 (스누즈)",
            "#312E81",
            "#E0E7FF",
            15
        );
        snoozeBtn.setOnClickListener(v -> {
            Intent svc = new Intent(this, AlarmRingingService.class);
            svc.setAction(AlarmRingingService.ACTION_SNOOZE);
            svc.putExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, snoozeMinutes);
            startService(svc);
            finish();
        });
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(54)
        );
        snoozeLp.bottomMargin = dp(14);
        root.addView(snoozeBtn, snoozeLp);

        // Dismiss only
        Button dismissBtn = makeRoundedButton(
            "알람만 끄기",
            "#1E293B",
            "#94A3B8",
            14
        );
        dismissBtn.setOnClickListener(v -> {
            Intent svc = new Intent(this, AlarmRingingService.class);
            svc.setAction(AlarmRingingService.ACTION_DISMISS_ONLY);
            startService(svc);
            finish();
        });
        LinearLayout.LayoutParams dismissLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(48)
        );
        root.addView(dismissBtn, dismissLp);

        return root;
    }

    private Button makeRoundedButton(String text, String bgHex, String textHex, float sp) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(Color.parseColor(textHex));
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setCornerRadius(dp(18));
        b.setBackground(bg);
        return b;
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        );
    }
}
