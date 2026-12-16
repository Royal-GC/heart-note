'use strict';
// Run against tools/play_home.py. Exercise real layout and touch scrolling on a local pair.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright-core');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const call=async(route,data,user)=>{
      const r=await ctx.request.post(base+'api/'+route,{data,headers:user?{Authorization:'Bearer '+user.token}:{}});
      assert.equal(r.status(),200,route);
      return r.json();
    };
    const a=await call('rooms',{}),b=await call('join',{invite:a.invite});
    const incoming=async text=>(await call('messages',{kind:'note',id:randomUUID(),text},b)).message.seq;
    for(let n=0;n<32;n++)await incoming('第 '+(n+1)+' 条消息'+(n%4?'。':'。等花开的时候，我们一起去看吧。记得带上小熊包。'));
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(10000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(t=>localStorage.setItem('heart-note-session',t),a.token);
    await p.goto(base);
    await p.locator('[data-seq="32"]').waitFor();
    const list=p.locator('#messages'),editor=p.locator('#note');
    const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))));
    const metrics=async()=>{
      await settle();
      return list.evaluate(el=>{
        const frame=el.getBoundingClientRect(),items=[...el.querySelectorAll('.message')];
        const row=items.find(item=>item.getBoundingClientRect().bottom>frame.top);
        const input=document.querySelector('#note').getBoundingClientRect();
        return {gap:el.scrollHeight-el.clientHeight-el.scrollTop,top:el.scrollTop,
          seq:row?.dataset.seq,offset:row?.getBoundingClientRect().top-frame.top,
          shown:items.at(-1).getBoundingClientRect().bottom<=frame.bottom+1&&frame.bottom<=input.top+1,
          height:el.clientHeight,keyboard:input.bottom<=visualViewport.height+visualViewport.offsetTop+1};
      });
    };
    const pinned=async label=>{
      const m=await metrics();
      assert(m.gap<=1&&m.shown&&m.height>50&&m.keyboard,label+' '+JSON.stringify(m));
    };
    const hold=async(m,label)=>{
      const after=await metrics();
      assert(m.seq===after.seq&&Math.abs(m.offset-after.offset)<=2,label+' '+JSON.stringify([m,after]));
    };
    const resize=height=>p.setViewportSize({width:390,height});
    await pinned('initial');
    await editor.tap();
    for(const h of [795,718,652,570,519,481,444,397,426,455])await resize(h);
    await pinned('keyboard');
    await editor.fill('第一行\n第二行\n第三行\n第四行\n第五行');
    await pinned('multi-line');
    // Candidate bar and delayed content reflow can land after the last resize event.
    await p.locator('.composer').evaluate(node=>node.style.paddingTop='72px');
    await pinned('candidate strip after final resize');
    await p.locator('.composer').evaluate(node=>node.style.paddingTop='');
    await editor.fill('');
    await pinned('collapsed draft');
    await p.locator('.message').last().evaluate(el=>el.style.paddingTop='96px');
    await pinned('late row measurement');
    console.log('PASS resize sequence, 5-line draft and late layout');
    const box=await list.boundingBox();
    const session=await ctx.newCDPSession(p);
    const touch=(type,y)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:box.x+box.width/2,y}]});
    const start=box.y+30;
    await touch('touchStart',start);
    for(let i=0;i<12;i++){await touch('touchMove',start+(box.height-56)*i/12);await p.waitForTimeout(28);}
    await p.waitForTimeout(130);
    await touch('touchEnd');
    await p.waitForTimeout(380);
    assert((await metrics()).gap>85,'finger swipe must move away from the bottom');
    // Expanding the viewport can temporarily force scrollTop to the maximum.
    await list.evaluate(el=>el.scrollTop=el.scrollHeight-el.clientHeight-110);
    const closeAnchor=await metrics();
    await editor.blur();await resize(844);
    assert((await metrics()).gap<=1);
    assert(await p.locator('#latest').isHidden());
    await editor.tap();await resize(425);
    await hold(closeAnchor,'short history survives temporary clamping');
    assert(await p.locator('#latest').isVisible());
    await list.evaluate(el=>el.scrollTop=690);
    const anchor=await metrics();
    assert(anchor.gap>850);
    await editor.blur();
    for(const h of [490,590,750,844])await resize(h);
    await hold(anchor,'dismiss preserving history');
    await editor.tap();
    for(const h of [720,580,490,425])await resize(h);
    await editor.fill('在看以前的消息\n没有跳走');
    await hold(anchor,'reopen preserving history');
    const incomingSeq=await incoming('不要打断我正在看的历史消息');
    await p.locator('[data-seq="'+incomingSeq+'"]').waitFor();
    await hold(anchor,'incoming while reading history');
    await p.locator('#latest').tap();
    await pinned('return to bottom');
    console.log('PASS touch drag while typing, history anchor, incoming and jump');
    for(let cycle=0;cycle<6;cycle++){
      await editor.tap();
      await resize(382+cycle*12);
      await editor.fill('继续聊天 '+cycle);
      await resize(844);
      await editor.blur();
      await pinned('rapid focus '+cycle);
    }
    await editor.tap();await resize(430);
    await p.locator('#send-note').tap();
    await p.locator('.message.mine').last().waitFor();
    await pinned('own send');
    assert.equal(await editor.inputValue(),'');
    assert(await editor.evaluate(el=>document.activeElement===el),'sending should keep the keyboard open');
    const native=(height,keyboard)=>p.evaluate(detail=>window.dispatchEvent(new CustomEvent('heart-note-native-layout',{detail})),{height,keyboard});
    await resize(844);
    for(const h of [699,510,433,381,541,844]){
      await native(h,h<800);await pinned('native resize '+h);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS repeated focus, send, native keyboard layout');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
