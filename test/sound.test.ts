import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Just enough of Web Audio to run the soundstage in Node. Each parameter remembers where
 * it was last sent, and each node whether it is still connected.
 */
class Param {
  target: number
  constructor(value = 0) {
    this.target = value
  }
  set value(value: number) {
    this.target = value
  }
  get value() {
    return this.target
  }
  setValueAtTime(value: number) {
    this.target = value
  }
  setTargetAtTime(value: number) {
    this.target = value
  }
  linearRampToValueAtTime(value: number) {
    this.target = value
  }
  exponentialRampToValueAtTime(value: number) {
    this.target = value
  }
  cancelScheduledValues() {}
}
class Node {
  readonly context: FakeContext
  connected = true
  onended: (() => void) | null = null
  gain = new Param(1)
  pan = new Param()
  frequency = new Param(350)
  Q = new Param()
  delayTime = new Param()
  threshold = new Param()
  knee = new Param()
  ratio = new Param()
  type = ''
  buffer: unknown = null
  loop = false
  constructor(context: FakeContext) {
    this.context = context
    context.nodes.push(this)
  }
  connect(out: Node) {
    this.connected = true
    return out
  }
  disconnect() {
    this.connected = false
  }
  start() {}
  stop() {}
}
class FakeContext {
  nodes: Node[] = []
  currentTime = 0
  sampleRate = 8000
  destination = new Node(this)
  resume = async () => {}
  suspend = async () => {}
  createGain = () => new Node(this)
  createStereoPanner = () => new Node(this)
  createDelay = () => new Node(this)
  createBiquadFilter = () => new Node(this)
  createDynamicsCompressor = () => new Node(this)
  createOscillator = () => new Node(this)
  createBufferSource = () => new Node(this)
  createBuffer = (_channels: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  })
}
let context: FakeContext | undefined
/** Timers the code under test has set, run by hand. An id is its place in the list plus one. */
const timers: (() => void)[] = []
Object.assign(globalThis, {
  AudioContext: class {
    constructor() {
      context = new FakeContext()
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
const { AudioDesk } = await import('../src/sound.ts')

const running = {
  speed: 14,
  distance: 6,
  pan: 0.7,
  braking: false,
  inside: false,
  night: 0,
  underCover: 1,
  diesel: true,
  paused: false,
}
/** Where every parameter of the soundstage's standing nodes is heading. */
const settings = (ac: FakeContext, count: number) =>
  ac.nodes.slice(0, count).map((n) => [n.gain.target, n.pan.target, n.frequency.target])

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
  await audio.horn(true)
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
  await audio.horn(false)
  assert.ok(ac.nodes.length > count)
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
  const horn = audio.horn(false)
  for (const run of timers.splice(0)) run()
  resumed()
  await horn
  assert.equal(audio.enabled, true)
  assert.equal(suspended, false, 'the mute no longer suspends the sound turned back on')
})
