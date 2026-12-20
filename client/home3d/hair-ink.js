import {tuckUnderCap} from './headwear.js';
import * as THREE from 'three';

// sRGB samples for the shadow, body and sunlit tips of each style.
const swatches = {
  crop: [0x2a2023, 0x4b4040, 0x756366],
  bob:  [0x502c21, 0x955943, 0xc78566],
};

const ink = /* glsl */ `
  varying vec3 vInkPoint, vHead;
  uniform vec3 inkDark, inkBase, inkLight;
  uniform float inkCurl;

  float inkHash(vec2 p) {
    vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y) * a.z);
  }

  // Centered, smoothly interpolated noise. Fade detail below pixel size.
  float inkNoise(vec2 p) {
    vec2 f = fract(p);
    vec2 i = floor(p);
    vec2 w = f * f * (3.0 - 2.0 * f);
    float v = mix(
      mix(inkHash(i), inkHash(i + vec2(1, 0)), w.x),
      mix(inkHash(i + vec2(0, 1)), inkHash(i + vec2(1, 1)), w.x), w.y);
    vec2 footprint = fwidth(p);
    return (v - .5) * (1.0 - smoothstep(.48, 1.36, max(footprint.x, footprint.y)));
  }

  // Sample alternate projections around the crown. No angle seam at the
  // back of the head, and no texture coordinates required on the source.
  float inkStrokes(vec2 radial, float h, float frequency, float lengthScale) {
    float front = smoothstep(.40, .87, abs(radial.y));
    float a = inkNoise(vec2(radial.x * frequency, h * lengthScale));
    float b = inkNoise(vec2(radial.y * frequency, h * lengthScale) + 17.19);
    return mix(b, a, front);
  }

  vec3 inkHair(vec3 light, vec3 n) {
    vec3 p = vInkPoint;
    float h = p.y;
    vec2 r = p.xz - vec2(.042, -.035) * smoothstep(.35, .99, h);
    vec2 curl = r * inversesqrt(dot(r, r) + .003);
    float wave = inkNoise(curl * 2.8 + vec2(.67 * h, -.86 * h));
    float bend = inkCurl * (wave * .31 + .12 * (h - .5)) * (1.25 - h);
    vec2 flow = curl + vec2(-curl.y, curl.x) * bend;
    float locks = inkStrokes(flow, h, 15.0, 4.7);
    float strands = inkStrokes(flow + locks * .013, h, 73.0, 12.0);
    float fibers = inkStrokes(flow + locks * .017, h, 156.0, 30.0);
    float tooth = inkNoise(vec2(p.x + .56 * p.z, h + .39 * p.z) * 141.0);

    // MeshLambert supplies the actual scene lights and received shadows.
    // Re-ink its neutral diffuse value with a warm, bounded tonal range.
    float lightness = dot(light, vec3(.29, .60, .11));
    float tone = .061 + .73 * smoothstep(.32, .95, lightness)
               + .14 * smoothstep(.14, .89, h);
    tone += .076 * locks + .072 * strands + .073 * fibers + .128 * tooth;
    tone = clamp(tone, .015, .995);
    vec3 color = mix(inkDark, inkBase, min(1., 2. * tone));
    color = mix(color, inkLight, max(0., 2. * tone - 1.));

    // A thin, broken contour on the original surface. No expanded hull.
    float edge = 1.0 - smoothstep(.038, .29, abs(n.z));
    // Warm light at the boundary of a lock and fine streaks along its surface.
    float strandLight = smoothstep(.14,.45,strands + .24*fibers);
    float silk = pow(max(0., dot(n,normalize(vec3(-.37,.58,.76)))),6.);
    color += (inkLight*.29 + vec3(.045,.032,.028)) * (smoothstep(.57,.88,1.-abs(n.z))*.24 + strandLight*.035 + silk*(.09+strandLight*.071));
    float glow = smoothstep(.61,.854,h + .14*n.y + .13*locks) * smoothstep(.04,.60,n.x+n.y*.85);
    color += inkLight * (.069 + .039 * fibers) * glow;
    return mix(color, inkDark * .57, edge * (.64 + .095 * strands));
  }
`;

// Call once on the fitted hair alone, in the upright (+Y), forward (+Z)
// pose. Each mesh keeps its initial mapping when the wearer moves or turns.
export function applyHair(object, style, hat='none', variant=0) {
  if (style !== 'crop' && style !== 'bob') throw new Error('Unknown hairstyle: ' + style);
  const [dark, base, light] = swatches[style].map(value => new THREE.Color(value));
  if(variant>=2){
    const wash=new THREE.Color([0,0,0x743f26,0xa96e39,0x252238,0x582937][variant]);
    dark.lerp(wash.clone().multiplyScalar(.20),.48);
    base.lerp(wash,.53);light.lerp(wash.clone().multiplyScalar(1.7),.49);
  }
  object.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object, true);
  if (bounds.isEmpty()) return object;
  const size = bounds.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-6, 1e-6, 1e-6));
  const center = bounds.getCenter(new THREE.Vector3());
  const normalize = new THREE.Matrix4().makeScale(1 / size.x, 1 / size.y, 1 / size.z);
  normalize.setPosition(-center.x / size.x, -bounds.min.y / size.y, -center.z / size.z);
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    const toHead = mesh.matrixWorld.clone();
    const toHair = normalize.clone().multiply(toHead);
    const material = new THREE.MeshLambertMaterial({
      name: 'hair-ink-' + style, side: THREE.DoubleSide, toneMapped: false,
      flatShading: !mesh.geometry.getAttribute('normal'),
    });
    material.customProgramCacheKey = () => 'heart-note-hair-ink-' + hat + style;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        inkToHead: {value: toHead}, inkFromHead:{value:toHead.clone().invert()}, toHair: { value: toHair }, inkDark: { value: dark },
        inkBase: { value: base }, inkLight: { value: light },
        inkCurl: { value: style === 'crop' ? 1.18 : .74 },
      });
      shader.vertexShader = 'uniform mat4 toHair, inkToHead, inkFromHead; varying vec3 vInkPoint, vHead;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vInkPoint = (toHair * vec4(position, 1.)).xyz;
          vHead = (inkToHead * vec4(position, 1.)).xyz;
          ${tuckUnderCap(hat,'vHead')}
          ${hat==='none'?'':'transformed=(inkFromHead*vec4(vHead,1.)).xyz;'}
        `);
      shader.fragmentShader = ink + shader.fragmentShader.replace('#include <opaque_fragment>', `
        // Occlude the inner edge of the wig behind the ears and the crown inside a cap.
        ${style === 'crop' ? `
          float side = abs(vHead.x);
          float nape = -.024 + .063 * smoothstep(.102,.36,side) - .012 * cos(46.*side + 7.*vHead.z);
          float ear = length((vHead.yz - vec2(.245,.008))/vec2(.133,.11));
          if (vHead.z > -.38 && vHead.z < .32 && (vHead.y < nape || (side > .335 && ear < 1. && side < .635))) discard;
        ` : `
          float cheek = abs(vHead.x);
          float cheekEdge = .364 - .54 * pow(abs(vHead.y-.285),1.2);
          if (vHead.z > .235 && cheek < cheekEdge && vHead.y < .491 && vHead.y > .034) discard;
          if (vHead.x < -.225 && vHead.x > -.474 && vHead.y > .05 && vHead.y < .432 && vHead.z > .138) discard;
        `}
        ${hat === 'none' ? '' : 'if (vHead.y > ' + ({bucket:'.864',beanie:'.831',beret:'.920'})[hat] + ') discard;'}
        outgoingLight = inkHair(outgoingLight, normal);
        ${hat==='none'?'':'outgoingLight*=1.-.23*smoothstep(.45,.716,vHead.y);'}
        #include <opaque_fragment>
      `);
    };
    mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  return object;
}
