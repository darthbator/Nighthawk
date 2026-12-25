// One clock drives everything, so choreography can be written as plain async functions.
const jobs = new Set();
export const clock = { t: 0 };
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const ease = {
  io: t => t * t * (3 - 2 * t),
  out: t => 1 - (1 - t) ** 3,
  in: t => t * t,
  soft: t => t * t * t * (t * (t * 6 - 15) + 10),
};

export function tick(dt) {
  clock.t += dt;
  for (const j of [...jobs]) {
    j.t += dt;
    const k = clamp(j.t / j.d);
    j.f?.(j.e(k));
    if (k >= 1) { jobs.delete(j); j.done(); }
  }
}
const run = (d, f, e = ease.io) => new Promise(done => jobs.add({ t: 0, d: Math.max(d, 1e-4), f, e, done }));
export const wait = d => run(d);
export const during = (d, f) => run(d, f, t => t);

const owners = new WeakMap(); // the latest tween on a property wins
export function to(obj, target, d, e = ease.io) {
  const from = {}, id = {};
  const own = owners.get(obj) ?? {}; owners.set(obj, own);
  for (const k in target) { from[k] = obj[k]; own[k] = id; }
  return run(d, t => { for (const k in target) if (own[k] === id) obj[k] = lerp(from[k], target[k], t); }, e);
}

// smooth 1-D noise in [-1, 1]
const h = n => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
export const noise = (x, seed = 0) => { const i = Math.floor(x), f = x - i; return lerp(h(i + seed * 57), h(i + 1 + seed * 57), f * f * (3 - 2 * f)); };
export const rand = (a, b) => a + Math.random() * (b - a);
