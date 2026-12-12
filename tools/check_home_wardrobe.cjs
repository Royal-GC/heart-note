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
    const item=async(name)=>p.locator('[data-wardrobe-item='+name+']').tap();
    const state=async(page)=>page.evaluate(async()=> (await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}})).json());
    await command('wardrobe');
    await tab('top');await item('cable-cardigan');
    await tab('bottom');await item('plum-pleats');
    await tab('accessory');await item('acorn-bag');
    await tab('dress');await item('daisy-dress');
    await command('wardrobe-remove');
    await tab('top');
    assert.equal(await p.locator('[data-wardrobe-item=cable-cardigan]').getAttribute('aria-pressed'),'true');
    await tab('bottom');
    assert.equal(await p.locator('[data-wardrobe-item=plum-pleats]').getAttribute('aria-pressed'),'true');
    await p.screenshot({path:path.join(out,'wardrobe-fitting.png')});
    await tab('base');await p.locator('[data-wardrobe-base="5"]').tap();
    await tab('hair');await p.locator('[data-wardrobe-feature="3"]').tap();
    await tab('face');await p.locator('[data-wardrobe-feature="1"]').tap();
    await tab('top');await item('rose-cape');await tab('bottom');await item('denim-shorts');
    await tab('shoes');await item('sage-wellies');await tab('accessory');await item('acorn-bag');
    await command('wardrobe-save');
    await p.locator('.wardrobe-closet').waitFor({state:'hidden'});
    const view=await state(q), look=view.garments['1'];
    assert.equal(view.bodyAvatars['1'],5);
    assert.deepEqual(view.features['1'],{face:1,hair:3});
    assert.deepEqual([look.top,look.bottom,look.shoes,look.accessory],['rose-cape','denim-shorts','sage-wellies','acorn-bag']);
    await p.reload();await p.locator('[data-tab=home]').tap();
    await p.locator('.house-opening').waitFor({state:'hidden'});
    await command('wardrobe');await tab('top');
    assert.equal(await p.locator('[data-wardrobe-item=rose-cape]').getAttribute('aria-pressed'),'true');
    await q.locator('[data-command=wardrobe]').tap();
    await q.locator('[data-wardrobe-tab=base]').tap();
    await q.locator('[data-wardrobe-base="0"]').tap();
    await q.locator('[data-wardrobe-tab=dress]').tap();
    await q.locator('[data-wardrobe-item=daisy-dress]').tap();
    await q.locator('[data-command=wardrobe-save]').tap();
    await q.locator('.wardrobe-closet').waitFor({state:'hidden'});
    await q.locator('[data-room=living]').tap();
    await q.waitForFunction(()=>document.querySelector('.house-room-name h2')?.textContent==='客厅' &&
      !document.querySelector('[data-command=overview]').disabled);
    await q.screenshot({path:path.join(out,'wardrobe-peer.png')});
    console.log('PASS independent slots, underlying separates, saved outfit, peer and reload');
    const select=p.locator('.wardrobe-playback select');
    assert.equal((await select.locator('option').allTextContents()).length,7);
    const waitForFitting=async()=>{
      await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
      await p.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='closet' && s.ready&&s.rig&&s.triangles>0));
    };
    const pixels=()=>p.locator('.wardrobe-preview canvas').evaluate(c=>c.toDataURL());
    await waitForFitting();
    const first=await pixels();
    await command('wardrobe-turn');
    assert.ok((await pixels())!==first,'turning must change the 3D render');
    for(const pose of ['walk','sit','sleep','wave','up','down','idle']){
      await select.selectOption(pose);
      await waitForFitting();
      await p.waitForFunction(pose=>HomeResidents.stats().some(s=>s.slot==='closet'&&s.pose===pose),pose);
    }
    await tab('hat');
    for(const id of ['straw','berry-bonnet','moss-beret','star-cap']){
      await item(id);await waitForFitting();
      await p.screenshot({path:path.join(out,id+'.png')});
    }
    await tab('base');
    for(let i=0;i<6;i++){
      await p.locator('[data-wardrobe-base="'+i+'"]').tap();
      await waitForFitting();
      await p.screenshot({path:path.join(out,'preset-'+i+'.png')});
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual((await state(p)).garments['1'],look);
    console.log('PASS seven live poses, rotation, four hats, six body presets and no accidental writes');
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
