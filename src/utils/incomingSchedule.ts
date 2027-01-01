import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface IncomingSchedulePayload {
  kind?: 'share_text' | 'deep_link' | 'calendar_insert';
  text?: string;
  title?: string;
  beginMs?: number;
  endMs?: number;
  memo?: string;
}

interface IncomingSchedulePluginInterface {
  consumePendingIntent(): Promise<IncomingSchedulePayload>;
  openGeminiApp(): Promise<void>;
  addListener(
    eventName: 'incomingSchedule',
    listenerFunc: (data: IncomingSchedulePayload) => void
  ): Promise<PluginListenerHandle>;
}

const IncomingSchedule = registerPlugin<IncomingSchedulePluginInterface>('IncomingSchedule');

export function isAndroidNativeApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function consumePendingIncomingSchedule(): Promise<IncomingSchedulePayload | null> {
  if (!isAndroidNativeApp()) return null;
  try {
    const res = await IncomingSchedule.consumePendingIntent();
    if (res && res.kind) return res;
    return null;
  } catch {
    return null;
  }
}

export async function listenIncomingSchedule(
  callback: (payload: IncomingSchedulePayload) => void
): Promise<(() => void) | null> {
  if (!isAndroidNativeApp()) return null;
  try {
    const handle = await IncomingSchedule.addListener('incomingSchedule', callback);
    return () => {
      void handle.remove();
    };
  } catch {
    return null;
  }
}

export async function launchGeminiApp(): Promise<void> {
  if (isAndroidNativeApp()) {
    await IncomingSchedule.openGeminiApp();
  } else {
    window.open('https://gemini.google.com', '_blank');
  }
}
