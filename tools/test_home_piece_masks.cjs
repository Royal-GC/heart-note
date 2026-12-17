// Compare the bundled file-origin hit test with the old canvas algorithm, cell by cell.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function run() {
  const web = path.join(__dirname, '../server/web');
  const image = await fs.readFile(path.join(web, 'home-props.webp'));
  const browser = await chromium.launch({channel:process.platform === 'darwin' ? 'chrome' : 'chromium', headless:true});
  try {
    const reference = await browser.newPage({viewport:{width:393,height:852}});
    const masks = await reference.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 160; canvas.height = image.height/8;
      const ctx = canvas.getContext('2d', {willReadFrequently:true});
      ctx.drawImage(image, 0, 0, 160, canvas.height);
      return Array.from({length:canvas.height/10}, (_, index) => {
        const pixels = ctx.getImageData((index%4)*40, Math.floor(index/4)*40, 40, 40).data;
        const result = new Uint8Array(1600);
        for (let y=0; y<40; y++) for (let x=0; x<40; x++) {
          if (pixels[(40*y+x)*4+3] < 65) continue;
          for (let i=Math.max(0,y-1); i<=Math.min(39,y+1); i++)
            for (let j=Math.max(0,x-1); j<=Math.min(39,x+1); j++) result[i*40+j]=1;
        }
        return Array.from(result);
      });
    },'data:image/webp;base64,'+image.toString('base64'));
    const game = await browser.newPage({viewport:{width:393,height:852}});
    await game.addInitScript(() => {
      window.pixelReads=0;
      CanvasRenderingContext2D.prototype.getImageData = () => {
        window.pixelReads++;
        throw new DOMException('Local file pixels unavailable', 'SecurityError');
      };
    });
    await game.goto(pathToFileURL(path.join(web,'home.html')).href);
    const checked = await game.evaluate(masks => {
      const {hitPiece}=window.HeartFloor;
      const catalog=window.HeartGeometry.pieces;
      const ids=Object.keys(catalog).sort((a,b)=>catalog[a].tile-catalog[b].tile);
      const stats={};
      for(const [i,id] of ids.entries()){
        const bits=masks[i];
        if(!bits.some(Boolean) || ![0,39,1560,1599].some(index=>bits[index]===0))
          throw Error(id+' fixture lacks a painted cell or a transparent corner');
        for(const [w,h] of [[40,40],[23.5,23.5],[121.5,97.25]])for(const flipped of [false,true]){
          for(let y=0;y<40;y++)for(let x=0;x<40;x++){
            const expected=!!bits[y*40+(flipped?39-x:x)];
            if(hitPiece(id,(x+.5)*w/40,(y+.5)*h/40,w,h,flipped)!==expected)
              throw Error(id+' mismatch at '+[x,y,w,h,flipped].join(','));
          }
          if(hitPiece(id,w,h/2,w,h,flipped) || hitPiece(id,-.01,0,w,h,flipped))throw Error(id+' outside bounds');
        }
        stats[id]=bits.reduce((n,b)=>n+b,0);
      }
      if(!hitPiece('missing-prop',.1,.1,40,40,false))throw Error('legacy rectangle fallback');
      if(location.protocol!=='file:' || window.pixelReads)throw Error('file-origin readback');
      return stats;
    },masks);
    // A previous bundle contains the geometry but no embedded silhouettes.
    await reference.evaluate(()=>{window.HeartGeometry={pieces:{}};});
    await reference.addScriptTag({content:await fs.readFile(path.join(web,'home-path.js'),'utf8')});
    assert.equal(await reference.evaluate(()=>window.HeartFloor.hitPiece('bed',1,1,40,40,false)),true);
    assert.equal(Object.keys(checked).length,22);
    console.log('PASS file-origin 22 props, 211200 cell / scale / flip comparisons, transparent corners, absent masks, no canvas pixel reads');
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
