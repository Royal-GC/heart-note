'use strict';
// Use the shipping renderer directly, including its visibility culling, lighting
// and foreground. No camera interpolation or actor can conceal a bad frame.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';

(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:393,height:852}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'home.html');
    const result=await page.evaluate(async()=>{
      const s=HeartScenes;
      const art=Object.fromEntries(await Promise.all(Object.values(s.artNames).map(async name=>{
        const img=new Image();img.src='home-'+name+'.webp';await img.decode();
        return [name,img];
      })));
      const canvas=document.createElement('canvas');
      canvas.width=300;canvas.height=600;
      const c=canvas.getContext('2d',{willReadFrequently:true});
      const draw=c.drawImage.bind(c);
      let calls=[],frames=0;
      c.drawImage=(img,...args)=>{calls.push(img);draw(img,...args);};
      for(const [gate,center] of [['balcony-kitchen',502],['kitchen-living',1140]]){
        c.setTransform(2,0,0,2,150-center*2,-858);
        const finishes=['oak','cream','sage'];
        for(const mode of ['morning','afternoon','sunset','night']){
          const house=art[s.artNames[s.baseLight(mode)]],closed=new Set();
          for(const finish of finishes){
            const model={fixtures:{[gate]:finish}};
            function render(amount){
              calls=[];
              s.backdrop(c,house);s.sunlight(c,mode);
              s.fixtures(c,model,[{gate,open:amount}],house);s.light(c,mode,0);
              if(calls.some(img=>img!==house))throw Error('Foreign painting at '+gate);
              if(calls.length!==(amount>0?3:1))throw Error('Unexpected door layers at '+amount);
              const pixels=c.getImageData(110,225,80,40).data;
              let hash=0;
              for(const x of pixels)hash=Math.imul(31,hash)+x|0;
              frames++;return hash;
            }
            const trace=Array.from({length:41},(_,i)=>render(i/40));
            closed.add(trace[0]);
            if(new Set(trace).size<39)throw Error('Stationary hinge '+gate);
            for(let i=39;i>=0;i--)if(render(i/40)!==trace[i])throw Error('Asymmetric door '+gate+' '+i);
          }
          if(closed.size!==3)throw Error('Missing finish '+gate);
        }
      }
      return frames;
    });
    assert.deepEqual(errors,[]);
    console.log('PASS',result,'kitchen door frames with one source painting, reversible opening and three finishes');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
