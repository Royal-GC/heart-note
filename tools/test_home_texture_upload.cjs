// Use the disposable play_home.py service. Compare the same GLB and decal
// pixels through the browser and the iPhone-style in-memory model bridge.
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const base = 'http://127.0.0.1:' + Number(process.argv[2] || 8318) + '/heart-note/';

async function render(browser,bridge) {
  const p = await browser.newPage({viewport:{width:393,height:852},reducedMotion:'reduce'});
  const errors = [];
  p.on('pageerror',e=>errors.push(e.message));
  try {
    await p.goto(base+'home.html');
    const result = await p.evaluate(async bridge=>{
      if (bridge) {
        window.heartHomeModelAsset = async name=>{
          const response = await fetch('home-'+name+'.glb');
          if (!response.ok) throw Error(name);
          const bytes = new Uint8Array(await response.arrayBuffer());
          let data = '';
          for(let offset=0;offset<bytes.length;offset+=16384)
            data += String.fromCharCode(...bytes.subarray(offset,offset+16384));
          return btoa(data);
        };
      }
      const counters = {canvas:0, model:0, decal:0};
      const gl = WebGL2RenderingContext.prototype;
      const upload = gl.texSubImage2D;
      gl.texSubImage2D = function(...args) {
        const pixels = args.at(-1);
        if(pixels instanceof HTMLCanvasElement)counters.canvas++;
        if(pixels instanceof Uint8Array && args[4]===args[5] && args[5]>=640)counters.model++;
        if(pixels instanceof Uint8Array && args[5]===512)counters.decal++;
        return upload.apply(this,args);
      };
      const engine = await HomeWardrobe.load();
      const canvas = document.createElement('canvas');
      canvas.width = 360;canvas.height = 450;
      const c = canvas.getContext('2d',{willReadFrequently:true});
      const samples = [];
      const samplesBySide=[
        [[null,null],['cable-cardigan','linen-trousers'],['pine-varsity','cocoa-cords'],['honey-hoodie','ice-jeans'],
          ['indigo-overalls-top','indigo-overalls-bottom'],['navy-sailor','cocoa-cords'],['mist-jacket','denim-shorts'],
          ['night-varsity','linen-trousers'],['apricot-knit','ice-jeans'],['c09-top','ck03-bottom']],
        [[null,null],['lilac-cable','plum-pleats'],['sage-varsity','check-skirt'],['peach-hoodie','sea-pleats'],
          ['daisy-dress-top','sky-dress-bottom'],['tartan-dress-top','berry-dress-bottom'],['sky-dress-top','sea-pleats'],
          ['harborf-top','petal-pants'],['coffeef-top','academyf-bottom'],['x06-top','xk10-bottom']]
      ];
      for(const side of [0,1])for(const [index,[top,bottom]] of samplesBySide[side].entries()) {
        const garments=HomeWardrobe.defaults();
        if(top!==null)Object.assign(garments,{top,bottom});
        const look={avatar:side,garments,features:{hair:null,face:index===2?side+4:index===0?side+2:null}};
        await engine.ensure('test',look);
        c.clearRect(0,0,360,450);
        if(!engine.paint(c,'test',180,420,385,{detail:true,pose:'idle',yaw:.15}))throw Error('resident not painted');
        const pixels = c.getImageData(0,0,360,450).data;
        let black=0, painted=0;
        const blocks=[];
        for(let y=0;y<450;y+=10) for(let x=0;x<360;x+=10) {
          let luminance=0;
          for(let j=0;j<10;j++)for(let i=0;i<10;i++){
            const k=4*((y+j)*360+x+i);
            if(pixels[k+3]<128)continue;
            painted++;
            if(Math.max(pixels[k],pixels[k+1],pixels[k+2])<12)black++;
            luminance+=(pixels[k]+pixels[k+1]+pixels[k+2])/3;
          }
          blocks.push(Math.round(luminance/100));
        }
        samples.push({index,side,black,painted,blocks});
      }
      engine.drop('test');
      return {counters,samples};
    },bridge);
    assert.deepEqual(errors,[]);
    return result;
  } finally { await p.close(); }
}

(async()=>{
  const browser = await chromium.launch({channel:'chromium',headless:true});
  try {
    const normal=await render(browser,false),native=await render(browser,true);
    assert.equal(native.counters.canvas,0,'iPhone maps and face decals must use pixel buffers');
    assert(native.counters.model>=8&&native.counters.decal>=8,JSON.stringify(native.counters));
    assert(normal.counters.canvas>0);
    let worst=0;
    for(const [i,r] of native.samples.entries()){
      const ref=normal.samples[i];
      assert(r.painted>18000&&r.black<r.painted*.01,JSON.stringify([r.side,r.index,r.painted,r.black]));
      const diff=Math.max(...r.blocks.map((v,j)=>Math.abs(v-ref.blocks[j])));
      worst=Math.max(worst,diff);
      assert(diff<15,JSON.stringify({side:r.side,index:r.index,diff}));
    }
    console.log('PASS twenty full-colour renders with both texture upload paths',native.counters,'max block delta',worst);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
