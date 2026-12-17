import { random, smooth } from './world/math.ts'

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
  distance: number
  pan: number
  braking: boolean
  inside: boolean
  night: number
  underCover: number
  diesel: boolean
  paused: boolean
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
  horn(diesel = false) {
    const ac = this.ac,
      t = ac.currentTime
    if (t - this.hornTime < 0.32) return
    this.hornTime = t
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
  update(frame: Listening) {
    const ac = this.ac,
      t = ac.currentTime
    if (t - this.tick < 0.026) return
    const dt = this.tick > 0 ? Math.min(0.25, t - this.tick) : 0
    this.tick = t
    const { distance, pan, braking, inside, night, underCover, diesel, paused } = frame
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
      paused ? 0 : (diesel ? 0.063 : 0.014) + smooth(0, 2, speed) * 0.044 + throttle * 0.034,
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
  /** Sound the horn, turning sound on. A device that already refused stays quiet. */
  async horn(diesel = false) {
    if (!this.enabled) {
      if (this.refused) return
      await this.set(true)
    }
    this.stage?.horn(diesel)
  }
  /**
   * A different layout is on the table. Its soundscape starts fresh, with nothing from the
   * last layout still ringing. Whether sound is on stays the player's choice.
   */
  reset() {
    this.stage?.reset()
  }
  update(frame: Listening) {
    if (this.enabled) this.stage?.update(frame)
  }
}
