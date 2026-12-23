/* Android only: loaded before game code, never shipped to the live website. */
(() => {
    'use strict';
    if (window.top !== window || location.origin !== 'https://appassets.androidplatform.net') return;
    const realNow = performance.now.bind(performance);
    let paused = false, hiddenAt = 0, excluded = 0;
    const now = () => (paused ? hiddenAt : realNow()) - excluded;
    Object.defineProperty(performance, 'now', { value: now });
    const nativeRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => nativeRaf(() => callback(now()));
    // Timers, and the monotonic clocks they read, exclude time spent outside the app.
    const nativeSet = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window);
    const timers = new Map();
    let nextId = 1;
    const arm = timer => {
        timer.native = nativeSet(() => {
            if (paused || !timers.has(timer.id)) return;
            if (!timer.repeat) timers.delete(timer.id);
            else { timer.due = now() + timer.delay; arm(timer); }
            if (typeof timer.fn === 'function') timer.fn(...timer.args);
            else (0, eval)(String(timer.fn));
        }, Math.max(0, timer.due - now()));
    };
    const schedule = (fn, ms, repeat, args) => {
        const delay = Math.max(repeat ? 4 : 0, Number(ms) || 0);
        const timer = { id: nextId++, fn, delay, repeat, args, due: now() + delay, native: null };
        timers.set(timer.id, timer);
        if (!paused) arm(timer);
        return timer.id;
    };
    window.setTimeout = (fn, ms, ...args) => schedule(fn, ms, false, args);
    window.setInterval = (fn, ms, ...args) => schedule(fn, ms, true, args);
    window.clearTimeout = window.clearInterval = id => {
        const timer = timers.get(id);
        if (timer) nativeClear(timer.native);
        timers.delete(id);
    };
    const media = new Set(), contexts = new Set(), resumeMedia = new Set(), resumeContexts = new Set();
    const proto = HTMLMediaElement.prototype, play = proto.play, stop = proto.pause;
    proto.play = function (...args) {
        if (!media.has(this)) {
            media.add(this);
            this.addEventListener('ended', () => { media.delete(this); resumeMedia.delete(this); }, { once: true });
        }
        if (paused) { resumeMedia.add(this); return Promise.resolve(); }
        return play.apply(this, args);
    };
    proto.pause = function (...args) { resumeMedia.delete(this); return stop.apply(this, args); };
    for (const name of ['AudioContext', 'webkitAudioContext']) {
        const Original = window[name];
        if (!Original) continue;
        window[name] = new Proxy(Original, {
            construct(target, args) {
                const context = Reflect.construct(target, args);
                contexts.add(context);
                if (paused) context.suspend().catch(() => {});
                return context;
            }
        });
    }
    function setPaused(value) {
        value = !!value;
        if (paused === value) return;
        if (value) {
            hiddenAt = realNow(); paused = true;
            timers.forEach(timer => nativeClear(timer.native));
            document.documentElement.classList.add('android-paused');
            media.forEach(item => { if (!item.paused && !item.ended) { resumeMedia.add(item); stop.call(item); } });
            contexts.forEach(context => {
                if (context.state === 'running') { resumeContexts.add(context); context.suspend().catch(() => {}); }
            });
            if (window.speechSynthesis) window.speechSynthesis.pause();
        } else {
            excluded += realNow() - hiddenAt; paused = false;
            timers.forEach(arm);
            document.documentElement.classList.remove('android-paused');
            resumeMedia.forEach(item => play.call(item).catch(() => {})); resumeMedia.clear();
            resumeContexts.forEach(context => {
                if (context.state !== 'closed') context.resume().catch(() => {});
            }); resumeContexts.clear();
            if (window.speechSynthesis) window.speechSynthesis.resume();
        }
    }
    const send = data => {
        if (!window.ArhivNative) return false;
        window.ArhivNative.postMessage(JSON.stringify(data)); return true;
    };
    // Native permission only; no storage permission or arbitrary JavascriptInterface.
    navigator.vibrate = pattern => send(Array.isArray(pattern)
        ? { type: 'vibrate', pattern: pattern.slice(0, 8) }
        : { type: 'vibrate', ms: pattern });
    document.addEventListener('click', async event => {
        const anchor = event.target.closest && event.target.closest('a[download]');
        if (!anchor || !anchor.href.startsWith('blob:') || !window.ArhivNative) return;
        event.preventDefault();
        try {
            const blob = await (await fetch(anchor.href)).blob();
            if (blob.size > 1048576) throw new Error('Save exceeds 1 MB');
            const data = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                reader.onerror = reject; reader.readAsDataURL(blob);
            });
            send({ type: 'save', name: anchor.download, data });
        } catch (_) { window.alert('Не удалось экспортировать сохранение. Попробуйте ещё раз.'); }
    }, true);
    document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.android-paused *, .android-paused *::before, .android-paused *::after {' +
            'animation-play-state:paused !important; transition:none !important}';
        document.head.appendChild(style);
    }, { once: true });
    window.ArhivApp = Object.freeze({ setPaused, get paused() { return paused; } });
    // Also handle screen-off/visibility without relying solely on Activity callbacks.
    document.addEventListener('visibilitychange', () => setPaused(document.hidden));
})();
