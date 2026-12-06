// Desktop Chromium comparison on the same host; hardware baseline belongs in native device QA.
const { chromium }=require('playwright');
const fs=require('node:fs/promises');
async function measure(browser, port, includeRooms) {
  const base='http://127.0.0.1:'+port+'/heart-note/';
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  try{
    const pair=await (await context.request.post(base+'api/rooms',{data:{}})).json();
    await context.request.post(base+'api/join',{data:{invite:pair.invite}});
    const page=await context.newPage();
    await page.addInitScript(token=>document.addEventListener('DOMContentLoaded',()=>window.heartHomeNative(token,'android')) ,pair.token);
    await page.goto(base+'home.html',{waitUntil:'domcontentloaded'});
    await page.locator('.house-opening').waitFor({state:'hidden'});
    const cold=await page.evaluate(()=>{
      const assets=performance.getEntriesByType('resource').filter(e=>/\/home[^/?]*\.(webp|js|css)(?:\?|$)/.test(e.name));
      return {interactiveMs:Math.round(performance.now()),webp:assets.filter(e=>e.name.includes('.webp')).length,
        assetBytes:assets.reduce((n,e)=>n+e.encodedBodySize,0),assets:assets.map(e=>e.name.split('/').pop())};
    });
    const canvas=page.locator('.house-stage canvas'), rect=await canvas.boundingBox();
    const cdp=await context.newCDPSession(page);
    const dispatch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
    async function begin(){await page.evaluate(()=>{
      window.frameGaps=[];let last=performance.now();
      const frame=now=>{if(now>last)window.frameGaps.push(now-last);last=now;window.frameId=requestAnimationFrame(frame);};
      window.frameId=requestAnimationFrame(frame);
    });}
    async function end(){return page.evaluate(()=>{
      cancelAnimationFrame(window.frameId);const gaps=window.frameGaps.sort((a,b)=>a-b);
      return {frames:gaps.length,p95ms:Number(gaps[Math.ceil(gaps.length*.95)-1]?.toFixed(1))};
    });}
    await begin();
    const point={x:rect.x+rect.width*.48,y:rect.y+rect.height*.55};
    await dispatch('touchStart',[point]);const start=Date.now();let i=0;
    while(Date.now()-start<15000){
      await dispatch('touchMove',[{x:point.x+65*Math.sin(++i*.09),y:point.y+12*Math.sin(i*.06)}]);
      await page.waitForTimeout(28);
    }
    await dispatch('touchEnd',[]);const drag=await end();
    await begin();
    for(const place of ['kitchen','balcony','kitchen','living','bedroom']){
      await page.locator('[data-room='+place+']').tap();
      await page.waitForFunction(()=>!document.querySelector('.is-travelling'));
    }
    const passages=await end();
    const result={browser:browser.version(),host:process.platform,viewport:'390x844, DPR 2',cold,drag,passages};
    if(includeRooms){
      const rooms={};
      const labels={bedroom:'卧室',terrace:'阳台',living:'客厅',kitchen:'厨房',balcony:'后花园'};
      for(const [id,label] of Object.entries(labels)){
        if((await page.locator('.house-room-name h2').textContent())!==label)
          await page.locator('[data-room='+id+']').tap();
        await page.waitForFunction(({id,label})=>document.querySelector('.house-room-name h2')?.textContent===label &&
          !document.querySelector('.is-travelling') && !!window.HeartScenes?.plates[id],{id,label});
        await begin();
        await dispatch('touchStart',[point]);
        const started=Date.now();let step=0;
        while(Date.now()-started<5000){
          await dispatch('touchMove',[{x:point.x+65*Math.sin(++step*.09),y:point.y+12*Math.sin(step*.06)}]);
          await page.waitForTimeout(28);
        }
        await dispatch('touchEnd',[]);
        rooms[id]=await end();
      }
      result.roomPan={durationMs:5000,rooms};
    }
    return result;
  }finally{await context.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  try{const data=await measure(browser,Number(process.argv[2]||8318),process.argv.includes('--rooms'));
    console.log(JSON.stringify(data));if(process.argv[3])await fs.writeFile(process.argv[3],JSON.stringify(data,null,2)+'\n');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
