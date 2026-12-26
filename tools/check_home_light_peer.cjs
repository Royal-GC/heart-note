'use strict';
// Two WebViews on a disposable play_home.py pair. No production requests.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=path.resolve(process.argv[3]||'output/playwright/light-peer');
const tap=(p,cmd)=>p.locator('[data-command="'+cmd+'"]:visible').first().tap();
const go=(p,place)=>p.locator('.house-rooms [data-room="'+place+'"]').tap();
const arrived=(p,place)=>p.locator('.is-room:not(.is-travelling) [data-room="'+place+'"][aria-pressed=true]').waitFor();
const shot=(p,name)=>p.screenshot({path:path.join(out,name+'.png')});
const errors=[];
async function start(browser,token,platform,viewport){
  const ctx=await browser.newContext({viewport,hasTouch:true,isMobile:true,timezoneId:'Asia/Shanghai'});
  const p=await ctx.newPage();
  p.setDefaultTimeout(35000);
  p.on('pageerror',error=>errors.push(error.message));
  await p.addInitScript(()=>localStorage.setItem('heart-home-light','night'));
  await p.clock.setFixedTime(new Date('2026-12-15T11:59:59+08:00'));
  await p.goto(base+'home.html');
  await p.evaluate(([t,os])=>heartHomeNative(t,os),[token,platform]);
  await p.locator('.house-opening').waitFor({state:'hidden',timeout:60000});
  await p.evaluate(()=>{
    const fx=HeartScenes.fixtures,paint=HomeResidents.paint,ambient=HeartScenes.light;
    window.framesSeen=[];window.blends=[];window.poses=[];
    HeartScenes.fixtures=function(c,model,crossings,...args){
      window.pass=crossings.find(x=>x.role==='1')||null;
      window.rev=model.revision;window.pos=model.positions['1'];
      const m=c.getTransform(),width=c.canvas.width;
      if(pass)framesSeen.push({...pass,left:m.e/width,scale:m.a/width});
      return fx(c,model,crossings,...args);
    };
    HeartScenes.light=function(c,mode,t,lights,sunset,night,morning,afternoon){
      window.mode=mode;window.mix={sunset,night,morning,afternoon};blends.push(mix);
      return ambient(c,mode,t,lights,sunset,night,morning,afternoon);
    };
    HomeResidents.paint=function(c,role,x,y,h,opts){
      if(role==='1'&&c.canvas.matches('.house-stage canvas')){
        poses.push({p:opts.pose,gate:pass?.gate||'',room:pos,moon:opts.moon});
      }
      return paint(c,role,x,y,h,opts);
    };
  });
  await p.waitForFunction(()=>window.rev!==undefined);
  return p;
}
async function check(browser){
  const api=(await browser.newContext()).request;
  const self=await (await api.post(base+'api/rooms',{data:{}})).json();
  const other=await (await api.post(base+'api/join',{data:{invite:self.invite}})).json();
  const a=await start(browser,self.token,'ios',{width:375,height:800});
  const b=await start(browser,other.token,'android',{width:393,height:852});
  try{
    await tap(b,'overview');await tap(b,'scale-house');await arrived(a,'living');
    const instant=async (at,mode)=>{
      await a.clock.setFixedTime(new Date('2026-12-15T'+at+'+08:00'));
      await a.waitForFunction(key=>window.mode===key&&mix[key]===1,mode);
    };
    await a.waitForFunction(()=>window.mode==='morning');
    assert.equal(await a.locator('[data-command=lighting]').count(),0);
    await tap(a,'more');
    assert.equal(await a.locator('[data-house-light]').count(),0);
    await tap(a,'close');
    for(const [time,mode] of [['05:59:59','night'],['06:00:00','morning'],['11:59:59','morning'],
      ['12:00:00','afternoon'],['16:59:59','afternoon'],['17:00:00','sunset'],
      ['18:59:59','sunset'],['19:00:00','night']]){
      await instant(time,mode);
      if(time.endsWith(':00:00'))await shot(a,mode);
    }
    assert(await a.evaluate(()=>blends.some(x=>x.night>0&&x.sunset>0)&&blends.some(x=>x.morning>0&&x.afternoon>0)));
    assert.equal(await b.evaluate(()=>mode),'morning');
    console.log('PASS four local time ranges, automatic transitions, ignored old preferences, independent clocks');
    for(const [to,gate] of [['kitchen','kitchen-living'],['balcony','balcony-kitchen']]){
      await go(a,to);await arrived(a,to);
      await b.waitForFunction(target=>window.pos===target&&!window.pass,to);
      await a.waitForTimeout(500);
      for(const p of [a,b]){
        const fin=await p.evaluate(k=>framesSeen.filter(frame=>frame.gate===k),gate);
        const peak=fin.findIndex(f=>f.open>.95);
        assert(peak>0&&fin.slice(peak).some(f=>f.open<.45),'missing opening or closing '+gate);
        if(p===a){
          const [x0,x1]=to==='kitchen'?[1035,1170]:[468,603];
          for(const frame of fin.filter(f=>f.open>.38)){
            assert(frame.left+x0*frame.scale>=0&&frame.left+x1*frame.scale<=1,'offscreen gate '+gate);
          }
        }
      }
      await shot(a,to);
      console.log('PASS opening, crossing, closing in two views and complete swing on narrow display',gate);
    }
    assert(await a.evaluate(()=>poses.some(f=>f.room==='balcony'&&f.moon>.96)));
    await go(a,'bedroom');
    await a.waitForFunction(()=>window.pass?.pose==='up'&&pass.progress>.28);
    await tap(a,'stop');
    await b.waitForFunction(()=>window.pass?.still);
    const mark=p=>p.evaluate(()=>[pass.gate,pass.stop.offset,pass.x,pass.y,pass.pose]);
    const paused=await mark(a);
    assert.deepEqual(await mark(b),paused);
    await a.waitForTimeout(820);assert.deepEqual(await mark(b),paused);
    await shot(b,'peer-step');await shot(a,'own-step');
    await b.evaluate(()=>{poses.length=0;});
    await go(a,'bedroom');await arrived(a,'bedroom');
    await b.waitForFunction(()=>!window.pass&&window.pos==='bedroom'&&poses.some(u=>u.gate===''&&u.p==='walk'));
    await b.waitForFunction(()=>poses.at(-1)?.p==='idle'&&!window.pass);
    await b.evaluate(()=>{framesSeen.length=0;});
    for(const to of ['terrace','bedroom']){
      await a.evaluate(()=>{framesSeen.length=0;});
      await go(a,to);await arrived(a,to);
      await b.waitForFunction(target=>window.pos===target&&!window.pass,to);
      for(const p of [a,b]){
        const path=await p.evaluate(()=>framesSeen.filter(f=>f.gate==='bedroom-terrace'));
        const peak=path.findIndex(f=>f.open>.95);
        assert(peak>0&&path.slice(peak).some(f=>f.open<.4),'incomplete balcony swing to '+to);
        if(p===a)for(const f of path.filter(f=>f.open>.38)){
          assert(f.left+946*f.scale>=0&&f.left+1115*f.scale<=1,'balcony swing cropped');
        }
        await p.evaluate(()=>{framesSeen.length=0;});
      }
    }
    console.log('PASS balcony opens and closes in both directions on both screens');
    assert.deepEqual(errors,[]);
    console.log('PASS peer holds exact same stair and walks from the landing without teleporting');
  }catch(e){
    await Promise.all([shot(a,'failed-a'),shot(b,'failed-b')]);
    for(const p of [a,b])console.log(await p.evaluate(()=>({pos,mode,mix,pass,poses:poses.slice(-4)})));
    throw e;
  }
}
(async()=>{
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await check(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
