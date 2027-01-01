package org.calme.app;

import java.util.Calendar;

/** Le ciel suit l'heure du téléphone. Mêmes couleurs que HomeView.swift (iPhone). */
final class Sky {
    final int top;
    final int horizon;
    final int sea;
    final int sun;
    final boolean dark;
    final boolean night;
    /** Avancée du soleil (ou de la lune) : 0 au lever, 1 au coucher. */
    final float course;

    private Sky(float hour) {
        night = hour < 6 || hour >= 21;
        dark = night || hour >= 18;
        course = night ? ((hour + 3) % 24) / 9 : (hour - 6) / 15;
        int[] colors;
        if (night) colors = new int[] {0xFF0B1730, 0xFF27426B, 0xFF081225, 0xFFE9EEF7};
        else if (hour < 9) colors = new int[] {0xFFB9CBDD, 0xFFF8D3BF, 0xFF3C5D77, 0xFFFF8A5C};
        else if (hour < 18) colors = new int[] {0xFF8CC4DC, 0xFFD9EEF2, 0xFF1F5F7A, 0xFFFFF6D6};
        else colors = new int[] {0xFF4B4370, 0xFFEF9A6E, 0xFF2F3A5F, 0xFFFFD9A0};
        top = colors[0];
        horizon = colors[1];
        sea = colors[2];
        sun = colors[3];
    }

    static Sky now() {
        Calendar time = Calendar.getInstance();
        return new Sky(time.get(Calendar.HOUR_OF_DAY) + time.get(Calendar.MINUTE) / 60f);
    }
}
