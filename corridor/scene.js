// DOM/fetch/input adapter only. Rendering, model/material loading and movement are Rust.
const $ = id => document.getElementById(id);
const canvas = $('scene');
let renderer, raf = 0, previous = 0, flashlight = true, forward = 0, strafe = 0;
let ready = false, lost = false, disposed = false;
const keys = new Set(), pointers = new Map();
const abort = new AbortController();
const events = { signal: abort.signal };
const listeners = (node, name, callback, options = {}) => node.addEventListener(name, callback, { ...events, ...options });
function clearInput() { keys.clear(); pointers.clear(); forward = strafe = 0; $('stick').style.transform = ''; }
function back() {
    if (window.parent !== window) window.parent.postMessage({ type: 'arhiv-corridor-close' }, location.origin);
    else location.href = '../index.html';
}
listeners($('back'), 'click', back);
listeners($('retry'), 'click', () => location.reload());
listeners($('school'), 'click', () => { location.href = 'school.html'; });
function help(show) { $('instructions').hidden = !show; $('help').setAttribute('aria-expanded', String(show)); if (show) { clearInput(); document.exitPointerLock?.(); } }
listeners($('help'), 'click', () => help($('instructions').hidden));
listeners($('dismiss-help'), 'click', () => help(false));
listeners($('reset'), 'click', () => { renderer?.reset(); clearInput(); help(false); });
function toggleFlashlight() { flashlight = !flashlight; $('flashlight').setAttribute('aria-pressed', String(flashlight)); $('flash-state').textContent = flashlight ? 'включён' : 'выключен'; }
listeners($('flashlight'), 'click', toggleFlashlight);
listeners(window, 'keydown', event => {
    if (event.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(event.code)) return;
    if (['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyF','KeyR','Escape'].includes(event.code)) event.preventDefault();
    if (event.code === 'Escape') { if (!$('instructions').hidden) help(false); else if (!document.pointerLockElement) back(); }
    if (event.code === 'KeyF' && !event.repeat) toggleFlashlight();
    if (event.code === 'KeyR' && !event.repeat) renderer?.reset();
    keys.add(event.code);
});
listeners(window, 'keyup', event => keys.delete(event.code));
listeners(window, 'blur', clearInput);
listeners(document, 'visibilitychange', () => { clearInput(); previous = 0; });
listeners(canvas, 'contextmenu', event => event.preventDefault());
listeners(canvas, 'pointerdown', event => {
    if (!ready || !$('instructions').hidden) return;
    canvas.focus({ preventScroll: true });
    if (event.pointerType === 'mouse') { canvas.requestPointerLock?.()?.catch?.(() => {}); }
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { kind: 'look', x: event.clientX, y: event.clientY });
});
listeners(canvas, 'pointermove', event => {
    if (!ready || !$('instructions').hidden) return;
    if (document.pointerLockElement === canvas) renderer.look(event.movementX, event.movementY);
    else { const p = pointers.get(event.pointerId); if (!p) return;
        renderer.look(event.clientX - p.x, event.clientY - p.y); p.x = event.clientX; p.y = event.clientY;
    }
});
const joystick = $('joystick');
function moveStick(event) { const box = joystick.getBoundingClientRect();
    let x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height / 2;
    const max = box.width * .31, scale = Math.min(1, max / Math.max(Math.hypot(x,y), 1)); x *= scale; y *= scale;
    strafe = x / max; forward = -y / max; $('stick').style.transform = `translate(${x}px,${y}px)`;
}
listeners(joystick, 'pointerdown', event => {
    if ([...pointers.values()].some(p => p.kind === 'move')) return;
    joystick.setPointerCapture(event.pointerId); pointers.set(event.pointerId, { kind: 'move' }); moveStick(event);
});
listeners(joystick, 'pointermove', event => { if (pointers.get(event.pointerId)?.kind === 'move') moveStick(event); });
for (const target of [canvas, joystick]) for (const name of ['pointerup','pointercancel','lostpointercapture']) listeners(target, name, event => {
    if (pointers.get(event.pointerId)?.kind === 'move') { forward = strafe = 0; $('stick').style.transform = ''; }
    pointers.delete(event.pointerId);
});
function fail(error) {
    console.error(error); ready = false; cancelAnimationFrame(raf); clearInput();
    $('status').hidden = false; $('status').classList.add('error'); $('status').querySelector('h1').textContent = 'Коридор пока недоступен';
    const message = error instanceof Error ? error.message : String(error);
    $('progress').textContent = /[А-Яа-яЁё]/.test(message) ? message : 'Не удалось открыть 3D-коридор. Попробуйте снова или обновите браузер / Android System WebView.';
    $('retry').hidden = false; $('controls').hidden = true; $('crosshair').hidden = true;
}
listeners(canvas, 'webglcontextlost', event => { event.preventDefault(); lost = true; fail(new Error('Графический контекст потерян. Закройте тяжёлые приложения и попробуйте снова.')); });
function resize() { const scale = Math.min(devicePixelRatio || 1, 1.5, 1440 / Math.max(innerWidth, innerHeight));
    const w = Math.max(1, Math.round(innerWidth * scale)), h = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
listeners(window, 'resize', () => { resize(); clearInput(); previous = 0; });
function androidPaused() { try { return parent.document.documentElement.classList.contains('android-paused'); } catch { return false; } }
function frame(time) {
    if (!ready || lost || disposed) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || androidPaused()) { previous = 0; clearInput(); return; }
    const dt = previous ? Math.min((time-previous)/1000,.05) : 0; previous = time;
    const up = keys.has('KeyW') || keys.has('ArrowUp'), down = keys.has('KeyS') || keys.has('ArrowDown');
    const right = keys.has('KeyD') || keys.has('ArrowRight'), left = keys.has('KeyA') || keys.has('ArrowLeft');
    const canMove = $('instructions').hidden;
    try { renderer.frame(dt, canMove ? forward + Number(up) - Number(down) : 0, canMove ? strafe + Number(right) - Number(left) : 0, flashlight, time/1000); }
    catch (error) { fail(new Error('Ошибка отрисовки. Попробуйте обновить браузер или Android System WebView.')); }
}
async function get(path, type) { const response = await fetch(path, { signal: abort.signal }); if (!response.ok) throw new Error('Не удалось загрузить файлы коридора. Проверьте соединение и попробуйте снова.'); return type === 'text' ? response.text() : new Uint8Array(await response.arrayBuffer()); }
async function start() {
    // Fail before downloading model/materials on unsupported devices.
    if (!canvas.getContext('webgl2')) throw new Error('Для 3D нужен WebGL2. Обновите браузер или Android System WebView и включите аппаратное ускорение. Игра остаётся доступна по кнопке «В игру».');
    const [{ default: init, Renderer }, model, lightmap, config] = await Promise.all([import('./pkg/corridor.js'),get('./scene/corridor.glb'),get('./scene/lightmap.png'),get('./scene/scene.json','text')]);
    $('progress').textContent = 'Собираем свет и тени…';
    await init(); if (disposed) return;
    renderer = new Renderer(canvas, model, lightmap, config); resize(); ready = true;
    $('status').hidden = true; $('controls').hidden = false; $('crosshair').hidden = false;
    // A read-only diagnostic used by browser acceptance tests, not a fake renderer.
    Object.defineProperty(window, 'corridorDiagnostics', { configurable: true, get: () => ({ ready, frames: renderer?.frames() ?? 0, position: renderer ? Array.from(renderer.position()) : [], orientation: renderer ? Array.from(renderer.orientation()) : [], flashlight, width: canvas.width, height: canvas.height, lost }) });
    canvas.focus({ preventScroll: true }); raf = requestAnimationFrame(frame);
}
listeners(window, 'pagehide', () => { disposed = true; ready = false; cancelAnimationFrame(raf); abort.abort(); renderer?.free(); renderer = undefined; });
start().catch(error => { if (!disposed) fail(error); });
