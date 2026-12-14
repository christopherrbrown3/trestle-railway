import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Frustum,
  Group,
  type Material,
  Matrix4,
  type MeshStandardMaterial,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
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
  mesh.setIndex(faces)
  mesh.computeVertexNormals()
  const surface = addMesh(group, mesh, soil(maps, winter))
  const waterMat = waterIndices.length ? water(maps, winter) : undefined
  if (waterMat) {
    const liquid = new BufferGeometry()
    liquid.setAttribute('position', new Float32BufferAttribute(waterPositions, 3))
    liquid.setAttribute('bottom', new Float32BufferAttribute(depths, 1))
    liquid.setIndex(waterIndices)
    mountLake(group, liquid, waterMat, reaches)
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

/** Use the lake itself as the clipping plane. The dry vertices in the indexed
 * grid cover the whole table, so test just the wet reaches before a second pass. */
function mountLake(group: Group, geometry: BufferGeometry, mat: ShaderMaterial, reaches: Box3[]) {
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
    const [renderer, , camera] = args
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
