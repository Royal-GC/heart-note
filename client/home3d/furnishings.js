import * as T from 'three';
import {uploadedTexture,copyTexturePixels} from './texture-upload.js';

// Every moving part and seat is expressed in the source object's own space.
// The same orthographic projection is used for meshes, motion, occlusion and
// picking. Only the resulting small transparent frames enter the 2D room.
const rad=Math.PI/180, swingY=.703, swingZ=.009;
const desktop=['writingdesk','terminal','keycaps','clicker','taskchair'];
const clip={
  loveseat:'abs(p.x)>.329 && p.z>-.061 && p.y>.21',
  armchair:'abs(p.x)>.289 && p.z>-.075 && p.y>.112',
  workstation:'p.y>.39 && p.z<-.085',
  bed:'p.z>-.048 && p.y<.47 || p.z>.302',
  daybed:'p.y<.26 && p.z>.135',
  swing:'(abs(p.x)>.302 && p.z>.022) || (abs(p.x)>.197 && p.z>.041 && p.y>.245)',
};
function surfaceTexture(theme,app){
  const cv=document.createElement('canvas');
  cv.width=512;cv.height=288;
  const c=cv.getContext('2d',copyTexturePixels?{willReadFrequently:true}:undefined);
  window.HeartDesktop.monitor(c,theme,app);
  const texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;
  return uploadedTexture(cv,texture);
}
function screen(){
  const mat=new T.MeshBasicMaterial({map:surfaceTexture('lake','desktop'),toneMapped:false});
  const shape=new T.Shape();
  const w=.40,h=.224,r=.042;
  shape.moveTo(-w+r,-h);shape.lineTo(w-r,-h);shape.quadraticCurveTo(w,-h,w,-h+r);
  shape.lineTo(w,h-r);shape.quadraticCurveTo(w,h,w-r,h);
  shape.lineTo(-w+r,h);shape.quadraticCurveTo(-w,h,-w,h-r);
  shape.lineTo(-w,-h+r);shape.quadraticCurveTo(-w,-h,-w+r,-h);
  const geo=new T.ShapeGeometry(shape),uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/(2*w)+.5,uv.getY(i)/(2*h)+.5);
  const panel=new T.Mesh(geo,mat);
  panel.name='display';panel.position.set(-.004,.556,.107);return panel;
}

function canonical(source){
  const group=new T.Group();
  const frame=new T.Group();
  frame.rotation.y=-Math.PI/2;frame.add(source);
  frame.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(frame,true),mid=box.getCenter(new T.Vector3());
  const center=new T.Matrix4().makeTranslation(-mid.x,-box.min.y,-mid.z);
  frame.traverse(m=>{
    if(!m.isMesh)return;
    const geo=m.geometry,src=geo.attributes.position,raw=new Float32Array(src.count*3);
    const mat=center.clone().multiply(m.matrixWorld);
    const p=new T.Vector3();
    for(let i=0;i<src.count;i++)p.fromBufferAttribute(src,i).applyMatrix4(mat).toArray(raw,i*3);
    geo.setAttribute('position',new T.BufferAttribute(raw,3));
    const norm=geo.attributes.normal;
    if(norm)norm.applyNormalMatrix(new T.Matrix3().getNormalMatrix(mat));
    geo.computeBoundingSphere();geo.computeBoundingBox();
    group.add(new T.Mesh(geo,m.material));
  });
  return group;
}

function assembleDesktop(parts){
  const [desk,computer,keyboard,mouse,chair]=parts,display=screen();
  computer.add(display);
  computer.scale.setScalar(.49);
  keyboard.traverse(m=>{
    if(!m.isMesh)return;
    m.geometry.rotateX(-.997);
    const p=m.geometry.attributes.position;
    // The source model has extended kickstands. Fold their projecting ends
    // up to desk height without altering the legends or the key surfaces.
    for(let i=0;i<p.count;i++)p.setY(i,Math.max(.037,p.getY(i)));
    m.geometry.computeBoundingBox();m.geometry.computeBoundingSphere();
  });
  keyboard.scale.set(.352,.24,.328);
  mouse.rotation.y=Math.PI;mouse.scale.setScalar(.115);
  const base=.658;
  for(const [part,x,z] of [[computer,-.046,-.085],[keyboard,-.054,.151],[mouse,.213,.154]]){
    const box=new T.Box3().setFromObject(part,true),center=box.getCenter(new T.Vector3());
    part.position.set(x-center.x,base-box.min.y,z-center.z);
    desk.add(part);
  }
  chair.name='desk-chair';
  chair.rotation.y=Math.PI-.16;
  chair.scale.setScalar(.774);
  // Raise the telescopic column and use a low back so arms remain visible.
  chair.traverse(m=>{
    if(!m.isMesh)return;
    const p=m.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),rise=.119*Math.min(1,Math.max(0,(y-.18)/.22));
      p.setY(i,y+rise-.42*Math.max(0,y-.51));
    }
    m.geometry.computeBoundingBox();m.geometry.computeBoundingSphere();
  });
  chair.position.set(-.106,0,.459);
  desk.add(chair);
  return display;
}
function decorate(id,root){
  const phase={value:0},front={value:false},power={value:false};
  root.traverse(m=>{
    if(!m.isMesh||!clip[id]&&!['gramophone','hearth'].includes(id))return;
    const mat=m.material;
    const chair=m.parent.name==='desk-chair';
    const mask=id==='workstation'&&!chair?'false':clip[id];
    mat.customProgramCacheKey=()=> 'home-source-'+id+(chair?'-back':'');
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{propPhase:phase,propFront:front,propOn:power});
      const header='varying vec3 partAt; uniform float propPhase; uniform bool propFront,propOn;\n';
      const swing=id==='swing'?`
        float ax=abs(position.x);
        float hanging=(1.-smoothstep(.272,.305,ax))*(1.-smoothstep(.686,.718,position.y));
        if(position.y>.578 && (ax<.186||ax>.263||abs(position.z-.008)>.071))hanging=0.;
        float angle=propPhase*hanging;
        float ca=cos(angle),sa=sin(angle);
        vec2 pivot=vec2(${swingY},${swingZ});
        transformed.yz=mat2(ca,-sa,sa,ca)*(position.yz-pivot)+pivot;
        vec3 n=normal;
        n.yz=mat2(ca,-sa,sa,ca)*n.yz;
        vNormal=normalize(normalMatrix*n);
      `:'';
      const fire=id==='hearth'?`
        float flame=smoothstep(.241,.406,position.y)*(1.-smoothstep(.407,.477,position.y))*
          (1.-smoothstep(.085,.146,abs(position.x)))*smoothstep(.04,.116,position.z)*(1.-smoothstep(.205,.269,position.z));
        transformed.x+=propPhase*.019*flame;
        transformed.y+=(propOn?.012*propPhase:-.139)*flame;
      `:'';
      s.vertexShader=header+s.vertexShader.replace('#include <project_vertex>',`
        partAt=position;
        ${swing}
        ${fire}
        #include <project_vertex>
      `);
      s.fragmentShader=header+s.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 p=partAt;
        ${mask?'if(propFront && !('+mask+'))discard;':''}
        ${id==='hearth'?`
        if(p.y<.46 && p.y>.203 && abs(p.x)<.145 && p.z>.028 && p.z<.235){
          if(!propOn)outgoingLight*=vec3(.18,.12,.10);
          else outgoingLight+=vec3(.44,.14,.019)*(.8+.2*propPhase);
        }`:''}
        #include <opaque_fragment>
      `);
    };
  });
  // The brass pickup and horn stay in the imported asset. Mount a label
  // on the actual platter, to avoid turning the cabinet with the record.
  let label;
  if(id==='gramophone'){
    const disc=new T.Group();
    const ring=(inner,outer,color)=>{
      const m=new T.Mesh(new T.RingGeometry(inner,outer,56),new T.MeshBasicMaterial({color}));
      m.rotation.x=-Math.PI/2;disc.add(m);return m;
    };
    ring(.065,.188,0x26202d);
    for(let i=0;i<7;i++)ring(.074+.015*i,.0757+.015*i,0x504357).position.y=.001;
    const face=ring(.012,.065,0xffbe85);
    const mark=ring(0,.012,0xfff8df);mark.position.set(.041,.004,0);
    disc.position.set(-.008,.48,.016);root.add(disc);
    label={disc,face};
  }
  return {phase,front,power,label};
}

function projector(points,view,turn,base){
  const [azimuth,elevation,fit,align]=view;
  const yaw=(azimuth-90-turn)*rad,tilt=elevation*rad;
  const c=Math.cos(yaw),s=Math.sin(yaw),b=Math.cos(tilt),a=Math.sin(tilt);
  let start=Infinity,end=-Infinity,top=-Infinity,low=Infinity;
  for(let i=0;i<points.length;i+=3){
    const x=points[i],y=points[i+1],z=points[i+2];
    const u=x*c-z*s,v=y*b-a*(x*s+z*c);
    start=Math.min(start,u);end=Math.max(end,u);top=Math.max(top,v);low=Math.min(low,v);
  }
  // Fit once at the approved angle. A long bed may protrude beyond its
  // original tile when rotated. Increase the canvas window, never shrink it.
  const mid=(start+end)*.5;
  const span=base?.span||Math.max(end-start,top-low)/fit;
  const windowSize=Math.max(span,(end-start)*1.024,(top-low)*1.024);
  const bottom=low-Math.max(.009*span,(span-(top-low))*(1-align));
  return {span,scale:windowSize/span,
    right:new T.Vector3(c,0,-s),up:new T.Vector3(-s*a,b,-c*a),view:new T.Vector3(s*b,a,c*b),
    left:mid-windowSize/2,rightEdge:mid+windowSize/2,bottom,top:bottom+windowSize,
    project(x,y,z){return [(x*c-z*s-mid)/span,(y*b-a*(x*s+z*c)-bottom)/span];},
    pin([dx,dy],z){
      const x=(dx*span+mid+z*s)/c;
      return [x,(dy*span+bottom+a*(x*s+z*c))/b,z];
    },
  };
}
function seated(point,theta){
  const [x,y,z]=point;
  return [x,swingY+Math.cos(theta)*(y-swingY)+Math.sin(theta)*(z-swingZ),
    swingZ-Math.sin(theta)*(y-swingY)+Math.cos(theta)*(z-swingZ)];
}
function rollChair(asset,theta){
  const {root,points}=asset;
  // Roll along the curved runners. Solve the height of the lowest mesh
  // contact, so the runner never passes through the floor as the chair tilts.
  const s=Math.sin(theta),c=Math.cos(theta);
  let low=Infinity;
  for(let i=1;i<points.length;i+=3)low=Math.min(low,c*points[i]-s*points[i+1]);
  root.rotation.x=theta;
  root.position.set(0,-low,.46*(theta-s));
  root.updateMatrix();
}
function frameAnchors(asset,project,theta){
  const {id,spec,base}=asset;
  const depth=({loveseat:.111,armchair:.14,bed:-.193,daybed:.028,taskchair:.119,swing:.097})[id]||0;
  const seats=spec.seats.map((uv,i)=>{
    if(id==='workstation'){
      const seat=asset.root.getObjectByName('desk-chair');
      return project.project(...new T.Vector3(0,.621,.06).applyMatrix4(seat.matrix).toArray());
    }
    const pin=base.pin(uv,depth+(id==='daybed'?(i?.135:-.115):0));
    if(id==='armchair')return project.project(...new T.Vector3(...pin).applyMatrix4(asset.root.matrix).toArray());
    return project.project(...(id==='swing'?seated(pin,theta):pin));
  });
  const point=(uv,z)=>project.project(...base.pin([uv[0]-.5,1-uv[1]],z));
  return {seats,bulbs:spec.bulbs?.map(([x,y,r])=>[...point([x,y],.08),r]),
    meal:spec.tablePoint&&point(spec.tablePoint,.038),
    light:id==='workstation'?project.project(-.043,.919,-.03):
      id==='hearth'?project.project(0,.316,.192):null};
}
function dispose(root){
  const maps=new Set();
  root.traverse(m=>{
    if(!m.isMesh)return;
    for(const k of ['map','normalMap','roughnessMap','metalnessMap'])if(m.material[k])maps.add(m.material[k]);
    m.geometry.dispose();m.material.dispose();
  });
  for(const map of maps){map.dispose();map.image?.close?.();}
}
function canvasCopy(renderer,pixels){
  const cv=document.createElement('canvas');cv.width=cv.height=pixels;
  cv.getContext('2d').drawImage(renderer.domElement,0,0);
  return cv;
}
export function createFurnishings(renderer,load){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,30);
  const sky=new T.HemisphereLight(0xfff8f3,0xffdfc8,2.12);
  const sun=new T.DirectionalLight(0xfff2df,1.88),fill=new T.DirectionalLight(0xd7e6ff,.69),rim=new T.DirectionalLight(0xffedd3,1.08);
  scene.add(sky,sun,fill,rim);
  const prepared=new Map(),frames=new Map(),errors=new Map();
  let pixelCount=0;
  function evict(){
    if(prepared.size<9)return;
    for(const [id,item] of prepared){
      if(!item.model||performance.now()-item.used<6000)continue;
      dispose(item.model.root);prepared.delete(id);break;
    }
  }
  async function prepare(id,spec){
    const keys=id==='workstation'?desktop:[spec.model];
    const parts=await Promise.all(keys.map(async key=>canonical(await load('prop-'+key,id))));
    const root=parts[0],display=id==='workstation'?assembleDesktop(parts):null;
    const bindings=decorate(id,root);
    root.updateMatrixWorld(true);
    const data=[],p=new T.Vector3();
    root.traverse(m=>{
      if(!m.isMesh)return;
      const a=m.geometry.attributes.position;
      for(let i=0;i<a.count;i++){
        p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);data.push(p.x,p.y,p.z);
      }
    });
    const points=new Float32Array(data),base=projector(points,spec.view,0);
    return {id,spec,root,display,points,base,bindings,angles:new Map([[0,base]])};
  }
  function ready(id,spec){
    if(!prepared.has(id)){
      evict();
      const item={used:performance.now()};
      item.pending=prepare(id,spec).then(asset=>{
        item.model=asset;errors.delete(id);
        window.dispatchEvent(new CustomEvent('home-prop-ready',{detail:id}));
        return asset;
      }).catch(()=>{
        errors.set(id,performance.now());
        return null;
      });
      prepared.set(id,item);
    }
    const asset=prepared.get(id);
    if(errors.has(id)&&performance.now()-errors.get(id)>12000)prepared.delete(id);
    asset.used=performance.now();return asset;
  }
  function take(asset,{angle=0,phase=0,occupied=false,on=false,track=0,theme="lake",app="desktop",pixels=320}){
    const {id,spec,base,root,bindings,display,points,angles}=asset;
    if(!angles.has(angle))angles.set(angle,projector(points,spec.view,angle,base));
    const view=angles.get(angle);
    if(id==='armchair')rollChair(asset,phase);
    const light=(node,x,y,z)=>node.position.copy(view.right).multiplyScalar(x)
      .addScaledVector(view.up,y).addScaledVector(view.view,z);
    light(sun,-3,4,3);light(fill,4,1,3);light(rim,1,3,-4);
    camera.left=view.left;camera.right=view.rightEdge;camera.top=view.top;camera.bottom=view.bottom;
    camera.position.copy(view.view).multiplyScalar(6);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
    if(renderer.domElement.width!==pixels)renderer.setSize(pixels,pixels,false);
    bindings.phase.value=phase;bindings.power.value=on;
    if(display){
      display.visible=on;
      const key=theme+'/'+app+'/'+new Date().getMinutes();
      if(on&&display.userData.key!==key){
        display.material.map.dispose();
        display.material.map=surfaceTexture(theme,app);
        display.userData.key=key;
      }
    }
    if(bindings.label){
      bindings.label.face.material.color.setHex([0xe57a69,0xa892ed,0x72bc9f,0x5886d7,0xe2a354][track]||0xe57a69);
      bindings.label.disc.rotation.y=phase;
    }
    let image,front;
    scene.add(root);
    try{
      bindings.front.value=false;
      renderer.render(scene,camera);image=canvasCopy(renderer,pixels);
      if(occupied&&clip[id]){
        bindings.front.value=true;
        renderer.render(scene,camera);front=canvasCopy(renderer,pixels);
      }
    }finally{scene.remove(root);}
    return {image,front,scale:view.scale,...frameAnchors(asset,view,phase),
      cost:pixels*pixels*(front?2:1)};
  }
  function picture(id,spec,options){
    const key=[id,options.angle,options.phase,options.on,options.track,options.theme,options.app,
      id==="workstation"&&options.on?new Date().getMinutes():0,options.occupied,options.pixels].join('/');
    let result=frames.get(key);
    if(result){frames.delete(key);frames.set(key,result);return result;}
    const asset=ready(id,spec).model;
    if(!asset)return null;
    result=take(asset,options);frames.set(key,result);
    pixelCount+=result.cost;
    while(pixelCount>8500000&&frames.size>1){
      const [first,value]=frames.entries().next().value;
      pixelCount-=value.cost;frames.delete(first);
    }
    return result;
  }
  return {picture,prepare:(id,spec)=>ready(id,spec).pending.then(Boolean),
    clear(){frames.clear();pixelCount=0;},
    status:()=>({models:prepared.size,frames:frames.size,pixels:pixelCount,missing:[...errors.keys()]})};
}
