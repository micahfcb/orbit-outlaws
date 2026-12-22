import * as T from "three";
import { random } from "../../paint";
import type { Land } from "./land";
import { fixOf, FALL, type StageUniforms } from "./shared";

/**
 * Light in the air, all additive and thin: the halo outside each edge, the glow that stands over
 * a pit, and the energy fence of Wreck It.
 */
export function createGlowGeometry(land: Land, walls: boolean) {
  const position: number[] = [],
    glow: number[] = [],
    fix: number[] = [],
    index: number[] = [];
  for (const line of land.edges) {
    const n = line.s.length,
      m = line.x.length;
    /** kind: 0 halo, 1 fence, 2 pit light. */
    const ribbon = (kind: number, rows: [offset: number, y: number, v: number][]) => {
      const first = position.length / 3,
        k = rows.length;
      for (let i = 0; i < n; i++)
        for (const [o, y, v] of rows) {
          const j = i % m;
          position.push(line.x[j] + line.ox[j] * o, line.y[j] + y, line.z[j] + line.oz[j] * o);
          glow.push(line.s[i], kind, v, y);
          fix.push(...fixOf(line, line.x[j], line.y[j], line.z[j], 0.5));
        }
      for (let i = 0; i + 1 < n; i++)
        for (let j = 0; j + 1 < k; j++) {
          const a = first + i * k + j;
          index.push(a, a + k, a + 1, a + 1, a + k, a + k + 1);
        }
    };
    if (line.pit && !line.born)
      ribbon(2, [
        [0.4, -0.6, 1],
        [0.5, 1.1, 0.35],
        [0.8, 3.1, 0],
      ]);
    else
      ribbon(0, [
        [0.2, 0.2, 1],
        [1.5, -0.2, 0.3],
        [3.4, -1.2, 0],
      ]);
    if (walls)
      ribbon(1, [
        [0.52, 1.2, 1],
        [0.52, 1.9, 0.6],
        [0.52, 2.8, 0],
      ]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("aGlow", new T.Float32BufferAttribute(glow, 4));
  g.setAttribute("aFix", new T.Float32BufferAttribute(fix, 4));
  g.setIndex(index);
  return g;
}

export function createGlowMaterial(uniforms: StageUniforms) {
  return new T.ShaderMaterial({
    name: "arena-glow",
    uniforms: { ...uniforms },
    vertexShader: /* glsl */ `
      attribute vec4 aGlow; uniform vec4 uCarPose[8]; uniform vec4 uCarGlow[8];
      varying vec4 vG; varying vec3 vNear;
      ${FALL}
      void main(){
        vec3 p=position,n=vec3(0.); float gone=fall(p,n);
        vG=vec4(aGlow.xy,aGlow.z*(1.-gone),aGlow.w); vNear=vec3(0.);
        if(aGlow.y>.5&&aGlow.y<1.5) for(int i=0;i<8;i++){ vec2 o=p.xz-uCarPose[i].xy; float q=dot(o,o); if(q<70.) vNear+=uCarGlow[i].rgb*uCarPose[i].w*exp(-q*.12); }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      varying vec4 vG; varying vec3 vNear;
      uniform vec3 uLip,uGlow; uniform vec2 uRise; uniform vec4 uWarn; uniform float uTime;
      void main(){
        vec3 c;
        if(vG.y<.5) c=uLip*vG.z*vG.z*(.13+1.5*uRise.y);
        else if(vG.y>1.5) c=uGlow*vG.z*vG.z*(.2+.05*sin(uTime*1.3+vG.x*.1));
        else {
          // Hexagon fence: faint until a car comes near, then it lights up around it
          vec2 q=vec2(vG.x,vG.w*1.6); q.x+=mod(floor(q.y),2.)*.5; vec2 f=abs(fract(q)-.5);
          float cell=smoothstep(.36,.5,max(f.x,f.y)),near=clamp(dot(vNear,vec3(.5)),0.,1.);
          float sweep=pow(.5+.5*sin(vG.x*.35-uTime*1.6*uWarn.w),12.);
          c=uLip*vG.z*(.05+.2*cell+.12*sweep)+vNear*vG.z*(.15+1.1*cell)+uLip*near*vG.z*.25;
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

/** Dust and glowing smoke over the part that has just let go. Hidden the rest of the time. */
export function createDust(uniforms: StageUniforms, count = 80) {
  const rand = random(77);
  const quad = new T.PlaneGeometry(1, 1);
  const material = new T.ShaderMaterial({
    name: "arena-dust",
    uniforms: { ...uniforms, uFallen: { value: new T.Vector2(99, 0) } },
    vertexShader: /* glsl */ `
      attribute vec4 aPlace,aSeed; uniform vec2 uFallen; varying vec2 vQ; varying float vA; varying float vHot;
      void main(){
        float t=max(0.,uFallen.x-aSeed.y*.35),k=t/1.5;
        vec3 p=aPlace.xyz; p.xz+=normalize(p.xz+.01)*t*1.2+(aSeed.zw-.5)*3.; p.y+=-.5+t*(2.3+3.*aSeed.w)-t*t*1.5;
        vec4 m=viewMatrix*vec4(p,1.);
        float s=(1.6+2.4*aSeed.w)*(.35+1.1*sqrt(k))*step(abs(aPlace.w-uFallen.y),.1),w=aSeed.y*6.+t*.7*(aSeed.z-.5);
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
  const make = (land: Land | null) => {
    const place: number[] = [],
      seed: number[] = [];
    for (let k = 1; k <= (land?.phases ?? 0); k++) {
      const own = land!.shards.filter((s) => s.phase === k);
      for (let i = 0; i < count && own.length; i++) {
        const s = own[Math.floor(rand() * own.length)];
        place.push(s.x, s.y, s.z, k);
        seed.push(rand(), rand(), rand(), rand());
      }
    }
    if (!place.length) place.push(0, -900, 0, 9), seed.push(0, 0, 0, 0);
    const g = new T.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("aPlace", new T.InstancedBufferAttribute(Float32Array.from(place), 4));
    g.setAttribute("aSeed", new T.InstancedBufferAttribute(Float32Array.from(seed), 4));
    g.instanceCount = place.length / 4;
    return g;
  };
  const mesh = new T.Mesh<T.BufferGeometry, T.ShaderMaterial>(make(null), material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  return {
    mesh,
    /** x = seconds since the last fall, y = its phase. */
    fallen: material.uniforms.uFallen.value as T.Vector2,
    apply(land: Land) {
      mesh.geometry.dispose();
      mesh.geometry = make(land);
    },
  };
}
