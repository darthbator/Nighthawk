import * as THREE from 'three';
import { Easel, material, unproject, W, H, F } from './stage.js';
import { clamp, lerp, sstep, noise, clock, rand, ease, to, wait, during } from './clock.js';

const PI = Math.PI, TAU = PI * 2;
// ---------------------------------------------------------------- one loaded brush for everything drawn here
const drag = (() => {                         // paint pulled one way over canvas tooth
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d');
  for (let i = 0; i < 1500; i++) { const y = Math.random() * n, l = 12 + Math.random() * 46, a = Math.random() * .20; x.strokeStyle = Math.random() < .5 ? `rgba(196,206,176,${a * .6})` : `rgba(4,8,9,${a})`; x.lineWidth = .6 + Math.random() * 1.9; x.beginPath(); const q = Math.random() * n; x.moveTo(q, y); x.lineTo(q + l, y + Math.random() * 2 - 1); x.stroke(); }
  const d = x.getImageData(0, 0, n, n); for (let i = 0; i < d.data.length; i += 4) if ((i / 4 + (i / 4 / n | 0)) % 2) d.data[i + 3] *= .72; x.putImageData(d, 0, 0); return c;
})();
/** drag the brush over whatever has been drawn so far */
function paintOver(c, x, y, w, h, k = .8, rot = 0) { c.save(); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = k; const p = c.createPattern(drag, 'repeat'); p.setTransform(new DOMMatrix().translate(x, y).rotate(rot)); c.fillStyle = p; c.fillRect(x - w, y - h, w * 3, h * 3); c.restore(); }
const lit = (c, k, t = [1, 1, 1]) => `rgb(${c.map((v, i) => Math.round(clamp(v * k * t[i], 0, 255))).join(',')})`;
/** a limb: a string of points with a width at each */
function limb(c, pts, r) {
  const L = [], R = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push([pts[i][0] + nx * r[i], pts[i][1] + ny * r[i]]); R.unshift([pts[i][0] - nx * r[i], pts[i][1] - ny * r[i]]); }
  const q = [...L, ...R]; c.beginPath(); c.moveTo((q.at(-1)[0] + q[0][0]) / 2, (q.at(-1)[1] + q[0][1]) / 2); q.forEach((p, i) => { const n = q[(i + 1) % q.length]; c.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); }); c.closePath(); c.fill();
  for (const i of [0, pts.length - 1]) { c.beginPath(); c.arc(pts[i][0], pts[i][1], r[i], 0, TAU); c.fill(); }
}
const spline = (p, n = 6) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; o.push(b.map((_, j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); } } o.push(p.at(-1)); return o; };
/** two bones from a to b; bend says which way the joint goes */
function joint(a, b, l1, l2, bend) { const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - .01), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * bend, ux = dx / (d || 1), uy = dy / (d || 1); return [a[0] + ux * k - uy * h, a[1] + uy * k + ux * h]; }

// ---------------------------------------------------------------- a car, going by between them and the shops
function sedan() {
  const w = 1100, h = 430, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.translate(60, 40);
  const body = () => { x.beginPath(); x.moveTo(22, 268); x.bezierCurveTo(18, 236, 34, 196, 84, 160); x.bezierCurveTo(150, 112, 210, 66, 330, 50); x.bezierCurveTo(410, 41, 500, 44, 556, 60); x.bezierCurveTo(598, 74, 628, 104, 650, 136); x.bezierCurveTo(740, 138, 850, 146, 900, 176); x.bezierCurveTo(930, 196, 938, 236, 936, 276); x.lineTo(930, 300); x.lineTo(30, 300); x.closePath(); };
  { x.save(); x.translate(480, 336); x.scale(520, 26); const q = x.createRadialGradient(0, 0, .55, 0, 0, 1); q.addColorStop(0, 'rgba(6,10,10,.72)'); q.addColorStop(1, 'rgba(6,10,10,0)'); x.fillStyle = q; x.fillRect(-1, -1, 2, 2); x.restore(); }
  const g = x.createLinearGradient(0, 40, 0, 300); g.addColorStop(0, '#3b4a4a'); g.addColorStop(.30, '#1d2729'); g.addColorStop(.48, '#33413f'); g.addColorStop(.56, '#151c1e'); g.addColorStop(1, '#0c1112'); x.fillStyle = g; body(); x.fill();
  x.save(); body(); x.clip();
  x.strokeStyle = 'rgba(150,176,150,.30)'; x.lineWidth = 5; x.beginPath(); x.moveTo(90, 160); x.bezierCurveTo(200, 78, 300, 52, 430, 50); x.bezierCurveTo(540, 50, 600, 82, 642, 138); x.stroke(); x.strokeStyle = 'rgba(176,196,160,.34)'; x.lineWidth = 3; x.beginPath(); x.moveTo(60, 196); x.bezierCurveTo(260, 176, 560, 168, 900, 184); x.stroke(); x.restore();
  // glass: two side lights, a sliver of windscreen, someone at the wheel
  const pane = p => { x.beginPath(); p.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); }; x.lineJoin = 'round'; x.fillStyle = '#22333a'; pane([[232, 140], [262, 98], [330, 76], [392, 72], [392, 144]]); pane([[408, 72], [500, 74], [548, 90], [586, 142], [408, 144]]); pane([[576, 92], [592, 100], [622, 138], [604, 141]]);
  x.save(); x.beginPath(); x.rect(408, 60, 180, 84); x.clip(); x.fillStyle = '#0c1315'; x.beginPath(); x.ellipse(486, 116, 13, 17, .12, 0, TAU); x.fill(); x.beginPath(); x.ellipse(486, 105, 18, 3.4, .06, 0, TAU); x.fill(); x.beginPath(); x.moveTo(470, 104); x.quadraticCurveTo(472, 86, 485, 88); x.quadraticCurveTo(497, 87, 498, 104); x.fill(); x.beginPath(); x.moveTo(446, 150); x.quadraticCurveTo(450, 130, 478, 128); x.quadraticCurveTo(508, 130, 516, 150); x.fill(); x.strokeStyle = '#0c1315'; x.lineWidth = 7; x.beginPath(); x.moveTo(504, 140); x.lineTo(540, 134); x.stroke(); x.restore();
  // wings
  for (const [cx, a, b, y] of [[196, 128, 96, 214], [772, 150, 92, 206]]) { const q = x.createLinearGradient(0, y - 50, 0, 310); q.addColorStop(0, '#465553'); q.addColorStop(.25, '#222d2e'); q.addColorStop(1, '#0a0e0f'); x.fillStyle = q; x.beginPath(); x.ellipse(cx, y + b, a, b, 0, PI, 0); x.lineTo(cx + a, 302); x.lineTo(cx - a, 302); x.closePath(); x.fill(); x.strokeStyle = 'rgba(168,190,158,.36)'; x.lineWidth = 3; x.beginPath(); x.ellipse(cx, y + b + 2, a - 4, b - 4, 0, PI * 1.08, PI * 1.8); x.stroke(); }
  for (const cx of [200, 766]) { x.fillStyle = '#060909'; x.beginPath(); x.arc(cx, 290, 53, 0, TAU); x.fill(); x.fillStyle = '#28322f'; x.beginPath(); x.arc(cx, 290, 30, 0, TAU); x.fill(); x.fillStyle = '#76897b'; x.beginPath(); x.arc(cx, 290, 14, 0, TAU); x.fill(); x.strokeStyle = 'rgba(190,196,164,.35)'; x.lineWidth = 3; x.beginPath(); x.arc(cx, 290, 40, 0, TAU); x.stroke(); }
  x.strokeStyle = '#7f9280'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(908, 292); x.lineTo(956, 290); x.moveTo(4, 288); x.lineTo(50, 292); x.stroke(); x.lineWidth = 2; x.strokeStyle = 'rgba(170,186,150,.5)'; x.beginPath(); x.moveTo(330, 206); x.lineTo(630, 204); x.moveTo(400, 72); x.lineTo(400, 292); x.moveTo(608, 142); x.lineTo(602, 292); x.stroke();
  x.fillStyle = '#f6e7b0'; x.beginPath(); x.ellipse(912, 214, 10, 17, 0, 0, TAU); x.fill(); x.fillStyle = '#b5301c'; x.beginPath(); x.ellipse(42, 226, 8, 13, 0, 0, TAU); x.fill();
  paintOver(x, -60, -40, w, h, .75);
  // it is moving: smear it along the road
  const o = document.createElement('canvas'); o.width = w; o.height = h; const y = o.getContext('2d'); for (let i = 0; i < 9; i++) { y.globalAlpha = 1 / (i + 1); y.drawImage(c, (i - 4) * 2.1, 0); } return o;
}
export class Car {
  constructor(st) {
    this.tex = new THREE.CanvasTexture(sedan()); Object.assign(this.tex, { flipY: false, premultiplyAlpha: true, colorSpace: THREE.NoColorSpace }); const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('auv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2)); g.setIndex([0, 2, 1, 1, 2, 3]); this.mesh = new THREE.Mesh(g, material(this.tex, [0, 0, 1, 1], { premul: true })); this.mesh.frustumCulled = false; this.mesh.visible = false; st.add(this);
    this.halo = st.add(new Easel([-420, 560, 900, 1130], 19.9, .5)); this.x = 0; this.on = false;
  }
  /** x: middle of the car; dir: 1 going right */
  place(x, dir) {
    const w = 1010, h = 395, y = 1046, a = this.mesh.geometry.attributes.position, L = x - w / 2 * dir, R = x + w / 2 * dir; unproject(L, y - h * .86, 20, a.array, 0); unproject(R, y - h * .86, 20, a.array, 3); unproject(L, y + h * .14, 20, a.array, 6); unproject(R, y + h * .14, 20, a.array, 9); a.needsUpdate = true; this.x = x; this.dir = dir; this.lamp = x + dir * 389; this.tail = x - dir * 411;
  }
  update(k) {
    this.mesh.visible = this.on; this.halo.paint(this.on && k > .01, c => {
      const f = c.createRadialGradient(this.lamp, 939, 0, this.lamp, 939, 150); f.addColorStop(0, `rgba(255,240,196,${.9 * k})`); f.addColorStop(.09, `rgba(255,226,160,${.5 * k})`); f.addColorStop(.4, `rgba(240,196,120,${.13 * k})`); f.addColorStop(1, 'rgba(220,170,90,0)'); c.fillStyle = f; c.fillRect(this.lamp - 160, 779, 320, 320);
      const r = c.createRadialGradient(this.tail, 950, 0, this.tail, 950, 60); r.addColorStop(0, `rgba(230,60,30,${.6 * k})`); r.addColorStop(1, 'rgba(180,30,10,0)'); c.fillStyle = r; c.fillRect(this.tail - 60, 890, 120, 120);
    });
  }
}

// ---------------------------------------------------------------- somebody else who is up: a window across the street
export class Lodger {
  constructor(st) { this.e = st.add(new Easel([190, 20, 345, 310], 29.6, 2)); Object.assign(this, { light: 0, x: 1.4, blind: 0, face: 0, step: 0, hand: 0 }); this.busy = false; }
  update() {
    const l = 217, r = 318, t = 44, s = 265, b0 = 118, on = this.light > .004; this.e.paint(on, c => {
      const k = this.light, by = lerp(b0, s - 3, this.blind); c.save();
      const spill = c.createRadialGradient(267, 200, 30, 267, 200, 110); spill.addColorStop(0, `rgba(255,190,96,${.34 * k})`); spill.addColorStop(1, 'rgba(230,140,50,0)'); c.fillStyle = spill; c.fillRect(190, 20, 155, 290);
      c.globalAlpha = k; c.beginPath(); c.moveTo(l + 1, by); c.lineTo(r - 1, by + 1.6); c.lineTo(r - 1.4, s + 1.6); c.lineTo(l + 1.4, s); c.closePath(); c.save(); c.clip();
      const wall = c.createLinearGradient(l, 0, r, 0); wall.addColorStop(0, '#b98f4c'); wall.addColorStop(.55, '#dcb768'); wall.addColorStop(1, '#a87a3c'); c.fillStyle = wall; c.fillRect(l, t, 110, 230); c.fillStyle = 'rgba(104,66,34,.55)'; c.fillRect(l, 236, 110, 40); c.fillStyle = '#5b3420'; c.fillRect(226, 140, 24, 31); c.fillStyle = '#87a07c'; c.fillRect(229, 143, 18, 25); c.fillStyle = '#6d4a2a'; c.fillRect(296, 128, 30, 140); c.fillStyle = '#8f6536'; c.fillRect(300, 134, 22, 60);
      const lamp = c.createRadialGradient(286, 178, 2, 286, 178, 60); lamp.addColorStop(0, 'rgba(255,240,180,.95)'); lamp.addColorStop(.25, 'rgba(255,220,140,.35)'); lamp.addColorStop(1, 'rgba(255,200,110,0)'); c.fillStyle = lamp; c.fillRect(l, 110, 110, 150); c.fillStyle = '#f7e6a8'; c.beginPath(); c.moveTo(279, 170); c.lineTo(293, 170); c.lineTo(298, 184); c.lineTo(274, 184); c.closePath(); c.fill();
      this.figure(c, '#3a2a20', '#8c4a34'); paintOver(c, l, t, 110, 230, .55); c.restore();
      // the blind, with the light behind it
      c.beginPath(); c.moveTo(l + 1, t); c.lineTo(r - 1, t + 2); c.lineTo(r - 1, by + 2); c.lineTo(l + 1, by); c.closePath(); c.save(); c.clip(); const bl = c.createLinearGradient(0, t, 0, s); bl.addColorStop(0, '#6f7c46'); bl.addColorStop(1, '#b7a65a'); c.fillStyle = bl; c.fillRect(l, t, 110, 230); if (this.blind > .2) { c.globalAlpha = k * .5 * sstep(.2, .9, this.blind); this.figure(c, '#4a4a28', '#4a4a28', '#4a4a28'); c.globalAlpha = k; } paintOver(c, l, t, 110, 230, .5, 90); c.restore(); c.fillStyle = 'rgba(48,44,22,.8)'; c.fillRect(l + 2, by - 2, r - l - 4, 3);
      c.fillStyle = 'rgba(30,38,34,.9)'; c.fillRect(l + 1, 187, r - l - 2, this.blind > .6 ? 0 : 3.5); c.restore();
    });
  }
  figure(c, dark, dress, skin = '#c48e60') {                    // a woman in a slip; face: -1 and 1 are her two profiles, 0 looks out
    const x = lerp(217, 318, this.x), y = 268 + Math.abs(Math.sin(this.step)) * -1.6, f = this.face, q = this.hand; c.save(); c.translate(x, y); c.scale(1.02, 1.02);
    c.fillStyle = dark; c.beginPath(); c.ellipse(-f * 5.5, -83, 9.2 - Math.abs(f), 10.5, 0, 0, TAU); c.fill();                                                   // hair to the shoulder, behind
    c.fillStyle = skin; limb(c, [[-12, -62], [-16, -46], [-12.5, -31]], [3.6, 3.1, 2.4]);
    c.fillStyle = dress; c.beginPath(); c.moveTo(-15, 4); c.bezierCurveTo(-17, -26, -11, -38, -12, -53); c.bezierCurveTo(-12, -58, -9, -60, -8, -63); c.quadraticCurveTo(0, -55, 8, -63); c.bezierCurveTo(9, -60, 12, -58, 12, -53); c.bezierCurveTo(11, -38, 17, -26, 15, 4); c.closePath(); c.fill(); c.strokeStyle = dress; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-8, -62); c.lineTo(-7.4, -70); c.moveTo(8, -62); c.lineTo(7.4, -70); c.stroke();
    c.fillStyle = skin; c.beginPath(); c.moveTo(-12.6, -64); c.quadraticCurveTo(-4, -70, -3.4, -79); c.lineTo(3.8, -79); c.quadraticCurveTo(4, -70, 12.6, -64); c.quadraticCurveTo(9, -61, 8, -62); c.quadraticCurveTo(0, -54, -8, -62); c.quadraticCurveTo(-10, -60, -12.6, -64); c.fill();
    limb(c, [[12, -62], [lerp(16, 22, q), lerp(-46, -74, q)], [lerp(12.5, 13, q), lerp(-31, -96, q)]], [3.6, 3.1, 2.4]);
    c.fillStyle = dark; c.beginPath(); c.ellipse(-f * 1.6, -90, 9, 9.4, 0, 0, TAU); c.fill(); c.fillStyle = skin; c.beginPath(); c.ellipse(f * 3.6, -86.5, 6.2, 8.2, f * .1, 0, TAU); c.fill();
    c.fillStyle = dark; c.beginPath(); c.moveTo(-8.6 - f, -86); c.quadraticCurveTo(-7 + f * 2, -98, 2 + f * 2, -96); c.quadraticCurveTo(9 + f, -95, 8.4 - f * .4, -86); c.quadraticCurveTo(6 + f * 3, -92, 1 + f * 3.4, -92.4); c.quadraticCurveTo(-6 + f * 3.4, -92, -8.6 - f, -86); c.fill();
    if (skin !== dark) { c.fillStyle = 'rgba(48,26,18,.75)'; for (const e of [-2.7, 2.7]) if (Math.abs(f) < .75 || e * f > 0) c.fillRect(f * 4.6 + e * (1 - Math.abs(f) * .3) - 1.1, -87.6, 2.2, 1.1); c.fillStyle = 'rgba(140,40,30,.8)'; c.fillRect(f * 5 - 1.5, -81.8, 3, 1.1); }
    c.restore();
  }
  async walk(x, d) { const s = this.step; to(this, { step: s + d * 5.2 }, d, t => t); await to(this, { x }, d, ease.io); }
  /** cannot sleep: comes to the window, looks down at the four of you for a while, and pulls the blind */
  async wakeful() {
    this.busy = true; Object.assign(this, { x: 1.45, blind: 0, face: 0, hand: 0 }); await to(this, { light: .8 }, .05); await to(this, { light: .35 }, .06); await to(this, { light: 1 }, .1); await wait(1.4);
    this.face = -1; await this.walk(.52, 3.4); await wait(.4); await to(this, { face: .1 }, .8, ease.soft); await wait(4.5); await to(this, { face: .8 }, .9, ease.soft); await wait(2.6); await to(this, { face: .1 }, .8, ease.soft); await wait(1.2);
    await to(this, { hand: 1 }, .7, ease.soft); await to(this, { blind: 1 }, .9, ease.io); await to(this, { hand: 0 }, .7, ease.soft); await wait(2); to(this, { face: 1 }, .6, ease.soft); await this.walk(1.45, 2.6); await wait(3.2); await to(this, { light: 0 }, .12); this.busy = false;
  }
}

// ---------------------------------------------------------------- a cat, on its rounds
export class Cat {
  constructor(st) { this.e = st.add(new Easel([-160, 930, 1130, 1440], 8.6, 1)); this.on = false; Object.assign(this, { x: -120, y: 1240, dir: 1, sit: 0, ph: 0, go: 0, head: 0, up: 0, k: 1.18, crouch: 0 }); }
  update(dt) {
    this.e.paint(this.on, c => {
      const { x, y, dir, sit: s, ph, go } = this, K = this.k * lerp(.94, 1.1, (y - 1130) / 200), T = clock.t; c.save();
      const sh = c.createRadialGradient(0, 0, 0, 0, 0, 1); sh.addColorStop(0, 'rgba(10,26,22,.62)'); sh.addColorStop(1, 'rgba(10,26,22,0)'); c.save(); c.translate(x - 26 * K, y + 5); c.scale(78 * K, 11 * K); c.fillStyle = sh; c.fillRect(-1, -1, 2, 2); c.restore();       // its shadow falls away from the diner
      c.translate(x, y); c.scale(K * dir, K); const bob = Math.sin(ph * 2) * 1.1 * go;
      const roll = Math.sin(ph) * 1.2 * go, S = [lerp(21, 11, s), lerp(-35 + bob + this.crouch * 9, -43, s)], P = [lerp(-24, -13, s), lerp(-36.5 - bob + this.crouch * 7, -15, s)], Hd = [lerp(42, 20, s) + this.head * 3, lerp(-45 + bob * .5 + this.crouch * 10, -66, s) - this.up * 4];
      const foot = (p, hx, stride = 33) => { const t = ((ph / TAU + p) % 1 + 1) % 1, st = .62; if (go < .02) return [hx, 0]; const q = t < st ? [lerp(stride * .5, -stride * .5, t / st), 0] : [lerp(-stride * .5, stride * .5, ease.io((t - st) / (1 - st))), -8 * Math.sin(PI * ((t - st) / (1 - st)) ** .8)]; return [hx + q[0] * go, q[1] * go]; };
      const leg = (root, f, hind, col) => { c.fillStyle = col; if (hind) { const hock = [f[0] - 5.5, f[1] - 11.5], k = joint(root, hock, 14, 14.5, -1); limb(c, spline([root, k, hock, [f[0] - 1, f[1] - 2.4], [f[0] + 3.4, f[1] - 1.6]], 4), Array.from({ length: 17 }, (_, i) => [8.4, 5.8, 3, 2.5, 2.3][Math.min(4, i / 4 | 0)] * (1 - (i % 4) / 4) + [5.8, 3, 2.5, 2.3, 2.3][Math.min(4, i / 4 | 0)] * (i % 4) / 4)); } else { const w = [f[0] - 1.5, f[1] - 6], k = joint(root, w, 14.5, 14, .8); limb(c, spline([root, k, w, [f[0] + .4, f[1] - 2.2], [f[0] + 3.6, f[1] - 1.6]], 4), Array.from({ length: 17 }, (_, i) => lerp(5.6, 2.3, Math.min(1, i / 9)))); } };
      const near = '#141a18', farc = '#0e1312', hx = lerp(-23, -5, s), fx = lerp(23, 15, s); leg([P[0] + 1, P[1] + 5 - roll], foot(.5, hx + 1), true, farc); leg([S[0] - 1, S[1] + 6 + roll], foot(.75, fx + 1), false, farc);
      const w = Math.sin(T * 1.6) * .5 + Math.sin(T * .7 + 1) * .5, fl = Math.max(0, Math.sin(T * .9 + 2)) ** 6; c.fillStyle = near;       // tail
      const walkT = [[P[0] - 7, P[1] - 2], [P[0] - 20, P[1] - 6 + w * 2], [P[0] - 31, P[1] - 18 + w * 3], [P[0] - 34 + w * 4, P[1] - 35], [P[0] - 27 + w * 7, P[1] - 46]], sitT = [[P[0] - 9, -7], [P[0] - 24, -3], [P[0] - 35, -4 - fl * 5], [P[0] - 40 + w * 2, -8 - fl * 12], [P[0] - 34 + w * 3, -13 - fl * 14]];
      limb(c, spline(walkT.map((p, i) => [lerp(p[0], sitT[i][0], s), lerp(p[1], sitT[i][1], s)]), 5), Array.from({ length: 21 }, (_, i) => lerp(3.6, 2.4, i / 20)));
      const mid = [(S[0] + P[0]) / 2 - s * 4, (S[1] + P[1]) / 2 + lerp(1.5, -1, s)]; limb(c, spline([[P[0] - 4, P[1] + 1], P, mid, S, [S[0] + 4, S[1] - 1]], 5), Array.from({ length: 21 }, (_, i) => { const t = i / 20; return lerp(lerp(9.6, 12.2, Math.sin(PI * clamp(t * 1.3))), 11.4, t) + s * 5 * (1 - t) ** 1.5; }));
      limb(c, spline([S, [lerp(S[0], Hd[0], .5), lerp(S[1], Hd[1], .5) + lerp(1.5, 0, s)], Hd], 5), Array.from({ length: 11 }, (_, i) => lerp(10.6, 7.6, i / 10))); leg([P[0] + 1, P[1] + 4], foot(0, hx - 2), true, near); if (s > .3) { c.beginPath(); c.ellipse(P[0] + 4 * s, P[1] + 3, 13 * s, 12 * s, .2, 0, TAU); c.fill(); } leg([S[0] - 1, S[1] + 5], foot(.25, fx - 2), false, near);
      const tn = this.head, tw = Math.max(0, Math.sin(T * 2.3)) ** 14 * 2; c.save(); c.translate(...Hd); c.rotate(lerp(.12, -.04, s) - this.up * .20); c.scale(1.06, 1.06); c.beginPath(); c.ellipse(.4, 0, 9.8, 8.6, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(lerp(7.4, 1.6, tn), 2.9, 4.4, 3.8, 0, 0, TAU); c.fill();
      const ear = (a, l) => { c.beginPath(); c.moveTo(a - 4.6, -5.6); c.quadraticCurveTo(a - 3.4 + l * .4, -12, a + l, -14.6); c.quadraticCurveTo(a + 3.8, -11, a + 4.4, -5); c.closePath(); c.fill(); }; ear(lerp(-3.6, -4.8, tn), -1.2 - tw); ear(lerp(3.4, 5.2, tn), 1.2);
      if (tn > .05) { c.globalAlpha = tn; for (const ex of [-2.4, 5]) { c.fillStyle = '#d3d684'; c.beginPath(); c.ellipse(ex, -.6, 2, 1.55, ex < 0 ? .18 : -.18, 0, TAU); c.fill(); c.fillStyle = '#0a0d0c'; c.fillRect(ex - .4, -2, .8, 2.9); } c.globalAlpha = 1; } c.restore();
      // the light from the glass along its back
      c.globalCompositeOperation = 'source-atop'; const g = c.createLinearGradient(-30, -60, 40, 0); const e = dir > 0 ? 1 : 0; g.addColorStop(0, `rgba(120,150,120,${.10 + .22 * (1 - e)})`); g.addColorStop(.5, 'rgba(90,120,100,.03)'); g.addColorStop(1, `rgba(140,170,130,${.08 + .24 * e})`); c.fillStyle = g; c.fillRect(-90, -100, 190, 104); c.restore();
      paintOver(c, x - 100, y - 100, 200, 110, .35);
    });
  }
  async walk(x, y, sp = 74) { const d = Math.hypot(x - this.x, (y - this.y) * 2), t = d / (sp * this.k); this.dir = x > this.x ? 1 : -1; to(this, { go: 1 }, .35); const x0 = this.x, y0 = this.y, p0 = this.ph; await during(t, k => { this.x = lerp(x0, x, k); this.y = lerp(y0, y, k); this.ph = p0 + k * t * sp / 53 * TAU; }); await to(this, { go: 0 }, .22); }
  /** comes along the pavement, sits down to look in at the four of them, looks at you, and thinks better of it */
  async rounds() {
    this.on = true; Object.assign(this, { x: -150, y: 1262, sit: 0, head: 0, up: 0, crouch: 0 }); await this.walk(330, 1222); await wait(1.1); to(this, { up: 1 }, .5); await wait(1.2); to(this, { up: 0 }, .5); await this.walk(690, 1186, 66);
    await to(this, { sit: 1 }, 1.1, ease.soft); to(this, { up: 1 }, .7); await wait(6); await to(this, { head: 1, up: .2 }, .45, ease.soft); await wait(3.2); await to(this, { head: 0, up: 1 }, .5, ease.soft); await wait(4);
  }
  async leave(fast) { await to(this, { sit: 0, up: 0, head: 0 }, fast ? .35 : .9, ease.soft); if (fast) to(this, { crouch: 1 }, .2); await this.walk(-160, fast ? 1300 : 1330, fast ? 260 : 78); this.on = false; }
}

// ---------------------------------------------------------------- a woman going home late, along the far pavement
export class Walker {
  constructor(st) { this.e = st.add(new Easel([-330, 470, 830, 960], 28, 1)); this.on = false; Object.assign(this, { x: -260, dir: 1, ph: 0, wet: 1, look: 0 }); }
  update() {
    this.e.paint(this.on, c => {
      const { x, dir, ph } = this, y = 943 - .012 * x, near = Math.exp(-(((x - 745) / 120) ** 2)), door = Math.exp(-(((x - 640) / 260) ** 2)), k = .50 + .30 * door + .5 * near, t = [1, 1.04, 1.02]; const col = v => lit(v, k, t); c.save();
      const sh = c.createRadialGradient(0, 0, 0, 0, 0, 1); sh.addColorStop(0, 'rgba(8,16,16,.55)'); sh.addColorStop(1, 'rgba(8,16,16,0)'); c.save(); c.translate(x, y); c.scale(66, 8); c.fillStyle = sh; c.fillRect(-1, -1, 2, 2); c.restore();
      c.translate(x, y); c.scale(dir * .98, .98); const bob = -Math.abs(Math.sin(ph)) * 4.5, lean = .035;
      const foot = p => { const t = ((ph / TAU + p) % 1 + 1) % 1, st = .60, S = 74; return t < st ? [lerp(S / 2, -S / 2, t / st), 0, 0] : [lerp(-S / 2, S / 2, ease.io((t - st) / (1 - st))), -13 * Math.sin(PI * (t - st) / (1 - st)), .5 * Math.sin(PI * (t - st) / (1 - st) * 1.2)]; };
      for (const [p, sk, so] of [[.5, [92, 68, 54], [20, 18, 18]], [0, [122, 90, 68], [28, 24, 22]]]) { const f = foot(p), hip = [0, -150 + bob], a = [f[0] - 4, f[1] - 13], kn = joint(hip, a, 72, 70, -1); c.fillStyle = col(sk); limb(c, [kn, [(kn[0] + a[0]) / 2 - 1, (kn[1] + a[1]) / 2], a], [9, 9.4, 5]); c.fillStyle = col(so); c.beginPath(); c.moveTo(a[0] - 8, a[1] - 1); c.quadraticCurveTo(a[0] + 2, a[1] - 3, a[0] + 18, a[1] + 8); c.quadraticCurveTo(a[0] + 22, a[1] + 13, a[0] + 6, a[1] + 13); c.lineTo(a[0] - 5, a[1] + 8); c.lineTo(a[0] - 7, a[1] + 13); c.closePath(); c.fill(); }
      const sw = Math.sin(ph) * 9; c.translate(0, bob); c.rotate(lean);
      // the coat: bottle green, fur at the collar and cuffs
      c.fillStyle = col([44, 72, 58]); c.beginPath(); c.moveTo(-15, -278); c.bezierCurveTo(-32, -262, -31, -220, -28, -190); c.bezierCurveTo(-32, -150, -40 - sw * .5, -110, -42 - sw, -84); c.quadraticCurveTo(0, -74, 42 + sw, -86); c.bezierCurveTo(36 + sw * .4, -130, 27, -160, 25, -192); c.bezierCurveTo(28, -226, 29, -262, 16, -278); c.closePath(); c.fill();
      c.strokeStyle = col([22, 38, 32]); c.lineWidth = 2; c.beginPath(); c.moveTo(12, -268); c.quadraticCurveTo(18, -190, 20 + sw * .8, -88); c.stroke(); c.fillStyle = col([70, 104, 82]); c.globalAlpha = .5; c.beginPath(); c.moveTo(14, -262); c.bezierCurveTo(26, -230, 24, -180, 36 + sw, -90); c.lineTo(26 + sw, -88); c.bezierCurveTo(16, -180, 18, -230, 14, -262); c.fill(); c.globalAlpha = 1;
      c.fillStyle = col([150, 104, 76]); c.beginPath(); c.ellipse(8, -300, 13, 17, .05, 0, TAU); c.fill(); c.beginPath(); c.moveTo(19, -304); c.lineTo(24.5, -297); c.lineTo(18, -294); c.fill();
      c.fillStyle = col([120, 74, 44]); c.beginPath(); c.ellipse(-2, -274, 25, 13, .08, 0, TAU); c.fill(); c.fillStyle = col([152, 98, 58]); c.beginPath(); c.ellipse(5, -277, 15, 8, .1, 0, TAU); c.fill();
      c.fillStyle = col([176, 158, 92]); c.beginPath(); c.moveTo(-17, -300); c.bezierCurveTo(-20, -334, 18, -338, 23, -312); c.quadraticCurveTo(27, -304, 26, -301); c.quadraticCurveTo(4, -312, -17, -296); c.closePath(); c.fill(); c.fillStyle = col([96, 80, 44]); c.beginPath(); c.moveTo(-18, -305); c.quadraticCurveTo(4, -318, 25, -307); c.lineTo(25, -302); c.quadraticCurveTo(4, -313, -18, -299); c.closePath(); c.fill();
      // the arm that is holding the umbrella, or not
      const u = this.wet; c.fillStyle = col([36, 60, 49]); const sh_ = [2, -262], hd = [lerp(6 + Math.sin(ph) * 20, 26, u), lerp(-172, -262, u)], el = joint(sh_, hd, 50, 48, lerp(-1, 1, u) > 0 ? 1 : -1); limb(c, [sh_, el, hd], [13, 11, 8.5]); c.fillStyle = col([120, 74, 44]); c.beginPath(); c.arc(hd[0], hd[1], 9, 0, TAU); c.fill(); c.fillStyle = col([150, 104, 76]); c.beginPath(); c.arc(hd[0] + 3, hd[1] - 7, 6, 0, TAU); c.fill();
      if (u > .01) { c.globalAlpha = u; c.strokeStyle = col([60, 52, 40]); c.lineWidth = 3; c.beginPath(); c.moveTo(hd[0] + 2, hd[1] + 14); c.lineTo(hd[0] - 8, -396); c.stroke(); c.save(); c.translate(hd[0] - 9, -392); c.rotate(.10); const g = c.createLinearGradient(-90, -40, 90, 40); g.addColorStop(0, col([20, 26, 28])); g.addColorStop(.6, col([46, 56, 58])); g.addColorStop(1, col([78, 92, 88])); c.fillStyle = g; c.beginPath(); c.moveTo(-98, 34); c.bezierCurveTo(-84, -22, -40, -40, 0, -42); c.bezierCurveTo(42, -40, 86, -20, 98, 36); for (let i = 0; i < 4; i++) { const a = 98 - i * 49; c.quadraticCurveTo(a - 24.5, 18, a - 49, 34 + (i < 3 ? 1 : 0)); } c.closePath(); c.fill(); c.strokeStyle = col([16, 20, 22]); c.lineWidth = 1.6; for (const a of [-49, 0, 49]) { c.beginPath(); c.moveTo(0, -42); c.quadraticCurveTo(a * .9, -24, a, 33); c.stroke(); } c.beginPath(); c.moveTo(0, -42); c.lineTo(0, -52); c.stroke(); c.restore(); c.globalAlpha = 1; }
      c.restore(); paintOver(c, x - 120, y - 450, 240, 460, .62, dir > 0 ? 78 : 102);
    });
  }
  async pass(dir = 1, wet = 1, d = 15) { this.on = true; this.wet = wet; this.dir = dir; const a = dir > 0 ? -290 : 900, b = dir > 0 ? 900 : -290, T = Math.abs(b - a) / 118, p0 = this.ph; await during(T, k => { this.x = lerp(a, b, k); this.ph = p0 + k * T * 118 / 123 * PI; }); this.on = false; }
}
