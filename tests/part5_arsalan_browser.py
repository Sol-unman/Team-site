import asyncio,json,os,sys
from playwright.async_api import async_playwright
async def main():
 async with async_playwright() as p:
  br=await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
  pg=await br.new_page(viewport={'width':1280,'height':800})
  errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  await pg.goto(__import__('pathlib').Path(__file__).resolve().parents[1].joinpath('index.html').as_uri(),wait_until='load')
  await pg.get_by_text('Войти в архив',exact=True).click()
  await pg.locator('#main-title').click(click_count=3)
  await pg.locator('#ui-dialog-input').fill('1108')
  await pg.get_by_role('button',name='Войти',exact=True).click()
  await pg.locator('#dev-search-input').fill('Битва')
  await pg.get_by_role('button',name='⚔️ VHS: часть V · Битва (сразу)',exact=True).click()
  await pg.wait_for_function("vhs && vhs.scene === 'p5_battle' && vhs.p5")
  await pg.wait_for_function("vhs.p5.lenFixed && vhs.p5.song && !vhsSnd('p5song').paused && vhsSnd('p5song').currentTime > .1")
  audio = await pg.evaluate("() => ({duration:vhsSnd('p5song').duration, battleLength:vhs.p5.L, playing:!vhsSnd('p5song').paused, source:vhsSnd('p5song').getAttribute('src')})")
  assert 95 < audio['duration'] < 97 and abs(audio['battleLength']-audio['duration']) < .1, audio
  assert audio['playing'] and audio['source']=='part5_song.mp3',audio
  # Advance only the battle clock, not the phase or rendering logic.
  await pg.evaluate('vhs.p5.t=vhs.p5.L*0.21; vhs.p5.inv=30')
  await pg.wait_for_function("vhs.p5.phase===1 && vhs.p5.stage==='fight' && vhs.p5.ghosts[1].a > .9")
  await pg.mouse.move(620,650);await pg.keyboard.press('Space')
  await pg.screenshot(path=os.path.join(os.environ.get('ARTIFACT_DIR', '/tmp'), sys.argv[1]+'-phase2.png'))
  state=await pg.evaluate("""() => ({scene:vhs.scene,phase:vhs.p5.phase,stage:vhs.p5.stage,source:VHS_IMAGES.p5arsalan,loaded:vhsImgOk(vhsImgs.p5arsalan),size:[vhsImgs.p5arsalan.naturalWidth,vhsImgs.p5arsalan.naturalHeight],crop:VHS5_DEAD[1].crop,dead:VHS5_DEAD.map(d=>d.id),otherSource:VHS_IMAGES.arsalan})""")
  if sys.argv[1]=='after':
   assert state['source']=='arsalan_photo_from_sanji.jpg',state
   assert state['size']==[900,1004],state
   assert state['loaded'] and state['dead']==['sanji','arsalan','artem'],state
   assert state['otherSource']!='arsalan_photo_from_sanji.jpg',state
   await pg.evaluate('vhs.p5.t=vhs.p5.L*.65; vhs.p5.inv=30')
   await pg.wait_for_function("vhs.p5.phase===3 && vhs.p5.stage==='fight' && vhs.p5.ghosts[1].a > .9")
   await pg.screenshot(path=os.path.join(os.environ.get('ARTIFACT_DIR', '/tmp'),'after-phase4.png'))
   assert await pg.evaluate("!!vhs5Face('p5arsalan',VHS5_DEAD[1].crop,'#d8c39c')")
  assert errors==[],errors
  print(json.dumps({'browser':state,'audio':audio,'pageerrors':errors},ensure_ascii=False))
  await br.close()
asyncio.run(main())
