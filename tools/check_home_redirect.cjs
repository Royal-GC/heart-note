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
    const r=await api.fetch(root+'api/home?scene=4&wardrobe=separates',{method:data?'POST':'GET',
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
      // Measure the actual canvas at touch-down, not at the preceding
      // automation round trip. The camera keeps following between the two.
      canvas.addEventListener('pointerdown',e=>{
        const box=canvas.getBoundingClientRect();
        const sx=(e.clientX-box.left-camera.x)/camera.scale,sy=(e.clientY-box.top-camera.y)/camera.scale;
        const room=roomAt({sx,sy});
        window.pressCell=room&&[room,...scenes.unproject(room,sx,sy).map(x=>Math.max(0,Math.min(15,Math.floor(x*4))))];
      },{capture:true,passive:true});
      window.walkInfo=()=>{
        const now=performance.now(),cr=travel?.crossing,s=sample(model.role,now);
        return {panel,notice,currentRoom,active:!!(travel||motion||writing||motionFlight||transition),
          dest:travel?.destination,clock:cr?crossingClock(cr,now):null,reverse:!!cr?.reverse,
          mark:floorMark&&[floorMark.room,...floorMark.point],preview:!!travel?.peek,transition:!!transition,
          edge:edgeTarget&&[edgeTarget.cx,edgeTarget.cy],gate:cr?.course.stairs?'stairs':cr?'hinge':'',started:cr?.start,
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
  await page.route('**/api/home?scene=4*',async route=>{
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
  const movingFloor=async(x,y,place)=>{
    await choose(null,x,y,place);
    const [pressed,col,row]=await page.evaluate(()=>window.pressCell);
    assert.equal(pressed,place);
    const center=[(col+.5)/4,(row+.5)/4];
    assert.ok(Math.hypot(center[0]-x,center[1]-y)<=.5,'unexpected displacement before touch-down');
    assert.deepEqual((await info()).mark,[place,...center],'landing must match the floor under the finger');
    return [col,row];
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
    // The camera is still pulling out of the desk. Establish a stationary
    // reference for the next exact-tile assertion before delaying the POST.
    await page.waitForFunction(()=>!walkInfo().active);
    console.log('PASS floor to interactive desk, seated before opening');
    const sent=delayNext(d=>d.place==='living'&&d.pose==='idle');
    await room('balcony');await sent;
    const directed=await movingFloor(2.125,3.625,'living');
    await settled('living',...directed);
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
    // Tap the off-screen pointer to see the destination. Keep changing the
    // real landing across the hinge. No intermediate room-center walk.
    const evidence=process.argv[3],shot=async name=>{
      if(evidence)await page.screenshot({path:require('path').join(evidence,name+'.png')});
    };
    await room('living');
    await page.waitForFunction(()=>walkInfo().edge);
    const otherRoom=await info();assert.equal(otherRoom.mark[0],'living');
    await shot('direction');
    await page.touchscreen.tap(...otherRoom.edge);
    await page.waitForFunction(()=>walkInfo().preview&&!walkInfo().transition);
    assert.equal(await page.locator('.house-room-name h2').innerText(),'客厅');
    await shot('peek');
    await floor(2.125,3.625,'living');
    assert.deepEqual((await info()).mark,['living',2.125,3.625]);
    await page.waitForFunction(()=>walkInfo().clock>.25&&walkInfo().clock<.71&&!walkInfo().transition);
    const crossing=await info();
    const through=await movingFloor(.875,3.125,'living');
    const retarget=await info();
    assert.equal(retarget.started,crossing.started,'a landing edit must not restart the hinge');
    await shot('hinge');
    await settled('living',...through);
    console.log('PASS edge peek, new landing and a second tap mid-door, no hinge restart');
    await room('bedroom');
    await page.waitForFunction(()=>walkInfo().gate==='stairs'&&walkInfo().clock>.18);
    const upstairs=await info();
    assert.equal(upstairs.mark[0],'bedroom');
    await room('bedroom');
    await page.waitForFunction(()=>walkInfo().preview&&!walkInfo().transition);
    await floor(2.375,3.125,'bedroom');
    assert.deepEqual((await info()).mark,['bedroom',2.375,3.125]);
    await page.waitForFunction(()=>!walkInfo().transition&&walkInfo().clock>.57);
    const chosen=await movingFloor(3.375,3.375,'bedroom');
    assert.equal((await info()).started,upstairs.started);
    await shot('stairs');
    await settled('bedroom',...chosen);
    console.log('PASS two upstairs landing edits while climbing with the same steps');
    // A floor tap from rest in a different visible room should use its
    // actual grid cell rather than replacing it with the default center.
    // Bring the ground floor clear of the bottom navigation before tapping.
    await page.mouse.move(179,640);await page.mouse.down();await page.mouse.move(179,476,{steps:10});await page.mouse.up();
    await floor(3.375,3.375,'living');
    assert.deepEqual((await info()).mark,['living',3.375,3.375]);
    await settled('living',13,13);
    console.log('PASS adjacent-room floor tap from a stationary camera');
    // Set a point two rooms away. While the first door is still opening,
    // change the point, then check that the second room keeps it, even
    // if the first POST arrives after the second tap.
    const pending=delayNext(data=>data.place==='kitchen');
    await room('balcony');
    await room('balcony');
    await page.waitForFunction(()=>walkInfo().preview&&!walkInfo().transition);
    await floor(2.125,3.625,'balcony');
    await pending;
    await room('balcony');
    await page.waitForFunction(()=>walkInfo().preview&&!walkInfo().transition);
    await floor(3.125,3.375,'balcony');
    assert.deepEqual((await info()).mark,['balcony',3.125,3.375]);
    await page.waitForFunction(()=>walkInfo().currentRoom==='kitchen'&&walkInfo().gate==='hinge');
    assert.deepEqual((await info()).mark,['balcony',3.125,3.375]);
    await settled('balcony',12,13);
    console.log('PASS multi-room destination persists over two doors and a delayed save');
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
