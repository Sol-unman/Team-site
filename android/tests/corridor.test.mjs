import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
const root = new URL('../../', import.meta.url);
const read = p => readFileSync(new URL(p, root));
const html = read('index.html').toString();
test('DEV entry loads only a tiny adapter until the button is pressed', () => {
    assert.match(html, /id="dev-rust-corridor"[^>]+onclick="openRustCorridor\(\)"/);
    assert.match(html, /<script src="corridor-bridge.js"><\/script>/);
    assert.doesNotMatch(html, /(?:src|href)=["'][^"']*corridor\//);
    const bridge = read('corridor-bridge.js').toString();
    assert.doesNotMatch(bridge, /fetch\(|import\(/);
    assert.match(bridge, /window\.openRustCorridor = \(\) =>[\s\S]+frame\.src = 'corridor\/index.html'/);
});
test('committed wasm is a WebAssembly module', () => { assert.equal(WebAssembly.validate(read('corridor/pkg/corridor_bg.wasm')), true); });
test('real GLB respects the phone asset contract', () => {
    const file = read('corridor/scene/corridor.glb');
    assert.equal(file.readUInt32LE(0), 0x46546c67); assert.equal(file.readUInt32LE(4), 2);
    assert.equal(file.readUInt32LE(8), file.length); assert.ok(file.length <= 16 * 1024 * 1024);
    const model = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
    assert.doesNotMatch(model.asset.generator || '', /temporary|stand.?in/i, 'Never ship the renderer stand-in');
    assert.ok(model.images.length >= 2, 'Embedded PBR texture images');
    assert.ok(model.images.every(i => i.bufferView !== undefined && !i.uri));
    assert.ok(model.buffers.every(b => !b.uri));
    assert.ok(model.materials.some(m => m.normalTexture), 'Normal mapped materials');
    assert.ok(!(model.extensionsRequired || []).some(e => /draco|meshopt|basisu/i.test(e)));
    let triangles = 0, primitives = 0;
    for (const mesh of model.meshes) for (const p of mesh.primitives) {
        assert.equal(p.mode ?? 4, 4); assert.ok(p.attributes.TEXCOORD_0 !== undefined); assert.ok(p.attributes.TEXCOORD_1 !== undefined);
        triangles += model.accessors[p.indices ?? p.attributes.POSITION].count / 3; primitives++;
    }
    assert.ok(triangles <= 150000, `${triangles} triangles`); assert.ok(primitives <= 80, `${primitives} draws`);
    console.log(`GLB: ${file.length} bytes, ${triangles} triangles, ${primitives} primitives, ${model.materials.length} materials`);
});
test('scene config has valid movement areas, spawn and static lamps', () => {
    const scene = JSON.parse(read('corridor/scene/scene.json'));
    assert.ok(scene.lightmap_scale > 0 && Number.isFinite(scene.lightmap_scale)); assert.ok(scene.eye_height > 1 && scene.eye_height < 2);
    for (const r of [...scene.walkable,...scene.blockers]) { assert.equal(r.length, 4); assert.ok(r.every(Number.isFinite)); assert.ok(r[0] < r[2] && r[1] < r[3]); }
    const [x,,z] = scene.spawn.pos; assert.ok(scene.walkable.some(r=>x>=r[0]+.23&&x<=r[2]-.23&&z>=r[1]+.23&&z<=r[3]-.23));
    assert.ok(!scene.blockers.some(r=>x>r[0]-.23&&x<r[2]+.23&&z>r[1]-.23&&z<r[3]+.23));
    assert.ok(scene.lights.length > 0);
    assert.deepEqual([...read('corridor/scene/lightmap.png').subarray(0,8)], [137,80,78,71,13,10,26,10]);
});
function audioFixture(saved = '0') {
    class Media { muted = false; isConnected = true; play() { return Promise.resolve(); } addEventListener() {} }
    class Node { connect(target) { return target; } }
    class Destination extends Node {}
    const storage = new Map([['sound_muted', saved]]), env = { window: null, HTMLMediaElement: Media, AudioNode: Node, AudioDestinationNode: Destination,
        document: {querySelectorAll: () => []}, storageGet: k => storage.get(k), storageSet: (k,v) => storage.set(k,v), renderMetaToggles(){}, showToast(){} };
    env.window = env; vm.createContext(env);
    const start = html.indexOf("        const SOUND_MUTED_KEY ="); const end = html.indexOf('        // ================== СПОКОЙНЫЙ РЕЖИМ', start);
    vm.runInContext(html.slice(start,end), env);
    const gain = { value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v} };
    const context = { currentTime:0,createGain:()=>({gain,context,connect(){}}) }; const target = new Destination(); target.context = context;
    new Node().connect(target);
    return {env,storage,gain,Media};
}
test('corridor mutes existing and future media and synth without persisting the mute', async () => {
    const {env,storage,gain,Media}=audioFixture();const media=new Media();await media.play();
    assert.equal(media.muted,false);env.setCorridorAudio(true);assert.equal(media.muted,true);assert.equal(gain.value,0);
    const later=new Media();await later.play();assert.equal(later.muted,true);assert.equal(storage.get('sound_muted'),'0');
    env.setCorridorAudio(false);assert.equal(media.muted,false);assert.equal(later.muted,false);assert.equal(gain.value,1);assert.equal(storage.get('sound_muted'),'0');
});
test('returning from corridor preserves the user mute setting', () => {const {env,gain,storage}=audioFixture('1');env.setCorridorAudio(true);env.setCorridorAudio(false);assert.equal(gain.value,0);assert.equal(storage.get('sound_muted'),'1');});
test('VHS speech cannot unpause itself while the corridor is open', () => {
    const start = html.indexOf('        function vhsSpeak(text,');
    const end = html.indexOf('        const vhsSpeaking', start);
    const result = vm.runInNewContext(html.slice(start,end) + '\nvhsSpeak("тест");', {
        vhsSpeech: () => ({speak() { throw new Error('Must not speak over the corridor'); }}),
        soundMuted: false, corridorAudioMuted: true,
    });
    assert.equal(result, false);
});
test('temporary corridor mute preserves an already paused speech session', () => {
    const {env}=audioFixture();let resumed=0;
    env.speechSynthesis={paused:true,pause(){},resume(){resumed++;}};
    env.setCorridorAudio(true);env.setCorridorAudio(false);assert.equal(resumed,0);
});
