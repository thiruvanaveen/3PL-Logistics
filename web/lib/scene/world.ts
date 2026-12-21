// @ts-nocheck  (static yard geometry, ported from the prototype)
import * as THREE from 'three';
import { mk } from './materials';
import { bx, cyl, flat, canvasTex, fontStack } from './primitives';
import { makeCrate, crateMats, makeWorker } from './models';
import { DOCK_X, R, DZ, ZL, ZF, ZC, WALL, XS, RW, CW, BZ0, BZ1, BX } from '../../../shared/constants';

export interface World {
  world: THREE.Group;
  doors: { grp: THREE.Group; lamp: THREE.Mesh }[];
  boom: { pv: THREE.Group | null };
  pins: { g: THREE.Group; y: number; ph: number }[];
  workers: { m: THREE.Group; x: number; z0: number; z1: number; t: number }[];
  roofDraw: (code: string) => void;
}

export function buildWorld(scene: THREE.Scene): World {
  var world = new THREE.Group(); scene.add(world);

// ground and road network
flat(world,500,500,'bg',0,-0.02,0);
flat(world,44,13.2,'asphalt',0,0.02,13.3);              // yard apron in front of the docks
flat(world,260,2.6,'apron',0,0.015,ZC+RW/2+1.3);         // pavement south of the main street
flat(world,260,RW,'asphalt',0,0.02,ZC);                  // main street
XS.forEach(function(xs){
  flat(world,2.6,230,'apron',xs-CW/2-1.3,0.015,20);flat(world,2.6,230,'apron',xs+CW/2+1.3,0.015,20);
  flat(world,CW,230,'asphalt',xs,0.02,20);                // cross street
});
function mark(w,d,key,x,z){bx(world,w,0.02,d,key,x,0.045,z,true);}
function nearX(x,m){return XS.some(function(xs){return Math.abs(x-xs)<CW/2+m})}
function nearZ(z,m){return z>ZC-RW/2-m&&z<ZC+RW/2+m}
for(var mx=-124;mx<=124;mx+=3.6){if(!nearX(mx,1.4))mark(2.2,0.2,'bay',mx,ZC);}            // main street centre dashes
[[-130,XS[0]-CW/2-0.7],[XS[0]+CW/2+0.7,XS[1]-CW/2-0.7],[XS[1]+CW/2+0.7,130]].forEach(function(r){
  [ZC-RW/2+0.5,ZC+RW/2-0.5].forEach(function(z){mark(r[1]-r[0],0.18,'paint',(r[0]+r[1])/2,z);});   // edge lines
});
XS.forEach(function(xs){
  for(var mz=-96;mz<=136;mz+=3.6){if(!nearZ(mz,1.4))mark(0.2,2.2,'bay',xs,mz);}
  [[-96,BZ0-1.2],[BZ1+1.2,136]].forEach(function(r){[xs-CW/2+0.5,xs+CW/2-0.5].forEach(function(x){mark(0.18,r[1]-r[0],'paint',x,(r[0]+r[1])/2);});});
  for(var k=-3;k<=3;k++){mark(0.8,2.6,'paint',xs+k*1.5,BZ0-1.9);mark(0.8,2.6,'paint',xs+k*1.5,BZ1+1.9);}   // zebra crossings
  mark(CW/2-0.4,0.35,'paint',xs-CW/4,BZ0-4.3);mark(CW/2-0.4,0.35,'paint',xs+CW/4,BZ1+4.3);                  // stop lines
});
// grass patches
flat(world,16,12,'grass',-26,0.03,-4);flat(world,18,12,'grass',30,0.03,4);flat(world,14,10,'grass',-26,0.03,44);flat(world,16,12,'grass',30,0.03,46);
// bays
DOCK_X.forEach(function(x){
  var y=0.05;
  bx(world,0.22,0.02,13.2,'bay',x-2.1,y,13.9,true);bx(world,0.22,0.02,13.2,'bay',x+2.1,y,13.9,true);bx(world,4.4,0.02,0.22,'bay',x,y,20.5,true);
});

// warehouse
var wh=new THREE.Group();world.add(wh);
bx(wh,30,6.5,14,'wallWhite',0,3.25,0);
bx(wh,30.3,1.5,14.3,'roof',0,5.8,0);
bx(wh,0.2,6.6,14.1,'roofDark',15.05,3.3,0);bx(wh,0.2,6.6,14.1,'roofDark',-15.05,3.3,0);bx(wh,30.2,6.6,0.2,'roofDark',0,3.3,-7.05);
var th=Math.atan2(2.5,7.7),slabL=Math.hypot(7.7,2.5)+0.3;
function slab(sign){
  var g=new THREE.Group();g.position.set(0,7.65,sign*3.85);g.rotation.x=-sign*th;
  var m=new THREE.Mesh(new THREE.BoxGeometry(31,0.25,slabL),mk(sign>0?'roof':'roofDark'));m.castShadow=true;m.receiveShadow=true;g.add(m);
  for(var i=-14;i<=14;i+=1){var rb=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.1,slabL-0.2),mk('roofDark'));rb.position.set(i+0.5,0.17,0);rb.receiveShadow=true;g.add(rb);}
  wh.add(g);return g;
}
var roofFront=slab(1);slab(-1);
bx(wh,31,0.3,0.4,'wallWhite',0,9.0,0);
function gable(x){
  var sh=new THREE.Shape();sh.moveTo(-7.2,0);sh.lineTo(7.2,0);sh.lineTo(0,2.5);sh.lineTo(-7.2,0);
  var g=new THREE.Mesh(new THREE.ShapeGeometry(sh),mk('roofDark'));g.material.side=THREE.DoubleSide;g.rotation.y=Math.PI/2;g.position.set(x,6.5,0);wh.add(g);
}
gable(15.1);gable(-15.1);
// roof logo (label follows the selected site)
var roofTex=canvasTex(512,256,function(){});
function roofDraw(code){
  var c=roofTex.image,g=c.getContext('2d');g.clearRect(0,0,512,256);
  g.fillStyle='#ffffff';g.beginPath();g.ellipse(256,128,250,122,0,0,Math.PI*2);g.fill();
  g.fillStyle='#1B3DB8';g.font=fontStack(700,92);g.textAlign='center';g.textBaseline='middle';g.fillText(code,256,132);roofTex.needsUpdate=true;
}
roofDraw('WH-01');
(function(){var m=new THREE.Mesh(new THREE.PlaneGeometry(9,4.5),new THREE.MeshBasicMaterial({map:roofTex,transparent:true}));
  m.rotation.x=-Math.PI/2;m.position.set(0,0.2,0.2);roofFront.add(m);})();
// corrugated walls
(function(){
  for(var x=-14.6;x<=14.7;x+=0.75){var hit=DOCK_X.some(function(d){return Math.abs(x-d)<2.7});if(!hit)bx(wh,0.14,5.9,0.1,'wallShade',x,3.2,WALL+0.06,true);}
  bx(wh,30.1,1.0,0.14,'roof',0,0.5,WALL+0.05,true);
  for(var z=-6.6;z<=6.7;z+=0.8){bx(wh,0.1,5.9,0.14,'wallShade',15.1,3.2,z,true);bx(wh,0.1,5.9,0.14,'wallShade',-15.1,3.2,z,true);}
})();
// wing
var wing=new THREE.Group();world.add(wing);
bx(wing,16,4.6,10,'wallWhite',9,2.3,-12);
bx(wing,16.2,0.9,10.2,'roofDark',9,4.15,-12);
(function(){
  var t2=Math.atan2(2.0,5.2);
  [1,-1].forEach(function(s){var g=new THREE.Group();g.position.set(9+s*2.6,5.6,-12);g.rotation.z=s>0?-t2:t2;
    var m=new THREE.Mesh(new THREE.BoxGeometry(5.8,0.25,10.6),mk(s>0?'roof':'roofDark'));m.castShadow=true;g.add(m);wing.add(g);});
})();
// dock doors
var doors=[];
DOCK_X.forEach(function(x,i){
  bx(wh,4.7,4.9,0.35,'roofDark',x,2.45,WALL+0.05);
  bx(wh,4.1,4.4,0.2,'doorDark',x,2.2,WALL+0.1);
  var dg=new THREE.Group();dg.position.set(x,4.5,WALL+0.3);wh.add(dg);
  var pn=new THREE.Mesh(new THREE.BoxGeometry(4.1,4.4,0.18),mk('doorPanel'));pn.position.y=-2.2;pn.castShadow=true;dg.add(pn);
  for(var k=1;k<9;k++){var sl=new THREE.Mesh(new THREE.BoxGeometry(4.1,0.06,0.22),mk('wallShade'));sl.position.y=-k*0.49;dg.add(sl);}
  var sign=new THREE.Mesh(new THREE.PlaneGeometry(1.5,0.75),new THREE.MeshBasicMaterial({map:canvasTex(128,64,function(g,w,h){g.fillStyle='#1B3DB8';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.font=fontStack(700,40);g.textAlign='center';g.textBaseline='middle';g.fillText('D'+(i+1),w/2,h/2+2);})}));
  sign.position.set(x,5.5,WALL+0.28);wh.add(sign);
  var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.2,12,12),new THREE.MeshBasicMaterial({color:0xE5484D}));lamp.position.set(x+2.9,3.6,WALL+0.3);wh.add(lamp);
  doors.push({grp:dg,lamp:lamp,open:0,target:0});
});

// container
(function(){
  var g=new THREE.Group();world.add(g);
  bx(g,14,2.9,2.9,'container',-27,1.45,12);
  var t=canvasTex(512,128,function(c,w,h){c.fillStyle='rgba(0,0,0,0)';c.clearRect(0,0,w,h);c.fillStyle='#fff';c.font=fontStack(700,52);c.textAlign='center';c.textBaseline='middle';c.fillText('CARGO LINE',w/2,h/2);});
  [1,-1].forEach(function(s){var p=new THREE.Mesh(new THREE.PlaneGeometry(9,2.2),new THREE.MeshBasicMaterial({map:t,transparent:true}));p.position.set(-27,1.5,12+s*1.46);if(s<0)p.rotation.y=Math.PI;g.add(p);});
  for(var i=-6;i<=6;i++){bx(g,0.12,2.7,3.0,'containerDark',-27+i*1.0,1.45,12,true);}
})();

// rack with pallets (right of docks)
(function(){
  var g=new THREE.Group();world.add(g);var x0=19.5,z0=9.5;
  [[0,0],[6,0],[0,2],[6,2]].forEach(function(p){bx(g,0.25,5,0.25,'rack',x0+p[0],2.5,z0+p[1]);});
  [1.4,2.9,4.4].forEach(function(y){bx(g,6.4,0.2,2.4,'roofDark',x0+3,y,z0+1);});
  [1.5,3.0,4.5].forEach(function(y,li){for(var i=0;i<5;i++){if(li===2&&i===0)continue;
    bx(g,1.0,1.0,1.0,crateMats(),x0+0.7+i*1.15,y+0.6,z0+1);}});
})();

// trees, lights
function tree(x,z,s){
  var g=new THREE.Group();g.position.set(x,0,z);g.scale.setScalar(s||1);world.add(g);
  cyl(g,0.25,0.35,2.4,8,'trunk',0,1.2,0);
  var a=new THREE.Mesh(new THREE.IcosahedronGeometry(2.1,1),mk('treeB'));a.position.set(0.5,3.9,0.2);a.castShadow=true;g.add(a);
  var b=new THREE.Mesh(new THREE.IcosahedronGeometry(2.0,1),mk('treeA'));b.position.set(-0.3,4.3,-0.2);b.castShadow=true;g.add(b);
}
[[-33,-2],[-24,-8],[24,-3],[34,6],[-30,44],[34,46],[28,-9],[-20,-14],[-26,50],[24,48]].forEach(function(p){tree(p[0],p[1],0.9+Math.random()*0.4)});
function lamp(x,z){
  var g=new THREE.Group();g.position.set(x,0,z);world.add(g);
  cyl(g,0.1,0.14,6.5,8,'pole',0,3.25,0);bx(g,1.8,0.12,0.12,'pole',0.8,6.5,0);
  var l=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.12,0.3),new THREE.MeshBasicMaterial({color:0xffffff}));l.position.set(1.6,6.42,0);g.add(l);
}
lamp(-17,12);[-30,-12,8,28].forEach(function(x){lamp(x,ZC+RW/2+2.2)});

var workers=[];
[{x:-17,z0:9,z1:19,ph:0},{x:18.2,z0:10,z1:20,ph:1.7},{x:-12.5,z0:8,z1:17,ph:3},{x:27.8,z0:13,z1:19,ph:.8}].forEach(function(w){
  var m=makeWorker();world.add(m);workers.push({m:m,x:w.x,z0:w.z0,z1:w.z1,t:w.ph});
});

var boom={pv:null,open:0};
(function(){
  var g=new THREE.Group();g.position.set(BX,0,ZL-4.2);world.add(g);
  bx(g,2.6,2.7,2.2,'wallWhite',0,1.35,0);bx(g,3.1,0.3,2.7,'roof',0,2.85,0);bx(g,1.8,0.9,0.1,'glass',0,1.8,1.12,true);bx(g,0.5,1.2,0.5,'roofDark',0,0.6,2.2);
  var pv=new THREE.Group();pv.position.set(0,1.15,2.2);g.add(pv);boom.pv=pv;
  for(var i=0;i<6;i++){bx(pv,0.22,0.22,0.74,i%2?'paint':'carA',0,0,0.37+i*0.74,true);}
  var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.16,10,10),new THREE.MeshBasicMaterial({color:0x2FD0A0}));lamp.position.set(0,2.5,0.8);lamp.visible=false;g.add(lamp);
})();
function zone(x,z,w,d){[[0,-d/2,w,0.16],[0,d/2,w,0.16],[-w/2,0,0.16,d],[w/2,0,0.16,d]].forEach(function(e){mark(e[2],e[3],'bay',x+e[0],z+e[1]);});}
function crateStack(x,z,nx,nz,sp){for(var i=0;i<nx;i++)for(var j=0;j<nz;j++){var c=makeCrate();c.position.set(x+(i-(nx-1)/2)*sp,0,z+(j-(nz-1)/2)*sp);c.rotation.y=(i*7+j*3)%5*0.08;world.add(c);}}
zone(-21,4.5,7.5,5.5);crateStack(-21,4.5,3,2,1.9);
zone(22,2.5,6.5,5);crateStack(22,2.5,2,2,2.0);
var wm=mk('wrap');wm.transparent=true;wm.opacity=0.84;
[[27.5,3.2],[29.7,3.2],[27.5,5.6]].forEach(function(p){
  var g=new THREE.Group();g.position.set(p[0],0,p[1]);world.add(g);
  bx(g,1.5,0.16,1.5,'wood',0,0.08,0);bx(g,1.35,1.9,1.35,wm,0,1.15,0);bx(g,1.4,0.35,1.4,'roof',0,1.8,0,true);
});
var pins=[];
function addPin(x,z,y,ph){
  var g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  var m=new THREE.MeshLambertMaterial({color:0x2F5BE8,emissive:0x1B2F9A});
  var cone=new THREE.Mesh(new THREE.ConeGeometry(0.62,1.5,20),m);cone.rotation.x=Math.PI;cone.position.y=0.75;g.add(cone);
  var ball=new THREE.Mesh(new THREE.SphereGeometry(0.78,20,16),m);ball.position.y=1.9;ball.castShadow=true;g.add(ball);
  var dot=new THREE.Mesh(new THREE.SphereGeometry(0.28,12,10),new THREE.MeshBasicMaterial({color:0xffffff}));dot.position.set(0,1.9,0);g.add(dot);
  pins.push({g:g,y:y,ph:ph});
}
addPin(-21,4.5,2.6,0);addPin(22,2.5,2.6,1.7);addPin(22.5,10.5,6.4,3.1);

  return { world, doors, boom, pins, workers, roofDraw };
}
