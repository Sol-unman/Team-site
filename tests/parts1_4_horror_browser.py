"""Parts I–IV on a phone: haunted photos and the per-part score.

    ARTIFACT_DIR=/tmp python tests/parts1_4_horror_browser.py            # check this checkout
    SITE=/path/to/old/index.html ARTIFACT_DIR=/tmp BEFORE=1 python tests/parts1_4_horror_browser.py  # 'before' shots only
Headless Chromium at 390x844 with touch emulation (file:// page). For each part it plays the opening
in real time, walks every scene of the part, and saves a phone screenshot of one atmospheric moment.
"""
import asyncio, os, pathlib
from playwright.async_api import async_playwright

OUT = os.environ.get('ARTIFACT_DIR', '/tmp')
BEFORE = bool(os.environ.get('BEFORE'))
URL = pathlib.Path(os.environ.get('SITE') or pathlib.Path(__file__).resolve().parents[1] / 'index.html').resolve().as_uri()
TAG = 'before' if BEFORE else 'after'

PARTS = {
    1: ('part1', ['tape', 'hall', 'mask', 'board', 'class', 'flash', 'rewind', 'cam07', 'eject', 'epilogue', 'credits', 'end']),
    2: ('part2', ['p2_tape', 'p2_hall', 'p2_class', 'p2_signal', 'p2_chase', 'p2_lost', 'p2_end']),
    3: ('part3', ['p3_tape', 'p3_arrival', 'p3_room', 'p3_choice', 'p3_fail', 'p3_scare', 'p3_shot', 'p3_dodge',
                  'p3_punch', 'p3_impact', 'p3_confront', 'p3_lasers', 'p3_arm', 'p3_outro', 'p3_end']),
    4: ('part4', ['p4_tape', 'p4_timur', 'p4_blue', 'p4_click', 'p4_blur', 'p4_vs', 'p4_game', 'p4_runover', 'p4_gun',
                  'p4_bullets', 'p4_vanya', 'p4_cont', 'p4_fail', 'p4_chase', 'p4_corner', 'p4_grab', 'p4_end']),
}
# One moment per part for the before/after shot: (scene, seconds into it, photo forced as a ghost or None)
SHOTS = {
    1: [('hall', 6.0, 'haunt_corridor'), ('epilogue', 6.0, None)],
    2: [('p2_hall', 5.0, 'haunt_silent')],
    3: [('p3_arrival', 5.0, 'haunt_platform')],
    4: [('p4_tape', 4.6, None), ('p4_timur', 4.0, 'haunt_gallery')],
}


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL, wait_until='load')
        await pg.get_by_text('Войти в архив', exact=True).tap()
        for n, (start, scenes) in PARTS.items():
            # 1. Opening in real time (the part's own start), then every scene of the part
            await pg.evaluate(f"triggerVHSEnding('{start}')")
            await pg.wait_for_timeout(9000)
            if not BEFORE:
                score = await pg.evaluate(f"(() => {{ const a = vhsSnd('score{n}'); return [vhs.playing.has('score{n}'), !a.paused, a.currentTime > 0.5, a.volume]; }})()")
                print('part', n, 'score', score)
                assert score[0] and score[1] and score[2] and score[3] > 0.05, score
                others = await pg.evaluate(f"[1,2,3,4].filter(k => k !== {n} && !vhsSnd('score' + k).paused)")
                assert not others, others
                loaded = await pg.evaluate(f"VHS_HAUNT[{n}].map(k => vhsImgOk(vhsImgs[k]))")
                assert all(loaded), loaded
            await pg.evaluate('vhs.speed = 3')
            for sc in scenes:
                await pg.evaluate(f"vhsGo('{sc}')")
                await pg.wait_for_timeout(1200)
                if not BEFORE and sc in ('p3_lasers', 'p4_game', 'p2_chase', 'p4_bullets', 'flash'):
                    assert await pg.evaluate('vhsHauntOk()') is False, sc
            assert await pg.evaluate('vhs && vhs.part') == n
            # 2. The atmospheric moment for before/after
            for i, (sc, t, ghost) in enumerate(SHOTS[n]):
                await pg.evaluate(f"triggerVHSEnding('{sc}'); vhs.speed = 4")
                await pg.wait_for_function(f"vhs.t >= {t}", timeout=20000)
                await pg.evaluate('vhs.speed = 1')
                if ghost and not BEFORE:
                    await pg.evaluate(f"vhs.hauntNext = 1e9; vhs.hauntScene = vhs.scene; vhs.hauntGhost = {{ k: '{ghost}', t0: vhs.total - 500, dur: 1000, dx: 0 }}")
                await pg.wait_for_timeout(450)
                await pg.screenshot(path=os.path.join(OUT, f'part{n}_{chr(97 + i)}_{TAG}.png'))
            if not BEFORE:
                # 3. A scare frame appears for a split second and is gone again
                await pg.evaluate(f"triggerVHSEnding('{SHOTS[n][-1][0]}'); vhs.calm = false")
                await pg.wait_for_timeout(1500)
                await pg.evaluate("vhsPlay('hit', 0.01)")
                assert await pg.evaluate('!!vhs.hauntFlash') or n == 4 and SHOTS[n][-1][0] == 'p4_tape'
                await pg.wait_for_timeout(600)
                assert await pg.evaluate('!vhs.hauntFlash || vhs.total < vhs.hauntFlash.until')
            await pg.evaluate('resetVHSEnding()')
        print('errors', errors)
        assert not errors, errors
        await br.close()
        print('OK', TAG)


asyncio.run(main())
