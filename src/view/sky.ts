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
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  type Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three'
import type { Field } from '../world/field.ts'
import { clamp, cos, fbm, max, mix, noise, PI, sin, smooth } from '../world/math.ts'
import type { Landscape } from '../world/types.ts'
import { type Quality, STARLIGHT } from './camera-film.ts'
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
/** Where the Appalachian sun stands by the compass, low enough to rake the bridge face. */
export const EVENING = { x: 0.89, z: 0.41 }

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

const GRADIENT = /* glsl */ `
  uniform sampler2D panorama;
  uniform vec3 sun,zenith,horizon,away,glow,ridgeA,ridgeB,ridgeC,ridgeD;
  vec4 skyline(float u){
    vec2 size=vec2(textureSize(panorama,0));
    float span=size.x-2.;
    float rows=ceil(${SAMPLES}./span);
    float sampleAt=mod(u*${SAMPLES}.-.5,${SAMPLES}.);
    float row=floor(sampleAt/span);
    vec2 at=vec2((sampleAt-row*span+1.5)/size.x,(row+.5)/size.y);
    float stepY=rows/size.y;
    return vec4(textureLod(panorama,at,0.).a,
      textureLod(panorama,at+vec2(0.,stepY),0.).a,
      textureLod(panorama,at+vec2(0.,2.*stepY),0.).a,
      textureLod(panorama,at+vec2(0.,3.*stepY),0.).a)*${((TOP * PI) / 180).toFixed(6)};
  }
  // Smooth noise that closes on itself after a whole number of cells round the horizon.
  float mottle(vec2 p,float wrap){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec4 q=vec4(mod(i.x,wrap),mod(i.x+1.,wrap),i.y,i.y+1.);
    vec4 h=fract(sin(q.xyxy*127.1+q.zzww*311.7)*43758.5453);
    return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
  }
  // A ridge in front of what lies behind it. Mist fills the valley to one level, whatever
  // the crest does above it, so each layer separates from the next by value as well as hue.
  vec3 layer(vec3 c,float y,float crest,float top,vec3 tone,vec3 mist,float aa){
    float inside=1.-smoothstep(crest-aa,crest+aa,y);
    float fog=1.-smoothstep(top-.036,top+.006,y);
    return mix(c,mix(tone,mist,fog*.4),inside);
  }
  // A ridge never outshines the sky behind it, or it would glow once the sun has gone.
  vec3 below(vec3 tone,vec3 rim,float share){
    const vec3 LIGHT=vec3(.2126,.7152,.0722);
    return tone*min(1.,share*dot(rim,LIGHT)/max(1e-4,dot(tone,LIGHT)));
  }
  // The backs of old, worn hills: a few broad swells round the horizon, from -1 to 1.
  float knolls(float u,float k){
    float a=u*6.28318531;
    return .4*sin(a*9.+k)+.33*sin(a*21.+2.3*k+.9*sin(a*8.+k))+.19*sin(a*47.-1.7*k+.8*sin(a*13.))+.08*sin(a*113.+k);
  }
  vec3 heavens(vec3 d,float u,float aa,vec4 crest){
    vec2 flat2=normalize(d.xz+vec2(1e-5));
    float toward=.5+.5*dot(flat2,normalize(sun.xz+vec2(1e-5)));
    vec3 rim=mix(away,horizon,toward*toward);
    vec3 c=mix(rim,zenith,pow(smoothstep(0.,.6,max(d.y,0.)),.55));
    float halo=max(0.,dot(d,sun));
    c+=glow*(.55*pow(halo,8.)+1.2*pow(halo,90.));
    // Woods seen from miles off: broad spurs that catch the light and the hollows between them,
    // with a grain of crowns only where the lens is long enough to part them.
    // Open sky, above every crest, needs none of it.
    if(d.y>.092) return c;
    float spur=mottle(vec2(u*150.+d.y*34.,d.y*11.),150.);
    float hollow=mottle(vec2(u*420.-d.y*52.,d.y*46.),420.);
    float fine=1.-smoothstep(.0007,.002,aa);
    float grain=fine>0.?mottle(vec2(u*2600.,d.y*414.),2600.)-.5:0.;
    float wood=.86+.17*spur+.11*hollow+.09*grain*fine;
    c=layer(c,d.y,crest.w,.07,below(ridgeD,rim,.92),rim,aa);
    c=layer(c,d.y,crest.z,.058,below(ridgeC,rim,.76)*mix(1.,wood,.35),rim,aa);
    c=layer(c,d.y,crest.y,.047,below(ridgeB,rim,.6)*mix(1.,wood,.6),rim,aa);
    c=layer(c,d.y,crest.x,.036,below(ridgeA,rim,.44)*wood,rim*.9,aa);
    // Below the horizon the hills come nearer: long rounded backs under forest, blue with the air
    // before them, each darker than the one behind and with mist lying between. The last of them
    // sink into the haze of the valley, which goes on down to the foot of the picture.
    vec3 blue=mix(rim,away,.8)*vec3(.92,.98,1.09),slate=ridgeA*vec3(.86,.98,1.1),valley=blue*.3;
    float soft=aa*2.+.0011;
    c=layer(c,d.y,knolls(u,1.3)*.011-.03,-.022,below(slate,rim,.37)*wood,blue*.56,soft);
    c=layer(c,d.y,knolls(u,4.1)*.015-.082,-.068,below(slate,rim,.29)*wood,blue*.45,soft);
    c=layer(c,d.y,knolls(u,8.6)*.02-.15,-.132,below(slate,rim,.21)*wood,valley,soft);
    c=mix(c,valley*(.8+.2*wood),.8*smoothstep(.17,.42,-d.y));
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

/**
 * The gallery the layout stands in, in the board's own metres, 87 of which are one of the
 * room's: a dark oak floor in planks, the closed cabinet that carries the board, and the light
 * of the hour raking in low from the sun's side with the table's long shadow across it. The
 * ridges are painted on the curved wall behind, which dims toward its foot.
 * `table` holds half the board's width and depth, the foot of its fascia and the floor.
 */
const GALLERY = /* glsl */ `
  uniform vec4 table;
  // How far off the painted wall is along the floor, and the height where the ray meets it.
  vec2 wall(vec3 d){
    vec2 eye=cameraPosition.xz;
    float run=length(d.xz)+1e-5,b=dot(eye,d.xz)/run;
    float radius=max(1050.,length(eye)+260.);
    float far=sqrt(max(0.,b*b+radius*radius-dot(eye,eye)))-b;
    return vec2(far,cameraPosition.y+d.y/run*far);
  }
  vec3 gallery(vec3 d,float angle){
    vec3 eye=cameraPosition;
    float stands=table.z-table.w;
    vec3 a=(vec3(-table.x,table.w,-table.y)-eye)/d;
    vec3 b=(vec3(table.xz,table.y)-eye)/d;
    vec3 enter=min(a,b),leave=max(a,b);
    float near=max(enter.x,max(enter.y,enter.z));
    if(near>0.&&near<min(leave.x,min(leave.y,leave.z))){
      // Panelled doors over a toe recess, in the shadow of the fascia at the top.
      vec3 p=eye+d*near;
      bool side=enter.x>enter.z;
      float light=max(0.,side?-sign(d.x)*sun.x:-sign(d.z)*sun.z);
      float px=near*angle;
      vec2 q=vec2(side?p.z:p.x,p.y-table.w);
      q.x=26.-abs(mod(q.x,52.)-26.);
      float frame=min(q.x-5.,min(q.y-13.,stands-6.-q.y));
      float tone=mix(1.,.72,smoothstep(-px,px,frame));
      tone*=1.-.7*(1.-smoothstep(.2,.2+px,q.x));
      tone*=mix(.3,1.,smoothstep(7.-px,7.+px,q.y))*mix(1.,.45,smoothstep(stands-14.,stands,q.y));
      return vec3(.062,.052,.043)*tone*(.3+1.1*light);
    }
    float far=(table.w-eye.y)/min(d.y,-.001);
    vec2 p=eye.xz+d.xz*far;
    float px=far*angle;
    float row=p.x/8.,lane=floor(row);
    float run=p.y/230.+7.*scatter(vec2(lane,3.7)).x;
    float tone=.86+.28*scatter(vec2(lane,floor(run))).y;
    vec2 joint=(.5-abs(fract(vec2(row,run))-.5))*vec2(8.,230.);
    vec2 seam=(1.-smoothstep(vec2(.1),vec2(.1)+px*vec2(1.,1.7),joint))*min(1.,.3/px);
    tone*=1.-.75*max(seam.x,seam.y);
    tone*=1.+.1*sin(p.x*.023+2.*sin(p.y*.011));
    // How far along the light a point lies behind the table, and how much of the table it meets.
    vec2 way=normalize(sun.xz);
    vec2 u=(-table.xy-p)/way,w=(table.xy-p)/way;
    float front=max(0.,max(min(u.x,w.x),min(u.y,w.y))),behind=min(max(u.x,w.x),max(u.y,w.y));
    float soft=9.+.3*front,reach=(stands+16.)*length(sun.xz)/max(sun.y,.05);
    float shadow=smoothstep(-soft,soft,behind-front)*(1.-smoothstep(reach*.75,reach*1.15,front));
    vec2 past=max(abs(p)-table.xy,0.);
    float gap=length(past);
    // The lamps of the hall are trained on the table, so the floor sinks into the dark round it.
    float pool=exp(-gap*gap/38000.);
    vec3 light=vec3(1.,.78,.57)*.62*(1.-shadow)+vec3(.13,.15,.17);
    return vec3(.088,.062,.043)*tone*light*pool*mix(.3,1.,smoothstep(0.,46.,gap))+vec3(.0045,.005,.0053);
  }`

/** The Appalachian backdrop: a gradient sky over four hazy ridges, with no photograph. */
function ridgedSky(panorama: Texture) {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      panorama: { value: panorama },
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
      table: { value: new Vector4(320, 220, -20, -80) },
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
    ${GALLERY}
    void main(){
     vec3 d=normalize(dir);
     vec2 uv=equirectUv(d);
     vec4 crest=skyline(uv.x);
     vec3 c=heavens(d,uv.x,max(fwidth(d.y),1e-4),crest);
     float pixel=max(length(dFdx(d)),length(dFdy(d))),star=0.;
     if(stars>0.){
       float top=max(max(crest.x,crest.y),max(crest.z,crest.w));
       star=starlight(d,pixel)*stars*smoothstep(top,top+.12,d.y);
     }
     // The museum hall round the table darkens with the hour, so the lamps on the table show.
     vec2 back=wall(d);
     float blur=back.x*pixel;
     vec2 off=abs(cameraPosition.xz)-table.xy;
     // Among the hills the painting is the world. The hall shows once the lens stands back from the
     // table or leaves it.
     float indoors=max(room,smoothstep(0.,30.,max(off.x,off.y)));
     c*=mix(1.,.55,smoothstep(.3,.8,-d.y));
     float dim=mix(1.,mix(.24,1.,smoothstep(table.w-40.,table.w+280.,back.y)),indoors);
     float floored=indoors*(1.-smoothstep(-blur,blur,back.y-table.w));
     star*=dim*(1.-floored);
     // The foot of the wall and the floor before it are lost in the same blue dusk, so no edge
     // shows where they meet and the board does not seem to stand on a disc.
     vec3 dusk=mix(away,horizon,.12)*vec3(.07,.078,.092);
     c=mix(c*dim,dusk,indoors*(1.-smoothstep(0.,250.,back.y-table.w)))*(1.-floored)+${STARLIGHT}*star;
     if(floored>0.){
       float foot=(cameraPosition.y-table.w)/max(-d.y,.001)*length(d.xz);
       c+=mix(gallery(d,pixel)*hall,dusk,1.-smoothstep(0.,820.,back.x-foot))*floored;
     }
     // The lens spreads everything out of focus but a star, so tell it how bright the star is.
     gl_FragColor=vec4(c,1.-star);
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
  const sun = v(EVENING.x, key.rise, EVENING.z).normalize()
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
  // Image-based light and the river read RGB. Store the four silhouette lookup tables
  // in the otherwise unused alpha, with a wrapped guard texel at each end of a row.
  const span = width - 2
  const rows = Math.ceil(n / span)
  for (const [k, crest] of crests.entries())
    for (let row = 0; row < rows; row++)
      for (let i = 0; i < width; i++) {
        const sample = crest[(row * span + i - 1 + n) % n]
        data[((k * rows + row) * width + i) * 4 + 3] = Math.round((sample / TOP) * 255)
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
  /** Where that haze begins to take the colour from far woods, where it is done, and how much. */
  readonly air = v()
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
  private appalachian?: DataTexture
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
  setLand(land: Landscape, field?: Field) {
    const previous = this.scene.environment
    const sky = this.back.material
    this.land = land
    if (land === 'appalachian') {
      this.appalachian ??= ridgePanorama()
      this.ridged ??= ridgedSky(this.appalachian)
      this.back.material = this.ridged
      if (field) {
        const { width, depth } = field.layout
        const foot = field.floor - 10
        this.ridged.uniforms.table.value.set(width / 2 - 4, depth / 2 - 4, foot, foot - 58)
      }
      this.scene.environment = this.appalachian
      this.scene.fog = this.mist
    } else {
      this.back.material = this.alps
      this.scene.environment = this.maps.alps
      this.scene.fog = this.haze
    }
    // Retire the previous upload and Three's cached lighting convolved from it. Its source
    // pixels stay here, so returning to that land can render again without another load.
    if (previous !== this.scene.environment) previous?.dispose()
    // And the sky that is no longer drawn lets its shader program go until it is wanted again.
    if (sky !== this.back.material) sky.dispose()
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
    this.direction.set(EVENING.x, p(a.rise, b.rise), EVENING.z).normalize()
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
  /** A brisk picture draws the scene with fewer lines, which show no more than the smaller map holds. */
  setQuality(quality: Quality, brisk = false) {
    const size = quality === 'economy' || brisk ? 1024 : quality === 'studio' ? 4096 : 2048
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
    this.mist.far = this.mist.near + mix(mix(720, 2600, wide), mix(230, 900, wide), this.night)
    // Seen whole, the board stands in a dim hall. There the air takes on the value of the forest
    // itself: distance cools and mutes the colours but never lays a pale veil over the shadows.
    this.mist.color.copy(this.haze.color).multiplyScalar(mix(1, 0.4, wide * (1 - this.night)))
    const muted = max(120, radius * 0.9)
    // The board seen whole is the subject, so its far hills keep nearly all of their autumn.
    const taken = mix(0.62, 0.1, wide)
    this.air.set(muted, muted + max(340, radius * 0.35), taken * (1 - this.night))
    // The whole board by night is a longer exposure: its lamps are only points from up there.
    if (this.land === 'appalachian')
      this.renderer.toneMappingExposure = this.exposure * mix(1, mix(1.22, 1.6, this.night), wide)
    this.back.material.uniforms.room.value = smooth(135, 240, radius)
  }
  dispose() {
    this.sun.shadow.dispose()
    this.back.geometry.dispose()
    this.alps.dispose()
    this.ridged?.dispose()
    this.appalachian?.dispose()
  }
}
