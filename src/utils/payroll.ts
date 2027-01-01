import type {
  InsuranceOptions,
  RecurringShiftRule,
  WorkShift,
  Workplace,
} from '../types';
import { toLocalDateKey } from './rhythm';

export const DEFAULT_INSURANCE_OPTIONS: InsuranceOptions = {
  includeNationalPension: true,
  includeHealth: true,
  includeEmployment: true,
  includeIncomeTax: true,
};

// 2027년 한국 4대보험 근로자 본인 부담률
export const RATES_2027 = {
  nationalPension: 0.05, // 5.0% (총 10.0% 중 절반)
  healthInsurance: 0.03595, // 3.595% (총 7.19% 중 절반)
  longTermCareOfHealth: 0.139, // 장기요양보험 = 건강보험료의 13.90%
  employmentInsurance: 0.01, // 1.0% (실업급여 총 2.0% 중 절반)
  freelancerIncomeTax: 0.03, // 3.0%
  freelancerLocalTax: 0.003, // 0.3%
};

export interface TaxBreakdown {
  nationalPension: number;
  healthInsurance: number;
  longTermCare: number;
  employmentInsurance: number;
  incomeTax: number;
  localIncomeTax: number;
  totalTax: number;
  effectiveRatePercent: number;
}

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
  taxBreakdown: TaxBreakdown;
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
    totalBasePay: number;
    totalNightPay: number;
    totalWeeklyHolidayPay: number;
    totalOvertimePay: number;
    totalTax: number;
    taxBreakdown: TaxBreakdown;
  };
  byWorkplace: WorkplaceMonthlySummary[];
}

function floor10(value: number): number {
  return Math.floor(Math.max(0, value) / 10) * 10;
}

/**
 * 2027년 간이세액 근사 (1인 가구 기준, 월 과세급여 106만원 이하 소득세 0원)
 */
function estimateMonthlyIncomeTax(grossPay: number): { incomeTax: number; localTax: number } {
  if (grossPay <= 1_060_000) return { incomeTax: 0, localTax: 0 };
  let incomeTax = 0;
  if (grossPay <= 1_500_000) {
    incomeTax = (grossPay - 1_060_000) * 0.025;
  } else if (grossPay <= 2_200_000) {
    incomeTax = 11_000 + (grossPay - 1_500_000) * 0.038;
  } else if (grossPay <= 3_200_000) {
    incomeTax = 37_600 + (grossPay - 2_200_000) * 0.065;
  } else {
    incomeTax = 102_600 + (grossPay - 3_200_000) * 0.11;
  }
  const roundedIncome = floor10(incomeTax);
  const localTax = floor10(roundedIncome * 0.1);
  return { incomeTax: roundedIncome, localTax };
}

export function calculateTaxBreakdown(grossPay: number, workplace: Workplace): TaxBreakdown {
  if (grossPay <= 0 || workplace.taxType === 'none') {
    return {
      nationalPension: 0,
      healthInsurance: 0,
      longTermCare: 0,
      employmentInsurance: 0,
      incomeTax: 0,
      localIncomeTax: 0,
      totalTax: 0,
      effectiveRatePercent: 0,
    };
  }

  if (workplace.taxType === 'freelancer_3_3') {
    const incomeTax = floor10(grossPay * RATES_2027.freelancerIncomeTax);
    const localIncomeTax = floor10(grossPay * RATES_2027.freelancerLocalTax);
    const totalTax = incomeTax + localIncomeTax;
    return {
      nationalPension: 0,
      healthInsurance: 0,
      longTermCare: 0,
      employmentInsurance: 0,
      incomeTax,
      localIncomeTax,
      totalTax,
      effectiveRatePercent: Math.round((totalTax / grossPay) * 1000) / 10,
    };
  }

  // 4대보험 (2027년 근로자 부담률 기준 항목별 정밀 공제)
  const opts = { ...DEFAULT_INSURANCE_OPTIONS, ...(workplace.insuranceOptions ?? {}) };
  const nationalPension = opts.includeNationalPension
    ? floor10(grossPay * RATES_2027.nationalPension)
    : 0;
  const healthInsurance = opts.includeHealth
    ? floor10(grossPay * RATES_2027.healthInsurance)
    : 0;
  const longTermCare = opts.includeHealth
    ? floor10(healthInsurance * RATES_2027.longTermCareOfHealth)
    : 0;
  const employmentInsurance = opts.includeEmployment
    ? floor10(grossPay * RATES_2027.employmentInsurance)
    : 0;
  const est = opts.includeIncomeTax
    ? estimateMonthlyIncomeTax(grossPay)
    : { incomeTax: 0, localTax: 0 };

  const totalTax =
    nationalPension +
    healthInsurance +
    longTermCare +
    employmentInsurance +
    est.incomeTax +
    est.localTax;

  return {
    nationalPension,
    healthInsurance,
    longTermCare,
    employmentInsurance,
    incomeTax: est.incomeTax,
    localIncomeTax: est.localTax,
    totalTax,
    effectiveRatePercent: Math.round((totalTax / grossPay) * 1000) / 10,
  };
}

/**
 * 규칙적(고정) 근무 규칙과 단발성/예외 근무를 결합해 지정 기간 [rangeStart, rangeEnd]의 전체 근무 목록을 전개
 */
export function expandShiftsInRange(
  rangeStart: Date,
  rangeEnd: Date,
  shifts: WorkShift[],
  recurringRules: RecurringShiftRule[],
  workplaces: Workplace[]
): WorkShift[] {
  const wpMap = new Map(workplaces.map((w) => [w.id, w]));

  // Map explicit overrides keyed by `${ruleId}::${ruleDateKey}`
  const overrideMap = new Map<string, WorkShift>();
  const standaloneShifts: WorkShift[] = [];

  for (const s of shifts) {
    if (s.ruleId && s.ruleDateKey) {
      overrideMap.set(`${s.ruleId}::${s.ruleDateKey}`, s);
    } else if (!s.isOverrideDeleted) {
      const st = new Date(s.startAt).getTime();
      if (st >= rangeStart.getTime() && st <= rangeEnd.getTime()) {
        standaloneShifts.push(s);
      }
    }
  }

  const expanded: WorkShift[] = [...standaloneShifts];
  const cursor = new Date(
    rangeStart.getFullYear(),
    rangeStart.getMonth(),
    rangeStart.getDate(),
    0,
    0,
    0,
    0
  );
  const endDayMs = new Date(
    rangeEnd.getFullYear(),
    rangeEnd.getMonth(),
    rangeEnd.getDate(),
    23,
    59,
    59,
    999
  ).getTime();

  while (cursor.getTime() <= endDayMs) {
    const dateKey = toLocalDateKey(cursor);
    const weekday = cursor.getDay();

    for (const rule of recurringRules) {
      if (!rule.active) continue;
      if (!rule.weekdays.includes(weekday)) continue;
      if (rule.effectiveFrom && dateKey < rule.effectiveFrom) continue;

      const wp = wpMap.get(rule.workplaceId);
      if (!wp) continue;

      // Stop generating after rule effectiveUntil or workplace endedAt (퇴사/해고일)
      if (rule.effectiveUntil && dateKey > rule.effectiveUntil) continue;
      if (wp.endedAt && dateKey > wp.endedAt) continue;

      const overrideKey = `${rule.id}::${dateKey}`;
      const existingOverride = overrideMap.get(overrideKey);
      if (existingOverride) {
        if (!existingOverride.isOverrideDeleted) {
          expanded.push(existingOverride);
        }
        continue;
      }

      const [sh, sm] = rule.startTime.split(':').map(Number);
      const [eh, em] = rule.endTime.split(':').map(Number);
      const isOvernight = eh * 60 + em <= sh * 60 + sm;

      const start = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate(),
        sh,
        sm,
        0,
        0
      );
      const end = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate() + (isOvernight ? 1 : 0),
        eh,
        em,
        0,
        0
      );

      expanded.push({
        id: `gen-${rule.id}-${dateKey}`,
        workplaceId: rule.workplaceId,
        startAt: start.toISOString(),
        endAt: end.toISOString(),
        breakMinutes: rule.breakMinutes,
        status: 'scheduled',
        memo: rule.label ? `[고정] ${rule.label}` : '[고정 근무]',
        ruleId: rule.id,
        ruleDateKey: dateKey,
        isGenerated: true,
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return expanded.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
}

/**
 * 특정 연/월의 전체 근무(단발성 + 규칙 자동 전개) 반환
 */
export function expandShiftsForMonth(
  year: number,
  month: number, // 1~12
  shifts: WorkShift[],
  recurringRules: RecurringShiftRule[],
  workplaces: Workplace[]
): WorkShift[] {
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const end = new Date(year, month, 0, 23, 59, 59, 999);
  return expandShiftsInRange(start, end, shifts, recurringRules, workplaces);
}

/**
 * 근무 구간 내 22:00 ~ 06:00 야간 근무 분(minute) 정밀 계산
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

  const nightMinutes = Math.round(rawNightMinutes * netRatio);
  const nightEligible = workplace.employeeScale !== 'under5' && workplace.hasNightAllowance;
  const overtimeEligible = workplace.employeeScale !== 'under5' && workplace.hasOvertimeAllowance;
  const overtimeMinutes = overtimeEligible ? Math.max(0, netMinutes - 8 * 60) : 0;

  const netHours = netMinutes / 60;
  const nightHours = nightMinutes / 60;
  const overtimeHours = overtimeMinutes / 60;

  const basePay = Math.round(netHours * workplace.hourlyWage);
  const nightPay = nightEligible ? Math.round(nightHours * workplace.hourlyWage * 0.5) : 0;
  const overtimePay = overtimeEligible ? Math.round(overtimeHours * workplace.hourlyWage * 0.5) : 0;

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

function getMondayWeekKey(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon);
  return toLocalDateKey(d);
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

  // 주휴수당: 5인 미만 사업장 포함 법정 필수 지급 (주 15시간 이상 & 개근 시 자동 계산)
  let weeklyHolidayPay = 0;
  if (workplace.hasWeeklyHolidayPay !== false) {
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
  const taxBreakdown = calculateTaxBreakdown(grossPay, workplace);
  const netPay = grossPay - taxBreakdown.totalTax;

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
    taxBreakdown,
    taxAmount: taxBreakdown.totalTax,
    netPay,
    taxRatePercent: taxBreakdown.effectiveRatePercent,
  };
}

function addTaxBreakdowns(a: TaxBreakdown, b: TaxBreakdown): TaxBreakdown {
  const totalTax = a.totalTax + b.totalTax;
  return {
    nationalPension: a.nationalPension + b.nationalPension,
    healthInsurance: a.healthInsurance + b.healthInsurance,
    longTermCare: a.longTermCare + b.longTermCare,
    employmentInsurance: a.employmentInsurance + b.employmentInsurance,
    incomeTax: a.incomeTax + b.incomeTax,
    localIncomeTax: a.localIncomeTax + b.localIncomeTax,
    totalTax,
    effectiveRatePercent: 0,
  };
}

export function calculateMonthlyPayroll(
  shifts: WorkShift[],
  workplaces: Workplace[],
  year: number,
  month: number, // 1~12
  now: Date = new Date(),
  recurringRules: RecurringShiftRule[] = []
): MonthlyPayrollSummary {
  const monthShifts = expandShiftsForMonth(year, month, shifts, recurringRules, workplaces);

  const nowMs = now.getTime();
  const confirmedShifts = monthShifts.filter(
    (s) =>
      s.status === 'completed' ||
      (s.status === 'scheduled' && new Date(s.endAt).getTime() <= nowMs)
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

  const emptyTax: TaxBreakdown = {
    nationalPension: 0,
    healthInsurance: 0,
    longTermCare: 0,
    employmentInsurance: 0,
    incomeTax: 0,
    localIncomeTax: 0,
    totalTax: 0,
    effectiveRatePercent: 0,
  };

  const projected = byWorkplace.reduce(
    (acc, item) => ({
      grossPay: acc.grossPay + item.grossPay,
      netPay: acc.netPay + item.netPay,
      totalHours: Math.round((acc.totalHours + item.totalNetHours) * 100) / 100,
      shiftCount: acc.shiftCount + item.shiftCount,
      totalBasePay: acc.totalBasePay + item.basePay,
      totalNightPay: acc.totalNightPay + item.nightPay,
      totalWeeklyHolidayPay: acc.totalWeeklyHolidayPay + item.weeklyHolidayPay,
      totalOvertimePay: acc.totalOvertimePay + item.overtimePay,
      totalTax: acc.totalTax + item.taxAmount,
      taxBreakdown: addTaxBreakdowns(acc.taxBreakdown, item.taxBreakdown),
    }),
    {
      grossPay: 0,
      netPay: 0,
      totalHours: 0,
      shiftCount: 0,
      totalBasePay: 0,
      totalNightPay: 0,
      totalWeeklyHolidayPay: 0,
      totalOvertimePay: 0,
      totalTax: 0,
      taxBreakdown: emptyTax,
    }
  );

  if (projected.grossPay > 0) {
    projected.taxBreakdown.effectiveRatePercent =
      Math.round((projected.totalTax / projected.grossPay) * 1000) / 10;
  }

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
