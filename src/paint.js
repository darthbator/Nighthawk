import { clock, lerp, noise, rand } from './clock.js';

// Air: smoke, steam and flame.
const puffImg = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(172,190,160,1)'); g.addColorStop(.4, 'rgba(160,182,156,.45)'); g.addColorStop(1, 'rgba(150,176,152,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
})();

export function flame(c, x, y, k) {
  const f = 1 + noise(clock.t * 14, 3) * .22, g = c.createRadialGradient(x, y, 0, x, y, 46 * f);
  g.addColorStop(0, `rgba(255,176,84,${.62 * k})`); g.addColorStop(.35, `rgba(240,120,50,${.24 * k})`); g.addColorStop(1, 'rgba(200,80,30,0)');
  c.fillStyle = g; c.fillRect(x - 60, y - 60, 120, 120);
}
export function flameTip(c, x, y, k) {
  const f = (1 + noise(clock.t * 14, 3) * .22) * k, s = noise(clock.t * 9, 4);
  for (const [r, col] of [[1, '#f08a35'], [.6, '#ffe39a']]) { c.fillStyle = col; c.beginPath(); c.moveTo(x - 2.6 * r * k, y); c.quadraticCurveTo(x - 2.8 * r, y - 5 * r * f, x + s, y - 12 * r * f); c.quadraticCurveTo(x + 2.8 * r, y - 5 * r * f, x + 2.6 * r * k, y); c.fill(); }
}

export class Smoke {
  constructor() { this.p = []; }
  emit(x, y, o = {}) { this.p.push({ x, y, vx: o.vx ?? 0, vy: o.vy ?? -16, age: 0, life: o.life ?? 5, r0: o.r0 ?? 1.4, r1: o.r1 ?? 13, a: o.a ?? .16, s: rand(0, 99), w: o.w ?? 1 }); }
  step(dt) {
    for (const q of this.p) {
      q.age += dt; const k = q.age / q.life;
      q.vx *= 1 - dt * .9; q.vy = lerp(q.vy, -15, dt * .8);
      // neighbours share the noise field, so puffs string together into ribbons
      q.x += (q.vx + (noise(q.y * .022 + clock.t * .22, 8) * 13 + noise(q.y * .07 - clock.t * .3, 9) * 6) * Math.min(1, k * 3) * q.w) * dt; q.y += q.vy * dt;
    }
    this.p = this.p.filter(q => q.age < q.life);
  }
  draw(c) {
    c.save();
    for (const q of this.p) { const k = q.age / q.life, r = lerp(q.r0, q.r1, Math.sqrt(k)); c.globalAlpha = q.a * Math.min(1, k * 12) * (1 - k) ** 1.5; c.drawImage(puffImg, q.x - r, q.y - r * 1.25, r * 2, r * 2.5); }
    c.restore();
  }
}
