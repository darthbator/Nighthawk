import * as THREE from 'three';
import { area } from './mobile.js';

// Everything is authored in painting pixels. A point (x, y) at depth d sits on the ray the
// resting camera shoots through that pixel, so from the resting pose the layers line up
// into the painting exactly, whatever their depth. Move the camera and they part.
export const W = 2576, H = 1406, F = 2200, INSET = 4;
export const unproject = (x, y, d, out, i) => {
  out[i] = (x - W / 2) / F * d; out[i + 1] = -(y - H / 2) / F * d; out[i + 2] = -d;
};

// inverse depths are linear across the picture for flat surfaces
const lin = (a, b, va, vb) => v => va + (v - a) / (b - a) * (vb - va);
const wallI = lin(800, 2576, 1 / 13.5, 1 / 8);
const groundI = lin(910, 1406, 1 / 30, 1 / 8);
export const depth = {
  street: (x, y) => 1 / (y <= 910 ? 1 / 30 : Math.min(groundI(y), 0.15)),
  shell: x => 1 / wallI(x),
  interior: x => 1 / (wallI(x) * lin(811, 1010, 1, 0.66)(Math.min(Math.max(x, 811), 1010))), // meets the shell at the curved glass
  counter: x => 1 / (wallI(x) * lin(1130, 1700, 0.66, 0.84)(Math.min(x, 1700))),
};

// ------------------------------------------------------------------ what the night is doing, shared by every plate
const u = v => ({ value: v });
export const AIR = { uT: u(0), uDay: u(0), uSun: u(-900), uWarm: u(0), uWet: u(0), uRain: u(0), uFlash: u(0), uBeam: u(new THREE.Vector4(0, 1, 0, 0)), uTail: u(new THREE.Vector4(0, 0, 0, 0)), uPass: u(new THREE.Vector4(0, 0, 0, 0)), uSeen: u(null), uView: u(new THREE.Vector4(1, 1, 0, 0)), uRes: u(new THREE.Vector2(1, 1)) };
const D0 = 10.5;        // the depth that keeps still when you lean

const vert = `
attribute vec2 auv; varying vec3 vP; varying vec2 vUv;
void main(){ vP = position; vUv = auv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
export const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * .55 + vn(p * 2.1 + 7.3) * .29 + vn(p * 4.3 + 1.7) * .16; }`;
/** where a point of the painting at depth d was on the last frame, 0..1 */
export const SEEN = `
uniform sampler2D uSeen; uniform vec4 uView;
vec3 seen(vec2 q, float d){ vec2 n = vec2((q.x - ${(W / 2).toFixed(1)}) * uView.x, -(q.y - ${(H / 2).toFixed(1)}) * uView.y) / ${F.toFixed(1)} - uView.zw * (1. / d - 1. / ${D0.toFixed(1)}); return textureLod(uSeen, clamp(n * .5 + .5, .002, .998), 0.).rgb; }`;
const frag = `
uniform sampler2D map, map2; uniform vec4 box; uniform float alpha, shade; uniform bool proj, premul; uniform int kind;
uniform float uT, uDay, uSun, uWarm, uWet, uRain, uFlash; uniform vec4 uBeam, uTail, box2;
varying vec3 vP; varying vec2 vUv;
${NOISE}${SEEN}
float base(float x){ return 934. - .016 * x; }                                   // the foot of the shops across the street
float pane(vec3 c, vec2 p){                                                       // the dark street seen through the diner: by place first, then by tone
  float top = 389. + (p.x - 1000.) * .014, low = p.x < 1122. ? 903. : 861. + 6. * smoothstep(1360., 1180., p.x);
  return (1. - smoothstep(1950., 1962., p.x)) * smoothstep(top, top + 7., p.y) * (1. - smoothstep(low - 4., low, p.y)) * smoothstep(-.055, .012, c.b - c.r) * (1. - smoothstep(.22, p.x < 1010. ? .62 : .40, c.g)) * (p.x < 1010. ? .7 : 1.);
}
vec3 opposite(vec3 c, vec2 p){                                                    // what is out there by day: another row like this one, in and out of the sun
  float x = p.x + (p.y - 500.) * .02, y = p.y - (p.x - 1400.) * -.02, line = uSun * 1.1 - 40. + (p.x - 1400.) * .05, lit = smoothstep(16., -16., p.y - line) * smoothstep(655., 640., y), n = vn(p * vec2(.03, .012)) - .5;
  vec2 g = vec2(fract((x - 1035.) / 131.), fract((y - 380.) / 142.)), id = floor(vec2((x - 1035.) / 131., (y - 380.) / 142.)); vec2 d = abs(g - vec2(.5, .52)) - vec2(.17, .30); float w = (1. - smoothstep(-.02, .03, max(d.x, d.y))) * step(y, 655.), sill = smoothstep(.035, .0, abs(g.y - .855)) * step(abs(g.x - .5), .23) * step(y, 655.), blind = step(g.y, .30 + .28 * h21(id + 3.));
  vec3 wall = mix(vec3(.30, .34, .37), vec3(.70, .55, .40), lit); wall *= 1. + n * .22; wall = mix(wall, mix(vec3(.17, .21, .24), mix(vec3(.36, .39, .36), vec3(.66, .62, .44), lit), blind), w * .82); wall += sill * mix(.05, .13, lit); float low = smoothstep(655., 668., y); wall = mix(wall, vec3(.24, .29, .29) + n * .05, low); wall += vec3(.10, .09, .05) * smoothstep(12., 0., abs(y - 660.)) * (.4 + .6 * step(line, 700.));
  if (p.x < 1010.) wall = c * 1.35 + mix(vec3(.10, .14, .16), vec3(.26, .22, .16), lit);
  return mix(wall, c * 1.6 + .10, .30);
}
float foot(float x){ float t = (x - 800.) * .001; return 1125. + 310. * t - 60. * t * t; }   // the foot of the diner
vec3 day(vec3 c, vec2 p, vec2 uv){                                                 // first the blue hour, then the sun works its way down the wall
  vec3 S = texture2D(map2, uv).rgb, A = S * vec3(.47, .54, .66) + vec3(.008, .014, .026);
  if (kind == 2 && p.y > 700.) A = S * vec3(.74, .78, .84);
  float line = uSun + (p.x - 700.) * .10 + (vn(p * vec2(.05, .02)) - .5) * 9., lit = smoothstep(13., -13., p.y - line), rim = exp(-pow((p.y - line) / 60., 2.)) * lit;
  vec3 L = S * mix(vec3(1.), vec3(1.10, .86, .62), clamp(uWarm + rim * .5, 0., 1.));
  return mix(c, mix(A, L, lit), smoothstep(0., 1., uDay));
}
vec3 mirror(vec2 p, float m, bool own, float pud, float stroke, float wob, vec2 rg){      // a wet road is a mirror that only blurs up and down
  float dy = max(p.y - m, 0.), n = 0.; vec3 r = vec3(0.);
  for (int i = 0; i < 7; i++) {
    // q stays clear of the ground itself, or the wet would feed on its own light
    float k = float(i) / 6., j = h21(vec2(floor(p.x * .5), floor(p.y * .5) + float(i) * 3.)) - .5, y = m - dy * mix(.40 + .2 * pud, own ? 3.1 - 1.5 * pud : 1.75 - .5 * pud, k + j * .11) - stroke * 46. * (1. - pud * .6);
    vec2 q = vec2(p.x + (wob * 26. + stroke * 14. * j) * (.35 + dy * .004) + rg.x * 60., y + wob * 22. * (1. - pud) + rg.y * 60.); q.x = own ? max(q.x, 812.) : min(q.x, 800.); q.y = min(q.y, m - (own ? 26. : 9.)); vec3 s_ = seen(q, own ? 11.5 : 30.); float w = (1. - .45 * k) * (.25 + 2.6 * dot(s_, vec3(.30, .45, .25))); r += s_ * w; n += w;     // lights win
  }
  return min(r / n, vec3(.92));
}
vec3 rained(vec3 c, vec2 p){
  float gr = smoothstep(0., 4., p.y - base(p.x)); if (gr <= 0.) return c;
  float far = clamp((p.y - 930.) / 480., 0., 1.), pf = fbm(p * vec2(.0036, .0185) + 3.1) + (vn(p * vec2(.03, .11)) - .5) * .07, pud = smoothstep(.485, .545, pf) * smoothstep(.25, .9, uWet);   // where it stands, and where it only shines
  float stroke = fbm(vec2(p.x * .012, p.y * .16)) - .5, wob = (vn(vec2(p.x * .05, p.y * .09 - uT * 1.1)) - .5) * (.4 + uRain);
  vec2 rg = vec2(0.); float ring = 0.;
  if (uRain > .02) for (int i = 0; i < 3; i++) {
    float s = mix(24., 50., far) * (.7 + .45 * float(i)); vec2 q = p / vec2(s, s * .36) + float(i) * 17.3; q.x += floor(q.y) * .37; vec2 id = floor(q), f = fract(q) - .5; float r0 = h21(id + 2.7), tt = uT * (1.3 + r0 * .8) + r0 * 7., ph = fract(tt), hit = h21(id + floor(tt) * 1.7);
    if (hit < uRain * .5) { vec2 o = (vec2(h21(id + 5.1 + floor(tt)), h21(id + 9.7)) - .5) * .5; float d = length(f - o), w = smoothstep(.055, .0, abs(d - ph * .30)) * (1. - ph) * (1. - ph) * (.4 + .6 * smoothstep(.1, -.2, f.y - o.y)) ; { vec2 e_ = (f - o) * vec2(s, s * .36); w += smoothstep(1.2, .3, abs(e_.x)) * smoothstep(-6., -1., e_.y) * step(e_.y, 0.) * smoothstep(.15, .0, ph) * 1.1; } ring += w * (.45 + hit); rg += (f - o) * w; }
  }
  float e = smoothstep(-9., 9., p.x - 803. - stroke * 74. - wob * 34.), shine = mix(.62, .46, far) + .50 * pud; e = p.y > 1127. ? e : 0.; vec3 r = vec3(0.);
  if (e < 1.) r += mirror(p, base(p.x), false, pud, stroke, wob, rg) * (1. - e); if (e > 0.) r += mirror(p, foot(max(p.x, 800.)), true, pud, stroke, wob, rg) * e;
   vec3 wetc = c * mix(vec3(.54, .59, .62), vec3(.32, .38, .43), pud) + r * shine * 1.12 + vec3(.03, .045, .045) * pud * (1. - uDay);
  float glow = mix(exp(-max(p.y - base(p.x), 0.) / 420.) * smoothstep(300., 796., p.x) * .5, exp(-max(p.y - foot(max(p.x, 800.)), 0.) / 170.), e); wetc += vec3(.34, .40, .24) * glow * (smoothstep(-.10, .26, stroke + .06 * wob) * .44 + .06) * (1. - uDay);   // the diner's light, broken up along the wet
  wetc += (vec3(.26, .33, .28) + r * 1.1) * ring * .62 * (.30 + .70 * smoothstep(.02, .4, dot(c, vec3(.33))));
  return mix(c, wetc, gr * smoothstep(0., .35, uWet));
}
// a car's lamps at x = uBeam.x, pointing uBeam.y: along the road, and raking across the fronts of the shops
vec3 headlit(vec3 c, vec2 p, vec2 uv){
  float dir = uBeam.y, lx = uBeam.x, gr = smoothstep(0., 6., p.y - base(p.x)), ah = (p.x - lx) * dir, dy = p.y - 931.; vec3 warm = vec3(1., .88, .62), add = vec3(0.);
  float cone = smoothstep(-20., 60., ah) * exp(-ah / 760.);
  float road = gr * cone * exp(-pow((p.y - 1040. - ah * .035) / (34. + ah * .12), 2.)) * (1.55 + .8 * exp(-pow((ah - 230.) / 120., 2.)));
  float reach = 60. + max(ah, 0.) * .62, wall = (1. - gr) * cone * exp(-pow((dy + 30.) / reach, 2.) * 1.5) * smoothstep(20., 190., ah) * 1.35;
  if (wall > .002) {                                                              // whatever stands proud of the wall is lit on the near side and throws a shadow on the far one
    vec2 e = vec2(2.2, 0.) / (box.zw - box.xy); float slope = dot(texture2D(map, uv + e).rgb - texture2D(map, uv - e).rgb, vec3(.45)) * dir; wall *= clamp(1. + slope * 5.5, .25, 2.2);
    float s = 1.; for (int i = 0; i < 5; i++) { float a = i == 0 ? -79. : i == 1 ? 92. : i == 2 ? 397. : i == 3 ? 580. : 860., d = (p.x - a) * dir, off = (a - lx) * dir; if (off > 0. && p.y > 402.) { s *= 1. - .78 * smoothstep(8., 17., d) * (1. - smoothstep(14. + off * .08, 30. + off * .20, d)); wall *= 1. + .8 * smoothstep(14., 8., abs(d)); } } wall *= s;
    float glass = smoothstep(.17, .09, dot(c, vec3(.333))); add += warm * glass * .42 * (exp(-pow((ah - 210. - (931. - p.y) * .10) / 30., 2.)) + .25 * exp(-pow((ah - 250.) / 95., 2.))) * exp(-pow((p.y - 760.) / 120., 2.)) * (.6 + .4 * vn(p * vec2(.4, .03)));      // and it slides across the glass
  }
  float up = (1. - gr) * smoothstep(420., 330., p.y) * exp(-pow((ah - 330.) / 380., 2.)) * .26;                                        // a little thrown up on the brick
  add += ((c * 2.3 + vec3(.075, .062, .034)) * warm * (road + wall * .95) + c * warm * up * 1.6) * uBeam.z;
  float bh = (uTail.x - p.x) * dir, t = exp(-pow((bh - 70.) / 190., 2.)) * smoothstep(-90., 40., bh); add += (c * 2.6 + .05) * vec3(1., .15, .07) * t * (gr * exp(-pow((p.y - 1040.) / 55., 2.)) + (1. - gr) * .5 * exp(-pow((p.y - 850.) / 120., 2.))) * uTail.y;
  return 1. - (1. - c) * exp(-add);
}
/** the drawing gone over with a brush: every dab takes one colour from under its middle */
vec4 brushed(vec2 p0){
  vec4 o = vec4(0.); vec2 p = p0 - box2.xy;                                       // the strokes belong to the figure, not to the screen
  for (int i = 0; i < 3; i++) {
    float a = i == 0 ? 1.35 : i == 1 ? 1.75 : .9; vec2 s = i == 0 ? vec2(9., 3.2) : i == 1 ? vec2(6., 2.4) : vec2(4., 1.8), q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / s; q.x += h21(vec2(floor(q.y), float(i))) * 7.; vec2 id = floor(q), f = fract(q) - .5; float r = h21(id + float(i) * 31.);
    vec2 m = p - transpose(mat2(cos(a), -sin(a), sin(a), cos(a))) * ((f + (vec2(r, h21(id + 5.)) - .5) * .5) * s); vec4 t = texture2D(map, (m + box2.xy - box.xy) / (box.zw - box.xy)); t.rgb *= .90 + .22 * h21(id + 9.) + .05 * sin(f.y * 19.); float k = i == 0 ? 1. : smoothstep(.5, .32, abs(f.x)) * smoothstep(.5, .30, abs(f.y)) * (i == 1 ? .85 : .7) * step(.25, r); o = mix(o, t, k);
  }
  vec4 e = texture2D(map, (p0 + (vec2(vn(p * .31), vn(p * .31 + 40.)) - .5) * 2.6 - box.xy) / (box.zw - box.xy)); vec3 col = mix(e.rgb / max(e.a, .01), o.rgb / max(o.a, .01), smoothstep(.2, .8, o.a) * .85); return vec4(col * (.94 + .12 * vn(p * vec2(.9, .5))), 1.) * e.a;
}
void main(){
  vec2 uv = vUv, p = vec2(-vP.x, vP.y) / vP.z * ${F.toFixed(1)} + vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)});
  if (proj) uv = (p - box.xy) / (box.zw - box.xy);
  vec4 c = texture2D(map, uv);
  if (kind == 7) c = brushed(p);
  if (kind > 0) {
    if (uDay > 0.) {
      if (kind < 3) c.rgb = day(c.rgb, p, uv);
      else { float w = pane(c.rgb, p); c.rgb = mix(c.rgb, opposite(c.rgb, p) * mix(vec3(.55, .66, .80), vec3(1.), smoothstep(.5, 1., uDay)), w * uDay * .92); }   // and it comes up in the far window too
    }
    if (kind == 1) {
      if (uBeam.z > 0. || uTail.y > 0.) c.rgb = headlit(c.rgb, p, uv);
      if (uWet > 0.) c.rgb = rained(c.rgb, p);
    }
    if (kind == 3 && (uBeam.z > 0. || uBeam.w > 0.)) {
      float w = pane(c.rgb, p), d = length((p - vec2(uBeam.x, 905.)) * vec2(.62, 1.)); vec3 warm = vec3(1., .88, .62); c.rgb = 1. - (1. - c.rgb) * exp(-warm * w * uBeam.w * (exp(-d / 74.) * .95 + exp(-pow((p.x - uBeam.x - uBeam.y * 260.) / 300., 2.)) * smoothstep(560., 860., p.y) * .16));     // passing at the back
      float in_ = uBeam.z * smoothstep(-1100., -300., uBeam.x * uBeam.y) * step(0., uBeam.y) * (1. - smoothstep(620., 800., uBeam.x)); if (in_ > 0.) {      // coming at the corner: the light walks round the room, and the shadow of the posts with it
        float t = (p.x - 1040.) / 1500., a = 1.; for (int i = 0; i < 2; i++) { float m = i == 0 ? 938. : 1042., s = m + (m - uBeam.x) * (.62 + .4 * float(i)) + (p.y - 600.) * .12; a *= 1. - .85 * exp(-pow((p.x - s) / (30. + (m - uBeam.x) * .035), 2.)); }
        float front = smoothstep(0., 160., p.x - 900.) * (1. - smoothstep(1500., 2700., p.x + uBeam.x * .4)); c.rgb = 1. - (1. - c.rgb) * exp(-(c.rgb * 1.25 + .02) * warm * front * a * in_ * (1. - .72 * w) * smoothstep(1000., 820., p.y)); }
    }
    if (kind == 2 && (uBeam.z > 0. || uTail.y > 0.)) {                               // the diner's own corner catches it
      float a = (p.x - uBeam.x) * uBeam.y, k = smoothstep(0., 80., a) * exp(-a / 420.) * exp(-pow((p.y - 960.) / 230., 2.)) * (1. - smoothstep(880., 1300., p.x)) * uBeam.z * step(0., uBeam.y), r = exp(-pow((p.x - uTail.x) / 190., 2.)) * exp(-pow((p.y - 980.) / 120., 2.)) * (1. - smoothstep(800., 1000., p.x)) * uTail.y;
      c.rgb = 1. - (1. - c.rgb) * exp(-(c.rgb * 2.2 + .035) * (vec3(1., .88, .62) * k + vec3(1., .13, .06) * r * .6));
    }
    if (uFlash > 0.) { vec3 add = (c.rgb * vec3(.95, 1.15, 1.35) + vec3(.03, .045, .06)) * uFlash * (kind == 3 ? pane(c.rgb, p) : kind == 1 ? mix(1., .42, smoothstep(0., 6., p.y - base(p.x)) * uWet) : 1.) * (1. - uDay); c.rgb = 1. - (1. - c.rgb) * exp(-add); }
  }
  if (!premul) c.rgb *= c.a;
  if (kind == 6) { vec3 q = texture2D(map2, (p - box2.xy) / (box2.zw - box2.xy)).rgb; c.rgb = mix(c.rgb, vec3(.115, .175, .20) * c.a, .30) * (1. + uDay * .5); c *= pane(q, p) * .92; }        // something seen through both windows
  c.rgb *= shade;
  gl_FragColor = c * alpha;
}`;

export function material(map, box, o = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { map: { value: map }, box: { value: new THREE.Vector4(...box) }, alpha: { value: 1 }, shade: { value: 1 }, proj: { value: !!o.proj }, premul: { value: !!o.premul }, kind: { value: o.kind ?? 0 }, map2: { value: o.map2 ?? null }, box2: { value: new THREE.Vector4(...(o.box2 ?? [0, 0, 1, 1])) }, ...AIR },
  });
}

function gridGeometry(xs, ys) {
  const n = xs.length * ys.length, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('auv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
const steps = (a, b, s) => { const n = Math.max(1, Math.round((b - a) / s)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; };

/** A fixed piece of the picture, bent over real depth. */
export function plate(tex, box, dfn, extra = 0, kind = 0) {
  const xs = steps(box[0] - extra, box[2] + extra, 40), ys = steps(box[1] - extra, box[3] + extra, 120);
  if (box[1] < 910 && box[3] > 910) { ys.push(910); ys.sort((a, b) => a - b); }
  const g = gridGeometry(xs, ys), p = g.attributes.position.array;
  let i = 0; for (const y of ys) for (const x of xs) { unproject(x, y, dfn(x, y), p, i); i += 3; }
  return mesh(g, material(tex, box, { proj: true, kind }));
}

/** A cut-out figure on a fine mesh; bend(x, y, out) moves each point of paint. */
export class Puppet {
  constructor(tex, box, d, step = 3) {
    this.xs = steps(box[0], box[2], step); this.ys = steps(box[1], box[3], step); this.d = d;
    const g = gridGeometry(this.xs, this.ys), uv = g.attributes.auv.array;
    let i = 0; for (const y of this.ys) for (const x of this.xs) { uv[i++] = (x - box[0]) / (box[2] - box[0]); uv[i++] = (y - box[1]) / (box[3] - box[1]); }
    g.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.mesh = mesh(g, material(tex, box)); this.u = this.mesh.material.uniforms;
    this.bend((x, y, o) => { o[0] = x; o[1] = y; });
  }
  bend(fn) {
    const a = this.mesh.geometry.attributes.position, o = [0, 0]; let i = 0;
    for (const y of this.ys) for (const x of this.xs) { fn(x, y, o); unproject(o[0], o[1], this.d, a.array, i); i += 3; }
    a.needsUpdate = true;
  }
}

/** A sheet of glass we repaint every frame, for limbs, props and smoke. */
export class Easel {
  constructor(box, d, scale = 2, depthTest = false) {
    this.box = box; this.scale = scale;
    const c = document.createElement('canvas'); c.width = (box[2] - box[0]) * scale; c.height = (box[3] - box[1]) * scale;
    this.ctx = c.getContext('2d');
    this.tex = new THREE.CanvasTexture(c); Object.assign(this.tex, { flipY: false, premultiplyAlpha: true, generateMipmaps: false, minFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace });
    const g = gridGeometry([box[0], box[2]], [box[1], box[3]]);
    unproject(box[0], box[1], d, g.attributes.position.array, 0); unproject(box[2], box[1], d, g.attributes.position.array, 3);
    unproject(box[0], box[3], d, g.attributes.position.array, 6); unproject(box[2], box[3], d, g.attributes.position.array, 9);
    this.mesh = mesh(g, material(this.tex, box, { proj: true, premul: true })); this.mesh.material.depthTest = depthTest;
  }
  paint(active, fn) {
    this.mesh.visible = active;
    if (!active) return;
    const c = this.ctx, s = this.scale;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.setTransform(s, 0, 0, s, -this.box[0] * s, -this.box[1] * s);
    fn(c); this.tex.needsUpdate = true;
  }
}

export class Stage {
  constructor(frame) {
    this.frame = frame;
    this.gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: import.meta.env.DEV });
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;       // the paint is already display-referred
    frame.prepend(this.gl.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0, 0, 0);
    this.cam = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
    this.order = 0; this.pull = 0; this.before = []; this.lean = new THREE.Vector2(); this.fine = 1; this.slow = 0;
    for (const e of ['resize', 'orientationchange', 'fullscreenchange']) addEventListener(e, () => { this.resize(); setTimeout(() => this.resize(), 250); }); this.resize();
  }
  add(o) { const m = o.mesh ?? o; m.renderOrder = this.order++; this.scene.add(m); return o; }
  resize() {
    const a = (W - 2 * INSET) / (H - 2 * INSET), [aw, ah] = area(), w = Math.min(aw, ah * a), h = w / a;
    Object.assign(this.frame.style, { width: w + 'px', height: h + 'px', left: (aw - w) / 2 + 'px', top: (ah - h) / 2 + 'px' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2) * this.fine); this.gl.setSize(w, h, false);
    this.cam.aspect = a;
  }
  /** if the machine cannot keep up, paint a little smaller rather than stutter */
  pace(dt) { if (document.hidden || dt > .2) return; this.slow = Math.max(0, this.slow + (dt > 1 / 36 ? dt : -dt * .5)); if (this.slow > 2.5 && this.fine > .55) { this.fine *= .82; this.slow = 0; this.resize(); } }
  /** pull: 1 = back across the street, 0 = the painting */
  render() {
    const p = this.pull;
    this.cam.position.set(-0.92 * p, 0.12 * p, 3.4 * p);
    this.cam.fov = 2 * Math.atan((H / 2 - INSET) / F * (1 + 0.05 * p)) * 180 / Math.PI; this.cam.updateProjectionMatrix();
    // leaning on the stool: the eye moves, the frame stays put, and only what is nearer or further slides
    const { x, y } = this.lean, e = this.cam.projectionMatrix.elements; if (x || y) { this.cam.position.x += x; this.cam.position.y += y; e[8] = -e[0] * x / D0; e[9] = -e[5] * y / D0; this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert(); }
    AIR.uView.value.set(e[0], e[5], e[0] * x, e[5] * y);
    this.draw();
  }
  draw() { for (const f of this.before) f(this.gl, this.cam); this.gl.render(this.scene, this.cam); }
}

export async function loadPicture(gl, k, small = false) {
  const img = new Image(); img.src = `${import.meta.env.BASE_URL}layers/${k}.webp?v=${__V__}`; await img.decode();
  let pic = img; if (small) { pic = document.createElement('canvas'); pic.width = img.width >> 1; pic.height = img.height >> 1; const c = pic.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, pic.width, pic.height); }      // phones are short of memory
  const t = new THREE.Texture(pic); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = gl.capabilities.getMaxAnisotropy(); t.needsUpdate = true; gl.initTexture(t); return t;
}
export async function loadLayers(gl) {
  const base = import.meta.env.BASE_URL + 'layers/';
  const man = await (await fetch(`${base}manifest.json?v=${__V__}`)).json(), out = {};
  await Promise.all(Object.entries(man.layers).map(async ([k, box]) => {
    const tex = await loadPicture(gl, k); out[k] = { tex, box, img: tex.image };
  }));
  return out;
}
