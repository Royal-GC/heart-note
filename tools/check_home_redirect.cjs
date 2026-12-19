'use strict';
// Disposable two-member room only. Use real screen taps, hold an old POST
// while issuing new destinations and read the final position as the peer.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const root='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const wait=ms=>new Promise(done=>setTimeout(done,ms));
async function run(browser){
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.35,isMobile:true,hasTouch:true});
  const api=ctx.request;
  const owner=await(await api.post(root+'api/rooms',{data:{}})).json();
  const guest=await(await api.post(root+'api/join',{data:{invite:owner.invite}})).json();
  const home=async(data,who=data?owner:guest)=>{
    const r=await api.fetch(root+'api/home?scene=3&wardrobe=separates',{method:data?'POST':'GET',
      headers:{Authorization:'Bearer '+who.token},...(data?{data}:{})});
    const result=await r.json();assert.ok(r.ok(),result.error);return result;
  };
  await home({action:'arrange',place:'living',version:0,pieces:{seat:['armchair',82,153,false],table:['workstation',283,112,false]}});
  await home({action:'arrange',place:'bedroom',version:0,pieces:{accent:['catbed',110,110,false]}});
  const page=await ctx.newPage(),errors=[],posts=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',err=>errors.push(String(err)));
  // Read-only geometry probe. All commands are sent via the touchscreen.
  await page.route('**/home.js',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace(/\}\)\(\);\s*$/,`
      window.walkInfo=()=>{
        const now=performance.now(),cr=travel?.crossing,s=sample(model.role,now);
        return {panel,notice,currentRoom,active:!!(travel||motion||writing||motionFlight||transition),
          dest:travel?.destination,clock:cr?crossingClock(cr,now):null,reverse:!!cr?.reverse,
          point:s.point,moving:s.moving,travel:!!travel,plan:motion?.action};
      };
      window.pick=(place,id,x,y)=>{
        const box=canvas.getBoundingClientRect(),hit=hits.find(h=>h.place===place&&h.asset===id);
        const [sx,sy]=id?[hit.x+hit.w*.5,hit.y+hit.h*.59]:scenes.project(place,x,y);
        const px=box.left+camera.x+sx*camera.scale,py=box.top+camera.y+sy*camera.scale;
        const found=tapTarget({sx,sy},true);
        return {px,py,floor:found.floor,hit:found.hit?.asset||found.hit?.id,place:found.place,
          visible:document.elementFromPoint(px,py)===canvas};
      };
    })();`);
    await route.fulfill({response,body});
  });
  let hold,notify;
  await page.route('**/api/home?scene=3*',async route=>{
    const r=route.request();
    if(r.method()!=='POST')return route.continue();
    const data=r.postDataJSON();
    if(data.action!=='walk')return route.continue();
    posts.push(data);
    if(!hold?.(data))return route.continue();
    hold=null;
    const response=await route.fetch();
    notify();await wait(920);
    await route.fulfill({response});
  });
  const delayNext=matches=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('expected a movement POST')),14000);
    notify=()=>{clearTimeout(timeout);resolve();};hold=matches;
  });
  const command=name=>page.locator('[data-command="'+name+'"]:visible').first().tap();
  const room=name=>page.locator('[data-room="'+name+'"]:visible').first().tap();
  const info=()=>page.evaluate(()=>walkInfo());
  const choose=async(id,x,y,p='living')=>{
    const target=await page.evaluate(([p,id,x,y])=>pick(p,id,x,y),[p,id,x,y]);
    assert.ok(target.visible,JSON.stringify(target));
    assert.equal(target.place,p,JSON.stringify(target));
    assert.equal(target.hit,id||undefined,JSON.stringify(target));
    await page.touchscreen.tap(target.px,target.py);
  };
  const floor=(x,y,p)=>choose(null,x,y,p);
  const settled=async(place,x,y)=>{
    await page.waitForFunction(()=>!walkInfo().active);
    const ui=await info();
    assert.equal(ui.currentRoom,place,JSON.stringify(ui));
    assert.equal(ui.panel,'');assert.equal(ui.notice,'');
    const read=await home(),actor=read.actors['1'];
    assert.equal(read.positions['1'],place);assert.equal(actor.pose,'idle');
    assert.equal(actor.passage,undefined);
    if(x!==undefined)assert.deepEqual([actor.x,actor.y],[x,y]);
    await wait(330);
    assert.deepEqual((await home()).actors['1'],actor);
  };
  try{
    await page.goto(root+'home.html');
    await page.evaluate(token=>heartHomeNative(token,'ios'),owner.token);
    await page.locator('.house-opening').waitFor({state:'hidden',timeout:40000});
    assert.equal(await page.locator('[data-command=journal]').count(),0);
    assert.match(await page.locator('[data-command=find-partner]').first().innerText(),/卧室/);
    await command('self');await wait(900);
    // Path replanning preserves position, speed and cadence on the exact frame.
    const error=await page.evaluate(()=>{
      const a=HeartActions,p={points:[[.3,2.2],[3.7,3]]};
      const one=a.trail(p,'living',0,1,false),diff=[];
      for(const at of [28,304,one.end-81]){
        const prev=a.sample(one,at),next=a.trail({points:[prev.point,[1.2,.9]]},'living',at,1,false,null,one);
        const first=a.sample(next,at);
        for(const k of ['phase','speed','pace'])diff.push(Math.abs(prev[k]-first[k]));
        diff.push(Math.hypot(...first.point.map((v,i)=>v-prev.point[i])));
      }
      return Math.max(...diff);
    });
    assert.ok(error<.00001,'discontinuous step '+error);
    const held=delayNext(d=>d.seat==='seat');
    await choose('armchair');await held;
    await floor(2.125,3.625);await floor(1.625,3.125);
    await settled('living',6,12);
    console.log('PASS late seat response, last floor tap wins, continuous stride');
    await floor(3.125,3.375);await choose('workstation');
    await page.waitForSelector('.house-device.computer');
    assert.equal((await home()).actors['1'].seat,'table');
    await command('close');
    console.log('PASS floor to interactive desk, seated before opening');
    const sent=delayNext(d=>d.place==='living'&&d.pose==='idle');
    await room('balcony');await sent;
    await floor(2.125,3.625);
    await settled('living',8,14);
    console.log('PASS redirect before door during delayed walk write');
    const up=delayNext(d=>d.place==='bedroom');
    await room('terrace');await up;await room('living');
    assert.ok((await info()).reverse);
    await settled('living');
    assert.ok(!posts.some(p=>p.place==='terrace'));
    console.log('PASS delayed stairs write, reverse before next room');
    await room('kitchen');
    await page.waitForFunction(()=>walkInfo().clock>.32&&walkInfo().clock<.68);
    await room('living');
    await page.waitForFunction(()=>walkInfo().reverse);
    await room('kitchen');
    await settled('kitchen');
    console.log('PASS double turn at open hinge');
    await command('find');
    await settled('bedroom');
    assert.equal((await home()).positions['2'],'bedroom');
    assert.deepEqual(errors,[]);
    console.log('PASS position shortcut follows the other resident');
  }catch(e){
    console.error('diagnosis',await info().catch(()=>null),errors,posts.slice(-5));throw e;
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
