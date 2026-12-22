import {
  AdditiveBlending,
  Color,
  CustomBlending,
  DataTexture,
  DstColorFactor,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  OneFactor,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import type { Train } from '../rail/types.ts'

type Controls = Pick<Train, 'direction' | 'speed' | 'throttle' | 'brake' | 'lights'>

const clamp = (value: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, value))

/** Metres a second to miles an hour. */
export const MPH = 3600 / 1609.344

/**
 * A needle's turn about its local z for a fraction of full scale: zero at half past seven,
 * full scale at half past four, as on No. 614 (plan 2.4).
 */
export const dial = (fraction: number) => Math.PI * (0.75 - 1.5 * clamp(fraction))

/** The scales of the American cab gauges (plan 2.4). */
export const SCALES = {
  /** Miles per hour. */
  Speedometer: 100,
  /** Boiler pressure in psi, with a red mark at 300. */
  BoilerGauge: 400,
  /** Brake cylinder and main reservoir, in psi. */
  BrakeGauge: 160,
  AirGauge: 160,
} as const
type Gauge = keyof typeof SCALES

/** The lever throws of plan 2.4, in radians about each lever's local z. */
export const THROWS = { throttle: -1, reverser: 0.6, brake: -1.2 } as const

/** Boiler pressure at rest, just under the red line, and the most hard work draws it down. */
export const BOILER = { rest: 296, draw: 18 } as const
/** Brake cylinder pressure at full service and main reservoir pressure, in psi. */
export const AIR = { service: 50, reservoir: 140, drop: 12 } as const

/** The notches of a diesel throttle; a steam throttle moves smoothly. */
export const NOTCHES = 8

/**
 * How brightly the firebox glows: a banked fire at a closed throttle, hotter as the engine
 * works, and stronger against the dark, where it carries the scene with the lamps (plan 4.3).
 * `flicker` is the factor `Flicker.step` returns.
 */
export function fireGlow(throttle: number, night: number, flicker = 1) {
  const fire = 0.35 + 0.65 * clamp(throttle)
  return fire * (0.9 + 3.6 * clamp(night)) * flicker
}

/** The ashpan glow under the cab, as the opacity of its halo. Faint by day, plain at night. */
export function ashpanGlow(throttle: number, night: number, flicker = 1) {
  return clamp((0.04 + 0.82 * clamp(night)) * (0.45 + 0.55 * clamp(throttle)) * flicker)
}

/**
 * How many times brighter the ashpan's light makes the ties under it. The pool multiplies
 * ground that daylight already lights, so it dies away much faster than the dark does: none
 * at golden hour, and all of it at night or in a tunnel.
 */
export const ashpanSpill = (glow: number, night: number) => 42 * glow * clamp(night) ** 3

/** How strongly the fire lights the engine's own wheels, rods and skirts. Night only. */
export const engineLight = (glow: number, night: number) => 34 * glow * clamp(night) ** 3
/** How many layers the pool lays when it draws straight to the screen. */
const LAYERS = 4

/**
 * The panel lamps on the dials and the lamp in the cab roof. The runtime's even glow suits
 * the Swiss panel; these light the painted figures (see `through`), so they run brighter.
 */
export const panelGlow = (night: number) => 0.3 + 0.75 * clamp(night)
export const liningGlow = (night: number) => 1.8 * clamp(night)

/**
 * A fire's flicker: a factor about 1 whose frequency wanders between 6 and 9 Hz and whose
 * depth breathes slowly, so no two seconds look alike. Deterministic for a given start.
 */
export class Flicker {
  private phase: number
  private wander: number
  private clock = 0
  constructor(start = 0) {
    this.phase = start * 2.1
    this.wander = start * 1.3
  }
  /** Advance by `dt` seconds and return the factor now. */
  step(dt: number) {
    this.clock += dt
    // The frequency itself moves with a slow sine, so it stays inside 6–9 Hz.
    const hz = 7.5 + 1.5 * Math.sin(this.wander)
    this.wander += dt * 2 * Math.PI * 0.37
    this.phase += dt * 2 * Math.PI * hz
    const depth = 0.13 + 0.06 * Math.sin(this.clock * 2 * Math.PI * 0.23 + this.wander * 0.5)
    return 1 + depth * Math.sin(this.phase)
  }
  /** The frequency the flicker runs at now, in hertz. */
  get hertz() {
    return 7.5 + 1.5 * Math.sin(this.wander)
  }
}

/**
 * Light a finish through its own colours. The runtime glows the dials and the cab lining
 * evenly, which washes white figures into their black dials and flattens the cab at night.
 * This multiplies the glow by the painted colour, so the figures and needles light up and the
 * dial stays black, as on the prototype's lit gauges.
 */
function through(material: MeshStandardMaterial) {
  if (material.userData.through) return
  material.userData.through = true
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)
 totalEmissiveRadiance*=vColor.rgb;
#endif`,
    )
  }
  material.customProgramCacheKey = () => 'cab-glow'
  material.needsUpdate = true
}

/** The finishes of a steam engine's body and running gear that its fire lights at night. */
export const FIRELIT = ['Chassis', 'Alloy', 'Satin', 'Enamel'] as const
/** The ballast under the ashpan, below the `FireboxGlow` marker, where its light lands. */
const BED = 1.15

/** Where the fire is in the world, and how brightly it lights the engine. */
type Firelight = { fireAt: { value: Vector3 }; firelight: { value: Color } }

/**
 * Light one of the engine's own finishes from its fire: straight from the ashpan onto what
 * faces it, and back up from the glowing ballast onto the wheels, rods and skirts. This is
 * part of the finish, so it adds no light to the scene (plan 4.3) and works in Economy.
 */
function warm(material: MeshStandardMaterial, light: Firelight) {
  if (material.userData.warm) return
  material.userData.warm = true
  const { onBeforeCompile } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    Object.assign(shader.uniforms, light)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 fireAt,firelight;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
 if(firelight.r>0.){
  vec3 pan=(viewMatrix*vec4(fireAt,1.)).xyz+vViewPosition;
  vec3 bed=pan-(viewMatrix*vec4(0.,${BED.toFixed(2)},0.,0.)).xyz;
  float a=dot(pan,pan),b=dot(bed,bed);
  float direct=max(0.,dot(normal,pan)/sqrt(a))/(.8+a+.03*a*a);
  float bounce=pow(.5+.5*dot(normal,bed)/sqrt(b),3.)/(.6+b+.02*b*b);
  totalEmissiveRadiance+=(diffuseColor.rgb+.012)*firelight*(direct+2.2*bounce);
 }`,
      )
  }
  // The running gear also warps to the gauge, so it has a program of its own.
  const key = material.userData.gaugeWarp ? 'firelit-warped' : 'firelit'
  material.customProgramCacheKey = () => key
  material.needsUpdate = true
}

/** A soft round glow drawn once, for the ashpan's halo. */
function ember() {
  const size = 32
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5
    const y = (Math.floor(i / size) + 0.5) / size - 0.5
    pixels[4 * i + 3] = Math.round(255 * Math.max(0, 1 - 2 * Math.hypot(x, y)) ** 2)
  }
  const texture = new DataTexture(pixels, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const turn = new Quaternion()
const Z = new Vector3(0, 0, 1)

/** A cab fitting the runtime turns about its local z from the rest pose the model gives it. */
class Fitting {
  readonly node: Object3D
  private readonly rest: Quaternion
  constructor(node: Object3D) {
    this.node = node
    this.rest = node.quaternion.clone()
  }
  /** Turn by `angle` about the fitting's own z, from its rest pose. */
  set(angle: number) {
    this.node.quaternion.copy(this.rest).multiply(turn.setFromAxisAngle(Z, angle))
  }
  /** The angle it is turned through now, about its own z. */
  get angle() {
    const q = this.rest.clone().invert().multiply(this.node.quaternion)
    return 2 * Math.atan2(q.z, q.w)
  }
}

/** Ease `value` toward `target` at `rate` a second. */
const ease = (value: number, target: number, rate: number, dt: number) =>
  target + (value - target) * Math.exp(-rate * dt)

/**
 * The cab of an American engine (plan 2.4): the speedometer in miles an hour and the gauges
 * in psi, and on a steam engine the boiler gauge, the water glass, the reverser and brake
 * valve, and the fire. The Swiss cabs keep their km/h panel in `index.ts`.
 *
 * It drives the pivots the base file carries, never their meshes, so the needles and levers
 * of every detail level move together. The fire's own finish is looked up each frame, because
 * a detail level grafted later brings its own copy of it.
 */
export class AmericanCab {
  private readonly steam: boolean
  private readonly gauges: Partial<Record<Gauge, Fitting>> = {}
  private readonly throttle?: Fitting
  private readonly reverser?: Fitting
  private readonly brakeValve?: Fitting
  private readonly water?: Object3D
  private readonly paints: (finish: string) => MeshStandardMaterial[]
  private readonly flicker: Flicker
  private readonly halo?: Sprite
  private readonly pool?: InstancedMesh<PlaneGeometry, MeshBasicMaterial>
  private readonly ashpan?: Object3D
  private readonly firelight: Firelight = {
    fireAt: { value: new Vector3() },
    firelight: { value: new Color(0, 0, 0) },
  }
  private spill = 0
  private night = 0
  private boiler: number = BOILER.rest
  private brake?: number
  private lever = 0
  private valve = 0
  private speed = 0
  private surge = 0

  static fits(body: Object3D) {
    return !!body.getObjectByName('Speedometer') && !body.getObjectByName('ToggleP_Alloy')
  }

  constructor(
    body: Object3D,
    steam: boolean,
    paints: (finish: string) => MeshStandardMaterial[],
    seed = 0,
  ) {
    this.steam = steam
    this.paints = paints
    this.flicker = new Flicker(seed)
    for (const name of Object.keys(SCALES) as Gauge[]) {
      const node = body.getObjectByName(name)
      if (node) this.gauges[name] = new Fitting(node)
    }
    const fitting = (name: string) => {
      const node = body.getObjectByName(name)
      return node ? new Fitting(node) : undefined
    }
    this.throttle = fitting('Throttle')
    this.reverser = fitting('Reverser')
    this.brakeValve = fitting('BrakeValve')
    this.water = body.getObjectByName('WaterGlass')
    const ashpan = body.getObjectByName('FireboxGlow')
    this.ashpan = ashpan
    if (steam && ashpan) {
      this.halo = new Sprite(
        new SpriteMaterial({
          map: ember(),
          color: 0xff7a2c,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      this.halo.name = 'AshpanGlow'
      // The ashpan lights the ties and the frames below it: hang the halo down between the
      // wheels, where the boiler and cab do not hide it.
      this.halo.scale.set(3, 1.5, 1)
      this.halo.position.y = -0.6
      ashpan.add(this.halo)
      // The pool of firelight on the ties. It multiplies what is already drawn there, so the
      // ballast and ties show through it lit, and no light joins the scene.
      this.pool = new InstancedMesh(
        new PlaneGeometry(9.5, 7.6).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          map: this.halo.material.map,
          color: 0xff7a2c,
          transparent: true,
          premultipliedAlpha: true,
          blending: CustomBlending,
          blendSrc: DstColorFactor,
          blendDst: OneFactor,
          depthWrite: false,
          toneMapped: false,
          fog: false,
        }),
        LAYERS,
      )
      for (let i = 0; i < LAYERS; i++) this.pool.setMatrixAt(i, new Matrix4())
      this.pool.onBeforeRender = (renderer) => this.expose(!renderer.getRenderTarget())
      this.pool.name = 'AshpanPool'
      this.pool.position.y = 0.03 - ashpan.position.y
    }
    this.update({ direction: 1, speed: 0, throttle: 0, brake: false, lights: false }, 0)
  }

  /** How dark it is around the cab: night, or a tunnel. Lights the dials and the lining. */
  setNight(level: number) {
    this.night = clamp(level)
    for (const dials of this.paints('Instruments')) {
      through(dials)
      dials.emissiveIntensity = panelGlow(this.night)
    }
    for (const lining of this.paints('Interior')) {
      through(lining)
      lining.emissiveIntensity = liningGlow(this.night)
    }
  }

  /** The needle on one gauge, as a fraction of its scale. For tests and the review. */
  reading(gauge: Gauge) {
    const fitting = this.gauges[gauge]
    return fitting ? (0.75 - fitting.angle / Math.PI) / 1.5 : undefined
  }

  /**
   * Set the pool's strength for where it draws. A floating-point target takes it in one
   * layer. Economy draws straight to the screen, where one layer can at most double what is
   * there, so it lays several in the same draw call.
   */
  private expose(direct: boolean) {
    if (!this.pool) return
    this.pool.count = direct ? LAYERS : 1
    const strength = direct ? Math.min(1, this.spill / 26) : this.spill
    this.pool.material.color.setRGB(1, direct ? 0.2 : 0.36, direct ? 0.03 : 0.09)
    this.pool.material.color.multiplyScalar(strength)
  }

  update(train: Controls, dt: number) {
    const { direction, brake, throttle, speed } = train
    const power = brake ? 0 : clamp(throttle)
    const slowing = speed * direction < -0.02
    // The brake cylinder fills and releases with a short lag, as on the Swiss panel.
    const demand = brake ? 1 : slowing ? 0.71 : 0
    const old = this.brake ?? demand
    this.brake = demand + (old - demand) * Math.exp(-dt * (demand > old ? 4.6 : 2.8))
    const accel = dt > 0 ? (Math.abs(speed) - this.speed) / dt : 0
    this.speed = Math.abs(speed)
    const work = power * clamp(this.speed / 10)
    this.boiler = ease(this.boiler, BOILER.rest - BOILER.draw * work, 0.35, dt)
    this.surge = ease(this.surge, clamp(accel / 0.6, -1, 1), 1.5, dt)
    const notch = this.steam ? power : Math.round(power * NOTCHES) / NOTCHES
    this.lever = dt > 0 ? ease(this.lever, notch, 7, dt) : notch
    this.valve = dt > 0 ? ease(this.valve, demand, 8, dt) : demand

    const psi = {
      Speedometer: this.speed * MPH,
      BoilerGauge: this.boiler,
      BrakeGauge: AIR.service * this.brake,
      AirGauge: AIR.reservoir - AIR.drop * this.brake,
    }
    for (const [name, fitting] of Object.entries(this.gauges) as [Gauge, Fitting][])
      fitting.set(dial(psi[name] / SCALES[name]))
    this.throttle?.set(THROWS.throttle * this.lever)
    // Forward throws the reverser toward the boiler, about its z the other way from rest.
    this.reverser?.set(-THROWS.reverser * direction)
    this.brakeValve?.set(THROWS.brake * this.valve)
    if (this.water) this.water.scale.y = clamp(0.62 - 0.08 * work + 0.05 * this.surge, 0.2, 0.9)

    if (!this.steam) return
    const flicker = this.flicker.step(dt)
    for (const fire of this.paints('Firebox')) {
      fire.emissive.setHex(0xff6a1e)
      fire.emissiveIntensity = fireGlow(power, this.night, flicker)
    }
    if (!this.halo || !this.pool) return
    const glow = ashpanGlow(power, this.night, flicker)
    this.halo.material.opacity = glow
    // By day the ashpan's light is lost in the sun, so it costs nothing.
    this.halo.visible = glow > 0.05
    this.spill = ashpanSpill(glow, this.night)
    const { fireAt, firelight } = this.firelight
    this.ashpan?.getWorldPosition(fireAt.value)
    firelight.value.setRGB(1, 0.31, 0.055).multiplyScalar(engineLight(glow, this.night))
    for (const finish of FIRELIT)
      for (const material of this.paints(finish)) warm(material, this.firelight)
    if (this.spill < 0.3) this.pool.removeFromParent()
    else if (!this.pool.parent) this.halo.parent?.add(this.pool)
  }

  dispose() {
    this.pool?.geometry.dispose()
    this.pool?.dispose()
    this.pool?.material.dispose()
    this.pool?.removeFromParent()
    this.halo?.material.map?.dispose()
    this.halo?.material.dispose()
    this.halo?.removeFromParent()
  }
}
