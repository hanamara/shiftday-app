import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface AppVersionInfo {
  versionCode: number;
  versionName: string;
}

export interface RemoteVersionInfo {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  notes?: string;
}

export interface UpdateCheckResult {
  isNative: boolean;
  current: AppVersionInfo;
  remote: RemoteVersionInfo | null;
  hasUpdate: boolean;
  error?: string;
}

interface AppUpdaterPluginInterface {
  getCurrentVersion(): Promise<AppVersionInfo>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<void>;
  downloadAndInstallApk(options: { apkUrl: string }): Promise<{
    started: boolean;
    needsPermission: boolean;
  }>;
  addListener(
    eventName: 'updateProgress',
    listenerFunc: (data: { percent: number; status: string }) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPluginInterface>('AppUpdater');

const VERSION_JSON_URL =
  'https://github.com/hanamara/shiftday-app/releases/download/latest/version.json';

export function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getInstalledAppVersion(): Promise<AppVersionInfo> {
  if (!isAndroidApp()) {
    return { versionCode: 0, versionName: 'Web' };
  }
  try {
    return await AppUpdater.getCurrentVersion();
  } catch {
    return { versionCode: 0, versionName: 'Unknown' };
  }
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const current = await getInstalledAppVersion();
  if (!isAndroidApp()) {
    return { isNative: false, current, remote: null, hasUpdate: false };
  }

  try {
    const res = await fetch(`${VERSION_JSON_URL}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        isNative: true,
        current,
        remote: null,
        hasUpdate: false,
        error: `버전 확인 응답 오류 (HTTP ${res.status})`,
      };
    }
    const remote = (await res.json()) as RemoteVersionInfo;
    const hasUpdate =
      typeof remote?.versionCode === 'number' &&
      remote.versionCode > current.versionCode &&
      Boolean(remote.apkUrl);

    return { isNative: true, current, remote, hasUpdate };
  } catch (err) {
    return {
      isNative: true,
      current,
      remote: null,
      hasUpdate: false,
      error: err instanceof Error ? err.message : '네트워크 오류',
    };
  }
}

export async function downloadAndInstallUpdate(
  apkUrl: string,
  onProgress: (percent: number, status: string) => void
): Promise<{ started: boolean; needsPermission: boolean }> {
  if (!isAndroidApp()) {
    window.open(apkUrl, '_blank');
    return { started: true, needsPermission: false };
  }

  let handle: PluginListenerHandle | null = null;
  try {
    handle = await AppUpdater.addListener('updateProgress', (data) => {
      onProgress(data.percent ?? 0, data.status ?? '다운로드 중...');
    });
    return await AppUpdater.downloadAndInstallApk({ apkUrl });
  } finally {
    if (handle) {
      await handle.remove();
    }
  }
}
