import * as T from "three";
import type { Arena } from "../../sim/types";
import { battleSun } from "../light";
import { SKIES } from "../skies";
import { GROUND } from "../ground";
import type { Look } from "./looks";
import { FALL, FINISH, type ArenaUniforms } from "./shared";

/**
 * The floor. One draw does the material, markings, reflections of the sky, contact shadows,
 * team light pools, explosion light and the collapse warning. Patterns are computed in polar
 * space from metric distances and pixel footprints, so lines stay sharp near and never shimmer far.
 */
const LIBRARY = /* glsl */ `
${GROUND}
struct Surface { vec3 albedo; float rough; float metal; vec3 glow; vec2 tilt; float ao; };
vec2 gP; float gR; float gA; vec2 gEr; vec2 gEt; float gWr; float gWt; vec4 t1; vec4 t2; vec3 gV; float gMotion; Ground gG;
const float TAU=6.2831853;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
/** Coverage of a line of half width hw at distance d, for a pixel w metres wide. */
float ln(float d,float hw,float w){ w=max(w,1e-4); return clamp((hw-d)/w+.5,0.,1.)*min(1.,2.*hw/w); }
float footprint(vec2 axis){ return abs(dot(dFdx(gP),axis))+abs(dot(dFdy(gP),axis)); }
/** Polar plates. x = distance to seam, y = random per plate, zw = direction away from the seam. */
vec4 grid(float outer,float width,float size){
  float k=(outer-gR)/width,i=floor(k),f=k-i,mid=outer-(i+.5)*width;
  float n=max(1.,floor(TAU*mid/size+.5)),s=gA/TAU*n-mod(i,2.)*.5,j=floor(s),g=s-j;
  float dr=min(f,1.-f)*width,dt=min(g,1.-g)*TAU*gR/n;
  vec2 away=dr<dt?gEr*(f<.5?-1.:1.):gEt*(g<.5?1.:-1.);
  return vec4(min(dr,dt),hash(vec2(i,mod(j,n))),away);
}
void paint(inout Surface s,vec3 c,float k,float wear){
  k*=1.-wear*clamp(t1.a*1.3+smoothstep(.45,.62,t2.b)*.5,0.,1.);
  s.albedo=mix(s.albedo,c,k); s.rough=mix(s.rough,.42,k*.7); s.metal*=1.-k;
}
/** Bevelled plates with grooves and worn edges. Returns the random number of the plate. */
float plates(inout Surface s,float outer,float width,float size,float seam,float bevel,float worn){
  vec4 g=grid(outer,width,size); float w=max(gWr,gWt)*.7;
  float b=1.-smoothstep(seam,seam+bevel,g.x),near=clamp(bevel*1.5/w,0.,1.);
  s.tilt-=g.zw*b*.55*near;
  s.tilt+=(vec2(fract(g.y*17.3),fract(g.y*31.7))-.5)*.035;
  s.albedo*=.82+.36*g.y; s.rough+=(fract(g.y*9.1)-.5)*.14;
  s.albedo=mix(s.albedo,uTone*1.7,worn*b*near*smoothstep(.35,.7,t1.a+t2.b*.6));
  float line=ln(g.x,seam,w);
  s.albedo=mix(s.albedo,uGroove,line); s.ao*=1.-.75*line; s.rough=mix(s.rough,.9,line);
  return g.y;
}
float chevrons(float R,float n,float size){
  float x=gA*n/TAU,f=(fract(x)-.5)*TAU*R/n,v=gR-R;
  return ln(abs(f+abs(v)*.8),size*.26,max(gWr,gWt))*(1.-smoothstep(size*.72-gWr,size*.72+gWr,abs(v)));
}
/** Metres to the middle of the nearest mark on the main route, when marks stand about this far apart. */
float laneCell(float pitch){ pitch=gG.length/floor(gG.length/pitch+.5); return (fract(gG.run/pitch)-.5)*pitch; }
/** Arrow heads along the main route. */
float laneArrows(float pitch,float size){
  float f=laneCell(pitch),v=gG.lane;
  return ln(abs(f+abs(v)*.8),size*.26,max(gWr,gWt))*(1.-smoothstep(size*.72-gWr,size*.72+gWr,abs(v)));
}
/** A broken line on both sides of the main route. */
float laneDashes(float side,float hw,float pitch,float fill){
  return ln(abs(abs(gG.lane)-side),hw,gWr)*ln(abs(laneCell(pitch)),fill*.5*pitch,gWt);
}
/** Cross joints of the steel track in the main route. */
void trackPlates(inout Surface s,float hw,float pitch){
  float f=abs(laneCell(pitch)),d=min(pitch*.5-f,hw-abs(gG.lane)),w=max(gWr,gWt)*.7;
  float line=ln(d,.035,w); s.albedo*=.9+.12*hash(vec2(floor(gG.run/pitch),3.));
  s.albedo=mix(s.albedo,uTone*1.7,.5*(1.-smoothstep(.035,.155,d))*smoothstep(.35,.7,t1.a+t2.b*.6));
  s.albedo=mix(s.albedo,uGroove,line); s.ao*=1.-.75*line; s.rough=mix(s.rough,.9,line);
}
float band(float R,float hw){ return ln(abs(gR-R),hw,gWr); }
float dashes(float R,float hw,float n,float fill){
  float x=abs(fract(gA*n/TAU)-.5)*TAU*R/n;
  return band(R,hw)*ln(x,fill*.5*TAU*R/n,gWt);
}
/** Molten line: deep colour at the borders, bright core. */
vec3 molten(float a,vec3 hot){ return uGlow*a*a*.75+hot*pow(a,7.); }
/** A light that runs along the ring in the driving direction. */
float runner(float n,float speed,float tail){
  float f=fract(gA*n/TAU-uTime*speed*gMotion); return pow(f,tail);
}
float star(vec2 p,float R,float points,float inner){
  float a=atan(p.x,-p.y)*points/TAU; a=abs(fract(a+.5)-.5)*2.;
  return length(p)-mix(R,R*inner,a);
}
#ifdef DEEP
/** The accent layer seen through the surface, metres below it. */
vec4 below(float depth,float scale){
  return texture2D(uSurface,(gP-gV.xz/max(gV.y,.18)*depth*.72)*scale);
}
#endif
`;

/** The design of each floor. `s` starts as the bare material. */
const DESIGN: Record<Arena, string> = {
  lava: /* glsl */ `
    // Basalt in three states: rough ash, bare stone, and glass where it cooled fast
    float ash=smoothstep(.5,.66,t2.b+.25*(t1.b-.5)),glass=smoothstep(.74,.68,t1.b)*smoothstep(.25,.0,t1.a)*smoothstep(.4,.52,t2.b);
    s.albedo=mix(uBase,uTone,t1.b)*(.8+.45*t2.b); s.rough=.62-.28*t1.b;
    s.albedo=mix(s.albedo,uTone*1.25,ash*.45*t1.b); s.rough=mix(s.rough,.85,ash*.6);
    s.albedo=mix(s.albedo,uBase*vec3(.42,.38,.6),glass*.8); s.rough=mix(s.rough,.12,glass); s.tilt*=1.-.45*glass;
    float heat=exp(-gG.inner*.13);
    float beat=.8+.2*sin(uTime*1.1+t2.b*14.+gA*3.);
    float far=smoothstep(.6,.72,t2.b)*.45+smoothstep(6.,1.,gG.outer)*.12;
    float lit=clamp(heat*1.25+far*.55+.02,0.,1.1)*beat;
    s.albedo*=1.-.72*t1.a; s.ao*=1.-.5*t1.a;
    s.glow+=molten(t1.a,vec3(.8,.3,.05))*lit*.72;
    // Baked borders beside the hot joints, and amethyst dust in the glass
    s.albedo=mix(s.albedo,vec3(.16,.05,.035),smoothstep(.0,.35,t1.a)*(1.-t1.a)*.6);
    s.glow+=uAccent*glass*pow(t2.a,3.)*.05;
    s.glow+=uGlow*heat*heat*.05;
    // A dark steel track set into the rock
    float in1=ln(abs(gG.lane),1.75,gWr),lip=ln(abs(abs(gG.lane)-1.75),.09,gWr);
    if(in1>0.){ Surface m=s; m.albedo=uTone*.62; m.rough=.34; m.metal=.7; m.glow=vec3(0.); m.tilt=(t2.rg-.5)*.08; m.ao=1.;
      trackPlates(m,1.75,5.2);
      s.albedo=mix(s.albedo,m.albedo,in1); s.rough=mix(s.rough,m.rough,in1); s.metal=m.metal*in1; s.glow*=1.-in1; s.tilt=mix(s.tilt,m.tilt,in1); s.ao=mix(s.ao,m.ao,in1); }
    s.albedo=mix(s.albedo,uGroove,lip);
    float ch=laneArrows(6.,1.25); s.glow+=uPaint*ch*(.16+.5*runner(6.,.22,5.));`,
  ice: /* glsl */ `
    vec4 d1=below(.5,.115),d2=below(1.9,.062);
    float snow=smoothstep(.52,.78,t2.b*.72+smoothstep(6.,0.,gG.outer)*.34);
    float deep=smoothstep(.57,.72,d2.b)*.6+smoothstep(.58,.71,t2.b)*.4;
    s.albedo=mix(uBase*.16,uTone*.62,deep*deep);
    s.albedo+=uSheen*(d2.a*.12*(.4+deep)+d1.a*.24);
    s.glow+=uGlow*(d2.a*.05+d1.a*.03);
    // Rink markings lie under the ice
    vec2 o=gP; gP=gP-gV.xz/max(gV.y,.18)*.12; float rr=length(gP); gR=rr;
    float m=band(9.,.22)+band(24.,.3)+dashes(16.5,.13,24.,.5);
    float a5=(fract(gA*5./TAU)-.5)*TAU*24./5.; float spot=length(vec2(a5,gR-24.));
    float w=max(gWr,gWt);
    m=max(m*(1.-ln(spot,3.6,w)),ln(abs(spot-3.4),.14,w)); m=max(m,ln(star(vec2(a5,gR-24.),1.5,5.,.45),0.,w));
    m=max(m,ln(star(gP,6.,6.,.32),0.,w));
    gP=o; gR=length(gP);
    s.albedo=mix(s.albedo,uGlow*.55+.04,clamp(m,0.,1.)*.62);
    s.albedo=mix(s.albedo,uPaint*.38,clamp(t1.a*.3+snow*.4*(.5+t1.b),0.,1.));
    s.rough=mix(uRough,.8,clamp(snow+t1.a*.7,0.,1.)); s.tilt*=.45+snow;`,
  crumble: /* glsl */ `
    float rust=smoothstep(.69,.76,t2.b);
    s.albedo=mix(uBase,uTone,t1.b*.7)*(.8+.35*t2.b); s.metal=.55;
    float id=plates(s,uPlan.x,uPlan.y,uPlan.z,.045,.13,1.);
    if(id>.7){ // tread plate
      vec2 q=vec2(gP.x+gP.y,gP.x-gP.y)*2.6; vec2 c=fract(q)-.5; float alt=mod(floor(q.x)+floor(q.y),2.);
      vec2 e=alt<1.?c:c.yx; float d=length(e*vec2(1.,3.2)); float k=1.-smoothstep(.2,.34,d); k*=clamp(.25/max(gWr,gWt),0.,1.)*step(d,.5);
      s.albedo*=1.+.55*k; s.tilt+=normalize(e+1e-4)*k*.12; }
    paint(s,uPaint*.42,step(id,.17)*.9,1.1);
    s.albedo=mix(s.albedo,vec3(.15,.058,.024),rust*.5*t1.a+rust*.08); s.metal*=1.-.6*rust; s.rough+=rust*.2;
    float mid=uPlan.x-uPlan.w*uPlan.y-3.;
    float hz=ln(abs(fract((gA*mid+gR)*.42)-.5),.25,(gWr+gWt)*.42);
    paint(s,mix(vec3(.018),uPaint*.62,hz),band(mid,.55),.9);
    paint(s,uPaint*.55,chevrons(mid-4.4,14.,1.3),.95);
    float w=max(gWr,gWt); float sd=star(gP,4.6,5.,.5);
    paint(s,uPaint*.55,max(ln(abs(gR-6.4),.35,gWr),ln(sd,0.,w)),.95);`,
  solar: /* glsl */ `
    s.albedo=mix(uBase,uTone,t1.b*.6+.3*t2.b); s.metal=.75; s.rough=.4-.1*t2.b;
    float span=gG.inner/(gG.inner+gG.outer);
    plates(s,uPlan.x,6.5,7.5,.035,.12,.6);
    // Every third plate or so is a dark blue sun collector
    vec4 cg=grid(uPlan.x,6.5,7.5); float cell=step(.5,fract(cg.y*5.7))*smoothstep(.3,.36,cg.x);
    vec2 cq=vec2(gA*floor(uPlan.x*.62)*2.,gR*1.55); vec2 cf=abs(fract(cq)-.5); float cw=(gWr+gWt)*.9;
    float wire=1.-clamp((.47-max(cf.x,cf.y))/cw+.5,0.,1.); wire*=clamp(.35/cw,0.,1.);
    s.albedo=mix(s.albedo,mix(vec3(.028,.03,.11),uAccent*.42,wire*.55),cell); s.rough=mix(s.rough,.13,cell); s.metal=mix(s.metal,.3,cell); s.tilt*=1.-.8*cell;
    // Gold sun rays
    float n=18.,x=abs(fract(gA*n/TAU)-.5)*TAU*gR/n,hw=mix(2.1,-.15,smoothstep(0.,.95,span));
    float ray=ln(x,max(hw,0.),gWt)*step(.02,hw),lip=ln(abs(x-hw),.06,gWt)*step(.1,hw);
    float n2=36.,x2=abs(fract(gA*n2/TAU+.5)-.5)*TAU*gR/n2; ray=max(ray,ln(x2,.05,gWt)*.8);
    ray=max(ray,max(ln(abs(gG.inner-2.2),.3,gWr),max(ln(abs(gG.outer-4.6),.2,gWr),ln(abs(gG.outer-5.2),.07,gWr))));
    float worn=1.-.6*t1.a;
    s.albedo=mix(s.albedo,uPaint*vec3(.6,.5,.42)*(.7+.4*t1.b),ray*worn*.8); s.rough=mix(s.rough,.24,ray); s.albedo=mix(s.albedo,uGroove,lip*.8);
    s.metal=mix(s.metal,.95,ray);
    s.glow+=uGlow*ray*exp(-gG.inner*.2)*.5;`,
  glacier: /* glsl */ `
    // Pancake ice on glowing meltwater
    vec4 d1=below(1.3,.05);
    float gap=t1.a,snow=smoothstep(.5,.74,t1.b+(t2.b-.45)*.35+smoothstep(4.,0.,gG.outer)*.2);
    s.albedo=mix(uBase*.3,uBase*1.1,clamp(t1.b*.9+(t2.b-.45)*.6,0.,1.))+uGlow*d1.a*.05;
    s.albedo=mix(s.albedo,uTone,snow*.8); s.rough=mix(.13,.7,snow); s.tilt*=.55+.8*snow;
    float heat=exp(-gG.inner*.12),beat=.8+.2*sin(uTime*.8+t2.b*16.);
    s.albedo=mix(s.albedo,uGroove,gap); s.rough=mix(s.rough,.08,gap);
    s.glow+=uGlow*gap*(.13+.75*heat)*beat;
    float ch=laneArrows(8.2,1.2)*(1.-gap); s.albedo=mix(s.albedo,uPaint*.55,ch*.7); s.glow+=uGlow*ch*.1;
    s.albedo=mix(s.albedo,uPaint*.45,laneDashes(3.2,.12,2.9,.55)*(1.-gap)*.7);`,
  meteor: /* glsl */ `
    s.albedo=mix(uBase*.6,uTone*1.15,smoothstep(.2,.8,t1.b))*(.62+.75*t2.b); s.rough=.86-.1*t1.b; s.tilt=(t1.rg-.5)*2.6+(t2.rg-.5)*1.9*clamp(.6/max(gWr,.02),.2,1.);
    s.ao*=.7+.4*smoothstep(.1,.5,t1.b);
    s.glow+=uGlow*t1.a*.35*smoothstep(.5,.65,t2.a+t2.b*.6);
    float w=max(gWr,gWt);
    // Landing field: a steel ring and a painted target
    float pad=ln(abs(gR-12.),.8,gWr); 
    if(pad>0.){ Surface m=s; m.albedo=uTone*.42; m.rough=.45; m.metal=.7; m.tilt=vec2(0.); plates(m,12.8,1.6,3.,.03,.09,1.); 
      s.albedo=mix(s.albedo,m.albedo,pad); s.rough=mix(s.rough,m.rough,pad); s.metal=m.metal*pad; s.tilt=mix(s.tilt,m.tilt,pad); s.ao=mix(s.ao,m.ao,pad); }
    float x=min(abs(gP.x),abs(gP.y));
    float k=max(ln(abs(gR-4.8),.34,gWr),ln(x,.3,w)*step(6.2,gR)*step(gR,9.6)); k=max(k,ln(star(gP,3.4,4.,.36),0.,w));
    paint(s,uPaint*.62,k,.85); paint(s,uPaint*.5,dashes(21.,.16,40.,.5),.9);`,
  reactor: /* glsl */ `
    vec4 d1=below(1.4,.07);
    s.albedo=mix(uBase,uTone,t1.b*.6); s.metal=.35;
    vec4 g=grid(uPlan.x,uPlan.y,uPlan.z); float w=max(gWr,gWt);
    // Windows of glass over the energy flow
    float win=smoothstep(.42,.5,g.x)*step(.66,g.y);
    float id=plates(s,uPlan.x,uPlan.y,uPlan.z,.04,.12,.7);
    float flow=.5+.5*sin(d1.b*16.+d1.a*4.-uTime*.9*gMotion+gR*.35); flow*=flow;
    vec3 deep=uGroundLight*(.05+2.4*flow*d1.b*d1.b)+uGlow*(d1.a*.3+.35*flow*flow*flow);
    s.albedo=mix(s.albedo,uBase*.25,win); s.rough=mix(s.rough,.1,win); s.metal*=1.-win; s.tilt*=1.-.75*win;
    s.glow+=deep*win*(.25+.75*fract(g.y*5.3))*.36;
    s.glow+=uGlow*ln(abs(g.x-.46),.028,w)*step(.66,g.y)*.3;
    float pulse=pow(.5+.5*sin(gR*.7+uTime*2.1*gMotion),6.);
    s.tilt*=.3; s.glow+=uGlow*t1.a*(1.-win)*step(.6,fract(id*3.7))*(.03+.6*pulse);
    paint(s,uPaint*.5,laneArrows(9.2,1.05)*(1.-win*.4),.6);`,
  comet: /* glsl */ `
    s.albedo=mix(uBase,uTone,.35*t2.b+.25*t1.b); s.rough=uRough+.1*t1.a; s.metal=.2; s.tilt*=.5;
    s.albedo+=uPaint*t1.a*.03; s.tilt*=.4;
    // Sweeping two-tone speed graphics
    float sw=fract(gA*7./TAU+gR*.021); float b1=smoothstep(.0,.0+gWt*.2+.003,sw)*(1.-smoothstep(.34,.34+gWt*.2+.003,sw));
    s.albedo=mix(s.albedo,uTone*1.35,b1*.55);
    s.albedo=mix(s.albedo,uGroove,ln(abs(sw-.37)*TAU*gR/7.,.12,gWt)*.7);
    vec4 g=grid(uPlan.x,9.2,14.); s.albedo=mix(s.albedo,uGroove,ln(g.x,.03,max(gWr,gWt))*.8);
    // Lane lights that race ahead of the cars
    for(int i=0;i<4;i++){ float d=gG.outer-6.-float(i)*9.2;
      float l=ln(abs(d),.11,gWr); s.albedo=mix(s.albedo,uPaint*.4,l);
      s.glow+=uRim*l*(.12+1.5*runner(float(6-i),.34+.05*float(i),9.)); }
    float line=abs(gA)*gR; vec2 q=vec2(gA*gR,gR)*.9; float ck=mod(floor(q.x)+floor(q.y),2.);
    if(gR>8.) paint(s,mix(uGroove,uPaint*.42,ck),ln(line,1.11,gWt),.5);
    paint(s,uPaint*.45,ln(abs(gR-4.4),.25,gWr)+ln(star(gP,3.2,5.,.45),0.,max(gWr,gWt)),.3);`,
  eclipse: /* glsl */ `
    s.albedo=mix(uBase,uTone,t1.b*.5+.2*t2.b); s.metal=.3; s.tilt*=.35;
    vec4 g=grid(uPlan.x,uPlan.y,uPlan.z); float w=max(gWr,gWt);
    float id=plates(s,uPlan.x,uPlan.y,uPlan.z,.035,.12,.4);
    // Neon in the seams, with light travelling outward from the black sun
    float wave=pow(.5+.5*sin(gR*.42-uTime*1.5*gMotion+floor(id*6.)),8.);
    s.glow+=uRim*ln(g.x,.03,w)*(.22+1.1*wave);
    s.glow+=uGlow*exp(-g.x*4.)*wave*.07;
    s.glow+=uGlow*t1.a*step(.8,id)*(.04+.4*wave);
    // Crescents mark the lane
    float f=laneCell(10.),v=gG.lane; float c=max(length(vec2(f,v))-1.35,1.25-length(vec2(f+.62,v)));
    paint(s,uPaint*.4,ln(c,0.,w),.2); s.glow+=uRim*ln(c,0.,w)*.16;`,
  core: /* glsl */ `
    s.albedo=mix(uBase,uTone,t1.b*.45+.45*t2.b); s.metal=.2; s.tilt*=.3;
    float heat=exp(-gG.inner*.08); vec4 g=grid(uPlan.x,uPlan.y,uPlan.z); float w=max(gWr,gWt);
    float id=plates(s,uPlan.x,uPlan.y,uPlan.z,.05,.15,.5);
    s.albedo=mix(s.albedo,uPaint*.2,step(.84,id)*.5);
    float beat=.82+.18*sin(uTime*1.7-gR*.5);
    s.glow+=mix(uGlow,vec3(1.,.9,.96),heat)*ln(g.x,.05,w)*(heat*2.6+.12)*beat;
    s.glow+=uGlow*exp(-g.x*5.)*heat*.3*beat;
    // Conduits carry plasma outward
    float n=10.,x=abs(fract(gA*n/TAU)-.5)*TAU*gR/n; float tube=ln(x,.34,gWt),lip=ln(abs(x-.42),.07,gWt);
    s.albedo=mix(s.albedo,uGroove,max(tube,lip)); s.rough=mix(s.rough,.15,tube);
    float p=pow(.5+.5*sin(gR*.55-uTime*3.*gMotion),5.); s.glow+=uGlow*tube*(.07+1.1*p)*(.35+heat);
    paint(s,uPaint*.42,laneArrows(7.4,1.2),.4);
    paint(s,uPaint*.36,ln(abs(gG.outer-4.),.14,gWr)+ln(abs(gG.outer-4.6),.06,gWr),.4);`,
  frost: /* glsl */ `
    // Frost stars grown on clear violet ice, a second layer of them deep inside
    vec4 d1=below(1.2,.055);
    float drift=smoothstep(.0,.05,t2.b-.55+.3*(t1.b-.5)+smoothstep(4.5,0.,gG.outer)*.16);
    s.albedo=mix(uBase*.28,uBase*1.05,clamp((t2.b-.38)*3.,0.,1.))+uGlow*d1.a*.1;
    s.albedo=mix(s.albedo,uTone,clamp(t1.a*.38+drift*.42,0.,1.)); s.rough=mix(.12,.66,clamp(t1.a+drift,0.,1.));
    s.tilt*=.5+drift; s.glow+=uPaint*t1.a*.03;
    float w=max(gWr,gWt);
    // A snowflake six ways across the middle
    float a=abs(fract(gA*6./TAU)-.5)*TAU/6.; vec2 q=vec2(cos(a),sin(a))*gR; float k=0.;
    k=ln(q.y,.26,w)*step(gR,17.); for(int i=0;i<3;i++){ vec2 b=q-vec2(6.5+float(i)*3.6,0.); float L=3.4-float(i)*.8; float t=clamp(dot(b,vec2(.5,.866)),0.,L); k=max(k,ln(length(b-vec2(.5,.866)*t),.2,w)); }
    k=max(k,ln(abs(q.x*.98-3.4),.22,w)*step(q.y,2.1));
    s.albedo=mix(s.albedo,uPaint*.62,k*.6); s.rough=mix(s.rough,.3,k); s.glow+=uGlow*k*.07;`,
  void: /* glsl */ `
    s.albedo=mix(uBase*.7,uTone,t1.b)*(.7+.55*t2.b); s.metal=.25; s.rough=.58-.2*t1.b; s.tilt*=1.2;
    float beat=.65+.35*sin(uTime*1.4+t2.b*18.);
    float deep=smoothstep(.5,.66,t2.b);
    s.albedo*=1.-.7*t1.a;
    // The wound burns only in places. Elsewhere the joints hold a cold light.
    s.glow+=molten(t1.a,vec3(.75,.12,.12))*.36*deep*beat+uAccent*t1.a*t1.a*(1.-deep)*.06; s.ao*=1.-.6*t1.a;
    // Remains of the old circuit
    float torn=smoothstep(.42,.5,t2.b);
    paint(s,uPaint*.34,(band(uPlan.x-uPlan.w*uPlan.y-2.,.3)+dashes(14.,.2,26.,.55))*(1.-torn),1.);
    float w=max(gWr,gWt); paint(s,uPaint*.34,max(ln(abs(gR-6.),.4,gWr),ln(star(gP,5.,3.,.28),0.,w))*(1.-.7*torn),1.);`,
};
/** Metres covered by the fine and the broad sample of the surface tile. */
const SCALE: Record<Arena, [number, number]> = {
  lava: [9, 41],
  ice: [11, 53],
  crumble: [6, 37],
  solar: [6, 43],
  glacier: [17, 53],
  meteor: [14, 59],
  reactor: [7, 43],
  comet: [8, 47],
  eclipse: [7, 41],
  core: [8, 39],
  frost: [13, 59],
  void: [11, 37],
};
const DEEP: Arena[] = ["ice", "glacier", "reactor", "frost"];

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
attribute float aEdge;
varying vec2 vPat;
varying vec3 vWorld;
varying vec3 vUp;
varying vec3 vShard;
${FALL}
void main(){
  // A floor without normals is flat.
  vec3 p=position,n=dot(normal,normal)>.1?normal:vec3(0.,1.,0.);
  vPat=position.xz;
  float gone=fall(p,n);
  vShard=vec3(aEdge,aFix.z,gone); vUp=n;
  vec4 worldPosition=modelMatrix*vec4(p,1.); vWorld=worldPosition.xyz;
  vec3 transformedNormal=normalize((viewMatrix*vec4(n,0.)).xyz);
  vec4 mvPosition=viewMatrix*worldPosition;
  gl_Position=projectionMatrix*mvPosition;
  #include <shadowmap_vertex>
  #include <fog_vertex>
}`;

const FRAGMENT = (arena: Arena) => /* glsl */ `
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#ifdef ENVMAP_TYPE_CUBE_UV
  #include <cube_uv_reflection_fragment>
  uniform sampler2D uEnv;
#endif
varying vec2 vPat;
varying vec3 vWorld;
varying vec3 vUp;
varying vec3 vShard;
uniform float uTime;
uniform sampler2D uSurface;
uniform vec4 uCarPose[8];
uniform vec4 uCarGlow[8];
uniform vec4 uFlashPos[4];
uniform vec3 uFlashColor[4];
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uBase,uTone,uGroove,uPaint,uRim,uGlow,uAccent,uSkyLight,uGroundLight,uSheen,uHaze;
uniform vec2 uScale,uSpill;
uniform float uRough,uReflect,uEnvGain;
${LIBRARY}
void main(){
  gP=vPat; gR=max(length(gP),1e-3); gEr=gP/gR; gEt=vec2(gEr.y,-gEr.x); gA=atan(gP.x,gP.y);
  gWr=footprint(gEr); gWt=footprint(gEt); gMotion=uWarn.w; gG=ground(gP);
  #ifdef BAKE
    // Painted from above for the low tier: a viewer who follows the lane, like most drivers do.
    vec3 V=normalize(vec3(gEt.x*smoothstep(1.,10.,gR),.64,gEt.y*smoothstep(1.,10.,gR)));
  #else
    vec3 V=normalize(cameraPosition-vWorld);
  #endif
  gV=V;
  t1=texture2D(uSurface,gP*uScale.x);
  t2=texture2D(uSurface,vec2(gP.y,-gP.x)*uScale.y+.37);
  Surface s=Surface(uBase,uRough,0.,vec3(0.),(t1.rg-.5)*1.1,1.);
  s.tilt+=(t2.rg-.5)*.25;
  s.tilt*=clamp(.5/max(gWr,.02),.15,1.);
  {${DESIGN[arena]}}

  // The edge speaks the same language in all twelve arenas: dark kerb, bright slanted marks, glow.
  float dOut=gG.outer,dIn=gG.inner,d=gG.edge;
  float kerb=ln(d-.6,.62,gWr);
  float teeth=ln(abs(fract(gG.along/1.9635+(d-.6)*.5)-.5)*1.9635,.52,(gWt+gWr)*.8);
  s.albedo=mix(s.albedo,uGroove,kerb*.85); s.glow*=1.-kerb; s.rough=mix(s.rough,.4,kerb);
  float mark=kerb*teeth*ln(abs(d-.62),.4,gWr);
  s.albedo=mix(s.albedo,uRim*.6,mark); s.glow+=uRim*mark*(.3+.5*uEdge.w);
  s.glow+=uRim*(uSpill.x*exp(-max(dOut,0.)*.62)*(.3+uEdge.w)+uSpill.y*exp(-max(dIn,0.)*.34)*.3)*(.25+s.albedo*2.);

  float danger=0.;
  // Rings that can fall keep a fine joint all round.
  if(uPlan.w>0.){
    s.albedo=mix(s.albedo,uGroove,ln(gG.joint,.06,gWr)*.8);
    if(gG.falls>0.&&vShard.y>.5){
      float p=uWarn.y,q=uWarn.z;
      float jag=(t1.b-.5)*.22;
      float open=ln(vShard.x+jag*.5,.03+.16*p,max(gWr,gWt)*.6);
      float hot=exp(-max(vShard.x+jag,0.)*5.);
      vec3 fire=mix(vec3(1.,.26,.02),vec3(1.,.045,.02),p);
      s.albedo=mix(s.albedo,vec3(.05,.012,.006),.35+.3*p);
      s.glow=s.glow*.3+fire*(open*(.8+1.8*p)+hot*(.1+.3*q)+.03+.1*q);
      // Arrows roll inward: drive this way.
      float f=(fract(gG.along/6.9)-.5)*6.9;
      float v=fract(gG.falls/2.+uTime*.8*gMotion+abs(f)*-.3)-.5;
      s.glow+=vec3(1.,.78,.2)*ln(abs(v)*2.,.26,gWr)*ln(abs(f),1.05,gWt)*(.3+.35*q);
      s.rough=.8;
    }
    if(gG.falls>-90.) s.glow+=vec3(1.,.72,.2)*ln(abs(gG.falls),.16,gWr)*(1.2+uWarn.z);
    if(vShard.z>0.){
      // Freshly torn plates: burning edges on dark stone
      float tear=vShard.x+(t1.b-.5)*.16,hot=exp(-max(tear,0.)*9.)*(1.-vShard.z*.8);
      s.albedo*=.55; s.glow=s.glow*.1+mix(vec3(1.,.14,.02),uGlow,.25)*hot*3.2+vec3(1.,.55,.2)*pow(hot,4.)*2.; danger=vShard.z;
    }
  }

  // Light
  vec3 N=normalize(vUp+vec3(s.tilt.x,0.,s.tilt.y));
  vec3 L=uSun; float ndl=max(dot(N,L),0.),ndv=clamp(dot(N,V),.03,1.);
  s.rough=clamp(s.rough,.06,1.);
  float shade=1.,ao=s.ao; vec3 pool=vec3(0.),streak=vec3(0.);
  #ifndef BAKE
  vec2 toSun=L.xz/max(L.y,.35)*.75;
  for(int i=0;i<8;i++){
    vec4 c=uCarPose[i]; vec2 o=vWorld.xz-c.xy; float q=dot(o,o);
    if(c.w<.01||q>90.) continue;
    float cs=cos(c.z),sn=sin(c.z);
    vec2 l=vec2(o.x*cs+o.y*sn,o.x*sn-o.y*cs),e=max(abs(l)-vec2(.9,1.3),0.);
    ao*=1.-.86*c.w*exp(-dot(e,e)*2.4);
    vec4 g=uCarGlow[i];
    pool+=g.rgb*g.w*c.w*(exp(-q*.17)*1.05+exp(-q*.045)*.16);
      o+=toSun; l=vec2(o.x*cs+o.y*sn,o.x*sn-o.y*cs); e=max(abs(l)-vec2(1.,1.4),0.);
      shade*=1.-.62*c.w*exp(-dot(e,e)*1.6);
      vec2 vd=normalize(cameraPosition.xz-c.xy); o-=toSun; float al=dot(o,vd),ac=dot(o,vec2(-vd.y,vd.x));
      streak+=g.rgb*g.w*c.w*smoothstep(.2,1.8,al)*exp(-max(al,0.)*.34-ac*ac*.55);
  }
  #endif
  #ifdef USE_SHADOWMAP
    shade=min(shade,getShadowMask());
  #endif
  vec3 ambient=mix(uGroundLight*.35,uSkyLight,.5+.5*N.y)*.62;
  vec3 f0=mix(vec3(.05),s.albedo,s.metal);
  float fres=pow(1.-ndv,5.); vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*fres;
  vec3 H=normalize(L+V); float nh=max(dot(N,H),0.);
  float a2=s.rough*s.rough; a2*=a2; float dn=nh*nh*(a2-1.)+1.; float D=a2/(3.14159*dn*dn+1e-5);
  vec3 refl=reflect(-V,N);
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 env=textureCubeUV(uEnv,refl,s.rough).rgb*uEnvGain;
    // The painted sun would wash the floor out, so bright sky is compressed.
    env/=1.+1.3*max(env.r,max(env.g,env.b));
  #else
    vec3 env=mix(uSheen,uSkyLight*.35,smoothstep(0.,.75,refl.y))*.42;
  #endif
  vec3 diffuse=s.albedo*(1.-s.metal*.6);
  vec3 col=diffuse*(ambient*ao+uSunColor*ndl*shade*.33);
  col+=env*F*uReflect*ao+uSunColor*(D/(1.+D*.03))*F*ndl*shade*.08;
  vec3 catchLight=diffuse*1.5+.035;
  col+=pool*catchLight*(.35+.65*ao)+streak*(F*2.2+.02)*(1.-s.rough);
  #ifndef BAKE
  for(int i=0;i<4;i++){
    vec4 f=uFlashPos[i]; vec3 to=f.xyz-vWorld; float k=1.-clamp(dot(to,to)/(f.w*f.w+1e-3),0.,1.);
    col+=uFlashColor[i]*k*k*(diffuse*1.6+.05+F*.4);
  }
  #endif
  col+=s.glow*mix(1.,.35,1.-ao);
  col=mix(col,col*.25+uHaze*.12,danger*.8);
  #ifdef BAKE
    // Stands in for the colour grade of the rich tiers, which lifts the dark tones.
    col=col*1.22+uSkyLight*.006;
  #endif
  gl_FragColor=vec4(col,1.);
  ${FINISH}
  #ifdef BAKE
    // The low floor lets this share of its light breathe.
    vec3 lit=s.glow; gl_FragColor.a=clamp(max(lit.r,max(lit.g,lit.b))*1.6,0.,1.);
  #endif
}`;

/** Sizes the sky reflection lookup the same way three.js does for its own materials. */
function environmentDefines(texture: T.Texture | null) {
  const height = (texture?.image as { height?: number } | undefined)?.height;
  if (!height) return {};
  const maxMip = Math.log2(height) - 2;
  return {
    ENVMAP_TYPE_CUBE_UV: "",
    CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** maxMip, 7 * 16)),
    CUBEUV_TEXEL_HEIGHT: 1 / height,
    CUBEUV_MAX_MIP: `${maxMip}.0`,
  };
}

export function createFloorMaterial(
  arena: Arena,
  look: Look,
  uniforms: ArenaUniforms,
  environment: T.Texture | null,
) {
  const lights = T.UniformsUtils.merge([
    T.UniformsLib.lights,
    T.UniformsLib.fog,
  ]);
  return new T.ShaderMaterial({
    name: `floor-${arena}`,
    defines: {
      ...environmentDefines(environment),
      ...(DEEP.includes(arena) ? { DEEP: "" } : {}),
    },
    uniforms: {
      ...lights,
      ...uniforms,
      ...ownUniforms(arena, look, environment),
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(arena),
    lights: true,
    fog: true,
  });
}
const ownUniforms = (
  arena: Arena,
  look: Look,
  environment: T.Texture | null,
) => ({
  uEnv: { value: environment },
  uEnvGain: { value: 1 },
  uScale: { value: new T.Vector2(1 / SCALE[arena][0], 1 / SCALE[arena][1]) },
  uSpill: { value: new T.Vector2(look.spillOuter, look.spillInner) },
  uRough: { value: look.roughness },
  uReflect: { value: look.reflect },
});

/** The same floor as a flat painting from above, without cars. `span` is half its width in metres. */
export function createFloorPainting(
  arena: Arena,
  look: Look,
  uniforms: ArenaUniforms,
  environment: T.Texture | null,
  span: number,
) {
  const sun = battleSun(SKIES[arena]);
  return new T.ShaderMaterial({
    name: `floor-painting-${arena}`,
    defines: {
      BAKE: "",
      ...environmentDefines(environment),
      ...(DEEP.includes(arena) ? { DEEP: "" } : {}),
    },
    uniforms: {
      ...uniforms,
      ...ownUniforms(arena, look, environment),
      uTime: { value: 2.4 },
      // The garage may have moved the shared sun while this is painted.
      uSun: { value: sun.direction },
      uSunColor: { value: sun.color },
      uWarn: { value: new T.Vector4(0, 0, 0, 1) },
      uEdge: { value: uniforms.uEdge.value.clone() },
      uSpan: { value: span },
    },
    vertexShader: /* glsl */ `
      uniform float uSpan; varying vec2 vPat; varying vec3 vWorld; varying vec3 vUp; varying vec3 vShard;
      void main(){
        vPat=position.xy*uSpan; vWorld=vec3(vPat.x,0.,vPat.y); vUp=vec3(0.,1.,0.); vShard=vec3(9.,0.,0.);
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader: FRAGMENT(arena),
    blending: T.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
}
