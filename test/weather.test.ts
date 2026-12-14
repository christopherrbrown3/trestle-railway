import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Points } from 'three'
import { Weather } from '../src/view/weather.ts'

test('flakes are seasonal and can disappear in a tunnel, in Build or with reduced motion', () => {
  const summer = new Weather(false)
  assert.equal(summer.root.children.length, 0)
  const winter = new Weather(true)
  const layer = winter.root.children[0]
  assert.ok(layer instanceof Points)
  winter.frame(12, 0.7, 850, 0)
  assert.equal(layer.visible, false)
  winter.frame(15, 0.9, 1170, 0.8)
  assert.equal(layer.visible, true)
  assert.equal(layer.material.uniforms.pixels.value, 1170)
  assert.equal(layer.material.uniforms.density.value, 0.8)
  assert.equal(layer.material.uniforms.seconds.value, 15)
  winter.dispose()
  summer.dispose()
})

test('diesels shed exhaust at the moving stack and release bounded buffers on replacement', () => {
  const weather = new Weather(false)
  const engine = new Group()
  engine.position.set(40, 5, -6)
  weather.engine(engine, 0.14, 0, 0)
  const layer = weather.root.children[0]
  assert.ok(layer instanceof Points)
  const pos = layer.geometry.getAttribute('position')
  assert.ok(Math.abs(pos.getX(0) - 39.594) < 0.01)
  const initial = pos.getY(0)
  engine.position.x += 12
  weather.engine(engine, 0.14, 12, 0.9)
  assert.ok(pos.getY(0) > initial)
  assert.ok(pos.getX(1) - pos.getX(0) > 11)
  for (let i = 0; i < 160; i++) weather.engine(engine, 0.1, 15, 1)
  assert.equal(weather.root.children.length, 1)
  assert.equal(pos.count, 54)
  const owner = new Group()
  owner.add(weather.root)
  let disposed = 0
  layer.geometry.addEventListener('dispose', () => disposed++)
  layer.material.addEventListener('dispose', () => disposed++)
  weather.dispose()
  assert.equal(disposed, 2)
  assert.equal(owner.children.length, 0)
})
