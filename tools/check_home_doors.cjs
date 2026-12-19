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
      const files=[...Object.values(HeartScenes.artNames),'garden-view','living-view','leaves','portals'];
      const art=Object.fromEntries(await Promise.all(files.map(async name=>{
        const image=new Image();
        image.src='home-'+name+'.webp';
        await image.decode();
        return [name,image];
      })));
      const views={garden:art['garden-view'],living:art['living-view'],portals:art.portals};
      const canvas=document.createElement('canvas'),scale=3;
      canvas.width=196*scale;canvas.height=285*scale;
      const c=canvas.getContext('2d',{willReadFrequently:true});
      const nativeDraw=CanvasRenderingContext2D.prototype.drawImage;
      const nativeFill=c.fill;
      let label,view,house,slab,portal,edge,edgeOn,frames=0,doorGlow=0;
      const radial=c.createRadialGradient;
      c.createRadialGradient=function(...args){
        // Light leaking through the garden gate should only appear after sunset.
        const t=this.getTransform();
        if(args[5]===67 && Math.abs(t.e-(609-528)*scale)<.01 && Math.abs(t.f-(682-444)*scale)<.01)
          doorGlow+=this.globalAlpha;
        return radial.apply(this,args);
      };
      c.fill=function(...args){
        // At step 23 the green leaf projects to less than 0.001 world
        // pixels. Only the thickness of the door is visible at this angle.
        if(edgeOn&&!args.length&&this.fillStyle instanceof CanvasGradient){
          const x=(607.5-528)*scale;
          if([526,591,683].every(y=>this.isPointInPath(x,(y-444)*scale)))edge=true;
        }
        return nativeFill.apply(this,args);
      };
      const sources=new Set();
      function check(ok,why){if(!ok)throw new Error(label+' '+why)}
      CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
        if(image===art.leaves&&args[0]>=1258){
          const [x,y,w,h,,,dw,dh]=args;
          check([1258,1640].includes(x)&&w===382&&dw===382&&
            (y===16&&h===365&&dh===400||y===381&&h===854&&dh===600),'terrace panel source');
          return nativeDraw.call(this,image,...args);
        }
        if(image===art.leaves){
          const [x,y,w,h,,,dw,dh]=args;
          check(y===26&&w===510&&h===1198&&dw===w&&dh===h,'leaf texture resampled before projection');
          sources.add(x);
        }
        if(this===c){
          const m=this.getTransform();
          if(image===views.portals)return nativeDraw.call(this,image,...args);
          if(image===house)check(args.length===4&&args[2]===HeartScenes.width,'magnified a patch from the house');
          else if(image===view){
            const [x,y,w,h,,,dw,dh]=args;
            check(x>=0&&x+w<=image.width&&y>=0&&y+h<=image.height,'view outside atlas');
            check(w>=dw*scale&&h>=dh*scale,'low-res opening');
            portal=true;
          }else if(image instanceof HTMLCanvasElement){
            const [,,width,height]=args;
            check(image.height===1198&&image.height>=height*m.d,'lost vertical detail');
            check(image.width>=width*Math.abs(m.a),'upscaled a narrow leaf');
            check(!this.filter||this.filter==='none','blur filter on leaf');
            slab=true;
          }else throw new Error(label+' unexpected material');
        }
        return nativeDraw.call(this,image,...args);
      };
      const summary=[];
      try{
        for(const [gate,x,hinge,side] of [['balcony-kitchen',528,610.1,1],['kitchen-living',838,959.1,-1]]){
          view=side===1?views.garden:views.living;
          const a=.92,d=.83,e=side===1?-37:230,f=62;
          c.setTransform(scale/a,0,0,scale/d,-(x+e/a)*scale,-(444+f/d)*scale);
          c.imageSmoothingQuality='high';
          for(const mode of ['morning','afternoon','sunset','night']){
            house=art[HeartScenes.artNames[HeartScenes.baseLight(mode)]];
            const model={fixtures:{}},trace=[];
            const draw=(i,warm=false)=>{
              label=gate+' '+mode+' '+i;
              const crossing=[{gate,open:i/60}];
              slab=portal=edge=false;
              edgeOn=side===1&&i===23;
              c.drawImage(house,0,0,HeartScenes.width,HeartScenes.height);
              HeartScenes.sunlight(c,mode);
              doorGlow=0;
              HeartScenes.fixtures(c,model,crossing,house,views,mode,art.leaves);
              if(side===1 && i===60){
                const evening=mode==='sunset'||mode==='night';
                check(evening ? doorGlow>.95 : doorGlow===0,'unexpected evening reflection: '+doorGlow);
              }
              HeartScenes.foreground(c,house,crossing,model,art.portals,{night:Number(mode==='night'),sunset:Number(mode==='sunset')});
              HeartScenes.light(c,mode,1);
              check(edgeOn?edge:slab,'missing leaf face or thickness');
              check(portal,'missing view');
              if(!warm)frames++;
              // Sample an interior band across the frame. The same angle must
              // be reproducible from either direction, without cumulative blur.
              const pixels=c.getImageData(0,310,canvas.width,8).data;
              let hash=1;
              for(const value of pixels)hash=Math.imul(31,hash)+value|0;
              return {hash,pixels};
            };
            // Prime canvas texture uploads before comparing round-trip pixels.
            // This first draw goes through all the resolution checks too.
            draw(0,true);
            for(let i=0;i<=60;i++)trace.push(draw(i));
            check(new Set(trace.map(p=>p.hash)).size>=59,'frozen door');
            // Measure high-contrast detail well inside the fully open leaf.
            const left=(hinge-x+(side>0?7:-79))*scale;
            const p=c.getImageData(left,57*scale,72*scale,165*scale);
            let edges=0;
            for(let j=0;j<p.data.length-4;j+=4){
              if(Math.abs(p.data[j+1]-p.data[j+5])>20)edges++;
            }
            check(edges>(side===1?3000:6000),'no fine detail at full swing: '+edges);
            let worst=0,peak=0;
            for(let i=59;i>=0;i--){
              const back=draw(i),before=trace[i];
              if(back.hash!==before.hash){
                let sum=0;
                for(let j=0;j<back.pixels.length;j++){
                  const diff=Math.abs(back.pixels[j]-before.pixels[j]);
                  peak=Math.max(peak,diff);sum+=diff;
                }
                worst=Math.max(worst,sum/back.pixels.length);
              }
            }
            check(worst<.2&&peak<10,'changed pixels on return: '+worst+' / '+peak);
            summary.push({gate,mode,edges,worst,peak});
          }
        }
      }finally{CanvasRenderingContext2D.prototype.drawImage=nativeDraw;c.fill=nativeFill}
      return {frames,summary,sources:[...sources].sort((a,b)=>a-b)};
    });
    assert.deepEqual(result.sources,[78,659]);
    assert.equal(result.frames,968);
    assert.deepEqual(errors,[]);
    console.table(result.summary);
    console.log('PASS',result.frames,'HD kitchen door frames, both directions and all four local phases');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
