import { DoubleSide, MeshLambertMaterial, Quaternion, Vector3 } from 'three'
import type { Field } from '../world/field.ts'
import { clamp, cos, max, noise, PI, sin, smooth } from '../world/math.ts'
import { crest, shoulder } from './ballast.ts'
import { type Bedrock, soilOf } from './bedrock.ts'
import type { topography } from './landscape.ts'
import type { Maps } from './materials.ts'
import { type Heap, type Kit, Scatter } from './scatter.ts'
import type { Ways } from './ways.ts'

// Ground plants for Appalachian land, modelled in Blender blade by blade
// (tools/scenery/undergrowth.py). Patches of sward close over open ground: broomsedge in tall
// drifts and dry grass between. Brambles and seedheads thicken the edge of the woods, and under the
// trees lie leaves, ferns and dead wood. Everything that grows stays off the ballast, the lanes and
// the building sites, and loose stone lies along the shoulders of the track and past their foot.

const { floor } = Math
const fract = (x: number) => x - floor(x)

/** Half the width a blade's alpha of one stands for, as in undergrowth.py. */
const WIDE = 0.03

export type Air = { seconds: { value: number }; lines: { value: number } }

function plants(maps: Maps, air: Air) {
  const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })
  mat.customProgramCacheKey = () => 'undergrowth'
  mat.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, { ...air, mixedSoil: { value: maps.scrub } })
    program.vertexShader = `uniform float seconds, lines; uniform sampler2D mixedSoil; varying float thin; varying vec3 grit;\n${program.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        // A blade's normal says which way is across it. It is lit as part of a sward: mostly from
        // above, each blade turned a little its own way, so some catch the sun and some do not.
        vec3 across=objectNormal;
        bool rubble=color.a>.99, blade=color.a>.002&&!rubble;
        thin=rubble?0.:1.;
        if(rubble) objectNormal=normal;
        else if(blade) objectNormal=normalize(vec3(.5*sin(position.x*31.+position.z*17.),.8,.5*cos(position.z*37.-position.x*13.)));
        else if(objectNormal.y<0.) objectNormal=-objectNormal;
      `,
      )
      .replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        mat3 stand=mat3(instanceMatrix);
        vec3 root=instanceMatrix[3].xyz;
        float size2=dot(stand[0],stand[0]);
        vec3 leaf=stand*position;
        grit=root+leaf;
        float gust=.62*sin(seconds*1.1+root.x*.13+root.z*.09)+.3*sin(seconds*2.7+root.x*.8-root.z*.6);
        vec3 bend=vec3(.05,0.,.034)*gust*leaf.y*leaf.y;
        // A blade never gets thinner than about a pixel, or a meadow would sparkle.
        if(blade){
          float far=distance(cameraPosition,root+leaf);
          float spread=max(0.,.8*far/(projectionMatrix[1][1]*lines)-color.a*${WIDE.toFixed(3)}*sqrt(size2));
          // The far tuft can also be the fallback in a crowded foreground. Only fan
          // out its two root vertices once the individual straws are too small to see.
          if(color.a>.97) spread=.068*sqrt(size2)*smoothstep(2.,13.,far/projectionMatrix[1][1]);
          bend+=normalize(stand*across)*spread;
        }
        transformed+=bend*stand/size2;
      `,
      )
      .replace(
        '#include <color_vertex>',
        `
        #include <color_vertex>
        // The same slow drifts of dry and damp that colour the ground colour what grows on it.
        vec2 plot=instanceMatrix[3].xz;
        vec3 broad=sqrt(textureLod(mixedSoil,mat2(.008,.012,-.012,.008)*plot,2.).rgb);
        float own=fract(sin(dot(plot,vec2(12.9898,78.233)))*43758.5453);
        vColor.rgb*=(.84+.3*own)*mix(vec3(1.),mix(vec3(1.05,.98,.9),vec3(.84,1.02,.74),smoothstep(.55,.85,broad.g+(own-.5)*.25)*.5),thin);
      `,
      )}`
    program.fragmentShader =
      `uniform sampler2D mixedSoil; varying float thin; varying vec3 grit;\n${program.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        // Fade every spray at the lens, leaving loose ballast alone. A fine screen of holes
        // softens in the film's foreground blur without sorting or a transparent pass.
        if(thin>.5 && vViewPosition.z<1.5){
          float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          if(grain>=smoothstep(.65,1.5,length(vViewPosition))) discard;
        }
        // Broken stone is mottled. A plant's colour is all in its blades.
        if(thin<.5) diffuseColor.rgb*=.3+2.1*textureLod(mixedSoil,grit.xz*2.3+grit.y*vec2(1.9,-1.4),.5).r;
      `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
        float faceDirection=1.;
        vec3 normal=normalize(vNormal);
      `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          // Dry blades and thin leaves let the low sun through. The light still carries the
          // shadow it was given above, so nothing glows in the shade.
          float through=max(0.,-dot(normalize(vViewPosition),directLight.direction));
          reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*thin*(.05+.42*through*through*through);
        #endif
      `,
        )
  }
  return mat
}

/** Tall broomsedge shows from much farther off than anything else that grows here. */
const REACH = { sedge: 176, far: 112, close: 34 }
const TALL = REACH.sedge / REACH.far

export function undergrowth(
  field: () => Field,
  earth: ReturnType<typeof topography>,
  rock: Bedrock,
  ways: Ways,
  kit: Kit,
  maps: Maps,
  air: Air,
) {
  const id = (name: string) => kit.models.findIndex((m) => m.name === name)
  const sedge = id('Sedge'),
    grass = id('Grass'),
    tuft = id('Tuft'),
    seedhead = id('Seedhead'),
    fern = id('Fern'),
    bramble = id('Bramble'),
    leaves = id('Leaves'),
    sticks = id('Sticks'),
    stones = id('Stones')
  const at = new Vector3(),
    turn = new Quaternion(),
    up = new Vector3(0, 1, 0),
    lean = new Vector3(),
    tilt = new Quaternion(),
    scale = new Vector3(),
    sink = new Vector3(),
    fall = { x: 0, z: 0 }

  function plant(
    heap: Heap,
    model: number,
    x: number,
    y: number,
    z: number,
    size: number,
    reach: number,
    dice: number,
    normal?: Vector3,
  ) {
    turn.setFromAxisAngle(up, dice * 2 * PI * 7.3)
    // Leaves, sticks and stones lie along the slope. What grows, grows up.
    if (normal) turn.premultiply(tilt.setFromUnitVectors(up, normal))
    sink.set(0, normal ? -0.12 : -1.1 * size, 0)
    heap.put(model, at.set(x, y, z), turn, scale.setScalar(size), reach, sink, 1.6 * size)
  }

  /** A patch of sward. Laid side by side they make a meadow, so each follows the lie of the land. */
  function patch(
    f: Field,
    heap: Heap,
    model: number,
    x: number,
    y: number,
    z: number,
    wide: number,
    tall: number,
    reach: number,
    dice: number,
  ) {
    const g = 0.55
    fall.x = (f.at(x + g, z) - f.at(x - g, z)) / (2 * g)
    fall.z = (f.at(x, z + g) - f.at(x, z - g)) / (2 * g)
    turn.setFromAxisAngle(up, dice * 2 * PI * 7.3)
    scale.set(wide, wide * tall, wide)
    sink.set(0, -1.1 * wide * tall, 0)
    heap.put(model, at.set(x, y - 0.02, z), turn, scale, reach, sink, 1.3 * wide, 1, fall)
  }

  /** The state of the ground at a spot, or nothing where no plant may stand. */
  function spot(
    f: Field,
    duff: { getX(i: number): number; getY(i: number): number },
    x: number,
    z: number,
  ) {
    const { width, depth } = f.layout
    const i = Math.round(x + width / 2),
      j = Math.round(z + depth / 2)
    if (i < 1 || j < 1 || i >= width || j >= depth) return
    const k = j * f.stride + i
    const y = f.at(x, z)
    const rail = f.rail[k] < 9 ? ways.gap(x, y, z) : 1000
    if (rail < f.profile.ballastToe + 0.05 || f.site[k] > 0.35 || f.portal[k]) return
    if (f.at(x, z, f.lane) > 0.07) return
    const slope = f.slope(x, z)
    if (y < 0.24 || slope > 0.92) return
    return { y, rail, slope, litter: duff.getX(k), dust: duff.getY(k), trodden: f.site[k] }
  }

  /** Loose ballast: thick on the shoulder, thinning out past its foot. */
  function spill(f: Field, x: number, z: number, dice: number, other: number) {
    const { ballastTop: top, ballastToe: toe } = f.profile
    const y = f.at(x, z)
    const spot = ways.beside(x, y, z)
    if (!spot || spot.across < top || spot.across > toe + 1.3 || f.at(x, z, f.lane) > 0.07) return
    if (dice > 0.6 * smooth(toe + 1.3, toe - 0.2, spot.across)) return
    const line = shoulder(f.profile, spot.x, spot.z, spot.side, 1)
    const surface = (across: number) => max(y, spot.y + crest(line, across))
    // Tip the patch to the slope of the shoulder, which falls away from the track.
    const fall = (surface(spot.across - 0.2) - surface(spot.across + 0.2)) / 0.4
    const { ahead, side } = spot
    lean.set(-ahead.z * side * fall, 1, ahead.x * side * fall).normalize()
    return { y: surface(spot.across), size: 0.75 + 0.5 * other }
  }

  function sow(x0: number, z0: number, size: number, heap: Heap, close: boolean) {
    const f = field()
    const duff = earth.surface.geometry.getAttribute('duff')
    if (!duff) return
    const step = close ? 0.56 : 1.15
    const n = Math.round(size / step)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const seed =
          sin((x0 + i * step) * 91.7 + (z0 + j * step) * 47.3 + (close ? 5.1 : 0)) * 43758.5453
        const a = fract(seed),
          b = fract(seed * 7.13),
          c = fract(seed * 53.7),
          d = fract(seed * 191.3)
        const x = x0 + (i + a) * step,
          z = z0 + (j + b) * step
        const r = REACH[close ? 'close' : 'far'] * (0.42 + 0.58 * Math.sqrt(d))
        if (close && f.at(x, z, f.rail) < f.profile.ballastToe + 1.5) {
          const loose = spill(f, x, z, c, b)
          if (loose) {
            plant(heap, stones, x, loose.y, z, loose.size, r, a, lean)
            continue
          }
        }
        const s = spot(f, duff, x, z)
        if (!s) continue
        const { y, rail, slope, litter, dust, trodden } = s
        const open = 1 - smooth(0.2, 0.62, litter)
        const edge = 4 * litter * (1 - litter)
        const drift = noise(x * 0.045, z * 0.045) + 0.5 * noise(x * 0.19 + 9, z * 0.19)
        const weedy = noise(x * 0.071 + 31, z * 0.071)
        const damp = max(smooth(9, 1.5, y), 0.35 + 0.5 * noise(x * 0.03 - 17, z * 0.03))
        // The section gang keeps the first metres beside the track low and thin.
        const verge = smooth(6.5, 3.6, rail)
        const thin =
          (1.001 - clamp(dust * 2.4)) * (1 - 0.7 * trodden) * (1 - 0.3 * smooth(0.5, 0.9, slope))
        let pick = c / thin
        const take = (share: number) => {
          pick -= share
          return pick < 0
        }
        // Sward closes over open ground, but for a margin beside the ballast, lanes and buildings.
        const margin =
          rail < f.profile.ballastToe + 0.75 || trodden > 0.12 || f.at(x, z, f.lane) > 0.01
        if (!close) {
          const lush = 0.75 + 0.5 * smooth(-0.6, 0.6, noise(x * 0.11 + 4, z * 0.11 - 23))
          // What stands out goes first, then broomsedge in its drifts, then grass over the rest.
          if (take((0.03 * open + 0.2 * edge) * (1 - 0.6 * verge) * smooth(0, 0.5, weedy)))
            plant(heap, seedhead, x, y - 0.02, z, 0.75 + 0.5 * b, r * 0.85, a)
          else if (take((0.012 * open + 0.2 * edge) * (1 - verge) * smooth(0.25, -0.4, weedy)))
            plant(heap, bramble, x, y - 0.03, z, 0.75 + 0.6 * b, r, a)
          else if (take((1 - open) * 0.13 * damp + edge * 0.08 * damp))
            plant(heap, fern, x, y - 0.01, z, 0.85 + 0.55 * b, r * 0.8, a)
          else if (margin) continue
          else if (take(open * (1 - verge) * smooth(-0.12, 0.22, drift)))
            patch(f, heap, sedge, x, y, z, 0.88 + 0.3 * b, lush, r * TALL, a)
          else if (take(open))
            patch(f, heap, grass, x, y, z, 0.92 + 0.3 * b, lush * (1 - 0.35 * verge), r, a)
          continue
        }
        if (take(open * (margin ? 0.42 : 0.1)))
          plant(heap, tuft, x, y - 0.015, z, 0.7 + 0.6 * b, r, a)
        else if (take(0.05 + 0.3 * litter + 0.1 * verge)) {
          const g = 0.35
          lean
            .set(f.at(x - g, z) - f.at(x + g, z), 2 * g, f.at(x, z - g) - f.at(x, z + g))
            .normalize()
          if (b < 0.07) plant(heap, sticks, x, y, z, 0.7 + 0.8 * a, r, a, lean)
          else plant(heap, leaves, x, y + 0.004, z, 0.75 + 0.5 * b, r, a, lean)
        } else if (take((1 - open) * 0.05 * damp + edge * 0.05))
          plant(heap, fern, x, y - 0.01, z, 0.6 + 0.5 * b, r, a)
        else if (take(0.05 * verge * smooth(0, 0.5, weedy)))
          plant(heap, seedhead, x, y - 0.02, z, 0.5 + 0.3 * b, r, a)
      }
    if (close) return
    // Soil gathers on the benches of a rock face, and something always roots in it.
    for (const block of rock.blocks(x0, z0, size)) {
      if (block.bench < 0.45 || block.worn > 0.6 || block.dice > 0.62) continue
      const a = fract(block.dice * 91.3),
        b = fract(block.dice * 57.7),
        c = fract(block.dice * 311.1)
      // A broken end has no soil. Elsewhere set roots behind the lip and clear of the sloping ends of the ledge.
      const back = 0.34 + (block.bench - 0.45) * a,
        along = (b - 0.5) * block.width * 0.56
      const x = block.x - sin(block.yaw) * back + cos(block.yaw) * along,
        z = block.z - cos(block.yaw) * back - sin(block.yaw) * along
      const model =
        c < 0.34 ? fern : c < 0.72 ? tuft : c < 0.86 && block.bench > 1 ? bramble : seedhead
      const size = (model === bramble ? 0.55 : 0.7) + 0.5 * a
      plant(heap, model, x, soilOf(block), z, size, 40 + 45 * b, b)
    }
  }

  return new Scatter('Undergrowth', {
    kit,
    material: plants(maps, air),
    cell: 16,
    reach: REACH.sedge,
    near: [11, 34],
    room: [110, 300, 500],
    rooms: { Sedge: [110, 500, 3000], Grass: [130, 600, 3600] },
    shadows: 1,
    compact: true,
    dull: true,
    height: (x, z) => field().at(x, z),
    lay: (x, z, size, heap) => sow(x, z, size, heap, false),
    close: { reach: REACH.close, lay: (x, z, size, heap) => sow(x, z, size, heap, true) },
    stamp() {
      // The litter under the trees has to be known before anything is planted in it.
      earth.follow()
      return earth.painted()
    },
  })
}
