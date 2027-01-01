import { Capacitor, registerPlugin } from '@capacitor/core';
import type { EventCategory, PersonalEvent } from '../types';

export interface DeviceCalendarInfo {
  id: string;
  displayName: string;
  accountName: string;
  accountType: string;
  colorHex: string;
  isPrimary: boolean;
  visible: boolean;
  isGoogle: boolean;
  isRecommended: boolean;
}

export interface RawCalendarEvent {
  externalId: string;
  eventId: string;
  calendarId: string;
  calendarName: string;
  title: string;
  startMs: number;
  endMs: number;
  allDay: boolean;
  description: string;
  location: string;
}

interface CalendarSyncPluginInterface {
  getPermissionStatus(): Promise<{ granted: boolean }>;
  requestCalendarPermission(): Promise<{ granted: boolean }>;
  listCalendars(): Promise<{ calendars: DeviceCalendarInfo[] }>;
  fetchEvents(options: {
    calendarIds: string[];
    startMs: number;
    endMs: number;
  }): Promise<{
    events: RawCalendarEvent[];
    syncedCalendarCount: number;
    rangeStartMs: number;
    rangeEndMs: number;
  }>;
  openGoogleCalendarApp(): Promise<void>;
}

const CalendarSync = registerPlugin<CalendarSyncPluginInterface>('CalendarSync');

export function isGoogleCalendarSyncAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getCalendarPermissionStatus(): Promise<boolean> {
  if (!isGoogleCalendarSyncAvailable()) return false;
  try {
    const res = await CalendarSync.getPermissionStatus();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function requestCalendarPermission(): Promise<boolean> {
  if (!isGoogleCalendarSyncAvailable()) return false;
  try {
    const res = await CalendarSync.requestCalendarPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function listDeviceCalendars(): Promise<DeviceCalendarInfo[]> {
  if (!isGoogleCalendarSyncAvailable()) return [];
  try {
    const res = await CalendarSync.listCalendars();
    return Array.isArray(res?.calendars) ? res.calendars : [];
  } catch {
    return [];
  }
}

export async function openGoogleCalendarApp(): Promise<void> {
  if (isGoogleCalendarSyncAvailable()) {
    await CalendarSync.openGoogleCalendarApp();
  } else {
    window.open('https://calendar.google.com', '_blank');
  }
}

function guessCategoryFromTitle(title: string): EventCategory {
  if (/시험|공부|강의|수업|과제|전기|자격증/.test(title)) return 'study';
  if (/약속|모임|식사|술|친구|데이트|생일/.test(title)) return 'appointment';
  return 'important';
}

/**
 * Android CalendarContract stores allDay event timestamps at UTC 00:00:00.
 * Convert UTC date components to local 09:00 so it appears on the exact intended calendar date.
 */
function normalizeCalendarStartIso(startMs: number, allDay: boolean): string {
  if (!allDay) {
    return new Date(startMs).toISOString();
  }
  const utc = new Date(startMs);
  const local = new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    9,
    0,
    0,
    0
  );
  return local.toISOString();
}

export function convertRawCalendarEvents(rawEvents: RawCalendarEvent[]): Array<Omit<PersonalEvent, 'id'>> {
  return rawEvents.map((ev) => {
    const memoParts: string[] = [];
    if (ev.location) memoParts.push(`장소: ${ev.location}`);
    if (ev.description) {
      const compact = ev.description.replace(/\s+/g, ' ').slice(0, 80);
      memoParts.push(compact);
    }
    if (ev.allDay) memoParts.push('종일 일정');

    return {
      title: ev.title,
      startAt: normalizeCalendarStartIso(ev.startMs, ev.allDay),
      endAt: !ev.allDay && ev.endMs > ev.startMs ? new Date(ev.endMs).toISOString() : undefined,
      category: guessCategoryFromTitle(ev.title),
      priority: 'high',
      prepMinutes: ev.allDay ? 0 : 30,
      memo: memoParts.length > 0 ? memoParts.join(' · ') : `${ev.calendarName} 자동 연동`,
      completed: false,
      externalSource: 'google_calendar',
      externalId: ev.externalId,
      calendarName: ev.calendarName,
    };
  });
}

export async function fetchGoogleCalendarEvents(
  selectedCalendarIds: string[],
  now: Date = new Date()
): Promise<{
  events: Array<Omit<PersonalEvent, 'id'>>;
  rangeStartMs: number;
  rangeEndMs: number;
  syncedCalendarCount: number;
}> {
  const startMs = now.getTime() - 7 * 24 * 3600 * 1000;
  const endMs = now.getTime() + 90 * 24 * 3600 * 1000;

  if (!isGoogleCalendarSyncAvailable()) {
    return { events: [], rangeStartMs: startMs, rangeEndMs: endMs, syncedCalendarCount: 0 };
  }

  const res = await CalendarSync.fetchEvents({
    calendarIds: selectedCalendarIds,
    startMs,
    endMs,
  });

  return {
    events: convertRawCalendarEvents(res.events ?? []),
    rangeStartMs: res.rangeStartMs ?? startMs,
    rangeEndMs: res.rangeEndMs ?? endMs,
    syncedCalendarCount: res.syncedCalendarCount ?? 0,
  };
}
