import * as THREE from 'three';

export const slots = ['knit', 'pants', 'sock', 'sneaker', 'shirt', 'pinafore', 'mary-jane'];
const colors = {
  cherry:[1.5,.36,.51], violet:[1.19,.96,1.55], honey:[1.83,1.12,.61],
  sky: [.94, .96, 1.29],
  rose: [1.60, .78, .81],
  oat: [1.61, 1.34, .99],
  mint: [.70, 1.23, 1.05],
};

// All tests use the standing body's unmodified rest positions. These uniforms
// remain local to the wearer. They never affect the animated rig or another role.
export function prepareWardrobe(role) {
  const fit = role.knitFit;
  role.layers = {};
  role.worn = new Set();
  role.dye = { value: new THREE.Vector3() };
  role.flags = { value: new THREE.Vector4() };
  role.extra = { value: new THREE.Vector3() };
  const placement = new THREE.Object3D();
  place(placement, fit.fitted);
  placement.updateMatrix();
  const inverse = placement.matrix.clone().invert();
  place(placement, fit.shirt);
  placement.updateMatrix();
  const shirtInverse = placement.matrix.clone().invert();
  role.shirtToDress = { value: placement.matrix.clone() };
  place(placement, fit.pinafore);
  placement.updateMatrix();
  const dressInverse = placement.matrix.clone().invert();
  role.shirtToDress.value.premultiply(dressInverse);
  role.body.updateWorldMatrix(true, true);
  const rootInverse = role.root.matrixWorld.clone().invert();
  const {studioTop,studioBottom}=role.tailored;
  role.body.traverse(mesh => {
    if (!mesh.isMesh) return;
    const toBody = rootInverse.clone().multiply(mesh.matrixWorld);
    const material = mesh.material;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        studioCuff: { value:studioTop?.cuff||0 },
        softShorts: { value:studioBottom?.shorts?1:0 },
        studioMask: { value:new THREE.Vector4(studioBottom?.leg||0,role.motionScale,
          studioTop? .299:0,studioBottom? .314:0) },
        outerLayer: { value: role.outer ? 1 : 0 }, toBody: { value: toBody }, toKnit: { value: inverse }, clothes: role.flags,
        toShirt: { value: shirtInverse }, toDress: { value: dressInverse }, extra: role.extra,
        shoeEdge: { value: fit['mary-jane'].position[1] + fit['mary-jane'].scale * .015 },
        // The cutoff points overlap the trim by a fraction of its width.
        trouserScale: { value: fit.pants.scale },
        edges: { value: new THREE.Vector4(
          fit.pants.position[1] + fit.pants.scale * .465,
          fit.pants.position[1] - fit.pants.scale * .475,
          fit.sock.position[1] + fit.sock.scale * .406,
          fit.sneaker.position[1] + fit.sneaker.scale * .067,
        ) },
      });
      shader.vertexShader = `
        uniform mat4 toBody, toKnit;
        varying vec3 bodyPoint, knitPoint;
      ` + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        bodyPoint = (toBody * vec4(position, 1.0)).xyz;
        knitPoint = (toKnit * vec4(bodyPoint, 1.0)).xyz;
      `);
      shader.fragmentShader = `
        uniform vec4 studioMask;
        uniform float studioCuff;
        uniform float softShorts;
        uniform vec4 clothes, edges;
        uniform mat4 toShirt, toDress;
        uniform vec3 extra;
        uniform float shoeEdge, outerLayer;
        uniform float trouserScale;
        varying vec3 bodyPoint, knitPoint;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        if (studioMask.x > 0. || studioMask.z > 0.) {
          vec3 p=bodyPoint/studioMask.y;
          float ax=abs(p.x);
          float arm=dot(vec2(ax-.077,.457-p.y),vec2(.53,.848));
          // Only the new long sleeves extend below the original wrist mask.
          float neck = .492;
          if (studioCuff > 0.) {
            neck = mix(.507, .480 + .012*smoothstep(.0,.038,ax), smoothstep(.0,.021,p.z));
          }
          float edgeY = studioCuff + .008 + .29*(ax-.165) + .10*(p.z-.025);
          bool shortSleeve = studioCuff > .35;
          bool sleeve = !shortSleeve && studioCuff > 0. && ax > .102 && p.y > edgeY && p.y < .39;
          bool upper = shortSleeve ? (ax < .084 || arm < .069) : (ax < .102 || (p.y > .295 && arm < .156));
          bool top = studioMask.z > 0. && p.y > studioMask.z &&
            (p.y < neck || ax > .038) && upper;
          bool bottom = studioMask.x > 0. && p.y > studioMask.x && p.y < studioMask.w && ax < .102;
          if(top || bottom || sleeve) discard;
          if(shortSleeve && ax > .082 && p.y > .332)
            diffuseColor.rgb *= mix(.69,1.,smoothstep(.067,.098,arm));
          if(softShorts > .5 && p.y < .205)
            diffuseColor.rgb *= mix(1.,.79,smoothstep(.126,studioMask.x,p.y));
        }
        if (abs(bodyPoint.x) < 0.098) {
          float y = bodyPoint.y;
          if (clothes.y > 0.5 && y > edges.y) {
            // Taper the visible skin into the belt when the top is removed.
            float side = smoothstep(.19, .30, abs(bodyPoint.x) / trouserScale);
            float belt = y - edges.x + .065 * (bodyPoint.z - .015);
            if (belt < .024 * side) discard;
            diffuseColor.rgb *= mix(.71, 1.0, smoothstep(.0, .025, belt));
          }
          if (clothes.z > 0.5 && y < edges.z) discard;
          if (clothes.w > 0.5 && y < edges.w) discard;
          if (extra.z > 0.5 && y < shoeEdge) discard;
          if (extra.y > 0.1) {
            vec3 d = (toDress * vec4(bodyPoint, 1.0)).xyz;
            if (extra.y < .5 ? (d.y > .079 && d.y < .401) : (d.y > .04 && d.y < .625)) discard;
          }
        }
        if (extra.x > .5) {
          vec3 q = (toShirt * vec4(bodyPoint, 1.0)).xyz;
          float s = abs(q.z);
          if (q.y < .271 || s > .096) {
            float cuff = max(.52*s + .02*q.x - .435, -.58*s + .055 + .19*abs(q.x)) - q.y;
            float edge = s > .268 ? cuff : -q.y - .343;
            if (edge < 0.) discard;
            diffuseColor.rgb *= mix(.55, 1., smoothstep(0., .045, edge));
          }
        }
        if (clothes.x > 0.5) {
          // The source GLB faces +X. Two mirrored oblique planes follow the
          // sleeve ends and a horizontal plane follows the ribbed hem.
          float side = abs(knitPoint.z);
          // New exports are anchored at their bottom edge. No vertex changes
          // are made to fit the sleeve: hide only the skin covered by fabric.
          bool fitted = outerLayer > .5;
          bool neck = fitted ? (knitPoint.y > .594 + .028 * smoothstep(.025,.072,side) && side < .068) : (knitPoint.y > .277 && side < .101);
          if (!neck) {
            float cuff = 0.56 * side + 0.311 * knitPoint.x - knitPoint.y - 0.5315;
            float hem = -knitPoint.y - 0.313;
            if(fitted) {
              cuff = .54 * side + .225 * knitPoint.x - knitPoint.y - .208;
              hem = .010 - knitPoint.y;
            }
            float edge = side > 0.27 ? cuff : hem;
            if (edge < 0.0) discard;
            diffuseColor.rgb *= mix(0.44, 1.0, smoothstep(0.0, 0.04, edge));
            if (!gl_FrontFacing) diffuseColor.rgb *= 0.51;
          }
        }
      `);
    };
  });
}

function place(object, fit, side = 1) {
  object.rotation.set(fit.pitch ?? 0, -Math.PI / 2, 0);
  object.position.fromArray(fit.position);
  object.position.x *= side;
  object.scale.setScalar(fit.scale);
}

// Each foot uses a complete copy of the original single item. Only the
// materials are instanced per wearer. Meshes and texture maps stay shared.
export function addLayer(role, slot, source) {
  const layer = new THREE.Group();
  const pair = slot === 'sock' || slot === 'sneaker' || slot === 'mary-jane';
  const item = source.clone();
  item.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.material = mesh.material.clone();
    mesh.material.customProgramCacheKey = () => 'studio-' + slot;
    mesh.material.onBeforeCompile = shader => {
      shader.uniforms.clothes = role.flags;
      shader.uniforms.extra = role.extra;
      shader.uniforms.shirtToDress = role.shirtToDress;
      shader.uniforms.dye = role.dye;
      const g=role.g;
      const style=slot==='bib'?'pinafore':slot;
      const design=role.single?g.dress:slot==='bib'?role.legacyBib:slot==='pinafore'?role.legacySkirt||g.bottom:slot==='pants'?g.bottom:g.top;
      const ids={knit:['night-varsity','sage-varsity','berry-varsity','peach-hoodie'],shirt:['navy-sailor'],
        pants:['ice-jeans','cocoa-cords'],pinafore:['tartan-dress','sky-dress','berry-dress','check-skirt','sea-pleats','plum-pleats'],
        sneaker:['varsity-canvas'],'mary-jane':['cocoa-shoes','blush-steps']};
      shader.uniforms.pattern={value:(ids[style]||[]).indexOf(['mary-jane','sneaker'].includes(slot)?g.shoes:design)+1};
      shader.uniforms.pinaforeHalf={value:slot==='bib'||slot==='shirt'&&role.legacyBib?1:slot==='pinafore'&&role.legacySkirt?-1:0};
      shader.vertexShader = 'varying vec3 itemPoint;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nitemPoint = position;');
      const details = {
        outer: `
          // Select only the dyed fabric. Preserve the original embroidered
          // patches, laces, binding, snap fasteners and sleeve highlights.
          if(pattern>3.5){
            vec3 tone=diffuseColor.rgb;
            float cloth=smoothstep(.25,.70,(tone.r-tone.b)/max(.044,tone.r));
            vec3 peach=vec3(1.03*tone.r,.32*tone.r+.17*tone.g,.278*tone.r+.25*tone.g);
            diffuseColor.rgb=mix(tone,peach,cloth);
          }else if(pattern>.5){
            vec3 tone=diffuseColor.rgb;
            float fabric=smoothstep(.012,.18,(tone.g-tone.r)/max(.025,tone.g));
            vec3 dye=pattern>2.5?vec3(4.1,.62,1.24):pattern>1.5?vec3(2.24,4.62,3.34):vec3(.36,.81,1.88);
            diffuseColor.rgb=mix(tone,dye*tone.g,fabric);
          }
        `,
        knit: `
          // Preserve the warm bear pin and the baked cable-knit highlights.
          float wool = smoothstep(0.0, 0.026, diffuseColor.b - diffuseColor.r);
          float lightness = dot(diffuseColor.rgb, vec3(.23, .60, .17));
          diffuseColor.rgb = mix(diffuseColor.rgb, lightness * dye * 1.23, wool);
          diffuseColor.rgb *= mix(1.0, .83, smoothstep(.21, .32, itemPoint.y));
        `,
        pants: `
          if (clothes.x > .5) diffuseColor.rgb *= 1.0 - .36 * smoothstep(.10, .25, itemPoint.y);
          diffuseColor.rgb *= vec3(.94, 1.03, 1.16);
          if(pattern>.5){
            float tone=clamp(dot(diffuseColor.rgb,vec3(.55,1.05,.4)),.13,1.13);
            float fold=smoothstep(-.39,-.36,itemPoint.y);
            vec3 wool=vec3(.39,.164,.084)*(1.+.144*cos(itemPoint.z*312.));
            vec3 blue=vec3(.235,.47,.76)*(1.+.056*cos((itemPoint.y+itemPoint.z)*437.));
            diffuseColor.rgb=tone*mix(pattern>1.5?vec3(.72,.38,.21):vec3(.66,.82,.93),pattern>1.5?wool:blue,fold);
          }
        `,
        sock: 'if ((clothes.w > .5 || extra.z > .5) && itemPoint.y < -.10) discard;',
        shirt: `
          if (abs(clothes.x) > .5) {
            bool collar = itemPoint.y > .245 + .056 * smoothstep(.065,.146,abs(itemPoint.z))
              && abs(itemPoint.z) < .144;
            bool tail = itemPoint.y < -.313 && abs(itemPoint.z) < .222;
            if (!collar && !tail) discard;
          }
          if (extra.y > .1 && extra.y < .5 && itemPoint.y < -.205 && abs(itemPoint.z)<.27) discard;
          if (pinaforeHalf>.5 && itemPoint.y < -.20 && abs(itemPoint.z)<.26) discard;
          if (extra.y > .5) {
            vec3 d = (shirtToDress * vec4(itemPoint, 1.0)).xyz;
            float underArm = smoothstep(.53, .72, d.y);
            float waist = .26 - .073 * underArm;
            if (d.y < .646 && abs(d.z) < waist) discard;
          }
          diffuseColor.rgb *= vec3(.98, 1.06, 1.18);
          if(pattern>.5){
            float y=itemPoint.y;
            float band=abs(fract((y+.12)*8.)-.5);
            vec3 navy=vec3(.042,.114,.242);
            float stripes=1.-smoothstep(.13,.154,band);
            if(y>.131)stripes=0.;
            if(y>.25)stripes=1.;
            diffuseColor.rgb*=mix(vec3(1.),navy,stripes);
          }
        `,
        pinafore: `
          // The top hem overlaps the waist of separate pants and skirts.
          // Preserve the complete top edge of the older skirt model.
          if ((pinaforeHalf>.5&&itemPoint.y<.413) || (pinaforeHalf<-.5&&itemPoint.y>.515)) discard;
          if (pattern>3.5) {
            // Keep the woven waistband in front of tucked tops. Fade the
            // layer priority below the waist to preserve the depth of the pleats.
            gl_FragDepth = gl_FragCoord.z - .0033 * smoothstep(.216,.35,itemPoint.y);
            // Keep the original flannel's tonal variation, piping and lace.
            vec3 plaid=diffuseColor.rgb;
            float dyeAmount=smoothstep(.045,.34,(plaid.r-plaid.g)/max(.03,plaid.r));
            if(pattern>5.5) diffuseColor.rgb=mix(plaid,vec3(.54*plaid.r,.51*plaid.g+.033*plaid.r,.265*plaid.r+.56*plaid.b),dyeAmount);
            else if(pattern>4.5) diffuseColor.rgb=mix(plaid,vec3(.077*plaid.r+.6*plaid.b,.221*plaid.r+.59*plaid.g,.426*plaid.r+.72*plaid.b),dyeAmount);
          } else {
            // Keep the bib and straps over the blouse in the orthographic viewer.
            // Restrict the bias to the bodice; the skirt keeps its own depth.
            float bib = smoothstep(.50, .61, itemPoint.y) * (1.0 - smoothstep(.948,1.02,itemPoint.y));
            float atNeck = smoothstep(.71,.82,itemPoint.y)*(1.-smoothstep(.036,.102,abs(itemPoint.z)));
            gl_FragDepth = gl_FragCoord.z - bib * .0033 * (1. - atNeck);
            diffuseColor.rgb *= vec3(.89,.97,1.19);
            if(pattern>.5){
              float light=clamp(dot(diffuseColor.rgb,vec3(.6,.89,.32)),.12,1.22);
              vec3 milk=vec3(1.,.88,.68);
              vec3 fabric=vec3(.081,.334,.29);
              vec2 uv=vec2(atan(itemPoint.z,itemPoint.x)/6.2831853,itemPoint.y);
              if(pattern<1.5){
                vec2 f=abs(fract(uv*vec2(14.,6.))-.5);
                fabric*=1.-.6*(1.-smoothstep(.105,.13,min(f.x,f.y)));
                if(min(abs(f.x-.29),abs(f.y-.29))<.024)fabric=mix(fabric,milk,.67);
              }else if(pattern<2.5){
                fabric=vec3(.25,.58,.88);
                float row=floor(uv.y*7.);
                vec2 f=fract(uv*vec2(16.,7.)+vec2(.5*mod(row,2.),0.))-.5;
                if(length(f)<.148)fabric=milk;
              }else{
                fabric=vec3(.958,.233,.318);
                float line=uv.y+.013*cos(uv.x*75.4);
                if(abs(line-.15)<.019 || abs(line-.226)<.009)fabric=milk;
              }
              if(itemPoint.y<.087 || abs(itemPoint.y-.507)<.018)fabric=milk;
              diffuseColor.rgb=light*fabric;
            }
          }
        `,
        'mary-jane': `
          if(pattern>.5){
            float tone=clamp(dot(diffuseColor.rgb,vec3(.87,1.7,.94)),.19,1.26);
            diffuseColor.rgb=tone*(pattern>1.5?vec3(1.,.413,.35):vec3(.341,.125,.052));
            if(itemPoint.y<-.18)diffuseColor.rgb=vec3(.19,.083,.039);
            if(itemPoint.x>.27&&abs(itemPoint.y-.046)<.025)diffuseColor.rgb=tone*vec3(1.,.72,.36);
          }
        `,
        sneaker: `
          float ink = smoothstep(.0, .035, diffuseColor.b - diffuseColor.r);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.g * dye, ink);
          if(pattern>.5){
            float tone=clamp(dot(diffuseColor.rgb,vec3(.75,1.2,.535)),.29,1.18);
            vec3 navy=vec3(.045,.149,.31);
            if(itemPoint.y<-.132 || itemPoint.x>.291 || abs(itemPoint.x+.6*itemPoint.y)<.048)navy=vec3(1.,.876,.683);
            diffuseColor.rgb=tone*navy;
          }
        `,
      };
      shader.fragmentShader = 'uniform float pattern, pinaforeHalf; uniform vec4 clothes; uniform vec3 dye, extra; uniform mat4 shirtToDress; varying vec3 itemPoint;\n' +
        shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + (slot==='knit' && role.outer ? details.outer : details[style]));
    };
  });
  for (const side of pair ? [1, -1] : [1]) {
    const copy = side === 1 ? item : item.clone();
    place(copy, slot === 'knit' ? role.knitFit.fitted : role.knitFit[slot], side);
    layer.add(copy);
  }
  layer.visible = false;
  role.layers[slot] = layer;
  role.root.add(layer);
}

export function dress(role, fitMode, bare) {
  role.dye.value.fromArray(colors[role.color]);
  for (const [index, slot] of slots.entries()) {
    const worn = !bare && !role.playing && role.worn.has(slot) && !!role.layers[slot];
    const flag = !worn ? 0 : slot === 'knit' && fitMode === 'original' ? -1 : 1;
    if (index < 4) role.flags.value.setComponent(index, flag);
    else role.extra.value.setComponent(index - 4, flag);
    const layer = role.layers[slot];
    if (!layer) continue;
    layer.visible = worn;
    if (slot === 'knit' && worn) place(layer.children[0], role.knitFit[fitMode]);
  }
  if(role.layers.bib)role.layers.bib.visible=!bare&&role.worn.has('bib');
}
