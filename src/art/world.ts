import * as T from 'three';
import type {Arena} from '../game';

function canvasTexture(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void){const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d')!);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;}
function random(seed=123){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
export function createSky(){
 const root=new T.Group();const rand=random(1287);
 const nebula=canvasTexture(1536,768,c=>{c.fillStyle='#05091b';c.fillRect(0,0,1536,768);for(let i=0;i<45;i++){const x=780+rand()*600,y=90+rand()*480,r=70+rand()*220,g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,i%2?'rgba(61,48,136,.14)':'rgba(18,117,153,.10)');g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}for(let i=0;i<1500;i++){const x=rand()*1536,y=rand()*768;c.fillStyle=`rgba(196,225,255,${.1+rand()*.8})`;const s=rand()<.02?2:.65;c.fillRect(x,y,s,s);}});
 const sky=new T.Mesh(new T.SphereGeometry(480,40,24),new T.MeshBasicMaterial({map:nebula,side:T.BackSide,depthWrite:false}));root.add(sky);
 const planetTex=canvasTexture(1024,512,c=>{const image=c.createImageData(1024,512);for(let y=0;y<512;y++)for(let x=0;x<1024;x++){const wave=Math.sin(y*.095+Math.sin(x*.015+y*.013)*1.5)+.4*Math.sin(y*.39+Math.cos(x*.009)*2)+.2*Math.sin(y*.9+x*.025);const t=(wave+1.6)/3.2;const k=(y*1024+x)*4;image.data[k]=53+t*72;image.data[k+1]=63+t*52;image.data[k+2]=106+t*76;image.data[k+3]=255;}c.putImageData(image,0,0);});
 const planet=new T.Group();planet.position.set(-37,49,-137);planet.rotation.z=-.28;root.add(planet);
 const globe=new T.Mesh(new T.SphereGeometry(33,64,40),new T.MeshStandardMaterial({map:planetTex,roughness:1,metalness:.03}));planet.add(globe);
 const atmosphere=new T.Mesh(new T.SphereGeometry(33.6,48,32),new T.ShaderMaterial({uniforms:{color:{value:new T.Color(0x6f91ff)}},vertexShader:'varying vec3 n;varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',fragmentShader:'varying vec3 n;varying vec3 v;uniform vec3 color;void main(){float a=pow(1.-abs(dot(n,v)),4.);gl_FragColor=vec4(color,a*.52);}',transparent:true,depthWrite:false,blending:T.AdditiveBlending}));planet.add(atmosphere);
 const ringsTex=canvasTexture(512,16,c=>{for(let x=0;x<512;x++){const t=x/512,b=.28+.55*rand(),a=t<.07||t>.95?.08:((t>.51&&t<.56)?0:b);c.fillStyle=`rgba(165,189,227,${a})`;c.fillRect(x,0,1,16);}});
 const ringGeo=new T.RingGeometry(40,55,160,1);const uv=ringGeo.attributes.uv;const pos=ringGeo.attributes.position;for(let i=0;i<pos.count;i++){const r=Math.hypot(pos.getX(i),pos.getY(i));uv.setXY(i,(r-40)/15,.5);}uv.needsUpdate=true;
 const rings=new T.Mesh(ringGeo,new T.MeshBasicMaterial({map:ringsTex,transparent:true,side:T.DoubleSide,depthWrite:false,opacity:.66}));rings.rotation.x=.75;planet.add(rings);
 const moon=new T.Mesh(new T.SphereGeometry(6,24,16),new T.MeshStandardMaterial({color:0x8295bc,roughness:1}));moon.position.set(76,36,-125);root.add(moon);
 // Distant broken orbital highways, deliberately sparse so the driving line stays readable.
 for(let i=0;i<3;i++){const arc=new T.Mesh(new T.TorusGeometry(105+i*12,.14,4,120,Math.PI*.75),new T.MeshBasicMaterial({color:0x2b4263,transparent:true,opacity:.38}));arc.position.set(0,-35,-90);arc.rotation.set(.2+i*.18,.25,-.25);root.add(arc);}
 return{root,planet};
}
export function createLaunchPad(){
 const root=new T.Group();const metal=new T.MeshStandardMaterial({color:0x142338,metalness:.7,roughness:.38});
 const base=new T.Mesh(new T.CylinderGeometry(3.6,3.2,.35,80),metal);base.position.y=-.19;root.add(base);
 const top=new T.Mesh(new T.CylinderGeometry(3.35,3.35,.035,80),new T.MeshStandardMaterial({color:0x20314a,metalness:.68,roughness:.33}));top.position.y=.005;root.add(top);
 for(const [r,c,t]of [[3.43,0x46faff,.038],[3.57,0x24496c,.045],[2.92,0x557285,.012]] as const){const tor=new T.Mesh(new T.TorusGeometry(r,t,8,96),new T.MeshBasicMaterial({color:c}));tor.rotation.x=Math.PI/2;tor.position.y=.03;root.add(tor);}
 const marks=new T.InstancedMesh(new T.BoxGeometry(.055,.014,.28),new T.MeshBasicMaterial({color:0x9cc5d2}),60);const dummy=new T.Object3D();for(let i=0;i<60;i++){const a=i/60*Math.PI*2;dummy.position.set(Math.sin(a)*3.17,.035,Math.cos(a)*3.17);dummy.rotation.y=a;dummy.updateMatrix();marks.setMatrixAt(i,dummy.matrix);}root.add(marks);
 for(let i=0;i<3;i++){const line=new T.Mesh(new T.BoxGeometry(.07,.015,3.8),new T.MeshBasicMaterial({color:0x345572}));line.position.set((i-1)*.35,.03,0);root.add(line);}
 return root;
}
function floorTexture(arena:Arena){return canvasTexture(1024,1024,c=>{const rand=random(42);c.fillStyle=arena==='ice'?'#5c899d':arena==='crumble'?'#283043':'#202b3c';c.fillRect(0,0,1024,1024);for(let i=0;i<28000;i++){const n=Math.floor(rand()*50);c.fillStyle=`rgba(${110+n},${140+n},${160+n},${rand()*.055})`;c.fillRect(rand()*1024,rand()*1024,1+rand()*6,1+rand()*3);}c.strokeStyle=arena==='ice'?'rgba(188,242,255,.15)':'rgba(4,9,19,.7)';c.lineWidth=4;for(let i=0;i<16;i++){c.beginPath();c.moveTo(i*64,0);c.lineTo(i*64,1024);c.stroke();c.beginPath();c.moveTo(0,i*64);c.lineTo(1024,i*64);c.stroke();}c.lineWidth=1;c.strokeStyle='rgba(143,187,207,.18)';for(let i=0;i<16;i++){c.beginPath();c.moveTo(i*64+4,0);c.lineTo(i*64+4,1024);c.stroke();}if(arena==='ice'){c.strokeStyle='rgba(223,251,255,.24)';c.lineWidth=1;for(let i=0;i<25;i++){let x=rand()*1024,y=rand()*1024;c.beginPath();c.moveTo(x,y);for(let j=0;j<5;j++){x+=rand()*90-45;y+=rand()*60;c.lineTo(x,y);}c.stroke();}}});}
export function createArena(arena:Arena,walls:boolean,outer:number,inner:number){
 const root=new T.Group();const tex=floorTexture(arena);tex.anisotropy=8;
 const g=new T.RingGeometry(inner,outer,160,1);g.rotateX(-Math.PI/2);const pos=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)/(outer*2)+.5,pos.getZ(i)/(outer*2)+.5);
 const floor=new T.Mesh(g,new T.MeshStandardMaterial({map:tex,color:arena==='ice'?0xd2f6ff:0xc6d3e7,roughness:arena==='ice'?.24:.83,metalness:arena==='ice'?.48:.33}));floor.receiveShadow=true;root.add(floor);
 const edgeMat=new T.MeshStandardMaterial({color:0x142032,roughness:.78,metalness:.4});
 for(const r of [outer,...(inner?[inner]:[])]){
 const side=new T.Mesh(new T.CylinderGeometry(r,r,.85,160,1,true),edgeMat);side.position.y=-.43;root.add(side);
 for(const y of [.035,-.6]){const ring=new T.Mesh(new T.TorusGeometry(r,y===.035?.08:.045,5,160),new T.MeshBasicMaterial({color:arena==='lava'?0xff6a30:arena==='ice'?0x6eefff:0xffda37}));ring.rotation.x=Math.PI/2;ring.position.y=y;root.add(ring);}
 const count=Math.floor(r*1.8);const markers=new T.InstancedMesh(new T.BoxGeometry(.64,.025,.25),new T.MeshBasicMaterial({color:arena==='lava'?0xffb850:arena==='ice'?0xe0ffff:0xffda37}),count);const d=new T.Object3D();for(let i=0;i<count;i++){const a=i/count*Math.PI*2;d.position.set(Math.sin(a)*(r+(r===outer?-.55:.55)),.035,Math.cos(a)*(r+(r===outer?-.55:.55)));d.rotation.y=a+.45;d.updateMatrix();markers.setMatrixAt(i,d.matrix);}root.add(markers);
 if(walls){const rail=new T.Mesh(new T.CylinderGeometry(r,r,1.1,160,1,true),new T.MeshStandardMaterial({color:0x264158,transparent:true,opacity:.75,side:T.DoubleSide,metalness:.6,roughness:.4}));rail.position.y=.55;root.add(rail);const railTop=new T.Mesh(new T.TorusGeometry(r,.10,6,160),new T.MeshBasicMaterial({color:0x6ceaff}));railTop.rotation.x=Math.PI/2;railTop.position.y=1.1;root.add(railTop);const posts=new T.InstancedMesh(new T.BoxGeometry(.18,1.2,.18),edgeMat,count);for(let i=0;i<count;i++){const a=i/count*Math.PI*2;d.position.set(Math.sin(a)*r,.6,Math.cos(a)*r);d.rotation.y=a;d.updateMatrix();posts.setMatrixAt(i,d.matrix);}root.add(posts);}
 }
 // Lane orbits and directional chevrons create scale without obscuring the cars.
 const laneMat=new T.MeshBasicMaterial({color:arena==='ice'?0xcdf5ff:0x597388,transparent:true,opacity:.23,side:T.DoubleSide});
 for(const r of [inner+5,(inner+outer)/2,outer-5]){const ring=new T.Mesh(new T.RingGeometry(r-.035,r+.035,160),laneMat);ring.rotation.x=-Math.PI/2;ring.position.y=.013;root.add(ring);}
 const arrowShape=new T.Shape();arrowShape.moveTo(-.7,-.6);arrowShape.lineTo(0,.1);arrowShape.lineTo(.7,-.6);arrowShape.lineTo(.7,0);arrowShape.lineTo(0,.7);arrowShape.lineTo(-.7,0);arrowShape.closePath();const arrowGeo=new T.ShapeGeometry(arrowShape);arrowGeo.rotateX(-Math.PI/2);const arrows=new T.InstancedMesh(arrowGeo,new T.MeshBasicMaterial({color:arena==='ice'?0xceedff:0x799bad,transparent:true,opacity:.43,side:T.DoubleSide}),24);const d=new T.Object3D();for(let i=0;i<24;i++){const a=i/24*Math.PI*2;d.position.set(Math.sin(a)*(inner+outer)/2,.022,Math.cos(a)*(inner+outer)/2);d.rotation.y=a+Math.PI/2;d.updateMatrix();arrows.setMatrixAt(i,d.matrix);}root.add(arrows);
 // Suspended rock islands below the circuit anchor it in the space setting.
 const rocks=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({color:arena==='ice'?0x31465c:0x1a2334,roughness:.9}),32);const rand=random(72);for(let i=0;i<32;i++){const a=i/32*Math.PI*2,r=outer+5+rand()*20;d.position.set(Math.sin(a)*r,-6-rand()*15,Math.cos(a)*r);d.scale.set(1+rand()*4,1+rand()*6,1+rand()*4);d.rotation.set(rand(),rand(),rand());d.updateMatrix();rocks.setMatrixAt(i,d.matrix);}root.add(rocks);
 let lava:T.Mesh|null=null;
 if(arena==='lava'){
 const m=new T.ShaderMaterial({uniforms:{time:{value:0}},vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 p;uniform float time;void main(){vec2 q=p*.24;float n=sin(q.x*2.+sin(q.y*2.+time*.2))+sin(q.y*3.+sin(q.x*3.-time*.14));float veins=pow(max(0.,1.-abs(n)),9.);vec3 c=mix(vec3(.29,.025,.035),vec3(1.,.32,.035),veins);c+=vec3(.18,.025,0.)*(sin(q.x+q.y)+1.);gl_FragColor=vec4(c,1.);}',side:T.DoubleSide});lava=new T.Mesh(new T.CircleGeometry(10.9,96),m);lava.rotation.x=-Math.PI/2;lava.position.y=-2;root.add(lava);
 const glow=new T.Mesh(new T.CircleGeometry(11.2,80),new T.MeshBasicMaterial({color:0xff5522,transparent:true,opacity:.12,side:T.DoubleSide,depthWrite:false}));glow.rotation.x=-Math.PI/2;glow.position.y=-.9;root.add(glow);
 }
 return{root,lava};
}
