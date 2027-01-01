import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  Briefcase,
  Moon,
  Sliders,
  Sun,
  Utensils,
} from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import type { Alarm, MealSlot, TabKey } from './types';
import { addMinutes, formatTime, toLocalDateKey } from './utils/rhythm';
import { expandShiftsInRange } from './utils/payroll';
import { alarmAudio } from './utils/alarmAudio';
import {
  consumeNativePendingWakeUp,
  isAndroidNative,
  syncNativeAlarms,
} from './utils/nativeAlarm';
import { TodayView } from './components/TodayView';
import { WorkView } from './components/WorkView';
import { MealsView } from './components/MealsView';
import { AlarmsView } from './components/AlarmsView';
import { SettingsStatsView } from './components/SettingsStatsView';
import { AlarmRingingModal } from './components/AlarmRingingModal';
import { UpdateModal } from './components/UpdateModal';
import { checkForAppUpdate, type UpdateCheckResult } from './utils/appUpdater';
import {
  consumePendingIncomingSchedule,
  listenIncomingSchedule,
  type IncomingSchedulePayload,
} from './utils/incomingSchedule';
import {
  fetchGoogleCalendarEvents,
  getCalendarPermissionStatus,
  isGoogleCalendarSyncAvailable,
} from './utils/googleCalendarSync';
import {
  getHealthConnectStatus,
  isHealthConnectNativeAvailable,
  readFullHealthSnapshot,
} from './utils/healthConnect';

const NAV_ITEMS: Array<{ key: TabKey; label: string; icon: React.FC<{ className?: string }> }> = [
  { key: 'today', label: '오늘', icon: Sun },
  { key: 'work', label: '알바·월급', icon: Briefcase },
  { key: 'meals', label: '식단·칼로리', icon: Utensils },
  { key: 'alarms', label: '알람', icon: AlarmClock },
  { key: 'settings', label: '통계·설정', icon: Sliders },
];

export function App() {
  const store = useAppStore();
  const { state, activeCycle } = store;

  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [presetMealSlot, setPresetMealSlot] = useState<MealSlot | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [ringingAlarm, setRingingAlarm] = useState<Alarm | null>(null);
  const [ringingIsTest, setRingingIsTest] = useState(false);
  const [updateModalInfo, setUpdateModalInfo] = useState<UpdateCheckResult | null>(null);
  const [incomingSchedule, setIncomingSchedule] = useState<IncomingSchedulePayload | null>(null);
  const [calendarSyncing, setCalendarSyncing] = useState(false);
  const [healthSyncing, setHealthSyncing] = useState(false);

  const syncingHealthRef = useRef(false);
  const runHealthConnectSync = useCallback(async () => {
    if (!isHealthConnectNativeAvailable()) return;
    if (!store.isHydrated) return;
    if (!state.settings.healthSync?.enabled) return;
    if (syncingHealthRef.current) return;

    syncingHealthRef.current = true;
    setHealthSyncing(true);
    try {
      const st = await getHealthConnectStatus();
      if (!st.available || st.grantedCount === 0) return;
      const wakeMs = activeCycle ? new Date(activeCycle.wakeUpAt).getTime() : undefined;
      const snap = await readFullHealthSnapshot(wakeMs, 90);
      store.applyHealthConnectSnapshot(snap);
    } catch {
      // ignore transient errors
    } finally {
      syncingHealthRef.current = false;
      setHealthSyncing(false);
    }
  }, [store.isHydrated, store.applyHealthConnectSnapshot, state.settings.healthSync?.enabled, activeCycle?.wakeUpAt]);

  // Auto-sync Atflee/Samsung Health via Health Connect on app launch & resume
  useEffect(() => {
    if (!store.isHydrated || !state.settings.healthSync?.enabled) return;
    void runHealthConnectSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runHealthConnectSync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [store.isHydrated, state.settings.healthSync?.enabled, runHealthConnectSync]);

  const syncingCalRef = useRef(false);
  const runGoogleCalendarSync = useCallback(async () => {
    if (!isGoogleCalendarSyncAvailable()) return 0;
    if (!store.isHydrated) return 0;
    if (!state.settings.calendarSync?.enabled) return 0;
    if (syncingCalRef.current) return 0;

    syncingCalRef.current = true;
    setCalendarSyncing(true);
    try {
      const granted = await getCalendarPermissionStatus();
      if (!granted) return 0;
      const selectedIds = state.settings.calendarSync?.selectedCalendarIds ?? [];
      const res = await fetchGoogleCalendarEvents(selectedIds, new Date());
      store.syncGoogleCalendarEvents(res.events, res.rangeStartMs, res.rangeEndMs);
      return res.events.length;
    } catch {
      return 0;
    } finally {
      syncingCalRef.current = false;
      setCalendarSyncing(false);
    }
  }, [
    store.isHydrated,
    store.syncGoogleCalendarEvents,
    state.settings.calendarSync?.enabled,
    state.settings.calendarSync?.selectedCalendarIds,
  ]);

  // Auto-sync Google Calendar on app launch & resume (so Gemini Chat -> Google Calendar reflects automatically!)
  useEffect(() => {
    if (!store.isHydrated || !state.settings.calendarSync?.enabled) return;
    void runGoogleCalendarSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runGoogleCalendarSync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [store.isHydrated, state.settings.calendarSync?.enabled, runGoogleCalendarSync]);

  // Listen for shared schedules / deep links from the installed Gemini app
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    const handleIncoming = (payload: IncomingSchedulePayload) => {
      if (payload && payload.kind) {
        setIncomingSchedule(payload);
        setActiveTab('work');
      }
    };
    void consumePendingIncomingSchedule().then((p) => {
      if (p) handleIncoming(p);
    });
    void listenIncomingSchedule(handleIncoming).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  // Automatic update check on app launch (Android native)
  useEffect(() => {
    let active = true;
    void checkForAppUpdate().then((res) => {
      if (active && res.hasUpdate) {
        setUpdateModalInfo(res);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 1-second live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Expand upcoming shifts (yesterday ~ +14 days) including recurring rules for Today/Meals/Alarms
  const activeWindowShifts = useMemo(() => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14, 23, 59, 59);
    return expandShiftsInRange(start, end, state.shifts, state.recurringRules, state.workplaces);
  }, [now.getFullYear(), now.getMonth(), now.getDate(), state.shifts, state.recurringRules, state.workplaces]);

  // Sync alarms to Android native AlarmManager whenever alarms change (after hydration)
  useEffect(() => {
    if (!isAndroidNative() || !store.isHydrated) return;
    void syncNativeAlarms(state.alarms);
  }, [state.alarms, store.isHydrated]);

  // Pick up wake-up timestamp ONLY after hydration and ONLY if recent (< 18h)
  useEffect(() => {
    if (!isAndroidNative() || !store.isHydrated) return;
    const checkPendingWake = async () => {
      const pending = await consumeNativePendingWakeUp();
      if (pending && pending.wakeUpAtMs > 0) {
        const ageMs = Date.now() - pending.wakeUpAtMs;
        if (ageMs >= -60_000 && ageMs <= 18 * 3600 * 1000) {
          store.startNewDay(new Date(pending.wakeUpAtMs));
          setActiveTab('today');
        }
      }
    };
    void checkPendingWake();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkPendingWake();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkPendingWake);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkPendingWake);
    };
  }, [store.isHydrated, store.startNewDay]);

  // Web-only alarm trigger watcher
  useEffect(() => {
    if (isAndroidNative()) return;
    if (ringingAlarm) return;
    const hhmm = formatTime(now);
    const todayKey = toLocalDateKey(now);
    const triggerKey = `${todayKey} ${hhmm}`;
    const weekday = now.getDay();

    const matched = state.alarms.find((alarm) => {
      if (!alarm.enabled) return false;
      if (alarm.time !== hhmm) return false;
      if (alarm.lastTriggeredKey === triggerKey) return false;
      if (alarm.repeatDays.length > 0) {
        return alarm.repeatDays.includes(weekday);
      }
      if (alarm.targetDate && alarm.targetDate !== todayKey) {
        return false;
      }
      return true;
    });

    if (matched) {
      store.updateAlarm(matched.id, {
        lastTriggeredKey: triggerKey,
        enabled: matched.repeatDays.length > 0 ? true : false,
      });
      setRingingIsTest(false);
      setRingingAlarm(matched);
      alarmAudio.startLoop(matched.sound);

      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`⏰ ${matched.label}`, {
            body: `${matched.time} — ShiftDay 알람이 울리고 있습니다.`,
          });
        } catch {
          // ignore
        }
      }
    }
  }, [now, state.alarms, ringingAlarm, store]);

  const handleNavigateTab = (tab: TabKey, slot?: MealSlot) => {
    setActiveTab(tab);
    if (slot) setPresetMealSlot(slot);
  };

  const triggerTestAlarm = (alarm: Alarm) => {
    setRingingIsTest(true);
    setRingingAlarm(alarm);
    alarmAudio.startLoop(alarm.sound);
  };

  const handleDismissAndStartDay = () => {
    alarmAudio.stop();
    const shouldStart = !ringingIsTest && ringingAlarm?.autoStartDay !== false;
    setRingingAlarm(null);
    setRingingIsTest(false);
    if (shouldStart) {
      store.startNewDay(new Date());
      setActiveTab('today');
    }
  };

  const handleSnoozeAlarm = () => {
    if (!ringingAlarm || ringingIsTest) {
      alarmAudio.stop();
      setRingingAlarm(null);
      setRingingIsTest(false);
      return;
    }
    const snoozeTarget = addMinutes(new Date(), ringingAlarm.snoozeMinutes || 5);
    const hh = String(snoozeTarget.getHours()).padStart(2, '0');
    const mm = String(snoozeTarget.getMinutes()).padStart(2, '0');
    store.addAlarm({
      label: `${ringingAlarm.label} (스누즈)`,
      time: `${hh}:${mm}`,
      repeatDays: [],
      targetDate: toLocalDateKey(snoozeTarget),
      enabled: true,
      autoStartDay: ringingAlarm.autoStartDay,
      sound: ringingAlarm.sound,
      snoozeMinutes: ringingAlarm.snoozeMinutes,
      missionType: ringingAlarm.missionType,
      missionDifficulty: ringingAlarm.missionDifficulty,
      missionCount: ringingAlarm.missionCount,
    });
    alarmAudio.stop();
    setRingingAlarm(null);
    setRingingIsTest(false);
  };

  const handleDismissOnly = () => {
    alarmAudio.stop();
    setRingingAlarm(null);
    setRingingIsTest(false);
  };

  const isSleeping = Boolean(activeCycle?.sleepStartAt && !activeCycle?.wokeNextAt);
  const isLight = state.settings.theme === 'light';

  return (
    <div
      className={`min-h-screen w-full overflow-x-clip transition-colors ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-950 text-slate-100'
      }`}
    >
      <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col overflow-x-clip">
        {/* Top Bar */}
        <header
          className={`sticky top-0 z-30 flex items-center justify-between gap-2 px-3.5 sm:px-4 py-3 backdrop-blur-md border-b ${
            isLight ? 'bg-white/95 border-slate-200' : 'bg-slate-950/95 border-slate-800/80'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 text-amber-300 shadow-md shadow-indigo-950/40">
              {isSleeping ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <h1 className={`text-sm font-extrabold tracking-tight truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                ShiftDay <span className="text-[10px] font-semibold text-indigo-400">v3.0</span>
              </h1>
              <p className="text-[10px] text-slate-400 truncate">
                {isSleeping
                  ? '수면 모드 진행 중'
                  : activeCycle
                  ? `나의 하루 진행 중 · 기상 ${formatTime(activeCycle.wakeUpAt)}`
                  : '기상 대기 중'}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <p className={`text-sm font-bold font-mono ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
              {formatTime(now)}
            </p>
            <p className="text-[10px] text-slate-400">
              {now.getMonth() + 1}월 {now.getDate()}일
            </p>
          </div>
        </header>

        {/* Main Scrollable Content */}
        <main className="flex-1 w-full min-w-0 px-3.5 sm:px-4 pt-3.5 pb-24">
          {activeTab === 'today' && (
            <TodayView
              now={now}
              activeCycle={activeCycle}
              shifts={state.shifts}
              recurringRules={state.recurringRules}
              workplaces={state.workplaces}
              personalEvents={state.personalEvents}
              mealLogs={state.mealLogs}
              settings={state.settings}
              onStartNewDay={store.startNewDay}
              onAdjustWakeTime={store.adjustActiveWakeTime}
              onStartSleep={store.startSleep}
              onCancelSleep={store.cancelSleep}
              onAddAlarm={store.addAlarm}
              onLogWaterIntake={store.logWaterIntake}
              onDismissSuggestedWake={(iso) =>
                store.updateSettings({
                  healthSync: {
                    enabled: state.settings.healthSync?.enabled ?? false,
                    autoApplyCalorieGoal: state.settings.healthSync?.autoApplyCalorieGoal ?? true,
                    dismissedSleepWakeIso: iso,
                  },
                })
              }
              onNavigateTab={handleNavigateTab}
            />
          )}

          {activeTab === 'work' && (
            <WorkView
              now={now}
              workplaces={state.workplaces}
              recurringRules={state.recurringRules}
              shifts={state.shifts}
              personalEvents={state.personalEvents}
              calendarSyncSettings={state.settings.calendarSync}
              calendarSyncing={calendarSyncing}
              onUpdateCalendarSync={(patch) =>
                store.updateSettings({
                  calendarSync: {
                    enabled: state.settings.calendarSync?.enabled ?? false,
                    selectedCalendarIds: state.settings.calendarSync?.selectedCalendarIds ?? [],
                    ...patch,
                  },
                })
              }
              onSyncGoogleCalendarNow={runGoogleCalendarSync}
              onSyncGoogleCalendarEvents={store.syncGoogleCalendarEvents}
              incomingSchedulePayload={incomingSchedule}
              onConsumeIncomingSchedule={() => setIncomingSchedule(null)}
              onAddWorkplace={store.addWorkplace}
              onUpdateWorkplace={store.updateWorkplace}
              onDeleteWorkplace={store.deleteWorkplace}
              onAddRecurringRule={store.addRecurringRule}
              onUpdateRecurringRule={store.updateRecurringRule}
              onDeleteRecurringRule={store.deleteRecurringRule}
              onAddShift={store.addShift}
              onUpdateShift={store.updateShift}
              onOverrideRecurringShift={store.overrideRecurringShift}
              onDeleteShift={store.deleteShift}
              onAddPersonalEvent={store.addPersonalEvent}
              onUpdatePersonalEvent={store.updatePersonalEvent}
              onDeletePersonalEvent={store.deletePersonalEvent}
            />
          )}

          {activeTab === 'meals' && (
            <MealsView
              now={now}
              activeCycle={activeCycle}
              dayCycles={state.dayCycles}
              shifts={activeWindowShifts}
              workplaces={state.workplaces}
              mealLogs={state.mealLogs}
              favoriteFoods={state.favoriteFoods}
              customFoods={state.customFoods}
              recipes={state.recipes}
              settings={state.settings}
              initialSlot={presetMealSlot}
              onConsumeInitialSlot={() => setPresetMealSlot(null)}
              onAddMealLog={store.addMealLog}
              onCacheDiscoveredFood={store.cacheDiscoveredFood}
              onDeleteMealLog={store.deleteMealLog}
              onToggleFavoriteFood={store.toggleFavoriteFood}
              onAddCustomFood={store.addCustomFood}
              onDeleteCustomFood={store.deleteCustomFood}
              onAddRecipe={store.addRecipe}
              onDeleteRecipe={store.deleteRecipe}
              onUpdateSettings={store.updateSettings}
              onStartNewDay={store.startNewDay}
            />
          )}

          {activeTab === 'alarms' && (
            <AlarmsView
              now={now}
              alarms={state.alarms}
              shifts={activeWindowShifts}
              workplaces={state.workplaces}
              settings={state.settings}
              onAddAlarm={store.addAlarm}
              onUpdateAlarm={store.updateAlarm}
              onDeleteAlarm={store.deleteAlarm}
              onTriggerTestAlarm={triggerTestAlarm}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsStatsView
              dayCycles={state.dayCycles}
              activeCycleWakeMs={activeCycle ? new Date(activeCycle.wakeUpAt).getTime() : undefined}
              mealLogs={state.mealLogs}
              workplacesCount={state.workplaces.length}
              eventsCount={state.personalEvents.length}
              lastNativeSavedAt={store.lastNativeSavedAt}
              healthSyncing={healthSyncing}
              onForceBackupNow={store.flushNow}
              onApplyHealthSnapshot={store.applyHealthConnectSnapshot}
              settings={state.settings}
              onUpdateSettings={store.updateSettings}
              onExportJson={store.exportDataJson}
              onImportJson={store.importDataJson}
              onResetEmpty={store.resetToEmpty}
              onResetSample={store.resetToSample}
              onFoundUpdate={(info) => setUpdateModalInfo(info)}
            />
          )}
        </main>

        {/* Bottom Navigation Bar */}
        <nav
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
          className={`fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-lg ${
            isLight ? 'bg-white/90 border-slate-200' : 'bg-slate-950/90 border-slate-800'
          }`}
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 px-1.5 py-2">
            {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 transition ${
                    active ? 'text-indigo-400 font-bold' : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'scale-110 transition-transform' : ''}`} />
                  <span className="text-[10px] leading-tight whitespace-nowrap">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* In-App Auto-Update Modal (flushes full AppState to native disk BEFORE installing!) */}
      {updateModalInfo && (
        <UpdateModal
          updateInfo={updateModalInfo}
          onBeforeInstall={store.flushNow}
          onClose={() => setUpdateModalInfo(null)}
        />
      )}

      {/* Ringing Alarm Overlay (Web / Preview Mission) */}
      {ringingAlarm && (
        <AlarmRingingModal
          alarm={ringingAlarm}
          isTest={ringingIsTest}
          onDismissAndStartDay={handleDismissAndStartDay}
          onSnooze={handleSnoozeAlarm}
          onDismissOnly={handleDismissOnly}
        />
      )}
    </div>
  );
}

export default App;
