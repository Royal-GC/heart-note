import {Box3,BufferAttribute,Group,Matrix3,Mesh,Vector3} from 'three';

// Profile values are in the neutral rig frame (one unit is about 1.2 bodies).
// Each row maps a source cross-section to height, width scale, depth scale and
// depth offset. This keeps the actual collar, placket, cuff and hem in register.
function shortSkirt(sleeve,depth,hem,bow=0){
  return {skirt:true,leg:.199,sleeve,edge:.204,
    rows:[[0,.149,.379,hem,.011],[.193,.234,.389,hem+.014,.010],[.34,.292,.394,.408,.007+bow],
      [.443,.327,.395,.393,.003+bow],[.61,.381,.414,depth,.003],[.787,.45,.421,.467,.004],
      [.907,.489,.409,.459,.004],[.982,.515,.377,.434,0]]};
}
const profiles={
  harborf:shortSkirt([.385,.418,.385,.433,.026],.408,.406,.007),
  coffeef:shortSkirt([.387,.406,.391,.464,.012],.456,.48),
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
// Individual Tripo exports fill their own bounding box. Align each waist
// with the same rig line, independently of sleeve, trouser or skirt length.
// Top: hem, collar, hem width, depth, cuff Z,
// then the midpoint of each sleeve gap at 16%, 40% and 50% of height.
const tops={
  c05:[.081,.786,.422,.348,.015,.267,.222,.212], c08:[.080,.780,.436,.331,0,.259,.222,.206],
  c09:[.016,.719,.512,.428,-.014,.281,.234,.213], c10:[.097,.846,.454,.328,-.004,.268,.229,.216],
  x02:[.165,.877,.402,.299,.032,.282,.204,.194], x04:[.081,.835,.471,.353,.092,.280,.198,.188],
  x05:[.144,.806,.389,.305,.017,.293,.200,.192], x06:[.171,.861,.474,.392,.011,.310,.233,.212],
};
// Bottom: waistband width and depth, hem height in rig space, skirt.
const bottoms={
  ck02:[.705,.437,.174], ck03:[.501,.371,.087], ck05:[.552,.465,.120],
  ck08:[.633,.489,.161], ck09:[.597,.392,.173],
  xk01:[.548,.513,.152,true], xk02:[.566,.413,.169,true],
  xk04:[.618,.476,.177,true], xk05:[.513,.387,.127],
  xk06:[.542,.538,.159,true], xk07:[.574,.526,.171,true],
  xk08:[.602,.495,.171], xk09:[.485,.346,.126], xk10:[.515,.432,.153,true],
};
export function patternFor(id,slot){
  if(slot==='studioTop'&&Object.hasOwn(tops,id))return {top:tops[id]};
  if(slot==='studioBottom'&&Object.hasOwn(bottoms,id)){
    const bottom=bottoms[id],skirt=!!bottom[3];
    return {bottom,skirt,leg:bottom[2]+(skirt?.009:.015)};
  }
  // These are the approved independent pieces. The unused half of a
  // source model must never be made into an equipable or renderable option.
  if((slot==='studioTop'&&['harborf','coffeef'].includes(id))||
      (slot==='studioBottom'&&id==='academyf'))return profiles[id];
  return null;
}

const waistHeights={academyf:.325};

export function tailor(role,source,fit,slot){
  const layer=role.layers[slot]=new Group();
  layer.scale.setScalar(role.motionScale);
  const half=slot==='studioTop'?1:-1;
  const waist=waistHeights[fit.id]??.327;
  const overlap=.019;
  const frame=new Group();
  frame.add(source.clone());
  frame.rotation.y=-Math.PI/2;
  frame.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(frame,true),mid=bounds.getCenter(new Vector3());
  const sourceFrame=source.userData.tailoringFrame;
  // Independent extracts preserve their original fit registration, even
  // after the unused source geometry is no longer part of their GLB.
  if(sourceFrame){
    bounds.min.y=sourceFrame[0];mid.x=sourceFrame[1];mid.z=sourceFrame[2];
  }
  const {rows,sleeve}=fit;
  const [cuff,cx,sx,sz,sz0]=sleeve||[];
  const height=bounds.max.y-bounds.min.y;
  frame.traverse(part=>{
    if(!part.isMesh)return;
    // GLB positions may be quantized. Read the decoded values into floats
    // before fitting. A cached source can be worn on two bodies at once.
    const geo=part.geometry.clone(),position=geo.getAttribute('position');
    const srcNormals=geo.getAttribute('normal'),normals=new Float32Array(position.count*3);
    const normalMatrix=new Matrix3().getNormalMatrix(part.matrixWorld);
    const adjusted=new Float32Array(position.count*3),weights=new Float32Array(position.count*2);
    const cut=new Float32Array(position.count);
    const v=new Vector3();
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(part.matrixWorld);
      const x=v.x-mid.x,ax=Math.abs(x),y=v.y-bounds.min.y,z=v.z-mid.z;
      if(fit.top||fit.bottom){
        let X,Y,Z,arm=0,leg=0,dx,dy,dz;
        if(fit.top){
          const [hem,collar,width,depth,cuffZ,outer,middle,inner]=fit.top;
          // Blend to the sleeve frame only outside the torso. The same
          // continuous weight drives the shoulder and elbow while moving.
          const level=y/height;
          const edge=level<.4?mix(outer,middle,clamp((level-.16)/.24)):mix(middle,inner,clamp((level-.4)/.10));
          arm=mix(smooth((ax-edge+.019)/.038),smooth((ax-.125)/.16),smooth((level-.39)/.32));
          // Raised pockets and the curved hem of the hoodie sit forward of the arm.
          if(fit.id==='x04')arm*=smooth((level-.22)/.15)+
            (1-smooth((level-.22)/.15))*smooth((ax-.249)/.037);
          const sleeveFit=arm*(1-smooth((level-.40)/.42));
          dx=.181/width;dy=.214/(collar-hem);dz=.148/depth;
          X=Math.sign(x)*mix(ax*dx,.162+(ax-.411)*.402,sleeveFit);
          Y=mix(.293+(y-hem)*dy,.311+y*.333,sleeveFit);
          const back=fit.id==='x04'?.023:fit.id==='x02'?.014:0;
          Z=mix(z*dz+.011-back*(1-smooth((level-.5)/.24)),(z-cuffZ)*.401+.024,sleeveFit);
          dx=mix(dx,.402,sleeveFit);dy=mix(dy,.333,sleeveFit);dz=mix(dz,.401,sleeveFit);
        }else{
          const [width,depth,hem]=fit.bottom;
          dx=.151/width;dy=(.339-hem)/height;dz=.124/depth;
          // Keep the high waistband under the shirt without narrowing the hem.
          Y=hem+y*dy;
          const tuck=smooth((Y-.286)/.041);
          dx*=1-.08*tuck;dz*=1-.13*tuck;
          X=x*dx;Z=z*dz+.011;
          leg=1-smooth((Y-(fit.skirt?.176:.216))/(fit.skirt?.126:.072));
        }
        adjusted.set([X,Y,Z],i*3);
        v.fromBufferAttribute(srcNormals,i).applyNormalMatrix(normalMatrix);
        v.set(v.x/dx,v.y/dy,v.z/dz).normalize().toArray(normals,i*3);
        weights.set([arm,leg],i*2);
        continue;
      }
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
      const yFit=Y+(.313-waist)*smooth(1-Math.abs(lowerEdge)/.068)*(1-arm);
      adjusted.set([X,yFit,Z],i*3);
      cut[i]=lowerEdge*half+overlap;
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
    if(rows){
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
