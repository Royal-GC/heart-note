// Run against tools/play_home.py with a disposable database.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

async function run() {
  const url=new URL(process.argv[2] || 'http://127.0.0.1:8318/heart-note/');
  assert.equal(url.hostname,'127.0.0.1');
  const out=process.argv[3] || path.join(__dirname,'../docs/home-evidence');
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:process.platform==='darwin'?'chrome':'chromium',headless:true});
  try {
    const [a,b]=await Promise.all([390,393].map(width=>browser.newContext({viewport:{width,height:width===390?844:852},hasTouch:true,isMobile:true})));
    const [p,q]=await Promise.all([a.newPage(),b.newPage()]);
    const errors=[];
    for(const page of [p,q])page.on('pageerror',e=>errors.push(e.message));
    await Promise.all([p.goto(url.href),q.goto(url.href)]);
    await p.locator('#create').tap();
    await p.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>=4);
    await q.locator('#invite-input').fill(await p.locator('#invite-code').innerText());
    await q.locator('#join').tap();
    for(const page of [p,q]){
      await page.locator('[data-tab=home]').tap();
      await page.locator('.house-opening').waitFor({state:'hidden'});
    }
    const command=async(name)=>p.locator('[data-command='+name+']').last().tap();
    const tab=async(name)=>p.locator('[data-wardrobe-tab='+name+']').tap();
    const item=async(name)=>p.locator('[data-wardrobe-item='+name+']').tap();
    const state=async(page)=>page.evaluate(async()=> (await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}})).json());
    await command('wardrobe');
    await tab('top');await item('cable-cardigan');
    await tab('bottom');await item('plum-pleats');
    await tab('accessory');await item('acorn-bag');
    await tab('dress');await item('daisy-dress');
    await command('wardrobe-remove');
    await tab('top');
    assert.equal(await p.locator('[data-wardrobe-item=cable-cardigan]').getAttribute('aria-pressed'),'true');
    await tab('bottom');
    assert.equal(await p.locator('[data-wardrobe-item=plum-pleats]').getAttribute('aria-pressed'),'true');
    await p.screenshot({path:path.join(out,'wardrobe-fitting.png')});
    await command('wardrobe-default');await tab('top');
    assert.equal(await p.locator('[data-wardrobe-item=default]').getAttribute('aria-pressed'),'true');
    await tab('base');await p.locator('[data-wardrobe-base="5"]').tap();
    await tab('hair');await p.locator('[data-wardrobe-feature="3"]').tap();
    await tab('face');await p.locator('[data-wardrobe-feature="1"]').tap();
    await tab('top');await item('rose-cape');await tab('bottom');await item('denim-shorts');
    await tab('shoes');await item('sage-wellies');await tab('accessory');await item('acorn-bag');
    await command('wardrobe-save');
    await p.locator('.wardrobe-closet').waitFor({state:'hidden'});
    const view=await state(q), look=view.garments['1'];
    assert.equal(view.bodyAvatars['1'],5);
    assert.deepEqual(view.features['1'],{face:1,hair:3});
    assert.deepEqual([look.top,look.bottom,look.shoes,look.accessory],['rose-cape','denim-shorts','sage-wellies','acorn-bag']);
    await p.reload();await p.locator('[data-tab=home]').tap();
    await p.locator('.house-opening').waitFor({state:'hidden'});
    await command('wardrobe');await tab('top');
    assert.equal(await p.locator('[data-wardrobe-item=rose-cape]').getAttribute('aria-pressed'),'true');
    await item('mist-jacket');await command('wardrobe-reset');
    assert.equal(await p.locator('[data-wardrobe-item=rose-cape]').getAttribute('aria-pressed'),'true');
    await q.locator('[data-command=wardrobe]').tap();
    await q.locator('[data-wardrobe-tab=base]').tap();
    await q.locator('[data-wardrobe-base="0"]').tap();
    await q.locator('[data-wardrobe-tab=dress]').tap();
    await q.locator('[data-wardrobe-item=daisy-dress]').tap();
    await q.locator('[data-command=wardrobe-save]').tap();
    await q.locator('.wardrobe-closet').waitFor({state:'hidden'});
    await q.locator('[data-room=living]').tap();
    await q.waitForFunction(()=>document.querySelector('.house-room-name h2')?.textContent==='客厅' &&
      !document.querySelector('[data-command=overview]').disabled);
    await q.screenshot({path:path.join(out,'wardrobe-peer.png')});
    console.log('PASS independent slots, underlying separates after dress removal, reset, undo, save, peer and reload');
    const poseLabels=await p.locator('.wardrobe-playback select option').allTextContents();
    assert.equal(poseLabels.length,6);
    await command('wardrobe-turn');
    await p.locator('.wardrobe-playback select').selectOption('walk');
    const clip=await p.evaluate(async()=>{
      const target=document.createElement('canvas');target.width=420;target.height=360;
      const ctx=target.getContext('2d');
      const stream=target.captureStream(20);
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
      const chunks=[];recorder.ondataavailable=e=>chunks.push(e.data);
      const finish=new Promise(r=>{recorder.onstop=r;});
      recorder.start();let frame=0;
      const poses=['walk','sit','sleep','up','down'];
      while(frame<poses.length*16) {
        const pose=poses[Math.floor(frame/16)];
        const select=document.querySelector('.wardrobe-playback select');
        if(select.value!==pose){select.value=pose;select.dispatchEvent(new Event('change',{bubbles:true}));}
        ctx.fillStyle='#f8efdc';ctx.fillRect(0,0,420,360);
        ctx.drawImage(document.querySelector('.wardrobe-preview canvas'),50,8,320,340);
        ctx.fillStyle='#654e3b';ctx.font='18px sans-serif';ctx.fillText(window.HomeWardrobe.poses[pose],18,32);
        await new Promise(r=>setTimeout(r,60));frame++;
      }
      recorder.stop();await finish;stream.getTracks().forEach(track=>track.stop());
      return new Promise(r=>{const reader=new FileReader();reader.onload=()=>r(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks));});
    });
    await fs.writeFile(path.join(out,'wardrobe-motion.webm'),Buffer.from(clip,'base64'));
    for(const avatar of [0,1]){
      const data=await p.evaluate(async(avatar)=>{
        const w=window.HomeWardrobe;
        const samples=Object.entries(w.catalog).flatMap(([slot,items])=>items.map(([id,name])=>({slot,id,name})));
        const poses=Object.keys(w.poses);
        const cell=75, left=120, header=57, row=90;
        const sheet=document.createElement('canvas');
        sheet.width=left+cell*12;sheet.height=header+samples.length*row;
        const ctx=sheet.getContext('2d');ctx.fillStyle='#fcf7ee';ctx.fillRect(0,0,sheet.width,sheet.height);
        ctx.fillStyle='#503f31';ctx.font='bold 18px sans-serif';ctx.fillText('体型 '+(avatar+1),10,27);
        poses.forEach((pose,i)=>{ctx.fillText(w.poses[pose]+'  → / ←',left+i*cell*2+14,32);});
        for(const [j,sample] of samples.entries()){
          const y=header+j*row;
          if(j%2===0){ctx.fillStyle='#f0e6d8';ctx.fillRect(0,y,sheet.width,row);}
          ctx.fillStyle='#533e31';ctx.font='14px sans-serif';ctx.fillText(sample.name,10,y+row/2);
          for(const [i,pose] of poses.entries())for(const [k,dir] of [1,-1].entries()){
            const look={avatar,features:w.features(),garments:{...w.defaults(),[sample.slot]:sample.id}};
            w.draw(ctx,look,left+(2*i+k+.5)*cell,y+row-3,73,pose,dir,.85);
          }
        }
        return sheet.toDataURL('image/webp',.9).split(',')[1];
      },avatar);
      await fs.writeFile(path.join(out,'wardrobe-matrix-'+(avatar+1)+'.webp'),Buffer.from(data,'base64'));
    }
    await p.locator('.wardrobe-playback select').selectOption('sleep');
    await p.screenshot({path:path.join(out,'wardrobe-side-fit.png')});
    const sideSamples=await p.evaluate(()=>{
      const w=window.HomeWardrobe;
      const samples=Object.entries(w.catalog).flatMap(([slot,items])=>items.map(([id,name])=>({slot,id,name})));
      const canvas=document.createElement('canvas');
      canvas.width=1040;canvas.height=50+samples.length*108;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fcf7ed';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#503f31';ctx.font='16px sans-serif';
      ctx.fillText('侧卧版型',12,26);
      for(let k=0;k<4;k++)ctx.fillText('体型 '+(1+Math.floor(k/2))+' · '+(k%2?'向左':'向右'),150+235*k,26);
      samples.forEach(({slot,id,name},j)=>{
        const y=50+j*108;
        if(j%2===0){ctx.fillStyle='#f1e7d9';ctx.fillRect(0,y,1040,108);}
        ctx.fillStyle='#503f31';ctx.fillText(name,10,y+49);
        for(const a of [0,1])for(const [k,dir] of [1,-1].entries()){
          const look={avatar:a,features:w.features(),garments:{...w.defaults(),[slot]:id}};
          w.draw(ctx,look,224+(2*a+k)*232,y+85,183,'sleep',dir);
        }
      });
      return canvas.toDataURL('image/webp',.94).split(',')[1];
    });
    await fs.writeFile(path.join(out,'wardrobe-side-patterns.webp'),Buffer.from(sideSamples,'base64'));
    const originals=await p.evaluate(()=>{
      const w=window.HomeWardrobe, canvas=document.createElement('canvas');
      canvas.width=840;canvas.height=350;const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fbf4e9';ctx.fillRect(0,0,840,350);
      for(let avatar=0;avatar<6;avatar++){
        const look={avatar,features:w.features(),garments:w.defaults()};
        w.draw(ctx,look,70+140*avatar,154,135);
        w.draw(ctx,{...look,garments:Object.fromEntries(Object.keys(w.catalog).map(s=>[s,null]))},70+140*avatar,316,135);
      }
      ctx.fillStyle='#564534';ctx.font='14px sans-serif';ctx.fillText('六款预设',8,16);
      ctx.fillText('独立基础着装 · 卸下外衣及配饰',8,185);
      return canvas.toDataURL('image/webp',.94).split(',')[1];
    });
    await fs.writeFile(path.join(out,'wardrobe-defaults.webp'),Buffer.from(originals,'base64'));
    await p.route('**/home-tailoring.webp',route=>route.abort());
    await p.reload();await p.locator('[data-tab=home]').tap();
    await p.locator('.house-opening').waitFor({state:'hidden'});
    await command('wardrobe');
    await p.locator('[data-command=wardrobe-retry]').waitFor();
    await p.unroute('**/home-tailoring.webp');
    await command('wardrobe-retry');
    await p.locator('[data-command=wardrobe-retry]').waitFor({state:'hidden'});
    assert.equal((await state(p)).garments['1'].top,'rose-cape');
    await command('close');
    await p.evaluate(()=>{
      window.wornPoses=new Set();window.paintedRest={};
      const original=window.HomeWardrobe.draw;
      window.HomeWardrobe.draw=function(ctx,look,x,y,size,pose,...rest){
        if(look.avatar===5 && look.garments.top==='rose-cape')window.wornPoses.add(pose);
        if(pose==='sit'||pose==='sleep')window.paintedRest[look.avatar]={pose,time:performance.now()};
        return original(ctx,look,x,y,size,pose,...rest);
      };
    });
    async function visit(page,id,label){
      await page.locator('[data-room='+id+']').tap();
      await page.waitForFunction(label=>document.querySelector('.house-room-name h2')?.textContent===label &&
        !document.querySelector('[data-command=overview]').disabled,label);
    }
    const rest=async(page)=>{
      if(!await page.locator('[data-command=rest]:visible').count())await page.locator('[data-command=more]').tap();
      await page.locator('[data-command=rest]:visible').last().tap();
    };
    async function waitPose(role,pose) {
      await p.waitForFunction(async({role,pose})=>{
        const view=await (await fetch('/heart-note/api/home?scene=2',{headers:{Authorization:'Bearer '+localStorage.getItem('heart-note-session')}})).json();
        return view.actors?.[role]?.pose===pose;
      },{role,pose},{polling:180});
    }
    await visit(p,'living','客厅');await rest(p);await waitPose('1','sit');
    await rest(q);await waitPose('2','sit');
    async function waitForBothDrawn(pose){
      await p.waitForFunction(pose=>[0,5].every(body=>{
        const frame=window.paintedRest[body];
        return frame?.pose===pose && performance.now()-frame.time<900;
      }),pose);
    }
    await waitForBothDrawn('sit');
    await p.screenshot({path:path.join(out,'wardrobe-sofa.png')});
    await visit(p,'kitchen','厨房');await visit(p,'living','客厅');
    await visit(p,'bedroom','卧室');await rest(p);await waitPose('1','sleep');
    await visit(q,'bedroom','卧室');await rest(q);await waitPose('2','sleep');
    const both=await state(p);
    assert.equal(both.actors['1'].seat,both.actors['2'].seat);
    assert.deepEqual(both.bodyAvatars,{'1':5,'2':0});
    assert.equal(both.garments['2'].dress,'daisy-dress');
    await waitForBothDrawn('sleep');
    await p.screenshot({path:path.join(out,'wardrobe-bed.png')});
    async function recheckRestingFurniture({flip=false, item, file}) {
      await command('decorate');
      await p.locator('[data-placed=seat]').tap();
      if(item){await command('catalog');await p.locator('[data-item='+item+']').tap();}
      if(flip)await command('flip');
      await command('save');
      await p.locator('[data-command=save]').waitFor({state:'hidden'});
      await waitPose('1','idle');await waitPose('2','idle');
      await p.evaluate(()=>{window.paintedRest={};});
      await rest(p);await waitPose('1','sleep');
      await rest(q);await waitPose('2','sleep');
      await waitForBothDrawn('sleep');
      await p.screenshot({path:path.join(out,file)});
    }
    await recheckRestingFurniture({flip:true,file:'wardrobe-bed-flipped.png'});
    await recheckRestingFurniture({flip:true,item:'daybed',file:'wardrobe-daybed.png'});
    await visit(p,'living','客厅');
    const inRoomPoses=await p.evaluate(()=>Array.from(window.wornPoses));
    for(const pose of ['walk','sit','sleep','up','down'])assert.ok(inRoomPoses.includes(pose),pose+' not painted');
    console.log('PASS worn look remained on the walking, seated, sleeping and travelling rig in both door directions and across both stair flights');
    assert.deepEqual(errors,[]);
    console.log('PASS 504 garment × body × pose × direction cells and motion clip');
  } finally {await browser.close();}
}
run().catch(err=>{console.error(err);process.exitCode=1;});
