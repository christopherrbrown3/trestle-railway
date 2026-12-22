import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { withRenderer } from './renderer.mjs'

// A quiet page with no 3D. Every connection to the real destination is tapped into
// an analyser that pulls a silent media stream, so the synthesizer is measured
// without speakers and without touching system volume.
const probePage = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><link rel="icon" href="data:,"><title>sound check</title></head>
<body>
<button id="wake" type="button">Wake</button>
<script type="module">
  const tap = { contexts: new Set(), analysers: new Map() }
  window.tap = tap
  const realConnect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target, ...args) {
    if (target instanceof AudioDestinationNode) {
      const context = this.context
      let analyser = tap.analysers.get(context)
      if (!analyser) {
        analyser = context.createAnalyser()
        analyser.fftSize = 4096
        analyser.connect(context.createMediaStreamDestination())
        tap.analysers.set(context, analyser)
      }
      tap.contexts.add(context)
      return realConnect.call(this, analyser, ...args)
    }
    return realConnect.call(this, target, ...args)
  }
  const { AudioDesk } = await import('/src/sound.ts')
  window.desk = new AudioDesk()
  document.querySelector('#wake').onclick = () => void window.desk.set(true)
  window.states = () => [...tap.contexts].map((context) => context.state)
  window.sample = async (ms) => {
    const analyser = [...tap.analysers.values()][0]
    if (!analyser) return { rms: 0, peak: 0, hz: 0, states: window.states() }
    const time = new Float32Array(analyser.fftSize)
    const band = new Float32Array(analyser.frequencyBinCount)
    let sum = 0
    let count = 0
    let peak = 0
    let hz = 0
    let loudest = -Infinity
    const until = performance.now() + ms
    while (performance.now() < until) {
      analyser.getFloatTimeDomainData(time)
      for (const value of time) {
        sum += value * value
        peak = Math.max(peak, Math.abs(value))
      }
      count += time.length
      // Bursts fade inside the window, so keep the loudest bin seen so far.
      analyser.getFloatFrequencyData(band)
      for (let i = 1; i < band.length; i += 1) {
        if (band[i] > loudest) {
          loudest = band[i]
          hz = (i * analyser.context.sampleRate) / analyser.fftSize
        }
      }
      await new Promise((done) => setTimeout(done, 40))
    }
    return { rms: Math.sqrt(sum / count), peak, hz, states: window.states() }
  }
  // Drive the desk like the railway does for ms: a frame every 16 ms with the travel
  // following the speed, as the wheels' does. Each frame also reads the loudness of the last
  // 1024 samples, about 21 ms, and the beats are counted as rises through the middle of
  // that envelope, at most one each 60 % of the expected beat period. The loudest bin is
  // looked for above floor hertz, so a horn reads over the engine's rumble.
  window.drive = (patch, ms, period = 0.1, floor = 0) =>
    new Promise((done) => {
      const analyser = [...tap.analysers.values()][0]
      const time = new Float32Array(analyser.fftSize)
      const band = new Float32Array(analyser.frequencyBinCount)
      const envelope = []
      let travel = patch.travel ?? 0
      let sum = 0
      let count = 0
      let hz = 0
      let loudest = -Infinity
      const start = performance.now()
      let last = start
      const tick = () => {
        const now = performance.now()
        travel += (patch.speed ?? 0) * ((now - last) / 1000)
        last = now
        window.desk.update({ ...window.frame, ...patch, travel })
        analyser.getFloatTimeDomainData(time)
        let tail = 0
        for (let i = time.length - 1024; i < time.length; i += 1) tail += time[i] * time[i]
        envelope.push([now, Math.sqrt(tail / 1024)])
        for (const value of time) sum += value * value
        count += time.length
        analyser.getFloatFrequencyData(band)
        const first = Math.max(1, Math.ceil((floor * analyser.fftSize) / analyser.context.sampleRate))
        for (let i = first; i < band.length; i += 1) {
          if (band[i] > loudest) {
            loudest = band[i]
            hz = (i * analyser.context.sampleRate) / analyser.fftSize
          }
        }
        if (now - start < ms) setTimeout(tick, 16)
        else {
          const levels = envelope.map(([, level]) => level).sort((a, b) => a - b)
          const middle = (levels[Math.floor(levels.length * 0.2)] + levels.at(-1)) / 2
          let beats = 0
          let since = -Infinity
          let below = true
          for (const [at, level] of envelope) {
            if (below && level > middle && at - since > period * 600) {
              beats += 1
              since = at
            }
            below = level < middle
          }
          done({ rms: Math.sqrt(sum / count), hz, beats, states: window.states() })
        }
      }
      tick()
    })
  window.ready = true
</script>
</body>
</html>`

const listening = (patch = {}) => ({
  speed: 0,
  travel: 0,
  throttle: 0,
  distance: 0,
  pan: 0,
  braking: false,
  inside: false,
  night: 0,
  underCover: 0,
  voice: 'electric',
  paused: false,
  ...patch,
})
/** One turn of the Northern's drivers, which beats four times. */
const TURN = 2 * Math.PI * 0.889

const results = {}

async function measure(page) {
  const seen = await page.evaluate(() => window.tap.contexts.size)
  assert.equal(seen, 0, 'the soundscape must wait for a wake')

  // The first real click is the first call to set, exactly as a listener would do it.
  // set flips enabled only once resume settles, and the component gains stay at zero
  // until a frame arrives, so wait for the wake and feed one before listening.
  await page.click('#wake')
  await page.waitForFunction(() => window.desk.enabled === true, null, { timeout: 15_000 })
  await page.evaluate((frame) => window.desk.update(frame), listening())
  await page.waitForTimeout(900)
  const awake = await page.evaluate(() => window.sample(700))
  assert.deepEqual(awake.states, ['running'], 'the click must resume the context')
  assert.ok(awake.rms > 0, 'the soundscape must sound once awake')

  const idle = await page.evaluate(async (frame) => {
    window.desk.update(frame)
    await new Promise((done) => setTimeout(done, 600))
    return window.sample(700)
  }, listening())
  assert.ok(idle.rms > 0, 'the engine must idle audibly')

  const running = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 700))
      return window.sample(700)
    },
    listening({ speed: 14 }),
  )
  assert.ok(running.rms > idle.rms * 1.2, 'speed must raise the soundscape')

  const cruise = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 600))
      return window.sample(500)
    },
    listening({ speed: 8 }),
  )
  const braked = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 600))
      return window.sample(500)
    },
    listening({ speed: 8, braking: true }),
  )
  assert.ok(braked.rms > cruise.rms * 1.08, 'brakes must add shoe hiss')

  // The same coasting frame from far away and from under cover. The cruise reading
  // above is the near and open reference at one speed.
  const far = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 700))
      return window.sample(600)
    },
    listening({ speed: 8, distance: 60 }),
  )
  assert.ok(far.rms < cruise.rms * 0.8, 'distance must soften the rail path')

  const covered = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 700))
      return window.sample(600)
    },
    listening({ speed: 8, underCover: 1 }),
  )
  assert.ok(covered.rms < cruise.rms * 0.8, 'under cover must quiet the direct rail')

  const electric = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 600))
      return window.sample(600)
    },
    listening({ speed: 8 }),
  )
  const diesel = await page.evaluate(
    async (frame) => {
      window.desk.update(frame)
      await new Promise((done) => setTimeout(done, 600))
      return window.sample(600)
    },
    listening({ speed: 8, voice: 'diesel' }),
  )
  assert.ok(electric.hz > diesel.hz * 1.5, 'electric traction must sit higher')
  assert.ok(diesel.rms > electric.rms * 1.05, 'diesel traction must sit louder')

  await page.evaluate((frame) => {
    window.frame = frame
  }, listening())
  const horn = await page.evaluate(async () => {
    window.desk.update({ ...window.frame, speed: 0, voice: 'electric' })
    await new Promise((done) => setTimeout(done, 400))
    const before = await window.sample(300)
    window.desk.horn('electric')
    await new Promise((done) => setTimeout(done, 350))
    const whistling = await window.sample(1000)
    await new Promise((done) => setTimeout(done, 500))
    window.desk.horn('diesel')
    await new Promise((done) => setTimeout(done, 350))
    const groaning = await window.sample(1000)
    return { before, whistling, groaning }
  })
  assert.ok(horn.whistling.rms > horn.before.rms * 1.2, 'the horn must rise above idle')
  assert.ok(horn.whistling.hz > 150, 'the electric horn must sit in its own band')
  assert.ok(horn.whistling.hz > horn.groaning.hz * 1.25, 'the horn timbre must follow the train')

  // The Northern: four beats a turn at 2 and 8 m/s, the roar at 20, drifting, and at rest.
  const drive = (patch, ms, period) =>
    page.evaluate(([patch, ms, period]) => window.drive(patch, ms, period), [patch, ms, period])
  const steam = { voice: 'steam' }
  await drive({ ...steam, speed: 0 }, 600)
  const walking = await drive({ ...steam, speed: 2, throttle: 1 }, 4200, TURN / 4 / 2)
  const expected = (speed, ms) => (4 * speed * (ms / 1000)) / TURN
  assert.ok(
    Math.abs(walking.beats - expected(2, 4200)) <= 1.5,
    `four beats a turn at 2 m/s: ${walking.beats} for ${expected(2, 4200).toFixed(1)}`,
  )
  const working = await drive({ ...steam, speed: 8, throttle: 1 }, 3000, TURN / 4 / 8)
  assert.ok(
    Math.abs(working.beats - expected(8, 3000)) <= 3,
    `four beats a turn at 8 m/s: ${working.beats} for ${expected(8, 3000).toFixed(1)}`,
  )
  const drifting = await drive({ ...steam, speed: 8, throttle: 0 }, 2000, TURN / 8)
  assert.ok(drifting.rms < working.rms * 0.8, 'a drifting engine is quieter than a working one')
  const roaring = await drive({ ...steam, speed: 20, throttle: 1 }, 2000)
  assert.ok(roaring.rms > drifting.rms, 'the roar at speed')
  await drive({ ...steam, speed: 0 }, 900)
  const resting = await drive({ ...steam, speed: 0 }, 3300, 0.3)
  assert.ok(resting.rms > 0, 'a stopped engine still pants and hisses')
  const whistle = await page.evaluate(async () => {
    window.desk.horn('steam')
    return window.drive({ voice: 'steam', speed: 0 }, 1100, 0.1, 150)
  })
  assert.ok(whistle.rms > resting.rms * 1.5, 'the whistle rises above the engine at rest')
  const near = (hz, tones) => tones.some((tone) => Math.abs(hz - tone) < 15)
  assert.ok(near(whistle.hz, [262, 311, 392]), `the whistle sounds its chimes: ${whistle.hz}`)
  await drive({ ...steam, speed: 0 }, 900)
  const steamBell = await page.evaluate(async () => {
    await window.desk.ring(true)
    return window.drive({ voice: 'steam', speed: 0 }, 1700, 0.85, 150)
  })
  await page.evaluate(() => window.desk.ring(false))
  assert.ok(near(steamBell.hz, [740, 1480]), `the steam bell rings at 740 Hz: ${steamBell.hz}`)

  // The wide-cab diesel: idle, then notch 8 after its ramps, its horn and its bell.
  const chime = { voice: 'chime' }
  await drive({ ...chime, speed: 0 }, 1500)
  const idling = await drive({ ...chime, speed: 0 }, 1200)
  await drive({ ...chime, speed: 0, throttle: 1 }, 1500)
  const notch8 = await drive({ ...chime, speed: 0, throttle: 1 }, 1200)
  assert.ok(notch8.rms > idling.rms * 1.1, 'notch 8 is louder than idle')
  // Back to idle, down its 1.2 s ramps, before the horn.
  await drive({ ...chime, speed: 0 }, 1800)
  const multi = await page.evaluate(async () => {
    window.desk.horn('chime')
    return window.drive({ voice: 'chime', speed: 0 }, 1000, 0.1, 200)
  })
  assert.ok(multi.rms > idling.rms * 1.3, 'the horn rises above the engine')
  // Louder than No. 241's horn, each read over the engine it sounds above.
  const over = (sound, under) => Math.sqrt(Math.max(0, sound.rms ** 2 - under.rms ** 2))
  assert.ok(
    over(multi, idling) > over(horn.groaning, horn.before) * 1.2,
    'the multi-chime horn is louder than No. 241',
  )
  assert.ok(
    near(multi.hz, [277, 330, 370, 440, 554, 660, 740, 880, 1108]),
    `the horn sounds its chord: ${multi.hz}`,
  )
  await drive({ ...chime, speed: 0 }, 1200)
  const dieselBell = await page.evaluate(async () => {
    await window.desk.ring(true)
    return window.drive({ voice: 'chime', speed: 0 }, 1800, 0.6, 150)
  })
  assert.ok(near(dieselBell.hz, [880, 1760]), `the diesel bell rings at 880 Hz: ${dieselBell.hz}`)
  assert.ok(Math.abs(dieselBell.beats - 3) <= 1, `a strike every 0.6 s: ${dieselBell.beats}`)
  const voices = {
    walking,
    working,
    drifting,
    roaring,
    resting,
    whistle,
    steamBell,
    idling,
    notch8,
    multi,
    dieselBell,
  }

  const quiet = await page.evaluate(async () => {
    const before = await window.sample(400)
    await window.desk.set(false)
    await new Promise((done) => setTimeout(done, 700))
    const after = await window.sample(300)
    return { before, after, bell: window.desk.bell, states: window.states() }
  })
  assert.ok(quiet.after.rms < quiet.before.rms * 0.1, 'mute must silence the soundscape')
  assert.equal(quiet.bell, false, 'mute must stop the bell')
  assert.deepEqual(quiet.states, ['suspended'], 'mute must suspend the context')

  // Probe ungated audio last on a fresh page with bounded waits, so a browser that
  // gates on gesture records a suspended context instead of hanging this run.
  await page.goto(new URL('/sound.html', page.url()).href)
  await page.waitForFunction(() => window.ready === true, null, { timeout: 30_000 })
  await page.evaluate(() => {
    void window.desk.set(true)
  })
  await page.waitForTimeout(1200)
  const ungated = await page.evaluate(() => window.sample(400))

  return {
    ungated,
    voices,
    awake,
    idle,
    running,
    cruise,
    braked,
    far,
    covered,
    electric,
    diesel,
    horn,
    quiet,
  }
}

for (const engine of ['webkit', 'chrome']) {
  // withRenderer runs the probe and closes everything, so capture the readings here.
  let measured
  await withRenderer(engine, { width: 640, height: 480 }, async (page) => {
    await page.route('**/sound.html', (route) =>
      route.fulfill({ contentType: 'text/html', body: probePage }),
    )
    // The renderer already opened a vite-served page, so its origin serves the module.
    await page.goto(new URL('/sound.html', page.url()).href)
    await page.waitForFunction(() => window.ready === true, null, { timeout: 30_000 })
    measured = await measure(page)
  })
  results[engine] = measured
}

mkdirSync('output', { recursive: true })
writeFileSync('output/sound-checks.json', `${JSON.stringify(results, null, 2)}\n`)
for (const [engine, seen] of Object.entries(results)) {
  const row = (name, value) => `${name} rms ${value.rms.toFixed(4)} hz ${value.hz.toFixed(1)}`
  console.log(engine)
  console.log('  awake  ', row('engine', seen.awake))
  console.log('  idle   ', row('engine', seen.idle))
  console.log('  running', row('speed', seen.running))
  console.log('  cruise ', row('speed 8', seen.cruise))
  console.log('  braked ', row('brake', seen.braked))
  console.log('  far    ', row('distance 60', seen.far))
  console.log('  covered', row('under cover', seen.covered))
  console.log('  electric', row('train', seen.electric))
  console.log('  diesel ', row('train', seen.diesel))
  console.log('  horn   ', row('electric', seen.horn.whistling), row('diesel', seen.horn.groaning))
  for (const [name, value] of Object.entries(seen.voices))
    console.log(`  ${name.padEnd(10)}`, row('voice', value), `beats ${value.beats}`)
  console.log('  muted  ', row('after', seen.quiet.after), seen.quiet.states.join(','))
  console.log('  ungated', seen.ungated.states.join(','), row('fresh page', seen.ungated))
}
console.log('sound checks passed on webkit and chrome')
