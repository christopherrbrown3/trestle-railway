import {
  BackSide,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  type Vector3,
  type WebGLRenderer,
} from 'three'
import { clamp, mix, smooth } from '../world/math.ts'
import type { Quality } from './camera-film.ts'
import type { Maps } from './materials.ts'
import { v } from './parts.ts'

const palette = [
  {
    sky: 0xaccde0,
    ground: 0xdfc38f,
    sun: 0xffedd1,
    haze: 0xc7d5d9,
    sunlight: 3.3,
    fill: 1.22,
    ibl: 0.46,
    exposure: 1.02,
  },
  {
    sky: 0xa1abcd,
    ground: 0xcd9077,
    sun: 0xffaa5c,
    haze: 0xe6b299,
    sunlight: 2.94,
    fill: 1.07,
    ibl: 0.31,
    exposure: 1.09,
  },
  {
    sky: 0x6f94d9,
    ground: 0x486190,
    sun: 0x98bbf9,
    haze: 0x182442,
    sunlight: 0.48,
    fill: 0.49,
    ibl: 0.048,
    exposure: 0.96,
  },
]
export class Sky {
  readonly sun = new DirectionalLight()
  readonly bounce = new HemisphereLight()
  readonly haze = new FogExp2(0xffffff, 0.00248)
  readonly direction = v()
  readonly waterLight = new Color()
  private back: Mesh<SphereGeometry, ShaderMaterial>
  private scene: Scene
  private renderer: WebGLRenderer
  night = 0
  constructor(scene: Scene, maps: Maps, r: WebGLRenderer) {
    this.scene = scene
    this.renderer = r
    scene.environment = maps.alps
    scene.fog = this.haze
    this.sun.castShadow = true
    this.sun.shadow.camera.near = 2
    this.sun.shadow.camera.far = 750
    this.sun.shadow.bias = -0.000066
    this.sun.shadow.normalBias = 0.053
    this.sun.shadow.radius = 1.4
    scene.add(this.sun, this.sun.target, this.bounce)
    const mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        atlas: { value: maps.alps },
        day: { value: 0 },
        room: { value: 0 },
        sun: { value: this.direction },
        haze: { value: this.haze.color },
      },
      vertexShader: `
     varying vec3 dir;
     void main(){
       dir=position;
       vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
       gl_Position=p.xyww;
     }`,
      fragmentShader: `
    #include <common>
    varying vec3 dir;
    uniform sampler2D atlas;
    uniform vec3 sun,haze;
    uniform float day,room;
    float stars(vec2 uv){return fract(sin(dot(uv,vec2(42.8,87.6)))*756.2);}
    void main(){
     vec3 d=normalize(dir);
     vec2 uv=equirectUv(d);
     // Frame the mountain belt as a curved photographic backscene. Keep the
     // photographer's field and path below the visible part of the cyclorama.
     uv.x=fract(uv.x+.18);
     uv.y = d.y > 0. ? .555+(uv.y-.5)*.89 : .555+.032*tanh(d.y*4.);
     vec3 plate=texture2D(atlas,uv).rgb;
     float dusk=min(day,1.);
     float night=max(day-1.,0.);
     float sunset=dusk-night;
     float halo=max(0.,dot(d,sun));
     float scatter=pow(1.-max(0.,d.y),4.);
     vec3 tint=mix(vec3(1.18,1.12,1.03),vec3(1.08,.65,.65),sunset);
     vec3 c=mix(plate*tint,haze*.91,.36*scatter);
     c+=pow(halo,22.)*mix(vec3(.27,.23,.13),vec3(1.2,.53,.18),sunset);
     c=mix(c,vec3(.006,.014,.052)*(.38+plate.g)+scatter*haze*.86,night);
     vec2 cell=uv*vec2(1600.,800.);
     c+=smoothstep(.997,.999,stars(floor(cell)))*(1.-smoothstep(.07,.5,length(fract(cell)-.5)))*night*smoothstep(.1,.45,d.y);
     vec3 backdrop=mix(vec3(.024,.033,.034),vec3(.12,.106,.083),.5+.5*d.x);
     // At close zoom a downward ray can still miss the board. End the
     // photographic belt below the horizon before it stretches into streaks.
     float table=max(smoothstep(.0,.14,-d.y)*room,smoothstep(.035,.165,-d.y));
     c=mix(c,backdrop,table);
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
    })
    this.back = new Mesh(new SphereGeometry(1, 24, 16), mat)
    this.back.frustumCulled = false
    this.back.renderOrder = 10000
    scene.add(this.back)
    this.setQuality('auto')
    this.setTime(0)
  }
  setTime(hours: number) {
    const time = clamp(hours, 0, 2),
      k = Math.min(1, Math.floor(time)),
      a = palette[k],
      b = palette[k + 1],
      t = time - k
    const p = (start: number, end: number) => mix(start, end, t)
    this.night = smooth(0.45, 1.76, time)
    this.direction.set(0.89, p(k === 0 ? 0.88 : 0.32, k === 0 ? 0.32 : 0.93), 0.41).normalize()
    this.sun.color.setHex(a.sun).lerp(new Color(b.sun), t)
    this.sun.intensity = p(a.sunlight, b.sunlight)
    this.bounce.color.setHex(a.sky).lerp(new Color(b.sky), t)
    this.bounce.groundColor.setHex(a.ground).lerp(new Color(b.ground), t)
    this.bounce.intensity = p(a.fill, b.fill)
    this.waterLight
      .setHex(0xffffff)
      .lerp(new Color(0xffbc9a), Math.min(1, time))
      .lerp(new Color(0x35436a), Math.max(0, time - 1))
    this.haze.color.setHex(a.haze).lerp(new Color(b.haze), t)
    this.scene.environmentIntensity = p(a.ibl, b.ibl)
    this.renderer.toneMappingExposure = p(a.exposure, b.exposure)
    this.back.material.uniforms.day.value = time
  }
  setQuality(quality: Quality) {
    const size = quality === 'economy' ? 1024 : quality === 'studio' ? 4096 : 2048
    const sh = this.sun.shadow
    if (sh.mapSize.x !== size) {
      sh.mapSize.set(size, size)
      sh.map?.dispose()
      sh.map = null
    }
  }
  frame(center: Vector3, radius: number) {
    const sh = this.sun.shadow,
      cam = sh.camera
    const span = clamp(radius * 2.6, 115, 610)
    const snap = span / sh.mapSize.x
    this.sun.target.position.copy(center).divideScalar(snap).round().multiplyScalar(snap)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 350)
    if (Math.abs(cam.right - span / 2) > 1) {
      cam.left = cam.bottom = -span / 2
      cam.right = cam.top = span / 2
      cam.updateProjectionMatrix()
    }
    this.haze.density = mix(0.00203, 0.00019, smooth(90, 365, radius))
    this.back.material.uniforms.room.value = smooth(135, 240, radius)
  }
  dispose() {
    this.sun.shadow.dispose()
    this.back.geometry.dispose()
    this.back.material.dispose()
  }
}
