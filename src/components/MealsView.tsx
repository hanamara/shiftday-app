import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Flame,
  Globe,
  Heart,
  Image as ImageIcon,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  Utensils,
  Wand2,
  X,
} from 'lucide-react';
import type {
  DayCycle,
  FoodItem,
  MealLog,
  MealSlot,
  Recipe,
  RecipeIngredient,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import {
  buildMealSchedule,
  computeNutritionRecommendation,
  formatTime,
  formatTimeWithDayHint,
} from '../utils/rhythm';
import { searchAllFoodSources, searchLocalFoods } from '../utils/foodApi';
import {
  analyzeNutritionFromImage,
  analyzeNutritionFromProductName,
  compressImageToBase64,
} from '../utils/aiNutrition';
import {
  isOfflineOcrAvailable,
  parseKoreanNutritionLabel,
  runOfflineKoreanOcr,
  searchFirstPassByProductName,
} from '../utils/nutritionParser';
import { computeDynamicCalorieBudget } from '../utils/healthConnect';
import { NutritionProfileEditor } from './NutritionProfileEditor';

interface MealsViewProps {
  now: Date;
  activeCycle: DayCycle | null;
  dayCycles: DayCycle[];
  shifts: WorkShift[];
  workplaces: Workplace[];
  mealLogs: MealLog[];
  favoriteFoods: FoodItem[];
  customFoods: FoodItem[];
  recipes: Recipe[];
  settings: UserSettings;
  initialSlot?: MealSlot | null;
  onConsumeInitialSlot?: () => void;
  onAddMealLog: (log: Omit<MealLog, 'id'>) => void;
  onCacheDiscoveredFood: (food: FoodItem) => void;
  onDeleteMealLog: (id: string) => void;
  onToggleFavoriteFood: (food: FoodItem) => void;
  onAddCustomFood: (food: Omit<FoodItem, 'id' | 'source'>, source?: FoodItem['source']) => FoodItem;
  onDeleteCustomFood: (id: string) => void;
  onAddRecipe: (recipe: Omit<Recipe, 'id' | 'createdAt'>) => Recipe;
  onDeleteRecipe: (id: string) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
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
  openfoodfacts: { text: 'OpenFoodFacts', cls: 'bg-emerald-500/20 text-emerald-300' },
  mfds: { text: '식약처 공식', cls: 'bg-sky-500/20 text-sky-300' },
  custom: { text: '내 제품', cls: 'bg-amber-500/20 text-amber-300' },
  ai: { text: 'AI 분석 저장', cls: 'bg-purple-500/20 text-purple-300' },
  recipe: { text: '내 레시피', cls: 'bg-pink-500/20 text-pink-300' },
  samsung_health: { text: '삼성 헬스 기록', cls: 'bg-teal-500/20 text-teal-300' },
};

export const MealsView: React.FC<MealsViewProps> = ({
  now,
  activeCycle,
  dayCycles,
  shifts,
  workplaces,
  mealLogs,
  favoriteFoods,
  customFoods,
  recipes,
  settings,
  initialSlot,
  onConsumeInitialSlot,
  onAddMealLog,
  onCacheDiscoveredFood,
  onDeleteMealLog,
  onToggleFavoriteFood,
  onAddCustomFood,
  onDeleteCustomFood,
  onAddRecipe,
  onDeleteRecipe,
  onUpdateSettings,
  onStartNewDay,
}) => {
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [viewingCycleId, setViewingCycleId] = useState<string | null>(activeCycle?.id ?? null);

  useEffect(() => {
    setViewingCycleId(activeCycle?.id ?? null);
  }, [activeCycle?.id]);

  const viewingCycleIndex = useMemo(() => {
    if (dayCycles.length === 0) return -1;
    const idx = dayCycles.findIndex((c) => c.id === viewingCycleId);
    return idx >= 0 ? idx : dayCycles.length - 1;
  }, [dayCycles, viewingCycleId]);

  const viewedCycle =
    viewingCycleIndex >= 0 ? dayCycles[viewingCycleIndex] : activeCycle;
  const isViewingActive = Boolean(viewedCycle && activeCycle && viewedCycle.id === activeCycle.id);

  const [modalOpen, setModalOpen] = useState(false);
  const [targetSlot, setTargetSlot] = useState<MealSlot>('breakfast');
  const [searchMode, setSearchMode] = useState<'search' | 'ai_photo' | 'recipes' | 'favorites'>('search');

  const extraOfflineFoods = useMemo(
    () => [
      ...(settings.healthSync?.samsungFoods ?? []),
      ...(settings.healthSync?.cachedSearchFoods ?? []),
    ],
    [settings.healthSync?.samsungFoods, settings.healthSync?.cachedSearchFoods]
  );

  // Search tab state
  const [query, setQuery] = useState('');
  const [includeOnlineApi, setIncludeOnlineApi] = useState(true);
  const [results, setResults] = useState<FoodItem[]>(() =>
    searchLocalFoods('', customFoods, extraOfflineFoods)
  );
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [apiWarnings, setApiWarnings] = useState<string[]>([]);

  // Selected Food for Serving Ratio
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState(1);

  // 1st-pass Free OCR/DB + Optional 2nd-pass Gemini flash-lite state
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [aiProductHint, setAiProductHint] = useState('');
  const [aiPreviewUrl, setAiPreviewUrl] = useState<string | null>(null);
  const [lastPhotoPayload, setLastPhotoPayload] = useState<{ base64: string; mimeType: string } | null>(null);
  const [firstPassCandidates, setFirstPassCandidates] = useState<FoodItem[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [hasFirstPassDone, setHasFirstPassDone] = useState(false);

  // Editable Form for AI / Custom Product
  const [cfName, setCfName] = useState('');
  const [cfBrand, setCfBrand] = useState('');
  const [cfServingSize, setCfServingSize] = useState(100);
  const [cfServingUnit, setCfServingUnit] = useState('g (1개)');
  const [cfKcal, setCfKcal] = useState(300);
  const [cfCarbs, setCfCarbs] = useState(35);
  const [cfProtein, setCfProtein] = useState(12);
  const [cfFat, setCfFat] = useState(10);
  const [cfSugar, setCfSugar] = useState(5);
  const [cfSodium, setCfSodium] = useState(400);
  const [cfSource, setCfSource] = useState<FoodItem['source']>('custom');

  // Recipe Builder State
  const [buildingRecipe, setBuildingRecipe] = useState(false);
  const [recipeName, setRecipeName] = useState('');
  const [recipeServings, setRecipeServings] = useState(1);
  const [recipeMemo, setRecipeMemo] = useState('');
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([]);
  const [ingQuery, setIngQuery] = useState('');

  useEffect(() => {
    if (initialSlot) {
      setTargetSlot(initialSlot);
      setModalOpen(true);
      onConsumeInitialSlot?.();
    }
  }, [initialSlot, onConsumeInitialSlot]);

  // Debounced hybrid search
  useEffect(() => {
    if (!modalOpen || searchMode !== 'search') return;
    const localImmediate = searchLocalFoods(query, customFoods, extraOfflineFoods);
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
          extraOfflineFoods,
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
  }, [query, includeOnlineApi, customFoods, extraOfflineFoods, settings.mfdsApiKey, modalOpen, searchMode]);

  const nutritionRec = useMemo(
    () => computeNutritionRecommendation(settings.profile),
    [settings.profile]
  );

  const mealSchedule = useMemo(
    () => (viewedCycle ? buildMealSchedule(viewedCycle, settings, shifts, workplaces) : []),
    [viewedCycle, settings, shifts, workplaces]
  );

  const scheduleBySlot = useMemo(
    () => new Map(mealSchedule.map((m) => [m.slot, m])),
    [mealSchedule]
  );

  const activeLogs = useMemo(
    () => (viewedCycle ? mealLogs.filter((m) => m.dayCycleId === viewedCycle.id) : []),
    [viewedCycle, mealLogs]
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

  const dynamicBudget = useMemo(
    () =>
      computeDynamicCalorieBudget(
        settings.dailyCalorieGoal,
        settings.healthSync?.todaySteps ?? 0,
        settings.healthSync?.todayActiveKcal ?? 0,
        Boolean(settings.healthSync?.enabled && settings.healthSync?.dynamicCaloriesEnabled !== false)
      ),
    [
      settings.dailyCalorieGoal,
      settings.healthSync?.todaySteps,
      settings.healthSync?.todayActiveKcal,
      settings.healthSync?.enabled,
      settings.healthSync?.dynamicCaloriesEnabled,
    ]
  );

  const effectiveGoalKcal = isViewingActive ? dynamicBudget.effectiveGoalKcal : settings.dailyCalorieGoal;

  // Personalized coaching tip based on body profile & current intake
  const coachingTip = useMemo(() => {
    const remainProtein = Math.round(nutritionRec.proteinG - totals.protein);
    const remainKcal = effectiveGoalKcal - totals.calories;
    if (totals.calories === 0) {
      return `내 신체 기준(${nutritionRec.goalLabel}) 권장 섭취: ${effectiveGoalKcal} kcal · 단백질 ${nutritionRec.proteinG}g`;
    }
    if (remainKcal < -150) {
      return `목표 칼로리를 ${Math.abs(remainKcal)} kcal 초과했어요. 다음 끼니는 가벼운 단백질 위주로 조절해 보세요.`;
    }
    if (remainProtein >= 25) {
      return `권장 단백질까지 ${remainProtein}g 남았어요! 닭가슴살·계란·그릭요거트·프로틴을 추천합니다.`;
    }
    return `균형 있게 잘 드시고 있어요! 남은 칼로리 ${Math.max(0, remainKcal)} kcal 내에서 마무리하세요.`;
  }, [nutritionRec, totals, effectiveGoalKcal]);

  const openModalForSlot = (slot: MealSlot, mode: 'search' | 'ai_photo' | 'recipes' | 'favorites' = 'search') => {
    setTargetSlot(slot);
    setSelectedFood(null);
    setServings(1);
    setSearchMode(mode);
    setAiError(null);
    setAiNote(null);
    setAiPreviewUrl(null);
    setLastPhotoPayload(null);
    setFirstPassCandidates([]);
    setHasFirstPassDone(false);
    setModalOpen(true);
  };

  const confirmAddFood = () => {
    const targetCycle = viewedCycle ?? activeCycle;
    if (!selectedFood || !targetCycle) return;
    const ratio = Math.max(0.1, Number(servings) || 1);
    onAddMealLog({
      dayCycleId: targetCycle.id,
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
      sugar: selectedFood.sugar ? Math.round(selectedFood.sugar * ratio * 10) / 10 : undefined,
      sodium: selectedFood.sodium ? Math.round(selectedFood.sodium * ratio) : undefined,
      source: selectedFood.source,
    });
    // Cache API-discovered food offline so next time it needs 0 API calls!
    onCacheDiscoveredFood(selectedFood);
    setSelectedFood(null);
    setModalOpen(false);
  };

  const applyFoodToForm = (
    food: Omit<FoodItem, 'id' | 'source'>,
    source: FoodItem['source'],
    note: string
  ) => {
    setCfName(food.name);
    setCfBrand(food.brand ?? '');
    setCfServingSize(food.servingSize);
    setCfServingUnit(food.servingUnit);
    setCfKcal(food.calories);
    setCfCarbs(food.carbs);
    setCfProtein(food.protein);
    setCfFat(food.fat);
    setCfSugar(food.sugar ?? 0);
    setCfSodium(food.sodium ?? 0);
    setCfSource(source);
    setAiNote(note);
  };

  /**
   * 1차 사진 분석: Gemini API 키를 쓰지 않고 Android 무료 오프라인 ML Kit 한국어 OCR + 정규식 파서로 먼저 처리!
   */
  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAiError(null);
    setAiNote(null);
    setFirstPassCandidates([]);
    setAiLoading(true);
    try {
      const { base64, mimeType, previewUrl } = await compressImageToBase64(file);
      setAiPreviewUrl(previewUrl);
      setLastPhotoPayload({ base64, mimeType });
      setHasFirstPassDone(true);

      if (isOfflineOcrAvailable()) {
        const rawText = await runOfflineKoreanOcr(base64);
        const parsed = parseKoreanNutritionLabel(rawText, aiProductHint.trim() || undefined);
        applyFoodToForm(parsed.food, 'custom', parsed.summary);
      } else {
        setAiNote(
          '웹 환경에서는 오프라인 OCR이 비활성화됩니다. 아래 폼에 직접 입력하거나 [Gemini flash-lite로 분석]을 눌러주세요.'
        );
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '1차 사진 OCR 처리 중 오류가 발생했습니다.');
    } finally {
      setAiLoading(false);
    }
  };

  /**
   * 1차 제품명 조회: Gemini 키 소모 0! 내장 DB + 식약처 API + OpenFoodFacts 무료 조회 먼저 실행
   */
  const handleFirstPassByProductName = async () => {
    if (!aiProductHint.trim()) {
      setAiError('제품명이나 음식 이름을 입력해 주세요.');
      return;
    }
    setAiError(null);
    setAiNote(null);
    setAiPreviewUrl(null);
    setLastPhotoPayload(null);
    setAiLoading(true);
    try {
      const res = await searchFirstPassByProductName(
        aiProductHint,
        customFoods,
        settings.mfdsApiKey
      );
      setHasFirstPassDone(true);
      setFirstPassCandidates(res.candidates);
      if (res.best) {
        applyFoodToForm(res.best, 'custom', res.summary);
      } else {
        setCfName(aiProductHint.trim());
        setAiNote(res.summary);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '1차 무료 DB 조회에 실패했습니다.');
    } finally {
      setAiLoading(false);
    }
  };

  /**
   * 2차 선택 (마음에 안 들 때만 사용자가 직접 호출): 오직 Gemini flash-lite 모델만 사용!
   */
  const handleFallbackGeminiFlashLite = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      if (lastPhotoPayload) {
        const res = await analyzeNutritionFromImage(
          lastPhotoPayload.base64,
          lastPhotoPayload.mimeType,
          settings.geminiApiKey,
          aiProductHint.trim() || cfName.trim() || undefined
        );
        applyFoodToForm(res.food, 'ai', `[Gemini flash-lite] ${res.note}`);
      } else {
        const targetName = aiProductHint.trim() || cfName.trim();
        if (!targetName) {
          setAiError('분석할 제품명을 입력하거나 사진을 먼저 찍어주세요.');
          return;
        }
        const res = await analyzeNutritionFromProductName(targetName, settings.geminiApiKey);
        applyFoodToForm(res.food, 'ai', `[Gemini flash-lite] ${res.note}`);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gemini flash-lite 분석 실패');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveCustomProduct = (e: React.FormEvent, alsoLogToday: boolean) => {
    e.preventDefault();
    if (!cfName.trim()) return;
    const created = onAddCustomFood(
      {
        name: cfName.trim(),
        brand: cfBrand.trim() || undefined,
        servingSize: Math.max(1, Number(cfServingSize) || 100),
        servingUnit: cfServingUnit.trim() || 'g',
        calories: Math.max(0, Math.round(cfKcal)),
        carbs: Math.max(0, Number(cfCarbs) || 0),
        protein: Math.max(0, Number(cfProtein) || 0),
        fat: Math.max(0, Number(cfFat) || 0),
        sugar: cfSugar > 0 ? cfSugar : undefined,
        sodium: cfSodium > 0 ? cfSodium : undefined,
      },
      cfSource
    );
    setAiPreviewUrl(null);
    setLastPhotoPayload(null);
    setAiProductHint('');
    setCfName('');
    setAiNote(null);

    if (alsoLogToday) {
      setSelectedFood(created);
      setServings(1);
    } else {
      setSearchMode('recipes');
    }
  };

  // Recipe Builder helpers
  const ingSearchPool = useMemo(
    () => searchLocalFoods(ingQuery, customFoods).slice(0, 8),
    [ingQuery, customFoods]
  );

  const addIngredientToRecipe = (food: FoodItem) => {
    setRecipeIngredients((prev) => [
      ...prev,
      {
        id: `ri-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        foodName: food.name,
        servingLabel: `${food.servingSize}${food.servingUnit}`,
        servings: 1,
        calories: food.calories,
        carbs: food.carbs,
        protein: food.protein,
        fat: food.fat,
        sugar: food.sugar,
        sodium: food.sodium,
      },
    ]);
  };

  const recipeTotals = useMemo(
    () =>
      recipeIngredients.reduce(
        (acc, i) => ({
          cal: acc.cal + Math.round(i.calories * i.servings),
          carbs: Math.round((acc.carbs + i.carbs * i.servings) * 10) / 10,
          protein: Math.round((acc.protein + i.protein * i.servings) * 10) / 10,
          fat: Math.round((acc.fat + i.fat * i.servings) * 10) / 10,
        }),
        { cal: 0, carbs: 0, protein: 0, fat: 0 }
      ),
    [recipeIngredients]
  );

  const handleSaveRecipe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeName.trim() || recipeIngredients.length === 0) return;
    onAddRecipe({
      name: recipeName.trim(),
      servingsCount: Math.max(1, Number(recipeServings) || 1),
      ingredients: recipeIngredients,
      totalCalories: recipeTotals.cal,
      totalCarbs: recipeTotals.carbs,
      totalProtein: recipeTotals.protein,
      totalFat: recipeTotals.fat,
      memo: recipeMemo.trim() || undefined,
    });
    setRecipeName('');
    setRecipeServings(1);
    setRecipeMemo('');
    setRecipeIngredients([]);
    setBuildingRecipe(false);
  };

  const selectRecipeAsFood = (rcp: Recipe) => {
    const div = Math.max(1, rcp.servingsCount);
    setSelectedFood({
      id: rcp.id,
      name: rcp.name,
      category: '내 레시피',
      servingSize: 1,
      servingUnit: `인분 (총 ${div}인분 중)`,
      calories: Math.round(rcp.totalCalories / div),
      carbs: Math.round((rcp.totalCarbs / div) * 10) / 10,
      protein: Math.round((rcp.totalProtein / div) * 10) / 10,
      fat: Math.round((rcp.totalFat / div) * 10) / 10,
      source: 'recipe',
    });
    setServings(1);
  };

  const remainingKcal = effectiveGoalKcal - totals.calories;
  const calPercent = Math.min(
    100,
    Math.round((totals.calories / Math.max(1, effectiveGoalKcal)) * 100)
  );

  if (!activeCycle) {
    return (
      <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 text-center">
        <Utensils className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="mt-3 text-base font-bold text-white">기상 후 식사 시간표가 생성됩니다</h2>
        <p className="mt-1 text-xs text-slate-400">
          오늘 하루를 시작하면 기상 시각(T₀)을 기준으로 적정 아침·점심·저녁 시간과 맞춤 칼로리가 열립니다.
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
      {/* Calorie & Personalized Nutrition Dashboard */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950/35 to-slate-900 border border-emerald-500/25 p-4 sm:p-5 shadow-xl">
        {/* Day Cycle Switcher so previous days' meals are always accessible */}
        {dayCycles.length > 1 && viewedCycle && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-2.5 py-1.5 text-[11px]">
            <button
              type="button"
              disabled={viewingCycleIndex <= 0}
              onClick={() => setViewingCycleId(dayCycles[viewingCycleIndex - 1].id)}
              className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
              aria-label="이전 하루 보기"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center min-w-0">
              <span className={`font-bold ${isViewingActive ? 'text-emerald-300' : 'text-amber-300'}`}>
                {isViewingActive ? '현재 하루' : '이전 기록'}{' '}
              </span>
              <span className="text-slate-400">
                ({new Date(viewedCycle.wakeUpAt).getMonth() + 1}/{new Date(viewedCycle.wakeUpAt).getDate()} 기상 {formatTime(viewedCycle.wakeUpAt)})
              </span>
            </div>
            <button
              type="button"
              disabled={viewingCycleIndex >= dayCycles.length - 1}
              onClick={() => setViewingCycleId(dayCycles[viewingCycleIndex + 1].id)}
              className="rounded-lg p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
              aria-label="다음 하루 보기"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <p className="text-xs text-slate-400 flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> 나의 하루 섭취 칼로리
            </p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-white">
              {totals.calories.toLocaleString()}
              <span className="ml-1 text-xs sm:text-sm font-medium text-slate-400">
                / {effectiveGoalKcal.toLocaleString()} kcal
              </span>
            </p>
            {isViewingActive && dynamicBudget.activityBonusKcal > 0 && (
              <p className="mt-0.5 text-[10px] font-semibold text-teal-300">
                기본 {settings.dailyCalorieGoal.toLocaleString()} + 활동 보정 +{dynamicBudget.activityBonusKcal} kcal ({dynamicBudget.reason})
              </p>
            )}
            {settings.healthSync?.syncMealsToSamsungHealth && (
              <p className="mt-0.5 text-[10px] text-sky-300">
                🔄 삼성 헬스 식단 자동 역전송 켜짐
              </p>
            )}
          </div>
          <div className="text-right shrink-0">
            <span
              className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${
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
              기상 {formatTime((viewedCycle ?? activeCycle).wakeUpAt)} 기준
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

        {/* Personalized Macros based on Gender/Age/Weight/Goal */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {[
            { label: '탄수화물', val: totals.carbs, goal: nutritionRec.carbsG, color: 'bg-sky-400' },
            { label: '단백질', val: totals.protein, goal: nutritionRec.proteinG, color: 'bg-emerald-400' },
            { label: '지방', val: totals.fat, goal: nutritionRec.fatG, color: 'bg-amber-400' },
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
              <p className="mt-1 text-[10px] text-slate-500 text-right">추천 {m.goal}g</p>
            </div>
          ))}
        </div>

        {/* Coaching Tip & Quick Body Profile Toggle */}
        <div className="mt-3 rounded-2xl bg-slate-950/65 border border-slate-800 px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] text-emerald-200 leading-relaxed">{coachingTip}</p>
            <button
              onClick={() => setShowProfilePanel((v) => !v)}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
            >
              <User className="h-3 w-3 text-emerald-400" />
              {showProfilePanel ? '닫기' : '내 신체정보'}
            </button>
          </div>

          {showProfilePanel && (
            <div className="mt-3 border-t border-slate-800 pt-3">
              <NutritionProfileEditor
                profile={settings.profile}
                onChangeProfile={(next) => onUpdateSettings({ profile: next })}
                onApplyGoalCalories={(kcal) => {
                  onUpdateSettings({ dailyCalorieGoal: kcal });
                  setShowProfilePanel(false);
                }}
              />
            </div>
          )}
        </div>
      </section>

      {/* Quick Action Bar: Photo/AI Product + My Recipes */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => openModalForSlot('lunch', 'ai_photo')}
          className="flex items-center justify-center gap-1 rounded-2xl border border-purple-500/35 bg-purple-950/30 py-3 px-2 text-[11px] font-bold text-purple-200 hover:bg-purple-950/50 transition whitespace-nowrap"
        >
          <Camera className="h-4 w-4 text-purple-400 shrink-0" /> 사진 · 제품명 분석
        </button>
        <button
          onClick={() => openModalForSlot('lunch', 'recipes')}
          className="flex items-center justify-center gap-1 rounded-2xl border border-amber-500/35 bg-amber-950/25 py-3 px-2 text-[11px] font-bold text-amber-200 hover:bg-amber-950/40 transition whitespace-nowrap"
        >
          <ChefHat className="h-4 w-4 text-amber-400 shrink-0" /> 내 레시피 ({recipes.length + customFoods.length})
        </button>
      </div>

      {/* Meal Slots */}
      <div className="space-y-3">
        {(['breakfast', 'lunch', 'dinner', 'snack'] as MealSlot[]).map((slot) => {
          const meta = SLOT_META[slot];
          const sched = slot !== 'snack' ? scheduleBySlot.get(slot) : undefined;
          const logs = activeLogs.filter((l) => l.slot === slot);
          const slotKcal = logs.reduce((s, l) => s + l.calories, 0);

          return (
            <section key={slot} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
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
                      적정 시각:{' '}
                      <strong className="text-amber-300">
                        {formatTimeWithDayHint(sched.recommendedAt, now.toISOString())}
                      </strong>{' '}
                      (기상 +{sched.offsetHours}h)
                    </p>
                  )}
                </div>

                <button
                  onClick={() => openModalForSlot(slot, 'search')}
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

      {/* Modal: Unified Food Search + AI Photo/Name + Recipes + Favorites */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-2.5 sm:p-3 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-[calc(100vw-1.25rem)] sm:max-w-md flex-col rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base shrink-0">{SLOT_META[targetSlot].emoji}</span>
                <select
                  value={targetSlot}
                  onChange={(e) => setTargetSlot(e.target.value as MealSlot)}
                  className="rounded-lg bg-slate-800 px-2 py-1 text-xs font-bold text-white outline-none"
                >
                  {(Object.keys(SLOT_META) as MealSlot[]).map((k) => (
                    <option key={k} value={k}>
                      {SLOT_META[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white shrink-0">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 4 Mode Tabs */}
            <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 mx-3 mt-2.5 rounded-2xl text-[10px] font-semibold">
              {[
                { key: 'search' as const, label: '통합검색' },
                { key: 'ai_photo' as const, label: '📸 사진/AI' },
                { key: 'recipes' as const, label: '🍳 레시피' },
                { key: 'favorites' as const, label: `❤️ (${favoriteFoods.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  onClick={() => {
                    setSearchMode(t.key);
                    setSelectedFood(null);
                  }}
                  className={`rounded-xl py-2 px-0.5 whitespace-nowrap transition ${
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
                      className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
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
                      placeholder="음식명 또는 바코드 번호(8~14자리)..."
                      autoFocus
                      className="w-full rounded-2xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-10 text-sm text-white outline-none focus:border-indigo-500"
                    />
                    {loadingOnline && (
                      <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-400" />
                    )}
                  </div>

                  <label className="flex items-center gap-1.5 text-[11px] text-slate-400 px-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeOnlineApi}
                      onChange={(e) => setIncludeOnlineApi(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <Globe className="h-3 w-3 text-emerald-400" />
                    <span>무료 외부 API 실시간 검색 (OpenFoodFacts{settings.mfdsApiKey ? ' + 식약처' : ''})</span>
                  </label>

                  {apiWarnings.length > 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-300">
                      {apiWarnings[0]}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {results.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400">
                        <Database className="mx-auto h-7 w-7 text-slate-600 mb-2" />
                        검색 결과가 없습니다. [📸 사진/AI] 탭에서 제품명이나 사진으로 자동 등록해 보세요!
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
              ) : searchMode === 'ai_photo' ? (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-3 space-y-2.5">
                    <p className="text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                      <Camera className="h-4 w-4 text-indigo-400" /> 1차 무료 자동 스캔 (API 키 소모 0!)
                    </p>
                    <p className="text-[10px] text-slate-400">
                      먼저 무료 오프라인 OCR · 무료 DB로 추출합니다. 마음에 안 들 때만 아래에서 직접 수정하거나 Gemini flash-lite를 쓰세요.
                    </p>

                    <div className="flex gap-1.5 w-full min-w-0">
                      <input
                        type="text"
                        value={aiProductHint}
                        onChange={(e) => setAiProductHint(e.target.value)}
                        placeholder="제품명 (예: 바나나맛우유)"
                        className="flex-1 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={handleFirstPassByProductName}
                        className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <Search className="h-3.5 w-3.5 shrink-0" /> 1차 찾기
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex items-center justify-center gap-1 rounded-xl bg-indigo-600 py-2.5 px-2 text-[11px] font-bold text-white hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" /> 영양표 촬영 (OCR)
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => galleryInputRef.current?.click()}
                        className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 py-2.5 px-2 text-[11px] font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                      >
                        <ImageIcon className="h-3.5 w-3.5 shrink-0" /> 앨범 선택 (OCR)
                      </button>
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoSelected}
                        className="hidden"
                      />
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoSelected}
                        className="hidden"
                      />
                    </div>

                    {aiLoading && (
                      <div className="flex items-center justify-center gap-2 py-2 text-xs text-indigo-300">
                        <Loader2 className="h-4 w-4 animate-spin" /> 영양성분을 추출하는 중...
                      </div>
                    )}

                    {aiPreviewUrl && (
                      <img
                        src={aiPreviewUrl}
                        alt="업로드된 식품 사진"
                        className="mx-auto max-h-28 rounded-xl border border-slate-700 object-contain"
                      />
                    )}

                    {firstPassCandidates.length > 1 && (
                      <div className="space-y-1">
                        <p className="text-[10px] text-slate-400">1차 무료 DB 다른 후보 (탭하여 교체):</p>
                        <div className="flex flex-wrap gap-1">
                          {firstPassCandidates.slice(0, 5).map((cand) => (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() =>
                                applyFoodToForm(cand, 'custom', `"${cand.name}" 후보를 선택했습니다.`)
                              }
                              className="rounded-lg bg-slate-900 border border-slate-700 px-2 py-1 text-[10px] text-slate-200 hover:border-emerald-400"
                            >
                              {cand.name} ({cand.calories}kcal)
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiError && (
                      <p className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-[11px] text-rose-300">
                        {aiError}
                      </p>
                    )}

                    {aiNote && (
                      <p className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-300 leading-relaxed">
                        {aiNote}
                      </p>
                    )}

                    {/* Optional 2nd-pass Gemini flash-lite button ONLY when user wants AI re-check */}
                    {(hasFirstPassDone || lastPhotoPayload || aiProductHint.trim().length > 0) && (
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={handleFallbackGeminiFlashLite}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-600/20 py-2 text-[11px] font-bold text-purple-200 hover:bg-purple-600/35 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-purple-300" />
                        <Wand2 className="h-3.5 w-3.5 text-purple-300" />
                        결과가 마음에 안 드나요? Gemini flash-lite로 다시 분석
                      </button>
                    )}
                  </div>

                  {/* Editable Nutrition Form -> Save to My Products permanently */}
                  <form onSubmit={(e) => handleSaveCustomProduct(e, true)} className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="text-[11px] text-slate-400">제품/음식 이름</label>
                        <input
                          type="text"
                          required
                          value={cfName}
                          onChange={(e) => setCfName(e.target.value)}
                          placeholder="자동 채워짐 또는 직접 입력"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400">브랜드</label>
                        <input
                          type="text"
                          value={cfBrand}
                          onChange={(e) => setCfBrand(e.target.value)}
                          placeholder="선택"
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-400">제공량</label>
                        <input
                          type="number"
                          value={cfServingSize}
                          onChange={(e) => setCfServingSize(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-400">단위</label>
                        <input
                          type="text"
                          value={cfServingUnit}
                          onChange={(e) => setCfServingUnit(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-emerald-400 font-bold">칼로리(kcal)</label>
                        <input
                          type="number"
                          required
                          value={cfKcal}
                          onChange={(e) => setCfKcal(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-emerald-500/40 bg-slate-950 px-2.5 py-2 text-xs font-bold text-emerald-300"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: '탄수화물(g)', val: cfCarbs, set: setCfCarbs },
                        { label: '단백질(g)', val: cfProtein, set: setCfProtein },
                        { label: '지방(g)', val: cfFat, set: setCfFat },
                        { label: '당류(g)', val: cfSugar, set: setCfSugar },
                        { label: '나트륨(mg)', val: cfSodium, set: setCfSodium },
                      ].map((f) => (
                        <div key={f.label} className="min-w-0">
                          <label className="text-[10px] text-slate-400 block truncate">{f.label}</label>
                          <input
                            type="number"
                            step={0.5}
                            value={f.val}
                            onChange={(e) => f.set(Number(e.target.value))}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => handleSaveCustomProduct(e, false)}
                        className="rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                      >
                        내 제품에만 저장
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        저장 & 오늘 식단 기록
                      </button>
                    </div>
                  </form>
                </div>
              ) : searchMode === 'recipes' ? (
                <div className="space-y-3">
                  {buildingRecipe ? (
                    <form onSubmit={handleSaveRecipe} className="space-y-3 rounded-2xl border border-amber-500/30 bg-slate-950/80 p-3.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-amber-300">🍳 새 요리 레시피 만들기</h4>
                        <button
                          type="button"
                          onClick={() => setBuildingRecipe(false)}
                          className="text-xs text-slate-400"
                        >
                          취소
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="text"
                          required
                          value={recipeName}
                          onChange={(e) => setRecipeName(e.target.value)}
                          placeholder="레시피 이름 (예: 참치계란덮밥)"
                          className="col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <input
                          type="number"
                          min={1}
                          value={recipeServings}
                          onChange={(e) => setRecipeServings(Number(e.target.value))}
                          placeholder="몇 인분"
                          title="총 인분 수"
                          className="rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                        />
                      </div>

                      {/* Search ingredients to add */}
                      <div>
                        <input
                          type="text"
                          value={ingQuery}
                          onChange={(e) => setIngQuery(e.target.value)}
                          placeholder="재료 검색 후 탭하여 추가 (햇반, 계란, 닭가슴살...)"
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {ingSearchPool.map((f) => (
                            <button
                              type="button"
                              key={f.id}
                              onClick={() => addIngredientToRecipe(f)}
                              className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-slate-200 hover:bg-indigo-600"
                            >
                              + {f.name} ({f.calories})
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Selected Ingredients */}
                      {recipeIngredients.length > 0 && (
                        <div className="space-y-1.5 border-t border-slate-800 pt-2">
                          {recipeIngredients.map((ing) => (
                            <div
                              key={ing.id}
                              className="flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="truncate text-slate-200">{ing.foodName}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <input
                                  type="number"
                                  step={0.5}
                                  min={0.5}
                                  value={ing.servings}
                                  onChange={(e) =>
                                    setRecipeIngredients((prev) =>
                                      prev.map((x) =>
                                        x.id === ing.id
                                          ? { ...x, servings: Math.max(0.1, Number(e.target.value) || 1) }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-12 rounded bg-slate-800 px-1 py-0.5 text-center text-[10px] text-white"
                                />
                                <span className="text-emerald-300 font-bold">
                                  {Math.round(ing.calories * ing.servings)}kcal
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRecipeIngredients((prev) => prev.filter((x) => x.id !== ing.id))
                                  }
                                  className="text-rose-400"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                          <p className="text-right text-[11px] font-bold text-amber-300">
                            총 {recipeTotals.cal} kcal (1인분 당 {Math.round(recipeTotals.cal / Math.max(1, recipeServings))} kcal · 단 {Math.round((recipeTotals.protein / Math.max(1, recipeServings)) * 10) / 10}g)
                          </p>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={recipeIngredients.length === 0}
                        className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-40"
                      >
                        내 레시피로 저장하기
                      </button>
                    </form>
                  ) : (
                    <button
                      onClick={() => setBuildingRecipe(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/10 py-3 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
                    >
                      <Plus className="h-4 w-4" /> 새 요리 레시피 만들기 (재료 합산)
                    </button>
                  )}

                  {/* Saved Recipes */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-slate-400">저장된 내 레시피 ({recipes.length})</p>
                    {recipes.map((rcp) => (
                      <div
                        key={rcp.id}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                      >
                        <button
                          onClick={() => selectRecipeAsFood(rcp)}
                          className="flex-1 text-left min-w-0 pr-2"
                        >
                          <p className="text-xs font-bold text-white truncate">🍳 {rcp.name}</p>
                          <p className="text-[10px] text-slate-400">
                            1인분 {Math.round(rcp.totalCalories / Math.max(1, rcp.servingsCount))} kcal · 단{' '}
                            {Math.round((rcp.totalProtein / Math.max(1, rcp.servingsCount)) * 10) / 10}g · 재료{' '}
                            {rcp.ingredients.length}개
                          </p>
                        </button>
                        <button
                          onClick={() => onDeleteRecipe(rcp.id)}
                          className="p-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Saved Custom / AI Products */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <p className="text-[11px] font-bold text-slate-400">
                      사진/AI · 직접 저장한 내 제품 ({customFoods.length})
                    </p>
                    {customFoods.length === 0 ? (
                      <p className="text-center text-[11px] text-slate-500 py-3">
                        [📸 사진/AI] 탭에서 자주 먹는 제품을 저장해 두면 이곳에 보관됩니다.
                      </p>
                    ) : (
                      customFoods.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                        >
                          <button
                            onClick={() => {
                              setSelectedFood(item);
                              setServings(1);
                            }}
                            className="flex-1 text-left min-w-0 pr-2"
                          >
                            <p className="text-xs font-bold text-white truncate">{item.name}</p>
                            <p className="text-[10px] text-slate-400">
                              {item.calories} kcal · 탄{item.carbs} 단{item.protein} 지{item.fat}
                            </p>
                          </button>
                          <button
                            onClick={() => onDeleteCustomFood(item.id)}
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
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
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
