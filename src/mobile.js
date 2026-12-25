// Phones and tablets: play it sideways, with buttons to press.
const ua = navigator.userAgent;
export const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches);
const stage = document.querySelector('#stage');

/** Size of the playing area. A phone held upright gets the whole stage turned a quarter, so it is landscape either way. */
export function area() {
  const w = innerWidth, h = innerHeight, turn = mobile && h > w;
  Object.assign(stage.style, turn ? { width: h + 'px', height: w + 'px', transform: `translateX(${w}px) rotate(90deg)` } : { width: w + 'px', height: h + 'px', transform: 'none' });
  return turn ? [h, w] : [w, h];
}
/** Must be called from a tap. Android can really lock to landscape (only in full screen); iPhones cannot, and fall back to the turned stage. */
export async function goLandscape() {
  if (!mobile) return;
  try { const e = document.documentElement; await (e.requestFullscreen?.({ navigationUI: 'hide' }) ?? e.webkitRequestFullscreen?.()); } catch {}
  try { await screen.orientation?.lock?.('landscape'); } catch {}
}
document.body.classList.toggle('touch', mobile);
