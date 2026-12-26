import {Matrix4,Quaternion,Vector3} from 'three';

// Bind the removable pieces to the transforms of the native Tripo skeleton at
// runtime. Original files, rest geometry and the body's skin weights are untouched.
const joints = ['Thigh','Calf','Foot','Upperarm','Forearm','Hand'];
const X = new Vector3(1,0,0), Z = new Vector3(0,0,1);
const turn = new Quaternion(), inverse = new Matrix4();
const poseFrame = new Quaternion();

export function bindRig(person) {
  const {root, body} = person;
  root.updateMatrixWorld(true);
  const bones = {};
  for (const side of ['L','R']) for (const joint of joints) {
    const name = side+'_'+joint;
    const bone = body.getObjectByName(name);
    if (!bone?.isBone) throw new Error('Missing joint '+name);
    bones[name] = {
      bone, rest:bone.quaternion.clone(), delta:new Matrix4(),
      origin:new Vector3().setFromMatrixPosition(bone.matrixWorld),
      inverse:bone.matrixWorld.clone().invert().multiply(root.matrixWorld),
      parent:bone.parent.getWorldQuaternion(new Quaternion()).invert()
    };
  }
  person.bones = bones;
  person.joints=Object.values(bones);
  person.motionScale = person.id==='chao' ? 1 : .94;
}

function swing(link, axis, angle) {
  turn.setFromAxisAngle(axis, angle);
  poseFrame.copy(link.parent).invert();
  turn.premultiply(link.parent).multiply(poseFrame);
  link.bone.quaternion.premultiply(turn);
}

const shoulderTurn=new Quaternion(),elbowTurn=new Quaternion(),from=new Quaternion();
const goal=new Vector3(),aim=new Vector3(),pole=new Vector3(),arm=new Vector3(),forearm=new Vector3();
const v=new Vector3(),elbow=new Vector3(),upper=new Vector3();

function blendJoint(link,rotation,t){
  // Convert a rotation in the character's rest frame into the native joint frame.
  turn.copy(link.parent).multiply(rotation).multiply(from.copy(link.parent).invert()).multiply(link.rest);
  link.bone.quaternion.slerp(turn,t);
}
function reachFor(bones,side,sign,strength,x,y,z,scale){
  // Analytic two-link reach. The pole keeps the elbows down and out, while the
  // two actual bone lengths bound the wrist target (no stretching the sleeves).
  const a=bones[side+'_Upperarm'],b=bones[side+'_Forearm'],wrist=bones[side+'_Hand'];
  arm.subVectors(b.origin,a.origin);forearm.subVectors(wrist.origin,b.origin);
  const l=arm.length(),m=forearm.length();
  goal.set(sign*x,y,z).multiplyScalar(scale).sub(a.origin);
  const d=Math.min(l+m-.0003,Math.max(Math.abs(l-m)+.0003,goal.length()));
  aim.copy(goal).normalize();goal.copy(aim).multiplyScalar(d);
  pole.set(sign*.78,-1,-.18);pole.addScaledVector(aim,-pole.dot(aim)).normalize();
  const along=(l*l-m*m+d*d)/(2*d);
  elbow.copy(aim).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,l*l-along*along)));
  shoulderTurn.setFromUnitVectors(arm.normalize(),upper.copy(elbow).normalize());
  v.subVectors(goal,elbow).normalize().applyQuaternion(from.copy(shoulderTurn).invert());
  elbowTurn.setFromUnitVectors(forearm.normalize(),v);
  blendJoint(a,shoulderTurn,strength);
  blendJoint(b,elbowTurn,strength);
}

// Lift the elbow just above the shoulder and forward of the hair. Swing
// from the elbow with a delayed wrist, instead of rotating the whole sleeve.
function greeting(bones,phase,amount){
  const a=bones.L_Upperarm,b=bones.L_Forearm,w=bones.L_Hand;
  const arc=Math.sin(phase),lead=Math.sin(phase-.55);
  arm.subVectors(b.origin,a.origin).normalize();
  forearm.subVectors(w.origin,b.origin).normalize();
  upper.set(.918,.115+.046*lead,.39+.06*arc).normalize();
  shoulderTurn.setFromUnitVectors(arm,upper);
  v.set(.32+.34*arc,.98-.045*arc,.31+.065*lead).normalize();
  v.applyQuaternion(from.copy(shoulderTurn).invert());
  elbowTurn.setFromUnitVectors(forearm,v);
  blendJoint(a,shoulderTurn,amount);
  blendJoint(b,elbowTurn,amount);
  swing(w,Z,(.08-.32*lead)*amount);
  swing(w,X,.10*amount);
}

export function move(person,pose,phase,yaw,lean=0,now=0,opts={}){
  const {root,head,bones,face,headY,motionScale:size}=person;
  const stair=pose==='up'||pose==='down',walking=pose==='walk'||stair;
  const sit=opts.sit??Number(pose==='sit'),lie=opts.lie??Number(pose==='sleep');
  const {heart=0,reply=0,gaze=0,fold=0,reach=0,hand=1}=opts;
  const rock=(opts.swing||0)*sit, typing=opts.typing?sit:0;
  const wave=opts.wave??Number(pose==='wave'&&opts.heart===undefined);
  const pace=walking?opts.pace??1:0;
  const breath=now?Math.sin(now/(person.id==='chao'?773:699)):0;
  const cycle=(phase/Math.PI%2+2)%2;
  const step=cycle%1, swingArc=Math.sin(Math.PI*step);
  const contact=(1-2*step)*pace;
  const beat=Math.cos(phase)*pace;
  // Descend a little when the feet are apart. The stance leg stays in
  // contact while the other knee lifts to clear the floor or next tread.
  const stride=stair?.084:.115;
  const pelvis=.226-Math.sqrt(.226*.226-(stride*contact)**2);
  const action=Math.max(heart,reply);
  if(person.pouch){
    const {pivot,x,y,z,pitch,ratio}=person.pouch;
    const raised=sit+Math.max(0,beat)*(stair?.51:.32);
    pivot.position.set(x,y+.016*raised,z+.019*raised).multiplyScalar(ratio);
    pivot.rotation.set(pitch-.79*raised,.415,.073+.042*beat,'YXZ');
  }
  const eye=lie>.58||wave>.32||heart>.55||reply>.56||(now>0&&now%4700<124)?'joy':person.features.eyes;
  if(face.selected.eyes!==eye)face.set('eyes',eye);
  const mouth=wave>.25||action>.38?'joy':person.features.mouth;
  if(face.selected.mouth!==mouth)face.set('mouth',mouth);
  const nod=.09*reply+.11*fold+.08*reach;
  head.rotation.set(-.039+.1*lie-.024*pace+nod+.009*breath-.14*rock,
    -.06*beat+gaze+.095*reach*hand,
    .026+(-.073+.021*Math.sin(phase-.8))*wave+.033*beat+.013*breath-.083*action*(gaze<0?-1:1));
  head.position.y=headY-.012*lie+.0027*breath-.004*action;
  if(person.tail){
    const sway=(.046*Math.sin(phase-.65)*pace+.017*breath)*(1-lie);
    person.tail.value.set(.028*pace+.025*fold-.09*lie+.183*rock,0,sway);
  }
  const direction=yaw<0?-1:1;
  const pitch=lean+.174*fold+.13*reach+.034*reply-.34*lie-.023*sit-.46*rock+.124*typing;
  const roll=.021*Math.sin(phase)*pace+.011*breath*(1-lie)+.008*gaze;
  root.rotation.set(pitch,yaw,roll+direction*1.47*lie,'ZXY');
  root.position.set((.375*direction*lie+.008*beat)*size,
    .008*(1-sit-lie)-.236*size*sit-.025*lie-size*pelvis+.002*breath*(sit+lie),0);
  for(const link of person.joints)link.bone.quaternion.copy(link.rest);
  for(const side of ['L','R']){
    const left=side==='L',sign=left?1:-1;
    const stance=left===(cycle<1);
    const lift=stance?0:swingArc*pace;
    const dz=stride*(stance?contact:-Math.cos(step*Math.PI)*pace);
    const rise=lift*(stair?(pose==='up'?.094:.077):.045);
    const dy=.226-pelvis-rise;
    const flex=pace*Math.acos(Math.min(1,Math.hypot(dz,dy)/.226));
    const hip=-Math.atan2(dz,dy)-flex;
    const thigh=hip-1.17*sit-.18*lie-.18*fold-.63*rock;
    const knee=2*flex+1.17*sit+.22*lie+.28*fold-.86*rock;
    swing(bones[side+'_Thigh'],X,thigh);
    swing(bones[side+'_Calf'],X,knee);
    swing(bones[side+'_Foot'],X,-(thigh+knee)-.08*sit+.18*lift-.045*contact);
    const upperArm=bones[side+'_Upperarm'],lowerArm=bones[side+'_Forearm'];
    swing(upperArm,X,-.16*lie+.39*beat*sign-.16*fold+.023*breath);
    swing(upperArm,Z,sign*(-.126-.12*lie+.025*pace+.08*fold));
    swing(lowerArm,X,-.078-.09*pace-.064*Math.abs(beat)-.03*breath);
    if(sit>0){
      // A soft bend places the palms on the near side of the knees. Move
      // with the seat as the torso rocks. Typing has its own two endpoints.
      const y=.315+.002*sign+.002*breath+.014*rock;
      reachFor(bones,side,sign,sit,.066+.004*sign,y,.101+.021*rock,size);
      swing(bones[side+'_Hand'],X,-.24*sit);
    }
    if(heart>0)reachFor(bones,side,sign,heart,.031,.412+.005*breath,.131,size);
    else if(typing>0){
      const tap=opts.quiet?0:.009*Math.sin(now*.016+sign*1.7);
      reachFor(bones,side,sign,typing,left?.095:.13,.421+tap,.225,size);
    }else if(reach>0&&hand===sign)reachFor(bones,side,sign,reach,.107,.394,.148,size);
    if(wave>0&&left)greeting(bones,phase,wave);
  }
  root.updateMatrixWorld(true);
  inverse.copy(root.matrixWorld).invert();
  for(const {delta,bone,inverse:bind} of person.joints){
    delta.multiplyMatrices(inverse,bone.matrixWorld).multiply(bind);
  }
}

// Garments have their own coordinate frames. Sample the same joint motion on
// either side of the hem/sleeve. No additional character meshes are emitted.
export function attachGarment(person, slot) {
  const layer=person.layers[slot];
  // The split pinafore bib ends below the waistband. Its outer corners
  // belong to the torso and must not lift with the wearer's arm.
  if(slot==='bib')return;
  const leg=slot==='pants', skirt=slot==='pinafore';
  const footwear=['sock','sneaker','mary-jane'].includes(slot);
  const studio=person.tailored[slot];
  const joints=studio?['Upperarm','Forearm','Thigh','Calf']:footwear?['Foot']:leg?['Thigh','Calf']:skirt?['Thigh']:['Upperarm','Forearm'];
  const uniforms={};
  for(const name of joints) for(const side of ['L','R']) {
    const key=side+'_'+name;
    uniforms[key]={value:person.bones[key].delta};
  }
  const declarations=Object.keys(uniforms).map(key=>'uniform mat4 '+key+';').join('\n');
  const common=(studio?'attribute vec2 fabricWeight;\n':'')+declarations+'\nuniform mat4 garmentWorld, garmentLocal; uniform float ratio;\n';
  // Pull the inside seam toward the armpit when a sleeve lifts. A linear
  // blend alone stretches the knit into a sheet between waist and elbow.
  const underarm=`
    float liftSeam=smoothstep(.024,.093,(sleeve.y-rest.y)/ratio);
    float seam=4.*arm*(1.-arm)*liftSeam*(1.-smoothstep(.363,.425,at.y));
    moved.xy+=vec2(-sign(at.x)*.015,.034)*seam*ratio;`;
  const motion=studio ? `
    float axle=dot(vec2(abs(at.x)-.128,.379-at.y),vec2(.53,.848));
    mat4 shoulder=at.x>0.?L_Upperarm:R_Upperarm;
    mat4 elbow=at.x>0.?L_Forearm:R_Forearm;
    vec4 sleeve=mix(shoulder*rest,elbow*rest,smoothstep(-.033,.036,axle));
    float arm=fabricWeight.x;
    moved=mix(rest,sleeve,arm);
    ${underarm}
    vec3 armN=mix(mat3(shoulder)*normal,mat3(elbow)*normal,smoothstep(-.033,.036,axle));
    vec3 suitN=mix(normal,armN,fabricWeight.x);
    ${studio.skirt?`
    vec4 hem=mix(R_Thigh*rest,L_Thigh*rest,smoothstep(-.082,.082,at.x));
    float fold=clamp((hem.y-rest.y)/ratio*6.,0.,1.);
    float facing=smoothstep(-.07,.10,at.z);
    float lift=(.44+.24*facing-.08*fold)*fabricWeight.y;
    moved=mix(moved,hem,lift);
    suitN=mix(suitN,mix(mat3(R_Thigh)*normal,mat3(L_Thigh)*normal,smoothstep(-.082,.082,at.x)),lift);
    moved.z+=.028*ratio*facing*fold*fabricWeight.y;`:`
    float knee=${studio.shorts?'1.-smoothstep(.119,.202,at.y)':'1.-smoothstep(.116,.175,at.y)'};
    vec4 leg=mix(mix(R_Thigh*rest,R_Calf*rest,knee),mix(L_Thigh*rest,L_Calf*rest,knee),smoothstep(-.012,.012,at.x));
    moved=mix(moved,leg,fabricWeight.y);
    vec3 legN=mix(mix(mat3(R_Thigh)*normal,mat3(R_Calf)*normal,knee),
      mix(mat3(L_Thigh)*normal,mat3(L_Calf)*normal,knee),smoothstep(-.012,.012,at.x));
    suitN=mix(suitN,legN,fabricWeight.y);`}
    vNormal=normalize(normalMatrix*suitN);
    ` : footwear ? `
    mat4 ankle=garmentWorld[3].x>0.?L_Foot:R_Foot;
    moved=ankle*rest;` : leg ? `
    float knee=1.-smoothstep(.118,.18,at.y);
    float side=smoothstep(-.016,.016,at.x);
    vec4 foot=mix(mix(R_Thigh*rest,R_Calf*rest,knee),mix(L_Thigh*rest,L_Calf*rest,knee),side);
    moved=mix(rest,foot,1.-smoothstep(.217,.288,at.y));` : skirt ? `
    vec4 hem=mix(R_Thigh*rest,L_Thigh*rest,smoothstep(-.066,.066,at.x));
    float turn=clamp((hem.y-rest.y)/ratio*7.,0.,1.);
    moved=mix(rest,hem,(1.-smoothstep(.175,.304,at.y))*(.56+.065*turn));` : `
    mat4 upper=at.x>0.?L_Upperarm:R_Upperarm;
    mat4 lower=at.x>0.?L_Forearm:R_Forearm;
    // Follow the diagonal of the elbow joint. At the waist the sleeve
    // and torso are separate, and only the former should move with the arm.
    float ax=abs(at.x);
    float shoulder=smoothstep(.071,.12,ax+.21*clamp(at.y-.418,-.047,.082));
    float cuff=ax-.32*max(0.,.352-at.y);
    float arm=mix(smoothstep(.087,.100,cuff),shoulder,smoothstep(.348,.414,at.y));
    float elbow=smoothstep(-.031,.034,dot(vec2(ax-.125,.379-at.y),vec2(.512,.859)));
    vec4 sleeve=mix(upper*rest,lower*rest,elbow);
    moved=mix(rest,sleeve,arm);
    ${underarm}`;
  person.root.updateMatrixWorld(true);
  const worldToRoot=person.root.matrixWorld.clone().invert();
  layer.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const garmentWorld=new Matrix4().multiplyMatrices(worldToRoot,mesh.matrixWorld);
    const previous=mesh.material.onBeforeCompile;
    // Each shoe/sock has a different origin, even when geometry is shared.
    mesh.material=mesh.material.clone();
    mesh.frustumCulled=false;
    const key='home-motion-'+slot+(studio?.rows?'-split':'')+(studio?.skirt?'-skirt':'')+(studio?.shorts?'-shorts':'')+(person.outer&&slot==='knit'?'-outer':'');
    mesh.material.customProgramCacheKey=()=>key;
    mesh.material.onBeforeCompile=shader=>{
      previous(shader);
      Object.assign(shader.uniforms,uniforms,{garmentWorld:{value:garmentWorld},garmentLocal:{value:garmentWorld.clone().invert()},
        ratio:{value:person.motionScale}});
      shader.vertexShader=common+shader.vertexShader.replace('#include <project_vertex>',`
        vec4 rest=garmentWorld*vec4(position,1.);
        vec3 at=rest.xyz/ratio;
        vec4 moved=rest;
        ${motion}
        transformed=(garmentLocal*moved).xyz;
        #include <project_vertex>`);
    };
  });
}
