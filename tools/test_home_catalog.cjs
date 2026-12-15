// Run against the disposable tools/play_home.py server only. No production users.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const url='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';

async function check(){
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const context=await browser.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    const room=await (await context.request.post(url+'api/rooms',{data:{}})).json();
    const peer=await (await context.request.post(url+'api/join',{data:{invite:room.invite}})).json();
    const p=await context.newPage();
    const cdp=await context.newCDPSession(p);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    const ready=async()=>p.locator('.wardrobe-progress').waitFor({state:'hidden'});
    const tap=async selector=>{await p.locator(selector).tap();await ready();};
    const tab=async name=>{await p.locator('[aria-label="全部分类"]').selectOption(name);await ready();};
    const seen=new Set();
    for(const [side,user] of [room,peer].entries()){
      await p.goto(url+'home.html');
      await p.evaluate(([token,os])=>heartHomeNative(token,os),[user.token,side?'android':'ios']);
      await p.locator('.house-opening').waitFor({state:'hidden'});
      await tap('[data-command=wardrobe]');
      const {tiles,tabs}=await p.evaluate(async()=>{
        const {tiles,atlas}=HomeWardrobe;
        const image=new Image();
        image.src='home-catalog.webp';
        await image.decode();
        if(image.naturalWidth!==atlas.columns*atlas.cell || image.naturalHeight!==atlas.rows*atlas.cell)
          throw Error('The bundled wardrobe sheet does not match the current catalog');
        return {tiles,tabs:Array.from(document.querySelector('[aria-label="全部分类"]').options,o=>o.value)};
      });
      assert.equal(new Set(tiles).size,tiles.length);
      for(const name of tabs){
        if(name==='saved'||name==='wearing')continue;
        await tab(name);
        const samples=await p.locator('.wardrobe-choices .closet-tile').evaluateAll((icons,{name,side})=>{
          return icons.map(icon=>{
            const d=icon.closest('button').dataset,style=getComputedStyle(icon);
            const key=name==='sets'?'set-'+d.wardrobeSet+'-'+side:name==='base'?'base-'+d.wardrobeBase:
              name==='face'||name==='hair'?name+'-'+d.wardrobeFeature:d.wardrobeItem;
            const {width,height}=icon.getBoundingClientRect();
            const [cols,rows]=style.backgroundSize.split(' ').map(v=>parseFloat(v)/100);
            const x=parseFloat(style.backgroundPositionX)*(cols-1)/100;
            const y=parseFloat(style.backgroundPositionY)*(rows-1)/100;
            const {cell,columns,rows:expectedRows}=HomeWardrobe.atlas;
            return {key,width,height,error:Math.max(Math.abs(cols-columns),Math.abs(rows-expectedRows),
              Math.abs(x-Math.round(x)),Math.abs(y-Math.round(y)))*cell,
              actual:HomeWardrobe.tiles[Math.round(y)*cols+Math.round(x)],file:style.backgroundImage};
          });
        },{name,side});
        assert(samples.length>0,name);
        for(const sample of samples){
          assert.match(sample.file,/home-catalog\.webp/);
          assert(sample.error<.05 && sample.width>0 && Math.abs(sample.width-sample.height)<.1,JSON.stringify(sample));
          assert.equal(sample.actual,sample.key);
          seen.add(sample.key);
        }
      }
      if(side)assert.deepEqual(seen,new Set(tiles));
      await tab('sets');
      await tap('[data-wardrobe-set="5"]');
      await tap('[data-command=wardrobe-duo]');
      await tab('wearing');
      await tap('[data-wardrobe-jump=hat]');
      const camera=()=>p.locator('.wardrobe-preview canvas').evaluate(c=>[c.dataset.scale,c.dataset.focus]);
      // The native tab strip and the status area leave less room than a
      // full-screen browser. Check the painted silhouettes against both bars.
      for(const [width,height,inset=0] of [[393,763],[393,763,59],[402,781,62],[393,852],[320,568],[320,920],[568,320],[667,375],[844,390],[1024,768]]){
        await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:inset}});
        await p.setViewportSize({width,height});
        await p.waitForFunction(()=>{
          const c=document.querySelector('.wardrobe-preview canvas');
          return Math.abs(c.width/c.height-c.clientWidth/c.clientHeight)<.02;
        });
        const layout=await p.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const c=document.querySelector('.wardrobe-preview canvas');
          const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          let left=c.width,right=-1,top=c.height,bottom=-1;
          for(let k=3;k<data.length;k+=4){
            if(data[k]<128)continue;
            const x=(k>>>2)%c.width,y=Math.floor((k>>>2)/c.width);
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          }
          const actions=rect('.wardrobe-actions'),head=rect('.wardrobe-preview .house-panel-head');
          const square=Array.from(document.querySelectorAll('.closet-tile'),icon=>icon.getBoundingClientRect())
            .every(r=>r.width>0&&Math.abs(r.width-r.height)<.1);
          return {bottom:actions.bottom,right:actions.right,margin:Math.min(left,c.width-1-right),
            above:top*c.clientHeight/c.height+c.getBoundingClientRect().top-head.bottom,
            below:rect('.wardrobe-playback').top-c.getBoundingClientRect().top-(bottom+1)*c.clientHeight/c.height,
            painted:right>left,square};
        });
        assert(layout.painted&&layout.margin>0&&layout.above>0&&layout.below>0,JSON.stringify({width,height,inset,layout}));
        assert(layout.square,'non-square thumbnail after resize to '+width+'x'+height);
        assert(layout.bottom<=height+1&&layout.right<=width+1,JSON.stringify({width,layout}));
        const hatView=await camera();
        await tab('shoes');
        assert.deepEqual(await camera(),hatView,'paired outfits moved when switching from hats to shoes');
        await tab('hat');
      }
      await tab('sets');
      assert.equal(await p.locator('.wardrobe-preview.is-detail').count(),0);
      await p.setViewportSize({width:360,height:640});
      await tab('top');
      const grid=p.locator('.wardrobe-choices');
      assert(await grid.evaluate(g=>g.scrollHeight<=g.clientHeight+1),'all top choices should fit in two complete rows');
      await p.evaluate(()=>document.documentElement.style.fontSize='24px');
      assert(await grid.locator('.closet-tile').evaluateAll(icons=>icons.every(icon=>{
        const {width,height}=icon.getBoundingClientRect();
        return width>=24&&Math.abs(width-height)<.1;
      })),'wrapped names must not stretch their thumbnails');
      await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
      await p.setViewportSize({width:393,height:852});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS all '+seen.size+' catalog entries, both owners, wide-brim close-ups, rotation and return to full length');
  }finally{await browser.close();}
}
check().catch(error=>{console.error(error);process.exitCode=1;});
