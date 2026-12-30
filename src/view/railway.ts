import {
  Group,
  type MeshStandardMaterial,
  PointLight,
  Raycaster,
  Scene,
  SphereGeometry,
  SpotLight,
  Vector2,
  type Vector3,
} from 'three'
import {
  RailGraph,
  STOCK,
  setSwitch,
  stepTrains,
  switchLocked,
  type Train,
  trainPoses,
  type VehiclePose,
} from '../rail/index.ts'
import { AudioDesk, voiceOf } from '../sound.ts'
import { loadVehicle, type VehicleModel } from '../stock/index.ts'
import { allowance, LevelPicker, phoneLike } from '../stock/levels.ts'
import { gltf, useRenderer } from '../stock/loader.ts'
import { createVillage, type VillageKind, villageFootprints, yardFits } from '../village/index.ts'
import { Field, plantValley, surfaceY, type Trial } from '../world/field.ts'
import { clamp, max, mix, smooth } from '../world/math.ts'
import type { Layout } from '../world/types.ts'
import { fitParts } from './bridges/kit.ts'
import type { Film, Quality } from './camera-film.ts'
import { Cameras, type Target, type View } from './cameras.ts'
import { Dressing } from './dressing.ts'
import { structures } from './engineering.ts'
import { forest, grass } from './forest.ts'
import { Lamplight } from './lamplight.ts'
import { survey, topography } from './landscape.ts'
import type { Maps } from './materials.ts'
import { continuing, opening, powerSetting } from './operating.ts'
import { addMesh, at, Batch, frame, material, release, v } from './parts.ts'
import { SHADOWS, Silhouettes } from './silhouettes.ts'
import { Sky } from './sky.ts'
import { buildRail } from './track.ts'
import { pointCap, smokes, Weather, type Working } from './weather.ts'
import { woodland } from './woodland.ts'

type Rolling = { train: Train; cars: VehicleModel[]; distance: number; poses: VehiclePose[] }
type RouteLight = { node: string; lamp: MeshStandardMaterial }
/** How the train being updated works this frame, for the smoke of its engines. */
const run: Working = { speed: 0, throttle: 0, travel: 0 }
function signals(graph: RailGraph, root: Group, field: Field) {
  const stand = new Batch()
  const lights: RouteLight[] = []
  for (const n of graph.network.nodes) {
    const exits = graph.branches(n.id)
    if (exits.length < 2) continue
    const s = graph.sample({
      track: exits[0],
      s: graph.network.tracks.find((t) => t.id === exits[0])?.a === n.id ? 0 : graph.length(exits[0]),
      dir: 1,
    })
    const t = frame(n, s.tangent)
    const side = field.profile.clear + 0.3
    // Seat the paired headblocks on a crib extending the shoulder to the stand.
    const end = field.profile.switchTie / 2
    const reach = side + 0.36 - end
    stand.put(at(t, end + reach / 2, -0.5), 1.14, 0.39, reach + 0.11, 0x70665a, t.rotation)
    for (const sign of [-1, 1]) {
      stand.put(
        at(t, end + reach / 2 - 0.02, -0.25, (sign * field.profile.tieSpacing) / 2),
        0.213,
        0.17,
        reach + 0.04,
        0x514338,
        t.rotation,
      )
    }
    stand.put(at(t, side, -0.13), 0.53, 0.78, 0.37, 0x605950, t.rotation)
    stand.put(at(t, side, 1.5), 0.13, 3.6, 0.13, 0x353f36, t.rotation)
    stand.put(at(t, side, 2.97), 0.31, 0.93, 0.47, 0x171e1c, t.rotation)
    stand.put(at(t, side, 3.55), 0.56, 0.08, 0.56, 0x1a2722, t.rotation)
    stand.put(at(t, side, 1.76), 0.18, 0.47, 0.2, 0xd9d2b3, t.rotation)
    const lamp = material({ emissive: 0xa8ff72, emissiveIntensity: 2 })
    for (const sign of [-1, 1])
      addMesh(root, new SphereGeometry(0.127, 12, 8), lamp, false).position.copy(
        at(t, side, 3.12, 0.16 * sign),
      )
    lights.push({ node: n.id, lamp })
  }
  if (lights.length) stand.mount(root, material())
  return lights
}

const prepared = new WeakMap<Layout, Field>()
export function initializeLayout(layout: Layout) {
  if (layout.land === 'alpine' && !layout.pieces.some((p) => p.id.startsWith('wild-'))) {
    const field = new Field(layout, new RailGraph(layout.network))
    plantValley(layout, field)
    prepared.set(layout, field)
  }
  return layout
}
class Table {
  readonly graph: RailGraph
  readonly field: Field
  readonly layout: Layout
  readonly root = new Group()
  readonly earth: ReturnType<typeof topography>
  readonly dressing?: Dressing
  /** The modelled parts of the bridges, which belong to the earth they stand on. */
  readonly bridgework: ReturnType<typeof fitParts>
  readonly rails: Group
  readonly alignment: string
  readonly weather: Weather
  readonly fleet: Rolling[] = []
  readonly village: ReturnType<typeof createVillage>
  readonly woods: ReturnType<typeof woodland>
  readonly addresses: string
  readonly signals: RouteLight[]
  /** The trains' shadows, one draw a car, on Appalachian land. */
  shadows?: Silhouettes
  constructor(layout: Layout, maps: Maps, previous?: Table) {
    this.layout = layout
    this.weather = new Weather(layout.land === 'winter')
    this.root.add(this.weather.root)
    this.graph = new RailGraph(layout.network)
    stepTrains(this.graph, layout.trains, 0)
    this.field = new Field(layout, this.graph, previous?.field ?? prepared.get(layout))
    prepared.delete(layout)
    const winter = layout.land === 'winter'
    if (previous && this.field.heights === previous.field.heights) {
      this.earth = previous.earth
      this.dressing = previous.dressing
      this.bridgework = previous.bridgework
    } else {
      this.earth = topography(this.field, maps)
      const appalachian = layout.land === 'appalachian'
      const ground = appalachian ? this.earth.surface.material : undefined
      const built = structures(this.field, this.graph, maps, ground)
      this.earth.group.add(built)
      this.bridgework = fitParts(built, maps)
      // `load` reports a failure. A table dropped before then must not.
      this.bridgework.ready.catch(() => {})
      if (appalachian) this.dressing = new Dressing(this.field, this.graph, this.earth, built, maps)
      else grass(this.field, this.earth.group)
      this.root.add(this.earth.group)
    }
    this.alignment = JSON.stringify([
      layout.land,
      layout.gauge ?? 'metre',
      layout.lanes,
      layout.network.nodes,
      layout.network.tracks,
    ])
    if (previous?.alignment === this.alignment) {
      this.rails = previous.rails
    } else {
      this.rails = buildRail(this.field, this.graph, maps)
      this.root.add(this.rails)
    }
    this.woods = woodland(this.field, layout.pieces, gltf, maps)
    this.root.add(forest(this.field, maps), this.woods.root)
    this.woods.mounted.then(this.earth.look, () => {})
    this.signals = signals(this.graph, this.root, this.field)
    const buildings = layout.pieces
      .filter((p) => Object.hasOwn(villageFootprints, p.kind))
      .map((p) => ({
        ...p,
        kind: p.kind as VillageKind,
        y: surfaceY(this.field, p),
        ...(p.kind === 'camphouse' && !yardFits(this.field, p) && { bare: true as const }),
      }))
    const appalachian = layout.land === 'appalachian'
    this.addresses = JSON.stringify([winter, appalachian, buildings])
    if (previous?.addresses === this.addresses) {
      this.village = previous.village
    } else {
      // Tipples load B6's model through the shared decoder-ready loader; nothing else uses it.
      this.village = createVillage(buildings, winter, gltf, undefined, appalachian)
      this.root.add(this.village.root)
    }
  }
  // A candidate may fail or be superseded while its models stream in. Leave
  // borrowed groups on the live table until the replacement actually commits.
  install() {
    this.earth.shade(this.field)
    this.dressing?.follow(this.field)
    this.root.add(this.earth.group, this.rails, this.village.root)
  }
  async load() {
    const loaded: VehicleModel[] = []
    const requests = this.layout.trains.map((train) =>
      train.vehicles.map(async (kind, i) => {
        const car = await loadVehicle(kind)
        loaded.push(car)
        car.setPassengers(i)
        car.setColor(train.color)
        // Every car's running gear follows this layout's rails, whatever it was built for.
        car.setGauge(this.layout.gauge ?? 'metre')
        return car
      }),
    )
    const ready = await Promise.allSettled([
      this.village.ready,
      this.dressing?.ready,
      this.bridgework.ready,
      this.woods.ready,
      ...requests.flat(),
    ])
    const problem = ready.find((x) => x.status === 'rejected')
    if (problem) {
      for (const car of loaded) car.dispose()
      this.dispose()
      throw problem.reason
    }
    for (const [idx, train] of this.layout.trains.entries()) {
      const cars = await Promise.all(requests[idx])
      this.fleet.push({ train, cars, distance: 0, poses: trainPoses(this.graph, train) })
      for (const car of cars) this.root.add(car.root)
    }
    if (this.layout.land === 'appalachian') {
      this.shadows = new Silhouettes(this.fleet.flatMap(({ cars }) => cars))
      this.root.add(this.shadows.root)
    }
  }
  step(dt: number, clock: number, sky: Sky, id: string): Target | undefined {
    if (dt > 0) stepTrains(this.graph, this.layout.trains, dt)
    let subject: Target | undefined
    for (const stock of this.fleet) {
      const { cars, train } = stock
      stock.distance += train.speed * dt
      if (dt || !stock.poses.length) stock.poses = trainPoses(this.graph, train)
      for (const [i, car] of cars.entries()) {
        const pose = stock.poses[i]
        car.pose(pose.front, pose.rear, stock.distance, pose.trucks)
        car.setSpeed(train.speed)
        car.setLights(train.lights, train.direction, i === cars.length - 1, i === 0)
        // How dark it is comes first, for the fire and the ashpan glow by it in this same picture.
        const dark = this.field.at(pose.position.x, pose.position.z) > pose.position.y + 4
        car.setInterior(dark ? 0.93 : sky.night)
        car.setControls(train, dt)
      }
      // An engine smokes or steams from its own markers, the stack on the same beats the
      // drivers turn through (T8).
      run.speed = train.speed
      run.throttle = powerSetting(train)
      run.travel = stock.distance
      for (let i = 0; i < cars.length; i++)
        if (smokes(cars[i].kind, i)) this.weather.engine(cars[i], dt, run)
      if (train.id === id)
        subject = {
          train,
          pose: stock.poses[0],
          tail: stock.poses.at(-1),
          eye: cars[0].eye.getWorldPosition(v()),
        }
    }
    for (const { lamp, node } of this.signals) {
      const color = switchLocked(this.graph, this.layout.trains, node)
        ? 0xff271a
        : this.graph.selected(node) === this.graph.branches(node)[0]
          ? 0x50ff78
          : 0xffae28
      lamp.emissive.setHex(color)
    }
    this.village.setNight(sky.night)
    if (this.earth.waterMat) {
      const { uniforms } = this.earth.waterMat
      uniforms.seconds.value = clock
      uniforms.sun.value.copy(sky.direction)
      uniforms.light.value.copy(sky.waterLight)
    }
    return subject
  }
  dispose() {
    if (this.village.root.parent === this.root) this.village.dispose()
    this.weather.dispose()
    this.shadows?.dispose()
    this.woods.dispose()
    for (const item of this.fleet) for (const model of item.cars) model.dispose()
    release(this.root)
  }
}

export class Railway {
  readonly film: Film
  readonly sky: Sky
  readonly maps: Maps
  readonly audio = new AudioDesk()
  readonly rig = new Cameras()
  readonly scene = new Scene()
  readonly overlays = new Group()
  private table!: Table
  private lamp = new SpotLight(0xffdc9d, 0, 59, 0.36, 0.65, 1.55)
  private deskLight = new PointLight(0xffcc90, 0, 1.82, 1.8)
  private ray = new Raycaster()
  private levels = new LevelPicker()
  /** Lamps and windows light Appalachian land after dark. Other lands never make this. */
  private lamps?: Lamplight
  private loadId = 0
  private seconds = 0
  private previous = 0
  /** Whether the picture being drawn is a photograph. */
  private posing = false
  private frameId = 0
  private hour = 0
  private duringFrame = false
  snowfall = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  time = 0
  active = ''
  paused = false
  building = false
  /** The ground is being shaped, so it shows its contours. */
  surveying = false
  busy = false
  /** The loading sheet still covers the table. The scene draws but no train moves. */
  waiting = false
  closed = false
  onFrame: () => void = () => {}
  onError: (error: unknown) => void = () => {}
  constructor(film: Film, maps: Maps) {
    this.film = film
    this.maps = maps
    // Packed stock transcodes its KTX2 maps to the formats this renderer supports.
    useRenderer(film.renderer)
    this.sky = new Sky(this.scene, maps, film.renderer)
    this.scene.add(this.overlays, this.lamp, this.lamp.target, this.deskLight)
    document.addEventListener('visibilitychange', () => {
      this.previous = 0
      if (this.audio.enabled) void this.audio.set(false)
    })
  }
  get layout() {
    return this.table.layout
  }
  get graph() {
    return this.table.graph
  }
  get field() {
    return this.table.field
  }
  get train() {
    return this.layout.trains.find((train) => train.id === this.active)
  }
  get camera() {
    return this.rig.camera
  }
  get view() {
    return this.rig.view
  }
  get running() {
    return !this.paused && !this.building && !this.busy && !this.waiting
  }
  get clock() {
    return this.seconds
  }
  setQuality(quality: Quality) {
    this.film.setQuality(quality)
    this.sky.setQuality(quality, this.film.brisk)
  }
  /**
   * Put a layout on the table. `reset` marks a different layout rather than an edit of
   * this one: it opens running, in its own light, on its first train. Nothing about the
   * operating state changes unless the new table commits.
   */
  async replace(layout: Layout, reset = false) {
    const token = ++this.loadId
    this.busy = true
    try {
      const candidate = new Table(layout, this.maps, this.table)
      await candidate.load()
      if (token !== this.loadId) {
        candidate.dispose()
        return false
      }
      const previous = this.table
      candidate.install()
      previous?.root.removeFromParent()
      this.table = candidate
      this.scene.add(candidate.root)
      // The sky, its sun path and the light it reflects follow the layout's land.
      this.sky.setLand(layout.land, candidate.field)
      this.sky.sun.shadow.camera.layers.enable(SHADOWS)
      if (layout.land === 'appalachian') {
        this.lamps ??= new Lamplight()
        const { village } = candidate
        this.lamps.gather(village.root)
        // A model that lands after the table opened brings lamps of its own.
        if (!village.whole)
          village.arrived.then(() => {
            if (this.table === candidate) this.lamps?.gather(village.root)
          })
      }
      const state = reset
        ? opening(layout)
        : continuing({ paused: this.paused, time: this.time, active: this.active }, layout)
      this.paused = state.paused
      this.time = state.time
      this.active = state.active
      this.film.renew()
      this.film.resize()
      this.camera.aspect = this.film.width / this.film.height
      if (reset) {
        this.seconds = 0
        this.hour = this.time
        this.rig.reset(this.field, !!this.train)
        this.sky.setTime(this.hour)
        this.audio.reset()
      } else if (!this.train && !this.rig.free) this.rig.set('overview', this.field)
      this.previous = 0
      // Keep shader programs alive across the swap. The renderer acquires
      // references for new materials on their first draw.
      try {
        this.draw(0)
      } finally {
        previous?.dispose()
      }
      return true
    } finally {
      if (token === this.loadId) this.busy = false
    }
  }
  switch(id: string) {
    const choices = this.graph.branches(id)
    if (!choices.length) return false
    const selected = this.graph.selected(id) ?? ''
    return setSwitch(
      this.graph,
      this.layout.trains,
      id,
      choices[(choices.indexOf(selected) + 1) % choices.length],
    )
  }
  setView(view: View) {
    if (!this.train && view !== 'overview' && view !== 'macro') return
    this.rig.set(view, this.field)
  }
  /** One press of the whistle: steam from the whistle of each steam engine on the driven train. */
  whistle() {
    const stock = this.table?.fleet.find((item) => item.train.id === this.active)
    for (const car of stock?.cars ?? []) this.table.weather.whistle(car)
  }
  project(point: Vector3) {
    const p = point.clone().project(this.camera)
    return {
      x: (p.x + 1) * 0.5 * this.film.width,
      y: (1 - p.y) * 0.5 * this.film.height,
      z: p.z,
      visible: p.z >= -1 && p.z <= 1,
    }
  }
  private pick(x: number, y: number) {
    this.ray.setFromCamera(
      new Vector2((2 * x) / this.film.width - 1, 1 - (2 * y) / this.film.height),
      this.camera,
    )
    return this.ray
  }
  ground(x: number, y: number) {
    return this.pick(x, y).intersectObject(this.table.earth.surface, false)[0]?.point
  }
  /** Show the ground as a brush stroke would leave it, or as it is without one. */
  mould(trial?: Trial) {
    this.table.earth.mould(trial)
  }
  plane(x: number, y: number, height: number) {
    const ray = this.pick(x, y).ray
    const offset = height - ray.origin.y
    if (Math.abs(ray.direction.y) < 0.001 || offset / ray.direction.y <= 0) return
    return ray.at(offset / ray.direction.y, v())
  }
  start() {
    const frame = (t: number) => {
      if (this.closed) return
      this.frameId = requestAnimationFrame(frame)
      if (document.hidden || this.duringFrame || !this.table) return
      const dt = this.previous === 0 ? 0 : (t - this.previous) / 1000
      this.previous = t
      this.duringFrame = true
      try {
        this.film.adapt(dt)
        this.draw(clamp(dt, 0, 0.14))
        this.onFrame()
      } catch (error) {
        cancelAnimationFrame(this.frameId)
        this.onError(error)
      } finally {
        this.duringFrame = false
      }
    }
    this.frameId = requestAnimationFrame(frame)
  }
  /**
   * Following a train through Laurel Gap is the costliest view there is, and on Auto it gives up some
   * sharpness to keep moving on a hot laptop. That trade is made for this view alone. A
   * phone already draws fewer lines than its screen has, and a photograph has all the time it needs.
   */
  private get brisk() {
    return (
      this.film.quality === 'auto' &&
      this.layout.land === 'appalachian' &&
      this.rig.view === 'follow' &&
      !this.rig.inCab &&
      !this.posing &&
      !phoneLike()
    )
  }
  draw(dt: number) {
    if (this.film.brisk !== this.brisk) {
      this.film.brisk = this.brisk
      this.sky.setQuality(this.film.quality, this.film.brisk)
    }
    this.film.resize()
    this.camera.aspect = this.film.width / this.film.height
    if (this.hour !== this.time) {
      this.hour = mix(this.hour, this.time, 1 - Math.exp(-4 * dt))
      if (Math.abs(this.time - this.hour) < 0.001) this.hour = this.time
      this.sky.setTime(this.hour)
    }
    this.seconds += dt
    // The contours fade in and out in a quarter of a second, and stay out of photographs.
    const wanted = this.building && this.surveying && !this.posing ? 1 : 0
    survey.value = this.posing
      ? 0
      : clamp(survey.value + clamp(wanted - survey.value, -4 * dt, 4 * dt))
    const target = this.table.step(this.running ? dt : 0, this.seconds, this.sky, this.active)
    this.rig.woods = this.table.woods
    this.rig.ledges = this.table.dressing?.ledges
    this.rig.update(dt, this.field, this.graph, target)
    // After the poses and the camera, each car picks its detail level for this picture.
    const { fleet } = this.table
    this.levels.update(
      fleet.flatMap((stock) => stock.cars),
      {
        camera: this.camera,
        height: this.film.renderer.domElement.height,
        quality: this.film.quality,
        adaptive: this.film.adaptive,
        phone: phoneLike(),
        view: this.rig.inCab ? 'cab' : this.rig.view,
        cab: this.rig.inCab
          ? fleet.find((stock) => stock.train.id === this.active)?.cars[0]
          : undefined,
        dt,
        table: this.table,
        pictures: this.film.renderer.info.render.frame,
      },
    )
    this.table.shadows?.follow()
    const { film } = this
    const allowed = allowance(film.quality, phoneLike(), film.adaptive)
    this.table.village.setDetail(film.renderer.domElement.height, allowed.highest === 'full')
    this.sky.frame(this.rig.subject, this.rig.radius)
    if (target) {
      const { train, pose } = target
      const t = frame(pose.position, pose.tangent)
      const sign = train.direction
      const under = smooth(2, 6, this.field.at(t.origin.x, t.origin.z) - t.origin.y)
      const first = sign < 0 && target.tail ? target.tail : pose
      const front = first === pose ? t : frame(first.position, first.tangent)
      const cover = smooth(2, 6, this.field.at(front.origin.x, front.origin.z) - front.origin.y)
      // The beam leaves the nose, or the tail when running backward. An origin that sits off
      // the length centre, as the Northern's does, puts the nose at length/2 − offset and the
      // tail at −length/2 − offset.
      const { length, offset = 0 } = STOCK[first.vehicle]
      this.lamp.position.copy(at(front, 0, 2.48, sign * (length * 0.5 - sign * offset + 0.08)))
      this.lamp.target.position.copy(at(front, 0, 0.5, sign * 25))
      this.lamp.intensity = train.lights ? 25 + max(cover, this.sky.night) * 177 : 0
      this.deskLight.position
        .copy(target.eye)
        .addScaledVector(t.up, 0.18)
        .addScaledVector(t.ahead, 0.22)
      this.deskLight.intensity = this.rig.inCab ? 0.12 + 0.48 * max(under, this.sky.night) : 0
      if (this.audio.enabled) {
        const listener = this.camera.position
        const offset = t.origin.clone().sub(listener)
        const distance = offset.length()
        const right = v(1).applyQuaternion(this.camera.quaternion)
        this.audio.update({
          speed: train.speed,
          travel: this.table.fleet.find((stock) => stock.train === train)?.distance ?? 0,
          throttle: powerSetting(train),
          distance,
          pan: clamp(offset.normalize().dot(right), -1, 1),
          braking: train.brake,
          inside: this.rig.inCab,
          night: this.sky.night,
          underCover: under,
          voice: voiceOf(train.vehicles),
          paused: !this.running,
        })
      }
    } else {
      this.lamp.intensity = 0
      this.deskLight.intensity = 0
      this.audio.update({
        speed: 0,
        travel: 0,
        throttle: 0,
        distance: 180,
        pan: 0,
        braking: false,
        inside: false,
        night: this.sky.night,
        underCover: 0,
        voice: 'electric',
        paused: true,
      })
    }
    const coverage =
      this.rig.inCab && target
        ? smooth(2, 6, this.field.at(target.eye.x, target.eye.z) - target.eye.y)
        : 0
    this.table.weather.frame(
      this.seconds,
      this.sky,
      this.film.lines,
      this.snowfall && !this.building ? (1 - coverage) * smooth(190, 75, this.rig.radius) : 0,
      this.film.quality,
      pointCap(this.film.quality, phoneLike(), this.film.adaptive),
    )
    const lake = this.table.earth.waterMat
    if (lake) {
      const quality = this.building ? 'economy' : this.film.quality
      lake.uniforms.resolution.value = quality === 'studio' ? 896 : quality === 'fine' ? 512 : 0
    }
    const lamps = this.layout.land === 'appalachian' ? this.lamps : undefined
    this.film.lamps = lamps
    this.film.air = lamps && this.sky.air
    if (lamps) {
      lamps.dim(this.sky.night, this.sky.shade)
      lamps.cars = fleet.flatMap(({ cars, train }) =>
        cars.map(({ kind, body }) => ({ kind, body, driven: train.id === this.active })),
      )
      // The pools painted under the lamps give way to the light itself.
      if (this.film.lamplit) this.table.village.setNight(this.sky.night, false)
    }
    this.table.woods.allow(allowed, film.lamplit)
    const lines = this.film.renderer.domElement.height
    const { quality } = this.film
    const small = quality === 'economy' || (quality === 'auto' && phoneLike())
    this.table.dressing?.frame(this.seconds, lines, small ? 0.6 : 1)
    for (const set of this.table.bridgework.sets) set.detail = small ? 0.6 : 1
    this.film.draw(this.scene, this.camera, this.rig.focus, this.rig.blur)
  }
  async photo() {
    this.posing = true
    this.draw(0)
    this.posing = false
    const picture = await new Promise<Blob | null>((resolve) =>
      this.film.renderer.domElement.toBlob(resolve, 'image/png'),
    )
    if (!picture) throw new Error('Photograph unavailable')
    return picture
  }
  dispose() {
    this.closed = true
    this.loadId++
    cancelAnimationFrame(this.frameId)
    this.table?.dispose()
    this.sky.dispose()
    this.lamps?.dispose()
    for (const texture of Object.values(this.maps)) texture.dispose()
    this.film.dispose()
  }
}
