'use strict';

// One continuous cutaway. World units are pixels at the artist's calibration
// size. Furniture, touch projection, residents and routes use the same planes.
window.HeartScenes=(()=>{
  // The walkable house retains its original world coordinates. Each time of
  // day is one complete painting, from the sky to the bottom of the garden.
  const width=2017,height=780,top=-186,bottom=1024;
  function backdrop(c,image){c.drawImage(image,0,top,width,bottom-top);}
  // The two storeys now share one calibrated panorama at each time of day.
  // Keep the 0..4 saved grid and project it onto the full width of each floor.
  const rooms={
    balcony:{floor:[64,566,85,0,-1,36],focus:[226,615],bounds:[0,388,428,719],size:100,mark:[255,480],view:384,photo:[212,563,2.96]},
    kitchen:{floor:[566,588,126,0,-24,30],spread:12,focus:[818,581],bounds:[428,388,1208,719],size:102,mark:[818,467],view:466,photo:[818,568,2.73]},
    living:{floor:[1258,588,132,0,0,30],focus:[1522,575],bounds:[1208,388,2017,719],size:102,mark:[1536,423],view:393,photo:[1535,563,2.86]},
    bedroom:{floor:[1061,301,202,0,-2,17.5],focus:[1473,267],bounds:[973,111,2017,388],size:99,mark:[1450,221],view:420,photo:[1495,245,2.72]},
    terrace:{floor:[81,288,198,0,-3,20],focus:[425,251],bounds:[0,95,973,388],size:98,mark:[412,190],view:435,photo:[425,210,2.50]},
  };
  const frames={living:[1537,416,57,42],bedroom:[1881,247,59,43],balcony:[262,526,57,42]};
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
  const treads=[675,645,620,596,576,558,540,522,504,488,472,456,441,426,411,396,381];
  const stairs=treads.map(y=>[Math.round(1957-(y-381)*.083),y]);
  function onStairs(x,y){
    if(y<368||y>699)return false;
    return x>=1901-(y-373)*.217&&x<=2014;
  }
  const links={
    'balcony-kitchen':{start:'balcony',focus:[480,570],swing:[468,603],path:[[377,638],[428,627],[467,626],[501,626],[534,655],[521,685]],at:[502,623],hit:[411,395,126,312]},
    'kitchen-living':{start:'kitchen',focus:[1159,578],swing:[1035,1170],path:[[1110,682],[1117,655],[1134,637],[1173,636],[1214,636],[1256,637],[1274,683]],at:[1134,628],hit:[1097,395,126,312]},
    'bedroom-terrace':{start:'bedroom',focus:[978,266],swing:[946,1115],path:[[1076,346],[1050,341],[1001,333],[950,326],[891,322],[814,322]],at:[1001,319],hit:[921,176,143,191]},
    'bedroom-living':{start:'living',path:[[1780,691],[1848,699],[1933,696],...stairs,[1946,360]],at:[1912,533],hit:[1800,368,217,334],labels:[[1900,663],[1922,357]]}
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
      if(key==='bedroom-terrace'&&x>821&&x<987){
        const target=x<904?814:1001;
        stop.offset=marker(cumulative[nodes.findIndex(p=>p[0]===target)]).offset;
      }else if(hinged&&key!=='bedroom-terrace'){
        // A paused walker settles on the nearest visible side of a timber post.
        const garden=key==='balcony-kitchen',post=garden?445:1190;
        if(garden?x>397&&x<492:x>1140&&x<1241){
          const target=garden?(x<post?377:501):(x<post?1134:1256);
          const index=nodes.findIndex(p=>p[0]===target);
          if(index>0)stop.offset=marker(cumulative[index]).offset;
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
  const lamps={bedroom:[1866,208],living:[1655,457],kitchen:[724,443]};
  const artNames={day:'manor',sunset:'manor-sunset',night:'manor-night'};
  const baseLight=mode=>mode==='morning'||mode==='afternoon'?'day':mode;
  function sunlight(c,mode,morning=Number(mode==='morning'),afternoon=Number(mode==='afternoon')){
    if(!morning&&!afternoon)return;
    const windows=[[47,288,849,373],[1046,299,1971,372],[37,565,409,710],[534,581,1106,717],[1222,578,1808,717]];
    for(const [a,dir] of [[morning,1],[afternoon,-1]]){
      if(a<=0)continue;
      c.save();c.globalCompositeOperation='screen';
      for(const [l,y,r,b] of windows){
        const w=r-l,h=b-y;
        c.save();c.beginPath();c.rect(l,y,w,h);c.clip();
        const beam=c.createLinearGradient(0,y,0,b);
        beam.addColorStop(0,'#ffefad12');beam.addColorStop(.46,'#ffe6a14c');beam.addColorStop(1,'#ffde840a');
        c.fillStyle=beam;c.globalAlpha=.77*a;
        for(let j=0;j<3;j++){
          const x=l+(j+.38)*w/3,u=w*.103;
          for(let k=0;k<2;k++){
            const left=x+k*u;
            path(c,[[left,y],[left+u*.88,y],[left+u*.88+dir*h*.94,b],[left+dir*h*.94,b]]);c.fill();
          }
        }
        c.restore();
      }
      c.restore();
    }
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
    if(evening)for(const [x,y] of [[1150,207],[1866,208],[1440,457],[1655,457],[724,443],[921,443],[577,814],[1495,814]]){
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
    glow(c,1547,551,24+evening*31+flame,'#ff8f2a7c');
    c.globalAlpha=evening;
    if(evening)glow(c,1547,612,85+flame,'#ffac3940',undefined,.37);
    c.restore();
  }
  function path(c,points){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
  }
  function layer(c,image,outline){
    c.save();path(c,outline);c.clip();backdrop(c,image);c.restore();
  }
  // Trace the outer sweep of the actual balustrade. The front post occludes
  // the walker, while the stair treads and the far stringer stay behind them.
  const rail=[[1824,675],[1824,666],[1831,662],[1831,633],[1837,628],[1836,564],
    [1832,558],[1832,548],[1838,543],[1835,535],[1841,526],[1850,527],[1856,532],
    [1884,438],[1893,384],[1892,371],[1895,361],[1893,355],[1897,346],[1906,346],
    [1910,354],[1907,362],[1908,382],[1905,409],[1898,456],[1887,502],[1875,547],
    [1866,577],[1860,602],[1856,632],[1856,662],[1852,673]];
  const treadLeft=[1856,1856,1858,1862,1867,1873,1878,1883,1888,1892,1896,1899,1902,1905,1907,1908,1909];
  const treadRight=y=>2001+(y-381)*.034;
  const stairFace=treads.map((y,i)=>[treadLeft[i],y]).concat(treads.map(y=>[treadRight(y),y]).reverse());
  function stairDetails(c,model,railOnly=false){
    const finish=model.fixtures?.['bedroom-living']||'oak',open=model.stairType==='open';
    if(!open&&finish==='oak')return;
    c.save();
    if(open&&!railOnly){
      c.save();path(c,stairFace);c.clip();
      for(let i=1;i<treads.length;i++){
        const y=treads[i],dy=treads[i-1]-y;
        const depth=c.createLinearGradient(0,y,0,y+dy);
        for(const [position,alpha] of [[0,0],[.16,0],[.32,.58],[.54,.46],[.72,.28],[.92,0],[1,0]])
          depth.addColorStop(position,'rgba(40,18,12,'+alpha+')');
        c.fillStyle=depth;c.fillRect(1840,y,170,dy);
      }
      c.restore();
    }
    if(finish!=='oak'){
      const sage=finish==='sage';
      // Tint the existing wood grain instead of drawing a second staircase.
      // No colored strokes can bridge the steps and the handrail.
      for(const area of railOnly?[rail]:[stairFace,rail]){
        c.save();path(c,area);c.clip();
        const side=area===rail;
        c.globalCompositeOperation='color';
        c.fillStyle=sage?'#839367':'#ffe4b5';
        c.globalAlpha=side?.84:.57;c.fillRect(1800,340,217,368);
        c.globalCompositeOperation='source-over';
        c.globalAlpha=sage?(side?.21:.085):(side?.23:.13);
        c.fillRect(1800,340,217,368);c.restore();
      }
    }
    c.restore();
  }
  // The side returns close the back run of kitchen cabinetry. Each door
  // swings about the far jamb. A front post can hide the resident mid-step.
  const doors={
    'balcony-kitchen':{hinge:610.1,base:658.2,tip:562,foot:704,arch:'M562 704 L560 515 C560 488 574 465 586 465 C601 465 610 490 610 509 L610 658 Z',
      reveal:[70,2,274,1250,558,463,54,243],rim:'#335040',side:-1},
    'kitchen-living':{hinge:959.1,base:665,tip:1004.7,foot:718,arch:'M959 665 L959 507 C959 485 970 467 981 467 C994 467 1004 493 1004 514 L1005 718 Z',
      reveal:[3,14,235,1324,957,465,49,255],rim:'#843f18',side:1}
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
  // The walls are in the original painting. Only the operable leaves and
  // the views through their openings use local coordinates. Foreground masks
  // reveal the very same painting above the resident with no extra wall atlas.
  const doorTransforms={
    'balcony-kitchen':[.89,.791,-20.5,90.5],
    'kitchen-living':[.932,.81,224,76],
    'bedroom-terrace':[1.055,.994,105,-5]
  };
  const jambs={
    'balcony-kitchen':[[401,392],[465,392],[476,465],[476,648],[437,689],[437,713],[397,713],[397,684],[402,681]],
    'kitchen-living':[[1163,393],[1231,393],[1231,679],[1236,683],[1236,714],[1195,714],[1195,689],[1163,657]]
  };
  const terraceMask=new Path2D();
  terraceMask.rect(0,top,width,bottom-top);
  const terraceCorner=new Path2D('M839 212L942 174L996 162L996 200Q951 207 949 261L949 347L890 370H841V345H846V226H839Z');
  terraceMask.addPath(terraceCorner);
  function clipPassage(c,gate){
    if(gate==='bedroom-terrace')c.clip(terraceMask,'evenodd');
  }
  const arch=new Path2D('M800 354L800 268C800 234 825 206 851 206C877 206 892 225 892 254L892 323Z');
  function balconyView(c,image){
    // The view beyond the open French doors looks out onto the same lake.
    c.save();c.clip(arch);
    const sx=image.naturalWidth/width,sy=image.naturalHeight/(bottom-top);
    c.drawImage(image,495*sx,(189-top)*sy,157*sx,179*sy,776,193,157,179);
    const recess=c.createLinearGradient(798,0,893,0);
    for(const [a,b] of [[0,.46],[.16,.08],[.7,0],[1,.36]])recess.addColorStop(a,'rgba(71,40,20,'+b+')');
    c.fillStyle=recess;c.fill(arch);c.restore();
  }
  function fixtures(c,model,crossings,image,opening,mode,art,sky={night:Number(mode==='night'),sunset:Number(mode==='sunset')}){
    for(const [key,[a,d,e,f]] of Object.entries(doorTransforms)){
      const info=doors[key],finish=model.fixtures?.[key]||'oak';
      const open=crossings.reduce((s,p)=>p.gate===key?Math.max(s,p.still?1:p.open):s,0);
      c.save();c.transform(a,0,0,d,e,f);
      const m=c.getTransform(),x=m.e+(info?.hinge??830)*m.a;
      const y=m.f+(info?385:90)*m.d,foot=m.f+(info?799:386)*m.d;
      if(x+167*m.a>=0&&x-167*m.a<c.canvas.width&&y<c.canvas.height&&foot>=0){
        if(info)door(c,opening,info,finish,open,art,sky);
        else {balconyView(c,image);frenchDoors(c,art,finish,open,sky);}
      }
      c.restore();
    }
    stairDetails(c,model);
  }
  function foreground(c,image,crossings,model){
    for(const key of new Set(crossings.map(p=>p.gate))){
      if(jambs[key])layer(c,image,jambs[key]);
      else if(key==='bedroom-living'){
        layer(c,image,rail);
        stairDetails(c,model,true);
      }
    }
  }
  function motes(c,now,mode='day'){
    if(!now)return;
    c.save();c.globalCompositeOperation='screen';
    for(let i=1;i<=24;i++){
      const a=i*731.72+now/2300;
      const x=62+(i*197)%1880+Math.cos(a)*14,y=198+(i*151)%548+Math.sin(a*.9)*17;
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

  return {width,height,top,bottom,backdrop,rooms,frames,artNames,baseLight,sunlight,project,unproject,stairs,onStairs,links,course,standing,light,lamps,fixtures,clipPassage,foreground,motes,paintRug};
})();
