import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Moon,
  Plus,
  Trash2,
  Wallet,
  X,
  Edit2,
} from 'lucide-react';
import type { ShiftStatus, TaxType, WorkShift, Workplace } from '../types';
import { calculateMonthlyPayroll, calculateShiftPay, formatKRW } from '../utils/payroll';
import { formatTime, toLocalDateKey } from '../utils/rhythm';

interface WorkViewProps {
  now: Date;
  workplaces: Workplace[];
  shifts: WorkShift[];
  onAddWorkplace: (wp: Omit<Workplace, 'id'>) => void;
  onUpdateWorkplace: (id: string, patch: Partial<Workplace>) => void;
  onDeleteWorkplace: (id: string) => void;
  onAddShift: (shift: Omit<WorkShift, 'id'>) => void;
  onUpdateShift: (id: string, patch: Partial<WorkShift>) => void;
  onDeleteShift: (id: string) => void;
}

const PRESET_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#8b5cf6'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export const WorkView: React.FC<WorkViewProps> = ({
  now,
  workplaces,
  shifts,
  onAddWorkplace,
  onUpdateWorkplace,
  onDeleteWorkplace,
  onAddShift,
  onUpdateShift,
  onDeleteShift,
}) => {
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth() + 1); // 1-12
  const [selectedDateKey, setSelectedDateKey] = useState<string>(toLocalDateKey(now));

  const [showShiftModal, setShowShiftModal] = useState(false);
  const [showWpModal, setShowWpModal] = useState(false);
  const [editingWpId, setEditingWpId] = useState<string | null>(null);

  // Shift Form State
  const [shiftWpId, setShiftWpId] = useState(workplaces[0]?.id ?? '');
  const [shiftDate, setShiftDate] = useState(toLocalDateKey(now));
  const [shiftStartTime, setShiftStartTime] = useState('22:00');
  const [shiftEndTime, setShiftEndTime] = useState('06:00');
  const [shiftBreak, setShiftBreak] = useState(60);
  const [shiftStatus, setShiftStatus] = useState<ShiftStatus>('scheduled');
  const [shiftMemo, setShiftMemo] = useState('');

  // Workplace Form State
  const [wpName, setWpName] = useState('');
  const [wpColor, setWpColor] = useState(PRESET_COLORS[0]);
  const [wpWage, setWpWage] = useState(10320);
  const [wpNight, setWpNight] = useState(true);
  const [wpHoliday, setWpHoliday] = useState(true);
  const [wpOvertime, setWpOvertime] = useState(false);
  const [wpTaxType, setWpTaxType] = useState<TaxType>('none');
  const [wpCustomTaxRate, setWpCustomTaxRate] = useState(9.4);
  const [wpPayDay, setWpPayDay] = useState(10);
  const [wpPrepMin, setWpPrepMin] = useState(50);
  const [wpDefaultBreak, setWpDefaultBreak] = useState(30);

  const wpMap = useMemo(() => new Map(workplaces.map((w) => [w.id, w])), [workplaces]);

  const payroll = useMemo(
    () => calculateMonthlyPayroll(shifts, workplaces, viewYear, viewMonth, now),
    [shifts, workplaces, viewYear, viewMonth, now]
  );

  // Shifts indexed by start date key
  const shiftsByDate = useMemo(() => {
    const map = new Map<string, WorkShift[]>();
    for (const s of shifts) {
      const key = toLocalDateKey(new Date(s.startAt));
      const arr = map.get(key) ?? [];
      arr.push(s);
      map.set(key, arr);
    }
    return map;
  }, [shifts]);

  const monthShifts = useMemo(
    () =>
      shifts
        .filter((s) => {
          const d = new Date(s.startAt);
          return d.getFullYear() === viewYear && d.getMonth() + 1 === viewMonth;
        })
        .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
    [shifts, viewYear, viewMonth]
  );

  const selectedDayShifts = shiftsByDate.get(selectedDateKey) ?? [];

  // Calendar Grid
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

  const openNewShiftModal = (dateKey?: string) => {
    const firstWp = workplaces[0];
    setShiftWpId(firstWp?.id ?? '');
    setShiftDate(dateKey || selectedDateKey);
    setShiftStartTime('22:00');
    setShiftEndTime('06:00');
    setShiftBreak(firstWp?.defaultBreakMinutes ?? 30);
    setShiftStatus('scheduled');
    setShiftMemo('');
    setShowShiftModal(true);
  };

  const isOvernightSelection = useMemo(() => {
    const [sh, sm] = shiftStartTime.split(':').map(Number);
    const [eh, em] = shiftEndTime.split(':').map(Number);
    return eh * 60 + em <= sh * 60 + sm;
  }, [shiftStartTime, shiftEndTime]);

  const handleSaveShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftWpId || !shiftDate) return;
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
      setWpNight(wp.hasNightAllowance);
      setWpHoliday(wp.hasWeeklyHolidayPay);
      setWpOvertime(wp.hasOvertimeAllowance);
      setWpTaxType(wp.taxType);
      setWpCustomTaxRate(wp.customTaxRate ?? 9.4);
      setWpPayDay(wp.payDay);
      setWpPrepMin(wp.prepMinutes);
      setWpDefaultBreak(wp.defaultBreakMinutes);
    } else {
      setEditingWpId(null);
      setWpName('');
      setWpColor(PRESET_COLORS[workplaces.length % PRESET_COLORS.length]);
      setWpWage(10320);
      setWpNight(true);
      setWpHoliday(true);
      setWpOvertime(false);
      setWpTaxType('none');
      setWpCustomTaxRate(9.4);
      setWpPayDay(10);
      setWpPrepMin(50);
      setWpDefaultBreak(30);
    }
    setShowWpModal(true);
  };

  const handleSaveWp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wpName.trim()) return;
    const payload: Omit<Workplace, 'id'> = {
      name: wpName.trim(),
      color: wpColor,
      hourlyWage: Math.max(0, Number(wpWage) || 0),
      hasNightAllowance: wpNight,
      hasWeeklyHolidayPay: wpHoliday,
      hasOvertimeAllowance: wpOvertime,
      taxType: wpTaxType,
      customTaxRate: wpTaxType === 'insurance_4' ? wpCustomTaxRate : undefined,
      payDay: Math.min(31, Math.max(1, Number(wpPayDay) || 10)),
      prepMinutes: Math.max(10, Number(wpPrepMin) || 50),
      defaultBreakMinutes: Math.max(0, Number(wpDefaultBreak) || 0),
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
    onUpdateShift(shift.id, { status: next });
  };

  const statusBadge = (status: ShiftStatus) => {
    if (status === 'completed') {
      return { text: '완료', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
    }
    if (status === 'absent') {
      return { text: '결근', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/30' };
    }
    return { text: '예정', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' };
  };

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
            {viewYear}년 {viewMonth}월 알바 월급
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
            <p className="text-[11px] text-slate-400">예정 포함 예상 실수령</p>
            <p className="mt-1 text-xl font-extrabold text-indigo-300">
              {formatKRW(payroll.projected.netPay)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              총 {payroll.projected.shiftCount}회 · {payroll.projected.totalHours}시간
            </p>
          </div>
          <div className="rounded-2xl bg-slate-950/60 border border-slate-800 p-3.5">
            <p className="text-[11px] text-slate-400">현재까지 확정 수입</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-300">
              {formatKRW(payroll.confirmed.netPay)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              완료 {payroll.confirmed.shiftCount}회 · {payroll.confirmed.totalHours}시간
            </p>
          </div>
        </div>

        {/* Breakdown Pills */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">야간수당</p>
            <p className="text-xs font-bold text-purple-300">
              +{formatKRW(payroll.projected.totalNightPay)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">주휴수당</p>
            <p className="text-xs font-bold text-amber-300">
              +{formatKRW(payroll.projected.totalWeeklyHolidayPay)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/50 py-2 px-1">
            <p className="text-[10px] text-slate-400">세금/공제</p>
            <p className="text-xs font-bold text-rose-300">
              -{formatKRW(payroll.projected.totalTax)}
            </p>
          </div>
        </div>

        {/* Per-Workplace Breakdown */}
        {payroll.byWorkplace.some((b) => b.shiftCount > 0) && (
          <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
            {payroll.byWorkplace
              .filter((b) => b.shiftCount > 0)
              .map((b) => (
                <div key={b.workplace.id} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: b.workplace.color }}
                    />
                    {b.workplace.name} ({b.totalNetHours}h)
                  </span>
                  <span className="font-semibold text-white">{formatKRW(b.netPay)}</span>
                </div>
              ))}
          </div>
        )}
      </section>

      {/* Calendar */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <CalendarIcon className="h-4 w-4 text-indigo-400" /> 근무 캘린더
          </h3>
          <button
            onClick={() => openNewShiftModal(selectedDateKey)}
            disabled={workplaces.length === 0}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40 transition"
          >
            <Plus className="h-3.5 w-3.5" /> 근무 추가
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
            {workplaces.length > 0 && (
              <button
                onClick={() => openNewShiftModal(selectedDateKey)}
                className="text-[11px] font-medium text-indigo-400 hover:underline"
              >
                + 이날 근무 등록
              </button>
            )}
          </div>

          {selectedDayShifts.length === 0 ? (
            <p className="rounded-xl bg-slate-950/50 py-3 text-center text-xs text-slate-500">
              선택한 날짜에 등록된 알바 일정이 없습니다.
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
                  <div
                    key={shift.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: wp.color }}
                          />
                          <span className="text-xs font-bold text-white">{wp.name}</span>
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
                        {shift.memo && (
                          <p className="mt-0.5 text-[11px] text-slate-400">{shift.memo}</p>
                        )}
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
                        title="클릭하여 상태 변경 (예정 → 완료 → 결근)"
                      >
                        상태: {badge.text} (탭 변경)
                      </button>
                      <button
                        onClick={() => onDeleteShift(shift.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
            먼저 알바처를 등록하면 근무 일정과 월급을 자동으로 계산할 수 있어요.
          </p>
        ) : (
          <div className="space-y-2">
            {workplaces.map((wp) => (
              <div
                key={wp.id}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: wp.color }} />
                    <span className="text-xs font-bold text-white">{wp.name}</span>
                    <span className="text-xs font-semibold text-indigo-300">
                      시급 {formatKRW(wp.hourlyWage)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                    {wp.hasNightAllowance && (
                      <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-purple-300">
                        야간 1.5x
                      </span>
                    )}
                    {wp.hasWeeklyHolidayPay && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                        주휴수당
                      </span>
                    )}
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                      {wp.taxType === 'none'
                        ? '미공제'
                        : wp.taxType === 'freelancer_3_3'
                        ? '3.3% 공제'
                        : `4대보험 ${wp.customTaxRate ?? 9.4}%`}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                      준비 {wp.prepMinutes}분 · 급여일 {wp.payDay}일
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
            ))}
          </div>
        )}
      </section>

      {/* This Month Full Shift List */}
      {monthShifts.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
          <h3 className="text-xs font-bold text-slate-300 mb-2 flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-emerald-400" /> {viewMonth}월 전체 근무 내역 ({monthShifts.length}건)
          </h3>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
            {monthShifts.map((s) => {
              const wp = wpMap.get(s.workplaceId);
              if (!wp) return null;
              const detail = calculateShiftPay(s, wp);
              const d = new Date(s.startAt);
              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedDateKey(toLocalDateKey(d))}
                  className="flex items-center justify-between rounded-xl bg-slate-950/60 px-3 py-2 text-xs cursor-pointer hover:bg-slate-800/70 transition"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-400">
                      {d.getMonth() + 1}/{d.getDate()}({WEEKDAYS[d.getDay()]})
                    </span>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: wp.color }} />
                    <span className="text-slate-200 font-medium">{wp.name}</span>
                    <span className="text-[11px] text-slate-400">
                      {formatTime(s.startAt)}~{formatTime(s.endAt)}
                    </span>
                  </div>
                  <span className={s.status === 'absent' ? 'text-rose-400 line-through' : 'font-semibold text-emerald-300'}>
                    {formatKRW(detail.totalShiftPay)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal: Add Shift */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveShift}
            className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">알바 근무 추가</h3>
              <button type="button" onClick={() => setShowShiftModal(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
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
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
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
                value={shiftDate}
                onChange={(e) => setShiftDate(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">출근 시각</label>
                <input
                  type="time"
                  value={shiftStartTime}
                  onChange={(e) => setShiftStartTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">퇴근 시각</label>
                <input
                  type="time"
                  value={shiftEndTime}
                  onChange={(e) => setShiftEndTime(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>

            {isOvernightSelection && (
              <div className="rounded-xl bg-purple-500/15 border border-purple-500/30 px-3 py-2 text-xs text-purple-200 flex items-center gap-1.5">
                <Moon className="h-3.5 w-3.5" /> 자정을 넘기는 익일 퇴근(야간 근무)으로 자동 처리됩니다.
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
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">근무 상태</label>
                <select
                  value={shiftStatus}
                  onChange={(e) => setShiftStatus(e.target.value as ShiftStatus)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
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
                value={shiftMemo}
                onChange={(e) => setShiftMemo(e.target.value)}
                placeholder="예: 대타, 마감 청소"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500 transition"
            >
              근무 저장하기
            </button>
          </form>
        </div>
      )}

      {/* Modal: Add/Edit Workplace */}
      {showWpModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveWp}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {editingWpId ? '알바처 수정' : '새 알바처 등록'}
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
                placeholder="예: 야간 편의점, 쿠팡 물류, 카페"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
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
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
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
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">월급날 (매월 N일)</label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={wpPayDay}
                  onChange={(e) => setWpPayDay(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">출근 준비+이동 (분)</label>
                <input
                  type="number"
                  min={10}
                  step={5}
                  value={wpPrepMin}
                  onChange={(e) => setWpPrepMin(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">기본 휴게시간 (분)</label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={wpDefaultBreak}
                  onChange={(e) => setWpDefaultBreak(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-slate-950/70 p-3 border border-slate-800">
              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                <span>야간수당 적용 (22:00~06:00 +0.5배)</span>
                <input
                  type="checkbox"
                  checked={wpNight}
                  onChange={(e) => setWpNight(e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                <span>주휴수당 적용 (주 15시간 이상 개근)</span>
                <input
                  type="checkbox"
                  checked={wpHoliday}
                  onChange={(e) => setWpHoliday(e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                <span>연장수당 적용 (일 8시간 초과 +0.5배)</span>
                <input
                  type="checkbox"
                  checked={wpOvertime}
                  onChange={(e) => setWpOvertime(e.target.checked)}
                  className="h-4 w-4 accent-indigo-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">세금 / 공제 방식</label>
                <select
                  value={wpTaxType}
                  onChange={(e) => setWpTaxType(e.target.value as TaxType)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                >
                  <option value="none">미공제 (0%)</option>
                  <option value="freelancer_3_3">프리랜서 (3.3%)</option>
                  <option value="insurance_4">4대보험 (약 9.4%)</option>
                </select>
              </div>
              {wpTaxType === 'insurance_4' && (
                <div>
                  <label className="text-xs text-slate-400">공제율 (%)</label>
                  <input
                    type="number"
                    step={0.1}
                    value={wpCustomTaxRate}
                    onChange={(e) => setWpCustomTaxRate(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-500 transition"
            >
              {editingWpId ? '수정 저장' : '알바처 등록'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
