import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  InstancedMesh,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  MultiplyBlending,
  type Object3D,
  RedFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
} from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { contactShadows, type Field } from '../world/field.ts'
import { abs, clamp, hypot, max, min, noise, random, smooth } from '../world/math.ts'
import type { Kind } from '../world/types.ts'
import type { Maps } from './materials.ts'
import { addMesh, Batch, material, Surface, v } from './parts.ts'

function soil(maps: Maps, winter: boolean) {
  const mat = material({ roughness: 0.98, vertexColors: true })
  mat.customProgramCacheKey = () => (winter ? 'turf-frost' : 'turf')
  mat.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, {
      stone: { value: maps.rock },
      stoneN: { value: maps['rock-n'] },
      sward: { value: maps.grass },
      mixedSoil: { value: maps.scrub },
      gravel: { value: maps.ballast },
      winter: { value: winter ? 1 : 0 },
    })
    program.vertexShader =
      `
  attribute float pavement; varying float paved; attribute vec3 ground; varying vec3 localPosition; varying vec3 gradient; varying vec3 mask;
  ` +
      program.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    localPosition=position; gradient=normal; mask=ground; paved=pavement;
  `,
      )
    program.fragmentShader =
      `
   varying vec3 localPosition; varying vec3 gradient; varying vec3 mask;
   varying float paved; uniform sampler2D stone, stoneN, sward, mixedSoil, gravel;
   uniform float winter;
  ` +
      program.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
    vec3 g=normalize(gradient);
    vec3 wh=pow(abs(g),vec3(4.));
    wh/=max(.001,wh.x+wh.y+wh.z);
    vec3 p=localPosition;
    vec2 st=p.xz;
    vec3 tufts=texture2D(sward,st*.215).rgb;
    vec3 scrub=texture2D(mixedSoil,st*.084).rgb;
    vec3 broad=texture2D(mixedSoil,mat2(.008,.012,-.012,.008)*st).rgb;
    vec3 tint=mix(vec3(.64,.79,.62),vec3(1.5,1.21,.91),mask.x);
    vec3 grass=mix(tufts*vec3(1.3,1.2,1.14),scrub*vec3(.63,.68,.53),clamp(.26+2.*(broad.r-.31)+mask.x*.38,.0,.76))*tint;
    vec2 tx=p.zy*vec2(.063,.077)+p.x*.008;
    vec2 ty=(p.xz+p.y*.18)*.085;
    vec2 tz=p.xy*vec2(.063,.077)+p.z*.008;
    vec3 rock=(texture2D(stone,tx).rgb*wh.x+texture2D(stone,ty).rgb*wh.y+texture2D(stone,tz).rgb*wh.z);
    rock*=vec3(1.84,1.81,1.91)*(.78+.5*scrub.r+mask.x*.13);
    float stoneWeight=1.-smoothstep(.56,.85,g.y+(scrub.g-.35)*.62);
    stoneWeight=max(stoneWeight,smoothstep(45.,67.,p.y+scrub.r*9.));
    float shore=1.-smoothstep(.5,3.8,p.y+tufts.g*2.);
    vec3 grit=texture2D(gravel,st*.26).rgb;
    vec3 layer=mix(grass,rock,stoneWeight);
    layer=mix(layer,grit*vec3(1.35,1.42,1.54),shore);
    layer=mix(layer,grit*vec3(1.73,1.64,1.45),mask.y*.77);
    layer=mix(layer,(grit+scrub*.4)*vec3(1.07,.95,.84),mask.z*.78);
    float frost=max(winter,smoothstep(74.,88.,p.y+scrub.r*10.));
    layer=mix(layer,vec3(.73,.82,.9)*(.8+scrub.g*.36),frost*smoothstep(.32,.88,g.y+tufts.g*.25)*(1.-mask.y*.8));
    float lane=smoothstep(.16,.81,paved+.42*(scrub.r-.31));
    layer=mix(layer,(vec3(.195,.167,.14)+grit*.52)*mix(.86,1.1,broad.r),lane*(1.-.9*mask.y));
    diffuseColor.rgb*=layer;
  `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    vec3 bumpX=texture2D(stoneN,tx).rgb*2.-1.;
    vec3 bumpY=texture2D(stoneN,ty).rgb*2.-1.;
    vec3 bumpZ=texture2D(stoneN,tz).rgb*2.-1.;
    vec3 roughFace=vec3(0.,bumpX.y,bumpX.x)*wh.x+vec3(bumpY.x,0.,bumpY.y)*wh.y+vec3(bumpZ.xy,0.)*wh.z;
    normal=normalize(normal+mat3(viewMatrix)*roughFace*(.18+stoneWeight*.83));
  `,
        )
  }
  return mat
}

/** An sRGB palette value as a linear GLSL colour, so section 4.1 values stay readable here. */
function rgb(hex: number, scale = 1) {
  const c = new Color(hex).multiplyScalar(scale)
  return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`
}

/** The rock beds are tabulated by height in this band, one texel every 5 cm. */
export const STRATA = { base: -30, step: 0.05, size: 4096 } as const
/** A sandstone bed and the shale parting that sits on it, in metres of band height. */
export type Bed = { bottom: number; top: number; tone: number; parting: number }

/**
 * The rock column under Appalachian land, repeatable from the layout's seed (plan 4.2). Beds
 * are 0.4–1.6 m thick and come in packages of thin or thick beds, as on the Sideling Hill cut,
 * each capped by a 0.10–0.20 m shale parting. Tone runs buff to tan within a package, with
 * the odd rust-stained or grey silty bed.
 */
export function strata(seed: number): Bed[] {
  const rng = random(Math.imul(seed, 2654435761) ^ 0x51ab)
  const beds: Bed[] = []
  const end = STRATA.base + STRATA.step * STRATA.size
  let y = STRATA.base,
    mean = 1,
    left = 0,
    tone = 0.5
  while (y < end) {
    if (left-- <= 0) {
      mean = 0.5 + 0.95 * rng()
      left = 2 + Math.floor(rng() * 6)
      tone = 0.2 + 0.6 * rng()
    }
    const thickness = clamp(mean * (0.7 + 0.6 * rng()), 0.4, 1.6)
    const parting = 0.1 + 0.1 * rng()
    const roll = rng()
    const shade =
      roll < 0.07
        ? 0.88 + 0.12 * rng()
        : roll < 0.14
          ? 0.1 * rng()
          : clamp(tone + 0.3 * (rng() - 0.5), 0.13, 0.85)
    beds.push({ bottom: y, top: y + thickness, tone: shade, parting })
    y += thickness + parting
  }
  return beds
}

/**
 * The bed table as a texture the ground shader reads by band height. Red is the bed's tone,
 * green the recessed shale, blue the tilt of the surface (ledge tops face up, the undersides
 * of the beds above face down) and alpha the depth below the parting above, for seep stains.
 */
export function strataMap(beds: Bed[]) {
  const { base, step, size } = STRATA
  const data = new Uint8Array(size * 4)
  // How far the face stands back. Each bed is a rounded slab, undercut at its foot and rounded
  // over at its top, and the shale parting above it is recessed further still.
  const relief = (h: number, bed: Bed) => {
    const t = bed.top - bed.bottom
    if (h < bed.top) {
      const mid = ((h - bed.bottom) / t) * 2 - 1
      const foot = (1 - smooth(0, 0.22, h - bed.bottom)) ** 1.5
      const brow = (1 - smooth(0, 0.16, bed.top - h)) ** 2
      return -0.09 * foot - 0.07 * brow - 0.04 * mid ** 4
    }
    const into = h - bed.top
    return mix3(
      -0.11,
      -0.16,
      -0.13,
      smooth(0, 0.04, into),
      smooth(bed.parting - 0.04, bed.parting, into),
    )
  }
  let k = 0
  const find = (h: number) => {
    while (k < beds.length - 1 && h >= beds[k].top + beds[k].parting) k++
    return beds[k]
  }
  for (let i = 0; i < size; i++) {
    const h = base + (i + 0.5) * step
    const bed = find(h)
    const half = step / 2
    const tilt = clamp(-(relief(h + half, bed) - relief(h - half, bed)) / step)
    const down = clamp(-(relief(h - half, bed) - relief(h + half, bed)) / step)
    const shale =
      smooth(bed.top, bed.top + 0.03, h) *
      (1 - smooth(bed.top + bed.parting - 0.03, bed.top + bed.parting, h))
    const o = i * 4
    data[o] = Math.round(bed.tone * 255)
    data[o + 1] = Math.round(shale * 255)
    data[o + 2] = Math.round((0.5 + 0.5 * (tilt - down)) * 255)
    data[o + 3] = Math.round(clamp((bed.top - h) / 1.6) * 255)
  }
  const tex = new DataTexture(data, size, 1)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}
function mix3(a: number, b: number, c: number, s: number, t: number) {
  return a + (b - a) * s + (c - b) * t
}

const LUMA = 'vec3(.2126,.7152,.0722)'
/**
 * Appalachian ground: dry tawny grass in clearings, leaf litter thickening under the trees,
 * moss in damp shade, clay lanes and coal dust by the tipple. Steep faces and cuts show
 * bedded sandstone from `strata`, with lit ledges over recessed shale, joints, seep stains and
 * one coal seam near the tipple. River bars of cobbles and a dark wet band line the water.
 */
function hollowGround(maps: Maps, seed: number) {
  const beds = strataMap(strata(seed))
  const seam = new Vector4()
  const mat = material({ roughness: 0.98, vertexColors: true })
  mat.customProgramCacheKey = () => 'turf-appalachian'
  mat.addEventListener('dispose', () => beds.dispose())
  mat.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, {
      stone: { value: maps.rock },
      stoneN: { value: maps['rock-n'] },
      sward: { value: maps.grass },
      mixedSoil: { value: maps.scrub },
      gravel: { value: maps.ballast },
      beds: { value: beds },
      seam: { value: seam },
    })
    program.vertexShader =
      `
  attribute float pavement; varying float paved; attribute vec3 ground; attribute vec2 duff;
  varying vec3 localPosition; varying vec3 gradient; varying vec3 mask; varying vec2 litter;
  ` +
      program.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    localPosition=position; gradient=normal; mask=ground; paved=pavement; litter=duff;
  `,
      )
    program.fragmentShader =
      `
   varying vec3 localPosition; varying vec3 gradient; varying vec3 mask; varying vec2 litter;
   varying float paved; uniform sampler2D stone, stoneN, sward, mixedSoil, gravel, beds;
   uniform vec4 seam;
   // Smooth, aperiodic undulation from a few incommensurate sines. The soil maps are projected
   // onto the ground plane, so on a cliff they would stretch into streaks; sines cost far less
   // than hashed noise on a phone.
   float swell(vec3 p,float k){
    return .5+.25*(sin(p.x*k+p.z*k*.55+p.y*k*.3+1.7*sin(p.z*k*.74+p.y*k*.4))+sin(p.z*k*.93-p.x*k*.36+1.3*sin(p.x*k*.61-p.y*k*.5)));
   }
  ` +
      program.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
    vec3 g=normalize(gradient);
    vec3 wh=pow(abs(g),vec3(4.));
    wh/=max(.001,wh.x+wh.y+wh.z);
    vec3 p=localPosition;
    vec2 st=p.xz;
    vec3 tufts=texture2D(sward,st*.215).rgb;
    // The soil maps arrive as linear colour. Their square roots spread evenly about one half,
    // which makes them usable as noise.
    vec3 scrub=sqrt(texture2D(mixedSoil,st*.084).rgb);
    vec3 broad=sqrt(texture2D(mixedSoil,mat2(.008,.012,-.012,.008)*st).rgb);
    float grain=dot(tufts,${LUMA})/.13;
    float patchy=dot(scrub*scrub,${LUMA})/.28;
    // Dry, tawny grass in the clearings. It greens only in damp hollows.
    vec3 sod=mix(${rgb(0x9a8a4f, 1.12)},${rgb(0xb8a066, 1.12)},clamp(grain-.75,0.,1.))*(.6+.4*grain);
    sod=mix(sod,${rgb(0x6f7a3a)}*(.62+.38*grain),smoothstep(.62,.84,broad.g+mask.x*.1)*.35);
    // Leaf litter thickens under the crowns, reds and browns over darker humus.
    vec3 leaves=mix(${rgb(0x8a5a2b)},${rgb(0xa4662f)},smoothstep(.3,.7,scrub.r)*.7)*(.62+.42*patchy);
    leaves=mix(leaves,${rgb(0x5a3d22)},(1.-smoothstep(.3,.65,grain))*.45);
    float fallen=clamp(litter.x*1.2+(broad.r-.5)*.6,0.,1.);
    vec3 soilTone=mix(sod,leaves,smoothstep(.12,.7,fallen));
    // Moss in damp shade: slopes turned from the sun, and the banks of the stream.
    float shady=(1.-smoothstep(-.55,.15,dot(g.xz,vec2(.908,.418))))*(1.-g.y*.3);
    float damp=max(1.-smoothstep(.6,3.6,p.y),shady*.7);
    soilTone=mix(soilTone,${rgb(0x4f5a32)}*(.66+.44*grain),damp*smoothstep(.42,.72,scrub.g)*.6);

    vec2 tx=p.zy*vec2(.063,.077)+p.x*.008;
    vec2 ty=(p.xz+p.y*.18)*.085;
    vec2 tz=p.xy*vec2(.063,.077)+p.z*.008;
    vec3 rockTex=texture2D(stone,tx).rgb*wh.x+texture2D(stone,ty).rgb*wh.y+texture2D(stone,tz).rgb*wh.z;
    float detail=dot(rockTex,${LUMA})/.073;
    float stoneWeight=1.-smoothstep(.7,.86,g.y+(scrub.g-.55)*.42);
    // Rock costs work only where rock shows, which on a forested board is a small share of it.
    vec3 sand=soilTone;
    float tilt=0.,present=0.,joint=0.,block=.5,groove=0.;
    if(stoneWeight>.001){
      // Bedded sandstone by band height. The beds dip no more than 4 degrees and undulate a
      // little, so they are never level ruled lines.
      // A face turned along x reads its joints and stains along z, and the other way round.
      // Both are worked out and blended, so nothing jumps where the face turns.
      float side=smoothstep(.25,.75,wh.x/max(wh.x+wh.z,.001));
      float wob=swell(p,.031);
      float wav=swell(p+7.3,.37);
      float b=p.y+.04*p.x+(wob-.5)*.9+(wav-.5)*.14;
      float u=(b-(${STRATA.base.toFixed(1)}))/${(STRATA.step * STRATA.size).toFixed(2)};
      vec4 bed=textureLod(beds,vec2(u,.5),0.);
      // Each bed's own identity, unfiltered, so its joints never flicker where two beds meet.
      float id=texelFetch(beds,ivec2(clamp(u*${STRATA.size}.,0.,${STRATA.size - 1}.),0),0).r;
      float gap=mix(.3,1.,fract(id*71.3))*smoothstep(.3,.62,swell(vec3(p.x,id*97.,p.z),.07));
      tilt=(bed.b*2.-1.)*mix(.35,1.,gap);
      sand=mix(${rgb(0xc2a57a)},${rgb(0xa88760)},smoothstep(.13,.85,bed.r));
      sand=mix(sand,${rgb(0x9a6a45)},smoothstep(.86,.97,bed.r)*.8);
      sand=mix(sand,${rgb(0x8c867a)},(1.-smoothstep(.03,.12,bed.r)));
      // A little greyer than the palette, so the warm key light lands on buff, not orange.
      sand=mix(vec3(dot(sand,${LUMA})),sand,.8)*mix(1.,detail,.75)*(.9+.2*broad.b);
      // Blocky joints at right angles to the bedding, offset from one bed to the next. Massive
      // beds show none.
      float spacing=1.6+2.2*fract(id*57.13);
      vec2 cells=(vec2(p.x,p.z)+(wav-.5)*.5)/spacing+fract(id*93.71)*5.;
      vec2 seams=min(fract(cells),1.-fract(cells))*spacing;
      vec2 joints=1.-smoothstep(.01,.045,seams);
      present=(1.-bed.g)*step(.38,fract(id*31.7));
      joint=mix(joints.x,joints.y,side)*present;
      // Neighbouring blocks stand a little proud or back of each other and weather differently.
      vec2 blocks=floor(cells);
      block=mix(fract(sin(blocks.x*12.9898+id*78.23)*43758.55),fract(sin(blocks.y*12.9898+id*78.23)*43758.55),side);
      groove=mix(sign(fract(cells.x)-.5)*joints.x,sign(fract(cells.y)-.5)*joints.y,side)*present;
      // Rust and dark seep stains run down from the partings.
      float lod=clamp(log2(length(vViewPosition)*.2),1.,7.);
      float streak=sqrt(mix(textureLod(mixedSoil,vec2(p.x*.55,b*.035),lod).g,textureLod(mixedSoil,vec2(p.z*.55,b*.035),lod).g,side));
      float drip=smoothstep(.55,.82,streak)*(1.-smoothstep(.0,.25+.45*streak,bed.a*1.6));
      sand=mix(sand,mix(${rgb(0x9a6a45, 0.8)},${rgb(0x3a3226)},smoothstep(.4,.7,broad.r)),drip*.7);
      // Recessed shale partings that pinch and swell and close up in places, some deep and
      // some tight, and the one coal seam that crops out by the tipple.
      float shale=smoothstep(.12,.88,bed.g+(wob-.5)*.5)*gap;
      sand=mix(sand,${rgb(0x6f655a)}*(.85+.3*detail),shale);
      float coal=seam.z>0.?(1.-smoothstep(.11,.17,abs(b-seam.w)))*(1.-smoothstep(seam.z*.55,seam.z,distance(p.xz,seam.xy))):0.;
      sand=mix(sand,${rgb(0x2a2725)}*(.8+.5*detail),coal);
      sand*=(1.-.3*max(shale,coal*.6))*(1.-.35*joint)*(1.-.32*(1.-smoothstep(-.9,0.,tilt)))*(.92+.16*block*present);
      // Moss and leaf litter collect on the ledges.
      float ledge=smoothstep(.2,.7,tilt)*smoothstep(.35,.6,scrub.g+detail*.1);
      sand=mix(sand,mix(${rgb(0x4f5a32)},${rgb(0x7a5230)},smoothstep(.4,.6,broad.r)),ledge*.75);
    }
    vec3 layer=mix(soilTone,sand,stoneWeight);

    // Grey-brown cobble bars at the water, a dark wet band at the waterline and the bed below.
    vec3 grit=texture2D(gravel,st*.26).rgb/.068;
    float bar=(1.-smoothstep(.4,2.2,p.y+tufts.g*1.2))*(1.-stoneWeight*.7);
    layer=mix(layer,grit*${rgb(0x8a8070)},bar);
    float wetness=(1.-smoothstep(.06,.42+.18*scrub.r,p.y))*smoothstep(-.6,-.15,p.y);
    float sunk=1.-smoothstep(-.4,-.05,p.y);
    layer=mix(layer,mix(layer,grit*${rgb(0x4a4434)},.6),sunk);
    layer*=1.-.48*max(wetness,sunk);
    // Cinders along the track, trodden earth on building sites, clay lanes, coal dust.
    layer=mix(layer,grit*${rgb(0x6e665c)},mask.y*.8);
    layer=mix(layer,mix(${rgb(0x7a6248)},grit*${rgb(0x6e665c)},.35)*(.8+.3*patchy),mask.z*.8);
    float lane=smoothstep(.16,.81,paved+.42*(scrub.r-.55));
    layer=mix(layer,${rgb(0xa0704a)}*(.72+.36*patchy)*mix(.9,1.08,broad.r),lane*(1.-.9*mask.y));
    layer=mix(layer,${rgb(0x2b2826)}*(.8+.4*grain),clamp(litter.y*(.75+.5*scrub.g),0.,1.)*(1.-stoneWeight*.5));
    diffuseColor.rgb*=layer;
  `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.34,wetness);
  `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    vec3 bumpX=texture2D(stoneN,tx).rgb*2.-1.;
    vec3 bumpY=texture2D(stoneN,ty).rgb*2.-1.;
    vec3 bumpZ=texture2D(stoneN,tz).rgb*2.-1.;
    vec3 roughFace=vec3(0.,bumpX.y,bumpX.x)*wh.x+vec3(bumpY.x,0.,bumpY.y)*wh.y+vec3(bumpZ.xy,0.)*wh.z;
    // Bend the face along the bedding: ledges tip up into the light, undersides tip down.
    vec3 upFace=normalize(vec3(0.,1.,0.)-g*g.y+vec3(0.,.001,0.));
    vec3 acrossFace=normalize(cross(upFace,g)+vec3(.001,0.,0.));
    vec3 relief=(upFace*(tilt*.75+(block-.5)*.18*present)+acrossFace*(groove*.45+(block-.5)*.14*present))*stoneWeight;
    normal=normalize(normal+mat3(viewMatrix)*(roughFace*(.16+stoneWeight*.85)+relief));
  `,
        )
  }
  return { material: mat, seam }
}

/** Crown radius in metres at scale 1, for leaf litter under each tree. */
const CROWNS: Partial<Record<Kind, number>> = {
  oak: 6,
  maple: 5,
  poplar: 4.5,
  pine: 4,
  larch: 3.5,
  birch: 4,
  laurel: 2.6,
  shrub: 2.2,
}
/** How far coal dust drifts from a tipple or a coal pile. */
const DUST: Partial<Record<Kind, number>> = { tipple: 30, coalpile: 8 }

/** Paint leaf litter under every crown and coal dust around the tipple onto the ground grid. */
function litter(field: Field, duff: Float32BufferAttribute) {
  const data = duff.array as Float32Array
  data.fill(0)
  for (const piece of field.layout.pieces) {
    const crown = (CROWNS[piece.kind] ?? 0) * piece.scale * 1.3
    if (crown)
      field.each(piece.x, piece.z, crown, (i, dx, dz) => {
        const f = smooth(crown, crown * 0.1, hypot(dx, dz)) * 0.6
        data[i * 2] += f - data[i * 2] * f
      })
    const dust = (DUST[piece.kind] ?? 0) * (piece.kind === 'coalpile' ? piece.scale : 1)
    if (dust)
      field.each(piece.x, piece.z, dust, (i, dx, dz) => {
        const f = smooth(dust, dust * 0.2, hypot(dx, dz)) * (0.6 + 0.4 * noise(dx * 0.3, dz * 0.3))
        data[i * 2 + 1] = max(data[i * 2 + 1], f)
      })
  }
  duff.needsUpdate = true
}

/** The coal seam crops out 3.5 m above the first tipple's ground, within 70 m of it. */
function seamAt(field: Field) {
  const tipple = field.layout.pieces.find((p) => p.kind === 'tipple')
  if (!tipple) return new Vector4()
  const y = field.at(tipple.x, tipple.z) + 3.5
  return new Vector4(tipple.x, tipple.z, 70, y + 0.04 * tipple.x)
}

/** Indexed terrain. The CPU grid also bakes soft contact shading and soil variation. */
export function topography(field: Field, maps: Maps) {
  const group = new Group()
  const { width: w, depth: d } = field.layout
  const winter = field.layout.land === 'winter'
  const appalachian = field.layout.land === 'appalachian'
  const { heights, portal, stride } = field
  const n = heights.length
  const points = new Float32Array(n * 3),
    colors = new Float32BufferAttribute(n * 3, 3),
    ambient = new Float32Array(n),
    masks = new Float32Array(n * 3)
  const faces: number[] = []
  const waterIndices: number[] = []
  const reaches: Box3[] = []
  const waterPositions = new Float32Array(n * 3)
  const depths = new Float32Array(n)
  for (let j = 0; j <= d; j++) {
    const z = j - d / 2
    const reach = new Box3()
    for (let i = 0; i <= w; i++) {
      const x = i - w / 2
      const idx = j * stride + i
      const y = heights[idx]
      const p = idx * 3
      points[p] = waterPositions[p] = x
      points[p + 1] = y
      points[p + 2] = waterPositions[p + 2] = z
      depths[idx] = y
      let occ = 0
      for (const step of [2, 6, 14]) {
        const nx = idx - min(step, i),
          px = idx + min(step, w - i),
          nz = idx - min(step, j) * stride,
          pz = idx + min(step, d - j) * stride
        const delta = (heights[nx] + heights[px] + heights[nz] + heights[pz] - 4 * y) / step
        occ += clamp(delta * 0.24, 0, 0.19)
      }
      ambient[idx] = (1 - occ) * (0.93 + noise(x * 0.52, z * 0.52) * 0.1)
      masks[p] = clamp(0.54 + 0.5 * noise(x * 0.027, z * 0.027) + 0.21 * noise(x * 0.19, z * 0.19))
      masks[p + 1] = field.road[idx]
      masks[p + 2] = field.site[idx]
      if (i < w && j < d) {
        const a = idx,
          b = a + stride,
          c = b + 1,
          e = a + 1
        if (
          (!portal[a] && !portal[b] && !portal[c] && !portal[e]) ||
          max(y, heights[b], heights[c], heights[e]) - min(y, heights[b], heights[c], heights[e]) < 5
        ) {
          if ((i + j) % 2) faces.push(a, b, c, c, e, a)
          else faces.push(a, b, e, e, b, c)
        }
        if (min(y, heights[b], heights[c], heights[e]) < 0.3) {
          waterIndices.push(a, b, e, e, b, c)
          reach.min.set(min(reach.min.x, x), 0, z)
          reach.max.set(x + 1, 0, z + 1)
        }
      }
    }
    if (!reach.isEmpty()) {
      if (j % 10 === 0 || !reaches.length) reaches.push(reach)
      else reaches[reaches.length - 1].union(reach)
    }
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(points, 3))
  mesh.setAttribute('pavement', new Float32BufferAttribute(field.lane, 1))
  mesh.setAttribute('ground', new Float32BufferAttribute(masks, 3))
  mesh.setAttribute('color', colors)
  // Leaf litter and coal dust follow the planting, so Appalachian ground repaints them too.
  const duff = appalachian ? new Float32BufferAttribute(n * 2, 2) : undefined
  if (duff) mesh.setAttribute('duff', duff)
  mesh.setIndex(faces)
  mesh.computeVertexNormals()
  const hollow = appalachian ? hollowGround(maps, field.layout.seed) : undefined
  const surface = addMesh(group, mesh, hollow?.material ?? soil(maps, winter))
  const waterMat = waterIndices.length ? (appalachian ? river(maps) : water(maps, winter)) : undefined
  if (waterMat) {
    const liquid = new BufferGeometry()
    liquid.setAttribute('position', new Float32BufferAttribute(waterPositions, 3))
    liquid.setAttribute('bottom', new Float32BufferAttribute(depths, 1))
    liquid.setIndex(waterIndices)
    mountLake(group, liquid, waterMat, reaches, appalachian)
  }
  benchwork(group, field, maps)
  const own = new Set<Object3D>(group.children)
  const stream = appalachian && waterMat ? new Churn(waterMat, reaches) : undefined
  // The cut surface can outlive many changes of planting. Repaint just its
  // vertex colours when an edit commits, leaving all other buffers resident.
  function shade(next: Field) {
    contactShadows(next)
    for (let i = 0; i < n; i++) {
      const ao = max(0.18, ambient[i] * (1 - next.cover[i]))
      colors.setXYZ(i, ao, ao, ao)
    }
    colors.needsUpdate = true
    if (duff && hollow) {
      litter(next, duff)
      hollow.seam.copy(seamAt(next))
    }
    // By now the bridges stand in the earth group, so their piers can churn the stream.
    stream?.update(group, own, next)
  }
  return { group, waterMat, surface, shade }
}

/** Use the lake itself as the clipping plane. The dry vertices in the indexed
 * grid cover the whole table, so test just the wet reaches before a second pass. */
function mountLake(
  group: Group,
  geometry: BufferGeometry,
  mat: ShaderMaterial,
  reaches: Box3[],
  skylit = false,
) {
  // Reflector takes local +Z as the normal. Keep the water table at world Y=0.
  geometry.rotateX(Math.PI / 2)
  const lake = new Reflector(geometry, { textureWidth: 1, textureHeight: 1, multisample: 0 })
  lake.rotation.x = -Math.PI / 2
  const target = lake.getRenderTarget()
  const basic = lake.material as ShaderMaterial
  const u = mat.uniforms
  u.textureMatrix = basic.uniforms.textureMatrix
  basic.dispose()
  lake.material = mat
  mat.addEventListener('dispose', () => target.dispose())
  lake.receiveShadow = true
  const frustum = new Frustum()
  const clip = new Matrix4()
  const reflected = lake.onBeforeRender
  lake.onBeforeRender = (...args) => {
    const [renderer, scene, camera] = args
    // A river reflects whatever sky the scene is lit by, never a fixed panorama.
    if (skylit && scene.environment) u.env.value = scene.environment
    u.mirror.value = null
    u.reflected.value = false
    const width = u.resolution.value
    if (!width || camera.position.y < 0.1 || !renderer.extensions.has('EXT_color_buffer_float'))
      return
    frustum.setFromProjectionMatrix(
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    if (!reaches.some((reach) => frustum.intersectsBox(reach))) return
    const size = renderer.domElement
    const ratio = size.width / size.height
    target.setSize(
      max(1, Math.round(width * min(1, ratio))),
      max(1, Math.round(width / max(1, ratio))),
    )
    reflected.apply(lake, args)
    u.mirror.value = target.texture
    u.reflected.value = true
  }
  group.add(lake)
}

/** Ripples interrupt reflections and patches of windblown snow collect on the ice. */
function water(maps: Maps, winter: boolean) {
  const m = new ShaderMaterial({
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      resolution: { value: 0 },
      reflected: { value: false },
      mirror: { value: null },
      seconds: { value: 0 },
      sun: { value: new Vector3(0.52, 0.71, 0.48).normalize() },
      env: { value: maps.alps },
      normalTex: { value: maps['rock-n'] },
      light: { value: new Color(0xffffff) },
      ice: { value: winter ? 0.7 : 0 },
    },
    vertexShader: `
   #include <common>
   #include <shadowmap_pars_vertex>
   attribute float bottom;
   varying float bed;
   varying vec3 anchor;
   uniform mat4 textureMatrix;
   varying vec4 reflectionCoord;
   void main(){
    bed=bottom;
    vec4 worldPosition=modelMatrix*vec4(position,1.);
    anchor=worldPosition.xyz;
    vec4 mvPosition=viewMatrix*worldPosition;
    gl_Position=projectionMatrix*mvPosition;
    reflectionCoord=textureMatrix*vec4(position,1.);
    vec3 transformedNormal=normalMatrix*vec3(0.,0.,1.);
    #include <shadowmap_vertex>
   }`,
    fragmentShader: `
   #include <common>
   #include <bsdfs>
   #include <lights_pars_begin>
   #include <shadowmap_pars_fragment>
   #include <shadowmask_pars_fragment>
   uniform float seconds,ice;
   uniform sampler2D normalTex,env,mirror;
   uniform bool reflected;
   varying vec4 reflectionCoord;
   uniform vec3 sun,light;
   varying float bed;
   varying vec3 anchor;
   // Split the lake into irregular plates. Only the thin boundary between
   // neighbouring crystals catches light, softening into snow at the edge.
   float fracture(vec2 p){
    vec2 cell=floor(p), here=fract(p);
    vec2 nearest=vec2(9.);
    for(int i=-1;i<=1;i++){
     for(int j=-1;j<=1;j++){
      vec2 offset=vec2(float(i),float(j));
      vec3 seed=fract((cell+offset).xyx*vec3(.1031,.11369,.13787));
      seed+=dot(seed,seed.yzx+19.19);
      vec2 point=fract((seed.xx+seed.yz)*seed.zy);
      vec2 delta=offset+.14+point*.72-here;
      float dist=dot(delta,delta);
      nearest=vec2(min(nearest.x,dist),max(nearest.x,min(nearest.y,dist)));
     }
    }
    return nearest.y-nearest.x;
   }
   void main(){
    float t=ice>0. ? 0. : seconds;
    vec2 uv=anchor.xz;
    vec3 a=texture2D(normalTex,uv*vec2(.025,.061)-vec2(.019,.034)*t).rgb;
    vec3 b=texture2D(normalTex,uv.yx*vec2(.121,.077)-vec2(.021,-.014)*t).rgb;
    vec2 ripple=(a.xy+b.yx-1.)*.14;
    vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
    vec3 viewDir=normalize(cameraPosition-anchor);
    vec3 ray=reflect(-viewDir,n);
    vec2 panorama=equirectUv(ray);
    panorama.x=fract(panorama.x+.18);
    vec3 gloss=texture2D(env,panorama).rgb*light;
    float fresnel=pow(clamp(1.-dot(n,viewDir),0.,1.),3.);
    if(reflected){
      vec2 st=reflectionCoord.xy/reflectionCoord.w;
      vec2 rim=min(st,1.-st);
      float blend=smoothstep(.0,.045,min(rim.x,rim.y));
      vec2 distortion=ripple*vec2(.12,.29)*(1.-ice);
      gloss=mix(gloss,texture2D(mirror,st+distortion).rgb,blend);
    }
    float lit=getShadowMask();
    vec3 c;
    if(ice>.0){
      // A coarse mip gives the drifts a stable shape at board scale.
      // Bend streaks of fine powder around them and bank snow in the shallows.
      vec2 along=mat2(.87,.49,-.49,.87)*uv;
      vec2 drift=textureLod(normalTex,along*vec2(.0042,.0097),4.3).xy-.5;
      vec2 wind=texture2D(normalTex,along*vec2(.014,.038)+drift*.142).xy-.5;
      float shore=smoothstep(-4.4,-.05,bed+drift.x*4.2+wind.y*.64);
      float trail=drift.x*1.73+drift.y*.26+wind.y*.30+(a.y-.5)*.26;
      float snow=smoothstep(.014,.445,.133+trail+.42*shore);
      float fissure=fracture(uv*vec2(.071,.089)+drift*.13+wind*.013);
      float width=.011+fwidth(fissure);
      float cut=(1.-smoothstep(.0,width,fissure))*(.011/width)*smoothstep(-.21,.09,wind.x);

      // Ice scatters skylight through its upper layers. The low sun colours
      // surface snow much more strongly than the exposed blue ice beneath.
      vec3 sky=vec3(.46,.63,.84)*light;
      vec3 beam=light*sun.y;
      #if NUM_HEMI_LIGHTS > 0
        sky=hemisphereLights[0].skyColor;
      #endif
      #if NUM_DIR_LIGHTS > 0
        beam=directionalLights[0].color*sun.y*RECIPROCAL_PI;
      #endif
      beam*=lit;
      float frost=clamp(.27+drift.y*1.32+shore*.38+cut*.93,0.,1.);
      vec3 body=mix(vec3(.172,.378,.496),vec3(.53,.726,.824),frost);
      vec3 blue=body*(sky*vec3(1.,1.056,.987)*(.188+.41*light.r)+beam*.50);
      vec3 powder=vec3(.76,.84,.91)*(sky*.395+beam*.90)*(.96+.15*wind.x+.24*(b.g-.5));
      c=mix(blue,powder,snow);
      c=mix(c,gloss,(.055+.50*fresnel)*(1.-.86*snow));
    }else{
      vec3 daylight=light*mix(vec3(.43,.55,.69),vec3(1.),lit);
      float foam=smoothstep(-.63,0.,bed+a.x*.38-.12);
      vec3 stream=mix(vec3(.069,.208,.152),vec3(.013,.078,.068),smoothstep(.05,4.6,-bed+ripple.x*3.));
      c=mix(stream*daylight,gloss,.065+.82*fresnel);
      c=mix(c,vec3(.34,.49,.44)*daylight,foam*pow(b.x,2.));
      c+=pow(max(0.,dot(ray,sun)),370.)*vec3(6.,5.5,4.)*light*lit;
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  })
  return m
}

/**
 * An Appalachian river: dark olive-brown pools, lighter and clearer over the stones of the
 * shallows, white riffles over the bars and around piers and rocks, and reflections broken by
 * the current. It reflects the scene's own sky (see `mountLake`), never the Alps.
 */
function river(maps: Maps) {
  return new ShaderMaterial({
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      resolution: { value: 0 },
      reflected: { value: false },
      mirror: { value: null },
      seconds: { value: 0 },
      sun: { value: new Vector3(0.52, 0.71, 0.48).normalize() },
      env: { value: maps.alps },
      normalTex: { value: maps['rock-n'] },
      stones: { value: maps.ballast },
      light: { value: new Color(0xffffff) },
      churn: { value: null },
      churnBox: { value: new Vector4(0, 0, 1, 1) },
    },
    vertexShader: `
   #include <common>
   #include <shadowmap_pars_vertex>
   attribute float bottom;
   varying float bed;
   varying vec3 anchor;
   uniform mat4 textureMatrix;
   varying vec4 reflectionCoord;
   void main(){
    bed=bottom;
    vec4 worldPosition=modelMatrix*vec4(position,1.);
    anchor=worldPosition.xyz;
    vec4 mvPosition=viewMatrix*worldPosition;
    gl_Position=projectionMatrix*mvPosition;
    reflectionCoord=textureMatrix*vec4(position,1.);
    vec3 transformedNormal=normalMatrix*vec3(0.,0.,1.);
    #include <shadowmap_vertex>
   }`,
    fragmentShader: `
   #include <common>
   #include <bsdfs>
   #include <lights_pars_begin>
   #include <shadowmap_pars_fragment>
   #include <shadowmask_pars_fragment>
   uniform float seconds;
   uniform sampler2D normalTex,env,mirror,stones,churn;
   uniform vec4 churnBox;
   uniform bool reflected;
   varying vec4 reflectionCoord;
   uniform vec3 sun,light;
   varying float bed;
   varying vec3 anchor;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float lump(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
   }
   void main(){
    float t=seconds;
    vec2 uv=anchor.xz;
    float depth=max(0.,-bed);
    // Piers and rocks in the stream churn the water around them. Only some shallow
    // stretches are riffles over bars; elsewhere the edge of a pool runs quiet.
    float obstacle=texture2D(churn,(uv-churnBox.xy)/churnBox.zw).r;
    float shoal=(1.-smoothstep(.08,.7,depth))*smoothstep(.42,.72,lump(uv*.045+3.7));
    float rough=clamp(shoal*.9+obstacle,0.,1.);
    vec3 a=texture2D(normalTex,uv*vec2(.025,.061)-vec2(.019,.034)*t).rgb;
    vec3 b=texture2D(normalTex,uv.yx*vec2(.121,.077)-vec2(.021,-.014)*t).rgb;
    vec3 f=texture2D(normalTex,uv*vec2(.37,.29)+vec2(.11,-.17)*t).rgb;
    vec2 ripple=(a.xy+b.yx-1.)*.12+(f.xy-.5)*.55*rough;
    vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
    vec3 viewDir=normalize(cameraPosition-anchor);
    vec3 ray=reflect(-viewDir,n);
    ray.y=abs(ray.y);
    vec3 gloss=texture2D(env,equirectUv(ray)).rgb*light;
    float fresnel=.02+.98*pow(clamp(1.-dot(n,viewDir),0.,1.),5.);
    if(reflected){
      vec2 st=reflectionCoord.xy/reflectionCoord.w;
      vec2 rim=min(st,1.-st);
      float blend=smoothstep(.0,.045,min(rim.x,rim.y));
      gloss=mix(gloss,texture2D(mirror,st+ripple*vec2(.12,.29)*(1.+1.5*rough)).rgb,blend);
    }
    float lit=getShadowMask();
    vec3 daylight=light*mix(vec3(.5,.56,.68),vec3(1.),lit);
    // Olive-brown in the pools, lighter and clearer over the stones of the shallows.
    vec3 cobble=texture2D(stones,uv*.42).rgb/.068;
    vec3 body=mix(${rgb(0x4c5a3e)},${rgb(0x2f3a30)},smoothstep(.3,2.6,depth+ripple.x*2.));
    body=mix(body,cobble*${rgb(0x4e4a3a)},exp(-depth*3.)*.6);
    vec3 c=mix(body*daylight,gloss,fresnel*(1.-.45*rough));
    // White water: tumbling foam over the bars and in a ring round each pier.
    float tumble=texture2D(normalTex,uv*vec2(.83,.57)+vec2(.13,-.21)*t).b*.6+texture2D(normalTex,uv.yx*vec2(.47,.79)-vec2(.09,.17)*t).g*.4;
    float froth=lump(uv*2.3+vec2(t*.31,-t*.47))*.5+lump(uv*5.1-vec2(t*.6,t*.2))*.5;
    float white=smoothstep(.6,.95,(obstacle*obstacle*1.2+shoal*.75)*(.05+.4*tumble+.8*froth*froth));
    c=mix(c,${rgb(0xdedbd2)}*daylight,white*.68);
    c+=pow(max(0.,dot(ray,sun)),370.)*vec3(6.,4.9,3.4)*light*lit*(1.-white);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  })
}

type Waterline = { a: Vector3; b: Vector3; normal: Vector3 }[]
/** Water churns up to this far from a pier, in metres, and the mask has this many cells a metre. */
const CHURN = { reach: 3, cells: 2 }
/** Rocks that stand in the stream, with their radius in metres at scale 1. */
const ROCKS: Partial<Record<Kind, number>> = { boulder: 1.2, outcrop: 1.6 }

/**
 * Where structures meet the river. The earth group holds the bridges once the table has built
 * them, so the first repaint finds every pier, footing and bent that crosses the water table,
 * whatever its style. Each one gets a ring of churned water and a dark wet band.
 */
class Churn {
  private mask: DataTexture
  private box: Vector4
  private piers?: Waterline
  private mat: ShaderMaterial
  constructor(mat: ShaderMaterial, reaches: Box3[]) {
    const bounds = new Box3()
    for (const reach of reaches) bounds.union(reach)
    bounds.expandByScalar(CHURN.reach)
    const scale = min(
      CHURN.cells,
      1024 / max(1, bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z),
    )
    const w = max(1, Math.ceil((bounds.max.x - bounds.min.x) * scale))
    const h = max(1, Math.ceil((bounds.max.z - bounds.min.z) * scale))
    this.mask = new DataTexture(new Uint8Array(w * h), w, h, RedFormat)
    this.mask.magFilter = this.mask.minFilter = LinearFilter
    this.box = new Vector4(bounds.min.x, bounds.min.z, w / scale, h / scale)
    this.mat = mat
    mat.uniforms.churn.value = this.mask
    mat.uniforms.churnBox.value = this.box
    mat.addEventListener('dispose', () => this.mask.dispose())
  }
  update(group: Group, own: Set<Object3D>, field: Field) {
    if (!this.piers) {
      this.piers = waterline(group, own, field)
      if (this.piers.length) group.add(wetBand(this.piers))
    }
    const {
      width: w,
      height: h,
      data,
    } = this.mask.image as { width: number; height: number; data: Uint8Array }
    const cell = this.box.z / w
    const values = new Float32Array(w * h)
    const splat = (x0: number, z0: number, x1: number, z1: number, radius: number) => {
      const reach = radius + CHURN.reach
      const i0 = max(0, Math.floor((min(x0, x1) - reach - this.box.x) / cell)),
        i1 = min(w - 1, Math.ceil((max(x0, x1) + reach - this.box.x) / cell))
      const j0 = max(0, Math.floor((min(z0, z1) - reach - this.box.y) / cell)),
        j1 = min(h - 1, Math.ceil((max(z0, z1) + reach - this.box.y) / cell))
      const dx = x1 - x0,
        dz = z1 - z0
      const length2 = dx * dx + dz * dz
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = this.box.x + (i + 0.5) * cell,
            z = this.box.y + (j + 0.5) * cell
          const t = length2 ? clamp(((x - x0) * dx + (z - z0) * dz) / length2) : 0
          const d = hypot(x - x0 - t * dx, z - z0 - t * dz) - radius
          const f = (1 - clamp(d / CHURN.reach)) ** 1.6
          const k = j * w + i
          values[k] = max(values[k], f)
        }
      }
    }
    for (const { a, b } of this.piers) splat(a.x, a.z, b.x, b.z, 0)
    for (const piece of field.layout.pieces) {
      const r = (ROCKS[piece.kind] ?? 0) * piece.scale
      if (r && field.at(piece.x, piece.z) < 0.2) splat(piece.x, piece.z, piece.x, piece.z, r)
    }
    for (let k = 0; k < values.length; k++) data[k] = Math.round(values[k] * 255)
    this.mask.needsUpdate = true
    this.mat.uniformsNeedUpdate = true
  }
}

/** Every segment where a structure's faces cross the water table above the river bed. */
function waterline(group: Group, own: Set<Object3D>, field: Field, level = 0) {
  const found: Waterline = []
  const m = new Matrix4(),
    box = new Box3()
  const tri = [v(), v(), v()]
  group.updateMatrixWorld(true)
  for (const child of group.children) {
    if (own.has(child)) continue
    child.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const geometry = o.geometry as BufferGeometry
      const position = geometry.getAttribute('position')
      if (!position) return
      geometry.boundingBox ?? geometry.computeBoundingBox()
      const bounds = geometry.boundingBox as Box3
      const index = geometry.index
      const faces = (index ? index.count : position.count) / 3
      const count = o instanceof InstancedMesh ? o.count : 1
      for (let k = 0; k < count; k++) {
        if (o instanceof InstancedMesh) o.getMatrixAt(k, m).premultiply(o.matrixWorld)
        else m.copy(o.matrixWorld)
        box.copy(bounds).applyMatrix4(m)
        if (box.min.y > level || box.max.y < level) continue
        for (let f = 0; f < faces; f++) {
          let below = 0
          for (let c = 0; c < 3; c++) {
            tri[c]
              .fromBufferAttribute(position, index ? index.getX(f * 3 + c) : f * 3 + c)
              .applyMatrix4(m)
            if (tri[c].y < level) below++
          }
          if (below === 0 || below === 3) continue
          const ends: Vector3[] = []
          for (let c = 0; c < 3; c++) {
            const p = tri[c],
              q = tri[(c + 1) % 3]
            if (p.y < level !== q.y < level) ends.push(p.clone().lerp(q, (level - p.y) / (q.y - p.y)))
          }
          if (ends.length !== 2 || ends[0].distanceToSquared(ends[1]) < 1e-6) continue
          // A crossing buried in a bank is no waterline.
          const mid = ends[0].clone().lerp(ends[1], 0.5)
          if (field.at(mid.x, mid.z) > level - 0.05) continue
          const normal = v()
            .crossVectors(tri[1].clone().sub(tri[0]), tri[2].clone().sub(tri[0]))
            .normalize()
          found.push({ a: ends[0], b: ends[1], normal })
        }
      }
    })
  }
  return found
}

/**
 * A dark wet band where piers meet the river. It is a skin just proud of each face that
 * multiplies what lies under it, so the masonry, concrete or timber keeps its own texture,
 * darkened up to a ragged line about 0.3 m above the water.
 */
function wetBand(lines: Waterline) {
  const xyz: number[] = []
  const indices: number[] = []
  for (const { a, b, normal } of lines) {
    if (abs(normal.y) > 0.75) continue
    const up = v(0, 1, 0).addScaledVector(normal, -normal.y).normalize()
    for (const side of [1, -1]) {
      const base = xyz.length / 3
      for (const [p, h] of [
        [a, -0.25],
        [b, -0.25],
        [b, 0.7],
        [a, 0.7],
      ] as const) {
        const q = p
          .clone()
          .addScaledVector(normal, 0.02 * side)
          .addScaledVector(up, h)
        xyz.push(q.x, q.y, q.z)
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setIndex(indices)
  const band = new Mesh(
    geometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: MultiplyBlending,
      premultipliedAlpha: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
      side: DoubleSide,
      vertexShader: `
     varying vec3 world;
     void main(){
      vec4 w=modelMatrix*vec4(position,1.);
      world=w.xyz;
      gl_Position=projectionMatrix*viewMatrix*w;
     }`,
      fragmentShader: `
     varying vec3 world;
     float hash(float x){return fract(sin(x*127.1)*43758.5453);}
     float wave(float x){float i=floor(x),f=fract(x);return mix(hash(i),hash(i+1.),f*f*(3.-2.*f));}
     void main(){
      float along=world.x*1.7+world.z*1.3;
      float edge=.3+.16*wave(along*1.6)+.08*wave(along*7.3);
      float wet=1.-smoothstep(edge-.12,edge+.02,world.y);
      gl_FragColor=vec4(mix(vec3(1.),vec3(.38,.36,.33),wet),1.);
     }`,
    }),
  )
  band.renderOrder = 1
  return band
}

function benchwork(group: Group, field: Field, maps: Maps) {
  const side = new Surface(),
    waterSide = new Surface()
  const { width: w, depth: d } = field.layout
  const bottom = field.floor
  function edge(x: number, z: number, a: number, b: number) {
    const len = abs(a - x) + abs(b - z)
    let prev = v(x, field.at(x, z), z)
    for (let i = 1; i <= len; i++) {
      const u = x + ((a - x) * i) / len,
        t = z + ((b - z) * i) / len
      const next = v(u, field.at(u, t), t)
      side.face(
        v(prev.x, bottom, prev.z),
        v(u, bottom, t),
        next,
        prev,
        (i - 1) / 22,
        i / 22,
        0,
        (prev.y - bottom) / 18,
        0x5b4942,
        0,
        (next.y - bottom) / 18,
      )
      if (min(prev.y, next.y) < 0) waterSide.face(prev, next, v(u, 0, t), v(prev.x, 0, prev.z))
      prev = next
    }
  }
  const x = w / 2,
    z = d / 2
  edge(-x, -z, x, -z)
  edge(x, -z, x, z)
  edge(x, z, -x, z)
  edge(-x, z, -x, -z)
  side.mount(group, { map: maps.rock }, false)
  if (waterSide.count) waterSide.mount(group, { color: 0x284846 }, false)
  const gold = new Batch()
  const frame = (length: number, depth: number, y: number, height: number, mat: Material) => {
    const board = addMesh(group, new BoxGeometry(length, height, depth), mat, false)
    board.position.y = bottom + y
    return board
  }
  const oak = maps.oak
  const veneer: MeshStandardMaterial = material({
    map: oak,
    color: 0x8a6750,
    roughness: 0.54,
    side: DoubleSide,
  })
  const base = frame(w + 2.8, d + 2.8, -4.5, 10, veneer)
  const uv = base.geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.2, uv.getY(i) * 0.7)
  frame(w + 3.4, d + 3.4, -9.4, 1.4, material({ color: 0x241810 }))
  frame(w + 3.1, d + 3.1, 0.54, 0.38, material({ color: 0x987045, metalness: 0.55, roughness: 0.4 }))
  for (const s of [-1, 1]) {
    for (let i = -w / 2 + 12; i <= w / 2 - 10; i += 38)
      gold.put(v(i, bottom - 4, z * s + s * 1.42), 0.47, 0.47, 0.08, 0xb79365)
  }
  gold.mount(group, material({ metalness: 0.64, roughness: 0.35 }), false)
}
