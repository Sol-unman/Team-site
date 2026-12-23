package com.solunman.arhiv;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.Until;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;
import static org.junit.Assert.*;

/** Real input on a production release build. No network writes or game-state shortcuts. */
@RunWith(AndroidJUnit4.class)
public class NativeSmokeTest {
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
    private final Context context = instrumentation.getTargetContext();
    private final UiDevice device = UiDevice.getInstance(instrumentation);
    private Activity activity;
    private WebView web;
    private static final String OUT = "/sdcard/Download/arhiv-qa";

    private void launch() throws Exception {
        device.wakeUp();
        device.executeShellCommand("wm dismiss-keyguard");
        device.setOrientationNatural();
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        assertNotNull(intent);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity = instrumentation.startActivitySync(intent);
        instrumentation.runOnMainSync(() -> web = findWeb(activity.getWindow().getDecorView()));
        assertNotNull("WebView was created", web);
        waitJs("window.ArhivApp && document.readyState === 'complete' && typeof acceptContentWarning === 'function'", 30000);
        // Android's first immersive-mode education panel is a real system window.
        // Dismiss it using its own control, not by altering the game or OS settings.
        if (device.wait(Until.hasObject(By.text("Got it")), 3000)) {
            device.findObject(By.text("Got it")).click();
            device.waitForIdle();
        }
        device.executeShellCommand("mkdir -p " + OUT);
        System.out.println("WEBVIEW " + device.executeShellCommand("dumpsys webviewupdate"));
        assertFalse("Release code, not a debuggable application",
            (context.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    }
    private WebView findWeb(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = findWeb(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }
    private Object js(String expression) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        instrumentation.runOnMainSync(() -> web.evaluateJavascript(
            "JSON.stringify((" + expression + "))", value -> { result.set(value); latch.countDown(); }));
        assertTrue("Javascript responded: " + expression, latch.await(10, TimeUnit.SECONDS));
        Object encoded = new JSONTokener(result.get()).nextValue();
        if (encoded == JSONObject.NULL) return JSONObject.NULL;
        return new JSONTokener(encoded.toString()).nextValue();
    }
    private boolean truth(String expression) throws Exception { return Boolean.TRUE.equals(js("!!(" + expression + ")")); }
    private double number(String expression) throws Exception { return ((Number) js(expression)).doubleValue(); }
    private void waitJs(String condition, long ms) throws Exception {
        long deadline = SystemClock.uptimeMillis() + ms;
        while (SystemClock.uptimeMillis() < deadline) {
            if (truth(condition)) return;
            SystemClock.sleep(100);
        }
        shot("failure");
        fail("Timed out: " + condition + "; state=" + js("({paused:ArhivApp.paused,hidden:document.hidden,vhs:typeof vhs==='undefined'||!vhs?null:{scene:vhs.scene,t:vhs.t,stage:vhs.p5&&vhs.p5.stage}})") +
            "; document=" + js("document.body.innerText.slice(-900)"));
    }
    private void tapExpression(String expression) throws Exception {
        if (device.hasObject(By.text("Process system isn't responding"))) {
            System.out.println("PLATFORM WARNING: system_server ANR; choosing Android's Wait control");
            device.findObject(By.text("Wait")).click();
            device.waitForIdle();
        }
        js("(() => {const e=" + expression + "; if(!e) throw Error('Missing control'); e.scrollIntoView({block:'center',behavior:'instant'}); return true;})()");
        SystemClock.sleep(150);
        JSONArray rect = (JSONArray) js("(() => {const r=(" + expression + ").getBoundingClientRect(); return [(r.left+r.width/2)*devicePixelRatio,(r.top+r.height/2)*devicePixelRatio];})()");
        int[] offset = new int[2];
        instrumentation.runOnMainSync(() -> web.getLocationOnScreen(offset));
        assertTrue("Control is on screen: " + expression + " at " + rect,
            device.click(offset[0] + (int) rect.getDouble(0), offset[1] + (int) rect.getDouble(1)));
        SystemClock.sleep(100);
    }
    private void tap(String selector) throws Exception { tapExpression("document.querySelector(" + JSONObject.quote(selector) + ")"); }
    private void tapText(String text) throws Exception {
        tapExpression("Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===" + JSONObject.quote(text) + ")");
    }
    private void hideKeyboard() {
        instrumentation.runOnMainSync(() -> ((InputMethodManager) context.getSystemService(Context.INPUT_METHOD_SERVICE))
            .hideSoftInputFromWindow(web.getWindowToken(), 0));
    }
    private void shot(String name) throws Exception {
        SystemClock.sleep(300);
        device.executeShellCommand("screencap -p " + OUT + "/" + name + ".png");
    }
    private void landscape() throws Exception {
        js("window.__qaRotationToken = 'same-webview'");
        device.setOrientationLeft();
        waitJs("innerWidth > innerHeight", 10000);
        device.waitForIdle();
        assertFalse("Activity not restarted by rotation", activity.isDestroyed());
        assertEquals("same-webview", js("window.__qaRotationToken"));
    }
    private void portrait() throws Exception {
        device.setOrientationNatural();
        waitJs("innerHeight > innerWidth", 10000);
        device.waitForIdle();
        assertFalse(activity.isDestroyed());
    }
    private void pass(String message) { System.out.println("PASS " + message); }

    @Test public void gameFlow() throws Exception {
        launch();
        assertEquals("https://appassets.androidplatform.net", js("location.origin"));
        assertTrue("Airplane mode", device.executeShellCommand("settings get global airplane_mode_on").trim().equals("1"));
        waitJs("document.querySelector('#warning-dialog').open", 10000);
        shot("01-start-portrait");
        landscape(); shot("01-start-landscape"); portrait();
        tap("#warning-enter");
        waitJs("!document.querySelector('#warning-dialog').open", 5000);
        shot("02-archive-portrait");
        landscape(); shot("02-archive-landscape"); portrait();
        pass("offline first launch, warning and archive in both orientations");

        tap("#card-timur");
        waitJs("getComputedStyle(document.querySelector('#timur-overlay')).display !== 'none'", 5000);
        for (int i = 0; i < 10; i++) tap("#clicker-btn");
        waitJs("localStorage.getItem('timur_best') !== null", 5000);
        String best = js("localStorage.getItem('timur_best')").toString();
        assertTrue(Double.parseDouble(best) > 0);
        context.getSharedPreferences("native_qa", 0).edit().putString("best", best).commit();
        // A score dialog is cancelled; the test never publishes to the real leaderboard.
        if (truth("document.querySelector('#ui-dialog').open")) tap("#ui-dialog-actions button:first-child");
        shot("03-minigame-portrait");
        landscape(); shot("03-minigame-landscape");
        tap("#clicker-btn");
        assertTrue(number("tClicks") >= 1);
        portrait(); tap("#timur-overlay .close-btn");
        pass("10 real clicker taps, local record, landscape touch control");

        tap("#main-title"); tap("#main-title"); tap("#main-title");
        waitJs("document.querySelector('#ui-dialog').open", 5000);
        tap("#ui-dialog-input"); device.executeShellCommand("input text 1108");
        hideKeyboard(); tapText("Войти");
        waitJs("isDevPanelOpen()", 5000);
        tapExpression("Array.from(document.querySelectorAll('#dev-panel summary')).find(e=>e.textContent.trim()==='💀 Концовки')");
        tapText("⚔️ VHS: часть V · Битва (сразу)");
        waitJs("vhs && vhs.scene === 'p5_battle' && vhs.p5 && vhs.p5.stage === 'fight'", 30000);
        waitJs("!vhsSnd('p5song').paused && vhsSnd('p5song').currentTime > .2", 10000);
        assertFalse("WebView's own audio focus must not pause the Activity", truth("ArhivApp.paused"));
        double song = number("vhsSnd('p5song').currentTime");
        SystemClock.sleep(800);
        assertTrue("Media clock advances", number("vhsSnd('p5song').currentTime") > song + .4);
        AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        assertTrue("Android reports an active music track", audio.isMusicActive());
        device.executeShellCommand("sh -c 'dumpsys media.audio_flinger > " + OUT + "/audio-flinger.txt'");
        device.executeShellCommand("sh -c 'dumpsys audio > " + OUT + "/audio.txt'");
        double x = number("vhs.p5.x");
        device.swipe(device.getDisplayWidth()/3, device.getDisplayHeight()*3/4,
            device.getDisplayWidth()*3/4, device.getDisplayHeight()*2/3, 25);
        SystemClock.sleep(250);
        assertTrue("Touch moves the fighter", Math.abs(number("vhs.p5.x") - x) > .02);
        tap("#vhs5-dash");
        assertTrue("Dash button responds", number("vhs.p5.dashCd") > 0);
        shot("04-fight-portrait");
        landscape();
        assertTrue(truth("vhs && vhs.scene === 'p5_battle' && vhs.p5"));
        device.swipe(device.getDisplayWidth()/3, device.getDisplayHeight()*2/3,
            device.getDisplayWidth()*2/3, device.getDisplayHeight()/2, 20);
        shot("04-fight-landscape");
        pass("fight via developer UI, native touch + dash, active Android audio, rotation preserved Activity and WebView");

        device.pressBack();
        assertTrue(device.wait(Until.hasObject(By.text("Свернуть игру?")), 5000));
        waitJs("ArhivApp.paused", 5000);
        double pausedAt = number("performance.now()");
        SystemClock.sleep(1200);
        assertEquals(pausedAt, number("performance.now()"), 2);
        device.findObject(By.text(Pattern.compile("(?iu)Продолжить"))).click();
        waitJs("!ArhivApp.paused", 5000);
        device.pressHome();
        waitJs("ArhivApp.paused", 5000);
        double backgroundSong = number("vhsSnd('p5song').currentTime");
        double backgroundClock = number("performance.now()");
        assertTrue(truth("vhsSnd('p5song').paused"));
        SystemClock.sleep(1500);
        assertEquals(backgroundSong, number("vhsSnd('p5song').currentTime"), .1);
        assertEquals(backgroundClock, number("performance.now()"), 2);
        returnFromLauncher();
        waitJs("!ArhivApp.paused && !vhsSnd('p5song').paused", 5000);
        device.pressBack();
        assertTrue(device.wait(Until.hasObject(By.text("Свернуть игру?")), 5000));
        device.findObject(By.text(Pattern.compile("(?iu)Свернуть"))).click();
        waitJs("ArhivApp.paused", 5000);
        returnFromLauncher();
        waitJs("!ArhivApp.paused", 5000);
        pass("Back cancel/minimize and Home pause both audio and monotonic game clock; resume restores game");
        portrait();
    }

    private void returnFromLauncher() throws Exception {
        // Match a launcher icon: a bare explicit `am start` creates another Activity.
        System.out.println(device.executeShellCommand("am start -a android.intent.action.MAIN " +
            "-c android.intent.category.LAUNCHER -f 0x10200000 -n " +
            context.getPackageName() + "/com.solunman.arhiv.MainActivity"));
    }

    /** Separate instrumentation run, after the host force-stops the app process. */
    @Test public void reopenSavedGame() throws Exception {
        launch();
        String expected = context.getSharedPreferences("native_qa", 0).getString("best", null);
        assertNotNull("Previous run recorded a clicker score", expected);
        assertEquals(expected, js("localStorage.getItem('timur_best')"));
        assertEquals("1", js("localStorage.getItem('content_warning_ok')"));
        assertTrue("Still offline", device.executeShellCommand("settings get global airplane_mode_on").trim().equals("1"));
        assertFalse("Warning acceptance also persisted", truth("document.querySelector('#warning-dialog').open"));
        tap("#card-timur");
        shot("05-saved-after-force-stop");
        pass("force-stop + cold reopen in airplane mode preserves the real clicker record and warning acceptance");
    }
}
