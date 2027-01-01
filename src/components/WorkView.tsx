import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Moon,
  Plus,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CalendarSyncSettings,
  EmployeeScale,
  EventCategory,
  InsuranceOptions,
  PersonalEvent,
  RecurringShiftRule,
  ShiftStatus,
  TaxType,
  WorkShift,
  Workplace,
} from '../types';
import {
  calculateMonthlyPayroll,
  calculateShiftPay,
  DEFAULT_INSURANCE_OPTIONS,
  expandShiftsForMonth,
  formatKRW,
} from '../utils/payroll';
import { formatTime, toLocalDateKey } from '../utils/rhythm';
import {
  GEMINI_PROMPT_TEMPLATE,
  parseSharedScheduleText,
  type ParsedImportedEvent,
} from '../utils/scheduleImportParser';
import { launchGeminiApp, type IncomingSchedulePayload } from '../utils/incomingSchedule';
import {
  fetchGoogleCalendarEvents,
  getCalendarPermissionStatus,
  isGoogleCalendarSyncAvailable,
  listDeviceCalendars,
  openGoogleCalendarApp,
  requestCalendarPermission,
  type DeviceCalendarInfo,
} from '../utils/googleCalendarSync';

interface WorkViewProps {
  now: Date;
  workplaces: Workplace[];
  recurringRules: RecurringShiftRule[];
  shifts: WorkShift[];
  personalEvents: PersonalEvent[];
  calendarSyncSettings?: CalendarSyncSettings;
  calendarSyncing?: boolean;
  onUpdateCalendarSync: (patch: Partial<CalendarSyncSettings>) => void;
  onSyncGoogleCalendarNow: () => Promise<number>;
  onSyncGoogleCalendarEvents: (
    events: Array<Omit<PersonalEvent, 'id'>>,
    rangeStartMs: number,
    rangeEndMs: number
  ) => void;
  incomingSchedulePayload?: IncomingSchedulePayload | null;
  onConsumeIncomingSchedule?: () => void;
  onAddWorkplace: (wp: Omit<Workplace, 'id'>) => Workplace;
  onUpdateWorkplace: (id: string, patch: Partial<Workplace>) => void;
  onDeleteWorkplace: (id: string) => void;
  onAddRecurringRule: (rule: Omit<RecurringShiftRule, 'id'>) => void;
  onUpdateRecurringRule: (id: string, patch: Partial<RecurringShiftRule>) => void;
  onDeleteRecurringRule: (id: string) => void;
  onAddShift: (shift: Omit<WorkShift, 'id'>) => void;
  onUpdateShift: (id: string, patch: Partial<WorkShift>) => void;
  onOverrideRecurringShift: (
    generatedShift: WorkShift,
    patch: { status?: ShiftStatus; isOverrideDeleted?: boolean }
  ) => void;
  onDeleteShift: (shift: WorkShift) => void;
  onAddPersonalEvent: (ev: Omit<PersonalEvent, 'id'>) => void;
  onUpdatePersonalEvent: (id: string, patch: Partial<PersonalEvent>) => void;
  onDeletePersonalEvent: (id: string) => void;
}

const PRESET_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#8b5cf6'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const WorkView: React.FC<WorkViewProps> = ({
  now,
  workplaces,
  recurringRules,
  shifts,
  personalEvents,
  calendarSyncSettings,
  calendarSyncing = false,
  onUpdateCalendarSync,
  onSyncGoogleCalendarNow,
  onSyncGoogleCalendarEvents,
  incomingSchedulePayload,
  onConsumeIncomingSchedule,
  onAddWorkplace,
  onUpdateWorkplace,
  onDeleteWorkplace,
  onAddRecurringRule,
  onUpdateRecurringRule,
  onDeleteRecurringRule,
  onAddShift,
  onUpdateShift,
  onOverrideRecurringShift,
  onDeleteShift,
  onAddPersonalEvent,
  onUpdatePersonalEvent,
  onDeletePersonalEvent,
}) => {
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(toLocalDateKey(now));
  const [showTaxDetail, setShowTaxDetail] = useState(true);

  // Important Personal Event Modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(toLocalDateKey(now));
  const [evTime, setEvTime] = useState('15:00');
  const [evCategory, setEvCategory] = useState<EventCategory>('important');
  const [evPrepMin, setEvPrepMin] = useState(30);
  const [evMemo, setEvMemo] = useState('');

  // Gemini & Google Calendar Sync Modal
  const [showGeminiModal, setShowGeminiModal] = useState(false);
  const [geminiModalTab, setGeminiModalTab] = useState<'google_cal' | 'manual_share'>('google_cal');
  const [calPermGranted, setCalPermGranted] = useState(false);
  const [deviceCalendars, setDeviceCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [calStatusMsg, setCalStatusMsg] = useState<string | null>(null);
  const [calBusy, setCalBusy] = useState(false);

  const [geminiRawText, setGeminiRawText] = useState('');
  const [parsedImports, setParsedImports] = useState<ParsedImportedEvent[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const googleSyncAvailable = isGoogleCalendarSyncAvailable();
  const googleSyncEnabled = Boolean(calendarSyncSettings?.enabled);
  const selectedCalIds = calendarSyncSettings?.selectedCalendarIds ?? [];

  const loadCalendarMetadata = async () => {
    if (!googleSyncAvailable) return;
    const granted = await getCalendarPermissionStatus();
    setCalPermGranted(granted);
    if (granted) {
      const cals = await listDeviceCalendars();
      setDeviceCalendars(cals);
    }
  };

  useEffect(() => {
    if (showGeminiModal && geminiModalTab === 'google_cal') {
      void loadCalendarMetadata();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showGeminiModal, geminiModalTab]);

  const handleEnableAndSyncGoogleCalendar = async () => {
    if (!googleSyncAvailable) {
      setCalStatusMsg('안드로이드 앱(갤럭시 S21)에서 구글 캘린더 자동 연동이 동작합니다.');
      return;
    }
    setCalBusy(true);
    setCalStatusMsg(null);
    try {
      let granted = await getCalendarPermissionStatus();
      if (!granted) {
        granted = await requestCalendarPermission();
      }
      setCalPermGranted(granted);
      if (!granted) {
        setCalStatusMsg('캘린더 읽기 권한이 거부되었습니다. 앱 설정에서 캘린더 권한을 허용해 주세요.');
        return;
      }

      const cals = await listDeviceCalendars();
      setDeviceCalendars(cals);

      let idsToUse = selectedCalIds;
      if (idsToUse.length === 0) {
        const recIds = cals.filter((c) => c.isRecommended).map((c) => c.id);
        idsToUse = recIds.length > 0 ? recIds : cals.slice(0, 1).map((c) => c.id);
      }

      onUpdateCalendarSync({ enabled: true, selectedCalendarIds: idsToUse });
      const fetched = await fetchGoogleCalendarEvents(idsToUse, new Date());
      onSyncGoogleCalendarEvents(fetched.events, fetched.rangeStartMs, fetched.rangeEndMs);
      setCalStatusMsg(
        `✅ 구글 캘린더 자동 연동 완료! (${fetched.events.length}건 동기화됨 · 이제 Gemini에 말하면 자동 반영됩니다)`
      );
    } catch (err) {
      setCalStatusMsg(`동기화 오류: ${err instanceof Error ? err.message : '알 수 없는 오류'}`);
    } finally {
      setCalBusy(false);
    }
  };

  const handleToggleCalendarSelection = async (calId: string) => {
    const nextIds = selectedCalIds.includes(calId)
      ? selectedCalIds.filter((id) => id !== calId)
      : [...selectedCalIds, calId];
    onUpdateCalendarSync({ selectedCalendarIds: nextIds });
    if (googleSyncEnabled && calPermGranted) {
      setCalBusy(true);
      try {
        const fetched = await fetchGoogleCalendarEvents(nextIds, new Date());
        onSyncGoogleCalendarEvents(fetched.events, fetched.rangeStartMs, fetched.rangeEndMs);
        setCalStatusMsg(`선택한 캘린더 기준으로 ${fetched.events.length}건 동기화되었습니다.`);
      } finally {
        setCalBusy(false);
      }
    }
  };

  const handleManualGoogleSync = async () => {
    setCalBusy(true);
    setCalStatusMsg(null);
    try {
      const count = await onSyncGoogleCalendarNow();
      setCalStatusMsg(`✅ 구글 캘린더 최신 일정 ${count}건을 동기화했습니다.`);
    } finally {
      setCalBusy(false);
    }
  };

  // Auto-open Gemini Import Modal when Android Share / DeepLink / Calendar Intent arrives
  useEffect(() => {
    if (!incomingSchedulePayload) return;
    setGeminiModalTab('manual_share');
    if (incomingSchedulePayload.kind === 'calendar_insert') {
      const startDate = incomingSchedulePayload.beginMs
        ? new Date(incomingSchedulePayload.beginMs)
        : now;
      const endDate = incomingSchedulePayload.endMs
        ? new Date(incomingSchedulePayload.endMs)
        : undefined;
      setParsedImports([
        {
          title: incomingSchedulePayload.title || '중요 일정',
          startAt: startDate.toISOString(),
          endAt: endDate?.toISOString(),
          category: 'important',
          priority: 'high',
          prepMinutes: 30,
          memo: incomingSchedulePayload.memo || '캘린더 인텐트에서 가져옴',
        },
      ]);
      setGeminiRawText(incomingSchedulePayload.title || '');
      setShowGeminiModal(true);
    } else if (incomingSchedulePayload.text) {
      setGeminiRawText(incomingSchedulePayload.text);
      setParsedImports(parseSharedScheduleText(incomingSchedulePayload.text, now));
      setShowGeminiModal(true);
    }
    onConsumeIncomingSchedule?.();
  }, [incomingSchedulePayload, now, onConsumeIncomingSchedule]);

  // Unified Workplace + Schedule Modal
  const [showWpModal, setShowWpModal] = useState(false);
  const [editingWpId, setEditingWpId] = useState<string | null>(null);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);

  // Single Extra Shift (대타/단발성) Modal
  const [showSingleModal, setShowSingleModal] = useState(false);
  const [singleWpId, setSingleWpId] = useState(workplaces[0]?.id ?? '');
  const [singleDate, setSingleDate] = useState(toLocalDateKey(now));
  const [singleStartTime, setSingleStartTime] = useState('22:00');
  const [singleEndTime, setSingleEndTime] = useState('06:00');
  const [singleBreak, setSingleBreak] = useState(60);
  const [singleStatus, setSingleStatus] = useState<ShiftStatus>('scheduled');
  const [singleMemo, setSingleMemo] = useState('');

  // Unified Workplace + Recurring Rule Form State
  const [wpName, setWpName] = useState('');
  const [wpColor, setWpColor] = useState(PRESET_COLORS[0]);
  const [wpWage, setWpWage] = useState(10320);
  const [wpScale, setWpScale] = useState<EmployeeScale>('over5');
  const [wpNight, setWpNight] = useState(true);
  const [wpHoliday, setWpHoliday] = useState(true);
  const [wpOvertime, setWpOvertime] = useState(false);
  const [wpTaxType, setWpTaxType] = useState<TaxType>('insurance_4');
  const [wpInsOpts, setWpInsOpts] = useState<InsuranceOptions>({ ...DEFAULT_INSURANCE_OPTIONS });
  const [wpPayDay, setWpPayDay] = useState(10);
  const [wpPrepMin, setWpPrepMin] = useState(50);
  const [wpDefaultBreak, setWpDefaultBreak] = useState(60);
  const [wpEndedAt, setWpEndedAt] = useState('');

  // Integrated Schedule Mode inside Workplace Modal
  const [scheduleType, setScheduleType] = useState<'recurring' | 'irregular'>('recurring');
  const [ruleWeekdays, setRuleWeekdays] = useState<number[]>([1, 3, 5]);
  const [ruleStartTime, setRuleStartTime] = useState('22:00');
  const [ruleEndTime, setRuleEndTime] = useState('06:00');
  const [ruleFrom, setRuleFrom] = useState(
    toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), 1))
  );

  const wpMap = useMemo(() => new Map(workplaces.map((w) => [w.id, w])), [workplaces]);

  const monthShifts = useMemo(
    () => expandShiftsForMonth(viewYear, viewMonth, shifts, recurringRules, workplaces),
    [viewYear, viewMonth, shifts, recurringRules, workplaces]
  );

  const minuteTick = Math.floor(now.getTime() / 60_000);
  const minuteDate = useMemo(() => new Date(minuteTick * 60_000), [minuteTick]);

  const payroll = useMemo(
    () => calculateMonthlyPayroll(shifts, workplaces, viewYear, viewMonth, minuteDate, recurringRules),
    [shifts, workplaces, viewYear, viewMonth, minuteDate, recurringRules]
  );

  const shiftsByDate = useMemo(() => {
    const map = new Map<string, WorkShift[]>();
    for (const s of monthShifts) {
      const key = toLocalDateKey(new Date(s.startAt));
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    }
    return map;
  }, [monthShifts]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, PersonalEvent[]>();
    for (const ev of personalEvents) {
      const key = toLocalDateKey(new Date(ev.startAt));
      const arr = map.get(key) ?? [];
      arr.push(ev);
      map.set(key, arr);
    }
    return map;
  }, [personalEvents]);

  const selectedDayShifts = shiftsByDate.get(selectedDateKey) ?? [];
  const selectedDayEvents = eventsByDate.get(selectedDateKey) ?? [];

  const handleSavePersonalEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evDate) return;
    const [y, m, d] = evDate.split('-').map(Number);
    const [hh, mm] = evTime.split(':').map(Number);
    const start = new Date(y, m - 1, d, hh, mm, 0, 0);
    onAddPersonalEvent({
      title: evTitle.trim(),
      startAt: start.toISOString(),
      category: evCategory,
      priority: 'high',
      prepMinutes: Math.max(0, Number(evPrepMin) || 30),
      memo: evMemo.trim() || undefined,
      completed: false,
    });
    setEvTitle('');
    setEvMemo('');
    setShowEventModal(false);
  };

  const handleParseGeminiText = () => {
    setParsedImports(parseSharedScheduleText(geminiRawText, now));
  };

  const handleImportAllParsed = () => {
    for (const item of parsedImports) {
      onAddPersonalEvent({
        title: item.title,
        startAt: item.startAt,
        endAt: item.endAt,
        category: item.category,
        priority: item.priority,
        prepMinutes: item.prepMinutes,
        memo: item.memo,
        completed: false,
      });
    }
    setParsedImports([]);
    setGeminiRawText('');
    setShowGeminiModal(false);
  };

  const handleCopyGeminiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(GEMINI_PROMPT_TEMPLATE);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      // ignore
    }
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth - 1, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ dateKey: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateKey: key, dayNum: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const changeMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth() + 1);
  };

  const isTimeOvernight = (startStr: string, endStr: string) => {
    const [sh, sm] = startStr.split(':').map(Number);
    const [eh, em] = endStr.split(':').map(Number);
    return eh * 60 + em <= sh * 60 + sm;
  };

  const openUnifiedWpModal = (wp?: Workplace) => {
    if (wp) {
      setEditingWpId(wp.id);
      setWpName(wp.name);
      setWpColor(wp.color);
      setWpWage(wp.hourlyWage);
      setWpScale(wp.employeeScale ?? 'over5');
      setWpNight(wp.hasNightAllowance);
      setWpHoliday(wp.hasWeeklyHolidayPay !== false);
      setWpOvertime(wp.hasOvertimeAllowance);
      setWpTaxType(wp.taxType);
      setWpInsOpts({ ...DEFAULT_INSURANCE_OPTIONS, ...(wp.insuranceOptions ?? {}) });
      setWpPayDay(wp.payDay);
      setWpPrepMin(wp.prepMinutes);
      setWpDefaultBreak(wp.defaultBreakMinutes);
      setWpEndedAt(wp.endedAt ?? '');

      const linkedRule = recurringRules.find((r) => r.workplaceId === wp.id);
      if (linkedRule) {
        setEditingRuleId(linkedRule.id);
        setScheduleType('recurring');
        setRuleWeekdays(linkedRule.weekdays);
        setRuleStartTime(linkedRule.startTime);
        setRuleEndTime(linkedRule.endTime);
        setRuleFrom(linkedRule.effectiveFrom);
      } else {
        setEditingRuleId(null);
        setScheduleType('irregular');
        setRuleWeekdays([1, 3, 5]);
        setRuleStartTime('22:00');
        setRuleEndTime('06:00');
        setRuleFrom(toLocalDateKey(new Date(viewYear, viewMonth - 1, 1)));
      }
    } else {
      setEditingWpId(null);
      setEditingRuleId(null);
      setWpName('');
      setWpColor(PRESET_COLORS[workplaces.length % PRESET_COLORS.length]);
      setWpWage(10320);
      setWpScale('over5');
      setWpNight(true);
      setWpHoliday(true);
      setWpOvertime(false);
      setWpTaxType('insurance_4');
      setWpInsOpts({ ...DEFAULT_INSURANCE_OPTIONS });
      setWpPayDay(10);
      setWpPrepMin(50);
      setWpDefaultBreak(60);
      setWpEndedAt('');

      setScheduleType('recurring');
      setRuleWeekdays([1, 3, 5]);
      setRuleStartTime('22:00');
      setRuleEndTime('06:00');
      setRuleFrom(toLocalDateKey(new Date(viewYear, viewMonth - 1, 1)));
    }
    setShowWpModal(true);
  };

  const handleScaleChange = (scale: EmployeeScale) => {
    setWpScale(scale);
    if (scale === 'under5') {
      setWpNight(false);
      setWpOvertime(false);
    } else {
      setWpNight(true);
    }
  };

  const toggleRuleWeekday = (dayIdx: number) => {
    setRuleWeekdays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort()
    );
  };

  const handleSaveUnifiedWorkplace = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wpName.trim()) return;

    const wpPayload: Omit<Workplace, 'id'> = {
      name: wpName.trim(),
      color: wpColor,
      hourlyWage: Math.max(0, Number(wpWage) || 0),
      employeeScale: wpScale,
      hasNightAllowance: wpScale === 'over5' ? wpNight : false,
      hasWeeklyHolidayPay: wpHoliday,
      hasOvertimeAllowance: wpScale === 'over5' ? wpOvertime : false,
      taxType: wpTaxType,
      insuranceOptions: wpTaxType === 'insurance_4' ? wpInsOpts : undefined,
      payDay: Math.min(31, Math.max(1, Number(wpPayDay) || 10)),
      prepMinutes: Math.max(10, Number(wpPrepMin) || 50),
      defaultBreakMinutes: Math.max(0, Number(wpDefaultBreak) || 0),
      endedAt: wpEndedAt.trim() || undefined,
    };

    let targetWpId = editingWpId;
    if (editingWpId) {
      onUpdateWorkplace(editingWpId, wpPayload);
    } else {
      const created = onAddWorkplace(wpPayload);
      targetWpId = created.id;
    }

    if (targetWpId) {
      if (scheduleType === 'recurring' && ruleWeekdays.length > 0) {
        const rulePayload: Omit<RecurringShiftRule, 'id'> = {
          workplaceId: targetWpId,
          label: `${ruleWeekdays.map((d) => WEEKDAYS[d]).join('·')} ${ruleStartTime}~${ruleEndTime}`,
          weekdays: ruleWeekdays,
          startTime: ruleStartTime,
          endTime: ruleEndTime,
          breakMinutes: Math.max(0, Number(wpDefaultBreak) || 0),
          effectiveFrom: ruleFrom || toLocalDateKey(now),
          effectiveUntil: wpEndedAt.trim() || undefined,
          active: true,
        };
        if (editingRuleId) {
          onUpdateRecurringRule(editingRuleId, rulePayload);
        } else {
          onAddRecurringRule(rulePayload);
        }
      } else if (scheduleType === 'irregular' && editingRuleId) {
        onDeleteRecurringRule(editingRuleId);
      }
    }

    setShowWpModal(false);
  };

  const openSingleShiftModal = (dateKey?: string) => {
    const firstWp = workplaces[0];
    setSingleWpId(firstWp?.id ?? '');
    setSingleDate(dateKey || selectedDateKey);
    setSingleStartTime('22:00');
    setSingleEndTime('06:00');
    setSingleBreak(firstWp?.defaultBreakMinutes ?? 30);
    setSingleStatus('scheduled');
    setSingleMemo('');
    setShowSingleModal(true);
  };

  const handleSaveSingleShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleWpId || !singleDate) return;
    const [y, m, d] = singleDate.split('-').map(Number);
    const [sh, sm] = singleStartTime.split(':').map(Number);
    const [eh, em] = singleEndTime.split(':').map(Number);
    const overnight = isTimeOvernight(singleStartTime, singleEndTime);

    const start = new Date(y, m - 1, d, sh, sm, 0, 0);
    const end = new Date(y, m - 1, d + (overnight ? 1 : 0), eh, em, 0, 0);

    onAddShift({
      workplaceId: singleWpId,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      breakMinutes: Math.max(0, Number(singleBreak) || 0),
      status: singleStatus,
      memo: singleMemo.trim() || undefined,
    });
    setShowSingleModal(false);
  };

  const cycleShiftStatus = (shift: WorkShift) => {
    const order: ShiftStatus[] = ['scheduled', 'completed', 'absent'];
    const next = order[(order.indexOf(shift.status) + 1) % order.length];
    if (shift.ruleId && shift.ruleDateKey) {
      onOverrideRecurringShift(shift, { status: next });
    } else {
      onUpdateShift(shift.id, { status: next });
    }
  };

  const statusBadge = (status: ShiftStatus) => {
    if (status === 'completed') {
      return { text: '완료', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
    }
    if (status === 'absent') {
      return { text: '결근(주휴제외)', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/30' };
    }
    return { text: '예정', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' };
  };

  const tb = payroll.projected.taxBreakdown;

  return (
    <div className="space-y-4 pb-6">
      {/* Month Switcher + Payroll Hero Card */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950/60 to-slate-900 border border-indigo-500/25 p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <button
            onClick={() => changeMonth(-1)}
            className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="text-base font-bold text-white">
            {viewYear}년 {viewMonth}월 예상 월급
          </h2>
          <button
            onClick={() => changeMonth(1)}
            className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:bg-slate-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="min-w-0 rounded-2xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">세후 예상 실수령</p>
            <p className="mt-1 text-lg sm:text-xl font-extrabold text-indigo-300 truncate">
              {formatKRW(payroll.projected.netPay)}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400 truncate">
              세전 {formatKRW(payroll.projected.grossPay)}
            </p>
          </div>
          <div className="min-w-0 rounded-2xl bg-slate-950/60 border border-slate-800 p-3">
            <p className="text-[11px] text-slate-400">현재까지 확정 실수령</p>
            <p className="mt-1 text-lg sm:text-xl font-extrabold text-emerald-300 truncate">
              {formatKRW(payroll.confirmed.netPay)}
            </p>
            <p className="mt-0.5 text-[10px] text-slate-400 truncate">
              {payroll.confirmed.shiftCount}회 · {payroll.confirmed.totalHours}h / {payroll.projected.totalHours}h
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/50 py-2 px-2.5 flex items-center justify-between">
            <span className="text-[10px] text-slate-400">기본급</span>
            <span className="text-[11px] font-bold text-slate-100">
              {formatKRW(payroll.projected.totalBasePay)}
            </span>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-2.5 flex items-center justify-between">
            <span className="text-[10px] text-slate-400">야간수당</span>
            <span className="text-[11px] font-bold text-purple-300">
              +{formatKRW(payroll.projected.totalNightPay)}
            </span>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-2.5 flex items-center justify-between">
            <span className="text-[10px] text-slate-400">주휴수당</span>
            <span className="text-[11px] font-bold text-amber-300">
              +{formatKRW(payroll.projected.totalWeeklyHolidayPay)}
            </span>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-2.5 flex items-center justify-between">
            <span className="text-[10px] text-slate-400">세금·보험</span>
            <span className="text-[11px] font-bold text-rose-300">
              -{formatKRW(payroll.projected.totalTax)}
            </span>
          </div>
        </div>

        {payroll.projected.totalTax > 0 && (
          <div className="mt-3 rounded-2xl border border-rose-500/20 bg-slate-950/60 p-3">
            <button
              onClick={() => setShowTaxDetail((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-semibold text-rose-200"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-rose-400" />
                2027년 4대보험 · 세금 공제 명세 (실효 {tb.effectiveRatePercent}%)
              </span>
              {showTaxDetail ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showTaxDetail && (
              <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-300 border-t border-slate-800 pt-2">
                {tb.nationalPension > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">국민연금 (5.0%)</span>
                    <span>-{formatKRW(tb.nationalPension)}</span>
                  </div>
                )}
                {tb.healthInsurance > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">건강보험 (3.595%)</span>
                    <span>-{formatKRW(tb.healthInsurance)}</span>
                  </div>
                )}
                {tb.longTermCare > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">장기요양 (13.9%)</span>
                    <span>-{formatKRW(tb.longTermCare)}</span>
                  </div>
                )}
                {tb.employmentInsurance > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">고용보험 (1.0%)</span>
                    <span>-{formatKRW(tb.employmentInsurance)}</span>
                  </div>
                )}
                {tb.incomeTax + tb.localIncomeTax > 0 && (
                  <div className="flex justify-between col-span-2">
                    <span className="text-slate-400">소득세 + 지방소득세</span>
                    <span>-{formatKRW(tb.incomeTax + tb.localIncomeTax)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* UNIFIED: Workplaces + Integrated Recurring Schedule Rules */}
      <section className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Briefcase className="h-4 w-4 text-amber-400" /> 내 알바처 & 고정 근무 ({workplaces.length})
            </h3>
            <p className="text-[10px] text-slate-400">
              알바처 등록 시 고정 근무·수당·보험을 한 번에 설정해 매달 자동 계산합니다.
            </p>
          </div>
          <button
            onClick={() => openUnifiedWpModal()}
            className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" /> 알바 추가
          </button>
        </div>

        {workplaces.length === 0 ? (
          <p className="rounded-xl bg-slate-950/60 py-5 text-center text-xs text-slate-400">
            우측 상단 <strong>[+ 알바 추가]</strong>에서 알바처와 근무 규칙(규칙적/단발성)을 한 번에 등록해 보세요!
          </p>
        ) : (
          <div className="space-y-2.5">
            {workplaces.map((wp) => {
              const linkedRules = recurringRules.filter((r) => r.workplaceId === wp.id);
              const wpSummary = payroll.byWorkplace.find((b) => b.workplace.id === wp.id);

              return (
                <div
                  key={wp.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/65 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: wp.color }} />
                        <span className="text-xs font-bold text-white">{wp.name}</span>
                        <span className="text-xs font-semibold text-indigo-300">
                          시급 {formatKRW(wp.hourlyWage)}
                        </span>
                        {wp.endedAt && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                            퇴사 {wp.endedAt}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                          {wp.employeeScale === 'under5' ? '5인 미만' : '5인 이상'}
                        </span>
                        {wp.employeeScale !== 'under5' && wp.hasNightAllowance && (
                          <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-purple-300">
                            야간 1.5x
                          </span>
                        )}
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                          주휴수당
                        </span>
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                          {wp.taxType === 'none'
                            ? '미공제'
                            : wp.taxType === 'freelancer_3_3'
                            ? '3.3%'
                            : '4대보험'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openUnifiedWpModal(wp)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="알바처 및 근무 규칙 수정"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm(`"${wp.name}" 알바처와 연결된 근무 기록을 모두 삭제할까요?`)) {
                            onDeleteWorkplace(wp.id);
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Integrated Schedule Summary Row */}
                  <div className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-2 text-[11px]">
                    {linkedRules.length > 0 ? (
                      <div className="flex items-center gap-1.5 flex-wrap text-slate-200">
                        <Repeat className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                        <span className="font-semibold text-indigo-200">
                          매주 {linkedRules[0].weekdays.map((d) => WEEKDAYS[d]).join('·')}
                        </span>
                        <span className="text-slate-400">
                          {linkedRules[0].startTime}~{linkedRules[0].endTime}
                        </span>
                        <button
                          onClick={() =>
                            onUpdateRecurringRule(linkedRules[0].id, {
                              active: !linkedRules[0].active,
                            })
                          }
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            linkedRules[0].active
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {linkedRules[0].active ? '자동계산중' : '일시정지'}
                        </button>
                      </div>
                    ) : (
                      <span className="text-slate-400 flex items-center gap-1">
                        <Wallet className="h-3.5 w-3.5 text-slate-500" /> 단발성/불규칙 근무 (캘린더 직접 입력)
                      </span>
                    )}

                    {wpSummary && wpSummary.shiftCount > 0 && (
                      <span className="font-bold text-emerald-300 shrink-0 ml-2">
                        {formatKRW(wpSummary.netPay)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Calendar (Shifts + Personal Important Events + Google Calendar / Gemini Auto-Sync!) */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3.5 sm:p-4">
        <div className="space-y-2 mb-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5 min-w-0">
              <CalendarIcon className="h-4 w-4 text-indigo-400 shrink-0" />
              <span className="truncate">{viewMonth}월 알바 · 중요 일정</span>
            </h3>
            {googleSyncEnabled && (
              <button
                onClick={() => void handleManualGoogleSync()}
                disabled={calendarSyncing || calBusy}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-2 py-1 text-[10px] font-bold text-emerald-300"
              >
                <RefreshCw className={`h-3 w-3 ${calendarSyncing || calBusy ? 'animate-spin' : ''}`} />
                동기화
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => {
                setGeminiModalTab('google_cal');
                setShowGeminiModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-purple-600/25 border border-purple-500/40 px-2.5 py-1.5 text-[11px] font-bold text-purple-200 hover:bg-purple-600/40 whitespace-nowrap"
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              Gemini · 구글캘린더
              {googleSyncEnabled && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
            </button>
            <button
              onClick={() => {
                setEvDate(selectedDateKey);
                setShowEventModal(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 border border-amber-500/35 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap"
            >
              <Star className="h-3 w-3 shrink-0" /> 중요일정
            </button>
            <button
              onClick={() => openSingleShiftModal(selectedDateKey)}
              disabled={workplaces.length === 0}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="h-3 w-3 shrink-0" /> 대타
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-slate-400 mb-1.5">
          {WEEKDAYS.map((w, i) => (
            <div key={w} className={i === 0 ? 'text-rose-400' : i === 6 ? 'text-sky-400' : ''}>
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell.dateKey) return <div key={`empty-${idx}`} className="h-11" />;
            const dayShifts = shiftsByDate.get(cell.dateKey) ?? [];
            const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
            const isSelected = cell.dateKey === selectedDateKey;
            const isToday = cell.dateKey === toLocalDateKey(now);

            return (
              <button
                key={cell.dateKey}
                onClick={() => setSelectedDateKey(cell.dateKey!)}
                className={`flex h-11 flex-col items-center justify-center rounded-xl border text-xs transition ${
                  isSelected
                    ? 'border-indigo-400 bg-indigo-500/25 font-bold text-white'
                    : isToday
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                    : 'border-transparent bg-slate-950/50 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>{cell.dayNum}</span>
                {(dayShifts.length > 0 || dayEvents.length > 0) && (
                  <div className="mt-0.5 flex items-center gap-0.5">
                    {dayShifts.slice(0, 2).map((s) => (
                      <span
                        key={s.id}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor:
                            s.status === 'absent'
                              ? '#f43f5e'
                              : wpMap.get(s.workplaceId)?.color ?? '#6366f1',
                        }}
                      />
                    ))}
                    {dayEvents.length > 0 && (
                      <span className="h-1.5 w-1.5 rounded-sm bg-amber-400" title="중요 일정" />
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Date Shifts & Personal Important Events */}
        <div className="mt-4 border-t border-slate-800 pt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              {selectedDateKey} 일정 (알바 {selectedDayShifts.length} · 중요일정 {selectedDayEvents.length})
            </span>
          </div>

          {selectedDayEvents.length > 0 && (
            <div className="space-y-1.5">
              {selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`flex items-center justify-between rounded-xl border p-3 ${
                    ev.completed
                      ? 'border-slate-800 bg-slate-950/40 opacity-60'
                      : 'border-amber-500/35 bg-amber-950/20'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <button
                      onClick={() => onUpdatePersonalEvent(ev.id, { completed: !ev.completed })}
                      className={`mt-0.5 shrink-0 ${
                        ev.completed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {ev.completed ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <Star className="h-4 w-4 fill-amber-400" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p
                          className={`text-xs font-bold truncate ${
                            ev.completed ? 'line-through text-slate-400' : 'text-white'
                          }`}
                        >
                          {ev.title}
                        </p>
                        {ev.externalSource === 'google_calendar' && (
                          <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                            Google 캘린더
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 break-words">
                        {formatTime(ev.startAt)} · 준비 {ev.prepMinutes}분
                        {ev.memo ? ` · ${ev.memo}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => onDeletePersonalEvent(ev.id)}
                    className="p-1 text-slate-500 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {selectedDayShifts.length === 0 && selectedDayEvents.length === 0 ? (
            <p className="rounded-xl bg-slate-950/50 py-3 text-center text-xs text-slate-500">
              선택한 날짜에 예정된 알바나 중요 일정이 없습니다.
            </p>
          ) : selectedDayShifts.length > 0 ? (
            <div className="space-y-2">
              {selectedDayShifts.map((shift) => {
                const wp = wpMap.get(shift.workplaceId);
                if (!wp) return null;
                const detail = calculateShiftPay(shift, wp);
                const badge = statusBadge(shift.status);
                const isNextDay =
                  toLocalDateKey(new Date(shift.startAt)) !== toLocalDateKey(new Date(shift.endAt));

                return (
                  <div key={shift.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: wp.color }} />
                          <span className="text-xs font-bold text-white">{wp.name}</span>
                          {shift.ruleId && (
                            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                              고정
                            </span>
                          )}
                          {isNextDay && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-300">
                              <Moon className="h-2.5 w-2.5" /> 야간 익일
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-300 flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatTime(shift.startAt)} ~ {isNextDay ? '익일 ' : ''}
                          {formatTime(shift.endAt)} (휴게 {shift.breakMinutes}분)
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-xs font-bold text-emerald-300">
                          {formatKRW(detail.totalShiftPay)}
                        </p>
                        {detail.nightPay > 0 && (
                          <p className="text-[10px] text-purple-300">
                            야간 +{formatKRW(detail.nightPay)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/80 pt-2">
                      <button
                        onClick={() => cycleShiftStatus(shift)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${badge.cls}`}
                      >
                        상태: {badge.text} (탭 변경)
                      </button>
                      <button
                        onClick={() => onDeleteShift(shift)}
                        className="rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        {shift.ruleId ? '이날 휴무 처리' : '삭제'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>

      {/* Modal: Add Important Personal Event */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSavePersonalEvent}
            className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md rounded-3xl border border-amber-500/40 bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3.5 overflow-x-hidden"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-1.5">
                <Star className="h-4 w-4 text-amber-400 fill-amber-400" /> 내 중요 일정 추가
              </h3>
              <button type="button" onClick={() => setShowEventModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400">일정 제목</label>
              <input
                type="text"
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="예: 치과 예약, 시험 접수, 친구 약속"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">날짜</label>
                <input
                  type="date"
                  required
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">시각</label>
                <input
                  type="time"
                  required
                  value={evTime}
                  onChange={(e) => setEvTime(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">분류</label>
                <select
                  value={evCategory}
                  onChange={(e) => setEvCategory(e.target.value as EventCategory)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="important">중요 / 병원 / 면접</option>
                  <option value="appointment">약속 / 모임</option>
                  <option value="study">공부 / 시험</option>
                  <option value="other">기타</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">준비+이동 시간 (분)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={evPrepMin}
                  onChange={(e) => setEvPrepMin(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400">메모 (선택)</label>
              <input
                type="text"
                value={evMemo}
                onChange={(e) => setEvMemo(e.target.value)}
                placeholder="장소나 준비물"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400"
            >
              중요 일정 저장하기
            </button>
          </form>
        </div>
      )}

      {/* Modal: Gemini Chat <-> Google Calendar Auto-Sync & Share Importer */}
      {showGeminiModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
          <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-3xl border border-purple-500/40 bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5 min-w-0">
                <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
                <span className="truncate">Gemini · 구글 캘린더 자동 연동</span>
              </h3>
              <button onClick={() => setShowGeminiModal(false)} className="text-slate-400 shrink-0">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 2 Mode Tabs */}
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-950 p-1 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setGeminiModalTab('google_cal')}
                className={`rounded-xl py-2 px-1 transition ${
                  geminiModalTab === 'google_cal'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📅 구글 캘린더 자동연동
              </button>
              <button
                type="button"
                onClick={() => setGeminiModalTab('manual_share')}
                className={`rounded-xl py-2 px-1 transition ${
                  geminiModalTab === 'manual_share'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                📋 공유/붙여넣기 (보조)
              </button>
            </div>

            {geminiModalTab === 'google_cal' ? (
              <div className="space-y-3">
                <div className="rounded-2xl bg-emerald-950/35 border border-emerald-500/35 p-3 text-[11px] text-emerald-100 space-y-1.5 leading-relaxed">
                  <p className="font-bold text-emerald-300">✨ 복사·공유 없이 완전 자동화하는 원리!</p>
                  <p>
                    1. 아래에서 <strong>[구글 캘린더 자동 연동 켜기]</strong>를 한 번만 허용하세요.
                  </p>
                  <p>
                    2. 그다음부터 휴대폰 <strong>Gemini 채팅</strong>에서 평소처럼{' '}
                    <em>"내일 오후 3시에 치과 예약 넣어줘 / 4시로 바꿔줘 / 취소해줘"</em>라고 말하세요.
                  </p>
                  <p>
                    3. Gemini가 구글 캘린더를 자동 수정하면, <strong>ShiftDay가 앱을 켤 때마다 자동으로 추가·수정·삭제를 동기화</strong>하고 취침 충돌 위험까지 알려줍니다!
                  </p>
                </div>

                {!googleSyncEnabled || !calPermGranted ? (
                  <button
                    type="button"
                    disabled={calBusy}
                    onClick={() => void handleEnableAndSyncGoogleCalendar()}
                    className="w-full rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 py-3 px-3 text-xs font-extrabold text-white shadow-lg hover:brightness-110 disabled:opacity-50"
                  >
                    {calBusy ? '연동 중...' : '📅 구글 캘린더 권한 허용 & 자동 연동 켜기'}
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-500/35 bg-slate-950/70 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-300">구글 캘린더 자동 동기화 켜짐</p>
                        <p className="text-[10px] text-slate-400">
                          {calendarSyncSettings?.lastSyncedAt
                            ? `최근 동기화: ${formatTime(calendarSyncSettings.lastSyncedAt)}`
                            : '앱 실행/복귀 시 자동 동기화'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateCalendarSync({ enabled: false })}
                        className="shrink-0 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[10px] font-semibold text-slate-300"
                      >
                        끄기
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={calBusy || calendarSyncing}
                        onClick={() => void handleManualGoogleSync()}
                        className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 px-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${calBusy || calendarSyncing ? 'animate-spin' : ''}`} />
                        지금 동기화
                      </button>
                      <button
                        type="button"
                        onClick={() => void launchGeminiApp()}
                        className="flex items-center justify-center gap-1 rounded-xl bg-purple-600 py-2.5 px-2 text-xs font-bold text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Gemini 열기
                      </button>
                    </div>
                  </div>
                )}

                {calStatusMsg && (
                  <p className="rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-[11px] text-amber-200 leading-relaxed">
                    {calStatusMsg}
                  </p>
                )}

                {/* Calendar Selector List */}
                {deviceCalendars.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-slate-300">
                        연동할 캘린더 ({selectedCalIds.length > 0 ? `${selectedCalIds.length}개 선택` : 'Google 기본 자동'})
                      </p>
                      <button
                        type="button"
                        onClick={() => void openGoogleCalendarApp()}
                        className="text-[10px] text-sky-400 hover:underline"
                      >
                        구글 캘린더 열기
                      </button>
                    </div>
                    <div className="max-h-40 overflow-y-auto space-y-1.5">
                      {deviceCalendars.map((cal) => {
                        const checked = selectedCalIds.includes(cal.id);
                        return (
                          <label
                            key={cal.id}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                              checked
                                ? 'border-purple-500/45 bg-purple-950/25 text-white'
                                : 'border-slate-800 bg-slate-950/60 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: cal.colorHex }}
                              />
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{cal.displayName}</p>
                                <p className="text-[10px] text-slate-400 truncate">
                                  {cal.accountName} {cal.isPrimary ? '· 기본' : ''}
                                </p>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => void handleToggleCalendarSelection(cal.id)}
                              className="h-4 w-4 shrink-0 accent-purple-500"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl bg-purple-950/35 border border-purple-500/30 p-3 text-[11px] text-purple-200 space-y-2 leading-relaxed">
                  <p className="font-bold text-purple-100">📋 구글 캘린더 없이 텍스트로 넣는 보조 방식:</p>
                  <p>
                    Gemini 답변 아래 <strong>[공유] → [ShiftDay]</strong>를 누르거나 아래에 직접 붙여넣어 일정을 추출할 수 있습니다.
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void launchGeminiApp()}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-purple-600 py-2 text-xs font-bold text-white hover:bg-purple-500"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Gemini 열기
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyGeminiPrompt}
                      className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copiedPrompt ? '복사됨!' : '명령어 복사'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-slate-400">일정 텍스트</label>
                  <textarea
                    rows={3}
                    value={geminiRawText}
                    onChange={(e) => setGeminiRawText(e.target.value)}
                    placeholder={'예:\n내일 오후 3시 치과 예약\n1월 8일 19:30 친구 저녁 약속'}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white outline-none focus:border-purple-400"
                  />
                  <button
                    type="button"
                    onClick={handleParseGeminiText}
                    className="mt-2 w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-500"
                  >
                    일정 자동 추출하기 (무료 로컬 파서)
                  </button>
                </div>

                {parsedImports.length > 0 && (
                  <div className="space-y-2 border-t border-slate-800 pt-3">
                    <p className="text-xs font-bold text-emerald-300">
                      추출된 일정 ({parsedImports.length}건)
                    </p>
                    {parsedImports.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-bold text-white truncate">{item.title}</p>
                          <p className="text-[10px] text-slate-400">
                            {toLocalDateKey(new Date(item.startAt))} {formatTime(item.startAt)} (준비 {item.prepMinutes}분)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setParsedImports((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-400 p-1 shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={handleImportAllParsed}
                      className="w-full rounded-2xl bg-emerald-500 py-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                    >
                      ✅ {parsedImports.length}건 일정 모두 캘린더에 등록!
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* UNIFIED Modal: Add/Edit Workplace + Integrated Schedule Rules */}
      {showWpModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveUnifiedWorkplace}
            className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingWpId ? '알바처 · 근무 규칙 수정' : '새 알바 등록 (근무·수당·보험 통합)'}
              </h3>
              <button type="button" onClick={() => setShowWpModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Step 1: Schedule Type First */}
            <div className="rounded-2xl border border-indigo-500/30 bg-slate-950/70 p-3 space-y-2.5">
              <p className="text-xs font-bold text-indigo-300">1. 근무 형태</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleType('recurring')}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    scheduleType === 'recurring'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1">
                    <Repeat className="h-3.5 w-3.5" /> 규칙적 (고정 근무)
                  </p>
                  <p className="mt-0.5 text-[10px] opacity-80">퇴사 전까지 매달 자동 계산</p>
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleType('irregular')}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    scheduleType === 'irregular'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5" /> 단발성 / 불규칙
                  </p>
                  <p className="mt-0.5 text-[10px] opacity-80">일할 날만 캘린더에 추가</p>
                </button>
              </div>

              {scheduleType === 'recurring' && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="text-[11px] text-slate-400">매주 근무 요일</label>
                    <div className="mt-1 grid grid-cols-7 gap-1">
                      {WEEKDAYS.map((w, idx) => (
                        <button
                          type="button"
                          key={w}
                          onClick={() => toggleRuleWeekday(idx)}
                          className={`rounded-lg py-1.5 text-xs font-bold border transition ${
                            ruleWeekdays.includes(idx)
                              ? 'border-indigo-400 bg-indigo-600 text-white'
                              : 'border-slate-800 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0">
                      <label className="text-[10px] text-slate-400">출근 시각</label>
                      <input
                        type="time"
                        value={ruleStartTime}
                        onChange={(e) => setRuleStartTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-[10px] text-slate-400">퇴근 시각</label>
                      <input
                        type="time"
                        value={ruleEndTime}
                        onChange={(e) => setRuleEndTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <label className="text-[10px] text-slate-400">근무 시작일</label>
                    <input
                      type="date"
                      value={ruleFrom}
                      onChange={(e) => setRuleFrom(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  {isTimeOvernight(ruleStartTime, ruleEndTime) && (
                    <p className="text-[10px] text-purple-300 flex items-center gap-1">
                      <Moon className="h-3 w-3" /> 자정 넘김(익일 퇴근) 야간 근무로 자동 처리됩니다.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Step 2: Workplace Basic Info */}
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="text-xs text-slate-400">알바처 이름</label>
                <input
                  type="text"
                  required
                  value={wpName}
                  onChange={(e) => setWpName(e.target.value)}
                  placeholder="예: CU 야간, 카페"
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">시급 (원)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={wpWage}
                  onChange={(e) => setWpWage(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex gap-1.5">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setWpColor(c)}
                    className={`flex h-6 w-6 items-center justify-center rounded-full ${
                      wpColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  >
                    {wpColor === c && <Check className="h-3 w-3 text-white" />}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <span>월급날</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={wpPayDay}
                  onChange={(e) => setWpPayDay(Number(e.target.value))}
                  className="w-12 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-center text-xs text-white"
                />
                <span>일</span>
              </div>
            </div>

            {/* Step 3: Business Scale & Allowances */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
              <p className="text-xs font-bold text-amber-300">2. 사업장 규모 · 수당</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleScaleChange('over5')}
                  className={`rounded-xl border py-2 px-2 text-xs font-bold ${
                    wpScale === 'over5'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  5인 이상 사업장
                  <span className="block text-[10px] font-normal opacity-80">야간·연장 1.5배</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleScaleChange('under5')}
                  className={`rounded-xl border py-2 px-2 text-xs font-bold ${
                    wpScale === 'under5'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  5인 미만 사업장
                  <span className="block text-[10px] font-normal opacity-80">야간 가산 없음</span>
                </button>
              </div>

              {wpScale === 'over5' && (
                <>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>야간수당 받기 (22:00~06:00 +0.5배)</span>
                    <input
                      type="checkbox"
                      checked={wpNight}
                      onChange={(e) => setWpNight(e.target.checked)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                    <span>연장수당 받기 (1일 8시간 초과 +0.5배)</span>
                    <input
                      type="checkbox"
                      checked={wpOvertime}
                      onChange={(e) => setWpOvertime(e.target.checked)}
                      className="h-4 w-4 accent-indigo-500"
                    />
                  </label>
                </>
              )}

              <label className="flex items-center justify-between text-xs text-emerald-300 cursor-pointer border-t border-slate-800 pt-2">
                <span>주휴수당 (법정 필수 · 주 15시간↑ 개근 자동)</span>
                <input
                  type="checkbox"
                  checked={wpHoliday}
                  onChange={(e) => setWpHoliday(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>

            {/* Step 4: Tax & 2027 4-Insurance */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
              <p className="text-xs font-bold text-rose-300">3. 세금 · 2027년 4대보험 공제</p>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {[
                  { key: 'none' as TaxType, label: '미공제 (0%)' },
                  { key: 'freelancer_3_3' as TaxType, label: '3.3% 세금' },
                  { key: 'insurance_4' as TaxType, label: '4대보험 (2027)' },
                ].map((opt) => (
                  <button
                    type="button"
                    key={opt.key}
                    onClick={() => setWpTaxType(opt.key)}
                    className={`rounded-xl border py-2 font-bold ${
                      wpTaxType === opt.key
                        ? 'border-rose-400 bg-rose-500/20 text-white'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {wpTaxType === 'insurance_4' && (
                <div className="space-y-1 pt-1 text-[11px] text-slate-300">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>국민연금 (5.0%)</span>
                    <input
                      type="checkbox"
                      checked={wpInsOpts.includeNationalPension}
                      onChange={(e) =>
                        setWpInsOpts((p) => ({ ...p, includeNationalPension: e.target.checked }))
                      }
                      className="accent-rose-500"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>건강보험 (3.595%) + 장기요양 (13.9%)</span>
                    <input
                      type="checkbox"
                      checked={wpInsOpts.includeHealth}
                      onChange={(e) =>
                        setWpInsOpts((p) => ({ ...p, includeHealth: e.target.checked }))
                      }
                      className="accent-rose-500"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>고용보험 (1.0%)</span>
                    <input
                      type="checkbox"
                      checked={wpInsOpts.includeEmployment}
                      onChange={(e) =>
                        setWpInsOpts((p) => ({ ...p, includeEmployment: e.target.checked }))
                      }
                      className="accent-rose-500"
                    />
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>근로소득세 + 지방소득세 (월 106만↑)</span>
                    <input
                      type="checkbox"
                      checked={wpInsOpts.includeIncomeTax}
                      onChange={(e) =>
                        setWpInsOpts((p) => ({ ...p, includeIncomeTax: e.target.checked }))
                      }
                      className="accent-rose-500"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label className="text-[10px] text-slate-400">무급 휴게(분)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={wpDefaultBreak}
                  onChange={(e) => setWpDefaultBreak(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div className="min-w-0">
                <label className="text-[10px] text-slate-400">출근 준비(분)</label>
                <input
                  type="number"
                  min={10}
                  value={wpPrepMin}
                  onChange={(e) => setWpPrepMin(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div className="min-w-0">
              <label className="text-[10px] text-slate-400">퇴사/해고일 (재직 중이면 비워두세요)</label>
              <input
                type="date"
                value={wpEndedAt}
                onChange={(e) => setWpEndedAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500"
            >
              {editingWpId ? '알바처 · 근무 규칙 저장' : '알바 등록 완료'}
            </button>
          </form>
        </div>
      )}

      {/* Single Extra Shift Modal (대타 / 단발 근무) */}
      {showSingleModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveSingleShift}
            className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3.5 overflow-x-hidden"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">단발성 근무 / 대타 추가</h3>
              <button type="button" onClick={() => setShowSingleModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400">알바처</label>
              <select
                value={singleWpId}
                onChange={(e) => {
                  setSingleWpId(e.target.value);
                  const found = wpMap.get(e.target.value);
                  if (found) setSingleBreak(found.defaultBreakMinutes);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {workplaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatKRW(w.hourlyWage)}/h)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs text-slate-400">출근 날짜</label>
              <input
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">출근 시각</label>
                <input
                  type="time"
                  value={singleStartTime}
                  onChange={(e) => setSingleStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">퇴근 시각</label>
                <input
                  type="time"
                  value={singleEndTime}
                  onChange={(e) => setSingleEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">무급 휴게(분)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={singleBreak}
                  onChange={(e) => setSingleBreak(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">상태</label>
                <select
                  value={singleStatus}
                  onChange={(e) => setSingleStatus(e.target.value as ShiftStatus)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="scheduled">예정</option>
                  <option value="completed">완료</option>
                  <option value="absent">결근</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400">메모 (선택)</label>
              <input
                type="text"
                value={singleMemo}
                onChange={(e) => setSingleMemo(e.target.value)}
                placeholder="예: 대타, 특근"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500"
            >
              단발성 근무 저장
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
