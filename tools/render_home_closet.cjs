// Render the catalog directly from the in-game meshes and materials.
// Usage: node tools/render_home_closet.cjs 18328 output/playwright/closet [--mode=tiles,split] [--publish]
const {chromium}=require('playwright-core');
const fs=require('node:fs/promises'),path=require('node:path');
const url='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const dest=process.argv[3]||'output/playwright/closet';
const publish=process.argv.includes('--publish');
const mode=process.argv.find(arg=>arg.startsWith('--mode='))?.split('=')[1]||'tiles,split';
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    await fs.mkdir(dest,{recursive:true});
    const page=await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'});
    const problems=[];
    page.on('pageerror',e=>problems.push(e.message));
    page.on('console',m=>{if(m.type()==='error'&&/shader|webgl|three\.|uncaught/i.test(m.text()))problems.push(m.text());});
    await page.goto(url);
    await page.evaluate(async()=>{await window.HomeWardrobe.load();});
    async function render(kind){
      if(!['tiles','split'].includes(kind))throw Error('Unknown catalog sheet '+kind);
      const encoded=await page.evaluate(async kind=>{
        const w=HomeWardrobe,engine=HomeResidents;
        const tiles=kind==='split'?w.splitTiles:w.tiles;
        const {columns,rows,cell}=kind==='split'?w.splitAtlas:w.atlas;
        const gallery=document.createElement('canvas'),context=gallery.getContext('2d');
        const width=cell,height=cell;
        gallery.width=width*columns;gallery.height=height*rows;
        const neutral=(a=0)=>({avatar:a,features:w.features(),garments:{...w.defaults(),hat:null,accessory:null}});
        async function draw(index,look,zoom=1,offset=.5,yaw=.16,pose='idle',phase=1){
          await engine.ensure('catalog',look);
          const left=(index%columns)*width,top=Math.floor(index/columns)*height;
          context.save();
          context.beginPath();context.rect(left,top,width,height);context.clip();
          const h=height*(look.garments.hat==='snow-knit'?.86:.89)*zoom;
          const y=top+height*.5+h*offset;
          if(!engine.paint(context,'catalog',left+width*.5,y,h,{detail:true,pose,phase,yaw}))throw Error('unpainted '+index);
          context.restore();
        }
        async function part(n,look,slot){
          // Fit by the visible alpha bounds, rather than clipping the wearer.
          const sheet=document.createElement('canvas');sheet.width=sheet.height=960;
          const ctx=sheet.getContext('2d',{willReadFrequently:true});
          await engine.ensure('catalog',{...look,isolate:slot});
          const yaw=slot==='shoes'?.68:slot==='accessory'?-.32:.17;
          if(!engine.paint(ctx,'catalog',480,865,765,{detail:true,pose:'idle',yaw}))throw Error('missing '+slot);
          const pixels=ctx.getImageData(0,0,960,960).data;
          let top=960,bottom=-1,left=960,right=-1;
          for(let i=3;i<pixels.length;i+=4){
            if(pixels[i]<20)continue;
            const j=i>>>2,x=j%960,y=Math.floor(j/960);
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
          }
          if(right<left||bottom<top)throw Error('empty catalog tile '+tiles[n]);
          const sw=right-left+1,sh=bottom-top+1;
          const scale=(slot==='accessory'?117:134)/Math.max(sw,sh);
          const originX=(n%columns+.5)*width,originY=(Math.floor(n/columns)+.5)*height;
          context.drawImage(sheet,left,top,sw,sh,originX-sw*scale*.5,originY-sh*scale*.5,sw*scale,sh*scale);
        }
        for(let n=0;n<tiles.length;n++){
            const key=tiles[n];
            if(!key)continue;
            const [type,count]=key.split('-');
            if(['base','hair','face'].includes(type)){
              const look=neutral(type==='base'?+count:+count%2);
              if(type==='base')look.garments=w.defaults();
              else look.features[type]=+count;
              if(type==='hair'&&+count>=6){
                const yaw=({7:.78,9:.40})[count]??.52;
                await draw(n,look,+count%2?1.47:1.95,+count%2?.665:.756,yaw);
              }else await draw(n,look,type==='base'?1.03:2.17,type==='base'?.5:.78);
            }else{
              const slot=Object.keys(w.catalog).find(k=>w.catalog[k].some(([id])=>id===key));
              if(!slot)continue; // Retired cards keep their original atlas position.
              const look=neutral(w.sideOf(key));
              look.garments.top=look.garments.bottom=null;
              if(slot==='accessory')look.garments.bottom='linen-trousers';
              if(slot==='bottom'||slot==='shoes')look.garments.top='mist-jacket';
              look.garments[slot]=key;
              await part(n,look,slot);
            }
        }
        engine.drop('catalog');
        return gallery.toDataURL('image/webp',.93).split(',')[1];
      },kind);
      if(problems.length)throw Error(problems.slice(0,3).join('\n'));
      const file=kind==='split'?'home-catalog-separates.webp':'home-catalog.webp';
      await fs.writeFile(path.join(dest,file),Buffer.from(encoded,'base64'));
      console.log('Rendered',file);
      if(publish)await fs.copyFile(path.join(dest,file),path.join(__dirname,'../server/web',file));
    }
    for(const kind of mode.split(','))await render(kind);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
