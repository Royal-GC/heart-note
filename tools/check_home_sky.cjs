'use strict';
// Run against tools/play_home.py, with two disposable members. Actual taps,
// pinch input and an invitation travel through the shipping game controls.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=process.argv[3];
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,
      reducedMotion:'reduce',deviceScaleFactor:2});
    const api=ctx.request;
    const owner=await(await api.post(base+'api/rooms',{data:{}})).json();
    const peer=await(await api.post(base+'api/join',{data:{invite:owner.invite}})).json();
    const home=async(data,user=owner)=>{
      const r=await api.fetch(base+'api/home?scene=4&wardrobe=separates',{method:data?'POST':'GET',
        headers:{Authorization:'Bearer '+user.token},data});
      assert.ok(r.ok(),String(r.status()));return r.json();
    };
    await home({action:'arrange',place:'terrace',pieces:{accent:['scope',155,226,false]},version:0});
    const p=await ctx.newPage(),errors=[],loaded=new Set();
    p.setDefaultTimeout(13000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{
      if(/home-sky-.*webp/.test(r.url())){
        if(!r.ok())errors.push(r.url());else loaded.add(new URL(r.url()).pathname);
      }
    });
    const shot=async name=>{if(out)await p.screenshot({path:path.join(out,name+'.png'),scale:'css'});};
    const command=name=>p.locator('[data-command="'+name+'"]:visible').first().tap();
    await p.goto(base+'home.html');await p.evaluate(t=>heartHomeNative(t,'ios'),owner.token);
    await p.locator('.house-opening').waitFor({state:'hidden',timeout:40000});
    await p.locator('.little-house.is-room').waitFor();
    await p.locator('[data-room=terrace]:visible').first().tap();
    await p.locator('.is-room:not(.is-travelling) [data-room=terrace][aria-pressed=true]').waitFor();
    await command('more');await p.locator('[data-place-prop=scope]').tap();
    const tabs=p.locator('.sky-targets button'),spots=p.locator('.sky-features button');
    const cv=p.locator('.sky-lens[aria-busy=false] canvas');
    await cv.waitFor();
    const scale=async()=>parseFloat(await p.locator('.sky-zoom').innerText());
    const check=async()=>{
      const s=await cv.evaluate(c=>{
        const d=c.closest('.house-drawer'),rect=c.getBoundingClientRect(),g=c.getContext('2d');
        let lit=0;
        for(let x=.28;x<.74;x+=.028)for(let y=.28;y<.74;y+=.028){
          const [r,g1,b]=g.getImageData(c.width*x,c.height*y,1,1).data;
          if(r+g1+b>65)lit++;
        }
        return {lit,dx:d.scrollWidth-d.clientWidth,w:rect.width,h:rect.height};
      });
      assert.ok(s.lit>15&&s.dx<=1&&s.w>96&&s.h>80,JSON.stringify(s));
    };
    assert.equal(await tabs.count(),8);
    assert.equal(await spots.count(),3);
    const mode=p.locator('.sky-handles button').last();
    for(let i=0;i<8;i++){
      if(i)await tabs.nth(i).tap();
      await cv.waitFor();await check();assert.equal(await scale(),1);
      await shot('sky-'+i);
      for(let j=0;j<3;j++){
        await spots.nth(j).tap();await check();
        assert.equal(await spots.nth(j).getAttribute('aria-pressed'),'true');
        assert((await scale())>2);
        if(!j)await shot('detail-'+i);
      }
      await mode.tap();await check();assert.equal(await scale(),1);
      if([3,4].includes(i))await shot('full-'+i);
      await mode.tap();
    }
    await tabs.nth(5).tap();await cv.waitFor();
    await p.emulateMedia({reducedMotion:'no-preference'});
    await spots.first().tap();
    await p.waitForFunction(()=>parseFloat(document.querySelector('.sky-zoom').innerText)>2);
    await tabs.nth(3).tap();await tabs.nth(4).tap();
    await cv.waitFor();await p.waitForTimeout(420);assert.equal(await scale(),1);
    assert.match(await cv.getAttribute('aria-label'),/创生之柱/);
    const bb=await cv.boundingBox(),x=bb.x+bb.width/2,y=bb.y+bb.height/2;
    const cdp=await ctx.newCDPSession(p);
    const touch=(type,r)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:r?[{x:x-r,y,id:1},{x:x+r,y,id:2}]:[]});
    await touch('touchStart',26);await touch('touchMove',45);await touch('touchMove',68);await touch('touchEnd');
    assert((await scale())>2.45);
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x+112,y+135,{steps:7});await p.mouse.up();await check();
    await p.mouse.dblclick(x,y,{delay:52});await p.waitForTimeout(570);assert.equal(await scale(),1);
    await p.setViewportSize({width:320,height:568});await p.waitForTimeout(220);
    await check();await shot('small');
    await command('invite');await p.waitForTimeout(530);
    assert.equal((await home(null,peer)).invite.place,'terrace');
    assert.deepEqual(errors,[]);assert.equal(loaded.size,9);
    console.log('PASS 8 offline photos, 24 details, full images, interruptible zoom, pinch, drag, double tap, 320px and invite');
    await ctx.close();
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
