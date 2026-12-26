'use strict';

// One continuous cutaway. World units are pixels at the artist's calibration
// size. Furniture, touch projection, residents and routes use the same planes.
window.HeartScenes=(()=>{
  // The walkable house retains its original world coordinates. Each time of
  // day is one complete painting, from the sky to the bottom of the garden.
  const width=2017,height=780,top=-186,bottom=1024,roof=-35,foundation=722;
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
    'balcony-kitchen':{start:'balcony',focus:[480,570],swing:[468,603],path:[[377,638],[428,627],[467,626],[501,626],[534,655],[521,685]],at:[502,623],hit:[411,395,126,312],hidden:[397,492]},
    'kitchen-living':{start:'kitchen',focus:[1159,578],swing:[1035,1170],path:[[1110,682],[1117,655],[1134,637],[1173,636],[1214,636],[1256,637],[1274,683]],at:[1134,628],hit:[1097,395,126,312],hidden:[1140,1241]},
    'bedroom-terrace':{start:'bedroom',focus:[978,266],swing:[946,1115],path:[[1076,346],[1050,341],[1001,333],[950,326],[891,322],[814,322]],at:[1001,319],hit:[921,176,143,191],hidden:[821,987]},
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
  const lamps={bedroom:[1866,208],living:[1655,457],kitchen:[724,443]};
  const artNames={day:'manor',sunset:'manor-sunset',night:'manor-night'};
  const baseLight=mode=>mode==='morning'||mode==='afternoon'?'day':mode;
  function sunlight(c,mode,morning=Number(mode==='morning'),afternoon=Number(mode==='afternoon')){
    if(!morning&&!afternoon)return;
    c.save();c.globalCompositeOperation='screen';
    for(const [x,y,r] of [[440,320,192],[1516,330,218],[820,660,185],[1516,662,210]]){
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
  const rail=[[1824,675],[1824,666],[1831,662],[1831,633],[1837,628],[1836,564],
    [1832,558],[1832,548],[1838,543],[1835,535],[1841,526],[1850,527],[1856,532],
    [1884,438],[1893,384],[1892,371],[1895,361],[1893,355],[1897,346],[1906,346],
    [1910,354],[1907,362],[1908,382],[1905,409],[1898,456],[1887,502],[1875,547],
    [1866,577],[1860,602],[1856,632],[1856,662],[1852,673]];
  const treadLeft=[1856,1856,1858,1862,1867,1873,1878,1883,1888,1892,1896,1899,1902,1905,1907,1908,1909];
  const treadRight=y=>2001+(y-381)*.034;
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
        c.fillStyle=depth;c.fillRect(1840,y,170,dy);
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
        c.globalAlpha=side?.84:.57;c.fillRect(1800,340,217,368);
        c.globalCompositeOperation='source-over';
        c.globalAlpha=sage?(side?.21:.085):(side?.23:.13);
        c.fillRect(1800,340,217,368);c.restore();
      }
    }
    c.restore();
  }
  // The painted doors stay untouched at rest. During a crossing only the
  // original leaf rotates, clipped to its real arch. The reveal looks back
  // into this same painting, so time and material cannot drift between rooms.
  const doors={
    'balcony-kitchen':{shape:'M477 646L475 493C475 466 486 459 500 459Q528 459 528 496V604Z',left:475,right:528,view:[142,395],hinges:[528]},
    'kitchen-living':{shape:'M1114 604V488Q1114 450 1140 450Q1167 453 1167 496V657Z',left:1114,right:1167,view:[1368,395],hinges:[1114]},
    'bedroom-terrace':{shape:'M949 346V261C949 226 975 197 1003 197Q1050 197 1050 251V311Z',left:949,right:1050,view:[511,176],hinges:[949,1050]}
  };
  for(const d of Object.values(doors))d.arch=new Path2D(d.shape);
  const masks={};
  for(const [gate,outline] of Object.entries({
    'balcony-kitchen':[[401,392],[465,392],[476,465],[476,648],[437,689],[437,713],[397,713],[397,684],[402,681]],
    'kitchen-living':[[1163,393],[1231,393],[1231,679],[1236,683],[1236,714],[1195,714],[1195,689],[1163,657]],
    'bedroom-terrace':[[839,212],[942,174],[996,162],[996,200],[970,213],[949,251],[949,347],[890,370],[841,370],[846,226],[839,226]],
    'bedroom-living':rail
  })){
    const mask=new Path2D();mask.rect(0,top,width,bottom-top);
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
      // Source pixels and projected world coordinates have different origins.
      const sx=image.naturalWidth/width,sy=image.naturalHeight/(bottom-top);
      const slice=(u,v)=>c.drawImage(image,u*sx,(v-top)*sy,span*sx,high*sy,left,y,span,high);
      slice(vx,vy);c.restore();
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
        slice(left,y);tint(c,arch,finish);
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

  return {width,height,top,bottom,roof,foundation,backdrop,rooms,frames,artNames,baseLight,sunlight,project,unproject,stairs,onStairs,links,course,standing,light,lamps,fixtures,clipPassage,motes,paintRug};
})();
