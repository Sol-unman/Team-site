"""Parts I–IV easter eggs on a phone.

    ARTIFACT_DIR=/tmp python tests/parts1_4_eggs_browser.py
Headless Chromium at 390x844 with touch (file:// page). For every egg: start its scene, wait until the egg
is on screen, save a screenshot (egg_<id>_found.png; the tap point goes to taps.json), tap it with a finger,
check the reaction started and save egg_<id>_tap.png. Also checks: a tap elsewhere does nothing, calm mode
never screams, no egg during choices, challenges or the flash scene, egg pictures are not loaded at tape start.
"""
import asyncio, json, os, pathlib
from playwright.async_api import async_playwright

OUT = os.environ.get('ARTIFACT_DIR', '/tmp')
URL = (pathlib.Path(__file__).resolve().parents[1] / 'index.html').as_uri()
# egg id: (scene to start, seconds into it for the shot, ms after the tap for the reaction shot)
EGGS = {
    'p1_corridor': ('hall', 6.0, 330),
    'p1_desk': ('class', 3.6, 150),
    'p2_hand': ('p2_hall', 6.5, 200),
    'p2_camcorder': ('p2_class', 3.4, 500),
    'p3_ceiling': ('p3_arrival', 5.5, 220),
    'p4_static': ('p4_tape', 4.4, 380),
    'p4_return': ('p4_runover', 3.0, 150),
}
NOT_EGG = ['p2_signal', 'p3_choice', 'p3_punch', 'p4_click', 'p4_game', 'flash']


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL, wait_until='load')
        await pg.get_by_text('Войти в архив', exact=True).tap()
        await pg.evaluate("setCalmMode(false, { announce: false })")
        # egg pictures are not fetched when a tape starts, only ~3 s later
        await pg.evaluate("triggerVHSEnding()")
        await pg.wait_for_timeout(600)
        assert await pg.evaluate("Object.keys(vhsEggImgs).length") == 0
        await pg.wait_for_function("Object.keys(vhsEggImgs).length > 0", timeout=8000)
        assert await pg.evaluate("Object.keys(vhsEggImgs).sort().join()") == 'face,monster'
        taps = {}
        for egg, (scene, t, after) in EGGS.items():
            await pg.evaluate(f"triggerVHSEnding('{scene}'); vhs.speed = 6; vhs.hauntNext = 1e9")
            await pg.wait_for_function(f"vhs.total > 3 && vhs.t >= {t}", timeout=20000)
            await pg.evaluate("vhs.speed = 0.0001; vhs.hauntGhost = null")
            await pg.wait_for_function(f"vhs.eggHit && vhs.eggHit.e.id === '{egg}'", timeout=5000)
            await pg.wait_for_timeout(200)
            box = await pg.evaluate("(() => { const r = vhs.canvas.getBoundingClientRect(), [x0, y0, x1, y1] = vhs.eggHit.box;"
                                    " return [r.left + (x0 + x1) / 2 / vhs.W * r.width, r.top + (y0 + y1) / 2 / vhs.H * r.height,"
                                    " (x1 - x0) / vhs.W * r.width, (y1 - y0) / vhs.H * r.height]; })()")
            taps[egg] = box
            assert 0 < box[0] < 390 and 0 < box[1] < 844, (egg, box)
            await pg.screenshot(path=os.path.join(OUT, f'egg_{egg}_found.png'))
            # a tap far away from the egg does nothing
            await pg.touchscreen.tap(40 if box[0] > 195 else 350, 760 if box[1] < 500 else 150)
            assert await pg.evaluate("!vhs.egg"), egg
            await pg.evaluate("vhs.speed = 1")
            await pg.touchscreen.tap(box[0], box[1])
            assert await pg.evaluate(f"!!vhs.egg && vhs.egg.e.id === '{egg}' && vhs.eggDone['{egg}']"), egg
            await pg.wait_for_timeout(after)
            await pg.evaluate("vhs.speed = 0.0001")
            await pg.wait_for_timeout(150)
            await pg.screenshot(path=os.path.join(OUT, f'egg_{egg}_tap.png'))
            await pg.evaluate("vhs.speed = 1")
            await pg.wait_for_timeout(1600)
            assert await pg.evaluate("!vhs.egg"), egg
            assert await pg.evaluate(f"!vhs.eggHit || vhs.eggHit.e.id !== '{egg}'"), egg  # once per showing
            print('egg', egg, 'ok, tap at', [round(v) for v in box[:2]], 'area', [round(v) for v in box[2:]])
        # the corridor monster in calm mode: steps back into the dark, no scream
        await pg.evaluate("setCalmMode(true, { announce: false })")
        await pg.evaluate("triggerVHSEnding('hall'); vhs.speed = 6")
        await pg.wait_for_function("vhs.total > 3 && vhs.t > 5 && vhs.eggHit", timeout=20000)
        await pg.evaluate("vhs.speed = 1; vhsEggFire(vhs.eggHit.e)")
        await pg.wait_for_timeout(300)
        assert await pg.evaluate("vhs.calm && !vhs.playing.has('scream')")
        await pg.screenshot(path=os.path.join(OUT, 'egg_p1_corridor_calm.png'))
        await pg.evaluate("setCalmMode(false, { announce: false })")
        # no egg in choices, challenges or the flash scene
        for sc in NOT_EGG:
            await pg.evaluate(f"triggerVHSEnding('{sc}')")
            await pg.wait_for_timeout(1500)
            assert await pg.evaluate("!vhs.eggHit"), sc
        await pg.evaluate('resetVHSEnding()')
        json.dump(taps, open(os.path.join(OUT, 'taps.json'), 'w'))
        print('errors', errors)
        assert not errors, errors
        await br.close()
        print('OK eggs')


asyncio.run(main())
