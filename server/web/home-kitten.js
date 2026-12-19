// A single shared pet. The server stores the last invitation, not animation
// frames. Each device walks its actual floor plan and poses the same skeleton.
window.HeartKitten=(()=>{
  const nav=window.HeartFloor,actions=window.HeartActions,scene=window.HeartScenes;
  const clamp=t=>Math.min(1,Math.max(0,t));
  const smooth=v=>{const t=clamp(v);return t*t*(3-2*t);};
  const trickNames={come:'叫过来',pat:'挠下巴',wave:'击个掌',play:'毛线球',stretch:'伸懒腰',nap:'打个盹'};
  const duration={come:1.5,pat:3.5,wave:2.75,play:4.6,stretch:3.75,nap:Infinity,bird:8.4,watch:6.8,sniff:6.4,groom:6.3,follow:Infinity};
  const messages={come:'听见啦，来找你了',pat:'呼噜呼噜…',wave:'把小肉垫交给你',play:'追着毛线球跑',stretch:'前爪伸得长长的',nap:'嘘，睡着了…',
    bird:'盯着窗外的小鸟',sniff:'低头闻一闻',watch:'听见了什么声音',groom:'舔舔爪，洗洗脸',follow:'跟在脚边'};
  function expression(kind,t,clock,still){
    const state={time:still?1:Math.round(clock*12)/12};
    if(!kind||t<0||t>=duration[kind])return state;
    if(still)t=1.35;
    const weight=smooth(t/.46)*smooth((duration[kind]-t)/.58);
    if(kind==='wave')state.wave=weight*(.9+.1*Math.sin(t*7));
    if(kind==='pat')state.pat=weight;
    if(kind==='play'){
      state.play=weight*(.66+.34*Math.sin(t*6));
      state.look=-.9*Math.sin(t*4);
      state.wave=.36*weight*Math.max(0,Math.sin(t*4.5));
    }
    if(kind==='stretch')state.stretch=weight;
    if(kind==='nap')state.nap=weight;
    if(kind==='come')state.look=.35*weight;
    if(kind==='sniff'){
      state.feed=weight*(.77+.2*Math.sin(t*8));state.look=.68*weight*Math.sin(t*2.6);
    }
    if(kind==='groom'){
      state.groom=weight;state.lick=weight*(.5-.5*Math.cos(t*6.8));
    }
    if(['watch','bird','follow'].includes(kind)){
      state.perk=weight*(kind==='bird'?1:.55);
      state.look=weight*.93*Math.tanh(2.2*Math.sin(t*(kind==='bird'?2.15:1.32)));
    }
    return state;
  }
  function ball(c,x,y,r,spin){
    c.save();c.translate(x,y);
    c.fillStyle='#30241e30';c.beginPath();c.ellipse(0,r*.89,r*1.1,r*.26,0,0,Math.PI*2);c.fill();
    c.rotate(spin);
    const f=c.createRadialGradient(-r*.38,-r*.39,0,0,0,r);
    f.addColorStop(0,'#ffa89c');f.addColorStop(.66,'#d9635e');f.addColorStop(1,'#9a3645');
    c.fillStyle=f;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();c.clip();
    c.lineWidth=r*.09;
    for(let i=-3;i<=3;i++){
      c.strokeStyle=i%2?'#f8ab8b':'#f8d6b2';c.beginPath();c.moveTo(-r,i*r*.36);
      c.quadraticCurveTo(-r*.19,i*r*.33-r*.32,r*.22,r*1.1);c.stroke();
    }
    c.restore();
  }
  function create({pieces,el,addButton,clock,reduced}){
    let run=null,preview=null;
    const findBed=(place,key)=>pieces(place,undefined,false).find(p=>p.id==='catbed'&&(!key||p.key===key));
    const life=window.HeartPetLife.create({pieces,clock,reduced,findBed});
    function sync(model){run=life.sync(model);}
    function advance(){
      run=life.advance();
      return life.locate()?.cross;
    }
    function frame(place,objects,scaleAt){
      if(!run)return null;
      const now=clock(),location=life.locate(now);
      if(location.place!==place||location.cross)return null;
      const {kind,bed,outward,back}=run;
      const t=(now-run.start)/1000,quiet=reduced.matches;
      const {point,pos}=location,[x,y]=point;
      const leaving=run.fromBed&&place===run.oldRoom&&now<run.at+385;
      const slot=leaving?run.oldSlot:run.slot;
      const pillow=objects.find(p=>p.key===slot&&p.id==='catbed');
      const above=leaving&&!quiet?1-smooth((now-run.at)/385):
        bed&&place===run.place?(quiet?1:smooth((t+.47)/.47)):0;
      const tucked=above>0&&pillow;
      const active=t<duration[kind];
      const yaw=pos.moving?actions.angle(-.76,pos.yaw+.39,pos.pace):tucked?pillow.flip?.11:-.74:kind==='wave'&&active?-.47:-.68;
      let [px,py]=scene.project(place,x,y),depth=py+.48;
      if(tucked){
        const [bx,by]=scene.project(place,pillow.x,pillow.y);
        const size=window.HeartGeometry.pieces.catbed.size*scaleAt(pillow.y)*.84;
        const offset=-.103-Math.sin(pillow.angle*Math.PI/180)*.32*(pillow.flip?-1:1);
        px+=(bx+(pillow.flip?-1:1)*offset*size-px)*above;
        py+=(by+3-size*.342-py)*above-Math.sin(above*Math.PI)*size*.26;
        depth=pillow.depth+.36;
      }
      let toy;
      if(kind==='play'&&active&&t>=0){
        const phase=quiet?1:Math.min(1,t/.46);
        const chase=now>=back.start?back:outward;
        const next=actions.sample(chase,now+230);
        const goal=scene.project(place,...next.point);
        const side=x<2?1:-1;
        toy=[goal[0]+side*scaleAt(y)*11*phase,goal[1]-Math.abs(Math.sin(t*8))*7*Math.exp(-t*.88),t*5];
      }
      const params=expression(kind,t,now/1000,quiet);
      if(pos.moving){params.walk=pos.pace;params.stride=pos.phase/Math.PI*.96;}
      return {type:'kitten',place,depth,x,y,px,py,params,yaw,above,toy,point,t,
        active:!quiet&&(pos.moving||active&&kind!=='nap'&&kind!=='follow'||kind==='nap'&&t<.52||above>0&&above<1)};
    }
    function passage(ctx,cr){
      const gait=cr.pose==='idle'?0:1;
      return paint(ctx,{px:cr.x,py:cr.y,above:0,yaw:cr.yaw+.39,t:-1,active:true,
        params:{time:clock()/1000,walk:gait,stride:cr.phase/Math.PI*.96}},1.79,null);
    }
    function paint(ctx,obj,scale,hits){
      const side=scale*(29.5+obj.above*1.9),{px,py,yaw}=obj;
      const image=window.HomeResidents?.kitten({...obj.params,yaw,pixels:192});
      if(!image)return false;
      const x=px-side*.5,y=py-side*.89;
      ctx.save();ctx.translate(px,py);ctx.scale(side*.36,side*.084);
      const shade=ctx.createRadialGradient(0,0,.12,0,0,1);
      shade.addColorStop(0,'#3215196e');shade.addColorStop(1,'#35151900');
      ctx.fillStyle=shade;ctx.fillRect(-1,-1,2,2);ctx.restore();
      ctx.drawImage(image,x,y,side,side);
      if(run.kind==='pat'&&obj.t>=0&&obj.t<3.1&&!reduced.matches){
        ctx.save();ctx.fillStyle='#dc716b';
        for(let j=0;j<3;j++){
          const h=(obj.t*.73+j/3)%1;
          ctx.save();ctx.globalAlpha=Math.sin(h*Math.PI);ctx.translate(px+side*(.1+j*.06),py-side*(.35+h*.35));
          ctx.rotate((j-1)*.27);ctx.scale(.16*scale,.16*scale);
          ctx.fill(new Path2D('M0 16 C-6 9 -21 -2 -11 -10 C-7 -13 -2 -10 0 -6 C4 -14 17 -12 15 -3 Q13 4 0 16'));ctx.restore();
        }
        ctx.restore();
      }
      if(obj.params.nap>.84){
        ctx.save();ctx.fillStyle='#fff6df';ctx.shadowColor='#493222';ctx.shadowBlur=3;
        for(let i=0;i<2;i++){
          const u=reduced.matches?.27+i*.39:(obj.t/2.9+i*.5)%1;
          ctx.globalAlpha=.9*Math.sin(Math.PI*u);
          ctx.font='bold '+Math.round(scale*(4.5+u*2))+'px Georgia,serif';
          ctx.fillText('z',px+side*(.02+u*.25),py-side*(.41+u*.36));
        }
        ctx.restore();
      }
      if(obj.toy)ball(ctx,obj.toy[0],obj.toy[1]-scale*3.7,scale*3.85,obj.toy[2]);
      if(hits)hits.push({id:'kitten',place:obj.place,point:obj.point,x,y,w:side,h:side,silhouette:image});
      return obj.active;
    }
    function panel(root,model,currentRoom,places,memberName){
      const box=el('section',undefined,'kitten-view');
      const card=el('div',undefined,'kitten-portrait');
      const cv=el('canvas');cv.width=580;cv.height=352;
      const text=el('div');text.append(el('strong','橘白铃铛猫'));
      const status=el('p'),where=el('small');
      text.append(status,where);card.append(cv,text);
      const buttons=el('div',undefined,'kitten-tricks');
      for(const [id,name] of Object.entries(trickNames)){
        addButton(buttons,id==='nap'&&life.nest(currentRoom)?'回窝睡觉':name,false,{trick:id});
      }
      const find=addButton(text,'去找它',false,{command:'find-kitten'});
      find.classList.add('kitten-find');
      preview={cv,status,where,buttons,find,places,memberName,place:currentRoom};
      box.append(card,buttons);root.append(box);
      drawPreview();
    }
    function drawPreview(){
      if(!preview||!run)return;
      const {cv,status,buttons,where,find,places,memberName,place}=preview;
      const now=clock(),t=(now-run.start)/1000,kind=run.kind,actual=life.locate(now);
      const active=kind&&t<duration[kind];
      const together=actual.place===place&&!actual.cross;
      const enRoute=run.manual&&run.place===place&&kind!=='nap';
      const message=t<0?(kind==='nap'?(run.bed?'困了，正在回窝':'找个角落打盹'):
        kind==='follow'?'追着'+memberName(run.who)+'的脚步':run.manual?'小跑过来啦':'去'+places[run.place].name+'逛逛'):
        active?(kind==='follow'?'陪着'+memberName(run.who):messages[kind]):'抬头看着你';
      const location=actual.cross?(actual.cross.gate==='bedroom-living'?'在楼梯上':'正在过门'):
        '在'+places[actual.place].name+(actual.bed?'的猫窝里':'');
      if(status.textContent!==message||where.textContent!==location){
        status.textContent=message;where.textContent=location;
        find.hidden=together||enRoute;
        for(const b of buttons.children){
          const id=b.dataset.trick;
          b.disabled=!together&&!enRoute&&id!=='come'&&id!=='nap';
          b.setAttribute('aria-pressed',String(!!active&&id===kind));
        }
      }
      const params=expression(kind,t,now/1000,reduced.matches);
      if(active&&t<0&&!reduced.matches){params.walk=1;params.stride=t*2.94;}
      const picture=window.HomeResidents?.kitten({...params,yaw:-.69,elevation:.09,pixels:544,slot:'portrait'});
      if(!picture)return;
      const c=cv.getContext('2d');c.clearRect(0,0,580,352);
      c.save();c.translate(291,301);c.scale(1,.22);
      const sh=c.createRadialGradient(0,0,1,0,0,200);sh.addColorStop(0,'#6841384c');sh.addColorStop(1,'#68413800');
      c.fillStyle=sh;c.fillRect(-210,-210,420,420);c.restore();
      const side=398;
      c.drawImage(picture,(580-side)/2,-39,side,side);
      if(kind==='play'&&active&&t>=0)ball(c,138+Math.sin(t*4)*82,289-23*Math.abs(Math.sin(t*6)),36,t*4);
    }
    function focus(place){
      if(run?.place!==place)return null;
      const bed=run.bed&&findBed(place,run.slot);
      const point=bed?[bed.x,bed.y]:run.arrival.corners[run.arrival.corners.length-1].point;
      if(!run.outward)return [...scene.project(place,...point),172,60];
      // Keep both ends of the chase and its ball in the frame. Using fixed
      // bounds here avoids swinging the camera every time the cat turns.
      const corners=run.outward.corners.map(c=>scene.project(place,...c.point));
      const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
      const left=Math.min(...xs),right=Math.max(...xs);
      return [(left+right)*.5,(Math.max(...ys)+Math.min(...ys))*.5,Math.max(182,right-left+112),36];
    }
    return {sync,advance,frame,paint,passage,panel,drawPreview,findBed,focus,destination:()=>run?.place,
      close(){preview=null;},clear(){preview=null;run=null;life.clear();}};
  }
  return {create};
})();
