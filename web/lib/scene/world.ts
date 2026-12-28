// @ts-nocheck  (static yard geometry)
import * as THREE from 'three';
import { mk } from './materials';
import { bx, cyl, flat, canvasTex, fontStack } from './primitives';
import { makeCrate, crateMats, makeWorker } from './models';
import { DOCK_X, R, DZ, ZL, ZF, ZC, WALL, XS, RW, CW, BZ0, BZ1, BX } from '../../../shared/constants';
import { YARD_THEMES } from './yards';
import { buildCity } from './city';

export interface World {
  world: THREE.Group;
  wh: THREE.Group;
  doors: { grp: THREE.Group; lamp: THREE.Mesh }[];
  boom: { pv: THREE.Group | null };
  pins: { g: THREE.Group; y: number; ph: number }[];
  /** Walkers pace between z0 and z1 along z at fixed x; with ax:'x' they pace along x at fixed z (stored in x). */
  workers: { m: THREE.Group; x: number; z0: number; z1: number; t: number; ax?: 'x' }[];
  crowd: { m: THREE.Group; ry: number; ph: number }[];
  roofDraw: (code: string) => void;
  /** Per-frame animation for the cosmetic city (LED screens, avenue traffic, pedestrians). */
  tick: (now: number) => void;
}

export function buildWorld(scene: THREE.Scene, siteIndex = 0): World {
  var world = new THREE.Group(); scene.add(world);
  var theme = YARD_THEMES[siteIndex] || YARD_THEMES[0];

// ground and road network
flat(world,500,500,'bg',0,-0.02,0);
flat(world,44,13.2,'asphalt',0,0.02,13.3);              // yard apron in front of the docks
flat(world,480,2.6,'apron',0,0.015,ZC+RW/2+1.3);         // pavement south of the main street
flat(world,480,RW,'asphalt',0,0.02,ZC);                  // main street (runs edge to edge)
XS.forEach(function(xs){
  flat(world,2.6,480,'apron',xs-CW/2-1.3,0.015,20);flat(world,2.6,480,'apron',xs+CW/2+1.3,0.015,20);
  flat(world,CW,480,'asphalt',xs,0.02,20);                // cross street (runs edge to edge)
});
function mark(w,d,key,x,z){bx(world,w,0.02,d,key,x,0.045,z,true);}
function nearX(x,m){return XS.some(function(xs){return Math.abs(x-xs)<CW/2+m})}
function nearZ(z,m){return z>ZC-RW/2-m&&z<ZC+RW/2+m}
for(var mx=-236;mx<=236;mx+=3.6){if(!nearX(mx,1.4))mark(2.2,0.2,'bay',mx,ZC);}            // main street centre dashes
[[-240,XS[0]-CW/2-0.7],[XS[0]+CW/2+0.7,XS[1]-CW/2-0.7],[XS[1]+CW/2+0.7,240]].forEach(function(r){
  [ZC-RW/2+0.5,ZC+RW/2-0.5].forEach(function(z){mark(r[1]-r[0],0.18,'paint',(r[0]+r[1])/2,z);});   // edge lines
});
XS.forEach(function(xs){
  for(var mz=-216;mz<=216;mz+=3.6){if(!nearZ(mz,1.4))mark(0.2,2.2,'bay',xs,mz);}
  [[-216,BZ0-1.2],[BZ1+1.2,216]].forEach(function(r){[xs-CW/2+0.5,xs+CW/2-0.5].forEach(function(x){mark(0.18,r[1]-r[0],'paint',x,(r[0]+r[1])/2);});});
  for(var k=-3;k<=3;k++){mark(0.8,2.6,'paint',xs+k*1.5,BZ0-1.9);mark(0.8,2.6,'paint',xs+k*1.5,BZ1+1.9);}   // zebra crossings
  mark(CW/2-0.4,0.35,'paint',xs-CW/4,BZ0-4.3);mark(CW/2-0.4,0.35,'paint',xs+CW/4,BZ1+4.3);                  // stop lines
});
// white directional lane arrows (cross streets)
var arrowTex=canvasTex(128,256,function(g,w,h){
  g.fillStyle='rgba(255,255,255,0.92)';
  g.beginPath();g.moveTo(w/2,14);g.lineTo(w-14,h*0.46);g.lineTo(w*0.66,h*0.46);g.lineTo(w*0.66,h-14);g.lineTo(w*0.34,h-14);g.lineTo(w*0.34,h*0.46);g.lineTo(14,h*0.46);g.closePath();g.fill();
});
function arrow(x,z,ry){
  var geo=new THREE.PlaneGeometry(1.6,3.2);geo.rotateX(-Math.PI/2);
  var m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:arrowTex,transparent:true}));
  m.position.set(x,0.05,z);m.rotation.y=ry;world.add(m);
}
XS.forEach(function(xs){arrow(xs-CW/4,BZ0-10,0);arrow(xs+CW/4,BZ1+10,Math.PI);});
// grass patches
flat(world,16,12,'grass',-26,0.03,-4);flat(world,18,12,'grass',30,0.03,4);flat(world,14,10,'grass',-26,0.03,44);flat(world,16,12,'grass',30,0.03,46);
// bays
DOCK_X.forEach(function(x){
  var y=0.05;
  bx(world,0.22,0.02,13.2,'bay',x-2.1,y,13.9,true);bx(world,0.22,0.02,13.2,'bay',x+2.1,y,13.9,true);bx(world,4.4,0.02,0.22,'bay',x,y,20.5,true);
});

// warehouse — overall footprint width varies per site (depth/height stay fixed so the roof-pitch trig below still lines up)
var BW=theme.buildingW,half=BW/2;
var wh=new THREE.Group();world.add(wh);
bx(wh,BW,6.5,14,'wallWhite',0,3.25,0);
bx(wh,BW+0.3,1.5,14.3,'roof',0,5.8,0);
bx(wh,0.2,6.6,14.1,'roofDark',half+0.05,3.3,0);bx(wh,0.2,6.6,14.1,'roofDark',-half-0.05,3.3,0);bx(wh,BW+0.2,6.6,0.2,'roofDark',0,3.3,-7.05);
var th=Math.atan2(2.5,7.7),slabL=Math.hypot(7.7,2.5)+0.3;
function slab(sign){
  var g=new THREE.Group();g.position.set(0,7.65,sign*3.85);g.rotation.x=-sign*th;
  var m=new THREE.Mesh(new THREE.BoxGeometry(BW+1,0.25,slabL),mk(sign>0?'roof':'roofDark'));m.castShadow=true;m.receiveShadow=true;g.add(m);
  for(var i=-(half-1);i<=half-1;i+=1){var rb=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.1,slabL-0.2),mk('roofDark'));rb.position.set(i+0.5,0.17,0);rb.receiveShadow=true;g.add(rb);}
  wh.add(g);return g;
}
var roofFront=slab(1);slab(-1);
bx(wh,BW+1,0.3,0.4,'wallWhite',0,9.0,0);
function gable(x){
  var sh=new THREE.Shape();sh.moveTo(-7.2,0);sh.lineTo(7.2,0);sh.lineTo(0,2.5);sh.lineTo(-7.2,0);
  var g=new THREE.Mesh(new THREE.ShapeGeometry(sh),mk('roofDark'));g.material.side=THREE.DoubleSide;g.rotation.y=Math.PI/2;g.position.set(x,6.5,0);wh.add(g);
}
gable(half+0.1);gable(-half-0.1);
// roof logo: circular badge with the Yardflow mark over the site code (label follows the selected site)
var roofTex=canvasTex(400,400,function(){});
function roofDraw(code){
  var c=roofTex.image,g=c.getContext('2d');g.clearRect(0,0,400,400);
  g.fillStyle='#ffffff';g.beginPath();g.arc(200,200,180,0,Math.PI*2);g.fill();
  // Yardflow mark: orange tile with two lanes merging into one arrow (same as the app logo)
  g.fillStyle='#F07A1A';g.beginPath();g.roundRect?g.roundRect(150,96,100,100,22):g.rect(150,96,100,100);g.fill();
  g.save();g.translate(160,106);g.scale(80/24,80/24);
  g.strokeStyle='#ffffff';g.lineWidth=2.4;g.lineCap='round';g.lineJoin='round';
  g.stroke(new Path2D('M6 3v3a6 6 0 0 0 6 6a6 6 0 0 0 6-6V3M12 12v9M8.5 17.5L12 21l3.5-3.5'));g.restore();
  g.fillStyle='#C25A0A';g.font=fontStack(700,54);g.textAlign='center';g.textBaseline='middle';g.fillText(code,200,260);
  roofTex.needsUpdate=true;
}
roofDraw('WH-01');
(function(){var m=new THREE.Mesh(new THREE.PlaneGeometry(6,6),new THREE.MeshBasicMaterial({map:roofTex,transparent:true}));
  m.rotation.x=-Math.PI/2;m.position.set(0,0.2,0.2);roofFront.add(m);})();
// corrugated walls
(function(){
  for(var x=-(half-0.4);x<=half-0.3;x+=0.75){var hit=DOCK_X.some(function(d){return Math.abs(x-d)<2.7});if(!hit)bx(wh,0.14,5.9,0.1,'wallShade',x,3.2,WALL+0.06,true);}
  bx(wh,BW+0.1,1.0,0.14,'roof',0,0.5,WALL+0.05,true);
  for(var z=-6.6;z<=6.7;z+=0.8){bx(wh,0.1,5.9,0.14,'wallShade',half+0.1,3.2,z,true);bx(wh,0.1,5.9,0.14,'wallShade',-half-0.1,3.2,z,true);}
})();
// blue corner posts on the dock building
[[half,7],[-half,7],[half,-7],[-half,-7]].forEach(function(p){bx(wh,0.45,6.5,0.45,'roof',p[0],3.25,p[1]);});
// taller blue section attached at the left end, ridge running front-to-back (WH-01 Millbrook Hub layout)
if(theme.hasWing){
  var LW=14,LD=16,LH=7.5,RISE=3,cx=-half-LW/2,cz=WALL-LD/2,front=WALL;
  bx(wh,LW,LH,LD,'roof',cx,LH/2,cz);
  var lt=Math.atan2(RISE,LW/2),lslab=Math.hypot(LW/2,RISE)+0.4;
  [1,-1].forEach(function(s){
    var g=new THREE.Group();g.position.set(cx+s*LW/4,LH+RISE/2+0.1,cz);g.rotation.z=s>0?-lt:lt;
    var m=new THREE.Mesh(new THREE.BoxGeometry(lslab,0.25,LD+0.8),mk(s>0?'roof':'roofDark'));m.castShadow=true;m.receiveShadow=true;g.add(m);
    for(var k=-LD/2;k<=LD/2;k+=1){var rb=new THREE.Mesh(new THREE.BoxGeometry(lslab-0.2,0.1,0.12),mk('roofDark'));rb.position.set(0,0.17,k);g.add(rb);}
    wh.add(g);
  });
  bx(wh,0.4,0.3,LD+0.8,'wallWhite',cx,LH+RISE+0.1,cz);
  [front+0.01,cz-LD/2-0.01].forEach(function(z){
    var sh=new THREE.Shape();sh.moveTo(-LW/2,0);sh.lineTo(LW/2,0);sh.lineTo(0,RISE);sh.lineTo(-LW/2,0);
    var gm=new THREE.Mesh(new THREE.ShapeGeometry(sh),mk('roof'));gm.material.side=THREE.DoubleSide;gm.position.set(cx,LH,z);wh.add(gm);
  });
  // corrugation, white roll-up door on the front gable end, side window
  var dx=cx+2;
  for(var x=cx-LW/2+0.4;x<=cx+LW/2-0.4;x+=0.8){if(Math.abs(x-dx)>2.5)bx(wh,0.12,LH-0.4,0.1,'roofDark',x,LH/2,front+0.06,true);}
  for(var z=cz-LD/2+0.4;z<=front-0.4;z+=0.8){bx(wh,0.1,LH-0.4,0.12,'roofDark',cx-LW/2-0.06,LH/2,z,true);}
  bx(wh,4.6,4.8,0.2,'wallShade',dx,2.4,front+0.08);
  bx(wh,4.2,4.4,0.16,'doorPanel',dx,2.2,front+0.16);
  for(var k=1;k<9;k++){bx(wh,4.2,0.06,0.2,'wallShade',dx,k*0.49,front+0.2,true);}
  bx(wh,0.12,1.1,1.8,'glass',cx-LW/2-0.08,4.6,cz+3,true);
  // rooftop units on the left slope
  [[-3.2,-2.5,1.7],[-3.2,1.2,1.2]].forEach(function(u){
    var y=LH+RISE*(1-Math.abs(u[0])/(LW/2));
    bx(wh,u[2],0.9,u[2],'wallWhite',cx+u[0],y+0.35,cz+u[1]);
  });
  // forklift chargers on green pads beside the section
  [0,1,2].forEach(function(i){
    var px=cx-LW/2-3.6,pz=cz-4+i*3.4;
    bx(world,2.6,0.04,2.4,'grass',px,0.04,pz,true);
    bx(world,0.5,1.5,0.4,'wallWhite',px-0.8,0.75,pz);bx(world,0.36,0.3,0.06,'glass',px-0.8,1.2,pz+0.22,true);
  });
}
// dock doors
var doors=[];
DOCK_X.forEach(function(x,i){
  bx(wh,4.7,4.9,0.35,'roofDark',x,2.45,WALL+0.05);
  bx(wh,4.1,4.4,0.2,'doorDark',x,2.2,WALL+0.1);
  var dg=new THREE.Group();dg.position.set(x,4.5,WALL+0.3);wh.add(dg);
  var pn=new THREE.Mesh(new THREE.BoxGeometry(4.1,4.4,0.18),mk('doorPanel'));pn.position.y=-2.2;pn.castShadow=true;dg.add(pn);
  for(var k=1;k<9;k++){var sl=new THREE.Mesh(new THREE.BoxGeometry(4.1,0.06,0.22),mk('wallShade'));sl.position.y=-k*0.49;dg.add(sl);}
  var sign=new THREE.Mesh(new THREE.PlaneGeometry(1.5,0.75),new THREE.MeshBasicMaterial({map:canvasTex(128,64,function(g,w,h){g.fillStyle='#C25A0A';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.font=fontStack(700,40);g.textAlign='center';g.textBaseline='middle';g.fillText('D'+(i+1),w/2,h/2+2);})}));
  sign.position.set(x,5.5,WALL+0.28);wh.add(sign);
  var lamp=new THREE.Mesh(new THREE.SphereGeometry(0.2,12,12),new THREE.MeshBasicMaterial({color:0xE5484D}));lamp.position.set(x+2.9,3.6,WALL+0.3);wh.add(lamp);
  doors.push({grp:dg,lamp:lamp,open:0,target:0});
});

// container(s) — count/position/colour/label vary per site
theme.containers.forEach(function(cs){
  var g=new THREE.Group();g.position.set(cs.x,0,cs.z);g.rotation.y=cs.rotY||0;world.add(g);
  var mat=new THREE.MeshLambertMaterial({color:cs.color}),matDark=new THREE.MeshLambertMaterial({color:cs.colorDark});
  bx(g,14,2.9,2.9,mat,0,1.45,0);
  var t=canvasTex(512,128,function(c,w,h){c.fillStyle='rgba(0,0,0,0)';c.clearRect(0,0,w,h);c.fillStyle='#fff';c.font=fontStack(700,52);c.textAlign='center';c.textBaseline='middle';c.fillText(cs.label,w/2,h/2);});
  [1,-1].forEach(function(s){var p=new THREE.Mesh(new THREE.PlaneGeometry(9,2.2),new THREE.MeshBasicMaterial({map:t,transparent:true}));p.position.set(0,1.5,s*1.46);if(s<0)p.rotation.y=Math.PI;g.add(p);});
  for(var i=-6;i<=6;i++){bx(g,0.12,2.7,3.0,matDark,i*1.0,1.45,0,true);}
});

// distant skyline (purely cosmetic backdrop, varies per site)
(function(){
  var g=new THREE.Group();world.add(g);
  theme.bg.forEach(function(b,i){
    bx(g,b.w,b.h,b.d,i%2?'bgBlockDark':'bgBlock',b.x,b.h/2,b.z,true);
  });
})();

// rack with pallets (right of docks) — some sites run an open yard instead
var rackX=theme.rack?theme.rack.x:19.5,rackZ=theme.rack?theme.rack.z:9.5;
if(theme.showRack)(function(){
  var g=new THREE.Group();world.add(g);var x0=rackX,z0=rackZ;
  // blue-wrapped pallet stacks either side of the rack
  if(theme.rack)[-3,9].forEach(function(dx){for(var i=0;i<2;i++)for(var j=0;j<2;j++)bx(g,1.2,1.2,1.2,'blue',x0+dx+i*1.3,0.6+j*1.25,z0+1);});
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
theme.trees.forEach(function(p){tree(p.x,p.z,p.s||0.9+Math.random()*0.4)});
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

// ---------- neighbourhood: houses around the yard (layout and colours vary per site) ----------
var seed=(siteIndex||0)*977+13;function rnd(){seed=(seed*16807)%2147483647;return (seed-1)/2147483646;}
var WALLS=['houseA','houseB','houseC','houseD'],TILES=['tileA','tileB','tileC'];
function house(x,z,ry){
  var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;world.add(g);
  var W=5+rnd()*2.2,D=4.6+rnd()*1.2,H=2.8+(rnd()<0.3?2.6:0),rise=1.6,ov=0.45;
  var wall=WALLS[Math.floor(rnd()*WALLS.length)],tile=TILES[Math.floor(rnd()*TILES.length)];
  bx(g,W,H,D,wall,0,H/2,0);
  // pitched roof: two sloped slabs with gable triangles at each end
  var run=D/2+ov,len=Math.sqrt(run*run+rise*rise),ang=Math.atan2(rise,run);
  [1,-1].forEach(function(s){var r=bx(g,W+ov*2,0.18,len,tile,0,H+rise/2,s*run/2);r.rotation.x=s*ang;});
  var sh=new THREE.Shape();sh.moveTo(-D/2,0);sh.lineTo(D/2,0);sh.lineTo(0,rise);sh.lineTo(-D/2,0);
  var gm=mk(wall);gm.side=THREE.DoubleSide;
  [1,-1].forEach(function(s){var t=new THREE.Mesh(new THREE.ShapeGeometry(sh),gm);t.rotation.y=Math.PI/2;t.position.set(s*W/2,H,0);g.add(t);});
  // front: door, windows, step; chimney on some houses
  bx(g,0.95,1.9,0.08,'doorDark',-W*0.22,0.95,D/2+0.04,true);
  bx(g,1.3,0.12,0.6,'apron',-W*0.22,0.06,D/2+0.3,true);
  bx(g,1.1,0.85,0.06,'glass',W*0.2,1.75,D/2+0.03,true);
  if(H>4)[-W*0.22,W*0.2].forEach(function(wx){bx(g,1.0,0.8,0.06,'glass',wx,H-1.1,D/2+0.03,true);});
  [1,-1].forEach(function(s){bx(g,0.06,0.8,1.0,'glass',s*(W/2+0.03),1.75,0,true);});
  if(rnd()<0.6)bx(g,0.55,1.3,0.55,'tileC',W*0.28,H+rise*0.7,-D*0.15,true);
  // small front lawn
  flat(g,W+1.4,2.6,'grass',0,0.015,D/2+1.3);
}
// across the main street (two rows facing the road), behind the warehouse, and beyond both cross streets
var HOUSES=[];
[-18,-8,2,12].forEach(function(x){HOUSES.push([x,43,Math.PI]);});
[-13,-3,7,17,27].forEach(function(x){HOUSES.push([x,55,Math.PI]);});
[-30,-19,-8,8,19,30].forEach(function(x){HOUSES.push([x,-31,0]);});
[-14,-3,8].forEach(function(z){HOUSES.push([64,z,-Math.PI/2]);HOUSES.push([75,z+3,-Math.PI/2]);});
[-12,-1].forEach(function(z){HOUSES.push([-60,z,Math.PI/2]);HOUSES.push([-71,z+4,Math.PI/2]);});
HOUSES.forEach(function(h){if(rnd()<0.85)house(h[0]+(rnd()-0.5)*1.5,h[1],h[2]);});

// ---------- people: standing groups plus pedestrians on the sidewalks ----------
var SHIRTS=['orange','carA','shirtA','shirtB','shirtC','carC','wallShade'];
function shirt(){return SHIRTS[Math.floor(rnd()*SHIRTS.length)];}
var crowd=[];
function group(cx,cz,n,r){
  for(var i=0;i<n;i++){
    var a=i/n*Math.PI*2+rnd()*0.6,d=r*(0.45+rnd()*0.55);
    var m=makeWorker(shirt());var px=cx+Math.cos(a)*d,pz=cz+Math.sin(a)*d;
    m.position.set(px,0,pz);m.rotation.y=Math.atan2(cx-px,cz-pz);m.scale.setScalar(0.92+rnd()*0.16);world.add(m);
    crowd.push({m:m,ry:m.rotation.y,ph:rnd()*6.28});
  }
}
group(-3,37.6,9,2.0);           // gathering on the far sidewalk
group(20,37.6,6,1.7);
group(-13,-11.5,7,2.0);          // staff break area behind the warehouse
group(36,40,5,1.6);
// pedestrians walking along the far sidewalk (x axis) and the house rows
[{a:-36,b:40,z:36.4},{a:40,b:-30,z:37.6},{a:-30,b:32,z:36.9},{a:30,b:-34,z:49},{a:-28,b:36,z:49.8}].forEach(function(p,i){
  var m=makeWorker(shirt());world.add(m);workers.push({m:m,ax:'x',x:p.z,z0:p.a,z1:p.b,t:i*1.3+rnd()});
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
var stageX=theme.hasWing?-24:-21,stageZ=theme.hasWing?11:4.5;
zone(stageX,stageZ,7.5,theme.hasWing?4:5.5);crateStack(stageX,stageZ,3,2,1.9);
zone(22,2.5,6.5,5);crateStack(22,2.5,2,2,2.0);
var wm=mk('wrap');wm.transparent=true;wm.opacity=0.84;
[[27.5,3.2],[29.7,3.2],[27.5,5.6]].forEach(function(p){
  var g=new THREE.Group();g.position.set(p[0],0,p[1]);world.add(g);
  bx(g,1.5,0.16,1.5,'wood',0,0.08,0);bx(g,1.35,1.9,1.35,wm,0,1.15,0);bx(g,1.4,0.35,1.4,'roof',0,1.8,0,true);
});
var pins=[];
function addPin(x,z,y,ph){
  var g=new THREE.Group();g.position.set(x,y,z);scene.add(g);
  var m=new THREE.MeshLambertMaterial({color:0xF07A1A,emissive:0x8A3A05});
  var cone=new THREE.Mesh(new THREE.ConeGeometry(0.62,1.5,20),m);cone.rotation.x=Math.PI;cone.position.y=0.75;g.add(cone);
  var ball=new THREE.Mesh(new THREE.SphereGeometry(0.78,20,16),m);ball.position.y=1.9;ball.castShadow=true;g.add(ball);
  var dot=new THREE.Mesh(new THREE.SphereGeometry(0.28,12,10),new THREE.MeshBasicMaterial({color:0xffffff}));dot.position.set(0,1.9,0);g.add(dot);
  pins.push({g:g,y:y,ph:ph});
}
addPin(stageX,stageZ,2.6,0);addPin(22,2.5,2.6,1.7);if(theme.showRack)addPin(rackX+3,rackZ+1,6.4,3.1);

  var city = buildCity(world, siteIndex);
  return { world, wh, doors, boom, pins, workers, crowd, roofDraw, tick: city.tick };
}
