/* Run alongside tools/play_home.py --port 18321 --local-album. */
const { chromium } = require('playwright');
const { mkdir } = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

const port = Number(process.argv[2] || 18321);
const base = 'http://127.0.0.1:' + port + '/heart-note/';
const evidence = process.argv[3] || path.join(__dirname, '../docs/home-evidence');
const command = (p, name) => p.locator('button[data-command="' + name + '"]:visible').first().tap();
const room = (p, place) => p.locator('button[data-room="' + place + '"]:visible').first().tap();
const shot = (p, name) => p.screenshot({path:path.join(evidence, name+'.png')});
async function api(page, route, body) {
  return page.evaluate(async ({route,body})=>{
    const response=await fetch('/heart-note/api/'+route,{
      method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('heart-note-session')},
      body:body?JSON.stringify(body):undefined
    });
    if(!response.ok)throw Error('HTTP '+response.status+' '+route);
    return response.json();
  }, {route,body});
}
async function enter(page) {
  await page.locator('[data-tab=home]').tap();
  await page.locator('.house-opening').waitFor({state:'hidden'});
}
async function scenario(browser) {
  await mkdir(evidence,{recursive:true});
  const devices=[[390,844],[393,852]];
  const contexts=await Promise.all(devices.map(([width,height])=>browser.newContext({
    viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'
  })));
  const [a,b]=await Promise.all(contexts.map(context=>context.newPage()));
  for(const page of [a,b]){
    page.setDefaultTimeout(17000);
    page.on('pageerror',error=>{console.error('page error',error.message);process.exitCode=1;});
    await page.goto(base);
  }
  await a.locator('#create').tap();
  await a.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>=4);
  await b.locator('#invite-input').fill(await a.locator('#invite-code').innerText());
  await b.locator('#join').tap();
  await Promise.all([enter(a),enter(b)]);
  await Promise.all([room(a,'kitchen'),room(b,'kitchen')]);
  await command(a,'cook');
  await a.locator('[data-dish="番茄炒蛋"]').tap();
  for(const item of [0,1])await a.locator('[data-cook-item="'+item+'"]').tap();
  await command(a,'cook-prepare');
  await a.locator('[data-command=cook-withdraw]').waitFor();
  await a.goto('about:blank');
  await command(b,'cook');
  await command(b,'cook-claim');
  await b.locator('[data-cook-item="0"]').tap();
  await b.reload();
  await enter(b);
  await room(b,'kitchen');
  await command(b,'cook');
  assert.equal(await b.locator('[data-cook-item="0"]').isDisabled(),true,'ingredient survives reload');
  await b.locator('[data-cook-item="1"]').tap();
  for(let i=0;i<4;i++)await command(b,'cook-stir');
  await command(b,'serve');
  await command(b,'enjoy');
  await b.getByText('已经上菜',{exact:false}).first().waitFor();
  await a.goto(base);await enter(a);await room(a,'kitchen');await command(a,'cook');await command(a,'enjoy');
  await a.getByText('两个人都尝过了').waitFor();
  await shot(a,'relay-meal');
  console.log('Kitchen: claim after sender leaves, recover ingredients after reload, serve, both taste.');
  await Promise.all([command(a,'close'),command(b,'close')]);
  await Promise.all([room(a,'balcony'),room(b,'bedroom')]);
  await command(a,'water');
  await a.waitForFunction(()=>document.querySelector('[data-command=water]')?.title.includes('1 次'));
  await command(a,'flowers');await command(a,'leave-flowers');await command(a,'withdraw-flowers');
  await command(a,'leave-flowers');
  await a.locator('button[data-command="withdraw-flowers"]:visible').waitFor();
  const gift=(await api(a,'home?scene=2')).bouquet.id;
  await command(b,'flowers');
  await b.locator('button[data-command="keep"][data-bouquet="'+gift+'"]:visible').tap();
  await b.getByText('上次的花束已经收好。').waitFor();
  assert.equal((await api(b,'home?scene=2')).careTotal,1);
  console.log('Garden: water once, withdraw unclaimed flowers, leave another bouquet and receive it in the bedroom.');
  await Promise.all([command(a,'close'),command(b,'close')]);
  await Promise.all([room(a,'living'),room(b,'living')]);
  await Promise.all([command(a,'notes'),command(b,'notes')]);
  await a.locator('.house-drawer textarea').fill('傍晚一起看花');await command(a,'send-note');
  await b.locator('[data-reply]').tap();await b.locator('.house-drawer textarea').fill('我带上相机');await command(b,'send-note');
  await a.getByText('我带上相机').waitFor();await a.getByText('已读',{exact:true}).first().waitFor();
  await shot(a,'relay-notes');
  await Promise.all([command(a,'close'),command(b,'close')]);
  const picture=await a.evaluate(()=>{
    const c=document.createElement('canvas');c.width=120;c.height=90;const g=c.getContext('2d');
    g.fillStyle='#f0d29d';g.fillRect(0,0,120,90);g.fillStyle='#5b7754';g.fillRect(12,12,96,66);
    g.fillStyle='white';g.font='20px sans-serif';g.fillText('小家',40,48);
    return {id:crypto.randomUUID(),mime:'image/png',data:c.toDataURL().split(',')[1]};
  });
  await api(a,'vault',picture);
  const photoRoute='**/vault/photos/'+picture.id;
  await b.route(photoRoute,route=>route.fulfill({status:403,contentType:'application/json',body:'{}'}));
  await command(a,'frame');await a.locator('[data-photo="'+picture.id+'"]').tap();
  await b.waitForFunction(async id=>{
    const r=await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}});
    return (await r.json()).frame===id;
  },picture.id);
  await command(b,'frame');
  await b.getByText('当前账号没有读取这张相片的权限。').waitFor();
  await b.unroute(photoRoute);
  await b.route(photoRoute,route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
  await command(b,'retry-photo');
  await b.getByText('找不到这张相片，可能已被移除。').waitFor();
  await b.unroute(photoRoute);
  await b.route(photoRoute,route=>route.abort('internetdisconnected'));
  await command(b,'retry-photo');
  await b.getByText('网络已断开，连接后可以重试。').waitFor();
  await b.unroute(photoRoute);await command(b,'retry-photo');
  await b.locator('.house-frame-preview').waitFor();
  await shot(b,'relay-frame');
  await api(a,'vault/remove',{id:picture.id});
  await b.locator('.house-frame-preview').waitFor({state:'hidden'});
  assert.equal((await api(b,'home?scene=2')).frame,null);
  console.log('Notes: quote and read receipts. Album: 403, 404, offline and retry, pair photo renders on peer, then removal.');
  await command(b,'close');
  await room(a,'terrace');
  await command(a,'more');await command(a,'invite');
  await command(b,'accept-invite');
  await b.waitForFunction(async ()=>{
    const response=await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}});
    return !!(await response.json()).invite?.acceptedAt;
  });
  await command(a,'close');
  await Promise.all([command(a,'rest'),command(b,'rest')]);
  const loser=await Promise.race([a,b].map(async p=>{
    await p.locator('[data-command=alternate-seat]').waitFor();
    return p;
  }));
  const contested=await api(a,'home?scene=2');
  assert.equal(Object.values(contested.actors).filter(actor=>actor.seat==='seat').length,1);
  await command(loser,'alternate-seat');
  await Promise.all([room(a,'living'),room(b,'living')]);
  await command(a,'more');await command(a,'rest');
  await command(b,'join-seat');
  await b.waitForFunction(async ()=>{
    const response=await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}});
    const state=await response.json();
    return Object.values(state.actors).filter(actor=>actor.seat==='seat').length===2;
  });
  await shot(b,'relay-seats');
  console.log('Invitations acknowledged on arrival. Two simultaneous single-seat taps choose one winner; loveseat fits both partners.');
}
(async()=>{
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  try{await scenario(browser);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
