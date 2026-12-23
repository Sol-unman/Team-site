import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync(new URL('../app/src/main/assets/android-runtime.js', import.meta.url), 'utf8');
function fixture(origin = 'https://appassets.androidplatform.net') {
    let clock = 0, next = 1;
    const pending = new Map(), listeners = new Map(), messages = [];
    class Media {
        paused = true; ended = false;
        play() { this.paused = false; return Promise.resolve(); }
        pause() { this.paused = true; }
        addEventListener() {}
    }
    class AudioContext {
        state = 'running';
        suspend() { this.state = 'suspended'; return Promise.resolve(); }
        resume() { this.state = 'running'; return Promise.resolve(); }
    }
    const env = {
        performance: { now: () => clock }, location: { origin },
        document: {
            hidden: false, documentElement: { classList: { add() {}, remove() {} } },
            addEventListener: (key, fn) => listeners.set(key, fn)
        },
        navigator: {}, HTMLMediaElement: Media, AudioContext, Proxy, Reflect, Promise,
        setTimeout: (fn, delay) => { const id = next++; pending.set(id, { fn, at: clock + delay }); return id; },
        clearTimeout: id => pending.delete(id),
        requestAnimationFrame: fn => { env.setTimeout(() => fn(clock), 16); },
        ArhivNative: { postMessage: message => messages.push(JSON.parse(message)) }
    };
    env.window = env; env.top = env;
    vm.runInNewContext(source, env);
    const advance = ms => {
        const target = clock + ms;
        while (true) {
            const item = [...pending].filter(([, task]) => task.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
            if (!item) break;
            const [id, task] = item; clock = task.at; pending.delete(id); task.fn();
        }
        clock = target;
    };
    return { env, advance, messages, listeners };
}
test('background time does not advance the game clock or timers', () => {
    const { env: e, advance } = fixture();
    let fired = 0;
    e.setTimeout(() => fired++, 1000);
    advance(400); e.ArhivApp.setPaused(true); advance(30000);
    assert.equal(e.performance.now(), 400); assert.equal(fired, 0);
    e.ArhivApp.setPaused(false); advance(599); assert.equal(fired, 0);
    advance(1); assert.equal(fired, 1); assert.equal(e.performance.now(), 1000);
});
test('interval cancellation and timeout arguments survive a pause', () => {
    const { env: e, advance } = fixture();
    let total = 0;
    const id = e.setInterval(() => total++, 100);
    advance(150); e.ArhivApp.setPaused(true); advance(10000);
    e.ArhivApp.setPaused(false); advance(50); assert.equal(total, 2);
    e.clearInterval(id); advance(1000); assert.equal(total, 2);
    e.setTimeout((a, b) => total += a + b, 10, 3, 4); advance(10);
    assert.equal(total, 9);
});
test('detached Audio and WebAudio are paused and restored', async () => {
    const { env: e } = fixture();
    const audio = new e.HTMLMediaElement(), context = new e.AudioContext();
    await audio.play(); e.ArhivApp.setPaused(true);
    assert.equal(audio.paused, true); assert.equal(context.state, 'suspended');
    e.ArhivApp.setPaused(false);
    assert.equal(audio.paused, false); assert.equal(context.state, 'running');
    e.ArhivApp.setPaused(true); audio.pause(); e.ArhivApp.setPaused(false);
    assert.equal(audio.paused, true);
});
test('vibration goes through the bounded native bridge; foreign origins are untouched', () => {
    const { env: e, messages } = fixture();
    assert.equal(e.navigator.vibrate(50), true); assert.equal(messages[0].ms, 50);
    e.navigator.vibrate([300, 150, 300]);
    assert.deepEqual(messages[1].pattern, [300, 150, 300]);
    assert.equal(fixture('https://example.com').env.ArhivApp, undefined);
});
