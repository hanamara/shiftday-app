export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type DayPhase = 'morning' | 'afternoon' | 'evening' | 'winddown' | 'overtime';

export interface DayCycle {
  id: string;
  wakeUpAt: string; // ISO string
  sleepStartAt?: string; // ISO string when user goes to sleep
  wokeNextAt?: string; // ISO string when next day begins (ends sleep)
  targetSleepHours: number;
  note?: string;
}

export interface MealScheduleItem {
  slot: Exclude<MealSlot, 'snack'>;
  label: string;
  offsetHours: number;
  recommendedAt: string; // ISO
  conflictShiftId?: string;
  conflictWorkplaceName?: string;
  conflictHint?: string;
}

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  category?: string;
  servingSize: number;
  servingUnit: string;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  sugar?: number;
  sodium?: number;
  source: 'builtin' | 'openfoodfacts' | 'mfds' | 'custom' | 'ai' | 'recipe' | 'samsung_health';
  barcode?: string;
}

export interface RecipeIngredient {
  id: string;
  foodName: string;
  servingLabel: string;
  servings: number;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  sugar?: number;
  sodium?: number;
}

export interface Recipe {
  id: string;
  name: string;
  servingsCount: number; // 이 레시피가 몇 인분인지 (기본 1)
  ingredients: RecipeIngredient[];
  totalCalories: number;
  totalCarbs: number;
  totalProtein: number;
  totalFat: number;
  totalSugar?: number;
  totalSodium?: number;
  memo?: string;
  createdAt: string;
}

export interface MealLog {
  id: string;
  dayCycleId: string;
  slot: MealSlot;
  eatenAt: string; // ISO
  foodName: string;
  brand?: string;
  servingLabel: string;
  servings: number;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  sugar?: number;
  sodium?: number;
  source: FoodItem['source'];
}

export type TaxType = 'none' | 'freelancer_3_3' | 'insurance_4';
export type EmployeeScale = 'over5' | 'under5';

export interface InsuranceOptions {
  includeNationalPension: boolean; // 국민연금 5.0% (2027)
  includeHealth: boolean; // 건강보험 3.595% + 장기요양(건보료의 13.90%)
  includeEmployment: boolean; // 고용보험 1.0% (2027)
  includeIncomeTax: boolean; // 근로소득세 + 지방소득세 (간이세액 근사)
}

export interface Workplace {
  id: string;
  name: string;
  color: string;
  hourlyWage: number;
  employeeScale: EmployeeScale; // 5인 이상(야간/연장 가산) vs 5인 미만
  hasNightAllowance: boolean; // 22:00~06:00 +0.5x
  hasWeeklyHolidayPay: boolean; // 주 15시간 이상 개근 시 법정 필수 주휴수당
  hasOvertimeAllowance: boolean; // 일 8시간 초과 +0.5x (5인 이상)
  taxType: TaxType;
  insuranceOptions?: InsuranceOptions;
  payDay: number; // 1~31
  prepMinutes: number; // 출근 준비 + 이동 시간
  defaultBreakMinutes: number;
  endedAt?: string; // "YYYY-MM-DD" 퇴사/해고일 (비어 있으면 재직 중)
}

export interface RecurringShiftRule {
  id: string;
  workplaceId: string;
  label?: string; // 예: "평일 야간 고정", "주말 미들"
  weekdays: number[]; // 0=일..6=토
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm" (endTime <= startTime이면 익일 야간)
  breakMinutes: number;
  effectiveFrom: string; // "YYYY-MM-DD"
  effectiveUntil?: string; // "YYYY-MM-DD" (비어 있으면 해고/퇴사 전까지 매달 적용)
  active: boolean;
}

export type ShiftStatus = 'scheduled' | 'completed' | 'absent';

export interface WorkShift {
  id: string;
  workplaceId: string;
  startAt: string; // ISO
  endAt: string; // ISO
  breakMinutes: number;
  status: ShiftStatus;
  memo?: string;
  ruleId?: string; // 규칙적 근무에서 생성/오버라이드된 경우 연결
  ruleDateKey?: string; // "YYYY-MM-DD" 오버라이드 기준일
  isOverrideDeleted?: boolean; // 규칙적 근무 중 특정일 휴무 처리
  isGenerated?: boolean; // 런타임 전개 여부 (저장되지 않는 가상 근무 표시)
}

export type AlarmSound = 'chime' | 'bell' | 'pulse';
export type AlarmMissionType = 'none' | 'triangle_count' | 'math';
export type MissionDifficulty = 'easy' | 'medium' | 'hard';

export interface Alarm {
  id: string;
  label: string;
  time: string; // "HH:mm"
  repeatDays: number[]; // 0=일..6=토; empty means one-shot
  targetDate?: string; // "YYYY-MM-DD" for one-shot
  enabled: boolean;
  autoStartDay: boolean;
  sound: AlarmSound;
  snoozeMinutes: number;
  missionType: AlarmMissionType;
  missionDifficulty: MissionDifficulty; // 하 / 중 / 상
  missionCount: number; // 맞출 문제 수 (1~3)
  linkedShiftId?: string;
  lastTriggeredKey?: string;
}

export type NutritionGoal = 'lose' | 'maintain' | 'gain';

export interface UserProfile {
  gender: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  activityFactor: number; // 1.2 ~ 1.725
  goal: NutritionGoal;
  bodyFatPercent?: number; // 앳플리/삼성헬스(헬스 커넥트)에서 연동된 체지방률(%)
  useKatchMcArdle?: boolean; // 체지방률 기반 정밀 BMR(Katch-McArdle) 사용 여부
}

export interface CalendarSyncSettings {
  enabled: boolean;
  selectedCalendarIds: string[]; // 비어 있으면 Google 기본 캘린더 자동 선택
  lastSyncedAt?: string;
}

export interface WeightHistoryEntry {
  weightKg: number;
  measuredAt: string; // ISO
  sourceApp?: string;
}

export interface BodyFatHistoryEntry {
  bodyFatPercent: number;
  measuredAt: string; // ISO
}

export interface DailyStepsEntry {
  dateKey: string; // YYYY-MM-DD
  steps: number;
}

export interface HealthExerciseEntry {
  title: string;
  durationMin: number;
  startAt: string; // ISO
}

export interface HealthSleepSession {
  id: string;
  startAt: string; // ISO
  endAt: string; // ISO
  durationMin: number;
  deepMin: number;
  remMin: number;
  lightMin: number;
  awakeMin: number;
  sourceApp?: string;
}

export interface HealthSyncSettings {
  enabled: boolean;
  autoApplyCalorieGoal: boolean;
  dynamicCaloriesEnabled?: boolean; // Phase 1: 걸음수·활동 소모 열량 기반 동적 목표 칼로리
  autoSuggestWakeFromSleep?: boolean; // Phase 2: 갤럭시 핏 수면 종료 시 기상(T0) 제안
  syncMealsToSamsungHealth?: boolean; // Phase 3: ShiftDay 식단 -> 삼성 헬스 역전송
  dismissedSleepWakeIso?: string;
  lastSyncedAt?: string;
  latestBodyFatPercent?: number;
  latestLeanBodyMassKg?: number;
  latestScaleBmrKcal?: number;
  latestMeasuredAt?: string;
  latestSourceApp?: string;
  weightHistory?: WeightHistoryEntry[];
  bodyFatHistory?: BodyFatHistoryEntry[];
  // Phase 1 Activity
  todaySteps?: number;
  todayActiveKcal?: number;
  todayExercises?: HealthExerciseEntry[];
  dailyStepsHistory?: DailyStepsEntry[];
  // Phase 2 Galaxy Fit Sleep & RHR
  sleepSessions?: HealthSleepSession[];
  latestRhrBpm?: number;
  baselineRhrBpm?: number;
  latestRhrAt?: string;
  // Phase 3 Hydration & Samsung Health Logged Meals
  todayWaterMl?: number;
  localWaterCycleId?: string;
  localWaterFallbackMl?: number;
  samsungFoods?: FoodItem[];
  cachedSearchFoods?: FoodItem[];
}

export interface UserSettings {
  targetSleepHours: number;
  mealOffsets: {
    breakfast: number;
    lunch: number;
    dinner: number;
  };
  caffeineCutoffBeforeSleepHours: number;
  dailyCalorieGoal: number;
  mfdsApiKey: string;
  geminiApiKey: string;
  theme: 'dark' | 'light';
  profile: UserProfile;
  calendarSync?: CalendarSyncSettings;
  healthSync?: HealthSyncSettings;
}

export type EventCategory = 'important' | 'appointment' | 'study' | 'other';

export interface PersonalEvent {
  id: string;
  title: string;
  startAt: string; // ISO
  endAt?: string; // ISO
  category: EventCategory;
  priority: 'high' | 'normal';
  prepMinutes: number; // 출근/외출 준비 시간 (취침 충돌 감지용)
  memo?: string;
  completed?: boolean;
  externalSource?: 'manual' | 'google_calendar' | 'gemini_share';
  externalId?: string;
  calendarName?: string;
}

export interface AppStateMeta {
  updatedAt: number;
  isSample?: boolean;
  schemaVersion?: number;
}

export interface AppState {
  dayCycles: DayCycle[];
  activeCycleId: string | null;
  workplaces: Workplace[];
  recurringRules: RecurringShiftRule[];
  shifts: WorkShift[];
  personalEvents: PersonalEvent[];
  mealLogs: MealLog[];
  favoriteFoods: FoodItem[];
  customFoods: FoodItem[];
  recipes: Recipe[];
  alarms: Alarm[];
  settings: UserSettings;
  meta?: AppStateMeta;
}

export type TabKey = 'today' | 'work' | 'meals' | 'alarms' | 'settings';
