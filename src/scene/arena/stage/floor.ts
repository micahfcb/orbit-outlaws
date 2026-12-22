import * as T from "three";
import type { Arena } from "../../../sim/types";
import { battleSun } from "../../light";
import { SKIES } from "../../skies";
import type { Look } from "../looks";
import { FINISH } from "../shared";
import { FALL, type StageUniforms } from "./shared";

/**
 * The floor of a stage. One draw does the material, markings, reflections of the sky, contact
 * shadows, team light, explosion light, shade of buildings and the collapse warning.
 *
 * Each corner of the mesh knows its place in the stage (see land.ts):
 *   aLand = metres to the edge, metres across the lane, metres along it, metres to a wall
 *   aMore = sun shadow, bend of the ground (ridge > 0), metres to the shard's border, metres past
 *           the line where the floor breaks. Floor that never falls: 1 = its slopes are ramps
 * Lines are drawn from these and from pixel footprints: sharp when near, calm when far.
 */
const LIBRARY = /* glsl */ `
struct Surface { vec3 albedo; float rough; float metal; vec3 glow; vec2 tilt; float ao; };
const float TAU=6.2831853;
vec2 gP; vec2 gW; float gPix; vec3 gV; float gMotion; vec4 t1; vec4 t2;
float gDim,gHill,gGully; float gEdge,gLane,gRun,gWall,gH,gSteep,gWe,gWl,gWn,gWh; vec2 gSlope; vec3 gSign;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
/** Coverage of a line of half width hw at distance d, for a pixel w metres wide. */
float ln(float d,float hw,float w){ w=max(w,1e-4); return clamp((hw-d)/w+.5,0.,1.)*min(1.,2.*hw/w)*gDim; }
/** 1 where d is above zero, with a border one pixel wide. */
float ov(float d,float w){ return clamp(d/max(w,1e-4)+.5,0.,1.); }
void paint(inout Surface s,vec3 c,float k,float wear){
  k*=1.-wear*clamp(t1.a*1.3+smoothstep(.45,.62,t2.b)*.5,0.,1.);
  s.albedo=mix(s.albedo,c,k); s.rough=mix(s.rough,.42,k*.7); s.metal*=1.-k;
}
/** x = distance to the seam, y = random per tile, zw = direction away from the seam. */
vec4 bricks(vec2 size,float turn){
  float c=cos(turn),n=sin(turn); vec2 q=vec2(gP.x*c+gP.y*n,gP.y*c-gP.x*n)/size;
  float row=floor(q.y); q.x+=.5*mod(row,2.)+.31*hash(vec2(row,7.)); vec2 i=floor(q),f=q-i,d=min(f,1.-f)*size;
  vec2 a=d.x<d.y?vec2(f.x<.5?1.:-1.,0.):vec2(0.,f.y<.5?1.:-1.);
  return vec4(min(d.x,d.y),hash(i+3.),a.x*c-a.y*n,a.x*n+a.y*c);
}
vec4 hexes(float size){
  vec2 r=vec2(1.,1.7320508),h=r*.5,q=gP/size; vec2 a=mod(q,r)-h,b=mod(q-h,r)-h,g=dot(a,a)<dot(b,b)?a:b,i=q-g;
  vec2 m=abs(g); float x=m.x,y=dot(m,vec2(.5,.8660254));
  vec2 away=x>y?vec2(-sign(g.x),0.):-sign(g)*vec2(.5,.8660254);
  return vec4((.5-max(x,y))*size,hash(floor(i*vec2(2.,1.1547)+.5)),away);
}
/** Bevelled plates with grooves and worn edges. Returns the random number of the plate. */
float plates(inout Surface s,vec4 g,float seam,float bevel,float worn){
  float w=gPix,b=1.-smoothstep(seam,seam+bevel,g.x),near=clamp(bevel*1.5/w,0.,1.);
  s.tilt-=g.zw*b*.55*near;
  s.tilt+=(vec2(fract(g.y*17.3),fract(g.y*31.7))-.5)*.035;
  s.albedo*=.82+.36*g.y; s.rough+=(fract(g.y*9.1)-.5)*.14;
  s.albedo=mix(s.albedo,uTone*1.7,worn*b*near*smoothstep(.35,.7,t1.a+t2.b*.6));
  float line=ln(g.x,seam,w);
  s.albedo=mix(s.albedo,uGroove,line); s.ao*=1.-.75*line; s.rough=mix(s.rough,.9,line);
  return g.y;
}
/** Metres to the middle of the nearest mark. Closed lanes are a multiple of 36 long. */
float laneCell(float pitch){ return (fract(gRun/pitch)-.5)*pitch; }
float laneArrows(float pitch,float size){
  float f=laneCell(pitch),v=abs(gLane);
  return ln(abs(f+v*.8),size*.26,max(gWl,gWn))*(1.-smoothstep(size*.72-gWl,size*.72+gWl,v));
}
float laneDashes(float side,float hw,float pitch,float fill){
  return ln(abs(abs(gLane)-side),hw,gWl)*ln(abs(laneCell(pitch)),fill*.5*pitch,gWn);
}
float rail(float side,float hw){ return ln(abs(abs(gLane)-side),hw,gWl); }
/** A light that runs along the lane in the driving direction. */
float runner(float pitch,float speed,float tail){ return pow(fract(gRun/pitch-uTime*speed*gMotion),tail); }
/** A line along the edge, d metres from it. */
float trim(float d,float hw){ return ln(abs(gEdge-d),hw,gWe); }
/** Lines of equal height. On hills they are rings that bend over the ground, on ramps they are rungs. */
float rungs(float step,float hw){
  return ln(abs(fract(gH/step+.5)-.5)*step,hw*max(gSteep,.05),gWh)*smoothstep(.035,.075,gSteep);
}
/** Hills in broad steps, like a layered model: each step runs from dark at its foot to light at its lip. */
void terraces(inout Surface s,float step,vec3 lip,float k){
  float on=smoothstep(.03,.07,gSteep)*k; if(on<=0.) return;
  float f=fract(gH/step+.02),w=gWh/step;
  // The jump from one step to the next is a pixel wide, never a stair.
  float j=clamp((1.-f)/max(w,1e-4),0.,1.),rise=mix(mix(.4,mix(.4,1.85,f*sqrt(f)),j),1.02,clamp(w*2.-.3,0.,1.));
  float line=ln(abs(f-.92)*step,.06*step,gWh);
  s.albedo=mix(s.albedo,s.albedo*rise,on); float foot=max(exp(-f*8.),1.-j)*on*clamp(1.4-w*2.,0.,1.); s.albedo=mix(s.albedo*(1.-.75*foot),lip,line*on*.85); s.ao*=1.-.6*foot; s.glow*=1.-.6*foot;
}
/** The flank of a hill: gullies run down it, dark and light by turns. No line follows its height. */
void flank(inout Surface s,vec3 low,vec3 high,float k){
  float a=gHill*k; if(a<=0.) return;
  s.albedo=mix(s.albedo,mix(low,high,gGully)*(.75+.5*t1.b),a); s.ao*=1.-.35*a*(1.-gGully);
}
/** Something that flows down the gullies, 0..1. */
float stream(float from,float speed){ return gHill*smoothstep(from,from+.16,gGully)*(.62+.38*sin(gH*4.+t2.b*9.+uTime*speed*gMotion)); }
/** A field of impact craters, at most one per cell. xy = tilt of the ground, z = brightness. */
vec3 craters(float cell,float seed){
  vec2 i=floor(gP/cell); float h=hash(i+seed),h2=fract(h*17.3),k=.15+.17*h2;
  vec2 o=gP-(i+.5+(vec2(h2,fract(h*41.7))-.5)*(.9-2.7*k))*cell; float d=length(o)/(k*cell); if(h<.34||d>1.35) return vec3(0.,0.,1.);
  float wall=smoothstep(.35,.95,d)*(1.-smoothstep(.95,1.02,d)),fall=smoothstep(.98,1.04,d)*(1.-smoothstep(1.04,1.35,d));
  return vec3(normalize(o+1e-4)*(fall*.5-wall*.85),mix(.5,1.,smoothstep(.2,1.,d))+.75*fall);
}
/** Molten line: deep colour at the borders, bright core. */
vec3 molten(float a,vec3 hot){ return uGlow*a*a*.75+hot*pow(a,7.); }
float star(vec2 p,float R,float points,float inner){
  float a=atan(p.x,-p.y)*points/TAU; a=abs(fract(a+.5)-.5)*2.;
  return length(p)-mix(R,R*inner,a);
}
/** The accent layer seen through the surface, metres below it. */
vec4 below(float depth,float scale){
  return texture2D(uSurface,(gP-gV.xz/max(gV.y,.18)*depth*.72)*scale);
}
`;

/** The design of each floor. `s` starts as the bare material. gSign = place in a sign, and its radius. */
const DESIGN: Record<Arena, string> = {
  lava: /* glsl */ `
    // Basalt in three states: rough ash, bare stone, and glass where it cooled fast
    float ash=smoothstep(.5,.66,t2.b+.25*(t1.b-.5)),glass=smoothstep(.74,.68,t1.b)*smoothstep(.25,.0,t1.a)*smoothstep(.4,.52,t2.b);
    s.albedo=mix(uBase,uTone,t1.b)*(.8+.45*t2.b); s.rough=.62-.28*t1.b;
    s.albedo=mix(s.albedo,uTone*1.25,ash*.45*t1.b); s.rough=mix(s.rough,.85,ash*.6);
    s.albedo=mix(s.albedo,uBase*vec3(.42,.38,.6),glass*.8); s.rough=mix(s.rough,.12,glass); s.tilt*=1.-.45*glass;
    // The hill stands out of the heat: pale and cool on top, burning cracks low and at the edge
    float up=smoothstep(.4,2.8,gH); s.albedo=mix(s.albedo,uTone*(1.1+.5*t1.b),up*.5);
    s.albedo*=1.+.55*up;
    float heat=exp(-gEdge*.17)*(1.-up*.6),beat=.8+.2*sin(uTime*1.1+t2.b*14.+gRun*.2);
    float far=smoothstep(.6,.72,t2.b)*.5;
    float lit=clamp(heat*1.15+far*.55+.02,0.,1.1)*beat;
    s.albedo*=1.-.72*t1.a; s.ao*=1.-.5*t1.a; s.glow+=molten(t1.a,vec3(.8,.3,.05))*lit*.72;
    s.albedo=mix(s.albedo,vec3(.16,.05,.035),smoothstep(.0,.35,t1.a)*(1.-t1.a)*.6);
    s.glow+=uAccent*glass*pow(t2.a,3.)*.05+uGlow*heat*heat*.05;
    // Its flanks are cinders. Lava runs down the gullies
    flank(s,uGroove*2.,uTone*1.5,.8); float top=smoothstep(4.1,4.8,gH),run=max(stream(.6,1.6),0.); s.glow+=molten(clamp(t1.a*1.4,0.,1.),vec3(1.,.42,.08))*top*1.6*beat; s.albedo*=1.-.5*top; s.albedo*=1.-.8*run; s.rough=mix(s.rough,.5,run); s.glow+=molten(clamp(run*1.25,0.,1.),vec3(1.,.42,.08))*1.15;
    // A dark steel track set into the rock
    float in1=ln(abs(gLane),1.75,gWl),lip=rail(1.75,.09);
    if(in1>0.){ float f=abs(laneCell(4.5)),d=min(2.25-f,1.75-abs(gLane)),j=ln(d,.035,gPix);
      vec3 m=uTone*.62*(.9+.12*hash(vec2(floor(gRun/4.5),3.))); m=mix(m,uTone*1.5,.5*(1.-smoothstep(.035,.155,d))); m=mix(m,uGroove,j);
      s.albedo=mix(s.albedo,m,in1); s.rough=mix(s.rough,.34,in1); s.metal=.7*in1; s.glow*=1.-in1*.9; s.tilt=mix(s.tilt,(t2.rg-.5)*.08,in1); s.ao=mix(s.ao,1.-.6*j,in1); }
    s.albedo=mix(s.albedo,uGroove,lip); s.glow+=uGlow*rail(1.95,.05)*.35;
    float ch=laneArrows(6.,1.25); s.glow+=uPaint*ch*(.16+.5*runner(36.,.35,4.));
    if(gSign.z>0.){ float q=length(gSign.xy)/gSign.z,w=gPix/gSign.z; float k=max(ln(abs(q-.94),.03,w),ln(star(gSign.xy/gSign.z,.7,5.,.45),0.,w)); paint(s,uPaint*.5,k*.8,.8); s.glow+=uGlow*k*.12; }`,
  ice: /* glsl */ `
    vec4 d1=below(.5,.115),d2=below(1.9,.062);
    // Snow lies on the mounds, clear dark ice shows between them
    float up=smoothstep(.15,1.5,gH),snow=smoothstep(.5,.72,t2.b*.62+up*.5+.1*(t1.b-.5));
    float cap=smoothstep(.35,1.3,gH+gGully*.7-.3)*(1.-.7*gHill*smoothstep(.42,.22,gGully)); snow=max(snow*(1.-gHill),cap);
    float deep=smoothstep(.57,.72,d2.b)*.6+smoothstep(.58,.71,t2.b)*.4;
    s.albedo=mix(uBase*.16,uTone*.62,deep*deep);
    s.albedo+=uSheen*(d2.a*.12*(.4+deep)+d1.a*.24); s.glow+=uGlow*(d2.a*.05+d1.a*.03);
    // Rink markings lie under the ice
    float w=gPix,m=trim(3.2,.16),blue=max(rail(2.6,.1),laneDashes(0.,.13,4.5,.5));
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z; blue*=ov(q-R,w); m=max(m,max(ln(abs(q-R*.93),.16,w),ln(star(gSign.xy,R*.62,6.,.36),0.,w))); }
    s.albedo=mix(s.albedo,uGlow*.55+.04,clamp(m,0.,1.)*.62); s.albedo=mix(s.albedo,uAccent*.5,blue*.6);
    s.albedo=mix(s.albedo,uPaint*(.34+.2*up),clamp(t1.a*.3+snow*(.45+.5*t1.b),0.,1.));
    s.albedo=mix(s.albedo,mix(uBase*1.3,uTone*1.5,gGully),gHill*(1.-cap)*.6);
    s.albedo=mix(s.albedo,vec3(.62,.8,.92)*(.8+.3*t1.b),cap*.75);
    s.rough=mix(uRough,.82,clamp(snow+t1.a*.7,0.,1.)); s.tilt*=.45+snow;`,
  crumble: /* glsl */ `
    float rust=smoothstep(.69,.76,t2.b),deck=smoothstep(2.4,2.9,gH);
    s.albedo=mix(uBase*1.25,uTone*1.3,t1.b*.7+.35*deck)*(.85+.35*t2.b+.4*deck); s.metal=.5;
    float id=plates(s,bricks(vec2(6.4,3.2),0.),.045,.13,1.),flat1=1.-smoothstep(.03,.07,gSteep);
    if(id>.72&&gPix<.25){ // tread plate
      vec2 q=vec2(gP.x+gP.y,gP.x-gP.y)*2.6; vec2 c=fract(q)-.5; float alt=mod(floor(q.x)+floor(q.y),2.);
      vec2 e=alt<1.?c:c.yx; float d=length(e*vec2(1.,3.2)); float k=1.-smoothstep(.2,.34,d); k*=clamp(.25/gPix,0.,1.)*step(d,.5);
      s.albedo*=1.+.55*k; s.tilt+=normalize(e+1e-4)*k*.12; }
    paint(s,uPaint*.42,step(id,.12)*.9*flat1,1.1);
    s.albedo=mix(s.albedo,vec3(.15,.058,.024),rust*.5*t1.a+rust*.08); s.metal*=1.-.6*rust; s.rough+=rust*.2;
    // Ramps: broad yellow and black rungs
    float rr=smoothstep(.05,.09,gSteep)*smoothstep(.12,.3,gH),band=ln(abs(fract(gH*1.35)-.5)*.74,.62*max(gSteep,.05),gWh);
    s.albedo=mix(s.albedo,mix(vec3(.02),uPaint*.6,band),rr*.85); s.metal*=1.-rr*.7;
    float hz=ln(abs(fract((gP.x+gP.y)*.5)-.5),.25,gPix*.7);
    paint(s,mix(vec3(.018),uPaint*.62,hz),trim(2.3,.42),.9);
    paint(s,vec3(.62),laneDashes(0.,.17,6.,.5)*flat1,.9); paint(s,uPaint*.55,laneArrows(18.,1.7)*flat1,.8);
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z; paint(s,uPaint*.55,max(ln(abs(q-R*.92),.3,gPix),ln(star(gSign.xy,R*.62,5.,.5),0.,gPix)),.95); }`,
  solar: /* glsl */ `
    s.albedo=mix(uBase,uTone,t1.b*.6+.3*t2.b); s.metal=.75; s.rough=.4-.1*t2.b;
    // Broad sunbeams of light and dark metal leave the middle of the stage
    float sun=abs(fract(atan(gP.x,gP.y)*14./TAU)-.5)-.25,far1=length(gP); s.albedo*=mix(.74,1.3,ov(sun*far1*TAU/14.,gPix));
    float turn=.42; vec4 g=bricks(vec2(7.,5.6),turn);
    // Marquetry: every plate has its own metal and an inlaid frame, some carry engraved scales
    float kind=fract(g.y*9.1); s.albedo*=mix(vec3(.62,.42,.62),vec3(1.35,1.12,.8),kind);
    plates(s,g,.035,.12,.6);
    float flat1=1.-smoothstep(.03,.07,gSteep),frame=max(ln(abs(g.x-.42),.05,gPix),.6*ln(abs(g.x-.6),.022,gPix));
    vec2 sc=gP*.95; sc.x+=.5*mod(floor(sc.y),2.); vec2 sf=fract(sc)-vec2(.5,0.); float scale=ln(abs(length(sf)-.5)/.95,.03,gPix)*step(.55,kind)*step(.62,g.x);
    s.albedo*=1.-.5*scale*flat1; s.albedo=mix(s.albedo,uPaint*.42,frame*.55*flat1); s.rough=mix(s.rough,.26,frame);
    // Dark blue sun collectors between the gold
    float cell=step(.5,fract(g.y*5.7))*smoothstep(.34,.4,g.x)*(1.-smoothstep(.05,.09,gSteep));
    vec2 cq=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*gP*1.45,cf=abs(fract(cq)-.5); float cw=gPix*1.6;
    float wire=(1.-clamp((.47-max(cf.x,cf.y))/cw+.5,0.,1.))*clamp(.35/cw,0.,1.);
    s.albedo=mix(s.albedo,mix(vec3(.028,.03,.11),uAccent*.42,wire*.55),cell); s.rough=mix(s.rough,.13,cell); s.metal=mix(s.metal,.3,cell); s.tilt*=1.-.8*cell;
    // Gold inlay: border, lane and rays round the signs. Rings of gold on every sun hill
    float ray=max(max(trim(2.4,.3),trim(3.1,.08)),max(rail(1.5,.16),laneArrows(9.,1.3)));
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z,a=atan(gSign.x,gSign.y); float x=abs(fract(a*16./TAU)-.5)*TAU*q/16.;
      ray=max(ray*ov(q-R,gPix),max(ln(abs(q-R*.95),.22,gPix),ln(x,mix(.75,0.,smoothstep(R*.35,R*.88,q)),gPix)*ov(q-R*.35,gPix)*ov(R*.88-q,gPix))); ray=max(ray,ln(abs(q-R*.26),.2,gPix)); }
    // Sun hills: beaten metal with bright rays that run down from the top
    s.albedo*=mix(1.,mix(.5,1.6,gGully),gHill); float hill=gHill*smoothstep(.74,.8,gGully); ray=max(ray,hill*.8);
    s.albedo=mix(s.albedo,uPaint*vec3(.6,.5,.42)*(.7+.4*t1.b),ray*(1.-.6*t1.a)*.85); s.rough=mix(s.rough,.24,ray); s.metal=mix(s.metal,.9,ray);
    s.glow+=uGlow*ray*(.05+.35*exp(-gEdge*.4)+.12*hill);`,
  glacier: /* glsl */ `
    // Pancake ice on glowing meltwater. Each terrace is paler than the one below
    vec4 d1=below(1.3,.05); float tier=clamp(gH*.125,0.,1.);
    float gap=t1.a,snow=smoothstep(.5,.74,t1.b+(t2.b-.45)*.35+smoothstep(4.,0.,gEdge)*.2+tier*.22);
    vec3 deep=mix(vec3(.004,.05,.1),uBase,tier),pale=mix(uTone*vec3(.55,.8,1.),vec3(.86,.97,1.),tier);
    s.albedo=mix(deep*.45,mix(deep*1.3,pale*.6,tier*.6),clamp(t1.b*.9+(t2.b-.45)*.6,0.,1.))+uGlow*d1.a*.05;
    s.albedo=mix(s.albedo,pale*(.62+.25*tier),snow*.85); s.rough=mix(.13,.7,snow); s.tilt*=.55+.8*snow;
    float heat=exp(-gEdge*.2)*.6+.25*(1.-tier),beat=.8+.2*sin(uTime*.8+t2.b*16.);
    s.albedo=mix(s.albedo,uGroove,gap*.85); s.rough=mix(s.rough,.08,gap); s.glow+=uGlow*gap*(.1+.4*heat)*beat;
    #ifdef BAKE
      // Without the colour grade the snow would be as bright as the ledges and the white cars.
      s.albedo*=mix(.95,.6,snow);
    #endif
    // Slopes: blue ice worn into broad steps
    float sl=smoothstep(.05,.1,gSteep),st=fract(gH*1.6); s.albedo=mix(s.albedo,mix(deep*1.1,pale*.75,smoothstep(.1,.95,st)),sl*.2); terraces(s,.625,uPaint*.6,.35);
    float ch=laneArrows(9.,1.35); paint(s,uPaint*.62,ch*.85,.2); s.glow+=uGlow*ch*.12;
    paint(s,uPaint*.5,laneDashes(3.2,.12,3.,.55)*.75,.3);`,
  meteor: /* glsl */ `
    s.albedo=mix(uBase*.6,uTone*1.15,smoothstep(.2,.8,t1.b))*(.62+.75*t2.b); s.rough=.86-.1*t1.b; s.tilt=(t1.rg-.5)*2.2+(t2.rg-.5)*1.9*clamp(.6/max(gPix,.02),.2,1.);
    s.ao*=.7+.4*smoothstep(.1,.5,t1.b);
    // Craters: dark burnt floor with veins of ore, pale dust on the ridges
    float pit=smoothstep(-.25,-1.7,gH),top=smoothstep(.3,1.5,gH); s.albedo=mix(s.albedo,uGroove*2.2*(.6+.6*t1.b),pit*.75); s.albedo=mix(s.albedo,vec3(.36,.29,.27)*(.6+.6*t1.b),clamp(top*.7+smoothstep(.52,.7,t2.b)*.45,0.,.85));
    // Impact craters of two sizes, with thrown-up rims. Blue ore glints in the cracks of the plains
    vec3 c1=craters(8.5,3.),c2=craters(3.1,11.); float calm=1.-.8*smoothstep(.03,.08,gSteep),sharp=clamp(.35/gPix,0.,1.);
    s.tilt+=(c1.xy*1.1+c2.xy*.8*sharp)*calm; s.albedo*=mix(1.,c1.z*mix(1.,c2.z,sharp),calm); s.ao*=mix(1.,min(1.,c1.z),.6*calm);
    s.glow+=uAccent*smoothstep(.75,1.,t1.a)*smoothstep(.54,.64,t2.b)*(1.-pit)*(1.-top)*.22;
    s.glow+=uGlow*t1.a*(.35*smoothstep(.62,.5,t2.b)*.5+.8*pit);
    // Loose scree on the flanks, pale dust along the rims, ore veins that glow down in the bowls
    flank(s,uGroove*1.6,mix(uTone*1.7,vec3(.5,.42,.4),top*.6),.8); s.tilt+=(t1.rg-.5)*1.2*gHill;
    s.albedo=mix(s.albedo,vec3(.62,.52,.46)*(.7+.5*t1.b),clamp(vMore.y*1.5,0.,.85)); s.albedo*=1.-.65*smoothstep(.1,.6,-vMore.y); s.glow+=uGlow*stream(.74,.5)*pit*.7;
    float k=max(laneDashes(0.,.2,6.,.5),laneArrows(18.,1.7)); paint(s,uPaint*.6,k,.85);
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z,x=min(abs(gSign.x),abs(gSign.y)); float m=max(ln(abs(q-R*.9),.28,gPix),ln(x,.2,gPix)*ov(q-R*.5,gPix)*ov(R*.8-q,gPix)); m=max(m,ln(star(gSign.xy,R*.36,4.,.36),0.,gPix)); paint(s,uPaint*.6,m,.85); s.glow+=uAccent*ln(abs(q-R*.9),.07,gPix)*.3; }`,
  reactor: /* glsl */ `
    vec4 d1=below(1.4,.07); float deck=smoothstep(2.,2.5,gH),ramp=smoothstep(.05,.09,gSteep);
    s.albedo=mix(uBase,uTone,t1.b*.6+.4*deck); s.metal=.35;
    vec4 g=hexes(4.4); float w=gPix;
    // Windows of glass over the energy flow
    float open=step(.62,g.y)*(1.-ramp),win=smoothstep(.42,.5,g.x)*open;
    float id=plates(s,g,.04,.12,.7);
    float flow=.5+.5*sin(d1.b*16.+d1.a*4.-uTime*.9*gMotion+gP.x*.3); flow*=flow;
    vec3 deep=uGroundLight*(.05+2.4*flow*d1.b*d1.b)+uGlow*(d1.a*.3+.35*flow*flow*flow);
    s.albedo=mix(s.albedo,uBase*.25,win); s.rough=mix(s.rough,.1,win); s.metal*=1.-win; s.tilt*=1.-.75*win;
    s.glow+=deep*win*(.25+.75*fract(g.y*5.3))*.36; s.glow+=uGlow*ln(abs(g.x-.46),.028,w)*open*.3;
    float pulse=pow(.5+.5*sin((gP.x+gP.y)*.5+uTime*2.1*gMotion),6.);
    s.tilt*=.3; s.glow+=uGlow*t1.a*(1.-win)*step(.6,fract(id*3.7))*(.03+.6*pulse);
    // Ramps: warning rungs, lit one after the other
    float r=rungs(.36,.24); s.albedo=mix(s.albedo,mix(uBase*.6,uPaint*.6,r),ramp*.9); s.glow+=uPaint*r*ramp*(.05+.5*pow(fract(gH*.38-uTime*.5*gMotion),6.));
    float ln1=max(rail(1.9,.09),trim(2.5,.1)); s.glow+=uGlow*ln1*.35*(1.-ramp); paint(s,uPaint*.55,laneArrows(9.,1.15)*(1.-ramp),.5);
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z,a=fract(atan(gSign.x,-gSign.y)*3./TAU+.25); float k=ov((.25-abs(a-.75))*TAU/3.*q,w)*ov(q-R*.28,w)*ov(R*.8-q,w); k=max(k,ov(R*.17-q,w)); paint(s,uPaint*.6,max(k,ln(abs(q-R*.94),.16,w)),.55); }`,
  comet: /* glsl */ `
    s.albedo=mix(uBase,uTone,.35*t2.b+.25*t1.b); s.rough=uRough+.1*t1.a; s.metal=.2; s.tilt*=.2;
    s.albedo+=uPaint*t1.a*.03;
    // Night sky under glass: drifting colour, stars that twinkle, and bands that echo the outline
    float neb=smoothstep(.42,.72,t2.b); s.albedo=mix(s.albedo,uTone*vec3(.7,.95,1.7),neb*.55); s.glow+=mix(uRim,uAccent,t1.b)*neb*neb*.045;
    float band=abs(fract(gEdge/6.4)-.5)-.25; s.albedo*=mix(.72,1.28,ov(band*6.4,gWe)); s.glow+=uRim*ln(abs(band)*6.4,.035,gWe)*.16*step(1.,gEdge);
    if(gPix<.45){ vec2 c=gP*.5,id0=floor(c); float h=hash(id0),h2=fract(h*41.7),d=length(c-id0-.2-.6*vec2(fract(h*13.1),h2))*2.;
      s.glow+=mix(vec3(.8,.9,1.),uAccent,h2)*(ln(d,.03+.05*h2,gPix)+.12*exp(-d*7.))*(.65+.35*sin(uTime*(1.+2.*h)+h2*40.))*step(.72,h); }
    // Sweeping two-tone speed graphics that follow the road
    float l=abs(gLane),sweep=fract(gRun/18.+l*.1),b1=smoothstep(0.,gWn*.06+.004,sweep)*(1.-smoothstep(.4,.404+gWn*.06,sweep))*ln(l,4.6,gWl);
    s.albedo=mix(s.albedo,uTone*1.5,b1*.7);
    // Lane lights that race ahead of the cars
    float no=clamp(floor((l-.45)/1.7),0.,2.),k=ln(abs(l-1.3-1.7*no),.09,gWl); s.albedo=mix(s.albedo,uPaint*.4,k); s.glow+=uRim*k*(.14+1.5*runner(36.,.5+.12*no,7.));
    float t=trim(2.6,.12); s.glow+=mix(uRim,uAccent,.6)*t*.5;
    // Hills carry star dust that streams down their flanks
    flank(s,uBase*.6,uTone*1.9,.65); float r=stream(.7,2.2); s.glow+=mix(uRim,uAccent,.35)*r*r*smoothstep(.66,1.,gGully)*.6;
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z; vec2 c=sin(gSign.xy*3.456); float ck=ov(c.x*c.y,gPix*3.4); paint(s,mix(uGroove,uPaint*.42,ck),ln(q,R*.95,gPix)*ov(q-R*.62,gPix),.4); paint(s,uPaint*.5,ln(star(gSign.xy,R*.5,5.,.45),0.,gPix),.3); }`,
  eclipse: /* glsl */ `
    float up=smoothstep(.2,2.2,gH),pit=smoothstep(-.2,-1.5,gH);
    s.albedo=mix(uBase*1.7,uTone*2.2,t1.b*.5+.2*t2.b+up*.8)*(1.-.45*pit); s.metal=.3; s.tilt*=.35;
    vec4 g=hexes(5.2); float w=gPix,id=plates(s,g,.035,.12,.4);
    // The high table is a small moon: pale dust and craters
    float moon=smoothstep(3.4,5.2,gH); if(moon>0.){ vec3 c1=craters(7.,3.),c2=craters(2.6,11.); s.albedo=mix(s.albedo,vec3(.36,.33,.47)*(.6+.8*t2.b)*c1.z*mix(1.,c2.z,clamp(.35/w,0.,1.)),moon*.85); s.tilt+=(c1.xy+c2.xy*.6)*moon; s.rough=mix(s.rough,.85,moon); s.metal*=1.-moon; }
    // Neon in the seams, with light travelling out from the middle of the world
    float wave=pow(.5+.5*sin(length(gP)*.3-uTime*1.5*gMotion+floor(id*6.)),8.);
    s.glow+=uRim*ln(g.x,.03,w)*(1.-moon)*(.22+1.1*wave)+uGlow*exp(-g.x*4.)*wave*.07+uGlow*t1.a*step(.8,id)*(.04+.4*wave);
    // Hills are black glass with light in the gullies, and a corona along the crest
    flank(s,uBase*.5,uTone*3.2,.85); s.rough=mix(s.rough,.2,gHill*.7); float r=exp(-abs(gGully-.55)*16.)*gHill; s.glow*=1.-.7*gHill; s.glow+=uRim*r*(.3+.7*pow(.5+.5*sin(gH*2.4+uTime*1.6*gMotion),3.));
    s.glow+=uAccent*smoothstep(.25,.9,vMore.y)*up*.3;
    // Crescents mark the lane
    float f=laneCell(9.),v=gLane,c=max(length(vec2(f,v))-1.35,1.25-length(vec2(f+.62,v)));
    paint(s,uPaint*.4,ln(c,0.,w),.2); s.glow+=uRim*ln(c,0.,w)*.2+uAccent*trim(2.4,.07)*.35;
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z,k=ln(abs(q-R*.94),.12,w),m=ln(max(q-R*.7,R*.62-length(gSign.xy-vec2(R*.24,0.))),0.,w); paint(s,uAccent*.4,m,.3); s.glow+=uAccent*(m*.12+k*.5); }`,
  core: /* glsl */ `
    float up=smoothstep(.2,2.6,gH);
    s.albedo=mix(uBase*1.9,uTone*2.1,t1.b*.45+.45*t2.b+.35*up); s.metal=.2; s.tilt*=.3;
    float heat=exp(-gEdge*.16),w=gPix; vec4 g=bricks(vec2(5.4,5.4),.785);
    float id=plates(s,g,.05,.15,.5); 
    // Cut gems: four facets that catch the light in turn, in an inlaid frame. Some hold a star of light
    float gem=1.-smoothstep(.03,.07,gSteep),kind=fract(id*5.3),in2=ov(g.x-.5,w);
    s.albedo*=1.+(.42*dot(g.zw,vec2(.45,.9))+.25*(kind-.5))*in2*gem; s.tilt+=g.zw*.1*in2*gem; s.rough=mix(s.rough,.2,in2*gem*.7);
    s.albedo=mix(s.albedo,uPaint*.34,ln(abs(g.x-.5),.045,w)*.7*gem); s.albedo=mix(s.albedo,uGlow*.3,step(.7,kind)*in2*gem*.45);
    if(kind>=.7&&gem>0.) s.glow+=mix(uGlow,uAccent,step(.86,kind))*gem*(exp(-abs(g.x-1.6)*6.)*.1+smoothstep(1.9,2.7,g.x)*.16)*(.7+.3*sin(uTime*1.3+id*40.));
    float beat=.82+.18*sin(uTime*1.7-gEdge*.5);
    s.glow+=mix(uGlow,vec3(1.,.9,.96),heat)*ln(g.x,.05,w)*(heat*1.7+.12)*beat+uGlow*exp(-g.x*5.)*heat*.3*beat;
    // Conduits run beside the lane and carry plasma forward
    float tube=rail(2.7,.3),lip=rail(3.08,.07); s.albedo=mix(s.albedo,uGroove,max(tube,lip)); s.rough=mix(s.rough,.15,tube);
    if(tube>0.) s.glow+=uGlow*tube*(.1+1.1*pow(.5+.5*sin(gRun*.6981-uTime*3.*gMotion),5.))*.8;
    paint(s,uPaint*.45,laneArrows(7.2,1.3),.4); paint(s,uPaint*.36,max(trim(2.5,.14),trim(3.1,.06)),.4);
// The round hill is one great cut crystal: pale rose facets, with plasma that wells up on top and streams down
    if(vMore.w<.5){ float dome=smoothstep(.12,1.1,gH); if(dome>0.){
      float fan=.5+.45*sin(atan(gSlope.x,gSlope.y)*11.+t2.b*3.),flow=smoothstep(.6,.85,fan)*smoothstep(.05,.1,gSteep)*dome*(.6+.4*sin(gH*5.+t2.b*7.+uTime*2.*gMotion));
      s.albedo=mix(s.albedo,mix(uTone*1.6,mix(uGlow,uPaint,.35)*.46,smoothstep(.4,2.4,gH))*(.72+.5*fan)*(.75+.5*kind),dome*.8); s.rough=mix(s.rough,.18,dome*.7); s.glow*=1.-.7*dome;
      s.glow+=mix(uGlow,uAccent,.25)*flow*.6+mix(uGlow,vec3(1.,.9,.96),.5)*ln(g.x,.06,w)*smoothstep(1.7,2.5,gH)*dome*.9;
      #ifdef BAKE
        // Keep the top darker than the white marks and cars.
        s.albedo*=1.-.3*dome; s.glow*=1.-.45*dome;
      #endif
    } } else if(gSteep>.05){
      float ramp=smoothstep(.05,.09,gSteep),r=rungs(.42,.2); s.albedo=mix(s.albedo,mix(uBase*1.7+uTone*.3,uPaint*.5,r),ramp*.85); s.glow+=uAccent*r*(.08+.6*pow(fract(gH*.36-uTime*.5*gMotion),5.)); }
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z,a=atan(gSign.x,gSign.y); float p=R*(.62+.16*cos(a*6.)); float k=max(ln(abs(q-p),.16,w),ln(abs(q-R*.95),.12,w)); k=max(k,ln(q,R*.22,w)); paint(s,uPaint*.42,k,.4); s.glow+=uGlow*k*.3; }`,
  frost: /* glsl */ `
    // Frost stars on clear violet ice, a second layer deep inside, and snow on everything high
    vec4 d1=below(1.2,.055); float up=smoothstep(.2,1.6,gH),bowl=smoothstep(-.2,-1.4,gH);
    float drift=smoothstep(.0,.05,t2.b-.55+.3*(t1.b-.5)+up*.45*mix(1.,1.7*gGully,gHill)-bowl*.4);
    s.albedo=mix(uBase*.28,uBase*1.05,clamp((t2.b-.38)*3.,0.,1.))+uGlow*d1.a*(.1+.15*bowl);
    s.albedo=mix(s.albedo,uTone*(1.+.25*up),clamp(t1.a*.38+drift*(.42+.4*up),0.,1.)); s.rough=mix(.12,.66,clamp(t1.a+drift,0.,1.));
    s.tilt*=.5+drift; s.glow+=uPaint*t1.a*.03; float w=gPix;
    // Sledge tracks lead round the village
    float tr=max(rail(1.15,.17),ln(abs(gLane),1.3,gWl)*ln(abs(laneCell(1.2)),.1,gWn)*.5); s.albedo=mix(s.albedo,uGroove*1.6,tr*.7); s.ao*=1.-.4*tr;
    // Wind has combed the drifts: blue ice in the furrows, clean snow on top
    flank(s,uBase*.8,uPaint*.9,.55); s.albedo=mix(s.albedo,uPaint*.85,clamp(vMore.y*1.3,0.,.6)*up);
    if(gSign.z>0.){ float R=gSign.z,q=length(gSign.xy),a=abs(fract(atan(gSign.x,gSign.y)*6./TAU)-.5)*TAU/6.; vec2 o=vec2(cos(a),sin(a))*q/R; float k=ln(o.y*R,.17,w)*step(o.x,.92);
      for(int i=0;i<3;i++){ vec2 b=o-vec2(.36+float(i)*.2,0.); float L=.22-float(i)*.05,t=clamp(dot(b,vec2(.5,.866)),0.,L); k=max(k,ln(length(b-vec2(.5,.866)*t)*R,.13,w)); }
      s.albedo=mix(s.albedo,uPaint*.62,k*.65); s.rough=mix(s.rough,.3,k); s.glow+=uGlow*k*.09; }`,
  void: /* glsl */ `
    float up=smoothstep(.3,1.8,gH),low=smoothstep(-.2,-1.5,gH);
    s.albedo=mix(uBase*.7,uTone,clamp(t1.b+.45*up,0.,1.))*(.7+.55*t2.b); s.metal=.25; s.rough=.58-.2*t1.b; s.tilt*=1.2;
    float beat=.65+.35*sin(uTime*1.4+t2.b*18.),deep=max(smoothstep(.5,.66,t2.b),low);
    s.albedo*=1.-.7*t1.a;
    // The wound burns only in places. Elsewhere the joints hold a cold light
    s.glow+=molten(t1.a,vec3(.75,.12,.12))*.36*deep*beat+uAccent*t1.a*t1.a*(1.-deep)*.06; s.ao*=1.-.6*t1.a;
    float torn=smoothstep(.42,.5,t2.b),w=gPix,ramp=smoothstep(.05,.09,gSteep);
    paint(s,uPaint*.4,(trim(2.6,.2)+laneDashes(0.,.18,4.5,.55)+rail(2.2,.08))*(1.-.75*torn)*(1.-ramp),1.);
    terraces(s,.44,uPaint*.5,1.); s.glow+=uAccent*rungs(.44,.12)*.12;
    if(gSign.z>0.){ float q=length(gSign.xy),R=gSign.z; float k=max(ln(abs(q-R*.92),.3,w),ln(star(gSign.xy,R*.7,3.,.28),0.,w)); paint(s,uPaint*.4,k*(1.-.6*torn),1.); s.glow+=uGlow*ln(abs(q-R*.8),.06,w)*.5; }`,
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

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
attribute vec4 aLand,aMore;
varying vec3 vPat;
varying vec3 vWorld;
varying vec3 vUp;
varying vec4 vLand;
varying vec4 vMore;
varying vec2 vShard;
#ifdef BAKE
uniform vec4 uMap;
#endif
${FALL}
void main(){
  vec3 p=position,n=normal;
  vPat=vec3(position.xz,position.y); vLand=aLand; vMore=aMore;
  #ifdef BAKE
    vShard=vec2(aFix.z,0.); vUp=n; vWorld=p;
    gl_Position=vec4((p.xz-uMap.xy)*uMap.zw*2.-1.,.5-p.y*.01,1.);
  #else
  float gone=fall(p,n);
  vShard=vec2(aFix.z,gone); vUp=n;
  vec4 worldPosition=modelMatrix*vec4(p,1.); vWorld=worldPosition.xyz;
  vec3 transformedNormal=normalize((viewMatrix*vec4(n,0.)).xyz);
  vec4 mvPosition=viewMatrix*worldPosition;
  gl_Position=projectionMatrix*mvPosition;
  #include <shadowmap_vertex>
  #include <fog_vertex>
  #endif
}`;

/** Gullies run straight down a slope and split up toward its foot. Only stages with hills need them. */
const GULLIES = /* glsl */ `  if(gHill>0.){ float a=atan(gSlope.x,gSlope.y),q=t2.b*2.4+gH*.3+dot(gP,vec2(-gSlope.y,gSlope.x))/gSteep*.16; gGully=.5+(.3*sin(a*7.+1.7*sin(a*3.+q*1.3)+q)+.2*sin(a*15.+q*2.7))*(.55+.9*t2.b); }`;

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
varying vec3 vPat;
varying vec3 vWorld;
varying vec3 vUp;
varying vec4 vLand;
varying vec4 vMore;
varying vec2 vShard;
uniform float uTime;
uniform sampler2D uSurface;
uniform vec4 uCarPose[8];
uniform vec4 uCarGlow[8];
uniform float uCarHeight[8];
uniform vec4 uCarX[2],uCarZ[2],uCarTurn[8];
uniform vec4 uFlashPos[4];
uniform vec3 uFlashColor[4];
uniform vec4 uSpot[4];
uniform vec4 uWarn;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uBase,uTone,uGroove,uPaint,uRim,uLip,uGlow,uAccent,uSkyLight,uGroundLight,uSheen,uHaze;
uniform vec2 uScale;
uniform float uRough,uReflect,uEnvGain,uSpill;
${LIBRARY}
void main(){
  gP=vPat.xy; gH=vPat.z; gW=fwidth(gP); gPix=max(length(gW)*.75,1e-3);
  #ifdef BAKE
    // The picture is magnified close to the camera, so its lines get soft borders, not stairs.
    gPix*=2.;
  #endif
  gMotion=uWarn.w;
  gEdge=vLand.x; gLane=vLand.y; gRun=vLand.z; gWall=vLand.w;
  gWh=fwidth(gH)+1e-5; gWe=fwidth(gEdge); gWl=abs(gLane)<20.?fwidth(gLane):1.; gWn=fwidth(gRun);
  #ifdef BAKE
    gWh*=2.; gWe*=2.; gWl*=2.; gWn*=2.;
  #endif
  vec3 up=normalize(vUp); gSlope=up.xz/up.y; gSteep=length(gSlope);
  // Near an edge every line of the floor steps back, so the edge is the clearest one.
  gDim=mix(.6,1.,smoothstep(5.,9.,gEdge));
  gHill=smoothstep(.06,.17,gSteep); gGully=.5;
  gSign=vec3(0.);
  // Four signs at once: most of the floor lies in none of them.
  vec4 qx=gP.x-vec4(uSpot[0].x,uSpot[1].x,uSpot[2].x,uSpot[3].x),qz=gP.y-vec4(uSpot[0].y,uSpot[1].y,uSpot[2].y,uSpot[3].y),qr=vec4(uSpot[0].z,uSpot[1].z,uSpot[2].z,uSpot[3].z);
  vec4 inside=step(qx*qx+qz*qz+1e-4,qr*qr);
  if(dot(inside,vec4(1.))>0.){ float a=dot(inside,vec4(uSpot[0].w,uSpot[1].w,uSpot[2].w,uSpot[3].w)),c=cos(a),n=sin(a); vec2 o=vec2(dot(inside,qx),dot(inside,qz)); gSign=vec3(o.x*c+o.y*n,o.y*c-o.x*n,dot(inside,qr)); }
  if(gSign.z>0.) gLane=99.;
  #ifdef BAKE
    // Painted from above for the low tier: a viewer who looks along the floor, like the chase camera.
    vec3 V=vec3(.45,.66,.6);
  #else
    vec3 V=normalize(cameraPosition-vWorld);
  #endif
  gV=V;
  t1=texture2D(uSurface,gP*uScale.x);
  t2=texture2D(uSurface,vec2(gP.y,-gP.x)*uScale.y+.37);
${/flank|stream|gGully/.test(DESIGN[arena]) ? GULLIES : ""}
  Surface s=Surface(uBase,uRough,0.,vec3(0.),(t1.rg-.5)*1.1,1.);
  s.tilt+=(t2.rg-.5)*.25;
  s.tilt*=clamp(.5/max(gPix,.02),.15,1.);
  {${DESIGN[arena]}}
  s.glow*=mix(.6,1.,smoothstep(4.,9.,gEdge)); s.albedo*=mix(.62,1.,smoothstep(1.,6.,gEdge));
  s.glow+=uLip*uSpill*exp(-max(gEdge,0.)*.62)*.3*(.25+s.albedo*2.); gDim=1.;

  float danger=0.;
  if(vShard.x>.5){
    // Floor that will fall one day is cracked already, and a dashed line shows where it breaks.
    float jag=(t1.b-.5)*.22,b=vMore.z,past=vMore.w;
    float crack=ln(b+jag*.3,.035,gPix); s.albedo=mix(s.albedo,uGroove,crack*.85); s.ao*=1.-.5*crack;
    s.glow+=vec3(1.,.62,.12)*ln(abs(past-.12),.09,fwidth(past))*step(.45,fract((gP.x+gP.y)*.4))*.55;
    if(abs(vShard.x-uWarn.x)<.5){
      float p=uWarn.y,q=uWarn.z;
      float open=ln(b+jag*.5,.03+.16*p,gPix*.8),hot=exp(-max(b+jag,0.)*5.);
      vec3 fire=mix(vec3(1.,.26,.02),vec3(1.,.045,.02),p);
      s.albedo=mix(s.albedo,vec3(.05,.012,.006),.35+.3*p);
      s.glow=s.glow*.3+fire*(open*(.8+1.8*p)+hot*(.1+.3*q)+.035+.1*q);
      // Bars roll toward the floor that stays: drive this way.
      s.glow+=vec3(1.,.78,.2)*ln(abs(fract(past/3.6+uTime*.8*gMotion)-.5)*3.6,.3,fwidth(past))*(.22+.3*q);
      s.glow+=vec3(1.,.72,.2)*ln(past,.22,gPix)*(1.2+q);
      s.rough=.8;
    }
    if(vShard.y>0.){
      // Freshly torn plates: burning edges on dark stone
      float tear=b+(t1.b-.5)*.16,hot=exp(-max(tear,0.)*9.)*(1.-vShard.y*.8);
      s.albedo*=.55; s.glow=s.glow*.1+mix(vec3(1.,.14,.02),uGlow,.25)*hot*3.2+vec3(1.,.55,.2)*pow(hot,4.)*2.; danger=vShard.y;
    }
  }

  // Light
  vec3 N=normalize(up+vec3(s.tilt.x,0.,s.tilt.y));
  vec3 L=uSun; float ndl=max(dot(N,L),0.),ndv=clamp(dot(N,V),.03,1.);
  s.rough=clamp(s.rough,.06,1.);
  // Shade of buildings and ledges, and the dark line at their foot
  float shade=1.-.72*vMore.x,ao=s.ao*(1.-.62*exp(-max(gWall,0.)*1.25)); vec3 pool=vec3(0.),streak=vec3(0.);
  #ifndef BAKE
  vec2 toSun=L.xz/max(L.y,.35)*.75;
  // Four cars at a time: most of the floor has none of them near.
  for(int k=0;k<2;k++){
  vec4 ax=vWorld.x-uCarX[k],az=vWorld.z-uCarZ[k],qq=ax*ax+az*az; if(min(min(qq.x,qq.y),min(qq.z,qq.w))>40.) continue;
  for(int n=0;n<4;n++){
    float q=qq[n]; if(q>40.) continue;
    int i=k*4+n; vec2 o=vec2(ax[n],az[n]);
    // A car in the air, or on another level, gives this place little shadow and light.
    float on=uCarPose[i].w*min(1.,4.-q*.1)*clamp(1.3-abs(uCarHeight[i]-vWorld.y)*.55,0.,1.);
    vec4 turn=uCarTurn[i];
    vec3 g=uCarGlow[i].rgb*uCarGlow[i].w*on;
    if(q<18.){
      vec2 l=vec2(o.x*turn.x+o.y*turn.y,o.x*turn.y-o.y*turn.x),e=max(abs(l)-vec2(.9,1.3),0.);
      ao*=1.-.86*on*exp(-dot(e,e)*2.4); o+=toSun; l=vec2(o.x*turn.x+o.y*turn.y,o.x*turn.y-o.y*turn.x); e=max(abs(l)-vec2(1.,1.4),0.);
      shade*=1.-.62*on*exp(-dot(e,e)*1.6); o-=toSun;
    }
    pool+=g*(exp(-q*.17)*1.05+exp(-q*.045)*.16);
    float al=dot(o,turn.zw); if(al>.2){ float ac=dot(o,vec2(-turn.w,turn.z)); streak+=g*smoothstep(.2,1.8,al)*exp(-al*.34-ac*ac*.55); }
  }}
  #endif
  #ifdef USE_SHADOWMAP
    shade=min(shade,getShadowMask());
  #endif
  // Hills must read: slopes that face the light are much brighter, ridges catch it, hollows sink.
  vec2 sun2=normalize(L.xz); float lean=-dot(gSlope,sun2),bend=vMore.y;
  float relief=clamp(1.+lean*(lean>0.?3.6:5.2),.2,2.1)*(1.+.6*max(bend,0.)-.7*max(-bend,0.));
  vec3 ambient=mix(uGroundLight*.35,uSkyLight,.5+.5*N.y)*.62*mix(1.,relief,.78);
  vec3 f0=mix(vec3(.05),s.albedo,s.metal);
  float fres=pow(1.-ndv,5.); vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*fres;
  vec3 H=normalize(L+V); float nh=max(dot(N,H),0.);
  float a2=s.rough*s.rough; a2*=a2; float dn=nh*nh*(a2-1.)+1.; float D=a2/(3.14159*dn*dn+1e-5);
  vec3 refl=reflect(-V,N);
  // Rough ground mirrors nothing. It only takes the colour of the sky.
  vec3 env=mix(uSheen,uSkyLight*.35,smoothstep(0.,.75,refl.y))*.42;
  #ifdef ENVMAP_TYPE_CUBE_UV
    float mirror=smoothstep(.64,.5,s.rough);
    if(mirror>0.){ vec3 sky=textureCubeUV(uEnv,refl,s.rough).rgb*uEnvGain;
      // The painted sun would wash the floor out, so bright sky is compressed.
      env=mix(env,sky/(1.+1.3*max(sky.r,max(sky.g,sky.b))),mirror); }
  #endif
  vec3 diffuse=s.albedo*(1.-s.metal*.6);
  vec3 col=diffuse*(ambient*ao+uSunColor*ndl*shade*relief*.33);
  col+=env*F*uReflect*ao*mix(1.,shade,.5)+uSunColor*(D/(1.+D*.03))*F*ndl*shade*.08;
  // Light of the world along the crest, seen against the far side
  float away=clamp(dot(gSlope,normalize(V.xz))*-5.,0.,1.);
  col+=(uSkyLight*.5+uRim*.35)*max(bend,0.)*(.09+.34*fres+.2*away)*(.5+s.albedo*2.);
  vec3 catchLight=diffuse*1.5+.035;
  col+=pool*catchLight*(.35+.65*ao)+streak*(F*2.2+.02)*(1.-s.rough);
  #ifndef BAKE
  if(uFlashPos[0].w+uFlashPos[1].w+uFlashPos[2].w+uFlashPos[3].w>.01) for(int i=0;i<4;i++){
    vec4 f=uFlashPos[i]; if(f.w<.01) continue; vec3 to=f.xyz-vWorld; float k=1.-clamp(dot(to,to)/(f.w*f.w+1e-3),0.,1.);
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
  #ifdef BAKE
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // The low floor lets this share of its light breathe.
    vec3 lit=s.glow; gl_FragColor.a=clamp(max(lit.r,max(lit.g,lit.b))*1.6,0.,1.);
  #else
  ${FINISH}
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
const ownUniforms = (
  arena: Arena,
  look: Look,
  environment: T.Texture | null,
) => ({
  uEnv: { value: environment },
  uEnvGain: { value: 1 },
  uScale: { value: new T.Vector2(1 / SCALE[arena][0], 1 / SCALE[arena][1]) },
  uSpill: { value: look.spillOuter },
  uRough: { value: look.roughness },
  uReflect: { value: look.reflect },
});

export function createFloorMaterial(
  arena: Arena,
  look: Look,
  uniforms: StageUniforms,
  environment: T.Texture | null,
) {
  return new T.ShaderMaterial({
    name: `floor-${arena}`,
    defines: environmentDefines(environment),
    uniforms: {
      ...T.UniformsUtils.merge([T.UniformsLib.lights, T.UniformsLib.fog]),
      ...uniforms,
      ...ownUniforms(arena, look, environment),
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(arena),
    lights: true,
    fog: true,
    side: T.DoubleSide,
  });
}

/** The same floor as a flat picture from above, without cars. uMap = first corner, 1 / size. */
export function createFloorPainting(
  arena: Arena,
  look: Look,
  uniforms: StageUniforms,
  environment: T.Texture | null,
  map: { value: T.Vector4 },
) {
  const sun = battleSun(SKIES[arena]);
  return new T.ShaderMaterial({
    name: `floor-painting-${arena}`,
    defines: { BAKE: "", ...environmentDefines(environment) },
    uniforms: {
      ...uniforms,
      ...ownUniforms(arena, look, environment),
      uTime: { value: 2.4 },
      // The garage may have moved the shared sun while this is painted.
      uSun: { value: sun.direction },
      uSunColor: { value: sun.color },
      uWarn: { value: new T.Vector4(0, 0, 0, 1) },
      uMap: map,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT(arena),
    blending: T.NoBlending,
    side: T.DoubleSide,
  });
}
