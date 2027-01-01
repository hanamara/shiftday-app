import { describe, expect, it } from 'vitest';
import {
  calculateMonthlyPayroll,
  calculateNightMinutes,
  calculateShiftPay,
  calculateTaxBreakdown,
  DEFAULT_INSURANCE_OPTIONS,
  expandShiftsForMonth,
} from '../payroll';
import {
  buildMealSchedule,
  computeNextShiftSleepAdvice,
  computeNutritionRecommendation,
  computeRhythmSnapshot,
  computeSleepCycleOptions,
} from '../rhythm';
import { createSampleState, DEFAULT_SETTINGS, normalizeParsedState } from '../../store/useAppStore';
import { generateTrianglePuzzle } from '../../data/trianglePuzzle';
import { parseKoreanNutritionLabel } from '../nutritionParser';
import { parseSharedScheduleText } from '../scheduleImportParser';
import { convertRawCalendarEvents } from '../googleCalendarSync';
import {
  computeAdaptiveBodyFeedback,
  computeDynamicCalorieBudget,
  computeHydrationGoalMl,
  computeRhrRecoveryAdvice,
  computeSleepQualityAndDebt,
  normalizeHealthSnapshot,
} from '../healthConnect';
import { selectActiveFlashLiteModels } from '../aiNutrition';
import { searchLocalFoods } from '../foodApi';
import type { DayCycle, RecurringShiftRule, WorkShift, Workplace } from '../../types';

describe('Dynamic Day & Sleep Rhythm Engine', () => {
  it('computes recommended sleep and biological clock from arbitrary wake-up time (16:00)', () => {
    const wake = new Date(2027, 0, 2, 16, 0, 0);
    const now = new Date(2027, 0, 2, 22, 30, 0);
    const cycle: DayCycle = {
      id: 'c1',
      wakeUpAt: wake.toISOString(),
      targetSleepHours: 7.5,
    };

    const snap = computeRhythmSnapshot(cycle, DEFAULT_SETTINGS, now);
    expect(snap.awakeMinutes).toBe(390);
    expect(snap.bioClockText).toBe('13:30');
    const recSleep = new Date(snap.recommendedSleepAt);
    expect(recSleep.getDate()).toBe(3);
    expect(recSleep.getHours()).toBe(8);
    expect(recSleep.getMinutes()).toBe(30);
  });

  it('detects meal conflict with night shift and suggests earlier eating', () => {
    const wake = new Date(2027, 0, 2, 16, 0, 0);
    const cycle: DayCycle = { id: 'c1', wakeUpAt: wake.toISOString(), targetSleepHours: 7.5 };
    const wp: Workplace = {
      id: 'wp1',
      name: '야간 편의점',
      color: '#6366f1',
      hourlyWage: 10320,
      employeeScale: 'over5',
      hasNightAllowance: true,
      hasWeeklyHolidayPay: true,
      hasOvertimeAllowance: false,
      taxType: 'none',
      payDay: 10,
      prepMinutes: 60,
      defaultBreakMinutes: 60,
    };
    const shift: WorkShift = {
      id: 's1',
      workplaceId: 'wp1',
      startAt: new Date(2027, 0, 2, 21, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 5, 0, 0).toISOString(),
      breakMinutes: 60,
      status: 'scheduled',
    };

    const meals = buildMealSchedule(cycle, DEFAULT_SETTINGS, [shift], [wp]);
    expect(meals[0].conflictShiftId).toBeUndefined();
    expect(meals[1].conflictShiftId).toBe('s1');
    expect(meals[2].conflictShiftId).toBe('s1');
  });

  it('computes 90-minute sleep cycles including 15-minute fall-asleep buffer', () => {
    const start = new Date(2027, 0, 2, 2, 0, 0);
    const opts = computeSleepCycleOptions(start, 15);
    expect(opts).toHaveLength(4);
    const fiveCycles = opts.find((o) => o.cycles === 5)!;
    const wake = new Date(fiveCycles.wakeAt);
    expect(wake.getHours()).toBe(9);
    expect(wake.getMinutes()).toBe(45);
  });

  it('computes reverse sleep deadline for upcoming shift', () => {
    const wp: Workplace = {
      id: 'wp1',
      name: '야간 편의점',
      color: '#6366f1',
      hourlyWage: 10320,
      employeeScale: 'over5',
      hasNightAllowance: true,
      hasWeeklyHolidayPay: true,
      hasOvertimeAllowance: false,
      taxType: 'none',
      payDay: 10,
      prepMinutes: 60,
      defaultBreakMinutes: 60,
    };
    const shift: WorkShift = {
      id: 's1',
      workplaceId: 'wp1',
      startAt: new Date(2027, 0, 2, 22, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 6, 0, 0).toISOString(),
      breakMinutes: 60,
      status: 'scheduled',
    };
    const now = new Date(2027, 0, 2, 12, 0, 0);
    const advice = computeNextShiftSleepAdvice([shift], [wp], DEFAULT_SETTINGS, now);
    expect(advice).not.toBeNull();
    const wake = new Date(advice!.recommendedWakeAt);
    const bed = new Date(advice!.recommendedBedAt);
    expect(wake.getHours()).toBe(21);
    expect(bed.getHours()).toBe(13);
    expect(bed.getMinutes()).toBe(15);
    expect(advice!.urgency).toBe('soon');
  });

  it('computes personalized nutrition goals by gender, age, weight, and goal', () => {
    const lose = computeNutritionRecommendation({
      gender: 'male',
      age: 27,
      heightCm: 173,
      weightKg: 89,
      activityFactor: 1.375,
      goal: 'lose',
    });
    const gain = computeNutritionRecommendation({
      gender: 'male',
      age: 27,
      heightCm: 173,
      weightKg: 89,
      activityFactor: 1.375,
      goal: 'gain',
    });
    expect(lose.bmr).toBe(1841);
    expect(lose.targetCalories).toBeLessThan(gain.targetCalories);
    expect(lose.calorieReason.length).toBeGreaterThan(20);
    expect(lose.macroReason.length).toBeGreaterThan(20);
    expect(lose.carbsPct + lose.proteinPct + lose.fatPct).toBe(100);
  });
});

describe('Triangle Count Puzzle & Korean Nutrition Label Parser', () => {
  it('generates mathematically valid triangle puzzles for easy/medium/hard with 4 distinct confusing cards', () => {
    const easy = generateTrianglePuzzle('easy');
    const medium = generateTrianglePuzzle('medium');
    const hard = generateTrianglePuzzle('hard');

    expect(easy.answer).toBeGreaterThanOrEqual(5);
    expect(easy.answer).toBeLessThanOrEqual(10);
    expect(medium.answer).toBeGreaterThanOrEqual(12);
    expect(medium.answer).toBeLessThanOrEqual(22);
    expect(hard.answer).toBeGreaterThanOrEqual(24);

    for (const p of [easy, medium, hard]) {
      expect(p.choices).toHaveLength(4);
      expect(new Set(p.choices).size).toBe(4);
      expect(p.choices).toContain(p.answer);
    }
  });

  it('parses Korean nutrition label OCR text without calling any AI API', () => {
    const sampleOcr = `영양정보
총 내용량 120 g
245 kcal
나트륨 450mg 23%
탄수화물 32g 10%
당류 8g 8%
지방 9g 17%
포화지방 3.5g 23%
단백질 11g 20%`;

    const parsed = parseKoreanNutritionLabel(sampleOcr, '편의점 닭가슴살 김밥');
    expect(parsed.matchedFields).toBe(6);
    expect(parsed.food.servingSize).toBe(120);
    expect(parsed.food.calories).toBe(245);
    expect(parsed.food.carbs).toBe(32);
    expect(parsed.food.sugar).toBe(8);
    expect(parsed.food.fat).toBe(9);
    expect(parsed.food.protein).toBe(11);
    expect(parsed.food.sodium).toBe(450);

    // Regression: trailing digit '9' at line end must NOT be corrupted to 'g'
    const nineOcr = '열량 299\n단백질 19\n탄수화물 39';
    const parsedNine = parseKoreanNutritionLabel(nineOcr);
    expect(parsedNine.food.calories).toBe(299);
    expect(parsedNine.food.protein).toBe(19);
    expect(parsedNine.food.carbs).toBe(39);
  });

  it('detects sleep-window clash danger and computes bio-rhythm days until next shift', () => {
    const wp: Workplace = {
      id: 'wp1',
      name: '야간 편의점',
      color: '#6366f1',
      hourlyWage: 10320,
      employeeScale: 'over5',
      hasNightAllowance: true,
      hasWeeklyHolidayPay: true,
      hasOvertimeAllowance: false,
      taxType: 'none',
      payDay: 10,
      prepMinutes: 60,
      defaultBreakMinutes: 60,
    };
    // Woke up at 18:00 -> recommended sleep is next day 10:30 ~ 18:00
    const cycle: DayCycle = {
      id: 'c-bio',
      wakeUpAt: new Date(2027, 0, 2, 18, 0, 0).toISOString(),
      targetSleepHours: 7.5,
    };
    // Shift starts next day 14:00 (prep at 13:00) -> directly clashes with 10:30~18:00 sleep window!
    const clashingShift: WorkShift = {
      id: 's-clash',
      workplaceId: 'wp1',
      startAt: new Date(2027, 0, 3, 14, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 20, 0, 0).toISOString(),
      breakMinutes: 30,
      status: 'scheduled',
    };
    const advice = computeNextShiftSleepAdvice(
      [clashingShift],
      [wp],
      DEFAULT_SETTINGS,
      new Date(2027, 0, 2, 22, 0, 0),
      cycle
    );
    expect(advice).not.toBeNull();
    expect(advice!.sleepOverlapDanger).toBe(true);
    expect(advice!.sleepOverlapMinutes).toBeGreaterThan(60);
    expect(advice!.urgency).toBe('urgent');
  });

  it('parses Gemini shared Korean schedule text and shiftday:// deep link without API calls', () => {
    const now = new Date(2027, 0, 2, 10, 0, 0);
    const shared = `- 내일 오후 3시 치과 예약\n- 2027-01-08 19:30 친구 저녁 약속`;
    const parsed = parseSharedScheduleText(shared, now);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].title).toContain('치과');
    expect(new Date(parsed[0].startAt).getDate()).toBe(3);
    expect(new Date(parsed[0].startAt).getHours()).toBe(15);
    expect(parsed[1].title).toContain('친구');
    expect(new Date(parsed[1].startAt).getDate()).toBe(8);
    expect(new Date(parsed[1].startAt).getHours()).toBe(19);
    expect(new Date(parsed[1].startAt).getMinutes()).toBe(30);

    const dl = parseSharedScheduleText(
      'shiftday://add-event?title=%EC%B9%98%EA%B3%BC&start=2027-01-05T15:00&prep=40',
      now
    );
    expect(dl).toHaveLength(1);
    expect(dl[0].title).toBe('치과');
    expect(dl[0].prepMinutes).toBe(40);
  });
});

describe('2027 Part-time Payroll & Recurring Shift Engine', () => {
  const over5Wp: Workplace = {
    id: 'wp-night',
    name: '야간 편의점 (5인 이상)',
    color: '#6366f1',
    hourlyWage: 10000,
    employeeScale: 'over5',
    hasNightAllowance: true,
    hasWeeklyHolidayPay: true,
    hasOvertimeAllowance: false,
    taxType: 'freelancer_3_3',
    payDay: 10,
    prepMinutes: 50,
    defaultBreakMinutes: 60,
  };

  const under5Wp: Workplace = {
    ...over5Wp,
    id: 'wp-under5',
    name: '작은 카페 (5인 미만)',
    employeeScale: 'under5',
    hasNightAllowance: true, // even if true, under5 must NOT pay night allowance!
    taxType: 'insurance_4',
    insuranceOptions: { ...DEFAULT_INSURANCE_OPTIONS },
  };

  it('accurately counts night minutes across midnight (22:00 ~ 06:00)', () => {
    const start = new Date(2027, 0, 2, 22, 0, 0).toISOString();
    const end = new Date(2027, 0, 3, 6, 0, 0).toISOString();
    const res = calculateNightMinutes(start, end);
    expect(res.grossMinutes).toBe(480);
    expect(res.rawNightMinutes).toBe(480);
  });

  it('does NOT pay night allowance for under-5 workplace, but DOES for 5+ workplace', () => {
    const shift: WorkShift = {
      id: 'sh1',
      workplaceId: over5Wp.id,
      startAt: new Date(2027, 0, 2, 22, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 6, 0, 0).toISOString(),
      breakMinutes: 60,
      status: 'completed',
    };
    const over5Pay = calculateShiftPay(shift, over5Wp);
    const under5Pay = calculateShiftPay(shift, under5Wp);
    expect(over5Pay.nightPay).toBe(35000);
    expect(under5Pay.nightPay).toBe(0);
    expect(under5Pay.basePay).toBe(70000);
  });

  it('calculates 2027 4-insurance breakdown accurately (5.0% / 3.595% / 13.9% / 1.0%)', () => {
    const tb = calculateTaxBreakdown(1_000_000, under5Wp);
    expect(tb.nationalPension).toBe(50_000); // 5.0%
    expect(tb.healthInsurance).toBe(35_950); // 3.595%
    expect(tb.longTermCare).toBe(4_990); // floor10(35950 * 0.139 = 4997.05) -> 4990
    expect(tb.employmentInsurance).toBe(10_000); // 1.0%
    expect(tb.incomeTax).toBe(0); // <= 1,060,000
    expect(tb.totalTax).toBe(100_940);
  });

  it('expands recurring shift rules automatically every month until resignation date', () => {
    const rule: RecurringShiftRule = {
      id: 'rule-1',
      workplaceId: over5Wp.id,
      weekdays: [1, 3, 5], // Mon, Wed, Fri
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 60,
      effectiveFrom: '2027-01-01',
      active: true,
    };

    // Feb 2027 has 4 Mondays, 4 Wednesdays, 4 Fridays = 12 shifts automatically!
    const febShifts = expandShiftsForMonth(2027, 2, [], [rule], [over5Wp]);
    expect(febShifts).toHaveLength(12);

    // If workplace endedAt is 2027-02-10, shifts after Feb 10 stop!
    const endedWp: Workplace = { ...over5Wp, endedAt: '2027-02-10' };
    const febEnded = expandShiftsForMonth(2027, 2, [], [rule], [endedWp]);
    expect(febEnded.length).toBeLessThan(12);
    expect(febEnded.every((s) => s.ruleDateKey! <= '2027-02-10')).toBe(true);
  });

  it('calculates monthly payroll from recurring rules including weekly holiday pay', () => {
    const rule: RecurringShiftRule = {
      id: 'rule-1',
      workplaceId: over5Wp.id,
      weekdays: [1, 3, 5], // 7h x 3 = 21h/week -> qualifies for weekly holiday pay!
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 60,
      effectiveFrom: '2027-02-01',
      active: true,
    };

    const summary = calculateMonthlyPayroll([], [over5Wp], 2027, 2, new Date(2027, 1, 15), [rule]);
    expect(summary.projected.shiftCount).toBe(12);
    expect(summary.projected.totalHours).toBe(84);
    expect(summary.projected.totalWeeklyHolidayPay).toBeGreaterThan(0);
    expect(summary.projected.totalNightPay).toBe(84 * 10000 * 0.5);
  });
});

describe('v2.4 Persistence Migration & Google Calendar Auto-Sync', () => {
  it('distinguishes untouched sample state from user-modified v2.3 data without meta', () => {
    const sample = createSampleState(new Date(2027, 0, 2, 12, 0, 0));
    const { meta: _ignored, ...legacySample } = sample;
    const normSample = normalizeParsedState(legacySample, 1);
    expect(normSample.meta?.isSample).toBe(true);

    // User logged their own breakfast on v2.3 -> must NOT be treated as sample!
    const userState = {
      ...legacySample,
      mealLogs: [
        ...legacySample.mealLogs,
        {
          id: 'meal-user-1',
          dayCycleId: 'cycle-active',
          slot: 'breakfast' as const,
          eatenAt: new Date(2027, 0, 2, 8, 30, 0).toISOString(),
          foodName: '계란후라이 2개',
          servingLabel: '120g',
          servings: 1,
          calories: 210,
          carbs: 2,
          protein: 14,
          fat: 16,
          source: 'builtin' as const,
        },
      ],
    };
    const normUser = normalizeParsedState(userState, 12345);
    expect(normUser.meta?.isSample).toBe(false);
    expect(normUser.mealLogs).toHaveLength(3);
    expect(normUser.settings.calendarSync?.enabled).toBe(false);
  });

  it('converts Google Calendar timed & all-day events accurately without UTC date shift', () => {
    const timedStart = new Date(2027, 0, 5, 15, 0, 0).getTime();
    const timedEnd = new Date(2027, 0, 5, 16, 0, 0).getTime();
    const allDayUtcMidnight = Date.UTC(2027, 0, 10, 0, 0, 0);

    const converted = convertRawCalendarEvents([
      {
        externalId: 'gcal:101:1',
        eventId: '101',
        calendarId: '1',
        calendarName: '내 구글 캘린더',
        title: '치과 예약',
        startMs: timedStart,
        endMs: timedEnd,
        allDay: false,
        description: '정기 검진',
        location: '강남역 치과',
      },
      {
        externalId: 'gcal:102:2',
        eventId: '102',
        calendarId: '1',
        calendarName: '내 구글 캘린더',
        title: '전기기사 시험 접수',
        startMs: allDayUtcMidnight,
        endMs: allDayUtcMidnight + 86400000,
        allDay: true,
        description: '',
        location: '',
      },
    ]);

    expect(converted).toHaveLength(2);
    expect(converted[0].externalSource).toBe('google_calendar');
    expect(converted[0].title).toBe('치과 예약');
    expect(converted[0].memo).toContain('강남역 치과');
    expect(new Date(converted[0].startAt).getHours()).toBe(15);

    const allDayLocal = new Date(converted[1].startAt);
    expect(allDayLocal.getFullYear()).toBe(2027);
    expect(allDayLocal.getMonth()).toBe(0);
    expect(allDayLocal.getDate()).toBe(10);
    expect(converted[1].category).toBe('study');
  });

  it('normalizes Atflee/Samsung Health body composition and computes Katch-McArdle BMR', () => {
    const snap = normalizeHealthSnapshot({
      weightKg: 89.2,
      weightAtMs: Date.now(),
      sourceApp: 'com.sec.android.app.shealth',
      bodyFatPercent: 25.0,
      bmrKcal: 1810,
      history: [{ weightKg: 89.2, measuredAtMs: Date.now(), sourceApp: 'com.sec.android.app.shealth' }],
    });
    expect(snap.weightKg).toBe(89.2);
    expect(snap.bodyFatPercent).toBe(25.0);
    expect(snap.leanBodyMassKg).toBe(66.9); // 89.2 * 0.75 = 66.9
    expect(snap.sourceAppLabel).toContain('삼성 헬스');
    expect(snap.history).toHaveLength(1);

    const rec = computeNutritionRecommendation({
      gender: 'male',
      age: 27,
      heightCm: 173,
      weightKg: 89.2,
      bodyFatPercent: 25.0,
      useKatchMcArdle: true,
      activityFactor: 1.375,
      goal: 'lose',
    });
    expect(rec.bmrFormula).toContain('Katch-McArdle');
    expect(rec.leanBodyMassKg).toBe(66.9);
    // 370 + 21.6 * 66.9 = 1815.04 -> 1815
    expect(rec.bmr).toBe(1815);
  });

  it('strictly selects only active flash-lite models and excludes flash/pro/retired 2.0', () => {
    const picked = selectActiveFlashLiteModels([
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.0-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-lite-tts', supportedGenerationMethods: ['generateContent'] },
    ]);
    expect(picked).toEqual([
      'gemini-flash-lite-latest',
      'gemini-3.5-flash-lite',
      'gemini-2.5-flash-lite',
    ]);
  });

  it('computes Phase 1-3 Galaxy Fit & Samsung Health analytics accurately', () => {
    // Phase 1: Dynamic calorie budget from steps/active burn
    const dyn = computeDynamicCalorieBudget(2000, 12000, 520, true);
    expect(dyn.activityBonusKcal).toBeGreaterThan(150);
    expect(dyn.effectiveGoalKcal).toBe(2000 + dyn.activityBonusKcal);

    // Phase 1: Adaptive body feedback (fat loss while keeping lean mass)
    const nowMs = Date.now();
    const fb = computeAdaptiveBodyFeedback(
      [
        { weightKg: 90.0, measuredAt: new Date(nowMs - 10 * 86400000).toISOString() },
        { weightKg: 89.0, measuredAt: new Date(nowMs).toISOString() },
      ],
      [
        { bodyFatPercent: 28.0, measuredAt: new Date(nowMs - 10 * 86400000).toISOString() },
        { bodyFatPercent: 27.2, measuredAt: new Date(nowMs).toISOString() },
      ],
      [],
      [],
      'lose'
    );
    expect(fb.hasEnoughData).toBe(true);
    expect(fb.weightDeltaKg).toBe(-1.0);
    expect(fb.fatMassDeltaKg).toBeLessThan(0);
    expect(fb.status).toBe('ideal');

    // Phase 2: Galaxy Fit sleep stages, debt, and 1-tap T0 wake suggestion
    const wakeMs = nowMs - 30 * 60_000; // woke 30 min ago
    const sleepRes = computeSleepQualityAndDebt(
      [
        {
          id: 's1',
          startAt: new Date(wakeMs - 360 * 60_000).toISOString(),
          endAt: new Date(wakeMs).toISOString(),
          durationMin: 360,
          deepMin: 75,
          remMin: 80,
          lightMin: 185,
          awakeMin: 20,
        },
      ],
      7.5,
      new Date(nowMs - 20 * 3600_000).toISOString()
    );
    expect(sleepRes.suggestedWakeSession?.id).toBe('s1');
    expect(sleepRes.weeklyDebtMinutes).toBeGreaterThan(60);
    expect(sleepRes.deepPct).toBeGreaterThan(15);

    // Phase 2: RHR fatigue alert
    const rhr = computeRhrRecoveryAdvice(68, 61);
    expect(rhr?.status).toBe('fatigue');
    expect(rhr?.deltaBpm).toBe(7);

    // Phase 3: Hydration goal & offline Samsung Health food reuse
    expect(computeHydrationGoalMl(89.3)).toBe(2950);
    const localHits = searchLocalFoods('바나나맛우유', [], []);
    expect(localHits.length).toBeGreaterThan(0);
    const shHits = searchLocalFoods('내맞춤샐러드', [], [
      {
        id: 'sh-1',
        name: '내맞춤샐러드',
        servingSize: 1,
        servingUnit: '회분',
        calories: 320,
        carbs: 20,
        protein: 28,
        fat: 12,
        source: 'samsung_health',
      },
    ]);
    expect(shHits[0]?.source).toBe('samsung_health');
  });
});
