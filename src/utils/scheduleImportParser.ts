import type { EventCategory } from '../types';

export interface ParsedImportedEvent {
  title: string;
  startAt: string; // ISO
  endAt?: string; // ISO
  category: EventCategory;
  priority: 'high' | 'normal';
  prepMinutes: number;
  memo?: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  일: 0,
  월: 1,
  화: 2,
  수: 3,
  목: 4,
  금: 5,
  토: 6,
};

function inferCategory(text: string): EventCategory {
  if (/시험|실기|필기|공부|과제|강의|수업|전기기사/.test(text)) return 'study';
  if (/약속|만남|식사|술|친구|데이트|모임/.test(text)) return 'appointment';
  if (/병원|치과|면접|마감|제출|결제|중요|알바|출근|근무/.test(text)) return 'important';
  return 'important';
}

function parseTimePart(line: string): { hour: number; minute: number; endHour?: number; endMinute?: number } {
  // Match range like 14:00~16:00 or 22:00-06:00 or 오후 3시~5시
  const hhmmRange = line.match(/(\d{1,2})\s*:\s*(\d{2})\s*[~\-]\s*(\d{1,2})\s*:\s*(\d{2})/);
  if (hhmmRange) {
    return {
      hour: Math.min(23, Number(hhmmRange[1])),
      minute: Math.min(59, Number(hhmmRange[2])),
      endHour: Math.min(23, Number(hhmmRange[3])),
      endMinute: Math.min(59, Number(hhmmRange[4])),
    };
  }

  // Match single HH:mm
  const hhmm = line.match(/(오전|오후|저녁|밤|새벽)?\s*(\d{1,2})\s*:\s*(\d{2})/);
  if (hhmm) {
    let h = Number(hhmm[2]);
    const m = Number(hhmm[3]);
    const meridiem = hhmm[1];
    if ((meridiem === '오후' || meridiem === '저녁' || meridiem === '밤') && h < 12) h += 12;
    if ((meridiem === '오전' || meridiem === '새벽') && h === 12) h = 0;
    return { hour: Math.min(23, h), minute: Math.min(59, m) };
  }

  // Match Korean "오후 3시 30분" / "밤 10시" / "15시"
  const krTime = line.match(/(오전|오후|저녁|밤|새벽|낮)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|(\s*반))?/);
  if (krTime) {
    let h = Number(krTime[2]);
    const m = krTime[3] ? Number(krTime[3]) : krTime[4] ? 30 : 0;
    const meridiem = krTime[1];
    if ((meridiem === '오후' || meridiem === '저녁' || meridiem === '밤') && h < 12) h += 12;
    if (meridiem === '낮' && h < 12 && h !== 12) h += 12;
    if ((meridiem === '오전' || meridiem === '새벽') && h === 12) h = 0;
    return { hour: Math.min(23, h), minute: Math.min(59, m) };
  }

  return { hour: 12, minute: 0 };
}

function parseDatePart(line: string, now: Date): Date {
  // 1) YYYY-MM-DD or YYYY.MM.DD or YYYY/MM/DD
  const full = line.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (full) {
    return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]));
  }

  // 2) M월 D일 or M/D
  const mdKr = line.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (mdKr) {
    const m = Number(mdKr[1]) - 1;
    const d = Number(mdKr[2]);
    let year = now.getFullYear();
    const candidate = new Date(year, m, d);
    if (candidate.getTime() < now.getTime() - 30 * 86_400_000) year += 1;
    return new Date(year, m, d);
  }
  const mdSlash = line.match(/(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/);
  if (mdSlash) {
    const m = Number(mdSlash[1]) - 1;
    const d = Number(mdSlash[2]);
    return new Date(now.getFullYear(), m, d);
  }

  // 3) Relative keywords: 오늘, 내일, 모레, 글피
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/글피/.test(line)) {
    base.setDate(base.getDate() + 3);
    return base;
  }
  if (/모레/.test(line)) {
    base.setDate(base.getDate() + 2);
    return base;
  }
  if (/내일/.test(line)) {
    base.setDate(base.getDate() + 1);
    return base;
  }
  if (/오늘/.test(line)) {
    return base;
  }

  // 4) Next weekday: (다음주 )?(월|화|수|목|금|토|일)요일
  const wd = line.match(/(다음\s*주\s*)?([일월화수목금토])요일/);
  if (wd) {
    const targetDay = WEEKDAY_MAP[wd[2]];
    let diff = (targetDay - base.getDay() + 7) % 7;
    if (wd[1]) {
      diff = diff === 0 ? 7 : diff + 7;
    } else if (diff === 0) {
      diff = 7;
    }
    base.setDate(base.getDate() + diff);
    return base;
  }

  return base;
}

function cleanTitle(line: string): string {
  return line
    .replace(/^[-*•\d.)\]]+\s*/, '')
    .replace(/\d{4}[-./]\d{1,2}[-./]\d{1,2}/g, '')
    .replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, '')
    .replace(/(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/g, '')
    .replace(/(다음\s*주\s*)?[일월화수목금토]요일/g, '')
    .replace(/오늘|내일|모레|글피/g, '')
    .replace(/\d{1,2}\s*:\s*\d{2}\s*[~\-]\s*\d{1,2}\s*:\s*\d{2}/g, '')
    .replace(/(오전|오후|저녁|밤|새벽|낮)?\s*\d{1,2}\s*:\s*\d{2}/g, '')
    .replace(/(오전|오후|저녁|밤|새벽|낮)?\s*\d{1,2}\s*시(\s*\d{1,2}\s*분|\s*반)?/g, '')
    .replace(/\(?\s*[일월화수목금토]\s*\)?/g, '')
    .replace(/^[,\s:/\-~]+|[,\s:/\-~]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Gemini 채팅 공유 텍스트 / 자연어 텍스트 / shiftday:// 딥링크에서
 * 1차 무료 코딩 파서로 중요 일정을 자동 추출합니다 (API 키 소모 0!).
 */
export function parseSharedScheduleText(
  rawText: string,
  now: Date = new Date()
): ParsedImportedEvent[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // 1) Deep link format: shiftday://add-event?title=...&start=2027-01-05T15:00&prep=30&memo=...
  const deepLinkMatch = trimmed.match(/shiftday:\/\/add-event\?[^\s]+/i);
  if (deepLinkMatch) {
    try {
      const url = new URL(deepLinkMatch[0]);
      const title = url.searchParams.get('title') || '중요 일정';
      const startParam = url.searchParams.get('start');
      const endParam = url.searchParams.get('end');
      const prep = Number(url.searchParams.get('prep') || '30');
      const memo = url.searchParams.get('memo') || undefined;
      const startDate = startParam ? new Date(startParam) : now;
      const endDate = endParam ? new Date(endParam) : undefined;
      if (!Number.isNaN(startDate.getTime())) {
        return [
          {
            title,
            startAt: startDate.toISOString(),
            endAt: endDate && !Number.isNaN(endDate.getTime()) ? endDate.toISOString() : undefined,
            category: inferCategory(title),
            priority: 'high',
            prepMinutes: Number.isFinite(prep) ? Math.max(0, prep) : 30,
            memo,
          },
        ];
      }
    } catch {
      // fall through to text parsing
    }
  }

  // 2) Structured JSON block if Gemini outputted JSON
  const jsonBlock = trimmed.match(/\[[\s\S]*\{[\s\S]*"title"[\s\S]*\}[\s\S]*\]/);
  if (jsonBlock) {
    try {
      const arr = JSON.parse(jsonBlock[0]) as Array<Record<string, unknown>>;
      const mapped: ParsedImportedEvent[] = [];
      for (const item of arr) {
        const title = String(item.title || '').trim();
        const startRaw = String(item.startAt || item.start || '');
        const d = new Date(startRaw);
        if (title && !Number.isNaN(d.getTime())) {
          const endD = item.endAt || item.end ? new Date(String(item.endAt || item.end)) : undefined;
          mapped.push({
            title,
            startAt: d.toISOString(),
            endAt: endD && !Number.isNaN(endD.getTime()) ? endD.toISOString() : undefined,
            category: inferCategory(title),
            priority: 'high',
            prepMinutes: Number(item.prepMinutes ?? 30) || 30,
            memo: item.memo ? String(item.memo) : undefined,
          });
        }
      }
      if (mapped.length > 0) return mapped;
    } catch {
      // fall through to natural Korean line parser
    }
  }

  // 3) Korean natural language line-by-line parser
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const results: ParsedImportedEvent[] = [];
  for (const line of lines) {
    const hasDateOrTime =
      /(\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}\s*월\s*\d{1,2}\s*일|오늘|내일|모레|글피|[일월화수목금토]요일|\d{1,2}\s*:\s*\d{2}|\d{1,2}\s*시)/.test(
        line
      );
    if (!hasDateOrTime && lines.length > 1) continue;

    const baseDate = parseDatePart(line, now);
    const time = parseTimePart(line);
    const start = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      time.hour,
      time.minute,
      0,
      0
    );

    let end: Date | undefined;
    if (time.endHour !== undefined && time.endMinute !== undefined) {
      const overnight = time.endHour * 60 + time.endMinute <= time.hour * 60 + time.minute;
      end = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate() + (overnight ? 1 : 0),
        time.endHour,
        time.endMinute,
        0,
        0
      );
    }

    const title = cleanTitle(line) || line.slice(0, 30);
    results.push({
      title,
      startAt: start.toISOString(),
      endAt: end?.toISOString(),
      category: inferCategory(line),
      priority: 'high',
      prepMinutes: /알바|출근|병원|면접|시험/.test(line) ? 50 : 30,
      memo: 'Gemini/텍스트에서 자동 가져옴',
    });
  }

  return results;
}

export const GEMINI_PROMPT_TEMPLATE = `내가 말하는 일정을 아래 ShiftDay 링크 형식 또는 한 줄 요약으로 정리해 줘.
형식 예시:
- 2027-01-05 15:00 치과 예약
- 내일 오후 7시 30분 친구 저녁 약속
정리한 뒤 공유 버튼으로 ShiftDay에 바로 보낼게!`;
