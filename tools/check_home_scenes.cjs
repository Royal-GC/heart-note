// Exercises the painted thresholds directly and recovers from interrupted model transfers.
// Use a loopback instance of tools/play_home.py with disposable data.
'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const base='http://127.0.0.1:'+Number(process.argv[2]||18333)+'/heart-note/';
const dest=process.argv[3]||path.join(process.cwd(),'output/playwright/passages');
const command=(p,c)=>p.locator('[data-command="'+c+'"]:visible').first().tap();

async function check(browser){
  const ctx=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const page=await ctx.newPage();
  page.setDefaultTimeout(22000);
  const errors=[],missing=new Set(['home-manor.webp','home-chao-base.glb']),attempts=[];
  const create=await ctx.request.post(base+'api/rooms',{data:{}});
  assert.ok(create.ok());
  const self=await create.json(), other=await (await ctx.request.post(base+'api/join',{data:{invite:self.invite}})).json();
  const read=async()=> (await ctx.request.get(base+'api/home?scene=2',{headers:{Authorization:'Bearer '+other.token}})).json();
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const u=new URL(route.request().url()),name=u.pathname.split('/').pop();
    if(missing.has(name)){attempts.push(name);return route.abort('failed');}
    if(/^home-(figures|people|seated|head-layers|wearables|tailoring|plate-|stair-|door-)/.test(name))errors.push(name);
    return route.continue();
  });
  await page.clock.setFixedTime(new Date('2026-12-16T10:15:00'));
  await page.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
      if(img.src?.includes('/home-manor.webp')&&this.canvas.matches('.house-stage canvas')&&args.length===4&&args[0]===0&&args[1]===HeartScenes.top){
        const m=this.getTransform(),r=this.canvas.getBoundingClientRect();
        window.houseFrame=[m.a*r.width/this.canvas.width,m.e*r.width/this.canvas.width+r.x,m.f*r.height/this.canvas.height+r.y];
      }
      return draw.call(this,img,...args);
    };
  });
  await page.goto(base+'home.html');
  await page.evaluate(token=>heartHomeNative(token,'ios'),self.token);
  await page.getByText('人物模型未能载入',{exact:false}).waitFor({timeout:40000});
  assert.ok(attempts.includes('home-manor.webp')&&attempts.filter(f=>f.endsWith('.glb')).length>=2);
  missing.clear();
  await command(page,'retry');
  await page.locator('.house-opening').waitFor({state:'hidden',timeout:40000});
  await page.waitForFunction(()=>HomeResidents.stats().filter(r=>r.rig&&r.ready&&r.triangles>0).length===2);
  console.log('PASS retry loads the missing painting and 3D parts, without old characters');
  const arrived=async place=>{
    await page.locator('.is-room:not(.is-travelling) [data-room='+place+'][aria-pressed="true"]').waitFor({timeout:11000});
    const saved=await read(),actor=saved.actors['1']??{x:11,y:13};
    assert.equal(saved.positions['1'],place,'partner sees '+place);
    const inside=await page.evaluate(([place,actor])=>{
      const [x,y]=HeartScenes.project(place,(actor.x+.5)/4,(actor.y+.5)/4);
      const [s,dx,dy]=houseFrame,px=x*s+dx,py=y*s+dy;
      return px>25&&px<innerWidth-25&&py>105&&py<innerHeight-65;
    },[place,actor]);
    assert.ok(inside,'reduced motion left the resident outside '+place);
  };
  const locate=async([wx,wy])=>page.evaluate(([wx,wy])=>{
    const [s,dx,dy]=houseFrame,x=wx*s+dx,y=wy*s+dy;
    return {x,y,ok:!!document.elementFromPoint(x,y)?.matches('.house-stage canvas')};
  },[wx,wy]);
  async function enter(place,point){
    let pos=await locate(point);
    if(!pos.ok){
      for(let n=0;n<12&&!pos.ok;n++){
        const dx=Math.max(-141,Math.min(141,194-pos.x)),dy=Math.max(-205,Math.min(205,405-pos.y));
        await page.mouse.move(194,405);
        await page.mouse.down();await page.mouse.move(194+dx,405+dy,{steps:6});await page.mouse.up();
        await page.waitForTimeout(150);
        pos=await locate(point);
      }
    }
    assert.ok(pos.ok,'reachable threshold '+place+' '+JSON.stringify(pos));
    await page.touchscreen.tap(pos.x,pos.y);
    await arrived(place);
    console.log('PASS tap at',point.join(','),'→',place);
    await page.screenshot({path:path.join(dest,'after-'+place+'.png')});
  }
  await arrived('living');
  await command(page,'more');await command(page,'fixtures');
  for(const sel of ['[data-stair-type="open"]','[data-fixture="bedroom-living"][data-fixture-style="sage"]']){
    await page.locator(sel).tap();await page.locator(sel+'[aria-pressed="true"]').waitFor();
  }
  const state=await read();
  assert.equal(state.stairType,'open');
  assert.equal(state.fixtures['bedroom-living'],'sage');
  await command(page,'close');
  await enter('kitchen',[1140,546]);await enter('balcony',[502,544]);
  await enter('kitchen',[502,544]);await enter('living',[1140,546]);
  await enter('bedroom',[1940,530]);await enter('terrace',[1001,265]);
  await enter('bedroom',[1001,265]);await enter('living',[1940,530]);
  assert.deepEqual(errors,[]);
  await ctx.close();
}
(async()=>{
  await fs.mkdir(dest,{recursive:true});
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await check(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
