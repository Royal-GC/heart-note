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
// These shirts have a continuous torso and sleeve head. Match the rest
// shoulder slope independently from the cuff and keep trim on the torso.
function raglan(x,y,z,level) {
  const ax=Math.abs(x);
  const seam=.285-.072*smooth((level-.46)/.34);
  const arm=smooth((level-.383)/.093)*smooth((ax-seam+.046)/.115);
  const dx=.266+.026*smooth((level-.17)/.54)+.031*arm;
  const dy=.292;
  const dz=.288+.063*smooth((level-.14)/.55);
  const X=x*dx,Y=.25+y*dy-.014*arm+.004*smooth((level-.71)/.29);
  const Z=z*dz+mix(.020,.009,smooth((level-.14)/.68))+.008*arm;
  return [X,Y,Z,arm,dx,dy,dz];
}
function vest(x,y,z,level,arm){
  const cap=smooth((level-.40)/.38);
  const dx=mix(.352+.065*cap,.413-.023*smooth((level-.08)/.31),arm);
  const dy=.36,dz=mix(.356+.029*cap,.416,arm);
  const X=x*dx,Y=.268+y*dy+.020*arm*(1-cap);
  const Z=mix(z*dz+.014,(z+.036)*dz+.024*(1-cap),arm);
  return [X,Y,Z,arm,dx,dy,dz];
}
function bunny(x,y,z,level,weight,skirt){
  const ax=Math.abs(x);
  const seam=.288-.086*smooth((level-.53)/.29);
  const arm=smooth((level-.463)/.103)*smooth((ax-seam+.024)/.121);
  const upper=smooth((level-.17)/.54);
  const cap=smooth((level-.62)/.18);
  const dx=.229+.018*upper+(.054-.049*cap)*arm;
  const dy=.316,dz=.24+.038*upper;
  const X=x*dx,Y=.255+y*dy-.021*arm;
  const Z=z*dz+mix(.015,.006,upper);
  // Lift the pocket with the hem when worn with a high-waisted skirt.
  const tuck=skirt?(1-arm)*(1-smooth((Y-.285)/.162)):0;
  return [X*(1-.216*tuck),Y+.061*tuck,Z*(1-.183*tuck),arm,dx,dy,dz];
}
function cardigan(x,y,z,level,arm){
  const cap=smooth((level-.36)/.47);
  const dx=mix(.399+.026*cap,.377-.024*smooth((level-.09)/.23),arm);
  const dy=.378,dz=mix(.38,.41,arm);
  const collar=smooth((level-.78)/.18)*(1-smooth((Math.abs(x)-.096)/.091));
  const X=x*dx*(1-.165*collar),Y=.259+y*dy+.032*arm*(1-cap);
  const Z=mix(z*dz+.016,z*dz+.020*(1-cap)+.003*cap,arm);
  return [X,Y,Z,arm,dx,dy,dz];
}
const newTops={
  c13:{draft:raglan,cuff:.392},
  c14:{draft:vest,cuff:.296},
  x13:{draft:bunny,cuff:.394},
  x14:{draft:cardigan,cuff:.299},
};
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
// Fit the garment in the unposed frame. Keep sleeve and bodice lengths
// separate, so the cuffs land on the wrists even for a short jacket.
// [hem, cuff, collar, shoulder, upper sleeve, elbow, forearm, wrist]
// First three entries are heights. The five width ratios follow the
// original knit (Chao) and blouse (Xuan) from shoulder to wrist.
const outlines={
  c05:[.271,.270,.521, .96,.94,.97,1.04,1.085],
  c08:[.272,.271,.521, .98,.895,.925,1.02,1.09],
  c09:[.272,.273,.525, 1.04,.92,.935,1.025,1.08],
  c10:[.272,.274,.520, .96,.864,.916,.995,1.075],
  x02:[.292,.294,.520, .82,.849,.933,.97,.98],
  x04:[.289,.294,.520, .99,.89,.92,.96,.965],
  x05:[.294,.291,.520, .76,.865,.91,.954,.972],
  x06:[.293,.292,.520, .86,.85,.90,.962,.98],
};
// Shoulder reach, lift and optional sleeve height at 54% of the pattern.
// For a fitted sleeve, distribute the lift over its original length. Measuring
// from the compressed underarm instead can fold the sleeve back on itself.
const shoulders={
  c05:[.009,.020], c08:[.011,.018], c09:[.012,.023], c10:[.008,.017,.437],
  x02:[.016,.008,.440], x04:[.009,.035], x05:[.009,.006], x06:[.017,.006,.427],
};
function armScale(row,height){
  const t=clamp((.474-height)/.164)*4;
  const i=Math.min(3,Math.floor(t));
  return mix(row[3+i],row[4+i],t-i);
}
// Waistband width and depth, fitted hem height, hip and hem widths
// relative to the draft, and whether the fabric drapes as one skirt.
const bottoms={
  ck13:[.647,.529,.16,.89,.97],
  ck14:[.642,.492,.155,.86,.90],
  xk13:[.61,.495,.16,.805,.837],
  xk14:[.514,.387,.154,.99,1.02,true],
  ck02:[.705,.437,.168,.92,.95], ck03:[.501,.371,.084,.81,.90],
  ck05:[.552,.465,.112,.82,.84], ck08:[.633,.489,.156,.84,.90],
  ck09:[.597,.392,.167,.83,.85],
  xk01:[.548,.513,.157,.98,1.02,true], xk02:[.566,.413,.159,.99,1.04,true],
  xk04:[.618,.476,.165,1.0,1.08,true], xk05:[.513,.387,.122,.80,.77],
  xk06:[.542,.538,.157,.97,1.01,true], xk07:[.574,.526,.159,.97,1.05,true],
  xk08:[.602,.495,.166,.90,.93], xk09:[.485,.346,.118,.79,.74],
  xk10:[.515,.432,.158,.96,.98,true],
};
export function patternFor(id,slot){
  if(slot==='studioTop'&&Object.hasOwn(newTops,id))return newTops[id];
  if(slot==='studioTop'&&Object.hasOwn(tops,id))return {top:tops[id],cuff:outlines[id][1]};
  if(slot==='studioBottom'&&Object.hasOwn(bottoms,id)){
    const bottom=bottoms[id],skirt=!!bottom[5];
    const shorts=['ck13','ck14','xk13'].includes(id);
    return {bottom,skirt,shorts,leg:bottom[2]+(shorts?.03:skirt?.009:.015)};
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
  const skirt=role.tailored.studioBottom?.skirt||role.worn.has('pinafore');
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
      if(fit.draft||fit.top||fit.bottom){
        let X,Y,Z,arm=0,leg=0,dx,dy,dz;
        if(fit.draft){
          [X,Y,Z,arm,dx,dy,dz]=fit.draft(x,y,z,y/height,geo.getAttribute('_sleeve')?.getX(i),skirt);
        }else if(fit.top){
          const [hem,collar,width,depth,cuffZ,outer,middle,inner]=fit.top;
          // Blend to the sleeve frame only outside the torso. The same
          // continuous weight drives the shoulder and elbow while moving.
          const level=y/height;
          let edge=level<.4?mix(outer,middle,clamp((level-.16)/.24)):mix(middle,inner,clamp((level-.4)/.10));
          // The hoodie pocket projects beyond the sleeve gap at the waist.
          // Trace its curved side seam so lifting the sleeve leaves the pocket in place.
          if(fit.id==='x04')edge=level<.22?mix(.270,.256,clamp((level-.12)/.10)):
            level<.28?mix(.256,.238,(level-.22)/.06):mix(.238,.186,clamp((level-.28)/.14));
          const seam=(fit.id==='x04'||fit.id==='c09') ? .009 : .019;
          arm=mix(smooth((ax-edge+seam)/(2*seam)),smooth((ax-.125)/.16),smooth((level-.39)/.32));
          const sleeveFit=arm*(1-smooth((level-.40)/.42));
          const profile=outlines[fit.id];
          const [hemY,wrist,neck]=profile;
          dx=(role.id==='chao'?.181:.169)/width;dy=(neck-hemY)/(collar-hem);dz=(role.id==='chao'?.148:.146)/depth;
          const [reach,lift,sleeveHeight]=shoulders[fit.id];
          const sleeveY=((sleeveHeight??.457)-wrist)/(.54*height);
          const wristBlend=1-smooth((level-.068)/.176);
          const fold=role.id==='chao'?wristBlend:0;
          const cuffX=.406+fold*.028;
          const cuffD=.43+wristBlend*.086;
          const side=mix(ax*dx,.162+(ax-.411)*cuffX,sleeveFit);
          // Sample the unaltered pattern before extending the sleeve or hem.
          const restHeight=mix(.293+(y-hem)*.214/(collar-hem),.311+y*.333,sleeveFit);
          const armInset=mix(1,armScale(profile,restHeight),smooth((side-.045)/.068));
          X=Math.sign(x)*side*armInset;
          Y=mix(hemY+(y-hem)*dy,wrist+y*sleeveY,sleeveFit);
          // Bring the inner edge of the neckline up to the original short neck.
          const collarBlend=(1-smooth((ax-.055)/.141))*smooth((Y-.429)/.077);
          Y+=collarBlend*(fit.id==='x04'?.022:.016);
          // The front of a low neckline rests just under the chin.
          if(fit.id[0]==='x')Y+=.016*collarBlend*smooth((z+.06)/.16);

          // Carry the shoulder out to the sleeve head. Leave the neckline
          // and cuff in place, blending continuously down to the forearm.
          const span=Math.abs(X);
          const ramp=smooth((level-.28)/.52);
          const hood=fit.id==='x04';
          const rise=hood?smooth((span-.055)/.04):smooth((span-.033)/.061);
          const cap=hood?smooth((Y-.383)/.058):smooth((Y-.371)/.109);
          X+=Math.sign(x)*smooth((span-.044)/.055)*reach*ramp;
          Y+=lift*rise*(sleeveHeight?ramp:cap);
          const back=fit.id==='x04'?.023:fit.id==='x02'?.014:0;
          Z=mix(z*dz+.011-back*(1-smooth((level-.5)/.24)),(z-cuffZ)*cuffD+.029+.004*fold,sleeveFit);
          dx=mix(dx,cuffX,sleeveFit)*armInset;dy=mix(dy,sleeveY,sleeveFit);dz=mix(dz,cuffD,sleeveFit);
        }else{
          const [width,depth,hem,hip,cuffWidth]=fit.bottom;
          dx=.151/width;dy=(.339-hem)/height;dz=.124/depth;
          // Keep the high waistband under the shirt without narrowing the hem.
          Y=hem+y*dy;
          const tuck=smooth((Y-.286)/.041);
          // The sash on CK09 sits further forward than a flat waistband.
          const underHem=fit.id==='ck09'?smooth((Y-.242)/.055):smooth((Y-.266)/.052);
          const taper=mix(hip,cuffWidth,smooth((.224-Y)/(.224-hem)));
          dx*=(1-.08*tuck)*mix(taper,1,tuck);
          dz*=(1-.29*underHem)*mix(.65+.35*taper,1,tuck);
          X=x*dx;Z=z*dz+.011;
          // The original shirt has a much flatter, lower tail at the back.
          // Tuck just the rear rise inside it without changing either leg.
          if(fit.shorts&&!role.tailored.studioTop){
            const tail=smooth((Y-.195)/.048)*(1-smooth((Y-.284)/.043));
            const back=tail*smooth((.04-Z)/.071);
            X*=1-.08*back;
            Z+=(.036-Z)*.31*back;
          }
          leg=1-smooth((Y-(fit.skirt?.176:.196))/(fit.skirt?.126:.079));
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
      // Only tuck the academy belt when one of the longer new tops covers it.
      const belt=fit.id==='academyf'&&role.tailored.studioTop?.top?smooth((yFit-.257)/.043):0;
      adjusted.set([X*(1-.12*belt),yFit,Z*(1-.38*belt)],i*3);
      cut[i]=lowerEdge*half+overlap;
      v.fromBufferAttribute(srcNormals,i).applyNormalMatrix(normalMatrix);
      v.x/=mix(value(2),sx,sleeveWeight);
      v.y/=mix((hi[1]-lo[1])/(hi[0]-lo[0]),.35,sleeveWeight);
      v.z/=mix(value(3),sz,sleeveWeight);
      v.normalize().toArray(normals,i*3);
      weights.set([arm,(1-arm)*(1-smooth((Y-(fit.skirt?.176:.218))/(fit.skirt?.126:.079)))],i*2);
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
