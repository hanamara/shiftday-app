import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calculator,
  CheckCircle2,
  Download,
  HardDrive,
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
import type { DayCycle, MealLog, UserSettings } from '../types';
import { formatTime, getActualSleepHours } from '../utils/rhythm';
import { searchMfdsFoods } from '../utils/foodApi';
import { analyzeNutritionFromProductName } from '../utils/aiNutrition';
import {
  checkForAppUpdate,
  getInstalledAppVersion,
  type AppVersionInfo,
  type UpdateCheckResult,
} from '../utils/appUpdater';
import { isNativeStateStorageAvailable } from '../utils/nativeStateStorage';
import type { FullHealthSnapshot } from '../utils/healthConnect';
import { HealthConnectSyncCard } from './HealthConnectSyncCard';
import { NutritionProfileEditor } from './NutritionProfileEditor';

interface SettingsStatsViewProps {
  dayCycles: DayCycle[];
  activeCycleWakeMs?: number;
  mealLogs: MealLog[];
  workplacesCount: number;
  eventsCount: number;
  lastNativeSavedAt: number;
  healthSyncing?: boolean;
  onForceBackupNow: () => Promise<boolean>;
  onApplyHealthSnapshot: (snapshot: FullHealthSnapshot) => void;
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
  activeCycleWakeMs,
  mealLogs,
  workplacesCount,
  eventsCount,
  lastNativeSavedAt,
  healthSyncing = false,
  onForceBackupNow,
  onApplyHealthSnapshot,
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
  const [flushingDisk, setFlushingDisk] = useState(false);

  useEffect(() => {
    void getInstalledAppVersion().then(setAppVersion);
  }, []);

  const [mfdsDraft, setMfdsDraft] = useState(settings.mfdsApiKey);
  const [mfdsStatus, setMfdsStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingMfds, setTestingMfds] = useState(false);

  const [geminiDraft, setGeminiDraft] = useState(settings.geminiApiKey);
  const [geminiStatus, setGeminiStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);

  useEffect(() => {
    setMfdsDraft(settings.mfdsApiKey);
  }, [settings.mfdsApiKey]);

  useEffect(() => {
    setGeminiDraft(settings.geminiApiKey);
  }, [settings.geminiApiKey]);

  const [feedback, setFeedback] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2600);
  };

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

  const handleManualDiskBackup = async () => {
    setFlushingDisk(true);
    try {
      const ok = await onForceBackupNow();
      showNotice(
        ok
          ? '모든 기록(식단·알바·일정·API 키)을 기기 디스크에 안전하게 저장했습니다!'
          : '저장을 완료했습니다.'
      );
    } finally {
      setFlushingDisk(false);
    }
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
        msg: `Gemini AI 연동 성공! [${res.modelUsed ?? 'flash-lite'}] (${res.food.name}: ${res.food.calories} kcal)`,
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
    <div className="space-y-4 pb-6 w-full min-w-0">
      {feedback && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] rounded-2xl bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white shadow-lg">
          {feedback}
        </div>
      )}

      {/* Sleep & Rhythm Trend Report */}
      <section className="rounded-3xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
            <BarChart3 className="h-4 w-4 text-indigo-400 shrink-0" />
            <span className="truncate">최근 수면 & 기상 리듬</span>
          </h2>
          {avgSleep !== null && (
            <span className="shrink-0 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-bold text-indigo-300">
              평균 {avgSleep}시간
            </span>
          )}
        </div>

        {recentCycles.length === 0 ? (
          <p className="mt-4 text-center text-xs text-slate-500 py-4">
            아직 기록된 수면/기상 사이클이 없습니다.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-7 gap-1 items-end h-36">
            {recentCycles.map((c) => {
              const barPct = c.sleepHours ? Math.min(100, Math.round((c.sleepHours / 10) * 100)) : 8;
              return (
                <div key={c.id} className="flex flex-col items-center h-full justify-end min-w-0">
                  <span className="text-[9px] font-semibold text-indigo-300 mb-1 truncate">
                    {c.sleepHours ? `${c.sleepHours}h` : '진행'}
                  </span>
                  <div className="w-full max-w-[24px] h-20 rounded-t-lg bg-slate-800/80 flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-t-lg ${
                        c.sleepHours && c.sleepHours >= settings.targetSleepHours
                          ? 'bg-gradient-to-t from-indigo-600 to-emerald-400'
                          : 'bg-gradient-to-t from-indigo-600 to-purple-400'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="mt-1 text-[9px] text-amber-300 font-mono">{c.wakeTime}</span>
                  <span className="text-[9px] text-slate-500">{c.dateLabel}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Native Atomic Persistence Protection Status */}
      <section className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <HardDrive className="h-4 w-4 text-emerald-400 shrink-0" />
            <h3 className="text-xs font-bold text-emerald-200">업데이트 시 내 기록 영구 보존 보호</h3>
          </div>
          <button
            onClick={handleManualDiskBackup}
            disabled={flushingDisk}
            className="shrink-0 rounded-lg bg-emerald-600/30 border border-emerald-500/40 px-2.5 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-600/50"
          >
            {flushingDisk ? '저장중...' : '지금 디스크 동기화'}
          </button>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          {isNativeStateStorageAvailable()
            ? '안드로이드 내부 디스크(원자적 이중 파일 + .bak)에 식단·기상·알바·일정·API 키 전체가 자동 동기화되며, 업데이트 설치 직전에도 강제 저장됩니다.'
            : '브라우저 로컬 저장소에 자동 저장 중입니다. 안드로이드 앱에서는 내부 디스크 이중 백업이 자동 동작합니다.'}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">식단 {mealLogs.length}건</span>
          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">알바처 {workplacesCount}곳</span>
          <span className="rounded-md bg-slate-900/80 px-2 py-0.5">일정 {eventsCount}건</span>
          {lastNativeSavedAt > 0 && (
            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
              최근 디스크 저장 {formatTime(new Date(lastNativeSavedAt).toISOString())}
            </span>
          )}
        </div>
      </section>

      {/* Free API Keys Section (Galaxy S21 360px overflow-safe!) */}
      <section className="rounded-2xl border border-sky-500/30 bg-slate-900/80 p-3.5 sm:p-4 space-y-3.5 overflow-hidden">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <KeyRound className="h-4 w-4 text-sky-400 shrink-0" /> 무료 API 키 연동
          </h3>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0">
            <ShieldCheck className="h-3 w-3" /> 업데이트 시 키 보존
          </span>
        </div>

        {/* 1. Gemini API Key for Photo/Product AI */}
        <div className="space-y-2 rounded-xl bg-slate-950/60 border border-slate-800 p-3 min-w-0">
          <p className="text-xs font-bold text-purple-300 flex items-start gap-1 leading-snug">
            <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>1. Google Gemini API 키 (2차 재분석 · flash-lite 전용)</span>
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed break-words">
            1차는 무료 오프라인 OCR/DB가 처리하며, 필요할 때만 최신{' '}
            <strong className="text-purple-300">flash-lite 계열 모델</strong>을 자동 탐색해 호출합니다. (
            <span className="text-purple-300 break-all">aistudio.google.com/apikey</span>)
          </p>
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <input
              type="password"
              value={geminiDraft}
              onChange={(e) => setGeminiDraft(e.target.value)}
              placeholder="AIza... 키 붙여넣기"
              className="flex-1 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white outline-none focus:border-purple-500"
            />
            <button
              onClick={handleSaveAndTestGemini}
              disabled={testingGemini}
              className="shrink-0 whitespace-nowrap rounded-xl bg-purple-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-purple-500 disabled:opacity-50"
            >
              {testingGemini ? '확인중' : '저장/테스트'}
            </button>
          </div>
          {geminiStatus && (
            <div
              className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-start gap-1.5 break-words ${
                geminiStatus.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{geminiStatus.msg}</span>
            </div>
          )}
        </div>

        {/* 2. MFDS Public Data API Key */}
        <div className="space-y-2 rounded-xl bg-slate-950/60 border border-slate-800 p-3 min-w-0">
          <p className="text-xs font-bold text-sky-300 leading-snug">
            2. 식약처 식품영양성분 DB 키 (공공데이터포털 무료)
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed break-words">
            <span className="text-sky-300">data.go.kr</span> → "식품영양성분DB정보" 활용신청 →{' '}
            <strong className="text-sky-300">일반 인증키</strong> 그대로 입력 (v03·v02·전국통합DB 자동 호환)
          </p>
          <div className="flex items-center gap-1.5 w-full min-w-0">
            <input
              type="password"
              value={mfdsDraft}
              onChange={(e) => setMfdsDraft(e.target.value)}
              placeholder="공공데이터 Service Key"
              className="flex-1 min-w-0 w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
            />
            <button
              onClick={handleSaveAndTestMfds}
              disabled={testingMfds}
              className="shrink-0 whitespace-nowrap rounded-xl bg-sky-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {testingMfds ? '확인중' : '저장/테스트'}
            </button>
          </div>
          {mfdsStatus && (
            <div
              className={`rounded-lg px-2.5 py-1.5 text-[11px] flex items-start gap-1.5 break-words ${
                mfdsStatus.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{mfdsStatus.msg}</span>
            </div>
          )}
        </div>
      </section>

      {/* Atflee -> Samsung Health -> Galaxy Fit -> Health Connect Full Phase 1-3 Sync */}
      <HealthConnectSyncCard
        healthSync={settings.healthSync}
        currentWeightKg={settings.profile.weightKg}
        dailyCalorieGoal={settings.dailyCalorieGoal}
        profileGoal={settings.profile.goal}
        targetSleepHours={settings.targetSleepHours}
        activeCycleWakeMs={activeCycleWakeMs}
        dayCycles={dayCycles}
        mealLogs={mealLogs}
        syncing={healthSyncing}
        onUpdateHealthSync={(patch) =>
          onUpdateSettings({
            healthSync: {
              enabled: settings.healthSync?.enabled ?? false,
              autoApplyCalorieGoal: settings.healthSync?.autoApplyCalorieGoal ?? true,
              ...patch,
            },
          })
        }
        onApplySnapshot={onApplyHealthSnapshot}
        onNotify={showNotice}
      />

      {/* Personalized Nutrition & Body Profile */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Calculator className="h-4 w-4 text-emerald-400 shrink-0" /> 내 신체정보 & 맞춤 영양성분 추천
        </h3>
        <NutritionProfileEditor
          profile={settings.profile}
          onChangeProfile={(next) => onUpdateSettings({ profile: next })}
          onApplyGoalCalories={(kcal) => {
            onUpdateSettings({ dailyCalorieGoal: kcal });
            showNotice(`맞춤 목표 ${kcal} kcal가 적용되었습니다.`);
          }}
        />
      </section>

      {/* Rhythm & Meal Offset Settings */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3.5">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Sliders className="h-4 w-4 text-amber-400 shrink-0" /> 나만의 수면 · 식사 시간표 규칙
        </h3>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="min-w-0">
            <label className="text-[11px] text-slate-400 block truncate">목표 수면 (시간)</label>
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
          <div className="min-w-0">
            <label className="text-[11px] text-slate-400 block truncate">카페인 마감 (취침 전 h)</label>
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
          <div className="min-w-0">
            <label className="text-[10px] text-slate-400 block truncate">아침 (기상 +h)</label>
            <input
              type="number"
              step={0.5}
              value={settings.mealOffsets.breakfast}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, breakfast: Number(e.target.value) || 1 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"
            />
          </div>
          <div className="min-w-0">
            <label className="text-[10px] text-slate-400 block truncate">점심 (기상 +h)</label>
            <input
              type="number"
              step={0.5}
              value={settings.mealOffsets.lunch}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, lunch: Number(e.target.value) || 5.5 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"
            />
          </div>
          <div className="min-w-0">
            <label className="text-[10px] text-slate-400 block truncate">저녁 (기상 +h)</label>
            <input
              type="number"
              step={0.5}
              value={settings.mealOffsets.dinner}
              onChange={(e) =>
                onUpdateSettings({
                  mealOffsets: { ...settings.mealOffsets, dinner: Number(e.target.value) || 10.5 },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"
            />
          </div>
        </div>
      </section>

      {/* App Version & Manual Auto-Update Check */}
      <section className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white">앱 자동 업데이트</p>
            <p className="text-[11px] text-slate-400 break-words">
              현재: <span className="font-mono text-indigo-300">v{appVersion.versionName}</span> (#{appVersion.versionCode}) · 실행 시 자동 확인
            </p>
          </div>
          <button
            onClick={handleManualUpdateCheck}
            disabled={checkingUpdate}
            className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? '확인중' : '업데이트 확인'}
          </button>
        </div>
      </section>

      {/* Theme & Data Backup / Reset */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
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
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 px-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5 shrink-0" /> JSON 백업
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 px-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" /> 백업 복원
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
            className="flex items-center justify-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 px-2 text-[11px] font-semibold text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" /> 기록 비우기
          </button>
          <button
            onClick={() => {
              if (window.confirm('API 키는 유지하고 샘플 데이터를 복원할까요?')) {
                onResetSample();
                showNotice('샘플 데이터가 복원되었습니다.');
              }
            }}
            className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-950 py-2 px-2 text-[11px] font-semibold text-slate-300"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" /> 샘플 복원
          </button>
        </div>
      </section>
    </div>
  );
};
