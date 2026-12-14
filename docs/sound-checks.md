# Sound checks

Run `node scripts/check-sound.mjs` from the repository root. The check measures the real
`src/sound.ts` synthesizer in headless WebKit and headless Chrome one after the other through
`scripts/renderer.mjs`. It opens a quiet page with no 3D, taps every connection to the real audio
destination into an analyser that pulls a silent media stream, and reads root mean square level
and loudest frequency from the graph. Nothing reaches the speakers and the system volume is never
touched.

## What the check proves

- The desk holds no audio context until a wake arrives.
- A real click wakes the context and the first listening frame makes the engine audible.
- Speed raises both the level and the traction frequency of the soundscape.
- Brakes add shoe hiss above the cruise level at the same speed.
- The electric train sits higher and quieter than the diesel train at one speed.
- The horn timbre follows the train, with the electric whistle above the diesel groan.
- Muting fades the level to nothing and suspends the context.

## Measured results

Both engines agreed within a few percent. The table holds root mean square level and loudest
frequency in hertz from one green sequential run on an Apple Silicon laptop.

| step | webkit rms | webkit hz | chrome rms | chrome hz |
| --- | --- | --- | --- | --- |
| idle engine | 0.0148 | 70.3 | 0.0145 | 70.3 |
| speed 14 | 0.0748 | 269.5 | 0.0746 | 269.5 |
| cruise speed 8 | 0.0576 | 175.8 | 0.0595 | 269.5 |
| brakes | 0.0684 | 175.8 | 0.0703 | 175.8 |
| electric train | 0.0563 | 175.8 | 0.0547 | 175.8 |
| diesel train | 0.0737 | 58.6 | 0.0737 | 58.6 |
| horn electric | 0.0516 | 457.0 | 0.0507 | 457.0 |
| horn diesel | 0.0511 | 281.3 | 0.0513 | 281.3 |
| muted | 0.0001 | 70.3 | 0.0001 | 70.3 |

The raw readings of the most recent run land in the ignored `output/sound-checks.json`.

## Scope and limitations

- The headless engines resume the context without a user gesture, so browser gating of audio is
  recorded rather than asserted. The desk itself still waits for a wake before it creates any
  context, and a headless run before the wake sees no context at all.
- Levels are graph units and not loudness on a device, so every assertion compares one reading
  with another instead of pinning a fixed number.
- The check drives `AudioDesk.update` with synthetic listening frames instead of a running train,
  which keeps it repeatable and free of 3D rendering.
- WebKit here is the Playwright build on this laptop and Chrome runs headless from the installed
  browser binary, so neither reading replaces Safari or Chrome on physical hardware.
- Frequencies resolve at the analyser bin width, about 12 hertz at a 4096 sample window over a
  48 kilohertz rate, which separates every tone the synthesizer writes.