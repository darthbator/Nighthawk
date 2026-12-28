import { AIR } from './stage.js';
import { clamp, lerp, sstep, noise, clock, rand, ease, to, wait, during } from './clock.js';
import { Car, Lodger, Cat, Walker } from './passers.js';
import { Rain, Glass } from './weather.js';

const LENGTH = 440;                     // seconds from midnight to morning if you only sit there
export const COST = { sip: .010, drag: .012, cup: .022 };      // but coffee and cigarettes are how a night goes by
/** The night outside. h runs from 0, when you came in, to 1, when the sun is on the bricks. */
export class Night {
  /** behind: things drawn between the street and the diner. Call front() once the diner is up. */
  constructor(st, sound) { this.st = st; this.sound = sound; this.h = this.goal = 0; this.on = false; this.flash = 0; this.wetness = 0; this.beam = { k: 0, back: 0 }; this.lodger = new Lodger(st); this.walker = new Walker(st); this.car = new Car(st); }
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
    this.lodger.update(); this.walker.update(); this.car.update(this.beam.k * (1 - u.uDay.value * .8)); this.cat.update(dt); this.glass.update(); this.rain.update();
    u.uBeam.value.set(this.car.on ? this.car.lamp : 0, this.car.dir ?? 1, this.beam.k * (1 - u.uDay.value), this.beam.back * (1 - u.uDay.value));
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
    const c = this.car; if (c.on) return; const wet = this.wetness > .3; this.nextCar = clock.t + rand(50, 100); this.sound.car(dir, wet); c.on = true; const a = dir > 0 ? -1500 : 2300, b = dir > 0 ? 2700 : -1500, T = 5.6; c.place(a, dir);
    await during(T, k => { const x = lerp(a, b, k); c.place(x, dir); this.beam.k = dir > 0 ? sstep(-1500, -500, x) * (1 - sstep(900, 1500, x)) : sstep(2000, 1100, x) * (1 - sstep(-600, -1400, x)); this.beam.back = sstep(860, 1040, c.lamp) * (1 - sstep(1820, 1990, c.lamp)); });
    c.on = false; this.beam.k = this.beam.back = 0;
  }
  async thunder(k, gap) {
    if (this.calm) { this.sound.far('thunder', k); return; } const f = (v, d) => to(this, { flash: v }, d); this.tense = true; await wait(1.3); this.onflash?.(k); await f(.55 * k, .05); await f(.12 * k, .10); await wait(.05); await f(.72 * k, .05); await f(0, .75, ease.out); this.tense = false; await wait(gap); this.sound.far('thunder', .5 + .7 * k);
  }
  async prowl() { wait(15).then(() => this.oncat?.()); wait(20.5).then(() => { if (this.cat.on) this.sound.far('meow', .5, -.5); }); await this.cat.rounds(); while (this.raining < .05 && this.h < .40 && this.on) await wait(.3); if (this.cat.on) await this.cat.leave(this.raining >= .05); }
}
