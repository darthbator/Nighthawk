import { clamp, lerp, sstep, ease, noise, clock, rand, to, wait, during } from './clock.js';
import { Easel, Puppet, depth } from './stage.js';
import { V, Set3, Counter, Bone, Body, Shadows } from './rig.js';
import { Face, Spring, life } from './actor.js';
import * as paint from './paint.js';
import { cue, side } from './cue.js';

const PI = Math.PI, band = (a, b, c, d, v) => sstep(a, b, v) * (1 - sstep(c, d, v));
// where each of them has to turn to see the others: [yaw, pitch]
const MAN = { rest: [0, 0], woman: [.13, -.02], jerk: [.17, -.05], you: [-.12, -.04], hand: [.01, .05], out: [-.09, -.06] };
const WOMAN = { rest: [0, 0], man: [-.19, -.01], jerk: [.17, -.05], you: [-.22, -.04], hand: [.02, .03], out: [.07, -.06] };

export class Couple {
  constructor(st, plates) {
    // their side of the counter: they sit behind it, elbows on top
    this.counter = new Counter({ x0: 1640, x1: 2060, zFar: 50, zNear: 200, far: x => 857.2, near: x => 880 - .008 * (x - 1700) });
    const S = this.set = new Set3(st, depth.interior(1850) * .94, [.35, .8, .55], this.counter);
    this.shade = new Shadows(S, 3); S.solid(this.counter.quads(70, 60));
    // --- her
    this.w = new Face(2); this.wb = { hip: new Bone(V(1935, 885)) }; const w = this.wb; w.chest = new Bone(V(1935, 850, 0), w.hip); w.head = new Bone(V(1943, 764, -4), w.chest);
    this.her = new Body(S, 'woman', [w.hip, w.chest, w.head], (x, y) => { const h = sstep(769, 747, y), c = sstep(856, 800, y); return [1 - c, c * (1 - h), c * h]; }, { mouth: [1940.5, 751.3, 6.5, 1.7], eyes: [[1934.6, 733, 6.4, 4.6], [1951, 733, 5.6, 4.6]] });
    // --- him
    this.m = new Face(1); this.mb = { hip: new Bone(V(1795, 885)) }; const m = this.mb; m.chest = new Bone(V(1795, 850, 0), m.hip); m.head = new Bone(V(1800, 767, -4), m.chest);
    this.him = new Body(S, 'man', [m.hip, m.chest, m.head], (x, y) => { const h = sstep(773, 752, y) * lerp(1, band(1766, 1780, 1836, 1849, x), sstep(735, 748, y)), c = sstep(856, 795, y); return [1 - c, c * (1 - h), c * h]; }, { mouth: [1816, 756.3, 6.5, 1.5], shadeSide: .5 });
    // forearms: hinged on elbows that never leave the counter
    const Z = 104; w.rest = new Bone(V(1988, 866)); w.rest.off.z = Z; this.herRest = new Body(S, 'woman_rest', [w.rest]);
    w.elbow = new Bone(V(1905, 861, Z + 8)); w.wrist = new Bone(V(1937, 795, Z + 8), w.elbow);
    this.herHand = new Body(S, 'woman_hand', [w.elbow, w.wrist], (x, y) => { const k = sstep(803, 788, y); return [1 - k, k]; });
    m.elbow = new Bone(V(1757, 855, Z)); m.wrist = new Bone(V(1823, 857, Z), m.elbow); m.fingers = new Bone(V(1842, 855, Z), m.wrist);
    this.hisArm = new Body(S, 'man_arm', [m.elbow, m.wrist, m.fingers], x => { const a = sstep(1814, 1830, x), b = sstep(1836, 1852, x); return [1 - a, a * (1 - b), a * b]; });
    this.lift(this.herHand, Z + 8); this.lift(this.hisArm, Z);
    this.mug = new Body(S, 'man_mug', [new Bone(V(1775, 857, 0))]); this.mug.mesh.material.uniforms.B.value[0].makeTranslation(0, 0, 146);
    this.edge = st.add(new Puppet(plates.edge_pair.tex, plates.edge_pair.box, S.d, 80));
    this.air = st.add(new Easel([1760, 600, 1990, 900], S.d * .98)); this.smoke = new paint.Smoke(); this.acc = 0;
    Object.assign(this, { fore: 0, wrist: 0, slide: 0, lean: 0, hand: 0, turn: 0, wl: 0, busy: false, drawn: 0, up: 0, tap: 0, touch: 0, mJog: 0, wJog: 0, sigh: 0 });
    this.sF = new Spring(9); this.sW = new Spring(11); this.sH = new Spring(8); this.sT = new Spring(9);
  }
  lift(b, z) { const p = b.mesh.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + z); }
  look(who, at, k = 1) { const f = who === 'man' ? this.m : this.w, t = (who === 'man' ? MAN : WOMAN)[at]; f.look(t[0] * k, t[1] * k, t[0] * -.30 * k); }
  update(dt) {
    const { m, w, mb, wb } = this, t = clock.t, L = life.k; m.step(dt); w.step(dt);
    // him
    mb.hip.update(); mb.chest.rot.set(.004 * m.breath + this.lean * .05, m.y * .45, -m.y * .11 + noise(t * .11, 40) * .006 * L); mb.chest.off.set(0, m.breath * .5 + this.mJog, this.lean * 6); mb.chest.update();
    mb.head.rot.set(m.p, m.y * .9, m.r); mb.head.update(); this.him.u.gape.value = m.gape; this.him.update();
    this.sF.t = this.fore + m.talk * Math.max(0, noise(t * .8, 21)) * .16; this.sW.t = this.wrist + m.talk * noise(t * 1.5, 22) * .22;
    const f = Math.max(0, this.sF.step(dt)), wr = this.sW.step(dt);
    // a hinge at the elbow: the forearm can only rise from the counter, and the wrist can only droop as far as the varnish
    mb.elbow.rot.z = f; mb.elbow.off.set(this.slide, Math.sin(f) * 4.2, 0); mb.elbow.update(); mb.wrist.rot.z = Math.max(wr, -Math.asin(clamp(f * 66 / 46)) * .9); mb.wrist.update(); mb.fingers.rot.z = mb.wrist.rot.z * .5 + this.tap; mb.fingers.update(); this.hisArm.update();
    // her
    wb.hip.update(); wb.chest.rot.set(.004 * w.breath, w.y * .40, -w.y * .10 + noise(t * .1, 41) * .006 * L); wb.chest.off.set(this.wl, w.breath * .5 + this.wJog + this.sigh, 0); wb.chest.update();
    wb.head.rot.set(w.p, w.y * .9, w.r); wb.head.update(); this.her.u.gape.value = w.gape; this.her.u.lid.value = w.lid; wb.rest.rot.z = -this.touch; wb.rest.update(); this.herRest.update(); this.her.update();
    this.sH.t = this.hand + w.talk * noise(t * .9, 31) * .06; this.sT.t = this.turn + w.talk * noise(t * 1.4, 32) * .2;
    wb.elbow.rot.z = this.sH.step(dt) + w.breath * .003; wb.elbow.off.y = Math.max(0, this.up); wb.elbow.update(); wb.wrist.rot.z = this.sT.step(dt); wb.wrist.update(); this.herHand.update();
    // contact
    this.shade.begin(); const tip = mb.fingers.at(V(1858, 862, 104)); if (f > .02) { this.shade.cast(tip, 20, 30, .8 * sstep(.02, .12, f)); this.shade.cast(mb.elbow.at(V(1795, 862, 104)), 34, 34, .7 * sstep(.02, .12, f)); }
    // smoke from his fingers
    this.tip = mb.fingers.at(V(1859, 867, 104)); this.acc += dt * 8 * L; while (this.acc > 1) { this.acc--; this.smoke.emit(this.tip.x, -this.tip.y, { a: .085, life: 5, r1: 10, vy: -17 }); }
    this.smoke.step(dt); this.air.paint(L > 0, c => { this.smoke.draw(c); if (this.drawn > .02) { const g = c.createRadialGradient(this.tip.x, -this.tip.y, 0, this.tip.x, -this.tip.y, 9); g.addColorStop(0, `rgba(255,140,60,${.75 * this.drawn})`); g.addColorStop(1, 'rgba(240,90,30,0)'); c.fillStyle = g; c.fillRect(this.tip.x - 10, -this.tip.y - 10, 20, 20); } });
  }
  // ------------------------------------------------ business
  async drag() {
    this.busy = true; this.look('man', 'hand'); to(this, { lean: .4 }, .9);
    to(this, { wrist: .22 }, .45); await wait(.12); await to(this, { fore: 1.13 }, 1.05, ease.soft); // elbow stays planted
    to(this, { wrist: .02 }, .3); cue('inhale', .10, side(1815)); await to(this, { drawn: 1 }, .35); await wait(.75); to(this, { drawn: 0 }, .5);
    to(this, { wrist: -.25 }, .5); to(this, { lean: 0 }, 1.2); this.look('man', Math.random() < .5 ? 'out' : 'rest');
    const down = to(this, { fore: .34 }, 1.0, ease.soft);
    await wait(.55); cue('exhale', .11, side(1815)); await during(1.3, () => { const h = this.mb.head.at(V(1822, 757, 40)); this.smoke.emit(h.x + rand(-1, 2), -h.y, { vx: rand(10, 34), vy: rand(-9, 5), a: .05, life: rand(3, 5), r0: 2, r1: 24 }); }); await down;
    for (let i = 0; i < 2; i++) { await to(this, { wrist: .08 }, .1); await to(this, { wrist: -.16 }, .12); } // ash
    await wait(.25); to(this, { wrist: 0 }, .7); await to(this, { fore: 0 }, .8, ease.soft); this.busy = false;
  }
  async consider() { // she turns the thing over in her fingers
    this.look('woman', 'hand'); await to(this, { turn: .22, hand: .03 }, .7, ease.soft); await wait(rand(.5, 1)); await to(this, { turn: -.2 }, .8, ease.soft); await wait(rand(.3, .9)); await to(this, { turn: 0, hand: 0 }, .9, ease.soft); this.look('woman', 'rest');
  }
  async taste() { this.look('woman', 'hand'); to(this, { up: 4 }, .8, ease.soft); await to(this, { hand: .07, turn: .12 }, .8, ease.soft); this.w.pitch.t = .05; await wait(.6); to(this, { up: 0 }, .8, ease.soft); await to(this, { hand: 0, turn: 0 }, .8, ease.soft); this.look('woman', 'rest'); await during(1.8, k => { this.w.gape = Math.max(this.w.gape, .16 * Math.max(0, Math.sin(k * 26))); }); }
  /** his hand edges over until it nearly touches hers; hers answers, or almost */
  async brush() {
    this.busy = true; this.look('man', 'hand'); await wait(.5); to(this, { fore: .035 }, .5, ease.soft); await to(this, { slide: 5 }, 1.5, ease.soft); to(this, { fore: 0 }, .4, ease.soft); this.look('woman', 'hand'); await wait(.7);
    await to(this, { touch: .022 }, .35, ease.soft); await to(this, { touch: 0 }, .45, ease.soft); this.look('woman', 'man'); await wait(.5); this.look('man', 'woman'); await wait(1.8);
    this.look('woman', 'rest'); to(this, { fore: .03 }, .5, ease.soft); await to(this, { slide: 0 }, 1.4, ease.soft); await to(this, { fore: 0 }, .4, ease.soft); this.look('man', 'rest'); this.busy = false;
  }
  /** drums his fingers, twice through */
  async drum() {
    this.look('man', 'out'); for (let i = 0; i < 2; i++) { await during(.75, k => { this.tap = .15 * Math.abs(Math.sin(k * PI * 3)) * (1 - k * .3); }); this.tap = 0; await wait(rand(.3, .6)); } this.look('man', 'rest');
  }
  /** chin nearly on his knuckles, thinking it over */
  async ponder() {
    this.busy = true; this.look('man', 'out'); to(this, { lean: .3, wrist: .1 }, 1, ease.soft); await to(this, { fore: .92 }, 1.2, ease.soft); await wait(.9);
    await to(this, { wrist: -.12 }, .7, ease.soft); await to(this, { wrist: .1 }, .8, ease.soft); this.look('man', 'woman'); await wait(1.2);
    to(this, { lean: 0, wrist: 0 }, 1, ease.soft); await to(this, { fore: 0 }, 1.1, ease.soft); this.look('man', 'rest'); this.busy = false;
  }
  /** something was funny, a little; the other one has to look */
  async laugh(who = 'woman') {
    const f = who === 'man' ? this.m : this.w, j = who === 'man' ? 'mJog' : 'wJog', t = (who === 'man' ? MAN.woman : WOMAN.man); this.look(who === 'man' ? 'woman' : 'man', who === 'man' ? 'man' : 'woman');
    f.look(t[0] * .7, -.07, .035 * Math.sign(-t[0])); await wait(.25); f.shut = .8;
    await during(1.3, k => { const e = Math.sin(k * PI) ** .6; this[j] = Math.abs(Math.sin(k * 17)) * 1.7 * e; f.gape = Math.max(f.gape, .55 * e * (.6 + .4 * Math.abs(Math.sin(k * 17)))); }); this[j] = 0; f.shut = 0; f.look(t[0] * .4, .04); await wait(.9); this.look('man', 'rest'); this.look('woman', 'rest');
  }
  /** a long breath, eyes closed, out again */
  async exhale() {
    this.look('woman', 'out'); await to(this, { sigh: 2.6 }, 1.3, ease.soft); this.w.shut = 1; this.w.look(.02, .07, .02); await wait(.15); await to(this, { sigh: -.8 }, 1.5, ease.soft); await wait(.3); this.w.shut = 0; await to(this, { sigh: 0 }, 1, ease.soft); this.look('woman', 'rest');
  }
  /** shakes the hair off her face */
  async toss() { this.w.look(.17, -.03, -.09); this.w.shut = 1; await wait(.35); this.w.look(-.12, -.08, .07); await wait(.4); this.w.shut = 0; this.w.look(.03, -.03, -.02); await wait(.9); this.look('woman', 'rest'); }
  async shiftWeight() { await to(this, { wl: rand(-2.4, 2.4) }, 1.6, ease.soft); }
}
