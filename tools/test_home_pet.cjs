'use strict';
const assert=require('node:assert/strict');
global.window=global;
global.DOMMatrix=class {};
global.Path2D=class { rect(){} addPath(){} };
for(const name of ['geometry','path','actions','scenes','pet-life'])require('../server/web/home-'+name+'.js');
const base=Date.UTC(2026,11,20,3,0),cycle=360000;
let now=base;
const state={positions:{1:'living',2:'bedroom'},actors:{1:{x:12,y:13},2:{x:3,y:9}},layoutVersions:{living:2}};
const piece=(id,key,x,y)=>({id,key,x,y,angle:0,flip:false,radius:HeartFloor.footprint(id)});
const furniture={bedroom:[piece('catbed','accent',1.5,2.25)],living:[piece('coffee','table',2,2.16)],
  kitchen:[piece('dining','table',1.9,1.4)]};
const pieces=place=>furniture[place]||[];
const findBed=(p,key)=>pieces(p).find(v=>v.id==='catbed'&&(!key||v.key===key));
const create=(quiet=false)=>HeartPetLife.create({pieces,findBed,clock:()=>now,reduced:{matches:quiet}});
const pos=loc=>loc.cross?[loc.cross.x,loc.cross.y]:HeartScenes.project(loc.place,...loc.point);
const a=create(),b=create();
const rooms=new Set(),behaviors=new Set(),gates=new Set();
let prev,peakWalk=0;
for(now=base;now<base+cycle*3;now+=80){
  const goal=a.sync(state),loc=a.locate(),p=pos(loc);
  if(now%800===0)b.sync(state);
  const fresh=create();fresh.sync(state);
  assert.ok(p.every(Number.isFinite));
  if(prev)assert.ok(Math.hypot(p[0]-prev[0],p[1]-prev[1])<29,'jump '+(now-base)+' '+prev+' => '+p);
  assert.deepEqual(pos(fresh.locate()),p,'cold join vs walking client at '+(now-base));
  for(const leg of goal.legs){
    if(leg.trail?.cruise)peakWalk=Math.max(peakWalk,leg.trail.distance/leg.trail.cruise*1000);
    if(leg.course?.stairs)assert.ok(leg.end-leg.start>4900);
  }
  if(loc.cross){
    gates.add(loc.cross.gate);assert.ok(loc.cross.open>=0&&loc.cross.open<=1);
  }else{
    rooms.add(loc.place);
    for(const item of pieces(loc.place)){
      assert.ok(loc.point.some((v,i)=>Math.abs(v-[item.x,item.y][i])>=item.radius[i]-.023),'walked into '+item.id);
    }
  }
  if(now>=goal.start){
    behaviors.add(goal.kind);
    if(goal.kind==='nap')assert.ok(loc.bed&&loc.place==='bedroom');
  }
  prev=p;
}
assert.ok(peakWalk>100&&peakWalk<115,'idle patrol speed '+peakWalk);
assert.equal(rooms.size,5);assert.equal(gates.size,4);
for(const name of ['nap','bird','groom','stretch','sniff','play'])assert.ok(behaviors.has(name),name);
console.log('PASS continuous 18 min walk, late join, furniture, all 4 passages, 5 rooms and',behaviors.size,'behaviors');
now=base+4500;
const cat=create();
cat.sync(state);
state.petWalk={by:'1',at:now,until:now+14000};
cat.sync(state);now+=510;
assert.equal(cat.advance().kind,'follow');
const beforeTurn=pos(cat.locate());
state.positions[1]='kitchen';state.petWalk.at=now;
assert.equal(cat.sync(state).kind,'follow');assert.deepEqual(pos(cat.locate()),beforeTurn);
now+=540;
assert.equal(cat.advance().place,'kitchen');
now+=6500;assert.equal(cat.locate().place,'kitchen');
state.kitten={place:'kitchen',by:'1',trick:'nap',at:now,serial:1};
assert.ok(cat.sync(state).bed);
state.petWalk={by:'2',at:now+1000,until:now+15000};
now+=13000;assert.equal(cat.sync(state).kind,'nap');assert.ok(cat.locate().bed);
now+=56500;assert.notEqual(cat.advance().kind,'nap');
state.kitten={place:'terrace',by:'2',trick:'wave',target:[4,11],at:now,serial:2};
cat.sync(state);
now+=1100;
state.kitten={...state.kitten,trick:'come',place:'balcony',serial:3,at:now};
const before=pos(cat.locate());cat.sync(state);assert.deepEqual(pos(cat.locate()),before);
const quiet=create(true);quiet.sync(state);assert.equal(quiet.locate().place,'balcony');
now+=22500;cat.advance();assert.equal(cat.locate().place,'balcony');
console.log('PASS short follow, sleep in a different room, wake, interrupted invite and reduced motion');
