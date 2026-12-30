import {
  ACESFilmicToneMapping,
  Color,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  type MeshDepthMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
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
/** How many frames one look takes in. */
const LOOK = 32
/** Misses are judged over this many looks, about four seconds, and must show in so many of them. */
const LONG = 8
const SPREAD = 6
/** One late frame in six shows as stutter. Fewer than that are not worth any of the picture. */
const STUTTER = (LOOK * LONG) / 6
/** How many looks a layout has to load and warm up in before its misses count, about ten seconds. */
const WARM = 20
/** The longest wait before a finer picture is tried again, in looks. This is about a minute. */
const WAIT = 112
/** How many looks misses are left alone for once a smaller picture has not helped: five minutes. */
const DEAF = 560
/**
 * Auto's picture size. A slow mean lowers it, step by step, as far as it takes. Frames that keep
 * missing their beat under a mean that looks fine lower it too, but only by the first step, which
 * hardly shows and keeps multisampling. A picture is never made softer than that to cure a stutter.
 */
export class AutoResolution {
  private level = 0
  private settling = 18
  private times: number[] = []
  /** Looks that had time to spare, less two for each that did not. */
  private fast = 0
  /** The screen's own beat: the pace this device has shown it can keep. */
  private beat = Number.POSITIVE_INFINITY
  /** Late frames in each of the last looks. */
  private late: number[] = []
  /** How many were late in those looks when misses last lowered the picture. */
  private before = 0
  /** Looks for which misses are left alone. */
  private deaf = WARM
  private patience = 1
  /** Looks since the last step up. */
  private climbed = Number.POSITIVE_INFINITY
  get scale() {
    return scales[this.level]
  }
  /** Another layout is on the table. What the last one cost says nothing about it. */
  renew() {
    this.settling = 90
    this.times = []
    this.late = []
    this.before = 0
    this.patience = 1
    this.climbed = Number.POSITIVE_INFINITY
    this.deaf = WARM
  }
  private move(level: number) {
    if (level === this.level) return false
    // A finer picture that lasted under a minute is tried again only after twice the wait.
    if (level < this.level) this.climbed = 0
    else if (this.climbed < Number.POSITIVE_INFINITY) {
      this.patience = this.climbed < WAIT ? this.patience * 2 : 1
      this.climbed = Number.POSITIVE_INFINITY
    }
    this.level = level
    this.fast = 0
    this.settling = 18
    this.late = []
    return true
  }
  sample(dt: number) {
    if (!(dt > 0 && dt <= 0.36)) {
      // Another tab, or something loading: whatever was missed before says nothing about the rest.
      this.late = []
      return false
    }
    if (this.settling > 0) {
      this.settling--
      return false
    }
    this.times.push(dt)
    if (this.times.length < LOOK) return false
    const times = this.times.sort((a, b) => a - b)
    this.times = []
    // A long frame due to a modal or a save should have little influence.
    const mean = times.reduce((sum, t) => sum + Math.min(0.08, t), 0) / LOOK
    this.climbed++
    // A device capped at 30 Hz should keep usable detail once MSAA is off.
    if (mean > (this.level >= 2 ? 0.037 : 0.028)) {
      const step = mean > 0.033 && this.level === 0 ? 2 : 1
      this.before = 0
      return this.move(Math.min(scales.length - 1, this.level + step))
    }
    // The odd late frame does not hold the detail back: one in ten still leaves this mean.
    this.fast = mean < 0.0185 ? this.fast + 1 : Math.max(0, this.fast - 2)
    const wait = Math.min(WAIT, (this.level === 2 ? 36 : 8) * this.patience)
    if (this.level > 0 && this.fast >= wait) {
      this.before = 0
      return this.move(this.level - 1)
    }
    return this.stutters(times)
  }
  /** Whether the misses in the last looks changed the picture's size. */
  private stutters(times: number[]) {
    this.beat = Math.min(this.beat, times[LOOK / 4])
    if (this.deaf > 0) {
      this.deaf--
      return false
    }
    // A screen that never went faster is not late, and a frame under 22 ms is soon enough on any.
    const due = Math.max(0.022, this.beat * 1.4)
    this.late.push(times.filter((t) => t > due).length)
    if (this.late.length > LONG) this.late.shift()
    if (this.late.length < LONG) return false
    const sum = this.late.reduce((a, b) => a + b, 0)
    const stutter = sum > STUTTER && this.late.filter(Boolean).length >= SPREAD
    if (this.level === 0) {
      if (!stutter) return false
      this.before = sum
      return this.move(1)
    }
    // A page held up by something other than its pixels gets its detail back.
    if (this.before && stutter && sum > this.before * 0.75) {
      this.before = 0
      this.deaf = DEAF
      return this.move(0)
    }
    this.before = 0
    return false
  }
}

// What a surface shows by night is the shade it stands in times its own colour, so dividing by the
// shade gives the colour the lamplight falls on. Whatever is far brighter than the shade could make
// it is a lamp or a lit window itself, and catches nothing.
const LIT = `
      vec3 lit(vec3 c,vec2 xy){
        vec4 pool=texture2D(pools,xy);
        vec3 own=c/shade;
        float glows=smoothstep(4.,9.,max(own.r,max(own.g,own.b)));
        return c+min(own,.8)*pool.rgb*(1.-glows)+vec3(1.,.6,.29)*pool.a;
      }`
/** The colour of a star. The sky leaves a star's brightness out of its alpha, for the lens to find. */
export const STARLIGHT = 'vec3(.93,.95,1.)'
const DEPTH = `
      float distanceFromEye(vec2 xy){
        float d=texture2D(depths,xy).r;
        return clip.x*clip.y/(clip.y - d*(clip.y-clip.x));
      }`

/**
 * The distance in focus and the widest disc in pixels, as the picture being drawn has them. A costly
 * surface need not work out what the lens is about to melt.
 */
export const lens = { value: new Vector2(40, 0) }

/** How far apart the looks into a disc lie, as a share of its radius. */
const GAP = 0.45

/**
 * What lies out of focus, at half the size of the picture. A lens spreads each point into a disc.
 * So each pixel gathers from its surroundings and keeps what has a disc wide enough to reach it: a
 * soft tree melts into the ridge behind it, a lamp becomes a round glow, and nothing leaks out of
 * the subject. The alpha is how much of the pixel lies under something in front of the focus. A star
 * is a point on any lens, so the stars are left out here and the print puts them back.
 */
const MELT = `
      varying vec2 st;
      uniform vec2 clip,pixel;
      uniform sampler2D photo,depths,pools;
      uniform vec3 shade;
      uniform float focus,blur,dark;
      ${LIT}
      ${DEPTH}
      float spread(float z){ return min(1.,max(0.,abs(1.-focus/z)-.055)*1.7)*blur; }
      void main(){
        const mat2 turn=mat2(-.7374,.6755,-.6755,-.7374);
        float z=distanceFromEye(st), own=spread(z), reach=own;
        vec2 way=vec2(1.,0.);
        // A point that is as soft as the lens makes anything has no wider disc to look for.
        for(int i=0;i<8 && own<blur;i++){
          way=turn*way;
          float d=blur*(i<4 ? .4:.85);
          float r=spread(distanceFromEye(st+way*pixel*d));
          if(r>d) reach=max(reach,r);
        }
        // Where nothing is soft the print does not use this pass, but its filtering still reads the
        // nearest pixels of it. Black here would draw a dark line along the edge of focus. Only the
        // picture itself is sure to be of this frame, as its smaller copies are made only when needed.
        if(reach<.3){
          vec4 sharp=textureLod(photo,st,0.);
          vec3 c=sharp.rgb;
          if(dark>0.) c=lit(c-${STARLIGHT}*max(0.,1.-sharp.a),st);
          gl_FragColor=vec4(c,0.);
          return;
        }
        way=vec2(.9393,.343);
        // Each look takes in as much of the picture as lies between it and the next.
        float level=log2(max(1.,reach*${GAP}));
        vec3 sum=vec3(0.);
        float all=.0001, over=0.;
        for(int i=0;i<16;i++){
          way=turn*way;
          float d=reach*sqrt((float(i)+.5)/16.);
          vec2 xy=st+way*pixel*d;
          float zz=distanceFromEye(xy), r=spread(zz);
          // What stands farther off is hidden behind this point, unless this point is soft too.
          if(own>.5 && zz>z*1.04) r=min(r,own);
          float w=r<.3 ? .01:clamp(r-d+1.,0.,1.);
          vec4 look=textureLod(photo,xy,level);
          vec3 c=look.rgb;
          if(dark>0.) c=lit(c-${STARLIGHT}*max(0.,1.-look.a),xy);
          if(zz<focus) over+=w;
          w*=1.+.25*min(3.,c.g);
          sum+=c*w;
          all+=w;
        }
        gl_FragColor=vec4(sum/all,over/16.);
      }`

/**
 * The most pixels a brisk picture has on the page, and the most its scene is drawn with. The laptop
 * this is tuned on holds 60 pictures a second in Chrome with these when it is hot, and the next
 * finer pair does not (docs/laurelgap.md). There they come to 0.8 and 0.65 of the page's usual width. A screen
 * that shows fewer pixels gives up less, and a device that Auto has slowed further keeps what it had.
 */
export const BRISK = { page: 1410000, scene: 930000 }

/** How large the page is for a picture of so many pixels, and what share of its lines the scene has. */
export function sizes(pixels: number, scale: number, brisk: boolean) {
  if (!brisk) return { page: scale, share: 1 }
  const page = Math.min(scale, Math.sqrt(BRISK.page / pixels))
  return { page, share: Math.min(1, Math.sqrt(BRISK.scene / pixels) / page) }
}

/**
 * Enlarges a brisk picture onto the page. Five filtered looks make a Catmull-Rom curve through the
 * print, which stays sharper than plain filtering. The scene had no multisampling, so where its
 * brightness steps the looks run along the step instead and make a clean edge of it (FXAA). That
 * costs a fiftieth of the picture's time, where multisampling costs a quarter.
 */
const ENLARGE = `
      varying vec2 st;
      uniform vec2 size;
      uniform sampler2D proof;
      uniform float filmGrain;
      float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
      vec3 look(vec2 xy){ return textureLod(proof,xy,0.).rgb; }
      vec3 curve(){
        vec2 p=st*size, c=floor(p-.5)+.5, f=p-c;
        vec2 u=f*(-.5+f*(1.-.5*f)), w=f*f*(-.5+.5*f), m=1.-u-w;
        vec2 o=f*(.5+f*(2.-1.5*f))/m;
        vec2 a=(c-1.)/size, b=(c+o)/size, d=(c+2.)/size;
        vec4 s=vec4(look(vec2(b.x,a.y)),1.)*m.x*u.y+vec4(look(vec2(a.x,b.y)),1.)*u.x*m.y
          +vec4(look(b),1.)*m.x*m.y+vec4(look(vec2(d.x,b.y)),1.)*w.x*m.y
          +vec4(look(vec2(b.x,d.y)),1.)*m.x*w.y;
        return s.rgb/s.a;
      }
      void main(){
        vec2 px=1./size;
        float a=luma(look(st-px*.75)), b=luma(look(st+px*vec2(.75,-.75)));
        float d=luma(look(st+px*vec2(-.75,.75))), e=luma(look(st+px*.75));
        float low=min(min(a,b),min(d,e)), high=max(max(a,b),max(d,e));
        vec3 c;
        if(high-low>max(.035,high*.13)){
          vec2 way=vec2(d+e-a-b,a+d-b-e);
          way/=min(abs(way.x),abs(way.y))+max((a+b+d+e)*.03,.008);
          way=clamp(way,-6.,6.)*px;
          vec3 close=.5*(look(st-way*.1667)+look(st+way*.1667));
          c=close*.5+.25*(look(st-way*.5)+look(st+way*.5));
          // The outer looks may have run off the end of the edge.
          float l=luma(c);
          if(l<low||l>high) c=close;
        } else c=curve();
        float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor=vec4(c+(seed-.5)*(.008*filmGrain),1.);
      }`

/** A single linear pass keeps the lens small enough to run on mobile tile renderers. */
// A shadow needs a colour map only to cut holes in it. Three copies the map onto its depth
// material even so, which compiles a second program for the very same shadow.
Mesh.prototype.onBeforeShadow = (_renderer, _object, _eye, _sun, _geometry, depth) => {
  const shadow = depth as MeshDepthMaterial
  if (!shadow.alphaTest) shadow.map = null
}

export class Film {
  readonly renderer: WebGLRenderer
  readonly output = new Scene()
  readonly projection = new OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private screen = new PlaneGeometry(2, 2)
  private target?: WebGLRenderTarget
  private material: ShaderMaterial
  private page: Mesh<PlaneGeometry, ShaderMaterial>
  /** The scene whose lights three.js has counted. */
  private counted?: Scene
  /** The same print with a valley's air in it, by day and with the lamps lit. */
  private prints: Partial<Record<'AIR' | 'LAMPS', ShaderMaterial>> = {}
  /** A brisk picture's print, at the size of the scene, and the pass that enlarges it. */
  private proof?: WebGLRenderTarget
  private enlarger?: ShaderMaterial
  private hurried = false
  /** What lies out of focus in a print with air, and the pass that gathers it. */
  private soft?: WebGLRenderTarget
  private melt?: ShaderMaterial
  private hdr: boolean
  /** Whether the picture has smaller copies of itself, and whether they have yet to be made. */
  private copied = false
  private fresh = false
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
      uniform sampler2D soft;
      #endif
      #ifdef LAMPS
      uniform sampler2D pools;
      uniform vec3 shade;
      uniform float dark;
      ${LIT}
      #define photograph(xy) lit(texture2D(photo,xy).rgb,xy)
      #else
      #define photograph(xy) texture2D(photo,xy).rgb
      #endif
      ${DEPTH}
      float hash(vec2 p){return fract(52.982*(fract(dot(p,vec2(.06711056,.00583715)))));}
      void main(){
        float z=distanceFromEye(st);
        float defocus=abs(1.-focus/z);
        float radius=min(1.,max(0.,defocus-.055)*1.7)*blur;
        float seed=hash(gl_FragCoord.xy);
        vec2 rad=vec2(cos(seed*6.28),sin(seed*6.28));
        mat2 turn=mat2(-.7374,.6755,-.6755,-.7374);
        vec3 base=photograph(st);
        vec3 c=base;
        #ifdef AIR
        vec4 melted=texture2D(soft,st);
        #ifdef LAMPS
        melted.rgb+=${STARLIGHT}*max(0.,1.-texture2D(photo,st).a);
        #endif
        c=mix(base,melted.rgb,max(smoothstep(.3,1.5,radius),min(1.,melted.a*1.6)));
        #else
        float weight=1.;
        if(radius>.36){
          for(int i=0;i<16;i++){
            rad=turn*rad;
            float away=radius*sqrt((float(i)+.5)/16.);
            vec2 xy=st+rad*pixel*away;
            float zz=distanceFromEye(xy);
            // What stands before this spot only spreads over it as far as its own blur reaches.
            float spread=min(1.,max(0.,abs(1.-focus/zz)-.055)*1.7)*blur;
            float w=zz<z*.945 && zz>focus*.90 && spread<away ? .04:1.;
            vec3 sampleColor=photograph(xy);
            w*=1.+.25*min(3.,sampleColor.g);
            c+=sampleColor*w;
            weight+=w;
          }
        }
        c/=weight;
        #endif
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
  /** How many lines the scene is drawn with, which are fewer than the page's when it is brisk. */
  get lines() {
    return this.target?.height ?? this.renderer.domElement.height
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
  /**
   * Whether the scene is drawn smaller than the page and without multisampling, and its print then
   * enlarged with its edges smoothed. Only land with air in it has the prints for that.
   */
  get brisk() {
    return this.hurried
  }
  set brisk(brisk: boolean) {
    const hurried = brisk && this.hdr
    if (hurried === this.hurried) return
    this.hurried = hurried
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
    const density = Math.min(
      window.devicePixelRatio || 1,
      q === 'studio' ? 2 : q === 'economy' ? 1 : 1.55,
      Math.sqrt(maxPixels / (width * height)),
    )
    const { page, share } = sizes(width * height * density ** 2, this.auto.scale, this.hurried)
    r.setPixelRatio(density * page)
    r.setSize(width, height, false)
    this.target?.dispose()
    this.target = undefined
    if (this.hdr && q !== 'economy') {
      const w = Math.round(canvas.width * share)
      const h = Math.round(canvas.height * share)
      const fine = !this.hurried && (q !== 'auto' || this.auto.scale > 0.86)
      this.target = new WebGLRenderTarget(w, h, {
        type: HalfFloatType,
        minFilter: this.air ? LinearMipmapLinearFilter : LinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: !!this.air,
        depthTexture: new DepthTexture(w, h, UnsignedIntType),
        samples: fine ? Math.min(4, this.allowedSamples) : 0,
      })
      this.copied = this.fresh = !!this.air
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
  /** A new layout has been set out, and its first frames are spent on loading it. */
  renew() {
    this.auto.renew()
  }
  /** Whether the next picture has the light of its lamps laid over it. */
  get lamplit() {
    return !!(this.target && this.air && this.lamps?.power)
  }
  draw(scene: Scene, camera: PerspectiveCamera, focus: number, aperture: number) {
    const r = this.renderer
    if (this.counted !== scene) {
      // three.js draws a new scene's shadows before it counts the lights, and would keep the programs
      // it made for no lights beside the right ones for good. This counts them and compiles nothing.
      r.compile(new Object3D(), camera, scene)
      this.counted = scene
    }
    r.info.reset()
    // Only a print with air looks at smaller copies of the picture.
    if (this.target && this.copied !== !!this.air) {
      this.resize(true)
      // Nor does either kind of land use the other's programs. They are small and quick to make again.
      const { AIR, LAMPS } = this.prints
      for (const m of this.air ? [this.material] : [AIR, LAMPS, this.melt, this.enlarger])
        m?.dispose()
    }
    const blur = this.target ? aperture * clamp(this.target.height / 950, 0.6, 2) : 0
    if (this.target && this.copied) {
      // And only where the lens is soft enough to look past the picture itself. A new picture makes
      // them once whatever the lens, since a card reads nothing from a picture that lacks them.
      this.target.texture.generateMipmaps = this.fresh || blur * GAP > 1
      this.fresh = false
    }
    lens.value.set(focus, blur)
    r.setRenderTarget(this.target ?? null)
    r.render(scene, camera)
    if (this.target) {
      const { lamps, air } = this
      // Every print shares its settings with the plain one.
      const u = this.material.uniforms
      u.focus.value = focus
      u.blur.value = blur
      u.clip.value.set(camera.near, camera.far)
      this.page.material = this.material
      if (air) {
        const { extra } = this
        extra.air.value = air
        extra.dark.value = lamps?.power ?? 0
        if (lamps?.power) {
          extra.pools.value = lamps.draw(r, camera, this.target)
          extra.shade.value = lamps.shade
        }
        extra.soft.value = u.blur.value ? this.gather(this.target) : null
        this.page.material = this.print(lamps?.power ? 'LAMPS' : 'AIR')
        if (this.hurried) this.page.material = this.enlarge(this.target)
      }
      r.setRenderTarget(null)
      r.render(this.output, this.projection)
    }
    this.calls = r.info.render.calls
    this.triangles = r.info.render.triangles
  }
  /** What a print with air needs beside the plain one's settings. */
  private readonly extra = {
    air: { value: null as Vector3 | null },
    pools: { value: null as Texture | null },
    soft: { value: null as Texture | null },
    shade: { value: new Color() },
    dark: { value: 0 },
  }
  private print(kind: 'AIR' | 'LAMPS') {
    const { uniforms, vertexShader, fragmentShader } = this.material
    // Only one of the two is ever in use, and a layout may hold few programs (plan 5.2).
    const other = kind === 'AIR' ? 'LAMPS' : 'AIR'
    this.prints[other]?.dispose()
    this.prints[other] = undefined
    this.prints[kind] ??= new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      defines: { AIR: '', [kind]: '' },
      uniforms: { ...uniforms, ...this.extra },
      vertexShader,
      fragmentShader,
    })
    return this.prints[kind]
  }
  /** Make the print at the size of the scene, for the pass this returns to enlarge onto the page. */
  private enlarge({ width, height }: WebGLRenderTarget) {
    const { uniforms, vertexShader } = this.material
    // three.js grades and encodes only what goes to the page or to a headset, and compiles a second
    // program for anything else. Passing for a headset's picture keeps this to the one print, and
    // the plain format keeps the card from encoding it again.
    this.proof ??= Object.assign(
      new WebGLRenderTarget(width, height, {
        depthBuffer: false,
        colorSpace: SRGBColorSpace,
        internalFormat: 'RGBA8',
      }),
      { isXRRenderTarget: true },
    )
    this.proof.setSize(width, height)
    // The grain belongs to the page, so it is laid on after the enlarging.
    uniforms.filmGrain.value = 0
    this.renderer.setRenderTarget(this.proof)
    this.renderer.render(this.output, this.projection)
    uniforms.filmGrain.value = 1
    this.enlarger ??= new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      uniforms: {
        proof: { value: this.proof.texture },
        size: { value: new Vector2() },
        filmGrain: uniforms.filmGrain,
      },
      vertexShader,
      fragmentShader: ENLARGE,
    })
    this.enlarger.uniforms.size.value.set(width, height)
    return this.enlarger
  }
  /** Gather what lies out of focus into a picture half the size. */
  private gather({ width, height }: WebGLRenderTarget) {
    const { uniforms, vertexShader } = this.material
    const { soft: _, ...extra } = this.extra
    this.melt ??= new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { ...uniforms, ...extra },
      vertexShader,
      fragmentShader: MELT,
    })
    const w = Math.ceil(width / 2),
      h = Math.ceil(height / 2)
    this.soft ??= new WebGLRenderTarget(w, h, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    })
    this.soft.setSize(w, h)
    this.page.material = this.melt
    this.renderer.setRenderTarget(this.soft)
    this.renderer.render(this.output, this.projection)
    return this.soft.texture
  }
  dispose() {
    this.target?.dispose()
    this.material.dispose()
    this.prints.AIR?.dispose()
    this.prints.LAMPS?.dispose()
    this.proof?.dispose()
    this.enlarger?.dispose()
    this.soft?.dispose()
    this.melt?.dispose()
    this.screen.dispose()
    this.renderer.dispose()
  }
}
