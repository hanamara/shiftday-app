import { Capacitor, registerPlugin } from '@capacitor/core';
import type { WeightHistoryEntry } from '../types';

export interface HealthConnectStatus {
  isNative: boolean;
  available: boolean;
  needsUpdate: boolean;
  hasWeightPermission: boolean;
  allGranted: boolean;
  grantedCount: number;
  requiredCount: number;
  error?: string;
}

export interface BodyCompositionSnapshot {
  weightKg?: number;
  weightAtIso?: string;
  bodyFatPercent?: number;
  leanBodyMassKg?: number;
  bmrKcal?: number;
  heightCm?: number;
  sourceAppLabel?: string;
  history: WeightHistoryEntry[];
}

interface RawHealthResult {
  weightKg?: number;
  weightAtMs?: number;
  sourceApp?: string;
  bodyFatPercent?: number;
  bodyFatAtMs?: number;
  leanBodyMassKg?: number;
  leanAtMs?: number;
  bmrKcal?: number;
  bmrAtMs?: number;
  heightCm?: number;
  history?: Array<{ weightKg: number; measuredAtMs: number; sourceApp?: string }>;
}

interface HealthConnectPluginInterface {
  getStatus(): Promise<Omit<HealthConnectStatus, 'isNative'>>;
  requestPermissions(): Promise<{
    hasWeightPermission: boolean;
    allGranted: boolean;
    grantedCount: number;
    requiredCount: number;
  }>;
  readLatestBodyComposition(options: { days?: number }): Promise<RawHealthResult>;
  openHealthConnectSettings(): Promise<void>;
  openSamsungHealthApp(): Promise<void>;
}

const HealthConnect = registerPlugin<HealthConnectPluginInterface>('HealthConnect');

export function isHealthConnectNativeAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function formatHealthSourcePackage(pkg?: string): string {
  if (!pkg) return '헬스 커넥트';
  const lower = pkg.toLowerCase();
  if (lower.includes('shealth') || lower.includes('samsung')) return '삼성 헬스 (앳플리 연동)';
  if (lower.includes('atflee')) return '앳플리 앱';
  if (lower.includes('fitdays') || lower.includes('icomon')) return 'Fitdays (앳플리)';
  if (lower.includes('google.android.apps.fitness')) return 'Google 피트니스';
  return pkg;
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  if (!isHealthConnectNativeAvailable()) {
    return {
      isNative: false,
      available: false,
      needsUpdate: false,
      hasWeightPermission: false,
      allGranted: false,
      grantedCount: 0,
      requiredCount: 5,
    };
  }
  try {
    const res = await HealthConnect.getStatus();
    return { isNative: true, ...res };
  } catch (err) {
    return {
      isNative: true,
      available: false,
      needsUpdate: false,
      hasWeightPermission: false,
      allGranted: false,
      grantedCount: 0,
      requiredCount: 5,
      error: err instanceof Error ? err.message : '상태 확인 실패',
    };
  }
}

export async function requestHealthConnectPermissions(): Promise<{
  hasWeightPermission: boolean;
  allGranted: boolean;
  grantedCount: number;
  requiredCount: number;
}> {
  if (!isHealthConnectNativeAvailable()) {
    return { hasWeightPermission: false, allGranted: false, grantedCount: 0, requiredCount: 5 };
  }
  return await HealthConnect.requestPermissions();
}

export function normalizeHealthSnapshot(raw: RawHealthResult): BodyCompositionSnapshot {
  const weightKg =
    typeof raw.weightKg === 'number' && raw.weightKg > 20 && raw.weightKg < 300
      ? Math.round(raw.weightKg * 10) / 10
      : undefined;

  const bodyFatPercent =
    typeof raw.bodyFatPercent === 'number' && raw.bodyFatPercent >= 3 && raw.bodyFatPercent <= 65
      ? Math.round(raw.bodyFatPercent * 10) / 10
      : undefined;

  let leanBodyMassKg =
    typeof raw.leanBodyMassKg === 'number' && raw.leanBodyMassKg > 15 && raw.leanBodyMassKg < 180
      ? Math.round(raw.leanBodyMassKg * 10) / 10
      : undefined;

  // Derive Lean Body Mass automatically when Samsung Health sends weight + body fat %
  if (leanBodyMassKg === undefined && weightKg !== undefined && bodyFatPercent !== undefined) {
    leanBodyMassKg = Math.round(weightKg * (1 - bodyFatPercent / 100) * 10) / 10;
  }

  const bmrKcal =
    typeof raw.bmrKcal === 'number' && raw.bmrKcal >= 800 && raw.bmrKcal <= 4500
      ? Math.round(raw.bmrKcal)
      : undefined;

  const heightCm =
    typeof raw.heightCm === 'number' && raw.heightCm >= 120 && raw.heightCm <= 230
      ? Math.round(raw.heightCm * 10) / 10
      : undefined;

  const history: WeightHistoryEntry[] = Array.isArray(raw.history)
    ? raw.history
        .filter((h) => typeof h.weightKg === 'number' && h.weightKg > 20 && h.measuredAtMs > 0)
        .slice(0, 30)
        .map((h) => ({
          weightKg: Math.round(h.weightKg * 10) / 10,
          measuredAt: new Date(h.measuredAtMs).toISOString(),
          sourceApp: formatHealthSourcePackage(h.sourceApp),
        }))
    : [];

  return {
    weightKg,
    weightAtIso: raw.weightAtMs && raw.weightAtMs > 0 ? new Date(raw.weightAtMs).toISOString() : undefined,
    bodyFatPercent,
    leanBodyMassKg,
    bmrKcal,
    heightCm,
    sourceAppLabel: formatHealthSourcePackage(raw.sourceApp),
    history,
  };
}

export async function readHealthConnectBodyComposition(days = 90): Promise<BodyCompositionSnapshot> {
  if (!isHealthConnectNativeAvailable()) {
    return { history: [] };
  }
  const raw = await HealthConnect.readLatestBodyComposition({ days });
  return normalizeHealthSnapshot(raw);
}

export async function openHealthConnectSettings(): Promise<void> {
  if (isHealthConnectNativeAvailable()) {
    await HealthConnect.openHealthConnectSettings();
  }
}

export async function openSamsungHealthApp(): Promise<void> {
  if (isHealthConnectNativeAvailable()) {
    await HealthConnect.openSamsungHealthApp();
  }
}
