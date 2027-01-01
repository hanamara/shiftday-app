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
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.util.HashSet;
import java.util.Set;

/**
 * Full-screen lock-screen alarm UI with Triangle Count (하/중/상, 4 confusing number cards)
 * & Math mission. Strictly prevents test alarms from modifying real wake-up (T0).
 */
public class AlarmRingingActivity extends AppCompatActivity {

    private int snoozeMinutes = 5;
    private String missionType = "none";
    private String missionDifficulty = "medium";
    private int missionTargetCount = 1;
    private boolean isTestAlarm = false;
    private int solvedCount = 0;

    private TrianglePuzzleEngine.Puzzle currentPuzzle;
    private final Set<String> seenIds = new HashSet<>();

    private TextView progressText;
    private TextView subTitleText;
    private TextView feedbackBox;
    private TrianglePuzzleView puzzleCanvas;
    private TextView mathBigText;
    private final Button[] choiceButtons = new Button[4];

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            km.requestDismissKeyguard(this, null);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (isTestAlarm) {
                    finishDismissOnly();
                }
            }
        });

        String label = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_LABEL);
        if (label == null || label.isEmpty()) label = "ShiftDay 기상 알람";
        String timeStr = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_TIME);
        if (timeStr == null || timeStr.isEmpty()) timeStr = "알람";
        snoozeMinutes = getIntent().getIntExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, 5);
        missionType = getIntent().getStringExtra(AlarmScheduler.EXTRA_MISSION_TYPE);
        if (missionType == null) missionType = "none";
        if ("electrical_quiz".equals(missionType)) missionType = "triangle_count";
        missionDifficulty = getIntent().getStringExtra(AlarmScheduler.EXTRA_MISSION_DIFFICULTY);
        if (missionDifficulty == null) missionDifficulty = "medium";
        missionTargetCount = Math.max(1, getIntent().getIntExtra(AlarmScheduler.EXTRA_MISSION_COUNT, 1));
        isTestAlarm = getIntent().getBooleanExtra(AlarmScheduler.EXTRA_IS_TEST, false);

        if ("triangle_count".equals(missionType) || "math".equals(missionType)) {
            setContentView(buildMissionUi(timeStr, label));
            loadNextPuzzle(null);
        } else {
            setContentView(buildSimpleUi(timeStr, label));
        }

        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(Color.parseColor("#020617"));
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }
    }

    private void finishDismissOnly() {
        Intent svc = new Intent(this, AlarmRingingService.class);
        svc.setAction(AlarmRingingService.ACTION_DISMISS_ONLY);
        startService(svc);
        finish();
    }

    private void finishAndWakeIfNotTest() {
        Intent svc = new Intent(this, AlarmRingingService.class);
        svc.setAction(
            isTestAlarm
                ? AlarmRingingService.ACTION_DISMISS_ONLY
                : AlarmRingingService.ACTION_DISMISS_AND_WAKE
        );
        startService(svc);
        finish();
    }

    private ScrollView buildMissionUi(String timeStr, String label) {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.parseColor("#020617"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(20);
        root.setPadding(pad, dp(36), pad, dp(28));

        TextView header = new TextView(this);
        header.setText("⏰ " + timeStr + " · " + label + (isTestAlarm ? " [테스트]" : ""));
        header.setTextColor(Color.parseColor("#FBBF24"));
        header.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        header.setTypeface(Typeface.DEFAULT_BOLD);
        header.setGravity(Gravity.CENTER);
        root.addView(header);

        progressText = new TextView(this);
        progressText.setTextColor(Color.WHITE);
        progressText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        progressText.setTypeface(Typeface.DEFAULT_BOLD);
        progressText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams progLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        progLp.topMargin = dp(6);
        root.addView(progressText, progLp);

        subTitleText = new TextView(this);
        subTitleText.setTextColor(Color.parseColor("#94A3B8"));
        subTitleText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        subTitleText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dp(4);
        subLp.bottomMargin = dp(12);
        root.addView(subTitleText, subLp);

        feedbackBox = new TextView(this);
        feedbackBox.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        feedbackBox.setTextColor(Color.parseColor("#FDE68A"));
        feedbackBox.setPadding(dp(14), dp(10), dp(14), dp(10));
        GradientDrawable fbBg = new GradientDrawable();
        fbBg.setColor(Color.parseColor("#1E1B4B"));
        fbBg.setStroke(dp(1), Color.parseColor("#6366F1"));
        fbBg.setCornerRadius(dp(14));
        feedbackBox.setBackground(fbBg);
        feedbackBox.setVisibility(View.GONE);
        LinearLayout.LayoutParams fbLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        fbLp.bottomMargin = dp(12);
        root.addView(feedbackBox, fbLp);

        if ("triangle_count".equals(missionType)) {
            puzzleCanvas = new TrianglePuzzleView(this);
            LinearLayout.LayoutParams canvasLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(250)
            );
            canvasLp.bottomMargin = dp(16);
            root.addView(puzzleCanvas, canvasLp);
        } else {
            mathBigText = new TextView(this);
            mathBigText.setTextColor(Color.parseColor("#FBBF24"));
            mathBigText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 36);
            mathBigText.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
            mathBigText.setGravity(Gravity.CENTER);
            mathBigText.setPadding(dp(16), dp(36), dp(16), dp(36));
            GradientDrawable mBg = new GradientDrawable();
            mBg.setColor(Color.parseColor("#0F172A"));
            mBg.setStroke(dp(1), Color.parseColor("#334155"));
            mBg.setCornerRadius(dp(20));
            mathBigText.setBackground(mBg);
            LinearLayout.LayoutParams mLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            mLp.bottomMargin = dp(18);
            root.addView(mathBigText, mLp);
        }

        // 2x2 Confusing Number Cards Grid
        for (int row = 0; row < 2; row++) {
            LinearLayout rowLayout = new LinearLayout(this);
            rowLayout.setOrientation(LinearLayout.HORIZONTAL);
            LinearLayout.LayoutParams rowLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            rowLp.bottomMargin = dp(10);

            for (int col = 0; col < 2; col++) {
                final int idx = row * 2 + col;
                Button btn = makeCardButton("");
                btn.setOnClickListener(v -> onSelectCard(idx));
                LinearLayout.LayoutParams bLp = new LinearLayout.LayoutParams(0, dp(68), 1f);
                if (col == 0) bLp.rightMargin = dp(10);
                choiceButtons[idx] = btn;
                rowLayout.addView(btn, bLp);
            }
            root.addView(rowLayout, rowLp);
        }

        Button skipBtn = makeRoundedButton(
            "❓ 모름 · 정답 보고 다른 문제 풀기",
            "#334155",
            "#FDE68A",
            14
        );
        skipBtn.setOnClickListener(v -> onSkipUnknown());
        LinearLayout.LayoutParams skipLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(50)
        );
        skipLp.topMargin = dp(6);
        root.addView(skipBtn, skipLp);

        if (isTestAlarm) {
            Button closeBtn = makeRoundedButton("테스트 알람 닫기 (기상 미반영)", "#1E293B", "#94A3B8", 13);
            closeBtn.setOnClickListener(v -> finishDismissOnly());
            LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(44)
            );
            cLp.topMargin = dp(10);
            root.addView(closeBtn, cLp);
        }

        scroll.addView(root);
        return scroll;
    }

    private void loadNextPuzzle(String notice) {
        if ("math".equals(missionType)) {
            currentPuzzle = TrianglePuzzleEngine.generateMath();
            progressText.setText("🔢 암산 기상 미션 (" + solvedCount + " / " + missionTargetCount + ")");
            subTitleText.setText("정답 카드를 선택하세요");
            if (mathBigText != null) mathBigText.setText(currentPuzzle.title);
        } else {
            currentPuzzle = TrianglePuzzleEngine.generate(missionDifficulty, seenIds);
            seenIds.add(currentPuzzle.id);
            String diffKr = "easy".equals(missionDifficulty) ? "하" : "hard".equals(missionDifficulty) ? "상" : "중";
            progressText.setText("🔺 최대 삼각형 개수 세기 (" + solvedCount + " / " + missionTargetCount + ")");
            subTitleText.setText("난이도 [" + diffKr + "] · " + currentPuzzle.title + " · 맞출 때까지 알람 유지");
            if (puzzleCanvas != null) puzzleCanvas.setSegments(currentPuzzle.segments);
        }

        String suffix = "triangle_count".equals(missionType) ? "개" : "";
        for (int i = 0; i < 4; i++) {
            choiceButtons[i].setText(currentPuzzle.choices[i] + suffix);
            styleCardButton(choiceButtons[i], "#1E293B", "#475569");
        }

        if (notice != null && !notice.isEmpty()) {
            feedbackBox.setText(notice);
            feedbackBox.setVisibility(View.VISIBLE);
        } else {
            feedbackBox.setVisibility(View.GONE);
        }
    }

    private void onSelectCard(int idx) {
        if (currentPuzzle == null) return;
        int picked = currentPuzzle.choices[idx];
        if (picked == currentPuzzle.answer) {
            solvedCount++;
            if (solvedCount >= missionTargetCount) {
                finishAndWakeIfNotTest();
            } else {
                loadNextPuzzle("✅ 정답 (" + currentPuzzle.answer + "개)! 다음 도형도 세어보세요!");
            }
        } else {
            styleCardButton(choiceButtons[idx], "#4C0519", "#F43F5E");
            feedbackBox.setText("❌ " + picked + "은(는) 오답입니다! 다시 세어보거나 [모름 · 다른 문제]를 누르세요.");
            feedbackBox.setVisibility(View.VISIBLE);
        }
    }

    private void onSkipUnknown() {
        if (currentPuzzle == null) return;
        String unit = "triangle_count".equals(missionType) ? "개" : "";
        loadNextPuzzle("💡 직전 정답은 " + currentPuzzle.answer + unit + "였습니다! 새 문제에 도전하세요.");
    }

    private LinearLayout buildSimpleUi(String timeStr, String label) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#020617"));
        int pad = dp(28);
        root.setPadding(pad, pad, pad, pad);

        TextView badge = new TextView(this);
        badge.setText(isTestAlarm ? "⏰ TEST ALARM (기상 미반영)" : "⏰ SHIFTDAY ALARM · 무음 모드 돌파 재생 중");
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

        if (!isTestAlarm) {
            Button wakeBtn = makeRoundedButton("☀️  알람 끄고 오늘 하루(T₀) 시작", "#F59E0B", "#020617", 17);
            wakeBtn.setOnClickListener(v -> finishAndWakeIfNotTest());
            LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(60)
            );
            btnLp.bottomMargin = dp(14);
            root.addView(wakeBtn, btnLp);

            Button snoozeBtn = makeRoundedButton("⏰  " + snoozeMinutes + "분 뒤 다시 울림", "#312E81", "#E0E7FF", 15);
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
        }

        Button dismissBtn = makeRoundedButton(
            isTestAlarm ? "테스트 알람 끄기" : "알람만 끄기",
            "#1E293B",
            "#E2E8F0",
            14
        );
        dismissBtn.setOnClickListener(v -> finishDismissOnly());
        LinearLayout.LayoutParams dismissLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(50)
        );
        root.addView(dismissBtn, dismissLp);

        return root;
    }

    private Button makeCardButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setGravity(Gravity.CENTER);
        b.setTextColor(Color.WHITE);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        b.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        styleCardButton(b, "#1E293B", "#475569");
        return b;
    }

    private void styleCardButton(Button b, String bgHex, String strokeHex) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setStroke(dp(1), Color.parseColor(strokeHex));
        bg.setCornerRadius(dp(16));
        b.setBackground(bg);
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
