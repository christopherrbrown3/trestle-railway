import {
  Armchair,
  Brush,
  Building2,
  ChevronLeft,
  ChevronRight,
  Church,
  Copy,
  Cross,
  Crosshair,
  Droplets,
  Fence,
  Flag,
  Flower2,
  Grid3x3,
  Hotel,
  House,
  Houses,
  type IconNode,
  LampFloor,
  Layers,
  Leaf,
  Luggage,
  Mail,
  Minus,
  Mountain,
  MousePointer2,
  Pickaxe,
  Play,
  Plus,
  Pyramid,
  Redo2,
  RotateCcw,
  RotateCw,
  Rows3,
  Shrub,
  Signpost,
  Spline,
  Store,
  TrainFront,
  TrainTrack,
  Trash2,
  TreeDeciduous,
  TreePine,
  Trees,
  Undo2,
  UserRound,
  Van,
  Warehouse,
  X,
} from 'lucide'
import { Vector3 } from 'three'
import {
  addRail,
  moveRailNode,
  previewRail,
  type RailOptions,
  type RailSpot,
  type RailTemplate,
  removeRail,
  reshapeRail,
  setRailStructure,
} from '../build/rail-tools.ts'
import { holds, lengthCentre, pickAt, pieceAt, polyline, type Target } from '../editor/pick.ts'
import { PRESETS, startCircuit } from '../editor/presets.ts'
import {
  changePiece,
  duplicatePiece,
  faceTrack,
  footprint,
  type Group,
  isTree,
  type NewPiece,
  normal,
  pieceOf,
  placePiece,
  RAIL_TOP,
  removePiece,
  restingLift,
  SCENERY,
  siteProblem,
} from '../editor/scenery.ts'
import { Session } from '../editor/session.ts'
import {
  BRUSHES,
  type Brush as BrushKind,
  dabs,
  dwell,
  type Rest,
  SIZES,
  type Size,
  sculpt,
} from '../editor/terrain.ts'
import {
  moveTrain,
  placeTrain,
  reformTrain,
  removeTrain,
  trainLength,
  trainOf,
  turnTrain,
} from '../editor/trains.ts'
import { offered } from '../preview.ts'
import {
  BRIDGE_STYLES,
  type BridgeStyle,
  type Cursor,
  type Point,
  RailGraph,
  STOCK,
  type Structure,
  trainPoses,
  type Vehicle,
} from '../rail/index.ts'
import type { Railway } from '../view/railway.ts'
import { surfaceY, type Trial } from '../world/field.ts'
import { abs, clamp, cos, hypot, PI, sin } from '../world/math.ts'
import { type Kind, type Layout, objects, type Placement } from '../world/types.ts'
import { metres } from '../world/units.ts'
import { control, el, icon, type Panels, safe } from './common.ts'
import { configureTrain } from './consist.ts'
import {
  blankDraft,
  COLOR,
  copyDraft,
  type Draft,
  placedName,
  sameDraft,
  vehicleSvg,
} from './consist-model.ts'
import type { Desk } from './desk.ts'
import { type Mark, Overlay, type Projection, type Tone } from './editor-overlay.ts'
import './editor.css'
import {
  bridgeStyles,
  GROUPS,
  groupAt,
  landTheme,
  plateCount,
  plated,
  summerPlate,
  THEMES,
  type TrayTheme,
  themeKinds,
  trayThemes,
} from './tray-model.ts'

export type Tool = 'select' | 'track' | 'scenery' | 'terrain' | 'trains'
const TOOLS: [Tool, string, IconNode][] = [
  ['select', 'Select', MousePointer2],
  ['track', 'Track', TrainTrack],
  ['scenery', 'Scenery', TreePine],
  ['terrain', 'Terrain', Brush],
  ['trains', 'Trains', TrainFront],
]
const HINTS: Record<Tool, string> = {
  select: 'Tap track, scenery or a train to inspect it. Drag a selection to move it.',
  track:
    'Drag to lay track, or tap both ends. Start on a line for a junction; cross one for a diamond.',
  scenery: 'Choose a piece to place, or tap one on the board to change it.',
  terrain:
    'Drag to shape the ground, or hold still to keep going. Flatten levels to where you start.',
  trains: 'Tap or drag along a line to set the next train down. Tap a train to edit it.',
}
const STRUCTURES: [Structure, string][] = [
  ['ground', 'Ground'],
  ['bridge', 'Bridge'],
  ['tunnel', 'Tunnel'],
]
/** The kinds this build offers. Production builds leave out the kinds that are not ready. */
const PALETTE: Kind[] = offered([...objects], (kind) => SCENERY[kind].ready)
/** The tray themes this build offers. The theme control appears only when there is more than one. */
const TRAY_THEMES = trayThemes(PALETTE)
/** The bridge styles this build offers. The style picker appears only when there is more than one. */
const STYLES = bridgeStyles()
/** Drawn plates for the scenery shelf while its photographed sheet is loading or missing. */
const MARKS: Record<Kind, IconNode> = {
  pine: TreePine,
  larch: TreePine,
  birch: TreeDeciduous,
  shrub: Shrub,
  boulder: Mountain,
  station: TrainFront,
  platform: Rows3,
  chalet: House,
  church: Church,
  inn: Hotel,
  shed: Warehouse,
  van: Van,
  bench: Armchair,
  traveler: UserRound,
  luggage: Luggage,
  lamp: LampFloor,
  fence: Fence,
  oak: TreeDeciduous,
  maple: Leaf,
  poplar: Trees,
  laurel: Flower2,
  outcrop: Layers,
  coalpile: Pyramid,
  depot: Building2,
  tipple: Pickaxe,
  camphouse: Houses,
  store: Store,
  chapel: Cross,
  tank: Droplets,
  signal: Flag,
  mailcart: Mail,
  crossbuck: Signpost,
}
let plates: Promise<number> | undefined
/**
 * Load and decode the scenery sheet once, so its plates appear complete or not at all. It resolves
 * to the number of plates the strip holds, one for each of the first kinds in `objects`.
 */
function loadPlates() {
  if (!plates) {
    const img = new Image()
    img.src = './scenery.png'
    // A failed sheet is tried again the next time the shelf opens.
    plates = img.decode().then(
      () => plateCount(img.naturalWidth, img.naturalHeight),
      (err) => {
        plates = undefined
        throw err
      },
    )
  }
  return plates
}
/** Plates in the loaded sheet. A kind past the end of the strip keeps its drawn mark. */
let plateTotal = 0
/** Give a bridge track its style. Arch is left out, so a layout with only arches stays format 1. */
function styleRails(layout: Layout, ids: readonly string[], style: BridgeStyle) {
  for (const track of layout.network.tracks) {
    if (!ids.includes(track.id)) continue
    if (track.structure === 'bridge' && style !== 'arch') track.style = style
    else delete track.style
  }
}
/** A track's structure as the tray describes it, with its bridge style once there is a choice. */
function structureName(structure: Structure, style: BridgeStyle = 'arch') {
  return structure === 'bridge' && STYLES.length > 1
    ? `${BRIDGE_STYLES[style].label.toLowerCase()} bridge`
    : structure
}
/** The width of the fade at each end of the scenery strip, as in editor.css. */
const FADE = 60
/** Fade whichever end of a sideways strip of choices has more beyond it. */
function shelfEdges(strip: Element) {
  const frame = strip.parentElement
  const left = strip.scrollLeft > 1
  const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1
  frame?.classList.toggle('more-left', left)
  frame?.classList.toggle('more-right', right)
  // A rule between groups that comes to rest under an arrow's fade reads as a stray line.
  const view = strip.getBoundingClientRect()
  for (const rule of strip.querySelectorAll<HTMLElement>('.rule')) {
    const r = rule.getBoundingClientRect()
    const under = (left && r.left - view.left < FADE) || (right && view.right - r.right < FADE)
    rule.style.visibility = under ? 'hidden' : ''
  }
}
/** Slide the shelf, or cut straight to the place when the player prefers less motion. */
const glide = (): ScrollBehavior =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
const matches = (a: Target | undefined, b: Target) => a?.kind === b.kind && a.id === b.id
const PLURAL: Record<Vehicle, string> = {
  electric: 'electrics',
  diesel: 'diesels',
  coach: 'coaches',
  boxcar: 'boxcars',
  flatbed: 'flatbeds',
  northern: 'Northerns',
  northerntender: 'tenders',
  daycoach: 'day coaches',
  observation: 'observation cars',
  widecab: 'wide-cab diesels',
  hopper: 'hoppers',
  emptyhopper: 'empty hoppers',
}
/** Vehicles whose id does not read as a word. */
const SINGULAR: Partial<Record<Vehicle, string>> = {
  northern: 'Northern',
  northerntender: 'tender',
  daycoach: 'day coach',
  observation: 'observation car',
  widecab: 'wide-cab diesel',
  emptyhopper: 'empty hopper',
}
export const buildHelp = [
  ['1 – 5', 'Select, track, scenery, terrain, trains'],
  ['Drag · tap tap', 'Lay track with a live preview'],
  ['Two fingers · Shift + drag', 'Move the view while a tool is active'],
  ['Right-drag · , .', 'Turn the view'],
  ['Arrows', 'Nudge the selection or move the view'],
  ['Enter', 'Show the crosshair, then use the tool there'],
  ['R · [ ]', 'Rotate, lower or raise the selection'],
  ['C', 'Curved or straight track'],
  ['D · Delete', 'Duplicate or remove the selection'],
  ['⌘Z · ⇧⌘Z', 'Undo and redo'],
  ['Esc', 'Cancel, clear the selection or stop placing'],
]

type Press = {
  x: number
  y: number
  moved: boolean
  /** What a drag does once it moves past the tap threshold. */
  mode:
    | 'orbit'
    | 'pan'
    | 'draw'
    | 'piece'
    | 'node'
    | 'bend'
    | 'shift'
    | 'train'
    | 'paint'
    | 'place'
    | 'set'
  spot?: RailSpot
  grab?: Point
  /** For a piece: the pixels from its foot on the ground to the finger or cursor. */
  offset?: { x: number; y: number }
  /** What a press that never moves selects, when it began on the selection but over something else. */
  under?: Target
  trail?: [number, number][]
  /** For a brush: where it was held still, and for how many seconds it has been so now. */
  rests?: Rest[]
  still?: number
  /** Where on the screen the brush last took up a place, to tell a rest from a move. */
  rested?: { x: number; y: number }
  level?: number
  cancelled?: boolean
}
type Preview = { marks: Mark[]; label?: { at: Point; text: string; tone: Tone }; commit?: () => void }

/** How far a finger or cursor may stray, in pixels, and still count as held in one place. */
const SLOP = 6
const temp = new Vector3()
const round = (n: number, k = 100) => Math.round(n * k) / k
const grid = (n: number, step = 0.5) => Math.round(n / step) * step

/** The builder. Edits are draft transactions on the live layout, previewed through the camera. */
export class Editor {
  readonly game: Railway
  readonly panels: Panels
  readonly desk: Desk
  readonly session: Session
  readonly overlay: Overlay
  tool: Tool = 'select'
  selection?: Target
  private root = el('#workshop')
  private tray: HTMLElement
  private curve = false
  private structure: Structure = 'ground'
  /** The style of the next bridge laid. */
  private style: BridgeStyle = 'arch'
  /** The scenery tray's theme, chosen by hand. Unset, it follows the open layout's land. */
  private theme?: TrayTheme
  private level = 0
  private kind: Kind = 'pine'
  /** Whether a tap with the Scenery tool sets the chosen kind down. It stays so, for planting many. */
  private placing = true
  /** Where the scenery shelf was left. Unset, it opens at the start of its current group. */
  private shelfOffset?: number
  /** The scenery group on show. */
  private group: Group = GROUPS[0]
  /** The group tab just pressed, kept lit until the shelf is moved by hand. */
  private aimed = false
  private shelfSize = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      shelfEdges(target)
      if (target.matches('.ed-shelf')) this.markGroup(target)
    }
  })
  private yaw?: number
  private brush: BrushKind = 'raise'
  private size: Size = 'medium'
  /**
   * The design the trains tool sets down next. It is a template, not a train on
   * the layout, and starts afresh whenever a different layout opens.
   */
  private consist: Draft
  /** Counts layouts opened, so a dialog left over from an earlier one cannot set the template. */
  private opened = 0
  private snap = true
  private anchor?: RailSpot
  private press?: Press
  private pointer?: { x: number; y: number }
  private hover?: Target
  private preview?: Preview
  private dirty = true
  private keyboard = false
  /** When the last picture was drawn, in milliseconds, for a brush held still. */
  private ticked = 0
  /** Where the camera was then. */
  private eye = new Vector3()
  private gliding = false
  private touches = new Set<number>()
  private modifiers = { shift: false, alt: false, button: 0, mouse: true }
  private holding = false
  constructor(game: Railway, panels: Panels, desk: Desk) {
    this.game = game
    this.panels = panels
    this.desk = desk
    this.consist = this.firstDraft()
    this.overlay = new Overlay(el('#app'))
    this.session = new Session({
      get layout() {
        return game.layout
      },
      async apply(layout: Layout) {
        if (!(await game.replace(layout)))
          throw new Error('Another layout opened while this edit was drawn.')
      },
    })
    this.session.onChange = () => this.syncBar()
    this.root.innerHTML = `<section class="ed-tray casing" aria-label="Tool options"></section>
<div class="ed-bar">
 <div class="casing ed-history" role="group" aria-label="History">${control('ed-undo', 'Undo', Undo2)}${control('ed-redo', 'Redo', Redo2)}</div>
 <nav class="casing ed-tools" role="toolbar" aria-label="Build tools">${TOOLS.map(([t, label, shape], i) => control(`ed-tool-${t}`, `${label} (${i + 1})`, shape, label, `aria-pressed="${t === this.tool}"`)).join('')}</nav>
 ${control('ed-done', 'Run trains', Play, 'Run', 'class="casing ed-done"')}
</div>
<div class="casing ed-view" role="group" aria-label="View">${control('ed-view-left', 'Turn view left', RotateCcw)}${control('ed-view-tilt', 'Tilt view', Grid3x3)}${control('ed-view-right', 'Turn view right', RotateCw)}</div>`
    this.tray = el('.ed-tray', this.root)
    // A mouse wheel scrolls a sideways strip of choices, so the last ones are reachable without a trackpad.
    this.tray.addEventListener(
      'wheel',
      (e) => {
        const strip = (e.target as Element).closest<HTMLElement>('.ed-shelf, .ed-row')
        if (!strip || e.deltaX || e.ctrlKey || strip.scrollWidth <= strip.clientWidth + 1) return
        const was = strip.scrollLeft
        strip.scrollLeft += e.deltaY
        // At either end the wheel goes back to scrolling the tray.
        if (strip.scrollLeft !== was) e.preventDefault()
      },
      { passive: false },
    )
    const canvas = game.film.renderer.domElement
    // Seen before the shared gesture handler so a second finger can cancel a stroke.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.target !== canvas) return
        this.touches.add(e.pointerId)
        this.modifiers = {
          shift: e.shiftKey,
          alt: e.altKey,
          button: e.button,
          mouse: e.pointerType === 'mouse',
        }
        this.keyboard = false
        if (this.touches.size > 1 && this.press) this.press.cancelled = true
      },
      true,
    )
    const lift = (e: PointerEvent) => this.touches.delete(e.pointerId)
    window.addEventListener('pointerup', lift, true)
    // Focus on a control means the keys are for it, so the scene crosshair goes until called again.
    document.addEventListener('focusin', (e) => {
      if (!this.keyboard || e.target === document.body) return
      this.keyboard = false
      this.dirty = true
    })
    window.addEventListener(
      'pointercancel',
      (e) => {
        lift(e)
        // The system took the gesture away, so what it was doing is dropped and not committed.
        if (this.press) this.press.cancelled = true
      },
      true,
    )
    canvas.addEventListener('pointerleave', () => {
      if (!this.press) {
        this.pointer = undefined
        this.hover = undefined
        this.dirty = true
      }
    })
  }

  get active() {
    return this.game.building
  }

  enter() {
    const { game } = this
    if (game.building) return
    game.building = true
    if (!game.layout.network.tracks.length && this.tool === 'select') this.tool = 'track'
    this.panels.dismiss()
    this.desk.sync()
    this.frameBoard()
  }
  leave() {
    const { game } = this
    if (!game.building) return
    this.cancel()
    this.selection = undefined
    game.building = false
    game.setView(game.train ? 'follow' : 'overview')
    this.overlay.clear()
    this.overlay.render(this.view(), false)
    this.desk.sync()
  }
  /** Overlook the whole board from above. */
  private frameBoard() {
    const { game } = this
    game.rig.build(game.field)
    this.render()
    this.desk.sync()
  }
  /**
   * The next train to place starts as a copy of the train being driven, so each layout
   * offers its own stock: an electric on Lichtensee, a diesel in Wintertal's snow. An empty
   * board starts from the plain starter.
   */
  private firstDraft(): Draft {
    const { game } = this
    const driven = game.train ?? game.layout.trains[0]
    if (!driven) return blankDraft()
    return { ...copyDraft(driven), name: placedName(driven.name, game.layout.trains) }
  }
  /** A different layout was opened. Its history starts empty. */
  loaded(build: boolean) {
    this.cancel()
    this.selection = undefined
    this.consist = this.firstDraft()
    this.theme = undefined
    this.shelfOffset = undefined
    this.group = GROUPS[0]
    this.opened++
    this.session.clear()
    if (build) {
      if (this.game.building) this.frameBoard()
      else this.enter()
    } else this.leave()
  }

  // Pointer hooks, called by the shared gesture handler while building.
  begin(x: number, y: number): boolean {
    if (!this.active || this.session.busy) return false
    const { shift, button, alt } = this.modifiers
    this.pointer = { x, y }
    if (button === 2 || (alt && button === 0)) {
      this.press = { x, y, moved: false, mode: 'orbit' }
      return true
    }
    if (shift || button === 1) return false
    const press = this.startPress(x, y)
    if (!press) return false
    this.press = press
    this.dirty = true
    return true
  }
  move(x: number, y: number) {
    if (!this.active) return
    const press = this.press
    if (press?.mode === 'orbit' && this.pointer) {
      this.game.rig.turn(x - this.pointer.x, y - this.pointer.y)
    } else if (press && !press.moved && hypot(x - press.x, y - press.y) > SLOP) {
      press.moved = true
      // Only a tap sets a piece down. A drag over open ground moves the view, as with Select.
      if (press.mode === 'place') press.mode = 'pan'
    }
    if (press?.mode === 'pan' && this.pointer) {
      const { clientHeight } = this.game.film.renderer.domElement
      this.game.rig.pan(x - this.pointer.x, y - this.pointer.y, clientHeight)
    }
    // A resting finger is never quite still. Only a real move ends the rest and takes the brush on.
    const from = press?.rested ?? press
    if (press?.mode === 'paint' && from && hypot(x - from.x, y - from.y) > SLOP) {
      press.rested = { x, y }
      press.still = 0
      const g = this.game.ground(x, y)
      if (g) press.trail?.push([g.x, g.z])
    }
    this.pointer = { x, y }
    this.dirty = true
  }
  end() {
    const press = this.press
    // A quick tap can end before any frame has drawn its preview.
    const looking = press?.mode === 'orbit' || press?.mode === 'pan'
    if (press && !press.cancelled && !looking && !this.holding) this.refresh()
    this.press = undefined
    this.dirty = true
    if (!press || press.cancelled || looking) {
      this.preview = undefined
      return
    }
    this.finish(press)
  }
  tap(x: number, y: number) {
    if (!this.active || this.session.busy) return
    this.pointer = { x, y }
    this.select(this.pick(x, y))
  }

  frame() {
    this.game.surveying = this.active && this.tool === 'terrain'
    const now = performance.now()
    const passed = (now - this.ticked) / 1000
    this.ticked = now
    if (!this.active) return
    this.hold(passed)
    // The view glides after a key. What lies under the crosshair is looked up once it has settled,
    // as finding the ground on a large board takes longer than a picture.
    const eye = this.game.camera.position
    const gliding = this.eye.distanceTo(eye) > 0.02
    if (this.keyboard && this.gliding && !gliding) this.dirty = true
    this.gliding = gliding
    this.eye.copy(eye)
    if (this.dirty && !this.holding) {
      this.dirty = false
      this.refresh()
    }
    this.overlay.render(this.view(), true)
  }

  /** A raising or lowering brush held in one place goes on working there. */
  private hold(dt: number) {
    const press = this.press
    const spot = press?.trail?.at(-1)
    if (press?.mode !== 'paint' || press.cancelled || !spot || this.brush === 'flatten') return
    press.rests ??= []
    press.still = dwell(press.rests, press.still ?? 0, dt, ...spot)
    this.dirty = true
  }

  key(e: KeyboardEvent): boolean {
    if (!this.active || this.panels.dialog.open) return false
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return false
    const k = e.key.toLowerCase()
    const mod = e.metaKey || e.ctrlKey
    if (mod && (k === 'z' || k === 'y')) {
      e.preventDefault()
      void this.action(k === 'y' || e.shiftKey ? 'ed-redo' : 'ed-undo')
      return true
    }
    if (mod || e.altKey) return false
    if (e.key === 'Escape') {
      // An open menu closes first.
      if (!this.panels.pop.hidden) return false
      if (this.press || this.anchor) this.cancel()
      else if (this.selection) this.select(undefined)
      else if (this.tool === 'scenery' && this.placing) this.stopPlacing()
      else if (this.keyboard) this.keyboard = false
      else return false
      this.dirty = true
      return true
    }
    if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return false
    const nudge = e.shiftKey ? 5 : 0.5
    const arrows: Record<string, [number, number]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1],
    }
    let command = ''
    if (/^[1-5]$/.test(k)) command = `ed-tool-${TOOLS[Number(k) - 1][0]}`
    else if (k === 'delete' || k === 'backspace') command = 'ed-sel-delete'
    else if (k === 'r') command = e.shiftKey ? 'ed-rot-left' : 'ed-rot-right'
    else if (k === '[') command = 'ed-down'
    else if (k === ']') command = 'ed-up'
    else if (k === 'c' && this.tool === 'track')
      command = this.curve ? 'ed-shape-straight' : 'ed-shape-curve'
    else if (k === 'd') command = 'ed-piece-copy'
    else if (k === 'f') command = 'ed-sel-focus'
    else if (k === ',') command = 'ed-view-left'
    else if (k === '.') command = 'ed-view-right'
    else if (k === '=' || k === '+') this.game.rig.zoom(0.8)
    else if (k === '-' || k === '_') this.game.rig.zoom(1.25)
    else if (k === 'enter') {
      // Enter belongs to a focused control. On the page itself it uses the tool only once the
      // crosshair shows what it will touch; the first press shows the crosshair.
      if (e.target instanceof Element && e.target !== document.body) return false
      if (this.keyboard) this.useAtCentre()
      else this.keyboard = true
    } else if (arrows[k]) {
      const [dx, dz] = arrows[k]
      this.keyboard = true
      // Held keys repeat faster than the scene rebuilds, so drop repeats while an edit is drawn.
      if (this.selection && (this.session.busy || this.holding)) return true
      if (!this.nudge(dx * nudge, dz * nudge)) this.game.rig.pan(-dx * 60, -dz * 60, innerHeight)
    } else if (['c', ' ', 'b', 'l', 'w', 'a', 's', 'q'].includes(k) || k === 'arrowup') return true
    else return false
    e.preventDefault()
    if (command && !e.repeat) void this.action(command).catch((err) => this.panels.report(err))
    else if (command && /rot|up|down/.test(command) && !this.session.busy)
      void this.action(command).catch((err) => this.panels.report(err))
    this.dirty = true
    return true
  }

  async action(cmd: string, trigger?: HTMLElement): Promise<void> {
    const [, verb, arg] = cmd.split('-')
    const { game, session } = this
    const sel = this.selection
    switch (verb) {
      case 'tool':
        this.cancel()
        this.tool = arg as Tool
        this.placing = true
        this.selection = undefined
        this.yaw = undefined
        return this.render()
      case 'done':
        this.leave()
        return
      case 'undo':
      case 'redo':
        this.cancel()
        if (await session[verb]()) {
          this.changed()
          this.panels.toast(verb === 'undo' ? 'Undone' : 'Redone', 1200)
        }
        return
      case 'shape':
        this.curve = arg === 'curve'
        return this.render()
      case 'structure':
        this.structure = arg as Structure
        return this.render()
      case 'style':
        this.style = arg as BridgeStyle
        return this.render()
      case 'theme':
        // The selected kind stays chosen even where this theme does not show it.
        if (arg === this.trayTheme()) return
        this.theme = arg as TrayTheme
        this.shelfOffset = undefined
        return this.render()
      case 'group':
        this.group = arg as Group
        this.aimed = true
        this.showGroup(true)
        return
      case 'more': {
        const shelf = el('.ed-shelf', this.tray)
        this.aimed = false
        shelf.scrollBy({
          left: shelf.clientWidth * (arg === 'left' ? -0.7 : 0.7),
          behavior: glide(),
        })
        return
      }
      case 'level':
        this.level = clamp(this.level + (arg === 'up' ? 1 : -1), -12, 30)
        return this.render()
      case 'snap':
        this.snap = !this.snap
        return this.render()
      case 'preset':
        return this.commit(
          (d) => startCircuit(d, game.field, arg as RailTemplate),
          ({ train }) => {
            this.tool = 'select'
            this.selection = { kind: 'train', id: train.id }
            game.active = train.id
            this.panels.toast(`${PRESETS[arg as RailTemplate].label} laid. Press Run to drive.`)
          },
        )
      case 'kind':
        this.kind = arg as Kind
        this.placing = true
        this.yaw = undefined
        return this.render()
      case 'stop': {
        // The button goes with the state it ends, so a keyboard carries on from the chosen plate.
        const keyed = trigger?.matches(':focus-visible')
        this.stopPlacing()
        if (keyed) this.tray.querySelector<HTMLElement>(`[data-action=ed-kind-${this.kind}]`)?.focus()
        return
      }
      case 'brush':
        this.brush = arg as BrushKind
        return this.render()
      case 'size':
        this.size = arg as Size
        return this.render()
      case 'consist': {
        const opened = this.opened
        const chosen = await configureTrain(
          this.panels,
          this.consist,
          false,
          game.layout.gauge ?? 'metre',
        )
        // A different layout opened while the dialog was up; its own starter stands.
        if (!chosen || this.opened !== opened) return this.render()
        this.consist = chosen
        this.render()
        const placed = placedName(chosen.name, game.layout.trains)
        this.panels.toast(
          game.layout.network.tracks.length
            ? `Tap a line to set ${placed} down.`
            : `Lay some track, then tap it to set ${placed} down.`,
        )
        return
      }
      case 'pick': {
        // A train listed in the Trains tray, chosen to inspect or edit.
        const train = game.layout.trains[Number(arg)]
        if (!train) return this.render()
        // Read before the tray redraws and the chosen button is gone.
        const keyed = trigger?.matches(':focus-visible')
        this.select({ kind: 'train', id: train.id })
        if (keyed) this.tray.querySelector<HTMLElement>('[data-action=ed-train-edit]')?.focus()
        return
      }
      case 'view':
        if (arg === 'tilt') {
          const rig = game.rig
          // Alternate between a plan view and a three-quarter view.
          rig.turn(0, (rig.camera.position.y - rig.subject.y) / rig.radius > 0.93 ? -150 : 300)
        } else game.rig.turn(arg === 'left' ? -131 : 131, 0)
        return
      case 'sel':
        if (arg === 'close') return this.select(undefined)
        if (arg === 'focus' && sel) return this.focus(sel)
        if (arg === 'delete' && sel) return this.remove(sel)
        return
      case 'rot':
      case 'up':
      case 'down':
        return this.adjust(verb, arg)
      case 'track': {
        if (sel?.kind !== 'track') return
        const id = sel.id
        if (arg === 'straight' || arg === 'curve')
          return this.noted((d) => reshapeRail(d, id, arg === 'curve' ? { curve: true } : {}))
        return
      }
      case 'bend': {
        if (sel?.kind !== 'track') return
        const id = sel.id
        const bow = this.bow(id)
        const step = Math.max(1, game.graph.length(id) * 0.05) * (arg === 'left' ? -1 : 1)
        return this.noted((d) => reshapeRail(d, id, { bow: round(bow + step) }))
      }
      case 'set': {
        if (sel?.kind !== 'track') return
        const id = sel.id
        // A bridge keeps its style through a change of structure only while it stays a bridge.
        return this.noted((d) => {
          const warnings = setRailStructure(d, id, arg as Structure)
          styleRails(d, [id], arg === 'bridge' ? this.styleOf(id) : 'arch')
          return warnings
        })
      }
      case 'restyle': {
        if (sel?.kind !== 'track') return
        const id = sel.id
        return this.noted((d) => {
          const warnings = setRailStructure(d, id, 'bridge')
          styleRails(d, [id], arg as BridgeStyle)
          return warnings
        })
      }
      case 'route': {
        if (sel?.kind !== 'node') return
        const id = sel.id
        return this.commit((d) => {
          const graph = new RailGraph(d.network)
          const choices = graph.branches(id)
          const now = choices.indexOf(graph.selected(id) ?? '')
          d.network.switches[id] = choices[(now + 1) % choices.length]
        })
      }
      case 'piece':
        if (arg === 'copy' && sel?.kind === 'piece') {
          const id = sel.id
          return this.commit(
            (d) => duplicatePiece(d, game.field, id),
            (copy) => this.select({ kind: 'piece', id: copy.id }),
          )
        }
        if (sel?.kind === 'piece') {
          const piece = pieceOf(game.layout, sel.id)
          const scale = arg === 'larger' ? piece.scale * 1.15 : piece.scale / 1.15
          const id = sel.id
          return this.commit((d) => changePiece(d, game.field, id, { scale: round(scale) }))
        }
        return
      case 'train': {
        if (sel?.kind !== 'train') return
        const id = sel.id
        if (arg === 'turn') return this.commit((d) => turnTrain(d, id))
        if (arg === 'edit') {
          const chosen = await configureTrain(
            this.panels,
            trainOf(game.layout, id),
            true,
            game.layout.gauge ?? 'metre',
          )
          // Confirming without a change leaves the train and the undo history alone.
          const current = game.layout.trains.find((t) => t.id === id)
          if (chosen && !(current && sameDraft(chosen, current)))
            return this.commit((d) => reformTrain(d, id, chosen))
        }
        return
      }
    }
  }

  // Interaction

  private startPress(x: number, y: number): Press | undefined {
    const { game } = this
    if (this.tool === 'track') return { x, y, moved: false, mode: 'draw', spot: this.spotAt(x, y) }
    if (this.tool === 'terrain') {
      const g = game.ground(x, y)
      if (!g) return
      return {
        x,
        y,
        moved: false,
        mode: 'paint',
        trail: [[g.x, g.z]],
        level: game.field.at(g.x, g.z),
      }
    }
    if (this.tool === 'scenery') return this.pieceDrag(x, y) ?? { x, y, moved: false, mode: 'place' }
    const hit = this.pick(x, y)
    if (this.tool === 'trains' && hit?.kind !== 'train') return { x, y, moved: false, mode: 'set' }
    // A selection is dragged directly. With a mouse, any object can be grabbed at once.
    const sel = this.selection
    const handle = sel?.kind === 'track' ? this.handleAt(sel.id, x, y) : undefined
    if (handle === 'bend' && sel?.kind === 'track') return { x, y, moved: false, mode: 'bend' }
    if (handle && sel?.kind === 'track') {
      this.selection = { kind: 'node', id: handle }
      return { x, y, moved: false, mode: 'node' }
    }
    const same = !!sel && matches(hit, sel)
    const held = !!sel && (same || this.holdsSelection(sel, x, y, hit))
    const target = held ? sel : this.modifiers.mouse ? hit : undefined
    if (!target) return
    if (!held) this.select(target)
    const grab = this.grabPoint(target, x, y)
    if (!grab) return
    const mode = target.kind === 'track' ? 'shift' : target.kind
    const offset = this.footOffset(target, x, y)
    return { x, y, moved: false, mode, grab, offset, under: held && !same ? hit : undefined }
  }

  /** A drag of the piece the Scenery tray is showing moves it, as its hint says. */
  private pieceDrag(x: number, y: number): Press | undefined {
    const sel = this.selection
    if (sel?.kind !== 'piece') return
    const hit = this.pick(x, y, { pieces: true })
    if (!matches(hit, sel) && !this.holdsSelection(sel, x, y, hit)) return
    const grab = this.grabPoint(sel, x, y)
    const offset = this.footOffset(sel, x, y)
    return grab && { x, y, moved: false, mode: 'piece', grab, offset }
  }

  private stopPlacing() {
    this.placing = false
    this.preview = undefined
    this.render()
  }

  /** The piece a tap with the Scenery tool selects, in place of setting another on top of it. */
  private standing(x: number, y: number) {
    const { game } = this
    const reach = this.modifiers.mouse || this.keyboard ? 0 : 10
    // A bench or a mail cart belongs on a platform, so there the platform is ground to place it on.
    const g =
      this.placing && !this.selection && SCENERY[this.kind].group === 'details'
        ? game.ground(x, y)
        : undefined
    const paved = !!g && restingLift(game.layout, this.kind, g.x, g.z, game.field) > 0
    const counts = (p: Placement) => !paved || (p.kind !== 'platform' && p.kind !== 'depot')
    return pieceAt(game.layout, game.field, this.view().project, x, y, reach, counts)
  }

  private finish(press: Press) {
    const { game } = this
    const at = this.pointer ?? press
    switch (press.mode) {
      case 'draw': {
        const spot = this.spotAt(at.x, at.y)
        if (!press.moved) {
          if (!spot) return
          if (!this.anchor) {
            this.anchor = spot
            return this.render()
          }
          if (hypot(spot.point.x - this.anchor.point.x, spot.point.z - this.anchor.point.z) < 1) {
            this.anchor = undefined
            return this.render()
          }
          return this.lay(this.anchor, spot, true)
        }
        if (press.spot && spot) return this.lay(press.spot, spot, false)
        return
      }
      case 'place': {
        const there = this.standing(at.x, at.y)
        // While a piece is being changed, a tap beside it only puts it down again.
        if (there || this.selection) this.select(there)
        else if (this.placing) this.preview?.commit?.()
        else this.select(this.pick(at.x, at.y, { pieces: true }))
        return
      }
      case 'paint': {
        const trail = press.trail ?? []
        const radius = SIZES[this.size]
        const brush = this.brush
        const { level, rests } = press
        return this.commit((d) => sculpt(d, game.field, brush, trail, radius, level, rests))
      }
      case 'set':
      case 'piece':
      case 'node':
      case 'bend':
      case 'shift':
      case 'train':
        if (!press.moved && press.mode !== 'set') {
          if (press.under) this.select(press.under)
          return
        }
        this.preview?.commit?.()
        if (!this.preview?.commit && press.mode === 'set') this.select(this.pick(at.x, at.y))
        return
    }
  }

  private lay(a: RailSpot, b: RailSpot, chain: boolean) {
    const options = this.railOptions()
    const style = this.style
    const end = b
    this.commit(
      (d) => {
        const edit = addRail(d, a, this.heightFor(a, end), options)
        styleRails(d, edit.tracks, style)
        return edit
      },
      (edit) => {
        const node = this.game.layout.network.nodes.find((n) => n.id === edit.end)
        this.anchor = chain && node ? { kind: 'node', node: node.id, point: { ...node } } : undefined
        if (edit.warnings.length) this.panels.toast(edit.warnings[0], 3600)
        this.render()
      },
    )
  }

  private useAtCentre() {
    const x = innerWidth / 2,
      y = innerHeight / 2
    this.pointer = { x, y }
    if (this.tool === 'track') {
      const spot = this.spotAt(x, y)
      if (!spot) return
      if (!this.anchor) {
        this.anchor = spot
        this.render()
      } else this.lay(this.anchor, spot, true)
      return
    }
    if (this.tool === 'select') return this.select(this.pick(x, y))
    const press: Press = { x, y, moved: true, mode: this.tool === 'trains' ? 'set' : 'place' }
    if (this.tool === 'terrain') {
      const g = this.game.ground(x, y)
      if (!g) return
      press.mode = 'paint'
      press.trail = [[g.x, g.z]]
      press.level = this.game.field.at(g.x, g.z)
    }
    this.press = press
    this.refresh()
    this.press = undefined
    this.finish(press)
  }

  private nudge(dx: number, dz: number) {
    const sel = this.selection
    const { game } = this
    // Arrow keys move along the screen, whichever way the view is turned.
    const yaw = Math.atan2(
      game.camera.position.x - game.rig.subject.x,
      game.camera.position.z - game.rig.subject.z,
    )
    const c = cos(yaw),
      s = sin(yaw)
    const x = dx * c + dz * s,
      z = -dx * s + dz * c
    if (sel?.kind === 'piece') {
      const piece = pieceOf(game.layout, sel.id)
      const id = sel.id
      void this.commit((d) => changePiece(d, game.field, id, { x: piece.x + x, z: piece.z + z }))
      return true
    }
    if (sel?.kind === 'node') {
      const node = game.layout.network.nodes.find((n) => n.id === sel.id)
      if (!node) return false
      const id = sel.id
      void this.noted((d) => moveRailNode(d, id, { x: node.x + x, y: node.y, z: node.z + z }))
      return true
    }
    return false
  }

  private async adjust(verb: string, arg?: string) {
    const { game } = this
    const sel = this.selection
    const sign = verb === 'up' || arg === 'right' ? 1 : -1
    if (sel?.kind === 'piece') {
      const piece = pieceOf(game.layout, sel.id)
      const id = sel.id
      const change =
        verb === 'rot'
          ? { yaw: normal(piece.yaw + (sign * PI) / 12) }
          : { lift: round(piece.lift + sign * (isTree(piece.kind) ? 0.25 : 0.1)) }
      return this.commit((d) => changePiece(d, game.field, id, change))
    }
    if (sel?.kind === 'node' && verb !== 'rot') {
      const node = game.layout.network.nodes.find((n) => n.id === sel.id)
      if (!node) return
      const id = sel.id
      return this.noted((d) => moveRailNode(d, id, { ...node, y: round(node.y + sign * 0.5) }))
    }
    if (this.tool === 'scenery' && verb === 'rot') {
      this.yaw = normal((this.yaw ?? 0) + (sign * PI) / 12)
      return this.render()
    }
    if (this.tool === 'track' && verb !== 'rot') return this.action(`ed-level-${verb}`)
  }

  private remove(sel: Target) {
    const { id } = sel
    const after = () => this.select(undefined)
    if (sel.kind === 'track') return this.commit((d) => removeRail(d, id), after)
    if (sel.kind === 'piece') return this.commit((d) => removePiece(d, id), after)
    if (sel.kind === 'train') return this.commit((d) => removeTrain(d, id), after)
    if (sel.kind === 'node') {
      // A joint goes with the track ends that meet at it.
      return this.commit((d) => {
        const tracks = d.network.tracks.filter((t) => t.a === id || t.b === id).map((t) => t.id)
        for (const track of tracks) removeRail(d, track)
      }, after)
    }
  }

  private focus(sel: Target) {
    const p = this.anchorOf(sel)
    if (p) this.game.rig.center(new Vector3(p.x, p.y, p.z), Math.min(this.game.rig.range, 160))
  }

  private cancel() {
    this.press = undefined
    if (!this.holding) this.game.mould()
    this.anchor = undefined
    this.preview = undefined
    this.dirty = true
  }

  private select(target?: Target) {
    this.selection = target
    this.anchor = undefined
    this.preview = undefined
    this.dirty = true
    if (target?.kind === 'train') this.game.active = target.id
    this.render()
  }

  private commit<T>(change: (draft: Layout) => T, done?: (result: T) => void) {
    this.holding = true
    return this.session
      .edit(change)
      .then((result) => {
        this.holding = false
        this.preview = undefined
        this.changed()
        done?.(result)
      })
      .catch((error) => {
        this.holding = false
        this.preview = undefined
        this.dirty = true
        this.panels.report(error)
      })
  }

  /**
   * Commit a rail edit and show its first soft note, as laying track does. A note never refuses
   * the edit.
   */
  private noted(change: (draft: Layout) => string[]) {
    return this.commit(change, (warnings) => {
      if (warnings.length) this.panels.toast(warnings[0], 3600)
    })
  }

  /** A bridge track's style. Absent means arch. */
  private styleOf(id: string): BridgeStyle {
    return this.game.layout.network.tracks.find((t) => t.id === id)?.style ?? 'arch'
  }

  /** The scenery tray's theme: the one chosen by hand, else the open layout's own. */
  private trayTheme(): TrayTheme {
    return this.theme ?? landTheme(this.game.layout.land, TRAY_THEMES)
  }

  private changed() {
    const { layout } = this.game
    const sel = this.selection
    const exists =
      !sel ||
      (sel.kind === 'track' && layout.network.tracks.some((t) => t.id === sel.id)) ||
      (sel.kind === 'node' && layout.network.nodes.some((n) => n.id === sel.id)) ||
      (sel.kind === 'piece' && layout.pieces.some((p) => p.id === sel.id)) ||
      (sel.kind === 'train' && layout.trains.some((t) => t.id === sel.id))
    if (!exists) this.selection = undefined
    if (this.anchor?.kind === 'node') {
      const id = this.anchor.node
      if (!layout.network.nodes.some((n) => n.id === id)) this.anchor = undefined
    } else this.anchor = undefined
    this.dirty = true
    this.render()
    this.desk.sync()
  }

  // Geometry helpers

  private view(): Projection {
    const { game } = this
    const camera = game.camera
    const focal = game.film.height / (2 * Math.tan((camera.fov * PI) / 360))
    return {
      project: (p) => game.project(temp.set(p.x, p.y, p.z)),
      scale: (p) => focal / Math.max(0.01, camera.position.distanceTo(temp.set(p.x, p.y, p.z))),
    }
  }

  private pick(x: number, y: number, only?: Parameters<typeof pickAt>[7]) {
    const { game } = this
    return pickAt(game.layout, game.graph, game.field, this.view().project, x, y, 22, only)
  }

  /**
   * Whether a press that did not pick the selection still holds it. A finger can only drag what is
   * selected, so anywhere on it will do. A cursor holds a piece by its outline alone, and still
   * takes hold of another train or piece in front of it at once.
   */
  private holdsSelection(sel: Target, x: number, y: number, hit?: Target) {
    const { game } = this
    const { mouse } = this.modifiers
    if (mouse && (sel.kind !== 'piece' || hit?.kind === 'train' || hit?.kind === 'piece'))
      return false
    const { project } = this.view()
    return holds(game.layout, game.graph, game.field, project, x, y, sel, mouse ? 0 : 22)
  }

  private railOptions(): RailOptions {
    return { curve: this.curve, structure: this.structure }
  }

  /** A snapped joint or line, or a free point on the ground at the chosen height. */
  private spotAt(x: number, y: number): RailSpot | undefined {
    const { game } = this
    const hit = this.pick(x, y, { nodes: true, tracks: true })
    if (hit?.kind === 'node') {
      const node = game.layout.network.nodes.find((n) => n.id === hit.id)
      if (node) return { kind: 'node', node: node.id, point: { x: node.x, y: node.y, z: node.z } }
    }
    if (hit?.kind === 'track') {
      const length = game.graph.length(hit.id)
      const track = game.layout.network.tracks.find((t) => t.id === hit.id)
      if (track && (hit.s < 1 || hit.s > length - 1)) {
        const id = hit.s < 1 ? track.a : track.b
        const node = game.layout.network.nodes.find((n) => n.id === id)
        if (node) return { kind: 'node', node: id, point: { x: node.x, y: node.y, z: node.z } }
      }
      const s = round(hit.s, 1000)
      const point = game.graph.sample({ track: hit.id, s, dir: 1 }).position
      return { kind: 'track', track: hit.id, s, point: { ...point } }
    }
    const g = game.ground(x, y)
    if (!g) return
    const half = { x: game.layout.width / 2 - 2.4, z: game.layout.depth / 2 - 2.4 }
    const px = clamp(this.snap ? grid(g.x) : g.x, -half.x, half.x)
    const pz = clamp(this.snap ? grid(g.z) : g.z, -half.z, half.z)
    return {
      kind: 'free',
      point: { x: px, y: round(game.field.at(px, pz) + RAIL_TOP + this.level), z: pz },
    }
  }

  /** Viaducts and tunnels run level from their start; ground track follows the land. */
  private heightFor(a: RailSpot, b: RailSpot): RailSpot {
    if (b.kind !== 'free' || this.structure === 'ground') return b
    return { ...b, point: { ...b.point, y: a.point.y } }
  }

  private anchorOf(t: Target): Point | undefined {
    const { game } = this
    if (t.kind === 'node') return game.layout.network.nodes.find((n) => n.id === t.id)
    if (t.kind === 'track') {
      const length = game.graph.length(t.id)
      return game.graph.sample({ track: t.id, s: length / 2, dir: 1 }).position
    }
    if (t.kind === 'piece') {
      const piece = game.layout.pieces.find((p) => p.id === t.id)
      return piece && { x: piece.x, y: surfaceY(game.field, piece), z: piece.z }
    }
    const train = game.layout.trains.find((tr) => tr.id === t.id)
    return train && game.graph.sample(train.cursor).position
  }

  private grabPoint(t: Target, x: number, y: number) {
    const p = this.anchorOf(t)
    if (!p) return
    const hit = this.game.plane(x, y, p.y)
    return hit ? { x: hit.x - p.x, y: 0, z: hit.z - p.z } : { x: 0, y: 0, z: 0 }
  }

  /** A piece keeps its distance on screen from the finger, so it never jumps, even held by its top. */
  private footOffset(t: Target, x: number, y: number) {
    const piece = t.kind === 'piece' && this.game.layout.pieces.find((p) => p.id === t.id)
    if (!piece) return
    const foot = this.view().project({
      x: piece.x,
      y: this.game.field.at(piece.x, piece.z),
      z: piece.z,
    })
    return { x: x - foot.x, y: y - foot.y }
  }

  private handleAt(trackId: string, x: number, y: number): string | undefined {
    const { game } = this
    const track = game.layout.network.tracks.find((t) => t.id === trackId)
    if (!track) return
    const { project } = this.view()
    const mid = this.anchorOf({ kind: 'track', id: trackId, s: 0 })
    const candidates: [string, Point | undefined][] = [
      ['bend', mid],
      [track.a, game.layout.network.nodes.find((n) => n.id === track.a)],
      [track.b, game.layout.network.nodes.find((n) => n.id === track.b)],
    ]
    for (const [id, p] of candidates) {
      if (!p) continue
      const s = project(p)
      if (s.visible && hypot(s.x - x, s.y - y) < 22) return id
    }
  }

  /** Signed metres from the chord midpoint to the curve, positive to the right. */
  private bow(id: string) {
    const { game } = this
    const span = game.graph.span(id)
    const mid = span.sample(span.length / 2, 1).position
    const dx = span.b.x - span.a.x,
      dz = span.b.z - span.a.z
    const len = Math.max(0.01, hypot(dx, dz))
    const cx = (span.a.x + span.b.x) / 2,
      cz = (span.a.z + span.b.z) / 2
    return ((mid.x - cx) * -dz + (mid.z - cz) * dx) / len
  }

  private probe(): Layout {
    const layout = this.game.layout
    return {
      ...layout,
      network: structuredClone(layout.network),
      trains: structuredClone(layout.trains),
    }
  }

  // Previews

  private refresh() {
    const marks: Mark[] = []
    this.preview = undefined
    const press = this.press
    // With the crosshair up, the preview shows what Enter would do there.
    const at = this.keyboard && !press ? { x: innerWidth / 2, y: innerHeight / 2 } : this.pointer
    // The ground rises and sinks under a brush at work, and settles when the stroke is dropped.
    const trial = press?.mode === 'paint' && !press.cancelled ? this.trial(press) : undefined
    this.game.mould(trial)
    if (press?.mode !== 'orbit' && press?.mode !== 'pan') {
      if (
        this.tool === 'track' &&
        at &&
        (press || this.anchor || this.modifiers.mouse || this.keyboard)
      )
        this.previewTrack(at.x, at.y, press)
      else if (
        this.tool === 'scenery' &&
        at &&
        (press ? press.mode === 'place' : this.modifiers.mouse || this.keyboard)
      )
        this.previewPiece(at.x, at.y)
      else if (this.tool === 'terrain' && at && (press || this.modifiers.mouse || this.keyboard))
        this.previewBrush(at.x, at.y, press, trial)
      else if (this.tool === 'trains' && at && press?.mode === 'set') this.previewTrain(at.x, at.y)
      else if (press?.moved && at) this.previewDrag(press, at.x, at.y)
    }
    if (this.selection) marks.push(...this.highlight(this.selection, 'select'))
    if (!press && at && this.modifiers.mouse && (this.tool === 'select' || this.tool === 'trains')) {
      this.hover = this.pick(at.x, at.y, this.tool === 'trains' ? { trains: true } : undefined)
      const sel = this.selection
      if (this.hover && !(sel && this.hover.kind === sel.kind && this.hover.id === sel.id))
        marks.push(...this.highlight(this.hover, 'ghost'))
    }
    if (this.anchor)
      marks.push({ kind: 'dot', at: this.anchor.point, tone: 'ok', size: 9, shape: 'pulse' })
    // The preview builders above replace this.preview.
    const preview = this.preview as Preview | undefined
    if (preview) marks.push(...preview.marks)
    if (this.keyboard)
      marks.push({ kind: 'dot', at: this.centre() ?? { x: 0, y: 0, z: 0 }, tone: 'ghost', size: 5 })
    this.overlay.marks = marks
    this.overlay.label = preview?.label
    this.root.dataset.dragging = String(!!press?.moved)
  }

  private centre() {
    const g = this.game.ground(innerWidth / 2, innerHeight / 2)
    return g && { x: g.x, y: g.y, z: g.z }
  }

  private highlight(t: Target, tone: Tone): Mark[] {
    const { game } = this
    if (t.kind === 'track') {
      const track = game.layout.network.tracks.find((tr) => tr.id === t.id)
      if (!track) return []
      const points = polyline(game.graph, t.id, 1.5).map((s) => s.point)
      const marks: Mark[] = [{ kind: 'band', points, width: 4.4, tone }]
      if (tone === 'select') {
        for (const id of [track.a, track.b]) {
          const n = game.layout.network.nodes.find((node) => node.id === id)
          if (n) marks.push({ kind: 'dot', at: n, tone, size: 8, shape: 'ring' })
        }
        const mid = this.anchorOf(t)
        if (mid) marks.push({ kind: 'dot', at: mid, tone, size: 8, shape: 'diamond' })
      }
      return marks
    }
    if (t.kind === 'node') {
      const n = game.layout.network.nodes.find((node) => node.id === t.id)
      return n ? [{ kind: 'dot', at: n, tone, size: 10, shape: 'ring' }] : []
    }
    if (t.kind === 'piece') {
      const piece = game.layout.pieces.find((p) => p.id === t.id)
      return piece ? this.box(piece, tone) : []
    }
    const train = game.layout.trains.find((tr) => tr.id === t.id)
    if (!train) return []
    return this.trainMarks(game.graph, train.id, game.layout, tone)
  }

  private trainMarks(graph: RailGraph, id: string, layout: Layout, tone: Tone): Mark[] {
    const train = layout.trains.find((t) => t.id === id)
    if (!train) return []
    // One outline per vehicle, over the body at roof height, so a consist reads car by car.
    return trainPoses(graph, train).map((pose): Mark => {
      const f = pose.front.position,
        r = pose.rear.position
      const len = Math.max(0.01, hypot(f.x - r.x, f.z - r.z))
      const ux = (f.x - r.x) / len,
        uz = (f.z - r.z) / len
      const half = STOCK[pose.vehicle].length / 2 - 0.35
      // The outline centres on the length centre, which the origin sits `offset` ahead of.
      const c = lengthCentre(pose)
      const y = c.y + 3.2
      const corner = (a: number, b: number) => ({
        x: c.x + ux * a - uz * b,
        y,
        z: c.z + uz * a + ux * b,
      })
      return {
        kind: 'area',
        points: [corner(half, 1.6), corner(half, -1.6), corner(-half, -1.6), corner(-half, 1.6)],
        tone,
      }
    })
  }

  /** A wire box on the ground, the height of the real model, so placement reads in any view. */
  private box(piece: Placement, tone: Tone): Mark[] {
    const { game } = this
    const base = surfaceY(game.field, piece)
    const height = SCENERY[piece.kind].height * piece.scale
    const corners = footprint(piece)
    const ground = corners.map((p) => ({ x: p.x, y: game.field.at(p.x, p.z) + piece.lift, z: p.z }))
    const top = corners.map((p) => ({ x: p.x, y: base + height, z: p.z }))
    const marks: Mark[] = [
      { kind: 'area', points: ground, tone },
      { kind: 'line', points: top, tone, closed: true, dashed: true },
    ]
    for (let i = 0; i < 4; i++)
      marks.push({ kind: 'line', points: [ground[i], top[i]], tone, dashed: true })
    return marks
  }

  private previewTrack(x: number, y: number, press?: Press) {
    const from = press?.moved ? press.spot : this.anchor
    const to = this.spotAt(x, y)
    if (!to) return
    const marks: Mark[] = [
      {
        kind: 'dot',
        at: to.point,
        tone: to.kind === 'free' ? 'ghost' : 'ok',
        size: to.kind === 'free' ? 5 : 8,
        shape: to.kind === 'node' ? 'ring' : undefined,
      },
    ]
    if (!from) {
      this.preview = { marks }
      return
    }
    const end = this.heightFor(from, to)
    if (hypot(end.point.x - from.point.x, end.point.z - from.point.z) < 0.5) {
      this.preview = { marks }
      return
    }
    const result = previewRail(this.game.layout, from, end, this.railOptions())
    const tone: Tone = result.error ? 'bad' : 'ok'
    marks.unshift({ kind: 'band', points: result.points, width: 4.4, tone })
    marks.push({
      kind: 'dot',
      at: from.point,
      tone,
      size: 7,
      shape: from.kind === 'node' ? 'ring' : undefined,
    })
    const mid = result.points[Math.floor(result.points.length / 2)]
    const facts = `${metres(result.length)} · ${abs(result.grade).toFixed(1)} %${this.structure === 'ground' ? '' : ` · ${structureName(this.structure, this.style)}`}`
    this.preview = {
      marks,
      label: {
        at: mid,
        text: result.error ?? (result.warnings[0] ? `${facts}\n${result.warnings[0]}` : facts),
        tone: result.error ? 'bad' : result.warnings.length ? 'ghost' : 'ok',
      },
    }
  }

  private previewPiece(x: number, y: number) {
    const { game } = this
    const there = this.standing(x, y)
    if (there?.kind === 'piece') {
      // What a tap would pick up here, so nobody expects a second piece.
      if (this.selection && matches(this.selection, there)) return
      const piece = pieceOf(game.layout, there.id)
      const { label, height } = SCENERY[piece.kind]
      const top = surfaceY(game.field, piece) + height * piece.scale
      this.preview = {
        marks: this.box(piece, 'ghost'),
        label: { at: { x: piece.x, y: top, z: piece.z }, text: `Select ${label}`, tone: 'ghost' },
      }
      return
    }
    if (!this.placing || this.selection) return
    const g = game.ground(x, y)
    if (!g) return
    const kind = this.kind
    const info = SCENERY[kind]
    const px = this.snap && !isTree(kind) ? grid(g.x, 0.25) : round(g.x)
    const pz = this.snap && !isTree(kind) ? grid(g.z, 0.25) : round(g.z)
    const yaw = this.yaw ?? (info.face ? faceTrack(game.graph, px, pz, info.face) : undefined) ?? 0
    const piece: Placement = {
      id: 'preview',
      kind,
      x: px,
      z: pz,
      yaw,
      scale: 1,
      lift: restingLift(game.layout, kind, px, pz, game.field),
      seed: 1,
    }
    const spec: NewPiece = { kind, x: px, z: pz, yaw: this.yaw }
    // Preview and commit face a depot by the same rule: automatically, and
    // only while the player has set no yaw of their own.
    const problem = siteProblem(game.layout, game.field, piece, spec.yaw === undefined)
    this.preview = {
      marks: this.box(piece, problem ? 'bad' : 'ok'),
      label: {
        at: { x: px, y: surfaceY(game.field, piece) + info.height, z: pz },
        text: problem ?? `Place ${info.label}`,
        tone: problem ? 'bad' : 'ok',
      },
      commit: problem
        ? () => this.panels.toast(problem)
        : () => void this.commit((d) => placePiece(d, game.field, game.graph, spec)),
    }
  }

  /** The ground as the stroke in hand would leave it. */
  private trial(press: Press) {
    const { game } = this
    const { trail = [], level, rests } = press
    return game.field.trial(
      dabs(game.layout, game.field, this.brush, trail, SIZES[this.size], level, rests),
    )
  }

  private previewBrush(x: number, y: number, press?: Press, trial?: Trial) {
    const { game } = this
    // A brush at work is drawn for every picture. It stands where its stroke has got to, which is
    // known, while finding the ground under the pointer takes 50 ms on the largest board.
    const spot = press?.trail?.at(-1)
    const g = spot ? { x: spot[0], z: spot[1] } : game.ground(x, y)
    if (!g) return
    const radius = SIZES[this.size]
    const tone = this.brush
    const height = (px: number, pz: number) => game.field.at(px, pz, trial?.heights)
    const ring = (cx: number, cz: number, r: number) =>
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * 2 * PI
        const px = cx + cos(a) * r,
          pz = cz + sin(a) * r
        return { x: px, y: height(px, pz) + 0.3, z: pz }
      })
    const edge = ring(g.x, g.z, radius)
    // The label stands above the brush, clear of the ground it is changing.
    const { project } = this.view()
    const crest = edge.reduce((top, p) => (project(p).y < project(top).y ? p : top))
    const marks: Mark[] = [
      { kind: 'line', points: edge, tone, closed: true },
      { kind: 'line', points: ring(g.x, g.z, radius * 0.45), tone, closed: true, dashed: true },
    ]
    if (press?.trail && press.trail.length > 1)
      marks.push({
        kind: 'line',
        points: press.trail.map(([px, pz]) => ({ x: px, y: height(px, pz) + 0.3, z: pz })),
        tone,
      })
    const level = press?.level ?? game.field.at(g.x, g.z)
    // How far this stroke has moved the ground under the brush, beside the height it has reached.
    const change = height(g.x, g.z) - game.field.at(g.x, g.z)
    const by = trial ? ` (${change < 0 ? '−' : '+'}${metres(abs(change))})` : ''
    this.preview = {
      marks,
      label: {
        at: crest,
        text:
          tone === 'flatten'
            ? `Level ${metres(level)}`
            : `${BRUSHES[this.brush]} · Height ${metres(height(g.x, g.z))}${by}`,
        tone: 'ghost',
      },
    }
  }

  private trackCursor(x: number, y: number, heading?: Cursor): Cursor | undefined {
    const { game } = this
    const hit = pickAt(game.layout, game.graph, game.field, this.view().project, x, y, 40, {
      tracks: true,
    })
    if (hit?.kind !== 'track') return
    return { track: hit.id, s: round(hit.s, 1000), dir: heading?.dir ?? 1 }
  }

  private previewTrain(x: number, y: number) {
    const cursor = this.trackCursor(x, y)
    if (!cursor) {
      this.preview = undefined
      return
    }
    const consist = this.consist
    const probe = this.probe()
    try {
      const train = placeTrain(probe, cursor, consist)
      const graph = new RailGraph(probe.network)
      this.preview = {
        marks: this.trainMarks(graph, train.id, probe, 'ok'),
        label: {
          at: graph.sample(train.cursor).position,
          text: `${consist.name} · ${metres(trainLength(consist.vehicles))}`,
          tone: 'ok',
        },
        commit: () =>
          void this.commit(
            (d) => placeTrain(d, train.cursor, consist),
            (placed) => this.select({ kind: 'train', id: placed.id }),
          ),
      }
    } catch (error) {
      const at = this.game.graph.sample(cursor).position
      this.preview = {
        marks: [{ kind: 'dot', at, tone: 'bad', size: 8 }],
        label: { at, text: (error as Error).message, tone: 'bad' },
      }
    }
  }

  private previewDrag(press: Press, x: number, y: number) {
    const { game } = this
    const sel = this.selection
    if (!sel) return
    const probe = this.probe()
    /** Bands over the moved tracks, labelled as the Track tool labels a new line, notes included. */
    const show = (ids: string[], warnings: readonly string[], facts: string) => {
      const tone: Tone = warnings.length ? 'ghost' : 'ok'
      const text = warnings.length ? `${facts}\n${warnings[0]}` : facts
      const graph = new RailGraph(probe.network)
      const marks: Mark[] = ids
        .filter((id) => probe.network.tracks.some((t) => t.id === id))
        .map((id) => ({
          kind: 'band',
          points: polyline(graph, id, 1.5).map((s) => s.point),
          width: 4.4,
          tone: 'ok',
        }))
      const at =
        marks[0]?.kind === 'band'
          ? marks[0].points[Math.floor(marks[0].points.length / 2)]
          : undefined
      return { marks, label: at && { at, text, tone } }
    }
    try {
      if (press.mode === 'piece' && sel.kind === 'piece') {
        const piece = pieceOf(game.layout, sel.id)
        const g = press.offset && game.ground(x - press.offset.x, y - press.offset.y)
        if (!g) return
        const nx = round(g.x),
          nz = round(g.z)
        const moved: Placement = {
          ...piece,
          x: nx,
          z: nz,
          lift:
            piece.lift -
            restingLift(game.layout, piece.kind, piece.x, piece.z, game.field, piece.id) +
            restingLift(game.layout, piece.kind, nx, nz, game.field, piece.id),
        }
        const problem = siteProblem(game.layout, game.field, moved)
        const id = sel.id
        this.preview = {
          marks: this.box(moved, problem ? 'bad' : 'ok'),
          label: problem
            ? { at: { x: nx, y: surfaceY(game.field, moved), z: nz }, text: problem, tone: 'bad' }
            : undefined,
          commit: problem
            ? undefined
            : () => void this.commit((d) => changePiece(d, game.field, id, { x: nx, z: nz })),
        }
        return
      }
      if (press.mode === 'node' && sel.kind === 'node') {
        const node = game.layout.network.nodes.find((n) => n.id === sel.id)
        const hit = node && game.plane(x, y, node.y)
        if (!node || !hit) return
        const to = {
          x: this.snap ? grid(hit.x) : round(hit.x),
          y: node.y,
          z: this.snap ? grid(hit.z) : round(hit.z),
        }
        const attached = game.layout.network.tracks
          .filter((t) => t.a === node.id || t.b === node.id)
          .map((t) => t.id)
        const id = sel.id
        try {
          const warnings = moveRailNode(probe, id, to)
          this.preview = {
            ...show(attached, warnings, `${metres(hypot(to.x - node.x, to.z - node.z))} moved`),
            commit: () => void this.noted((d) => moveRailNode(d, id, to)),
          }
        } catch (error) {
          this.preview = {
            marks: [{ kind: 'dot', at: to, tone: 'bad', size: 10, shape: 'ring' }],
            label: { at: to, text: (error as Error).message, tone: 'bad' },
          }
        }
        return
      }
      if (press.mode === 'bend' && sel.kind === 'track') {
        const mid = this.anchorOf(sel)
        const hit = mid && game.plane(x, y, mid.y)
        if (!mid || !hit) return
        const through = { x: round(hit.x), y: mid.y, z: round(hit.z) }
        const id = sel.id
        const warnings = reshapeRail(probe, id, { through })
        this.preview = {
          ...show([id], warnings, 'Bend'),
          commit: () => void this.noted((d) => reshapeRail(d, id, { through })),
        }
        return
      }
      if (press.mode === 'shift' && sel.kind === 'track') {
        const track = game.layout.network.tracks.find((t) => t.id === sel.id)
        const mid = this.anchorOf(sel)
        const hit = mid && game.plane(x, y, mid.y)
        if (!track || !mid || !hit || !press.grab) return
        const dx = grid(hit.x - press.grab.x - mid.x),
          dz = grid(hit.z - press.grab.z - mid.z)
        const ends = [track.a, track.b].map((id) =>
          game.layout.network.nodes.find((n) => n.id === id),
        )
        const move = (d: Layout) => {
          const notes = new Set<string>()
          for (const n of ends) {
            if (!n) continue
            for (const w of moveRailNode(d, n.id, { x: n.x + dx, y: n.y, z: n.z + dz })) notes.add(w)
          }
          return [...notes]
        }
        const warnings = move(probe)
        const touched = probe.network.tracks
          .filter((t) => ends.some((n) => n && (t.a === n.id || t.b === n.id)))
          .map((t) => t.id)
        this.preview = {
          ...show(touched, warnings, metres(hypot(dx, dz))),
          commit: () => void this.noted(move),
        }
        return
      }
      if (press.mode === 'train' && sel.kind === 'train') {
        const cursor = this.trackCursor(x, y)
        if (!cursor) return
        const id = sel.id
        const moved = moveTrain(probe, id, cursor)
        const graph = new RailGraph(probe.network)
        this.preview = {
          marks: this.trainMarks(graph, id, probe, 'ok'),
          label: { at: graph.sample(moved.cursor).position, text: moved.name, tone: 'ok' },
          commit: () => void this.commit((d) => moveTrain(d, id, moved.cursor)),
        }
      }
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      const at = this.anchorOf(sel)
      this.preview = at ? { marks: [], label: { at, text: error.message, tone: 'bad' } } : undefined
    }
  }

  // Interface

  private syncBar() {
    const { session } = this
    const undo = el<HTMLButtonElement>('[data-action=ed-undo]', this.root)
    const redo = el<HTMLButtonElement>('[data-action=ed-redo]', this.root)
    undo.disabled = !session.canUndo || session.busy
    redo.disabled = !session.canRedo || session.busy
    this.root.setAttribute('aria-busy', String(session.busy))
  }

  render() {
    for (const button of this.root.querySelectorAll<HTMLElement>('.ed-tools [data-action]'))
      button.setAttribute('aria-pressed', String(button.dataset.action === `ed-tool-${this.tool}`))
    this.syncBar()
    const mode = this.selection ? 'inspect' : this.tool
    const shelf = this.tray.querySelector<HTMLElement>('.ed-shelf')
    // The land chooses between the autumn and green plates, so another land needs a new shelf.
    if (
      shelf &&
      mode === 'scenery' &&
      shelf.dataset.theme === this.trayTheme() &&
      shelf.dataset.land === this.game.layout.land
    ) {
      // Keep the live strip, including its scroll position and keyboard focus.
      for (const button of shelf.querySelectorAll('button'))
        button.setAttribute(
          'aria-pressed',
          String(this.placing && button.dataset.action === `ed-kind-${this.kind}`),
        )
      el('.ed-facing .ed-note', this.tray).textContent = this.facing()
      const status = el('.ed-placing', this.tray)
      // Written only when it changes, so it is not read out again and its button keeps focus.
      if (status.dataset.on !== String(this.placing) || status.dataset.kind !== this.kind) {
        status.dataset.on = String(this.placing)
        status.dataset.kind = this.kind
        status.innerHTML = this.placement()
      }
    } else {
      if (shelf) {
        // Another theme's shelf opens at the group that was on show.
        if (shelf.dataset.theme === this.trayTheme()) this.shelfOffset = shelf.scrollLeft
        this.shelfSize.unobserve(shelf)
      }
      for (const row of this.tray.querySelectorAll('.ed-fades > .ed-row'))
        this.shelfSize.unobserve(row)
      // A control redrawn in place keeps keyboard focus, so the focus order carries on from it.
      const focused = document.activeElement
      const held =
        focused instanceof HTMLElement && this.tray.contains(focused)
          ? focused.dataset.action
          : undefined
      this.tray.innerHTML = this.selection ? this.inspector(this.selection) : this.options()
      this.tray.dataset.mode = mode
      // On a phone a row of controls scrolls sideways. Fade the end with more beyond it,
      // as the scenery strip does, so a control past the edge reads as further along.
      for (const row of this.tray.querySelectorAll<HTMLElement>(':scope > .ed-row')) {
        const frame = document.createElement('div')
        frame.className = 'ed-fades'
        row.replaceWith(frame)
        frame.append(row)
        row.onscroll = () => shelfEdges(row)
        this.shelfSize.observe(row)
      }
      if (held)
        this.tray
          .querySelector<HTMLElement>(`[data-action="${CSS.escape(held)}"]`)
          ?.focus({ preventScroll: true })
      if (mode === 'scenery') {
        const strip = el('.ed-shelf', this.tray)
        if (this.shelfOffset === undefined) {
          this.aimed = true
          this.showGroup(false)
        } else strip.scrollLeft = this.shelfOffset
        shelfEdges(strip)
        strip.onscroll = () => {
          shelfEdges(strip)
          this.markGroup(strip)
        }
        // Moving the shelf by hand hands the tabs back to whatever it shows.
        for (const input of ['pointerdown', 'wheel', 'keydown'])
          strip.addEventListener(input, () => (this.aimed = false), { passive: true })
        this.shelfSize.observe(strip)
        this.markPlates()
        const sheet = this.root.dataset
        if (sheet.plates !== 'ready' && sheet.plates !== 'loading') {
          sheet.plates = 'loading'
          loadPlates().then(
            (count) => {
              plateTotal = count
              this.root.style.setProperty('--plates', String(count))
              this.markPlates()
              sheet.plates = 'ready'
            },
            () => {
              sheet.plates = 'missing'
            },
          )
        }
      }
    }
    this.dirty = true
  }

  /** Bring the current group to the front of the shelf, clear of the fade at its edge. */
  private showGroup(slide: boolean) {
    const shelf = el('.ed-shelf', this.tray)
    const first = shelf.querySelector(`[data-group="${this.group}"]`)
    if (!first) return
    const inset = Number.parseFloat(getComputedStyle(shelf).scrollPaddingLeft) || 0
    const left =
      first.getBoundingClientRect().left - shelf.getBoundingClientRect().left + shelf.scrollLeft
    shelf.scrollTo({ left: left - inset, behavior: slide ? glide() : 'instant' })
    this.markGroup(shelf)
  }

  /** Light the tab of the group on show. A shelf that fits whole needs no tabs. */
  private markGroup(shelf: Element) {
    const tabs = this.tray.querySelector<HTMLElement>('.ed-groups')
    if (!tabs) return
    const spare = shelf.scrollWidth - shelf.clientWidth
    tabs.hidden = spare <= 1
    if (!this.aimed) {
      const { left } = shelf.getBoundingClientRect()
      const spans = [...shelf.querySelectorAll<HTMLElement>('.ed-palette')].map((p) => {
        const r = p.getBoundingClientRect()
        const start = r.left - left + shelf.scrollLeft
        return { group: p.dataset.group as Group, start, end: start + r.width }
      })
      this.group = groupAt(spans, shelf.scrollLeft, shelf.clientWidth, spare) ?? this.group
    }
    for (const tab of tabs.querySelectorAll<HTMLElement>('button'))
      tab.setAttribute('aria-current', String(tab.dataset.action === `ed-group-${this.group}`))
  }

  /** A kind past the end of the loaded strip shows its drawn mark, so it is usable before its plate. */
  private markPlates() {
    for (const button of this.tray.querySelectorAll<HTMLElement>('.ed-palette button')) {
      const kind = button.dataset.action?.split('-')[2] as Kind
      button.classList.toggle('ed-drawn', !plated(kind, plateTotal))
    }
  }

  /** What a tap does with the Scenery tool now, and the way out of placing. */
  private placement() {
    if (!this.placing) return `<p class="ed-hint">${safe(HINTS.scenery)}</p>`
    return `<p><i aria-hidden="true"></i><span>Placing <strong>${safe(SCENERY[this.kind].label)}</strong></span></p><p class="ed-hint">Each tap sets one down. Drag to move the view.</p>${control('ed-stop', 'Stop placing (Esc)', X, 'Stop', 'class="ed-plain"')}`
  }

  private facing() {
    return this.yaw === undefined ? 'Automatic facing' : `${Math.round((this.yaw * 180) / PI)}°`
  }

  private choice(action: string, label: string, on: boolean, shape?: IconNode) {
    return `<button type="button" data-action="${safe(action)}" aria-pressed="${on}">${shape ? icon(shape, 18) : ''}<span>${safe(label)}</span></button>`
  }
  /** Bridge styles beside the structure choices, once this build offers more than the arch. */
  private stylePicker(verb: string, style: BridgeStyle) {
    if (STYLES.length < 2) return ''
    return `<div class="ed-seg ed-styles" role="group" aria-label="Bridge style">${STYLES.map((s) => this.choice(`${verb}-${s}`, BRIDGE_STYLES[s].label, s === style)).join('')}</div>`
  }
  private stepper(down: string, up: string, label: string, value: string) {
    return `<div class="ed-step" role="group" aria-label="${safe(label)}">${control(down, `Less ${label.toLowerCase()}`, Minus)}<output><small>${safe(label)}</small>${safe(value)}</output>${control(up, `More ${label.toLowerCase()}`, Plus)}</div>`
  }

  private starter() {
    return `<div class="ed-start"><h3>Start with a circuit</h3><div class="ed-presets">${Object.entries(
      PRESETS,
    )
      .map(
        ([id, p]) =>
          `<button type="button" class="ed-preset" data-action="ed-preset-${id}"><svg viewBox="0 0 64 36" aria-hidden="true"><rect x="5" y="5" width="54" height="26" rx="13"/>${id === 'passing' ? '<path d="M14 31c6 0 7-5 13-5h10c6 0 7 5 13 5"/>' : ''}</svg><span><strong>${safe(p.label)}</strong><small>${safe(p.note)}, electric and two coaches</small></span></button>`,
      )
      .join('')}</div></div>`
  }

  /** "1 electric, 2 coaches · 42 m" */
  private describe(vehicles: readonly Vehicle[]) {
    const counts = new Map<Vehicle, number>()
    for (const v of vehicles) counts.set(v, (counts.get(v) ?? 0) + 1)
    const parts = [...counts].map(([v, n]) => `${n} ${n > 1 ? PLURAL[v] : (SINGULAR[v] ?? v)}`)
    return `${parts.join(', ')} · ${metres(trainLength(vehicles))}`
  }

  private presetButtons() {
    return Object.entries(PRESETS)
      .map(([id, p]) =>
        control(
          `ed-preset-${id}`,
          `Add ${p.label.toLowerCase()} with a train`,
          Plus,
          p.label,
          'class="ed-plain ed-more"',
        ),
      )
      .join('')
  }

  private options() {
    const empty = !this.game.layout.network.tracks.length
    const hint = `<p class="ed-hint">${safe(HINTS[this.tool])}</p>`
    switch (this.tool) {
      case 'select':
        return empty ? this.starter() : hint
      case 'track':
        return `${empty ? this.starter() : ''}<div class="ed-row">
 <div class="ed-seg" role="group" aria-label="Shape">${this.choice('ed-shape-straight', 'Straight', !this.curve)}${this.choice('ed-shape-curve', 'Curve', this.curve, Spline)}</div>
 <div class="ed-seg" role="group" aria-label="Structure">${STRUCTURES.map(([s, label]) => this.choice(`ed-structure-${s}`, label, this.structure === s)).join('')}</div>
 ${this.structure === 'bridge' ? this.stylePicker('ed-style', this.style) : ''}
 ${this.stepper('ed-level-down', 'ed-level-up', 'Height', `${this.level > 0 ? '+' : ''}${this.level} m`)}
 ${this.anchor ? control('ed-sel-close', 'Finish line', X, 'Finish', 'class="ed-plain"') : ''}
 ${empty ? '' : this.presetButtons()}
</div>${hint}`
      case 'scenery': {
        const theme = this.trayTheme()
        const groups = GROUPS.map((group) => [group, themeKinds(PALETTE, theme, group)] as const)
          .filter(([, kinds]) => kinds.length)
          .map(
            ([group, kinds]) =>
              `<div class="ed-palette" role="group" aria-label="${group}" data-group="${group}">${kinds
                .map((k) => {
                  const summer = summerPlate(k, this.game.layout.land)
                  const green =
                    summer === undefined
                      ? `style="--plate:${objects.indexOf(k)}"`
                      : `class="ed-summer" style="--plate:${objects.indexOf(k)};--summer:${summer}"`
                  return `<button type="button" data-action="ed-kind-${k}" aria-pressed="${this.placing && k === this.kind}" ${green}><i class="ed-mark">${icon(MARKS[k], 26)}</i><span>${safe(SCENERY[k].label)}</span></button>`
                })
                .join('')}</div>`,
          )
        const themes =
          TRAY_THEMES.length > 1
            ? `<div class="ed-seg ed-themes" role="group" aria-label="Scenery theme">${TRAY_THEMES.map((t) => this.choice(`ed-theme-${t}`, THEMES[t], t === theme)).join('')}</div>`
            : ''
        const tabs = GROUPS.filter((group) => themeKinds(PALETTE, theme, group).length)
          .map(
            (group) =>
              `<button type="button" data-action="ed-group-${group}" aria-current="${group === this.group}">${group[0].toUpperCase()}${group.slice(1)}</button>`,
          )
          .join('')
        // The arrows are for a hand on the shelf. Keys and screen readers have the tabs and the plates.
        const more = (way: 'left' | 'right', shape: IconNode) =>
          control(
            `ed-more-${way}`,
            `More scenery to the ${way}`,
            shape,
            '',
            `class="ed-more-${way}" tabindex="-1" aria-hidden="true"`,
          )
        return `<div class="ed-shelf-head">${themes}<div class="ed-groups" role="group" aria-label="Scenery groups">${tabs}</div></div>
<div class="ed-strip"><div class="ed-shelf" data-theme="${theme}" data-land="${this.game.layout.land}">${groups.join('<i class="rule"></i>')}</div>${more('left', ChevronLeft)}${more('right', ChevronRight)}</div>
<div class="ed-facing">${control('ed-rot-left', 'Turn left', RotateCcw)}${control('ed-rot-right', 'Turn right', RotateCw)}<span class="ed-note" aria-live="polite">${this.facing()}</span></div><div class="ed-placing" data-on="${this.placing}" data-kind="${this.kind}" role="status">${this.placement()}</div>`
      }
      case 'terrain':
        return `<div class="ed-row"><div class="ed-seg" role="group" aria-label="Brush">${Object.entries(
          BRUSHES,
        )
          .map(([b, label]) => this.choice(`ed-brush-${b}`, label, this.brush === b))
          .join('')}</div><div class="ed-seg" role="group" aria-label="Brush size">${(
          Object.keys(SIZES) as Size[]
        )
          .map((s) =>
            this.choice(`ed-size-${s}`, `${s[0].toUpperCase()}${s.slice(1)}`, this.size === s),
          )
          .join('')}</div></div>${hint}`
      case 'trains':
        return empty
          ? `${this.starter()}${this.nextTrain()}<p class="ed-hint">Start with a circuit or lay track, then tap a line to set the next train down.</p>`
          : `${this.nextTrain()}${hint}`
    }
  }

  /**
   * The Trains tray: the design placed next, labelled as such, and the trains
   * already on the layout, each a way to select and edit it.
   */
  private nextTrain() {
    const { consist } = this
    const trains = this.game.layout.trains
    const color = COLOR.test(consist.color) ? consist.color : '#b72724'
    const next = `<div class="ed-row"><div class="ed-next"><span class="ed-next-art">${vehicleSvg(consist.vehicles[0], color, 26)}</span><div class="ed-consist"><small class="ed-kicker">Next train to place</small><strong>${safe(placedName(consist.name, trains))}</strong><small>${safe(this.describe(consist.vehicles))}</small></div></div>${control('ed-consist', 'Choose the next train', TrainFront, 'Change', 'class="ed-plain"')}</div>`
    if (!trains.length) return next
    const picks = trains
      .map(
        (t, i) =>
          `<button type="button" class="ed-plain ed-more ed-pick" data-action="ed-pick-${i}" aria-label="Select ${safe(t.name)}" title="Select ${safe(t.name)}"><i style="--livery:${COLOR.test(t.color) ? t.color : '#b72724'}"></i><span>${safe(t.name)}</span></button>`,
      )
      .join('')
    return `${next}<div class="ed-row ed-placed" role="group" aria-label="Trains on this layout"><span class="ed-note">On the layout</span>${picks}</div>`
  }

  private inspector(sel: Target) {
    const { game } = this
    const close = control('ed-sel-close', 'Clear selection', X)
    const head = (title: string, facts: string) =>
      `<div class="ed-head"><div><h3>${safe(title)}</h3><p>${safe(facts)}</p></div>${control('ed-sel-focus', 'Focus', Crosshair)}${close}</div>`
    const remove = control('ed-sel-delete', 'Remove', Trash2, 'Remove', 'class="ed-plain ed-danger"')
    if (sel.kind === 'track') {
      const track = game.layout.network.tracks.find((t) => t.id === sel.id)
      if (!track) return ''
      const span = game.graph.span(track.id)
      const grade = (abs(span.b.y - span.a.y) / Math.max(0.01, span.length)) * 100
      const curved = !!track.c1
      return `${head(curved ? 'Curved track' : 'Straight track', `${metres(span.length)} · ${grade.toFixed(1)} % · ${structureName(track.structure, track.style)}`)}<div class="ed-row">
<div class="ed-seg" role="group" aria-label="Shape">${this.choice('ed-track-straight', 'Straight', !curved)}${this.choice('ed-track-curve', 'Curve', curved, Spline)}</div>
<div class="ed-seg" role="group" aria-label="Bend">${control('ed-bend-left', 'Bend left', RotateCcw)}${control('ed-bend-right', 'Bend right', RotateCw)}</div>
<div class="ed-seg" role="group" aria-label="Structure">${STRUCTURES.map(([s, label]) => this.choice(`ed-set-${s}`, label, track.structure === s)).join('')}</div>
${track.structure === 'bridge' ? this.stylePicker('ed-restyle', track.style ?? 'arch') : ''}
${remove}</div><p class="ed-hint">Drag the diamond to bend it, a ring to move a joint, or the line to move it.</p>`
    }
    if (sel.kind === 'node') {
      const node = game.layout.network.nodes.find((n) => n.id === sel.id)
      if (!node) return ''
      const links = game.layout.network.tracks.filter(
        (t) => t.a === node.id || t.b === node.id,
      ).length
      const branches = game.graph.branches(node.id)
      const route = branches.indexOf(game.graph.selected(node.id) ?? '')
      return `${head(branches.length ? 'Junction' : 'Joint', `${metres(node.y)} high · ${links} track${links === 1 ? '' : 's'}`)}<div class="ed-row">${this.stepper('ed-down', 'ed-up', 'Height', metres(node.y))}${branches.length ? control('ed-route', 'Change route', Spline, `Route ${String.fromCharCode(65 + route)}`, 'class="ed-plain"') : ''}${remove}</div><p class="ed-hint">Drag the ring to move it. Arrow keys nudge it.</p>`
    }
    if (sel.kind === 'piece') {
      const piece = game.layout.pieces.find((p) => p.id === sel.id)
      if (!piece) return ''
      const info = SCENERY[piece.kind]
      return `${head(info.label, `${Math.round((piece.yaw * 180) / PI)}° · ${Math.round(piece.scale * 100)} % · lift ${metres(piece.lift)}`)}<div class="ed-row">
<div class="ed-seg" role="group" aria-label="Turn">${control('ed-rot-left', 'Turn left', RotateCcw)}${control('ed-rot-right', 'Turn right', RotateCw)}</div>
${this.stepper('ed-piece-smaller', 'ed-piece-larger', 'Size', `${Math.round(piece.scale * 100)} %`)}
${this.stepper('ed-down', 'ed-up', 'Lift', metres(piece.lift))}
${control('ed-piece-copy', 'Duplicate', Copy, 'Copy', 'class="ed-plain"')}${remove}</div><p class="ed-hint">Drag it to move it.</p>`
    }
    const train = trainOf(game.layout, sel.id)
    const summary = this.describe(train.vehicles)
    return `${head(train.name, summary)}<div class="ed-row">${control('ed-train-edit', 'Edit train', TrainFront, 'Edit', 'class="ed-plain"')}${control('ed-train-turn', 'Turn around', RotateCw, 'Turn around', 'class="ed-plain"')}${remove}</div><p class="ed-hint">Drag the train along the track to move it.</p>`
  }
}
