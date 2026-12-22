import * as T from "three";
import type { Quality } from "./contract";
import { Pass } from "./pass";
import type { SkyLook } from "./skies";
import { TONE } from "./tone";

/** Light above this level starts to glow. See the note for part authors in engine.ts. */
const THRESHOLD = "1.0";

/**
 * One undefined pixel (0 / 0 in some material) would grow into a black block through the blur.
 * The bit test finds it even where the compiler assumes that such numbers cannot occur.
 */
const SAFE = /* glsl */ `
vec3 safe(vec3 c) {
  uvec3 e = floatBitsToUint(c) & 0x7f800000u;
  return any(equal(e, uvec3(0x7f800000u))) ? vec3(0.) : c;
}
`;
const PREFILTER = /* glsl */ `
${SAFE}varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel;
vec4 tap(vec2 o) {
  vec3 c = safe(texture2D(uMap, vUv + o * uTexel).rgb);
  float peak = max(c.r, max(c.g, c.b));
  // A mirror glint of the sun can reach 50. It may not outshine an engine.
  c *= min(1., 7. / max(peak, 1e-4)); peak = min(peak, 7.);
  float soft = clamp(peak - ${THRESHOLD} + .4, 0., .8);
  soft = soft * soft / 1.6;
  c *= max(soft, peak - ${THRESHOLD}) / max(peak, 1e-4);
  // Bright single pixels count less, so small glints do not flicker.
  float w = 1. / (1. + peak);
  return vec4(c * w, w);
}
void main() {
  vec4 s = tap(vec2(-1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1.));
  gl_FragColor = vec4(s.rgb / s.a, 1.);
}`;
const DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel;
void main() {
  vec3 s = texture2D(uMap, vUv).rgb * 4.;
  s += texture2D(uMap, vUv + uTexel * vec2(-1., -1.)).rgb;
  s += texture2D(uMap, vUv + uTexel * vec2(1., -1.)).rgb;
  s += texture2D(uMap, vUv + uTexel * vec2(-1., 1.)).rgb;
  s += texture2D(uMap, vUv + uTexel * vec2(1., 1.)).rgb;
  gl_FragColor = vec4(s / 8., 1.);
}`;
const UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uTexel; uniform float uGain;
void main() {
  vec2 h = uTexel * .5;
  vec3 s = texture2D(uMap, vUv + vec2(-2. * h.x, 0.)).rgb + texture2D(uMap, vUv + vec2(2. * h.x, 0.)).rgb;
  s += texture2D(uMap, vUv + vec2(0., -2. * h.y)).rgb + texture2D(uMap, vUv + vec2(0., 2. * h.y)).rgb;
  s += (texture2D(uMap, vUv + vec2(-h.x, h.y)).rgb + texture2D(uMap, vUv + h).rgb) * 2.;
  s += (texture2D(uMap, vUv - h).rgb + texture2D(uMap, vUv + vec2(h.x, -h.y)).rgb) * 2.;
  gl_FragColor = vec4(s / 12. * uGain, 1.);
}`;
const COMPOSITE = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uMap, uBloom;
uniform vec3 uShadows, uLights;
uniform float uBloomGain, uExposure, uContrast, uSaturation, uRush, uAspect;
${TONE}${SAFE}
void main() {
  vec2 c = vUv - .5;
  float r2 = dot(c * vec2(min(uAspect, 1.6) / 1.4, 1.), c * vec2(min(uAspect, 1.6) / 1.4, 1.));
  vec3 color = safe(texture2D(uMap, vUv).rgb);
  if (uRush > .01) {
    // Turbo: the frame edges stretch and split a little. The middle, with all targets, stays sharp.
    float k = uRush * smoothstep(.1, .5, r2);
    if (k > .002) {
      vec2 s = c * k * .025;
      vec3 a = safe(texture2D(uMap, vUv - s).rgb), b = safe(texture2D(uMap, vUv - s * 2.).rgb);
      color = vec3((color.r + a.r) * .5, (color.g + a.g + b.g) / 3., (a.b + b.b) * .5);
    }
  }
  color += texture2D(uBloom, vUv).rgb * uBloomGain;
  color = film(color * uExposure);
  // Grade in display space, where the eye judges it.
  color = mix(pow(color, vec3(.41666)) * 1.055 - .055, color * 12.92, lessThanEqual(color, vec3(.0031308)));
  float luma = dot(color, vec3(.2126, .7152, .0722));
  color = mix(vec3(luma), color, uSaturation);
  color = mix(vec3(.42), color, uContrast);
  color *= mix(uShadows, uLights, smoothstep(.0, .62, luma));
  color *= 1. - .42 * smoothstep(.16, .62, r2);
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  gl_FragColor = vec4(color + (noise - .5) / 255., 1.);
}`;

/** Picks the smallest high-range colour format this device can smooth and draw to, or null. */
function hdrFormat(gl: WebGL2RenderingContext) {
  const float = !!gl.getExtension("EXT_color_buffer_float"),
    half = !!gl.getExtension("EXT_color_buffer_half_float");
  const usable = (internal: number) => {
    const texture = gl.createTexture(),
      buffer = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, internal, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    const complete =
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const samples = gl.getInternalformatParameter(
      gl.RENDERBUFFER,
      internal,
      gl.SAMPLES,
    ) as Int32Array | null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(buffer);
    gl.deleteTexture(texture);
    return complete && !!samples && samples.length > 0 && samples[0] >= 2;
  };
  // Half the memory traffic of RGBA16F, which matters most on a tablet.
  if (float && usable(gl.R11F_G11F_B10F))
    return { format: T.RGBFormat, type: T.UnsignedInt101111Type } as const;
  if ((float || half) && usable(gl.RGBA16F))
    return { format: T.RGBAFormat, type: T.HalfFloatType } as const;
  return null;
}
export const canDrawHdr = (gl: WebGL2RenderingContext) =>
  hdrFormat(gl) !== null;

type Chain = { divisor: number; levels: number; samples: number };
/**
 * The glow starts at a quarter of the size: four taps cover each 4x4 block there, so nothing is lost
 * and three quarters of the pixels are saved. Two samples per pixel are enough at 1.25 to 1.5
 * pixels per point, and cost half of what four do.
 */
const CHAIN: Record<"high" | "mid", Chain> = {
  high: { divisor: 4, levels: 4, samples: 2 },
  mid: { divisor: 4, levels: 3, samples: 2 },
};

/** The high-range picture, its glow and the final colour pass. */
export function createPost(renderer: T.WebGLRenderer) {
  const format = hdrFormat(renderer.getContext() as WebGL2RenderingContext);
  renderer.resetState();
  const options = {
    ...format,
    depthBuffer: false,
    generateMipmaps: false,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  };
  let hdr: T.WebGLRenderTarget | null = null;
  let glow: T.WebGLRenderTarget[] = [];
  let key = "";

  const value = <V>(v: V) => ({ value: v });
  const small = () => ({
    uMap: value<T.Texture | null>(null),
    uTexel: value(new T.Vector2()),
  });
  const plain = { blending: T.NoBlending };
  const prefilter = new Pass(small(), PREFILTER, plain);
  const down = new Pass(small(), DOWN, plain);
  const up = new Pass({ ...small(), uGain: value(1) }, UP, {
    transparent: true,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneFactor,
  });
  const composite = new Pass(
    {
      uMap: value<T.Texture | null>(null),
      uBloom: value<T.Texture | null>(null),
      uShadows: value(new T.Vector3()),
      uLights: value(new T.Vector3()),
      uBloomGain: value(0),
      uExposure: value(1),
      uContrast: value(1),
      uSaturation: value(1),
      uRush: value(0),
      uAspect: value(1),
    },
    COMPOSITE,
    plain,
  );

  function release() {
    hdr?.dispose();
    for (const t of glow) t.dispose();
    hdr = null;
    glow = [];
    key = "";
  }

  /** Makes the targets for a size and tier. Does nothing when they already fit. */
  function fit(width: number, height: number, tier: Quality["tier"]) {
    const next = `${width}x${height}/${tier}`;
    if (next === key) return;
    release();
    key = next;
    const chain = CHAIN[tier === "mid" ? "mid" : "high"];
    hdr = new T.WebGLRenderTarget(width, height, {
      ...options,
      depthBuffer: true,
      // Nobody reads the depth afterwards, so it may stay inside the graphics chip.
      resolveDepthBuffer: false,
      samples: chain.samples,
    });
    for (let i = 0; i < chain.levels; i++) {
      const d = chain.divisor * 2 ** i;
      glow.push(
        new T.WebGLRenderTarget(
          Math.max(1, Math.round(width / d)),
          Math.max(1, Math.round(height / d)),
          options,
        ),
      );
    }
  }

  function run(pass: Pass, from: T.WebGLRenderTarget, to: T.WebGLRenderTarget) {
    const u = pass.material.uniforms;
    u.uMap.value = from.texture;
    u.uTexel.value.set(1 / from.width, 1 / from.height);
    pass.draw(renderer, to);
  }
  const ONE = new T.Vector3(1, 1, 1);
  /** Keeps the average of a tint at 1, so a grade shifts hue and not brightness. */
  const tint = new T.Color();
  function neutral(hex: number, out: T.Vector3) {
    tint.setHex(hex, T.LinearSRGBColorSpace);
    const l = 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b;
    out.set(tint.r / l, tint.g / l, tint.b / l);
    out.lerp(ONE, 0.45);
  }

  return {
    fit,
    /** Where the scene must be drawn. */
    get target() {
      return hdr;
    },
    /** Turns the high-range picture into the final one. `rush` is 0 to 1 under turbo. */
    finish(look: SkyLook, rush: number) {
      if (!hdr) return;
      const clear = renderer.autoClear;
      run(prefilter, hdr, glow[0]);
      for (let i = 1; i < glow.length; i++) run(down, glow[i - 1], glow[i]);
      // Each upward step adds onto the sharper level below it.
      renderer.autoClear = false;
      up.material.uniforms.uGain.value = 0.85;
      for (let i = glow.length - 1; i > 0; i--) run(up, glow[i], glow[i - 1]);
      renderer.autoClear = clear;
      const u = composite.material.uniforms,
        g = look.grade;
      u.uMap.value = hdr.texture;
      u.uBloom.value = glow[0].texture;
      u.uBloomGain.value = 0.34 * g.bloom;
      u.uExposure.value = g.exposure;
      u.uContrast.value = g.contrast;
      u.uSaturation.value = g.saturation;
      u.uRush.value = rush;
      u.uAspect.value = hdr.width / hdr.height;
      neutral(g.shadows, u.uShadows.value);
      neutral(g.lights, u.uLights.value);
      composite.draw(renderer, null);
    },
    /** A tiny target of the same kind as the real one, to build programs against. */
    sample(tier: Quality["tier"]) {
      return new T.WebGLRenderTarget(8, 8, {
        ...options,
        depthBuffer: true,
        samples: CHAIN[tier === "mid" ? "mid" : "high"].samples,
      });
    },
    /** Frees the targets, for the low tier. */
    release,
    dispose() {
      release();
      for (const p of [prefilter, down, up, composite]) p.dispose();
    },
  };
}
