'use strict';
// Disposable pair on tools/play_home.py. Exercise the same taps as the bundled WebViews.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=path.resolve(process.argv[3]||'output/playwright/stop');
async function check(browser){
  const ctx=await browser.newContext({viewport:{width:390,height:785},deviceScaleFactor:1.5,
    hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
  const a=await ctx.newPage(),errors=[];
  const api=ctx.request;
  const self=await (await api.post(base+'api/rooms',{data:{}})).json();
  const partner=await (await api.post(base+'api/join',{data:{invite:self.invite}})).json();
  async function read(){
    const res=await api.get(base+'api/home?scene=2',{headers:{Authorization:'Bearer '+partner.token}});
    assert(res.ok());return res.json();
  }
  const tap=cmd=>a.locator('[data-command="'+cmd+'"]:visible').first().tap();
  const go=place=>a.locator('.house-rooms [data-room="'+place+'"]').tap();
  const arrived=place=>a.locator('.is-room:not(.is-travelling) [data-room="'+place+'"][aria-pressed=true]').waitFor();
  const shot=name=>a.screenshot({path:path.join(out,name+'.png')});
  const wait=ms=>a.waitForTimeout(ms);
  const stop=a.locator('[data-command=stop]');
  a.on('pageerror',e=>errors.push(String(e)));
  a.setDefaultTimeout(20000);
  await a.addInitScript(()=>{
    localStorage.setItem('heart-home-light','day');
    window.events=[];
  });
  async function open(){
    await a.goto(base+'home.html');
    await a.evaluate(token=>heartHomeNative(token,'ios'),self.token);
    await a.locator('.house-opening').waitFor({state:'hidden',timeout:45000});
    await a.evaluate(()=>{
      const original=HomeResidents.paint;
      HomeResidents.paint=(c,role,x,y,h,opts)=>{
        if(role==='1'&&c.canvas.matches('.house-stage canvas')){
          const m=c.getTransform(),r=c.canvas.getBoundingClientRect();
          window.pos={x:m.e*r.width/c.canvas.width+r.x,y:(m.f-h*.48*m.d)*r.height/c.canvas.height+r.y,pose:opts.pose};
          window.world={a:m.a,d:m.d,e:m.e,f:m.f};
        }
        return original(c,role,x,y,h,opts);
      };
      const fx=HeartScenes.fixtures;
      HeartScenes.fixtures=(c,model,items,...rest)=>{
        const passage=(Array.isArray(items)?items:[items]).find(p=>p?.role==='1');
        window.passage=passage;
        if(passage)events.push([passage.gate,passage.x,passage.y,passage.open,passage.pose]);
        return fx(c,model,items,...rest);
      };
    });
    await tap('self');await wait(750);
  }
  async function still(name){
    await stop.waitFor({state:'hidden'});await wait(120);
    // Local motion must stop before the previous, intentionally delayed
    // acknowledgement comes back. The shared write follows it in order.
    assert.equal(await a.evaluate(()=>pos.pose),'idle');
    // A room transfer publishes its own idle landing before the stop write.
    // Check the exact locally displayed marker, not just the word "idle".
    const held=()=>a.evaluate(()=>window.passage?.still?
      {gate:passage.gate,offset:Math.round(passage.progress*1000)}:null);
    const expected=await held();
    const deadline=Date.now()+8000;
    let one;
    do{
      assert.deepEqual(await held(),expected);
      one=await read();
      const actor=one.actors['1'];
      if(actor?.pose==='idle'&&(actor.passage?.gate??null)===(expected?.gate??null)&&
         (actor.passage?.offset??null)===(expected?.offset??null))break;
      await wait(90);
    }while(Date.now()<deadline);
    assert.equal(one.actors['1']?.pose,'idle');
    assert.deepEqual(one.actors['1'].passage??null,expected);
    assert.equal(await a.evaluate(()=>pos.pose),'idle');
    await shot(name);
    await wait(850);
    const two=await read();
    assert.deepEqual(two.actors['1'],one.actors['1']);
    assert.equal(two.positions['1'],one.positions['1']);
    assert.equal(await a.evaluate(()=>pos.pose),'idle');
    assert.deepEqual(await held(),expected);
    console.log('PASS',name,one.positions['1'],one.actors['1']);
    return one;
  }
  try{
    await open();
    await go('balcony');
    await a.waitForFunction(()=>window.pos?.pose==='walk');
    await wait(160);await tap('stop');
    assert.equal((await still('01-interrupt-route')).positions['1'],'living');
    await go('terrace');
    await a.waitForFunction(()=>window.pos?.pose==='up');
    await wait(540);
    const avatar=await a.evaluate(()=>pos);
    await a.touchscreen.tap(avatar.x,avatar.y);
    const step=await still('02-tap-resident-on-stairs');
    assert.equal(step.actors['1'].passage?.gate,'bedroom-living');
    const oldStep=await a.evaluate(()=>[passage.x,passage.y]);
    await open();
    assert.deepEqual(await a.evaluate(()=>[passage.x,passage.y]),oldStep);
    await go('bedroom');await arrived('bedroom');await wait(600);
    assert.equal((await read()).actors['1'].passage,undefined);
    console.log('PASS reload exact tread, continue upstairs, no automatic next room');
    await go('living');
    await a.waitForFunction(()=>window.pos?.pose==='down'&&window.passage?.progress>.52);
    await tap('stop');
    const down=await still('03-down-after-publish');
    assert.equal(down.actors['1'].passage?.gate,'bedroom-living');
    await go('living');await arrived('living');await wait(600);
    await go('kitchen');
    await a.waitForFunction(()=>window.passage?.gate==='kitchen-living'&&passage.open>.88);
    await tap('stop');
    const door=await still('04-hold-door');
    assert.equal(door.actors['1'].passage?.gate,'kitchen-living');
    await go('living');await arrived('living');await wait(620);
    await go('balcony');
    await a.waitForFunction(()=>window.passage?.gate==='balcony-kitchen'&&passage.open>.86);
    await tap('stop');
    assert.equal((await still('05-hold-garden')).actors['1'].passage?.gate,'balcony-kitchen');
    await go('balcony');await arrived('balcony');await wait(660);
    // Delay the walk acknowledgement so a stop has to supersede it.
    let slow=true;
    await a.route('**/api/home?scene=2',async route=>{
      if(slow&&route.request().method()==='POST'&&route.request().postDataJSON().action==='walk'){
        slow=false;const r=await route.fetch();await wait(580);return route.fulfill({response:r});
      }
      await route.continue();
    });
    await tap('more');await a.locator('.house-drawer [data-command=rest]').tap();
    await stop.waitFor();await wait(100);await tap('stop');
    const finalState=await still('06-late-sit-write');
    assert.equal(slow,false);
    assert.equal(finalState.actors['1'].seat,undefined);
    assert.equal(finalState.actors['1'].passage,undefined);
    assert.deepEqual(errors,[]);
    console.log('PASS all stop paths');
  }catch(e){
    await shot('failed');console.error(await a.evaluate(()=>({pos:window.pos,events:events.slice(-4),status:document.querySelector('.house-status')?.textContent})),errors);
    throw e;
  }finally{await ctx.close();}
}
(async()=>{
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await check(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
