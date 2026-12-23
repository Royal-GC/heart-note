'use strict';

// Three local games. The shared computer stores the selected program and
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
    const state={tiles:Array.from({length:rows},row),score:0,level:1,burst:0,lines:0,held:null,swapped:false,petals:[],over:false};
    const make=()=>({shape:pieces[Math.floor(random()*pieces.length)],color:1+Math.floor(random()*4)});
    let fall=0,next=make();
    function valid(x,y,shape=state.tile.shape){
      return shape.every(([i,j])=>x+i>=0&&x+i<cols&&y+j>=0&&y+j<rows&&!state.tiles[y+j][x+i]);
    }
    function spawn(swap=false){
      state.tile={...next,x:Math.floor((cols-span(next.shape,0))/2),y:0};
      state.next=next=make();fall=0;state.swapped=swap;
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
        for(const k of clear)state.petals.push({x:k%cols,y:Math.floor(k/cols),color:tiles[Math.floor(k/cols)][k%cols],t:.46});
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
      if(key==='hold'&&!state.swapped){
        const held=state.held;
        state.held={shape:a.shape,color:a.color};
        if(!held){spawn(true);return;}
        const x=Math.floor((cols-span(held.shape,0))/2);
        if(!valid(x,0,held.shape)){state.held=held;return;}
        state.tile={...held,x,y:0};state.swapped=true;fall=0;
      }else if(key==='left'||key==='right'){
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
      if(state.over)return;
      state.petals=state.petals.filter(f=>(f.t-=dt)>0);
      state.burst=Math.max(0,state.burst-dt);
      fall+=dt;
      const period=Math.max(.24,.9-.075*(state.level-1));
      if(fall>=period){fall-=period;input('down');}
    }
    spawn();
    return {state,input,tick,bottom};
  }
  function bounce(){
    const s={score:0,level:1,lives:3,over:false,won:false,ready:true,
      x:160,y:257,vx:0,vy:0,paddle:160,width:71,bricks:[],dust:[],trail:[],drops:[],combo:0,wide:0,shield:false,hits:0};
    function serve(){
      s.trail=[];s.drops=[];s.combo=0;s.ready=true;s.x=s.paddle;s.y=257;s.vx=s.vy=0;
    }
    function level(){
      s.wide=0;s.hits=0;s.shield=false;s.width=75-4*s.level;s.paddle=160;s.bricks=[];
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
      if(s.wide>0&&(s.wide-=dt)<=0){s.wide=0;s.width=75-4*s.level;}
      for(const d of s.drops){
        d.y+=dt*98;
        if(d.y>=258&&d.y<=276&&Math.abs(d.x-s.paddle)<=s.width/2+6){
          if(d.kind==='wide'){s.wide=10;s.width=104;aim(s.paddle);}
          else s.shield=true;
          s.score+=30;d.y=H+20;
        }
      }
      if(s.drops.length)s.drops=s.drops.filter(d=>d.y<H+8);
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
        b.hp--;s.score+=b.hp?5:15+Math.min(s.combo++,6)*3;
        if(!b.hp&&++s.hits%5===3)s.drops.push({x:b.x+b.w/2,y:b.y+7,kind:s.hits%10===3?'wide':'shield'});
        s.dust.push({x:s.x,y:s.y,t:.31,color:b.color});
        if(!s.bricks.some(v=>v.hp)){
          s.score+=s.lives*60;
          if(s.level===5){s.over=s.won=true;return;}
          s.level++;level();
        }
        return;
      }
      if(s.vy>0&&oldY+r<=264&&s.y+r>=264&&Math.abs(s.x-s.paddle)<s.width/2+r){
        s.combo=0;
        const offset=clamp((s.x-s.paddle)/(s.width/2),-1,1);
        const speed=Math.min(313,Math.hypot(s.vx,s.vy)*1.022);
        const angle=offset*1.11+(Math.abs(offset)<.06 ? .115 : 0);
        s.vx=speed*Math.sin(angle);s.vy=-speed*Math.cos(angle);s.y=264-r;
      }
      if(s.shield&&s.vy>0&&s.y>=285){
        s.shield=false;s.y=285;s.vy=-s.vy;s.combo=0;
      }
      if(s.y>H+r){
        if(--s.lives<=0)s.over=true;
        else serve();
      }
    }
    function tick(dt){
      if(!s.ready&&!s.over){
        s.trail.push([s.x,s.y]);if(s.trail.length>8)s.trail.shift();
      }
      for(const f of s.dust)f.t-=dt;
      s.dust=s.dust.filter(f=>f.t>0);
      // Substeps keep the ball from tunnelling through a thin brick on a slow frame.
      const count=Math.ceil(dt*150);
      for(let i=0;i<count&&!s.ready&&!s.over;i++)step(dt/count);
    }
    level();return {state:s,tick,input,aim};
  }
  // No countdown. A mismatch stays visible briefly and consumes exactly one turn.
  function lake(random=Math.random){
    const s={level:1,score:0,over:false,won:false,moves:0,combo:0};
    function deal(){
      const pairs=2+s.level*2;
      s.columns=4;s.rows=pairs/2;
      s.cards=Array.from({length:pairs*2},(_,i)=>({id:i%pairs,found:false}));
      for(let i=s.cards.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));
        [s.cards[i],s.cards[j]]=[s.cards[j],s.cards[i]];
      }
      s.peek=1.65;s.wait=0;s.flips=[];s.combo=0;s.cursor=0;s.matched=0;
    }
    function input(key){
      if(s.over||s.wait>0)return;
      if(key==='start'){s.peek=0;return;}
      if(s.peek>0)return;
      const delta={left:-1,right:1,turn:-4,down:4}[key];
      if(delta){s.cursor=clamp(s.cursor+delta,0,s.cards.length-1);return;}
      const index=key==='flip'?s.cursor:key;
      if(!Number.isInteger(index)||!s.cards[index]||s.cards[index].found||s.flips.includes(index))return;
      s.cursor=index;s.flips.push(index);
      if(s.flips.length!==2)return;
      s.moves++;
      const [a,b]=s.flips.map(i=>s.cards[i]);
      if(a.id!==b.id){s.wait=.78;s.combo=0;return;}
      a.found=b.found=true;s.flips=[];s.matched++;
      s.score+=50+15*Math.min(5,s.combo++);
      if(s.matched*2===s.cards.length){
        s.score+=100*s.level;
        if(s.level===3)s.over=s.won=true;
        else s.wait=.85;
      }
    }
    function tick(dt){
      s.peek=Math.max(0,s.peek-dt);
      if(s.wait>0&&(s.wait=Math.max(0,s.wait-dt))===0){
        if(s.flips.length)s.flips=[];
        else{s.level++;deal();}
      }
    }
    deal();return {state:s,input,tick};
  }
  function cardBox(s,i){
    const h=224/s.rows;
    return [21+i%4*71,42+Math.floor(i/4)*h,65,h-6];
  }
  function draw(c,game,app,best,paused){
    const stack=app==='stack',memory=app==='lake';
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
    if(memory){
      const wash=c.createLinearGradient(0,0,0,H);
      wash.addColorStop(0,'#1d4e68');wash.addColorStop(1,'#43a795');
      rect(0,0,W,H,0,wash);
      for(let i=0;i<38;i++)rect(i*71%320,i*i*47%300,8+i%17,1.3,1,'#ffe9b738');
      rect(7,6,306,28,10,'#13354dbb');
      text('第 '+s.level+' / 3 关',52,25,13);text('得分 '+s.score,151,25,13);
      text('最高 '+best,252,25,12,'#ffd991');
      s.cards.forEach((card,i)=>{
        const [x,y,w,h]=cardBox(s,i),cx=x+w/2,cy=y+h/2;
        const up=s.peek>0||card.found||s.flips.includes(i);
        rect(x,y+3,w,h,7,'#103b54a3');
        rect(x,y,w,h,7,card.found?'#a1e2bb':up?'#fff5d8':'#f1cb85');
        if(up){
          window.HeartDesktop.emblem(c,card.id,cx,cy,Math.min(24,h*.35));
          if(card.found)text('✓',x+w-8,y+13,11,'#1c775e');
        }else{
          rect(x+2,y+2,w-4,h-4,6,'#285771');
          rect(x+5,y+5,w-10,h-10,5,'#346d85');
          dot(cx,cy,12,'#254960');dot(cx+2,cy-3,6,'#ffde8a');
          rect(cx-11,cy+4,22,2,1,'#87d5cc');rect(cx-6,cy+8,12,1,1,'#fff2dc');
        }
        if(i===s.cursor&&!s.peek&&!card.found){
          c.strokeStyle='#ffdc76';c.lineWidth=2;c.beginPath();c.roundRect(x-2,y-2,w+4,h+4,9);c.stroke();
        }
      });
      text(s.peek?'记住图案，翻出相同的一对':s.wait&&!s.flips.length?'全部配对！':s.combo>1?
        '连续配对 × '+s.combo:'已配 '+s.matched+' / '+s.cards.length/2+' 对　·　'+s.moves+' 步',160,286,13);
    }else if(stack){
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
      for(const f of s.petals){
        const t=1-f.t/.46;
        c.save();c.globalAlpha=1-t;
        petal(x0+f.x*step+11+Math.sin(7*f.x)*13*t,y0+f.y*step+10-28*t,10-5*t,colors[f.color-1]);
        c.restore();
      }
      rect(208,7,105,286,12,'#123b39cb');
      text('花砖叠叠',260,30,16,'#ffe4a8');
      function preview(piece,y){
        if(!piece){text('点暂存留一块',260,y+4,11,'#e1efd1',500);return;}
        const w=span(piece.shape,0),h=span(piece.shape,1);
        for(const [i,j] of piece.shape)tile(260-w*7+i*14,y-h*7+j*14,piece.color,false,13);
      }
      text('下一块',260,50,12,'#b5e4c8');preview(s.next,76);
      text(s.swapped?'暂存 · 已用':'暂存',260,116,12,'#b5e4c8');preview(s.held,143);
      text('得分 '+s.score,260,191,16);text('最高 '+best,260,212,12,'#ffe4a8');
      text(s.burst>0?'连消 × '+s.combo:'第 '+s.level+' 级',260,237,14);
      text('满行或同色',260,261,11,'#fff5d9',500);text('2 × 2 可消除',260,277,11,'#fff5d9',500);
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
      for(const [i,[tx,ty]] of s.trail.entries())dot(tx,ty,1+i*.36,'#ffecab62');
      for(const d of s.drops){
        dot(d.x,d.y,10,d.kind==='wide'?'#ffcd76':'#8ce9e7');
        text(d.kind==='wide'?'↔':'盾',d.x,d.y+4,12,'#253153');
      }
      if(s.shield)rect(8,290,304,3,2,'#83fff2');
      if(!s.ready&&s.combo>1)text('连击 × '+s.combo,160,157,12,'#ffdb93');
      if(s.wide>0)text('加宽 '+Math.ceil(s.wide)+'s',46,288,11);
      const x=s.paddle-s.width/2;
      rect(x,266,s.width,10,5,'#4f385d');rect(x,264,s.width,10,5,'#ffd385');
      rect(x+4,265,s.width-8,4,2,'#fff7db');
      dot(s.x,s.y,11,'#fff2ae30');dot(s.x,s.y,7,'#ffe49359');dot(s.x,s.y,5,'#fffad7');dot(s.x-1,s.y-1,2,'#fff');
      if(s.ready&&!paused&&!s.over){
        text('星光弹球',160,170,19);text('拖动挡板，轻点发球',160,193,13,'#ffe2ac',500);
        text('接住 ↔ 加宽挡板，盾可救球一次',160,214,11,'#c7e9ef',500);
        for(let i=1;i<6;i++)dot(s.x+(s.level%2?1:-1)*i*3,s.y-i*7.5,1.5,'#fff1c5ab');
      }
    }
    if(s.over||paused){
      rect(0,0,W,H,0,'#0c1e348d');rect(48,102,224,96,17,'#fff6dd');
      text(s.over?s.won?memory?'三关全配对！':'星光满天！':'这局结束啦':'已暂停',160,139,20,'#63452f');
      text(s.over?'得分 '+s.score+'　·　点重玩再来一局':'点继续回到游戏',160,170,14,'#775d45',500);
    }
  }
  function mount(app,container,bar,display,addButton,el){
    const stack=app==='stack',memory=app==='lake',key='heart-arcade-'+app;
    const cv=el('canvas');cv.width=W*3;cv.height=H*3;cv.className='pc-game';cv.dataset.game=app;
    cv.setAttribute('aria-label',stack?'花砖叠叠，填满一行或凑齐同色两乘两方格':memory?'湖畔翻牌，翻出两个相同的图案':'星光弹球，拖动挡板把球弹回去');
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
      draw(ctx,game,app,best,paused);
      cv.dataset.score=s.score;cv.dataset.state=s.over?'over':paused?'paused':s.ready?'ready':'playing';
      pause.disabled=s.over;
      const label=paused?'继续':'暂停';if(pause.textContent!==label)pause.textContent=label;
      for(const [key,b] of buttonMap)b.disabled=paused||s.over||(key==='launch'&&!s.ready)||(key==='hold'&&s.swapped);
      if(memory){
        const label=s.peek?'跳过预览':'翻牌';
        const flip=buttonMap.get('flip');if(flip.textContent!==label)flip.textContent=label;
        if(!s.peek&&!s.wait){prev=0;return;}
      }
      if(s.ready)prev=0;
      if(!closed&&!frame&&!paused&&!s.over&&!s.ready)frame=requestAnimationFrame(update);
    }
    function update(now){
      frame=0;if(closed||paused||!cv.isConnected)return;
      if(prev&&now-prev<(memory?50:stack?32:15)){frame=requestAnimationFrame(update);return;}
      const dt=prev?clamp((now-prev)*.001,0,.13):0;prev=now;
      game.tick(dt);redraw();
    }
    function act(cmd){
      if(closed)return;
      if(cmd==='pause'||cmd==='again'){
        cancelAnimationFrame(frame);release();frame=prev=0;touch=null;
        if(cmd==='again'){game=stack?blooms():memory?lake():bounce();paused=false;}
        else if(!game.state.over)paused=!paused;
      }else if(paused||game.state.over)return;
      else game.input(memory&&cmd==='flip'&&game.state.peek?'start':cmd);
      redraw();
    }
    const buttons=stack?[['left','左移'],['turn','旋转'],['right','右移'],['down','下降'],['hold','暂存'],['drop','落底']]:
      memory?[['left','←'],['turn','↑'],['flip','翻牌'],['down','↓'],['right','→']]:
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
      if(game.aim){game.aim(x);redraw();}
    };
    cv.onpointermove=e=>{
      if(!touch||!e.isPrimary||paused||game.state.over)return;
      const [x,y]=point(e);
      if(Math.hypot(x-touch.x,y-touch.y)>7)touch.drag=true;
      if(stack){
        while(Math.abs(x-touch.last)>=22){
          const right=x>touch.last;act(right?'right':'left');touch.last+=right?22:-22;
        }
      }else if(game.aim){game.aim(x);redraw();}
    };
    cv.onpointerup=e=>{
      if(!touch||!e.isPrimary)return;
      const [x,y]=point(e);
      if(memory&&!touch.drag){
        const s=game.state;
        if(s.peek)act('start');
        else{
          const index=s.cards.findIndex((_,i)=>{
            const [a,b,w,h]=cardBox(s,i);return x>=a&&x<=a+w&&y>=b&&y<=b+h;
          });
          if(index>=0)act(index);
        }
      }else if(!touch.drag)act(stack?'turn':'launch');
      else if(stack&&y-touch.y>53&&y-touch.y>Math.abs(x-touch.x))act('drop');
      touch=null;
    };
    cv.onlostpointercapture=cv.onpointercancel=()=>{touch=null;};
    const onKey=e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||e.target.closest?.('input,textarea,select'))return;
      if(e.code==='Space'&&e.target.closest?.('button')&&!e.target.dataset.arcade)return;
      const cmd={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'turn',ArrowDown:'down',Space:stack?'drop':memory?'flip':'launch',KeyC:stack?'hold':null,KeyP:'pause'}[e.code];
      if(!cmd)return;
      e.preventDefault();
      if(e.repeat&&['pause','drop','launch','turn','flip','hold'].includes(cmd))return;
      act(cmd);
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
  return {mount,blooms,bounce,lake};
})();
