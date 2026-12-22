import type { Train } from '../rail/types.ts'
import { clamp } from '../world/math.ts'
import type { Layout } from '../world/types.ts'

/**
 * Operating state that belongs to the table, not to the saved world: whether the railway
 * runs, the light it is seen in and the train on the controller. Plain data, so the rules
 * for opening a layout and for the controller can be tested without WebGL.
 */
export type Operating = { paused: boolean; time: number; active: string }

const DAY_HOUR = 0.15
const WINTER_HOUR = 1.15
/** Late October golden hour: the sun 8 to 12 degrees up, raking across the trestle (plan 4.3). */
export const GOLDEN_HOUR = 0.8

/** Wintertal opens at dusk, Appalachian land at golden hour, every other world in daylight. */
export function openingHour(layout: Layout) {
  if (layout.land === 'winter') return WINTER_HOUR
  return layout.land === 'appalachian' ? GOLDEN_HOUR : DAY_HOUR
}

/**
 * The state a layout opens with. A different layout always starts running, in its own
 * light, with its first train on the controller. Its trains keep the speed, throttle,
 * brake, direction and lights written in the layout itself.
 */
export function opening(layout: Layout): Operating {
  return { paused: false, time: openingHour(layout), active: layout.trains[0]?.id ?? '' }
}

/**
 * The state after an edit, undo or redo redraws the same railway. Pause and light stay;
 * the controller keeps its train while that train still exists.
 */
export function continuing(state: Operating, layout: Layout): Operating {
  const kept = layout.trains.some((t) => t.id === state.active)
  return { ...state, active: kept ? state.active : (layout.trains[0]?.id ?? '') }
}

/** Whether a newly opened layout can be heard. */
export type Hearing = 'on' | 'off' | 'unavailable'

const hearing: Record<Hearing, string> = {
  on: 'Sound is on.',
  off: 'Sound is off. Tap the speaker to turn it on.',
  unavailable: 'Sound is not available on this device.',
}

/**
 * A newly opened layout's message. Sound on or off is the player's choice, so it carries
 * over from the previous layout, and the message always says which, so a layout never
 * opens silent without saying why.
 */
export function withSound(message: string, sound: Hearing) {
  return `${message.replace(/\.$/, '')}. ${hearing[sound]}`
}

type Controller = Pick<Train, 'throttle' | 'brake'>

/** The power the controller shows and the motor receives, 0 to 1. An applied brake cuts it. */
export function powerSetting(train: Controller) {
  return train.brake ? 0 : train.throttle
}

/**
 * Apply or release the brake. Either way the throttle closes, so the controller reads 0%
 * while braked and letting the brake off alone never drives the train away, even for a
 * layout saved with a braked train at an open throttle.
 */
export function setBrake(train: Controller, on: boolean) {
  train.brake = on
  train.throttle = 0
}

/**
 * Move the throttle to a percentage. Opening it releases an applied brake, as the guide
 * describes. A request that leaves a braked controller at 0% keeps the brake on, so
 * pressing throttle down while braking never weakens the brake. Returns whether
 * anything changed.
 */
export function setPower(train: Controller, percent: number) {
  const throttle = clamp(percent, 0, 100) / 100
  if (train.brake && throttle === 0) return false
  const changed = train.brake || train.throttle !== throttle
  train.throttle = throttle
  train.brake = false
  return changed
}
