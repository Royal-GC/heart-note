'use strict';

// The server stores a stable grid destination and pose. These short, reversible
// movements are local to each viewer. They never cause additional writes.
window.HeartActions=(()=>{
  const pieces=window.HeartGeometry.pieces;
  const limit=x=>Math.max(0,Math.min(1,x));
  const smooth=x=>x*x*(3-2*x);
  const ramp=(a,b,x)=>smooth(limit((x-a)/(b-a)));
  const angle=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  const duration=pose=>pose==='sleep'?1050:640;
  function target(place,{key,id,x,y}){
    const spec=pieces[id];
    const action=place==='kitchen'&&spec.kitchenAction||spec.action;
    return {id:action,place,point:[x,y],slot:key,asset:id};
  }
  function offset(id,role){
    const slots=pieces[id].seats;
    return slots[slots.length===1?0:Number(role)-1];
  }
  function approach(piece,role){
    const {x,y,flip,id}=piece,spec=pieces[id];
    const nav=window.HeartFloor;
    // Start on the near side of the correct cushion. Retain the catalog
    // landing as a fallback for narrow gaps in old, hand-placed layouts.
    const lane=spec.seats.length>1?Math.max(-.44,Math.min(.44,offset(id,role)[0]*2.3)):0;
    const [dx,dy]=nav.approach(id,flip,piece.angle,lane*100);
    return [x+dx/100,y+dy/100];
  }
  function trail(path,place,at,face,reduced,prior,lastTrail,rate=1){
    const scene=window.HeartScenes;
    const leaving=!reduced && prior?.room===place && prior.seat && prior.contact>0
      ?{piece:prior.seat,contact:prior.contact,pose:prior.pose}:null;
    const start=at+(leaving?duration(leaving.pose)*.84*leaving.contact:0);
    let distance=0,previous;
    const corners=path.points.map(point=>{
      const p=scene.project(place,...point);
      const dx=previous?p[0]-previous[0]:0,dy=previous?(p[1]-previous[1])*2.1:0;
      distance+=Math.hypot(dx,dy);previous=p;
      return {point,distance,yaw:Math.atan2(dx,dy)};
    });
    const stride=scene.rooms[place].size*.345;
    const cruise=distance/stride*195/rate, ease=Math.min(146/rate,cruise*.45);
    // Replan from the foot that was actually bearing weight. An in-flight
    // destination change must not restart both feet at rest on every tap.
    const live=!reduced&&!leaving&&lastTrail?.place===place?sample(lastTrail,at):null;
    const same=live?.moving&&live.point.every((v,i)=>Math.abs(v-corners[0].point[i])<.034);
    const speed=same?live.speed:0,phase=same?live.phase:0;
    const rise=ease*(1-speed),loss=.5*rise*(1-speed);
    const end=start+(reduced?0:cruise+loss+.5*ease);
    return {corners,start,end,face,distance,stride,leaving,at,ease,place,cruise,speed,phase,rise,loss};
  }
  function sample(trail,now){
    const {corners,start,end,face,distance,stride,leaving,at,ease}=trail;
    if(now<start && leaving){
      return {point:corners[0].point,moving:false,face,
        exit:{...leaving,contact:leaving.contact*limit((start-now)/(start-at))}};
    }
    if(now>=end || !distance)return {point:corners[corners.length-1].point,moving:false,face};
    // Integrate linear acceleration, constant speed and braking. Both foot
    // cadence and the root follow this arc length, including diagonal turns.
    const elapsed=Math.max(0,now-start),remaining=end-now;
    const s=elapsed<trail.rise?elapsed*trail.speed+elapsed*elapsed/(2*ease):
      remaining<ease?trail.cruise-remaining*remaining/(2*ease):elapsed-trail.loss;
    const along=Math.min(distance,s*distance/trail.cruise);
    let i=1;
    while(i<corners.length-1 && corners[i].distance<=along)i++;
    const a=corners[i-1],b=corners[i],t=limit((along-a.distance)/Math.max(.00001,b.distance-a.distance));
    const point=a.point.map((v,j)=>v+(b.point[j]-v)*t);
    let yaw=b.yaw;
    if(i>1)yaw=angle(a.yaw,yaw,.5+.5*ramp(0,.42,t));
    if(i+1<corners.length)yaw=angle(yaw,corners[i+1].yaw,.5*ramp(.58,1,t));
    const speed=limit(Math.min(trail.speed+elapsed/ease,remaining/ease));
    return {point,face:Math.sin(yaw)<0?-1:1,moving:true,phase:trail.phase+along*Math.PI/stride,
      yaw,pace:smooth(speed),speed};
  }
  function contact(trail,pos,seat,now,quiet){
    if(!seat)return 0;
    if(quiet || !trail)return 1;
    if(pos.exit)return pos.exit.contact;
    // The seat must be acknowledged. A slow network must never skip the
    // entire descent, and another poll of the same pose must not replay it.
    if(trail.seatAt==null)trail.seatAt=Math.max(trail.end,now);
    return limit((now-trail.seatAt)/duration(pieces[seat.id].action));
  }
  function weights(t,sleep){
    // First sit on the edge, then recline. Reverse the same path to stand up.
    const sit=ramp(.08,sleep?.49:.86,t);
    const lie=sleep?ramp(.38,.98,t):0;
    return {sit:sit*(1-lie),lie,shift:ramp(.03,sleep?.84:.87,t),
      fold:Math.sin(sit*Math.PI),cover:ramp(sleep?.46:.26,sleep?.84:.71,t)};
  }
  function facing(){
    const last=new Map();
    return {
      clear:()=>last.clear(),
      turn(role,room,dest,now,quiet){
        const p=last.get(role);
        const dt=p?now-p.at:0;
        let yaw=dest;
        if(!quiet && p && p.room===room && dt<420){
          yaw=angle(p.yaw,dest,1-Math.exp(-Math.max(0,dt)/83));
          if(Math.abs(Math.sin((yaw-dest)*.5))<.006)yaw=dest;
        }
        last.set(role,{yaw,at:now,room});
        return {yaw,moving:yaw!==dest};
      }
    };
  }
  return {approach,offset,target,trail,sample,contact,weights,facing,angle,ramp};
})();
