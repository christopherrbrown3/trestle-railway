import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Just enough of Web Audio to run the soundstage in Node. Each parameter remembers where
 * it was last sent and every event that sent it there, and each node whether it is still
 * connected, where it connects, and when its source starts and ends.
 */
type Event = { kind: string; value: number; time: number; tau?: number }
class Param {
  target: number
  events: Event[] = []
  constructor(value = 0) {
    this.target = value
  }
  set value(value: number) {
    this.target = value
  }
  get value() {
    return this.target
  }
  private log(kind: string, value: number, time: number, tau?: number) {
    this.target = value
    this.events.push({ kind, value, time, tau })
  }
  setValueAtTime(value: number, time: number) {
    this.log('set', value, time)
  }
  setTargetAtTime(value: number, time: number, tau: number) {
    this.log('target', value, time, tau)
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.log('linear', value, time)
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.log('exponential', value, time)
  }
  cancelScheduledValues() {}
}
type Buffer = { length: number; duration: number; data: Float32Array }
class Node {
  readonly context: FakeContext
  readonly made: number
  connected = true
  outputs: (Node | Param)[] = []
  /** Every output it was ever given, kept after it disconnects. */
  into: (Node | Param)[] = []
  onended: (() => void) | null = null
  gain = new Param(1)
  pan = new Param()
  frequency = new Param(350)
  detune = new Param()
  Q = new Param()
  delayTime = new Param()
  threshold = new Param()
  knee = new Param()
  ratio = new Param()
  type = ''
  kind: string
  buffer: Buffer | null = null
  wave: unknown = null
  loop = false
  started?: number
  ends = Number.POSITIVE_INFINITY
  constructor(context: FakeContext, kind = 'node') {
    this.context = context
    this.kind = kind
    this.made = context.currentTime
    context.nodes.push(this)
  }
  connect(out: Node | Param) {
    this.connected = true
    this.outputs.push(out)
    this.into.push(out)
    return out
  }
  disconnect() {
    this.connected = false
    this.outputs = []
  }
  start(when = 0, _offset = 0, duration?: number) {
    this.started = when
    if (duration !== undefined) this.ends = when + duration
    else if (this.buffer && !this.loop) this.ends = when + this.buffer.duration
  }
  stop(when = 0) {
    this.ends = when
  }
  setPeriodicWave(wave: unknown) {
    this.wave = wave
    this.type = 'custom'
  }
}
class FakeContext {
  nodes: Node[] = []
  currentTime = 0
  sampleRate = 8000
  destination = new Node(this)
  resume = async () => {}
  suspend = async () => {}
  createGain = () => new Node(this, 'gain')
  createStereoPanner = () => new Node(this, 'panner')
  createDelay = () => new Node(this, 'delay')
  createBiquadFilter = () => new Node(this, 'filter')
  createDynamicsCompressor = () => new Node(this, 'compressor')
  createOscillator = () => new Node(this, 'oscillator')
  createBufferSource = () => new Node(this, 'source')
  createPeriodicWave = (real: Float32Array, imag: Float32Array) => ({ real, imag })
  createBuffer = (_channels: number, length: number, rate: number) => {
    const data = new Float32Array(length)
    return { length, duration: length / rate, data, getChannelData: () => data }
  }
  /** Every source that has ended by now tells its listener, as a browser would. */
  finish() {
    for (const node of this.nodes)
      if (node.onended && node.ends <= this.currentTime) {
        const done = node.onended
        node.onended = null
        done()
      }
  }
}
/** Whether a node still reaches the speakers. */
function audible(node: Node | Param, seen = new Set<Node | Param>()): boolean {
  if (!(node instanceof Node)) return true
  if (node === node.context.destination) return true
  if (seen.has(node)) return false
  seen.add(node)
  return node.outputs.some((out) => audible(out, seen))
}
let context: FakeContext | undefined
let rate = 8000
/** Timers the code under test has set, run by hand. An id is its place in the list plus one. */
const timers: (() => void)[] = []
Object.assign(globalThis, {
  AudioContext: class {
    constructor() {
      context = new FakeContext()
      context.sampleRate = rate
      // biome-ignore lint/correctness/noConstructorReturn: the stand-in replaces the browser's context
      return context
    }
  },
  window: {
    setTimeout: (run: () => void) => timers.push(run),
    clearTimeout: (id: number) => {
      if (id) timers[id - 1] = () => {}
    },
  },
})
const { AudioDesk, BELL_PARTIALS, BELLS, CHIMES, LEAD, VOICE_NODES, WHISTLE, hornName, voiceOf } =
  await import('../src/sound.ts')
const { beatPhase, DRIVER_RADIUS } = await import('../src/stock/beat.ts')
type Listening = Parameters<InstanceType<typeof AudioDesk>['update']>[0]

const running: Listening = {
  speed: 14,
  travel: 0,
  throttle: 0.8,
  distance: 6,
  pan: 0.7,
  braking: false,
  inside: false,
  night: 0,
  underCover: 1,
  voice: 'diesel',
  paused: false,
}
const frame = (patch: Partial<Listening> = {}): Listening => ({
  ...running,
  underCover: 0,
  pan: 0,
  ...patch,
})
/** Where every parameter of the soundstage's standing nodes is heading. */
const settings = (ac: FakeContext, count: number) =>
  ac.nodes.slice(0, count).map((n) => [n.gain.target, n.pan.target, n.frequency.target])

async function awake() {
  const audio = new AudioDesk()
  await audio.set(true)
  return { audio, ac: context as FakeContext }
}
/**
 * Drive a train for `seconds` with `update` every `step` of audio time, its travel following
 * its speed as the wheels' does. Ended sources report as they would in a browser, and the
 * most nodes the voice held at once comes back.
 */
async function drive(
  audio: InstanceType<typeof AudioDesk>,
  ac: FakeContext,
  patch: Partial<Listening>,
  seconds: number,
  step = 0.03,
  each?: (t: number) => Promise<void> | undefined,
) {
  let travel = patch.travel ?? 0
  let most = 0
  const end = ac.currentTime + seconds
  while (ac.currentTime < end - 1e-9) {
    ac.currentTime += step
    travel += (patch.speed ?? 0) * step
    await each?.(ac.currentTime)
    audio.update(frame({ ...patch, travel }))
    ac.finish()
    most = Math.max(most, audio.voiceNodes)
  }
  return { travel, most }
}
/** One turn of the Northern's drivers. */
const TURN = 2 * Math.PI * DRIVER_RADIUS
/** Every exhaust beat heard: a chuff's thump, or a pulse of the roar at speed. */
function beats(ac: FakeContext, since = 0) {
  const times = new Set<number>()
  for (const node of ac.nodes) {
    if (node.made < since) continue
    if (node.kind === 'oscillator' && node.frequency.target === 58 && node.started !== undefined)
      times.add(Math.round(node.started * 1e6) / 1e6)
  }
  for (const node of ac.nodes)
    for (const e of node.gain.events)
      if (e.kind === 'target' && e.value === 1 && e.tau === 0.005 && e.time >= since)
        times.add(Math.round(e.time * 1e6) / 1e6)
  return [...times].sort((a, b) => a - b)
}

test('the shared beat phase gives four beats for each turn of the drivers', () => {
  assert.equal(DRIVER_RADIUS, 0.889)
  assert.ok(Math.abs(beatPhase(TURN) - 4) < 1e-12)
  assert.ok(Math.abs(beatPhase(-TURN / 2) + 2) < 1e-12)
})

for (const speed of [2, 8, 20]) {
  test(`a working Northern at ${speed} m/s beats four times a turn, on the beat`, async () => {
    const { audio, ac } = await awake()
    const turns = 6
    const start = ac.currentTime
    await drive(audio, ac, { voice: 'steam', speed, throttle: 0.7 }, (turns * TURN) / speed)
    const heard = beats(ac, start)
    // Every beat lies on a quarter turn, and the 120 ms lead never lets one slip.
    assert.ok(Math.abs(heard.length - turns * 4) <= 1, `${heard.length} beats in ${turns} turns`)
    for (const [i, time] of heard.entries()) {
      const due = start + ((i + 1) * TURN) / 4 / speed
      assert.ok(Math.abs(time - due) < 1e-6, `beat ${i} at ${time}, due ${due}`)
    }
    // Each was scheduled ahead on the audio clock, never more than the lead plus a step.
    for (const node of ac.nodes)
      if (node.kind === 'oscillator' && node.frequency.target === 58 && node.started !== undefined) {
        assert.ok(node.started >= node.made - 1e-9)
        assert.ok(node.started - node.made <= LEAD + 0.03 + 1e-9)
      }
    // Below seven beats a second each beat is a chuff; above ten it is the roar's pulse.
    const chuffs = ac.nodes.filter((n) => n.kind === 'oscillator' && n.frequency.target === 58)
    if (beatPhase(speed) < 7) assert.equal(chuffs.length, heard.length)
    if (beatPhase(speed) > 10) assert.equal(chuffs.length, 0)
  })
}

test('chuffs follow the speed and throttle, and alternate beats differ by 8 %', async () => {
  const { audio, ac } = await awake()
  await drive(audio, ac, { voice: 'steam', speed: 2, throttle: 0.5 }, 6)
  // Each chuff is noise band-passed at 240 Hz plus 9 Hz for each m/s, Q 1.1.
  const bands = ac.nodes.filter((n) => n.kind === 'filter' && n.frequency.target === 240 + 18)
  assert.ok(bands.length >= 8)
  assert.ok(bands.every((b) => b.Q.target === 1.1 && b.type === 'bandpass'))
  const peaks = bands.map((b) => (b.into[0] as Node).gain.events[1])
  // Attack 6 ms, then decay; at walking pace close to 140 ms.
  const env = (bands[0].into[0] as Node).gain.events
  assert.ok(Math.abs(env[1].time - env[0].time - 0.006) < 1e-9)
  assert.ok(env[2].time - env[1].time > 0.12)
  const ratios = peaks.slice(1).map((p, i) => p.value / peaks[i].value)
  for (const r of ratios)
    assert.ok(Math.abs(r - 1.08 / 0.92) < 1e-9 || Math.abs(r - 0.92 / 1.08) < 1e-9)
  // A wider throttle lifts the beats.
  const before = Math.max(...peaks.map((p) => p.value))
  const since = ac.currentTime
  await drive(audio, ac, { voice: 'steam', speed: 2, throttle: 1, travel: 12 }, 3)
  const louder = ac.nodes
    .filter((n) => n.made > since && n.kind === 'filter' && n.frequency.target === 258)
    .map((b) => (b.into[0] as Node).gain.events[1].value)
  assert.ok(Math.max(...louder) > before * 1.2)
  // At speed the decay shrinks towards 45 ms.
  const fast = ac.currentTime
  await drive(audio, ac, { voice: 'steam', speed: 8, throttle: 1, travel: 20 }, 2)
  const quick = ac.nodes.find(
    (n) => n.made > fast && n.kind === 'filter' && n.frequency.target === 312,
  )
  assert.ok(quick)
  const ramp = (quick.into[0] as Node).gain.events
  assert.ok(ramp[2].time - ramp[1].time < 0.1)
})

test('a drifting Northern has no beats, only a rod knock each turn and the drift hiss', async () => {
  const { audio, ac } = await awake()
  const turns = 5
  const start = ac.currentTime
  await drive(audio, ac, { voice: 'steam', speed: 8, throttle: 0 }, (turns * TURN) / 8)
  assert.deepEqual(beats(ac, start), [])
  const knocks = ac.nodes.filter((n) => n.kind === 'filter' && n.frequency.target === 720)
  assert.ok(Math.abs(knocks.length - turns) <= 1, `${knocks.length} knocks in ${turns} turns`)
  // The hiss band moves up to the drifting valves and opens.
  const hiss = ac.nodes.find((n) => n.kind === 'filter' && n.frequency.target === 2600)
  assert.ok(hiss)
  assert.ok((hiss.into[0] as Node).gain.target > 0.02)
})

test('a stopped Northern pants twice every 1.6 s over its blower and dynamo', async () => {
  const { audio, ac } = await awake()
  await drive(audio, ac, { voice: 'steam', speed: 0, throttle: 0 }, 6)
  const strokes = ac.nodes
    .filter((n) => n.kind === 'filter' && n.type === 'lowpass' && n.frequency.target === 420)
    .map((f) => (f.into[0] as Node).gain.events[0].time)
  assert.ok(strokes.length >= 6)
  for (let i = 0; i + 1 < strokes.length; i += 2) {
    assert.ok(Math.abs(strokes[i + 1] - strokes[i] - 0.34) < 1e-9)
    if (i + 2 < strokes.length) assert.ok(Math.abs(strokes[i + 2] - strokes[i] - 1.6) < 1e-9)
  }
  assert.deepEqual(beats(ac), [])
  const blower = ac.nodes.find((n) => n.kind === 'filter' && n.frequency.target === 1500)
  assert.ok(blower && (blower.into[0] as Node).gain.target > 0.02)
  const dynamo = ac.nodes.find((n) => n.kind === 'oscillator' && n.frequency.target === 1150)
  assert.ok(dynamo && (dynamo.into[0] as Node).gain.target > 0)
  // On the move the dynamo is lost under the engine.
  await drive(audio, ac, { voice: 'steam', speed: 6, throttle: 0.5 }, 1)
  assert.equal((dynamo.into[0] as Node).gain.target, 0)
})

test('after a stall the air pump starts afresh instead of playing every stroke it missed', async () => {
  const { audio, ac } = await awake()
  await drive(audio, ac, { voice: 'steam', speed: 0, throttle: 0 }, 2)
  const pants = () =>
    ac.nodes.filter((n) => n.kind === 'filter' && n.type === 'lowpass' && n.frequency.target === 420)
  const before = pants().length
  // The main thread stalls for 6 s, then one frame arrives.
  ac.currentTime += 6
  audio.update(frame({ voice: 'steam', speed: 0, throttle: 0 }))
  const late = pants()
    .slice(before)
    .map((f) => (f.into[0] as Node).gain.events[0].time)
  assert.ok(late.length <= 2, `${late.length} strokes at once`)
  for (const time of late) assert.ok(time >= ac.currentTime, 'no stroke lands in the past')
})

test('the whistle is three scooped chimes through the tunnel echo path', async () => {
  const { audio, ac } = await awake()
  const cutoff = ac.nodes.find((n) => n.kind === 'filter' && n.frequency.target === 5300)
  audio.update(frame({ voice: 'steam', speed: 0 }))
  const since = ac.nodes.length
  ac.currentTime += 1
  await audio.horn('steam')
  const made = ac.nodes.slice(since)
  const chimes = made.filter((n) => n.kind === 'oscillator')
  assert.deepEqual(
    chimes.map((o) => o.frequency.target),
    WHISTLE,
  )
  assert.deepEqual(WHISTLE, [262, 311, 392])
  for (const o of chimes) {
    const [scoop, rise] = o.frequency.events
    const hz = o.frequency.target
    assert.equal(o.type, 'sawtooth')
    assert.ok(Math.abs(scoop.value - hz * 2 ** (-40 / 1200)) < 1e-9)
    assert.ok(Math.abs(rise.time - scoop.time - 0.09) < 1e-9)
    const band = o.into[0] as Node
    assert.equal(band.type, 'bandpass')
    assert.equal(band.frequency.target, hz)
    assert.equal(band.Q.target, 6)
  }
  const [cut, env] = made
  assert.equal(cut.into[0], cutoff, 'the whistle joins the path that feeds the tunnel echo')
  assert.equal(env.into[0], cut)
  const fade = env.gain.events.at(-1) as Event
  assert.ok(Math.abs(fade.time - ac.currentTime - 1.4) < 1e-9)
  assert.ok(
    made.some((n) => n.kind === 'source'),
    'breath noise',
  )
  // A second press fades the first through its cut and leaves its envelope as it was, so
  // no engine can jump the old blast back to an earlier envelope value.
  const shape = env.gain.events.length
  ac.currentTime += 0.6
  await audio.horn('steam')
  assert.equal(env.gain.events.length, shape)
  assert.deepEqual(
    cut.gain.events.map((e) => [e.kind, e.value, e.time]),
    [
      ['set', 1, ac.currentTime],
      ['target', 0, ac.currentTime],
    ],
  )
  assert.equal(hornName('steam'), 'Whistle')
  assert.equal(hornName('chime'), 'Horn')
})

test('the multi-chime horn is five detuned, scooped and spread chimes', async () => {
  const { audio, ac } = await awake()
  audio.update(frame({ voice: 'chime', speed: 0 }))
  const since = ac.nodes.length
  ac.currentTime += 1
  const t = ac.currentTime
  await audio.horn('chime')
  const made = ac.nodes.slice(since)
  const chimes = made.filter((n) => n.kind === 'oscillator')
  assert.deepEqual(
    chimes.map((o) => o.frequency.target),
    CHIMES,
  )
  assert.deepEqual(CHIMES, [277, 330, 370, 440, 554])
  const onsets = chimes.map((o) => (o.started as number) - t)
  assert.equal(Math.min(...onsets), 0)
  assert.ok(Math.abs(Math.max(...onsets) - 0.025) < 1e-9)
  for (const o of chimes) {
    assert.ok(Math.abs(o.detune.target) <= 3)
    const [scoop, rise] = o.frequency.events
    assert.ok(Math.abs(scoop.value - o.frequency.target * 2 ** (-60 / 1200)) < 1e-9)
    assert.ok(Math.abs(rise.time - scoop.time - 0.07) < 1e-9)
  }
  assert.ok(new Set(chimes.map((o) => o.detune.target)).size > 2)
  // Wider: the chimes split across two sides.
  const sides = made.filter((n) => n.kind === 'panner').map((p) => p.pan.target)
  assert.deepEqual(sides, [-0.35, 0.35])
  const peak = Math.max(...made[1].gain.events.map((e) => e.value))
  const fade = made[1].gain.events.at(-1) as Event
  assert.ok(Math.abs(fade.time - t - 1.3) < 1e-9)
  ac.currentTime += 2
  const old = ac.nodes.length
  await audio.horn('diesel')
  const swiss = ac.nodes.slice(old).filter((n) => n.kind === 'oscillator')
  assert.deepEqual(
    swiss.map((o) => o.frequency.events[1].value),
    [221, 277, 332],
    'No. 241 keeps its horn',
  )
  // Louder is measured in the browser, where the formants and the lowpass both apply.
  assert.ok(peak > 0.05)
})

test('the prime mover climbs eight notches in 1.2 s ramps, with its turbo', async () => {
  const { audio, ac } = await awake()
  audio.update(frame({ voice: 'chime', speed: 0, throttle: 0 }))
  const rumble = ac.nodes.find((n) => n.kind === 'oscillator' && n.type === 'custom')
  assert.ok(rumble)
  const wave = rumble.wave as { imag: Float32Array }
  assert.deepEqual(
    [...wave.imag].map((v) => v > 0),
    [false, true, true, true, true],
    'harmonics at 2, 3 and 4 times',
  )
  assert.equal(rumble.frequency.target, 24)
  const turbo = ac.nodes.find((n) => n.kind === 'oscillator' && n.frequency.target === 1800)
  assert.ok(turbo)
  ac.currentTime += 1
  const t = ac.currentTime
  audio.update(frame({ voice: 'chime', speed: 2, throttle: 1 }))
  let [from, to] = rumble.frequency.events.slice(-2)
  assert.deepEqual([from.value, to.value], [24, 52])
  assert.ok(Math.abs(to.time - t - 1.2) < 1e-9)
  assert.equal(turbo.frequency.target, 6200)
  // Halfway up, the controller comes back to notch 2: it leaves from where it had reached.
  ac.currentTime = t + 0.6
  audio.update(frame({ voice: 'chime', speed: 2, throttle: 0.25 }))
  ;[from, to] = rumble.frequency.events.slice(-2)
  assert.ok(Math.abs(from.value - 38) < 1e-9)
  assert.equal(to.value, 24 + (28 * 2) / 8)
  // Within a notch nothing moves.
  const count = rumble.frequency.events.length
  ac.currentTime += 0.1
  audio.update(frame({ voice: 'chime', speed: 2, throttle: 0.27 }))
  assert.equal(rumble.frequency.events.length, count)
})

for (const [voice, hz, period] of [
  ['steam', 740, 0.85],
  ['chime', 880, 0.6],
] as const) {
  test(`the ${voice} bell strikes every ${period} s at ${hz} Hz while it rings`, async () => {
    rate = 48000
    const { audio, ac } = await awake()
    rate = 8000
    audio.update(frame({ voice, speed: 0 }))
    assert.deepEqual(BELLS[voice], { hz, period })
    await audio.ring()
    assert.equal(audio.bell, true)
    await drive(audio, ac, { voice, speed: 0 }, 5)
    const strikes = ac.nodes.filter((n) => n.kind === 'source' && n.buffer?.duration === 1.7)
    assert.ok(strikes.length >= 6)
    for (let i = 1; i < strikes.length; i++)
      assert.ok(
        Math.abs((strikes[i].started as number) - (strikes[i - 1].started as number) - period) < 1e-9,
      )
    // Struck bronze: the partials ring and the space between them stays quiet.
    const x = (strikes[0].buffer as Buffer).data
    const level = (f: number) => {
      let re = 0
      let im = 0
      const n = Math.round(0.15 * 48000)
      for (let i = 0; i < n; i++) {
        re += x[i] * Math.cos((2 * Math.PI * f * i) / 48000)
        im += x[i] * Math.sin((2 * Math.PI * f * i) / 48000)
      }
      return Math.hypot(re, im) / n
    }
    for (const [ratio] of BELL_PARTIALS) {
      const partial = level(hz * ratio)
      assert.ok(partial > level(hz * (ratio + 0.31)) * 8, `partial ${ratio}`)
    }
    assert.deepEqual(
      BELL_PARTIALS.map(([ratio]) => ratio),
      [1, 2, 2.76, 5.4, 8.93],
    )
    assert.deepEqual(
      [BELL_PARTIALS[0][1], (BELL_PARTIALS.at(-1) as readonly number[])[1]],
      [1.6, 0.3],
    )
    // Released, it strikes no more.
    await audio.ring(false)
    const rung = strikes.length
    await drive(audio, ac, { voice, speed: 0 }, 2)
    assert.equal(
      ac.nodes.filter((n) => n.kind === 'source' && n.buffer?.duration === 1.7).length,
      rung,
    )
  })
}

test('every one-shot lets its nodes go, and a voice never holds more than 48', async () => {
  for (const voice of ['steam', 'chime'] as const) {
    const { audio, ac } = await awake()
    audio.update(frame({ voice, speed: 0 }))
    const standing = audio.voiceNodes
    assert.ok(standing > 0 && standing < 16)
    await audio.ring()
    let presses = 0
    // Working hard through the crossfade with the bell on and the horn pressed again and
    // again, as fast as it answers.
    const { most } = await drive(audio, ac, { voice, speed: 9.5, throttle: 1 }, 12, 0.026, (t) => {
      if (t > presses * 0.33) {
        presses++
        return audio.horn(voice)
      }
    })
    assert.ok(most <= VOICE_NODES, `${voice} held ${most} nodes`)
    assert.ok(most > standing + 10, 'the stress test really rang things')
    // Let everything ring out: only the standing nodes remain, and every one-shot let go.
    await audio.ring(false)
    await drive(audio, ac, { voice, speed: 0, throttle: 0 }, 2)
    ac.currentTime += 2
    ac.finish()
    assert.ok(audio.voiceNodes <= standing + 6, 'only the standing nodes and a pant remain')
    const ended = ac.nodes.filter((n) => n.kind !== 'node' && n.ends < ac.currentTime - 0.5)
    assert.ok(ended.length > 100)
  }
})

test('only the lead engine voices, and changing voice lets the last one go', async () => {
  assert.equal(voiceOf(['northern', 'northerntender', 'daycoach']), 'steam')
  assert.equal(voiceOf(['widecab', 'northern', 'northerntender']), 'chime')
  assert.equal(voiceOf(['diesel', 'widecab']), 'diesel')
  assert.equal(voiceOf(['coach']), 'electric')
  assert.equal(voiceOf([]), 'electric')
  const { audio, ac } = await awake()
  const before = ac.nodes.length
  audio.update(frame({ voice: 'steam', speed: 0 }))
  const steam = ac.nodes.slice(before)
  assert.ok(steam.some((n) => n.kind === 'source' && n.loop))
  ac.currentTime += 0.1
  audio.update(frame({ voice: 'diesel', speed: 0 }))
  assert.equal(audio.voiceNodes, 0)
  ac.currentTime += 0.5
  ac.finish()
  assert.ok(
    steam.every((n) => !audible(n)),
    'the Northern stops sounding',
  )
})

test('muting stops the bell, suspends the context, and the bell stays off after', async () => {
  const { audio, ac } = await awake()
  let suspended = false
  ac.suspend = async () => {
    suspended = true
  }
  audio.update(frame({ voice: 'chime', speed: 0 }))
  await audio.ring()
  await drive(audio, ac, { voice: 'chime', speed: 0 }, 1)
  await audio.set(false)
  assert.equal(audio.bell, false)
  for (const run of timers.splice(0)) run()
  assert.equal(suspended, true)
  assert.ok(
    ac.nodes.some((n) => n.gain.events.at(-1)?.value === 0 && n.gain.events.at(-1)?.tau === 0.029),
  )
  await audio.set(true)
  assert.equal(audio.bell, false)
  // The bell turns sound on, as the horn does.
  await audio.set(false)
  await audio.ring()
  assert.equal(audio.enabled, true)
  assert.equal(audio.bell, true)
  audio.reset()
  assert.equal(audio.bell, false, 'a new layout starts with the bell off')
})

test('a different layout starts its soundscape fresh but keeps sound on', async () => {
  // Issue #46: sound on in Lichtensee with a diesel running in a tunnel, then Wintertal.
  const audio = new AudioDesk()
  await audio.set(true)
  const ac = context as FakeContext
  const standing = ac.nodes.length
  const fresh = settings(ac, standing)
  for (let i = 1; i <= 40; i++) {
    ac.currentTime = i * 0.05
    audio.update(running)
  }
  await audio.horn('diesel')
  assert.notDeepEqual(settings(ac, standing), fresh, 'the running train is heard')
  // Joint and horn envelopes fade towards silence as their last step.
  const envelopes = ac.nodes.slice(standing).filter((n) => n.gain.target === 0.0001)
  assert.ok(envelopes.length > 1, 'joints and the horn are still ringing')
  assert.ok(envelopes.every((n) => n.connected))

  audio.reset()
  assert.equal(audio.enabled, true, 'sound stays on: it is the player’s choice')
  // Rail, tunnel echo, wind, brake and motor are back where a new soundstage starts,
  // with the master level still up, and nothing from the last layout still rings.
  assert.deepEqual(settings(ac, standing), fresh)
  assert.equal(ac.nodes.filter((n) => n.gain.target === 0.83).length, 1)
  assert.ok(
    envelopes.every((n) => !n.connected),
    'joints and the horn from the last layout stop',
  )

  // The horn answers at once on the new layout rather than waiting out the old one's.
  const count = ac.nodes.length
  await audio.horn('electric')
  assert.ok(ac.nodes.length > count)
})

test('a new layout stops the Northern at once, standing nodes and all', async () => {
  const { audio, ac } = await awake()
  await audio.ring()
  await drive(audio, ac, { voice: 'steam', speed: 4, throttle: 1 }, 2)
  await audio.horn('steam')
  assert.ok(audio.voiceNodes > 20)
  const held = ac.nodes.filter((n) => n.made > 0 && audible(n))
  assert.ok(held.length > 20)
  audio.reset()
  assert.equal(audio.voiceNodes, 0)
  assert.ok(held.every((n) => !audible(n)))
})

test('muting carries to the next layout, and a reset never turns sound on', async () => {
  const audio = new AudioDesk()
  await audio.set(true)
  await audio.set(false)
  audio.reset()
  assert.equal(audio.enabled, false)
  const ac = context as FakeContext
  assert.equal(
    ac.nodes.some((n) => n.gain.target === 0.83),
    false,
  )
  // A reset before sound has ever started has nothing to do.
  const fresh = new AudioDesk()
  fresh.reset()
  assert.equal(fresh.enabled, false)
})

test('the horn straight after muting keeps sound running', async () => {
  const audio = new AudioDesk()
  await audio.set(true)
  const ac = context as FakeContext
  let suspended = false
  ac.suspend = async () => {
    suspended = true
  }
  await audio.set(false)
  // The device is slow to resume, and the mute's delayed suspend comes due meanwhile.
  let resumed: () => void = () => {}
  ac.resume = () => new Promise((done) => (resumed = done))
  const horn = audio.horn('electric')
  for (const run of timers.splice(0)) run()
  resumed()
  await horn
  assert.equal(audio.enabled, true)
  assert.equal(suspended, false, 'the mute no longer suspends the sound turned back on')
})
