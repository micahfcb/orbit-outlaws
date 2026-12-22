/**
 * Sky painting. The heavy shaders here run once per arena, into textures.
 * The display shaders at the end only read those textures.
 */

/** Baked colours are stored as sqrt(colour / RANGE), which keeps dark blues smooth in 8 bits. */
const CODEC = /* glsl */ `
const float RANGE = 4.;
vec3 encode(vec3 c) { return sqrt(clamp(c / RANGE, 0., 1.)); }
vec3 decode(vec3 c) { return c * c * RANGE; }
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5; }
`;

const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
const mat3 TURN = mat3(0., 1.6, 1.2, -1.6, .72, -.96, -1.2, -.96, 1.28);
float fbm(vec3 p, int octaves) {
  float sum = 0., amp = .5;
  for (int i = 0; i < octaves; i++) { sum += amp * noise(p); p = TURN * p + 1.7; amp *= .5; }
  return sum;
}
/** Sharp bright creases, for filaments and cracks. */
float ridged(vec3 p, int octaves) {
  float sum = 0., amp = .5, carry = 1.;
  for (int i = 0; i < octaves; i++) {
    float n = 1. - abs(noise(p) * 2. - 1.);
    n *= n * carry; carry = clamp(n * 1.6, 0., 1.);
    sum += amp * n; p = TURN * p + 3.1; amp *= .5;
  }
  return sum;
}
`;

export const NEBULA = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform int uFace;
uniform vec3 uVoid, uCloud, uSecond, uHot, uFocus, uSunDir;
uniform float uSeed, uCover, uDust, uAurora, uSea;
${CODEC}${NOISE}
vec3 direction() {
  vec2 p = vUv * 2. - 1.;
  if (uFace == 0) return vec3(1., -p.y, -p.x);
  if (uFace == 1) return vec3(-1., -p.y, p.x);
  if (uFace == 2) return vec3(p.x, 1., p.y);
  if (uFace == 3) return vec3(p.x, -1., -p.y);
  if (uFace == 4) return vec3(p.x, -p.y, 1.);
  return vec3(-p.x, -p.y, -1.);
}
void main() {
  vec3 d = normalize(direction());
  vec3 seed = vec3(uSeed, uSeed * 1.7, uSeed * .6);
  float focus = max(0., dot(d, uFocus)), back = max(0., dot(d, normalize(vec3(-uFocus.x, .16, -uFocus.z))));
  // Two bright regions face each other, so every heading has something to look at.
  float nursery = pow(focus, 5.) + .8 * pow(back, 7.);

  vec3 p = d * 1.9 + seed;
  vec3 warp = vec3(fbm(p, 4), fbm(p + 5.2, 4), fbm(p + 9.7, 4)) - .47;
  vec3 q = p + warp * 2.1;
  float body = fbm(q * 1.25, 6);
  float veins = ridged(q * 1.5 + 4., 5);
  // A tilted river of cloud crosses the horizon.
  float river = exp(-pow((d.y - .06 - .22 * d.x * sign(uFocus.x) + (warp.x) * .5) / .34, 2.));
  float cover = body + river * .2 + nursery * .16 - (1. - uCover) * .28;
  float cloud = smoothstep(.44, .86, cover);
  float mixer = smoothstep(.32, .68, fbm(q * .9 + 17., 4) + nursery * .12 - .13);
  float horizon = exp(-abs(d.y + .02) * 5.);

  vec3 color = uVoid * (.5 + .9 * horizon) * (.7 + body * .6);
  vec3 tint = mix(uCloud, uSecond, mixer);
  color += tint * cloud * (.2 + .55 * cloud + .5 * nursery);
  color += mix(tint, uHot, .6) * pow(veins, 2.2) * (.15 + 1.2 * nursery) * smoothstep(.36, .7, cover) * 1.1;
  color += uHot * pow(cloud, 4.) * nursery * .55;
  // Dust lanes cut the glow into shapes.
  float lanes = smoothstep(.46, .66, fbm(q * 1.9 + 31., 5) + .08 * river);
  color *= 1. - uDust * lanes * (.35 + .5 * cloud);

  if (uAurora > 0.) {
    vec2 ring = normalize(d.xz);
    float wave = fbm(vec3(ring * 1.7, uSeed), 4) * 2.4;
    float sheet = pow(1. - abs(noise(vec3(ring * 2.6 + wave, uSeed * 2.)) * 2. - 1.), 5.)
      + .6 * pow(1. - abs(noise(vec3(ring * 4.3 - wave, uSeed * 3.)) * 2. - 1.), 6.);
    float foot = .02 + .12 * noise(vec3(ring * 3., uSeed + 4.));
    float rise = d.y - foot;
    float hang = smoothstep(-.01, .035, rise) * exp(-max(0., rise) * 5.5);
    float strands = .55 + .75 * noise(vec3(ring * 46., d.y * 1.2));
    vec3 veil = mix(mix(uSecond, uHot, .25), uCloud * 1.2, clamp(rise * 3.6, 0., 1.));
    color += veil * sheet * hang * strands * uAurora * 1.15;
  }

  if (d.y < 0.) {
    // The cloud sea: a lit height field far below the platform.
    float depth = -d.y;
    vec2 g = d.xz / (depth + .035);
    vec3 s = vec3(g * .62, uSeed * 1.3);
    vec2 swirl = vec2(fbm(s * .5, 3), fbm(s * .5 + 8., 3)) - .45;
    s.xy += swirl * 1.7;
    int detail = depth > .16 ? 6 : 4;
    float h = fbm(s, detail);
    float lit = h - fbm(s + vec3(normalize(uSunDir.xz) * .16, 0.), detail);
    float crest = smoothstep(.42, .74, h);
    vec3 sea = mix(uCloud * .12 + uVoid * .5, mix(uCloud, uSecond, .35 + .5 * mixer) * .62, crest);
    sea += mix(uSecond, uHot, .5) * clamp(lit * 3.2, 0., 1.) * crest * .75;
    sea += uSecond * pow(ridged(s * .9 + 2., 4), 3.) * .5;
    sea *= .55 + .9 * nursery;
    // Straight down it falls away into the dark.
    sea *= smoothstep(1.05, .25, depth);
    float blend = smoothstep(.015, .13, depth) * uSea;
    color = mix(color, sea, blend);
  }
  // Thin light where the sky meets the clouds.
  float line = exp(-abs(d.y + .035) * 17.);
  color += mix(uSecond, uHot, .35) * line * (.06 + .5 * nursery) * (.45 + body);
  color += uHot * .06 * pow(max(0., dot(d, uSunDir)), 24.);

  // Calm enough that cars stay the brightest things in the picture.
  color *= .66;
  gl_FragColor = vec4(encode(color) + dither(gl_FragCoord.xy) / 255., 1.);
}`;

/** Half the picture width in planet radii. */
export const PLANET_EXTENT = 2.5;
export const PLANET = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform int uKind; // 0 gas, 1 rock, 2 ice, 3 star, 4 eclipse, 5 hole
uniform vec3 uBase, uBand, uGlow, uRingColor, uLight, uFill;
uniform float uSeed, uRing, uTilt;
${CODEC}${NOISE}
const float FLAT = .27;
float ringBands(float r) {
  float band = .45 + .55 * noise(vec3(r * 26., uSeed, 0.));
  band *= .6 + .4 * noise(vec3(r * 90., uSeed, 3.));
  float gap = smoothstep(.0, .025, abs(r - 1.86)) * (.55 + .45 * smoothstep(0., .015, abs(r - 1.62)));
  return band * gap * smoothstep(1.32, 1.42, r) * smoothstep(2.32, 2.2, r);
}
float craters(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float height = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z), c = i + o;
    float size = .18 + .32 * hash(c + 7.);
    float t = length(o + vec3(hash(c), hash(c + 1.), hash(c + 2.)) - f) / size;
    height += (smoothstep(.55, .95, t) - 1.) * step(t, .95) * .8 + exp(-pow((t - 1.) * 7., 2.)) * .45;
  }
  return height;
}
float terrain(vec3 n) {
  vec3 p = n * 2.3 + uSeed;
  float h = fbm(p + fbm(p, 3), 6);
  if (uKind == 1) h += craters(n * 3.1 + uSeed) * .22 + craters(n * 7.3 + uSeed) * .1;
  if (uKind == 2) h -= ridged(p * 1.1, 5) * .35;
  return h;
}
void main() {
  vec2 p = (vUv * 2. - 1.) * ${PLANET_EXTENT.toFixed(2)};
  float r = length(p);
  float cs = cos(uTilt), sn = sin(uTilt);
  vec2 t = vec2(cs * p.x + sn * p.y, -sn * p.x + cs * p.y);
  vec3 axis = vec3(-sn * sqrt(1. - FLAT * FLAT), cs * sqrt(1. - FLAT * FLAT), FLAT);
  vec3 L = normalize(uLight);
  vec3 color = vec3(0.);
  float alpha = 0.;
  float pixel = ${(PLANET_EXTENT * 2).toFixed(1)} / 1100.;
  float disc = smoothstep(pixel, -pixel, r - 1.);
  float z = sqrt(max(0., 1. - r * r));
  vec3 n = vec3(p, z);

  if (uKind < 3 && r < 1.02) {
    float lat = dot(n, axis);
    vec3 side = normalize(cross(axis, vec3(0., 0., 1.)));
    vec3 local = vec3(dot(n, side), lat, dot(n, cross(side, axis)));
    vec3 albedo; vec3 normal = n;
    if (uKind == 0) {
      float bend = fbm(vec3(local.x * 2.2, lat * 5., local.z * 2.2) + uSeed, 5) - .47;
      float y = lat * 7. + bend * 1.5;
      float bands = fbm(vec3(y * .8, uSeed, 0.), 3) * .75 + .25 * noise(vec3(y * 3.2, uSeed, local.x * .5));
      float wisps = fbm(vec3(local.x * 3., lat * 26. + bend * 9., local.z * 3.) + uSeed, 5);
      albedo = mix(uBase * .5, uBand, smoothstep(.26, .72, bands * .78 + wisps * .26));
      albedo = mix(albedo, uBase * vec3(1.1, .9, 1.05), smoothstep(.5, .75, wisps) * .4);
      vec2 storm = (vec2(local.x, lat) - vec2(.28, -.3)) * vec2(1., 2.1);
      float eyeWall = exp(-pow(length(storm) * 6.5 - .9, 2.) * 2.);
      albedo = mix(albedo, uBand * 1.15, eyeWall * .75);
    } else {
      float h = terrain(local);
      vec2 e = vec2(.012, 0.);
      vec3 grad = vec3(terrain(local + e.xyy) - h, terrain(local + e.yxy) - h, terrain(local + e.yyx) - h) / e.x;
      vec3 world = grad.x * side + grad.y * axis + grad.z * cross(side, axis);
      normal = normalize(n - (world - n * dot(world, n)) * (uKind == 1 ? .34 : .2));
      albedo = uKind == 1
        ? mix(uBand, uBase, smoothstep(.2, .62, h)) * (.75 + .5 * fbm(local * 9. + uSeed, 4))
        : mix(uBase, uBand, smoothstep(.12, .5, h));
    }
    float day = dot(normal, L), soft = smoothstep(-.18, .55, dot(n, L));
    vec3 light = vec3(1.02, .97, .92) * clamp(day * .9 + .1, 0., 1.) * soft * 1.05;
    // Light that leaks around from the nebula keeps the night side alive.
    light += uFill * (.09 + .16 * pow(1. - z, 2.));
    if (uRing > 0.) {
      // The ring's shadow falls across the globe.
      float s = -dot(n, axis) / dot(L, axis);
      if (s > 0.) light *= 1. - .62 * uRing * ringBands(length(n + L * s));
    }
    color = albedo * light;
    color += uGlow * pow(1. - z, 3.2) * (.12 + 1.1 * soft);
    color *= disc; alpha = disc;
  }
  if (uKind < 3) {
    float lit = smoothstep(-.7, .9, dot(p / max(r, .001), L.xy));
    float halo = exp(-max(0., r - 1.) * 18.) * .4 + exp(-max(0., r - 1.) * 5.) * .07;
    color += uGlow * halo * lit * (1. - disc);
    // A small moon.
    vec2 m = (p - vec2(-1.78, 1.12)) / .15; float mr = length(m);
    if (mr < 1.) {
      vec3 mn = vec3(m, sqrt(1. - mr * mr));
      float edge = smoothstep(1., .93, mr);
      vec3 body = mix(uBase, vec3(.7), .5) * (.55 + .6 * fbm(mn * 4. + uSeed, 4)) * (clamp(dot(mn, L), 0., 1.) * 1.1 + .05);
      color = mix(color, body, edge); alpha = max(alpha, edge);
    }
  }
  if (uKind == 3) {
    float boil = ridged(n * 4.2 + fbm(n * 3. + uSeed, 4) * 1.4 + uSeed, 5);
    float cells = fbm(n * 12. + uSeed, 4);
    vec3 hot = mix(uBase * .75, uBand * 1.5, smoothstep(.2, .85, boil * .8 + cells * .3));
    color = hot * (.5 + .75 * pow(z, .5)) * disc; alpha = disc;
    float a = atan(p.y, p.x);
    vec3 around = vec3(cos(a), sin(a), 0.);
    float tongues = ridged(around * 2.6 + vec3(0., 0., r * 1.1) + uSeed, 5);
    float out_ = max(0., r - 1.);
    color += (uBand * .8 * exp(-out_ * 14.) + uGlow * exp(-out_ * 3.4) * (.1 + .8 * tongues)) * (1. - disc)
      * smoothstep(2.45, 1.5, r);
  }
  if (uKind == 4) {
    float a = atan(p.y, p.x);
    vec3 around = vec3(cos(a), sin(a), 0.);
    float rays = fbm(around * 5. + vec3(0., 0., uSeed), 4) * .7 + ridged(around * 9. + uSeed, 3) * .7;
    float out_ = max(0., r - 1.);
    color = uBand * .12 * (fbm(n * 5. + uSeed, 4) + .3) * disc; alpha = disc;
    vec3 corona = mix(vec3(1.), uGlow, clamp(out_ * 3.5, 0., 1.)) * (2.6 * exp(-out_ * 26.) + 1.5 * exp(-out_ * (5.5 - 3. * rays)) * (.25 + rays));
    // The first bead of returning sunlight.
    float bead = exp(-dot(p - vec2(.76, .66), p - vec2(.76, .66)) * 55.);
    color += (corona + vec3(1., .95, .9) * bead * 4.) * (1. - disc) * smoothstep(2.45, 1.4, r);
    color += uGlow * pow(1. - z, 5.) * disc * .5;
  }
  if (uKind == 5) {
    float hole = smoothstep(.62 + pixel, .62 - pixel, r);
    float photon = exp(-pow((r - .68) * 26., 2.)) * 2.6 + exp(-abs(r - .74) * 9.) * .5;
    float doppler = .55 + .75 * smoothstep(.9, -1., t.x / max(r, .2));
    float swirl = fbm(vec3(p * 2.2, uSeed) + r * 3., 5);
    // Light from behind bends over the top of the hole.
    float arch = exp(-pow((r - .92) * 6.5, 2.)) * (.45 + swirl) * smoothstep(-.75, .5, t.y);
    color = mix(uGlow, uBand, clamp(1.7 - r * 1.1, 0., 1.)) * (photon + arch * 1.5) * doppler * (1. - hole);
    color += uGlow * exp(-r * 2.1) * .5 * (1. - hole) * smoothstep(2.4, 1.2, r);
    alpha = clamp(hole + photon * .4, 0., 1.);
  }

  if (uRing > 0.) {
    float squash = uKind == 5 ? .16 : FLAT;
    vec2 e = vec2(t.x, t.y / squash);
    float rr = length(e);
    bool front = t.y < 0.;
    float density, glow = 0.; vec3 ringLight = uRingColor;
    if (uKind == 5) {
      float a = atan(e.y, e.x);
      float streak = fbm(vec3(rr * 7., cos(a - rr * 1.6) * 2., sin(a - rr * 1.6) * 2.) + uSeed, 5);
      density = smoothstep(.8, 1., rr) * smoothstep(2.4, 1.25, rr) * (.35 + 1.1 * streak);
      ringLight = mix(uBand * 2.6, uGlow * 1.3, smoothstep(.85, 1.7, rr)) * (.5 + 1. * smoothstep(1.4, -1.4, t.x));
    } else {
      density = ringBands(rr);
      vec3 at = vec3(p, -(axis.x * p.x + axis.y * p.y) / axis.z);
      float along = dot(at, L);
      float miss = length(at - L * along);
      float shade = along < 0. ? smoothstep(.93, 1.05, miss) : 1.;
      ringLight *= (.1 + .55 * shade) * (.75 + .5 * noise(vec3(rr * 40., uSeed, 9.)));
      ringLight = mix(ringLight, uFill * .5, .12);
    }
    float a = clamp(density * uRing, 0., 1.) * (uKind == 5 ? 1. : .88);
    if (!front) a *= uKind == 5 ? 1. - smoothstep(.64, .6, r) : 1. - disc;
    color = mix(color, ringLight, a); alpha = max(alpha, a) ;
  }
  float edge = smoothstep(1., .94, max(abs(vUv.x * 2. - 1.), abs(vUv.y * 2. - 1.)));
  gl_FragColor = vec4(encode(color * edge) + dither(gl_FragCoord.xy) / 255., alpha * edge);
}`;

/** What car paint and floors reflect: the baked sky plus soft studio lights in the arena's colours. */
export const REFLECTION = {
  vertex: /* glsl */ `
varying vec3 vDirection;
void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragment: /* glsl */ `
precision highp float;
varying vec3 vDirection;
uniform samplerCube uSky;
uniform vec3 uSunDir, uSunColor, uRimColor, uFloor, uEdge, uHotSpot, uFocus;
${CODEC}
float box(vec3 d, vec3 at, vec2 size, float soft) {
  vec3 right = normalize(cross(vec3(0., 1., .001), at)), up = cross(at, right);
  float f = dot(d, at);
  if (f <= 0.) return 0.;
  vec2 q = abs(vec2(dot(d, right), dot(d, up)) / f) - size;
  return smoothstep(soft, 0., length(max(q, 0.)));
}
void main() {
  vec3 d = normalize(vDirection);
  vec3 color = decode(textureCube(uSky, d).rgb) * 1.5;
  color += uHotSpot * pow(max(0., dot(d, uFocus)), 10.) * .5;
  // Key: a broad bright window near the sun. Counter light: a cool strip on the far side.
  color += uSunColor * box(d, normalize(uSunDir + vec3(0., .12, 0.)), vec2(.34, .2), .2) * 2.8;
  color += uRimColor * box(d, normalize(vec3(-uSunDir.x, .34, -uSunDir.z)), vec2(.75, .09), .16) * 2.6;
  // Overhead panels give glossy bodies their long toy-like highlights.
  color += mix(uSunColor, vec3(1.), .5) * smoothstep(.1, 0., abs(d.x * .6 + d.z * .8) - .1) * smoothstep(.72, .9, d.y) * 1.5;
  color += mix(uRimColor, vec3(1.), .35) * smoothstep(.55, 1., d.y) * .22;
  float below = smoothstep(-.02, -.1, d.y);
  vec3 ground = uFloor * (.5 + .4 * smoothstep(-.6, -.05, d.y)) + uEdge * .08;
  color = mix(color, ground, below);
  // The glowing rim of the platform circles the horizon.
  color += uEdge * exp(-pow((d.y + .055) * 34., 2.)) * 1.5;
  // Keep some neutral light, so paint keeps its own colour in every arena.
  color = mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, .68);
  gl_FragColor = vec4(color, 1.);
}`,
};

const CALM = /* glsl */ `
uniform float uFade, uCalm;
varying vec4 vClip;
/** In the garage the left side stays dark and quiet behind the title. */
float calm() { return uFade * mix(1., .12 + .88 * smoothstep(-.4, .5, vClip.x / vClip.w), uCalm); }
`;
const FINISH =
  "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

/** Places a direction at infinite distance, whatever the camera position. */
const FAR = /* glsl */ `
vec4 atInfinity(vec3 direction) {
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * direction, 1.);
  p.z = p.w * .99999;
  return p;
}
`;

export const SHOW_SKY = {
  vertex: `varying vec3 vDirection; varying vec4 vClip; uniform float uSpin;
${FAR}
void main() {
  float c = cos(uSpin), s = sin(uSpin);
  vDirection = vec3(c * position.x + s * position.z, position.y, c * position.z - s * position.x);
  gl_Position = vClip = atInfinity(position);
}`,
  fragment: `varying vec3 vDirection; uniform samplerCube uSky;
${CALM}${CODEC}
void main() {
  gl_FragColor = vec4(decode(textureCube(uSky, vDirection).rgb) * calm() + vec3(.0025, .0034, .018) * uCalm, 1.);${FINISH}}`,
};

export const SHOW_PLANET = {
  vertex: `varying vec2 vUv; varying vec4 vClip;
${FAR}
void main() {
  vUv = uv;
  gl_Position = vClip = atInfinity(mat3(modelMatrix) * position + modelMatrix[3].xyz);
}`,
  fragment: `varying vec2 vUv; uniform sampler2D uMap;
${CALM}${CODEC}
void main() {
  vec4 t = texture2D(uMap, vUv);
  float k = calm();
  gl_FragColor = vec4(decode(t.rgb) * k, t.a * uFade);${FINISH}}`,
};

export const SHOW_STARS = {
  vertex: `attribute vec4 aStar; attribute vec3 aColor;
varying vec3 vColor; varying vec4 vClip; uniform float uTime, uPixel, uSpin;
${FAR}
void main() {
  float c = cos(uSpin), s = sin(uSpin);
  vec3 d = vec3(c * position.x - s * position.z, position.y, c * position.z + s * position.x);
  gl_Position = vClip = atInfinity(d);
  // Slow, shallow twinkle: well under three changes a second.
  float twinkle = 1. + .3 * sin(uTime * aStar.z + aStar.w);
  vColor = aColor * aStar.y * twinkle;
  gl_PointSize = aStar.x * uPixel;
}`,
  fragment: `varying vec3 vColor;
${CALM}
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float d = dot(p, p);
  float glow = max(0., 1. / (1. + d * 42.) - .024);
  gl_FragColor = vec4(vColor * glow * calm(), 1.);${FINISH}}`,
};

export const SHOW_SUN = {
  vertex: SHOW_PLANET.vertex,
  fragment: `varying vec2 vUv; uniform vec3 uColor;
${CALM}
void main() {
  vec2 p = vUv * 2. - 1.;
  float r = length(p), edge = smoothstep(1., .3, r);
  float core = 7. * exp(-r * r * 900.) + .55 * exp(-r * 13.) + .09 * exp(-r * 3.6);
  float streak = .5 * exp(-abs(p.y) * 70.) * exp(-abs(p.x) * 5.) + .2 * exp(-abs(p.x) * 90.) * exp(-abs(p.y) * 9.);
  gl_FragColor = vec4(uColor * (core + streak) * edge * calm(), 1.);${FINISH}}`,
};
