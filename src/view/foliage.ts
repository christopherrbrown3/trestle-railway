import {
  DoubleSide,
  type IUniform,
  MeshDepthMaterial,
  MeshLambertMaterial,
  OneFactor,
  ShaderChunk,
  type Texture,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three'
import { beside, type Kit, patch, type Sheet, type View } from './kit.ts'

// How the modelled woods are lit and drawn. The trees, their leaves and the sheets these
// shaders read are made in Blender by tools/woodland. Every level of a tree shares one plant
// record (where it stands, its size and its two autumn colours) and one way of catching the
// light, so a tree keeps its look while it changes from cards to boughs to a picture.

/** Views on each side of a tree's far picture. The same number as tools/woodland/views.py. */
export const GRID = 8
/** Plants in one row of the texture that holds the records of all, four texels each. */
export const SHELF = 128

/** What every plant of a table reads each frame. */
export type Eye = {
  glsl: Kit['glsl']
  /** 1 when edges resolve into coverage samples, 0 when a pixel is either drawn or not. */
  soft: IUniform<number>
  /** Where the camera stands, for passes that are drawn from the sun. */
  viewer: IUniform<Vector3>
}
export const eye = (glsl: Kit['glsl']): Eye => ({
  glsl,
  soft: { value: 1 },
  viewer: { value: new Vector3() },
})

const LOOKED_UP = 'getShadow( directionalShadowMap[ i ],'
const SUNLIT = ShaderChunk.lights_fragment_begin
  .replaceAll(LOOKED_UP, 'sunThrough( directionalShadowMap[ i ],')
  .replaceAll(
    'vDirectionalShadowCoord[ i ] )',
    'vDirectionalShadowCoord[ i ], directionalShadowMatrix[ i ], place, directLight.direction, sift )',
  )

type Shader = Parameters<MeshLambertMaterial['onBeforeCompile']>[0]

/**
 * Leaf alpha chooses which samples to cover. For a lamplit print the woods also enable the
 * blend below to replace their colour but keep the opaque alpha the film cleared them to.
 * The sky draws last and marks stars in that channel. Writing leaf coverage there too would
 * turn every soft edge into a string of stars at night.
 */
function foliage(map: Texture, name: string) {
  return new MeshLambertMaterial({
    name,
    map,
    side: DoubleSide,
    alphaTest: 0.5,
    alphaToCoverage: true,
    blendSrc: OneFactor,
    blendDst: ZeroFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  })
}

/**
 * Trunks, sprays of leaves and the boughs of middle trees share a program. Sprays are cards,
 * as are the leaves of each bough. `contrast` gives back what the size of the cards takes, and
 * `spread` makes them larger than they grew, to close the gaps a tree of few cards would show.
 */
export function leaves(
  sheet: Sheet,
  name: 'bark' | 'sprays' | 'boughs',
  { glsl, soft }: Eye,
  contrast = 1,
  spread = 1,
) {
  const mat = foliage(sheet.map, name)
  mat.customProgramCacheKey = () => 'woods-leaves'
  mat.onBeforeCompile = (s: Shader) => {
    const wood = name === 'bark'
    const at = (key: string) => (wood ? new Vector4().fromArray(sheet.places[key]) : new Vector4())
    Object.assign(s.uniforms, {
      soft,
      woody: { value: wood },
      hideAt: { value: at('bark') },
      reliefAt: { value: at('barkRelief') },
      contrast: { value: contrast },
      spread: { value: spread },
      toRelief: { value: beside(sheet, name, `${name}Relief`) },
    })
    s.vertexShader = patch(glsl.plant + glsl.head + s.vertexShader, {
      beginnormal_vertex: 'vec3 objectNormal = turned(normal);',
      begin_vertex: glsl.stand,
    })
    s.fragmentShader = patch(glsl.tint + s.fragmentShader, {
      lights_lambert_pars_fragment: glsl.light,
      shadowmap_pars_fragment: `#include <shadowmap_pars_fragment>${glsl.sun}`,
      lights_fragment_begin: SUNLIT,
      map_pars_fragment: `#include <map_pars_fragment>${glsl.tiled}`,
      map_fragment: glsl.colour,
      alphatest_fragment: '',
      normal_fragment_begin: '',
      normal_fragment_maps: '',
      aomap_fragment: glsl.shade,
    })
  }
  return mat
}

/**
 * Every plant beyond the middle distance is one square with a picture of its tree from this
 * side, one of sixty-four. The picture knows its own depth, so it takes the light as the tree
 * itself does. All plants cast their shadows this way: the ones near the camera with the shape
 * of their crowns, so that bough shades bough, and the others as flat boards.
 */
export function pictures({ map, places }: Sheet, kinds: readonly View[], plants: Texture, gaze: Eye) {
  const n = kinds.length
  const { glsl, ...eye } = gaze
  const defines = `#define PICTURE\n#define KINDS ${n}\n#define GRID_SIZE ${GRID}.\n#define SHELF ${SHELF}\n`
  const vertex = defines + glsl.plant + glsl.views + glsl.viewHead
  const look = glsl.tiled + glsl.views + glsl.look
  const uniforms = {
    ...eye,
    plants: { value: plants },
    viewerReach: { value: 170 },
    canopyAt: { value: new Vector4().fromArray(places.canopy) },
    boxes: { value: kinds.map((k) => k.box) },
    insets: { value: kinds.map((k) => k.inset) },
    frames: { value: kinds.map((k) => k.frame) },
    reliefs: { value: kinds.map((k) => k.relief) },
  }
  const colour = foliage(map, 'picture')
  colour.customProgramCacheKey = () => `woods-picture-${n}`
  colour.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = patch(vertex + s.vertexShader, {
      beginnormal_vertex: 'vec3 objectNormal = vec3(0., 1., 0.);',
      begin_vertex: glsl.viewStand,
      project_vertex: glsl.upright,
    })
    s.fragmentShader = patch(defines + glsl.tint + s.fragmentShader, {
      lights_lambert_pars_fragment: glsl.light + look,
      shadowmap_pars_fragment: `#include <shadowmap_pars_fragment>${glsl.sun}`,
      map_fragment: glsl.picture,
      alphatest_fragment: '',
      normal_fragment_begin: `vec3 normal = normalize((viewMatrix * vec4(lean, 0.)).xyz);
       vec3 nonPerturbedNormal = normal;`,
      normal_fragment_maps: '',
      lights_fragment_begin: SUNLIT,
    })
  }
  // Both depth passes use the same program. Only the closer crowns look up relief.
  const shade = (pass: 'round' | 'flat') => {
    const mat = new MeshDepthMaterial({ side: DoubleSide })
    mat.name = `picture-shade-${pass}`
    mat.customProgramCacheKey = () => `woods-shade-${n}`
    mat.onBeforeCompile = (s: Shader) => {
      Object.assign(s.uniforms, uniforms, { flatCrown: { value: pass === 'flat' } })
      const shadow = '#define WOODS_SHADOW\n'
      s.vertexShader = patch(shadow + vertex + s.vertexShader, {
        begin_vertex: glsl.viewStand,
      })
      s.fragmentShader = patch(shadow + defines + s.fragmentShader, {
        map_pars_fragment: `#include <map_pars_fragment>${look}`,
        map_fragment: glsl.shadow,
        alphatest_fragment: '',
      })
    }
    return mat
  }
  return {
    colour,
    /** How far from the camera a crown still shades itself, in metres. */
    reach: uniforms.viewerReach,
    round: shade('round'),
    flat: shade('flat'),
  }
}
