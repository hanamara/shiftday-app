import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Alarm,
  AppState,
  CalendarSyncSettings,
  DayCycle,
  FoodItem,
  HealthSyncSettings,
  MealLog,
  PersonalEvent,
  Recipe,
  RecurringShiftRule,
  ShiftStatus,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import { addHours, addMinutes, computeNutritionRecommendation, toLocalDateKey } from '../utils/rhythm';
import {
  writeMealToHealthConnect,
  writeWaterToHealthConnect,
  type FullHealthSnapshot,
} from '../utils/healthConnect';
import { DEFAULT_INSURANCE_OPTIONS } from '../utils/payroll';
import { loadNativeApiKeysBackup, saveNativeApiKeysBackup } from '../utils/nativeAlarm';
import {
  isNativeStateStorageAvailable,
  loadNativeAppState,
  saveNativeAppState,
} from '../utils/nativeStateStorage';

const STORAGE_KEY = 'shiftday_app_state_v1';
const CURRENT_SCHEMA_VERSION = 4;

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const DEFAULT_CALENDAR_SYNC: CalendarSyncSettings = {
  enabled: false,
  selectedCalendarIds: [],
};

export const DEFAULT_HEALTH_SYNC: HealthSyncSettings = {
  enabled: false,
  autoApplyCalorieGoal: true,
  dynamicCaloriesEnabled: true,
  autoSuggestWakeFromSleep: true,
  syncMealsToSamsungHealth: false,
};

export const DEFAULT_SETTINGS: UserSettings = {
  targetSleepHours: 7.5,
  mealOffsets: {
    breakfast: 1,
    lunch: 5.5,
    dinner: 10.5,
  },
  caffeineCutoffBeforeSleepHours: 6,
  dailyCalorieGoal: 2200,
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
    useKatchMcArdle: true,
  },
  calendarSync: { ...DEFAULT_CALENDAR_SYNC },
  healthSync: { ...DEFAULT_HEALTH_SYNC },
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
    settings: DEFAULT_SETTINGS,
    meta: {
      updatedAt: 0,
      isSample: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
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
    settings: DEFAULT_SETTINGS,
    meta: {
      updatedAt: Date.now(),
      isSample: false,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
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

function looksLikeUntouchedSample(parsed: Partial<AppState>): boolean {
  if (parsed.meta && typeof parsed.meta.isSample === 'boolean') {
    return parsed.meta.isSample;
  }
  const hasKeys = Boolean(parsed.settings?.mfdsApiKey || parsed.settings?.geminiApiKey);
  if (hasKeys) return false;
  const wps = parsed.workplaces ?? [];
  const meals = parsed.mealLogs ?? [];
  const events = parsed.personalEvents ?? [];
  const shifts = parsed.shifts ?? [];
  const customs = parsed.customFoods ?? [];
  return (
    parsed.activeCycleId === 'cycle-active' &&
    wps.length === 2 &&
    wps[0]?.id === 'wp-night-1' &&
    meals.length === 2 &&
    meals[0]?.id === 'meal-sample-1' &&
    events.length === 0 &&
    shifts.length === 0 &&
    customs.length === 0
  );
}

export function normalizeParsedState(parsed: Partial<AppState>, fallbackUpdatedAt = 1): AppState {
  const isSample = looksLikeUntouchedSample(parsed);
  const updatedAt =
    typeof parsed.meta?.updatedAt === 'number' && parsed.meta.updatedAt > 0
      ? parsed.meta.updatedAt
      : isSample
      ? 0
      : fallbackUpdatedAt;

  const dayCycles = Array.isArray(parsed.dayCycles) ? parsed.dayCycles : [];
  const rawActiveId = parsed.activeCycleId ?? null;
  const resolvedActiveId =
    rawActiveId && dayCycles.some((c) => c.id === rawActiveId)
      ? rawActiveId
      : dayCycles.length > 0
      ? dayCycles[dayCycles.length - 1].id
      : null;

  return {
    dayCycles,
    activeCycleId: resolvedActiveId,
    workplaces: Array.isArray(parsed.workplaces) ? parsed.workplaces.map(migrateWorkplace) : [],
    recurringRules: Array.isArray(parsed.recurringRules) ? parsed.recurringRules : [],
    shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
    personalEvents: Array.isArray(parsed.personalEvents) ? parsed.personalEvents : [],
    mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : [],
    favoriteFoods: Array.isArray(parsed.favoriteFoods) ? parsed.favoriteFoods : [],
    customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
    recipes: Array.isArray(parsed.recipes) ? parsed.recipes : [],
    alarms: Array.isArray(parsed.alarms) ? parsed.alarms.map(migrateAlarm) : [],
    settings: {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
      mealOffsets: {
        ...DEFAULT_SETTINGS.mealOffsets,
        ...(parsed.settings?.mealOffsets ?? {}),
      },
      profile: {
        ...DEFAULT_SETTINGS.profile,
        ...(parsed.settings?.profile ?? {}),
      },
      calendarSync: {
        ...DEFAULT_CALENDAR_SYNC,
        ...(parsed.settings?.calendarSync ?? {}),
      },
      healthSync: {
        ...DEFAULT_HEALTH_SYNC,
        ...(parsed.settings?.healthSync ?? {}),
      },
    },
    meta: {
      updatedAt,
      isSample,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
  };
}

function loadInitialLocalState(): { state: AppState; hasLocalRecord: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: createSampleState(), hasLocalRecord: false };
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') {
      return { state: createSampleState(), hasLocalRecord: false };
    }
    return {
      state: normalizeParsedState(parsed, 1),
      hasLocalRecord: true,
    };
  } catch {
    return { state: createSampleState(), hasLocalRecord: false };
  }
}

export function useAppStore() {
  const initialRef = useRef<{ state: AppState; hasLocalRecord: boolean } | null>(null);
  if (!initialRef.current) {
    initialRef.current = loadInitialLocalState();
  }

  const [state, rawSetState] = useState<AppState>(() => initialRef.current!.state);
  const [isHydrated, setIsHydrated] = useState<boolean>(() => !isNativeStateStorageAvailable());
  const [lastNativeSavedAt, setLastNativeSavedAt] = useState<number>(0);

  const isHydratedRef = useRef<boolean>(!isNativeStateStorageAvailable());
  const latestStateRef = useRef<AppState>(state);
  latestStateRef.current = state;

  // Wrapped state setter that always stamps meta.updatedAt & marks user data non-sample
  const commitState = useCallback(
    (updater: (prev: AppState) => AppState, opts?: { isSample?: boolean }) => {
      rawSetState((prev) => {
        const next = updater(prev);
        const nowMs = Date.now();
        return {
          ...next,
          meta: {
            updatedAt: nowMs,
            isSample: opts?.isSample ?? false,
            schemaVersion: CURRENT_SCHEMA_VERSION,
          },
        };
      });
    },
    []
  );

  // Explicit flush to localStorage + Android atomic native file + API key SharedPreferences
  const flushNow = useCallback(async (): Promise<boolean> => {
    const current = latestStateRef.current;
    const updatedAt = current.meta?.updatedAt || Date.now();
    const json = JSON.stringify(current);

    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch {
      // ignore quota errors
    }

    if (current.settings.mfdsApiKey || current.settings.geminiApiKey) {
      void saveNativeApiKeysBackup({
        mfdsApiKey: current.settings.mfdsApiKey,
        geminiApiKey: current.settings.geminiApiKey,
      });
    }

    if (isNativeStateStorageAvailable() && isHydratedRef.current) {
      const ok = await saveNativeAppState(json, updatedAt);
      if (ok) {
        setLastNativeSavedAt(updatedAt);
      }
      return ok;
    }
    return true;
  }, []);

  // 1. Hydrate & reconcile from Android native atomic file storage BEFORE allowing native writes!
  useEffect(() => {
    let active = true;
    const nativeAvailable = isNativeStateStorageAvailable();

    const hydrate = async () => {
      try {
        const [nativeLoaded, keyBackup] = await Promise.all([
          nativeAvailable ? loadNativeAppState() : Promise.resolve(null),
          loadNativeApiKeysBackup(),
        ]);
        if (!active) return;

        const localCurrent = latestStateRef.current;
        const localHasRecord = initialRef.current?.hasLocalRecord ?? false;
        const localIsSample = Boolean(localCurrent.meta?.isSample);
        const localUpdatedAt = localCurrent.meta?.updatedAt ?? 0;

        let chosen: AppState = localCurrent;
        let shouldWriteBackToNative = false;

        if (nativeLoaded && nativeLoaded.exists && nativeLoaded.stateJson) {
          try {
            const parsedNative = JSON.parse(nativeLoaded.stateJson) as Partial<AppState>;
            const nativeState = normalizeParsedState(
              parsedNative,
              nativeLoaded.updatedAtMs || Date.now()
            );
            const nativeIsSample = Boolean(nativeState.meta?.isSample);
            const nativeUpdatedAt = Math.max(
              nativeState.meta?.updatedAt ?? 0,
              nativeLoaded.updatedAtMs ?? 0
            );

            // Reconcile: prefer real (non-sample) user data, and among real data prefer newest updatedAt!
            if (!localHasRecord || (localIsSample && !nativeIsSample)) {
              chosen = nativeState;
            } else if (!nativeIsSample && localIsSample) {
              chosen = nativeState;
            } else if (!nativeIsSample && !localIsSample) {
              if (nativeUpdatedAt >= localUpdatedAt) {
                chosen = nativeState;
              } else {
                chosen = localCurrent;
                shouldWriteBackToNative = true;
              }
            } else {
              chosen = nativeState;
            }

            // Preserve API keys from whichever copy has them
            const mergedMfds =
              chosen.settings.mfdsApiKey ||
              localCurrent.settings.mfdsApiKey ||
              nativeState.settings.mfdsApiKey ||
              keyBackup.mfdsApiKey ||
              '';
            const mergedGemini =
              chosen.settings.geminiApiKey ||
              localCurrent.settings.geminiApiKey ||
              nativeState.settings.geminiApiKey ||
              keyBackup.geminiApiKey ||
              '';

            chosen = {
              ...chosen,
              settings: {
                ...chosen.settings,
                mfdsApiKey: mergedMfds,
                geminiApiKey: mergedGemini,
              },
            };

            setLastNativeSavedAt(nativeUpdatedAt || Date.now());
          } catch {
            shouldWriteBackToNative = true;
          }
        } else {
          // First launch after upgrading from v2.3 -> v2.4: native file does not exist yet!
          // Restore any native API key backup and immediately save current local state to native disk.
          if (
            (keyBackup.mfdsApiKey && !chosen.settings.mfdsApiKey) ||
            (keyBackup.geminiApiKey && !chosen.settings.geminiApiKey)
          ) {
            chosen = {
              ...chosen,
              settings: {
                ...chosen.settings,
                mfdsApiKey: chosen.settings.mfdsApiKey || keyBackup.mfdsApiKey || '',
                geminiApiKey: chosen.settings.geminiApiKey || keyBackup.geminiApiKey || '',
              },
            };
          }
          if (nativeAvailable) {
            shouldWriteBackToNative = true;
          }
        }

        latestStateRef.current = chosen;
        rawSetState(chosen);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(chosen));
        } catch {
          // ignore
        }

        isHydratedRef.current = true;
        setIsHydrated(true);

        if (shouldWriteBackToNative && nativeAvailable) {
          const ts = chosen.meta?.updatedAt || Date.now();
          const ok = await saveNativeAppState(JSON.stringify(chosen), ts);
          if (ok && active) setLastNativeSavedAt(ts);
        }
      } catch {
        if (!active) return;
        isHydratedRef.current = true;
        setIsHydrated(true);
      }
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  // 2. Persist to BOTH localStorage and Android native atomic disk on every change (after hydration)
  useEffect(() => {
    if (!isHydratedRef.current) return;
    const json = JSON.stringify(state);
    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch {
      // ignore quota errors
    }

    if (isNativeStateStorageAvailable()) {
      const ts = state.meta?.updatedAt || Date.now();
      void saveNativeAppState(json, ts).then((ok) => {
        if (ok) setLastNativeSavedAt(ts);
      });
    }
  }, [state, isHydrated]);

  // 3. Always mirror API keys into native SharedPreferences too
  useEffect(() => {
    if (!isHydratedRef.current) return;
    if (state.settings.mfdsApiKey || state.settings.geminiApiKey) {
      void saveNativeApiKeysBackup({
        mfdsApiKey: state.settings.mfdsApiKey,
        geminiApiKey: state.settings.geminiApiKey,
      });
    }
  }, [state.settings.mfdsApiKey, state.settings.geminiApiKey, isHydrated]);

  // 4. Flush to native disk whenever app goes to background or closes
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') {
        void flushNow();
      }
    };
    const onPageHide = () => {
      void flushNow();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('blur', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('blur', onPageHide);
    };
  }, [flushNow]);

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

  const startNewDay = useCallback(
    (wakeDate: Date = new Date()) => {
      const wakeIso = wakeDate.toISOString();
      commitState((prev) => {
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
    },
    [commitState]
  );

  const adjustActiveWakeTime = useCallback(
    (newWakeIso: string) => {
      commitState((prev) => {
        if (!prev.activeCycleId) return prev;
        return {
          ...prev,
          dayCycles: prev.dayCycles.map((c) =>
            c.id === prev.activeCycleId ? { ...c, wakeUpAt: newWakeIso } : c
          ),
        };
      });
    },
    [commitState]
  );

  const startSleep = useCallback(
    (sleepDate: Date = new Date()) => {
      const sleepIso = sleepDate.toISOString();
      commitState((prev) => {
        if (!prev.activeCycleId) return prev;
        return {
          ...prev,
          dayCycles: prev.dayCycles.map((c) =>
            c.id === prev.activeCycleId ? { ...c, sleepStartAt: sleepIso } : c
          ),
        };
      });
    },
    [commitState]
  );

  const cancelSleep = useCallback(() => {
    commitState((prev) => {
      if (!prev.activeCycleId) return prev;
      return {
        ...prev,
        dayCycles: prev.dayCycles.map((c) =>
          c.id === prev.activeCycleId ? { ...c, sleepStartAt: undefined } : c
        ),
      };
    });
  }, [commitState]);

  // Workplaces
  const addWorkplace = useCallback(
    (wp: Omit<Workplace, 'id'>) => {
      const created: Workplace = { ...wp, id: generateId('wp') };
      commitState((prev) => ({ ...prev, workplaces: [...prev.workplaces, created] }));
      return created;
    },
    [commitState]
  );

  const updateWorkplace = useCallback(
    (id: string, patch: Partial<Workplace>) => {
      commitState((prev) => ({
        ...prev,
        workplaces: prev.workplaces.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      }));
    },
    [commitState]
  );

  const deleteWorkplace = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        workplaces: prev.workplaces.filter((w) => w.id !== id),
        recurringRules: prev.recurringRules.filter((r) => r.workplaceId !== id),
        shifts: prev.shifts.filter((s) => s.workplaceId !== id),
      }));
    },
    [commitState]
  );

  // Recurring Shift Rules
  const addRecurringRule = useCallback(
    (rule: Omit<RecurringShiftRule, 'id'>) => {
      const created: RecurringShiftRule = { ...rule, id: generateId('rule') };
      commitState((prev) => ({ ...prev, recurringRules: [...prev.recurringRules, created] }));
      return created;
    },
    [commitState]
  );

  const updateRecurringRule = useCallback(
    (id: string, patch: Partial<RecurringShiftRule>) => {
      commitState((prev) => ({
        ...prev,
        recurringRules: prev.recurringRules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }));
    },
    [commitState]
  );

  const deleteRecurringRule = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        recurringRules: prev.recurringRules.filter((r) => r.id !== id),
        shifts: prev.shifts.filter((s) => s.ruleId !== id),
      }));
    },
    [commitState]
  );

  // Shifts (Standalone + Recurring Override)
  const addShift = useCallback(
    (shift: Omit<WorkShift, 'id'>) => {
      const created: WorkShift = { ...shift, id: generateId('sh') };
      commitState((prev) => ({ ...prev, shifts: [...prev.shifts, created] }));
      return created;
    },
    [commitState]
  );

  const updateShift = useCallback(
    (id: string, patch: Partial<WorkShift>) => {
      commitState((prev) => ({
        ...prev,
        shifts: prev.shifts.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [commitState]
  );

  const overrideRecurringShift = useCallback(
    (generatedShift: WorkShift, patch: { status?: ShiftStatus; isOverrideDeleted?: boolean }) => {
      if (!generatedShift.ruleId || !generatedShift.ruleDateKey) return;
      commitState((prev) => {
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
    [commitState]
  );

  const deleteShift = useCallback(
    (shift: WorkShift) => {
      if (shift.ruleId && shift.ruleDateKey) {
        commitState((prev) => {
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
      commitState((prev) => ({
        ...prev,
        shifts: prev.shifts.filter((s) => s.id !== shift.id),
      }));
    },
    [commitState]
  );

  // Personal Important Events
  const addPersonalEvent = useCallback(
    (ev: Omit<PersonalEvent, 'id'>) => {
      const created: PersonalEvent = {
        ...ev,
        externalSource: ev.externalSource ?? 'manual',
        id: generateId('ev'),
      };
      commitState((prev) => ({ ...prev, personalEvents: [...prev.personalEvents, created] }));
      return created;
    },
    [commitState]
  );

  const updatePersonalEvent = useCallback(
    (id: string, patch: Partial<PersonalEvent>) => {
      commitState((prev) => ({
        ...prev,
        personalEvents: prev.personalEvents.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }));
    },
    [commitState]
  );

  const deletePersonalEvent = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        personalEvents: prev.personalEvents.filter((e) => e.id !== id),
      }));
    },
    [commitState]
  );

  /**
   * Synchronize Google Calendar events automatically into personalEvents:
   * - Preserves all manual / Gemini-share events untouched.
   * - Upserts fetched Google Calendar events by externalId (reflects edits made via Gemini!).
   * - Removes previously synced Google Calendar events in [rangeStartMs, rangeEndMs] that were deleted in Google Calendar.
   */
  const syncGoogleCalendarEvents = useCallback(
    (
      fetchedEvents: Array<Omit<PersonalEvent, 'id'>>,
      rangeStartMs: number,
      rangeEndMs: number
    ) => {
      commitState((prev) => {
        const existingByExternalId = new Map<string, PersonalEvent>();
        for (const ev of prev.personalEvents) {
          if (ev.externalSource === 'google_calendar' && ev.externalId) {
            existingByExternalId.set(ev.externalId, ev);
          }
        }

        // Keep all non-Google-Calendar events AND out-of-range Google Calendar events
        const kept = prev.personalEvents.filter((ev) => {
          if (ev.externalSource !== 'google_calendar') return true;
          const ms = new Date(ev.startAt).getTime();
          return ms < rangeStartMs || ms > rangeEndMs;
        });

        const synced: PersonalEvent[] = fetchedEvents.map((item) => {
          const prevMatch = item.externalId ? existingByExternalId.get(item.externalId) : undefined;
          if (prevMatch) {
            return {
              ...prevMatch,
              title: item.title,
              startAt: item.startAt,
              endAt: item.endAt,
              memo: item.memo,
              calendarName: item.calendarName,
              category: item.category,
            };
          }
          return {
            ...item,
            id: generateId('gcal'),
            externalSource: 'google_calendar',
          };
        });

        return {
          ...prev,
          personalEvents: [...kept, ...synced],
          settings: {
            ...prev.settings,
            calendarSync: {
              ...DEFAULT_CALENDAR_SYNC,
              ...(prev.settings.calendarSync ?? {}),
              lastSyncedAt: new Date().toISOString(),
            },
          },
        };
      });
    },
    [commitState]
  );

  // Meals, Foods & Recipes
  const addMealLog = useCallback(
    (log: Omit<MealLog, 'id'>) => {
      const created: MealLog = { ...log, id: generateId('meal') };
      commitState((prev) => ({ ...prev, mealLogs: [...prev.mealLogs, created] }));
      // Phase 3: Optionally write ShiftDay meals back to Samsung Health via Health Connect!
      if (latestStateRef.current.settings.healthSync?.syncMealsToSamsungHealth) {
        void writeMealToHealthConnect(created);
      }
    },
    [commitState]
  );

  const cacheDiscoveredFood = useCallback(
    (food: FoodItem) => {
      if (food.source === 'builtin' || food.source === 'recipe') return;
      commitState((prev) => {
        const curHealth = prev.settings.healthSync ?? { ...DEFAULT_HEALTH_SYNC };
        const existing = curHealth.cachedSearchFoods ?? [];
        const dup = existing.some(
          (f) => f.name.toLowerCase() === food.name.toLowerCase() && f.calories === food.calories
        );
        if (dup) return prev;
        return {
          ...prev,
          settings: {
            ...prev.settings,
            healthSync: {
              ...curHealth,
              cachedSearchFoods: [food, ...existing].slice(0, 120),
            },
          },
        };
      });
    },
    [commitState]
  );

  const logWaterIntake = useCallback(
    (amountMl: number) => {
      const delta = Math.max(50, Math.min(2000, Math.round(amountMl)));
      commitState((prev) => {
        const curHealth = prev.settings.healthSync ?? { ...DEFAULT_HEALTH_SYNC };
        const cycleId = prev.activeCycleId ?? 'default';
        const prevLocal = curHealth.localWaterCycleId === cycleId ? (curHealth.localWaterFallbackMl ?? 0) : 0;
        const baseToday = Math.max(curHealth.todayWaterMl ?? 0, prevLocal);
        return {
          ...prev,
          settings: {
            ...prev.settings,
            healthSync: {
              ...curHealth,
              todayWaterMl: baseToday + delta,
              localWaterCycleId: cycleId,
              localWaterFallbackMl: baseToday + delta,
            },
          },
        };
      });
      void writeWaterToHealthConnect(delta);
    },
    [commitState]
  );

  const deleteMealLog = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        mealLogs: prev.mealLogs.filter((m) => m.id !== id),
      }));
    },
    [commitState]
  );

  const toggleFavoriteFood = useCallback(
    (food: FoodItem) => {
      commitState((prev) => {
        const exists = prev.favoriteFoods.some((f) => f.id === food.id);
        return {
          ...prev,
          favoriteFoods: exists
            ? prev.favoriteFoods.filter((f) => f.id !== food.id)
            : [food, ...prev.favoriteFoods],
        };
      });
    },
    [commitState]
  );

  const addCustomFood = useCallback(
    (food: Omit<FoodItem, 'id' | 'source'>, source: FoodItem['source'] = 'custom') => {
      const created: FoodItem = { ...food, id: generateId(source), source };
      commitState((prev) => ({
        ...prev,
        customFoods: [created, ...prev.customFoods],
      }));
      return created;
    },
    [commitState]
  );

  const deleteCustomFood = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        customFoods: prev.customFoods.filter((f) => f.id !== id),
      }));
    },
    [commitState]
  );

  const addRecipe = useCallback(
    (recipe: Omit<Recipe, 'id' | 'createdAt'>) => {
      const created: Recipe = {
        ...recipe,
        id: generateId('rcp'),
        createdAt: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        recipes: [created, ...prev.recipes],
      }));
      return created;
    },
    [commitState]
  );

  const deleteRecipe = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        recipes: prev.recipes.filter((r) => r.id !== id),
      }));
    },
    [commitState]
  );

  // Alarms & Quiz Progress
  const addAlarm = useCallback(
    (alarm: Omit<Alarm, 'id'>) => {
      const created: Alarm = { ...alarm, id: generateId('alarm') };
      commitState((prev) => ({ ...prev, alarms: [...prev.alarms, created] }));
      return created;
    },
    [commitState]
  );

  const updateAlarm = useCallback(
    (id: string, patch: Partial<Alarm>) => {
      commitState((prev) => ({
        ...prev,
        alarms: prev.alarms.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }));
    },
    [commitState]
  );

  const deleteAlarm = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        alarms: prev.alarms.filter((a) => a.id !== id),
      }));
    },
    [commitState]
  );

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
          mealOffsets: patch.mealOffsets
            ? { ...prev.settings.mealOffsets, ...patch.mealOffsets }
            : prev.settings.mealOffsets,
          profile: patch.profile
            ? { ...prev.settings.profile, ...patch.profile }
            : prev.settings.profile,
          calendarSync: patch.calendarSync
            ? {
                ...DEFAULT_CALENDAR_SYNC,
                ...(prev.settings.calendarSync ?? {}),
                ...patch.calendarSync,
              }
            : prev.settings.calendarSync,
          healthSync: patch.healthSync
            ? {
                ...DEFAULT_HEALTH_SYNC,
                ...(prev.settings.healthSync ?? {}),
                ...patch.healthSync,
              }
            : prev.settings.healthSync,
        },
      }));
    },
    [commitState]
  );

  const applyHealthConnectSnapshot = useCallback(
    (snapshot: FullHealthSnapshot) => {
      commitState((prev) => {
        const curHealth = prev.settings.healthSync ?? { ...DEFAULT_HEALTH_SYNC };
        const nextProfile = {
          ...prev.settings.profile,
          weightKg: snapshot.weightKg ?? prev.settings.profile.weightKg,
          heightCm: snapshot.heightCm ?? prev.settings.profile.heightCm,
          bodyFatPercent: snapshot.bodyFatPercent ?? prev.settings.profile.bodyFatPercent,
          useKatchMcArdle: prev.settings.profile.useKatchMcArdle ?? true,
        };

        const autoApply = curHealth.autoApplyCalorieGoal !== false;
        const nextCalorieGoal =
          autoApply && (snapshot.weightKg !== undefined || snapshot.bodyFatPercent !== undefined)
            ? computeNutritionRecommendation(nextProfile).targetCalories
            : prev.settings.dailyCalorieGoal;

        const cycleId = prev.activeCycleId ?? 'default';
        const localWater = curHealth.localWaterCycleId === cycleId ? (curHealth.localWaterFallbackMl ?? 0) : 0;
        const mergedWaterMl = Math.max(snapshot.waterMlToday ?? 0, localWater);

        return {
          ...prev,
          settings: {
            ...prev.settings,
            profile: nextProfile,
            dailyCalorieGoal: nextCalorieGoal,
            healthSync: {
              ...curHealth,
              lastSyncedAt: new Date().toISOString(),
              latestBodyFatPercent: snapshot.bodyFatPercent ?? curHealth.latestBodyFatPercent,
              latestLeanBodyMassKg: snapshot.leanBodyMassKg ?? curHealth.latestLeanBodyMassKg,
              latestScaleBmrKcal: snapshot.bmrKcal ?? curHealth.latestScaleBmrKcal,
              latestMeasuredAt: snapshot.weightAtIso ?? curHealth.latestMeasuredAt,
              latestSourceApp: snapshot.sourceAppLabel ?? curHealth.latestSourceApp,
              weightHistory:
                snapshot.history.length > 0 ? snapshot.history : curHealth.weightHistory,
              bodyFatHistory:
                snapshot.bodyFatHistory.length > 0 ? snapshot.bodyFatHistory : curHealth.bodyFatHistory,
              todaySteps: snapshot.stepsToday,
              todayActiveKcal: snapshot.activeKcalToday,
              todayExercises: snapshot.exercisesToday,
              dailyStepsHistory:
                snapshot.dailyStepsHistory.length > 0
                  ? snapshot.dailyStepsHistory
                  : curHealth.dailyStepsHistory,
              sleepSessions:
                snapshot.sleepSessions.length > 0
                  ? snapshot.sleepSessions
                  : curHealth.sleepSessions,
              latestRhrBpm: snapshot.latestRhrBpm ?? curHealth.latestRhrBpm,
              baselineRhrBpm: snapshot.baselineRhrBpm ?? curHealth.baselineRhrBpm,
              latestRhrAt: snapshot.latestRhrAt ?? curHealth.latestRhrAt,
              todayWaterMl: mergedWaterMl,
              samsungFoods:
                snapshot.samsungFoods.length > 0 ? snapshot.samsungFoods : curHealth.samsungFoods,
            },
          },
        };
      });
    },
    [commitState]
  );

  const exportDataJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importDataJson = useCallback(
    (rawJson: string): boolean => {
      try {
        const parsed = JSON.parse(rawJson) as Partial<AppState>;
        if (!parsed || !Array.isArray(parsed.dayCycles) || !parsed.settings) {
          return false;
        }
        commitState(() => normalizeParsedState(parsed, Date.now()));
        return true;
      } catch {
        return false;
      }
    },
    [commitState]
  );

  const resetToEmpty = useCallback(() => {
    commitState((prev) => ({
      ...createEmptyState(),
      settings: {
        ...DEFAULT_SETTINGS,
        mfdsApiKey: prev.settings.mfdsApiKey,
        geminiApiKey: prev.settings.geminiApiKey,
        calendarSync: prev.settings.calendarSync ?? { ...DEFAULT_CALENDAR_SYNC },
        healthSync: prev.settings.healthSync ?? { ...DEFAULT_HEALTH_SYNC },
      },
    }));
  }, [commitState]);

  const resetToSample = useCallback(() => {
    commitState(
      (prev) => {
        const sample = createSampleState();
        return {
          ...sample,
          settings: {
            ...sample.settings,
            mfdsApiKey: prev.settings.mfdsApiKey,
            geminiApiKey: prev.settings.geminiApiKey,
            calendarSync: prev.settings.calendarSync ?? { ...DEFAULT_CALENDAR_SYNC },
            healthSync: prev.settings.healthSync ?? { ...DEFAULT_HEALTH_SYNC },
          },
        };
      },
      { isSample: true }
    );
  }, [commitState]);

  return {
    state,
    activeCycle,
    isHydrated,
    lastNativeSavedAt,
    flushNow,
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
    syncGoogleCalendarEvents,
    addMealLog,
    cacheDiscoveredFood,
    logWaterIntake,
    deleteMealLog,
    toggleFavoriteFood,
    addCustomFood,
    deleteCustomFood,
    addRecipe,
    deleteRecipe,
    addAlarm,
    updateAlarm,
    deleteAlarm,
    updateSettings,
    applyHealthConnectSnapshot,
    exportDataJson,
    importDataJson,
    resetToEmpty,
    resetToSample,
  };
}
