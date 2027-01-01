import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calculator,
  CheckCircle2,
  Download,
  KeyRound,
  Moon,
  RotateCcw,
  Sliders,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DayCycle, MealLog, UserSettings } from '../types';
import {
  calculateRecommendedCalories,
  formatTime,
  getActualSleepHours,
} from '../utils/rhythm';
import { searchMfdsFoods } from '../utils/foodApi';

interface SettingsStatsViewProps {
  dayCycles: DayCycle[];
  mealLogs: MealLog[];
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportJson: () => string;
  onImportJson: (json: string) => boolean;
  onResetEmpty: () => void;
  onResetSample: () => void;
}

export const SettingsStatsView: React.FC<SettingsStatsViewProps> = ({
  dayCycles,
  mealLogs,
  settings,
  onUpdateSettings,
  onExportJson,
  onImportJson,
  onResetEmpty,
  onResetSample,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState(settings.mfdsApiKey);
  const [apiTestStatus, setApiTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingApi, setTestingApi] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2600);
  };

  const recentCycles = useMemo(() => {
    return dayCycles.slice(-7).map((c) => {
      const sleepH = getActualSleepHours(c);
      const kcal = mealLogs
        .filter((m) => m.dayCycleId === c.id)
        .reduce((sum, m) => sum + m.calories, 0);
      const d = new Date(c.wakeUpAt);
      return {
        id: c.id,
        dateLabel: `${d.getMonth() + 1}/${d.getDate()}`,
        wakeTime: formatTime(c.wakeUpAt),
        sleepHours: sleepH,
        kcal,
      };
    });
  }, [dayCycles, mealLogs]);

  const avgSleep = useMemo(() => {
    const valid = recentCycles.filter((c) => c.sleepHours !== null).map((c) => c.sleepHours!);
    if (valid.length === 0) return null;
    return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
  }, [recentCycles]);

  const recommendedBmrKcal = useMemo(
    () => calculateRecommendedCalories(settings.profile),
    [settings.profile]
  );

  const handleSaveAndTestApiKey = async () => {
    onUpdateSettings({ mfdsApiKey: apiKeyDraft.trim() });
    if (!apiKeyDraft.trim()) {
      setApiTestStatus({ ok: true, msg: '식약처 API 키가 비워졌습니다. (OpenFoodFacts + 내장 DB 사용)' });
      return;
    }
    setTestingApi(true);
    setApiTestStatus(null);
    try {
      const items = await searchMfdsFoods('김치찌개', apiKeyDraft.trim());
      setApiTestStatus({
        ok: true,
        msg: `연동 성공! "김치찌개" 기준 ${items.length}개 식약처 영양 데이터를 불러왔습니다.`,
      });
    } catch (err) {
      setApiTestStatus({
        ok: false,
        msg: `키는 저장되었으나 테스트 호출 실패: ${err instanceof Error ? err.message : '오류'} (키 승인 대기 중이거나 CORS 제한일 수 있습니다)`,
      });
    } finally {
      setTestingApi(false);
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([onExportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftday-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('JSON 백업 파일이 다운로드되었습니다.');
  };

  const handleUploadBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportJson(String(reader.result ?? ''));
      showNotice(ok ? '백업 데이터를 성공적으로 복원했습니다!' : '올바른 ShiftDay 백업 파일이 아닙니다.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4 pb-6">
      {feedback && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {feedback}
        </div>
      )}

      {/* Sleep & Rhythm Trend Report */}
      <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4 text-indigo-400" /> 최근 수면 & 기상 리듬
          </h2>
          {avgSleep !== null && (
            <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-bold text-indigo-300">
              평균 {avgSleep}시간
            </span>
          )}
        </div>

        {recentCycles.length === 0 ? (
          <p className="mt-4 text-center text-xs text-slate-500 py-4">
            아직 기록된 수면/기상 사이클이 없습니다.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-7 gap-1.5 items-end h-36">
            {recentCycles.map((c) => {
              const barPct = c.sleepHours ? Math.min(100, Math.round((c.sleepHours / 10) * 100)) : 8;
              return (
                <div key={c.id} className="flex flex-col items-center h-full justify-end">
                  <span className="text-[10px] font-semibold text-indigo-300 mb-1">
                    {c.sleepHours ? `${c.sleepHours}h` : '진행'}
                  </span>
                  <div className="w-full max-w-[28px] h-20 rounded-t-lg bg-slate-800/80 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-t-lg ${
                        c.sleepHours && c.sleepHours >= settings.targetSleepHours
                          ? 'bg-gradient-to-t from-indigo-600 to-emerald-400'
                          : 'bg-gradient-to-t from-indigo-600 to-purple-400'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="mt-1 text-[10px] text-amber-300 font-mono">{c.wakeTime}</span>
                  <span className="text-[9px] text-slate-500">{c.dateLabel}</span>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-2 text-[10px] text-slate-400 text-center">
          노란색 시각은 각 하루의 기상 시각(T₀) 변화 추이입니다.
        </p>
      </section>

      {/* Rhythm & Meal Offset Settings */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3.5">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Sliders className="h-4 w-4 text-amber-400" /> 나만의 수면 · 식사 시간표 규칙
        </h3>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] text-slate-400">목표 수면 시간 (시간)</label>
            <input
              type="number"
              min={5}
              max={11}
              step={0.5}
              value={settings.targetSleepHours}
              onChange={(e) =>
                onUpdateSettings({ targetSleepHours: Math.max(5, Math.min(11, Number(e.target.value) || 7.5)) })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400">카페인 컷오프 (취침 N시간 전)</label>
            <input
              type="number"
              min={2}
              max={10}
              step={1}
              value={settings.caffeineCutoffBeforeSleepHours}
              onChange={(e) =>
                onUpdateSettings({
                  caffeineCutoffBeforeSleepHours: Math.max(2, Math.min(10, Number(e.target.value) || 6)),
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="text-[11px] text-slate-400">아침 (기상 +h)</label>
            <input
              type="number"
              min={0}
              max={6}
              step={0.5}
              value={settings.mealOffsets.breakfast}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, breakfast: Number(e.target.value) || 1 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400">점심 (기상 +h)</label>
            <input
              type="number"
              min={2}
              max={10}
              step={0.5}
              value={settings.mealOffsets.lunch}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, lunch: Number(e.target.value) || 5.5 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-[11px] text-slate-400">저녁 (기상 +h)</label>
            <input
              type="number"
              min={5}
              max={15}
              step={0.5}
              value={settings.mealOffsets.dinner}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, dinner: Number(e.target.value) || 10.5 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
            />
          </div>
        </div>
      </section>

      {/* Calorie Goal & BMR/TDEE Calculator */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Calculator className="h-4 w-4 text-emerald-400" /> 일일 목표 칼로리 & BMR 계산기
          </h3>
        </div>

        <div>
          <label className="text-[11px] text-slate-400">하루 목표 칼로리 (kcal)</label>
          <input
            type="number"
            min={1000}
            max={5000}
            step={50}
            value={settings.dailyCalorieGoal}
            onChange={(e) =>
              onUpdateSettings({ dailyCalorieGoal: Math.max(1000, Number(e.target.value) || 2000) })
            }
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-emerald-300"
          />
        </div>

        <div className="grid grid-cols-4 gap-2 text-xs">
          <div>
            <label className="text-[10px] text-slate-400">성별</label>
            <select
              value={settings.profile.gender}
              onChange={(e) =>
                onUpdateSettings({
                  profile: { ...settings.profile, gender: e.target.value as 'male' | 'female' },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            >
              <option value="male">남성</option>
              <option value="female">여성</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-400">나이</label>
            <input
              type="number"
              value={settings.profile.age}
              onChange={(e) =>
                onUpdateSettings({ profile: { ...settings.profile, age: Number(e.target.value) || 25 } })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400">키(cm)</label>
            <input
              type="number"
              value={settings.profile.heightCm}
              onChange={(e) =>
                onUpdateSettings({ profile: { ...settings.profile, heightCm: Number(e.target.value) || 170 } })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="text-[10px] text-slate-400">체중(kg)</label>
            <input
              type="number"
              value={settings.profile.weightKg}
              onChange={(e) =>
                onUpdateSettings({ profile: { ...settings.profile, weightKg: Number(e.target.value) || 65 } })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-2.5 border border-slate-800">
          <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            추천 유지 칼로리: <strong className="text-emerald-300">{recommendedBmrKcal} kcal</strong>
          </div>
          <button
            onClick={() => {
              onUpdateSettings({ dailyCalorieGoal: recommendedBmrKcal });
              showNotice(`목표 칼로리가 ${recommendedBmrKcal} kcal로 적용되었습니다.`);
            }}
            className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
          >
            목표에 적용
          </button>
        </div>
      </section>

      {/* Free MFDS Calorie API Key Setup */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <KeyRound className="h-4 w-4 text-sky-400" /> 무료 식약처 식품영양성분 API 연동 (선택)
        </h3>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          기본적으로 <strong className="text-emerald-300">Open Food Facts 무료 API</strong> + 한국 음식 내장 DB가 키 없이 바로 작동합니다. 공공데이터포털(<span className="text-sky-300">data.go.kr</span>)에서 <em>"식품의약품안전처_식품영양성분DB정보"</em> 무료 인증키를 발급받아 입력하면 수만 개 한국 외식·가공식품까지 함께 검색됩니다.
        </p>

        <div className="flex gap-2">
          <input
            type="password"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="공공데이터포털 Service Key 입력"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
          />
          <button
            onClick={handleSaveAndTestApiKey}
            disabled={testingApi}
            className="shrink-0 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {testingApi ? '테스트 중...' : '저장/테스트'}
          </button>
        </div>

        {apiTestStatus && (
          <div
            className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-1.5 ${
              apiTestStatus.ok
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{apiTestStatus.msg}</span>
          </div>
        )}
      </section>

      {/* Theme & Data Backup / Reset */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-200">화면 테마</span>
          <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs">
            <button
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                settings.theme === 'dark' ? 'bg-indigo-600 text-white' : 'text-slate-400'
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> 다크 (야간 추천)
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                settings.theme === 'light' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              <Sun className="h-3.5 w-3.5" /> 라이트
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            onClick={handleDownloadBackup}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> JSON 백업
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" /> 백업 복원
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleUploadBackup}
            className="hidden"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-3">
          <button
            onClick={() => {
              if (window.confirm('모든 기록을 비우고 처음부터 깨끗하게 시작할까요?')) {
                onResetEmpty();
                showNotice('모든 데이터가 비워졌습니다.');
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" /> 내 데이터로 새로 시작
          </button>
          <button
            onClick={() => {
              if (window.confirm('데모 샘플 데이터를 다시 불러올까요?')) {
                onResetSample();
                showNotice('샘플 데이터가 복원되었습니다.');
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 샘플 데이터 복원
          </button>
        </div>
      </section>
    </div>
  );
};
