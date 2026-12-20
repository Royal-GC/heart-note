'use strict';

// A shared clock and the last invitation are enough for both screens to
// reconstruct the little explorer's walk. Idle time never writes to the API.
window.HeartPetLife=(()=>{
  const floor=window.HeartFloor,actions=window.HeartActions,scene=window.HeartScenes;
  const rooms=['balcony','kitchen','living','bedroom','terrace'];
  const doors=window.HeartGeometry.doors;
  // A longer slot leaves time for the slow route to finish before the next
  // activity. A joining client can start at the previous scheduled stop.
  const cycle=360000,slots=[0,27000,51500,76000,90000,114500,139000,163500,188000,202000,226500,251000,265000,290000];
  const route=[2,1,0,0,1,2,3,4,4,3,2,2,3];
  const activities={
    living:['groom','play','stretch','watch'],kitchen:['sniff','groom','watch'],
    balcony:['bird','play','sniff'],bedroom:['groom','stretch','watch'],terrace:['bird','sniff','watch']
  };
  const pick=n=>{const t=Math.sin(n*17.393)*13424.247;return t-Math.floor(t);};
  const door=(from,to)=>doors[from][to].map(v=>v/100);
  const last=trail=>trail.corners[trail.corners.length-1].point;
  function create({pieces,clock,reduced,findBed}){
    let state,run,stamp='',version='',nextChange=0;
    const things=room=>pieces(room,state,false);
    function nest(preferred,slot){
      for(const room of new Set([preferred,'bedroom','living'])){
        if(!room)continue;
        const bed=(room===preferred&&slot&&findBed(room,slot))||findBed(room);
        if(bed)return {room,bed};
      }
      return null;
    }
    function pickGoal(now){
      const pet=state.kitten||{},step=state.petWalk;
      const invited=pet.at||0;
      const until=invited+(pet.trick==='nap'?66000:24000);
      const manual=invited&&now>=invited&&now<until;
      // A slower evening wind-down. Use the home's Beijing clock even when
      // two owners have their phones set to different time zones.
      const n=Math.floor(now/cycle),zero=n*cycle,hour=(Math.floor(zero/3600000)+8)%24;
      const asleep=hour>=22||hour<7?11:13;
      let i=0;
      while(i<asleep&&zero+slots[i+1]<=now)i++;
      const seed=n*41+i*3;
      let at=zero+slots[i],limit=i===asleep?zero+cycle:zero+slots[i+1];
      let kind,place,bed,point,who;
      const buddy=step&&step.at>=until&&step.at+440<step.until&&state.positions[step.by];
      if(manual){
        place=pet.place;kind=pet.trick;at=invited;limit=until;
        point=pet.target?.map(floor.center);
      }else{
        if(until<=now)at=Math.max(at,until);
        if(buddy&&step.until<=now)at=Math.max(at,step.until);
        if(buddy&&now<step.at+440)limit=Math.min(limit,step.at+440);
        if(i===asleep)kind='nap';
        else if(buddy&&now>=step.at+440&&now<step.until){
          who=step.by;at=step.at+440;limit=Math.min(step.until,zero+slots[asleep]);
          place=buddy;kind='follow';
          const resident=state.actors?.[who];
          point=resident?[floor.center(resident.x),floor.center(resident.y)]:[2.9,3.1];
        }else{
          const index=n%2?route[i]:4-route[i];
          place=rooms[index];
          const options=activities[place];
          kind=i===0?'stretch':options[Math.floor(pick(seed)*options.length)];
        }
      }
      if(kind==='nap'){
        const home=nest(place,manual?pet.slot:null);
        place=home?.room||place||'living';bed=home?.bed;
        point=bed?actions.approach(bed,'1'):[1.15,2.92];
      }else if(point){
        point=[point[0]+(point[0]>2?-.58:.58),Math.min(3.82,point[1]+.32)];
      }else if(manual){
        const home=findBed(place,pet.slot);
        point=home?actions.approach(home,'1'):[1.7,2.72];
      }else{
        const y=kind==='bird'?.86:kind==='sniff'?1.46:2.2+pick(seed+2)*1.33;
        point=[.62+pick(seed+1)*2.76,y];
      }
      const target=floor.landing(point,things(place));
      const key=[place,kind,who,at,bed?.key,...target,manual?pet.serial:0,version].join('/');
      return {place,kind,who,at,limit,bed:!!bed,slot:bed?.key,target,key,manual};
    }
    function journey(from,goal){
      const quiet=reduced.matches,legs=[];
      let room=from.place,point=from.point,at=goal.at;
      const fromBed=from.bed&&(!goal.bed||goal.place!==room||from.slot!==goal.slot);
      if(fromBed&&!quiet)at+=385;
      // Slow down the shared walk clock, not the stride length. The paws and
      // the body still travel together. Keep recalls and chasing a toy brisk.
      const rate=goal.kind==='follow'?1.08:goal.manual?1:.62;
      const walk=(a,b,start,loc,pace=rate)=>actions.trail(floor.route(a,b,things(loc)),loc,start,1,quiet,null,null,pace);
      function move(to){
        const trail=walk(point,to,at,room);
        legs.push({place:room,trail,start:at,end:trail.end});
        at=trail.end;point=last(trail);
        return trail;
      }
      // Turn around after landing, never in midair or halfway through a wall.
      if(from.gate&&!quiet){
        // A call can arrive halfway down the stairs. Keep the exact current
        // progress and change only the time needed for the remaining steps.
        const gate=from.gate,elapsed=at-gate.start,ratio=gate.rate/rate;
        const leg=ratio===1?gate:{...gate,start:at-elapsed*ratio,end:at+(gate.end-at)*ratio,rate};
        legs.push(leg);room=leg.to;point=leg.land;at=leg.end;
      }
      let index=rooms.indexOf(room);
      const stop=rooms.indexOf(goal.place);
      while(index!==stop){
        index+=Math.sign(stop-index);
        const to=rooms[index],entry=floor.landing(door(to,room),things(to));
        move(floor.landing(door(room,to),things(room)));
        const course=scene.course(room,to,point,entry);
        const end=at+(quiet?0:(course.stairs?3150:Math.max(1640,course.length*6.45))/rate);
        legs.push({course,from:room,to,land:entry,stand:point,start:at,end,rate});
        at=end;room=to;point=entry;
      }
      const arrival=move(goal.target);
      const start=arrival.end+(goal.bed&&!quiet?470:0);
      let outward,back;
      if(goal.kind==='play'){
        const [x,y]=point;
        const away=floor.landing([x+(x>2?-1.08:1.08),y+(y>2?-.54:.54)],things(room));
        outward=walk(point,away,start+480,room,1);
        back=walk(last(outward),point,outward.end+570,room,1);
      }
      return {...goal,arrival,start,outward,back,legs,fromBed,oldSlot:from.slot,oldRoom:from.place};
    }
    function locate(now=clock()){
      if(!run)return null;
      const leg=run.legs.find(s=>s.end>now);
      if(leg?.course){
        const progress=Math.min(1,Math.max(0,(now-leg.start)/(leg.end-leg.start)));
        const cross=leg.course.sample(progress);
        return {place:progress<.5?leg.from:leg.to,gate:leg,cross:{...cross,progress,pet:true,from:leg.from,to:leg.to}};
      }
      const {outward,back,arrival}=run;
      const trail=leg?.trail||(back&&now>=back.start?back:outward&&now>=outward.start?outward:arrival);
      const pos=actions.sample(trail,now);
      return {place:trail.place,point:pos.point,pos,bed:run.bed&&now>=run.start,slot:run.slot};
    }
    function advance(now=clock()){
      if(!state)return null;
      if(run&&now<nextChange&&now>=run.at-1000)return run;
      const goal=pickGoal(now);
      nextChange=goal.limit;
      if(run?.key!==goal.key){
        let origin;
        if(run&&goal.at>=run.at&&goal.at-run.limit<2100)origin=locate(goal.at);
        if(!origin){
          const prev=pickGoal(goal.at-1);
          origin={place:prev.place,point:prev.target,slot:prev.slot,bed:prev.bed};
        }
        run=journey(origin,goal);
      }
      return run;
    }
    function sync(model){
      state=model;
      version=rooms.map(r=>model.layoutVersions?.[r]||0).join('.')+Number(reduced.matches);
      const id=[version,model.kitten?.serial,model.petWalk?.at,model.petWalk?.by].join('/');
      if(stamp!==id){
        const step=model.petWalk;
        // Keep taking the previous steps while the next footsteps are
        // still in the reaction delay. Rapid replans must not teleport
        // a following kitten back to its scheduled activity.
        const wait=run?.kind==='follow'&&step?.by===run.who&&
          run.at<step.at+440&&step.at+440<run.limit&&clock()<step.at+440;
        stamp=id;nextChange=wait?step.at+440:0;
      }
      return advance();
    }
    return {sync,advance,locate,nest,clear(){stamp='';run=state=null;nextChange=0;}};
  }
  return {create};
})();
