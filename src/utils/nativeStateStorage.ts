import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeStateLoadResult {
  exists: boolean;
  stateJson: string;
  updatedAtMs: number;
  byteLength: number;
  usedBackup: boolean;
}

export interface NativeStorageInfo {
  isNative: boolean;
  exists: boolean;
  hasBackup: boolean;
  updatedAtMs: number;
  byteLength: number;
}

interface AppStateStoragePluginInterface {
  saveState(options: { stateJson: string; updatedAtMs: number }): Promise<{
    saved: boolean;
    updatedAtMs: number;
    byteLength: number;
  }>;
  loadState(): Promise<NativeStateLoadResult>;
  getStorageInfo(): Promise<Omit<NativeStorageInfo, 'isNative'>>;
}

const AppStateStorage = registerPlugin<AppStateStoragePluginInterface>('AppStateStorage');

export function isNativeStateStorageAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function saveNativeAppState(stateJson: string, updatedAtMs: number): Promise<boolean> {
  if (!isNativeStateStorageAvailable()) return false;
  try {
    const res = await AppStateStorage.saveState({ stateJson, updatedAtMs });
    return Boolean(res?.saved);
  } catch (err) {
    console.warn('[AppStateStorage] saveState failed:', err);
    return false;
  }
}

export async function loadNativeAppState(): Promise<NativeStateLoadResult | null> {
  if (!isNativeStateStorageAvailable()) return null;
  try {
    return await AppStateStorage.loadState();
  } catch (err) {
    console.warn('[AppStateStorage] loadState failed:', err);
    return null;
  }
}

export async function getNativeStorageInfo(): Promise<NativeStorageInfo> {
  if (!isNativeStateStorageAvailable()) {
    return {
      isNative: false,
      exists: false,
      hasBackup: false,
      updatedAtMs: 0,
      byteLength: 0,
    };
  }
  try {
    const info = await AppStateStorage.getStorageInfo();
    return { isNative: true, ...info };
  } catch {
    return {
      isNative: true,
      exists: false,
      hasBackup: false,
      updatedAtMs: 0,
      byteLength: 0,
    };
  }
}
