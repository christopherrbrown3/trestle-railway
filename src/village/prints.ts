import { brass, iron, type Patch, type Point, rightAngle, type Workshop } from './workshop.ts'

// Rectangles on the lettering sheet, in pixels from top left. Bleed protects mip edges.
const prints = {
  station: [0, 0, 1536, 300],
  inn: [0, 300, 1536, 244],
  clock: [0, 544, 512, 512],
  poster: [512, 544, 384, 544],
  timetable: [896, 544, 384, 544],
  one: [1280, 544, 256, 228],
  tickets: [1280, 746, 256, 110],
  bags: [1280, 856, 256, 112],
  waiting: [1280, 968, 256, 120],
  tower: [0, 1088, 448, 448],
  cafe: [448, 1088, 544, 224],
  post: [992, 1088, 544, 224],
  stop: [448, 1312, 1088, 224],
} as const

type Print = keyof typeof prints
function patch(name: Print): Patch {
  const [x, y, w, h] = prints[name]
  return [(x + 5) / 1536, 1 - (y + h - 5) / 1536, (x + w - 5) / 1536, 1 - (y + 5) / 1536]
}

export function sign(
  b: Workshop,
  id: Print,
  x: number,
  y: number,
  z: number,
  w: number,
  frame = iron,
) {
  const [, , sw, sh] = prints[id]
  const h = (w * sh) / sw
  b.box('metal', frame, x, y, z + 0.028, w + 0.048, h + 0.048, 0.056)
  const uv = patch(id)
  // Crop the next line of lettering from the platform number in close winter views.
  if (b.winter && id === 'one') uv[1] += 26 / 1536
  b.panel('prints', 0xffffff, x, y, z + 0.062, w, h, uv)
}

export function clock(b: Workshop, x: number, y: number, z: number, r: number, tower = false) {
  b.at(
    x,
    y,
    z,
    0,
    () => {
      b.turn(
        'metal',
        tower ? brass : iron,
        0,
        0,
        0,
        [
          [0, 0],
          [0, r],
          [0.12, r],
          [0.147, r * 0.945],
          [0.147, 0],
        ],
        32,
      )
    },
    rightAngle,
  )
  const [x0, y0, x1, y1] = patch(tower ? 'tower' : 'clock')
  const dx = (x1 - x0) / 2,
    dy = (y1 - y0) / 2
  const position = (a: number): Point => [
    x + Math.cos(a) * r * 0.906,
    y + Math.sin(a) * r * 0.906,
    z + 0.153,
  ]
  const uv = (a: number) => [x0 + dx * (1 + Math.cos(a)), y0 + dy * (1 + Math.sin(a))] as const
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16,
      c = ((i + 1) * Math.PI) / 16
    b.face('prints', 0xffffff, [x, y, z + 0.153], position(a), position(c), undefined, [
      x0 + dx,
      y0 + dy,
      ...uv(a),
      ...uv(c),
    ])
  }
}
