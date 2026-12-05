'use strict';

(() => {
  const target = document.querySelector('[data-heart-home]');
  if (!target) return;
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
  const pieceMasks=new Map();
  const standalone = document.documentElement.hasAttribute('data-heart-home-standalone');
  const furniture = new Image();
  const people = new Image();
  furniture.src = 'home-props.webp';
  people.src = 'home-people.webp';

  const sitting = new Image();
  sitting.src = 'home-seated.webp';
  const cottage=new Image();
  cottage.src='home-shell.webp';
  // Floor footprints, entrances and overview hit polygons use the original 500 × 750 concept coordinates.
  const rooms = {
    bedroom:{tile:[0,1],level:'二楼',mark:[183,204],focus:[190,204,242],floor:[112,222,45,-4,-6,11],
      areas:[[[70,155],[307,144],[310,249],[75,277]]],exits:[['living','下楼',[3.75,1.25]],['balcony','去露台',[.25,2.9]]]},
    kitchen:{tile:[1,0],level:'一楼',mark:[114,375],focus:[113,395,198],floor:[85,389,33,-4,-6,26],
      areas:[[[28,311],[198,279],[206,458],[60,506],[21,461]]],exits:[['living','去客厅',[3.75,1.15]],['balcony','去花园',[1.0,3.75]]]},
    living:{tile:[0,0],level:'一楼',mark:[322,350],focus:[327,374,225],floor:[247,378,48,-4,-9,24],
      areas:[[[199,273],[469,263],[482,449],[329,480],[173,514],[201,451]]],
      exits:[['bedroom','上楼',[3.7,.65]],['kitchen','去厨房',[.35,3.2]],['balcony','去花园',[3.5,3.55]]]},
    balcony:{tile:[1,1],level:'庭院',mark:[321,610],focus:[259,615,233],floor:[236,612,43,-7,-25,22],
      areas:[[[24,520],[300,496],[483,466],[499,706],[244,744],[27,705]],[[308,155],[485,144],[492,254],[328,271]]],
      exits:[['living','进客厅',[3.65,1.1]],['bedroom','上露台',[.45,3.3]],['kitchen','去厨房',[3.35,3.6]]]}
  };
  const nav = window.HeartFloor;
  target.innerHTML = `
    <div class="little-house">
      <section class="house-opening" role="status" aria-live="polite">
        <div class="opening-card"><div class="opening-window" aria-hidden="true"><i></i></div>
        <h2>正在打开小家</h2><p>准备房间和家具…</p><progress max="5" value="0" aria-label="小家加载进度"></progress>
        <button type="button" data-command="retry" hidden>重新加载</button></div></section>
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
  let camera=null, transition=null, frame=0, hits=[], trails={}, drag=null;
  let selected='seat', ambientTimer=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let zoom=1, panX=0, panY=0, gesture=null, overviewView=null;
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

  function floorPixel(place,x,y,z=0) {
    const [ox,oy,xx,xy,yx,yy]=rooms[place].floor;
    return [ox+x*xx+y*yx,oy+x*xy+y*yy-z];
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
  // Sample once at thumbnail resolution. Touches through a transparent corner reach the floor or the piece behind.
  function buildPieceMasks(){
    const tile=40, atlas=document.createElement('canvas');
    atlas.width=tile*4;atlas.height=tile*3;
    const c=atlas.getContext('2d',{willReadFrequently:true});
    if(!c)return;
    c.drawImage(furniture,0,0,atlas.width,atlas.height);
    try{
      for(const [i,id] of furnitureIds.entries()){
        const data=c.getImageData(i%4*tile,Math.floor(i/4)*tile,tile,tile).data;
        // A small halo keeps thin lamp stems and flowers comfortable to tap.
        const mask=new Uint8Array(tile*tile);
        for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
          if(data[(y*tile+x)*4+3]<65)continue;
          for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
            if(x+dx>=0 && x+dx<tile && y+dy>=0 && y+dy<tile)mask[(y+dy)*tile+x+dx]=1;
          }
        }
        pieceMasks.set(id,{mask,tile});
      }
    }catch{pieceMasks.clear();} // Some local-file engines disallow pixel reads.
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
  function drawHeart(x,y,size){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.beginPath();ctx.moveTo(0,1);ctx.bezierCurveTo(-1.65,-.05,-.82,-1.36,0,-.62);
    ctx.bezierCurveTo(.82,-1.36,1.65,-.05,0,1);ctx.fillStyle='#db7883';ctx.fill();
    ctx.lineWidth=.19;ctx.strokeStyle='#fff0db';ctx.stroke();ctx.restore();
  }

  function memberName(role) {
    return role===model.boyRole?'超超':'萱萱';
  }

  const pieceSize=id=>['loveseat','bed','daybed'].includes(id)?90:['range','bookcase','dining'].includes(id)?74:57;
  function category(id){return Object.keys(categories).find(k=>categories[k].items.some(p=>p[0]===id));}
  function furnishings(place,state=model){
    if(state?.decor?.[place])return state.decor[place];
    return Object.fromEntries(Object.entries(state?.furniture[place]||{}).filter(([,v])=>v).map(([key,[id,x,y]])=>
      [key,[id,78+x*113,82+y*102,!!state.flips?.[place]?.[key]]]));
  }
  function pieces(place,state=model,preview=true){
    const items=preview && draft?.place===place?draft.items:furnishings(place,state);
    return Object.entries(items).map(([key,[id,x,y,flip]])=>({key,id,slot:category(id),x:x/100,y:y/100,flip,radius:nav.footprint(id)}));
  }
  const cloneLayout=items=>Object.fromEntries(Object.entries(items).map(([key,item])=>[key,[...item]]));
  const sameItem=(a,b)=>a===b || !!(a && b && a.every((value,index)=>value===b[index]));
  const sameFootprint=(a,b)=>a && b && a[0]===b[0] && a[1]===b[1] && a[2]===b[2];
  const furnitureName=id=>categories[category(id)].items.find(p=>p[0]===id)[1];
  const doorClearance=.34;
  function makeDraft(){
    const base=cloneLayout(furnishings(currentRoom));
    return {place:currentRoom,base,items:cloneLayout(base),version:model.layoutVersions?.[currentRoom]||0,
      catalog:false,history:[],conflicts:{}};
  }
  function placementProblem(key,item) {
    const [id,cx,cy]=item, x=cx/100,y=cy/100;
    const [rx,ry]=nav.footprint(id);
    if(x-rx<0 || y-ry<0 || x+rx>4 || y+ry>4)return '家具得摆在地板以内。';
    if(rooms[draft.place].exits.some(([, , [dx,dy]])=>Math.abs(x-dx)<rx+doorClearance && Math.abs(y-dy)<ry+doorClearance))
      return '这里是出入口，给走路留一点位置。';
    for(const [other,[kind,ox,oy]] of Object.entries(draft.items)){
      if(other===key)continue;
      const [sx,sy]=nav.footprint(kind);
      if(Math.abs(x-ox/100)<rx+sx && Math.abs(y-oy/100)<ry+sy)return '这里会和'+furnitureName(kind)+'重叠。';
    }
    return '';
  }
  function floorRectangle(place,x,y,rx,ry){
    return [[x-rx,y-ry],[x+rx,y-ry],[x+rx,y+ry],[x-rx,y+ry]].map(([a,b])=>floorPixel(place,a,b));
  }
  function drawPlacement(place) {
    if(panel!=='decorate' || draft?.place!==place)return;
    ctx.save();
    ctx.setLineDash([3,2]);
    polygon(floorRectangle(place,2,2,2,2),'#fff3d316','#fff1bfbd');
    for(const [,,[x,y]] of rooms[place].exits)
      polygon(floorRectangle(place,x,y,doorClearance,doorClearance),'#d7a05a5c','#ffe2a7');
    ctx.setLineDash([]);
    const item=draft.items[selected];
    if(item){
      const [id,x,y]=item, invalid=!sameFootprint(item,draft.base[selected]) && placementProblem(selected,item);
      polygon(floorRectangle(place,x/100,y/100,...nav.footprint(id)),
        invalid?'#bf433667':'#4878595e',invalid?'#ffe2d1':'#e2f1c0');
    }
    ctx.restore();
  }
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
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  function cameraTarget(w,h) {
    const [cx,cy,span]=overview?[250,375,500]:rooms[currentRoom].focus;
    const bottom=Math.min(h*.48,target.querySelector('.house-controls').offsetHeight+10);
    const top=target.querySelector('.house-head').offsetHeight;
    const sceneHeight=Math.max(h*.35,h-top-bottom);
    // On a phone, take the artwork to the viewport edges while keeping the room centers in view.
    // Wider screens keep the whole house centered on the garden.
    const overviewScale=w/h<=2/3?Math.max(w/500,Math.min(h/750,w/430)):Math.min(w/500,sceneHeight/750);
    const scale=(overview?overviewScale:Math.max(w/500,h/750,w/span))*zoom;
    const bx=w/2-cx*scale,by=top+sceneHeight/2-cy*scale;
    const leftEdge=w-500*scale, upper=overview?top:0, lower=(overview?h-bottom:h)-750*scale;
    const x=leftEdge>=0?leftEdge/2:clamp(bx+panX,leftEdge,0);
    const y=lower>=upper?(lower+upper)/2:clamp(by+panY,lower,upper);
    panX=x-bx;panY=y-by;
    return {scale,x,y,overviewMix:overview?1:0};
  }
  function animateCamera() {
    transition=camera && !reduced.matches?{from:{...camera},start:performance.now(),duration:820}:null;
    draw();
  }
  function worldPoint(event) {
    const rect=canvas.getBoundingClientRect();
    const sx=(event.clientX-rect.left-camera.x)/camera.scale,sy=(event.clientY-rect.top-camera.y)/camera.scale;
    const [ox,oy,xx,xy,yx,yy]=rooms[currentRoom].floor, det=xx*yy-xy*yx;
    return {sx,sy,x:((sx-ox)*yy-(sy-oy)*yx)/det,y:(xx*(sy-oy)-xy*(sx-ox))/det};
  }
  function zone(id,x,y,w,h,point,slot) {
    hits.push({id,x,y,w,h,point,slot});
  }
  function wallObject(place) {
    const [x,y]=floorPixel(place,2.57,0,48);
    if(place==='living'){
      ctx.save();ctx.translate(x,y);ctx.transform(1,-.09,0,1,0,0);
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
      const [lx,ly]=floorPixel(place,.78,0,45);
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
    const local=(x,y,z=0)=>floorPixel(place,x,y,z);
    wallObject(place);
    drawPlacement(place);
    const objects=pieces(place).map(p=>({...p,type:'piece',depth:local(p.x,p.y)[1]}));
    const seats=objects.filter(p=>p.slot==='seat');
    if(model) for(const [role,roomId] of Object.entries(model.positions)) {
      if(roomId!==place || (role!==model.role && !model.paired)) continue;
      const pos=sample(role,now), [x,y]=pos.point;
      const actor=model.actors?.[role];
      let seat=null;
      if(!pos.moving && ['sit','sleep'].includes(actor?.pose)){
        seat=actor.seat?seats.find(p=>p.key===actor.seat):
          [...seats].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
      }
      objects.push({role,...pos,x,y,type:'actor',seat,depth:(seat?seat.depth:local(x,y)[1])+.3});
    }
    objects.sort((a,b)=>a.depth-b.depth);
    let moving=false;
    const actorPoints={};
    for(const obj of objects) {
      const [x,y]=local(obj.x,obj.y);
      if(obj.type==='piece') {
        const plant=obj.id==='plant' || obj.id==='flowers';
        const growth=plant?Math.min(1,(model?.careTotal || 0)/12):0;
        const size=pieceSize(obj.id)*(1+growth*.26);
        const flip=obj.flip;
        ctx.save();ctx.translate(x,y);ctx.fillStyle='#62422932';ctx.beginPath();ctx.ellipse(0,0,size*.32,size*.08,-.12,0,Math.PI*2);ctx.fill();
        if(panel==='decorate' && draft?.place===place && obj.key===selected){
          const item=draft.items[obj.key];
          const invalid=!sameFootprint(item,draft.base[obj.key]) && placementProblem(obj.key,item);
          ctx.strokeStyle='#fff7cf';ctx.lineWidth=3;ctx.stroke();
          ctx.strokeStyle=invalid?'#b44637':'#597f70';ctx.lineWidth=1.2;ctx.stroke();
        }
        ctx.restore();
        ctx.save();ctx.translate(x,y);if(flip)ctx.scale(-1,1);if(plant && !reduced.matches)ctx.rotate(Math.sin(now/870+x)*.023);
        sprite(furniture,furnitureIds.indexOf(obj.id),4,3,0,3,size);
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
        zone(action,x-size/2,y+3-size,size,size,[obj.x,obj.y],obj.key);
        Object.assign(hits[hits.length-1],{asset:obj.id,flipped:flip});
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
        const seated=obj.seat;
        const seatBase=seated?local(seated.x,seated.y):[x,y];
        const offset=seated?.id==='armchair'?0:obj.role==='1'?-11:11;
        const px=seated?seatBase[0]+offset:x;
        const py=seated?seatBase[1]-3:y;
        actorPoints[obj.role]=[px,py];
        ctx.save();ctx.translate(px,py);
        const away=obj.role!==model.role && !model.online?.includes(obj.role);
        if(away) ctx.globalAlpha=.64;
        ctx.fillStyle='#533f572d';ctx.beginPath();ctx.ellipse(0,1,10,3.5,0,0,Math.PI*2);ctx.fill();
        const bob=reduced.matches?0:obj.moving?-Math.abs(Math.sin(now/85))*3:Math.sin(now/620+Number(obj.role))*.55;
        ctx.save();if(obj.moving && !reduced.matches)ctx.rotate(Math.sin(now/85)*.052);if(obj.face<0)ctx.scale(-1,1);
        if(seated && pose==='sleep'){ctx.translate(0,-9);ctx.rotate(-.8);}
        const size=seated?47:49;
        if(!sprite(seated?sitting:people,model.avatars[obj.role],3,2,0,2+bob,size))
          sprite(people,model.avatars[obj.role],3,2,0,2+bob,size);
        ctx.restore();
        if(camera.overviewMix<1 && currentRoom===place) {
          ctx.globalAlpha*=1-camera.overviewMix;
          const label=pose==='sleep'?' · zZ':pose==='wave'?' · ♡':'';
          ctx.translate(seated?(obj.role==='1'?-5:5):0,seated?-42:-49);ctx.scale(.54,.54);rectangleLabel(memberName(obj.role)+label,0,0);
        }
        ctx.restore();
      }
    }
    for(const [role,wave] of Object.entries(model?.waves || {})){
      const age=(Date.now()-Date.parse(wave.at))/1000,from=actorPoints[role];
      if(!from || wave.place!==place || age<-.5 || age>=3.2)continue;
      const other=actorPoints[role==='1'?'2':'1'];
      const to=other || [from[0]+8,from[1]-8];
      const t=reduced.matches?0:clamp(age/2.3,0,1);
      ctx.save();
      ctx.globalAlpha=clamp((3.2-age)/.6,0,1);
      drawHeart(from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t-58-Math.sin(t*Math.PI)*12,5.2);
      ctx.restore();moving||=!reduced.matches;
    }
    if(camera.overviewMix<1 && currentRoom===place && panel!=='decorate')for(const [to,label,point] of rooms[place].exits){
      const [x,y]=local(...point);
      const edge=28,visibleX=clamp(x,(-camera.x)/camera.scale+edge,(canvas.clientWidth-camera.x)/camera.scale-edge);
      if(Math.abs(visibleX-x)>44)continue;
      ctx.save();ctx.globalAlpha=1-camera.overviewMix;ctx.translate(visibleX,y);ctx.scale(.49,.49);rectangleLabel('↗ '+label,0,0,'#315348');ctx.restore();
      zone('exit',visibleX-18,y-8,36,14,point);hits[hits.length-1].to=to;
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
    const {sx,sy}=worldPoint(event);
    return Object.keys(rooms).find(place=>rooms[place].areas.some(poly=>insidePolygon(sx,sy,poly)));
  }
  function ambience(now){
    if(reduced.matches)return;
    ctx.save();
    for(let i=0;i<5;i++){
      const t=(now/4900+i/5)%1;
      ctx.fillStyle='rgba(252,242,217,'+(.24*Math.sin(Math.PI*t))+')';
      ctx.beginPath();ctx.ellipse(85+Math.sin(t*4)*6,24-t*30,2+t*7,3+t*7,0,0,Math.PI*2);ctx.fill();
    }
    const glow=ctx.createRadialGradient(364,354,0,364,354,16);
    glow.addColorStop(0,'rgba(255,174,56,'+(.22+.11*Math.sin(now/160))+')');glow.addColorStop(1,'#ffb30000');
    ctx.fillStyle=glow;ctx.fillRect(348,338,32,32);
    ctx.restore();
  }
  function draw(now=performance.now()) {
    cancelAnimationFrame(frame);clearTimeout(ambientTimer);
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(!ctx || !w || !h)return;
    const ratio=Math.min(3,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
    if(!cottage.naturalWidth)return;
    const end=cameraTarget(w,h);
    camera=end;
    if(transition){
      const t=clamp((now-transition.start)/transition.duration,0,1),ease=t*t*t*(10+t*(-15+6*t));
      const from=transition.from;
      // Interpolate the viewport center in world coordinates and zoom on a logarithmic scale.
      const scale=from.scale*Math.pow(end.scale/from.scale,ease);
      const center=(size,k)=>((size/2-from[k])/from.scale)*(1-ease)+((size/2-end[k])/end.scale)*ease;
      camera={scale,x:w/2-center(w,'x')*scale,y:h/2-center(h,'y')*scale,
        overviewMix:from.overviewMix+(end.overviewMix-from.overviewMix)*ease};
      if(t>=1)transition=null;
    }
    ctx.save();ctx.translate(camera.x,camera.y);ctx.scale(camera.scale,camera.scale);
    ctx.drawImage(cottage,0,0,500,750);ambience(now);
    hits=[];let moving=false;
    for(const place of Object.keys(rooms)){
      const first=hits.length;moving=drawRoom(place,now)||moving;
      for(let n=first;n<hits.length;n++)hits[n].place=place;
    }
    if(camera.overviewMix>0 && model)for(const [place,room] of Object.entries(rooms)){
      const [x,y]=room.mark;ctx.save();ctx.globalAlpha=camera.overviewMix;ctx.translate(x,y-37);
      ctx.scale(.85,.85);rectangleLabel(places[place].name,0,0,'#3e4e40');ctx.restore();
    }
    ctx.restore();
    if(active && !document.hidden){
      if(moving||transition)frame=requestAnimationFrame(draw);
      else if(!reduced.matches)ambientTimer=setTimeout(()=>draw(),150);
      else{
        const expires=Object.values(model?.waves || {}).map(w=>Date.parse(w.at)+3200-Date.now()).filter(ms=>ms>0);
        if(expires.length)ambientTimer=setTimeout(()=>draw(),Math.min(...expires)+12);
      }
    }
  }
  async function fetchAPI(path,body,signal) {
    const response=await fetch('/heart-note/api/'+path,{
      method:body?'POST':'GET',headers:{...(credential==='native-session'?{}:{Authorization:'Bearer '+credential}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',signal
    });
    const result=await response.json();
    if(!response.ok) throw Error(result.error || 'network');
    return result;
  }
  async function thumbnail(id) {
    const result=await fetch('/heart-note/api/vault/photos/'+encodeURIComponent(id),{
      headers:credential==='native-session'?{}:{Authorization:'Bearer '+credential},credentials:'omit',cache:'no-store'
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
      trails[role]={...nav.route(start,dest,pieces(room,next,false)),start:now,face:1};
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
  const errors={house_layout_changed:'对方刚刚保存了布置，你的草稿还在。',
    house_seat_taken:'这把单人椅已经有人坐啦。',
    house_seat_changed:'座位的布置有了变化，请重新点选。',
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
      if(stamp===generation && action.action==='arrange' && error.message==='house_layout_changed' && draft){
        try {
          const latest=await fetchAPI('home',null,controller.signal);
          if(stamp===generation){view(latest);mergeLayout();}
        }catch{}
      }
      if(stamp===generation){
        if(error.message!=='house_layout_changed' || !notice)notice=errors[error.message] || '没能同步，可以再试一次。';
        render();draw();
      }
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
    if(overview)overviewView={zoom,panX,panY};
    ++intent;closePanel();currentRoom=place;overview=false;notice='';
    zoom=1;panX=panY=0;render();animateCamera();
    if(model.positions[model.role]!==place && !await update({action:'move',place})) {
      if(model){currentRoom=model.positions[model.role];render();animateCamera();}
    }
  }
  function hitAction(kind) {
    const match=[...hits].reverse().find(h=>h.id===kind && h.place===currentRoom);
    return match || {id:kind,point:[2,2]};
  }
  async function walk(dest,pose='idle',then=null,seat=null) {
    if(writing || !model)return;
    const ticket=++intent, room=currentRoom, role=model.role;
    const start=sample(role,performance.now()).point;
    const path=nav.route(start,dest,pieces(room));
    const action={action:'walk',place:room,x:path.x,y:path.y,pose};
    if(seat){action.seat=seat;action.version=model.layoutVersions?.[room]||0;}
    const ok=await update(action);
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
    if(id==='sit'||id==='sleep'){void walk([x,y],id,null,hit.slot);return;}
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
      draft=makeDraft();selected=Object.keys(draft.items)[0]||'';slot=category(draft.items[selected]?.[0])||'seat';
    }
    if(kind==='notes'){olderNotes=[];moreNotes=model.olderNotes;}
    render();draw();
    if(kind==='frame')void loadGallery();
  }
  function command(parent,label,cmd,selected=false) {
    return addButton(parent,label,selected,{command:cmd});
  }
  function sharedSeat(){
    const other=peer(), actor=model.actors?.[other];
    if(!model.paired || !model.online?.includes(other) || model.positions[other]!==currentRoom || !actor?.seat)return null;
    const piece=pieces(currentRoom).find(p=>p.key===actor.seat && ['loveseat','bed','daybed'].includes(p.id));
    return piece && model.actors?.[model.role]?.seat!==piece.key?piece:null;
  }
  function render() {
    openingState();
    const name=places[currentRoom].name;
    target.querySelector('.house-head h2').textContent=overview?'我们的小家':name;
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
    status.textContent=notice || (panel?({decorate:'按住家具拖动，松手放下',wardrobe:'选择你的造型',notes:'茶几上的纸条',frame:'从双人相册选一张照片',cook:'两个人的厨房'}[panel]):
      unread?'茶几上有新的纸条':recent?(model.invite.by===model.role?'已邀请对方去':'对方请你去')+places[model.invite.place].name+'坐坐':
      overview?'点一个房间，进去看看':currentRoom==='balcony'?plantLabel():'点地板走动 · 点家具使用');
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
    if(!panel && recent && model.invite.by!==model.role && (overview || model.invite.place!==currentRoom)){
      command(tools,'应邀去'+places[model.invite.place].name,'accept-invite');
    }else if(!panel && !overview && model.waves?.[other]?.place===currentRoom &&
      model.positions[other]===currentRoom && Date.now()-Date.parse(model.waves[other].at)<12000 &&
      (!model.waves[model.role] || Date.parse(model.waves[model.role].at)<Date.parse(model.waves[other].at))){
      command(tools,'回一个心','wave');
    }else if(!panel && !overview && sharedSeat()){
      command(tools,sharedSeat().id==='loveseat'?'陪对方坐坐':'陪对方休息','join-seat');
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
    const placed=el('div',undefined,'house-strip');
    for(const [key,[id]] of Object.entries(draft.items)){
      addButton(placed,furnitureName(id),selected===key,{placed:key});
    }
    if(placed.children.length)drawer.append(placed);
    for(const [key,id] of Object.entries(draft.conflicts)){
      const conflict=el('div',undefined,'house-layout-conflict');
      conflict.append(el('p',furnitureName(id)+'被两个人同时改动了。'));
      const options=el('div',undefined,'house-options');
      addButton(options,'用我的摆法',false,{layoutChoice:'mine',piece:key});
      addButton(options,'用对方的摆法',false,{layoutChoice:'peer',piece:key});
      conflict.append(options);drawer.append(conflict);
    }
    const row=el('div',undefined,'house-options house-layout-actions');
    const entry=draft.items[selected];
    command(row,draft.catalog?'收起家具册':'家具册','catalog',draft.catalog);
    if(entry)command(row,'换朝向','flip');
    command(row,'撤销','undo').disabled=!draft.history.length;
    command(row,'保存布置','save').disabled=Object.keys(draft.conflicts).length>0;
    drawer.append(row);
    if(!draft.catalog && placed.children.length){
      drawer.append(el('p','拖动家具，或选中后点地板。橙色虚线处留作出入口。','house-placement-hint'));
      return;
    }
    const tabs=el('div',undefined,'house-slots');
    for(const [key,group] of Object.entries(categories))addButton(tabs,group.name,key===slot,{slot:key});
    drawer.append(tabs);
    const list=el('div',undefined,'house-picks furnishings');
    for(const [id,name] of categories[slot].items)thumb(addButton(list,name,entry?.[0]===id,{item:id}),'furniture',furnitureIds.indexOf(id),4,3);
    drawer.append(list);
    if(entry){
      const inventory=el('div',undefined,'house-options');
      command(inventory,'添一件','copy');command(inventory,'收起这件','remove');drawer.append(inventory);
    }
  }
  function rememberLayout(items=draft.items){
    draft.history.push({items:cloneLayout(items),selected});
    if(draft.history.length>24)draft.history.shift();
  }
  function selectPiece(key){
    selected=key||'';if(draft?.items[key])slot=category(draft.items[key][0]);
  }
  function positionPiece(key,item) {
    const problem=placementProblem(key,item);
    if(problem){notice=problem;return false;}
    if(!sameItem(draft.items[key],item)){
      rememberLayout();draft.items[key]=item;notice='';
    }
    return true;
  }
  function addPiece(id){
    const group=category(id);
    const available=key=>!draft.items[key] && !draft.conflicts[key];
    const key=[group,...Array.from({length:16},(_,n)=>'extra'+n)].find(available);
    if(!key){notice='房间已摆满，可以先收起一件。';return;}
    const [,cx,cy]=draft.items[selected] || [id,200,200];
    const candidates=[];
    for(let x=34;x<=366;x+=16)for(let y=34;y<=366;y+=16)candidates.push([x,y]);
    const distance=([x,y])=>(x-cx)**2+(y-cy)**2;
    candidates.sort((a,b)=>distance(a)-distance(b));
    const spot=candidates.find(point=>!placementProblem(key,[id,...point,false]));
    if(!spot){notice='没有足够的现成空位，可以先挪一挪其他家具。';return;}
    positionPiece(key,[id,...spot,false]);selectPiece(key);
  }
  function mergeLayout() {
    const version=model.layoutVersions?.[draft.place]||0;
    if(version===draft.version)return false;
    const latest=cloneLayout(furnishings(draft.place));
    const merged=cloneLayout(latest), conflicts={};
    for(const key of new Set([...Object.keys(draft.base),...Object.keys(draft.items)])){
      const common=draft.base[key], mine=draft.items[key], theirs=latest[key];
      if(sameItem(mine,common) || sameItem(mine,theirs))continue;
      if(!sameItem(common,theirs))conflicts[key]=(mine||theirs||common)[0];
      if(mine)merged[key]=mine;
      else delete merged[key];
    }
    draft.base=latest;draft.items=merged;draft.version=version;draft.conflicts=conflicts;draft.history=[];
    if(!draft.items[selected])selectPiece(Object.keys(merged)[0]);
    notice=Object.keys(conflicts).length?'你的草稿已保留，请选定冲突家具的摆法。':'已合并对方的更新，可以检查后保存。';
    return true;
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
    const existing=draft.items[selected];
    if(existing && category(existing[0])===slot){
      if(existing[0]!==id)positionPiece(selected,[id,...existing.slice(1)]);
    }
    else addPiece(id);
    render();draw();
  }
  function openOverview() {
    ++intent;closePanel();overview=true;notice='';
    ({zoom,panX,panY}=overviewView||{zoom:1,panX:0,panY:0});render();animateCamera();
  }
  async function clickControl(data) {
    if(data.command==='retry'){retryLoad();return;}
    if(!model)return;
    if(data.command==='close'){++intent;closePanel();notice='';render();draw();return;}
    if(writing)return;
    if(data.room){await visit(data.room);return;}
    if(data.placed && draft){selectPiece(data.placed);render();draw();return;}
    if(data.layoutChoice && draft?.conflicts[data.piece]){
      const key=data.piece;
      if(data.layoutChoice==='peer'){
        if(draft.base[key])draft.items[key]=[...draft.base[key]];
        else delete draft.items[key];
      }
      delete draft.conflicts[key];
      if(!draft.items[selected])selectPiece(Object.keys(draft.items)[0]);
      notice=Object.keys(draft.conflicts).length?'请选定剩余家具的摆法。':'可以检查布置后保存。';
      render();draw();return;
    }
    if(data.slot && draft){slot=data.slot;selectPiece(Object.keys(draft.items).find(k=>category(draft.items[k][0])===slot));render();draw();return;}
    if(data.item && draft){pickFurniture(data.item);return;}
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
    if(cmd==='accept-invite'){if(model.invite)await visit(model.invite.place);return;}
    if(cmd==='join-seat'){
      const seat=sharedSeat(),hit=seat && hits.find(h=>h.place===currentRoom && h.slot===seat.key);
      if(hit)interact(hit);return;
    }
    if(cmd==='leave-flowers'){await update({action:'bouquet',step:'leave',id:uid()});return;}
    if(cmd==='keep'){await update({action:'bouquet',step:'keep',id:model.bouquet.id});return;}
    if(cmd==='enjoy'){await update({action:'enjoy',id:model.supper.id});return;}
    if(cmd==='wave'){closePanel();render();await update({action:'wave',place:currentRoom,id:uid()});return;}
    if(cmd==='invite'){await update({action:'invite',place:currentRoom,id:uid()});return;}
    if(cmd==='serve'){await update({action:'cook',id:model.supper.id,dish:model.supper.dish,step:'serve'});return;}
    if(cmd==='catalog' && draft){draft.catalog=!draft.catalog;render();draw();return;}
    if(cmd==='undo' && draft?.history.length){
      const old=draft.history.pop();draft.items=old.items;selectPiece(old.selected);render();draw();return;
    }
    if(cmd==='copy' && draft?.items[selected]){addPiece(draft.items[selected][0]);render();draw();return;}
    if(cmd==='flip' && draft?.items[selected]){rememberLayout();draft.items[selected][3]=!draft.items[selected][3];render();draw();return;}
    if(cmd==='remove' && draft){rememberLayout();delete draft.items[selected];selectPiece(Object.keys(draft.items)[0]);render();draw();return;}
    if(cmd==='save' && draft){
      if(mergeLayout()){render();draw();return;}
      if(Object.keys(draft.conflicts).length)return;
      for(const [key,item] of Object.entries(draft.items)){
        if(sameFootprint(draft.base[key],item))continue;
        const problem=placementProblem(key,item);
        if(problem){selectPiece(key);notice=furnitureName(item[0])+'：'+problem;render();draw();return;}
      }
      if(await update({action:'arrange',place:currentRoom,pieces:draft.items,version:draft.version})){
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
    return [...hits].reverse().find(h=>{
      if(h.place!==currentRoom || p.sx<h.x || p.sx>=h.x+h.w || p.sy<h.y || p.sy>=h.y+h.h)return false;
      const source=pieceMasks.get(h.asset);
      if(!source)return true;
      const {tile,mask}=source,x=Math.floor((p.sx-h.x)*tile/h.w),y=Math.floor((p.sy-h.y)*tile/h.h);
      return !!mask[y*tile+(h.flipped?tile-1-x:x)];
    });
  }
  function pinchDistance(){
    const [a,b]=Array.from(pointers.values());return Math.hypot(a.x-b.x,a.y-b.y);
  }
  function cancelDrag(){
    if(drag && draft)draft.items[drag.key]=drag.original;
    drag=null;
  }
  function zoomAt(next,x,y){
    const rect=canvas.getBoundingClientRect(),world=worldPoint({clientX:x,clientY:y});
    zoom=clamp(next,1,2.6);
    const nextCamera=cameraTarget(rect.width,rect.height);
    panX+=x-rect.left-nextCamera.x-world.sx*nextCamera.scale;
    panY+=y-rect.top-nextCamera.y-world.sy*nextCamera.scale;
    draw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active || !model || writing || transition || !camera)return;
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      cancelDrag();gesture={pinch:Math.max(1,pinchDistance()),zoom,moved:true};return;
    }
    if(pointers.size!==1)return;
    const p=worldPoint(e),hit=overview?null:hitAt(p);
    gesture={x:e.clientX,y:e.clientY,panX,panY,moved:false,hit};
    if(hit?.slot && panel==='decorate' && draft.items[hit.slot]){
      selectPiece(hit.slot);
      drag={key:hit.slot,original:[...draft.items[hit.slot]],x:p.x,y:p.y};
      notice='';render();draw();
    }
  });
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId) || !gesture)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(gesture.pinch && pointers.size===2){
      const [a,b]=Array.from(pointers.values());
      zoomAt(gesture.zoom*pinchDistance()/gesture.pinch,(a.x+b.x)/2,(a.y+b.y)/2);return;
    }
    if(gesture.pinch)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!gesture.moved && Math.hypot(dx,dy)<6)return;
    gesture.moved=true;
    if(drag && draft){
      const p=worldPoint(e),item=draft.items[drag.key];
      item[1]=clamp(Math.round(drag.original[1]+(p.x-drag.x)*100),22,378);
      item[2]=clamp(Math.round(drag.original[2]+(p.y-drag.y)*100),22,378);draw();
    }else{panX=gesture.panX+dx;panY=gesture.panY+dy;draw();}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!pointers.delete(e.pointerId))return;
    const last=gesture,placed=drag && last?.moved,finishedDrag=drag;
    if(!pointers.size)gesture=null;
    drag=null;
    if(!active || writing || !last)return;
    if(placed && panel==='decorate' && draft){
      const item=draft.items[finishedDrag.key];
      draft.items[finishedDrag.key]=finishedDrag.original;
      if(!sameItem(item,finishedDrag.original))positionPiece(finishedDrag.key,item);
      render();draw();return;
    }
    if(last.moved)return;
    if(panel==='decorate'){
      const p=worldPoint(e),item=draft?.items[selected];
      if(item && !last.hit?.slot && p.x>=0 && p.x<=4 && p.y>=0 && p.y<=4){
        positionPiece(selected,[item[0],clamp(Math.round(p.x*100),22,378),clamp(Math.round(p.y*100),22,378),item[3]]);
        render();draw();
      }
      return;
    }
    if(panel){++intent;closePanel();render();return;}
    if(overview){const room=panoramaRoom(e);if(room)void visit(room);return;}
    if(last.hit){interact(last.hit);return;}
    const p=worldPoint(e);
    if(p.x>=0 && p.x<=4 && p.y>=0 && p.y<=4)void walk([p.x,p.y]);
  });
  canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);cancelDrag();gesture=null;draw();});
  canvas.addEventListener('wheel',e=>{
    if(!model || !camera || transition)return;e.preventDefault();zoomAt(zoom*Math.exp(-e.deltaY*.0015),e.clientX,e.clientY);
  },{passive:false});
  function switchActivity(next,platform='') {
    const bundledIOS=next===true && platform==='ios' && standalone && window.location.protocol==='file:';
    next=bundledIOS?'native-session':typeof next==='string' && /^[A-Za-z0-9_-]{43}$/.test(next)?next:'';
    if(next===credential && platform===nativePlatform)return;
    ++generation;++intent;++galleryTicket;++photoRequest;
    clearTimeout(timer);if(poll)poll.abort();poll=null;writing=false;
    active=!!next;credential=next;nativePlatform=platform;target.querySelector('.house-controls').disabled=false;
    model=null;markingRead=0;photoKey='';photoBitmap=null;noteText='';noteKey='';olderNotes=[];trails={};notice='';
    camera=null;overviewView=null;overview=true;currentRoom='living';transition=null;zoom=1;panX=panY=0;pointers.clear();gesture=null;closePanel();tools.replaceChildren();render();draw();
    if(active)void read();
  }
  if(standalone)window.heartHomeNative=(token,platform)=>switchActivity(token,['ios','android'].includes(platform)?platform:'');
  else window.addEventListener('heart-home-visibility',e=>{let token='';try{if(e.detail?.visible)token=localStorage.getItem('heart-note-session');}catch{}switchActivity(token);});
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){if(poll)poll.abort();}else if(active){draw();void read();}});
  const assets=[people,furniture,sitting,cottage], opening=house.querySelector('.house-opening');
  const ready=new Set(),failed=new Set();
  function openingState(){
    const value=ready.size+Number(!!model),finished=value===5;
    opening.classList.toggle('entered',finished);
    opening.setAttribute('aria-hidden',String(finished));opening.querySelector('progress').value=value;
    const problem=failed.size>0 || (!model && !!notice);
    opening.querySelector('button').hidden=!problem;
    opening.querySelector('p').textContent=failed.size?'有素材未能载入':notice && !model?'正在重新连接小家…':
      ready.size<4?'准备房间和家具…':model?'欢迎回家':'正在取回你们的布置…';
  }
  function track(img){
    const source=img.src;
    const loaded=async()=>{
      try{if(img.decode)await img.decode();if(img.src!==source)return;if(img===furniture)buildPieceMasks();ready.add(img);failed.delete(img);}
      catch{if(img.src===source)failed.add(img);}
      draw();openingState();
    };
    img.onload=loaded;img.onerror=()=>{failed.add(img);openingState();};
    if(img.complete){if(img.naturalWidth)void loaded();else img.onerror();}
  }
  function retryLoad(){
    for(const img of [...failed]){failed.delete(img);const url=new URL(img.src);url.searchParams.set('r',Date.now());img.src=url.href;track(img);}
    if(active && !poll)void read();openingState();
  }
  assets.forEach(track);
  if(window.ResizeObserver)new ResizeObserver(()=>draw()).observe(canvas);else window.addEventListener('resize',()=>draw());
  render();draw();
})();
