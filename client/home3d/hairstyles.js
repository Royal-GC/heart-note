import {tuckUnderCap} from './headwear.js';
import {Matrix4,Vector3} from 'three';

// Measurements are relative to the approved doll's chin, never to the body.
// Each independent Tripo shell has a different crown, hairline and nape.
const fits={
  6:[0,.06,-.14,1.34,1.1,1.29,-1.571,.035],
  7:[0,-1.643,-.212,1.57,2.825,1.36,-1.571,.012],
  8:[0,.06,-.14,1.41,1.12,1.27,-1.571,.04],
  9:[0,-.874,-.117,1.42,2.06,1.28,-1.571,0],
};
export function styleHair(role,id,hat,source,mount){
  const fit=[...fits[id]];
  const locks=mount(source,fit);
  locks.updateMatrixWorld(true);
  const tail=role.tail={value:new Vector3()};
  const brim={bucket:.855,beanie:.818,beret:.901}[hat]||3;
  locks.traverse(m=>{
    if(!m.isMesh)return;
    const f=m.matrixWorld.clone(),inv=new Matrix4().copy(f).invert();
    const material=m.material=m.material.clone();
    material.customProgramCacheKey=()=> 'tripo-hair-'+id+'-'+hat;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{tail,brim:{value:brim},toHead:{value:f},fromHead:{value:inv}});
      shader.vertexShader='uniform vec3 tail; uniform mat4 toHead,fromHead; varying vec3 lockAt;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        vec3 p=(toHead*vec4(position,1.)).xyz;
        ${id===7?`
        float locks=smoothstep(.01,1.5,-p.y);
        p.y+=min(0.,p.y+.01)*-.34;
        p.x*=1.-.16*locks;
        p.z-=.038*locks;
        `:''}
        float end=smoothstep(.06,1.1,-p.y);
        p.x+=end*tail.z;
        p.z-=end*(tail.x+abs(tail.z)*.5);
        ${tuckUnderCap(hat,'p')}
        lockAt=p;
        vec3 transformed=(fromHead*vec4(p,1.)).xyz;
      `);
      shader.fragmentShader='uniform float brim; varying vec3 lockAt;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(lockAt.y>brim)discard;
        ${hat==='none'?'':'outgoingLight*=1.-.22*smoothstep(.45,.705,lockAt.y);'}
        #include <opaque_fragment>
      `);
    };
  });
  role.head.add(locks);
}
