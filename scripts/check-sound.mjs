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
  window.ready = true
</script>
</body>
</html>`

const listening = (patch = {}) => ({
  speed: 0,
  distance: 0,
  pan: 0,
  braking: false,
  inside: false,
  night: 0,
  underCover: 0,
  diesel: false,
  paused: false,
  ...patch,
})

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
    listening({ speed: 8, diesel: true }),
  )
  assert.ok(electric.hz > diesel.hz * 1.5, 'electric traction must sit higher')
  assert.ok(diesel.rms > electric.rms * 1.05, 'diesel traction must sit louder')

  const horn = await page.evaluate(async () => {
    window.desk.update({
      speed: 0,
      distance: 0,
      pan: 0,
      braking: false,
      inside: false,
      night: 0,
      underCover: 0,
      diesel: false,
      paused: false,
    })
    await new Promise((done) => setTimeout(done, 400))
    const before = await window.sample(300)
    window.desk.horn(false)
    await new Promise((done) => setTimeout(done, 350))
    const whistling = await window.sample(1000)
    await new Promise((done) => setTimeout(done, 500))
    window.desk.horn(true)
    await new Promise((done) => setTimeout(done, 350))
    const groaning = await window.sample(1000)
    return { before, whistling, groaning }
  })
  assert.ok(horn.whistling.rms > horn.before.rms * 1.2, 'the horn must rise above idle')
  assert.ok(horn.whistling.hz > 150, 'the electric horn must sit in its own band')
  assert.ok(horn.whistling.hz > horn.groaning.hz * 1.25, 'the horn timbre must follow the train')

  const quiet = await page.evaluate(async () => {
    const before = await window.sample(400)
    await window.desk.set(false)
    await new Promise((done) => setTimeout(done, 700))
    const after = await window.sample(300)
    return { before, after, states: window.states() }
  })
  assert.ok(quiet.after.rms < quiet.before.rms * 0.1, 'mute must silence the soundscape')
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
  console.log('  muted  ', row('after', seen.quiet.after), seen.quiet.states.join(','))
  console.log('  ungated', seen.ungated.states.join(','), row('fresh page', seen.ungated))
}
console.log('sound checks passed on webkit and chrome')
