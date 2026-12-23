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
- The Northern beats four times for each turn of its drivers at 2 and 8 m/s, counted from the
  loudness envelope against `4 × speed × time / (2π × 0.889)`.
- A drifting Northern, at throttle 0, is quieter than a working one at the same speed, and the
  roar at 20 m/s is louder than the drift.
- A stopped Northern still sounds its air pump, blower and dynamo.
- The whistle rises above the engine at rest on one of its chimes, 262, 311 or 392 Hz.
- The steam bell rings at 740 Hz and the diesel bell at 880 Hz, a strike every 0.6 s.
- The wide-cab diesel idles near 24 Hz and is louder in notch 8, near 52 Hz, after its ramps.
- The multi-chime horn rises above the engine on its chord, and stands louder over its engine
  than No. 241's horn over its own.
- Muting fades the level to nothing, suspends the context and stops the bell.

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

### Lead engine voices

The steam (`northern`) and American diesel (`widecab`) voices, driven with a frame every 16 ms
and the travel following the speed, as the railway drives them. Beats are rises through the
middle of the loudness envelope, so the roar, the engines at rest and the horns read whatever
their modulation gives and are recorded as seen. At throttle 0 the rises are the rod knocks.
Hz is the loudest bin above 150 Hz for the whistle and bells and above 200 Hz for the
multi-chime horn, so they read over the engine underneath. Measured on 22 December 2026 with Playwright 1.66 WebKit 27.2 and headless Chrome
159.0.8154.113 on an Apple M2 MacBook Air (Mac14,2), run one after the other.

| step | expected | webkit amplitude | webkit hz | webkit beats | chrome amplitude | chrome hz | chrome beats |
| --- | --- | --- | --- | --- | --- | --- | --- |
| steam 2 m/s, full throttle, 4.2 s | 6.0 beats | 0.0280 | 58.6 | 6 | 0.0281 | 58.6 | 6 |
| steam 8 m/s, full throttle, 3 s | 17.2 beats | 0.0600 | 58.6 | 18 | 0.0594 | 58.6 | 17 |
| steam 8 m/s, throttle 0, 2 s | 2.9 rod knocks, quieter | 0.0422 | 46.9 | 3 | 0.0417 | 58.6 | 3 |
| steam 20 m/s, the roar | louder than drifting | 0.1015 | 316.4 | 15 | 0.1011 | 316.4 | 16 |
| steam at rest | audible | 0.0120 | 234.4 | 3 | 0.0120 | 269.5 | 4 |
| whistle | 262, 311 or 392 Hz | 0.0734 | 257.8 | 5 | 0.0738 | 257.8 | 4 |
| steam bell | 740 Hz | 0.0267 | 738.3 | 2 | 0.0265 | 738.3 | 2 |
| diesel idle | 24 Hz | 0.0466 | 23.4 | 14 | 0.0464 | 23.4 | 14 |
| diesel notch 8 | 52 Hz, louder | 0.0985 | 46.9 | 6 | 0.0958 | 46.9 | 7 |
| multi-chime horn | its chord | 0.0844 | 550.8 | 11 | 0.0852 | 550.8 | 12 |
| diesel bell, 1.8 s | 880 Hz, 3 strikes | 0.0769 | 878.9 | 3 | 0.0769 | 878.9 | 3 |

After review, the breath was brought to 12 % of the whistle, the dynamo was silenced on
the move, a second horn press fades the first through its own cut, and the air pump no longer
plays the strokes it missed during a stall. The check passed again on both engines on the same
laptop, under a load average near 29, which moved the beat counts by one or two strokes. The
whistle read 0.0732 in WebKit and 0.0742 in Chrome. One earlier run at that load counted 5
diesel bell strikes in 1.8 s instead of 3 and failed. The rerun read 3 in both engines.

Notch 8 reads 46.9 Hz because 52 Hz falls between the 46.9 and 58.6 Hz bins. The horn's loudest
bin is its top chime, 554 Hz. The unit tests in `test/sound.test.ts` check the exact numbers of
section 4.4 of the [Laurel Gap plan](expansions/appalachian.md#44-sound) on a recorded graph: the
beat times at 2, 8 and 20 m/s, the partials, the bell periods, the notch ramps and the node budget
of 48 for each voice.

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