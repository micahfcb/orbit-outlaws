import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CYAN=0x46faff;
const PALETTE=[0x46faff,0xff466e,0xffda37,0xa78bff,0x65ffad,0xff9446,0xf178ee,0xe5f6ff];
function decalTexture(id:number,color:string){
 const c=document.createElement('canvas');c.width=512;c.height=512;const x=c.getContext('2d')!;
 x.clearRect(0,0,512,512);x.fillStyle='#07152c';x.beginPath();x.moveTo(75,30);x.lineTo(450,30);x.lineTo(410,460);x.lineTo(45,460);x.closePath();x.fill();
 x.strokeStyle=color;x.lineWidth=15;x.stroke();x.fillStyle='#f5faff';x.font='italic 900 225px Arial';x.textAlign='center';x.fillText(String(id+1).padStart(2,'0'),252,290);
 x.fillStyle=color;x.fillRect(110,335,280,13);x.font='bold 42px Arial';x.fillText(id===0?'NOVA':'ORBIT',250,408);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
function panelShape(points:number[][],depth:number){const s=new T.Shape();s.moveTo(points[0][0],-points[0][1]);for(const p of points.slice(1))s.lineTo(p[0],-p[1]);s.closePath();const g=new T.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:.09,bevelSize:.09,bevelSegments:2,steps:1});g.rotateX(-Math.PI/2);return g;}
export type Racer={root:T.Group;flames:T.Mesh[];shield:T.Mesh;halo:T.Mesh;engine:T.MeshStandardMaterial;materials:(T.MeshStandardMaterial|T.MeshBasicMaterial)[];wreck:T.Group;fin:T.Mesh;};
export function buildCar(id:number,team:number,teams:boolean,hero=false):Racer{
 const root=new T.Group();const buckets=new Map<T.Material,T.BufferGeometry[]>();
 const accent=teams?(team===0?CYAN:0xff466e):PALETTE[team%PALETTE.length];
 const paint=new T.MeshStandardMaterial({color:id===0?0xeef8ff:accent,metalness:.46,roughness:.27});
 const trim=new T.MeshStandardMaterial({color:accent,metalness:.52,roughness:.25});
 const dark=new T.MeshStandardMaterial({color:0x101a2b,metalness:.6,roughness:.37});
 const rubber=new T.MeshStandardMaterial({color:0x080e1b,roughness:.88,metalness:.1});
 const steel=new T.MeshStandardMaterial({color:0x9cb3c4,metalness:.82,roughness:.26});
 const glass=new T.MeshStandardMaterial({color:0x092e4c,emissive:0x0a516c,emissiveIntensity:.34,roughness:.12,metalness:.8});
 const engine=new T.MeshStandardMaterial({color:accent,emissive:accent,emissiveIntensity:3,roughness:.23,metalness:.35});
 const light=new T.MeshStandardMaterial({color:0xe1ffff,emissive:0x9cffff,emissiveIntensity:4});
 function add(g:T.BufferGeometry,m:T.Material,x=0,y=0,z=0,rx=0,ry=0,rz=0){g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z);const a=buckets.get(m)||[];a.push(g.index?g.toNonIndexed():g);buckets.set(m,a);}
 const box=(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,rz=0)=>add(new T.BoxGeometry(w,h,d),m,x,y,z,0,0,rz);
 const cyl=(m:T.Material,x:number,y:number,z:number,r:number,l:number,axis:'x'|'z'|'y'='z',r2=r)=>add(new T.CylinderGeometry(r2,r,l,hero?32:16),m,x,y,z,axis==='z'?Math.PI/2:0,0,axis==='x'?Math.PI/2:0);
 const tor=(m:T.Material,x:number,y:number,z:number,r:number,t:number,axis:'x'|'y'|'z'='z')=>add(new T.TorusGeometry(r,t,hero?8:5,hero?40:24),m,x,y,z,axis==='y'?Math.PI/2:0,axis==='x'?Math.PI/2:0);
 // A real wraparound rubber bumper surrounds the sculpted composite chassis.
 const hull=[[-.99,-1.77],[.99,-1.77],[1.35,-1.1],[1.34,1.15],[.97,1.65],[-.97,1.65],[-1.34,1.15],[-1.35,-1.1]];
 add(panelShape(hull,.32),rubber,0,.3,0);add(panelShape(hull.map(([x,z])=>[x*.96,z*.96]),.085),steel,0,.63,0);
 add(panelShape(hull.map(([x,z])=>[x*.94,z*.94]),.12),dark,0,.71,0);
 add(panelShape([[-.85,-1.62],[.85,-1.62],[1.12,-.8],[.89,.5],[-.89,.5],[-1.12,-.8]],.31),paint,0,.8,0);
 box(trim,0,1.225,-1.02,.27,.02,1.2);box(dark,0,1.24,-1.03,.075,.012,1.15);
 // Exposed front reactor: this is the vulnerable nose, framed by twin lights.
 box(dark,0,.91,-1.73,1.23,.47,.22);cyl(steel,0,.98,-1.87,.28,.12);tor(engine,0,.98,-1.96,.2,.055);cyl(dark,0,.98,-1.94,.145,.04);
 for(const side of [-1,1]){
 box(light,side*.86,1.02,-1.72,.37,.1,.065);box(trim,side*1.09,.64,-1.14,.13,.045,.52);
 // Four visible tires, alloy hubs and inset neon center caps.
 for(const z of [-.94,1.04]){cyl(rubber,side*1.23,.51,z,.44,.4,'x');cyl(steel,side*1.45,.51,z,.285,.045,'x');cyl(dark,side*1.48,.51,z,.215,.055,'x');cyl(trim,side*1.515,.51,z,.09,.055,'x');for(let j=0;j<5;j++){const a=j*Math.PI*2/5;box(steel,side*1.52,.51+Math.cos(a)*.135,z+Math.sin(a)*.135,.025,.065,.09,a);}}
 // Rear-mounted rocket turbines have concentric rings, nozzle vanes and hot cores.
 cyl(dark,side*.83,1.08,1.1,.42,1.35);cyl(paint,side*.83,1.08,.94,.43,.74);cyl(steel,side*.83,1.08,1.62,.37,.24);tor(engine,side*.83,1.08,1.77,.29,.057);cyl(dark,side*.83,1.08,1.78,.235,.03);cyl(engine,side*.83,1.08,1.8,.12,.035);
 for(let j=0;j<8;j++){const a=j*Math.PI/4;box(steel,side*.83+Math.sin(a)*.34,1.08+Math.cos(a)*.34,1.68,.045,.05,.22,a);}
 // Sidepods and cooling gills.
 box(paint,side*1.05,1.05,.1,.38,.34,.84);for(let j=0;j<4;j++)box(dark,side*1.258,1.12,-.18+j*.14,.035,.12,.075);
 box(trim,side*1.1,1.29,.24,.22,.055,.72);
 // Rear aero struts and split wings.
 box(steel,side*.91,1.55,1.04,.06,.55,.12);box(trim,side*.85,1.85,1.08,.81,.10,.47);box(dark,side*1.25,1.87,1.08,.045,.26,.5);
 }
 // Recessed open cockpit, seat and silver roll hoop.
 box(dark,0,1.19,.15,1.12,.3,1.18);box(rubber,0,1.36,.52,.57,.43,.21);box(trim,0,1.57,.51,.55,.13,.2);
 const wind=new T.SphereGeometry(1,hero?32:18,12,0,Math.PI*2,0,Math.PI*.53);wind.scale(.6,.45,.66);add(wind,glass,0,1.18,-.16);
 tor(steel,0,1.3,.51,.51,.045);box(dark,0,1.01,1.34,.54,.24,.43);
 // Pilot helmet visible through the cockpit, original comet crest.
 add(new T.SphereGeometry(.22,16,12),trim,0,1.58,.19);box(glass,0,1.58,-.015,.29,.10,.08);
 box(light,0,1.79,.19,.055,.02,.18);
 // Armor seams, fasteners, bumper segmentation, and titanium tow hooks.
 for(const x of [-.74,.74])for(const z of [-1.36,-.7])cyl(steel,x,1.23,z,.029,.015,'y');
 for(let j=0;j<7;j++)box(trim,-.9+j*.3,.5,-1.875,.16,.075,.018);
 tor(steel,0,.48,-1.94,.11,.025);box(dark,0,.84,1.7,.47,.16,.14);
 for(const [m,gs] of buckets){const geometry=mergeGeometries(gs);if(geometry){const mesh=new T.Mesh(geometry,m);mesh.castShadow=hero;mesh.receiveShadow=hero;root.add(mesh);}for(const g of gs)g.dispose();}
 const decal=decalTexture(id,new T.Color(accent).getStyle());const decalMat=new T.MeshStandardMaterial({map:decal,transparent:true,roughness:.4,polygonOffset:true,polygonOffsetFactor:-2});
 const badge=new T.Mesh(new T.PlaneGeometry(.57,.57),decalMat);badge.rotation.x=-Math.PI/2;badge.position.set(.48,1.23,-1);root.add(badge);
 for(const s of [-1,1]){const badge=new T.Mesh(new T.PlaneGeometry(.47,.47),decalMat);badge.rotation.y=s*Math.PI/2;badge.position.set(s*1.29,1.05,.2);root.add(badge);}
 const flames:T.Mesh[]=[];const flameMat=new T.MeshBasicMaterial({color:CYAN,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false});
 for(const s of [-1,1]){const flame=new T.Mesh(new T.ConeGeometry(.22,1.8,9,1,true),flameMat);flame.rotation.x=Math.PI/2;flame.position.set(s*.83,1.08,2.55);root.add(flame);flames.push(flame);const core=new T.Mesh(new T.ConeGeometry(.10,1.4,8),new T.MeshBasicMaterial({color:0xe6ffff}));core.rotation.x=Math.PI/2;core.position.set(s*.83,1.08,2.36);root.add(core);flames.push(core);}
 const shield=new T.Mesh(new T.SphereGeometry(2.05,24,16),new T.MeshBasicMaterial({color:accent,wireframe:true,transparent:true,opacity:.16,depthWrite:false}));shield.scale.y=.67;shield.position.y=.8;shield.visible=false;root.add(shield);
 const halo=new T.Mesh(new T.RingGeometry(1.7,1.77,48),new T.MeshBasicMaterial({color:accent,side:T.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));halo.rotation.x=-Math.PI/2;halo.position.y=.035;root.add(halo);
 // Damage is kept in a separate collection so a wreck gains torn metal and exposed fire.
 const wreck=new T.Group();wreck.visible=false;root.add(wreck);
 const scorch=new T.MeshBasicMaterial({color:0x090b12});for(let j=0;j<7;j++){const shard=new T.Mesh(new T.ConeGeometry(.11,.65,3),scorch);shard.position.set(Math.sin(j*9)*.9,1.17,Math.cos(j*6)*1.2);shard.rotation.set(j,.3,j*.2);wreck.add(shard);}
 const crackGeo=new T.BufferGeometry().setFromPoints([new T.Vector3(-.7,1.19,-1.5),new T.Vector3(-.3,1.2,-1.1),new T.Vector3(-.5,1.2,-.9),new T.Vector3(.1,1.2,-.6),new T.Vector3(.3,1.2,-.3)]);wreck.add(new T.Line(crackGeo,new T.LineBasicMaterial({color:0xff8a2c})));
 const fin=new T.Mesh(new T.BoxGeometry(.07,.56,.75),trim);fin.position.set(0,1.39,1.1);root.add(fin);
 const materials=[paint,trim,dark,rubber,steel,glass,engine,light,decalMat];
 return{root,flames,shield,halo,engine,materials,wreck,fin};
}
