import React, { useMemo, useState } from 'react';
import { BellRing, HelpCircle, Sun, TimerReset, X, Zap } from 'lucide-react';
import type { Alarm, QuizProgress } from '../types';
import { pickWeightedQuestion, type ElectricalQuestion } from '../data/electricalQuiz';

interface AlarmRingingModalProps {
  alarm: Alarm;
  quizProgress: QuizProgress;
  onRecordQuizResult: (questionId: string, correct: boolean) => void;
  onDismissAndStartDay: () => void;
  onSnooze: () => void;
  onDismissOnly: () => void;
}

function generateMathQuestion(): ElectricalQuestion {
  const a = 12 + Math.floor(Math.random() * 38);
  const b = 7 + Math.floor(Math.random() * 29);
  const mult = Math.random() > 0.5 && a < 20 && b < 13;
  const ans = mult ? a * b : a + b;
  const qText = mult ? `${a} × ${b} = ?` : `${a} + ${b} = ?`;
  const correctIdx = Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3;
  const offsets = [-10, -3, 3, 10, -2, 2, 7];
  const choices = [0, 1, 2, 3].map((i) => {
    if (i === correctIdx) return String(ans);
    const wrong = ans + offsets[i];
    return String(wrong > 0 && wrong !== ans ? wrong : ans + i + 4);
  }) as [string, string, string, string];
  return {
    id: `math-${a}-${b}-${Date.now()}`,
    category: '빠른 암산',
    question: qText,
    choices,
    answerIndex: correctIdx,
    explanation: qText.replace('?', String(ans)),
  };
}

export const AlarmRingingModal: React.FC<AlarmRingingModalProps> = ({
  alarm,
  quizProgress,
  onRecordQuizResult,
  onDismissAndStartDay,
  onSnooze,
  onDismissOnly,
}) => {
  const hasMission = alarm.missionType === 'electrical_quiz' || alarm.missionType === 'math';
  const targetCount = Math.max(1, alarm.missionCount || 1);

  const [solvedCount, setSolvedCount] = useState(0);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [wrongIdx, setWrongIdx] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [question, setQuestion] = useState<ElectricalQuestion>(() =>
    alarm.missionType === 'math'
      ? generateMathQuestion()
      : pickWeightedQuestion(quizProgress.missedCounts, [])
  );

  const nextQuestion = (prevId: string, feedbackText: string | null) => {
    const nextSeen = [...seenIds, prevId];
    setSeenIds(nextSeen);
    setWrongIdx(null);
    setNotice(feedbackText);
    setQuestion(
      alarm.missionType === 'math'
        ? generateMathQuestion()
        : pickWeightedQuestion(quizProgress.missedCounts, nextSeen)
    );
  };

  const handleSelectChoice = (idx: number) => {
    if (idx === question.answerIndex) {
      if (alarm.missionType === 'electrical_quiz') {
        onRecordQuizResult(question.id, true);
      }
      const nextSolved = solvedCount + 1;
      if (nextSolved >= targetCount) {
        onDismissAndStartDay();
      } else {
        setSolvedCount(nextSolved);
        nextQuestion(question.id, `✅ 정답! ${question.explanation}`);
      }
    } else {
      if (alarm.missionType === 'electrical_quiz') {
        onRecordQuizResult(question.id, false);
      }
      setWrongIdx(idx);
      setNotice('❌ 오답입니다! 다시 선택하거나 [모름 · 다른 문제]를 누르세요.');
    }
  };

  const handleSkipUnknown = () => {
    if (alarm.missionType === 'electrical_quiz') {
      onRecordQuizResult(question.id, false);
    }
    const ansText = question.choices[question.answerIndex];
    nextQuestion(
      question.id,
      `💡 직전 정답: ${ansText} — ${question.explanation} (복습 가중치 저장됨)`
    );
  };

  const prefixes = useMemo(() => ['①', '②', '③', '④'], []);

  if (hasMission) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-md overflow-y-auto">
        <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 p-5 shadow-2xl space-y-4">
          <div className="text-center">
            <p className="text-xs font-bold text-amber-300 flex items-center justify-center gap-1">
              <Zap className="h-4 w-4" /> {alarm.time} · {alarm.label}
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-white">
              {alarm.missionType === 'math' ? '🔢 암산 기상 미션' : '⚡ 전기기사 실기 미션'} ({solvedCount} / {targetCount})
            </h2>
            <p className="text-[11px] text-slate-400">정답을 맞출 때까지 알람이 계속 울립니다!</p>
          </div>

          {notice && (
            <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/70 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
              {notice}
            </div>
          )}

          <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4">
            <span className="inline-block rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-bold text-indigo-300">
              {question.category}
            </span>
            <p className="mt-2 text-sm font-bold text-white leading-relaxed">{question.question}</p>
          </div>

          <div className="space-y-2">
            {question.choices.map((choice, idx) => (
              <button
                key={`${question.id}-${idx}`}
                onClick={() => handleSelectChoice(idx)}
                className={`w-full rounded-2xl border px-4 py-3 text-left text-xs font-semibold transition ${
                  wrongIdx === idx
                    ? 'border-rose-500 bg-rose-950/60 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-indigo-400 hover:bg-slate-800'
                }`}
              >
                <span className="mr-2 font-bold text-indigo-300">{prefixes[idx]}</span>
                {choice}
              </button>
            ))}
          </div>

          <button
            onClick={handleSkipUnknown}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-amber-500/30 bg-slate-800/90 py-3 text-xs font-bold text-amber-300 hover:bg-slate-700 transition"
          >
            <HelpCircle className="h-4 w-4" /> 모름 · 정답 확인하고 다른 문제 풀기
          </button>
        </div>
      </div>
    );
  }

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
