package com.hanamara.shiftday.alarm;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import java.util.ArrayList;
import java.util.List;

/**
 * 잠금화면에서 삼각형 도형을 선명하게 그려주는 네이티브 Vector Canvas 뷰
 */
public class TrianglePuzzleView extends View {

    private List<TrianglePuzzleEngine.Seg> segments = new ArrayList<>();
    private final Paint bgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF cardRect = new RectF();

    public TrianglePuzzleView(Context context) {
        super(context);
        bgPaint.setColor(Color.parseColor("#0F172A"));
        bgPaint.setStyle(Paint.Style.FILL);

        borderPaint.setColor(Color.parseColor("#334155"));
        borderPaint.setStyle(Paint.Style.STROKE);
        borderPaint.setStrokeWidth(3f);

        linePaint.setColor(Color.parseColor("#FBBF24"));
        linePaint.setStyle(Paint.Style.STROKE);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        linePaint.setStrokeWidth(6f);
    }

    public void setSegments(List<TrianglePuzzleEngine.Seg> segs) {
        this.segments = segs != null ? segs : new ArrayList<>();
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float w = getWidth();
        float h = getHeight();
        float size = Math.min(w, h);
        float ox = (w - size) / 2f;
        float oy = (h - size) / 2f;

        cardRect.set(ox + 6f, oy + 6f, ox + size - 6f, oy + size - 6f);
        canvas.drawRoundRect(cardRect, 28f, 28f, bgPaint);
        canvas.drawRoundRect(cardRect, 28f, 28f, borderPaint);

        linePaint.setStrokeWidth(Math.max(4f, size * 0.015f));
        for (TrianglePuzzleEngine.Seg s : segments) {
            float x1 = ox + (s.a.x / 100f) * size;
            float y1 = oy + (s.a.y / 100f) * size;
            float x2 = ox + (s.b.x / 100f) * size;
            float y2 = oy + (s.b.y / 100f) * size;
            canvas.drawLine(x1, y1, x2, y2, linePaint);
        }
    }
}
