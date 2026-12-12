'use strict';

(() => {
  // All points are in artwork pixels. Only the camera maps them to a viewport.
  const rectangle = (l,t,r,b) => [[l,t],[r,t],[r,b],[l,b]];
  function room(left,top,right,bottom,footY) {
    const width=right-left;
    return {areas:[rectangle(left,top,right,bottom)], mark:[(left+right)/2,top+(bottom-top)*.56],
      focus:[(left+right)/2,(top+bottom)/2,width],
      floor:[left+width*.13,footY,width*.19,-.4,-1,(bottom-footY)*.19]};
  }
  const overview={
    balcony:room(18,682,239,994,926), kitchen:room(250,658,568,990,913),
    living:room(585,662,940,994,920), bedroom:room(54,377,652,629,568),
    terrace:room(663,390,934,631,567)
  };
  const door=(opening,hinge,reverse,motif)=>({opening,hinge,reverse,motif,arch:true});
  const interiors={
    living:{floor:[115,552,249,-4,-6,71],entry:[600,557],light:[705,292],fire:[803,465],
      gates:{kitchen:door([42,229,205,539],'left',true,'arch'),bedroom:{stairs:'living'}}},
    kitchen:{floor:[106,522,255,-14,-4,76],entry:[640,526],light:[749,282],
      gates:{balcony:door([27,230,180,548],'left',true,'garden'),living:door([1000,228,1160,549],'right',false,'arch')}},
    bedroom:{floor:[246,530,229,2,-10,71],entry:[650,589],light:[845,300],
      gates:{living:{stairs:'bedroom'},terrace:door([1002,204,1161,534],'right',false,'diamond')}},
    balcony:{floor:[153,535,245,-3,-7,74],entry:[707,567],gates:{kitchen:door([982,175,1153,534],'right',false,'garden')}},
    terrace:{floor:[167,559,231,-4,-13,69],entry:[620,548],gates:{bedroom:door([43,195,190,565],'left',true,'diamond')}}
  };
  const frameSpots={living:[663,238,87,66],bedroom:[886,346,100,77],balcony:[742,398,90,69]};
  const windowBox={living:[232,107,401,347],bedroom:[435,173,331,275],kitchen:[467,108,275,236],
    balcony:[260,26,550,322],terrace:[241,74,977,290]};
  const sceneImages=new Map();
  function load(name) {
    if(!sceneImages.has(name)){
      const image=new Image();
      const promise=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error(name)),6500);
        image.onload=async()=>{
          try{if(image.decode)await image.decode();resolve(image);}catch(error){reject(error);}
          finally{clearTimeout(timeout);}
        };
        image.onerror=()=>{clearTimeout(timeout);reject(new Error(name));};
        image.src='home-'+name+'.webp';
      }).catch(error=>{sceneImages.delete(name);throw error;});
      sceneImages.set(name,promise);
    }
    return sceneImages.get(name);
  }
  const plates={};
  async function loadFinish(key,finish){
    if(!['oak','cream','sage'].includes(finish))throw new Error('fixture finish');
    const texture=await load(finish==='oak'?key:key+'-'+finish);
    installed.set(key+':'+finish,texture);
    return texture;
  }
  function roomFinishes(place,selection){
    return Object.entries(interiors[place].gates).flatMap(([to,gate])=>{
      const finish=selection?.[[place,to].sort().join('-')] || 'oak';
      const keys=gate.stairs?['stair-'+place+'-solid','stair-'+place+'-open']:[gate.art];
      return keys.map(key=>[key,finish]);
    });
  }
  function materialsReady(place,selection){
    return roomFinishes(place,selection).every(([key,finish])=>installed.has(key+':'+finish));
  }
  async function loadMaterials(place,selection){
    await Promise.all(roomFinishes(place,selection).map(([key,finish])=>loadFinish(key,finish)));
  }
  async function loadRoom(place,selection) {
    const [plate,far,trees,vine]=await Promise.all(['plate-'+place,'layer-hills','layer-trees','layer-vine'].map(load));
    // A room becomes playable only after both end types and all its door faces decode.
    const keys=Object.values(interiors[place].gates).flatMap(gate=>
      gate.stairs?['stair-'+place+'-solid','stair-'+place+'-open']:[gate.art]);
    await Promise.all(keys.map(key=>{
      if(!window.HomeFixtureAtlas?.[key])throw new Error(key);
      return loadFinish(key,'oak');
    }));
    await loadMaterials(place,selection);
    plates[place]={plate,far,trees,vine};
  }
  // Design at textile scale once. The normal floor projection handles perspective in each room.
  const rugArt=new Map();
  function rug(style){
    if(rugArt.has(style))return rugArt.get(style);
    const textile=document.createElement('canvas');
    textile.width=800;textile.height=500;
    const c=textile.getContext('2d');
    const oval=(x,y,w,h,color,angle=0)=>{
      c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2);c.fillStyle=color;c.fill();
    };
    const diamond=(x,y,w,h,color)=>{
      c.beginPath();c.moveTo(x-w,y);c.lineTo(x,y-h);c.lineTo(x+w,y);c.lineTo(x,y+h);
      c.closePath();c.fillStyle=color;c.fill();
    };
    const flower=(x,y,s,turn)=>{
      c.save();c.translate(x,y);c.rotate(turn);c.scale(s,s);
      for(let i=0;i<8;i++){oval(0,-11,5.1,10,'#fff5d6');c.rotate(Math.PI/4);}
      oval(0,0,7,7,'#c78340');oval(-1,-1,5,5,'#f6c86b');c.restore();
    };
    c.translate(400,250);
    if(style==='daisy'){
      for(const [d,color] of [[0,'#9d6449'],[5,'#f4cd96'],[12,'#bf8560'],[18,'#ffe2ac'],
          [26,'#ce8864'],[60,'#f3c78e'],[64,'#a97054'],[68,'#ffe9b9'],[75,'#e1ad77'],[79,'#edc28d']])
        oval(0,0,392-d,242-d,color);
      for(let i=0;i<40;i++){
        const a=i*Math.PI/20,x=349*Math.cos(a),y=199*Math.sin(a);
        if(i%2===0)flower(x,y,.72,a);
        else{
          oval(x-6*Math.sin(a),y+5*Math.cos(a),10,5,'#788055',a+1);
          oval(x+6*Math.sin(a),y-5*Math.cos(a),10,5,'#a9ad78',a+2.2);
        }
      }
      for(let i=-2;i<=2;i++)for(let j=-3;j<=3;j++){
        const x=j*80+(i%2)*40,y=i*60;
        if((x/285)**2+(y/150)**2<1)flower(x,y,.58,i+j);
      }
    }else{
      const blue=style==='indigo',edge=blue?'#50667c':'#6b7857',paper='#ffebc1';
      for(let y=-226;y<=226;y+=5){
        c.fillStyle=y%2?'#eacc9e':paper;c.fillRect(-392,y,784,3.5);
      }
      c.fillStyle=edge;c.fillRect(-363,-233,726,466);
      c.fillStyle=paper;c.fillRect(-353,-223,706,446);
      c.fillStyle=blue?'#849daf':'#b6be91';c.fillRect(-345,-215,690,430);
      if(blue){
        for(let i=-2;i<=2;i++)for(let j=-1;j<=1;j++){
          const x=i*130,y=j*128;
          diamond(x,y,64,62,edge);diamond(x,y,55,53,paper);
          diamond(x,y,38,36,'#c68663');diamond(x,y,26,24,'#ffc895');
          diamond(x,y,13,12,edge);
        }
      }else{
        for(let i=-4;i<=4;i++){
          c.fillStyle='#fff1cd84';c.fillRect(i*76-16,-215,32,430);
          c.fillStyle='#59704d8a';c.fillRect(i*76+21,-215,3,430);
          if(Math.abs(i)>2)continue;
          c.fillStyle='#fff1cd84';c.fillRect(-345,i*76-16,690,32);
          c.fillStyle='#59704d8a';c.fillRect(-345,i*76+21,690,3);
          for(let j=-4;j<=4;j+=2)flower(j*76,i*76,.89,i+j);
        }
      }
    }
    c.globalCompositeOperation='source-atop';
    for(let i=-250;i<250;i+=4){
      c.fillStyle='#613b2925';c.fillRect(-400,i,800,1.6);
      c.fillStyle='#fffcea38';c.fillRect(-400,i+2,800,1);
    }
    for(let i=-400;i<400;i+=6){
      c.fillStyle='#613b291e';c.fillRect(i,-250,2,500);
    }
    rugArt.set(style,textile);return textile;
  }
  function paintRug(c,style,center,u,v){
    if(!['daisy','sage','indigo'].includes(style))return;
    c.save();c.transform(u[0],u[1],v[0],v[1],center[0],center[1]);
    c.globalAlpha=.92;
    c.drawImage(rug(style),-1.36,-1.15,2.72,2.3);
    c.restore();
  }
  function paintSky(c,light,x,y,w,h) {
    if(light==='day')return;
    const night=light==='night';
    const sky=c.createLinearGradient(0,0,0,y+h);
    sky.addColorStop(0,night?'#182245':'#a77798');
    sky.addColorStop(.62,night?'#303e6dde':'#f9956199');
    sky.addColorStop(1,night?'#57587aa0':'#ffce722a');
    c.fillStyle=sky;c.fillRect(0,0,1200,900);
    if(!night)return;
    for(let i=0;i<33;i++){
      const sx=x+w*((i*983)%101)/101,sy=y+h*((i*643)%77)/130;
      c.fillStyle=i%4?'#fff6c3c4':'#ffe8ac';
      c.beginPath();c.arc(sx,sy,i%4?1:1.9,0,Math.PI*2);c.fill();
    }
    c.save();c.translate(x+w*.62,y+h*.27);
    const glow=c.createRadialGradient(0,0,9,0,0,47);
    glow.addColorStop(0,'#fff1cb77');glow.addColorStop(1,'#fff1cb00');
    c.fillStyle=glow;c.fillRect(-47,-47,94,94);
    c.fillStyle='#fff5cf';c.beginPath();c.arc(0,0,16,0,Math.PI*2);c.fill();c.restore();
  }
  function paintBase(c,scene,reduced,art=plates[scene.place],light='day',lit=false,height=900) {
    const {plate,far,trees}=art;
    const [x,y,w,h]=windowBox[scene.place];
    const shift=reduced?0:(scene.w/2-scene.x)/scene.scale-600;
    const dy=reduced?0:(scene.h/2-scene.y)/scene.scale-450;
    // Overscan inside the architecture alpha mask. Fixed geometry always stays at factor 1.
    c.drawImage(far,x-w*.7+shift*.78,y-h*.42+dy*.75,w*2.4,h*1.95);
    c.drawImage(trees,x-w*.6+shift*.44,y+h*.40+dy*.44,w*2.2,h*.73);
    paintSky(c,light,x,y,w,h);
    c.drawImage(plate,0,0,1200,900);
    if(height>900){
      // Extend only the empty foreground. Registration of every usable floor tile is unchanged.
      c.save();c.translate(0,1800);c.scale(1,-1);
      const extra=height-900;
      c.drawImage(plate,0,plate.naturalHeight*(900-extra)/900,plate.naturalWidth,
        plate.naturalHeight*extra/900,0,900-extra,1200,extra);
      c.restore();
    }else lightRoom(c,scene.place,light,lit,height);
  }
  function lightRoom(c,place,light,lit,height){
    if(light!=='day'){
      const night=light==='night';
      const tint=c.createLinearGradient(0,0,0,height);
      tint.addColorStop(0,night?'#141b4a80':'#b74d2e42');
      tint.addColorStop(.6,night?'#28245063':'#ffb65530');
      tint.addColorStop(1,night?'#29203e91':'#bb5b4436');
      c.fillStyle=tint;c.fillRect(0,0,1200,height);
      const [lx,ly]=interiors[place].light || [610,390];
      const r=lit?575:260;
      const glow=c.createRadialGradient(lx,ly,5,lx,ly,r);
      glow.addColorStop(0,lit?'#ffc3698f':'#ffbc6031');
      glow.addColorStop(1,'#ffbd5100');
      c.fillStyle=glow;c.fillRect(0,0,1200,height);
    }
  }
  function drawVine(c,scene,reduced) {
    const shift=reduced?0:(scene.w/2-scene.x)/scene.scale-600;
    const outside=['terrace','balcony'].includes(scene.place);
    const x=outside?957:1030, width=outside?300:210;
    c.drawImage(plates[scene.place].vine,x-shift*.045,-42,width,width*2/3);
  }
  const installed=new Map();
  // All native and web entries sample the same finish art, including file: WebViews.
  function surface(key,finish){
    return installed.get(key+':'+finish) || installed.get(key+':oak');
  }
  function drawPart(c,key,part,finish){
    if(part==null)return;
    const [sx,sy,w,h,x,y]=window.HomeFixtureAtlas[key].sprites[part];
    c.drawImage(surface(key,finish),sx,sy,w,h,x,y,w,h);
  }
  const stairs={};
  for(const [place,room] of Object.entries(interiors)){
    for(const [to,gate] of Object.entries(room.gates)){
      if(gate.opening){gate.art='door-'+place+'-'+to;continue;}
      stairs[place]={};
      for(const type of ['solid','open']){
        const key='stair-'+place+'-'+type,path=window.HomeFixtureAtlas?.[key]?.path || [];
        stairs[place][type]={key,path,open:type==='open'};
      }
      gate.path=stairs[place].solid.path;
    }
  }
  function doorLayer(c,gate,finish,amount,part) {
    const key=gate.art,art=window.HomeFixtureAtlas[key];
    const frameIndex=Math.round(Math.max(0,Math.min(1,amount))*11);
    const [leaf,handle,shadow]=art.frames[frameIndex];
    const [reveal,jamb,sill]=art.fixed;
    const [l,t,r,b]=gate.opening;
    c.save();c.translate(l,t);c.scale((r-l)/184,(b-t)/366);
    if(part==='frame'){
      drawPart(c,key,jamb,finish);drawPart(c,key,sill,finish);
    }else{
      if(part==='back'){
        drawPart(c,key,reveal,finish);drawPart(c,key,shadow,'oak');
      }
      drawPart(c,key,leaf,finish);drawPart(c,key,handle,'oak');
    }
    c.restore();
  }
  function stairLayer(c,stair,finish,front){
    const key=stair.key,art=window.HomeFixtureAtlas[key];
    if(front){drawPart(c,key,art.rail,finish);return;}
    const [x,y]=stair.path[0];
    if(key.startsWith('stair-living')){
      c.save();c.translate(x+12,y+10);c.scale(1,.18);
      const shadow=c.createRadialGradient(0,0,7,0,0,103);
      shadow.addColorStop(0,'#40271f63');shadow.addColorStop(1,'#40271f00');
      c.fillStyle=shadow;c.fillRect(-103,-103,206,206);c.restore();
    }
    drawPart(c,key,art.rear,finish);drawPart(c,key,art.base,finish);drawPart(c,key,art.sides,finish);
    for(const step of art.steps)drawPart(c,key,step,finish);
  }
  window.HeartScenes={paintRug,rug,lightRoom,overview,interiors,frameSpots,plates,loadRoom,loadFinish,loadMaterials,materialsReady,paintBase,drawVine,doorLayer,stairs,stairLayer};
})();
