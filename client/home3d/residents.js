import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneRig} from 'three/addons/utils/SkeletonUtils.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {prepareWardrobe, addLayer, dress} from './knit-fit.js';
import {storySheets} from './story-features.js';
import {copyTexturePixels,uploadedTexture} from './texture-upload.js';
import {applyFace} from './face-ink.js';
import {applyHair} from './hair-ink.js';
import {kittenRenderer} from './kitten.js';
import {createFurnishings} from './furnishings.js';
import {patternFor,tailor} from './couture.js';
import {styleHair} from './hairstyles.js';
import {bindRig,attachGarment,move} from './movement.js';
import fit from './fit.json';
import outfit from './outfit.json';
import motion from './motions.json';

// All measurements use the approved short-neck Tripo bodies and fitted complete
// garments. IDs of old outfits stay in the shared save and resolve into real parts.
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const assets=new Map(), jobs=[];
let transfers=0;
const cache=new Map();
const queue=async fn=>{
  if(transfers>=3) await new Promise(resume=>jobs.push(resume));
  else transfers++;
  try{return await fn();}finally{if(jobs.length)jobs.shift()();else transfers--;}
};
async function read(name){
  if(window.heartHomeModelAsset){
    const data=atob(await window.heartHomeModelAsset(name)),bytes=new Uint8Array(data.length);
    for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
    return bytes.buffer;
  }
  const response=await fetch('home-'+name+'.glb');
  if(!response.ok)throw Error('Missing model '+name);
  return response.arrayBuffer();
}
async function textureSize(object,limit=1024){
  // Keep GPU textures bounded even when the two residents share no garments.
  const maps=new Map();
  object.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.material.map)return;
    for(const prop of ['map','normalMap','roughnessMap','metalnessMap']){
      const map=mesh.material[prop];if(!map)continue;
      if(!maps.has(map))maps.set(map,[]);
      maps.get(map).push([mesh.material,prop]);
    }
  });
  for(const [map,materials] of maps){
    const image=map.image;
    const f=Math.min(1,limit/Math.max(image.width,image.height));
    if(f===1&&!copyTexturePixels)continue;
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(image.width*f);canvas.height=Math.round(image.height*f);
    const brush=canvas.getContext('2d',copyTexturePixels?{willReadFrequently:true}:undefined);
    brush.imageSmoothingQuality='high';
    brush.drawImage(image,0,0,canvas.width,canvas.height);
    const texture=uploadedTexture(canvas,map);
    for(const [material,prop] of materials)material[prop]=texture;
    image.close?.();
  }
}
// Each export keeps a decoded texture and a GPU copy. Keep a small
// recent set, pin worn pieces, and never dispose a pending assembly's map.
let assembling=0;
function trimLooks(){
  if(assembling)return;
  const pinned=new Set();
  for(const {role} of cache.values()){
    for(const fit of Object.values(role?.tailored||{}))pinned.add('look-'+fit.id);
  }
  const idle=[...assets.keys()].filter(k=>k.startsWith('look-')&&!pinned.has(k));
  for(const key of idle.slice(0,-4)){
    const entry=assets.get(key);
    assets.delete(key);
    entry.then(scene=>scene.traverse(part=>{
      if(!part.isMesh)return;
      for(const texture of Object.values(part.material))if(texture?.isTexture){
        texture.dispose();texture.image?.close?.();
      }
      part.material.dispose();part.geometry.dispose();
    }),()=>{});
  }
}
function get(name,token=name){
  if(name.startsWith('look-')&&assets.has(token)){
    const recent=assets.get(token);
    assets.delete(token);assets.set(token,recent);
    return recent;
  }
  if(!assets.has(token))assets.set(token,queue(async()=>{
    let data;
    for(let n=0;n<2;n++){
      try{data=await read(name);break;}catch(err){if(n)throw err;}
    }
    const {scene}=await loader.parseAsync(data,'');
    await textureSize(scene,name.startsWith('look-')?1536:1024);
    scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const m=mesh.material;
      mesh.frustumCulled=false;
      if(name.startsWith('look-')||name.startsWith('prop-')||name.startsWith('rug-')||name==='kitten'){
        m.side=THREE.DoubleSide;m.roughness=.91;m.metalness=m.metalnessMap?.37:.01;
        if(m.map)m.map.anisotropy=4;
        if(name.startsWith('look-')){
          m.normalScale.multiplyScalar(.73);
          m.color.multiplyScalar(1.26);
        }
        return;
      }
      mesh.material=new THREE.MeshBasicMaterial({map:m.map,color:m.color,side:THREE.DoubleSide,toneMapped:false});
      m.dispose();
    });
    return scene;
  }).catch(e=>{assets.delete(token);throw e;}));
  return assets.get(token);
}

const features = {
  chao: {eyeY:.341, eyeGap:.427, eyeWidth:.208, eyeHeight:.224, browY:.522, browWidth:.195, browHeight:.050, browGap:.434, mouthY:.152, mouthWidth:.123, mouthHeight:.022},
  xuan: {eyeY:.355, eyeGap:.442, eyeWidth:.221, eyeHeight:.225, browY:.554, browWidth:.18, browHeight:.060, browGap:.435, mouthY:.159, mouthWidth:.118, mouthHeight:.021},
};
const hairFits = {
  crop: [-.004,.074,-.170,1.298,1.112,1.412,-Math.PI/2-.077,.147],
  bob:  [.002,-.042,-.169,1.398,1.190,1.301,-Math.PI/2-.257,.070],
};
const chaoCrop = [-.004,.019,-.185,1.298,1.285,1.412,-Math.PI/2-.077,.170];
const clips={chaoCrop:[-.353,.665,.353],crop:[-.353,.635,.339],bob:[-.302,.647,.320]};
const legacyPinafores=['daisy-dress','tartan-dress','sky-dress','berry-dress'];
const legacySkirts=['daisy-dress','sky-dress','berry-dress'];
const halfId=(id,slot)=>typeof id==='string'&&id.endsWith('-'+slot)?id.slice(0,-slot.length-1):null;
function tailoredPiece(id,slot){
  const fit=patternFor(id,slot);
  return fit?{...fit,id}:null;
}
function mount(source,fit){
  const [x,y,z,w,h,d,yaw=-Math.PI/2,pitch=0]=fit;
  const pivot=new THREE.Group(), frame=new THREE.Group();
  frame.add(source.clone());frame.rotation.y=yaw;
  const bounds=new THREE.Box3().setFromObject(frame,true);
  const size=bounds.getSize(new THREE.Vector3()),mid=bounds.getCenter(new THREE.Vector3());
  frame.position.set(-mid.x,-bounds.min.y,-mid.z);
  pivot.add(frame);pivot.scale.set(w/size.x,h/size.y,d/size.z);
  pivot.rotation.x=pitch;pivot.position.set(x,y,z);
  return pivot;
}
function resolve(look){
  const a=look.avatar||0, saved=look.garments;
  const g=a===1&&!Object.prototype.hasOwnProperty.call(saved,'dress')?{
    ...saved,
    top:saved.top==='default'?'daisy-dress-top':saved.top,
    bottom:saved.bottom==='default'?'daisy-dress-bottom':saved.bottom
  }:saved;
  const id=a%2?'xuan':'chao', f=look.features?.face??a;
  const source=f%2?'xuan':'chao';
  const hairIndex=look.features?.hair??a;
  const hair=hairIndex%2?'bob':'crop';
  const hat=g.hat==='default'?(['none','none','bucket','none','none','beret'][a]):
    ({'straw':'bucket','moss-beret':'beret','berry-bonnet':'beanie','star-cap':'beanie','honey-wool':'beanie','snow-knit':'beanie','lilac-beret':'beret','cherry-beret':'beret','vanilla-wool':'beanie','tea-beret':'beret'}[g.hat]||'none');
  const clip=g.accessory==='default'?a===1?'cherry-pin':null:g.accessory;
  const color=({'mist-jacket':'sky','sage-vest':'mint','cable-cardigan':'oat','rose-cape':'rose','lilac-cable':'violet','apricot-knit':'honey','cherry-knit':'cherry'})[g.top]
      ||['sky','oat','oat','violet','honey','mint'][a];
  const single=Boolean(g.dress&&g.dress!=='default');
  const topId=halfId(g.top,'top'),bottomId=halfId(g.bottom,'bottom');
  const studioTop=tailoredPiece(topId,'studioTop'),studioBottom=tailoredPiece(bottomId,'studioBottom');
  const tailored={
    ...(studioTop&&{studioTop}),...(studioBottom&&{studioBottom})
  };
  const legacyBib=legacyPinafores.includes(topId)?topId:null;
  const legacySkirt=legacySkirts.includes(bottomId)?bottomId:null;
  const indigo=single?g.dress==='indigo-overalls':bottomId==='indigo-overalls';
  const plaid=!single&&['plum-pleats','check-skirt','sea-pleats'].includes(g.bottom);
  const skirt=studioBottom?studioBottom.skirt:plaid||Boolean(legacySkirt)||
    (single?legacySkirts.includes(g.dress):g.bottom==='default'&&a===1&&g.top==='default');
  const shirtOnly=single||legacyBib||topId==='indigo-overalls'||skirt&&!plaid&&!legacySkirt&&!studioBottom||
    g.top===null||g.top==='navy-sailor';
  const shoe=g.shoes==='default'?(a%2?'mary-jane':'sneaker'):
    g.shoes===null?null:['berry-maryjanes','caramel-boots','blush-steps','cocoa-shoes'].includes(g.shoes)?'mary-jane':'sneaker';
  const outer=!shirtOnly&&!studioTop && ({'honey-hoodie':'honey','pine-varsity':'varsity','night-varsity':'varsity','peach-hoodie':'honey','sage-varsity':'varsity','berry-varsity':'varsity'}[g.top]||null);
  const worn=[];
  if(!studioTop&&!outer)worn.push('shirt');
  if(!studioTop&&!shirtOnly)worn.push('knit');
  if(legacyBib)worn.push('bib');
  if(!studioBottom)worn.push(skirt?'pinafore':'pants');
  worn.push('sock',...(shoe?[shoe]:[]));
  return {id,tailored,hat,hair,clip,outer,worn,color,eye:f>3?'joy':f>=2?'round':source,source,
    hairIndex,g,skirt,plaid,single,legacyBib,legacySkirt,indigo};
}
function tint(node,rgb){
  if(rgb)node?.traverse(m=>{if(m.isMesh)m.material.color.setRGB(...rgb);});
}
let sheets,engine,scene,camera,surface,sun,rim,sky,props,unavailable=false;
const moonlight=[0xaccbff,0x91ceff,0xa5caff].map(value=>new THREE.Color(value));
const lamplight=[0xffba87,0xffb973,0xffddb3].map(value=>new THREE.Color(value));
function init(){
  if(engine)return;
  surface=document.createElement('canvas');
  surface.className='home-webgl';
  engine=new THREE.WebGLRenderer({canvas:surface,alpha:true,antialias:true,powerPreference:'low-power'});
  engine.setClearColor(0,0);
  props=createFurnishings(engine,async (name,owner)=>{
    const token=owner+'/'+name;
    const source=await get(name,token);
    // Prop templates are owned and released by the furniture cache.
    assets.delete(token);return source;
  });
  scene=new THREE.Scene();
  sun=new THREE.DirectionalLight(0xfff4e4,1.11);
  sun.position.set(-1.65,3.5,4);
  rim=new THREE.DirectionalLight(0xf0f3ff,.3);
  rim.position.set(2,1,-2);
  sky=new THREE.HemisphereLight(0xfffcf5,0xe2d1bf,1.62);
  scene.add(sky,sun,rim);
  camera=new THREE.OrthographicCamera(-.58,.58,.58,-.58,.01,12);
  sheets=storySheets();
  surface.addEventListener('webglcontextlost',e=>{
    e.preventDefault();unavailable=true;
    window.dispatchEvent(new CustomEvent('home-renderer-lost'));
  });
  surface.addEventListener('webglcontextrestored',()=>{
    unavailable=false;props.clear();
    for(const e of cache.values())e.frame='';
    window.dispatchEvent(new CustomEvent('home-renderer-restored'));
  });
}

async function assemble(look){
  const {id,tailored,hat,hair,hairIndex,clip,outer,worn,color,eye,source,g,single,plaid,skirt,legacyBib,legacySkirt,indigo}=resolve(look);
  const fits=Object.entries(tailored);
  const [rig,base,wig,cap,pin,pouch,layers,cloth]=await Promise.all([
    get(id+'-rig-body'),get(id+'-base'),get(hairIndex>=6?'hair-'+hairIndex:hair==='crop'?'tuft':'bob'),
    hat==='none'?null:get(id+'-'+hat),['lavender','cherry-pin','wheat-scarf','acorn-bag'].includes(clip)?get('flower'):null,
    ['plush-bag','mocha-bag'].includes(clip)?get('teddy'):null,
    Promise.all(worn.map(s=>get(s==='knit'?(outer||'knit-chao'):s==='bib'?'pinafore':s==='pinafore'&&plaid?'plaid':s))),
    Promise.all(fits.map(([,fit])=>get('look-'+fit.id)))
  ]);
  const root=new THREE.Group(),head=new THREE.Group(),body=cloneRig(rig);
  const knitFit={...outfit[id]};
  if(outer)knitFit.fitted=knitFit[outer];
  knitFit.bib=knitFit.pinafore;
  if(plaid)knitFit.pinafore=knitFit.plaid;
  const role={id,tailored,root,body,head,outer,knitFit,g,single,legacyBib,legacySkirt,color,features:{eyes:eye,mouth:eye}};
  const scale=id==='chao'?.238:.236;
  const f=fit[id];
  body.rotation.y=f.yaw;
  body.scale.setScalar(f.scale);
  body.position.set(-f.neck[0]*f.scale,-motion[id].floor*f.scale,-f.neck[2]*f.scale);
  body.traverse(m=>{if(m.isMesh){
    m.material=m.material.clone();
    m.material.color.setRGB(...(id==='chao'?[.99,1.46,2.06]:[1,1.48,2.12]));
  }});
  role.headY=(f.neck[1]-f.floor)*f.scale-f.overlap+.0045;
  head.position.set(0,role.headY,-(id==='chao'?.018:.031)*scale);
  head.scale.setScalar(scale);
  const form=base.clone();
  form.scale.set(...(id==='chao'?[1.038,.982,.966]:[1.04,1.022,.968]));
  head.add(form);root.add(body,head);
  role.face=applyFace(form,sheets,{id,noseY:.271,skin:0xffdfc9,softness:.731,nose:.25,blush:.432,
    selected:{eyes:eye,brows:source,mouth:eye},...features[id]});
  role.face.setHair(hair,hairIndex);
  const raised=id==='chao'&&hair==='crop'&&!cap;
  const pose=raised?[...chaoCrop]:[...hairFits[hair]];
  if(cap){pose[4]*=.96;pose[5]*=.95;}
  if(hairIndex>=6)styleHair(role,hairIndex,hat,wig,mount);
  else{
    const locks=mount(wig,pose);
    if(hair==='crop'&&!cap)locks.rotation.z=-.02;
    head.add(applyHair(locks,hair,hat,hairIndex));
  }
  let hatLayer,accessoryLayer;
  if(cap){
    const hatModel=cap.clone();
    hatModel.traverse(m=>{if(m.isMesh)m.material=m.material.clone();});
    hatModel.scale.set(1.405,1.15,1.41);hatModel.position.set(0,-.032,.015);
    tint(hatModel,{'moss-beret':[.48,1.12,.59],'cherry-beret':[1.25,.29,.39],'star-cap':[.71,.7,1.36],'berry-bonnet':[1.21,.46,.61],'honey-wool':[1.07,.48,.18],'snow-knit':[.42,.81,1.66],'vanilla-wool':[1.32,1.08,.72],'tea-beret':[.72,1.39,.85]}[g.hat]);
    head.add(hatModel);hatLayer=hatModel;
  }
  if(pin){
    const badge=pin.clone();accessoryLayer=badge;
    badge.traverse(m=>{if(m.isMesh)m.material=m.material.clone();});
    const badgeOnHead=!cap&&clip!=='acorn-bag';
    if(badgeOnHead){
      badge.rotation.set(-.14,-2.24,0);badge.position.set(...clips[raised?'chaoCrop':hair]);
      badge.scale.setScalar(hair==='bob'?.258:.219);head.add(badge);
    }else{
      badge.rotation.set(-.12,-Math.PI/2-.12,0);
      const z=worn.includes('knit')?.081:skirt?.075:.071;
      badge.position.set(-.044,id==='chao'?.418:.397,z*(id==='chao'?1:.90));
      badge.scale.setScalar(.046);root.add(badge);
    }
    tint(badge,{'lavender':[.74,.57,1.35],'wheat-scarf':[1.23,.84,.48],'acorn-bag':[1.21,.46,.47]}[clip]);
  }
  bindRig(role);prepareWardrobe(role);
  if(pouch){
    // Both buckles sit at the waistband. The case pivots as a single
    // rigid accessory to rest on the lap when the wearer bends a knee.
    const bag=pouch.clone();
    bag.traverse(m=>{if(m.isMesh)m.material=m.material.clone();});
    if(clip==='mocha-bag')tint(bag,[.51,.49,.55]);
    const pivot=new THREE.Group(),ratio=role.motionScale;
    pivot.scale.setScalar(ratio);
    bag.rotation.y=-Math.PI/2;
    bag.scale.setScalar(.107);
    bag.position.y=-.067;
    pivot.add(bag);root.add(pivot);accessoryLayer=pivot;
    role.pouch={pivot,ratio,x:.064,y:skirt?(plaid?.294:.334):.305,
      z:skirt?(plaid?.115:.135):outer?.107:.097,
      pitch:skirt?(plaid?-.375:-.32):-.07};
  }
  worn.forEach((item,i)=>{
    addLayer(role,item,layers[i]);role.worn.add(item);
    attachGarment(role,item);
  });
  fits.forEach(([slot,fit],i)=>{
    tailor(role,cloth[i],fit,slot);attachGarment(role,slot);
  });
  dress(role,'fitted',false);
  if(plaid||legacySkirt)role.extra.value.y=.25;
  tint(role.layers.pants,indigo?[.25,.38,.67]:g.bottom==='denim-shorts'?[.37,.69,1.22]:g.bottom==='petal-pants'?[1.23,.71,.93]:g.bottom===null?[.92,.9,.98]:null);
  tint(role.layers.sneaker,{'cream-slippers':[1.52,1.29,1.05],'sage-wellies':[.76,1.35,.77]}[g.shoes]);
  tint(role.layers['mary-jane'],g.shoes==='berry-maryjanes'?[1.39,.62,1.43]:null);
  // The catalog renderer uses the very same objects, fits and materials.
  // Visibility is scoped to its own disposable actor; cached GLBs stay intact.
  if(look.isolate){
    const l=role.layers;
    const items={top:[l.studioTop||l.knit||l.shirt,l.bib],bottom:[l.studioBottom||l.pants||l.pinafore],
      dress:l.studio?[l.studio]:[l.shirt,l.pinafore||l.pants],shoes:[l.sneaker||l['mary-jane']],
      hat:[hatLayer],accessory:[accessoryLayer]}[look.isolate]||[];
    root.traverse(mesh=>{if(mesh.isMesh)mesh.visible=false;});
    for(const item of items)item?.traverse(mesh=>{if(mesh.isMesh)mesh.visible=true;});
  }
  return role;
}

function release(role){
  if(!role)return;
  role.root.removeFromParent();
  role.root.traverse(m=>{if(m.isMesh){
    m.material.dispose();m.skeleton?.dispose();
    if(m.userData.tailored)m.geometry.dispose();
  }});
}
function ensure(slot,look){
  init();
  const key=JSON.stringify(look);
  let current=cache.get(slot);
  if(current?.key===key)return current.pending;
  release(current?.role);
  const record={key,frame:'',canvas:current?.canvas||document.createElement('canvas')};
  cache.set(slot,record);
  assembling++;
  record.pending=assemble(look).then(role=>{
    if(cache.get(slot)===record)record.role=role;else release(role);
  }).catch(e=>{if(cache.get(slot)===record)cache.delete(slot);throw e;})
    .finally(()=>{assembling--;trimLooks();});
  return record.pending;
}
function drop(slot){
  release(cache.get(slot)?.role);
  cache.delete(slot);trimLooks();
}
function paint(ctx,slot,x,y,height,opts={}){
  const record=cache.get(slot),role=record?.role;
  if(!role || unavailable)return false;
  const {pose='idle',yaw=.2,phase=0,now=0,lean=0}=opts;
  // Keep one current live render per subject. The room's light and camera can
  // redraw without re-skinning an unchanged actor. Any pose, face, view or
  // outfit change re-renders the real model with the same WebGL depth buffer.
  const step=opts.detail?1/80:1/20;
  const bucket=opts.detail?1024:height*ctx.getTransform().a>255?432:288;
  // The wardrobe keeps neutral daylight. Only the room and portrait pass
  // their lighting into this shared renderer. Quantize changes for the cache.
  // Leave enough warm fill on faces and cloth when the garden is fully in moonlight.
  const moon=.72*Math.round((opts.moon||0)*24)/24,warmth=Math.round((opts.warmth||0)*24)/24;
  const sit=opts.sit??Number(pose==='sit'),lie=opts.lie??Number(pose==='sleep');
  const moving=[sit,lie,opts.fold,opts.heart,opts.reply,opts.pace,opts.gaze,opts.reach,opts.swing].map(v=>Math.round((v||0)*100));
  const key=[pose,Math.round(yaw/step),Math.round(phase*18),Math.round(lean*100),Math.round(now/296),
      now>0&&now%4700<124,bucket,moon,warmth,opts.hand,opts.typing?Math.floor(now/84):0,...moving].join('/');
  const output=record.canvas;
  const nominal=role.id==='chao'?.834:.786;
  // The crop and view elevation follow the same continuous joint blend as
  // the body; a discrete camera switch here would reintroduce a one-frame pop.
  const center=.404-.225*sit-.402*lie;
  if(record.frame!==key){
    if(surface.width!==bucket)engine.setSize(bucket,bucket,false);
    move(role,pose,phase,yaw,lean,now,opts);
    camera.position.set(0,center+.62+.76*sit+1.8*lie,5);
    camera.lookAt(0,center,0);
    sun.color.setHex(0xfff4e4).lerp(moonlight[0],moon).lerp(lamplight[0],warmth);
    rim.color.setHex(0xf0f3ff).lerp(moonlight[1],moon).lerp(lamplight[1],warmth);
    sky.color.setHex(0xfffcf5).lerp(moonlight[2],moon).lerp(lamplight[2],warmth);
    sun.intensity=1.11-.48*moon;
    sky.intensity=1.62-.61*moon;
    rim.intensity=.30+moon*.77+warmth*.45;
    scene.add(role.root);
    engine.render(scene,camera);
    scene.remove(role.root);
    if(output.width!==bucket){output.width=bucket;output.height=bucket;}
    const c=output.getContext('2d');
    c.clearRect(0,0,bucket,bucket);
    c.drawImage(surface,0,0);
    // The original baked garments use unlit materials. Bring them into
    // the same light without tinting the rectangular area around the model.
    if(moon||warmth){
      c.save();c.globalCompositeOperation='source-atop';
      const light=c.createLinearGradient(0,bucket*.13,0,bucket*.88);
      light.addColorStop(0,'rgba(72,119,198,'+moon*.15+')');
      light.addColorStop(1,'rgba(11,31,92,'+moon*.38+')');
      c.fillStyle=light;c.fillRect(0,0,bucket,bucket);
      c.fillStyle='rgba(242,129,55,'+warmth*.105+')';c.fillRect(0,0,bucket,bucket);
      c.restore();
    }
    record.frame=key;
    record.triangles=engine.info.render.triangles;
    record.pose=pose;
  }
  const side=height*1.16/nominal;
  ctx.drawImage(output,x-side/2,y-side*(.5+center/1.16),side,side);
  return true;
}
let kittenJob,drawKitten;
function prepareKitten(){
  init();
  if(!kittenJob){
    kittenJob=get('kitten').then(model=>{
      drawKitten=kittenRenderer(engine,model);
      return true;
    }).catch(e=>{kittenJob=null;throw e;});
  }
  return kittenJob;
}
// Render the bound edge and pile from the actual rug mesh. A static textile
// can be reused under the household's lighting without keeping a GPU texture.
const rugDrawings=new Map();
function prepareRug(id){
  const spec=window.HeartGeometry.rugs[id];
  if(!spec)return Promise.reject(Error('Unknown rug'));
  if(rugDrawings.has(id))return rugDrawings.get(id);
  init();
  const key='rug-'+id;
  const job=get(key).then(model=>{
    if(unavailable)throw Error('Renderer unavailable');
    const stage=new THREE.Scene();
    const sun=new THREE.DirectionalLight(0xfffbf1,1.67);
    sun.position.set(-2,4,1.5);
    stage.add(model,sun,new THREE.HemisphereLight(0xfffdf7,0xd3d1c3,2.04));
    const lens=new THREE.OrthographicCamera(-.51,.51,.51,-.51,.02,8);
    lens.position.set(0,3,.23);lens.up.set(0,0,-1);lens.lookAt(0,.008,0);
    const px=768,canvas=document.createElement('canvas');
    canvas.width=px;canvas.height=Math.ceil(px*(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z+.02));
    engine.setSize(px,px,false);engine.render(stage,lens);
    canvas.getContext('2d').drawImage(surface,0,Math.floor((px-canvas.height)/2),px,canvas.height,0,0,px,canvas.height);
    assets.delete(key);
    model.traverse(n=>{
      if(n.isMesh){n.material.map?.dispose();n.material.map?.image?.close?.();n.material.dispose();n.geometry.dispose();}
    });
    return canvas;
  }).catch(error=>{rugDrawings.delete(id);throw error;});
  rugDrawings.set(id,job);return job;
}
window.HomeResidents={ensure,drop,paint,prepareKitten,prepareRug,
  kitten:params=>!unavailable&&drawKitten?drawKitten(params):null,
  prop(id,options){init();return unavailable?null:props.picture(id,window.HeartGeometry.pieces[id],options);},
  prepareProp(id){init();return props.prepare(id,window.HeartGeometry.pieces[id]);},
  propStats:()=>props?.status(),
  stats:()=>Array.from(cache,([slot,r])=>({
  slot,meshes:r.role?.root.children.length||0,triangles:r.triangles,pose:r.pose,rig:!!r.role?.bones,
  ready:!!r.role&& !unavailable
}))};
