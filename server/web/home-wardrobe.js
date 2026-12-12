'use strict';

// All coordinates in the rig are relative to the planted sole, in a 100-unit portrait.
// Front/back pieces are composed with their owner bone rather than pinned to the canvas.
window.HomeWardrobe = (function createWardrobe(sources = {}) {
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
  function head(ctx,a,feature,shoulder,hat,acc,side,asleep=false){
    const hair=Number.isInteger(feature.hair)?feature.hair:a;
    const face=Number.isInteger(feature.face)?feature.face:a;
    // Use the matching head on the jointed rig, including closed lids at rest.
    // Mixed faces, hairstyles and hats keep their independent painted layers.
    if(a<2 && hair===a && face===a && (hat==='default' || hat===null)) {
      const figures=sheet('figures');
      if(figures) {
        const plain=a===1 && acc!=='default';
        const col=plain ? Number(asleep) : a;
        const row=plain ? 2 : Number(asleep);
        const width=a===1 ? 48 : 46;
        ctx.drawImage(figures,col*384,600+row*384,384,384,
          -width/2,shoulder+2.2-width,width,width);
        return;
      }
    }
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
    if(heads){layer(face,asleep?3:1);layer(hair,asleep && hair===3 && heads.naturalHeight>=5*213?4:0);}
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
      const pillow=asleep?[.93,.85,.88,.77][index]:1;
      const slip=asleep?[-1.9,-1.1,.4,2.1][index]:0;
      texture(ctx,'hat'+index,-w*.5+slip,-38-(index===1?5:4),w,h*pillow,0,1,side<0 && index===3);
    }
    ctx.restore();
  }
  // Pillow space: X follows the mattress toward its foot, Y follows gravity.
  // Hip, shoulder, knee and ankle each have separate near/far anchors. The lower
  // cheek, elbow, hip and outside ankle rest on the contact line at Y = 0.
  function restingBody(avatar) {
    const narrow=avatar%2===1;
    return {
      neck:narrow?[-14,-11]:[-16,-12],
      far:{
        side:-1, shoulder:narrow?[-13,-13]:[-15,-15], elbow:[-22,-7], hand:[-28,-6],
        hip:[3,-11], knee:narrow?[19,-8.8]:[21,-9], ankle:narrow?[32,-4.8]:[35,-4.8],
      },
      near:{
        side:1, shoulder:narrow?[-12,-10]:[-14,-11], elbow:[-7,-3.6], hand:[-18,-2.7],
        hip:[6,-7.2], knee:narrow?[13.2,-18]:[14.8,-19.2], ankle:narrow?[26,-9.6]:[28,-10.5],
      },
    };
  }

  // Each station spans the back seam to the front seam. The fabric bends at
  // the rib cage, waist and hem; two affine triangles preserve its painted motif.
  function fabricPanel(ctx,stations,key,color) {
    const atlas=sheet('tailoring'), r=frames[key];
    if(!atlas || !r){
      ctx.beginPath();ctx.moveTo(...stations[0][0]);
      for(const [back] of stations.slice(1))ctx.lineTo(...back);
      for(const [,front] of [...stations].reverse())ctx.lineTo(...front);
      ctx.closePath();ctx.fillStyle=color;ctx.fill();return;
    }
    function triangle(p,q,t,top,bottom,lower){
      const corners=lower?[q,t,p]:[p,q,t];
      ctx.save();
      ctx.beginPath();ctx.moveTo(...corners[0]);ctx.lineTo(...corners[1]);ctx.lineTo(...corners[2]);ctx.closePath();ctx.clip();
      // Source triangles are (0,0),(1,0),(0,1) and (1,1),(0,1),(1,0).
      if(lower){
        ctx.transform(p[0]-q[0],p[1]-q[1],p[0]-t[0],p[1]-t[1],
          q[0]+t[0]-p[0],q[1]+t[1]-p[1]);
      }else ctx.transform(q[0]-p[0],q[1]-p[1],t[0]-p[0],t[1]-p[1],p[0],p[1]);
      ctx.drawImage(atlas,r[0],r[1]+r[3]*top,r[2],r[3]*(bottom-top),0,0,1,1);
      ctx.restore();
    }
    for(let i=0;i<stations.length-1;i++){
      const [a,b]=stations[i],[c,d]=stations[i+1];
      const t=i/(stations.length-1),u=(i+1)/(stations.length-1);
      triangle(a,b,c,t,u,false);triangle(d,c,b,t,u,true);
    }
  }

  const sleepTops = {
    'mist-jacket':   {hem:9, chest:8.6, waist:6.9, cuff:6.5, shade:'#788798'},
    'sage-vest':     {hem:5, chest:7.4, waist:5.8, cuff:0,   shade:'#879577'},
    'cable-cardigan':{hem:8, chest:8.1, waist:6.5, cuff:7.2, shade:'#d1c3ac'},
    'rose-cape':     {hem:12,chest:9.1, waist:8.3, cuff:7.5, shade:'#b07775'},
    'daisy-dress':   {hem:7, chest:7.6, waist:5.6, cuff:0,   shade:'#e5ca8c'},
    'indigo-overalls':{hem:8,chest:7.1, waist:6.3, cuff:0,   shade:'#62748b'},
    default:         {hem:8, chest:7.7, waist:6.2, cuff:6.2, shade:'#9ca9b5'},
  };
  function restingArm(ctx,l,avatar,top,dress,near) {
    skinLimb(ctx,l.shoulder,l.elbow,near?5.4:4.8);
    skinLimb(ctx,l.elbow,l.hand,near?4.1:3.8);
    if(dress==='daisy-dress'){
      const puff=[l.shoulder[0]+(l.elbow[0]-l.shoulder[0])*.7,l.shoulder[1]+(l.elbow[1]-l.shoulder[1])*.7];
      bone(ctx,l.shoulder,puff,len=>shape(ctx,`M -2.6 -1 Q -4 .6 -3.7 ${len-1} Q -1 ${len+2} 2.7 ${len} Q 4 1 2.5 -1 Z`,'#efdfaf'));
    }else if(!dress && top!==null){
      const fit=sleepTops[top],index=catalog.top.findIndex(([id])=>id===top);
      if(fit.cuff)paintedLimb(ctx,l.side,[l.shoulder,l.elbow,l.hand],index<0?'arm'+avatar:'sleeve'+index,
        fit.cuff*(near?1:.9),.82,fit.shade,[0,.58,1]);
    }
    ctx.save();ctx.translate(...l.hand);ctx.rotate(near?-.26:.28);
    ellipse(ctx,-1,0,3.1,1.85,'#b78266');ellipse(ctx,-.97,-.15,2.85,1.58,'#f4c9a6');
    line(ctx,[-2.8,.15],[-1.3,.54],'#d3a485',.32);ctx.restore();
  }
  function restingLeg(ctx,l,avatar,bottom,dress,near) {
    // Separate thigh and shin contours still meet when the near knee folds
    // towards the chest. The shin tapers into the outside edge of the ankle.
    bone(ctx,l.hip,l.knee,len=>shape(ctx,`M -3.7 -2 Q -4.4 ${len*.42} -2.6 ${len} Q 0 ${len+2.6} 2.8 ${len}
      Q 4.2 ${len*.38} 3.5 -2 Z`,near?'#f3c9a6':'#e9b99a','#b98e77',.28));
    bone(ctx,l.knee,l.ankle,len=>shape(ctx,`M -2.5 -1 Q -3.1 ${len*.38} -1.75 ${len+.55} Q 0 ${len+1.55} 1.9 ${len}
      Q 1.65 ${len*.68} 2.8 1 Q 1 -2.2 -2.5 -1 Z`,near?'#f3c9a6':'#e9b99a','#b98e77',.28));
    if(dress==='indigo-overalls' || (!dress&&(bottom==='linen-trousers'||(bottom==='default'&&avatar%2===0)))){
      const pattern=dress?'':bottom==='linen-trousers'?'leg0':'leg'+avatar;
      paintedLimb(ctx,l.side,[l.hip,l.knee,l.ankle],pattern,near?9.8:8.6,.77,'#61728b',[0,.55,1]);
      if(dress)line(ctx,[l.knee[0]+.8,l.knee[1]+2],[l.ankle[0]-.8,l.ankle[1]+2],'#bba98e',.42);
    }else if(!dress && bottom==='denim-shorts'){
      bone(ctx,l.hip,l.knee,len=>{
        shape(ctx,`M -4 -1 L 4 -1 Q 5 3 4.3 ${len*.64} L -4.1 ${len*.68} Z`,'#657796');
        line(ctx,[-3.4,len*.58],[4,len*.55],'#bcb6a8',.54);
      });
    }
  }
  const sleepFootFits=[
    {angle:-.75,w:8.8,h:6.1}, {angle:-.65,w:9.1,h:8.5},
    {angle:-.60,w:9.6,h:9.2}, {angle:-.82,w:8.8,h:6.2},
  ];
  function restingFoot(ctx,l,a,shoes,orientation) {
    const index=catalog.shoes.findIndex(([id])=>id===shoes);
    const fit=sleepFootFits[index]||{angle:-.72,w:9.1,h:5.8};
    ctx.save();ctx.translate(...l.ankle);ctx.rotate(fit.angle+(l.side<0?-.17:.05));
    if(shoes===null)shape(ctx,'M -1.8 -1 Q 1 -2 2 -.5 Q 4 .4 5.1 2 Q 4.9 3.8 2 4 Q -.8 3 -2 1 Z','#f3c8a5');
    else {
      const key=index<0?'foot'+a:'shoe'+index+'-'+Number(l.side*orientation>0);
      if(!texture(ctx,key,-fit.w*.30,-fit.h*.48,fit.w,fit.h,0,1,orientation<0))
        shape(ctx,'M -2 -2 Q 1 -3.5 2 -1 L 4 0 Q 7 1 6 3 Q 3 4 -2 2 Z','#947f69');
    }
    ctx.restore();
  }
  function reclining(ctx,look,g,orientation) {
    const a=look.avatar||0, r=restingBody(a), {far,near,neck}=r;
    const dress=g.dress==='default'?null:g.dress, small=a%2===1;
    const skirtKey=g.bottom==='plum-pleats'?'skirt5':(small && g.bottom==='default'?'skirt'+a:null);
    const skirt=dress==='daisy-dress'||(!dress&&skirtKey);
    const waist=small?3.5:5, length=dress?18:(g.bottom==='plum-pleats'?15.8:14.2);
    const hip=near.hip,foldEnd=waist+length;
    if(skirt)shape(ctx,`M ${waist-4} -13 Q 12 -19 ${foldEnd+1} -17 L ${foldEnd+2} -8
      Q 14 -3 ${waist} -4 Z`,dress?'#be9f63':'#968497','#8e7867');
    restingArm(ctx,far,a,g.top,dress,false);
    restingLeg(ctx,far,a,g.bottom,dress,false);restingFoot(ctx,far,a,g.shoes,orientation);
    restingLeg(ctx,near,a,g.bottom,dress,true);restingFoot(ctx,near,a,g.shoes,orientation);
    const depth=small?5.7:6.7;
    const body=[[[-15,-12-depth],[-14,-9+depth]],[[-8,-12-depth],[-8,-7+depth]],
      [[0,-10-depth],[0,-7+depth]],[[hip[0],-8-depth],[hip[0]+1,-7+depth]]];
    fabricPanel(ctx,body,null,'#faead8');
    if(!dress && g.bottom===null)
      shape(ctx,'M 0 -13 Q 3 -15 8 -12 L 10 -8 L 12 -4 Q 8 -1.6 4 -1.6 L 0 -4 Z','#e3d2c2','#beaa99');
    if(skirt){
      // Compressed back pleats and a longer near hem lie over the upper knee.
      // Leave the folded calf and its shoe free to emerge below the hem.
      const stations=[[[waist-2,-13],[waist-3,-3]],[[waist+2,-15],[waist+1,-1.9]],
        [[foldEnd-5,near.knee[1]-4.2],[foldEnd-6,-1.3]],[[foldEnd,near.knee[1]-3.4],[foldEnd+1,-1.6]]];
      fabricPanel(ctx,stations,dress?null:skirtKey,dress?'#e2c38a':'#8c8196');
      for(let i=0;i<3;i++)line(ctx,[waist+3,-11+i*2.8],[foldEnd-.6,-13+i*4],'#a38a731f',.9);
      if(dress)line(ctx,[foldEnd-.5,-16],[foldEnd+1,-2.2],'#f7e7bd',.85);
    }
    const fit=sleepTops[dress||g.top]||sleepTops.default;
    const hem=dress?7:fit.hem, chest=fit.chest*(small?.86:1);
    const top=[[[neck[0]+.4,-12-chest*.58],[neck[0]+1,-8+chest*.5]],
      [[-10,-12-chest],[-9,-8+chest*.76]],[[-2,-11-fit.waist],[-2,-7+fit.waist*.74]],
      [[hem,-10-fit.waist],[hem+1,-7+fit.waist*.87]]];
    if(dress){
      fabricPanel(ctx,top,null,dress==='indigo-overalls'?'#62748b':'#e5ca8c');
      if(dress==='indigo-overalls'){
        shape(ctx,'M -8 -14 L -3 -14 L -2 -9 Q -5 -8.4 -8 -10 Z','#75859a','#c2aa8e',.45);
        line(ctx,[-13,-14.5],[-8,-13.5],'#bfae8e',.6);
      }else for(const [x,y] of [[-9,-12],[1,-8],[6,-11],[12,-7],[17,-12]]){
        for(let j=0;j<5;j++)ellipse(ctx,x+.73*Math.cos(j*1.257),y+.73*Math.sin(j*1.257),.60,.53,'#fff5dc');
        ellipse(ctx,x,y,.32,.32,'#a78550');
      }
    }else if(g.top!==null){
      const index=catalog.top.findIndex(([id])=>id===g.top);
      fabricPanel(ctx,top,index<0?'body'+a:'coat'+index,fit.shade);
    }
    const bag=g.accessory==='acorn-bag'||(g.accessory==='default'&&a===4);
    if(bag){
      line(ctx,[-12,-14],[3,-3],'#865e43',1.4);
      line(ctx,[-12,-14],[3,-3],'#caa074',.55);
      texture(ctx,'bag',1,orientation>0?-8:-12,9,7.4,0,1,orientation<0);
    }
    // Hang the scarf ends against the chest, with the lapel and near arm in front.
    if(g.accessory==='wheat-scarf'){ctx.save();ctx.translate(-12,-11);ctx.rotate(-1);texture(ctx,'trim0',-5,-6,12,12);ctx.restore();}
    if(g.accessory==='cherry-pin')texture(ctx,'trim2',-7,orientation>0?-12:-15,4.5,4.8,0,1,orientation<0);
    ctx.save();ctx.translate(...neck);
    ctx.rotate(small?-1.02:-1.08);ctx.scale(.94,.92);
    head(ctx,a,look.features||{},-1.6,g.hat,g.accessory,orientation,true);
    ctx.restore();
    restingArm(ctx,near,a,g.top,dress,true);
    if(g.accessory==='lavender'){
      ctx.save();ctx.translate(...near.hand);ctx.rotate(-.85);
      texture(ctx,'trim3',-1.2,-9.3,8.2,10.6);ctx.restore();
    }
  }
  function draw(ctx,look,x,y,size,pose='idle',direction=1,stride=0){
    const a=look.avatar||0, g={...defaults(),...look.garments};
    for(const [slot,id] of Object.entries(g))if(id!==null&&id!=='default'&&!catalog[slot].some(([style])=>style===id))g[slot]='default';
    // Only the two unchanged standing looks match the full Tripo captures.
    // The other poses and all edits still go through the existing outfit rig.
    if(pose==='idle' && a<2 && (look.features?.hair??a)===a && (look.features?.face??a)===a &&
        Object.values(g).every(item=>item==='default')) {
      const figures=sheet('figures');
      if(figures) {
        ctx.save();ctx.translate(x,y);ctx.scale(direction,1);
        ctx.drawImage(figures,a*384,0,384,600,-size*.32,-size*.995,size*.64,size);
        ctx.restore();return;
      }
    }
    // If an entire sheet is unavailable, fall back as a unit to the original artwork
    // for this body. Keep the actual outfit intact so retry or reload can restore it.
    if(pose!=='sleep' && (sources['head-layers']?.failedAt || sources.tailoring?.failedAt)){
      const old=sheet(['sit','sleep'].includes(pose)?'seated':'people');
      if(old){
        const w=old.naturalWidth/3,h=old.naturalHeight/2;
        ctx.save();ctx.translate(x,y);ctx.scale(direction,1);
        ctx.drawImage(old,a%3*w,Math.floor(a/3)*h,w,h,-size/2,-size,size,size);
        ctx.restore();return;
      }
    }
    const full=g.dress==='default'?null:g.dress;
    ctx.save();ctx.translate(x,y);ctx.scale(direction*size/100,size/100);
    ctx.lineCap='round';ctx.lineJoin='round';
    if(pose==='sleep'){
      // Sleep has its own anatomy even during resource recovery. The vector base
      // supplies missing paint until the failed sheet is retried.
      reclining(ctx,{...look,avatar:a},g,direction);
      ctx.restore();return;
    }
    const rig=joints(a,pose,stride), {hipY,shoulderY,torsoWidth:w}=rig;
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
  return {forPortrait:createWardrobe,catalog,labels,poses,resolve,project,defaults,features,draw,retry,hasFailure,onLoad:fn=>{onLoad=fn;}};
})();
