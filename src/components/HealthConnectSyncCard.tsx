import React, { useEffect, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
  Scale,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { HealthSyncSettings } from '../types';
import {
  getHealthConnectStatus,
  isHealthConnectNativeAvailable,
  openHealthConnectSettings,
  openSamsungHealthApp,
  readHealthConnectBodyComposition,
  requestHealthConnectPermissions,
  type BodyCompositionSnapshot,
  type HealthConnectStatus,
} from '../utils/healthConnect';
import { formatTime } from '../utils/rhythm';

interface HealthConnectSyncCardProps {
  healthSync?: HealthSyncSettings;
  currentWeightKg: number;
  syncing?: boolean;
  onUpdateHealthSync: (patch: Partial<HealthSyncSettings>) => void;
  onApplySnapshot: (snapshot: BodyCompositionSnapshot) => void;
  onNotify?: (msg: string) => void;
}

export const HealthConnectSyncCard: React.FC<HealthConnectSyncCardProps> = ({
  healthSync,
  currentWeightKg,
  syncing = false,
  onUpdateHealthSync,
  onApplySnapshot,
  onNotify,
}) => {
  const nativeAvailable = isHealthConnectNativeAvailable();
  const enabled = Boolean(healthSync?.enabled);
  const autoApply = healthSync?.autoApplyCalorieGoal !== false;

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

  const handleEnableAndSync = async () => {
    if (!nativeAvailable) {
      setMsg('안드로이드 앱(갤럭시 S21)에서 삼성 헬스 · 헬스 커넥트 자동 연동이 동작합니다.');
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

      let hasWeight = st.hasWeightPermission;
      if (!st.allGranted) {
        const permRes = await requestHealthConnectPermissions();
        hasWeight = permRes.hasWeightPermission;
        await refreshStatus();
      }

      if (!hasWeight) {
        setMsg('체중 읽기 권한이 허용되지 않았습니다. 헬스 커넥트에서 ShiftDay 권한을 허용해 주세요.');
        return;
      }

      onUpdateHealthSync({ enabled: true });
      const snap = await readHealthConnectBodyComposition(90);
      onApplySnapshot(snap);

      if (snap.weightKg !== undefined) {
        const summary = `✅ 삼성 헬스 연동 성공! 체중 ${snap.weightKg}kg${
          snap.bodyFatPercent !== undefined ? ` · 체지방 ${snap.bodyFatPercent}%` : ''
        }${snap.leanBodyMassKg !== undefined ? ` · 제지방 ${snap.leanBodyMassKg}kg` : ''}`;
        setMsg(summary);
        onNotify?.(summary);
        setShowGuide(false);
      } else {
        setMsg(
          '권한은 연결됐지만 헬스 커넥트에 아직 체중 기록이 없습니다. 아래 [1분 연결 가이드]대로 삼성 헬스 → 헬스 커넥트 쓰기를 켜주세요!'
        );
        setShowGuide(true);
      }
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
      const snap = await readHealthConnectBodyComposition(90);
      onApplySnapshot(snap);
      if (snap.weightKg !== undefined) {
        const summary = `✅ 최신 측정값 반영: ${snap.weightKg}kg${
          snap.bodyFatPercent !== undefined ? ` · 체지방 ${snap.bodyFatPercent}%` : ''
        }`;
        setMsg(summary);
        onNotify?.(summary);
      } else {
        setMsg('최근 90일 내 헬스 커넥트 체중 데이터가 없습니다. 삼성 헬스 동기화 상태를 확인해 주세요.');
      }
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

  return (
    <section className="rounded-2xl border border-teal-500/35 bg-gradient-to-br from-slate-900 via-teal-950/25 to-slate-900 p-3.5 sm:p-4 space-y-3 overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <Scale className="h-4 w-4 text-teal-400 shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            앳플리 · 삼성 헬스 자동 연동
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-300 shrink-0">
          <ShieldCheck className="h-3 w-3" /> 공식 헬스 커넥트
        </span>
      </div>

      <p className="text-[11px] text-slate-300 leading-relaxed">
        <strong className="text-teal-300">앳플리 체중계 → 삼성 헬스 → 헬스 커넥트 → ShiftDay</strong>{' '}
        공식 경로로 체중·체지방률·제지방량·기초대사량을 안전하게 자동 가져옵니다.
      </p>

      {/* Synced Body Composition Summary Grid */}
      {(enabled || healthSync?.latestMeasuredAt) && (
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">최신 체중</p>
            <p className="text-base font-extrabold text-white">{currentWeightKg} kg</p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">체지방률</p>
            <p className="text-base font-extrabold text-amber-300">
              {healthSync?.latestBodyFatPercent !== undefined
                ? `${healthSync.latestBodyFatPercent}%`
                : '미측정'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">제지방량 (근육+골격)</p>
            <p className="text-sm font-bold text-emerald-300">
              {healthSync?.latestLeanBodyMassKg !== undefined
                ? `${healthSync.latestLeanBodyMassKg} kg`
                : '—'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-2.5">
            <p className="text-[10px] text-slate-400">체중계 기초대사량</p>
            <p className="text-sm font-bold text-sky-300">
              {healthSync?.latestScaleBmrKcal !== undefined
                ? `${healthSync.latestScaleBmrKcal.toLocaleString()} kcal`
                : '—'}
            </p>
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

      {/* Controls */}
      {!enabled || (nativeAvailable && status && !status.hasWeightPermission) ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleEnableAndSync()}
          className="w-full rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 py-3 px-3 text-xs font-extrabold text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50"
        >
          {busy ? '연동 확인 중...' : '⚖️ 삼성 헬스(헬스 커넥트) 권한 허용 & 자동 연동'}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-teal-500/30 px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-teal-300">자동 동기화 켜짐 (실행 시 자동 반영)</p>
              <p className="text-[10px] text-slate-400 truncate">
                {healthSync?.latestSourceApp ? `${healthSync.latestSourceApp} · ` : ''}
                {healthSync?.lastSyncedAt
                  ? `최근 동기화 ${formatTime(healthSync.lastSyncedAt)}`
                  : '앱 실행 시 자동 확인'}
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

          <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 cursor-pointer">
            <span>체중·체지방 갱신 시 추천 목표 칼로리 자동 반영</span>
            <input
              type="checkbox"
              checked={autoApply}
              onChange={(e) => onUpdateHealthSync({ autoApplyCalorieGoal: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-teal-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || syncing}
              onClick={() => void handleSyncNow()}
              className="flex items-center justify-center gap-1 rounded-xl bg-teal-600 py-2 px-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy || syncing ? 'animate-spin' : ''}`} />
              지금 가져오기
            </button>
            <button
              type="button"
              onClick={() => void handleEnableAndSync()}
              className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 py-2 px-2 text-xs font-semibold text-slate-200"
            >
              <Settings className="h-3.5 w-3.5" /> 권한 다시 설정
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
          <span>📱 삼성 헬스 ↔ ShiftDay 1분 연결 가이드</span>
          {showGuide ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showGuide && (
          <div className="mt-2 space-y-2 border-t border-slate-800 pt-2 text-[11px] text-slate-300 leading-relaxed">
            <p>
              <strong>1. 앳플리 앱</strong> → 삼성 헬스 연동됨 확인 (이미 완료!)
            </p>
            <p>
              <strong>2. 삼성 헬스 앱</strong> → 우측 상단 <code className="text-teal-300">⋮</code> →{' '}
              <strong>설정</strong> → <strong>헬스 커넥트</strong> → <strong>앱 권한</strong>에서
              삼성 헬스의 <strong>체중·체지방 쓰기</strong> 허용
            </p>
            <p>
              <strong>3. ShiftDay</strong>에서 위 <strong>[권한 허용 & 자동 연동]</strong> 버튼을 눌러
              읽기 권한 허용! 이후 앳플리 체중계로 측정하면 ShiftDay를 열 때 자동 반영됩니다.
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
