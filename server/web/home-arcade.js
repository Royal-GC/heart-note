'use strict';

// Two local games. The shared computer stores the selected program and
// wallpaper only. Touch input, scores and physics stay on the device.
window.HeartArcade=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const W=320,H=300,cols=8,rows=12;
  const colors=['#e98683','#e3aa3a','#6ab69e','#9d91d9','#66b5d0'];
  const pieces=[
    [[0,0],[1,0]],[[0,0],[1,0],[1,1]],[[0,0],[1,0],[2,0]],
    [[0,0],[0,1],[0,2],[1,2],[2,2]],[[1,0],[0,1],[1,1],[2,1],[1,2]],
    [[0,0],[1,0],[2,0],[2,1]],[[0,1],[1,0],[1,1],[2,0]],[[0,0]]
  ];
  const row=()=>Array(cols).fill(0);
  const span=(shape,axis)=>1+Math.max(...shape.map(cell=>cell[axis]));
  function blooms(random=Math.random){
    const state={tiles:Array.from({length:rows},row),score:0,level:1,burst:0,lines:0,over:false};
    const make=()=>({shape:pieces[Math.floor(random()*pieces.length)],color:1+Math.floor(random()*4)});
    let fall=0,next=make();
    function valid(x,y,shape=state.tile.shape){
      return shape.every(([i,j])=>x+i>=0&&x+i<cols&&y+j>=0&&y+j<rows&&!state.tiles[y+j][x+i]);
    }
    function spawn(){
      state.tile={...next,x:Math.floor((cols-span(next.shape,0))/2),y:0};
      state.next=next=make();fall=0;
      if(!valid(state.tile.x,0))state.over=true;
    }
    function settle(){
      const {tile,tiles}=state;
      for(const [i,j] of tile.shape)tiles[tile.y+j][tile.x+i]=tile.color;
      // Each square of four matching flowers blooms. Any complete rows are
      // harvested at the same time. A cascade scores an extra multiplier.
      let combo=0;
      for(;;){
        const clear=new Set();
        let lines=0,patches=0;
        for(let y=0;y<rows;y++){
          if(tiles[y].every(Boolean)){
            lines++;for(let x=0;x<cols;x++)clear.add(y*cols+x);
          }
          if(y===rows-1)continue;
          for(let x=0;x<cols-1;x++){
            const v=tiles[y][x];
            if(v&&v===tiles[y][x+1]&&v===tiles[y+1][x]&&v===tiles[y+1][x+1]){
              patches++;for(const k of [0,1,cols,cols+1])clear.add(y*cols+x+k);
            }
          }
        }
        if(!clear.size)break;
        for(let x=0;x<cols;x++){
          let end=rows;
          for(let y=rows-1;y>=0;y--)if(!clear.has(y*cols+x)&&tiles[y][x])tiles[--end][x]=tiles[y][x];
          while(end)tiles[--end][x]=0;
        }
        state.lines+=lines+patches;
        state.score+=(lines*100+patches*55)*(++combo);
        state.burst=.8;state.combo=combo;
      }
      state.score+=tile.shape.length*2;
      state.level=Math.min(10,1+Math.floor(state.lines/4));spawn();
    }
    function bottom(){
      let {x,y}=state.tile;
      while(valid(x,y+1))y++;
      return y;
    }
    function input(key){
      if(state.over)return;
      const a=state.tile;
      if(key==='left'||key==='right'){
        const x=a.x+(key==='right'?1:-1);if(valid(x,a.y))a.x=x;
      }else if(key==='turn'){
        const h=span(a.shape,1),rotated=a.shape.map(([i,j])=>[h-1-j,i]);
        for(const offset of [0,1,-1,2,-2]){
          if(!valid(a.x+offset,a.y,rotated))continue;
          a.shape=rotated;a.x+=offset;break;
        }
      }else if(key==='drop'){
        const end=bottom();state.score+=end-a.y;a.y=end;settle();
      }else if(key==='down'){
        if(valid(a.x,a.y+1))a.y++;
        else settle();
      }
    }
    function tick(dt){
      state.burst=Math.max(0,state.burst-dt);
      fall+=dt;
      if(fall>=Math.max(.24,.9-.075*(state.level-1))){fall=0;input('down');}
    }
    spawn();
    return {state,input,tick,bottom};
  }
  function bounce(){
    const s={score:0,level:1,lives:3,over:false,won:false,ready:true,
      x:160,y:257,vx:0,vy:0,paddle:160,width:71,bricks:[],dust:[]};
    function serve(){
      s.ready=true;s.x=s.paddle;s.y=257;s.vx=s.vy=0;
    }
    function level(){
      s.width=75-4*s.level;s.paddle=160;s.bricks=[];
      for(let row=0;row<5;row++)for(let col=0;col<7;col++){
        const center=Math.abs(col-3);
        if([row===0&&center===3,center===row-1,row+center===4,
          row===2&&center!==0,(row===0||row===4)&&center===2][s.level-1])continue;
        const hp=s.level>=3&&(row+col)%4===0?2:1;
        s.bricks.push({x:15+col*42,y:48+row*19,w:38,h:15,color:(row+s.level-1)%5,hp});
      }
      serve();
    }
    function aim(x){
      s.paddle=clamp(x,8+s.width/2,312-s.width/2);
      if(s.ready)s.x=s.paddle;
    }
    function input(key){
      if(s.over)return;
      if(key==='left'||key==='right')aim(s.paddle+(key==='right'?22:-22));
      if(key==='launch'&&s.ready){
        const speed=161+19*s.level;
        s.ready=false;s.vx=(s.level%2?1:-1)*speed*.37;s.vy=-Math.sqrt(speed*speed-s.vx*s.vx);
      }
    }
    function step(dt){
      const r=5,oldX=s.x,oldY=s.y;
      s.x+=s.vx*dt;s.y+=s.vy*dt;
      if(s.x<13||s.x>307){s.x=clamp(s.x,13,307);s.vx=-s.vx;}
      if(s.y<38){s.y=38;s.vy=Math.abs(s.vy);}
      for(const b of s.bricks){
        if(!b.hp)continue;
        const dx=s.x-clamp(s.x,b.x,b.x+b.w),dy=s.y-clamp(s.y,b.y,b.y+b.h);
        if(dx*dx+dy*dy>r*r)continue;
        if(oldX+r<=b.x||oldX-r>=b.x+b.w||Math.abs(dx)>Math.abs(dy)){
          s.vx=-s.vx;s.x=oldX;
        }else{s.vy=-s.vy;s.y=oldY;}
        b.hp--;s.score+=b.hp?5:15;
        s.dust.push({x:s.x,y:s.y,t:.31,color:b.color});
        if(!s.bricks.some(v=>v.hp)){
          s.score+=s.lives*60;
          if(s.level===5){s.over=s.won=true;return;}
          s.level++;level();
        }
        return;
      }
      if(s.vy>0&&oldY+r<=264&&s.y+r>=264&&Math.abs(s.x-s.paddle)<s.width/2+r){
        const offset=clamp((s.x-s.paddle)/(s.width/2),-1,1);
        const speed=Math.min(313,Math.hypot(s.vx,s.vy)*1.022);
        const angle=offset*1.11+(Math.abs(offset)<.06 ? .115 : 0);
        s.vx=speed*Math.sin(angle);s.vy=-speed*Math.cos(angle);s.y=264-r;
      }
      if(s.y>H+r){
        if(--s.lives<=0)s.over=true;
        else serve();
      }
    }
    function tick(dt){
      for(const f of s.dust)f.t-=dt;
      s.dust=s.dust.filter(f=>f.t>0);
      // Substeps keep the ball from tunnelling through a thin brick on a slow frame.
      const count=Math.ceil(dt*150);
      for(let i=0;i<count&&!s.ready&&!s.over;i++)step(dt/count);
    }
    level();return {state:s,tick,input,aim};
  }
  function draw(c,game,stack,best,paused){
    const s=game.state;
    const rect=(x,y,w,h,r,color)=>{
      c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
    };
    const text=(label,x,y,size,color='#fff5d9',weight=700)=>{
      c.fillStyle=color;c.font=weight+' '+size+'px system-ui, sans-serif';c.textAlign='center';c.fillText(label,x,y);
    };
    const dot=(x,y,r,color)=>{
      c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    };
    const petal=(x,y,size,color)=>{
      for(let j=0;j<5;j++){
        const a=j*1.25664;
        dot(x+Math.sin(a)*size*.53,y-Math.cos(a)*size*.53,size*.45,color);
      }
      dot(x,y,.29*size,'#ffe494');
    };
    const grad=c.createLinearGradient(0,0,0,H);
    grad.addColorStop(0,stack?'#255e5a':'#171e44');grad.addColorStop(.55,stack?'#457766':'#403d76');
    grad.addColorStop(1,stack?'#91a771':'#9a6d8b');
    c.fillStyle=grad;c.fillRect(0,0,W,H);
    for(let i=0;i<52;i++)dot((i*91+9)%W,(i*i*11+31)%H,i%6?1:1.6,i%4?'#ffffda36':'#ffe9a1a0');
    for(let side=0;side<2;side++){
      for(let i=0;i<11;i++){
        const x=side?W-((i*43+4)%108):(i*43+4)%108;
        dot(x,294-(i*77+3)%33,14+i%9,stack?['#366754','#588563','#5d8b55'][i%3]:['#594981','#675481','#625389'][i%3]);
        if(stack)petal(x,280-i*21%30,4+i%4,i%2?'#f7baa4':'#fffad7');
      }
    }
    if(stack){
      const step=23,x0=12,y0=12;
      rect(7,7,194,286,9,'#f9dd9a');rect(9,9,190,282,8,'#183f41');
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)rect(x0+x*step,y0+y*step,22,22,3,'#ffffff0e');
      function tile(x,y,color,ghost=false,size=22){
        if(ghost){
          rect(x,y,size,size,4,'#ffffff31');rect(x+2,y+2,size-4,size-4,3,'#224d4c');return;
        }
        rect(x,y,size,size,5,colors[color-1]);rect(x+1,y+1,size-2,size-4,4,'#ffffff26');
        petal(x+size*.5,y+size*.45,size*.3,'#fffde8bb');
      }
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const v=s.tiles[j][i];if(v)tile(x0+i*step,y0+j*step,v);
      }
      const p=s.tile,shadow=game.bottom();
      for(const [i,j] of p.shape){
        if(!s.over)tile(x0+(i+p.x)*step,y0+(j+shadow)*step,p.color,true);
      }
      for(const [i,j] of p.shape)tile(x0+(i+p.x)*step,y0+(j+p.y)*step,p.color);
      rect(209,10,102,252,12,'#153e39aa');
      text('花砖叠叠',260,35,17,'#ffe4a8');
      text('下一块',260,59,12,'#b5e4c8');
      const w=span(s.next.shape,0),h=span(s.next.shape,1);
      for(const [i,j] of s.next.shape)tile(260-w*8.5+i*17,91-h*8.5+j*17,s.next.color,false,16);
      text('得分',260,139,12,'#b5e4c8');
      text(String(s.score),260,165,23);text('最高 '+best,260,187,12,'#ffe4a8');
      text(s.burst>0?'连消 × '+s.combo:'第 '+s.level+' 级',260,214,14);
      text('满行或同色',260,235,11,'#fff5d9',500);text('2 × 2 可消除',260,250,11,'#fff5d9',500);
    }else{
      rect(5,6,310,26,9,'#0f193aa0');text('第 '+s.level+' 关',40,24,13,'#ffd892');
      text('得分 '+s.score,118,24,13);text('最高 '+best,210,24,12,'#ffe0c0');
      text('♥'.repeat(s.lives),279,24,15,'#ff949b');
      for(const b of s.bricks)if(b.hp){
        rect(b.x,b.y+1,b.w,b.h,5,'#17153183');rect(b.x,b.y,b.w,b.h-1,5,colors[b.color]);
        rect(b.x+2,b.y+1,b.w-4,5,3,'#ffffff38');
        if(b.hp===2)text('◆',b.x+19,b.y+11,11);
      }
      for(const f of s.dust)for(let j=0;j<7;j++){
        const radius=(.31-f.t)*68;
        dot(f.x+Math.cos(j*.898)*radius,f.y+Math.sin(j*.898)*radius+radius**2*.014,7*f.t,colors[f.color]);
      }
      const x=s.paddle-s.width/2;
      rect(x,266,s.width,10,5,'#4f385d');rect(x,264,s.width,10,5,'#ffd385');
      rect(x+4,265,s.width-8,4,2,'#fff7db');
      dot(s.x,s.y,11,'#fff2ae30');dot(s.x,s.y,7,'#ffe49359');dot(s.x,s.y,5,'#fffad7');dot(s.x-1,s.y-1,2,'#fff');
      if(s.ready&&!paused&&!s.over){
        text('星光弹球',160,185,20);text('拖动挡板，点一下发球',160,209,13,'#ffe2ac',500);
      }
    }
    if(s.over||paused){
      rect(0,0,W,H,0,'#0c1e348d');rect(48,102,224,96,17,'#fff6dd');
      text(s.over?s.won?'星光满天！':'这局结束啦':'已暂停',160,139,20,'#63452f');
      text(s.over?'得分 '+s.score+'　·　点重玩再来一局':'点继续回到游戏',160,170,14,'#775d45',500);
    }
  }
  function mount(app,container,bar,display,addButton,el){
    const stack=app==='stack',key='heart-arcade-'+app;
    const cv=el('canvas');cv.width=W*3;cv.height=H*3;cv.className='pc-game';cv.dataset.game=app;
    cv.setAttribute('aria-label',stack?'花砖叠叠，填满一行或凑齐同色两乘两方格':'星光弹球，拖动挡板把球弹回去');
    const ctx=cv.getContext('2d');ctx.scale(3,3);
    display.classList.add('pc-playing');display.replaceChildren(cv);
    const controls=el('div',undefined,'pc-pad');container.append(controls);
    const pause=addButton(bar,'暂停',false,{arcade:'pause'});
    const replay=addButton(bar,'重玩',false,{arcade:'again'});
    let game,paused,frame=0,prev=0,best=0,hold=0,repeating=0,touch=null,closed=false;
    const buttonMap=new Map();
    try{best=Math.max(0,Number(localStorage.getItem(key))||0);}catch{}
    function release(){clearTimeout(hold);clearInterval(repeating);hold=repeating=0;}
    function redraw(){
      const s=game.state;
      if(best<s.score){best=s.score;try{localStorage.setItem(key,String(best));}catch{}}
      draw(ctx,game,stack,best,paused);
      cv.dataset.score=s.score;cv.dataset.state=s.over?'over':paused?'paused':s.ready?'ready':'playing';
      pause.disabled=s.over;
      const label=paused?'继续':'暂停';if(pause.textContent!==label)pause.textContent=label;
      for(const [key,b] of buttonMap)b.disabled=paused||s.over||(key==='launch'&&!s.ready);
      if(!closed&&!frame&&!paused&&!s.over&&!s.ready)frame=requestAnimationFrame(update);
    }
    function update(now){
      frame=0;if(closed||paused||!cv.isConnected)return;
      if(prev&&now-prev<(stack?80:15)){frame=requestAnimationFrame(update);return;}
      const dt=prev?clamp((now-prev)*.001,0,.13):0;prev=now;
      game.tick(dt);redraw();
    }
    function act(cmd){
      if(closed)return;
      if(cmd==='pause'||cmd==='again'){
        cancelAnimationFrame(frame);release();frame=prev=0;touch=null;
        if(cmd==='again'){game=stack?blooms():bounce();paused=false;}
        else if(!game.state.over)paused=!paused;
      }else if(paused||game.state.over)return;
      else game.input(cmd);
      redraw();
    }
    const buttons=stack?[['left','左移'],['turn','旋转'],['right','右移'],['down','下降'],['drop','落底']]:
      [['left','向左'],['launch','发球'],['right','向右']];
    for(const [cmd,label] of buttons){
      const b=addButton(controls,label,false,{arcade:cmd});buttonMap.set(cmd,b);
      if(['left','right','down'].includes(cmd)){
        b.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0)return;
          release();b.setPointerCapture(e.pointerId);act(cmd);
          hold=setTimeout(()=>{repeating=setInterval(()=>act(cmd),stack?100:72);},260);
        };
        b.onlostpointercapture=b.onpointerup=b.onpointercancel=release;
        b.onclick=e=>{if(!e.detail)act(cmd);};
      }else b.onclick=()=>act(cmd);
    }
    pause.onclick=()=>act('pause');replay.onclick=()=>act('again');
    controls.onclick=e=>e.stopPropagation();
    bar.addEventListener('click',e=>{if(e.target.closest('[data-arcade]'))e.stopPropagation();});
    const point=e=>{const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height];};
    cv.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||paused||game.state.over)return;
      const [x,y]=point(e);touch={x,y,last:x,drag:false};cv.setPointerCapture(e.pointerId);
      if(!stack){game.aim(x);redraw();}
    };
    cv.onpointermove=e=>{
      if(!touch||!e.isPrimary||paused||game.state.over)return;
      const [x,y]=point(e);
      if(Math.hypot(x-touch.x,y-touch.y)>7)touch.drag=true;
      if(stack){
        while(Math.abs(x-touch.last)>=22){
          const right=x>touch.last;act(right?'right':'left');touch.last+=right?22:-22;
        }
      }else{game.aim(x);redraw();}
    };
    cv.onpointerup=e=>{
      if(!touch||!e.isPrimary)return;
      const [x,y]=point(e);
      if(!touch.drag)act(stack?'turn':'launch');
      else if(stack&&y-touch.y>53&&y-touch.y>Math.abs(x-touch.x))act('drop');
      touch=null;
    };
    cv.onlostpointercapture=cv.onpointercancel=()=>{touch=null;};
    const onKey=e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select'))return;
      if(e.code==='Space'&&e.target.closest?.('button')&&!e.target.dataset.arcade)return;
      const cmd={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'turn',ArrowDown:'down',Space:stack?'drop':'launch',KeyP:'pause'}[e.code];
      if(!cmd||e.repeat&&['pause','drop','launch','turn'].includes(cmd))return;
      e.preventDefault();act(cmd);
    };
    const visibility=()=>{if(document.hidden&&!paused&&!game.state.over)act('pause');};
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('keydown',onKey);
    act('again');
    return ()=>{
      closed=true;cancelAnimationFrame(frame);release();
      document.removeEventListener('visibilitychange',visibility);window.removeEventListener('keydown',onKey);
    };
  }
  return {mount,blooms,bounce};
})();
