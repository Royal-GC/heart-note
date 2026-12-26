'use strict';

(() => {
  const target = document.querySelector('[data-heart-home]');
  if (!target) return;
  const places = {
    balcony:{name:'后花园',floor:'一楼'},
    kitchen:{name:'厨房',floor:'一楼'},
    living:{name:'客厅',floor:'一楼'},
    bedroom:{name:'卧室',floor:'二楼'},
    terrace:{name:'阳台',floor:'二楼'},
  };
  const roomOrder=Object.keys(places);
  const catalog=window.HeartGeometry.pieces,actions=window.HeartActions;
  const facing=actions.facing();
  const atlasRows=window.HeartGeometry.atlasRows;
  const turnLimit=id=>catalog[id]?.rotateLimit??window.HeartGeometry.rotateLimit;
  const turned=(row,degrees)=>degrees?[...row.slice(0,4),degrees]:row.slice(0,4);
  let turningPiece=null;
  const furnitureIds=Object.keys(catalog).sort((a,b)=>catalog[a].tile-catalog[b].tile);
  const categories=Object.fromEntries(Object.entries({seat:'座椅与床',table:'桌子与柜台',accent:'小摆件'})
    .map(([slot,name])=>[slot,{name,items:furnitureIds.filter(id=>catalog[id].slot===slot).map(id=>[id,catalog[id].name])}]));
  const styles = ['雾蓝毛衣','杏桃背带裙','奶油渔夫帽','丁香毛衣','杏色毛衣','丁香贝雷帽'];
  const wardrobe=window.HomeWardrobe;
  const rugCatalog=window.HeartGeometry.rugs;
  const validRug=(id,place)=>id==='none'||rugCatalog[id]?.rooms.includes(place);
  const roomRug=place=>validRug(model.rugs?.[place],place)?model.rugs[place]:'none';
  function previewRug(button,id){
    const image=el('canvas');image.width=240;image.height=128;button.append(image);
    wardrobe.load().then(x=>x.prepareRug(id)).then(texture=>{
      if(!image.isConnected)return;
      const scale=Math.min(234/texture.width,122/texture.height);
      const w=texture.width*scale,h=texture.height*scale;
      image.getContext('2d').drawImage(texture,(240-w)/2,(128-h)/2,w,h);
    }).catch(()=>{image.hidden=true;});
  }
  const fixtureFinishes={oak:'暖橡木',cream:'奶油白',sage:'鼠尾草绿'};
  const fixtureKey=(from,to)=>[from,to].sort().join('-');
  const standalone = document.documentElement.hasAttribute('data-heart-home-standalone');
  if(standalone && window.visualViewport){
    const viewport=window.visualViewport;
    const sizeToKeyboard=()=>{
      if(viewport.scale===1)
        document.documentElement.style.setProperty('--home-visual-height',Math.round(viewport.height)+'px');
    };
    sizeToKeyboard();
    viewport.addEventListener('resize',sizeToKeyboard);
  }
  const furniture = new Image();
  furniture.src = 'home-props.webp';
  const scenes=window.HeartScenes,rooms=scenes.rooms;
  function painting(key){
    const img=new Image();img.src='home-'+key+'.webp';return img;
  }
  const houseArt=Object.fromEntries(Object.entries(scenes.artNames).map(([key,name])=>[key,painting(name)]));
  const frameSpots={
    living:{wood:'#753e21',gold:'#d5aa60',point:[2.3,.68]},
    bedroom:{wood:'#784933',gold:'#d5aa60',point:[3.58,.58]},
    balcony:{wood:'#61533b',gold:'#cdb47b',point:[3.52,.7]},
  };
  const kitchenArt=new Image();
  function loadKitchenArt(){if(!kitchenArt.getAttribute('src'))kitchenArt.src='home-cook.webp';}
  const ingredients=['番茄','鸡蛋','青菜','面条','米饭','海苔'];
  const recipes={
    '番茄炒蛋':{art:6,items:[0,1],gesture:'翻炒'},
    '青菜面':{art:7,items:[3,2],gesture:'搅拌'},
    '双人饭团':{art:8,items:[4,5],gesture:'捏饭团'},
  };
  let kitchenDraft=null, kitchenPointer=null, kitchenServeTap=null, kitchenDraggedAt=-Infinity;
  kitchenArt.onload=()=>draw();

  const seatFronts=new Image();
  const passages=Object.fromEntries(Object.entries(window.HeartGeometry.doors).map(([room, doors])=>[
    room,Object.fromEntries(Object.entries(doors).map(([to,xy])=>[to,xy.map(value=>value/100)]))
  ]));

  const nav = window.HeartFloor;
  target.innerHTML = `
    <div class="little-house">
      <section class="house-opening" role="status" aria-live="polite">
        <div class="opening-card"><div class="opening-window" aria-hidden="true"><i></i></div>
        <h2>正在打开小家</h2><p>准备房间和家具…</p><progress max="8" value="0" aria-label="小家加载进度"></progress>
        <button type="button" data-command="retry" hidden>重新加载</button></div></section>
      <header class="house-head">
        <div class="house-room-name">
          <button type="button" data-command="overview" aria-label="返回小家全景" title="返回全景" hidden>
            <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#ffefc9" d="M5 15 L16 5 27 15V27H5Z"/><path fill="#da886e" d="M2 14 16 2 30 14 28 18 16 8 4 18Z"/><path fill="#8bb097" d="M12 27V20a4 4 0 0 1 8 0v7Z"/></svg>
          </button>
          <h2>小家</h2>
          <button type="button" data-command="scale-house" title="切换全景，左右拖动查看两侧">全景</button>
        </div>
        <div class="house-view-actions">
          <button type="button" class="house-peer" data-command="find" hidden></button>
          <button type="button" data-command="more" aria-label="更多互动" title="更多互动" hidden>···</button>
        </div>
      </header>
      <nav class="house-rail" aria-label="小家工具">
        <button type="button" data-command="wardrobe">
          <svg viewBox="0 0 36 36" aria-hidden="true"><path fill="#e59ea7" d="M12 5 3 10l2 10 6-2-2 12q9 3 18 0l-2-12 6 2 2-10-9-5Z"/><path fill="#fff3d2" d="M12 5q6 4 12 0-2 14-6 6-4 8-6-6Z"/><path d="M14 21q4-5 8 0v3q-4 5-8 0Z" fill="#fff0cb"/></svg>衣橱
        </button>
        <button type="button" data-command="decorate" hidden>
          <svg viewBox="0 0 36 36" aria-hidden="true"><path fill="#97b6a3" d="M6 22V11q0-6 6-6h12q6 0 6 6v11Z"/><path fill="#ffdfa8" d="M10 11l7-1 1 8-7 1Z"/><path fill="#b6ceaf" d="M3 17q4-5 7 0v4h16v-4q4-5 7 0v8q0 3-4 3H7q-4 0-4-3Z"/><path d="M8 28v3m20-3v3M10 21v3m16-3v3"/></svg>布置
        </button>
        <button type="button" data-command="portrait">
          <svg viewBox="0 0 36 36" aria-hidden="true"><path fill="#df956e" d="M6 8h6l2-4h8l2 4h6q4 0 4 5v13q0 4-4 4H6q-4 0-4-4V13q0-5 4-5Z"/><path fill="#ffe0a2" d="M2 14h32v10H2Z"/><circle cx="18" cy="19" r="9" fill="#fff8dc"/><circle cx="18" cy="19" r="6" fill="#668988"/><path stroke="#fff8dc" d="m15 18 2-2m10-5h3"/></svg>合影
        </button>
      </nav>
      <div class="house-stage"><canvas aria-label="小家全景，点房间进入。房内可点地板走动，点家具使用。"></canvas></div>
      <button class="house-stop" type="button" data-command="stop" aria-label="停下" hidden>
        <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><rect x="3" y="3" width="14" height="14" rx="4" fill="currentColor"/></svg>停下
      </button>
      <fieldset class="house-controls" aria-label="小家操作">
        <div class="house-status" role="status"></div>
        <div class="house-tools"></div>
        <div class="house-drawer" role="region" aria-labelledby="house-sheet-title" hidden></div>
        <nav class="house-rooms" aria-label="房间"></nav>
      </fieldset>
    </div>`;
  const canvas=target.querySelector('canvas'), screen=canvas.getContext('2d');
  let ctx=screen, drawingCamera=null;
  const house=target.querySelector('.little-house'), roomBar=target.querySelector('.house-rooms');
  const controls=target.querySelector('.house-controls');
  const drawer=target.querySelector('.house-drawer'), status=target.querySelector('.house-status');
  const heading=target.querySelector('.house-room-name h2'), tools=target.querySelector('.house-tools');
  const prop=name=>target.querySelector(`[data-command="${name}"]`);
  const stopButton=prop('stop');
  let active=false, credential='', nativePlatform='', generation=0, model=null;
  let currentRoom='living', overview=true, panel='', slot='seat', notice='';
  let camera=null, tracking=null, transition=null, frame=0, hits=[], trails={}, drag=null;
  let selected='seat', ambientTimer=0;
  const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let quietMotion=false;
  try{quietMotion=localStorage.getItem('heart-home-quiet')==='1';}catch{}
  const reduced={get matches(){return quietMotion || systemMotion.matches;}};
  let overviewWide=false;
  let swingFocus=null;
  let zoom=1, panX=0, panY=0, gesture=null, roomFocusX=null, focusSpan=0, viewerX=null, feetY=null;
  const pointers=new Map();

  let timer=0, poll=null, writing=false, intent=0;
  let motion=null, motionFlight=null, arrivalTimer=0, floorMark=null, actionEffect=null;
  let travel=null,stepWrite=null,edgeTarget=null;
  const roomLanding=[2,2.58];
  const busyWithAction=()=>writing && !stepWrite;
  let draft=null, wardrobeDraft=null, wardrobeTab='top';
  let gallery=[], galleryNext=null, galleryBusy=false, galleryError='', galleryChoosing=false;
  const framePhotos=new Map();
  let seatOffer=null, flowerRequest=null;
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

  const floorPixel=scenes.project;
  function polygon(points, fill, outline) {
    ctx.beginPath();
    points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.stroke(); }
  }

  const outdoorTiles=new Map(),outdoorFrames=new WeakMap();
  function sprite(atlas, index, columns, rows, x, y, size, place) {
    const live=atlas instanceof HTMLCanvasElement;
    if(!live&&(!atlas.complete||!atlas.naturalWidth))return false;
    const width=(live?atlas.width:atlas.naturalWidth)/columns,height=(live?atlas.height:atlas.naturalHeight)/rows;
    const fromX=index%columns*width, fromY=Math.floor(index/columns)*height;
    if((place==='balcony'||place==='terrace')&&(sky.night||sky.sunset)){
      // Only a sprite's painted pixels catch the moonlight. Reuse one small
      // tile per visible prop, including the front edge of an occupied seat.
      const store=live?outdoorFrames:outdoorTiles;
      const key=live?atlas:index+(atlas===seatFronts?32:0);
      let tile=store.get(key);
      if(!tile){
        tile=document.createElement('canvas');tile.width=tile.height=Math.min(400,width);
        store.set(key,tile);
      }
      const lighting=Math.round(sky.night*24)*32+Math.round(sky.sunset*24);
      if(tile.light!==lighting){
        const g=tile.getContext('2d'),s=tile.width;
        g.clearRect(0,0,s,s);g.drawImage(atlas,fromX,fromY,width,height,0,0,s,s);
        g.save();g.globalCompositeOperation='source-atop';
        const wash=g.createLinearGradient(0,0,0,s);
        wash.addColorStop(0,'rgba(90,139,229,'+sky.night*.25+')');
        wash.addColorStop(1,'rgba(10,26,80,'+sky.night*.47+')');
        g.fillStyle=wash;g.fillRect(0,0,s,s);
        g.fillStyle='rgba(214,86,58,'+sky.sunset*.21+')';g.fillRect(0,0,s,s);
        g.restore();tile.light=lighting;
      }
      ctx.drawImage(tile,x-size/2,y-size,size,size);
    }else ctx.drawImage(atlas,fromX,fromY,width,height,x-size/2,y-size,size,size);
    return true;
  }


  function rectangleLabel(text,x,y,color = '#5a3d53', sign = false) {
    ctx.font='bold 15px sans-serif';
    const width=ctx.measureText(text).width + 17;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x-width/2,y-14,width,22,sign?10:8);
    else ctx.rect(x-width/2,y-14,width,22);
    ctx.save();
    if(sign){
      const paper=ctx.createLinearGradient(0,y-14,0,y+8);
      paper.addColorStop(0,'#fff9db');
      paper.addColorStop(1,'#efcd98');
      ctx.strokeStyle='#9a7049';
      ctx.lineWidth=1.3;
      ctx.stroke();
      ctx.fillStyle=paper;
      ctx.shadowColor='#795134ab';
      ctx.shadowOffsetY=2*(devicePixelRatio||1);
    }else ctx.fillStyle='#fff6e9f3';
    ctx.fill();
    ctx.restore();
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

  function partnerPosition(){
    const other=peer(),gate=model.actors?.[other]?.passage?.gate;
    const passage={'bedroom-living':'楼梯上','bedroom-terrace':'阳台门口',
      'balcony-kitchen':'花园门口','kitchen-living':'厨房门口'};
    return memberName(other)+'在'+(passage[gate]||places[model.positions[other]]?.name||'小家');
  }
  const pieceSize=id=>catalog[id].size;
  const category=id=>catalog[id]?.slot;
  function furnishings(place,state=model){
    if(state?.decor?.[place])return Object.fromEntries(
      Object.entries(state.decor[place]).filter(([,row])=>row&&catalog[row[0]]));
    return Object.fromEntries(Object.entries(state?.furniture[place]||{}).filter(([,v])=>v&&catalog[v[0]]).map(([key,[id,x,y]])=>
      [key,[id,78+x*113,82+y*102,!!state.flips?.[place]?.[key]]]));
  }
  function pieces(place,state=model,preview=true){
    const items=preview && draft?.place===place?draft.items:furnishings(place,state);
    return Object.entries(items).map(([key,row])=>{
      const [id,x,y,flip,angle=0]=preview&&draft?.place===place&&turningPiece?.key===key?turningPiece.row:row;
      return {key,id,slot:category(id),x:x/100,y:y/100,flip,angle,radius:nav.footprint(id,angle)};
    });
  }
  const cloneLayout=items=>Object.fromEntries(Object.entries(items).map(([key,item])=>[key,[...item]]));
  const sameItem=(a,b)=>a===b || !!(a && b && a[0]===b[0] && a[1]===b[1] && a[2]===b[2] && a[3]===b[3] && (a[4]||0)===(b[4]||0));
  const sameFootprint=sameItem;
  const layoutUI=window.HeartLayout.create({el,command,addButton,thumb,catalog,categories,atlasRows,turnControl,placedRug:previewRug});
  const allowedPiece=(id,room)=>catalog[id]?.rooms.includes(room);
  function choiceOrNone(id,place){return validRug(id,place)?id:'none';}
  const piecePages=new Set(['piece','extra','rotate','tune','replace']);
  function layoutPage(page){
    if(!draft)return;
    if(piecePages.has(page)&&!draft.items[selected])page='home';
    if(page==='rugs'&&!layoutUI.rugs(currentRoom).length)page='home';
    if(!piecePages.has(page))selectPiece('');
    if(page==='add'){
      const shelves=layoutUI.shelves(currentRoom);
      if(!shelves.some(([id])=>id===slot))slot=shelves[0]?.[0]||'seat';
    }
    draft.page=page;turningPiece=null;
  }
  const furnitureName=id=>catalog[id].name;
  const doorClearance=.34;
  function roomExits(place) {
    return Object.entries(passages[place]).map(([to,point])=>{
      const direction=place==='living' && to==='bedroom'?'上楼去':place==='bedroom' && to==='living'?'下楼去':'去';
      return [to,direction+places[to].name,point];
    });
  }
  function makeDraft(){
    const base=cloneLayout(furnishings(currentRoom));
    const rug=roomRug(currentRoom);
    return {place:currentRoom,base,items:cloneLayout(base),version:model.layoutVersions?.[currentRoom]||0,
      page:'home',rug:{style:rug,previous:rug},history:[],conflicts:{}};
  }
  function placementProblem(key,item) {
    const spec=catalog[item[0]];
    if(!spec?.rooms.includes(draft.place))return errors.house_geometry_room;
    if(Math.abs(item[4]||0)>turnLimit(item[0]))return errors.house_geometry_angle;
    if(item[1]<22 || item[2]<22 || item[1]>378 || item[2]>378)return '家具得摆在地板以内。';
    const original=nav.layoutIssues(draft.place,draft.base);
    for(const [issue,severity] of nav.layoutIssues(draft.place,{...draft.items,[key]:item})){
      if(severity>(original.get(issue)||0))return errors['house_geometry_'+issue.split('/')[0]];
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
    for(const [,,[x,y]] of roomExits(place))
      polygon(floorRectangle(place,x,y,doorClearance,doorClearance),'#d7a05a5c','#ffe2a7');
    ctx.setLineDash([]);
    const item=turningPiece?.row||draft.items[selected];
    if(item){
      const [id,x,y]=item, invalid=!sameFootprint(item,draft.base[selected]) && placementProblem(selected,item);
      polygon(floorRectangle(place,x/100,y/100,...nav.footprint(id,item[4])),
        invalid?'#bf433667':'#4878595e',invalid?'#ffe2d1':'#e2f1c0');
    }
    ctx.restore();
  }
  const savedLandings=new WeakMap();
  function anchor(role,state=model) {
    let mapped=savedLandings.get(state);
    if(!mapped){mapped={};savedLandings.set(state,mapped);}
    if(!mapped[role]){
      const actor=state.actors?.[role],place=state.positions[role];
      const cell=actor?[nav.center(actor.x),nav.center(actor.y)]:role==='1'?[2.875,3.375]:[3.375,3.125];
      mapped[role]=nav.landing(cell,pieces(place,state,false));
    }
    return mapped[role];
  }
  function makeTrail(path,now,face=1,place=currentRoom,role=model.role){
    return actions.trail(path,place,now,face,reduced.matches,occupants.get(role),trails[role]);
  }
  function sample(role,now) {
    return trails[role]?actions.sample(trails[role],now):{point:anchor(role),moving:false,face:1};
  }
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  function desiredScene(){
    return {place:currentRoom,mode:overview?'overview':'interior'};
  }
  function focusResidents(place,focusRole=model.role){
    const people=Object.keys(model.positions).filter(role=>
      (overview||model.positions[role]===place)&&(model.paired||role===model.role));
    const pts=people.map(role=>{
      const room=model.positions[role];
      const stop=standingFor(role);
      if(stop)return [stop.x,stop.y];
      const seat=pieces(room).find(p=>p.key===model.actors[role]?.seat);
      return scenes.project(room,...(seat?[seat.x,seat.y]:anchor(role)));
    });
    const [mx,my]=rooms[place].focus;
    const subject=pts[people.indexOf(focusRole)];
    viewerX=subject?.[0]??mx;
    feetY=subject?.[1]??my;
    focusSpan=pts.length>1?Math.abs(pts[0][0]-pts[1][0]):0;
    roomFocusX=focusSpan ? (pts[0][0]+pts[1][0])*.5 :
        viewerX+clamp(mx-viewerX,-32,32);
  }
  const ease=t=>t*t*(3-2*t);
  function frameScene(scene,w,h,scale,cx,cy,dx=0,dy=0){
    // Every frame covers the viewport, including a pinch, an interrupted pan,
    // a rotation or a transition between floors. Keep the sampled edges outside
    // the clip even with fractional CSS pixels and a rounded backing store.
    const bleed=2;
    scale=Math.max(scale,(w+bleed*2)/scenes.width,(h+bleed*2)/(scenes.bottom-scenes.top));
    const x0=w/2-cx*scale,y0=h/2-cy*scale;
    const confine=(len,other,v)=>clamp(v,other-len+bleed,-bleed);
    const x=confine(scenes.width*scale,w,x0+dx);
    // Use the original illustration under the controls, but stop a drag
    // within a short border of the ridge and the last floorboard.
    const extra=Math.max(0,h-(scenes.foundation-scenes.roof)*scale);
    const above=Math.max(extra*.36,Math.min(96,h*.096));
    const below=Math.max(extra*.64,Math.min(166,h*.207));
    const y=clamp(clamp(y0+dy,h-scenes.foundation*scale-below,above-scenes.roof*scale),
      h+bleed-scenes.bottom*scale,-scenes.top*scale-bleed);
    return {...scene,w,h,x,y,scale,panX:x-x0,panY:y-y0};
  }
  // Reserve the visible area above a game or activity sheet for the actual
  // furniture and the seated player. Keep the room's pan/zoom on return.
  let activityFocus=null;
  function focusActivity(){
    let next=null;
    if(!overview && model && panel==='kitten'){
      next=kitten.focus(currentRoom);
    }else if(!overview && model && (panel==='computer'||panel==='cook'&&kitchenMode==='bake')){
      const desk=panel==='computer';
      const key=desk?deviceTarget?.slot:ovenKey;
      const item=pieces(currentRoom,model,false).find(p=>p.key===key&&p.id===(desk?'workstation':'range'));
      if(item&&(!desk||model.actors?.[model.role]?.seat===key)){
        const size=pieceSize(item.id)*sceneSpriteScale(null,currentRoom,item.y);
        next=[...scenes.project(currentRoom,item.x,item.y),size,size*.44];
      }
    }
    if(!next&&!activityFocus)return;
    if(next&&activityFocus&&next.every((v,i)=>v===activityFocus[i]))return;
    if(next&&!activityFocus){
      editingCamera={zoom,panX,panY};zoom=1;panX=panY=0;
    }else if(!next&&editingCamera){
      ({zoom,panX,panY}=editingCamera);editingCamera=null;
    }
    activityFocus=next;
    transition=camera&&!reduced.matches?{from:camera,start:performance.now(),duration:350}:null;
  }
  function houseBand(h){
    const above=Math.min(h*.15,Math.max(58,heading.getBoundingClientRect().bottom+10));
    const below=Math.min(h*.245,Math.max(110,h-controls.getBoundingClientRect().top+8));
    return {scale:(h-above-below)/(scenes.foundation-scenes.roof),mid:(scenes.roof+scenes.foundation)/2,
      shift:(below-above)/2};
  }
  // Keep the surrounding rooms visible at the normal walking distance.
  // Use the measured height of the bar (it can wrap) and ignore the empty
  // part of the full-height fieldset on short phones.
  function roomLens(place,w,h){
    const origin=canvas.getBoundingClientRect().top;
    const top=clamp(heading.getBoundingClientRect().bottom-origin+14,58,h*.20);
    const toolsTop=tools.getBoundingClientRect().top-origin;
    const tabsTop=roomBar.getBoundingClientRect().top-origin;
    const bottom=clamp((toolsTop>h*.55?toolsTop:tabsTop)-12,h*.58,h-18);
    const edge=rooms[place].bounds[3];
    const scale=Math.min(w/438,h/930);
    return {scale,top,bottom,edge};
  }
  function cameraTarget(w,h,scene=desiredScene()){
    const [mx,my]=rooms[scene.place].focus,whole=scene.mode==='overview';
    const {width,top,bottom}=scenes;
    const cover=Math.max((w+4)/width,(h+4)/(bottom-top));
    const edit=panel==='decorate';
    const compact=h<565;
    const pair=focusSpan>0 && (focusSpan+146)*cover<=w;
    const viewWidth=Math.max(rooms[scene.place].view,pair?focusSpan+142:0);
    const detailScale=Math.max(cover,Math.min(h/490,w/viewWidth));
    // Both overview lenses preserve the roof and the foundation. The
    // interactive room uses its own floor, even when both residents are home.
    const band=whole?houseBand(h):null,wide=whole&&overviewWide;
    const standard=!panel&&!swingFocus;
    let base=wide?Math.max(cover,h/1090):whole&&standard?Math.max(cover,band.scale):detailScale;
    let cx=pair||!focusSpan?(roomFocusX??mx):(viewerX??mx);
    let cy=my;
    if(whole){
      if(!wide&&(scene.place==='living'||scene.place==='bedroom')){
        const reach=(w/2-35)/base;
        cx=clamp(1516,(viewerX??mx)-reach,(viewerX??mx)+reach);
      }
      cy=band.mid+band.shift/base;
    }
    if(whole&&standard&&zoom<=1)panY=0;
    if(!whole&&standard){
      const {scale,edge,bottom,top}=roomLens(scene.place,w,h);
      base=Math.max(cover,scale);
      // Use the very same padding for lens selection and framing. Otherwise
      // even a two-pixel mismatch pushes a barely fitting partner off screen.
      const padding=43;
      // When the pair is farther apart, keep normal room size and let Find
      // move to the other resident instead of shrinking an empty margin.
      if(focusSpan>0){
        const together=(w-2*padding)/focusSpan;
        if(together>=base*.83)base=Math.max(cover,Math.min(base,together));
      }
      const lens=base*zoom;
      const reach=Math.max(0,(w/2-padding)/lens);
      const subject=viewerX??mx;
      const middle=roomFocusX??mx;
      cx=focusSpan>0&&focusSpan*lens<=w-2*padding+.01?middle:clamp(mx,subject-reach*.64,subject+reach*.64);
      // Avoid cutting through the other resident on the floor above or below.
      if(!focusSpan&&model.paired&&zoom===1&&model.positions[peer()]!==scene.place){
        const other=standingFor(peer())?.x??scenes.project(model.positions[peer()],...anchor(peer()))[0];
        if(Math.abs(other-cx)*lens<w*.5+22 && Math.abs(other-subject)<=2*reach)
          cx=clamp(cx,other-reach,other+reach);
      }
      // Keep the walkable strip out from under the bottom buttons. A saved
      // stop can be halfway up a staircase, outside either room's bounds.
      cy=edge+(h*.5-bottom)/lens;
      // Frame the ridge just inside the screen at normal zoom. The upper
      // terrace shares this limit so the sky never displaces the floor.
      if(zoom===1){
        const ridge=edge===rooms.terrace.bounds[3]?h*.055:h*.042;
        cy=scenes.roof+(h*.5-ridge)/lens;
      }
      if(feetY!=null){
        const head=feetY-rooms[scene.place].size*1.14;
        cy=clamp(cy,feetY+(h*.5-bottom+9)/lens,head+(h*.5-top-18)/lens);
      }
    }
    if(whole&&standard&&!wide&&zoom===1&&focusSpan>0){
      const margin=(w/2-37)/base-focusSpan/2;
      if(margin>=0)cx=clamp(cx,roomFocusX-margin,roomFocusX+margin);
    }
    if(!edit && feetY!=null && !whole && (panel||swingFocus)){
      const top=compact?64:88,bottom=compact?82:145;
      const minY=feetY-(h*.5-bottom)/base;
      const maxY=feetY-rooms[scene.place].size*1.15+(h*.5-top)/base;
      cy=clamp(cy,minY,Math.max(minY,maxY));
    }
    if(activityFocus&&!whole){
      const [x,y,size,lift]=activityFocus;
      const offset=canvas.getBoundingClientRect().top;
      const top=heading.getBoundingClientRect().bottom-offset+8;
      const bottom=controls.getBoundingClientRect().top-offset-10;
      const scale=Math.max(cover,Math.min(w*.81/size,(bottom-top)*.91/size,2.36))*zoom;
      return frameScene(scene,w,h,scale,x,y-lift+(h-top-bottom)*.5/scale,panX,panY);
    }
    if(edit){
      const available=controls.getBoundingClientRect().top-canvas.getBoundingClientRect().top;
      const [ox,oy,xx,xy,yx,yy]=rooms[scene.place].floor;
      const {bounds}=rooms[scene.place],wide=bounds[2]-bounds[0];
      const targetWidth=Math.max(Math.abs(xx*4)+16*(rooms[scene.place].spread||0)+94,wide+32);
      base=Math.max(cover,Math.min(w/targetWidth,Math.max(245,available-62)/(4*yy+174)));
      cx=(bounds[0]+bounds[2])/2;
      cy=oy+yy*2-60+(h-available-52)/2/base;
    }
    const result=frameScene(scene,w,h,base*zoom,cx,cy,panX,panY);
    panX=result.panX;panY=result.panY;
    return result;
  }
  function cameraBetween(from,to,p,w,h){
    const scale=from.scale*Math.pow(to.scale/from.scale,p);
    const center=(length,axis)=>(.5*length-from[axis])/from.scale*(1-p)+(.5*length-to[axis])/to.scale*p;
    return frameScene(to,w,h,scale,center(w,'x'),center(h,'y'));
  }
  // One lens follows the rendered feet, even while the server has already
  // saved a different room. A turn on a tread or in a doorway never restarts
  // the filter. Use elapsed time so repeated draws after a POST do not move it.
  function followResident(w,h,now,crossing){
    const place=travel?.walking||currentRoom;
    const [x,y]=crossing?[crossing.x,crossing.y]:scenes.project(place,...sample(model.role,now).point);
    // Preserve the current room's framing. Pull back only from a manual
    // close-up, far enough to see the next doorway and the stairs.
    if(!tracking){
      const regular=roomLens(place,w,h).scale;
      const start=camera?.scale||regular;
      tracking={time:now,started:now,scale:clamp(start,regular*.82,regular)};
    }
    const dt=clamp(now-tracking.time,0,64);
    tracking.time=Math.max(now,tracking.time);
    // Let an opening leaf share the frame with the resident. Gradually lift
    // this constraint as it closes, including on a mid-hinge reversal.
    const swing=crossing&&scenes.links[crossing.gate].swing;
    let cx=x;
    if(swing&&!crossing.still){
      const half=(w/2-28)/Math.max(tracking.scale,(h+4)/(scenes.bottom-scenes.top));
      const t=crossing.clock;
      const weight=ease(clamp(Math.min(t,1-t)/.125,0,1));
      cx+=(clamp(x,swing[1]-half,swing[0]+half)-x)*weight;
    }
    const lens=tracking.scale;
    // Let small steps move freely within a floor. The stair climb shifts
    // the frame continuously instead of panning up into the sky.
    const floor=ease(clamp((y-rooms.bedroom.bounds[3])/270,0,1));
    const cy=clamp(scenes.roof+(h*.445+h*.013*floor)/lens,
      y-h*.31/lens,y-rooms[place].size*1.14+h*.38/lens);
    const target=frameScene({place:currentRoom,mode:'interior'},w,h,lens,cx,cy);
    if(!camera||transition?.returning)return target;
    const dx=(w/2-camera.x)/camera.scale-(w/2-target.x)/target.scale;
    const dy=(h/2-camera.y)/camera.scale-(h/2-target.y)/target.scale;
    const distance=Math.hypot(dx,dy)*camera.scale;
    // Limit catch-up after a long frame or a sudden change of direction.
    // From a stationary view, let the first stride establish direction.
    // Otherwise an off-centre walker briefly pulls the camera backwards.
    const onset=ease(clamp((tracking.time-tracking.started)/320,0,1));
    const weight=Math.min(1-Math.exp(-dt*onset/102),dt*.97/Math.max(1,distance));
    return cameraBetween(camera,target,weight,w,h);
  }
  function animateCamera(){
    transition=camera && !reduced.matches ? {from:camera,start:performance.now(),duration:530}:null;
    draw();
  }
  function worldPoint(event){
    const rect=canvas.getBoundingClientRect();
    const sx=(event.clientX-rect.left-camera.x)/camera.scale,sy=(event.clientY-rect.top-camera.y)/camera.scale;
    const [x,y]=scenes.unproject(currentRoom,sx,sy);
    return {sx,sy,x,y};
  }
  function zone(id,x,y,w,h,point,slot){
    hits.push({id,x,y,w,h,point,slot,place:currentRoom});
  }
  function roomAt({sx,sy}){
    if(overview&&scenes.onStairs(sx,sy))return sy<rooms.living.bounds[1]?'bedroom':'living';
    if(scenes.onStairs(sx,sy)&&travel?.crossing?.course.stairs)
      return sy<entryFor(model.role,performance.now()).y?'bedroom':'living';
    if(scenes.onStairs(sx,sy))return ['bedroom','terrace'].includes(currentRoom)?'living':'bedroom';
    return roomOrder.find(id=>{
      const [a,b,c,d]=rooms[id].bounds;
      return sx>=a&&sx<c&&sy>=b&&sy<=d;
    });
  }
  function sceneSpriteScale(scene,place=scene.place,y=2){
    return rooms[place].size/58*(.90+y*.05);
  }
  function wallObject(place){
    const pair=scenes.lamps[place];
    if(pair)zone('light',pair[0]-20,pair[1]-25,40,50,[.78,.58]);
  }

  function framePhoto(place) {
    return (model?.frames?model.frames[place]:place==='living'?model?.frame:null) || null;
  }
  function drawPhotoFrame(place,detail) {
    const config=frameSpots[place];
    if(!config || !framePhoto(place))return;
    const [x,y,w,h]=scenes.frames[place];
    const border=3,margin=border+2;
    const picture=framePhotos.get(framePhoto(place))?.bitmap;
    ctx.save();
    ctx.translate(x,y);
    ctx.shadowColor='#35221982';
    ctx.shadowBlur=detail?8:3;
    ctx.shadowOffsetY=detail?3:1;
    ctx.fillStyle=config.wood;
    if(place==='balcony'){
      ctx.fillRect(-w/2+border,h/2,border,h*.26);
      ctx.fillRect(w/2-border*2,h/2,border,h*.26);
    }
    ctx.fillRect(-w/2,-h/2,w,h);
    ctx.shadowColor='transparent';
    ctx.strokeStyle=config.gold;
    ctx.lineWidth=1.4;
    ctx.strokeRect(-w/2+2,-h/2+2,w-4,h-4);
    ctx.fillStyle='#f4e0b3';
    ctx.fillRect(-w/2+border,-h/2+border,w-2*border,h-2*border);
    const innerW=w-2*margin, innerH=h-2*margin;
    if(picture){
      const ratio=Math.min(picture.width/innerW,picture.height/innerH);
      ctx.drawImage(picture,(picture.width-innerW*ratio)/2,(picture.height-innerH*ratio)/2,
        innerW*ratio,innerH*ratio,-innerW/2,-innerH/2,innerW,innerH);
    }else{
      ctx.fillStyle='#bbcaab';
      ctx.fillRect(-innerW/2,-innerH/2,innerW,innerH);
      polygon([[-innerW/2,innerH/2],[-innerW*.19,0],[0,innerH*.17],
        [innerW*.20,-innerH*.15],[innerW/2,innerH*.28],[innerW/2,innerH/2]],'#719175');
      ctx.fillStyle='#faeabb';
      ctx.beginPath();
      ctx.arc(-innerW*.23,-innerH*.21,innerH*.11,0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
    if(detail)zone('frame',x-w/2-5,y-h/2-5,w+10,h+10,config.point);
  }
  function drawFloorMark(place,now) {
    if(floorMark?.room!==place || drawingCamera.mode==='overview' || panel==='decorate')return false;
    const {point,at,end,blocked,hit}=floorMark, until=Math.max(at+420,end+460);
    if(now>=until)return false;
    const [x,y]=floorPixel(place,...point);
    const pulse=reduced.matches?0:Math.sin(Math.min(1,(now-at)/300)*Math.PI);
    ctx.save();
    ctx.globalAlpha=Math.min(1,(until-now)/210);
    ctx.translate(x,y);
    const markerScale=clamp(1/drawingCamera.scale,.78,2.5);
    ctx.scale(markerScale,markerScale);
    ctx.strokeStyle=blocked?'#ad5d58':'#fff5cc';ctx.lineWidth=2;
    ctx.fillStyle=blocked?'#9c56584b':'#754f4561';
    ctx.beginPath();ctx.ellipse(0,0,9+5*pulse,4+2*pulse,-.12,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(hit && !blocked)drawHeart(0,-7-pulse*2,3.2);
    else{
      ctx.fillStyle=blocked?'#ffe7d3':'#fff8e5';
      ctx.beginPath();ctx.ellipse(0,0,2,1,-.12,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
    return !reduced.matches;
  }
  // Only use an edge hint while the chosen landing is outside the frame.
  // It is also a shortcut to look ahead without interrupting a crossing.
  function drawTravelMarker(now){
    edgeTarget=null;
    if(!travel||!floorMark||overview||panel)return;
    const {x,y,w,h,scale}=camera;
    const [wx,wy]=floorPixel(floorMark.room,...floorMark.point);
    const px=x+wx*scale,py=y+wy*scale;
    if(px>=13&&px<=w-13&&py>=80&&py<=h-91){
      const lift=reduced.matches?0:Math.sin((now-floorMark.at)/245)*1.7;
      ctx.save();ctx.translate(wx,wy+lift/scale);ctx.scale(1/scale,1/scale);
      ctx.beginPath();ctx.moveTo(-5,-15);ctx.lineTo(0,-8);ctx.lineTo(5,-15);
      ctx.arc(0,-20,7,.73,Math.PI-.73,true);
      ctx.closePath();ctx.fillStyle='#bc5948';ctx.fill();ctx.lineWidth=1.6;
      ctx.strokeStyle='#fff3cf';ctx.stroke();
      ctx.beginPath();ctx.arc(0,-20,2.35,0,2*Math.PI);ctx.fillStyle='#fff2d4';ctx.fill();ctx.restore();return;
    }
    // Keep the shortcut off the walkable strip at the edge of a doorway.
    const markerY=px<13||px>w-13?py-130*scale-39:py;
    const cx=clamp(px,44,w-44),cy=clamp(markerY,px<115?151:97,h-139),angle=Math.atan2(py-cy,px-cx);
    edgeTarget={cx,cy,trip:travel};
    ctx.save();ctx.translate((cx-x)/scale,(cy-y)/scale);ctx.scale(1/scale,1/scale);
    const left=Math.cos(angle)<0;
    ctx.beginPath();ctx.roundRect(-36,-14,72,28,14);ctx.fillStyle='#fff9e9f7';ctx.fill();
    ctx.strokeStyle='#936041ad';ctx.lineWidth=1.25;ctx.stroke();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px sans-serif';
    ctx.fillStyle='#5a392b';ctx.fillText(places[floorMark.room].name,left?8:-8,1);
    ctx.translate(left?-23:23,0);ctx.rotate(angle);
    polygon([[6,0],[-4,-5],[-2,0],[-4,5]],'#b24d3f');
    ctx.restore();
  }
  function peekDestination(){
    if(!travel||!floorMark||travel.destination!==floorMark.room)return;
    travel.peek=!travel.peek;travel.previewPan=0;render();
    transition=camera&&!reduced.matches?{from:camera,start:performance.now(),duration:320,returning:!travel.peek}:null;
    draw();
  }
  function previewRoom(w,h){
    const place=travel.destination;
    const corners=[[0,0],[4,0],[0,4],[4,4]].map(p=>scenes.project(place,...p)[0]);
    const left=Math.min(...corners),right=Math.max(...corners);
    const scale=Math.min((w-34)/(right-left),h/416);
    const base=Math.max(scale,(h+4)/(scenes.bottom-scenes.top));
    const reach=Math.max(0,(right-left)*base*.5-w*.5+28);
    travel.previewPan=clamp(travel.previewPan||0,-reach,reach);
    return frameScene({place,mode:'interior'},w,h,base,(left+right)*.5,scenes.project(place,2,2)[1]-46,travel.previewPan);
  }
  function drawActionEffect(place,now) {
    if(actionEffect?.place!==place || drawingCamera.mode==='overview')return false;
    const {id,point,at}=actionEffect, time=(now-at)/850;
    if(time>=1)return false;
    const [x,y]=floorPixel(place,...point,id==='water'?31:35);
    ctx.save();
    ctx.globalAlpha=1-time;
    for(let i=0;i<5;i++){
      const dx=(i-2)*7, dy=id==='water'?(-8+29*time):(-7-14*time);
      const px=x+dx*(.5+time),py=y+dy+(i%2)*6;
      if(id==='water'){
        ctx.fillStyle=i%2?'#b0e0ee':'#75adc9';
        ctx.beginPath();ctx.ellipse(px,py,1.4,2.8,dx*.03,0,Math.PI*2);ctx.fill();
      } else {
        ctx.fillStyle=i%2?'#fff6ce':'#ffe391';
        ctx.beginPath();ctx.arc(px,py,1.4,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
    return !reduced.matches;
  }
  // Projected feet in the 320px renders. Mirror the points with the prop,
  // otherwise the far legs appear to hover when a resident flips the bed.
  function furnitureShadow(id,size,flip,angle){
    ctx.save();
    const feet=!angle&&catalog[id].contacts;
    if(feet){
      ctx.translate(0,3-size);ctx.scale((flip?-1:1)*size/320,size/320);ctx.translate(-160,0);
      const [[x,y],[u,v],[a,b]]=feet;
      ctx.save();
      ctx.transform((u-x)*.88,(v-y)*.88,(a-u)*.95,(b-v)*.95,(x+a)/2,(y+b)/2);
      const shade=ctx.createRadialGradient(0,0,0,0,0,1);
      shade.addColorStop(0,'#3418269c');shade.addColorStop(.57,'#32172566');shade.addColorStop(1,'#32172500');
      ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);ctx.restore();
      for(const [px,py] of feet){
        ctx.save();ctx.translate(px,py-1);ctx.scale(24,7.5);
        const foot=ctx.createRadialGradient(0,0,0,0,0,1);
        foot.addColorStop(0,'#331621ae');foot.addColorStop(1,'#30111b00');
        ctx.fillStyle=foot;ctx.fillRect(-1,-1,2,2);ctx.restore();
      }
    }else{
      ctx.scale(size*.43,size*.10);
      const shadow=ctx.createRadialGradient(0,-.11,0,0,-.11,1);
      shadow.addColorStop(0,'rgba(40,23,36,'+(.42+sky.night*.18)+')');
      shadow.addColorStop(1,'#2a162200');ctx.fillStyle=shadow;
      ctx.fillRect(-1,-1.12,2,2.1);
    }
    ctx.restore();
  }
  let clockDelta=0;
  const sharedTime=()=>Date.now()+clockDelta;
  const bakery=window.HeartBakery.create({el,addButton,clock:sharedTime,memberName});
  let kitchenMode='dinner',ovenKey='';
  const desktop=window.HeartDesktop.create({el,addButton,command});
  const kitten=window.HeartKitten.create({pieces,el,addButton,clock:sharedTime,reduced});
  // The 3D engine shares one WebGL context with the characters. Static pieces
  // at their original view stay on the atlas until a new view is requested.
  function posePiece(place,piece,now){
    const {id,key,angle,flip,occupied}=piece;
    const device=model?.devices?.[place]?.[key];
    const on=device?.item===id && device.on,track=device?.track||0;
    const special=['workstation','gramophone','hearth'].includes(id);
    const rocking=id==='armchair'&&occupied&&device?.on!==false;
    const swinging=id==='swing'&&occupied || rocking;
    const timed=!reduced.matches&&draft?.place!==place;
    if(!angle&&!special&&!swinging&&!(id==='armchair'&&occupied))return false;
    let phase=0,moving=false,pixels=id==='swing'?342:320;
    if(timed&&swinging){
      const start=model.swings?.[place]?.[key];
      if(start){
        const rockingStart=rocking&&device?.on?Math.max(start,device.at):start;
        const time=Math.max(0,(sharedTime()-rockingStart)/1000);
        // Both seats share the same pivot and phase, including on a late join.
        const t=Math.max(0,time-.48);
        phase=rocking?.012*Math.round(12*Math.sin(t*2*Math.PI/2.9)*actions.ramp(0,1.1,t)):
          .022*Math.round(13*Math.sin(t*2*Math.PI/2.68)*actions.ramp(0,1.08,t));
        moving=true;
      }
    }else if(timed&&on&&id==='gramophone'){
      pixels=224;phase=(Math.floor((sharedTime()-device.at)/134)%12)*Math.PI/6;
      moving=true;
    }else if(timed&&on&&id==='hearth'){
      pixels=234;phase=Math.round(3*(.67*Math.sin(now/231)+.33*Math.sin(now/93)))/3;
      moving=true;
    }
    const view=window.HomeResidents?.prop?.(id,{angle:flip?-angle:angle,phase,on:!!on,track,pixels,occupied:!!occupied,
      theme:device?.theme,app:occupied?device?.app:'desktop'});
    if(view){piece.view=view;piece.rock=rocking?-phase:swinging?phase:0;}
    return moving;
  }
  function sameSilhouette(hit,x,y){
    // Only inspect our own WebGL copy on a tap. File URL atlas pixels never
    // need to be read back on a native WebView.
    const cv=hit.silhouette;
    if(cv){
      const u=clamp(Math.floor(x*cv.width/hit.w),0,cv.width-1);
      const v=clamp(Math.floor(y*cv.height/hit.h),0,cv.height-1);
      try{return cv.getContext('2d').getImageData(hit.flipped?cv.width-1-u:u,v,1,1).data[3]>=12;}
      catch{ /* fall back to the shipped per-piece mask */ }
    }
    return nav.hitPiece?.(hit.asset,x,y,hit.w,hit.h,hit.flipped)??true;
  }
  function lightAt(x,y,r,stops){
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,stops[0]);glow.addColorStop(1,stops[1]);
    ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,2*r,2*r);
  }

  function drawRoom(place,now) {
    const local=(x,y,z=0)=>floorPixel(place,x,y,z);
    const detailed=!overview&&currentRoom===place;
    if(model.rugs){
      const style=draft?.place===place?draft.rug.style:roomRug(place);
      if(style!=='none')scenes.paintRug(ctx,place,style);
    }
    drawPhotoFrame(place,detailed);
    if(detailed){wallObject(place);drawPlacement(place);}
    let moving=drawFloorMark(place,now);
    const objects=pieces(place).map(p=>({...p,type:'piece',depth:local(p.x,p.y)[1]}));
    const chosen=draft?.place===place&&objects.find(p=>p.key===selected);
    const seats=objects.filter(p=>catalog[p.id].seats.length);
    if(seats.length && !seatFronts.src)seatFronts.src='home-seat-fronts.webp';
    const cookSpot=place==='kitchen' && (objects.find(p=>p.id==='dining') || objects.find(p=>p.id==='range') || objects.find(p=>p.slot==='table'));
    if(model&&!draft) for(const [role,roomId] of Object.entries(model.positions)) {
      if(roomId!==place || (role!==model.role && !model.paired) || entryFor(role,now))continue;
      const pos=sample(role,now), [x,y]=pos.point;
      const actor=motion?.role===role && motion.room===place?
        (motion.saved?motion.action:null):travel?.role===role&&travel.walking===place?null:model.actors?.[role];
      let seat=null;
      if(pos.exit){
        const prev=pos.exit.piece;
        seat=seats.find(p=>p.key===prev.key&&p.id===prev.id&&p.x===prev.x&&p.y===prev.y&&p.flip===prev.flip&&p.angle===prev.angle);
      }else if(!pos.moving && ['sit','sleep'].includes(actor?.pose)){
        const available=seats.filter(p=>actor.seat?(catalog[p.id].seatPose||catalog[p.id].action)===actor.pose:
          catalog[p.id].action===actor.pose);
        seat=actor.seat?available.find(p=>p.key===actor.seat):
          available.sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
      }
      const contact=actions.contact(trails[role],pos,seat,now,reduced.matches);
      const weights=actions.weights(contact,!!seat&&catalog[seat.id].action==='sleep');
      // The seat front only occludes a resident who has reached the cushion.
      // Entering characters still stand in front of a seated companion.
      const depth=seat?seat.depth+(weights.cover>.01?.3:.8):local(x,y)[1]+.3;
      objects.push({role,...pos,x,y,type:'actor',actor,seat,contact,weights,depth:depth+(role==='2'?.015:0)});
    }
    for(const seat of seats){
      const guests=objects.filter(obj=>obj.seat===seat);
      if(guests.length){
        seat.occupied=true;
        const cover=Math.max(...guests.map(g=>g.weights.cover));
        for(const guest of guests)guest.sharing=guests.length>1;
        if(cover)objects.push({...seat,source:seat,type:'front',cover,depth:seat.depth+.5});
      }
    }
    if(!draft){
      const cat=kitten.frame(place,objects,y=>sceneSpriteScale(camera,place,y));
      if(cat)objects.push(cat);
    }
    objects.sort((a,b)=>a.depth-b.depth || String(a.key||a.role).localeCompare(String(b.key||b.role)));
    for(const obj of objects) {
      const [x,y]=local(obj.x,obj.y);
      const spriteScale=sceneSpriteScale(camera,place,obj.y);
      if(obj.type==='kitten'){
        moving=kitten.paint(ctx,obj,spriteScale,detailed||travel||motion?hits:null)||moving;
        continue;
      }
      if(obj.type==='front'){
        ctx.save();ctx.translate(x,y);if(obj.flip)ctx.scale(-1,1);
        ctx.globalAlpha=obj.cover;
        const view=obj.source.view;
        if(view?.front)sprite(view.front,0,1,1,0,3,pieceSize(obj.id)*spriteScale*view.scale,place);
        else if(!view&&catalog[obj.id].tile<4)sprite(seatFronts,catalog[obj.id].tile,4,1,0,3,pieceSize(obj.id)*spriteScale,place);
        ctx.restore();continue;
      }
      if(obj.type==='piece') {
        const plant=obj.id==='flowershelf';
        const growth=plant?Math.min(1,(model?.careTotal || 0)/12):0;
        const accent=obj.slot==='accent';
        const size=pieceSize(obj.id)*(1+growth*.09)*spriteScale*
          (accent?.84:obj.slot==='table'&&place==='balcony'?.78:1);
        const flip=obj.flip;
        const overlaps=chosen&&obj!==chosen&&obj.depth>=chosen.depth
          &&Math.abs(x-local(chosen.x,chosen.y)[0])<size*.74&&obj.depth-chosen.depth<size*.83;
        ctx.save();
        if(overlaps)ctx.globalAlpha=drag?.key===chosen.key ? .19 : .39;
        ctx.save();ctx.translate(x,y);
        furnitureShadow(obj.id,size,flip,obj.angle);
        ctx.beginPath();ctx.ellipse(0,0,size*.32,size*.08,-.12,0,Math.PI*2);
        const focused=detailed && !panel && currentRoom===place && (
          gesture?.hit?.slot===obj.key || (motion?.hit?.slot===obj.key && motion.room===place && motion.ticket===intent));
        if(focused){
          ctx.strokeStyle='#fff4ce';ctx.lineWidth=2.4;ctx.stroke();
        }
        if(panel==='decorate' && draft?.place===place && obj.key===selected){
          const item=turningPiece?.row||draft.items[obj.key];
          const invalid=!sameFootprint(item,draft.base[obj.key]) && placementProblem(obj.key,item);
          ctx.strokeStyle='#fff7cf';ctx.lineWidth=3;ctx.stroke();
          ctx.strokeStyle=invalid?'#b44637':'#597f70';ctx.lineWidth=1.2;ctx.stroke();
        }
        ctx.restore();
        ctx.save();ctx.translate(x,y);if(flip)ctx.scale(-1,1);if(plant && !reduced.matches)ctx.rotate(Math.sin(now/870+x)*.008);
        moving=posePiece(place,obj,now)||moving;
        const actual=size*(obj.view?.scale||1);
        if(obj.view)sprite(obj.view.image,0,1,1,0,3,actual,place);
        else sprite(furniture,catalog[obj.id].tile,4,atlasRows,0,3,size,place);
        ctx.restore();
        if(obj.id==='lamp'&&model?.lights[place]){
          const bulbs=obj.view?.bulbs||catalog.lamp.bulbs.map(([u,v,r])=>[u-.5,1-v,r]);
          for(const [u,v,r] of bulbs)lightAt(x+(flip?-1:1)*size*u,y+3-size*v,r*size,['#ffe7a3b8','#ffe2a300']);
        }
        if(obj.view?.light&&model.devices?.[place]?.[obj.key]?.on){
          const [u,v]=obj.view.light;
          lightAt(x+(flip?-1:1)*size*u,y+3-size*v,size*.42,
            obj.id==='hearth'?['#ff9c2c96','#fa691000']:['#93f4ff60','#75d9f700']);
        }
        if(plant && growth>.3){
          for(let i=0;i<Math.ceil(growth*6);i++){
            const a=i*2.4;
            ctx.fillStyle=i%2?'#dda5ac':'#fff1bc';ctx.beginPath();
            ctx.arc(x+Math.cos(a)*size*.18,y-size*.46+Math.sin(a)*6,1.75,0,2*Math.PI);ctx.fill();
          }
        }
        const target=pieceTarget(place,obj);
        if(obj===cookSpot||obj.id==='range'){
          const point=catalog[obj.id].tablePoint||[.5,.57];
          const [u,v]=obj.view?.meal||[point[0]-.5,1-point[1]];
          const baking=obj.id==='range'&&model.devices?.[place]?.[obj.key];
          const tx=x+(flip?-1:1)*u*size,ty=y+3-v*size;
          if(baking)bakery.tray(ctx,baking,tx,ty,size,reduced.matches?0:now);
          if(obj===cookSpot)renderSupper(place,tx+(baking?(flip?-1:1)*size*.35:0),ty,size*(baking?.69:1));
        }
        if(detailed||travel||motion||!panel)hits.push({...target,x:x-actual/2,y:y+3-actual,w:actual,h:actual,flipped:flip,silhouette:obj.view?.image});
        ctx.restore();
      } else {
        moving=paintResident({...obj,room:place},now)||moving;
      }
    }
    if(detailed && place==='bedroom' && model?.bouquet?.step==='leave'){
      const [x,y]=local(1.7,.72);
      ctx.save();ctx.translate(x,y);
      polygon([[-11,-17],[12,-18],[3,2],[-3,2]],'#fbe1ab','#925938');
      for(const [cx,cy,color] of [[-6,-19,'#ed9379'],[6,-20,'#f59eaa'],[0,-24,'#d65e6e'],[0,-16,'#fff6cf']]){
        for(let n=0;n<5;n++){
          ctx.fillStyle=color;ctx.beginPath();ctx.arc(cx+Math.cos(1.257*n)*3,cy+Math.sin(1.257*n)*3,2.7,0,2*Math.PI);ctx.fill();
        }
        ctx.fillStyle='#f5ba49';ctx.beginPath();ctx.arc(cx,cy,2,0,2*Math.PI);ctx.fill();
      }
      drawHeart(0,-6,5);ctx.restore();zone('gift',x-15,y-28,30,34,[1.7,.72]);
    }
    return drawActionEffect(place,now)||moving;
  }
  let lastLight=null,lightFade=null;
  const sky={morning:1,afternoon:0,sunset:0,night:0};
  function houseLight(){
    const hour=new Date().getHours();
    return hour<6||hour>=19?'night':hour<12?'morning':hour<17?'afternoon':'sunset';
  }
  function drawSky(mode,now){
    if(lastLight!==mode){
      lightFade=lastLight&&!reduced.matches?{from:{...sky},at:now}:null;
      lastLight=mode;
    }
    // Resume from the visible blend after a clock change or foreground transition.
    const t=lightFade?ease(clamp((now-lightFade.at)/820,0,1)):1;
    for(const key of Object.keys(sky)){
      sky[key]=(lightFade?.from[key]||0)*(1-t)+(key===mode?t:0);
    }
    let total=0;
    for(const [key,weight] of Object.entries({day:sky.morning+sky.afternoon,sunset:sky.sunset,night:sky.night})){
      if(!weight)continue;
      total+=weight;ctx.globalAlpha=weight/total;
      scenes.backdrop(ctx,houseArt[key]);
    }
    ctx.globalAlpha=1;
    if(t===1)lightFade=null;
  }
  function visible(x,y,reach=0){
    const {scale,x:left,y:top,w,h}=drawingCamera;
    return left+(x+reach)*scale>=0 && left+(x-reach)*scale<=w &&
      top+(y+reach)*scale>=0 && top+(y-reach)*scale<=h;
  }
  const occupants=new Map(),otherTransfers=new Map();
  const savedStops=new WeakMap();
  function standingFor(role){
    const pause=(role===motion?.role?motion.action:model.actors?.[role])?.passage;
    if(!pause)return null;
    if(!savedStops.has(pause))savedStops.set(pause,scenes.standing(pause));
    return savedStops.get(pause);
  }
  function entryFor(role,now){
    const trip=role===travel?.role?travel.crossing:otherTransfers.get(role);
    if(!trip){
      const still=standingFor(role);
      return still?{...still,role}:null;
    }
    const elapsed=clamp((now-trip.start)/trip.duration,0,1);
    if(elapsed>=1 && role!==travel?.role){otherTransfers.delete(role);return null;}
    const t=crossingClock(trip,now),pose=trip.course.sample(t);
    if(trip.reverse){
      pose.yaw+=Math.PI;
      if(pose.climbing)pose.pose=pose.pose==='up'?'down':'up';
    }
    const progress=1-(1-t)*trip.course.remaining;
    return {...pose,role,progress,elapsed,clock:t,from:trip.from,to:trip.to};
  }
  function paintResident(obj,now,crossing=null){
    const {seat,role,contact=0}=obj, spec=seat&&catalog[seat.id];
    const room=crossing?(crossing.still?model.positions[role]:crossing.from):obj.room;
    const {sit,lie,shift,fold}=obj.weights||actions.weights(0,false);
    const animated=!reduced.matches;
    const other=role==='1'?'2':'1';
    const [gx,gy]=crossing?[crossing.x,crossing.y]:scenes.project(room,obj.x,obj.y);
    const scale=sceneSpriteScale(drawingCamera,room,obj.y??2);
    const progress=crossing?.progress||0;
    const natural=crossing?rooms[crossing.from].size*(1-progress)+rooms[crossing.to].size*progress:58*scale;
    let px=gx,py=gy,height=natural,side=1;
    if(seat){
      side=seat.flip?-1:1;
      const [sx,sy]=scenes.project(room,seat.x,seat.y);
      const [ox,oy]=seat.view?.seats[spec.seats.length===1?0:Number(role)-1]||actions.offset(seat.id,role);
      const size=spec.size*sceneSpriteScale(drawingCamera,room,seat.y);
      // Move the pelvis over the cushion as the knees bend. The rig's ground
      // origin changes to the seat at the same time, keeping the head level.
      const targetHeight=spec.rest?size*spec.rest.scale:Math.min(58*.94*size/spec.size,size*.79);
      height+=(targetHeight-height)*shift;
      px+=(sx+ox*size*side-gx)*shift;
      py+=(sy-oy*size-gy)*shift+height*.032*fold;
    }
    const look=wardrobe.resolve(model,role);
    height*=look.avatar%2?.946:1;
    if(!visible(px,py,height*1.1))return false;
    const dated=Date.now();
    const waveAge=who=>{
      const wave=model.waves?.[who];
      return wave?.place===room?(dated-Date.parse(wave.at))/1000:Infinity;
    };
    const age=waveAge(role),received=waveAge(other);
    const together=model.paired && model.positions[other]===room;
    const waving=age>=-.5 && age<3.2;
    const step=crossing?crossing.pose!=='idle':obj.moving;
    const still=!crossing && !step && !seat;
    const changing=!!seat && contact<1;
    const pose=crossing?.pose || (step?'walk':seat?(spec.seatPose||spec.action):waving?'wave':'idle');
    const peerX=together?scenes.project(room,...anchor(other))[0]:px;
    const toward=obj.sharing?(role==='1'?1:-1)*side:Math.sign(peerX-px);
    const {ramp}=actions;
    const heart=!step&&!crossing&&!lie&&waving?(animated?ramp(0,.48,age)*(1-ramp(1.28,1.98,age)):1):0;
    const wave=!step&&!crossing&&!lie&&waving&&animated?ramp(1.72,2.14,age)*(1-ramp(2.84,3.19,age)):0;
    const reply=together&&!step&&!crossing&&!lie&&animated?
      ramp(.48,1.01,received)*(1-ramp(1.63,2.27,received)):0;
    const effect=still&&role===model.role&&actionEffect?.place===room?actionEffect:null;
    const use=effect&&animated?(now-effect.at)/1000:2;
    const reach=ramp(0,.25,use)*(1-ramp(.54,.94,use));
    const targetX=reach?scenes.project(room,...effect.point)[0]-px:0;
    const neutral=role===model.boyRole?.31:-.31;
    const talk=heart||reply;
    let yaw=crossing?.yaw ?? (step?obj.yaw:neutral);
    if(seat)yaw=spec.rest?spec.rest.facing*side*.29:(spec.facing??-.36)*side+seat.angle*Math.PI/180;
    if(!step&&!crossing){
      if(together&&talk)yaw=actions.angle(yaw,toward*.51,talk*(seat?.36:1));
      if(reach)yaw=actions.angle(yaw,(Math.sign(targetX)||1)*.99,reach);
    }
    const turning=facing.turn(role,room,yaw,now,!animated||!!crossing||!!lie);
    yaw=turning.yaw;
    const time=animated?now+Number(role)*2100:0;
    const phase=wave?(age-2.14)*10:animated?(crossing?.phase??obj.phase??0):0;
    let slope=lie?spec.rest.slope*side*lie:0;
    if(lie&&seat.angle){
      const az=(spec.view[0]-90)*Math.PI/180,el=spec.view[1]*Math.PI/180;
      const axis=a=>seat.id==='bed'?Math.atan2(-Math.cos(a)*Math.sin(el),-Math.sin(a)):
        Math.atan2(Math.sin(a)*Math.sin(el),Math.cos(a));
      slope+=(axis(az-side*seat.angle*Math.PI/180)-axis(az))*lie*side;
    }
    const pace=step?obj.pace??1:0;
    const glance=(obj.sharing?.14*sit:0)+.25*Math.max(reply,heart);
    ctx.save();ctx.translate(px,py);
    if(slope)ctx.rotate(slope);
    const shadow=ctx.createRadialGradient(0,0,0,0,0,1);
    shadow.addColorStop(0,'#4024347a');shadow.addColorStop(.62,'#46252a40');shadow.addColorStop(1,'#46252a00');
    ctx.save();ctx.scale(height*(.24+.24*lie),height*(.058+.062*lie));ctx.fillStyle=shadow;
    ctx.fillRect(-1,-1,2,2);ctx.restore();
    const outside=py<395?clamp((963-px)/136,0,1):clamp((530-px)/115,0,1);
    const typing=seat?.id==='workstation'&&model.devices?.[room]?.[seat.key]?.on;
    const shown=window.HomeResidents?.paint(ctx,role,0,0,height,{pose,yaw,phase,lean:.059*pace,now:time,
      typing,quiet:!animated,
      sit,lie,fold,pace,heart,reply,wave,swing:(seat?.rock||0)*shift,gaze:toward*glance,reach,hand:Math.sign(targetX)||1,
      moon:outside*sky.night,warmth:sky.afternoon*.29+sky.sunset*.91+sky.night*(1-outside)*.58});
    ctx.restore();
    if(!shown)return false;
    const topY=py-height*(1-.23*sit-.50*lie);
    const topX=px+(yaw<0?1:-1)*height*.24*lie;
    occupants.set(role,{x:px,y:py,topX,topY,height,room,pose,crossing,point:obj.point,
      seat,contact,changing,waving,age,sit,lie});
    if(!step&&!changing&&!panel&&!travel){
      zone(role===model.role?'wardrobe':'greet',topX-height*.225,topY-8/camera.scale,
           height*.45,Math.max(42/camera.scale,height*(.88-.54*lie)),[obj.x,obj.y]);
      hits[hits.length-1].place=room;
    }
    return animated&&(typing||waving||step||changing||turning.moving||use<.95||(together&&received<2.3));
  }
  function drawGreetings(){
    for(const [role,p] of occupants){
      if(!p.waving)continue;
      const other=occupants.get(role==='1'?'2':'1');
      const paired=other?.room===p.room && model.paired;
      const t=reduced.matches?0:actions.ramp(.43,1.69,p.age);
      const target=paired?other:p;
      const x=p.x+(target.topX-p.x)*t;
      const start=p.y-p.height*(.51-.25*p.sit-.31*p.lie);
      const finish=target.topY-29/camera.scale;
      const y=start+(finish-start)*t-Math.sin(t*Math.PI)*p.height*.66;
      const pulse=1+.12*Math.sin(14*p.age);
      ctx.save();
      ctx.globalAlpha=reduced.matches?1:actions.ramp(0,.27,p.age)*(1-actions.ramp(1.96,2.67,p.age));
      drawHeart(x,y,Math.max(6/camera.scale,Math.min(13/camera.scale,p.height*.091))*pulse);
      ctx.restore();
    }
  }
  function label(text,x,y,sign=false){
    const scale=camera.scale;
    ctx.save();ctx.translate(x,y);ctx.scale(.82/scale,.82/scale);
    rectangleLabel(text,0,0,sign?'#3b583d':'#533543',sign);
    ctx.restore();
  }
  function paintLabels(){
    if(panel || !model)return;
    if(!travel&&(!overview || !overviewWide)){
      let last;
      for(const [role,p] of occupants){
        if(p.room!==currentRoom&& !overview || p.pose==='walk' || p.changing)continue;
        const {topX,topY,pose}=p;
        const screenX=camera.x+topX*camera.scale;
        if(screenX<0||screenX>camera.w)continue;
        const sx=(clamp(screenX,32,camera.w-32)-camera.x)/camera.scale;
        let sy=topY-10/camera.scale;
        if(last&&Math.abs(sx-last[0])*camera.scale<55&&Math.abs(sy-last[1])*camera.scale<21)sy=last[1]-23/camera.scale;
        label(memberName(role)+(pose==='sleep'?' · zZ':''),sx,sy);
        last=[sx,sy];
      }
    }
    if(overview){
      if(overviewWide)for(const [place,room] of Object.entries(rooms)){
        const [px,py]=room.mark,x=px*camera.scale+camera.x,y=py*camera.scale+camera.y;
        if(x>27&&x<camera.w-27&&y>28&&y<camera.h-25)label(places[place].name,px,py,true);
      }
      return;
    }
    for(const [to,name,point] of roomExits(currentRoom)){
      if(travel?.crossing)continue;
      const key=fixtureKey(currentRoom,to);
      const {at:[x,y],hit}=scenes.links[key];
      const [ax,ay]=key==='bedroom-living'?scenes.links[key].labels[to==='bedroom'?0:1]:[x,y+20];
      const top=ay+26/camera.scale;
      zone('exit',...hit,point);
      Object.assign(hits[hits.length-1],{to,stairs:key==='bedroom-living'});
      if(travel)continue;
      const screenX=ax*camera.scale+camera.x,screenY=top*camera.scale+camera.y;
      if(screenX<14||screenX>camera.w-14||screenY<69||screenY>camera.h-75)continue;
      const lx=(clamp(screenX,53,camera.w-53)-camera.x)/camera.scale;
      if([...occupants.values()].some(p=>Math.abs(p.x-lx)*camera.scale<62 && p.topY<top&&p.y+14>top))continue;
      label((key==='bedroom-living'?(to==='bedroom'?'↗ ':'↘ '):'')+name,lx,top,true);
      zone('exit',lx-46/camera.scale,top-18/camera.scale,92/camera.scale,36/camera.scale,point);
      Object.assign(hits[hits.length-1],{to,sign:true});
    }
  }
  function draw(now=performance.now()){
    cancelAnimationFrame(frame);clearTimeout(ambientTimer);
    // The fitting room fully covers the scene. Keep processing shared state
    // but stop the room camera and idle renders until it is uncovered.
    if(panel==='wardrobe')return;
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(!screen||!w||!h||!active||document.hidden)return;
    const ratio=Math.min(2.35,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const mode=houseLight(),image=houseArt[scenes.baseLight(mode)];
    if(!image.naturalWidth||!model)return;
    if(camera && (Math.abs(camera.w-w)>1||Math.abs(camera.h-h)>1) && !pointers.size){
      transition=null;
      panX=panY=0;
      if(!travel)focusResidents(currentRoom);
    }
    const crosses=[];
    for(const role of Object.keys(model.positions)){
      const p=entryFor(role,now);if(p)crosses.push(p);
    }
    const pet=kitten.advance();
    if(pet&&!draft)crosses.push(pet);
    const crossing=crosses.find(x=>x.role===model.role);
    const walking=motion&&!motion.stopping;
    const follow=!overview&&!panel&&!reduced.matches&&!travel?.peek&&(travel||tracking&&walking);
    if(follow){
      const next=followResident(w,h,now,crossing);
      if(transition?.returning){
        const t=clamp((now-transition.start)/transition.duration,0,1);
        camera=cameraBetween(transition.from,next,ease(t),w,h);
        if(t>=1)transition=null;
      }else{transition=null;camera=next;}
    }else{
      if(tracking){
        tracking=null;
        if(!travel?.peek&&!overview&&!panel&&!transition){
          focusResidents(currentRoom);panX=panY=0;
          if(!reduced.matches)transition={from:camera,start:now,duration:490};
        }
      }
      const end=travel?.peek?previewRoom(w,h):cameraTarget(w,h);
      if(transition){
        const t=clamp((now-transition.start)/transition.duration,0,1);
        camera=cameraBetween(transition.from,end,ease(t),w,h);
        if(t>=1)transition=null;
      }else{
        camera=end;
        if(!travel && !overview && !pointers.size && walking){
          const [x]=scenes.project(currentRoom,...sample(model.role,now).point);
          // A quiet zone keeps short walks and repeated floor taps steady.
          const screenX=camera.x+x*end.scale,edge=w*.21;
          const adjustment=clamp(screenX,edge,w-edge)-screenX;
          const dt=clamp(now-(motion.lastFrame??now),0,64);
          motion.lastFrame=now;
          if(Math.abs(adjustment)>1){
            panX+=adjustment*(1-Math.exp(-dt/86));
            camera=cameraTarget(w,h);
          }
        }
      }
    }
    drawingCamera=camera;hits=[];occupants.clear();
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();ctx.translate(camera.x,camera.y);ctx.scale(camera.scale,camera.scale);
    ctx.beginPath();ctx.rect(0,scenes.top,scenes.width,scenes.bottom-scenes.top);ctx.clip();
    ctx.imageSmoothingQuality='high';drawSky(mode,now);
    scenes.sunlight(ctx,mode,sky.morning,sky.afternoon);
    scenes.fixtures(ctx,model,crosses,image);
    let moving=false;
    for(const place of roomOrder){
      const [l,t,r,b]=rooms[place].bounds;
      if(camera.x+(r+110)*camera.scale<0||camera.x+(l-110)*camera.scale>w||
        camera.y+(b+110)*camera.scale<0||camera.y+(t-130)*camera.scale>h)continue;
      moving=drawRoom(place,now)||moving;
    }
    for(const cr of crosses){
      ctx.save();scenes.clipPassage(ctx,cr.gate);
      moving=(cr.pet?kitten.passage(ctx,cr):paintResident({role:cr.role},now,cr))||moving;
      ctx.restore();
    }
    const time=reduced.matches?0:now;
    scenes.light(ctx,mode,time,model.lights,sky.sunset,sky.night,sky.morning,sky.afternoon);
    scenes.motes(ctx,time,mode);
    paintLabels();drawGreetings();drawTravelMarker(now);
    if(panel==='kitten')kitten.drawPreview();
    ctx.restore();
    if(active && !document.hidden){
      if(moving || lightFade || transition || tracking || travel?.walking || crosses.some(p=>!p.still&&p.progress<1))frame=requestAnimationFrame(draw);
      else if(!reduced.matches)ambientTimer=setTimeout(draw,210);
      else if(floorMark||actionEffect||Object.values(model.waves||{}).some(v=>Date.now()-Date.parse(v.at)<3200))
        ambientTimer=setTimeout(()=>{if(!travel)floorMark=null;actionEffect=null;draw();},950);
      else {
        // A stationary scene must still cross clock boundaries with Reduce Motion on.
        const wall=new Date();
        ambientTimer=setTimeout(draw,60015-wall.getSeconds()*1000-wall.getMilliseconds());
      }
    }
  }

  async function fetchAPI(path,body,signal) {
    const homeProtocol='scene=4&wardrobe=separates';
    const route=path==='home'?'home?'+homeProtocol:path.startsWith('home?')?path+'&'+homeProtocol:path;
    const response=await fetch('/heart-note/api/'+route,{
      method:body?'POST':'GET',headers:{...(credential==='native-session'?{}:{Authorization:'Bearer '+credential}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',signal
    });
    const result=await response.json();
    if(Number.isFinite(result.serverTime))clockDelta=result.serverTime-Date.now();
    if(!response.ok){
      const error=new Error(result.error || 'network');
      error.status=response.status;
      error.current=result.current;
      throw error;
    }
    return result;
  }
  async function thumbnail(id,maxSize=380) {
    const result=await fetch('/heart-note/api/vault/photos/'+encodeURIComponent(id),{
      headers:credential==='native-session'?{}:{Authorization:'Bearer '+credential},credentials:'omit',cache:'no-store'
    });
    if(!result.ok){
      const error=new Error('photo');
      error.status=result.status;
      throw error;
    }
    const url=URL.createObjectURL(await result.blob());
    try {
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});
      const out=document.createElement('canvas'), factor=Math.min(1,maxSize/Math.max(img.width,img.height));
      out.width=Math.max(1,Math.round(img.width*factor));out.height=Math.max(1,Math.round(img.height*factor));
      out.getContext('2d').drawImage(img,0,0,out.width,out.height);
      return out;
    } finally {URL.revokeObjectURL(url);}
  }
  function photoError(error) {
    if(!navigator.onLine || error instanceof TypeError)return '网络已断开，连接后可以重试。';
    if(error.status===401 || error.status===403)return '当前账号没有读取这张相片的权限。';
    if(error.status===404)return '找不到这张相片，可能已被移除。';
    if(error.status===503)return '相册存储暂时不可用。';
    return '暂时读不到相片，请重试。';
  }
  function syncFramePhotos() {
    const visible=new Set(Object.keys(frameSpots).map(place=>framePhoto(place)).filter(Boolean));
    for(const id of framePhotos.keys())if(!visible.has(id))framePhotos.delete(id);
    for(const id of visible){
      if(framePhotos.has(id))continue;
      const entry={bitmap:null};
      framePhotos.set(id,entry);
      void thumbnail(id,760).then(bitmap=>{
        if(framePhotos.get(id)!==entry)return;
        entry.bitmap=bitmap;
        if(panel==='frame' && framePhoto(currentRoom)===id)render();
        draw();
      }).catch(error=>{
        if(framePhotos.get(id)!==entry)return;
        entry.error=photoError(error);
        if(panel==='frame' && framePhoto(currentRoom)===id)render();
        draw();
      });
    }
  }
  let residentSignature='',residentTicket=0,modelError='',readyModels=false;
  function prepareResidents(){
    if(!model||!active)return;
    const roles=model.paired?['1','2']:[model.role];
    const looks=roles.map(role=>wardrobe.resolve(model,role));
    const signature=JSON.stringify([roles,looks]);
    if(residentSignature===signature)return;
    const ticket=++residentTicket;
    residentSignature=signature;modelError='';
    wardrobe.load().then(async residents=>{
      if(ticket!==residentTicket)return;
      await Promise.all(roles.map((role,i)=>residents.ensure(role,looks[i])));
      if(ticket===residentTicket)residents.prepareKitten().then(()=>{if(ticket===residentTicket)draw();})
        .catch(()=>{if(ticket===residentTicket){notice='小猫还没到家，点「小奶猫」重试。';render();}});
      if(ticket!==residentTicket)return;
      readyModels=true;draw();openingState();
    }).catch(err=>{
      if(ticket!==residentTicket)return;
      console.warn('3D home:',err.message);
      modelError=/WebGL|context/i.test(err.message)?'请在支持 WebGL 2 的设备上打开小家':'人物模型未能载入，请点下方重试';
      readyModels=false;openingState();
    });
  }
  window.addEventListener('home-prop-ready',()=>{if(active){
    if(panel==='fire'||(panel==='computer'&&!entryDevice()?.on)){delete drawer.dataset.device;render();}
    draw();
  }});
  window.addEventListener('home-renderer-lost',()=>{
    readyModels=false;modelError='3D 画面中断，正在恢复…';openingState();
  });
  window.addEventListener('home-renderer-restored',()=>{
    residentSignature='';prepareResidents();
  });

  function view(next) {
    if(model && next.revision<model.revision) return;
    const now=performance.now();
    const arriving=!model;
    const visitor=!arriving && !travel && !motion && !panel && !pointers.size &&
      !overview && zoom===1 && model.positions[peer()]!==currentRoom && next.positions[peer()]===currentRoom;
    if(arriving) currentRoom=next.positions[next.role];
    else for(const role of Object.keys(next.positions)) {
      const room=next.positions[role], oldRoom=model.positions[role];
      const previous=model.actors?.[role]?.passage;
      if(next.actors?.[role]?.passage){
        otherTransfers.delete(role);
        if(role!==motion?.role)delete trails[role];
        continue;
      }
      if(room!==oldRoom || previous){
        const from=previous?previous.gate.split('-').find(r=>r!==room):oldRoom;
        if(role!==model.role&&!reduced.matches&&passages[from]?.[room]){
          const course=scenes.course(from,room,previous?passages[from][room]:anchor(role,model),anchor(role,next),previous);
          otherTransfers.set(role,{from,to:room,course,start:now,duration:crossingTime(course),landing:anchor(role,next)});
        }
        delete trails[role];continue;
      }
      if((role===motion?.role && room===motion.room) || (role===travel?.role && room===travel.walking))continue;
      const dest=anchor(role,next), old=anchor(role,model);
      const change=model.actors?.[role]?.seat!==next.actors?.[role]?.seat ||
        model.actors?.[role]?.pose!==next.actors?.[role]?.pose;
      if(dest[0]===old[0] && dest[1]===old[1] && !change)continue;
      // On a peer's screen the last steps off the landing can arrive while
      // the staircase or door is still animating. Do not consume those steps
      // behind the wall, or the resident would jump to the center at the end.
      const transfer=otherTransfers.get(role);
      const after=transfer&&transfer.start+transfer.duration;
      const queued=after>now&&transfer.to===room;
      const start=queued?{point:transfer.landing,face:1}:sample(role,now);
      trails[role]=makeTrail(nav.route(start.point,dest,pieces(room,next,false)),queued?after:now,start.face,room,role);
    }
    const removedFromFrame=panel==='frame' && !!framePhoto(currentRoom) &&
      !(next.frames?next.frames[currentRoom]:next.frame);
    const switched=panel==='wardrobe'&&model&&wardrobe.sideFor(model)!==wardrobe.sideFor(next);
    model=next;stereo.sync(next);kitten.sync(next);
    if(swingFocus&&(!model.actors?.[model.role]?.seat||model.positions[model.role]!==swingFocus)){
      swingFocus=null;
      if(editingCamera)editingCamera={zoom:1,panX:0,panY:0};
      else if(!travel&&!overview){
        zoom=1;panX=panY=0;focusResidents(currentRoom);animateCamera();
      }
    }
    if(switched){
      // The first native login can resolve an unknown role during a web fitting.
      wardrobeBase=savedOutfit();wardrobeDraft=savedOutfit();wardrobeTab='top';
      comparing=false;duo=false;fitView=initialFit();
      fittingHistory=[];fittingMessage='已切换到'+memberName(model.role)+'的衣橱';
    }
    if(arriving){overview=false;overviewWide=false;focusResidents(currentRoom);camera=null;transition=null;}
    if(visitor){focusResidents(currentRoom);panX=panY=0;animateCamera();}
    prepareResidents();
    syncFramePhotos();
    render();draw();
    if(removedFromFrame && !galleryBusy)void loadGallery();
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
        if(nativePlatform && !next.identityKnown) {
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
  const errors={house_geometry_angle:'超出了这件家具的旋转范围。',house_geometry_room:'这个房间不适合摆这件家具。',
    house_device_changed:'这件家具的状态刚刚变了，请再看一下。',house_geometry_route:'家具挡住了必经路线，请给站位或出入口留一条路。',
    house_geometry_overlap:'家具脚印重叠，请挪开一点。',house_geometry_door:'这里是出入口，请挪开一点。',
    house_geometry_edge:'家具超出了地板边缘。',house_layout_changed:'对方刚刚保存了布置，你的草稿还在。',
    house_rug_changed:'对方刚换了地毯，已取回新款式，请重新选择。',
    house_seat_taken:'这把单人椅已经有人坐啦。',
    house_seat_changed:'座位的布置有了变化，请重新点选。',
    house_invitation_changed:'邀请已过期或已更新。',
    house_cell_occupied:'这一格已经有家具了。',house_photo_missing:'这张照片已经从相册移除。',
    house_kitchen_busy:'厨房状态已更新，请再看看。',house_flowers_wait:'花束状态已有变化，请查看床头的最新状态。',
    house_passage_required:'当前房间有变化，再点一次想去的房间。'};
  async function update(action) {
    if(!active || !model || writing) return false;
    const stamp=generation, controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    writing=true;
    controls.disabled=action.action!=='walk';
    try {
      // A room change must follow any destination already being sent for the old room.
      if(motionFlight)await motionFlight.request.catch(()=>{});
      if(stamp!==generation)return false;
      const next=await fetchAPI('home',action,controller.signal);
      if(stamp!==generation)return false;
      notice='';view(next);return true;
    } catch(error) {
      if(stamp===generation && (error.current||error.message==='house_device_changed')){
        // Re-read the complete snapshot before rendering the winning revision.
        try{
          const next=await fetchAPI('home',null,controller.signal);
          if(stamp===generation)view(next);
        }catch{}
      }
      if(stamp===generation && action.action==='arrange' && error.message==='house_layout_changed' && draft){
        try {
          const latest=await fetchAPI('home',null,controller.signal);
          if(stamp===generation){view(latest);mergeLayout();}
        }catch{}
      }
      if(stamp===generation){
        if(error.message==='house_rug_changed'&&draft){
          const rug=roomRug(currentRoom);draft.rug={style:rug,previous:rug};
          for(const step of draft.history)step.rug=rug;
          layoutPage('rugs');
        }
        if(error.message!=='house_layout_changed' || !notice)notice=errors[error.message] || '没能同步，可以再试一次。';
        render();draw();
      }
      return false;
    } finally {clearTimeout(timeout);if(stamp===generation){writing=false;controls.disabled=false;prop('find').disabled=false;sendMotion();}}
  }
  let editingCamera=null;
  let fittingHistory=[],duo=false,fittingMessage='',wardrobeBase=null, pendingLeave=null, closeEditorAfterChoice=false;
  const localDrafts=new Map();
  function draftKey(kind) {
    return model?.draftScope ? 'heart-home-draft.v1.'+model.draftScope+'.'+
      (kind==='decorate'?'layout.'+currentRoom:kind) : null;
  }
  function readDraft(kind) {
    const key=draftKey(kind);
    try {return JSON.parse(localDrafts.get(key)||localStorage.getItem(key)||'null');}
    catch {return null;}
  }
  function dirtyEditor() {
    if(panel==='decorate' && draft) return draft.rug.style!==draft.rug.previous || Object.keys(draft.conflicts).length>0 ||
      Object.keys({...draft.base,...draft.items}).some(key=>!sameItem(draft.base[key],draft.items[key]));
    return panel==='wardrobe' && wardrobeDraft && !wardrobe.equal(wardrobeDraft,wardrobeBase);
  }
  function recordDraft(remove=false) {
    if(closeEditorAfterChoice || !['wardrobe','decorate'].includes(panel) || !model || drag)return;
    const key=draftKey(panel);
    if(!key)return;
    if(remove || !dirtyEditor()){
      localDrafts.delete(key);
      try {localStorage.removeItem(key);} catch {}
      return;
    }
    const data=JSON.stringify(panel==='decorate'?{draft,selected,slot}:{wardrobeDraft,wardrobeBase,wardrobeTab,closet:wardrobe.sideFor(model)});
    if(localDrafts.get(key)===data)return;
    localDrafts.set(key,data);
    try {localStorage.setItem(key,data);} catch {}
  }
  function leaveChoice() {
    if(!dirtyEditor())return Promise.resolve(true);
    if(pendingLeave)return Promise.resolve(false);
    return new Promise(resolve=>{
      const overlay=el('div',undefined,'house-exit-dialog');
      const card=el('div');
      card.setAttribute('role','alertdialog');card.setAttribute('aria-modal','true');
      card.setAttribute('aria-label','未保存的修改');
      card.append(el('strong',panel==='decorate'?'布置还没有保存':'试穿还没有保存'));
      card.append(el('p','保留后，下次打开可以接着编辑。'));
      const finish=choice=>{
        if(choice!=='continue'){recordDraft(choice==='discard');closeEditorAfterChoice=true;}
        overlay.remove();pendingLeave=null;resolve(choice!=='continue');
      };
      pendingLeave=()=>finish('continue');
      for(const [choice,label] of [['continue','继续编辑'],['keep','保留草稿'],['discard','放弃修改']]){
        const btn=el('button',label);btn.type='button';
        btn.addEventListener('click',event=>{event.stopPropagation();finish(choice);});
        card.append(btn);
      }
      overlay.addEventListener('keydown',event=>{
        if(event.key==='Escape'){event.stopPropagation();finish('continue');}
        if(event.key==='Tab'){
          const buttons=[...card.querySelectorAll('button')];
          event.preventDefault();buttons[(buttons.indexOf(document.activeElement)+(event.shiftKey?2:1))%3].focus();
        }
      });
      overlay.append(card);house.append(overlay);card.querySelector('button').focus();
    });
  }
  window.heartHomeMayLeave=leaveChoice;
  window.heartHomeDirty=()=>!!dirtyEditor();
  window.heartHomeKeepDraft=keep=>{recordDraft(!keep);closeEditorAfterChoice=true;};
  window.addEventListener('pagehide',()=>{stereo.stop();recordDraft();});
  function closePanel() {
    desktop.close();kitten.close();bakery.close();delete drawer.dataset.kitten;
    if(panel==='wardrobe'){
      ++previewTicket;clearTimeout(previewTick);cancelAnimationFrame(previewFrame);previewFrame=0;
      previewObserver?.disconnect();
      comparing=false;previewReady=false;window.HomeResidents?.drop('closet');window.HomeResidents?.drop('together');window.HomeResidents?.drop('saved-mini');
    }
    if(panel==='portrait'){portraitSession?.dispose();portraitSession=null;}
    pendingLeave?.();closeEditorAfterChoice=false;++galleryTicket;
    if(activityFocus){
      activityFocus=null;
      transition=camera&&!reduced.matches?{from:camera,start:performance.now(),duration:320}:null;
    }
    if(editingCamera){({zoom,panX,panY}=editingCamera);editingCamera=null;}
    delete drawer.dataset.layout;delete drawer.dataset.layoutMode;delete drawer.dataset.device;
    panel='';draft=null;turningPiece=null;wardrobeDraft=null;drag=null;
    gallery=[];galleryNext=null;galleryError='';galleryBusy=false;galleryChoosing=false;
    drawer.replaceChildren();delete drawer.dataset.gallery;delete drawer.dataset.wardrobe;drawer.hidden=true;
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function crossingTime(course){
    if(reduced.matches)return 1;
    if(course.hinged)return Math.max(690,1910*course.remaining,course.length*7.25);
    return Math.max(140,course.stairs?3500*course.remaining:Math.max(1560*course.remaining,course.length*6.6));
  }
  function showRoom(place){
    currentRoom=place;overview=false;
    focusResidents(place);
    swingFocus=null;zoom=1;panX=panY=0;render();
    const seat=pieces(place).find(p=>p.key===model.actors?.[model.role]?.seat&&p.id==='swing');
    if(travel)draw();
    else if(seat&&!panel)revealOccupiedSeat(place,seat);
    else animateCamera();
  }
  // Keep a single write in flight. A superseded leg may finish its own POST
  // but cannot start a new one, move the camera or trigger an interaction.
  async function saveStep(trip,place,x,y){
    while(stepWrite)await stepWrite;
    if(travel!==trip)return false;
    if(trip.crossing)trip.crossing.side=place;
    const request=stepWrite=update({action:'walk',place,x,y,pose:'idle'});
    try{return await request;}
    finally{if(stepWrite===request)stepWrite=null;}
  }
  function crossingClock(cr,now){
    return clamp((cr.offset||0)+(cr.reverse?-1:1)*(now-cr.start)/cr.duration,0,1);
  }
  async function travelWalk(trip,place,path,face){
    const now=performance.now(),trail=makeTrail(path,now,face,place);
    trip.walking=place;
    trails[trip.role]=trail;
    draw(now);
    const [saved]=await Promise.all([
      saveStep(trip,place,path.x,path.y),
      wait(Math.max(0,trail.end-now))
    ]);
    trip.walking=null;
    return travel===trip && saved && model.positions[trip.role]===place;
  }
  async function travelLeg(trip,from,to,continueWalking,paused=null){
    const exit=passages[from][to],entry=passages[to][from];
    if(!exit||!entry)return false;
    const start=sample(trip.role,performance.now());
    const outward=paused?null:nav.route(start.point,exit,pieces(from),{point:exit,reach:.62});
    const spawn=nav.route(entry,entry,pieces(to),{point:entry,reach:.62});
    if(outward&&!outward.reached||!spawn.reached){
      notice='出入口被家具挡住了，挪开后就能过去。';return false;
    }
    if(outward&&!await travelWalk(trip,from,outward,start.face))return false;
    const threshold=outward||nav.route(exit,exit,pieces(from),{point:exit,reach:.62});
    const stand=[nav.center(threshold.x),nav.center(threshold.y)];
    const landing=[nav.center(spawn.x),nav.center(spawn.y)];
    const course=scenes.course(from,to,stand,landing);
    return crossTo(trip,{course,from,to,duration:crossingTime(course),landing,stand,
      side:model.positions[trip.role]},to,paused?course.clockAt(paused):0,continueWalking);
  }
  async function crossTo(trip,previous,to,offset,continueWalking){
    const reverse=to===previous.from;
    const landing=reverse?previous.stand:previous.landing;
    const cr={...previous,offset,reverse,start:performance.now()};
    trip.crossing=cr;
    draw();
    // Retrace the exact same hinge or tread when turning around, even
    // between two saved markers. Keep both approaches part of that path.
    const remaining=cr.duration*(reverse?offset:1-offset);
    await wait(remaining*.48);
    if(travel!==trip)return false;
    const ok=await saveStep(trip,to,nav.grid(landing[0]),nav.grid(landing[1]));
    if(travel!==trip)return false;
    if(!ok||model.positions[trip.role]!==to){trip.crossing=null;animateCamera();return false;}
    await wait(Math.max(0,cr.start+remaining-performance.now()));
    if(travel!==trip)return false;
    trip.crossing=null;delete trails[trip.role];showRoom(to);
    if(continueWalking||trip.aim)return true;
    const approach=nav.route(landing,roomLanding,pieces(to));
    floorMark.point=[nav.center(approach.x),nav.center(approach.y)];
    if(approach.x===nav.grid(landing[0])&&approach.y===nav.grid(landing[1])){draw();return true;}
    return travelWalk(trip,to,approach,landing[0]<2?1:-1);
  }

  function setTripAim(trip,aim){
    trip.aim=aim;
    const room=trip.destination,items=pieces(room),hit=aim?.hit;
    const piece=hit?.slot&&items.find(p=>p.key===hit.slot);
    const goal=piece?actions.approach(piece,model.role):hit?.point||aim?.floor||roomLanding;
    floorMark={room,point:nav.landing(goal,items),hit,at:performance.now(),end:Infinity};
    if(trip.peek){
      trip.peek=false;
      transition=camera&&!reduced.matches?{from:camera,start:performance.now(),duration:320,returning:true}:null;
    }
  }
  async function visit(place,landOnly=false,aim=null) {
    if(!model || busyWithAction() || !places[place])return;
    if(dirtyEditor() && !await leaveChoice())return;
    const role=model.role, from=model.positions[role];
    ++intent;closePanel();notice='';
    // A new point within the same destination only changes the final leg.
    // Keep the live crossing (including its write, gait and hinge) intact.
    if(aim&&travel?.destination===place&&(travel.crossing||place!==currentRoom)){
      setTripAim(travel,aim);render();draw();return;
    }
    floorMark=null;
    const crossing=travel?.crossing,paused=!crossing&&standingFor(role);
    if(from===place && !overview && !paused && !crossing){
      if(travel || motion&&!motion.stopping){
        travel=null;render();
        if(!landOnly)walk(roomLanding);
      }else showRoom(place);
      if(aim)finishTap(aim);
      return true;
    }
    motion=null;clearTimeout(arrivalTimer);
    const trip={role,destination:place,peek:false};
    travel=trip;
    setTripAim(trip,aim);
    render();draw();
    try {
      if(travel!==trip)return;
      if(overview)showRoom(from);
      let fromIndex=roomOrder.indexOf(from);
      const endIndex=roomOrder.indexOf(place);
      if(paused||crossing){
        const endpoints=crossing?[crossing.from,crossing.to]:paused.gate.split('-');
        const [left,right]=endpoints.sort((a,b)=>roomOrder.indexOf(a)-roomOrder.indexOf(b));
        const side=endIndex<=roomOrder.indexOf(left)?left:right;
        const opposite=side===left?right:left;
        const through=landOnly||place!==side;
        const crossed=crossing?
          await crossTo(trip,crossing,side,crossingClock(crossing,performance.now()),through):
          await travelLeg(trip,opposite,side,through,paused.stop);
        if(!crossed)return false;
        fromIndex=roomOrder.indexOf(side);
      }
      const step=Math.sign(endIndex-fromIndex);
      for(let index=fromIndex;travel===trip && index!==endIndex;index+=step){
        const next=index+step;
        if(!await travelLeg(trip,roomOrder[index],roomOrder[next],landOnly||next!==endIndex))return;
      }
      trip.arrived=travel===trip&&model.positions[role]===place;
      return trip.arrived&&!trip.aim;
    } finally {
      if(travel===trip){
        travel=null;
        if(floorMark)floorMark.end=performance.now();
        const confirmed=model.positions[role];
        const resting=anchor(role);
        const visible=sample(role,performance.now()).point;
        if(resting.some((value,i)=>Math.abs(value-visible[i])>.001)){
          trails[role]=makeTrail(nav.route(visible,resting,pieces(confirmed)),performance.now(),1,confirmed);
        }
        if(!overview && currentRoom!==confirmed)showRoom(confirmed);
        // Reduced motion skips the tracking loop and its final recenter.
        // The last walk can end hundreds of pixels from the doorway.
        if(reduced.matches&&!overview&&trip.arrived){
          focusResidents(confirmed);panX=panY=0;
        }
        render();
        if(trip.arrived&&trip.aim&&active&&!panel&&currentRoom===place)finishTap(trip.aim);
        else draw();
      }
    }
  }
  function pieceTarget(place,piece){return actions.target(place,piece);}
  function roomAction(kind) {
    // Room controls are usable as soon as the server confirms arrival, including during the camera fade.
    const matches=pieces(currentRoom).map(piece=>pieceTarget(currentRoom,piece)).filter(target=>target.id===kind);
    const preferred={cook:'range',light:'lamp',water:'flowershelf'};
    return matches.find(target=>target.asset===preferred[kind]) || matches[matches.length-1] ||
      (kind==='light' && !['balcony','terrace'].includes(currentRoom)?{id:'light',place:currentRoom,point:[.78,.58]}:null);
  }
  function revealOccupiedSeat(place,piece) {
    const rect=canvas.getBoundingClientRect();
    if(!rect.width || !rect.height || panel || pointers.size)return;
    if(zoom===1){focusResidents(place);panX=panY=0;}
    let scene=cameraTarget(rect.width,rect.height);
    const [x,y]=scenes.project(place,piece.x,piece.y);
    // On short screens, the room bar marks the usable lower edge.
    const controlsTop=controls.getBoundingClientRect().top-rect.top;
    const bottom=Math.min(rect.height-4,(controlsTop>rect.height*.35?
      controlsTop:roomBar.getBoundingClientRect().top-rect.top)-8);
    const topEdge=Math.max(0,heading.getBoundingClientRect().bottom-rect.top)+8;
    const size=pieceSize(piece.id)*sceneSpriteScale(scene,place,piece.y);
    // Keep the crossbar, both seats and both residents in frame. A manual
    // pinch takes over until the next ride. Never enlarge a user's own zoom.
    if(piece.id==='swing'&&zoom===1){
      const available=Math.max(1,bottom-topEdge);
      const target=Math.min(rect.width*.87,available*.94,480);
      zoom=clamp(target/(size*scene.scale),1,2.15);
      scene=cameraTarget(rect.width,rect.height);
      panX+=rect.width*.475-(scene.x+x*scene.scale);
      panY+=topEdge+available*.5-(scene.y+(y-size*.48)*scene.scale);
      swingFocus=place;
      scene=cameraTarget(rect.width,rect.height);
    }
    const width=size*scene.scale;
    const edge=Math.min(rect.width/2,width/2+12);
    const footX=scene.x+x*scene.scale, footY=scene.y+y*scene.scale;
    // The walk ends at an approach point. The seat sprite can be a full tile
    // beyond that point, especially with a tall screen or a zoomed camera.
    panX+=clamp(footX,edge,rect.width-edge)-footX;
    const top=Math.min(bottom,topEdge+width);
    panY+=clamp(footY,top,bottom)-footY;
    animateCamera();
  }
  function finishMotion(plan) {
    if(motion!==plan || !plan.saved)return;
    const remaining=plan.end-performance.now();
    clearTimeout(arrivalTimer);
    if(remaining>1){
      arrivalTimer=setTimeout(()=>finishMotion(plan),Math.ceil(remaining)+2);return;
    }
    motion=null;
    showStop();
    if(plan.stopping){delete trails[plan.role];render();draw();return;}
    if(model.positions[plan.role]!==plan.room){delete trails[plan.role];draw();return;}
    const actual=anchor(plan.role);
    if(actual[0]!==plan.point[0] || actual[1]!==plan.point[1]){
      trails[plan.role]=makeTrail(nav.route(plan.point,actual,pieces(plan.room)),performance.now());
      draw();return;
    }
    if(plan.ticket===intent && active && !overview && currentRoom===plan.room) {
      const placed=plan.hit?.slot && pieces(plan.room).find(piece=>piece.key===plan.hit.slot);
      if(plan.hit?.slot && (!placed || placed.id!==plan.hit.asset || placed.x!==plan.hit.point[0] || placed.y!==plan.hit.point[1])) {
        notice='家具挪了位置，再点一下。';
        render();
      } else if(placed && plan.action.seat===placed.key){
        revealOccupiedSeat(plan.room,placed);
        if(plan.then)plan.then();
      } else if(plan.then)plan.then();
    }
    draw();
  }
  function sendMotion() {
    if(!active || !motion || motion.sent || motionFlight || writing)return;
    const plan=motion, stamp=generation, controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),8500);
    const request=fetchAPI('home',plan.action,controller.signal);
    const flight={request,controller};motionFlight=flight;plan.sent=true;
    void request.then(next=>{
      if(stamp!==generation)return;
      if(motion===plan)plan.saved=true;
      view(next);
    }).catch(error=>{
      if(stamp!==generation || motion!==plan)return;
      const now=performance.now(), start=sample(plan.role,now);
      motion=null;clearTimeout(arrivalTimer);
      if(plan.stopping){
        delete trails[plan.role];
        if(currentRoom!==model.positions[plan.role])showRoom(model.positions[plan.role]);
      }else trails[plan.role]=makeTrail(nav.route(start.point,anchor(plan.role),pieces(plan.room)),now,start.face);
      if(error.message==='house_seat_taken'){
        seatOffer={room:plan.room,seat:plan.action.seat};
      }
      if(plan.ticket===intent) {
        floorMark={room:plan.room,point:plan.point,at:now,end:now,blocked:true};
        notice=errors[error.message] || '移动还没同步，再点一下。';
        render();draw();
      }
    }).finally(()=>{
      clearTimeout(timeout);
      if(motionFlight!==flight)return;
      motionFlight=null;
      finishMotion(plan);
      sendMotion();
    });
  }
  function canStop(){
    return !panel && !reduced.matches && !!(travel || motion&&!motion.stopping);
  }
  function showStop(){
    stopButton.hidden=!canStop();
  }
  function stopWalking(){
    if(!active || !model || !canStop())return;
    const role=model.role,now=performance.now(),trip=travel;
    const cr=trip?.crossing;
    const shown=occupants.get(role);
    // A crossing may already have been published. Queue the stop behind that
    // write, without allowing the old trip's timers to walk the rest of the way.
    const room=cr?.side||model.positions[role];
    const pos=cr?(room===cr.to?cr.landing:cr.stand):shown?.point||sample(role,now).point;
    const point=nav.landing(pos,pieces(room));
    const action={action:'walk',place:room,x:nav.grid(point[0]),y:nav.grid(point[1]),pose:'idle'};
    if(cr){
      const crossing=shown?.crossing||entryFor(role,now);
      if(!cr.course.hinged||crossing.open>.14)action.passage=crossing.stop;
    }
    travel=null;floorMark=null;seatOffer=null;notice='';
    clearTimeout(arrivalTimer);
    const ticket=++intent;
    motion={ticket,room,role,point,action,end:now,saved:false,sent:false,stopping:true};
    trails[role]=actions.trail({points:[point]},room,now,1,true);
    currentRoom=room;
    if(action.passage){
      const hold=standingFor(role);
      roomFocusX=viewerX=hold.x;feetY=hold.y;focusSpan=0;
      panX=panY=0;
      transition=camera?{from:camera,start:now,duration:180}:null;
    }
    render();draw(now);sendMotion();
  }
  function walk(dest,pose='idle',then=null,hit=null) {
    if(busyWithAction() || !model || model.positions[model.role]!==currentRoom)return;
    if(standingFor(model.role)){
      const room=currentRoom;
      void visit(room,true).then(ok=>{
        if(ok && active && currentRoom===room && !travel && !standingFor(model.role))walk(dest,pose,then,hit);
      });
      return;
    }
    const room=currentRoom, role=model.role, now=performance.now();
    seatOffer=null;
    const start=sample(role,now), obstacles=pieces(room);
    const approach=hit?{point:hit.point,reach:hit.slot?1.03:hit.id==='exit'?.62:.78}:null;
    const path=nav.route(start.point,dest,obstacles,approach), point=[nav.center(path.x),nav.center(path.y)];
    if(approach && !path.reached) {
      ++intent;
      floorMark={room,point:hit.point,at:now,end:now,blocked:true};
      notice='走不到这里，试试挪开挡路的家具。';
      render();draw();return;
    }
    const ticket=++intent;
    const trail=makeTrail(path,now,start.face);
    const action={action:'walk',place:room,x:path.x,y:path.y,pose};
    if(pose==='sit' || pose==='sleep'){
      action.seat=hit.slot;action.version=model.layoutVersions?.[room]||0;
    }
    clearTimeout(arrivalTimer);
    const plan={ticket,room,role,point,action,hit,then,end:trail.end,saved:false,sent:false};
    motion=plan;trails[role]=trail;showStop();
    floorMark={room,point,at:now,end:trail.end,blocked:!path.reached,hit};
    if(notice){notice='';render();}
    draw();
    arrivalTimer=setTimeout(()=>finishMotion(plan),Math.ceil(trail.end-now)+2);
    sendMotion();
  }
  function interact(hit) {
    const id=hit.id;
    let [x,y]=hit.point;
    if(hit.slot || id==='water') {
      const piece=hit.slot && pieces(currentRoom).find(p=>p.key===hit.slot);
      [x,y]=piece?actions.approach(piece,model.role):[x+.35,y+.56];
    }
    if(id==='approach'){walk([x,y],'idle',null,hit);return;}
    if(id==='kitten'){
      deviceTarget=null;
      if(motion||hit.approachCat){
        walk([clamp(x+(x>2?-.47:.47),0,4),clamp(y+.24,0,4)],'idle',()=>openPanel('kitten'));
      }else openPanel('kitten');
      return;
    }
    if(id==='nest'){walk([x,y],'idle',()=>{deviceTarget=hit;openPanel('kitten');},hit);return;}
    if(id==='wardrobe'){
      if(hit.slot)walk([x,y],'idle',()=>openPanel('wardrobe'),hit);
      else openPanel('wardrobe');
      return;
    }
    if(id==='greet'){void clickControl({command:'wave'});return;}
    if(id==='exit'){void visit(hit.to);return;}
    if(id==='computer'){
      const actor=model.actors?.[model.role];
      if(!motion&&actor?.seat===hit.slot){openDevice(hit);return;}
      walk([x,y],'sit',()=>openDevice(hit),hit);return;
    }
    if(id==='sit'||id==='sleep'){
      const role=model.role,version=model.layoutVersions?.[currentRoom] || 0;
      if(motion?.room===currentRoom && motion.role===role && motion.action.pose===id &&
          motion.action.seat===hit.slot && motion.action.version===version){
        motion.ticket=intent;return;
      }
      if(!motion && model.actors?.[role]?.pose===id && model.actors[role].seat===hit.slot){
        notice=id==='sleep'?'已经躺好了。':'已经坐好了。';render();return;
      }
      walk([x,y],id,null,hit);return;
    }
    walk([x,y],'idle',()=>useFurniture(id,hit),hit);
  }
  function useFurniture(id,hit) {
    const place=currentRoom;
    const effect=()=>{
      if(hit){actionEffect={id,place,point:hit.point,at:performance.now()};draw();}
    };
    if(id==='cook'){
      kitchenMode=hit?.asset==='range'?'bake':'dinner';
      ovenKey=kitchenMode==='bake'?hit.slot:'';
      effect();openPanel('cook');return;
    }
    if(id==='light')void update({action:'light',place,on:!model.lights[place]}).then(ok=>{if(ok)effect();});
    else if(id==='water') {
      if(model.wateredToday){notice='今天已经浇过水了。';render();return;}
      void update({action:'water'}).then(ok=>{if(ok)effect();});
    } else {
      effect();if(id in deviceNames)openDevice(hit);else openPanel(id==='gift'?'flowers':id);
    }
  }
  let deviceTarget=null;
  const stereo=window.HeartRecords.create({
    async read(track,signal){
      const result=await fetch('/heart-note/api/home/records/'+track,{
        headers:credential==='native-session'?{}:{Authorization:'Bearer '+credential},
        signal,credentials:'omit',cache:'no-store'
      });
      if(!result.ok)throw Object.assign(Error('record'),{status:result.status});
      if(track==='playback')return result.json();
      if(!result.headers.get('Content-Type')?.startsWith('audio/mpeg'))throw Error('record');
      return result.arrayBuffer();
    },
    time:sharedTime,el,addButton,command,refresh:()=>{if(active&&panel==='record')render();},
    report:text=>{notice=text;render();},
  });
  const deviceNames={record:'海棠唱片机',computer:'燕尾电脑桌',sky:'小家观星镜',fire:'栗子暖炉'};
  function entryDevice(hit=deviceTarget){
    if(!hit||hit.place!==currentRoom&&hit.asset!=='gramophone')return null;
    const piece=pieces(hit.place,model,false).find(p=>p.key===hit.slot&&p.id===hit.asset);
    if(!piece)return null;
    const data=model.devices?.[hit.place]?.[hit.slot];
    return data?.item===hit.asset?data:{on:false,serial:0,track:0,cursor:0,item:hit.asset};
  }
  function openDevice(hit){
    if(!entryDevice(hit)){notice='家具位置变了，请重新点选。';render();return;}
    if(hit.id==='record')stereo.ready();
    deviceTarget=hit;delete drawer.dataset.device;
    openPanel(hit.id);
  }
  function devicePanel(){
    const d=entryDevice(),place=deviceTarget?.place??currentRoom,key=deviceTarget?.slot;
    const signature=JSON.stringify([place,key,panel,model.layoutVersions?.[place],d,panel==='record'&&stereo.status()]);
    if(drawer.dataset.device===signature)return;
    drawer.dataset.device=signature;
    drawer.replaceChildren(panelHeading(deviceNames[panel]));
    if(!d){desktop.close();drawer.append(el('p','这件家具已被收起。'));return;}
    const block=el('div',undefined,'house-device '+panel);
    if(panel==='computer'){
      if(model.actors?.[model.role]?.seat!==key){
        desktop.close();drawer.append(el('p','椅子挪过了，请重新坐下。'));return;
      }
      desktop.render(block,d);
    }else if(panel==='record'){
      stereo.render(block,d,place,key);
    }else if(panel==='sky'){
      window.HeartSky.render(block,{el,addButton,command,paired:model.paired});
    }else{
      const item=el('div',undefined,'device-model');
      const id=deviceTarget.asset;
      const icon=el('span',undefined,'house-thumb furniture');
      const tile=catalog[id].tile;
      icon.style.backgroundSize='400% '+100*atlasRows+'%';
      icon.style.backgroundPosition=tile%4*100/3+'% '+Math.floor(tile/4)*100/(atlasRows-1)+'%';
      item.append(icon);
      const info=el('div',undefined,'device-info');
      if(panel==='fire'){
        const owner=d.by?memberName(d.by):'';
        info.append(el('strong',d.on?'炉火正暖':'炉火已熄'));
        info.append(el('p',owner?owner+(d.on?'点燃了炉火':'熄灭了炉火'):'天冷了，一起烤会儿火吧。'));
        const power=command(info,d.on?'熄火':'点火','power',d.on);
        power.classList.add('device-power');
        {
          const piece=pieces(place,model,false).find(p=>p.key===key);
          const frame=window.HomeResidents?.prop(id,{angle:piece.flip?-piece.angle:piece.angle,on:d.on,track:0,phase:0,occupied:false,pixels:320});
          if(frame){
            const preview=el('canvas');preview.width=preview.height=320;
            preview.getContext('2d').drawImage(frame.image,0,0);icon.replaceWith(preview);
          }
        }
      }
      item.append(info);block.append(item);
      const row=el('div',undefined,'house-options');
      if(model.paired)command(row,'邀请对方过来','invite');
      if(panel==='fire')command(row,'坐到炉边','fireside');
      block.append(row);
    }
    drawer.append(block);
  }
  function seekDevice(id){
    const place=id==='gramophone'?'living':currentRoom;
    const piece=pieces(place,model,false).find(p=>p.id===id);
    if(piece){
      const hit=pieceTarget(place,piece);
      closePanel();render();draw();
      if(hit.id in deviceNames && hit.id!=='computer')openDevice(hit);else interact(hit);
      return;
    }
    // Only stage the new piece in the user's draft. Saving is explicit,
    // including if there is a pending draft or the partner is rearranging.
    if(!catalog[id].rooms.includes(currentRoom)){
      if(id==='gramophone'){notice='先去客厅摆好唱片机，就可以在这里听了。';render();}
      return;
    }
    openPanel('decorate');if(!draft)return;
    const staged=pieces(currentRoom).find(p=>p.id===id);
    const key=staged?.key||addPiece(id);
    if(key){selectPiece(key);layoutPage('piece');notice='已预摆'+furnitureName(id)+'，可拖动后保存。';}
    render();draw();
  }
  async function deviceCommand(data){
    const cmd=data.command;
    const d=entryDevice();
    if(!d){notice='对方刚调整了布置，请重新打开。';render();return;}
    const {slot,asset,place}=deviceTarget;
    const version=model.layoutVersions?.[place]||0;
    const save=changes=>update({action:'device',place,slot,version,item:asset,serial:d.serial,...changes});
    if(data.desktop){
      if(!d.on||panel!=='computer'||model.actors?.[model.role]?.seat!==slot)return;
      if(['stack','bounce','lake','desktop'].includes(data.desktop))await save({on:true,app:data.desktop});
      return;
    }
    if(cmd==='power')await save({on:!d.on});
    else if(cmd==='fireside'){
      const p=pieces(place).filter(x=>x.slot==='seat'&&catalog[x.id].action==='sit')
        .sort((a,b)=>distanceFrom(a)-distanceFrom(b))[0];
      function distanceFrom(v){return Math.hypot(v.x-deviceTarget.point[0],v.y-deviceTarget.point[1]);}
      if(p){closePanel();render();draw();interact(pieceTarget(place,p));}
      else seekDevice('armchair');
    }else if(panel==='record')await stereo.act(data,d,place,slot,save,()=>model);
  }

  drawer.addEventListener('record-seek',event=>{
    const {key,place,serial,seek}=event.detail;
    if(!active||panel!=='record'||deviceTarget?.slot!==key||deviceTarget.place!==place||writing||travel||
        entryDevice()?.serial!==serial)return;
    void deviceCommand({command:'seek-song',seek});
  });
  function openPanel(kind) {
    ++intent;
    if(kind==='frame' && !canEditFrame(currentRoom))return;
    if(panel===kind){closePanel();render();draw();return;}
    closePanel();if(kind==='frame')galleryPage=0;panel=kind;notice='';
    if(kind==='decorate'){
      editingCamera={zoom,panX,panY};zoom=1;panX=panY=0;
      const kept=readDraft(kind);
      draft=kept?.draft?.place===currentRoom?kept.draft:makeDraft();
      // Drop retired and out-of-room choices from old drafts and undo states.
      const valid=id=>allowedPiece(id,currentRoom);
      for(const layout of [draft.base,draft.items,...draft.history.map(h=>h.items)]){
        for(const [key,item] of Object.entries(layout))if(!valid(item[0]))delete layout[key];
      }
      for(const [key,id] of Object.entries(draft.conflicts))if(!valid(id))delete draft.conflicts[key];
      const rug=roomRug(currentRoom);
      if(!draft.rug||!validRug(draft.rug.style,currentRoom)||draft.rug.style===draft.rug.previous)
        draft.rug={style:rug,previous:rug};
      selectPiece('');slot='seat';layoutPage('home');
      if(kept){notice='已恢复上次的布置草稿。';mergeLayout();}
    }
    if(kind==='wardrobe'){
      previewYaw=.16;previewPose='idle';previewError=false;fitView=initialFit();
      const cached=readDraft(kind);
      const kept=cached?.closet===undefined||cached.closet===wardrobe.sideFor(model)?cached:null;
      fittingHistory=[];duo=false;comparing=false;fittingMessage='';
      wardrobeBase=kept?.wardrobeBase?wardrobe.normalize(kept.wardrobeBase):savedOutfit();
      wardrobeDraft=kept?.wardrobeDraft?wardrobe.normalize(kept.wardrobeDraft):savedOutfit();
      wardrobeTab=Object.hasOwn(wardrobeTabs,kept?.wardrobeTab)?kept.wardrobeTab:'top';
      if(kept)notice='已恢复上次的试穿。';
    }
    render();draw();
    if(kind==='frame' && !framePhoto(currentRoom))void loadGallery();
  }
  function command(parent,label,cmd,selected=false) {
    return addButton(parent,label,selected,{command:cmd});
  }
  function sharedSeat(){
    const other=peer(), actor=model.actors?.[other];
    if(!model.paired || !model.online?.includes(other) || model.positions[other]!==currentRoom || !actor?.seat)return null;
    const piece=pieces(currentRoom).find(p=>p.key===actor.seat && catalog[p.id].seats.length>1);
    return piece && model.actors?.[model.role]?.seat!==piece.key?piece:null;
  }
  function render() {
    openingState();
    showStop();
    const name=places[travel?.peek?travel.destination:currentRoom].name;
    heading.textContent=overview?'小家':name;
    prop('scale-house').hidden=!overview||!!panel;
    prop('scale-house').textContent=overviewWide?'近看':'全景';
    prop('scale-house').disabled=!!travel;
    prop('overview').hidden=overview;
    prop('overview').disabled=!!travel;
    prop('wardrobe').hidden=!!panel;
    prop('portrait').hidden=!!panel;
    prop('portrait').disabled=!model || !!travel;
    prop('wardrobe').disabled=!model || !!travel;
    prop('decorate').hidden=overview || !!panel || !model;
    prop('decorate').disabled=!!travel;
    prop('more').hidden=overview || !!panel || !model;
    prop('more').disabled=!!travel;
    controls.disabled=busyWithAction();
    house.classList.toggle('is-room',!overview);
    house.classList.toggle('is-overview',overview);
    house.classList.toggle('is-wide',overview&&overviewWide);
    house.classList.toggle('is-travelling',!!travel);
    house.classList.toggle('has-panel',!!panel);
    focusActivity();
    house.classList.toggle('is-activity',!!activityFocus);
    canvas.setAttribute('aria-label',overview?'小家全景，点房间进入':name+'，点地板走动，途中可点地板、家具或房间改道，点停下按钮停步，拖动画面环顾房间');
    house.classList.toggle('is-decorating',panel==='decorate');
    house.classList.toggle('is-wardrobe',panel==='wardrobe');
    house.classList.toggle('is-portrait',panel==='portrait');
    const message=notice || (travel?.peek?'点地板更换落点':travel && currentRoom!==travel.destination?'去'+places[travel.destination].name+' · 再点房间选落点':model?'':'正在开门…');
    if(status.textContent!==message)status.textContent=message;
    const resident=prop('find');
    resident.hidden=!model?.paired || !!panel || overview;
    resident.disabled=busyWithAction();
    if(!model){tools.replaceChildren();delete tools.dataset.signature;return;}
    const other=peer();
    if(!resident.hidden){
      const online=model.online?.includes(other);
      const time=model.locationAt?.[other];
      const seen=time?new Date(time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
      const label=partnerPosition();
      resident.title=online?'对方正在家中':time?'上次位置更新于 '+new Date(time).toLocaleString('zh-CN'):'尚无位置更新时间';
      resident.textContent=label;
      resident.setAttribute('aria-label',label+'，'+(online?'在线':seen?'上次 '+seen:'离线')+'，轻点去找对方');
      resident.classList.toggle('is-online',!!model.online?.includes(other));
    }
    const recent=model.invite && !model.invite.acceptedAt && Date.now()-Date.parse(model.invite.at)<900000;
    roomBar.hidden=!!panel;
    for(const button of roomBar.children){
      const room=button.dataset.room;
      button.setAttribute('aria-pressed',String(!overview && currentRoom===room));
      button.toggleAttribute('data-destination',travel?.destination===room);
      const label=places[room].floor+' '+places[room].name;
      const hint=travel?.destination===room?(travel.peek?'，轻点跟随人物':'，轻点查看并更换落点'):'';
      button.setAttribute('aria-label',label+hint);
    }
    const shortcuts=[];
    if(overview&&!panel){
      shortcuts.push(['回到我身边','self']);
      if(model.paired)shortcuts.push([partnerPosition(),'find-partner','',
        model.online?.includes(other)?'在线，轻点去找对方':'上次停留的位置，轻点前往']);
    }
    if(!overview && !panel) {
      const primary=currentRoom==='living'?[]:currentRoom==='kitchen'?[['下厨','cook','range']]:
        currentRoom==='bedroom'?[['休息','rest','bed'],['花束','flowers','']]:
        currentRoom==='balcony'?[['浇水','water','flowershelf',plantLabel()],['摘花','flowers','']]:[['坐坐','rest','armchair']];
      shortcuts.push(...primary);
      const fixtures=pieces(currentRoom),seated=model.actors?.[model.role]?.seat;
      const has=id=>fixtures.some(v=>v.id===id);
      if(currentRoom==='kitchen')shortcuts.push([has('range')?'烘焙':'摆烤箱','open-oven','range']);
      if(currentRoom==='living')shortcuts.push([has('gramophone')?'唱片':'摆唱片机','record-deck','gramophone']);
      else if(Object.values(model.devices?.living||{}).some(d=>d.item==='gramophone'&&d.on))
        shortcuts.push(['听唱片','record-deck','gramophone']);
      if(catalog.swing.rooms.includes(currentRoom)&&!sharedSeat()){
        const riding=fixtures.some(v=>v.id==='swing'&&v.key===seated);
        if(riding){
          const together=model.paired&&model.actors?.[other]?.seat===seated&&model.positions[other]===currentRoom;
          if(currentRoom==='terrace')shortcuts.shift();
          if(model.paired&&!together)shortcuts.push([recent&&model.invite.by===model.role?'再邀一次':'邀请一起荡','swing-invite','swing']);
          shortcuts.push(['比个心','wave']);
        }else shortcuts.push([has('swing')?'荡秋千':'摆秋千','swing-seat','swing']);
      }
      if(seated){
        const piece=fixtures.find(v=>v.key===seated);
        if(piece?.id==='armchair'&&!reduced.matches)
          shortcuts.push([model.devices?.[currentRoom]?.[seated]?.on===false?'摇起来':'停摇','rock-chair']);
        if(piece?.id==='workstation')shortcuts.push(['用电脑','use-pc','workstation']);
        shortcuts.push(['起身','stand-up']);
      }
      if(canEditFrame(currentRoom))shortcuts.push(['相框','frame']);
    }
    const companionSeat=!panel && !overview && sharedSeat();
    if(!panel && recent && model.invite.by!==model.role){
      shortcuts.push(['去'+places[model.invite.place].name+'赴约','accept-invite']);
    }else if(!panel && !overview && model.waves?.[other]?.place===currentRoom &&
      model.positions[other]===currentRoom && Date.now()-Date.parse(model.waves[other].at)<12000 &&
      (!model.waves[model.role] || Date.parse(model.waves[model.role].at)<Date.parse(model.waves[other].at))){
      shortcuts.push(['回一个心','wave']);
    }else if(companionSeat){
      shortcuts.push([companionSeat.id==='swing'?'一起荡秋千':catalog[companionSeat.id].action==='sit'?'陪对方坐坐':'陪对方休息','join-seat']);
    }
    if(!panel && !overview && seatOffer?.room===currentRoom){
      const alternative=pieces(currentRoom).find(p=>p.slot==='seat' && p.key!==seatOffer.seat);
      shortcuts.push([alternative?'换到'+furnitureName(alternative.id):'在椅旁等候','alternate-seat']);
    }
    const signature=JSON.stringify(shortcuts);
    if(tools.dataset.signature!==signature){
      tools.dataset.signature=signature;
      tools.replaceChildren();
      for(const [label,id,asset,hint] of shortcuts){
        const button=command(tools,label,id);
        if(id==='find-partner'){
          button.classList.add('house-peer');
          button.classList.toggle('is-online',!!model.online?.includes(other));
        }
        if(asset){
          thumb(button,'furniture',furnitureIds.indexOf(asset),4,atlasRows);
          button.classList.add('house-art-button');
        }
        if(hint){
          button.title=hint;
          button.setAttribute('aria-label',label+'，'+hint);
        }
      }
    }
    if(!panel){drawer.hidden=true;delete drawer.dataset.panel;return;}
    drawer.hidden=false;drawer.dataset.panel=panel;
    if(panel==='decorate'){
      if(drag||turningPiece)return;
      recordDraft();
      const signature=JSON.stringify([draft.items,draft.conflicts,draft.base,draft.history.length,draft.page,draft.rug,selected,slot]);
      if(drawer.dataset.layout===signature)return;
      drawer.dataset.layout=signature;
      layoutUI.render(drawer,{room:name,selected,slot,draft,dirty:dirtyEditor()});
      return;
    }
    if(panel==='portrait'){
      if(!portraitSession){
        drawer.replaceChildren(panelHeading(model.paired?'双人合影':'小家留影'));
        const roles=model.paired?[model.boyRole,model.boyRole==='1'?'2':'1']:[model.role];
        portraitSession=window.HomePortrait({
          drawer,el,addButton,command,places,place:currentRoom,day:model.today,light:houseLight(),fixtures:model.fixtures,stairType:model.stairType,
          looks:roles.map(role=>wardrobe.resolve(model,role)),
          upload:(payload,signal)=>fetchAPI('vault',payload,signal),
          canEditFrame,framePhoto,
          hang:(place,photo)=>update({action:'frame',place,photo})
        });
      }
      return;
    }
    if(panel==='kitten'){
      const key=JSON.stringify([currentRoom,model.kitten,model.layoutVersions,model.boyRole]);
      if(drawer.dataset.kitten===key)return;
      drawer.dataset.kitten=key;
      drawer.replaceChildren(panelHeading('小奶猫'));
      kitten.panel(drawer,model,currentRoom,places,memberName);
      if(!kitten.findBed(currentRoom)&&catalog.catbed.rooms.includes(currentRoom))
        addButton(drawer,'摆一个云朵猫窝',false,{placeProp:'catbed'}).classList.add('kitten-bed-link');
      return;
    }
    if(panel in deviceNames){devicePanel();return;}
    if(panel==='wardrobe'){renderWardrobe();return;}
    if(panel==='cook' && drawer.querySelector('.cook-station') &&
        (kitchenPointer || drawer.dataset.kitchen===kitchenViewKey()))return;
    if(panel==='frame' && drawer.dataset.gallery===galleryViewKey())return;
    drawer.replaceChildren();delete drawer.dataset.gallery;
    const titles={frame:name+'相框',cook:kitchenMode==='bake'?'晨光面包厨房':'厨房接力',wardrobe:'衣橱',more:'房间互动',flowers:'床头花束'};
    drawer.append(panelHeading(panel==='fixtures'?'门与楼梯':titles[panel]));

    if(panel==='fixtures')renderFixtures();
    else if(panel==='frame')renderGallery();
    else if(panel==='cook'){renderCook();drawer.dataset.kitchen=kitchenViewKey();}
    else if(panel==='flowers'){
      const bouquet=model.bouquet;
      if(bouquet?.step==='leave'){
        drawer.append(el('p',memberName(bouquet.by)+'摘了一束花，放在卧室床头。'));
        if(bouquet.by===model.role && model.relayVersion)command(drawer,'撤回未领取的花束','withdraw-flowers');
        if(bouquet.by!==model.role && currentRoom==='bedroom')command(drawer,'收下花束','keep').dataset.bouquet=bouquet.id;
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
      command(list,'门与楼梯','fixtures');
      command(list,reduced.matches?'减弱动态 · 已开':'减弱动态 · 已关','quiet-motion',reduced.matches)
        .disabled=systemMotion.matches;
      command(list,model.lights[currentRoom]?'关灯':'开灯','light');
      command(list,'比个心','wave');
      const invited=recent && model.invite.by===model.role && model.invite.place===currentRoom;
      command(list,invited?'再次邀请':'邀请对方','invite').disabled=!model.paired;
      if(model.invite && model.invite.by===model.role){
        const invitation=model.invite;
        drawer.append(el('p',places[invitation.place].name+'的邀请 · '+
          (invitation.acceptedAt?'对方已到达':recent?'15 分钟内可赴约':'已过期')));
      }
      if(pieces(currentRoom).some(p=>p.slot==='seat'))command(list,'坐一会儿','rest');
      command(list,'小奶猫','kitten');
      if(model.paired)command(list,partnerPosition(),'find-partner');
      drawer.append(list);
      const devices=el('div',undefined,'house-options house-quick');
      const placed=pieces(currentRoom,model,false);
      for(const [id,verb,name] of [['range','烤面包','面包厨房'],['workstation','用电脑','电脑桌'],['taskchair','坐转椅','转椅'],
          ['gramophone','听唱片','唱片机'],['hearth','烤火','壁炉'],['catbed','逗猫','猫窝'],
          ['swing','荡秋千','秋千'],['scope','看星星','观星镜']]){
        const remote=id==='gramophone'&&currentRoom!=='living'&&pieces('living',model,false).some(p=>p.id===id);
        if(!remote&&!catalog[id].rooms.includes(currentRoom))continue;
        const has=remote||placed.some(p=>p.id===id);
        const button=addButton(devices,has?verb:'摆'+name,false,{placeProp:id});
        thumb(button,'furniture',catalog[id].tile,4,atlasRows);
      }
      if(devices.children.length)drawer.append(devices);
    }
  }

  function panelHeading(title) {
    const bar=el('div',undefined,'house-panel-head');
    const label=el('strong',title);label.id='house-sheet-title';
    bar.append(label);
    const close=command(bar,'×','close');
    close.setAttribute('aria-label','关闭'+title);
    return bar;
  }
  function renderFixtures() {
    const list=el('div',undefined,'house-fixture-list');
    for(const [to] of roomExits(currentRoom)){
      const key=fixtureKey(currentRoom,to);
      const name=({'bedroom-living':'楼梯','bedroom-terrace':'阳台门','balcony-kitchen':'玻璃门','kitchen-living':'雕花木门'}[key])+' · '+places[to].name;
      const section=el('section',undefined,'house-fixture');
      const choices=el('div',undefined,'house-fixture-picks');
      choices.setAttribute('role','group');
      choices.setAttribute('aria-label',name);
      section.append(el('strong',name));
      if(key==='bedroom-living'){
        const types=el('div',undefined,'house-fixture-picks');
        types.setAttribute('role','group');types.setAttribute('aria-label','楼梯结构');
        for(const [type,label] of [['solid','实芯侧板'],['open','开放踏板']])
          addButton(types,label,(model.stairType || 'solid')===type,{fixture:key,stairType:type});
        section.append(types);
      }
      section.append(choices);
      for(const [finish,label] of Object.entries(fixtureFinishes)){
        const button=addButton(choices,label,(model.fixtures?.[key] || 'oak')===finish,{fixture:key,fixtureStyle:finish});
        button.prepend(el('i',undefined,'house-fixture-swatch'));
      }
      list.append(section);
    }
    drawer.append(list);
  }
  function thumb(button,kind,index,cols,rows) {
    const icon=el('span',undefined,'house-thumb '+kind);
    icon.setAttribute('aria-hidden','true');
    // CSS percentages position the sheet within the space left after sizing.
    const offset=(i,count)=>i*100/Math.max(1,count-1)+'%';
    icon.style.backgroundPosition=offset(index%cols,cols)+' '+offset(Math.floor(index/cols),rows);
    icon.style.backgroundSize=cols*100+'% '+rows*100+'%';
    button.prepend(icon);
  }
  function savedOutfit() {
    return wardrobe.resolve(model,model.role);
  }
  let previewPose='idle',previewYaw=.24,previewTick=0,previewTicket=0,previewReady=false,previewError=false;
  const initialFit=()=>({zoom:1,x:0,y:0,pitch:0});
  let fitView=initialFit(),comparing=false,previewFrame=0;
  function queuePreview(){
    if(previewFrame)return;
    previewFrame=requestAnimationFrame(()=>{previewFrame=0;drawWardrobePreview();});
  }
  // Safe-area and text-size changes can resize the fitting canvas without
  // resizing the WebView. Observe just the canvas that survives tab changes.
  const previewObserver=window.ResizeObserver?new ResizeObserver(queuePreview):null;
  // Pan offsets are in model-height units. An outfit change or a resize
  // can reuse them without depending on pixel density or the size of a hat.
  function fitGeometry(canvas,view=fitView){
    const lying=previewPose==='sleep',seated=previewPose==='sit';
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const full=Math.min(h*(lying?.94:.87),w/(duo?lying?2.29:1.37:lying?1.19:.81));
    const size=Math.max(1,full*view.zoom),base=lying?.13:seated?.23:.5;
    const room=1-1/view.zoom;
    const limitX=room*(duo?.73:lying?.59:.36);
    const limitY=room*(lying?.42:seated?.52:.6);
    const dx=clamp(view.x,-limitX,limitX),dy=clamp(view.y,-limitY,limitY);
    return {w,h,size,base,cx:w/2+size*dx,cy:h/2+size*(base+dy),dx,dy};
  }
  function drawWardrobePreview(){
    clearTimeout(previewTick);
    if(!previewReady||!wardrobeDraft||panel!=='wardrobe'||document.hidden)return;
    const preview=drawer.querySelector('.wardrobe-preview canvas');
    const c=preview?.getContext('2d');
    if(!c)return;
    const animated=!reduced.matches&&['walk','up','down','wave'].includes(previewPose);
    const t=performance.now(), lying=previewPose==='sleep';
    const width=Math.max(1,preview.clientWidth),height=Math.max(1,preview.clientHeight);
    const ratio=Math.min(2,880/Math.max(width,height));
    if(preview.width!==Math.round(width*ratio)||preview.height!==Math.round(height*ratio)){
      preview.width=Math.round(width*ratio);preview.height=Math.round(height*ratio);
    }
    const w=preview.width,h=preview.height;
    const lens=fitGeometry(preview),size=lens.size*ratio,x=lens.cx*ratio,y=lens.cy*ratio;
    preview.dataset.focus=String(lens.base+lens.dy);
    preview.dataset.scale=String(lens.size);
    preview.dataset.zoom=String(fitView.zoom);
    preview.dataset.yaw=String(previewYaw);
    preview.dataset.pitch=String(fitView.pitch);
    c.clearRect(0,0,w,h);
    const separation=lying?size*.56:Math.min(w*fitView.zoom*.25,size*.328);
    function show(key,x,yaw,phase){
      const shade=c.createRadialGradient(0,0,.02,0,0,1);
      shade.addColorStop(0,'#4a231e5e');shade.addColorStop(.55,'#613c3033');shade.addColorStop(1,'#613c3000');
      c.save();c.translate(x,y+1);c.scale(size*(lying?.54:.251),size*.049);
      c.fillStyle=shade;c.fillRect(-1,-1,2,2);c.restore();
      window.HomeResidents.paint(c,key,x,y,size,{pose:previewPose,yaw,elevation:fitView.pitch,
        phase:animated?t/136+phase:1.1,detail:true,now:animated?t:0});
    }
    // The two room actors are already the saved looks. Reuse their real
    // meshes, camera and pose, keeping the fitting-room draft untouched.
    show(comparing?model.role:'closet',x-(duo?separation:0),previewYaw,0);
    if(duo)show(comparing?peer():'together',x+separation,-previewYaw,Math.PI);
    preview.dataset.view=comparing?'original':'draft';
    if(animated)previewTick=setTimeout(drawWardrobePreview,52);
  }
  function pairPreview(){
    return wardrobe.resolve(model,peer());
  }
  async function updateFitting(){
    const ticket=++previewTicket,waiting=drawer.querySelector('.wardrobe-progress');
    previewReady=false;
    const save=drawer.querySelector('[data-command="wardrobe-save"]');
    if(save)save.disabled=true;
    if(waiting){delete waiting.dataset.command;waiting.textContent='正在试穿…';waiting.hidden=false;}
    try{
      await wardrobe.load();
      if(ticket!==previewTicket||!wardrobeDraft)return;
      const engine=window.HomeResidents;
      await Promise.all([engine.ensure('closet',wardrobeDraft),
        duo?engine.ensure('together',pairPreview()):engine.drop('together'),
        comparing&&engine.ensure(model.role,savedOutfit()),
        comparing&&duo&&engine.ensure(peer(),wardrobe.resolve(model,peer()))]);
      if(ticket!==previewTicket||!wardrobeDraft)return;
      previewReady=true;previewError=false;
      if(waiting)waiting.hidden=true;
      if(save)save.disabled=comparing||wardrobe.equal(wardrobeDraft,savedOutfit());
      drawWardrobePreview();
    }catch{
      if(ticket!==previewTicket||!wardrobeDraft)return;
      previewError=true;
      if(waiting){waiting.hidden=false;waiting.textContent='素材没能加载，点这里重试';waiting.dataset.command='wardrobe-retry';}
    }
  }
  function spinPreview(canvas){
    // One finger orbits the actual model. A pinch follows the two fingers'
    // midpoint, so zooming into a shoe or a sleeve keeps that detail in place.
    const points=new Map();
    let drag=null,tap=null,pinch=null;
    function local(e){
      const r=canvas.getBoundingClientRect();
      return {x:e.clientX-r.left,y:e.clientY-r.top};
    }
    function touchPair(){
      const [a,b]=points.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function anchorAt({x,y}){
      const a=fitGeometry(canvas);
      return {zoom:fitView.zoom,x:(x-a.cx)/a.size,y:(y-a.cy)/a.size};
    }
    function adjust(zoom,at,anchor=anchorAt(at)){
      fitView.zoom=clamp(zoom,1,3.8);
      const {w,h,size,base}=fitGeometry(canvas);
      fitView.x=(at.x-w/2)/size-anchor.x;
      fitView.y=(at.y-h/2)/size-base-anchor.y;
      const {dx,dy}=fitGeometry(canvas);
      fitView.x=dx;fitView.y=dy;
      queuePreview();
    }
    function start(id,moved=false){
      const {dx,dy,size}=fitGeometry(canvas);
      drag={id,...points.get(id),moved,yaw:previewYaw,pitch:fitView.pitch,dx,dy,size};
    }
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0||!previewReady||points.size>=2)return;
      canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,local(e));
      if(points.size===2){
        const center=touchPair();
        pinch={...anchorAt(center),d:center.d};tap=drag=null;
      }else start(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
      if(!points.has(e.pointerId))return;
      const pos=local(e);points.set(e.pointerId,pos);
      if(pinch&&points.size===2){
        const center=touchPair();
        adjust(pinch.zoom*center.d/pinch.d,center,pinch);return;
      }
      if(drag?.id!==e.pointerId)return;
      const dx=pos.x-drag.x,dy=pos.y-drag.y;
      if(!drag.moved&&Math.hypot(dx,dy)<4)return;
      drag.moved=true;tap=null;
      previewYaw=drag.yaw+dx*Math.PI*2/Math.min(440,canvas.clientWidth);
      if(fitView.zoom>1.04){
        fitView.y=drag.dy+dy/drag.size;
        fitView.y=fitGeometry(canvas).dy;
      }else fitView.pitch=clamp(drag.pitch+dy/canvas.clientHeight*1.25,-.31,.48);
      queuePreview();
    });
    function finish(e){
      if(!points.delete(e.pointerId))return;
      pinch=null;
      if(points.size){start(points.keys().next().value,true);return;}
      const click=drag&&!drag.moved&&e.type==='pointerup';
      drag=null;
      if(!click){tap=null;return;}
      const t=performance.now(),pos=local(e);
      if(tap&&t-tap.at<360&&Math.hypot(tap.x-pos.x,tap.y-pos.y)<30){
        if(fitView.zoom>1.02){fitView=initialFit();queuePreview();}
        else adjust(2.18,pos);
        tap=null;
      }else tap={...pos,at:t};
    }
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,finish);
    canvas.addEventListener('wheel',e=>{
      if(!previewReady||!e.deltaY)return;
      e.preventDefault();
      adjust(fitView.zoom*Math.exp(-e.deltaY*(e.deltaMode===1?.04:.0018)),local(e));
    },{passive:false});
    canvas.tabIndex=0;
    canvas.addEventListener('keydown',e=>{
      if(!previewReady)return;
      const k=e.key;
      if(k==='ArrowRight'||k==='ArrowLeft')previewYaw+=(k==='ArrowRight'?1:-1)*Math.PI/9;
      else if(k==='ArrowUp'||k==='ArrowDown'){
        const direction=k==='ArrowUp'?1:-1;
        if(fitView.zoom>1.04){fitView.y+=direction*.09;fitView.y=fitGeometry(canvas).dy;}
        else fitView.pitch=clamp(fitView.pitch+direction*.09,-.31,.48);
      }else if(['+','=','-'].includes(k))adjust(fitView.zoom*(k==='-'?.8:1.25),{x:canvas.clientWidth/2,y:canvas.clientHeight/2});
      else if(k==='0'){fitView=initialFit();previewYaw=.16;}
      else return;
      e.preventDefault();queuePreview();
    });
  }
  function iconTile(button,key){
    const split=wardrobe.splitTiles.indexOf(key);
    const index=split<0?wardrobe.tiles.indexOf(key):split;
    if(index<0)return;
    const {columns,rows}=split<0?wardrobe.atlas:wardrobe.splitAtlas;
    const frame=el('span',undefined,'closet-picture');
    thumb(frame,split<0?'closet-tile':'closet-tile closet-split-tile',index,columns,rows);
    button.prepend(frame);
  }
  const wardrobeTabs={top:'上装',bottom:'下装',hat:'帽饰',
    shoes:'鞋子',accessory:'配饰',hair:'发型',face:'面部'};
  const tailored=new Set(wardrobe.splitTiles);
  const featuredPieces=new Set(['honey-hoodie','peach-hoodie','pine-varsity','night-varsity','sage-varsity','berry-varsity','check-skirt','plush-bag','mocha-bag']);
  // Resolve inherited colors for display without rewriting legacy saves.
  function selectedTile(look){
    return wardrobeTab==='hair'?'hair-'+(look.features.hair??look.avatar):wardrobe.wornPieces(look)[wardrobeTab];
  }
  function renderWardrobe(){
    recordDraft();
    if(!wardrobeDraft)return;
    if(!model.paired)duo=false;
    const side=wardrobe.sideFor(model);
    const changed=!wardrobe.equal(savedOutfit(),wardrobeDraft);
    if(!changed)comparing=false;
    const key=JSON.stringify([wardrobeTab,wardrobeDraft,changed,previewPose,model.boyRole,model.role,
      previewError,duo,comparing,comparing&&savedOutfit(),duo&&pairPreview(),fittingMessage,fittingHistory.length]);
    if(drawer.dataset.wardrobe===key)return;
    const focused=drawer.contains(document.activeElement) && document.activeElement.matches(':focus-visible')?
      {...document.activeElement.dataset}:null;
    const lastScroll=drawer.querySelector('.wardrobe-tabs')?.scrollLeft||0;
    const lastGrid=drawer.querySelector('.wardrobe-choices');
    const gridTop=lastGrid?.dataset.tab===wardrobeTab?lastGrid.scrollTop:0;
    // Move the existing painted canvas to the new panel. Keep the previous
    // frame until both new outfits are available, including during rapid taps.
    const prior=drawer.querySelector('.wardrobe-preview canvas');
    drawer.dataset.wardrobe=key;
    drawer.replaceChildren();
    const preview=el('div',undefined,'wardrobe-preview');
    const heading=panelHeading(memberName(model.role)+'的衣橱');
    drawer.dataset.owner=side?'xuan':'chao';
    if(changed){
      const controls=el('div',undefined,'wardrobe-compare');
      controls.setAttribute('role','group');controls.setAttribute('aria-label','对比穿搭');
      command(controls,'原搭','wardrobe-original',comparing);
      command(controls,'试穿','wardrobe-draft',!comparing);
      heading.lastElementChild.before(controls);
    }else{
      const guide=el('span',duo?'左边是我 · 右边是对方':'拖动旋转 · 双指缩放','wardrobe-studio');
      heading.lastElementChild.before(guide);
    }
    preview.append(heading);
    const portrait=prior||el('canvas');
    portrait.setAttribute('role','img');
    portrait.setAttribute('aria-label',(comparing?'原搭':duo?'双人试穿':'当前搭配')+' · '+wardrobe.poses[previewPose]+'，拖动旋转，双指缩放和平移，双击放大或回到全身');
    if(!prior){
      spinPreview(portrait);
      previewObserver?.observe(portrait);
    }
    const progress=el('button','正在试穿…','wardrobe-progress');progress.type='button';
    preview.append(portrait,progress);
    const playback=el('div',undefined,'wardrobe-playback');
    const poseSelect=el('select');
    poseSelect.setAttribute('aria-label','试穿动作');
    for(const [id,label] of Object.entries(wardrobe.poses)){
      const option=el('option',label);option.value=id;option.selected=previewPose===id;poseSelect.append(option);
    }
    poseSelect.addEventListener('change',()=>{previewPose=poseSelect.value;fitView=initialFit();renderWardrobe();});
    playback.append(poseSelect);
    if(model.paired)command(playback,duo?'单人试穿':'双人试穿','wardrobe-duo',duo);
    if(previewError)command(playback,'重试素材','wardrobe-retry');
    preview.append(playback);drawer.append(preview);
    const closet=el('div',undefined,'wardrobe-closet');
    const tabs=el('nav',undefined,'wardrobe-tabs');
    tabs.setAttribute('aria-label','衣橱分类');
    for(const [name,label] of Object.entries(wardrobeTabs)){
      addButton(tabs,label,wardrobeTab===name,{wardrobeTab:name});
    }
    const categories=el('div',undefined,'closet-categories');
    categories.append(tabs);
    const more=el('label','全部','closet-more');
    const picker=el('select');
    picker.setAttribute('aria-label','全部分类');
    for(const [id,name] of Object.entries(wardrobeTabs)){
      const option=el('option',name);option.value=id;option.selected=wardrobeTab===id;picker.append(option);
    }
    picker.addEventListener('change',()=>{void changeWardrobe({wardrobeTab:picker.value});});
    more.append(picker);
    categories.append(more);closet.append(categories);
    const choices=el('div',undefined,'wardrobe-choices');
    choices.dataset.tab=wardrobeTab;
    let colors=null;
    if(wardrobeTab==='face'){
      const selected=wardrobeDraft.features.face??wardrobeDraft.avatar;
      ['清朗','温柔','圆眼清朗','圆眼温柔','笑眼清朗','笑眼温柔'].forEach((name,i)=>{
        if(i%2===side)iconTile(addButton(choices,name,selected===i,{wardrobeFeature:i}),'face-'+i);
      });
    }else{
      const hair=wardrobeTab==='hair',equipped=selectedTile(wardrobeDraft);
      const choice=id=>hair?{wardrobeFeature:id.slice(5)}:{wardrobeItem:id};
      // Sort a copy. The catalog's original index order maps the legacy save.
      const rank=id=>hair?Number(id.slice(5)>=6):wardrobe.latestPieces?.has(id)?4:
        wardrobe.newPieces.has(id)?3:tailored.has(id)?2:Number(featuredPieces.has(id));
      const groups=[...wardrobe.groups[side][wardrobeTab]].sort((a,b)=>rank(b.id)-rank(a.id));
      for(const group of groups){
        const variant=group.variants.find(({id})=>id===equipped);
        const multi=group.variants.length>1;
        const button=addButton(choices,group.name,!!variant,multi?{wardrobeGroup:group.id}:choice(group.id));
        iconTile(button,variant?.id??group.id);
        if(multi){
          button.append(el('span',group.variants.length+'色','wardrobe-color-count'));
          button.setAttribute('aria-label',group.name+'，'+group.variants.length+'色'+(variant?'，'+variant.name:''));
        }
        if(!multi||!variant)continue;
        colors=el('div',undefined,'wardrobe-variants');
        colors.setAttribute('role','group');
        colors.setAttribute('aria-label',group.name+'颜色');
        for(const option of group.variants){
          const color=addButton(colors,option.name,option.id===equipped,choice(option.id));
          iconTile(color,option.id);
        }
      }
      if(!hair){
        const label=({top:'基础衬衫',bottom:'基础长裤',shoes:'只穿袜子',accessory:'摘下配饰',hat:'摘下帽子'})[wardrobeTab];
        const clear=command(choices,label,'wardrobe-remove',equipped===null);
        clear.prepend(el('span','−','wardrobe-blank'));
        clear.disabled=equipped===null;
      }
    }
    choices.classList.toggle('two-rows',choices.children.length>4);
    closet.append(choices);
    if(colors){
      closet.classList.add('has-variants');
      colors.classList.toggle('compact',colors.children.length>=4);
      closet.append(colors);
    }
    const actions=el('div',undefined,'wardrobe-actions');
    command(actions,'撤销','wardrobe-undo').disabled=!fittingHistory.length;
    command(actions,'穿回原搭','wardrobe-reset').disabled=!changed;
    command(actions,comparing?'返回试穿':'保存穿着',comparing?'wardrobe-draft':'wardrobe-save').disabled=!comparing;
    for(const b of actions.querySelectorAll('button'))b.removeAttribute('aria-pressed');
    closet.append(actions);
    if(fittingMessage){
      const feedback=el('div',fittingMessage,'closet-message');
      feedback.setAttribute('role','status');preview.append(feedback);
      setTimeout(()=>{if(feedback.isConnected){feedback.remove();fittingMessage='';}},2700);
    }
    drawer.append(closet);
    tabs.scrollLeft=lastScroll;
    const current=tabs.querySelector('[aria-pressed="true"]');
    if(current){
      const a=tabs.getBoundingClientRect(),b=current.getBoundingClientRect();
      tabs.scrollLeft+=Math.min(0,b.left-a.left)+Math.max(0,b.right-a.right);
    }
    choices.scrollTop=gridTop;
    // A selected cut can move to another row when its color strip opens.
    // Keep that card in view without shifting the stage or scrolling the page.
    const selectedCard=choices.querySelector('[aria-pressed="true"]');
    if(selectedCard && (lastGrid?.dataset.tab===wardrobeTab ||
        wardrobeDraft.garments[wardrobeTab]!=='default')){
      const box=choices.getBoundingClientRect(),card=selectedCard.getBoundingClientRect();
      if(card.top<box.top || card.bottom>box.bottom){
        choices.scrollTop+=card.top-box.top-1;
      }
    }
    if(colors&&colors.scrollWidth>colors.clientWidth){
      const active=colors.querySelector('[aria-pressed="true"]');
      colors.scrollLeft=active.offsetLeft-colors.offsetLeft-(colors.clientWidth-active.offsetWidth)/2;
    }
    void updateFitting();
    if(focused){
      const equivalent=[...drawer.querySelectorAll('button')].find(button=>Object.entries(focused).every(([name,value])=>button.dataset[name]===value));
      equivalent?.focus({preventScroll:true});
    }
  }

  async function changeWardrobe(data) {
    const draft=wardrobeDraft;
    if(!draft)return;
    const before=wardrobe.normalize(draft),side=wardrobe.sideFor(model);
    fittingMessage='';
    if(data.command==='wardrobe-original'||data.command==='wardrobe-draft'){
      comparing=data.command==='wardrobe-original'&&!wardrobe.equal(draft,savedOutfit());
      renderWardrobe();return;
    }
    if(data.wardrobeTab && Object.hasOwn(wardrobeTabs,data.wardrobeTab)){
      wardrobeTab=data.wardrobeTab;
    }else if(data.wardrobeFeature!==undefined && ['hair','face'].includes(wardrobeTab)){
      const choices=wardrobeTab==='hair'?wardrobe.hairNames:styles;
      const id=Number(data.wardrobeFeature);
      if(!choices[id]||id%2!==side)return;
      draft.features[wardrobeTab]=id;
    }else if(data.wardrobeGroup!==undefined){
      const group=wardrobe.groups[side][wardrobeTab]?.find(({id})=>id===data.wardrobeGroup);
      if(!group||group.variants.some(({id})=>id===selectedTile(draft)))return;
      if(wardrobeTab==='hair')draft.features.hair=Number(group.id.slice(5));
      else draft.garments[wardrobeTab]=group.id;
    }else if(data.wardrobeItem!==undefined && wardrobeTab in wardrobe.catalog){
      const id=data.wardrobeItem;
      const slot=wardrobeTab;
      if(!wardrobe.racks[side][slot].some(([key])=>id===key))return;
      draft.garments[slot]=id;
    }else if(data.command==='wardrobe-remove' && Object.hasOwn(wardrobe.catalog,wardrobeTab)){
      draft.garments[wardrobeTab]=null;
    }else if(data.command==='wardrobe-duo'){
      duo=!duo;fitView=initialFit();
    }else if(data.command==='wardrobe-retry'){
      previewError=false;void updateFitting();return;
    }else if(data.command==='wardrobe-undo'){
      wardrobeDraft=fittingHistory.pop()||draft;
    }else if(data.command==='wardrobe-reset'){
      wardrobeDraft=savedOutfit();wardrobeBase=savedOutfit();
    }else if(data.command==='wardrobe-save'){
      if(!previewReady||comparing)return;
      const legacyAvatar=(draft.avatar%2===0)===(model.role===model.boyRole)?draft.avatar:model.avatars[model.role];
      const payload={action:'outfit',collection:3,...draft,closet:side,avatar:legacyAvatar,bodyAvatar:draft.avatar,outfit:wardrobe.project(draft.garments)};
      if(await update(payload) && wardrobeDraft===draft){
        recordDraft(true);closePanel();render();draw();
      }else if(wardrobeDraft===draft){
        fittingMessage=notice||'保存失败，请重试';renderWardrobe();
      }
      return;
    }else return;
    if(!wardrobe.equal(before,wardrobeDraft))comparing=false;
    if(data.command!=='wardrobe-undo'&&!wardrobe.equal(before,wardrobeDraft)){
      fittingHistory.push(before);if(fittingHistory.length>32)fittingHistory.shift();
    }
    renderWardrobe();
  }
  function turnControl(entry){
    const key=selected,limit=turnLimit(entry[0]);
    const group=el('div',undefined,'house-turn');
    const degrees=el('output',(entry[4]||0)+'°');
    const dial=el('input');
    dial.type='range';dial.min=-limit;dial.max=limit;dial.step=1;dial.value=entry[4]||0;
    dial.setAttribute('aria-label',furnitureName(entry[0])+'旋转角度');
    dial.addEventListener('input',()=>{
      if(!draft||key!==selected)return;
      const row=turned(entry,Number(dial.value));
      turningPiece={key,row};
      degrees.textContent=dial.value+'°';
      group.classList.toggle('blocked',!!placementProblem(key,row));
      draw();
    });
    const finish=commit=>{
      if(!draft||key!==selected||!turningPiece)return;
      const row=turningPiece.row;turningPiece=null;
      if(!commit||!positionPiece(key,row)){
        dial.value=entry[4]||0;degrees.textContent=dial.value+'°';group.classList.remove('blocked');
      }
      render();draw();
    };
    dial.addEventListener('change',()=>finish(true));
    dial.addEventListener('pointercancel',()=>finish(false));
    dial.addEventListener('blur',()=>finish(true));
    group.append(el('span','−'+limit+'°'),dial,el('span','+'+limit+'°'),degrees);
    command(group,'回正','straighten').disabled=!entry[4];
    return group;
  }
  function rememberLayout(items=draft.items){
    draft.history.push({items:cloneLayout(items),selected,rug:draft.rug.style});
    if(draft.history.length>24)draft.history.shift();
  }
  function selectPiece(key){
    turningPiece=null;selected=key||'';if(draft?.items[key])slot=category(draft.items[key][0]);
  }
  function positionPiece(key,item) {
    const problem=placementProblem(key,item);
    if(problem){notice=problem;return false;}
    if(!sameItem(draft.items[key],item)){
      rememberLayout();draft.items[key]=item;notice='';
    }
    return true;
  }
  // A near miss on a small touch screen can still land against a wall.
  // Never move a different piece or silently jump across the room.
  function dropPiece(key,item){
    if(!placementProblem(key,item))return positionPiece(key,item);
    const [id,x,y,...pose]=item;
    for(const radius of [4,9,15,22,30]){
      for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1],[.71,.71],[-.71,.71],[.71,-.71],[-.71,-.71]]){
        const row=[id,x+Math.round(u*radius),y+Math.round(v*radius),...pose];
        if(!placementProblem(key,row)&&!sameItem(draft.items[key],row))return positionPiece(key,row);
      }
    }
    return positionPiece(key,item);
  }
  function addPiece(id,source=null){
    if(!catalog[id]?.rooms.includes(currentRoom)){notice=errors.house_geometry_room;return;}
    const group=category(id);
    const available=key=>!draft.items[key] && !draft.conflicts[key];
    const key=[group,...Array.from({length:16},(_,n)=>'extra'+n)].find(available);
    if(!key){notice='房间已摆满，可以先收起一件。';return;}
    const [,cx,cy]=draft.items[selected] || [id,200,200];
    const candidates=[];
    for(let x=34;x<=366;x+=16)for(let y=34;y<=366;y+=16)candidates.push([x,y]);
    const distance=([x,y])=>(x-cx)**2+(y-cy)**2;
    candidates.sort((a,b)=>distance(a)-distance(b));
    if(!source&&id==='catbed'){
      if(draft.place==='living')candidates.unshift([125,306],[108,314],[94,308],[118,340],[184,330],[236,340]);
      else candidates.unshift([118,302],[106,307],[98,324],[244,278],[306,232]);
    }
    if(!source&&id==='range')candidates.unshift([306,232],[79,232],[142,278],[240,278]);
    if(!source&&id==='workstation'){
      if(draft.place==='living')candidates.unshift([284,276],[282,268],[259,279],[189,232]);
      else candidates.unshift([220,278],[217,278],[292,219],[316,218],[106,314]);
    }
    if(!source&&id==='swing'){
      // Prefer side-by-side seating to keep both silhouettes and the
      // doorway clear, including when the original chair is still there.
      candidates.unshift([191,184],[69,202],[309,139],[81,228],[296,151]);
    }
    const rowAt=point=>[id,...point,...(source?source.slice(3):[false])];
    const spot=candidates.find(point=>!placementProblem(key,rowAt(point)));
    if(!spot){notice='没有足够的现成空位，可以先挪一挪其他家具。';return;}
    if(positionPiece(key,rowAt(spot))){selectPiece(key);return key;}
  }
  function mergeLayout() {
    const version=model.layoutVersions?.[draft.place]||0;
    if(version===draft.version)return false;
    const latest=cloneLayout(furnishings(draft.place));
    const merged=cloneLayout(latest), conflicts={};
    for(const key of new Set([...Object.keys(draft.base),...Object.keys(draft.items)])){
      const common=draft.base[key], mine=draft.items[key], theirs=latest[key];
      if(sameItem(mine,common) || sameItem(mine,theirs))continue;
      if(draft.conflicts[key] || !sameItem(common,theirs))conflicts[key]=(mine||theirs||common)[0];
      if(mine)merged[key]=mine;
      else delete merged[key];
    }
    draft.base=latest;draft.items=merged;draft.version=version;draft.conflicts=conflicts;draft.history=[];
    if(!draft.items[selected]||Object.keys(conflicts).length)layoutPage('home');
    notice=Object.keys(conflicts).length?'你的草稿已保留，请选定冲突家具的摆法。':'已合并对方的更新，可以检查后保存。';
    return true;
  }
  function plantLabel() {
    const growth=model.careTotal;
    return (growth<3?'新芽':growth<9?'舒展的叶子':'繁茂的绿植')+' · 两人已浇水 '+growth+' 次';
  }
  function cookArt(index) {
    const art=el('span',undefined,'cook-art');
    art.setAttribute('aria-hidden','true');
    art.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*50)+'%';
    return art;
  }
  function cookTile(parent,label,index,data) {
    const button=addButton(parent,label,false,data);
    button.classList.add('cook-tile');
    button.replaceChildren(cookArt(index),el('span',label));
    return button;
  }
  function cookProgress(value) {
    const progress=el('progress',undefined,'cook-progress');
    progress.max=1;
    progress.value=value;
    progress.setAttribute('aria-label','烹饪进度');
    return progress;
  }
  function progressKey(meal) {
    return 'heart-home.cooking.'+model.role+'.'+meal;
  }
  function saveCooking() {
    if(!kitchenDraft?.meal)return;
    try{
      localStorage.setItem(progressKey(kitchenDraft.meal),JSON.stringify({
        items:kitchenDraft.items,progress:kitchenDraft.progress
      }));
    }catch{}
  }
  function resumeCooking(meal) {
    let saved;
    try{saved=JSON.parse(localStorage.getItem(progressKey(meal.id)));}catch{}
    const expected=recipes[meal.dish]?.items || [];
    const items=Array.isArray(saved?.items) && saved.items.length<=expected.length &&
      saved.items.every((item,index)=>expected[index]===item)?saved.items:[];
    const progress=items.length===expected.length && Number.isFinite(saved?.progress)?
      Math.max(0,Math.min(1,saved.progress)):0;
    return {id:meal.id,meal:meal.id,dish:meal.dish,items,progress};
  }
  function kitchenViewKey() {
    return JSON.stringify([model.role,model.boyRole,model.paired,kitchenMode,ovenKey,model.layoutVersions.kitchen,
      kitchenMode==='bake'?model.devices?.kitchen?.[ovenKey]:model.supper,kitchenMode==='dinner'&&kitchenDraft]);
  }
  function renderSupper(place,x,y,size) {
    if(place!=='kitchen' || !model?.supper)return;
    const {step,dish}=model.supper, recipe=recipes[dish];
    if(!recipe)return;
    const top=y;
    if(step==='serve')sprite(kitchenArt,recipe.art,3,3,x,top,size*.48);
    else recipe.items.forEach((item,i)=>sprite(kitchenArt,item,3,3,x+(i-.5)*size*.24,top,size*.26));
  }
  function renderCook() {
    bakery.close();
    const ovens=pieces('kitchen',model,false).filter(p=>p.id==='range');
    const oven=ovens.find(p=>p.key===ovenKey)||(!ovenKey?ovens[0]:null);
    const tabs=el('div',undefined,'bake-tabs');
    addButton(tabs,'双人做饭',kitchenMode==='dinner',{kitchenMode:'dinner'});
    addButton(tabs,oven?'面包烘焙':'摆面包厨房',kitchenMode==='bake',{kitchenMode:'bake'});
    drawer.append(tabs);
    if(kitchenMode==='bake'){
      const station=el('div',undefined,'cook-station');
      drawer.append(station);
      if(!oven){station.append(el('p','面包厨房刚刚被收起来了。'));return;}
      ovenKey=oven.key;
      const d=model.devices?.kitchen?.[ovenKey]||{};
      station.dataset.serial=String(d.serial||0);
      station.dataset.version=String(model.layoutVersions.kitchen||0);
      bakery.render(station,d,model.role);
      return;
    }
    loadKitchenArt();
    const meal=model.supper, prepared=meal?.step==='prepare';
    const canCook=prepared && meal.by!==model.role;
    if(prepared && kitchenDraft?.meal!==meal.id){
      kitchenDraft=canCook && (meal.phase==='cooking' || !model.relayVersion)?resumeCooking(meal):null;
    }else if(!prepared && kitchenDraft?.meal){
      try{localStorage.removeItem(progressKey(kitchenDraft.meal));}catch{}
      kitchenDraft=null;
    }else if(kitchenDraft && !kitchenDraft.meal && kitchenDraft.previousId!==(meal?.id || null)){
      kitchenDraft=null;
    }
    const task=kitchenDraft, recipe=recipes[task?.dish || meal?.dish];
    const station=el('div',undefined,'cook-station');
    drawer.append(station);
    if(task && recipe){
      const prepping=!task.meal, loaded=task.items.length===recipe.items.length;
      const title=el('div',undefined,'cook-title');
      title.append(cookArt(recipe.art),el('strong',task.dish));
      if(prepping)command(title,'换菜','cook-reset').classList.add('cook-secondary');
      station.append(title);
      const instruction=prepping?(loaded?'食材齐了':'找齐 '+recipe.items.map(i=>ingredients[i]).join('、')):
        loaded?(task.progress>=1?'可以上桌了':'在锅里滑动或轻点'):('放入 '+ingredients[recipe.items[task.items.length]]);
      station.append(el('p',task.hint || instruction,'cook-hint'));
      if(prepping || !loaded){
        const list=el('div',undefined,'cook-grid');
        const options=prepping?[1,4,0,2,5,3]:recipe.items;
        for(const index of options){
          const button=cookTile(list,ingredients[index],index,{cookItem:String(index)});
          const chosen=task.items.includes(index);
          button.setAttribute('aria-pressed',String(chosen));
          button.disabled=chosen;
        }
        station.append(list);
        if(prepping){
          const send=command(station,'留给对方','cook-prepare');
          send.classList.add('cook-primary');
          send.disabled=!loaded;
        }
      }else if(task.progress<1){
        const pan=command(station,recipe.gesture,'cook-stir');
        pan.classList.add('cook-pan');
        pan.prepend(cookArt(recipe.art));
        station.append(cookProgress(task.progress));
      }else{
        const serve=command(station,'端上桌','serve');
        serve.classList.add('cook-primary');
      }
      return;
    }
    if(meal && recipe){
      const plate=el('div',undefined,'cook-title');
      const diners=meal.diners || [];
      const caption=prepared?(meal.phase==='cooking'?'已接锅，正在下厨':canCook?'食材已备好，随时可以接锅':
        model.paired?'已备好，等对方接力':'已备好，配对后可以接力'):
        (diners.length===2?'两个人都尝过了':memberName(meal.cook)+'已经上菜');
      const text=el('div');
      text.append(el('strong',meal.dish),el('p',caption,'cook-hint'));
      plate.append(cookArt(recipe.art),text);
      if(!prepared && !diners.includes(model.role))
        command(plate,'尝一口','enjoy').classList.add('cook-primary');
      station.append(plate);
      if(prepared){
        if(canCook)command(station,'接锅继续做','cook-claim');
        else if(meal.phase!=='cooking' && model.relayVersion)command(station,'撤回备料','cook-withdraw');
        return;
      }
    }
    const list=el('div',undefined,'cook-grid cook-menu');
    for(const [dish,entry] of Object.entries(recipes))cookTile(list,dish,entry.art,{dish});
    station.append(list);
    if(model.mealHistory?.length){
      const history=el('details'),title=el('summary','最近的厨房记录');
      history.append(title);
      for(const meal of model.mealHistory){
        history.append(el('p',meal.dish+' · '+(meal.phase==='withdrawn'?'已撤回':
          (meal.diners?.length || 0)+' 人品尝')+(meal.updatedAt?' · '+new Date(meal.updatedAt).toLocaleString('zh-CN'):'')));
      }
      station.append(history);
    }
  }
  function stirKitchen(amount) {
    if(panel!=='cook' || !kitchenDraft?.meal || writing)return;
    kitchenDraft.progress=Math.min(1,kitchenDraft.progress+amount);
    saveCooking();
    const progress=drawer.querySelector('.cook-progress');
    if(progress)progress.value=kitchenDraft.progress;
  }
  function selectCookItem(index) {
    const task=kitchenDraft, recipe=recipes[task?.dish];
    if(!recipe || task.items.includes(index))return;
    const matches=task.meal?recipe.items[task.items.length]===index:recipe.items.includes(index);
    if(matches){task.items.push(index);saveCooking();}
    task.hint=matches?'':task.meal?'先放 '+ingredients[recipe.items[task.items.length]]:'这次用不到它，再看看食谱。';
    render();
  }
  let galleryPage=0, galleryTicket=0;
  function canEditFrame(place) {
    return !!frameSpots[place] && (place==='living' || place in (model?.frames || {}));
  }
  function galleryViewKey() {
    const id=framePhoto(currentRoom);
    return JSON.stringify([currentRoom,id,!!framePhotos.get(id)?.bitmap,framePhotos.get(id)?.error,galleryChoosing,
      galleryPage,gallery.length,galleryBusy,galleryError,galleryNext]);
  }
  async function loadGallery(before) {
    if(galleryBusy || panel!=='frame')return;
    const stamp=generation,ticket=++galleryTicket;
    galleryBusy=true;galleryError='';render();
    try {
      const result=await fetchAPI('vault'+(before?'?before='+before:''),null);
      if(stamp!==generation || ticket!==galleryTicket || panel!=='frame') return;
      gallery=before?gallery.concat(result.photos):result.photos;
      galleryNext=result.nextBefore;
    } catch(error) {
      if(stamp===generation && ticket===galleryTicket)galleryError=photoError(error);
    } finally {if(stamp===generation && ticket===galleryTicket){galleryBusy=false;render();}}
  }
  function renderGallery() {
    drawer.dataset.gallery=galleryViewKey();
    const current=framePhoto(currentRoom);
    if(current && !galleryChoosing){
      const picture=framePhotos.get(current)?.bitmap;
      if(picture){
        const preview=document.createElement('canvas');
        preview.className='house-frame-preview';
        preview.width=picture.width;preview.height=picture.height;
        preview.setAttribute('role','img');
        preview.setAttribute('aria-label',places[currentRoom].name+'相框里的照片');
        preview.getContext('2d').drawImage(picture,0,0);
        drawer.append(preview);
      }else{
        const problem=framePhotos.get(current)?.error;
        drawer.append(el('p',problem || '正在读取相片…'));
        if(problem)command(drawer,'重新读取相片','retry-photo');
      }
      const row=el('div',undefined,'house-options');
      command(row,'更换照片','frame-edit');
      command(row,'取下相片','unframe');
      drawer.append(row);
      return;
    }
    if(!gallery.length)drawer.append(el('p',galleryBusy?'正在打开相册…':galleryError || '双人相册里还没有照片。'));
    const list=el('div',undefined,'house-gallery');
    for(const photo of gallery.slice(galleryPage*6,galleryPage*6+6)) {
      const b=addButton(list,'',current===photo.id,{photo:photo.id});
      b.setAttribute('aria-label','挂上'+new Date(photo.at).toLocaleDateString('zh-CN')+'的照片');
      b.textContent='正在读取…';
      void thumbnail(photo.id).then(canvas=>{if(b.isConnected)b.replaceChildren(canvas);}).catch(error=>{
        if(!b.isConnected)return;
        b.textContent=photoError(error);
        delete b.dataset.photo;b.dataset.command='gallery-retry';
        b.setAttribute('aria-label','重试读取相片');
      });
    }
    drawer.append(list);
    const row=el('div',undefined,'house-options');
    if(galleryPage>0)command(row,'上一页','gallery-prev');
    if(galleryPage*6+6<gallery.length || galleryNext)command(row,'下一页','gallery-next');
    if(galleryError)command(row,'重试','gallery-retry');
    if(current)command(row,'查看相片','frame-preview');
    drawer.append(row);
  }
  function pickFurniture(id) {
    if(!allowedPiece(id,currentRoom))return;
    const existing=draft.items[selected];
    if(draft.page==='replace' && existing && category(existing[0])===category(id)){
      const row=[id,...existing.slice(1,4)],limit=turnLimit(id);
      if(!catalog[id].flip)row[3]=false;
      if(positionPiece(selected,turned(row,clamp(existing[4]||0,-limit,limit))))layoutPage('piece');
    }else if(draft.page==='add'&&addPiece(id))layoutPage('piece');
    render();draw();
  }
  function openOverview() {
    ++intent;closePanel();overview=true;notice='';floorMark=null;
    swingFocus=null;overviewWide=false;focusResidents(currentRoom);zoom=1;panX=panY=0;render();animateCamera();
  }
  let portraitSession=null;
  async function clickControl(data) {
    if(data.command==='stop'){stopWalking();return;}
    if(portraitSession?.busy())return;
    if(data.command==='retry'){retryLoad();return;}
    if(!model)return;
    if(pendingLeave)return;
    if(data.command==='close'){
      if(writing || !await leaveChoice())return;
      ++intent;closePanel();notice='';render();draw();return;
    }
    if(data.command==='overview'){
      if(!writing && !travel && await leaveChoice())openOverview();return;
    }
    if(data.command==='scale-house' && overview && !panel && !travel){
      overviewWide=!overviewWide;zoom=1;panX=panY=0;render();animateCamera();return;
    }
    if(data.command==='self'&&!panel&&!travel){showRoom(model.positions[model.role]);return;}
    if(data.room){
      if(travel?.destination===data.room){peekDestination();return;}
      await visit(data.room);return;
    }
    if(data.command==='find'||data.command==='find-partner'){
      if(!model.paired)return;
      const room=model.positions[peer()];
      if(!await visit(room))return;
      if(model && !overview && currentRoom===room && model.positions[peer()]===room){
        focusResidents(room,peer());panX=panY=0;animateCamera();
      }
      return;
    }
    if(writing || travel)return;
    if(panel==='wardrobe'){await changeWardrobe(data);return;}
    if(panel==='portrait'){await portraitSession?.act(data);return;}
    if(data.command==='portrait'){openPanel('portrait');return;}
    if(draft?.page==='rugs'&&data.rug&&validRug(data.rug,currentRoom)){
      if(data.rug!==draft.rug.style){
        rememberLayout();draft.rug.style=data.rug;notice='';
      }
      render();draw();return;
    }
    if(data.fixture && data.stairType && panel==='fixtures'){
      await update({action:'fixture',fixture:data.fixture,type:data.stairType});return;
    }
    if(data.fixture && data.fixtureStyle && panel==='fixtures'){
      await update({action:'fixture',fixture:data.fixture,finish:data.fixtureStyle});return;
    }
    if(data.command==='fixtures' && !overview){openPanel('fixtures');return;}
    if(data.nudge && draft?.items[selected]){
      const [id,x,y,...pose]=draft.items[selected], [dx,dy]={left:[-5,0],right:[5,0],up:[0,-5],down:[0,5]}[data.nudge];
      positionPiece(selected,[id,x+dx,y+dy,...pose]);render();draw();return;
    }
    if(data.placed && draft){selectPiece(data.placed);layoutPage('piece');notice='';render();draw();return;}
    if(data.layoutChoice && draft?.conflicts[data.piece]){
      const key=data.piece;
      if(data.layoutChoice==='peer'){
        if(draft.base[key])draft.items[key]=[...draft.base[key]];
        else delete draft.items[key];
      }
      delete draft.conflicts[key];
      if(!draft.items[selected])layoutPage('home');
      notice=Object.keys(draft.conflicts).length?'请选定剩余家具的摆法。':'可以检查布置后保存。';
      render();draw();return;
    }
    if(data.slot && draft){slot=data.slot;notice='';drawer.scrollTop=0;render();draw();return;}
    if(data.item && draft){pickFurniture(data.item);return;}
    if(data.photo && panel==='frame' && canEditFrame(currentRoom)){
      if(await update({action:'frame',place:currentRoom,photo:data.photo})){closePanel();render();draw();}
      return;
    }
    if(data.kitchenMode&&panel==='cook'){
      if(data.kitchenMode==='bake'){
        const oven=pieces('kitchen',model,false).find(p=>p.id==='range'&&p.key===ovenKey)
          ||pieces('kitchen',model,false).find(p=>p.id==='range');
        if(!oven){closePanel();seekDevice('range');return;}
        ovenKey=oven.key;
      }
      kitchenMode=data.kitchenMode;render();return;
    }
    if(data.bake&&panel==='cook'&&kitchenMode==='bake'){
      const source=drawer.querySelector('.cook-station')?.dataset;
      if(!source)return;
      await update({action:'device',item:'range',place:'kitchen',slot:ovenKey,bake:data.bake,
        recipe:data.recipe,topping:data.topping,serial:Number(source.serial),version:Number(source.version)});
      return;
    }
    if(data.dish && recipes[data.dish] && model.supper?.step!=='prepare'){
      kitchenDraft={id:uid(),previousId:model.supper?.id || null,dish:data.dish,items:[],progress:0};
      render();return;
    }
    if(data.cookItem!==undefined){selectCookItem(Number(data.cookItem));return;}
    const cmd=data.command;
    if(cmd==='find-kitten'){
      const place=kitten.destination();
      if(!place||!await visit(place))return;
      if(!overview&&model&&place===currentRoom&&kitten.destination()===place)openPanel('kitten');
      else {notice='它又溜去别处了。';render();}
      return;
    }
    if(cmd==='kitten'){
      deviceTarget=null;openPanel('kitten');
      try{await window.HomeResidents?.prepareKitten();draw();}
      catch{notice='没能载入小猫，请重新打开。';render();}
      return;
    }
    if(data.trick&&panel==='kitten'){
      const place=currentRoom;
      const slot=kitten.findBed(place,deviceTarget?.asset==='catbed'?deviceTarget.slot:null)?.key
        ||kitten.findBed(place)?.key||null;
      if(data.trick==='pat')stereo.purr();
      await update({action:'pet',trick:data.trick,place,slot,version:model.layoutVersions?.[place]||0,
        serial:model.kitten?.serial||0});return;
    }
    if(cmd==='open-oven'){seekDevice('range');return;}
    if(data.placeProp){seekDevice(data.placeProp);return;}
    if(cmd==='record-deck'||cmd==='swing-seat'){seekDevice(cmd==='record-deck'?'gramophone':'swing');return;}
    if(cmd==='rock-chair'||cmd==='use-pc'){
      const slot=model.actors?.[model.role]?.seat,place=currentRoom;
      const piece=pieces(place).find(p=>p.key===slot);
      if(piece?.id==='workstation'&&cmd==='use-pc')openDevice(pieceTarget(place,piece));
      if(piece?.id==='armchair'&&cmd==='rock-chair'){
        const d=model.devices?.[place]?.[slot];
        await update({action:'device',place,slot,item:piece.id,serial:d?.serial||0,
          version:model.layoutVersions?.[place]||0,on:d?.on===false});
      }
      return;
    }
    if(cmd==='stand-up'){
      const seat=pieces(currentRoom).find(p=>p.key===model.actors?.[model.role]?.seat);
      if(seat){closePanel();render();walk(actions.approach(seat,model.role));}
      return;
    }
    if(data.desktop||data.track!==undefined||['power','fireside','listen','pause-song','mute-here'].includes(cmd)){
      await deviceCommand(data);return;
    }
    if(cmd==='quiet-motion'){
      quietMotion=!quietMotion;kitten.sync(model);
      try{localStorage.setItem('heart-home-quiet',quietMotion?'1':'0');}catch{}
      draw();render();return;
    }

    if(cmd==='decorate'||cmd==='wardrobe'||cmd==='more'){++intent;openPanel(cmd);return;}
    if(cmd==='frame'){openPanel('frame');return;}
    if(['cook','light','water','rest'].includes(cmd)){
      const seat=pieces(currentRoom).find(p=>p.slot==='seat');
      if(cmd==='rest' && !seat){notice='可以先在这里摆一张床或椅子。';render();return;}
      const target=cmd==='rest'?pieceTarget(currentRoom,seat):roomAction(cmd);
      closePanel();render();draw();
      if(cmd==='cook'&&target?.asset==='range'){
        const piece=pieces(currentRoom).find(p=>p.key===target.slot);
        walk(actions.approach(piece,model.role),'idle',()=>{
          kitchenMode='dinner';ovenKey=target.slot;openPanel('cook');
        },target);
      }else if(target)interact(target);
      else{++intent;useFurniture(cmd,null);}
      return;
    }
    if(cmd==='flowers'){openPanel(cmd);return;}
    if(cmd==='accept-invite' && model.invite){
      const {place,id}=model.invite;
      if(!await visit(place))return;
      if(!overview && model?.positions[model.role]===place && currentRoom===place){
        await update({action:'invite',place,id,accept:true});
      }
      return;
    }
    if(cmd==='swing-invite'){
      if(await update({action:'invite',place:currentRoom,id:uid()})){
        notice='已经邀请对方来'+places[currentRoom].name+'荡秋千。';render();
      }
      return;
    }
    if(cmd==='join-seat'){
      const seat=sharedSeat();
      if(seat)interact(pieceTarget(currentRoom,seat));
      else{notice='对方已起身，座位状态有了变化。';render();}
      return;
    }
    if(cmd==='alternate-seat' && seatOffer?.room===currentRoom){
      const seats=pieces(currentRoom).filter(p=>p.slot==='seat');
      const alternate=seats.find(p=>p.key!==seatOffer.seat);
      const occupied=seats.find(p=>p.key===seatOffer.seat);
      if(alternate)interact(pieceTarget(currentRoom,alternate));
      else if(occupied)walk([occupied.x,Math.min(3.8,occupied.y+1.05)]);
      else{seatOffer=null;notice='椅子已经挪走了。';render();}
      return;
    }
    if(cmd==='leave-flowers'){
      const previousId=model.bouquet?.id || null;
      if(!flowerRequest || flowerRequest.previousId!==previousId)flowerRequest={id:uid(),previousId};
      if(await update({action:'bouquet',step:'leave',...flowerRequest}))flowerRequest=null;
      return;
    }
    if(cmd==='withdraw-flowers' && model.bouquet){
      await update({action:'bouquet',step:'withdraw',id:model.bouquet.id});return;
    }
    if(cmd==='keep'){
      if(data.bouquet!==model.bouquet?.id||model.bouquet?.step!=='leave'){
        notice=errors.house_flowers_wait;render();return;
      }
      await update({action:'bouquet',step:'keep',id:data.bouquet});return;
    }
    if(cmd==='enjoy' && model.supper?.step==='serve'){
      await update({action:'enjoy',id:model.supper.id});return;
    }
    if(cmd==='wave'){closePanel();render();await update({action:'wave',place:currentRoom,id:uid()});return;}
    if(cmd==='invite'){await update({action:'invite',place:currentRoom,id:uid()});return;}
    if((cmd==='cook-claim' || cmd==='cook-withdraw') && model.supper){
      const {id,dish}=model.supper;
      await update({action:'cook',id,dish,step:cmd==='cook-claim'?'claim':'withdraw'});return;
    }
    if(cmd==='cook-reset'){kitchenDraft=null;render();return;}
    if(cmd==='cook-stir'){
      if(performance.now()-kitchenDraggedAt>350){
        stirKitchen(.25);
        if(kitchenDraft?.progress===1)render();
      }
      return;
    }
    if(cmd==='cook-prepare' && kitchenDraft && !kitchenDraft.meal &&
        kitchenDraft.items.length===recipes[kitchenDraft.dish].items.length){
      const {id,dish}=kitchenDraft;
      await update({action:'cook',id,dish,previousId:kitchenDraft.previousId,step:'prepare'});return;
    }
    if(cmd==='serve' && kitchenDraft?.meal && kitchenDraft.progress===1){
      const {id,dish}=kitchenDraft;
      await update({action:'cook',id,dish,step:'serve'});return;
    }
    if(draft){
      const page=({'layout-back':({extra:'piece',replace:'piece',rotate:'piece',tune:'extra'})[draft.page]||'home',
        'layout-placed':'placed','layout-extra':'extra','layout-rotate':'rotate','layout-tune':'tune',
        'replace-mode':'replace',catalog:'add',rugs:'rugs'})[cmd];
      if(page){layoutPage(page);notice='';render();draw();return;}
    }
    if(cmd==='straighten' && draft?.items[selected]){positionPiece(selected,turned(draft.items[selected],0));render();draw();return;}
    if(cmd==='undo' && draft?.history.length){
      const old=draft.history.pop(),rug=choiceOrNone(old.rug??draft.rug.previous,currentRoom);
      const onlyRug=draft.rug.style!==rug;draft.rug.style=rug;draft.items=old.items;
      selectPiece(old.selected);layoutPage(onlyRug?'rugs':draft.items[selected]?'piece':'home');
      notice='';render();draw();return;
    }
    if(cmd==='copy' && draft?.items[selected]){if(addPiece(draft.items[selected][0],draft.items[selected]))layoutPage('piece');render();draw();return;}
    if(cmd==='flip' && draft?.items[selected] && catalog[draft.items[selected][0]].flip){const row=[...draft.items[selected]];row[3]=!row[3];positionPiece(selected,row);render();draw();return;}
    if(cmd==='remove' && draft?.items[selected]){
      rememberLayout();delete draft.items[selected];layoutPage('home');notice='已收起，可以撤销。';render();draw();return;
    }
    if(cmd==='save' && draft){
      mergeLayout();
      if(Object.keys(draft.conflicts).length){render();draw();return;}
      for(const [key,item] of Object.entries(draft.items)){
        if(sameFootprint(draft.base[key],item))continue;
        const problem=placementProblem(key,item);
        if(problem){selectPiece(key);layoutPage('piece');notice=furnitureName(item[0])+' · '+problem;render();draw();return;}
      }
      const rug=draft.rug.style!==draft.rug.previous?draft.rug:null;
      const furniture=Object.keys({...draft.base,...draft.items}).some(k=>!sameItem(draft.base[k],draft.items[k]));
      if(!furniture&&!rug){recordDraft(true);closePanel();notice='布置已同步。';render();draw();return;}
      const payload=furniture?{action:'arrange',place:currentRoom,pieces:draft.items,version:draft.version,...(rug?{rug}:{})}
        :{action:'rug',place:currentRoom,...rug};
      if(await update(payload)){
        recordDraft(true);closePanel();notice='布置已保存。';render();draw();
      }return;
    }
    if(cmd==='gallery-prev'||cmd==='gallery-next'){
      if(cmd==='gallery-next' && galleryPage*6+6>=gallery.length && galleryNext)await loadGallery(galleryNext);
      galleryPage=Math.min(Math.max(0,Math.ceil(gallery.length/6)-1),Math.max(0,galleryPage+(cmd==='gallery-prev'?-1:1)));
      delete drawer.dataset.gallery;render();return;
    }
    if(cmd==='retry-photo'){
      framePhotos.delete(framePhoto(currentRoom));syncFramePhotos();render();return;
    }
    if(cmd==='gallery-retry'){await loadGallery();return;}
    if(cmd==='frame-edit'){
      galleryChoosing=true;render();
      if(!gallery.length)await loadGallery();
      return;
    }
    if(cmd==='frame-preview'){galleryChoosing=false;render();return;}
    if(cmd==='unframe' && panel==='frame' && canEditFrame(currentRoom) &&
        await update({action:'frame',place:currentRoom,photo:null})){closePanel();render();draw();}
  }
  const roomIcons={living:'loveseat',kitchen:'range',bedroom:'bed',balcony:'flowershelf',terrace:'armchair'};
  for(const place of roomOrder){
    const {name,floor}=places[place],button=addButton(roomBar,name,false,{room:place,floor});
    button.replaceChildren(el('span',name,'house-room-caption'),el('small',floor,'house-room-floor'));
    thumb(button,'furniture',furnitureIds.indexOf(roomIcons[place]),4,atlasRows);
  }
  house.addEventListener('keydown',event=>{
    if(event.key==='Escape' && canStop()){
      event.preventDefault();stopWalking();return;
    }
    if(event.key==='Escape' && panel){
      event.preventDefault();void clickControl({command:'close'});
    }
  });
  house.addEventListener('click',event=>{const btn=event.target.closest('button');if(btn)void clickControl(btn.dataset);});
  drawer.addEventListener('pointerdown',event=>{
    const pan=event.target.closest('.cook-pan');
    if(!event.isPrimary || event.button!==0)return;
    const serve=event.target.closest('[data-command="serve"]');
    if(serve && event.pointerType==='touch'){
      kitchenServeTap={id:event.pointerId,serve,x:event.clientX,y:event.clientY};
    }
    if(!pan)return;
    kitchenPointer={id:event.pointerId,x:event.clientX,y:event.clientY,distance:0};
    pan.setPointerCapture(event.pointerId);
  });
  drawer.addEventListener('pointermove',event=>{
    const point=kitchenPointer;
    if(point?.id!==event.pointerId || !event.target.closest('.cook-pan'))return;
    const delta=Math.hypot(event.clientX-point.x,event.clientY-point.y);
    point.x=event.clientX;point.y=event.clientY;point.distance+=delta;
    if(point.distance>=9)stirKitchen(Math.min(delta,24)/240);
  });
  function endKitchenGesture(event){
    if(kitchenServeTap?.id===event.pointerId){
      const {serve,x,y}=kitchenServeTap;
      kitchenServeTap=null;
      // The touch following a captured stir gesture may have no synthesized click.
      if(event.type==='pointerup' && serve.contains(event.target) && Math.hypot(x-event.clientX,y-event.clientY)<12)
        void clickControl({command:'serve'});
    }
    if(kitchenPointer?.id!==event.pointerId)return;
    if(kitchenPointer.distance>=9)kitchenDraggedAt=performance.now();
    kitchenPointer=null;
    if(panel==='cook' && (kitchenDraft?.progress===1 || model.supper?.id!==kitchenDraft?.meal ||
        model.supper?.step!=='prepare'))requestAnimationFrame(render);
  }
  drawer.addEventListener('pointerup',endKitchenGesture);
  drawer.addEventListener('pointercancel',endKitchenGesture);
  drawer.addEventListener('lostpointercapture',endKitchenGesture);
  function hitAt(p,room=currentRoom) {
    // A stopped resident is in front of the stairs and the open doorway.
    // Their body remains tappable, the rest of the passage stays navigable.
    const sorted=[...hits].reverse().filter(h=>!draft||h.slot&&draft.items[h.slot]);
    if(draft&&selected)sorted.sort((a,b)=>Number(b.slot===selected)-Number(a.slot===selected));
    if(standingFor(model.role)||standingFor(peer()))sorted.sort((a,b)=>Number(a.id==='exit')-Number(b.id==='exit'));
    return sorted.find(h=>{
      if(h.place!==room || p.sx<h.x || p.sx>=h.x+h.w || p.sy<h.y || p.sy>=h.y+h.h)return false;
      if(h.stairs)return scenes.onStairs(p.sx,p.sy);
      return sameSilhouette(h,p.sx-h.x,p.sy-h.y);
    });
  }
  function targetAt(point,touch,room=currentRoom) {
    const hit=hitAt(point,room);
    if(hit || !touch)return hit;
    const tolerance=8/camera.scale;
    for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0]]){
      const near=hitAt({sx:point.sx+dx*tolerance,sy:point.sy+dy*tolerance},room);
      if(near)return near;
    }
  }
  function tapTarget(p,touch){
    // Take the world position at touch-down. A tracking camera can already
    // have moved by the time the same finger is released.
    const moving=!panel&&!overview&&!!(travel||motion||transition);
    const mapped=!panel&&roomAt(p);
    const place=mapped||currentRoom;
    const floor=scenes.unproject(place,p.sx,p.sy);
    const onFloor=floor.every(n=>n>=0&&n<=4);
    let hit=targetAt(p,touch,place);
    if(!travel?.crossing&&place!==currentRoom&&!overview){
      const gate=targetAt(p,touch);
      if(gate?.id==='exit'&&(gate.sign||gate.stairs||!onFloor))hit=gate;
    }
    // A broad door hit area can wrap onto the next room's walkable tiles.
    // While walking, floor taps take precedence; the small sign stays explicit.
    if(moving&&onFloor&&hit?.id==='exit'&&!hit.sign&&!hit.stairs)hit=null;
    if((moving||place!==currentRoom)&&['wardrobe','greet'].includes(hit?.id)&&!hit.slot)hit=null;
    return {place,hit,floor,moving,onFloor,mapped};
  }
  function goToTap({place,hit,floor,moving,onFloor,mapped}){
    if(hit?.id==='exit')return visit(hit.to);
    if(!hit&&!onFloor){
      if(!mapped)return;
      if(!moving)return place!==currentRoom?visit(place):undefined;
    }
    const aim={place,hit,floor:floor.map(n=>clamp(n,0,4)),moving};
    if(travel?.crossing||place!==currentRoom||standingFor(model.role)){
      return visit(place,true,aim);
    }
    if(travel){
      travel=null;floorMark=null;++intent;notice='';render();
    }
    finishTap(aim);
  }
  function finishTap({place,hit,floor,moving}){
    if(hit?.slot){
      const item=pieces(place).find(item=>item.key===hit.slot);
      if(!item||item.id!==hit.asset||item.x!==hit.point[0]||item.y!==hit.point[1]){
        notice='家具挪了位置，再点一下。';render();return;
      }
    }
    if(hit)interact(moving&&hit.id==='kitten'?{...hit,approachCat:true}:hit);
    else walk(floor);
  }
  function pinchDistance(){
    const [a,b]=Array.from(pointers.values());return Math.hypot(a.x-b.x,a.y-b.y);
  }
  function cancelDrag(){
    if(drag && draft){draft.items[drag.key]=drag.original;selectPiece(drag.previous);}
    drag=null;
  }
  function zoomAt(next,x,y){
    if(travel?.peek)return;
    const rect=canvas.getBoundingClientRect(),world=worldPoint({clientX:x,clientY:y});
    if(tracking){
      tracking.scale=clamp(next,(rect.height+4)/(scenes.bottom-scenes.top),rect.width/188);
      draw();return;
    }
    swingFocus=null;zoom=clamp(next,overview||panel?1:.56,overview||panel?3.1:2.15);
    const nextCamera=cameraTarget(rect.width,rect.height);
    panX+=x-rect.left-nextCamera.x-world.sx*nextCamera.scale;
    panY+=y-rect.top-nextCamera.y-world.sy*nextCamera.scale;
    draw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active || !model || !camera || (e.pointerType==='mouse' && e.button!==0))return;
    if(busyWithAction() || (transition&&!!panel))return;
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      cancelDrag();gesture={pinch:Math.max(1,pinchDistance()),zoom:tracking?camera.scale:zoom,moved:true};return;
    }
    if(pointers.size!==1)return;
    if(edgeTarget&&edgeTarget.trip===travel){
      const r=canvas.getBoundingClientRect();
      if(Math.abs(e.clientX-r.left-edgeTarget.cx)<40&&Math.abs(e.clientY-r.top-edgeTarget.cy)<22){
        gesture={x:e.clientX,y:e.clientY,moved:false,edge:travel,panX,panY};return;
      }
    }
    const p=worldPoint(e),tap=tapTarget(p,e.pointerType==='touch'),hit=tap.hit;
    gesture={x:e.clientX,y:e.clientY,panX,panY,previewPan:travel?.previewPan||0,moved:false,...tap};
    if(hit?.slot && panel==='decorate' && draft.items[hit.slot] && !Object.keys(draft.conflicts).length){
      const previous=selected;selectPiece(hit.slot);
      drag={previous,key:hit.slot,original:[...draft.items[hit.slot]],x:p.x,y:p.y};
      // Do not resize the sheet while a finger still owns a drag.
      notice='';draw();
    } else if(hit)draw();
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
    if(gesture.edge)return;
    if(travel?.peek){travel.previewPan=gesture.previewPan+dx;transition=null;draw();return;}
    if(travel?.crossing||tracking)return;
    if(drag && draft){
      const p=worldPoint(e),item=draft.items[drag.key];
      item[1]=clamp(Math.round(drag.original[1]+(p.x-drag.x)*100),22,378);
      item[2]=clamp(Math.round(drag.original[2]+(p.y-drag.y)*100),22,378);draw();
    }else{swingFocus=null;panX=gesture.panX+dx;panY=gesture.panY+dy;draw();}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!pointers.delete(e.pointerId))return;
    const last=gesture,finishedDrag=drag;
    if(!pointers.size)gesture=null;
    drag=null;
    if(!active || busyWithAction() || !last){draw();return;}
    if(finishedDrag && panel==='decorate' && draft){
      layoutPage('piece');
      const item=draft.items[finishedDrag.key];
      draft.items[finishedDrag.key]=finishedDrag.original;
      if(!sameItem(item,finishedDrag.original))dropPiece(finishedDrag.key,item);
      render();draw();return;
    }
    if(last.moved){draw();return;}
    if(last.edge){if(last.edge===travel)peekDestination();return;}
    if(panel==='decorate'){
      if(Object.keys(draft.conflicts).length)return;
      const p=worldPoint(e),item=draft?.items[selected];
      if(item && piecePages.has(draft.page) && !last.hit?.slot && p.x>=0 && p.x<=4 && p.y>=0 && p.y<=4){
        dropPiece(selected,[item[0],clamp(Math.round(p.x*100),22,378),clamp(Math.round(p.y*100),22,378),...item.slice(3)]);
        render();draw();
      }
      return;
    }
    if(panel){void clickControl({command:'close'});return;}
    if(overview){
      if(last.hit?.id==='wardrobe'){openPanel('wardrobe');return;}
      if(last.hit?.id==='greet'&&model.positions[peer()]===currentRoom){interact(last.hit);return;}
      if(last.onFloor&&last.mapped){
        if(last.place===currentRoom){showRoom(currentRoom);finishTap(last);}
        else void goToTap(last);
      }else if(last.mapped)void visit(last.mapped);
      return;
    }
    void goToTap(last);
  });
  function cancelPointer(e) {
    if(!pointers.delete(e.pointerId))return;
    cancelDrag();gesture=null;draw();
  }
  canvas.addEventListener('pointercancel',cancelPointer);
  canvas.addEventListener('lostpointercapture',cancelPointer);
  canvas.addEventListener('wheel',e=>{
    if(!model || !camera || travel || transition)return;e.preventDefault();zoomAt(zoom*Math.exp(-e.deltaY*.0015),e.clientX,e.clientY);
  },{passive:false});
  function switchActivity(next,platform='') {
    const bundledIOS=next===true && platform==='ios' && standalone && window.location.protocol==='file:';
    next=bundledIOS?'native-session':typeof next==='string' && /^[A-Za-z0-9_-]{43}$/.test(next)?next:'';
    if(next===credential && platform===nativePlatform)return;
    stereo.stop();kitten.clear();deviceTarget=null;swingFocus=null;
    residentTicket++;residentSignature='';readyModels=false;modelError='';otherTransfers.clear();facing.clear();occupants.clear();
    cancelAnimationFrame(frame);clearTimeout(ambientTimer);
    if(!next){for(const slot of ['1','2'])window.HomeResidents?.drop(slot);}
    if(!closeEditorAfterChoice && active && next!==credential && dirtyEditor())recordDraft();
    ++generation;++intent;++galleryTicket;
    clearTimeout(timer);if(poll)poll.abort();poll=null;writing=false;
    clearTimeout(arrivalTimer);motionFlight?.controller.abort();motionFlight=null;motion=null;floorMark=null;actionEffect=null;travel=null;stepWrite=null;
    active=!!next;credential=next;nativePlatform=platform;controls.disabled=false;
    seatOffer=null;flowerRequest=null;model=null;framePhotos.clear();trails={};notice='';
    kitchenDraft=null;kitchenPointer=null;kitchenServeTap=null;kitchenDraggedAt=-Infinity;
    camera=tracking=null;overviewWide=false;roomFocusX=viewerX=feetY=null;focusSpan=0;overview=true;currentRoom='living';transition=null;zoom=1;panX=panY=0;pointers.clear();gesture=null;closePanel();tools.replaceChildren();render();draw();
    if(active)void read();
  }
  if(standalone)window.heartHomeNative=(token,platform)=>switchActivity(token,['ios','android'].includes(platform)?platform:'');
  else window.addEventListener('heart-home-visibility',e=>{let token='';try{if(e.detail?.visible)token=localStorage.getItem('heart-note-session');}catch{}switchActivity(token);});
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){stereo.stop();if(poll)poll.abort();}else if(active){render();draw();drawWardrobePreview();void read();}});
  const assets=[furniture,...Object.values(houseArt)], opening=house.querySelector('.house-opening');
  const ready=new Set(),failed=new Set();
  function openingState(){
    const sceneReady=readyModels;
    const value=ready.size+Number(!!model && sceneReady),finished=value===assets.length+1;
    opening.classList.toggle('entered',finished);
    opening.setAttribute('aria-hidden',String(finished));opening.querySelector('progress').max=assets.length+1;opening.querySelector('progress').value=value;
    const problem=!!modelError || failed.size>0 || (!model && !!notice);
    opening.querySelector('button').hidden=!problem;
    opening.querySelector('p').textContent=modelError?modelError:failed.size?'有素材未能载入':notice && !model?'正在重新连接小家…':
      ready.size<assets.length?'准备房间和家具…':model?(readyModels?'欢迎回家':'正在加载 3D 人物…'):'正在取回你们的布置…';
  }
  function track(img){
    const source=img.src;
    const loaded=async()=>{
      try{if(img.decode)await img.decode();if(img.src!==source)return;ready.add(img);failed.delete(img);}
      catch{if(img.src===source)failed.add(img);}
      draw();openingState();
    };
    img.onload=loaded;img.onerror=()=>{failed.add(img);openingState();};
    if(img.complete){if(img.naturalWidth)void loaded();else img.onerror();}
  }
  function retryLoad(){
    for(const img of [...failed]){failed.delete(img);const url=new URL(img.src);url.searchParams.set('r',Date.now());img.src=url.href;track(img);}
    if(modelError){residentSignature='';prepareResidents();}
    if(active && !poll)void read();openingState();
  }
  assets.forEach(track);

  if(window.ResizeObserver)new ResizeObserver(()=>{
    house.style.setProperty('--editing-inset',Math.max(0,drawer.offsetHeight+parseFloat(getComputedStyle(controls).paddingBottom)-28)+'px');
    if(active && (activityFocus||house.classList.contains('is-decorating')))draw();
  }).observe(controls);
  const resizeScene=()=>{
    draw();
    const tabs=drawer.querySelector('.wardrobe-tabs');
    if(tabs)tabs.dispatchEvent(new Event('scroll'));
    drawWardrobePreview();
  };
  if(window.ResizeObserver)new ResizeObserver(resizeScene).observe(canvas);
  window.addEventListener('resize',resizeScene);
  render();draw();
})();
