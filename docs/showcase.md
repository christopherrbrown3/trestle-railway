# Riding both lines

The private release includes **Trestle.mp4**, a 44 second tour of Lichtensee and Wintertal. In the first half, watch for the train reflected under the viaduct and the tunnel exit from the driver's seat. The second half follows the diesel past the winter market as the light falls. All ten shots use the game models, scenery, shaders, lens, light and sound. The recording adds a closing title and fades.

The camera positions and train speeds are scripted. Each frame is drawn to completion before capture. Playback at 30 frames per second describes the recording, not a benchmark of interactive performance. The sound is synthesized from the listener positions on the same timeline. The recording has no voice-over, microphone input, music or third-party footage.

## Make a new print

Use the project dependencies from `npm ci`, a local installation of Google Chrome with WebGL 2 and an FFmpeg executable with libx264 and AAC support. The browser and encoder are production tools for this recording only. They are absent from the game and its archive.

1. Run `node scripts/showcase.mjs --proof` for small stills from the beginning, middle and end of each shot. Adjust the shot list in [the recorder](../scripts/showcase.mjs) if necessary.
2. Run `node scripts/showcase.mjs` to render the entire sequence. Set the `FFMPEG` environment variable to an executable path if the encoder is outside the shell's search path.
3. Review `output/cinema/Trestle.mp4`. The output is 1,320 frames at 1920 × 1080, H.264 with stereo AAC at 48 kHz. If only the sound has changed, `node scripts/showcase.mjs --remix` reuses `picture.mp4`. Keep the same shot list, camera motion, timing and renderer for a remix.
4. Decode the complete result with `ffmpeg -v error -i output/cinema/Trestle.mp4 -map 0:v -map 0:a -f null -`. Check the horn, changes of perspective and closing fade, then attach the reviewed MP4 to a private release.

## A ten second GIF

The README opens with a silent ten second cut of four shots. The red electric crosses the viaduct, the arches reflect in the river, and the train runs past the station. Then the diesel passes the Wintertal village and the title fades in. Run `node scripts/showcase.mjs --teaser` with Google Chrome and [gifski](https://gif.ski/) installed. Set the `GIFSKI` environment variable if gifski is outside the shell's search path. Add `--proof` for three stills per shot.

The recorder draws each frame at 1920 × 1080, halves it in the page and saves 157 PNG frames at 15 fps under `output/teaser/frames/`. It then writes two GIFs with quality 80 and lossy and motion quality 55. `Trestle-720.gif` is about 8 MB and becomes `docs/gallery/trestle.gif`. `Trestle-960.gif` is about 13 MB, below the 15 MB GIF limit on X, and is for sharing. Only the 720 px copy is committed.

The recording and intermediates stay out of source control and the public site. See [Light on the water](water.md) for a still and an isolated comparison of reflected scenery.
