'use strict';

// Run with node tools/check_home_portrait.cjs. No existing pair, server or album is used.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');

const root = path.resolve(__dirname, '..');
const out = process.argv[2]||path.join(root, 'output/playwright/portrait');
const errors = [], uploads = [];
const panel = '.house-drawer[data-panel="portrait"]';
const photo = panel+' canvas';
const save = panel+' [data-command="portrait-save"]:enabled';
const tap = (p, command) => p.locator('[data-command="'+command+'"]:visible').first().tap();
const shot = (p, file) => p.screenshot({path:path.join(out, file+'.png')});
const digest = data => createHash('sha256').update(data).digest('hex');
const api = (p, endpoint) => p.evaluate(async endpoint => {
  const headers = {Authorization:'Bearer '+localStorage.getItem('heart-note-session')};
  const r = await fetch('/heart-note/api/'+endpoint,{headers,cache:'no-store'});
  if (!r.ok) throw Error(endpoint+' HTTP '+r.status);
  return r.json();
}, endpoint);
const home = p => api(p,'home?scene=2');
const album = async p => (await api(p,'vault')).photos;

// End the Python server via stdin so its temporary SQLite directory is cleaned on Windows too.
function launchServer() {
  const bootstrap = [
    'import sys,runpy,threading,_thread',
    'def stop():',
    '    sys.stdin.buffer.read()',
    '    _thread.interrupt_main()',
    'threading.Thread(target=stop,daemon=True).start()',
    "sys.argv=['tools/play_home.py','--local-album','--port','0']",
    "runpy.run_path('tools/play_home.py',run_name='__main__')"
  ].join('\n');
  return spawn(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),
    ['-B','-X','utf8','-c',bootstrap],{cwd:root,windowsHide:true,stdio:['pipe','pipe','inherit']});
}

async function phone(browser, base, width, height) {
  const context = await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,
    deviceScaleFactor:2,serviceWorkers:'block'});
  await context.route('**/*',async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin!==base.origin) {
      errors.push('Unexpected request to '+url.origin);
      return route.abort('blockedbyclient');
    }
    if (url.pathname==='/heart-note/api/vault' && req.method()==='POST') {
      const {id,mime,data} = req.postDataJSON();
      uploads.push({id,mime,hash:digest(Buffer.from(data,'base64'))});
      if (uploads.length===1) {
        // Commit to the actual local vault and lose the acknowledgement only.
        const response = await route.fetch({maxRedirects:0});
        if (!response.ok()) errors.push('First upload HTTP '+response.status());
        await response.dispose();
        return route.abort('connectionreset');
      }
    }
    return route.continue();
  });
  await context.routeWebSocket('**/*',ws=>{errors.push('Unexpected WebSocket');ws.close();});
  const page = await context.newPage();
  page.setDefaultTimeout(38000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base.href);
  return page;
}

async function enter(p) {
  await p.locator('[data-tab=home]').tap();
  await p.locator('.house-opening').waitFor({state:'hidden'});
  await p.locator('.little-house.is-overview').waitFor();
  await tap(p,'self');
  await p.locator('.little-house.is-room').waitFor();
  await p.locator('[data-command="portrait"]:visible').first().waitFor();
}

async function checkWidth(p) {
  const layout = await p.locator(panel).evaluate(el => {
    const box = el.querySelector('canvas').getBoundingClientRect();
    return {screen:innerWidth,page:document.documentElement.scrollWidth,
      client:el.clientWidth,scroll:el.scrollWidth,left:box.left,right:box.right,width:box.width};
  });
  assert(layout.page<=layout.screen+1 && layout.scroll<=layout.client+1 &&
    layout.left>=-1 && layout.right<=layout.screen+1 && layout.width>0,JSON.stringify(layout));
}

async function preview(p) {
  await p.locator(save).waitFor();
  const drawing = await p.locator(photo).evaluate(c => [c.width,c.height,c.toDataURL('image/jpeg')]);
  assert.deepEqual(drawing.slice(0,2),[1200,900]);
  return digest(drawing[2]);
}

async function run(a,b) {
  await a.locator('#create').tap();
  await a.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>=4);
  await b.locator('#invite-input').fill(await a.locator('#invite-code').innerText());
  await b.locator('#join').tap();
  await Promise.all([enter(a),enter(b)]);
  const first = await home(a), second = await home(b);
  assert.equal(first.role,'1'); assert.equal(second.role,'2');
  await shot(a,'01-room');
  await shot(b,'01-small-room');
  const tints = new Set();
  for (const [light,hour] of [['night',21],['sunset',18],['afternoon',14],['morning',10]]) {
    await a.clock.setFixedTime(new Date(2026,11,16,hour));
    await a.evaluate(()=>window.dispatchEvent(new Event('resize')));
    await a.waitForTimeout(930);
    tints.add(await a.locator('.house-stage canvas').evaluate(c => c.toDataURL().length));
    await shot(a,'01-'+light);
  }
  assert.equal(tints.size,4);
  await tap(a,'overview');
  await a.waitForTimeout(750);
  await shot(a,'01-map');
  await a.locator('[data-room=living]').tap();
  await a.waitForTimeout(750);
  assert.deepEqual((await home(a)).positions,first.positions);
  await tap(a,'decorate');
  await tap(a,'rugs');
  assert.equal(first.rugs.living,'none');
  await a.locator('[data-rug="lily"]').tap();
  assert.deepEqual((await home(b)).rugs,first.rugs);
  await shot(a,'01-rug');
  await tap(a,'save');
  await a.locator('[data-command="save"]').waitFor({state:'hidden'});
  const styled=await home(b);
  assert.deepEqual(styled.rugs,{...first.rugs,living:'lily'});
  assert.deepEqual(styled.layoutVersions,first.layoutVersions);
  await shot(a,'01-lily');
  await tap(a,'decorate');
  await tap(a,'rugs');
  await a.locator('[data-rug="moon"]').tap();
  await tap(a,'close');await a.getByRole('button',{name:'放弃修改'}).tap();
  assert.deepEqual((await home(b)).rugs,styled.rugs);
  console.log('PASS rug preview, shared save and cancel independent of furniture layout');
  await tap(a,'wardrobe');
  await a.locator('[data-wardrobe-tab="top"]').tap();
  await a.locator('[data-wardrobe-item="cable-cardigan"]').tap();
  await shot(a,'02-cardigan');
  await tap(a,'wardrobe-save');
  await a.locator('.wardrobe-closet').waitFor({state:'hidden'});
  const changed = await home(b);
  assert.equal(changed.garments['1'].top,'cable-cardigan');
  assert.deepEqual(changed.garments['2'],first.garments['2']);
  console.log('PASS two independent room sessions and peer outfit');

  await tap(b,'portrait');
  await preview(b); await checkWidth(b); await shot(b,'03-narrow-320');
  await tap(b,'close');
  await tap(a,'portrait');
  await preview(a); await checkWidth(a);
  const places = new Set(), poses = new Set();
  for (const place of ['kitchen','bedroom','terrace','balcony','living']) {
    await a.locator('[data-portrait-place="'+place+'"]').tap();
    places.add(await preview(a));
    await shot(a,'04-'+place);
  }
  assert.equal(places.size,5,'Each background should change the canvas');
  for (const pose of ['wave','walk','idle']) {
    await a.locator('[data-portrait-pose="'+pose+'"]').tap();
    poses.add(await preview(a));
    await shot(a,'05-'+pose);
  }
  assert.equal(poses.size,3,'Each pose should change the canvas');
  const beforeSwap = await preview(a);
  await tap(a,'portrait-swap');
  assert.notEqual(await preview(a),beforeSwap);
  await shot(a,'06-swap');
  assert.equal(uploads.length,0);
  assert.deepEqual(await album(b),[]);
  const composed = await home(b);
  for (const key of ['positions','actors','garments','frames']) assert.deepEqual(composed[key],changed[key],key);
  console.log('PASS 320px layout, five backgrounds, three poses and swapping without a shared write');

  const dropped = a.waitForEvent('requestfailed',req =>
    req.method()==='POST' && new URL(req.url()).pathname==='/heart-note/api/vault');
  await tap(a,'portrait-save');
  await dropped;
  await a.locator(save).waitFor();
  assert.equal((await album(b)).length,1);
  await shot(a,'07-retry');
  await tap(a,'portrait-save');
  await a.locator('[data-command="portrait-frame"]:enabled').waitFor();
  assert.equal(uploads.length,2);
  assert.deepEqual(uploads[1],uploads[0],'Retry must reuse the UUID and exact JPEG bytes');
  assert.equal(uploads[0].mime,'image/jpeg');
  const photos = await album(b);
  assert.equal(photos.length,1);
  const saved = photos[0];
  assert.equal(saved.id,uploads[0].id); assert.equal(saved.mine,false);
  assert.equal(saved.url,'/heart-note/api/vault/photos/'+saved.id);
  const jpeg = await b.evaluate(async url => {
    const headers = {Authorization:'Bearer '+localStorage.getItem('heart-note-session')};
    const r = await fetch(url,{headers,cache:'no-store'});
    if (!r.ok) throw Error('Photo HTTP '+r.status);
    const blob = await r.blob(), img = await createImageBitmap(blob);
    const hash = await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    const result = [blob.type,img.width,img.height,Array.from(new Uint8Array(hash))];
    img.close(); return result;
  },saved.url);
  assert.deepEqual(jpeg.slice(0,3),['image/jpeg',1200,900]);
  assert.equal(Buffer.from(jpeg[3]).toString('hex'),uploads[0].hash);
  await shot(a,'08-saved');
  console.log('PASS lost acknowledgement, idempotent retry and peer JPEG decoding');
  await tap(a,'portrait-frame');
  await a.getByText('合影已挂在客厅。',{exact:true}).waitFor();
  await b.waitForFunction(async id => {
    const headers = {Authorization:'Bearer '+localStorage.getItem('heart-note-session')};
    const r = await fetch('/heart-note/api/home?scene=2',{headers,cache:'no-store'});
    return r.ok && (await r.json()).frames.living===id;
  },saved.id,{polling:250});
  assert.deepEqual((await home(b)).frames,{...changed.frames,living:saved.id});
  assert.equal(uploads.length,2);
  assert.deepEqual(errors,[]);
  console.log('PASS living room frame synchronized without a second photo or other frame changes');
  await tap(a,'close');
  await a.evaluate(()=>{
    const prior=window.HomeResidents.paint;
    window.homeActors={};
    window.HomeResidents.paint=function(context,role,x,y,size,...args){
      if(context.canvas.matches('.house-stage canvas')){
        const rect=context.canvas.getBoundingClientRect();
        const p=new DOMPoint(x,y-size*.63).matrixTransform(context.getTransform());
        window.homeActors[Number(role)-1]=[rect.x+p.x*rect.width/context.canvas.width,rect.y+p.y*rect.height/context.canvas.height];
      }
      return prior.call(this,context,role,x,y,size,...args);
    };
  });
  await a.waitForFunction(()=>window.homeActors[0]);
  await a.touchscreen.tap(...await a.evaluate(()=>window.homeActors[0]));
  await a.locator('.wardrobe-closet').waitFor();
  await tap(a,'close');
  await b.locator('[data-room=living]').tap();
  await a.waitForFunction(()=>window.homeActors[1]);
  await a.waitForTimeout(1200);
  await a.touchscreen.tap(...await a.evaluate(()=>window.homeActors[1]));
  await b.waitForFunction(async()=>{
    const headers={Authorization:'Bearer '+localStorage.getItem('heart-note-session')};
    const r=await fetch('/heart-note/api/home?scene=2',{headers});
    return (await r.json()).waves?.['1']?.place==='living';
  },null,{polling:300});
  await shot(a,'09-wave');
  console.log('PASS tap your own character for the wardrobe and send a heart to the other');
  assert.deepEqual(errors,[]);
}

async function main() {
  await fs.mkdir(out,{recursive:true});
  const server = launchServer();
  let browser,a,b;
  try {
    const reader = createInterface({input:server.stdout});
    const [line] = await Promise.race([once(reader,'line'),once(server,'exit').then(([code])=>{
      throw Error('Temporary server exited with '+code);
    })]);
    assert.match(line,/^http:\/\/127\.0\.0\.1:\d+\/heart-note\/$/);
    const base = new URL(line);
    browser = await chromium.launch({channel:'chromium',headless:true});
    [a,b] = await Promise.all([phone(browser,base,390,844),phone(browser,base,320,568)]);
    await run(a,b);
  } catch (e) {
    if (a) await shot(a,'failed-a').catch(()=>{});
    if (b) await shot(b,'failed-b').catch(()=>{});
    if (errors.length) console.error(errors);
    throw e;
  } finally {
    await browser?.close();
    if (server.exitCode===null) {
      const ended = once(server,'exit');
      server.stdin.end();
      await Promise.race([ended,new Promise(resolve=>setTimeout(resolve,4000).unref())]);
      if (server.exitCode===null) server.kill();
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
