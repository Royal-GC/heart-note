/* Start tools/play_home.py, then pass its loopback port and an optional evidence directory. */
const {chromium}=require('playwright-core');
const {mkdir}=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  const base='http://127.0.0.1:'+Number(process.argv[2]||18321)+'/heart-note/';
  const dest=process.argv[3] || path.join(__dirname,'../docs/home-evidence');
  await mkdir(dest,{recursive:true});
  try {
    const context=await browser.newContext({viewport:{width:360,height:640},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(14000);
    const cdp=await context.newCDPSession(page);
    // Browser-level environment changes also affect CSS env(safe-area-inset-*).
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:27,bottom:30,left:8,right:12}});
    await cdp.send('Page.setFontSizes',{fontSizes:{standard:24}});
    const pair=await (await context.request.post(base+'api/rooms',{data:{}})).json();
    await context.request.post(base+'api/join',{data:{invite:pair.invite}});
    await page.goto(base+'home.html');
    await page.evaluate(token=>window.heartHomeNative(token,'android'),pair.token);
    await page.locator('.house-opening').waitFor({state:'hidden'});
    const menu=page.locator('.house-rooms');
    const bounds=await menu.boundingBox();
    assert(bounds.y+bounds.height<=611,'bottom inset');
    assert((await page.locator('.house-room-name').boundingBox()).y>=27,'top inset');
    assert((await page.locator('.house-room-name h2').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)))>=25,'browser font preference');
    const checkTargets=async(label)=>{
      const result=await page.evaluate(()=>{
        const bad=[];
        for(const b of document.querySelectorAll('.little-house button')){
          if(!b.offsetWidth || !b.offsetHeight)continue;
          if(b.offsetHeight<44 || b.offsetWidth<44)bad.push([b.innerText,b.offsetWidth,b.offsetHeight]);
        }
        return {bad,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.deepEqual(result,{bad:[],overflow:false},label);
    };
    await page.locator('.little-house.is-room').waitFor();
    await checkTargets('large-type initial living room');
    await page.locator('[data-command=wardrobe]').tap();
    await checkTargets('large-type wardrobe');
    await page.locator('[data-command=close]:visible').tap();
    await page.locator('[data-room=living]').tap();
    assert.equal(await page.locator('[data-command=notes],.house-drawer textarea,[data-unread]').count(),0);
    await checkTargets('large-type living room');
    await page.setViewportSize({width:360,height:465});
    await page.locator('[data-command=decorate]').tap();
    await checkTargets('short-screen editor');
    for(const cmd of ['close','save']){
      const target=page.locator('[data-command='+cmd+']:visible').first();
      await target.scrollIntoViewIfNeeded();const r=await target.boundingBox();
      assert(r.y>=27 && r.y+r.height<=435,cmd+' clears short-screen insets');
    }
    await page.screenshot({path:path.join(dest,'mobile-short-editor.png')});
    console.log('360x640, 24px browser text, safe-area 27/12/30/8, no paper UI and 360x465 editor passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
