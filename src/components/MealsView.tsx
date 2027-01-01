import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Clock,
  Flame,
  Globe,
  Heart,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  X,
  Database,
} from 'lucide-react';
import type {
  DayCycle,
  FoodItem,
  MealLog,
  MealSlot,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import { buildMealSchedule, formatTime, formatTimeWithDayHint } from '../utils/rhythm';
import { searchAllFoodSources, searchLocalFoods } from '../utils/foodApi';

interface MealsViewProps {
  now: Date;
  activeCycle: DayCycle | null;
  shifts: WorkShift[];
  workplaces: Workplace[];
  mealLogs: MealLog[];
  favoriteFoods: FoodItem[];
  customFoods: FoodItem[];
  settings: UserSettings;
  initialSlot?: MealSlot | null;
  onConsumeInitialSlot?: () => void;
  onAddMealLog: (log: Omit<MealLog, 'id'>) => void;
  onDeleteMealLog: (id: string) => void;
  onToggleFavoriteFood: (food: FoodItem) => void;
  onAddCustomFood: (food: Omit<FoodItem, 'id' | 'source'>) => FoodItem;
  onStartNewDay: (wakeDate?: Date) => void;
}

const SLOT_META: Record<MealSlot, { label: string; emoji: string }> = {
  breakfast: { label: '아침 (첫 끼)', emoji: '🌅' },
  lunch: { label: '점심 (두 번째 끼)', emoji: '☀️' },
  dinner: { label: '저녁 (마지막 끼)', emoji: '🌙' },
  snack: { label: '간식 / 음료', emoji: '☕' },
};

const SOURCE_BADGE: Record<FoodItem['source'], { text: string; cls: string }> = {
  builtin: { text: '한국음식 DB', cls: 'bg-slate-800 text-slate-300' },
  openfoodfacts: { text: 'OpenFoodFacts API', cls: 'bg-emerald-500/20 text-emerald-300' },
  mfds: { text: '식약처 공식 API', cls: 'bg-sky-500/20 text-sky-300' },
  custom: { text: '내 음식', cls: 'bg-amber-500/20 text-amber-300' },
};

export const MealsView: React.FC<MealsViewProps> = ({
  now,
  activeCycle,
  shifts,
  workplaces,
  mealLogs,
  favoriteFoods,
  customFoods,
  settings,
  initialSlot,
  onConsumeInitialSlot,
  onAddMealLog,
  onDeleteMealLog,
  onToggleFavoriteFood,
  onAddCustomFood,
  onStartNewDay,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [targetSlot, setTargetSlot] = useState<MealSlot>('breakfast');
  const [searchMode, setSearchMode] = useState<'search' | 'favorites' | 'custom'>('search');

  const [query, setQuery] = useState('');
  const [includeOnlineApi, setIncludeOnlineApi] = useState(true);
  const [results, setResults] = useState<FoodItem[]>(() => searchLocalFoods('', customFoods));
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [apiWarnings, setApiWarnings] = useState<string[]>([]);

  // Selected Food for Serving Ratio
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState(1);

  // Custom Food Form
  const [cfName, setCfName] = useState('');
  const [cfServing, setCfServing] = useState('1인분');
  const [cfKcal, setCfKcal] = useState(350);
  const [cfCarbs, setCfCarbs] = useState(40);
  const [cfProtein, setCfProtein] = useState(15);
  const [cfFat, setCfFat] = useState(12);

  useEffect(() => {
    if (initialSlot) {
      setTargetSlot(initialSlot);
      setModalOpen(true);
      onConsumeInitialSlot?.();
    }
  }, [initialSlot, onConsumeInitialSlot]);

  // Debounced hybrid search (Local + Open Food Facts + MFDS)
  useEffect(() => {
    if (!modalOpen || searchMode !== 'search') return;
    const localImmediate = searchLocalFoods(query, customFoods);
    setResults(localImmediate);
    setApiWarnings([]);

    if (!includeOnlineApi || query.trim().length < 2) {
      setLoadingOnline(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingOnline(true);
      try {
        const res = await searchAllFoodSources(query, {
          customFoods,
          mfdsApiKey: settings.mfdsApiKey,
          includeOnline: true,
          signal: controller.signal,
        });
        setResults(res.items);
        setApiWarnings(res.warnings);
      } catch {
        // ignore abort
      } finally {
        setLoadingOnline(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, includeOnlineApi, customFoods, settings.mfdsApiKey, modalOpen, searchMode]);

  const mealSchedule = useMemo(
    () => (activeCycle ? buildMealSchedule(activeCycle, settings, shifts, workplaces) : []),
    [activeCycle, settings, shifts, workplaces]
  );

  const scheduleBySlot = useMemo(
    () => new Map(mealSchedule.map((m) => [m.slot, m])),
    [mealSchedule]
  );

  const activeLogs = useMemo(
    () => (activeCycle ? mealLogs.filter((m) => m.dayCycleId === activeCycle.id) : []),
    [activeCycle, mealLogs]
  );

  const totals = useMemo(
    () =>
      activeLogs.reduce(
        (acc, m) => ({
          calories: acc.calories + m.calories,
          carbs: Math.round((acc.carbs + m.carbs) * 10) / 10,
          protein: Math.round((acc.protein + m.protein) * 10) / 10,
          fat: Math.round((acc.fat + m.fat) * 10) / 10,
        }),
        { calories: 0, carbs: 0, protein: 0, fat: 0 }
      ),
    [activeLogs]
  );

  const macroGoals = useMemo(() => {
    const kcal = settings.dailyCalorieGoal;
    return {
      carbs: Math.round((kcal * (settings.macroRatios.carbs / 100)) / 4),
      protein: Math.round((kcal * (settings.macroRatios.protein / 100)) / 4),
      fat: Math.round((kcal * (settings.macroRatios.fat / 100)) / 9),
    };
  }, [settings]);

  const openModalForSlot = (slot: MealSlot) => {
    setTargetSlot(slot);
    setSelectedFood(null);
    setServings(1);
    setSearchMode('search');
    setModalOpen(true);
  };

  const confirmAddFood = () => {
    if (!selectedFood || !activeCycle) return;
    const ratio = Math.max(0.1, Number(servings) || 1);
    onAddMealLog({
      dayCycleId: activeCycle.id,
      slot: targetSlot,
      eatenAt: new Date().toISOString(),
      foodName: selectedFood.name,
      brand: selectedFood.brand,
      servingLabel: `${selectedFood.servingSize}${selectedFood.servingUnit}`,
      servings: ratio,
      calories: Math.round(selectedFood.calories * ratio),
      carbs: Math.round(selectedFood.carbs * ratio * 10) / 10,
      protein: Math.round(selectedFood.protein * ratio * 10) / 10,
      fat: Math.round(selectedFood.fat * ratio * 10) / 10,
      source: selectedFood.source,
    });
    setSelectedFood(null);
    setModalOpen(false);
  };

  const handleSaveCustomFood = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfName.trim()) return;
    const created = onAddCustomFood({
      name: cfName.trim(),
      servingSize: 1,
      servingUnit: cfServing.trim() || '인분',
      calories: Math.max(0, Math.round(cfKcal)),
      carbs: Math.max(0, Number(cfCarbs) || 0),
      protein: Math.max(0, Number(cfProtein) || 0),
      fat: Math.max(0, Number(cfFat) || 0),
    });
    setCfName('');
    setSelectedFood(created);
    setServings(1);
  };

  const remainingKcal = settings.dailyCalorieGoal - totals.calories;
  const calPercent = Math.min(
    100,
    Math.round((totals.calories / Math.max(1, settings.dailyCalorieGoal)) * 100)
  );

  if (!activeCycle) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 text-center">
        <Utensils className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="mt-3 text-base font-bold text-white">기상 후 식사 시간표가 생성됩니다</h2>
        <p className="mt-1 text-xs text-slate-400">
          오늘 하루를 시작하면 기상 시각(T₀)을 기준으로 적정 아침·점심·저녁 시간과 칼로리 목표가 열립니다.
        </p>
        <button
          onClick={() => onStartNewDay(new Date())}
          className="mt-4 rounded-2xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950"
        >
          ☀️ 지금 기상하고 식단 시작하기
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Calorie & Macro Dashboard */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950/35 to-slate-900 border border-emerald-500/25 p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-emerald-400" /> 나의 하루 섭취 칼로리
            </p>
            <p className="mt-1 text-3xl font-extrabold text-white">
              {totals.calories.toLocaleString()}
              <span className="ml-1.5 text-sm font-medium text-slate-400">
                / {settings.dailyCalorieGoal.toLocaleString()} kcal
              </span>
            </p>
          </div>
          <div className="text-right">
            <span
              className={`inline-block rounded-full px-2.5 py-1 text-xs font-bold ${
                remainingKcal >= 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              {remainingKcal >= 0
                ? `${remainingKcal.toLocaleString()} kcal 남음`
                : `${Math.abs(remainingKcal).toLocaleString()} kcal 초과`}
            </span>
            <p className="mt-1 text-[10px] text-slate-400">
              기상 {formatTime(activeCycle.wakeUpAt)} 기준 집계
            </p>
          </div>
        </div>

        <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              remainingKcal < 0
                ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                : 'bg-gradient-to-r from-emerald-400 to-teal-400'
            }`}
            style={{ width: `${calPercent}%` }}
          />
        </div>

        {/* Macros */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[
            { label: '탄수화물', val: totals.carbs, goal: macroGoals.carbs, color: 'bg-sky-400' },
            { label: '단백질', val: totals.protein, goal: macroGoals.protein, color: 'bg-emerald-400' },
            { label: '지방', val: totals.fat, goal: macroGoals.fat, color: 'bg-amber-400' },
          ].map((m) => (
            <div key={m.label} className="rounded-xl bg-slate-950/60 p-2.5 border border-slate-800/80">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-400">{m.label}</span>
                <span className="font-bold text-slate-100">{m.val}g</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full ${m.color}`}
                  style={{ width: `${Math.min(100, Math.round((m.val / Math.max(1, m.goal)) * 100))}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-500 text-right">목표 {m.goal}g</p>
            </div>
          ))}
        </div>
      </section>

      {/* Free API Status Pill */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-[11px] text-slate-300">
        <span className="flex items-center gap-1.5">
          <Globe className="h-3.5 w-3.5 text-emerald-400" />
          무료 API 연결: <strong className="text-emerald-300">Open Food Facts</strong>
          {settings.mfdsApiKey ? (
            <span className="text-sky-300 font-semibold"> + 식약처 DB</span>
          ) : (
            <span className="text-slate-500"> (설정에서 식약처 무료 키 추가 가능)</span>
          )}
        </span>
      </div>

      {/* Meal Slots (Breakfast, Lunch, Dinner, Snack) */}
      <div className="space-y-3">
        {(['breakfast', 'lunch', 'dinner', 'snack'] as MealSlot[]).map((slot) => {
          const meta = SLOT_META[slot];
          const sched = slot !== 'snack' ? scheduleBySlot.get(slot) : undefined;
          const logs = activeLogs.filter((l) => l.slot === slot);
          const slotKcal = logs.reduce((s, l) => s + l.calories, 0);

          return (
            <section
              key={slot}
              className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                    <span>{meta.emoji}</span> {meta.label}
                    {slotKcal > 0 && (
                      <span className="ml-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                        {slotKcal} kcal
                      </span>
                    )}
                  </h3>
                  {sched && (
                    <p className="mt-0.5 text-[11px] text-slate-400 flex items-center gap-1">
                      <Clock className="h-3 w-3 text-amber-400" />
                      적정 식사 시각:{' '}
                      <strong className="text-amber-300">
                        {formatTimeWithDayHint(sched.recommendedAt, now.toISOString())}
                      </strong>{' '}
                      (기상 +{sched.offsetHours}h)
                    </p>
                  )}
                </div>

                <button
                  onClick={() => openModalForSlot(slot)}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition"
                >
                  <Plus className="h-3.5 w-3.5" /> 추가
                </button>
              </div>

              {sched?.conflictHint && (
                <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 text-[11px] text-amber-300">
                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                  <span>{sched.conflictHint}</span>
                </div>
              )}

              {logs.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-2.5">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100 truncate">
                          {log.foodName}
                          {log.servings !== 1 && (
                            <span className="ml-1 text-indigo-300">×{log.servings}</span>
                          )}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {formatTime(log.eatenAt)} · 탄 {log.carbs}g · 단 {log.protein}g · 지 {log.fat}g
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-bold text-emerald-300">{log.calories} kcal</span>
                        <button
                          onClick={() => onDeleteMealLog(log.id)}
                          className="rounded-lg p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Modal: Food Search (Free APIs + Korean Built-in DB + Custom) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-md flex-col rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  {SLOT_META[targetSlot].emoji} {SLOT_META[targetSlot].label} 기록
                </h3>
                <p className="text-[11px] text-slate-400">
                  음식명 또는 바코드 번호(8~14자리)로 무료 칼로리 검색
                </p>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1.5 mx-4 mt-3 rounded-2xl text-xs font-semibold">
              {[
                { key: 'search' as const, label: '통합 검색' },
                { key: 'favorites' as const, label: `즐겨찾기 (${favoriteFoods.length})` },
                { key: 'custom' as const, label: '직접 등록' },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => {
                    setSearchMode(t.key);
                    setSelectedFood(null);
                  }}
                  className={`rounded-xl py-2 transition ${
                    searchMode === t.key
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {selectedFood ? (
                <div className="space-y-4 rounded-2xl border border-indigo-500/40 bg-slate-950/80 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          SOURCE_BADGE[selectedFood.source].cls
                        }`}
                      >
                        {SOURCE_BADGE[selectedFood.source].text}
                      </span>
                      <h4 className="mt-1 text-base font-bold text-white">{selectedFood.name}</h4>
                      <p className="text-xs text-slate-400">
                        1회 기준: {selectedFood.servingSize}
                        {selectedFood.servingUnit} · {selectedFood.calories} kcal
                      </p>
                    </div>
                    <button
                      onClick={() => onToggleFavoriteFood(selectedFood)}
                      className={`rounded-xl p-2 ${
                        favoriteFoods.some((f) => f.id === selectedFood.id)
                          ? 'bg-rose-500/20 text-rose-400'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Heart className="h-4 w-4 fill-current" />
                    </button>
                  </div>

                  {/* Serving Multiplier */}
                  <div>
                    <label className="text-xs text-slate-400">먹은 양 (인분/배수)</label>
                    <div className="mt-1.5 flex gap-1.5">
                      {[0.5, 1, 1.5, 2].map((r) => (
                        <button
                          key={r}
                          onClick={() => setServings(r)}
                          className={`flex-1 rounded-xl py-2 text-xs font-bold border transition ${
                            servings === r
                              ? 'border-indigo-400 bg-indigo-500/25 text-white'
                              : 'border-slate-800 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {r}x
                        </button>
                      ))}
                      <input
                        type="number"
                        step={0.1}
                        min={0.1}
                        value={servings}
                        onChange={(e) => setServings(Number(e.target.value))}
                        className="w-16 rounded-xl border border-slate-700 bg-slate-900 px-2 text-center text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Calculated Nutrition Preview */}
                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-900 p-3 text-center">
                    <div>
                      <p className="text-[10px] text-slate-400">칼로리</p>
                      <p className="text-sm font-extrabold text-emerald-300">
                        {Math.round(selectedFood.calories * servings)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">탄수화물</p>
                      <p className="text-xs font-bold text-sky-300">
                        {Math.round(selectedFood.carbs * servings * 10) / 10}g
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">단백질</p>
                      <p className="text-xs font-bold text-emerald-300">
                        {Math.round(selectedFood.protein * servings * 10) / 10}g
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400">지방</p>
                      <p className="text-xs font-bold text-amber-300">
                        {Math.round(selectedFood.fat * servings * 10) / 10}g
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => setSelectedFood(null)}
                      className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300"
                    >
                      뒤로
                    </button>
                    <button
                      onClick={confirmAddFood}
                      className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
                    >
                      {SLOT_META[targetSlot].label}에 추가하기
                    </button>
                  </div>
                </div>
              ) : searchMode === 'search' ? (
                <>
                  <div className="relative">
                    <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="예: 김치찌개, 삼각김밥, 신라면, 바코드..."
                      autoFocus
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-10 text-sm text-white outline-none focus:border-indigo-500"
                    />
                    {loadingOnline && (
                      <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-400" />
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeOnlineApi}
                        onChange={(e) => setIncludeOnlineApi(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>무료 외부 API 실시간 검색 (OpenFoodFacts{settings.mfdsApiKey ? ' + 식약처' : ''})</span>
                    </label>
                  </div>

                  {apiWarnings.length > 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-300">
                      {apiWarnings[0]}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {results.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        <Database className="mx-auto h-7 w-7 text-slate-600 mb-2" />
                        검색 결과가 없습니다. [직접 등록] 탭에서 바로 추가할 수 있어요!
                      </div>
                    ) : (
                      results.map((item) => {
                        const badge = SOURCE_BADGE[item.source];
                        return (
                          <button
                            key={item.id}
                            onClick={() => {
                              setSelectedFood(item);
                              setServings(1);
                            }}
                            className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-left hover:border-indigo-500/50 transition"
                          >
                            <div className="min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-white truncate">{item.name}</span>
                                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${badge.cls}`}>
                                  {badge.text}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[10px] text-slate-400 truncate">
                                {item.brand ? `${item.brand} · ` : ''}
                                {item.servingSize}
                                {item.servingUnit} · 탄{item.carbs} 단{item.protein} 지{item.fat}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-emerald-300">
                              {item.calories} kcal
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              ) : searchMode === 'favorites' ? (
                <div className="space-y-1.5">
                  {favoriteFoods.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      자주 먹는 음식에서 ❤️ 하트를 누르면 이곳에 모여 1탭으로 기록할 수 있어요.
                    </p>
                  ) : (
                    favoriteFoods.map((item) => (
                      <button
                        key={item.id}
                        onClick={() => {
                          setSelectedFood(item);
                          setServings(1);
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-left hover:border-indigo-500/50"
                      >
                        <div>
                          <p className="text-xs font-bold text-white">{item.name}</p>
                          <p className="text-[10px] text-slate-400">
                            {item.servingSize}
                            {item.servingUnit}
                          </p>
                        </div>
                        <span className="text-xs font-extrabold text-emerald-300">
                          {item.calories} kcal
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveCustomFood} className="space-y-3">
                  <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-3 text-[11px] text-indigo-200 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0" />
                    등록한 음식은 내 로컬 DB에 저장되어 다음에도 검색으로 바로 꺼낼 수 있어요.
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">음식 이름</label>
                    <input
                      type="text"
                      required
                      value={cfName}
                      onChange={(e) => setCfName(e.target.value)}
                      placeholder="예: 집밥 계란볶음밥"
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs text-slate-400">1회 기준 단위</label>
                      <input
                        type="text"
                        value={cfServing}
                        onChange={(e) => setCfServing(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-400">칼로리 (kcal)</label>
                      <input
                        type="number"
                        min={0}
                        required
                        value={cfKcal}
                        onChange={(e) => setCfKcal(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[11px] text-slate-400">탄수화물(g)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={cfCarbs}
                        onChange={(e) => setCfCarbs(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">단백질(g)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={cfProtein}
                        onChange={(e) => setCfProtein(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-400">지방(g)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={cfFat}
                        onChange={(e) => setCfFat(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-2xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-500"
                  >
                    내 음식으로 저장하고 기록하기
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
