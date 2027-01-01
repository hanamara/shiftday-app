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
  sodium?: number;
  source: 'builtin' | 'openfoodfacts' | 'mfds' | 'custom';
  barcode?: string;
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
  source: FoodItem['source'];
}

export type TaxType = 'none' | 'freelancer_3_3' | 'insurance_4';

export interface Workplace {
  id: string;
  name: string;
  color: string;
  hourlyWage: number;
  hasNightAllowance: boolean; // 22:00~06:00 +0.5x
  hasWeeklyHolidayPay: boolean; // 주 15시간 이상 개근 시 주휴수당
  hasOvertimeAllowance: boolean; // 일 8시간 초과 +0.5x
  taxType: TaxType;
  customTaxRate?: number; // default 9.4% for insurance_4
  payDay: number; // 1~31
  prepMinutes: number; // 출근 준비 + 이동 시간
  defaultBreakMinutes: number;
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
}

export type AlarmSound = 'chime' | 'bell' | 'pulse';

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
  linkedShiftId?: string;
  lastTriggeredKey?: string;
}

export interface UserProfile {
  gender: 'male' | 'female';
  age: number;
  heightCm: number;
  weightKg: number;
  activityFactor: number; // 1.2 ~ 1.725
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
  macroRatios: {
    carbs: number;
    protein: number;
    fat: number;
  };
  mfdsApiKey: string;
  theme: 'dark' | 'light';
  profile: UserProfile;
}

export interface AppState {
  dayCycles: DayCycle[];
  activeCycleId: string | null;
  workplaces: Workplace[];
  shifts: WorkShift[];
  mealLogs: MealLog[];
  favoriteFoods: FoodItem[];
  customFoods: FoodItem[];
  alarms: Alarm[];
  settings: UserSettings;
}

export type TabKey = 'today' | 'work' | 'meals' | 'alarms' | 'settings';
