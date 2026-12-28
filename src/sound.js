import { clock, lerp, rand } from './clock.js';
import { cue } from './cue.js';

// The street on the way in is a mix of real, mostly 1930s and 40s, recordings (tools/build_sound.py). Once you are inside it is
// the diner: the hum of the place, a radio turned low, crockery, and whatever the night is doing on the other side of the glass
// (tools/build_room.py).
const get = n => fetch(`${import.meta.env.BASE_URL}sound/${n}?v=${__V__}`).then(r => r.ok ? r : Promise.reject());
const street = get('street.mp3').then(r => r.arrayBuffer()).catch(() => null);
const keep = { get muted() { try { return localStorage.nighthawkMuted === '1'; } catch { return false; } }, set muted(v) { try { localStorage.nighthawkMuted = v ? '1' : '0'; } catch {} } };

export class Sound {
  constructor() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(), gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.muted = keep.muted; const top = c.createDynamicsCompressor(); Object.entries({ threshold: -9, knee: 6, ratio: 12, attack: .004, release: .25 }).forEach(([k, v]) => { top[k].value = v; }); top.connect(c.destination);
    this.master = gain(this.muted ? 0 : 1, top); this.room = gain(0, this.master);
    // everything out of doors comes through the plate glass
    this.pane = c.createBiquadFilter(); this.pane.type = 'lowpass'; this.pane.frequency.value = 1500; this.pane.Q.value = .4; this.pane.connect(this.master); this.out = gain(0, this.pane);
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 14000; this.way = gain(0, this.master); this.lp.connect(this.way);
    this.buf = {}; this.loops = {}; this.last = 0; cue.play = (n, g, p, o) => this.play(n, g, p, o);
    document.addEventListener('visibilitychange', () => { if (!this.started) return; document.hidden ? c.suspend() : c.resume(); });
  }
  get allowed() { return this.ctx.state === 'running'; }
  decode(p) { return p.then(b => b && this.ctx.decodeAudioData(b.slice(0))).catch(() => null); }
  mute(v = !this.muted) { this.muted = keep.muted = v; this.master.gain.setTargetAtTime(v ? 0 : 1, this.ctx.currentTime, .08); return v; }
  // ------------------------------------------------ the way in
  async arrive() { this.started = true; await this.ctx.resume(); const b = this.buf.street ??= await this.decode(street); if (!b || this.inside) return; const s = this.src = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.lp); s.start(); this.load(); }
  /** k: 1 out in the street, 0 landed. It fades and dulls as we come up to the glass, and the diner comes up underneath. */
  level(k, fadeIn = 1) { const t = this.ctx.currentTime; this.way.gain.setTargetAtTime(this.inside ? 0 : Math.min(1, .35 + fadeIn) * Math.pow(k, .7), t, .06); this.lp.frequency.setTargetAtTime(600 + 13400 * k * k, t, .08); }
  load() { return this.loading ??= Promise.all([get('foley.json').then(r => r.json()).then(j => { this.at = j; }).catch(() => {}), ...['foley', 'hum', 'rain', 'dawn', 'radio'].map(async n => { this.buf[n] = await this.decode(get(n + '.mp3').then(r => r.arrayBuffer())); })]); }
  // ------------------------------------------------ inside
  async enter() {
    this.inside = this.started = true; await this.ctx.resume(); const t = this.ctx.currentTime; this.room.gain.setTargetAtTime(1, t, 1.6); this.out.gain.setTargetAtTime(1, t, 1.6); this.pane.frequency.setTargetAtTime(1500, t, 1); await this.load(); if (!this.inside) return;
    for (const [n, bus] of [['hum', this.room], ['rain', this.out], ['dawn', this.out]]) if (!this.loops[n] && this.buf[n]) { const g = this.ctx.createGain(), s = this.ctx.createBufferSource(); g.gain.value = 0; s.buffer = this.buf[n]; s.loop = true; s.loopStart = .03; s.loopEnd = this.buf[n].duration - .05; s.connect(g); g.connect(bus); s.start(); this.loops[n] = g; }
    this.radioAt ??= clock.t + 7;
  }
  /** back out into the street, in the morning */
  leave() { this.inside = false; const t = this.ctx.currentTime; this.room.gain.setTargetAtTime(.0, t, 4); this.pane.frequency.setTargetAtTime(15000, t, 4); this.out.gain.setTargetAtTime(1.5, t, 5); }
  hush() { const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, 1.2); this.music?.stop(t + 3); this.music = null; this.radioAt = undefined; }
  /** called every frame; the loops follow the weather */
  update(night) {
    if (!this.started || clock.t - this.last < .1) return; this.last = clock.t; const t = this.ctx.currentTime, set = (n, v) => this.loops[n]?.gain.setTargetAtTime(v, t, .5), r = night.raining, d = Math.max(0, (night.h - .77) / .2);
    set('hum', .16); set('rain', 1.05 * r); set('dawn', 1.0 * Math.min(1, d)); this.pane.frequency.setTargetAtTime(this.inside ? lerp(1500, 3400, Math.min(1, r + d * .8)) : 15000, t, .8);
    if (this.inside && this.radioAt !== undefined && clock.t > this.radioAt && this.buf.radio && !this.music) this.radio();
  }
  /** I'll See You in My Dreams, 1924. An old tune even then */
  radio() {
    const c = this.ctx, s = this.music = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner?.() ?? c.createGain(), t = c.currentTime; if (p.pan) p.pan.value = .42; this.play('tune', .10, .42); s.buffer = this.buf.radio; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.30, t + 5); s.connect(g); g.connect(p); p.connect(this.room); s.start(t + 1.4);
    s.onended = () => { if (this.music === s) { this.music = null; this.radioAt = clock.t + rand(70, 120); } };
  }
  // ------------------------------------------------ one at a time
  play(n, gain = 1, pan = 0, o = {}) {
    const a = this.at?.[n], c = this.ctx; if (!a || !this.buf.foley || !this.started || c.state !== 'running') return; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner?.(), t = c.currentTime + (o.after ?? 0), d = o.length ?? a[1];
    s.buffer = this.buf.foley; s.playbackRate.value = o.rate ?? rand(.96, 1.04); g.gain.setValueAtTime(gain, t); if (o.fade) { g.gain.setValueAtTime(gain, t + d - o.fade); g.gain.exponentialRampToValueAtTime(.001, t + d); } s.connect(g); if (p) { g.connect(p); p.connect(o.out ? this.out : this.room); p.pan.setValueAtTime(pan, t); if (o.to !== undefined) p.pan.linearRampToValueAtTime(o.to, t + d * .8); } else g.connect(o.out ? this.out : this.room);
    s.start(t, a[0], d * s.playbackRate.value + .02); return s;
  }
  /** some church, a long way off */
  toll(n) { this.play('toll', .30, -.5, { out: 1, rate: .8, length: Math.min(8.4, .7 + n * 1.75), fade: 1.6 }); }
  car(dir, wet) { this.play(wet ? 'wetcar' : Math.random() < .5 ? 'car' : 'car2', wet ? 1.0 : .62, -.75 * dir, { out: 1, to: .75 * dir, rate: rand(.92, 1.05) }); }
  far(n, gain = 1, pan = 0) { this.play(n, gain, pan, { out: 1, rate: 1 }); }
}
