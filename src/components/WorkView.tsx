import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit2,
  Moon,
  Plus,
  Repeat,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  EmployeeScale,
  InsuranceOptions,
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

interface WorkViewProps {
  now: Date;
  workplaces: Workplace[];
  recurringRules: RecurringShiftRule[];
  shifts: WorkShift[];
  onAddWorkplace: (wp: Omit<Workplace, 'id'>) => void;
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
}

const PRESET_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#8b5cf6'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const WorkView: React.FC<WorkViewProps> = ({
  now,
  workplaces,
  recurringRules,
  shifts,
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
}) => {
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(toLocalDateKey(now));
  const [showTaxDetail, setShowTaxDetail] = useState(true);

  const [showShiftModal, setShowShiftModal] = useState(false);
  const [shiftMode, setShiftMode] = useState<'recurring' | 'single'>('recurring');

  const [showWpModal, setShowWpModal] = useState(false);
  const [editingWpId, setEditingWpId] = useState<string | null>(null);

  // Shift & Recurring Form State
  const [shiftWpId, setShiftWpId] = useState(workplaces[0]?.id ?? '');
  const [shiftDate, setShiftDate] = useState(toLocalDateKey(now));
  const [shiftStartTime, setShiftStartTime] = useState('22:00');
  const [shiftEndTime, setShiftEndTime] = useState('06:00');
  const [shiftBreak, setShiftBreak] = useState(60);
  const [shiftStatus, setShiftStatus] = useState<ShiftStatus>('scheduled');
  const [shiftMemo, setShiftMemo] = useState('');
  const [ruleWeekdays, setRuleWeekdays] = useState<number[]>([1, 3, 5]);
  const [ruleLabel, setRuleLabel] = useState('');
  const [ruleFrom, setRuleFrom] = useState(toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [ruleUntil, setRuleUntil] = useState('');

  // Workplace Form State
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

  const wpMap = useMemo(() => new Map(workplaces.map((w) => [w.id, w])), [workplaces]);

  const monthShifts = useMemo(
    () => expandShiftsForMonth(viewYear, viewMonth, shifts, recurringRules, workplaces),
    [viewYear, viewMonth, shifts, recurringRules, workplaces]
  );

  const payroll = useMemo(
    () => calculateMonthlyPayroll(shifts, workplaces, viewYear, viewMonth, now, recurringRules),
    [shifts, workplaces, viewYear, viewMonth, now, recurringRules]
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

  const selectedDayShifts = shiftsByDate.get(selectedDateKey) ?? [];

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

  const openNewShiftModal = (mode: 'recurring' | 'single' = 'recurring', dateKey?: string) => {
    const firstWp = workplaces[0];
    setShiftMode(mode);
    setShiftWpId(firstWp?.id ?? '');
    setShiftDate(dateKey || selectedDateKey);
    setShiftStartTime('22:00');
    setShiftEndTime('06:00');
    setShiftBreak(firstWp?.defaultBreakMinutes ?? 60);
    setShiftStatus('scheduled');
    setShiftMemo('');
    setRuleWeekdays([1, 3, 5]);
    setRuleLabel('');
    setRuleFrom(toLocalDateKey(new Date(viewYear, viewMonth - 1, 1)));
    setRuleUntil('');
    setShowShiftModal(true);
  };

  const isOvernightSelection = useMemo(() => {
    const [sh, sm] = shiftStartTime.split(':').map(Number);
    const [eh, em] = shiftEndTime.split(':').map(Number);
    return eh * 60 + em <= sh * 60 + sm;
  }, [shiftStartTime, shiftEndTime]);

  const toggleRuleWeekday = (dayIdx: number) => {
    setRuleWeekdays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort()
    );
  };

  const handleSaveShiftOrRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftWpId) return;

    if (shiftMode === 'recurring') {
      if (ruleWeekdays.length === 0) return;
      onAddRecurringRule({
        workplaceId: shiftWpId,
        label:
          ruleLabel.trim() ||
          `${ruleWeekdays.map((d) => WEEKDAYS[d]).join('·')} ${shiftStartTime}~${shiftEndTime}`,
        weekdays: ruleWeekdays,
        startTime: shiftStartTime,
        endTime: shiftEndTime,
        breakMinutes: Math.max(0, Number(shiftBreak) || 0),
        effectiveFrom: ruleFrom || toLocalDateKey(now),
        effectiveUntil: ruleUntil.trim() || undefined,
        active: true,
      });
      setShowShiftModal(false);
      return;
    }

    if (!shiftDate) return;
    const [y, m, d] = shiftDate.split('-').map(Number);
    const [sh, sm] = shiftStartTime.split(':').map(Number);
    const [eh, em] = shiftEndTime.split(':').map(Number);

    const start = new Date(y, m - 1, d, sh, sm, 0, 0);
    const end = new Date(y, m - 1, d + (isOvernightSelection ? 1 : 0), eh, em, 0, 0);

    onAddShift({
      workplaceId: shiftWpId,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      breakMinutes: Math.max(0, Number(shiftBreak) || 0),
      status: shiftStatus,
      memo: shiftMemo.trim() || undefined,
    });
    setShowShiftModal(false);
  };

  const openWpModal = (wp?: Workplace) => {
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
    } else {
      setEditingWpId(null);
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

  const handleSaveWp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wpName.trim()) return;
    const payload: Omit<Workplace, 'id'> = {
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
    if (editingWpId) {
      onUpdateWorkplace(editingWpId, payload);
    } else {
      onAddWorkplace(payload);
    }
    setShowWpModal(false);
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

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">세후 예상 실수령</p>
            <p className="mt-1 text-xl font-extrabold text-indigo-300">
              {formatKRW(payroll.projected.netPay)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              세전 {formatKRW(payroll.projected.grossPay)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">현재까지 확정 실수령</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-300">
              {formatKRW(payroll.confirmed.netPay)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {payroll.confirmed.shiftCount}회 · {payroll.confirmed.totalHours}h / 총 {payroll.projected.totalHours}h
            </p>
          </div>
        </div>

        {/* Earnings Breakdown */}
        <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">기본급</p>
            <p className="text-[11px] font-bold text-slate-100">
              {formatKRW(payroll.projected.totalBasePay)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">야간수당</p>
            <p className="text-[11px] font-bold text-purple-300">
              +{formatKRW(payroll.projected.totalNightPay)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">주휴수당</p>
            <p className="text-[11px] font-bold text-amber-300">
              +{formatKRW(payroll.projected.totalWeeklyHolidayPay)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">세금·보험</p>
            <p className="text-[11px] font-bold text-rose-300">
              -{formatKRW(payroll.projected.totalTax)}
            </p>
          </div>
        </div>

        {/* Detailed 2027 Tax & 4-Insurance Breakdown */}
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

        {/* Per-Workplace Breakdown */}
        {payroll.byWorkplace.some((b) => b.shiftCount > 0) && (
          <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
            {payroll.byWorkplace
              .filter((b) => b.shiftCount > 0)
              .map((b) => (
                <div key={b.workplace.id} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.workplace.color }} />
                    {b.workplace.name} ({b.totalNetHours}h)
                  </span>
                  <span className="font-semibold text-white">{formatKRW(b.netPay)}</span>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Recurring Fixed Schedule Rules */}
      <section className="rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Repeat className="h-4 w-4 text-indigo-400" /> 규칙적 고정 근무 ({recurringRules.length})
            </h3>
            <p className="text-[10px] text-slate-400">
              퇴사/종료일을 넣기 전까지 매달 자동으로 월급과 일정에 반영됩니다.
            </p>
          </div>
          <button
            onClick={() => openNewShiftModal('recurring')}
            disabled={workplaces.length === 0}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> 근무 추가
          </button>
        </div>

        {recurringRules.length === 0 ? (
          <p className="rounded-xl bg-slate-950/60 py-3 text-center text-xs text-slate-500">
            등록된 고정 근무 규칙이 없습니다. [근무 추가]에서 규칙적/단발성을 선택해 등록하세요.
          </p>
        ) : (
          <div className="space-y-2">
            {recurringRules.map((rule) => {
              const wp = wpMap.get(rule.workplaceId);
              if (!wp) return null;
              return (
                <div
                  key={rule.id}
                  className={`rounded-xl border p-3 transition ${
                    rule.active
                      ? 'border-slate-800 bg-slate-950/70'
                      : 'border-slate-800/60 bg-slate-950/30 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: wp.color }} />
                        <span className="text-xs font-bold text-white">{wp.name}</span>
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                          매주 {rule.weekdays.map((d) => WEEKDAYS[d]).join('·')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">
                        {rule.startTime} ~ {rule.endTime} (휴게 {rule.breakMinutes}분)
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        시작 {rule.effectiveFrom} ·{' '}
                        {rule.effectiveUntil
                          ? `종료 ${rule.effectiveUntil}`
                          : wp.endedAt
                          ? `퇴사일 ${wp.endedAt}`
                          : '재직 중 (매달 자동 적용)'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onUpdateRecurringRule(rule.id, { active: !rule.active })}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          rule.active
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {rule.active ? '적용중' : '중지됨'}
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm('이 고정 근무 규칙을 삭제할까요?')) {
                            onDeleteRecurringRule(rule.id);
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Calendar */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <CalendarIcon className="h-4 w-4 text-indigo-400" /> {viewMonth}월 근무 캘린더
          </h3>
          <button
            onClick={() => openNewShiftModal('single', selectedDateKey)}
            disabled={workplaces.length === 0}
            className="text-xs font-semibold text-indigo-400 hover:underline disabled:opacity-40"
          >
            + 단발성 대타/추가
          </button>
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
                {dayShifts.length > 0 && (
                  <div className="mt-0.5 flex gap-0.5">
                    {dayShifts.slice(0, 3).map((s) => (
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
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Date Shifts */}
        <div className="mt-4 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-300">
              {selectedDateKey} 근무 ({selectedDayShifts.length}건)
            </span>
          </div>

          {selectedDayShifts.length === 0 ? (
            <p className="rounded-xl bg-slate-950/50 py-3 text-center text-xs text-slate-500">
              선택한 날짜에 예정된 근무가 없습니다.
            </p>
          ) : (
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
          )}
        </div>
      </section>

      {/* Workplaces Management */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Briefcase className="h-4 w-4 text-amber-400" /> 내 알바처 ({workplaces.length})
          </h3>
          <button
            onClick={() => openWpModal()}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> 알바처 추가
          </button>
        </div>

        {workplaces.length === 0 ? (
          <p className="rounded-xl bg-slate-950/60 py-4 text-center text-xs text-slate-400">
            먼저 알바처(시급·5인 이상/미만·세금/보험)를 등록해 주세요.
          </p>
        ) : (
          <div className="space-y-2">
            {workplaces.map((wp) => (
              <div
                key={wp.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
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
                      주휴수당 자동
                    </span>
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-rose-300">
                      {wp.taxType === 'none'
                        ? '미공제'
                        : wp.taxType === 'freelancer_3_3'
                        ? '3.3% 소득세'
                        : '4대보험 (2027)'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openWpModal(wp)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`"${wp.name}" 알바처와 모든 근무/규칙을 삭제할까요?`)) {
                        onDeleteWorkplace(wp.id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal: Add Shift (Step 1: Choose Recurring vs Single!) */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveShiftOrRule}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">알바 근무 추가</h3>
              <button type="button" onClick={() => setShowShiftModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Step 1: Recurring vs Single */}
            <div>
              <label className="text-xs font-semibold text-amber-300">1. 근무 형태를 먼저 선택하세요</label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShiftMode('recurring')}
                  className={`rounded-2xl border p-3 text-left transition ${
                    shiftMode === 'recurring'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1">
                    <Repeat className="h-3.5 w-3.5" /> 규칙적 (고정 근무)
                  </p>
                  <p className="mt-0.5 text-[10px] opacity-80">퇴사 전까지 매달 자동 계산</p>
                </button>
                <button
                  type="button"
                  onClick={() => setShiftMode('single')}
                  className={`rounded-2xl border p-3 text-left transition ${
                    shiftMode === 'single'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5" /> 단발성 (하루/대타)
                  </p>
                  <p className="mt-0.5 text-[10px] opacity-80">특정 하루만 일회성 기록</p>
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400">알바처</label>
              <select
                value={shiftWpId}
                onChange={(e) => {
                  setShiftWpId(e.target.value);
                  const found = wpMap.get(e.target.value);
                  if (found) setShiftBreak(found.defaultBreakMinutes);
                }}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              >
                {workplaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatKRW(w.hourlyWage)}/h · {w.employeeScale === 'under5' ? '5인 미만' : '5인 이상'})
                  </option>
                ))}
              </select>
            </div>

            {shiftMode === 'recurring' ? (
              <>
                <div>
                  <label className="text-xs text-slate-400">매주 근무 요일 (복수 선택)</label>
                  <div className="mt-1.5 grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((w, idx) => (
                      <button
                        type="button"
                        key={w}
                        onClick={() => toggleRuleWeekday(idx)}
                        className={`rounded-xl py-2 text-xs font-bold border transition ${
                          ruleWeekdays.includes(idx)
                            ? 'border-indigo-400 bg-indigo-600 text-white'
                            : 'border-slate-800 bg-slate-950 text-slate-400'
                        }`}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-400">근무 시작일</label>
                    <input
                      type="date"
                      value={ruleFrom}
                      onChange={(e) => setRuleFrom(e.target.value)}
                      required
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">종료/퇴사일 (비우면 계속)</label>
                    <input
                      type="date"
                      value={ruleUntil}
                      onChange={(e) => setRuleUntil(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="text-xs text-slate-400">출근 날짜</label>
                <input
                  type="date"
                  value={shiftDate}
                  onChange={(e) => setShiftDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">출근 시각</label>
                <input
                  type="time"
                  value={shiftStartTime}
                  onChange={(e) => setShiftStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">퇴근 시각</label>
                <input
                  type="time"
                  value={shiftEndTime}
                  onChange={(e) => setShiftEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            {isOvernightSelection && (
              <div className="rounded-xl bg-purple-500/15 border border-purple-500/30 px-3 py-2 text-xs text-purple-200 flex items-center gap-1.5">
                <Moon className="h-3.5 w-3.5" /> 자정 넘김(익일 퇴근) 야간 근무로 자동 계산됩니다.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">무급 휴게시간 (분)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={shiftBreak}
                  onChange={(e) => setShiftBreak(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              {shiftMode === 'recurring' ? (
                <div>
                  <label className="text-xs text-slate-400">규칙 이름 (선택)</label>
                  <input
                    type="text"
                    value={ruleLabel}
                    onChange={(e) => setRuleLabel(e.target.value)}
                    placeholder="예: 야간 고정"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-xs text-slate-400">근무 상태</label>
                  <select
                    value={shiftStatus}
                    onChange={(e) => setShiftStatus(e.target.value as ShiftStatus)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="scheduled">예정</option>
                    <option value="completed">완료</option>
                    <option value="absent">결근</option>
                  </select>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500 transition"
            >
              {shiftMode === 'recurring' ? '규칙적 근무 등록 (매달 자동 계산)' : '단발성 근무 저장'}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Add/Edit Workplace (5인 이상/미만, 야간수당, 주휴수당, 2027 4대보험/3.3%) */}
      {showWpModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveWp}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingWpId ? '알바처 설정 수정' : '새 알바처 등록'}
              </h3>
              <button type="button" onClick={() => setShowWpModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400">알바처 이름</label>
              <input
                type="text"
                required
                value={wpName}
                onChange={(e) => setWpName(e.target.value)}
                placeholder="예: CU 야간, 카페, 물류센터"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="text-xs text-slate-400">색상</label>
              <div className="mt-1.5 flex gap-2">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setWpColor(c)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
                      wpColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  >
                    {wpColor === c && <Check className="h-3.5 w-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">시급 (원)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={wpWage}
                  onChange={(e) => setWpWage(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">급여일 (매월 N일)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={wpPayDay}
                  onChange={(e) => setWpPayDay(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            {/* Business Scale -> Night Allowance */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
              <p className="text-xs font-bold text-amber-300">사업장 규모 · 수당 기준</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleScaleChange('over5')}
                  className={`rounded-xl border py-2 px-2 text-xs font-bold transition ${
                    wpScale === 'over5'
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  5인 이상 사업장
                  <span className="block text-[10px] font-normal opacity-80">야간·연장 1.5배 대상</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleScaleChange('under5')}
                  className={`rounded-xl border py-2 px-2 text-xs font-bold transition ${
                    wpScale === 'under5'
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-900 text-slate-400'
                  }`}
                >
                  5인 미만 사업장
                  <span className="block text-[10px] font-normal opacity-80">야간·연장 가산 없음</span>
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

            {/* Tax & 2027 4-Insurance Selection */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3 space-y-2.5">
              <p className="text-xs font-bold text-rose-300">세금 및 4대보험 공제 방식</p>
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
                    className={`rounded-xl border py-2 font-bold transition ${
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
                <div className="space-y-1.5 pt-1 text-[11px] text-slate-300">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>국민연금 (2027 근로자 5.0%)</span>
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
                    <span>건강보험 (3.595%) + 장기요양 (건보료의 13.9%)</span>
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
                    <span>고용보험 (2027 근로자 1.0%)</span>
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
                    <span>근로소득세 + 지방소득세 (월 106만↑ 간이세액)</span>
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

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">준비+이동(분)</label>
                <input
                  type="number"
                  min={10}
                  value={wpPrepMin}
                  onChange={(e) => setWpPrepMin(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">기본 휴게(분)</label>
                <input
                  type="number"
                  min={0}
                  value={wpDefaultBreak}
                  onChange={(e) => setWpDefaultBreak(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">퇴사/해고일</label>
                <input
                  type="date"
                  value={wpEndedAt}
                  onChange={(e) => setWpEndedAt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-[11px] text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500"
            >
              {editingWpId ? '알바처 수정 저장' : '알바처 등록'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
