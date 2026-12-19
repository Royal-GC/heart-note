'use strict';
// Portrait touch test. All layout and play changes go to the disposable pair.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const out=path.resolve(process.argv[3]||'output/playwright/play');
async function checkLayout({page,tap,stage,home,b,shot,wait}){
  const closed=()=>page.locator('.house-drawer').waitFor({state:'hidden'});
  const back=()=>tap('layout-back');
  const list=async key=>page.locator('.house-drawer [data-'+key+']').evaluateAll((nodes,key)=>nodes.map(n=>n.dataset[key]),key);
  const mat=style=>tap('[data-rug='+style+']');
  const actions=async()=>page.locator('.layout-tools button').count();
  const current=async()=>home(null,b);
  const save=async()=>{await tap('save');await closed();};
  const rules={
    living:['armchair bookcase catbed coffee gramophone hearth lamp loveseat taskchair workstation','lily moon'],
    bedroom:['bed bookcase catbed daybed desk lamp taskchair vanity workstation','moon'],
    kitchen:['dining jam range','toast'],
    balcony:['armchair coffee dining flowershelf swing',''],
    terrace:['armchair coffee flowershelf scope swing','']
  };
  for(const [room,[ids,rugs]] of Object.entries(rules)){
    if(room!=='living')await stage(room);
    await tap('decorate');assert.ok(await actions()<=3);
    assert.equal(await page.locator('button[data-command=rugs]').count(),rugs?1:0);
    if(room==='living')await shot('layout-start');
    await tap('catalog');const slots=await list('slot'),seen=[];
    for(const slot of slots.length?slots:[null]){
      if(slot)await tap('[data-slot='+slot+']');
      seen.push(...await list('item'));
    }
    assert.equal(seen.sort().join(' '),ids,room);
    await shot(room+'-library');await back();
    if(!rugs){await tap('close');await closed();continue;}
    await tap('rugs');assert.equal((await list('rug')).join(' '),'none '+rugs);
    const style=rugs.split(' ')[0];
    await mat(style);await wait(900);await shot(room+'-rug');
    if(room!=='living'){await save();assert.equal((await current()).rugs[room],style);continue;}
    await tap('undo');assert.equal(await page.locator('[data-command=save]').isDisabled(),true);
    await mat('moon');await tap('close');await page.getByRole('button',{name:'放弃修改'}).tap();await closed();
    assert.equal((await current()).rugs.living,'none');
    await tap('decorate');await tap('catalog');await tap('[data-slot=accent]');await tap('[data-item=catbed]');
    assert.ok(await actions()<=4);await shot('layout-piece');
    await tap('layout-extra');await tap('layout-tune');await tap('[data-nudge=left]');await back();await back();
    await tap('layout-rotate');await page.setViewportSize({width:320,height:568});await shot('layout-small');
    assert.ok(await page.locator('.house-drawer').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await page.setViewportSize({width:390,height:844});await back();await back();
    await tap('rugs');await mat('lily');
    await home({action:'rug',place:'living',style:'moon',previous:'none'},b);
    await tap('save');await page.locator('[data-rug=moon][aria-pressed=true]').waitFor();
    assert.equal((await current()).rugs.living,'moon');
    assert.ok(!Object.values((await current()).decor.living||{}).some(([id])=>id==='catbed'));
    await mat('lily');await save();const state=await current();
    assert.equal(state.rugs.living,'lily');
    assert.ok(Object.values(state.decor.living).some(([id])=>id==='catbed'));
    await tap('decorate');await shot('layout-home');await tap('close');await closed();
    await shot('living-finished');
  }
  console.log('PASS five room catalogs, compact controls, rug undo/discard, peer conflict and atomic resave');
}
async function run(browser){
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,isMobile:true,hasTouch:true});
  const api=ctx.request;
  const a=await(await api.post(root+'api/rooms',{data:{}})).json();
  const b=await(await api.post(root+'api/join',{data:{invite:a.invite}})).json();
  async function home(data,who=data?a:b){
    const r=await api.fetch(root+'api/home?scene=3&wardrobe=separates',{method:data?'POST':'GET',
      headers:{Authorization:'Bearer '+who.token},...(data?{data}:{})});
    const result=await r.json();assert.ok(r.ok(),result.error);return result;
  }
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.setDefaultTimeout(17000);
  const tap=key=>page.locator((key.startsWith('.')||key.startsWith('[')?key:'[data-command="'+key+'"]')+':visible').first().tap();
  const wait=ms=>page.waitForTimeout(ms);
  const shot=async name=>{await wait(260);await page.screenshot({path:path.join(out,name+'.png')});};
  const idle=async()=>{await page.locator('.house-controls:not(:disabled)').waitFor({state:'attached'});await wait(220);};
  const stage=async place=>{
    const selector='.house-rooms [data-room="'+place+'"]';
    await page.locator(selector).tap();
    // The longest route crosses four thresholds and includes the staircase.
    await page.locator('.is-room:not(.is-travelling) '+selector+'[aria-pressed=true]').waitFor({timeout:40000});
    await wait(600);
  };
  const place=async id=>{
    await tap('more');await tap('[data-place-prop='+id+']');
    await page.locator('[data-command=save]').waitFor();
    await tap('save');await page.locator('.house-drawer').waitFor({state:'hidden'});
    await idle();
    const data=await home(),current=data.positions['1'];
    const piece=Object.entries(data.decor[current]||{}).find(([,row])=>row[0]===id);
    assert.ok(piece,id+' not placed');return piece[0];
  };
  try{
    await page.goto(root+'home.html');
    await page.evaluate(token=>heartHomeNative(token,'ios'),a.token);
    await page.locator('.house-opening').waitFor({state:'hidden',timeout:40000});
    await shot('overview');
    await tap('self');await wait(810);
    if(process.argv.includes('--layout')){
      await checkLayout({page,tap,stage,home,b,shot,wait});assert.deepEqual(errors,[]);return;
    }
    await page.evaluate(()=>{
      window.rockFrames=[];window.catFrames=0;
      const draw=HomeResidents.prop,kitten=HomeResidents.kitten;
      HomeResidents.prop=(id,options)=>{
        const view=draw(id,options);
        if(id==='armchair'&&options.occupied&&view)rockFrames.push([options.phase,...view.seats[0]]);
        return view;
      };
      HomeResidents.kitten=params=>{const image=kitten(params);if(image)catFrames++;return image;};
    });
    const bed=await place('catbed');
    await tap('more');await tap('kitten');
    for(const [i,kind] of ['come','wave','pat','play','stretch','nap'].entries()){
      await tap('[data-trick='+kind+']');await idle();
      const pet=(await home()).kitten;
      assert.deepEqual([pet.trick,pet.slot,pet.serial],[kind,bed,i+1]);
      await wait(kind==='play'?1220:480);
      if(['wave','play','nap'].includes(kind))await shot('kitten-'+kind);
    }
    assert.ok(await page.evaluate(()=>catFrames>4));
    await tap('close');await shot('kitten-bed');
    console.log('PASS placed cat bed from default room, six shared interactions and live skinned renders');
    // Different furniture in the same test room, with an unobstructed sight line.
    await home({action:'arrange',version:1,place:'living',pieces:{seat:['armchair',94,228,false],table:['workstation',260,130,false]}});
    await wait(1150);await tap('more');await tap('[data-place-prop=workstation]');
    await page.waitForSelector('.pc-sleep');
    assert.equal((await home()).actors['1'].seat,'table');
    await tap('power');await page.waitForSelector('.pc-dock');await shot('desktop');
    for(const theme of ['orchard','night']){
      await tap('[data-theme='+theme+']');await page.locator('[data-theme='+theme+'][aria-pressed=true]').waitFor();
      assert.equal((await home()).devices.living.table.theme,theme);
    }
    await shot('night');
    await tap('[data-desktop=pairs]');
    const cards=page.locator('.pc-pairs button');await cards.first().waitFor();assert.equal(await cards.count(),12);
    const known=new Map();
    const face=async i=>{
      const button=cards.nth(i);await button.tap();const fruit=await button.textContent();
      assert.notEqual(fruit,'?');
      if(!known.has(fruit))known.set(fruit,new Set());
      known.get(fruit).add(i);return fruit;
    };
    for(let turns=0;turns<20;turns++){
      const open=await cards.evaluateAll(nodes=>nodes.map((n,i)=>n.disabled?-1:i).filter(i=>i>=0));
      if(!open.length)break;
      const explored=Array.from(known.values()).map(set=>[...set].filter(i=>open.includes(i)));
      const pair=explored.find(set=>set.length===2);
      const next=()=>open.find(i=>!Array.from(known.values()).some(set=>set.has(i)));
      const i=pair?.[0]??next()??open[0],first=await face(i);
      const j=[...known.get(first)].find(n=>n!==i&&open.includes(n))??next()??open.find(n=>n!==i);
      const second=await face(j);
      if(turns===2)await shot('game');
      if(first!==second)await wait(740);
    }
    assert.equal(await page.locator('.pc-pairs button:disabled').count(),12);
    assert.match(await page.locator('.pc-bar strong').innerText(),/通关/);
    await tap('[data-desktop=desktop]');await tap('[data-desktop=stars]');
    for(let i=0;i<4;i++)await tap('.pc-star');
    assert.equal((await home()).devices.living.table.app,'stars');
    await page.setViewportSize({width:320,height:568});await wait(340);await shot('small-game');
    assert.ok(await page.locator('.pc-display').evaluate(d=>d.clientWidth>=230&&d.scrollWidth<=d.clientWidth+1));
    await page.setViewportSize({width:390,height:844});
    await page.locator('.pc-result').waitFor({timeout:19000});
    assert.match(await page.locator('.pc-result').innerText(),/4 颗/);
    await tap('power');await page.waitForSelector('.pc-sleep');await tap('close');
    console.log('PASS desk seat, wallpapers, six pairs, timed stars and power off');
    await stage('terrace');await tap('rest');
    await page.waitForFunction(()=>new Set(rockFrames.map(a=>a[0])).size>=4);
    const run=await page.evaluate(()=>rockFrames.slice(-26));
    assert.ok(new Set(run.map(a=>a[2])).size>2);
    await shot('rock');await tap('rock-chair');await idle();
    assert.equal((await home()).devices.terrace.seat.on,false);
    await tap('rock-chair');await idle();
    assert.equal((await home()).devices.terrace.seat.on,true);
    console.log('PASS moon rocker shares play/pause and moves seat anchor');
    await stage('kitchen');
    await tap('open-oven');await tap('save');await page.locator('.house-drawer').waitFor({state:'hidden'});
    await tap('open-oven');await page.waitForSelector('.bake-menu');await shot('bakery');
    await tap('[data-recipe=tart]');await page.waitForSelector('.bake-shelf button');
    for(let i=0;i<3;i++)await tap('.bake-shelf button');
    await page.waitForSelector('[data-topping=berry]');await shot('toppings');
    await tap('[data-topping=berry]');await page.waitForSelector('.bake-gauge');
    await wait(6490);await shot('oven');await tap('[data-bake=finish]');
    await page.waitForSelector('[data-bake=taste]');await shot('tart');
    await tap('[data-bake=taste]');await idle();
    const state=await home(),tray=Object.values(state.devices.kitchen).find(row=>row.item==='range');
    assert.deepEqual([tray.stage,tray.topping,tray.recipe,tray.crust,tray.tasters.join()],[ 'served','berry','tart','golden','1']);
    await tap('[data-kitchen-mode=dinner]');await page.waitForSelector('.cook-menu');
    console.log('PASS placed bakery from kitchen, full bake, shared tray, preserved meal tab');
    assert.deepEqual(errors,[]);
  }catch(e){
    await shot('fault').catch(()=>{});
    console.error('diagnosis',errors,await page.locator('.house-status').innerText().catch(()=>''));throw e;
  }finally{await ctx.close();}
}
(async()=>{
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
