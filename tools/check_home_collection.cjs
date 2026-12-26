// Start the disposable play_home.py host. Never use a real session here.
'use strict';
const fs=require('node:fs/promises'),assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright-core');
const root='http://127.0.0.1:'+Number(process.argv[2]||18379)+'/heart-note/';
const out=path.resolve(process.argv[3]||'output/playwright/collection3');
const call=async(api,path,token='',data=null)=>{
  const req={method:data?'POST':'GET',headers:token?{Authorization:'Bearer '+token}:{}};
  if(data)req.data=data;
  const r=await api.fetch(root+'api/'+path,req);
  assert.ok(r.ok(),path+' '+r.status());return r.json();
};
const command=(p,what)=>p.locator('[data-command="'+what+'"]:visible').last().tap();
const snap=(p,name)=>p.screenshot({path:path.join(out,name+'.png')});
const boot=async (browser,token)=>{
 const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 const p=await context.newPage();
 p.setDefaultTimeout(28000);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(r.status()>=400&&r.url().endsWith('.glb'))errors.push(r.status()+' '+r.url())});
 p.on('console',m=>{if(m.type()==='error'&&/shader|webgl|three\.|uncaught/i.test(m.text()))errors.push(m.text())});
 await p.addInitScript(token=>localStorage.setItem('heart-note-session',token),token);
 await p.goto(root);
 await enter(p);
 return p;
};
const enter=async p=>{
 await p.locator('[data-tab=home]').tap();
 await p.locator('.house-opening').waitFor({state:'hidden',timeout:65000});
 await p.locator('.little-house.is-room').waitFor();
 await p.waitForFunction(()=>window.HomeResidents?.stats().filter(s=>s.ready&&s.rig).length>=2);
};
const ready=async p=>{
 await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
 await p.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='closet'&&s.rig&&s.triangles>0));
};
const open=async p=>{await command(p,'wardrobe');await ready(p)};
const tab=async(p,n)=>p.locator('[data-wardrobe-tab="'+n+'"]').tap();
const tile=(p,id)=>p.locator('[data-wardrobe-item="'+id+'"]');
const wear=async(p,id)=>{
 await tile(p,id).tap();await ready(p);
 assert.equal(await tile(p,id).getAttribute('aria-pressed'),'true',id);
 assert.equal(await tile(p,id).locator('.closet-split-tile').count(),1);
};
const styles='home?scene=4&wardrobe=separates';
const errors=[];
async function run(){
 const browser=await chromium.launch({channel:'chromium',headless:true});
 try {
   await fs.mkdir(out,{recursive:true});
   const api=(await browser.newContext()).request;
   const one=await call(api,'rooms','',{}),two=await call(api,'join','',{invite:one.invite});
   const token=[one.token,two.token];
   const state=i=>call(api,styles,token[i]);
   for(const i of [0,1]){
     const garments={hat:i?'berry-bonnet':'straw',accessory:i?'plush-bag':null,
      top:i?'berry-dress-top':'indigo-overalls-top',bottom:i?'berry-dress-bottom':'linen-trousers',
      shoes:i?'berry-maryjanes':'everyday-sneaker'};
     await call(api,styles,token[i],{action:'outfit',avatar:i,bodyAvatar:i,closet:i,collection:2,
        features:{hair:6+i,face:i?1:2},garments,outfit:{hat:i?2:0,clothes:null,shoes:i?3:null,accessory:null}});
   }
   const p=await boot(browser,token[0]),q=await boot(browser,token[1]);
   const names=await p.evaluate(()=>HomeWardrobe.splitTiles.filter(id=>/^[cx]k?1[34]-/.test(id)));
   console.log('selected',names);
   assert.ok(names.length);
   const itemSets=[];
   for(const [i,page] of [p,q].entries()){
     const prefix=i?'x':'c';
     const mine=names.filter(name=>name.startsWith(prefix)),other=names.filter(name=>!name.startsWith(prefix));
     if(!mine.length)continue;
     const before=await state(i);
     const role=String(i+1),peer=String(2-i);
     await open(page);
     assert.equal(await page.locator('#house-sheet-title').innerText(),i?'萱萱的衣橱':'超超的衣橱');
     const expected={...before.garments[role]};
     if(i&&expected.accessory){await tab(page,'accessory');await command(page,'wardrobe-remove');await ready(page);expected.accessory=null;}
     for(const slot of ['top','bottom']){
       await tab(page,slot);
       for(const id of other)assert.equal(await tile(page,id).count(),0);
       const first=mine.filter(id=>id.endsWith(slot));
       const order=await page.locator('.wardrobe-choices [data-wardrobe-item]').evaluateAll(nodes=>nodes.map(el=>el.dataset.wardrobeItem));
       assert.deepEqual(order.slice(0,first.length), first);
       for(const id of first){
         await wear(page,id);
         await snap(page,id);
         expected[slot]=id;
       }
     }
     await command(page,'wardrobe-duo');await ready(page);
     await page.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='together'&&s.ready&&s.triangles>0));
     await snap(page,prefix+'-duo');
     assert.deepEqual((await state(i)).garments,before.garments);
     console.log('PASS preview only, own rack',i);
     for(const pose of ['wave','walk','sit','sleep','up','down','idle']){
       await page.locator('.wardrobe-playback select').selectOption(pose);
       await ready(page);
       await page.waitForFunction(pose=>HomeResidents.stats().some(s=>s.slot==='closet'&&s.pose===pose),pose);
     }
     const next=page.waitForRequest(r=>r.method()==='POST'&&r.url().includes('/api/home?')&&r.postDataJSON().action==='outfit');
     await command(page,'wardrobe-save');
     const saved=(await next).postDataJSON();assert.equal(saved.collection,3);
     await page.locator('.wardrobe-closet').waitFor({state:'hidden'});
     const after=await state(1-i);
     assert.deepEqual(after.garments[role],expected);
     assert.deepEqual(after.garments[peer],before.garments[peer]);
     itemSets[i]=expected;
     await page.reload();await enter(page);await open(page);
     for(const slot of ['top','bottom']){
       if(!mine.includes(expected[slot]))continue;
       await tab(page,slot);
       assert.equal(await tile(page,expected[slot]).getAttribute('aria-pressed'),'true');
     }
     await command(page,'close');
     console.log('PASS 7 poses, saved separates, partner read, reload',i);
   }
   if(itemSets[0]&&itemSets[1]){
     await p.reload();await enter(p);await open(p);
     await command(p,'wardrobe-duo');await ready(p);
     await p.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='together'&&s.ready&&s.triangles>0));
     await snap(p,'pair-saved');
     for(const slot of ['top','bottom']){
       const alt=names.find(x=>x[0]==='c'&&x.endsWith(slot)&&x!==itemSets[0][slot]);
       if(alt){await tab(p,slot);await wear(p,alt);await snap(p,'pair-mix-'+slot);}
     }
     assert.deepEqual((await state(1)).garments,{1:itemSets[0],2:itemSets[1]});
   }
   assert.deepEqual(errors,[]);
   console.log('PASS individual saves and dual preview',names.length);
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,350),e.stack?.split('\n').filter(l=>l.includes('.cjs:')).slice(-4));process.exitCode=1;});
