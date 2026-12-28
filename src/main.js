import { clock, tick, wait, to, ease, rand, clamp } from './clock.js';
import { Stage, AIR, loadLayers, loadPicture, plate, depth } from './stage.js';
import { loadFigures, V } from './rig.js';
import { life } from './actor.js';
import { Couple } from './couple.js';
import { Jerk } from './jerk.js';
import { You, CUP } from './you.js';
import { Sound } from './sound.js';
import { conversations } from './script.js';
import { mobile, goLandscape } from './mobile.js';
import { Night, COST } from './night.js';
import { Look } from './look.js';

const $ = s => document.querySelector(s), q = new URLSearchParams(location.search);
const st = new Stage($('#frame')), [L, figs, carPic, lodgerPic] = await Promise.all([loadLayers(st.gl), loadFigures(), loadPicture(st.gl, 'car'), loadPicture(st.gl, 'lodger')]);

// back to front
const streetPlate = st.add(plate(L.street.tex, L.street.box, depth.street, 700, 1));
const seam = st.add(plate(L.seam.tex, L.seam.box, depth.street)), ear = { toll: n => sound?.toll(n), far: (n, g, p) => sound?.far(n, g, p), car: (d, w) => sound?.car(d, w) }, night = new Night(st, ear, { car: carPic, lodger: lodgerPic, room: L.interior }), look = new Look(st); let sound = null;
st.add(plate(L.interior.tex, L.interior.box, depth.interior, 0, 3)); night.within();
const pair = new Couple(st, figs);
st.add(plate(L.counter.tex, L.counter.box, depth.counter, 0, 3));
const jerk = new Jerk(st, figs), you = new You(st, figs);
const shellPlate = st.add(plate(L.shell.tex, L.shell.box, depth.shell, 0, 2)); night.front();

// the same street in the morning; nobody needs it yet
const dayPlates = () => Promise.all([[streetPlate, 'street_day'], [shellPlate, 'shell_day']].map(async ([o, n]) => { o.material.uniforms.map2.value = await loadPicture(st.gl, n, mobile); })).then(() => { night.dawnReady = true; }).catch(() => {});

// ------------------------------------------------------------------ talk (seen, not heard: the lines only set the timing)
const face = { man: pair.m, woman: pair.w, jerk: jerk.f, you: you.f };
const turn = (who, at) => who === 'jerk' ? jerk.f.look(...({ man: [-.24, -.05], woman: [-.10, -.06], you: [-.06, -.02], rest: [0, 0] })[at]) : pair.look(who, at);
const quietly = async () => { while (meeting) await wait(.1); };
async function say(who, whom, text) {
  await quietly();   const f = face[who], d = 1 + text.length * .05; turn(who, whom); wait(rand(.15, .5)).then(() => { if (!pair.busy || whom !== 'man') turn(whom, who); });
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
    await wait(rand(.6, 1.6)); await quietly(); turn('man', 'rest'); await wait(rand(.2, .7)); turn('woman', 'rest'); if (near()) turn('jerk', 'rest');
    for (let k = 0; k < 3; k++) { await wait(rand(.8, 2.2)); await quietly(); await business[n++ % business.length](); }
  }
}

// ------------------------------------------------------------------ the soda jerk's night
let order = false;
async function serve() { // he has the pot in his hand and is standing in front of you
  while (you.busyR) await wait(.1);
  await jerk.pour(V(1486, 879, 153), k => { you.coffee = Math.max(you.coffee, k * CUP); }); you.look('rest'); order = you.waiting = false; night.spend(COST.cup); await jerk.back();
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

// ------------------------------------------------------------------ being looked at
let landed = false, meeting = false, cool = 0, stare = { who: null, t: 0 }; const met = { woman: 0, man: 0, jerk: 0 };
const SEATS = { woman: () => [1938, 762, 60, 92], man: () => [1802, 768, 62, 92], jerk: () => [2112 + jerk.x, 820, 74, 96] };
/** your head follows your eyes; leave them on somebody and they will feel it */
function gaze(dt) {
  look.k = landed ? Math.min(1, look.k + dt * .7) : Math.max(0, look.k - dt * .6); const [x, y] = look.at ?? [1411, 760];
  you.gaze = landed && look.active && look.at ? [clamp((x - 1411) / 1150 * .44, -.34, .40), clamp((y - 770) / 640 * .13, -.12, .10), clamp((1411 - x) / 1150 * .02, -.02, .02)] : null;
  if (!landed || meeting || clock.t < cool || !look.active || !look.at || you.busy) { stare.t = 0; return; }
  const who = Object.keys(SEATS).find(k => { const [a, b, w, h] = SEATS[k](); return ((x - a) / w) ** 2 + ((y - b) / h) ** 2 < 1; }); if (who !== stare.who) { stare = { who, t: 0 }; return; }
  if (who && (stare.t += dt) > 1.5) { stare.t = 0; meet(who); }
}
const MEET = {
  woman: [async () => { pair.look('woman', 'you'); await wait(1.5); await you.greet(); pair.w.nod(.05); await wait(.7); pair.look('woman', 'hand'); await wait(1.4); },
    async () => { pair.look('woman', 'you'); await wait(2.2); pair.look('woman', 'man'); await wait(.35); await to(pair.w, { talk: 1 }, .15); await wait(1.1); await to(pair.w, { talk: 0 }, .2); pair.look('man', 'you'); await wait(2.6); pair.look('man', 'woman'); await wait(1); },
    async () => { pair.look('woman', 'you'); await wait(3.4); await pair.laugh(); }],
  man: [async () => { pair.look('man', 'you'); await wait(2.4); pair.m.nod(.10); await wait(.45); you.f.nod(.10); await wait(1.2); },
    async () => { pair.look('man', 'you'); await wait(1.2); pair.look('woman', 'man'); await wait(1.3); pair.look('woman', 'you'); await wait(1.8); pair.look('woman', 'hand'); await wait(1); },
    async () => { pair.look('man', 'you'); await wait(1); await to(pair.m, { talk: 1 }, .15); await wait(.8); await to(pair.m, { talk: 0 }, .2); you.f.nod(.08); await wait(1.4); }],
  jerk: [async () => { jerk.f.look(-.05, -.12); await wait(.9); jerk.f.nod(.12); await wait(.7); if (you.coffee === 0 && !order) order = you.waiting = true; else { await to(jerk.f, { talk: 1 }, .15); await wait(.9); await to(jerk.f, { talk: 0 }, .2); you.f.nod(.06); } await wait(1); }],
};
async function meet(who) {
  if (who === 'jerk' ? jerk.busy || Math.abs(jerk.x) > 60 : pair.busy) return; meeting = true;
  try { const l = MEET[who]; await l[met[who]++ % l.length](); } finally { pair.look('man', 'rest'); pair.look('woman', 'rest'); if (who === 'jerk') jerk.f.look(0, 0); meeting = false; cool = clock.t + 7; }
}
// what they make of the night
night.onflash = k => { wait(.25).then(() => { if (meeting) return; pair.look('woman', 'out', 1.3); pair.look('man', 'out'); if (!jerk.busy) jerk.f.look(.04, -.12); wait(2.2 + k).then(() => { if (meeting) return; pair.look('woman', 'rest'); pair.look('man', 'rest'); if (!jerk.busy) jerk.f.look(0, 0); }); }); };
night.oncat = () => { if (!meeting) { pair.look('woman', 'you', 1.15); wait(3).then(() => { if (!meeting) pair.look('woman', 'rest'); }); } };
night.onsun = () => { if (!meeting && !pair.busy) pair.exhale(); };

// ------------------------------------------------------------------ your verbs
const label = { space: $('#h-space span'), shift: $('#h-shift span') }, say_ = (el, s) => { if (el.textContent !== s) el.textContent = s; };
let touched = 0; const awake = () => { touched = clock.t; }; for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, awake, { passive: true });
/** the prompts always name what the button would do right now; left alone, they leave you with the painting */
function prompts() {
  const h = $('#hint').classList; h.toggle('on', landed); h.toggle('busy', you.busy); h.toggle('alone', clock.t - touched > 16); $('#h-space').classList.toggle('wait', order); $('#ear').classList.toggle('on', landed && clock.t - touched < 16);
  say_(label.space, you.coffee > 0 && !order ? 'drink' : 'order coffee'); say_(label.shift, you.lit ? 'smoke' : 'light cigarette'); const t = landed ? `Nighthawks, ${night.time}` : 'Nighthawks'; if (document.title !== t) document.title = t;
}
// one thing at a time: while either is going on, the other waits; a lit cigarette goes in the ashtray before he drinks
async function coffee() {
  if (!landed || !you.awake || you.busy || (order && you.coffee < CUP)) return;
  you.busyR = true; if (you.lit && you.at === 'hand') await you.park();
  if (you.coffee > 0) { await you.sip(); night.spend(COST.sip); return; }
  order = you.waiting = true; await you.beckon();
}
async function smoke() { if (!landed || !you.awake || you.busy) return; await (you.lit ? you.drag() : you.light()); night.spend(COST.drag); }
let hurry = 1; const ears = () => { $('#ear').setAttribute('aria-pressed', String(!sound?.mute())); $('#ear').classList.toggle('off', !!sound?.muted); };
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Space') { e.preventDefault(); landed ? coffee() : hurry = 5; } else if (e.key === 'Shift' && !e.repeat) landed ? smoke() : hurry = 5; else if (e.code === 'KeyM' && !e.repeat) ears(); });
$('#h-space').addEventListener('click', e => { e.currentTarget.blur(); coffee(); }); $('#h-shift').addEventListener('click', e => { e.currentTarget.blur(); smoke(); }); $('#ear').addEventListener('click', e => { e.currentTarget.blur(); ears(); });

// ------------------------------------------------------------------ arrive, stay, and find it is morning
const TRAVEL = 15, veil = { o: 1 }, calm = matchMedia('(prefers-reduced-motion: reduce)').matches; night.calm = calm;
const gesture = () => new Promise(r => { const f = () => { ['click', 'keydown'].forEach(n => removeEventListener(n, f)); r(); }; ['click', 'keydown'].forEach(n => addEventListener(n, f)); });
/** a tween you can be impatient with */
const travel = async (from, to_, d, f) => { let k = 0, last = clock.t; hurry = 1; while (k < 1) { await wait(.001); k = Math.min(1, k + (clock.t - last) / d * hurry); last = clock.t; f(from + (to_ - from) * ease.soft(k), k); } };
async function approach() {
  st.pull = 1; $('#gate').classList.remove('on'); sound?.arrive(); to(veil, { o: 0 }, calm ? 3 : 3.5);
  if (calm) { await wait(3.2); st.pull = 0; } else await travel(1, 0, TRAVEL, v => { st.pull = v; });
  st.pull = 0; sound?.enter();
}
async function arrive() {
  if (q.has('skip')) { veil.o = 0; if (!q.has('manual')) gesture().then(() => { sound = new Sound(); sound.enter(); ears.sync(); }); }
  else {
    st.pull = 1; if (!q.has('manual')) { sound = new Sound(); ears.sync(); await new Promise(r => setTimeout(r, 60)); if (mobile || !sound.allowed) { $('#gate').classList.add('on'); await gesture(); goLandscape(); } }
    await approach(); await wait(1.6);                 // it is simply the painting, for a moment
  }
  to(life, { k: 1 }, 4); jerk.wake(); you.wake(); shift(); wait(1.2).then(company); await wait(2.2); land();
  if (q.has('hour')) { await dayPlates(); const [h, m = 0] = q.get('hour').split(':').map(Number); night.jump(clamp((h * 60 + +m - 110) / 240)); } else setTimeout(dayPlates, 20000);
}
ears.sync = () => { $('#ear').classList.toggle('off', !!sound?.muted); $('#ear').setAttribute('aria-pressed', String(!sound?.muted)); };
function land() { landed = true; awake(); night.begin(); }
/** the sun is up. The street gets its colours back, you are out in it again, and then it is night */
async function morning() {
  landed = false; you.gaze = null; sound?.leave(); night.on = false; const card = $('#card');
  if (calm) await to(veil, { o: 1 }, 5); else { wait(17).then(() => to(veil, { o: 1 }, 6, ease.io)); await to(st, { pull: 1 }, 23, ease.soft); }
  sound?.hush(); card.classList.add('on'); await wait(5.2); card.classList.remove('on'); await wait(2.2); night.reset(); await wait(.4); await approach(); await wait(1); land();
}
let late = 0;
function update(dt) {
  tick(dt); gaze(dt); look.update(dt); night.update(dt); seam.material.uniforms.alpha.value = Math.max(0, 1 - st.pull * 60 - look.off * 90) * (seam.k = Math.max(0, Math.min(1, (seam.k ?? 1) + (night.stirring ? -dt : dt) * 1.2)));
  $('#veil').style.opacity = veil.o; sound?.level(st.pull, 1 - veil.o); sound?.update(night); prompts();
  if (landed && night.h >= 1) { if ((late += dt) > 36 && !you.busy && !order && !meeting && !jerk.busy) { late = 0; morning(); } } else late = 0;
  for (const g of [pair, jerk, you]) { const a = 1 - life.k; g.edge.u.alpha.value = a; g.edge.mesh.visible = a > 0; }
  if (life.k > 0 || !update.once) { pair.update(dt); jerk.update(dt); you.update(dt); update.once = true; }
}
if (q.has('still')) { veil.o = 0; update(0); st.render(); }   // the untouched painting
else {
  arrive(); let last = performance.now();
  if (!q.has('manual')) st.gl.setAnimationLoop(now => { st.pace((now - last) / 1000); update(Math.min(.05, (now - last) / 1000)); last = now; st.render(); });
}
if (import.meta.env.DEV) window.nh = { dayPlates, night, look, AIR, meet, morning, land, met, wake() { to(life, { k: 1 }, 4); jerk.wake(); you.wake(); }, st, you, jerk, pair, coffee, smoke, clock, life, V, veil, get sound() { return sound; }, get landed() { return landed; }, get order() { return order; }, async runAt(dt, each) { update(dt); each?.(dt); for (let k = 0; k < 6; k++) await null; }, async run(s, each) { for (let i = 0; i < Math.round(s * 30); i++) { update(1 / 30); each?.(); for (let k = 0; k < 6; k++) await null; } st.render(); st.render(); } };
document.documentElement.dataset.ready = 1;
