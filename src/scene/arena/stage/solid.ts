import * as T from "three";
import { FINISH } from "../shared";
import { FALL, type StageUniforms } from "./shared";

/**
 * One program for everything solid that is not the floor: edges, ledges, barriers,
 * buildings, scenery and floating rocks. See Kit for the vertex attributes.
 */
const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aTint;
attribute vec4 aSurf;
attribute vec2 aUv;
uniform vec4 uCarPose[8];
uniform vec4 uCarGlow[8];
varying vec3 vWorld;
varying vec3 vN;
varying vec4 vTint;
varying vec4 vSurf;
varying vec2 vUv2;
varying vec3 vHeat;
varying float vGone;
#ifdef LOW
uniform vec3 uSun,uSunColor,uSkyLight,uGroundLight,uGlow,uRim,uHaze;
uniform vec4 uFlashPos[4];
uniform vec3 uFlashColor[4];
varying vec4 vLit; varying vec4 vFire;
#endif
${FALL}
void main(){
  vec3 p=position,n=normal;
  vHeat=vec3(0.); vGone=0.;
  if(aFix.z<-2.5){
    // Floating rock: centre in aFix.xyw, bobbing and turning about it
    vec3 c=vec3(aFix.x,aFix.y,aFix.w); float s=fract(c.x*.137+c.z*.071),t=uTime*uWarn.w;
    vec3 k=normalize(vec3(s-.5,.8,fract(s*7.)-.5)); float a=t*(.05+.14*s)*(s>.5?1.:-1.);
    p=c+spin(p-c,k,a); n=spin(n,k,a); p.y+=sin(t*(.3+.4*s)+s*30.)*.7;
  } else vGone=fall(p,n);
  #ifdef BUMPERS
    for(int i=0;i<8;i++){ vec2 o=p.xz-uCarPose[i].xy; float q=dot(o,o); if(q<60.) vHeat+=uCarGlow[i].rgb*uCarPose[i].w*exp(-q*.16)*.7; }
  #endif
  vTint=vec4(aTint.rgb*aTint.rgb,aTint.a); vSurf=aSurf; vUv2=aUv; vWorld=p; vN=n;
  #ifdef LOW
    // All light per vertex. The surfaces are faceted anyway.
    vec3 to=cameraPosition-p; float dist=length(to); vec3 V=to/dist,N=normalize(n+vec3(0.,1e-4,0.)),L=uSun,base=vTint.rgb;
    float raw=dot(N,L),wrap=clamp((raw+.25)/1.25,0.,1.),ndv=clamp(dot(N,V),0.,1.),up=.5+.5*N.y;
    vec3 col=base*(mix(uGroundLight*.95,uSkyLight,up)*(.42+.5*up+.3*(1.-up))+uSunColor*wrap*wrap*.46);
    float edge=1.-ndv; col+=uSkyLight*edge*edge*edge*(.18+.5*aSurf.z);
    float back=clamp(dot(N,normalize(vec3(-L.x,.25,-L.z))),0.,1.);
    #ifdef BUMPERS
      back*=.45;
    #endif
    col+=(uRim*.5+uSkyLight*.3)*back*back*(base*1.6+.035);
    float shine=max(dot(N,normalize(L+V)),0.); shine*=shine; shine*=shine; shine*=shine; col+=uSunColor*shine*shine*aSurf.z*.2;
    float through=clamp(dot(-V,L)*.5+.5,0.,1.); through*=through;
    vec3 inner=base*(uSkyLight*(.12+.8*through)+uGlow*.09)*(.45+.9*smoothstep(.1,.9,wrap));
    col=mix(col,col*.55+inner+uGlow*edge*edge*.7,aSurf.w);
    float pulse=aSurf.y>.004?.55+pow(.5+.5*sin(aSurf.y*6.2832-uTime*2.2*uWarn.w),3.):1.;
    col=mix(col,base*(1.1+.8*ndv)*pulse,aTint.a);
    col+=vHeat*(.25+base)*1.3;
    for(int i=0;i<4;i++){ vec3 o=uFlashPos[i].xyz-p; float k=1.-clamp(dot(o,o)/(uFlashPos[i].w*uFlashPos[i].w*2.+1e-3),0.,1.); col+=uFlashColor[i]*k*k*(base+.05); }
    float air=1.-exp(-max(dist-34.,0.)*.0075); air=max(air,smoothstep(-4.,-30.,p.y)*.9)*(1.-.5*aTint.a);
    float patchy=smoothstep(.2,1.3,sin(aUv.x*.31+aUv.y*.17)+sin(aUv.y*.29-aUv.x*.13)+.5);
    vec3 fire=uGlow*aSurf.x*patchy*1.3*(.7+.3*sin(uTime*1.2+aUv.x*.9+aUv.y*.5))*(1.-air);
    col=mix(col,uHaze*(.45+.6*through),air);
    if(vGone>0.) col=mix(col,col*.3,vGone)+uGlow*(1.-vGone)*.08;
    vLit=vec4(col,aSurf.x*(1.-air)*.5); vFire=vec4(fire,mix(1.,.3,air)*(1.-.4*aTint.a));
    vUv2=aUv*.13+vec2(0.,step(.004,aSurf.y)*uTime*.06*uWarn.w);
  #endif
  vec4 mvPosition=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;

/** Drops pixels that stand between the camera and the followed car, and pixels at the lens. */
const HIDE = /* glsl */ `
uniform vec4 uView;
void clearView(vec3 at,float near){
  vec3 ab=uView.xyz-cameraPosition,ap=at-cameraPosition; float t=dot(ap,ab)/max(dot(ab,ab),1e-3),keep=1.;
  if(uView.w>0.&&t<.97) keep=smoothstep(1.3,3.2,length(ap-ab*max(t,0.))/mix(1.1,.55,clamp(t,0.,1.)))*.88+.12;
  float k=length(ap)/near; keep=min(keep,k*k*1.6-.6);
  if(keep<fract(52.98292*fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00584))))) discard;
}`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vWorld;
varying vec3 vN;
varying vec4 vTint;
varying vec4 vSurf;
varying vec2 vUv2;
varying vec3 vHeat;
varying float vGone;
uniform float uTime;
uniform sampler2D uSurface;
uniform vec3 uSun,uSunColor,uSkyLight,uGroundLight,uGlow,uRim,uHaze;
uniform vec4 uWarn;
uniform vec4 uFlashPos[4];
uniform vec3 uFlashColor[4];
uniform float uNear;
${HIDE}
void main(){
  vec3 to=cameraPosition-vWorld; float dist=length(to);
  #ifdef HIDES
    clearView(vWorld,uNear);
  #endif
  vec3 V=to/dist,N=normalize(vN),L=uSun;
  vec4 t=texture2D(uSurface,vUv2*.13+vec2(0.,step(.004,vSurf.y)*uTime*.06*uWarn.w));
  float grain=.64+.5*t.b;
  vec3 base=vTint.rgb*grain;
  float raw=dot(N,L),wrap=clamp((raw+.25)/1.25,0.,1.),ndv=clamp(dot(N,V),0.,1.);
  float up=.5+.5*N.y;
  float clear=vSurf.w,gloss=vSurf.z;
  vec3 light=mix(uGroundLight*.95,uSkyLight,up)*(.42+.5*up+.3*(1.-up))+uSunColor*wrap*wrap*.46;
  vec3 col=base*light;
  float rim=pow(1.-ndv,3.);
  col+=uSkyLight*rim*(.18+.5*gloss);
  // Counter light in the colour of the place, from the side away from the sun
  float back=clamp(dot(N,normalize(vec3(-L.x,.25,-L.z))),0.,1.);
  #ifdef BUMPERS
    back*=.45;
  #endif
  col+=(uRim*.5+uSkyLight*.3)*back*back*(base*1.6+.035);
  vec3 H=normalize(L+V); col+=uSunColor*pow(max(dot(N,H),0.),mix(12.,90.,gloss))*gloss*.3;
  // Crystal: light gathers inside and at the far edges
  float through=pow(clamp(dot(-V,L)*.5+.5,0.,1.),2.);
  vec3 inner=vTint.rgb*(uSkyLight*(.12+.8*through)+uGlow*(.05+.3*t.a))*(.45+.9*smoothstep(.1,.9,wrap));
  col=mix(col,col*.55+inner+uGlow*pow(1.-ndv,2.4)*.85,clear);
  float pulse=vSurf.y>.004?.55+1.*pow(.5+.5*sin(vSurf.y*6.2832-uTime*2.2*uWarn.w),3.):1.;
  float ember=.7+.3*sin(uTime*1.2+vUv2.x*.9+vUv2.y*.5);
  float patchy=smoothstep(.2,1.3,sin(vUv2.x*.31+vUv2.y*.17)+sin(vUv2.y*.29-vUv2.x*.13)+.5);
  col*=1.-.5*t.a*vSurf.x;
  col+=(uGlow*t.a*t.a+vec3(1.,.5,.3)*uGlow*pow(t.a,7.)*1.5)*vSurf.x*patchy*1.3*ember;
  col=mix(col,vTint.rgb*(1.1+.8*ndv)*(.62+.75*t.b)*pulse,vTint.a);
  col+=vHeat*(.25+vTint.rgb)*1.3;
  for(int i=0;i<4;i++){
    vec3 o=uFlashPos[i].xyz-vWorld; if(uFlashPos[i].w<.01) continue; float k=1.-clamp(dot(o,o)/(uFlashPos[i].w*uFlashPos[i].w*2.+1e-3),0.,1.);
    col+=uFlashColor[i]*k*k*(vTint.rgb+.05);
  }
  // Air: distance and depth both sink into the colour of the place
  float air=1.-exp(-max(dist-34.,0.)*.0075); air=max(air,smoothstep(-4.,-30.,vWorld.y)*.9);
  col=mix(col,uHaze*(.45+.6*through),air*(1.-.5*vTint.a));
  if(vGone>0.) col=mix(col,col*.3,vGone)+uGlow*(1.-vGone)*.16*(t.a+.25);
  gl_FragColor=vec4(col,1.);
  ${FINISH}
}`;

/** For the lower tiers: one texture read for the grain and the burning cracks. */
const LOW_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uSurface;
varying vec2 vUv2; varying vec4 vLit; varying vec4 vFire;
#ifdef NEAR
varying vec3 vWorld;
${HIDE}
#endif
void main(){
  #ifdef NEAR
    clearView(vWorld,11.);
  #endif
  vec4 t=texture2D(uSurface,vUv2); float a=t.a;
  vec3 col=vLit.rgb*mix(1.,.64+.5*t.b,vFire.a)*(1.-vLit.a*a);
  float a2=a*a; col+=vFire.rgb*(a2+vec3(1.4,.7,.42)*a2*a2*a2);
  gl_FragColor=vec4(col,1.);
  ${FINISH}
}`;

export function createLowSolidMaterial(
  uniforms: StageUniforms,
  /** near = scenery that dissolves close to the camera. Only then the shader may drop pixels. */
  kind: "body" | "scenery" | "near",
) {
  return new T.ShaderMaterial({
    name: `arena-low-${kind}`,
    defines: {
      LOW: "",
      ...(kind === "body" ? { BUMPERS: "" } : {}),
      ...(kind === "near" ? { NEAR: "" } : {}),
    },
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...uniforms },
    vertexShader: VERTEX,
    fragmentShader: LOW_FRAGMENT,
    fog: true,
  });
}

export function createSolidMaterial(
  uniforms: StageUniforms,
  /** near = drops pixels in front of the followed car, and this close to the lens. Costs hidden surface removal. */
  o: { near?: number; bumpers: boolean },
) {
  return new T.ShaderMaterial({
    name: o.bumpers ? "arena-body" : "arena-solid",
    defines: { ...(o.bumpers ? { BUMPERS: "" } : {}), ...(o.near ? { HIDES: "" } : {}) },
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ...uniforms,
      uNear: { value: o.near ?? 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: true,
  });
}
