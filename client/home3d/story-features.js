import { CanvasTexture, SRGBColorSpace } from 'three';
import { copyTexturePixels, uploadedTexture } from './texture-upload.js';

// Independent transparent decals, drawn at 2x in 256-unit cells.
// The two eyes share a light direction, including after the right lid is reflected.
function fill(c, color, path) {
  c.fillStyle = color;
  c.fill(typeof path === 'string' ? new Path2D(path) : path);
}
function oval(c, color, x,y,rx,ry,angle=0) {
  const p = new Path2D();
  p.ellipse(x,y,rx,ry,angle,0,Math.PI*2);
  fill(c,color,p);
}
function gradient(c,top,bottom,stops) {
  const g = c.createLinearGradient(0,top,0,bottom);
  stops.forEach(([t,tone]) => g.addColorStop(t,tone));
  return g;
}
function eye(c, curl, dir) {
  const line = curl ? '#43241e' : '#38242a';
  const x = (curl ? 149 : 148) + dir * (curl ? -2 : 2);
  const r = curl ? 55 : 53;
  const shape = new Path2D('M46 140 C57 70 175 21 209 92 C226 175 197 216 146 219 Q53 207 46 140Z');
  c.save();
  c.clip(shape);
  fill(c,gradient(c,55,218,[[0,'#b37559'],[.32,'#ffe5cc'],[.7,'#fff0df'],[1,'#fff0df00']]),shape);
  const iris = gradient(c,51,222,curl
    ? [[0,'#341914'],[.26,'#583426'],[.55,'#774330'],[.85,'#ac694a'],[1,'#eba679']]
    : [[0,'#282029'],[.28,'#453740'],[.6,'#625662'],[.81,'#89706f'],[1,'#da9d87']]);
  oval(c,line,x,136,r+5,88);
  oval(c,iris,x,137,r,86);
  oval(c,curl?'#37170e9f':'#211622bf',x+1,133,20,35);
  oval(c,curl?'#ffc89b1e':'#ecd1b921',x+dir*3,192,36,23);
  oval(c,'#fff0d8ca',x+dir*23,99,8.4,10.8,-.38*dir);
  oval(c,'#ffdec6b1',x-dir*25,104,6.2,8.1,.36*dir);
  c.restore();
  // The wash tapers past the lid while the ink under it thins at the outer corner.
  fill(c,'#a8562a33','M38 138 C66 26 209 1 219 80 C166 28 67 111 55 164Z');
  fill(c,'#be8058a9','M104 51 C135 18 175 17 189 35 Q157 24 104 51Z');
  fill(c,line,'M34 127 Q45 124 58 95 C98 36 189 26 218 87 Q181 55 125 77 C76 96 50 134 63 174 Q42 160 41 131Z');
  if (curl) fill(c,line,'M54 134 Q37 136 26 123 Q38 126 61 107Z');
  fill(c,line,'M54 125 Q36 123 36 107 Q47 116 70 88Z');
}
function brow(c,curl) {
  fill(c,curl?'#803e29':'#503035',curl
   ? 'M26 149 Q104 30 210 96 Q233 117 213 125 Q120 89 26 149Z'
   : 'M26 149 Q109 29 213 87 Q233 108 211 125 Q133 81 26 149Z');
}
function smile(c,curl) {
  const ink = curl?'#9c432f':'#90452e';
  fill(c,ink,curl?'M23 99 Q119 167 229 84 C194 138 78 164 23 99Z':'M24 104 C68 135 161 144 226 91 Q148 194 24 104Z');
  oval(c,ink,28,106,6,9,-.52);
  oval(c,ink,222,curl?91:99,6,9,.47);
}
// Wider, softly rounded eyes. The second light is deliberately much weaker.
function roundEye(c, dir) {
  const cut = new Path2D('M53 140 C51 34 206 13 211 123 Q211 211 137 213 Q67 207 53 140Z');
  c.save();
  c.clip(cut);
  fill(c,gradient(c,58,212,[[0,'#c98b6a'],[.42,'#fff8ed'],[1,'#ffe3d700']]),cut);
  const x = 140;
  oval(c,'#502a21',x,129,72,87);
  oval(c,gradient(c,52,216,[[0,'#291617'],[.38,'#563125'],[.66,'#9b5936'],[1,'#fac085']]),x,134,68,78);
  oval(c,'#2e1417df',x,118,42,58);
  fill(c,'#ffcf774e','M87 158 Q137 222 192 160 Q175 211 143 212 Q104 215 87 158');
  oval(c,'#ffffffdd',x+dir*32,94,13,16,-.48*dir);
  oval(c,'#fff4e8bd',x-dir*32,119,6,7,.34);
  oval(c,'#ffddb98f',x-dir*11,187,11,6,.2);
  c.restore();
  fill(c,'#a0563a80','M86 54 Q141 1 193 46 Q148 16 86 54');
  fill(c,'#4a251e','M29 108 Q47 112 54 88 C83 28 194 11 214 105 C181 41 60 58 60 150 Q49 141 45 126Z');
}
function joyfulEye(c) {
  fill(c,'#583126','M22 153 Q103 12 229 147 Q111 66 38 167 Q21 178 22 153');
  fill(c,'#583126','M46 149 Q16 145 13 118 Q29 133 66 121Z');
  oval(c,'#e3856a73',117,173,54,7,-.04);
}
function beam(c) {
  fill(c,'#7e3529','M17 50 Q126 83 239 39 Q222 208 135 208 Q47 208 17 50Z');
  fill(c,'#df7871','M60 137 Q124 96 198 132 Q178 192 133 193 Q82 192 60 137Z');
  fill(c,'#ffaba4','M98 158 Q141 141 153 159 Q130 178 98 158Z');
}
function wideSmile(c) {
  fill(c,'#924127','M24 70 Q128 202 230 54 Q152 234 24 84Z');
  oval(c,'#9f462f',28,77,6,9,-.35);
  oval(c,'#9f462f',227,62,6,10,.55);
}
function decal(part, curl, style='story') {
  const canvas = document.createElement('canvas');
  const pair = part !== 'mouth';
  canvas.width = pair ? 1024 : 512;
  canvas.height = 512;
  const c = canvas.getContext('2d', copyTexturePixels ? { willReadFrequently: true } : undefined);
  c.scale(2,2);
  if (pair) {
    const draw = style === 'round' ? (ctx, _,dir) => roundEye(ctx,dir)
      : style === 'joy' ? joyfulEye : part === 'eyes' ? eye : brow;
    draw(c,curl,1);
    c.translate(512,0);
    c.scale(-1,1);
    draw(c,curl,-1);
  } else if (style === 'round') wideSmile(c);
  else if (style === 'joy') beam(c);
  else smile(c,curl);
  const map = new CanvasTexture(canvas);
  map.flipY = false;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  map.name = [part,style,curl?'xuan':'chao'].join('-');
  return copyTexturePixels ? uploadedTexture(canvas, map) : map;
}
export function storySheets() {
  const sheets = {};
  for (const part of ['eyes','brows','mouth']) {
    sheets[part] = { chao: decal(part,false), xuan: decal(part,true) };
  }
  for (const part of ['eyes','mouth']) {
    for (const style of ['round','joy']) sheets[part][style] = decal(part,false,style);
  }
  return sheets;
}
