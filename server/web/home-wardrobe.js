'use strict';

// All coordinates in the rig are relative to the planted sole, in a 100-unit portrait.
// Front/back pieces are composed with their owner bone rather than pinned to the canvas.
window.HomeWardrobe = (() => {
  const catalog = {
    hat: [['straw','草编帽'],['moss-beret','青绿贝雷帽'],['berry-bonnet','莓粉软帽'],['star-cap','星星睡帽']],
    top: [['mist-jacket','雾蓝夹克'],['sage-vest','鼠尾草背心'],['cable-cardigan','奶油开衫'],['rose-cape','玫瑰雨衣']],
    bottom: [['linen-trousers','亚麻长裤'],['plum-pleats','梅紫褶裙'],['denim-shorts','靛蓝短裤']],
    dress: [['daisy-dress','雏菊茶裙'],['indigo-overalls','靛蓝工装裤']],
    shoes: [['cream-slippers','奶油软鞋'],['caramel-boots','焦糖短靴'],['sage-wellies','青色雨靴'],['berry-maryjanes','莓紫小皮鞋']],
    accessory: [['wheat-scarf','麦黄围巾'],['acorn-bag','橡果斜挎包'],['cherry-pin','樱桃胸针'],['lavender','薰衣草花束']],
  };
  const labels = {hat:'帽子',top:'上装',bottom:'下装',dress:'连体衣',shoes:'鞋子',accessory:'配饰'};
  const legacyKeys = {hat:'hat',top:'clothes',shoes:'shoes',accessory:'accessory'};
  const poses = {idle:'站',walk:'走',sit:'坐',sleep:'躺',up:'上楼',down:'下楼'};
  const defaults = () => Object.fromEntries(Object.keys(catalog).map(key => [key,'default']));
  const features = () => ({hair:null,face:null});
  function resolve(model, role) {
    const garments=defaults();
    for (const [slot,legacy] of Object.entries(legacyKeys)) {
      const index=model.outfits?.[role]?.[legacy];
      if(Number.isInteger(index) && catalog[slot][index])garments[slot]=catalog[slot][index][0];
    }
    Object.assign(garments,model.garments?.[role]);
    return {avatar:model.bodyAvatars?.[role]??model.avatars[role], garments, features:{...features(),...model.features?.[role]}};
  }
  function project(garments) {
    return Object.fromEntries(Object.entries(legacyKeys).map(([slot,legacy])=>{
      const index=catalog[slot].findIndex(([id])=>id===garments[slot]);
      return [legacy,index<0?null:index];
    }));
  }
  // Pivots refer to the cropped, painted patterns packed in home-tailoring.webp.
  const frames = {"trim0":[2,2,256,256],"trim2":[262,2,256,256],"hat3":[522,2,255,256],"trim3":[2,262,243,256],"hat2":[249,262,255,244],"hat0":[508,262,256,242],"coat3":[768,262,170,238],"hat1":[2,522,256,237],"coat1":[262,522,188,231],"body4":[454,522,155,230],"coat2":[613,522,148,228],"coat0":[765,522,152,226],"shoe1-0":[2,763,146,209],"shoe1-1":[152,763,142,209],"shoe2-0":[298,763,131,209],"shoe2-1":[433,763,159,209],"shoe3-0":[596,763,124,202],"shoe3-1":[724,763,124,202],"shoe0-0":[852,763,140,201],"shoe0-1":[2,976,121,201],"sleeve0":[127,976,75,178],"sleeve3":[206,976,76,178],"sleeve2":[286,976,76,171],"bag":[366,976,163,132],"body2":[533,976,100,112],"body3":[637,976,94,107],"body0":[735,976,79,95],"skirt1":[818,976,124,92],"leg2":[946,976,42,86],"leg0":[2,1181,42,83],"skirt5":[48,1181,114,76],"leg4":[166,1181,39,73],"arm1":[209,1181,39,72],"arm4":[252,1181,37,72],"arm0":[293,1181,41,71],"arm2":[338,1181,32,68],"skirt3":[374,1181,118,68],"arm3":[496,1181,38,65],"arm5":[538,1181,38,63],"body5":[580,1181,71,58],"body1":[655,1181,60,49],"foot0":[719,1181,49,34],"foot1":[772,1181,45,34],"foot3":[821,1181,46,32],"foot5":[871,1181,47,32],"foot4":[922,1181,52,31],"foot2":[2,1268,51,30]};
  const sources = {};
  let onLoad=()=>{};
  function sheet(name) {
    if(!sources[name]) {
      const image=new Image();
      sources[name]=image;
      image.onload=()=>onLoad();
      image.onerror=()=>{image.failedAt=Date.now();onLoad();};
      image.src='home-'+name+'.webp';
    }
    const image=sources[name];
    return image.complete && image.naturalWidth ? image : null;
  }
  function retry() {
    for(const [name,image] of Object.entries(sources))if(image.failedAt)delete sources[name];
    onLoad();
  }
  function hasFailure(){return Object.values(sources).some(image=>image.failedAt);}
  function texture(ctx,key,x,y,w,h,cut=0,end=1,mirror=false) {
    const im=sheet('tailoring'), r=frames[key];
    if(!im||!r)return false;
    ctx.save();
    if(mirror){ctx.translate(x+w,y);ctx.scale(-1,1);x=0;y=0;}
    ctx.drawImage(im,r[0],r[1]+cut*r[3],r[2],(end-cut)*r[3],x,y,w,h);
    ctx.restore();return true;
  }
  function shape(ctx,path,color,edge='#795c49',line=.42){
    const p=new Path2D(path);ctx.fillStyle=color;ctx.fill(p);
    if(edge){ctx.lineWidth=line;ctx.strokeStyle=edge;ctx.stroke(p);}
  }
  function ellipse(ctx,x,y,rx,ry,fill) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
  }
  function line(ctx,a,b,color,width) {
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function bone(ctx,start,end,paint){
    const dx=end[0]-start[0],dy=end[1]-start[1];
    ctx.save();ctx.translate(...start);ctx.rotate(-Math.atan2(dx,dy));
    paint(Math.hypot(dx,dy));ctx.restore();
  }
  function joints(avatar,pose,stride) {
    const small=avatar%2===1, seated=pose==='sit', stairs=pose==='up'||pose==='down';
    const gait=pose==='walk'||stairs ? stride:0;
    const hipY=seated?-23:-35, shoulderY=hipY-(small?23:24);
    const torsoWidth=small?18:21;
    const sides=[-1,1].map((side,i)=>{
      const swing=gait*side*(pose==='down'?-1:1);
      const hip=[side*(small?3.7:4.5),hipY];
      const ankle=[side*4.8+(seated?8+i:7*swing),-3.7-(stairs?Math.max(0,swing)*9:Math.max(0,swing)*2.8)];
      const knee=[(hip[0]+ankle[0])/2+(seated?7:stairs?Math.abs(swing)*4:Math.max(0,swing)*2),seated?-20:(hipY+ankle[1])/2-(pose==='down'?3:1)];
      const shoulder=[side*torsoWidth*.39,shoulderY+.8];
      const elbow=[shoulder[0]+side*2.8-swing*2.6,shoulderY+(seated?9.3:11.3)];
      const hand=[elbow[0]+(seated?5:side*.8)-swing*3.1,elbow[1]+(seated?4.8:9)];
      if(pose==='wave' && i===1){elbow[0]+=6;elbow[1]-=4;hand[0]=elbow[0]+2;hand[1]=elbow[1]-9;}
      return {hip,knee,ankle,shoulder,elbow,hand,side};
    });
    return {sides, hipY, shoulderY, torsoWidth};
  }
  function skinLimb(ctx,a,b,width){
    line(ctx,a,b,'#b18267',width+.6);line(ctx,a,b,'#f7caa7',width);
  }
  function paintedLimb(ctx,side,points,key,width,taper,color,portions=[0,.52,1]){
    for(let i=0;i<2;i++){
      bone(ctx,points[i],points[i+1],len=>{
        const w=width*(i?taper:1),overlap=.75;
        if(!key || !texture(ctx,key,-w/2,-overlap,w,len+overlap*2,portions[i],portions[i+1],side>0)){
          shape(ctx,`M ${-w*.47} -0.5 Q 0 -1.8 ${w*.47} -0.5 L ${w*.49} ${len+.45} Q 0 ${len+1.5} ${-w*.49} ${len+.45} Z`,color);
        }
      });
    }
  }
  function leg(ctx,l,a,bottom,full) {
    const [hx,hy]=l.hip, [kx,ky]=l.knee, [ax,ay]=l.ankle;
    const skin=ctx.createLinearGradient(kx-3,0,kx+3,0);
    skin.addColorStop(0,'#dea989');skin.addColorStop(.4,'#f7d0b0');skin.addColorStop(1,'#edbd99');
    shape(ctx,`M ${hx-3.5} ${hy} Q ${hx-4} ${(hy+ky)*.5} ${kx-2.5} ${ky}
      C ${kx-3} ${ky+4} ${ax-1.6} ${ay-2} ${ax-1.7} ${ay+.7}
      Q ${ax} ${ay+2} ${ax+2} ${ay+.5} Q ${ax+1.8} ${ay-3} ${kx+2.7} ${ky+2}
      Q ${kx+2.9} ${ky-.5} ${kx+2.5} ${ky-2} Q ${hx+3.4} ${hy+7} ${hx+3.5} ${hy} Z`,skin,'#ba9075',.28);
    let key=null, shorts=false, color='#465977';
    if(full==='indigo-overalls')color='#52637b';
    else if(bottom==='default' && a%2===0)key='leg'+a;
    else if(bottom==='linen-trousers')key='leg0';
    else if(bottom==='denim-shorts')shorts=true;
    else return;
    if(shorts){
      const end=[(l.knee[0]+l.hip[0])*.5,(l.knee[1]+l.hip[1])*.5];
      bone(ctx,l.hip,end,len=>{
        shape(ctx,`M -3.7 -1 L 3.7 -1 L 4.1 ${len} Q 0 ${len+1.2} -4.1 ${len} Z`,'#657796');
        line(ctx,[-3.5,len-1],[3.5,len-1],'#adb8be',.5);
      });
    }else paintedLimb(ctx,l.side,[l.hip,l.knee,l.ankle],key,9.8,.99,color);
  }
  function footwear(ctx,l,a,shoes,side,pose,stride){
    const [x,y]=l.ankle;
    ctx.save();ctx.translate(x,y);
    if(pose==='up'||pose==='down')ctx.rotate(l.side*stride*.13);
    const index=catalog.shoes.findIndex(([id])=>id===shoes);
    if(shoes===null){ellipse(ctx,.9,1.5,3.3,2,'#efbf99');ctx.restore();return;}
    if(index<0 && !['sleep','sit'].includes(pose)){
      shape(ctx,'M -2.28 -3 Q 0 -3.7 2.2 -3 L 2 1.2 Q 0 2 -2.25 1.2 Z','#f6e5cc','#c5ab90',.27);
      line(ctx,[-2.2,-2.45],[2.13,-2.45],'#d6bb9d',.32);
    }
    const boot=index===1||index===2,h=boot?11:index<0?6.3:7.8,w=index<0?10.9:10.2;
    const key=index<0?'foot'+a:'shoe'+index+'-'+Number((l.side*side)>0);
    if(!texture(ctx,key,-w*.48,3.7-h,w,h,0,1,side<0)){
      shape(ctx,'M -3 -4 Q 0 -5 2 -3 L 3 0 Q 7 0 6 2 Q 4 4 -3 3 Z','#887461');
    }
    ctx.restore();
  }
  function skirt(ctx,y,w,h,key,color,pose,stride) {
    const hem=pose==='sit'?w*1.25:w;
    if(key && texture(ctx,key,-hem/2,y,hem,h))return;
    ctx.save();ctx.translate(0,y);
    const drift=2*stride;
    shape(ctx,`M ${-w*.29} 0 Q 0 -1 ${w*.29} 0 Q ${w*.35} ${h*.55} ${hem*.53+drift} ${h*.91} Q 0 ${h*1.11} ${-hem*.54+drift} ${h*.91} Z`,color);
    for(let i=-2;i<=2;i++)line(ctx,[i*w*.10,1],[i*hem*.145+drift,h*.89],'#8f756c',.45);
    ctx.restore();
  }
  function arm(ctx,l,a,top,dress){
    skinLimb(ctx,l.shoulder,l.elbow,5.4);skinLimb(ctx,l.elbow,l.hand,4.2);
    const index=catalog.top.findIndex(([id])=>id===top);
    if(dress==='daisy-dress'){
      bone(ctx,l.shoulder,l.elbow,len=>shape(ctx,`M -2.8 -1 Q -5 2 -4 ${len*.63} Q 0 ${len*.83} 3.6 ${len*.58} Q 5 2 2.6 -1 Z`,'#f6e4b6'));
    }else if(!dress && top!==null && index!==1){
      const key=index<0?'arm'+a:'sleeve'+index;
      paintedLimb(ctx,l.side,[l.shoulder,l.elbow,l.hand],key,8,1,'#bbc6cc');
    }
    ellipse(ctx,l.hand[0],l.hand[1]+.8,2.35,2.45,'#b18971');
    ellipse(ctx,l.hand[0]+.2,l.hand[1]+.65,2.05,2.1,'#f7cfac');
  }
  function head(ctx,a,feature,shoulder,hat,acc,side){
    const hair=Number.isInteger(feature.hair)?feature.hair:a;
    const face=Number.isInteger(feature.face)?feature.face:a;
    const heads=sheet('head-layers'), scale=.284, neck=shoulder+1.6;
    ctx.save();ctx.translate(-.6,neck);
    const faceAxis=[184,188,188,199,186,196];
    const chin=[133,126,132,130,135,140];
    function layer(col,row) {
      if(heads)ctx.drawImage(heads,col*210,row*213,210,213,
        (78-faceAxis[col])*scale,-chin[col]*scale,210*scale,213*scale);
    }
    // The clean base head also closes the small exposed areas when mixing bangs and faces.
    ellipse(ctx,1,-13.8,13.6,13.6,'#f3c9a8');
    if(heads){layer(face,1);layer(hair,0);}
    else {
      ellipse(ctx,1,-22,16,10,['#594639','#826449','#85654e','#594438','#646373','#835c48'][hair]);
      for(const x of [-3,7]){ellipse(ctx,x,-11,1.5,2.1,'#553f39');ellipse(ctx,x+.3,-11.8,.48,.48,'#fff7e7');}
    }
    if(hat==='default' && hair===5)layer(hair,2);
    if(acc==='default' && (hair===1||hair===3))layer(hair,2);
    const index=catalog.hat.findIndex(([id])=>id===hat);
    if(index>=0){
      const w=[49,41,45,42][index],h=[29,21,34,29][index];
      // Bonnets wrap the back of the head. The shorter crown leaves both eyes visible.
      texture(ctx,'hat'+index,-w*.5,-38-(index===1?5:4),w,h,0,1,side<0 && index===3);
    }
    ctx.restore();
  }
  function draw(ctx,look,x,y,size,pose='idle',direction=1,stride=0){
    const a=look.avatar||0, g={...defaults(),...look.garments};
    for(const [slot,id] of Object.entries(g))if(id!==null&&id!=='default'&&!catalog[slot].some(([style])=>style===id))g[slot]='default';
    // If an entire sheet is unavailable, fall back as a unit to the original artwork
    // for this body. Keep the actual outfit intact so retry or reload can restore it.
    if(sources['head-layers']?.failedAt || sources.tailoring?.failedAt){
      const old=sheet(['sit','sleep'].includes(pose)?'seated':'people');
      if(old){
        const w=old.naturalWidth/3,h=old.naturalHeight/2;
        ctx.save();ctx.translate(x,y);ctx.scale(direction,1);
        if(pose==='sleep'){ctx.translate(size*.35,0);ctx.rotate(-1.34);}
        ctx.drawImage(old,a%3*w,Math.floor(a/3)*h,w,h,-size/2,-size,size,size);
        ctx.restore();return;
      }
    }
    const full=g.dress==='default'?null:g.dress;
    const rig=joints(a,pose,stride), {hipY,shoulderY,torsoWidth:w}=rig;
    ctx.save();ctx.translate(x,y);ctx.scale(direction*size/100,size/100);
    ctx.lineCap='round';ctx.lineJoin='round';
    if(pose==='sleep'){ctx.translate(37,-1);ctx.rotate(-1.34);}
    const [far,near]=rig.sides;
    const skirtKey=g.bottom==='default'&&a%2?'skirt'+a:g.bottom==='plum-pleats'?'skirt5':null;
    const isSkirt=full==='daisy-dress'||(!full&&skirtKey);
    // Rear hem, far limbs, body, near limbs, overlays. The rear hem widens over a seated thigh.
    if(isSkirt)skirt(ctx,hipY-.2,w+6,pose==='sit'?8:13,null,'#b2a19a',pose,stride);
    arm(ctx,far,a,g.top,full);
    for(const l of rig.sides){
      leg(ctx,l,a,full?null:g.bottom,full);
      footwear(ctx,l,a,g.shoes,direction,pose,stride);
    }
    // Skin and the separate modesty garments can both be seen with empty clothing slots.
    ctx.save();ctx.translate(0,shoulderY);
    shape(ctx,`M -3 -3 L 3 -3 L 4 0 Q ${w*.48} 0 ${w*.48} 4 L ${w*.32} 16 L ${w*.37} 23 Q 0 28 ${-w*.37} 23 L ${-w*.32} 16 L ${-w*.48} 4 Q ${-w*.45} 1 -4 0 Z`,'#f4c8a7');
    shape(ctx,`M ${-w*.38} 2 L -4.3 1 Q 0 5 4.3 1 L ${w*.39} 2 L ${w*.36} 20 Q 0 22 ${-w*.35} 20 Z`,'#f6e9d9','#cabbae');
    ctx.restore();
    shape(ctx,`M ${-w*.37} ${hipY-4} L ${w*.37} ${hipY-4} L ${w*.40} ${hipY+4} L 1 ${hipY+4} L 0 ${hipY+2} L -1 ${hipY+4} L ${-w*.4} ${hipY+4} Z`,'#e4d4c7','#c9b5a8');
    if(isSkirt)skirt(ctx,hipY-3,w+8,pose==='sit'?10:16,full?null:skirtKey,'#dbb570',pose,stride);
    if(full){
      ctx.save();ctx.translate(0,shoulderY);
      const fill=full==='indigo-overalls'?'#667993':'#e6c88b';
      shape(ctx,'M -7 1 L -4.5 0 L -4.2 4.5 L 4.2 4.5 L 4.5 0 L 7 1 L 6.6 10 L 7.7 23 Q 0 25 -7.7 23 L -6.6 10 Z',fill);
      for(const px of [-4.8,4.8])ellipse(ctx,px,5,.72,.72,'#cda362');
      if(full==='indigo-overalls')shape(ctx,'M -3 10 L 3 10 L 3 13 Q 0 16 -3 13 Z','#7889a3','#c2ad90');
      else for(const [px,py] of [[-3,9],[3,16],[-5,20],[2,7]]){for(let j=0;j<5;j++)ellipse(ctx,px+.69*Math.cos(j*1.257),py+.69*Math.sin(j*1.257),.57,.55,'#fff8df');ellipse(ctx,px,py,.35,.35,'#ac8150');}
      ctx.restore();
    }else if(g.top!==null){
      const i=catalog.top.findIndex(([id])=>id===g.top);
      const width=w*(i===1?.92:1.16),height=i<0&&a===1?24:27;
      if(!texture(ctx,i<0?'body'+a:'coat'+i,-width*.49,shoulderY-1.2,width,height)){
        shape(ctx,`M -6 ${shoulderY} Q 0 ${shoulderY+3} 6 ${shoulderY} L ${w*.52} ${hipY+2} Q 0 ${hipY+4} ${-w*.52} ${hipY+2} Z`,'#93a3b4');
      }
    }
    // The bag stays on the wearer's left hip. On a turn the strap and pouch pass behind the near arm.
    const bag=g.accessory==='acorn-bag'||(g.accessory==='default'&&a===4);
    const bagX=direction>0?-8:6;
    if(bag){line(ctx,[-bagX*.76,shoulderY],[bagX,hipY-1],'#835a3b',1.4);line(ctx,[-bagX*.76,shoulderY],[bagX,hipY-1],'#cc9b69',.64);}
    if(bag && direction<0)texture(ctx,'bag',bagX-4.4,hipY-3.8,9,9,0,1,true);
    arm(ctx,near,a,g.top,full);
    if(bag && direction>0)texture(ctx,'bag',bagX-4.4,hipY-3.8,9,9);
    if(g.accessory==='wheat-scarf')texture(ctx,'trim0',-9,shoulderY-2,17,17);
    if(g.accessory==='cherry-pin')texture(ctx,'trim2',direction>0?3:-7,shoulderY+4.5,5.6,6,0,1,direction<0);
    if(g.accessory==='lavender')texture(ctx,'trim3',near.hand[0]-1.6,near.hand[1]-11,9,12);
    head(ctx,a,look.features||{},shoulderY,g.hat,g.accessory,direction);
    ctx.restore();
  }
  return {catalog,labels,poses,resolve,project,defaults,features,draw,retry,hasFailure,onLoad:fn=>{onLoad=fn;}};
})();
