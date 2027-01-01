import type { FoodItem } from '../types';

export interface AiNutritionResult {
  food: Omit<FoodItem, 'id' | 'source'>;
  note: string;
  modelUsed?: string;
}

// Fallback candidates strictly limited to flash-lite models (never uses user's flash/pro quota)
const FALLBACK_FLASH_LITE_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
];

let cachedFlashLiteModels: { keyHash: string; models: string[]; fetchedAt: number } | null = null;

/**
 * Filter & rank ONLY active flash-lite models from Gemini ListModels API.
 * Strictly excludes standard `flash` / `pro` / audio / tts / image / embedding models.
 */
export function selectActiveFlashLiteModels(
  rawModels: Array<{ name?: string; supportedGenerationMethods?: string[] }>
): string[] {
  const candidates = rawModels
    .filter((m) => {
      const name = String(m.name ?? '').replace(/^models\//, '');
      const methods = Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) return false;
      // STRICTLY flash-lite only!
      if (!/flash-lite/i.test(name)) return false;
      // Exclude retired 2.0 or specialized non-JSON models
      if (/^gemini-2\.0-/i.test(name)) return false;
      if (/tts|audio|image|embedding|live|robotics|computer/i.test(name)) return false;
      return true;
    })
    .map((m) => String(m.name ?? '').replace(/^models\//, ''));

  const scoreModel = (name: string): number => {
    if (name === 'gemini-flash-lite-latest') return 900;
    const verMatch = name.match(/gemini-(\d+)(?:\.(\d+))?-flash-lite/i);
    const major = verMatch ? parseInt(verMatch[1], 10) : 0;
    const minor = verMatch && verMatch[2] ? parseInt(verMatch[2], 10) : 0;
    const isStable = !/preview|exp|-\d{2}-\d{2}|-\d{3}$/i.test(name);
    return major * 100 + minor * 10 + (isStable ? 5 : 0);
  };

  return Array.from(new Set(candidates)).sort((a, b) => scoreModel(b) - scoreModel(a));
}

async function resolveFlashLiteModels(apiKey: string): Promise<string[]> {
  const keyHash = apiKey.slice(-8);
  const now = Date.now();
  if (
    cachedFlashLiteModels &&
    cachedFlashLiteModels.keyHash === keyHash &&
    now - cachedFlashLiteModels.fetchedAt < 10 * 60 * 1000 &&
    cachedFlashLiteModels.models.length > 0
  ) {
    return cachedFlashLiteModels.models;
  }

  try {
    const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
      apiKey
    )}&pageSize=100`;
    const res = await fetch(listUrl);
    if (res.ok) {
      const data = await res.json();
      const discovered = selectActiveFlashLiteModels(
        Array.isArray(data?.models) ? data.models : []
      );
      if (discovered.length > 0) {
        cachedFlashLiteModels = { keyHash, models: discovered, fetchedAt: now };
        return discovered;
      }
    }
  } catch {
    // Fall back to static list if ListModels is unreachable
  }

  return FALLBACK_FLASH_LITE_MODELS;
}

/**
 * 스마트폰 고화질 사진을 Canvas로 리사이즈(최대 1024px JPEG)하여 빠른 AI 전송용 Base64 생성
 */
export function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지 파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 디코딩에 실패했습니다.'));
      img.onload = () => {
        const maxDim = 1024;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 컨텍스트 생성 실패'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.8);
        const base64 = compressed.split(',')[1] ?? '';
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: compressed });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function parseJsonResponse(rawText: string): Record<string, unknown> {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = parseFloat(v.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

async function callGeminiJson(
  apiKey: string,
  parts: Array<Record<string, unknown>>
): Promise<{ obj: Record<string, unknown>; modelUsed: string }> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('설정 탭에서 무료 Google Gemini API 키를 먼저 입력해 주세요.');
  }

  const models = await resolveFlashLiteModels(key);
  let lastErr: Error | null = null;
  let primaryNon404Err: Error | null = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new Error(`API 키 인증 오류 (HTTP ${res.status}): 키가 올바른지 확인해 주세요.`);
        }
        if (res.status === 429) {
          const e = new Error(
            `[${model}] 무료 할당량(분당/일일 한도)을 잠시 초과했습니다. 잠시 후 다시 시도해 주세요.`
          );
          if (!primaryNon404Err) primaryNon404Err = e;
          throw e;
        }
        const err = new Error(`[${model}] HTTP ${res.status} ${errText.slice(0, 110)}`);
        if (res.status !== 404 && !primaryNon404Err) {
          primaryNon404Err = err;
        }
        throw err;
      }

      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text || typeof text !== 'string') {
        throw new Error('AI 응답에서 영양성분 JSON을 받지 못했습니다.');
      }
      return { obj: parseJsonResponse(text), modelUsed: model };
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      lastErr = e;
      // Stop immediately on invalid API key (400/401/403)
      if (e.message.includes('API 키 인증 오류')) {
        throw e;
      }
    }
  }

  throw primaryNon404Err ?? lastErr ?? new Error('사용 가능한 flash-lite 모델을 찾지 못했습니다.');
}

function mapAiPayload(
  obj: Record<string, unknown>,
  fallbackName: string,
  modelUsed: string
): AiNutritionResult {
  const name = String(obj.name || fallbackName || '분석된 식품').trim();
  const brand = obj.brand ? String(obj.brand).trim() : undefined;
  const servingSize = Math.max(1, Math.round(toNum(obj.servingSize, 100)));
  const servingUnit = String(obj.servingUnit || 'g (1회 제공량)').trim();

  return {
    food: {
      name,
      brand: brand || undefined,
      category: 'AI 분석',
      servingSize,
      servingUnit,
      calories: Math.max(0, Math.round(toNum(obj.calories, 0))),
      carbs: Math.max(0, Math.round(toNum(obj.carbs, 0) * 10) / 10),
      protein: Math.max(0, Math.round(toNum(obj.protein, 0) * 10) / 10),
      fat: Math.max(0, Math.round(toNum(obj.fat, 0) * 10) / 10),
      sugar: Math.max(0, Math.round(toNum(obj.sugar, 0) * 10) / 10),
      sodium: Math.max(0, Math.round(toNum(obj.sodium, 0))),
    },
    note: String(obj.note || '사진/제품명 기반으로 추출된 영양성분입니다. 필요 시 수정 후 저장하세요.'),
    modelUsed,
  };
}

/**
 * 영양성분표 사진 또는 제품/음식 사진을 분석해 칼로리 및 영양성분 JSON 추출
 */
export async function analyzeNutritionFromImage(
  base64: string,
  mimeType: string,
  geminiApiKey: string,
  productNameHint?: string
): Promise<AiNutritionResult> {
  const prompt = `너는 한국 식품 영양성분 분석 전문가다.
첨부된 사진(식품 영양성분표 또는 제품/음식 사진)을 정확히 읽고 1회 제공량(또는 총 내용량 1팩/1개) 기준 영양성분을 아래 JSON 형식으로만 반환해라.
${productNameHint ? `사용자 입력 제품명 힌트: "${productNameHint}"` : ''}
규칙:
- 영양성분표가 보이면 표의 숫자를 정확히 OCR해서 넣어라. 총 내용량 기준이면 총 내용량 1개 기준으로 기입해라.
- 일반 음식/제품 사진이면 한국 시판 제품 또는 1인분 표준 영양성분을 합리적으로 추정하고 note에 "추정치"라고 명시해라.
- JSON 키:
{
  "name": "제품명 또는 음식명 (한국어)",
  "brand": "브랜드명 (없으면 빈 문자열)",
  "servingSize": 숫자(예: 120),
  "servingUnit": "g (1팩)" 같은 단위 설명,
  "calories": kcal 숫자,
  "carbs": 탄수화물(g) 숫자,
  "protein": 단백질(g) 숫자,
  "fat": 지방(g) 숫자,
  "sugar": 당류(g) 숫자,
  "sodium": 나트륨(mg) 숫자,
  "note": "추출 근거 또는 한 줄 설명"
}`;

  const { obj, modelUsed } = await callGeminiJson(geminiApiKey, [
    { text: prompt },
    { inlineData: { mimeType, data: base64 } },
  ]);

  return mapAiPayload(obj, productNameHint || '사진 분석 식품', modelUsed);
}

/**
 * 사진 없이 제품명/메뉴명만으로 한국 시판 제품 또는 표준 1인분 영양성분 조회/추정
 */
export async function analyzeNutritionFromProductName(
  productName: string,
  geminiApiKey: string
): Promise<AiNutritionResult> {
  const trimmed = productName.trim();
  if (!trimmed) throw new Error('제품명 또는 음식 이름을 입력해 주세요.');

  const prompt = `너는 한국 시판 가공식품·편의점·프랜차이즈·한식 영양성분 데이터베이스 전문가다.
사용자가 입력한 제품/음식: "${trimmed}"
이 제품(또는 1인분 기준 메뉴)의 가장 대표적인 한국 공식 영양성분을 아래 JSON 형식으로만 반환해라.
{
  "name": "정확한 한국어 제품명/음식명",
  "brand": "제조사/브랜드명 (없으면 빈 문자열)",
  "servingSize": 숫자(예: 200),
  "servingUnit": "g (1개)" 또는 "ml (1병)",
  "calories": kcal 숫자,
  "carbs": 탄수화물(g) 숫자,
  "protein": 단백질(g) 숫자,
  "fat": 지방(g) 숫자,
  "sugar": 당류(g) 숫자,
  "sodium": 나트륨(mg) 숫자,
  "note": "기준 중량 및 출처/추정 안내 한 줄"
}`;

  const { obj, modelUsed } = await callGeminiJson(geminiApiKey, [{ text: prompt }]);
  return mapAiPayload(obj, trimmed, modelUsed);
}
