// An offline recording of the real renderer and synthesizer. No changes to the game bundle.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { withRenderer } from './renderer.mjs'

const preview = process.argv.includes('--proof')
const remix = process.argv.includes('--remix')
// A silent ten second cut for sharing: half-size PNG frames, then an animated GIF.
const teaser = process.argv.includes('--teaser')
const fps = teaser ? 15 : 30
const width = preview ? 768 : 1920
const height = (width * 9) / 16
const output = teaser ? 'output/teaser' : 'output/cinema'
const ffmpeg = process.env.FFMPEG || 'ffmpeg'
const gifski = process.env.GIFSKI || 'gifski'
await rm(`${output}/frames`, { recursive: true, force: true })
await mkdir(teaser ? `${output}/frames` : output, { recursive: true })
const film = [
  // route, camera, distance from start, speed in m/s, time of day, duration in seconds,
  // and optionally seconds to run before the shot starts
  ['summer', 'follow', -7, 6, 0.15, 4.5],
  ['summer', 'water', 0, 9, 0.22, 3.5],
  ['summer', 'trackside', 67, 10, 0.68, 4.5],
  ['summer', 'cab', 888, 12, 0.83, 5],
  ['summer', 'follow', 486, 7.5, 0.66, 4],
  ['winter', 'follow', -8, 5, 1.15, 4],
  ['winter', 'trackside', 1, 8, 1.58, 5],
  ['winter', 'cab', -65, 10, 1.34, 4],
  ['winter', 'follow', 797, 7, 0.73, 4],
  ['winter', 'follow', -5, 4.5, 1.76, 5.5],
]
const cut = [
  ['summer', 'follow', -7, 6, 0.15, 2.6],
  ['summer', 'water', 0, 9, 0.22, 2],
  ['summer', 'trackside', 67, 10, 0.68, 2.5, 2],
  ['winter', 'follow', -8, 5, 1.15, 3.3],
]
const sources = teaser ? cut : film
// When the closing title starts to fade in over the last shot, and for how long.
const titleIn = teaser ? [1.8, 0.7] : [1.35, 1.15]
const duration = sources.reduce((sum, shot) => sum + shot[5], 0)
const expected = sources.reduce((sum, shot) => sum + Math.round(shot[5] * fps), 0)
function run(command, options) {
  const job = spawn(command, options, { stdio: 'inherit' })
  return once(job, 'close').then(([code]) => {
    if (code) throw Error(`${command} failed with status ${code}`)
  })
}
function encode(options) {
  const job = spawn(ffmpeg, ['-y', '-loglevel', 'error', ...options], {
    stdio: ['pipe', 'ignore', 'inherit'],
  })
  const done = once(job, 'close').then(([code]) => {
    if (code) throw Error(`ffmpeg failed with status ${code}`)
  })
  return { job, done }
}

await withRenderer('chrome', { width, height }, async (page, version) => {
  console.log('Chrome', version, width, height, duration)
  const stream =
    preview || remix || teaser
      ? null
      : encode([
          '-framerate',
          String(fps),
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-i',
          'pipe:0',
          '-vf',
          `scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,fade=t=in:d=0.36,fade=t=out:st=${duration - 0.7}:d=0.7`,
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-c:v',
          'libx264',
          '-threads',
          '3',
          '-crf',
          '16',
          '-preset',
          'fast',
          '-an',
          `${output}/picture.mp4`,
        ])
  page.on('console', (msg) => console.log(msg.text().slice(0, 250)))
  let frames = 0
  await page.exposeFunction('writeShot', async (encoded, index, proof) => {
    const bytes = Buffer.from(encoded.split(',')[1], 'base64')
    const type = teaser ? 'png' : 'jpg'
    if (proof !== null)
      await writeFile(`${output}/shot-${String(index).padStart(2, '0')}-${proof}.${type}`, bytes)
    if (teaser && !preview)
      await writeFile(`${output}/frames/${String(frames).padStart(4, '0')}.png`, bytes)
    if (stream && !stream.job.stdin.write(bytes)) await once(stream.job.stdin, 'drain')
    frames++
  })
  await page.exposeFunction('writeSound', async (data) =>
    writeFile(`${output}/track.f32`, Buffer.from(data, 'base64')),
  )
  try {
    await page.evaluate(
      async ({ sources, fps, preview, remix, teaser, titleIn }) => {
        const { Film } = await import('/src/view/camera-film.ts')
        const { loadMaps } = await import('/src/view/materials.ts')
        const { initializeLayout, Railway } = await import('/src/view/railway.ts')
        const { lichtensee } = await import('/src/world/lichtensee.ts')
        const { wintertal } = await import('/src/world/wintertal.ts')
        const { RailGraph, stepTrains } = await import('/src/rail/index.ts')
        const { AudioDesk } = await import('/src/sound.ts')
        const { v } = await import('/src/view/parts.ts')
        const [{ default: display }, { default: sans }] = await Promise.all([
          import(
            '/node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2?url'
          ),
          import(
            '/node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url'
          ),
        ])
        const logo = new Image()
        logo.src = '/trestle.svg'
        await logo.decode()
        for (const [family, file] of [
          ['Oswald', display],
          ['Manrope', sans],
        ]) {
          const face = new FontFace(family, `url(${file})`, {
            weight: family === 'Oswald' ? '200 700' : '200 800',
          })
          document.fonts.add(await face.load())
        }
        const canvas = document.querySelector('canvas')
        const card = document.createElement('canvas')
        card.width = innerWidth
        card.height = innerHeight
        const title = card.getContext('2d')
        title.scale(card.width / 1920, card.height / 1080)
        function endCard(seconds) {
          title.drawImage(canvas, 0, 0, 1920, 1080)
          title.save()
          title.globalAlpha = Math.min(1, Math.max(0, (seconds - titleIn[0]) / titleIn[1]))
          title.fillStyle = 'rgba(4,19,16,0.67)'
          title.fillRect(0, 0, 1920, 1080)
          title.shadowColor = 'rgba(0,0,0,.22)'
          title.shadowBlur = 6
          title.font = '600 156px Oswald'
          const x = 960 - (title.measureText('Trestle').width + 202) / 2
          title.drawImage(logo, x, 430, 169, 133)
          title.fillStyle = '#f8f5e9'
          title.fillText('Trestle', x + 202, 550)
          title.textAlign = 'center'
          title.font = '550 42px Manrope'
          title.fillStyle = '#f6d391'
          title.fillText('trestle.christopherbrown.ai', 960, 649)
          title.restore()
          return card
        }
        // The teaser draws at full size and keeps a smoothed half-size copy of each frame.
        const small = document.createElement('canvas')
        small.width = card.width / 2
        small.height = card.height / 2
        const pen = small.getContext('2d')
        pen.imageSmoothingQuality = 'high'
        const shrink = (image) => {
          if (!teaser || preview) return image
          pen.drawImage(image, 0, 0, small.width, small.height)
          return small
        }
        const game = new Railway(new Film(canvas), await loadMaps(() => {}))
        game.setQuality('studio')
        // Recompute the same transforms and listener poses without rewriting
        // the picture when only the soundtrack or mux has changed.
        if (remix) game.film.draw = () => {}
        const sound = []
        let mix
        game.audio.enabled = true
        game.audio.update = (frame) => {
          mix = frame
        }
        for (const [
          index,
          [route, view, start, speed, hour, seconds, lead = 0],
        ] of sources.entries()) {
          console.log('Shot', index, route, view, start)
          const winter = route === 'winter'
          const board = initializeLayout(winter ? wintertal() : lichtensee())
          const train = board.trains[0]
          train.cursor = new RailGraph(board.network).offset(train.cursor, start)
          train.speed = speed
          train.throttle = speed / (winter ? 16 : 21)
          game.time = hour
          await game.replace(board, true)
          const rig = game.rig
          rig.set(view === 'water' ? 'overview' : view, game.field, true)
          if (view === 'water') rig.turn((0.058 - 3.069) / 0.006, (0.0101 - 1.02) / 0.005)
          for (let i = 0; i < Math.round(lead * fps); i++) game.draw(1 / fps)
          const total = Math.round(seconds * fps)
          for (let i = 0; i < total; i++) {
            const proof = [0, Math.round(total / 2), total - 1].indexOf(i)
            if (preview && proof === -1) {
              stepTrains(game.graph, game.layout.trains, 1 / fps)
              continue
            }
            if (view === 'water') rig.center(v(9, 2.8, 74), 79)
            game.draw(1 / fps)
            sound.push({ ...mix, horn: (index === 0 && i === 36) || (index === 6 && i === 40) })
            if (remix) continue
            const source = shrink(index === sources.length - 1 ? endCard(i / fps) : canvas)
            await window.writeShot(
              teaser ? source.toDataURL('image/png') : source.toDataURL('image/jpeg', 0.965),
              index,
              proof === -1 ? null : proof,
            )
          }
        }
        game.dispose()
        if (preview || teaser) return
        // Run the same sound graph on the saved listener positions. Suspension at
        // each frame ties audio time to the simulation even when capture is slow.
        const rate = 48000
        const context = new OfflineAudioContext(2, Math.round((rate * sound.length) / fps), rate)
        const original = window.AudioContext
        window.AudioContext = new Proxy(original, { construct: () => context })
        try {
          const desk = new AudioDesk()
          const steps = sound.map((frame, i) =>
            context.suspend(i / fps).then(async () => {
              if (i === 0) await desk.set(true)
              desk.update(frame)
              if (frame.horn) await desk.horn(frame.diesel)
              if (i !== 0) await context.resume()
            }),
          )
          const [buffer] = await Promise.all([context.startRendering(), ...steps])
          const samples = new Float32Array(buffer.length * 2)
          for (let channel = 0; channel < 2; channel++) {
            const track = buffer.getChannelData(channel)
            for (let i = 0; i < track.length; i++) samples[i * 2 + channel] = track[i]
          }
          const reader = new FileReader()
          const data = new Promise((resolve) => {
            reader.onload = () => resolve(reader.result)
          })
          reader.readAsDataURL(new Blob([samples]))
          await window.writeSound((await data).split(',')[1])
        } finally {
          window.AudioContext = original
        }
      },
      { sources, fps, preview, remix, teaser, titleIn },
    )
  } catch (error) {
    if (stream) {
      stream.job.stdin.end()
      await stream.done.catch(() => {})
    }
    throw error
  }
  if (stream) {
    stream.job.stdin.end()
    await stream.done
  }
  console.log('Frames', frames)
  if (preview) return
  if (!remix && frames !== expected) throw Error('Incomplete capture')
  if (teaser) {
    // 720 px stays under 8 MB for the README and 960 px under the 15 MB GIF limit on X.
    const shots = (await readdir(`${output}/frames`)).sort().map((f) => `${output}/frames/${f}`)
    for (const size of ['720', '960'])
      await run(gifski, [
        ...['--fps', String(fps), '--width', size, '--quality', '80'],
        ...['--lossy-quality', '55', '--motion-quality', '55', '-o', `${output}/Trestle-${size}.gif`],
        ...shots,
      ])
    return
  }
  const mux = encode([
    '-i',
    `${output}/picture.mp4`,
    '-f',
    'f32le',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-i',
    `${output}/track.f32`,
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-af',
    `afade=t=in:d=0.3,afade=t=out:st=${duration - 0.85}:d=0.85`,
    '-movflags',
    '+faststart',
    `${output}/Trestle.mp4`,
  ])
  mux.job.stdin.end()
  await mux.done
})
