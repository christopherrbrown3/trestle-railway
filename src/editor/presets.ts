import { addRailTemplate, type RailTemplate } from '../build/rail-tools.ts'
import type { Field } from '../world/field.ts'
import type { Layout } from '../world/types.ts'
import { RAIL_TOP } from './scenery.ts'
import { placeTrain } from './trains.ts'

export const PRESETS: Record<RailTemplate, { label: string; note: string }> = {
  oval: { label: 'Oval', note: 'A continuous circuit' },
  passing: { label: 'Passing loop', note: 'A circuit with a second road for meeting trains' },
}

/** Lay a ready circuit around the middle of the board and park a starter train on it. */
export function startCircuit(layout: Layout, field: Field, type: RailTemplate) {
  const edit = addRailTemplate(layout, type, {
    x: 0,
    y: Math.round((field.at(0, 0) + RAIL_TOP) * 100) / 100,
    z: 0,
  })
  const train = placeTrain(layout, edit.spawn)
  return { ...edit, train }
}
