import * as THREE from 'three';
import { W, H, F, AIR } from './stage.js';
import { clamp, lerp, sstep, clock } from './clock.js';

// Figures live in a right-handed space measured in painting pixels: x right, y UP, z toward us.
// V() takes painting coordinates (y down) so poses can be read straight off the canvas.
export const V = (x, y, z = 0) => new THREE.Vector3(x, -y, z);
const { Vector3, Matrix4, Quaternion } = THREE;
const _s = new Vector3(), _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _m = new Matrix4(), _m2 = new Matrix4(), _q = new Quaternion();
const _u = new Vector3(), _f = new Vector3(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _t = new Vector3(), _v = new Vector3(), _w = new Vector3(), _p = new Vector3();
const PI = Math.PI, FLEX = 2.48;      // an elbow closes to about 142 degrees
export const UP = new Vector3(0, 1, 0), ZED = new Vector3(0, 0, 1);

// ---------------------------------------------------------------- paint for forms Hopper never had to show
const ROWS = {   // dark to light, all sampled from the canvas
  suit: ['#151b1b', '#1b2323', '#283534', '#334240', '#3f5752', '#4b6c62'],
  dark: ['#141919', '#161c1c', '#1b2222', '#202a2a', '#293635', '#33443f'],
  white: ['#43685e', '#568774', '#769a7d', '#9cb394', '#c8d7a5', '#e8ecba'],
  skin: ['#3f2016', '#6b3824', '#8f5338', '#ad7450', '#c79468', '#d9b088'],
  ruddy: ['#32180f', '#4f2719', '#6b3a27', '#83492f', '#9a5f3c', '#b17a50'],
  shirt: ['#182a2b', '#213a3b', '#2e4f50', '#3f6664', '#55807a', '#6f9a8e'],
  glass: ['#1b2a28', '#243a35', '#355248', '#56786a', '#92ab8a', '#e3e8c4'],
  steel: ['#22363a', '#3f5f55', '#668a6e', '#89a284', '#c2d2a8', '#eef0c8'],
  black: ['#0d1111', '#12181a', '#1a2022', '#232c2e', '#33403f', '#566660'],
  paper: ['#7a8672', '#98a388', '#b7bf9f', '#d0d5b2', '#e2e5c2', '#eef0d0'],
  rag: ['#4d7265', '#6b9079', '#8dab8a', '#b1c39b', '#d3deae', '#e8ecbc'],
  coffee: ['#140a06', '#1f0f08', '#2f170b', '#4a2612', '#6b3a1c', '#96582e'],
  brass: ['#3a2a14', '#5f461f', '#8a6a30', '#b08c45', '#d3b566', '#efdc98'],
};
const row = Object.fromEntries(Object.keys(ROWS).map((k, i) => [k, i])), NROW = Object.keys(ROWS).length;
export const ROW = row;
const raw = t => Object.assign(t, { colorSpace: THREE.NoColorSpace, needsUpdate: true });
const rampTex = (() => {
  const n = 96, d = new Uint8Array(n * NROW * 4);
  Object.values(ROWS).forEach((cols, r) => {
    const c = cols.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    for (let i = 0; i < n; i++) { const t = i / (n - 1) * (c.length - 1), k = Math.min(c.length - 2, t | 0), f = sstep(.12, .88, t - k); for (let j = 0; j < 3; j++) d[(r * n + i) * 4 + j] = lerp(c[k][j], c[k + 1][j], f); d[(r * n + i) * 4 + 3] = 255; }
  });
  const t = raw(new THREE.DataTexture(d, n, NROW)); t.minFilter = t.magFilter = THREE.LinearFilter; return t;
})();
const noiseTex = (() => {      // r: brush drag along the form, g: canvas tooth
  const n = 128, a = new Float32Array(n * n).map(() => Math.random()), out = new Uint8Array(n * n * 4);
  const blur = (s, rx, ry) => { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, w = 0; for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) { v += s[((y + j + n) % n) * n + (x + i + n) % n]; w++; } o[y * n + x] = v / w; } return o; };
  const norm = s => { let lo = 1e9, hi = -1e9; s.forEach(v => { lo = Math.min(lo, v); hi = Math.max(hi, v); }); return s.map(v => (v - lo) / (hi - lo)); };
  const br = norm(blur(blur(a, 7, 1), 3, 1)), gr = a.map(() => Math.random());
  for (let i = 0; i < n * n; i++) { out[i * 4] = br[i] * 255; out[i * 4 + 1] = gr[i] * 255; out[i * 4 + 3] = 255; }
  const t = raw(new THREE.DataTexture(out, n, n)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; return t;
})();

const NB = 16;
const vert = `
attribute vec4 bi, bw; attribute float jaw, tone; attribute vec2 rest; varying vec2 vRest;
uniform mat4 B[${NB}]; uniform float d0, jawY;
varying vec3 vN0, vN, vR, vP; varying vec2 vU; flat varying float vT;
void main(){
  mat4 M = B[int(bi.x)] * bw.x + B[int(bi.y)] * bw.y + B[int(bi.z)] * bw.z + B[int(bi.w)] * bw.w;
  vec3 r = position; r.y -= jaw * jawY;
  vec3 p = (M * vec4(r, 1.)).xyz;
  vN0 = normal; vN = mat3(M) * normal; vR = position; vP = p; vU = uv; vT = tone; vRest = rest;
  float d = d0 * (1. - p.z / ${F.toFixed(1)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4((p.x - ${(W / 2).toFixed(1)}) / ${F.toFixed(1)} * d, (p.y + ${(H / 2).toFixed(1)}) / ${F.toFixed(1)} * d, -d, 1.);
}`;
const frag = `
uniform sampler2D map, ramp, noise; uniform vec4 box; uniform vec3 light; uniform float alpha, painted, wet, sheet; uniform vec4 plane; uniform vec2 ledge; uniform vec4 mouth; uniform float gape, shadeSide; uniform sampler2D body, swatch; uniform vec2 res; uniform vec4 limb[6]; uniform float limbK, back, imprint; varying vec2 vRest; uniform float joins, sleeve, swatchK, clean, zout; uniform sampler2D map2; uniform vec4 eyeA, eyeB; uniform float lid; uniform vec3 fire; uniform float fireK; uniform vec4 uPass;
varying vec3 vN0, vN, vR, vP; varying vec2 vU; flat varying float vT;
float shadeBy(vec4 a, vec4 b, float skip){           // soft occlusion from one length of sleeve
  vec3 pa = vP - a.xyz, ba = b.xyz - a.xyz; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.), d = length(pa - ba * h) - mix(a.w, b.w, h);
  return (1. - smoothstep(-3., 30., d)) * smoothstep(skip - .22, skip + .2, h + step(skip, 0.));
}
// an upper lid comes down over a painted eye e = (x, y, half width, half height): stretched from the paint above it, with the lashes along its edge
vec2 lidded(vec2 q, vec4 e, inout float skin, inout float lash){
  if (e.z <= 0.) return q; vec2 d = (q - e.xy) / e.zw; float in_ = 1. - smoothstep(.8, 1.1, length(d)); if (in_ <= 0.) return q;
  float edge = -1. + 1.4 * lid, over = in_ * smoothstep(.0, .25, lid) * (1. - smoothstep(edge - .12, edge + .12, d.y));
  skin = max(skin, over); lash = max(lash, in_ * smoothstep(.3, .8, lid) * exp(-pow((d.y - edge) / .2, 2.))); return vec2(q.x, mix(q.y, e.y - e.w * .8, over * .75));
}
float lum(vec3 n){ return .40 + .60 * pow(.5 + .5 * dot(n, light), 1.35); }
void main(){
  vec3 n = normalize(vN), c, under = vec3(0.); float join = 1., sewn = 0.;
  if (joins > .5) {                                     // cloth melts into the jacket it is sewn to; everything else is simply in front or behind
    vec2 px = gl_FragCoord.xy / res, dx = vec2(1.2, 0.) / res; vec4 bb = texture2D(body, px);
    float ba = min(bb.a, min(min(texture2D(body, px + dx).a, texture2D(body, px - dx).a), min(texture2D(body, px + dx.yx * vec2(1., res.x / res.y)).a, texture2D(body, px - dx.yx * vec2(1., res.x / res.y)).a))); // reach a hair under the edge, so no light leaks between
    float bz = ba > .5 ? ba - 100. : -999., k = sleeve > .5 ? mix(13., 1., smoothstep(12., 46., vU.x)) : .9;
    if (sleeve > .5 && bz > -900.) { under = bb.rgb; sewn = 1. - smoothstep(3., 36., vU.x);
      vec2 w = 9. * res.x / 2568. / res; float all_ = 0.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; all_ += step(.5, texture2D(body, px + vec2(cos(a), sin(a)) * w).a) + step(.5, texture2D(body, px + vec2(cos(a), sin(a)) * w * .5).a); }
      sewn *= smoothstep(.5, .95, all_ / 16.); }                     // ...and fades before the jacket's outline, so its edge is not drawn across the sleeve
    join = smoothstep(-k, k, vP.z - bz); if (join < .004) discard;
  }
  if (painted > .5) {
    vec2 q = vec2(vR.x, -vR.y); float dark = 0.;
    if (gape > .01) {                                   // lips part along the painted line
      float dx = (q.x - mouth.x) / mouth.z, o = gape * mouth.w * max(0., 1. - dx * dx), dy = q.y - mouth.y - dx * mouth.z * .06;
      if (dy > 0.) { dark = 1. - smoothstep(o - .7, o + .3, dy); q.y -= o * (1. - smoothstep(o, o + 13., dy)); }
    }
    float skin = 0., lash = 0.; if (lid > .01) { q = lidded(q, eyeA, skin, lash); q = lidded(q, eyeB, skin, lash); }
    // paint that was edge-on to Hopper has no detail to show when it comes round: let it go soft and fall into shade
    vec3 n0 = normalize(vN0); float side = (1. - smoothstep(.12, .62, abs(n0.z))) * smoothstep(.004, .05, 1. - dot(n, n0));
    c = texture2D(map, (q - box.xy) / (box.zw - box.xy), side * 4.5).rgb * (1. - side * shadeSide);
    if (clean > 0.) c = mix(c, texture2D(map2, (q - box.xy) / (box.zw - box.xy), side * 4.5).rgb * (1. - side * shadeSide), clean);
    c = mix(c, c * .30 + vec3(.05, .015, .01), dark * .8); if (lid > .01) c = mix(mix(c, texture2D(map, (eyeA.xy + vec2(0., eyeA.w * 1.6) - box.xy) / (box.zw - box.xy)).rgb * .8, skin * .38), vec3(.17, .09, .06), lash * .7);
    if (back > .5 && q.x < 2125. && q.y > 764. && q.y < 812. && side > 0.) c = mix(c, vec3(.36, .19, .10) * (.75 + .5 * c.r), side * smoothstep(-.1, .3, n0.x) * smoothstep(764., 780., q.y) * (1. - smoothstep(800., 812., q.y)));   // the back of his head is hair
    if (back > .5 && side > 0. && n0.x > -.1) {            // seen from behind he is plain cloth, painted by the same light as his sleeves
      float cloth = max(smoothstep(806., 818., q.y + (q.x - 2125.) * .3), 1. - smoothstep(760., 770., q.y)), lit = pow(clamp(.5 + .5 * dot(n, light), 0., 1.), 1.5) + .10 + (texture2D(noise, vec2(vR.z, vR.y) / 130.).r - .5) * .12;
      vec3 w = texture2D(ramp, vec2(clamp(lit, .01, .99) * .98 + .01, (${row.white}. + .5) / ${NROW.toFixed(1)})).rgb + (texture2D(noise, vec2(vR.z, vR.y) / 47.).g - .5) * .04;
      w *= 1. - .16 * exp(-pow(vR.z / 5., 2.)) * smoothstep(830., 850., q.y);                     // the seam down the middle of the back
      c = mix(c, w * lum(normalize(vec3(vN0.xy, abs(vN0.z)))) / lum(n), side * cloth * smoothstep(-.1, .25, n0.x));
    }
    if (limbK > 0.) { float o = max(max(shadeBy(limb[0], limb[1], .28), shadeBy(limb[1], limb[2], 0.)), max(shadeBy(limb[3], limb[4], .28), shadeBy(limb[4], limb[5], 0.))); c *= mix(vec3(1.), vec3(.50, .60, .60), o * limbK); }
    c *= clamp(lum(n) / lum(normalize(vec3(vN0.xy, abs(vN0.z)))), .55, 1.45);
  } else {
    if (sheet > .5 && n.y < 0.) n = -n;
    vec4 z = texture2D(noise, vU / 130.);
    float v = pow(clamp(.5 + .5 * dot(n, light), 0., 1.), 1.5);
    if (wet > .5) { v = .25 + .5 * v; float s = n.x * .5 + .5; v += .42 * smoothstep(.10, .0, abs(s - .36)) - .3 * smoothstep(.16, .0, abs(s - .62)) + .25 * smoothstep(.07, 0., abs(s - .8)); }
    v += (z.r - .5) * .15 + sleeve * .06;
    float h = vP.y - (plane.x + plane.y * vP.x + plane.z * vP.z);
    if (plane.w > .5) v *= mix(1., mix(.5, 1., smoothstep(-1., 20., h)), smoothstep(ledge.x - 6., ledge.x + 10., vP.z) * (1. - smoothstep(ledge.y - 4., ledge.y + 8., vP.z)));   // contact shade, only over the counter itself
    c = texture2D(ramp, vec2(clamp(v, .01, .99) * .98 + .01, (vT + .5) / ${NROW.toFixed(1)})).rgb;
    if (swatchK > 0.) c += (texture2D(swatch, vU / swatchK).rgb - .5) * 1.15; else c += (texture2D(noise, vU / 47.).g - .5) * .05;
  }
  if (imprint > 0. && painted < .5) c = mix(c, texture2D(map, (vRest - box.xy) / (box.zw - box.xy)).rgb, imprint * (sleeve > .5 ? 1. - smoothstep(66., 92., vU.x) : 1.));   // still wearing Hopper's paint
  c = mix(c, under, sewn * (1. - imprint));                              // at the shoulder it takes its colour from the jacket underneath
  if (fireK > 0.) { vec3 d = fire - vP; float r2 = dot(d, d); c += c * vec3(5., 2.4, .8) * fireK * max(0., dot(n, normalize(d)) * .7 + .3) * exp(-r2 / 1500.); }
  if (uPass.w > 0.) { vec3 l = normalize(vec3(uPass.x - vP.x, -uPass.y - vP.y, uPass.z)); float d = abs(uPass.x - vP.x), k = clamp(dot(n, l) * .8 + .2, 0., 1.); k = k * k * exp(-d / 520.) * uPass.w; c = 1. - (1. - c) * exp(-(c * 1.5 + .05) * vec3(1., .86, .58) * k); }      // a car going by
  gl_FragColor = zout > .5 ? vec4(c, vP.z + 100.) : vec4(c, 1.) * alpha * join;
}`;

export function paintMaterial(o) {
  const u = {
    map: { value: o.map ?? null }, ramp: { value: rampTex }, noise: { value: noiseTex }, box: { value: new THREE.Vector4(...(o.box ?? [0, 0, 1, 1])) },
    light: { value: o.set.light }, plane: { value: o.onCounter ? o.set.plane : new THREE.Vector4() }, ledge: { value: o.set.ledge }, d0: { value: o.set.d }, alpha: { value: 1 }, painted: { value: o.map ? 1 : 0 }, wet: { value: o.wet ? 1 : 0 }, sheet: { value: o.sheet ? 1 : 0 },
    mouth: { value: new THREE.Vector4() }, gape: { value: 0 }, shadeSide: { value: o.shadeSide ?? .1 }, jawY: { value: 0 }, B: { value: Array.from({ length: NB }, () => new Matrix4()) }, fire: o.set.fire, fireK: o.set.fireK,
    body: o.set.zmap, res: o.set.res, joins: { value: o.joins ? 1 : 0 }, sleeve: { value: o.sleeve ? 1 : 0 }, swatch: { value: o.swatch ?? noiseTex }, swatchK: { value: o.swatch ? o.swatch.image.width : 0 }, clean: { value: 0 }, limb: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 9999, 0, 0)) }, limbK: { value: 0 }, back: { value: o.back ? 1 : 0 }, imprint: { value: 0 }, zout: { value: 0 }, uPass: AIR.uPass, eyeA: { value: new THREE.Vector4() }, eyeB: { value: new THREE.Vector4() }, lid: { value: 0 }, map2: { value: o.map2 ?? o.map ?? null },
  };
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, uniforms: u, side: THREE.DoubleSide, transparent: true, depthTest: true, depthWrite: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** One group of figures sharing a depth, a light and a counter to lean on. */
export class Set3 {
  constructor(st, d, light, counter) {
    Object.assign(this, { st, d, light: new Vector3(...light).normalize(), counter, fire: { value: new Vector3() }, fireK: { value: 0 }, zmap: { value: noiseTex }, res: { value: new THREE.Vector2(1, 1) } });
    this.plane = new THREE.Vector4(...counter.plane(), 1); this.ledge = new THREE.Vector2(counter.zFar, counter.zNear); this.fence();
  }
  /** clears depth, so what follows is sorted afresh */
  fence() {
    const st = this.st;
    const fence = new THREE.Mesh(new THREE.PlaneGeometry(.001, .001), new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: false, depthTest: false }));
    fence.onBeforeRender = r => { r.state.buffers.depth.setMask(true); r.clearDepth(); }; fence.frustumCulled = false; fence.position.z = -5; st.add(fence);
  }
  /** Remember how deep the torso is at every pixel; sleeves, hands and props drawn after this test against it themselves. */
  torso(b) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), sc = new THREE.Scene(), m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...b.u, zout: { value: 1 }, body: { value: noiseTex } }, side: THREE.DoubleSide }), o = new THREE.Mesh(b.mesh.geometry, m); o.frustumCulled = false; sc.add(o);
    this.zmap.value = rt.texture; this.joined = true; const size = new THREE.Vector2(), old = new THREE.Color();
    this.st.before.push((gl, cam) => { gl.getDrawingBufferSize(size); if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y); this.res.value.copy(size); gl.getClearColor(old); const al = gl.getClearAlpha(); gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); sc.background = null; gl.clear(); gl.render(sc, cam); gl.setRenderTarget(null); gl.setClearColor(old, al); });
    this.fence(); this.redepth = () => { const m = paintMaterial({ set: this }); m.uniforms.B = b.u.B; m.uniforms.jawY = b.u.jawY; m.colorWrite = false; const o = new THREE.Mesh(b.mesh.geometry, m); o.frustumCulled = false; this.st.add(o); };
  }
  /** invisible, but solid: hides whatever is behind it and leaves the painting showing */
  solid(quads) {
    const pos = [], idx = [];
    for (const q of quads) { const i = pos.length / 3; for (const p of q) pos.push(p.x, p.y, p.z); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); rigid(g);
    const m = paintMaterial({ set: this }); m.colorWrite = false; const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.st.add(o); return o;
  }
}
function rigid(g, tone = 0) {
  const n = g.attributes.position.count, bi = new Float32Array(n * 4), bw = new Float32Array(n * 4); for (let i = 0; i < n; i++) bw[i * 4] = 1;
  if (!g.attributes.bi) { g.setAttribute('bi', new THREE.BufferAttribute(bi, 4)); g.setAttribute('bw', new THREE.BufferAttribute(bw, 4)); }
  if (!g.attributes.rest) g.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.jaw) g.setAttribute('jaw', new THREE.BufferAttribute(new Float32Array(n), 1));
  if (!g.attributes.tone) g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(n).fill(tone), 1));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- bones and bodies
export class Bone {
  constructor(pivot, parent = null) { this.pivot = pivot; this.parent = parent; this.rot = new THREE.Euler(0, 0, 0, 'YXZ'); this.off = new Vector3(); this.m = new Matrix4(); }
  update() {
    const p = this.pivot;
    this.m.makeRotationFromEuler(this.rot).setPosition(p.x + this.off.x, p.y + this.off.y, p.z + this.off.z).multiply(_m.makeTranslation(-p.x, -p.y, -p.z));
    if (this.parent) this.m.premultiply(this.parent.m);
    return this;
  }
  at(p, o = new Vector3()) { return o.copy(p).applyMatrix4(this.m); }
}

let DATA;
export async function loadFigures() {
  const base = import.meta.env.BASE_URL + 'layers/';
  const [meta, bin] = await Promise.all([fetch(`${base}figures.json?v=${__V__}`).then(r => r.json()), fetch(`${base}figures.bin?v=${__V__}`).then(r => r.arrayBuffer())]);
  const tex = {};
  await Promise.all(Object.entries(meta._tex).map(async ([k, box]) => { const img = new Image(); img.src = `${base}${k}.webp?v=${__V__}`; await img.decode(); const t = raw(new THREE.Texture(img)); t.flipY = false; t.anisotropy = 4; if (k.startsWith('swatch')) t.wrapS = t.wrapT = THREE.RepeatWrapping; tex[k] = { tex: t, box, img }; }));
  DATA = { meta, bin, tex }; return tex;
}
function readMesh(name, unit, origin) {
  const m = DATA.meta[name], q = new Int16Array(DATA.bin, m.at[0], m.verts * 4), nn = new Int8Array(DATA.bin, m.at[1], m.verts * 4), pos = new Float32Array(m.verts * 3), nor = new Float32Array(m.verts * 3);
  for (let i = 0; i < m.verts; i++) for (let k = 0; k < 3; k++) { pos[i * 3 + k] = (q[i * 4 + k] * unit + (origin?.[k] ?? 0)) * (origin && k === 1 ? -1 : 1); nor[i * 3 + k] = nn[i * 4 + k] / 127; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(DATA.bin, m.at[2], m.tris * 3), 1)); return { g, m };
}

/** A painted form. weigh(x, y, z) returns one weight per bone (painting coordinates). */
export class Body {
  constructor(set, name, bones, weigh, o = {}) {
    const { g } = readMesh(name, 1 / 32, DATA.meta[name].origin), p = g.attributes.position, n = p.count, bi = new Float32Array(n * 4), bw = new Float32Array(n * 4), jaw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = -p.getY(i), z = p.getZ(i), w = weigh ? weigh(x, y, z) : [1], s = w.reduce((a, b) => a + b, 0);
      w.map((v, k) => [v / s, k]).sort((a, b) => b[0] - a[0]).slice(0, 4).forEach(([v, k], j) => { bi[i * 4 + j] = k; bw[i * 4 + j] = v; });
      if (o.jaw) jaw[i] = o.jaw(x, y);
    }
    g.setAttribute('bi', new THREE.BufferAttribute(bi, 4)); g.setAttribute('bw', new THREE.BufferAttribute(bw, 4)); g.setAttribute('jaw', new THREE.BufferAttribute(jaw, 1)); rigid(g);
    const T = DATA.tex[o.tex ?? name]; this.bones = bones;
    this.mesh = new THREE.Mesh(g, paintMaterial({ set, map: T.tex, box: T.box, shadeSide: o.shadeSide, joins: o.joins, map2: o.clean && DATA.tex[o.clean].tex, back: o.back })); this.mesh.frustumCulled = false; this.u = this.mesh.material.uniforms;
    if (o.mouth) this.u.mouth.value.set(...o.mouth); if (o.eyes) { this.u.eyeA.value.set(...o.eyes[0]); if (o.eyes[1]) this.u.eyeB.value.set(...o.eyes[1]); }
    set.st.add(this.mesh);
  }
  /** How thick he is at a point of the resting silhouette (0 outside it); smooth, and tapering to nothing at the outline. */
  thickness(x, y) {
    if (!this.vol) {
      const P = this.mesh.geometry.attributes.position, G = 4, v = this.vol = { G, x0: 1e9, y0: 1e9, w: 0, h: 0 }; let x1 = -1e9, y1 = -1e9;
      for (let i = 0; i < P.count; i++) { v.x0 = Math.min(v.x0, P.getX(i)); x1 = Math.max(x1, P.getX(i)); v.y0 = Math.min(v.y0, P.getY(i)); y1 = Math.max(y1, P.getY(i)); }
      v.x0 -= 8; v.y0 -= 8; v.w = Math.ceil((x1 - v.x0) / G) + 4; v.h = Math.ceil((y1 - v.y0) / G) + 4; v.t = new Float32Array(v.w * v.h);
      for (let i = 0; i < P.count; i++) { const k = Math.round((P.getY(i) - v.y0) / G) * v.w + Math.round((P.getX(i) - v.x0) / G); v.t[k] = Math.max(v.t[k], P.getZ(i)); }
    }
    const v = this.vol, fx = (x - v.x0) / v.G, fy = (y - v.y0) / v.G, i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= v.w - 1 || j >= v.h - 1) return 0;
    const a = fx - i, b = fy - j, k = j * v.w + i, t = v.t; return (t[k] * (1 - a) + t[k + 1] * a) * (1 - b) + (t[k + v.w] * (1 - a) + t[k + v.w + 1] * a) * b;
  }
  /** where two sleeves are, so they can shade the cloth behind them */
  shadeFrom(arms, k) { const L = this.u.limb.value; arms.forEach((a, i) => [a.S, a.E, a.W].forEach((p, j) => L[i * 3 + j].set(p.x, a.on ? p.y : 9999, p.z, a.r[j] * .8))); this.u.limbK.value = k; }
  update() { this.bones.forEach((b, i) => this.u.B.value[i].copy(b.m)); }
}

/** Something rigid made of ramp-painted parts. */
export class Prop {
  constructor(set, geos, o = {}) { this.m = new Matrix4(); this.mats = []; this.parts = [];
    for (const g of geos) { const m = paintMaterial({ set, onCounter: true, wet: g.wet, joins: set.joined }), o = new THREE.Mesh(g, m); o.frustumCulled = false; set.st.add(o); this.mats.push(m); this.parts.push(o); }
    this.show(false); }
  show(v) { this.on = v; this.parts.forEach(p => { p.visible = v; }); }
  place(pos, q, s = 1) { this.m.compose(pos, q, s.isVector3 ? s : _s.set(s, s, s)); this.mats.forEach(m => m.uniforms.B.value[0].copy(this.m)); }
}
export function lathe(profile, tone, o = {}) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), o.seg ?? 28); if (o.at) g.translate(...o.at);
  const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, u.getX(i) * 60, p.getY(i)); g.wet = o.wet; return rigid(g, row[tone]);
}
export function wire(pts, r, tone, o = {}) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new Vector3(...p))), 24, r, 8); if (o.taper) { const p = g.attributes.position, c = new THREE.CatmullRomCurve3(pts.map(p => new Vector3(...p))); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 9) / 24; c.getPointAt(t, _a); _b.fromBufferAttribute(p, i).sub(_a).multiplyScalar(lerp(1, o.taper, t)).add(_a); p.setXYZ(i, _b.x, _b.y, _b.z); } g.computeVertexNormals(); }
  g.wet = o.wet; return rigid(g, row[tone]);
}

// ---------------------------------------------------------------- sleeves
const RN = 64, RM = 24;
export class Arm {
  /** o: L1, L2, r: [shoulder, elbow, cuff], tone, shirt, hand: length, skin, left */
  constructor(set, o) {
    Object.assign(this, o); this.set = set; this.S = new Vector3(); this.E = new Vector3(); this.W = new Vector3(); this.over = 0;
    const n = (RN + 3) * (RM + 1), g = new THREE.BufferGeometry(), idx = [], tone = new Float32Array(n).fill(row[o.tone]);
    for (let j = 0; j < RN + 2; j++) for (let i = 0; i < RM; i++) { const a = j * (RM + 1) + i, b = a + 1, c = a + RM + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    for (let i = (RN + 1) * (RM + 1); i < n; i++) tone[i] = o.tone === 'white' ? row.white : row.black; // inside of the cuff
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('tone', new THREE.BufferAttribute(tone, 1)); g.setIndex(idx); rigid(g);
    this.mesh = new THREE.Mesh(g, paintMaterial({ set, onCounter: true, joins: set.joined, sleeve: true, swatch: o.swatch })); this.mesh.frustumCulled = false; set.st.add(this.mesh);
    this.hand = new Hand(set, o); if (o.shirt) { this.shirt = new Prop(set, [lathe([[o.r[2] * .8, -7], [o.r[2] * .84, 0], [o.r[2] * .8, 6]], o.shirt)]); }
    this.show(false);
  }
  show(v) { this.on = v; this.mesh.visible = v; this.hand.mesh.visible = v; this.shirt?.show(v); }
  /** take the paint of the picture as it lies on the arm right now, and keep it on the cloth as the arm moves */
  wear(plate) {
    for (const o of [this.mesh, this.hand.mesh]) { const u = o.material.uniforms; u.map.value = plate.tex; u.box.value.set(...plate.box); }
    const P = this.mesh.geometry.attributes.position, R = this.mesh.geometry.attributes.rest; for (let i = 0; i < P.count; i++) R.setXY(i, P.getX(i), -P.getY(i)); R.needsUpdate = true;
    const g = this.hand.mesh.geometry, H = g.attributes.position, Q = g.attributes.rest, bi = g.attributes.bi, bw = g.attributes.bw, v = new Vector3(), s = new Vector3();
    for (let i = 0; i < H.count; i++) { s.set(0, 0, 0); v.fromBufferAttribute(H, i); for (let j = 0; j < 4; j++) { const w = bw.array[i * 4 + j]; if (w) s.addScaledVector(_p.copy(v).applyMatrix4(this.hand.w[bi.array[i * 4 + j]]), w); } Q.setXY(i, s.x, -s.y); } Q.needsUpdate = true;
  }
  /** a: how far it has faded in; k: how much of the painting it still wears */
  blend(a, k, hk = k) { for (const [o, q] of [[this.mesh, k], [this.hand.mesh, hk]]) { o.material.uniforms.alpha.value = a; o.material.uniforms.imprint.value = q; } this.shirt?.mats.forEach(m => { m.uniforms.alpha.value = a * (1 - k); }); }
  /** Places the whole arm for a hand that wants to be at hand.pos / hand.q.
   *  Bones keep their length. The elbow is free to swivel round the line from shoulder to wrist, so every
   *  swivel is scored for comfort (joint limits, gravity, ribs, counter) and the arm drifts to the best one.
   *  Whatever is asked for, the wrist and elbow never leave their human range. */
  reach(S, hint, floor = 6, firm = .30) {
    const h = this.hand, B = this.frame(), c = this.set.counter, dt = clamp(clock.t - (this.kt ?? -9), 0, 1), fresh = dt >= .4 || !this.dir; this.kt = clock.t;
    const { L1, L2 } = this, max = L1 + L2 - 1, min = Math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(FLEX)), D = new Vector3(), Wr = new Vector3(), side = this.dir ??= new Vector3(0, -1, 0);
    this.inv = (this.inv ?? new Matrix4()).copy(this.torso.bone.m).invert(); this.own = this.torso.own(this.left);
    this.S.copy(S); this.over = 0; let a = 0, r = 0;
    const span = () => {
      if (!this.free) h.pos.y += c.sink(h.pos, floor);
      Wr.copy(h.frame()); if (!this.free) Wr.y += c.sink(Wr, this.r[2] * .8);
      this.surface(Wr, this.r[2] * .7); D.copy(Wr).sub(this.S); let d = D.length();
      if (d > max * .93) { const give = Math.min(11, d - max * .93); this.S.addScaledVector(D, give / d); d -= give; D.copy(Wr).sub(this.S); } // the shoulder gives a little
      if (d > max) { this.over = Math.max(this.over, d - max); d = max; } if (d < min) d = min;
      D.setLength(d); this.W.copy(this.S).add(D); D.divideScalar(d); a = (L1 * L1 - L2 * L2 + d * d) / (2 * d); r = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    };
    const flat = v => { v.addScaledVector(D, -v.dot(D)); if (v.lengthSq() < 1e-4) v.copy(B.out).addScaledVector(D, -D.dot(B.out)); return v.normalize(); };
    const put = v => this.E.copy(this.S).addScaledVector(D, a).addScaledVector(v, r);
    span(); flat(side);
    // score every way round, then travel there by the side that does not go through him
    const n = 48, K = this.ring ??= new Float32Array(n), Q = this.ribring ??= new Float32Array(n), v = new Vector3(), hv = flat(new Vector3().copy(hint)), score = an => { v.copy(side).applyAxisAngle(D, an); return this.cost(put(v), B) + firm * (1 - v.dot(hv)); };
    let best = 1e9, bi = 0; for (let i = 0; i < n; i++) { K[i] = score(i / n * 2 * Math.PI); Q[i] = this.body_; const near = Math.min(i, n - i) / n * 2, k = K[i] + (fresh ? 0 : .12 * near); if (k < best) { best = k; bi = i; } }
    let fine = bi / n * 2 * Math.PI, fk = K[bi]; for (const w of [.06, .03, .015]) for (const q of [-w, w]) { const k = score(fine + q); if (k < fk) { fk = k; fine += q; } }
    // two ways to get there: take the one that is comfortable all along, not just at the end
    const hard = i => Math.min(40, Math.max(0, K[i % n] - best)) + 2 * Q[i % n]; let up = 0, dn = 0; for (let i = 1; i < bi; i++) up += hard(i); for (let i = bi + 1; i < n; i++) dn += hard(i);
    const fwd = fine < 0 ? 0 : fine, bwd = fwd - 2 * Math.PI, lean = Math.sign(this.spin ?? 0) * 6; let turn = up + fwd * 4 - lean < dn - bwd * 4 + lean ? fwd : bwd; if (fine < 0) turn = fine; else if (Math.min(fwd, -bwd) < .35) turn = fwd < -bwd ? fwd : bwd;
    const pace = Q[0] > 6 ? 9 : 4.2, want = fresh ? turn : clamp(turn * 8, -pace, pace); this.spin = fresh ? 0 : lerp(this.spin ?? 0, want, 1 - Math.exp(-dt * 18));
    side.applyAxisAngle(D, fresh ? turn : clamp(this.spin * dt, -Math.abs(turn), Math.abs(turn))).normalize(); put(side);
    if (h.auto > 0) { h.q.slerp(this.natural(), h.auto); span(); flat(side); put(side); }
    // the hand gives way before the wrist does
    for (let i = 0; i < 4; i++) { if (!this.easeWrist()) break; span(); flat(side); put(side); }
    if (!fresh && this.lastQ) { const mx = 9 * dt; if (this.lastQ.angleTo(h.q) > mx) { h.q.copy(this.lastQ.clone().rotateTowards(h.q, mx)); span(); flat(side); put(side); } } (this.lastQ ??= new Quaternion()).copy(h.q);
    h.pos.copy(this.W).add(_b.copy(h.grip).applyMatrix4(h.M.setPosition(0, 0, 0)));
    this.surface(this.E, this.r[1] * .7);
    // whatever happens, the elbow travels: smoothed relative to the body it hangs from
    const el = _p.copy(this.E).applyMatrix4(this.inv); if (fresh || !this.el) this.el = el.clone(); else { this.el.lerp(el, 1 - Math.exp(-dt * 20)); this.E.copy(this.el).applyMatrix4(this.torso.bone.m); v.copy(this.E).sub(this.S); flat(v); put(v); this.surface(this.E, this.r[1] * .7); }
    this.N = new Vector3().crossVectors(D, side).normalize(); h.pose(this.W);
  }
  /** the body the arm hangs from: which way is up, forward and outward for it right now */
  frame() { const b = this.torso, m = b.bone.m, o = this.B ??= { up: new Vector3(), fw: new Vector3(), out: new Vector3(), lo: new Vector3(), hi: new Vector3() }; o.up.copy(b.up).transformDirection(m); o.fw.copy(b.fw).transformDirection(m); o.out.copy(b.out).multiplyScalar(this.left === b.leftOut ? 1 : -1).transformDirection(m); b.bone.at(b.lo, o.lo); b.bone.at(b.hi, o.hi); return o; }
  /** wrist: [flexion, sideways, twist], elbow and shoulder angles, in radians */
  angles(E, B) {
    const h = this.hand, u = _u.copy(E).sub(this.S).normalize(), f = _f.copy(this.W).sub(E).normalize(), X = _x.set(1, 0, 0).applyQuaternion(h.q), Z = _z.set(0, 0, 1).applyQuaternion(h.q), Y = _y.crossVectors(Z, X).multiplyScalar(this.left ? -1 : 1);
    const t = _t.copy(u).negate().addScaledVector(f, u.dot(f)), bent = t.length(); t.normalize(); const th = _s.copy(Y).addScaledVector(f, -Y.dot(f)).normalize();
    const flex = Math.acos(clamp(u.dot(f), -1, 1)), o = this.ang ??= {}; o.flex = flex; o.wristF = Math.atan2(f.dot(Z), Math.max(.05, f.dot(X))) ; o.wristS = Math.atan2(f.dot(Y), Math.max(.05, f.dot(X))); if (f.dot(X) < 0) { o.wristF *= 1.6; o.wristS *= 1.6; }
    o.twist = bent > .2 ? Math.acos(clamp(t.dot(th), -1, 1)) : 0; o.back = Math.asin(clamp(-u.dot(B.fw), -1, 1)); o.across = Math.asin(clamp(-u.dot(B.out), -1, 1)); o.raise = Math.asin(clamp(u.dot(B.up), -1, 1));
    const fold = _v.copy(f).addScaledVector(u, -f.dot(u)), ref = _w.copy(B.fw).addScaledVector(B.out, -.55).addScaledVector(B.up, .35); ref.addScaledVector(u, -ref.dot(u)); o.fold = flex > .3 ? fold.angleTo(ref) * Math.min(1, (flex - .3) / .4) : 0; return o;
  }
  /** how far p (a ball of radius r) is short of clearing the body on this arm's own side, in px */
  within(p, r) { const q = _v.copy(p).applyMatrix4(this.inv), t = this.torso.body.thickness(q.x, q.y); return t <= .5 ? 0 : Math.max(0, t + r - q.z * this.own) * Math.min(1, t / 12); }
  /** slide p straight out to the skin if it has sunk below it */
  surface(p, r) { const w = this.within(p, r); if (w > 0) p.addScaledVector(_w.set(0, 0, this.own).transformDirection(this.torso.bone.m), w); return w; }
  cost(E, B) {
    const o = this.angles(E, B), up = (x, l) => { const d = x - l; return d > 0 ? d * d : 0; }, c = this.set.counter; let k = 0;
    k += .22 * (o.wristF ** 2 + 2 * o.wristS ** 2) + 16 * up(Math.abs(o.wristF), .85) + 22 * up(Math.abs(o.wristS), .42) + 9 * up(o.twist, 1.4);
    k += 14 * up(o.back, .55) + 12 * up(o.across, .40) + 14 * up(o.raise, -.12) + 9 * up(o.fold, 1.25);
    k += .95 * (E.y - this.S.y) / this.L1 + .35 * up(-o.across, .75);        // elbows are heavy, and stay near the body
    if (!this.free) { let m = c.sink(E, this.r[1] * .9); for (const q of [.4, .7]) m = Math.max(m, c.sink(_p.copy(this.S).lerp(E, q), this.r[1] * .85)); for (const q of [.3, .6, .85]) m = Math.max(m, c.sink(_p.copy(E).lerp(this.W, q), lerp(this.r[1], this.r[2], q) * .8)); k += .11 * m * m + .08 * m; }
    let rb = this.within(E, this.r[1] * .6); rb = Math.max(rb, this.within(_p.copy(this.S).lerp(E, .7), this.r[1] * .4)); for (const q of [.3, .6]) rb = Math.max(rb, this.within(_p.copy(E).lerp(this.W, q), this.r[2] * .5)); this.body_ = rb; k += .05 * rb * rb + .25 * rb; return k;
  }
  /** an idle hand just continues the forearm, thumb forward, palm turned in */
  natural() {
    const f = new Vector3().copy(this.W).sub(this.E).normalize(), u = new Vector3().copy(this.E).sub(this.S).normalize(), t = u.clone().negate().addScaledVector(f, u.dot(f)), k = sstep(.1, .5, t.length());
    const T = new Vector3().copy(this.B.fw).addScaledVector(f, -f.dot(this.B.fw)).normalize().lerp(t.normalize(), k * .7); T.addScaledVector(f, -T.dot(f)).normalize().applyAxisAngle(f, this.left ? .45 : -.45); if (this.left) T.negate();
    return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f, T, new Vector3().crossVectors(f, T)));
  }
  easeWrist() {
    const o = this.angles(this.E, this.B), e = Math.hypot(o.wristF / .95, o.wristS / .50), h0 = this.hand; let did = false;
    if (o.twist > 1.62 && o.flex > .25) {                // the forearm can only roll so far
      const f = new Vector3().copy(this.W).sub(this.E).normalize(), u = new Vector3().copy(this.E).sub(this.S).normalize(), t = u.clone().negate().addScaledVector(f, u.dot(f)).normalize(), Y = new Vector3(0, this.left ? -1 : 1, 0).applyQuaternion(h0.q); Y.addScaledVector(f, -Y.dot(f)).normalize();
      const sg = Math.sign(new Vector3().crossVectors(Y, t).dot(f)) || 1; h0.q.premultiply(new Quaternion().setFromAxisAngle(f, sg * (o.twist - 1.6) * sstep(.25, .6, o.flex))); did = true;
    }
    if (e <= 1) return did;
    const h = this.hand, X = new Vector3(1, 0, 0).applyQuaternion(h.q), f = new Vector3().copy(this.W).sub(this.E).normalize(), an = X.angleTo(f), ax = X.cross(f); if (ax.lengthSq() < 1e-6) return false;
    h.q.premultiply(new Quaternion().setFromAxisAngle(ax.normalize(), an * (1 - .97 / e))); return true;
  }
  update() {
    const { S, E, W: T, r, mesh, N } = this, P = mesh.geometry.attributes.position, U = mesh.geometry.attributes.uv, c = .27 * Math.min(this.L1, this.L2);
    const d1 = _a.copy(E).sub(S).normalize().clone(), d2 = _b.copy(T).sub(E).normalize().clone(), A = E.clone().addScaledVector(d1, -c), Bp = E.clone().addScaledVector(d2, c), beta = Math.acos(clamp(d1.dot(d2), -1, 1)), bend = beta / Math.PI, rho = c * .9 / Math.max(.05, Math.tan(Math.min(beta, 3) / 2));
    const l1 = this.L1 - c, l2 = T.distanceTo(Bp), lb = c * 1.7, B = this.B, C = S.clone().addScaledVector(B.out, -.62 * r[0] - 13).addScaledVector(B.up, r[0] * .30), l0 = C.distanceTo(S) + 6, root = S.clone().addScaledVector(d1, 20), L = l1 + lb + l2, turn = new Quaternion(), M = new Vector3(), p = new Vector3(), t = new Vector3(), v = new Vector3(); let k = 0;
    for (let j = 0; j < RN + 3; j++) {
      const jj = Math.min(j, RN), s = jj / RN * (L + l0) - l0; let u; M.copy(N);
      if (s < 20) {                                      // over the shoulder: collar bone, joint, upper arm
        const q = clamp((s + l0) / (20 + l0)), w = 1 - q; p.copy(C).multiplyScalar(w * w).addScaledVector(S, 2 * w * q).addScaledVector(root, q * q); t.copy(S).sub(C).multiplyScalar(w).addScaledVector(_p.copy(root).sub(S), q).normalize(); u = Math.max(0, s) / l1 * .42; M.applyQuaternion(turn.setFromUnitVectors(d1, t));
      } else if (s < l1) { p.copy(S).addScaledVector(d1, s); t.copy(d1); u = s / l1 * .42; }
      else if (s < l1 + lb) { const q = (s - l1) / lb, w = 1 - q; p.copy(A).multiplyScalar(w * w).addScaledVector(E, 2 * w * q).addScaledVector(Bp, q * q); t.copy(d1).multiplyScalar(w).addScaledVector(d2, q).normalize(); u = .42 + q * .16; }
      else { p.copy(Bp).addScaledVector(d2, s - l1 - lb); t.copy(d2); u = .58 + (s - l1 - lb) / l2 * .42; }
      let R = u < .5 ? lerp(r[0], r[1], sstep(0, .5, u)) : lerp(r[1], r[2], sstep(.5, 1, u));
      R *= 1 + (this.bulk ?? 0) * (1 - sstep(.5, .8, u));
      R *= Math.sqrt(clamp(1 - (1 - Math.min(1, (s + l0) / (r[0] * .7))) ** 2)) * (1 - .10 * sstep(6, -l0, s));
      if (j > RN) { R *= j === RN + 1 ? .86 : .8; p.addScaledVector(t, j === RN + 1 ? .4 : -7); }
      v.crossVectors(t, M).normalize(); this.sd = this.side(v, d1, d2); // which side of the sleeve is the inside of the elbow
      for (let i = 0; i <= RM; i++) {
        const a = i / RM * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), near = Math.exp(-(((u - .5) / .11) ** 2)), end = sstep(.72, .97, u), inner = Math.max(0, sa * this.sd);
        const groove = (f, ph, w) => { const g = f - Math.floor(f + ph) + ph - .5; return Math.exp(-(g * g) / (w * w)); }, pit = 1 - sstep(.04, .34, u);
        let q = 1 + near * bend * (.10 * inner - .30 * inner * groove(s * .085, ca * .22, .17) + .20 * Math.max(0, -sa * this.sd) ** 3)
          - .085 * end * groove(s * .088, ca * .30 + sa * .12, .16) - .07 * pit * groove(s * .06 + ca * .35, sa * .2, .15) - .03 * groove(s * .034 + a * .16, .3, .2) + .022 * Math.sin(s * .07 + a + this.L1);
        if (inner > 0 && s > l1 - c && s < l1 + lb + c) q *= Math.min(1, lerp(1, rho / (R * q * inner), near)); // cloth bunches inside the bend, it does not pass through itself
        if (j > RN) q = 1;
        const x = M.x * ca + v.x * sa, y = M.y * ca + v.y * sa, z = M.z * ca + v.z * sa, sag = j > RN ? 0 : Math.max(0, -y) * .1 * (1 - Math.abs(t.y));
        P.array[k * 3] = p.x + x * R * q; P.array[k * 3 + 1] = p.y + y * R * q - sag * R; P.array[k * 3 + 2] = p.z + z * R * q; U.array[k * 2] = s; U.array[k * 2 + 1] = a / 6.283 * 96; k++;
      }
    }
    P.needsUpdate = U.needsUpdate = true; this.normals(); 
    if (this.shirt) this.shirt.place(_a.copy(T).addScaledVector(d2, 1), _q.setFromUnitVectors(UP, d2));
  }
  side(v, d1, d2) { return Math.sign((d2.x - d1.x) * v.x + (d2.y - d1.y) * v.y + (d2.z - d1.z) * v.z) || 1; }
  normals() { const g = this.mesh.geometry; g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j < RN + 3; j++) { const a = j * (RM + 1), b = a + RM, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
}

// ---------------------------------------------------------------- hands
// curls: [knuckle, middle, tip] for index, middle, ring, little; then thumb [swing, bend, tip]
export const POSE = {
  relax: [.25, .4, .2, .35, .5, .25, .45, .55, .3, .55, .6, .3, .2, .15, .15],
  flat: [.10, .10, .05, .08, .10, .05, .10, .12, .05, .14, .14, .06, .0, .05, .05],
  press: [.30, .28, .10, .26, .30, .10, .28, .32, .10, .32, .34, .12, .1, .1, .1],
  cup: [.62, .72, .40, .66, .76, .42, .70, .80, .44, .74, .84, .46, .55, .30, .25],
  open: [.15, .30, .18, .16, .32, .2, .2, .36, .2, .26, .4, .22, -.1, .05, .05],
  fist: [1.25, 1.45, .85, 1.25, 1.45, .85, 1.28, 1.45, .85, 1.3, 1.45, .85, .95, .5, .45],
  smoke: [.22, .28, .12, .30, .36, .15, .85, 1.1, .6, 1.0, 1.2, .6, .45, .35, .3],
  pinch: [.75, .85, .4, .7, .9, .4, .8, 1.0, .5, .9, 1.1, .5, .75, .25, .2],
};
export const GRIP = { palm: [.46, 0, -.10], cup: [.47, .01, -.28], fist: [.50, 0, -.16], smoke: [.66, .10, 0], tips: [.80, .06, -.22], wrist: [0, 0, 0] };
/** orientation of a hand from where the fingers point and which way the palm faces (y up) */
export function facing(f, p) {
  const X = new Vector3(...f).normalize(), Z = new Vector3(...p).negate(); Z.addScaledVector(X, -Z.dot(X)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, new Vector3().crossVectors(Z, X), Z));
}
class Hand {
  constructor(set, o) {
    const { g, m } = readMesh('hand', 1 / 20000), p = g.attributes.position, uv = new Float32Array(m.verts * 2);
    const bi = new Uint8Array(DATA.bin, m.at[3], m.verts * 4), bw = new Uint8Array(DATA.bin, m.at[4], m.verts * 4);
    for (let i = 0; i < m.verts; i++) { uv[i * 2] = p.getX(i) * o.hand; uv[i * 2 + 1] = p.getY(i) * o.hand; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('bi', new THREE.BufferAttribute(new Float32Array(bi), 4)); g.setAttribute('bw', new THREE.BufferAttribute(new Float32Array(bw).map((v, i, a) => { const k = i & ~3; return v / (a[k] + a[k + 1] + a[k + 2] + a[k + 3]); }), 4)); rigid(g, row[o.skin]);
    this.mesh = new THREE.Mesh(g, paintMaterial({ set, onCounter: true, joins: set.joined })); this.mesh.frustumCulled = false; set.st.add(this.mesh);
    this.b = m.bones.map(([a, e]) => [new Vector3(...a), new Vector3(...e)]); this.L = o.hand; this.left = !!o.left; this.M = new Matrix4(); this.w = Array.from({ length: 16 }, () => new Matrix4());
    this.pos = new Vector3(); this.q = new Quaternion(); this.grip = new Vector3(...GRIP.palm); this.curl = POSE.relax.slice(); this.pole = new Vector3(0, -1, 0); this.auto = 0;
    const d = new Vector3().subVectors(this.b[13][1], this.b[13][0]).normalize(); this.thumbAxis = d.cross(new Vector3(.35, -.75, -.6)).normalize();
  }
  /** hand frame at the origin, then the wrist that puts the grip point where it is wanted */
  frame() {
    this.M.makeRotationFromQuaternion(this.q); const s = this.L; this.M.scale(_a.set(s, this.left ? -s : s, s));
    const g = _b.copy(this.grip).applyMatrix4(this.M); return this.wrist = (this.wrist ?? new Vector3()).copy(this.pos).sub(g);
  }
  pose(wrist) {
    this.M.setPosition(wrist); const c = this.curl, w = this.w, U = this.mesh.material.uniforms.B.value; w[0].copy(this.M);
    for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) {
      const i = 1 + f * 3 + j, a = this.b[i][0], par = j ? w[i - 1] : w[0];
      if (f < 4) { _m.makeRotationY(c[f * 3 + j]); if (!j) _m.premultiply(_m2.makeRotationZ((f - 1.4) * .10 * c[f * 3])); } // fingers converge as they close
      else _m.makeRotationAxis(this.thumbAxis, c[12 + j]);
      w[i].makeTranslation(a.x, a.y, a.z).multiply(_m).multiply(_m2.makeTranslation(-a.x, -a.y, -a.z)).premultiply(par);
    }
    for (let i = 0; i < 16; i++) U[i].copy(w[i]);
  }
  /** a point given in hand units, in the space of bone i */
  point(p, i = 0, o = new Vector3()) { return o.set(...p).applyMatrix4(this.w[i]); }
}

// ---------------------------------------------------------------- a rag with some give in it
export class Rag {
  constructor(set, w = 30, h = 19) {
    this.NX = 20; this.NY = 14; this.w = w; this.h = h; this.set = set; const n = (this.NX + 1) * (this.NY + 1), g = new THREE.PlaneGeometry(2, 2, this.NX, this.NY); this.uv0 = g.attributes.position.array.slice(); this.n = n;
    const u = g.attributes.uv; for (let i = 0; i < n; i++) u.setXY(i, this.uv0[i * 3] * w, this.uv0[i * 3 + 1] * h);
    rigid(g, row.rag); this.mesh = new THREE.Mesh(g, paintMaterial({ set, joins: set.joined })); this.mesh.frustumCulled = false; set.st.add(this.mesh); this.mesh.visible = false; this.lag = new Vector3(); this.last = new Vector3(); this.bunch = this.pad = 0;
  }
  update(at, dt) {
    if (!this.mesh.visible) { this.last.copy(at); return; }
    _a.copy(at).sub(this.last).divideScalar(Math.max(dt, .004)); this.last.copy(at); this.lag.lerp(_a.multiplyScalar(.055).clampLength(0, 16), 1 - Math.exp(-dt * 9));
    const P = this.mesh.geometry.attributes.position, c = this.set.counter, k = this.bunch, s = Math.sin, tw = this.lag.x * .12;
    for (let i = 0; i < this.n; i++) {
      const a = this.uv0[i * 3], b = this.uv0[i * 3 + 1], r = Math.min(1.3, Math.hypot(a, b)), an = Math.atan2(b, a), e = 1 + .16 * s(an * 3 + 1) + .10 * s(an * 5 + tw), drag = r * r;
      const x = at.x + a * this.w * e - this.lag.x * drag, z = at.z + b * this.h * e - this.lag.z * drag;
      const fold = 1.7 * s(a * 7 + b * 3 + tw) + 1.2 * s(b * 9 - a * 4) + .8 * s(a * 13 + 2), hgt = 1.6 + Math.max(0, 9 * Math.exp(-r * r * 2.2) + fold * 1.5 * (1 - r * .45) + 1.5);
      const fy = c.top(x, z) + hgt, u = Math.max(Math.abs(a), Math.abs(b)), ca = Math.cos(an), sa = s(an), top = Math.min(1, u / .45), hang = Math.max(0, u - .45) / .55;
      const R = 11 * s(top * PI / 2) * (1 - .5 * hang * hang) * (1 + .10 * s(an * 3 + 1 + u * 2) + .09 * s(an * 5 + u * 7)), hem = 9 + 1.6 * s(an * 2 + .6);   // held: gathered in the palm, a soft handful
      const q = this.pad, bx = lerp(at.x + ca * R * 1.1, at.x + a * 21 * e, q) - this.lag.x * drag * (.35 + .3 * hang), by = lerp(at.y - 1 - 10 * (1 - Math.cos(top * PI / 2)) - hem * hang, at.y - 5 + b * 19 * e - 4 * drag, q), bz = lerp(at.z + sa * R, at.z - 3 + fold * .5, q);   // pad: spread under a hand on something upright
      P.setXYZ(i, lerp(x, bx, k), lerp(fy, by, k), lerp(z, bz, k));
    }
    P.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    const N = this.mesh.geometry.attributes.normal; let up = 0; for (let i = 0; i < N.count; i++) up += N.getY(i) * Math.max(0, 1 - Math.hypot(this.uv0[i * 3], this.uv0[i * 3 + 1])); if (up < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));   // one side is the outside, all over
  }
}

/** soft dark contact on the varnish, strongest when something is about to touch down */
export class Shadows {
  constructor(set, n) {
    this.set = set; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(16,6,4,1)'); g.addColorStop(.5, 'rgba(16,6,4,.5)'); g.addColorStop(1, 'rgba(16,6,4,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = raw(new THREE.CanvasTexture(c)); this.q = Array.from({ length: n }, () => {
      const m = paintMaterial({ set, map: t, box: [0, 0, 1, 1] }); m.fragmentShader = 'uniform sampler2D map; uniform float alpha; varying vec2 vU; void main(){ vec4 c = texture2D(map, vU); gl_FragColor = vec4(c.rgb * c.a, c.a) * alpha; }'; m.depthWrite = m.depthTest = false;
      const g = rigid(new THREE.PlaneGeometry(2, 2)), o = new THREE.Mesh(g, m); o.frustumCulled = false; set.st.add(o); return o;
    }); this.i = 0;
  }
  begin() { this.i = 0; this.q.forEach(o => { o.visible = false; }); }
  cast(p, rx, rz, k = 1) {
    const c = this.set.counter; if (this.i >= this.q.length || !c.over(p.x, p.z)) return; const y = c.top(p.x, p.z), h = p.y - y, a = k * .75 * Math.exp(-Math.max(0, h) / 26); if (a < .03) return;
    const o = this.q[this.i++], g = o.geometry.attributes.position, s = 1 + Math.max(0, h) / 60; let i = 0; o.visible = true; o.material.uniforms.alpha.value = a;
    for (const b of [1, -1]) for (const q of [-1, 1]) { const x = p.x + q * rx * s, z = p.z - b * rz * s; g.setXYZ(i++, x, c.top(x, z) + .3, z); } g.needsUpdate = true;
  }
}

/** A counter top: a real surface with a back edge and a front edge, in painting coordinates.
 *  near(x)/far(x): y of the edge nearest us / furthest away; zNear, zFar their depths. */
export class Counter {
  constructor(o) { Object.assign(this, o); }
  topPx(x, z) { const n = this.near(x), f = this.far(x); return f + (n - f) * (z - this.zFar) / (this.zNear - this.zFar); }
  top(x, z) { return -this.topPx(x, z); }
  over(x, z) { return z > this.zFar - 2 && z < this.zNear + 2 && x > this.x0 && x < this.x1; }
  /** how far a ball at p has sunk into the counter (0 if clear) */
  sink(p, r) {
    if (p.x < this.x0 || p.x > this.x1 || p.z > this.zNear + 2) return 0; const t = this.top(p.x, Math.max(p.z, this.zFar)) + r - p.y; if (t <= 0) return 0;
    if (this.well) { const e = p.z + r - this.zFar; return e <= 0 ? 0 : Math.min(t, e); }           // pushed back over the edge or up on top, whichever is nearer
    return p.z > this.zFar - 2 ? t : 0;
  }
  plane() { const x0 = this.px ?? (this.x0 + this.x1) / 2, a = this.top(x0, this.zFar), b = (this.top(x0 + 100, this.zFar) - a) / 100, c = (this.top(x0, this.zNear) - a) / (this.zNear - this.zFar); return [a - b * x0 - c * this.zFar, b, c]; }
  /** quads: the top, then a skirt below its near edge */
  quads(step = 60, skirt = 260) { const q = []; for (let x = this.x0; x < this.x1; x += step) { const u = x + step; q.push([V(x, this.far(x), this.zFar), V(u, this.far(u), this.zFar), V(u, this.near(u), this.zNear), V(x, this.near(x), this.zNear)], [V(x, this.near(x), this.zNear), V(u, this.near(u), this.zNear), V(u, this.near(u) + skirt, this.zNear), V(x, this.near(x) + skirt, this.zNear)]); } return q; }
}
