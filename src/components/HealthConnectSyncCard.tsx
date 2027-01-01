import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Database,
  ExternalLink,
  Footprints,
  HeartPulse,
  Moon,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { DayCycle, HealthSyncSettings, MealLog, NutritionGoal } from '../types';
import {
  computeAdaptiveBodyFeedback,
  computeDynamicCalorieBudget,
  computeRhrRecoveryAdvice,
  computeSleepQualityAndDebt,
  getHealthConnectStatus,
  isHealthConnectNativeAvailable,
  openHealthConnectSettings,
  openSamsungHealthApp,
  readFullHealthSnapshot,
  requestHealthConnectPermissions,
  type FullHealthSnapshot,
  type HealthConnectStatus,
} from '../utils/healthConnect';
import { formatDurationMinutes, formatTime } from '../utils/rhythm';

interface HealthConnectSyncCardProps {
  healthSync?: HealthSyncSettings;
  currentWeightKg: number;
  dailyCalorieGoal: number;
  profileGoal: NutritionGoal;
  targetSleepHours: number;
  activeCycleWakeMs?: number;
  dayCycles: DayCycle[];
  mealLogs: MealLog[];
  syncing?: boolean;
  onUpdateHealthSync: (patch: Partial<HealthSyncSettings>) => void;
  onApplySnapshot: (snapshot: FullHealthSnapshot) => void;
  onNotify?: (msg: string) => void;
}

export const HealthConnectSyncCard: React.FC<HealthConnectSyncCardProps> = ({
  healthSync,
  currentWeightKg,
  dailyCalorieGoal,
  profileGoal,
  targetSleepHours,
  activeCycleWakeMs,
  dayCycles,
  mealLogs,
  syncing = false,
  onUpdateHealthSync,
  onApplySnapshot,
  onNotify,
}) => {
  const nativeAvailable = isHealthConnectNativeAvailable();
  const enabled = Boolean(healthSync?.enabled);
  const autoApply = healthSync?.autoApplyCalorieGoal !== false;
  const dynamicCal = healthSync?.dynamicCaloriesEnabled !== false;
  const autoSleepWake = healthSync?.autoSuggestWakeFromSleep !== false;
  const syncMealsOut = Boolean(healthSync?.syncMealsToSamsungHealth);

  const [status, setStatus] = useState<HealthConnectStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(!enabled);

  const refreshStatus = async () => {
    if (!nativeAvailable) return;
    const st = await getHealthConnectStatus();
    setStatus(st);
  };

  useEffect(() => {
    void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bodyFeedback = useMemo(
    () =>
      computeAdaptiveBodyFeedback(
        healthSync?.weightHistory,
        healthSync?.bodyFatHistory,
        mealLogs,
        dayCycles,
        profileGoal
      ),
    [healthSync?.weightHistory, healthSync?.bodyFatHistory, mealLogs, dayCycles, profileGoal]
  );

  const dynamicBudget = useMemo(
    () =>
      computeDynamicCalorieBudget(
        dailyCalorieGoal,
        healthSync?.todaySteps ?? 0,
        healthSync?.todayActiveKcal ?? 0,
        enabled && dynamicCal
      ),
    [dailyCalorieGoal, healthSync?.todaySteps, healthSync?.todayActiveKcal, enabled, dynamicCal]
  );

  const sleepSummary = useMemo(
    () => computeSleepQualityAndDebt(healthSync?.sleepSessions, targetSleepHours),
    [healthSync?.sleepSessions, targetSleepHours]
  );

  const rhrAdvice = useMemo(
    () => computeRhrRecoveryAdvice(healthSync?.latestRhrBpm, healthSync?.baselineRhrBpm),
    [healthSync?.latestRhrBpm, healthSync?.baselineRhrBpm]
  );

  const handleEnableOrUpdatePermissions = async () => {
    if (!nativeAvailable) {
      setMsg('안드로이드 앱(갤럭시 S21)에서 삼성 헬스 · 갤럭시 핏 연동이 동작합니다.');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const st = await getHealthConnectStatus();
      setStatus(st);
      if (!st.available) {
        setMsg('헬스 커넥트가 비활성화되어 있습니다. [헬스 커넥트 설정]을 열어 업데이트해 주세요.');
        return;
      }

      let latestStatus = st;
      if (!st.allGranted) {
        latestStatus = await requestHealthConnectPermissions();
        setStatus(latestStatus);
      }

      if (latestStatus.grantedCount === 0) {
        setMsg('허용된 헬스 커넥트 권한이 없습니다. 원하는 항목을 허용해 주세요.');
        return;
      }

      onUpdateHealthSync({ enabled: true });
      const snap = await readFullHealthSnapshot(activeCycleWakeMs, 90);
      onApplySnapshot(snap);

      const parts: string[] = [];
      if (snap.weightKg !== undefined) parts.push(`체중 ${snap.weightKg}kg`);
      if (snap.bodyFatPercent !== undefined) parts.push(`체지방 ${snap.bodyFatPercent}%`);
      if (snap.stepsToday > 0) parts.push(`${snap.stepsToday.toLocaleString()}보`);
      if (snap.sleepSessions.length > 0) parts.push(`수면 ${snap.sleepSessions.length}건`);
      if (snap.samsungFoods.length > 0) parts.push(`식단DB ${snap.samsungFoods.length}종`);

      const summary =
        parts.length > 0
          ? `✅ 삼성 헬스/핏 동기화 완료! (${parts.join(' · ')})`
          : `권한 ${latestStatus.grantedCount}/${latestStatus.requiredCount}개 연결됨! 아래 가이드에서 삼성 헬스 쓰기 허용을 확인해 주세요.`;
      setMsg(summary);
      onNotify?.(summary);
      if (parts.length > 0) setShowGuide(false);
    } catch (err) {
      setMsg(`연동 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    if (!nativeAvailable) return;
    setBusy(true);
    setMsg(null);
    try {
      const snap = await readFullHealthSnapshot(activeCycleWakeMs, 90);
      onApplySnapshot(snap);
      const summary = `✅ 동기화 완료: ${snap.weightKg ?? currentWeightKg}kg · ${snap.stepsToday.toLocaleString()}보 · 수면 ${snap.sleepSessions.length}건`;
      setMsg(summary);
      onNotify?.(summary);
    } catch (err) {
      setMsg(`동기화 오류: ${err instanceof Error ? err.message : '오류'}`);
    } finally {
      setBusy(false);
    }
  };

  const history = healthSync?.weightHistory ?? [];
  const recentBars = history.slice(0, 7).reverse();
  const minW = recentBars.length > 0 ? Math.min(...recentBars.map((h) => h.weightKg)) : 0;
  const maxW = recentBars.length > 0 ? Math.max(...recentBars.map((h) => h.weightKg)) : 1;

  const needsExtraPermissions = Boolean(
    nativeAvailable && status && status.available && status.grantedCount < status.requiredCount
  );

  return (
    <section className="rounded-2xl border border-teal-500/35 bg-gradient-to-br from-slate-900 via-teal-950/25 to-slate-900 p-3.5 sm:p-4 space-y-3 overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <Scale className="h-4 w-4 text-teal-400 shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            앳플리 · 삼성 헬스 · 갤럭시 핏 연동
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-300 shrink-0">
          <ShieldCheck className="h-3 w-3" /> Phase 1~3
        </span>
      </div>

      {/* Synced Body Composition + Activity Summary */}
      {(enabled || healthSync?.latestMeasuredAt) && (
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">최신 체중</p>
            <p className="text-base font-extrabold text-white">{currentWeightKg} kg</p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">체지방률 · 제지방</p>
            <p className="text-sm font-extrabold text-amber-300">
              {healthSync?.latestBodyFatPercent !== undefined
                ? `${healthSync.latestBodyFatPercent}%`
                : '미측정'}
              {healthSync?.latestLeanBodyMassKg !== undefined && (
                <span className="text-[10px] text-emerald-300 font-semibold ml-1">
                  ({healthSync.latestLeanBodyMassKg}kg)
                </span>
              )}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
              <Footprints className="h-3 w-3 text-teal-400" /> 오늘 걸음 / 활동
            </p>
            <p className="text-sm font-bold text-teal-300">
              {(healthSync?.todaySteps ?? 0).toLocaleString()}보
              {(healthSync?.todayActiveKcal ?? 0) > 0 && (
                <span className="text-[10px] text-slate-300 ml-1">({healthSync?.todayActiveKcal}kcal)</span>
              )}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
              <HeartPulse className="h-3 w-3 text-rose-400" /> 안정시 심박 (핏)
            </p>
            <p className="text-sm font-bold text-rose-200">
              {rhrAdvice ? `${rhrAdvice.latestBpm} bpm` : '대기중'}
            </p>
          </div>
        </div>
      )}

      {/* Phase 1: Adaptive Body Composition x Diet Feedback Card */}
      {enabled && (
        <div
          className={`rounded-xl border p-3 space-y-1 text-[11px] ${
            bodyFeedback.status === 'muscle_loss_risk'
              ? 'border-rose-500/40 bg-rose-950/30 text-rose-100'
              : bodyFeedback.status === 'plateau'
              ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
              : 'border-emerald-500/30 bg-slate-950/70 text-slate-200'
          }`}
        >
          <p className="font-bold">{bodyFeedback.headline}</p>
          <p className="text-[10px] opacity-90 leading-relaxed">{bodyFeedback.advice}</p>
          {dynamicCal && (
            <p className="text-[10px] text-teal-300 pt-0.5">
              ⚡ 동적 목표: {dynamicBudget.effectiveGoalKcal.toLocaleString()} kcal ({dynamicBudget.reason})
            </p>
          )}
        </div>
      )}

      {/* Phase 2: Galaxy Fit Sleep Quality & Weekly Sleep Debt */}
      {sleepSummary.latestSession && (
        <div className="rounded-xl border border-indigo-500/30 bg-slate-950/70 p-3 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-indigo-200 flex items-center gap-1">
              <Moon className="h-3.5 w-3.5 text-indigo-400" /> 최근 갤럭시 핏 수면
            </span>
            <span className="font-bold text-white">
              {formatDurationMinutes(sleepSummary.latestSession.durationMin)} (효율 {sleepSummary.sleepEfficiencyPct}%)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-200">
              깊은수면 {formatDurationMinutes(sleepSummary.latestSession.deepMin)} ({sleepSummary.deepPct}%)
            </span>
            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-purple-200">
              렘 {formatDurationMinutes(sleepSummary.latestSession.remMin)} ({sleepSummary.remPct}%)
            </span>
            {sleepSummary.weeklyAvgHours !== null && (
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                7일 평균 {sleepSummary.weeklyAvgHours}h
              </span>
            )}
            {sleepSummary.weeklyDebtMinutes > 0 && (
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                수면 부채 {formatDurationMinutes(sleepSummary.weeklyDebtMinutes)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Mini Weight Trend Bar Chart */}
      {recentBars.length >= 2 && (
        <div className="rounded-xl bg-slate-950/65 border border-slate-800 p-2.5 space-y-1.5">
          <p className="text-[10px] font-bold text-teal-300 flex items-center gap-1">
            <Activity className="h-3 w-3" /> 최근 측정 체중 추이 ({recentBars.length}회)
          </p>
          <div className="grid gap-1 items-end h-16" style={{ gridTemplateColumns: `repeat(${recentBars.length}, minmax(0, 1fr))` }}>
            {recentBars.map((item, i) => {
              const span = Math.max(0.5, maxW - minW);
              const pct = Math.round(25 + ((item.weightKg - minW) / span) * 75);
              const d = new Date(item.measuredAt);
              return (
                <div key={`${item.measuredAt}-${i}`} className="flex flex-col items-center justify-end h-full min-w-0">
                  <span className="text-[9px] font-mono text-slate-300 truncate">{item.weightKg}</span>
                  <div className="w-full max-w-[20px] h-8 bg-slate-800 rounded-t flex items-end overflow-hidden mt-0.5">
                    <div
                      className="w-full bg-gradient-to-t from-teal-600 to-emerald-400 rounded-t"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[8px] text-slate-500 mt-0.5">
                    {d.getMonth() + 1}/{d.getDate()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Phase 3 Offline Food Pool Info */}
      {enabled && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[10px] text-slate-300">
          <span className="flex items-center gap-1.5 min-w-0">
            <Database className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">오프라인 식단 DB: 내장 160+ · 삼성헬스 {(healthSync?.samsungFoods ?? []).length} · 캐시 {(healthSync?.cachedSearchFoods ?? []).length}</span>
          </span>
        </div>
      )}

      {/* Controls */}
      {!enabled ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEnableOrUpdatePermissions()}
          className="w-full rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 py-3 px-3 text-xs font-extrabold text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50"
        >
          {busy ? '연동 확인 중...' : '⚖️ 삼성 헬스 · 갤럭시 핏 권한 허용 & 자동 연동'}
        </button>
      ) : (
        <div className="space-y-2">
          {needsExtraPermissions && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleEnableOrUpdatePermissions()}
              className="w-full rounded-xl bg-amber-500/20 border border-amber-400/50 py-2.5 px-3 text-[11px] font-extrabold text-amber-200 hover:bg-amber-500/30"
            >
              🔓 v3.0 새 권한 추가 허용 ({status?.grantedCount}/{status?.requiredCount} · 수면·걸음·심박·수분·식단)
            </button>
          )}

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-teal-500/30 px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-teal-300">삼성 헬스/핏 자동 동기화 켜짐</p>
              <p className="text-[10px] text-slate-400 truncate">
                {healthSync?.lastSyncedAt
                  ? `최근 동기화 ${formatTime(healthSync.lastSyncedAt)}`
                  : '앱 실행 시 자동 확인'}
                {status ? ` · 권한 ${status.grantedCount}/${status.requiredCount}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateHealthSync({ enabled: false })}
              className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[10px] text-slate-300"
            >
              끄기
            </button>
          </div>

          {/* Phase 1~3 Feature Toggles */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
              <span>[P1] 걸음수·활동량 기반 동적 목표 칼로리</span>
              <input
                type="checkbox"
                checked={dynamicCal}
                onChange={(e) => onUpdateHealthSync({ dynamicCaloriesEnabled: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-teal-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
              <span>[P1] 체중·체지방 갱신 시 기본 목표 자동 반영</span>
              <input
                type="checkbox"
                checked={autoApply}
                onChange={(e) => onUpdateHealthSync({ autoApplyCalorieGoal: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-teal-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
              <span>[P2] 갤럭시 핏 수면 종료 시 기상(T₀) 제안</span>
              <input
                type="checkbox"
                checked={autoSleepWake}
                onChange={(e) => onUpdateHealthSync({ autoSuggestWakeFromSleep: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-indigo-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
              <span>[P3] ShiftDay 식단 → 삼성 헬스 자동 기록</span>
              <input
                type="checkbox"
                checked={syncMealsOut}
                onChange={(e) => onUpdateHealthSync({ syncMealsToSamsungHealth: e.target.checked })}
                className="h-4 w-4 shrink-0 accent-sky-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || syncing}
              onClick={() => void handleSyncNow()}
              className="flex items-center justify-center gap-1 rounded-xl bg-teal-600 py-2 px-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy || syncing ? 'animate-spin' : ''}`} />
              지금 동기화
            </button>
            <button
              type="button"
              onClick={() => void handleEnableOrUpdatePermissions()}
              className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 py-2 px-2 text-xs font-semibold text-slate-200"
            >
              <Settings className="h-3.5 w-3.5" /> 권한 설정
            </button>
          </div>
        </div>
      )}

      {msg && (
        <p className="rounded-xl bg-slate-950/80 border border-slate-700 px-3 py-2 text-[11px] text-amber-200 leading-relaxed break-words">
          {msg}
        </p>
      )}

      {/* 1-Minute Samsung Health <-> Health Connect Setup Guide */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/55 p-2.5">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="flex w-full items-center justify-between text-[11px] font-bold text-slate-300"
        >
          <span>📱 삼성 헬스 · 갤럭시 핏 연결 가이드</span>
          {showGuide ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showGuide && (
          <div className="mt-2 space-y-2 border-t border-slate-800 pt-2 text-[11px] text-slate-300 leading-relaxed">
            <p>
              <strong>1. 삼성 헬스 앱</strong> → 우측 상단 <code className="text-teal-300">⋮</code> →{' '}
              <strong>설정</strong> → <strong>헬스 커넥트</strong> → <strong>앱 권한</strong>에서
              삼성 헬스의 <strong>체중·체지방·걸음·수면·심박·물·식단 쓰기/읽기</strong>를 허용하세요.
            </p>
            <p>
              <strong>2. ShiftDay</strong>에서 위 <strong>[권한 설정]</strong>을 눌러 모두 허용하면
              갤럭시 핏(수면·심박·걸음) + 앳플리(체중·체지방) + 수분/식단 양방향 연동이 모두 켜집니다!
            </p>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => void openSamsungHealthApp()}
                className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 py-1.5 px-2 text-[10px] font-bold text-teal-300"
              >
                <ExternalLink className="h-3 w-3 shrink-0" /> 삼성 헬스 열기
              </button>
              <button
                type="button"
                onClick={() => void openHealthConnectSettings()}
                className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 py-1.5 px-2 text-[10px] font-bold text-sky-300"
              >
                <Settings className="h-3 w-3 shrink-0" /> 헬스 커넥트 설정
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
