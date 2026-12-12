'use strict';

// One continuous cutaway. World units are pixels at the artist's calibration
// size. Furniture, touch projection, residents and routes use the same planes.
window.HeartScenes=(()=>{
  const width=1402,height=1122;
  const rooms={
    balcony:{floor:[109,685,45,-.1,-8,30],focus:[206,700],bounds:[30,472,332,842],size:111,mark:[194,592]},
    kitchen:{floor:[352,714,78,-.2,-2,46],focus:[508,731],bounds:[332,470,693,945],size:129,mark:[518,560]},
    living:{floor:[717,724,95,-.45,-2,46],focus:[919,741],bounds:[693,470,1129,955],size:138,mark:[903,560]},
    bedroom:{floor:[461,367,181,0,-2,18.5],focus:[804,342],bounds:[395,166,1344,460],size:125,mark:[815,246]},
    terrace:{floor:[76,369,68,0,0,16],focus:[248,332],bounds:[15,220,395,460],size:113,mark:[254,285]},
  };
  const frames={living:[899,512,62,46],bedroom:[1104,293,75,56],balcony:[263,660,52,40]};
  function project(place,x,y,z=0){
    const [ox,oy,xx,xy,yx,yy]=rooms[place].floor;
    return [ox+x*xx+y*yx,oy+x*xy+y*yy-z];
  }
  function unproject(place,sx,sy){
    const [ox,oy,xx,xy,yx,yy]=rooms[place].floor,det=xx*yy-xy*yx;
    return [((sx-ox)*yy-(sy-oy)*yx)/det,(xx*(sy-oy)-xy*(sx-ox))/det];
  }
  const link=(a,b)=>[a,b].sort().join('-');
  // From the first rounded nosing to the flush edge of the upper floor.
  // These are the centers of actual treads, traversed in reverse when descending.
  const stairs=[[1244,842],[1246,816],[1250,794],[1255,772],[1258,752],[1261,730],
    [1263,709],[1262,688],[1260,668],[1258,646],[1253,624],[1248,602],[1240,583],
    [1234,564],[1225,545],[1216,526],[1207,509],[1196,491],[1186,475],[1178,459]];
  function onStairs(x,y){
    if(y<448||y>860)return false;
    let i=0;
    while(i<stairs.length-1 && y<(stairs[i][1]+stairs[i+1][1])/2)i++;
    // The lower treads fan outwards. Leave the adjacent window and wall alone.
    const halfWidth=66+(stairs.length-1-i)*1.97;
    return Math.abs(x-stairs[i][0])<=halfWidth;
  }
  const links={
    'balcony-kitchen':{start:'balcony',path:[[269,759],[305,769],[339,778]],at:[323,767],width:64},
    'kitchen-living':{start:'kitchen',path:[[664,868],[691,867],[714,878]],at:[693,867],width:64},
    'bedroom-terrace':{start:'bedroom',path:[[450,386],[418,388],[392,389],[368,389]],at:[397,390],width:70},
    'bedroom-living':{start:'living',path:[[1097,874],[1168,873],[1232,866],...stairs,[1175,439]],at:[1225,693],width:140}
  };
  // Every passage has a single hinge or stairwell in both directions.
  function course(from,to,stand,land){
    const key=link(from,to),gate=links[key],backward=from!==gate.start;
    const steps=backward?[...gate.path].reverse():gate.path;
    const nodes=[project(from,...stand),...steps,project(to,...land)];
    const cumulative=[0];
    for(let i=1;i<nodes.length;i++){
      const dx=nodes[i][0]-nodes[i-1][0],dy=nodes[i][1]-nodes[i-1][1];
      cumulative.push(cumulative[i-1]+Math.max(.01,Math.hypot(dx,dy*1.32)));
    }
    const length=cumulative[cumulative.length-1];
    function sample(t){
      const at=Math.max(0,Math.min(length,t*length));
      let i=1;
      while(i<nodes.length-1 && cumulative[i]<at)i++;
      const a=nodes[i-1],b=nodes[i],ratio=(at-cumulative[i-1])/(cumulative[i]-cumulative[i-1]);
      const dy=b[1]-a[1],dx=b[0]-a[0];
      const climbing=stairs.includes(a)&&stairs.includes(b);
      const rise=climbing?Math.max(0,Math.min(1,(ratio-.08)/.78)):ratio;
      const gait=rise*rise*(3-2*rise);
      return {x:a[0]+dx*ratio,y:a[1]+dy*(climbing?gait:ratio),
        pose:climbing?(backward?'down':'up'):'walk',climbing,
        yaw:Math.atan2(dx,dy*1.8),phase:climbing?(i-1+ratio)*Math.PI:at/17,
        gate:key,open:Math.min(1,t*4,(1-t)*4)};
    }
    return {sample,length,nodes,stairs:key==='bedroom-living'};
  }
  function glow(c,x,y,r,inside,edge='#ffba4100',flat=1){
    c.save();c.translate(x,y);c.scale(1,flat);
    const halo=c.createRadialGradient(0,0,0,0,0,r);
    halo.addColorStop(0,inside);halo.addColorStop(1,edge);
    c.fillStyle=halo;c.fillRect(-r,-r,2*r,2*r);c.restore();
  }
  const lamps={bedroom:[1051,261],living:[994,532],kitchen:[513,588]};
  function light(c,mode,now,lights={}){
    if(mode!=='day'){
      const night=mode==='night',shade=c.createLinearGradient(0,0,0,height);
      shade.addColorStop(0,night?'#111742a6':'#a5486052');
      shade.addColorStop(.57,night?'#271e493f':'#dc6c2828');
      shade.addColorStop(1,night?'#1114409c':'#92485a55');
      c.fillStyle=shade;c.fillRect(0,0,width,height);
      c.save();c.globalCompositeOperation='screen';
      for(const [x,y] of [[466,260],[1050,260],[817,529],[995,529],[411,914],[943,914]]){
        glow(c,x,y,night?74:43,night?'#ffab37ce':'#ffbe4973');
        glow(c,x,y,18,'#ffffbddb');
      }
      c.restore();
    }
    for(const [room,[x,y]] of Object.entries(lamps)){
      if(lights[room]){
        glow(c,x,y,138,'#ffea7ba3');
        glow(c,x,y+144,142,'#ffc44566',undefined,.28);
      }
    }
    c.save();c.globalCompositeOperation='screen';
    glow(c,907,664,75+Math.sin(now/130)*8,'#ff98218a');
    glow(c,916,727,94,'#ff9e265a',undefined,.26);
    c.restore();
  }
  function path(c,points){
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
  }
  function layer(c,image,outline,dx=0,dy=0){
    c.save();path(c,outline);c.clip();c.drawImage(image,dx,dy,width,height);c.restore();
  }
  const rail=[[1106,825],[1114,806],[1115,713],[1124,697],[1120,677],[1136,653],[1153,670],
    [1170,638],[1164,564],[1141,516],[1100,472],[1071,453],[1084,452],[1123,478],[1155,516],
    [1181,551],[1194,593],[1195,637],[1190,676],[1183,716],[1172,758],[1152,797],[1149,825]];
  const french=[[397,250],[406,236],[439,220],[441,445],[399,421]];
  const stone=[[298,612],[342,610],[343,748],[320,755],[297,751]];
  const pillar=[[676,596],[706,591],[706,739],[676,739]];
  function threshold(c,key,finish,passage){
    const gate=links[key],open=passage?.gate===key?passage.open:0;
    if(gate.width>80)return;
    // Polished inlay, running in the depth direction, flush with both rooms.
    const [x,y]=gate.at;
    c.save();c.translate(x,y);
    c.transform(1,0,key==='balcony-kitchen'?-.45:-.08,.44,0,0);
    const w=key==='bedroom-terrace'?57:75;
    const paint={oak:['#85482c','#eaba7d'],cream:['#c99861','#fff4c7'],sage:['#426154','#a2b383']}[finish];
    const wood=c.createLinearGradient(-7,0,7,0);
    wood.addColorStop(0,paint[0]);wood.addColorStop(.2,paint[1]);wood.addColorStop(.72,paint[1]);wood.addColorStop(1,paint[0]);
    c.fillStyle=wood;c.globalAlpha=finish==='oak'?.68:.92;c.fillRect(-6,-w,12,w*2);
    c.fillStyle='#754222';for(const v of [-.8,0,.8]){c.beginPath();c.arc(0,w*v,2.2,0,Math.PI*2);c.fill();}
    if(open>0)glow(c,0,0,53,'rgba(255,239,162,'+open*.72+')');
    c.restore();
  }
  function fixtures(c,model,passage){
    for(const key in links){
      const finish=model.fixtures?.[key]||'oak';
      threshold(c,key,finish,passage);
      const paths={
        'bedroom-living':[rail,[[1348,830],[1355,706],[1374,684],[1397,702],[1396,842]]],
        'bedroom-terrace':[french,[[356,245],[392,263],[393,402],[355,385]]],
        'balcony-kitchen':[stone], 'kitchen-living':[pillar]
      }[key];
      if(finish!=='oak'){
        c.save();c.globalCompositeOperation='color';
        c.fillStyle=finish==='sage'?'#6d8f76':'#f8e2c0';
        for(const p of paths){path(c,p);c.fill();}
        c.restore();
      }
    }
    if(model.stairType==='open'){
      c.save();
      for(let i=1;i<stairs.length;i++){
        const [x,y]=stairs[i],span=55+(19-i)*1.82;
        c.fillStyle='#46281cb0';c.fillRect(x-span,y+4,span*2,6);
        c.fillStyle='#ffdb9c';c.fillRect(x-span,y+2,span*2,2);
      }
      c.restore();
    }
  }
  function foreground(c,image,passage,camera){
    // Occluders are traced against the same artwork. The doorway and stair
    // exist once even when the player pans all the way across the building.
    if(passage?.gate==='bedroom-living'&&passage.y>470)layer(c,image,rail);
    if(passage?.gate==='bedroom-terrace')layer(c,image,french);
    if(passage?.gate==='balcony-kitchen'&&passage.y<753)layer(c,image,stone);
    if(passage?.gate==='kitchen-living'&&passage.y<740)layer(c,image,pillar);
    layer(c,image,[[9,358],[31,372],[91,386],[143,389],[198,382],[241,397],[278,421],[278,453],[10,454]]);
    const drift=Math.max(-8,Math.min(8,(camera.w/2-camera.x)/camera.scale*.018-12));
    const front=[[0,837],[36,849],[74,887],[112,857],[180,859],[256,913],[377,944],[397,894],[414,872],[439,917],
      [481,944],[575,1009],[779,1009],[897,933],[940,875],[968,920],[1040,922],[1157,937],
      [1257,900],[1315,912],[1402,839],[1402,1122],[0,1122]];
    layer(c,image,front,drift,0);
  }
  function motes(c,now){
    if(!now)return;
    c.save();c.globalCompositeOperation='screen';
    for(let i=1;i<=27;i++){
      const a=i*731.72+now/2300;
      const x=98+(i*187)%1200+Math.cos(a)*15,y=196+(i*197)%666+Math.sin(a*.9)*23;
      c.globalAlpha=.26+.23*Math.sin(a*1.3);c.fillStyle='#fff8c7';
      c.beginPath();c.arc(x,y,1.5+i%3*.6,0,Math.PI*2);c.fill();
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
  function paintRug(c,style,center,u,v){
    if(!['daisy','sage','indigo'].includes(style))return;
    c.save();c.transform(u[0],u[1],v[0],v[1],center[0],center[1]);
    c.globalAlpha=.92;
    c.drawImage(rug(style),-1.36,-1.15,2.72,2.3);
    c.restore();
  }

  return {width,height,rooms,frames,project,unproject,stairs,onStairs,links,course,light,lamps,fixtures,foreground,motes,rug,paintRug};
})();
