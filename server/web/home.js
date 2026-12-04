'use strict';

(() => {
  const target = document.querySelector('[data-heart-home]');
  if (!target) return;
  const W = 600, H = 580, tileX = 33, tileY = 30, floorTop = 116;
  const places = {
    bedroom: { name: '卧室', at: [0, 0], rug: ['#c3c6d9','#f1e7da'] },
    kitchen: { name: '厨房', at: [4, 0], rug: ['#c7a09f','#fff0d9'] },
    living: { name: '客厅', at: [0, 4], rug: ['#aebdd3','#f4e8d8'] },
    balcony: { name: '阳台', at: [4, 4], rug: ['#d5b8bd','#f8eada'] },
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

  target.innerHTML = `
    <div class="little-house">
      <div class="house-stage">
        <canvas width="${W}" height="${H}" aria-label="俯视小屋，可用下方房间按钮进入房间"></canvas>
      </div>
      <header class="house-head">
        <div><h2>我们的小家</h2><p class="house-room-location" aria-live="polite"></p></div>
        <div class="house-view-actions">
          <button type="button" data-command="wardrobe" aria-pressed="false">换造型</button>
          <button type="button" data-command="overview" aria-pressed="true">拉近看看</button>
        </div>
      </header>
      <section class="house-controls">
        <div class="house-status" role="status"></div>
        <div class="house-tools">
          <button type="button" data-command="light">开灯</button>
          <button type="button" data-command="decorate" aria-pressed="false">布置</button>
          <button type="button" data-command="invite">邀请对方</button>
          <button type="button" data-command="water">给花浇水</button>
        </div>
        <div class="house-drawer" hidden></div>
        <nav class="house-rooms" aria-label="房间"></nav>
      </section>
    </div>`;
  const canvas = target.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const roomBar = target.querySelector('.house-rooms');
  const drawer = target.querySelector('.house-drawer');
  const status = target.querySelector('.house-status');
  const location = target.querySelector('.house-room-location');
  const house = target.querySelector('.little-house');
  const prop = (name) => target.querySelector(`[data-command="${name}"]`);
  let active = false;
  let credential = '';
  let nativePlatform = '';
  let model = null;
  let currentRoom = 'living';
  let panel = '';
  let slot = 'seat';
  let timer;
  let updating = false;
  let generation = 0;
  let loading = false;
  let frame;
  let avatarSlide = {};
  let refreshNotice = '';
  let dragging = null;
  let suppressClickUntil = 0;
  let overview = true;
  let pan = null;
  let offset = [0, 0];
  let camera = { x: 0, y: 0, scale: 1 };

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

  function floorPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const screenX = (event.clientX-rect.left-camera.x)/camera.scale;
    const screenY = (event.clientY-rect.top-camera.y)/camera.scale;
    const a = (screenX-300)/tileX;
    const b = (screenY-floorTop)/tileY;
    const x = (a+b)/2, y = (b-a)/2;
    const chosen = Object.keys(places).find((key) => {
      const [u,v] = places[key].at;
      return x>=u && x<u+4 && y>=v && y<v+4;
    });
    return {chosen,x,y,screenX,screenY};
  }

  function floorClick(event) {
    if (!model || updating || performance.now()<suppressClickUntil) return;
    const {chosen} = floorPoint(event);
    if (chosen && chosen !== currentRoom) void visit(chosen);
  }

  function moveFurniture(place, key, x, y) {
    const item=model.furniture[place][key]?.[0];
    const taken=Object.entries(model.furniture[place]).some(([other,entry])=>other!==key && entry?.[1]===x && entry?.[2]===y);
    if (taken) { status.textContent='这一格已经有家具了，换个位置吧。'; return; }
    if (item) void update({action:'furnish',place,slot:key,item,x,y});
  }

  function polygon(points, fill, outline) {
    ctx.beginPath();
    points.forEach(([x,y], index) => index ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function segment(a,b,color,width = 1) {
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }

  function floor() {
    const tone=['#eacea8','#edd1ae','#efd5b4','#e9caa3','#f0d6b7','#ebcda6'];
    for(let row=0;row<20;row++) {
      const y=row*.4;
      const joints=[0,.7+(row%4)*.35,2.5+(row%3)*.4,4.25+(row%2)*.5,6.3+(row%3)*.33,8];
      for(let i=0;i<joints.length-1;i++) {
        const x=joints[i],right=joints[i+1];
        polygon([project(x,y),project(right,y),project(right,y+.4),project(x,y+.4)],tone[(row*3+i*5)%tone.length],'#caa88770');
        segment(project(x+.05,y+.13),project(right-.06,y+.13),'#fff3de78',.65);
        segment(project(x+.14,y+.29),project(right-.1,y+.29),'#ad80500f',.65);
      }
    }
  }

  function fabric(room, id, selected, lit) {
    const [x,y] = room.at;
    const [cx,cy]=project(x+1.95,y+1.9);
    if (id!=='kitchen') {
      ctx.save(); ctx.translate(cx,cy);
      ctx.rotate(-.045);
      ctx.scale(1,.68);
      const width=id==='living'?90:70, height=id==='living'?56:45;
      for (const [margin,color] of [[0,room.rug[0]],[5,room.rug[1]],[12,room.rug[0]+'51']]) {
        ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(0,0,width-margin,height-margin,0,0,2*Math.PI);ctx.fill();
      }
      ctx.fillStyle=room.rug[1];
      for (let i=0;i<16;i++){ const a=i*Math.PI/8;ctx.beginPath();ctx.arc((width-8)*Math.cos(a),(height-9)*Math.sin(a),2.2,0,2*Math.PI);ctx.fill(); }
      ctx.restore();
    }
    if (lit) {
      const [cx,cy] = project(x+2,y+2);
      ctx.save();
      ctx.translate(cx,cy);
      ctx.scale(1,.55);
      const glow=ctx.createRadialGradient(0,0,0,0,0,96);
      glow.addColorStop(0,'#fff4ad9c'); glow.addColorStop(1,'#fff4ad00');
      ctx.fillStyle=glow; ctx.fillRect(-96,-96,192,192);
      ctx.restore();
    }
    if (selected && panel==='decorate') {
      polygon([project(x+.10,y+.10),project(x+3.9,y+.10),project(x+3.9,y+3.9),project(x+.10,y+3.9)],'#ffffff10','#a8486870');
    }
  }

  function wall(x,y,dx,dy,color) {
    const height=101;
    polygon([project(x,y),project(x+dx,y+dy),project(x+dx,y+dy,height),project(x,y,height)], color, '#a87d73');
    polygon([project(x,y),project(x+dx,y+dy),project(x+dx,y+dy,9),project(x,y,9)], '#bf907a', '#a87d73');
    segment(project(x,y,height),project(x+dx,y+dy,height),'#c49b7c',7);
    segment(project(x,y,height+3),project(x+dx,y+dy,height+3),'#f5d9b2',1.7);
    for(let i=1;i<5;i++) segment(project(x+dx*i/5,y+dy*i/5,11),project(x+dx*i/5,y+dy*i/5,27),'#b08a8788',.8);
    segment(project(x,y,28),project(x+dx,y+dy,28),'#c9a1968c',2.3);
  }

  function windowPane(x,y,dx,dy) {
    const top=82, bottom=35;
    polygon([project(x,y,top),project(x+dx,y+dy,top),project(x+dx,y+dy,bottom),project(x,y,bottom)], '#b9cbe5', '#a88477');
    segment(project(x+dx*.5,y+dy*.5,top),project(x+dx*.5,y+dy*.5,bottom),'#fff7e6',4);
    segment(project(x,y,58),project(x+dx,y+dy,58),'#fff7e6',4);
    segment(project(x,y,bottom),project(x+dx,y+dy,bottom),'#ba8d78',4);
  }

  function framePicture(x,y,dx,dy,altitude,color) {
    polygon([project(x,y,altitude),project(x+dx,y+dy,altitude),project(x+dx,y+dy,altitude-22),project(x,y,altitude-22)], '#a87965','#a87965');
    const px=x+dx*.13,py=y+dy*.13;
    polygon([project(px,py,altitude-2),project(x+dx*.87,y+dy*.87,altitude-2),project(x+dx*.87,y+dy*.87,altitude-20),project(px,py,altitude-20)],color);
    const [cx,cy]=project(x+dx*.53,y+dy*.53,altitude-11);
    ctx.fillStyle='#f2c4ab';ctx.beginPath();ctx.arc(cx,cy-2,3,0,2*Math.PI);ctx.fill();
    segment([cx,cy],[cx-1,cy+5],'#777c90',1.2);
  }

  function furnitureAt(place, id, column, row) {
    const [a,b]=places[place].at;
    return { q:a+.78+column*1.13, r:b+.82+row*1.02, id, type:'furniture' };
  }

  function avatarPosition(role, place) {
    const [x,y] = places[place].at;
    return [x+2.05+(role==='1' ? -.28 : .35),y+2.68+(role==='1' ? .30 : .06)];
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
    if (nativePlatform === 'ios') return role === model.role ? '超超' : '萱萱';
    if (nativePlatform === 'android') return role === model.role ? '萱萱' : '超超';
    return role === '1' ? '超超' : '萱萱';
  }

  function draw(at = performance.now()) {
    if (!ctx) return;
    const bounds=canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const pixelRatio=Math.min(3,window.devicePixelRatio||1);
    const displayWidth=Math.round(bounds.width*pixelRatio), displayHeight=Math.round(bounds.height*pixelRatio);
    if(canvas.width!==displayWidth || canvas.height!==displayHeight){canvas.width=displayWidth;canvas.height=displayHeight;}
    ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality='high';
    const gradient=ctx.createLinearGradient(0,0,bounds.width,bounds.height);
    gradient.addColorStop(0,'#fff7ea'); gradient.addColorStop(.55,'#f8e4dc'); gradient.addColorStop(1,'#e8e2f3');
    ctx.fillStyle=gradient; ctx.fillRect(0,0,bounds.width,bounds.height);
    const scale=overview ? Math.min(bounds.width/540,(bounds.height-132)/635) : Math.max(bounds.width/410,bounds.height/520);
    const [u,v]=places[currentRoom].at;
    const focus=overview ? [300,316] : project(u+1.8,v+1.8,20);
    const x=bounds.width*.5-focus[0]*scale+offset[0], y=bounds.height*.47-focus[1]*scale+offset[1];
    camera={x,y,scale};
    ctx.translate(x,y); ctx.scale(scale,scale);
    ctx.fillStyle='#4c375027'; ctx.beginPath(); ctx.ellipse(302,448,242,172,0,0,Math.PI*2); ctx.fill();
    polygon([project(0,8),project(8,8),project(8,8,-15),project(0,8,-15)], '#b88a78','#a67b70');
    polygon([project(8,8),project(8,0),project(8,0,-15),project(8,8,-15)], '#a7797b','#956c75');
    floor();
    for (const [id,room] of Object.entries(places)) fabric(room,id,id===currentRoom,!!model?.lights[id]);
    wall(0,0,8,0,'#f2e3d6'); wall(0,0,0,8,'#ecd6cb');
    windowPane(4.15,0,2.45,0); windowPane(0,4.82,0,2.52);
    framePicture(1.22,0,.65,0,76,'#bdc6d8');framePicture(2.16,0,.54,0,65,'#d9b6a4');
    framePicture(0,2.44,0,.66,66,'#bec7d9');
    if (!model) return;
    const objects = [];
    for (const [place, slots] of Object.entries(model.furniture)) {
      for (const [key,item] of Object.entries(slots)) {
        if (item && !(dragging?.moved && dragging.place===place && dragging.key===key)) objects.push(furnitureAt(place, ...item));
      }
    }
    let moving=false;
    for (const [role,room] of Object.entries(model.positions)) {
      if (!model.paired && role !== model.role) continue;
      const [endX,endY] = avatarPosition(role,room);
      const slide=avatarSlide[role];
      let q=endX,r=endY;
      if (slide) {
        const t = Math.min(1,(at-slide.start)/420);
        if (t<1) {
          moving=true;
          const eased=1-Math.pow(1-Math.max(0,t),3);
          q=slide.x+(endX-slide.x)*eased;
          r=slide.y+(endY-slide.y)*eased;
        } else delete avatarSlide[role];
      }
      objects.push({q,r,role,id:model.avatars[role],type:'avatar'});
    }
    objects.sort((a,b)=>a.q+a.r-b.q-b.r);
    for (const item of objects) {
      const [x,y]=project(item.q,item.r);
      if (item.type==='furniture') {
        sprite(furniture,furnitureIds.indexOf(item.id),4,3,x,y+10,furnitureSize(item.id));
      } else {
        ctx.fillStyle='#55415b39'; ctx.beginPath(); ctx.ellipse(x,y+1,13,5,0,0,Math.PI*2); ctx.fill();
        if (!sprite(people,item.id,3,2,x,y+3,69)) rectangleLabel(item.role===model.role?'我':'对方',x,y-13);
        rectangleLabel(memberName(item.role),x,y-61,item.role===model.role?'#8e3553':'#53547e');
      }
    }
    if (dragging?.moved) {
      const {screenX,screenY,chosen,x,y}=dragging.point;
      if (chosen===dragging.place) {
        const [startX,startY]=places[chosen].at;
        const col=Math.min(2,Math.floor((x-startX)*.75)), row=Math.min(2,Math.floor((y-startY)*.75));
        const cell=furnitureAt(chosen,dragging.id,col,row);
        polygon([project(cell.q-.41,cell.r-.41),project(cell.q+.41,cell.r-.41),project(cell.q+.41,cell.r+.41),project(cell.q-.41,cell.r+.41)],'#ffffff8a','#a05883');
      }
      ctx.save(); ctx.globalAlpha=.75;
      sprite(furniture,furnitureIds.indexOf(dragging.id),4,3,screenX,screenY+15,furnitureSize(dragging.id));
      ctx.restore();
    }
    if (moving && active) frame=requestAnimationFrame(draw);
  }

  function furnitureSize(id) {
    return ['bed','loveseat','daybed'].includes(id) ? 122 : ['range','bookcase','dining'].includes(id) ? 106 : 86;
  }

  function view(next) {
    if (!next || (model && next.revision<model.revision)) return;
    if (model) for (const [role, place] of Object.entries(next.positions)) {
      if (model.positions[role]!==place) {
        const [x,y]=avatarPosition(role,model.positions[role]);
        avatarSlide[role]={x,y,start:performance.now()};
      }
    }
    if (!model) currentRoom=next.positions[next.role];
    model=next;
    renderControls();
    cancelAnimationFrame(frame);
    draw();
  }

  function thumb(button, kind, index, columns, rows) {
    const image=document.createElement('span');
    image.className=`house-thumb ${kind}`;
    image.style.backgroundPosition=`${(index%columns)*100/(columns-1)}% ${Math.floor(index/columns)*100/(rows-1)}%`;
    image.style.backgroundSize=`${columns*100}% ${rows*100}%`;
    image.setAttribute('aria-hidden','true');
    button.prepend(image);
  }

  function renderDrawer() {
    drawer.hidden=!panel;
    house.classList.toggle('house-editing', panel==='decorate');
    prop('decorate').setAttribute('aria-pressed',String(panel==='decorate'));
    prop('wardrobe').setAttribute('aria-pressed',String(panel==='wardrobe'));
    if (!panel || !model) { drawer.replaceChildren(); return; }
    const content=document.createDocumentFragment();
    if (panel==='wardrobe') {
      const grid=document.createElement('div');
      grid.className='house-picks wardrobe';
      styles.forEach((name,avatar)=>{
        const item=addButton(grid,name,model.avatars[model.role]===avatar,{avatar});
        thumb(item,'person',avatar,3,2);
      });
      content.append(grid);
    } else {
      const position=model.furniture[currentRoom][slot];
      const select=document.createElement('div');
      select.className='house-slots';
      for (const [key,category] of Object.entries(categories)) addButton(select,category.name,slot===key,{slot:key});
      content.append(select);
      const choices=document.createElement('div');
      choices.className='house-picks furnishings';
      for (const [id,name] of categories[slot].items) {
        const item=addButton(choices,name,position?.[0]===id,{item:id});
        thumb(item,'furniture',furnitureIds.indexOf(id),4,3);
      }
      content.append(choices);
      if (position) {
        const arrangement=document.createElement('div');
        arrangement.className='house-arrangement';
        const grid=document.createElement('div');
        grid.className='house-grid';
        grid.setAttribute('aria-label','选择家具位置');
        for(let row=0;row<3;row++) for(let cell=0;cell<3;cell++){
          const point=addButton(grid,((position[1]===cell && position[2]===row) ? '●':'·'), position[1]===cell && position[2]===row,{spot:`${cell},${row}`});
          point.setAttribute('aria-label',`第 ${row+1} 行第 ${cell+1} 格`);
        }
        const caption=document.createElement('p');
        caption.textContent='在屋里拖家具，或点格子摆放';
        const remove=addButton(arrangement,'收起这件',false,{item:'none'});
        arrangement.prepend(caption,grid);
        content.append(arrangement);
      }
    }
    drawer.replaceChildren(content);
  }

  function renderControls() {
    const own = model?.role;
    const peer = own === '1' ? '2' : '1';
    const peerPresent = model?.paired && model.positions[peer] === currentRoom;
    location.textContent = model ? `${places[currentRoom].name}${peerPresent ? ` · ${memberName(peer)}也在` : ''}` : '';
    if (!model) status.textContent=refreshNotice || '正在开门…';
    else if (refreshNotice) status.textContent=refreshNotice;
    else if (model.invite) {
      const recent = Date.now()-Date.parse(model.invite.at) < 15*60*1000;
      status.textContent = recent ? (model.invite.by===own ? `已邀请对方去${places[model.invite.place].name}坐坐` : `对方请你去${places[model.invite.place].name}坐坐`) : `我们浇了 ${model.careTotal} 次花`;
    } else status.textContent = `我们浇了 ${model.careTotal} 次花`;
    for (const button of roomBar.children) {
      button.setAttribute('aria-pressed',String(currentRoom===button.dataset.room));
      button.disabled=!model;
    }
    for (const key of ['light','decorate','invite','water','wardrobe']) prop(key).disabled=!model;
    if (!model) return;
    prop('light').textContent = model.lights[currentRoom] ? '关灯' : '开灯';
    prop('invite').disabled = !model.paired;
    prop('water').textContent=model.wateredToday ? '今天已浇水' : '给花浇水';
    prop('water').disabled=model.wateredToday;
    renderDrawer();
  }

  function schedule() {
    clearTimeout(timer);
    if (active && credential && !document.hidden) timer=setTimeout(read,2600);
  }

  async function request(action, session) {
    const headers = { Authorization:`Bearer ${session}`,Accept:'application/json' };
    if (action) headers['Content-Type']='application/json';
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),9000);
    try {
      const response = await fetch('/heart-note/api/home',{
        method:action ? 'POST':'GET', body:action ? JSON.stringify(action):undefined,
        headers, cache:'no-store', credentials:'omit', signal:controller.signal
      });
      const payload=await response.json();
      if (!response.ok) throw new Error(payload.error || 'home_connection');
      return payload;
    } finally { clearTimeout(timeout); }
  }

  async function read() {
    if (!active || !credential || loading) return;
    const stamp=generation, session=credential;
    loading=true;
    try {
      const next=await request(null,session);
      if (stamp===generation) {
        if (!refreshNotice || refreshNotice==='小家正在重连…') refreshNotice='';
        if (!model || next.revision!==model.revision || next.today!==model.today || next.paired!==model.paired) view(next);
        else if (status.textContent==='小家正在重连…') renderControls();
      }
    } catch {
      if (stamp===generation) { refreshNotice='小家正在重连…'; renderControls(); }
    } finally {
      if (stamp===generation) { loading=false; schedule(); }
    }
  }

  async function update(action) {
    if (!active || !model || updating) return;
    updating=true;
    const stamp=generation;
    try {
      const result=await request(action,credential);
      if (stamp===generation) {
        refreshNotice='';
        view(result);
      }
    } catch (error) {
      if (stamp===generation) {
        refreshNotice=error.message==='house_cell_occupied' ? '这一格已经有家具了，换个位置吧。' : '没能同步，等一下再试。';
        renderControls();
      }
    } finally {
      if (stamp===generation) { updating=false; schedule(); }
    }
  }

  async function visit(room) {
    if (updating || !model) return;
    currentRoom=room;
    offset=[0,0];
    renderControls();
    draw();
    if (model.positions[model.role]!==room) await update({ action:'move',place:room });
  }

  function validToken(value) { return typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : ''; }
  function getWebToken() { try { return validToken(localStorage.getItem('heart-note-session')); } catch { return ''; } }
  function switchActivity(next) {
    if ((!next && !active) || (next===credential && active)) return;
    if (next && credential!==next) {
      model=null; panel=''; currentRoom='living'; refreshNotice=''; avatarSlide={};
    }
    active=Boolean(next);
    if (active) credential=next;
    generation++;
    clearTimeout(timer);
    loading=false; updating=false;
    if (active) { renderControls(); draw(); void read(); }
  }

  for (const [place, data] of Object.entries(places)) addButton(roomBar,data.name,false,{room:place});
  canvas.addEventListener('click',floorClick);
  canvas.addEventListener('pointerdown',(event)=>{
    if (updating || !model || !event.isPrimary) return;
    if (panel!=='decorate') {
      pan={pointer:event.pointerId,x:event.clientX,y:event.clientY,offset:[...offset],moved:false};
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    const point=floorPoint(event);
    const candidates=Object.entries(model.furniture[currentRoom]).filter(([,item])=>item).map(([key,item])=>{
      const piece=furnitureAt(currentRoom,...item);
      const [x,y]=project(piece.q,piece.r);
      return {key,piece,x,y};
    }).sort((a,b)=>b.y-a.y);
    const hit=candidates.find(({piece,x,y})=>Math.abs(point.screenX-x)<furnitureSize(piece.id)*.43 && point.screenY<y+14 && point.screenY>y-furnitureSize(piece.id)*.91);
    if (!hit) return;
    slot=hit.key;
    dragging={place:currentRoom,key:hit.key,id:hit.piece.id,pointer:event.pointerId,start:point,point,moved:false};
    canvas.setPointerCapture(event.pointerId);
    renderDrawer();
  });
  canvas.addEventListener('pointermove',(event)=>{
    if(pan?.pointer===event.pointerId){
      const dx=event.clientX-pan.x,dy=event.clientY-pan.y;
      if(Math.hypot(dx,dy)>5 || pan.moved){
        pan.moved=true;
        offset=[Math.max(-420,Math.min(420,pan.offset[0]+dx)),Math.max(-420,Math.min(420,pan.offset[1]+dy))];
        draw();
      }
      return;
    }
    if (dragging?.pointer!==event.pointerId) return;
    dragging.point=floorPoint(event);
    dragging.moved ||= Math.hypot(dragging.point.screenX-dragging.start.screenX,dragging.point.screenY-dragging.start.screenY)>8;
    if(dragging.moved) draw();
  });
  function endDrag(event, cancelled) {
    if(pan?.pointer===event.pointerId){
      if(pan.moved) suppressClickUntil=performance.now()+350;
      pan=null;
      return;
    }
    if (dragging?.pointer!==event.pointerId) return;
    const {place,key,moved}=dragging;
    dragging=null;
    suppressClickUntil=performance.now()+500;
    if (moved && !cancelled) {
      const {chosen,x,y}=floorPoint(event);
      if (chosen===place) {
        const [u,v]=places[place].at;
        moveFurniture(place,key,Math.min(2,Math.floor((x-u)*.75)),Math.min(2,Math.floor((y-v)*.75)));
      }
    }
    draw();
  }
  canvas.addEventListener('pointerup',(event)=>endDrag(event,false));
  canvas.addEventListener('pointercancel',(event)=>endDrag(event,true));
  house.addEventListener('click',(event)=>{
    const action=event.target.closest('button');
    if (!action) return;
    const data=action.dataset;
    if (data.command==='overview') {
      overview=!overview; offset=[0,0];
      action.textContent=overview?'拉近看看':'看全屋';
      action.setAttribute('aria-pressed',String(overview));
      draw();
      return;
    }
    if (!model) return;
    if (data.room) { void visit(data.room); return; }
    if (data.command==='decorate' || data.command==='wardrobe') {
      panel=panel===data.command?'':data.command;
      renderDrawer();
      if (panel) drawer.scrollIntoView({block:'nearest',behavior:'instant'});
    } else if (data.command==='light') void update({action:'light',place:currentRoom,on:!model.lights[currentRoom]});
    else if (data.command==='water') void update({action:'water'});
    else if (data.command==='invite') {
      const bytes=Array.from(crypto.getRandomValues(new Uint8Array(18)),(value)=>value.toString(16).padStart(2,'0')).join('');
      void update({action:'invite',place:currentRoom,id:bytes});
    }
    else if (data.slot) { slot=data.slot; renderDrawer(); }
    else if (data.avatar!==undefined) void update({action:'avatar',avatar:Number(data.avatar)});
    else if (data.item) {
      const position=model.furniture[currentRoom][slot];
      const defaults={seat:[0,1],table:[1,0],accent:[0,0]};
      const taken=new Set(Object.entries(model.furniture[currentRoom]).flatMap(([key,entry])=>key===slot || !entry ? [] : [entry.slice(1).join(',')]));
      const open=[defaults[slot], ...Array.from({length:9},(_,index)=>[index%3,Math.floor(index/3)])];
      const [x,y]=position?.slice(1) || open.find((cell)=>!taken.has(cell.join(',')));
      void update({action:'furnish',place:currentRoom,slot,item:data.item==='none'?null:data.item,x,y});
    } else if (data.spot) {
      const [x,y]=data.spot.split(',').map(Number);
      moveFurniture(currentRoom,slot,x,y);
    }
  });
  furniture.onload = people.onload = () => { if(active) draw(); };
  if(window.ResizeObserver) new ResizeObserver(()=>draw()).observe(canvas);
  else window.addEventListener('resize',()=>draw());
  if (standalone) window.heartHomeNative = (token, platform = '') => {
    const next = validToken(token);
    const supportedPlatform = platform === 'ios' || platform === 'android' ? platform : '';
    if (next && nativePlatform !== supportedPlatform) {
      nativePlatform = supportedPlatform;
      if (active && next === credential) { renderControls(); draw(); }
    }
    switchActivity(next);
  };
  else window.addEventListener('heart-home-visibility',(event)=>switchActivity(event.detail?.visible ? getWebToken() : ''));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) clearTimeout(timer);
    else if(active) void read();
  });
  renderControls();
  draw();
})();
