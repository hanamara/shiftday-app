import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Bell,
  BellRing,
  CheckCircle2,
  Moon,
  Plus,
  ShieldAlert,
  Smartphone,
  Sun,
  Trash2,
  Volume2,
  X,
  Briefcase,
} from 'lucide-react';
import type { Alarm, AlarmSound, UserSettings, WorkShift, Workplace } from '../types';
import {
  computeNextShiftSleepAdvice,
  computeSleepCycleOptions,
  formatTime,
  toLocalDateKey,
} from '../utils/rhythm';
import { alarmAudio } from '../utils/alarmAudio';
import {
  getNativeAlarmPermissions,
  isAndroidNative,
  openNativeBatterySettings,
  openNativeExactAlarmSettings,
  openNativeFullScreenSettings,
  requestNativeNotificationPermission,
  scheduleNativeTestAlarm,
  type NativeAlarmPermissionStatus,
} from '../utils/nativeAlarm';

interface AlarmsViewProps {
  now: Date;
  alarms: Alarm[];
  shifts: WorkShift[];
  workplaces: Workplace[];
  settings: UserSettings;
  onAddAlarm: (alarm: Omit<Alarm, 'id'>) => void;
  onUpdateAlarm: (id: string, patch: Partial<Alarm>) => void;
  onDeleteAlarm: (id: string) => void;
  onTriggerTestAlarm: (alarm: Alarm) => void;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SOUND_LABELS: Record<AlarmSound, string> = {
  chime: '부드러운 차임',
  bell: '모닝 벨',
  pulse: '강한 펄스',
};

export const AlarmsView: React.FC<AlarmsViewProps> = ({
  now,
  alarms,
  shifts,
  workplaces,
  settings,
  onAddAlarm,
  onUpdateAlarm,
  onDeleteAlarm,
  onTriggerTestAlarm,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [label, setLabel] = useState('기상 알람');
  const [time, setTime] = useState('14:00');
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [autoStartDay, setAutoStartDay] = useState(true);
  const [sound, setSound] = useState<AlarmSound>('chime');
  const [snoozeMinutes, setSnoozeMinutes] = useState(5);

  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const nativeAndroid = isAndroidNative();
  const [nativePerms, setNativePerms] = useState<NativeAlarmPermissionStatus | null>(null);
  const [testCountdownMsg, setTestCountdownMsg] = useState<string | null>(null);

  const refreshNativePerms = useCallback(async () => {
    if (!nativeAndroid) return;
    const status = await getNativeAlarmPermissions();
    setNativePerms(status);
  }, [nativeAndroid]);

  useEffect(() => {
    if (!nativeAndroid) return;
    void refreshNativePerms();
    const onResume = () => void refreshNativePerms();
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [nativeAndroid, refreshNativePerms]);

  const handleNative5SecTest = async () => {
    await scheduleNativeTestAlarm(5, '무음·잠금화면 돌파 알람 테스트');
    setTestCountdownMsg('5초 뒤 네이티브 알람이 울립니다! 지금 화면을 끄거나 무음으로 테스트해 보세요.');
    window.setTimeout(() => setTestCountdownMsg(null), 6000);
  };

  const sleepAdvice = useMemo(
    () => computeNextShiftSleepAdvice(shifts, workplaces, settings, now),
    [shifts, workplaces, settings, now]
  );

  const cycleOptions = useMemo(() => computeSleepCycleOptions(now), [now]);

  const requestNotification = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  const toggleRepeatDay = (dayIndex: number) => {
    setRepeatDays((prev) =>
      prev.includes(dayIndex) ? prev.filter((d) => d !== dayIndex) : [...prev, dayIndex].sort()
    );
  };

  const handleCreateAlarm = (e: React.FormEvent) => {
    e.preventDefault();
    onAddAlarm({
      label: label.trim() || '기상 알람',
      time,
      repeatDays,
      enabled: true,
      autoStartDay,
      sound,
      snoozeMinutes,
    });
    setShowModal(false);
  };

  const quickCreate = (iso: string, quickLabel: string, linkedShiftId?: string) => {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    onAddAlarm({
      label: quickLabel,
      time: `${hh}:${mm}`,
      repeatDays: [],
      targetDate: toLocalDateKey(d),
      enabled: true,
      autoStartDay: true,
      sound: 'chime',
      snoozeMinutes: 5,
      linkedShiftId,
    });
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header & Permission Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950/60 to-slate-900 border border-indigo-500/25 p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-400">현재 시각</p>
            <p className="text-3xl font-extrabold font-mono text-white tracking-tight">
              {formatTime(now)}
              <span className="ml-1 text-base font-normal text-slate-400">
                :{String(now.getSeconds()).padStart(2, '0')}
              </span>
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg hover:bg-indigo-500 transition"
          >
            <Plus className="h-4 w-4" /> 새 알람
          </button>
        </div>

        <p className="mt-3 text-[11px] text-slate-400 leading-relaxed">
          알람을 해제할 때 <strong className="text-amber-300">"오늘 하루 시작"</strong>을 연동하면 기상 시각(T₀)이 자동 기록되어 식사 시간표와 권장 취침 시각이 즉시 갱신됩니다.
        </p>

        {!nativeAndroid && typeof Notification !== 'undefined' && notifPermission !== 'granted' && (
          <button
            onClick={requestNotification}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 transition"
          >
            <Bell className="h-3.5 w-3.5" /> 브라우저 알림 권한 허용하기
          </button>
        )}
      </section>

      {/* Android Native Lock-Screen & Silent-Mode Alarm Permission Checklist */}
      {nativeAndroid && nativePerms && (
        <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/85 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Smartphone className="h-4 w-4" /> 안드로이드 잠금화면 · 무음 돌파 알람 상태
            </h3>
            <button
              onClick={handleNative5SecTest}
              className="rounded-lg bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-amber-500/30"
            >
              5초 뒤 잠금 테스트
            </button>
          </div>

          {testCountdownMsg && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200">
              ⏰ {testCountdownMsg}
            </div>
          )}

          <div className="space-y-1.5 text-[11px]">
            {[
              {
                label: '알림 표시 권한',
                ok: nativePerms.notificationsGranted,
                action: async () => {
                  await requestNativeNotificationPermission();
                  await refreshNativePerms();
                },
              },
              {
                label: '정확한 알람 예약 (Doze 모드 돌파)',
                ok: nativePerms.exactAlarmGranted,
                action: openNativeExactAlarmSettings,
              },
              {
                label: '잠금화면 전체 화면 표시',
                ok: nativePerms.fullScreenIntentGranted,
                action: openNativeFullScreenSettings,
              },
              {
                label: '배터리 최적화 제외 (백그라운드 유지)',
                ok: nativePerms.ignoringBatteryOptimizations,
                action: openNativeBatterySettings,
              },
            ].map((perm) => (
              <div
                key={perm.label}
                className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2"
              >
                <span className="flex items-center gap-1.5 text-slate-200">
                  {perm.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  {perm.label}
                </span>
                {perm.ok ? (
                  <span className="text-[10px] font-semibold text-emerald-400">허용됨</span>
                ) : (
                  <button
                    onClick={() => void perm.action()}
                    className="rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950"
                  >
                    허용 설정
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Reverse Alarm from Next Part-time Shift */}
      {sleepAdvice && (
        <section className="rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5" /> 다음 알바 역산 기상 알람
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {sleepAdvice.workplace.name} ({formatTime(sleepAdvice.shift.startAt)} 출근 − 준비{' '}
                {sleepAdvice.workplace.prepMinutes}분)
              </p>
            </div>
            <button
              onClick={() =>
                quickCreate(
                  sleepAdvice.recommendedWakeAt,
                  `${sleepAdvice.workplace.name} 출근 기상`,
                  sleepAdvice.shift.id
                )
              }
              className="shrink-0 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-400"
            >
              {formatTime(sleepAdvice.recommendedWakeAt)} 등록
            </button>
          </div>
        </section>
      )}

      {/* Quick 90-min Sleep Cycle Alarms */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5 mb-2.5">
          <Moon className="h-3.5 w-3.5 text-purple-400" /> 지금 바로 잔다면? 원클릭 수면 사이클 알람
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {cycleOptions.map((opt) => (
            <button
              key={opt.cycles}
              onClick={() => quickCreate(opt.wakeAt, `수면 ${opt.hours}시간 기상`)}
              className={`rounded-xl border py-2 px-1 text-center transition ${
                opt.recommended
                  ? 'border-indigo-500/60 bg-indigo-500/20 text-white'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <p className="text-xs font-extrabold">{formatTime(opt.wakeAt)}</p>
              <p className="text-[10px] text-slate-400">{opt.hours}h</p>
            </button>
          ))}
        </div>
      </section>

      {/* Alarm List */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-400 px-1">등록된 알람 ({alarms.length})</h3>
        {alarms.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 py-8 text-center text-xs text-slate-400">
            <AlarmClock className="mx-auto h-8 w-8 text-slate-600 mb-2" />
            등록된 알람이 없습니다. 위에서 새 알람이나 역산 알람을 추가해보세요.
          </div>
        ) : (
          alarms.map((alarm) => (
            <div
              key={alarm.id}
              className={`rounded-2xl border p-4 transition ${
                alarm.enabled
                  ? 'border-indigo-500/35 bg-slate-900/90'
                  : 'border-slate-800 bg-slate-900/40 opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold font-mono text-white">
                      {alarm.time}
                    </span>
                    <span className="text-xs font-semibold text-slate-300">{alarm.label}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                      {alarm.repeatDays.length === 0
                        ? alarm.targetDate
                          ? `1회 (${alarm.targetDate})`
                          : '1회성'
                        : alarm.repeatDays.map((d) => WEEKDAYS[d]).join('·')}
                    </span>
                    {alarm.autoStartDay && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                        <Sun className="h-2.5 w-2.5" /> 해제 시 하루 시작
                      </span>
                    )}
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                      {SOUND_LABELS[alarm.sound]} · 스누즈 {alarm.snoozeMinutes}분
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => onUpdateAlarm(alarm.id, { enabled: !alarm.enabled })}
                  aria-label="알람 켜기/끄기"
                  className={`relative h-7 w-12 rounded-full transition ${
                    alarm.enabled ? 'bg-indigo-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      alarm.enabled ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                <button
                  onClick={() => onTriggerTestAlarm(alarm)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-indigo-300 hover:bg-slate-700"
                >
                  <BellRing className="h-3 w-3" /> 알람 울림 테스트
                </button>
                <button
                  onClick={() => onDeleteAlarm(alarm.id)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* New Alarm Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateAlarm}
            className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">새 알람 추가</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">알람 시각</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-base font-mono text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">알람 이름</label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="예: 기상, 알바 출근"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400">반복 요일 (미선택 시 1회성)</label>
              <div className="mt-1.5 grid grid-cols-7 gap-1">
                {WEEKDAYS.map((w, idx) => {
                  const active = repeatDays.includes(idx);
                  return (
                    <button
                      type="button"
                      key={w}
                      onClick={() => toggleRepeatDay(idx)}
                      className={`rounded-xl py-2 text-xs font-bold border transition ${
                        active
                          ? 'border-indigo-400 bg-indigo-600 text-white'
                          : 'border-slate-800 bg-slate-950 text-slate-400'
                      }`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">알람 사운드</label>
                <div className="mt-1 flex gap-1.5">
                  <select
                    value={sound}
                    onChange={(e) => setSound(e.target.value as AlarmSound)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="chime">부드러운 차임</option>
                    <option value="bell">모닝 벨</option>
                    <option value="pulse">강한 펄스</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => alarmAudio.playOnce(sound)}
                    className="rounded-xl bg-slate-800 px-2.5 text-indigo-300 hover:bg-slate-700"
                    title="미리 듣기"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">스누즈 (분)</label>
                <select
                  value={snoozeMinutes}
                  onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value={3}>3분</option>
                  <option value={5}>5분</option>
                  <option value={10}>10분</option>
                  <option value={15}>15분</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-2xl bg-slate-950/70 border border-slate-800 p-3 text-xs text-slate-200 cursor-pointer">
              <span>알람 해제 시 자동으로 '오늘 하루(T₀)' 시작</span>
              <input
                type="checkbox"
                checked={autoStartDay}
                onChange={(e) => setAutoStartDay(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </label>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500"
            >
              알람 저장하기
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
