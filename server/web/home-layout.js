'use strict';

// A single sheet changes its contents with the task. The canvas remains the
// primary way to select and move things, including items added from the library.
window.HeartLayout=(()=>{
  const icons={
    add:'M3 13v4c0 1 .8 2 2 2h14a2 2 0 0 0 2-2v-4a2 2 0 1 0-4 0v2H7v-2a2 2 0 1 0-4 0ZM6 11V8a3 3 0 0 1 3-3h4M6 19v2m12-2v2M19 2v6m-3-3h6',
    layers:'m12 3 10 5-10 5L2 8Z M2 12l10 5 10-5M2 16l10 5 10-5',
    mat:'M3 5h18v14H3ZM6 5v14m12-14v14M2 8h1m-1 4h1m-1 4h1m18-8h1m-1 4h1m-1 4h1m-10-7 3 3-3 3-3-3Z',
    turn:'M20 11a8 8 0 1 0-2 6m2-6v-6m0 6h-6',
    flip:'M12 3v2m0 3v2m0 4v2m0 3v2M3 6l6 3v8l-6 2Zm18 0-6 3v8l6 2Z',
    change:'M4 8h15l-4-4M20 16H5l4 4',
    more:'M5 12h.3m6.6 0h.3m6.6 0h.3',
    precise:'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3',
    copy:'M4 14H3V4a1 1 0 0 1 1-1h10v2M9 9h12v12H9Z',
    box:'M4 9h16v11H4ZM3 5h18v4H3Zm7 8h4',
    undo:'M4 11h10a6 6 0 0 1 0 12h-2M9 5l-6 6 6 6',
    back:'M15.5 5 8.5 12l7 7',
    close:'M6 6l12 12M18 6 6 18',
    left:'M20 12H4l6-6M4 12l6 6',right:'M4 12h16l-6-6m6 6-6 6',
    up:'M12 20V4l-6 6m6-6 6 6',down:'M12 4v16l-6-6m6 6 6-6',
  };
  function icon(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',icons[name]);path.setAttribute('stroke-width',name==='more'?'3.8':'1.8');
    svg.append(path);return svg;
  }
  function create({el,addButton,command,thumb,catalog,categories,atlasRows,turnControl,placedRug}){
    const rugCatalog=window.HeartGeometry.rugs;
    const rugs=place=>Object.entries(rugCatalog).filter(([,r])=>r.rooms.includes(place));
    const shelves=place=>Object.entries(categories).map(([id,cat])=>
      [id,cat.items.filter(([key])=>catalog[key].rooms.includes(place))]).filter(([,rows])=>rows.length);
    function action(parent,label,id,image){
      const b=command(parent,label,id);
      if(image)b.prepend(icon(image));return b;
    }
    function small(parent,label,id,image){
      const btn=action(parent,'',id,image);btn.setAttribute('aria-label',label);
      btn.title=label;btn.className='layout-icon';return btn;
    }
    function tile(parent,id,label,dataset,current=false){
      const btn=addButton(parent,'',current,dataset);
      thumb(btn,'furniture',catalog[id].tile,4,atlasRows);
      btn.append(el('span',label));return btn;
    }
    function conflict(body,draft){
      const keys=Object.keys(draft.conflicts);
      const key=keys[0],id=draft.conflicts[key];
      const card=el('div',undefined,'house-layout-conflict');
      const details=item=>catalog[item[0]].name+(item[3]?' · 翻面':'')+(item[4]?' · '+item[4]+'°':'');
      const summary=item=>item?details(item):'已收起';
      card.append(el('strong',catalog[id].name+'有两种摆法，选一个保留。'));
      const row=el('div',undefined,'layout-conflict-picks');
      for(const [kind,owner,item] of [['mine','我的',draft.items[key]],['peer','对方的',draft.base[key]]]){
        const b=addButton(row,'',false,{layoutChoice:kind,piece:key});
        if(item){
          const plan=el('span',undefined,'layout-plan');plan.setAttribute('aria-hidden','true');
          const peg=el('i');peg.style.left=item[1]/4+'%';peg.style.top=item[2]/4+'%';plan.append(peg);
          b.append(plan);
        }else b.append(icon('box'));
        b.append(el('strong','用'+owner+'摆法'),el('small',summary(item)));
      }
      card.append(row);body.append(card);
    }
    function render(drawer,{room,selected,slot,draft,dirty}){
      const entry=draft.items[selected],placed=Object.entries(draft.items),floor=rugs(draft.place);
      const locked=Object.keys(draft.conflicts).length>0;
      const mode=locked?'conflict':draft.page;
      const old=drawer.dataset.layoutMode,scroll=drawer.scrollTop;
      drawer.dataset.layoutMode=mode;
      const top=el('div',undefined,'layout-head'),body=el('div',undefined,'layout-body');
      const title={home:'布置'+room,placed:'已摆家具',add:room+'家具',replace:'换一件',
        piece:entry&&catalog[entry[0]].name,extra:'更多操作',rotate:'旋转',tune:'微调位置',
        rugs:room+'地毯',conflict:'共同布置'}[mode];
      if(!['home','conflict'].includes(mode))small(top,'返回','layout-back','back');
      const label=el('strong',title);label.id='house-sheet-title';top.append(label);
      if(!locked){
        small(top,'撤销上一步','undo','undo').disabled=!draft.history.length;
        const save=action(top,'保存','save');
        save.setAttribute('aria-label','保存布置');save.disabled=!dirty;
      }
      small(top,'关闭布置','close','close');
      drawer.replaceChildren(top,body);
      const row=el('div',undefined,'layout-tools');
      const hint=text=>body.append(el('p',text,'layout-hint'));
      if(locked)conflict(body,draft);
      else if(mode==='home'){
        body.append(row);
        action(row,'添家具','catalog','add');
        if(placed.length)action(row,'已摆 '+placed.length,'layout-placed','layers');
        if(floor.length)action(row,'地毯','rugs','mat');
        hint(placed.length?'点选家具，或直接拖动到新位置':'先添一件喜欢的家具');
      }else if(mode==='piece'){
        body.append(row);
        action(row,'旋转','layout-rotate','turn');
        if(catalog[entry[0]].flip)action(row,'翻面','flip','flip');
        if(shelves(draft.place).find(([k])=>k===catalog[entry[0]].slot)?.[1].length>1)
          action(row,'替换','replace-mode','change');
        action(row,'更多','layout-extra','more');
        hint('拖动家具，或点空地移动');
      }else if(mode==='extra'){
        body.append(row);
        action(row,'微调','layout-tune','precise');
        action(row,'复制','copy','copy');
        action(row,'收起','remove','box');
        hint('收起后仍能从家具册里添回');
      }else if(mode==='tune'){
        body.append(row);
        for(const [id,name] of [['left','向左'],['up','向后'],['down','向前'],['right','向右']])
          addButton(row,name,false,{nudge:id}).prepend(icon(id));
        hint(catalog[entry[0]].name+' · 每次移动一小格');
      }else if(mode==='rotate'){
        body.append(turnControl(entry));hint('拖动滑块调整角度');
      }else if(mode==='rugs'){
        const picks=el('div',undefined,'layout-catalog layout-rug-list');
        for(const [id,name] of [['none','不铺'],...floor.map(([id,r])=>[id,r.name])]){
          const b=addButton(picks,'',id===draft.rug.style,{rug:id});
          if(id!=='none')placedRug(b,id);
          else b.append(el('span',undefined,'layout-bare'));
          b.append(el('span',name));
        }
        body.append(picks);
      }else{
        const all=shelves(draft.place);
        const list=el('div',undefined,'layout-catalog');
        const counts={};
        for(const [,[id]] of placed)counts[id]=(counts[id]||0)+1;
        if(mode==='placed'){
          const seen={};
          for(const [key,[id]] of placed){
            seen[id]=(seen[id]||0)+1;
            const name=catalog[id].name+(counts[id]>1?' '+seen[id]:'');
            tile(list,id,name,{placed:key});
          }
        }else{
          const swap=mode==='replace';
          const tabs=!swap&&all.length>1&&all.reduce((n,[,items])=>n+items.length,0)>4;
          if(tabs){
            const tab=el('div',undefined,'layout-tabs');
            for(const [id] of all)addButton(tab,categories[id].name,slot===id,{slot:id});
            body.append(tab);
          }
          for(const [kind,items] of all){
            if((tabs||swap)&&kind!==slot)continue;
            for(const [id,name] of items){
              if(swap&&id===entry[0])continue;
              const b=tile(list,id,name,{item:id});
              if(counts[id])b.append(el('small','×'+counts[id],'layout-count'));
            }
          }
        }
        body.append(list);
      }
      drawer.scrollTop=old===mode?scroll:0;
    }
    return {render,shelves,rugs};
  }
  return {create};
})();
