// The illustrated tray follows the selected recipe, garnish and baking time.
window.HeartBakery=(()=>{
  const recipes={roll:'黄油可颂',tart:'奶油挞',loaf:'牛奶吐司'};
  const toppings={almond:'杏仁片',berry:'草莓',honey:'蜂蜜'};
  const cached=new Map();
  function pastry(recipe,topping,crust='golden'){
    const key=[recipe,topping,crust].join('/');
    if(cached.has(key))return cached.get(key);
    const cv=document.createElement('canvas');cv.width=360;cv.height=276;
    const c=cv.getContext('2d');c.scale(1.5,1.5);
    function oval(x,y,a,b,color,rotation=0){
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,rotation,0,Math.PI*2);c.fill();
    }
    function line(d,color,width=2){
      c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(d));
    }
    function fill(d,color,edge){
      c.fillStyle=color;c.fill(new Path2D(d));if(edge)line(d,edge,2.3);
    }
    const grad=(top,bottom,colors)=>{
      const g=c.createLinearGradient(0,top,0,bottom);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
    };
    const palette={light:['#fff2ba','#ffd47a','#d4873d'],deep:['#ffbc58','#b9581e','#73301d'],
      golden:['#ffe48c','#e88c31','#aa4819'],dough:['#fffae0','#ffe7be','#d9ad7d']}[crust];
    const dough=crust==='dough',edge=dough?'#c69565':'#a5552a';
    oval(121,123,104,41,'#692b1924');oval(119,116,107,43,'#b9a18b');
    oval(119,111,107,43,'#fffcf3');oval(119,111,99,37,'#7eafaa');
    oval(119,110,95,34,'#f9ead5');oval(123,113,78,26,'#7a402735');
    if(dough){
      oval(121,94,72,36,grad(59,134,palette));
      fill('M49 95 Q58 41 121 40 Q183 39 193 95 Q141 121 49 95',grad(40,116,palette));
      oval(96,63,24,9,'#fff5cf',-.23);
    }else if(recipe==='roll'){
      for(const sign of [1,-1]){
        c.save();c.translate(120,0);c.scale(sign,1);
        fill('M48 61 Q94 75 80 123 Q75 139 52 128 Q77 111 47 105Z',grad(62,137,palette),edge);
        fill('M18 46 Q69 31 81 96 Q73 116 37 110 L11 85Z',grad(42,115,palette),edge);
        fill('M13 44 Q56 43 64 98 L36 111 Q6 88 13 44',grad(50,109,palette),edge);
        for(let i=0;i<4;i++)line('M'+(26+i*7)+' 54 Q'+(45+i*4)+' 67 '+(52+i*4)+' 95','#ffe8a67d',2.1);
        c.restore();
      }
      fill('M82 55 Q120 29 158 55 Q166 124 121 124 Q79 119 82 55Z',grad(38,124,palette),edge);
      line('M89 58 Q110 46 148 54 M94 69 Q112 54 148 60 M90 83 Q92 108 108 112','#fff1baad',3);
    }else if(recipe==='loaf'){
      fill('M50 72 L187 50 L192 112 Q145 147 62 127Z',grad(56,138,palette),edge);
      for(let i=2;i>=0;i--){
        c.save();c.translate(65+i*43,54-i*7);
        fill('M-13 57 Q-33 8 1 -5 Q44 -21 49 25 L41 69 Q31 80 -8 71Z',grad(-9,73,palette),edge);
        line('M-12 23 Q-9 3 13 1','#fff0b7ab',5);
        c.restore();
      }
    }else{
      for(let i=0;i<28;i++){
        const a=i*Math.PI/14;
        oval(120+Math.cos(a)*68,99+Math.sin(a)*22,10,17,grad(74,140,palette),-Math.cos(a)*.19);
      }
      oval(120,82,77,34,grad(50,117,palette));oval(120,81,66,26,'#cb702c');
      oval(120,79,62,23,'#ffebac');
      for(let i=0;i<9;i++)oval(120+46*Math.cos(.7*i),73+16*Math.sin(.7*i),16,12,'#fff8dd');
    }
    if(!dough){
      c.save();c.translate(120,recipe==='loaf'?44:66);
      if(topping==='honey'){
        c.lineCap='round';
        for(const [col,w] of [['#ce6a23',10],['#ffbc2b',7],['#ffe7a4',2]]){
          line('M-53 13 L-16 -10 Q-6 -15 -9 -5 L-24 24 Q-26 35 -15 27 L32 -6 Q42 -10 35 0 L16 32 Q13 39 24 33 L54 12',col,w);
        }
      }else if(topping==='berry'){
        for(const [x,y,a] of [[-9,-9,-.2],[-24,6,.4],[9,10,-.08],[31,1,-.34]]){
          c.save();c.translate(x,y);c.rotate(a);
          fill('M0 16 C-40 -2 -5 -32 0 -16 C18 -27 24 5 0 16',grad(-16,15,['#ff9284','#ec4544','#ad222e']),'#bf3334');
          fill('M0 -14 L-14 -20 L-6 -10 L-14 -7 L-3 -7 L1 -11 L11 -8 L7 -16 L14 -20 L3 -17 L-1 -24Z','#5d9135');
          for(const [dx,dy] of [[-7,-3],[5,-5],[1,6],[-2,1],[9,0]])oval(dx,dy,1.2,1.9,'#ffdf84');
          c.restore();
        }
      }else if(topping==='almond'){
        for(let i=0;i<12;i++){
          const x=-45+i*29%90,y=(i*37)%31-9;
          oval(x,y+2,9,4,'#a9552a',i*.73);oval(x,y,9,4,'#fff1c2',i*.73);
        }
      }
      c.restore();
      for(let i=0;i<60;i++){
        const x=65+((i*31)%114),y=(recipe==='loaf'?58:79)+Math.sin(i*8.4)*24;
        oval(x,y,.5+(i%4)*.26,.83,'#fff3c5b5',i*.22);
      }
    }
    cached.set(key,cv);return cv;
  }
  function create({el,addButton,clock,memberName}){
    let timer=0;
    const close=()=>{clearTimeout(timer);timer=0;};
    function art(parent,recipe,topping,level){
      const canvas=el('canvas');canvas.width=360;canvas.height=276;
      canvas.getContext('2d').drawImage(pastry(recipe,topping,level),0,0);
      parent.prepend(canvas);return canvas;
    }
    function render(station,d,role){
      close();
      const label=recipes[d.recipe],made=d.stage==='served',baking=d.stage==='baking',dough=d.stage==='dough';
      if(label){
        const shelf=el('div',undefined,'bake-shelf'+(baking?' baking':''));
        const image=art(shelf,d.recipe,d.topping,dough?'dough':d.crust||'light');
        const notes=el('div'),caption=el('p'),title=el('strong',(toppings[d.topping]||'')+label);
        notes.append(title,caption);shelf.append(notes);station.append(shelf);
        const baker=memberName(d.baker);
        if(dough){
          let count=0;
          caption.textContent=baker+'备好面团，揉三下就能整形。';
          const knead=addButton(notes,'揉面  0 / 3',false,{});
          knead.onclick=()=>{
            count++;
            image.classList.toggle('press',count%2===1);
            if(count<3)knead.textContent='揉面  '+count+' / 3';
            else{knead.onclick=null;knead.textContent='揉好了';knead.dataset.bake='knead';}
          };
        }else if(d.stage==='shape'){
          caption.textContent=memberName(d.by)+'揉好了面团，选一款配料送进烤箱。';
          const list=el('div',undefined,'bake-menu');
          for(const [key,name] of Object.entries(toppings)){
            const b=addButton(list,name,false,{bake:'oven',topping:key});
            art(b,d.recipe,key);
          }
          station.append(list);
        }else if(baking){
          const progress=el('div',undefined,'bake-gauge');const marker=el('i');progress.append(marker);
          const finish=addButton(notes,'出炉',false,{bake:'finish'});finish.classList.add('cook-primary');
          const legend=el('div',undefined,'bake-legend');for(const v of ['松软','金黄','焦香'])legend.append(el('span',v));
          station.append(progress,legend);
          let stage;
          function tick(){
            const seconds=Math.max(0,(clock()-d.at)/1000);
            const next=seconds<6.3?'light':seconds<9.9?'golden':'deep';
            if(next!==stage){
              const g=image.getContext('2d');g.clearRect(0,0,360,276);
              g.drawImage(pastry(d.recipe,d.topping,next),0,0);stage=next;
            }
            const hold=seconds>=12;
            marker.style.left=Math.min(99.5,seconds/12*100)+'%';
            finish.disabled=seconds<4.18;
            caption.textContent=finish.disabled?'烤箱升温中 · '+Math.ceil(4.18-seconds)+' 秒':
              hold?'已自动保温，随时可取。':next==='light'?'现在出炉口感松软':next==='golden'?'正好金黄，快出炉！':'外皮开始焦香啦';
            if(!hold)timer=setTimeout(tick,130);
          }
          tick();
        }else if(made){
          const flavor={light:'松软',golden:'金黄',deep:'焦香'}[d.crust];
          const maker=d.cook===d.baker?memberName(d.cook):'两个人一起';
          caption.textContent=maker+'烤的 · '+flavor+'出炉';
          if(!d.tasters.includes(role))addButton(notes,'尝一口',false,{bake:'taste'});
          else notes.append(el('small',d.tasters.length===2?'两个人都尝过了':'你已经尝过啦'));
        }
      }
      if(!label||made){
        station.append(el('p',made?'再烤一盘':'今天想烤什么？','bake-title'));
        const list=el('div',undefined,'bake-menu');
        for(const [key,name] of Object.entries(recipes)){
          const b=addButton(list,name,false,{bake:'start',recipe:key});
          art(b,key,{roll:'almond',tart:'berry',loaf:'honey'}[key]);
        }
        station.append(list);
      }
    }
    function tray(c,d,x,y,size,time){
      if(!d?.recipe)return;
      if(d.stage==='baking'){
        const g=c.createRadialGradient(x,y,0,x,y,size*.28);
        g.addColorStop(0,'#ffb027c4');g.addColorStop(1,'#fe904000');
        c.fillStyle=g;c.fillRect(x-size*.28,y-size*.28,size*.56,size*.56);
      }
      const side=size*.48;
      c.drawImage(pastry(d.recipe,d.topping,d.stage==='dough'?'dough':d.crust||'light'),x-side/2,y-side*.61,side,side*.767);
      if(d.stage==='baking'||d.stage==='served'&&clock()-d.at<8000){
        c.save();c.lineWidth=1.4;c.lineCap='round';c.strokeStyle='#fffbe4be';
        for(let i=-1;i<=1;i++){
          const h=(time/2200+i*.33+1)%1;
          const px=x+side*.17*i+Math.sin(h*6)*2,py=y-side*(.33+.4*h);
          c.globalAlpha=Math.sin(h*Math.PI);c.beginPath();c.moveTo(px,py);
          c.bezierCurveTo(px-8,py-5,px+6,py-9,px,py-14);c.stroke();
        }
        c.restore();
      }
    }
    return {render,tray,close};
  }
  return {create};
})();
