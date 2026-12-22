import * as T from "three";
import type { Look } from "./looks";
import { FINISH, type ArenaUniforms } from "./shared";

/** Every pit in one program. `uKind` picks the behaviour, so changing arena compiles nothing. */
const PITS: Look["pit"][] = [
  "none",
  "molten",
  "sun",
  "energy",
  "water",
  "hole",
  "plasma",
];

const PIT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vWorld;
uniform float uTime;
uniform sampler2D uSurface;
uniform sampler2D uNoise;
uniform vec4 uEdge;
uniform int uKind;
uniform vec3 uDark,uBright,uSkyLight,uHaze;
vec4 n(vec2 p){ return texture2D(uNoise,p); }
void main(){
  vec2 p=vWorld.xz; float r=length(p),R=uEdge.y,e=r/R,t=uTime; vec3 c;
  vec3 V=normalize(cameraPosition-vWorld);
  float a=atan(p.x,p.y);
  if(uKind==1){
    // Lava: slow convection under a broken crust
    vec2 w=n(p*.021+t*.0035).rg-.5; vec2 q=p*.045+w*.32+vec2(t*.004,-t*.003);
    float k=n(q).b,k2=n(q*2.7+.3-t*.004).b,m=n(p*.013-t*.002).b;
    float hot=smoothstep(.56,.3,k*.72+k2*.28)+smoothstep(.55,.75,m)*.35;
    float line=smoothstep(.06,.0,abs(k-.47)); hot=clamp(hot+line*.5,0.,1.2);
    vec3 crust=uDark*(.35+.9*k2);
    c=mix(crust,uBright*vec3(1.,.55,.4),smoothstep(.12,.6,hot)); c=mix(c,vec3(1.8,1.25,.45),smoothstep(.62,1.15,hot));
    c+=uBright*.16*smoothstep(.72,1.02,e);
  } else if(uKind==2){
    // Sun: boiling granules, bright filaments, dark spots
    vec2 w=n(p*.03+t*.008).rg-.5; float k=n(p*.075+w*.25+t*.006).b,k2=n(p*.17-w*.2-t*.011).b,m=n(p*.017+t*.003).b;
    float g=k*.6+k2*.4; c=mix(uDark,uBright,smoothstep(.28,.62,g)); c=mix(c,vec3(2.,1.7,1.),smoothstep(.55,.78,g*.8+m*.25));
    c*=.55+.65*smoothstep(.25,.5,m); c+=uBright*.35*pow(e,6.);
  } else if(uKind==3){
    // Reactor: a turning vortex of energy
    float s=a*.4775+log(max(e,.03))*1.1-t*.13; vec2 q=vec2(s,log(max(e,.03))*.5+t*.12);
    float k=n(q).b,k2=n(q*vec2(2.,2.)+vec2(t*.06,0.)).b; float f=smoothstep(.5,.78,k*.6+k2*.5);
    c=mix(uDark,uBright*.65,f*(.35+.65*e)); c+=uBright*1.6*smoothstep(.2,.0,e)+uBright*.25*exp(-abs(fract(e*3.-t*.35)-.5)*16.);
  } else if(uKind==4){
    // Meltwater: dark, clear, with drifting light nets and floes
    vec2 w=n(p*.02+t*.004).rg-.5; float k=n(p*.05+w*.4).b,k2=n(p*.057-w*.3+.4-t*.004).b;
    float net=pow(1.-abs(k-k2)*2.4,14.); c=mix(uDark,uBright*.28,smoothstep(.3,.7,n(p*.018).b)*.6);
    c+=uBright*net*.6; float fl=smoothstep(.62,.65,n(p*.034+t*.0016).b); c=mix(c,vec3(.75,.95,.92)*.8,fl*.85);
    c+=uSkyLight*pow(1.-max(V.y,0.),4.)*.6;
  } else if(uKind==5){
    // Black sun: light falls in along spiral arms
    float l=log(max(e,.02)); float s=a*.3183+l*.9-t*.05; vec2 q=vec2(s*1.5,l*.45+t*.05);
    float k=n(q).b,k2=n(q*2.+.2).b; float f=smoothstep(.42,.8,k*.65+k2*.45);
    float disc=smoothstep(.3,.42,e)*smoothstep(1.25,.45,e);
    c=uDark+uBright*f*disc*1.15+uBright*1.7*exp(-pow((e-.34)*22.,2.)); c*=smoothstep(.27,.34,e);
  } else {
    // Star core: white plasma cells
    vec2 w=n(p*.035-t*.01).rg-.5; float k=n(p*.09+w*.35+t*.012).b,k2=n(p*.2-w*.2-t*.016).b; float g=k*.62+k2*.38;
    c=mix(uDark,uBright*.95,smoothstep(.25,.6,g)); c=mix(c,vec3(1.9,1.75,1.85),smoothstep(.5,.72,g+.16*(1.-e))); c+=uDark*.5*pow(e,8.);
  }
  c*=1.-.5*smoothstep(1.02,1.22,e);
  gl_FragColor=vec4(c,1.);
  ${FINISH}
}`;

/** The world below: a glowing sea of cloud or fire that thins out toward the horizon. */
const BELOW = /* glsl */ `
#include <common>
varying vec3 vWorld;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uDark,uBright,uHaze;
void main(){
  vec2 p=vWorld.xz; float r=length(p);
  float d=length(cameraPosition-vWorld);
  vec2 w=texture2D(uNoise,p*.0021+uTime*.0005).rg-.5;
  float k=texture2D(uNoise,p*.0038+w*.22+uTime*.0008).b,k2=texture2D(uNoise,p*.0117-w*.16).b;
  float f=k*.68+k2*.32;
  float open=smoothstep(.56,.34,f),shore=smoothstep(.05,.0,abs(f-.53));
  vec3 c=mix(uDark,uHaze*.8,smoothstep(.45,.75,f)*.8);
  c+=uBright*(open*(.25+.9*k2*k2)+shore*.1);
  float far=1.-smoothstep(150.,430.,d);
  c=mix(uHaze*.55,c,exp(-d*.0045));
  gl_FragColor=vec4(c,far*.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vWorld;
void main(){
  vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; vec4 mvPosition=viewMatrix*w;
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;

export function createDepths(uniforms: ArenaUniforms, noise: T.Texture) {
  const dark = { value: new T.Color() },
    bright = { value: new T.Color() },
    belowDark = { value: new T.Color() },
    belowBright = { value: new T.Color() },
    kind = { value: 1 };
  const disc = new T.CircleGeometry(1, 64).rotateX(-Math.PI / 2);
  const pit = new T.Mesh(
    disc,
    new T.ShaderMaterial({
      name: "arena-pit",
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        ...uniforms,
        uNoise: { value: noise },
        uKind: kind,
        uDark: dark,
        uBright: bright,
      },
      vertexShader: VERTEX,
      fragmentShader: PIT,
      fog: true,
    }),
  );
  pit.position.y = -3.6;
  const below = new T.Mesh(
    disc,
    new T.ShaderMaterial({
      name: "arena-below",
      uniforms: {
        ...uniforms,
        uNoise: { value: noise },
        uDark: belowDark,
        uBright: belowBright,
      },
      vertexShader: VERTEX,
      fragmentShader: BELOW,
      transparent: true,
      depthWrite: false,
    }),
  );
  below.position.y = -46;
  below.scale.setScalar(480);
  below.frustumCulled = false;
  // Behind everything of the arena, in front of the sky.
  below.renderOrder = -1;
  return {
    pit,
    below,
    apply(look: Look, inner: number) {
      pit.visible = inner > 0;
      pit.scale.setScalar(inner * 1.25 || 1);
      kind.value = Math.max(1, PITS.indexOf(look.pit));
      dark.value.setHex(look.pitDark);
      bright.value.setHex(look.pitBright);
      belowDark.value.setHex(look.belowDark);
      belowBright.value.setHex(look.belowBright);
    },
  };
}
