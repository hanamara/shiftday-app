import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  BodyFatHistoryEntry,
  DailyStepsEntry,
  DayCycle,
  FoodItem,
  HealthExerciseEntry,
  HealthSleepSession,
  MealLog,
  MealSlot,
  WeightHistoryEntry,
} from '../types';

export interface HealthConnectStatus {
  isNative: boolean;
  available: boolean;
  needsUpdate: boolean;
  hasWeightPermission: boolean;
  hasActivityPermission: boolean;
  hasSleepPermission: boolean;
  hasHeartRatePermission: boolean;
  hasHydrationPermission: boolean;
  hasHydrationWritePermission: boolean;
  hasNutritionReadPermission: boolean;
  hasNutritionWritePermission: boolean;
  allGranted: boolean;
  grantedCount: number;
  requiredCount: number;
  error?: string;
}

export interface FullHealthSnapshot {
  // Body composition
  weightKg?: number;
  weightAtIso?: string;
  bodyFatPercent?: number;
  leanBodyMassKg?: number;
  bmrKcal?: number;
  heightCm?: number;
  sourceAppLabel?: string;
  history: WeightHistoryEntry[];
  bodyFatHistory: BodyFatHistoryEntry[];
  // Phase 1 Activity
  stepsToday: number;
  activeKcalToday: number;
  exercisesToday: HealthExerciseEntry[];
  dailyStepsHistory: DailyStepsEntry[];
  // Phase 2 Sleep & RHR (Galaxy Fit)
  sleepSessions: HealthSleepSession[];
  latestRhrBpm?: number;
  baselineRhrBpm?: number;
  latestRhrAt?: string;
  // Phase 3 Hydration & Samsung Health Logged Foods
  waterMlToday: number;
  samsungFoods: FoodItem[];
}

interface RawFullHealthResult {
  weightKg?: number;
  weightAtMs?: number;
  sourceApp?: string;
  bodyFatPercent?: number;
  leanBodyMassKg?: number;
  bmrKcal?: number;
  heightCm?: number;
  history?: Array<{ weightKg: number; measuredAtMs: number; sourceApp?: string }>;
  bodyFatHistory?: Array<{ bodyFatPercent: number; measuredAtMs: number }>;
  stepsToday?: number;
  activeKcalToday?: number;
  exercisesToday?: Array<{ title: string; durationMin: number; startMs: number }>;
  dailyStepsHistory?: Array<{ dateKey: string; steps: number }>;
  sleepSessions?: Array<{
    id: string;
    startMs: number;
    endMs: number;
    durationMin: number;
    deepMin: number;
    remMin: number;
    lightMin: number;
    awakeMin: number;
    sourceApp?: string;
  }>;
  latestRhrBpm?: number;
  baselineRhrBpm?: number;
  rhrAtMs?: number;
  waterMlToday?: number;
  samsungLoggedFoods?: Array<{
    id: string;
    name: string;
    calories: number;
    carbs: number;
    protein: number;
    fat: number;
    sugar: number;
    sodium: number;
    sourceApp?: string;
  }>;
}

interface HealthConnectPluginInterface {
  getStatus(): Promise<Omit<HealthConnectStatus, 'isNative'>>;
  requestPermissions(): Promise<Omit<HealthConnectStatus, 'isNative'>>;
  readFullHealthSnapshot(options: {
    days?: number;
    activeCycleWakeMs?: number;
  }): Promise<RawFullHealthResult>;
  writeWaterIntake(options: { amountMl: number }): Promise<{ written: boolean; error?: string }>;
  writeMealNutrition(options: {
    name: string;
    slot: MealSlot;
    eatenAtMs: number;
    calories: number;
    carbs: number;
    protein: number;
    fat: number;
    sugar?: number;
    sodium?: number;
  }): Promise<{ written: boolean; error?: string }>;
  openHealthConnectSettings(): Promise<void>;
  openSamsungHealthApp(): Promise<void>;
}

const HealthConnect = registerPlugin<HealthConnectPluginInterface>('HealthConnect');

export function isHealthConnectNativeAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function formatHealthSourcePackage(pkg?: string): string {
  if (!pkg) return '헬스 커넥트';
  const lower = pkg.toLowerCase();
  if (lower.includes('shealth') || lower.includes('samsung')) return '삼성 헬스 (앳플리/핏)';
  if (lower.includes('atflee')) return '앳플리 앱';
  if (lower.includes('fitdays') || lower.includes('icomon')) return 'Fitdays (앳플리)';
  if (lower.includes('google.android.apps.fitness')) return 'Google 피트니스';
  return pkg;
}

const EMPTY_STATUS: HealthConnectStatus = {
  isNative: false,
  available: false,
  needsUpdate: false,
  hasWeightPermission: false,
  hasActivityPermission: false,
  hasSleepPermission: false,
  hasHeartRatePermission: false,
  hasHydrationPermission: false,
  hasHydrationWritePermission: false,
  hasNutritionReadPermission: false,
  hasNutritionWritePermission: false,
  allGranted: false,
  grantedCount: 0,
  requiredCount: 15,
};

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  if (!isHealthConnectNativeAvailable()) return EMPTY_STATUS;
  try {
    const res = await HealthConnect.getStatus();
    return { isNative: true, ...res };
  } catch (err) {
    return {
      ...EMPTY_STATUS,
      isNative: true,
      error: err instanceof Error ? err.message : '상태 확인 실패',
    };
  }
}

export async function requestHealthConnectPermissions(): Promise<HealthConnectStatus> {
  if (!isHealthConnectNativeAvailable()) return EMPTY_STATUS;
  const res = await HealthConnect.requestPermissions();
  return { isNative: true, ...res };
}

export function normalizeHealthSnapshot(raw: RawFullHealthResult): FullHealthSnapshot {
  const weightKg =
    typeof raw.weightKg === 'number' && raw.weightKg > 20 && raw.weightKg < 300
      ? Math.round(raw.weightKg * 10) / 10
      : undefined;

  const bodyFatPercent =
    typeof raw.bodyFatPercent === 'number' && raw.bodyFatPercent >= 3 && raw.bodyFatPercent <= 65
      ? Math.round(raw.bodyFatPercent * 10) / 10
      : undefined;

  let leanBodyMassKg =
    typeof raw.leanBodyMassKg === 'number' && raw.leanBodyMassKg > 15 && raw.leanBodyMassKg < 180
      ? Math.round(raw.leanBodyMassKg * 10) / 10
      : undefined;

  if (leanBodyMassKg === undefined && weightKg !== undefined && bodyFatPercent !== undefined) {
    leanBodyMassKg = Math.round(weightKg * (1 - bodyFatPercent / 100) * 10) / 10;
  }

  const bmrKcal =
    typeof raw.bmrKcal === 'number' && raw.bmrKcal >= 800 && raw.bmrKcal <= 4500
      ? Math.round(raw.bmrKcal)
      : undefined;

  const heightCm =
    typeof raw.heightCm === 'number' && raw.heightCm >= 120 && raw.heightCm <= 230
      ? Math.round(raw.heightCm * 10) / 10
      : undefined;

  const history: WeightHistoryEntry[] = Array.isArray(raw.history)
    ? raw.history
        .filter((h) => typeof h.weightKg === 'number' && h.weightKg > 20 && h.measuredAtMs > 0)
        .slice(0, 30)
        .map((h) => ({
          weightKg: Math.round(h.weightKg * 10) / 10,
          measuredAt: new Date(h.measuredAtMs).toISOString(),
          sourceApp: formatHealthSourcePackage(h.sourceApp),
        }))
    : [];

  const bodyFatHistory: BodyFatHistoryEntry[] = Array.isArray(raw.bodyFatHistory)
    ? raw.bodyFatHistory
        .filter((b) => typeof b.bodyFatPercent === 'number' && b.bodyFatPercent >= 3 && b.measuredAtMs > 0)
        .slice(0, 30)
        .map((b) => ({
          bodyFatPercent: Math.round(b.bodyFatPercent * 10) / 10,
          measuredAt: new Date(b.measuredAtMs).toISOString(),
        }))
    : [];

  const exercisesToday: HealthExerciseEntry[] = Array.isArray(raw.exercisesToday)
    ? raw.exercisesToday.map((ex) => ({
        title: ex.title || '운동',
        durationMin: Math.max(1, Math.round(ex.durationMin || 1)),
        startAt: new Date(ex.startMs || Date.now()).toISOString(),
      }))
    : [];

  const dailyStepsHistory: DailyStepsEntry[] = Array.isArray(raw.dailyStepsHistory)
    ? raw.dailyStepsHistory.map((d) => ({
        dateKey: d.dateKey,
        steps: Math.max(0, Math.round(d.steps || 0)),
      }))
    : [];

  const sleepSessions: HealthSleepSession[] = Array.isArray(raw.sleepSessions)
    ? raw.sleepSessions
        .filter((s) => s.startMs > 0 && s.endMs > s.startMs)
        .map((s) => ({
          id: s.id || `slp-${s.startMs}`,
          startAt: new Date(s.startMs).toISOString(),
          endAt: new Date(s.endMs).toISOString(),
          durationMin: Math.max(0, Math.round(s.durationMin)),
          deepMin: Math.max(0, Math.round(s.deepMin || 0)),
          remMin: Math.max(0, Math.round(s.remMin || 0)),
          lightMin: Math.max(0, Math.round(s.lightMin || 0)),
          awakeMin: Math.max(0, Math.round(s.awakeMin || 0)),
          sourceApp: formatHealthSourcePackage(s.sourceApp),
        }))
    : [];

  const samsungFoods: FoodItem[] = Array.isArray(raw.samsungLoggedFoods)
    ? raw.samsungLoggedFoods
        .filter((f) => f.name && f.calories > 0)
        .map((f) => ({
          id: f.id || `sh-${f.name}-${f.calories}`,
          name: f.name,
          brand: '삼성 헬스 기록',
          category: '삼성 헬스',
          servingSize: 1,
          servingUnit: '회분',
          calories: Math.round(f.calories),
          carbs: Math.round((f.carbs || 0) * 10) / 10,
          protein: Math.round((f.protein || 0) * 10) / 10,
          fat: Math.round((f.fat || 0) * 10) / 10,
          sugar: f.sugar > 0 ? Math.round(f.sugar * 10) / 10 : undefined,
          sodium: f.sodium > 0 ? Math.round(f.sodium) : undefined,
          source: 'samsung_health' as const,
        }))
    : [];

  return {
    weightKg,
    weightAtIso: raw.weightAtMs && raw.weightAtMs > 0 ? new Date(raw.weightAtMs).toISOString() : undefined,
    bodyFatPercent,
    leanBodyMassKg,
    bmrKcal,
    heightCm,
    sourceAppLabel: formatHealthSourcePackage(raw.sourceApp),
    history,
    bodyFatHistory,
    stepsToday: Math.max(0, Math.round(raw.stepsToday || 0)),
    activeKcalToday: Math.max(0, Math.round(raw.activeKcalToday || 0)),
    exercisesToday,
    dailyStepsHistory,
    sleepSessions,
    latestRhrBpm: typeof raw.latestRhrBpm === 'number' && raw.latestRhrBpm >= 35 ? Math.round(raw.latestRhrBpm) : undefined,
    baselineRhrBpm: typeof raw.baselineRhrBpm === 'number' && raw.baselineRhrBpm >= 35 ? Math.round(raw.baselineRhrBpm * 10) / 10 : undefined,
    latestRhrAt: raw.rhrAtMs && raw.rhrAtMs > 0 ? new Date(raw.rhrAtMs).toISOString() : undefined,
    waterMlToday: Math.max(0, Math.round(raw.waterMlToday || 0)),
    samsungFoods,
  };
}

export async function readFullHealthSnapshot(
  activeCycleWakeMs?: number,
  days = 90
): Promise<FullHealthSnapshot> {
  if (!isHealthConnectNativeAvailable()) {
    return normalizeHealthSnapshot({});
  }
  const raw = await HealthConnect.readFullHealthSnapshot({ days, activeCycleWakeMs });
  return normalizeHealthSnapshot(raw);
}

export async function writeWaterToHealthConnect(amountMl: number): Promise<boolean> {
  if (!isHealthConnectNativeAvailable()) return false;
  try {
    const res = await HealthConnect.writeWaterIntake({ amountMl });
    return Boolean(res?.written);
  } catch {
    return false;
  }
}

export async function writeMealToHealthConnect(log: {
  foodName: string;
  slot: MealSlot;
  eatenAt: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  sugar?: number;
  sodium?: number;
}): Promise<boolean> {
  if (!isHealthConnectNativeAvailable()) return false;
  try {
    const res = await HealthConnect.writeMealNutrition({
      name: log.foodName,
      slot: log.slot,
      eatenAtMs: new Date(log.eatenAt).getTime(),
      calories: log.calories,
      carbs: log.carbs,
      protein: log.protein,
      fat: log.fat,
      sugar: log.sugar,
      sodium: log.sodium,
    });
    return Boolean(res?.written);
  } catch {
    return false;
  }
}

export async function openHealthConnectSettings(): Promise<void> {
  if (isHealthConnectNativeAvailable()) {
    await HealthConnect.openHealthConnectSettings();
  }
}

export async function openSamsungHealthApp(): Promise<void> {
  if (isHealthConnectNativeAvailable()) {
    await HealthConnect.openSamsungHealthApp();
  }
}

// ============================================================================
// Pure Phase 1-3 Analytics Engines (Unit-Tested & 100% Zero-API!)
// ============================================================================

export interface DynamicCalorieBudget {
  baseGoalKcal: number;
  activityBonusKcal: number;
  effectiveGoalKcal: number;
  reason: string;
}

/**
 * Phase 1: 걸음수 · 활동 소모 열량 기반 "오늘의 동적 목표 칼로리"
 * 기본 목표 칼로리에 이미 일반 활동(약 4,500보/200kcal)이 포함되어 있으므로,
 * 그 이상 걸었거나 운동/알바로 추가 소모한 열량을 탄력적으로 더해줍니다 (최대 +650kcal).
 */
export function computeDynamicCalorieBudget(
  baseGoalKcal: number,
  stepsToday: number,
  activeKcalToday: number,
  enabled: boolean
): DynamicCalorieBudget {
  if (!enabled) {
    return {
      baseGoalKcal,
      activityBonusKcal: 0,
      effectiveGoalKcal: baseGoalKcal,
      reason: '고정 목표 칼로리 사용 중',
    };
  }

  let rawBonus = 0;
  let basis = '';
  if (activeKcalToday > 220) {
    // 50% safety factor above 220 baseline so weight-loss deficit is never accidentally erased
    rawBonus = Math.round(((activeKcalToday - 220) * 0.65) / 10) * 10;
    basis = `활동 소모 ${activeKcalToday}kcal`;
  } else if (stepsToday > 4500) {
    rawBonus = Math.round(((stepsToday - 4500) * 0.04) / 10) * 10;
    basis = `${stepsToday.toLocaleString()}보 활동`;
  }

  const bonus = Math.max(0, Math.min(650, rawBonus));
  const effectiveGoalKcal = baseGoalKcal + bonus;
  const reason =
    bonus > 0
      ? `${basis} 반영 (+${bonus} kcal 추가 허용)`
      : stepsToday > 0
      ? `현재 ${stepsToday.toLocaleString()}보 · 4,500보 초과 시 목표 칼로리 자동 가산`
      : '걸음/활동 데이터 대기 중';

  return {
    baseGoalKcal,
    activityBonusKcal: bonus,
    effectiveGoalKcal,
    reason,
  };
}

export interface AdaptiveBodyFeedback {
  hasEnoughData: boolean;
  spanDays: number;
  weightDeltaKg: number;
  fatMassDeltaKg?: number;
  leanMassDeltaKg?: number;
  avgLoggedKcal?: number;
  status: 'ideal' | 'muscle_loss_risk' | 'plateau' | 'gaining' | 'insufficient';
  headline: string;
  advice: string;
}

/**
 * Phase 1: 앳플리 체중/체지방 변화 × ShiftDay 섭취 칼로리 교차 검증 (근손실 감시 & 적응형 코칭)
 */
export function computeAdaptiveBodyFeedback(
  weightHistory: WeightHistoryEntry[] | undefined,
  bodyFatHistory: BodyFatHistoryEntry[] | undefined,
  mealLogs: MealLog[],
  dayCycles: DayCycle[],
  goal: 'lose' | 'maintain' | 'gain'
): AdaptiveBodyFeedback {
  const weights = [...(weightHistory ?? [])].sort(
    (a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime()
  );
  if (weights.length < 2) {
    return {
      hasEnoughData: false,
      spanDays: 0,
      weightDeltaKg: 0,
      status: 'insufficient',
      headline: '체성분 추세 데이터 수집 중',
      advice: '앳플리 체중계로 2회 이상 측정 기록이 쌓이면 체지방 감량 vs 근육(제지방) 보존 분석이 자동 시작됩니다.',
    };
  }

  const latest = weights[weights.length - 1];
  const cutoffMs = new Date(latest.measuredAt).getTime() - 21 * 86_400_000;
  const baseline = weights.find((w) => new Date(w.measuredAt).getTime() >= cutoffMs) ?? weights[0];
  const spanDays = Math.max(
    1,
    Math.round(
      (new Date(latest.measuredAt).getTime() - new Date(baseline.measuredAt).getTime()) / 86_400_000
    )
  );
  const weightDeltaKg = Math.round((latest.weightKg - baseline.weightKg) * 10) / 10;

  let fatMassDeltaKg: number | undefined;
  let leanMassDeltaKg: number | undefined;
  const fats = [...(bodyFatHistory ?? [])].sort(
    (a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime()
  );
  if (fats.length >= 2) {
    const latestFat = fats[fats.length - 1];
    const baseFat = fats.find((f) => new Date(f.measuredAt).getTime() >= cutoffMs) ?? fats[0];
    const baseFatKg = (baseline.weightKg * baseFat.bodyFatPercent) / 100;
    const latestFatKg = (latest.weightKg * latestFat.bodyFatPercent) / 100;
    const baseLeanKg = baseline.weightKg - baseFatKg;
    const latestLeanKg = latest.weightKg - latestFatKg;
    fatMassDeltaKg = Math.round((latestFatKg - baseFatKg) * 10) / 10;
    leanMassDeltaKg = Math.round((latestLeanKg - baseLeanKg) * 10) / 10;
  }

  // Average logged calories across recent cycles with >= 500 kcal logged
  const recentCycleKcal = dayCycles
    .slice(-14)
    .map((c) => mealLogs.filter((m) => m.dayCycleId === c.id).reduce((s, m) => s + m.calories, 0))
    .filter((k) => k >= 500);
  const avgLoggedKcal =
    recentCycleKcal.length > 0
      ? Math.round(recentCycleKcal.reduce((a, b) => a + b, 0) / recentCycleKcal.length)
      : undefined;

  if (leanMassDeltaKg !== undefined && leanMassDeltaKg <= -0.5 && weightDeltaKg < 0) {
    return {
      hasEnoughData: true,
      spanDays,
      weightDeltaKg,
      fatMassDeltaKg,
      leanMassDeltaKg,
      avgLoggedKcal,
      status: 'muscle_loss_risk',
      headline: `⚠️ 근육(제지방) ${leanMassDeltaKg}kg 감소 감지`,
      advice: `최근 ${spanDays}일간 체중 ${weightDeltaKg}kg 변화 중 제지방 감소 비중이 큽니다. 단백질을 하루 +20g 늘리고 칼로리 적자를 너무 과하게 두지 마세요.`,
    };
  }

  if (goal === 'lose') {
    if (weightDeltaKg <= -0.3) {
      return {
        hasEnoughData: true,
        spanDays,
        weightDeltaKg,
        fatMassDeltaKg,
        leanMassDeltaKg,
        avgLoggedKcal,
        status: 'ideal',
        headline: `✅ 최근 ${spanDays}일 ${weightDeltaKg}kg 순항 감량 중!`,
        advice:
          fatMassDeltaKg !== undefined && leanMassDeltaKg !== undefined
            ? `체지방 ${fatMassDeltaKg >= 0 ? `+${fatMassDeltaKg}` : fatMassDeltaKg}kg · 근육(제지방) ${
                leanMassDeltaKg >= 0 ? `+${leanMassDeltaKg}` : leanMassDeltaKg
              }kg으로 아주 건강하게 감량 중입니다!`
            : `현재 식단 페이스를 그대로 유지해 보세요.`,
      };
    }
    if (spanDays >= 7 && weightDeltaKg > -0.2) {
      return {
        hasEnoughData: true,
        spanDays,
        weightDeltaKg,
        fatMassDeltaKg,
        leanMassDeltaKg,
        avgLoggedKcal,
        status: 'plateau',
        headline: `📊 최근 ${spanDays}일 체중 변화 정체 (${weightDeltaKg >= 0 ? `+${weightDeltaKg}` : weightDeltaKg}kg)`,
        advice:
          avgLoggedKcal !== undefined
            ? `최근 기록 평균 ${avgLoggedKcal}kcal입니다. 하루 섭취를 150kcal 줄이거나 일일 걸음수를 2,000보 늘려 정체기를 깨보세요.`
            : '식단 기록을 3일 이상 꾸준히 남기면 정체기 원인을 더 정확히 짚어드릴 수 있어요.',
      };
    }
  }

  return {
    hasEnoughData: true,
    spanDays,
    weightDeltaKg,
    fatMassDeltaKg,
    leanMassDeltaKg,
    avgLoggedKcal,
    status: weightDeltaKg > 0.3 ? 'gaining' : 'ideal',
    headline: `최근 ${spanDays}일 체중 ${weightDeltaKg >= 0 ? `+${weightDeltaKg}` : weightDeltaKg}kg`,
    advice:
      fatMassDeltaKg !== undefined && leanMassDeltaKg !== undefined
        ? `체지방 ${fatMassDeltaKg >= 0 ? `+${fatMassDeltaKg}` : fatMassDeltaKg}kg · 제지방 ${
            leanMassDeltaKg >= 0 ? `+${leanMassDeltaKg}` : leanMassDeltaKg
          }kg 추세를 유지 중입니다.`
        : '체중 변화가 안정적으로 기록되고 있습니다.',
  };
}

export interface SleepSummaryAndDebt {
  latestSession: HealthSleepSession | null;
  deepPct: number;
  remPct: number;
  sleepEfficiencyPct: number;
  weeklyDebtMinutes: number; // positive = sleep debt (deficit), negative = surplus
  weeklyAvgHours: number | null;
  suggestedWakeSession: HealthSleepSession | null; // newer wake-up not yet applied to activeCycle
}

/**
 * Phase 2: 갤럭시 핏 수면 단계 품질 + 7일 누적 수면 부채 + 원탭 기상(T0) 감지
 */
export function computeSleepQualityAndDebt(
  sessions: HealthSleepSession[] | undefined,
  targetSleepHours: number,
  activeCycleWakeIso?: string | null,
  dismissedWakeIso?: string
): SleepSummaryAndDebt {
  const list = [...(sessions ?? [])].sort(
    (a, b) => new Date(b.endAt).getTime() - new Date(a.endAt).getTime()
  );
  if (list.length === 0) {
    return {
      latestSession: null,
      deepPct: 0,
      remPct: 0,
      sleepEfficiencyPct: 0,
      weeklyDebtMinutes: 0,
      weeklyAvgHours: null,
      suggestedWakeSession: null,
    };
  }

  const latest = list[0];
  const asleepMin = Math.max(1, latest.durationMin - latest.awakeMin);
  const deepPct = Math.round((latest.deepMin / asleepMin) * 100);
  const remPct = Math.round((latest.remMin / asleepMin) * 100);
  const sleepEfficiencyPct = Math.min(100, Math.round((asleepMin / Math.max(1, latest.durationMin)) * 100));

  // 7-day sleep debt against targetSleepHours (group sessions ending within last 7 days, >= 180min main sleeps)
  const sevenDaysAgo = Date.now() - 7 * 86_400_000;
  const recentMainSleeps = list.filter(
    (s) => new Date(s.endAt).getTime() >= sevenDaysAgo && s.durationMin >= 180
  );
  const targetMinPerSleep = Math.round((targetSleepHours || 7.5) * 60);
  let weeklyDebtMinutes = 0;
  let weeklyAvgHours: number | null = null;
  if (recentMainSleeps.length > 0) {
    const totalActual = recentMainSleeps.reduce((sum, s) => sum + Math.max(0, s.durationMin - s.awakeMin), 0);
    weeklyDebtMinutes = recentMainSleeps.length * targetMinPerSleep - totalActual;
    weeklyAvgHours = Math.round((totalActual / recentMainSleeps.length / 60) * 10) / 10;
  }

  // Suggest 1-tap T0 wake-up if latest main sleep ended within last 16h AND is > 20 min newer than current activeCycle
  const latestEndMs = new Date(latest.endAt).getTime();
  const nowMs = Date.now();
  const activeWakeMs = activeCycleWakeIso ? new Date(activeCycleWakeIso).getTime() : 0;
  const isFresh = nowMs - latestEndMs <= 16 * 3_600_000 && latestEndMs <= nowMs + 600_000;
  const isNewerThanActive = latestEndMs > activeWakeMs + 20 * 60_000;
  const isNotDismissed = latest.endAt !== dismissedWakeIso;

  const suggestedWakeSession =
    latest.durationMin >= 120 && isFresh && isNewerThanActive && isNotDismissed ? latest : null;

  return {
    latestSession: latest,
    deepPct,
    remPct,
    sleepEfficiencyPct,
    weeklyDebtMinutes,
    weeklyAvgHours,
    suggestedWakeSession,
  };
}

export interface RhrRecoveryAdvice {
  latestBpm: number;
  baselineBpm: number;
  deltaBpm: number;
  status: 'good' | 'caution' | 'fatigue';
  label: string;
  message: string;
}

/**
 * Phase 2: 갤럭시 핏 안정시 심박수(RHR) 기반 밤낮 전환 회복도 판정
 */
export function computeRhrRecoveryAdvice(
  latestBpm?: number,
  baselineBpm?: number
): RhrRecoveryAdvice | null {
  if (!latestBpm || latestBpm < 35) return null;
  const base = baselineBpm && baselineBpm >= 35 ? baselineBpm : latestBpm;
  const deltaBpm = Math.round((latestBpm - base) * 10) / 10;

  if (deltaBpm >= 5) {
    return {
      latestBpm,
      baselineBpm: base,
      deltaBpm,
      status: 'fatigue',
      label: `피로 누적 (+${deltaBpm} bpm)`,
      message: `안정시 심박수가 평소(${base} bpm)보다 높습니다. 밤낮 전환 피로가 쌓였으니 오늘은 평소보다 30~60분 일찍 취침하고 카페인을 줄이세요.`,
    };
  }
  if (deltaBpm >= 3) {
    return {
      latestBpm,
      baselineBpm: base,
      deltaBpm,
      status: 'caution',
      label: `약간 피로 (+${deltaBpm} bpm)`,
      message: `심박수가 평소보다 소폭 높습니다. 수분 섭취를 늘리고 취침 전 휴식 시간을 확보하세요.`,
    };
  }
  return {
    latestBpm,
    baselineBpm: base,
    deltaBpm,
    status: 'good',
    label: '회복 양호',
    message: `안정시 심박수 ${latestBpm} bpm (평균 ${base} bpm) — 컨디션 회복이 안정적입니다.`,
  };
}

/**
 * Phase 3: 체중 연동 일일 수분 섭취 목표 (체중 × 33ml, 50ml 단위 반올림)
 */
export function computeHydrationGoalMl(weightKg: number): number {
  const safeWeight = Math.max(40, Math.min(160, weightKg || 70));
  return Math.round((safeWeight * 33) / 50) * 50;
}
