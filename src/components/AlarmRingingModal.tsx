import React from 'react';
import { BellRing, Sun, TimerReset, X } from 'lucide-react';
import type { Alarm } from '../types';

interface AlarmRingingModalProps {
  alarm: Alarm;
  onDismissAndStartDay: () => void;
  onSnooze: () => void;
  onDismissOnly: () => void;
}

export const AlarmRingingModal: React.FC<AlarmRingingModalProps> = ({
  alarm,
  onDismissAndStartDay,
  onSnooze,
  onDismissOnly,
}) => {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-6 backdrop-blur-md">
      <div className="w-full max-w-sm rounded-3xl border border-amber-500/40 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 animate-bounce">
          <BellRing className="h-10 w-10" />
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-amber-300">
          ALARM RINGING
        </p>
        <p className="mt-1 text-5xl font-extrabold font-mono text-white">{alarm.time}</p>
        <p className="mt-2 text-base font-bold text-slate-200">{alarm.label}</p>

        <div className="mt-6 space-y-2.5">
          <button
            onClick={onDismissAndStartDay}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-4 text-sm font-extrabold text-slate-950 shadow-lg hover:brightness-110 transition"
          >
            <Sun className="h-5 w-5" /> 알람 끄고 오늘 하루(T₀) 시작!
          </button>

          <button
            onClick={onSnooze}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-500/20 py-3 text-sm font-bold text-indigo-200 hover:bg-indigo-500/30 transition"
          >
            <TimerReset className="h-4 w-4" /> {alarm.snoozeMinutes}분 뒤 다시 울림 (스누즈)
          </button>

          <button
            onClick={onDismissOnly}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-xs font-medium text-slate-400 hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" /> 알람만 끄기
          </button>
        </div>
      </div>
    </div>
  );
};
