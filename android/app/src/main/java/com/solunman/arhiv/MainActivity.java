package com.solunman.arhiv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.OutputStream;
import java.util.Collections;

/** Offline game host. Only the exact, packaged HTTPS origin can talk to native code. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME = ORIGIN + "/assets/index.html";
    private static final int SAVE_DOCUMENT = 42;
    private WebView web;
    private FrameLayout root;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;
    private byte[] pendingSave;
    private boolean lifecyclePaused = true;
    private boolean focusPaused;
    private boolean backPrompt;
    private boolean destroyed;
    private AudioManager audio;
    private final AudioManager.OnAudioFocusChangeListener audioFocus = change -> {
        focusPaused = change < 0;
        updatePause();
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        audio = (AudioManager) getSystemService(AUDIO_SERVICE);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xff07090d);
        web = new WebView(this);
        web.setBackgroundColor(0xff07090d);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        fullscreen();
        // Keep the game away from notches while allowing edge-to-edge fullscreen elsewhere.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
                android.view.DisplayCutout c = insets.getDisplayCutout();
                view.setPadding(c.getSafeInsetLeft(), c.getSafeInsetTop(),
                        c.getSafeInsetRight(), c.getSafeInsetBottom());
            } else view.setPadding(0, 0, 0, 0);
            return insets;
        });
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(true);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return loader.shouldInterceptRequest(req.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (!req.isForMainFrame()) return !"https".equals(req.getUrl().getScheme());
                if (local(req.getUrl())) return false;
                external(req.getUrl());
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) { updatePause(); }
            @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                // Do not let a System WebView/driver failure take down the entire app.
                root.removeView(view);
                web = null;
                view.destroy();
                new AlertDialog.Builder(MainActivity.this).setTitle("Встроенный браузер остановился")
                    .setMessage("Обновите Android System WebView. Автоматически сохранённые открытия и рекорды останутся; незавершённый бой придётся начать заново.")
                    .setCancelable(false)
                    .setPositiveButton("Открыть снова", (d, w) -> recreate())
                    .setNegativeButton("Закрыть", (d, w) -> finish()).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsAlert(WebView v, String url, String message, JsResult r) {
                if (!local(Uri.parse(url))) return false;
                new AlertDialog.Builder(MainActivity.this).setTitle(R.string.app_name).setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> r.confirm())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public boolean onJsConfirm(WebView v, String url, String message, JsResult r) {
                if (!local(Uri.parse(url))) return false;
                new AlertDialog.Builder(MainActivity.this).setTitle(R.string.app_name).setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> r.confirm())
                    .setNegativeButton(android.R.string.cancel, (d, w) -> r.cancel())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public boolean onJsPrompt(WebView v, String url, String message, String value, JsPromptResult r) {
                if (!local(Uri.parse(url))) return false;
                EditText input = new EditText(MainActivity.this);
                input.setText(value);
                new AlertDialog.Builder(MainActivity.this).setTitle(R.string.app_name).setMessage(message).setView(input)
                    .setPositiveButton(android.R.string.ok, (d, w) -> r.confirm(input.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (d, w) -> r.cancel())
                    .setOnCancelListener(d -> r.cancel()).show();
                return true;
            }
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) { callback.onCustomViewHidden(); return; }
                customView = view; customCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1)); web.setVisibility(View.GONE);
                fullscreen();
            }
            @Override public void onHideCustomView() { hideCustom(); }
            @Override public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, android.os.Message msg) {
                if (!gesture) return false;
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(WebView p, WebResourceRequest req) {
                        external(req.getUrl()); p.destroy(); return true;
                    }
                });
                ((WebView.WebViewTransport) msg.obj).setWebView(popup); msg.sendToTarget(); return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "ArhivNative", Collections.singleton(ORIGIN),
                (view, message, origin, mainFrame, reply) -> {
                    if (!mainFrame || !ORIGIN.equals(origin.toString())) return;
                    try {
                        JSONObject data = new JSONObject(message.getData());
                        if ("vibrate".equals(data.optString("type"))) {
                            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                            org.json.JSONArray pattern = data.optJSONArray("pattern");
                            if (vibrator != null && pattern != null) {
                                int length = Math.min(8, pattern.length());
                                long[] timings = new long[length + 1];
                                long total = 0;
                                for (int i = 0; i < length; i++) {
                                    timings[i + 1] = Math.max(0, Math.min(500, pattern.optLong(i)));
                                    total += timings[i + 1];
                                }
                                if (total == 0) vibrator.cancel();
                                else if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(timings, -1));
                                else vibrator.vibrate(timings, -1);
                                return;
                            }
                            long ms = Math.max(0, Math.min(1000, data.optLong("ms")));
                            if (ms == 0 && vibrator != null) vibrator.cancel();
                            if (ms > 0 && vibrator != null && vibrator.hasVibrator()) {
                                if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
                                else vibrator.vibrate(ms);
                            }
                        } else if ("save".equals(data.optString("type"))) {
                            String encoded = data.optString("data");
                            if (pendingSave != null || encoded.length() > 1400000) return;
                            byte[] decoded = Base64.decode(encoded, Base64.DEFAULT);
                            // Export is game save JSON only, never arbitrary files or native paths.
                            new JSONObject(new String(decoded, java.nio.charset.StandardCharsets.UTF_8));
                            pendingSave = decoded;
                            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                                .addCategory(Intent.CATEGORY_OPENABLE)
                                .putExtra(Intent.EXTRA_TITLE, data.optString("name", "doom_save.json").replaceAll("[^a-zA-Z0-9_.-]", "_"));
                            try { startActivityForResult(intent, SAVE_DOCUMENT); }
                            catch (ActivityNotFoundException e) { pendingSave = null; toast("На устройстве нет приложения для сохранения файлов"); }
                        }
                    } catch (Exception e) { toast("Не удалось выполнить действие"); }
                });
        }
        web.setDownloadListener((url, agent, disposition, mime, size) -> {
            if (url.startsWith("https://")) external(Uri.parse(url));
            else toast("Для экспорта сохранения используйте кнопку «Скач.» в игре");
        });
        // Persistent localStorage belongs to this fixed origin and is not cleared on restart.
        // OS process death restores saved game progress, not a transient battle frame.
        web.loadUrl(HOME);
    }

    private boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && "appassets.androidplatform.net".equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }
    private void external(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme)) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException e) { toast("Нет приложения для открытия ссылки"); }
    }
    private void toast(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }
    private void fullscreen() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
    }
    private void hideCustom() {
        if (customView == null) return;
        root.removeView(customView); customView = null; web.setVisibility(View.VISIBLE);
        customCallback.onCustomViewHidden(); customCallback = null; fullscreen();
    }
    private void updatePause() {
        if (web == null || destroyed) return;
        boolean paused = lifecyclePaused || focusPaused || backPrompt;
        if (!paused) { web.resumeTimers(); web.onResume(); }
        WebView current = web;
        current.evaluateJavascript("window.ArhivApp && window.ArhivApp.setPaused(" + paused + ")", value -> {
            if (!destroyed && web == current && (lifecyclePaused || focusPaused || backPrompt)) { current.onPause(); current.pauseTimers(); }
        });
    }
    @Override protected void onResume() {
        super.onResume(); lifecyclePaused = false; focusPaused = false;
        audio.requestAudioFocus(audioFocus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        updatePause(); fullscreen();
    }
    @Override protected void onPause() {
        lifecyclePaused = true; updatePause(); super.onPause();
    }
    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus); if (focus) fullscreen();
    }
    @Override public void onBackPressed() {
        if (customView != null) { hideCustom(); return; }
        // Never navigate away from the packaged game or discard an active fight on Back.
        backPrompt = true;
        updatePause();
        new AlertDialog.Builder(this).setTitle("Свернуть игру?")
            .setMessage("Текущий экран останется в памяти, пока Android не закроет приложение. Открытия и рекорды сохраняются автоматически.")
            .setPositiveButton("Свернуть", (d, w) -> moveTaskToBack(true))
            .setNegativeButton("Продолжить", null)
            .setOnDismissListener(d -> { backPrompt = false; updatePause(); }).show();
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != SAVE_DOCUMENT) return;
        byte[] bytes = pendingSave; pendingSave = null;
        if (result != RESULT_OK || data == null || data.getData() == null || bytes == null) return;
        try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
            if (out == null) throw new java.io.IOException("No output stream");
            out.write(bytes); toast("Сохранение экспортировано");
        } catch (Exception e) { toast("Не удалось сохранить файл"); }
    }
    @Override protected void onDestroy() {
        destroyed = true;
        if (audio != null) audio.abandonAudioFocus(audioFocus);
        if (web != null) { web.resumeTimers(); root.removeAllViews(); web.destroy(); }
        super.onDestroy();
    }
}
