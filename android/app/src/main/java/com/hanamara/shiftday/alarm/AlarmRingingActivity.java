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
import java.util.HashSet;
import java.util.Set;

/**
 * Full-screen lock-screen alarm UI with Anki-style Electrical Engineer Practical Exam
 * (전기기사 실기) multiple-choice mission & Math mission.
 */
public class AlarmRingingActivity extends AppCompatActivity {

    private int snoozeMinutes = 5;
    private String missionType = "none";
    private int missionTargetCount = 1;
    private int solvedCount = 0;

    private ElectricalQuizBank.Question currentQuestion;
    private final Set<String> seenQuestionIds = new HashSet<>();

    // Dynamic Quiz Views
    private TextView progressText;
    private TextView categoryBadge;
    private TextView questionText;
    private TextView feedbackBox;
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

        // Prevent bypassing alarm mission with Back button
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // Intentionally blocked while alarm is ringing
            }
        });

        String label = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_LABEL);
        if (label == null || label.isEmpty()) label = "ShiftDay 기상 알람";
        String timeStr = getIntent().getStringExtra(AlarmScheduler.EXTRA_ALARM_TIME);
        if (timeStr == null || timeStr.isEmpty()) timeStr = "알람";
        snoozeMinutes = getIntent().getIntExtra(AlarmScheduler.EXTRA_SNOOZE_MINUTES, 5);
        missionType = getIntent().getStringExtra(AlarmScheduler.EXTRA_MISSION_TYPE);
        if (missionType == null) missionType = "none";
        missionTargetCount = Math.max(1, getIntent().getIntExtra(AlarmScheduler.EXTRA_MISSION_COUNT, 1));

        if ("electrical_quiz".equals(missionType) || "math".equals(missionType)) {
            setContentView(buildQuizMissionUi(timeStr, label));
            loadNextQuestion(null);
        } else {
            setContentView(buildSimpleUi(timeStr, label));
        }
    }

    private ScrollView buildQuizMissionUi(String timeStr, String label) {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(Color.parseColor("#020617"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        int pad = dp(20);
        root.setPadding(pad, dp(40), pad, dp(32));

        // Top Header
        TextView header = new TextView(this);
        header.setText("⏰ " + timeStr + " · " + label);
        header.setTextColor(Color.parseColor("#FBBF24"));
        header.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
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
        progLp.bottomMargin = dp(16);
        root.addView(progressText, progLp);

        // Feedback / Explanation box (for wrong answer or "모름" skip)
        feedbackBox = new TextView(this);
        feedbackBox.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        feedbackBox.setTextColor(Color.parseColor("#FDE68A"));
        feedbackBox.setPadding(dp(14), dp(12), dp(14), dp(12));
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
        fbLp.bottomMargin = dp(14);
        root.addView(feedbackBox, fbLp);

        // Question Card
        LinearLayout qCard = new LinearLayout(this);
        qCard.setOrientation(LinearLayout.VERTICAL);
        qCard.setPadding(dp(18), dp(18), dp(18), dp(18));
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#0F172A"));
        cardBg.setStroke(dp(1), Color.parseColor("#334155"));
        cardBg.setCornerRadius(dp(20));
        qCard.setBackground(cardBg);

        categoryBadge = new TextView(this);
        categoryBadge.setTextColor(Color.parseColor("#818CF8"));
        categoryBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        categoryBadge.setTypeface(Typeface.DEFAULT_BOLD);
        qCard.addView(categoryBadge);

        questionText = new TextView(this);
        questionText.setTextColor(Color.WHITE);
        questionText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        questionText.setTypeface(Typeface.DEFAULT_BOLD);
        questionText.setLineSpacing(dp(4), 1.0f);
        LinearLayout.LayoutParams qTextLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        qTextLp.topMargin = dp(8);
        qCard.addView(questionText, qTextLp);

        LinearLayout.LayoutParams qCardLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        qCardLp.bottomMargin = dp(16);
        root.addView(qCard, qCardLp);

        // 4 Choice Buttons
        for (int i = 0; i < 4; i++) {
            final int choiceIdx = i;
            Button btn = makeChoiceButton("");
            btn.setOnClickListener(v -> onSelectChoice(choiceIdx));
            LinearLayout.LayoutParams cLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            );
            cLp.bottomMargin = dp(10);
            choiceButtons[i] = btn;
            root.addView(btn, cLp);
        }

        // "모름 / 다른 문제 풀기" Button (Anki skip with answer reveal)
        Button skipBtn = makeRoundedButton(
            "❓ 모름 · 정답 확인하고 다른 문제 풀기",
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

        scroll.addView(root);
        return scroll;
    }

    private void loadNextQuestion(String previousExplanationNotice) {
        if ("math".equals(missionType)) {
            currentQuestion = ElectricalQuizBank.generateMathQuestion();
            progressText.setText("🔢 암산 기상 미션 (" + solvedCount + " / " + missionTargetCount + ")");
        } else {
            currentQuestion = ElectricalQuizBank.pickWeighted(this, seenQuestionIds);
            seenQuestionIds.add(currentQuestion.id);
            progressText.setText("⚡ 전기기사 실기 미션 (" + solvedCount + " / " + missionTargetCount + ")");
        }

        categoryBadge.setText("[" + currentQuestion.category + "] 맞출 때까지 알람이 유지됩니다");
        questionText.setText(currentQuestion.question);

        String[] prefixes = new String[] { "① ", "② ", "③ ", "④ " };
        for (int i = 0; i < 4; i++) {
            choiceButtons[i].setText(prefixes[i] + currentQuestion.choices[i]);
            styleChoiceButton(choiceButtons[i], "#1E293B", "#475569");
        }

        if (previousExplanationNotice != null && !previousExplanationNotice.isEmpty()) {
            feedbackBox.setText(previousExplanationNotice);
            feedbackBox.setVisibility(View.VISIBLE);
        } else {
            feedbackBox.setVisibility(View.GONE);
        }
    }

    private void onSelectChoice(int idx) {
        if (currentQuestion == null) return;

        if (idx == currentQuestion.answerIndex) {
            if ("electrical_quiz".equals(missionType)) {
                ElectricalQuizBank.recordCorrect(this, currentQuestion.id);
            }
            solvedCount++;
            if (solvedCount >= missionTargetCount) {
                // Mission Accomplished -> Stop alarm & Start Day T0!
                Intent svc = new Intent(this, AlarmRingingService.class);
                svc.setAction(AlarmRingingService.ACTION_DISMISS_AND_WAKE);
                startService(svc);
                finish();
            } else {
                loadNextQuestion("✅ 정답! " + currentQuestion.explanation + "\n다음 문제를 풀어주세요!");
            }
        } else {
            if ("electrical_quiz".equals(missionType)) {
                ElectricalQuizBank.recordMiss(this, currentQuestion.id);
            }
            styleChoiceButton(choiceButtons[idx], "#4C0519", "#F43F5E");
            feedbackBox.setText("❌ 오답입니다! 다시 선택하거나 아래 [모름 · 다른 문제 풀기]를 누르세요.");
            feedbackBox.setVisibility(View.VISIBLE);
        }
    }

    private void onSkipUnknown() {
        if (currentQuestion == null) return;
        if ("electrical_quiz".equals(missionType)) {
            ElectricalQuizBank.recordMiss(this, currentQuestion.id);
        }
        String answerText = currentQuestion.choices[currentQuestion.answerIndex];
        String notice =
            "💡 직전 정답: " + answerText + "\n" +
            "📌 " + currentQuestion.explanation + "\n(Anki 복습 목록에 가중치 저장됨 · 새 문제로 도전!)";
        loadNextQuestion(notice);
    }

    private LinearLayout buildSimpleUi(String timeStr, String label) {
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

        Button dismissBtn = makeRoundedButton("알람만 끄기", "#1E293B", "#94A3B8", 14);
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

    private Button makeChoiceButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        b.setTextColor(Color.WHITE);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        b.setPadding(dp(16), dp(14), dp(16), dp(14));
        styleChoiceButton(b, "#1E293B", "#475569");
        return b;
    }

    private void styleChoiceButton(Button b, String bgHex, String strokeHex) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setStroke(dp(1), Color.parseColor(strokeHex));
        bg.setCornerRadius(dp(14));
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
