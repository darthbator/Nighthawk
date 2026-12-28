import { W, H, INSET } from './stage.js';
import { clamp, clock } from './clock.js';
import { Spring } from './actor.js';
import { mobile } from './mobile.js';

/** Where you are looking. The mouse (or a finger drawn across the glass) leans you on the stool and turns your head;
 *  leave it alone and you settle back into the painting. */
export class Look {
  constructor(st) {
    this.st = st; this.x = this.y = 0; this.at = null; this.moved = -99; this.lx = new Spring(2.6); this.ly = new Spring(2.6); this.k = 0;
    const see = e => {
      if (e.target.closest?.('button')) return;
      const r = st.gl.domElement.getBoundingClientRect(), turn = r.height > r.width; let u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height; if (turn) [u, v] = [v, 1 - u];       // the stage lies on its side on an upright phone
      if (u < -.1 || u > 1.1 || v < -.1 || v > 1.1) return; this.x = clamp(u) * 2 - 1; this.y = clamp(v) * 2 - 1; this.at = [INSET + clamp(u) * (W - 2 * INSET), INSET + clamp(v) * (H - 2 * INSET)]; this.moved = clock.t;
    };
    addEventListener('pointermove', see, { passive: true }); addEventListener('pointerdown', see, { passive: true }); document.addEventListener('mouseleave', () => { this.moved = Math.min(this.moved, clock.t - 5); });
  }
  /** seconds since you last looked about */
  get still() { return clock.t - this.moved; }
  get active() { return this.still < (mobile ? 5 : 9); }
  update(dt) {
    const on = this.active && this.k > 0, q = on ? this.k : 0; this.lx.t = this.x * q; this.ly.t = this.y * q; this.lx.w = this.ly.w = on ? 2.6 : 1.1;
    const a = this.lx.step(dt), b = this.ly.step(dt); this.st.lean.set(Math.abs(a) < 2e-4 ? 0 : a * .19, Math.abs(b) < 2e-4 ? 0 : -b * .065); this.off = Math.hypot(this.st.lean.x, this.st.lean.y);
  }
}
