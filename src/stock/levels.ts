import { Frustum, Matrix4, type PerspectiveCamera, Sphere, Vector3 } from 'three'
import { STOCK } from '../rail/types.ts'
import type { Quality } from '../view/camera-film.ts'
import {
  type Cost,
  fetchDetail,
  LEVELS,
  type Level,
  needsDetail,
  type VehicleModel,
} from './index.ts'

// The level picker (plan 2.7.2). Once a frame, after the poses and the camera, every car picks
// full, middle or far detail from its size on screen, within what the setting and the device
// allow and the whole scene can hold. It never switches part of a car, and it holds a car on
// a level long enough that a switch is never a flicker.

/** Size on screen, in device pixels, from which a car draws full detail. */
export const FULL_SIZE = 520
/** Size on screen, in device pixels, from which a car draws middle detail rather than far. */
export const MIDDLE_SIZE = 110
/** A car moves finer at this many times a threshold, and coarser at the threshold over it. */
export const HYSTERESIS = 1.1
/** Seconds a car on screen keeps a level before it may change again. */
export const HOLD = 0.5
/** A car that only casts a shadow draws middle detail within this many metres of the camera. */
export const SHADOW_RANGE = 60
/** A camera that moves this far between two pictures has cut to a new shot. */
const CUT = 10

/** The finest level a setting and device allow, and how much stock the scene holds at once. */
export type Allowance = { highest: Level; triangles: number; calls: number }
export const ALLOWANCES = {
  studio: { highest: 'full', triangles: 1_200_000, calls: 500 },
  laptop: { highest: 'full', triangles: 750_000, calls: 400 },
  phone: { highest: 'middle', triangles: 150_000, calls: 160 },
} as const satisfies Record<string, Allowance>

/**
 * The row of plan 2.7.2 for a setting on a device. Auto takes the phone row on a phone, and
 * on any device while its adaptive resolution is at 0.85 or lower, so a struggling device
 * sheds detail on the stock before it loses more resolution.
 */
export function allowance(quality: Quality, phone: boolean, adaptive = 1): Allowance {
  if (quality === 'studio' || quality === 'fine') return ALLOWANCES.studio
  if (quality === 'economy' || phone || adaptive <= 0.85) return ALLOWANCES.phone
  return ALLOWANCES.laptop
}

let coarse: MediaQueryList | undefined
/** A phone: a coarse pointer and a shorter screen side under 600 CSS pixels. */
export function phoneLike() {
  if (typeof window === 'undefined') return false
  coarse ??= window.matchMedia('(pointer: coarse)')
  return coarse.matches && Math.min(window.screen.width, window.screen.height) < 600
}

/** A car's length projected at its centre, in device pixels (plan 2.7.2). */
export function sizeOnScreen(length: number, height: number, fov: number, distance: number) {
  return (length * height) / (2 * Math.tan((fov * Math.PI) / 360) * Math.max(distance, 1e-3))
}

const rank = (level: Level) => LEVELS.indexOf(level)
const coarser = (level: Level): Level => LEVELS[Math.min(rank(level) + 1, LEVELS.length - 1)]
const bySize = (size: number, margin = 1): Level =>
  size >= FULL_SIZE * margin ? 'full' : size >= MIDDLE_SIZE * margin ? 'middle' : 'far'

/**
 * The level for a size on screen. From the level a car draws now, it moves finer only at 1.1
 * times a threshold and coarser only at the threshold divided by 1.1.
 */
export function sized(size: number, current?: Level): Level {
  if (!current) return bySize(size)
  const finer = bySize(size, HYSTERESIS)
  if (rank(finer) < rank(current)) return finer
  const rougher = bySize(size, 1 / HYSTERESIS)
  if (rank(rougher) > rank(current)) return rougher
  return current
}

/** What the picker knows of one car this frame. */
export type Candidate = {
  /** Size on screen in device pixels. */
  size: number
  /** Inside the camera's view. Otherwise the car only casts a shadow. */
  visible: boolean
  /** Metres from the camera. */
  distance: number
  /** The driven locomotive, seen from its own cab. */
  cab: boolean
  /** The level the picker gave it last, if any. */
  current?: Level
  /** It changed level less than half a second ago, on screen, so it keeps its level. */
  held: boolean
  /** What it costs at a level, as that level would be drawn. */
  cost(level: Level): Cost
}

/**
 * Pick a level for every car (plan 2.7.2). Each car takes its level from its size, capped at
 * the allowance's highest. In the cab view the driven locomotive takes the highest level
 * whatever its size. A car outside the view draws far, or middle within 60 m. Then the cars
 * on screen, largest first, each keep their level while the scene's running totals stay
 * inside the allowance, and drop a level at a time otherwise, with far as the floor.
 */
export function choose(cars: readonly Candidate[], limit: Allowance): Level[] {
  const levels = cars.map((car) => {
    if (car.held && car.current) return car.current
    const level = car.cab
      ? limit.highest
      : car.visible
        ? sized(car.size, car.current)
        : car.distance < SHADOW_RANGE
          ? 'middle'
          : 'far'
    return rank(level) < rank(limit.highest) ? limit.highest : level
  })
  const order = cars
    .map((car, i) => ({ car, i }))
    .filter(({ car }) => car.visible || car.cab)
    .sort((a, b) => Number(b.car.cab) - Number(a.car.cab) || b.car.size - a.car.size)
  let triangles = 0
  let calls = 0
  for (const { car, i } of order) {
    let level = levels[i]
    if (!car.held && !car.cab) {
      const over = (cost: Cost) =>
        triangles + cost.triangles > limit.triangles || calls + cost.calls > limit.calls
      while (level !== 'far' && over(car.cost(level))) level = coarser(level)
    }
    const cost = car.cost(level)
    triangles += cost.triangles
    calls += cost.calls
    levels[i] = level
  }
  return levels
}

/** A car the picker can switch: the parts of `VehicleModel` it reads and drives. */
export type Pickable = Pick<VehicleModel, 'kind' | 'body' | 'root' | 'setLevel' | 'cost'>

/** One frame's view of the railway. */
export type Frame = {
  camera: PerspectiveCamera
  /** Height of the drawing buffer in device pixels. */
  height: number
  quality: Quality
  /** The adaptive resolution scale of Auto. */
  adaptive: number
  phone: boolean
  /** The camera view, so a switch to another view is a cut. */
  view: string
  /** The driven locomotive while the camera rides in its cab. */
  cab?: Pickable
  /** Seconds since the last picture. */
  dt: number
  /** The table on show. A new one is a layout change: every car picks again at once. */
  table: object
  /** Pictures the renderer has drawn so far, to tell when a layout's first one is done. */
  pictures: number
}

type State = { level: Level; changed: number }
type Detail = {
  needs(car: Pickable): boolean
  fetch(car: Pickable): boolean
}
const center = new Vector3()
const sphere = new Sphere()
const frustum = new Frustum()
const matrix = new Matrix4()

export class LevelPicker {
  private readonly states = new WeakMap<Pickable, State>()
  private readonly detail: Detail
  private clock = 0
  private view = ''
  private eye = new Vector3(Number.NaN, 0, 0)
  private row?: Allowance
  private table?: object
  private start = 0
  constructor(detail?: Detail) {
    this.detail = detail ?? {
      needs: (car) => needsDetail(car as VehicleModel),
      fetch: (car) => fetchDetail(car as VehicleModel),
    }
  }

  /** Pick and draw a level for every car, then start the next detail file the scene can use. */
  update(cars: readonly Pickable[], frame: Frame) {
    const { camera } = frame
    this.clock += frame.dt
    const row = allowance(frame.quality, frame.phone, frame.adaptive)
    if (frame.table !== this.table) {
      this.table = frame.table
      this.start = frame.pictures
    }
    // A cut, a new view or a new allowance picks again at once; so does a new car.
    const cut =
      frame.view !== this.view || row !== this.row || !(camera.position.distanceTo(this.eye) < CUT)
    this.view = frame.view
    this.row = row
    this.eye.copy(camera.position)
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const candidates = cars.map((car): Candidate => {
      const { length } = STOCK[car.kind]
      center.copy(car.body.position).applyMatrix4(car.root.matrixWorld)
      const distance = center.distanceTo(camera.position)
      // The body stands on the rails at its centre; the sphere holds it up to the roof.
      sphere.center.set(center.x, center.y + 2, center.z)
      sphere.radius = Math.hypot(length / 2, 2.5)
      const visible = frustum.intersectsSphere(sphere)
      const state = this.states.get(car)
      return {
        size: sizeOnScreen(length, frame.height, camera.fov, distance),
        visible,
        distance,
        cab: car === frame.cab,
        current: state?.level,
        held: !cut && visible && !!state && this.clock - state.changed < HOLD,
        cost: (level) => car.cost(level),
      }
    })
    const levels = choose(candidates, row)
    for (const [i, car] of cars.entries()) {
      const level = levels[i]
      const state = this.states.get(car)
      if (state?.level === level) continue
      // A switch nobody sees, off screen, does not hold the car once it comes back into view.
      const changed = candidates[i].visible ? this.clock : Number.NEGATIVE_INFINITY
      this.states.set(car, { level, changed })
      car.setLevel(level)
    }
    // Detail files load only where full detail is allowed, after this layout's first picture,
    // one at a time: the largest car on screen first, then the rest of the layout's stock.
    if (row.highest !== 'full' || frame.pictures <= this.start) return
    let next: Pickable | undefined
    let best = Number.NEGATIVE_INFINITY
    for (const [i, car] of cars.entries()) {
      const { size, visible } = candidates[i]
      const score = (visible ? 1e9 : 0) + size
      if (score > best && this.detail.needs(car)) {
        best = score
        next = car
      }
    }
    if (next) this.detail.fetch(next)
  }
}
