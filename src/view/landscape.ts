import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  type MeshStandardMaterial,
  ShaderMaterial,
  Vector3,
} from 'three'
import { contactShadows, type Field } from '../world/field.ts'
import { abs, clamp, max, min, noise } from '../world/math.ts'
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

/** Indexed terrain. The CPU grid also bakes soft contact shading and soil variation. */
export function topography(field: Field, maps: Maps) {
  const group = new Group()
  const { width: w, depth: d } = field.layout
  const winter = field.layout.land === 'winter'
  const { heights, portal, stride } = field
  const n = heights.length
  const points = new Float32Array(n * 3),
    colors = new Float32BufferAttribute(n * 3, 3),
    ambient = new Float32Array(n),
    masks = new Float32Array(n * 3)
  const faces: number[] = []
  const waterIndices: number[] = []
  const waterPositions = new Float32Array(n * 3)
  const depths = new Float32Array(n)
  for (let j = 0; j <= d; j++) {
    const z = j - d / 2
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
        if (min(y, heights[b], heights[c], heights[e]) < 0.3) waterIndices.push(a, b, e, e, b, c)
      }
    }
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(points, 3))
  mesh.setAttribute('pavement', new Float32BufferAttribute(field.lane, 1))
  mesh.setAttribute('ground', new Float32BufferAttribute(masks, 3))
  mesh.setAttribute('color', colors)
  mesh.setIndex(faces)
  mesh.computeVertexNormals()
  const surface = addMesh(group, mesh, soil(maps, winter))
  const waterMat = water(maps, winter)
  if (waterIndices.length) {
    const liquid = new BufferGeometry()
    liquid.setAttribute('position', new Float32BufferAttribute(waterPositions, 3))
    liquid.setAttribute('bottom', new Float32BufferAttribute(depths, 1))
    liquid.setIndex(waterIndices)
    addMesh(group, liquid, waterMat, false)
  }
  benchwork(group, field, maps)
  // The cut surface can outlive many changes of planting. Repaint just its
  // vertex colours when an edit commits, leaving all other buffers resident.
  function shade(next: Field) {
    contactShadows(next)
    for (let i = 0; i < n; i++) {
      const ao = max(0.18, ambient[i] * (1 - next.cover[i]))
      colors.setXYZ(i, ao, ao, ao)
    }
    colors.needsUpdate = true
  }
  return { group, waterMat, surface, shade }
}

/** Four rippling normal fields break the alpine environment reflection into small glints. */
function water(maps: Maps, winter: boolean) {
  const m = new ShaderMaterial({
    uniforms: {
      seconds: { value: 0 },
      sun: { value: new Vector3(0.52, 0.71, 0.48).normalize() },
      env: { value: maps.alps },
      normalTex: { value: maps['rock-n'] },
      light: { value: new Color(0xffffff) },
      ice: { value: winter ? 0.7 : 0 },
    },
    vertexShader: `
   attribute float bottom;
   varying float bed;
   varying vec3 anchor;
   void main(){
    bed=bottom;
    anchor=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `
   #include <common>
   uniform float seconds,ice;
   uniform sampler2D normalTex,env;
   uniform vec3 sun,light;
   varying float bed;
   varying vec3 anchor;
   void main(){
    float t=seconds*(1.-ice);
    vec2 uv=anchor.xz;
    vec3 a=texture2D(normalTex,uv*vec2(.025,.061)-vec2(.019,.034)*t).rgb;
    vec3 b=texture2D(normalTex,uv.yx*vec2(.121,.077)-vec2(.021,-.014)*t).rgb;
    vec2 ripple=(a.xy+b.yx-1.)*.14;
    vec3 n=normalize(vec3(ripple.x,1.,ripple.y));
    vec3 viewDir=normalize(cameraPosition-anchor);
    vec3 ray=reflect(-viewDir,n);
    vec3 gloss=texture2D(env,equirectUv(ray)).rgb;
    float fresnel=pow(1.-max(0.,dot(n,viewDir)),3.);
    float foam=smoothstep(-.63,0.,bed+a.x*.38-.12);
    vec3 stream=mix(vec3(.069,.208,.152),vec3(.013,.078,.068),smoothstep(.05,4.6,-bed+ripple.x*3.));
    vec3 c=mix(stream,gloss,.047+.71*fresnel);
    c=mix(c,vec3(.34,.49,.44),foam*pow(b.x,2.));
    c+=pow(max(0.,dot(ray,sun)),370.)*vec3(6.,5.5,4.);
    if(ice>.0){
      vec2 drift=texture2D(normalTex,uv*.023).xy-.5;
      float mottling=.5+.5*sin(dot(uv,vec2(.127,.222))+drift.y*3.1+b.x);
      float frost=smoothstep(-3.8,-.13,bed+drift.x*1.6)*.48+.26*mottling;
      vec3 deep=mix(vec3(.065,.19,.223),vec3(.44,.64,.70),.25+.54*frost);
      float fissure=abs(sin(.45*uv.x-.19*uv.y+drift.x*1.05+cos(.48*uv.y)));
      float cut=1.-smoothstep(.0,.047+fwidth(fissure),fissure);
      vec3 surface=mix(deep,vec3(.84,.94,.98),clamp(frost*frost+cut*.19+.15*foam,0.,1.));
      c=mix(c,mix(surface,gloss,.13+.36*fresnel),.89);
    }
    gl_FragColor=vec4(c*light,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  })
  return m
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
