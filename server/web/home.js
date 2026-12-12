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
  const categories = {
    seat: { name: '座椅与床', items: [['loveseat','雾蓝沙发'],['armchair','杏色软椅'],['bed','奶油木床'],['daybed','蜜桃躺椅']] },
    table: { name: '桌子与柜台', items: [['coffee','圆木茶几'],['dining','餐桌'],['desk','奶油书桌'],['range','蓝色橱柜']] },
    accent: { name: '小摆件', items: [['lamp','杏色灯'],['plant','蓝盆绿植'],['flowers','桌花'],['bookcase','矮书柜']] }
  };
  const styles = ['雾蓝毛衣','杏桃背带裙','奶油连帽衫','淡紫开衫','杏色夹克','紫贝雷帽'];
  const wardrobe=window.HomeWardrobe;
  const rugNames={daisy:'雏菊',indigo:'靛蓝',sage:'青格',none:'不铺'};
  let rugChoice=null;
  const fixtureFinishes={oak:'暖橡木',cream:'奶油白',sage:'鼠尾草绿'};
  const fixtureKey=(from,to)=>[from,to].sort().join('-');
  const furnitureIds = Object.values(categories).flatMap(({items}) => items.map(([id]) => id));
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
  const cottage=new Image();
  cottage.src='home-shell.webp';
  const scenes=window.HeartScenes;
  const portraitCottage=new Image();
  let portraitReady=false;
  const wideCottage=new Image();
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
  // Overview hotspots use the 500 × 750 cutaway illustration.
  const rooms = {
    bedroom:{mark:[183,204],focus:[190,204,242],floor:[112,222,45,-4,-6,11],
      areas:[[[70,155],[307,144],[310,249],[75,277]]]},
    kitchen:{mark:[114,375],focus:[113,395,198],floor:[85,389,33,-4,-6,26],
      areas:[[[28,311],[198,279],[206,458],[60,506],[21,461]]]},
    living:{mark:[322,350],focus:[327,374,225],floor:[247,378,48,-4,-9,24],
      areas:[[[199,273],[469,263],[482,449],[329,480],[173,514],[201,451]]]},
    balcony:{mark:[321,610],focus:[259,615,233],floor:[236,612,43,-7,-25,22],
      areas:[[[24,520],[300,496],[483,466],[499,706],[244,744],[27,705]]]},
    terrace:{mark:[409,202],focus:[395,218,170],floor:[325,221,38,-5,-3,11],
      areas:[[[310,155],[485,144],[492,254],[328,271]]]},
  };
  // Each 500 × 900 close-up maps the shared 0–4 floor grid to its own artwork.
  const interiors = {
    living:{floor:[80,465,84,-4,-7,69],frame:[327,336],light:[110,346],entry:[269,477]},
    kitchen:{floor:[98,505,79,-5,-9,61],light:[170,346],entry:[273,505]},
    bedroom:{floor:[85,486,84,-4,-8,65],light:[111,367],entry:[265,483]},
    balcony:{floor:[86,499,83,-5,-8,62],entry:[291,455]},
  };
  const frameSpots = {
    living:{overview:[367,319,40,31],detail:[329,333,104,78],point:[2.57,.58],
      wideOverview:[751,427,52,41],wideDetail:[648,267,103,79],widePoint:[2.25,.62],
      chainOverview:[916,449,61,47],chainDetail:[672,289,110,83],chainPoint:[2.3,.68],wood:'#744923',gold:'#d5aa60'},
    bedroom:{overview:[227,174,38,29],detail:[122,385,100,75],point:[.6,.5],
      wideOverview:[406,238,52,41],wideDetail:[884,330,140,104],widePoint:[3.58,.58],
      chainOverview:[545,235,61,46],chainDetail:[799,298,152,110],chainPoint:[2.44,.43],wood:'#705242',gold:'#d1ad79'},
    balcony:{overview:[395,571,39,31],detail:[394,419,105,78],point:[3.52,.7],
      wideOverview:[678,688,52,42],wideDetail:[769,507,126,96],widePoint:[2.58,.64],
      chainOverview:[192,614,67,52],chainDetail:[725,396,146,110],chainPoint:[2.35,.85],wood:'#61533b',gold:'#cdb47b'},
  };
  const wideRooms = {
    bedroom:{mark:[519,278],focus:[527,286,450],floor:[249,270,119,1,-10,20],
      areas:[[[193,175],[706,156],[784,256],[779,351],[204,350]]],
      gates:{living:{path:[[733,284],[772,314],[790,355]],surface:[[708,264],[730,257],[774,285],[810,344],[788,358],[765,320]]}}},
    kitchen:{mark:[205,506],focus:[194,525,329],floor:[99,540,49,-4,-5,20],
      areas:[[[58,389],[307,376],[330,624],[54,612]]]},
    living:{mark:[522,454],focus:[536,513,455],floor:[355,525,99,-5,-7,26],
      areas:[[[303,395],[840,363],[865,572],[770,652],[319,641]]],
      gates:{bedroom:{path:[[775,554],[796,509],[812,436],[806,345],[768,283]],
        surface:[[724,563],[754,539],[780,469],[792,392],[777,315],[753,289],[785,282],[833,333],[863,444],[854,564],[785,579]]}}},
    balcony:{mark:[761,723],focus:[731,737,532],floor:[473,722,88,-6,-36,34],
      areas:[[[283,645],[758,618],[1050,616],[1176,697],[1196,893],[178,898]]]},
    terrace:{mark:[900,285],focus:[917,302,250],floor:[817,264,47,-3,-3,18],
      areas:[[[797,182],[1005,176],[1018,339],[820,341]]]},
  };
  const chainRooms = {
    balcony:{mark:[174,620],focus:[171,613,305],floor:[64,566,62,0,-4,31],
      areas:[[[22,433],[292,411],[316,595],[294,734],[37,797]]]},
    kitchen:{mark:[463,528],focus:[458,562,355],floor:[320,577,73,-1,-4,32],
      areas:[[[312,395],[611,390],[640,704],[331,733]]],
      gates:{balcony:{opening:[301,447,333,605],arch:true},living:{opening:[574,447,615,585],arch:true,hinge:'right'}}},
    living:{mark:[813,561],focus:[828,580,430],floor:[630,581,122,-4,-8,32],
      areas:[[[616,393],[1171,405],[1170,709],[638,748]]],
      gates:{bedroom:{path:[[1036,683],[1045,633],[1057,582],[1064,518],[1052,458],[1020,405]],
        surface:[[980,687],[967,654],[1002,618],[1026,551],[1026,489],[1002,445],[953,397],[974,380],[1044,414],[1084,472],[1113,558],[1123,679],[1088,703]]}}},
    bedroom:{mark:[704,286],focus:[729,302,495],floor:[435,293,136,-1,-7,19],
      areas:[[[418,159],[885,133],[952,221],[950,381],[425,382]]],
      gates:{terrace:{opening:[895,181,980,341],arch:true,double:true}}},
    terrace:{mark:[1070,280],focus:[1063,288,230],floor:[980,230,42,13,-4,17],
      areas:[[[981,152],[1189,150],[1179,358],[979,391]]]},
  };
  // Every walkway links consecutive rooms. Coordinates remain on the saved 0–4 floor grid.
  const catalog=window.HeartGeometry.pieces;
  const seatFronts=new Image();
  const passages=Object.fromEntries(Object.entries(window.HeartGeometry.doors).map(([room, doors])=>[
    room,Object.fromEntries(Object.entries(doors).map(([to,xy])=>[to,xy.map(value=>value/100)]))
  ]));
  const wideInteriors = {
    living:{floor:[93,528,251,-3,-7,74],light:[706,269],entry:[597,513],
      gates:{bedroom:{path:[[854,510],[879,464],[924,408],[968,333],[1005,265],[1040,187],[1080,108]],
          surface:[[806,483],[811,437],[853,418],[875,357],[912,305],[949,251],[988,190],[1027,122],[1060,81],[1114,96],[1097,155],[1066,222],[1033,295],[985,369],[943,440],[900,527]]},
        kitchen:{opening:[49,146,192,473],arch:true}}},
    kitchen:{floor:[106,522,255,-14,-4,76],light:[472,305],entry:[640,526],
      gates:{living:{opening:[1044,205,1179,457],arch:true,hinge:'right'},balcony:{opening:[29,207,136,602],arch:true}}},
    bedroom:{floor:[202,526,188,18,-10,69],light:[411,356],entry:[576,554],
      gates:{living:{path:[[969,787],[1045,787],[1113,773],[1150,755],[1176,734]],
          surface:[[1054,790],[1199,791],[1199,719],[1128,720],[1107,741],[1074,748]]},
        terrace:{opening:[28,219,167,683],arch:true,double:true}}},
    balcony:{floor:[160,523,237,4,-12,76],entry:[601,566],
      gates:{kitchen:{opening:[897,265,986,402],arch:true,hinge:'right'}}},
    terrace:{floor:[138,535,235,-4,-13,76],entry:[620,535],
      gates:{bedroom:{opening:[50,224,190,525],arch:true}}},
  };
  const chainInteriors={...wideInteriors};
  chainInteriors.living={floor:[115,552,249,-4,-6,71],light:[733,294],entry:[600,557],fire:[837,394],
    gates:{kitchen:{opening:[34,163,222,543],sill:-55,arch:true},
      bedroom:{path:[[896,563],[920,519],[946,461],[973,404],[1002,350],[1038,282],[1072,215],[1090,151],[1083,99]],
        surface:[[784,566],[805,514],[866,482],[900,426],[937,367],[971,310],[1005,252],[1040,186],[1067,109],[1116,90],[1114,156],[1103,237],[1064,310],[1021,394],[988,463],[981,534],[1020,572],[1004,589]]}}};
  chainInteriors.balcony={floor:[153,535,245,-3,-7,74],entry:[707,567],
    gates:{kitchen:{opening:[929,177,1154,519],arch:true,hinge:'right',sill:11}}};
  chainInteriors.bedroom={floor:[246,530,229,2,-10,71],entry:[650,589],light:[727,369],
    gates:{living:{path:[[309,737],[264,753],[221,767],[167,779],[95,788],[31,796]],
        surface:[[14,739],[80,713],[192,715],[258,718],[279,732],[266,761],[218,786],[173,799],[96,811],[8,810]]},
      terrace:{opening:[950,162,1120,560],arch:true,hinge:'right',sill:53}}};
  chainInteriors.terrace={floor:[167,559,231,-4,-13,69],entry:[620,548],
    gates:{bedroom:{opening:[81,179,232,629],arch:true,sill:-65}}};
  const roomImages=Object.fromEntries(Object.keys(interiors).map(place=>[place,new Image()]));
  const wideRoomImages=Object.fromEntries(roomOrder.map(place=>[place,new Image()]));
  const chainRoomImages=Object.fromEntries(roomOrder.map(place=>[place,new Image()]));
  const chainCottage=new Image();
  const interiorReady=new Set(), wideInteriorReady=new Set();
  const chainInteriorReady=new Set(), roomArtReady={};
  let wideOverviewReady=false, chainOverviewReady=false, overviewSettled=false;
  const nav = window.HeartFloor;
  target.innerHTML = `
    <div class="little-house">
      <section class="house-opening" role="status" aria-live="polite">
        <div class="opening-card"><div class="opening-window" aria-hidden="true"><i></i></div>
        <h2>正在打开小家</h2><p>准备房间和家具…</p><progress max="5" value="0" aria-label="小家加载进度"></progress>
        <button type="button" data-command="retry" hidden>重新加载</button></div></section>
      <header class="house-head">
        <div class="house-room-name">
          <button type="button" data-command="overview" aria-label="返回小家全景" title="返回全景" hidden>
            <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#ffefc9" d="M5 15 L16 5 27 15V27H5Z"/><path fill="#da886e" d="M2 14 16 2 30 14 28 18 16 8 4 18Z"/><path fill="#8bb097" d="M12 27V20a4 4 0 0 1 8 0v7Z"/></svg>
          </button>
          <h2>小家</h2>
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
      <fieldset class="house-controls" aria-label="小家操作">
        <div class="house-status" role="status"></div>
        <div class="house-tools"></div>
        <div class="house-drawer" role="region" aria-labelledby="house-sheet-title" hidden></div>
        <nav class="house-rooms" aria-label="房间"></nav>
      </fieldset>
    </div>`;
  const canvas=target.querySelector('canvas'), screen=canvas.getContext('2d');
  const blendLayer=document.createElement('canvas');
  let ctx=screen, drawingCamera=null;
  const house=target.querySelector('.little-house'), roomBar=target.querySelector('.house-rooms');
  const controls=target.querySelector('.house-controls');
  const drawer=target.querySelector('.house-drawer'), status=target.querySelector('.house-status');
  const heading=target.querySelector('.house-room-name h2'), tools=target.querySelector('.house-tools');
  const prop=name=>target.querySelector(`[data-command="${name}"]`);
  let entering=false, active=false, credential='', nativePlatform='', generation=0, model=null;
  let currentRoom='living', overview=true, panel='', slot='seat', notice='';
  let camera=null, transition=null, frame=0, hits=[], trails={}, drag=null;
  let selected='seat', ambientTimer=0;
  const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let quietMotion=false;
  try{quietMotion=localStorage.getItem('heart-home-quiet')==='1';}catch{}
  const reduced={get matches(){return quietMotion || systemMotion.matches;}};
  let zoom=1, panX=0, panY=0, gesture=null, overviewView=null, roomFocusX=null;
  const pointers=new Map();

  let timer=0, poll=null, writing=false, intent=0;
  let motion=null, motionFlight=null, arrivalTimer=0, floorMark=null, actionEffect=null;
  let travel=null;
  let draft=null, wardrobeDraft=null, wardrobeTab='hat';
  let noteText='', reply=null, noteKey='', olderNotes=[], moreNotes=false;
  let gallery=[], galleryNext=null, galleryBusy=false, galleryError='', galleryChoosing=false;
  const framePhotos=new Map();
  let seatOffer=null, flowerRequest=null;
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
    return projectFloor(place,drawingCamera,x,y,z);
  }
  function projectFloor(place,scene,x,y,z=0) {
    const [ox,oy,xx,xy,yx,yy]=floorFor(place,scene);
    return [ox+x*xx+y*yx,oy+x*xy+y*yy-z];
  }
  function floorFor(place,scene) {
    if(scene?.mode==='interior')return interiorGeometry(scene)[place].floor;
    return overviewGeometry(scene)[place].floor;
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

  const fixturePaint={
    oak:{wood:'#a06b39',light:'#d1a170',dark:'#664220',metal:'#f1cc85',stair:'#b77d4c'},
    cream:{wood:'#e9d8b8',light:'#f9efd8',dark:'#98805c',metal:'#a47542',stair:'#f5dfaa'},
    sage:{wood:'#809365',light:'#acb991',dark:'#4c593a',metal:'#f1ce84',stair:'#819362'},
  };
  function fixtureStyle(from,to) {
    const value=model?.fixtures?.[fixtureKey(from,to)];
    return Object.prototype.hasOwnProperty.call(fixturePaint,value)?value:'oak';
  }
  function gateFor(scene,from,to) {
    if(!scene.wide)return null;
    const place=(scene.mode==='interior'?interiorGeometry(scene):overviewGeometry(scene))[from];
    const gate=place.gates?.[to];
    if(gate?.stairs){
      const structure=travel?.fixture?.type || model?.stairType || 'solid';
      const stair=scenes.stairs[from][structure] || scenes.stairs[from].solid;
      return {...gate,stair,path:stair.path};
    }
    return gate || null;
  }
  function gatePosition(gate) {
    if(gate.path)return gate.path[0];
    const [left,,,bottom]=gate.opening;
    return [(left+gate.opening[2])/2,bottom-Math.abs(gate.sill || 0)/2];
  }
  function doorSilhouette(w,h,arch,sill=0) {
    const left=h-Math.max(0,sill),right=h+Math.min(0,sill);
    ctx.beginPath();
    ctx.moveTo(0,left);ctx.lineTo(0,arch?h*.22:0);
    if(arch)ctx.quadraticCurveTo(0,0,w/2,0);
    else ctx.lineTo(w,0);
    if(arch)ctx.quadraticCurveTo(w,0,w,h*.22);
    ctx.lineTo(w,right);ctx.closePath();
  }
  function drawDoorLeaf(gate,style,openness) {
    const [left,top,right,bottom]=gate.opening,w=right-left,h=bottom-top;
    const hinge=gate.hinge==='right'?-1:1;
    const hingeX=hinge===1?left:right;
    const angle=openness*1.55;
    const leaves=gate.double?2:1;
    // Sample the painted paneled leaf, rather than a second door frame, from the bedroom plate.
    const material=wideRoomImages.bedroom;
    const painted=material.complete && material.naturalWidth>0;
    if(gate.arch && openness>0){
      ctx.save();ctx.translate(left,top);doorSilhouette(w,h,true,gate.sill);ctx.clip();
      const shade=ctx.createLinearGradient(0,0,0,h);
      shade.addColorStop(0,'#39251a44');shade.addColorStop(1,'#2d211c00');
      ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);ctx.restore();
    }
    ctx.save();ctx.translate(left,top);doorSilhouette(w,h,gate.arch,gate.sill);ctx.clip();ctx.translate(-left,-top);
    for(let index=0;index<leaves;index++){
      const panelW=w/leaves, side=index===0?hinge:-hinge;
      const attachment=index===0?hingeX:side===1?left:right;
      ctx.save();
      ctx.translate(attachment,top);
      ctx.transform(side*Math.cos(angle),Math.sin(angle)*.08,0,1,0,0);
      doorSilhouette(panelW,h,gate.arch && leaves===1);ctx.clip();
      if(painted){
        const scale=material.naturalWidth/1440;
        ctx.drawImage(material,1264*scale,306*scale,83*scale,204*scale,0,0,panelW,h);
        ctx.globalCompositeOperation=style==='cream'?'screen':style==='sage'?'color':'soft-light';
        ctx.fillStyle=fixturePaint[style].wood;
        ctx.globalAlpha=style==='oak'?.43:.55;
        ctx.fillRect(0,0,panelW,h);
        ctx.restore();
        continue;
      }
      const palette=fixturePaint[style];
      const stain=ctx.createLinearGradient(0,0,panelW,0);
      stain.addColorStop(0,palette.dark);stain.addColorStop(.11,palette.wood);
      stain.addColorStop(.84,palette.wood);stain.addColorStop(1,palette.dark);
      ctx.fillStyle=stain;ctx.fillRect(0,0,panelW,h);
      ctx.strokeStyle=palette.light;ctx.globalAlpha=.68;
      ctx.lineWidth=Math.max(.7,panelW*.018);
      for(const fraction of [.14,.39,.65,.88]){
        const x=fraction*panelW;
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();
      }
      ctx.globalAlpha=1;
      for(const [offset,height] of [[.23,.32],[.63,.26]]){
        const x=panelW*.13,y=h*offset,span=panelW*.73,rise=h*height;
        ctx.strokeStyle=palette.dark;ctx.strokeRect(x,y,span,rise);
        ctx.strokeStyle=palette.light;ctx.strokeRect(x+2,y+2,span-4,rise-4);
      }
      const knob=panelW*.81, knobY=h*.58, radius=Math.max(1.5,panelW*.054);
      ctx.fillStyle=palette.dark;ctx.beginPath();ctx.arc(knob+1,knobY+1,radius+1,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=palette.metal;ctx.beginPath();ctx.arc(knob,knobY,radius,0,Math.PI*2);ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function doorAmount(portal,now){
    if(!portal)return 0;
    if(reduced.matches)return 1;
    const t=clamp((now-portal.start)/portal.duration,0,1);
    return portal.arriving?1-ease(clamp((t-.55)/.43,0,1)):ease(clamp(t/.43,0,1));
  }
  function paintedGates(place,now) {
    if(!drawingCamera.wide)return;
    const geometry=(drawingCamera.mode==='interior'?interiorGeometry(drawingCamera):overviewGeometry(drawingCamera))[place];
    for(const [to,gate] of Object.entries(geometry.gates || {})){
      if(drawingCamera.layered){
        const portal=[travel?.arrival,travel?.departure].find(step=>step?.from===place && step.to===to);
        const style=portal?travel.fixture.style:fixtureStyle(place,to);
        if(gate.stairs){
          const stair=gateFor(drawingCamera,place,to).stair;
          scenes.stairLayer(ctx,stair,style,false);
          if(!portal)scenes.stairLayer(ctx,stair,style,true);
        }else{
          const amount=doorAmount(portal,now);
          scenes.doorLayer(ctx,gate,style,amount,'back');
          scenes.doorLayer(ctx,gate,style,amount,'frame');
        }
        continue;
      }
      const style=fixtureStyle(place,to),palette=fixturePaint[style];
      if(gate.surface){
        if(style==='oak')continue;
        ctx.save();
        ctx.globalCompositeOperation=style==='cream'?'screen':'color';
        ctx.globalAlpha=style==='cream'?.38:.53;
        polygon(gate.surface,palette.stair);
        ctx.restore();
      }else if(gate.opening){
        const portal=[travel?.arrival,travel?.departure].find(step=>step?.from===place && step.to===to);
        const progress=portal?clamp((now-portal.start)/portal.duration,0,1):0;
        const amount=portal?(portal.arriving?1-ease(clamp((progress-.66)/.30,0,1)):ease(clamp((progress-.10)/.49,0,1))):0;
        drawDoorLeaf(gate,style,.77+amount*.23);
      }
    }
  }
  function passageAvatar(avatar,x,y,size,face,stride,alpha=1,lean=0,role=null,pose='walk') {
    ctx.save();
    ctx.globalAlpha*=alpha;
    ctx.translate(x,y);
    ctx.fillStyle='#49322538';
    ctx.beginPath();
    ctx.ellipse(0,0,size*.19,size*.05,0,0,Math.PI*2);
    ctx.fill();
    ctx.rotate(reduced.matches?0:stride*.055+face*lean);
    const look=wardrobe.resolve(model,role);
    wardrobe.draw(ctx,{...look,avatar},0,0,size,pose,face,reduced.matches?0:stride);
    ctx.restore();
  }
  function drawTravelPortal({from,to,point,standPoint=point,progress,avatar,role,arriving=false},now) {
    const stand=floorPixel(from,...standPoint);
    const gate=gateFor(drawingCamera,from,to);
    const stairs=!!gate?.path;
    const exit=gate?gatePosition(gate):floorPixel(from,...point);
    const waypoints=stairs?[stand,...gate.path]:[stand,exit,[exit[0],exit[1]-20]];
    const cross=stairs?progress:arriving?clamp(progress/.53,0,1):clamp((progress-.43)/.57,0,1);
    const t=arriving?1-cross:cross;
    const scaled=t*(waypoints.length-1), index=Math.min(waypoints.length-2,Math.floor(scaled));
    const start=waypoints[index],end=waypoints[index+1],step=ease(scaled-index);
    const [x,y]=[start[0]+(end[0]-start[0])*step,start[1]+(end[1]-start[1])*step];
    const size=standingSize(drawingCamera)*sceneSpriteScale(drawingCamera)*(1-t*(stairs?.08:.18));
    const stride=cross>0 && cross<1?Math.sin(now/(stairs?83:66)):0;
    const face=(end[0]<start[0]?-1:1)*(arriving?-1:1);
    const latch=stairs?0:Math.sin(Math.PI*clamp((progress-(arriving?.66:.08))/.30,0,1));
    ctx.save();
    if(!stairs && gate?.opening && t>.55){
      const [left,top,right,bottom]=gate.opening;
      ctx.translate(left,top);doorSilhouette(right-left,bottom-top,gate.arch,gate.sill);ctx.clip();ctx.translate(-left,-top);
    }
    passageAvatar(avatar,x+face*latch*3,y-latch,size,face,stride,1-clamp((t-.88)/.12,0,1),latch*.10,role,stairs?((from==='living')!==arriving?'up':'down'):'walk');
    ctx.restore();
    if(drawingCamera.layered && gate){
      const style=travel.fixture.style;
      if(gate.stairs)scenes.stairLayer(ctx,gate.stair,style,true);
      else if(t>.53){
        const amount=doorAmount(arriving?travel.arrival:travel.departure,now);
        scenes.doorLayer(ctx,gate,style,amount,'front');
        scenes.doorLayer(ctx,gate,style,amount,'frame');
      }
    }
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

  const pieceSize=id=>catalog[id].size;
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
  function roomExits(place) {
    return Object.entries(passages[place]).map(([to,point])=>{
      const direction=place==='living' && to==='bedroom'?'上楼去':place==='bedroom' && to==='living'?'下楼去':'去';
      return [to,direction+places[to].name,point];
    });
  }
  function makeDraft(){
    const base=cloneLayout(furnishings(currentRoom));
    return {place:currentRoom,base,items:cloneLayout(base),version:model.layoutVersions?.[currentRoom]||0,
      catalog:false,history:[],conflicts:{}};
  }
  function placementProblem(key,item) {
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
  function makeTrail(path, now, face=1) {
    let duration=0;
    const corners=path.points.map((point,index)=>{
      if(index) {
        const previous=path.points[index-1];
        duration+=Math.hypot(point[0]-previous[0],point[1]-previous[1])*315;
      }
      return {point,at:duration};
    });
    return {corners,start:now,end:now+duration,face};
  }
  function sample(role,now) {
    const trail=trails[role];
    if(!trail) return {point:anchor(role),moving:false,face:1};
    const {corners,start,end}=trail;
    const elapsed=Math.max(0,now-start);
    const next=corners.findIndex(({at})=>at>elapsed);
    if(now>=end || next<1) return {point:corners[corners.length-1].point,moving:false,face:trail.face};
    const a=corners[next-1],b=corners[next];
    const dx=b.point[0]-a.point[0],dy=b.point[1]-a.point[1],progress=(elapsed-a.at)/(b.at-a.at);
    trail.face=dx<dy?-1:1;
    return {point:[a.point[0]+dx*progress,a.point[1]+dy*progress],moving:true,face:trail.face};
  }
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  function desiredScene() {
    if(overview && portraitReady)return {mode:'overview',place:null,wide:true,layered:true};
    if(!overview && scenes?.plates[currentRoom])return {mode:'interior',place:currentRoom,wide:true,layered:true};
    if(overview)return {mode:'overview',place:null,wide:chainOverviewReady || wideOverviewReady,chain:chainOverviewReady};
    const chain=chainInteriorReady.has(currentRoom),wide=chain || wideInteriorReady.has(currentRoom);
    const mode=wide || interiorReady.has(currentRoom)?'interior':'fallback';
    return {mode,place:currentRoom,wide:mode==='fallback'?chainOverviewReady || wideOverviewReady:wide,
      chain:mode==='fallback'?chainOverviewReady:chain};
  }
  function interiorGeometry(scene) {
    return scene?.layered?scenes.interiors:scene?.chain?chainInteriors:scene?.wide?wideInteriors:interiors;
  }
  function overviewGeometry(scene) {
    return scene?.layered?scenes.overview:scene?.chain?chainRooms:scene?.wide?wideRooms:rooms;
  }
  function sameScene(a,b) {
    return !!a && a.mode===b.mode && a.place===b.place && a.wide===b.wide && a.chain===b.chain && a.layered===b.layered;
  }
  function dimensions(scene) {
    if(scene.layered && scene.mode==='overview')return [960,1440];
    if(scene.layered && scene.mode==='interior')return [1200,1070];
    return scene.wide?[1200,900]:[500,scene.mode==='interior'?900:750];
  }
  function sceneSpriteScale(scene) {
    return scene.mode==='interior'?(scene.wide?2.48:1.48):scene.wide?1.33:1;
  }
  function standingSize(scene) {
    return scene.mode==='interior'?72:49;
  }
  function frameScene(scene,w,h,scale,cx,cy,dx=0,dy=0) {
    const [imageWidth,imageHeight]=dimensions(scene);
    const bx=w/2-cx*scale,by=h/2-cy*scale;
    const axis=(base,offset,view,image)=>image>view?clamp(base+offset,view-image,0):(view-image)/2;
    const x=axis(bx,dx,w,imageWidth*scale),y=axis(by,dy,h,imageHeight*scale);
    return {...scene,scale,x,y,panX:x-bx,panY:y-by,w,h};
  }
  function cameraTarget(w,h,scene=desiredScene()) {
    const [imageWidth,imageHeight]=dimensions(scene);
    if(panel==='rugs' && scene.mode==='interior'){
      const [x,y]=projectFloor(currentRoom,scene,2,2.45);
      const scale=Math.min(w/(scene.wide?805:320),h/470);
      return frameScene(scene,w,h,scale,x,y-75,panX,panY);
    }
    if(panel==='decorate' && scene.mode!=='overview' && draft){
      const corners=[[0,0],[0,4],[4,0],[4,4]].map(([x,y])=>projectFloor(draft.place,scene,x,y));
      const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys)-72,bottom=Math.max(...ys)+12;
      const scale=Math.min(w/(right-left+16),Math.max(60,h-64)/(bottom-top))*zoom;
      const cx=(right+left)/2,cy=(top+bottom)/2;
      return frameScene(scene,w,h,scale,cx,cy,panX,panY);
    }
    if(scene.mode==='overview' && scene.layered){
      // Fit the union of the five room openings (including their captions) above the toolbar.
      const regions=Object.values(scenes.overview).flatMap(room=>room.areas.flat());
      const xs=regions.map(p=>p[0]),ys=regions.map(p=>p[1]);
      const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
      const scale=Math.min(w/(r-l+28),Math.max(1,h-142)/(b-t+40))*zoom;
      return frameScene(scene,w,h,scale,(l+r)/2,(t+b)/2+18,panX,panY);
    }
    const cover=Math.max(w/imageWidth,h/imageHeight),fit=Math.min(w/imageWidth,h/imageHeight);
    const base=w>h*1.2?Math.min(cover,fit*1.24):cover;
    const focus=scene.mode==='interior'&&scene.wide?roomFocusX:null;
    const [cx,cy,span]=scene.mode==='fallback'?overviewGeometry(scene)[scene.place].focus:[focus??imageWidth/2,imageHeight/2,imageWidth];
    const normalScale=scene.mode==='fallback'?Math.max(base,Math.min(w/span,h/290)):base;
    const result=frameScene(scene,w,h,normalScale*zoom,cx,cy,panX,panY);
    panX=result.panX;panY=result.panY;
    return result;
  }
  function entryFrame(scene,other,w,h) {
    if(scene.mode==='overview'){
      if(!other.place)return scene;
      const [x,y,span]=overviewGeometry(scene)[other.place].focus;
      const scale=Math.max(scene.scale*1.22,Math.min(w/(span*.85),h/275));
      return frameScene(scene,w,h,scale,x,y);
    }
    if(scene.mode==='interior'){
      const step=[travel?.arrival,travel?.departure].find(candidate=>candidate?.from===scene.place);
      const gate=step && gateFor(scene,step.from,step.to);
      const [x,y]=gate?gatePosition(gate):step?projectFloor(scene.place,scene,...step.point):
        interiorGeometry(scene)[scene.place].entry;
      return frameScene(scene,w,h,scene.scale*1.14,x,y);
    }
    return scene;
  }
  const ease=(t)=>t*t*(3-2*t);
  function cameraBetween(from,to,t,w,h) {
    const p=ease(t);
    const scale=from.scale*Math.pow(to.scale/from.scale,p);
    const lerp=(a,b)=>a+(b-a)*p;
    const center=(size,key)=>lerp((size/2-from[key])/from.scale,(size/2-to[key])/to.scale);
    return frameScene(from,w,h,scale,center(w,'x'),center(h,'y'));
  }
  function animateCamera() {
    const to=desiredScene();
    const from=camera;
    if(entering){transition=null;draw();return;}
    if(from && !sameScene(from,to) && !reduced.matches){
      let snapshot=null;
      if(transition){
        snapshot=document.createElement('canvas');
        snapshot.width=canvas.width;snapshot.height=canvas.height;
        snapshot.getContext('2d').drawImage(canvas,0,0);
      }
      const passage=!!(travel?.arrival && from.place && to.place && from.place!==to.place);
      transition={from,to,snapshot,passage,start:performance.now(),duration:passage?690:620};
    }else if(!transition || !sameScene(transition.to,to))transition=null;
    draw();
  }
  function worldPoint(event) {
    const rect=canvas.getBoundingClientRect();
    const sx=(event.clientX-rect.left-camera.x)/camera.scale,sy=(event.clientY-rect.top-camera.y)/camera.scale;
    const [ox,oy,xx,xy,yx,yy]=floorFor(currentRoom,camera), det=xx*yy-xy*yx;
    return {sx,sy,x:((sx-ox)*yy-(sy-oy)*yx)/det,y:(xx*(sy-oy)-xy*(sx-ox))/det};
  }
  function zone(id,x,y,w,h,point,slot) {
    hits.push({id,x,y,w,h,point,slot});
  }
  function framePhoto(place) {
    return (model?.frames?model.frames[place]:place==='living'?model?.frame:null) || null;
  }
  function drawPhotoFrame(place,detail) {
    const config=frameSpots[place];
    if(!config || (drawingCamera.layered && !detail && !framePhoto(place)))return;
    const newFrame=detail?scenes?.frameSpots[place]:[...(scenes?.overview[place].mark || [0,0]),45,32];
    const [x,y,w,h]=drawingCamera.layered?newFrame:drawingCamera.chain?(detail?config.chainDetail:config.chainOverview):drawingCamera.wide?
      (detail?config.wideDetail:config.wideOverview):(detail?config.detail:config.overview);
    const border=detail?7:3, margin=border+2;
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
    }else if(portraitReady && !framePhoto(place)){
      // A tiny painted view of the cottage until the couple chooses a photograph.
      const sw=portraitCottage.naturalWidth,sh=sw*innerH/innerW;
      ctx.drawImage(portraitCottage,0,0,sw,sh,-innerW/2,-innerH/2,innerW,innerH);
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
    if(drawingCamera.mode!=='overview')
      zone('frame',x-w/2-5,y-h/2-5,w+10,h+10,drawingCamera.chain && config.chainPoint?config.chainPoint:
        detail && drawingCamera.wide?config.widePoint:config.point);
  }
  function wallObject(place) {
    const detail=drawingCamera.mode==='interior'?interiorGeometry(drawingCamera)[place]:null;
    if(place!=='balcony' && place!=='terrace'){
      const [lx,ly]=detail?.light || floorPixel(place,.78,0,45);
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
  function drawFloorMark(place,now) {
    if(floorMark?.room!==place || drawingCamera.mode==='overview' || panel==='decorate')return false;
    const {point,at,end,blocked,hit}=floorMark, until=Math.max(at+420,end+460);
    if(now>=until)return false;
    const [x,y]=floorPixel(place,...point);
    const pulse=reduced.matches?0:Math.sin(Math.min(1,(now-at)/300)*Math.PI);
    ctx.save();
    ctx.globalAlpha=Math.min(1,(until-now)/210);
    ctx.translate(x,y);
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
  function drawRoom(place,now) {
    const local=(x,y,z=0)=>floorPixel(place,x,y,z);
    const detailed=drawingCamera.mode!=='overview';
    const spriteScale=sceneSpriteScale(drawingCamera);
    paintedGates(place,now);
    if(model?.rugs && drawingCamera.layered){
      const [,,xx,xy,yx,yy]=floorFor(place,drawingCamera);
      const style=panel==='rugs' && place===currentRoom?rugChoice.style:model.rugs[place];
      scenes.paintRug(ctx,style,local(2,2.45),[xx,xy],[yx,yy]);
    }
    if(detailed && drawingCamera.layered)
      scenes.lightRoom(ctx,place,houseLight(),model?.lights[place],dimensions(drawingCamera)[1]);
    drawPhotoFrame(place,drawingCamera.mode==='interior');
    if(detailed){wallObject(place);drawPlacement(place);}
    let moving=drawFloorMark(place,now);
    const objects=pieces(place).map(p=>({...p,type:'piece',depth:local(p.x,p.y)[1]}));
    const seats=objects.filter(p=>p.slot==='seat');
    if(seats.length && !seatFronts.src)seatFronts.src='home-seat-fronts.webp';
    const cookSpot=place==='kitchen' && (objects.find(p=>p.id==='range') || objects.find(p=>p.slot==='table'));
    if(model) for(const [role,roomId] of Object.entries(model.positions)) {
      if(roomId!==place || (role!==model.role && !model.paired) ||
          (!reduced.matches && role===travel?.role &&
            (travel.departure?.from===place || travel.arrival?.from===place)))continue;
      const pos=sample(role,now), [x,y]=pos.point;
      const actor=motion?.role===role && motion.room===place?
        (motion.saved?motion.action:null):model.actors?.[role];
      let seat=null;
      if(!pos.moving && ['sit','sleep'].includes(actor?.pose)){
        seat=actor.seat?seats.find(p=>p.key===actor.seat):
          [...seats].sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
      }
      objects.push({role,...pos,x,y,type:'actor',actor,seat,depth:(seat?seat.depth:local(x,y)[1])+.3+(seat && role==='2'?.015:0)});
    }
    for(const seat of seats){
      if(objects.some(obj=>obj.seat===seat))objects.push({...seat,type:'front',depth:seat.depth+.5});
    }
    objects.sort((a,b)=>a.depth-b.depth || String(a.key||a.role).localeCompare(String(b.key||b.role)));
    const actorPoints={};
    for(const obj of objects) {
      const [x,y]=local(obj.x,obj.y);
      if(obj.type==='front'){
        ctx.save();ctx.translate(x,y);if(obj.flip)ctx.scale(-1,1);
        sprite(seatFronts,furnitureIds.indexOf(obj.id),4,1,0,3,pieceSize(obj.id)*spriteScale);
        ctx.restore();continue;
      }
      if(obj.type==='piece') {
        const plant=obj.id==='plant' || obj.id==='flowers';
        const growth=plant?Math.min(1,(model?.careTotal || 0)/12):0;
        const size=pieceSize(obj.id)*(1+growth*.26)*spriteScale;
        const flip=obj.flip;
        ctx.save();ctx.translate(x,y);ctx.fillStyle='#62422932';ctx.beginPath();ctx.ellipse(0,0,size*.32,size*.08,-.12,0,Math.PI*2);ctx.fill();
        const focused=detailed && !panel && currentRoom===place && (
          gesture?.hit?.slot===obj.key || (motion?.hit?.slot===obj.key && motion.room===place && motion.ticket===intent));
        if(focused){
          ctx.strokeStyle='#fff4ce';ctx.lineWidth=2.4;ctx.stroke();
        }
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
        if(obj.id==='lamp' && model?.lights[place]) {
          const ly=y-size*.53,radius=size*.51;
          const glow=ctx.createRadialGradient(x,ly,0,x,ly,radius);
          glow.addColorStop(0,'#ffe7a391');glow.addColorStop(1,'#ffe2a300');
          ctx.fillStyle=glow;ctx.fillRect(x-radius,ly-radius,radius*2,radius*2);
        }
        if(plant && growth>.3){
          for(let i=0;i<Math.ceil(growth*6);i++){
            const a=i*2.4;
            ctx.fillStyle=i%2?'#dda5ac':'#fff1bc';ctx.beginPath();
            ctx.arc(x+Math.cos(a)*size*.18,y-size*.46+Math.sin(a)*6,1.75,0,2*Math.PI);ctx.fill();
          }
        }
        const target=pieceTarget(place,obj);
        const action=target.id;
        if(obj===cookSpot)renderSupper(place,x,y,size);
        hits.push({...target,x:x-size/2,y:y+3-size,w:size,h:size,flipped:flip});
        if(action==='notes' && model?.notes.length && detailed) {
          polygon([[x-6,y-16],[x+4,y-17],[x+6,y-12],[x-4,y-11]],'#fff1b1','#ba9b72');
        }
      } else {
        const pose=obj.moving?'walk':obj.actor?.pose || 'idle';
        moving ||= obj.moving;
        const seated=obj.seat;
        const seatBase=seated?local(seated.x,seated.y):[x,y];
        const seatsForPiece=seated?catalog[seated.id].seats:[];
        const offset=seatsForPiece.length?seatsForPiece[seatsForPiece.length===1?0:Number(obj.role)-1]:[0,0];
        const bedRest=pose==='sleep' && seated && catalog[seated.id].rest;
        const bedFlip=seated?.flip?-1:1;
        const px=seated?seatBase[0]+offset[0]*pieceSize(seated.id)*spriteScale*(seated.flip?-1:1):x;
        const py=seated?seatBase[1]+3-offset[1]*pieceSize(seated.id)*spriteScale:y;
        actorPoints[obj.role]=[px,py];
        ctx.save();ctx.translate(px,py);
        const away=obj.role!==model.role && !model.online?.includes(obj.role);
        if(away) ctx.globalAlpha=.82;
        const size=bedRest?pieceSize(seated.id)*spriteScale*bedRest.scale:
          (seated?(detailed?56:47):standingSize(drawingCamera))*spriteScale;
        ctx.save();
        if(bedRest)ctx.rotate(bedRest.slope*bedFlip);
        ctx.fillStyle=bedRest?'#67493838':'#533f572d';ctx.beginPath();
        ctx.ellipse(0,1,bedRest?size*.39:size*.16,bedRest?size*.049:size*.032,0,0,Math.PI*2);ctx.fill();
        ctx.restore();
        const stride=reduced.matches?0:Math.sin(now/74), bounce=obj.moving?Math.abs(stride):0;
        const bob=reduced.matches?0:obj.moving?-bounce*3:Math.sin(now/620+Number(obj.role))*.55;
        if(obj.moving && !reduced.matches && bounce<.56){
          ctx.fillStyle='rgba(255,240,212,'+(.52-bounce*.7)+')';
          ctx.beginPath();ctx.ellipse(-obj.face*8,0,3.3,1.45,0,0,Math.PI*2);ctx.fill();
        }
        ctx.save();
        if(obj.moving && !reduced.matches){
          ctx.rotate(obj.face*.037+stride*.045);ctx.scale(1.025-bounce*.045,.97+bounce*.064);
        }
        if(bedRest)ctx.rotate(bedRest.slope*bedFlip);
        const facing=bedRest?bedRest.facing*bedFlip:seated?-bedFlip:(obj.face<0?-1:1);
        wardrobe.draw(ctx,wardrobe.resolve(model,obj.role),0,bedRest?0:2+bob,size,pose,facing,obj.moving?stride:0);
        ctx.restore();
        if(detailed) {
          if(!panel && !obj.moving){
            const headY=py-size*(bedRest?.56:seated?.90:1);
            const headX=px+(bedRest?bedRest.facing*bedFlip*(-size*.22):0);
            zone(obj.role===model.role?'wardrobe':'greet',headX-size*.23,headY-16,
              size*.46,16+size*(seated?.39:.86),[obj.x,obj.y]);
          }
          const label=pose==='sleep'?' · zZ':pose==='wave'?' · ♡':'';
          ctx.translate(bedRest?bedRest.facing*bedFlip*(-size*.22):seated?(obj.role==='1'?-5:5):0,
            -size*(bedRest?.56:seated?.90:1));
          const labelScale=clamp(.78/drawingCamera.scale,.65,1.55);
          ctx.scale(labelScale,labelScale);rectangleLabel(memberName(obj.role)+label,0,0);
        }
        ctx.restore();
      }
    }
    if(detailed && panel!=='decorate')for(const [to,label,point] of roomExits(place)){
      const gate=gateFor(drawingCamera,place,to);
      const [x,y]=gate?gatePosition(gate):local(...point);
      const {x:left,scale,w}=drawingCamera;
      const caption='↗ '+label, captionScale=.84/scale;
      ctx.save();
      ctx.font='bold 15px sans-serif';
      const halfWidth=Math.max(22/scale,(ctx.measureText(caption).width+17)*captionScale/2);
      const margin=halfWidth+6/scale,visibleX=clamp(x,-left/scale+margin,(w-left)/scale-margin);
      if(Math.abs(visibleX-x)>52/scale){ctx.restore();continue;}
      // Move a doorway caption beside a resident standing on the threshold.
      const occupied=Object.values(actorPoints).some(([px,py])=>
        Math.abs(px-visibleX)<halfWidth+40 && y>=py-standingSize(drawingCamera)*spriteScale-30 && y<=py+24);
      const labelX=occupied?clamp(visibleX+(visibleX*scale+left>w/2?-1:1)*(halfWidth+70),
        -left/scale+margin,(w-left)/scale-margin):visibleX;
      ctx.translate(labelX,y);ctx.scale(captionScale,captionScale);
      rectangleLabel(caption,0,0,'#315348',true);ctx.restore();
      zone('exit',labelX-halfWidth,y-22/scale,halfWidth*2,40/scale,point);
      hits[hits.length-1].to=to;
    }
    for(const [role,wave] of Object.entries(model?.waves || {})){
      const age=(Date.now()-Date.parse(wave.at))/1000,from=actorPoints[role];
      if(!from || wave.place!==place || age<-.5 || age>=3.2)continue;
      const other=actorPoints[role==='1'?'2':'1'];
      const lift=standingSize(drawingCamera)*spriteScale;
      const to=other || [from[0]+8,from[1]-lift*.26];
      const t=reduced.matches?0:clamp(age/2.3,0,1);
      ctx.save();
      ctx.globalAlpha=clamp((3.2-age)/.6,0,1);
      const x=from[0]+(to[0]-from[0])*t,y=from[1]+(to[1]-from[1])*t-lift*(1.18+Math.sin(t*Math.PI)*.38);
      drawHeart(x,y,lift*(.09+.025*Math.sin(t*Math.PI*3)));
      if(!reduced.matches)for(const side of [-1,1])
        drawHeart(x+side*lift*.13,y+lift*(.04+.06*Math.sin(t*Math.PI*4+side)),lift*.038);
      ctx.restore();moving||=!reduced.matches;
    }
    if(detailed && place==='bedroom' && model?.bouquet?.step==='leave'){
      const [x,y]=local(1.7,.72);
      sprite(furniture,10,4,3,x,y+2,33);zone('gift',x-15,y-28,30,34,[1.7,.72]);
    }
    if(!reduced.matches){
      const portal=[travel?.arrival,travel?.departure].find(step=>step?.from===place);
      if(portal){
        const progress=clamp((now-portal.start)/portal.duration,0,1);
        drawTravelPortal({...portal,progress},now);
        moving ||= progress<1;
      }
    }
    moving=drawActionEffect(place,now)||moving;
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
    const geometry=overviewGeometry(camera);
    return Object.keys(geometry).find(place=>geometry[place].areas.some(poly=>insidePolygon(sx,sy,poly)));
  }
  const lightChoices={auto:'随时间',day:'晴昼',sunset:'晚霞',night:'星夜'};
  let lightChoice='auto';
  try{
    const value=localStorage.getItem('heart-home-light');
    if(Object.keys(lightChoices).includes(value))lightChoice=value;
  }catch{}
  function houseLight(){
    if(lightChoice!=='auto')return lightChoice;
    const hour=new Date().getHours();
    return hour<6 || hour>=19?'night':hour>=17?'sunset':'day';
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
  function drawInteriorAmbience(place,now) {
    if(reduced.matches)return;
    ctx.save();
    if(place==='living'){
      const [x,y]=drawingCamera.layered?scenes.interiors.living.fire:drawingCamera.chain?chainInteriors.living.fire:drawingCamera.wide?[838,363]:[450,338],r=32+Math.sin(now/180)*3;
      const glow=ctx.createRadialGradient(x,y,3,x,y,r);
      glow.addColorStop(0,'rgba(255,170,62,'+(.23+Math.sin(now/190)*.06)+')');
      glow.addColorStop(1,'rgba(255,148,33,0)');
      ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,r*2,r*2);
    }else{
      const anchors=drawingCamera.wide?{kitchen:[362,223],bedroom:[609,251],balcony:[610,232],terrace:[531,227]}:
        {kitchen:[97,281],bedroom:[237,206],balcony:[373,316],terrace:[312,313]};
      const [x,y]=anchors[place];
      for(let index=0;index<6;index++){
        const phase=(now/(3600+index*330)+index/6)%1;
        const opacity=Math.sin(Math.PI*phase)*.38;
        const dx=Math.sin(phase*5+index*2.1)*18+(index-2.5)*10;
        const dy=(index%3)*21-phase*36;
        ctx.fillStyle='rgba(255,239,175,'+opacity+')';
        ctx.beginPath();ctx.arc(x+dx,y+dy,1+(index%2)*.65,0,Math.PI*2);ctx.fill();
      }
    }
    ctx.restore();
  }
  function paintScene(scene, now, ratio, context) {
    ctx=context;drawingCamera=scene;hits=[];
    const {mode,place,x,y,scale,w,h}=scene;
    const interior=mode==='interior',[width,height]=dimensions(scene);
    const image=scene.layered?(interior?scenes.plates[place].plate:portraitCottage):interior?(scene.chain?chainRoomImages:scene.wide?wideRoomImages:roomImages)[place]:
      scene.chain?chainCottage:scene.wide?wideCottage:cottage;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    if(width*scale<w-.5 || height*scale<h-.5){
      // Extra-wide viewports retain the scene's own colors and detail at their sides.
      const cover=Math.max(w/width,h/height)*1.08;
      ctx.save();
      ctx.filter='blur(12px) brightness(.78)';
      ctx.drawImage(image,(w-width*cover)/2,(h-height*cover)/2,width*cover,height*cover);
      ctx.restore();
    }
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    if(interior && scene.layered){
      scenes.paintBase(ctx,scene,reduced.matches,undefined,houseLight(),model?.lights[place],height);
    }
    else ctx.drawImage(image,0,0,width,height);
    if(interior)drawInteriorAmbience(place,now);
    else if(!scene.wide)ambience(now);
    let moving=false;
    const drawn=mode==='overview'?roomOrder:[place];
    for(const room of drawn){
      const first=hits.length;
      moving=drawRoom(room,now)||moving;
      for(let n=first;n<hits.length;n++)hits[n].place=room;
    }
    if(interior && scene.layered)scenes.drawVine(ctx,scene,reduced.matches);
    if(mode==='overview' && model)for(const [room,value] of Object.entries(overviewGeometry(scene))){
      const [px,py]=value.mark;
      ctx.save();ctx.translate(px,py-37);const factor=scene.layered?Math.min(2.5,.82/scale):.85;ctx.scale(factor,factor);
      rectangleLabel(places[room].name,0,0,'#3e4e40',true);ctx.restore();
    }
    ctx.restore();
    drawingCamera=null;ctx=screen;
    return moving;
  }
  function paintTransition(end,now,ratio,w,h) {
    const {from,snapshot,start,duration,passage}=transition;
    const t=clamp((now-start)/duration,0,1);
    const leavingOverview=from.mode==='overview', enteringOverview=end.mode==='overview';
    const startFade=passage?.4:leavingOverview?.26:.1, endFade=passage?.7:enteringOverview?.68:.9;
    const blend=ease(clamp((t-startFade)/(endFade-startFade),0,1));
    if(t===1){
      transition=null;
      return paintScene(end,now,ratio,screen);
    }
    if(snapshot)screen.drawImage(snapshot,0,0,w,h);
    else {
      const exit=entryFrame(from,end,w,h);
      paintScene(cameraBetween(from,exit,Math.min(1,t/(passage?.59:enteringOverview?.68:.8)),w,h),now,ratio,screen);
    }
    if(blend>0){
      const startCamera=entryFrame(end,from,w,h);
      const arrival=cameraBetween(startCamera,end,clamp((t-startFade)/(1-startFade),0,1),w,h);
      const blendRatio=Math.min(1.25,ratio);
      const bw=Math.round(w*blendRatio),bh=Math.round(h*blendRatio);
      if(blendLayer.width!==bw || blendLayer.height!==bh){blendLayer.width=bw;blendLayer.height=bh;}
      const layer=blendLayer.getContext('2d');
      layer.setTransform(1,0,0,1,0,0);layer.clearRect(0,0,bw,bh);
      paintScene(arrival,now,blendRatio,layer);
      screen.save();screen.globalAlpha=blend;
      screen.drawImage(blendLayer,0,0,w,h);
      screen.restore();
    }
    if(passage && t>=.29 && t<=.82){
      // The doorframe occupies the view while the camera crosses the depth of the opening.
      // This compact shadow keeps unrelated painted rooms from being visibly double-exposed.
      const shadow=Math.sin(Math.PI*clamp((t-.29)/.53,0,1));
      screen.save();
      screen.globalAlpha=shadow*.66;
      const [left,right]=[w*.25,w*.75];
      const frame=screen.createLinearGradient(0,0,w,0);
      frame.addColorStop(0,'#2e221c');frame.addColorStop(left/w,'#3e2c23c0');
      frame.addColorStop(.5,'#45332642');frame.addColorStop(right/w,'#3e2c23c0');frame.addColorStop(1,'#2e221c');
      screen.fillStyle=frame;screen.fillRect(0,0,w,h);
      screen.restore();
    }
    hits=[];
    return true;
  }
  function draw(now=performance.now()) {
    cancelAnimationFrame(frame);clearTimeout(ambientTimer);
    const {width:w,height:h}=canvas.getBoundingClientRect();
    if(!screen || !w || !h)return;
    const ratio=Math.min(3,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}
    screen.setTransform(ratio,0,0,ratio,0,0);screen.clearRect(0,0,w,h);
    if(!cottage.naturalWidth || entering)return;
    let end=cameraTarget(w,h,transition?.to ?? desiredScene());
    if(end.wide && model && !transition && !pointers.size && (motion || travel)){
      const place=model.positions[model.role];
      if(end.mode==='overview' || place===end.place){
        const position=sample(model.role,now);
        const [x]=projectFloor(place,end,...position.point);
        const screenX=end.x+x*end.scale;
        const edge=travel?.walking?w*.34:w*.20;
        const offset=clamp(screenX,edge,w-edge)-screenX;
        if(Math.abs(offset)>1){
          panX+=offset*(reduced.matches?1:.12);
          end=cameraTarget(w,h,end);
        }
      }
    }
    const crossing=[travel?.arrival,travel?.departure].find(step=>step?.from===end.place);
    if(!transition && !reduced.matches && crossing){
      const gate=gateFor(end,crossing.from,crossing.to);
      const elapsed=clamp((now-crossing.start)/crossing.duration,0,1);
      let [x,y]=gate?gatePosition(gate):projectFloor(crossing.from,end,...crossing.point);
      if(gate?.path){
        const t=crossing.arriving?1-elapsed:elapsed;
        const scaled=t*(gate.path.length-1),i=Math.min(gate.path.length-2,Math.floor(scaled));
        const [a,b]=gate.path.slice(i,i+2);
        x=a[0]+(b[0]-a[0])*(scaled-i);
        y=a[1]+(b[1]-a[1])*(scaled-i);
      }
      const focus=frameScene(end,w,h,end.scale*1.04,x,y-95);
      const weight=crossing.arriving?clamp((1-elapsed)/.25,0,1):clamp(elapsed/.22,0,1);
      camera=cameraBetween(end,focus,weight,w,h);
    }else camera=end;
    const moving=transition?paintTransition(end,now,ratio,w,h):paintScene(camera,now,ratio,screen);
    if(!transition && !sameScene(end,desiredScene())){frame=requestAnimationFrame(animateCamera);return;}
    if(active && !document.hidden){
      if(moving||transition)frame=requestAnimationFrame(draw);
      else if(!reduced.matches)ambientTimer=setTimeout(()=>draw(),150);
      else{
        const expires=Object.values(model?.waves || {}).map(w=>Date.parse(w.at)+3200-Date.now()).filter(ms=>ms>0);
        if(floorMark && !overview)expires.push(Math.max(floorMark.at+420,floorMark.end+460)-now);
        if(actionEffect && !overview)expires.push(actionEffect.at+850-now);
        const expiry=Math.min(...expires.filter(ms=>ms>0));
        if(Number.isFinite(expiry))ambientTimer=setTimeout(()=>draw(),expiry+12);
      }
    }
  }
  async function fetchAPI(path,body,signal) {
    const route=path==='home'?'home?scene=2':path.startsWith('home?')?path+'&scene=2':path;
    const response=await fetch('/heart-note/api/'+route,{
      method:body?'POST':'GET',headers:{...(credential==='native-session'?{}:{Authorization:'Bearer '+credential}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',signal
    });
    const result=await response.json();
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
  function view(next) {
    if(model && next.revision<model.revision) return;
    const now=performance.now();
    const arriving=!model;
    if(arriving) currentRoom=next.positions[next.role];
    else for(const role of Object.keys(next.positions)) {
      const room=next.positions[role], oldRoom=model.positions[role];
      if(room!==oldRoom){delete trails[role];continue;}
      if((role===motion?.role && room===motion.room) || (role===travel?.role && room===travel.walking))continue;
      const dest=anchor(role,next), old=anchor(role,model);
      if(dest[0]===old[0] && dest[1]===old[1])continue;
      const start=sample(role,now);
      trails[role]=makeTrail(nav.route(start.point,dest,pieces(room,next,false)),now,start.face);
    }
    const removedFromFrame=panel==='frame' && !!framePhoto(currentRoom) &&
      !(next.frames?next.frames[currentRoom]:next.frame);
    model=next;
    if(arriving){
      const stamp=generation;
      entering=true;
      const returning=studioReturn;
      studioReturn=null;
      overview=false;
      focusResidents(currentRoom);
      void ensureRoomArt(currentRoom).finally(()=>{
        if(stamp!==generation)return;
        entering=false;
        camera=null;transition=null;draw();openingState();
      });
      if(returning && returning.scope===model.draftScope && Date.now()-returning.at<30*60*1000){
        openPanel('wardrobe');
        wardrobeTab=returning.tab;
      }
    }
    if(!overview && scenes?.plates[currentRoom] && !scenes.materialsReady(currentRoom,model.fixtures)){
      const place=currentRoom;
      void scenes.loadMaterials(place,model.fixtures).then(()=>draw()).catch(()=>{
        if(place!==currentRoom || overview || scenes.materialsReady(place,model.fixtures))return;
        delete roomArtReady[place];
        void ensureRoomArt(place,true);
      });
    }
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
  const errors={house_geometry_route:'家具挡住了必经路线，请给站位或出入口留一条路。',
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
    controls.disabled=true;
    try {
      // A room change must follow any destination already being sent for the old room.
      if(motionFlight)await motionFlight.request.catch(()=>{});
      if(stamp!==generation)return false;
      const next=await fetchAPI('home',action,controller.signal);
      if(stamp!==generation)return false;
      notice='';view(next);return true;
    } catch(error) {
      if(stamp===generation && error.current){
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
        if(error.message==='house_rug_changed' && panel==='rugs')rugChoice={style:model.rugs[currentRoom],previous:model.rugs[currentRoom]};
        if(error.message!=='house_layout_changed' || !notice)notice=errors[error.message] || '没能同步，可以再试一次。';
        render();draw();
      }
      return false;
    } finally {clearTimeout(timeout);if(stamp===generation){writing=false;controls.disabled=!!travel;sendMotion();}}
  }
  let editingCamera=null;
  let wardrobeBase=null, pendingLeave=null, closeEditorAfterChoice=false;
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
    if(panel==='decorate' && draft) return Object.keys(draft.conflicts).length>0 ||
      Object.keys({...draft.base,...draft.items}).some(key=>!sameItem(draft.base[key],draft.items[key]));
    return panel==='wardrobe' && wardrobeDraft && JSON.stringify(wardrobeDraft)!==JSON.stringify(wardrobeBase);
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
    const data=JSON.stringify(panel==='decorate'?{draft,selected,slot}:{wardrobeDraft,wardrobeBase,wardrobeTab});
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
  window.addEventListener('pagehide',()=>recordDraft());
  function closePanel() {
    if(panel==='wardrobe' && active)studioReturn=null;
    if(panel==='portrait'){portraitSession?.dispose();portraitSession=null;}
    pendingLeave?.();closeEditorAfterChoice=false;++galleryTicket;
    if(editingCamera){({zoom,panX,panY}=editingCamera);editingCamera=null;}
    delete drawer.dataset.layout;delete drawer.dataset.rugs;rugChoice=null;
    panel='';draft=null;wardrobeDraft=null;drag=null;reply=null;noteSignature='';
    gallery=[];galleryNext=null;galleryError='';galleryBusy=false;galleryChoosing=false;
    drawer.replaceChildren();delete drawer.dataset.gallery;delete drawer.dataset.wardrobe;drawer.hidden=true;
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function focusResidents(place){
    const scene={mode:'interior',wide:true,layered:!!scenes,chain:chainInteriorReady.has(place)};
    const center=role=>{
      const seated=pieces(place).find(piece=>piece.key===model.actors?.[role]?.seat);
      return projectFloor(place,scene,...(seated?[seated.x,seated.y]:anchor(role)))[0];
    };
    roomFocusX=model.positions[model.role]===place?center(model.role):null;
    if(roomFocusX!==null && model.paired && model.positions[peer()]===place){
      const other=center(peer()), rect=canvas.getBoundingClientRect();
      if(Math.abs(roomFocusX-other)<rect.width/Math.max(.01,rect.height/1070)-145){
        roomFocusX=(roomFocusX+other)/2;
        return;
      }
    }
    if(roomFocusX!==null){
      const rect=canvas.getBoundingClientRect();
      const offset=Math.min(112,rect.width*.19/Math.max(.01,rect.height/1070));
      roomFocusX+=clamp(560-roomFocusX,-offset,offset);
    }
  }
  function showRoom(place) {
    if(overview)overviewView={zoom,panX,panY};
    currentRoom=place;overview=false;
    focusResidents(place);
    zoom=1;panX=panY=0;render();animateCamera();
  }
  async function travelWalk(trip,place,path,face) {
    const now=performance.now(), trail=makeTrail(path,now,face);
    trip.walking=place;
    trails[trip.role]=trail;
    draw(now);
    const [saved]=await Promise.all([
      update({action:'walk',place,x:path.x,y:path.y,pose:'idle'}),
      wait(Math.max(0,trail.end-now)),
    ]);
    trip.walking=null;
    return travel===trip && saved && model.positions[trip.role]===place;
  }
  async function travelLeg(trip,from,to,continueWalking) {
    const exit=passages[from][to],entry=passages[to][from];
    if(!exit || !entry)return false;
    const start=sample(trip.role,performance.now());
    const outward=nav.route(start.point,exit,pieces(from),{point:exit,reach:.62});
    const spawn=nav.route(entry,entry,pieces(to),{point:entry,reach:.62});
    if(!outward.reached || !spawn.reached){
      notice='出入口被家具挡住了，挪开后就能过去。';
      return false;
    }
    if(!await travelWalk(trip,from,outward,start.face))return false;
    await ensureRoomArt(to);
    if(travel!==trip)return false;
    const stairs=fixtureKey(from,to)==='bedroom-living', duration=reduced.matches?90:stairs?1150:700;
    trip.fixture={style:fixtureStyle(from,to),type:model?.stairType || 'solid'};
    const avatar=wardrobe.resolve(model,trip.role).avatar;
    const standPoint=[nav.center(outward.x),nav.center(outward.y)];
    if(duration){
      trip.departure={from,to,point:exit,standPoint,avatar,role:trip.role,start:performance.now(),duration};
      draw();
      await wait(duration);
      if(travel!==trip)return false;
    }
    if(!await update({action:'walk',place:to,x:spawn.x,y:spawn.y,pose:'idle'}) ||
        travel!==trip || model.positions[trip.role]!==to)return false;
    const landing=[nav.center(spawn.x),nav.center(spawn.y)];
    if(duration){
      const delay=reduced.matches?0:205;
      trip.arrival={from:to,to:from,point:entry,standPoint:landing,avatar,role:trip.role,arriving:true,
        start:performance.now()+delay,duration};
      showRoom(to);
      draw();
      await wait(duration+delay);
      if(travel!==trip)return false;
      trip.arrival=null;
      trip.departure=null;
    }else showRoom(to);
    if(continueWalking)return true;
    const inward=[2,2.61];
    const approach=nav.route(landing,inward,pieces(to));
    if(approach.x===spawn.x && approach.y===spawn.y){draw();return true;}
    return travelWalk(trip,to,approach,landing[0]<2?1:-1);
  }
  async function visit(place) {
    if(!model || writing || travel || !places[place])return;
    if(dirtyEditor() && !await leaveChoice())return;
    const role=model.role, from=model.positions[role];
    ++intent;closePanel();notice='';floorMark=null;
    if(from===place && !overview){await ensureRoomArt(place);showRoom(place);return;}
    motion=null;clearTimeout(arrivalTimer);
    const trip={role,destination:place};
    travel=trip;
    render();
    try {
      await ensureRoomArt(from);
      if(travel!==trip)return;
      if(overview)showRoom(from);
      const fromIndex=roomOrder.indexOf(from),endIndex=roomOrder.indexOf(place);
      const step=Math.sign(endIndex-fromIndex);
      for(let index=fromIndex;travel===trip && index!==endIndex;index+=step){
        const next=index+step;
        if(!await travelLeg(trip,roomOrder[index],roomOrder[next],next!==endIndex))return;
      }
    } finally {
      if(travel===trip){
        travel=null;
        const confirmed=model.positions[role];
        const resting=anchor(role);
        const visible=sample(role,performance.now()).point;
        if(resting.some((value,i)=>Math.abs(value-visible[i])>.001)){
          trails[role]=makeTrail(nav.route(visible,resting,pieces(confirmed)),performance.now());
        }
        if(!overview && currentRoom!==confirmed)showRoom(confirmed);
        render();draw();
      }
    }
  }
  function pieceTarget(place,piece) {
    const {slot,id,key,x,y}=piece;
    const action=slot==='seat'?(['bed','daybed'].includes(id)?'sleep':'sit'):
      slot==='table'?(place==='kitchen'?'cook':'notes'):
      id==='lamp'?'light':['flowers','plant'].includes(id)?'water':'notes';
    return {id:action,place,point:[x,y],slot:key,asset:id};
  }
  function roomAction(kind) {
    // Room controls are usable as soon as the server confirms arrival, including during the camera fade.
    const matches=pieces(currentRoom).map(piece=>pieceTarget(currentRoom,piece)).filter(target=>target.id===kind);
    const preferred={notes:'coffee',cook:'range',light:'lamp',water:'plant'};
    return matches.find(target=>target.asset===preferred[kind]) || matches[matches.length-1] ||
      (kind==='light' && !['balcony','terrace'].includes(currentRoom)?{id:'light',place:currentRoom,point:[.78,.58]}:null);
  }
  function revealOccupiedSeat(place,piece) {
    const rect=canvas.getBoundingClientRect();
    if(!rect.width || !rect.height || panel || pointers.size)return;
    const scene=cameraTarget(rect.width,rect.height);
    const [x,y]=projectFloor(place,scene,piece.x,piece.y);
    const width=pieceSize(piece.id)*sceneSpriteScale(scene)*scene.scale;
    const edge=Math.min(rect.width/2,width/2+12);
    const footX=scene.x+x*scene.scale, footY=scene.y+y*scene.scale;
    // The walk ends at an approach point. The seat sprite can be a full tile
    // beyond that point, especially with a tall screen or a zoomed camera.
    panX+=clamp(footX,edge,rect.width-edge)-footX;
    const bottom=Math.min(rect.height-4,controls.getBoundingClientRect().top-rect.top-8);
    const top=Math.min(bottom,Math.max(0,heading.getBoundingClientRect().bottom-rect.top)+width+6);
    panY+=clamp(footY,top,bottom)-footY;
  }
  function finishMotion(plan) {
    if(motion!==plan || !plan.saved || performance.now()+1<plan.end)return;
    motion=null;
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
      trails[plan.role]=makeTrail(nav.route(start.point,anchor(plan.role),pieces(plan.room)),now,start.face);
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
  function walk(dest,pose='idle',then=null,hit=null) {
    if(writing || !model || model.positions[model.role]!==currentRoom)return;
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
    motion=plan;trails[role]=trail;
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
      const approach=piece?catalog[piece.id].approach:[35,56];
      x+=approach[0]*(piece?.flip?-1:1)/100;
      y+=approach[1]/100;
    }
    if(id==='wardrobe'){openPanel('wardrobe');return;}
    if(id==='greet'){void clickControl({command:'wave'});return;}
    if(id==='exit'){void visit(hit.to);return;}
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
    if(id==='light')void update({action:'light',place,on:!model.lights[place]}).then(ok=>{if(ok)effect();});
    else if(id==='water') {
      if(model.wateredToday){notice='今天已经浇过水了。';render();return;}
      void update({action:'water'}).then(ok=>{if(ok)effect();});
    } else {
      effect();openPanel(id==='gift'?'flowers':id);
    }
  }
  function openPanel(kind) {
    ++intent;
    if(kind==='frame' && !canEditFrame(currentRoom))return;
    if(panel===kind){closePanel();render();draw();return;}
    closePanel();if(kind==='frame')galleryPage=0;panel=kind;notice='';
    if(kind==='decorate'){
      editingCamera={zoom,panX,panY};zoom=1;panX=panY=0;
      const kept=readDraft(kind);
      draft=kept?.draft?.place===currentRoom?kept.draft:makeDraft();
      selected=kept?.selected||Object.keys(draft.items)[0]||'';
      slot=category(draft.items[selected]?.[0])||'seat';
      if(kept){notice='已恢复上次的布置草稿。';mergeLayout();}
    }
    if(kind==='rugs'){
      rugChoice={style:model.rugs[currentRoom],previous:model.rugs[currentRoom]};
      editingCamera={zoom,panX,panY};zoom=1;panX=panY=0;
    }
    if(kind==='wardrobe'){
      const kept=readDraft(kind);
      wardrobeBase=kept?.wardrobeBase||savedOutfit();
      wardrobeDraft=kept?.wardrobeDraft||savedOutfit();wardrobeTab=kept?.wardrobeTab||'hat';
      if(kept)notice='已恢复上次的试穿。';
    }
    if(kind==='notes'){olderNotes=[];moreNotes=model.olderNotes;}
    render();draw();
    if(kind==='frame' && !framePhoto(currentRoom))void loadGallery();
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
    heading.textContent=overview?'小家':name;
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
    controls.disabled=writing || !!travel;
    house.classList.toggle('is-room',!overview);
    house.classList.toggle('is-overview',overview);
    house.classList.toggle('is-travelling',!!travel);
    house.classList.toggle('has-panel',!!panel);
    canvas.setAttribute('aria-label',overview?'小家全景，点房间进入':name+'，点地板走动，点家具使用，拖动画面环顾房间');
    house.classList.toggle('is-decorating',panel==='decorate' || panel==='rugs');
    house.classList.toggle('is-wardrobe',panel==='wardrobe');
    house.classList.toggle('is-portrait',panel==='portrait');
    const message=notice || (travel && currentRoom!==travel.destination?'去'+places[travel.destination].name+'…':model?'':'正在开门…');
    if(status.textContent!==message)status.textContent=message;
    const resident=prop('find');
    resident.hidden=!model?.paired || !!panel;
    resident.disabled=!!travel;
    if(!model){tools.replaceChildren();delete tools.dataset.signature;return;}
    const other=peer();
    if(!resident.hidden){
      const position=places[model.positions[other]]?.name || '';
      const online=model.online?.includes(other);
      const time=model.locationAt?.[other];
      const seen=time?new Date(time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'';
      const label=memberName(other)+(position?' · '+position:'');
      resident.title=online?'对方正在家中':time?'上次位置更新于 '+new Date(time).toLocaleString('zh-CN'):'尚无位置更新时间';
      resident.textContent=label;
      resident.setAttribute('aria-label','去找'+label+'，'+(online?'在线':seen?'上次 '+seen:'离线'));
      resident.classList.toggle('is-online',!!model.online?.includes(other));
    }
    const unread=model.notes.filter(n=>n.author!==model.role && n.seq>(model.readThrough?.[model.role]||0)).length;
    const recent=model.invite && !model.invite.acceptedAt && Date.now()-Date.parse(model.invite.at)<900000;
    roomBar.hidden=!!panel;
    for(const button of roomBar.children){
      const room=button.dataset.room;
      button.setAttribute('aria-pressed',String(!overview && currentRoom===room));
      const hasNote=room==='living' && unread>0;
      button.toggleAttribute('data-unread',hasNote);
      const label=places[room].floor+' '+places[room].name;
      button.setAttribute('aria-label',hasNote?label+'，有新纸条':label);
    }
    const shortcuts=[];
    if(overview && !panel)shortcuts.push(['手记','journal','bookcase']);
    if(!overview && !panel) {
      const primary=currentRoom==='living'?[['纸条','notes','coffee',unread?'有新纸条':'']]:currentRoom==='kitchen'?[['下厨','cook','range']]:
        currentRoom==='bedroom'?[['休息','rest','bed'],['花束','flowers','flowers']]:
        currentRoom==='balcony'?[['浇水','water','plant',plantLabel()],['摘花','flowers','flowers']]:[['坐坐','rest','armchair']];
      shortcuts.push(...primary);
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
      shortcuts.push([companionSeat.id==='loveseat'?'陪对方坐坐':'陪对方休息','join-seat']);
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
        if(asset){
          thumb(button,'furniture',furnitureIds.indexOf(asset),4,3);
          button.classList.add('house-art-button');
        }
        if(hint){
          button.title=hint;
          button.setAttribute('aria-label',label+'，'+hint);
          if(id==='notes')button.dataset.unread='';
        }
      }
    }
    if(!panel){drawer.hidden=true;delete drawer.dataset.panel;return;}
    drawer.hidden=false;drawer.dataset.panel=panel;
    if(panel==='decorate'){
      recordDraft();
      // Poll replies can arrive between touchstart and touchend. Keep unchanged controls mounted.
      const signature=JSON.stringify([draft.items,draft.conflicts,draft.base,draft.history.length,draft.catalog,selected,slot]);
      if(drawer.dataset.layout===signature)return;
      drawer.dataset.layout=signature;
    }
    if(panel==='rugs'){
      const key=JSON.stringify([rugChoice,model.rugs[currentRoom]]);
      if(drawer.dataset.rugs===key)return;
      drawer.dataset.rugs=key;
      drawer.replaceChildren(panelHeading(name+'地毯'));
      const row=el('div',undefined,'house-rugs');
      for(const [style,label] of Object.entries(rugNames)){
        const pick=addButton(row,label,rugChoice.style===style,{rug:style});
        if(style!=='none'){
          const mat=el('canvas');mat.width=136;mat.height=84;
          mat.getContext('2d').drawImage(scenes.rug(style),0,0,136,84);
          pick.prepend(mat);
        }
      }
      drawer.append(row);
      command(drawer,'保存地毯','rug-save').disabled=rugChoice.style===model.rugs[currentRoom];
      return;
    }
    if(panel==='notes'){renderNotes();return;}
    if(panel==='portrait'){
      if(!portraitSession){
        drawer.replaceChildren(panelHeading(model.paired?'双人合影':'小家留影'));
        const roles=model.paired?[model.boyRole,model.boyRole==='1'?'2':'1']:[model.role];
        portraitSession=window.HomePortrait({
          drawer,el,addButton,command,places,place:currentRoom,day:model.today,light:houseLight(),
          looks:roles.map(role=>wardrobe.resolve(model,role)),
          upload:(payload,signal)=>fetchAPI('vault',payload,signal),
          canEditFrame,framePhoto,
          hang:(place,photo)=>update({action:'frame',place,photo})
        });
      }
      return;
    }
    if(panel==='wardrobe'){renderWardrobe();return;}
    if(panel==='cook' && drawer.querySelector('.cook-station') &&
        (kitchenPointer || drawer.dataset.kitchen===kitchenViewKey()))return;
    if(panel==='frame' && drawer.dataset.gallery===galleryViewKey())return;
    drawer.replaceChildren();delete drawer.dataset.gallery;
    const titles={frame:name+'相框',cook:'厨房接力',decorate:'布置'+name,wardrobe:'衣橱',more:'房间互动',journal:'回家手记',flowers:'床头花束'};
    drawer.append(panelHeading(panel==='fixtures'?'门与楼梯':titles[panel]));

    if(panel==='decorate')renderLayout();
    else if(panel==='fixtures')renderFixtures();
    else if(panel==='frame')renderGallery();
    else if(panel==='cook'){renderCook();drawer.dataset.kitchen=kitchenViewKey();}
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
        if(bouquet.by===model.role && model.relayVersion)command(drawer,'撤回未领取的花束','withdraw-flowers');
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
      const lights=el('div',undefined,'house-light-options');
      lights.setAttribute('aria-label','房间光线');
      for(const [id,label] of Object.entries(lightChoices))
        addButton(lights,label,id===lightChoice,{houseLight:id});
      drawer.append(lights);
      if(model.rugs)command(list,'换地毯','rugs');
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
      command(list,'读纸条','notes');command(list,'回家手记','journal');drawer.append(list);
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
      const name=(key==='bedroom-living'?'楼梯 · ':'门 · ')+places[to].name;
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
    icon.style.backgroundPosition=(index%cols)*100/(cols-1)+'% '+Math.floor(index/cols)*100/(rows-1)+'%';
    icon.style.backgroundSize=cols*100+'% '+rows*100+'%';
    button.prepend(icon);
  }
  function savedOutfit() {
    return wardrobe.resolve(model,model.role);
  }
  let studioReturn=null;
  window.heartHomeStudioFailed=()=>{
    studioReturn=null;
    if(panel==='wardrobe'){notice='暂时无法打开浏览器，试穿已保留。';render();}
  };
  let previewPose='idle',previewFacing=1,previewTick=0;
  function drawWardrobePreview() {
    clearTimeout(previewTick);
    if(!wardrobeDraft || panel!=='wardrobe' || document.hidden)return;
    const preview=drawer.querySelector('.wardrobe-preview canvas');
    const context=preview?.getContext('2d');
    if(!context)return;
    const animated=['walk','up','down'].includes(previewPose) && !reduced.matches;
    const stride=animated?Math.sin(performance.now()/200):reduced.matches?.65:0;
    const x=preview.width/2,y=preview.height*(previewPose==='sleep'?.68:.89),size=preview.height*.75;
    context.clearRect(0,0,preview.width,preview.height);
    context.fillStyle='#553e322d';
    context.beginPath();context.ellipse(x,y+2,size*(previewPose==='sleep'?.43:.14),size*.028,0,0,Math.PI*2);context.fill();
    wardrobe.draw(context,wardrobeDraft,x,y,size,previewPose,previewFacing,stride);
    if(animated)previewTick=setTimeout(drawWardrobePreview,80);
  }
  function renderWardrobe() {
    recordDraft();
    if(!wardrobeDraft)return;
    const changed=JSON.stringify(savedOutfit())!==JSON.stringify(wardrobeDraft);
    const key=JSON.stringify([wardrobeTab,wardrobeDraft,changed,previewPose,previewFacing,model.boyRole,model.role,wardrobe.hasFailure()]);
    if(drawer.dataset.wardrobe===key)return;
    const focused=drawer.contains(document.activeElement) && document.activeElement.matches(':focus-visible')?
      {...document.activeElement.dataset}:null;
    const lastScroll=drawer.querySelector('.wardrobe-tabs')?.scrollLeft||0;
    drawer.dataset.wardrobe=key;
    drawer.replaceChildren();
    const preview=el('div',undefined,'wardrobe-preview');
    const heading=panelHeading('衣橱');
    {
      // Open a separate fitting session. Never put the home token or draft in its URL.
      const studio=el('a','3D 试衣 ↗','wardrobe-studio');
      const portrait=wardrobeDraft.avatar%2===0?'chao':'xuan';
      if(standalone){
        studio.href='heartnote://studio/'+portrait;
        studio.addEventListener('click',()=>{
          recordDraft();
          studioReturn={scope:model.draftScope,tab:wardrobeTab,at:Date.now()};
        });
      }else{
        studio.href='/heart-note/knit-room/assets/compact-tripo/index.html?look=story&portrait='+portrait;
        studio.target='_blank';
      }
      studio.rel='noopener noreferrer';
      studio.title='在新页面旋转、试穿，保留小家当前搭配';
      heading.lastElementChild.before(studio);
    }
    preview.append(heading);
    const portrait=el('canvas');
    portrait.width=480;portrait.height=510;
    portrait.setAttribute('role','img');
    portrait.setAttribute('aria-label','当前搭配 · '+wardrobe.poses[previewPose]);
    preview.append(portrait);
    const playback=el('div',undefined,'wardrobe-playback');
    const poseSelect=el('select');
    poseSelect.setAttribute('aria-label','试穿动作');
    for(const [id,label] of Object.entries(wardrobe.poses)){
      const option=el('option',label);option.value=id;option.selected=previewPose===id;poseSelect.append(option);
    }
    poseSelect.addEventListener('change',()=>{previewPose=poseSelect.value;renderWardrobe();});
    playback.append(poseSelect);
    command(playback,'转身','wardrobe-turn');
    if(wardrobe.hasFailure())command(playback,'重试素材','wardrobe-retry');
    preview.append(playback);drawer.append(preview);
    const closet=el('div',undefined,'wardrobe-closet');
    const tabs=el('nav',undefined,'wardrobe-tabs');
    tabs.setAttribute('aria-label','衣橱分类');
    for(const [name,label] of Object.entries({...wardrobe.labels,base:'造型',hair:'发型',face:'面部'})){
      addButton(tabs,label,wardrobeTab===name,{wardrobeTab:name});
    }
    closet.append(tabs);
    const choices=el('div',undefined,'wardrobe-choices');
    choices.dataset.tab=wardrobeTab;
    if(wardrobeTab==='base'){
      styles.forEach((label,avatar)=>{
        thumb(addButton(choices,label,wardrobeDraft.avatar===avatar,{wardrobeBase:String(avatar)}),'person',avatar,3,2);
      });
    }else if(['hair','face'].includes(wardrobeTab)){
      const selected=wardrobeDraft.features[wardrobeTab];
      addButton(choices,'随造型',selected===null,{wardrobeFeature:'default'});
      styles.forEach((label,i)=>{
        const button=addButton(choices,label,selected===i,{wardrobeFeature:String(i)});
        thumb(button,'person',i,3,2);
      });
    }else{
      const equipped=wardrobeDraft.garments[wardrobeTab];
      const slotDefault=addButton(choices,'随造型',equipped==='default',{wardrobeItem:'default'});
      slotDefault.prepend(el('span','↺','wardrobe-blank'));
      wardrobe.catalog[wardrobeTab].forEach(([id,label],index)=>{
        const item=addButton(choices,label,equipped===id,{wardrobeItem:id});
        const row=['hat','top','shoes','accessory'].indexOf(wardrobeTab);
        if(row>=0){
          const icon=el('span',undefined,'wardrobe-icon');
          icon.style.backgroundPosition=(index/3*100)+'% '+(row/3*100)+'%';
          item.prepend(icon);
        }else{
          const swatch=el('canvas');swatch.width=70;swatch.height=65;
          swatch.setAttribute('aria-hidden','true');
          wardrobe.draw(swatch.getContext('2d'),{...wardrobeDraft,garments:{...wardrobe.defaults(),[wardrobeTab]:id}},35,75,78);
          item.prepend(swatch);
        }
      });
      const clear=command(choices,'脱下本件','wardrobe-remove');
      clear.disabled=equipped===null;
    }
    closet.append(choices);
    const actions=el('div',undefined,'wardrobe-actions');
    command(actions,'恢复默认','wardrobe-default');
    command(actions,'撤销试穿','wardrobe-reset').disabled=!changed;
    command(actions,'穿这套','wardrobe-save').disabled=!changed;
    closet.append(actions);
    drawer.append(closet);
    tabs.scrollLeft=lastScroll;
    const current=tabs.querySelector('[aria-pressed="true"]');
    if(current)tabs.scrollLeft+=Math.min(0,current.offsetLeft-tabs.scrollLeft-tabs.offsetLeft)+
      Math.max(0,current.offsetLeft+current.offsetWidth-tabs.scrollLeft-tabs.offsetLeft-tabs.clientWidth);
    drawWardrobePreview();
    if(focused){
      const equivalent=[...drawer.querySelectorAll('button')].find(button=>Object.entries(focused).every(([name,value])=>button.dataset[name]===value));
      equivalent?.focus({preventScroll:true});
    }
  }
  wardrobe.onLoad(()=>{if(panel==='wardrobe'){delete drawer.dataset.wardrobe;renderWardrobe();}draw();});
  async function changeWardrobe(data) {
    const draft=wardrobeDraft;
    if(!draft)return;
    if(data.wardrobeTab && (data.wardrobeTab in wardrobe.catalog || ['base','face','hair'].includes(data.wardrobeTab))){
      wardrobeTab=data.wardrobeTab;
    }else if(data.wardrobeBase!==undefined){
      draft.avatar=Number(data.wardrobeBase);
    }else if(data.wardrobeFeature!==undefined && ['hair','face'].includes(wardrobeTab)){
      draft.features[wardrobeTab]=data.wardrobeFeature==='default'?null:Number(data.wardrobeFeature);
    }else if(data.wardrobeItem!==undefined && wardrobeTab in wardrobe.catalog){
      draft.garments[wardrobeTab]=data.wardrobeItem;
      if(['top','bottom'].includes(wardrobeTab))draft.garments.dress='default';
    }else if(data.command==='wardrobe-remove'){
      draft.garments[wardrobeTab]=null;
    }else if(data.command==='wardrobe-default'){
      draft.garments=wardrobe.defaults();draft.features=wardrobe.features();
    }else if(data.command==='wardrobe-turn'){
      previewFacing*=-1;
    }else if(data.command==='wardrobe-retry'){
      wardrobe.retry();
    }else if(data.command==='wardrobe-reset'){
      wardrobeDraft=savedOutfit();
    }else if(data.command==='wardrobe-save'){
      const legacyAvatar=(draft.avatar%2===0)===(model.role===model.boyRole)?draft.avatar:model.avatars[model.role];
      const payload={action:'outfit',...draft,avatar:legacyAvatar,bodyAvatar:draft.avatar,outfit:wardrobe.project(draft.garments)};
      if(await update(payload) && wardrobeDraft===draft){
        recordDraft(true);closePanel();render();draw();
      }
      return;
    }else return;
    renderWardrobe();
  }
  function renderLayout() {
    if(nav.layoutIssues(draft.place,draft.base).size)
      drawer.append(el('p','旧布置里有家具挡路。可以保留现状，也可以挪动家具腾出空间。','house-placement-hint'));
    const placed=el('div',undefined,'house-strip');
    for(const [key,[id]] of Object.entries(draft.items)){
      addButton(placed,furnitureName(id),selected===key,{placed:key});
    }
    if(model.rugs){
      const rugs=command(placed,'换地毯','rugs');
      placed.prepend(rugs);
    }
    if(placed.children.length)drawer.append(placed);
    for(const [key,id] of Object.entries(draft.conflicts)){
      const conflict=el('div',undefined,'house-layout-conflict');
      const summary=item=>item?furnitureName(item[0])+' ('+item[1]+', '+item[2]+')'+(item[3]?' · 翻面':''):'收起';
      conflict.append(el('p',furnitureName(id)+'被两个人同时改动了。'));
      conflict.append(el('p','我的　'+summary(draft.items[key])+'　对方　'+summary(draft.base[key])));
      const preview=el('canvas');preview.width=200;preview.height=92;
      const chart=preview.getContext('2d');
      for(const [i,item] of [draft.items[key],draft.base[key]].entries()){
        chart.fillStyle=i?'#f3dfc6':'#dce8df';chart.fillRect(i*100,0,96,90);
        if(item){chart.fillStyle='#614a38';chart.beginPath();chart.arc(i*100+3+item[1]*.22,4+item[2]*.20,5,0,2*Math.PI);chart.fill();}
      }
      preview.setAttribute('aria-label','双方家具落点');conflict.append(preview);
      const icon=el('span',undefined,'house-thumb furniture');
      icon.style.backgroundSize='400% 300%';
      const tile=furnitureIds.indexOf(id);icon.style.backgroundPosition=(tile%4)*100/3+'% '+Math.floor(tile/4)*50+'%';
      conflict.prepend(icon);
      const options=el('div',undefined,'house-options');
      addButton(options,'用我的摆法',false,{layoutChoice:'mine',piece:key});
      addButton(options,'用对方的摆法',false,{layoutChoice:'peer',piece:key});
      conflict.append(options);drawer.append(conflict);
    }
    const row=el('div',undefined,'house-options house-layout-actions');
    const entry=draft.items[selected];
    command(row,draft.catalog?'收起家具册':'家具册','catalog',draft.catalog);
    if(entry)command(row,'换朝向','flip').disabled=!catalog[entry[0]].flip;
    command(row,'撤销','undo').disabled=!draft.history.length;
    command(row,'保存布置','save').disabled=Object.keys(draft.conflicts).length>0;
    drawer.append(row);
    if(entry && !draft.catalog){
      const arrows=el('div',undefined,'house-nudges');
      for(const [name,label] of [['left','向左'],['right','向右'],['up','向后'],['down','向前']])
        addButton(arrows,label,false,{nudge:name});
      drawer.append(arrows);
    }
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
      if(draft.conflicts[key] || !sameItem(common,theirs))conflicts[key]=(mine||theirs||common)[0];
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
    return JSON.stringify([model.role,model.boyRole,model.paired,model.supper,kitchenDraft]);
  }
  function renderSupper(place,x,y,size) {
    if(place!=='kitchen' || !model?.supper)return;
    const {step,dish}=model.supper, recipe=recipes[dish];
    if(!recipe)return;
    const top=y-size*.43;
    if(step==='serve')sprite(kitchenArt,recipe.art,3,3,x,top,size*.48);
    else recipe.items.forEach((item,i)=>sprite(kitchenArt,item,3,3,x+(i-.5)*size*.24,top,size*.26));
  }
  function renderCook() {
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
  function renderNotes() {
    // Keep the live text field mounted when another resident walks or leaves a note.
    if(!drawer.querySelector('textarea')) {
      drawer.replaceChildren();
      drawer.append(panelHeading('茶几纸条'));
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
    const existing=draft.items[selected];
    if(existing && category(existing[0])===slot){
      if(existing[0]!==id)positionPiece(selected,[id,...existing.slice(1)]);
    }
    else addPiece(id);
    render();draw();
  }
  function openOverview() {
    ++intent;closePanel();overview=true;notice='';floorMark=null;
    ({zoom,panX,panY}=overviewView||{zoom:1,panX:0,panY:0});render();animateCamera();
  }
  let portraitSession=null;
  async function clickControl(data) {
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
    if(data.room){await visit(data.room);return;}
    if(writing || travel)return;
    if(panel==='wardrobe'){await changeWardrobe(data);return;}
    if(panel==='portrait'){await portraitSession?.act(data);return;}
    if(data.command==='portrait'){openPanel('portrait');return;}
    if(data.command==='rugs' && model.rugs && !overview){
      if(await leaveChoice())openPanel('rugs');
      return;
    }
    if(panel==='rugs'){
      if(data.rug && Object.keys(rugNames).includes(data.rug)){
        rugChoice={style:data.rug,previous:model.rugs[currentRoom]};notice='';render();draw();
      }else if(data.command==='rug-save' && await update({action:'rug',place:currentRoom,...rugChoice})){
        closePanel();notice='地毯已保存。';render();draw();
      }
      return;
    }
    if(data.fixture && data.stairType && panel==='fixtures'){
      await update({action:'fixture',fixture:data.fixture,type:data.stairType});return;
    }
    if(data.fixture && data.fixtureStyle && panel==='fixtures'){
      await update({action:'fixture',fixture:data.fixture,finish:data.fixtureStyle});return;
    }
    if(data.command==='fixtures' && !overview){openPanel('fixtures');return;}
    if(data.nudge && draft?.items[selected]){
      const [id,x,y,flip]=draft.items[selected], [dx,dy]={left:[-5,0],right:[5,0],up:[0,-5],down:[0,5]}[data.nudge];
      positionPiece(selected,[id,x+dx,y+dy,flip]);render();draw();return;
    }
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
    if(data.photo && panel==='frame' && canEditFrame(currentRoom)){
      if(await update({action:'frame',place:currentRoom,photo:data.photo})){closePanel();render();draw();}
      return;
    }
    if(data.reply){reply=[...model.notes,...olderNotes].find(n=>n.seq===Number(data.reply));noteKey='';render();drawer.querySelector('textarea').focus();return;}
    if(data.dish && recipes[data.dish] && model.supper?.step!=='prepare'){
      kitchenDraft={id:uid(),previousId:model.supper?.id || null,dish:data.dish,items:[],progress:0};
      render();return;
    }
    if(data.cookItem!==undefined){selectCookItem(Number(data.cookItem));return;}
    const cmd=data.command;
    if(panel==='more' && Object.keys(lightChoices).includes(data.houseLight)){
      lightChoice=data.houseLight;
      try{localStorage.setItem('heart-home-light',lightChoice);}catch{}
      closePanel();draw();render();return;
    }
    if(cmd==='quiet-motion'){
      quietMotion=!quietMotion;
      try{localStorage.setItem('heart-home-quiet',quietMotion?'1':'0');}catch{}
      draw();render();return;
    }

    if(cmd==='decorate'||cmd==='wardrobe'||cmd==='more'){++intent;openPanel(cmd);return;}
    if(cmd==='frame'){openPanel('frame');return;}
    if(['notes','cook','light','water','rest'].includes(cmd)){
      const seat=pieces(currentRoom).find(p=>p.slot==='seat');
      if(cmd==='rest' && !seat){notice='可以先在这里摆一张床或椅子。';render();return;}
      const target=cmd==='rest'?pieceTarget(currentRoom,seat):roomAction(cmd);
      closePanel();render();draw();
      if(target)interact(target);
      else{++intent;useFurniture(cmd,null);}
      return;
    }
    if(cmd==='flowers'||cmd==='journal'){openPanel(cmd);return;}
    if(cmd==='find'){
      const room=model.positions[peer()];
      await visit(room);
      if(model && !overview && currentRoom===room && model.positions[peer()]===room){
        roomFocusX=projectFloor(room,desiredScene(),...anchor(peer()))[0];panX=0;draw();
      }
      return;
    }
    if(cmd==='accept-invite' && model.invite){
      const {place,id}=model.invite;
      await visit(place);
      if(!overview && model?.positions[model.role]===place && currentRoom===place){
        await update({action:'invite',place,id,accept:true});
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
    if(cmd==='keep'){await update({action:'bouquet',step:'keep',id:model.bouquet.id});return;}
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
    if(cmd==='catalog' && draft){draft.catalog=!draft.catalog;render();draw();return;}
    if(cmd==='undo' && draft?.history.length){
      const old=draft.history.pop();draft.items=old.items;selectPiece(old.selected);render();draw();return;
    }
    if(cmd==='copy' && draft?.items[selected]){addPiece(draft.items[selected][0]);render();draw();return;}
    if(cmd==='flip' && draft?.items[selected] && catalog[draft.items[selected][0]].flip){rememberLayout();draft.items[selected][3]=!draft.items[selected][3];render();draw();return;}
    if(cmd==='remove' && draft){rememberLayout();delete draft.items[selected];selectPiece(Object.keys(draft.items)[0]);render();draw();return;}
    if(cmd==='save' && draft){
      mergeLayout();
      if(Object.keys(draft.conflicts).length){render();draw();return;}
      for(const [key,item] of Object.entries(draft.items)){
        if(sameFootprint(draft.base[key],item))continue;
        const problem=placementProblem(key,item);
        if(problem){selectPiece(key);notice=furnitureName(item[0])+'：'+problem;render();draw();return;}
      }
      if(await update({action:'arrange',place:currentRoom,pieces:draft.items,version:draft.version})){
        recordDraft(true);closePanel();notice='布置已保存。';render();draw();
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
  const roomIcons={living:'loveseat',kitchen:'range',bedroom:'bed',balcony:'plant',terrace:'armchair'};
  for(const place of roomOrder){
    const {name,floor}=places[place],button=addButton(roomBar,name,false,{room:place,floor});
    button.replaceChildren(el('span',name,'house-room-caption'),el('small',floor,'house-room-floor'));
    thumb(button,'furniture',furnitureIds.indexOf(roomIcons[place]),4,3);
  }
  house.addEventListener('keydown',event=>{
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
  function hitAt(p) {
    return [...hits].reverse().find(h=>{
      if(h.place!==currentRoom || p.sx<h.x || p.sx>=h.x+h.w || p.sy<h.y || p.sy>=h.y+h.h)return false;
      return nav.hitPiece?.(h.asset,p.sx-h.x,p.sy-h.y,h.w,h.h,h.flipped) ?? true;
    });
  }
  function targetAt(point,touch) {
    const hit=hitAt(point);
    if(hit || !touch)return hit;
    const tolerance=8/camera.scale;
    for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0]]){
      const near=hitAt({sx:point.sx+dx*tolerance,sy:point.sy+dy*tolerance});
      if(near)return near;
    }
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
    if(!active || !model || writing || travel || transition || !camera || (e.pointerType==='mouse' && e.button!==0))return;
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      cancelDrag();gesture={pinch:Math.max(1,pinchDistance()),zoom,moved:true};return;
    }
    if(pointers.size!==1)return;
    const p=worldPoint(e),hit=overview?null:targetAt(p,e.pointerType==='touch');
    gesture={x:e.clientX,y:e.clientY,panX,panY,moved:false,hit};
    if(hit?.slot && panel==='decorate' && draft.items[hit.slot]){
      selectPiece(hit.slot);
      drag={key:hit.slot,original:[...draft.items[hit.slot]],x:p.x,y:p.y};
      notice='';render();draw();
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
    if(!active || writing || !last){draw();return;}
    if(placed && panel==='decorate' && draft){
      const item=draft.items[finishedDrag.key];
      draft.items[finishedDrag.key]=finishedDrag.original;
      if(!sameItem(item,finishedDrag.original))positionPiece(finishedDrag.key,item);
      render();draw();return;
    }
    if(last.moved){draw();return;}
    if(panel==='rugs')return;
    if(panel==='decorate'){
      const p=worldPoint(e),item=draft?.items[selected];
      if(item && !last.hit?.slot && p.x>=0 && p.x<=4 && p.y>=0 && p.y<=4){
        positionPiece(selected,[item[0],clamp(Math.round(p.x*100),22,378),clamp(Math.round(p.y*100),22,378),item[3]]);
        render();draw();
      }
      return;
    }
    if(panel){void clickControl({command:'close'});return;}
    if(overview){const room=panoramaRoom(e);if(room)void visit(room);return;}
    if(last.hit){interact(last.hit);return;}
    const p=worldPoint(e);
    if(p.x>=0 && p.x<=4 && p.y>=0 && p.y<=4)walk([p.x,p.y]);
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
    if(active && panel!=='wardrobe')studioReturn=null;
    if(!closeEditorAfterChoice && active && next!==credential && dirtyEditor())recordDraft();
    ++generation;++intent;++galleryTicket;
    clearTimeout(timer);if(poll)poll.abort();poll=null;writing=false;
    clearTimeout(arrivalTimer);motionFlight?.controller.abort();motionFlight=null;motion=null;floorMark=null;actionEffect=null;travel=null;
    entering=false;active=!!next;credential=next;nativePlatform=platform;controls.disabled=false;
    seatOffer=null;flowerRequest=null;model=null;markingRead=0;framePhotos.clear();noteText='';noteKey='';olderNotes=[];trails={};notice='';
    kitchenDraft=null;kitchenPointer=null;kitchenServeTap=null;kitchenDraggedAt=-Infinity;
    camera=null;overviewView=null;roomFocusX=null;overview=true;currentRoom='living';transition=null;zoom=1;panX=panY=0;pointers.clear();gesture=null;closePanel();tools.replaceChildren();render();draw();
    if(active)void read();
  }
  if(standalone)window.heartHomeNative=(token,platform)=>switchActivity(token,['ios','android'].includes(platform)?platform:'');
  else window.addEventListener('heart-home-visibility',e=>{let token='';try{if(e.detail?.visible)token=localStorage.getItem('heart-note-session');}catch{}switchActivity(token);});
  document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(document.hidden){if(poll)poll.abort();}else if(active){draw();void read();}});
  const assets=[furniture,cottage], opening=house.querySelector('.house-opening');
  const ready=new Set(),failed=new Set();
  function openingState(){
    const sceneReady=!entering && ((!overview && desiredScene().mode==='interior') || overviewSettled);
    const value=ready.size+Number(!!model && sceneReady),finished=value===assets.length+1;
    opening.classList.toggle('entered',finished);
    opening.setAttribute('aria-hidden',String(finished));opening.querySelector('progress').max=assets.length+1;opening.querySelector('progress').value=value;
    const problem=failed.size>0 || (!model && !!notice);
    opening.querySelector('button').hidden=!problem;
    opening.querySelector('p').textContent=failed.size?'有素材未能载入':notice && !model?'正在重新连接小家…':
      ready.size<assets.length?'准备房间和家具…':model?'欢迎回家':'正在取回你们的布置…';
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
    if(active && !poll)void read();openingState();
  }
  assets.forEach(track);
  function loadSceneArt(image,src){
    return new Promise(resolve=>{
      const deadline=setTimeout(()=>resolve(false),6500);
      const settled=loaded=>{clearTimeout(deadline);resolve(loaded);};
      image.addEventListener('load',async()=>{
        try{if(image.decode)await image.decode();}catch{settled(false);return;}
        settled(image.naturalWidth>0);
      },{once:true});
      image.addEventListener('error',()=>settled(false),{once:true});
      image.src=src;
    });
  }
  async function openArt(){
    portraitReady=!!scenes && await loadSceneArt(portraitCottage,'home-portrait-overview.webp');
    if(!portraitReady){
      chainOverviewReady=await loadSceneArt(chainCottage,'home-chain-overview.webp');
      if(!chainOverviewReady)wideOverviewReady=await loadSceneArt(wideCottage,'home-wide-overview.webp');
    }
    overviewSettled=true;openingState();draw();
  }
  function ensureRoomArt(place,legacyOnly=false){
    if(!legacyOnly && scenes?.plates[place] && !scenes.materialsReady(place,model?.fixtures))
      delete roomArtReady[place];
    if(roomArtReady[place])return roomArtReady[place];
    return roomArtReady[place]=(async()=>{
      try{
        if(legacyOnly)throw new Error('fixture material');
        await scenes.loadRoom(place,model?.fixtures);
      }catch{
        const chain=place!=='kitchen' && await loadSceneArt(chainRoomImages[place],'home-chain-'+place+'.webp');
        if(chain)chainInteriorReady.add(place);
        else if(place!=='terrace'){
          if(await loadSceneArt(wideRoomImages[place],'home-wide-'+place+'.webp'))wideInteriorReady.add(place);
          else if(await loadSceneArt(roomImages[place],'home-room-'+place+'.webp'))interiorReady.add(place);
        }
        if(transition?.from?.place===place || transition?.to?.place===place)transition=null;
        if(camera?.place===place && camera.layered)camera=null;
        delete scenes?.plates[place];
        if(!chainInteriorReady.has(place) && !wideInteriorReady.has(place) && !interiorReady.has(place))
          delete roomArtReady[place];
      }
      openingState();
      if(active && !overview && currentRoom===place && !transition)animateCamera();
      else draw();
    })();
  }
  void openArt();
  if(window.ResizeObserver)new ResizeObserver(()=>{
    house.style.setProperty('--editing-inset',(controls.offsetHeight+16)+'px');
  }).observe(controls);
  if(window.ResizeObserver)new ResizeObserver(()=>draw()).observe(canvas);else window.addEventListener('resize',()=>draw());
  render();draw();
})();
