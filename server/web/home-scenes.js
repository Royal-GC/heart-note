'use strict';

// One continuous cutaway. World units are pixels at the artist's calibration
// size. Furniture, touch projection, residents and routes use the same planes.
window.HeartScenes=(()=>{
  const width=1672,height=941;
  // The side walls of the kitchen meet the front posts at x=518 and x=1055.
  // Its tiles widen towards us. All other rooms remain affine floor planes.
  const rooms={
    balcony:{floor:[99,567,87,0,-3,47],focus:[260,618],bounds:[0,397,481,788],size:110,mark:[300,491],view:412,photo:[278,588,2.75]},
    kitchen:{floor:[667,620,60,0,-29,40],spread:14.5,focus:[787,609],bounds:[481,396,1083,790],size:111,mark:[790,493],view:475,photo:[788,599,2.42]},
    living:{floor:[1116,607,75,-.2,0,39],focus:[1264,624],bounds:[1083,397,1443,790],size:115,mark:[1255,453],view:387,photo:[1261,607,2.85]},
    bedroom:{floor:[932,298,134,0,-1,18],focus:[1184,281],bounds:[846,129,1616,382],size:106,mark:[1163,214],view:396,photo:[1166,246,2.68]},
    terrace:{floor:[80,268,149,0,-3,25],focus:[378,264],bounds:[6,128,846,393],size:105,mark:[390,191],view:431,photo:[395,232,2.57]},
  };
  const frames={living:[1259,436,57,42],bedroom:[1488,244,66,48],balcony:[307,534,57,42]};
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
  const stairs=[[1557,690],[1558,666],[1559,645],[1561,624],[1563,603],[1564,584],
    [1565,565],[1565,547],[1563,530],[1560,513],[1556,497],[1551,481],[1544,465],
    [1537,450],[1529,435],[1519,421],[1509,407],[1497,393],[1487,380]];
  const spans=[89,89,82,75,71,68,64,62,60,58,56,54,54,56,56,57,58,58,59];
  function onStairs(x,y){
    if(y<374||y>710)return false;
    let i=0;
    while(i<stairs.length-1 && y<(stairs[i][1]+stairs[i+1][1])/2)i++;
    return Math.abs(x-stairs[i][0])<=spans[i]+5;
  }
  const links={
    'balcony-kitchen':{start:'balcony',focus:[561,600],path:[[450,674],[479,675],[532,678],[580,680],[591,701],[586,747]],at:[588,682],hit:[559,460,57,245]},
    'kitchen-living':{start:'kitchen',focus:[1000,600],path:[[986,748],[974,715],[982,688],[1031,689],[1085,690],[1110,691],[1117,713],[1125,746]],at:[982,694],hit:[951,458,60,261]},
    'bedroom-terrace':{start:'bedroom',focus:[824,270],path:[[928,349],[895,346],[846,338],[800,330],[739,326],[659,325]],at:[846,338],hit:[791,190,110,174]},
    'bedroom-living':{start:'living',path:[[1422,744],[1491,734],[1550,715],...stairs,[1485,368]],at:[1564,546],hit:[1420,374,244,338]}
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
      if(key==='bedroom-terrace'&&x>667&&x<834){
        const target=x<753?659:846;
        stop.offset=marker(cumulative[nodes.findIndex(p=>p[0]===target)]).offset;
      }else if(hinged&&key!=='bedroom-terrace'){
        // The front cut of the wall is opaque. If stopped behind it, settle
        // on the closest visible side, never inside the thickness of the wall.
        const left=key==='balcony-kitchen';
        if(left?x>466&&x<577:x>991&&x<1099){
          const target=left?(x<517?450:580):(x>1046?1110:982);
          const index=nodes.findIndex(p=>p[0]===target);
          if(index>0)stop.offset=marker(cumulative[index]).offset;
        }
      }
      return {x,y,stop,
        pose:progress===1||t<lead?'idle':climbing?(backward?'down':'up'):'walk',climbing,
        yaw:Math.atan2(dx,dy*1.8),phase:climbing?(i-1+ratio)*Math.PI:at/17,
        gate:key,open:Math.max(0,Math.min(1,resume?1:(t-.105)/.225,(1-t)/.22))};
    }
    return {sample,length,nodes,hinged,stairs:key==='bedroom-living',remaining:length/total};
  }
  function standing(pause){
    const gate=links[pause?.gate];
    if(!gate)return null;
    const from=gate.start,to=pause.gate.split('-').find(place=>place!==from);
    const floor=(a,b)=>window.HeartGeometry.doors[a][b].map(n=>n/100);
    const pose=course(from,to,floor(from,to),floor(to,from),pause).sample(0);
    // Migrate a pause from the old balcony opening out of the new front post.
    if(pause.gate==='bedroom-terrace'&&pose.stop.offset!==pause.offset)
      return standing(pose.stop);
    return {...pose,from,to,progress:pause.offset/1000,pose:'idle',still:true,yaw:.18,phase:0};
  }
  function glow(c,x,y,r,inside,edge='#ffba4100',flat=1){
    c.save();c.translate(x,y);c.scale(1,flat);
    const halo=c.createRadialGradient(0,0,0,0,0,r);
    halo.addColorStop(0,inside);halo.addColorStop(1,edge);
    c.fillStyle=halo;c.fillRect(-r,-r,2*r,2*r);c.restore();
  }
  const lamps={bedroom:[1391,216],living:[1333,450],kitchen:[789,551]};
  const artNames={day:'manor',sunset:'manor-sunset',night:'manor-night'};
  const baseLight=mode=>mode==='morning'||mode==='afternoon'?'day':mode;
  // Keep the ground floor on its original WebP. All three new upper scenes
  // share one sheet, with edge padding to avoid sampling an adjacent sky.
  const upperOutline=new Path2D('M0 0H1672V374H1396V384H0Z');
  function upstairs(c,sheet,mode){
    const m=c.getTransform();
    if(m.f+384*m.d<=0||!sheet)return;
    const weights=typeof mode==='string'
      ?['day','sunset','night'].map(key=>Number(baseLight(mode)===key))
      :[mode.morning+mode.afternoon,mode.sunset,mode.night];
    c.save();c.clip(upperOutline);
    let total=0;
    for(let i=0;i<3;i++){
      if(!weights[i])continue;
      total+=weights[i];c.globalAlpha=weights[i]/total;
      c.drawImage(sheet,0,4+392*i,i===2?1671:1672,384,0,0,width,384);
    }
    c.restore();
  }
  // Project window panes and the balustrade onto the floor before placing furniture.
  // Both daylight phases use the same detailed cutaway, so the geometry stays fixed.
  function sunlight(c,mode,morning=Number(mode==='morning'),afternoon=Number(mode==='afternoon')){
    if(!(morning+afternoon))return;
    c.save();
    for(const [weight,early] of [[morning,true],[afternoon,false]]){
      if(weight<=0)continue;
      const direction=early?1:-1;
      c.globalAlpha=weight;
      c.globalCompositeOperation='source-over';
      // The lake reflects the low sun. Disperse the cool morning haze by noon.
      c.save();
      path(c,[[0,0],[873,0],[833,113],[693,209],[693,381],[0,381]]);
      c.clip();
      const sky=c.createLinearGradient(0,0,0,400);
      sky.addColorStop(0,early?'#a1e4ff1e':'#ffb14120');
      sky.addColorStop(.49,early?'#cdf6ff45':'#ffce621b');
      sky.addColorStop(1,early?'#cdf6ff00':'#ffce6200');
      c.fillStyle=sky;c.fillRect(0,0,920,400);
      c.globalCompositeOperation='screen';
      glow(c,early?215:640,early?136:83,early?202:254,early?'#fff6d2c8':'#ffcf63bb',undefined,.85);
      glow(c,early?240:602,249,161,early?'#feffdc91':'#ffd2677e',undefined,.24);
      c.restore();
      c.globalCompositeOperation='screen';
      // Draw narrow shafts from the actual windows. The curtains, furniture and
      // residents are painted after this layer so that the room stays legible.
      for(const [x,y,w,h,drift] of [[1095,165,139,178,81],[736,466,104,222,85],
        [1112,451,46,197,66],[1359,451,46,197,66]]){
        c.save();c.translate(x,y);
        c.transform(1,0,direction*drift/h,1,0,0);
        const beam=c.createLinearGradient(0,0,0,h);
        beam.addColorStop(0,early?'#fffbe500':'#fffacb00');
        beam.addColorStop(.24,early?'#ffffd831':'#ffcf5936');
        beam.addColorStop(.69,early?'#fffde91f':'#ffb54624');
        beam.addColorStop(1,'#fff0b600');
        c.fillStyle=beam;
        c.fillRect(0,0,w*.37,h);
        c.fillRect(w*.42,0,w*.13,h);
        c.fillRect(w*.59,0,w*.41,h);
        c.restore();
      }
      // Sunset and night keep their own painted shadows and window reflections.
      for(const [x,y,w,h,panes,rows] of [[168,261,521,early?107:69,22,1],
        [1091,294,162,early?79:61,9,4],[1124,604,73,102,4,3],
        [1335,604,72,102,4,3],[684,623,204,104,8,3]]){
        c.save();
        if(rows===1){c.beginPath();c.rect(56,259,642,121);c.clip();}
        c.translate(x,y);
        const shear=direction*(x===168?.74:x===684?.6:.93);
        c.transform(1,0,shear,1,0,0);
        const sun=c.createLinearGradient(0,0,0,h);
        sun.addColorStop(0,early?'#fffdcd10':'#ffb82c0b');
        sun.addColorStop(.28,early?'#fffbc638':'#ffc03d47');
        sun.addColorStop(.83,early?'#fffdc424':'#ffbd4328');
        sun.addColorStop(1,'#fff6bb00');
        c.fillStyle=sun;
        for(let i=0;i<panes;i++)for(let j=0;j<rows;j++){
          c.fillRect(i*w/panes,j*h/rows,w/panes-(rows===1?8:1.8),h/rows-1.8);
        }
        c.restore();
      }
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
        c.globalAlpha=amount;c.fillStyle=tint;c.fillRect(0,0,width,height);
      }
      c.restore();
    }
    const evening=sunset+night;
    // The sky, glazing, floors and lamp pools are already painted for the time of day.
    // Use only local bounced light. Never recolor a bounding box around the stairs.
    c.save();
    c.globalCompositeOperation='screen';
    if(evening)for(const [x,y] of [[1391,216],[1185,450],[1333,450]]){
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
    glow(c,1258,555,24+evening*31+flame,'#ff8f2a7c');
    c.globalAlpha=evening;
    if(evening)glow(c,1257,616,85+flame,'#ffac3940',undefined,.37);
    c.restore();
  }
  function path(c,points){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
  }
  function layer(c,image,outline){
    c.save();path(c,outline);c.clip();c.drawImage(image,0,0,width,height);c.restore();
  }
  const rail=[[1434,674],[1439,667],[1439,608],[1435,605],[1435,595],[1446,591],[1440,579],
    [1445,546],[1454,542],[1462,546],[1468,559],[1474,563],[1484,527],[1482,483],[1465,439],
    [1437,402],[1401,379],[1419,377],[1445,395],[1473,425],[1491,460],[1500,495],[1501,528],
    [1495,570],[1482,606],[1465,642],[1464,673],[1469,677],[1466,681]];
  const stairStops=[
    // Inner edges of each painted riser. Upper treads are straight, lower ones fan out.
    [1467,678,1627,700,6],[1470,661,1628,675,5],[1480,641,1629,653,4],
    [1489,620,1630,629,3],[1496,600,1627,605,2],[1502,582,1631,585,2],
    [1506,564,1627,566,1],[1506,547,1622,548,1],[1504,529,1616,530,1],
    [1502,512,1610,513,0],[1498,496,1603,496,0],[1494,480,1596,480,0],
    [1488,464,1589,464,0],[1481,450,1580,450,0],[1473,435,1572,435,0],
    [1464,420,1564,420,0],[1451,407,1556,407,0],[1439,394,1546,394,0],[1426,381,1538,381,0]
  ];
  function stairDetails(c,model){
    const finish=model.fixtures?.['bedroom-living']||'oak',open=model.stairType==='open';
    if(!open&&finish==='oak')return;
    c.save();
    const trim=finish==='sage'?'#607859':finish==='cream'?'#ffecc2':'#ffd08c';
    for(let i=1;i<stairStops.length;i++){
      const [l,y,r,z,bend]=stairStops[i];
      const line=d=>{c.beginPath();c.moveTo(l,y+d);c.quadraticCurveTo((l+r)/2,(y+z)/2+bend+d,r,z+d);};
      if(open){
        // A short recessed lip following each riser, always behind the resident's shoes.
        const gap=Math.min(6,(stairStops[i-1][1]-y)*.35);
        c.lineWidth=gap;c.strokeStyle='#371d15ac';line(gap*.5+1.8);c.stroke();
      }
      c.lineWidth=finish==='oak'?.75:1.9;c.strokeStyle=trim;line(.35);c.stroke();
    }
    if(finish!=='oak'){
      c.lineCap='round';
      c.beginPath();c.moveTo(1414,379);c.bezierCurveTo(1476,415,1513,497,1477,578);
      c.lineWidth=4.2;c.strokeStyle=trim;c.stroke();
      c.lineWidth=.9;c.strokeStyle='#fff6d1';c.stroke();
    }
    c.restore();
  }
  const doors={
    'balcony-kitchen':{hinge:610.1,base:658.2,tip:562,foot:704,arch:'M562 704 L560 515 C560 488 574 465 586 465 C601 465 610 490 610 509 L610 658 Z',
      reveal:[70,2,274,1250,558,463,54,243],rim:'#335040',side:-1,
      near:[[478,395],[556,395],[559.9,540],[559.9,642],[565,645],[565,706],[518,773],[518,787],[474,787],[474,752],[480,745],[480,402]]},
    'kitchen-living':{hinge:959.1,base:665,tip:1004.7,foot:718,arch:'M959 665 L959 507 C959 485 970 467 981 467 C994 467 1004 493 1004 514 L1005 718 Z',
      reveal:[3,14,235,1324,957,465,49,255],rim:'#843f18',side:1,
      near:[[1005,398],[1085,398],[1085,750],[1090,755],[1090,786],[1050,786],[1050,771],[1005,721]]}
  };
  const finishes={sage:['#39523f','#91b483'],cream:['#a77645','#fff2cd'],oak:['#6f381d','#cf8840']};
  function panelPath(info){
    return info.path||(info.path=new Path2D(info.arch));
  }
  function doorway(c,info,views,sky){
    const glass=info.side<0,view=glass?views.garden:views.living;
    const shape=panelPath(info);
    c.save();c.clip(shape);
    const [x,...rest]=info.reveal;
    let total=0;
    for(const [i,w] of [1-sky.night-sky.sunset,sky.sunset,sky.night].entries()){
      if(w<=0)continue;
      total+=w;c.globalAlpha=w/total;
      c.drawImage(view,Math.round(i*view.naturalWidth/3)+x,...rest);
    }
    c.globalAlpha=1;
    const shade=c.createLinearGradient(info.hinge,0,info.tip,0);
    shade.addColorStop(0,'#35160078');shade.addColorStop(.19,'#35160008');
    shade.addColorStop(.75,'#29140a00');shade.addColorStop(1,'#29140a51');
    c.fillStyle=shade;c.fill(shape);c.restore();
    // Keep the timber casing sharp even when the door is seen edge-on.
    c.save();c.lineJoin='round';
    const arch=info.casing||(info.casing=new Path2D(info.arch.slice(0,-2)));
    const colors=glass?['#364223','#6a743a','#a5ab63','#536034']:['#733512','#bb6927','#f2ab57','#a75518'];
    for(const [j,size] of [7.3,6.35,4.65,3.7].entries()){
      c.lineWidth=size;c.strokeStyle=colors[j];c.stroke(arch);
    }
    c.lineWidth=1.3;c.strokeStyle='#642e15';c.beginPath();
    c.moveTo(info.hinge,info.base);c.lineTo(info.tip,info.foot);c.stroke();
    c.lineWidth=.65;c.strokeStyle='#ffdea1';c.translate(0,-.95);c.stroke();c.restore();
  }
  // One 1:1 source texel for every point in the two independent front
  // elevations. No room pixels or previously projected frame are used for the
  // leaf. The window lights are actual holes: whatever is behind them stays put.
  const leafW=510,leafH=1198;
  const surfaces=new WeakMap();
  function makeCanvas(w,h){
    const tile=document.createElement('canvas');tile.width=w;tile.height=h;return tile;
  }
  function doorFace(art,info,finish){
    let pair=surfaces.get(art);
    if(!pair){pair=new Map();surfaces.set(art,pair);}
    const glass=info.side<0;
    const saved=pair.get(info);
    if(saved?.finish===finish)return saved;
    const left=glass?659:78,top=26;
    const face=makeCanvas(leafW,leafH),brush=face.getContext('2d');
    const arch=new Path2D();
    arch.moveTo(0,leafH);arch.lineTo(0,255);arch.arc(255,255,255,Math.PI,2*Math.PI);
    arch.lineTo(leafW,leafH);arch.closePath();
    brush.save();brush.clip(arch);
    brush.drawImage(art,left,top,leafW,leafH,0,0,leafW,leafH);
    if(finish!=='oak'){
      const [edge,faceColor]=finishes[finish];
      brush.fillStyle=faceColor;brush.globalAlpha=finish==='sage'?.43:.37;brush.fill(arch);
      brush.globalAlpha=1;brush.strokeStyle=edge;brush.lineWidth=10;brush.stroke(arch);
      brush.strokeStyle=faceColor;brush.lineWidth=5;brush.stroke(arch);
    }
    if(glass){
      const panes=new Path2D(
        'M719 263 Q725 194 775 143 L878 263Z M784 127 Q839 84 902 84 L902 255Z '+
        'M926 84 Q991 85 1043 126 L926 255Z M1052 143 Q1101 192 1109 263 L949 263Z');
      for(const [x1,x2] of [[714.5,894],[933,1112.5]]){
        for(const [y1,y2] of [[304,477.5],[509,680],[712,883],[916,1103]]){
          panes.rect(x1,y1,x2-x1,y2-y1);
        }
      }
      brush.translate(-left,-top);brush.clip(panes);
      brush.clearRect(left,top,leafW,leafH);
      const gleam=brush.createLinearGradient(695,266,1190,602);
      for(const [at,alpha] of [[0,.08],[.28,.02],[.29,.17],[.335,.13],[.34,.02],[.39,.02],[.40,.11],[.425,.04],[1,.01]]){
        gleam.addColorStop(at,'rgba(232,252,255,'+alpha+')');
      }
      brush.fillStyle=gleam;brush.fillRect(left,top,leafW,leafH);
    }
    brush.restore();
    brush.strokeStyle=glass?'#31442a':'#693211';brush.lineWidth=4;brush.stroke(arch);
    const surface={finish,face,projection:makeCanvas(leafW,leafH),signature:'',columns:[]};
    pair.set(info,surface);return surface;
  }
  function sampleFace(panel,screenWidth){
    // A narrow angled panel needs horizontal antialiasing without reducing
    // the vertical detail of the carvings. Each level is derived solely
    // from the current projection, never from the preceding animation frame.
    let source=panel.projection;
    for(let i=0;source.width>Math.max(10,screenWidth*2.15);i++){
      const w=Math.round(source.width/2);
      const level=panel.columns[i]??=makeCanvas(w,leafH);
      if(level.signature!==panel.signature){
        const g=level.getContext('2d');
        g.clearRect(0,0,w,leafH);g.drawImage(source,0,0,w,leafH);
        level.signature=panel.signature;
      }
      source=level;
    }
    return source;
  }
  function paintLeaf(c,art,info,finish,dx,dy,si,sky){
    const {hinge,base,side}=info,glass=side<0;
    const span=Math.abs(dx),dir=Math.sign(dx)||side;
    const dark=finish==='oak'?info.rim:finishes[finish][0];
    const lit=finish==='oak'?(glass?'#bbd482':'#ffbe60'):finishes[finish][1];
    const height=info.height??(glass?195.8:201),top=base-height;
    // The lower rail is foreshortened on the floor. The top of the arch is
    // close to eye level and recedes less. Project a vertical section at each
    // source column, then sample the full elevation directly at device scale.
    const foot=u=>base+dy*u;
    const at=(u,v)=>top+dy*u*.096+(height+dy*u*.904)*v;
    const edge=hinge+dx,thickness=side*Math.min(1,si*3.2)*5.4;
    if(si>.001){
      c.save();
      const sideWall=[[edge,foot(1)],[edge+thickness,foot(1)-1.1]];
      const cap=[];
      for(let i=0;i<=32;i++){
        const angle=i*Math.PI/32,u=.5+.5*Math.cos(angle);
        const x=hinge+dx*u,y=at(u,.213*(1-Math.sin(angle)));
        sideWall.push([x+thickness*Math.min(1,2*u),y-si*u]);cap.unshift([x,y]);
      }
      path(c,sideWall.concat(cap));
      const edgePaint=c.createLinearGradient(edge,0,edge+thickness,0);
      edgePaint.addColorStop(0,dark);edgePaint.addColorStop(.46,glass?'#697c41':'#ae6127');
      edgePaint.addColorStop(.9,dark);edgePaint.addColorStop(1,lit);
      c.fillStyle=edgePaint;c.fill();c.lineWidth=.55;c.strokeStyle='#42210ed4';c.stroke();
      const catchY=at(1,glass?.565:.64);
      c.fillStyle='#603812';c.fillRect(edge,catchY-6,thickness,12);
      c.fillStyle='#ffd57f';c.fillRect(edge+.15*thickness,catchY-5,.7*thickness,9);
      c.fillStyle='#966527';c.fillRect(edge+.29*thickness,catchY-2,.43*thickness,4);
      c.restore();
    }
    if(span>.04){
      const panel=doorFace(art,info,finish);
      const {face,projection}=panel;
      const night=sky.night,sunset=sky.sunset;
      const signature=[dy,si,night,sunset].join('/');
      if(panel.signature!==signature){
        const g=projection.getContext('2d'),scale=leafH/(height+dy);
        g.clearRect(0,0,leafW,leafH);
        g.imageSmoothingQuality='low';
        for(let col=0;col<leafW;col++){
          const u=(col+.5)/leafW;
          g.drawImage(face,col,0,1,leafH,col,(at(u,0)-top)*scale,1,(foot(u)-at(u,0))*scale);
        }
        // Shade only wood and the muntins. The garden seen through the glass
        // and the daylight behind the open leaf keep their original color.
        g.save();g.globalCompositeOperation='source-atop';
        const shade=g.createLinearGradient(0,0,leafW,0);
        const strength=.055+night*.2+sunset*.08+si*.065;
        shade.addColorStop(0,'rgba(57,24,10,'+(strength+.13)+')');
        shade.addColorStop(.24,'rgba(57,24,10,'+strength+')');
        shade.addColorStop(1,'rgba(74,32,12,'+(strength+.025)+')');
        g.fillStyle=shade;g.fillRect(0,0,leafW,leafH);g.restore();
        panel.signature=signature;
      }
      c.save();
      c.translate(hinge,top);c.scale(dir,1);
      c.imageSmoothingQuality='high';
      c.drawImage(sampleFace(panel,span*Math.abs(c.getTransform().a)),0,0,span,height+dy);
      c.restore();
    }
    {
      c.save();
      const u=glass?.948:.941,v=glass?.565:.64;
      const x=hinge+dx*u,y=at(u,v);
      const visibility=Math.min(1,span/16);
      c.translate(x+(1-visibility)*thickness*.5,y);c.scale(dir,1);
      c.fillStyle='#4d2d16';c.fillRect(-2.7*visibility,-8,5.4*visibility,16);
      const brass=c.createLinearGradient(-2.2,0,2.2,0);
      brass.addColorStop(0,'#b87818');brass.addColorStop(.45,'#fff0a8');brass.addColorStop(1,'#aa661a');
      c.fillStyle=brass;c.fillRect(-2.25*visibility,-7.4,4.5*visibility,14.8);
      c.fillStyle='#4d2b16';c.beginPath();c.arc(0,4.3,.91,0,Math.PI*2);c.fill();
      c.translate(-2*visibility,-1.1);
      const knob=c.createRadialGradient(-1,-1.4,.2,0,0,3.9);
      knob.addColorStop(0,'#fffbd9');knob.addColorStop(.29,'#ffdf82');knob.addColorStop(.7,'#d3851a');knob.addColorStop(1,'#74401a');
      c.fillStyle=knob;c.beginPath();c.arc(0,0,3.65,0,Math.PI*2);c.fill();
      c.lineWidth=.52;c.strokeStyle='#74431d';c.stroke();c.restore();
    }
  }
  function door(c,opening,info,finish,amount,art,sky){
    const {hinge,base,tip,foot,side}=info;
    const open=amount*amount*(3-2*amount);
    // Project the swinging edge of a rigid panel into the room. Its vertical
    // hinge is fixed. The slab turns edge-on and exposes its other face.
    const angle=open*1.62,co=Math.cos(angle),si=Math.sin(angle);
    const dx=tip-hinge,dy=foot-base,depth=.56;
    const edgeX=dx*co-side*(dy/depth)*si,edgeY=dy*co+Math.abs(dx)*depth*si;
    doorway(c,info,opening,sky);
    // Project the bottom of the leaf onto the local floor instead of darkening the wall.
    c.save();
    path(c,info.floor||[[516,790],[656,615],[917,615],[1055,790]]);c.clip();
    path(c,[[hinge,base],[hinge+edgeX,base+edgeY],[hinge+edgeX-side*18*si,base+edgeY+9*si],
      [hinge-side*4,base+7]]);
    c.fillStyle='rgba(60,29,15,'+.27*si+')';c.fill();c.restore();
    const evening=sky.sunset+sky.night;
    if(side<0 && evening>0 && si>0){
      c.save();c.globalAlpha=si*evening;c.globalCompositeOperation='screen';
      glow(c,442,679,84,'#ffad4b54',undefined,.39);
      if(sky.sunset>0){
        c.globalAlpha=si*sky.sunset;
        glow(c,609,682,67,'#ff9a605c',undefined,.39);
      }
      if(sky.night>0){
        c.globalAlpha=si*sky.night;
        glow(c,609,682,67,'#6ca9ff43',undefined,.39);
      }
      c.restore();
    }
    paintLeaf(c,art,info,finish,edgeX,edgeY,si,sky);
  }
  // The upstairs artwork contains the complete opening, including its view,
  // reveals and sill. The two glazed leaves occupy the last cell of the atlas.
  const frenchPanels=new WeakMap();
  function frenchFaces(art,finish){
    const saved=frenchPanels.get(art);
    if(saved?.finish===finish)return saved.panels;
    const panels=[true,false].map(near=>{
      const w=382,h=1000;
      const surface=makeCanvas(w,h),g=surface.getContext('2d');
      // Local u=0 is always the hinge. The fanlight matches the taller arch
      // in the painted wall. The clear panes show the actual lake behind it.
      g.save();
      if(!near){g.translate(w,0);g.scale(-1,1);}
      const start=near?1258:1640;
      g.drawImage(art,start,16,w,365,0,0,w,400);
      g.drawImage(art,start,381,w,854,0,400,w,600);
      // Keep narrow mullions distinct from the lake railing at phone scale.
      // Outline only the opaque joinery, before painting the clear panes.
      const relief=makeCanvas(w,h),r=relief.getContext('2d');
      r.drawImage(surface,0,0);
      r.globalCompositeOperation='source-in';
      r.fillStyle={oak:'#51250f',cream:'#754427',sage:'#173932'}[finish];
      r.fillRect(0,0,w,h);
      g.globalCompositeOperation='source-atop';
      const wash={oak:'#ac5319a3',cream:'#fff2ccd6',sage:'#31827797'}[finish];
      g.fillStyle=wash;
      g.beginPath();g.rect(0,0,w,h);
      g.rect(near?269:0,598,113,80);
      g.fill('evenodd');
      g.restore();
      g.globalCompositeOperation='destination-over';
      for(const [dx,dy] of [[-6,0],[6,0],[0,-4],[0,8]])g.drawImage(relief,dx,dy);
      // Work in hinge-to-centre coordinates on both leaves. The raised brass
      // lever and the meeting edge rotate with their panel, including edge-on.
      g.globalCompositeOperation='source-over';
      g.fillStyle='#3e2218';
      g.fillRect(w-8,0,8,h);
      g.fillStyle='#ffe6aaa8';
      g.fillRect(w-22,12,6,h-24);
      g.lineCap='round';
      const lever=new Path2D('M355 635 C323 656 283 606 240 635');
      for(const [color,width,dy] of [['#351c11',42,4],['#ba6a14',29,2],['#ffcb51',20,-2],['#fff6c8',8,-7]]){
        g.save();g.translate(0,dy);g.strokeStyle=color;g.lineWidth=width;g.stroke(lever);g.restore();
      }
      if(!near){g.translate(w,0);g.scale(-1,1);}
      g.globalCompositeOperation='destination-over';
      const glass=g.createLinearGradient(0,290,w,590);
      for(const [p,v] of [[0,.05],[.28,.08],[.29,.29],[.37,.17],[.38,.04],[.50,.07],[.51,.21],[.54,.12],[.55,.04],[1,.14]])
        glass.addColorStop(p,'rgba(180,226,249,'+(.11+v*1.45)+')');
      g.fillStyle=glass;
      g.beginPath();
      g.moveTo(20,850);g.lineTo(20,391);
      if(near)g.quadraticCurveTo(51,72,362,23);
      else {g.lineTo(20,23);g.quadraticCurveTo(331,72,362,391);}
      g.lineTo(362,850);g.closePath();g.fill();
      return surface;
    });
    frenchPanels.set(art,{finish,panels});
    return panels;
  }
  function frenchDoors(c,art,finish,amount,sky){
    const [front,back]=frenchFaces(art,finish);
    const open=amount*amount*(3-2*amount);
    const turn=open*2.18,co=Math.cos(turn),si=Math.sin(turn);
    const half=45.5,rise=15.5,depth=.39,h=135.5;
    // Rotate the two half-widths in the floor plane. Both handles start at
    // the exact same point. The near leaf swings toward the cutaway edge.
    function leaf(surface,side){
      const x=845.5-half*side,y=338+rise*side;
      const dx=side*half*co+rise/depth*si,dy=-side*rise*co+half*depth*si;
      const thickness=side*3.25*si;
      c.save();
      if(si>0){
        c.save();
        path(c,[[745,379],[939,294],[1000,294],[1000,379]]);c.clip();
        path(c,[[x,y],[x+dx,y+dy],[x+dx+5*si,y+dy+4*si],[x+2,y+1]]);
        c.fillStyle='rgba(65,30,15,'+(.26*si)+')';c.fill();c.restore();
        const edge=c.createLinearGradient(x+dx,0,x+dx+thickness,0);
        edge.addColorStop(0,'#382314');edge.addColorStop(.38,finishes[finish][0]);
        edge.addColorStop(.82,finishes[finish][1]);edge.addColorStop(1,'#382314');
        c.fillStyle=edge;
        c.fillRect(x+dx,y+dy-h,thickness,h);
      }
      if(Math.abs(dx)>.012){
        c.transform(dx/surface.width,dy/surface.width,0,h/surface.height,x,y-h);
        c.imageSmoothingQuality='high';
        c.drawImage(surface,0,0);
      }
      c.restore();
    }
    if(open>0){
      c.save();c.globalAlpha=open*.67;
      glow(c,869,351,63,sky.night>.5?'#ffb34644':'#fff7be57',undefined,.24);
      c.restore();
    }
    leaf(back,-1);leaf(front,1);
  }
  // Occlude only where there is real plaster or timber between camera and
  // resident. The narrow gap at the jamb is the actual opening in the art.
  const terraceMask=new Path2D('M695 210 L841 154 L846 204 C824 210 803 235 802 266 L802 357 L745 380 L695 383 L695 353 L701 352 L701 226 L695 226Z');
  terraceMask.rect(0,0,width,height);
  function clipPassage(c,gate){
    if(gate==='bedroom-terrace')c.clip(terraceMask,'evenodd');
  }
  function fixtures(c,model,crossings,image,opening,mode,art,sky={night:Number(mode==='night'),sunset:Number(mode==='sunset')}){
    for(const [key,info] of Object.entries(doors)){
      const finish=model.fixtures?.[key]||'oak';
      const amount=crossings.reduce((s,p)=>p.gate===key?Math.max(s,p.still?1:p.open):s,0);
      const m=c.getTransform(),x=m.e+info.hinge*m.a;
      if(x+125*m.a>=0&&x-125*m.a<c.canvas.width && m.f+745*m.d>=0 && m.f+397*m.d<c.canvas.height){
        door(c,opening,info,finish,amount,art,sky);
      }
    }
    stairDetails(c,model);
    const m=c.getTransform();
    if(m.e+962*m.a>=0 && m.e+791*m.a<c.canvas.width && m.f+380*m.d>=0 && m.f+184*m.d<c.canvas.height){
      const key='bedroom-terrace',finish=model.fixtures?.[key]||'oak';
      const amount=crossings.reduce((s,p)=>p.gate===key?Math.max(s,p.still?1:p.open):s,0);
      frenchDoors(c,art,finish,amount,sky);
    }
  }
  function foreground(c,image,crossings,model){
    // The wall in front of the opening always hides the passing resident.
    // Keep the back jamb behind them, so their silhouette appears inside the arch.
    const active=new Set(crossings.map(p=>p.gate));
    for(const key of active){
      if(doors[key])layer(c,image,doors[key].near);
      else if(key==='bedroom-living'){
        layer(c,image,rail);
        c.save();path(c,rail);c.clip();stairDetails(c,model);c.restore();
      }
    }
  }
  function motes(c,now,mode='day'){
    if(!now)return;
    c.save();c.globalCompositeOperation='screen';
    for(let i=1;i<=24;i++){
      const a=i*731.72+now/2300;
      const x=62+(i*197)%1535+Math.cos(a)*14,y=198+(i*151)%548+Math.sin(a*.9)*17;
      c.globalAlpha=.18+.15*Math.sin(a*1.3);c.fillStyle=mode==='night'?'#ffe393':'#fff8c7';
      c.beginPath();c.arc(x,y,.85+i%3*.52,0,Math.PI*2);c.fill();
    }
    c.restore();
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
  const shadedRugs=new Map();
  function paintRug(c,style,center,u,v,sky){
    if(!['daisy','sage','indigo'].includes(style))return;
    c.save();c.transform(u[0],u[1],v[0],v[1],center[0],center[1]);
    c.globalAlpha=.92;
    let textile=rug(style);
    if(sky&&(sky.night||sky.sunset)){
      const lighting=Math.round(sky.night*24)*32+Math.round(sky.sunset*24);
      let tile=shadedRugs.get(style);
      if(!tile){
        tile=document.createElement('canvas');tile.width=512;tile.height=320;
        shadedRugs.set(style,tile);
      }
      if(tile.light!==lighting){
        const g=tile.getContext('2d');
        g.clearRect(0,0,512,320);g.drawImage(textile,0,0,512,320);
        g.save();g.globalCompositeOperation='source-atop';
        g.fillStyle='rgba(13,38,108,'+sky.night*.62+')';g.fillRect(0,0,512,320);
        g.fillStyle='rgba(202,68,54,'+sky.sunset*.24+')';g.fillRect(0,0,512,320);
        g.restore();tile.light=lighting;
      }
      textile=tile;
    }
    c.drawImage(textile,-1.36,-1.15,2.72,2.3);
    c.restore();
  }

  return {width,height,rooms,frames,artNames,baseLight,upstairs,sunlight,project,unproject,stairs,onStairs,links,course,standing,light,lamps,fixtures,clipPassage,foreground,motes,rug,paintRug};
})();
