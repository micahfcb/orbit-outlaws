import * as T from "three";
import type { Look } from "./looks";
import type { ArenaUniforms } from "./shared";
import { TAU } from "./kit";
import { random } from "../paint";

/**
 * Light in the air, all additive and thin: the halo outside each rim, the glow that stands over
 * the pit, and the energy fence of Wreck It. Vertices are (angle, height, offset from the rim).
 */
export function createGlowGeometry(inner: number, walls: boolean) {
  const position: number[] = [],
    data: number[] = [],
    index: number[] = [];
  /** kind: 0 halo, 1 fence. side: 0 outer, 1 inner. */
  const ribbon = (
    side: number,
    kind: number,
    rows: [offset: number, y: number, v: number][],
    segments: number,
  ) => {
    const first = position.length / 3;
    for (let i = 0; i <= segments; i++)
      for (const [o, y, v] of rows) {
        position.push((i / segments) * TAU, y, side ? -o : o);
        data.push(side, kind, v, i / segments);
      }
    const n = rows.length;
    for (let i = 0; i < segments; i++)
      for (let j = 0; j + 1 < n; j++) {
        const a = first + i * n + j;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
  };
  ribbon(
    0,
    0,
    [
      [0.2, 0.2, 1],
      [1.5, -0.2, 0.3],
      [3.4, -1.2, 0],
    ],
    96,
  );
  if (inner)
    ribbon(
      1,
      2,
      [
        [0.4, -0.6, 1],
        [0.5, 1.1, 0.35],
        [0.8, 3.1, 0],
      ],
      72,
    );
  if (walls) {
    ribbon(
      0,
      1,
      [
        [0.52, 1.2, 1],
        [0.52, 1.9, 0.6],
        [0.52, 2.8, 0],
      ],
      160,
    );
    if (inner)
      ribbon(
        1,
        1,
        [
          [0.52, 1.2, 1],
          [0.52, 1.9, 0.6],
          [0.52, 2.8, 0],
        ],
        96,
      );
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("aGlow", new T.Float32BufferAttribute(data, 4));
  g.setIndex(index);
  return g;
}

export function createGlowMaterial(uniforms: ArenaUniforms) {
  return new T.ShaderMaterial({
    name: "arena-glow",
    uniforms: { ...uniforms },
    vertexShader: /* glsl */ `
      attribute vec4 aGlow; uniform vec4 uEdge; uniform vec4 uCarPose[8]; uniform vec4 uCarGlow[8];
      varying vec4 vG; varying vec3 vNear; varying vec2 vP;
      void main(){
        float R=aGlow.x>.5?uEdge.y:uEdge.x; vec2 er=vec2(sin(position.x),cos(position.x));
        vec3 p=vec3(er.x*(R+position.z),position.y,er.y*(R+position.z));
        vG=aGlow; vNear=vec3(0.); vP=vec2(position.x*floor(R),p.y);
        if(aGlow.y>.5&&aGlow.y<1.5) for(int i=0;i<8;i++){ vec2 o=p.xz-uCarPose[i].xy; float q=dot(o,o); if(q<70.) vNear+=uCarGlow[i].rgb*uCarPose[i].w*exp(-q*.12); }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      varying vec4 vG; varying vec3 vNear; varying vec2 vP;
      uniform vec3 uRim,uGlow; uniform vec4 uEdge,uWarn; uniform float uTime;
      void main(){
        vec3 c;
        if(vG.y<.5) c=uRim*vG.z*vG.z*(.13+1.5*uEdge.w);
        else if(vG.y>1.5) c=uGlow*vG.z*vG.z*(.2+.05*sin(uTime*1.3+vP.x));
        else {
          // Hexagon fence: faint until a car comes near, then it lights up around it
          vec2 q=vec2(vP.x,vP.y*1.6); q.x+=mod(floor(q.y),2.)*.5; vec2 f=abs(fract(q)-.5);
          float cell=smoothstep(.36,.5,max(f.x,f.y)),near=clamp(dot(vNear,vec3(.5)),0.,1.);
          float sweep=pow(.5+.5*sin(vP.x*.35-uTime*1.6*uWarn.w),12.);
          c=uRim*vG.z*(.05+.2*cell+.12*sweep)+vNear*vG.z*(.15+1.1*cell)+uRim*near*vG.z*.25;
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
  });
}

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

/** Dust and glowing smoke along the ring that has just let go. Hidden the rest of the time. */
export function createDust(uniforms: ArenaUniforms, count = 72) {
  const rand = random(77);
  const quad = new T.PlaneGeometry(1, 1);
  const g = new T.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.getAttribute("position"));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++)
    seeds.set([(i + rand() * 0.8) / count, rand(), rand(), rand()], i * 4);
  g.setAttribute("aSeed", new T.InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  const material = new T.ShaderMaterial({
    name: "arena-dust",
    uniforms: { ...uniforms, uFallen: { value: new T.Vector3() } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; uniform vec3 uFallen; varying vec2 vQ; varying float vA; varying float vHot;
      void main(){
        float t=max(0.,uFallen.x-aSeed.y*.35),a=aSeed.x*6.2832,k=t/1.5; vec2 er=vec2(sin(a),cos(a));
        float R=mix(uFallen.y,uFallen.z,aSeed.z)+t*1.2;
        vec3 p=vec3(er.x*R,-.5+t*(2.3+3.*aSeed.w)-t*t*1.5,er.y*R);
        vec4 m=viewMatrix*vec4(p,1.);
        float s=(1.4+2.2*aSeed.w)*(.35+1.1*sqrt(k)),w=aSeed.y*6.+t*.7*(aSeed.z-.5);
        m.xy+=mat2(cos(w),-sin(w),sin(w),cos(w))*position.xy*s*2.; vQ=position.xy*2.;
        vA=smoothstep(0.,.08,k)*pow(clamp(1.-k,0.,1.),1.4)*.62*smoothstep(3.,9.,-m.z); vHot=1.-k; gl_Position=projectionMatrix*m;
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uTone,uGlow; uniform sampler2D uSurface; varying vec2 vQ; varying float vA; varying float vHot;
      void main(){ float d=length(vQ); float n=texture2D(uSurface,vQ*.14+.3).b; float a=smoothstep(1.,.15,d+(n-.5)*.7)*vA;
        if(a<.004) discard; gl_FragColor=vec4(uTone*(.6+.9*n)+uGlow*vHot*vHot*.8*(1.-d),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  return { mesh, fallen: material.uniforms.uFallen.value as T.Vector3 };
}
