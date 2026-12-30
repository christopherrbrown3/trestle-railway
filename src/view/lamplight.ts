import {
  AddEquation,
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  Color,
  CustomBlending,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  OneFactor,
  type PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Sprite,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { Vehicle } from '../rail/types.ts'
import { abs, clamp, max, min } from '../world/math.ts'
import { v } from './parts.ts'

// Lamplight on Appalachian land after dark (look section 1, "Night"). O. Winston Link's night
// scenes are pools of warm light in deep shadow, and it is the lamps and windows that make them.
//
// A light in the scene costs every material on every pixel, and three.js would compile each
// shader again for every one added. So the light is laid over the finished picture instead. Each
// bulb, lit window and headlamp is a box drawn at half size. A pixel inside it looks up what
// stands there in the scene's depth, works out how that surface faces the lamp and adds the light
// that falls on it. Ground, walls, leaves, girders and trains all catch it, whatever they are made
// of, and only the pixels near a lamp pay. The film then lays the sum over the picture.

/** One warm source. */
export type Lamp = {
  /** The middle of the source, in world metres. */
  at: Vector3
  /** Half of a row of windows, or half of a headlamp's beam. Zero for a bulb. */
  along: Vector3
  /** The way a window or a hooded lamp faces, a unit vector. Zero for a bare bulb. */
  face: Vector3
  /** Metres from one window of a row to the next, or 0. */
  pitch: number
  /** Where the light has died away, in metres. */
  reach: number
  /** Light on a white surface one metre off. */
  power: number
  /** Light on the damp air round the lamp. */
  air: number
  /** A headlamp throws a beam along `along`. */
  beam: boolean
  /** The light comes from below a firebox. */
  fire?: boolean
}

/** Tungsten through old glass, in linear light, and the whiter headlamps. */
const TUNGSTEN = new Color(1, 0.53, 0.2)
const HEADLAMP = new Color(1, 0.7, 0.38)
const EMBER = new Color(1, 0.31, 0.055)
/** The first of the four rooms in the atlas is dark (docs/village.md). */
const DARK_ROOM = 0.25

export type Patch = { at: Vector3; area: number; aim: Vector3; half: Vector3 }

/**
 * The glowing patches of a mesh: each bulb whole, and the lit panes of one wall together.
 * Triangles belong together when their centres lie within `gap` metres of each other. `flat`
 * keeps the panes of two walls that meet at a corner apart.
 */
export function patches(geometry: BufferGeometry, matrix: Matrix4, gap: number, flat = false) {
  const position = geometry.getAttribute('position')
  const uv = flat ? geometry.getAttribute('uv') : undefined
  const { index } = geometry
  const corners = index ? index.count : position.count
  const loose: { at: Vector3; normal: Vector3; area: number }[] = []
  for (let f = 0; f + 2 < corners; f += 3) {
    const [a, b, c] = [f, f + 1, f + 2].map((i) => (index ? index.getX(i) : i))
    if (uv && max(uv.getX(a), uv.getX(b), uv.getX(c)) <= DARK_ROOM) continue
    const [p, q, r] = [a, b, c].map((i) => v().fromBufferAttribute(position, i).applyMatrix4(matrix))
    const normal = q.clone().sub(p).cross(r.clone().sub(p))
    const area = normal.length() / 2
    if (area > 1e-6)
      loose.push({ at: p.add(q).add(r).divideScalar(3), normal: normal.divideScalar(area * 2), area })
  }
  const found: Patch[] = []
  while (loose.length) {
    const group = [loose.pop() as (typeof loose)[number]]
    for (let k = 0; k < group.length; k++)
      for (let i = loose.length - 1; i >= 0; i--) {
        if (loose[i].at.distanceToSquared(group[k].at) > gap * gap) continue
        if (flat && loose[i].normal.dot(group[k].normal) < 0.96) continue
        group.push(loose[i])
        loose[i] = loose[loose.length - 1]
        loose.pop()
      }
    const at = v(),
      aim = v()
    let area = 0
    for (const face of group) {
      at.addScaledVector(face.at, face.area)
      aim.addScaledVector(face.normal, face.area)
      area += face.area
    }
    at.divideScalar(area)
    aim.divideScalar(area)
    // A closed bulb faces every way at once, so its normals cancel out.
    const facing = aim.length() > 0.8
    aim.multiplyScalar(facing ? 1 / aim.length() : 0)
    const half = v()
    if (facing && abs(aim.y) < 0.5) {
      const across = v(-aim.z, 0, aim.x).normalize()
      let lo = 0,
        hi = 0
      for (const face of group) {
        const s = face.at.clone().sub(at).dot(across)
        lo = min(lo, s)
        hi = max(hi, s)
      }
      half.copy(across).multiplyScalar((hi - lo) / 2)
    }
    found.push({ at, area, aim, half })
  }
  return found
}

/** The lit windows down each side of a coach: half the row, its spacing, height and offset. */
const ROWS: Partial<Record<Vehicle, { half: number; pitch: number; up: number; out: number }>> = {
  daycoach: { half: 9.9, pitch: 1.865, up: 2.56, out: 1.5 },
  observation: { half: 9.9, pitch: 1.865, up: 2.56, out: 1.5 },
  coach: { half: 5.6, pitch: 1.5, up: 2.1, out: 1.36 },
}
/** How far a headlamp's beam shows, in metres. */
const THROW = 46

/** A car of a train, as far as its lamps go. `driven` marks the train with the real spotlight. */
export type LitCar = { kind: Vehicle; body: Object3D; driven: boolean }

const fittings = new WeakMap<Object3D, { ends: (Object3D | undefined)[]; fire?: Object3D }>()
/** The headlamp lenses and ashpan halo travel with their markers on the model. */
function sources(body: Object3D, kind: Vehicle) {
  let found = fittings.get(body)
  if (!found) {
    const lens = (end: string) =>
      body.getObjectByName(`${end}LampT`) ?? body.getObjectByName(`${end}LampL`)
    found = {
      ends: [lens('Front'), lens('Rear')],
      fire: kind === 'northern' ? body.getObjectByName('AshpanGlow') : undefined,
    }
    fittings.set(body, found)
  }
  return found
}

/** The lamps a car takes with it: windows, the ashpan and a beam from a lit nose. */
export function carried({ kind, body, driven }: LitCar) {
  const lamps: Lamp[] = []
  const m = body.matrixWorld
  const ahead = v().setFromMatrixColumn(m, 0),
    up = v().setFromMatrixColumn(m, 1),
    side = v().setFromMatrixColumn(m, 2)
  const row = ROWS[kind]
  if (row)
    for (const s of [-1, 1])
      lamps.push(
        lamp({
          at: v()
            .setFromMatrixPosition(m)
            .addScaledVector(up, row.up)
            .addScaledVector(side, s * row.out),
          along: ahead.clone().multiplyScalar(row.half),
          // Light also spills down past the sill to the outer edge of a bridge.
          face: side.clone().multiplyScalar(s).addScaledVector(up, -0.43).normalize(),
          pitch: row.pitch,
          power: 1.9,
          reach: 13,
          air: 0.2,
        }),
      )
  const { ends, fire } = sources(body, kind)
  if (fire instanceof Sprite && fire.visible)
    lamps.push(
      lamp({
        at: v().setFromMatrixPosition(fire.matrixWorld),
        face: up.negate(),
        fire: true,
        power: 14 * fire.material.opacity,
        reach: 10,
      }),
    )
  for (const [i, lens] of ends.entries()) {
    // The halo on the lens shows while the white lamps at that end are lit.
    if (!lens?.children[0]?.visible) continue
    const along = ahead.clone().multiplyScalar(((i ? -1 : 1) * THROW) / 2)
    // The beam dips a little toward the rails.
    along.y -= THROW * 0.022
    lamps.push(
      lamp({
        at: v().setFromMatrixPosition(lens.matrixWorld).add(along),
        along,
        power: driven ? 0 : 50,
        reach: 7,
        air: 1,
        beam: true,
      }),
    )
  }
  return lamps
}

const FIELDS = ['centre', 'along', 'face', 'tone'] as const

export class Lamplight {
  /** What stands still: buildings, yard lamps and the tipple. */
  readonly still: Lamp[] = []
  /** The cars whose windows and headlamps shine, set before every picture. */
  cars: readonly LitCar[] = []
  /** How far the lamps are up: 0 until dusk, 1 once it is dark. */
  power = 0
  /** What a white wall sends back without them. The film works out each surface's colour from it. */
  readonly shade = new Color(1, 1, 1)
  private readonly scene = new Scene()
  private readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private rows!: Record<(typeof FIELDS)[number], InstancedBufferAttribute>
  private room = 0
  private target?: WebGLRenderTarget
  constructor() {
    const geometry = new InstancedBufferGeometry()
    const box = new BoxGeometry(2, 2, 2)
    geometry.setAttribute('position', box.getAttribute('position'))
    geometry.setIndex(box.index)
    this.mesh = new Mesh(geometry, pools())
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
    this.fit(96)
  }

  /** Lamps come up through dusk, together with the windows (docs/village.md). */
  dim(night: number, shade: Color) {
    this.power = clamp((night - 0.25) / 0.75)
    this.shade.copy(shade)
  }

  /** Find everything on the table that glows after dark. */
  gather(root: Object3D) {
    this.still.length = 0
    root.updateWorldMatrix(true, true)
    root.traverse((o) => {
      // The work lamp of a water tank, from the halo that hangs on it.
      if (o.name === 'TankLamp' && o.userData.lamp && o.parent)
        this.still.push(
          lamp({
            at: o.userData.lamp.clone().applyMatrix4(o.parent.matrixWorld),
            // It hangs under a wide shade.
            face: v(0, -1, 0),
            power: 13,
            reach: 13,
            air: 0.35,
          }),
        )
      // Buildings from the workshop bring a list: lit windows, and bulbs under tin shades.
      for (const { at, area, aim, half } of (o.userData.glows ?? []) as Patch[]) {
        const pane = area > 0
        this.still.push(
          lamp({
            at,
            along: half,
            face: pane ? aim : v(0, -1, 0),
            power: pane ? min(5, 1.5 * area) : 5.5,
            reach: pane ? 10 : 9,
            air: pane ? 0.25 : 0.8,
          }),
        )
      }
      if (!(o instanceof Mesh)) return
      const { name } = o.material as Material
      const geometry = o.geometry as BufferGeometry
      if (name === 'village/panes')
        for (const { at, area, aim, half } of patches(geometry, o.matrixWorld, 1.7, true))
          this.still.push(
            lamp({
              at: at.addScaledVector(aim, 0.05),
              along: half,
              face: aim,
              power: min(5, 1.5 * area),
              reach: 10,
              air: 0.25,
            }),
          )
      // The far level of the tipple repeats the lamps of the near one.
      if (name === 'village/bulb' || (name === 'Glow' && /_Mid$/.test(o.name)))
        for (const { at, area, aim } of patches(geometry, o.matrixWorld, 0.5)) {
          const pane = area > 0.6
          this.still.push(
            lamp({
              at: at.addScaledVector(aim, 0.05),
              face: aim,
              power: pane ? min(5, 1.5 * area) : 5.5,
              reach: name === 'Glow' ? 14 : 9,
              air: pane ? 0.25 : 1,
            }),
          )
        }
    })
    this.fit(this.still.length + 16)
    for (const [i, item] of this.still.entries()) this.write(i, item)
    for (const key of FIELDS) {
      this.rows[key].clearUpdateRanges()
      this.rows[key].needsUpdate = true
    }
  }

  /** Write the trains' lamps after the still ones, and count them all. */
  private follow() {
    const first = this.still.length
    const lamps = this.cars.flatMap(carried)
    const n = first + lamps.length
    this.fit(n)
    for (const [i, item] of lamps.entries()) this.write(first + i, item)
    for (const key of FIELDS) {
      const row = this.rows[key]
      row.clearUpdateRanges()
      row.addUpdateRange(first * 4, lamps.length * 4)
      if (lamps.length) row.needsUpdate = true
    }
    return n
  }

  /** Make room for `n` lamps. The rows only grow, and keep what they hold. */
  private fit(n: number) {
    if (n <= this.room) return
    this.room = Math.ceil(n / 32) * 32
    const { geometry } = this.mesh
    // The renderer frees the buffers of a geometry together, so the short rows go first.
    geometry.dispose()
    const grown = {} as typeof this.rows
    for (const key of FIELDS) {
      const next = new Float32Array(this.room * 4)
      if (this.rows) next.set(this.rows[key].array)
      grown[key] = new InstancedBufferAttribute(next, 4)
      geometry.setAttribute(key, grown[key])
    }
    this.rows = grown
  }

  private write(i: number, { at, along, face, pitch, reach, power, air, beam, fire }: Lamp) {
    const { r, g, b } = beam ? HEADLAMP : fire ? EMBER : TUNGSTEN
    this.rows.centre.setXYZW(i, at.x, at.y, at.z, reach)
    // Negative pitches identify the two sources on an engine.
    this.rows.along.setXYZW(i, along.x, along.y, along.z, beam ? -1 : fire ? -2 : pitch)
    this.rows.face.setXYZW(i, face.x, face.y, face.z, air)
    this.rows.tone.setXYZW(i, r, g, b, power)
  }

  /**
   * Add up the lamplight on `picture`, just drawn through `camera`, in a picture half its size.
   * The colour is the light that falls on each surface and the alpha is the glow in the air.
   */
  draw(r: WebGLRenderer, camera: PerspectiveCamera, picture: WebGLRenderTarget) {
    const w = max(1, Math.ceil(picture.width / 2)),
      h = max(1, Math.ceil(picture.height / 2))
    this.target ??= new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    })
    this.target.setSize(w, h)
    this.mesh.geometry.instanceCount = this.follow()
    const u = this.mesh.material.uniforms
    u.depths.value = picture.depthTexture
    u.texel.value.set(1 / picture.width, 1 / picture.height)
    u.grid.value.set(1 / w, 1 / h)
    u.eye.value.setFromMatrixPosition(camera.matrixWorld)
    u.unproject.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    u.power.value = this.power
    // Clear air adds nothing: the sum starts from zero in the alpha too.
    const alpha = r.getClearAlpha()
    r.setClearAlpha(0)
    r.setRenderTarget(this.target)
    r.render(this.scene, camera)
    r.setClearAlpha(alpha)
    return this.target.texture
  }

  dispose() {
    this.target?.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

const lamp = (item: Partial<Lamp> & Pick<Lamp, 'at' | 'power' | 'reach'>): Lamp => ({
  along: v(),
  face: v(),
  pitch: 0,
  air: 0,
  beam: false,
  ...item,
})

function pools() {
  return new ShaderMaterial({
    name: 'lamplight',
    side: BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    uniforms: {
      depths: { value: null },
      texel: { value: new Vector2() },
      grid: { value: new Vector2() },
      eye: { value: new Vector3() },
      unproject: { value: new Matrix4() },
      power: { value: 0 },
    },
    vertexShader: `
    attribute vec4 centre,along,face,tone;
    varying vec4 vCentre,vAlong,vFace,vTone;
    void main(){
      vCentre=centre; vAlong=along; vFace=face; vTone=tone;
      gl_Position=projectionMatrix*viewMatrix*vec4(centre.xyz+position*(centre.w+abs(along.xyz)),1.);
    }`,
    fragmentShader: `
    varying vec4 vCentre,vAlong,vFace,vTone;
    uniform sampler2D depths;
    uniform vec2 texel,grid;
    uniform vec3 eye;
    uniform mat4 unproject;
    uniform float power;
    vec3 place(vec2 st){
      vec4 h=unproject*vec4(vec3(st,texture2D(depths,st).r)*2.-1.,1.);
      return h.xyz/h.w;
    }
    void main(){
      vec2 st=gl_FragCoord.xy*grid;
      vec3 p=place(st);
      vec3 sight=p-eye;
      float far=length(sight);
      vec3 ray=sight/far;
      float reach=vCentre.w;
      float span=length(vAlong.xyz);
      vec3 row=span>.001?vAlong.xyz/span:vec3(1.,0.,0.);
      bool fire=vAlong.w< -1.5;
      bool beam=vAlong.w<0.&&!fire;
      // A headlamp shines from the near end of its beam; a row of windows from the nearest one.
      vec3 rel=p-vCentre.xyz;
      vec3 to=beam?rel+vAlong.xyz:rel-row*clamp(dot(rel,row),-span,span);
      float d=length(to);
      vec3 dir=to/max(d,.001);
      float thrown;
      float soft=.3;
      if(beam){
        thrown=smoothstep(.93,.992,dot(dir,row))*pow(max(0.,1.-d/(span*2.4)),2.);
        soft=6.;
      } else {
        float fade=max(0.,1.-d*d/(reach*reach));
        thrown=fade*fade;
        // A window lights what lies before it. A bare bulb hangs below a shade, so the ground
        // and the wall catch more of it than the leaves above.
        if(dot(vFace.xyz,vFace.xyz)>.5){ thrown*=smoothstep(-.05,.6,dot(dir,vFace.xyz)); soft=.9; }
        else thrown*=mix(.35,1.,smoothstep(.4,-.15,dir.y));
      }
      vec3 light=vec3(0.);
      if(thrown*vTone.w>0.){
        // The slope of the surface, from the depth to either side. The nearer neighbour counts,
        // so an edge does not bend round to what stands behind it.
        vec3 r=place(st+vec2(texel.x,0.))-p,l=p-place(st-vec2(texel.x,0.));
        vec3 t=place(st+vec2(0.,texel.y))-p,b=p-place(st-vec2(0.,texel.y));
        vec3 n=normalize(cross(dot(r,r)<dot(l,l)?r:l,dot(t,t)<dot(b,b)?t:b));
        // Far off the depth is too coarse for that, and everything catches the same share.
        float turned=mix(max(0.,.16-.84*dot(n,dir)),.55,smoothstep(220.,480.,far));
        // Warm light reflected from the walkway picks out the vertical webs and
        // bracing below rail level, even where they face away from the train. It comes off the
        // whole length of the deck, so it fades more gently on the way down the towers.
        // From the cab the depth is too coarse to say how the ballast lies, and light that leans
        // on it so heavily would draw the error in stripes. It fades out towards the lens.
        float away=smoothstep(12.,28.,far);
        float upright=smoothstep(.3,.7,1.-abs(n.y))*away;
        float down=min(d*d,60.);
        if(fire) turned=turned*away+upright*(.85+.04*down)*smoothstep(.45,1.4,-to.y);
        if(vAlong.w>0.) {
          turned+=upright*(2.+.4*down)*smoothstep(2.25,3.,-to.y);
          // Each window throws its own patch, and the patches run together further out.
          turned*=mix(1.,.3+1.4*smoothstep(.2,.65,.5+.5*cos(dot(rel,row)/vAlong.w*6.2832)),exp(-.4*d));
        }
        light=vTone.rgb*(vTone.w*thrown*turned/(d*d+soft));
      }
      // Damp night air glows along the sight line, up to whatever stands in the way.
      float air=0.;
      vec3 from=vCentre.xyz-eye;
      if(beam){
        vec3 lens=from-vAlong.xyz;
        float b=dot(ray,row);
        float level=max(.02,1.-b*b);
        float s=clamp((b*dot(lens,ray)-dot(lens,row))/level,0.,span*2.);
        vec3 q=lens+row*s;
        float t=max(0.,dot(q,ray));
        float wide=.17+s*.085;
        float off=length(q-ray*t)/wide;
        air=exp(-1.3*off*off)/(wide*sqrt(level))*pow(1.-s/(span*2.),2.)*smoothstep(-.4,.6,far-t)*.026;
      } else {
        float t=dot(from,ray);
        float h=length(from-ray*t);
        float rim=max(0.,1.-h/reach);
        h=max(.11,h);
        air=(atan((far-t)/h)+atan(t/h))/h*rim*rim*.0085;
      }
      gl_FragColor=vec4(light,air*vFace.w)*power;
    }`,
  })
}
