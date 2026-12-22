import * as T from "three";
import type { Arena } from "../../../sim/types";
import { CAR_COUNT, FLASH_COUNT } from "../../contract";
import { TERRAIN } from "../../terrain";
import type { Look } from "../looks";
import { createFloorPainting } from "./floor";
import type { Land } from "./land";
import { FALL, type StageUniforms } from "./shared";

/**
 * The floor of the low tier. The full floor is painted once per round into one picture from above,
 * with its light, hills, seams and sheen. In play a pixel costs two texture reads. What moves lies
 * on top and covers few pixels: light and shadow of the cars, and explosion light.
 * These programs are the same in every arena.
 */
/** Points of the picture. They are shared out over the shape of the stage: about 5 cm each. */
const AREA = 5.5e6;
/** The picture is painted in strips, one per pause, so no frame carries it all. */
const STRIPS = 14;

const FLOOR_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aMore;
uniform vec4 uMap;
varying vec2 vMap;
varying vec3 vTo;
varying vec2 vPat;
#ifdef DANGER
varying vec4 vShard;
#endif
${FALL}
void main(){
  vec3 p=position,n=normal;
  vPat=p.xz; vMap=(p.xz-uMap.xy)*uMap.zw;
  float gone=fall(p,n);
  #ifdef DANGER
    vShard=vec4(aMore.zw,aFix.z,gone);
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
#ifdef DANGER
varying vec4 vShard; // metres to the shard's border, metres past the line, phase, gone
uniform vec4 uWarn;
uniform vec3 uGlow;
float ln(float d,float hw,float w){ return clamp((hw-d)/max(w,1e-4)+.5,0.,1.); }
#endif
void main(){
  vec4 paper=texture2D(uFloor,vMap);
  vec3 c=paper.rgb;
  // The painted light breathes in slow waves.
  c+=c*paper.a*.3*sin(dot(vPat,vec2(.31,.23))-uTime*1.7);
  // Fine grain close to the camera, where the picture itself is too coarse.
  c*=.8+.4*texture2D(uNoise,vPat*.27).g;
  // The sky mirrors in the far floor.
  float g=1.-vTo.y*inversesqrt(dot(vTo,vTo)); g*=g; c+=uSheenLow*min(g*g,.36);
  #ifdef DANGER
    vec3 glow=vec3(0.); float w=fwidth(vPat.x)+fwidth(vPat.y)+.01;
    if(vShard.z>.5&&abs(vShard.z-uWarn.x)<.5){
      float p=uWarn.y,q=uWarn.z;
      vec3 fire=mix(vec3(1.,.26,.02),vec3(1.,.045,.02),p);
      c*=.65-.3*p;
      glow+=fire*(ln(vShard.x,.03+.16*p,w)*(.8+1.8*p)+exp(-vShard.x*5.)*(.1+.3*q)+.035+.1*q);
      // Bars roll toward the floor that stays: drive this way.
      glow+=vec3(1.,.78,.2)*ln(abs(fract(vShard.y/3.6+uTime*.8*uWarn.w)-.5)*3.6,.3,w)*(.22+.3*q)+vec3(1.,.72,.2)*ln(vShard.y,.22,w)*(1.2+q);
    }
    if(vShard.w>0.){
      // Freshly torn plates: burning edges on dark stone
      float hot=exp(-max(vShard.x,0.)*9.)*(1.-vShard.w*.8);
      c*=.6-.35*vShard.w; glow+=mix(vec3(1.,.14,.02),uGlow,.25)*hot*3.2+vec3(1.,.55,.2)*pow(hot,4.)*2.;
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

/** Contact shadow and team light under each car, and the light of explosions, as patches on the floor. */
function createPatches(uniforms: StageUniforms) {
  const g = new T.InstancedBufferGeometry();
  // Fine enough to follow a hill.
  const sheet = new T.PlaneGeometry(2, 2, 8, 8).rotateX(-Math.PI / 2);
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
        ${TERRAIN}
        attribute float aWho;
        uniform vec4 uCarPose[${CAR_COUNT}],uCarGlow[${CAR_COUNT}],uFlashPos[${FLASH_COUNT}];
        uniform float uCarHeight[${CAR_COUNT}];
        uniform vec3 uFlashColor[${FLASH_COUNT}];
        varying vec4 vAt; varying vec4 vLight; varying vec2 vFloor;
        void main(){
          int i=int(aWho+.5); vec2 q=position.xz,at; float level;
          if(i<${CAR_COUNT}){
            vec4 c=uCarPose[i]; at=c.xy; level=uCarHeight[i]; float on=step(.01,c.w); q*=5.2*on;
            float cs=cos(c.z),sn=sin(c.z);
            vAt=vec4(q,vec2(q.x*cs+q.y*sn,q.x*sn-q.y*cs)); vLight=vec4(uCarGlow[i].rgb*uCarGlow[i].w*c.w,c.w);
          } else {
            vec4 f=uFlashPos[i-${CAR_COUNT}]; at=f.xz; level=f.y; float r=sqrt(max(0.,f.w*f.w-f.y*f.y*.3));
            vAt=vec4(q*5.2,9.,9.); q*=r; vLight=vec4(uFlashColor[i-${CAR_COUNT}],0.);
          }
          vec2 p=at+q,land=terrain(p);
          // No light where the floor is gone, or lies far above or below the car.
          vFloor=vec2(land.y,clamp(1.3-abs(level-land.x)*.55,0.,1.));
          gl_Position=projectionMatrix*viewMatrix*vec4(p.x,land.x+.03,p.y,1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vAt; varying vec4 vLight; varying vec2 vFloor;
        void main(){
          float q=dot(vAt.xy,vAt.xy)/27.04,k=max(0.,1.-q); k*=k;
          vec2 e=max(abs(vAt.zw)-vec2(.8,1.2),0.);
          float dark=vLight.a*.8*exp(-dot(e,e)*2.4)*vFloor.y;
          float on=step(0.,vFloor.x);
          vec3 light=vLight.rgb*(vLight.a>0.?k*k*.34+k*.05:k*.28)*vFloor.y;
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
  uniforms: StageUniforms,
  noise: T.Texture,
) {
  // three.js then uses the programs of the visible canvas: film curve and sRGB numbers.
  const target = Object.assign(
    new T.WebGLRenderTarget(1, 1, {
      colorSpace: T.SRGBColorSpace,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
    }),
    { isXRRenderTarget: true },
  );
  const map = { value: new T.Vector4(0, 0, 1, 1) },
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
        uMap: map,
        uSheenLow: sheen,
      },
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      fog: true,
      side: T.DoubleSide,
    });
  const calm = floor(false),
    danger = floor(true);
  const root = new T.Group();
  const patches = createPatches(uniforms),
    spare = new T.Mesh<T.BufferGeometry, T.Material>(patches.geometry, danger);
  spare.visible = false;
  patches.renderOrder = 2;
  for (const m of [patches, spare]) {
    m.frustumCulled = false;
    root.add(m);
  }

  const easel = new T.Scene(),
    eye = new T.Camera(),
    sheet = new T.Mesh<T.BufferGeometry, T.Material>();
  sheet.frustumCulled = false;
  easel.add(sheet);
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
    spare,
    /** Paints the floor in the background. Resolves when the picture is complete. */
    async paint(
      arena: Arena,
      look: Look,
      land: Land,
      environment: () => T.Texture | null,
    ) {
      const mine = ++job,
        b = land.stage.bounds,
        room = 0.6,
        wide = b.maxX - b.minX + room * 2,
        deep = b.maxZ - b.minZ + room * 2,
        scale = Math.min(Math.sqrt(AREA / (wide * deep)), 4096 / Math.max(wide, deep)),
        height = Math.round(deep * scale);
      target.setSize(Math.round(wide * scale), height);
      map.value.set(
        b.minX - room,
        b.minZ - room,
        1 / wide,
        1 / deep,
      );
      sheen.value.setHex(look.sheen).multiplyScalar(0.6 * look.reflect);
      painting?.dispose();
      const m = (painting = createFloorPainting(
        arena,
        look,
        uniforms,
        environment(),
        map,
      ));
      sheet.geometry = land.floor;
      sheet.material = m;
      let compiled: Promise<unknown> | null = null;
      into(() => {
        const color = renderer.getClearColor(new T.Color()),
          alpha = renderer.getClearAlpha();
        renderer.setClearColor(look.base, 0);
        renderer.clear();
        renderer.setClearColor(color, alpha);
        compiled = renderer.compileAsync(easel, eye);
      });
      await compiled;
      for (let i = 0; i < STRIPS; i++) {
        if (mine !== job) return;
        m.uniforms.uEnv.value = environment();
        target.texture.generateMipmaps = i === STRIPS - 1;
        target.scissorTest = true;
        const from = Math.floor((i * height) / STRIPS);
        target.scissor.set(0, from, target.width, Math.floor(((i + 1) * height) / STRIPS) - from);
        into(() => renderer.render(easel, eye));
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
    },
  };
}
