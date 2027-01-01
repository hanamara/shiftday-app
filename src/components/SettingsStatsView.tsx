import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calculator,
  CheckCircle2,
  Download,
  KeyRound,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DayCycle, MealLog, NutritionGoal, UserSettings } from '../types';
import {
  computeNutritionRecommendation,
  formatTime,
  getActualSleepHours,
} from '../utils/rhythm';
import { searchMfdsFoods } from '../utils/foodApi';
import { analyzeNutritionFromProductName } from '../utils/aiNutrition';
import {
  checkForAppUpdate,
  getInstalledAppVersion,
  type AppVersionInfo,
  type UpdateCheckResult,
} from '../utils/appUpdater';

interface SettingsStatsViewProps {
  dayCycles: DayCycle[];
  mealLogs: MealLog[];
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportJson: () => string;
  onImportJson: (json: string) => boolean;
  onResetEmpty: () => void;
  onResetSample: () => void;
  onFoundUpdate?: (info: UpdateCheckResult) => void;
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
  onFoundUpdate,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [appVersion, setAppVersion] = useState<AppVersionInfo>({ versionCode: 0, versionName: 'Web' });
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    void getInstalledAppVersion().then(setAppVersion);
  }, []);

  const handleManualUpdateCheck = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate();
      if (!res.isNative) {
        showNotice('웹 미리보기 환경입니다. 안드로이드 앱에서 자동 업데이트가 동작합니다.');
      } else if (res.hasUpdate) {
        onFoundUpdate?.(res);
      } else if (res.error) {
        showNotice(`업데이트 확인 실패: ${res.error}`);
      } else {
        showNotice(`현재 최신 버전(v${res.current.versionName})을 사용 중입니다!`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const [mfdsDraft, setMfdsDraft] = useState(settings.mfdsApiKey);
  const [mfdsStatus, setMfdsStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingMfds, setTestingMfds] = useState(false);

  const [geminiDraft, setGeminiDraft] = useState(settings.geminiApiKey);
  const [geminiStatus, setGeminiStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);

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

  const nutritionRec = useMemo(
    () => computeNutritionRecommendation(settings.profile),
    [settings.profile]
  );

  const handleSaveAndTestMfds = async () => {
    onUpdateSettings({ mfdsApiKey: mfdsDraft.trim() });
    if (!mfdsDraft.trim()) {
      setMfdsStatus({ ok: true, msg: '식약처 키가 비워졌습니다. (OpenFoodFacts + 내장 DB 사용)' });
      return;
    }
    setTestingMfds(true);
    setMfdsStatus(null);
    try {
      const items = await searchMfdsFoods('김치찌개', mfdsDraft.trim());
      setMfdsStatus({
        ok: true,
        msg: `식약처 연동 성공! "김치찌개" ${items.length}개 데이터 조회 완료.`,
      });
    } catch (err) {
      setMfdsStatus({
        ok: false,
        msg: `키는 저장됨 · 테스트 실패: ${err instanceof Error ? err.message : '오류'}`,
      });
    } finally {
      setTestingMfds(false);
    }
  };

  const handleSaveAndTestGemini = async () => {
    onUpdateSettings({ geminiApiKey: geminiDraft.trim() });
    if (!geminiDraft.trim()) {
      setGeminiStatus({ ok: true, msg: 'Gemini 키가 비워졌습니다.' });
      return;
    }
    setTestingGemini(true);
    setGeminiStatus(null);
    try {
      const res = await analyzeNutritionFromProductName('바나나맛우유', geminiDraft.trim());
      setGeminiStatus({
        ok: true,
        msg: `Gemini AI 연동 성공! (${res.food.name}: ${res.food.calories} kcal)`,
      });
    } catch (err) {
      setGeminiStatus({
        ok: false,
        msg: `키는 저장됨 · 테스트 실패: ${err instanceof Error ? err.message : '오류'}`,
      });
    } finally {
      setTestingGemini(false);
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
      showNotice(ok ? '백업 데이터를 복원했습니다!' : '올바른 백업 파일이 아닙니다.');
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
      </section>

      {/* Free API Keys Section (Dual-backed up on Android native!) */}
      <section className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <KeyRound className="h-4 w-4 text-sky-400" /> 무료 API 키 연동
          </h3>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3 w-3" /> 업데이트 시 키 보존
          </span>
        </div>

        {/* 1. Gemini API Key for Photo/Product AI */}
        <div className="space-y-2 rounded-xl bg-slate-950/60 border border-slate-800 p-3">
          <p className="text-xs font-bold text-purple-300 flex items-center gap-1">
            <Sparkles className="h-3.5 w-3.5" /> 1. Google Gemini API 키 (사진 · 제품명 영양성분 분석)
          </p>
          <p className="text-[11px] text-slate-400">
            Google AI Studio (<span className="text-purple-300">aistudio.google.com/apikey</span>)에서 무료 발급
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={geminiDraft}
              onChange={(e) => setGeminiDraft(e.target.value)}
              placeholder="AIza... 무료 키 붙여넣기"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-purple-500"
            />
            <button
              onClick={handleSaveAndTestGemini}
              disabled={testingGemini}
              className="shrink-0 rounded-xl bg-purple-600 px-3 py-2 text-xs font-bold text-white hover:bg-purple-500 disabled:opacity-50"
            >
              {testingGemini ? '확인중' : '저장/테스트'}
            </button>
          </div>
          {geminiStatus && (
            <div
              className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-center gap-1.5 ${
                geminiStatus.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{geminiStatus.msg}</span>
            </div>
          )}
        </div>

        {/* 2. MFDS Public Data API Key */}
        <div className="space-y-2 rounded-xl bg-slate-950/60 border border-slate-800 p-3">
          <p className="text-xs font-bold text-sky-300">
            2. 식약처 식품영양성분 DB 키 (공공데이터포털 무료)
          </p>
          <p className="text-[11px] text-slate-400">
            <span className="text-sky-300">data.go.kr</span> → "식품영양성분DB정보" 활용신청 → Decoding 키 입력
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={mfdsDraft}
              onChange={(e) => setMfdsDraft(e.target.value)}
              placeholder="공공데이터포털 Service Key"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
            />
            <button
              onClick={handleSaveAndTestMfds}
              disabled={testingMfds}
              className="shrink-0 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {testingMfds ? '확인중' : '저장/테스트'}
            </button>
          </div>
          {mfdsStatus && (
            <div
              className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-center gap-1.5 ${
                mfdsStatus.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{mfdsStatus.msg}</span>
            </div>
          )}
        </div>
      </section>

      {/* Personalized Nutrition & Body Profile */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Calculator className="h-4 w-4 text-emerald-400" /> 내 신체정보 & 맞춤 영양성분 추천
        </h3>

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
                onUpdateSettings({ profile: { ...settings.profile, age: Number(e.target.value) || 24 } })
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
                onUpdateSettings({ profile: { ...settings.profile, heightCm: Number(e.target.value) || 175 } })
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
                onUpdateSettings({ profile: { ...settings.profile, weightKg: Number(e.target.value) || 70 } })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { key: 'lose', label: '체지방 감량' },
              { key: 'maintain', label: '체중 유지' },
              { key: 'gain', label: '근육 증량' },
            ] as Array<{ key: NutritionGoal; label: string }>
          ).map((g) => (
            <button
              key={g.key}
              onClick={() => onUpdateSettings({ profile: { ...settings.profile, goal: g.key } })}
              className={`rounded-xl border py-2 text-xs font-bold ${
                settings.profile.goal === g.key
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-800 bg-slate-950 text-slate-400'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="rounded-xl bg-slate-950/70 p-3 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              추천 목표: <strong className="text-emerald-300">{nutritionRec.targetCalories} kcal</strong>
            </span>
            <button
              onClick={() => {
                onUpdateSettings({ dailyCalorieGoal: nutritionRec.targetCalories });
                showNotice(`맞춤 목표 ${nutritionRec.targetCalories} kcal가 적용되었습니다.`);
              }}
              className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
            >
              목표 적용
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            탄수화물 {nutritionRec.carbsG}g · 단백질 {nutritionRec.proteinG}g · 지방 {nutritionRec.fatG}g · 당류 ≤{nutritionRec.sugarLimitG}g
          </p>
        </div>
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

      {/* App Version & Manual Auto-Update Check */}
      <section className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-white">앱 자동 업데이트</p>
            <p className="text-[11px] text-slate-400">
              현재 버전: <span className="font-mono text-indigo-300">v{appVersion.versionName}</span> (빌드 #{appVersion.versionCode}) · 앱 실행 시 자동 확인
            </p>
          </div>
          <button
            onClick={handleManualUpdateCheck}
            disabled={checkingUpdate}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? '확인중' : '업데이트 확인'}
          </button>
        </div>
      </section>

      {/* Theme & Data Backup / Reset */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-200">화면 테마</span>
          <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs">
            <button
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold ${
                settings.theme === 'dark' ? 'bg-indigo-600 text-white' : 'text-slate-400'
              }`}
            >
              <Moon className="h-3.5 w-3.5" /> 다크
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold ${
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
              if (window.confirm('API 키는 유지하고 모든 기록만 비워 새로 시작할까요?')) {
                onResetEmpty();
                showNotice('기록이 초기화되었습니다. (API 키는 보존됨)');
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" /> 내 데이터로 새로 시작
          </button>
          <button
            onClick={() => {
              if (window.confirm('API 키는 유지하고 샘플 데이터를 복원할까요?')) {
                onResetSample();
                showNotice('샘플 데이터가 복원되었습니다.');
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 py-2 text-xs font-semibold text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 샘플 데이터 복원
          </button>
        </div>
      </section>
    </div>
  );
};
