/* Compare this branch with an isolated 0a63335 server using the same touch sequence. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const baseline=process.argv.includes('--baseline');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const command=(p,id)=>p.locator('button[data-command="'+id+'"]:visible').first();
const room=(p,id)=>p.locator('button[data-room="'+id+'"]:visible').first();
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function state(page,action){
  return page.evaluate(async action=>{
    const response=await fetch('/heart-note/api/home?scene=2',{method:action?'POST':'GET',
      headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session'),'Content-Type':'application/json'},
      body:action?JSON.stringify(action):undefined});
    const view=await response.json();if(!response.ok)throw Error(view.error);return view;
  },action);
}
async function run(browser){
  const contexts=await Promise.all([[390,844],[393,852]].map(([width,height])=>
    browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'no-preference'})));
  const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));
  const errors=[];
  for(const p of [a,b]){
    p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(14000);await p.goto(base);
  }
  await a.locator('#create').tap();
  await a.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>3);
  await b.locator('#invite-input').fill(await a.locator('#invite-code').innerText());await b.locator('#join').tap();
  for(const p of [a,b]){
    await p.locator('[data-tab=home]').tap();await p.locator('.house-opening').waitFor({state:'hidden'});
  }
  // Touch positions use rendered controls. This keeps the first tap inside the actual 620ms entry transition.
  const cdp=await contexts[0].newCDPSession(a);
  const point=async btn=>{const r=await btn.boundingBox();assert.ok(r);return {x:r.x+r.width/2,y:r.y+r.height/2};};
  const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const press=async btn=>{
    const p=await point(btn);await touch('touchStart',[p]);await delay(24);await touch('touchEnd',[]);return p;
  };
  const tapped=[];
  await a.exposeFunction('seatTouch',t=>tapped.push(t));
  await a.evaluate(()=>document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(b)window.seatTouch({id:b.dataset.command || b.dataset.room,at:e.timeStamp});
  },true));
  const walks=[];
  a.on('request',r=>{
    if(r.method()==='POST' && r.url().includes('/home?')){
      const body=r.postDataJSON();if(body.action==='walk')walks.push(body);
    }
  });
  async function sitImmediately(){
    const before=walks.length;
    await press(room(a,'living'));
    await command(a,'more').waitFor();
    await a.waitForFunction(()=>!document.querySelector('[data-command=more]').disabled);
    await press(command(a,'more'));
    const rest=command(a,'rest');
    await rest.waitFor();await delay(60);
    const pos=await press(rest);
    await delay(100);
    const taps=tapped.slice(-3);
    assert.deepEqual(taps.map(t=>t.id),['living','more','rest'],'real click landed on the intended button');
    return {posted:walks.slice(before).filter(x=>x.pose==='sit').length,elapsed:Math.round(taps[2].at-taps[0].at),pos};
  }
  const first=await sitImmediately();
  assert.ok(first.elapsed<620,'checked within camera transition ('+first.elapsed+' ms)');
  assert.equal(first.posted,baseline?0:1,'first tap seat request count');
  console.log('Normal motion: '+first.elapsed+'ms from room tap to rest, first tap sent '+first.posted+' seat request(s).');
  await delay(800);
  const before=walks.length;
  await command(a,'more').tap();await command(a,'rest').tap();await delay(100);
  const retry=walks.slice(before).filter(x=>x.pose==='sit').length;
  console.log('Settled room: short tap sent '+retry+' seat request(s).');
  assert.equal(retry,baseline?1:0);
  await state(a,{action:'walk',place:'living',x:8,y:10,pose:'idle'});
  await delay(380);
  // Let a real peer write arrive between a primary pointer going down and up on the drawer.
  await command(a,'more').tap();
  const rest=command(a,'rest');
  await rest.waitFor();await delay(220);
  const pos=await point(rest);
  const previous=walks.length;
  await touch('touchStart',[pos]);
  const refreshed=a.waitForResponse(async r=>r.url().includes('live=1') && r.ok() && (await r.json()).careTotal===1);
  await state(b,{action:'water'});
  await refreshed;await delay(100);await touch('touchEnd',[]);await delay(120);
  const acrossPoll=walks.slice(previous).filter(x=>x.pose==='sit').length;
  console.log('Peer revision between touchstart and touchend: '+acrossPoll+' seat request(s).');
  if(!baseline)assert.equal(acrossPoll,1);
  if(baseline)return;
  assert.equal((await state(b)).actors['1'].pose,'sit');
  const peerWalks=[];
  b.on('request',r=>{
    if(r.method()==='POST' && r.url().includes('/home?'))peerWalks.push(r.postDataJSON());
  });
  await room(b,'living').tap();
  await b.locator('.is-travelling.is-room').waitFor();
  const locked=command(b,'more');
  assert.equal(await locked.isDisabled(),true,'room commands locked during physical passage');
  const during=await point(locked);
  await b.touchscreen.tap(during.x,during.y);
  assert.equal(peerWalks.filter(x=>x.pose==='sit').length,0,'in-transit click did not send a seat request');
  await command(b,'join-seat').tap();
  await b.waitForFunction(async ()=>{
    const response=await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}});
    const actors=(await response.json()).actors;
    return actors['1']?.seat==='seat' && actors['2']?.seat==='seat';
  });
  console.log('Shared loveseat: both members confirmed on the same instance.');
  // A's request is an authentic UI POST. Hold it while B flips the seat at the old version.
  await state(a,{action:'walk',place:'living',x:8,y:10,pose:'idle'});
  await delay(450);
  let intercepted,release;
  const received=new Promise(resolve=>{intercepted=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  const holdSeat=async route=>{
    const r=route.request();
    if(r.method()==='POST' && r.postDataJSON()?.pose==='sit'){
      intercepted();await held;
    }
    await route.continue();
  };
  await a.route('**/home?scene=2',holdSeat);
  const conflictStart=walks.length;
  await command(a,'more').tap();await command(a,'rest').tap();
  await Promise.race([received,delay(4000).then(()=>{throw Error('Seat request missing');})]);
  // A quick second activation while the first request is on the wire must not queue a second POST.
  await command(a,'more').tap();await command(a,'rest').tap();
  const old=await state(b);
  await state(b,{action:'layout',place:'living',layout:old.furniture.living,
    flips:{...old.flips.living,seat:!old.flips.living?.seat},version:old.layoutVersions.living || 0});
  release();
  await a.getByText('座位的布置有了变化，请重新点选。').waitFor();
  await a.unroute('**/home?scene=2',holdSeat);
  const rejected=walks.slice(conflictStart).filter(x=>x.pose==='sit').length;
  assert.equal(rejected,1);
  const changed=await state(b);
  assert.ok(!Object.values(changed.actors).some(actor=>actor.seat==='seat'));
  const recoverStart=walks.length;
  await command(a,'more').tap();await command(a,'rest').tap();
  await delay(200);
  const saved=walks.slice(recoverStart).filter(x=>x.pose==='sit');
  assert.equal(saved.length,1);
  assert.equal(saved[0].version,changed.layoutVersions.living);
  assert.equal((await state(b)).actors['1'].seat,'seat');
  console.log('Repeated pending taps: '+rejected+' request; stale seat rejected. Next tap: '+saved.length+' request at current version.');
  // A second transition used to open notes with no walk because camera hit boxes were empty.
  await command(a,'overview').tap();await delay(700);await press(room(a,'living'));
  const firstNoteStart=walks.length;
  await command(a,'notes').waitFor();await press(command(a,'notes'));await delay(120);
  assert.equal(walks.slice(firstNoteStart).filter(x=>x.pose==='idle').length,1);
  await a.locator('.house-drawer textarea').waitFor();
  console.log('First paper-note shortcut during entry sent one approach walk and opened the note drawer.');
  await command(a,'close').tap();await command(a,'more').tap();await command(a,'quiet-motion').tap();await command(a,'close').tap();
  await room(a,'terrace').tap();
  const stableRest=command(a,'rest');
  await a.waitForFunction(()=>!document.querySelector('.is-travelling') && document.querySelector('.house-room-name h2')?.textContent==='阳台');
  const rapidStart=walks.length;
  const twice=await point(stableRest);
  for(let i=0;i<2;i++){
    await touch('touchStart',[twice]);await delay(24);await touch('touchEnd',[]);await delay(45);
  }
  await delay(200);
  const rapid=walks.slice(rapidStart).filter(x=>x.pose==='sit').length;
  assert.equal(rapid,1,'two taps on the same persistent seat shortcut');
  assert.equal((await state(b)).actors['1'].seat,'seat');
  console.log('Reduced-motion arrival: two quick physical taps on the terrace chair sent '+rapid+' sitting request.');
  for(const [place,action,pose] of [['bedroom','rest','sleep'],['kitchen','cook','idle'],['balcony','water','idle']]){
    await room(a,place).tap();
    await a.waitForFunction(id=>!document.querySelector('.is-travelling') &&
      document.querySelector('[data-room="'+id+'"]').getAttribute('aria-pressed')==='true',place);
    await command(a,'more').tap();await command(a,'quiet-motion').tap();await command(a,'close').tap();
    await command(a,'overview').tap();await delay(720);
    const n=walks.length;
    await press(room(a,place));await command(a,action).waitFor();await press(command(a,action));
    await delay(160);
    assert.equal(walks.slice(n).filter(x=>x.place===place && x.pose===pose).length,1,place+' first action');
    if(action==='cook'){
      await a.locator('.cook-station').waitFor();await command(a,'close').tap();
    }else if(action==='water'){
      await a.waitForFunction(()=>document.querySelector('[data-command=water]')?.title.includes('2 次'));
    }
    await command(a,'more').tap();await command(a,'quiet-motion').tap();await command(a,'close').tap();
  }
  console.log('First bedroom rest, kitchen cook and garden water shortcuts each sent one correctly targeted walk.');
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
