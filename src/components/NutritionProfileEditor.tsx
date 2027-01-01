import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Info } from 'lucide-react';
import type { NutritionGoal, UserProfile } from '../types';
import { ACTIVITY_OPTIONS, computeNutritionRecommendation } from '../utils/rhythm';

interface NutritionProfileEditorProps {
  profile: UserProfile;
  onChangeProfile: (next: UserProfile) => void;
  onApplyGoalCalories: (kcal: number) => void;
}

/**
 * 숫자 입력 시 백스페이스로 빈 칸을 만들어도 기본값으로 강제 복원되지 않는 안전한 신체정보 편집기
 * + 체중감량 / 체중유지 / 근육증가 선택 시 칼로리 & 탄단지 산출 근거 상세 안내
 */
export const NutritionProfileEditor: React.FC<NutritionProfileEditorProps> = ({
  profile,
  onChangeProfile,
  onApplyGoalCalories,
}) => {
  const [ageStr, setAgeStr] = useState(String(profile.age));
  const [heightStr, setHeightStr] = useState(String(profile.heightCm));
  const [weightStr, setWeightStr] = useState(String(profile.weightKg));
  const [bodyFatStr, setBodyFatStr] = useState(
    profile.bodyFatPercent !== undefined ? String(profile.bodyFatPercent) : ''
  );

  // Sync only when external profile changed drastically (e.g., reset/import/Health Connect sync)
  useEffect(() => {
    if (ageStr !== '' && Number(ageStr) !== profile.age) setAgeStr(String(profile.age));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.age]);
  useEffect(() => {
    if (heightStr !== '' && Number(heightStr) !== profile.heightCm) setHeightStr(String(profile.heightCm));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.heightCm]);
  useEffect(() => {
    if (weightStr !== '' && Number(weightStr) !== profile.weightKg) setWeightStr(String(profile.weightKg));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.weightKg]);
  useEffect(() => {
    const target = profile.bodyFatPercent !== undefined ? String(profile.bodyFatPercent) : '';
    if (target !== '' && Number(bodyFatStr) !== profile.bodyFatPercent) {
      setBodyFatStr(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.bodyFatPercent]);

  const rec = useMemo(() => computeNutritionRecommendation(profile), [profile]);

  const handleNumericChange = (
    raw: string,
    setter: (v: string) => void,
    field: 'age' | 'heightCm' | 'weightKg',
    min: number,
    max: number
  ) => {
    // Allow clearing completely or typing decimal/digits freely
    if (raw === '' || /^\d{0,3}(\.\d?)?$/.test(raw)) {
      setter(raw);
      const parsed = parseFloat(raw);
      if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
        onChangeProfile({ ...profile, [field]: parsed });
      }
    }
  };

  const handleBlurRestore = (
    raw: string,
    setter: (v: string) => void,
    fallbackValue: number,
    min: number,
    max: number
  ) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
      setter(String(fallbackValue));
    }
  };

  return (
    <div className="space-y-3 text-xs w-full min-w-0">
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label className="text-[10px] text-slate-400">성별</label>
          <select
            value={profile.gender}
            onChange={(e) =>
              onChangeProfile({ ...profile, gender: e.target.value as 'male' | 'female' })
            }
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          >
            <option value="male">남성</option>
            <option value="female">여성</option>
          </select>
        </div>
        <div className="min-w-0">
          <label className="text-[10px] text-slate-400">나이(세)</label>
          <input
            type="text"
            inputMode="numeric"
            value={ageStr}
            onChange={(e) => handleNumericChange(e.target.value, setAgeStr, 'age', 10, 100)}
            onBlur={() => handleBlurRestore(ageStr, setAgeStr, profile.age, 10, 100)}
            placeholder="27"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          />
        </div>
        <div className="min-w-0">
          <label className="text-[10px] text-slate-400">키(cm)</label>
          <input
            type="text"
            inputMode="decimal"
            value={heightStr}
            onChange={(e) => handleNumericChange(e.target.value, setHeightStr, 'heightCm', 120, 230)}
            onBlur={() => handleBlurRestore(heightStr, setHeightStr, profile.heightCm, 120, 230)}
            placeholder="173"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          />
        </div>
        <div className="min-w-0">
          <label className="text-[10px] text-slate-400">체중(kg)</label>
          <input
            type="text"
            inputMode="decimal"
            value={weightStr}
            onChange={(e) => handleNumericChange(e.target.value, setWeightStr, 'weightKg', 30, 250)}
            onBlur={() => handleBlurRestore(weightStr, setWeightStr, profile.weightKg, 30, 250)}
            placeholder="89"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          />
        </div>
      </div>

      {/* Optional Body Fat % (Auto-filled from Atflee/Samsung Health or manual) */}
      <div className="grid grid-cols-2 gap-2 items-end">
        <div className="min-w-0">
          <label className="text-[10px] text-slate-400">체지방률 % (선택 · 체중계 자동)</label>
          <input
            type="text"
            inputMode="decimal"
            value={bodyFatStr}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '' || /^\d{0,2}(\.\d?)?$/.test(raw)) {
                setBodyFatStr(raw);
                if (raw === '') {
                  onChangeProfile({ ...profile, bodyFatPercent: undefined });
                } else {
                  const parsed = parseFloat(raw);
                  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 60) {
                    onChangeProfile({ ...profile, bodyFatPercent: parsed });
                  }
                }
              }
            }}
            placeholder="예: 22.5"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          />
        </div>
        <label className="flex items-center justify-between gap-1.5 rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-[10px] text-slate-300 cursor-pointer">
          <span className="leading-tight">체지방률 기반 정밀 BMR</span>
          <input
            type="checkbox"
            checked={profile.useKatchMcArdle !== false}
            onChange={(e) => onChangeProfile({ ...profile, useKatchMcArdle: e.target.checked })}
            className="h-4 w-4 shrink-0 accent-teal-500"
          />
        </label>
      </div>

      {/* Activity Level Selector */}
      <div>
        <label className="text-[10px] text-slate-400">평소 활동량 (칼로리 계산에 큰 영향)</label>
        <select
          value={profile.activityFactor}
          onChange={(e) => onChangeProfile({ ...profile, activityFactor: Number(e.target.value) })}
          className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
        >
          {ACTIVITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label} — {opt.desc}
            </option>
          ))}
        </select>
      </div>

      {/* Goal Selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            { key: 'lose', label: '체중 감량' },
            { key: 'maintain', label: '체중 유지' },
            { key: 'gain', label: '근육 증가' },
          ] as Array<{ key: NutritionGoal; label: string }>
        ).map((g) => (
          <button
            type="button"
            key={g.key}
            onClick={() => onChangeProfile({ ...profile, goal: g.key })}
            className={`rounded-xl border py-2 text-xs font-bold transition ${
              profile.goal === g.key
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-800 bg-slate-950 text-slate-400'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {/* Transparent Calculation & Macro Ratio Explanation Card */}
      <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-slate-200 min-w-0">
            <Activity className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              {rec.goalLabel} 추천:{' '}
              <strong className="text-sm text-emerald-300">{rec.targetCalories.toLocaleString()} kcal</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => onApplyGoalCalories(rec.targetCalories)}
            className="shrink-0 whitespace-nowrap rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
          >
            목표 적용
          </button>
        </div>

        {/* Step-by-step Calorie Derivation */}
        <div className="rounded-xl bg-slate-900/90 p-2.5 space-y-1 text-[11px]">
          <p className="font-bold text-sky-300 flex items-center gap-1">
            <Info className="h-3.5 w-3.5" /> 왜 {rec.targetCalories.toLocaleString()} kcal가 나왔나요?
          </p>
          <p className="text-slate-300">
            • 기초대사량(BMR): <strong>{rec.bmr.toLocaleString()} kcal</strong>{' '}
            <span className="text-slate-500">({rec.bmrFormula})</span>
          </p>
          <p className="text-slate-300">
            • 활동대사량(TDEE): <strong>{rec.tdee.toLocaleString()} kcal</strong>{' '}
            <span className="text-slate-500">({rec.activityLabel})</span>
          </p>
          <p className="text-slate-300">
            • {rec.goalLabel} 보정:{' '}
            <strong className={rec.deltaCalories < 0 ? 'text-amber-300' : 'text-emerald-300'}>
              {rec.deltaCalories >= 0 ? `+${rec.deltaCalories}` : rec.deltaCalories} kcal
            </strong>{' '}
            → <strong>{rec.targetCalories.toLocaleString()} kcal</strong>
          </p>
          <p className="pt-1 text-[10px] text-slate-400 leading-relaxed">{rec.calorieReason}</p>
        </div>

        {/* Macro Ratio Derivation */}
        <div className="rounded-xl bg-slate-900/90 p-2.5 space-y-1 text-[11px]">
          <p className="font-bold text-amber-300">
            영양성분 비율 근거 (탄 {rec.carbsPct}% : 단 {rec.proteinPct}% : 지 {rec.fatPct}%)
          </p>
          <div className="grid grid-cols-3 gap-1.5 text-center pt-0.5">
            <div className="rounded-lg bg-slate-950 py-1.5">
              <p className="text-[10px] text-sky-300">탄수화물 {rec.carbsPct}%</p>
              <p className="text-xs font-bold text-white">{rec.carbsG}g</p>
            </div>
            <div className="rounded-lg bg-slate-950 py-1.5">
              <p className="text-[10px] text-emerald-300">단백질 {rec.proteinPct}%</p>
              <p className="text-xs font-bold text-white">{rec.proteinG}g</p>
            </div>
            <div className="rounded-lg bg-slate-950 py-1.5">
              <p className="text-[10px] text-amber-300">지방 {rec.fatPct}%</p>
              <p className="text-xs font-bold text-white">{rec.fatG}g</p>
            </div>
          </div>
          <p className="pt-1 text-[10px] text-slate-400 leading-relaxed">{rec.macroReason}</p>
        </div>
      </div>
    </div>
  );
};
