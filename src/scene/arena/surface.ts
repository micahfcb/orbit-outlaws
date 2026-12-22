import * as T from "three";

/**
 * Bakes one tiling material per arena on the GPU: rg = normal, b = height, a = accent mask.
 * The accent is what makes the material itself: magma cracks, ice veins, circuits, ore, frost ferns.
 */
export type SurfaceStyle =
  | "plate"
  | "basalt"
  | "ice"
  | "rock"
  | "circuit"
  | "frost"
  | "lacquer"
  | "fracture"
  | "floes";
const STYLES: SurfaceStyle[] = [
  "plate",
  "basalt",
  "ice",
  "rock",
  "circuit",
  "frost",
  "lacquer",
  "fracture",
  "floes",
];

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform int uStyle;
uniform float uTexel;
uniform float uBump;
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,float per){
  vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),
             mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+1.,per)),f.x),f.y);
}
float fbm(vec2 p,float per){
  float s=0.,a=.5;
  for(int i=0;i<5;i++){ s+=a*vn(p,per); p=p*2.+per*3.; per*=2.; a*=.5; }
  return s;
}
// x = distance to the nearest cell border, y = cell id, z = distance to the cell point
vec3 cells(vec2 p,float per,float jitter){
  vec2 n=floor(p),f=fract(p),mg=vec2(0.),mr=vec2(0.); float md=9.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g=vec2(i,j),o=.5+(h2(mod(n+g,per))-.5)*jitter,r=g+o-f; float d=dot(r,r);
    if(d<md){ md=d; mr=r; mg=g; }
  }
  float e=9.;
  for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){
    vec2 g=mg+vec2(i,j),o=.5+(h2(mod(n+g,per))-.5)*jitter,r=g+o-f;
    if(dot(mr-r,mr-r)>1e-5) e=min(e,dot(.5*(mr+r),normalize(r-mr)));
  }
  return vec3(e,h1(mod(n+mg,per)+7.),sqrt(md));
}
// Short straight scratches at random angles
float scratches(vec2 p,float per,float width){
  vec2 n=floor(p),f=fract(p); float s=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g=vec2(i,j),c=mod(n+g,per),o=h2(c); float a=h1(c+3.)*6.283;
    vec2 d=vec2(cos(a),sin(a)),q=g+o-f; float t=clamp(dot(-q,d),-.7,.7);
    float l=length(q+d*t);
    s=max(s,(1.-smoothstep(0.,width,l))*(1.-abs(t)/.7)*h1(c+9.));
  }
  return s;
}
float crater(vec2 p,float per){
  vec2 n=floor(p),f=fract(p); float s=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g=vec2(i,j),c=mod(n+g,per),o=.5+(h2(c)-.5)*.55; float R=.16+.26*h1(c+5.);
    float d=length(g+o-f)/R;
    if(d<1.7) s+=(d<1.?mix(-.75,.45,smoothstep(.3,1.,d)):.45*(1.-smoothstep(1.,1.7,d)))*R*2.;
  }
  return s;
}
float vein(vec2 p,float per,float w){
  vec2 q=p+.55*vec2(fbm(p+3.,per),fbm(p+11.,per));
  float d=abs(vn(q,per)-.5);
  return 1.-smoothstep(0.,w,d);
}
float seg(vec2 p,vec2 d,float l,float w){ return 1.-smoothstep(w*.35,w,length(p-d*clamp(dot(p,d),0.,l))); }
/** Frost stars: one six-armed flake per cell, each turned and sized at random. */
float flakes(vec2 p,float per){
  vec2 n=floor(p),f=fract(p); float s=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
    vec2 g=vec2(i,j),c=mod(n+g,per),o=.5+(h2(c)-.5)*.6; float R=.3+.26*h1(c+5.),k=h1(c+9.);
    vec2 d=f-g-o; float l=length(d); if(l>R*1.1) continue;
    float a=atan(d.y,d.x)+k*6.283; a=abs(fract(a/1.0472)-.5)*1.0472; vec2 q=vec2(cos(a),sin(a))*l; float w=.034*R/.4;
    float m=seg(q,vec2(1.,0.),R,w);
    for(int b=0;b<4;b++){ float x=R*(.22+.19*float(b)); m=max(m,seg(q-vec2(x,0.),vec2(.5,.866),R*(.16+.2*fract(k*7.+float(b)*.37))*(1.-.16*float(b)),w*.8)); }
    s=max(s,m*(1.-.5*l/R)*(.55+.45*k));
  }
  return s;
}
// returns height, accent
vec2 surface(vec2 uv){
  if(uStyle==0){
    float s=scratches(uv*7.,7.,.012)+.6*scratches(uv*19.+.5,19.,.02);
    float g=fbm(uv*7.,7.),w=smoothstep(.5,.66,g+.18*vn(uv*64.,64.));
    float pits=smoothstep(.8,.95,vn(uv*96.,96.));
    return vec2(.62+.12*g-.055*s-.07*pits*w-.05*w,w*.8+.35*s);
  }
  if(uStyle==1){
    vec2 q=uv*6.+.16*vec2(vn(uv*18.,18.),vn(uv*18.+5.,18.));
    vec3 c=cells(q,6.,.82);
    float top=smoothstep(.0,.16,c.x),rough=fbm(uv*20.,20.);
    float chip=smoothstep(.62,.8,fbm(uv*11.+2.,11.));
    return vec2(top*(.55+.3*c.y)+.22*rough*top-.12*chip,1.-smoothstep(.0,.07,c.x));
  }
  if(uStyle==2){
    float a=vein(uv*3.,3.,.016),b=vein(uv*7.+2.,7.,.03),cl=fbm(uv*5.,5.);
    vec3 bub=cells(uv*17.,17.,.9); float bb=(1.-smoothstep(.07,.12,bub.z))*step(.72,bub.y);
    float sc=scratches(uv*8.,8.,.022);
    return vec2(.6+.12*cl-.3*a-.12*b-.2*sc,clamp(a+.45*b*smoothstep(.35,.6,cl)+.55*bb+.5*sc,0.,1.));
  }
  if(uStyle==3){
    float c=crater(uv*3.,3.)+.5*crater(uv*8.+.3,8.)+.25*crater(uv*19.,19.);
    float n=fbm(uv*12.,12.);
    float ore=smoothstep(.74,.86,vn(uv*40.,40.))*smoothstep(.5,.62,fbm(uv*4.+3.,4.));
    return vec2(clamp(.5+.42*c+.4*(n-.5),0.,1.),ore);
  }
  if(uStyle==4){
    vec2 q=uv*8.,i=floor(q),f=fract(q); float k=h1(i),l=9.;
    // Printed paths that always meet at cell edges
    if(k<.34) l=min(abs(f.x-.5),9.);
    else if(k<.6) l=abs(f.y-.5);
    else if(k<.8) l=min(abs(length(f)-.5),abs(length(f-1.)-.5));
    else l=min(abs(length(f-vec2(1,0))-.5),abs(length(f-vec2(0,1))-.5));
    float node=k>.9?abs(length(f-.5)-.18):9.;
    l=min(l,node);
    float m=1.-smoothstep(.02,.05,l);
    vec2 e=min(f,1.-f); float seam=smoothstep(.0,.03,min(e.x,e.y));
    return vec2(.55+.06*fbm(uv*24.,24.)-.1*(1.-seam)-.12*m,m);
  }
  if(uStyle==5){
    float f=max(flakes(uv*3.,3.),.75*flakes(uv*7.+.37,7.)),n=fbm(uv*8.,8.);
    float dust=smoothstep(.5,.75,n)*.35+.5*smoothstep(.94,.98,vn(uv*120.,120.));
    return vec2(.5+.22*(n-.5)+.12*f,clamp(f+dust,0.,1.));
  }
  if(uStyle==8){
    // Pancake ice: rounded slabs with a raised rim, open water between them
    vec2 q=uv*4.+.1*vec2(vn(uv*12.,12.),vn(uv*12.+5.,12.)); vec3 c=cells(q,4.,.8);
    float n=fbm(uv*16.,16.),gap=1.-smoothstep(.015,.06,c.x),lip=smoothstep(.04,.09,c.x)*(1.-smoothstep(.09,.2,c.x));
    return vec2((1.-gap)*(.38+.14*c.y+.16*(n-.5))+.34*lip*(.6+.8*n),gap);
  }
  if(uStyle==6){
    float flake=h1(mod(floor(uv*256.),256.));
    float s=scratches(uv*7.,7.,.014);
    return vec2(.6+.03*fbm(uv*9.,9.)-.05*s,clamp(.55*flake*flake*flake+.6*s,0.,1.));
  }
  vec3 c=cells(uv*4.,4.,.98),d=cells(uv*11.+.4,11.,.95);
  float big=1.-smoothstep(.0,.055,c.x),small=(1.-smoothstep(.004,.05,d.x))*step(.5,c.y);
  float n=fbm(uv*16.,16.);
  return vec2(smoothstep(0.,.07,c.x)*(.5+.35*c.y)+.18*n-.16*small,clamp(big+.5*small*smoothstep(.45,.6,n),0.,1.));
}
void main(){
  if(uStyle<0){
    // Three independent soft noises for the pits and the world below
    vec3 q=vec3(fbm(vUv*4.,4.),fbm(vUv*4.+9.,4.),fbm(vUv*4.+17.,4.));
    gl_FragColor=vec4(clamp((q-.48)*1.7+.5,0.,1.),1.); return;
  }
  vec2 s=surface(vUv);
  float x=surface(vUv+vec2(uTexel,0.)).x-surface(vUv-vec2(uTexel,0.)).x;
  float y=surface(vUv+vec2(0.,uTexel)).x-surface(vUv-vec2(0.,uTexel)).x;
  vec2 n=normalize(vec3(-x*uBump,-y*uBump,1.)).xy;
  gl_FragColor=vec4(n*.5+.5,clamp(s.x,0.,1.),s.y);
}`;

export function createSurfaceBaker(renderer: T.WebGLRenderer) {
  const material = new T.ShaderMaterial({
    uniforms: {
      uStyle: { value: 0 },
      uTexel: { value: 1 / 1024 },
      uBump: { value: 24 },
    },
    vertexShader:
      "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const scene = new T.Scene();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new T.Camera();
  const target = (size: number) =>
    new T.WebGLRenderTarget(size, size, {
      wrapS: T.RepeatWrapping,
      wrapT: T.RepeatWrapping,
      minFilter: T.LinearMipmapLinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    });
  const surface = target(1024),
    noise = target(512);
  const draw = (into: T.WebGLRenderTarget, style: number) => {
    material.uniforms.uStyle.value = style;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
    renderer.setRenderTarget(before);
  };
  // Let the driver build this program while the garage opens, not at the first Play.
  {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(surface);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(before);
  }
  return {
    surface: surface.texture,
    noise: noise.texture,
    /** Paints both textures again. Also needed after a lost WebGL context. */
    bake(style: SurfaceStyle) {
      draw(noise, -1);
      draw(surface, STYLES.indexOf(style));
    },
    dispose() {
      surface.dispose();
      noise.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
}
