import { Capacitor, registerPlugin } from '@capacitor/core';
import type { FoodItem } from '../types';
import { searchAllFoodSources } from './foodApi';

interface NutritionOcrPluginInterface {
  recognizeKoreanText(options: { base64: string }): Promise<{ text: string }>;
}

const NutritionOcr = registerPlugin<NutritionOcrPluginInterface>('NutritionOcr');

export interface ParsedNutritionLabel {
  food: Omit<FoodItem, 'id' | 'source'>;
  matchedFields: number;
  rawText: string;
  summary: string;
}

export function isOfflineOcrAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function runOfflineKoreanOcr(base64: string): Promise<string> {
  if (!isOfflineOcrAvailable()) {
    throw new Error('온디바이스 무료 OCR은 안드로이드 앱에서 동작합니다.');
  }
  const res = await NutritionOcr.recognizeKoreanText({ base64 });
  return res?.text ?? '';
}

function parseFirstNumber(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const cleaned = m[1].replace(/,/g, '').replace(/[oO]/g, '0');
      const n = parseFloat(cleaned);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

/**
 * 한국 식품 영양성분표 OCR 텍스트에서 코딩(정규식)으로 1차 칼로리·영양성분 자동 추출 (API 소모 0!)
 */
export function parseKoreanNutritionLabel(
  rawText: string,
  productNameHint?: string
): ParsedNutritionLabel {
  // Normalize common OCR typos
  const normalized = rawText
    .replace(/\r/g, '\n')
    .replace(/kca[1lI]/gi, 'kcal')
    .replace(/칼로리/g, 'kcal')
    .replace(/(\d)\s*[.,]\s*(\d)/g, '$1.$2')
    .replace(/9\s*(?=\n|$)/g, 'g'); // rare OCR g->9 at line end kept conservative

  const flat = normalized.replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ');

  const servingSize =
    parseFirstNumber(flat, [
      /총\s*내용량\s*[:\-]?\s*([0-9.,]+)\s*(?:g|ml|mL|그램)/i,
      /1회\s*제공량[^0-9]{0,10}([0-9.,]+)\s*(?:g|ml|mL)/i,
      /내용량\s*[:\-]?\s*([0-9.,]+)\s*(?:g|ml|mL)/i,
      /([0-9.,]+)\s*(?:g|ml)\s*당/i,
    ]) ?? 100;

  const isMl = /총\s*내용량[^0-9]{0,10}[0-9.,]+\s*ml/i.test(flat) || /[0-9.,]+\s*ml\s*당/i.test(flat);

  const calories = parseFirstNumber(flat, [
    /(?:열량|에너지)\s*[:\-]?\s*([0-9.,]+)\s*kcal/i,
    /([0-9.,]+)\s*kcal/i,
    /(?:열량|에너지)\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  const carbs = parseFirstNumber(flat, [
    /탄수화물\s*[:\-]?\s*([0-9.,]+)\s*g/i,
    /탄수화물\s*[:\-]?\s*([0-9.,]+)/i,
    /carbohydrate[s]?\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  const sugar = parseFirstNumber(flat, [
    /당\s*류\s*[:\-]?\s*([0-9.,]+)\s*g/i,
    /당\s*류\s*[:\-]?\s*([0-9.,]+)/i,
    /sugar[s]?\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  const protein = parseFirstNumber(flat, [
    /단백질\s*[:\-]?\s*([0-9.,]+)\s*g/i,
    /단백질\s*[:\-]?\s*([0-9.,]+)/i,
    /protein\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  const fat = parseFirstNumber(flat, [
    /(?<!포화|트랜스)지방\s*[:\-]?\s*([0-9.,]+)\s*g/i,
    /(?<!포화|트랜스)지방\s*[:\-]?\s*([0-9.,]+)/i,
    /total\s*fat\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  const sodium = parseFirstNumber(flat, [
    /나트륨\s*[:\-]?\s*([0-9.,]+)\s*mg/i,
    /나트륨\s*[:\-]?\s*([0-9.,]+)/i,
    /sodium\s*[:\-]?\s*([0-9.,]+)/i,
  ]);

  let matchedFields = 0;
  if (calories !== null) matchedFields++;
  if (carbs !== null) matchedFields++;
  if (protein !== null) matchedFields++;
  if (fat !== null) matchedFields++;
  if (sugar !== null) matchedFields++;
  if (sodium !== null) matchedFields++;

  // If calories missing but macros parsed, compute via Atwater (4/4/9)
  const inferredKcal =
    calories !== null
      ? Math.round(calories)
      : carbs !== null || protein !== null || fat !== null
      ? Math.round((carbs ?? 0) * 4 + (protein ?? 0) * 4 + (fat ?? 0) * 9)
      : 0;

  const food: Omit<FoodItem, 'id' | 'source'> = {
    name: productNameHint?.trim() || '영양성분표 스캔 제품',
    servingSize: Math.round(servingSize),
    servingUnit: isMl ? 'ml (1개)' : 'g (1개)',
    calories: inferredKcal,
    carbs: Math.round((carbs ?? 0) * 10) / 10,
    protein: Math.round((protein ?? 0) * 10) / 10,
    fat: Math.round((fat ?? 0) * 10) / 10,
    sugar: Math.round((sugar ?? 0) * 10) / 10,
    sodium: Math.round(sodium ?? 0),
  };

  const summary =
    matchedFields >= 3
      ? `1차 무료 온디바이스 OCR로 ${matchedFields}개 영양 항목을 자동 추출했습니다! 틀린 숫자만 고치거나, 마음에 안 들면 아래 [Gemini flash-lite 재분석]을 누르세요.`
      : matchedFields > 0
      ? `1차 무료 OCR에서 일부(${matchedFields}개) 항목만 읽혔습니다. 직접 수정하거나 [Gemini flash-lite 재분석]을 사용해 보세요.`
      : '영양성분표 글자를 자동 추출하지 못했습니다. 직접 입력하거나 [Gemini flash-lite 재분석]을 눌러보세요.';

  return { food, matchedFields, rawText, summary };
}

/**
 * 1차 제품명 무료 조회 (Gemini 소모 0! 내장 DB + 내 제품 + 식약처 API + OpenFoodFacts)
 */
export async function searchFirstPassByProductName(
  productName: string,
  customFoods: FoodItem[],
  mfdsApiKey: string
): Promise<{ best: FoodItem | null; candidates: FoodItem[]; summary: string }> {
  const res = await searchAllFoodSources(productName, {
    customFoods,
    mfdsApiKey,
    includeOnline: true,
  });

  if (res.items.length === 0) {
    return {
      best: null,
      candidates: [],
      summary:
        '무료 DB(내장/식약처/OpenFoodFacts)에서 일치하는 제품을 찾지 못했습니다. 직접 입력하거나 [Gemini flash-lite 재분석]을 눌러보세요.',
    };
  }

  return {
    best: res.items[0],
    candidates: res.items.slice(0, 6),
    summary: `1차 무료 DB에서 "${res.items[0].name}" 등 ${res.items.length}건을 찾았습니다! (Gemini 키 소모 0) 마음에 안 들면 아래 후보 선택 · 직접 수정 · flash-lite 재분석이 가능합니다.`,
  };
}
