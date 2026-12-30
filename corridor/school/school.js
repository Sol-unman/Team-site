// Полная карта школы в 3D: WebGL2-рендер, двери, мини-карта и управление.
// План, физика и геометрия — в plan.js / mesh.js (без DOM, проверяются в node).
import * as P from './plan.js';
import { buildSchool, unitBox, cassetteMesh, STRIDE, MAT, LABELS, ATLAS, labelUV } from './mesh.js';

// ---------- матрицы (столбцы, как в WebGL) ----------
const M4 = {
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    perspective(fovy, aspect, near, far) { const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]); },
    view(eye, fwd) { // lookAt по направлению
        const up = [0, 1, 0], z = fwd.map(v => -v);
        let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
        const lx = Math.hypot(...x) || 1; x = x.map(v => v / lx);
        const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
        const d = v => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
        return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
    },
    // Базис: ось X → (ux,0,uz)·sx, Y → вверх·sy, Z → перпендикуляр·sz, сдвиг (tx,ty,tz).
    basis(ux, uz, sx, sy, sz, tx, ty, tz) { return new Float32Array([ux * sx, 0, uz * sx, 0, 0, sy, 0, 0, -uz * sz, 0, ux * sz, 0, tx, ty, tz, 1]); },
};
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const MAX_LIGHTS = 12;

const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor;
layout(location=3) in float aMat; layout(location=4) in vec2 aUV;
uniform mat4 uViewProj, uModel;
out vec3 vWorld, vNormal, vColor; out vec2 vUV; flat out int vMat;
void main(){ vec4 w = uModel * vec4(aPos,1.0); vWorld = w.xyz; vNormal = mat3(uModel) * aNormal;
  vColor = aColor; vUV = aUV; vMat = int(aMat + 0.5); gl_Position = uViewProj * w; }`;

const FS = `#version 300 es
precision highp float; precision highp int;
in vec3 vWorld, vNormal, vColor; in vec2 vUV; flat in int vMat;
uniform vec3 uCam, uDir; uniform float uFlash, uTime, uHighlight;
uniform vec4 uLights[${MAX_LIGHTS}], uLightCol[${MAX_LIGHTS}]; uniform int uLightCount;
uniform sampler2D uAtlas, uZones; uniform vec2 uPlan;
out vec4 outColor;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
void main(){
  vec3 n = normalize(vNormal); if(!gl_FrontFacing) n = -n;
  vec3 base = lin(vColor); vec3 emit = vec3(0.0); float spec = 0.04;
  if(vMat == ${MAT.WALL}){ float band = step(vWorld.y, 1.15);
    base = mix(base, lin(vec3(0.22,0.36,0.32)), band * 0.85);
    base *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.03, abs(vWorld.y - 1.15)));
    base *= 0.93 + 0.07 * hash(floor(vWorld.xz * 3.0 + vWorld.y * 2.0));
  } else if(vMat == ${MAT.TILE}){ vec2 c = floor(vWorld.xz / 0.5); vec2 f = fract(vWorld.xz / 0.5);
    base *= mod(c.x + c.y, 2.0) < 1.0 ? 1.0 : 0.72; base *= 0.9 + 0.1 * hash(c);
    base *= mix(0.55, 1.0, smoothstep(0.0, 0.04, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)))); spec = 0.25;
  } else if(vMat == ${MAT.WOOD}){ float row = floor(vWorld.z * 6.0); float plank = floor((vWorld.x + hash(vec2(row)) * 3.0) / 1.2);
    base *= 0.78 + 0.3 * hash(vec2(row, plank)); base *= mix(0.6, 1.0, smoothstep(0.0, 0.08, fract(vWorld.z * 6.0))); spec = 0.15;
  } else if(vMat == ${MAT.CONCRETE}){ base *= 0.75 + 0.35 * hash(floor(vWorld.xz * 8.0));
  } else if(vMat == ${MAT.GLOW}){ emit = base * 1.6; base = vec3(0.0);
  } else if(vMat == ${MAT.SIGN}){ vec3 t = lin(texture(uAtlas, vUV).rgb); base = t; emit = t * 0.35;
  } else if(vMat == ${MAT.WINDOW}){ float bar = step(abs(vUV.x - 0.5), 0.025) + step(abs(vUV.y - 0.45), 0.03);
    bar += step(vUV.x, 0.04) + step(0.96, vUV.x) + step(vUV.y, 0.05) + step(0.95, vUV.y);
    emit = mix(lin(vec3(0.12,0.17,0.28)) * (0.8 + 0.4 * vUV.y), vec3(0.0), clamp(bar, 0.0, 1.0)); base = vec3(0.02);
  } else if(vMat == ${MAT.BOARD}){ base *= 0.9 + 0.1 * hash(floor(vWorld.xy * 2.0)); spec = 0.1;
  } else if(vMat == ${MAT.METAL}){ spec = 0.5; }
  // Зона фрагмента (сдвиг по нормали — чтобы стена принадлежала своей стороне).
  vec2 zp = (vWorld.xz + n.xz * 0.14) / uPlan; float zone = -1.0;
  if(zp.x >= 0.0 && zp.y >= 0.0 && zp.x <= 1.0 && zp.y <= 1.0) zone = floor(texture(uZones, zp).r * 255.0 + 0.5) - 1.0;
  vec3 light = lin(vec3(0.05, 0.06, 0.085)) * (0.6 + 0.4 * max(n.y, 0.0));
  vec3 v = normalize(uCam - vWorld);
  for(int i = 0; i < ${MAX_LIGHTS}; i++){ if(i >= uLightCount) break;
    float lz = uLightCol[i].w; if(lz >= 0.0 && abs(lz - zone) > 0.5) continue;
    vec3 d = uLights[i].xyz - vWorld; float dist = length(d); vec3 l = d / max(dist, 1e-4);
    float att = pow(clamp(1.0 - dist / uLights[i].w, 0.0, 1.0), 2.0);
    float diff = max(dot(n, l), 0.0) * 0.85 + 0.15; vec3 h = normalize(l + v);
    light += uLightCol[i].rgb * att * (diff + spec * pow(max(dot(n, h), 0.0), 32.0));
  }
  if(uFlash > 0.5){ vec3 src = uCam + vec3(0.0, -0.18, 0.0); vec3 d = vWorld - src; float dist = length(d); vec3 l = d / max(dist, 1e-4);
    float cone = smoothstep(0.80, 0.95, dot(l, uDir)); float att = 2.6 / (1.0 + 0.11 * dist * dist);
    vec3 h = normalize(-l + v); float diff = max(dot(n, -l), 0.0);
    light += lin(vec3(1.0, 0.93, 0.8)) * cone * att * (diff + spec * 2.0 * pow(max(dot(n, h), 0.0), 48.0));
  }
  vec3 color = base * light + emit + base * uHighlight * lin(vec3(0.9,0.7,0.35)) * 0.5 + emit * uHighlight;
  float fog = exp(-length(uCam - vWorld) * 0.045);
  color = mix(lin(vec3(0.012, 0.016, 0.022)), color, fog);
  color = color / (1.0 + color * 0.35);
  outColor = vec4(pow(color, vec3(1.0 / 2.2)), 1.0);
}`;

// ---------- WebGL ----------
function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Шейдер: ' + gl.getShaderInfoLog(s));
    return s;
}
function mesh(gl, data) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const b = 4 * STRIDE;
    [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9], [4, 2, 10]].forEach(([loc, size, off]) => {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, b, off * 4);
    });
    gl.bindVertexArray(null);
    return { vao, buf, count: data.length / STRIDE };
}
function labelAtlas() {
    const c = document.createElement('canvas'); c.width = ATLAS.w; c.height = ATLAS.h;
    const g = c.getContext('2d'), sw = ATLAS.w / ATLAS.cols, sh = ATLAS.h / ATLAS.rows;
    LABELS.forEach((text, i) => {
        const [u0, v0] = labelUV(i), x = u0 * ATLAS.w, y = v0 * ATLAS.h, exit = text === 'Выход', basement = text === 'Подвал';
        g.fillStyle = exit ? '#0f5a2c' : basement ? '#3a0f12' : '#132235'; g.fillRect(x, y, sw, sh);
        g.strokeStyle = exit ? '#9df2b4' : basement ? '#e0626b' : '#8aa5c4'; g.lineWidth = 8; g.strokeRect(x + 8, y + 8, sw - 16, sh - 16);
        g.fillStyle = exit ? '#e9ffe9' : basement ? '#ffb0b0' : '#e8eef7';
        let size = 66; g.font = `bold ${size}px Arial, sans-serif`;
        while (g.measureText(text).width > sw - 60 && size > 30) g.font = `bold ${--size}px Arial, sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + sw / 2, y + sh / 2 + 3);
    });
    return c;
}
function texture(gl, unit, setup) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); setup(t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
}

export class SchoolRenderer {
    constructor(canvas, world) {
        const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
        if (!gl) throw new Error('Для 3D нужен WebGL2. Обновите браузер или Android System WebView.');
        this.gl = gl; this.world = world; this.frames = 0;
        const p = gl.createProgram();
        gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Шейдер: ' + gl.getProgramInfoLog(p));
        this.program = p; this.u = {};
        for (const name of ['uViewProj', 'uModel', 'uCam', 'uDir', 'uFlash', 'uTime', 'uHighlight', 'uLights', 'uLightCol', 'uLightCount', 'uAtlas', 'uZones', 'uPlan'])
            this.u[name] = gl.getUniformLocation(p, name);
        this.school = mesh(gl, buildSchool(world));
        this.door = mesh(gl, unitBox([0.36, 0.24, 0.15], MAT.PAINT));
        this.metalDoor = mesh(gl, unitBox([0.3, 0.32, 0.34], MAT.METAL));
        this.redDoor = mesh(gl, unitBox([0.42, 0.1, 0.1], MAT.METAL));
        this.cassette = mesh(gl, cassetteMesh());
        this.atlas = texture(gl, 0, () => {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labelAtlas());
            gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        });
        const { w, h, grid } = world.raster, bytes = new Uint8Array(w * h);
        for (let i = 0; i < grid.length; i++) bytes[i] = grid[i] + 1;
        this.zones = texture(gl, 1, () => {
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        });
        this.lamps = P.lamps().map(l => ({ ...l, zone: (() => { const z = P.zoneAt(world, l.pos[0], l.pos[1]); return z ? P.zoneById[z.id].index : -1; })() }));
        this.lightPos = new Float32Array(MAX_LIGHTS * 4); this.lightCol = new Float32Array(MAX_LIGHTS * 4);
        gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    }
    draw(camera, flashlight, time, focus) {
        const gl = this.gl, u = this.u, cv = gl.canvas;
        gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0.012, 0.016, 0.022, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.program);
        const cp = Math.cos(camera.pitch), fwd = [Math.sin(camera.yaw) * cp, Math.sin(camera.pitch), -Math.cos(camera.yaw) * cp];
        const eye = [camera.pos[0], P.EYE, camera.pos[1]];
        const proj = M4.perspective(70 * Math.PI / 180, cv.width / cv.height, 0.05, 90);
        gl.uniformMatrix4fv(u.uViewProj, false, M4.mul(proj, M4.view(eye, fwd)));
        gl.uniform3fv(u.uCam, eye); gl.uniform3fv(u.uDir, fwd); gl.uniform1f(u.uFlash, flashlight ? 1 : 0); gl.uniform1f(u.uTime, time);
        gl.uniform2f(u.uPlan, P.WIDTH, P.DEPTH); gl.uniform1i(u.uAtlas, 0); gl.uniform1i(u.uZones, 1);
        // Ближайшие источники: лампы (ограничены своей зоной) и свечение кассет.
        const sources = this.lamps.map(l => ({ x: l.pos[0], y: P.WALL_H - 0.25, z: l.pos[1], range: l.range, zone: l.zone,
            rgb: l.color.map(c => Math.pow(c, 2.2) * l.intensity * P.flicker(l, time)) }));
        for (const c of this.world.cassettes) sources.push({ x: c.at[0], y: 1.1, z: c.at[1], range: 3.2, zone: -1,
            rgb: [1, 0.62, 0.2].map(v => v * (c.seen ? 0.25 : 0.6) * (0.85 + 0.15 * Math.sin(time * 3))) });
        sources.sort((a, b) => Math.hypot(a.x - eye[0], a.z - eye[2]) - Math.hypot(b.x - eye[0], b.z - eye[2]));
        const n = Math.min(MAX_LIGHTS, sources.length);
        for (let i = 0; i < n; i++) {
            const s = sources[i]; this.lightPos.set([s.x, s.y, s.z, s.range], i * 4); this.lightCol.set([...s.rgb, s.zone], i * 4);
        }
        gl.uniform4fv(u.uLights, this.lightPos); gl.uniform4fv(u.uLightCol, this.lightCol); gl.uniform1i(u.uLightCount, n);
        const draw = (m, model, highlight = 0) => {
            gl.uniformMatrix4fv(u.uModel, false, model); gl.uniform1f(u.uHighlight, highlight);
            gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.count);
        };
        draw(this.school, IDENTITY);
        for (const door of this.world.doors) {
            if (Math.abs(door.center[0] - eye[0]) > 60 || !door.hasLeaf) continue;
            const glow = focus?.kind === 'door' && focus.item === door ? 0.35 + 0.15 * Math.sin(time * 6) : 0;
            const model = door.locked ? this.metalDoor : door.basement ? this.redDoor : this.door;
            for (const [hx, hy, ex, ey] of P.doorLeaves(door)) {
                const len = Math.hypot(ex - hx, ey - hy), ux = (ex - hx) / len, uz = (ey - hy) / len;
                draw(model, M4.basis(ux, uz, len, 2.17, 0.05, hx, 0, hy), glow);
                // Ручка — маленькая коробка у свободного края.
                draw(model, M4.basis(ux, uz, 0.12, 0.05, 0.12, hx + ux * (len - 0.18), 1.0, hy + uz * (len - 0.18)), glow + 0.4);
            }
        }
        for (const c of this.world.cassettes) {
            const a = time * 0.9 + c.at[0], glow = focus?.kind === 'cassette' && focus.item === c ? 0.5 : 0;
            draw(this.cassette, M4.basis(Math.cos(a), Math.sin(a), 1, 1, 1, c.at[0], 1.05 + Math.sin(time * 1.7 + c.at[1]) * 0.06, c.at[1]), glow);
        }
        gl.bindVertexArray(null); this.frames++;
    }
    dispose() {
        const gl = this.gl; if (!gl) return;
        for (const m of [this.school, this.door, this.metalDoor, this.redDoor, this.cassette]) { gl.deleteBuffer(m.buf); gl.deleteVertexArray(m.vao); }
        gl.deleteTexture(this.atlas); gl.deleteTexture(this.zones); gl.deleteProgram(this.program); this.gl = null;
    }
}
