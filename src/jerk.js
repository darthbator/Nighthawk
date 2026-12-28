import { Vector3, Quaternion } from 'three';
import { clamp, lerp, sstep, ease, noise, clock, rand, to, wait, during } from './clock.js';
import { depth, Puppet } from './stage.js';
import { V, UP, ZED, Set3, Counter, Bone, Body, Arm, Prop, Rag, Shadows, lathe, wire, facing } from './rig.js';
import { Face, Reach, Spring, life, handover, spin, turned } from './actor.js';
import { cue, STEPS, side } from './cue.js';

const HX = 2235, SLOPE = .0436, PI = Math.PI;
// how a left hand holds something upright, seen from the thing itself; and a right hand
const LEFT_CUP = facing([-.35, .05, .93], [-.93, 0, -.35]), FIST = facing([-1, 0, 0], [0, 0, -1]), FIST_R = facing([-1, 0, 0], [0, 0, 1]);

export class Jerk {
  constructor(st, plates) {
    // the near counter, from inside the well: its back lip first, the street side furthest from him
    const K = this.counter = new Counter({ well: true, x0: 1440, x1: 2640, px: 2000, zFar: 84, zNear: 234, far: x => 893.5 + SLOPE * (x - 1484), near: x => 912 + .0537 * (x - 1484) });
    const S = this.set = new Set3(st, depth.counter(2150), [-.12, .93, .34], K);
    const solids = () => S.solid(K.quads(80, 120)); solids(); this.shade = new Shadows(S, 5);
    // things standing on the counter hide him too
    const cut = (y0, a0, b0, y1, a1, b1, z) => [V(a0, y0, z), V(b0, y0, z), V(b1, y1, z), V(a1, y1, z)];   // traced close, so no square of bare counter shows round them
    const things = () => S.solid([cut(881.6, 1978, 1993, 885, 1972.4, 2000.4, 152), cut(885, 1971.4, 2000.8, 924, 1972.6, 2000.4, 152), cut(899.8, 2008.8, 2012.8, 904, 2007, 2015, 130), cut(904, 2007, 2015.2, 924, 2005.4, 2016.6, 130), cut(899.2, 2018.6, 2021.8, 903, 2017, 2023.8, 130), cut(903, 2017, 2024, 922, 2015.6, 2026, 130)]); things();
    this.f = new Face(3, 6); this.root = new Bone(V(0, 0)); this.hip = new Bone(V(HX, 990), this.root); this.chest = new Bone(V(2190, 905), this.hip); this.head = new Bone(V(2114, 815), this.chest);
    this.body = new Body(S, 'jerk', [this.hip, this.chest, this.head], (x, y) => {
      const s = ((x - HX) * -117 + (y - 990) * -172) / (208 * 208), c = sstep(.12, .52, s), h = sstep(-7, 19, (x - 2118) * -.75 + (y - 818) * -.65) * sstep(845, 828, y); return [1 - c, c * (1 - h), c * h];
    }, { clean: 'jerk_clean', back: true, mouth: [2066, 811.8, 9, 3.4], eyes: [[2065, 789, 4.6, 3.6]], jaw: (x, y) => sstep(810, 815, y) * (1 - sstep(2082, 2098, x)) * sstep(-3, 10, (x - 2118) * -.75 + (y - 818) * -.65) });
    S.torso(this.body); solids(); things();
    const torso = { bone: this.chest, body: this.body, own: left => left ? 1 : -1, up: V(2140, 835).sub(V(2222, 985)).normalize(), fw: new Vector3(-.877, -.48, 0), out: new Vector3(0, 0, 1), leftOut: true, lo: V(2214, 985), hi: V(2142, 838), wide: 40, deep: 42 };
    const o = { torso, swatch: plates.swatch_white.tex, L1: 98, L2: 88, r: [20, 16.5, 12.5], tone: 'white', skin: 'skin', hand: 64 };
    this.near = new Arm(S, { ...o, left: true }); this.far = new Arm(S, o);
    // his tools
    this.pot = new Prop(S, [lathe([[0, -21], [19, -21], [21, -17], [21, -8], [17, 8], [13.5, 19], [14.5, 21], [12.6, 21], [12, 10]], 'steel', { at: [-34, 0, 0], wet: true }), lathe([[0, 10], [12.2, 10]], 'coffee', { at: [-34, 0, 0] }),
      wire([[-51, -3, 0], [-60, 6, 0], [-65, 18, 0]], 5, 'steel', { taper: .55, wet: true }), wire([[-20, 16, 0], [-6, 19, 0], [2, 10, 0], [1, -8, 0], [-13, -15, 0]], 3, 'black')]);
    this.lid = new Prop(S, [lathe([[14.6, 21], [12, 24], [5, 26.5], [0, 27]], 'steel', { at: [-14.5, -21, 0], wet: true }), lathe([[0, 27], [3, 27.5], [3.4, 31], [0, 32]], 'black', { at: [-14.5, -21, 0] })]);   // hinged over the handle
    this.glass = new Prop(S, [lathe([[8.4, -14.5], [9.4, 14], [8.6, 14], [7.8, -13], [0, -13]], 'glass', { wet: true }), lathe([[0, -14.6], [8.4, -14.6], [8.4, -12]], 'paper')]);
    this.glass.mats.forEach(m => { m.uniforms.alpha.value = .4; });
    this.pour_ = new Prop(S, [lathe([[1.15, 0], [1, 1]], 'coffee', { seg: 8 })]); this.rag = new Rag(S);
    S.redepth();
    this.plate = plates.jerk_arm; this.painted = st.add(new Puppet(plates.jerk_arm.tex, plates.jerk_arm.box, S.d)); this.tumbler = st.add(new Puppet(plates.tumbler.tex, plates.tumbler.box, S.d, 20));
    this.edge = st.add(new Puppet(plates.edge_jerk.tex, plates.edge_jerk.box, S.d, 80));
    Object.assign(this, { x: 0, up: 0, hy: 0, cy: 0, ny: 0, lean: 0, twist: 0, wear: 1, wash: 0, sink: 0, idle: false, phase: 0, engaged: 0, busy: false, holdN: null, holdF: null, tilt: 0, flow: 0, scrub: 0, dip: 0, open: 0 });
    this.wp = new Vector3(); this.sway = new Spring(6);
    this.home = { near: () => V(2047 + this.x + this.wash * 5, 1000 + this.y0() + this.wash * 4, 58), far: () => V(2024 + this.x - this.wash * 6, 986 + this.y0() - this.wash * 3, -50) };
    const down = facing([-.5, -.85, 0], [.5, -.3, -.8]);
    this.N = new Reach(this.near, { pos: this.home.near, q: down, auto: 1, grip: 'wrist', pose: 'relax', pole: [.3, -.5, .1] }); this.R = new Reach(this.far, { pos: this.home.far, q: down, auto: 1, grip: 'wrist', pose: 'relax', pole: [.3, -.5, -.1] });
    this.gq = new Quaternion(); this.restQ = down; this.update(0);
  }
  y0() { return SLOPE * this.x; }
  dir() { return new Quaternion().setFromAxisAngle(UP, this.cy); }
  /** a point d ahead of him, at height y (painting pixels at home), s to his left. Turns with him. */
  ahead(d, y, s = 0) { const v = new Vector3(-d, 0, s).applyAxisAngle(UP, this.cy); return v.add(V(HX - 20 + this.x, y + this.y0() - this.bob, 0)); }
  /** a point relative to the near shoulder: forward, down, and out to his left */
  arm(f, d, s = 0) { return this.chest.at(V(2143, 851, 46)).add(new Vector3(-f, -d, s).applyAxisAngle(UP, this.cy)); }
  update(dt) {
    const f = this.f, L = life.k; f.step(dt); const v = this.x - (this.px ?? this.x), dy = this.hy - (this.py ?? this.hy); this.px = this.x; this.py = this.hy;
    const gait = clamp((Math.abs(v) / Math.max(dt, .001)) / 120 + Math.abs(dy / Math.max(dt, .001)) / 5 * .55); this.gait = lerp(this.gait ?? 0, gait, 1 - Math.exp(-dt * 9)); this.phase += Math.abs(v) * .046 + Math.abs(dy) * 2;
    this.bob = Math.abs(Math.sin(this.phase)) * 5 * this.gait; const sw = Math.sin(this.phase) * this.gait, u = this.up;
    const foot = Math.floor(this.phase / PI); if (foot !== this.foot) { if (this.gait > .25) cue.one(STEPS, .30 * this.gait, side(HX + this.x)); this.foot = foot; }
    this.sway.t = -v / Math.max(dt, .004) * .00022; const acc = this.sway.step(dt);
    this.root.off.set(this.x, -this.y0() + this.bob - this.dip, 0); this.root.update();
    this.hip.rot.set(0, this.hy, -.40 * u + this.lean * .18 + acc * .4 + sw * .012); this.hip.update();
    this.sink = lerp(this.sink, this.idle ? 1 : 0, 1 - Math.exp(-dt * 3)); const wash = this.wash = this.sink * L * clamp(noise(clock.t * .35, 50) + .45) * Math.sin(clock.t * 6.2);  // up to the elbows in the sink
    this.chest.rot.set(sw * .015, this.cy - this.hy + this.twist + sw * .10, -.21 * u + this.lean * .16 + acc * .5 + wash * .006 + f.breath * .004); this.chest.off.set(wash * .5, f.breath * .5, 0); this.chest.update();
    this.head.rot.set(0, this.ny - this.cy + f.y - this.twist * .6, .50 * u - this.lean * .28 - acc * .7 + f.p); this.head.rot.x = f.r; this.head.update();
    this.body.u.clean.value = 1 - this.wear; this.body.u.gape.value = f.gape; this.body.u.lid.value = f.lid; this.body.u.jawY.value = f.gape * 4.4; this.body.update();
    // sleeves
    const show = this.engaged > 0; if (this.near.on !== show) { this.near.show(show); this.far.show(show); }
    this.N.update(this.chest.at(V(2143, 851, 46))); this.R.update(this.chest.at(V(2142, 850, -46)));
    const ho = handover(this.engaged); this.near.bulk = .30 * this.wear; this.far.bulk = .12 * this.wear; if (show && !this.worn) { this.worn = true; this.near.wear(this.plate); this.far.wear(this.plate); } this.near.blend(ho.under, this.wear); this.far.blend(ho.under, this.wear); this.painted.u.alpha.value = ho.over; this.painted.mesh.visible = this.engaged < 1;
    if (this.engaged < 1) { const o = [0, 0], p = new Vector3(); this.painted.bend((x, y, q) => { const k = sstep(916, 862, y); this.chest.at(V(x, y, 0), p); q[0] = lerp(x, p.x, k) + wash * .5 * (1 - k) * sstep(920, 900, y); q[1] = lerp(y, -p.y, k); }); }
    // what he is holding
    if (this.holdN === 'pot') { this.potQ = this.dir().multiply(spin(ZED, this.tilt)); this.pot.place(this.N.at, this.potQ); this.lid.place(new Vector3(-19.5, 21, 0).applyQuaternion(this.potQ).add(this.N.at), this.potQ.clone().multiply(spin(ZED, -1.9 * this.open))); }
    if (this.holdN === 'glass') this.glass.place(this.N.at, this.gq);
    if (this.flow > .01) { const a = this.from(), b = this.to_(), h = Math.max(1, a.y - b.y); this.pour_.show(true); this.pour_.place(b, new Quaternion(), new Vector3(this.flow, h, this.flow)); } else if (this.pour_.on) this.pour_.show(false);
    const rh = this.ragHand === 'far' ? this.far : this.near; this.rag.update(rh.on ? (this.ragHand === 'far' ? this.R.at : this.N.at) : this.wp, dt);
    this.body.shadeFrom([this.near, this.far], 1 - this.wear);
    this.shade.begin();
    if (show) { const c = this.N.at; this.shade.cast(c, 26, 26, this.rag.mesh.visible && this.ragHand === 'near' ? 1 : .7); this.shade.cast(this.near.W, 18, 22, .8); this.shade.cast(new Vector3().copy(this.near.E).lerp(this.near.W, .5), 22, 20, .7); if (this.holdN === 'pot') this.shade.cast(this.N.at.clone().add(new Vector3(-34, -21, 0).applyQuaternion(this.potQ)), 22, 20, .9); }
  }
  // ------------------------------------------------ getting about
  /** the painted arms dissolve once, slowly, as he first comes to life; after that his arms are always his own */
  wake() { this.idle = true; to(this, { wear: 0 }, 11, t => t * t * (3 - 2 * t)); return to(this, { engaged: 1 }, 2.8, t => t); }
  async engage() { this.idle = false; }
  async settle() { // back into the painting
    await Promise.all([this.N.go({ pos: this.home.near, q: this.restQ, auto: 1, grip: 'wrist', pose: 'relax', pole: [.3, -.5, .1] }, .8), this.R.go({ pos: this.home.far, q: this.restQ, auto: 1, grip: 'wrist', pose: 'relax', pole: [.3, -.5, -.1] }, .8), to(this, { up: 0, lean: 0, twist: 0, dip: 0 }, 1.1, ease.soft)]);
    this.f.look(0, 0); this.idle = true;
  }
  hang(k = 1) { // arms by his sides, moving with his step
    const h = (s, x) => () => this.chest.at(s > 0 ? V(2143, 851, 46) : V(2142, 850, -46)).add(new Vector3(-14 - Math.sin(this.phase) * 40 * this.gait * s, -174, x * .10).applyAxisAngle(UP, this.cy));
    return [k !== 2 && this.N.go({ pos: h(1, 58), q: () => turned(facing([-.25, -.95, 0], [0, 0, -1]), this.dir()), auto: 1, grip: 'wrist', pose: 'relax', pole: () => new Vector3(.8, -.1, .08).applyAxisAngle(UP, this.cy) }, .8, { arc: new Vector3(-34, 0, 12).applyAxisAngle(UP, this.cy).toArray() }), this.R.go({ pos: h(-1, -58), q: () => turned(facing([-.25, -.95, 0], [0, 0, 1]), this.dir()), auto: 1, grip: 'wrist', pose: 'relax', pole: () => new Vector3(.8, -.1, -.08).applyAxisAngle(UP, this.cy) }, .8, { arc: new Vector3(-34, 0, -12).applyAxisAngle(UP, this.cy).toArray() })];
  }
  /** He goes round with his back to us, in his own time: a glance, then the shoulders, then two small steps of the feet.
   *  Head, chest and hips are never far apart. */
  async face(right) {
    const a = right ? -PI : 0; if (Math.abs(this.hy - a) < .01) return; this.f.look(0, 0);
    await Promise.all([to(this, { ny: a }, 1.62, ease.io), wait(.10).then(() => to(this, { cy: a }, 1.66, ease.io)), wait(.20).then(() => to(this, { hy: a }, 1.70, ease.io))]);
  }
  async walk(x) { const d = Math.abs(x - this.x); if (d < 3) return; await to(this, { x }, .5 + d / 150, d > 160 ? t => { const r = .16, m = 1 / (1 - r); return t < r ? m * t * t / (2 * r) : t > 1 - r ? 1 - m * (1 - t) ** 2 / (2 * r) : m * (t - r / 2); } : ease.soft); }
  // ------------------------------------------------ cleaning up
  async wipe(x = 36) {
    await this.engage(); const K = this.counter, far = Math.abs(x) > 60;
    if (far) { this.hang(); await to(this, { up: .8 }, .7, ease.soft); await this.walk(x); } else to(this, { x }, .8, ease.soft);
    const cx = 2068 + x, A = far ? 42 : 24, spot = (px, z, h = 9) => new Vector3(px, K.top(px, z) + h, z);
    // rag comes up from under the counter, over the lip, and down onto the varnish
    this.ragHand = 'near'; this.rag.bunch = 1; this.rag.mesh.visible = true;
    this.f.look(.12, .10); to(this, { up: far ? .30 : .12, twist: .30, lean: .15 }, .8, ease.soft); const q = facing([-.80, -.10, .55], [-.05, -1, .05]);
    await this.N.go({ pos: () => V(cx - 6, 884 + this.y0(), 74), q: facing([-.75, .25, .55], [-.2, -1, .1]), grip: 'palm', pose: 'cup', pole: [.75, -.62, .25], firm: 1.2 }, .75);
    this.wp.copy(spot(cx, 154)); wait(.24).then(() => to(this.rag, { bunch: 0 }, .22)); await this.N.go({ pos: () => this.wp, q, grip: 'palm', pose: 'press', pole: [.75, -.62, .35], firm: 1.6 }, .42, { arc: [0, 7, 0] });
    const n = 3 + (Math.random() * 2 | 0), T = n * .86;
    await during(T, k => { const e = sstep(0, .12, k) * sstep(1, .86, k), a = k * n * 2 * PI, drift = (k - .5) * (far ? 46 : 10) * e; this.wp.copy(spot(cx - drift + Math.sin(a) * A * e, 154 + (1 - Math.cos(a)) * 17 * e)); this.scrub = e; this.twist = .30 + Math.cos(a) * .05 * e; this.lean = .15 - Math.sin(a) * .13 * e; });
    // one long finishing stroke, then a look at it
    await during(.95, k => { const s = ease.io(k); this.wp.copy(spot(cx + lerp(0, far ? -58 : -14, s), 154 + Math.sin(k * PI) * 22)); this.lean = .15 + .22 * Math.sin(k * PI); });
    this.f.look(.1, .14); await wait(.3);
    await to(this.rag, { bunch: .8 }, .22); to(this.rag, { bunch: 1 }, .2); await this.N.go({ pos: () => V(cx + 16, 866 + this.y0(), 92), q: facing([-.75, -.1, .6], [0, -1, .1]), grip: 'palm', pose: 'cup', pole: [.75, -.60, .30], firm: 1.4 }, .5);
    await this.N.go({ pos: () => V(cx + 2, 900 + this.y0(), 62), q: facing([-.7, -.5, .4], [0, -.9, .3]), grip: 'palm', pose: 'cup', pole: [.75, -.62, .15], firm: 1.4 }, .3); await this.N.go({ pos: () => V(cx - 12, 985 + this.y0(), 58), q: this.restQ, grip: 'palm', pose: 'cup', pole: [.75, -.62, .06], firm: 1.2 }, .42); this.rag.mesh.visible = false;
    this.f.look(0, 0);
    if (far) { this.hang(); await to(this, { up: .8, twist: 0, lean: 0 }, .7, ease.soft); await this.walk(0); } else await to(this, { x: 0 }, .8, ease.soft);
    await this.settle();
  }
  async polish() {
    await this.engage(); const K = this.counter, X = -108, Y = -34, gx = 1930, gz = 176, gy = K.top(gx, gz) + 14.6;
    this.hang(); await to(this, { up: .8 }, .7, ease.soft); await this.walk(X);
    // picks the tumbler up by its rim, reaching over the napkins, and steps back to polish it
    const over = facing([-.78, -.30, .42], [-.42, -.05, -.90]), top = () => new Vector3(gx, gy + 4, gz), hi = () => new Vector3(gx + 4, gy + 48, gz - 16), by = () => new Vector3(gx + 16, gy + 16, gz + 20), rim = { grip: [.56, .10, -.25], pose: 'cup', pole: [.6, -.15, .5], firm: .5 };
    this.f.look(.10, .16); to(this, { up: .30, twist: .30, lean: .25 }, .8, ease.soft); this.gq.identity();
    await this.N.go({ pos: () => V(1992, 856 + this.y0(), 112), q: over, ...rim, pose: 'relax' }, .95, { arc: [-14, 16, 0] }); await this.N.go({ pos: by, q: over, ...rim, pose: 'open' }, .6, { arc: [0, 10, 0] }); await this.N.go({ pos: top, q: over, ...rim }, .42);
    this.holdN = 'glass'; this.glass.show(true); this.tumbler.mesh.visible = false; cue('glass', .12, side(1930)); await wait(.12);
    await this.N.go({ pos: hi, q: over, ...rim }, .5); this.rag.bunch = 1; this.ragHand = 'far'; const held = () => this.arm(112, 40, -42), low = rim.grip;
    to(this, { up: .95, twist: .05, lean: 0 }, .9, ease.soft); this.f.look(.10, .10); const step = this.walk(Y);
    await this.N.go({ pos: held, q: facing([-.70, .20, .25], [-.3, .1, -.95]), grip: low, pose: 'cup', pole: [.7, -.8, .3] }, .95, { arc: [0, 14, 0] }); await step;
    const rub = { a: 0, y: 20 }; this.rag.mesh.visible = true;
    await this.R.go({ pos: () => held().add(new Vector3(Math.sin(rub.a) * 5, rub.y + Math.cos(rub.a * 2) * 2.5, -4 + Math.cos(rub.a) * 4)), q: facing([-.8, -.35, .35], [-.25, -.95, 0]), grip: 'palm', pose: 'cup', pole: [.6, -.8, -.3] }, .75, { arc: [0, 12, 0] });
    await during(3.4, k => { rub.a = k * 34; rub.y = 20 - 7 * sstep(.1, .3, k) + 7 * sstep(.8, 1, k); this.gq.setFromAxisAngle(UP, k * 5).multiply(spin(ZED, Math.sin(k * 17) * .12)); this.twist = .05 + Math.sin(k * 34) * .012; });
    // up to the light
    const away = this.R.go({ pos: () => this.ahead(66, 960, -52), auto: 1, q: this.restQ, grip: 'palm', pose: 'cup', pole: [.6, -.8, -.4] }, .8); this.f.look(.05, -.16);
    await this.N.go({ pos: () => this.arm(98, -42, 4), q: facing([-.5, .75, .2], [-.35, .1, -.92]), grip: low, pose: 'cup', pole: [.3, -1, .3] }, .85); await during(1.2, k => { this.gq.setFromAxisAngle(ZED, Math.sin(k * 6) * .22); }); this.rag.mesh.visible = false; await away;
    // and back exactly where it was
    this.f.look(.10, .16); const q0 = this.gq.clone(); during(.6, k => { this.gq.copy(q0).slerp(new Quaternion(), ease.io(k)); }); const bk = this.walk(X);
    to(this, { up: .30, twist: .30, lean: .25 }, .95, ease.soft); await this.N.go({ pos: hi, q: over, ...rim }, .95); await bk; this.gq.identity(); await this.N.go({ pos: top, q: over, ...rim }, .42);
    this.holdN = null; this.glass.show(false); this.tumbler.mesh.visible = true; cue('glass', .24, side(1930)); await this.N.go({ pos: by, q: over, ...rim, pose: 'open' }, .36); this.f.look(0, 0); to(this, { up: .8, twist: 0, lean: 0 }, 1.1, ease.soft); await this.N.go({ pos: () => this.arm(118, 62, 14), auto: 1, q: over, grip: 'wrist', pose: 'relax', pole: [.7, -.7, .2], firm: 1.2 }, .8);
    this.hang(); await to(this, { up: .8, twist: 0, lean: 0 }, .8, ease.soft); await this.walk(0); await this.settle();
  }
  // ------------------------------------------------ between customers
  /** a hot night: the back of his wrist across his forehead */
  async brow() {
    await this.engage(); const w = { s: 0 }; this.hang(); await to(this, { up: .85 }, .8, ease.soft); this.f.look(0, .06);
    const at = () => this.head.at(V(2054 + w.s * 20, 783 - w.s * 3, 22 + w.s * 18));
    await this.N.go({ pos: at, q: () => turned(facing([-.62, .42, -.66], [-.72, .10, .68]), this.dir()), grip: [.12, 0, .10], pose: 'relax', pole: [-.35, -.75, .6], firm: .8 }, 1.05, { arc: [-26, 0, 22] });
    this.f.shut = 1; await to(w, { s: 1 }, .8, ease.soft); await to(w, { s: 0 }, .6, ease.soft); await to(w, { s: .8 }, .6, ease.soft); this.f.shut = 0; await wait(.1);
    this.hang(); await wait(.45); this.f.look(.02, -.08); await wait(1.1); this.f.look(0, 0); await this.settle();
  }
  /** straightens his back, a hand to the small of it */
  async stretch() {
    await this.engage(); this.hang(); await to(this, { up: 1 }, 1, ease.soft);
    const q = () => turned(facing([.62, -.72, .05], [.35, .1, -.93]), this.dir());
    await this.N.go({ pos: () => this.chest.at(V(2216, 925, 44)), q, auto: .5, grip: 'palm', pose: 'flat', pole: [.9, -.2, .5], firm: .8 }, .85, { arc: [0, 0, 22] });
    this.f.look(0, -.20, .02); this.f.shut = 1; await to(this, { lean: -.42 }, 1.2, ease.soft); await wait(.8); this.f.look(.10, -.06, .05); await wait(.7); this.f.look(-.06, -.02, -.05); await wait(.7); this.f.shut = 0;
    this.f.look(0, 0); await to(this, { lean: 0 }, 1, ease.soft); this.hang(); await wait(.7); await this.settle();
  }
  /** gives the big urn a rub */
  async shine() {
    await this.engage(); this.hang(); await to(this, { up: .85 }, .8, ease.soft); const w = this.walk(-172); await this.face(true); await w;
    // the rag comes up from below the counter in the hand that is now nearest us
    const p = new Vector3(2206, -768, 26), q = facing([.62, .62, .48], [.62, -.10, -.78]), hold = { q, grip: 'palm', pose: 'press', pole: [-.4, -.9, .3], firm: .6 };
    await this.R.go({ pos: () => V(2150, 965, 40), auto: .6, q, grip: 'palm', pose: 'cup', pole: [-.5, -.8, .3] }, .6); this.ragHand = 'far'; this.rag.bunch = 1; this.rag.pad = 0; this.rag.mesh.visible = true; await wait(.15); wait(.45).then(() => to(this.rag, { pad: 1 }, .45)); this.f.look(0, -.03);
    to(this, { lean: .12 }, .8, ease.soft); await this.R.go({ pos: () => p, ...hold }, .9);
    await during(3.6, k => { const e = sstep(0, .12, k) * sstep(1, .88, k), a = k * 8 * PI; p.set(2206 + Math.sin(a) * 13 * e + 8 * Math.sin(k * PI), -768 + (1 - Math.cos(a)) * 9 * e + 14 * Math.sin(k * PI), 26); this.twist = Math.sin(a) * .025 * e; });
    this.f.look(.05, -.08); to(this.rag, { pad: 0 }, .4); await this.R.go({ pos: () => V(2150, 975, 40), auto: .6, q, grip: 'palm', pose: 'cup', pole: [-.5, -.8, .3] }, .85); this.rag.mesh.visible = false; this.f.look(0, 0);
    to(this, { lean: 0, twist: 0 }, .8, ease.soft); this.hang(); await this.face(false); await this.walk(0); await this.settle();
  }
  // ------------------------------------------------ service
  potAt = () => this.arm(100, 60, 2);
  potHold(z = .1) { return { q: () => turned(FIST, this.potQ ?? this.dir()), grip: 'fist', pose: 'fist', pole: () => new Vector3(.85, -.45, z).applyAxisAngle(UP, this.cy) }; }
  /** fills the pot at the urn and carries it along the counter to x */
  async fetch(x = -486) {
    this.busy = true; this.f.look(-.05, -.14); this.f.nod(.12); await wait(.55); await this.engage(); this.f.look(.1, .12);
    // the pot lives under the counter
    this.hang(2); await Promise.all([to(this, { up: .3, twist: .12 }, .5, ease.soft), this.N.go({ pos: () => V(2100 + this.x, 965 + this.y0(), 54), ...this.potHold(.04) }, .55)]);
    this.holdN = 'pot'; this.pot.show(true); this.lid.show(true); this.tilt = this.open = 0; await wait(.12);
    to(this, { up: 1, twist: 0 }, .8, ease.soft); await this.N.go({ pos: this.potAt, ...this.potHold() }, .75, { arc: [-6, 0, 0] });
    // round to the urn
    const w = wait(.3).then(() => this.walk(-188)); await this.face(true); await w; this.f.look(0, .10);
    const T = V(2212, 822, 0), under = () => new Vector3(2178, -853, 6); to(this, { open: 1 }, .45); await this.N.go({ pos: under, ...this.potHold() }, .55);
    const tap = V(2221, 794, 34); await this.R.go({ pos: () => tap, q: facing([.75, .35, -.45], [.2, -.9, -.35]), grip: 'tips', pose: 'pinch', pole: [-.55, -.8, .1] }, .85, { arc: [0, 6, 6] });
    to(tap, { y: tap.y - 4, x: tap.x - 3 }, .2); this.from = () => T.clone().setZ(6); this.to_ = () => new Vector3(2212, -842, 6); cue('pour', .26, side(2212), { rate: 1.12, length: 1.9, fade: .3 }); await to(this, { flow: 1.2 }, .15); await wait(1.35); to(tap, { y: tap.y + 4, x: tap.x + 3 }, .2); await to(this, { flow: 0 }, .2); await wait(.2);
    to(this, { open: 0 }, .35); this.hang(2); await this.N.go({ pos: this.potAt, ...this.potHold() }, .5);
    // down the counter to whoever is waiting
    const go = this.face(false); await wait(1.5); const wk = this.walk(x); await go; await wk;
  }
  async pour(mug, k, deep = 8) { // mug: painting-space point just inside the rim; deep: how far down the stream may be seen
    this.f.look(.12, .16); to(this, { up: .55, lean: .35, twist: .16 }, 1.15, ease.soft); const over = this.over ??= new Vector3(); over.copy(mug).add(new Vector3(70, 26, 0));
    await this.N.go({ pos: () => over, ...this.potHold() }, 1.15, { arc: [0, 8, 0] });
    // tip the pot about the spout so the stream never leaves the cup
    const tip = new Vector3(-65, 18, 0), aim = new Vector3(), spout = a => mug.clone().add(new Vector3(1, 21, 0)).sub(tip.clone().applyAxisAngle(ZED, a)); const p0 = over.clone();
    await during(.85, q => { const e = ease.soft(q); this.tilt = .62 * e; aim.copy(spout(this.tilt)); over.copy(p0).lerp(aim, e); });
    this.from = () => this.N.at.clone().add(tip.clone().applyQuaternion(this.potQ)); this.to_ = () => mug.clone().setY(mug.y - deep);
    cue('pour', .40, side(mug.x), { rate: 1, length: 2, fade: .3 }); await to(this, { flow: 1 }, .12); await during(1.7, q => { this.tilt = .62 + .13 * q; over.copy(spout(this.tilt)); k(q); }); await to(this, { flow: 0 }, .12);
    const p1 = over.clone(), a1 = this.tilt; await during(.75, q => { const e = ease.soft(q); this.tilt = a1 * (1 - e); over.copy(p1).lerp(new Vector3().copy(mug).add(new Vector3(74, 30, 0)), e); });
    this.f.look(-.02, .02); this.f.nod(.1); to(this, { up: 1, lean: 0, twist: 0 }, 1.15, ease.soft); await this.N.go({ pos: this.potAt, ...this.potHold() }, 1.15);
  }
  async back() {
    const t = this.face(true); await wait(1.5); await Promise.all([t, this.walk(0)]); await this.face(false);
    to(this, { up: .35, twist: .1 }, .6, ease.soft); await this.N.go({ pos: () => V(2100 + this.x, 968 + this.y0(), 54), ...this.potHold(.04) }, .65); this.holdN = null; this.pot.show(false); this.lid.show(false); cue('cup2', .30, side(2110), { rate: .8 }); await this.settle(); this.busy = false;
  }
}
