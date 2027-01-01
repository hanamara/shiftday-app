import type {
  DayCycle,
  DayPhase,
  MealScheduleItem,
  UserProfile,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

export function addHours(isoOrDate: string | Date, hours: number): Date {
  const base = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Date(base.getTime() + hours * HOUR_MS);
}

export function addMinutes(isoOrDate: string | Date, minutes: number): Date {
  const base = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Date(base.getTime() + minutes * MIN_MS);
}

export function formatTime(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimeWithDayHint(targetIso: string, refIso: string): string {
  const target = new Date(targetIso);
  const ref = new Date(refIso);
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const refDay = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  const diffDays = Math.round((targetDay - refDay) / (24 * HOUR_MS));
  const t = formatTime(target);
  if (diffDays === 1) return `내일 ${t}`;
  if (diffDays > 1) return `+${diffDays}일 ${t}`;
  if (diffDays === -1) return `어제 ${t}`;
  return t;
}

export function formatDurationMinutes(totalMinutes: number): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface RhythmSnapshot {
  awakeMinutes: number;
  awakeTargetMinutes: number;
  progressPercent: number;
  phase: DayPhase;
  phaseLabel: string;
  bioClockText: string; // e.g., "내 몸 기준 14:20"
  recommendedSleepAt: string;
  caffeineCutoffAt: string;
  fastingCutoffAt: string;
  minutesUntilSleep: number;
}

export function computeRhythmSnapshot(
  cycle: DayCycle,
  settings: UserSettings,
  now: Date = new Date()
): RhythmSnapshot {
  const wakeMs = new Date(cycle.wakeUpAt).getTime();
  const targetSleepHours = cycle.targetSleepHours || settings.targetSleepHours || 7.5;
  const awakeTargetHours = Math.max(12, Math.min(20, 24 - targetSleepHours));
  const awakeTargetMinutes = Math.round(awakeTargetHours * 60);
  const awakeMinutes = Math.max(0, Math.floor((now.getTime() - wakeMs) / MIN_MS));
  const progressPercent = Math.min(100, Math.round((awakeMinutes / awakeTargetMinutes) * 100));

  const recommendedSleepDate = addHours(cycle.wakeUpAt, awakeTargetHours);
  const caffeineCutoffDate = addHours(
    recommendedSleepDate,
    -(settings.caffeineCutoffBeforeSleepHours || 6)
  );
  const fastingCutoffDate = addHours(recommendedSleepDate, -3);
  const minutesUntilSleep = Math.round((recommendedSleepDate.getTime() - now.getTime()) / MIN_MS);

  const awakeHours = awakeMinutes / 60;
  let phase: DayPhase = 'morning';
  let phaseLabel = '나의 아침 · 워밍업';
  if (awakeHours >= awakeTargetHours) {
    phase = 'overtime';
    phaseLabel = '취침 권장 시각 초과 · 휴식 필요';
  } else if (awakeHours >= awakeTargetHours - 2.5) {
    phase = 'winddown';
    phaseLabel = '나의 밤 · 수면 준비';
  } else if (awakeHours >= 9.5) {
    phase = 'evening';
    phaseLabel = '나의 저녁 · 마무리 구간';
  } else if (awakeHours >= 4) {
    phase = 'afternoon';
    phaseLabel = '나의 낮 · 활동 피크';
  }

  // Map wakeUpAt -> 07:00 biological time
  const bioTotalMinutes = (7 * 60 + awakeMinutes) % (24 * 60);
  const bioH = String(Math.floor(bioTotalMinutes / 60)).padStart(2, '0');
  const bioM = String(bioTotalMinutes % 60).padStart(2, '0');

  return {
    awakeMinutes,
    awakeTargetMinutes,
    progressPercent,
    phase,
    phaseLabel,
    bioClockText: `${bioH}:${bioM}`,
    recommendedSleepAt: recommendedSleepDate.toISOString(),
    caffeineCutoffAt: caffeineCutoffDate.toISOString(),
    fastingCutoffAt: fastingCutoffDate.toISOString(),
    minutesUntilSleep,
  };
}

export interface SleepCycleOption {
  cycles: number;
  hours: number;
  wakeAt: string; // ISO
  label: string;
  recommended: boolean;
}

/**
 * 90분 수면 사이클 + 입면 시간(기본 15분) 기반 최적 기상 시각 제안
 */
export function computeSleepCycleOptions(
  sleepStart: Date = new Date(),
  fallAsleepMinutes = 15
): SleepCycleOption[] {
  const options = [
    { cycles: 3, hours: 4.5, label: '짧은 회복 (3사이클)', recommended: false },
    { cycles: 4, hours: 6.0, label: '최소 적정 (4사이클)', recommended: false },
    { cycles: 5, hours: 7.5, label: '이상적 수면 (5사이클)', recommended: true },
    { cycles: 6, hours: 9.0, label: '깊은 회복 (6사이클)', recommended: false },
  ];

  return options.map((opt) => ({
    ...opt,
    wakeAt: addMinutes(sleepStart, fallAsleepMinutes + opt.hours * 60).toISOString(),
  }));
}

export function buildMealSchedule(
  cycle: DayCycle,
  settings: UserSettings,
  shifts: WorkShift[],
  workplaces: Workplace[]
): MealScheduleItem[] {
  const wpMap = new Map(workplaces.map((w) => [w.id, w]));
  const items: Array<{ slot: Exclude<MealScheduleItem['slot'], never>; label: string; offsetHours: number }> = [
    { slot: 'breakfast', label: '아침 (첫 끼)', offsetHours: settings.mealOffsets.breakfast },
    { slot: 'lunch', label: '점심 (두 번째 끼)', offsetHours: settings.mealOffsets.lunch },
    { slot: 'dinner', label: '저녁 (마지막 끼)', offsetHours: settings.mealOffsets.dinner },
  ];

  return items.map((item) => {
    const recDate = addHours(cycle.wakeUpAt, item.offsetHours);
    const recMs = recDate.getTime();

    // Check overlap with non-absent work shifts (within 20 min buffer)
    const conflict = shifts.find((s) => {
      if (s.status === 'absent') return false;
      const start = new Date(s.startAt).getTime();
      const end = new Date(s.endAt).getTime();
      return recMs >= start - 20 * MIN_MS && recMs <= end;
    });

    if (conflict) {
      const wpName = wpMap.get(conflict.workplaceId)?.name ?? '알바';
      const shiftStartText = formatTime(conflict.startAt);
      const beforeShift = formatTime(addMinutes(conflict.startAt, -30));
      return {
        ...item,
        recommendedAt: recDate.toISOString(),
        conflictShiftId: conflict.id,
        conflictWorkplaceName: wpName,
        conflictHint: `${wpName}(${shiftStartText} 출근)과 겹침 — ${beforeShift} 전 미리 식사 또는 휴게시간 추천`,
      };
    }

    return {
      ...item,
      recommendedAt: recDate.toISOString(),
    };
  });
}

export interface ShiftSleepAdvice {
  shift: WorkShift;
  workplace: Workplace;
  recommendedWakeAt: string;
  recommendedBedAt: string;
  hoursUntilShift: number;
  minutesUntilBed: number;
  urgency: 'ok' | 'soon' | 'urgent';
  message: string;
}

/**
 * 다음 알바 출근을 기준으로 역산한 적정 취침/기상 시각 안내
 */
export function computeNextShiftSleepAdvice(
  shifts: WorkShift[],
  workplaces: Workplace[],
  settings: UserSettings,
  now: Date = new Date()
): ShiftSleepAdvice | null {
  const wpMap = new Map(workplaces.map((w) => [w.id, w]));
  const nowMs = now.getTime();

  const upcoming = shifts
    .filter((s) => s.status !== 'absent' && new Date(s.startAt).getTime() > nowMs)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())[0];

  if (!upcoming) return null;
  const wp = wpMap.get(upcoming.workplaceId);
  if (!wp) return null;

  const shiftStart = new Date(upcoming.startAt);
  const recommendedWake = addMinutes(shiftStart, -(wp.prepMinutes || 60));
  const recommendedBed = addMinutes(
    recommendedWake,
    -(settings.targetSleepHours * 60 + 15)
  );

  const hoursUntilShift = (shiftStart.getTime() - nowMs) / HOUR_MS;
  const minutesUntilBed = Math.round((recommendedBed.getTime() - nowMs) / MIN_MS);

  let urgency: ShiftSleepAdvice['urgency'] = 'ok';
  let message = `${formatTimeWithDayHint(recommendedBed.toISOString(), now.toISOString())} 전에 취침하면 ${settings.targetSleepHours}시간 수면 확보`;

  if (minutesUntilBed <= 0) {
    urgency = 'urgent';
    const availableHours = Math.max(
      0,
      (recommendedWake.getTime() - nowMs - 15 * MIN_MS) / HOUR_MS
    );
    message = `지금 바로 취침해도 최대 ${availableHours.toFixed(1)}시간 수면 가능! 서둘러 휴식하세요.`;
  } else if (minutesUntilBed <= 120) {
    urgency = 'soon';
    message = `목표 수면 확보까지 ${formatDurationMinutes(minutesUntilBed)} 남았습니다. 수면 준비를 시작하세요.`;
  }

  return {
    shift: upcoming,
    workplace: wp,
    recommendedWakeAt: recommendedWake.toISOString(),
    recommendedBedAt: recommendedBed.toISOString(),
    hoursUntilShift,
    minutesUntilBed,
    urgency,
    message,
  };
}

export interface NutritionRecommendation {
  bmr: number;
  tdee: number;
  targetCalories: number;
  carbsG: number;
  proteinG: number;
  fatG: number;
  sugarLimitG: number;
  sodiumLimitMg: number;
  goalLabel: string;
}

/**
 * 성별 · 연령 · 신장 · 체중 · 활동량 · 목표 기반 맞춤 칼로리 & 영양성분 계산
 */
export function computeNutritionRecommendation(profile: UserProfile): NutritionRecommendation {
  const bmrRaw =
    10 * profile.weightKg +
    6.25 * profile.heightCm -
    5 * profile.age +
    (profile.gender === 'male' ? 5 : -161);
  const bmr = Math.round(bmrRaw);
  const tdee = Math.round((bmrRaw * (profile.activityFactor || 1.375)) / 10) * 10;

  let delta = 0;
  let goalLabel = '체중 유지';
  let proteinPerKg = 1.4;
  if (profile.goal === 'lose') {
    delta = -400;
    goalLabel = '체지방 감량';
    proteinPerKg = 1.8;
  } else if (profile.goal === 'gain') {
    delta = 300;
    goalLabel = '근육 증량';
    proteinPerKg = 1.8;
  }

  const targetCalories = Math.max(1200, Math.round((tdee + delta) / 10) * 10);
  const proteinG = Math.round(profile.weightKg * proteinPerKg);
  const fatG = Math.round((targetCalories * 0.25) / 9);
  const carbsG = Math.max(80, Math.round((targetCalories - proteinG * 4 - fatG * 9) / 4));
  const sugarLimitG = Math.round((targetCalories * 0.1) / 4);
  const sodiumLimitMg = 2000;

  return {
    bmr,
    tdee,
    targetCalories,
    carbsG,
    proteinG,
    fatG,
    sugarLimitG,
    sodiumLimitMg,
    goalLabel,
  };
}

/**
 * Mifflin-St Jeor 기반 권장 일일 칼로리 계산
 */
export function calculateRecommendedCalories(profile: UserProfile): number {
  return computeNutritionRecommendation(profile).targetCalories;
}

/**
 * 완료된 수면 사이클의 실제 수면 시간(시간 단위) 계산
 */
export function getActualSleepHours(cycle: DayCycle): number | null {
  if (!cycle.sleepStartAt || !cycle.wokeNextAt) return null;
  const diffMs = new Date(cycle.wokeNextAt).getTime() - new Date(cycle.sleepStartAt).getTime();
  if (diffMs <= 0) return null;
  return Math.round((diffMs / HOUR_MS) * 10) / 10;
}
