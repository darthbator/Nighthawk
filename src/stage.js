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

const vert = `
attribute vec2 auv; varying vec3 vP; varying vec2 vUv;
void main(){ vP = position; vUv = auv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const frag = `
uniform sampler2D map; uniform vec4 box; uniform float alpha, shade; uniform bool proj, premul;
varying vec3 vP; varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  if (proj) { vec2 p = vec2(-vP.x, vP.y) / vP.z * ${F.toFixed(1)} + vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}); uv = (p - box.xy) / (box.zw - box.xy); }
  vec4 c = texture2D(map, uv);
  if (!premul) c.rgb *= c.a;
  c.rgb *= shade;
  gl_FragColor = c * alpha;
}`;

export function material(map, box, o = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { map: { value: map }, box: { value: new THREE.Vector4(...box) }, alpha: { value: 1 }, shade: { value: 1 }, proj: { value: !!o.proj }, premul: { value: !!o.premul } },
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
export function plate(tex, box, dfn, extra = 0) {
  const xs = steps(box[0] - extra, box[2] + extra, 40), ys = steps(box[1] - extra, box[3] + extra, 120);
  if (box[1] < 910 && box[3] > 910) { ys.push(910); ys.sort((a, b) => a - b); }
  const g = gridGeometry(xs, ys), p = g.attributes.position.array;
  let i = 0; for (const y of ys) for (const x of xs) { unproject(x, y, dfn(x, y), p, i); i += 3; }
  return mesh(g, material(tex, box, { proj: true }));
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
    this.order = 0; this.pull = 0; this.before = [];
    for (const e of ['resize', 'orientationchange', 'fullscreenchange']) addEventListener(e, () => { this.resize(); setTimeout(() => this.resize(), 250); }); this.resize();
  }
  add(o) { const m = o.mesh ?? o; m.renderOrder = this.order++; this.scene.add(m); return o; }
  resize() {
    const a = (W - 2 * INSET) / (H - 2 * INSET), [aw, ah] = area(), w = Math.min(aw, ah * a), h = w / a;
    Object.assign(this.frame.style, { width: w + 'px', height: h + 'px', left: (aw - w) / 2 + 'px', top: (ah - h) / 2 + 'px' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2)); this.gl.setSize(w, h, false);
    this.cam.aspect = a;
  }
  /** pull: 1 = back across the street, 0 = the painting */
  render() {
    const p = this.pull;
    this.cam.position.set(-0.92 * p, 0.12 * p, 3.4 * p);
    this.cam.fov = 2 * Math.atan((H / 2 - INSET) / F * (1 + 0.05 * p)) * 180 / Math.PI; this.cam.updateProjectionMatrix();
    this.draw();
  }
  draw() { for (const f of this.before) f(this.gl, this.cam); this.gl.render(this.scene, this.cam); }
}

export async function loadLayers(gl) {
  const base = import.meta.env.BASE_URL + 'layers/';
  const man = await (await fetch(`${base}manifest.json?v=${__V__}`)).json(), out = {};
  await Promise.all(Object.entries(man.layers).map(async ([k, box]) => {
    const img = new Image(); img.src = `${base}${k}.webp?v=${__V__}`; await img.decode();
    const t = new THREE.Texture(img); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = gl.capabilities.getMaxAnisotropy(); t.needsUpdate = true;
    out[k] = { tex: t, box, img };
  }));
  return out;
}
