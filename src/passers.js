import * as THREE from 'three';
import { Easel, material, unproject, W, H, F } from './stage.js';
import { clamp, lerp, sstep, noise, clock, rand, ease, to, wait, during } from './clock.js';
import * as air from './paint.js';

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

// ---------------------------------------------------------------- a car, going by between them and the shops (painted by tools/build_passers.py)
const CW = 1010, CH = 395, LAMP = [388, 232], TAIL = [-410, 244], HUBS = [[-265, 305], [258, 305]];
export class Car {
  constructor(st, tex, room) {
    this.meshes = [0, 1].map(k => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3)); g.setAttribute('auv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, .74, 1, .74, 0, 1, 1, 1]), 2)); g.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5]); const m = new THREE.Mesh(g, material(tex, [0, 0, 1, 1], k ? { kind: 6, map2: room.tex, box2: room.box } : {})); m.frustumCulled = false; m.visible = false; return m; });
    st.add(this.meshes[0]); this.air = st.add(new Easel([-420, 560, 900, 1130], 19.9, .75)); this.smoke = new air.Smoke(); Object.assign(this, { x: 0, dir: 1, on: false, bob: 0, pitch: 0, brake: 0, v: 0, roll: 0, acc: 0, wet: 0 });
  }
  /** the same car once more, for the window at the back of the diner */
  behind(st) { st.add(this.meshes[1]); }
  place(x, dir) { this.x = x; this.dir = dir; this.top = 1053 - CH * .898; this.lamp = x + dir * LAMP[0]; this.lampY = this.top + LAMP[1] + this.bob - this.pitch; this.tail = x + dir * TAIL[0]; }
  update(dt, k) {
    for (const m of this.meshes) m.visible = this.on; const live = this.on || this.smoke.p.length > 0;
    if (this.on) {
      const { x, dir, top, bob, pitch } = this, L = x - CW / 2 * dir, R = x + CW / 2 * dir, y1 = top + CH * .74;       // it rides on its springs: the wheels stay down, the rest rocks
      this.meshes.forEach((m, i) => { const a = m.geometry.attributes.position, d = i ? 21 : 20; unproject(L, top + bob + pitch, d, a.array, 0); unproject(R, top + bob - pitch, d, a.array, 3); unproject(L, y1 + bob * .8 + pitch * .8, d, a.array, 6); unproject(R, y1 + bob * .8 - pitch * .8, d, a.array, 9); unproject(L, top + CH, d, a.array, 12); unproject(R, top + CH, d, a.array, 15); a.needsUpdate = true; });
      this.roll += this.v * dt / 50; const go = clamp(this.v / 500); this.acc += dt * (this.wet ? 46 : 13) * go;
      while (this.acc > 1) { this.acc--; if (this.wet) { const h = HUBS[Math.random() < .5 ? 0 : 1]; this.smoke.emit(x + dir * (h[0] - 40), top + 352, { vx: -dir * rand(40, 150) + dir * this.v * .25, vy: rand(-46, -8), a: rand(.05, .12), life: rand(.5, 1.1), r0: 4, r1: rand(16, 34), w: .3 }); } else this.smoke.emit(x - dir * 446, top + 318, { vx: -dir * rand(10, 50) + dir * this.v * .2, vy: rand(-14, -2), a: rand(.03, .07), life: rand(1.2, 2.6), r0: 5, r1: rand(20, 40), w: .5 }); }
    }
    this.smoke.step(dt); this.air.paint(live, c => {
      this.smoke.draw(c); if (!this.on) return; const { x, dir, top } = this;
      for (const [hx, hy] of HUBS) for (const o of [0, PI]) { const a = this.roll * dir + o; c.fillStyle = `rgba(196,204,160,${o ? .12 : .34})`; c.beginPath(); c.ellipse(x + dir * hx + Math.cos(a) * 8, top + hy + Math.sin(a) * 8, 5.5, 3, a, 0, TAU); c.fill(); }           // a glint going round on each hub
      if (k < .01) return; const ly = this.lampY, ty = top + TAIL[1] + this.bob + this.pitch;
      const f = c.createRadialGradient(this.lamp, ly, 0, this.lamp, ly, 130); f.addColorStop(0, `rgba(255,243,200,${.95 * k})`); f.addColorStop(.07, `rgba(252,226,158,${.55 * k})`); f.addColorStop(.28, `rgba(226,186,112,${.17 * k})`); f.addColorStop(1, 'rgba(200,150,80,0)'); c.fillStyle = f; c.fillRect(this.lamp - 130, ly - 130, 260, 260);
      c.save(); c.translate(this.lamp, ly); c.scale(dir, 1); const b = c.createLinearGradient(0, 0, 420, 0); b.addColorStop(0, `rgba(250,226,160,${.17 * k * (1 + this.wet * .5)})`); b.addColorStop(1, 'rgba(230,200,130,0)'); c.fillStyle = b; c.beginPath(); c.moveTo(4, -9); c.quadraticCurveTo(210, -34, 420, -52); c.lineTo(420, 118); c.quadraticCurveTo(210, 62, 4, 11); c.closePath(); c.fill(); c.restore();     // the beam itself, in the damp air
      const q = .45 + .55 * this.brake, r = c.createRadialGradient(this.tail, ty, 0, this.tail, ty, 40 + 46 * this.brake); r.addColorStop(0, `rgba(238,74,38,${.85 * q * k})`); r.addColorStop(.25, `rgba(205,44,20,${.40 * q * k})`); r.addColorStop(1, 'rgba(160,26,10,0)'); c.fillStyle = r; c.fillRect(this.tail - 90, ty - 90, 180, 180);
    });
  }
}

// ---------------------------------------------------------------- somebody else who is up: a window across the street
const ROOM = [0, 0, 116, 258], SHADE = [120, 0, 116, 232], HER = [240, 0, 66, 145], HOLE = [316, 0, 116, 258], ARM = [440, 0, 40, 74], AT = [210, 34], HEM = 118;
export class Lodger {
  constructor(st, sheet) {
    this.sheet = sheet; this.e = st.add(new Easel([190, 20, 345, 310], 29.6, 2)); const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }; this.pic = cv(232, 516); this.c = this.pic.getContext('2d');
    this.dark = cv(66, 145); const d = this.dark.getContext('2d'); d.drawImage(sheet, ...HER, 0, 0, 66, 145); d.globalCompositeOperation = 'source-in'; d.fillStyle = '#16261d'; d.fillRect(0, 0, 66, 145); Object.assign(this, { light: 0, x: 1.4, blind: 0, face: 0, step: 0, hand: 0, turn: 1 }); this.busy = false;
  }
  update() {
    const on = this.light > .004; this.e.paint(on, c => {
      const o = this.c, k = this.light, S = this.sheet, by = lerp(HEM, 266, this.blind); o.setTransform(2, 0, 0, 2, -AT[0] * 2, -AT[1] * 2); o.globalCompositeOperation = 'source-over'; o.globalAlpha = 1; o.drawImage(S, ...ROOM, ...AT, 116, 258);
      o.globalAlpha = .34; for (const [a, b] of [[-5, 1], [-6, 2], [-4, 3]]) { o.globalAlpha = .13; this.her(o, this.dark, a, b); } o.globalAlpha = 1; this.her(o, S);      // her shadow on the wall, then her
      const h = by - AT[1] + 4; o.fillStyle = 'rgba(22,26,20,.32)'; o.fillRect(AT[0], by, 116, 5); o.drawImage(S, SHADE[0], SHADE[3] - h, 116, h, AT[0], AT[1] - 2, 116, h);                       // the shade comes down off its roller
      if (this.blind > .05) { o.save(); o.beginPath(); o.rect(AT[0], AT[1], 116, by - AT[1] - 3); o.clip(); for (const [a, b] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) { o.globalAlpha = .13; this.her(o, this.dark, a + 3, b); } o.restore(); o.globalAlpha = 1; }
      o.globalCompositeOperation = 'destination-in'; o.drawImage(S, ...HOLE, ...AT, 116, 258);
      c.globalAlpha = k; c.drawImage(this.pic, ...AT, 116, 258); const m = (1 - .6 * this.blind) * k;
      c.globalAlpha = 1; const g = c.createLinearGradient(0, 265, 0, 284); g.addColorStop(0, `rgba(206,150,74,${.34 * m})`); g.addColorStop(.35, `rgba(196,136,66,${.14 * m})`); g.addColorStop(1, 'rgba(180,120,60,0)'); c.fillStyle = g; c.fillRect(214, 266, 107, 18); for (const [x, w] of [[213, -7], [320, 8]]) { const q = c.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, `rgba(210,130,60,${.20 * m})`); q.addColorStop(1, 'rgba(190,100,40,0)'); c.fillStyle = q; c.fillRect(Math.min(x, x + w), 128, Math.abs(w), 134); }      // a little of it on the sill and the brick
    });
  }
  her(c, img, dx = 0, dy = 0) {
    const s = img === this.sheet, [sx, sy] = s ? HER : [0, 0], x = lerp(214, 320, this.x) + dx, y = 137 + dy + Math.abs(Math.sin(this.step)) * -1.5 + Math.sin(clock.t * 1.1) * .35, f = this.face; c.save(); c.translate(x, y); c.rotate(Math.sin(this.step) * .012); c.scale(this.turn, 1);
    c.drawImage(img, sx, sy + 28, 66, 117, -31, 28, 66, 117); c.save(); c.translate(0, 31); c.rotate(-f * .055); c.drawImage(img, sx, sy, 66, 29, -31 - f * 1.1, -31, 66, 29); c.restore();
    if (this.hand > .01 && s) { c.translate(14, 42); c.rotate(lerp(2.5, .05, this.hand)); c.drawImage(img, ...ARM, -20, -66, 40, 74); } c.restore();
  }
  async walk(x, d) { const s = this.step; to(this, { step: s + d * 4.6 }, d, t => t); await to(this, { x }, d, ease.io); }
  /** cannot sleep: comes to the window, looks down at the four of you for a while, and pulls the shade */
  async wakeful() {
    this.busy = true; Object.assign(this, { x: 1.5, blind: 0, face: 0, hand: 0, turn: 1 }); await to(this, { light: .8 }, .05); await to(this, { light: .35 }, .06); await to(this, { light: 1 }, .1); await wait(1.4);
    await this.walk(.46, 3.8); await wait(1); await to(this, { face: 1 }, 1.2, ease.soft); await wait(4); await to(this, { face: -.7 }, 1.4, ease.soft); await wait(3); await to(this, { face: .4 }, 1.1, ease.soft); await wait(1.6);
    await to(this, { hand: 1 }, .8, ease.soft); await wait(.15); to(this, { hand: 0 }, 1.1, ease.io); await to(this, { blind: 1 }, .95, ease.io); await wait(1.8); await to(this, { turn: -1 }, .5, ease.io); await this.walk(1.5, 3); await wait(3.2); await to(this, { light: 0 }, .12); this.busy = false;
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
  constructor(st) { this.e = st.add(new Easel([-330, 470, 830, 960], 28, 1)); this.e.mesh.material.uniforms.kind.value = 7; this.on = false; Object.assign(this, { x: -260, dir: 1, ph: 0, wet: 1, look: 0 }); }
  update() {
    this.e.paint(this.on, c => {
      this.e.mesh.material.uniforms.box2.value.set(this.x, 943, 0, 0);
      const { x, dir, ph } = this, y = 943 - .012 * x, near = Math.exp(-(((x - 745) / 120) ** 2)), door = Math.exp(-(((x - 640) / 260) ** 2)), k = .50 + .30 * door + .5 * near, t = [1, 1.04, 1.02]; const col = v => lit(v, k, t); c.save();
      const sh = c.createRadialGradient(0, 0, 0, 0, 0, 1); sh.addColorStop(0, 'rgba(8,16,16,.55)'); sh.addColorStop(1, 'rgba(8,16,16,0)'); c.save(); c.translate(x, y); c.scale(66, 8); c.fillStyle = sh; c.fillRect(-1, -1, 2, 2); c.restore();
      c.translate(x, y); c.scale(dir * .98, .98); const bob = -Math.abs(Math.sin(ph)) * 4.5, lean = .035;
      const foot = p => { const t = ((ph / TAU + p) % 1 + 1) % 1, st = .60, S = 74; return t < st ? [lerp(S / 2, -S / 2, t / st), 0, 0] : [lerp(-S / 2, S / 2, ease.io((t - st) / (1 - st))), -13 * Math.sin(PI * (t - st) / (1 - st)), .5 * Math.sin(PI * (t - st) / (1 - st) * 1.2)]; };
      for (const [p, sk, so] of [[.5, [92, 68, 54], [20, 18, 18]], [0, [122, 90, 68], [28, 24, 22]]]) { const f = foot(p), hip = [0, -150 + bob], a = [f[0] - 4, f[1] - 13], kn = joint(hip, a, 72, 70, -1); c.fillStyle = col(sk); limb(c, [kn, [(kn[0] + a[0]) / 2 - 1, (kn[1] + a[1]) / 2], a], [9, 9.4, 5]); c.fillStyle = col(so); c.beginPath(); c.moveTo(a[0] - 8, a[1] - 1); c.quadraticCurveTo(a[0] + 2, a[1] - 3, a[0] + 18, a[1] + 8); c.quadraticCurveTo(a[0] + 22, a[1] + 13, a[0] + 6, a[1] + 13); c.lineTo(a[0] - 5, a[1] + 8); c.lineTo(a[0] - 7, a[1] + 13); c.closePath(); c.fill(); }
      const sw = Math.sin(ph) * 9; c.translate(0, bob); c.rotate(lean);
      // the coat: bottle green, fur at the collar and cuffs
      c.fillStyle = col([44, 72, 58]); c.beginPath(); c.moveTo(-15, -278); c.bezierCurveTo(-32, -262, -31, -220, -28, -190); c.bezierCurveTo(-32, -150, -40 - sw * .5, -110, -42 - sw, -84); c.quadraticCurveTo(0, -74, 42 + sw, -86); c.bezierCurveTo(36 + sw * .4, -130, 27, -160, 25, -192); c.bezierCurveTo(28, -226, 29, -262, 16, -278); c.closePath(); c.fill();
      c.strokeStyle = col([22, 38, 32]); c.lineWidth = 2; { c.save(); c.clip(); const g = c.createLinearGradient(-40, 0, 44, 0); g.addColorStop(0, col([20, 34, 30])); g.addColorStop(.34, col([30, 52, 43])); g.addColorStop(.42, col([46, 76, 60])); g.addColorStop(.70, col([58, 92, 70])); g.addColorStop(.80, col([92, 128, 92])); g.addColorStop(1, col([60, 92, 72])); c.fillStyle = g; c.fillRect(-90, -290, 190, 220); c.fillStyle = col([22, 36, 32]); for (const [a, b, w] of [[-12, -26, 7], [4, 2, 5], [16, 24, 4]]) { c.globalAlpha = .75; c.beginPath(); c.moveTo(a, -205); c.quadraticCurveTo(a, -140, b + sw * .7 - w, -76); c.lineTo(b + sw * .7 + w, -76); c.quadraticCurveTo(a + 4, -140, a, -205); c.fill(); } c.globalAlpha = 1; c.restore(); } 
      c.fillStyle = col([108, 70, 52]); c.beginPath(); c.ellipse(8, -300, 13, 17, .05, 0, TAU); c.fill(); c.fillStyle = col([188, 140, 98]); c.beginPath(); c.ellipse(13.5, -298, 7.5, 14, .10, 0, TAU); c.fill(); c.fillStyle = col([62, 38, 30]); c.fillRect(13, -304, 6, 2.4); c.fillStyle = col([134, 54, 42]); c.fillRect(16, -291.5, 4.5, 2.4); c.beginPath(); c.moveTo(19, -304); c.lineTo(24.5, -297); c.lineTo(18, -294); c.fill();
      c.fillStyle = col([120, 74, 44]); c.beginPath(); c.ellipse(-2, -274, 25, 13, .08, 0, TAU); c.fill(); c.fillStyle = col([152, 98, 58]); c.beginPath(); c.ellipse(5, -277, 15, 8, .1, 0, TAU); c.fill();
      c.fillStyle = col([176, 158, 92]); c.beginPath(); c.moveTo(-17, -300); c.bezierCurveTo(-20, -334, 18, -338, 23, -312); c.quadraticCurveTo(27, -304, 26, -301); c.quadraticCurveTo(4, -312, -17, -296); c.closePath(); c.fill(); c.fillStyle = col([96, 80, 44]); c.beginPath(); c.moveTo(-18, -305); c.quadraticCurveTo(4, -318, 25, -307); c.lineTo(25, -302); c.quadraticCurveTo(4, -313, -18, -299); c.closePath(); c.fill();
      // the arm that is holding the umbrella, or not
      const u = this.wet; c.fillStyle = col([36, 60, 49]); const sh_ = [2, -262], hd = [lerp(6 + Math.sin(ph) * 20, 26, u), lerp(-172, -262, u)], el = joint(sh_, hd, 50, 48, lerp(-1, 1, u) > 0 ? 1 : -1); limb(c, [sh_, el, hd], [13, 11, 8.5]); c.fillStyle = col([120, 74, 44]); c.beginPath(); c.arc(hd[0], hd[1], 9, 0, TAU); c.fill(); c.fillStyle = col([150, 104, 76]); c.beginPath(); c.arc(hd[0] + 3, hd[1] - 7, 6, 0, TAU); c.fill();
      if (u > .01) { c.globalAlpha = u; c.strokeStyle = col([60, 52, 40]); c.lineWidth = 3; c.beginPath(); c.moveTo(hd[0] + 2, hd[1] + 14); c.lineTo(hd[0] - 8, -396); c.stroke(); c.save(); c.translate(hd[0] - 9, -392); c.rotate(.10); const g = c.createLinearGradient(-90, -40, 90, 40); g.addColorStop(0, col([20, 26, 28])); g.addColorStop(.6, col([46, 56, 58])); g.addColorStop(1, col([78, 92, 88])); c.fillStyle = g; c.beginPath(); c.moveTo(-98, 34); c.bezierCurveTo(-84, -22, -40, -40, 0, -42); c.bezierCurveTo(42, -40, 86, -20, 98, 36); for (let i = 0; i < 4; i++) { const a = 98 - i * 49; c.quadraticCurveTo(a - 24.5, 18, a - 49, 34 + (i < 3 ? 1 : 0)); } c.closePath(); c.fill(); c.strokeStyle = col([16, 20, 22]); c.lineWidth = 1.6; for (const a of [-49, 0, 49]) { c.beginPath(); c.moveTo(0, -42); c.quadraticCurveTo(a * .9, -24, a, 33); c.stroke(); } c.beginPath(); c.moveTo(0, -42); c.lineTo(0, -52); c.stroke(); c.restore(); c.globalAlpha = 1; }
      c.restore();
    });
  }
  async pass(dir = 1, wet = 1, d = 15) { this.on = true; this.wet = wet; this.dir = dir; const a = dir > 0 ? -290 : 900, b = dir > 0 ? 900 : -290, T = Math.abs(b - a) / 118, p0 = this.ph; await during(T, k => { this.x = lerp(a, b, k); this.ph = p0 + k * T * 118 / 123 * PI; }); this.on = false; }
}
