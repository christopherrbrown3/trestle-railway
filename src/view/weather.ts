import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  type Object3D,
  Points,
  ShaderMaterial,
} from 'three'
import { clamp, min, random } from '../world/math.ts'
import { v } from './parts.ts'

/** Fall in world coordinates and wrap a distant shell around the moving lens.
 * The edge fade hides a wrapping particle, even in a stationary cab. */
function flurry() {
  const rng = random(1267)
  const positions = new Float32Array(3 * 8700)
  for (let i = 0; i < positions.length; i++) positions[i] = rng()
  const geo = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3))
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      seconds: { value: 0 },
      density: { value: 1 },
      pixels: { value: 1 },
      night: { value: 0 },
    },
    vertexShader: `
 uniform float seconds,density,pixels;
 varying float opacity;
 void main(){
   float seed=fract(position.x*135.1+position.z*318.5);
   float wave=seconds*(.34+.18*seed)+100.*position.z;
   vec3 extent=vec3(115.,72.,115.);
   vec3 drift=vec3(.49*seconds+1.4*sin(wave),-(1.05+.84*seed)*seconds,.20*seconds+.52*cos(wave*1.3));
   vec3 offset=mod((position+.5)*extent+drift-cameraPosition,extent)-extent*.5;
   vec4 eye=viewMatrix*vec4(cameraPosition+offset,1.);
   float z=max(1.,-eye.z);
   gl_Position=projectionMatrix*eye;
   float sz=pixels*(.036+.047*seed)*projectionMatrix[1][1]/z;
   gl_PointSize=clamp(sz,1.25,8.);
   float edge=max(abs(offset.y)/36.,max(abs(offset.x),abs(offset.z))/57.5);
   opacity=density*(.26+seed*.49)*(1.-smoothstep(.82,1.,edge))*smoothstep(2.3,5.,z)*min(1.,sz*.76);
 }
 `,
    fragmentShader: `
 uniform float night;
 varying float opacity;
 void main(){
   vec2 p=gl_PointCoord-.5;
   float d=length(p*vec2(1.12,.94));
   float a=(1.-smoothstep(.08,.49,d))*opacity;
   if(a<.012)discard;
   gl_FragColor=vec4(mix(vec3(1.9,2.,2.08),vec3(.57,.66,.94),night),a);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }
 `,
  })
  return new Points(geo, mat)
}
/** Tiny dissipating pulses advect from the exhaust outlet on the actual diesel body. */
function plume() {
  const n = 54
  const geo = new BufferGeometry()
  const pos = new Float32BufferAttribute(new Float32Array(n * 3), 3)
  const age = new Float32BufferAttribute(new Float32Array(n).fill(4), 1)
  geo.setAttribute('position', pos)
  geo.setAttribute('age', age)
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { pixels: { value: 1 }, night: { value: 0 }, load: { value: 0 } },
    vertexShader: `
 attribute float age;
 uniform float pixels,load;
 varying float opacity;
 void main(){
  vec4 eye=modelViewMatrix*vec4(position,1.);
  float z=max(1.,-eye.z);
  float seed=fract(float(gl_VertexID)*.6180339);
  gl_Position=projectionMatrix*eye;
  gl_PointSize=clamp(pixels*projectionMatrix[1][1]*(.17+age*(.66+.55*seed))/z,1.,130.);
  opacity=(1.-smoothstep(.12,1.92,age))*(.066+.13*load)*smoothstep(1.4,4.,z);
 }
 `,
    fragmentShader: `
 uniform float night;
 varying float opacity;
 void main(){
  float f=max(0.,1.-2.*length(gl_PointCoord-.5));
  float a=opacity*f*f*(3.-2.*f);
  if(a<.002)discard;
  gl_FragColor=vec4(mix(vec3(.51,.48,.44),vec3(.095,.109,.14),night),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }
 `,
  })
  const cloud = new Points(geo, mat)
  cloud.frustumCulled = false
  let cursor = 0,
    phase = 0
  const origin = v()
  return {
    cloud,
    step(body: Object3D, dt: number, speed: number, throttle: number) {
      const k = clamp(Math.abs(speed) / 14)
      mat.uniforms.load.value = clamp(0.4 * throttle + 0.6 * k)
      for (let i = 0; i < n; i++) {
        const t = age.getX(i) + dt
        if (t > 2.4) continue
        age.setX(i, t)
        pos.setXYZ(
          i,
          pos.getX(i) + dt * (0.55 + 0.28 * Math.sin(t * 4 + i)),
          pos.getY(i) + dt * (1.04 + 0.5 * k + 0.28 * Math.sin(i)),
          pos.getZ(i) + dt * 0.45 * Math.cos(i + t * 3),
        )
      }
      phase += dt * (9 + 14 * k)
      if (phase >= 1) {
        body.localToWorld(origin.set(-0.406, 3.62, 0))
        while (phase >= 1) {
          age.setX(cursor, 0)
          pos.setXYZ(cursor, origin.x, origin.y + 0.037 * phase, origin.z)
          cursor = (cursor + 1) % n
          phase--
        }
      }
      pos.needsUpdate = age.needsUpdate = true
    },
  }
}
export class Weather {
  readonly root = new Group()
  private snow?: ReturnType<typeof flurry>
  private smoke = new Map<Object3D, ReturnType<typeof plume>>()
  constructor(winter: boolean) {
    if (winter) {
      this.snow = flurry()
      this.snow.frustumCulled = false
      this.root.add(this.snow)
    }
  }
  engine(body: Object3D, dt: number, speed: number, throttle: number) {
    let item = this.smoke.get(body)
    if (!item) {
      item = plume()
      this.smoke.set(body, item)
      this.root.add(item.cloud)
    }
    item.step(body, min(0.15, dt), speed, throttle)
  }
  frame(seconds: number, night: number, pixels: number, density: number) {
    if (this.snow) {
      this.snow.visible = density > 0.02
      const u = this.snow.material.uniforms
      u.seconds.value = seconds
      u.density.value = density
      u.pixels.value = pixels
      u.night.value = night
    }
    for (const { cloud } of this.smoke.values()) {
      cloud.material.uniforms.night.value = night
      cloud.material.uniforms.pixels.value = pixels
    }
  }
  dispose() {
    this.root.removeFromParent()
    for (const layer of this.root.children) {
      if (layer instanceof Points) {
        layer.geometry.dispose()
        layer.material.dispose()
      }
    }
    this.smoke.clear()
  }
}
