import { STOCK, type Vehicle, type Voice } from './rail/types.ts'
import { beatPhase } from './stock/beat.ts'
import { clamp, mix, random, smooth } from './world/math.ts'

function follow(p: AudioParam, value: number, time: number, delay = 0.11) {
  p.setTargetAtTime(value, time, delay)
}
function volume(ac: AudioContext, out: AudioNode, amount = 0) {
  const g = ac.createGain()
  g.gain.value = amount
  g.connect(out)
  return g
}
function filter(ac: AudioContext, out: AudioNode, kind: BiquadFilterType, hz: number, q: number) {
  const f = ac.createBiquadFilter()
  f.type = kind
  f.frequency.value = hz
  f.Q.value = q
  f.connect(out)
  return f
}
function pitch(ac: AudioContext, out: AudioNode, type: OscillatorType, hz: number) {
  const osc = ac.createOscillator()
  osc.type = type
  osc.frequency.value = hz
  osc.connect(out)
  osc.start()
  return osc
}
export type Listening = {
  speed: number
  /** How far the lead vehicle has run, the same travel its wheels turn by. */
  travel: number
  /** The controller's power setting from 0 to 1. */
  throttle: number
  distance: number
  pan: number
  braking: boolean
  inside: boolean
  night: number
  underCover: number
  /** The lead engine's voice. Only the lead engine is heard. */
  voice: Voice
  paused: boolean
}
/** The voice of a train: its lead vehicle's, or the electric motor for a train without one. */
export function voiceOf(vehicles: readonly Vehicle[]): Voice {
  return (vehicles[0] && STOCK[vehicles[0]]?.voice) || 'electric'
}
/** The steam engine's horn is a whistle. */
export const hornName = (voice?: Voice) => (voice === 'steam' ? 'Whistle' : 'Horn')
/**
 * Beats and bell strikes are scheduled this far ahead on the audio clock, because `update`
 * runs at most every 26 ms and a frame can take longer still.
 */
export const LEAD = 0.12
/** The most nodes one voice holds at once, standing and ringing together. */
export const VOICE_NODES = 48
/** The bells: the strike's fundamental and the time between strikes while the pedal is on. */
export const BELLS: Partial<Record<Voice, { hz: number; period: number }>> = {
  steam: { hz: 740, period: 0.85 },
  chime: { hz: 880, period: 0.6 },
}
export const hasBell = (voice?: Voice) => !!voice && !!BELLS[voice]
/** Struck bronze: each partial as a ratio of f0, its decay to −80 dB in seconds and its level. */
export const BELL_PARTIALS: readonly (readonly [number, number, number])[] = [
  [1, 1.6, 1],
  [2, 1.05, 0.55],
  [2.76, 0.8, 0.45],
  [5.4, 0.5, 0.24],
  [8.93, 0.3, 0.13],
]
/** The steam whistle's three chimes. */
export const WHISTLE = [262, 311, 392]
/** The multi-chime horn: an original chord of five. */
export const CHIMES = [277, 330, 370, 440, 554]
/** Detune in cents for each chime, within ±3. */
const DETUNE = [-3, 2, -1, 3, -2]
const cents = (c: number) => 2 ** (c / 1200)
/** Above this beat rate the steam chuffs merge into a roar; it is complete at `ROARING`. */
const MERGING = 7
const ROARING = 10
/** The prime mover: idle and full-throttle rumble, and the time each notch takes to reach. */
const IDLE_HZ = 24
const FULL_HZ = 52
const NOTCH_RAMP = 1.2

/**
 * A bell strike, computed once into a buffer from the partial table: each partial a sine
 * falling to −80 dB over its own decay, and a clapper tick of high-passed noise. A strike
 * is then one buffer source, which keeps a ringing bell inside its voice's node budget.
 * Partials above the output's Nyquist frequency are left out.
 */
export function bellStrike(ac: BaseAudioContext, hz: number, rng: () => number) {
  const rate = ac.sampleRate
  const length = Math.round(1.7 * rate)
  const buffer = ac.createBuffer(1, length, rate)
  const x = buffer.getChannelData(0)
  for (const [ratio, decay, level] of BELL_PARTIALS) {
    if (hz * ratio >= rate / 2) continue
    const w = (2 * Math.PI * hz * ratio) / rate
    const fall = Math.exp(Math.log(1e-4) / (decay * rate))
    let a = level * 0.3
    for (let i = 0; i < Math.min(length, decay * rate); i++) {
      x[i] += a * Math.sin(w * i)
      a *= fall
    }
  }
  const tick = Math.round(0.012 * rate)
  let last = 0
  let high = 0
  for (let i = 0; i < tick; i++) {
    const white = rng() * 2 - 1
    high = 0.82 * (high + white - last)
    last = white
    x[i] += high * 0.16 * (1 - i / tick)
  }
  return buffer
}

/**
 * The nodes one voice holds, counted so that it never holds more than `VOICE_NODES`.
 * Nodes made since the last `close` form a group that disconnects when its source ends.
 */
class Kit {
  live = 0
  private batch: AudioNode[] = []
  private open = new Set<() => void>()
  readonly ac: AudioContext
  readonly noise: AudioBuffer
  readonly rng: () => number
  constructor(ac: AudioContext, noise: AudioBuffer, rng: () => number) {
    this.ac = ac
    this.noise = noise
    this.rng = rng
  }
  room(count: number) {
    return this.live + count <= VOICE_NODES
  }
  private add<T extends AudioNode>(node: T) {
    this.live++
    this.batch.push(node)
    return node
  }
  gain(out: AudioNode | AudioParam, amount = 0) {
    const g = this.add(this.ac.createGain())
    g.gain.value = amount
    g.connect(out as AudioNode)
    return g
  }
  filter(out: AudioNode, kind: BiquadFilterType, hz: number, q: number) {
    const f = this.add(this.ac.createBiquadFilter())
    f.type = kind
    f.frequency.value = hz
    f.Q.value = q
    f.connect(out)
    return f
  }
  panner(out: AudioNode, pan: number) {
    const p = this.add(this.ac.createStereoPanner())
    p.pan.value = pan
    p.connect(out)
    return p
  }
  tone(out: AudioNode, type: OscillatorType, hz: number) {
    const o = this.add(this.ac.createOscillator())
    o.type = type
    o.frequency.value = hz
    o.connect(out)
    return o
  }
  /** A source of the shared noise, or of another buffer such as a bell strike. */
  play(out: AudioNode, buffer = this.noise) {
    const src = this.add(this.ac.createBufferSource())
    src.buffer = buffer
    src.connect(out)
    return src
  }
  /** The group made since the last close ends with `source`, and lets go of its nodes then. */
  close(source: AudioScheduledSourceNode) {
    const nodes = this.batch
    this.batch = []
    const done = () => {
      if (!this.open.delete(done)) return
      for (const node of nodes) node.disconnect()
      this.live -= nodes.length
    }
    this.open.add(done)
    source.onended = done
    return done
  }
  /** Let go of everything at once: a new layout. */
  free() {
    for (const done of [...this.open]) done()
  }
}

/**
 * One press: its envelope, and a cut after it that a second press fades. The cut carries no
 * other automation, so fading it never makes WebKit jump back to an earlier envelope value,
 * as cancelling the envelope's own ramp did.
 */
type Horn = { cut: GainNode; sources: AudioScheduledSourceNode[]; done: () => void }
type Wiring = {
  kit: Kit
  /** The train's own path: it follows distance and cover. */
  rail: AudioNode
  /** The horn's path, through the tunnel echo. */
  horn: AudioNode
  bell: (hz: number) => AudioBuffer
}
const stopAt = (source: AudioScheduledSourceNode, time: number) => {
  try {
    source.stop(time)
  } catch {
    // An engine that refuses a second stop lets the source run out at its first.
  }
}

/** One engine's voice: standing nodes, a horn and a bell, inside one node budget. */
abstract class Engine {
  readonly voice: Voice
  readonly kit: Kit
  protected readonly wiring: Wiring
  protected readonly bus: GainNode
  private readonly bells: GainNode
  private sources: AudioScheduledSourceNode[] = []
  private strikeAt = -1
  private horning?: Horn
  constructor(voice: Voice, wiring: Wiring) {
    this.voice = voice
    this.wiring = wiring
    this.kit = wiring.kit
    this.bus = this.kit.gain(wiring.rail, 0)
    this.bells = this.kit.gain(this.bus, 0.35)
  }
  /** Start the standing sources made so far, which hold their nodes until the voice ends. */
  protected stand(...sources: AudioScheduledSourceNode[]) {
    for (const src of sources) src.start()
    this.sources = sources
    this.kit.close(sources[0])
  }
  abstract update(frame: Listening, t: number, bell: boolean): void
  protected abstract sound(t: number): Horn | undefined
  /** One press: the last press fades out first, so presses never pile up. */
  horn(t: number) {
    const last = this.horning
    if (last) {
      last.cut.gain.setValueAtTime(1, t)
      last.cut.gain.setTargetAtTime(0, t, 0.006)
      for (const src of last.sources) stopAt(src, t + 0.03)
    }
    // Never past the budget: a last press still holding nodes lets go at once.
    if (last && !this.kit.room(12)) last.done()
    this.horning = this.sound(t)
  }
  protected ring(t: number, on: boolean, frame: Listening) {
    const bell = BELLS[this.voice]
    if (!bell || !on || frame.paused) {
      this.strikeAt = -1
      return
    }
    if (this.strikeAt < t - 0.05) this.strikeAt = t + 0.01
    while (this.strikeAt < t + LEAD) {
      if (this.kit.room(1)) {
        const strike = this.kit.play(this.bells, this.wiring.bell(bell.hz))
        strike.start(this.strikeAt)
        this.kit.close(strike)
      }
      this.strikeAt += bell.period
    }
  }
  /** Fade out, then let the standing nodes go. One-shots still ringing finish by themselves. */
  release(t: number) {
    follow(this.bus.gain, 0, t, 0.04)
    for (const src of this.sources) stopAt(src, t + 0.25)
  }
  /** Stop at once, for a new layout. */
  free(t: number) {
    for (const src of this.sources) stopAt(src, t)
    this.kit.free()
  }
}

/** A Northern: exhaust beats on the drivers, the roar at speed, and the sounds of a stopped engine. */
class Steam extends Engine {
  private thump: GainNode
  private hiss: GainNode
  private hissBand: BiquadFilterNode
  private roarLevel: GainNode
  private roarPulse: GainNode
  private roarBand: BiquadFilterNode
  private dynamo: GainNode
  /** The beat phase up to which beats are scheduled, and the direction they were counted in. */
  private mark?: number
  private sign = 0
  private pantAt = -1
  constructor(wiring: Wiring) {
    super('steam', wiring)
    const k = this.kit
    this.thump = k.gain(this.bus, 0)
    this.hiss = k.gain(this.bus, 0)
    this.hissBand = k.filter(this.hiss, 'bandpass', 1500, 0.8)
    this.roarLevel = k.gain(this.bus, 0)
    this.roarPulse = k.gain(this.roarLevel, 0.3)
    this.roarBand = k.filter(this.roarPulse, 'bandpass', 330, 0.9)
    const air = k.play(this.hissBand)
    air.loop = true
    air.connect(this.roarBand)
    this.dynamo = k.gain(this.bus, 0)
    const whine = k.tone(this.dynamo, 'sine', 1150)
    this.stand(air, whine)
  }
  update(frame: Listening, t: number, bell: boolean) {
    const { paused } = frame
    const speed = paused ? 0 : Math.abs(frame.speed)
    const throttle = paused ? 0 : frame.throttle
    const working = throttle > 0.005
    const moving = speed > 0.16
    const rate = beatPhase(speed)
    const roar = smooth(MERGING, ROARING, rate)
    follow(this.bus.gain, paused ? 0 : 1, t, 0.08)
    follow(this.roarLevel.gain, working ? roar * (0.3 + 0.7 * throttle) * 1.5 : 0, t, 0.09)
    follow(this.roarBand.frequency, 260 + 9 * speed, t)
    // The blower at rest, the drifting valves while coasting, and little of either at work.
    follow(this.hissBand.frequency, moving ? 2600 : 1500, t, 0.3)
    follow(this.hiss.gain, moving ? (working ? 0.004 : 0.03 * smooth(0.16, 4, speed)) : 0.026, t, 0.3)
    // The dynamo's whine is heard only while the engine stands; on the move it is lost.
    follow(this.dynamo.gain, moving ? 0 : 0.0035, t, 0.3)
    this.beats(frame, t, speed, throttle, roar)
    if (!moving && !paused) {
      if (this.pantAt < 0) this.pantAt = t + 0.7
      // After a stall the pump starts a fresh stroke instead of playing every one it missed.
      else if (this.pantAt < t - 0.05) this.pantAt = t + 0.01
      while (this.pantAt < t + LEAD) {
        this.pant(this.pantAt, 1)
        this.pant(this.pantAt + 0.34, 0.78)
        this.pantAt += 1.6
      }
    } else this.pantAt = -1
    this.ring(t, bell, frame)
  }
  /** Every beat the drivers reach before `LEAD` from now, at the time it falls. */
  private beats(frame: Listening, t: number, speed: number, throttle: number, roar: number) {
    const rate = frame.paused ? 0 : beatPhase(frame.speed)
    if (!rate) {
      this.mark = undefined
      return
    }
    const phase = beatPhase(frame.travel)
    const sign = Math.sign(rate)
    const ahead = phase + rate * LEAD
    // A reversal, a jump in travel or a long gap starts counting again from here.
    if (
      this.mark === undefined ||
      sign !== this.sign ||
      Math.abs(this.mark - phase) > Math.abs(rate) * LEAD + 1.5
    ) {
      this.mark = phase
      this.sign = sign
    }
    if ((ahead - this.mark) * sign <= 0) return
    let k = sign > 0 ? Math.floor(this.mark) + 1 : Math.ceil(this.mark) - 1
    for (let n = 0; n < 8 && (ahead - k) * sign >= 0; n++, k += sign)
      this.chuff(k, t + Math.max(0, (k - phase) / rate), speed, throttle, roar)
    this.mark = ahead
  }
  private chuff(k: number, when: number, speed: number, throttle: number, roar: number) {
    const kit = this.kit
    if (throttle <= 0.005) {
      // Drifting: a rod knock once a turn and no exhaust.
      if (((k % 4) + 4) % 4 === 0) this.knock(when, speed)
      return
    }
    const level = (0.3 + 0.7 * throttle) * (k % 2 ? 1.08 : 0.92)
    if (roar > 0) {
      this.roarPulse.gain.setTargetAtTime(1, when, 0.005)
      this.roarPulse.gain.setTargetAtTime(0.3, when + 0.02, 0.025)
    }
    const beat = level * (1 - roar)
    if (beat < 0.01 || !kit.room(4)) return
    const decay = mix(0.14, 0.045, smooth(1.4, 14, speed))
    const env = kit.gain(this.bus, 0)
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(3.4 * beat, when + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, when + 0.006 + decay)
    const puff = kit.play(kit.filter(env, 'bandpass', 240 + 9 * speed, 1.1))
    puff.start(when, kit.rng() * 2.5, 0.012 + decay)
    kit.close(puff)
    // A 58 Hz thump of two and a half cycles, so it starts and stops at a zero crossing.
    this.thump.gain.setValueAtTime(0.11 * beat, when)
    const thump = kit.tone(this.thump, 'sine', 58)
    thump.start(when)
    thump.stop(when + 2.5 / 58)
    kit.close(thump)
  }
  private knock(when: number, speed: number) {
    const kit = this.kit
    if (!kit.room(3)) return
    const env = kit.gain(this.bus, 0)
    env.gain.setValueAtTime(0.0001, when)
    // A narrow clank of steel on brass, loud enough to carry over the rails and the drift.
    env.gain.exponentialRampToValueAtTime(1.6 + 1.6 * smooth(0, 10, speed), when + 0.003)
    env.gain.exponentialRampToValueAtTime(0.0001, when + 0.05)
    const clank = kit.play(kit.filter(env, 'bandpass', 720, 3))
    clank.start(when, kit.rng() * 2.5, 0.06)
    kit.close(clank)
  }
  /** One stroke of the air pump. */
  private pant(when: number, strength: number) {
    const kit = this.kit
    if (!kit.room(3)) return
    const env = kit.gain(this.bus, 0)
    env.gain.setValueAtTime(0.0001, when)
    env.gain.exponentialRampToValueAtTime(0.5 * strength, when + 0.03)
    env.gain.exponentialRampToValueAtTime(0.0001, when + 0.22)
    const stroke = kit.play(kit.filter(env, 'lowpass', 420, 1.6))
    stroke.start(when, kit.rng() * 2.5, 0.24)
    kit.close(stroke)
  }
  /** The three-chime whistle, 1.4 s for each press. */
  protected sound(t: number): Horn | undefined {
    const kit = this.kit
    if (!kit.room(11)) return
    const cut = kit.gain(this.wiring.horn, 1)
    const env = kit.gain(cut, 0)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.13, t + 0.06)
    env.gain.linearRampToValueAtTime(0.115, t + 1.16)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.4)
    // Breath: broad noise at 12 % of the chord's level, measured as RMS after the filters.
    const breath = kit.play(kit.gain(kit.filter(env, 'bandpass', 1400, 0.9), 0.375))
    breath.start(t, kit.rng() * 1.5, 1.42)
    const sources: AudioScheduledSourceNode[] = [breath]
    for (const hz of WHISTLE) {
      const o = kit.tone(kit.filter(env, 'bandpass', hz, 6), 'sawtooth', hz)
      o.frequency.setValueAtTime(hz * cents(-40), t)
      o.frequency.exponentialRampToValueAtTime(hz, t + 0.09)
      o.start(t)
      o.stop(t + 1.42)
      sources.push(o)
    }
    return { cut, sources, done: kit.close(breath) }
  }
}

/** A wide-cab road diesel: a V16 in eight notches with its turbo, and the multi-chime horn. */
class Chime extends Engine {
  private body: GainNode
  private rumble: OscillatorNode
  private pulse: GainNode
  private depth: GainNode
  private firing: OscillatorNode
  private whine: GainNode
  private turbo: OscillatorNode
  private notch = -1
  /** The notch the engine is leaving, the one it is heading for, and when it set off. */
  private load = { from: 0, to: 0, start: -NOTCH_RAMP }
  constructor(wiring: Wiring) {
    super('chime', wiring)
    const k = this.kit
    this.body = k.gain(this.bus, 0)
    this.rumble = k.tone(this.body, 'sine', IDLE_HZ)
    // A four-stroke rumble with harmonics at 2, 3 and 4 times.
    this.rumble.setPeriodicWave(
      k.ac.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.62, 0.45, 0.3])),
    )
    this.pulse = k.gain(this.bus, 0)
    const exhaust = k.play(k.filter(this.pulse, 'bandpass', 160, 0.8))
    exhaust.loop = true
    // The firing pulses: the exhaust noise swells at the rumble's own rate.
    this.depth = k.gain(this.pulse.gain, 0)
    this.firing = k.tone(this.depth, 'sine', IDLE_HZ)
    this.whine = k.gain(this.bus, 0)
    this.turbo = k.tone(this.whine, 'sine', 1800)
    this.stand(exhaust, this.rumble, this.firing, this.turbo)
  }
  /** How far up the notches the engine has come at time t, from 0 at idle to 8. */
  private loadAt(t: number) {
    const { from, to, start } = this.load
    return mix(from, to, clamp((t - start) / NOTCH_RAMP))
  }
  /** Where every part of the engine sits at a load. */
  private settings(load: number): [AudioParam, number][] {
    const run = load / 8
    const hz = mix(IDLE_HZ, FULL_HZ, run)
    return [
      [this.rumble.frequency, hz],
      [this.firing.frequency, hz],
      [this.turbo.frequency, mix(1800, 6200, run)],
      [this.body.gain, 0.1 + 0.1 * run],
      [this.pulse.gain, 0.05 + 0.09 * run],
      [this.depth.gain, 0.05 + 0.09 * run],
      [this.whine.gain, 0.0015 + 0.0045 * run],
    ]
  }
  update(frame: Listening, t: number, bell: boolean) {
    follow(this.bus.gain, frame.paused ? 0 : 1, t, 0.08)
    const notch = frame.paused ? 0 : Math.round(clamp(frame.throttle) * 8)
    if (notch !== this.notch) {
      const now = this.notch < 0 ? notch : this.loadAt(t)
      this.load = { from: now, to: notch, start: t }
      this.notch = notch
      const end = this.settings(notch)
      for (const [i, [param, value]] of this.settings(now).entries()) {
        param.cancelScheduledValues(t)
        param.setValueAtTime(value, t)
        param.linearRampToValueAtTime(end[i][1], t + NOTCH_RAMP)
      }
    }
    this.ring(t, bell, frame)
  }
  /** The five-chime horn, 1.3 s for each press, its chimes split across a wider image. */
  protected sound(t: number): Horn | undefined {
    const kit = this.kit
    if (!kit.room(11)) return
    const cut = kit.gain(this.wiring.horn, 1)
    const env = kit.gain(cut, 0)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.075, t + 0.05)
    env.gain.linearRampToValueAtTime(0.066, t + 1.06)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.3)
    const formants = [kit.filter(env, 'bandpass', 640, 1.3), kit.filter(env, 'bandpass', 1500, 2)]
    const sides = [-0.35, 0.35].map((pan) => {
      const side = kit.panner(formants[0], pan)
      side.connect(formants[1])
      return side
    })
    const sources: OscillatorNode[] = []
    for (const [i, hz] of CHIMES.entries()) {
      const when = t + (0.025 * i) / (CHIMES.length - 1)
      const o = kit.tone(sides[i % 2], 'sawtooth', hz)
      o.detune.value = DETUNE[i]
      o.frequency.setValueAtTime(hz * cents(-60), when)
      o.frequency.exponentialRampToValueAtTime(hz, when + 0.07)
      o.start(when)
      o.stop(t + 1.32)
      sources.push(o)
    }
    return { cut, sources, done: kit.close(sources[0]) }
  }
}
/** Synthesized miniature soundscape. No media request and no context before a gesture. */
class Soundstage {
  readonly ac = new AudioContext()
  readonly level: GainNode
  private rail: GainNode
  private pan: StereoPannerNode
  private tunnel: GainNode
  private cutoff: BiquadFilterNode
  private traction: OscillatorNode
  private harmonic: OscillatorNode
  private tractionLevel: GainNode
  private rumble: GainNode
  private shoe: GainNode
  private air: GainNode
  private noise: AudioBuffer
  private rng = random(7456)
  private joints = 0
  private nextBird = 0
  private tick = -1
  private hornTime = -1
  private atRest = true
  /** One-shot sounds still ringing: joints, birds and the horn. */
  private transients = new Set<AudioNode>()
  /** The lead engine's own voice, for the steam and American diesel engines. */
  private engine?: Engine
  private strikes = new Map<number, AudioBuffer>()
  constructor() {
    const ac = this.ac
    const limiter = ac.createDynamicsCompressor()
    limiter.threshold.value = -13
    limiter.knee.value = 10
    limiter.ratio.value = 5
    limiter.connect(ac.destination)
    this.level = volume(ac, limiter)
    this.pan = ac.createStereoPanner()
    this.pan.connect(this.level)
    this.tunnel = volume(ac, this.pan)
    const echo = ac.createDelay(0.5)
    echo.delayTime.value = 0.152
    echo.connect(this.tunnel)
    echo.connect(volume(ac, echo, 0.31))
    this.cutoff = filter(ac, this.pan, 'lowpass', 5300, 0.4)
    this.cutoff.connect(echo)
    this.rail = volume(ac, this.cutoff, 0.32)
    this.noise = ac.createBuffer(1, Math.round(3.2 * ac.sampleRate), ac.sampleRate)
    const x = this.noise.getChannelData(0)
    for (let i = 0; i < x.length; i++) x[i] = this.rng() * 2 - 1
    this.air = volume(ac, this.level)
    this.hiss(filter(ac, this.air, 'lowpass', 312, 1.2))
    this.shoe = volume(ac, this.rail)
    this.hiss(filter(ac, this.shoe, 'bandpass', 2190, 1.4))
    this.rumble = volume(ac, this.rail)
    this.hiss(filter(ac, this.rumble, 'lowpass', 187, 1.4))
    this.hiss(filter(ac, volume(ac, this.rumble, 0.18), 'bandpass', 865, 1.41))
    this.tractionLevel = volume(ac, this.rail)
    const box = filter(ac, this.tractionLevel, 'lowpass', 641, 0.47)
    this.traction = pitch(ac, box, 'triangle', 69)
    this.harmonic = pitch(ac, volume(ac, box, 0.34), 'sine', 137)
  }
  /** Keep a one-shot sound's output so a layout change can cut it short. */
  private ringing(node: AudioNode) {
    this.transients.add(node)
    return () => {
      node.disconnect()
      this.transients.delete(node)
    }
  }
  /**
   * Start the scene again for a different layout, as a new soundstage would: one-shot
   * sounds from the last layout stop, the rail, wind and motor fall silent and fade in from
   * the new railway, and the joint, bird and horn timers begin again. Volume and mute are
   * the player's and stay as they are.
   */
  reset() {
    const t = this.ac.currentTime
    for (const node of this.transients) node.disconnect()
    this.transients.clear()
    this.engine?.free(t)
    this.engine = undefined
    const rest: [AudioParam, number][] = [
      [this.rail.gain, 0.32],
      [this.pan.pan, 0],
      [this.tunnel.gain, 0],
      [this.cutoff.frequency, 5300],
      [this.air.gain, 0],
      [this.rumble.gain, 0],
      [this.tractionLevel.gain, 0],
      [this.shoe.gain, 0],
      [this.traction.frequency, 69],
      [this.harmonic.frequency, 137],
    ]
    for (const [param, value] of rest) {
      param.cancelScheduledValues(t)
      param.setValueAtTime(value, t)
    }
    this.joints = 0
    this.nextBird = 0
    this.tick = -1
    this.hornTime = -1
    this.atRest = true
  }
  private hiss(out: AudioNode) {
    const src = this.ac.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    src.connect(out)
    src.start(0, this.rng() * 2)
  }
  private joint(time: number, strength: number) {
    const ac = this.ac
    const gain = volume(ac, this.rail)
    gain.gain.setValueAtTime(0.001, time)
    gain.gain.exponentialRampToValueAtTime(strength, time + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.096)
    const bell = pitch(ac, volume(ac, gain, 0.17), 'sine', 185 + this.rng() * 55)
    bell.stop(time + 0.115)
    const src = ac.createBufferSource()
    src.buffer = this.noise
    src.connect(filter(ac, gain, 'bandpass', 860 + this.rng() * 300, 0.76))
    src.start(time, 0.24, 0.12)
    src.onended = this.ringing(gain)
  }
  private bird(time: number) {
    const ac = this.ac
    const pan = ac.createStereoPanner()
    pan.pan.value = this.rng() * 1.6 - 0.8
    pan.connect(this.level)
    const envelope = volume(ac, pan)
    const osc = ac.createOscillator()
    osc.connect(envelope)
    const hz = 1300 + this.rng() * 1040
    for (let j = 0; j < 3; j++) {
      const t = time + j * 0.17
      osc.frequency.setValueAtTime(hz, t)
      osc.frequency.exponentialRampToValueAtTime(hz * (j === 2 ? 0.8 : 1.45), t + 0.087)
      envelope.gain.setValueAtTime(0, t)
      envelope.gain.linearRampToValueAtTime(0.008 + this.rng() * 0.004, t + 0.019)
      envelope.gain.linearRampToValueAtTime(0, t + 0.115)
    }
    osc.start(time)
    osc.stop(time + 0.6)
    osc.onended = this.ringing(pan)
  }
  /**
   * The voice's own engine, made the first time it is heard. Changing to another voice lets
   * the last one fade and go, so only the lead engine of the driven train sounds.
   */
  private voice(voice: Voice) {
    if (this.engine?.voice === voice) return this.engine
    this.engine?.release(this.ac.currentTime)
    this.engine = undefined
    if (voice !== 'steam' && voice !== 'chime') return
    const ac = this.ac
    const wiring = {
      kit: new Kit(ac, this.noise, this.rng),
      rail: this.rail,
      horn: this.cutoff,
      bell: (hz: number) => {
        const strike = this.strikes.get(hz) ?? bellStrike(ac, hz, this.rng)
        this.strikes.set(hz, strike)
        return strike
      },
    }
    this.engine = voice === 'steam' ? new Steam(wiring) : new Chime(wiring)
    return this.engine
  }
  /** Nodes the lead engine's voice holds now. */
  get voiceNodes() {
    return this.engine?.kit.live ?? 0
  }
  horn(voice: Voice) {
    const ac = this.ac,
      t = ac.currentTime
    if (t - this.hornTime < 0.32) return
    this.hornTime = t
    const engine = this.voice(voice)
    if (engine) return engine.horn(t)
    const diesel = voice === 'diesel'
    const env = volume(ac, this.cutoff)
    const done = this.ringing(env)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.17, t + 0.046)
    env.gain.linearRampToValueAtTime(0.14, t + 0.55)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 1.14)
    const band = filter(ac, env, 'lowpass', 1550, 0.66)
    const tones = diesel ? [221, 277, 332] : [362, 457, 545]
    for (const [index, frequency] of tones.entries()) {
      const when = t + index * 0.017
      const o = ac.createOscillator()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(frequency * 0.94, when)
      o.frequency.exponentialRampToValueAtTime(frequency, when + 0.051)
      o.frequency.exponentialRampToValueAtTime(frequency * 0.994, when + 0.54)
      o.frequency.exponentialRampToValueAtTime(frequency * 0.929, when + 0.89)
      o.connect(volume(ac, band, index === 2 ? 0.59 : 0.86))
      o.start(when)
      o.stop(t + 1.16)
      if (index === 2) o.onended = done
    }
  }
  update(frame: Listening, bell = false) {
    const ac = this.ac,
      t = ac.currentTime
    if (t - this.tick < 0.026) return
    const dt = this.tick > 0 ? Math.min(0.25, t - this.tick) : 0
    this.tick = t
    const { distance, pan, braking, inside, night, underCover, voice, paused } = frame
    const diesel = voice === 'diesel'
    // The steam and American diesel engines carry their own voices instead of the motor tone.
    const motor = voice === 'electric' || diesel
    const speed = paused ? 0 : Math.abs(frame.speed)
    const throttle = smooth(0, 18, speed)
    const near = inside ? 0.89 : 0.95 / (1 + distance * 0.024)
    follow(this.rail.gain, near * (1 - (inside ? 0 : 0.68) * underCover), t)
    follow(this.pan.pan, inside ? 0 : pan * 0.86, t)
    follow(this.tunnel.gain, 0.06 + underCover * 0.63, t)
    follow(
      this.cutoff.frequency,
      inside ? 2200 : Math.max(720, 7900 - distance * 62 - underCover * 3500),
      t,
    )
    follow(
      this.air.gain,
      (0.079 + 0.026 * Math.sin(0.53 * t)) * (1 - underCover * 0.92) * (inside ? 0.23 : 1),
      t,
      0.48,
    )
    follow(this.rumble.gain, paused ? 0 : 0.03 + Math.min(0.66, 0.065 * speed), t)
    const hz = diesel ? 37 + speed * 2.5 : 68 + speed * 14
    follow(this.traction.frequency, hz, t, 0.065)
    follow(this.harmonic.frequency, hz * 2.013, t, 0.065)
    follow(
      this.tractionLevel.gain,
      paused || !motor
        ? 0
        : (diesel ? 0.063 : 0.014) + smooth(0, 2, speed) * 0.044 + throttle * 0.034,
      t,
    )
    follow(this.shoe.gain, braking && speed > 0.08 ? 0.26 : 0.003 + throttle * 0.053, t, 0.075)
    if (speed > 0.16) {
      this.joints += speed * dt
      if (this.joints > 6.8) {
        this.joints %= 6.8
        const strength = 0.19 + this.rng() * 0.135
        this.joint(t, strength)
        this.joint(t + Math.min(0.22, 1.3 / speed), strength * 0.72)
      }
      this.atRest = false
    } else if (!this.atRest) {
      this.atRest = true
      if (!paused) this.joint(t, 0.13)
    }
    if (this.nextBird < t) {
      if (underCover < 0.1 && night < 0.45 && !inside) this.bird(t + 0.3)
      this.nextBird = t + 5 + this.rng() * 12
    }
    this.voice(voice)?.update(frame, t, bell)
  }
}
/** The browser could not start an audio output, for example on a machine without one. */
const noSound = 'Sound is not available on this device. The railway runs silently.'
export class AudioDesk {
  private stage?: Soundstage
  enabled = false
  /** Set once the device has refused to start, so the horn does not repeat the complaint. */
  refused = false
  /** The pending suspend after muting, cancelled by anything that turns sound back on. */
  private quieting = 0
  async set(enabled: boolean) {
    window.clearTimeout(this.quieting)
    if (enabled) {
      try {
        this.stage ??= new Soundstage()
        await this.stage.ac.resume()
      } catch {
        this.refused = true
        throw new Error(noSound)
      }
      this.refused = false
    }
    this.enabled = enabled
    // Muting silences the bell with everything else, and it stays off when sound returns.
    if (!enabled) this.bell = false
    if (this.stage) {
      const { ac, level } = this.stage
      follow(level.gain, enabled ? 0.83 : 0, ac.currentTime, 0.029)
      // Turning sound on again within the fade cancels this, even before resume() settles.
      if (!enabled)
        this.quieting = window.setTimeout(() => {
          if (!this.enabled) void ac.suspend()
        }, 200)
    }
  }
  /** Sound the horn or whistle of a voice, turning sound on. A device that already refused stays quiet. */
  async horn(voice: Voice = 'electric') {
    if (!(await this.wake())) return
    this.stage?.horn(voice)
  }
  /**
   * Whether the bell is ringing. It strikes only for a voice with a bell, and muting or a new
   * layout stops it.
   */
  bell = false
  /** Start or stop the bell, turning sound on to start it. */
  async ring(on = !this.bell) {
    if (on && !(await this.wake())) return
    this.bell = on
  }
  private async wake() {
    if (!this.enabled) {
      if (this.refused) return false
      await this.set(true)
    }
    return true
  }
  /** Nodes the lead engine's voice holds now. */
  get voiceNodes() {
    return this.stage?.voiceNodes ?? 0
  }
  /**
   * A different layout is on the table. Its soundscape starts fresh, with nothing from the
   * last layout still ringing. Whether sound is on stays the player's choice.
   */
  reset() {
    this.bell = false
    this.stage?.reset()
  }
  update(frame: Listening) {
    if (this.enabled) this.stage?.update(frame, this.bell)
  }
}
