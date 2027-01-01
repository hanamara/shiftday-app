import { useCallback, useEffect, useState } from 'react';
import type {
  Alarm,
  AppState,
  DayCycle,
  FoodItem,
  MealLog,
  PersonalEvent,
  Recipe,
  RecurringShiftRule,
  ShiftStatus,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import { addHours, addMinutes, toLocalDateKey } from '../utils/rhythm';
import { DEFAULT_INSURANCE_OPTIONS } from '../utils/payroll';
import { loadNativeApiKeysBackup, saveNativeApiKeysBackup } from '../utils/nativeAlarm';

const STORAGE_KEY = 'shiftday_app_state_v1';

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const DEFAULT_SETTINGS: UserSettings = {
  targetSleepHours: 7.5,
  mealOffsets: {
    breakfast: 1,
    lunch: 5.5,
    dinner: 10.5,
  },
  caffeineCutoffBeforeSleepHours: 6,
  dailyCalorieGoal: 2200,
  macroRatios: {
    carbs: 50,
    protein: 25,
    fat: 25,
  },
  mfdsApiKey: '',
  geminiApiKey: '',
  theme: 'dark',
  profile: {
    gender: 'male',
    age: 24,
    heightCm: 175,
    weightKg: 70,
    activityFactor: 1.375,
    goal: 'maintain',
  },
};

export function createSampleState(now: Date = new Date()): AppState {
  const activeWake = addHours(now, -4.5);
  const activeCycleId = 'cycle-active';

  const cycle3Wake = addHours(now, -29);
  const cycle3Sleep = addHours(cycle3Wake, 16.5);
  const cycle2Wake = addHours(now, -52);
  const cycle2Sleep = addHours(cycle2Wake, 15.5);
  const cycle1Wake = addHours(now, -77);
  const cycle1Sleep = addHours(cycle1Wake, 17);

  const dayCycles: DayCycle[] = [
    {
      id: 'cycle-1',
      wakeUpAt: cycle1Wake.toISOString(),
      sleepStartAt: cycle1Sleep.toISOString(),
      wokeNextAt: cycle2Wake.toISOString(),
      targetSleepHours: 7.5,
    },
    {
      id: 'cycle-2',
      wakeUpAt: cycle2Wake.toISOString(),
      sleepStartAt: cycle2Sleep.toISOString(),
      wokeNextAt: cycle3Wake.toISOString(),
      targetSleepHours: 7.5,
    },
    {
      id: 'cycle-3',
      wakeUpAt: cycle3Wake.toISOString(),
      sleepStartAt: cycle3Sleep.toISOString(),
      wokeNextAt: activeWake.toISOString(),
      targetSleepHours: 7.5,
    },
    {
      id: activeCycleId,
      wakeUpAt: activeWake.toISOString(),
      targetSleepHours: 7.5,
    },
  ];

  const wpNight: Workplace = {
    id: 'wp-night-1',
    name: '야간 편의점',
    color: '#6366f1',
    hourlyWage: 10320,
    employeeScale: 'over5',
    hasNightAllowance: true,
    hasWeeklyHolidayPay: true,
    hasOvertimeAllowance: false,
    taxType: 'insurance_4',
    insuranceOptions: { ...DEFAULT_INSURANCE_OPTIONS },
    payDay: 10,
    prepMinutes: 50,
    defaultBreakMinutes: 60,
  };

  const wpCafe: Workplace = {
    id: 'wp-cafe-2',
    name: '주말 카페 (5인 미만)',
    color: '#f59e0b',
    hourlyWage: 10500,
    employeeScale: 'under5',
    hasNightAllowance: false,
    hasWeeklyHolidayPay: true,
    hasOvertimeAllowance: false,
    taxType: 'freelancer_3_3',
    payDay: 15,
    prepMinutes: 60,
    defaultBreakMinutes: 30,
  };

  const monthFirstKey = toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), 1));

  const recurringRules: RecurringShiftRule[] = [
    {
      id: 'rule-night-1',
      workplaceId: wpNight.id,
      label: '월·수·금 야간 고정',
      weekdays: [1, 3, 5],
      startTime: '22:00',
      endTime: '06:00',
      breakMinutes: 60,
      effectiveFrom: monthFirstKey,
      active: true,
    },
    {
      id: 'rule-cafe-1',
      workplaceId: wpCafe.id,
      label: '일요일 오후 고정',
      weekdays: [0],
      startTime: '13:00',
      endTime: '19:00',
      breakMinutes: 30,
      effectiveFrom: monthFirstKey,
      active: true,
    },
  ];

  const mealLogs: MealLog[] = [
    {
      id: 'meal-sample-1',
      dayCycleId: activeCycleId,
      slot: 'breakfast',
      eatenAt: addHours(activeWake, 1.2).toISOString(),
      foodName: '참치마요 삼각김밥',
      brand: '편의점',
      servingLabel: '110g (1개)',
      servings: 1,
      calories: 210,
      carbs: 33,
      protein: 5,
      fat: 6.5,
      source: 'builtin',
    },
    {
      id: 'meal-sample-2',
      dayCycleId: activeCycleId,
      slot: 'breakfast',
      eatenAt: addHours(activeWake, 1.25).toISOString(),
      foodName: '감동란 / 반숙 계란 (2구)',
      brand: '편의점',
      servingLabel: '100g (2개)',
      servings: 1,
      calories: 140,
      carbs: 1,
      protein: 12,
      fat: 9.5,
      source: 'builtin',
    },
  ];

  const sampleRecipes: Recipe[] = [
    {
      id: 'recipe-sample-1',
      name: '자취 고단백 닭가슴살 계란볶음밥',
      servingsCount: 1,
      ingredients: [
        { id: 'ing-1', foodName: '즉석밥 햇반 (210g)', servingLabel: '210g', servings: 1, calories: 315, carbs: 69, protein: 5.5, fat: 1 },
        { id: 'ing-2', foodName: '편의점 훈제 닭가슴살', servingLabel: '100g', servings: 1, calories: 125, carbs: 2, protein: 24, fat: 2 },
        { id: 'ing-3', foodName: '계란후라이', servingLabel: '60g (1개)', servings: 2, calories: 210, carbs: 2, protein: 14, fat: 16 },
      ],
      totalCalories: 650,
      totalCarbs: 73,
      totalProtein: 43.5,
      totalFat: 19,
      memo: '간장 1스푼 + 참기름 약간 추가',
      createdAt: now.toISOString(),
    },
  ];

  const recWake = addMinutes(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 22, 0), -50);
  const recHH = String(recWake.getHours()).padStart(2, '0');
  const recMM = String(recWake.getMinutes()).padStart(2, '0');

  const alarms: Alarm[] = [
    {
      id: 'alarm-sample-1',
      label: '야간 편의점 출근 기상 (삼각형 세기)',
      time: `${recHH}:${recMM}`,
      repeatDays: [1, 3, 5],
      enabled: false,
      autoStartDay: true,
      sound: 'chime',
      snoozeMinutes: 5,
      missionType: 'triangle_count',
      missionDifficulty: 'medium',
      missionCount: 1,
    },
  ];

  return {
    dayCycles,
    activeCycleId,
    workplaces: [wpNight, wpCafe],
    recurringRules,
    shifts: [],
    personalEvents: [],
    mealLogs,
    favoriteFoods: [],
    customFoods: [],
    recipes: sampleRecipes,
    alarms,
    quizProgress: { missedCounts: {}, solvedTotal: 0, correctStreak: 0 },
    settings: DEFAULT_SETTINGS,
  };
}

export function createEmptyState(): AppState {
  return {
    dayCycles: [],
    activeCycleId: null,
    workplaces: [],
    recurringRules: [],
    shifts: [],
    personalEvents: [],
    mealLogs: [],
    favoriteFoods: [],
    customFoods: [],
    recipes: [],
    alarms: [],
    quizProgress: { missedCounts: {}, solvedTotal: 0, correctStreak: 0 },
    settings: DEFAULT_SETTINGS,
  };
}

function migrateWorkplace(w: Partial<Workplace>): Workplace {
  const employeeScale = w.employeeScale ?? (w.hasNightAllowance ? 'over5' : 'under5');
  return {
    id: w.id ?? generateId('wp'),
    name: w.name ?? '알바처',
    color: w.color ?? '#6366f1',
    hourlyWage: w.hourlyWage ?? 10320,
    employeeScale,
    hasNightAllowance: w.hasNightAllowance ?? employeeScale === 'over5',
    hasWeeklyHolidayPay: w.hasWeeklyHolidayPay ?? true,
    hasOvertimeAllowance: w.hasOvertimeAllowance ?? false,
    taxType: w.taxType ?? 'none',
    insuranceOptions: { ...DEFAULT_INSURANCE_OPTIONS, ...(w.insuranceOptions ?? {}) },
    customTaxRate: w.customTaxRate,
    payDay: w.payDay ?? 10,
    prepMinutes: w.prepMinutes ?? 50,
    defaultBreakMinutes: w.defaultBreakMinutes ?? 30,
    endedAt: w.endedAt,
  };
}

function migrateAlarm(a: Partial<Alarm>): Alarm {
  const rawMission = String(a.missionType ?? 'none');
  const missionType: Alarm['missionType'] =
    rawMission === 'electrical_quiz' || rawMission === 'triangle_count'
      ? 'triangle_count'
      : rawMission === 'math'
      ? 'math'
      : 'none';

  return {
    id: a.id ?? generateId('alarm'),
    label: a.label ?? '기상 알람',
    time: a.time ?? '08:00',
    repeatDays: Array.isArray(a.repeatDays) ? a.repeatDays : [],
    targetDate: a.targetDate,
    enabled: Boolean(a.enabled),
    autoStartDay: a.autoStartDay ?? true,
    sound: a.sound ?? 'chime',
    snoozeMinutes: a.snoozeMinutes ?? 5,
    missionType,
    missionDifficulty: a.missionDifficulty ?? 'medium',
    missionCount: a.missionCount ?? 1,
    linkedShiftId: a.linkedShiftId,
    lastTriggeredKey: a.lastTriggeredKey,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSampleState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      dayCycles: Array.isArray(parsed.dayCycles) ? parsed.dayCycles : [],
      activeCycleId: parsed.activeCycleId ?? null,
      workplaces: Array.isArray(parsed.workplaces) ? parsed.workplaces.map(migrateWorkplace) : [],
      recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
      personalEvents: Array.isArray(parsed.personalEvents) ? parsed.personalEvents : [],
      mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : [],
      favoriteFoods: Array.isArray(parsed.favoriteFoods) ? parsed.favoriteFoods : [],
      customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
      recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
      alarms: Array.isArray(parsed.alarms) ? parsed.alarms.map(migrateAlarm) : [],
      quizProgress: parsed.quizProgress ?? { missedCounts: {}, solvedTotal: 0, correctStreak: 0 },
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        mealOffsets: {
          ...DEFAULT_SETTINGS.mealOffsets,
          ...(parsed.settings?.mealOffsets ?? {}),
        },
        macroRatios: {
          ...DEFAULT_SETTINGS.macroRatios,
          ...(parsed.settings?.macroRatios ?? {}),
        },
        profile: {
          ...DEFAULT_SETTINGS.profile,
          ...(parsed.settings?.profile ?? {}),
        },
      },
    };
  } catch {
    return createSampleState();
  }
}

export function useAppStore() {
  const [state, setState] = useState<AppState>(() => loadState());

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Dual-backup API keys into Android native SharedPreferences & auto-restore on launch
  useEffect(() => {
    let active = true;
    void loadNativeApiKeysBackup().then((backup) => {
      if (!active) return;
      if ((backup.mfdsApiKey && !state.settings.mfdsApiKey) || (backup.geminiApiKey && !state.settings.geminiApiKey)) {
        setState((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            mfdsApiKey: prev.settings.mfdsApiKey || backup.mfdsApiKey || '',
            geminiApiKey: prev.settings.geminiApiKey || backup.geminiApiKey || '',
          },
        }));
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state.settings.mfdsApiKey || state.settings.geminiApiKey) {
      void saveNativeApiKeysBackup({
        mfdsApiKey: state.settings.mfdsApiKey,
        geminiApiKey: state.settings.geminiApiKey,
      });
    }
  }, [state.settings.mfdsApiKey, state.settings.geminiApiKey]);

  useEffect(() => {
    const html = document.documentElement;
    if (state.settings.theme === 'light') {
      html.classList.remove('dark');
      html.classList.add('light');
    } else {
      html.classList.remove('light');
      html.classList.add('dark');
    }
  }, [state.settings.theme]);

  const activeCycle =
    state.dayCycles.find((c) => c.id === state.activeCycleId) ??
    state.dayCycles[state.dayCycles.length - 1] ??
    null;

  const startNewDay = useCallback((wakeDate: Date = new Date()) => {
    const wakeIso = wakeDate.toISOString();
    setState((prev) => {
      const updatedCycles = prev.dayCycles.map((c) => {
        if (c.id === prev.activeCycleId && !c.wokeNextAt) {
          return { ...c, wokeNextAt: wakeIso };
        }
        return c;
      });
      const newCycle: DayCycle = {
        id: generateId('cycle'),
        wakeUpAt: wakeIso,
        targetSleepHours: prev.settings.targetSleepHours,
      };
      return {
        ...prev,
        dayCycles: [...updatedCycles, newCycle],
        activeCycleId: newCycle.id,
      };
    });
  }, []);

  const adjustActiveWakeTime = useCallback((newWakeIso: string) => {
    setState((prev) => {
      if (!prev.activeCycleId) return prev;
      return {
        ...prev,
        dayCycles: prev.dayCycles.map((c) =>
          c.id === prev.activeCycleId ? { ...c, wakeUpAt: newWakeIso } : c
        ),
      };
    });
  }, []);

  const startSleep = useCallback((sleepDate: Date = new Date()) => {
    const sleepIso = sleepDate.toISOString();
    setState((prev) => {
      if (!prev.activeCycleId) return prev;
      return {
        ...prev,
        dayCycles: prev.dayCycles.map((c) =>
          c.id === prev.activeCycleId ? { ...c, sleepStartAt: sleepIso } : c
        ),
      };
    });
  }, []);

  const cancelSleep = useCallback(() => {
    setState((prev) => {
      if (!prev.activeCycleId) return prev;
      return {
        ...prev,
        dayCycles: prev.dayCycles.map((c) =>
          c.id === prev.activeCycleId ? { ...c, sleepStartAt: undefined } : c
        ),
      };
    });
  }, []);

  // Workplaces
  const addWorkplace = useCallback((wp: Omit<Workplace, 'id'>) => {
    const created: Workplace = { ...wp, id: generateId('wp') };
    setState((prev) => ({ ...prev, workplaces: [...prev.workplaces, created] }));
    return created;
  }, []);

  const updateWorkplace = useCallback((id: string, patch: Partial<Workplace>) => {
    setState((prev) => ({
      ...prev,
      workplaces: prev.workplaces.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  }, []);

  const deleteWorkplace = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      workplaces: prev.workplaces.filter((w) => w.id !== id),
      recurringRules: prev.recurringRules.filter((r) => r.workplaceId !== id),
      shifts: prev.shifts.filter((s) => s.workplaceId !== id),
    }));
  }, []);

  // Recurring Shift Rules
  const addRecurringRule = useCallback((rule: Omit<RecurringShiftRule, 'id'>) => {
    const created: RecurringShiftRule = { ...rule, id: generateId('rule') };
    setState((prev) => ({ ...prev, recurringRules: [...prev.recurringRules, created] }));
    return created;
  }, []);

  const updateRecurringRule = useCallback((id: string, patch: Partial<RecurringShiftRule>) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }, []);

  const deleteRecurringRule = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.filter((r) => r.id !== id),
      shifts: prev.shifts.filter((s) => s.ruleId !== id),
    }));
  }, []);

  // Shifts (Standalone + Recurring Override)
  const addShift = useCallback((shift: Omit<WorkShift, 'id'>) => {
    const created: WorkShift = { ...shift, id: generateId('sh') };
    setState((prev) => ({ ...prev, shifts: [...prev.shifts, created] }));
    return created;
  }, []);

  const updateShift = useCallback((id: string, patch: Partial<WorkShift>) => {
    setState((prev) => ({
      ...prev,
      shifts: prev.shifts.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }, []);

  const overrideRecurringShift = useCallback(
    (generatedShift: WorkShift, patch: { status?: ShiftStatus; isOverrideDeleted?: boolean }) => {
      if (!generatedShift.ruleId || !generatedShift.ruleDateKey) return;
      setState((prev) => {
        const existingIdx = prev.shifts.findIndex(
          (s) => s.ruleId === generatedShift.ruleId && s.ruleDateKey === generatedShift.ruleDateKey
        );
        if (existingIdx >= 0) {
          const nextShifts = [...prev.shifts];
          nextShifts[existingIdx] = { ...nextShifts[existingIdx], ...patch };
          return { ...prev, shifts: nextShifts };
        }
        const created: WorkShift = {
          ...generatedShift,
          id: generateId('ov'),
          isGenerated: false,
          ...patch,
        };
        return { ...prev, shifts: [...prev.shifts, created] };
      });
    },
    []
  );

  const deleteShift = useCallback((shift: WorkShift) => {
    if (shift.ruleId && shift.ruleDateKey) {
      // Mark this single occurrence of recurring rule as deleted/skipped
      setState((prev) => {
        const existingIdx = prev.shifts.findIndex(
          (s) => s.ruleId === shift.ruleId && s.ruleDateKey === shift.ruleDateKey
        );
        if (existingIdx >= 0) {
          const next = [...prev.shifts];
          next[existingIdx] = { ...next[existingIdx], isOverrideDeleted: true };
          return { ...prev, shifts: next };
        }
        return {
          ...prev,
          shifts: [
            ...prev.shifts,
            { ...shift, id: generateId('ov'), isGenerated: false, isOverrideDeleted: true },
          ],
        };
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      shifts: prev.shifts.filter((s) => s.id !== shift.id),
    }));
  }, []);

  // Personal Important Events
  const addPersonalEvent = useCallback((ev: Omit<PersonalEvent, 'id'>) => {
    const created: PersonalEvent = { ...ev, id: generateId('ev') };
    setState((prev) => ({ ...prev, personalEvents: [...prev.personalEvents, created] }));
    return created;
  }, []);

  const updatePersonalEvent = useCallback((id: string, patch: Partial<PersonalEvent>) => {
    setState((prev) => ({
      ...prev,
      personalEvents: prev.personalEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }, []);

  const deletePersonalEvent = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      personalEvents: prev.personalEvents.filter((e) => e.id !== id),
    }));
  }, []);

  // Meals, Foods & Recipes
  const addMealLog = useCallback((log: Omit<MealLog, 'id'>) => {
    const created: MealLog = { ...log, id: generateId('meal') };
    setState((prev) => ({ ...prev, mealLogs: [...prev.mealLogs, created] }));
  }, []);

  const deleteMealLog = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      mealLogs: prev.mealLogs.filter((m) => m.id !== id),
    }));
  }, []);

  const toggleFavoriteFood = useCallback((food: FoodItem) => {
    setState((prev) => {
      const exists = prev.favoriteFoods.some((f) => f.id === food.id);
      return {
        ...prev,
        favoriteFoods: exists
          ? prev.favoriteFoods.filter((f) => f.id !== food.id)
          : [food, ...prev.favoriteFoods],
      };
    });
  }, []);

  const addCustomFood = useCallback((food: Omit<FoodItem, 'id' | 'source'>, source: FoodItem['source'] = 'custom') => {
    const created: FoodItem = { ...food, id: generateId(source), source };
    setState((prev) => ({
      ...prev,
      customFoods: [created, ...prev.customFoods],
    }));
    return created;
  }, []);

  const deleteCustomFood = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      customFoods: prev.customFoods.filter((f) => f.id !== id),
    }));
  }, []);

  const addRecipe = useCallback((recipe: Omit<Recipe, 'id' | 'createdAt'>) => {
    const created: Recipe = {
      ...recipe,
      id: generateId('rcp'),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      recipes: [created, ...prev.recipes],
    }));
    return created;
  }, []);

  const deleteRecipe = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      recipes: prev.recipes.filter((r) => r.id !== id),
    }));
  }, []);

  // Alarms & Quiz Progress
  const addAlarm = useCallback((alarm: Omit<Alarm, 'id'>) => {
    const created: Alarm = { ...alarm, id: generateId('alarm') };
    setState((prev) => ({ ...prev, alarms: [...prev.alarms, created] }));
    return created;
  }, []);

  const updateAlarm = useCallback((id: string, patch: Partial<Alarm>) => {
    setState((prev) => ({
      ...prev,
      alarms: prev.alarms.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  }, []);

  const deleteAlarm = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      alarms: prev.alarms.filter((a) => a.id !== id),
    }));
  }, []);

  const recordQuizResult = useCallback((questionId: string, correct: boolean) => {
    setState((prev) => {
      const cur = prev.quizProgress.missedCounts[questionId] ?? 0;
      const nextCount = correct ? Math.max(0, cur - 1) : Math.min(10, cur + 1);
      return {
        ...prev,
        quizProgress: {
          missedCounts: { ...prev.quizProgress.missedCounts, [questionId]: nextCount },
          solvedTotal: prev.quizProgress.solvedTotal + (correct ? 1 : 0),
          correctStreak: correct ? prev.quizProgress.correctStreak + 1 : 0,
        },
      };
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
        mealOffsets: patch.mealOffsets
          ? { ...prev.settings.mealOffsets, ...patch.mealOffsets }
          : prev.settings.mealOffsets,
        macroRatios: patch.macroRatios
          ? { ...prev.settings.macroRatios, ...patch.macroRatios }
          : prev.settings.macroRatios,
        profile: patch.profile
          ? { ...prev.settings.profile, ...patch.profile }
          : prev.settings.profile,
      },
    }));
  }, []);

  const exportDataJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importDataJson = useCallback((rawJson: string): boolean => {
    try {
      const parsed = JSON.parse(rawJson) as AppState;
      if (!parsed || !Array.isArray(parsed.dayCycles) || !parsed.settings) {
        return false;
      }
      setState({
        ...createEmptyState(),
        ...parsed,
        workplaces: (parsed.workplaces ?? []).map(migrateWorkplace),
        alarms: (parsed.alarms ?? []).map(migrateAlarm),
        settings: {
          ...DEFAULT_SETTINGS,
          ...parsed.settings,
          profile: { ...DEFAULT_SETTINGS.profile, ...(parsed.settings.profile ?? {}) },
        },
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetToEmpty = useCallback(() => {
    setState((prev) => ({
      ...createEmptyState(),
      // Keep API keys even on reset so user doesn't lose them accidentally!
      settings: {
        ...DEFAULT_SETTINGS,
        mfdsApiKey: prev.settings.mfdsApiKey,
        geminiApiKey: prev.settings.geminiApiKey,
      },
    }));
  }, []);

  const resetToSample = useCallback(() => {
    setState((prev) => {
      const sample = createSampleState();
      return {
        ...sample,
        settings: {
          ...sample.settings,
          mfdsApiKey: prev.settings.mfdsApiKey,
          geminiApiKey: prev.settings.geminiApiKey,
        },
      };
    });
  }, []);

  return {
    state,
    activeCycle,
    startNewDay,
    adjustActiveWakeTime,
    startSleep,
    cancelSleep,
    addWorkplace,
    updateWorkplace,
    deleteWorkplace,
    addRecurringRule,
    updateRecurringRule,
    deleteRecurringRule,
    addShift,
    updateShift,
    overrideRecurringShift,
    deleteShift,
    addPersonalEvent,
    updatePersonalEvent,
    deletePersonalEvent,
    addMealLog,
    deleteMealLog,
    toggleFavoriteFood,
    addCustomFood,
    deleteCustomFood,
    addRecipe,
    deleteRecipe,
    addAlarm,
    updateAlarm,
    deleteAlarm,
    recordQuizResult,
    updateSettings,
    exportDataJson,
    importDataJson,
    resetToEmpty,
    resetToSample,
  };
}
