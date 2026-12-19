'use strict';

// One shared playhead per turntable. The listener and decoded media never
// leave this session. Opening a panel or receiving a poll is not consent to play.
window.HeartRecords=(()=>{
  const colors=['rose','star','breeze','night','honey'];
  const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
  const partMs=5760;
  const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  let embedded;
  function intros(){
    if(window.HeartRecordIntros)return Promise.resolve(window.HeartRecordIntros);
    // Only homes that own a collection need to read the sealed lead-ins.
    return embedded??=new Promise(resolve=>{
      const script=document.createElement('script');
      script.onload=()=>resolve(window.HeartRecordIntros);
      script.onerror=()=>resolve(null);
      script.src='home-intros.js';
      document.head.append(script);
    });
  }
  function create({time,refresh,report,el,addButton,command,read}){
    let songs=[],listener=null,player=null,pending=null,ticker=0,purrContext;
    let session,library,offer,stamp=0,busy=false;
    const sources=new Set(),cache=new Map(),requests=new Set();
    let bytes=0;
    const match=(place,key)=>listener?.place===place&&listener.key===key;
    const status=()=>[listener?.place,listener?.key,listener?.track,!!listener&&!busy,busy,songs.length,pending?.serial];
    const position=d=>(d.cursor+(d.on?Math.max(0,time()-d.at):0))%(songs[d.track]?.ms||1);
    function halt(){
      ++stamp;
      listener=null;busy=false;
      for(const controller of requests)controller.abort();
      requests.clear();
      for(const node of sources){
        node.onended=null;
        try{node.stop();}catch{}
        node.disconnect();
      }
      sources.clear();
    }
    function stop(){
      halt();pending=null;clearInterval(ticker);
      session?.abort();session=null;library=offer=null;cache.clear();bytes=0;songs=[];
      if(player){void player.close().catch(()=>{});player=null;}
      if(purrContext){void purrContext.close().catch(()=>{});purrContext=null;}
    }
    // Access, clear bytes and decoded audio are all scoped to this session.
    // The private key is never stored in a URL, local storage or a cache.
    function prepare(){
      if(library)return library;
      const control=session=new AbortController();
      const timer=setTimeout(()=>control.abort(),5500);
      library=read('playback',control.signal).then(pack=>{
        if(pack.version!==1||!Array.isArray(pack.durations)||pack.durations.length!==songs.length||
          !pack.durations.every((n,i)=>Number.isInteger(n)&&Math.abs(n-songs[i].ms)<=700))
          throw Error('Invalid collection');
        if(control!==session)return null;
        offer=unseal(pack,control).catch(()=>null);
        return {id:pack.id,durations:pack.durations};
      }).catch(error=>{
        // Old installations without slices can still serve the original.
        if(error.status===404)return null;
        if(control===session)library=null;
        return false;
      }).finally(()=>clearTimeout(timer));
      return library;
    }
    async function unseal(pack,control){
      if(!window.crypto?.subtle)return;
      const bundle=await intros();
      if(bundle?.id!==pack.id||control!==session)return;
      const key=await crypto.subtle.importKey('raw',from64(pack.key),'AES-GCM',false,['decrypt']);
      await Promise.all(bundle.starts.map(async (item,i)=>{
        const data=from64(item);
        const aad=new TextEncoder().encode('heart-intro-v1/'+pack.id+'/'+i);
        const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:aad},key,data.slice(12));
        if(control===session)remember(pack.id+'/'+i+'/0',clear);
      }));
    }
    function remember(path,data){
      if(cache.has(path))return;
      while(bytes&&bytes+data.byteLength>18*1024*1024){
        const oldest=cache.keys().next().value;
        bytes-=cache.get(oldest).byteLength;cache.delete(oldest);
      }
      cache.set(path,data);bytes+=data.byteLength;
    }
    async function load(path,pack,index,ticket){
      if(pack&&!index&&offer&&!cache.has(path)){
        // An older native bundle or a slow script must not block the stream.
        await Promise.race([offer,new Promise(resolve=>setTimeout(resolve,120))]);
      }
      if(cache.has(path))return cache.get(path);
      for(let attempt=0;attempt<2&&ticket===stamp;attempt++){
        const controller=new AbortController();requests.add(controller);
        const timer=setTimeout(()=>controller.abort(),pack?(attempt?5600:3200):18000);
        try{
          const data=await read(path,controller.signal);
          if(ticket===stamp)remember(path,data);
          return data;
        }catch(e){
          if(attempt||!pack||e.status===401||e.status===404)throw e;
        }finally{
          requests.delete(controller);clearTimeout(timer);
        }
      }
      throw Error('Cancelled');
    }
    function ready(){
      if(!songs.length||document.hidden)return;
      // Set up the hardware while the user is choosing a sleeve. No source
      // is connected or started before their explicit play command.
      if(!library)void prepare();
      if(!player){
        const Context=window.AudioContext||window.webkitAudioContext;
        if(Context)try{player=new Context({latencyHint:'interactive'});}catch{}
      }
    }
    async function tune(place,key,d,local=false){
      halt();
      const ticket=stamp;
      listener={place,key,track:d.track,device:d};
      busy=true;
      const valid=()=>stamp===ticket;
      let error=false;
      function fail(){
        if(!valid())return;
        // Keep already scheduled audio playing during a failed read-ahead.
        if(sources.size){error=true;return;}
        halt();report('唱片暂时没能接上，点「一起听」可从当前进度重试。');
      }
      try{
        // Unlock Web Audio directly in the trusted tap, before any network I/O.
        const Context=window.AudioContext||window.webkitAudioContext;
        const ctx=player??=new Context({latencyHint:'interactive'});
        let unlock;
        const start=Promise.race([ctx.resume(),new Promise((resolve,reject)=>{
          unlock=setTimeout(()=>reject(Error('Audio unlock timed out')),3500);
        })]).finally(()=>clearTimeout(unlock));
        refresh();
        const [pack]=await Promise.all([prepare(),start]);
        if(!valid())return;
        if(pack===false||ctx.state!=='running')throw Error('No stream');
        const track=d.track,ms=songs[track].ms,total=pack?pack.durations[track]:ms;
        const rate=total/ms;
        const first=(local?d.cursor:position(d))*rate;
        // Queue at most two buffers. Use the audio clock, not timers, to join
        // slices gaplessly. The overlap is decoder input only, never played twice.
        async function enqueue(cursor,at){
          if(!valid())return;
          const i=pack?Math.floor(cursor/partMs):0;
          const path=pack?pack.id+'/'+track+'/'+i:String(track);
          const data=await load(path,pack,i,ticket);
          if(!valid())return;
          const buffer=await ctx.decodeAudioData(data.slice(0));
          if(!valid())return;
          const offset=(cursor-i*partMs)/1000+(i ? .072 : 0);
          const end=pack?Math.min(total,(i+1)*partMs):total;
          const length=Math.min((end-cursor)/1000,buffer.duration-offset);
          if(!(length>0))throw Error('Audio too short');
          const node=ctx.createBufferSource();
          node.buffer=buffer;node.playbackRate.value=rate;node.connect(ctx.destination);
          const when=Math.max(ctx.currentTime+.008,at||0);
          const next=when+length/rate;
          const nextCursor=end===total?0:end;
          node.onended=()=>{
            if(!valid())return;
            sources.delete(node);node.disconnect();
            if(!sources.size){
              if(error){fail();return;}
              busy=true;refresh();
            }
            if(!error)queue().catch(fail);
          };
          if(pack)node.start(when,offset,length);
          else {node.loop=true;node.start(when,offset);}
          sources.add(node);
          if(busy){
            busy=false;listener.anchor={when,cursor:cursor/rate};refresh();
          }
          return {cursor:nextCursor,at:next};
        }
        let next={cursor:first,at:0},chain=Promise.resolve();
        function queue(){
          chain=chain.then(async()=>{if(valid())next=await enqueue(next.cursor,next.at);});
          return chain;
        }
        await queue();if(pack)await queue();
      }catch{fail();}
    }
    function sync(model){
      songs=model.records||[];
      if(!songs.length){if(session||library||listener||pending)stop();return;}
      if(!session&&!document.hidden)void prepare();
      if(!listener)return;
      const {place,key,device,anchor}=listener,d=model.devices?.[place]?.[key];
      if(document.hidden){stop();return;}
      if(pending&&pending.place===place&&pending.key===key&&pending.version===(model.layoutVersions?.[place]||0)
          &&(d?.serial||0)===pending.serial)return;
      if(d?.item!=='gramophone'||!d.on||!songs[d.track]){halt();return;}
      // A room transfer, furniture interaction or harmless poll keeps the
      // existing audio graph. Only another selection/seek needs a new queue.
      if(listener.track!==d.track||d.serial!==device.serial){
        void tune(place,key,d);return;
      }
      listener.device=d;
      if(anchor&&!busy){
        const ms=songs[d.track].ms;
        const elapsed=anchor.cursor+(player.currentTime-anchor.when)*1000;
        const delta=Math.abs((elapsed+ms)%ms-position(d));
        if(Math.min(delta,ms-delta)>1300)void tune(place,key,d);
      }
    }
    async function act(data,d,place,key,save,model){
      const cmd=data.command;
      if(cmd==='mute-here'){halt();refresh();return;}
      if(cmd==='listen'&&d.on){void tune(place,key,d);return;}
      const pause=cmd==='pause-song',seek=cmd==='seek-song',choose=data.track!==undefined;
      const track=choose?Number(data.track):d.track;
      if(!Number.isInteger(track)||!songs[track]||(!choose&&!pause&&!seek&&cmd!=='listen'))return;
      if(pause&&!d.on)return;
      const cursor=choose?0:seek?Math.round(Number(data.seek)):Math.floor(position(d));
      if(!Number.isInteger(cursor)||cursor<0||cursor>=songs[track].ms)return;
      const change={track,cursor,on:seek?d.on:!pause};
      const request=pending={place,key,serial:d.serial,version:model().layoutVersions?.[place]||0};
      if(pause)halt();
      else if(!seek||d.on&&match(place,key))void tune(place,key,{...change,at:time(),serial:d.serial+1},true);
      const saved=await save(change);
      if(pending!==request)return;
      pending=null;
      if(!model())return;
      if(!saved)halt();
      else sync(model());
      refresh();
    }
    function render(root,device,place,key){
      clearInterval(ticker);
      if(!songs.length){
        root.append(el('p','这间小家还没有收藏唱片。'));return;
      }
      const here=match(place,key),loading=here&&busy;
      const d=here?listener.device:songs[device.track]?device:{...device,track:0,on:false,cursor:0};
      const listening=here&&!loading;
      const selected=d.track;
      const {title,artist,ms}=songs[selected],color=colors[selected%colors.length];
      const stage=el('div',undefined,'record-stage '+color+(d.on&&!loading?' spinning':''));
      const disc=el('div',undefined,'record-disc');disc.setAttribute('aria-hidden','true');
      const summary=el('div',undefined,'device-info');
      const duration=el('span');
      const meter=el('input');meter.type='range';meter.min=0;meter.max=ms-1;meter.step=1;
      meter.disabled=loading||!!pending;meter.setAttribute('aria-label','唱片进度');
      let dragging=false;
      meter.oninput=()=>{dragging=true;duration.textContent=clock(+meter.value)+' / '+clock(ms);};
      meter.onchange=()=>{dragging=false;meter.dispatchEvent(new CustomEvent('record-seek',
        {bubbles:true,detail:{seek:+meter.value,key,place,serial:d.serial}}));};
      meter.onpointercancel=()=>{dragging=false;};
      summary.append(el('strong',title),el('small',artist),meter,duration);
      const tick=()=>{
        if(dragging)return;
        const value=Math.floor(position(d));
        meter.value=value;meter.setAttribute('aria-valuetext',clock(value));
        duration.textContent=clock(value)+' / '+clock(ms)+'　'+
          (loading?'正在缓冲…':d.on?(listening?'正在听':'本机静音'):value?'已暂停':'待播放');
      };
      tick();
      if(d.on)ticker=setInterval(()=>{if(root.isConnected)tick();else clearInterval(ticker);},500);
      stage.append(disc,summary);root.append(stage);
      const row=el('div',undefined,'house-options record-controls');
      if(loading)command(row,'取消载入','mute-here');
      else{
        if(!listening)command(row,d.on?'一起听':d.cursor?'继续播放':'播放','listen',true);
        if(d.on){
          command(row,'暂停唱片','pause-song');
          if(listening)command(row,'本机静音','mute-here');
        }
      }
      root.append(row);
      const rack=el('div',undefined,'record-rack');
      for(const [index,song] of songs.entries()){
        const pick=addButton(rack,'',index===selected,{track:index});
        pick.classList.add('record-pick',colors[index%colors.length]);
        pick.setAttribute('aria-label','播放《'+song.title+'》 · '+song.artist);
        const cover=el('i');cover.setAttribute('aria-hidden','true');
        pick.append(cover,el('b',song.title),el('small',song.artist));
      }
      root.append(rack);
      root.append(el('p','点唱片就播放，换房间也会继续。另一人可以点「一起听」，拖动进度会同步到两边。','record-note'));
    }
    function purr(){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context||document.hidden)return;
      const ctx=purrContext||(purrContext=new Context()),t=ctx.currentTime;
      if(ctx.state==='suspended')void ctx.resume().catch(()=>{});
      const gain=ctx.createGain(),v=gain.gain,flutter=ctx.createOscillator(),depth=ctx.createGain();
      v.setValueAtTime(0,t);v.linearRampToValueAtTime(.042,t+.12);
      v.linearRampToValueAtTime(.025,t+.43);v.linearRampToValueAtTime(.05,t+.72);
      v.linearRampToValueAtTime(0,t+1.18);
      flutter.frequency.value=24;depth.gain.value=.46;
      const volume=ctx.createGain();volume.gain.value=.54;flutter.connect(depth).connect(volume.gain);
      flutter.start(t);flutter.stop(t+1.2);
      for(const hz of [103,156,210]){
        const tone=ctx.createOscillator();
        tone.frequency.setValueAtTime(hz,t);tone.frequency.linearRampToValueAtTime(hz*.91,t+1.2);
        tone.connect(gain);tone.start();tone.stop(t+1.2);
      }
      gain.connect(volume).connect(ctx.destination);
    }
    return {render,status,sync,act,stop,purr,ready};
  }
  return {create};
})();
