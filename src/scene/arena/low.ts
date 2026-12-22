import * as T from "three";
import type { Arena } from "../../sim/types";
import { CAR_COUNT, FLASH_COUNT } from "../contract";
import { createFloorPainting } from "./floor";
import { TAU } from "./kit";
import type { Look } from "./looks";
import type { Plan } from "./platform";
import { GROUND, GROUND_HEIGHT } from "../ground";
import { FALL, type ArenaUniforms } from "./shared";

/**
 * The floor of the low tier. The full floor is painted once per round into one picture from above,
 * with its light, seams and sheen. In play a pixel costs one texture read. What moves lies on top
 * and covers few pixels: light and shadow of the cars, explosion light, and the new edge after a
 * ring has fallen. These programs are the same in every arena.
 */
const SIZE = 1536;
/** The picture is painted in strips, one per pause, so no frame carries it all. */
const STRIPS = 8;

const FLOOR_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute float aEdge;
uniform float uSpan;
varying vec2 vMap;
varying vec3 vTo;
varying vec2 vPat;
varying float vSlope;
uniform vec3 uSun;
#ifdef DANGER
varying vec3 vShard;
#endif
${FALL}
void main(){
  // A floor without normals is flat.
  vec3 p=position,n=dot(normal,normal)>.1?normal:vec3(0.,1.,0.);
  // The picture holds the light of a flat floor. A slope gets more or less of it.
  vSlope=clamp(.45+.55*dot(n,uSun)/max(uSun.y,.2),.35,1.35);
  vPat=p.xz; vMap=p.xz/uSpan*.5+.5;
  float gone=fall(p,n);
  #ifdef DANGER
    vShard=vec3(aEdge,aFix.z,gone);
  #endif
  vTo=cameraPosition-p;
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;

const FLOOR_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uFloor,uNoise;
uniform vec3 uSheenLow;
uniform float uTime;
varying vec2 vMap;
varying vec3 vTo;
varying vec2 vPat;
varying float vSlope;
#ifdef DANGER
${GROUND}
varying vec3 vShard;
uniform vec3 uGlow;
float ln(float d,float hw,float w){ return clamp((hw-d)/max(w,1e-4)+.5,0.,1.); }
#endif
void main(){
  vec4 paper=texture2D(uFloor,vMap);
  vec3 c=paper.rgb*vSlope;
  // The painted light breathes in slow waves.
  c+=c*paper.a*.3*sin(dot(vPat,vec2(.31,.23))-uTime*1.7);
  // Fine grain close to the camera, where the picture itself is too coarse.
  c*=.82+.36*texture2D(uNoise,vPat*.23).g;
  // The sky mirrors in the far floor.
  float g=1.-vTo.y*inversesqrt(dot(vTo,vTo)); g*=g; c+=uSheenLow*min(g*g,.36);
  #ifdef DANGER
    vec3 glow=vec3(0.); Ground g0=ground(vPat); float w=fwidth(vPat.x)+fwidth(vPat.y)+.01;
    if(g0.falls>0.&&vShard.y>.5){
      float p=uWarn.y,q=uWarn.z;
      vec3 fire=mix(vec3(1.,.26,.02),vec3(1.,.045,.02),p);
      c*=.65-.3*p;
      glow+=fire*(ln(vShard.x,.03+.16*p,w)*(.8+1.8*p)+exp(-max(vShard.x,0.)*5.)*(.1+.3*q)+.03+.1*q);
      // Arrows roll inward: drive this way.
      float f=(fract(g0.along/6.9)-.5)*6.9;
      float v=fract(g0.falls*.5+uTime*.8*uWarn.w-abs(f)*.3)-.5;
      glow+=vec3(1.,.78,.2)*ln(abs(v)*2.,.26,w)*ln(abs(f),1.05,w)*(.3+.35*q);
    }
    if(g0.falls>-90.) glow+=vec3(1.,.72,.2)*ln(abs(g0.falls),.16,w)*(1.2+uWarn.z);
    if(vShard.z>0.){
      // Freshly torn plates: burning edges on dark stone
      float hot=exp(-max(vShard.x,0.)*9.)*(1.-vShard.z*.8);
      c*=.6-.35*vShard.z; glow+=mix(vec3(1.,.14,.02),uGlow,.25)*hot*3.2+vec3(1.,.55,.2)*pow(hot,4.)*2.;
    }
    gl_FragColor=vec4(glow,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    c+=gl_FragColor.rgb;
  #endif
  // The picture already went through the film curve.
  gl_FragColor=vec4(c,1.);
  #include <fog_fragment>
}`;

/** The rim band and its light, for the edge that a collapse leaves behind. Same marks as floor.ts. */
function createEdge(uniforms: ArenaUniforms, spill: { value: T.Vector2 }) {
  const segments = 128,
    rows = [0, 1.23, 6];
  const position: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= segments; i++)
    for (const d of rows) position.push((i / segments) * TAU, 0, d);
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < 2; j++) {
      const a = i * 3 + j;
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return new T.Mesh(
    g,
    new T.ShaderMaterial({
      name: "floor-low-edge",
      uniforms: { ...uniforms, uSpill: spill },
      vertexShader: /* glsl */ `
        uniform vec4 uEdge; varying vec2 vAt;
        void main(){
          float r=uEdge.x-position.z; vAt=vec2(position.x,position.z);
          gl_Position=projectionMatrix*viewMatrix*vec4(sin(position.x)*r,.012,cos(position.x)*r,1.);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec4 uEdge,uWarn; uniform vec2 uSpill; uniform vec3 uRim,uGroove; varying vec2 vAt;
        float ln(float d,float hw,float w){ return clamp((hw-d)/max(w,1e-4)+.5,0.,1.); }
        void main(){
          float d=vAt.y,R=uEdge.x,w=fwidth(d)+.01,n=floor(R*3.2);
          float kerb=1.-smoothstep(1.2-w,1.22,d);
          float teeth=ln(abs(fract(vAt.x*n/${TAU.toFixed(5)}+(d-.6)*.5)-.5)*${TAU.toFixed(5)}*R/n,.52,fwidth(vAt.x)*R+w);
          float mark=kerb*teeth*ln(abs(d-.62),.4,w);
          float fade=1.-smoothstep(3.,6.,d);
          vec3 c=uGroove*.6*kerb+uRim*(mark*(.55+.5*uEdge.w)+uSpill.x*exp(-d*.62)*(.3+uEdge.w)*.3*fade);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          // During a warning the hot plates must show through.
          gl_FragColor=vec4(gl_FragColor.rgb*mix(fade*.6,1.,kerb),kerb*(uWarn.x>0.?.3:.88));
        }`,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
}

/** Contact shadow and team light under each car, and the light of explosions, as patches on the floor. */
function createPatches(uniforms: ArenaUniforms) {
  const g = new T.InstancedBufferGeometry();
  // Fine enough to follow a hill.
  const sheet = new T.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2);
  g.setAttribute("position", sheet.getAttribute("position"));
  g.setIndex(sheet.getIndex());
  const count = CAR_COUNT + FLASH_COUNT;
  g.setAttribute(
    "aWho",
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: count }, (_, i) => i),
      1,
    ),
  );
  g.instanceCount = count;
  return new T.Mesh(
    g,
    new T.ShaderMaterial({
      name: "floor-low-patches",
      uniforms: { ...uniforms },
      vertexShader: /* glsl */ `
        ${GROUND_HEIGHT}
        attribute float aWho;
        uniform vec4 uCarPose[${CAR_COUNT}],uCarGlow[${CAR_COUNT}],uFlashPos[${FLASH_COUNT}];
        uniform vec3 uFlashColor[${FLASH_COUNT}];
        varying vec4 vAt; varying vec4 vLight; varying vec2 vWorld;
        void main(){
          int i=int(aWho+.5); vec2 q=position.xz,at;
          if(i<${CAR_COUNT}){
            vec4 c=uCarPose[i]; at=c.xy; float on=step(.01,c.w); q*=5.2*on;
            float cs=cos(c.z),sn=sin(c.z);
            vAt=vec4(q,vec2(q.x*cs+q.y*sn,q.x*sn-q.y*cs)); vLight=vec4(uCarGlow[i].rgb*uCarGlow[i].w*c.w,c.w);
          } else {
            vec4 f=uFlashPos[i-${CAR_COUNT}]; at=f.xz; float r=sqrt(max(0.,f.w*f.w-f.y*f.y));
            vAt=vec4(q*5.2,9.,9.); q*=r; vLight=vec4(uFlashColor[i-${CAR_COUNT}],0.);
          }
          vWorld=at+q;
          gl_Position=projectionMatrix*viewMatrix*vec4(vWorld.x,groundHeight(vWorld)+.02,vWorld.y,1.);
        }`,
      fragmentShader: /* glsl */ `
        ${GROUND} varying vec4 vAt; varying vec4 vLight; varying vec2 vWorld;
        void main(){
          float q=dot(vAt.xy,vAt.xy)/27.04,k=max(0.,1.-q); k*=k;
          vec2 e=max(abs(vAt.zw)-vec2(.8,1.2),0.);
          float dark=vLight.a*.8*exp(-dot(e,e)*2.4);
          float on=step(0.,ground(vWorld).edge);
          vec3 light=vLight.rgb*(vLight.a>0.?k*k*.34+k*.05:k*.28);
          gl_FragColor=vec4(light*(1.-.75*dark),1.-dark)*on+vec4(0.,0.,0.,1.-on);
        }`,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      // Light adds, shadow multiplies.
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.SrcAlphaFactor,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
}

export function createLowFloor(
  renderer: T.WebGLRenderer,
  uniforms: ArenaUniforms,
  noise: T.Texture,
) {
  // three.js then uses the programs of the visible canvas: film curve and sRGB numbers.
  const target = Object.assign(
    new T.WebGLRenderTarget(SIZE, SIZE, {
      colorSpace: T.SRGBColorSpace,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
    }),
    { isXRRenderTarget: true },
  );
  const spill = { value: new T.Vector2() },
    span = { value: 40 },
    sheen = { value: new T.Color() };
  const floor = (danger: boolean) =>
    new T.ShaderMaterial({
      name: danger ? "floor-low-danger" : "floor-low",
      defines: danger ? { DANGER: "" } : {},
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        ...uniforms,
        uFloor: { value: target.texture },
        uNoise: { value: noise },
        uSpan: span,
        uSheenLow: sheen,
      },
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      fog: true,
    });
  const calm = floor(false),
    danger = floor(true);
  const root = new T.Group();
  const edge = createEdge(uniforms, spill),
    patches = createPatches(uniforms),
    spare = new T.Mesh<T.BufferGeometry, T.Material>(edge.geometry, danger);
  spare.visible = false;
  edge.renderOrder = 1;
  patches.renderOrder = 2;
  for (const m of [edge, patches, spare]) {
    m.frustumCulled = false;
    root.add(m);
  }

  const stage = new T.Scene(),
    eye = new T.Camera(),
    quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  stage.add(quad);
  let painting: T.ShaderMaterial | null = null,
    job = 0;
  function into(work: () => void) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    work();
    renderer.setRenderTarget(before);
  }
  const pause = () => new Promise<void>((r) => setTimeout(r, 12));

  return {
    root,
    calm,
    danger,
    edge,
    spare,
    /** Paints the floor in the background. Resolves when the picture is complete. */
    async paint(
      arena: Arena,
      look: Look,
      plan: Plan,
      environment: () => T.Texture | null,
    ) {
      const mine = ++job;
      span.value = plan.outer + 0.5;
      spill.value.set(look.spillOuter, look.spillInner);
      sheen.value
        .setHex(look.sheen)
        .multiplyScalar(0.6 * look.reflect);
      painting?.dispose();
      const m = (painting = createFloorPainting(
        arena,
        look,
        uniforms,
        environment(),
        span.value,
      ));
      m.uniforms.uEdge.value.set(plan.outer, plan.inner, 1, 0);
      quad.material = m as unknown as T.MeshBasicMaterial;
      let compiled: Promise<unknown> | null = null;
      into(() => {
        const color = renderer.getClearColor(new T.Color()),
          alpha = renderer.getClearAlpha();
        renderer.setClearColor(look.base, 0);
        renderer.clear();
        renderer.setClearColor(color, alpha);
        compiled = renderer.compileAsync(stage, eye);
      });
      await compiled;
      for (let i = 0; i < STRIPS; i++) {
        if (mine !== job) return;
        m.uniforms.uEnv.value = environment();
        target.texture.generateMipmaps = i === STRIPS - 1;
        target.scissorTest = true;
        target.scissor.set(0, (i * SIZE) / STRIPS, SIZE, SIZE / STRIPS);
        into(() => renderer.render(stage, eye));
        target.scissorTest = false;
        await pause();
      }
      if (mine !== job) return;
      m.dispose();
      painting = null;
    },
    dispose() {
      job++;
      painting?.dispose();
      target.dispose();
      calm.dispose();
      danger.dispose();
      quad.geometry.dispose();
    },
  };
}
