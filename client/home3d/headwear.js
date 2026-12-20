import {BufferGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshLambertMaterial,Raycaster,SphereGeometry,Vector3} from 'three';

// The two sets of exported caps have different radii and vertical origins.
// Fit around the lower band in chin-relative coordinates, not the file origin.
const profile={
  bucket:{origin:[.645,.628],top:[1.159,1.088],width:[1.443,1.398],depth:[1.451,1.359],
    w:1.694,d:1.706,height:.613,y:.649,z:-.058,pitch:-.089,roll:-.049},
  beanie:{origin:[.639,.624],top:[1.172,1.101],width:[1.108,1.072],depth:[1.134,1.061],
    w:1.309,d:1.372,height:.696,y:.586,z:-.075,pitch:-.112,roll:.018},
  beret:{origin:[.713,.686],top:[1.166,1.095],width:[1.255,1.206],depth:[1.253,1.156],
    w:1.424,d:1.416,height:.574,y:.655,z:-.062,pitch:-.073,roll:.103},
};
const dye={
  'moss-beret':0x507562,'tea-beret':0x8db79a,'cherry-beret':0xb9475a,'lilac-beret':0xb699ce,
  'star-cap':0x394f81,'honey-wool':0xe9a745,'snow-knit':0x99cce6,'berry-bonnet':0xed95a5,'vanilla-wool':0xf5ddb1
};

// Preserve the knitted relief and flower. Tint the leather tag with the cuff
// so the worn parts of the original texture don't break up into colored specks.
function materialFor(m,kind,color){
  const material=m.clone();
  if(!color)return material;
  const knit=kind==='beanie';
  material.customProgramCacheKey=()=> 'heart-hat-fabric-'+kind;
  material.onBeforeCompile=shader=>{
    shader.uniforms.yarn={value:new Color(color)};
    shader.vertexShader='varying vec3 capAt;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncapAt=position;');
    shader.fragmentShader='uniform vec3 yarn; varying vec3 capAt;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 original=diffuseColor.rgb;
      float value=dot(original,vec3(.3,.56,.14));
      float shade=clamp(value/${knit?'.625':'.48'},.048,1.55);
      float trim=${knit?'0.':
        '(1.-smoothstep(-.20,-.08,capAt.x))*(1.-smoothstep(.738,.82,capAt.y))*smoothstep(.17,.35,capAt.z)*smoothstep(.04,.17,original.g-original.b)'};
      vec3 fiber=yarn*shade+vec3(.075,.065,.055)*max(0.,shade-.89);
      diffuseColor.rgb=mix(fiber,original,trim);
    `);
  };
  return material;
}
export function fitHeadwear(source,kind,style,id,hair){
  const item=new Group(),shape=source.clone(),p=profile[kind],side=id==='xuan'?1:0;
  const extra=hair===9?.018:hair===8?.023:hair===7?-.019:0;
  const lift=hair===6?.006:hair===7?-.016:hair===8?.017:0;
  const crown=(p.height-side*.023)/(p.top[side]-p.origin[side]);
  shape.scale.set((p.w+extra)/p.width[side],crown,(p.d+extra)/p.depth[side]);
  shape.position.set(0,-p.origin[side]*crown,.018);
  shape.traverse(mesh=>{if(mesh.isMesh)mesh.material=materialFor(mesh.material,kind,dye[style]);});
  item.position.set(kind==='beret'?.022:0,p.y+lift-side*.009,p.z);
  item.rotation.set(p.pitch,kind==='beret'?.073:kind==='bucket'?-.11:-.045,p.roll);
  item.add(shape);
  if(kind==='beanie'){
    const detail=woolDetails(shape,style,p.height-side*.023);
    if(detail)item.add(detail);
  }
  return item;
}


// Bend the locks under the actual sloping rim. A horizontal fragment cut
// leaves a ring of holes on the back of braids when the head turns.
export function tuckUnderCap(kind,point){
  const p=profile[kind];
  if(!p)return '';
  const y=kind==='bucket'?.713:p.y;
  const radius=kind==='bucket'?.578:kind==='beret'?.525:.553;
  return `
    {
      vec3 hairPoint=${point};
      float level=${y} + hairPoint.x * ${p.roll} + (hairPoint.z+.07) * ${-p.pitch};
      float band=hairPoint.y-level;
      vec2 middle=vec2(0.,-.079);
      vec2 delta=hairPoint.xz-middle;
      float allowance=${radius} - .135*smoothstep(.06,.29,band);
      vec2 inside=delta*min(1.,allowance/max(.001,length(delta)));
      hairPoint.xz=middle+mix(delta,inside,smoothstep(-.204,.005,band));
      ${point}=hairPoint;
    }
  `;
}

// All stitches for a hat form one small mesh. Attach it to the actual
// front surface, so it follows both head sizes and never floats on a turn.
function woolDetails(shape,style,height){
  const vert=[],shade=[],index=[];
  const stone=new SphereGeometry(1,12,8);
  function tuft(x,y,z,w,h,d,color,angle=0,squash=0){
    const k=vert.length/3,tone=new Color(color);
    const c=Math.cos(angle),s=Math.sin(angle),pos=stone.attributes.position;
    for(let i=0;i<pos.count;i++){
      const px=pos.getX(i)*w*(1+pos.getY(i)*squash),py=pos.getY(i)*h;
      vert.push(x+c*px-s*py,y+s*px+c*py,z+pos.getZ(i)*d);
      shade.push(tone.r,tone.g,tone.b);
    }
    for(const i of stone.index.array)index.push(i+k);
  }
  const cream=0xfff3ce,gold=0xffbd43,leaf=0x609060;
  const rot=(angle,r)=>[-Math.sin(angle)*r,Math.cos(angle)*r];
  const flower=(points,r,size,tone)=>{
    for(let n=0;n<points;n++){
      const a=n*2*Math.PI/points;
      tuft(...rot(a,r),.016,size,r*.95,.018,tone,a,.1);
    }
  };
  // Build on a small plane tangent to the knit cuff, then curve its edges
  // back towards the wearer. The angle is relative to the cap, not the pose.
  if(style==='star-cap'){
    for(let n=0;n<5;n++){
      const a=(n+.08)*2*Math.PI/5;
      tuft(...rot(a,.044),.018,.037,.057,.019,gold,a,-.68);
    }
    tuft(0,0,.023,.054,.054,.021,0xffd25e);
    tuft(-.018,.019,.044,.011,.012,.005,cream);
    tuft(.139,.046,.012,.023,.023,.014,cream);
    tuft(.115,-.043,.012,.014,.014,.012,0xffcd72);
  }else if(style==='snow-knit'){
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      tuft(...rot(a,.046),.018,.012,.053,.013,0xfffcf1,a);
      for(const sign of [-1,1]){
        const [x,y]=rot(a,.062);
        tuft(x+sign*.016*Math.cos(a),y+sign*.016*Math.sin(a),.017,.009,.027,.011,0xffffff,a-sign*.88);
      }
    }
    tuft(0,0,.024,.029,.029,.019,0xf9e3a7);
  }else if(style==='honey-wool'){
    for(const d of [-1,1])tuft(d*.036,.046,.016,.033,.056,.015,cream,-d*.49);
    tuft(0,-.014,.027,.079,.048,.024,0x663921);
    tuft(-.019,-.014,.036,.015,.046,.02,0xffcb35);
    tuft(.025,-.014,.036,.015,.044,.02,0xffcb35);
    tuft(.061,-.006,.046,.009,.01,.006,cream);
  }else if(style==='berry-bonnet'){
    tuft(0,.012,.018,.048,.064,.017,leaf,.28);
    tuft(.047,.073,.019,.051,.019,.014,leaf,.41);
    for(const d of [-1,1]){
      tuft(d*.034,.02,.023,.009,.063,.011,0x486137,d*.6);
      tuft(d*.052,-.031+d*.012,.031,.045,.047,.035,0xc22f43);
      tuft(d*.052-.012,-.015+d*.012,.064,.012,.01,.004,cream);
    }
  }else{
    tuft(.077,-.034,.01,.024,.054,.018,leaf,-1.38);
    flower(6,.048,.025,0xfffcf0);
    tuft(0,0,.03,.036,.036,.026,0xe49731);
  }
  const ray=new Raycaster(new Vector3(-.255,.128,1.35),new Vector3(0,0,-1));
  shape.updateMatrixWorld(true);
  const surface=ray.intersectObject(shape,true)[0];
  if(!surface){stone.dispose();return null;}
  const normal=new Vector3(surface.point.x,.06,surface.point.z).normalize();
  const right=new Vector3(normal.z,0,-normal.x).normalize();
  const up=new Vector3().crossVectors(normal,right);
  for(let i=0;i<vert.length;i+=3){
    const x=vert[i],y=vert[i+1],z=vert[i+2]-.011-.78*x*x;
    const pt=surface.point.clone().addScaledVector(right,x).addScaledVector(up,y).addScaledVector(normal,z);
    vert[i]=pt.x;vert[i+1]=pt.y;vert[i+2]=pt.z;
  }
  if(style==='snow-knit'||style==='berry-bonnet'){
    const pale=style==='snow-knit'?0xfff7ea:0xffc0ca;
    // One continuous fleece silhouette with shallow clumps of yarn.
    const pom=new SphereGeometry(1,56,36),pos=pom.attributes.position;
    const offset=vert.length/3,tone=new Color(pale);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      const tuft=Math.sin(14*x+8*y)*Math.cos(16*y-6*z)*Math.sin(13*z-4*x);
      const nap=Math.cos(29*x-17*z)*Math.sin(34*z+23*y);
      const r=.125+.012*tuft+.006*nap,v=.96+.044*tuft+.01*nap;
      vert.push(.064+x*r,height-.042+y*r,-.12+z*r);
      shade.push(tone.r*v,tone.g*v,tone.b*v);
    }
    for(const i of pom.index.array)index.push(i+offset);
    pom.dispose();
  }
  stone.dispose();
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vert,3));
  geo.setAttribute('color',new Float32BufferAttribute(shade,3));
  geo.setIndex(index);geo.computeVertexNormals();
  const badge=new Mesh(geo,new MeshLambertMaterial({vertexColors:true}));
  badge.userData.hatDecoration=true;
  return badge;
}
