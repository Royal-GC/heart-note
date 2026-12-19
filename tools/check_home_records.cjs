'use strict';
// Offline protected-player test. The fixture generates only brief, quiet
// tones in memory. No database, account, real song or production URL.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><button>Play</button>'}));
    await p.goto('https://fixture.invalid/');
    await p.addScriptTag({path:path.join(__dirname,'../server/web/home-records.js')});
    await p.evaluate(async()=>{
      const id='b'.repeat(24),ms=6900;
      const bytes=n=>String.fromCharCode(...n);
      const base64=data=>{
        let s='';
        for(let k=0;k<data.length;k+=2048)s+=bytes(data.slice(k,k+2048));
        return btoa(s);
      };
      const fixture=(length,hz)=>{
        const n=length*8,buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
        const u16=(k,x)=>v.setUint16(k,x,true),u32=(k,x)=>v.setUint32(k,x,true);
        const str=(k,s)=>Array.from(s).forEach((c,i)=>v.setUint8(k+i,c.charCodeAt(0)));
        str(0,'RIFF');u32(4,36+2*n);str(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);
        u32(24,8000);u32(28,16000);u16(32,2);u16(34,16);str(36,'data');u32(40,n*2);
        for(let k=0;k<n;k++)v.setInt16(44+2*k,32*Math.sin(k*2*Math.PI*hz/8000),true);
        return buf;
      };
      const key=crypto.getRandomValues(new Uint8Array(32));
      const sealing=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
      window.HeartRecordIntros={id,starts:await Promise.all([0,1].map(async i=>{
        const iv=crypto.getRandomValues(new Uint8Array(12));
        const additionalData=new TextEncoder().encode('heart-intro-v1/'+id+'/'+i);
        const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},sealing,fixture(5784,220+i*110));
        const out=new Uint8Array(12+payload.byteLength);out.set(iv);out.set(new Uint8Array(payload),12);
        return base64(out);
      }))};
      const stats=window.stats={reads:[],starts:[],stops:0,reports:[],aborts:0};
      const node=AudioBufferSourceNode.prototype,play=node.start,end=node.stop;
      node.start=function(when,offset,length){
        stats.starts.push([when,offset,length]);
        return play.apply(this,arguments);
      };
      node.stop=function(){stats.stops++;return end.apply(this,arguments);};
      const model=window.model={role:'1',positions:{1:'living'},layoutVersions:{living:2},
        records:[{ms},{ms}],devices:{living:{accent:{item:'gramophone',serial:0,on:false,cursor:0,track:0}}}};
      const stereo=window.stereo=HeartRecords.create({time:()=>Date.now(),refresh:()=>{},
        report:text=>stats.reports.push(text),
        read:async(path,signal)=>{
          stats.reads.push(path);
          if(path==='playback')return {version:1,id,key:base64(key),durations:[ms,ms]};
          if(!path.endsWith('/1'))throw Error('unexpected initial download');
          await new Promise((ok,fail)=>{
            const wait=setTimeout(ok,350);
            signal.addEventListener('abort',()=>{clearTimeout(wait);stats.aborts++;fail(Error('aborted'));});
          });
          return fixture(ms-5760+72,220);
        }});
      stereo.sync(model);
      window.change=async data=>{
        const d=model.devices.living.accent;
        await stereo.act(data,d,'living','accent',async patch=>{
          Object.assign(d,patch,{at:Date.now(),by:'1',serial:d.serial+1});
          stereo.sync(model);return true;
        },()=>model);
      };
      document.querySelector('button').onclick=()=>change({track:0});
    });
    await p.waitForTimeout(150);
    assert.equal(await p.evaluate(()=>stats.starts.length),0);
    await p.locator('button').tap();
    await p.waitForFunction(()=>stats.starts.length===1&&stats.reads.length>1);
    await p.evaluate(()=>change({track:1}));
    await p.waitForFunction(()=>stats.starts.length===3);
    const snapshot=await p.evaluate(()=>{
      const s=stats.stops;
      for(const place of ['kitchen','balcony','kitchen','living','bedroom','terrace']){
        model.positions[1]=place;stereo.sync(model);
      }
      return {...stats,before:s};
    });
    assert.ok(snapshot.aborts>0);
    assert.equal(snapshot.before,snapshot.stops);
    const [first,next]=snapshot.starts.slice(1);
    assert.equal(first[1],0);assert.equal(next[1],.072);
    assert.ok(Math.abs(next[0]-first[0]-5.76)<.001);
    await p.evaluate(()=>change({command:'seek-song',seek:6540}));
    await p.waitForFunction(()=>stats.starts.length>=5);
    const stats=await p.evaluate(()=>{
      const d=model.devices.living.accent;
      d.on=false;d.by='2';d.serial++;stereo.sync(model);
      model.records=[];stereo.sync(model);
      return window.stats;
    });
    assert.ok(stats.stops>=5);assert.ok(stats.reads.every(x=>x==='playback'||x.endsWith('/1')));
    assert.deepEqual(stats.reports,[]);assert.deepEqual(errors,[]);
    console.log('PASS no autoplay, sealed lead-ins, rapid switch cancels late reads, contiguous audio, five rooms, seek and remote pause');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
