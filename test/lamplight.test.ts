import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Sprite,
  Vector3,
} from 'three'
import { carried, Lamplight, patches } from '../src/view/lamplight.ts'
import { createVillage } from '../src/village/index.ts'

const length = (v: Vector3) => Math.round(v.length() * 1000) / 1000

// The lamps of the modelled depot, and its windows, are in town.test.ts.
test('every bulb of the depot in outline throws light, wherever it stands', () => {
  const centre = new Vector3(100, 5, -40)
  const village = createVillage([{ kind: 'depot', x: 100, y: 5, z: -40, yaw: 0.6 }])
  const lamps = new Lamplight()
  lamps.gather(village.root)
  const bulbs = lamps.still.filter((lamp) => length(lamp.face) === 0)
  assert.equal(bulbs.length, lamps.still.length)
  // Nine lamps hang under the canopy, and more stand by the doors.
  assert.ok(bulbs.length >= 9, `${bulbs.length} bulbs`)
  for (const { at, face, power, reach } of lamps.still) {
    assert.ok(Math.hypot(at.x - centre.x, at.z - centre.z) < 20)
    assert.ok(at.y > 6 && at.y < 15, `${at.y}`)
    assert.ok(power > 0 && reach > 5)
    // A window lights the yard and not the room behind it.
    if (length(face)) assert.ok(at.clone().sub(centre).setY(0).dot(face) > 0)
    assert.ok(Math.abs(face.y) < 1e-6)
  }
  // The same table gathered again holds the same lamps, not twice as many.
  const count = lamps.still.length
  lamps.gather(village.root)
  assert.equal(lamps.still.length, count)
  village.dispose()
  lamps.dispose()
})

test('a dark room throws no light and neighbouring panes on one wall shine as one', () => {
  // Three upright panes facing +Z: two lit ones side by side, and a dark one.
  const quads = [
    { x: 0, u: 0.3 },
    { x: 1.2, u: 0.8 },
    { x: 8, u: 0.1 },
  ]
  const position: number[] = [],
    uv: number[] = []
  for (const { x, u } of quads)
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      position.push(x + i, j * 1.4, 0)
      uv.push(u + i * 0.1, j)
    }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  const [wall, ...others] = patches(geometry, new Matrix4(), 1.7, true)
  assert.equal(others.length, 0)
  assert.ok(Math.abs(wall.area - 2.8) < 1e-6)
  assert.ok(wall.at.distanceTo(new Vector3(1.1, 0.7, 0)) < 1e-6)
  assert.equal(wall.aim.z, 1)
  assert.ok(wall.half.length() > 0.5)
})

test('the tipple shines from its near model only, so its lamps count once', () => {
  const root = new Group()
  for (const name of ['Tipple_Glow_Mid', 'Tipple_Glow_Far', 'Tipple_Satin_Mid']) {
    const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial())
    mesh.name = name
    mesh.material.name = name.split('_')[1]
    mesh.position.set(3, 4, 5)
    root.add(mesh)
  }
  const lamps = new Lamplight()
  lamps.gather(root)
  assert.equal(lamps.still.length, 1)
  assert.ok(lamps.still[0].at.distanceTo(new Vector3(3, 4, 5)) < 1e-6)
  lamps.dispose()
})

test('the work lamp of a water tank shines down from where it hangs, not from its halo', () => {
  const root = new Group()
  root.position.set(10, 0, 0)
  const halo = new Sprite()
  halo.name = 'TankLamp'
  halo.userData.lamp = new Vector3(1, 4, 2)
  halo.position.set(50, 60, 70)
  // The heads of a signal glow, but light nothing.
  const head = new Sprite()
  head.name = 'SignalUpper'
  head.userData.lamp = new Vector3(5, 5, 5)
  root.add(halo, head)
  const lamps = new Lamplight()
  lamps.gather(root)
  assert.equal(lamps.still.length, 1)
  const [{ at, face, power, reach }] = lamps.still
  assert.deepEqual(at.toArray(), [11, 4, 2])
  assert.deepEqual(face.toArray(), [0, -1, 0])
  // It reaches the ground 4 m below and a crew beside the tender.
  assert.ok(power > 5 && reach > 8)
  lamps.dispose()
})

test('a train carries its lamps: windows down both sides and a beam from the lit end', () => {
  const coach = new Object3D()
  coach.position.set(10, 30, -5)
  coach.rotation.y = Math.PI / 2
  coach.updateMatrixWorld()
  const rows = carried({ kind: 'daycoach', body: coach, driven: true })
  assert.equal(rows.length, 2)
  for (const { at, face, along, pitch, beam } of rows) {
    assert.equal(beam, false)
    assert.ok(pitch > 1)
    // The rows run along the car, face away from it and sit in its walls.
    assert.ok(Math.abs(along.dot(face)) < 1e-6)
    const wall = at.clone().sub(coach.position).setY(0)
    assert.ok(wall.dot(face) > 1)
    assert.ok(at.y > 31.5 && at.y < 33.5)
    // The edge of the deck below a window falls within its cone of light.
    const rim = wall.setLength(0.65).setY(-2.56).normalize()
    assert.ok(face.y < 0 && face.dot(rim) > 0.6)
  }

  const engine = new Object3D()
  const halo: Sprite[] = []
  for (const [name, x] of [
    ['FrontLampT', 9],
    ['RearLampT', -9],
  ] as const) {
    const lens = new Object3D()
    lens.name = name
    lens.position.set(x, 3, 0)
    halo.push(new Sprite())
    lens.add(halo[halo.length - 1])
    engine.add(lens)
  }
  engine.updateMatrixWorld()
  const beams = (driven: boolean) => carried({ kind: 'northern', body: engine, driven })
  halo[0].visible = halo[1].visible = false
  assert.equal(beams(false).length, 0)
  halo[1].visible = true
  const [beam] = beams(false)
  assert.equal(beam.beam, true)
  assert.ok(beam.power > 0)
  // It starts at the lens of the lit end and runs away from the engine.
  assert.ok(
    beam.at
      .clone()
      .sub(beam.along)
      .distanceTo(new Vector3(-9, 3, 0)) < 1e-6,
  )
  assert.ok(beam.along.x < -10)
  // The driven train already has a real spotlight, so only the air glows in front of it.
  assert.equal(beams(true)[0].power, 0)
  assert.ok(beams(true)[0].air > 0)
})

test('the Northern casts its ashpan glow down onto the span, even with the headlamp off', () => {
  const body = new Group()
  const ember = new Sprite()
  ember.name = 'AshpanGlow'
  ember.position.set(-5.27, 0.6, 0)
  body.add(ember)
  body.position.set(7, 29, 110)
  body.rotation.y = Math.PI
  body.updateMatrixWorld()
  const spill = () => carried({ kind: 'northern', body, driven: true })
  const [hot] = spill()
  assert.ok(hot.at.distanceTo(new Vector3(12.27, 29.6, 110)) < 1e-5)
  assert.equal(hot.face.y, -1)
  assert.ok(hot.reach > 5 && hot.reach <= 12)
  assert.ok(hot.power > 0)
  assert.equal(hot.air, 0)
  ember.material.opacity = 0.5
  body.position.x += 10
  body.updateMatrixWorld()
  const [low] = spill()
  assert.equal(low.power, hot.power / 2)
  assert.ok(Math.abs(low.at.x - hot.at.x - 10) < 1e-5)
  ember.visible = false
  assert.equal(spill().length, 0)
})

test('the lamps stay off at the opening hour and come up with the dark', () => {
  const lamps = new Lamplight()
  const shade = new Color(0.05, 0.05, 0.06)
  lamps.dim(0.18, shade)
  assert.equal(lamps.power, 0)
  lamps.dim(0.6, shade)
  assert.ok(lamps.power > 0 && lamps.power < 1)
  lamps.dim(1, shade)
  assert.equal(lamps.power, 1)
  assert.deepEqual(lamps.shade.toArray(), shade.toArray())
  lamps.dispose()
})
