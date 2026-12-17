import * as THREE from 'three';

// Measured alpha bounds in the original GLB base-color maps, in glTF UV order.
// The two sets have different amounts of transparent padding, especially the lips.
const crops = {
  eyes:  { round:[.25,.75,.503,.365,.82], joy:[.25,.75,.501,.38,1.07], chao:[.25,.75,.504,.391,.775], xuan:[.25,.75,.504,.391,.775], oldchao: [.201, .800, .528, .291, .748], oldxuan: [.201, .792, .497, .308, .726] },
  brows: { chao:[.25,.75,.472,.391,.39], xuan:[.25,.75,.472,.391,.39], oldchao: [.169, .831, .507, .254, .677], oldxuan: [.164, .838, .516, .252, .651] },
  mouth: { round:[.5,.5,.46,.720,.307], joy:[.5,.5,.48,.688,.229], chao:[.5,.5,.48,.781,.186], xuan:[.5,.5,.48,.781,.186], oldchao: [.512, .512, .528, .709, .367], oldxuan: [.499, .499, .714, .714, .176] },
};

// Coordinates are in head heights from the chin. Gaps are center to center.
// Width and height refer to the visible ink of ONE eye, brow or mouth.
const defaults = {
  eyeX: 0, eyeY: .303, eyeGap: .438, eyeWidth: .207, eyeHeight: .177, eyeSize: 1,
  browX: 0, browY: .496, browGap: .418, browWidth: .154, browHeight: .048, browSize: 1,
  mouthX: 0, mouthY: .119, mouthWidth: .128, mouthHeight: .022, mouthSize: 1,
  noseY: .201, nose: .76, blush: .46, softness: .53,
};
const keys = { eyes: 'eye', brows: 'brow', mouth: 'mouth' };

const ink = /* glsl */ `
  varying vec3 vFacePoint; varying float vSighting;
  uniform sampler2D faceEyes, faceBrows, faceMouth;
  uniform vec4 eyeTile, browTile, mouthTile;
  uniform vec3 eyeOrigin, browOrigin, mouthOrigin;
  uniform vec3 faceWeight, facePeach;
  uniform vec4 faceWash;
  uniform vec4 underHair;

  // Project on the head itself. Clamp each half separately, so the other
  // eye cannot repeat on a cheek even when the spacing is very narrow.
  vec4 faceSample(sampler2D sheet, vec4 tile, vec3 origin, float split) {
    vec2 point = vFacePoint.xy - origin.xy;
    point.x += split * sign(point.x) * (-.087 * point.y - .13*(vFacePoint.z - .428 + .39*(abs(point.x)-.216)));
    point.y += split * .012 * (abs(point.x) - .214);
    // Ease the far lid's oblique shear, pivoted at its own center.
    float oblique = -vSighting * sign(point.x);
    float foreshorten = smoothstep(.03,.6,oblique) * (1.-smoothstep(.72,.96,oblique));
    point.x += split * sign(point.x) * .261 * point.y * foreshorten;
    float side = step(0., point.x);
    vec2 center = vec2(mix(tile.x, tile.y, side), origin.z);
    vec2 uv = center + point * tile.zw;
    uv.x = clamp(uv.x, .002 + .5 * split * side, .998 - .5 * split * (1. - side));
    return texture2D(sheet, vec2(uv.x, clamp(uv.y, .002, .998)));
  }

  float faceDab(vec2 offset, vec2 radius) {
    vec2 q = offset / radius;
    return exp(-dot(q, q));
  }

  // Interpolated pigment at three scales, anchored to the face instead of the screen.
  float speck(vec2 q) {
    vec3 v = fract(vec3(q.xyx) * vec3(.1031,.1137,.0973));
    v += dot(v, v.yzx + 29.97);
    return fract((v.x + v.y) * v.z) - .5;
  }
  float pigmentCloud(vec2 q) {
    vec2 a = floor(q);
    vec2 u = smoothstep(vec2(0),vec2(1),fract(q));
    return mix(mix(speck(a),speck(a+vec2(1,0)),u.x),
               mix(speck(a+vec2(0,1)),speck(a+vec2(1,1)),u.x),u.y);
  }
  vec3 paintedFace(vec3 light, vec2 atlasUV, float facing) {
    vec3 p = vFacePoint;
    vec2 paper = p.xy + vec2(.22,-.18)*p.z;
    float footprint = max(fwidth(paper.x), fwidth(paper.y));
    float tooth = speck(floor(paper*294.)) * (1. - smoothstep(.0037,.009,footprint));
    float washTone = pigmentCloud(paper*32.0) * .67 + pigmentCloud(paper*78.0) * .39;
    float front = smoothstep(.085, .228, p.z) * (1. - smoothstep(.355, .43, abs(p.x)));
    float ear = smoothstep(.345,.431,abs(p.x)) * (1. - smoothstep(.285, .44, p.y));
    float shade = clamp(dot(light, vec3(.29, .60, .11)), .04, 1.22);
    // Keep a warm fill under the hair while preserving the actual Lambert
    // shadows cast by locks and accessories, including in profile.
    vec3 wash = mix(clamp(light, .06, 1.25), vec3(1.09, 1.045, 1.02), faceWash.w);
    vec3 skin = facePeach * wash;
    skin *= 1. - (1. - smoothstep(.0, .149, p.y)) * vec3(.049, .154, .183);
    float warmEdge = 1.0 - smoothstep(.08, .72, facing);
    float temple = smoothstep(.394,.596,p.y + .56 * pow(abs(p.x),1.4)) * underHair.w;
    skin *= 1. - warmEdge * vec3(.014,.062,.081) - temple * vec3(.083,.277,.35);
    skin *= 1. - ear * vec3(.033, .20, .27);
    float earDimple = faceDab(vec2(abs(p.x) - .448, p.y - .281), vec2(.059,.057));
    #ifdef USE_MAP
      vec3 pigment = texture2D(map,atlasUV).rgb;
      skin = mix(skin,pigment * vec3(.98,.921,.915),ear * .94);
    #endif

    float concha = faceDab(vec2(abs(p.x)-.414,p.y-.275),vec2(.032,.045));
    float rim = faceDab(vec2(abs(p.x)-.453,p.y-.34),vec2(.061,.019));
    skin += ear * (rim*vec3(.04,.14,.12) - concha * vec3(.083,.118,.094));
    skin *= 1. - earDimple * vec3(.054, .206,.218);
    vec2 cheek = vec2(abs(p.x - eyeOrigin.x) - .247, p.y - eyeOrigin.y + .120);
    float flush = faceDab(cheek, vec2(.109,.062)) * faceWash.x * front * (1.+.22*washTone+.13*tooth);
    skin = mix(skin, wash * vec3(1.084, .239, .201), flush);
    skin += front * (.10 * faceDab(cheek - vec2(.019,.009),vec2(.009,.0039))
                   + .024 * faceDab(cheek - vec2(.037,.016),vec2(.004,.004))) * vec3(.5,1.,.83);
    // A small warm stroke on the blank nose, softened at portrait size.
    vec2 tip = p.xy - vec2(.0, faceWash.y);
    float tipLight = faceDab(tip - vec2(-.004, .006), vec2(.011, .009));
    float tipShade = faceDab(tip - vec2(.006, -.005), vec2(.015, .010));
    skin += front * faceWash.z * (vec3(.08, .13, .14) * tipLight -
                                  vec3(.036, .153, .158) * tipShade);

    // Warm dry brush in the cheeks and a tiny peach shadow instead of a white nose glint.
    skin -= front * faceDab(tip, vec2(.011,.013)) * vec3(.058,.145,.172);
    vec4 eye = faceSample(faceEyes, eyeTile, eyeOrigin, 1.);
    vec4 brow = faceSample(faceBrows, browTile, browOrigin, 1.);
    vec4 lip = faceSample(faceMouth, mouthTile, mouthOrigin, 0.);
    // GLTFLoader supplies sRGB textures. Their sampled values are linear here.
    // Keep the existing eye highlights and soften the saturated amber irises.
    float gray = dot(eye.rgb, vec3(.305, .565, .130));
    eye.rgb = mix(eye.rgb, gray * vec3(1.045, 1., 1.045), .08);
    float inkDepth = clamp(.037 + .04*tooth + .067*washTone, .005, .17);
    eye.rgb = mix(eye.rgb,vec3(.268,.145,.113),inkDepth * (1.-smoothstep(.05,.68,gray)));
    eye.rgb *= 1. + .227 * tooth + .282 * washTone;
    float browGray = dot(brow.rgb, vec3(.30, .58, .12));
    brow.rgb = mix(brow.rgb, vec3(browGray), .11) * .86 + vec3(.014, .009, .004);
    lip.rgb *= vec3(1.19,1.13,.94);
    skin *= 1. - .12 * ear * (1. - smoothstep(.12,.59,shade));
    float bounce = .77 + .27 * shade;
    skin = mix(skin, eye.rgb * bounce, front * eye.a * faceWeight.x * (.995+.01*tooth));
    skin = mix(skin, brow.rgb * bounce, front * brow.a * faceWeight.y * .92);
    skin = mix(skin, lip.rgb * bounce, front * min(1., lip.a * 1.22) * faceWeight.z * (.95+.09*tooth));
    vec2 grainCoord = floor(360. * (p.xy + p.z * vec2(.52,.23)));
    float grain = fract(52.982 * fract(.06711*grainCoord.x + .00584*grainCoord.y)) - .5;
    skin *= 1. + .087 * tooth + .093 * washTone;
    // Brown ink at the contour blends with the peach paper instead of a hard black line.
    float jaw = (1. - smoothstep(.00,.165,p.y)) * (1. - smoothstep(.01,.28,facing));
    skin *= 1.0 - jaw * vec3(.32,.51,.59);
    float border = smoothstep(.09,.198,abs(p.x)) * (1.-smoothstep(.335,.383,abs(p.x))*smoothstep(.05,.18,p.z)) + .80*(1.-smoothstep(.02,.147,p.y));
    skin *= 1. - min(border,1.) * (1.-smoothstep(.067,.225,facing)) * vec3(.803,.861,.90);
    // The short underlayer is visible only between locks behind the ears.
    float lineZ = p.z - .096*smoothstep(.01,.27,p.y);
    float root = smoothstep(.007,.046,p.y) * (1.-smoothstep(-.24,-.164,lineZ));
    root = max(root,smoothstep(.65,.73,p.y) * (1. - smoothstep(.34,.45,p.z)));
    float sideRoot = smoothstep(.36,.43,abs(p.x)) * smoothstep(.49,.54,p.y);
    root = max(root, sideRoot);
    vec3 shadeUnder = underHair.rgb * (.98 + .14 * shade + .08 * grain);
    return mix(skin, shadeUnder, underHair.w*root);
  }
`;

// The fitted head faces +Z in its parent's frame, height 1 with chin y=0.
// Capture only transforms up to and including headObject at fitting time.
// Later motion of the wearer or the camera leaves the ink fixed to the skin.
export function applyFace(headObject, sheets, options = {}) {
  const id = options.id ?? 'chao';
  const selected = { eyes: id, brows: id, mouth: id, ...options.selected };
  const params = { ...defaults };
  if (id === 'xuan') Object.assign(params, {
    eyeY: .298, eyeGap: .426, eyeHeight: .183, browY: .489, mouthWidth: .124, blush: .49,
  });
  const uniforms = {
    underHair: { value: new THREE.Vector4(0,0,0,0) },
    faceWeight: { value: new THREE.Vector3() },
    faceWash: { value: new THREE.Vector4() },
    facePeach: { value: new THREE.Color(options.skin ?? 0xffdfc8) },
  };
  const parts = Object.keys(keys);
  for (const key of Object.values(keys)) {
    uniforms[key + 'Tile'] = { value: new THREE.Vector4() };
    uniforms[key + 'Origin'] = { value: new THREE.Vector3() };
  }
  function sync() {
    const p = params;
    uniforms.faceWash.value.set(p.blush, p.noseY, p.nose, p.softness);
    parts.forEach((part, index) => {
      const key = keys[part];
      const source = selected[part] === 'none' ? id : selected[part];
      const sheet = sheets[part]?.[source];
      if (!sheet?.isTexture || !crops[part][source]) throw new Error('Missing face sheet ' + part + '/' + source);
      const name = ['faceEyes', 'faceBrows', 'faceMouth'][index];
      (uniforms[name] ??= {}).value = sheet;
      uniforms.faceWeight.value.setComponent(index, selected[part] === 'none' ? 0 : 1);
      const [left, right, v, w, h] = crops[part][source];
      const isSmile = part === 'mouth' && source === 'joy';
      const scale = p[key + 'Size'] * (isSmile ? 1.15 : 1);
      const sx = w / Math.max(.001, scale * p[key + 'Width']);
      const sy = h / Math.max(.001, scale * p[key + 'Height']);
      const gap = (p[key + 'Gap'] ?? 0) * .5;
      uniforms[key + 'Tile'].value.set(left + gap * sx, right - gap * sx, sx, -sy);
      uniforms[key + 'Origin'].value.set(p[key + 'X'], p[key + 'Y'], v);
    });
  }
  function tune(patch = {}) {
    for (const key of Object.keys(defaults)) {
      if (Number.isFinite(patch[key])) params[key] = patch[key];
    }
    if (patch.skin != null) uniforms.facePeach.value.set(patch.skin);
    sync();
  }
  function set(part, value) {
    if (parts.includes(part)) {
      if (value !== 'none' && !Object.prototype.hasOwnProperty.call(crops[part],value)) throw new Error('Invalid face source ' + value);
      selected[part] = value;
      sync();
    } else tune({ [part]: value });
  }
  tune(options);

  headObject.updateWorldMatrix(true, true);
  const inverse = headObject.parent
    ? headObject.parent.matrixWorld.clone().invert()
    : new THREE.Matrix4();
  headObject.traverse(mesh => {
    if (!mesh.isMesh) return;
    const toFace = inverse.clone().multiply(mesh.matrixWorld);
    const material = new THREE.MeshLambertMaterial({
      name: 'portrait-' + id, toneMapped: false, map:mesh.material.map,
      flatShading: !mesh.geometry.getAttribute('normal'),
    });
    material.customProgramCacheKey = () => 'heart-note-face-ink-v2';
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms, { toFace: { value: toFace } });
      shader.vertexShader = 'uniform mat4 toFace; varying vec3 vFacePoint; varying float vSighting;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vFacePoint = (toFace * vec4(position, 1.)).xyz;
          vSighting = normalize(mat3(toFace) * (vec3(0.,0.,1.) * mat3(modelViewMatrix))).x;
        `);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', ink + '\nvoid main() {').replace('#include <opaque_fragment>', `
        #ifdef USE_MAP
          outgoingLight = paintedFace(outgoingLight / max(diffuseColor.rgb,vec3(.008)), vMapUv, abs(normal.z));
        #else
          outgoingLight = paintedFace(outgoingLight, vec2(0.), abs(normal.z));
        #endif
        #include <opaque_fragment>
      `);
    };
    mesh.material = material;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
  });
  function setHair(hair,index) {
    const roots={6:0x38212a,7:0x7d3628,8:0x9e422b,9:0x8e351c};
    const tone = new THREE.Color(roots[index]??(hair==='crop'?0x3b2a2a:0x724437));
    uniforms.underHair.value.set(tone.r,tone.g,tone.b,hair==='none'?0:1);
  }
  return { set, tune, setHair, selected, params };
}
