// Run against tools/play_home.py with a disposable database.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright-core');

async function run() {
  const url=new URL(process.argv[2] || 'http://127.0.0.1:8318/heart-note/');
  assert.equal(url.hostname,'127.0.0.1');
  const out=process.argv[3] || path.join(__dirname,'../output/playwright/wardrobe');
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try {
    const [a,b]=await Promise.all([390,393].map(width=>browser.newContext({viewport:{width,height:width===390?844:852},hasTouch:true,isMobile:true})));
    const [p,q]=await Promise.all([a.newPage(),b.newPage()]);
    const errors=[];
    for(const page of [p,q])page.on('pageerror',e=>errors.push(e.message));
    await Promise.all([p.goto(url.href),q.goto(url.href)]);
    await p.locator('#create').tap();
    await p.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>=4);
    await q.locator('#invite-input').fill(await p.locator('#invite-code').innerText());
    await q.locator('#join').tap();
    for(const page of [p,q]){
      await page.locator('[data-tab=home]').tap();
      await page.locator('.house-opening').waitFor({state:'hidden'});
    }
    const command=async(name)=>p.locator('[data-command='+name+']').last().tap();
    const tab=async(name)=>p.locator('[data-wardrobe-tab='+name+']').tap();
    const itemLocator=(page,name)=>page.locator('[data-wardrobe-item="'+name+'"]');
    const groupFor=(page,name)=>page.evaluate(name=>{
      const groups=HomeWardrobe.groups.flatMap(rack=>Object.values(rack).flat());
      return groups.find(group=>group.variants.length>1&&group.variants.some(item=>item.id===name))?.id;
    },name);
    const choose=async(page,name)=>{
      const group=await groupFor(page,name);
      if(group){
        const tile=page.locator('[data-wardrobe-group="'+group+'"]');
        if(await tile.getAttribute('aria-pressed')!=='true')await tile.tap();
        await page.locator('.wardrobe-variants [data-wardrobe-item="'+name+'"]').tap();
      }else await itemLocator(page,name).tap();
    };
    const item=name=>choose(p,name);
    const absent=async(page,name)=>{
      assert.equal(await itemLocator(page,name).count(),0);
      const group=await groupFor(page,name);
      if(group)assert.equal(await page.locator('[data-wardrobe-group="'+group+'"]').count(),0);
    };
    const active=async(page,name)=>{
      assert.equal(await itemLocator(page,name).getAttribute('aria-pressed'),'true');
      const group=await groupFor(page,name);
      if(group)assert.equal(await page.locator('[data-wardrobe-group="'+group+'"]').getAttribute('aria-pressed'),'true');
    };
    const state=async(page)=>page.evaluate(async()=> (await fetch('/heart-note/api/home?scene=4&wardrobe=separates',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}})).json());
    const avatars=(await state(p)).bodyAvatars;
    const retired='[data-wardrobe-tab=base],[data-wardrobe-base],[data-command=wardrobe-turn],[data-command=wardrobe-detail]';
    await command('wardrobe');
    assert.equal(await p.locator(retired).count(),0);
    assert.equal(await p.locator('#house-sheet-title').innerText(),'超超的衣橱');
    await tab('top');
    assert.equal(await p.locator('[data-wardrobe-tab=dress],[data-wardrobe-tab=sets],[data-wardrobe-tab=saved],[data-command=wardrobe-favorite]').count(),0);
    await absent(p,'daisy-dress-top');await absent(p,'motof-top');await absent(p,'sage-vest');
    await absent(p,'motom-top');
    await item('indigo-overalls-top');
    await active(p,'indigo-overalls-top');
    await tab('top');await item('cable-cardigan');
    assert.equal(await p.locator('.wardrobe-variants [data-wardrobe-item]').count(),3);
    await active(p,'cable-cardigan');
    await tab('bottom');await item('cocoa-cords');
    await tab('accessory');await item('acorn-bag');
    await absent(p,'plush-bag');await absent(p,'cherry-pin');
    await tab('top');
    await active(p,'cable-cardigan');
    await tab('bottom');
    await active(p,'cocoa-cords');
    await p.screenshot({path:path.join(out,'wardrobe-fitting.png')});
    await tab('hair');await p.locator('[data-wardrobe-feature="2"]').tap();
    await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
    await p.screenshot({path:path.join(out,'hair-chao.png')});
    await tab('face');await p.locator('[data-wardrobe-feature="0"]').tap();
    await tab('top');await item('apricot-knit');await tab('bottom');await item('denim-shorts');
    await tab('shoes');await item('sage-wellies');await tab('accessory');await item('acorn-bag');
    await command('wardrobe-save');
    await p.locator('.wardrobe-closet').waitFor({state:'hidden'});
    const view=await state(q), look=view.garments['1'];
    assert.deepEqual(view.bodyAvatars,avatars);
    assert.deepEqual(view.features['1'],{face:0,hair:2});
    assert.deepEqual([look.top,look.bottom,look.shoes,look.accessory],['apricot-knit','denim-shorts','sage-wellies','acorn-bag']);
    await p.reload();await p.locator('[data-tab=home]').tap();
    await p.locator('.house-opening').waitFor({state:'hidden'});
    await command('wardrobe');await tab('top');
    await active(p,'apricot-knit');
    await q.locator('[data-command=wardrobe]').tap();
    assert.equal(await q.locator('#house-sheet-title').innerText(),'萱萱的衣橱');
    assert.equal(await q.locator(retired).count(),0);
    await q.locator('[data-wardrobe-tab=top]').tap();
    await absent(q,'honey-hoodie');await absent(q,'cable-cardigan');
    await choose(q,'peach-hoodie');
    await active(q,'peach-hoodie');
    await q.locator('[data-wardrobe-tab=bottom]').tap();
    await absent(q,'ice-jeans');await absent(q,'denim-shorts');
    await choose(q,'check-skirt');
    await active(q,'check-skirt');
    await q.locator('[data-wardrobe-tab=top]').tap();
    await choose(q,'daisy-dress-top');
    await q.locator('.wardrobe-progress').waitFor({state:'hidden'});
    await q.screenshot({path:path.join(out,'bib-xuan.png')});
    await q.locator('[data-wardrobe-tab=bottom]').tap();
    await active(q,'check-skirt');
    await absent(q,'weekendf-bottom');await absent(q,'tartan-dress-bottom');
    await choose(q,'academyf-bottom');
    await q.locator('.wardrobe-progress').waitFor({state:'hidden'});
    await q.locator('[data-command=wardrobe-save]').tap();
    await q.locator('.wardrobe-closet').waitFor({state:'hidden'});
    await q.locator('[data-room=living]').tap();
    await q.waitForFunction(()=>document.querySelector('.house-room-name h2')?.textContent==='客厅' &&
      !document.querySelector('[data-command=overview]').disabled);
    await q.screenshot({path:path.join(out,'wardrobe-peer.png')});
    console.log('PASS grouped colors, independent slots, underlying separates, saved outfit, peer and reload');
    const select=p.locator('.wardrobe-playback select');
    assert.equal((await select.locator('option').allTextContents()).length,7);
    const waitForFitting=async()=>{
      await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
      await p.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='closet' && s.ready&&s.rig&&s.triangles>0));
    };
    const pixels=()=>p.locator('.wardrobe-preview canvas').evaluate(c=>c.toDataURL());
    await waitForFitting();
    const first=await pixels();
    const cv=p.locator('.wardrobe-preview canvas'),box=await cv.boundingBox();
    const yaw=Number(await cv.getAttribute('data-yaw'));
    await p.mouse.move(box.x+box.width*.29,box.y+box.height*.54);
    await p.mouse.down();
    await p.mouse.move(box.x+box.width*.64,box.y+box.height*.62,{steps:8});
    await p.mouse.up();
    await p.waitForFunction(yaw=>{
      const {yaw:y,pitch}=document.querySelector('.wardrobe-preview canvas').dataset;
      return Math.abs(Number(y)-yaw)>1.95 && Number(pitch)>.05;
    },yaw);
    assert.ok((await pixels())!==first,'turning must change the 3D render');
    for(const pose of ['walk','sit','sleep','wave','up','down','idle']){
      await select.selectOption(pose);
      await waitForFitting();
      await p.waitForFunction(pose=>HomeResidents.stats().some(s=>s.slot==='closet'&&s.pose===pose),pose);
    }
    await tab('hat');
    for(const id of ['straw','honey-wool','moss-beret','star-cap']){
      await item(id);await waitForFitting();
      await p.screenshot({path:path.join(out,id+'.png')});
    }
    assert.deepEqual((await state(p)).bodyAvatars,avatars);
    assert.deepEqual(errors,[]);
    assert.deepEqual((await state(p)).garments['1'],look);
    console.log('PASS seven live poses, rotation, four hats, preserved avatars and no accidental writes');
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
