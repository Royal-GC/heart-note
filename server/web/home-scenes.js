'use strict';

// One continuous cutaway. World units are pixels at the artist's calibration
// size. Furniture, touch projection, residents and routes use the same planes.
window.HeartScenes=(()=>{
  // Positions are measured on the entire 971 x 1619 illustration. The two
  // floor edges, not the outer landscape, define the home camera's framing.
  const width=971,height=1619,top=0,bottom=height,roof=360,foundation=1160;
  function backdrop(c,image){c.drawImage(image,0,top,width,height);}
  const rooms={
    balcony:{floor:[33,1027,28,0,-1,28],focus:[98,1020],bounds:[0,815,174,1160],size:64,mark:[87,925],view:260,photo:[145,970,4]},
    kitchen:{floor:[248,1032,52,0,-11,28],spread:5.5,focus:[350,1000],bounds:[174,815,515,1160],size:71,mark:[347,883],view:357,photo:[351,967,3.8]},
    living:{floor:[550,1032,61,0,0,28],focus:[691,1006],bounds:[515,815,971,1160],size:74,mark:[672,869],view:429,photo:[678,963,3.6]},
    bedroom:{floor:[416,711,119,0,-9,20],spread:4,focus:[640,670],bounds:[359,478,971,815],size:79,mark:[646,552],view:453,photo:[643,650,3.48]},
    terrace:{floor:[38,698,55,0,-1,23],focus:[154,667],bounds:[0,456,359,815],size:71,mark:[146,577],view:319,photo:[165,620,3.64]},
  };
  const frames={living:[677,848,43,32],bedroom:[886,664,43,32],balcony:[99,996,36,26]};
  function project(place,x,y,z=0){
    const {floor:[ox,oy,xx,xy,yx,yy],spread=0}=rooms[place];
    return [ox+x*(xx+spread*y)+y*yx,oy+x*xy+y*yy-z];
  }
  function unproject(place,sx,sy){
    const {floor:[ox,oy,xx,xy,yx,yy],spread}=rooms[place];
    if(spread){
      const y=(sy-oy)/yy;
      return [(sx-ox-y*yx)/(xx+spread*y),y];
    }
    const det=xx*yy-xy*yx;
    return [((sx-ox)*yy-(sy-oy)*yx)/det,(xx*(sy-oy)-xy*(sx-ox))/det];
  }
  const link=(a,b)=>[a,b].sort().join('-');
  // From the first rounded nosing to the flush edge of the upper floor.
  // These are the centers of actual treads, traversed in reverse when descending.
  const treads=[1120,1099,1079,1059,1041,1024,1006,990,974,958,943,928,914,900,886,873,860,847,835,823,811,801];
  const stairs=treads.map(y=>[Math.round(915-(y-801)*.055),y]);
  function onStairs(x,y){return y>=791&&y<=1140&&x>=873-(y-801)*.165&&x<=958;}
  const links={
    'balcony-kitchen':{start:'balcony',focus:[198,1043],swing:[177,260],path:[[149,1091],[172,1077],[200,1061],[218,1053],[234,1072],[222,1115]],at:[208,1054],hit:[160,861,68,257],hidden:[154,216]},
    'kitchen-living':{start:'kitchen',focus:[506,1041],swing:[438,525],path:[[480,1117],[478,1084],[482,1054],[505,1069],[520,1083],[543,1094],[553,1123]],at:[485,1057],hit:[469,869,63,254],hidden:[485,541]},
    'bedroom-terrace':{start:'bedroom',focus:[346,701],swing:[302,407],path:[[404,757],[382,728],[355,728],[317,747],[286,754],[260,752]],at:[360,725],hit:[284,570,106,210],hidden:[270,378]},
    'bedroom-living':{start:'living',path:[[799,1132],[841,1144],[895,1141],...stairs,[910,787]],at:[897,950],hit:[813,781,151,363],labels:[[867,1119],[908,781]]}
  };
  // Every passage has a single hinge or stairwell in both directions.
  function course(from,to,stand,land,paused=null){
    const key=link(from,to),gate=links[key],backward=from!==gate.start;
    const steps=backward?[...gate.path].reverse():gate.path;
    const nodes=[project(from,...stand),...steps,project(to,...land)];
    const cumulative=[0];
    for(let i=1;i<nodes.length;i++){
      const dx=nodes[i][0]-nodes[i-1][0],dy=nodes[i][1]-nodes[i-1][1];
      cumulative.push(cumulative[i-1]+Math.max(.01,Math.hypot(dx,dy*1.32)));
    }
    const total=cumulative[cumulative.length-1],first=cumulative[1],last=cumulative[cumulative.length-2];
    // Only the shared section has a persistent offset. The two approaches can
    // move when furniture changes, so they must not shift a saved stair tread.
    const resume=paused?.gate===key;
    const offset=resume?paused.offset/1000:0;
    const start=resume?first+(backward?1-offset:offset)*(last-first):0;
    const length=total-start;
    const hinged=!!gate.focus;
    function marker(at){
      const fraction=Math.min(1,Math.max(0,(at-first)/(last-first)));
      return {gate:key,offset:Math.round(1000*(backward?1-fraction:fraction))};
    }
    function sample(t){
      // Don't start closing while the trailing shoulder is still in the doorway.
      const lead=hinged && !resume ? .24 : 0,tail=hinged ? .19 : 0;
      const progress=Math.min(1,Math.max(0,(t-lead)/(1-lead-tail)));
      const at=start+length*progress;
      let i=1;
      while(i<nodes.length-1 && cumulative[i]<at)i++;
      const a=nodes[i-1],b=nodes[i],ratio=(at-cumulative[i-1])/(cumulative[i]-cumulative[i-1]);
      const dy=b[1]-a[1],dx=b[0]-a[0];
      const climbing=stairs.includes(a)&&stairs.includes(b);
      const rise=climbing?Math.max(0,Math.min(1,(ratio-.08)/.78)):ratio;
      const gait=rise*rise*(3-2*rise);
      const x=a[0]+dx*ratio,y=a[1]+dy*(climbing?gait:ratio);
      const stop=marker(climbing?cumulative[ratio<.5?i-1:i]:at);
      if(hinged){
        const [left,right]=gate.hidden;
        if(x>left&&x<right){
          const safe=gate.path.filter(([u])=>u<=left||u>=right);
          const target=safe.reduce((a,b)=>Math.abs(a[0]-x)<=Math.abs(b[0]-x)?a:b);
          stop.offset=marker(cumulative[nodes.indexOf(target)]).offset;
        }
      }
      return {x,y,stop,
        pose:progress===1||t<lead?'idle':climbing?(backward?'down':'up'):'walk',climbing,
        yaw:Math.atan2(dx,dy*1.8),phase:climbing?(i-1+ratio)*Math.PI:at/17,
        gate:key,open:Math.max(0,Math.min(1,resume?1:(t-.105)/.225,(1-t)/.22))};
    }
    // A live turn uses the continuous clock. Only a persisted pause needs
    // converting from the shared (direction-independent) gate marker.
    function clockAt(marker){
      const u=marker.offset/1000;
      const t=(first+(backward?1-u:u)*(last-first))/total;
      return hinged?.24+.57*t:t;
    }
    return {sample,clockAt,length,nodes,hinged,stairs:key==='bedroom-living',remaining:length/total};
  }
  function standing(pause){
    const gate=links[pause?.gate];
    if(!gate)return null;
    const from=gate.start,to=pause.gate.split('-').find(place=>place!==from);
    const floor=(a,b)=>window.HeartGeometry.doors[a][b].map(n=>n/100);
    // Older clients may have stopped at an offset now covered by a new
    // wall. Resolve it once against this doorway, without rewriting a save.
    const at=mark=>course(from,to,floor(from,to),floor(to,from),mark).sample(0);
    let pose=at(pause);
    if(gate.focus&&pose.stop.offset!==pause.offset){pause=pose.stop;pose=at(pause);}
    return {...pose,from,to,progress:pause.offset/1000,pose:'idle',still:true,yaw:.18,phase:0};
  }
  function glow(c,x,y,r,inside,edge='#ffba4100',flat=1){
    c.save();c.translate(x,y);c.scale(1,flat);
    const halo=c.createRadialGradient(0,0,0,0,0,r);
    halo.addColorStop(0,inside);halo.addColorStop(1,edge);
    c.fillStyle=halo;c.fillRect(-r,-r,2*r,2*r);c.restore();
  }
  const lamps={bedroom:[855,597],living:[738,903],kitchen:[420,839]};
  const artNames={day:'manor',sunset:'manor-sunset',night:'manor-night'};
  const baseLight=mode=>mode==='morning'||mode==='afternoon'?'day':mode;
  function sunlight(c,mode,morning=Number(mode==='morning'),afternoon=Number(mode==='afternoon')){
    if(!morning&&!afternoon)return;
    c.save();c.globalCompositeOperation='screen';
    for(const [x,y,r] of [[115,746,140],[621,754,185],[345,1090,118],[675,1090,155]]){
      c.globalAlpha=morning*.41+afternoon*.55;
      glow(c,x+(morning-afternoon)*32,y,r,'#ffe7a145',undefined,.32);
    }
    c.restore();
  }
  function light(c,mode,now,lights={},sunset=Number(mode==='sunset'),night=Number(mode==='night'),
                 morning=Number(mode==='morning'),afternoon=Number(mode==='afternoon')){
    if(morning+afternoon>0){
      c.save();
      for(const [amount,start,end] of [[morning*.101,'#a1e6ff','#79a0e1'],[afternoon*.117,'#ffd276','#f58b31']]){
        if(!amount)continue;
        const tint=c.createLinearGradient(0,0,width,height);
        tint.addColorStop(0,start);tint.addColorStop(1,end);
        c.globalAlpha=amount;c.fillStyle=tint;c.fillRect(0,top,width,bottom-top);
      }
      c.restore();
    }
    const evening=sunset+night;
    // The sky, glazing, floors and lamp pools are already painted for the time of day.
    // Use only local bounced light. Never recolor a bounding box around the stairs.
    c.save();
    c.globalCompositeOperation='screen';
    if(evening)for(const [x,y] of [[428,597],[855,597],[617,903],[738,903],[296,1290],[700,1290]]){
      c.globalAlpha=night+sunset*.55;glow(c,x,y,33+night*15,'#ffc06461');
    }
    c.globalAlpha=1;
    for(const [room,[x,y]] of Object.entries(lamps)){
      if(!lights[room])continue;
      glow(c,x,y,113,'#fff2a58e');
      glow(c,x,y+113,128,'#ffc85471',undefined,.31);
    }
    const flame=now?Math.sin(now/133)*3+Math.cos(now/83)*2:0;
    c.globalAlpha=.45+evening*.55;
    glow(c,677,988,24+evening*31+flame,'#ff8f2a7c');
    c.globalAlpha=evening;
    if(evening)glow(c,677,1040,85+flame,'#ffac3940',undefined,.37);
    c.restore();
  }
  function path(c,points){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
  }
  const rail=[[816,1122],[820,1099],[823,1093],[823,1024],[819,1010],[826,999],[838,1002],
    [866,799],[864,779],[870,769],[879,774],[880,792],[874,830],[864,922],[840,1046],[839,1119]];
  const treadLeft=treads.map(y=>Math.round(878-(y-801)*.119));
  const treadRight=()=>951;
  const stairFace=treads.map((y,i)=>[treadLeft[i],y]).concat(treads.map(y=>[treadRight(y),y]).reverse());
  function stairDetails(c,model){
    const finish=model.fixtures?.['bedroom-living']||'oak',open=model.stairType==='open';
    if(!open&&finish==='oak')return;
    c.save();
    if(open){
      c.save();path(c,stairFace);c.clip();
      for(let i=1;i<treads.length;i++){
        const y=treads[i],dy=treads[i-1]-y;
        const depth=c.createLinearGradient(0,y,0,y+dy);
        for(const [position,alpha] of [[0,0],[.16,0],[.32,.58],[.54,.46],[.72,.28],[.92,0],[1,0]])
          depth.addColorStop(position,'rgba(40,18,12,'+alpha+')');
        c.fillStyle=depth;c.fillRect(816,y,142,dy);
      }
      c.restore();
    }
    if(finish!=='oak'){
      const sage=finish==='sage';
      // Tint the existing wood grain instead of drawing a second staircase.
      // No colored strokes can bridge the steps and the handrail.
      for(const area of [stairFace,rail]){
        c.save();path(c,area);c.clip();
        const side=area===rail;
        c.globalCompositeOperation='color';
        c.fillStyle=sage?'#839367':'#ffe4b5';
        c.globalAlpha=side?.84:.57;c.fillRect(812,762,147,382);
        c.globalCompositeOperation='source-over';
        c.globalAlpha=sage?(side?.21:.085):(side?.23:.13);
        c.fillRect(812,762,147,382);c.restore();
      }
    }
    c.restore();
  }
  // The painted doors stay untouched at rest. During a crossing only the
  // original leaf rotates, clipped to its real arch. The reveal looks back
  // into this same painting, so time and material cannot drift between rooms.
  const doors={
    'balcony-kitchen':{shape:'M202 1081V925 Q203 864 218 898 Q221 908 221 927 V1039Z',left:202,right:221,view:[72,880],hinges:[221]},
    'kitchen-living':{shape:'M477 1039V927 Q478 880 492 907 Q497 919 497 943 V1083Z',left:477,right:497,view:[589,886],hinges:[477]},
    'bedroom-terrace':{shape:'M335 752V647 C335 602 355 576 367 588 Q383 597 383 629 V714Z',left:335,right:383,view:[155,573],hinges:[335,383]}
  };
  for(const d of Object.values(doors))d.arch=new Path2D(d.shape);
  const masks={};
  for(const [gate,outline] of Object.entries({
    'balcony-kitchen':[[160,815],[191,815],[199,884],[199,1085],[185,1121],[185,1152],[160,1152]],
    'kitchen-living':[[497,815],[526,815],[526,1121],[530,1128],[530,1153],[505,1153],[505,1119],[497,1082]],
    'bedroom-terrace':[[270,589],[321,550],[357,546],[357,576],[345,580],[329,609],[329,755],[310,777],[310,794],[279,794],[283,599]],
    'bedroom-living':rail
  })){
    const mask=new Path2D();mask.rect(0,0,width,height);
    for(const [i,[x,y]] of outline.entries())i?mask.lineTo(x,y):mask.moveTo(x,y);
    mask.closePath();masks[gate]=mask;
  }
  function clipPassage(c,gate){if(masks[gate])c.clip(masks[gate],'evenodd');}
  function tint(c,arch,finish){
    if(finish==='oak')return;
    c.save();c.globalCompositeOperation='color';c.globalAlpha=.72;
    c.fillStyle=finish==='sage'?'#86ab7e':'#ffe6b2';c.fill(arch);
    c.globalCompositeOperation='source-over';c.globalAlpha=.22;c.fill(arch);c.restore();
  }
  function fixtures(c,model,crossings,image){
    for(const [key,d] of Object.entries(doors)){
      const finish=model.fixtures?.[key]||'oak';
      const open=crossings.reduce((n,p)=>p.gate===key?Math.max(n,p.still?1:p.open):n,0);
      if(!open){tint(c,d.arch,finish);continue;}
      const {left,right,arch,hinges,view:[vx,vy]}=d;
      c.save();c.clip(arch);
      const y=links[key].hit[1];
      const span=right-left,high=links[key].hit[3];
      c.drawImage(image,vx,vy,span,high,left,y,span,high);c.restore();
      const depth=c.createLinearGradient(left,0,right,0);
      depth.addColorStop(0,'#2a192386');depth.addColorStop(.52,'#42232819');depth.addColorStop(1,'#45231591');
      c.fillStyle=depth;c.fill(arch);
      for(const pin of hinges){
        const half=hinges.length===2,dir=pin===left?1:-1;
        const angle=open*Math.PI*.475,k=Math.cos(angle);
        c.save();c.translate(pin,0);
        c.transform(k,-dir*Math.sin(angle)*.35,0,1,0,0);c.translate(-pin,0);
        c.clip(arch);
        if(half){
          c.beginPath();c.rect(pin,0,dir*(right-left)*.5,height);c.clip();
        }
        c.drawImage(image,left,y,span,high,left,y,span,high);tint(c,arch,finish);
        c.fillStyle='rgba(62,31,18,'+open*.27+')';c.fill(arch);
        c.restore();
      }
    }
    stairDetails(c,model);
  }
  function motes(c,now,mode='day'){
    if(!now)return;
    c.save();c.globalCompositeOperation='screen';
    for(let i=1;i<=24;i++){
      const a=i*731.72+now/2300;
      const x=32+(i*197)%900+Math.cos(a)*14,y=490+(i*151)%660+Math.sin(a*.9)*17;
      c.globalAlpha=.18+.15*Math.sin(a*1.3);c.fillStyle=mode==='night'?'#ffe393':'#fff8c7';
      c.beginPath();c.arc(x,y,.85+i%3*.52,0,Math.PI*2);c.fill();
    }
    c.restore();
  }
  const rugArt=new Map(),loadingRugs=new Set();
  function paintRug(c,place,style){
    const spec=window.HeartGeometry.rugs[style];
    if(!spec?.rooms.includes(place))return;
    const textile=rugArt.get(style);
    if(!textile){
      if(!window.HomeResidents?.prepareRug||loadingRugs.has(style))return;
      loadingRugs.add(style);
      window.HomeResidents.prepareRug(style).then(image=>{
        rugArt.set(style,image);loadingRugs.delete(style);
        window.dispatchEvent(new CustomEvent('home-prop-ready'));
      }).catch(()=>{setTimeout(()=>loadingRugs.delete(style),10000);});
      return;
    }
    const [x,y]=spec.anchor;
    const center=project(place,x,y);
    const {floor:[,,xx,xy,yx,yy],spread=0}=rooms[place];
    const w=spec.width;
    const h=Math.min((4.04-y)*2,Math.max(place==='bedroom'?1.94:1.14,w*textile.height/textile.width));
    // Use the room's local floor axes so the edge follows the boards and tiles.
    c.save();c.transform(xx+spread*y,xy,yx+spread*x,yy,center[0],center[1]);
    c.shadowColor='#3e23094c';c.shadowBlur=3;c.shadowOffsetY=2;
    c.drawImage(textile,-w/2,-h/2,w,h);c.restore();
  }

  return {width,height,top,bottom,roof,foundation,backdrop,rooms,frames,artNames,baseLight,sunlight,project,unproject,stairs,onStairs,links,course,standing,light,lamps,fixtures,clipPassage,motes,paintRug};
})();
