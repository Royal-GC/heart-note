// Run with tools/play_home.py on a disposable database. The tap coordinates are
// observed from actual rendered labels, including the current canvas transform.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const url='http://127.0.0.1:'+Number(process.argv[2]||18333)+'/heart-note/';
const dest=process.argv[3]||path.join(__dirname,'../docs/home-evidence');
const rooms={living:'客厅',kitchen:'厨房',balcony:'后花园',bedroom:'卧室',terrace:'阳台'};
async function open(browser,width,height,{fallback=false,reduce=true,finish=null}={}){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:reduce?'reduce':'no-preference'});
  const page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(22000);
  const a=await (await ctx.request.post(url+'api/rooms',{data:{}})).json();
  const peer=await (await ctx.request.post(url+'api/join',{data:{invite:a.invite}})).json();
  if(finish){
    const applied=await ctx.request.post(url+'api/home?scene=2',{headers:{Authorization:'Bearer '+a.token},
      data:{action:'fixture',fixture:'bedroom-living',finish}});
    assert(applied.ok(),'set the saved finish before loading room art');
  }
  if(fallback)await page.route('**/'+fallback,r=>r.abort());
  await page.addInitScript(()=>{
    window.roomLabels={};
    const fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(label,x,y,...rest){
      if(['后花园','厨房','客厅','卧室','阳台'].includes(label) && this.canvas.isConnected){
        const p=this.getTransform().transformPoint({x,y}),rect=this.canvas.getBoundingClientRect();
        roomLabels[label]=[rect.left+p.x*rect.width/this.canvas.width,rect.top+p.y*rect.height/this.canvas.height];
      }
      return fill.call(this,label,x,y,...rest);
    };
  });
  await page.goto(url+'home.html');
  await page.evaluate(token=>window.heartHomeNative(token,'ios'),a.token);
  await page.locator('.house-opening').waitFor({state:'hidden'});
  return {ctx,page,peerToken:peer.token,errors};
}
async function arrived(page,name){
  await page.waitForFunction(label=>document.querySelector('.house-room-name h2').textContent===label &&
    !document.querySelector('.is-travelling'),rooms[name],{timeout:50000});
}
async function screen(page,name){await page.screenshot({path:path.join(dest,name+'.png')});}
async function viewport(browser,w,h){
  const {ctx,page,errors}=await open(browser,w,h);
  try{
    await page.waitForFunction(()=>Object.keys(roomLabels).length===5);
    await screen(page,'scene-overview-'+w);
    const bytes=await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>r.name.endsWith('.webp')).reduce((sum,r)=>sum+r.encodedBodySize,0));
    for(const [room,label] of Object.entries(rooms)){
      const point=await page.evaluate(label=>roomLabels[label],label);
      assert(point[0]>=0 && point[1]>=0 && point[0]<w && point[1]<h,room);
      assert(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS',point),room+' accessible');
      await page.touchscreen.tap(...point);
      await arrived(page,room);
      assert(await page.evaluate(room=>!!HeartScenes.plates[room],room),'complete art '+room);
      if(w===390)await screen(page,'scene-'+room);
      await page.locator('[data-command=overview]').tap();
      await page.waitForFunction(()=>document.querySelector('.is-overview'));
    }
    assert.deepEqual(errors,[],'scene render errors');
    console.log(w+'x'+h+': five visible labels tapped; first screen WebP bytes '+bytes);
  }finally{await ctx.close();}
}
async function transitions(browser){
  const {page,ctx,peerToken,errors}=await open(browser,390,844,{reduce:false});
  try{
    await page.locator('[data-room=living]').tap();await arrived(page,'living');
    await page.evaluate(()=>{
      const origDoor=HeartScenes.doorLayer,origStair=HeartScenes.stairLayer,origActor=HomeWardrobe.draw;
      const footOnStair=new WeakMap();
      HomeWardrobe.draw=function(c,look,x,y,size,pose,...other){
        if(pose==='up' || pose==='down')footOnStair.set(c,true);
        return origActor(c,look,x,y,size,pose,...other);
      };
      const faces=new Map();
      for(const [from,room] of Object.entries(HeartScenes.interiors)){
        for(const [to,gate] of Object.entries(room.gates)){
          if(gate.opening)faces.set(gate,from+'-'+to);
        }
      }
      window.fixtureTrace={frames:{},types:[],finishes:[],capture:null,doorFace:null};
      HeartScenes.doorLayer=function(c,g,style,amount,part){
        if(part==='back' && amount>0 && amount<1){
          const frame=Math.round(amount*11);
          const face=faces.get(g);
          if(!face)throw Error('unregistered door');
          (fixtureTrace.frames[face]??=[]).push(frame);
          const point=c.getTransform().transformPoint({x:(g.opening[0]+g.opening[2])/2,y:g.opening[3]-60});
          if(face===fixtureTrace.doorFace && point.x>12 && point.x<c.canvas.width-12 && frame>=6 && frame<=9 && !fixtureTrace.capture && c.canvas.isConnected){
            queueMicrotask(()=>{if(!fixtureTrace.capture)fixtureTrace.capture=c.canvas.toDataURL('image/png');});
          }
        }
        return origDoor(c,g,style,amount,part);
      };
      HeartScenes.stairLayer=function(c,stair,style,front){
        if(front && footOnStair.get(c)){
          footOnStair.delete(c);
          fixtureTrace.types.push(stair.open?'open':'solid');
          fixtureTrace.finishes.push(style);
          if(c.canvas.isConnected && !fixtureTrace.capture && fixtureTrace.types.length>=22){
            queueMicrotask(()=>{if(!fixtureTrace.capture)fixtureTrace.capture=c.canvas.toDataURL('image/png');});
          }
        }
        return origStair(c,stair,style,front);
      };
    });
    const command=async n=>page.locator('[data-command='+n+']:visible').first().tap();
    async function crossDoor(from,to,file){
      const face=from+'-'+to, reverseFace=to+'-'+from;
      await page.evaluate(face=>{
        fixtureTrace.doorFace=face;fixtureTrace.frames={};fixtureTrace.capture=null;
      },face);
      await page.locator('[data-room='+to+']').tap();await arrived(page,to);
      const observed=await page.evaluate(()=>fixtureTrace.frames);
      for(const side of [face,reverseFace]){
        const frames=[...new Set(observed[side])].sort((a,b)=>a-b);
        assert(frames.some(i=>i>=8) && frames.some(i=>i<=3),side+' open and close range');
        console.log(side+' sampled: '+frames.join('/'));
      }
      const response=await ctx.request.get(url+'api/home?scene=2',{headers:{Authorization:'Bearer '+peerToken}});
      assert(response.ok());const state=await response.json();
      assert.equal(state.positions[state.role==='1'?'2':'1'],to,'destination seen by partner');
      const img=await page.evaluate(()=>fixtureTrace.capture);
      assert(img,face+' captured on visible canvas');
      await fs.writeFile(path.join(dest,file+'.png'),Buffer.from(img.split(',')[1],'base64'));
    }
    await crossDoor('living','kitchen','door-toward-kitchen');
    await crossDoor('kitchen','balcony','door-kitchen-to-garden');
    await crossDoor('balcony','kitchen','door-garden-to-kitchen');
    await crossDoor('kitchen','living','door-toward-living');
    for(const type of ['solid','open']){
      await command('more');await command('fixtures');
      await page.locator('[data-stair-type='+type+']').tap();
      await page.waitForSelector('[data-stair-type='+type+'][aria-pressed=true]');
      if(type==='open'){
        const cream='[data-fixture=bedroom-living][data-fixture-style=cream]';
        await page.locator(cream).tap();await page.waitForSelector(cream+'[aria-pressed=true]');
      }
      await command('close');
      for(const target of ['bedroom','living']){
        await page.evaluate(()=>{fixtureTrace.types=[];fixtureTrace.finishes=[];fixtureTrace.capture=null;});
        await page.locator('[data-room='+target+']').tap();
        if(target==='bedroom' && type==='solid'){
          // Both fixtures remain frozen while the peer changes the stored type.
          await page.waitForFunction(()=>fixtureTrace.capture!==null);
          const response=await ctx.request.post(url+'api/home?scene=2',{headers:{Authorization:'Bearer '+peerToken},data:{
            action:'fixture',fixture:'bedroom-living',type:'open',finish:'sage'}});
          assert(response.ok());
        }
        await arrived(page,target);
        const {types,finishes,capture}=await page.evaluate(()=>({types:[...new Set(fixtureTrace.types)],
          finishes:[...new Set(fixtureTrace.finishes)],capture:fixtureTrace.capture}));
        assert.deepEqual(types,[type],'frozen on every crossing frame');assert(capture);
        assert.deepEqual(finishes,[type==='open'?'cream':target==='bedroom'?'oak':'sage'],'finish frozen throughout each crossing');
        await fs.writeFile(path.join(dest,'stair-'+type+'-'+target+'.png'),Buffer.from(capture.split(',')[1],'base64'));
        console.log(type+' toward '+target+', observed '+types.join('/')+' '+finishes.join('/'));
        if(type==='solid' && target==='bedroom'){
          // Choose solid again at the upper end to verify its downward direction too.
          await command('more');await command('fixtures');await page.locator('[data-stair-type=solid]').tap();
          await page.waitForSelector('[data-stair-type=solid][aria-pressed=true]');await command('close');
        }
      }
    }
    await page.locator('[data-room=bedroom]').tap();await arrived(page,'bedroom');
    await crossDoor('bedroom','terrace','door-bedroom-to-terrace');
    await crossDoor('terrace','bedroom','door-terrace-to-bedroom');
    assert.deepEqual(errors,[],'transition render errors');
  }finally{await ctx.close();}
}
async function fallback(browser,asset,finish){
  const {ctx,page,errors}=await open(browser,360,640,{fallback:asset,finish});
  try{
    const response=page.waitForResponse(r=>r.url().endsWith('home-chain-living.webp')&&r.ok());
    await page.locator('[data-room=living]').tap();await response;await arrived(page,'living');
    assert(!await page.evaluate(()=>HeartScenes.plates.living));
    if(asset==='home-layer-vine.webp')await screen(page,'scene-fallback');
    assert.deepEqual(errors,[],'fallback render errors');
    console.log(asset+' failed: fell back to legacy living set');
  }finally{await ctx.close();}
}
(async()=>{
  await fs.mkdir(dest,{recursive:true});
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  try{
    if(!process.argv.includes('--transitions'))await Promise.all([[360,640],[390,844],[393,852],[430,932]].map(([w,h])=>viewport(browser,w,h)));
    await transitions(browser);
    for(const asset of ['home-layer-vine.webp','home-door-living-kitchen.webp','home-stair-living-solid.webp'])
      await fallback(browser,asset);
    await fallback(browser,'home-stair-living-solid-sage.webp','sage');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
