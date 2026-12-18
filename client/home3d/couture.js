import {Box3,BufferAttribute,Group,Matrix3,Mesh,Vector3} from 'three';

// Profile values are in the neutral rig frame (one unit is about 1.2 bodies).
// Each row maps a source cross-section to height, width scale, depth scale and
// depth offset. This keeps the actual collar, placket, cuff and hem in register.
function shortJacket(sleeve,depth,width,top=.517){
  return {skirt:false,leg:.106,edge:.192,sleeve,
    rows:[[0,.102,.418,.492,.014],[.18,.188,.421,.498,.014],[.33,.26,.454,.476,.012],
      [.426,.304,width,depth,.012],[.58,.36,width,.431,.012],[.72,.417,.445,.474,.011],
      [.85,.463,.438,.5,.008],[.916,.493,.424,.462,.004],[.982,top,.395,.426,0]]};
}
function shortSkirt(sleeve,depth,hem,bow=0){
  return {skirt:true,leg:.199,sleeve,edge:.204,
    rows:[[0,.149,.379,hem,.011],[.193,.234,.389,hem+.014,.010],[.34,.292,.394,.408,.007+bow],
      [.443,.327,.395,.393,.003+bow],[.61,.381,.414,depth,.003],[.787,.45,.421,.467,.004],
      [.907,.489,.409,.459,.004],[.982,.515,.377,.434,0]]};
}
const profiles={
  motom:shortJacket([.444,.365,.441,.491,.014],.407,.424,.521),
  motof:shortSkirt([.384,.417,.393,.486,.006],.422,.438),
  harborm:shortJacket([.458,.363,.418,.431,.026],.421,.433),
  harborf:shortSkirt([.385,.418,.385,.433,.026],.408,.406,.007),
  coffeem:shortJacket([.442,.366,.435,.492,.016],.439,.427),
  coffeef:shortSkirt([.387,.406,.391,.464,.012],.456,.48),
  weekendm:{
    skirt:false,leg:.107,
    rows:[[0,.102,.432,.484,.012],[.18,.185,.433,.467,.012],[.33,.269,.470,.476,.012],
      [.43,.312,.45,.445,.011],[.58,.365,.45,.45,.012],[.72,.416,.454,.48,.011],
      [.85,.467,.454,.49,.010],[.915,.49,.425,.46,.007],[.985,.518,.41,.436,.002]],
    sleeve:[.446,.361,.424,.500,.016],edge:.182,
  },
  weekendf:{
    skirt:true,leg:.195,
    rows:[[0,.158,.38,.47,.013],[.2,.235,.397,.491,.011],[.325,.286,.407,.44,.004],
      [.425,.322,.398,.394,-.005],[.588,.38,.411,.408,-.005],[.773,.45,.406,.449,.003],
      [.893,.492,.394,.462,.004],[.953,.515,.38,.453,0]],
    sleeve:[.396,.407,.380,.47,-.003],edge:.195,
  },
  academym:{
    skirt:false,leg:.107,
    rows:[[0,.104,.431,.51,.016],[.17,.184,.438,.486,.020],[.33,.266,.471,.498,.016],
      [.43,.312,.457,.444,.013],[.58,.365,.468,.453,.012],[.72,.416,.456,.483,.011],
      [.85,.466,.45,.52,.011],[.915,.491,.428,.47,.004],[.985,.516,.399,.43,0]],
    sleeve:[.456,.368,.415,.507,.022],
  },
  academyf:{
    skirt:true,leg:.206,
    rows:[[0,.15,.353,.418,.012],[.21,.238,.363,.452,.010],[.34,.289,.407,.465,.007],
      [.435,.325,.44,.446,.003],[.61,.385,.437,.459,.004],[.8,.449,.428,.47,.003],
      [.9,.486,.401,.471,.001],[.985,.515,.37,.448,0]],
    sleeve:[.402,.411,.379,.477,.019],
  },
};
const clamp=t=>Math.max(0,Math.min(t,1));
const smooth=t=>(t=clamp(t),t*t*(3-2*t));
const mix=(a,b,t)=>a+(b-a)*t;
export const patternFor=id=>profiles[id];

const waistHeights={academym:.304,academyf:.325,weekendm:.312,weekendf:.322};

export function tailor(role,source,fit,slot){
  const layer=role.layers[slot]=new Group();
  layer.scale.setScalar(role.motionScale);
  const half=slot==='studioTop'?1:slot==='studioBottom'?-1:0;
  const waist=waistHeights[fit.id]??(fit.skirt?.327:.304);
  const overlap=role.tailored.studioTop?.id===role.tailored.studioBottom?.id?0:.009;
  const frame=new Group();
  frame.add(source.clone());
  frame.rotation.y=-Math.PI/2;
  frame.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(frame,true),mid=bounds.getCenter(new Vector3());
  const {rows,sleeve}=fit;
  const [cuff,cx,sx,sz,sz0]=sleeve;
  frame.traverse(part=>{
    if(!part.isMesh)return;
    // GLB positions may be quantized. Read the decoded values into floats
    // before fitting. A cached source can be worn on two bodies at once.
    const geo=part.geometry.clone(),position=geo.getAttribute('position');
    const srcNormals=geo.getAttribute('normal'),normals=new Float32Array(position.count*3);
    const normalMatrix=new Matrix3().getNormalMatrix(part.matrixWorld);
    const adjusted=new Float32Array(position.count*3),weights=new Float32Array(position.count*2);
    const cut=half?new Float32Array(position.count):null;
    const v=new Vector3();
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(part.matrixWorld);
      const x=v.x-mid.x,ax=Math.abs(x),y=v.y-bounds.min.y,z=v.z-mid.z;
      let band=1;
      while(band<rows.length-1&&rows[band][0]<y)band++;
      const lo=rows[band-1],hi=rows[band],t=clamp((y-lo[0])/(hi[0]-lo[0]));
      const value=j=>mix(lo[j],hi[j],t);
      const y0=value(1),x0=ax*value(2),z0=z*value(3)+value(4);
      // In the upper sleeve the armpit is a continuous surface. At the
      // waist, use the gap in the geometry to keep the cardigan anchored.
      const edge=(fit.edge??(fit.skirt?.190:.170))+.30*Math.max(0,.62-y);
      const outer=smooth((ax-edge+.014)/.032);
      const arm=smooth((y-.29)/.034)*mix(outer,smooth((ax-.123)/.145),smooth((y-.595)/.22));
      const u=clamp((y-cuff)/(.823-cuff));
      const sleeveWeight=arm*(1-smooth((y-.57)/.245));
      const x1=.163+(ax-cx)*sx, y1=.319+(y-cuff)*(fit.skirt?.348:.36);
      const X=Math.sign(x)*mix(x0,x1,sleeveWeight);
      const Y=mix(y0,y1,sleeveWeight);
      const Z=mix(z0,z*sz+sz0*(1-.64*u),sleeveWeight);
      // Keep the puffed sleeves with the bodice even when a cuff dips into
      // the waist band. Put each cut at the same rig height for mixing.
      const lowerEdge=Y+.085*arm-waist;
      const yFit=half?Y+(.307-waist)*smooth(1-Math.abs(lowerEdge)/.068)*(1-arm):Y;
      adjusted.set([X,yFit,Z],i*3);
      if(cut)cut[i]=lowerEdge*half+overlap;
      v.fromBufferAttribute(srcNormals,i).applyNormalMatrix(normalMatrix);
      v.x/=mix(value(2),sx,sleeveWeight);
      v.y/=mix((hi[1]-lo[1])/(hi[0]-lo[0]),.35,sleeveWeight);
      v.z/=mix(value(3),sz,sleeveWeight);
      v.normalize().toArray(normals,i*3);
      weights.set([arm,(1-arm)*(1-smooth((Y-(fit.skirt?.176:.218))/(fit.skirt?.126:.072)))],i*2);
    }
    geo.setAttribute('position',new BufferAttribute(adjusted,3));
    geo.setAttribute('normal',new BufferAttribute(normals,3));
    geo.deleteAttribute('tangent');
    geo.setAttribute('fabricWeight',new BufferAttribute(weights,2));
    const material=part.material.clone();
    if(cut){
      const sourceIndices=geo.index;
      const count=sourceIndices?.count??position.count,indices=[];
      for(let i=0;i<count;i+=3){
        const a=sourceIndices?sourceIndices.getX(i):i;
        const b=sourceIndices?sourceIndices.getX(i+1):i+1;
        const c=sourceIndices?sourceIndices.getX(i+2):i+2;
        if(cut[a]>=0||cut[b]>=0||cut[c]>=0)indices.push(a,b,c);
      }
      geo.setIndex(indices);
      geo.setAttribute('waistCut',new BufferAttribute(cut,1));
      material.onBeforeCompile=shader=>{
        shader.vertexShader='attribute float waistCut; varying float clothHalf;\n'+shader.vertexShader.replace(
          '#include <begin_vertex>','#include <begin_vertex>\nclothHalf=waistCut;');
        shader.fragmentShader='varying float clothHalf;\n'+shader.fragmentShader.replace(
          '#include <map_fragment>','#include <map_fragment>\nif(clothHalf<0.) discard;');
      };
    }
    geo.computeBoundingBox();geo.computeBoundingSphere();
    const mesh=new Mesh(geo,material);
    mesh.userData.tailored=true;
    layer.add(mesh);
  });
  role.root.add(layer);
}
