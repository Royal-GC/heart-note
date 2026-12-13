import {Matrix4,Quaternion,Vector3} from 'three';

// Bind the removable pieces to the transforms of the native Tripo skeleton at
// runtime. Original files, rest geometry and the body's skin weights are untouched.
const joints = ['Thigh','Calf','Foot','Upperarm','Forearm'];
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
      inverse:bone.matrixWorld.clone().invert().multiply(root.matrixWorld),
      parent:bone.parent.getWorldQuaternion(new Quaternion()).invert()
    };
  }
  person.bones = bones;
  person.motionScale = person.id==='chao' ? 1 : .94;
}

function swing(link, axis, angle) {
  turn.setFromAxisAngle(axis, angle);
  poseFrame.copy(link.parent).invert();
  turn.premultiply(link.parent).multiply(poseFrame);
  link.bone.quaternion.premultiply(turn);
}

export function move(person, pose, phase, yaw, lean=0, now=0) {
  const {root,head,bones,face,headY} = person;
  const sitting = pose==='sit', sleeping = pose==='sleep', wave = pose==='wave';
  const stair = pose==='up' || pose==='down';
  const walking = pose==='walk' || stair;
  const beat = walking ? Math.sin(phase) : 0;
  if(person.pouch){
    const {pivot,x,y,z,pitch,ratio}=person.pouch;
    const raised=sitting?1:walking?Math.max(0,-beat)*(stair?.51:.32):0;
    pivot.position.set(x,y+.016*raised,z+.019*raised).multiplyScalar(ratio);
    pivot.rotation.set(pitch-.79*raised,.415,.073+.035*beat,'YXZ');
  }
  const bob = walking ? .012*Math.abs(beat) : 0;
  const size=person.motionScale;
  const eye = sleeping || wave || (now>0 && now%4700<124) ? 'joy' : person.features.eyes;
  if (face.selected.eyes!==eye) face.set('eyes',eye);
  const mouth=wave?'joy':person.features.mouth;
  if (face.selected.mouth!==mouth) face.set('mouth',mouth);
  head.rotation.set(-.039+(sleeping?.10:0)+bob, walking?Math.cos(phase)*.048:0,
                    .035 + (wave?-.095:0) + (walking?.04*beat:.012*Math.sin(now/920)));
  head.position.y=headY-(sleeping?.012:0)+(now?.0018*Math.cos(now/1020):0);
  const direction=yaw<0?-1:1;
  root.rotation.set(0,yaw,0,'YXZ');
  root.position.set(0, .008 + bob, 0);
  if(sitting) root.position.y = -.236 * size;
  if(sleeping) {
    root.rotation.set(-.34,direction*.28, direction*1.47,'ZXY');
    root.position.set(.375*size*direction,-.025,0);
  } else if(lean) root.rotation.x = lean;
  for(const link of Object.values(bones))link.bone.quaternion.copy(link.rest);
  for (const side of ['L','R']) {
    const left = side==='L', sign=left?1:-1;
    const leg = beat*sign, raised = walking?Math.max(0,sign*Math.cos(phase)):0;
    const thigh = sitting ? -1.17 : sleeping ? -.18 : leg * (stair?.52:.40) - raised*(stair?.64:.22);
    const knee = sitting ? 1.17 : sleeping ? .22 : raised*(stair?.87:.49);
    swing(bones[side+'_Thigh'], X,thigh);
    swing(bones[side+'_Calf'],X,knee);
    swing(bones[side+'_Foot'],X,sitting?-.08:-.68*(thigh+knee));
    const arm=bones[side+'_Upperarm'], forearm=bones[side+'_Forearm'];
    if(wave && left){
      swing(arm,Z,1.16);
      swing(forearm,Z,.92+.32*Math.cos(phase));
      swing(forearm,X,-.35);
    }else{
      swing(arm,X,sitting?-.60:sleeping?-.16:-leg*.32);
      swing(arm,Z,sign*(sitting?-.17:sleeping?-.24:-.08));
      swing(forearm,X,sitting?-.44:walking?-.12:-.05);
    }
  }
  root.updateMatrixWorld(true);
  inverse.copy(root.matrixWorld).invert();
  for (const {delta,bone,inverse:bind} of Object.values(bones)) {
    delta.multiplyMatrices(inverse,bone.matrixWorld).multiply(bind);
  }
}

// Garments have their own coordinate frames. Sample the same joint motion on
// either side of the hem/sleeve. No additional character meshes are emitted.
export function attachGarment(person, slot) {
  const layer=person.layers[slot];
  const leg=slot==='pants', skirt=slot==='pinafore';
  const footwear=['sock','sneaker','mary-jane'].includes(slot);
  const joints=footwear?['Foot']:leg?['Thigh','Calf']:skirt?['Thigh']:['Upperarm','Forearm'];
  const uniforms={};
  for(const name of joints) for(const side of ['L','R']) {
    const key=side+'_'+name;
    uniforms[key]={value:person.bones[key].delta};
  }
  const declarations=Object.keys(uniforms).map(key=>'uniform mat4 '+key+';').join('\n');
  const common=declarations+'\nuniform mat4 garmentWorld, garmentLocal; uniform float ratio;\n';
  const motion=footwear ? `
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
    float sleeve=ax-.32*max(0.,.352-at.y);
    float arm=mix(smoothstep(.087,.100,sleeve),shoulder,smoothstep(.348,.414,at.y));
    float elbow=smoothstep(-.031,.034,dot(vec2(ax-.125,.379-at.y),vec2(.512,.859)));
    moved=mix(rest,mix(upper*rest,lower*rest,elbow),arm);`;
  person.root.updateMatrixWorld(true);
  const worldToRoot=person.root.matrixWorld.clone().invert();
  layer.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const garmentWorld=new Matrix4().multiplyMatrices(worldToRoot,mesh.matrixWorld);
    const previous=mesh.material.onBeforeCompile;
    // Each shoe/sock has a different origin, even when geometry is shared.
    mesh.material=mesh.material.clone();
    mesh.frustumCulled=false;
    const key='home-motion-'+slot+(person.outer&&slot==='knit'?'-outer':'');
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
