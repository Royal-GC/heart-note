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
  function paintBase(c,scene,reduced) {
    const {plate,far,trees}=plates[scene.place];
    const [x,y,w,h]=windowBox[scene.place];
    const shift=reduced?0:(scene.w/2-scene.x)/scene.scale-600;
    const dy=reduced?0:(scene.h/2-scene.y)/scene.scale-450;
    // Overscan inside the architecture alpha mask. Fixed geometry always stays at factor 1.
    c.drawImage(far,x-w*.7+shift*.78,y-h*.42+dy*.75,w*2.4,h*1.95);
    c.drawImage(trees,x-w*.6+shift*.44,y+h*.40+dy*.44,w*2.2,h*.73);
    c.drawImage(plate,0,0,1200,900);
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
  window.HeartScenes={overview,interiors,frameSpots,plates,loadRoom,loadFinish,loadMaterials,materialsReady,paintBase,drawVine,doorLayer,stairs,stairLayer};
})();
