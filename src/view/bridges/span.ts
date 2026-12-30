import { DoubleSide } from 'three'
import type { Maps } from '../materials.ts'
import { material } from '../parts.ts'

// Both spans draw two-sided, vertex-painted sheets. Switch once per material so they
// share a program while keeping the oak and the pitted steel on their own maps.
export function spanFinish(maps: Maps, timber: boolean) {
  const mat = material({
    side: DoubleSide,
    vertexColors: true,
    map: timber ? maps.oak : maps.rock,
    roughness: timber ? 0.91 : 0.74,
    metalness: timber ? 0 : 0.11,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.timber = { value: timber }
    const varying = 'varying vec2 plate; varying vec3 point;\n'
    shader.vertexShader =
      'attribute vec2 plateSize;\n' +
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nplate = plateSize; point = position;',
      )
    shader.fragmentShader =
      'uniform bool timber;\n' +
      varying +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
    if (timber) {
      // Grain along the board, rain down the span. Negative U marks cut ends.
      vec2 uvWood = vMapUv;
      float grain = texture2D(map, uvWood).r;
      float wash = texture2D(map, vec2(point.y*.061, dot(point.xz,vec2(.51,.69)))).r;
      float value = clamp(6.2*grain + 2.1*wash, .37, 1.65);
      if (uvWood.x < 0.) {
        vec2 d = uvWood + vec2(2.,0.);
        float r = length(d) + grain*.07;
        float rings = sin(390.*r) * (1.-smoothstep(.004,.013,fwidth(r)));
        float check = abs(d.x + .4*d.y + grain*.026);
        value *= (1. + .22*rings) * (.45 + .55*smoothstep(.001,.006,check));
      }
      diffuseColor.rgb *= value * vec3(1.3,1.4,1.5);
    } else {
      // Pitting, runs and rivet crowns, filtered before they become subpixel dots.
      vec2 grain = vec2(point.x + point.z * .81, point.y + point.z * .29);
      float pit = texture2D(map, grain * .39).g;
      float run = texture2D(map, vec2(grain.x * .64, point.y * .056)).g;
      diffuseColor.rgb *= .77 + min(.51, pit * 1.7 + run * 1.15);
      if (plate.x < 0.) {
        float damp = 1. - smoothstep(.11, .25, point.y + .33 * pit);
        float stain = smoothstep(.08, .24, run + pit*.35) * (.24 + .61*vMapUv.y);
        diffuseColor.rgb *= mix(vec3(1.), vec3(.51,.39,.29), stain) * (1. - .47 * damp);
      } else if (plate.x > 0.) {
        vec2 margin = min(plate * .23, vec2(.068));
        vec2 pitch = max(plate - 2.*margin, vec2(.01));
        pitch /= max(vec2(1.), floor(pitch / .135 + .5));
        vec2 p = vMapUv * plate;
        vec2 rim = min(p, plate-p);
        vec2 dist = mod(p - margin + pitch*.5, pitch) - pitch*.5;
        vec2 delta = abs(dist);
        float r = min(length(vec2(delta.x, rim.y-margin.y)), length(vec2(rim.x-margin.x, delta.y)));
        float px = max(fwidth(p.x), fwidth(p.y));
        float rust = smoothstep(.052, .225, run + .62 * pit);
        float drip = 1. - smoothstep(.008, .046 + px, delta.x);
        float stain = rust * (.28 + .72*drip) * smoothstep(.29, .96, vMapUv.y);
        stain += rust * .49 * (1. - smoothstep(.03, .21, rim.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.32,.091,.025), min(.8,stain));
        diffuseColor.rgb *= .69 + .31*smoothstep(0., .13, min(rim.x,rim.y));
        float head = 1. - smoothstep(.016 - px*.5, .021 + px*.5, r);
        float halo = 1. - smoothstep(.019, .035 + px, r);
        float crown = 1.16 + 1.37 * clamp((dist.y - dist.x*.5)*65., -1., 1.);
        diffuseColor.rgb *= 1. + (head*crown - .67*halo) * (1.-smoothstep(.012,.065,px));
      }
    }`,
      )
  }
  return mat
}
