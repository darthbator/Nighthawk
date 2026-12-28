# Nighthawk

[![Edward Hopper's Nighthawks: three customers and a soda jerk in a brightly lit corner diner at night](docs/nighthawks.webp)](https://nighthawk.davidbator.com)

**[Play it in your browser](https://nighthawk.davidbator.com)**, on a computer or a phone.

Hopper's *Nighthawks* as a three.js scene. `npm install`, then `npm run dev`.

You are the man with his back to us.

- **Space**: drink your coffee; when the cup is empty, order another
- **Shift**: take out and light a cigarette, then smoke it
- **Look around** with the mouse, or a finger: you lean on the stool, your head turns, and the picture has depth. Let your eyes
  rest on somebody and they notice
- **M**: sound off and on

The prompts on screen always name what the button will do next, and leave you alone with the painting if you leave them alone.

## The night

It is ten to two when you come in, and it stays the painting for as long as you like to look at it. But the night is going by, a
little faster for every coffee and cigarette, and things happen in it: cars, a window across the street, a cat, weather. If you
are still there at ten to six you will see what the street looks like in the morning. The tab tells the time.

`?skip` jumps past the opening move. `?hour=3:50` lets you doze off until then. `?still` shows the untouched resting frame.

On phones and tablets it plays in landscape (turning itself if the phone is upright) with buttons for both. One at a time: a lit cigarette waits in the ashtray while you drink.

Everyone holds Hopper's pose until the camera has landed. The figures are solid forms inflated from
their painted outlines, so at rest they are the painting's own pixels.

- `src/stage.js` places the painting's layers so they line up from the resting camera
- `src/rig.js` has bones, two-bone arms, jointed hands and the solid counter tops
- `src/couple.js`, `src/jerk.js`, `src/you.js` hold the performances
- `src/script.js` sets who talks to whom and for how long (no text is shown)
- `src/night.js` is the clock and what happens when; `src/passers.js` draws whoever goes by; `src/weather.js` is rain and wet
  glass; the plates in `src/stage.js` know about daylight, headlights and reflections
- `src/look.js` is where you are looking
- `src/sound.js` plays the street on the way in and the diner once you are inside. `tools/build_sound.py` and `tools/build_room.py`
  cut everything from CC0 recordings on freesound.org: 438140, 438253, 438617, 480669, 675240, 675263, 675315 and 479985 by
  craigsmith; 867051 by IENBA; 128124 by Framefive; and 138251, 214314, 342367, 426885, 489741, 532392, 543575, 568784, 681832,
  712914, 724709, 742836, 756236, 760054, 764530, 847471, 870877, 874903. The radio is playing *I'll See You in My Dreams* by Isham
  Jones with Ray Miller's Orchestra (Brunswick 2788, 1924), in the public domain in the United States
- `tools/build_passers.py` paints the car and the lit room across the street in planes and dabs, using only the painting's own
  colours, with the shade, wall, door and woman made out of Hopper's paint
- `tools/build_dawn.py` repaints the street in the light of Hopper's *Early Sunday Morning* (1930)
- `tools/extend.py` paints the street and diner beyond the edges of the canvas, seen on the way in: every band runs on
  along its own line with brushwork re-laid from elsewhere in the picture, nothing mirrored
- `tools/` rebuilds the layers and figures; only needed if you change the cut-outs
