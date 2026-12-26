'use strict';
// Reproduce saved positions at both extremes of a room. Inject only the
// disposable pair's positions. The shipped code chooses and draws the camera.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=path.resolve(process.argv[3]||'output/playwright/room-lens');
async function run(){
 const browser=await chromium.launch({channel:'chromium',headless:true});
 try {
   await fs.mkdir(out,{recursive:true});
   const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
   const errors=[];
   p.setDefaultTimeout(16000);
   p.on('pageerror',e=>errors.push(e.message));
   const pair=await (await p.request.post(base+'api/rooms',{data:{}})).json();
   await p.request.post(base+'api/join',{data:{invite:pair.invite}});
   let room='living';
   await p.route('**/api/home?*',async req=>{
     if(new URL(req.request().url()).searchParams.has('after'))return req.continue();
     const response=await req.fetch();
     const data=await response.json();
     if(data.positions&&data.actors){
       for(const id of ['1','2']){
         data.positions[id]=room;
         data.actors[id]={...data.actors[id],x:id==='1'?0:room==='living'?9:14,y:15,seat:null,pose:'idle'};
       }
     }
     await req.fulfill({response,json:data});
   });
   const boot=async()=>{
     await p.goto(base+'home.html');
     await p.evaluate(token=>heartHomeNative(token,'ios'),pair.token);
     await p.waitForFunction(()=>window.HomeResidents?.paint);
     await p.evaluate(()=>{
       const paint=HomeResidents.paint;
       window.actors={};window.paints=0;
       HomeResidents.paint=function(c,id,x,y,height,opts){
         const drawn=paint.call(this,c,id,x,y,height,opts);
         if(drawn&&c.canvas.matches('.house-stage canvas')){
           const m=c.getTransform(),k=c.canvas.getBoundingClientRect().width/c.canvas.width;
           actors[id]={x:(x*m.a+m.e)*k,y:(y*m.d+m.f)*k,height:height*m.d*k};
           window.lens=m.a*k;paints++;
         }
         return drawn;
       };
     });
     await p.locator('.house-opening').waitFor({state:'hidden'});
     await p.locator('.little-house.is-room [data-room='+room+'][aria-pressed=true]').waitFor();
     await p.waitForFunction(()=>window.paints>=2);
   };
   const measure=async tag=>{
     await p.waitForTimeout(360);
     const state=await p.evaluate(()=>({actors,lens,width:innerWidth,height:innerHeight}));
     await p.screenshot({path:path.join(out,tag+'.png')});
     console.log(tag,JSON.stringify(state));
     return state;
   };
   await boot();
   const pairView=await measure('both');
   for(const id of ['1','2']){
     const actor=pairView.actors[id];
     assert.ok(actor&&actor.x>=40&&actor.x<=pairView.width-40&&actor.height>80,'both players fully in view');
   }
   const touch=await p.context().newCDPSession(p);
   async function pinch(from,to){
     const points=d=>[{x:195-d,y:335,id:0},{x:195+d,y:358,id:1}];
     for(let i=0;i<6;i++)await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:points(from+(to-from)*i/5)});
     await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }
   await pinch(136,29);
   assert.ok((await measure('out')).lens<pairView.lens*.8);
   await pinch(29,160);
   assert.ok((await measure('in')).lens>pairView.lens*1.6);
   await touch.detach();
   await p.locator('[data-room=living]').tap();
   assert.ok(Math.abs((await measure('return')).lens-pairView.lens)<.01);
   room='bedroom';
   await boot();
   const wide=await measure('distant');
   assert.ok(wide.lens>.88&&wide.lens<=1.05&&wide.actors[1].x>36&&wide.actors[1].x<350);
   await p.locator('[data-command=find]').tap();
   const found=await measure('partner');
   assert.ok(Math.abs(found.lens-wide.lens)<.01&&found.actors[2].x>36&&found.actors[2].x<350);
   assert.deepEqual(errors,[]);
   console.log('PASS room pair, touch zoom, recenter, distant partner and find');
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
