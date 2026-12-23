'use strict';
// A continuous route across the painted house. The probe observes the
// production draw call without changing time, motion or geometry.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=process.argv[3];
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    if(out)await fs.mkdir(out,{recursive:true});
    const viewport={width:390,height:844};
    const ctx=await browser.newContext({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:1.5,
      ...(out?{recordVideo:{dir:out,size:viewport}}:{})});
    const api=ctx.request;
    const owner=await(await api.post(base+'api/rooms',{data:{}})).json();
    const peer=await(await api.post(base+'api/join',{data:{invite:owner.invite}})).json();
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(38000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-18T10:30:00'));
    await p.route('**/home.js',async route=>{
      const response=await route.fetch();
      const probe=`
        if(window.frameLog){
          const [wx,wy]=crossing?[crossing.x,crossing.y]:scenes.project(currentRoom,...sample(model.role,now).point);
          const {x,y,scale:s}=camera;
          window.frameLog.push({now,room:currentRoom,dest:travel?.destination,gate:crossing?.gate,
            phase:crossing?.elapsed,open:crossing?.open,follow:!!tracking,transition:!!transition,s,
            roof:y+scenes.roof*s,foot:y+scenes.foundation*s,ax:x+wx*s,ay:y+wy*s,cx:(w/2-x)/s,cy:(h/2-y)/s,
            edge:Math.max(x,y+scenes.top*s,w-x-scenes.width*s,h-y-scenes.bottom*s)});
        }
      `;
      const body=(await response.text()).replace('drawingCamera=camera;',probe+'drawingCamera=camera;');
      assert.ok(body.includes(probe));await route.fulfill({response,body});
    });
    await p.goto(base+'home.html');await p.evaluate(t=>heartHomeNative(t,'ios'),owner.token);
    await p.locator('.house-opening').waitFor({state:'hidden'});
    await p.locator('[data-command=self]:visible').first().tap();await p.waitForTimeout(800);
    const video=p.video();
    for(const [place,through] of [['balcony',2],['terrace',4]]){
      await p.evaluate(()=>{window.frameLog=[];});
      await p.locator('[data-room='+place+']:visible').first().tap();
      await p.waitForFunction(place=>{
        const f=window.frameLog.at(-1);
        return f?.room===place&&!f?.dest&&!f?.transition&&!f?.follow;
      },place);
      const frames=await p.evaluate(()=>{const log=window.frameLog;window.frameLog=null;return log;});
      if(out)await fs.writeFile(path.join(out,place+'.json'),JSON.stringify(frames));
      const walk=frames.filter(f=>f.dest);
      const gates=[...new Set(walk.map(f=>f.gate).filter(Boolean))];
      assert.equal(gates.length,through,JSON.stringify(gates));
      assert.ok(walk.every(f=>f.follow&&!f.transition),'tracking interrupted by room change');
      assert.ok(frames.every(f=>f.edge<=0&&f.ax>10&&f.ax<380&&f.ay>105&&f.ay<753),'resident or background out of view');
      assert.ok(frames.every(f=>f.roof>0&&f.foot<viewport.height),'roof or ground lost during walk');
      const spans={'balcony-kitchen':[177,260],'kitchen-living':[438,525],'bedroom-terrace':[302,407]};
      for(const f of walk.filter(f=>spans[f.gate]&&f.open>.38)){
        const [lo,hi]=spans[f.gate],reach=viewport.width*.5/f.s;
        assert.ok(lo>=f.cx-reach&&hi<=f.cx+reach,'gate cropped '+JSON.stringify(f));
      }
      const stats={place,gates,frames:frames.length,fastest:0,seam:0,lens:0};
      for(let i=1;i<frames.length;i++){
        const a=frames[i-1],b=frames[i],ms=Math.max(0,b.now-a.now);
        const dist=Math.hypot(b.cx-a.cx,b.cy-a.cy)*a.s;
        const rate=dist/(1+ms);
        stats.fastest=Math.max(stats.fastest,rate);
        if(a.room!==b.room)stats.seam=Math.max(stats.seam,dist);
        if(a.dest&&b.dest)stats.lens=Math.max(stats.lens,Math.abs(Math.log(b.s/a.s)));
        assert.ok(dist<1.1*ms+1.5,'camera jump '+JSON.stringify({a,b,dist,ms}));
      }
      assert.ok(stats.lens<.002,JSON.stringify(stats));
      const res=await api.get(base+'api/home?scene=4&wardrobe=separates',{headers:{Authorization:'Bearer '+peer.token}});
      assert.equal((await res.json()).positions['1'],place);
      console.log('PASS',JSON.stringify(stats));await p.waitForTimeout(440);
    }
    assert.deepEqual(errors,[]);
    await ctx.close();
    if(video)console.log('VIDEO',await video.path());
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
