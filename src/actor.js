import { Vector3, Quaternion } from 'three';
import { clock, clamp, lerp, noise, during } from './clock.js';
import { GRIP, POSE, UP } from './rig.js';

/** life goes from 0 (Hopper's pose, held dead still) to 1 (awake) once the camera has landed. */
export const life = { k: 0 };
/** the hand-over from paint to person: k 0..1. The new arm comes up underneath the painted one, then the painted one lets go. */
export const handover = k => ({ under: clamp(k / .5), over: 1 - clamp((k - .5) / .5) });
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
const val = v => typeof v === 'function' ? v() : v;

/** critically damped follower: no target change ever shows as a jerk */
export class Spring {
  constructor(w = 5, x = 0) { this.w = w; this.x = this.t = x; this.v = 0; }
  step(dt) { const e = Math.exp(-this.w * dt), d = this.x - this.t, q = (this.v + this.w * d) * dt; this.x = this.t + (d + q) * e; this.v = (this.v - this.w * q) * e; return this.x; }
}

/** Head, breath and mouth. */
export class Face {
  constructor(seed, w = 5) { this.s = seed; this.yaw = new Spring(w); this.pitch = new Spring(w); this.roll = new Spring(w * .8); this.talk = 0; this.gape = 0; this.beat = new Spring(13); this.nextBeat = 0; this.lid = 0; this.shut = 0; this.nextBlink = 2 + seed % 3; }
  look(y, p = 0, r = 0) { this.yaw.t = y; this.pitch.t = p; this.roll.t = r; }
  nod(k = .09) { this.beat.v = Math.min(this.beat.v + k * 18, 1.3); }
  step(dt) {
    const t = clock.t, s = this.s;
    if (this.talk > .3 && t > this.nextBeat) { this.nod(.02 + Math.random() * .045); this.nextBeat = t + .45 + Math.random() * .9; }
    const open = this.talk * clamp(noise(t * .9, s) * .5 + .85) * Math.max(0, Math.sin(t * 25 + noise(t * 2.3, s + 1) * 5)) ** .8 * (.65 + .35 * noise(t * 6, s + 2));
    this.gape = lerp(this.gape, open, 1 - Math.exp(-dt * 22));
    if (t > this.nextBlink + .22) this.nextBlink = t + (Math.random() < .15 ? .25 : 1.8 + Math.random() * 4.5);
    this.lid = life.k > .5 ? Math.max(this.shut, Math.sin(Math.PI * clamp((t - this.nextBlink) / .2))) : 0;      // eyes blink on their own; shut holds them closed
    const L = life.k, idle = f => noise(t * f, s + 5) * L;
    this.y = this.yaw.step(dt) + idle(.21) * .018; this.p = this.pitch.step(dt) + this.beat.step(dt) + idle(.17) * .010 + this.gape * .006; this.r = this.roll.step(dt) + idle(.13) * .012;
    this.breath = Math.sin(t * 1.35 + s * 2) * L;
  }
}

/** Drives one hand from grip to grip. A spec says where the grip point is, how the hand is turned
 *  (both may be live functions), what shape the fingers make and which way the elbow points. */
export class Reach {
  constructor(arm, spec) { this.arm = arm; this.b = this.norm(spec); this.a = this.b; this.t = this.d = 1; this.arc = new Vector3(); this.now = { pos: new Vector3(), q: new Quaternion(), grip: new Vector3(), curl: [], pole: new Vector3() }; this.eval(); }
  norm(s) { const p = this.b ?? {}; return { auto: s.auto ?? 0, firm: s.firm ?? .3, pos: s.pos ?? p.pos, q: s.q ?? p.q, grip: new Vector3(...(GRIP[s.grip] ?? s.grip ?? p.grip ?? GRIP.palm)), curl: POSE[s.pose] ?? s.curl ?? p.curl ?? POSE.relax, pole: s.pole ? (typeof s.pole === 'function' ? s.pole : new Vector3(...s.pole)) : p.pole ?? new Vector3(0, -1, 0) }; }
  go(spec, d = .6, o = {}) {
    const n = this.now; this.a = this.t >= 1 ? this.b : { auto: n.auto, firm: n.firm, pos: n.pos.clone(), q: n.q.clone(), grip: n.grip.clone(), curl: n.curl.slice(), pole: n.pole.clone() };
    this.b = this.norm(spec); this.t = 0; this.d = d; this.arc.set(...(o.arc ?? [0, 0, 0])); this.open = o.open ?? 0; const id = this.id = {};
    return during(d, k => { if (this.id === id) this.t = k; });
  }
  eval() {
    const { a, b, now: n } = this, k = smooth(this.t), h = 4 * k * (1 - k), kq = smooth(clamp(this.t * 1.12)), kc = smooth(clamp((this.t - .25) / .75));
    n.pos.copy(val(a.pos)).lerp(val(b.pos), k).addScaledVector(this.arc, h); n.q.copy(val(a.q)).slerp(val(b.q), kq); n.grip.copy(a.grip).lerp(b.grip, kc); n.pole.copy(val(a.pole)).lerp(val(b.pole), k);
    n.auto = lerp(a.auto, b.auto, k); n.firm = lerp(a.firm, b.firm, k);
    for (let i = 0; i < 15; i++) n.curl[i] = lerp(a.curl[i], b.curl[i], kc) * (1 - (this.open ?? 0) * Math.sin(Math.PI * clamp(this.t * 1.25)) * .55);
    return n;
  }
  /** shoulder point S in; solves the whole arm */
  update(S, floor = 6) {
    const n = this.eval(), A = this.arm, h = A.hand, c = A.set.counter; h.pos.copy(n.pos); h.q.copy(n.q); h.grip.copy(n.grip); h.curl = n.curl; h.auto = n.auto;
    if (!A.on) return;
    A.reach(S, n.pole, floor, n.firm); A.update(); this.at = h.pos;      // where the grip really ended up
  }
}
/** rotate a hand orientation with the thing it holds */
export const turned = (q, by) => new Quaternion().multiplyQuaternions(by, q);
export const spin = (axis, a) => new Quaternion().setFromAxisAngle(axis, a);
export { UP };
