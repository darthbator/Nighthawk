# Nighthawk

[![Edward Hopper's Nighthawks: three customers and a soda jerk in a brightly lit corner diner at night](docs/nighthawks.webp)](https://nighthawk.davidbator.com)

**[Play it in your browser](https://nighthawk.davidbator.com)**, on a computer or a phone.

Hopper's *Nighthawks* as a three.js scene. `npm install`, then `npm run dev`.

- **Space**: drink your coffee; when the cup is empty, order another
- **Shift**: take out and light a cigarette, then smoke it

The prompts on screen always name what the button will do next.

`?skip` jumps past the opening move. `?still` shows the untouched resting frame.

On phones and tablets it plays in landscape (turning itself if the phone is upright) with buttons for both. One at a time: a lit cigarette waits in the ashtray while you drink.

Everyone holds Hopper's pose until the camera has landed. The figures are solid forms inflated from
their painted outlines, so at rest they are the painting's own pixels.

- `src/stage.js` places the painting's layers so they line up from the resting camera
- `src/rig.js` has bones, two-bone arms, jointed hands and the solid counter tops
- `src/couple.js`, `src/jerk.js`, `src/you.js` hold the performances
- `src/script.js` sets who talks to whom and for how long (no text is shown)
- `src/sound.js` plays the street; `tools/build_sound.py` mixes it from CC0 recordings on freesound.org
  (438140, 438253, 438617, 480669, 675240, 675263 by craigsmith; 867051 by IENBA; 128124 by Framefive)
- `tools/extend.py` paints the street and diner beyond the edges of the canvas, seen on the way in: every band runs on
  along its own line with brushwork re-laid from elsewhere in the picture, nothing mirrored
- `tools/` rebuilds the layers and figures; only needed if you change the cut-outs
