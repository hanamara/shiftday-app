import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  BedDouble,
  Briefcase,
  CheckCircle2,
  Clock,
  Coffee,
  Droplets,
  Edit3,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Plus,
  Sparkles,
  Star,
  Sun,
  Utensils,
  Wallet,
  Watch,
} from 'lucide-react';
import type {
  Alarm,
  DayCycle,
  MealLog,
  MealSlot,
  PersonalEvent,
  RecurringShiftRule,
  TabKey,
  UserSettings,
  WorkShift,
  Workplace,
} from '../types';
import {
  addMinutes,
  buildMealSchedule,
  computeNextShiftSleepAdvice,
  computeRhythmSnapshot,
  computeSleepCycleOptions,
  computeUpcomingEventAdvice,
  formatDurationMinutes,
  formatTime,
  formatTimeWithDayHint,
  toLocalDateKey,
} from '../utils/rhythm';
import { calculateMonthlyPayroll, expandShiftsInRange, formatKRW } from '../utils/payroll';
import {
  computeDynamicCalorieBudget,
  computeHydrationGoalMl,
  computeRhrRecoveryAdvice,
  computeSleepQualityAndDebt,
} from '../utils/healthConnect';

interface TodayViewProps {
  now: Date;
  activeCycle: DayCycle | null;
  shifts: WorkShift[];
  recurringRules: RecurringShiftRule[];
  workplaces: Workplace[];
  personalEvents: PersonalEvent[];
  mealLogs: MealLog[];
  settings: UserSettings;
  onStartNewDay: (wakeDate?: Date) => void;
  onAdjustWakeTime: (newWakeIso: string) => void;
  onStartSleep: (sleepDate?: Date) => void;
  onCancelSleep: () => void;
  onAddAlarm: (alarm: Omit<Alarm, 'id'>) => void;
  onLogWaterIntake: (amountMl: number) => void;
  onDismissSuggestedWake: (wakeIso: string) => void;
  onNavigateTab: (tab: TabKey, presetSlot?: MealSlot) => void;
}

function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const TodayView: React.FC<TodayViewProps> = ({
  now,
  activeCycle,
  shifts,
  recurringRules,
  workplaces,
  personalEvents,
  mealLogs,
  settings,
  onStartNewDay,
  onAdjustWakeTime,
  onStartSleep,
  onCancelSleep,
  onAddAlarm,
  onLogWaterIntake,
  onDismissSuggestedWake,
  onNavigateTab,
}) => {
  const [editingWake, setEditingWake] = useState(false);
  const [wakeInput, setWakeInput] = useState(() => toDatetimeLocalValue(now));
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2600);
  };

  const minuteTick = Math.floor(now.getTime() / 60_000);
  const minuteDate = useMemo(() => new Date(minuteTick * 60_000), [minuteTick]);

  const rhythm = useMemo(
    () => (activeCycle ? computeRhythmSnapshot(activeCycle, settings, minuteDate) : null),
    [activeCycle, settings, minuteDate]
  );

  const windowShifts = useMemo(() => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14, 23, 59, 59);
    return expandShiftsInRange(start, end, shifts, recurringRules, workplaces);
  }, [now.getFullYear(), now.getMonth(), now.getDate(), shifts, recurringRules, workplaces]);

  const mealSchedule = useMemo(
    () => (activeCycle ? buildMealSchedule(activeCycle, settings, windowShifts, workplaces) : []),
    [activeCycle, settings, windowShifts, workplaces]
  );

  const sleepAdvice = useMemo(
    () => computeNextShiftSleepAdvice(windowShifts, workplaces, settings, minuteDate, activeCycle),
    [windowShifts, workplaces, settings, minuteDate, activeCycle]
  );

  const upcomingEventAdvice = useMemo(
    () => computeUpcomingEventAdvice(personalEvents, settings, minuteDate, activeCycle),
    [personalEvents, settings, minuteDate, activeCycle]
  );

  const sleepCycleOptions = useMemo(
    () => computeSleepCycleOptions(activeCycle?.sleepStartAt ? new Date(activeCycle.sleepStartAt) : minuteDate),
    [activeCycle?.sleepStartAt, minuteDate]
  );

  const activeMeals = useMemo(
    () => (activeCycle ? mealLogs.filter((m) => m.dayCycleId === activeCycle.id) : []),
    [activeCycle, mealLogs]
  );

  const todayCalories = useMemo(
    () => activeMeals.reduce((sum, m) => sum + m.calories, 0),
    [activeMeals]
  );

  // Phase 1-3 Galaxy Fit & Samsung Health signals
  const hs = settings.healthSync;
  const dynamicBudget = useMemo(
    () =>
      computeDynamicCalorieBudget(
        settings.dailyCalorieGoal,
        hs?.todaySteps ?? 0,
        hs?.todayActiveKcal ?? 0,
        Boolean(hs?.enabled && hs?.dynamicCaloriesEnabled !== false)
      ),
    [settings.dailyCalorieGoal, hs?.todaySteps, hs?.todayActiveKcal, hs?.enabled, hs?.dynamicCaloriesEnabled]
  );

  const sleepSummary = useMemo(
    () =>
      computeSleepQualityAndDebt(
        hs?.sleepSessions,
        settings.targetSleepHours,
        activeCycle?.wakeUpAt,
        hs?.dismissedSleepWakeIso
      ),
    [hs?.sleepSessions, settings.targetSleepHours, activeCycle?.wakeUpAt, hs?.dismissedSleepWakeIso]
  );

  const rhrAdvice = useMemo(
    () => computeRhrRecoveryAdvice(hs?.latestRhrBpm, hs?.baselineRhrBpm),
    [hs?.latestRhrBpm, hs?.baselineRhrBpm]
  );

  const waterGoalMl = useMemo(
    () => computeHydrationGoalMl(settings.profile.weightKg),
    [settings.profile.weightKg]
  );
  const waterTodayMl = hs?.todayWaterMl ?? 0;

  const payroll = useMemo(
    () =>
      calculateMonthlyPayroll(
        shifts,
        workplaces,
        minuteDate.getFullYear(),
        minuteDate.getMonth() + 1,
        minuteDate,
        recurringRules
      ),
    [shifts, workplaces, minuteDate, recurringRules]
  );

  const isSleeping = Boolean(activeCycle?.sleepStartAt && !activeCycle?.wokeNextAt);
  const sleepingMinutes = useMemo(() => {
    if (!isSleeping || !activeCycle?.sleepStartAt) return 0;
    return Math.max(0, Math.floor((now.getTime() - new Date(activeCycle.sleepStartAt).getTime()) / 60_000));
  }, [isSleeping, activeCycle?.sleepStartAt, now]);

  const openWakeEditor = () => {
    const base = activeCycle ? new Date(activeCycle.wakeUpAt) : now;
    setWakeInput(toDatetimeLocalValue(base));
    setEditingWake(true);
  };

  const shiftWakeInputMinutes = (deltaMin: number) => {
    const base = wakeInput ? new Date(wakeInput) : now;
    const valid = Number.isNaN(base.getTime()) ? now : base;
    setWakeInput(toDatetimeLocalValue(addMinutes(valid, deltaMin)));
  };

  const saveWakeEdit = () => {
    if (!wakeInput) return;
    const parsed = new Date(wakeInput);
    if (!Number.isNaN(parsed.getTime())) {
      if (activeCycle) {
        onAdjustWakeTime(parsed.toISOString());
        showToast(`기상 시각을 ${formatTime(parsed)}로 수정했습니다.`);
      } else {
        onStartNewDay(parsed);
        showToast(`${formatTime(parsed)} 기상 기준으로 오늘 하루가 시작되었습니다!`);
      }
      setEditingWake(false);
    }
  };

  const createQuickAlarm = (isoTarget: string, label: string, linkedShiftId?: string) => {
    const d = new Date(isoTarget);
    const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    onAddAlarm({
      label,
      time: timeStr,
      repeatDays: [],
      targetDate: toLocalDateKey(d),
      enabled: true,
      autoStartDay: true,
      sound: 'chime',
      snoozeMinutes: 5,
      missionType: 'triangle_count',
      missionDifficulty: 'medium',
      missionCount: 1,
      linkedShiftId,
    });
    showToast(`${timeStr} 삼각형 세기 기상 알람이 등록되었습니다.`);
  };

  const renderWakeEditorBox = () => (
    <div className="mt-3 rounded-2xl bg-slate-950/90 p-3 border border-indigo-500/40 space-y-2.5 text-left">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-indigo-300">🕒 내 생체리듬 기상 시각 직접 지정</span>
        <button
          onClick={() => setWakeInput(toDatetimeLocalValue(new Date()))}
          className="text-[11px] text-amber-300 hover:underline"
        >
          현재 시각으로
        </button>
      </div>
      <input
        type="datetime-local"
        value={wakeInput}
        onChange={(e) => setWakeInput(e.target.value)}
        className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white outline-none focus:border-indigo-400"
      />
      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
        {[
          { label: '-2시간', delta: -120 },
          { label: '-30분', delta: -30 },
          { label: '+30분', delta: 30 },
          { label: '+1시간', delta: 60 },
        ].map((btn) => (
          <button
            key={btn.label}
            type="button"
            onClick={() => shiftWakeInputMinutes(btn.delta)}
            className="rounded-lg bg-slate-800 py-1.5 font-semibold text-slate-200 hover:bg-slate-700"
          >
            {btn.label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setEditingWake(false)}
          className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs text-slate-300"
        >
          취소
        </button>
        <button
          type="button"
          onClick={saveWakeEdit}
          className="flex-1 rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white hover:bg-indigo-500"
        >
          이 기상 시각으로 적용
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 pb-6">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 rounded-full bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Phase 2: Galaxy Fit Sleep Auto-Wake Detection Banner */}
      {hs?.enabled &&
        hs?.autoSuggestWakeFromSleep !== false &&
        sleepSummary.suggestedWakeSession && (
          <section className="rounded-2xl border border-teal-400/50 bg-teal-950/50 p-3.5 shadow-lg space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <Watch className="h-4 w-4 text-teal-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-teal-200">
                    갤럭시 핏 기상 감지! ({formatTime(sleepSummary.suggestedWakeSession.endAt)} 기상)
                  </p>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    총 {formatDurationMinutes(sleepSummary.suggestedWakeSession.durationMin)} 수면
                    {sleepSummary.suggestedWakeSession.deepMin > 0
                      ? ` · 깊은수면 ${formatDurationMinutes(sleepSummary.suggestedWakeSession.deepMin)}`
                      : ''}
                    {sleepSummary.suggestedWakeSession.remMin > 0
                      ? ` · 렘 ${formatDurationMinutes(sleepSummary.suggestedWakeSession.remMin)}`
                      : ''}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const wakeIso = sleepSummary.suggestedWakeSession!.endAt;
                  onStartNewDay(new Date(wakeIso));
                  onDismissSuggestedWake(wakeIso);
                  showToast(`갤럭시 핏 기상 시각(${formatTime(wakeIso)})으로 오늘 하루가 시작되었습니다!`);
                }}
                className="flex-1 rounded-xl bg-teal-400 py-2 text-xs font-extrabold text-slate-950"
              >
                ☀️ 이 시각으로 오늘 하루(T₀) 시작
              </button>
              <button
                type="button"
                onClick={() => onDismissSuggestedWake(sleepSummary.suggestedWakeSession!.endAt)}
                className="rounded-xl bg-slate-800 px-3 py-2 text-xs text-slate-300"
              >
                무시
              </button>
            </div>
          </section>
        )}

      {/* Hero: Dynamic Day / Sleep Status Card */}
      {!activeCycle ? (
        <section className="rounded-3xl bg-gradient-to-br from-indigo-950 via-slate-900 to-slate-950 border border-indigo-500/30 p-6 text-center shadow-xl">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
            <Sun className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-white">지금 막 일어나셨나요?</h2>
          <p className="mt-1.5 text-sm text-slate-300">
            기상 시각을 정하면 그때부터 <strong className="text-amber-300">나만의 낮(T₀)</strong>이 시작됩니다.
          </p>
          <div className="mt-5 space-y-2">
            <button
              onClick={() => {
                onStartNewDay(new Date());
                showToast('오늘 하루가 시작되었습니다!');
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 py-3.5 text-sm font-bold text-slate-950 shadow-lg"
            >
              ☀️ 지금 시각으로 하루 시작하기
            </button>
            <button
              onClick={openWakeEditor}
              className="w-full rounded-2xl border border-indigo-400/40 bg-indigo-500/15 py-2.5 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25"
            >
              🕒 기상 시각 직접 입력해서 시작
            </button>
          </div>
          {editingWake && renderWakeEditorBox()}
        </section>
      ) : isSleeping ? (
        <section className="rounded-3xl bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950/70 border border-indigo-400/30 p-5 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-indigo-300">
              <Moon className="h-3.5 w-3.5" /> 수면 중
            </span>
            <span className="text-xs text-slate-400">
              취침 시작 {formatTime(activeCycle.sleepStartAt!)}
            </span>
          </div>

          <div className="mt-4 flex items-baseline justify-between">
            <div>
              <p className="text-xs text-slate-400">현재 수면 경과</p>
              <p className="text-3xl font-extrabold tracking-tight text-white">
                {formatDurationMinutes(sleepingMinutes)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-400">권장 기상 (7.5시간)</p>
              <p className="text-lg font-bold text-indigo-300">
                {formatTime(sleepCycleOptions[2].wakeAt)}
              </p>
            </div>
          </div>

          <div className="mt-5 flex gap-2.5">
            <button
              onClick={() => {
                onStartNewDay(new Date());
                showToast('좋은 하루 시작! 새로운 기상 기준 시간표가 생성됐어요.');
              }}
              className="flex-1 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-3.5 text-sm font-bold text-slate-950 shadow-lg"
            >
              ☀️ 기상 완료 · 새 하루 시작
            </button>
            <button
              onClick={onCancelSleep}
              className="rounded-2xl border border-slate-700 bg-slate-800/70 px-4 py-3.5 text-xs font-medium text-slate-300"
            >
              취침 취소
            </button>
          </div>
        </section>
      ) : (
        rhythm && (
          <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950/70 to-slate-900 border border-indigo-500/25 p-5 shadow-xl text-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  rhythm.phase === 'overtime'
                    ? 'bg-rose-500/20 text-rose-300'
                    : rhythm.phase === 'winddown'
                    ? 'bg-purple-500/20 text-purple-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {rhythm.phaseLabel}
              </span>
              <button
                onClick={openWakeEditor}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/25 border border-indigo-400/40 px-3 py-1 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/40 transition"
              >
                <Edit3 className="h-3 w-3" />
                기상 {formatTime(activeCycle.wakeUpAt)} 수정
              </button>
            </div>

            {editingWake && renderWakeEditorBox()}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-slate-400">깨어난 지</p>
                <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-white">
                  {formatDurationMinutes(rhythm.awakeMinutes)}
                </p>
                <p className="mt-0.5 text-[11px] text-indigo-300">
                  내 몸 기준 {rhythm.bioClockText}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">권장 취침 시각</p>
                <p className="mt-0.5 text-xl font-bold text-amber-300">
                  {formatTimeWithDayHint(rhythm.recommendedSleepAt, now.toISOString())}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {rhythm.minutesUntilSleep > 0
                    ? `${formatDurationMinutes(rhythm.minutesUntilSleep)} 남음`
                    : `${formatDurationMinutes(Math.abs(rhythm.minutesUntilSleep))} 지남`}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>기상 T₀</span>
                <span>활동 진행률 {rhythm.progressPercent}%</span>
                <span>취침 권장</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    rhythm.phase === 'overtime'
                      ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                      : 'bg-gradient-to-r from-amber-400 via-indigo-400 to-purple-500'
                  }`}
                  style={{ width: `${rhythm.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-1.5">
              <button
                onClick={() => {
                  onStartSleep(new Date());
                  showToast('수면 모드로 전환했습니다.');
                }}
                className="flex items-center justify-center gap-1 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 py-2.5 px-1.5 text-[11px] font-semibold text-indigo-200 whitespace-nowrap"
              >
                <BedDouble className="h-3.5 w-3.5 shrink-0" /> 수면 시작
              </button>
              <button
                onClick={openWakeEditor}
                className="flex items-center justify-center gap-1 rounded-2xl bg-slate-800/90 border border-slate-700 py-2.5 px-1.5 text-[11px] font-semibold text-slate-200 whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5 text-indigo-300 shrink-0" /> 기상 수정
              </button>
              <button
                onClick={() => {
                  onStartNewDay(new Date());
                  showToast('새 기상 시각으로 하루를 다시 시작했습니다.');
                }}
                className="flex items-center justify-center gap-1 rounded-2xl bg-slate-800/90 border border-slate-700 py-2.5 px-1.5 text-[11px] font-semibold text-slate-200 whitespace-nowrap"
              >
                <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" /> 새 하루
              </button>
            </div>
          </section>
        )
      )}

      {/* Next Part-time Shift: Bio-rhythm Days Ahead + Sleep Overlap DANGER Alert! */}
      {sleepAdvice && (
        <section
          className={`rounded-2xl border p-4 space-y-2.5 ${
            sleepAdvice.sleepOverlapDanger
              ? 'bg-rose-950/60 border-rose-500/70 shadow-lg shadow-rose-950/40'
              : sleepAdvice.urgency === 'urgent'
              ? 'bg-rose-950/40 border-rose-500/40'
              : sleepAdvice.urgency === 'soon'
              ? 'bg-amber-950/35 border-amber-500/40'
              : 'bg-slate-900/80 border-slate-800'
          }`}
        >
          {/* Bio-Rhythm Distance Badge */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                sleepAdvice.sleepOverlapDanger
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'bg-indigo-500/20 text-indigo-200'
              }`}
            >
              {sleepAdvice.sleepOverlapDanger && <AlertTriangle className="h-3.5 w-3.5" />}
              {sleepAdvice.bioDaysLabel}
            </span>
            <span className="text-[11px] text-slate-400">
              실제 출근까지 {formatDurationMinutes(Math.round(sleepAdvice.hoursUntilShift * 60))}
            </span>
          </div>

          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <span
                className="mt-1 h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: sleepAdvice.workplace.color }}
              />
              <div>
                <p className="text-xs font-bold text-slate-100">
                  다음 알바: {sleepAdvice.workplace.name} ({formatTimeWithDayHint(sleepAdvice.shift.startAt, now.toISOString())} 출근)
                </p>
                <p
                  className={`text-[11px] mt-1 leading-relaxed ${
                    sleepAdvice.sleepOverlapDanger ? 'font-bold text-rose-200' : 'text-slate-400'
                  }`}
                >
                  {sleepAdvice.message}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/65 px-3 py-2 text-xs">
            <div className="flex gap-3 text-slate-300">
              <span>
                권장 취침 <strong className="text-indigo-300">{formatTime(sleepAdvice.recommendedBedAt)}</strong>
              </span>
              <span>
                권장 기상 <strong className="text-amber-300">{formatTime(sleepAdvice.recommendedWakeAt)}</strong>
              </span>
            </div>
            <button
              onClick={() =>
                createQuickAlarm(
                  sleepAdvice.recommendedWakeAt,
                  `${sleepAdvice.workplace.name} 출근 기상`,
                  sleepAdvice.shift.id
                )
              }
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-500/30"
            >
              <AlarmClock className="h-3.5 w-3.5" /> 역산 알람 등록
            </button>
          </div>
        </section>
      )}

      {/* Next Important Personal Event Card (with Sleep Overlap Danger!) */}
      {upcomingEventAdvice && (
        <section
          className={`rounded-2xl border p-4 ${
            upcomingEventAdvice.sleepOverlapDanger
              ? 'bg-rose-950/50 border-rose-500/60'
              : 'bg-slate-900/80 border-amber-500/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Star className="h-4 w-4 text-amber-400 shrink-0 fill-amber-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  중요 일정: {upcomingEventAdvice.event.title}
                </p>
                <p className="text-[11px] text-slate-400">
                  {formatTimeWithDayHint(upcomingEventAdvice.event.startAt, now.toISOString())} ·{' '}
                  <span
                    className={
                      upcomingEventAdvice.sleepOverlapDanger
                        ? 'font-bold text-rose-300'
                        : 'text-amber-300 font-semibold'
                    }
                  >
                    {upcomingEventAdvice.bioDaysLabel}
                  </span>
                </p>
              </div>
            </div>
            <button
              onClick={() =>
                createQuickAlarm(
                  upcomingEventAdvice.recommendedWakeAt,
                  `${upcomingEventAdvice.event.title} 준비 기상`
                )
              }
              className="shrink-0 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-300"
            >
              알람 등록
            </button>
          </div>
          {upcomingEventAdvice.sleepOverlapDanger && (
            <p className="mt-2 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-bold text-rose-200">
              🚨 현재 예상 취침 시간과 {formatDurationMinutes(upcomingEventAdvice.overlapMinutes)} 겹칩니다! 취침 시간을 앞당기세요.
            </p>
          )}
        </section>
      )}

      {/* Quick KPI Summary Row: Calories + Monthly Pay */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={() => onNavigateTab('meals')}
          className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-left hover:border-emerald-500/40 transition"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-400 truncate">나의 하루 칼로리</span>
            <Flame className="h-4 w-4 text-emerald-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-lg font-extrabold text-white leading-tight">
            {todayCalories.toLocaleString()}
            <span className="ml-1 text-[10px] font-normal text-slate-400">
              / {dynamicBudget.effectiveGoalKcal.toLocaleString()}
            </span>
          </p>
          {dynamicBudget.activityBonusKcal > 0 && (
            <p className="text-[9px] font-semibold text-teal-300 truncate">
              활동 +{dynamicBudget.activityBonusKcal} kcal 반영
            </p>
          )}
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                todayCalories > dynamicBudget.effectiveGoalKcal ? 'bg-rose-400' : 'bg-emerald-400'
              }`}
              style={{
                width: `${Math.min(100, Math.round((todayCalories / Math.max(1, dynamicBudget.effectiveGoalKcal)) * 100))}%`,
              }}
            />
          </div>
        </button>

        <button
          onClick={() => onNavigateTab('work')}
          className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 text-left hover:border-indigo-500/40 transition"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-slate-400 truncate">{now.getMonth() + 1}월 예상 실수령</span>
            <Wallet className="h-4 w-4 text-indigo-400 shrink-0" />
          </div>
          <p className="mt-1.5 text-base font-extrabold text-white truncate">
            {formatKRW(payroll.projected.netPay)}
          </p>
          <p className="mt-1 text-[10px] text-slate-400 truncate">
            확정 {formatKRW(payroll.confirmed.netPay)} · {payroll.projected.totalHours}h
          </p>
        </button>
      </div>

      {/* Phase 1-3: Galaxy Fit Activity, Hydration (+250ml), & Heart Recovery Strip */}
      <section className="rounded-2xl border border-teal-500/25 bg-slate-900/80 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Footprints className="h-4 w-4 text-teal-400 shrink-0" />
            <span className="text-xs font-bold text-white truncate">
              오늘 활동 · 수분 · 컨디션
            </span>
          </div>
          {rhrAdvice && (
            <span
              className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                rhrAdvice.status === 'fatigue'
                  ? 'bg-rose-500/20 text-rose-300'
                  : rhrAdvice.status === 'caution'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              <HeartPulse className="h-3 w-3" /> {rhrAdvice.latestBpm} bpm
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Steps & Active Burn */}
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="min-w-0 rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 text-left"
          >
            <p className="text-[10px] text-slate-400">걸음수 · 활동 소모</p>
            <p className="mt-0.5 text-sm font-extrabold text-teal-300 truncate">
              {(hs?.todaySteps ?? 0).toLocaleString()}보
            </p>
            <p className="text-[10px] text-slate-400 truncate">
              {(hs?.todayActiveKcal ?? 0) > 0
                ? `활동 ${hs?.todayActiveKcal} kcal`
                : dynamicBudget.activityBonusKcal > 0
                ? `목표 +${dynamicBudget.activityBonusKcal} kcal`
                : hs?.enabled
                ? '삼성 헬스 연동 중'
                : '설정에서 연동'}
            </p>
          </button>

          {/* Hydration + 1-Tap +250ml Button */}
          <div className="min-w-0 rounded-xl bg-slate-950/70 border border-slate-800 p-2.5 flex items-center justify-between gap-1.5">
            <div className="min-w-0">
              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                <Droplets className="h-3 w-3 text-sky-400 shrink-0" /> 수분
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-sky-300 truncate">
                {(waterTodayMl / 1000).toFixed(2)}L
              </p>
              <p className="text-[9px] text-slate-500 truncate">
                목표 {(waterGoalMl / 1000).toFixed(1)}L
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onLogWaterIntake(250);
                showToast('💧 물 +250ml 기록! (삼성 헬스 자동 반영)');
              }}
              className="shrink-0 rounded-lg bg-sky-500/20 border border-sky-400/40 px-2 py-1.5 text-[10px] font-extrabold text-sky-200 hover:bg-sky-500/35 active:scale-95"
            >
              +250ml
            </button>
          </div>
        </div>

        {/* Recovery Fatigue or Sleep Debt Alert */}
        {rhrAdvice && rhrAdvice.status === 'fatigue' && (
          <p className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-2.5 py-1.5 text-[11px] text-rose-200 leading-relaxed">
            ❤️ {rhrAdvice.message}
          </p>
        )}
        {sleepSummary.weeklyDebtMinutes >= 120 && (
          <p className="rounded-xl bg-indigo-500/15 border border-indigo-400/30 px-2.5 py-1.5 text-[11px] text-indigo-200 leading-relaxed">
            😴 최근 7일 누적 수면 부채가 <strong>{formatDurationMinutes(sleepSummary.weeklyDebtMinutes)}</strong> 쌓였습니다. 다음 휴무일에 회복 수면을 확보하세요.
          </p>
        )}
      </section>

      {/* Dynamic Meal & Bio Timeline */}
      {activeCycle && rhythm && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-amber-400" /> 기상 기준 오늘의 타임라인
            </h3>
            <span className="text-[11px] text-slate-400">T₀ = {formatTime(activeCycle.wakeUpAt)}</span>
          </div>

          <div className="space-y-2.5">
            {mealSchedule.map((item) => {
              const slotLogs = activeMeals.filter((m) => m.slot === item.slot);
              const slotKcal = slotLogs.reduce((s, m) => s + m.calories, 0);
              const isPast = new Date(item.recommendedAt).getTime() <= now.getTime();
              return (
                <div key={item.slot} className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                          slotLogs.length > 0
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : isPast
                            ? 'bg-amber-500/15 text-amber-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {slotLogs.length > 0 ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <Utensils className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-100">
                          {item.label}{' '}
                          <span className="font-normal text-slate-400">(기상 +{item.offsetHours}h)</span>
                        </p>
                        <p className="text-[11px] text-slate-400">
                          권장{' '}
                          <span className="font-semibold text-amber-300">
                            {formatTimeWithDayHint(item.recommendedAt, now.toISOString())}
                          </span>
                          {slotKcal > 0 && (
                            <span className="ml-2 text-emerald-400 font-semibold">
                              · {slotKcal} kcal 기록됨
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => onNavigateTab('meals', item.slot)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-indigo-600"
                    >
                      <Plus className="h-3 w-3" /> 기록
                    </button>
                  </div>

                  {item.conflictHint && (
                    <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1.5 text-[11px] text-amber-300">
                      <Briefcase className="h-3.5 w-3.5 shrink-0" />
                      <span>{item.conflictHint}</span>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-2.5 flex items-center gap-2">
                <Coffee className="h-4 w-4 text-amber-400 shrink-0" />
                <div>
                  <p className="text-[10px] text-slate-400">카페인 컷오프</p>
                  <p className="text-xs font-bold text-slate-200">
                    {formatTimeWithDayHint(rhythm.caffeineCutoffAt, now.toISOString())}
                  </p>
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-2.5 flex items-center gap-2">
                <Moon className="h-4 w-4 text-purple-400 shrink-0" />
                <div>
                  <p className="text-[10px] text-slate-400">야식 마감 (취침 3h 전)</p>
                  <p className="text-xs font-bold text-slate-200">
                    {formatTimeWithDayHint(rhythm.fastingCutoffAt, now.toISOString())}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 90-Min Sleep Cycle Calculator */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Moon className="h-4 w-4 text-indigo-400" /> 지금 잠든다면? (90분 수면 사이클)
          </h3>
          <span className="text-[11px] text-slate-400">입면 15분 포함</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {sleepCycleOptions.map((opt) => (
            <button
              key={opt.cycles}
              onClick={() => createQuickAlarm(opt.wakeAt, `수면 ${opt.hours}시간 기상 알람`)}
              className={`rounded-xl border p-3 text-left transition active:scale-[0.98] ${
                opt.recommended
                  ? 'border-indigo-500/50 bg-indigo-500/15 hover:bg-indigo-500/25'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-extrabold text-white">{formatTime(opt.wakeAt)}</span>
                {opt.recommended && (
                  <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    추천
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">{opt.label}</p>
              <p className="mt-1 text-[10px] text-indigo-300 flex items-center gap-1">
                <AlarmClock className="h-3 w-3" /> 탭하여 기상 알람 등록
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
