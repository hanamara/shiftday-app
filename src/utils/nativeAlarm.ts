import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Alarm } from '../types';

export interface NativeAlarmPermissionStatus {
  isNative: boolean;
  androidSdk: number;
  notificationsGranted: boolean;
  exactAlarmGranted: boolean;
  ignoringBatteryOptimizations: boolean;
  fullScreenIntentGranted: boolean;
}

export interface PendingWakeUpResult {
  wakeUpAtMs: number; // 0 if none
  alarmId?: string;
}

interface ShiftAlarmPluginInterface {
  syncAlarms(options: { alarmsJson: string }): Promise<{ scheduledCount: number }>;
  consumePendingWakeUp(): Promise<PendingWakeUpResult>;
  getPermissionStatus(): Promise<Omit<NativeAlarmPermissionStatus, 'isNative'>>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  openFullScreenIntentSettings(): Promise<void>;
  scheduleTestAlarm(options: { delaySeconds: number; label: string; forceVolume: boolean }): Promise<void>;
}

const ShiftAlarm = registerPlugin<ShiftAlarmPluginInterface>('ShiftAlarm');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function syncNativeAlarms(alarms: Alarm[]): Promise<number> {
  if (!isAndroidNative()) return 0;
  try {
    const res = await ShiftAlarm.syncAlarms({ alarmsJson: JSON.stringify(alarms) });
    return res?.scheduledCount ?? 0;
  } catch (err) {
    console.warn('[ShiftAlarm] syncAlarms failed:', err);
    return 0;
  }
}

export async function consumeNativePendingWakeUp(): Promise<PendingWakeUpResult | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await ShiftAlarm.consumePendingWakeUp();
    if (res && res.wakeUpAtMs > 0) return res;
    return null;
  } catch {
    return null;
  }
}

export async function getNativeAlarmPermissions(): Promise<NativeAlarmPermissionStatus> {
  if (!isAndroidNative()) {
    return {
      isNative: false,
      androidSdk: 0,
      notificationsGranted: true,
      exactAlarmGranted: true,
      ignoringBatteryOptimizations: true,
      fullScreenIntentGranted: true,
    };
  }
  try {
    const status = await ShiftAlarm.getPermissionStatus();
    return { isNative: true, ...status };
  } catch {
    return {
      isNative: true,
      androidSdk: 0,
      notificationsGranted: false,
      exactAlarmGranted: false,
      ignoringBatteryOptimizations: false,
      fullScreenIntentGranted: false,
    };
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!isAndroidNative()) return true;
  try {
    const res = await ShiftAlarm.requestNotificationPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openNativeExactAlarmSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ShiftAlarm.openExactAlarmSettings();
}

export async function openNativeBatterySettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ShiftAlarm.openBatteryOptimizationSettings();
}

export async function openNativeFullScreenSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ShiftAlarm.openFullScreenIntentSettings();
}

export async function scheduleNativeTestAlarm(delaySeconds = 5, label = '무음/잠금화면 알람 테스트'): Promise<void> {
  if (!isAndroidNative()) return;
  await ShiftAlarm.scheduleTestAlarm({ delaySeconds, label, forceVolume: true });
}
