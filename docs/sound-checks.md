# Sound checks

Run `node scripts/check-sound.mjs` from the repository root. The check measures the real
`src/sound.ts` synthesizer in headless WebKit and headless Chrome one after the other through
`scripts/renderer.mjs`. It opens a quiet page with no 3D, taps every connection to the real audio
destination into an analyser that pulls a silent media stream, and reads the graph. Nothing
reaches the speakers and the system volume is never touched.

## What the check proves

- The desk holds no audio context until a wake arrives.
- The first real click is the first call to `set`, and it wakes the context with a user gesture.
- The first listening frame makes the engine audible at idle.
- Speed raises both the amplitude and the traction frequency of the soundscape.
- Brakes add shoe hiss above the cruise amplitude at the same speed.
- The same coast at distance 60 is quieter than the near reference.
- The same coast under cover is quieter than the open reference while the echo path lifts.
- The electric train sits higher and quieter than the diesel train at one speed.
- The horn timbre follows the train, with the electric whistle above the diesel groan.
- Muting fades the level to nothing and suspends the context.

## Measured results

Amplitude is root mean square of the tapped signal in graph units and hz is the frequency of the
loudest analyser bin, so the two columns answer different questions. Amplitudes agreed within a
few percent across the engines in one green sequential run on an Apple Silicon laptop. The
traction and horn rows carry discrete tones that matched in hertz, while the speed rows read a
sweeping traction tone that outlives the settle wait and varies between engines and runs, recorded
as seen without an agreement claim.

| step | webkit amplitude | webkit hz | chrome amplitude | chrome hz |
| --- | --- | --- | --- | --- |
| awake engine | 0.0112 | 70.3 | 0.0109 | 70.3 |
| idle engine | 0.0138 | 70.3 | 0.0140 | 70.3 |
| speed 14 | 0.0756 | 269.5 | 0.0734 | 257.8 |
| cruise speed 8 | 0.0547 | 269.5 | 0.0562 | 257.8 |
| brakes | 0.0714 | 175.8 | 0.0732 | 175.8 |
| distance 60 | 0.0248 | 175.8 | 0.0255 | 175.8 |
| under cover | 0.0224 | 175.8 | 0.0217 | 175.8 |
| electric train | 0.0533 | 175.8 | 0.0515 | 175.8 |
| diesel train | 0.0753 | 58.6 | 0.0752 | 58.6 |
| horn electric | 0.0528 | 457.0 | 0.0514 | 457.0 |
| horn diesel | 0.0523 | 281.3 | 0.0512 | 281.3 |
| muted | 0.0001 | 70.3 | 0.0001 | 70.3 |

The raw readings of the most recent run land in the ignored `output/sound-checks.json`.

## Scope and limitations

- The headless engines resume the context without a user gesture, so browser gating of audio is
  probed last on a fresh page with bounded waits and recorded rather than asserted. The desk
  itself still waits for a wake before it creates any context.
- Amplitudes are graph units and not loudness on a device, so every assertion compares one
  reading with another instead of pinning a fixed number.
- The check drives `AudioDesk.update` with synthetic listening frames instead of a running train,
  which keeps it repeatable and free of 3D rendering.
- WebKit here is the Playwright build on this laptop and Chrome runs headless from the installed
  browser binary, so neither reading replaces Safari or Chrome on physical hardware.
- Frequencies resolve at the analyser bin width, about 12 hertz at a 4096 sample window over a
  48 kilohertz rate, which separates every tone the synthesizer writes.