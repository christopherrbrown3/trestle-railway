import assert from 'node:assert/strict'
import test from 'node:test'
import { kitDocument, kitFile, kitOf } from './fixtures/kits.ts'

// The land kits as they ship (tools/scenery). Models are named, and `_Mid` and `_Far` are their
// coarser levels. A kit is drawn whole from shared buffers, so its triangles are its cost.

const KiB = 1024
const KITS = {
  rock: {
    limit: 220 * KiB,
    models: {
      Ledge: [6, 700, 160, 40],
      Block: [2, 380, 110, 30],
      Boulder: [2, 420, 130, 36],
      Rubble: [2, 420, 170, 0],
      Cobble: [2, 620, 240, 60],
    },
  },
  portal: { limit: 420 * KiB, models: { Portal: [1, 24000, 5200, 900] } },
  abutment: {
    limit: 330 * KiB,
    models: {
      Abutment: [1, 11000, 2600, 400],
      Lift: [2, 4600, 1100, 110],
      Footing: [1, 520, 110, 28],
    },
  },
  trestle: {
    limit: 90 * KiB,
    models: {
      Post: [1, 460, 72, 14],
      Cap: [1, 520, 48, 14],
      Brace: [1, 260, 48, 14],
      Girt: [1, 260, 48, 14],
      Stake: [1, 260, 110, 14],
      Bolt: [1, 260, 24, 0],
      Barrel: [1, 2200, 760, 60],
      Bumper: [1, 4200, 900, 260],
    },
  },
  undergrowth: {
    limit: 160 * KiB,
    models: {
      Sedge: [1, 480, 130, 22],
      Grass: [1, 420, 96, 22],
      Tuft: [1, 130, 16, 0],
      Seedhead: [1, 330, 84, 18],
      Fern: [1, 330, 70, 14],
      Bramble: [1, 380, 96, 22],
      Leaves: [1, 240, 56, 0],
      Sticks: [1, 90, 36, 0],
      Stones: [1, 360, 100, 0],
    },
  },
} as const

for (const [name, { limit, models }] of Object.entries(KITS)) {
  test(`the ${name} kit ships every model and level inside its budget, without a texture`, async () => {
    assert.ok(kitFile(name).length <= limit, `${kitFile(name).length} bytes`)
    const doc = await kitDocument(name)
    assert.equal(doc.getRoot().listTextures().length, 0)
    assert.equal(doc.getRoot().listMaterials().length, 0, 'the game shades it with its own')
    const kit = await kitOf(name)
    let models_ = 0
    for (const [kind, [count, ...budget]] of Object.entries(models) as [string, number[]][]) {
      const found = kit.models.filter((m) => m.name.startsWith(kind))
      assert.equal(found.length, count, kind)
      models_ += count
      for (const { name: model, levels } of found) {
        assert.equal(levels.length, budget.filter((n) => n).length, model)
        for (const [i, level] of levels.entries()) {
          const triangles = level.count / 3
          assert.ok(triangles > 0 && triangles <= budget[i], `${model} level ${i}: ${triangles}`)
          if (i) assert.ok(level.count < 0.62 * levels[i - 1].count, `${model} level ${i} saves work`)
        }
      }
    }
    assert.equal(kit.models.length, models_, 'nothing else is in the file')
    for (const v of kit.index) assert.ok(v < kit.position.length / 3)
  })
}

test('a ledge is stored one unit each way and starts at its foot, front and centre', async () => {
  const kit = await kitOf('rock')
  for (const model of kit.models.filter((m) => m.name.startsWith('Ledge'))) {
    assert.ok(model.size.x >= 1.8 && model.size.y >= 0.5, `${model.name} ${model.size.toArray()}`)
    const { start, count } = model.levels[0]
    const low = [9, 9, 9],
      high = [-9, -9, -9]
    for (const v of kit.index.subarray(start, start + count))
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], kit.position[v * 3 + k])
        high[k] = Math.max(high[k], kit.position[v * 3 + k])
      }
    assert.ok(low[0] < -0.42 && low[0] > -0.6 && high[0] > 0.42 && high[0] < 0.6, model.name)
    assert.ok(low[1] > -0.15 && high[1] > 0.8 && high[1] < 1.2, model.name)
    // It reaches back into the hill from the face at zero.
    assert.ok(low[2] < -0.85 && high[2] < 0.25, model.name)
  }
})

test('the colours of a plant say whether a vertex is a blade, a leaf or a stone', async () => {
  const kit = await kitOf('undergrowth')
  const kinds = (name: string) => {
    const model = kit.models.find((m) => m.name === name)
    assert.ok(model)
    const { start, count } = model.levels[0]
    const seen = { blade: 0, leaf: 0, stone: 0 }
    for (const v of kit.index.subarray(start, start + count)) {
      const a = kit.color[v * 4 + 3]
      if (a === 255) seen.stone++
      else if (a) seen.blade++
      else seen.leaf++
    }
    return seen
  }
  for (const name of ['Sedge', 'Grass', 'Tuft']) {
    const { blade, leaf, stone } = kinds(name)
    assert.ok(blade > 0 && !leaf && !stone, name)
  }
  for (const name of ['Fern', 'Leaves', 'Sticks']) {
    const { blade, leaf, stone } = kinds(name)
    assert.ok(leaf > 0 && !blade && !stone, name)
  }
  const { blade, leaf, stone } = kinds('Stones')
  assert.ok(stone > 0 && !blade && !leaf)
  const mixed = kinds('Bramble')
  assert.ok(mixed.blade > 0 && mixed.leaf > 0 && !mixed.stone)
})
