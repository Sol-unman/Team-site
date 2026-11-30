"""Part V finale: after «Все против двоих» with at least one freed soul the tape goes on to the Fog fight.

    ARTIFACT_DIR=/tmp python tests/part5_fog_browser.py
Headless Chromium 1280x720, file:// page. Checks: no fog fight with 0 freed souls; p5_win -> p5_fogrise -> p5_fog;
Black Knife from fog_song.js plays (1:57, phases on the song's section joins, attack drums on its beat, choir in its key);
every Fog attack runs; screen flip turns the world and arrows stay screen-relative; break -> next phase; the 1:31 lift;
finale mashing -> p5_fogwin -> «ФОГ РАССЕЯН»; losing -> «ТОЧКА НЕВОЗВРАТА» and retry resumes the same Fog phase;
without fog_song.mp3/fog_song.js the fight runs on its own synth theme for 140 s.
"""
import asyncio, os, pathlib, math, shutil, tempfile
from playwright.async_api import async_playwright

OUT = os.environ.get('ARTIFACT_DIR', '/tmp')
URL = pathlib.Path(__file__).resolve().parents[1].joinpath('index.html').as_uri()
SEEK = "(s) => { const a = vhsSnd('fogsong'); a.currentTime = s; vhs.p5.t = s; }"
END_TITLE = "document.getElementById('vhs-end-title') && document.getElementById('vhs-end-title').offsetParent !== null && /{}/.test(document.getElementById('vhs-end-title').textContent)"


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await br.new_context(viewport={'width': 1280, 'height': 720})
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL, wait_until='load')
        await pg.evaluate('localStorage.clear()')
        await pg.reload(wait_until='load')
        await pg.get_by_text('Войти в архив', exact=True).click()

        # 0 freed souls: no Fog fight, straight to the end card
        await pg.evaluate("triggerVHSEnding('p5_battle')")
        await pg.wait_for_function("vhs.scene === 'p5_battle' && vhs.p5 && vhs.p5.stage === 'fight'", timeout=30000, polling=200)
        await pg.evaluate("vhs.p5.freedIds = []; vhs5Win()")
        await pg.wait_for_function(END_TITLE.format('ЗАПИСЬ ОКОНЧЕНА'), timeout=40000, polling=250)
        assert not await pg.evaluate("vhs.p6Result"), 'fog fight must not start without freed souls'
        print('ok: 0 freed -> no Fog fight')

        # 1 freed soul: p5_win -> p5_fogrise -> p5_fog
        await pg.evaluate("triggerVHSEnding('p5_battle')")
        await pg.wait_for_function("vhs.scene === 'p5_battle' && vhs.p5 && vhs.p5.stage === 'fight'", timeout=30000, polling=200)
        await pg.evaluate("vhs.p5.freedIds = ['sanji']; vhs5Win()")
        await pg.wait_for_function("vhs.scene === 'p5_fogrise'", timeout=30000, polling=200)
        await pg.wait_for_timeout(3300)
        await pg.screenshot(path=os.path.join(OUT, 'fog_rise_flip.png'))
        await pg.wait_for_timeout(2600)
        await pg.screenshot(path=os.path.join(OUT, 'fog_rise_lunge.png'))
        await pg.wait_for_function("vhs.scene === 'p5_fog' && vhs.p5 && vhs.p5.fog && vhs.p5.stage === 'fight'", timeout=30000, polling=200)
        st = await pg.evaluate("({ids: vhs.p5FreedIds, souls: vhs.p5.ghosts.length, hp: vhs.p5.hp, phase: vhs.p5.phase})")
        assert st['ids'] == ['sanji'] and st['souls'] == 1 and st['phase'] == 0, st
        print('ok: fog fight started', st)
        # Black Knife из fog_song.js: играет, бой 1:57, разметка песни узнана
        await pg.wait_for_function("vhs.p5.lenFixed", timeout=10000, polling=100)
        t1 = await pg.evaluate("vhsSnd('fogsong').currentTime")
        await pg.wait_for_timeout(1000)
        song = await pg.evaluate("""(() => { const a = vhsSnd('fogsong'), f = vhs.p5;
            const keyAt = (t) => { const o = f.t; f.t = t; const k = vhs6KeyNow(); f.t = o; return k; };
            return { song: f.song, music: !!f.music, L: f.L, prof: f.prof && f.prof.name, src: a.src.slice(0, 5), playing: !a.paused, now: a.currentTime,
                     cuts: [0, 1, 2].map((i) => vhs6CutAt(f, i)), keys: [10, 40, 60, 100].map(keyAt), beat: vhs6NextBeat(f) }; })()""")
        assert song['song'] and not song['music'] and song['playing'] and song['now'] > t1 + 0.5, song
        assert abs(song['L'] - 117.2) < 0.5 and song['prof'] == 'Black Knife' and song['src'] == 'blob:', song
        assert song['cuts'] == [26.31, 52.35, 78.38] and song['keys'] == [1, 1, -3, 2] and 0 <= song['beat'] <= 0.41, song
        await pg.evaluate("vhs6Hype(vhs.p5)")  # барабаны сильной атаки в такт песне
        await pg.wait_for_timeout(600)
        assert await pg.evaluate("vhsSnd('fogsong').volume < 0.8"), 'song should duck under the attack music'
        print('ok: Black Knife from fog_song.js', song)
        await pg.evaluate("vhs.p5.hp = 99; vhs.p5.maxHp = 99")  # бессмертие на время прогона атак
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path=os.path.join(OUT, 'fog_phase1.png'))

        # every attack in isolation (стыки частей песни на время прогона отодвинуты)
        await pg.evaluate("vhs.p5.prof0 = vhs.p5.prof; vhs.p5.prof = Object.assign({}, vhs.p5.prof, { cuts: [999, 999, 999], lift: 0 })")
        for kind in ['tears', 'eyes', 'claws', 'ring', 'spiral', 'tape', 'flip', 'rewind', 'static', 'photos', 'beam', 'knife', 'eclipse']:
            await pg.evaluate(f"vhs.p5.boss.cur = {{ kind: '{kind}', t: 0, n: 0, m: 0, a: 0.3, dir: 1, data: {{}} }}; vhs.p5.boss.ci = 0")
            await pg.wait_for_timeout(1700 if kind != 'eclipse' else 3000)
            if kind in ('beam', 'knife', 'eclipse', 'flip', 'photos', 'rewind'):
                await pg.screenshot(path=os.path.join(OUT, f'fog_attack_{kind}.png'))
            await pg.wait_for_function("!vhs.p5.boss.cur || vhs.p5.boss.cur.kind !== '%s'" % kind, timeout=12000, polling=100)
            assert vhs_ok(await pg.evaluate("[vhs.scene, vhs.p5.over]")), kind
        print('ok: all 13 attacks ran')

        # screen flip: upside down, arrows stay screen-relative
        await pg.evaluate("const f = vhs.p5; f.boss.cur = null; f.boss.wait = 99; f.bullets = []; f.lines = []; f.view.rotTo = Math.PI; f.view.mirTo = 1; f.view.spin = 0; f.x = 0.9; f.y = 0.5")
        await pg.wait_for_timeout(1500)
        rot = await pg.evaluate("vhs.p5.view.rot")
        assert abs(rot - math.pi) < 0.05, rot
        x0 = await pg.evaluate("vhs.p5.x")
        await pg.keyboard.down('ArrowRight')
        await pg.wait_for_timeout(400)
        await pg.keyboard.up('ArrowRight')
        x1 = await pg.evaluate("vhs.p5.x")
        assert x1 < x0 - 0.1, (x0, x1)  # на перевёрнутом экране «вправо» = влево по миру
        await pg.screenshot(path=os.path.join(OUT, 'fog_flipped.png'))
        print(f'ok: flipped view rot={rot:.2f}, ArrowRight moved world x {x0:.2f} -> {x1:.2f}')

        # break -> phase II, then IV, then finale
        await pg.evaluate(SEEK, 5)
        await pg.evaluate("vhs.p5.prof = vhs.p5.prof0; vhs.p5.boss.hp = VHS6_MAX; vhs6Phase(0)")  # атаки шли дольше I фазы по песне — вернёмся в I
        await pg.wait_for_function("vhs.p5.stage === 'fight' && vhs.p5.phase === 0", timeout=5000, polling=50)
        await pg.evaluate("vhs.p5.boss.hp = 0.75 * VHS6_MAX")
        await pg.wait_for_function("vhs.p5.stage === 'break'", timeout=5000, polling=50)
        await pg.wait_for_function("vhs.p5.phase === 1", timeout=6000, polling=100)
        # песня дошла до стыка II→III: фаза меняется сама, ровно на 52,35 с
        await pg.wait_for_function("vhs.p5.phase === 1 && vhs.p5.stage === 'fight'", timeout=8000, polling=50)
        await pg.evaluate(SEEK, 51.5)
        await pg.wait_for_function("vhs.p5.phase === 2", timeout=5000, polling=50)
        at = await pg.evaluate("vhs.p5.phaseT0")
        assert 52.3 <= at <= 52.6, at
        print(f'ok: phase III began with the song section at {at:.2f}s')
        await pg.evaluate(SEEK, 78)
        await pg.wait_for_function("vhs.p5.phase === 3", timeout=5000, polling=50)
        await pg.wait_for_function("vhs.p5.stage === 'fight'", timeout=5000, polling=50)
        await pg.evaluate(SEEK, 90.9)
        await pg.wait_for_function("vhs.p5.lifted", timeout=5000, polling=50)
        await pg.wait_for_timeout(500)
        await pg.screenshot(path=os.path.join(OUT, 'fog_phase4.png'))
        print('ok: phase IV + 1:31 lift')
        await pg.evaluate("vhs.p5.boss.hp = 0")
        await pg.wait_for_function("vhs.p5.stage === 'finale'", timeout=5000, polling=50)
        need = await pg.evaluate("vhs.p5.finale.need")
        for _ in range(need):
            await pg.keyboard.press('Space')
            await pg.wait_for_timeout(60)
        await pg.wait_for_timeout(1500)
        await pg.screenshot(path=os.path.join(OUT, 'fog_finale_beam.png'))
        await pg.wait_for_function("vhs.scene === 'p5_fogwin'", timeout=10000, polling=100)
        await pg.wait_for_timeout(8000)
        await pg.screenshot(path=os.path.join(OUT, 'fog_win.png'))
        await pg.wait_for_function(END_TITLE.format('ФОГ РАССЕЯН'), timeout=40000, polling=250)
        print('ok: finale (', need, 'presses ) -> p5_fogwin -> ФОГ РАССЕЯН')

        # losing to Fog -> ТОЧКА НЕВОЗВРАТА, retry resumes the same Fog phase
        await pg.evaluate("vhs6Resume = { freed: ['sanji', 'artem'] }; triggerVHSEnding('p5_fog')")
        await pg.wait_for_function("vhs.scene === 'p5_fog' && vhs.p5 && vhs.p5.stage === 'fight'", timeout=15000, polling=200)
        await pg.evaluate("vhs6Phase(2)")
        await pg.wait_for_timeout(300)
        await pg.evaluate("const f = vhs.p5; f.hp = 1; f.inv = 0; vhs6Hurt(f)")  # душа закрывает собой
        saved = await pg.evaluate("[vhs.p5.hp, vhs.p5.saved, vhs.p5.ghosts.filter(g => g.on).length]")
        assert saved == [1, True, 1], saved
        await pg.evaluate("const f = vhs.p5; f.inv = 0; f.dashT = 0; vhs6Hurt(f)")
        await pg.wait_for_function("vhs.scene === 'p5_foglose'", timeout=5000, polling=100)
        await pg.wait_for_function(END_TITLE.format('ТОЧКА НЕВОЗВРАТА'), timeout=60000, polling=250)
        label = await pg.locator('#vhs-retry-label').inner_text()
        assert 'Фогом' in label and 'III' in label, label
        await pg.locator('#vhs-retry-btn').click()
        await pg.wait_for_function("vhs.scene === 'p5_fog' && vhs.p5 && vhs.p5.fog", timeout=15000, polling=200)
        back = await pg.evaluate("[vhs.p5.phase, vhs.p5FreedIds]")
        assert back == [2, ['sanji', 'artem']], back
        print('ok: lose -> ТОЧКА НЕВОЗВРАТА, retry ->', label, back)
        assert not errors, errors

        # Без fog_song.mp3 и fog_song.js — своя тема, бой 140 с
        tmp = tempfile.mkdtemp()
        shutil.copy(pathlib.Path(__file__).resolve().parents[1] / 'index.html', tmp)
        await pg.close()  # вторая вкладка с играющей первой грузится медленно
        pg2 = await ctx.new_page()
        pg2.on('pageerror', lambda e: errors.append(str(e)))
        await pg2.goto(pathlib.Path(tmp, 'index.html').as_uri(), wait_until='load')
        await pg2.evaluate('localStorage.clear()')
        await pg2.reload(wait_until='load')
        await pg2.get_by_text('Войти в архив', exact=True).click()
        await pg2.evaluate("vhs6Resume = { freed: ['artem'] }; triggerVHSEnding('p5_fog')")
        await pg2.wait_for_function("vhs.scene === 'p5_fog' && vhs.p5 && vhs.p5.fog && vhs.p5.lenFixed", timeout=15000, polling=100)
        st2 = await pg2.evaluate("({song: vhs.p5.song, music: !!vhs.p5.music, L: vhs.p5.L, prof: vhs.p5.prof})")
        assert not st2['song'] and st2['music'] and st2['L'] == 140 and not st2['prof'], st2
        await pg2.evaluate("vhs6Hype(vhs.p5)")
        await pg2.wait_for_timeout(800)
        print('ok: no song files -> own synth theme', st2)
        assert not errors, errors
        print('PASS fog fight')
        await br.close()


def vhs_ok(v):
    scene, over = v
    return scene == 'p5_fog' and not over


asyncio.run(main())
