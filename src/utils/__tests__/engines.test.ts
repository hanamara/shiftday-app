import { describe, expect, it } from 'vitest';
import {
  calculateMonthlyPayroll,
  calculateNightMinutes,
  calculateShiftPay,
} from '../payroll';
import {
  buildMealSchedule,
  computeNextShiftSleepAdvice,
  computeRhythmSnapshot,
  computeSleepCycleOptions,
} from '../rhythm';
import { DEFAULT_SETTINGS } from '../../store/useAppStore';
import type { DayCycle, WorkShift, Workplace } from '../../types';

describe('Dynamic Day & Sleep Rhythm Engine', () => {
  it('computes recommended sleep and biological clock from arbitrary wake-up time (e.g., 16:00)', () => {
    const wake = new Date(2027, 0, 2, 16, 0, 0);
    const now = new Date(2027, 0, 2, 22, 30, 0); // 6h 30m after waking
    const cycle: DayCycle = {
      id: 'c1',
      wakeUpAt: wake.toISOString(),
      targetSleepHours: 7.5,
    };

    const snap = computeRhythmSnapshot(cycle, DEFAULT_SETTINGS, now);
    expect(snap.awakeMinutes).toBe(390);
    expect(snap.bioClockText).toBe('13:30'); // 07:00 + 6h30m
    // 16:00 + (24 - 7.5 = 16.5h) = next day 08:30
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
      hasNightAllowance: true,
      hasWeeklyHolidayPay: true,
      hasOvertimeAllowance: false,
      taxType: 'none',
      payDay: 10,
      prepMinutes: 60,
      defaultBreakMinutes: 60,
    };
    // Shift 21:00 ~ 05:00 overlaps lunch (16:00 + 5.5h = 21:30) and dinner (02:30)
    const shift: WorkShift = {
      id: 's1',
      workplaceId: 'wp1',
      startAt: new Date(2027, 0, 2, 21, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 5, 0, 0).toISOString(),
      breakMinutes: 60,
      status: 'scheduled',
    };

    const meals = buildMealSchedule(cycle, DEFAULT_SETTINGS, [shift], [wp]);
    expect(meals[0].conflictShiftId).toBeUndefined(); // 17:00 breakfast ok
    expect(meals[1].conflictShiftId).toBe('s1'); // 21:30 lunch overlaps
    expect(meals[2].conflictShiftId).toBe('s1'); // 02:30 dinner overlaps
  });

  it('computes 90-minute sleep cycles including 15-minute fall-asleep buffer', () => {
    const start = new Date(2027, 0, 2, 2, 0, 0);
    const opts = computeSleepCycleOptions(start, 15);
    expect(opts).toHaveLength(4);
    const fiveCycles = opts.find((o) => o.cycles === 5)!;
    const wake = new Date(fiveCycles.wakeAt);
    expect(wake.getHours()).toBe(9);
    expect(wake.getMinutes()).toBe(45); // 02:00 + 15m + 7h30m = 09:45
  });

  it('computes reverse sleep deadline for upcoming shift', () => {
    const wp: Workplace = {
      id: 'wp1',
      name: '야간 편의점',
      color: '#6366f1',
      hourlyWage: 10320,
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
    // Wake at 21:00 (22:00 - 60m), Bed at 21:00 - 7.5h - 15m = 13:15
    const wake = new Date(advice!.recommendedWakeAt);
    const bed = new Date(advice!.recommendedBedAt);
    expect(wake.getHours()).toBe(21);
    expect(bed.getHours()).toBe(13);
    expect(bed.getMinutes()).toBe(15);
    expect(advice!.urgency).toBe('soon'); // 75 min until bed
  });
});

describe('Part-time Payroll Engine (Night, Weekly Holiday, Tax)', () => {
  const nightWp: Workplace = {
    id: 'wp-night',
    name: '야간 편의점',
    color: '#6366f1',
    hourlyWage: 10000,
    hasNightAllowance: true,
    hasWeeklyHolidayPay: true,
    hasOvertimeAllowance: false,
    taxType: 'freelancer_3_3',
    payDay: 10,
    prepMinutes: 50,
    defaultBreakMinutes: 60,
  };

  it('accurately counts night minutes across midnight (22:00 ~ 06:00)', () => {
    const start = new Date(2027, 0, 2, 22, 0, 0).toISOString();
    const end = new Date(2027, 0, 3, 6, 0, 0).toISOString();
    const res = calculateNightMinutes(start, end);
    expect(res.grossMinutes).toBe(480);
    expect(res.rawNightMinutes).toBe(480);
  });

  it('calculates base pay and night allowance with break deduction', () => {
    const shift: WorkShift = {
      id: 'sh1',
      workplaceId: nightWp.id,
      startAt: new Date(2027, 0, 2, 22, 0, 0).toISOString(),
      endAt: new Date(2027, 0, 3, 6, 0, 0).toISOString(),
      breakMinutes: 60, // 7 net hours, all night
      status: 'completed',
    };
    const detail = calculateShiftPay(shift, nightWp);
    expect(detail.netHours).toBe(7);
    expect(detail.basePay).toBe(70000);
    expect(detail.nightPay).toBe(35000); // 7h * 10000 * 0.5
    expect(detail.totalShiftPay).toBe(105000);
  });

  it('calculates weekly holiday pay (>= 15h/week without absence) and 3.3% tax', () => {
    // 3 shifts in same Mon-Sun week (Jan 4, 6, 8, 2027) -> 7h * 3 = 21h
    const shifts: WorkShift[] = [4, 6, 8].map((day, i) => ({
      id: `sh-${i}`,
      workplaceId: nightWp.id,
      startAt: new Date(2027, 0, day, 22, 0, 0).toISOString(),
      endAt: new Date(2027, 0, day + 1, 6, 0, 0).toISOString(),
      breakMinutes: 60,
      status: 'completed',
    }));

    const summary = calculateMonthlyPayroll(shifts, [nightWp], 2027, 1, new Date(2027, 0, 20));
    const wpSummary = summary.byWorkplace[0];

    expect(wpSummary.totalNetHours).toBe(21);
    expect(wpSummary.basePay).toBe(210000);
    expect(wpSummary.nightPay).toBe(105000);
    // Weekly holiday pay = (21 / 40) * 8 * 10000 = 42000
    expect(wpSummary.weeklyHolidayPay).toBe(42000);
    expect(wpSummary.grossPay).toBe(357000);
    expect(wpSummary.taxAmount).toBe(Math.round(357000 * 0.033));
    expect(wpSummary.netPay).toBe(357000 - Math.round(357000 * 0.033));
  });

  it('forfeits weekly holiday pay if there is an absence in that week', () => {
    const shifts: WorkShift[] = [
      {
        id: 'sh-1',
        workplaceId: nightWp.id,
        startAt: new Date(2027, 0, 4, 10, 0, 0).toISOString(),
        endAt: new Date(2027, 0, 4, 18, 0, 0).toISOString(),
        breakMinutes: 0,
        status: 'completed',
      },
      {
        id: 'sh-2',
        workplaceId: nightWp.id,
        startAt: new Date(2027, 0, 6, 10, 0, 0).toISOString(),
        endAt: new Date(2027, 0, 6, 18, 0, 0).toISOString(),
        breakMinutes: 0,
        status: 'completed',
      },
      {
        id: 'sh-3',
        workplaceId: nightWp.id,
        startAt: new Date(2027, 0, 8, 10, 0, 0).toISOString(),
        endAt: new Date(2027, 0, 8, 18, 0, 0).toISOString(),
        breakMinutes: 0,
        status: 'absent',
      },
    ];
    const summary = calculateMonthlyPayroll(shifts, [nightWp], 2027, 1, new Date(2027, 0, 20));
    expect(summary.byWorkplace[0].weeklyHolidayPay).toBe(0);
  });
});
