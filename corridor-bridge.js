// Намеренно очень маленький размер: модель, Wasm, CSS и текстуры не загружаются до нажатия кнопки DEV.
(() => {
    'use strict';
    let overlay = null, previousFocus = null, previousOverflow = '';
    const inertState = new Map();
    function close() {
        if (!overlay) return;
        overlay.remove(); overlay = null;
        inertState.forEach((value, node) => { node.inert = value; }); inertState.clear();
        setCorridorAudio(false);
        document.documentElement.style.overflow = previousOverflow;
        openDevPanel();
        previousFocus?.focus({ preventScroll: true });
    }
    // Общий оверлей для 3D-сцен: ночной коридор (Rust) и вся школа (JS, двери и карта).
    function open(src, label, title) {
        if (overlay) return;
        previousFocus = document.activeElement;
        closeDevPanel();
        setCorridorAudio(true);
        overlay = document.createElement('div');
        overlay.id = 'rust-corridor-overlay'; overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', label);
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#080e11;';
        const frame = document.createElement('iframe'); frame.title = title;
        frame.style.cssText = 'display:block;width:100%;height:100%;border:0;';
        frame.src = src;
        overlay.append(frame);
        for (const node of document.body.children) { inertState.set(node, node.inert); node.inert = true; }
        document.documentElement.append(overlay);
        previousOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        frame.addEventListener('load', () => frame.contentWindow?.focus(), { once: true });
    }
    window.openRustCorridor = () => open('corridor/index.html', 'Ночной коридор — 3D-лаборатория', 'Ночной школьный коридор');
    window.openSchool3D = () => open('corridor/school.html', 'Вся школа — 3D-план 1 этажа', 'Школа: первый этаж, двери и карта');
    // Обе сцены (и переход «Коридор» ⇄ «Вся школа» внутри iframe) закрываются одним сообщением.
    window.addEventListener('message', event => {
        if (overlay && event.origin === location.origin && event.source === overlay.firstElementChild.contentWindow && event.data?.type === 'arhiv-corridor-close') close();
    });
})();
