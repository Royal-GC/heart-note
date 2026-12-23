// The close-up and the actual monitor share artwork, wallpaper and the active app.
window.HeartDesktop=(()=>{
  const games={stack:'花砖叠叠',bounce:'星光弹球',lake:'湖畔翻牌'};
  function gameId(app){
    return app==='stack'||app==='pairs'?'stack':app==='bounce'||app==='stars'?'bounce':app==='lake'?'lake':'desktop';
  }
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
  // Simple silhouettes keep the deck readable without platform emoji fonts.
  function emblem(c,id,x,y,r){
    c.save();c.translate(x,y);c.scale(r/20,r/20);
    const path=(d,color)=>{c.fillStyle=color;c.fill(new Path2D(d));};
    const dot=(x,y,r,color)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();};
    if(id===0)path('M0 17C-39 -8 -9 -27 0 -10C10 -27 38 -8 0 17','#db5b64');
    if(id===1){
      path('M-3 -18V6H-18Z','#4284aa');path('M0 -12V6H15Z','#ee9462');
      path('M-19 8H19L12 15H-11Z','#365879');
    }
    if(id===2){
      for(let j=0;j<5;j++){c.rotate(2*Math.PI/5);dot(0,-10,8,'#e28aac');}
      dot(0,0,6,'#f9c955');
    }
    if(id===3)path('M4 -18A18 18 0 1 0 17 7A16 16 0 0 1 4 -18','#8563af');
    if(id===4){
      path('M-16 1L-14 -18L-3 -10H3L14 -18L16 1Q18 16 0 16Q-18 16 -16 1','#e6a244');
      for(const x of [-7,7])dot(x,2,2,'#633c38');dot(0,6,2,'#b55a58');
    }
    if(id===5){
      path('M-14 -14Q1 -20 12 -9L19 -15V7L12 2Q-4 18 -19 -2Z','#318f91');dot(-9,-5,2,'white');
      path('M-6 7L4 14V5Z','#246d80');
    }
    if(id===6){
      path('M-2 17V-7H2V17Z','#947044');path('M0 -19L14 0H9L18 11H-18L-9 0H-14Z','#428457');
    }
    if(id===7)path('M0 -19L6 -6L19 -5L9 5L12 18L0 11L-12 18L-9 5L-19 -5L-6 -6Z','#e7a127');
    c.restore();
  }
  function gameArt(c,game){
    const stack=game==='stack',gradient=c.createLinearGradient(0,0,0,118);
    gradient.addColorStop(0,stack?'#154d50':game==='lake'?'#215272':'#262867');
    gradient.addColorStop(1,stack?'#398781':game==='lake'?'#58b1aa':'#555196');
    const box=(x,y,w,h,r,fill)=>{c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();};
    const star=(x,y,r,color)=>{
      c.fillStyle=color;c.beginPath();
      for(let n=0;n<10;n++){
        const R=r*(n%2?.51:1),a=n*Math.PI/5-Math.PI*.5;
        c.lineTo(x+R*Math.cos(a),y+R*Math.sin(a));
      }
      c.closePath();c.fill();
    };
    const brick=(x,y,w,color)=>{
      box(x,y+2,w,17,4,'#0a152876');box(x,y,w,17,4,color);
      box(x+2,y+1,w-4,3,1.4,'#ffffff50');
    };
    box(0,0,172,118,12,gradient);
    const palette=['#ff927a','#efbd52','#90dab5','#d99ad7','#90bfff'];
    for(let i=0;i<18;i++)star(9+i*41%151,7+i*i*53%101,i%4===1?2.9:1.4,'#fffada87');
    if(game==='lake'){
      for(const [x,y,a,id] of [[37,62,-.19,1],[133,62,.19,1],[85,54,0,0]]){
        c.save();c.translate(x,y);c.rotate(a);
        box(-27,-36,54,78,7,'#103a5b88');box(-27,-39,54,78,7,'#fff4d8');
        emblem(c,id,0,0,22);c.restore();
      }
    }else if(stack){
      for(const [x,y,k] of [[1,0,0],[2,0,0],[3,0,2],[4,0,2],[5,0,3],[6,0,3],
        [1,1,0],[2,1,0],[3,1,3],[5,1,2],[6,1,2],[6,2,2],[1,2,3],[2,2,2],
        [3,4,1],[4,4,1],[4,3,1],[5,4,1]]){
        const px=7+x*20,py=92-y*20;
        brick(px,py,18,palette[k]);
        c.fillStyle='#fff6dbbb';
        for(let a=0;a<4;a++){
          c.beginPath();c.arc(px+9+2.6*Math.cos(a*Math.PI/2),py+9+2.6*Math.sin(a*Math.PI/2),2.1,0,7);c.fill();
        }
      }
    }else{
      for(let i=0;i<5;i++)for(let j=0;j<2;j++)if(!(i===3&&j))brick(12+30*i,11+j*20,27,palette[(i+j)%5]);
      box(29,97,58,9,4,'#ffcd70');box(32,98,52,2,1,'#fff3cf');
      for(let i=1;i<8;i++)box(105-i*5,58+i*4,4,4,2,'rgba(255,243,213,'+(.85-i*.1)+')');
      star(106,59,10,'#ffdc66');star(106,59,5,'#fff9c7');
    }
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
    }else if(app==='lake'){
      for(let j=0;j<3;j++)for(let i=0;i<4;i++){
        const x=89+i*120,y=20+j*119;
        box(x,y,103,109,13,i===j?'#fff5da':'#396b91');
        if(i===j)emblem(c,i===2?2:0,x+51,y+54,37);
      }
    }else{
      box(28,111,584,162,20,'#fff7eceb');
      for(const [i,game] of Object.keys(games).entries()){
        c.save();c.translate(44+i*190,133);c.scale(1,1);gameArt(c,game);c.restore();
      }
    }
    c.restore();
  }
  function create({el,addButton,command}){
    let release;
    function close(){release?.();release=null;}
    function render(container,device){
      close();
      const {on,theme='lake'}=device;
      const app=gameId(device.app);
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
      const display=el('div',undefined,'pc-display'),bar=el('div',undefined,'pc-bar');
      casing.append(display);
      if(app==='desktop'){
        const cv=el('canvas');cv.width=960;cv.height=582;
        const ctx=cv.getContext('2d');ctx.scale(1.5,1.5);wallpaper(ctx,theme);
        const dock=el('div',undefined,'pc-dock');
        display.append(cv,dock);
        for(const [name,label] of Object.entries(games)){
          const button=addButton(dock,label,false,{desktop:name});
          const canvas=el('canvas');canvas.width=344;canvas.height=236;
          const c=canvas.getContext('2d');c.scale(2,2);gameArt(c,name);
          button.setAttribute('aria-label',label);button.removeAttribute('aria-pressed');
          button.prepend(canvas);
          let best=0;
          try{best=Math.max(0,Number(localStorage.getItem('heart-arcade-'+name))||0);}catch{}
          button.append(el('small',best?'最高 '+best+' 分':name==='stack'?'拼色消除':name==='lake'?'记忆配对':'接球闯关'));
        }
      }else{
        addButton(bar,'选游戏',false,{desktop:'desktop'});
        release=window.HeartArcade.mount(app,casing,bar,display,addButton,el);
      }
      command(bar,'关机','power');
      container.append(casing,bar);
    }
    return {render,close};
  }
  return {monitor,create,emblem};
})();
