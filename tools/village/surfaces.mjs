// All surface art, lettering layouts and print illustrations are made here.
// Run from the repository root with Playwright Chromium installed.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const out = 'public/village'
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const font = await readFile(
    'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
    'base64',
  )
  const condensed = await readFile(
    'node_modules/@fontsource-variable/oswald/files/oswald-latin-wght-normal.woff2',
    'base64',
  )
  const files = await page.evaluate(async ([font, condensed]) => {
    const files = {}
    const tau = Math.PI * 2
    const { sin, cos, max, min, floor, abs, sqrt, exp } = Math
    const saturate = (x) => min(1, max(0, x))
    const fract = (x) => x - floor(x)
    const mix = (a, b, v) => a + (b - a) * v
    const smooth = (t) => t * t * (3 - 2 * t)
    const ramp = (a, b, t) => smooth(saturate((t - a) / (b - a)))
    const grid = (n) => (((n % 65536) + 65536) % 65536) / 65535
    const hash = (x, y) => {
      const n = Math.imul(0x9e3779b9, x) ^ Math.imul(0x517cc1b7, y) ^ 0x650bf312
      const v = Math.imul(n ^ (n >>> 16), 0x85ebca6b)
      return grid(v ^ (v >>> 13))
    }
    // Periodic lattice noise. Each octave wraps at the edge of a UV period.
    function grain(u, v, w, h = w) {
      const x = fract(u) * w,
        y = fract(v) * h
      const i = floor(x),
        j = floor(y)
      const a = smooth(x - i),
        b = smooth(y - j)
      return (
        mix(
          mix(hash(i, j), hash((i + 1) % w, j), a),
          mix(hash(i, (j + 1) % h), hash((i + 1) % w, (j + 1) % h), a),
          b,
        ) - 0.5
      )
    }
    function surface(name, size, paint, bump) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const c = canvas.getContext('2d')
      const img = c.createImageData(size, size)
      const heights = c.createImageData(size, size)
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const u = x / size,
            v = y / size
          const [light, height, ochre = 0] = paint(u, v, hash(x, y) - 0.5)
          const p = (y * size + x) * 4
          img.data.set([light + ochre, light + 0.2 * ochre, light - ochre, 255], p)
          heights.data.set([height, height, height, 255], p)
        }
      c.putImageData(img, 0, 0)
      files[name] = canvas.toDataURL('image/webp', 0.825)
      if (bump) {
        c.putImageData(heights, 0, 0)
        files[name + '-relief'] = canvas.toDataURL('image/webp', 0.82)
      }
    }
    surface('lime', 512, (u, v, speck) => {
      const wet = grain(u, v, 7, 3) + 0.45 * grain(u, v, 15, 8) + 0.25 * grain(u, v, 40, 18)
      const pits = ramp(-0.24, -0.49, grain(u, v, 185))
      const cloud = grain(u, v, 54) + 0.65 * grain(u, v, 100)
      return [230 + wet * 19 + cloud * 22 + speck * 21 - pits * 16, 0, wet * 7]
    })
    surface('fir', 768, (u, v, speck) => {
      // Sap lines bend around knots. Slow changes in grain follow the cut timber.
      const bend = grain(u, v, 3, 8) + 0.52 * grain(u, v, 6, 15)
      let t = v + 0.009 * bend,
        knot = 0
      for (const [a, b, s] of [
        [0.19, 0.24, 0.8],
        [0.7, 0.43, 0.52],
        [0.81, 0.86, 0.92],
        [0.46, 0.69, 0.3],
        [0.38, 0.1, 0.51],
      ]) {
        const dx = ((u - a) * 33) / s,
          dy = ((v - b) * 62) / s
        const r = dx * dx + dy * dy
        t += dy * 0.015 * exp(-r * 0.35)
        knot = max(knot, ramp(1, 0.1, r) + 0.15 * sin(r * 14) * exp(-r * 0.28))
      }
      const core = grain(u, t, 5, 78)
      const rays = grain(u, t, 25, 280)
      const fib = grain(u, t, 44, 400)
      const cracks = ramp(-0.32, -0.5, grain(u, t, 10, 200))
      const warm = grain(u, t, 4, 16)
      const lines = sin(t * tau * 156 + core * 7)
      return [
        205 +
          core * 38 +
          rays * 47 +
          fib * 30 +
          speck * 19 +
          warm * 45 -
          7 * lines -
          49 * cracks -
          77 * knot,
        0,
        6 + warm * 19 + core * 9,
      ]
    })
    surface(
      'tiles',
      768,
      (u, v, speck) => {
        const row = floor(v * 14),
          t = fract(v * 14)
        const h = u * 16 + 0.5 * (row % 2),
          ix = floor(h),
          x = fract(h)
        const tint = hash(ix % 16, row) - 0.5
        const noise = grain(u, v, 65) + 0.5 * grain(u, v, 205)
        const wet = grain(u, v, 14) + 0.45 * grain(u, v, 24)
        const d = min(x, 1 - x) - 0.014 * noise
        const side = ramp(0.005, 0.045, d)
        const lip = ramp(0.003, 0.06, t) * ramp(1, 0.968, t)
        const edge = ramp(0.14, 0.04, t) * 0.7 + 0.45 * ramp(0.065, 0.015, d)
        const ribs = exp(-((x - 0.13) ** 2) * 260) + 0.27 * exp(-((x - 0.82) ** 2) * 360)
        const glaze =
          160 + noise * 31 + wet * 32 + speck * 21 + 48 * t + 15 * ribs - 51 * edge + 40 * tint
        const relief = 50 + (50 + 88 * t + 20 * ribs + 10 * tint) * side * lip
        return [
          mix(68, glaze, side * lip) + 28 * ramp(0.935, 0.98, t) * lip,
          relief,
          wet * 22 + noise * 12 + 12 * tint,
        ]
      },
      true,
    )
    function blocks(u, v, speck, rows, columns, stone) {
      const fine = grain(u, v, 186) + 0.5 * grain(u, v, 320)
      const grit = grain(u, v, 49) + 0.65 * grain(u, v, 100) + 0.32 * fine
      const y = v * rows + (stone ? 0.045 : 0.005) * grit,
        row = floor(y)
      const ir = (row + rows) % rows
      const nu = stone ? columns + floor(hash(ir, 7) * 4) : columns
      const h = u * nu + 0.5 * (ir % 2) + (stone ? 0.037 * grit + 0.03 * grain(u, v, 30) : 0)
      const x = fract(h),
        t = fract(y),
        ix = (floor(h) + nu) % nu
      const tint = hash(ix, ir) - 0.5
      const color = hash(ir + 4, ix + 2) - 0.5
      const dx = (min(x, 1 - x) * rows) / nu,
        dy = min(t, 1 - t)
      const bevel = stone ? 0.1 : 0.03
      const d = min(dx, dy, 0.707 * (dx + dy) - bevel * 0.4)
      const edge = ramp(stone ? 0.018 : 0.006, bevel, d)
      const cloud = grain(u, v, 9) + 0.55 * grain(u, v, 23)
      const light =
        (stone ? 178 : 199) +
        tint * (stone ? 58 : 24) +
        cloud * 29 +
        grit * 31 +
        fine * 32 +
        speck * 27
      const mortar = (stone ? 104 : 112) + 15 * speck + grit * 18
      return [
        mix(mortar, light, edge) + ramp(0.13, 0, t) * edge * 13,
        52 + edge * (111 + tint * 34 + grit * 13),
        color * 17 + cloud * 6,
      ]
    }
    surface('granite', 768, (u, v, s) => blocks(u, v, s, 10, 5, true), true)
    surface('flags', 512, (u, v, s) => blocks(u, v, s, 8, 5, false), true)
    // Common brick, 22 x 8 cm including the joint. The tile closes on a whole
    // number of courses. Flecks eat into the arris and break up the mortar.
    surface(
      'brick',
      768,
      (u, v, speck) => {
        const grit = grain(u, v, 160) + grain(u, v, 321) * 0.5
        const row = v * 44 + 0.044 * grit
        const i = (floor(row) + 44) % 44
        const col = u * 16 + (i % 2) * 0.5 + 0.014 * grit
        const j = (floor(col) + 16) % 16
        const dx = (0.5 - abs(fract(col) - 0.5)) * 2.75
        const dy = 0.5 - abs(fract(row) - 0.5)
        const edge = ramp(0.035, 0.09, min(dx, dy, (dx + dy) * 0.65))
        const kiln = hash(i, j) - 0.5
        const damp = grain(u, v, 8, 4) + 0.4 * grain(u, v, 44, 9)
        const face = 174 + 64 * kiln + 20 * grit + 18 * speck + 16 * damp
        return [
          mix(238 + grit * 13, face, edge) - 23 * edge * ramp(0.2, 0.05, fract(row)),
          56 + edge * (115 + 25 * kiln + 15 * grit),
        ]
      },
      true,
    )
    // Painted boards are sampled one course at a time. The butt and the
    // shadow under the next board line up with the actual lap in the mesh.
    surface('clapboard', 768, (u, v, speck) => {
      const board = floor(v * 16)
      const t = fract(v * 16)
      const grainY = v + grain(u, v, 6, 16) * 0.003
      const fibre = grain(u, grainY, 14, 314) + 0.4 * grain(u, grainY, 46, 400)
      const chips = ramp(0.33, 0.63, fibre + grain(u, v, 92, 210) * 0.45)
      const x = abs(fract(u * 8 + 0.07 * hash(board, 9)) - 0.5)
      const nail = ramp(0.024, 0.002, x) * ramp(0.09, 0.01, abs(t - 0.76))
      const run = ramp(0.046, 0, x) * ramp(0.72, 0.99, t) * hash(board, floor(u * 8))
      const light = 234 + 17 * fibre + 12 * speck + 18 * grain(u, v, 10, 4)
      return [light - 52 * chips - 94 * nail - 36 * run - 58 * ramp(0.18, 0, t), 0]
    })
    // Graded structural timber. Long checks, compression bands and worn knots.
    surface('timber', 512, (u, v, speck) => {
      const dx = (u - 0.56) * 34,
        dy = (v - 0.58) * 25
      const r = dx * dx + dy * dy
      const y = v + 0.014 * grain(u, v, 5, 8) + 0.041 * dy * exp(-r)
      const fibres = grain(u, y, 7, 182) + 0.46 * grain(u, y, 32, 290)
      const checks = ramp(0.32, 0.46, grain(u, y, 8, 131))
      const knot = ramp(0.85, 0.28, r) + 0.27 * cos(r * 27) * exp(-r)
      return [206 + 39 * fibres + 48 * grain(u, y, 4, 18) + 16 * speck - 59 * knot - 67 * checks, 0]
    })
    // Galvanised sheet. Eight pans across a tile with water tracks going
    // down the fall. The raised standing seams are modelled separately.
    surface(
      'tin',
      640,
      (u, v, speck) => {
        const x = fract(u * 8)
        const roll = sin(tau * u * 56)
        const pan = hash(floor(u * 8), 9) - 0.5
        const streak = grain(u, v, 111, 3) + 0.45 * grain(u, v, 200, 7)
        const zinc = grain(u, v, 67) + grain(u, v, 211) * 0.6
        const pits = ramp(0.35, 0.69, zinc + streak * 0.45)
        const flank = ramp(0.1, 0, min(x, 1 - x))
        return [
          203 +
            28 * pan +
            30 * streak +
            18 * zinc +
            10 * speck +
            10 * roll -
            36 * flank -
            59 * pits,
          131 + 38 * roll + 26 * flank + 9 * zinc,
        ]
      },
      true,
    )
    const face = await new FontFace('Manrope', 'url(data:font/woff2;base64,' + font + ')', {
      weight: '200 800',
    }).load()
    document.fonts.add(face)
    const canvas = document.createElement('canvas')
    const c = canvas.getContext('2d')
    const rect = (x, y, w, h, col) => {
      c.fillStyle = col
      c.fillRect(x, y, w, h)
    }
    const disk = (x, y, r, col) => {
      c.fillStyle = col
      c.beginPath()
      c.arc(x, y, r, 0, tau)
      c.fill()
    }
    const poly = (points, col) => {
      c.fillStyle = col
      c.beginPath()
      for (const [x, y] of points) c.lineTo(x, y)
      c.closePath()
      c.fill()
    }
    const label = (x, y, size, text, col, weight = 750, width = 2000) => {
      c.font = weight + ' ' + size + 'px Manrope'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = col
      c.fillText(text, x, y, width)
    }
    const frame = (x, y, w, h, col, n) => {
      c.strokeStyle = col
      c.lineWidth = n
      c.strokeRect(x, y, w, h)
    }
    const white = '#fffceb',
      blue = '#0b3662',
      gold = '#efc77e',
      maroon = '#782c26'
    canvas.width = canvas.height = 1536
    // Lettering atlas. Co-ordinates are also used by the UV rectangles in prints.ts.
    rect(0, 0, 1536, 1536, white)
    rect(0, 0, 1536, 300, blue)
    frame(21, 21, 1494, 258, white, 6)
    label(768, 143, 216, 'Lichtensee', white, 730, 1360)
    for (const x of [48, 1488]) for (const y of [48, 252]) disk(x, y, 6, '#b8a783')
    rect(0, 300, 1536, 244, maroon)
    frame(14, 314, 1508, 216, gold, 4)
    label(768, 416, 148, 'GASTHOF   KRONE', gold, 680, 1408)
    // Painted station clock. Railroad minute batons, two matt hands and a sweep.
    rect(0, 544, 512, 512, '#f5f1df')
    c.save()
    c.translate(256, 800)
    for (let i = 0; i < 60; i++) {
      const n = i % 5 === 0
      rect(n ? -7 : -3, -236, n ? 14 : 6, n ? 46 : 22, '#142022')
      c.rotate(tau / 60)
    }
    const hand = (angle, w, h, col) => {
      c.save()
      c.rotate(angle)
      poly(
        [
          [-w, 42],
          [-w * 0.65, -h],
          [w * 0.65, -h],
          [w, 42],
        ],
        col,
      )
      c.restore()
    }
    hand(-1.125, 16, 140, '#172023')
    hand(0.94, 11, 200, '#172023')
    hand(2.95, 3, 190, '#ab291f')
    disk(0, 0, 15, '#ab291f')
    c.restore()
    // A hand-drawn travel poster and timetable.
    c.save()
    c.translate(512, 544)
    rect(0, 0, 384, 544, '#f3deae')
    rect(16, 16, 352, 436, '#5a9abb')
    disk(259, 112, 62, '#ffe0a1')
    poly(
      [
        [16, 236],
        [148, 65],
        [213, 176],
        [264, 144],
        [368, 238],
        [368, 326],
        [16, 303],
      ],
      '#234f68',
    )
    poly(
      [
        [78, 156],
        [148, 65],
        [198, 150],
        [164, 126],
        [172, 150],
        [143, 141],
        [98, 207],
        [117, 131],
      ],
      '#fcf3ce',
    )
    poly(
      [
        [16, 290],
        [68, 277],
        [187, 300],
        [368, 281],
        [368, 452],
        [16, 452],
      ],
      '#75b2b3',
    )
    poly(
      [
        [16, 337],
        [172, 348],
        [66, 352],
      ],
      white,
    )
    poly(
      [
        [366, 372],
        [200, 369],
        [366, 362],
      ],
      white,
    )
    for (const [x, y, h] of [
      [19, 316, 166],
      [62, 329, 141],
      [291, 445, 157],
      [341, 442, 200],
      [247, 448, 68],
    ]) {
      poly(
        [
          [max(16, x - h * 0.19), y],
          [x, y - h],
          [min(368, x + h * 0.19), y],
        ],
        '#173f3f',
      )
    }
    poly(
      [
        [16, 414],
        [121, 380],
        [268, 420],
        [368, 376],
        [368, 452],
        [16, 452],
      ],
      '#15473d',
    )
    label(192, 487, 50, 'LICHTENSEE', '#173d45', 800, 332)
    label(
      192,
      522,
      14,
      'S C H W E I Z    ·    S U I S S E     ·    S V I Z Z E R A',
      '#173d45',
      650,
      340,
    )
    c.restore()
    rect(896, 544, 384, 544, '#f1cd6d')
    label(1088, 586, 33, 'Abfahrt   Départ', '#3b342c')
    for (let row = 0; row < 19; row++) {
      const y = 625 + row * 23
      if (row % 2 === 0) rect(901, y - 9, 374, 23, '#deb864')
      label(
        938,
        y,
        16,
        String(row + 5).padStart(2, '0') + ':' + (row % 3 === 0 ? '36' : '12'),
        '#282c30',
      )
      rect(977, y - 3, 16, 10, row % 4 === 0 ? '#a2332e' : blue)
      label(1050, y, 11, row % 2 === 0 ? 'Felsbach' : 'Bad Seedorf', blue)
      for (let j = 0; j < 6; j++) rect(1130 + j * 21, y, 6 + hash(j, row) * 9, 5, '#746348')
      label(1250, y, 13, '1', blue)
    }
    rect(1280, 544, 256, 544, blue)
    label(1408, 657, 168, '1', white)
    label(1408, 800, 84, 'Billette', white, 750, 232)
    label(1408, 916, 66, 'Gepäck', white, 750, 224)
    label(1408, 1026, 49, 'Wartesaal', white, 750, 216)
    // Brass church clock on a deep green enamel ground.
    c.save()
    c.translate(224, 1312)
    rect(-224, -224, 448, 448, '#153733')
    disk(0, 0, 215, gold)
    disk(0, 0, 208, '#243d37')
    for (let j = 0; j < 12; j++) {
      label(
        0,
        -167,
        47,
        ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'][j],
        gold,
        600,
        73,
      )
      c.rotate(tau / 12)
    }
    hand(-1.125, 12, 109, gold)
    hand(0.94, 9, 164, gold)
    disk(0, 0, 17, gold)
    c.restore()
    // Matching enamel plates and an alternate short station plaque.
    rect(448, 1088, 1088, 448, '#fbf2d2')
    for (let j = 0; j < 2; j++) {
      const x = 448 + j * 544
      rect(x, 1088, 544, 224, j ? '#355448' : '#7b4737')
      frame(x + 16, 1104, 512, 192, gold, 4)
      label(x + 272, 1192, 88, j ? 'POST' : 'CAFÉ', gold, 700, 448)
    }
    rect(448, 1312, 1088, 224, blue)
    label(992, 1418, 126, 'Lichtensee', white, 750, 964)
    function printSheet(name) {
      const art = c.getImageData(0, 0, 1536, 1536)
      for (let i = 0; i < art.data.length; i += 4) {
        const x = (i / 4) % 1536,
          y = floor(i / (1536 * 4))
        const f = 3 * (hash(x, y) - 0.5) + 7 * grain(x / 1536, y / 1536, 20)
        for (let j = 0; j < 3; j++) art.data[i + j] += f
      }
      c.putImageData(art, 0, 0)
      files[name] = canvas.toDataURL('image/webp', 0.9)
    }
    const original = c.getImageData(0, 0, 1536, 1536)
    printSheet('prints')
    c.putImageData(original, 0, 0)
    // Winter enamel and an original night-service lithograph share the summer UVs.
    const pine = '#103f45'
    const star = (x, y, r) => {
      c.save()
      c.translate(x, y)
      for (let i = 0; i < 6; i++) {
        rect(-r * 0.046, -r, r * 0.092, r, gold)
        for (const side of [-1, 1]) {
          c.save()
          c.translate(0, -r * 0.51)
          c.rotate(side * 0.78)
          rect(-r * 0.038, -r * 0.365, r * 0.076, r * 0.4, gold)
          c.restore()
        }
        c.rotate(tau / 6)
      }
      c.restore()
    }
    rect(0, 0, 1536, 300, pine)
    frame(21, 21, 1494, 258, gold, 6)
    label(768, 143, 216, 'Wintertal', white, 730, 1160)
    for (const x of [162, 1374]) star(x, 150, 69)
    for (const x of [48, 1488]) for (const y of [48, 252]) disk(x, y, 6, '#b8a783')
    rect(0, 300, 1536, 244, '#6b2b30')
    frame(14, 314, 1508, 216, gold, 4)
    label(768, 416, 149, 'GASTHOF   STERN', gold, 680, 1408)
    c.save()
    c.translate(512, 544)
    rect(0, 0, 384, 544, white)
    rect(16, 16, 352, 436, '#1a3249')
    for (let i = 0; i < 51; i++)
      disk(24 + hash(i, 2) * 336, 23 + hash(i, 1) * 196, 1 + hash(i, 9), gold)
    disk(279, 106, 57, '#ffbe72')
    poly(
      [
        [16, 205],
        [62, 172],
        [94, 185],
        [192, 65],
        [268, 156],
        [303, 138],
        [368, 243],
        [368, 344],
        [16, 344],
      ],
      '#94bcce',
    )
    poly(
      [
        [16, 231],
        [192, 65],
        [159, 137],
        [198, 116],
        [89, 250],
        [16, 304],
      ],
      white,
    )
    poly(
      [
        [192, 65],
        [268, 156],
        [224, 145],
        [252, 218],
        [186, 169],
        [206, 169],
      ],
      '#427593',
    )
    poly(
      [
        [16, 195],
        [227, 292],
        [368, 205],
        [368, 452],
        [16, 452],
      ],
      '#38627c',
    )
    poly(
      [
        [16, 276],
        [116, 291],
        [368, 430],
        [368, 452],
        [16, 452],
      ],
      '#ebf0ea',
    )
    poly(
      [
        [16, 446],
        [303, 273],
        [368, 257],
        [368, 452],
        [16, 452],
      ],
      '#acd4db',
    )
    for (const [x, y, h] of [
      [119, 306, 54],
      [73, 316, 172],
      [322, 450, 246],
      [244, 452, 99],
    ]) {
      poly(
        [
          [x - h * 0.18, y],
          [x, y - h],
          [x + h * 0.18, y],
        ],
        pine,
      )
    }
    // Windows and pitched roofs along the far bank.
    for (const [x, y] of [
      [161, 303],
      [199, 290],
      [246, 270],
    ]) {
      rect(x - 16, y - 19, 32, 23, '#243646')
      poly(
        [
          [x - 22, y - 15],
          [x, y - 32],
          [x + 22, y - 15],
        ],
        white,
      )
      for (const dx of [-9, 4]) rect(x + dx, y - 10, 5, 9, gold)
    }
    label(192, 486, 51, 'WINTERTAL', pine, 800, 334)
    label(192, 522, 14, 'S C H W E I Z    ·    S U I S S E     ·    S V I Z Z E R A', pine, 650, 340)
    c.restore()
    rect(448, 1312, 1088, 224, '#70282b')
    frame(466, 1330, 1052, 188, gold, 5)
    label(992, 1419, 124, 'MARRONI', white, 730, 760)
    for (const x of [578, 1406]) star(x, 1424, 46)
    printSheet('winter-prints')
    // A separate Appalachian lettering sheet keeps both Alpine atlases intact.
    const oswald = await new FontFace('Oswald', 'url(data:font/woff2;base64,' + condensed + ')', {
      weight: '200 700',
    }).load()
    document.fonts.add(oswald)
    canvas.width = 1536
    canvas.height = 1024
    const cream = '#f0dfb2',
      ox = '#692f24',
      fir = '#213f3b',
      ink = '#222a26'
    const paint = (x, y, w, h, text, ground, col, border = true) => {
      rect(x, y, w, h, ground)
      if (border) {
        frame(x + 11, y + 11, w - 22, h - 22, col, 3)
        for (const a of [x + 26, x + w - 26]) disk(a, y + h / 2, 4, col)
      }
      c.font = '600 ' + floor(h * 0.68) + 'px Oswald'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.letterSpacing = '4px'
      c.fillStyle = col
      c.fillText(text, x + w / 2, y + h * 0.45, w - (border ? 78 : 38))
      c.letterSpacing = '0px'
    }
    paint(0, 0, 1536, 200, 'LAUREL  GAP  COAL  CO.', fir, cream)
    paint(0, 200, 1536, 162, 'GROCERIES     •     COMPANY  STORE     •     DRY  GOODS', ox, cream)
    paint(0, 362, 1024, 194, 'LAUREL   GAP', ink, cream)
    paint(1024, 362, 512, 194, 'OPEN', cream, ox)
    paint(0, 556, 1024, 126, 'R A I L     R O A D', '#ebe9d9', ink, false)
    paint(0, 682, 1024, 126, 'C R O S S I N G', '#ebe9d9', ink, false)
    paint(0, 808, 512, 108, 'FREIGHT', fir, cream)
    paint(512, 808, 512, 108, 'TICKETS', fir, cream)
    paint(0, 916, 1024, 108, 'RIDGE  &  HOLLOW  R.R.', ox, cream)
    rect(1024, 556, 512, 468, ink)
    frame(1037, 569, 486, 442, cream, 5)
    label(1280, 633, 58, 'LAUREL GAP', cream, 780, 418)
    label(1280, 702, 50, 'C H A P E L', cream, 700, 413)
    rect(1082, 758, 396, 3, cream)
    label(1280, 820, 39, 'SUNDAY SCHOOL   10', white, 650, 429)
    label(1280, 902, 41, 'WORSHIP   11  AM', white, 650, 423)
    const sheet = c.getImageData(0, 0, 1536, 1024)
    for (let y = 0; y < 1024; y++)
      for (let x = 0; x < 1536; x++) {
        const index = (y * 1536 + x) * 4
        const wear = grain(x / 1536, y / 1024, 33, 245) + 0.6 * (hash(x, y) - 0.5)
        for (let j = 0; j < 3; j++)
          sheet.data[index + j] = mix(sheet.data[index + j] + 7 * wear, 133, ramp(0.55, 0.79, wear))
      }
    c.putImageData(sheet, 0, 0)
    files.signs = canvas.toDataURL('image/webp', 0.84)
    // Mountain reflections over interior curtains. A separate emissive map lights only selected rooms.
    canvas.width = 1024
    canvas.height = 512
    for (const lit of [false, true]) {
      for (let j = 0; j < 4; j++) {
        c.save()
        c.translate(j * 256, 0)
        const g = c.createLinearGradient(0, 0, 0, 512)
        if (!lit) {
          g.addColorStop(0, '#243842')
          g.addColorStop(0.48, '#618192')
          g.addColorStop(0.86, '#a7b5b7')
          g.addColorStop(1, '#465356')
        } else {
          g.addColorStop(0, '#ffd397')
          g.addColorStop(0.42, '#ffae53')
          g.addColorStop(1, '#9a4823')
        }
        rect(0, 0, 256, 512, lit && j === 0 ? 'black' : g)
        if (lit && j === 0) {
          c.restore()
          continue
        }
        if (!lit) {
          const skyline = [[0, 512]]
          for (let i = 0; i <= 256; i += 2) {
            const u = (i + 256 * j) / 1024
            skyline.push([
              i,
              322 +
                grain(u, 0.4, 8) * 178 +
                grain(u, 0.14, 35) * 60 +
                grain(u, 0.35, 190) * 19 +
                hash(i, j) * 20,
            ])
          }
          skyline.push([256, 512])
          poly(skyline, '#203133')
          poly(
            [
              [0, 0],
              [96, 0],
              [234, 512],
              [186, 512],
            ],
            '#c0e9f31a',
          )
        }
        for (let i = 0; i < 256; i++) {
          const side = min(i, 255 - i)
          const fold = sin(i * 0.29 + sin(i * 0.1))
          const curtain = saturate(0.4 + 0.34 * fold + 0.24 * sin(i * 0.78))
          const width = [0, 59, 128, 83][j]
          if (side < width) {
            c.globalAlpha = lit ? 0.15 + curtain * 0.42 : 0.06 + curtain * 0.27
            rect(i, 0, 1, j === 2 ? 470 : 512, lit ? '#592715' : '#efe3c2')
          }
        }
        c.globalAlpha = 1
        for (let i = 0; i < 28; i++) {
          c.globalAlpha = 0.24 * (1 - i / 28)
          frame(i, i, 256 - 2 * i, 512 - 2 * i, '#101417', 1)
        }
        c.restore()
      }
      files[lit ? 'rooms' : 'glass'] = canvas.toDataURL('image/webp', 0.9)
    }
    // A soft evening sky over an autumn wood, as old glass gives it back. Each of the four slots
    // of the rooms atlas sees its own stretch: no two panes side by side hold the same trees.
    const sky = c.createLinearGradient(0, 0, 0, 430)
    sky.addColorStop(0, '#46596b')
    sky.addColorStop(0.55, '#8d9ba7')
    sky.addColorStop(1, '#d2bc9a')
    rect(0, 0, 1024, 512, sky)
    const leaf = [
      ['#77513a', '#8a6a3c', '#6d4034', '#5d5a38', '#92763f'],
      ['#5a3f2e', '#6c5230', '#52302a', '#434730', '#735b30'],
      ['#2e271d', '#3a2f1f', '#2b1f1a', '#242a1e', '#41331d'],
    ]
    const crown = (x, y, r, colour) => {
      for (let k = 0; k < 9; k++) {
        const a = hash(floor(x) + k, floor(y)) * 6.3
        const d = r * 0.72 * sqrt(hash(floor(y) + k, floor(x) + 7))
        disk(x + d * sin(a), y + 0.8 * d * sin(a + 1.57), r * (0.3 + 0.28 * hash(k, floor(x))), colour)
      }
    }
    for (let j = 0; j < 4; j++) {
      c.save()
      c.translate(j * 256, 0)
      c.beginPath()
      c.rect(0, 0, 256, 512)
      c.clip()
      // Out of focus, as whatever a window reflects is while the eye rests on the window.
      c.filter = 'blur(3px)'
      const top = [318, 356, 292, 338][j]
      for (let row = 0; row < 3; row++) {
        const base = top + 40 * row
        const line = (x) => base + 70 * (grain((x + 256 * j) / 1024, 0.2 + 0.3 * row, 7, 31) - 0.5)
        const ground = [[0, 512]]
        for (let x = 0; x <= 256; x += 8) ground.push([x, line(x) + 3])
        poly([...ground, [256, 512]], leaf[row][1])
        const pitch = [8, 12, 17][row]
        for (let k = -1; k * pitch < 256 + pitch; k++) {
          const seed = k + 41 * j + 397 * row
          const x = (k + 0.7 * (hash(seed, 3) - 0.5)) * pitch
          const r = pitch * (0.8 + 0.7 * hash(seed, 5))
          const y = line(x) + r * (0.3 - 0.8 * hash(seed, 9))
          const colour = leaf[row][floor(hash(seed, 13) * 5)]
          // Here and there a dark hemlock stands up out of the hardwoods.
          if (hash(seed, 17) > 0.87)
            poly(
              [
                [x, y - 2.3 * r],
                [x + 0.7 * r, y + r],
                [x - 0.7 * r, y + r],
              ],
              ['#48503f', '#353c2d', '#1f2519'][row],
            )
          else crown(x, y, r, colour)
        }
        // A breath of haze between one rank of trees and the next.
        // Smaller trees in front of the feet of the others, so no bare band shows between.
        for (let k = 0; k < 40; k++) {
          const seed = k + 61 * j + 211 * row
          const x = 256 * hash(seed, 19)
          crown(x, line(x) + 8 + 30 * hash(seed, 23), pitch * 0.7, leaf[row][floor(hash(seed, 29) * 5)])
        }
        c.globalAlpha = 0.1 - 0.04 * row
        rect(0, base - 50, 256, 280, '#a9aaa6')
        c.globalAlpha = 1
      }
      c.filter = 'none'
      c.restore()
    }
    for (let j = 0; j < 4; j++) {
      c.save()
      c.translate(j * 256, 0)
      poly(
        [
          [0, 0],
          [65, 0],
          [226, 512],
          [199, 512],
        ],
        '#d6e1d913',
      )
      const width = [0, 59, 128, 83][j]
      for (let i = 0; i < width; i++) {
        const t = 0.5 + 0.5 * sin(i * 0.31 + sin(i * 0.13))
        c.globalAlpha = 0.09 + t * 0.21
        for (const x of [i, 255 - i]) rect(x, 0, 1, 470, '#f2deb0')
      }
      for (let i = 0; i < 29; i++) {
        c.globalAlpha = 0.48 * (1 - i / 29)
        frame(i, i, 256 - 2 * i, 512 - 2 * i, '#141918', 1)
      }
      c.restore()
    }
    files.panes = canvas.toDataURL('image/webp', 0.91)
    return files
  }, [font, condensed])
  // Name single surfaces to write just those: node tools/village/surfaces.mjs panes
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  for (const [name, data] of Object.entries(files)) {
    if (wanted.length && !wanted.includes(name)) continue
    if (
      process.argv.includes('--appalachian') &&
      !/^(brick|clapboard|timber|tin|signs|panes)(-relief)?$/.test(name)
    ) continue
    if (!data.startsWith('data:image/webp;')) throw Error('WebP unavailable')
    const bytes = Buffer.from(data.split(',')[1], 'base64')
    await writeFile(out + '/' + name + '.webp', bytes)
    console.log(name, bytes.length)
  }
} finally {
  await browser.close()
}
