import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  type Object3D,
  Points,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  type Vector3,
} from 'three'
import { STOCK, type Vehicle } from '../rail/types.ts'
import { BEATS_PER_TURN, beatPhase, DRIVER_RADIUS } from '../stock/beat.ts'
import { clamp, min, mix, random, smooth } from '../world/math.ts'
import type { Quality } from './camera-film.ts'
import { v } from './parts.ts'

/** Fall in world coordinates and wrap a distant shell around the moving lens.
 * The edge fade hides a wrapping particle, even in a stationary cab. */
function flurry() {
  const rng = random(1267)
  const positions = new Float32Array(3 * 8700)
  for (let i = 0; i < positions.length; i++) positions[i] = rng()
  const geo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      seconds: { value: 0 },
      density: { value: 1 },
      pixels: { value: 1 },
      night: { value: 0 },
    },
    vertexShader: `
 uniform float seconds,density,pixels;
 varying float opacity;
 void main(){
   float seed=fract(position.x*135.1+position.z*318.5);
   float wave=seconds*(.34+.18*seed)+100.*position.z;
   vec3 extent=vec3(115.,72.,115.);
   vec3 drift=vec3(.49*seconds+1.4*sin(wave),-(1.05+.84*seed)*seconds,.20*seconds+.52*cos(wave*1.3));
   vec3 offset=mod((position+.5)*extent+drift-cameraPosition,extent)-extent*.5;
   vec4 eye=viewMatrix*vec4(cameraPosition+offset,1.);
   float z=max(1.,-eye.z);
   gl_Position=projectionMatrix*eye;
   float sz=pixels*(.036+.047*seed)*projectionMatrix[1][1]/z;
   gl_PointSize=clamp(sz,1.25,8.);
   float edge=max(abs(offset.y)/36.,max(abs(offset.x),abs(offset.z))/57.5);
   opacity=density*(.26+seed*.49)*(1.-smoothstep(.82,1.,edge))*smoothstep(2.3,5.,z)*min(1.,sz*.76);
 }
 `,
    fragmentShader: `
 uniform float night;
 varying float opacity;
 void main(){
   vec2 p=gl_PointCoord-.5;
   float d=length(p*vec2(1.12,.94));
   float a=(1.-smoothstep(.08,.49,d))*opacity;
   if(a<.012)discard;
   gl_FragColor=vec4(mix(vec3(1.9,2.,2.08),vec3(.57,.66,.94),night),a);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }
 `,
  })
  return new Points(geo, mat)
}

/** Particles each steam engine's emitters hold at full quality. Economy halves them (plan 2.7.4). */
export const STEAM_CAPS = { stack: 96, cocks: 32, whistle: 16 } as const
/** A diesel keeps the 54 particles of No. 241's plume at every quality. */
export const DIESEL_CAP = 54
/** The most smoke and steam particles the whole scene holds at once. */
export const SCENE_CAP = 400
/** The widest a particle draws, in device pixels: on a phone or in Economy, and on a desktop. */
export const POINT_CAP = { small: 96, large: 256 } as const
/**
 * The size cap for this screen. Close to the lens it decides how full the smoke looks and how
 * many pixels it blends, so Auto steps it down with its adaptive resolution scale, from 256 px
 * at full scale to 96 px at the lowest (plan 2.7.4).
 */
export function pointCap(quality: Quality, phone: boolean, adaptive = 1) {
  const { small, large } = POINT_CAP
  if (phone || quality === 'economy') return small
  return Math.round(mix(small, large, clamp((adaptive - 0.65) / 0.35)))
}
/** How far a size cap lets the smoke open out: 0 at 96 px and 1 at 256 px. */
const opened = (cap: number) => clamp((cap - POINT_CAP.small) / (POINT_CAP.large - POINT_CAP.small))
/** No. 241's exhaust outlet in its body's coordinates, for a diesel with no `Exhaust` marker. */
export const FALLBACK_OUTLET: readonly [number, number, number] = [-0.406, 3.62, 0]
/** The cylinder cocks stay open for this many metres from a stand, then close over the next. */
export const COCKS_OPEN: readonly [number, number] = [11, 17]
/** How long one press of the whistle blows, as the sound does (plan 4.4). */
export const WHISTLE_SECONDS = 1.4

/** The light smoke and steam are seen in: the sky's sun, its hemisphere fill and the dark. */
export type Lighting = {
  night: number
  /** Toward the sun. */
  direction: Vector3
  sun: { color: Color; intensity: number }
  bounce: { color: Color; groundColor: Color; intensity: number }
}
/** How an engine works this frame. `travel` is the signed distance its wheels have rolled. */
export type Working = { speed: number; throttle: number; travel: number }
/** An engine as the weather sees it: its body, which carries the markers, and its kind. */
export type Engine = { body: Object3D; kind: Vehicle }

/** What the air is like this frame, the same for every emitter. */
type Air = {
  night: number
  wind: Vector3
  /** How far the size cap lets the plume open out: 0 at 96 px and 1 at 256 px. */
  fullness: number
}
/** One draw call of particles, as the scene budget and the sky see it. */
interface Emitter {
  readonly points: Points<BufferGeometry, ShaderMaterial>
  /** Slots it allocates, and slots it may use now. */
  readonly slots: number
  readonly active: number
  /** Particles alive now. */
  readonly count: number
  limit(slots: number): void
  light(light: Lighting, pixels: number, cap: number): void
}

/** How the particles of one emitter swell, fade, rise and drift once they leave it. */
type Style = {
  /** Diameter in metres at age t: start + swell (1 − e^(−t/tau)) + creep t. */
  start: number
  swell: number
  tau: number
  creep: number
  /** Fade in over this many seconds, and out over this share of each particle's life. */
  fadeIn: number
  fadeOut: readonly [number, number]
  /** How fast a particle's own motion settles into the wind, per second. */
  drag: number
  /** Buoyant rise in m/s², dying away over `liftTau` seconds. */
  lift: number
  liftTau: number
  /** How fast each puff drifts out of the line it left on, in m/s, so the plume breaks up. */
  swirl: number
  /** How torn its edge is as it leaves, from 0 for a full billow to 1 for wisps. Age tears it more. */
  torn: number
  /** How far it rolls over its life, in radians, one way or the other. */
  roll: number
  /** How fast the night glow of a particle dies away, in seconds. */
  cool: number
  /** Linear albedo of clean steam and of coal smoke, and the colour of the glow at night. */
  steam: number
  smoke: readonly [number, number, number]
  glow: readonly [number, number, number]
}

const STACK: Style = {
  start: 1.1,
  swell: 2.7,
  tau: 0.7,
  creep: 0.65,
  fadeIn: 0.03,
  fadeOut: [0.2, 1],
  drag: 2.6,
  lift: 1.2,
  liftTau: 3,
  swirl: 0.62,
  torn: 0.12,
  roll: 2.6,
  cool: 0.6,
  steam: 0.9,
  smoke: [0.04, 0.041, 0.045],
  glow: [0.8, 0.5, 0.3],
}
const COCKS: Style = {
  start: 0.22,
  swell: 1.9,
  tau: 0.45,
  creep: 0.7,
  fadeIn: 0.03,
  fadeOut: [0.15, 1],
  drag: 3.1,
  lift: 0.8,
  liftTau: 1,
  swirl: 0.5,
  torn: 0.62,
  roll: 2.2,
  cool: 0.8,
  steam: 0.9,
  smoke: [0.9, 0.9, 0.9],
  glow: [1.2, 0.95, 0.66],
}
const WHISTLE: Style = {
  start: 0.18,
  swell: 1.3,
  tau: 0.5,
  creep: 0.3,
  fadeIn: 0.04,
  fadeOut: [0.3, 1],
  drag: 2.5,
  lift: 1.1,
  liftTau: 1,
  swirl: 0.3,
  torn: 0.4,
  roll: 2,
  cool: 0.7,
  steam: 0.92,
  smoke: [0.92, 0.92, 0.92],
  glow: [1.1, 0.85, 0.6],
}
/** A road diesel's exhaust: thrown up hard, dark while it works and gone soon after. */
const TURBO: Style = {
  start: 0.45,
  swell: 1.5,
  tau: 0.7,
  creep: 0.75,
  fadeIn: 0.02,
  fadeOut: [0.1, 1],
  drag: 2.2,
  lift: 1.1,
  liftTau: 1.5,
  swirl: 0.4,
  torn: 0.1,
  roll: 2.2,
  cool: 0.5,
  steam: 0.42,
  smoke: [0.05, 0.048, 0.048],
  glow: [0.5, 0.42, 0.34],
}

const vertexShader = /* glsl */ `
attribute vec4 look;
attribute vec4 form;
uniform float pixels,cap,torn,wear;
uniform vec3 sunward;
varying vec4 vLook;
varying vec2 vTurn;
varying vec3 vNoise;
varying vec3 vSun;
varying float vScatter;
varying float vTorn;
#include <fog_pars_vertex>
void main(){
  vLook=look;
  // form: a seed, the angle it has rolled through, its age in seconds and its share of life.
  vTurn=vec2(cos(form.y),sin(form.y));
  if(look.y<=0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
  vec4 mvPosition=modelViewMatrix*vec4(position,1.);
  float z=max(.3,-mvPosition.z);
  float px=pixels*projectionMatrix[1][1]*.5*look.x/z;
  // Close to the lens the cap would draw every puff one size, so each has a cap of its own.
  float size=clamp(px,1.,cap*(.82+.18*fract(form.x*7.3)));
  gl_PointSize=size;
  gl_Position=projectionMatrix*mvPosition;
  // A puff is a ball, not a card: test its depth part of the way toward the lens, so ballast
  // and rails it rolls over do not slice it along a line.
  float ball=min(.32*look.x*min(1.,size/px),.5*z);
  vec4 front=projectionMatrix*(mvPosition+vec4(0.,0.,ball,0.));
  gl_Position.z=front.z/front.w*gl_Position.w;
  // A puff below a pixel stays as faint as its true coverage, and one at the lens fades away.
  vLook.y*=min(1.,px)*smoothstep(.6,2.4,z);
  // Its billows keep about one size in the world, so a puff shows more of them as it swells.
  vNoise=vec3(form.x*vec2(61.,83.),clamp(.8+.4*look.x,1.1,2.5));
  vNoise.xy+=form.z*vec2(.11,-.23);
  vTorn=torn+(1.-torn)*wear*form.w;
  vSun=normalize((viewMatrix*vec4(sunward,0.)).xyz);
  // Steam scatters forward: a puff between the eye and the sun glows (Henyey-Greenstein).
  float mu=dot(vSun,normalize(mvPosition.xyz));
  vScatter=.84/pow(1.16-.8*mu,1.5);
  #include <fog_vertex>
}`

const fragmentShader = /* glsl */ `
uniform vec3 steam,smoke,glow,sunlight,skylight,groundlight;
varying vec4 vLook;
varying vec2 vTurn;
varying vec3 vNoise;
varying vec3 vSun;
varying float vScatter;
varying float vTorn;
#include <fog_pars_fragment>
float hash(vec2 p){
  vec3 q=fract(p.xyx*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float value(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
const mat2 twist=mat2(1.62,1.18,-1.18,1.62);
float billow(vec2 p){
  float n=.58*value(p);
  p=twist*p+7.3;
  n+=.28*value(p);
  p=twist*p+3.1;
  return n+.14*value(p);
}
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  p.y=-p.y;
  float d=length(p);
  if(d>=1.)discard;
  // The billows roll with the puff. The light does not, so the lit side stays sunward.
  mat2 roll=mat2(vTurn.x,-vTurn.y,vTurn.y,vTurn.x);
  vec2 q=roll*p*vNoise.z+vNoise.xy;
  float n=billow(q);
  // Noise eats in from the rim, and further in as the puff ages, until only wisps are left.
  float cover=smoothstep(0.,.5,1.45*(1.-d)-(1.-n)*(.42+1.25*vTorn));
  float alpha=vLook.y*cover;
  if(alpha<.003)discard;
  // Thicker smoke toward the sun shades this point, so each billow has a lit and a dark side.
  float toward=billow(q+roll*vSun.xy*.55);
  float relief=n-toward;
  vec3 ball=vec3(p,sqrt(max(0.,1.-d*d)));
  float lit=clamp(.42+.5*dot(ball,vSun)+2.1*relief,0.,1.);
  float rise=clamp(.5+.42*ball.y+1.3*(n-.5),0.,1.);
  // Coal smoke and clean steam leave together and never quite mix.
  float soot=clamp(vLook.z+1.1*(.5-n)*vLook.z,0.,1.);
  vec3 albedo=mix(steam,smoke,soot);
  float thin=1.-cover;
  // Light scatters many times inside a cloud, which pales the sun's colour and fills the
  // shaded side with sky.
  vec3 pale=mix(sunlight,vec3(dot(sunlight,vec3(.3,.5,.2))),.45);
  vec3 sun=pale*(.95*lit*lit+vScatter*(.05+.55*thin)*(1.-.7*soot));
  vec3 sky=2.1*mix(mix(groundlight,skylight,.5),skylight,rise)*(.5+.5*rise);
  vec3 fire=glow*vLook.w*(.2+1.25*(1.-rise));
  gl_FragColor=vec4(albedo*(sun+sky)*.3183+fire,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** What one new particle carries out of its emitter. */
type Puff = {
  at: Vector3
  velocity: Vector3
  /** Seconds since it left, for a puff that left part way through the frame. */
  age: number
  life: number
  alpha: number
  /** 0 for clean steam, 1 for coal smoke. */
  soot: number
  /** How brightly the fire or lamps light it, at night. */
  heat: number
  /** Its size against the style's. */
  scale: number
}

/** The puff being sent out. `emit` copies it, so one serves every puff of every engine. */
const puff: Puff = { at: v(), velocity: v(), age: 0, life: 1, alpha: 1, soot: 0, heat: 0, scale: 1 }

/**
 * One emitter: a ring of particles simulated on the CPU and drawn as a single `Points` call
 * with a procedural disc and no texture (plan 2.7.4). The scene budget sets how many of its
 * slots it may use, and the draw range follows.
 */
class Cloud implements Emitter {
  readonly points: Points<BufferGeometry, ShaderMaterial>
  /** Slots this emitter allocates: its cap at full quality. */
  readonly slots: number
  /** Slots it may use now, after the quality and the scene budget. */
  active: number
  private cursor = 0
  private live = 0
  private readonly velocity: Float32Array
  private readonly age: Float32Array
  private readonly life: Float32Array
  private readonly alpha: Float32Array
  private readonly soot: Float32Array
  private readonly heat: Float32Array
  private readonly scale: Float32Array
  private readonly position: Float32BufferAttribute
  private readonly look: Float32BufferAttribute
  private readonly form: Float32BufferAttribute
  private readonly spin: Float32Array
  private readonly style: Style
  private readonly rng: () => number
  private readonly wind = v()
  private clock = 0
  /** How far its puffs may stray: capped small they stay in line, so they still overlap. */
  private stray = 0.22

  constructor(name: string, slots: number, style: Style, rng: () => number) {
    this.slots = this.active = slots
    this.style = style
    this.rng = rng
    this.velocity = new Float32Array(3 * slots)
    this.age = new Float32Array(slots).fill(Number.POSITIVE_INFINITY)
    this.life = new Float32Array(slots).fill(1)
    this.alpha = new Float32Array(slots)
    this.soot = new Float32Array(slots)
    this.heat = new Float32Array(slots)
    this.scale = new Float32Array(slots).fill(1)
    this.position = new Float32BufferAttribute(new Float32Array(3 * slots), 3)
    this.look = new Float32BufferAttribute(new Float32Array(4 * slots), 4)
    this.form = new Float32BufferAttribute(new Float32Array(4 * slots), 4)
    this.spin = new Float32Array(slots)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('look', this.look)
    geometry.setAttribute('form', this.form)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          pixels: { value: 1 },
          cap: { value: POINT_CAP.small },
          torn: { value: style.torn },
          wear: { value: 0.72 },
          sunward: { value: v(0, 1, 0) },
          steam: { value: new Color().setScalar(style.steam) },
          smoke: { value: new Color(...style.smoke) },
          glow: { value: new Color(...style.glow) },
          sunlight: { value: new Color(3, 3, 3) },
          skylight: { value: new Color(1, 1, 1) },
          groundlight: { value: new Color(0.5, 0.5, 0.5) },
        },
      ]),
      vertexShader,
      fragmentShader,
    })
    this.points = new Points(geometry, material)
    this.points.name = name
    this.points.frustumCulled = false
    this.points.visible = false
    geometry.setDrawRange(0, slots)
  }

  /** Particles alive now. */
  get count() {
    return this.live
  }

  /** The longest life a particle may have at `rate` a second, so the ring never cuts one short. */
  fit(rate: number, life: number) {
    return rate > 0 ? min(life, (0.92 * this.active) / rate) : life
  }

  /** Use at most `slots` slots. Particles beyond them stop drawing at once. */
  limit(slots: number) {
    const next = Math.max(0, min(this.slots, Math.floor(slots)))
    if (next === this.active) return
    this.active = next
    this.cursor %= Math.max(1, next)
    for (let i = next; i < this.slots; i++) this.age[i] = Number.POSITIVE_INFINITY
    this.points.geometry.setDrawRange(0, next)
  }

  emit(puff: Puff) {
    if (this.active === 0) return
    const i = this.cursor
    this.cursor = (i + 1) % this.active
    this.position.setXYZ(i, puff.at.x, puff.at.y, puff.at.z)
    this.velocity[3 * i] = puff.velocity.x
    this.velocity[3 * i + 1] = puff.velocity.y
    this.velocity[3 * i + 2] = puff.velocity.z
    this.age[i] = 0
    this.life[i] = puff.life
    this.alpha[i] = puff.alpha
    this.soot[i] = puff.soot
    this.heat[i] = puff.heat
    this.scale[i] = puff.scale * (0.7 + 0.6 * this.rng())
    this.spin[i] = this.style.roll * (this.rng() - 0.5) * 2
    this.form.setXYZW(i, this.rng(), 2 * Math.PI * this.rng(), 0, 0)
    // A puff that left part way through the frame has already travelled for that long.
    if (puff.age > 0) this.advance(i, puff.age, this.wind, this.clock)
    if (this.paint(i)) {
      this.live++
      this.points.visible = true
    }
    this.position.needsUpdate = true
    this.look.needsUpdate = true
    this.form.needsUpdate = true
  }

  /** Move every particle on by `dt` in `wind`, and write what the GPU draws. */
  step(dt: number, wind: Vector3) {
    this.wind.copy(wind)
    this.clock += dt
    this.live = 0
    for (let i = 0; i < this.active; i++) {
      if (dt > 0 && this.age[i] < this.life[i]) this.advance(i, dt, wind, this.clock)
      if (this.paint(i)) this.live++
    }
    this.position.needsUpdate = true
    this.look.needsUpdate = true
    this.form.needsUpdate = true
    this.points.visible = this.live > 0
  }

  /** Write what the GPU draws for slot `i`: its size, opacity, soot and glow. False if dead. */
  private paint(i: number) {
    const t = this.age[i]
    const life = this.life[i]
    if (!(t < life)) {
      this.look.setXYZW(i, 0, 0, 0, 0)
      return false
    }
    const { style } = this
    const size =
      this.scale[i] * (style.start + style.swell * (1 - Math.exp(-t / style.tau)) + style.creep * t)
    const fade =
      (style.fadeIn > 0 ? smooth(0, style.fadeIn, t) : 1) *
      (1 - smooth(style.fadeOut[0] * life, style.fadeOut[1] * life, t))
    this.form.setZ(i, t)
    this.form.setW(i, t / life)
    this.look.setXYZW(
      i,
      size,
      this.alpha[i] * fade,
      this.soot[i],
      // The fire lights a puff as it leaves; the lamps and windows of the train light the rest.
      this.heat[i] * (0.07 + 0.93 * Math.exp(-t / style.cool)),
    )
    return true
  }

  private advance(i: number, dt: number, wind: Vector3, clock: number) {
    const { style, velocity: u } = this
    const t = this.age[i]
    const settle = 1 - Math.exp(-style.drag * dt)
    const rise =
      style.lift *
      style.liftTau *
      (Math.exp(-t / style.liftTau) - Math.exp(-(t + dt) / style.liftTau))
    u[3 * i] += (wind.x - u[3 * i]) * settle
    u[3 * i + 1] += (wind.y - u[3 * i + 1]) * settle + rise
    u[3 * i + 2] += (wind.z - u[3 * i + 2]) * settle
    // Each puff leaves the line of the plume on a heading of its own, slowly at first, with a
    // sway on top, so an old plume opens up and drifts apart.
    const heading = this.form.getX(i) * 40
    const swirl = style.swirl * this.stray
    const drift = swirl * (1 - Math.exp(-0.9 * t))
    const sway = 0.35 * swirl
    this.position.setXYZ(
      i,
      this.position.getX(i) +
        dt * (u[3 * i] + drift * Math.sin(heading) + sway * Math.sin(2.6 * clock + heading)),
      this.position.getY(i) + dt * (u[3 * i + 1] + drift * Math.sin(1.7 * heading)),
      this.position.getZ(i) +
        dt * (u[3 * i + 2] + drift * Math.cos(heading) + sway * Math.cos(2.1 * clock + heading)),
    )
    this.age[i] = t + dt
    // It rolls quickly as it leaves and slows as it spreads.
    this.form.setY(
      i,
      this.form.getY(i) + this.spin[i] * (Math.exp(-t / 1.4) - Math.exp(-(t + dt) / 1.4)),
    )
  }

  /** Follow the scene's light. */
  light(light: Lighting, pixels: number, cap: number) {
    const u = this.points.material.uniforms
    const open = opened(cap)
    this.stray = mix(0.22, 1, open)
    u.wear.value = mix(0.72, 0.95, open)
    u.pixels.value = pixels
    u.cap.value = cap
    u.sunward.value.copy(light.direction)
    u.sunlight.value.copy(light.sun.color).multiplyScalar(light.sun.intensity)
    u.skylight.value.copy(light.bounce.color).multiplyScalar(light.bounce.intensity)
    u.groundlight.value.copy(light.bounce.groundColor).multiplyScalar(light.bounce.intensity)
  }
}

const ahead = v()
const up = v()
const side = v()
const vent = v()

/** The body's axes in the world: toward the nose, up and to the right. */
function axes(body: Object3D) {
  body.updateWorldMatrix(true, false)
  ahead.setFromMatrixColumn(body.matrixWorld, 0).normalize()
  up.setFromMatrixColumn(body.matrixWorld, 1).normalize()
  side.setFromMatrixColumn(body.matrixWorld, 2).normalize()
}

/**
 * Where an outlet is in the world and how it moves, measured from frame to frame. An engine
 * coupled facing backwards, or on a curve, then trails its smoke the right way.
 */
class Outlet {
  readonly at = v()
  readonly motion = v()
  private readonly last = v()
  private known = false
  /** Take the outlet's place this frame, already written to `at`. */
  track(dt: number) {
    if (this.known && dt > 0)
      this.motion.subVectors(this.at, this.last).divideScalar(dt).clampLength(0, 40)
    this.last.copy(this.at)
    this.known = true
  }
}

/** Beats a second at `speed`, from the same travel and driver radius the wheels use. */
export function beatRate(speed: number, radius = DRIVER_RADIUS) {
  return (Math.abs(speed) * BEATS_PER_TURN) / (2 * Math.PI * radius)
}

/**
 * A steam engine's smoke and steam: the stack puffing on the exhaust beats, the cylinder
 * cocks blowing as it starts off, and the whistle. Each comes from its marker on the body,
 * which every detail level shares, so the emitters follow whichever level is drawn.
 */
class Steam {
  readonly stack: Cloud
  readonly cocks: Cloud
  readonly whistle: Cloud
  readonly clouds: readonly Cloud[]
  private readonly chimney?: Object3D
  private readonly cockR?: Object3D
  private readonly cockL?: Object3D
  private readonly pipe?: Object3D
  private readonly rng: () => number
  private beat?: number
  private readonly mouth = new Outlet()
  private blowing = 0
  private wisp = 0
  private dribble = 0
  private hiss = 0
  private hissing = 0
  /** Metres rolled since the engine last stood. */
  private rolled = 0

  constructor(body: Object3D, rng: () => number) {
    this.rng = rng
    this.chimney = body.getObjectByName('Stack')
    this.cockR = body.getObjectByName('CockR')
    this.cockL = body.getObjectByName('CockL')
    this.pipe = body.getObjectByName('Whistle')
    this.stack = new Cloud('stack', STEAM_CAPS.stack, STACK, rng)
    this.cocks = new Cloud('cocks', STEAM_CAPS.cocks, COCKS, rng)
    this.whistle = new Cloud('whistle', STEAM_CAPS.whistle, WHISTLE, rng)
    this.clouds = [this.stack, this.cocks, this.whistle]
  }

  /** One press of the whistle. */
  blow() {
    // The first puff leaves on the next frame, so the steam answers the press at once.
    if (this.blowing <= 0) this.hissing = 1
    this.blowing = WHISTLE_SECONDS
  }

  /** A little scatter added to `target`, in metres or m/s. */
  private scatter(target: Vector3, amount: number) {
    return target.set(
      target.x + (this.rng() - 0.5) * 2 * amount,
      target.y + (this.rng() - 0.5) * 2 * amount,
      target.z + (this.rng() - 0.5) * 2 * amount,
    )
  }

  step(body: Object3D, dt: number, run: Working, { night, wind, fullness }: Air) {
    for (const cloud of this.clouds) cloud.step(dt, wind)
    const phase = beatPhase(run.travel)
    const beat = Math.floor(phase)
    const passed = this.beat === undefined ? 0 : min(4, Math.abs(beat - this.beat))
    this.beat = beat
    axes(body)
    // The engine's own motion, from where its stack was a frame ago.
    ;(this.chimney ?? body).getWorldPosition(this.mouth.at)
    this.mouth.track(dt)
    const { at: mouth, motion } = this.mouth
    if (dt <= 0) return
    const speed = Math.abs(run.speed)
    const throttle = clamp(run.throttle)
    const working = throttle > 0.02
    const rate = beatRate(run.speed)
    if (this.chimney) {
      // Exhaust: a puff on every beat while steam is admitted. Slow beats are big ones.
      if (working && passed > 0) {
        // Enough puffs to a beat to fill the emitter in under three seconds, so the plume
        // is one billowing body near the engine rather than a string of beads behind it. In
        // Economy it holds half the puffs, so the plume is shorter and stays as close.
        const span = 1.2 + this.stack.active / 68
        const each = clamp(Math.round((0.9 * this.stack.active) / (span * rate)), 1, 6)
        const life = this.stack.fit(rate * each, 4.5)
        // Slow beats are separate chuffs. Quick ones run together, but each still leaves as a
        // head of its own, so the plume rolls in lumps instead of drawing out into a tube.
        const spread = clamp((rate - 1.5) / 6, 0.15, mix(0.95, 0.55, fullness)) / Math.max(rate, 0.1)
        const column = smooth(6, 2, rate)
        // Hard work at low speed tears coal off the grate: more smoke, blacker and thrown higher.
        const work = throttle * (1 - 0.3 * smooth(10, 24, speed))
        for (let j = 0; j < passed; j++) {
          const boundary = run.speed >= 0 ? beat - j : beat + 1 + j
          const since = min(dt, Math.abs(phase - boundary) / Math.max(rate, 1e-3))
          // No two beats are alike, and alternate ones are stronger.
          const force = ((beat - j) % 2 === 0 ? 1.08 : 0.92) * (0.8 + 0.4 * this.rng())
          const dirt = 0.36 * (this.rng() - 0.5)
          for (let k = 0; k < each; k++) {
            const late = since + (spread * k) / each
            // Where the size cap holds the puffs small they keep near one line, so they overlap.
            // Where it does not, some climb and some lie low, and the plume has depth.
            const climb = mix(0.84 + 0.16 * this.rng(), 0.5 + 0.7 * this.rng(), fullness)
            const lift = (4 + 6 * work) * force * (climb - 0.4 * column * (1 - k / each))
            puff.at.copy(mouth).addScaledVector(up, 0.1).addScaledVector(motion, -late)
            this.scatter(puff.at, 0.12)
            puff.velocity.copy(motion).multiplyScalar(0.45).addScaledVector(up, lift)
            this.scatter(puff.velocity, 0.45 + 0.5 * column + 0.4 * fullness)
            puff.age = late
            puff.life = life * (0.8 + 0.2 * this.rng())
            puff.alpha = clamp((0.32 + 0.68 * work) * (0.75 + 0.5 * this.rng()))
            puff.soot = clamp(0.06 + 0.98 * work ** 1.6 + dirt + 0.24 * (this.rng() - 0.5))
            puff.heat = night * (0.2 + 0.4 * throttle)
            puff.scale = (0.78 + 0.46 * work) * force
            this.stack.emit(puff)
          }
        }
      }
      // The blower keeps a thin wisp at the stack while the engine stands or drifts.
      if (!working || speed < 0.3) {
        this.wisp += dt * 2.2
        const life = this.stack.fit(2.2, 3.6)
        while (this.wisp >= 1) {
          this.wisp--
          puff.at.copy(mouth).addScaledVector(up, 0.2)
          puff.velocity.copy(motion).multiplyScalar(0.3)
          puff.velocity.addScaledVector(up, 1.3 + 0.4 * this.rng())
          this.scatter(puff.velocity, 0.2)
          puff.age = 0
          puff.life = life
          puff.alpha = 0.085
          puff.soot = 0.12
          puff.heat = 0.12 * night
          puff.scale = 0.55
          this.stack.emit(puff)
        }
      }
    }
    // The cylinder cocks blow as the engine starts off, a jet from one side on each beat and
    // a hiss between, for its first couple of driver turns from a stand.
    if (speed < 0.05) this.rolled = 0
    else this.rolled += speed * dt
    const open = working ? smooth(COCKS_OPEN[1], COCKS_OPEN[0], this.rolled) * smooth(8, 5, speed) : 0
    if (open > 0.05) {
      for (let j = 0; j < passed; j++) this.cock((beat - j) % 2 === 0, 5, 7, 0.75 * open, night)
      this.dribble += dt * 12 * open
      while (this.dribble >= 1) {
        this.dribble--
        this.hiss++
        this.cock(this.hiss % 2 === 0, 1, 4, 0.55 * open, night)
      }
    }
    // The whistle blows for as long as the press lasts.
    if (this.blowing > 0 && this.pipe) {
      this.blowing -= dt
      const life = this.whistle.fit(9, 1.6)
      this.hissing += dt * 9
      while (this.hissing >= 1) {
        this.hissing--
        this.pipe.getWorldPosition(puff.at).addScaledVector(up, 0.08)
        puff.velocity.copy(motion).multiplyScalar(0.6)
        puff.velocity.addScaledVector(up, 4.5).addScaledVector(ahead, 0.6)
        this.scatter(puff.velocity, 0.45)
        puff.age = 0
        puff.life = life
        puff.alpha = 0.65
        puff.soot = 0
        puff.heat = 0.3 * night
        puff.scale = 1
        this.whistle.emit(puff)
      }
    }
  }

  /** A burst from one cylinder cock, out to its side and forward. */
  private cock(right: boolean, count: number, speed: number, alpha: number, night: number) {
    const outlet = right ? this.cockR : this.cockL
    if (!outlet) return
    const out = right ? 1 : -1
    const life = this.cocks.fit(22, 1.35)
    for (let k = 0; k < count; k++) {
      // A burst is a jet: some of it is thrown clear and some hangs at the cylinder.
      const reach = count > 1 ? 0.35 + (0.95 * (k + this.rng())) / count : 0.8 + 0.4 * this.rng()
      outlet.getWorldPosition(puff.at).addScaledVector(side, 0.1 * out)
      puff.velocity
        .copy(this.mouth.motion)
        .multiplyScalar(0.7)
        .addScaledVector(side, out * speed * reach)
        .addScaledVector(ahead, 1.2 + 1.4 * this.rng())
        .addScaledVector(up, -0.3 + 0.5 * this.rng())
      this.scatter(puff.velocity, 0.6)
      puff.age = 0.02 * k
      puff.life = life * (0.7 + 0.3 * this.rng())
      puff.alpha = alpha * (0.55 + 0.6 * this.rng())
      puff.soot = 0
      puff.heat = 0.35 * night
      puff.scale = 0.75 + 0.4 * reach
      this.cocks.emit(puff)
    }
  }
}

/** A road diesel's plume: a haze from its `Exhaust` marker that darkens as it works. */
class Diesel {
  readonly cloud: Cloud
  readonly clouds: readonly Cloud[]
  private readonly outlet: Object3D
  private readonly rng: () => number
  private readonly pipe = new Outlet()
  private phase = 0

  constructor(outlet: Object3D, rng: () => number) {
    this.rng = rng
    this.outlet = outlet
    this.cloud = new Cloud('exhaust', DIESEL_CAP, TURBO, rng)
    this.clouds = [this.cloud]
  }

  step(body: Object3D, dt: number, run: Working, { night, wind }: Air) {
    const k = clamp(Math.abs(run.speed) / 14)
    const throttle = clamp(run.throttle)
    this.cloud.step(dt, wind)
    this.phase += dt * (9 + 14 * k)
    axes(body)
    const { at: vent, motion } = this.pipe
    this.outlet.getWorldPosition(vent)
    this.pipe.track(dt)
    const life = this.cloud.fit(9 + 14 * k, 2.4)
    while (this.phase >= 1) {
      puff.at.copy(vent).addScaledVector(up, 0.037 * this.phase)
      puff.velocity.copy(motion).multiplyScalar(0.5)
      puff.velocity.addScaledVector(up, 2 + 4 * throttle + 0.8 * this.rng())
      puff.age = 0
      puff.life = life * (0.75 + 0.25 * this.rng())
      puff.alpha = (0.1 + 0.42 * throttle) * (0.7 + 0.6 * this.rng())
      puff.soot = clamp(0.3 + 0.6 * throttle + 0.3 * (this.rng() - 0.5))
      puff.heat = 0.3 * night * throttle
      puff.scale = 0.8 + 0.35 * throttle
      this.cloud.emit(puff)
      this.phase--
    }
  }
}

/**
 * No. 241's plume, for a diesel with no `Exhaust` marker: tiny dissipating pulses from the
 * outlet on its body. The Swiss trains keep the look they have always had, so its size, cap,
 * fade, colour and motion are its own and share nothing with the smoke above.
 */
class Pulses implements Emitter {
  readonly points: Points<BufferGeometry, ShaderMaterial>
  readonly clouds: readonly Emitter[] = [this]
  readonly slots = DIESEL_CAP
  active = DIESEL_CAP
  private readonly position = new Float32BufferAttribute(new Float32Array(3 * DIESEL_CAP), 3)
  private readonly age = new Float32BufferAttribute(new Float32Array(DIESEL_CAP).fill(4), 1)
  private cursor = 0
  private phase = 0

  constructor() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('age', this.age)
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixels: { value: 1 }, night: { value: 0 }, load: { value: 0 } },
      vertexShader: `
 attribute float age;
 uniform float pixels,load;
 varying float opacity;
 void main(){
  vec4 eye=modelViewMatrix*vec4(position,1.);
  float z=max(1.,-eye.z);
  float seed=fract(float(gl_VertexID)*.6180339);
  gl_Position=projectionMatrix*eye;
  gl_PointSize=clamp(pixels*projectionMatrix[1][1]*(.17+age*(.66+.55*seed))/z,1.,130.);
  opacity=(1.-smoothstep(.12,1.92,age))*(.066+.13*load)*smoothstep(1.4,4.,z);
 }
 `,
      fragmentShader: `
 uniform float night;
 varying float opacity;
 void main(){
  float f=max(0.,1.-2.*length(gl_PointCoord-.5));
  float a=opacity*f*f*(3.-2.*f);
  if(a<.002)discard;
  gl_FragColor=vec4(mix(vec3(.51,.48,.44),vec3(.095,.109,.14),night),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }
 `,
    })
    this.points = new Points(geometry, material)
    this.points.name = 'pulses'
    this.points.frustumCulled = false
  }

  get count() {
    let live = 0
    for (let i = 0; i < this.active; i++) if (this.age.getX(i) < 1.92) live++
    return live
  }

  limit(slots: number) {
    this.active = Math.max(0, min(this.slots, Math.floor(slots)))
    this.cursor %= Math.max(1, this.active)
    this.points.geometry.setDrawRange(0, this.active)
  }

  light(light: Lighting, pixels: number) {
    const u = this.points.material.uniforms
    u.night.value = light.night
    u.pixels.value = pixels
  }

  step(body: Object3D, dt: number, run: Working) {
    const { position, age } = this
    const k = clamp(Math.abs(run.speed) / 14)
    this.points.material.uniforms.load.value = clamp(0.4 * run.throttle + 0.6 * k)
    for (let i = 0; i < this.active; i++) {
      const t = age.getX(i) + dt
      if (t > 2.4) continue
      age.setX(i, t)
      position.setXYZ(
        i,
        position.getX(i) + dt * (0.55 + 0.28 * Math.sin(t * 4 + i)),
        position.getY(i) + dt * (1.04 + 0.5 * k + 0.28 * Math.sin(i)),
        position.getZ(i) + dt * 0.45 * Math.cos(i + t * 3),
      )
    }
    this.phase += dt * (9 + 14 * k)
    if (this.phase >= 1) {
      body.localToWorld(vent.set(...FALLBACK_OUTLET))
      while (this.phase >= 1) {
        if (this.active > 0) {
          age.setX(this.cursor, 0)
          position.setXYZ(this.cursor, vent.x, vent.y + 0.037 * this.phase, vent.z)
          this.cursor = (this.cursor + 1) % this.active
        }
        this.phase--
      }
    }
    position.needsUpdate = age.needsUpdate = true
  }
}

type Exhaust = Steam | Diesel | Pulses

/**
 * Whether the car at a place in its train smokes. Every American engine does, wherever it is
 * coupled. On the Swiss trains only a diesel at the head ever has.
 */
export const smokes = (kind: Vehicle, place: number) =>
  STOCK[kind].role === 'locomotive' && (place === 0 || STOCK[kind].gauge === 'standard')

export class Weather {
  readonly root = new Group()
  private snow?: ReturnType<typeof flurry>
  private readonly engines = new Map<Object3D, Exhaust | undefined>()
  /** Every emitter, in the order it appeared, which is the order the budget serves them. */
  private readonly clouds: Emitter[] = []
  private readonly rng = random(917)
  /** The night, a light breeze across the board in m/s, and how far smoke may open out. */
  private readonly air: Air = { night: 0, wind: v(0.5, 0, 0.22), fullness: 0 }
  private quality: Quality = 'auto'
  constructor(winter: boolean) {
    if (winter) {
      this.snow = flurry()
      this.snow.frustumCulled = false
      this.root.add(this.snow)
    }
  }

  /** Smoke and steam for one engine this frame, from the markers on its body. */
  engine(car: Engine, dt: number, run: Working) {
    this.exhaust(car)?.step(car.body, min(0.15, dt), run, this.air)
  }

  /** One press of the whistle on an engine that has one. */
  whistle(car: Engine) {
    const item = this.exhaust(car)
    if (item instanceof Steam) item.blow()
  }

  /** Particles alive now, and the most the emitters may hold at this quality. */
  get particles() {
    let live = 0,
      allowed = 0
    for (const cloud of this.clouds) {
      live += cloud.count
      allowed += cloud.active
    }
    return { live, allowed }
  }

  private exhaust(car: Engine) {
    if (this.engines.has(car.body)) return this.engines.get(car.body)
    const voice = STOCK[car.kind].voice
    let item: Exhaust | undefined
    if (voice === 'steam') item = new Steam(car.body, this.rng)
    else if (voice === 'diesel' || voice === 'chime') {
      const outlet = car.body.getObjectByName('Exhaust')
      item = outlet ? new Diesel(outlet, this.rng) : new Pulses()
    }
    this.engines.set(car.body, item)
    if (item) {
      for (const cloud of item.clouds) {
        this.clouds.push(cloud)
        this.root.add(cloud.points)
      }
      this.allot()
    }
    return item
  }

  /**
   * Hand out the scene's particles. Economy halves a steam engine's emitters, a diesel keeps
   * its 54, and once the scene holds 400 the emitters that appeared last get what is left.
   */
  private allot() {
    let left = SCENE_CAP
    for (const cloud of this.clouds) {
      const cap =
        this.quality === 'economy' && cloud.slots !== DIESEL_CAP ? cloud.slots / 2 : cloud.slots
      const slots = min(cap, left)
      cloud.limit(slots)
      left -= slots
    }
  }

  frame(
    seconds: number,
    light: Lighting,
    pixels: number,
    density: number,
    quality: Quality = 'auto',
    cap: number = POINT_CAP.small,
  ) {
    this.air.night = light.night
    this.air.fullness = opened(cap)
    if (quality !== this.quality) {
      this.quality = quality
      this.allot()
    }
    if (this.snow) {
      this.snow.visible = density > 0.02
      const u = this.snow.material.uniforms
      u.seconds.value = seconds
      u.density.value = density
      u.pixels.value = pixels
      u.night.value = light.night
    }
    for (const cloud of this.clouds) cloud.light(light, pixels, cap)
  }
  dispose() {
    this.root.removeFromParent()
    for (const layer of this.root.children) {
      if (layer instanceof Points) {
        layer.geometry.dispose()
        layer.material.dispose()
      }
    }
    this.engines.clear()
    this.clouds.length = 0
  }
}
