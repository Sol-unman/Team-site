// Deliberately tiny: no model, Wasm, CSS or texture request until the DEV action.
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
    window.openRustCorridor = () => {
        if (overlay) return;
        previousFocus = document.activeElement;
        closeDevPanel();
        setCorridorAudio(true);
        overlay = document.createElement('div');
        overlay.id = 'rust-corridor-overlay'; overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Ночной коридор — 3D-лаборатория');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#080e11;';
        const frame = document.createElement('iframe'); frame.title = 'Ночной школьный коридор';
        frame.style.cssText = 'display:block;width:100%;height:100%;border:0;';
        frame.src = 'corridor/index.html';
        overlay.append(frame);
        for (const node of document.body.children) { inertState.set(node, node.inert); node.inert = true; }
        document.documentElement.append(overlay);
        previousOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        frame.addEventListener('load', () => frame.contentWindow?.focus(), { once: true });
    };
    window.addEventListener('message', event => {
        if (overlay && event.origin === location.origin && event.source === overlay.firstElementChild.contentWindow && event.data?.type === 'arhiv-corridor-close') close();
    });
})();
