// The close-up and the actual monitor share artwork, wallpaper and the active app.
window.HeartDesktop=(()=>{
  const themes={lake:'湖畔',night:'星夜',orchard:'花野'};
  const apps={stack:'花砖叠叠',bounce:'星光弹球',notes:'纸条',wardrobe:'衣橱',gramophone:'唱片'};
  const inks=['#ed7971','#e5a336','#599f95','#8973b7','#34657c','#f0ae77'];
  function wallpaper(c,theme){
    const night=theme==='night',pink=theme==='orchard';
    function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
    function path(d,color){c.fillStyle=color;c.fill(new Path2D(d));}
    function dot(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
    const grad=(y,h,...colors)=>{
      const f=c.createLinearGradient(0,y,0,y+h);colors.forEach((v,i)=>f.addColorStop(i/(colors.length-1),v));return f;
    };
    rect(0,0,640,388,night?grad(0,245,'#18224a','#505391','#edaaa4'):pink?
      grad(0,240,'#819dcc','#f1b2ae','#ffdfa6'):grad(0,240,'#4397bd','#a3d9d5','#ffe3bb'));
    const s=night?429:417,t=night?94:131;
    for(let i=5;i>0;i--)dot(s,t,36+i*9,'#fffedf13');
    dot(s,t,36,'#fff2ba');
    if(night){
      dot(s-12,t-12,31,'#3d467e');
      for(let i=1;i<90;i++)dot((i*713)%640,(i*i*17)%165,i%5===0?1.8:.95,'#fff8d9bd');
      for(let i=0;i<3;i++){
        const x=105+i*183,y=91-i*31;
        c.save();c.translate(x,y);c.rotate(-.37);
        path('M0 0 L86 -1.5 L0 3 Z','#fff1bba6');dot(0,2,2.2,'#fff9de');c.restore();
      }
    }else{
      for(const [x,y,k] of [[487,105,.8],[284,129,.57],[159,54,.42],[-10,112,1.13],[567,55,.52]]){
        c.save();c.translate(x,y);c.scale(k,k);
        path('M0 0 Q9 -16 36 -13 Q39 -39 64 -38 Q86 -61 110 -24 Q146 -31 151 -7 L186 0Z','#fffbec99');c.restore();
      }
      for(const [x,y] of [[345,88],[362,77],[322,92]]){
        c.save();c.translate(x,y);path('M-10 -5 Q-1 -5 0 0 Q5 -8 13 -6 Q3 -2 0 4 Q-4 -2 -10 -5','#335361');c.restore();
      }
    }
    path('M0 154 L69 141 L139 179 L223 131 L281 167 L337 162 L449 200 L523 161 L550 166 L640 125 V260 H0Z',night?'#5e5986':pink?'#b47986':'#7799ac');
    path('M0 165 Q104 139 204 183 T413 219 Q498 178 560 172 L640 139 V267 H0Z',night?'#383e6a':pink?'#8b6a78':'#4c7e89');
    path('M0 196 Q70 172 212 201 L349 229 L302 234 H0ZM437 231 L541 192 Q578 177 640 177 V240Z',night?'#1e304d':pink?'#52604f':'#1d5964');
    rect(0,231,640,157,night?grad(231,150,'#785d8a','#233960','#142647'):pink?
      grad(231,145,'#efac88','#788d69','#304d4a'):grad(231,147,'#8accbc','#42a9af','#22658a'));
    for(let i=0;i<70;i++){
      const x=i*223%634,y=232+(i*i*73)%144;
      rect(x,y,3+i%16,1.7,'#fffad640');
    }
    for(let i=0;i<17;i++)rect(s-24+Math.sin(i*7)*18,234+i*4,49-i*1.2,2.7,'#ffe299be');
    // A lit cottage on the near shore.
    path('M-1 274 Q91 251 205 266 L293 299 Q110 285 -1 316Z',night?'#172843':'#234645');
    for(const [x,y,k] of [[44,276,1.14],[181,270,1],[217,277,.82],[500,263,.74],[528,268,1],[613,264,1.37]]){
      c.save();c.translate(x,y);c.scale(k,k);
      if(pink){
        rect(-4,-57,8,63,'#5a4753');
        for(let i=0;i<16;i++)dot(Math.sin(i*3.1)*27,-58+Math.cos(i*7)*18,19,i%2?'#f79e96':'#ffd0b8');
      }else{
        path('M-24 0 L-12 -23 H-20 L-8 -44 H-13 L0 -78 L14 -44 H9 L20 -23 H13 L24 0Z',night?'#192542':'#245252');
      }
      c.restore();
    }
    rect(79,225,76,41,night?'#9c605e':'#ffd291');
    path('M68 229 L118 195 L166 229Z',night?'#522f4a':'#b85245');
    rect(98,236,14,15,'#fff3af');rect(128,236,13,30,'#734443');
    path('M390 327 Q473 254 640 252 V388 H0 V351 Q188 361 390 327Z',night?'#172340':pink?'#405649':'#1a535a');
    for(let i=0;i<47;i++)dot(441+i*49%211,337+i*19%51-i%5*9,1+i%3,night?'#ffe790':pink?'#ffbbad':'#fae4ae');
  }
  function icon(c,i,x,y,r){
    c.save();c.translate(x,y);c.scale(r/24,r/24);
    c.fillStyle=inks[i];c.beginPath();c.roundRect(-24,-24,48,48,12);c.fill();
    c.strokeStyle='#fffbee';c.fillStyle='#fffbee';c.lineWidth=3.1;c.lineJoin='round';c.lineCap='round';
    const paths=['M-13 -12 H-3 V-2 H-13 Z M-13 3 H-3 V13 H-13 Z M2 3 H12 V13 H2 Z',
      'M0 -16 L5 -5 L16 -4 L8 4 L10 15 L0 9 L-10 15 L-8 4 L-16 -4 L-5 -5Z',
      'M-15 -10 H15 V11 H-15Z M-14 -8 L0 2 L14 -8',
      'M-5 -11 Q0 -3 5 -11 L14 -6 L12 1 L8 -1 V12 H-8 V-1 L-12 1 L-14 -6Z',
      'M-5 8 V-10 L11 -13 V4 M-5 -4 L11 -7'];
    const shape=new Path2D(paths[i]);
    if(i===1){
      c.fill(shape);c.beginPath();c.moveTo(-11,17);c.lineTo(11,17);c.stroke();
    }else c.stroke(shape);
    if(i===4)for(const [a,b] of [[-9,8],[7,5]]){c.beginPath();c.ellipse(a,b,5,4,-.3,0,Math.PI*2);c.fill();}
    c.restore();
  }
  function monitor(c,theme,app){
    c.save();c.scale(c.canvas.width/640,c.canvas.height/388);wallpaper(c,theme);
    const box=(x,y,w,h,r,color)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();};
    if(app==='stack'||app==='pairs'){
      box(156,18,328,353,22,'#183f41ef');
      for(let i=0;i<8;i++)for(let j=0;j<((i*3+1)%5)+1;j++)
        box(171+i*38,319-j*38,34,34,5,inks[(i+j)%4]);
      for(const [x,y] of [[0,0],[0,1],[1,1]])box(324+38*x,46+38*y,34,34,5,'#e5a336');
    }else if(app==='bounce'||app==='stars'){
      box(46,18,548,353,22,'#171e44cf');
      for(let i=0;i<7;i++)for(let j=0;j<4;j++)if(i+j!==3)box(65+i*74,42+j*34,67,28,8,inks[j]);
      box(178,319,154,19,9,'#ffe298');box(343,224,22,22,11,'#fff4c2');
    }else{
      box(54,46,189,82,21,'#17354b96');
      c.font='bold 51px system-ui';c.fillStyle='#fffbe4';
      c.fillText(new Date().toTimeString().slice(0,5),76,105);
      box(116,285,408,86,25,'#fffdf1e8');
      for(let j=0;j<5;j++)icon(c,j,164+j*78,328,31);
    }
    c.restore();
  }
  function create({el,addButton,command}){
    let timer,release;
    const cancel=()=>{clearTimeout(timer);timer=0;release?.();release=null;};
    function close(){cancel();}
    function render(container,info,device){
      cancel();
      const {on,theme='lake'}=device;
      const app=({pairs:'stack',stars:'bounce'})[device.app]||device.app||'desktop';
      const casing=el('div',undefined,'pc-case');
      if(!on){
        const pane=el('div',undefined,'pc-sleep');
        const art=el('canvas');art.width=art.height=328;
        const image=window.HomeResidents?.prop('workstation',{angle:0,on:true,theme,phase:0,track:0,pixels:328,occupied:false});
        if(image)art.getContext('2d').drawImage(image.image,0,0);
        const text=el('div');text.append(el('strong','电脑已关机'),el('p','坐好了，玩一局吧。'));
        command(text,'开机','power').classList.add('cook-primary');
        pane.append(art,text);container.append(pane);return;
      }
      const display=el('div',undefined,'pc-display');
      const cv=el('canvas');cv.width=960;cv.height=582;
      const ctx=cv.getContext('2d');ctx.scale(1.5,1.5);wallpaper(ctx,theme);
      display.append(cv);casing.append(display);
      const bar=el('div',undefined,'pc-bar');
      if(app==='desktop'){
        const time=el('strong',new Date().toTimeString().slice(0,5),'pc-time');
        const sync=()=>{if(!time.isConnected)return;time.textContent=new Date().toTimeString().slice(0,5);timer=setTimeout(sync,1000);};
        timer=setTimeout(sync,1000);
        const hint=el('small',info,'pc-hint');display.append(time,hint);
        const dock=el('div',undefined,'pc-dock');
        Object.entries(apps).forEach(([name,label],i)=>{
          const button=addButton(dock,label,false,{desktop:name});
          const canvas=el('canvas');canvas.width=canvas.height=84;
          icon(canvas.getContext('2d'),i,42,42,42);button.prepend(canvas);
        });
        display.append(dock);
        for(const [key,label] of Object.entries(themes))addButton(bar,label,key===theme,{desktop:'theme',theme:key});
      }else{
        addButton(bar,'桌面',false,{desktop:'desktop'});
        release=window.HeartArcade.mount(app,casing,bar,display,addButton,el);
      }
      command(bar,'关机','power');
      container.append(casing,bar);
    }
    return {render,close};
  }
  return {monitor,create};
})();
