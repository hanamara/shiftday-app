import type { MissionDifficulty } from '../types';

export interface Point2D {
  x: number; // 0..100 normalized
  y: number; // 0..100 normalized
}

export interface Segment2D {
  a: Point2D;
  b: Point2D;
}

export interface TrianglePuzzle {
  id: string;
  difficulty: MissionDifficulty;
  title: string;
  segments: Segment2D[];
  answer: number;
  choices: [number, number, number, number];
}

const EPS = 1e-4;

function samePoint(p: Point2D, q: Point2D): boolean {
  return Math.hypot(p.x - q.x, p.y - q.y) < 0.05;
}

function lineIntersection(s1: Segment2D, s2: Segment2D): Point2D | null {
  const x1 = s1.a.x, y1 = s1.a.y, x2 = s1.b.x, y2 = s1.b.y;
  const x3 = s2.a.x, y3 = s2.a.y, x4 = s2.b.x, y4 = s2.b.y;
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-7) return null;

  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;

  if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) {
    return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
  }
  return null;
}

function pointOnSegment(p: Point2D, s: Segment2D): boolean {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return false;
  const cross = Math.abs((p.x - s.a.x) * dy - (p.y - s.a.y) * dx) / len;
  if (cross > 0.15) return false;
  const dot = (p.x - s.a.x) * dx + (p.y - s.a.y) * dy;
  return dot >= -0.2 && dot <= len * len + 0.2;
}

/**
 * 어떤 직선 세그먼트 집합이 주어지든 기하학적으로 모든 교차점을 찾아
 * 정확한 삼각형 총 개수를 수학적으로 계산합니다 (오차 0).
 */
export function countTrianglesExact(segments: Segment2D[]): number {
  // 1. Collect all unique vertices (endpoints + pairwise segment intersections)
  const vertices: Point2D[] = [];
  const addVertex = (p: Point2D) => {
    if (!vertices.some((v) => samePoint(v, p))) {
      vertices.push(p);
    }
  };

  for (const s of segments) {
    addVertex(s.a);
    addVertex(s.b);
  }
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      const inter = lineIntersection(segments[i], segments[j]);
      if (inter) addVertex(inter);
    }
  }

  const n = vertices.length;
  // 2. Build adjacency: two vertices are connected if both lie on the SAME straight segment
  const connected: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  for (const s of segments) {
    const onThis: number[] = [];
    for (let i = 0; i < n; i++) {
      if (pointOnSegment(vertices[i], s)) onThis.push(i);
    }
    for (let a = 0; a < onThis.length; a++) {
      for (let b = a + 1; b < onThis.length; b++) {
        connected[onThis[a]][onThis[b]] = true;
        connected[onThis[b]][onThis[a]] = true;
      }
    }
  }

  // 3. Count all non-collinear triples (i, j, k) with all 3 edges present
  let count = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!connected[i][j]) continue;
      for (let k = j + 1; k < n; k++) {
        if (!connected[i][k] || !connected[j][k]) continue;
        const p = vertices[i];
        const q = vertices[j];
        const r = vertices[k];
        const area2 = Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
        if (area2 > 1.0) {
          count++;
        }
      }
    }
  }
  return count;
}

function buildFanTriangle(rays: number, levels: number): Segment2D[] {
  const top: Point2D = { x: 50, y: 10 };
  const left: Point2D = { x: 10, y: 88 };
  const right: Point2D = { x: 90, y: 88 };
  const segs: Segment2D[] = [
    { a: top, b: left },
    { a: top, b: right },
    { a: left, b: right },
  ];

  // Rays from top to bottom edge
  for (let i = 1; i <= rays; i++) {
    const t = i / (rays + 1);
    segs.push({ a: top, b: { x: left.x + (right.x - left.x) * t, y: left.y } });
  }

  // Horizontal parallel levels
  for (let lv = 1; lv <= levels; lv++) {
    const t = lv / (levels + 1);
    const lx = top.x + (left.x - top.x) * t;
    const ly = top.y + (left.y - top.y) * t;
    const rx = top.x + (right.x - top.x) * t;
    segs.push({ a: { x: lx, y: ly }, b: { x: rx, y: ly } });
  }
  return segs;
}

function buildCrossedTriangle(leftRays: number, rightRays: number): Segment2D[] {
  const top: Point2D = { x: 50, y: 10 };
  const left: Point2D = { x: 10, y: 88 };
  const right: Point2D = { x: 90, y: 88 };
  const segs: Segment2D[] = [
    { a: top, b: left },
    { a: top, b: right },
    { a: left, b: right },
  ];

  for (let i = 1; i <= leftRays; i++) {
    const t = i / (leftRays + 1);
    segs.push({
      a: left,
      b: { x: top.x + (right.x - top.x) * t, y: top.y + (right.y - top.y) * t },
    });
  }
  for (let i = 1; i <= rightRays; i++) {
    const t = i / (rightRays + 1);
    segs.push({
      a: right,
      b: { x: top.x + (left.x - top.x) * t, y: top.y + (left.y - top.y) * t },
    });
  }
  return segs;
}

function buildDiagonalRect(cols: number, rows: number, withCenterMidline = false): Segment2D[] {
  const x0 = 12, x1 = 88, y0 = 18, y1 = 82;
  const segs: Segment2D[] = [];

  for (let r = 0; r <= rows; r++) {
    const y = y0 + ((y1 - y0) * r) / rows;
    segs.push({ a: { x: x0, y }, b: { x: x1, y } });
  }
  for (let c = 0; c <= cols; c++) {
    const x = x0 + ((x1 - x0) * c) / cols;
    segs.push({ a: { x, y: y0 }, b: { x, y: y1 } });
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = x0 + ((x1 - x0) * c) / cols;
      const rx = x0 + ((x1 - x0) * (c + 1)) / cols;
      const ty = y0 + ((y1 - y0) * r) / rows;
      const by = y0 + ((y1 - y0) * (r + 1)) / rows;
      segs.push({ a: { x: lx, y: ty }, b: { x: rx, y: by } });
      segs.push({ a: { x: rx, y: ty }, b: { x: lx, y: by } });
    }
  }
  if (withCenterMidline) {
    const mx = (x0 + x1) / 2;
    segs.push({ a: { x: mx, y: y0 }, b: { x: mx, y: y1 } });
  }
  return segs;
}

function transformSegments(segs: Segment2D[], flipX: boolean, flipY: boolean): Segment2D[] {
  const tx = (p: Point2D): Point2D => ({
    x: flipX ? 100 - p.x : p.x,
    y: flipY ? 100 - p.y : p.y,
  });
  return segs.map((s) => ({ a: tx(s.a), b: tx(s.b) }));
}

interface PuzzleSpec {
  id: string;
  title: string;
  build: () => Segment2D[];
}

const SPECS_BY_DIFFICULTY: Record<MissionDifficulty, PuzzleSpec[]> = {
  easy: [
    { id: 'e-fan-2-0', title: '기본 분할 삼각형', build: () => buildFanTriangle(2, 0) }, // 6
    { id: 'e-fan-1-1', title: '2단 분할 삼각형', build: () => buildFanTriangle(1, 1) }, // 6
    { id: 'e-cross-1-1', title: '교차 분할 삼각형', build: () => buildCrossedTriangle(1, 1) }, // 8
    { id: 'e-rect-1-1', title: '대각선 사각형', build: () => buildDiagonalRect(1, 1, false) }, // 8
    { id: 'e-fan-3-0', title: '4구획 분할 삼각형', build: () => buildFanTriangle(3, 0) }, // 10
  ],
  medium: [
    { id: 'm-fan-2-1', title: '2단 3구획 삼각형', build: () => buildFanTriangle(2, 1) }, // 12
    { id: 'm-rect-mid', title: '중선 대각선 사각형', build: () => buildDiagonalRect(1, 1, true) }, // 12
    { id: 'm-cross-1-2', title: '비대칭 교차 삼각형', build: () => buildCrossedTriangle(1, 2) }, // 15
    { id: 'm-fan-2-2', title: '3단 3구획 삼각형', build: () => buildFanTriangle(2, 2) }, // 18
    { id: 'm-rect-2-1', title: '2칸 대각선 직사각형', build: () => buildDiagonalRect(2, 1, false) }, // 18
    { id: 'm-fan-3-1', title: '2단 4구획 삼각형', build: () => buildFanTriangle(3, 1) }, // 20
  ],
  hard: [
    { id: 'h-cross-2-2', title: '이중 교차 삼각형', build: () => buildCrossedTriangle(2, 2) }, // 27
    { id: 'h-fan-3-2', title: '3단 4구획 삼각형', build: () => buildFanTriangle(3, 2) }, // 30
    { id: 'h-fan-4-1', title: '2단 5구획 삼각형', build: () => buildFanTriangle(4, 1) }, // 30
    { id: 'h-fan-3-3', title: '4단 4구획 삼각형', build: () => buildFanTriangle(3, 3) }, // 40
    { id: 'h-cross-2-3', title: '고난도 교차 격자 삼각형', build: () => buildCrossedTriangle(2, 3) }, // 42
    { id: 'h-rect-2-2', title: '멘사 2×2 대각선 정사각형', build: () => buildDiagonalRect(2, 2, false) }, // 44
  ],
};

/**
 * 정답과 아주 헷갈리는 4개 숫자 카드 생성 (±1, ±2, ±3 중심)
 */
export function buildConfusingChoices(answer: number): [number, number, number, number] {
  const offsets =
    answer <= 10
      ? [-2, -1, 1, 2, 3]
      : answer <= 22
      ? [-3, -2, -1, 1, 2, 3]
      : [-4, -3, -2, -1, 1, 2, 3, 4];

  const candidates = offsets
    .map((d) => answer + d)
    .filter((v) => v >= 2 && v !== answer);

  // Shuffle candidates
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const picked = [answer, candidates[0], candidates[1], candidates[2]];
  // Sort ascending or shuffle nicely; shuffling keeps position unpredictable
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }
  return picked as [number, number, number, number];
}

export function generateTrianglePuzzle(
  difficulty: MissionDifficulty,
  excludeIds: string[] = []
): TrianglePuzzle {
  const specs = SPECS_BY_DIFFICULTY[difficulty] ?? SPECS_BY_DIFFICULTY.medium;
  const filtered = specs.filter((s) => !excludeIds.includes(s.id));
  const pool = filtered.length > 0 ? filtered : specs;
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  const flipX = Math.random() > 0.5;
  const flipY = Math.random() > 0.7;
  const segments = transformSegments(chosen.build(), flipX, flipY);
  const answer = countTrianglesExact(segments);

  return {
    id: chosen.id,
    difficulty,
    title: chosen.title,
    segments,
    answer,
    choices: buildConfusingChoices(answer),
  };
}

export const DIFFICULTY_LABEL: Record<MissionDifficulty, string> = {
  easy: '하 (5~10개)',
  medium: '중 (12~20개)',
  hard: '상 (27~44개)',
};
