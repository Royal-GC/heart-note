import * as THREE from 'three';

export const slots = ['knit', 'pants', 'sock', 'sneaker', 'shirt', 'pinafore', 'mary-jane'];
const colors = {
  violet:[1.19,.96,1.55], honey:[1.83,1.12,.61],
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
  role.body.traverse(mesh => {
    if (!mesh.isMesh) return;
    const toBody = rootInverse.clone().multiply(mesh.matrixWorld);
    const material = mesh.material;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        toBody: { value: toBody }, toKnit: { value: inverse }, clothes: role.flags,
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
        uniform vec4 clothes, edges;
        uniform mat4 toShirt, toDress;
        uniform vec3 extra;
        uniform float shoeEdge;
        uniform float trouserScale;
        varying vec3 bodyPoint, knitPoint;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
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
          if (extra.y > 0.5) {
            vec3 d = (toDress * vec4(bodyPoint, 1.0)).xyz;
            if (d.y > .04 && d.y < .625) discard;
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
          bool neck = knitPoint.y > 0.277 && side < 0.101;
          if (!neck) {
            float cuff = 0.56 * side + 0.311 * knitPoint.x - knitPoint.y - 0.5315;
            float hem = -knitPoint.y - 0.313;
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
      shader.vertexShader = 'varying vec3 itemPoint;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nitemPoint = position;');
      const details = {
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
        `,
        sock: 'if ((clothes.w > .5 || extra.z > .5) && itemPoint.y < -.10) discard;',
        shirt: `
          if (abs(clothes.x) > .5) {
            bool collar = itemPoint.y > .245 + .056 * smoothstep(.065,.146,abs(itemPoint.z))
              && abs(itemPoint.z) < .144;
            bool tail = itemPoint.y < -.313 && abs(itemPoint.z) < .222;
            if (!collar && !tail) discard;
          }
          if (extra.y > .5) {
            vec3 d = (shirtToDress * vec4(itemPoint, 1.0)).xyz;
            float underArm = smoothstep(.53, .72, d.y);
            float waist = .26 - .073 * underArm;
            if (d.y < .646 && abs(d.z) < waist) discard;
          }
          diffuseColor.rgb *= vec3(.98, 1.06, 1.18);
        `,
        pinafore: `
          // Keep the bib and straps over the blouse in the orthographic viewer.
          // Restrict the bias to the bodice; the skirt keeps its own depth.
          float bib = smoothstep(.50, .61, itemPoint.y) * (1.0 - smoothstep(.948,1.02,itemPoint.y));
          gl_FragDepth = gl_FragCoord.z - bib * .0033;
          diffuseColor.rgb *= vec3(.89,.97,1.19);
        `,
        'mary-jane': '',
        sneaker: `
          float ink = smoothstep(.0, .035, diffuseColor.b - diffuseColor.r);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.g * dye, ink);
        `,
      };
      shader.fragmentShader = 'uniform vec4 clothes; uniform vec3 dye, extra; uniform mat4 shirtToDress; varying vec3 itemPoint;\n' +
        shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + details[slot]);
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
}
