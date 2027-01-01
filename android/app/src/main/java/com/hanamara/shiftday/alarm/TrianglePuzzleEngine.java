package com.hanamara.shiftday.alarm;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.Set;

/**
 * 기하학적 교차점 기반 최대 삼각형 개수 세기 퍼즐 생성기 (오차 0, 난이도 하/중/상)
 */
public class TrianglePuzzleEngine {

    public static class Pt {
        public final float x;
        public final float y;
        public Pt(float x, float y) {
            this.x = x;
            this.y = y;
        }
    }

    public static class Seg {
        public final Pt a;
        public final Pt b;
        public Seg(Pt a, Pt b) {
            this.a = a;
            this.b = b;
        }
    }

    public static class Puzzle {
        public final String id;
        public final String title;
        public final String difficulty;
        public final List<Seg> segments;
        public final int answer;
        public final int[] choices;

        public Puzzle(String id, String title, String difficulty, List<Seg> segments, int answer, int[] choices) {
            this.id = id;
            this.title = title;
            this.difficulty = difficulty;
            this.segments = segments;
            this.answer = answer;
            this.choices = choices;
        }
    }

    private static final Random RANDOM = new Random();

    private static boolean samePt(Pt p, Pt q) {
        return Math.hypot(p.x - q.x, p.y - q.y) < 0.05;
    }

    private static Pt intersect(Seg s1, Seg s2) {
        double x1 = s1.a.x, y1 = s1.a.y, x2 = s1.b.x, y2 = s1.b.y;
        double x3 = s2.a.x, y3 = s2.a.y, x4 = s2.b.x, y4 = s2.b.y;
        double denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
        if (Math.abs(denom) < 1e-7) return null;

        double t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
        double u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
        if (t >= -1e-4 && t <= 1.0001 && u >= -1e-4 && u <= 1.0001) {
            return new Pt((float) (x1 + t * (x2 - x1)), (float) (y1 + t * (y2 - y1)));
        }
        return null;
    }

    private static boolean onSeg(Pt p, Seg s) {
        double dx = s.b.x - s.a.x;
        double dy = s.b.y - s.a.y;
        double len = Math.hypot(dx, dy);
        if (len < 1e-6) return false;
        double cross = Math.abs((p.x - s.a.x) * dy - (p.y - s.a.y) * dx) / len;
        if (cross > 0.15) return false;
        double dot = (p.x - s.a.x) * dx + (p.y - s.a.y) * dy;
        return dot >= -0.2 && dot <= len * len + 0.2;
    }

    public static int countTrianglesExact(List<Seg> segs) {
        List<Pt> verts = new ArrayList<>();
        for (Seg s : segs) {
            addUnique(verts, s.a);
            addUnique(verts, s.b);
        }
        for (int i = 0; i < segs.size(); i++) {
            for (int j = i + 1; j < segs.size(); j++) {
                Pt inter = intersect(segs.get(i), segs.get(j));
                if (inter != null) addUnique(verts, inter);
            }
        }

        int n = verts.size();
        boolean[][] conn = new boolean[n][n];
        for (Seg s : segs) {
            List<Integer> onThis = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                if (onSeg(verts.get(i), s)) onThis.add(i);
            }
            for (int a = 0; a < onThis.size(); a++) {
                for (int b = a + 1; b < onThis.size(); b++) {
                    int ia = onThis.get(a);
                    int ib = onThis.get(b);
                    conn[ia][ib] = true;
                    conn[ib][ia] = true;
                }
            }
        }

        int count = 0;
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                if (!conn[i][j]) continue;
                for (int k = j + 1; k < n; k++) {
                    if (!conn[i][k] || !conn[j][k]) continue;
                    Pt p = verts.get(i), q = verts.get(j), r = verts.get(k);
                    double area2 = Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
                    if (area2 > 1.0) count++;
                }
            }
        }
        return count;
    }

    private static void addUnique(List<Pt> list, Pt p) {
        for (Pt v : list) {
            if (samePt(v, p)) return;
        }
        list.add(p);
    }

    private static List<Seg> fanTriangle(int rays, int levels) {
        Pt top = new Pt(50f, 10f);
        Pt left = new Pt(10f, 88f);
        Pt right = new Pt(90f, 88f);
        List<Seg> segs = new ArrayList<>();
        segs.add(new Seg(top, left));
        segs.add(new Seg(top, right));
        segs.add(new Seg(left, right));

        for (int i = 1; i <= rays; i++) {
            float t = (float) i / (rays + 1);
            segs.add(new Seg(top, new Pt(left.x + (right.x - left.x) * t, left.y)));
        }
        for (int lv = 1; lv <= levels; lv++) {
            float t = (float) lv / (levels + 1);
            float lx = top.x + (left.x - top.x) * t;
            float ly = top.y + (left.y - top.y) * t;
            float rx = top.x + (right.x - top.x) * t;
            segs.add(new Seg(new Pt(lx, ly), new Pt(rx, ly)));
        }
        return segs;
    }

    private static List<Seg> crossedTriangle(int leftRays, int rightRays) {
        Pt top = new Pt(50f, 10f);
        Pt left = new Pt(10f, 88f);
        Pt right = new Pt(90f, 88f);
        List<Seg> segs = new ArrayList<>();
        segs.add(new Seg(top, left));
        segs.add(new Seg(top, right));
        segs.add(new Seg(left, right));

        for (int i = 1; i <= leftRays; i++) {
            float t = (float) i / (leftRays + 1);
            segs.add(new Seg(left, new Pt(top.x + (right.x - top.x) * t, top.y + (right.y - top.y) * t)));
        }
        for (int i = 1; i <= rightRays; i++) {
            float t = (float) i / (rightRays + 1);
            segs.add(new Seg(right, new Pt(top.x + (left.x - top.x) * t, top.y + (left.y - top.y) * t)));
        }
        return segs;
    }

    private static List<Seg> diagonalRect(int cols, int rows, boolean withCenterMidline) {
        float x0 = 12f, x1 = 88f, y0 = 18f, y1 = 82f;
        List<Seg> segs = new ArrayList<>();
        for (int r = 0; r <= rows; r++) {
            float y = y0 + (y1 - y0) * r / rows;
            segs.add(new Seg(new Pt(x0, y), new Pt(x1, y)));
        }
        for (int c = 0; c <= cols; c++) {
            float x = x0 + (x1 - x0) * c / cols;
            segs.add(new Seg(new Pt(x, y0), new Pt(x, y1)));
        }
        for (int r = 0; r < rows; r++) {
            for (int c = 0; c < cols; c++) {
                float lx = x0 + (x1 - x0) * c / cols;
                float rx = x0 + (x1 - x0) * (c + 1) / cols;
                float ty = y0 + (y1 - y0) * r / rows;
                float by = y0 + (y1 - y0) * (r + 1) / rows;
                segs.add(new Seg(new Pt(lx, ty), new Pt(rx, by)));
                segs.add(new Seg(new Pt(rx, ty), new Pt(lx, by)));
            }
        }
        if (withCenterMidline) {
            float mx = (x0 + x1) / 2f;
            segs.add(new Seg(new Pt(mx, y0), new Pt(mx, y1)));
        }
        return segs;
    }

    private static List<Seg> flipSegs(List<Seg> segs, boolean flipX, boolean flipY) {
        List<Seg> out = new ArrayList<>(segs.size());
        for (Seg s : segs) {
            Pt a = new Pt(flipX ? 100f - s.a.x : s.a.x, flipY ? 100f - s.a.y : s.a.y);
            Pt b = new Pt(flipX ? 100f - s.b.x : s.b.x, flipY ? 100f - s.b.y : s.b.y);
            out.add(new Seg(a, b));
        }
        return out;
    }

    private static int[] buildConfusingChoices(int answer) {
        int[] offsets = answer <= 10
            ? new int[] { -2, -1, 1, 2, 3 }
            : answer <= 22
                ? new int[] { -3, -2, -1, 1, 2, 3 }
                : new int[] { -4, -3, -2, -1, 1, 2, 3, 4 };

        List<Integer> cands = new ArrayList<>();
        for (int d : offsets) {
            int v = answer + d;
            if (v >= 2 && v != answer) cands.add(v);
        }
        Collections.shuffle(cands, RANDOM);

        List<Integer> picked = new ArrayList<>();
        picked.add(answer);
        picked.add(cands.get(0));
        picked.add(cands.get(1));
        picked.add(cands.get(2));
        Collections.shuffle(picked, RANDOM);
        return new int[] { picked.get(0), picked.get(1), picked.get(2), picked.get(3) };
    }

    public static Puzzle generate(String difficulty, Set<String> excludeIds) {
        String diff = ("easy".equals(difficulty) || "hard".equals(difficulty)) ? difficulty : "medium";
        List<String[]> specs = new ArrayList<>();
        if ("easy".equals(diff)) {
            specs.add(new String[] { "e1", "기본 분할 삼각형", "fan", "2", "0" });
            specs.add(new String[] { "e2", "2단 분할 삼각형", "fan", "1", "1" });
            specs.add(new String[] { "e3", "교차 분할 삼각형", "cross", "1", "1" });
            specs.add(new String[] { "e4", "대각선 사각형", "rect", "1", "1", "0" });
            specs.add(new String[] { "e5", "4구획 분할 삼각형", "fan", "3", "0" });
        } else if ("hard".equals(diff)) {
            specs.add(new String[] { "h1", "이중 교차 삼각형", "cross", "2", "2" });
            specs.add(new String[] { "h2", "3단 4구획 삼각형", "fan", "3", "2" });
            specs.add(new String[] { "h3", "2단 5구획 삼각형", "fan", "4", "1" });
            specs.add(new String[] { "h4", "4단 4구획 삼각형", "fan", "3", "3" });
            specs.add(new String[] { "h5", "고난도 교차 격자", "cross", "2", "3" });
            specs.add(new String[] { "h6", "멘사 2×2 대각선 사각형", "rect", "2", "2", "0" });
        } else {
            specs.add(new String[] { "m1", "2단 3구획 삼각형", "fan", "2", "1" });
            specs.add(new String[] { "m2", "중선 대각선 사각형", "rect", "1", "1", "1" });
            specs.add(new String[] { "m3", "비대칭 교차 삼각형", "cross", "1", "2" });
            specs.add(new String[] { "m4", "3단 3구획 삼각형", "fan", "2", "2" });
            specs.add(new String[] { "m5", "2칸 대각선 직사각형", "rect", "2", "1", "0" });
            specs.add(new String[] { "m6", "2단 4구획 삼각형", "fan", "3", "1" });
        }

        List<String[]> pool = new ArrayList<>();
        for (String[] sp : specs) {
            if (excludeIds == null || !excludeIds.contains(sp[0])) pool.add(sp);
        }
        if (pool.isEmpty()) pool = specs;

        String[] chosen = pool.get(RANDOM.nextInt(pool.size()));
        List<Seg> raw;
        if ("fan".equals(chosen[2])) {
            raw = fanTriangle(Integer.parseInt(chosen[3]), Integer.parseInt(chosen[4]));
        } else if ("cross".equals(chosen[2])) {
            raw = crossedTriangle(Integer.parseInt(chosen[3]), Integer.parseInt(chosen[4]));
        } else {
            raw = diagonalRect(Integer.parseInt(chosen[3]), Integer.parseInt(chosen[4]), "1".equals(chosen[5]));
        }

        List<Seg> segs = flipSegs(raw, RANDOM.nextBoolean(), RANDOM.nextInt(4) == 0);
        int ans = countTrianglesExact(segs);
        return new Puzzle(chosen[0], chosen[1], diff, segs, ans, buildConfusingChoices(ans));
    }

    public static Puzzle generateMath() {
        int a = 13 + RANDOM.nextInt(35);
        int b = 8 + RANDOM.nextInt(28);
        boolean mult = RANDOM.nextBoolean() && a < 20 && b < 13;
        int ans = mult ? (a * b) : (a + b);
        String title = mult ? (a + " × " + b + " = ?") : (a + " + " + b + " = ?");
        return new Puzzle("math-" + a + "-" + b, title, "medium", new ArrayList<>(), ans, buildConfusingChoices(ans));
    }
}
