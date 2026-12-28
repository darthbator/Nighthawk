import { AIR } from './stage.js';
import { clamp, lerp, sstep, noise, clock, rand, ease, to, wait, during } from './clock.js';
import { Car, Lodger, Cat, Walker } from './passers.js';
import { Rain, Glass } from './weather.js';

const LENGTH = 440;                     // seconds from midnight to morning if you only sit there
export const COST = { sip: .010, drag: .012, cup: .022 };      // but coffee and cigarettes are how a night goes by
/** The night outside. h runs from 0, when you came in, to 1, when the sun is on the bricks. */
export class Night {
  /** behind: things drawn between the street and the diner. Call front() once the diner is up. */
  constructor(st, sound, pics) { this.st = st; this.sound = sound; this.h = this.goal = 0; this.on = false; this.flash = 0; this.wetness = 0; this.beam = { k: 0, back: 0 }; this.lodger = new Lodger(st, pics.lodger.image); this.walker = new Walker(st); this.car = new Car(st, pics.car, pics.room); }
  /** once the room is up, and before anybody is in it */
  within() { this.car.behind(this.st); }
  front() { this.glass = new Glass(this.st); this.cat = new Cat(this.st); this.rain = new Rain(this.st); this.reset(); }
  reset() { this.h = this.goal = 0; this.wetness = 0; this.flash = 0; this.done = new Set(); this.nextCar = clock.t + 1e9; this.cat.on = false; }
  /** something you did took a little of the night */
  spend(k) { this.goal = Math.min(1, Math.max(this.goal, this.h) + k); }
  /** a clock nobody in there looks at: ten to two until ten to six */
  get time() { const m = Math.round(110 + this.h * 240); return `${m / 60 | 0}:${String(m % 60).padStart(2, '0')} a.m.`; }
  get raining() { return sstep(.365, .43, this.h) * (1 - sstep(.63, .70, this.h)); }
  update(dt) {
    if (this.on) { const v = 1 / LENGTH; this.goal = Math.max(this.goal, this.h) + v * dt * (this.goal > this.h ? .4 : 1); this.h = Math.min(1, this.h + Math.max(v * dt, Math.min((this.goal - this.h) * dt * .35, dt * .006))); }
    const h = this.h, r = this.raining, u = AIR; u.uT.value = clock.t % 3000; const gust = .84 + .16 * noise(clock.t * .13, 71);
    u.uRain.value = r * gust; this.wetness = r > .02 ? Math.min(1, this.wetness + dt / 34 * (.35 + r)) : Math.max(0, this.wetness - dt / LENGTH / .17); u.uWet.value = this.wetness;
    u.uDay.value = sstep(.765, .90, h); u.uSun.value = h < .84 ? -900 : lerp(-190, 2150, ((h - .84) / .16) ** 1.35); u.uWarm.value = 1 - sstep(.88, .995, h) * .85; u.uFlash.value = this.flash;
    this.lodger.update(); this.walker.update(); this.car.wet = this.wetness > .3 ? 1 : 0; this.car.update(dt, this.beam.k * (1 - u.uDay.value * .85)); this.cat.update(dt); this.glass.update(); this.rain.update();
    u.uBeam.value.set(this.car.on ? this.car.lamp : 0, this.car.dir ?? 1, this.beam.k * (1 - u.uDay.value), this.beam.back * (1 - u.uDay.value));
    const c = this.car, n = 1 - u.uDay.value; u.uTail.value.set(c.tail ?? 0, c.on ? (.5 + c.brake) * n * this.beam.k : 0, 0, 0);
    const back = this.beam.back * n, near = c.on && c.dir > 0 ? this.beam.k * sstep(-700, 500, c.lamp) * (1 - sstep(760, 900, c.lamp)) * n : 0; u.uPass.value.set(c.lamp ?? 0, back > near ? 880 : 930, back > near ? -190 : -60, Math.max(back * 3.0, near * 2.2));
    if (this.on) this.happen();
  }
  /** is anything going on out there that the seam plate would paint over? */
  get stirring() { return this.car.on || this.walker.on || AIR.uDay.value > 0 || AIR.uWet.value > 0 || this.tense; }
  once(k, h, f) { if (this.h >= h && !this.done.has(k)) { this.done.add(k); if (!this.dry) f(); } }
  /** straight to some hour, as if you had dozed off */
  jump(h) { this.h = this.goal = h; this.dry = true; this.happen(); this.dry = false; this.wetness = h > .43 ? clamp(1 - Math.max(0, h - .68) / .17) : 0; this.nextCar = clock.t + rand(15, 40); }
  happen() {
    const o = (k, h, f) => this.once(k, h, f), s = this.sound;
    o('two', .042, () => s.toll(2)); o('car1', .022, () => this.drive(-1)); o('lodger', .085, () => this.lodger.wakeful()); o('car2', .175, () => this.drive(1)); o('cat', .215, () => this.prowl()); o('three', .292, () => s.toll(3));
    o('thunder', .335, () => this.thunder(.35, 4.2)); o('storm', .50, () => this.thunder(1, 1.7)); o('thunder2', .60, () => this.thunder(.45, 5)); o('home', .425, () => this.walker.pass(1, 1)); o('four', .542, () => s.toll(4)); o('car3', .475, () => this.drive(-1));
    o('train', .72, () => s.far('train', .42, .5)); o('lodger2', .705, () => this.lodger.wakeful()); o('milk', .815, () => s.far('milk', .75, -.6)); o('five', .792, () => s.toll(5)); o('streetcar', .885, () => s.far('streetcar', .8, -.4)); o('sun', .93, () => this.onsun?.());
    if (clock.t > this.nextCar && !this.car.on) { this.nextCar = clock.t + rand(45, 95); this.drive(Math.random() < .5 ? 1 : -1); }
  }
  begin() { this.on = true; this.nextCar = clock.t + rand(70, 110); }
  /** a car: first its light, then its noise, then it, then the quiet */
  async drive(dir = 1) {
    const c = this.car; if (c.on) return; const wet = this.wetness > .3; this.nextCar = clock.t + rand(50, 100); this.sound.car(dir, wet); c.on = true; const a = dir > 0 ? -1600 : 2500, end = dir > 0 ? 2900 : -1600, slow = dir > 0 ? rand(-60, 160) : rand(500, 760); let x = a, v = 860, spring = 0, sv = 0, last = clock.t; c.place(a, dir); c.brake = 0;
    while ((end - x) * dir > 0) {                                                 // eases off for the corner, looks, and pulls away again
      await wait(.001); const dt = Math.min(.05, clock.t - last); last = clock.t; const to_ = (slow - x) * dir, want = to_ > 900 ? 860 : to_ > 0 ? 430 : 900, dv = clamp(want - v, -620 * dt, 330 * dt); v += dv; x += v * dir * dt; const acc = dv / Math.max(dt, .001);
      c.brake = lerp(c.brake, acc < -60 ? 1 : 0, 1 - Math.exp(-dt * 9)); sv += (-acc * .016 - spring * 60 - sv * 7) * dt; spring += sv * dt; c.v = v; c.pitch = -spring * 28; c.bob = noise(x * .011, 90) * 2.1 + noise(x * .034, 91) * .9; c.place(x, dir);
      this.beam.k = dir > 0 ? sstep(-1500, -600, x) * (1 - sstep(1500, 2300, x)) : sstep(2300, 1300, x) * (1 - sstep(-700, -1500, x)); this.beam.back = sstep(800, 1000, c.lamp) * (1 - sstep(1860, 2020, c.lamp));
    }
    c.on = false; c.brake = 0; this.beam.k = this.beam.back = 0;
  }
  async thunder(k, gap) {
    if (this.calm) { this.sound.far('thunder', k); return; } const f = (v, d) => to(this, { flash: v }, d); this.tense = true; await wait(1.3); this.onflash?.(k); await f(.55 * k, .05); await f(.12 * k, .10); await wait(.05); await f(.72 * k, .05); await f(0, .75, ease.out); this.tense = false; await wait(gap); this.sound.far('thunder', .5 + .7 * k);
  }
  async prowl() { wait(15).then(() => this.oncat?.()); wait(20.5).then(() => { if (this.cat.on) this.sound.far('meow', .5, -.5); }); await this.cat.rounds(); while (this.raining < .05 && this.h < .40 && this.on) await wait(.3); if (this.cat.on) await this.cat.leave(this.raining >= .05); }
}
