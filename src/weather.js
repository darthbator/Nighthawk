import * as THREE from 'three';
import { W, H, F, AIR, NOISE, SEEN, depth, unproject } from './stage.js';

/** Keeps a copy of the picture as it is being painted, for wet things to reflect and drops to bend. */
class Seen {
  constructor() { this.t = null; }
  take(gl) {
    const s = gl.getDrawingBufferSize(new THREE.Vector2()); if (!this.t || this.t.image.width !== s.x || this.t.image.height !== s.y) { this.t?.dispose(); this.t = new THREE.FramebufferTexture(s.x, s.y); this.t.minFilter = this.t.magFilter = THREE.LinearFilter; AIR.uSeen.value = this.t; }
    gl.copyFramebufferToTexture(this.t); }
}
const blend = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

/** Water on the outside of the diner's glass, and everything that has to see what is behind it. */
export class Glass {
  constructor(st) {
    const top = [[811, 376], [840, 371], [930, 366], [1200, 353], [1600, 336], [2000, 312], [2330, 286], [2576, 271], [2900, 251]], sill = [[811, 940], [825, 948], [870, 959], [947, 967], [1000, 968], [1160, 977], [1430, 1001], [1800, 1030], [2060, 1053], [2330, 1077], [2576, 1092], [2900, 1119]];
    const at = (l, x) => { let i = 0; while (i < l.length - 2 && x > l[i + 1][0]) i++; const [a, b] = [l[i], l[i + 1]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
    const xs = []; for (let x = 812; x < 2900; x += 24) xs.push(x); const n = xs.length, pos = new Float32Array(n * 6), v = new Float32Array(n * 2), idx = [];
    xs.forEach((x, i) => { const d = depth.shell(x) * 1.002; unproject(x, at(top, x) + 1, d, pos, i * 6); unproject(x, at(sill, x) - 1, d, pos, i * 6 + 3); v[i * 2 + 1] = 1; if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('v', new THREE.BufferAttribute(v, 1)); g.setIndex(idx);
    this.seen = new Seen(); this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...blend, uniforms: { ...AIR }, vertexShader: 'attribute float v; varying vec3 vP; varying float vV; void main(){ vP = position; vV = v; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `
uniform float uT, uWet, uRain; varying vec3 vP; varying float vV;
${NOISE}${SEEN}
void main(){
  vec2 p = vec2(-vP.x, vP.y) / vP.z * ${F.toFixed(1)} + vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}); float d = -vP.z;
  if ((p.x > 924. && p.x < 952.) || (p.x > 2326. && p.x < 2355.)) discard;
  vec2 off = vec2(0.); float a = 0., hi = 0.;
  for (int i = 0; i < 2; i++) {                                     // beads that stay where they landed; most of them low, out of the cornice's shelter
    float s = i == 0 ? 11. : 23.; vec2 q = p / s + float(i) * 9.7, id = floor(q); float r = h21(id), born = h21(id + 4.4);
    vec2 f = (fract(q) - .5 - (vec2(h21(id + 1.3), h21(id + 8.1)) - .5) * .6) * s; float rad = mix(.7, i == 0 ? 1.8 : 3.0, h21(id + 3.9)) * smoothstep(born, born + .15, uWet), l = length(f / vec2(1., 1.18));
    if (r < .16 * smoothstep(.60, .92, vV + (vn(p * .008) - .5) * .22) && l < rad) { off = f / rad * vec2(-9., -13.); a = smoothstep(rad, rad - .9, l); hi = smoothstep(.55, .0, length(f / rad - vec2(-.3, .42))) - .5 * smoothstep(.2, .9, -f.y / rad); }
  }
  float c = floor(p.x / 64.), r = h21(vec2(c, 3.)), x0 = (c + .2 + .6 * r) * 64., sp = mix(.035, .075, h21(vec2(c, 5.))), y = fract(uT * sp + r * 7.), run = floor(uT * sp + r * 7.);   // and every so often one runs
  if (h21(vec2(c, run)) < .34 * uWet) {
    float hd = y * 1.15, x = x0 + (vn(vec2(p.y * .021, c * 3.1 + run)) - .5) * 26., dx = p.x - x, dy = (vV - hd) * 640., tr = smoothstep(1.5, .4, abs(dx)) * step(vV, hd) * smoothstep(hd - .34, hd, vV) * smoothstep(.30, .55, vn(vec2(p.y * .07, c))) * .7;
    if (tr > a) { a = tr * .85; off = vec2(-sign(dx) * 8., 0.); hi = -.1 * sign(dx); }
    float l = length(vec2(dx, dy) / vec2(2.6, 3.6)); if (l < 1.) { a = smoothstep(1., .7, l); off = vec2(dx, dy) * vec2(-4., -5.); hi = smoothstep(.5, 0., length(vec2(dx, dy) / 3. - vec2(-.3, .5))); }
  }
  if (a <= .01) discard;
  vec3 s = seen(p + off, d); s = s * .92 + vec3(.05, .06, .05) + hi * vec3(.30, .32, .24);
  gl_FragColor = vec4(s, 1.) * a * smoothstep(0., .2, uWet) * .9;
}` })); this.mesh.frustumCulled = false; this.mesh.onBeforeRender = gl => { if (AIR.uWet.value > 0) this.seen.take(gl); }; this.mesh.visible = false; st.add(this);
  }
  update() { this.mesh.visible = AIR.uWet.value > 0; }
}

/** The rain itself: three depths of it, catching whatever light is behind. */
export class Rain {
  constructor(st) {
    const g = new THREE.PlaneGeometry(2, 2); this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...blend, uniforms: { ...AIR }, vertexShader: 'varying vec2 vS; void main(){ vS = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `
uniform float uT, uRain, uDay, uFlash; varying vec2 vS;
${NOISE}${SEEN}
float fall(vec2 p, float w, float len, float sp, float wd, float seed){
  p.x += p.y * .085 + sin(uT * .23) * p.y * .02; float c = floor(p.x / w), r = h21(vec2(c, seed)), y = p.y / len - uT * sp * (.85 + .3 * r) + r * 19., id = floor(y), f = fract(y);
  float x = (fract(p.x / w) - .15 - .7 * h21(vec2(id + seed, c))) * w; return step(h21(vec2(c + seed, id)), uRain * .62) * smoothstep(wd, wd * .25, abs(x)) * smoothstep(.0, .30, f) * smoothstep(.62, .50, f) * (.55 + .45 * h21(vec2(id, c + 2.)));
}
void main(){
  vec2 p = vec2(vS.x * ${W}., (1. - vS.y) * ${H}.); float gust = .75 + .25 * vn(vec2(uT * .35, p.x * .0011));
  float a = fall(p, 118., 330., 4.6, 1.75, 3., ) * .40 + fall(p, 57., 215., 4.9, 1.15, 11.) * .30 + fall(p, 29., 140., 5.2, .85, 29.) * .22;
  a *= gust * smoothstep(0., .25, uRain); if (a < .004) discard;
  vec3 b = textureLod(uSeen, vec2(vS.x, min(vS.y + .012, .998)), 0.).rgb, c = b * 1.25 + vec3(.15, .19, .18) + uFlash * .3;
  gl_FragColor = vec4(c, 1.) * a;
}`.replace('3., )', '3.)') })); this.mesh.frustumCulled = false; this.mesh.visible = false; st.add(this);
  }
  update() { this.mesh.visible = AIR.uRain.value > .01; }
}
