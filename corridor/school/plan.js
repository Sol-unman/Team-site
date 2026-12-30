// План 1 этажа школы (по «Карте школы» из VHS-концовок) и логика без DOM:
// растр зон, стены, двери, коллизии. Единицы — метры. План: x → вправо, y → вниз (в 3D это z).
export const CELL = 0.5;
export const WIDTH = 75, DEPTH = 45, WALL_H = 3.2, WALL_T = 0.2, EYE = 1.68, RADIUS = 0.25;

// kind: corridor | room | hall | lobby | stairs | basement
export const ZONES = [
    { id: 'corridor', name: 'Коридор', kind: 'corridor', rects: [[7, 6, 68, 9], [7, 21, 68, 24], [7, 36, 68, 39], [7, 6, 10, 39], [36, 6, 39, 39], [65, 6, 68, 39]] },
    { id: 'locker', name: 'Раздевалка', kind: 'room', rects: [[10, 0, 36, 6]] },
    { id: 'teachers', name: 'Учительская', kind: 'room', rects: [[39, 0, 65, 6]] },
    { id: 'stairs', name: 'Лестница', kind: 'stairs', rects: [[0, 9, 7, 36]] },
    { id: 'gym', name: 'Спортзал', kind: 'hall', rects: [[10, 9, 36, 21]] },
    { id: 'assembly', name: 'Актовый зал', kind: 'hall', rects: [[39, 9, 65, 21]] },
    { id: 'c107', name: 'Каб. 107', kind: 'room', rects: [[10, 24, 23, 36]] },
    { id: 'c108', name: 'Каб. 108', kind: 'room', rects: [[23, 24, 36, 36]] },
    { id: 'it', name: 'Информатика', kind: 'room', rects: [[39, 24, 52, 36]] },
    { id: 'canteen', name: 'Столовая', kind: 'room', rects: [[52, 24, 65, 36]] },
    { id: 'basement', name: 'Подвал', kind: 'basement', rects: [[68, 9, 75, 36]] },
    { id: 'wardrobe', name: 'Гардероб', kind: 'room', rects: [[10, 39, 33, 45]] },
    { id: 'entrance', name: 'Вход', kind: 'lobby', rects: [[33, 39, 41, 45]] },
    { id: 'medical', name: 'Медпункт', kind: 'room', rects: [[41, 39, 65, 45]] },
];

// Проём: axis 'x' — стена вдоль x на линии y=at; 'y' — стена вдоль y на линии x=at.
// door:false — открытый проём без створки. locked — текст вместо открытия.
export const DOORS = [
    { room: 'locker', axis: 'x', at: 6, from: 22.25, to: 23.75 },
    { room: 'teachers', axis: 'x', at: 6, from: 51.25, to: 52.75 },
    { room: 'gym', axis: 'x', at: 21, from: 16.25, to: 17.75 },
    { room: 'gym', axis: 'x', at: 9, from: 29.25, to: 30.75 },
    { room: 'assembly', axis: 'x', at: 21, from: 51.25, to: 52.75 },
    { room: 'c107', axis: 'x', at: 24, from: 16.25, to: 17.75 },
    { room: 'c108', axis: 'x', at: 24, from: 29.25, to: 30.75 },
    { room: 'it', axis: 'x', at: 24, from: 45.25, to: 46.75 },
    { room: 'canteen', axis: 'x', at: 24, from: 58.25, to: 59.75 },
    { room: 'stairs', axis: 'y', at: 7, from: 22.25, to: 23.75 },
    { room: 'basement', axis: 'y', at: 68, from: 28.25, to: 29.75, basement: true },
    { room: 'wardrobe', axis: 'x', at: 39, from: 21.25, to: 22.75 },
    { room: 'medical', axis: 'x', at: 39, from: 53.25, to: 54.75 },
    { room: 'entrance', axis: 'x', at: 39, from: 35, to: 39.5, door: false },
    { room: 'entrance', axis: 'x', at: 45, from: 36.25, to: 38.75, locked: 'Ночью школа заперта. Выход только через «В игру».' },
];

// Кассеты из SCHOOL_TAPES в index.html: часть, дата, название, место, описание, точка на плане.
export const CASSETTES = [
    { part: 1, date: '11.08', title: 'Кассета 11.08', room: 'it', place: 'Кабинет информатики', at: [45.5, 31], note: 'Первая запись из архива. С неё всё началось.' },
    { part: 2, date: '12.08', title: 'Поиски', room: 'assembly', place: 'Актовый зал', at: [52, 15], note: 'Вторая кассета: поиски по всей школе.' },
    { part: 3, date: '13.08', title: 'Возвращение', room: 'c108', place: 'Кабинет 108', at: [29.5, 31], note: 'Ваня в кабинете 108: клоны Санжи и исследователя, Фог и лазеры Славы.' },
    { part: 4, date: '14.08', title: 'Сверхзвук', room: 'gym', place: 'Коридоры и спортзал', at: [23, 15], note: 'Тимур убегает от Фога через всю школу: погоня, мини-игра, захват и перестрелка.' },
    { part: 5, date: '15.08', title: 'Зритель', room: 'basement', place: 'Подвал', at: [71.5, 29], note: 'Битва «Все против двоих»: Тимур и Ваня против Санжи, Арсалана и Артёма. Продержись 1:36.' },
];

export const SPAWN = { pos: [37.5, 43], yaw: 0 };
export const zoneById = Object.fromEntries(ZONES.map((z, i) => [z.id, { ...z, index: i }]));

// ---------- растр ----------
export function rasterize() {
    const w = Math.round(WIDTH / CELL), h = Math.round(DEPTH / CELL), grid = new Int16Array(w * h).fill(-1);
    ZONES.forEach((zone, index) => {
        for (const [x0, y0, x1, y1] of zone.rects)
            for (let y = Math.round(y0 / CELL); y < Math.round(y1 / CELL); y++)
                for (let x = Math.round(x0 / CELL); x < Math.round(x1 / CELL); x++) {
                    if (grid[y * w + x] !== -1 && grid[y * w + x] !== index) throw new Error(`Зоны пересекаются: ${zone.id}`);
                    grid[y * w + x] = index;
                }
    });
    return { w, h, grid, at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? -1 : grid[y * w + x] };
}

// ---------- стены ----------
// Сегменты на линиях раздела зон, минус дверные проёмы. a / b — зоны по обе стороны (-1 — улица).
// Для axis 'x': a — сверху (меньший y), b — снизу. Для axis 'y': a — слева, b — справа.
function subtract(segment, cuts) {
    let pieces = [[segment.from, segment.to]];
    for (const [c0, c1] of cuts) pieces = pieces.flatMap(([p0, p1]) => {
        if (c1 <= p0 || c0 >= p1) return [[p0, p1]];
        return [[p0, Math.min(p1, c0)], [Math.max(p0, c1), p1]].filter(([u, v]) => v - u > 1e-6);
    });
    return pieces.map(([from, to]) => ({ ...segment, from, to }));
}
export function buildWalls(raster = rasterize()) {
    const { w, h, at } = raster, raw = [];
    const push = (axis, line, i, a, b) => {
        const last = raw[raw.length - 1], from = i * CELL;
        if (last && last.axis === axis && last.at === line && last.a === a && last.b === b && Math.abs(last.to - from) < 1e-6) last.to = from + CELL;
        else raw.push({ axis, at: line, from, to: from + CELL, a, b });
    };
    for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) {
        const a = at(x, y - 1), b = at(x, y); if (a !== b) push('x', y * CELL, x, a, b);
    }
    for (let x = 0; x <= w; x++) for (let y = 0; y < h; y++) {
        const a = at(x - 1, y), b = at(x, y); if (a !== b) push('y', x * CELL, y, a, b);
    }
    return raw.flatMap(s => subtract(s, DOORS.filter(d => d.axis === s.axis && Math.abs(d.at - s.at) < 1e-6).map(d => [d.from, d.to])));
}
export function wallBox(s) { // AABB [x0, y0, x1, y1] на плане
    const t = WALL_T / 2;
    return s.axis === 'x' ? [s.from - t, s.at - t, s.to + t, s.at + t] : [s.at - t, s.from - t, s.at + t, s.to + t];
}

// ---------- двери ----------
export function createDoors(raster = rasterize()) {
    const room = id => zoneById[id].index;
    return DOORS.map((d, i) => {
        const mid = (d.from + d.to) / 2, probe = d.at + CELL / 2;
        const cell = v => Math.floor(v / CELL);
        const after = d.axis === 'x' ? raster.at(cell(mid), cell(probe)) : raster.at(cell(probe), cell(mid));
        const side = after === room(d.room) ? 1 : -1; // в какую сторону от линии комната
        const width = d.to - d.from;
        return { ...d, index: i, side, width, leaves: width > 1.8 ? 2 : 1, hasLeaf: d.door !== false,
            open: d.door === false ? 1 : 0, target: d.door === false ? 1 : 0,
            center: d.axis === 'x' ? [mid, d.at] : [d.at, mid] };
    });
}
// Полотна двери как отрезки на плане: [[hx, hy, ex, ey], ...] с учётом угла открытия.
export function doorLeaves(door) {
    if (!door.hasLeaf) return [];
    const theta = door.open * Math.PI / 2 * 0.95, s = door.side, out = [];
    const leafW = door.width / door.leaves;
    const leaf = (hinge, dir) => { // dir: +1 — полотно идёт вдоль +оси, -1 — против
        const ux = door.axis === 'x' ? dir * Math.cos(theta) : s * Math.sin(theta);
        const uy = door.axis === 'x' ? s * Math.sin(theta) : dir * Math.cos(theta);
        const [hx, hy] = door.axis === 'x' ? [hinge, door.at] : [door.at, hinge];
        out.push([hx, hy, hx + ux * leafW, hy + uy * leafW]);
    };
    leaf(door.from, 1); if (door.leaves === 2) leaf(door.to, -1);
    return out;
}
function segmentDistance(px, py, [ax, ay, bx, by]) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
    const cx = ax + dx * t, cy = ay + dy * t;
    return { d: Math.hypot(px - cx, py - cy), cx, cy };
}
// Можно ли закрыть дверь, не прищемив игрока.
export function canClose(door, x, y) {
    if (!door.hasLeaf) return false;
    const ex = door.axis === 'x' ? [door.from, door.at, door.to, door.at] : [door.at, door.from, door.at, door.to];
    if (segmentDistance(x, y, ex).d < RADIUS + 0.12) return false;
    const along = door.axis === 'x' ? x - door.from : y - door.from;
    const across = (door.axis === 'x' ? y - door.at : x - door.at) * door.side;
    return !(across > -RADIUS && across < door.width / door.leaves + RADIUS && along > -RADIUS && along < door.width + RADIUS);
}
// Переключить дверь. Возвращает текст-подсказку или null.
export function toggleDoor(door, x, y) {
    if (!door.hasLeaf) return null;
    if (door.locked) return door.locked;
    if (door.target > 0.5) { if (!canClose(door, x, y)) return 'Отойдите от двери, чтобы закрыть её'; door.target = 0; }
    else door.target = 1;
    return null;
}
export function animateDoors(doors, dt) {
    for (const d of doors) if (d.hasLeaf && d.open !== d.target) {
        const step = dt / 0.6; d.open = d.target > d.open ? Math.min(d.target, d.open + step) : Math.max(d.target, d.open - step);
    }
}

// ---------- движение ----------
export function createWorld() {
    const raster = rasterize(), walls = buildWalls(raster), doors = createDoors(raster);
    const props = furniture();
    return { raster, walls, props, boxes: [...walls.map(wallBox), ...props.map(p => p.box)], doors, cassettes: CASSETTES.map(c => ({ ...c, seen: false })) };
}
function hitsBox(x, y, boxes) {
    for (const [x0, y0, x1, y1] of boxes) if (x > x0 - RADIUS && x < x1 + RADIUS && y > y0 - RADIUS && y < y1 + RADIUS) return true;
    return false;
}
function pushFromDoors(pos, doors) {
    for (const door of doors) {
        if (Math.abs(door.center[0] - pos[0]) > 4 || Math.abs(door.center[1] - pos[1]) > 4) continue;
        for (const leaf of doorLeaves(door)) {
            const { d, cx, cy } = segmentDistance(pos[0], pos[1], leaf), min = RADIUS + 0.04;
            if (d < min) {
                const nx = d > 1e-5 ? (pos[0] - cx) / d : 0, ny = d > 1e-5 ? (pos[1] - cy) / d : 1;
                pos[0] = cx + nx * min; pos[1] = cy + ny * min;
            }
        }
    }
}
// pos — [x, y] плана, yaw — радианы (0 — на север, к -y). Скользит вдоль стен.
export function move(world, pos, yaw, forward, strafe, dt, speed = 2.4) {
    let f = Math.max(-1, Math.min(1, forward)), s = Math.max(-1, Math.min(1, strafe));
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    dt = Math.min(dt, 0.05); if (!len) return pos;
    const fx = Math.sin(yaw), fy = -Math.cos(yaw), rx = Math.cos(yaw), ry = Math.sin(yaw);
    const dx = (fx * f + rx * s) * speed * dt, dy = (fy * f + ry * s) * speed * dt;
    const near = world.boxes.filter(([x0, y0, x1, y1]) => x1 > pos[0] - 2 && x0 < pos[0] + 2 && y1 > pos[1] - 2 && y0 < pos[1] + 2);
    const before = [pos[0], pos[1]];
    if (!hitsBox(pos[0] + dx, pos[1], near)) pos[0] += dx;
    if (!hitsBox(pos[0], pos[1] + dy, near)) pos[1] += dy;
    pushFromDoors(pos, world.doors);
    if (hitsBox(pos[0], pos[1], near) || pos[0] < 0 || pos[1] < 0 || pos[0] > WIDTH || pos[1] > DEPTH) { pos[0] = before[0]; pos[1] = before[1]; }
    return pos;
}
export function zoneAt(world, x, y) {
    const i = world.raster.at(Math.floor(x / CELL), Math.floor(y / CELL));
    return i < 0 ? null : ZONES[i];
}
// Что перед игроком: ближайшая дверь или кассета в пределах досягаемости.
export function focus(world, pos, yaw) {
    const fx = Math.sin(yaw), fy = -Math.cos(yaw); let best = null;
    const consider = (kind, item, [cx, cy], reach) => {
        const dx = cx - pos[0], dy = cy - pos[1], d = Math.hypot(dx, dy);
        if (d > reach) return;
        const facing = d < 0.6 ? 1 : (dx * fx + dy * fy) / d;
        if (facing < 0.45) return;
        const score = d - facing; if (!best || score < best.score) best = { kind, item, score, distance: d };
    };
    for (const door of world.doors) if (door.hasLeaf) consider('door', door, door.center, 2.4);
    for (const c of world.cassettes) consider('cassette', c, c.at, 2.2);
    return best;
}
export function markSeen(world, pos) {
    const fresh = [];
    for (const c of world.cassettes) if (!c.seen && Math.hypot(c.at[0] - pos[0], c.at[1] - pos[1]) < 2.2) { c.seen = true; fresh.push(c); }
    return fresh;
}

// ---------- свет ----------
// Дежурные лампы коридора и слабый свет в некоторых комнатах; часть мерцает.
export function lamps() {
    const out = [], green = [0.68, 0.82, 0.65];
    const corridor = ZONES[0].rects;
    let n = 0;
    for (const [x0, y0, x1, y1] of corridor) {
        const horizontal = x1 - x0 > y1 - y0, length = horizontal ? x1 - x0 : y1 - y0;
        for (let t = 4; t < length - 2; t += 7) {
            const x = horizontal ? x0 + t : (x0 + x1) / 2, y = horizontal ? (y0 + y1) / 2 : y0 + t;
            if (out.some(l => Math.hypot(l.pos[0] - x, l.pos[1] - y) < 4)) continue;
            out.push({ pos: [x, y], color: green, intensity: 0.85, range: 6.5, flicker: n++ % 5 === 3 });
        }
    }
    out.push({ pos: [37, 42], color: [0.95, 0.85, 0.62], intensity: 0.9, range: 6, flicker: false }); // вход
    out.push({ pos: [45.5, 30], color: [0.45, 0.6, 1.0], intensity: 0.8, range: 6, flicker: true }); // мониторы информатики
    out.push({ pos: [71.5, 22], color: [1.0, 0.18, 0.12], intensity: 1.1, range: 9, flicker: true }); // подвал
    out.push({ pos: [3.5, 22], color: green, intensity: 0.5, range: 6, flicker: false }); // лестница
    return out;
}
export function flicker(lamp, time) {
    if (!lamp.flicker) return 1;
    const s = Math.sin(time * 13.1 + lamp.pos[0]) * Math.sin(time * 7.3 + lamp.pos[1] * 1.7);
    return s > 0.82 ? 0.15 : 0.85 + 0.15 * Math.sin(time * 40 + lamp.pos[0]);
}

// ---------- мебель (препятствия) ----------
// box: [x0, y0, x1, y1], h — высота, color — RGB, mat — материал рендера.
export function furniture() {
    const out = [], add = (x0, y0, x1, y1, h, color, mat = 4) => out.push({ box: [x0, y0, x1, y1], h, color, mat });
    const clear = (x, y, r) => CASSETTES.every(c => Math.hypot(c.at[0] - x, c.at[1] - y) > r) && DOORS.every(d => {
        const [cx, cy] = d.axis === 'x' ? [(d.from + d.to) / 2, d.at] : [d.at, (d.from + d.to) / 2];
        return Math.hypot(cx - x, cy - y) > 2.6;
    });
    const desk = [0.42, 0.3, 0.2];
    for (const id of ['c107', 'c108', 'it']) {
        const [x0, y0, x1, y1] = zoneById[id].rects[0];
        for (let x = x0 + 2; x < x1 - 1.4; x += 2.6) for (let y = y0 + 3.6; y < y1 - 1.2; y += 2.3)
            if (clear(x + 0.6, y + 0.3, 1.7)) add(x, y, x + 1.2, y + 0.6, 0.76, desk);
        add(x0 + 1.5, y1 - 0.25, x1 - 1.5, y1 - 0.12, 2.3, [0.1, 0.16, 0.13], 9); // доска
    }
    for (let y = 26.5; y < 35; y += 2.6) { add(54, y, 58, y + 0.9, 0.78, [0.5, 0.48, 0.44]); add(60, y, 63.5, y + 0.9, 0.78, [0.5, 0.48, 0.44]); }
    add(10.2, 10, 10.6, 19, 0.45, desk); add(35.4, 11, 35.8, 19, 0.45, desk); // скамейки спортзала
    add(39.2, 9.2, 64.8, 11.2, 0.6, [0.32, 0.1, 0.1]); // сцена актового зала
    for (let y = 13.2; y < 19; y += 1.25) for (let x = 41; x < 63.5; x += 0.95)
        if ((x < 50.3 || x > 53.6) && clear(x + 0.25, y + 0.25, 1.4)) add(x, y, x + 0.5, y + 0.5, 0.46, [0.38, 0.12, 0.12]);
    add(12, 41.4, 20, 41.7, 1.7, [0.3, 0.3, 0.32], 10); add(24, 41.4, 31, 41.7, 1.7, [0.3, 0.3, 0.32], 10); // вешалки
    add(12, 43.4, 20, 43.7, 1.7, [0.3, 0.3, 0.32], 10); add(24, 43.4, 31, 43.7, 1.7, [0.3, 0.3, 0.32], 10);
    add(45, 2, 59, 3.6, 0.76, desk); // стол учительской
    add(12, 1, 20, 1.45, 0.45, desk); add(25, 1, 34, 1.45, 0.45, desk); // скамейки раздевалки
    add(61, 40.3, 64.6, 41.3, 0.6, [0.82, 0.84, 0.8]); // кушетка медпункта
    for (let i = 0; i < 10; i++) add(0.2, 10 + i * 0.4, 6.8, 10.4 + i * 0.4, 0.17 * (i + 1), [0.36, 0.38, 0.36], 0); // ступени
    add(69, 12, 70.4, 13.4, 1.0, [0.35, 0.25, 0.16]); add(72.5, 15, 74.3, 16.6, 1.3, [0.35, 0.25, 0.16]);
    add(69.2, 33, 70.8, 34.6, 0.8, [0.35, 0.25, 0.16]); add(73, 24, 74.6, 25.2, 0.9, [0.3, 0.22, 0.14]);
    return out;
}
