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
import { DEFAULT_SETTINGS } from '../../store/useAppStore';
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
      age: 24,
      heightCm: 175,
      weightKg: 75,
      activityFactor: 1.375,
      goal: 'lose',
    });
    const gain = computeNutritionRecommendation({
      gender: 'male',
      age: 24,
      heightCm: 175,
      weightKg: 75,
      activityFactor: 1.375,
      goal: 'gain',
    });
    expect(lose.targetCalories).toBeLessThan(gain.targetCalories);
    expect(lose.proteinG).toBe(Math.round(75 * 1.8));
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
