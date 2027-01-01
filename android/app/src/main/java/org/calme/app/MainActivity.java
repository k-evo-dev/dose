package org.calme.app;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Patterns;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup.LayoutParams;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Scanner;
import java.util.regex.Matcher;

public class MainActivity extends Activity {
    /** Nom, ce qui est masqué, adresse. */
    private static final String[][] SITES = {
        {"YouTube", "sans Shorts", "https://m.youtube.com/"},
        {"Instagram", "sans Reels ni Explorer", "https://www.instagram.com/"},
        {"Facebook", "sans Reels ni Watch", "https://m.facebook.com/"},
        {"X", "fil non filtré", "https://x.com/home"},
        {"TikTok", "messages seulement", "https://www.tiktok.com/messages"},
        {"Snapchat", "sans Spotlight", "https://web.snapchat.com/"}
    };
    private static final int FIRST_TRIAL = 4;
    private static final int SOFT_WHITE = 0xCCFFFFFF;
    private static final Typeface MEDIUM = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    private static final String[] DOMAINS = {
        "youtube.com", "youtu.be", "instagram.com", "tiktok.com",
        "snapchat.com", "facebook.com", "x.com"
    };
    private static final String DESKTOP_AGENT =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
        + "Chrome/130.0 Safari/537.36";

    private FrameLayout root;
    private SceneView scene;
    private LinearLayout home;
    private TextView question;
    private LinearLayout siteScreen;
    private TextView siteName;
    private ProgressBar progress;
    private LinearLayout failure;
    private TextView failureTitle;
    private TextView retry;
    private int insetTop;
    private boolean forgetHistory;
    private WebView web;
    private String script;
    private String mobileAgent;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try (InputStream in = getAssets().open("filters.js");
             Scanner scanner = new Scanner(in, "UTF-8")) {
            script = scanner.useDelimiter("\\A").next();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        mobileAgent = settings.getUserAgentString();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                view.evaluateJavascript(script, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(script, null);
                // Le bouton retour ne doit pas ramener au réseau ouvert avant.
                if (forgetHistory) {
                    view.clearHistory();
                    forgetHistory = false;
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) failure.setVisibility(View.VISIBLE);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Bloque le renvoi vers les applis officielles (intent://, instagram://...)
                String scheme = request.getUrl().getScheme();
                return !"https".equals(scheme) && !"http".equals(scheme);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value < 100 ? View.VISIBLE : View.INVISIBLE);
            }
        });

        root = new FrameLayout(this);
        buildHome();
        buildSiteScreen();
        setContentView(root);
        drawBehindSystemBars();
        if (!openShared(getIntent())) showHome();
    }

    @Override
    protected void onResume() {
        super.onResume();
        paintSky();
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        paintSky();
    }

    // --- Écrans ---

    private void buildHome() {
        scene = new SceneView(this);
        root.addView(scene);

        home = column();
        question = text("Tu viens voir quoi ?", 28, MEDIUM);
        if (Build.VERSION.SDK_INT >= 28) question.setAccessibilityHeading(true);
        home.addView(question);

        LinearLayout list = column();
        list.setPadding(0, 0, 0, dp(16));
        for (int i = 0; i < SITES.length; i++) {
            if (i == FIRST_TRIAL) {
                TextView trial = text("À l’essai", 15, Typeface.DEFAULT);
                trial.setTextColor(SOFT_WHITE);
                trial.setPadding(dp(24), dp(20), dp(24), dp(4));
                list.addView(trial);
            }
            list.addView(row(SITES[i]));
        }
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        LinearLayout.LayoutParams below = new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, 0, 1);
        below.topMargin = dp(48);
        home.addView(scroll, below);
        root.addView(home);
    }

    private View row(String[] site) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(54));
        row.setPadding(dp(24), dp(6), dp(24), dp(6));
        row.setBackground(ripple(false));
        row.addView(text(site[0], 22, MEDIUM));
        TextView note = text(site[1], 15, Typeface.DEFAULT);
        note.setTextColor(SOFT_WHITE);
        note.setGravity(Gravity.END);
        note.setPadding(dp(16), 0, 0, 0);
        row.addView(note, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
        row.setOnClickListener(view -> load(site[2]));
        return row;
    }

    private void buildSiteScreen() {
        siteScreen = column();
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setMinimumHeight(dp(56));
        bar.addView(button(R.drawable.ic_back, "Revenir à l’accueil", view -> showHome()));
        siteName = text("", 18, MEDIUM);
        siteName.setGravity(Gravity.CENTER);
        bar.addView(siteName, new LinearLayout.LayoutParams(0, LayoutParams.WRAP_CONTENT, 1));
        bar.addView(button(R.drawable.ic_reload, "Recharger", view -> reload()));
        siteScreen.addView(bar);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(Color.TRANSPARENT));
        siteScreen.addView(progress, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, dp(3)));

        failure = column();
        failure.setGravity(Gravity.CENTER_VERTICAL);
        failure.setPadding(dp(24), dp(24), dp(24), dp(24));
        failure.setClickable(true);
        failureTitle = text("", 22, MEDIUM);
        failure.addView(failureTitle);
        TextView advice = text("Vérifie ta connexion internet, puis réessaie.", 16, Typeface.DEFAULT);
        advice.setPadding(0, dp(12), 0, dp(24));
        failure.addView(advice);
        retry = text("Réessayer", 16, MEDIUM);
        retry.setGravity(Gravity.CENTER);
        retry.setMinHeight(dp(48));
        retry.setPadding(dp(22), 0, dp(22), 0);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(Color.WHITE);
        pill.setCornerRadius(dp(24));
        retry.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33000000), pill, null));
        retry.setOnClickListener(view -> reload());
        failure.addView(retry, new LinearLayout.LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT));
        failure.setVisibility(View.GONE);

        FrameLayout content = new FrameLayout(this);
        content.addView(web);
        content.addView(failure);
        siteScreen.addView(content, new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, 0, 1));
        siteScreen.setVisibility(View.GONE);
        root.addView(siteScreen);
    }

    private void paintSky() {
        Sky sky = Sky.now();
        int horizon = Math.round(getResources().getDisplayMetrics().heightPixels * 0.32f);
        scene.show(sky, horizon);
        question.setTextColor(sky.dark ? Color.WHITE : 0xFF12303F);
        question.setPadding(dp(24), insetTop + dp(20), dp(24), 0);
        question.setLayoutParams(new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, horizon));
        siteScreen.setBackgroundColor(sky.sea);
        failure.setBackgroundColor(sky.sea);
        retry.setTextColor(sky.sea);
        progress.setProgressTintList(ColorStateList.valueOf(sky.sun));

        // Icônes de la barre d'état : foncées seulement sur le ciel clair de l'accueil.
        boolean darkIcons = home.getVisibility() == View.VISIBLE && !sky.dark;
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | (darkIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0));
    }

    private void drawBehindSystemBars() {
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            insetTop = insets.getSystemWindowInsetTop();
            int left = insets.getSystemWindowInsetLeft();
            int right = insets.getSystemWindowInsetRight();
            int bottom = insets.getSystemWindowInsetBottom();
            home.setPadding(left, 0, right, bottom);
            siteScreen.setPadding(left, insetTop, right, bottom);
            paintSky();
            return insets.consumeSystemWindowInsets();
        });
    }

    private void showHome() {
        web.stopLoading();
        web.onPause();
        siteScreen.setVisibility(View.GONE);
        scene.setVisibility(View.VISIBLE);
        home.setVisibility(View.VISIBLE);
        paintSky();
    }

    private void reload() {
        failure.setVisibility(View.GONE);
        web.reload();
    }

    // --- Petits éléments ---

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout column() {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        return column;
    }

    private TextView text(String value, int size, Typeface face) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        view.setTypeface(face);
        view.setTextColor(Color.WHITE);
        return view;
    }

    private ImageButton button(int icon, String label, View.OnClickListener action) {
        ImageButton button = new ImageButton(this);
        button.setImageResource(icon);
        button.setContentDescription(label);
        button.setBackground(ripple(true));
        button.setOnClickListener(action);
        button.setLayoutParams(new LinearLayout.LayoutParams(dp(56), dp(56)));
        return button;
    }

    private RippleDrawable ripple(boolean round) {
        // Sans masque, l'effet du bouton est un rond ; avec, il remplit la ligne.
        return new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), null,
            round ? null : new ColorDrawable(Color.WHITE));
    }

    // --- Liens et navigation ---

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openShared(intent);
    }

    private boolean openShared(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return false;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return false;
        Matcher match = Patterns.WEB_URL.matcher(text);
        while (match.find()) {
            Uri link = Uri.parse(match.group());
            String host = link.getHost();
            if (host == null || !"https".equals(link.getScheme())) continue;
            for (String domain : DOMAINS) {
                if (host.equals(domain) || host.endsWith("." + domain)) {
                    load(link.toString());
                    return true;
                }
            }
        }
        return false;
    }

    private void load(String url) {
        boolean desktop = url.contains("tiktok.com") || url.contains("snapchat.com");
        web.getSettings().setUserAgentString(desktop ? DESKTOP_AGENT : mobileAgent);
        String name = nameOf(Uri.parse(url).getHost());
        siteName.setText(name);
        failureTitle.setText(name + " ne s’ouvre pas");
        failure.setVisibility(View.GONE);
        home.setVisibility(View.GONE);
        scene.setVisibility(View.GONE);
        siteScreen.setVisibility(View.VISIBLE);
        paintSky();
        forgetHistory = true;
        web.onResume();
        web.loadUrl(url);
    }

    private static String nameOf(String host) {
        if (host.endsWith("youtu.be")) return "YouTube";
        for (String[] site : SITES) {
            if (host.equals("x.com") ? site[0].equals("X") : host.contains(site[0].toLowerCase(Locale.ROOT) + ".")) {
                return site[0];
            }
        }
        return "X";
    }

    @Override
    public void onBackPressed() {
        if (home.getVisibility() == View.VISIBLE) {
            super.onBackPressed();
        } else if (!forgetHistory && web.canGoBack()) {
            failure.setVisibility(View.GONE);
            web.goBack();
        } else {
            showHome();
        }
    }
}
