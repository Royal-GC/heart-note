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
      gates:{kitchen:door([42,237,205,564],'left',true,'arch'),bedroom:{stairs:'living'}}},
    kitchen:{floor:[106,522,255,-14,-4,76],entry:[640,526],light:[749,282],
      gates:{balcony:door([27,257,180,613],'left',true,'garden'),living:door([1000,228,1160,524],'right',false,'arch')}},
    bedroom:{floor:[246,530,229,2,-10,71],entry:[650,589],light:[845,300],
      gates:{living:{stairs:'bedroom'},terrace:door([1002,211,1161,570],'right',false,'diamond')}},
    balcony:{floor:[153,535,245,-3,-7,74],entry:[707,567],gates:{kitchen:door([1004,175,1175,553],'right',false,'garden')}},
    terrace:{floor:[167,559,231,-4,-13,69],entry:[620,548],gates:{bedroom:door([24,192,183,603],'left',true,'diamond')}}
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
  async function loadRoom(place) {
    const [plate,far,trees,vine]=await Promise.all(['plate-'+place,'layer-hills','layer-trees','layer-vine'].map(load));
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
  const palettes={
    oak:['#493021','#704627','#9a6237','#c08c52','#ddb078','#f5d39b','#b38942'],
    cream:['#574634','#897354','#b19b7c','#d7c6a2','#eee1c7','#fff3d6','#ad8251'],
    sage:['#344139','#56654c','#758467','#94a182','#bdc2a0','#d6d8b8','#c8a45f']
  };
  function poly(c,points,color,stroke) {
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
    c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=.7;c.stroke();}
  }
  function line(c,points,color,width) {
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function arch(x,y,w,h,r) {
    const path=new Path2D();path.moveTo(x,y+h);path.lineTo(x,y+r);path.quadraticCurveTo(x,y,x+r,y);
    path.lineTo(x+w-r,y);path.quadraticCurveTo(x+w,y,x+w,y+r);path.lineTo(x+w,y+h);return path;
  }

  // Perspective-projected joinery for each portal face. Hardware and leaf keep a fixed hinge.
  // Authored angular keys include latch release, turn, passable at key 8, and settle.
  const keyAngles=[0,2,7,15,25,38,52,64,73,81,86,89];
  function leafFrame(gate,degrees) {
    const [l,t,r,b]=gate.opening,w=r-l,h=b-t,right=gate.hinge==='right',hinge=right?r:l;
    const a=degrees*Math.PI/180,side=right?-1:1;
    function project(u,v,thick=0){
      const depth=Math.sin(a)*u*(gate.reverse?-1:1);
      const perspective=1/(1+.17*depth);
      const x=hinge+side*(u*w*Math.cos(a)+thick*w*Math.sin(a))*perspective;
      return [x,t+h*.48+(v-.48)*h*perspective+depth*h*.052];
    }
    const projectRing=coords=>coords.map(([u,v])=>project(u,v));
    const outline=[[0,1],[0,.12],[.018,.063],[.068,.02],[.16,0],[.84,0],[.932,.02],[.982,.063],[1,.12],[1,1]];
    const shapes=[];
    const patch=(index,points)=>shapes.push([index,projectRing(points)]);
    shapes.push([1,[project(1,.12),project(1,.12,.045),project(1,1,.045),project(1,1)]]);
    patch(2,outline);
    for(const [ya,yb] of [[.13,.46],[.56,.9]]){
      patch(0,[[.12,ya],[.88,ya],[.88,yb],[.12,yb]]);
      patch(4,[[.137,ya+.01],[.865,ya+.01],[.865,yb-.012],[.137,yb-.012]]);
      patch(1,[[.17,ya+.035],[.83,ya+.035],[.83,yb-.028],[.17,yb-.028]]);
      const glass=gate.motif==='garden'&&ya<.2;
      patch(glass?'#b3beb0':3,[[.19,ya+.052],[.81,ya+.052],[.81,yb-.044],[.19,yb-.044]]);
      if(glass){
        patch(4,[[.48,ya+.035],[.52,ya+.035],[.52,yb-.028],[.48,yb-.028]]);
        patch(4,[[.18,.28],[.82,.28],[.82,.29],[.18,.29]]);
      }else if(gate.motif==='diamond'){
        patch(4,[[.5,ya+.06],[.73,(ya+yb)/2],[.5,yb-.05],[.27,(ya+yb)/2]]);
        patch(2,[[.5,ya+.08],[.67,(ya+yb)/2],[.5,yb-.07],[.33,(ya+yb)/2]]);
      }else{
        for(let i=0;i<6;i++){
          const u=.225+i*.10;
          patch(2,[[u,ya+.066],[u+.006,(ya+yb)/2],[u+.015,yb-.055],[u+.012,(ya+yb)/2]]);
        }
      }
    }
    const hardware=[];
    for(const height of [.24,.71])hardware.push([1,projectRing([[.012,height],[.08,height],[.08,height+.041],[.012,height+.041]])]);
    hardware.push([6,projectRing([[.841,.477],[.881,.481],[.881,.559],[.842,.559]])],
      [0,projectRing([[.778,.512],[.891,.505],[.9,.526],[.776,.535]])],
      [5,projectRing([[.776,.505],[.892,.498],[.899,.517],[.776,.526]])]);
    const [edgeX,edgeY]=project(1,1);
    return {shapes,hardware,shadow:[[hinge,b],[edgeX,edgeY],[edgeX+13,b+15+(edgeY-b)*.45],[hinge+6,b+5]]};
  }
  for(const room of Object.values(interiors))for(const gate of Object.values(room.gates)){
    if(gate.opening)gate.frames=keyAngles.map(angle=>leafFrame(gate,angle));
  }
  function doorLayer(c,gate,style,amount,part) {
    const [l,t,r,b]=gate.opening,w=r-l,h=b-t,p=palettes[style]||palettes.oak;
    const frame=gate.frames[Math.min(11,Math.max(0,Math.round(amount*11)))];
    c.save();c.lineJoin='round';
    if(part==='frame'){
      const outline=arch(l-3,t-3,w+6,h+3,w*.23);
      for(const [width,col] of [[14,p[0]],[11,p[3]],[5,p[4]],[1.6,p[1]]]){c.lineWidth=width;c.strokeStyle=col;c.stroke(outline);}
      poly(c,[[l-8,b-2],[r+8,b-2],[r+14,b+5],[l-12,b+5]],p[4],p[1]);
      line(c,[[l-12,b+6],[r+14,b+6]],p[1],2);
    }else{
      if(part==='back'){
        poly(c,frame.shadow,'rgba(64,39,20,.22)');
        if(amount>.1)poly(c,[[l,b],[r,b],[r+14,b+15],[l+3,b+11]],'rgba(255,231,168,.19)');
      }
      for(const [color,points] of [...frame.shapes,...frame.hardware])poly(c,points,p[color]||color);
    }
    c.restore();
  }

  // Both flights meet the same two floor cuts. Each variant carries its own tread stations.
  function makeStair(room,type){
    const lower=room==='living',open=type==='open',n=lower?(open?11:13):(open?6:7);
    const start=lower?[875,566]:[292,735],end=lower?[1049,119]:[80,792],width=lower?119:90;
    const path=Array.from({length:n+1},(_,i)=>{
      const t=i/n,curve=open?t:Math.pow(t,1.08);
      return [start[0]+(end[0]-start[0])*curve,start[1]+(end[1]-start[1])*t];
    });
    return {path,width,lower,open};
  }
  const stairs={};
  for(const name of ['living','bedroom']){
    stairs[name]={solid:makeStair(name,'solid'),open:makeStair(name,'open')};
    const gate=Object.values(interiors[name].gates).find(g=>g.stairs);
    gate.path=stairs[name].solid.path;
  }
  function stairLayer(c,stair,style,front){
    const {path,width,lower,open}=stair,p=palettes[style]||palettes.oak;
    const n=path.length-1,sign=lower?1:-1;
    const railPoint=(i,edge,dy=0)=>[path[i][0]+edge*width*.5,path[i][1]+edge*5+dy];
    const railHeight=lower?(open?61:70):(open?39:47);
    const edge=front?1:-1;
    const top=i=>railPoint(i,edge,-railHeight);
    c.save();c.lineJoin='round';c.lineCap='round';
    if(!front){
      const [x,y]=path[0];
      c.fillStyle='#60412240';c.beginPath();c.ellipse(x+18,y+9,width*.71,lower?14:10,-.08,0,Math.PI*2);c.fill();
      const side1=railPoint(0,-1),side2=railPoint(n,-1),drop=open?8:26;
      poly(c,[side1,side2,[side2[0],side2[1]+drop],[side1[0],side1[1]+drop]],p[1]);
    }
    // Far balusters first, near balusters after the traveller.
    for(let i=0;i<=n;i+=(open?3:2)){
      line(c,[railPoint(i,edge,3),top(i)],open?p[0]:p[2],open?4:8);
      if(!open){
        const [px,py]=railPoint(i,edge);
        const turned=[[px-4,py],[px-4,py-10],[px-2,py-13],[px-4,py-19],[px-2,py-24],
          [px-2,py-railHeight+20],[px-4,py-railHeight+15],[px-3,py-railHeight+8],[px+3,py-railHeight+8],
          [px+4,py-railHeight+15],[px+2,py-railHeight+20],[px+2,py-24],[px+4,py-19],[px+2,py-13],[px+4,py-10],[px+4,py]];
        poly(c,turned,p[3],p[1]);line(c,[[px-1,py-11],[px-1,py-railHeight+12]],p[4],1.2);
      }
      if(i===0 || i===n){
        const [px,py]=top(i);
        c.fillStyle=p[2];c.beginPath();c.arc(px,py-6,open?4:8,0,Math.PI*2);c.fill();
        c.fillStyle=p[4];c.beginPath();c.arc(px-2,py-8,open?1.8:3,0,Math.PI*2);c.fill();
      }
    }
    const last=top(n),first=top(0);
    if(open)line(c,[railPoint(0,edge,-railHeight*.55),railPoint(n,edge,-railHeight*.55)],p[1],3);
    line(c,[first,last],p[0],open?7:12);line(c,[[first[0],first[1]-2],[last[0],last[1]-2]],p[4],open?3:6);
    if(!front){
      const order=Array.from({length:n+1},(_,j)=>lower?n-j:j);
      for(const i of order){
        const [x,y]=path[i],l=x-width*.53,r=x+width*.53,depth=lower?10:5;
        const corners=[[l,y-4],[r,y+4],[r+sign*6,y+4-depth],[l+sign*6,y-4-depth]];
        const drop=open?(lower?7:3):(lower?Math.abs(path[1][1]-path[0][1])+1:8);
        poly(c,[[l,y-4],[r,y+4],[r,y+4+drop],[l,y-4+drop]],p[open?2:1],p[0]);
        poly(c,corners,p[i%3===0?4:3],p[1]);line(c,[[l,y-4],[r,y+4]],p[5],2);
        c.save();c.globalAlpha=.52;
        for(let j=0;j<3;j++){
          const f=(j+1)/4;
          line(c,[[l+4,y-4-depth*f],[x-width*.19,y-depth*f-2],[x+width*.21,y-depth*f+2],[r-3,y+4-depth*f]],p[2],.8);
        }
        if(!open && lower){
          const a=y+5,b=y+drop-6;
          poly(c,[[l+9,a-3],[r-9,a+3],[r-9,b+3],[l+9,b-3]],p[2],p[3]);
          line(c,[[l+14,a],[r-14,a+6]],p[4],.8);
          for(let j=0;j<2;j++){
            const yy=a+(b-a)*(.38+j*.29);
            line(c,[[l+11,yy-1],[x-18,yy-.8],[x-3,yy-1.6],[x+19,yy+1.2],[r-12,yy+3.6]],p[1],1.1);
          }
        }
        c.restore();
      }
    }else if(!open){
      const a=railPoint(0,1,7),b=railPoint(n,1,7);
      poly(c,[a,b,[b[0],b[1]+13],[a[0],a[1]+20]],p[2],p[0]);
      line(c,[a,b],p[4],2);
    }
    c.restore();
  }
  window.HeartScenes={overview,interiors,frameSpots,plates,loadRoom,paintBase,drawVine,doorLayer,stairs,stairLayer};
})();
