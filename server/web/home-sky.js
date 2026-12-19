'use strict';

// Each field is an offline photograph. View coordinates are fractions of
// the lens diameter. Zooming around a fingertip keeps that sky point still.
window.HeartSky=(()=>{
  const cassini='NASA/JPL/Space Science Institute';
  const fields=[
    ['moon','月球','月球正面','月球勘测轨道飞行器','看南半球的亮斑，一束束射纹从撞击坑向外延伸。','放大看射纹',.459,.842,2.75,
      'NASA/Goddard Space Flight Center/Arizona State University'],
    ['jupiter','木星','木星的云带','卡西尼号','在明暗交错的云带间，找一下南半球椭圆形的大红斑。','找大红斑',.504,.696,3.1,cassini],
    ['saturn','土星','土星环','卡西尼号','环带的远端藏在土星背后，近端在球面前横穿而过。','看环带细节',.219,.44,3.2,cassini],
    ['orion','猎户座','猎户座大星云 · M42','哈勃空间望远镜','顺着暗色尘埃的边缘，看亮区深处密集的星点。','走近亮核',.45,.45,2.45,
      'NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team'],
    ['whirlpool','涡状星系','涡状星系 · M51','哈勃空间望远镜','沿着蓝色旋臂向右上走，可以找到一颗较小的伴星系。','寻找伴星系',.832,.315,2.55,
      'NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)']
  ];
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function render(root,{el,addButton,command,paired}){
    const panel=el('div',undefined,'sky-window');
    const rail=el('div',undefined,'sky-targets');
    const lens=el('div',undefined,'sky-lens');
    const cv=el('canvas');cv.width=cv.height=900;
    const c=cv.getContext('2d');c.scale(900,900);c.imageSmoothingQuality='high';
    const meter=el('span',undefined,'sky-zoom');
    const title=el('strong'),sub=el('small'),line=el('div',undefined,'sky-title');
    const caption=el('p'),credit=el('details'),source=el('small');
    credit.append(el('summary','影像来源与说明'),source);
    line.append(title,sub);
    const handles=el('div',undefined,'sky-handles');
    const local=(box,label,action)=>{
      const button=addButton(box,label,false,{});button.removeAttribute('aria-pressed');
      button.onclick=e=>{e.stopPropagation();action();};return button;
    };
    const minus=local(handles,'−',()=>zoom(scale/1.4)),plus=local(handles,'＋',()=>zoom(scale*1.4));
    minus.setAttribute('aria-label','缩小视野中的天体');plus.setAttribute('aria-label','放大视野中的天体');
    const inspect=local(handles,'',()=>{
      const field=fields[index];scale=field[8];
      x=(.5-field[6])*w*scale;y=(.5-field[7])*h*scale;focused=true;paint();
    });
    const resetView=local(handles,'全貌',center);
    handles.insertBefore(inspect,plus);handles.insertBefore(resetView,plus);
    const tabs=fields.map((v,i)=>local(rail,v[1],()=>select(i)));
    const pointers=new Map();
    let photo,index,w=1,h=1,scale=1,x=0,y=0,focused=false,tapAt=0;
    function paint(){
      c.fillStyle='#01020a';c.fillRect(0,0,1,1);
      if(photo?.naturalWidth){
        const wide=w*scale,tall=h*scale;
        x=clamp(x,-wide*.48,wide*.48);y=clamp(y,-tall*.48,tall*.48);
        c.drawImage(photo,.5+x-wide*.5,.5+y-tall*.5,wide,tall);
      }
      const shade=c.createRadialGradient(.5,.5,.26,.5,.5,.501);
      shade.addColorStop(0,'#00000000');shade.addColorStop(.84,'#09101e10');shade.addColorStop(1,'#0b101fa6');
      c.fillStyle=shade;c.fillRect(0,0,1,1);
      c.save();c.translate(.5,.5);c.strokeStyle='#ffecb1c2';c.lineWidth=.0024;
      for(let i=0;i<60;i++){
        c.beginPath();c.moveTo(.489,0);c.lineTo(i%15===0?.443:i%5===0?.466:.481,0);c.stroke();
        c.rotate(Math.PI/30);
      }
      c.restore();
      inspect.textContent=fields[index][5];inspect.disabled=focused;
      meter.textContent=scale.toFixed(1)+'×';
      minus.disabled=scale<=1;plus.disabled=scale>=4;
      resetView.disabled=scale===1&&!x&&!y;
    }
    function center(){x=0;y=0;scale=1;focused=false;paint();}
    function zoom(amount,u=0,v=0){
      const next=clamp(amount,1,4);
      x=u-(u-x)*next/scale;y=v-(v-y)*next/scale;
      scale=next;focused=false;if(scale===1)x=y=0;paint();
    }
    function select(i){
      index=i;pointers.clear();tapAt=0;
      const [id,label,name,mission,detail,,,,,attr]=fields[i];
      tabs.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
      title.textContent=name;sub.textContent=mission;
      caption.textContent=detail;credit.open=false;
      source.textContent=attr+'。这里使用任务公开影像，可拖动、双指放大或双击查看细节。画面不代表此刻的天空。';
      cv.setAttribute('aria-label',label+'实拍影像，可拖动和放大');
      const image=photo=new Image();
      image.onload=()=>{
        if(photo!==image)return;
        const ratio=image.naturalWidth/image.naturalHeight;
        const fit=i===4?.87:i===3?1.025:i===2?1.08:.924;
        w=fit*Math.min(1,ratio);h=fit*Math.min(1,1/ratio);center();
      };
      image.onerror=()=>{if(photo===image)caption.textContent='影像没能打开，点上面的天体重试。';};
      image.src='home-sky-'+id+'.webp';center();
    }
    const point=e=>{const r=cv.getBoundingClientRect();return [(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5];};
    const dist=([p,q])=>Math.max(.01,Math.hypot(q[0]-p[0],q[1]-p[1]));
    cv.onpointerdown=e=>{
      if(e.button!==0||pointers.size>=2)return;
      const p=point(e);cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,p);
      if(pointers.size===1&&performance.now()-tapAt<320&&tapAt){
        if(scale>1)center();else zoom(2.25,...p);tapAt=0;
      }else tapAt=pointers.size===1?performance.now():0;
    };
    cv.onpointermove=e=>{
      if(!pointers.has(e.pointerId))return;
      const old=Array.from(pointers.values()),last=pointers.get(e.pointerId),p=point(e);
      const dx=p[0]-last[0],dy=p[1]-last[1];
      pointers.set(e.pointerId,p);
      if(pointers.size===2){
        const pair=Array.from(pointers.values()),[a,b]=old;
        x+=dx/2;y+=dy/2;
        zoom(scale*dist(pair)/dist(old),(a[0]+b[0]+dx)/2,(a[1]+b[1]+dy)/2);
      }else if(dx||dy){
        tapAt=0;focused=false;x+=dx;y+=dy;paint();
      }
    };
    cv.onpointerup=cv.onpointercancel=cv.onlostpointercapture=e=>pointers.delete(e.pointerId);
    cv.onwheel=e=>{e.preventDefault();zoom(scale*Math.exp(-e.deltaY*.002),...point(e));};
    lens.append(cv);panel.append(rail,lens,meter,line,handles,caption);root.append(panel);
    const footer=el('div',undefined,'sky-footer');
    if(paired)command(footer,'邀请对方看星星','invite');
    root.append(footer,credit);select(0);
  }
  return {render};
})();
