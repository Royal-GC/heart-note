'use strict';

(() => {
  const target = document.querySelector('[data-heart-home]');
  if (!target) return;
  const tileX = 36, tileY = 17.8, floorTop = 116;
  const places = {
    bedroom: { name: '卧室', at: [0, 0], rug: ['#c3c6d9','#f1e7da'] },
    kitchen: { name: '厨房', at: [4.22, 0], rug: ['#c7a09f','#fff0d9'] },
    living: { name: '客厅', at: [0, 4.22], rug: ['#aebdd3','#f4e8d8'] },
    balcony: { name: '花园', at: [4.22, 4.22], rug: ['#d5b8bd','#f8eada'] },
  };
  const categories = {
    seat: { name: '座椅与床', items: [['loveseat','雾蓝沙发'],['armchair','杏色软椅'],['bed','奶油木床'],['daybed','蜜桃躺椅']] },
    table: { name: '桌子与柜台', items: [['coffee','圆木茶几'],['dining','餐桌'],['desk','奶油书桌'],['range','蓝色橱柜']] },
    accent: { name: '小摆件', items: [['lamp','杏色灯'],['plant','蓝盆绿植'],['flowers','桌花'],['bookcase','矮书柜']] }
  };
  const styles = ['雾蓝毛衣','杏桃背带裙','奶油连帽衫','淡紫开衫','杏色夹克','紫贝雷帽'];
  const furnitureIds = Object.values(categories).flatMap(({items}) => items.map(([id]) => id));
  const standalone = document.documentElement.hasAttribute('data-heart-home-standalone');
  const furniture = new Image();
  const people = new Image();
  furniture.src = '/heart-note/home-furniture.webp';
  people.src = '/heart-note/home-people.webp';

  const sitting = new Image();
  sitting.src = '/heart-note/home-seated.webp';
  const cottage=new Image(), plates=new Image();
  cottage.src='/heart-note/home-cottage.webp';plates.src='/heart-note/home-rooms.webp';
  // Floor footprints, entrances and overview hit polygons use the original 500 × 750 concept coordinates.
  const rooms = {
    bedroom:{tile:[0,1],level:'二楼',mark:[183,204],floor:[236,202,14,2,-10,7],
      areas:[[[70,155],[307,144],[310,249],[75,277]]],exits:[['living','下楼',[3.75,1.25]],['balcony','去露台',[.25,2.9]]]},
    kitchen:{tile:[1,0],level:'一楼',mark:[114,375],floor:[109,429,16,3,-9,12],
      areas:[[[28,311],[198,279],[206,458],[60,506],[21,461]]],exits:[['living','去客厅',[3.75,1.15]],['balcony','去花园',[1.0,3.75]]]},
    living:{tile:[0,0],level:'一楼',mark:[322,350],floor:[285,411,21,4,-15,13],
      areas:[[[199,273],[469,263],[482,449],[329,480],[173,514],[201,451]]],
      exits:[['bedroom','上楼',[3.7,.65]],['kitchen','去厨房',[.35,3.2]],['balcony','去花园',[3.5,3.55]]]},
    balcony:{tile:[1,1],level:'庭院',mark:[321,610],floor:[268,600,22,8,-17,13],
      areas:[[[24,520],[300,496],[483,466],[499,706],[244,744],[27,705]],[[308,155],[485,144],[492,254],[328,271]]],
      exits:[['living','进客厅',[3.65,1.1]],['bedroom','上露台',[.45,3.3]],['kitchen','去厨房',[3.35,3.6]]]}
  };
  const nav = window.HeartFloor;
  target.innerHTML = `
    <div class="little-house">
      <header class="house-head">
        <div><h2>我们的小家</h2><p class="house-room-location"></p></div>
        <div class="house-view-actions"><button data-command="overview" hidden>全景</button><button data-command="wardrobe">衣橱</button></div>
      </header>
      <div class="house-stage"><canvas aria-label="小家全景，点房间进入。房内可点地板走动，点家具使用。"></canvas></div>
      <fieldset class="house-controls" aria-label="小家操作">
        <div class="house-status" role="status"></div>
        <div class="house-tools"></div>
        <div class="house-drawer" hidden></div>
        <nav class="house-rooms" aria-label="房间"></nav>
      </fieldset>
    </div>`;
  const canvas=target.querySelector('canvas'), ctx=canvas.getContext('2d');
  const house=target.querySelector('.little-house'), roomBar=target.querySelector('.house-rooms');
  const drawer=target.querySelector('.house-drawer'), status=target.querySelector('.house-status');
  const location=target.querySelector('.house-room-location'), tools=target.querySelector('.house-tools');
  const prop=name=>target.querySelector(`[data-command="${name}"]`);
  let active=false, credential='', nativePlatform='', generation=0, model=null;
  let currentRoom='living', overview=true, panel='', slot='seat', notice='';
  let camera=null, panorama=null, transition=null, frame=0, hits=[], trails={}, drag=null;
  let zoom=1, panX=0, panY=0, gesture=null;
  const pointers=new Map();

  let timer=0, poll=null, writing=false, intent=0;
  let draft=null, noteText='', reply=null, noteKey='', olderNotes=[], moreNotes=false;
  let gallery=[], galleryNext=null, galleryBusy=false, galleryError='';
  let photoBitmap=null, photoKey='', photoRequest=0, waterAt=-10000;
  let noteSignature='', markingRead=0;
  const uid=()=>crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(18)),n=>n.toString(16).padStart(2,'0')).join('');
  const peer=()=>model.role==='1'?'2':'1';
  function el(tag,text,cls) {
    const node=document.createElement(tag);
    if(text!==undefined) node.textContent=text;
    if(cls) node.className=cls;
    return node;
  }

  function addButton(parent, label, active, dataset) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(active));
    Object.assign(button.dataset, dataset);
    parent.append(button);
    return button;
  }

  function project(x, y, altitude = 0) {
    return [300+(x-y)*tileX, floorTop+(x+y)*tileY-altitude];
  }

  function polygon(points, fill, outline) {
    ctx.beginPath();
    points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function sprite(atlas, index, columns, rows, x, y, size) {
    if (!atlas.complete || !atlas.naturalWidth) return false;
    const width=atlas.naturalWidth/columns, height=atlas.naturalHeight/rows;
    const fromX=index%columns*width, fromY=Math.floor(index/columns)*height;
    ctx.drawImage(atlas,fromX,fromY,width,height,x-size/2,y-size,size,size);
    return true;
  }

  function rectangleLabel(text,x,y,color = '#5a3d53') {
    ctx.font='bold 15px sans-serif';
    const width=ctx.measureText(text).width + 17;
    ctx.fillStyle='#fff6e9f3';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x-width/2,y-14,width,22,8);
    else ctx.rect(x-width/2,y-14,width,22);
    ctx.fill();
    ctx.fillStyle=color; ctx.textAlign='center'; ctx.fillText(text,x,y+2);
  }

  function memberName(role) {
    return role===model.boyRole?'超超':'萱萱';
  }

  const pieceSize=id=>['loveseat','bed','daybed'].includes(id)?90:['range','bookcase','dining'].includes(id)?74:57;
  const pieces=place=>nav.layout(draft && place===draft.place ? draft.layout : model?.furniture[place] || {});
  function anchor(role, state=model) {
    const actor=state.actors?.[role];
    return actor ? [nav.center(actor.x),nav.center(actor.y)] : role==='1'?[2.875,3.375]:[3.375,3.125];
  }
  function sample(role,now) {
    const trail=trails[role];
    if(!trail) return {point:anchor(role),moving:false,face:1};
    let progress=Math.max(0,(now-trail.start)/190);
    const index=Math.floor(progress);
    if(index>=trail.points.length-1) return {point:trail.points[trail.points.length-1],moving:false,face:trail.face};
    const a=trail.points[index], b=trail.points[index+1];
    const face=b[0]-a[0] < b[1]-a[1] ? -1 : 1;
    trail.face=face;
    progress-=index;
    return {point:[a[0]+(b[0]-a[0])*progress,a[1]+(b[1]-a[1])*progress],moving:true,face};
  }
  function cameraTarget(w,h) {
    const [u,v]=places[currentRoom].at;
    const focus=project(u+2,v+2,38);
    const top=target.querySelector('.house-head').offsetHeight;
    const bottom=target.querySelector('.house-controls').offsetHeight+12;
    const usable=Math.max(115,h-top-bottom);
    const scale=Math.min(w/294,usable/296)*zoom;
    return {scale,x:w/2-focus[0]*scale+panX,y:top+usable*.60-focus[1]*scale+panY};
  }
  function animateCamera(fromOverview=false) {
    transition=camera && !matchMedia('(prefers-reduced-motion: reduce)').matches ? {fromOverview,start:performance.now()} : null;
    draw();
  }
  function worldPoint(event) {
    const rect=canvas.getBoundingClientRect();
    const sx=(event.clientX-rect.left-camera.x)/camera.scale, sy=(event.clientY-rect.top-camera.y)/camera.scale;
    const a=(sx-300)/tileX,b=(sy-floorTop)/tileY;
    return {sx,sy,x:(a+b)/2,y:(b-a)/2};
  }
  function roomAt(p) {
    return Object.keys(places).find(key=>{
      const [u,v]=places[key].at;
      return p.x>=u && p.x<u+4 && p.y>=v && p.y<v+4;
    });
  }
  function zone(id,x,y,w,h,point,slot) {
    hits.push({id,x,y,w,h,point,slot});
  }
  function wallObject(place,u,v) {
    const [x,y]=project(u+2.57,v,44);
    if(place==='living'){
      ctx.save();ctx.translate(x,y);ctx.transform(1,.45,0,1,0,0);
      ctx.fillStyle='#674631';ctx.fillRect(-13,-11,26,22);
      ctx.fillStyle='#f9dfaa';ctx.fillRect(-11,-9,22,18);
      if(photoBitmap){
        const w=photoBitmap.width,h=photoBitmap.height,s=Math.min(w/19,h/15);
        ctx.drawImage(photoBitmap,(w-19*s)/2,(h-15*s)/2,19*s,15*s,-9.5,-7.5,19,15);
      }else {
        ctx.fillStyle='#8ba799';ctx.fillRect(-9,-7,18,14);
        polygon([[-9,6],[-3,-1],[0,2],[4,-4],[9,6]],'#5d7f70');
      }
      ctx.restore();zone('frame',x-15,y-17,30,34,[2.57,.5]);
    }
    if(place!=='balcony'){
      const [lx,ly]=project(u+.78,v,45);
      ctx.fillStyle='#825d3d';ctx.fillRect(lx-1.6,ly-8,3,11);
      polygon([[lx-3,ly-5],[lx+3,ly-5],[lx+5,ly+1],[lx-5,ly+1]],model?.lights[place]?'#fff1a4':'#e8c488','#9a7652');
      if(model?.lights[place]){
        const glow=ctx.createRadialGradient(lx,ly,0,lx,ly,47);
        glow.addColorStop(0,'#ffe495c9');glow.addColorStop(.37,'#ffdc6e55');glow.addColorStop(1,'#ffd66c00');
        ctx.fillStyle=glow;ctx.fillRect(lx-47,ly-47,94,94);
      }
      zone('light',lx-10,ly-12,20,24,[.78,.58]);
    }
  }
  function drawRoom(place,now) {
    const [u,v]=places[place].at;
    const local=(x,y,z=0)=>project(u+x,v+y,z);
    const [topX,topY]=local(0,0);
    if(plates.naturalWidth){
      const side=plates.naturalWidth/2,[tx,ty]=rooms[place].tile;
      const plateSize=296;
      const rear={living:.521,kitchen:.543,bedroom:.523,balcony:.468}[place];
      ctx.drawImage(plates,side*tx,side*ty,side,side,topX-plateSize/2,topY-plateSize*rear,plateSize,plateSize);
    }
    wallObject(place,u,v);
    const objects=pieces(place).map(p=>({...p,type:'piece',depth:p.x+p.y}));
    if(place==='balcony' && !objects.some(p=>p.id==='plant' || p.id==='flowers'))
      objects.push({id:'plant',type:'piece',x:.65,y:3.45,depth:4.1});
    if(model) for(const [role,roomId] of Object.entries(model.positions)) {
      if(roomId!==place || (role!==model.role && !model.paired)) continue;
      const pos=sample(role,now), [x,y]=pos.point;
      objects.push({role,...pos,x,y,type:'actor',depth:x+y+.09});
    }
    objects.sort((a,b)=>a.depth-b.depth);
    let moving=false;
    for(const obj of objects) {
      const [x,y]=local(obj.x,obj.y);
      if(obj.type==='piece') {
        const plant=obj.id==='plant' || obj.id==='flowers';
        const growth=plant?Math.min(1,(model?.careTotal || 0)/12):0;
        const size=pieceSize(obj.id)*(1+growth*.26);
        const flip=(draft?.place===place?draft.flips:model?.flips?.[place])?.[obj.slot];
        ctx.save();ctx.translate(x,y);if(flip) ctx.scale(-1,1);
        sprite(furniture,furnitureIds.indexOf(obj.id),4,3,0,9,size);
        ctx.restore();
        if(plant && growth>.3){
          for(let i=0;i<Math.ceil(growth*6);i++){
            const a=i*2.4;
            ctx.fillStyle=i%2?'#dda5ac':'#fff1bc';ctx.beginPath();
            ctx.arc(x+Math.cos(a)*size*.18,y-size*.46+Math.sin(a)*6,1.75,0,2*Math.PI);ctx.fill();
          }
        }
        const action=obj.slot==='seat' ? (['bed','daybed'].includes(obj.id)?'sleep':'sit')
          : obj.slot==='table' ? (place==='kitchen'?'cook':'notes')
          : obj.id==='lamp'?'light':['flowers','plant'].includes(obj.id)?'water':'notes';
        zone(action,x-size*.42,y-size*.66,size*.84,size*.75,[obj.x,obj.y],obj.slot);
        if(action==='water' && now-waterAt<1300) {
          ctx.fillStyle='#75afd1';
          for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(x-8+i*4,y-35+(now-waterAt)/55+i%2*4,1.9,0,2*Math.PI);ctx.fill();}
          moving=true;
        }
        if(action==='notes' && model?.notes.length && !overview) {
          polygon([[x-6,y-16],[x+4,y-17],[x+6,y-12],[x-4,y-11]],'#fff1b1','#ba9b72');
        }
      } else {
        const pose=obj.moving?'walk':model.actors?.[obj.role]?.pose || 'idle';
        moving ||= obj.moving;
        const seat=objects.find(p=>p.slot==='seat');
        const seated=(pose==='sit' || pose==='sleep') && seat;
        const seatBase=seated?local(seat.x,seat.y):[x,y];
        const px=seated?seatBase[0]+(obj.role==='1'?-11:11):x;
        const py=seated?seatBase[1]-3:y;
        ctx.save();ctx.translate(px,py);
        const away=obj.role!==model.role && !model.online?.includes(obj.role);
        if(away) ctx.globalAlpha=.64;
        ctx.fillStyle='#533f572d';ctx.beginPath();ctx.ellipse(0,1,10,3.5,0,0,Math.PI*2);ctx.fill();
        const bob=obj.moving?Math.sin(now/82)*2:0;
        ctx.save();if(obj.face<0)ctx.scale(-1,1);
        if(seated && pose==='sleep'){ctx.translate(0,-9);ctx.rotate(-.8);}
        const size=seated?47:49;
        if(!sprite(seated?sitting:people,model.avatars[obj.role],3,2,0,2+bob,size))
          sprite(people,model.avatars[obj.role],3,2,0,2+bob,size);
        ctx.restore();
        if(!overview) {
          const label=pose==='sleep'?' · zZ':pose==='wave'?' · ♡':'';
          ctx.scale(.69,.69);rectangleLabel(memberName(obj.role)+label,0,seated?-62:-76);
        }
        ctx.restore();
      }
    }
    if(panel!=='decorate')for(const [to,label,point] of rooms[place].exits){
      const [x,y]=local(...point);
      ctx.save();ctx.translate(x,y);ctx.scale(.67,.67);rectangleLabel('↗ '+label,0,0,'#315348');ctx.restore();
      zone('exit',x-20,y-11,40,18,point);hits[hits.length-1].to=to;
    }
    if(place==='bedroom' && model?.bouquet?.step==='leave'){
      const [x,y]=local(1.7,.72);
      sprite(furniture,10,4,3,x,y+2,33);zone('gift',x-15,y-28,30,34,[1.7,.72]);
    }
    return moving;
  }
  function insidePolygon(x,y,vertices) {
    let inside=false;
    for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
      const [a,b]=vertices[i],[c,d]=vertices[j];
      if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
    }
    return inside;
  }
  function panoramaRoom(event){
    if(!panorama)return null;
    const box=canvas.getBoundingClientRect(), x=(event.clientX-box.left-panorama.x)/panorama.scale;
    const y=(event.clientY-box.top-panorama.y)/panorama.scale;
    return Object.keys(rooms).find(place=>rooms[place].areas.some(poly=>insidePolygon(x,y,poly)));
  }
  function drawOverview(w,h,now,focus=0){
    if(!cottage.naturalWidth)return false;
    const top=target.querySelector('.house-head').offsetHeight*.57;
    const bottom=target.querySelector('.house-controls').offsetHeight*.85;
    const available=Math.max(h*.48,h-top-bottom);
    const scale=Math.min(w/500,available/750)*zoom*(1+focus*1.1);
    const [mx,my]=rooms[currentRoom].mark;
    panorama={scale,x:w*.5-(250+(mx-250)*focus)*scale+panX,y:top+available*.50-(375+(my-375)*focus)*scale+panY};
    ctx.save();ctx.translate(panorama.x,panorama.y);ctx.scale(scale,scale);
    ctx.drawImage(cottage,0,0,500,750);
    let moving=false;
    for(const [id,info] of Object.entries(rooms)){
      const [ox,oy,xx,xy,yx,yy]=info.floor;
      // At house scale the architectural map shows the furnished rooms. Only render additions
      // to the default arrangement here; room detail always renders the full editable layout.
      const items=model?.layoutVersions?.[id] ? pieces(id).map(p=>({...p,piece:true})) : [];
      if(model)for(const [role,room] of Object.entries(model.positions)){
        if(id!==room || (role!==model.role && !model.paired))continue;
        const sampleNow=sample(role,now),[x,y]=sampleNow.point;
        moving ||= sampleNow.moving;
        items.push({x,y,role,moving:sampleNow.moving});
      }
      items.sort((a,b)=>(a.x-b.x)*xy+(a.y-b.y)*yy);
      for(const item of items){
        const x=ox+item.x*xx+item.y*yx, y=oy+item.x*xy+item.y*yy;
        if(item.piece){
          ctx.save();ctx.translate(x,y);if(model?.flips?.[id]?.[item.slot])ctx.scale(-1,1);
          sprite(furniture,furnitureIds.indexOf(item.id),4,3,0,2,pieceSize(item.id)*.50);
          ctx.restore();
        } else {
          const pose=model.actors?.[item.role]?.pose;
          sprite(!item.moving && ['sit','sleep'].includes(pose)?sitting:people,model.avatars[item.role],3,2,x,y,36);
        }
      }
      if(model?.lights[id]){
        const g=ctx.createRadialGradient(ox,oy-26,1,ox,oy-26,55);
        g.addColorStop(0,'#ffdb7b82');g.addColorStop(1,'#ffcf7200');ctx.fillStyle=g;ctx.fillRect(ox-55,oy-82,110,110);
      }
      const [x,y]=info.mark;
      ctx.save();ctx.translate(x,y-34);ctx.scale(.90,.90);rectangleLabel(places[id].name,0,0,'#3e4e40');ctx.restore();
    }
    ctx.restore();return moving;
  }
  function draw(now=performance.now()) {
    cancelAnimationFrame(frame);
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(!ctx || !w || !h)return;
    const ratio=Math.min(3,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    const t=transition?Math.max(0,Math.min(1,(now-transition.start)/450)):1;
    const ease=t*t*(3-2*t);
    if(t>=1)transition=null;
    hits=[];let moving=false;
    if(overview || transition?.fromOverview){
      const focus=transition?(overview?1-ease:ease):0;
      moving=drawOverview(w,h,now,focus);
    }
    if(!overview || transition && !transition.fromOverview){
      camera=cameraTarget(w,h);
      ctx.save();
      if(transition)ctx.globalAlpha=overview?1-ease:ease;
      ctx.translate(camera.x,camera.y);ctx.scale(camera.scale,camera.scale);
      moving=drawRoom(currentRoom,now) || moving;
      for(const hit of hits)hit.place=currentRoom;
      ctx.restore();
    }
    if(!camera)camera=cameraTarget(w,h);
    if(active && (moving || transition))frame=requestAnimationFrame(draw);
  }
  async function fetchAPI(path,body,signal) {
    const response=await fetch('/heart-note/api/'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',signal
    });
    const result=await response.json();
    if(!response.ok) throw Error(result.error || 'network');
    return result;
  }
  async function thumbnail(id) {
    const result=await fetch('/heart-note/api/vault/photos/'+encodeURIComponent(id),{
      headers:{Authorization:'Bearer '+credential},credentials:'omit',cache:'no-store'
    });
    if(!result.ok) throw Error('photo');
    const url=URL.createObjectURL(await result.blob());
    try {
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
      const out=document.createElement('canvas'), factor=Math.min(1,380/Math.max(img.width,img.height));
      out.width=Math.max(1,Math.round(img.width*factor));out.height=Math.max(1,Math.round(img.height*factor));
      out.getContext('2d').drawImage(img,0,0,out.width,out.height);
      return out;
    } finally {URL.revokeObjectURL(url);}
  }
  async function syncPhoto(id) {
    if(photoKey===id) return;
    photoKey=id;photoBitmap=null;const ticket=++photoRequest;
    if(!id) return;
    try {const picture=await thumbnail(id);if(ticket===photoRequest) {photoBitmap=picture;draw();}}
    catch {if(ticket===photoRequest)photoKey='';}
  }
  function view(next) {
    if(model && next.revision<model.revision) return;
    const now=performance.now();
    if(!model) currentRoom=next.positions[next.role];
    else for(const role of Object.keys(next.positions)) {
      const room=next.positions[role], oldRoom=model.positions[role];
      if(room!==oldRoom){delete trails[role];continue;}
      const dest=anchor(role,next), old=anchor(role,model);
      if(dest[0]===old[0] && dest[1]===old[1])continue;
      const start=sample(role,now).point;
      trails[role]={...nav.route(start,dest,nav.layout(next.furniture[room])),start:now,face:1};
    }
    model=next;
    void syncPhoto(next.frame || null);
    render();draw();
  }
  function schedule(delay) {
    clearTimeout(timer);
    if(active && !document.hidden)timer=setTimeout(read,delay);
  }
  async function read() {
    if(!active || document.hidden || poll)return;
    const stamp=generation, controller=new AbortController();
    poll=controller;
    const timeout=setTimeout(()=>controller.abort(),14000);
    let delay=150;
    try {
      const query=model?'&after='+model.revision+'&online='+(model.online||[]).join(''):'';
      const next=await fetchAPI('home?live=1'+query,null,controller.signal);
      if(stamp===generation){
        if(notice==='小家正在重连…')notice='';
        if(nativePlatform && (!next.identityKnown || (next.role===next.boyRole)!==(nativePlatform==='ios'))) {
          const resolved=await fetchAPI('home',{action:'resident',platform:nativePlatform},controller.signal);
          if(stamp===generation)view(resolved);
        } else view(next);
      }
    } catch {
      if(stamp===generation && !document.hidden){notice='小家正在重连…';render();}
      delay=1700;
    } finally {
      clearTimeout(timeout);
      if(poll===controller){poll=null;schedule(delay);}
    }
  }
  const errors={house_layout_changed:'对方刚刚改过布置。重新打开布置就能看到最新布局。',
    house_cell_occupied:'这一格已经有家具了。',house_photo_missing:'这张照片已经从相册移除。',
    house_kitchen_busy:'厨房状态已更新，请再看看。',house_flowers_wait:'床头已经有一束花等着对方。'};
  async function update(action) {
    if(!active || !model || writing) return false;
    const stamp=generation, controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    writing=true;
    target.querySelector(".house-controls").disabled=true;
    try {
      const next=await fetchAPI('home',action,controller.signal);
      if(stamp!==generation)return false;
      notice='';view(next);return true;
    } catch(error) {
      if(stamp===generation){notice=errors[error.message] || '没能同步，可以再试一次。';render();}
      return false;
    } finally {clearTimeout(timeout);if(stamp===generation){writing=false;target.querySelector(".house-controls").disabled=false;}}
  }
  function closePanel() {
    ++galleryTicket;
    panel='';draft=null;drag=null;reply=null;noteSignature='';
    gallery=[];galleryNext=null;galleryError='';galleryBusy=false;
    drawer.replaceChildren();delete drawer.dataset.gallery;drawer.hidden=true;
  }
  async function visit(place) {
    if(!model || writing)return;
    const wasOverview=overview;
    ++intent;closePanel();currentRoom=place;overview=false;notice='';
    zoom=1;panX=panY=0;render();animateCamera(wasOverview);
    if(model.positions[model.role]!==place && !await update({action:'move',place})) {
      if(model){currentRoom=model.positions[model.role];render();animateCamera();}
    }
  }
  function hitAction(kind) {
    const match=[...hits].reverse().find(h=>h.id===kind && h.place===currentRoom);
    return match || {id:kind,point:[2,2]};
  }
  async function walk(dest,pose='idle',then=null) {
    if(writing || !model)return;
    const ticket=++intent, room=currentRoom, role=model.role;
    const start=sample(role,performance.now()).point;
    const path=nav.route(start,dest,pieces(room));
    const ok=await update({action:'walk',place:room,x:path.x,y:path.y,pose});
    if(!ok || !then || ticket!==intent)return;
    const trail=trails[role];
    const remaining=trail?Math.max(0,trail.start+(trail.points.length-1)*190-performance.now()):0;
    setTimeout(()=>{if(active && ticket===intent && !overview && currentRoom===room)then();},remaining);
  }
  function interact(hit) {
    const id=hit.id;
    let [x,y]=hit.point;
    if(hit.slot || id==='water') {
      x+=id==='sit' || id==='sleep' ? (model.role==='1'?-.24:.32):.35;
      y+=.56;
    }
    if(id==='exit'){void walk([x,y],'idle',()=>void visit(hit.to));return;}
    if(id==='gift'){void walk([x,y],'idle',()=>openPanel('flowers'));return;}
    if(id==='sit'||id==='sleep'){void walk([x,y],id);return;}
    void walk([x,y],'idle',()=>{
      if(id==='light')void update({action:'light',place:currentRoom,on:!model.lights[currentRoom]});
      else if(id==='water') {
        if(model.wateredToday){notice='今天已经浇过水了。';render();return;}
        void update({action:'water'}).then(ok=>{if(ok){waterAt=performance.now();draw();}});
      } else if(['notes','frame','cook'].includes(id))openPanel(id);
    });
  }
  function openPanel(kind) {
    if(panel===kind){closePanel();render();draw();return;}
    closePanel();if(kind==='frame')galleryPage=0;panel=kind;notice='';
    if(kind==='decorate'){
      const slots=model.furniture[currentRoom];
      draft={place:currentRoom,layout:{seat:null,table:null,accent:null,...JSON.parse(JSON.stringify(slots))},
        flips:{...model.flips?.[currentRoom]},version:model.layoutVersions?.[currentRoom]||0};
    }
    if(kind==='notes'){olderNotes=[];moreNotes=model.olderNotes;}
    render();draw();
    if(kind==='frame')void loadGallery();
  }
  function command(parent,label,cmd,selected=false) {
    return addButton(parent,label,selected,{command:cmd});
  }
  function render() {
    const name=places[currentRoom].name;
    target.querySelector('h2').textContent=overview?'我们的小家':name;
    prop('overview').hidden=overview;
    prop('wardrobe').disabled=!model;
    house.classList.toggle('is-room',!overview);
    house.classList.toggle('is-overview',overview);
    house.classList.toggle('has-panel',!!panel);
    if(!model){location.textContent='';status.textContent=notice || '正在开门…';return;}
    const other=peer(), online=(model.online||[]).includes(other);
    location.textContent=model.paired ? memberName(other)+(online?'在':'上次在')+places[model.positions[other]].name : '等待对方入住';
    const unread=model.notes.filter(n=>n.author!==model.role && n.seq>(model.readThrough?.[model.role]||0)).length;
    const recent=model.invite && Date.now()-Date.parse(model.invite.at)<900000;
    status.textContent=notice || (panel?({decorate:'拖动家具或选择格子摆放',wardrobe:'选择你的造型',notes:'茶几上的纸条',frame:'从双人相册选一张照片',cook:'两个人的厨房'}[panel]):
      unread?'茶几上有新的纸条':recent?(model.invite.by===model.role?'已邀请对方去':'对方请你去')+places[model.invite.place].name+'坐坐':
      overview?'点一个房间，进去看看':currentRoom==='balcony'?plantLabel():'点地板走动，点家具互动');
    roomBar.hidden=!!panel;
    for(const btn of roomBar.children)btn.setAttribute('aria-pressed',String(!overview && currentRoom===btn.dataset.room));
    tools.replaceChildren();
    if(overview && !panel){command(tools,'回家手记','journal');command(tools,'找对方','find').disabled=!model.paired;}
    if(!overview && !panel) {
      const primary=currentRoom==='living'?[['纸条','notes'],['照片墙','frame']]:currentRoom==='kitchen'?[['做饭','cook']]:
        currentRoom==='bedroom'?[['休息','rest'],['床头花束','flowers']]:[['浇水','water'],['摘花','flowers']];
      for(const [label,id] of primary)command(tools,label,id);
      command(tools,'布置','decorate');command(tools,'更多','more');
    }
    if(panel && panel!=='more' && !notice) status.textContent='';
    if(panel==='more')status.textContent='房间互动';
    if(!panel){drawer.hidden=true;return;}
    drawer.hidden=false;
    if(panel==='notes'){renderNotes();return;}
    if(panel==='frame' && drawer.dataset.gallery===String(gallery.length)+galleryBusy+galleryError+galleryNext)return;
    drawer.replaceChildren();delete drawer.dataset.gallery;
    const bar=el('div',undefined,'house-panel-head');
    const title={notes:'茶几纸条',frame:'照片墙',cook:'厨房接力',decorate:'布置'+name,wardrobe:'衣橱',more:name,journal:'回家手记',flowers:'床头花束'};
    bar.append(el('strong',title[panel]));command(bar,panel==='decorate'?'取消':'收起','close');
    drawer.append(bar);
    if(panel==='wardrobe') {
      const list=el('div',undefined,'house-picks wardrobe');
      styles.forEach((label,avatar)=>{
        if((avatar%2===0)===(model.role===model.boyRole))thumb(addButton(list,label,model.avatars[model.role]===avatar,{avatar}),'person',avatar,3,2);
      });
      drawer.append(list);
    } else if(panel==='decorate')renderLayout();
    else if(panel==='frame')renderGallery();
    else if(panel==='cook')renderCook();
    else if(panel==='journal'){
      const log=el('div',undefined,'house-note-list');
      if(!model.journal?.length)log.append(el('p','你们浇花、做饭、留纸条的日子会记在这里。'));
      for(const event of [...(model.journal || [])].reverse()){
        const entry=el('article');entry.append(el('strong',memberName(event.by)+event.text));
        entry.append(el('p',new Date(event.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})));
        log.append(entry);
      }
      drawer.append(log);
    } else if(panel==='flowers'){
      const bouquet=model.bouquet;
      if(bouquet?.step==='leave'){
        drawer.append(el('p',memberName(bouquet.by)+'摘了一束花，放在卧室床头。'));
        if(bouquet.by!==model.role && currentRoom==='bedroom')command(drawer,'收下花束','keep');
        else if(currentRoom==='balcony')addButton(drawer,'去卧室看看',false,{room:'bedroom'});
      } else if(currentRoom==='balcony'){
        command(drawer,'摘一束花留在对方床头','leave-flowers');
      } else {
        drawer.append(el('p',bouquet?'上次的花束已经收好。':'床头花瓶还空着。'));
        addButton(drawer,'去花园摘花',false,{room:'balcony'});
      }
    }
    else if(panel==='more') {
      const list=el('div',undefined,'house-options');
      command(list,model.lights[currentRoom]?'关灯':'开灯','light');
      command(list,'比个心','wave');command(list,'邀请对方','invite').disabled=!model.paired;
      if(pieces(currentRoom).some(p=>p.slot==='seat'))command(list,'坐一会儿','rest');
      command(list,'读纸条','notes');command(list,'回家手记','journal');drawer.append(list);
    }
  }

  function thumb(button,kind,index,cols,rows) {
    const icon=el('span',undefined,'house-thumb '+kind);
    icon.style.backgroundPosition=(index%cols)*100/(cols-1)+'% '+Math.floor(index/cols)*100/(rows-1)+'%';
    icon.style.backgroundSize=cols*100+'% '+rows*100+'%';
    button.prepend(icon);
  }
  function renderLayout() {
    const tabs=el('div',undefined,'house-slots');
    for(const [key,category] of Object.entries(categories))addButton(tabs,category.name,key===slot,{slot:key});
    drawer.append(tabs);
    const list=el('div',undefined,'house-picks furnishings'), entry=draft.layout[slot];
    for(const [id,name] of categories[slot].items)thumb(addButton(list,name,entry?.[0]===id,{item:id}),'furniture',furnitureIds.indexOf(id),4,3);
    drawer.append(list);
    const row=el('div',undefined,'house-options');
    if(entry) {
      const grid=el('div',undefined,'house-grid');
      for(let i=0;i<9;i++) {
        const x=i%3,y=Math.floor(i/3),chosen=entry[1]===x && entry[2]===y;
        const b=addButton(grid,chosen?'●':'·',chosen,{cell:i});
        b.setAttribute('aria-label','第'+(y+1)+'行第'+(x+1)+'格');
      }
      row.append(grid);command(row,'换朝向','flip');command(row,'收起家具','remove');
    }
    command(row,'保存布置','save');drawer.append(row);
  }
  function arrange(x,y) {
    if(!draft?.layout[slot])return;
    const taken=Object.entries(draft.layout).some(([key,p])=>key!==slot && p && p[1]===x && p[2]===y);
    if(taken)notice='这一格已经有家具了。';
    else {draft.layout[slot]=[draft.layout[slot][0],x,y];notice='';}
    render();draw();
  }
  function plantLabel() {
    const growth=model.careTotal;
    return (growth<3?'新芽':growth<9?'舒展的叶子':'繁茂的绿植')+' · 两人已浇水 '+growth+' 次';
  }
  function renderCook() {
    const meal=model.supper, list=el('div',undefined,'house-options');
    if(meal?.step==='prepare'){
      drawer.append(el('p',memberName(meal.by)+'备好了'+meal.dish+'的食材。'));
      command(list,meal.by===model.role?'等对方来掌勺':'接力做好这道菜','serve').disabled=meal.by===model.role;
    } else {
      drawer.append(el('p',meal?'上桌啦！你们一起做了'+meal.dish+'。':'先选一道菜备料，再由对方掌勺。'));
      if(meal){
        const diners=meal.diners || [];
        command(list,diners.includes(model.role)?'已经尝过':'尝一口','enjoy').disabled=diners.includes(model.role);
        if(diners.length===2)drawer.append(el('p','两个人都尝过这道菜了。'));
      }
      for(const dish of ['番茄炒蛋','青菜面','双人饭团'])addButton(list,dish,false,{dish});
    }
    drawer.append(list);
  }
  function renderNotes() {
    // Keep the live text field mounted when another resident walks or leaves a note.
    if(!drawer.querySelector('textarea')) {
      drawer.replaceChildren();
      const bar=el('div',undefined,'house-panel-head');
      bar.append(el('strong','茶几纸条'));command(bar,'收起','close');drawer.append(bar);
      const input=el('textarea');input.maxLength=240;input.rows=2;input.placeholder='给对方留句话…';
      input.setAttribute('aria-label','纸条内容');input.value=noteText;
      input.addEventListener('input',()=>{noteText=input.value;noteKey='';prop('send-note').disabled=!noteText.trim();});
      const actions=el('div',undefined,'house-note-actions');
      const quoted=el('small',undefined,'house-quote');actions.append(quoted);
      command(actions,'取消回复','unquote');command(actions,'留下纸条','send-note');
      drawer.append(input,actions,el('div',undefined,'house-note-list'));
      noteSignature='';
    }
    prop('send-note').disabled=!noteText.trim();
    prop('unquote').hidden=!reply;
    drawer.querySelector('.house-quote').textContent=reply?'回复 '+memberName(reply.author)+'：'+reply.text:'';
    const notes=[...new Map([...model.notes,...olderNotes].map(n=>[n.seq,n])).values()].sort((a,b)=>b.seq-a.seq);
    const signature=notes.map(n=>n.seq).join(',')+':'+moreNotes+':'+(model.readThrough?.[peer()]||0);
    if(signature!==noteSignature){
      noteSignature=signature;
      const list=drawer.querySelector('.house-note-list');list.replaceChildren();
      if(!notes.length)list.append(el('p','茶几上还没有纸条。'));
      for(const n of notes) {
        const card=el('article'), head=el('div',undefined,'house-note-head');
        const stamp=new Date(n.at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        head.append(el('strong',memberName(n.author)),el('small',stamp));
        if(n.author===model.role && n.seq<=(model.readThrough?.[peer()]||0))head.append(el('small','已读'));
        if(n.author!==model.role)addButton(head,'回复',false,{reply:n.seq});
        card.append(head);
        if(n.quote)card.append(el('blockquote',n.quote));
        card.append(el('p',n.text));list.append(card);
      }
      if(moreNotes)command(list,'更早的纸条','older');
    }
    const newest=model.notes.find(n=>n.author!==model.role);
    if(newest && newest.seq>(model.readThrough?.[model.role]||0) && newest.seq>markingRead) {
      const stamp=generation;
      markingRead=newest.seq;
      void fetchAPI('home',{action:'read',seq:newest.seq}).then(next=>{
        if(stamp===generation)view(next);
      }).catch(()=>{}).finally(()=>{if(stamp===generation)markingRead=0;});
    }
  }
  let galleryPage=0, galleryTicket=0;
  async function loadGallery(before) {
    if(galleryBusy || panel!=='frame')return;
    const stamp=generation,ticket=++galleryTicket;
    galleryBusy=true;galleryError='';render();
    try {
      const result=await fetchAPI('vault'+(before?'?before='+before:''),null);
      if(stamp!==generation || ticket!==galleryTicket || panel!=='frame') return;
      gallery=before?gallery.concat(result.photos):result.photos;
      galleryNext=result.nextBefore;
    } catch {
      if(stamp===generation && ticket===galleryTicket)galleryError='相册暂时打不开。';
    } finally {if(stamp===generation && ticket===galleryTicket){galleryBusy=false;render();}}
  }
  function renderGallery() {
    drawer.dataset.gallery=String(gallery.length)+galleryBusy+galleryError+galleryNext;
    if(!gallery.length)drawer.append(el('p',galleryBusy?'正在打开相册…':galleryError || '双人相册里还没有照片。'));
    const list=el('div',undefined,'house-gallery');
    for(const photo of gallery.slice(galleryPage*6,galleryPage*6+6)) {
      const b=addButton(list,'',model.frame===photo.id,{photo:photo.id});
      b.setAttribute('aria-label','挂上'+new Date(photo.at).toLocaleDateString('zh-CN')+'的照片');
      b.textContent='照片';
      void thumbnail(photo.id).then(canvas=>{if(b.isConnected)b.replaceChildren(canvas);}).catch(()=>{});
    }
    drawer.append(list);
    const row=el('div',undefined,'house-options');
    if(galleryPage>0)command(row,'上一页','gallery-prev');
    if(galleryPage*6+6<gallery.length || galleryNext)command(row,'下一页','gallery-next');
    if(galleryError)command(row,'重试','gallery-retry');
    if(model.frame)command(row,'取下相片','unframe');
    drawer.append(row);
  }
  function pickFurniture(id) {
    const entry=draft.layout[slot];
    if(entry){draft.layout[slot]=[id,entry[1],entry[2]];}
    else {
      const used=new Set(Object.values(draft.layout).filter(Boolean).map(p=>p[1]+','+p[2]));
      for(let i=0;i<9;i++){
        const x=i%3,y=Math.floor(i/3);
        if(!used.has(x+','+y)){draft.layout[slot]=[id,x,y];break;}
      }
    }
    render();draw();
  }
  function openOverview() {
    ++intent;closePanel();overview=true;notice='';zoom=1;panX=panY=0;render();animateCamera();
  }
  async function clickControl(data) {
    if(!model)return;
    if(data.command==='close'){++intent;closePanel();notice='';render();draw();return;}
    if(writing)return;
    if(data.room){await visit(data.room);return;}
    if(data.slot){slot=data.slot;render();return;}
    if(data.item && draft){pickFurniture(data.item);return;}
    if(data.cell!==undefined && draft){const i=Number(data.cell);arrange(i%3,Math.floor(i/3));return;}
    if(data.avatar!==undefined){await update({action:'avatar',avatar:Number(data.avatar)});return;}
    if(data.photo){if(await update({action:'frame',photo:data.photo})){closePanel();render();draw();}return;}
    if(data.reply){reply=[...model.notes,...olderNotes].find(n=>n.seq===Number(data.reply));noteKey='';render();drawer.querySelector('textarea').focus();return;}
    if(data.dish){await update({action:'cook',id:uid(),dish:data.dish,step:'prepare'});return;}
    const cmd=data.command;
    if(cmd==='overview'){openOverview();return;}
    if(cmd==='decorate'||cmd==='wardrobe'||cmd==='more'){++intent;openPanel(cmd);return;}
    if(['notes','frame','cook','light','water','rest'].includes(cmd)){
      if(cmd==='frame'){galleryPage=0;}
      const seat=pieces(currentRoom).find(p=>p.slot==='seat');
      if(cmd==='rest' && !seat){notice='可以先在这里摆一张床或椅子。';render();return;}
      const id=cmd==='rest'?(['bed','daybed'].includes(seat.id)?'sleep':'sit'):cmd;
      closePanel();render();draw();interact(hitAction(id));return;
    }
    if(cmd==='flowers'||cmd==='journal'){openPanel(cmd);return;}
    if(cmd==='find'){await visit(model.positions[peer()]);return;}
    if(cmd==='leave-flowers'){await update({action:'bouquet',step:'leave',id:uid()});return;}
    if(cmd==='keep'){await update({action:'bouquet',step:'keep',id:model.bouquet.id});return;}
    if(cmd==='enjoy'){await update({action:'enjoy',id:model.supper.id});return;}
    if(cmd==='wave'){closePanel();render();await walk(anchor(model.role),'wave');return;}
    if(cmd==='invite'){await update({action:'invite',place:currentRoom,id:uid()});return;}
    if(cmd==='serve'){await update({action:'cook',id:model.supper.id,dish:model.supper.dish,step:'serve'});return;}
    if(cmd==='flip' && draft){draft.flips[slot]=!draft.flips[slot];draw();return;}
    if(cmd==='remove' && draft){draft.layout[slot]=null;render();draw();return;}
    if(cmd==='save' && draft){
      if(await update({action:'layout',place:currentRoom,layout:draft.layout,flips:draft.flips,version:draft.version})){
        closePanel();notice='布置已保存。';render();draw();
      }return;
    }
    if(cmd==='unquote'){reply=null;noteKey='';render();return;}
    if(cmd==='send-note'){
      const text=noteText.trim();if(!text)return;
      noteKey ||= uid();
      if(await update({action:'note',id:noteKey,text,replyTo:reply?.seq})){
        if(noteText.trim()===text){noteText='';drawer.querySelector('textarea').value='';reply=null;noteKey='';}
        render();
      }return;
    }
    if(cmd==='older'){
      const all=[...model.notes,...olderNotes];if(!all.length)return;
      const stamp=generation;
      try {
        const page=await fetchAPI('home/notes?before='+Math.min(...all.map(n=>n.seq)),null);
        if(stamp===generation && panel==='notes'){olderNotes.push(...page.notes);moreNotes=page.olderNotes;render();}
      }catch{notice='暂时读不到更早的纸条。';render();}return;
    }
    if(cmd==='gallery-prev'||cmd==='gallery-next'){
      if(cmd==='gallery-next' && galleryPage*6+6>=gallery.length && galleryNext)await loadGallery(galleryNext);
      galleryPage=Math.min(Math.max(0,Math.ceil(gallery.length/6)-1),Math.max(0,galleryPage+(cmd==='gallery-prev'?-1:1)));
      delete drawer.dataset.gallery;render();return;
    }
    if(cmd==='gallery-retry'){await loadGallery();return;}
    if(cmd==='unframe' && await update({action:'frame',photo:null})){closePanel();render();draw();}
  }
  for(const [place,room] of Object.entries(places))addButton(roomBar,room.name,false,{room:place});
  house.addEventListener('click',event=>{const btn=event.target.closest('button');if(btn)void clickControl(btn.dataset);});
  function hitAt(p) {
    return [...hits].reverse().find(h=>h.place===currentRoom && p.sx>=h.x && p.sx<=h.x+h.w && p.sy>=h.y && p.sy<=h.y+h.h);
  }
  function boundPan(){
    const rect=canvas.getBoundingClientRect();
    panX=Math.max(-rect.width*.46*zoom,Math.min(rect.width*.46*zoom,panX));
    panY=Math.max(-rect.height*.46*zoom,Math.min(rect.height*.46*zoom,panY));
  }
  function pinchDistance(){
    const [a,b]=Array.from(pointers.values());
    return Math.hypot(a.x-b.x,a.y-b.y);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active || !model || writing || transition)return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){drag=null;gesture={pinch:Math.max(1,pinchDistance()),zoom,moved:true};return;}
    if(pointers.size!==1)return;
    gesture={x:e.clientX,y:e.clientY,panX,panY,moved:false};
    if(panel==='decorate'){
      const hit=hitAt(worldPoint(e));
      if(hit?.slot){slot=hit.slot;drag={pointer:e.pointerId};render();}
    }
  });
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId) || !gesture)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(gesture.pinch && pointers.size===2){
      zoom=Math.max(.85,Math.min(2.4,gesture.zoom*pinchDistance()/gesture.pinch));boundPan();draw();return;
    }
    if(gesture.pinch)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!gesture.moved && Math.hypot(dx,dy)<7)return;
    gesture.moved=true;
    if(drag && panel==='decorate'){
      const p=worldPoint(e),[u,v]=places[currentRoom].at;
      if(roomAt(p)===currentRoom)arrange(Math.min(2,Math.max(0,Math.round((p.x-u-.78)/1.13))),
                                        Math.min(2,Math.max(0,Math.round((p.y-v-.82)/1.02))));
    }else {panX=gesture.panX+dx;panY=gesture.panY+dy;boundPan();draw();}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!pointers.delete(e.pointerId))return;
    const tap=gesture && !gesture.moved && !drag;
    if(!pointers.size)gesture=null;
    drag=null;
    if(!tap || !active || writing || panel==='decorate')return;
    if(panel){++intent;closePanel();render();return;}
    if(overview){const room=panoramaRoom(e);if(room)void visit(room);return;}
    const p=worldPoint(e), hit=hitAt(p);
    if(hit){interact(hit);return;}
    if(roomAt(p)===currentRoom){const [u,v]=places[currentRoom].at;void walk([p.x-u,p.y-v]);}
  });
  canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);gesture=null;drag=null;});
  canvas.addEventListener('wheel',e=>{
    if(!model)return;e.preventDefault();
    zoom=Math.max(.85,Math.min(2.4,zoom*Math.exp(-e.deltaY*.0015)));boundPan();draw();
  },{passive:false});
  function switchActivity(next,platform='') {
    next=typeof next==='string' && /^[A-Za-z0-9_-]{43}$/.test(next)?next:'';
    if(next===credential && platform===nativePlatform)return;
    ++generation;++intent;++galleryTicket;++photoRequest;
    clearTimeout(timer);if(poll)poll.abort();poll=null;writing=false;
    active=!!next;credential=next;nativePlatform=platform;target.querySelector('.house-controls').disabled=false;
    model=null;markingRead=0;photoKey='';photoBitmap=null;noteText='';noteKey='';olderNotes=[];trails={};notice='';
    overview=true;currentRoom='living';transition=null;zoom=1;panX=panY=0;pointers.clear();gesture=null;closePanel();tools.replaceChildren();render();draw();
    if(active)void read();
  }
  if(standalone)window.heartHomeNative=(token,platform)=>switchActivity(token,['ios','android'].includes(platform)?platform:'');
  else window.addEventListener('heart-home-visibility',e=>{let token='';try{if(e.detail?.visible)token=localStorage.getItem('heart-note-session');}catch{}switchActivity(token);});
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){if(poll)poll.abort();}else if(active)void read();});
  for(const sheet of [people,furniture,sitting,cottage,plates])sheet.onload=()=>draw();
  if(window.ResizeObserver)new ResizeObserver(()=>draw()).observe(canvas);else window.addEventListener('resize',()=>draw());
  render();draw();
})();
