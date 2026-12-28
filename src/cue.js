/** Anybody can ask for a sound; whoever is listening plays it. cue('cup1', loudness, left or right) */
export const cue = (name, gain = 1, pan = 0, o) => cue.play?.(name, gain, pan, o);
cue.one = (list, gain, pan, o) => cue(list[Math.random() * list.length | 0], gain, pan, o);
export const CUPS = ['cup1', 'cup2', 'cup3'], STEPS = ['step1', 'step2', 'step3', 'step4'];
/** where on the picture something is, as a position between the ears */
export const side = x => Math.max(-.8, Math.min(.8, (x - 1500) / 1300));
