import {
  BackSide,
  Color,
  DataTexture,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Fog,
  FogExp2,
  HemisphereLight,
  LinearFilter,
  Mesh,
  RepeatWrapping,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  type Vector3,
  type WebGLRenderer,
} from 'three'
import { clamp, cos, fbm, max, mix, noise, PI, sin, smooth } from '../world/math.ts'
import type { Landscape } from '../world/types.ts'
import type { Quality } from './camera-film.ts'
import type { Maps } from './materials.ts'
import { GOLDEN_HOUR } from './operating.ts'
import { v } from './parts.ts'

const palette = [
  {
    sky: 0xaccde0,
    ground: 0xdfc38f,
    sun: 0xffedd1,
    haze: 0xc7d5d9,
    sunlight: 3.3,
    fill: 1.22,
    ibl: 0.46,
    exposure: 1.02,
  },
  {
    sky: 0xa1abcd,
    ground: 0xcd9077,
    sun: 0xffaa5c,
    haze: 0xe6b299,
    sunlight: 2.94,
    fill: 1.07,
    ibl: 0.31,
    exposure: 1.09,
  },
  {
    sky: 0x6f94d9,
    ground: 0x486190,
    sun: 0x98bbf9,
    haze: 0x182442,
    sunlight: 0.48,
    fill: 0.49,
    ibl: 0.048,
    exposure: 0.96,
  },
]

/**
 * Appalachian light through a late October day (plan 4.1 and 4.3). Each key is an hour.
 * `rise` is the tangent of the sun's elevation: at golden hour the sun stands 10° up, so the
 * light rakes the trestle and throws long shadows. A warm key over cool, blue-violet fill
 * carries the hour, rather than an orange cast. `zenith`, `horizon` (toward the sun), `away`
 * (the haze opposite it) and `glow` paint the backdrop. `ridge` dims the four ridge colours.
 * Night follows O. Winston Link: no moonlight flood, so the lamps and windows carry it
 * (src/view/lamplight.ts). What fills the shadows is grey rather than blue and only just parts
 * the forest, the steel and the river from black.
 */
const autumn = [
  {
    at: 0,
    rise: 0.65,
    sun: 0xfff0dc,
    sunlight: 3.1,
    sky: 0xaec2dc,
    ground: 0x9c8660,
    fill: 1.12,
    haze: 0x9eabb9,
    water: 0xffffff,
    zenith: 0x7ea3d4,
    horizon: 0xe2e0d6,
    away: 0xcbd4df,
    glow: 0x4a3a24,
    ridge: 1.12,
    ibl: 0.42,
    exposure: 1.0,
  },
  {
    at: GOLDEN_HOUR,
    rise: Math.tan((10 * PI) / 180),
    sun: 0xffcc96,
    sunlight: 3.9,
    sky: 0x9ba3c6,
    ground: 0x86684a,
    fill: 1.4,
    haze: 0x7f8b99,
    water: 0xffd8b2,
    zenith: 0x7f9fc9,
    horizon: 0xf0c99a,
    away: 0xb7bccb,
    glow: 0xb77a42,
    ridge: 1,
    ibl: 0.5,
    exposure: 1.15,
  },
  {
    at: 1,
    rise: 0.026,
    sun: 0xff8c52,
    sunlight: 1.9,
    sky: 0x7c80ae,
    ground: 0x5a4434,
    fill: 0.84,
    haze: 0x6a6b7c,
    water: 0xffb894,
    zenith: 0x5a6e9c,
    horizon: 0xf0a46c,
    away: 0x9b94a8,
    glow: 0xc46a34,
    ridge: 0.78,
    ibl: 0.26,
    exposure: 1.12,
  },
  {
    at: 1.45,
    rise: 0.4,
    sun: 0xaeb4c4,
    sunlight: 0.6,
    sky: 0x9ea3b2,
    ground: 0x5a4f46,
    fill: 0.36,
    haze: 0x1d222b,
    water: 0x4a5266,
    zenith: 0x0c1220,
    horizon: 0x33343f,
    away: 0x20252f,
    glow: 0x140a04,
    ridge: 0.09,
    ibl: 0.17,
    exposure: 1.12,
  },
  {
    at: 2,
    rise: 0.93,
    sun: 0xb6bcc8,
    sunlight: 0.54,
    sky: 0x9a9fa8,
    ground: 0x554c44,
    fill: 0.24,
    haze: 0x12161c,
    water: 0x2a303c,
    zenith: 0x05070c,
    horizon: 0x20242d,
    away: 0x161a22,
    glow: 0x000000,
    ridge: 0.022,
    ibl: 0.17,
    exposure: 1.4,
  },
] as const
type Autumn = (typeof autumn)[number]
/** The sun's compass direction on Appalachian land, which rakes the bridge face. */
const BEARING = { x: 0.89, z: 0.41 }

/** The four ridges from near to far, stacked in the Blue Ridge haze (plan 4.1). */
export const RIDGES = [0x5d6f86, 0x7486a0, 0x8c9cb4, 0xa7b4c8] as const
/** Crest heights in degrees above the horizon, one sample per step of azimuth. */
const SAMPLES = 2048
/** A full byte of the ridge map, in degrees. */
const TOP = 6
const shapes = [
  // Radius of the noise circle (more knobs and gaps nearer), lowest crest, rise in degrees.
  { radius: 8.5, low: 1.5, rise: 1.45, fuzz: 0.07 },
  { radius: 6, low: 2, rise: 1.55, fuzz: 0.035 },
  { radius: 4.4, low: 2.6, rise: 1.6, fuzz: 0 },
  { radius: 3, low: 3.2, rise: 1.8, fuzz: 0 },
]

/**
 * The ridge silhouettes on the horizon all the way round, from one-dimensional noise along a
 * circle so they close seamlessly behind the viewer. Crests stay 1.5–5° above the horizon,
 * each farther ridge higher and paler. Far ridges run long and level, as the Valley and Ridge
 * does; near ones break into knobs, with a fuzz of canopy on their crests.
 */
export function ridgeline(samples = SAMPLES) {
  return shapes.map(({ radius, low, rise, fuzz }, k) => {
    const crest = new Float32Array(samples)
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * 2 * PI
      const x = cos(a),
        z = sin(a)
      const f = fbm(x * radius + 17 * k + 3.1, z * radius - 11 * k + 0.7)
      const level = smooth(0.08, 0.92, 0.5 + 0.62 * f)
      const canopy = fuzz * noise(x * 160 + k * 40, z * 160)
      crest[i] = clamp(low + rise * level + canopy, 1.5, 5)
    }
    return crest
  })
}

function ridgeMap(crests: Float32Array[]) {
  const n = crests[0].length
  const data = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++) data[i * 4 + k] = Math.round((crests[k][i] / TOP) * 255)
  const tex = new DataTexture(data, n, 1)
  tex.wrapS = RepeatWrapping
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

const GRADIENT = /* glsl */ `
  uniform sampler2D ridges;
  uniform vec3 sun,zenith,horizon,away,glow,ridgeA,ridgeB,ridgeC,ridgeD;
  // A ridge in front of what lies behind it. Mist settles toward its foot, so each layer
  // separates from the next by value as well as hue.
  vec3 layer(vec3 c,float y,float crest,vec3 tone,vec3 mist,float aa){
    float inside=1.-smoothstep(crest-aa,crest+aa,y);
    float fog=(1.-smoothstep(crest-.05,crest,y));
    return mix(c,mix(tone,mist,fog*.3),inside);
  }
  // A ridge never outshines the sky behind it, or it would glow once the sun has gone.
  vec3 below(vec3 tone,vec3 rim,float share){
    const vec3 LIGHT=vec3(.2126,.7152,.0722);
    return tone*min(1.,share*dot(rim,LIGHT)/max(1e-4,dot(tone,LIGHT)));
  }
  vec3 heavens(vec3 d,float u,float aa){
    vec2 flat2=normalize(d.xz+vec2(1e-5));
    float toward=.5+.5*dot(flat2,normalize(sun.xz+vec2(1e-5)));
    vec3 rim=mix(away,horizon,toward*toward);
    vec3 c=mix(rim,zenith,pow(smoothstep(0.,.6,max(d.y,0.)),.55));
    float halo=max(0.,dot(d,sun));
    c+=glow*(.55*pow(halo,8.)+1.2*pow(halo,90.));
    vec4 crest=texture2D(ridges,vec2(u,.5))*${((TOP * PI) / 180).toFixed(6)};
    c=layer(c,d.y,crest.w,below(ridgeD,rim,.92),rim,aa);
    c=layer(c,d.y,crest.z,below(ridgeC,rim,.76),rim,aa);
    c=layer(c,d.y,crest.y,below(ridgeB,rim,.6),rim,aa);
    c=layer(c,d.y,crest.x,below(ridgeA,rim,.44),rim,aa);
    // The nearest ridge is forest in shadow. It deepens toward its foot instead of fading
    // into a wall of haze below the horizon.
    c=mix(c,below(ridgeA,rim,.44)*.5,1.-smoothstep(-.06,crest.x,d.y));
    return c;
  }`

/** The backdrop sphere's vertex stage: a direction from the eye, drawn at the far plane. */
const DOME = `
     varying vec3 dir;
     void main(){
       dir=position;
       vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
       gl_Position=p.xyww;
     }`

/** The Appalachian backdrop: a gradient sky over four hazy ridges, with no photograph. */
function ridgedSky(ridges: Texture) {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      ridges: { value: ridges },
      sun: { value: v() },
      zenith: { value: new Color() },
      horizon: { value: new Color() },
      away: { value: new Color() },
      glow: { value: new Color() },
      ridgeA: { value: new Color() },
      ridgeB: { value: new Color() },
      ridgeC: { value: new Color() },
      ridgeD: { value: new Color() },
      stars: { value: 0 },
      room: { value: 0 },
      hall: { value: 1 },
    },
    vertexShader: DOME,
    fragmentShader: `
    #include <common>
    varying vec3 dir;
    uniform float stars,room,hall;
    ${GRADIENT}
    vec2 scatter(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.xx+q.yz)*q.zy);
    }
    // At most one star to a cell of sky, anywhere inside it, and most of them faint. Cells keep
    // their size up to the zenith, and a star is a point about a pixel wide on any screen.
    float starlight(vec3 d,float pixel){
      const float CELLS=54.;
      float y=asin(clamp(d.y,-1.,1.))*CELLS;
      float level=floor(y);
      float ring=floor(6.2832*CELLS*cos((level+.5)/CELLS))+1.;
      float x=(atan(d.z,d.x)/6.2832+.5)*ring;
      vec2 cell=vec2(floor(x),level);
      vec2 at=scatter(cell+3.1),kind=scatter(cell+71.7);
      vec2 off=(vec2(x,y)-cell-mix(vec2(.12),vec2(.88),at))/(CELLS*pixel);
      return step(kind.y,.42)*(.03+1.1*pow(kind.x,8.))*exp(-1.15*dot(off,off));
    }
    void main(){
     vec3 d=normalize(dir);
     vec2 uv=equirectUv(d);
     vec3 c=heavens(d,uv.x,max(fwidth(d.y),1e-4));
     if(stars>0.){
       vec4 crest=texture2D(ridges,vec2(uv.x,.5))*${((TOP * PI) / 180).toFixed(6)};
       float skyline=max(max(crest.x,crest.y),max(crest.z,crest.w));
       float pixel=max(length(dFdx(d)),length(dFdy(d)));
       c+=vec3(.93,.95,1.)*starlight(d,pixel)*stars*smoothstep(skyline,skyline+.12,d.y);
     }
     // The museum hall round the table darkens with the hour, so the lamps on the table show.
     vec3 backdrop=mix(vec3(.024,.033,.034),vec3(.12,.106,.083),.5+.5*d.x)*hall;
     float table=max(smoothstep(.0,.14,-d.y)*room,smoothstep(.035,.165,-d.y));
     c=mix(c,backdrop,table);
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
  })
}

const linear = (hex: number, scale = 1) => new Color(hex).multiplyScalar(scale)

/**
 * The Appalachian sky as an equirectangular picture at the opening golden hour, for the
 * scene's image-based light and the river's reflections, so neither shows the Alps. It is
 * painted on the CPU from the same gradient and ridgeline as the backdrop, which keeps it
 * free of render targets: three.js uploads it again after a lost graphics context.
 */
export function ridgePanorama(crests = ridgeline(), width = 512) {
  const height = width / 2
  const key = autumn[1]
  const sun = v(BEARING.x, key.rise, BEARING.z).normalize()
  const zenith = linear(key.zenith),
    horizon = linear(key.horizon),
    away = linear(key.away),
    glow = linear(key.glow)
  const tones = RIDGES.map((hex) => linear(hex, key.ridge))
  const deep = tones[0].clone().multiplyScalar(0.5)
  const earth = linear(0x3a2c1f)
  const data = new Uint8Array(width * height * 4)
  const n = crests[0].length
  // Scratch colours, reused for every pixel: a phone paints this the first time it opens
  // Appalachian land, so the loop allocates nothing.
  const c = new Color(),
    rim = new Color(),
    srgb = new Color()
  const reach = Math.hypot(sun.x, sun.z)
  for (let j = 0; j < height; j++) {
    const elevation = ((j + 0.5) / height - 0.5) * PI
    const y = sin(elevation)
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width
      const azimuth = (u - 0.5) * 2 * PI
      const x = cos(elevation) * cos(azimuth),
        z = cos(elevation) * sin(azimuth)
      const flat = Math.hypot(x, z) || 1
      const toward = 0.5 + (0.5 * ((x / flat) * sun.x + (z / flat) * sun.z)) / reach
      rim.copy(away).lerp(horizon, toward * toward)
      c.copy(rim).lerp(zenith, smooth(0, 0.6, max(y, 0)) ** 0.55)
      const halo = max(0, x * sun.x + y * sun.y + z * sun.z)
      const shine = 0.55 * halo ** 8 + 1.2 * halo ** 90
      c.r += glow.r * shine
      c.g += glow.g * shine
      c.b += glow.b * shine
      const s = u * n - 0.5
      const a = Math.floor(s),
        f = s - a
      for (let k = 3; k >= 0; k--) {
        const ridge = crests[k]
        const crest = (mix(ridge[(a + n) % n], ridge[(a + 1 + n) % n], f) * PI) / 180
        if (y >= crest) continue
        const fog = smooth(crest, crest - 0.05, y) * 0.3
        c.copy(tones[k]).lerp(rim, fog)
        if (k === 0) c.lerp(deep, smooth(crest, -0.06, y))
      }
      c.lerp(earth, smooth(0, -0.2, y))
      const o = (j * width + i) * 4
      srgb.copy(c).convertLinearToSRGB()
      data[o] = Math.round(clamp(srgb.r) * 255)
      data[o + 1] = Math.round(clamp(srgb.g) * 255)
      data[o + 2] = Math.round(clamp(srgb.b) * 255)
      data[o + 3] = 255
    }
  }
  const tex = new DataTexture(data, width, height)
  tex.name = 'ridges'
  tex.mapping = EquirectangularReflectionMapping
  tex.colorSpace = SRGBColorSpace
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

/** What the sky picture sends to a wall, averaged over every bearing, for each colour. */
const PANORAMA = new Color(0.183, 0.211, 0.289)

export class Sky {
  readonly sun = new DirectionalLight()
  readonly bounce = new HemisphereLight()
  readonly haze = new FogExp2(0xffffff, 0.00248)
  /** Blue Ridge haze: Appalachian land cools and greys with distance until it meets the ridges. */
  readonly mist = new Fog(0xffffff, 40, 800)
  readonly direction = v()
  readonly waterLight = new Color()
  /** What a white wall sends back from the fill alone, on Appalachian land. */
  readonly shade = new Color()
  /** The exposure of this hour on Appalachian land, before the view has its say. */
  private exposure = 1
  private back: Mesh<SphereGeometry, ShaderMaterial>
  private alps: ShaderMaterial
  private ridged?: ShaderMaterial
  private scene: Scene
  private renderer: WebGLRenderer
  private maps: Maps
  private hours = 0
  /** The sky over Appalachian land, made on first use and kept for the next visit. */
  private appalachian?: { ridges: DataTexture; panorama: DataTexture }
  night = 0
  land: Landscape = 'alpine'
  constructor(scene: Scene, maps: Maps, r: WebGLRenderer) {
    this.scene = scene
    this.renderer = r
    this.maps = maps
    scene.environment = maps.alps
    scene.fog = this.haze
    this.sun.castShadow = true
    this.sun.shadow.camera.near = 2
    this.sun.shadow.camera.far = 750
    this.sun.shadow.bias = -0.000066
    this.sun.shadow.normalBias = 0.053
    this.sun.shadow.radius = 1.4
    scene.add(this.sun, this.sun.target, this.bounce)
    const mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        atlas: { value: maps.alps },
        day: { value: 0 },
        room: { value: 0 },
        sun: { value: this.direction },
        haze: { value: this.haze.color },
      },
      vertexShader: `
     varying vec3 dir;
     void main(){
       dir=position;
       vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
       gl_Position=p.xyww;
     }`,
      fragmentShader: `
    #include <common>
    varying vec3 dir;
    uniform sampler2D atlas;
    uniform vec3 sun,haze;
    uniform float day,room;
    float stars(vec2 uv){return fract(sin(dot(uv,vec2(42.8,87.6)))*756.2);}
    void main(){
     vec3 d=normalize(dir);
     vec2 uv=equirectUv(d);
     // Frame the mountain belt as a curved photographic backscene. Keep the
     // photographer's field and path below the visible part of the cyclorama.
     uv.x=fract(uv.x+.18);
     uv.y = d.y > 0. ? .555+(uv.y-.5)*.89 : .555+.032*tanh(d.y*4.);
     vec3 plate=texture2D(atlas,uv).rgb;
     float dusk=min(day,1.);
     float night=max(day-1.,0.);
     float sunset=dusk-night;
     float halo=max(0.,dot(d,sun));
     float scatter=pow(1.-max(0.,d.y),4.);
     vec3 tint=mix(vec3(1.18,1.12,1.03),vec3(1.08,.65,.65),sunset);
     vec3 c=mix(plate*tint,haze*.91,.36*scatter);
     c+=pow(halo,22.)*mix(vec3(.27,.23,.13),vec3(1.2,.53,.18),sunset);
     c=mix(c,vec3(.006,.014,.052)*(.38+plate.g)+scatter*haze*.86,night);
     vec2 cell=uv*vec2(1600.,800.);
     c+=smoothstep(.997,.999,stars(floor(cell)))*(1.-smoothstep(.07,.5,length(fract(cell)-.5)))*night*smoothstep(.1,.45,d.y);
     vec3 backdrop=mix(vec3(.024,.033,.034),vec3(.12,.106,.083),.5+.5*d.x);
     // At close zoom a downward ray can still miss the board. End the
     // photographic belt below the horizon before it stretches into streaks.
     float table=max(smoothstep(.0,.14,-d.y)*room,smoothstep(.035,.165,-d.y));
     c=mix(c,backdrop,table);
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
    })
    this.alps = mat
    this.back = new Mesh(new SphereGeometry(1, 24, 16), mat)
    this.back.frustumCulled = false
    this.back.renderOrder = 10000
    scene.add(this.back)
    this.setQuality('auto')
    this.setTime(0)
  }
  /**
   * Light and backdrop follow the land. Appalachian land has its own sun path, a gradient sky
   * over four ridges and image-based light from that sky. Every other land keeps the Alps.
   */
  setLand(land: Landscape) {
    this.land = land
    if (land === 'appalachian') {
      if (!this.appalachian) {
        const crests = ridgeline()
        this.appalachian = { ridges: ridgeMap(crests), panorama: ridgePanorama(crests) }
      }
      this.ridged ??= ridgedSky(this.appalachian.ridges)
      this.back.material = this.ridged
      this.scene.environment = this.appalachian.panorama
      this.scene.fog = this.mist
    } else {
      this.back.material = this.alps
      this.scene.environment = this.maps.alps
      this.scene.fog = this.haze
    }
    this.setTime(this.hours)
  }
  setTime(hours: number) {
    this.hours = hours
    if (this.land === 'appalachian') return this.autumn(hours)
    const time = clamp(hours, 0, 2),
      k = Math.min(1, Math.floor(time)),
      a = palette[k],
      b = palette[k + 1],
      t = time - k
    const p = (start: number, end: number) => mix(start, end, t)
    this.night = smooth(0.45, 1.76, time)
    this.direction.set(0.89, p(k === 0 ? 0.88 : 0.32, k === 0 ? 0.32 : 0.93), 0.41).normalize()
    this.sun.color.setHex(a.sun).lerp(new Color(b.sun), t)
    this.sun.intensity = p(a.sunlight, b.sunlight)
    this.bounce.color.setHex(a.sky).lerp(new Color(b.sky), t)
    this.bounce.groundColor.setHex(a.ground).lerp(new Color(b.ground), t)
    this.bounce.intensity = p(a.fill, b.fill)
    this.waterLight
      .setHex(0xffffff)
      .lerp(new Color(0xffbc9a), Math.min(1, time))
      .lerp(new Color(0x35436a), Math.max(0, time - 1))
    this.haze.color.setHex(a.haze).lerp(new Color(b.haze), t)
    this.scene.environmentIntensity = p(a.ibl, b.ibl)
    this.renderer.toneMappingExposure = p(a.exposure, b.exposure)
    this.back.material.uniforms.day.value = time
  }
  private autumn(hours: number) {
    const time = clamp(hours, 0, 2)
    let k = 0
    while (k < autumn.length - 2 && time > autumn[k + 1].at) k++
    const a: Autumn = autumn[k],
      b: Autumn = autumn[k + 1]
    const t = (time - a.at) / (b.at - a.at)
    const p = (start: number, end: number) => mix(start, end, t)
    const c = (
      key: 'sun' | 'sky' | 'ground' | 'haze' | 'water' | 'zenith' | 'horizon' | 'away' | 'glow',
    ) => new Color(a[key]).lerp(new Color(b[key]), t)
    this.night = smooth(0.45, 1.76, time)
    this.direction.set(BEARING.x, p(a.rise, b.rise), BEARING.z).normalize()
    this.sun.color.copy(c('sun'))
    this.sun.intensity = p(a.sunlight, b.sunlight)
    this.bounce.color.copy(c('sky'))
    this.bounce.groundColor.copy(c('ground'))
    this.bounce.intensity = p(a.fill, b.fill)
    this.waterLight.copy(c('water'))
    this.haze.color.copy(c('haze'))
    this.mist.color.copy(this.haze.color)
    this.scene.environmentIntensity = p(a.ibl, b.ibl)
    this.exposure = p(a.exposure, b.exposure)
    this.renderer.toneMappingExposure = this.exposure
    this.shade
      .copy(this.bounce.color)
      .add(this.bounce.groundColor)
      .multiplyScalar(this.bounce.intensity / (2 * PI))
    this.shade.r += PANORAMA.r * this.scene.environmentIntensity
    this.shade.g += PANORAMA.g * this.scene.environmentIntensity
    this.shade.b += PANORAMA.b * this.scene.environmentIntensity
    const u = this.back.material.uniforms
    u.sun.value.copy(this.direction)
    u.zenith.value.copy(c('zenith'))
    u.horizon.value.copy(c('horizon'))
    u.away.value.copy(c('away'))
    u.glow.value.copy(c('glow'))
    const ridge = p(a.ridge, b.ridge)
    for (const [i, name] of ['ridgeA', 'ridgeB', 'ridgeC', 'ridgeD'].entries())
      u[name].value.setHex(RIDGES[i]).multiplyScalar(ridge)
    u.stars.value = max(time - 1, 0)
    u.hall.value = mix(1, 0.07, smooth(0.9, 1.7, time))
  }
  /** The sun's elevation in degrees above the horizon. */
  get elevation() {
    return (Math.asin(this.direction.y) * 180) / PI
  }
  setQuality(quality: Quality) {
    const size = quality === 'economy' ? 1024 : quality === 'studio' ? 4096 : 2048
    const sh = this.sun.shadow
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size)
      sh.map?.dispose()
      sh.map = null
    }
  }
  frame(center: Vector3, radius: number) {
    const sh = this.sun.shadow,
      cam = sh.camera
    const span = clamp(radius * 2.6, 115, 610)
    const snap = span / sh.mapSize.x
    this.sun.target.position.copy(center).divideScalar(snap).round().multiplyScalar(snap)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 350)
    if (Math.abs(cam.right - span / 2) > 1) {
      cam.left = cam.bottom = -span / 2
      cam.right = cam.top = span / 2
      cam.updateProjectionMatrix()
    }
    this.haze.density = mix(0.00203, 0.00019, smooth(90, 365, radius))
    // The mist starts just this side of the subject, so the near edge of the board stays clear
    // even when all of it is in view and the far side has cooled toward the ridges.
    // After dark it closes in, so the woods behind the subject fall back into the night.
    const wide = smooth(90, 420, radius)
    this.mist.near = radius * 0.64
    this.mist.far = this.mist.near + mix(mix(720, 760, wide), mix(230, 900, wide), this.night)
    // Seen whole, the board stands in a dim hall. There the air takes on the value of the forest
    // itself: distance cools and mutes the colours but never lays a pale veil over the shadows.
    this.mist.color.copy(this.haze.color).multiplyScalar(mix(1, 0.3, wide * (1 - this.night)))
    // The whole board by night is a longer exposure: its lamps are only points from up there.
    if (this.land === 'appalachian')
      this.renderer.toneMappingExposure = this.exposure * mix(1, 1.6, this.night * wide)
    this.back.material.uniforms.room.value = smooth(135, 240, radius)
  }
  dispose() {
    this.sun.shadow.dispose()
    this.back.geometry.dispose()
    this.alps.dispose()
    this.ridged?.dispose()
    this.appalachian?.ridges.dispose()
    this.appalachian?.panorama.dispose()
  }
}
