// The street on the way in: a mix of real, mostly 1930s and 40s, recordings (see tools/build_sound.py).
const file = fetch(import.meta.env.BASE_URL + `sound/street.mp3?v=${__V__}`).then(r => r.arrayBuffer()).catch(() => null);

export class Street {
  constructor() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = 0;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 14000; this.lp.connect(this.out); this.out.connect(c.destination);
    this.ready = file.then(b => b && c.decodeAudioData(b)).catch(() => null);
  }
  get allowed() { return this.ctx.state === 'running'; }
  async start() { await this.ctx.resume(); const b = await this.ready; if (!b || this.done) return; const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.lp); s.start(); }
  /** k: 1 out in the street, 0 landed. Fades and dulls as we come up to the glass, and is gone on arrival. */
  level(k, fadeIn = 1) { const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(Math.min(1, .35 + fadeIn) * Math.pow(k, .7), t, .06); this.lp.frequency.setTargetAtTime(600 + 13400 * k * k, t, .08); }
  stop() { this.done = true; this.out.gain.setTargetAtTime(0, this.ctx.currentTime, .05); setTimeout(() => this.ctx.close(), 600); }
}
