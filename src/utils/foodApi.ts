import type { FoodItem } from '../types';
import { BUILTIN_KOREAN_FOODS } from '../data/koreanFoods';

export interface FoodSearchResult {
  items: FoodItem[];
  sourcesUsed: Array<'builtin' | 'custom' | 'openfoodfacts' | 'mfds'>;
  warnings: string[];
}

function toNum(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^0-9.-]/g, '');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * 로컬 내장 한국 음식(160+종) + 사용자 커스텀 + 삼성 헬스 기록 음식 + 영구 캐시 즉시 검색 (API 소모 0!)
 */
export function searchLocalFoods(
  query: string,
  customFoods: FoodItem[],
  extraOfflineFoods: FoodItem[] = []
): FoodItem[] {
  const q = query.trim().toLowerCase();
  const rawPool = [...customFoods, ...extraOfflineFoods, ...BUILTIN_KOREAN_FOODS];
  const seen = new Set<string>();
  const pool: FoodItem[] = [];
  for (const item of rawPool) {
    const k = `${item.name.toLowerCase()}-${item.calories}`;
    if (!seen.has(k)) {
      seen.add(k);
      pool.push(item);
    }
  }
  if (!q) return pool.slice(0, 24);

  return pool.filter((item) => {
    const haystack = `${item.name} ${item.brand ?? ''} ${item.category ?? ''} ${item.barcode ?? ''}`.toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Open Food Facts 무료 오픈 API (API 키 불필요, CORS 지원)
 * - 숫자 8~14자리 입력 시 바코드 정확 조회
 * - 일반 텍스트 입력 시 상품명 검색
 */
export async function searchOpenFoodFacts(query: string, signal?: AbortSignal): Promise<FoodItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const isBarcode = /^\d{8,14}$/.test(trimmed);

  if (isBarcode) {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(trimmed)}.json`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`OpenFoodFacts HTTP ${res.status}`);
    const data = await res.json();
    if (data?.status !== 1 || !data.product) return [];
    const mapped = mapOffProduct(data.product, trimmed);
    return mapped ? [mapped] : [];
  }

  // Search Korean / global database on Open Food Facts
  const params = new URLSearchParams({
    search_terms: trimmed,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '12',
    fields: 'code,product_name,product_name_ko,brands,serving_size,serving_quantity,nutriments',
  });

  const url = `https://world.openfoodfacts.org/cgi/search.pl?${params.toString()}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`OpenFoodFacts HTTP ${res.status}`);
  const data = await res.json();
  const products = Array.isArray(data?.products) ? data.products : [];

  return products
    .map((p: Record<string, unknown>) => mapOffProduct(p))
    .filter((item: FoodItem | null): item is FoodItem => item !== null);
}

function mapOffProduct(p: Record<string, unknown>, fallbackBarcode?: string): FoodItem | null {
  const name = String(p.product_name_ko || p.product_name || '').trim();
  if (!name) return null;

  const nutriments = (p.nutriments ?? {}) as Record<string, unknown>;
  const servingQty = toNum(p.serving_quantity);

  // Prefer per-serving values if available, else 100g
  const hasServingKcal = nutriments['energy-kcal_serving'] !== undefined;
  const kcal = hasServingKcal
    ? toNum(nutriments['energy-kcal_serving'])
    : toNum(nutriments['energy-kcal_100g'] ?? nutriments['energy-kcal']);

  if (kcal <= 0) return null;

  const carbs = hasServingKcal
    ? toNum(nutriments.carbohydrates_serving)
    : toNum(nutriments.carbohydrates_100g);
  const protein = hasServingKcal
    ? toNum(nutriments.proteins_serving)
    : toNum(nutriments.proteins_100g);
  const fat = hasServingKcal
    ? toNum(nutriments.fat_serving)
    : toNum(nutriments.fat_100g);

  const code = String(p.code || fallbackBarcode || Math.random().toString(36).slice(2));

  return {
    id: `off-${code}`,
    name,
    brand: p.brands ? String(p.brands).split(',')[0].trim() : undefined,
    servingSize: hasServingKcal && servingQty > 0 ? Math.round(servingQty) : 100,
    servingUnit: hasServingKcal && p.serving_size ? String(p.serving_size) : 'g (100g 기준)',
    calories: Math.round(kcal),
    carbs: Math.round(carbs * 10) / 10,
    protein: Math.round(protein * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    source: 'openfoodfacts',
    barcode: String(p.code || fallbackBarcode || ''),
  };
}

/**
 * 공공데이터포털 — 식품의약품안전처 식품영양성분 DB API (무료 키 연동)
 * 개발 서버에서는 Vite 프록시(/api/mfds)를 통해 CORS를 우회하며,
 * 프로덕션에서는 직접 호출 또는 배포 프록시로 연결합니다.
 */
export async function searchMfdsFoods(
  query: string,
  serviceKey: string,
  signal?: AbortSignal
): Promise<FoodItem[]> {
  const trimmed = query.trim();
  const key = serviceKey.trim();
  if (!trimmed || !key) return [];

  // Handle both already-encoded and raw service keys cleanly
  const encodedKey = key.includes('%') ? key : encodeURIComponent(key);
  const endpointPath = `/1471000/FoodNtrCpntDbInfo02/getFoodNtrCpntDbInq02?serviceKey=${encodedKey}&type=json&numOfRows=15&pageNo=1&FOOD_NM_KR=${encodeURIComponent(trimmed)}`;

  const urlsToTry = import.meta.env.DEV
    ? [`/api/mfds${endpointPath}`, `https://apis.data.go.kr${endpointPath}`]
    : [`https://apis.data.go.kr${endpointPath}`];

  let lastError: Error | null = null;

  for (const url of urlsToTry) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`식약처 API HTTP ${res.status}`);
      const json = await res.json();

      const bodyItems =
        json?.body?.items ??
        json?.response?.body?.items?.item ??
        json?.response?.body?.items ??
        [];

      const list: Array<Record<string, unknown>> = Array.isArray(bodyItems)
        ? bodyItems
        : bodyItems
        ? [bodyItems]
        : [];

      return list
        .map((row, idx): FoodItem | null => {
          const name = String(row.FOOD_NM_KR || row.DESC_KOR || '').trim();
          if (!name) return null;

          // FoodNtrCpntDbInfo02 fields: AMT_NUM1(kcal), AMT_NUM3(protein), AMT_NUM4(fat), AMT_NUM6(carbs), AMT_NUM13(sodium)
          const kcal = toNum(row.AMT_NUM1 ?? row.NUTR_CONT1);
          const protein = toNum(row.AMT_NUM3 ?? row.NUTR_CONT3);
          const fat = toNum(row.AMT_NUM4 ?? row.NUTR_CONT4);
          const carbs = toNum(row.AMT_NUM6 ?? row.NUTR_CONT2);
          const sodium = toNum(row.AMT_NUM13 ?? row.NUTR_CONT6);
          const servingRaw = String(row.SERVING_SIZE || row.Z10500 || '100g');
          const servingNum = toNum(servingRaw) || 100;

          return {
            id: `mfds-${String(row.FOOD_CD || idx)}`,
            name,
            brand: row.MAKER_NM ? String(row.MAKER_NM) : row.ANIMAL_PLANT ? String(row.ANIMAL_PLANT) : undefined,
            category: row.FOOD_CAT1_NM ? String(row.FOOD_CAT1_NM) : '식약처 DB',
            servingSize: servingNum,
            servingUnit: servingRaw.includes('g') || servingRaw.includes('m') ? servingRaw : `${servingNum}g`,
            calories: Math.round(kcal),
            carbs: Math.round(carbs * 10) / 10,
            protein: Math.round(protein * 10) / 10,
            fat: Math.round(fat * 10) / 10,
            sodium: sodium > 0 ? Math.round(sodium) : undefined,
            source: 'mfds',
          };
        })
        .filter((x): x is FoodItem => x !== null && x.calories >= 0);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError ?? new Error('식약처 API 조회 실패');
}

/**
 * 통합 음식 검색 (로컬 한국 음식 DB + 무료 API 동시 조회)
 */
export async function searchAllFoodSources(
  query: string,
  options: {
    customFoods: FoodItem[];
    extraOfflineFoods?: FoodItem[];
    mfdsApiKey: string;
    includeOnline: boolean;
    signal?: AbortSignal;
  }
): Promise<FoodSearchResult> {
  const local = searchLocalFoods(query, options.customFoods, options.extraOfflineFoods ?? []);
  const sourcesUsed: FoodSearchResult['sourcesUsed'] = ['builtin'];
  if (options.customFoods.length > 0) sourcesUsed.push('custom');
  const warnings: string[] = [];

  if (!options.includeOnline || query.trim().length < 2) {
    return { items: local, sourcesUsed, warnings };
  }

  const onlinePromises: Array<Promise<{ source: 'mfds' | 'openfoodfacts'; items: FoodItem[] }>> = [];

  if (options.mfdsApiKey.trim()) {
    onlinePromises.push(
      searchMfdsFoods(query, options.mfdsApiKey, options.signal)
        .then((items) => ({ source: 'mfds' as const, items }))
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            warnings.push(`식약처 API 조회 실패 (${err instanceof Error ? err.message : '네트워크 오류'})`);
          }
          return { source: 'mfds' as const, items: [] };
        })
    );
  }

  onlinePromises.push(
    searchOpenFoodFacts(query, options.signal)
      .then((items) => ({ source: 'openfoodfacts' as const, items }))
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          warnings.push('Open Food Facts 무료 API 응답 지연/오류 — 내장 한국 음식 DB 결과를 표시합니다.');
        }
        return { source: 'openfoodfacts' as const, items: [] };
      })
  );

  const settled = await Promise.all(onlinePromises);
  const combined: FoodItem[] = [...local];
  const seen = new Set(local.map((i) => `${i.name.toLowerCase()}-${i.calories}`));

  // Prioritize MFDS first, then OpenFoodFacts
  for (const res of settled) {
    if (res.items.length > 0) {
      sourcesUsed.push(res.source);
    }
    for (const item of res.items) {
      const key = `${item.name.toLowerCase()}-${item.calories}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }
  }

  return { items: combined, sourcesUsed, warnings };
}
