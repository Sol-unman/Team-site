// Статическая геометрия школы из плана. Без DOM и WebGL — только массивы, проверяется в node.
// Вершина: позиция(3) нормаль(3) цвет(3) материал(1) uv(2) = 12 float.
import { ZONES, CELL, WALL_H, WALL_T, DOORS, CASSETTES, lamps, zoneById } from './plan.js';
export const STRIDE = 12;
export const MAT = { WALL: 0, TILE: 1, WOOD: 2, CEIL: 3, PAINT: 4, GLOW: 5, SIGN: 6, CONCRETE: 7, WINDOW: 8, BOARD: 9, METAL: 10 };
const DOOR_TOP = 2.2;

const PALETTE = {
    corridor: { wall: [0.55, 0.6, 0.52], floor: [0.5, 0.5, 0.47], floorMat: MAT.TILE },
    room: { wall: [0.62, 0.6, 0.5], floor: [0.42, 0.33, 0.24], floorMat: MAT.WOOD },
    hall: { wall: [0.6, 0.56, 0.48], floor: [0.55, 0.4, 0.25], floorMat: MAT.WOOD },
    lobby: { wall: [0.58, 0.58, 0.55], floor: [0.45, 0.45, 0.44], floorMat: MAT.TILE },
    stairs: { wall: [0.5, 0.55, 0.5], floor: [0.4, 0.42, 0.4], floorMat: MAT.TILE },
    basement: { wall: [0.36, 0.3, 0.29], floor: [0.3, 0.27, 0.26], floorMat: MAT.CONCRETE },
};
export const paletteOf = zoneIndex => PALETTE[ZONES[zoneIndex]?.kind] || PALETTE.room;

// Подписи для атласа: комнаты + «Выход». Номер слота = индекс в массиве.
export const LABELS = [...ZONES.map(z => z.name), 'Выход', ...CASSETTES.map(c => c.date)];
export const ATLAS = { cols: 2, rows: 16, w: 1024, h: 2048 };
export function labelUV(slot) {
    const c = slot % ATLAS.cols, r = Math.floor(slot / ATLAS.cols);
    return [c / ATLAS.cols, r / ATLAS.rows, (c + 1) / ATLAS.cols, (r + 1) / ATLAS.rows];
}

export class MeshBuilder {
    constructor() { this.data = []; }
    // Четырёхугольник p0..p3 (против часовой, если смотреть с лицевой стороны).
    quad(p0, p1, p2, p3, n, color, mat, uv = [0, 0, 1, 1]) {
        const [u0, v0, u1, v1] = uv, uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], pts = [p0, p1, p2, p3];
        for (const i of [0, 1, 2, 0, 2, 3]) this.data.push(...pts[i], ...n, ...color, mat, ...uvs[i]);
    }
    // Коробка от (x0, y0, z0) до (x1, y1, z1) в мировых координатах (y — вверх).
    box(x0, y0, z0, x1, y1, z1, color, mat, { bottom = false } = {}) {
        this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], color, mat);
        this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], color, mat);
        this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], color, mat);
        this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], color, mat);
        this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color, mat);
        if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], color, mat);
    }
    floor(x0, z0, x1, z1, y, color, mat, down = false) {
        if (down) this.quad([x0, y, z1], [x0, y, z0], [x1, y, z0], [x1, y, z1], [0, -1, 0], color, mat);
        else this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], color, mat);
    }
    // Вертикальная плоскость вдоль стены. axis 'x': плоскость z=at, лицом к +z (face=1) или -z.
    wallFace(axis, at, from, to, y0, y1, face, color, mat, uv) {
        if (axis === 'x') {
            if (face > 0) this.quad([from, y0, at], [to, y0, at], [to, y1, at], [from, y1, at], [0, 0, 1], color, mat, uv);
            else this.quad([to, y0, at], [from, y0, at], [from, y1, at], [to, y1, at], [0, 0, -1], color, mat, uv);
        } else {
            if (face > 0) this.quad([at, y0, to], [at, y0, from], [at, y1, from], [at, y1, to], [1, 0, 0], color, mat, uv);
            else this.quad([at, y0, from], [at, y0, to], [at, y1, to], [at, y1, from], [-1, 0, 0], color, mat, uv);
        }
    }
    array() { return new Float32Array(this.data); }
}

// Вся неподвижная школа: пол, потолок, стены с проёмами, перемычки, окна, лампы, таблички, мебель.
export function buildSchool(world) {
    const m = new MeshBuilder(), { raster, walls, doors, props } = world, t = WALL_T / 2;
    // Пол и потолок — горизонтальные пробеги клеток одной зоны.
    for (let y = 0; y < raster.h; y++) {
        let x = 0;
        while (x < raster.w) {
            const z = raster.at(x, y); let e = x + 1;
            while (e < raster.w && raster.at(e, y) === z) e++;
            if (z >= 0) {
                const p = paletteOf(z);
                m.floor(x * CELL, y * CELL, e * CELL, (y + 1) * CELL, 0, p.floor, p.floorMat);
                m.floor(x * CELL, y * CELL, e * CELL, (y + 1) * CELL, WALL_H, [0.5, 0.5, 0.48], MAT.CEIL, true);
            }
            x = e;
        }
    }
    const jamb = (s, v) => DOORS.some(d => d.axis === s.axis && Math.abs(d.at - s.at) < 1e-6 && (Math.abs(d.from - v) < 1e-6 || Math.abs(d.to - v) < 1e-6));
    for (const s of walls) {
        const from = s.from - (jamb(s, s.from) ? 0 : t), to = s.to + (jamb(s, s.to) ? 0 : t);
        for (const [zone, face] of [[s.a, -1], [s.b, 1]]) {
            if (zone < 0) continue;
            const p = paletteOf(zone);
            m.wallFace(s.axis, s.at + face * t, from, to, 0, WALL_H, face, p.wall, MAT.WALL);
            if (s.a < 0 || s.b < 0) { // наружная стена: окна в ночь
                const length = s.to - s.from, count = Math.floor(length / 3.5);
                for (let i = 0; i < count; i++) {
                    const c = s.from + (length - count * 3.5) / 2 + 1.75 + i * 3.5;
                    m.wallFace(s.axis, s.at + face * (t + 0.015), c - 0.7, c + 0.7, 1.0, 2.4, face, [0.16, 0.22, 0.33], MAT.WINDOW);
                }
            }
        }
        for (const [v, dir] of [[s.from, -1], [s.to, 1]]) if (jamb(s, v)) { // торцы у проёма
            if (s.axis === 'x') m.wallFace('y', v, s.at - t, s.at + t, 0, WALL_H, -dir, [0.45, 0.45, 0.42], MAT.WALL);
            else m.wallFace('x', v, s.at - t, s.at + t, 0, WALL_H, -dir, [0.45, 0.45, 0.42], MAT.WALL);
        }
    }
    for (const d of doors) {
        // Перемычка над проёмом.
        const [x0, z0, x1, z1] = d.axis === 'x' ? [d.from, d.at - t, d.to, d.at + t] : [d.at - t, d.from, d.at + t, d.to];
        m.box(x0, DOOR_TOP, z0, x1, WALL_H, z1, [0.45, 0.45, 0.42], MAT.WALL, { bottom: true });
        // Табличка: со стороны коридора; у запертой входной двери — «Выход» изнутри.
        const room = zoneById[d.room], face = d.locked ? d.side : -d.side;
        const slot = d.locked ? ZONES.length : room.index, mid = (d.from + d.to) / 2, half = Math.min(0.8, d.width / 2 + 0.2);
        m.wallFace(d.axis, d.at + face * (t + 0.02), mid - half, mid + half, 2.32, 2.32 + half * 0.5, face, [1, 1, 1], MAT.SIGN, labelUV(slot));
    }
    for (const l of lamps()) {
        const c = l.color.map(v => Math.min(1, v * 1.4));
        m.floor(l.pos[0] - 0.5, l.pos[1] - 0.5, l.pos[0] + 0.5, l.pos[1] + 0.5, WALL_H - 0.03, c, MAT.GLOW, true);
    }
    for (const p of props) {
        const [x0, z0, x1, z1] = p.box;
        m.box(x0, 0, z0, x1, p.h, z1, p.color, p.mat);
        if (p.mat === MAT.PAINT && zoneById.it.rects.some(([a, b, c, e]) => x0 >= a && x1 <= c && z0 >= b && z1 <= e)) // мониторы
            m.box(x0 + 0.35, p.h, z0 + 0.1, x1 - 0.35, p.h + 0.4, z0 + 0.16, [0.25, 0.45, 0.9], MAT.GLOW);
    }
    return m.array();
}

// Дверное полотно 1×1×1 (масштабируется матрицей): от петли по +x, толщина по z, высота по y.
export function unitBox(color, mat) {
    const m = new MeshBuilder(); m.box(0, 0, -0.5, 1, 1, 0.5, color, mat, { bottom: true }); return m.array();
}
// Кассета VHS: корпус и два «окошка» катушек, центр в нуле, 0.19×0.03×0.105 м ×2.6 для заметности.
export function cassetteMesh() {
    const m = new MeshBuilder(), k = 2.6, w = 0.095 * k, h = 0.0525 * k, d = 0.015 * k;
    m.box(-w, -h, -d, w, h, d, [0.08, 0.07, 0.06], MAT.PAINT, { bottom: true });
    m.box(-w * 0.8, h * 0.05, -d - 0.004, w * 0.8, h * 0.75, d + 0.004, [1, 0.78, 0.3], MAT.GLOW);
    for (const x of [-0.45, 0.45]) m.box(w * x - 0.05, -h * 0.35, -d - 0.008, w * x + 0.05, -h * 0.05, d + 0.008, [0.95, 0.7, 0.25], MAT.GLOW);
    return m.array();
}
