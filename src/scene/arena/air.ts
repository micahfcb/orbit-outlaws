import * as T from "three";
import type { Look } from "./looks";
import type { ArenaUniforms } from "./shared";
import { random } from "../paint";

/** Specks that drift in a box around the camera: embers, snow, dust. Moved in the shader only. */
export function createMotes(uniforms: ArenaUniforms, count = 260) {
  const rand = random(31);
  const quad = new T.PlaneGeometry(1, 1);
  const g = new T.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  g.setAttribute("aSeed", new T.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  const material = new T.ShaderMaterial({
    name: "arena-motes",
    uniforms: {
      ...uniforms,
      uMote: { value: new T.Vector4() },
      uMoteColor: { value: new T.Color() },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform vec4 uMote,uWarn; uniform float uTime; varying vec2 vQ; varying float vA;
      void main(){
        float t=uTime*mix(.25,1.,uWarn.w); vec3 box=vec3(56.,17.,56.);
        vec3 p=aSeed.xyz*box; p.y+=t*uMote.x*(.6+.8*aSeed.w);
        p.xz+=uMote.z*vec2(sin(t*.7+aSeed.w*40.),cos(t*.6+aSeed.x*37.));
        vec3 low=cameraPosition-box*vec3(.5,.62,.5); p=low+mod(p-low,box);
        vec4 m=viewMatrix*vec4(p,1.); float d=-m.z;
        vA=smoothstep(3.,8.,d)*(1.-smoothstep(20.,28.,d))*mix(1.,.55+.45*sin(t*(1.5+2.*aSeed.y)+aSeed.z*30.),uMote.w);
        float s=uMote.y*(.6+1.1*aSeed.z*aSeed.z)*(1.+d*.02);
        m.xy+=position.xy*s*2.; vQ=position.xy*2.; gl_Position=projectionMatrix*m;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uMoteColor; varying vec2 vQ; varying float vA;
      void main(){ float d=dot(vQ,vQ); if(d>1.) discard; gl_FragColor=vec4(uMoteColor*1.3,(1.-d)*(1.-d*.4)*vA*.85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return {
    mesh,
    count,
    apply(look: Look) {
      const m = look.motes;
      material.uniforms.uMote.value.set(m.rise, m.size, m.sway, m.flicker);
      material.uniforms.uMoteColor.value.setHex(m.color);
    },
  };
}
