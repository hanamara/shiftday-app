import type { WorkShift, Workplace } from '../types';

export interface ShiftPayDetail {
  shiftId: string;
  workplaceId: string;
  grossMinutes: number;
  netMinutes: number;
  netHours: number;
  nightMinutes: number;
  nightHours: number;
  overtimeMinutes: number;
  basePay: number;
  nightPay: number;
  overtimePay: number;
  totalShiftPay: number;
}

export interface WorkplaceMonthlySummary {
  workplace: Workplace;
  shiftCount: number;
  totalNetHours: number;
  totalNightHours: number;
  basePay: number;
  nightPay: number;
  overtimePay: number;
  weeklyHolidayPay: number;
  grossPay: number;
  taxAmount: number;
  netPay: number;
  taxRatePercent: number;
}

export interface MonthlyPayrollSummary {
  year: number;
  month: number; // 1-12
  confirmed: {
    grossPay: number;
    netPay: number;
    totalHours: number;
    shiftCount: number;
  };
  projected: {
    grossPay: number;
    netPay: number;
    totalHours: number;
    shiftCount: number;
    totalNightPay: number;
    totalWeeklyHolidayPay: number;
    totalOvertimePay: number;
    totalTax: number;
  };
  byWorkplace: WorkplaceMonthlySummary[];
}

/**
 * 근무 구간 내 22:00 ~ 06:00 야간 근무 분(minute) 정밀 계산
 * 자정을 넘기는 야간 알바(예: 22:00 ~ 익일 06:00)도 분 단위로 정확히 집계
 */
export function calculateNightMinutes(startAt: string, endAt: string): {
  grossMinutes: number;
  rawNightMinutes: number;
} {
  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  if (endMs <= startMs) return { grossMinutes: 0, rawNightMinutes: 0 };

  const grossMinutes = Math.round((endMs - startMs) / 60_000);
  let rawNightMinutes = 0;

  // Iterate minute-by-minute (a shift is typically <= 24h = 1440 iterations)
  const cursor = new Date(startMs);
  for (let i = 0; i < grossMinutes; i++) {
    const h = cursor.getHours();
    if (h >= 22 || h < 6) {
      rawNightMinutes++;
    }
    cursor.setTime(cursor.getTime() + 60_000);
  }

  return { grossMinutes, rawNightMinutes };
}

export function calculateShiftPay(shift: WorkShift, workplace: Workplace): ShiftPayDetail {
  if (shift.status === 'absent') {
    return {
      shiftId: shift.id,
      workplaceId: workplace.id,
      grossMinutes: 0,
      netMinutes: 0,
      netHours: 0,
      nightMinutes: 0,
      nightHours: 0,
      overtimeMinutes: 0,
      basePay: 0,
      nightPay: 0,
      overtimePay: 0,
      totalShiftPay: 0,
    };
  }

  const { grossMinutes, rawNightMinutes } = calculateNightMinutes(shift.startAt, shift.endAt);
  const safeBreak = Math.min(Math.max(0, shift.breakMinutes || 0), grossMinutes);
  const netMinutes = Math.max(0, grossMinutes - safeBreak);
  const netRatio = grossMinutes > 0 ? netMinutes / grossMinutes : 0;

  // Deduct break proportionally from night minutes
  const nightMinutes = Math.round(rawNightMinutes * netRatio);
  const overtimeMinutes = workplace.hasOvertimeAllowance ? Math.max(0, netMinutes - 8 * 60) : 0;

  const netHours = netMinutes / 60;
  const nightHours = nightMinutes / 60;
  const overtimeHours = overtimeMinutes / 60;

  const basePay = Math.round(netHours * workplace.hourlyWage);
  const nightPay = workplace.hasNightAllowance
    ? Math.round(nightHours * workplace.hourlyWage * 0.5)
    : 0;
  const overtimePay = workplace.hasOvertimeAllowance
    ? Math.round(overtimeHours * workplace.hourlyWage * 0.5)
    : 0;

  return {
    shiftId: shift.id,
    workplaceId: workplace.id,
    grossMinutes,
    netMinutes,
    netHours,
    nightMinutes,
    nightHours,
    overtimeMinutes,
    basePay,
    nightPay,
    overtimePay,
    totalShiftPay: basePay + nightPay + overtimePay,
  };
}

/**
 * ISO 주차 키 (월요일 시작 기준 YYYY-MM-DD of Monday)
 */
function getMondayWeekKey(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function getTaxRatePercent(workplace: Workplace): number {
  if (workplace.taxType === 'none') return 0;
  if (workplace.taxType === 'freelancer_3_3') return 3.3;
  return workplace.customTaxRate ?? 9.4;
}

function summarizeWorkplaceShifts(
  workplace: Workplace,
  shiftsInMonth: WorkShift[]
): WorkplaceMonthlySummary {
  let basePay = 0;
  let nightPay = 0;
  let overtimePay = 0;
  let totalNetMinutes = 0;
  let totalNightMinutes = 0;
  let activeShiftCount = 0;

  // Group by week (Monday~Sunday) for weekly holiday pay calculation
  const weekBuckets = new Map<string, { netMinutes: number; hasAbsent: boolean }>();

  for (const shift of shiftsInMonth) {
    const weekKey = getMondayWeekKey(new Date(shift.startAt));
    const bucket = weekBuckets.get(weekKey) ?? { netMinutes: 0, hasAbsent: false };

    if (shift.status === 'absent') {
      bucket.hasAbsent = true;
      weekBuckets.set(weekKey, bucket);
      continue;
    }

    const detail = calculateShiftPay(shift, workplace);
    activeShiftCount++;
    basePay += detail.basePay;
    nightPay += detail.nightPay;
    overtimePay += detail.overtimePay;
    totalNetMinutes += detail.netMinutes;
    totalNightMinutes += detail.nightMinutes;

    bucket.netMinutes += detail.netMinutes;
    weekBuckets.set(weekKey, bucket);
  }

  let weeklyHolidayPay = 0;
  if (workplace.hasWeeklyHolidayPay) {
    for (const bucket of weekBuckets.values()) {
      const weeklyHours = bucket.netMinutes / 60;
      if (!bucket.hasAbsent && weeklyHours >= 15) {
        const cappedHours = Math.min(weeklyHours, 40);
        const holidayHours = (cappedHours / 40) * 8;
        weeklyHolidayPay += Math.round(holidayHours * workplace.hourlyWage);
      }
    }
  }

  const grossPay = basePay + nightPay + overtimePay + weeklyHolidayPay;
  const taxRatePercent = getTaxRatePercent(workplace);
  const taxAmount = Math.round(grossPay * (taxRatePercent / 100));
  const netPay = grossPay - taxAmount;

  return {
    workplace,
    shiftCount: activeShiftCount,
    totalNetHours: Math.round((totalNetMinutes / 60) * 100) / 100,
    totalNightHours: Math.round((totalNightMinutes / 60) * 100) / 100,
    basePay,
    nightPay,
    overtimePay,
    weeklyHolidayPay,
    grossPay,
    taxAmount,
    netPay,
    taxRatePercent,
  };
}

export function calculateMonthlyPayroll(
  shifts: WorkShift[],
  workplaces: Workplace[],
  year: number,
  month: number, // 1~12
  now: Date = new Date()
): MonthlyPayrollSummary {
  const monthShifts = shifts.filter((s) => {
    const start = new Date(s.startAt);
    return start.getFullYear() === year && start.getMonth() + 1 === month;
  });

  const nowMs = now.getTime();
  const confirmedShifts = monthShifts.filter(
    (s) => s.status === 'completed' || (s.status === 'scheduled' && new Date(s.endAt).getTime() <= nowMs)
  );

  const byWorkplace = workplaces.map((wp) =>
    summarizeWorkplaceShifts(
      wp,
      monthShifts.filter((s) => s.workplaceId === wp.id)
    )
  );

  const confirmedByWp = workplaces.map((wp) =>
    summarizeWorkplaceShifts(
      wp,
      confirmedShifts.filter((s) => s.workplaceId === wp.id)
    )
  );

  const projected = byWorkplace.reduce(
    (acc, item) => ({
      grossPay: acc.grossPay + item.grossPay,
      netPay: acc.netPay + item.netPay,
      totalHours: Math.round((acc.totalHours + item.totalNetHours) * 100) / 100,
      shiftCount: acc.shiftCount + item.shiftCount,
      totalNightPay: acc.totalNightPay + item.nightPay,
      totalWeeklyHolidayPay: acc.totalWeeklyHolidayPay + item.weeklyHolidayPay,
      totalOvertimePay: acc.totalOvertimePay + item.overtimePay,
      totalTax: acc.totalTax + item.taxAmount,
    }),
    {
      grossPay: 0,
      netPay: 0,
      totalHours: 0,
      shiftCount: 0,
      totalNightPay: 0,
      totalWeeklyHolidayPay: 0,
      totalOvertimePay: 0,
      totalTax: 0,
    }
  );

  const confirmed = confirmedByWp.reduce(
    (acc, item) => ({
      grossPay: acc.grossPay + item.grossPay,
      netPay: acc.netPay + item.netPay,
      totalHours: Math.round((acc.totalHours + item.totalNetHours) * 100) / 100,
      shiftCount: acc.shiftCount + item.shiftCount,
    }),
    { grossPay: 0, netPay: 0, totalHours: 0, shiftCount: 0 }
  );

  return {
    year,
    month,
    confirmed,
    projected,
    byWorkplace,
  };
}

export function formatKRW(amount: number): string {
  return `${Math.round(amount).toLocaleString('ko-KR')}원`;
}
