package org.calme.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.view.View;

/** Dessine le ciel, le soleil, la mer et le reflet. Mêmes mesures que HomeView.swift. */
final class SceneView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float dp;
    private Sky sky = Sky.now();
    private int horizon;

    SceneView(Context context) {
        super(context);
        dp = getResources().getDisplayMetrics().density;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void show(Sky sky, int horizon) {
        this.sky = sky;
        this.horizon = horizon;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float width = getWidth();
        float x = width * (0.15f + 0.7f * sky.course);
        float y = horizon - 10 * dp - horizon * 0.33f * (float) Math.sin(Math.PI * sky.course);

        paint.setColor(0xFF000000);
        paint.setShader(new LinearGradient(0, 0, 0, horizon, sky.top, sky.horizon, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, width, horizon, paint);
        paint.setShader(null);

        paint.setColor(sky.sun);
        canvas.drawCircle(x, y, (sky.night ? 22 : 30) * dp, paint);

        paint.setColor(sky.sea);
        canvas.drawRect(0, horizon, width, getHeight(), paint);

        paint.setColor(sky.sun);
        for (int i = 0; i < 4; i++) {
            float half = (64 - 13 * i) * dp / 2;
            float line = horizon + (9 + 9 * i) * dp;
            paint.setAlpha(Math.round(255 * (0.65f - 0.13f * i)));
            canvas.drawRoundRect(x - half, line, x + half, line + 2 * dp, dp, dp, paint);
        }
    }
}
