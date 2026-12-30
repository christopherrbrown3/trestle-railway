import { Color, type Material, Vector3, type WebGLProgramParametersWithUniforms } from 'three'

/** Where an engine's fire is in the world, and how brightly it lights the engine. */
export type Firelight = { fireAt: { value: Vector3 }; firelight: { value: Color } }
export const firelight = (): Firelight => ({
  fireAt: { value: new Vector3() },
  firelight: { value: new Color(0, 0, 0) },
})
type Warp = { value: Vector3 }
type Pose = { value: Float32Array }
export type Through = 'paint' | 'map'

/** The most moving parts one vehicle file may have. The Northern's full level has 43. */
export const MAX_PARTS = 48
/** Every part where the file has it. */
const AT_REST = new Float32Array(MAX_PARTS * 8)
for (let i = 3; i < AT_REST.length; i += 4) AT_REST[i] = 1

/**
 * How a bundled car's vertices follow their pivots (see `bundle.ts`): `rig` names the part, and
 * `pose` holds its rotation, its place and its stretch along y, in the frame of the body.
 */
const RIG_PARS = /* glsl */ `#include <common>
attribute float rig;
uniform vec4 pose[${MAX_PARTS * 2}];
uniform vec3 gaugeWarp;
vec3 spin(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`
const RIG_VERTEX = /* glsl */ `
transformed.y *= pose[part + 1].w;
transformed = spin(pose[part], transformed) + pose[part + 1].xyz;`

/** Inside the built gauge z stretches, beyond it everything moves out rigidly (plan 2.5). */
const WARP_VERTEX = /* glsl */ `#include <begin_vertex>
transformed.z = abs(transformed.z) <= gaugeWarp.z
  ? transformed.z * gaugeWarp.x
  : transformed.z + sign(transformed.z) * gaugeWarp.y;`

/**
 * One function for every warped material, so they share one program per variant and only
 * the uniform differs between cars. Three calls it with the material as `this`.
 */
export function warpChassis(this: Material, shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.gaugeWarp = this.userData.gaugeWarp
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec3 gaugeWarp;')
    .replace('#include <begin_vertex>', WARP_VERTEX)
}

/** The shadow of a whole bundled car. Only its running gear, marked by `GEAR`, is warped. */
export function shadowRig(this: Material, shader: WebGLProgramParametersWithUniforms) {
  shader.uniforms.gaugeWarp = this.userData.gaugeWarp
  shader.uniforms.pose = this.userData.pose
  shader.vertexShader = shader.vertexShader.replace('#include <common>', RIG_PARS).replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
if (rig >= 64.) {${WARP_VERTEX.replace('#include <begin_vertex>', '')}
}
int part = 2 * int(mod(rig, 64.) + .5);${RIG_VERTEX}`,
  )
}

/** The ballast under the ashpan, below the `FireboxGlow` marker, where its light lands. */
const BED = 1.15
/** How much more of the sky's light the stock takes than the land round it. */
const SHADE = 1.45
/** A car with no fire is never lit by one, and a part that is not running gear keeps its shape. */
const UNLIT = firelight()
const STILL: Warp = { value: new Vector3(1, 0, 0.5) }

/** What a finish needs from the patch. Whatever it leaves out changes nothing. */
type Needs = {
  /** The fire that lights it. */
  fire?: Firelight
  /** The warp its running gear follows. */
  gaugeWarp?: Warp
  /** What it glows through: its own paint, so white figures light up on a black dial, or its map. */
  through?: Through
  /** Where the parts of a bundled car are. */
  pose?: Pose
  /**
   * Its colours are the dirt and lettering that lie on the livery, and their alpha is how much of
   * the livery still shows. `map` reads that from the sheet too, `paint` from the vertices alone.
   */
  worn?: Through
  /** How far across the sheet its running number lies from the first, one step for each. */
  serial?: { value: number }
}

/**
 * The last two figures of a hopper's number on the sheet of tools/stock/hopper.py: their middle,
 * half their size with a margin, and the step from one number to the next.
 */
const SERIAL = { at: [199.5 / 512, 359 / 512], half: [26 / 512, 21 / 512] }
export const SERIAL_STEP = 55 / 512
export const SERIALS = 6

const dressed = new WeakMap<
  Material,
  Firelight & {
    gaugeWarp: Warp
    through: { value: number }
    pose: Pose
    worn: { value: number }
    serial: { value: number }
  }
>()

/**
 * The one patch of the American finishes. It moves each part with its pivot, warps the running gear to the rails, glows a
 * cab's dials and lining through their own colours, lays the dirt of a worn car over its livery,
 * and lights a steam engine from its fire:
 * straight from the ashpan onto what faces it, and back up from the glowing ballast onto the
 * wheels, rods and skirts. The light is part of the finish, so it adds none to the scene
 * (plan 4.3) and works in Economy.
 *
 * It is one function for every use, because three.js compiles a program for each
 * function and each set of maps, and a layout may hold few (plan 5.2).
 */
function american(this: Material, shader: WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, dressed.get(this))
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', RIG_PARS)
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
int part = 2 * int(mod(rig, 64.) + .5);
objectNormal = spin(pose[part], objectNormal);`,
    )
    .replace('#include <begin_vertex>', WARP_VERTEX + RIG_VERTEX)
    .replace('#include <common>', '#include <common>\nuniform float serial;')
    .replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
#ifdef USE_MAP
 if(serial>0.&&all(lessThan(abs(vMapUv-vec2(${SERIAL.at})),vec2(${SERIAL.half}))))vMapUv.x+=serial;
#endif`,
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nuniform vec3 fireAt,firelight;\nuniform float through,worn;',
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
#if defined(USE_MAP)&&defined(USE_COLOR_ALPHA)
 // Dirt adds to the paint it covers in part. Multiplied, rust on a black car would be black.
 if(worn>0.)diffuseColor.rgb=sampledDiffuseColor.rgb*vColor.rgb
  +diffuse*vColor.a*(worn>1.?sampledDiffuseColor.a:1.);
#endif`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)
 if(through==1.)totalEmissiveRadiance*=vColor.rgb;
#endif
#ifdef USE_MAP
 if(through==2.)totalEmissiveRadiance*=sampledDiffuseColor.rgb;
#endif
 if(firelight.r>0.){
  vec3 pan=(viewMatrix*vec4(fireAt,1.)).xyz+vViewPosition;
  vec3 bed=pan-(viewMatrix*vec4(0.,${BED.toFixed(2)},0.,0.)).xyz;
  float a=dot(pan,pan),b=dot(bed,bed);
  float direct=max(0.,dot(normal,pan)/sqrt(a))/(.8+a+.03*a*a);
  float bounce=pow(.5+.5*dot(normal,bed)/sqrt(b),3.)/(.6+b+.02*b*b);
  totalEmissiveRadiance+=(diffuseColor.rgb+.012)*firelight*(direct+2.2*bounce);
 }`,
    )
    .replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
 // Dark enamel in the shade of a cut still shows its shape by the sky above the cut. A cab
 // round the lens keeps its own deep shade.
 float open=mix(1.,${SHADE.toFixed(2)},smoothstep(3.,9.,length(vViewPosition)));
 reflectedLight.indirectDiffuse*=open;
 reflectedLight.indirectSpecular*=open;`,
    )
}

const source = (from?: Through) => (from === 'map' ? 2 : from ? 1 : 0)

/** Dress a finish of the American stock in the patch, once. */
export function dress(material: Material, needs: Needs = {}) {
  if (dressed.has(material)) return
  const { fire = UNLIT, gaugeWarp = STILL, through, pose = { value: AT_REST }, worn } = needs
  const { serial = { value: 0 } } = needs
  dressed.set(material, {
    ...fire,
    gaugeWarp,
    pose,
    through: { value: source(through) },
    worn: { value: source(worn) },
    serial,
  })
  material.onBeforeCompile = american
  material.needsUpdate = true
}
