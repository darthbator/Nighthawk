import { Vector3, Quaternion, Matrix4 } from 'three';
import { clamp, lerp, sstep, ease, noise, clock, rand, to, wait, during } from './clock.js';
import { Easel, Puppet, depth } from './stage.js';
import { V, UP, Set3, Counter, Bone, Body, Arm, Prop, Shadows, lathe, facing } from './rig.js';
import { Face, Reach, Spring, life, handover, spin, turned } from './actor.js';
import * as paint from './paint.js';
import { cue, CUPS, side } from './cue.js';

const HERE = side(1450); export const CUP = 4; const FRESH = 24, STUB = 8, Q0 = new Quaternion();
const LOOK = { rest: [0, 0], jerk: [.34, -.02], pair: [.26, .02], away: [-.26, .04], down: [.04, .10] }; // his back is to us: + turns his face to our right
// right hand round a cup, seen from the cup; round = how far the hand has slid behind it
// ...and at the lips the forearm comes up from below, thumb toward us
const DRINK = facing([-.45, .72, -.52], [-.80, -.20, .55]);
const HOLD = facing([-.45, 0, -.89], [-.89, 0, .45]), GLASS = facing([.1, .75, -.65], [-.3, .55, -.75]);

export class You {
  constructor(st, plates) {
    const K = this.counter = new Counter({ x0: 1286, x1: 1760, px: 1470, zNear: -45, zFar: -185, near: x => x > 1484 ? 912 + .0537 * (x - 1484) : 912 + .103 * (x - 1484), far: x => x > 1484 ? 893.5 + .0436 * (x - 1484) : 893.5 + .148 * (x - 1484) });
    const S = this.set = new Set3(st, depth.counter(1430) * .985, [.62, .62, .48], K); this.shade = new Shadows(S, 6);
    this.f = new Face(4, 4.5); this.hip = new Bone(V(1395, 962)); this.chest = new Bone(V(1398, 885, -4), this.hip); this.head = new Bone(V(1411, 771, -4), this.chest);
    this.plate = plates.you_arm; this.painted = st.add(new Puppet(plates.you_arm.tex, plates.you_arm.box, S.d));
    this.body = new Body(S, 'you', [this.hip, this.chest, this.head], (x, y) => { const c = sstep(965, 868, y), h = sstep(779, 758, y) * lerp(1, sstep(1386, 1403, x), sstep(750, 760, y)); return [1 - c, c * (1 - h), c * h]; });
    S.torso(this.body);
    this.mugB = new Bone(V(1485, 889.5, 0)); this.mug = new Body(S, 'you_mug', [this.mugB], null, { joins: true }); this.mugHome = V(1485, 889.5, -118); this.mugP = this.mugHome.clone(); this.mugQ = new Quaternion();
    const torso = { bone: this.chest, body: this.body, own: () => -1, up: new Vector3(0, 1, 0), fw: new Vector3(.2, 0, -.98), out: new Vector3(-.98, 0, -.2), leftOut: true, lo: V(1396, 965), hi: V(1400, 812), wide: 48, deep: 20 };
    const o = { torso, swatch: plates.swatch_suit.tex, L1: 82, L2: 74, r: [18.5, 14.5, 10.5], skin: 'ruddy', hand: 54, shirt: 'shirt' }; this.right = new Arm(S, { ...o, tone: 'suit' }); this.left = new Arm(S, { ...o, tone: 'dark', left: true });
    this.glass = new Prop(S, [lathe([[6.2, -14], [7.4, 14], [6.8, 14], [5.8, -12.6], [0, -12.6]], 'glass', { wet: true })]); this.glass.mats.forEach(m => { m.uniforms.alpha.value = .5; });
    this.cig = new Prop(S, [lathe([[0, 0], [1.25, 0], [1.25, 1], [0, 1]], 'paper', { seg: 10 })]); this.ember = new Prop(S, [lathe([[0, 0], [1.35, 0], [1.2, 1.8], [0, 2.4]], 'brass', { seg: 10 })]);
    this.lighter = new Prop(S, [lathe([[0, -6], [3.4, -6], [3.4, 5], [0, 5]], 'steel', { seg: 4, wet: true })]);
    S.redepth();
    this.air = st.add(new Easel([1210, 420, 1640, 930], S.d * (1 + 66 / 2200), 2, true)); this.smoke = new paint.Smoke(); this.steam = new paint.Smoke(); this.e1 = this.e2 = 0;
    this.glare = st.add(new Easel([1290, 660, 1500, 860], S.d * .97, 1.5));
    this.edge = st.add(new Puppet(plates.edge_you.tex, plates.edge_you.box, S.d, 80));
    Object.assign(this, { coffee: CUP, lit: false, busyR: false, busyL: false, onR: 0, onL: 0, tip: 0, len: 0, at: null, flame: 0, glow: 0, back: 0, shrug: 0, shrugL: 0, lean: 0, glassAt: 'hand', awake: false, eyes: 'rest', gaze: null, wear: 1, carry: 0, round: 0 });
    this.glassHome = new Vector3(1459, K.top(1459, -172) + 14, -172); this.glassHeld = V(1469, 848, -122);
    this.tray = V(1317, 881, -128); this.elbowR = [.45, -.85, -.1];
    this.RH = new Reach(this.right, { pos: () => this.glassHeld, q: GLASS, grip: [.64, .02, -.25], pose: 'cup', pole: [-.22, -.9, .05], firm: 7 });
    this.lap = V(1372, 870, -92); this.LH = new Reach(this.left, { pos: () => this.lap, q: facing([.5, -.75, -.15], [.6, 0, .6]), auto: 1, grip: 'wrist', pose: 'relax', pole: [-.3, -1, 0] });
    this.right.free = false; this.update(0);
  }
  mouth(d = 0, o = new Vector3()) { this.head.at(V(1427, 757, -34), o); return d ? o.addScaledVector(this.fwd(), d) : o; }
  fwd() { return new Vector3(.48, -.04, -.88).transformDirection(this.head.m); }
  /** the cup, with its rim kept on his lip */
  drinkAt() { const F = this.fwd().setY(0).normalize(), q = spin(new Vector3().crossVectors(UP, F.clone().negate()).normalize(), this.tip); return [this.mouth(1).sub(new Vector3(0, 12, 0).addScaledVector(F, -8.5).applyQuaternion(q)), q]; }
  update(dt) {
    const f = this.f, t = clock.t, L = life.k; if (this.eyes === 'rest' && this.gaze) f.look(...this.gaze); else if (this.eyes === 'rest' && this.gazed) f.look(0, 0); this.gazed = !!this.gaze; f.step(dt); this.hip.update();
    this.chest.rot.set(.004 * f.breath + this.lean * .10, f.y * .16, -f.y * .04 + noise(t * .09, 60) * .007 * L - this.shrug * .02 + this.shrugL * .02); this.chest.off.set(0, f.breath * .6, 0); this.chest.update();
    this.head.rot.set(f.p * -1 + this.back * .17, f.y * .85, f.r - f.y * .06); this.head.update(); this.body.update();
    const br = f.breath * .6;
    // cup
    if (this.carry > 0) { const [p, q] = this.drinkAt(), k = this.carry, h = 4 * k * (1 - k); this.mugP.copy(this.mugHome).lerp(p, k); this.mugP.x += 22 * h; this.mugP.y += 6 * h; this.mugP.z += 14 * h; this.mugQ.copy(Q0).slerp(q, sstep(.6, 1, k)); } else if (!this.raised) { this.mugP.copy(this.mugHome); this.mugQ.identity(); }
    const M = this.mugB.m, c = this.mugB.pivot; M.compose(this.mugP, this.mugQ, new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(-c.x, -c.y, 0)); this.mug.update();
    // arms
    if (this.right.on !== this.onR > 0) this.right.show(this.onR > 0); if (this.left.on !== this.onL > 0) this.left.show(this.onL > 0);
    this.RH.update(this.chest.at(V(1451, 806 - this.shrug * 7, -6 - this.shrug * 5))); this.LH.update(this.chest.at(V(1347, 813 - this.shrugL * 6, -6 - this.shrugL * 4)));
    const ho = handover(this.onR); if (this.right.on && !this.worn) { this.worn = true; this.right.wear(this.plate); } this.right.blend(ho.under, this.wear, 0); this.glass.mats.forEach(m => { m.uniforms.alpha.value = .5 * ho.under * (this.glassAt === 'hand' ? 1 - this.wear * .8 : 1); }); this.painted.u.alpha.value = ho.over; this.painted.mesh.visible = this.onR < 1; if (this.onR < 1) this.painted.bend((x, y, o) => { o[0] = x; o[1] = y - br * sstep(860, 800, y); });
    const gl = this.onR > 0 || this.glassAt !== 'hand'; if (this.glass.on !== gl) this.glass.show(gl); if (gl) this.glass.place(this.glassAt === 'hand' ? (this.RH.at ?? this.RH.now.pos) : this.glassHome, Q0);
    // cigarette: between two fingers, in his mouth, or nowhere
    let A, D; if (this.at === 'hand' && this.left.on) { const h = this.left.hand; A = h.point([.64, .10, -.13]); D = h.point([.64, .10, .3]).sub(A).normalize(); } else if (this.at === 'mouth') { A = this.mouth(1); D = this.fwd().add(new Vector3(.12, -.10, 0)).normalize(); }
    if (this.at === 'tray') { A = V(1322, 879, -126); D = new Vector3(-.92, .30, .25).normalize(); }
    if (this.cig.on !== !!A) { this.cig.show(!!A); this.ember.show(!!A); }
    if (A) { const q = new Quaternion().setFromUnitVectors(UP, D); this.cig.place(A, q, new Vector3(1, this.len, 1)); this.end = A.clone().addScaledVector(D, this.len); this.ember.place(this.end, q, this.lit ? 1 : .01); this.dir_ = D; }
    if (this.lit && A) { this.len = Math.max(STUB, this.len - dt * .05); this.e1 += dt * 12; while (this.e1 > 1) { this.e1--; if (this.at !== 'mouth') this.smoke.emit(this.end.x, -this.end.y, { a: .13, life: 6.5, vy: -21, r1: 14 }); } }
    this.e2 += dt * 5 * L * this.coffee / CUP; while (this.e2 > 1) { this.e2--; if (this.tip < .2) this.steam.emit(this.mugP.x + rand(-5, 5), -this.mugP.y - 13, { a: .06, life: 2.4, r0: 2.5, r1: 9, vy: -13, w: .6 }); }
    this.smoke.step(dt); this.steam.step(dt); this.air.paint(this.lit || this.smoke.p.length + this.steam.p.length > 0, c => {
      this.smoke.draw(c); this.steam.draw(c);
      if (this.lit && A) { const e = this.end, k = .45 + this.glow * .55 + noise(t * 3, 2) * .08, R = 7 + this.glow * 3, g = c.createRadialGradient(e.x, -e.y, 0, e.x, -e.y, R); g.addColorStop(0, `rgba(255,150,70,${k})`); g.addColorStop(1, 'rgba(240,80,20,0)'); c.fillStyle = g; c.fillRect(e.x - R, -e.y - R, R * 2, R * 2); }
    });
    // match light on his jaw, hat brim and fingers
    const fl = this.flame * (1 + noise(t * 13, 3) * .2) + this.glow * .22; this.set.fire.value.copy(this.mouth(18)); this.set.fireK.value = fl;
    if (this.lighter.on) { const h = this.left.hand, p = h.point([.62, 0, -.22]); this.lighter.place(p, Q0); this.wick = p; }
    this.glare.paint(fl > .01, c => {
      if (fl > .01) { const m = this.mouth(20); paint.flame(c, m.x, -m.y, fl * .75); }
    });
    this.shade.begin(); this.shade.cast(this.mugP.clone().setY(this.mugP.y - 13), 14, 16, .8 * sstep(0, .02, this.carry + (this.raised ? 1 : 0)));
    if (this.right.on) { this.shade.cast(this.right.hand.point([.5, 0, 0]), 16, 20, .7); this.shade.cast(this.right.E, 18, 20, .7); } if (this.left.on) this.shade.cast(this.left.E, 17, 20, .8);
    this.body.shadeFrom([this.right, this.left], (1 - this.wear) * .7);
  }
  get busy() { return this.busyR || this.busyL; }
  wake() { to(this, { wear: 0 }, 11); return to(this, { onR: 1 }, 2.8, t => t).then(() => { this.awake = true; }); }
  look(at, k = 1) { const l = LOOK[at]; this.eyes = at; this.f.look(l[0] * k, l[1] * k, l[0] * -.05 * k); }
  // ------------------------------------------------ right hand: glass and cup
  async free() { // out of the painted pose: puts the water glass down first
    if (this.glassAt === 'table') return;
    await this.RH.go({ pos: () => this.glassHome, q: facing([-.1, .1, -1], [-.8, .1, -.1]), grip: 'cup', pose: 'cup', pole: this.elbowR }, .55); this.glassAt = 'table'; cue('glass', .20, HERE);
  }
  grab = () => turned(HOLD.clone().slerp(DRINK, this.round / .66), this.mugQ);
  hold() { return { pos: () => this.mugP, q: this.grab, grip: 'cup', pose: 'cup' }; }
  /** elbow hangs by the counter, then swings up and out as the cup rises */
  wing = () => new Vector3(...this.elbowR).lerp(new Vector3(.75, -.9, -.3), sstep(0, .75, this.carry));
  async take() { this.round = 0; this.look('down'); await this.RH.go({ ...this.hold(), pole: this.wing }, .5, { open: 1, arc: [10, 6, 0] }); }
  /** back to his water, the way we found him */
  async rest() {
    await this.RH.go({ pos: () => this.glassHome, q: facing([-.1, .1, -1], [-.8, .1, -.1]), grip: 'cup', pose: 'cup', pole: this.elbowR }, .7, { open: 1, arc: [6, 12, 0] }); this.glassAt = 'hand'; cue('lift', .16, HERE);
    await this.RH.go({ pos: () => this.glassHeld, q: GLASS, grip: [.64, .02, -.25], pose: 'cup', pole: [-.22, -.9, .05], firm: 7 }, .7);
  }
  async sip() {
    this.busyR = true; await this.free(); await this.take(); await wait(.08); cue('lift', .34, HERE);
    this.look('down', .6); to(this, { round: .66 }, .8, ease.soft); to(this, { shrug: 1 }, .85, ease.soft);
    await to(this, { carry: 1 }, .95, ease.soft);                                   // elbow comes up and out
    to(this.f.yaw, { t: .30 }, .3); await Promise.all([to(this, { tip: .78 }, .6, ease.soft), to(this, { back: 1 }, .7, ease.soft)]); await wait(.5); this.coffee--;
    await Promise.all([to(this, { tip: 0 }, .5, ease.soft), to(this, { back: 0 }, .6, ease.soft)]); await wait(.1);
    to(this, { round: 0, shrug: 0 }, .85, ease.soft); this.look('down', .5); await to(this, { carry: 0 }, .95, ease.soft); cue.one(CUPS, .42, HERE); await wait(.1);
    await this.rest(); this.look('rest'); this.busyR = false;
  }
  /** two fingers to the brim of his hat */
  async greet() {
    if (this.busyR || this.busyL) return; this.busyR = true; await this.free(); this.eyes = 'pair'; const brim = d => this.head.at(V(1453, 748, -26)).add(new Vector3(d, 3 - d * .3, 2)), q = () => turned(facing([-.52, .60, -.60], [-.74, -.62, -.10]), new Quaternion().setFromRotationMatrix(this.head.m)), at = d => ({ pos: () => brim(d), q, grip: 'tips', pose: 'pinch', pole: [.72, -.95, -.05], firm: 1.4 });
    to(this, { shrug: .9 }, .7, ease.soft); await this.RH.go(at(7), .85, { arc: [16, 0, 6] }); await this.RH.go(at(0), .22); this.f.pitch.t = .13; await wait(.55); this.f.pitch.t = LOOK.pair[1]; await wait(.35);
    to(this, { shrug: 0 }, .8, ease.soft); await this.rest(); this.look('rest'); this.busyR = false;
  }
  async beckon() { // shows him the empty cup
    this.busyR = true; await this.free(); await this.take(); cue('lift', .3, HERE); this.look('jerk'); const a = this.mugHome, b = a.clone().add(new Vector3(18, 40, 8)); this.raised = true; to(this, { shrug: .6 }, .6, ease.soft);
    await during(.6, k => { this.mugP.copy(a).lerp(b, ease.soft(k)); }); await during(1.1, k => { this.mugP.copy(b); this.mugQ.setFromAxisAngle(new Vector3(0, 0, 1), Math.sin(k * PI2 * 2) * .22 * Math.sin(k * Math.PI)); });
    to(this, { shrug: 0 }, .6, ease.soft); await during(.6, k => { this.mugP.copy(b).lerp(a, ease.soft(k)); }); this.mugQ.identity(); this.raised = false; cue.one(CUPS, .62, HERE); await wait(.14); cue.one(CUPS, .34, HERE); await wait(.1); await this.rest(); this.look('rest'); this.busyR = false;
  }
  // ------------------------------------------------ left hand: cigarette
  /** elbow planted out on the counter, forearm up and leaning in, hand beside his cheek */
  prop_() { return { pos: () => V(1338, 768 - this.f.breath * .6, -80), q: facing([.42, .86, -.28], [.78, -.38, .50]), grip: 'smoke', pose: 'smoke', pole: [-1, -.62, .12], firm: 2.4 }; }
  /** from there it is only a small tilt to his lips; the elbow stays where it is */
  lips(d = 9) { return { pos: () => this.mouth(d).add(new Vector3(-3, 0, 0)), q: () => facing([.80, .52, .10], this.fwd().negate().toArray()), grip: 'smoke', pose: 'smoke', pole: [-1, -.62, -.10], firm: 3.2 }; }
  /** the cigarette waits in the ashtray while his hands are busy with coffee */
  tray_(lift = 0) { return { pos: () => this.tray.clone().add(new Vector3(2, 9 + lift, 2)), q: facing([-.25, -.45, -.86], [.10, -.86, .42]), grip: 'smoke', pose: 'smoke', pole: [-.9, -.5, .3], firm: 1.2 }; }
  async park() { this.busyL = true; this.look('away', .5); await this.LH.go(this.tray_(), .8, { arc: [-10, 6, 0] }); this.at = 'tray'; await wait(.1); await this.tuck(); this.look('rest'); this.busyL = false; }
  async tuck() { await this.LH.go({ pos: () => this.lap, auto: 1, q: facing([.4, -.3, -.8], [.3, -.9, 0]), grip: 'wrist', pose: 'relax', pole: [-.2, -1, .1] }, .8, { arc: [0, 10, 0] }); this.onL = 0; }
  async pickUp() { this.onL = 1; await this.LH.go(this.tray_(), .75, { arc: [0, 12, 0], open: .5 }); this.at = 'hand'; await wait(.08); }
  async light() {
    this.busyL = true; this.onL = 1; this.left.free = true; this.look('down'); to(this, { shrugL: .8 }, .6, ease.soft);
    await this.LH.go({ pos: () => this.chest.at(V(1404, 838, -52)), q: facing([.9, .1, -.2], [0, 0, 1]), grip: 'tips', pose: 'pinch', pole: [-.55, -1, 0] }, .75); await during(.5, k => { this.f.beat.x += Math.sin(k * 18) * .0009; }); // inside pocket
    this.at = 'hand'; this.len = FRESH; this.lit = false; this.LH.near = true; await this.LH.go(this.lips(), .7, { arc: [-10, 0, 0] }); this.at = 'mouth'; await wait(.12);
    await this.LH.go({ pos: () => this.chest.at(V(1351, 962, -4)), q: facing([.25, -.95, -.1], [.8, 0, .3]), auto: .6, grip: 'tips', pose: 'fist', pole: [-.3, -.8, .1] }, .75, { arc: [16, 0, -62] });                  // trouser pocket
    this.lighter.show(true); await this.LH.go({ pos: () => this.mouth(27).add(new Vector3(-2, -12, 0)), q: () => facing([.75, .45, -.2], [.35, -.1, .9]), grip: 'tips', pose: 'pinch', pole: [-.6, -.8, -.1] }, .8, { arc: [16, 0, -62] }); this.f.pitch.t = .13;
    cue('spark', .40, HERE); await to(this, { flame: .25 }, .06); await wait(.09); await to(this, { flame: 0 }, .05); await wait(.22); cue('strike', .42, HERE); await to(this, { flame: 1 }, .12); await wait(.30); cue('inhale', .20, HERE); await wait(.05); this.lit = true; await to(this, { glow: 1 }, .45); await wait(.35); cue('snap', .34, HERE); await to(this, { flame: 0 }, .1); to(this, { glow: .2 }, .6);
    this.look('rest'); await this.LH.go({ pos: () => this.chest.at(V(1351, 962, -4)), q: facing([.25, -.95, -.1], [.8, 0, .3]), auto: .6, grip: 'tips', pose: 'fist', pole: [-.3, -.8, .1] }, .75, { arc: [16, 0, -62] }); this.lighter.show(false);
    await this.LH.go(this.lips(), .8, { open: .6, arc: [16, 0, -62] }); this.at = 'hand'; await to(this, { glow: 1 }, .3); await wait(.3); await this.exhale();
  }
  async drag() { this.busyL = true; if (this.at === 'tray') await this.pickUp(); this.look('down', .5); to(this, { shrugL: .8 }, .7, ease.soft); this.LH.near = true; this.left.free = true; await this.LH.go(this.lips(), .85, { arc: [-6, 0, 0] }); cue('inhale', .26, HERE); await to(this, { glow: 1 }, .4); await wait(.7); await this.exhale(); }
  async exhale() {
    this.len = Math.max(STUB, this.len - 2.6); to(this, { glow: 0 }, .5); to(this, { shrugL: 0 }, .9, ease.soft); const d = this.LH.go(this.prop_(), .95, { arc: [-4, 0, 0] }); this.LH.near = false; this.f.look(.1, -.10); to(this, { back: .35 }, .6, ease.soft); await wait(.45); cue('exhale', .26, HERE); this.left.free = false;
    await during(1.3, k => { const m = this.mouth(4); this.smoke.emit(m.x + rand(-2, 2), -m.y + rand(-2, 2), { vx: rand(18, 70), vy: rand(-22, -3), a: .06 * (1 - k * .5), life: rand(3, 6), r0: 3, r1: 30 }); }); await d; to(this, { back: 0 }, .7, ease.soft); this.look('rest');
    if (this.len <= STUB + .1) await this.stub(); this.busyL = false;
  }
  async stub() {
    await wait(.4); this.look('away', .7); const T = this.tray, dn = facing([-.35, -.75, -.55], [-.25, .55, -.8]);
    await this.LH.go({ pos: () => T.clone().add(new Vector3(6, 18, 4)), q: dn, grip: 'tips', pose: 'pinch', pole: [-.4, -.4, .8] }, .7); await during(.8, k => { T.a = Math.sin(k * 24) * 2.2 * (1 - k); }); this.lit = false; this.at = null; this.len = 0;
    await this.tuck(); this.look('rest');
  }
}
const PI2 = Math.PI * 2;
