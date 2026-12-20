'use strict';

// A staged photograph uses only the bundled room art and the two saved outfits.
// The preview, upload and retries all refer to the same still, even as the home polls.
window.HomePortrait = ({drawer,el,addButton,command,places,place,day,light,fixtures,stairType,looks,upload,hang,canEditFrame,framePhoto}) => {
  const poses={idle:'并肩',wave:'挥手',walk:'散步'};
  let pose='idle',swapped=false,serial=0,ready=false,pending=false,closed=false,failed=false;
  let saved=null,payload=null,uploadTask=null;
  const assets=new Map();
  const sheet=key=>{
    if(!assets.has(key)){
      const loading=(async()=>{
        const img=new Image();
        img.src=window.heartHomePhotoAsset ? await window.heartHomePhotoAsset(key) : 'home-'+key+'.webp';
        await img.decode();
        if(!img.naturalWidth)throw new Error(key);
        return img;
      })().catch(error=>{assets.delete(key);throw error;});
      assets.set(key,loading);
    }
    return assets.get(key);
  };
  const photo=el('canvas');
  photo.width=1200;photo.height=900;photo.setAttribute('role','img');
  const stage=el('div',undefined,'portrait-stage');
  const controls=el('div',undefined,'portrait-controls');
  const backgrounds=el('div',undefined,'portrait-places'),actions=el('div',undefined,'portrait-actions');
  const status=el('p','准备合影…','portrait-hint');status.setAttribute('role','status');
  const saveBar=el('div',undefined,'portrait-savebar');
  const save=command(saveBar,'存入共享相册','portrait-save');
  const frame=command(saveBar,'','portrait-frame');
  const retry=command(saveBar,'重新载入画面','portrait-retry');
  stage.append(photo);
  drawer.append(stage,controls);
  controls.append(backgrounds,actions,status,saveBar);
  for(const [id,{name}] of Object.entries(places))addButton(backgrounds,name,false,{portraitPlace:id});
  for(const [id,name] of Object.entries(poses))addButton(actions,name,false,{portraitPose:id});
  if(looks.length===2)command(actions,'换位','portrait-swap');

  function update(message){
    for(const button of backgrounds.children)button.setAttribute('aria-pressed',String(button.dataset.portraitPlace===place));
    for(const button of actions.children)button.setAttribute('aria-pressed',String(button.dataset.portraitPose===pose));
    for(const button of drawer.querySelectorAll('button'))button.disabled=pending;
    save.hidden=failed || !!saved;
    save.disabled=pending || !ready;
    save.textContent=pending&&!saved?'正在保存…':payload?'重试保存':'存入共享相册';
    retry.hidden=!failed;
    frame.hidden=!saved;
    if(saved){
      const room=canEditFrame(place)?place:'living';
      const old=framePhoto(room);
      frame.textContent=old===saved?'已挂在'+places[room].name:(old?'替换':'挂到')+places[room].name+'相框';
      frame.disabled=pending || old===saved;
    }
    status.textContent=message;
  }
  function uuid(){
    if(crypto.randomUUID)return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
  }
  async function compose(){
    const ticket=++serial;
    failed=ready=false;saved=payload=null;
    photo.setAttribute('aria-label',places[place].name+' · '+poses[pose]);
    update('正在取景…');
    try{
      const engine=await window.HomeWardrobe.load();
      if(closed||ticket!==serial)return;
      const scene=window.HeartScenes;
      const [background,garden,living,leaves,portals]=await Promise.all([sheet(scene.artNames[scene.baseLight(light)]),
        ...['garden-view','living-view','leaves','portals'].map(sheet),
        ...looks.map((look,i)=>engine.ensure('photo'+i,look))]);
      if(closed||ticket!==serial)return;
      const c=photo.getContext('2d');
      c.save();
      try{
        c.imageSmoothingQuality='high';
        c.fillStyle='#fff8e8';c.fillRect(0,0,1200,900);
        c.save();
        c.beginPath();c.rect(24,24,1152,764);c.clip();
        const [cx,cy,scale]=scene.rooms[place].photo;
        c.translate(600,406);c.scale(scale,scale);c.translate(-cx,-cy);
        c.drawImage(background,0,0,scene.width,scene.height);
        scene.architecture(c,background);
        scene.sunlight(c,light);
        if(leaves)scene.fixtures(c,{fixtures,stairType},[],background,{garden,living,portals},light,leaves);
        scene.light(c,light,0);
        c.restore();
        const shade=c.createLinearGradient(0,24,0,788);
        shade.addColorStop(0,'#713e2818');shade.addColorStop(.45,'#fffde21c');shade.addColorStop(1,'#67321122');
        c.fillStyle=shade;c.fillRect(24,24,1152,764);
        const pair=swapped?[...looks].reverse():looks;
        pair.forEach((look,i)=>{
          const spread=pose==='wave'?184:pose==='walk'?168:147;
          const x=pair.length===1?600:600+(i?spread:-spread),y=732;
          const size=look.avatar%2?553:586;
          c.save();c.translate(x,y);c.scale(1,.18);
          const shadow=c.createRadialGradient(0,0,12,0,0,157);
          shadow.addColorStop(0,'#63372577');shadow.addColorStop(1,'#63372500');
          c.fillStyle=shadow;c.fillRect(-160,-160,320,320);c.restore();
          const index=swapped?looks.length-1-i:i;
          const yaw=pose==='walk'?.70:i?-.25:.25;
          const moon=light==='night'&&['balcony','terrace'].includes(place);
          if(!engine.paint(c,'photo'+index,x,y,size,{pose,yaw,phase:i?4.28:1.18,detail:true,
            moon:moon?.62:0,warmth:light==='afternoon'?.29:light==='sunset'?.74:light==='night'&&!moon?.46:0}))throw Error('models');
        });
        c.fillStyle='#995a4d';
        c.beginPath();c.moveTo(66,862);c.bezierCurveTo(12,829,56,802,66,828);
        c.bezierCurveTo(76,802,120,829,66,862);c.fill();
        c.fillStyle='#634738';c.font='bold 36px sans-serif';c.textAlign='left';
        c.fillText((looks.length===2?'我们的小家':'我的小家')+'  ·  '+places[place].name,114,857);
        c.font='32px monospace';c.textAlign='right';c.fillStyle='#83694d';
        c.fillText(day.replaceAll('-',' / '),1147,855);
      }finally{c.restore();}
      ready=true;
      update(looks.length===2?'按两人已保存的穿搭合影，保存后对方可见。':'保存后可在共享相册查看。');
    }catch{
      if(closed || ticket!==serial)return;
      failed=true;update('画面没能载入，请重新试一次。');
    }
  }
  async function persist(){
    if(!ready || saved || pending)return;
    pending=true;uploadTask=new AbortController();
    const timeout=setTimeout(()=>uploadTask.abort(),30000);
    update('正在存入共享相册…');
    let hint;
    try{
      if(!payload){
        const jpeg=photo.toDataURL('image/jpeg',.93);
        if(!jpeg.startsWith('data:image/jpeg;base64,'))throw new Error('export');
        payload={id:uuid(),mime:'image/jpeg',data:jpeg.split(',')[1]};
      }
      const result=await upload(payload,uploadTask.signal);
      if(result.photo?.id!==payload.id)throw new Error('bad_receipt');
      saved=result.photo.id;
      hint='已存入共享相册，可以挂进小家。';
    }catch(error){
      hint=!payload?'这台设备暂时无法导出照片。':error.status===503?'相册暂时不可用，请稍后再试。':
        error.message==='vault_quota_exceeded'?'共享相册空间已满。':'尚未确认保存结果，可重试同一张。';
    }finally{
      clearTimeout(timeout);pending=false;uploadTask=null;
      if(!closed)update(hint);
    }
  }
  async function act(data){
    if(closed || pending)return;
    if(data.command==='portrait-save')return persist();
    if(data.command==='portrait-frame' && saved){
      const room=canEditFrame(place)?place:'living';
      if(framePhoto(room)===saved)return;
      pending=true;update('正在挂照片…');
      const ok=await hang(room,saved);
      pending=false;
      if(!closed)update(ok?'合影已挂在'+places[room].name+'。':'照片仍在相册中，稍后可以再挂。');
      return;
    }
    if(data.portraitPlace in places && data.portraitPlace!==place)place=data.portraitPlace;
    else if(data.portraitPose in poses && data.portraitPose!==pose)pose=data.portraitPose;
    else if(data.command==='portrait-swap')swapped=!swapped;
    else if(data.command!=='portrait-retry')return;
    await compose();
  }
  void compose();
  return {act,busy:()=>pending,dispose(){closed=true;uploadTask?.abort();assets.clear();for(let i=0;i<looks.length;i++)window.HomeResidents?.drop('photo'+i);}};
};
