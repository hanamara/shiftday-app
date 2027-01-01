import { useCallback, useEffect, useState } from 'react';
import type {
  Alarm,
  AppState,
  DayCycle,
  FoodItem,
  MealLog,
  ShiftStatus,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import { addHours, addMinutes } from '../utils/rhythm';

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
  theme: 'dark',
  profile: {
    gender: 'male',
    age: 24,
    heightCm: 175,
    weightKg: 70,
    activityFactor: 1.375,
  },
};

export function createSampleState(now: Date = new Date()): AppState {
  const activeWake = addHours(now, -4.5);
  const activeCycleId = 'cycle-active';

  // Past 3 cycles demonstrating shifting sleep/wake hours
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
    hasNightAllowance: true,
    hasWeeklyHolidayPay: true,
    hasOvertimeAllowance: false,
    taxType: 'none',
    payDay: 10,
    prepMinutes: 50,
    defaultBreakMinutes: 60,
  };

  const wpCafe: Workplace = {
    id: 'wp-cafe-2',
    name: '주말 카페',
    color: '#f59e0b',
    hourlyWage: 10500,
    hasNightAllowance: false,
    hasWeeklyHolidayPay: false,
    hasOvertimeAllowance: false,
    taxType: 'freelancer_3_3',
    payDay: 15,
    prepMinutes: 60,
    defaultBreakMinutes: 30,
  };

  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  const makeShift = (
    id: string,
    workplaceId: string,
    dayOffset: number,
    startH: number,
    startM: number,
    durationHours: number,
    breakMinutes: number,
    status: ShiftStatus,
    memo?: string
  ): WorkShift => {
    const start = new Date(year, month, day + dayOffset, startH, startM, 0, 0);
    const end = addHours(start, durationHours);
    return {
      id,
      workplaceId,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      breakMinutes,
      status,
      memo,
    };
  };

  // Keep shifts inside current month cleanly
  const shifts: WorkShift[] = [
    makeShift('sh-1', wpNight.id, day > 2 ? -2 : 0, 22, 0, 8, 60, day > 2 ? 'completed' : 'scheduled', '야간 오픈·물류 정리'),
    makeShift('sh-2', wpNight.id, 1, 22, 0, 8, 60, 'scheduled', '야간 교대'),
    makeShift('sh-3', wpNight.id, 3, 22, 0, 8, 60, 'scheduled'),
    makeShift('sh-4', wpCafe.id, 5, 13, 0, 6, 30, 'scheduled', '주말 미들'),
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

  const nextShiftStart = new Date(shifts[1].startAt);
  const recWake = addMinutes(nextShiftStart, -wpNight.prepMinutes);
  const recHH = String(recWake.getHours()).padStart(2, '0');
  const recMM = String(recWake.getMinutes()).padStart(2, '0');

  const alarms: Alarm[] = [
    {
      id: 'alarm-sample-1',
      label: '야간 편의점 출근 기상',
      time: `${recHH}:${recMM}`,
      repeatDays: [],
      enabled: false,
      autoStartDay: true,
      sound: 'chime',
      snoozeMinutes: 5,
      linkedShiftId: shifts[1].id,
    },
  ];

  return {
    dayCycles,
    activeCycleId,
    workplaces: [wpNight, wpCafe],
    shifts,
    mealLogs,
    favoriteFoods: [],
    customFoods: [],
    alarms,
    settings: DEFAULT_SETTINGS,
  };
}

export function createEmptyState(): AppState {
  return {
    dayCycles: [],
    activeCycleId: null,
    workplaces: [],
    shifts: [],
    mealLogs: [],
    favoriteFoods: [],
    customFoods: [],
    alarms: [],
    settings: DEFAULT_SETTINGS,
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
      workplaces: Array.isArray(parsed.workplaces) ? parsed.workplaces : [],
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
      mealLogs: Array.isArray(parsed.mealLogs) ? parsed.mealLogs : [],
      favoriteFoods: Array.isArray(parsed.favoriteFoods) ? parsed.favoriteFoods : [],
      customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
      alarms: Array.isArray(parsed.alarms) ? parsed.alarms : [],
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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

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
      shifts: prev.shifts.filter((s) => s.workplaceId !== id),
    }));
  }, []);

  // Shifts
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

  const deleteShift = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      shifts: prev.shifts.filter((s) => s.id !== id),
    }));
  }, []);

  // Meals & Foods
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

  const addCustomFood = useCallback((food: Omit<FoodItem, 'id' | 'source'>) => {
    const created: FoodItem = { ...food, id: generateId('custom'), source: 'custom' };
    setState((prev) => ({
      ...prev,
      customFoods: [created, ...prev.customFoods],
    }));
    return created;
  }, []);

  // Alarms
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
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetToEmpty = useCallback(() => {
    setState(createEmptyState());
  }, []);

  const resetToSample = useCallback(() => {
    setState(createSampleState());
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
    addShift,
    updateShift,
    deleteShift,
    addMealLog,
    deleteMealLog,
    toggleFavoriteFood,
    addCustomFood,
    addAlarm,
    updateAlarm,
    deleteAlarm,
    updateSettings,
    exportDataJson,
    importDataJson,
    resetToEmpty,
    resetToSample,
  };
}
