'use strict';

// One shared playhead per turntable. The listener and decoded media never
// leave this session. Opening a panel or receiving a poll is not consent to play.
window.HeartRecords=(()=>{
  const colors=['rose','star','breeze','night','honey'];
  const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
  function create({time,refresh,report,el,addButton,command,read}){
    let songs=[],listener=null,player=null,stamp=0,pending=null,current=null,ticker=0,purrContext;
    let transfer=null,file=null;
    const match=(place,key)=>listener?.place===place&&listener.key===key;
    const status=()=>[listener?.place,listener?.key,listener?.track,!!player&&!player.paused,!!transfer,songs.length];
    function position(d){
      return (d.cursor+(d.on?Math.max(0,time()-d.at):0))%(songs[d.track]?.ms||1);
    }
    function stop(){
      ++stamp;pending=null;listener=null;current=null;
      transfer?.abort();transfer=null;
      if(player){
        player.onplaying=player.onloadedmetadata=player.onerror=player.onpause=null;
        player.pause();player.removeAttribute('src');player.load();player=null;
      }
      if(file)URL.revokeObjectURL(file.url);
      file=null;
      if(purrContext){void purrContext.close().catch(()=>{});purrContext=null;}
    }
    function align(d,force=false){
      if(!player||player.readyState<1||!d?.on||file?.track!==d.track)return;
      const target=position(d)/1000;
      if(force||Math.abs(player.currentTime-target)>.70){
        try{player.currentTime=target;}catch{}
      }
    }
    async function tune(place,key,d,fromStart=false){
      const ticket=++stamp;
      transfer?.abort();transfer=null;
      const audio=player||(player=new Audio());
      listener={place,key,track:d.track};current=d;
      const valid=()=>ticket===stamp&&audio===player;
      const fail=()=>{
        if(!valid())return;
        stop();report('唱片没能载入，请检查网络后重试。');
      };
      if(file?.track!==d.track){
        audio.onpause=audio.onplaying=audio.onerror=audio.onloadedmetadata=null;
        audio.pause();audio.removeAttribute('src');
        if(file)URL.revokeObjectURL(file.url);
        file=null;
        const controller=transfer=new AbortController();
        const expire=setTimeout(()=>controller.abort(),75000);
        refresh();
        try{
          const blob=await read(d.track,controller.signal);
          if(!valid())return false;
          file={url:URL.createObjectURL(blob),track:d.track};
          transfer=null;
          audio.src=file.url;audio.loop=true;audio.preload='auto';
        }catch{
          fail();return false;
        }finally{clearTimeout(expire);}
      }
      if(!valid()||document.hidden)return false;
      if(fromStart)current={...d,at:time()};
      audio.onplaying=()=>{if(valid())refresh();};
      audio.onpause=()=>{if(valid()&&audio.paused)refresh();};
      audio.onloadedmetadata=()=>{if(valid())align(current,true);};
      audio.onerror=fail;
      align(current,true);
      try{
        await audio.play();
        if(!valid())return false;
        refresh();return true;
      }catch(e){
        if(valid()&&e.name==='NotAllowedError'){
          // Safari may require another gesture once the protected file arrives.
          listener=null;pending=null;report('唱片已准备好，请再点一次播放。');
        }else fail();
        return false;
      }
    }
    function sync(model){
      songs=model.records||[];
      if(!listener)return;
      const {place,key}=listener,d=model.devices?.[place]?.[key];
      if(document.hidden||model.positions[model.role]!==place||!songs.length){stop();return;}
      if(pending&&pending.place===place&&pending.key===key&&pending.version===(model.layoutVersions?.[place]||0)
          &&(d?.serial||0)===pending.serial)return;
      if(d?.item!=='gramophone'||!d.on||!songs[d.track]){stop();return;}
      if(listener.track!==d.track)void tune(place,key,d);
      else {current=d;align(d);}
    }
    async function act(data,d,place,key,save,model){
      const cmd=data.command;
      if(cmd==='mute-here'){stop();refresh();return;}
      if(cmd==='listen'&&d.on){await tune(place,key,d);return;}
      const pause=cmd==='pause-song',seek=cmd==='seek-song',choose=data.track!==undefined;
      const track=choose?Number(data.track):d.track;
      if(!Number.isInteger(track)||!songs[track]||(!choose&&!pause&&!seek&&cmd!=='listen'))return;
      if(pause&&!d.on)return;
      const cursor=choose?0:seek?Math.round(Number(data.seek)):Math.floor(position(d));
      if(!Number.isInteger(cursor)||cursor<0||cursor>=songs[track].ms)return;
      const change={track,cursor,on:seek?d.on:!pause};
      const request=pending={place,key,serial:d.serial,version:model().layoutVersions?.[place]||0};
      if(!seek&&!pause){
        const started=await tune(place,key,{...change,at:time()},true);
        if(!started||pending!==request)return;
      }
      if(!model()||model().positions[model().role]!==place){stop();return;}
      const saved=await save(change);
      if(pending!==request)return;
      pending=null;
      if(!model())return;
      if(!saved&&!pause&&!seek)stop();
      else sync(model());
      refresh();
    }
    function render(root,device,place,key){
      clearInterval(ticker);
      if(!songs.length){
        root.append(el('p','这间小家还没有收藏唱片。'));return;
      }
      const d=songs[device.track]?device:{...device,track:0,on:false,cursor:0};
      const here=match(place,key),busy=here&&!!transfer;
      const listening=here&&!busy&&player&&!player.paused;
      const selected=busy?listener.track:d.track;
      const {title,artist,ms}=songs[selected],color=colors[selected%colors.length];
      const stage=el('div',undefined,'record-stage '+color+(d.on&&!busy?' spinning':''));
      const disc=el('div',undefined,'record-disc');disc.setAttribute('aria-hidden','true');
      const summary=el('div',undefined,'device-info');
      const duration=el('span');
      const meter=el('input');meter.type='range';meter.min=0;meter.max=ms-1;meter.step=1;
      meter.disabled=busy;meter.setAttribute('aria-label','唱片进度');
      let dragging=false;
      meter.oninput=()=>{dragging=true;duration.textContent=clock(+meter.value)+' / '+clock(ms);};
      meter.onchange=()=>{dragging=false;meter.dispatchEvent(new CustomEvent('record-seek',
        {bubbles:true,detail:{seek:+meter.value,key,place,serial:d.serial}}));};
      meter.onpointercancel=()=>{dragging=false;};
      summary.append(el('strong',title),el('small',artist),meter,duration);
      const tick=()=>{
        if(dragging)return;
        const value=busy?0:Math.floor(position(d));
        meter.value=value;meter.setAttribute('aria-valuetext',clock(value));
        duration.textContent=clock(value)+' / '+clock(ms)+'　'+
          (busy?'取唱片中…':d.on?(listening?'正在听':'本机静音'):value?'已暂停':'待播放');
      };
      tick();
      if(d.on)ticker=setInterval(()=>{if(root.isConnected)tick();else clearInterval(ticker);},500);
      stage.append(disc,summary);root.append(stage);
      const row=el('div',undefined,'house-options record-controls');
      if(busy)command(row,'取消载入','mute-here');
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
      root.append(el('p','选一张播放，另一人可点「一起听」。拖动进度条会同步到两边。','record-note'));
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
    return {render,status,sync,act,stop,purr};
  }
  return {create};
})();
