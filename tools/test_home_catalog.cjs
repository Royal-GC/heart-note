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
    const ready=async()=>{
      await p.locator('.wardrobe-progress').waitFor({state:'hidden'});
      await p.waitForFunction(()=>HomeResidents.stats().some(s=>s.slot==='closet'&&s.ready&&s.triangles>0));
    };
    const tap=async selector=>{await p.locator(selector).tap();await ready();};
    const tab=async name=>{await p.locator('[aria-label="全部分类"]').selectOption(name);await ready();};
    const seen=new Set(),styles=new Set();
    for(const [side,user] of [room,peer].entries()){
      await p.goto(url+'home.html');
      await p.evaluate(([token,os])=>heartHomeNative(token,os),[user.token,side?'android':'ios']);
      await p.locator('.house-opening').waitFor({state:'hidden'});
      await tap('[data-command=wardrobe]');
      const {tiles,tabs}=await p.evaluate(async()=>{
        const {tiles,atlas,splitTiles,splitAtlas,catalog}=HomeWardrobe;
        for(const [file,grid] of [['home-catalog.webp',atlas],['home-catalog-separates.webp',splitAtlas]]){
          const image=new Image();
          image.src=file;
          await image.decode();
          if(image.naturalWidth!==grid.columns*grid.cell || image.naturalHeight!==grid.rows*grid.cell)
            throw Error(file+' does not match its tile grid');
        }
        const baseTiles=tiles.filter(id=>/^(base|hair|face)-/.test(id));
        return {tiles:[...baseTiles,...Object.values(catalog).flat().map(([id])=>id)],
          tabs:Array.from(document.querySelector('[aria-label="全部分类"]').options,o=>o.value)};
      });
      assert.deepEqual(tabs,['top','bottom','hat','shoes','accessory','base','hair','face']);
      assert.equal(new Set(tiles).size,tiles.length);
      for(const name of tabs){
        await tab(name);
        assert.equal(await p.locator('[data-wardrobe-tab=wearing],[data-wardrobe-feature=default],[data-wardrobe-item=default]').count(),0);
        assert(!(await p.locator('.wardrobe-closet').innerText()).includes('随造型'));
        const samplesFor=selector=>p.locator(selector).evaluateAll((icons,{name,side})=>{
          return icons.map(icon=>{
            const button=icon.closest('button'),d=button.dataset,style=getComputedStyle(icon);
            const group=HomeWardrobe.groups[side][name]?.find(g=>g.id===d.wardrobeGroup);
            const tile=data=>name==='base'?'base-'+data.wardrobeBase:
              name==='face'||name==='hair'?name+'-'+data.wardrobeFeature:data.wardrobeItem;
            const key=group?(button.getAttribute('aria-pressed')==='true'?
              tile(document.querySelector('.wardrobe-variants [aria-pressed="true"]').dataset):group.id):tile(d);
            const {width,height}=icon.getBoundingClientRect();
            const [cols,rows]=style.backgroundSize.split(' ').map(v=>parseFloat(v)/100);
            const x=parseFloat(style.backgroundPositionX)*(cols-1)/100;
            const y=parseFloat(style.backgroundPositionY)*(rows-1)/100;
            const split=HomeWardrobe.splitTiles.includes(key);
            const {cell,columns,rows:expectedRows}=split?HomeWardrobe.splitAtlas:HomeWardrobe.atlas;
            const tileKeys=split?HomeWardrobe.splitTiles:HomeWardrobe.tiles;
            return {key,width,height,error:Math.max(Math.abs(cols-columns),Math.abs(rows-expectedRows),
              Math.abs(x-Math.round(x)),Math.abs(y-Math.round(y)))*cell,
              actual:tileKeys[Math.round(y)*cols+Math.round(x)],split,file:style.backgroundImage};
          });
        },{name,side});
        const checkSamples=samples=>{
          assert(samples.length>0,name);
          for(const sample of samples){
            assert.match(sample.file,sample.split?/home-catalog-separates\.webp/:/home-catalog\.webp/);
            assert(sample.error<.05 && sample.width>0 && Math.abs(sample.width-sample.height)<.1,JSON.stringify(sample));
            assert.equal(sample.actual,sample.key);
            seen.add(sample.key);
          }
        };
        const groupList=await p.evaluate(([side,name])=>HomeWardrobe.groups[side][name]??[],[side,name]);
        const cards=await samplesFor('.wardrobe-choices .closet-tile');
        checkSamples(cards);
        if(groupList.length){
          assert.equal(cards.length,groupList.length);
          for(const group of groupList){
            styles.add(side+':'+group.id);
            if(group.variants.length===1)continue;
            await tap('[data-wardrobe-group="'+group.id+'"]');
            const attr=name==='hair'?'data-wardrobe-feature':'data-wardrobe-item';
            const colorButtons=p.locator('.wardrobe-variants ['+attr+']');
            assert.deepEqual(await colorButtons.evaluateAll(nodes=>nodes.map(node=>node.dataset.wardrobeItem??("hair-"+node.dataset.wardrobeFeature))),
              group.variants.map(({id})=>id));
            checkSamples(await samplesFor('.wardrobe-variants .closet-tile'));
            assert(await p.locator('.wardrobe-variants').evaluate(row=>row.scrollWidth<=row.clientWidth+1),group.name);
            assert(await p.locator('.wardrobe-choices').evaluate(grid=>{
              const selected=grid.querySelector('[aria-pressed=true]').getBoundingClientRect();
              const bounds=grid.getBoundingClientRect();
              return selected.top>=bounds.top-1 && selected.bottom<=bounds.bottom+1 &&
                (grid.children.length<=8?grid.scrollHeight<=grid.clientHeight+1:
                  getComputedStyle(grid).overflowY==='auto');
            }),group.name);
            const last=group.variants.at(-1).id.replace(/^hair-/,'');
            await tap('.wardrobe-variants ['+attr+'="'+last+'"]');
            await tap('[data-wardrobe-group="'+group.id+'"]');
            assert.equal(await p.locator('[data-wardrobe-group="'+group.id+'"]').getAttribute('aria-pressed'),'true');
            assert.equal(await p.locator('.wardrobe-variants ['+attr+'="'+last+'"]').getAttribute('aria-pressed'),'true');
            checkSamples(await samplesFor('.wardrobe-choices .closet-tile'));
          }
        }
      }
      if(side)assert.deepEqual(seen,new Set(tiles));
      assert.equal(await p.locator('.wardrobe-choices [aria-pressed=true]').count(),1);
      await tab('hair');
      assert.equal(await p.locator('.wardrobe-choices button').count(),3);
      assert.equal(await p.locator('.wardrobe-variants button').count(),3);
      const selectedHair='[data-wardrobe-feature="'+(side+4)+'"]';
      await tap('[data-wardrobe-feature="'+(side+6)+'"]');
      await tap('[data-command=wardrobe-undo]');
      assert.equal(await p.locator(selectedHair).getAttribute('aria-pressed'),'true');
      const top=side?'coffeef-top':'indigo-overalls-top';
      const bottom=side?'academyf-bottom':'cocoa-cords';
      const shoeGroup=side?'caramel-boots':'cream-slippers';
      const shoe=side?'blush-steps':'sage-wellies';
      await tab('shoes');
      await tap('[data-wardrobe-group="'+shoeGroup+'"]');
      await tap('.wardrobe-variants [data-wardrobe-item="'+shoe+'"]');
      await p.setViewportSize({width:320,height:568});
      await p.waitForFunction(()=>Math.abs(document.querySelector('.heart-home-host').clientHeight-innerHeight)<2);
      const variantLayout=await p.evaluate(()=>{
        const actions=document.querySelector('.wardrobe-actions').getBoundingClientRect();
        const variants=document.querySelector('.wardrobe-variants').getBoundingClientRect();
        return {bottom:actions.bottom,variantBottom:variants.bottom,right:actions.right};
      });
      assert(variantLayout.bottom<=569&&variantLayout.variantBottom<=569&&variantLayout.right<=321,JSON.stringify(variantLayout));
      await p.setViewportSize({width:393,height:852});
      await tab('top');
      if(!side)await tap('[data-wardrobe-group="navy-sailor"]');
      await tap('[data-wardrobe-item="'+top+'"]');
      await tab('bottom');
      if(!side)await tap('[data-wardrobe-group="linen-trousers"]');
      await tap('[data-wardrobe-item="'+bottom+'"]');
      await tab('top');
      assert.equal(await p.locator('[data-wardrobe-item="'+top+'"]').getAttribute('aria-pressed'),'true');
      await tap('[data-command=wardrobe-duo]');
      await tab('hat');
      await tap('[data-command=wardrobe-detail]');
      const camera=()=>p.locator('.wardrobe-preview canvas').evaluate(c=>[c.dataset.scale,c.dataset.focus]);
      // The native tab strip and the status area leave less room than a
      // full-screen browser. Check the painted silhouettes against both bars.
      for(const [width,height,inset=0] of [[393,763],[393,763,59],[402,781,62],[393,852],[320,568],[320,920]]){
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
        await tab('bottom');
        assert.deepEqual(await camera(),hatView,'paired outfits moved when switching from hats to shoes');
        await tab('hat');
      }
      await tab('base');
      assert.equal(await p.locator('.wardrobe-preview.is-detail').count(),0);
      await p.setViewportSize({width:360,height:640});
      await tab('top');
      const grid=p.locator('.wardrobe-choices');
      assert(await grid.evaluate(g=>g.scrollHeight>=g.clientHeight),'all tops are accessible');
      await p.evaluate(()=>document.documentElement.style.fontSize='24px');
      assert(await grid.locator('.closet-tile').evaluateAll(icons=>icons.every(icon=>{
        const {width,height}=icon.getBoundingClientRect();
        return width>=24&&Math.abs(width-height)<.1;
      })),'wrapped names must not stretch their thumbnails');
      await p.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
      await p.setViewportSize({width:393,height:852});
      await p.locator('[data-command=wardrobe-save]').tap();
      await p.locator('.wardrobe-closet').waitFor({state:'hidden'});
      const getHome=async member=>(await (await context.request.get(url+'api/home?scene=3&wardrobe=separates',
        {headers:{Authorization:'Bearer '+member.token}})).json());
      const own=await getHome(user), other=await getHome(side?room:peer);
      assert.equal(own.features[own.role].hair,side+4);
      assert.equal(own.garments[own.role].top,top);
      assert.equal(own.garments[own.role].bottom,bottom);
      assert.equal(own.garments[own.role].shoes,shoe);
      assert.deepEqual(other.garments[own.role],own.garments[own.role]);
      assert.equal(Object.hasOwn(own,'lookbook'),false);
      await p.reload();
      await p.evaluate(([token,os])=>heartHomeNative(token,os),[user.token,side?'android':'ios']);
      await p.locator('.house-opening').waitFor({state:'hidden'});
      await tap('[data-command=wardrobe]');
      assert.equal(await p.locator('[data-wardrobe-item="'+top+'"]').getAttribute('aria-pressed'),'true');
      await tab('bottom');
      assert.equal(await p.locator('[data-wardrobe-item="'+bottom+'"]').getAttribute('aria-pressed'),'true');
      await tab('hair');
      assert.equal(await p.locator(selectedHair).getAttribute('aria-pressed'),'true');
      await tab('shoes');
      assert.equal(await p.locator('[data-wardrobe-group="'+shoeGroup+'"]').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('.wardrobe-variants [data-wardrobe-item="'+shoe+'"]').getAttribute('aria-pressed'),'true');
    }
    assert.deepEqual(errors,[]);
    assert.equal(styles.size,54);
    console.log('PASS '+styles.size+' styles, all '+seen.size+' garment and feature thumbnails, color selection, persistence, both owners and portrait sizing');
  }finally{await browser.close();}
}
check().catch(error=>{console.error(error);process.exitCode=1;});
