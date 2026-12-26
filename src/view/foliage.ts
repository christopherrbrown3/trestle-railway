import {
  DoubleSide,
  FrontSide,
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
import { beside, patch, type Sheet, type View } from './kit.ts'

// How the modelled woods are lit and drawn. The trees, their leaves and the sheets these
// shaders read are made in Blender by tools/woodland. Every level of a tree shares one plant
// record (where it stands, its size and its two autumn colours) and one way of catching the
// light, so a tree keeps its look while it changes from cards to boughs to a picture.

/** Views on each side of a tree's far picture. The same number as tools/woodland/views.py. */
export const GRID = 8
/** Metres that a packed corner holds either way. The same number as tools/woodland/build.py. */
const REACH = 2.5
/** Metres of foliage in the picture that repeats over far crowns, as in tools/woodland/build.py. */
const CANOPY = 2.2
/** How far a card of leaves turns from its own lie to the viewer, 0 to 1. */
const LEAN = 0.35
/** Metres further in or out that the sun finds one leaf than the next. */
const SIFT = 0.6
/** Metres between the five depths at which light and shade part inside a crown. */
const DAPPLE = 0.4
/** Metres of a far crown that show the same one of its three nearest pictures. */
const BOUGH = 1.4
/** The brightest tone a sheet can hold. The same number as tools/woodland/sheets.py. */
const PEAK = 1.44
/** Bark photographs a packed coordinate climbs. The same number as tools/woodland/crown.py. */
const RISE = 16

/** What every plant of a table reads each frame. */
export type Eye = {
  /** 1 when edges resolve into coverage samples, 0 when a pixel is either drawn or not. */
  soft: IUniform<number>
  /** Where the camera stands, for passes that are drawn from the sun. */
  viewer: IUniform<Vector3>
}
export const eye = (): Eye => ({ soft: { value: 1 }, viewer: { value: new Vector3() } })
/** Plants in one row of the texture that holds the records of all, four texels each. */
export const SHELF = 128

const PLANT = /* glsl */ `
  varying vec4 vHueA, vHueB;
  vec3 turned(vec3 p) {
    float c = cos(site.w), s = sin(site.w);
    return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  }
`
/** One plant, in the instance attributes that whole trees and boughs read. */
const OWN = /* glsl */ `
  // Foot of the plant, and its turn about the vertical.
  attribute vec4 site;
  // Width, height and the grade its skirt lies on.
  attribute vec4 build;
  // Autumn colour, and how closely other crowns press round this one.
  attribute vec4 hueA;
  // Second autumn colour, and the share of its pixels this level draws.
  attribute vec4 hueB;
  ${PLANT}
  // A shrub lies on the slope it grows on. A tree stands upright and only its roots follow.
  vec3 stood(vec3 p) {
    vec3 q = turned(p * build.xyx);
    float skirt = min(1., 1.8 / max(length(q.xz), .01)) * (1. - smoothstep(1.8, 4., q.y));
    q.y += dot(build.zw, q.xz) * skirt;
    return q;
  }
`
/** One plant, looked up by its number. A list of numbers can be put in a new order every frame. */
const LISTED = /* glsl */ `
  uniform highp sampler2D plants;
  // The plant, and the share of its pixels its picture draws.
  attribute vec2 listed;
  vec4 site, build, hueA, hueB;
  void find() {
    int n = int(listed.x + .5);
    ivec2 at = ivec2(n % ${SHELF} * 4, n / ${SHELF});
    site = texelFetch(plants, at, 0);
    build = texelFetch(plants, at + ivec2(1, 0), 0);
    hueA = texelFetch(plants, at + ivec2(2, 0), 0);
    hueB = texelFetch(plants, at + ivec2(3, 0), 0);
  }
  ${PLANT}
  vec3 stood(vec3 p) {
    vec3 q = turned(p * build.xyx);
    q.y += dot(build.zw, q.xz);
    return q;
  }
`
const TINT = /* glsl */ `
  varying vec4 vHueA, vHueB;
  // The lightest bark. Each tree's own is a share of it.
  const vec3 WOOD = vec3(.22, .195, .165);
  // A sheet stores light, with the masks of hue and bark as differences from it.
  vec3 decoded(vec3 texel) {
    float light = max(0., (texel.r - .4) / .6);
    return vec3(light * light * ${PEAK}, clamp((texel.r - texel.gb) / .4, 0., 1.));
  }
  // Leaf lies over leaf, lit above and dark below. A sheet scaled down has lost some of that,
  // and without it a spray looks like one large leaf.
  float crisp(float light, float much) { return .72 * pow(light / .72, much); }
  vec3 tinted(vec3 tone) {
    return tone.x * mix(mix(vHueA.rgb, vHueB.rgb, tone.y), WOOD, tone.z);
  }
  // A tree that changes its level does so pixel by pixel within a third of a second. The level
  // that comes draws the marks below its share, the one that goes, with a minus, the others.
  bool given(float share) {
    if (share >= 1.) return true;
    float mark = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    return share > 0. ? mark < share : mark >= -share;
  }
  // Sky light that comes down through autumn leaves has left its blue behind in them.
  vec3 strained(float sky) { return mix(vec3(1.18, 1., .56), vec3(1.), smoothstep(0., .95, sky)); }
  // Light finds its way down between crowded crowns, less and less towards the ground.
  float woodShade(float metres) {
    return mix(1., .45 + .55 * smoothstep(1., 12., metres), vHueA.a);
  }
`
/** Leaves pass on some of the sun that falls on their other side, brightest against the light. */
const LEAF_LIGHT = /* glsl */ `
  varying vec3 vViewPosition;
  struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
  float leafSky = 1., leafThin = 1.;
  void RE_Direct_Leaf(const in IncidentLight directLight, const in vec3 geometryPosition,
      const in vec3 geometryNormal, const in vec3 geometryViewDir,
      const in vec3 geometryClearcoatNormal, const in LambertMaterial material,
      inout ReflectedLight reflectedLight) {
    float facing = dot(geometryNormal, directLight.direction);
    float front = saturate(facing * .84 + .16);
    float against = saturate(-dot(geometryViewDir, directLight.direction));
    float through = leafThin * (.16 + .5 * against * against * against) * saturate(.7 - .5 * facing);
    // Light that has crossed a leaf comes out richer in its own colour.
    vec3 rich = material.diffuseColor * (.6 + 1.2 * material.diffuseColor);
    reflectedLight.directDiffuse += directLight.color * mix(.4, 1., smoothstep(.03, .34, leafSky))
      * (front * BRDF_Lambert(material.diffuseColor) + through * BRDF_Lambert(rich));
  }
  void RE_IndirectDiffuse_Leaf(const in vec3 irradiance, const in vec3 geometryPosition,
      const in vec3 geometryNormal, const in vec3 geometryViewDir,
      const in vec3 geometryClearcoatNormal, const in LambertMaterial material,
      inout ReflectedLight reflectedLight) {
    // The sky a leaf sees, plus what the leaves round it hand on in their own colour.
    vec3 bounce = saturate(material.diffuseColor * 1.6) * (1. - leafSky) * .5;
    reflectedLight.indirectDiffuse += irradiance * strained(leafSky) * (leafSky + bounce) * BRDF_Lambert(material.diffuseColor);
  }
  #define RE_Direct RE_Direct_Leaf
  #define RE_IndirectDiffuse RE_IndirectDiffuse_Leaf
`
const COVER = /* glsl */ `
  uniform float soft;
  // Give the edge of a leaf the width of a pixel, so that it resolves into coverage samples.
  float covered(float a, float cut) {
    float edge = (a - cut) / max(fwidth(a), 1e-3) + .5;
    return soft > .5 ? clamp(edge, 0., 1.) : step(.5, edge);
  }
`

/**
 * The sun reaches a leaf through the ones before it, a little less with every hand's breadth. So
 * the five looks three.js takes at a shadow are taken at five depths, and one leaf stands `sift`
 * metres further in than the next. Light then fades into a crown leaf by leaf instead of ending
 * along a line. The code before the lights sets `place`, on the table, and `sift`.
 */
const SUN = /* glsl */ `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
    float sunThrough(sampler2DShadow map, vec2 size, float strength, float bias, float radius,
        mat4 lens, vec3 place, vec3 sun, float sift) {
      vec3 spot = (lens * vec4(place, 1.)).xyz;
      vec3 inwards = -mat3(lens) * (vec4(sun, 0.) * viewMatrix).xyz;
      if (spot.x < 0. || spot.x > 1. || spot.y < 0. || spot.y > 1. || spot.z > 1.) return 1.;
      float turn = interleavedGradientNoise(gl_FragCoord.xy) * PI2, light = 0.;
      for (int i = 0; i < 5; i++) {
        float depth = spot.z + bias + inwards.z * (sift + (float(i) - 2.) * ${DAPPLE});
        light += texture(map, vec3(spot.xy + vogelDiskSample(i, 5, turn) * radius / size, depth));
      }
      return mix(1., light * .2, strength);
    }
  #endif
`
const LOOKED_UP = 'getShadow( directionalShadowMap[ i ],'
const SUNLIT = ShaderChunk.lights_fragment_begin
  .replaceAll(LOOKED_UP, 'sunThrough( directionalShadowMap[ i ],')
  .replaceAll(
    'vDirectionalShadowCoord[ i ] )',
    'directionalShadowMatrix[ i ], place, directLight.direction, sift )',
  )

type Shader = Parameters<MeshLambertMaterial['onBeforeCompile']>[0]
/**
 * A picture that repeats, from its place on a sheet. The border round it holds its other side
 * for thirty-two pixels, so the smallest mipmap that is still its own is the fifth.
 */
const TILED = /* glsl */ `
  vec4 tiled(vec4 at, vec2 p, vec2 dx, vec2 dy) {
    vec2 size = at.zw * vec2(textureSize(map, 0));
    dx *= size; dy *= size;
    float level = .5 * log2(max(dot(dx, dx), dot(dy, dy)));
    return textureLod(map, at.xy + fract(p) * at.zw, clamp(level, 0., 5.));
  }
`

const HEAD = /* glsl */ `
  attribute vec4 tone;
  varying vec4 vTone;
  varying float vRise;
`
/** Stand a plant's leaves and limbs on the table. */
const vertex = (unfold: string) => /* glsl */ `
  vTone = vec4(tone.r * 2., tone.g * 2. - 1., tone.ba);
  vHueA = hueA; vHueB = hueB;
  vec3 transformed = site.xyz + stood(position);
  ${unfold}
  vRise = transformed.y - site.y;
`
/**
 * A card of leaves hangs along its twig. Broad leaves point all ways, so their cards face away
 * from the trunk and lean towards the viewer, which keeps their shape from every side. Flat
 * sprays, like a hemlock's, lie level and stay so.
 */
const CARD = /* glsl */ `
  if (tone.b < .5) {
    vec2 span = (vec2(corner.x, 1. - corner.y) - .5) * ${(2 * REACH).toFixed(1)} * build.x * spread;
    float turning = length(along) * 2. - 1.;
    vec3 toward = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(cameraPosition - transformed);
    vec3 twig = normalize(turned(along)), away = normalize(turned(vec3(position.x, .5, position.z)));
    vec3 face = mix(vec3(0., 1., 0.), away, turning);
    face = normalize(face - twig * dot(twig, face) + vec3(0., 1e-4, 1e-4));
    float open = dot(face, toward), lean = ${LEAN} * turning;
    // A spray seen from its side covers less than one seen from above.
    span *= mix(1., mix(.55, 1., abs(open)), turning);
    face = normalize(toward * lean + face * (1. - lean) * mix(open < 0. ? -1. : 1., clamp(open * 3., -1., 1.), turning));
    twig = normalize(twig - face * dot(twig, face) + vec3(0., -1e-4, 1e-4));
    transformed += cross(twig, face) * span.x + twig * span.y;
  }
`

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
 * The leaves of near trees, a card for each spray, or whole middle trees, a card for each bough
 * and their limbs in the same mesh. `contrast` gives back what the size of the cards takes, and
 * `spread` makes them larger than they grew, to close the gaps a tree of few cards would show.
 */
export function leaves(
  sheet: Sheet,
  name: 'sprays' | 'boughs',
  gaze: Eye,
  contrast: number,
  spread: number,
) {
  const mat = foliage(sheet.map, name)
  mat.customProgramCacheKey = () => 'woods-leaves'
  mat.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, gaze, {
      contrast: { value: contrast },
      spread: { value: spread },
      toRelief: { value: beside(sheet, name, `${name}Relief`) },
    })
    s.vertexShader = patch(
      `${OWN}${HEAD}attribute vec2 corner;\nattribute vec3 along;\nuniform float spread;\n${s.vertexShader}`,
      {
        beginnormal_vertex: 'vec3 objectNormal = turned(normal);',
        begin_vertex: vertex(CARD),
      },
    )
    s.fragmentShader = patch(
      `${TINT}${COVER}
      uniform float contrast;
      uniform vec4 toRelief;
      varying vec4 vTone;
      varying float vRise;
      ${s.fragmentShader}`,
      {
        lights_lambert_pars_fragment: LEAF_LIGHT,
        shadowmap_pars_fragment: `#include <shadowmap_pars_fragment>\n${SUN}`,
        lights_fragment_begin: SUNLIT,
        map_fragment: `
      if (!given(vHueB.a)) discard;
      bool limb = vTone.b > .5;
      vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv), sheet = vec2(textureSize(map, 0));
      vec4 texel = textureGrad(map, vMapUv, ux * .65, uy * .65);
      float level = max(0., .5 * log2(max(dot(ux * sheet, ux * sheet), dot(uy * sheet, uy * sheet))));
      vec3 tone = decoded(texel.rgb);
      tone.y = clamp(tone.y + vTone.g, 0., 1.);
      tone.x = crisp(tone.x, contrast) * vTone.r;
      // Averaged leaves cover less than half of many pixels. Keep the crown as full as it was.
      float cover = covered(texel.a * (1. + .16 * level), .42);
      // Leaves smaller than a pixel have no edge to keep. They let light through instead.
      if (soft > .5) cover = mix(cover, saturate(texel.a * 1.3), smoothstep(1.2, 2.6, level));
      if (limb) { tone = vec3(vTone.r, 0., 1.); cover = 1.; }
      if (cover < .04) discard;
      diffuseColor = vec4(tinted(tone), cover);
      leafSky = saturate(vTone.a * 1.5) * woodShade(vRise);
      leafThin = 1. - tone.z;
    `,
        alphatest_fragment: '',
        normal_fragment_begin: `
      // Leaves take the light with the bough they hang on, and a little each its own way. The
      // relief holds the lie of a leaf across and up its picture. Find both ways here.
      vec3 normal = normalize(vNormal);
      vec3 place = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
      float sift = 0.;
      if (!limb) {
        vec3 lie = texture2D(map, vMapUv * toRelief.xy + toRelief.zw).xyz * 2. - 1.;
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
        float handed = sign(ux.x * uy.y - uy.x * ux.y);
        vec3 across = normalize(px * uy.y - py * ux.y) * handed;
        vec3 up = normalize(px * uy.x - py * ux.x) * handed;
        normal = normalize(normal + 1.6 * (across * lie.x + up * lie.y));
        sift = clamp(lie.x * 1.4 + lie.y * 1.1, -1., 1.) * ${SIFT};
      }
      vec3 nonPerturbedNormal = normal;
    `,
        normal_fragment_maps: '',
      },
    )
  }
  return mat
}

/** The trunks and limbs of near trees. */
export function bark({ map, places }: Sheet, gaze: Eye) {
  // The ground takes any mesh with an alpha test for foliage, and does not float the river
  // round it. Bark is solid, so its shader leaves the test out.
  const mat = new MeshLambertMaterial({ map, side: FrontSide, alphaTest: 0.5 })
  mat.name = 'bark'
  mat.customProgramCacheKey = () => 'woods-bark'
  mat.onBeforeCompile = (s: Shader) => {
    Object.assign(s.uniforms, gaze, {
      hideAt: { value: new Vector4().fromArray(places.bark) },
      reliefAt: { value: new Vector4().fromArray(places.barkRelief) },
    })
    s.vertexShader = patch(`${OWN}${HEAD}${s.vertexShader}`, {
      beginnormal_vertex: 'vec3 objectNormal = turned(normal);',
      begin_vertex: vertex(''),
    })
    s.fragmentShader = patch(
      `${TINT}
      uniform vec4 hideAt, reliefAt;
      varying vec4 vTone;
      varying float vRise;
      ${s.fragmentShader}`,
      {
        map_pars_fragment: `#include <map_pars_fragment>\n${TILED}`,
        map_fragment: `
      if (!given(vHueB.a)) discard;
      vec2 skin = vec2(vMapUv.x, (vMapUv.y - 1.) * ${RISE}.);
      vec2 ux = dFdx(skin), uy = dFdy(skin);
      vec3 hide = tiled(hideAt, skin, ux, uy).rgb;
      diffuseColor.rgb = hide * hide;
    `,
        alphatest_fragment: '',
        normal_fragment_maps: `
      vec3 lean = tiled(reliefAt, skin, ux, uy).xyz * 2. - 1.;
      vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
      float handed = sign(ux.x * uy.y - uy.x * ux.y);
      vec3 across = normalize(px * uy.y - py * ux.y) * handed;
      vec3 along = normalize(px * uy.x - py * ux.x) * handed;
      normal = normalize(normal * lean.z + across * lean.x + along * lean.y);
    `,
        aomap_fragment: `
      float sky = saturate(vTone.a * 1.5) * woodShade(vRise) * (.8 + .2 * smoothstep(0., .6, vRise));
      // Deep in a crown the light comes from leaf to leaf, and has their colour.
      vec3 bounce = saturate((vHueA.rgb + vHueB.rgb) * .8) * (1. - sky) * .5;
      reflectedLight.indirectDiffuse *= sky * strained(sky) + bounce;
      reflectedLight.directDiffuse *= mix(.5, 1., smoothstep(.04, .36, sky));
    `,
      },
    )
  }
  return mat
}

const views = (count: number) => /* glsl */ `
  const float GRID = ${GRID}.;
  const float CANOPY = ${CANOPY.toFixed(1)};
  uniform vec3 boxes[${count}];
  uniform vec2 insets[${count}];
  uniform vec4 frames[${count}];
  // Directions fold onto a square, an octahedron pressed flat, with the zenith in the middle.
  vec3 viewWay(vec2 cell) {
    vec2 q = cell / (GRID - 1.) * 2. - 1.;
    vec3 d = vec3((q.x + q.y) * .5, 0., (q.x - q.y) * .5);
    d.y = 1. - abs(d.x) - abs(d.z);
    return normalize(d);
  }
  vec2 viewCell(vec3 d) {
    d.y = max(d.y, 0.);
    d /= abs(d.x) + d.y + abs(d.z);
    return (vec2(d.x + d.z, d.x - d.z) * .5 + .5) * (GRID - 1.);
  }
  float tallFrom(vec3 box, float rise) { return box.z * sqrt(max(0., 1. - rise * rise)) + box.y * abs(rise); }
  vec3 acrossFrom(vec3 d) { return abs(d.y) > .9999 ? vec3(1., 0., 0.) : normalize(vec3(d.z, 0., -d.x)); }
`
/** How a picture is drawn: for the eye, or for the sun with its depth or as a flat board. */
type Pass = 'colour' | 'round' | 'flat'
const VIEW_VARYINGS = /* glsl */ `
  varying vec3 vSpot, vRay;
  flat varying vec4 vCells;
  flat varying vec4 vWeight;
  flat varying vec4 vStand;
  flat varying vec4 vBuild;
  flat varying int vKind;
  varying vec2 vBough;
`
/** Where one picture lies on the sheet, and where on it a point of the tree is found. */
const PLACED = /* glsl */ `
  struct Print { vec3 across, over, way; vec2 to, from, edge; };
  Print printed(int kind, vec2 cell) {
    vec3 box = boxes[kind];
    vec2 inset = insets[kind];
    vec4 frame = frames[kind];
    Print p;
    p.way = viewWay(cell);
    p.across = acrossFrom(p.way);
    p.over = cross(p.way, p.across);
    // Pictures run upwards from the bottom of the sheet, texture rows down from its top.
    p.to = vec2(.5, -.5) * (1. - 2. * inset) / vec2(box.y, tallFrom(box, p.way.y)) / GRID * frame.zw;
    p.from = frame.xy + vec2(cell.x + .5, GRID - cell.y - .5) / GRID * frame.zw;
    p.edge = (.5 - .25 * inset) / GRID * frame.zw;
    return p;
  }
`
const viewHead = (count: number, pass: Pass) => /* glsl */ `
  ${LISTED}
  uniform vec3 viewer;
  ${views(count)}
  ${VIEW_VARYINGS}
  ${pass === 'flat' ? `${PLACED} varying vec2 vPrint; flat varying vec4 vEdge;` : ''}
  // From the table into the metres of the tree, where its pictures were taken.
  vec3 toTree(vec3 q) {
    q.y -= dot(build.zw, q.xz);
    float c = cos(site.w), s = sin(site.w);
    return vec3(c * q.x - s * q.z, q.y, c * q.z + s * q.x) / build.xyx;
  }
`
const viewStand = (pass: Pass) => /* glsl */ `
  find();
  vHueA = hueA; vHueB = hueB;
  vStand = site; vBuild = build;
  vKind = int(hueB.a + .5);
  vec3 box = boxes[vKind];
  vec3 heart = site.xyz + vec3(0., box.x * build.y, 0.);
  // Shadows are always cast along one direction; three.js does not say so to depth materials.
  vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  bool flatLens = ${pass === 'colour' ? 'isOrthographic' : 'true'};
  vec3 lens = toTree(flatLens ? back * 400. : cameraPosition - heart);
  vec3 way = normalize(lens);
  vec3 across = acrossFrom(way), over = cross(way, across);
  // The three nearest pictures. The nearest of them shows in most pixels.
  vec2 grid = viewCell(way), cell = min(floor(grid), GRID - 2.), f = clamp(grid - cell, 0., 1.);
  vec3 near = vec3(1. - max(f.x, f.y), abs(f.x - f.y), min(f.x, f.y));
  vCells = vec4(cell, cell + (f.x > f.y ? vec2(1., 0.) : vec2(0., 1.)));
  vec2 size = vec2(box.y, tallFrom(box, way.y)) * (flatLens ? 1. : 1. + .5 * box.y / length(lens));
  vSpot = across * position.x * size.x + over * position.y * size.y;
  vRay = flatLens ? -way : vSpot - lens;
  ${
    pass === 'colour'
      ? `
    near *= near * near;
    near *= near;
    vWeight = vec4(near / (near.x + near.y + near.z), listed.y);
    vBough = position.xy * size / ${BOUGH.toFixed(1)} + site.xz;
  `
      : `
    if (near.x < max(near.y, near.z)) vCells.xy = near.y > near.z ? vCells.zw : cell + 1.;
    // Far from the camera nobody sees one bough shade the next. A crown there is a board, set a
    // little towards the sun, and nearer by it takes on its shape.
    vSpot -= vRay / length(vRay) * box.y * .12;
    vWeight = vec4(1. - smoothstep(.6, 1., distance(viewer, heart) / viewerReach));
  `
  }
  ${
    pass === 'flat'
      ? `
    Print p = printed(vKind, vCells.xy);
    vec3 q = vec3(dot(vSpot, p.across), dot(vSpot, p.over), dot(vSpot, p.way));
    vec3 r = vec3(dot(vRay, p.across), dot(vRay, p.over), dot(vRay, p.way));
    vPrint = p.from + (q.xy - r.xy / r.z * q.z) * p.to;
    vEdge = vec4(p.from - p.edge, p.from + p.edge);
  `
      : ''
  }
  vec3 transformed = heart + stood(vSpot);
`
/**
 * A picture hides what is behind it as if it stood upright on its tree's own axis, a little
 * before the trunk. Its square then keeps clear of the ground on a slope, and since no pixel
 * changes that depth, the graphics card can pass over the crowns that others hide.
 */
const UPRIGHT = /* glsl */ `
  #include <project_vertex>
  float climb = position.y * size.y * over.y / (over.y * over.y + .15);
  vec3 axis = heart + stood(vec3(0., clamp(climb, -box.z, box.z), 0.));
  axis += normalize(cameraPosition - axis) * box.y * build.x * .4;
  vec4 seat = projectionMatrix * viewMatrix * vec4(axis, 1.);
  gl_Position.z = seat.z / seat.w * gl_Position.w;
`
const viewLook = (count: number) => /* glsl */ `
  uniform vec2 reliefs[${count}];
  uniform vec4 canopyAt;
  uniform mat4 projectionMatrix;
  ${TILED}
  ${views(count)}
  ${VIEW_VARYINGS}
  ${PLACED}
  struct Seen { vec4 tone; vec3 lean; float sky; vec4 leaf; float along; };
  vec3 unfolded(vec2 p) {
    p = p * 2. - 1.;
    vec3 n = vec3(p.x, 1. - abs(p.x) - abs(p.y), p.y);
    if (n.y < 0.) n.xz = (1. - abs(n.zx)) * vec2(n.x >= 0. ? 1. : -1., n.z >= 0. ? 1. : -1.);
    return normalize(n);
  }
  vec3 turned(vec3 p) {
    float c = cos(vStand.w), s = sin(vStand.w);
    return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  }
  // Where a point of the tree stands on the table.
  vec3 stands(vec3 p) {
    vec3 q = turned(p * vBuild.xyx);
    q.y += dot(vBuild.zw, q.xz);
    return vStand.xyz + vec3(0., boxes[vKind].x * vBuild.y, 0.) + q;
  }
  // The relief of the pictures has half their size.
  vec2 low(vec2 uv) { return reliefs[vKind] + (uv - frames[vKind].xy) * .5; }
  // Where the ray through this pixel meets one picture, moved by the depth recorded there.
  Seen look(vec2 cell, bool close) {
    vec3 box = boxes[vKind];
    Print p = printed(vKind, cell);
    mat3 into = mat3(p.across, p.over, p.way);
    vec3 q = vSpot * into, r = vRay * into;
    float deep = length(box.yz);
    vec2 slide = r.xy / r.z, spot = q.xy - slide * q.z, uv = p.from + spot * p.to;
    // Neighbouring pixels may show different pictures, so the steps come from the tree itself.
    vec3 sx = dFdx(vSpot) * into, sy = dFdy(vSpot) * into;
    vec2 dx = sx.xy - slide * sx.z, dy = sy.xy - slide * sy.z;
    vec2 gx = dx * p.to * .7, gy = dy * p.to * .7;
    // Whole boughs shift at a time. The depth of single leaves would tear the picture at every hole.
    float h = (textureLod(map, low(clamp(uv, p.from - p.edge, p.from + p.edge)), 2.).a * 2. - 1.) * deep;
    vec2 at = spot + slide * h;
    uv = clamp(p.from + at * p.to, p.from - p.edge, p.from + p.edge);
    Seen s;
    s.tone = textureGrad(map, uv, gx, gy);
    if (s.tone.a < .2) discard;
    vec4 shape = textureGrad(map, low(uv), gx * .5, gy * .5);
    s.lean = unfolded(shape.xy);
    s.sky = shape.z;
    // Nearer than its picture was taken, a crown gets its single leaves back from a patch of
    // foliage that repeats. Further off the patch averages out to nothing.
    if (close) s.leaf = tiled(canopyAt, vec2(at.x, -at.y) / CANOPY + cell * vec2(.37, .61), dx / CANOPY, dy / CANOPY);
    s.along = ((shape.a * 2. - 1.) * deep - q.z) / r.z;
    return s;
  }
  float marked(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  // Which of its three pictures a tree shows here. It changes from bough to bough. Pixels that
  // took turns would show as a pattern of dots, and to mix the pictures costs too much.
  vec2 chosen() {
    vec2 i = floor(vBough), f = vBough - i;
    f *= f * (3. - 2. * f);
    float pick = mix(
      mix(marked(i), marked(i + vec2(1., 0.)), f.x),
      mix(marked(i + vec2(0., 1.)), marked(i + 1.), f.x), f.y);
    pick = smoothstep(.1, .9, pick);
    return pick < vWeight.x ? vCells.xy : pick < vWeight.x + vWeight.y ? vCells.zw : vCells.xy + 1.;
  }
`

/**
 * Every plant beyond the middle distance is one square with a picture of its tree from this
 * side, one of sixty-four. The picture knows its own depth, so it takes the light as the tree
 * itself does. All plants cast their shadows this way: the ones near the camera with the shape
 * of their crowns, so that bough shades bough, and the others as flat boards.
 */
export function pictures({ map, places }: Sheet, kinds: readonly View[], plants: Texture, gaze: Eye) {
  const n = kinds.length
  const uniforms = {
    ...gaze,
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
    s.vertexShader = patch(`${viewHead(n, 'colour')}\n${s.vertexShader}`, {
      beginnormal_vertex: 'vec3 objectNormal = vec3(0., 1., 0.);',
      begin_vertex: viewStand('colour'),
      project_vertex: UPRIGHT,
    })
    s.fragmentShader = patch(`${TINT}${COVER}${s.fragmentShader}`, {
      lights_lambert_pars_fragment: `${LEAF_LIGHT}\n${viewLook(n)}`,
      shadowmap_pars_fragment: `#include <shadowmap_pars_fragment>\n${SUN}`,
      map_fragment: `
      if (!given(vWeight.w)) discard;
      Seen seen = look(chosen(), true);
      vec3 tone = decoded(seen.tone.rgb);
      float leafy = 1. - tone.z;
      // Fewer leaves shade one another in a picture than on the boughs it takes over from.
      tone.x = mix(tone.x, crisp(tone.x * seen.leaf.g * 2., 1.5) * .84, leafy);
      diffuseColor.a = covered(seen.tone.a + (seen.leaf.a - .5) * .5 * leafy, .44);
      if (diffuseColor.a < .04) discard;
      vec3 place = stands(vSpot + vRay * seen.along);
      float sift = clamp((.5 - seen.leaf.a) * 4., -1., 1.) * leafy * ${SIFT};
      vec3 lean = turned(seen.lean);
      diffuseColor.rgb = tinted(tone);
      leafSky = saturate(seen.sky * 1.5) * woodShade(place.y - vStand.y);
      leafThin = leafy;
    `,
      alphatest_fragment: '',
      normal_fragment_begin: `vec3 normal = normalize((viewMatrix * vec4(lean, 0.)).xyz);
       vec3 nonPerturbedNormal = normal;`,
      normal_fragment_maps: '',
      lights_fragment_begin: SUNLIT,
    })
  }
  const shade = (pass: 'round' | 'flat', head: string, body: string) => {
    const mat = new MeshDepthMaterial({ side: DoubleSide })
    mat.name = `picture-shade-${pass}`
    mat.customProgramCacheKey = () => `woods-shade-${pass}-${n}`
    mat.onBeforeCompile = (s: Shader) => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader = patch(`uniform float viewerReach;\n${viewHead(n, pass)}\n${s.vertexShader}`, {
        begin_vertex: viewStand(pass),
      })
      s.fragmentShader = patch(s.fragmentShader, {
        map_pars_fragment: `#include <map_pars_fragment>\n${head}`,
        map_fragment: body,
        alphatest_fragment: '',
      })
    }
    return mat
  }
  return {
    colour,
    /** How far from the camera a crown still shades itself, in metres. */
    reach: uniforms.viewerReach,
    // It is drawn from the sun, a little inside the crown, so that leaves do not shade themselves.
    round: shade(
      'round',
      viewLook(n),
      `
      Seen seen = look(vCells.xy, false);
      if (seen.tone.a < .42) discard;
      vec4 q = projectionMatrix * viewMatrix * vec4(stands(vSpot + vRay * (seen.along + .15) * vWeight.x), 1.);
      gl_FragDepth = clamp(q.z / q.w * .5 + .5, 0., 1.);
    `,
    ),
    flat: shade(
      'flat',
      'varying vec2 vPrint; flat varying vec4 vEdge;',
      'if (texture2D(map, clamp(vPrint, vEdge.xy, vEdge.zw)).a < .42) discard;',
    ),
  }
}
