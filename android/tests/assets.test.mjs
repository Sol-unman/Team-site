import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const generated = new URL('../app/build/generated/gameAssets/', import.meta.url);
test('generated HTML changes only the real head tag and SDK URL, not comments', () => {
    const source = readFileSync(new URL('index.html', root), 'utf8');
    const actual = readFileSync(new URL('index.html', generated), 'utf8');
    const expected = source.replace('<head>', '<head><script src="android-runtime.js"></script>')
        .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', 'vendor/supabase-2.49.8.js');
    assert.equal(actual.replaceAll('\r\n', '\n'), expected.replaceAll('\r\n', '\n'));
    assert.equal(actual.split('<script src="android-runtime.js"></script>').length - 1, 1);
    let scripts = 0;
    for (const [, code] of actual.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
        new vm.Script(code); scripts++;
    }
    assert.ok(scripts >= 3, 'Runtime plus existing inline scripts');
    assert.ok(existsSync(new URL('fog_song.js', generated)));
    assert.ok(existsSync(new URL('part5_song.mp3', generated)));
    assert.equal(existsSync(new URL('index.txt', generated)), false);
});

test('APK game assets contain byte-identical committed Rust and real scene', () => {
    for (const path of ['corridor/index.html', 'corridor/scene.js', 'corridor/scene.css', 'corridor/pkg/corridor.js', 'corridor/pkg/corridor_bg.wasm', 'corridor/scene/corridor.glb', 'corridor/scene/lightmap.png', 'corridor/scene/scene.json', 'corridor-bridge.js']) {
        assert.deepEqual(readFileSync(new URL(path, generated)), readFileSync(new URL(path, root)), path);
    }
    assert.equal(existsSync(new URL('corridor/scene/READY', generated)), false);
});
