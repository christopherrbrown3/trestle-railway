import {
  ACESFilmicToneMapping,
  Color,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  type Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { clamp } from '../world/math.ts'
import type { Lamplight } from './lamplight.ts'

export const qualityLevels = ['auto', 'economy', 'fine', 'studio'] as const
export type Quality = (typeof qualityLevels)[number]

// Cross the multisampling threshold in one step on a heavily loaded GPU. Going
// back costs a large allocation, so wait for sustained headroom before trying.
const scales = [1, 0.93, 0.85, 0.75, 0.65]
export class AutoResolution {
  private level = 0
  private settling = 18
  private count = 0
  private elapsed = 0
  private fast = 0
  get scale() {
    return scales[this.level]
  }
  sample(dt: number) {
    if (!(dt > 0 && dt <= 0.36)) return false
    if (this.settling > 0) {
      this.settling--
      return false
    }
    // A long frame due to a modal or a save should have little influence.
    this.elapsed += Math.min(0.08, dt)
    if (++this.count < 32) return false
    const mean = this.elapsed / this.count
    this.count = 0
    this.elapsed = 0
    this.fast = mean < 0.0185 ? this.fast + 1 : 0
    const previous = this.level
    // A device capped at 30 Hz should keep usable detail once MSAA is off.
    if (mean > (this.level >= 2 ? 0.037 : 0.028)) {
      const step = mean > 0.033 && this.level === 0 ? 2 : 1
      this.level = Math.min(scales.length - 1, this.level + step)
    } else if (this.level > 0 && this.fast >= (this.level === 2 ? 36 : 8)) {
      this.level--
    }
    if (this.level === previous) return false
    this.fast = 0
    this.settling = 18
    return true
  }
}

/** A single linear pass keeps the lens small enough to run on mobile tile renderers. */
export class Film {
  readonly renderer: WebGLRenderer
  readonly output = new Scene()
  readonly projection = new OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private screen = new PlaneGeometry(2, 2)
  private target?: WebGLRenderTarget
  private material: ShaderMaterial
  private page: Mesh<PlaneGeometry, ShaderMaterial>
  /** The same print with a valley's air in it, by day and with the lamps lit. */
  private prints: Partial<Record<'AIR' | 'LAMPS', ShaderMaterial>> = {}
  private hdr: boolean
  private allowedSamples = 0
  private auto = new AutoResolution()
  quality: Quality = 'auto'
  /** Where the air begins to take the colour from far woods, where it is done, and how much. */
  air?: Vector3
  /** The lamps and windows that light the picture by night, on land that has them. */
  lamps?: Lamplight
  width = 0
  height = 0
  calls = 0
  triangles = 0
  constructor(canvas: HTMLCanvasElement) {
    const r = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer = r
    r.toneMapping = ACESFilmicToneMapping
    r.shadowMap.type = PCFShadowMap
    r.shadowMap.enabled = true
    r.info.autoReset = false
    const gl = r.getContext() as WebGL2RenderingContext
    this.hdr = !!(
      r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float')
    )
    if (this.hdr) {
      const counts = gl.getInternalformatParameter(
        gl.RENDERBUFFER,
        gl.RGBA16F,
        gl.SAMPLES,
      ) as Int32Array
      this.allowedSamples = counts.length ? counts[counts.length - 1] : 0
    }
    this.material = new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        photo: { value: null },
        depths: { value: null },
        pixel: { value: new Vector2() },
        clip: { value: new Vector2() },
        focus: { value: 40 },
        blur: { value: 1 },
        darken: { value: 1 },
        filmGrain: { value: 1 },
      },
      vertexShader: `varying vec2 st;
      void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: `
      varying vec2 st;
      uniform vec2 clip,pixel;
      uniform sampler2D photo,depths;
      uniform float focus,blur,darken,filmGrain;
      #ifdef AIR
      uniform vec3 air;
      #endif
      #ifdef LAMPS
      uniform sampler2D pools;
      uniform vec3 shade;
      uniform float dark;
      // What a surface shows by night is the shade it stands in times its own colour, so
      // dividing by the shade gives the colour the lamplight falls on. Whatever is far brighter
      // than the shade could make it is a lamp or a lit window itself, and catches nothing.
      vec3 photograph(vec2 xy){
        vec3 c=texture2D(photo,xy).rgb;
        vec4 lit=texture2D(pools,xy);
        vec3 own=c/shade;
        float glows=smoothstep(4.,9.,max(own.r,max(own.g,own.b)));
        return c+min(own,.8)*lit.rgb*(1.-glows)+vec3(1.,.6,.29)*lit.a;
      }
      #else
      #define photograph(xy) texture2D(photo,xy).rgb
      #endif
      float distanceFromEye(vec2 xy){
        float d=texture2D(depths,xy).r;
        return clip.x*clip.y/(clip.y - d*(clip.y-clip.x));
      }
      float hash(vec2 p){return fract(52.982*(fract(dot(p,vec2(.06711056,.00583715)))));}
      void main(){
        float z=distanceFromEye(st);
        float defocus=abs(1.-focus/z);
        float radius=min(1.,max(0.,defocus-.055)*1.7)*blur;
        float seed=hash(gl_FragCoord.xy);
        vec2 rad=vec2(cos(seed*6.28),sin(seed*6.28));
        mat2 turn=mat2(-.7374,.6755,-.6755,-.7374);
        #ifdef LAMPS
        // A star is a point, so open sky keeps its focus. Sky between leaves blurs with them.
        if(z>clip.y*.96 && radius>.36){
          float open=1.;
          for(int i=0;i<4;i++){
            rad=turn*rad;
            open*=step(clip.y*.9,distanceFromEye(st+rad*pixel*radius));
          }
          radius*=1.-open;
        }
        #endif
        vec3 base=photograph(st);
        vec3 c=base;
        float weight=1.;
        if(radius>.36){
          for(int i=0;i<16;i++){
            rad=turn*rad;
            vec2 xy=st+rad*pixel*radius*sqrt((float(i)+.5)/16.);
            float zz=distanceFromEye(xy);
            float w=zz<z*.945 && zz>focus*.90 ? .04:1.;
            vec3 sampleColor=photograph(xy);
            w*=1.+.25*min(3.,sampleColor.g);
            c+=sampleColor*w;
            weight+=w;
          }
        }
        c/=weight;
        // Paired depth comparisons suppress occlusion on uniformly sloping planes.
        float shade=0.;
        if(z<160. && radius<2.){
          float span=clamp(.29/pixel.y/z,1.5,13.);
          for(int i=0;i<4;i++){
            rad=turn*rad;
            vec2 off=rad*span*pixel*(.42+.17*float(i));
            float a=z-distanceFromEye(st+off), b=z-distanceFromEye(st-off);
            float valid=1.-smoothstep(.27,1.55,max(abs(a),abs(b)));
            shade+=valid*smoothstep(.007,.26,a+b);
          }
        }
        c*=1.-.105*shade*darken;
        vec2 lens=st-.5;
        c*=1.035-.49*dot(lens,lens);
        #ifdef AIR
        // Far woods lose their colour to the air before they lose their light.
        float grey=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,grey*vec3(.86,.99,1.2),air.z*smoothstep(air.x,air.y,z)*step(z,clip.y*.96));
        #endif
        #ifdef LAMPS
        // In deep shadow the eye and the plate both lose colour before they lose form, so the
        // autumn leaves turn grey outside the pools of lamplight.
        c=mix(grey*vec3(.93,.99,1.09),c,mix(1.,.3+.7*smoothstep(.012,.15,grey),dark));
        #endif
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb=mix(vec3(dot(gl_FragColor.rgb,vec3(.22,.67,.11))),gl_FragColor.rgb,1.07);
        gl_FragColor.rgb+=(seed-.5)*(.008*filmGrain);
      }`,
    })
    this.page = new Mesh(this.screen, this.material)
    this.output.add(this.page)
  }
  /** Auto's adaptive resolution scale, which the stock level picker reads (plan 2.7.2). */
  get adaptive() {
    return this.auto.scale
  }
  setQuality(level: Quality) {
    this.quality = level
    this.auto = new AutoResolution()
    this.resize(true)
  }
  resize(force = false) {
    const { renderer: r, quality: q } = this
    const canvas = r.domElement
    const width = canvas.clientWidth || window.innerWidth
    const height = canvas.clientHeight || window.innerHeight
    if (!force && width === this.width && height === this.height) return
    this.width = width
    this.height = height
    const maxPixels =
      q === 'studio' ? 5100000 : q === 'economy' ? 1120000 : q === 'fine' ? 2900000 : 2200000
    const density =
      Math.min(
        window.devicePixelRatio || 1,
        q === 'studio' ? 2 : q === 'economy' ? 1 : 1.55,
        Math.sqrt(maxPixels / (width * height)),
      ) * this.auto.scale
    r.setPixelRatio(density)
    r.setSize(width, height, false)
    this.target?.dispose()
    this.target = undefined
    const w = canvas.width,
      h = canvas.height
    if (this.hdr && q !== 'economy') {
      this.target = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthTexture: new DepthTexture(w, h, UnsignedIntType),
        samples: q !== 'auto' || this.auto.scale > 0.86 ? Math.min(4, this.allowedSamples) : 0,
      })
      const u = this.material.uniforms
      u.photo.value = this.target.texture
      u.depths.value = this.target.depthTexture
      u.pixel.value.set(1 / w, 1 / h)
    }
  }
  /** Rate-limit resolution changes and disregard shader warm-up and background tabs. */
  adapt(dt: number) {
    if (this.quality === 'auto' && this.auto.sample(dt)) this.resize(true)
  }
  /** Whether the next picture has the light of its lamps laid over it. */
  get lamplit() {
    return !!(this.target && this.air && this.lamps?.power)
  }
  draw(scene: Scene, camera: PerspectiveCamera, focus: number, aperture: number) {
    const r = this.renderer
    r.info.reset()
    r.setRenderTarget(this.target ?? null)
    r.render(scene, camera)
    if (this.target) {
      const { lamps, air } = this
      this.page.material = air ? this.print(lamps?.power ? 'LAMPS' : 'AIR') : this.material
      const { uniforms } = this.page.material
      if (air) uniforms.air.value = air
      if (air && lamps?.power) {
        uniforms.pools.value = lamps.draw(r, camera, this.target)
        uniforms.shade.value = lamps.shade
        uniforms.dark.value = lamps.power
      }
      r.setRenderTarget(null)
      // The lamplit print shares every other setting with the plain one.
      const u = this.material.uniforms
      u.focus.value = focus
      u.blur.value = aperture * clamp(this.target.height / 950, 0.6, 2)
      u.clip.value.set(camera.near, camera.far)
      r.render(this.output, this.projection)
    }
    this.calls = r.info.render.calls
    this.triangles = r.info.render.triangles
  }
  private print(kind: 'AIR' | 'LAMPS') {
    const { uniforms, vertexShader, fragmentShader } = this.material
    this.prints[kind] ??= new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      defines: { AIR: '', [kind]: '' },
      uniforms: {
        ...uniforms,
        air: { value: null },
        pools: { value: null },
        shade: { value: new Color() },
        dark: { value: 0 },
      },
      vertexShader,
      fragmentShader,
    })
    return this.prints[kind]
  }
  dispose() {
    this.target?.dispose()
    this.material.dispose()
    this.prints.AIR?.dispose()
    this.prints.LAMPS?.dispose()
    this.screen.dispose()
    this.renderer.dispose()
  }
}
