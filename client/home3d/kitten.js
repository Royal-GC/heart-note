import * as T from 'three';

const pi=Math.PI,tau=2*pi,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const ease=t=>(t=clamp(t,0,1),t*t*(3-2*t));
const point=node=>node.getWorldPosition(new T.Vector3());
const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);


// The two eye sockets follow the tilt of the original skull. Compress the
// eyelid region along its own vertical, leaving the cheeks and nose fixed.
function eyelids(model){
  let face;
  const across=new T.Vector3(.1,.031,.168).normalize();
  const up=new T.Vector3(-.08,1,-.13).normalize();
  const normal=new T.Vector3().crossVectors(up,across).normalize();
  up.crossVectors(across,normal).normalize();
  const eyes=[new T.Vector3(.447,.626,.081),new T.Vector3(.344,.595,-.093)];
  const v=new T.Vector3(),delta=new T.Vector3();
  model.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const geo=m.geometry,src=geo.attributes.position,arr=new Float32Array(src.count*3);
    for(let i=0;i<src.count;i++){
      v.fromBufferAttribute(src,i);
      for(const eye of eyes){
        delta.subVectors(v,eye);
        const d=delta.dot(normal);
        const x=delta.dot(across),y=delta.dot(up);
        const dist=eye===eyes[0]?x:-x;
        // Each thin eyelash ribbon starts inside the skull in the bind pose.
        if(Math.abs(d+.132)<.000045&&Math.abs(x)<.054&&Math.abs(y)<.012){
          v.addScaledVector(normal,.028-.48*dist-2.96*x*x-d);
          break;
        }
        if(d<-.094||d>.049)continue;
        const w=ease((.088-Math.abs(x))/.03)*ease((.095-Math.abs(y))/.05)*ease((d+.094)/.045);
        if(w>0){
          const line=-.003+3.9*x*x;
          const depth=.024-.48*dist-2.96*x*x;
          v.addScaledVector(up,w*(line-.98*y)).addScaledVector(normal,w*(depth-d-.022*y));
        }
      }
      v.toArray(arr,3*i);
    }
    const closed=new T.BufferAttribute(arr,3);
    geo.morphAttributes.position=[closed];
    if(geo.index){
      const surface=new T.BufferGeometry();
      surface.setIndex(geo.index);surface.setAttribute('position',closed);surface.computeVertexNormals();
      const adjusted=surface.getAttribute('normal'),old=geo.getAttribute('normal');
      for(let i=0;i<old.count;i++){
        if(Math.abs(src.getY(i)-closed.getY(i))<.000001&&Math.abs(src.getX(i)-closed.getX(i))<.000001)
          adjusted.setXYZ(i,old.getX(i),old.getY(i),old.getZ(i));
      }
      geo.morphAttributes.normal=[adjusted];
    }
    m.updateMorphTargets();face=m;
  });
  return value=>{if(face)face.morphTargetInfluences[0]=value;};
}

// The shoulders and hips of the bell kitten lie on a diagonal. Solve each
// chain in that sagittal plane, independently of the head's natural turn.
const heading=.39;
const axis=new T.Vector3(0,1,0);
const flat=p=>p.clone().applyAxisAngle(axis,heading);
const orient=new T.Quaternion().setFromAxisAngle(axis,-heading);
const unorient=orient.clone().invert();
export function bindKitten(model){
  const bones={},rest=new Map(),blink=eyelids(model);
  model.updateMatrixWorld(true);
  model.traverse(n=>{
    if(!n.isBone)return;
    bones[n.name]=n;
    rest.set(n,{p:point(n),q:n.getWorldQuaternion(new T.Quaternion()),r:n.quaternion.clone()});
  });
  const hip=bones.Spine_0,base=hip.position.clone();
  const rotate=(n,pitch=0,yaw=0,roll=0)=>{
    const inv=n.parent.getWorldQuaternion(new T.Quaternion()).invert();
    const q=new T.Quaternion().setFromEuler(new T.Euler(roll,yaw,pitch,'YZX'));
    n.quaternion.copy(inv.multiply(orient).multiply(q).multiply(unorient).multiply(rest.get(n).q));
  };
  const legs=[];
  for(const front of [true,false])for(const left of [true,false]){
    const limb=i=>bones[(front?0:1)+'_'+(left?'Left':'Right')+'_Limb_'+i];
    const [a,b,c,d]=[0,1,2,3].map(limb);
    const [A,B,C,D]=[a,b,c,d].map(n=>flat(rest.get(n).p));
    legs.push({front,left,a,b,c,d,C,D,ab:length(A,B),bc:length(B,C),
      a0:angle(A,B),b0:angle(B,C),c0:angle(C,D),cd:length(C,D)});
  }
  function place(leg,x,y,bend,paw){
    const {front,a,b,c,d,ab,bc,a0,b0,c0,cd}=leg;
    const A=flat(point(a)),cx=x-Math.cos(c0+bend)*cd,cy=y-Math.sin(c0+bend)*cd;
    const r=clamp(Math.hypot(cx-A.x,cy-A.y),Math.abs(ab-bc)+.001,ab+bc-.00001);
    const dir=Math.atan2(cy-A.y,cx-A.x),sign=front?-1:1;
    const ang=dir+sign*Math.acos(clamp((ab*ab+r*r-bc*bc)/(2*ab*r),-1,1));
    const end=dir-sign*Math.acos(clamp((bc*bc+r*r-ab*ab)/(2*bc*r),-1,1));
    rotate(a,ang-a0);rotate(b,end-b0);rotate(c,bend);rotate(d,paw);
  }
  return function pose({time=0,stride=0,walk=0,pat=0,wave=0,feed=0,nap=0,stretch=0,play=0,look=0,groom=0,lick=0,perk=0}={}){
    for(const [bone,state] of rest)bone.quaternion.copy(state.r);
    hip.position.copy(base);
    const tick=time%4.08;
    blink(Math.max(nap,pat,.83*lick,Math.max(0,1-Math.abs(tick-3.7)/.15)));
    const breath=.0042*Math.sin(time*3.5),sway=Math.sin(stride*tau)*walk;
    const lean=play*.119+feed*.21+stretch*.46+groom*.078;
    const drop=nap*.206+wave*.089+.013*walk+.013*play+groom*.068;
    const shift=new T.Vector3(-wave*.04-.034*stretch,breath-drop-Math.cos(2*stride*tau)*.005*walk,-.012*sway);
    hip.position.copy(hip.parent.worldToLocal(rest.get(hip).p.clone().add(shift.applyAxisAngle(axis,-heading))));
    const arch=-lean+wave*.188-nap*.033;
    rotate(hip,arch*.68,.048*sway);
    rotate(bones.Spine_1,arch,.032*sway);
    rotate(bones.Spine_2,arch*1.18,.014*sway);
    const tilt=pat*(.31+.053*Math.sin(time*5))+.075*wave-.26*feed-.25*nap-.15*stretch-.196*play
      +.27*perk-.218*groom-.142*lick;
    const glance=.075*Math.sin(time*1.42)+.36*look+.12*pat*Math.sin(time*4.1)-.25*nap-.34*walk+.18*groom;
    rotate(bones.Head_0,arch*1.15+.14*tilt,-.015*sway);
    rotate(bones.Head_1,tilt+arch*.25+.032*Math.sin(time*3.1),glance,.13*pat+.18*wave-.21*nap-.22*groom);
    for(const [n,sign] of [[bones.Head_2,-1],[bones.bone_8,1]]){
      const flick=Math.max(0,Math.sin(time*2.7+sign))**18;
      n.rotateX(sign*(.13*flick+.115*pat-.096*perk));
    }
    // The upright plume follows a travelling wave, settling behind the paws.
    const wag=.17+.105*pat+.14*play+.04*walk+.10*perk;
    rotate(bones.bone_26,nap*.084-.067*wave,.10*sway,nap*.43);
    const tail=[bones.Tail_0,bones.Tail_1,bones.Tail_2,bones.Tail_3];
    tail.forEach((n,i)=>{
      const a=time*2.86-i*.55;
      rotate(n,(.055+.031*i)*Math.sin(a*.78)*(1-nap)+nap*(.5-.38*i),
        -.085*i*nap+.06*sway,nap*(1.09+i*.28)+wag*(.72+i*.42)*Math.sin(a)*(1-nap*.91));
    });
    bones.Pendant.rotateX(.14*sway+.096*play*Math.sin(time*10)+.032*Math.sin(time*3.1));
    bones.Pendant.rotateZ(.084*wave+.08*walk*Math.sin(stride*tau*2));
    for(const leg of legs){
      const {front,left,D}=leg;
      // Four-beat walking gait. During stance the paw travels backwards at
      // ground speed. Leave the ground on the way forwards, then flatten it.
      const f=((stride+(front?.16:0)+(left?.5:0))%1+1)%1;
      const air=clamp((f-.62)/.38,0,1),lift=Math.sin(air*pi)*walk;
      const swing=(f<.62?.5-f/.62:ease(air)-.5)*.19*walk;
      let x=D.x+swing,y=D.y+.061*lift,bend=0,paw=-.34*lift;
      if(front){
        const reach=left?0:wave+.84*groom+.13*lick;
        x+=.126*nap+.165*stretch+.057*play+.145*reach-.028*wave;
        y+=.249*reach+.04*play*(left?0:1);
        bend=.1*lift+.68*nap+.45*stretch+1.10*reach;
        paw+=1.23*reach;
      }else{
        x+=.103*nap+.024*(wave+groom)-.029*stretch-.012*play;
        bend=.96*nap+.35*(wave+groom)+.31*lift+.11*play;
      }
      place(leg,x,y,bend,paw);
    }
    model.updateMatrixWorld(true);
  };
}

export function kittenRenderer(renderer,model){
  const stage=new T.Scene(),camera=new T.OrthographicCamera(-.63,.63,.63,-.63,.01,10);
  const turn=new T.Group(),pose=bindKitten(model);
  const key=new T.DirectionalLight(0xfff6e9,1.84),rim=new T.DirectionalLight(0xffeed5,.90);
  key.position.set(-2,3.6,4);rim.position.set(2,3,-2);
  stage.add(turn,key,rim,new T.HemisphereLight(0xfffdf7,0xffefdf,2.11));
  turn.add(model);
  const buffers=new Map();
  return (params={})=>{
    const {yaw=-.72,pixels=224,elevation=.15,slot='home'}=params;
    const tag=Object.values(params).join('/');
    let buffer=buffers.get(slot);
    if(!buffer){
      buffer={image:document.createElement('canvas')};buffers.set(slot,buffer);
    }
    if(buffer.tag===tag)return buffer.image;
    turn.rotation.y=0;turn.updateMatrixWorld(true);
    pose(params);
    turn.rotation.y=yaw-pi/2;
    camera.position.set(0,.48+Math.sin(elevation)*4,Math.cos(elevation)*4);
    camera.lookAt(0,.48,0);
    if(renderer.domElement.width!==pixels)renderer.setSize(pixels,pixels,false);
    renderer.render(stage,camera);
    const canvas=buffer.image;
    if(canvas.width!==pixels)canvas.width=canvas.height=pixels;
    const c=canvas.getContext('2d');c.clearRect(0,0,pixels,pixels);
    c.drawImage(renderer.domElement,0,0);
    buffer.tag=tag;
    return canvas;
  };
}
