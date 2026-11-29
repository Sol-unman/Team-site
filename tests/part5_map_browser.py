"""Part V opens from the school map on a phone and starts the tape that leads into the battle.

    ARTIFACT_DIR=/tmp python tests/part5_map_browser.py
Headless Chromium at 390x844 with touch emulation, file:// page, clean localStorage (part 4 never played).
"""
import asyncio, os, pathlib, time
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
        await pg.evaluate('localStorage.clear()')
        await pg.reload(wait_until='load')
        await pg.get_by_text('Войти в архив', exact=True).tap()
        await pg.evaluate('schoolMapOpen()')  # same call as «🗺 Карта школы» and the terminal command «map»
        await pg.wait_for_selector('#school-map[open]')
        tape = pg.locator('#school-map-svg .sm-tape[data-i="4"]')
        cls = await tape.get_attribute('class')
        assert 'is-locked' not in cls and 'is-new' in cls, cls
        await tape.tap()
        btn = pg.locator('#school-map-card .school-map__play')
        await btn.scroll_into_view_if_needed()
        assert (await btn.inner_text()).strip() == '▶ Смотреть' and await btn.is_enabled()
        card = await pg.locator('#school-map-card').inner_text()
        assert 'ЧАСТЬ V' in card and 'Зритель' in card and '● Ещё не смотрел' in card, card
        await pg.screenshot(path=os.path.join(OUT, 'map_part5_open_phone.png'))
        await btn.tap()
        await pg.wait_for_function("vhs && vhs.part === 5 && vhs.scene === 'p5_tape'", timeout=10000)
        assert not await pg.evaluate('vhs.jumped || vhs.fromDev')
        t0 = time.time()
        await pg.wait_for_function("vhs.scene === 'p5_battle' && vhs.p5 && vhs.p5.stage === 'fight'", timeout=180000, polling=250)
        took = time.time() - t0
        await pg.screenshot(path=os.path.join(OUT, 'map_part5_battle_phone.png'))
        # A lost battle shows as «Просмотрена» on the map, not «Пройдена без проигрыша»
        await pg.evaluate("vhs.p5.second = true; vhs.p5.over = 'lose'; vhs.p5Lost = true; vhsGo('p5_lose')")
        await pg.wait_for_function("document.getElementById('vhs-end-title') && document.getElementById('vhs-end-title').offsetParent !== null && /КАССЕТА НЕ ВЫХОДИТ/.test(document.getElementById('vhs-end-title').textContent)", timeout=60000, polling=250)
        prog = await pg.evaluate("localStorage.getItem('vhsTapeProgress')")
        assert prog and '"5":"seen"' in prog, prog
        assert not errors, errors
        print(f'PASS map -> part V tape -> battle in {took:.1f}s; lost battle recorded as {prog}')
        await br.close()


asyncio.run(main())
