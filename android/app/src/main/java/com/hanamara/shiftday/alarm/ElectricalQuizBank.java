package com.hanamara.shiftday.alarm;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.Set;

/**
 * 전기기사 실기 핵심 암기 객관식 문제 은행 (Anki 가중치 복습 지원)
 * 잠금화면 네이티브 알람(AlarmRingingActivity)에서 오프라인 즉시 실행
 */
public class ElectricalQuizBank {

    public static class Question {
        public final String id;
        public final String category;
        public final String question;
        public final String[] choices;
        public final int answerIndex;
        public final String explanation;

        public Question(
            String id,
            String category,
            String question,
            String[] choices,
            int answerIndex,
            String explanation
        ) {
            this.id = id;
            this.category = category;
            this.question = question;
            this.choices = choices;
            this.answerIndex = answerIndex;
            this.explanation = explanation;
        }
    }

    private static final String QUIZ_PREFS = "shiftday_quiz_anki_prefs";
    private static final Random RANDOM = new Random();

    public static final Question[] QUESTIONS = new Question[] {
        new Question(
            "eq-01", "KEC 규정",
            "KEC 규정에서 교류 3상 4선식의 L1, L2, L3, 중성선(N), 보호도체(PE) 전선 색상은?",
            new String[] {
                "갈색 · 흑색 · 회색 · 청색 · 녹색/노란색",
                "흑색 · 적색 · 청색 · 백색 · 녹색",
                "적색 · 백색 · 청색 · 흑색 · 노란색",
                "갈색 · 청색 · 회색 · 흑색 · 녹색"
            },
            0,
            "KEC 전선 색상: L1(갈), L2(흑), L3(회), N(청), PE(녹-노랑)."
        ),
        new Question(
            "eq-02", "수변전설비",
            "변류기(CT)의 2차측을 운전 중 절대 개방(Open)해서는 안 되는 주된 이유는?",
            new String[] {
                "2차측에 과전류가 흘러 코일이 소손되므로",
                "2차측에 고전압이 유기되어 절연파괴 및 소손 위험이 있으므로",
                "1차측 전압이 0V로 떨어지므로",
                "역률이 급격히 진상으로 바뀌므로"
            },
            1,
            "CT 2차 개방 시 1차 전류가 모두 여자전류가 되어 철심 포화 → 2차측 고전압 유기!"
        ),
        new Question(
            "eq-03", "수변전설비",
            "계기용 변압기(PT/VT)의 2차측을 단락(Short)해서는 안 되는 이유는?",
            new String[] {
                "2차측에 고전압이 유기되므로",
                "2차측에 과대한 단락전류가 흘러 소손되므로",
                "지락전류가 발생하므로",
                "주파수가 변동하므로"
            },
            1,
            "PT는 정전압 변압기이므로 2차 단락 시 과대한 단락전류로 소손됩니다."
        ),
        new Question(
            "eq-04", "변압기",
            "단상 변압기 2대로 V-V 결선 시, Δ-Δ 결선 출력 대비 V결선 출력비와 변압기 이용률은?",
            new String[] {
                "출력비 57.7%, 이용률 86.6%",
                "출력비 86.6%, 이용률 57.7%",
                "출력비 50.0%, 이용률 86.6%",
                "출력비 86.6%, 이용률 86.6%"
            },
            0,
            "출력비 = √3/3 = 57.7%, 이용률 = √3/2 = 86.6%!"
        ),
        new Question(
            "eq-05", "전력용 콘덴서",
            "전력용 콘덴서에 직렬리액터를 설치하는 주된 목적과 실무 용량(제5고조파 제거)은?",
            new String[] {
                "제3고조파 제거, 콘덴서 용량의 11%",
                "제5고조파 제거 및 파형 개선, 이론 4% · 실무 6%",
                "잔류전하 방전, 콘덴서 용량의 2%",
                "돌입전류 증가, 콘덴서 용량의 13%"
            },
            1,
            "직렬리액터(SR): 제5고조파 제거 (이론 4%, 여유 포함 실무 6%)."
        ),
        new Question(
            "eq-06", "전력용 콘덴서",
            "전력용 콘덴서에 설치하는 방전코일(DC)의 주된 목적은?",
            new String[] {
                "역률을 자동으로 제어하기 위해",
                "제5고조파를 억제하기 위해",
                "차단 후 콘덴서 잔류전하를 방전시켜 감전 방지",
                "지락사고를 검출하기 위해"
            },
            2,
            "방전코일은 차단 후 잔류전하를 신속히 방전해 감전 및 재투입 과전압을 방지."
        ),
        new Question(
            "eq-07", "역률 계산",
            "유효전력 P[kW]의 역률을 cosθ1에서 cosθ2로 개선할 때 콘덴서 용량 Q[kVar] 공식은?",
            new String[] {
                "Q = P (cosθ1 - cosθ2)",
                "Q = P (tanθ1 - tanθ2)",
                "Q = P (sinθ1 - sinθ2)",
                "Q = P (tanθ2 - tanθ1)"
            },
            1,
            "역률 개선 콘덴서 용량: Q = P(tanθ₁ - tanθ₂) [kVar]."
        ),
        new Question(
            "eq-08", "수변전설비",
            "피뢰기(LA)의 2가지 기본 구성요소는?",
            new String[] {
                "직렬 갭과 특성요소",
                "소호실과 조작기구",
                "1차 권선과 2차 권선",
                "한류퓨즈와 단로기"
            },
            0,
            "피뢰기 구성: 직렬 갭(속류 차단) + 특성요소(이상전압 대지 방전)."
        ),
        new Question(
            "eq-09", "수변전설비",
            "피뢰기에서 '제한전압(Residual Voltage)'의 정확한 정의는?",
            new String[] {
                "피뢰기가 방전을 개시하는 최소 전압",
                "속류를 차단할 수 있는 최고 상용주파 전압",
                "충격전류 방전 중 피뢰기 단자 간에 남는 전압",
                "계통의 공칭전압에 1.1배를 곱한 전압"
            },
            2,
            "제한전압: 충격전류 방전 중 피뢰기 단자 간에 남는 충격전압 파고치."
        ),
        new Question(
            "eq-10", "수변전설비",
            "단로기(DS)의 올바른 용도와 조작 조건은?",
            new String[] {
                "부하전류 및 단락전류를 차단한다",
                "무부하 상태에서 전로를 개폐해 점검 시 회로를 분리한다",
                "자동으로 지락전류를 검출하여 차단한다",
                "변압기의 1차 전압을 강압한다"
            },
            1,
            "단로기(DS)는 소호능력이 없으므로 반드시 차단기 개방 후 무부하에서 조작!"
        ),
        new Question(
            "eq-11", "단락 계산",
            "백분율 임피던스(%Z)와 정격전류(In)를 알 때 3상 단락전류 Is 공식은?",
            new String[] {
                "Is = (%Z / 100) × In",
                "Is = (100 / %Z) × In",
                "Is = (√3 × 100 / %Z) × In",
                "Is = (100 / %Z²) × In"
            },
            1,
            "단락전류 Is = (100 / %Z) × In, 단락용량 Ps = (100 / %Z) × Pn."
        ),
        new Question(
            "eq-12", "변압기",
            "변압기의 최대 효율이 발생하는 부하 조건은?",
            new String[] {
                "무부하손(철손) = 부하손(동손)",
                "철손 = 2 × 동손",
                "부하율 100%일 때 항상 최대",
                "역률이 0.8일 때"
            },
            0,
            "변압기 최대 효율 조건: 철손(Pi) = 부하손(m²Pc)."
        ),
        new Question(
            "eq-13", "변압기",
            "3상 변압기 병렬운전 필수 조건이 아닌 것은?",
            new String[] {
                "극성이 같을 것",
                "권수비(1·2차 정격전압)가 같을 것",
                "각 변위(위상차) 및 상회전이 같을 것",
                "변압기 정격용량(kVA)이 반드시 동일할 것"
            },
            3,
            "용량은 달라도 병렬운전 가능! 단, %Z가 같아야 용량 비례 부하 분담."
        ),
        new Question(
            "eq-14", "조명설비",
            "광속법에서 소요 등수(N)를 구할 때 보수율(M, 0<M<1)을 사용하는 공식은?",
            new String[] {
                "N = (E × A) / (F × U × M)",
                "N = (E × A × M) / (F × U)",
                "N = (F × U × M) / (E × A)",
                "N = (E × U) / (F × A × M)"
            },
            0,
            "보수율 M(<1)은 분모: N = EA/(FUM). 감광보상률 D(>1)는 분자: EAD/(FU)!"
        ),
        new Question(
            "eq-15", "시퀀스·전동기",
            "3상 유도전동기의 Y-Δ 기동 시 직입기동 대비 기동전류와 기동토크는?",
            new String[] {
                "기동전류 1/√3배, 기동토크 1/√3배",
                "기동전류 1/3배, 기동토크 1/3배",
                "기동전류 1/3배, 기동토크 1/√3배",
                "기동전류 1/2배, 기동토크 1/4배"
            },
            1,
            "Y-Δ 기동: 기동전류 1/3배, 기동토크 1/3배!"
        ),
        new Question(
            "eq-16", "KEC 규정",
            "KEC 규정에서 공칭전압 500V 이하(SELV 제외) 저압 전로의 최소 절연저항은?",
            new String[] { "0.2 MΩ", "0.5 MΩ", "1.0 MΩ", "2.0 MΩ" },
            2,
            "KEC 절연저항: SELV 0.5MΩ, 500V 이하 1.0MΩ, 500V 초과 1.0MΩ."
        ),
        new Question(
            "eq-17", "수변전설비",
            "비접지 계통에서 지락사고 시 영상전압(V₀)을 검출하기 위해 사용하는 변압기는?",
            new String[] { "MOF", "ZCT", "GPT (접지형 계기용변압기)", "CT" },
            2,
            "GPT 3차 오픈델타 결선으로 영상전압 검출 → OVGR 동작!"
        ),
        new Question(
            "eq-18", "수변전설비",
            "영상전류를 검출하여 지락계전기(GR/SGR)에 공급하는 변성기는?",
            new String[] { "ZCT (영상변류기)", "PT", "LA", "COS" },
            0,
            "ZCT(영상변류기)는 3상 전선 전체를 관통시켜 영상전류를 검출합니다."
        ),
        new Question(
            "eq-19", "부하율·수용률",
            "수용률, 부등률, 부하율 중 일반적으로 항상 1(100%) 이상인 값은?",
            new String[] { "수용률", "부하율", "부등률", "역률" },
            2,
            "부등률 = (각 최대수용전력 합) / (합성 최대수용전력) ≥ 1."
        ),
        new Question(
            "eq-20", "축전지",
            "연축전지(납축전지)와 알칼리 축전지의 셀당 공칭전압은 각각 얼마인가?",
            new String[] {
                "연축전지 1.2V, 알칼리 2.0V",
                "연축전지 2.0V, 알칼리 1.2V",
                "연축전지 1.5V, 알칼리 2.2V",
                "연축전지 2.2V, 알칼리 1.5V"
            },
            1,
            "연축전지 공칭전압 = 2.0V/cell, 알칼리 축전지 = 1.2V/cell."
        ),
        new Question(
            "eq-21", "축전지",
            "축전지의 '부동충전 방식'에 대한 올바른 설명은?",
            new String[] {
                "정전 시에만 충전기를 켜서 급속 충전하는 방식",
                "자기방전 보충 + 상용부하는 충전기, 일시적 대전류는 축전지가 부담",
                "매월 1회 높은 전압으로 셀 간 전압 차이를 보정하는 방식",
                "충전기와 부하를 완전히 분리하여 교대로 충전하는 방식"
            },
            1,
            "부동충전: 자기방전 보충 + 상용부하(충전기) + 순간 대전류(축전지)!"
        ),
        new Question(
            "eq-22", "시퀀스·PLC",
            "두 전자접촉기(MC1, MC2)가 동시에 투입되어 단락되는 것을 방지하는 회로는?",
            new String[] { "자기유지회로", "인터록(Interlock) 회로", "우선회로", "한시동작회로" },
            1,
            "인터록 회로: 상대방의 b접점을 직렬로 연결해 동시 투입 방지."
        ),
        new Question(
            "eq-23", "수변전설비",
            "진공차단기(VCB)에 대한 설명 중 옳지 않은 것은?",
            new String[] {
                "소형·경량이며 화재 위험이 적다",
                "접점 소모가 적어 보수 점검이 용이하다",
                "개폐 서지가 전혀 없어 서지흡수기(SA)가 불필요하다",
                "차단 시간이 짧고 소음이 적다"
            },
            2,
            "VCB는 전류 재단으로 개폐 서지가 발생하므로 몰드변압기 등에 SA(서지흡수기) 필수!"
        ),
        new Question(
            "eq-24", "KEC 규정",
            "KEC 접지시스템 중 전원측과 부하측 노출도전부의 접지극이 독립 설치된 방식은?",
            new String[] { "TN-S 계통", "TN-C 계통", "TT 계통", "TN-C-S 계통" },
            2,
            "TT 계통: 전원측 직접접지(T) + 부하측 독립 직접접지(T)."
        ),
        new Question(
            "eq-25", "전압강하",
            "3상 3선식 배전선로(선간전압 기준)의 간이 전압강하 e[V] 공식 계수는?",
            new String[] {
                "35.6 × L × I / (1000 × A)",
                "30.8 × L × I / (1000 × A)",
                "17.8 × L × I / (1000 × A)",
                "22.4 × L × I / (1000 × A)"
            },
            1,
            "단상2선 35.6 / 3상3선 30.8 / 단상3선·3상4선 17.8!"
        ),
        new Question(
            "eq-26", "변압기",
            "유입 변압기 내부 고장 시 발생 가스를 검출하여 동작하는 기계적 계전기는?",
            new String[] { "과전류계전기(OCR)", "부흐홀츠 계전기(96)", "지락계전기(GR)", "부족전압계전기(UVR)" },
            1,
            "부흐홀츠 계전기: 변압기 본체~콘서베이터 사이 연결관에 설치해 내부 가스 검출."
        )
    };

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(QUIZ_PREFS, Context.MODE_PRIVATE);
    }

    public static void recordMiss(Context ctx, String questionId) {
        SharedPreferences sp = prefs(ctx);
        int cur = sp.getInt("miss_" + questionId, 0);
        sp.edit().putInt("miss_" + questionId, Math.min(cur + 1, 10)).apply();
    }

    public static void recordCorrect(Context ctx, String questionId) {
        SharedPreferences sp = prefs(ctx);
        int cur = sp.getInt("miss_" + questionId, 0);
        if (cur > 0) {
            sp.edit().putInt("miss_" + questionId, cur - 1).apply();
        }
    }

    public static Question pickWeighted(Context ctx, Set<String> excludeIds) {
        SharedPreferences sp = prefs(ctx);
        List<Question> pool = new ArrayList<>();
        for (Question q : QUESTIONS) {
            if (excludeIds == null || !excludeIds.contains(q.id)) {
                pool.add(q);
            }
        }
        if (pool.isEmpty()) {
            for (Question q : QUESTIONS) pool.add(q);
        }

        int totalWeight = 0;
        int[] weights = new int[pool.size()];
        for (int i = 0; i < pool.size(); i++) {
            int misses = sp.getInt("miss_" + pool.get(i).id, 0);
            weights[i] = 1 + misses * 3;
            totalWeight += weights[i];
        }

        int r = RANDOM.nextInt(Math.max(1, totalWeight));
        for (int i = 0; i < pool.size(); i++) {
            r -= weights[i];
            if (r < 0) return pool.get(i);
        }
        return pool.get(0);
    }

    public static Question generateMathQuestion() {
        int a = 12 + RANDOM.nextInt(38);
        int b = 7 + RANDOM.nextInt(29);
        boolean mult = RANDOM.nextBoolean() && a < 20 && b < 13;
        int ans = mult ? (a * b) : (a + b);
        String qText = mult ? (a + " × " + b + " = ?") : (a + " + " + b + " = ?");

        int correctIdx = RANDOM.nextInt(4);
        String[] choices = new String[4];
        int[] offsets = new int[] { -10, -3, 3, 10, -2, 2, 7, -7 };
        int offPtr = 0;
        for (int i = 0; i < 4; i++) {
            if (i == correctIdx) {
                choices[i] = String.valueOf(ans);
            } else {
                int wrong = ans + offsets[offPtr++ % offsets.length];
                if (wrong == ans || wrong <= 0) wrong = ans + i + 4;
                choices[i] = String.valueOf(wrong);
            }
        }
        return new Question("math-" + a + "-" + b, "빠른 암산", qText, choices, correctIdx, qText.replace("?", String.valueOf(ans)));
    }
}
