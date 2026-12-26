'use strict';

// Run with node tools/check_home_manor.cjs. No existing pair, server or album is used.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');

const root = path.resolve(__dirname, '..');
const out = process.argv[2]||path.join(root, 'output/playwright/manor');
const errors = [];
const csp = require('node:fs').readFileSync(path.join(root,'ops/nginx-heart-note.conf'),'utf8')
    .match(/Content-Security-Policy "([^"]+)"/)[1];
const tap = (p, command) => p.locator('[data-command="'+command+'"]:visible').first().tap();
const shot = (p, file) => p.screenshot({path:path.join(out, file+'.png')});
const api = (p, endpoint) => p.evaluate(async endpoint => {
  const headers = {Authorization:'Bearer '+localStorage.getItem('heart-note-session')};
  const r = await fetch('/heart-note/api/'+endpoint,{headers,cache:'no-store'});
  if (!r.ok) throw Error(endpoint+' HTTP '+r.status);
  return r.json();
}, endpoint);
const home = p => api(p,'home?scene=2');

// End the Python server via stdin so its temporary SQLite directory is cleaned on Windows too.
function launchServer() {
  const bootstrap = [
    'import sys,runpy,threading,_thread',
    'def stop():',
    '    sys.stdin.buffer.read()',
    '    _thread.interrupt_main()',
    'threading.Thread(target=stop,daemon=True).start()',
    "sys.argv=['tools/play_home.py','--local-album','--port','0']",
    "runpy.run_path('tools/play_home.py',run_name='__main__')"
  ].join('\n');
  return spawn(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),
    ['-B','-X','utf8','-c',bootstrap],{cwd:root,windowsHide:true,stdio:['pipe','pipe','inherit']});
}

async function phone(browser, base, width, height) {
  const context = await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,
    deviceScaleFactor:2,serviceWorkers:'block'});
  await context.route('**/*',async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin!==base.origin) {
      errors.push('Unexpected request to '+url.origin);
      return route.abort('blockedbyclient');
    }
    if(req.resourceType()==='document') {
      const response=await route.fetch();
      return route.fulfill({response,headers:{...response.headers(),'content-security-policy':csp}});
    }
    if(/home-(leaves|garden-view|living-view|people|head-layers|figures|tailoring|wearables|seated|plate-)/.test(url.pathname))
      errors.push('Legacy asset '+url.pathname);
    return route.continue();
  });
  await context.routeWebSocket('**/*',ws=>{errors.push('Unexpected WebSocket');ws.close();});
  const page = await context.newPage();
  page.setDefaultTimeout(38000);
  page.on('pageerror',e=>errors.push(e.message));
  await watch(page);
  await page.goto(base.href);
  return page;
}

async function watch(page) {
  await page.clock.setFixedTime(new Date('2026-12-16T10:15:00'));
  await page.addInitScript(() => {
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.checks={frames:0,gaps:[],poses:[],last:{},matrix:[],waypoints:[]};
    CanvasRenderingContext2D.prototype.drawImage=function(im,...args){
      if(im.src?.endsWith('home-manor.webp') && this.canvas.matches('.house-stage canvas') &&
         args.length===4 && args[0]===0 && args[1]===HeartScenes.top && args[2]===HeartScenes.width) {
        const m=this.getTransform(),c=this.canvas,r=c.getBoundingClientRect();
        checks.matrix=[m.a*r.width/c.width,m.e*r.width/c.width,m.f*r.height/c.height];
        checks.frames++;
        // A single, proportionally drawn painting must cover every pixel
        // of the viewport, even between a doorway and the next room.
        const {top,bottom,width}=HeartScenes;
        if(args[3]!==bottom-top||top!==0||bottom!==1619||width!==971||
           m.e>0||m.f+top*m.d>0||m.e+m.a*width<c.width||m.f+bottom*m.d<c.height){
          checks.gaps.push([m.e,m.f,m.a,m.d,c.width,c.height]);
        }
      }
      return draw.call(this,im,...args);
    };
    window.addEventListener('securitypolicyviolation',ev=>checks.gaps.push(ev.blockedURI+' '+ev.violatedDirective));
  });
}
const sleep=(page,t=780)=>page.waitForTimeout(t);
async function checkEdges(p,tag,save=false){
  await sleep(p,160);
  const info=await p.locator('.house-stage canvas').evaluate(c=>{
    const {width:w,height:h}=c,b=c.getBoundingClientRect(),view=c.closest('.little-house').getBoundingClientRect();
    const edge=c.getContext('2d'),reader=(x,y,a,b)=>{
      const bytes=edge.getImageData(x,y,a,b).data;
      for(let i=3;i<bytes.length;i+=4)if(bytes[i]!==255)return false;
      return true;
    };
    const drawer=document.querySelector('.house-drawer');
    const dock=c.closest('.is-decorating')&&drawer.getBoundingClientRect();
    const wide=!!c.closest('.is-wide');
    const covered=wide?b.top>0&&b.bottom<innerHeight:dock?dock.left<.1&&dock.right>=innerWidth-.1&&dock.top+17<b.bottom&&dock.bottom>=view.bottom-.2:b.bottom>=view.bottom-.2;
    return {edges:[reader(0,0,w,1),reader(0,h-1,w,1),reader(0,0,1,h),reader(w-1,0,1,h)],covered,
      width:b.width,viewport:innerWidth,top:wide?0:b.top,gaps:checks.gaps.slice(-5),frames:checks.frames,scale:checks.matrix[0]};
  });
  assert.ok(info.frames>0 && info.edges.every(Boolean)&&info.top<=.25 && info.width>=info.viewport-.3 && info.covered,
            tag+': '+JSON.stringify(info));
  assert.deepEqual(info.gaps,[],tag);
  if(tag.startsWith('01-')||tag==='16-return'||tag.startsWith('03-')||tag==='02-wide'){
    const [s,x,y]=await p.evaluate(()=>checks.matrix);
    const [h,w]=await p.locator('.house-stage canvas').evaluate(c=>[c.clientHeight,c.clientWidth]);
    assert.ok(y+360*s>=0&&y+1160*s<=h,tag+' roof or floor cropped');
    if(tag==='02-wide'||tag.startsWith('03-'))assert.ok(x>=-3&&x+971*s<=w+3,tag+' sides cropped');
  }
  if(save)await shot(p,tag);
  return info;
}
async function run(a,b) {
  await a.locator('#create').tap();
  await a.waitForFunction(()=>document.querySelector('#invite-code').textContent.trim().length>=4);
  await b.locator('#invite-input').fill(await a.locator('#invite-code').innerText());
  await b.locator('#join').tap();
  await a.locator('[data-tab=home]').tap();
  await a.locator('.house-opening').waitFor({state:'hidden'});
  await a.locator('.little-house.is-room [data-room=living][aria-pressed=true]').waitFor();
  await sleep(a);
  const stats=await a.evaluate(()=>{
    const paint=HomeResidents.paint;
    HomeResidents.paint=function(c,slot,x,y,height,opts){
      const drawn=paint.call(this,c,slot,x,y,height,opts);
      if(drawn&&c.canvas.matches('.house-stage canvas')){
        const m=c.getTransform(),r=c.canvas.getBoundingClientRect();
        const X=(m.e+m.a*x)*r.width/c.canvas.width,Y=(m.f+m.d*y)*r.height/c.canvas.height;
        const state={slot,x:X,y:Y,top:Y-height*m.d*r.height/c.canvas.height,pose:opts.pose,yaw:opts.yaw};
        checks.last[slot]=state;
        if(!checks.poses.includes(opts.pose))checks.poses.push(opts.pose);
        if(opts.pose==='up'||opts.pose==='down')checks.waypoints.push(state);
      }
      return drawn;
    };
    return HomeResidents.stats();
  });
  console.log('Initial models',JSON.stringify(stats));
  assert.ok(stats.filter(p=>p.ready&&p.rig&&p.meshes>2).length===2);
  const roomScale=await checkEdges(a,'00-room',true);
  await tap(a,'overview');await sleep(a);
  const bothFloors=await checkEdges(a,'01-entry',true);
  assert.ok(roomScale.scale>bothFloors.scale*1.85,JSON.stringify({roomScale,bothFloors}));
  for(const [width,height] of [[320,568],[375,812],[430,932],[390,844]]){
    await a.setViewportSize({width,height});await sleep(a,280);
    await checkEdges(a,'01-'+width+'x'+height,true);
  }
  const start=await home(a);
  const touch=await a.context().newCDPSession(a);
  async function pinch(start,end){
    const points=d=>[{x:193-d,y:338,id:0},{x:193+d,y:386,id:1}];
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(start)});
    for(let t=1;t<=5;t++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(start+(end-start)*t/5)});
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    return checkEdges(a,'pinch-'+start);
  }
  const larger=await pinch(32,164),smaller=await pinch(164,30);
  assert.ok(larger.scale>smaller.scale,JSON.stringify([larger.scale,smaller.scale]));
  await touch.detach();
  const connected=await a.evaluate(()=>{
    const {project,unproject,course,onStairs,stairs}=HeartScenes,doors=HeartGeometry.doors;
    let edges=0;
    const blocked=[{id:'armchair',x:2.85,y:3.35,radius:HeartFloor.footprint('armchair')}];
    const entry=HeartFloor.landing([2.875,3.375],blocked);
    if(entry[0]===2.875 && entry[1]===3.375)throw Error('Blocked spawn');
    for(const coord of Object.values(doors.living)){
      const gate=coord.map(n=>n/100);
      if(!HeartFloor.route(entry,gate,blocked,{point:gate,reach:.62}).reached)throw Error('No exit after old layout');
    }
    for(const [place,targets] of Object.entries(doors))for(const [target,xy] of Object.entries(targets)){
      const first=xy.map(a=>a/100),last=doors[target][place].map(a=>a/100);
      const a=course(place,target,first,last),b=course(target,place,last,first);
      if(JSON.stringify(a.nodes)!==JSON.stringify(b.nodes.slice().reverse()))throw Error('Asymmetric '+place);
      for (const x of [.14,1.47,3.7])for(const y of [.2,1.8,3.7]){
        const [u,v]=unproject(place,...project(place,x,y));
        if(Math.hypot(x-u,y-v)>.0001)throw Error('Projection '+place);
      }
      if(a.stairs&&!stairs.every(p=>onStairs(...p)))throw Error('Stair hit area');
      edges++;
    }
    return edges;
  });
  assert.equal(connected,8);
  console.log('PASS two-finger zoom, projection, all reciprocal door paths and all individual treads');
  await tap(a,'scale-house');await sleep(a);
  await checkEdges(a,'02-wide',true);
  for (const [width,height] of [[320,568],[375,812],[430,932],[390,844]]) {
    await a.setViewportSize({width,height});
    await sleep(a,300);
    const tag=width+'x'+height;
    const result=await checkEdges(a,'03-'+tag,true);
    const c=a.locator('.house-stage canvas');
    const r=await c.boundingBox(),mx=r.width*.48,my=r.height*.45;
    await a.mouse.move(mx,my);
    await a.mouse.wheel(0,-1500);
    await sleep(a,140);
    const next=await checkEdges(a,'magnified-'+tag);
    assert.ok(next.scale>result.scale*1.1,tag);
    for(const [dx,dy] of [[2,2],[-4,-4],[4,-4],[-4,4]]){
      await a.mouse.move(mx,my);await a.mouse.down();
      await a.mouse.move(mx+dx*r.width,my+dy*r.height,{steps:3});await a.mouse.up();
      await checkEdges(a,'bounds-'+tag);
    }
    await a.mouse.move(mx,my);await a.mouse.wheel(0,2300);
    await checkEdges(a,'restored-'+tag);
    console.log('PASS',tag,'zoom + full-bleed painting + extreme drags + corners');
  }
  assert.deepEqual((await home(a)).positions,start.positions);
  await tap(a,'self');await sleep(a);
  await checkEdges(a,'04-inside',true);
  const visit=async (name,tag,capture)=>{
    const pre=(await home(a)).positions['1'];
    await a.locator('[data-room='+name+']').tap();
    if(capture){
      await a.waitForFunction(pose=>checks.last['1']?.pose===pose,capture,{polling:60,timeout:12000});
      await sleep(a,720);await shot(a,tag+'-stairs');
    }
    await a.locator('.little-house:not(.is-travelling) [data-room='+name+'][aria-pressed="true"]').waitFor({timeout:24000});
    await sleep(a,900);
    assert.equal((await home(a)).positions['1'],name);
    const point=await a.evaluate(()=>checks.last['1']);
    console.log('PASS',pre,'→',name,JSON.stringify(point));
    await checkEdges(a,tag+'-'+name,true);
    assert.ok(point.x>16&&point.x<375&&point.top>22&&point.y<733,JSON.stringify(point));
    assert.ok(point.y-point.top>=95,'room too small '+JSON.stringify(point));
  };
  for(const [room,tag] of [['kitchen','05'],['balcony','06'],['kitchen','07'],['living','08']])await visit(room,tag);
  await visit('bedroom','09','up');
  await tap(a,'rest');await sleep(a,3100);await checkEdges(a,'10-rest',true);
  await visit('terrace','11');
  await tap(a,'rest');await sleep(a,2000);await checkEdges(a,'12-sit',true);
  await visit('bedroom','13');
  await visit('living','14','down');
  await tap(a,'decorate');await sleep(a);
  await checkEdges(a,'15-decorate',true);
  await tap(a,'close');await sleep(a);
  await tap(a,'overview');await sleep(a);
  await checkEdges(a,'16-return',true);
  const summary=await a.evaluate(()=>checks);
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify(summary,null,2));
  assert.deepEqual(summary.gaps,[]);
  for(const pose of ['idle','walk','sit','sleep','up','down'])assert.ok(summary.poses.includes(pose),pose);
  console.log('PASS',summary.frames,'scene renders with no uncovered edge',summary.poses);
  assert.deepEqual(errors,[]);
}

async function main() {
  await fs.mkdir(out,{recursive:true});
  const server = launchServer();
  let browser,a,b;
  try {
    const reader = createInterface({input:server.stdout});
    const [line] = await Promise.race([once(reader,'line'),once(server,'exit').then(([code])=>{
      throw Error('Temporary server exited with '+code);
    })]);
    assert.match(line,/^http:\/\/127\.0\.0\.1:\d+\/heart-note\/$/);
    const base = new URL(line);
    browser = await chromium.launch({channel:'chromium',headless:true});
    [a,b] = await Promise.all([phone(browser,base,390,844),phone(browser,base,320,568)]);
    await run(a,b);
  } catch (e) {
    if (a) await shot(a,'failed-a').catch(()=>{});
    if (b) await shot(b,'failed-b').catch(()=>{});
    if (errors.length) console.error(errors);
    throw e;
  } finally {
    await browser?.close();
    if (server.exitCode===null) {
      const ended = once(server,'exit');
      server.stdin.end();
      await Promise.race([ended,new Promise(resolve=>setTimeout(resolve,4000).unref())]);
      if (server.exitCode===null) server.kill();
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
