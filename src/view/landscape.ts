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
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  MultiplyBlending,
  type Object3D,
  Quaternion,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { contactShadows, type Field, type Trial } from '../world/field.ts'
import { abs, clamp, hypot, max, min, noise, random, smooth } from '../world/math.ts'
import type { Kind } from '../world/types.ts'
import { lens } from './camera-film.ts'
import { Ground } from './distant.ts'
import type { Maps } from './materials.ts'
import { addMesh, Batch, material, Surface, v } from './parts.ts'
import { Scatter } from './scatter.ts'

/**
 * How strongly the ground is drawn as a survey, from 0 to 1. While the ground is being shaped it
 * carries contour lines and deeper relief, because a rise of a metre on a wide board seen from
 * above is otherwise lost in the grass.
 */
export const survey = { value: 0 }
const SURVEY = `
    #ifndef LAID
    if(survey>0.){
      // Relief: slopes read three times as steep, and are lit from where the sun stands.
      vec2 lean=g.xz/max(g.y,.12);
      lean*=3.6/(1.+1.5*length(lean));
      vec3 beam=vec3(-.6,.6,-.5);
      #if NUM_DIR_LIGHTS > 0
       beam=(vec4(directionalLights[0].direction,0.)*viewMatrix).xyz;
      #endif
      beam=normalize(vec3(normalize(beam.xz+vec2(1e-4,0.))*.8,.62).xzy);
      float lit=clamp(dot(normalize(vec3(lean.x,1.,lean.y)),beam)/beam.y,.34,1.62);
      // Contours each half metre, heavier each 2.5 m and 12.5 m. They pass between the whole
      // metres, so that level ground has none, and give way as they crowd together.
      float thin=max(fwidth(localPosition.y),1e-4);
      vec3 gap=vec3(.5,2.5,12.5);
      vec3 away=abs(fract(localPosition.y/gap)-.5)*gap/thin;
      vec3 room=smoothstep(vec3(4.),vec3(11.),gap/thin);
      vec3 drawn=(1.-smoothstep(vec3(.35,.8,1.),vec3(1.25,1.8,2.1),away))*room*vec3(.62,.82,.86);
      float ink=max(drawn.x,max(drawn.y,drawn.z));
      vec3 mapped=mix(diffuseColor.rgb*lit,vec3(.035,.05,.03),ink);
      diffuseColor.rgb=mix(diffuseColor.rgb,mapped,survey);
    }
    #endif
`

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
      survey,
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
   uniform float winter, survey;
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
    ${SURVEY}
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
    const thickness = clamp(mean + 1.1 * (rng() - 0.5), 0.4, 1.6)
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
  tex.magFilter = LinearFilter
  // From far off a parting is thinner than a pixel. Smaller copies keep it from turning into lines.
  tex.minFilter = LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
function mix3(a: number, b: number, c: number, s: number, t: number) {
  return a + (b - a) * s + (c - b) * t
}

const LUMA = 'vec3(.2126,.7152,.0722)'
const SWELL = `
  // Smooth, aperiodic undulation from a few incommensurate sines. The soil maps are projected
  // onto the ground plane, so on a cliff they would stretch into streaks; sines cost far less
  // than hashed noise on a phone.
  float swell(vec3 p,float k){
   return .5+.25*(sin(p.x*k+p.z*k*.55+p.y*k*.3+1.7*sin(p.z*k*.74+p.y*k*.4))+sin(p.z*k*.93-p.x*k*.36+1.3*sin(p.x*k*.61-p.y*k*.5)));
  }`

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
  // The same ground on the models that lie in it: ledges, fallen blocks and rubble. They read
  // the beds by where they lie, so every ledge continues the strata painted behind it. Their
  // vertex colours are data: the light that reaches the stone, how readily litter settles there,
  // the kind (1 a ledge, a half dressed masonry, 0 anything loose) and a number for each stone.
  const laid = material({ roughness: 0.98, vertexColors: true })
  laid.defines = { ...laid.defines, LAID: '' }
  mat.customProgramCacheKey = laid.customProgramCacheKey = () => 'turf-appalachian'
  mat.addEventListener('dispose', () => beds.dispose())
  mat.onBeforeCompile = laid.onBeforeCompile = (program: WebGLProgramParametersWithUniforms) => {
    Object.assign(program.uniforms, {
      stone: { value: maps.rock },
      stoneN: { value: maps['rock-n'] },
      sward: { value: maps.grass },
      mixedSoil: { value: maps.scrub },
      gravel: { value: maps.ballast },
      beds: { value: beds },
      seam: { value: seam },
      lens,
      survey,
    })
    program.vertexShader =
      `
  varying float paved; varying vec3 localPosition; varying vec3 gradient; varying vec3 mask; varying vec2 litter;
  varying vec3 waves;
  ${SWELL}
  #ifdef LAID
   varying vec3 inset;
  #else
   attribute float pavement; attribute vec3 ground; attribute vec2 duff;
  #endif
  ` +
      program.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    #ifdef LAID
     mat3 lie=mat3(instanceMatrix);
     localPosition=(instanceMatrix*vec4(position,1.)).xyz;
     gradient=normalize(lie*(normal/vec3(dot(lie[0],lie[0]),dot(lie[1],lie[1]),dot(lie[2],lie[2]))));
     mask=vec3(.5,0.,0.); paved=0.; litter=vec2(.62,0.);
     // How far in from its face, how far the next bed stands back, and a number of its own.
     inset=vec3(-position.z*length(lie[2]),length(lie[2])-.5,
      abs(color.b-.5)<.1?color.a:fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453));
    #else
     localPosition=position; gradient=normal; mask=ground; paved=pavement; litter=duff;
    #endif
    // These waves are tens of metres long, so the points a metre apart carry them.
    waves=vec3(swell(localPosition,.083),swell(localPosition,.031),swell(localPosition+7.3,.37));
  `,
      )
    program.fragmentShader =
      `
   varying vec3 localPosition; varying vec3 gradient; varying vec3 mask; varying vec2 litter;
   varying float paved; varying vec3 waves; uniform sampler2D stone, stoneN, sward, mixedSoil, gravel, beds;
   uniform vec4 seam; uniform vec2 lens; uniform float survey;
   #ifdef LAID
    varying vec3 inset;
   #endif
   ${SWELL}
   // Where the stone lies on each of the three ways a face can turn.
   vec2 eastward(vec3 q){ return q.zy*vec2(.063,.077)+q.x*.008; }
   vec2 upward(vec3 q){ return (q.xz+q.y*.18)*.085; }
   vec2 southward(vec3 q){ return q.xy*vec2(.063,.077)+q.z*.008; }
   // This ground covers most of the picture, so a map is read only where it shows. The lookups name
   // their level, as a pixel cannot tell its own size inside a branch. Handing over the steps to
   // its neighbours instead costs an M2 as much as the branch saves.
   vec3 stonework(vec3 faces,vec3 q,float level){
    vec3 c=vec3(0.);
    if(faces.x>0.) c+=textureLod(stone,eastward(q),level).rgb*faces.x;
    if(faces.y>0.) c+=textureLod(stone,upward(q),level).rgb*faces.y;
    if(faces.z>0.) c+=textureLod(stone,southward(q),level).rgb*faces.z;
    return c;
   }
  ` +
      program.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
    vec3 g=normalize(gradient);
    vec3 wh=g*g;
    wh*=wh;
    wh/=max(.001,wh.x+wh.y+wh.z);
    vec3 p=localPosition;
    vec2 st=p.xz;
    vec3 stepX=dFdx(p), stepY=dFdy(p);
    // Metres of ground under a pixel across the line of sight, and the level that suits a map
    // with one texel to the metre, between what is sharp along that line and what is across it.
    float foot=min(length(stepX),length(stepY)), reach=max(length(stepX),length(stepY));
    // The lens melts whatever is far from the focus into discs some pixels wide, as in MELT, so
    // the ground there is worked out no finer than the disc.
    float melt=1.+.6*lens.y*min(1.,max(0.,abs(1.-lens.x/max(.1,vViewPosition.z))-.055)*1.7);
    float coarse=log2(melt);
    foot*=melt; reach*=melt;
    float level=log2(max(sqrt(foot*reach),reach*.25));
    // The ways the ground faces enough to matter.
    vec3 faces=max(wh-.04,0.);
    faces/=faces.x+faces.y+faces.z;
    vec3 tufts=texture2D(sward,st*.215,coarse).rgb;
    // The soil maps arrive as linear colour. Their square roots spread evenly about one half,
    // which makes them usable as noise.
    vec3 scrub=sqrt(textureLod(mixedSoil,st*.084,level+5.43).rgb);
    vec3 broad=sqrt(textureLod(mixedSoil,mat2(.008,.012,-.012,.008)*st,level+2.88).rgb);
    float grain=dot(tufts,${LUMA})/.13;
    float patchy=dot(scrub*scrub,${LUMA})/.28;
    // The two finest layers melt into their average as they shrink, and then are not read at all.
    vec3 fine=vec3(.57,.545,.324);
    float ragged=.545;
    float sharp=1.-smoothstep(.1,.18,foot), sharper=1.-smoothstep(.035,.065,foot);
    if(sharp>0.) fine=mix(fine,sqrt(textureLod(mixedSoil,st*.29+.37,level+7.21).rgb),sharp);
    if(sharper>0.) ragged=mix(ragged,sqrt(textureLod(mixedSoil,st*.83+.71,level+8.73).g),sharper);
    // Open ground on a worked hillside: dead grass and tawny broomsedge in drifts, worn through
    // to earth here and there. It greens only in damp hollows, and never into a lawn.
    float swathe=broad.r+(scrub.r-.55)*.7+(fine.r-.55)*.35;
    vec3 sod=mix(${rgb(0x9a8a4f)},${rgb(0xb18a52)},smoothstep(.38,.64,swathe));
    sod=mix(sod,${rgb(0x6f7a3a)},smoothstep(.6,.86,broad.g+mask.x*.12+(scrub.b-.5)*.3)*.34);
    float worn=smoothstep(.6,.8,scrub.g*.6+fine.g*.45+(ragged-.5)*.3);
    float blades=clamp(.34+.66*grain+(ragged-.55)*.5,.3,1.7);
    sod*=blades;
    sod=mix(sod,${rgb(0x7b6243)}*(.6+.45*patchy),worn*.62);
    // Old fields go back to the hill in patches: olive where the ground holds water, straw on the
    // dry swells, and russet where broomsedge and blackberry have come in. The patches are tens of
    // metres wide with ragged edges, so they read from above the board as well as from the line.
    float rank=waves.x+(scrub.g-.55)*.9+(ragged-.55)*.35;
    float lank=.5+.42*sin(p.z*.057-p.x*.041+rank*3.1)+(scrub.r-.55)*.9+(fine.g-.55)*.4;
    vec3 field=mix(${rgb(0x747038)},${rgb(0xa08a4a)},smoothstep(.34,.6,rank));
    field=mix(field,${rgb(0x8a5231)},smoothstep(.62,.98,lank)*.6);
    sod=mix(sod,field*blades,.72);
    // Where the modelled sward stands near the camera (src/view/undergrowth.ts), this is the
    // thatch in the shade at its foot. Farther off the blades are not drawn, and the ground takes
    // the tone they have together: their tips in the sun and all the shade between them.
    float thatch=1.-smoothstep(48.,108.,length(vViewPosition));
    sod*=.65;
    // Leaf litter lies in drifts under the crowns, reds and browns over darker humus, close in
    // value to the grass. Mid-sized noise breaks its edges and the grass shows through where it
    // thins, so a tree never leaves a disc. Where no crown stands there is none.
    vec3 leaves=mix(${rgb(0x8a5a2b)},${rgb(0xa4662f)},smoothstep(.3,.7,scrub.r)*.7)*(.56+.42*patchy);
    leaves=mix(leaves,${rgb(0x5a3d22)},(1.-smoothstep(.35,.75,grain*.5+fine.b*.6))*.62);
    leaves=mix(leaves,sod,.2);
    float drift=litter.x*(1.25+(scrub.g-.55)*1.3+(fine.r-.55)*1.2+(ragged-.55)*1.1+(broad.r-.55)*.5);
    float fallen=smoothstep(.3,.8,drift);
    // The wind carries some out over the grass, thinner the farther it lies from the trees.
    fallen=max(fallen,.75*smoothstep(.0,.3,litter.x)*smoothstep(.42,.62,scrub.b+(ragged-.55)*.8+litter.x*.3));
    fallen=clamp(fallen-(grain-.9)*1.6*fallen*(1.-fallen),0.,1.);
    vec3 soilTone=mix(sod,leaves,fallen);
    // Single leaves: many on the forest floor, a few blown out over the grass and the cinders.
    // Each lies in its own cell at its own angle. They melt into the average as they shrink.
    float near=1.-smoothstep(16.,46.,length(vViewPosition));
    float leafy=0.;
    if(near>0.){
      vec2 spot=st*3.1;
      vec2 cell=floor(spot);
      vec3 dice=fract(sin(vec3(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3)),dot(cell,vec2(419.2,371.9))))*43758.5453);
      vec2 at=fract(spot)-.5-(dice.xy-.5)*.46;
      float turn=dice.z*6.283;
      at=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*at;
      float lobe=.23+.05*cos(atan(at.y,at.x)*5.);
      float shape=1.-smoothstep(lobe*.72,lobe,length(at*vec2(1.,1.35)));
      leafy=shape*step(dice.x*.9+dice.y*.1,.1+.75*fallen+.35*smoothstep(.0,.3,litter.x))*near;
      vec3 leaf=mix(${rgb(0xb4552a)},${rgb(0xd09a3c)},fract(dice.y*7.3));
      leaf=mix(leaf,${rgb(0x7d3a22)},step(.7,fract(dice.z*5.1)));
      soilTone=mix(soilTone,leaf*(.62+.5*fract(dice.x*9.7)),leafy*.8);
    }
    // Moss in damp shade: slopes turned from the sun, and the banks of the stream.
    float shady=(1.-smoothstep(-.55,.15,dot(g.xz,vec2(.908,.418))))*(1.-g.y*.3);
    float damp=max(1.-smoothstep(.6,3.6,p.y),shady*.7);
    soilTone=mix(soilTone,${rgb(0x4f5a32)}*(.66+.44*grain),damp*smoothstep(.42,.72,scrub.g)*.6);

    float stoneWeight=1.-smoothstep(.7,.86,g.y+(scrub.g-.55)*.42);
    #ifdef LAID
     // Close by, the grain of the stone. Litter and moss settle where the ledge shelters them,
     // toward the back of the bench and never on its lip.
     float grit4=1.12, grained=1.-smoothstep(.08,.16,foot);
     if(grained>0.) grit4=mix(1.12,dot(stonework(faces,p*5.3,level+8.57),${LUMA})/.073,grained);
     stoneWeight=1.-smoothstep(.34,.72,vColor.g+(scrub.g-.55)*.8+(ragged-.55)*.7+(grit4-1.)*.25);
    #endif
    // Rock costs work only where rock shows, which on a forested board is a small share of it. The
    // faintest trace, spread thin over every slope, is let go.
    stoneWeight=max(0.,(stoneWeight-.06)/.94);
    vec3 sand=soilTone;
    float bedding=log2(max(1.,fwidth(p.y)*${(1 / STRATA.step).toFixed(1)}));
    float tilt=0.,present=0.,joint=0.,block=.5,groove=0.;
    if(stoneWeight>0.){
      float detail=dot(stonework(faces,p,level+6.16),${LUMA})/.073;
      #ifdef LAID
       detail*=mix(1.,grit4,.62*near);
      #endif
      // Bedded sandstone by band height. The beds dip no more than 4 degrees and undulate a
      // little, so they are never level ruled lines.
      // A face turned along x reads its joints and stains along z, and the other way round.
      // Both are worked out and blended, so nothing jumps where the face turns.
      float side=smoothstep(.25,.75,wh.x/max(wh.x+wh.z,.001));
      float wob=waves.y;
      float wav=waves.z;
      float b=p.y+.04*p.x+(wob-.5)*.9+(wav-.5)*.14;
      float u=(b-(${STRATA.base.toFixed(1)}))/${(STRATA.step * STRATA.size).toFixed(2)};
      vec4 bed=textureLod(beds,vec2(u,.5),bedding);
      // Each bed's own identity, unfiltered, so its joints never flicker where two beds meet.
      float id=texelFetch(beds,ivec2(clamp(u*${STRATA.size}.,0.,${STRATA.size - 1}.),0),0).r;
      // It opens and closes along the face, and from far off the partings merge into the stone.
      float open=swell(vec3(p.x,id*97.,p.z),.07)*.55+swell(vec3(p.z,id*31.,p.x),.23)*.45;
      float gap=mix(.3,1.,fract(id*71.3))*smoothstep(.36,.62,open)*mix(1.,.38,smoothstep(120.,420.,length(vViewPosition)));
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
      #ifdef LAID
       // A modelled ledge has real joints, a real lip and a real shadow under it.
       present=0.; tilt=0.; gap=.12;
      #endif
      joint=mix(joints.x,joints.y,side)*present;
      // Neighbouring blocks stand a little proud or back of each other and weather differently.
      vec2 blocks=floor(cells);
      block=mix(fract(sin(blocks.x*12.9898+id*78.23)*43758.55),fract(sin(blocks.y*12.9898+id*78.23)*43758.55),side);
      groove=mix(sign(fract(cells.x)-.5)*joints.x,sign(fract(cells.y)-.5)*joints.y,side)*present;
      // Water follows the same vertical joints across successive beds. Narrow rust streaks
      // bleed out below a parting, wider damp patches continue down several ledges.
      if(abs(g.y)<.85){
        float lod=clamp(log2(length(vViewPosition)*.16),1.,7.);
        float streak=sqrt(mix(textureLod(mixedSoil,vec2(p.x*.23,b*.018),lod).g,textureLod(mixedSoil,vec2(p.z*.23,b*.018),lod).g,side));
        float drip=smoothstep(.51,.68,streak+(scrub.g-.54)*.45)*(.38+.62*(1.-smoothstep(.0,.46,bed.a)));
        vec3 seep=mix(vec3(1.06,.55,.29),vec3(.34,.31,.29),smoothstep(.43,.59,broad.r));
        sand*=mix(vec3(1.),seep,drip);
      }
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
      #ifndef LAID
       // Turf hangs on the shelves of a face, along some beds and not others, and thins out as the
       // face steepens.
       float shelf=smoothstep(.12,.42,g.y+(fract(id*17.9)-.5)*.3);
       if(shelf>0.){
         shelf*=smoothstep(.32,.56,swell(vec3(p.x,id*53.,p.z),.11)+(scrub.g-.55)*.9+(ragged-.55)*.5);
         sand=mix(sand,sod*(.8+.3*patchy),shelf*.85);
       }
      #endif
      #ifdef LAID
       // Masonry came from one good bed of the quarry, whatever the hill behind it is made of.
       float own=inset.z;
       if(abs(vColor.b-.5)<.1)
        sand=mix(${rgb(0xb89a70)},${rgb(0x8f7a5c)},fract(own*5.3))*mix(1.,detail,.6)*(.86+.28*broad.b);
       // Sun and weather act on a whole face. Only a little tone belongs to each ledge.
       vec3 faceTone=sand;
       sand*=.8+.42*fract(own*7.3);
       sand=mix(sand,vec3(dot(sand,${LUMA}))*vec3(1.02,1.,.95),.55*smoothstep(.55,.95,fract(own*3.7)));
       sand=mix(sand,sand*vec3(1.12,.86,.62),.6*smoothstep(.7,1.,fract(own*11.9)));
       sand=mix(sand,faceTone,.68*step(.9,vColor.b));
       // Lichen and soot blacken the brows that the rain runs over.
       sand*=1.-.38*smoothstep(.5,.8,scrub.r+(grit4-1.)*.22)*(1.-.5*own);
      #endif
    }
    vec3 layer=mix(soilTone,sand,stoneWeight);

    // Grey-brown cobble bars at the water, a dark wet band at the waterline and the bed below.
    vec3 grit=texture2D(gravel,st*.26,coarse).rgb/.068;
    float bar=(1.-smoothstep(.4,2.2,p.y+tufts.g*1.2))*(1.-stoneWeight*.7);
    layer=mix(layer,grit*${rgb(0x8a8070)},bar);
    float wetness=(1.-smoothstep(.06,.42+.18*scrub.r,p.y))*smoothstep(-.6,-.15,p.y);
    float sunk=1.-smoothstep(-.4,-.05,p.y);
    layer=mix(layer,mix(layer,grit*${rgb(0x4a4434)},.6),sunk);
    layer*=1.-.48*max(wetness,sunk);
    // The ballast spills past its toe in a ragged scatter over cinders, then weeds take over.
    // Trodden earth lies on building sites, clay on the lanes, coal dust by the tipple.
    vec3 cinder=mix(${rgb(0x4d453c)},${rgb(0x6b5a45)},smoothstep(.35,.7,fine.g))*(.55+.5*patchy);
    float shoulder=smoothstep(.12,.62,mask.y+(fine.r-.55)*.55+(ragged-.55)*.4);
    layer=mix(layer,cinder,shoulder*.86*(1.-leafy*.7));
    float spill=smoothstep(.5,.72,mask.y*.78+(dot(grit,${LUMA})-1.)*.2+(ragged-.55)*.55);
    layer=mix(layer,grit*${rgb(0x8a8178)},spill*.9);
    layer=mix(layer,mix(${rgb(0x7a6248)},grit*${rgb(0x6e665c)},.35)*(.8+.3*patchy),mask.z*.8);
    float lane=smoothstep(.16,.81,paved+.42*(scrub.r-.55));
    layer=mix(layer,${rgb(0xa0704a)}*(.72+.36*patchy)*mix(.9,1.08,broad.r),lane*(1.-.9*mask.y));
    // Coal fines blacken the ground under a tipple and round the heaps. Wheels and boots pack the
    // yard between them to a paler crust, where the rain stands in the low places.
    float dusty=smoothstep(.06,.4,litter.y*(.7+.55*scrub.g))*(1.-stoneWeight*.5);
    float black=smoothstep(.78,1.06,litter.y+(scrub.g-.54)*1.3+(fine.r-.56)*.9-lane*.3);
    vec3 crust=mix(${rgb(0x6c573f)},${rgb(0xa0866a)},smoothstep(.5,.63,fine.r*.5+broad.r*.5+lane*.03));
    layer=mix(layer,mix(crust,${rgb(0x352e27)},black)*(.5+.5*dot(grit,${LUMA})),dusty);
    // Values over one mark loose fines right at a heap's foot. They cover the wet yard.
    float fines=smoothstep(1.,1.85,litter.y+(scrub.g-.55)*.5);
    layer=mix(layer,${rgb(0x201f20)}*(.35+.65*dot(grit,${LUMA})),fines);
    float low=smoothstep(.3,.6,litter.y)*smoothstep(.985,.997,g.y)*(1.-fines);
    float pool=0.;
    if(low>0.){
     float hollow=sqrt(textureLod(mixedSoil,st*.031+.19,4.5).r)+(fine.r-.56)*.05;
     pool=low*smoothstep(.6,.612,hollow);
     layer*=1.-low*(.42*smoothstep(.584,.6,hollow)+.2*pool);
    }
    diffuseColor.rgb*=layer;
    #ifdef LAID
     // Joints and the crease under the next bed lie in shade.
     float shade=mix(vColor.r,vColor.r*vColor.r,.5);
     shade*=1.-.5*step(.9,vColor.b)*smoothstep(inset.y-.5,inset.y,inset.x)*smoothstep(.3,.7,g.y);
     diffuseColor.rgb*=shade;
    #endif
    ${SURVEY}
  `,
        )
        .replace(
          '#include <color_fragment>',
          `
    #ifndef LAID
     #include <color_fragment>
    #endif
  `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
    #include <roughnessmap_fragment>
    roughnessFactor=mix(mix(roughnessFactor,.34,wetness),.05,pool);
  `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
    #include <normal_fragment_maps>
    // The small unevenness of plain soil goes with the blades.
    float rough=.16*sharp+stoneWeight*.85;
    vec3 roughFace=vec3(0.);
    if(rough<=0.) faces=vec3(0.);
    if(faces.x>0.){
      vec2 bump=textureLod(stoneN,eastward(p),level+6.16).rg*2.-1.;
      roughFace+=vec3(0.,bump.y,bump.x)*faces.x;
    }
    if(faces.y>0.){
      vec2 bump=textureLod(stoneN,upward(p),level+6.16).rg*2.-1.;
      roughFace+=vec3(bump.x,0.,bump.y)*faces.y;
    }
    if(faces.z>0.){
      vec2 bump=textureLod(stoneN,southward(p),level+6.16).rg*2.-1.;
      roughFace+=vec3(bump,0.)*faces.z;
    }
    // Bend the face along the bedding: ledges tip up into the light, undersides tip down.
    vec3 upFace=normalize(vec3(0.,1.,0.)-g*g.y+vec3(0.,.001,0.));
    vec3 acrossFace=normalize(cross(upFace,g)+vec3(.001,0.,0.));
    vec3 relief=(upFace*(tilt*.75+(block-.5)*.18*present)+acrossFace*(groove*.45+(block-.5)*.14*present))*stoneWeight;
    normal=normalize(normal+mat3(viewMatrix)*(roughFace*rough+relief));
    // Turf and litter stand a few centimetres proud, which the low sun picks out. The slope is
    // read from the map a step to each side; screen derivatives would weave a pattern into it.
    // From afar the blades are smaller than the step, and lean no way at all.
    float soft=(1.-stoneWeight)*(1.-sunk)*sharp;
    if(soft>.01){
      vec2 pace=max(vec2(.035),abs(stepX.xz)+abs(stepY.xz));
      float blade=level+7.78;
      float beside=dot(textureLod(sward,(st+vec2(pace.x,0.))*.215,blade).rgb,${LUMA})/.13;
      float beyond=dot(textureLod(sward,(st+vec2(0.,pace.y))*.215,blade).rgb,${LUMA})/.13;
      vec2 lean=vec2(beside,beyond)-grain;
      normal=normalize(normal-mat3(viewMatrix)*vec3(lean.x,0.,lean.y)*mix(.42,.2,thatch)*soft*(1.-.35*fallen));
    }
    normal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),pool));
  `,
        )
  }
  return { material: mat, laid, seam }
}

/** How far coal dust lies round a tipple or a coal pile. */
const DUST: Partial<Record<Kind, number>> = { tipple: 34, coalpile: 9 }

/** Leaf and needle cards are alpha-tested; that is how a crown is told from a trunk or a rock. */
const foliage = (m: Material | Material[]) => !Array.isArray(m) && (m.alphaTest > 0 || m.alphaHash)

/** A crown at least this tall, in metres, belongs to a tree and not to a shrub. */
const TREE = 5.5

/** Every tree's card crown that stands on the board, with its centre and its radius in metres. */
function crowns(objects: Object3D[]) {
  const found: { x: number; z: number; r: number }[] = []
  const m = new Matrix4(),
    p = v(),
    q = new Quaternion(),
    s = v()
  for (const object of objects) {
    object.updateWorldMatrix(true, true)
    object.traverse((o) => {
      if (!(o instanceof InstancedMesh) || !foliage(o.material)) return
      o.geometry.boundingBox ?? o.geometry.computeBoundingBox()
      const b = o.geometry.boundingBox as Box3
      const half = max(abs(b.min.x), abs(b.max.x), abs(b.min.z), abs(b.max.z))
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m).premultiply(o.matrixWorld).decompose(p, q, s)
        // An evergreen thicket drops nothing worth seeing; only a tree lays a carpet.
        if ((b.max.y - b.min.y) * abs(s.y) < TREE) continue
        found.push({ x: p.x, z: p.z, r: half * max(abs(s.x), abs(s.z)) })
      }
    })
  }
  return found
}

/**
 * Leaf litter from the crowns that actually stand on the board. Each crown adds a soft kernel
 * half again as wide as itself and the kernels add up, so a closed canopy carpets the floor
 * while a lone tree in a clearing drops only a light skirt. A piece with no model drops none.
 * The shader breaks the edges into drifts.
 */
function litter(
  field: Field,
  trees: { x: number; z: number; r: number }[],
  duff: Float32BufferAttribute,
) {
  const data = duff.array as Float32Array
  const density = new Float32Array(data.length / 2)
  for (const { x, z, r } of trees) {
    const reach = r * 1.5
    if (reach < 0.2) continue
    field.each(x, z, reach, (i, dx, dz) => {
      const q = 1 - (dx * dx + dz * dz) / (reach * reach)
      if (q > 0) density[i] += q * q
    })
  }
  for (let i = 0; i < density.length; i++) data[i * 2] = 1 - Math.exp(-2 * density[i])
  closeGaps(field, data)
  duff.needsUpdate = true
}

/** Half the widest gap between crowns, in cells of two metres, that leaves still blow across. */
const DRIFT = 3
/**
 * Carry the litter across the small gaps inside a stand, so no lawn shows between the trees of a
 * forest. A gap closes when crowns stand on every side of it within a few metres: the litter is
 * spread and then drawn back by the same amount, which leaves a lone tree's skirt and the outer
 * edge of a wood where they were. Worked on every second metre, since it runs at each edit.
 */
function closeGaps(field: Field, data: Float32Array) {
  const { width, depth } = field.layout
  // Room past the rim for the litter to spread into, or it would stay heaped along the edge.
  const w = Math.floor(width / 2) + 1 + 2 * DRIFT,
    h = Math.floor(depth / 2) + 1 + 2 * DRIFT
  let grid = new Float32Array(w * h),
    next = new Float32Array(w * h)
  for (let j = 0; j <= depth / 2; j++)
    for (let i = 0; i <= width / 2; i++)
      grid[(j + DRIFT) * w + i + DRIFT] = data[(j * 2 * field.stride + i * 2) * 2]
  const sweep = (pick: (a: number, b: number) => number, dx: number, dz: number) => {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        let value = grid[j * w + i]
        for (let k = -DRIFT; k <= DRIFT; k++) {
          const u = clamp(i + k * dx, 0, w - 1),
            v2 = clamp(j + k * dz, 0, h - 1)
          value = pick(value, grid[v2 * w + u])
        }
        next[j * w + i] = value
      }
    }
    ;[grid, next] = [next, grid]
  }
  for (const pick of [max, min]) {
    sweep(pick, 1, 0)
    sweep(pick, 0, 1)
  }
  for (let j = 0; j <= depth; j++) {
    for (let i = 0; i <= width; i++) {
      const a = (i >> 1) + DRIFT,
        b = (j >> 1) + DRIFT
      const c = a + (i & 1),
        d = b + (j & 1)
      const filled = (grid[b * w + a] + grid[b * w + c] + grid[d * w + a] + grid[d * w + c]) / 4
      const k = (j * field.stride + i) * 2
      data[k] = max(data[k], filled * 0.92)
    }
  }
}

/** Coal dust round each tipple and coal pile. It lies in the yard, and little of it blows uphill. */
function dust(field: Field, duff: Float32BufferAttribute) {
  const data = duff.array as Float32Array
  for (let i = 1; i < data.length; i += 2) data[i] = 0
  for (const piece of field.layout.pieces) {
    const reach = (DUST[piece.kind] ?? 0) * (piece.kind === 'coalpile' ? piece.scale : 1)
    if (!reach) continue
    const yard = field.at(piece.x, piece.z)
    field.each(piece.x, piece.z, reach, (i, dx, dz) => {
      const f =
        smooth(reach, reach * 0.35, hypot(dx, dz) * (1 + 0.16 * noise(dx * 0.21, dz * 0.21))) *
        (0.12 + 0.88 * smooth(yard + 3.4, yard + 1.2, field.heights[i]))
      const fines = piece.kind === 'coalpile' ? smooth(3.5, 1.9, hypot(dx, dz) / piece.scale) : 0
      data[i * 2 + 1] = max(data[i * 2 + 1], f * (1 + fines))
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

/** Whether a list of children is the one remembered, object for object. */
function same(list: Object3D[] | undefined, seen: Object3D[]) {
  const n = list?.length ?? 0
  if (n !== seen.length) return false
  for (let i = 0; i < n; i++) if ((list as Object3D[])[i] !== seen[i]) return false
  return true
}
function keep(list: Object3D[] | undefined, seen: Object3D[]) {
  seen.length = 0
  if (list) seen.push(...list)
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
  const holes = new Uint8Array(n)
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
        } else holes[a] = 1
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
  const stream = appalachian && waterMat ? new Churn(waterMat, reaches, field) : undefined
  if (stream) group.add(stream.band)
  benchwork(group, field, maps)
  const own = new Set<Object3D>(group.children)
  let ground = field
  // The table and the earth's children as last looked at, compared by identity. Undefined
  // means look again: a parent is an object or null, never undefined.
  let table: Object3D | null | undefined
  const siblings: Object3D[] = []
  const members: Object3D[] = []
  let paint = 0
  /**
   * Appalachian ground follows what actually stands on it: litter under the crowns that are
   * drawn, and churn and a wet band wherever a bridge, rock or anything else meets the river.
   * It looks again whenever the table's contents change, which is cheap to notice each frame.
   */
  function follow() {
    const root = group.parent
    if (root === table && same(root?.children, siblings) && same(group.children, members)) return
    table = root
    keep(root?.children, siblings)
    keep(group.children, members)
    // Loose stone and undergrowth come and go with the camera and mean nothing to the ground.
    const fixed = (c: Object3D) => !(c instanceof Scatter)
    const others = root ? root.children.filter((c) => c !== group && fixed(c)) : []
    const built = group.children.filter((c) => !own.has(c) && fixed(c))
    if (duff) {
      litter(ground, crowns(others), duff)
      paint++
    }
    stream?.follow(built, others, ground)
  }
  if (appalachian) {
    surface.onBeforeRender = follow
    // This soil costs more than anything that stands on it. Drawn after the rest, it is worked out
    // only where it shows.
    surface.renderOrder = 2
    const land = new Ground(surface, field, holes)
    own.add(land)
    group.add(land)
  }
  // The cut surface can outlive many changes of planting. Repaint just its
  // vertex colours when an edit commits, leaving all other buffers resident.
  function shade(next: Field) {
    contactShadows(next)
    for (let i = 0; i < n; i++) {
      const ao = max(0.18, ambient[i] * (1 - next.cover[i]))
      colors.setXYZ(i, ao, ao, ao)
    }
    colors.needsUpdate = true
    ground = next
    table = undefined
    if (duff && hollow) {
      dust(next, duff)
      hollow.seam.copy(seamAt(next))
    }
  }
  /** The normals as computed, kept while the ground is being shaped. */
  let settled: Float32Array | undefined
  let moved: Trial | undefined
  /**
   * Show the ground as a gesture would leave it, or settle it back without one. Only the points the
   * brush reaches are sent to the graphics card.
   */
  function mould(next?: Trial) {
    if (!next && !moved) return
    const position = mesh.attributes.position as Float32BufferAttribute,
      normal = mesh.attributes.normal as Float32BufferAttribute
    const at = position.array as Float32Array,
      lie = normal.array as Float32Array
    settled ??= lie.slice()
    const spans = [moved, next].filter((t) => t !== undefined)
    const y = next?.heights ?? heights
    // One cell more on each side, as a point leans by its neighbours.
    const left = max(0, min(...spans.map((t) => t.left)) - 1),
      right = min(w, max(...spans.map((t) => t.right)) + 1),
      top = max(0, min(...spans.map((t) => t.top)) - 1),
      bottom = min(d, max(...spans.map((t) => t.bottom)) + 1)
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const idx = j * stride + i
        const p = idx * 3
        at[p + 1] = y[idx]
        const e = i ? idx - 1 : idx,
          f = i < w ? idx + 1 : idx,
          b = j ? idx - stride : idx,
          c = j < d ? idx + stride : idx
        if (y[idx] === heights[idx] && [e, f, b, c].every((k) => y[k] === heights[k])) {
          lie[p] = settled[p]
          lie[p + 1] = settled[p + 1]
          lie[p + 2] = settled[p + 2]
          continue
        }
        const dx = (y[f] - y[e]) / (f - e),
          dz = ((y[c] - y[b]) * stride) / (c - b)
        const long = hypot(dx, 1, dz)
        lie[p] = -dx / long
        lie[p + 1] = 1 / long
        lie[p + 2] = -dz / long
      }
    for (const attribute of [position, normal]) {
      attribute.addUpdateRange(top * stride * 3, (bottom - top + 1) * stride * 3)
      attribute.needsUpdate = true
    }
    moved = next
  }
  /** Counts the times the litter was laid, so what grows in it knows when to look again. */
  const painted = () => paint
  /** Something came to the table inside what already stood there, such as a late wood. */
  function look() {
    table = undefined
  }
  /** Tell the river which boulders stand in it. The meshes only show where, and are not drawn. */
  function strew(stones: InstancedMesh[]) {
    stream?.strew(stones, field)
    look()
  }
  return { group, waterMat, surface, shade, mould, follow, look, painted, strew, laid: hollow?.laid }
}

/** Running gear, cab fittings, loads and track, which decks, girders and car sides hide from below. */
const FROM_BELOW =
  /Bogie$|Truck$|Instruments|DialGlass|Throttle|Reverser|Brake|^Load_|^(Ballast|Rail heads|Ties|Crossing planks|Fastenings|Spike heads|Steel fittings|Timber bolts)$/
/**
 * What a river cannot show, so its picture is drawn without it. A reflected ray climbs as steeply
 * as the lens looks down, so it passes over a building that stands far from the banks for its
 * height. A signal lamp is too small to find, and the board's frame lies below the water.
 */
export function unseen(thing: Object3D, reaches: Box3[]) {
  const found: Object3D[] = []
  thing.traverse((o) => {
    if (FROM_BELOW.test(o.name)) found.push(o)
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) return
    const { min: low, max: high } = new Box3().setFromObject(o)
    const over = ({ min: a, max: b }: Box3) =>
      high.y < 0.35 * hypot(max(0, low.x - b.x, a.x - high.x), max(0, low.z - b.z, a.z - high.z))
    if (
      high.y < 0 ||
      (o === thing && low.distanceTo(high) < 1.5) ||
      (/^(village|Tipple)/.test(o.name) && reaches.every(over))
    )
      found.push(o)
  })
  return found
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
  const known = new WeakMap<Object3D, { size: number; found: Object3D[] }>()
  const without = (thing: Object3D) => {
    let size = 0
    thing.traverse(() => size++)
    let kept = known.get(thing)
    // A car grows once its full detail has loaded.
    if (kept?.size !== size) {
      kept = { size, found: unseen(thing, reaches) }
      known.set(thing, kept)
    }
    return kept.found
  }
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
    const hidden = skylit ? (group.parent?.children ?? []).flatMap(without) : []
    const shown = hidden.filter((o) => o.visible)
    for (const o of shown) o.visible = false
    reflected.apply(lake, args)
    for (const o of shown) o.visible = true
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
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights),
      ...UniformsUtils.clone(UniformsLib.fog),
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
   #include <fog_pars_vertex>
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
    #include <fog_vertex>
   }`,
    fragmentShader: `
   #include <common>
   #include <bsdfs>
   #include <lights_pars_begin>
   #include <shadowmap_pars_fragment>
   #include <shadowmask_pars_fragment>
   #include <fog_pars_fragment>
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
   // Cobbles on the bed, rounded by the river: how much of a stone is here and not the dark gap
   // beside it, how its dome faces the light, and a number of its own.
   vec3 cobbles(vec2 p,vec2 toward){
    vec2 cell=floor(p),here=fract(p),lean=vec2(0.);
    float near=9.,next=9.,own=0.;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 o=vec2(float(i),float(j)),id=cell+o;
      vec3 q=fract(id.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      vec3 k=fract((q.xxy+q.yzz)*q.zyx);
      vec2 r=o+.16+.68*k.xy-here;
      // No stone is round: each is longer one way than the other, and lies its own way.
      vec2 way=normalize(k.yz-.5+vec2(1e-3,0.));
      vec2 e=vec2(dot(r,way)*.82,(r.y*way.x-r.x*way.y)*1.2)*(1.3-.5*k.z);
      float d=dot(e,e);
      if(d<near){next=near;near=d;lean=r;own=fract(k.x*7.3+k.y);}
      else next=min(next,d);
    }
    near=sqrt(near);
    return vec3(smoothstep(.02,.24,sqrt(next)-near)*(1.-smoothstep(.42,.7,near)),1.02-.8*near-.7*dot(lean,toward),own);
   }
   void main(){
    float t=seconds;
    vec2 uv=anchor.xz;
    float depth=max(0.,-bed);
    // Piers and rocks in the stream churn the water round them, and the current carries the
    // white water away downstream. Only some shallow stretches riffle over bars; elsewhere the
    // edge of a pool runs quiet.
    vec4 stream=texture2D(churn,(uv-churnBox.xy)/churnBox.zw);
    float obstacle=stream.r;
    vec2 flow=normalize(stream.gb*2.-1.+vec2(1e-4,0.));
    vec2 drift=flow*t;
    float shoal=(1.-smoothstep(.08,.7,depth))*smoothstep(.42,.72,lump(uv*.045+3.7));
    float rough=clamp(shoal*.9+obstacle,0.,1.);
    vec3 a=texture2D(normalTex,uv*vec2(.025,.061)-vec2(.019,.034)*t).rgb;
    vec3 b=texture2D(normalTex,uv.yx*vec2(.121,.077)-vec2(.021,-.014)*t).rgb;
    vec3 f=texture2D(normalTex,uv*vec2(.37,.29)+vec2(.11,-.17)*t).rgb;
    vec2 ripple=(a.xy+b.yx-1.)*.12+(f.xy-.5)*(.05+.5*rough);
    vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
    vec3 viewDir=normalize(cameraPosition-anchor);
    vec3 ray=reflect(-viewDir,n);
    ray.y=abs(ray.y);
    // The painted sky already holds the colours of the hour. Only its strength follows the
    // light, so pools mirror a blue sky and not a brown one.
    float dim=dot(light,${LUMA})/.72;
    vec3 gloss=texture2D(env,equirectUv(ray)).rgb*dim;
    // Ripples keep turning some of the surface to the sky, so even looking straight down the water
    // holds a sheen.
    float fresnel=.05+.95*pow(clamp(1.-dot(n,viewDir),0.,1.),4.4);
    fresnel+=.5*max(0.,ripple.x*.7-ripple.y*.7);
    if(reflected){
      vec2 st=reflectionCoord.xy/reflectionCoord.w;
      gloss=texture2D(mirror,clamp(st+ripple*vec2(.12,.29)*(1.+1.5*rough),.002,.998)).rgb;
    }
    float lit=getShadowMask();
    vec3 daylight=light*mix(vec3(.5,.56,.68),vec3(1.),lit);
    // The modelled bed is a smooth trough. Ledges, holes and cobble bars break it up, so the
    // river reads as pools and shallows from the overview too.
    float relief=lump(uv*.052+9.)*.5+lump(uv*.15+2.)*.32+lump(uv*.41)*.18;
    float sound=max(0.,depth*(.35+1.3*relief)-.2*shoal);
    // Clear, faintly tea-brown water over cobbles. Depth dims the bed evenly, and what is left in a
    // pool is the water's own dark olive, a little deeper in the scour hole at a pier.
    vec3 through=exp(-sound*vec3(1.2,1.22,1.62));
    vec3 pool=mix(${rgb(0x484d42)},${rgb(0x2a332e)},smoothstep(.15,1.5,sound));
    // Stones shift under the ripples, more the deeper they lie. Beyond the reach of the lens they
    // melt into the tone of the whole bed.
    float span=max(length(dFdx(uv)),length(dFdy(uv)));
    vec2 under=uv+ripple*(.25+.9*min(sound,1.));
    vec3 grit=texture2D(stones,under*.42).rgb/.068;
    float heap=dot(texture2D(stones,uv*.083+.4).rgb,${LUMA})/.068;
    vec3 floorTone=${rgb(0x5f584d)}*mix(vec3(1.),grit,.5);
    float seen=(1.-smoothstep(.12,.5,span))*smoothstep(.04,.22,through.g);
    if(seen>0.){
      vec2 toward=normalize(sun.xz);
      vec3 small=cobbles(under*2.3,toward),large=cobbles(under*.95+7.3,toward);
      // Big stones lie singly among the small ones, thicker on the bars.
      float big=step(large.z,.36+.3*heap*shoal)*smoothstep(.1,.35,large.x);
      vec3 lie=mix(small,large,big);
      // Sandstone buff, slate, rust and river grey.
      float pick=lie.z;
      vec3 hue=mix(${rgb(0x6b6459)},${rgb(0x4d5153)},smoothstep(.2,.5,pick));
      hue=mix(hue,${rgb(0x6e4f3c)},smoothstep(.62,.7,pick)*.75);
      hue=mix(hue,${rgb(0x8d8678)},smoothstep(.84,.9,pick));
      vec3 bedded=hue*lie.y*mix(.3,1.3,lie.x)*mix(vec3(1.),grit,.35);
      floorTone=mix(floorTone,bedded,seen*(.72+.28*big));
    }
    floorTone*=mix(.72,1.2,clamp(heap*.8-.2,0.,1.));
    // Sunlight drawn into a moving net over the shallows.
    float net=1.-min(1.,2.2*abs(a.x-b.y+(f.x-.5)*.5));
    floorTone*=1.+lit*(.9*pow(net,9.)-.25)*(1.-smoothstep(.1,.6,span));
    vec3 body=mix(pool*mix(vec3(1.35,1.4,1.35),vec3(.84,.92,.86),smoothstep(.25,1.4,sound)),floorTone*1.45,through*.9);
    body*=1.-.38*stream.a;
    vec3 c=mix(body*daylight,gloss,fresnel*(1.-.45*rough));
    // White water: clumps of foam carried downstream and smeared a little along the current,
    // broken into bubbles, densest against the pier and thinning down its wake.
    float white=0.,stir=obstacle*1.15+shoal*.7;
    // Quiet water, most of the river, has none and is spared the work.
    if(stir>.6){
      vec2 q=uv*2.4-drift*1.2;
      float clump=lump(q)*.55+lump(q-flow*.7)*.45;
      float bubbles=lump(uv*7.1-drift*2.)*.6+lump(uv*15.-drift*2.6+4.)*.4;
      white=smoothstep(.5,.82,stir*(.3+.8*clump)-.2)*(.35+.65*smoothstep(.3,.68,bubbles));
    }
    // Foam is the brightest thing on the water: warm where the sun reaches it, sky-blue in shade.
    vec3 froth=${rgb(0xeeece6)}*mix(vec3(.62,.7,.86)*(.45+.55*light.b),light,lit);
    c=mix(c,froth,white*.88);
    c+=pow(max(0.,dot(ray,sun)),370.)*vec3(6.,4.9,3.4)*light*lit*(1.-white);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
   }`,
  })
}

/** `size` scales the white water a small stone raises. */
/** `wets`: its own material darkens it where it is wet, so it needs no skin for that. */
type Waterline = { a: Vector3; b: Vector3; normal: Vector3; size?: number; wets?: boolean }[]
/**
 * White water reaches this far beside and upstream of an obstacle, its wake stretches this
 * many times longer downstream, scour darkens the pool this close to the base, and the mask
 * has this many cells a metre.
 */
const CHURN = { reach: 2.6, wake: 2.8, scour: 1.6, cells: 2 }

/**
 * Where structures and rocks meet the river. The mask holds the churn round each obstacle
 * (red), the current's direction (green and blue) and the scour at its base (alpha).
 */
class Churn {
  readonly band = new Mesh(new BufferGeometry(), wetSkin())
  private mask: DataTexture
  private box: Vector4
  private current: Float32Array
  private piers?: Waterline
  private stones: Waterline = []
  /** The skin last replaced, which the frame being drawn may still hold. */
  private retired?: BufferGeometry
  private mat: ShaderMaterial
  constructor(mat: ShaderMaterial, reaches: Box3[], field: Field) {
    const bounds = new Box3()
    for (const reach of reaches) bounds.union(reach)
    bounds.expandByScalar(CHURN.reach * CHURN.wake)
    const scale = min(
      CHURN.cells,
      1024 / max(1, bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z),
    )
    const w = max(1, Math.ceil((bounds.max.x - bounds.min.x) * scale))
    const h = max(1, Math.ceil((bounds.max.z - bounds.min.z) * scale))
    this.box = new Vector4(bounds.min.x, bounds.min.z, w / scale, h / scale)
    this.current = currents(field, this.box, w, h)
    this.mask = new DataTexture(new Uint8Array(w * h * 4), w, h)
    this.mask.magFilter = this.mask.minFilter = LinearFilter
    this.mat = mat
    this.paint([])
    mat.uniforms.churn.value = this.mask
    mat.uniforms.churnBox.value = this.box
    mat.addEventListener('dispose', () => {
      this.mask.dispose()
      this.retired?.dispose()
    })
    // The skin is rebuilt in place between frames, so it is never culled by a stale bound.
    this.band.frustumCulled = false
    this.band.renderOrder = 1
  }
  /** Look again at what meets the water: the bridges once, and everything else each time. */
  follow(built: Object3D[], others: Object3D[], field: Field) {
    this.piers ??= waterline(built, field)
    const lines = [...this.piers, ...waterline(others, field)]
    this.paint([...lines, ...this.stones])
    // This runs while a frame is drawn, and that frame's list still holds the old skin. Freeing
    // it now would only make three upload it again, so it is freed at the next rebuild instead,
    // or with the river, when no frame can draw it.
    this.retired?.dispose()
    this.retired = this.band.geometry
    this.band.geometry = wetBand(lines)
  }
  /** Boulders that break the current. Their own material darkens them where they are wet. */
  strew(stones: InstancedMesh[], field: Field) {
    this.stones = waterline(stones, field).map((line) => ({ ...line, size: 0.42 }))
  }
  private paint(lines: Waterline) {
    const {
      width: w,
      height: h,
      data,
    } = this.mask.image as {
      width: number
      height: number
      data: Uint8Array
    }
    const cell = this.box.z / w
    const churn = new Float32Array(w * h),
      scour = new Float32Array(w * h)
    for (const { a, b, size = 1 } of lines) {
      const reach = CHURN.reach * CHURN.wake * size
      const i0 = max(0, Math.floor((min(a.x, b.x) - reach - this.box.x) / cell)),
        i1 = min(w - 1, Math.ceil((max(a.x, b.x) + reach - this.box.x) / cell))
      const j0 = max(0, Math.floor((min(a.z, b.z) - reach - this.box.y) / cell)),
        j1 = min(h - 1, Math.ceil((max(a.z, b.z) + reach - this.box.y) / cell))
      const sx = b.x - a.x,
        sz = b.z - a.z
      const length2 = sx * sx + sz * sz
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = this.box.x + (i + 0.5) * cell,
            z = this.box.y + (j + 0.5) * cell
          const t = length2 ? clamp(((x - a.x) * sx + (z - a.z) * sz) / length2) : 0
          const dx = x - a.x - t * sx,
            dz = z - a.z - t * sz
          const k = j * w + i
          const fx = this.current[k * 2],
            fz = this.current[k * 2 + 1]
          // A pillow of white water upstream, a long wake downstream.
          const along = dx * fx + dz * fz,
            across = dz * fx - dx * fz
          const stretched = hypot(along > 0 ? along / CHURN.wake : along / 0.9, across)
          churn[k] = max(churn[k], (1 - clamp(stretched / (CHURN.reach * size))) ** 1.5)
          scour[k] = max(scour[k], (1 - clamp(hypot(dx, dz) / (CHURN.scour * size))) ** 2)
        }
      }
    }
    for (let k = 0; k < w * h; k++) {
      data[k * 4] = Math.round(churn[k] * 255)
      data[k * 4 + 1] = Math.round((0.5 + 0.5 * this.current[k * 2]) * 255)
      data[k * 4 + 2] = Math.round((0.5 + 0.5 * this.current[k * 2 + 1]) * 255)
      data[k * 4 + 3] = Math.round(scour[k] * 255)
    }
    this.mask.needsUpdate = true
    this.mat.uniformsNeedUpdate = true
  }
}

/**
 * The direction the water runs at each mask cell: the long axis of the wet ground within 9 m,
 * turned to agree with the long axis of the whole river so neighbouring cells never disagree.
 */
function currents(field: Field, box: Vector4, w: number, h: number) {
  const step = 2
  const cw = Math.ceil(box.z / step) + 1,
    ch = Math.ceil(box.w / step) + 1
  const wet = new Uint8Array(cw * ch)
  let n = 0,
    mx = 0,
    mz = 0,
    xx = 0,
    xz = 0,
    zz = 0
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      if (field.at(box.x + i * step, box.y + j * step) >= 0) continue
      wet[j * cw + i] = 1
      n++
      mx += i
      mz += j
      xx += i * i
      xz += i * j
      zz += j * j
    }
  }
  const axis = (sxx: number, sxz: number, szz: number) => {
    const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz)
    return [Math.cos(angle), Math.sin(angle)]
  }
  const whole = n
    ? axis(xx / n - (mx / n) ** 2, xz / n - (mx / n) * (mz / n), zz / n - (mz / n) ** 2)
    : [0, 1]
  const window: [number, number][] = []
  for (let dj = -4; dj <= 4; dj++)
    for (let di = -4; di <= 4; di++) if (di * di + dj * dj <= 20) window.push([di, dj])
  const coarse = new Float32Array(cw * ch * 2)
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      let c = 0,
        sx = 0,
        sz = 0,
        sxx = 0,
        sxz = 0,
        szz = 0
      for (const [di, dj] of window) {
        const u = i + di,
          v2 = j + dj
        if (u < 0 || v2 < 0 || u >= cw || v2 >= ch || !wet[v2 * cw + u]) continue
        c++
        sx += di
        sz += dj
        sxx += di * di
        sxz += di * dj
        szz += dj * dj
      }
      let [fx, fz] =
        c > 3
          ? axis(sxx / c - (sx / c) ** 2, sxz / c - (sx / c) * (sz / c), szz / c - (sz / c) ** 2)
          : whole
      if (fx * whole[0] + fz * whole[1] < 0) {
        fx = -fx
        fz = -fz
      }
      coarse[(j * cw + i) * 2] = fx
      coarse[(j * cw + i) * 2 + 1] = fz
    }
  }
  const out = new Float32Array(w * h * 2)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = ((i + 0.5) / w) * (cw - 1),
        v2 = ((j + 0.5) / h) * (ch - 1)
      const i0 = Math.floor(u),
        j0 = Math.floor(v2)
      const fu = u - i0,
        fv = v2 - j0
      let fx = 0,
        fz = 0
      for (const [di, dj, wgt] of [
        [0, 0, (1 - fu) * (1 - fv)],
        [1, 0, fu * (1 - fv)],
        [0, 1, (1 - fu) * fv],
        [1, 1, fu * fv],
      ]) {
        const k = (min(ch - 1, j0 + dj) * cw + min(cw - 1, i0 + di)) * 2
        fx += coarse[k] * wgt
        fz += coarse[k + 1] * wgt
      }
      const len = hypot(fx, fz) || 1
      out[(j * w + i) * 2] = fx / len
      out[(j * w + i) * 2 + 1] = fz / len
    }
  }
  return out
}

/**
 * Every segment where a solid face crosses the water table above the river bed. Leaf cards,
 * points and the ground's own meshes are left out. So are meshes whose instances the camera
 * chooses or a shader places: what they hold now says nothing about where things stand.
 */
function waterline(objects: Object3D[], field: Field, level = 0) {
  const found: Waterline = []
  const m = new Matrix4(),
    box = new Box3()
  const tri = [v(), v(), v()]
  for (const object of objects) {
    object.updateWorldMatrix(true, true)
    object.traverse((o) => {
      if (!(o instanceof Mesh) || foliage(o.material) || o.userData.chosen) return
      const geometry = o.geometry as BufferGeometry
      if (geometry instanceof InstancedBufferGeometry) return
      const position = geometry.getAttribute('position')
      if (!position) return
      geometry.boundingBox ?? geometry.computeBoundingBox()
      const bounds = geometry.boundingBox as Box3
      const index = geometry.index
      // Models that share a buffer each draw a part of it.
      const { start, count: drawn } = geometry.drawRange
      const end = min(start + drawn, index ? index.count : position.count)
      const count = o instanceof InstancedMesh ? o.count : 1
      for (let k = 0; k < count; k++) {
        if (o instanceof InstancedMesh) o.getMatrixAt(k, m).premultiply(o.matrixWorld)
        else m.copy(o.matrixWorld)
        box.copy(bounds).applyMatrix4(m)
        if (box.min.y > level || box.max.y < level) continue
        for (let f = start; f + 2 < end; f += 3) {
          let below = 0
          for (let c = 0; c < 3; c++) {
            tri[c].fromBufferAttribute(position, index ? index.getX(f + c) : f + c).applyMatrix4(m)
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
          found.push({ a: ends[0], b: ends[1], normal, wets: o.userData.wets })
        }
      }
    })
  }
  return found
}

/**
 * A dark wet band where piers and rocks meet the river: a skin just proud of each face that
 * multiplies what lies under it, so stone, concrete or timber keeps its own texture, darkest
 * at the water and fading up to a ragged line half a metre or more above it.
 */
function wetBand(lines: Waterline) {
  const xyz: number[] = []
  const indices: number[] = []
  for (const { a, b, normal, wets } of lines) {
    if (wets || abs(normal.y) > 0.75) continue
    const up = v(0, 1, 0).addScaledVector(normal, -normal.y).normalize()
    for (const side of [1, -1]) {
      const base = xyz.length / 3
      for (const [p, h] of [
        [a, -0.25],
        [b, -0.25],
        [b, 1.1],
        [a, 1.1],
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
  return geometry
}

function wetSkin() {
  return new ShaderMaterial({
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
      // A ragged tide line with drips running down from it.
      float edge=.42+.2*wave(along*1.3)+.08*wave(along*6.1)-.14*smoothstep(.55,.95,wave(along*17.));
      float wet=1.-smoothstep(edge-.14,edge+.03,world.y);
      // Damp stone above, a dark olive film of algae and silt at the water itself.
      float low=1.-smoothstep(0.,max(edge*.45,.05),world.y);
      vec3 tone=mix(vec3(.56,.54,.5),vec3(.26,.29,.21),low);
      gl_FragColor=vec4(mix(vec3(1.),tone,wet),1.);
     }`,
  })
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
  // The river in section: the lake's teal, or the dark olive of an Appalachian stream.
  if (waterSide.count)
    waterSide.mount(
      group,
      { color: field.layout.land === 'appalachian' ? 0x262c21 : 0x284846 },
      false,
    )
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
