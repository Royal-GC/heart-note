// Exercise real touch events against tools/play_home.py with disposable data.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.argv[2]||8318)+'/heart-note/';
const output=process.argv[3]||path.join(__dirname,'../docs/home-evidence');
const tap=(p,cmd)=>p.locator('button[data-command="'+cmd+'"]:visible').first().tap();
const room=(p,name)=>p.locator('[data-room="'+name+'"]:visible').first().tap();
const pause=(p,ms)=>p.waitForTimeout(ms);
async function api(p,body){
  return p.evaluate(async action=>{
    const response=await fetch('/heart-note/api/home?scene=3',{method:action?'POST':'GET',
      headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session'),'Content-Type':'application/json'},
      body:action?JSON.stringify(action):undefined});
    if(!response.ok)throw Error(await response.text());
    return response.json();
  },body);
}
async function run(browser){
  await fs.mkdir(output,{recursive:true});
  const contexts=await Promise.all([[390,844],[393,852]].map(([width,height])=>browser.newContext({
    viewport:{width,height},hasTouch:true,isMobile:true,reducedMotion:'reduce'
  })));
  // Observe the real drawn coffee table so its touch target follows camera and DPR changes.
  await contexts[0].addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
      if(this.canvas.closest('.house-stage') && img.src?.endsWith('/home-props.webp') && args.length===8 &&
          args[0]===0 && args[1]===img.naturalHeight/window.HeartGeometry.atlasRows){
        const [dx,dy,dw,dh]=args.slice(4), rect=this.canvas.getBoundingClientRect();
        const point=new DOMPoint(dx+dw*.52,dy+dh*.53).matrixTransform(this.getTransform());
        window.coffeePoint={x:rect.left+point.x*rect.width/this.canvas.width,y:rect.top+point.y*rect.height/this.canvas.height};
      }
      return draw.call(this,img,...args);
    };
  });
  const [a,b]=await Promise.all(contexts.map(c=>c.newPage()));
  const errors=[];
  for(const p of [a,b]){p.on('pageerror',e=>errors.push(e.message));await p.goto(base);p.setDefaultTimeout(12000);}
  await a.locator('#create').tap();
  await a.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>3);
  await b.locator('#invite-input').fill(await a.locator('#invite-code').innerText());await b.locator('#join').tap();
  for(const p of [a,b]){await p.locator('[data-tab=home]').tap();await p.locator('.house-opening').waitFor({state:'hidden'});}
  await room(a,'living');await tap(a,'decorate');
  await pause(a,400);
  await a.screenshot({path:path.join(output,'editor-before.png')});
  const start=await a.evaluate(()=>window.coffeePoint);
  assert.ok(start,'rendered coffee table');
  const cdp=await contexts[0].newCDPSession(a);
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const drag=async(delta,second=false)=>{
    const p=await a.evaluate(()=>window.coffeePoint);
    await touch('touchStart',[p]);
    for(let i=1;i<=5;i++)await touch('touchMove',[{x:p.x+delta*i/5,y:p.y}]);
    if(second){
      const one={x:p.x+delta,y:p.y,id:1};
      await touch('touchStart',[{...one,id:0},{x:p.x-60,y:p.y-25,id:1}]);
      await touch('touchMove',[{...one,x:one.x+18,id:0},{x:p.x-90,y:p.y-36,id:1}]);
    }
    await touch('touchEnd',[]);
  };
  await drag(12);
  assert.ok(await a.locator('[data-command=undo]').isEnabled(),'touch moved the actual table');
  await tap(a,'close');await a.getByRole('button',{name:'继续编辑'}).tap();
  assert.ok(await a.locator('[data-command=undo]').isEnabled());
  await a.locator('[data-tab=settings]').tap();await a.getByRole('button',{name:'保留草稿'}).tap();
  await a.locator('[data-tab=home]').tap();await a.locator('.house-opening').waitFor({state:'hidden'});
  await room(a,'living');await tap(a,'decorate');assert.ok(await a.locator('[data-command=undo]').isEnabled(),'history restored');
  const old=await api(b);
  await api(b,{action:'layout',place:'living',layout:old.furniture.living,flips:{accent:true},version:0});
  await pause(a,1200);
  let writes=0;
  a.on('request',r=>{if(r.method()==='POST' && r.postData()?.includes('"arrange"'))writes++;});
  await tap(a,'save');await a.locator('.house-drawer').waitFor({state:'hidden'});
  assert.equal(writes,1,'first tap issues exactly one arrange');
  const committed=await api(b);
  assert.equal(committed.layoutVersions.living,2);
  assert.equal(committed.decor.living.accent[3],true);assert.notEqual(committed.decor.living.table[1],304);
  await room(b,'living');
  for(const p of [a,b]){
    await tap(p,'decorate');await tap(p,'layout-placed');await p.locator('[data-placed=table]').tap();
    await tap(p,'layout-extra');await tap(p,'layout-tune');
  }
  await a.locator('[data-nudge=left]').tap();await b.locator('[data-nudge=right]').tap();
  await tap(a,'save');await a.locator('.house-drawer').waitFor({state:'hidden'});
  await pause(b,500);await tap(b,'save');
  await b.locator('[data-layout-choice=peer]').waitFor();
  await b.screenshot({path:path.join(output,'editor-conflict.png')});
  await b.locator('[data-layout-choice=peer]').tap();assert.ok(await b.locator('[data-command=save]').isDisabled());await tap(b,'close');
  assert.equal((await api(a)).decor.living.table[1],committed.decor.living.table[1]-5);
  await tap(a,'decorate');await tap(a,'layout-placed');await a.locator('[data-placed=table]').tap();await pause(a,300);
  await drag(14,true);assert.equal(await a.locator('[data-command=undo]').isDisabled(),true,'second touch cancels furniture drag');
  await a.screenshot({path:path.join(output,'editor-pinch.png')});
  await tap(a,'layout-extra');await tap(a,'layout-tune');await a.locator('[data-nudge=down]').tap();await tap(a,'close');await a.getByRole('button',{name:'放弃修改'}).tap();
  await tap(a,'decorate');assert.ok(await a.locator('[data-command=undo]').isDisabled());
  await tap(a,'catalog');await a.locator('[data-slot=accent]').tap();
  const drawer=a.locator('.house-drawer');
  await drawer.evaluate(n=>n.style.maxHeight='185px');
  const bounds=await drawer.boundingBox();const point={x:bounds.x+bounds.width*.6,y:bounds.y+bounds.height*.8};
  await touch('touchStart',[point]);
  for(let i=1;i<=5;i++)await touch('touchMove',[{x:point.x,y:point.y-i*17}]);await touch('touchEnd',[]);
  assert.ok(await drawer.evaluate(n=>n.scrollTop>0),'drawer scrolls');assert.equal(await a.evaluate(()=>scrollY),0);
  await a.screenshot({path:path.join(output,'editor-scroll.png')});
  assert.deepEqual(errors,[]);
  console.log('PASS: paired touch drag, first-tap merge, continue/keep/discard, undo restore, two-editor conflict, second-finger cancel, drawer scroll.');
}
(async()=>{const browser=await chromium.launch({channel:'chromium',headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
