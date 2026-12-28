/** Local acceptance: npm install --no-save playwright; node tests/corridor_browser.cjs
 * CHROMIUM=/usr/bin/chromium ARTIFACT_DIR=/tmp/corridor-qa optional.
 * BEFORE_SITE=/path/to/base captures the base DEV panel only, same product controls.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const { spawn } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.ARTIFACT_DIR || '/tmp/corridor-qa'; fs.mkdirSync(out,{recursive:true});
(async()=>{
 const root = process.env.BEFORE_SITE || path.resolve(__dirname,'..');
 const server = spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{cwd:root,stdio:'ignore'});
 let browser;
 try {
  await new Promise(r=>setTimeout(r,500));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
  await ctx.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
  const page=await ctx.newPage(); const errors=[],requests=[];page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>requests.push(r.url()));
  await page.goto('http://127.0.0.1:8765/',{waitUntil:'load'});
  await page.getByRole('button',{name:'Войти в архив',exact:true}).tap();
  await page.locator('#main-title').tap();await page.locator('#main-title').tap();await page.locator('#main-title').tap();
  const dialog=page.getByRole('dialog').filter({has:page.getByText('Доступ разработчика',{exact:true})});
  await dialog.locator('input').fill('1337');await dialog.getByRole('button',{name:'Войти',exact:true}).tap();
  await page.locator('#dev-panel').waitFor({state:'visible'});await page.waitForTimeout(400);
  await page.screenshot({path:path.join(out,process.env.BEFORE_SITE?'dev-before.png':'dev-panel-phone.png')});
  if(process.env.BEFORE_SITE){console.log('PASS before product DEV capture');return;}
  assert.equal(requests.filter(u=>/\/corridor\//.test(u)).length,0,'3D files must be lazy');
  const saved=await page.evaluate(()=>localStorage.getItem('sound_muted'));
  await page.locator('#dev-rust-corridor').tap();
  const frame=page.frameLocator('#rust-corridor-overlay iframe');
  await frame.locator('#controls').waitFor({state:'visible',timeout:60000});
  const child=page.frames().find(f=>f.url().endsWith('/corridor/index.html'));
  await child.waitForFunction(()=>window.corridorDiagnostics?.frames>3);
  assert.equal(await page.evaluate(()=>corridorAudioMuted),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('sound_muted')),saved);
  console.log('RUNNING',await child.evaluate(()=>window.corridorDiagnostics));
  const on=await page.screenshot({path:path.join(out,'corridor-phone.png')});
  await frame.locator('#flashlight').tap();await page.waitForTimeout(180);
  const off=await page.screenshot({path:path.join(out,'corridor-flashlight-off-phone.png')});
  async function pixels(buffer) { return page.evaluate(async data => {
    const image=new Image();image.src=data;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
    const g=c.getContext('2d');g.drawImage(image,0,0);const scale=image.width/390;
    const mean=(x,y,w,h)=>{const a=g.getImageData(Math.round(x*scale),Math.round(y*scale),Math.round(w*scale),Math.round(h*scale)).data;let rgb=[0,0,0];for(let i=0;i<a.length;i+=4)for(let k=0;k<3;k++)rgb[k]+=a[i+k];return rgb.map(v=>v/(a.length/4));};
    return {window:mean(3,360,10,50),floor:mean(150,525,90,110)};
  }, 'data:image/png;base64,'+buffer.toString('base64')); }
  const onPixels=await pixels(on),offPixels=await pixels(off);
  console.log('PIXELS',JSON.stringify({on:onPixels,off:offPixels}));
  assert.ok(offPixels.window.reduce((a,b)=>a+b)/3<110,'Night windows must not be flat white: emissiveTexture must be sampled');
  assert.ok(onPixels.floor.reduce((a,b)=>a+b)-offPixels.floor.reduce((a,b)=>a+b)>18,'Flashlight must visibly illuminate the floor');
  await frame.locator('#flashlight').tap();

  // Real pointer events drive the on-screen touch joystick (not Rust state injection).
  const before=await child.evaluate(()=>window.corridorDiagnostics.position);
  const box=await frame.locator('#joystick').boundingBox();
  const touch=await ctx.newCDPSession(page);
  const sendTouch=(type,points)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id=0])=>({x,y,id}))});
  await sendTouch('touchStart',[[box.x+box.width/2,box.y+box.height/2]]);
  await sendTouch('touchMove',[[box.x+box.width/2,box.y+box.height*.15]]);
  await child.waitForFunction(p=>{const a=window.corridorDiagnostics.position;return Math.hypot(a[0]-p[0],a[2]-p[2])>.15;},before,{timeout:20000});await sendTouch('touchEnd',[]);
  const after=await child.evaluate(()=>window.corridorDiagnostics.position);assert.ok(Math.hypot(after[0]-before[0],after[2]-before[2])>.15,'touch walk');
  const scene=await frame.locator('#scene').boundingBox();
  const lookBefore=await child.evaluate(()=>window.corridorDiagnostics.orientation);
  await sendTouch('touchStart',[[scene.width*.8,scene.height*.45]]);
  await sendTouch('touchMove',[[scene.width*.6,scene.height*.43]]);
  await sendTouch('touchEnd',[]);
  const lookAfter=await child.evaluate(()=>window.corridorDiagnostics.orientation);assert.notDeepEqual(lookAfter,lookBefore,'finger look');
  await frame.locator('#flashlight').tap();assert.equal(await child.evaluate(()=>window.corridorDiagnostics.flashlight),false);
  await frame.locator('#flashlight').tap();
  await frame.locator('#help').tap();await frame.getByRole('button',{name:'Вернуться ко входу'}).tap();
  const reset=await child.evaluate(()=>window.corridorDiagnostics.position);assert.deepEqual(reset,before);
  await page.setViewportSize({width:844,height:390});await page.waitForTimeout(250);await page.screenshot({path:path.join(out,'corridor-landscape.png')});
  await page.setViewportSize({width:390,height:844});await frame.locator('#back').tap();
  await page.locator('#rust-corridor-overlay').waitFor({state:'detached'});assert.equal(await page.locator('#rust-corridor-overlay').count(),0);assert.equal(await page.evaluate(()=>corridorAudioMuted),false);
  assert.equal(await page.evaluate(()=>localStorage.getItem('sound_muted')),saved);
  await page.locator('#dev-panel').waitFor({state:'visible'});
  // Repeat entry and close verifies teardown/new Wasm instance rather than stale loops.
  await page.locator('#dev-rust-corridor').tap();await frame.locator('#controls').waitFor({state:'visible',timeout:60000});await frame.locator('#back').tap();
  const unsupported=await ctx.newPage();
  await unsupported.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args);};});
  await unsupported.goto('http://127.0.0.1:8765/corridor/');await unsupported.locator('#status.error').waitFor({state:'visible'});
  assert.match(await unsupported.locator('#progress').innerText(),/WebGL2/);await unsupported.screenshot({path:path.join(out,'webgl2-unavailable-phone.png')});await unsupported.close();
  // Desktop keyboard path, real browser controls; no virtual camera movement calls.
  const desktop=await browser.newPage({viewport:{width:1280,height:800}});await desktop.goto('http://127.0.0.1:8765/corridor/');
  await desktop.waitForFunction(()=>window.corridorDiagnostics?.frames>2);
  const desktopPos=await desktop.evaluate(()=>window.corridorDiagnostics.position);
  const mouseBefore=await desktop.evaluate(()=>window.corridorDiagnostics.orientation);
  await desktop.locator('#scene').click({position:{x:700,y:300}});await desktop.mouse.move(760,330);
  await desktop.waitForTimeout(100);assert.notDeepEqual(await desktop.evaluate(()=>window.corridorDiagnostics.orientation),mouseBefore,'mouse look');
  await desktop.keyboard.press('r');
  await desktop.keyboard.down('w');await desktop.waitForFunction(p=>{const a=window.corridorDiagnostics.position;return Math.hypot(a[0]-p[0],a[2]-p[2])>.15;},desktopPos,{timeout:20000});await desktop.keyboard.up('w');
  const moved=await desktop.evaluate(()=>window.corridorDiagnostics.position);assert.ok(Math.hypot(moved[0]-desktopPos[0],moved[2]-desktopPos[2])>.15);
  await desktop.keyboard.press('f');assert.equal(await desktop.evaluate(()=>window.corridorDiagnostics.flashlight),false);
  await desktop.keyboard.press('r');assert.deepEqual(await desktop.evaluate(()=>window.corridorDiagnostics.position),desktopPos);
  await desktop.screenshot({path:path.join(out,'corridor-desktop.png')});await desktop.close();
  assert.deepEqual(errors,[]);console.log('PASS: product DEV/PIN → lazy Rust scene → touch walk/look → flashlight → reset → resize → back/re-entry; WebGL2 fallback; desktop keyboard');
 } finally {await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
