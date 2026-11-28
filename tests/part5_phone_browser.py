"""Part V battle on a phone: core-style touch controls and the second chance.

    ARTIFACT_DIR=/tmp python tests/part5_phone_browser.py
Runs headless Chromium at 390x844 with touch emulation (file:// page, no server needed).
"""
import asyncio, json, os, pathlib
from playwright.async_api import async_playwright

OUT = os.environ.get('ARTIFACT_DIR', '/tmp')
URL = pathlib.Path(__file__).resolve().parents[1].joinpath('index.html').as_uri()


async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL, wait_until='load')
        await pg.get_by_text('Войти в архив', exact=True).tap()
        await pg.evaluate("triggerVHSEnding('p5_battle')")
        await pg.wait_for_function("vhs && vhs.scene === 'p5_battle' && vhs.p5 && vhs.p5.stage === 'fight'", timeout=15000)
        # 0. The control hint fits the upright phone screen in full
        hint = await pg.evaluate("(() => { const e = $('vhs-prompt'), b = e.getBoundingClientRect(); return {l: b.left, r: b.right, sw: e.scrollWidth, cw: e.clientWidth, hidden: e.hidden}; })()")
        assert not hint['hidden'] and hint['l'] >= 0 and hint['r'] <= 390 and hint['sw'] <= hint['cw'], hint
        await pg.screenshot(path=os.path.join(OUT, 'phone_hint_390.png'))
        cdp = await ctx.new_cdp_session(pg)
        touch = lambda typ, pts: cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': pts})
        px = "[vhs.p5.x * Math.min(innerWidth, innerHeight), vhs.p5.y * Math.min(innerWidth, innerHeight)]"
        await pg.evaluate('vhs.p5.inv = 30')
        # 1. Touch anywhere: heroes go to the finger, 70 px above it (like the core boss fight)
        await touch('touchStart', [{'x': 100, 'y': 650, 'id': 1}])
        await pg.wait_for_timeout(400)
        x, y = await pg.evaluate(px)
        assert abs(x - 100) < 4 and abs(y - 580) < 4, (x, y)
        for k in range(15):
            await touch('touchMove', [{'x': 100 + k * 15, 'y': 650 - k * 10, 'id': 1}])
            await pg.wait_for_timeout(16)
        await pg.wait_for_timeout(300)
        x, y = await pg.evaluate(px)
        assert abs(x - 310) < 4 and abs(y - 440) < 4, (x, y)
        # 2. A second finger on «РЫВОК» dashes and does not move the target
        bx, by = await pg.evaluate("(() => { const r = $('vhs5-dash').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
        await touch('touchStart', [{'x': 310, 'y': 510, 'id': 1}, {'x': bx, 'y': by, 'id': 2}])
        await pg.wait_for_timeout(60)
        dash = await pg.evaluate("[vhs.p5.dashCd, Math.round(vhs.p5.ty * Math.min(innerWidth, innerHeight))]")
        assert dash[0] > 1.5 and dash[1] == 440, dash
        await touch('touchEnd', [])
        # 3. Losing the fifth life: dark, then blue edges, one blue life, Слава's line
        await pg.evaluate('vhs.p5.inv = 0; vhs.p5.dashT = 0; vhs.p5.hp = 1; vhs5Hurt()')
        await pg.wait_for_timeout(400)
        dark = await pg.evaluate("[vhs.scene, vhs.p5.hp, !!vhs.p5.second]")
        assert dark == ['p5_battle', 0, True], dark
        await pg.wait_for_function('vhs.p5.second.t >= 1.3')
        await pg.screenshot(path=os.path.join(OUT, 'second_chance_blue_phone.png'))
        blue = await pg.evaluate("[vhs.p5.hp, $('vhs5-hearts').querySelectorAll('.vhs5-heart-blue').length, vhs.dom.sub.textContent]")
        assert blue == [1, 1, 'СЛАВА: Ваня медленный балван'], blue
        await pg.wait_for_function('vhs.p5.second.done', timeout=5000)
        # 4. Losing the blue life ends in the usual defeat
        await pg.evaluate('vhs.p5.inv = 0; vhs.p5.dashT = 0; vhs5Hurt()')
        await pg.wait_for_timeout(200)
        assert await pg.evaluate('vhs.scene') == 'p5_lose'
        # 5. Retry from the checkpoint gets the second chance again
        await pg.evaluate('vhs5Retry()')
        await pg.wait_for_function("vhs.scene === 'p5_battle' && vhs.p5 && !vhs.p5.over", timeout=10000)
        assert await pg.evaluate('!vhs.p5.second')
        await pg.evaluate('vhs.p5.inv = 0; vhs.p5.dashT = 0; vhs.p5.hp = 1; vhs5Hurt()')
        await pg.wait_for_function('vhs.p5.second && vhs.p5.second.lit', timeout=5000)
        assert errors == [], errors
        print(json.dumps({'touch': [x, y], 'dash': dash, 'blue': blue, 'pageerrors': errors}, ensure_ascii=False))
        print('PASS')
        await br.close()


asyncio.run(main())
