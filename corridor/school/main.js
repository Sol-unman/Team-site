// DOM-адаптер сцены «Вся школа»: ввод, двери, карта, диагностика. Сюжет и сохранения игры не меняются.
import * as P from './plan.js';
import { SchoolRenderer } from './school.js';
import { drawMinimap } from './minimap.js';
// Прогресс VHS-концовок из игры (только чтение): {part: 'seen'|'clean'}.
function tapeState(part) {
    try { return (JSON.parse(localStorage.getItem('vhsTapeProgress') || '{}') || {})[part] || null; } catch { return null; }
}

const $ = id => document.getElementById(id);
const canvas = $('scene');
const world = P.createWorld();
const camera = { pos: [...P.SPAWN.pos], yaw: P.SPAWN.yaw, pitch: 0 };
let renderer, raf = 0, previous = 0, flashlight = true, forward = 0, strafe = 0, current = null;
let ready = false, lost = false, disposed = false, toastTimer = 0, mapFrame = 0, lastZone = '';
const keys = new Set(), pointers = new Map(), abort = new AbortController();
const on = (node, name, cb, opts = {}) => node.addEventListener(name, cb, { signal: abort.signal, ...opts });
const mapOpen = () => !$('map-panel').hidden;
const paused = () => !$('instructions').hidden || mapOpen();

function clearInput() { keys.clear(); pointers.clear(); forward = strafe = 0; $('stick').style.transform = ''; }
function back() {
    if (window.parent !== window) window.parent.postMessage({ type: 'arhiv-corridor-close' }, location.origin);
    else location.href = '../index.html';
}
function toast(text, ms = 2600) {
    const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function vibrate(ms) { try { navigator.vibrate?.(ms); } catch { /* необязательно */ } }
function help(show) { $('instructions').hidden = !show; $('help').setAttribute('aria-expanded', String(show)); if (show) { clearInput(); document.exitPointerLock?.(); } }
function showMap(show) {
    $('map-panel').hidden = !show; $('map-toggle').setAttribute('aria-pressed', String(show));
    if (show) { clearInput(); document.exitPointerLock?.(); renderCassetteList(); }
}
function renderCassetteList() {
    $('cassette-list').replaceChildren(...world.cassettes.map(c => {
        const card = document.createElement('div'); card.className = 'cassette-card' + (c.seen ? ' seen' : '');
        const title = document.createElement('b'); title.textContent = (c.seen ? '✓ ' : '● ') + `Часть ${c.part} · ${c.title}`;
        const vhs = tapeState(c.part); if (vhs) title.textContent += vhs === 'clean' ? ' · VHS ✓' : ' · VHS ◐';
        const place = document.createElement('span'); place.textContent = '📍 ' + c.place;
        card.append(title, place); return card;
    }));
}
function reset() { camera.pos = [...P.SPAWN.pos]; camera.yaw = P.SPAWN.yaw; camera.pitch = 0; clearInput(); }
function toggleFlashlight() {
    flashlight = !flashlight; $('flashlight').setAttribute('aria-pressed', String(flashlight));
    $('flash-state').textContent = flashlight ? 'включён' : 'выключен';
}
// Главное действие: открыть / закрыть дверь перед игроком или рассмотреть кассету.
function act() {
    if (!ready || paused() || !current) return;
    if (current.kind === 'door') {
        const door = current.item, message = P.toggleDoor(door, camera.pos[0], camera.pos[1]);
        if (message) { toast(message); vibrate(door.locked ? [30, 40, 30] : 25); }
        else vibrate(15);
    } else {
        const c = current.item; c.seen = true;
        toast(`${c.title} · ${c.place}${c.note ? ' — ' + c.note : ''}`, 4200);
    }
    updatePrompt(true);
}
function updatePrompt(force = false) {
    const next = ready && !paused() ? P.focus(world, camera.pos, camera.yaw) : null;
    const same = next?.item === current?.item && next?.kind === current?.kind;
    const state = next?.kind === 'door' ? next.item.target : next ? 2 : -1;
    if (same && !force && state === updatePrompt.state) return;
    current = next; updatePrompt.state = state;
    const prompt = $('prompt'), action = $('action');
    if (!next) { prompt.hidden = true; action.hidden = true; return; }
    let label, title, detail;
    if (next.kind === 'door') {
        const d = next.item, room = P.zoneById[d.room].name, here = P.zoneAt(world, camera.pos[0], camera.pos[1]);
        const name = d.locked ? 'Выход на улицу' : here?.id === d.room ? 'Дверь в коридор' : room;
        label = d.locked ? 'Заперто' : d.target > 0.5 ? 'Закрыть' : 'Открыть';
        title = `${name}`; detail = d.locked ? 'дверь заперта' : d.target > 0.5 ? 'дверь открыта' : 'дверь закрыта';
        action.className = 'button action' + (d.locked ? ' locked' : d.target > 0.5 ? ' close' : '');
    } else {
        const c = next.item; label = 'Рассмотреть'; title = c.title; detail = c.place + (c.seen ? ' · найдена' : '');
        action.className = 'button action';
    }
    prompt.replaceChildren(document.createTextNode(title), Object.assign(document.createElement('small'), { textContent: `${detail} · E` }));
    prompt.hidden = false; action.textContent = label; action.hidden = false;
}

// ---------- кнопки ----------
on($('back'), 'click', back);
on($('corridor'), 'click', () => { location.href = 'index.html'; });
on($('retry'), 'click', () => location.reload());
on($('help'), 'click', () => help($('instructions').hidden));
on($('dismiss-help'), 'click', () => help(false));
on($('reset'), 'click', () => { reset(); help(false); });
on($('flashlight'), 'click', toggleFlashlight);
on($('action'), 'click', act);
on($('map-toggle'), 'click', () => showMap(!mapOpen()));
on($('map-close'), 'click', () => showMap(false));
on($('minimap'), 'click', () => showMap(true));

// ---------- клавиатура ----------
const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyF', 'KeyR', 'KeyE', 'KeyM', 'Space', 'Escape', 'ShiftLeft', 'ShiftRight'];
on(window, 'keydown', event => {
    if (event.target instanceof HTMLButtonElement && ['Enter', 'Space'].includes(event.code)) return;
    if (GAME_KEYS.includes(event.code)) event.preventDefault();
    if (event.code === 'Escape') {
        if (mapOpen()) showMap(false); else if (!$('instructions').hidden) help(false); else if (!document.pointerLockElement) back();
    }
    if (!event.repeat) {
        if (event.code === 'KeyF') toggleFlashlight();
        if (event.code === 'KeyR') reset();
        if (event.code === 'KeyM') showMap(!mapOpen());
        if (event.code === 'KeyE' || event.code === 'Space') act();
    }
    keys.add(event.code);
});
on(window, 'keyup', event => keys.delete(event.code));
on(window, 'blur', clearInput);
on(document, 'visibilitychange', () => { clearInput(); previous = 0; });

// ---------- осмотр и касания ----------
function look(dx, dy, scale) {
    camera.yaw = (camera.yaw + dx * scale) % (Math.PI * 2);
    camera.pitch = Math.max(-1.35, Math.min(1.35, camera.pitch - dy * scale));
}
on(canvas, 'contextmenu', event => event.preventDefault());
on(canvas, 'pointerdown', event => {
    if (!ready || paused()) return;
    canvas.focus({ preventScroll: true });
    if (event.pointerType === 'mouse') {
        if (document.pointerLockElement === canvas) { act(); return; } // щелчок в захвате — действие
        canvas.requestPointerLock?.()?.catch?.(() => {});
    }
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { kind: 'look', x: event.clientX, y: event.clientY, x0: event.clientX, y0: event.clientY, t: performance.now() });
});
on(canvas, 'pointermove', event => {
    if (!ready || paused()) return;
    if (document.pointerLockElement === canvas) look(event.movementX, event.movementY, 0.0028);
    else {
        const p = pointers.get(event.pointerId); if (!p || p.kind !== 'look') return;
        look(event.clientX - p.x, event.clientY - p.y, event.pointerType === 'mouse' ? 0.0045 : 0.0058);
        p.x = event.clientX; p.y = event.clientY;
    }
});
const joystick = $('joystick');
function moveStick(event) {
    const box = joystick.getBoundingClientRect();
    let x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top - box.height / 2;
    const max = box.width * 0.31, k = Math.min(1, max / Math.max(Math.hypot(x, y), 1)); x *= k; y *= k;
    strafe = x / max; forward = -y / max; $('stick').style.transform = `translate(${x}px,${y}px)`;
}
on(joystick, 'pointerdown', event => {
    if ([...pointers.values()].some(p => p.kind === 'move')) return;
    joystick.setPointerCapture(event.pointerId); pointers.set(event.pointerId, { kind: 'move' }); moveStick(event);
});
on(joystick, 'pointermove', event => { if (pointers.get(event.pointerId)?.kind === 'move') moveStick(event); });
for (const target of [canvas, joystick]) for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(target, name, event => {
    const p = pointers.get(event.pointerId);
    if (p?.kind === 'move') { forward = strafe = 0; $('stick').style.transform = ''; }
    // Короткое касание сцены (без поворота) по двери — тоже открывает её.
    if (name === 'pointerup' && p?.kind === 'look' && event.pointerType !== 'mouse'
        && Math.hypot(event.clientX - p.x0, event.clientY - p.y0) < 10 && performance.now() - p.t < 300) act();
    pointers.delete(event.pointerId);
});

// ---------- цикл ----------
function fail(error) {
    console.error(error); ready = false; cancelAnimationFrame(raf); clearInput();
    $('status').hidden = false; $('status').classList.add('error'); $('status').querySelector('h1').textContent = 'Школа пока недоступна';
    const message = error instanceof Error ? error.message : String(error);
    $('progress').textContent = /[А-Яа-яЁё]/.test(message) ? message : 'Не удалось открыть 3D-школу. Обновите браузер или Android System WebView.';
    for (const id of ['controls', 'crosshair', 'minimap', 'prompt']) $(id).hidden = true;
    $('retry').hidden = false;
}
on(canvas, 'webglcontextlost', event => { event.preventDefault(); lost = true; fail(new Error('Графический контекст потерян. Закройте тяжёлые приложения и попробуйте снова.')); });
function resize() {
    const scale = Math.min(devicePixelRatio || 1, 1.5, 1440 / Math.max(innerWidth, innerHeight));
    const w = Math.max(1, Math.round(innerWidth * scale)), h = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}
on(window, 'resize', () => { resize(); clearInput(); previous = 0; });
function androidPaused() { try { return parent.document.documentElement.classList.contains('android-paused'); } catch { return false; } }
function frame(time) {
    if (!ready || lost || disposed) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || androidPaused()) { previous = 0; clearInput(); return; }
    const dt = previous ? Math.min((time - previous) / 1000, 0.05) : 0; previous = time;
    const up = keys.has('KeyW') || keys.has('ArrowUp'), down = keys.has('KeyS') || keys.has('ArrowDown');
    const right = keys.has('KeyD') || keys.has('ArrowRight'), left = keys.has('KeyA') || keys.has('ArrowLeft');
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(forward, strafe) > 0.97;
    if (!paused()) P.move(world, camera.pos, camera.yaw, forward + Number(up) - Number(down), strafe + Number(right) - Number(left), dt, run ? 3.6 : 2.4);
    P.animateDoors(world.doors, dt);
    for (const c of P.markSeen(world, camera.pos)) toast(`Найдена ${c.title} · ${c.place}`, 3200);
    const zone = P.zoneAt(world, camera.pos[0], camera.pos[1])?.name || 'Школа';
    if (zone !== lastZone) { lastZone = zone; $('zone-name').textContent = `${zone} · 1 этаж`; }
    updatePrompt();
    try { renderer.draw(camera, flashlight, time / 1000, current); }
    catch (error) { fail(new Error('Ошибка отрисовки. Попробуйте обновить браузер или Android System WebView.')); return; }
    if (mapOpen()) drawMinimap($('bigmap'), world, camera, { full: true, time: time / 1000 });
    else if (++mapFrame % 3 === 0) drawMinimap($('minimap'), world, camera, { time: time / 1000 });
}
function start() {
    if (!canvas.getContext('webgl2')) throw new Error('Для 3D нужен WebGL2. Обновите браузер или Android System WebView и включите аппаратное ускорение. Игра остаётся доступна по кнопке «В игру».');
    renderer = new SchoolRenderer(canvas, world); resize(); ready = true;
    for (const id of ['controls', 'crosshair', 'minimap']) $(id).hidden = false;
    $('status').hidden = true;
    // Диагностика только для чтения — для браузерных проверок.
    Object.defineProperty(window, 'schoolDiagnostics', { configurable: true, get: () => ({
        ready, lost, frames: renderer?.frames ?? 0, position: [...camera.pos], yaw: camera.yaw, flashlight,
        zone: P.zoneAt(world, camera.pos[0], camera.pos[1])?.id ?? null,
        doors: world.doors.filter(d => d.hasLeaf).map(d => ({ room: d.room, open: d.open, locked: Boolean(d.locked) })),
        focus: current ? { kind: current.kind, id: current.kind === 'door' ? current.item.room : current.item.date } : null,
        cassettes: world.cassettes.map(c => ({ date: c.date, seen: c.seen })), width: canvas.width, height: canvas.height }) });
    canvas.focus({ preventScroll: true }); raf = requestAnimationFrame(frame);
}
on(window, 'pagehide', () => { disposed = true; ready = false; cancelAnimationFrame(raf); abort.abort(); renderer?.dispose(); renderer = undefined; });
try { start(); } catch (error) { if (!disposed) fail(error); }
