import React, { useState } from 'react';
import { BellRing, HelpCircle, Sun, TimerReset, Triangle, X } from 'lucide-react';
import type { Alarm } from '../types';
import {
  DIFFICULTY_LABEL,
  generateTrianglePuzzle,
  type TrianglePuzzle,
} from '../data/trianglePuzzle';
import { TrianglePuzzleSvg } from './TrianglePuzzleSvg';

interface AlarmRingingModalProps {
  alarm: Alarm;
  isTest?: boolean;
  onDismissAndStartDay: () => void;
  onSnooze: () => void;
  onDismissOnly: () => void;
}

interface MathPuzzle {
  question: string;
  answer: number;
  choices: [number, number, number, number];
}

function generateMathPuzzle(): MathPuzzle {
  const a = 13 + Math.floor(Math.random() * 35);
  const b = 8 + Math.floor(Math.random() * 28);
  const mult = Math.random() > 0.5 && a < 20 && b < 13;
  const answer = mult ? a * b : a + b;
  const question = mult ? `${a} × ${b} = ?` : `${a} + ${b} = ?`;
  const offs = [-4, -2, -1, 1, 2, 3, 5];
  const wrongs: number[] = [];
  for (const d of offs) {
    const v = answer + d;
    if (v > 0 && v !== answer && !wrongs.includes(v)) wrongs.push(v);
    if (wrongs.length === 3) break;
  }
  const choices = [answer, ...wrongs].sort(() => Math.random() - 0.5) as [
    number,
    number,
    number,
    number,
  ];
  return { question, answer, choices };
}

export const AlarmRingingModal: React.FC<AlarmRingingModalProps> = ({
  alarm,
  isTest = false,
  onDismissAndStartDay,
  onSnooze,
  onDismissOnly,
}) => {
  const isTriangle = alarm.missionType === 'triangle_count';
  const isMath = alarm.missionType === 'math';
  const targetCount = Math.max(1, alarm.missionCount || 1);
  const difficulty = alarm.missionDifficulty || 'medium';

  const [solvedCount, setSolvedCount] = useState(0);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [wrongChoice, setWrongChoice] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [triPuzzle, setTriPuzzle] = useState<TrianglePuzzle>(() =>
    generateTrianglePuzzle(difficulty, [])
  );
  const [mathPuzzle, setMathPuzzle] = useState<MathPuzzle>(() => generateMathPuzzle());

  const completeMission = () => {
    if (isTest) {
      onDismissOnly();
    } else {
      onDismissAndStartDay();
    }
  };

  const handleSelectNumber = (picked: number) => {
    const correctAns = isTriangle ? triPuzzle.answer : mathPuzzle.answer;
    if (picked === correctAns) {
      const nextSolved = solvedCount + 1;
      if (nextSolved >= targetCount) {
        completeMission();
      } else {
        setSolvedCount(nextSolved);
        setWrongChoice(null);
        setNotice(`✅ 정답 (${correctAns}개)! 다음 문제를 풀어주세요.`);
        if (isTriangle) {
          const nextSeen = [...seenIds, triPuzzle.id];
          setSeenIds(nextSeen);
          setTriPuzzle(generateTrianglePuzzle(difficulty, nextSeen));
        } else {
          setMathPuzzle(generateMathPuzzle());
        }
      }
    } else {
      setWrongChoice(picked);
      setNotice('❌ 오답입니다! 다시 세어보거나 [모름 · 다른 도형]을 눌러주세요.');
    }
  };

  const handleSkipUnknown = () => {
    setWrongChoice(null);
    if (isTriangle) {
      setNotice(`💡 직전 도형의 최대 삼각형은 총 ${triPuzzle.answer}개였습니다! 새 도형에 도전하세요.`);
      const nextSeen = [...seenIds, triPuzzle.id];
      setSeenIds(nextSeen);
      setTriPuzzle(generateTrianglePuzzle(difficulty, nextSeen));
    } else {
      setNotice(`💡 직전 정답은 ${mathPuzzle.answer}였습니다! 새 문제에 도전하세요.`);
      setMathPuzzle(generateMathPuzzle());
    }
  };

  if (isTriangle || isMath) {
    const choices = isTriangle ? triPuzzle.choices : mathPuzzle.choices;
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-3 sm:p-4 backdrop-blur-md overflow-y-auto">
        <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-md rounded-3xl border border-amber-500/40 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 p-4 sm:p-5 shadow-2xl space-y-3.5">
          <div className="text-center">
            <p className="text-xs font-bold text-amber-300 flex items-center justify-center gap-1">
              <Triangle className="h-4 w-4" /> {alarm.time} · {alarm.label}
              {isTest && (
                <span className="ml-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                  테스트 (기상 미반영)
                </span>
              )}
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-white">
              {isTriangle
                ? `🔺 최대 삼각형 개수 세기 (${solvedCount} / ${targetCount})`
                : `🔢 암산 미션 (${solvedCount} / ${targetCount})`}
            </h2>
            {isTriangle && (
              <p className="text-[11px] text-slate-400">
                난이도: {DIFFICULTY_LABEL[difficulty]} · 아래 도형에서 찾을 수 있는 삼각형의 총 개수는?
              </p>
            )}
          </div>

          {notice && (
            <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/70 px-3.5 py-2 text-xs text-amber-200 leading-relaxed">
              {notice}
            </div>
          )}

          {isTriangle ? (
            <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-3 text-center">
              <TrianglePuzzleSvg segments={triPuzzle.segments} />
              <p className="mt-1.5 text-[11px] text-slate-400">{triPuzzle.title}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-6 text-center">
              <p className="text-3xl font-extrabold font-mono text-amber-300">{mathPuzzle.question}</p>
            </div>
          )}

          {/* 2x2 Card Choices */}
          <div className="grid grid-cols-2 gap-2.5">
            {choices.map((num, idx) => (
              <button
                key={`${idx}-${num}`}
                onClick={() => handleSelectNumber(num)}
                className={`rounded-2xl border py-4 text-center transition active:scale-[0.98] ${
                  wrongChoice === num
                    ? 'border-rose-500 bg-rose-950/70 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-white hover:border-amber-400 hover:bg-slate-800'
                }`}
              >
                <span className="text-2xl font-extrabold font-mono">{num}</span>
                <span className="ml-1 text-xs text-slate-400">{isTriangle ? '개' : ''}</span>
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleSkipUnknown}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl border border-amber-500/30 bg-slate-800/90 py-3 text-xs font-bold text-amber-300 hover:bg-slate-700"
            >
              <HelpCircle className="h-4 w-4" /> 모름 · 정답 보고 다른 도형
            </button>
            {isTest && (
              <button
                onClick={onDismissOnly}
                className="rounded-2xl border border-slate-700 px-3.5 py-3 text-xs text-slate-400 hover:text-white"
              >
                닫기
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-md">
      <div className="w-full max-w-[calc(100vw-2rem)] sm:max-w-sm rounded-3xl border border-amber-500/40 bg-gradient-to-b from-indigo-950 via-slate-900 to-slate-950 p-5 sm:p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 animate-bounce">
          <BellRing className="h-10 w-10" />
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-amber-300">
          {isTest ? 'TEST ALARM (기상 미반영)' : 'ALARM RINGING'}
        </p>
        <p className="mt-1 text-5xl font-extrabold font-mono text-white">{alarm.time}</p>
        <p className="mt-2 text-base font-bold text-slate-200">{alarm.label}</p>

        <div className="mt-6 space-y-2.5">
          {!isTest && (
            <button
              onClick={onDismissAndStartDay}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-4 text-sm font-extrabold text-slate-950 shadow-lg hover:brightness-110 transition"
            >
              <Sun className="h-5 w-5" /> 알람 끄고 오늘 하루(T₀) 시작!
            </button>
          )}

          {!isTest && (
            <button
              onClick={onSnooze}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-400/40 bg-indigo-500/20 py-3 text-sm font-bold text-indigo-200 hover:bg-indigo-500/30 transition"
            >
              <TimerReset className="h-4 w-4" /> {alarm.snoozeMinutes}분 뒤 다시 울림 (스누즈)
            </button>
          )}

          <button
            onClick={onDismissOnly}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-800 py-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" /> {isTest ? '테스트 알람 끄기' : '알람만 끄기'}
          </button>
        </div>
      </div>
    </div>
  );
};
