import assert from 'node:assert/strict'
import test from 'node:test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { validateLayout } from '../src/library/index.ts'
import { RailGraph, stepTrains } from '../src/rail/index.ts'
import { STOCK } from '../src/rail/types.ts'
import { append, KINDS, LOCOMOTIVES } from '../src/ui/consist-model.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'

const CAR_KINDS = KINDS.filter((kind) => STOCK[kind].role === 'car')
test('every locomotive and car kind places and runs on all bundled and blank layouts', {
  timeout: 120_000,
}, () => {
  const boards = [
    { name: 'Lichtensee', make: lichtensee, blank: false },
    { name: 'Wintertal', make: wintertal, blank: false },
    { name: 'Laurel Gap', make: laurelgap, blank: false },
    { name: 'Blank metre', make: () => emptyLayout('Blank metre'), blank: true },
    {
      name: 'Blank standard',
      make: () => ({ ...emptyLayout('Blank standard'), gauge: 'standard' as const }),
      blank: true,
    },
  ]
  for (const board of boards) {
    for (const locomotive of LOCOMOTIVES) {
      for (const car of CAR_KINDS) {
        const layout = board.make()
        layout.version = 2
        const original = layout.trains[0]
        layout.trains = []
        const spawn = board.blank ? addRailTemplate(layout, 'oval').spawn : original.cursor
        const vehicles = append(append([], locomotive), car)
        const train = placeTrain(layout, spawn, { name: `${locomotive} with ${car}`, vehicles })
        train.throttle = 1
        validateLayout(structuredClone(layout))
        const graph = new RailGraph(layout.network)
        assert.ok(
          layout.network.tracks.some(({ id }) => id === train.cursor.track),
          `${board.name}: track remains`,
        )
        for (let second = 0; second < 120; second++) {
          // One simulated second at a time keeps every train state observable.
          stepTrains(graph, layout.trains, 1)
          assert.ok(
            layout.network.tracks.some(({ id }) => id === train.cursor.track),
            `${board.name}: train left the track`,
          )
          graph.sample(train.cursor)
          assert.notEqual(
            train.speed,
            0,
            `${board.name}: ${vehicles.join(', ')} stalled at ${second}s`,
          )
        }
        validateLayout(structuredClone(layout))
      }
    }
  }
})
