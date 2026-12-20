// Run against a local play_home.py service with temporary accounts only.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {chromium}=require('playwright-core');
const url='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const dir=process.argv[3] || 'output/playwright/lookbook';
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  const errors=[];
  try{
    await fs.mkdir(dir,{recursive:true});
    const context=await browser.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,deviceScaleFactor:2,reducedMotion:'reduce'});
    const first=await (await context.request.post(url+'api/rooms',{data:{}})).json();
    const second=await (await context.request.post(url+'api/join',{data:{invite:first.invite}})).json();
    const p=await context.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'&&/shader|webgl|three\.|uncaught/i.test(m.text()))errors.push(m.text());});
    const home=async(user,body)=>{
      const result=await context.request.fetch(url+'api/home?scene=4&wardrobe=separates',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+user.token},data:body});
      assert.equal(result.status(),200);
      return result.json();
    };
    const open=async()=>{
      await p.goto(url+'home.html');
      await p.evaluate(token=>window.heartHomeNative(token,'ios'),first.token);
      await p.locator('.house-opening').waitFor({state:'hidden'});
    };
    const snap=async name=>p.screenshot({path:path.join(dir,name+'.png'),scale:'css'});
    const wait=async()=>{
      await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
      await p.waitForFunction(()=>window.HomeResidents.stats().some(s=>s.slot==='closet'&&s.ready&&s.triangles>0));
    };
    const action=async(selector,ready=true)=>{
      await p.locator(selector+':visible').first().tap();
      if(ready)await wait();
    };
    const cmd=(name,ready)=>action('[data-command="'+name+'"]',ready);
    const tab=name=>action('[data-wardrobe-tab="'+name+'"]');
    const groupFor=name=>p.evaluate(name=>{
      const groups=HomeWardrobe.groups.flatMap(rack=>Object.values(rack).flat());
      return groups.find(group=>group.variants.length>1&&group.variants.some(item=>item.id===name))?.id;
    },name);
    const item=async(name,ready=true)=>{
      const group=await groupFor(name);
      if(group){
        const tile=p.locator('[data-wardrobe-group="'+group+'"]');
        if(await tile.getAttribute('aria-pressed')!=='true')await tile.tap();
        await action('.wardrobe-variants [data-wardrobe-item="'+name+'"]',ready);
      }else await action('[data-wardrobe-item="'+name+'"]',ready);
    };
    const active=async selector=>assert.equal(await p.locator(selector).getAttribute('aria-pressed'),'true',selector);
    await open();await cmd('wardrobe');
    const peer=await home(second);
    await snap('01-initial');
    const canvas=p.locator('.wardrobe-preview canvas');
    const frame=()=>canvas.evaluate(c=>c.toDataURL());
    const priorFrame=await frame();
    let release,requested;
    const hold=new Promise(resolve=>{release=resolve;});
    const pending=new Promise(resolve=>{requested=resolve;});
    await p.route('**/home-honey.glb',async route=>{requested();await hold;await route.continue();},{times:1});
    try{
      await item('honey-hoodie',false);
      await Promise.race([pending,p.waitForTimeout(4000)]);
      assert.equal(await p.locator('[data-command="wardrobe-save"]').isDisabled(),true);
      assert.ok(await frame()===priorFrame,'the previous outfit should stay painted while the new model loads');
      await item('pine-varsity');
    }finally{release();}
    const latest=await frame();
    await p.waitForTimeout(650);
    await active('[data-wardrobe-item="pine-varsity"]');
    await active('[data-wardrobe-group="pine-varsity"]');
    assert.equal(await p.locator('.wardrobe-variants [data-wardrobe-item]').count(),2);
    assert.ok(await frame()===latest&&latest!==priorFrame,'a late response must not replace the last tapped look');
    await tab('top');
    await item('honey-hoodie');
    const area=await canvas.boundingBox();
    const px=area.x+area.width*.50,py=area.y+area.height*.52;
    const double=async zoom=>{
      await p.mouse.dblclick(px,py,{delay:50});
      await p.waitForFunction(zoom=>Math.abs(Number(document.querySelector('.wardrobe-preview canvas').dataset.zoom)-zoom)<.015,zoom);
    };
    await double(2.18);await snap('01-honey-detail');
    const zoomed=await frame(),rect=await canvas.boundingBox();
    await p.mouse.move(rect.x+rect.width*.49,rect.y+rect.height*.68);
    await p.mouse.down();await p.mouse.move(rect.x+rect.width*.49,rect.y+rect.height*.38,{steps:4});await p.mouse.up();
    assert.ok(await frame()!==zoomed,'drag should pan the close-up without changing the garment');
    const fitting=await frame();
    await cmd('wardrobe-original');
    assert.equal(await canvas.getAttribute('data-view'),'original');
    assert.ok(await frame()!==fitting);
    assert.equal(await p.locator('[data-command="wardrobe-favorite"],[data-wardrobe-tab="saved"],[data-wardrobe-tab="sets"],[data-wardrobe-tab="dress"]').count(),0);
    await snap('01-before');
    await p.locator('.wardrobe-actions [data-command="wardrobe-draft"]').tap();await wait();
    assert.equal(await canvas.getAttribute('data-view'),'draft');
    assert.ok(await frame()===fitting,'compare should preserve the draft, camera and focus');
    await double(1);
    const device=await context.newCDPSession(p);
    const gesture=async(type,radius=0)=>device.send('Input.dispatchTouchEvent',{
      type,touchPoints:radius?[{x:px-radius,y:py,id:1},{x:px+radius,y:py,id:2}]:[]
    });
    for(const radii of [[24,32,47,66],[66,48,35,24]]){
      await gesture('touchStart',radii[0]);
      for(const r of radii.slice(1)){
        await gesture('touchMove',r);
        await p.waitForFunction(want=>Math.abs(Number(document.querySelector('.wardrobe-preview canvas').dataset.zoom)-want)<.04,r/24);
      }
      if(radii[0]===24)await snap('01-pinch');
      await gesture('touchEnd');await wait();
    }
    await device.detach();
    assert.equal(await p.locator('[data-wardrobe-tab=wearing],[data-wardrobe-jump]').count(),0);
    await tab('top');
    await active('[data-wardrobe-tab="top"]');
    await active('[data-wardrobe-item="honey-hoodie"]');
    console.log('PASS compare, return to draft, double tap, pinch both ways and category navigation');
    console.log('PASS stale load, retained preview, direct category picker and close-up panning');
    await item('pine-varsity');await cmd('wardrobe-duo');await snap('02-forest');
    assert.equal((await p.evaluate(()=>HomeResidents.stats().filter(s=>s.slot==='together'&&s.ready&&s.triangles>0))).length,1);
    const prior=(await home(first)).garments;
    for(const id of ['indigo-overalls-top','navy-sailor','cable-cardigan','night-varsity','mist-jacket']){
      await item(id);await active('[data-wardrobe-item="'+id+'"]');
    }
    assert.deepEqual((await home(first)).garments,prior);
    await item('honey-hoodie');
    await tab('bottom');await item('indigo-overalls-bottom');
    const paired=await frame();
    await cmd('wardrobe-original');await snap('02-paired-original');
    assert.ok(await frame()!==paired,'saved looks must replace both previews temporarily');
    await p.locator('.wardrobe-compare [data-command="wardrobe-draft"]').tap();await wait();
    assert.ok(await frame()===paired);
    await snap('02-paired-try');
    assert.equal(Object.hasOwn(await home(first),'lookbook'),false);
    assert.equal(Object.hasOwn(await home(second),'lookbook'),false);
    await tab('top');await item('pine-varsity');await cmd('wardrobe-undo');
    await active('[data-wardrobe-item="honey-hoodie"]');
    await tab('bottom');await item('ice-jeans');
    await tab('accessory');await item('mocha-bag');await snap('03-mix');
    await cmd('wardrobe-save',false);await p.locator('.wardrobe-closet').waitFor({state:'hidden'});
    const after=await home(second);
    assert.equal(after.garments['1'].bottom,'ice-jeans');
    assert.equal(after.garments['1'].top,'honey-hoodie');
    assert.equal(after.garments['1'].accessory,'mocha-bag');
    assert.deepEqual(after.garments['2'],peer.garments['2']);
    await open();await cmd('wardrobe');await tab('top');
    await active('[data-wardrobe-item="honey-hoodie"]');
    await tab('bottom');await active('[data-wardrobe-item="ice-jeans"]');
    assert.deepEqual((await home(second)).garments['1'],after.garments['1']);
    console.log('PASS paired previews, independent pieces, undo and persist without touching peer');
    await tab('top');await item('indigo-overalls-top');
    await cmd('wardrobe-duo');
    for(const [width,height] of [[320,568],[375,667],[430,932]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(280);
      await snap('size-'+width);
      const layout=await p.evaluate(()=>{
        const rect=css=>document.querySelector(css).getBoundingClientRect(),portrait=rect('.wardrobe-preview canvas');
        return {right:rect('.wardrobe-actions').right,bottom:rect('.wardrobe-actions').bottom,
          height:portrait.height,overflow:document.documentElement.scrollWidth>innerWidth,
          ratio:document.querySelector('.wardrobe-preview canvas').width/document.querySelector('.wardrobe-preview canvas').height,
          expected:portrait.width/portrait.height};
      });
      assert(!layout.overflow && layout.right<=width+1 && layout.bottom<=height+1 && layout.height>105,JSON.stringify({width,layout}));
      assert(Math.abs(layout.ratio-layout.expected)<.02,'preview should keep its aspect ratio on rotation '+JSON.stringify({width,layout}));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS separate outfit preview on portrait phones');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
