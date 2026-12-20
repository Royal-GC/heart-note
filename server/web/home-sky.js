'use strict';

// Coordinates are normalized against the complete source image, not the
// circular crop. Only the selected full-resolution photograph is decoded.
window.HeartSky=(()=>{
  const hubble='哈勃空间望远镜',webb='韦布 · 近红外',team='NASA, ESA, CSA, STScI';
  const fields=[
    {id:'moon',label:'月球',name:'月球正面',mission:'月球勘测轨道飞行器',fit:.963,
      intro:'从暗色的月海往南看，明亮的射纹在月面上交错。',credit:'NASA/Goddard Space Flight Center/Arizona State University',
      features:[
        ['第谷坑',.461,.840,3.15,'沿着亮线往回找，交会处就是第谷撞击坑。撞击抛出的物质留下一道道射纹。'],
        ['哥白尼坑',.371,.421,3.5,'这座环形山四周的浅色射纹像一朵绽开的花，向四周的暗色平原铺开。'],
        ['静海',.750,.448,2.55,'静海的表面覆盖着冷却后的熔岩。它比周围的月陆更暗。']
      ]},
    {id:'jupiter',label:'木星',name:'木星的云带',mission:hubble,fit:1.23,
      intro:'顺着斜穿镜面的彩色云带找一找，橙红色的风暴藏在哪一条里？',credit:'NASA, ESA, A. Simon (Goddard Space Flight Center), and M.H. Wong (University of California, Berkeley)',
      features:[
        ['大红斑',.595,.572,3.1,'这片橙红色的椭圆是一场巨大的风暴。留意它周围向两侧弯折的浅色云带。'],
        ['白色涡旋',.591,.714,3.65,'沿着大红斑下方的褐色云带，可以找到一串小得多的白色椭圆。'],
        ['赤道云带',.445,.471,2.45,'明亮的黄白色云带旁，细细的红褐色云丝卷成一道道波浪。']
      ]},
    {id:'saturn',label:'土星',name:'土星与光环',mission:'卡西尼号',fit:1.08,
      intro:'从光环左端出发，沿着它绕过土星。试试看能分辨出几道环？',credit:'NASA/JPL/Space Science Institute',
      features:[
        ['环缝',.137,.499,3.55,'光环弯折处的暗线最容易辨认。较宽的暗缝将两条明亮的主环分开。'],
        ['环影',.49,.461,3.15,'细看横穿球面的光环，它旁边还紧贴着一条投在云层上的暗影。'],
        ['云带',.52,.629,3.45,'金色和浅灰色的云带一层层平铺在光环下方，越靠近边缘，颜色越深。']
      ]},
    {id:'cliffs',label:'星崖',name:'船底座 · 宇宙悬崖',mission:webb,credit:team,
      intro:'蓝色天幕下，气体与尘埃的边缘被恒星照亮，像一道起伏的山脊。',features:[
        ['孤峰',.193,.304,2.72,'山脊左侧伸出一根弯曲的尘柱，细窄的顶部镶着一道亮边。'],
        ['峰顶',.454,.389,3.05,'顺着亮边找到这处高点，粉红色的光从层层褐色尘埃里透出来。'],
        ['星芒',.869,.244,2.54,'亮星周围有细长的光刺。这是光经过望远镜的镜面和支架时产生的衍射。']
      ]},
    {id:'pillars',label:'创生之柱',name:'鹰状星云 · 创生之柱',mission:webb,
      credit:team+' · 影像处理 Joseph DePasquale, Anton Koekemoer, Alyssa Pagan (STScI)',
      intro:'三根气体和尘埃组成的巨柱朝右上方延伸，近红外影像让更多星光透了出来。',features:[
        ['蓝色边缘',.808,.209,2.78,'沿最高的柱子往上看，柱顶的金色褶皱外包着一层很薄的蓝光。'],
        ['红色尖端',.856,.342,3.74,'中间这根柱子的尖端有一道红色的波纹。年轻恒星喷出的物质会在这里激起冲击波。'],
        ['尘柱深处',.268,.744,2.4,'左下方还有一根更暗的尖柱。近红外光穿过较薄的尘埃，显出许多星点。']
      ]},
    {id:'ring',label:'环状星云',name:'环状星云 · M57',mission:webb,
      credit:'ESA/Webb, NASA, CSA, M. Barlow (UCL), N. Cox (ACRI-ST), R. Wesson (Cardiff University)',
      intro:'一颗暮年的恒星抛出了外层气体。放大这圈亮环，可以看见许多细密的团块。',features:[
        ['中央空腔',.50,.48,2.26,'亮环围成的空腔里依然有气体。蓝绿色的纹理在中心附近变得很淡。'],
        ['环上细丝',.306,.369,3.24,'一缕缕细丝交织在明亮的环上，朝中心的一侧还伸出许多小尖角。'],
        ['外晕',.60,.218,2.6,'从红色的边缘往外找，许多微弱的光丝一直延伸到暗处。']
      ]},
    {id:'orion',label:'猎户座',name:'猎户座大星云 · M42',mission:hubble,
      credit:'NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team',
      intro:'粉红色的云气里藏着年轻的恒星，暗色尘埃在亮区边缘勾出清晰的轮廓。',features:[
        ['明亮核心',.444,.447,2.58,'这里的年轻恒星照亮了周围大片云气。注意核心左侧明暗交错的边缘。'],
        ['暗尘带',.259,.234,2.88,'这道弯曲的暗影挡在亮区前面，把粉红色的小片星云分隔开来。'],
        ['弧形亮边',.843,.493,3.38,'靠近右侧的红色亮弧，边缘由一层层薄薄的褶皱勾勒出来。']
      ]},
    {id:'whirlpool',label:'涡状星系',name:'涡状星系 · M51',mission:hubble,
      credit:'NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)',
      intro:'从明亮的星系中心沿着蓝色旋臂向外走，另一颗较小的星系就在旁边。',features:[
        ['星系核心',.387,.485,2.8,'暖色的核心周围缠绕着深色的尘带，一圈圈向外伸展。'],
        ['伴星系',.834,.311,2.62,'画面右上的小星系是 NGC 5195。深色的尘埃带从它明亮的中心附近经过。'],
        ['旋臂',.434,.145,2.82,'旋臂上的蓝色星团和粉红色亮点相间，勾勒出一条弧线。']
      ]}
  ];
  const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
  function render(root,{el,addButton,command,paired}){
    const panel=el('div',undefined,'sky-window');
    const rail=el('nav',undefined,'sky-targets');
    rail.setAttribute('aria-label','选择天体');
    const line=el('div',undefined,'sky-title'),title=el('strong'),sub=el('small');
    const stage=el('div',undefined,'sky-stage'),lens=el('div',undefined,'sky-lens');
    const cv=el('canvas'),c=cv.getContext('2d',{alpha:false});
    const meter=el('span',undefined,'sky-zoom'),markers=el('div',undefined,'sky-features');
    const caption=el('p'),handles=el('div',undefined,'sky-handles');
    const credit=el('details'),source=el('small');
    caption.setAttribute('aria-live','polite');
    credit.append(el('summary','影像来源与说明'),source);
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    let field,photo,scale=1,w=1,h=1,x=0,y=0,frame=0,pin=-1,flat=false,tap=null;
    const pointers=new Map();
    const local=(box,label,action)=>{
      const b=addButton(box,label,false,{});b.removeAttribute('aria-pressed');
      b.onclick=e=>{e.stopPropagation();action();};return b;
    };
    const tabs=fields.map((f,i)=>{
      const b=local(rail,f.label,()=>select(i));
      const thumb=el('i');thumb.style.backgroundPosition=i*100/(fields.length-1)+'% center';
      b.prepend(thumb);return b;
    });
    const features=[0,1,2].map(i=>local(markers,'',()=>inspect(i)));
    const minus=local(handles,'−',()=>zoom(scale/1.36));
    const home=local(handles,'全貌',()=>center(true));
    const plus=local(handles,'＋',()=>zoom(scale*1.36));
    const mode=local(handles,'看全图',()=>{
      flat=!flat;
      mode.setAttribute('aria-pressed',String(flat));mode.textContent=flat?'圆镜':'看全图';
      stage.classList.toggle('is-photo',flat);layout();center(false);
    });
    minus.setAttribute('aria-label','缩小');plus.setAttribute('aria-label','放大');
    handles.insertBefore(meter,home);
    function layout(){
      const ratio=photo.naturalWidth/photo.naturalHeight||1;
      const fit=flat?1:field.fit||Math.max(ratio,1/ratio)*1.006;
      w=flat?1:fit*Math.min(1,ratio);h=flat?1:fit*Math.min(1,1/ratio);
      const aspect=flat?ratio:1;
      cv.width=Math.round(1080*Math.min(1,aspect));cv.height=Math.round(1080*Math.min(1,1/aspect));
      lens.style.width=100*Math.min(1,aspect)+'%';lens.style.aspectRatio=String(aspect);
      c.setTransform(cv.width,0,0,cv.height,0,0);c.imageSmoothingQuality='high';
    }
    function paint(){
      c.fillStyle='#000';c.fillRect(0,0,1,1);
      const wide=w*scale,tall=h*scale;
      // Space around the small discs is real black sky. The extended fields
      // always reach the rim and cannot be dragged off the photographic plate.
      const limit=n=>Math.max(0,(n-1)*.5)+(!flat&&field.fit ? .20*(1-1/scale) : 0);
      x=clamp(x,-limit(wide),limit(wide));y=clamp(y,-limit(tall),limit(tall));
      if(photo.naturalWidth)c.drawImage(photo,.5+x-wide/2,.5+y-tall/2,wide,tall);
      if(!flat){
        const shade=c.createRadialGradient(.5,.5,.32,.5,.5,.5);
        shade.addColorStop(0,'#03102400');shade.addColorStop(.83,'#0310241c');shade.addColorStop(1,'#04101ca6');
        c.fillStyle=shade;c.fillRect(0,0,1,1);
        c.save();c.translate(.5,.5);c.strokeStyle='#fff5ccd4';c.lineWidth=.0023;
        for(let i=0;i<72;i++){
          c.beginPath();c.moveTo(.493,0);c.lineTo(i%18===0?.456:i%6===0?.474:.486,0);c.stroke();
          c.rotate(Math.PI/36);
        }
        c.restore();
      }
      if(pin>=0){
        const [,px,py]=field.features[pin];
        c.save();c.translate(.5+x+(px-.5)*wide,.5+y+(py-.5)*tall);
        c.scale(Math.min(1,cv.height/cv.width),Math.min(1,cv.width/cv.height));
        c.strokeStyle='#fff9d3';c.lineWidth=.004;c.shadowColor='#081023';c.shadowBlur=4;
        for(let i=0;i<4;i++){
          c.beginPath();c.arc(0,0,.067,-.39,.39);c.stroke();c.rotate(Math.PI/2);
        }
        c.restore();
      }
      meter.textContent=scale.toFixed(1)+'×';
      minus.disabled=scale<=1.001;plus.disabled=scale>=3.999;
      home.disabled=scale<=1.001&&Math.abs(x)+Math.abs(y)<.001;
    }
    function focus(i){
      pin=i;
      for(const [k,b] of features.entries())b.setAttribute('aria-pressed',String(k===pin));
      caption.textContent=pin<0?field.intro:field.features[pin][4];
    }
    function move(z,tx,ty,animate){
      cancelAnimationFrame(frame);
      const from={x,y,scale},t0=performance.now();
      function tick(now){
        if(!panel.isConnected)return;
        const u=clamp((now-t0)/375,0,1),t=u*u*(3-2*u);
        scale=from.scale*(1-t)+t*z;x=from.x*(1-t)+tx*t;y=from.y*(1-t)+ty*t;paint();
        frame=u<1?requestAnimationFrame(tick):0;
      }
      if(animate&&!reduce.matches)frame=requestAnimationFrame(tick);
      else{frame=0;scale=z;x=tx;y=ty;paint();}
    }
    function center(animate){focus(-1);move(1,0,0,animate);}
    function inspect(i){
      if(pin===i){center(true);return;}
      focus(i);
      const [,px,py,z]=field.features[i];
      move(z,(.5-px)*w*z,(.5-py)*h*z,true);
    }
    function zoom(amount,u=0,v=0,animate=true){
      const next=clamp(amount,1,4);
      move(next,u-(u-x)*next/scale,v-(v-y)*next/scale,animate);
    }
    function select(i){
      field=fields[i];pointers.clear();tap=null;
      tabs.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
      rail.scrollLeft=tabs[i].offsetLeft-(rail.clientWidth-tabs[i].offsetWidth)/2;
      title.textContent=field.name;sub.textContent=field.mission;
      features.forEach((b,k)=>{b.textContent=field.features[k][0];b.disabled=true;});
      credit.open=false;source.textContent=field.credit+'。这里展示的是任务公开影像，不能反映此刻的天空。'+
        (field.mission===webb?'韦布的近红外影像经过配色处理。':'');
      cv.setAttribute('aria-label',field.label+'影像，拖动查看，双指缩放或双击放大');
      const image=photo=new Image();
      layout();center(false);mode.disabled=plus.disabled=true;
      lens.setAttribute('aria-busy','true');caption.textContent='正在打开影像…';
      image.onload=()=>{
        if(photo!==image)return;
        lens.setAttribute('aria-busy','false');features.forEach(b=>b.disabled=false);mode.disabled=false;
        layout();center(false);
      };
      image.onerror=()=>{
        if(photo!==image)return;
        lens.setAttribute('aria-busy','false');caption.textContent='影像没能打开，再点一次天体即可重试。';
      };
      image.src='home-sky-'+field.id+'.webp';
    }
    const point=e=>{
      const r=cv.getBoundingClientRect();
      return [(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5];
    };
    const distance=([a,b])=>Math.max(1,Math.hypot((b[0]-a[0])*cv.width,(b[1]-a[1])*cv.height));
    cv.onpointerdown=e=>{
      if(!photo.naturalWidth||e.button!==0||pointers.size>=2)return;
      cancelAnimationFrame(frame);frame=0;
      const p=point(e);cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,p);
      const now=performance.now();
      if(pointers.size===1&&tap&&now-tap.at<335&&distance([p,tap.p])<85){
        if(scale>1.04)center(true);else zoom(2.4,...p);
        tap=null;
      }else tap=pointers.size===1?{p,at:now}:null;
    };
    cv.onpointermove=e=>{
      if(!pointers.has(e.pointerId))return;
      const old=[...pointers.values()],last=pointers.get(e.pointerId),p=point(e);
      const dx=p[0]-last[0],dy=p[1]-last[1];
      if(tap&&distance([p,tap.p])<9)return;
      tap=null;pointers.set(e.pointerId,p);
      if(pin>=0)focus(-1);
      if(pointers.size===2){
        const pair=[...pointers.values()],[a,b]=pair;
        x+=dx/2;y+=dy/2;
        zoom(scale*distance(pair)/distance(old),(a[0]+b[0])/2,(a[1]+b[1])/2,false);
      }else move(scale,x+dx,y+dy,false);
    };
    cv.onpointerup=cv.onlostpointercapture=e=>pointers.delete(e.pointerId);
    cv.onpointercancel=e=>{tap=null;pointers.delete(e.pointerId);};
    cv.onwheel=e=>{
      if(!photo.naturalWidth)return;
      e.preventDefault();if(pin>=0)focus(-1);zoom(scale*Math.exp(-e.deltaY*.002),...point(e),false);
    };
    line.append(title,sub);lens.append(cv);stage.append(lens);
    panel.append(rail,line,stage,handles,markers,caption);root.append(panel);
    const footer=el('div',undefined,'sky-footer');
    if(paired)command(footer,'邀请对方看星星','invite');
    root.append(footer,credit);select(0);
  }
  return {render};
})();
