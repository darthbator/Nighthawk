import { clock, tick, wait, to, ease, rand } from './clock.js';
import { Stage, loadLayers, plate, depth } from './stage.js';
import { loadFigures, V } from './rig.js';
import { life } from './actor.js';
import { Couple } from './couple.js';
import { Jerk } from './jerk.js';
import { You, CUP } from './you.js';
import { Street } from './sound.js';
import { conversations } from './script.js';
import { mobile, goLandscape } from './mobile.js';

const $ = s => document.querySelector(s), q = new URLSearchParams(location.search);
const st = new Stage($('#frame')), [L, figs] = await Promise.all([loadLayers(st.gl), loadFigures()]);

// back to front
st.add(plate(L.street.tex, L.street.box, depth.street, 700));
const seam = st.add(plate(L.seam.tex, L.seam.box, depth.street));
st.add(plate(L.interior.tex, L.interior.box, depth.interior));
const pair = new Couple(st, figs);
st.add(plate(L.counter.tex, L.counter.box, depth.counter));
const jerk = new Jerk(st, figs), you = new You(st, figs);
st.add(plate(L.shell.tex, L.shell.box, depth.shell));

// ------------------------------------------------------------------ talk (seen, not heard: the lines only set the timing)
const face = { man: pair.m, woman: pair.w, jerk: jerk.f, you: you.f };
const turn = (who, at) => who === 'jerk' ? jerk.f.look(...({ man: [-.24, -.05], woman: [-.10, -.06], you: [-.06, -.02], rest: [0, 0] })[at]) : pair.look(who, at);
async function say(who, whom, text) {
  const f = face[who], d = 1 + text.length * .05; turn(who, whom); wait(rand(.15, .5)).then(() => { if (!pair.busy || whom !== 'man') turn(whom, who); });
  await wait(.35); await to(f, { talk: 1 }, .15); if (who === 'woman' && Math.random() < .6) to(pair, { hand: rand(-.05, .05), turn: rand(-.2, .2) }, .6, ease.soft);
  await wait(d - .4); await to(f, { talk: 0 }, .2); face[whom].nod(rand(.03, .1)); if (who === 'woman') to(pair, { hand: 0, turn: 0 }, .8, ease.soft);
}
async function company() {
  let bag = [], n = 0; const business = [() => pair.drag(), () => pair.consider(), () => pair.shiftWeight(), () => pair.taste(), () => pair.brush(), () => pair.exhale(), () => pair.drum(), () => pair.laugh(), () => { pair.look('man', 'out'); return wait(2.5).then(() => pair.look('man', 'rest')); }, () => pair.toss(), () => pair.ponder(), () => { pair.look('woman', 'you'); return wait(2).then(() => pair.look('woman', 'rest')); }, () => pair.laugh('man')];
  const near = () => !jerk.busy && Math.abs(jerk.x) < 60;
  for (;;) {
    if (!bag.length) bag = conversations.map((c, i) => [i || clock.t > 60 ? Math.random() : 2, c]).sort((a, b) => a[0] - b[0]).map(v => v[1]);
    let i = bag.length - 1; while (i >= 0 && !near() && bag[i].some(l => l.includes('jerk'))) i--;
    if (i >= 0) for (const [who, whom, text] of bag.splice(i, 1)[0]) { if ((who === 'jerk' || whom === 'jerk') && !near()) break; await say(who, whom, text); await wait(rand(.3, 1)); }
    await wait(rand(.6, 1.6)); turn('man', 'rest'); await wait(rand(.2, .7)); turn('woman', 'rest'); if (near()) turn('jerk', 'rest');
    for (let k = 0; k < 3; k++) { await wait(rand(.8, 2.2)); await business[n++ % business.length](); }
  }
}

// ------------------------------------------------------------------ the soda jerk's night
let order = false;
async function serve() { // he has the pot in his hand and is standing in front of you
  while (you.busyR) await wait(.1);
  await jerk.pour(V(1486, 879, 153), k => { you.coffee = Math.max(you.coffee, k * CUP); }); you.look('rest'); order = you.waiting = false; await jerk.back();
}
async function topUp() { // the man's cup; if you have asked meanwhile, yours is next
  await jerk.fetch(-196); while (pair.busy) await wait(.1); pair.busy = true; pair.look('man', 'jerk'); await jerk.pour(V(1775, 846, 20), () => {}, 1); pair.m.nod(.08); pair.busy = false; wait(.8).then(() => pair.look('man', 'rest'));
  if (order) { await jerk.walk(-486); await serve(); } else await jerk.back();
}
async function shift() {
  const jobs = [() => jerk.wipe(), () => jerk.brow(), () => jerk.polish(), () => jerk.shine(), topUp, () => jerk.stretch(), () => jerk.wipe(-318)]; let j = 0; await wait(3.2);
  for (;;) {
    if (order) { await jerk.fetch(); await serve(); }
    else { await jobs[j++ % jobs.length](); const t = clock.t + rand(3, 7); while (clock.t < t && !order) await wait(.15); }
  }
}

// ------------------------------------------------------------------ your verbs
let landed = false; const label = { space: $('#h-space span'), shift: $('#h-shift span') }, say_ = (el, s) => { if (el.textContent !== s) el.textContent = s; };
/** the prompts always name what the button would do right now */
function prompts() {
  $('#hint').classList.toggle('busy', you.busy); $('#h-space').classList.toggle('wait', order);
  say_(label.space, you.coffee > 0 && !order ? 'drink' : 'order coffee'); say_(label.shift, you.lit ? 'smoke' : 'light cigarette');
}
// one thing at a time: while either is going on, the other waits; a lit cigarette goes in the ashtray before he drinks
async function coffee() {
  if (!landed || !you.awake || you.busy || (order && you.coffee < CUP)) return;
  you.busyR = true; if (you.lit && you.at === 'hand') await you.park();
  if (you.coffee > 0) return you.sip();
  order = you.waiting = true; await you.beckon();
}
async function smoke() { if (!landed || !you.awake || you.busy) return; return you.lit ? you.drag() : you.light(); }
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); coffee(); } else if (e.key === 'Shift' && !e.repeat) smoke(); });
$('#h-space').addEventListener('click', e => { e.currentTarget.blur(); coffee(); }); $('#h-shift').addEventListener('click', e => { e.currentTarget.blur(); smoke(); });

// ------------------------------------------------------------------ arrive
const TRAVEL = 15, veil = { o: 1 }; let sound = null;
const gesture = () => new Promise(r => { const f = () => { ['click', 'keydown'].forEach(n => removeEventListener(n, f)); r(); }; ['click', 'keydown'].forEach(n => addEventListener(n, f)); });
async function arrive() {
  if (q.has('skip')) { veil.o = 0; }
  else {
    st.pull = 1; if (!q.has('manual')) { sound = new Street(); await new Promise(r => setTimeout(r, 60)); if (mobile || !sound.allowed) { $('#gate').classList.add('on'); await gesture(); goLandscape(); } sound.start(); } $('#gate').classList.remove('on');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { to(veil, { o: 0 }, 3); await wait(3.2); await to(st, { pull: 0 }, .01); }
    else { to(veil, { o: 0 }, 3.5); await to(st, { pull: 0 }, TRAVEL, ease.soft); }
    sound?.stop(); sound = null;
    await wait(1.6);                                   // it is simply the painting, for a moment
  }
  to(life, { k: 1 }, 4); jerk.wake(); you.wake(); shift(); wait(1.2).then(company); await wait(2.2); landed = true; $('#hint').classList.add('on');
}

function update(dt) {
  tick(dt); seam.material.uniforms.alpha.value = Math.max(0, 1 - st.pull * 60); $('#veil').style.opacity = veil.o; sound?.level(st.pull, 1 - veil.o);
  if (landed) prompts();
  for (const g of [pair, jerk, you]) { const a = 1 - life.k; g.edge.u.alpha.value = a; g.edge.mesh.visible = a > 0; }
  if (life.k > 0 || !update.once) { pair.update(dt); jerk.update(dt); you.update(dt); update.once = true; }
}
if (q.has('still')) { veil.o = 0; update(0); st.render(); }   // the untouched painting
else {
  arrive(); let last = performance.now();
  if (!q.has('manual')) st.gl.setAnimationLoop(now => { update(Math.min(.05, (now - last) / 1000)); last = now; st.render(); });
}
if (import.meta.env.DEV) window.nh = { wake() { to(life, { k: 1 }, 4); jerk.wake(); you.wake(); }, st, you, jerk, pair, coffee, smoke, clock, life, V, get order() { return order; }, async runAt(dt, each) { update(dt); each?.(dt); for (let k = 0; k < 6; k++) await null; }, async run(s, each) { for (let i = 0; i < Math.round(s * 30); i++) { update(1 / 30); each?.(); for (let k = 0; k < 6; k++) await null; } st.render(); } };
document.documentElement.dataset.ready = 1;
