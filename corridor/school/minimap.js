// 2D-план 1 этажа в стиле «Карты школы»: комнаты, двери, кассеты и игрок.
import { ZONES, WIDTH, DEPTH, doorLeaves } from './plan.js';

const STYLE = {
    corridor: '#22364a', room: '#11223a', hall: '#11223a', lobby: '#11223a', stairs: '#11223a', basement: '#2a0d14',
    border: '#5a7590', basementBorder: '#c0475a', text: '#c9d6e6', bg: '#0a1020',
};
export function drawMinimap(canvas, world, camera, { full = false, time = 0 } = {}) {
    const dpr = Math.min(devicePixelRatio || 1, 2), box = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width * dpr)), h = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.fillStyle = STYLE.bg; g.fillRect(0, 0, w, h);
    const pad = (full ? 18 : 6) * dpr;
    let scale, ox, oy;
    if (full) { scale = Math.min((w - pad * 2) / WIDTH, (h - pad * 2) / DEPTH); ox = (w - WIDTH * scale) / 2; oy = (h - DEPTH * scale) / 2; }
    else { scale = 3.2 * dpr; ox = w / 2 - camera.pos[0] * scale; oy = h / 2 - camera.pos[1] * scale; } // мини — следует за игроком
    const X = x => ox + x * scale, Y = y => oy + y * scale;
    // Коридоры одной заливкой, затем комнаты рамками.
    g.fillStyle = STYLE.corridor; for (const [x0, y0, x1, y1] of ZONES[0].rects) g.fillRect(X(x0), Y(y0), (x1 - x0) * scale, (y1 - y0) * scale);
    for (const z of ZONES.slice(1)) for (const [x0, y0, x1, y1] of z.rects) {
        const inset = 0.3 * scale, basement = z.kind === 'basement';
        g.fillStyle = STYLE[z.kind]; g.strokeStyle = basement ? STYLE.basementBorder : STYLE.border; g.lineWidth = Math.max(1, 0.12 * scale);
        g.setLineDash(basement ? [4 * dpr, 3 * dpr] : []);
        g.fillRect(X(x0) + inset, Y(y0) + inset, (x1 - x0) * scale - inset * 2, (y1 - y0) * scale - inset * 2);
        g.strokeRect(X(x0) + inset, Y(y0) + inset, (x1 - x0) * scale - inset * 2, (y1 - y0) * scale - inset * 2);
        g.setLineDash([]);
        if (full || scale > 2.5 * dpr) {
            const vertical = (y1 - y0) > (x1 - x0) * 1.8, size = Math.max(9 * dpr, Math.min(1.25 * scale, 15 * dpr));
            g.save(); g.translate(X((x0 + x1) / 2), Y((y0 + y1) / 2)); if (vertical) g.rotate(-Math.PI / 2);
            g.fillStyle = basement ? '#ff8b98' : STYLE.text; g.font = `600 ${size}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(z.name, 0, (z.kind === 'hall' || z.id === 'it' || z.id === 'c108' || basement) && !vertical ? -size * 1.4 : 0); g.restore();
        }
    }
    // Двери: зелёная — открыта, серая — закрыта, красная — заперта.
    for (const d of world.doors) {
        if (!d.hasLeaf) continue;
        g.strokeStyle = d.locked ? '#e0505e' : d.open > 0.5 ? '#6ee08f' : '#a8b4c0'; g.lineWidth = Math.max(2, 0.22 * scale); g.beginPath();
        for (const [hx, hy, ex, ey] of doorLeaves(d)) { g.moveTo(X(hx), Y(hy)); g.lineTo(X(ex), Y(ey)); }
        g.stroke();
    }
    for (const c of world.cassettes) {
        const r = Math.max(5 * dpr, 1.1 * scale), x = X(c.at[0]), y = Y(c.at[1]);
        g.fillStyle = c.seen ? '#6b5320' : '#f0b33a'; g.globalAlpha = c.seen ? 0.85 : 0.75 + 0.25 * Math.sin(time * 3);
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        g.fillStyle = '#ffd98a'; g.font = `700 ${Math.max(8 * dpr, r * 0.75)}px monospace`; g.textAlign = 'center'; g.textBaseline = 'top';
        g.fillText(c.seen ? '✓ ' + c.date : c.date, x, y + r + 2 * dpr);
    }
    // Игрок: стрелка по направлению взгляда.
    const px = X(camera.pos[0]), py = Y(camera.pos[1]), s = (full ? 9 : 7) * dpr;
    g.save(); g.translate(px, py); g.rotate(camera.yaw);
    g.fillStyle = '#ff4d8d'; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr;
    g.beginPath(); g.moveTo(0, -s * 1.3); g.lineTo(s * 0.8, s); g.lineTo(0, s * 0.45); g.lineTo(-s * 0.8, s); g.closePath(); g.fill(); g.stroke(); g.restore();
    if (full) { g.fillStyle = '#7f93a8'; g.font = `600 ${11 * dpr}px Arial`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('ПЛАН 1 ЭТАЖА', w / 2, h - 3 * dpr); }
}
