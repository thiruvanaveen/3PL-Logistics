// @ts-nocheck  (vehicle and prop models, ported from the prototype)
import * as THREE from 'three';
import { mk } from './materials';
import { bx, canvasTex, fontStack } from './primitives';
import { BRANDS } from '../../../shared/constants';

export function crateMats(){return [mk('boxSide'),mk('boxSide'),mk('boxTop'),mk('wood'),mk('box'),mk('box')]}
export function makeCrate(){
  var g=new THREE.Group();
  bx(g,1.3,0.16,1.1,'wood',0,0.08,0);
  bx(g,1.1,0.95,0.95,crateMats(),0,0.64,0);
  return g;
}
var brandTex={};
export function brandTexture(b){
  if(brandTex[b.name])return brandTex[b.name];
  var t=canvasTex(512,170,function(g,w,h){
    g.fillStyle='#ffffff';g.fillRect(0,0,w,h);
    g.fillStyle=b.col;g.fillRect(0,34,w,102);
    g.fillStyle='#fff';g.font=fontStack(700,70);g.textAlign='center';g.textBaseline='middle';g.fillText(b.name,w/2,86);
  });
  brandTex[b.name]=t;return t;
}
export function makeTruck(b){
  var g=new THREE.Group(),wheels=[];
  bx(g,13,0.5,2.2,'tire',0,0.75,0);
  // curtain-sider: closed far side, roof and front wall; the side facing the forklifts is open so the cargo shows
  bx(g,10,0.1,2.8,'wood',-1.5,1.05,0);
  bx(g,10,3.2,0.15,'truckWhite',-1.5,2.7,1.325);
  bx(g,10,0.15,2.9,'truckWhite',-1.5,4.35,0);
  bx(g,0.15,3.2,2.8,'truckWhite',3.5,2.7,0);
  bx(g,10,0.3,0.1,'truckWhite',-1.5,1.25,-1.4,true);
  [-6.4,-3.0,0.4,3.4].forEach(function(px){bx(g,0.15,3.2,0.15,'truckShade',px,2.7,-1.38,true);});
  bx(g,2.7,2.9,2.7,'truckWhite',5.1,2.35,0);
  bx(g,0.1,1.1,2.3,'glass',6.5,2.9,0,true);
  bx(g,0.15,0.7,2.5,'tire',6.55,1.3,0,true);
  bx(g,0.9,0.5,0.1,'truckShade',5.2,3.9,0,true);
  var tex=brandTexture(b);
  [1].forEach(function(s){
    var p=new THREE.Mesh(new THREE.PlaneGeometry(9.6,3.0),new THREE.MeshBasicMaterial({map:tex}));p.position.set(-1.5,2.65,s*1.41);if(s<0)p.rotation.y=Math.PI;g.add(p);
  });
  [[-5.4,1.2],[-4.1,1.2],[4.9,1.2],[-5.4,-1.2],[-4.1,-1.2],[4.9,-1.2]].forEach(function(p){
    var w=new THREE.Group();w.position.set(p[0],0.62,p[1]);
    var tr=new THREE.Mesh(new THREE.CylinderGeometry(0.62,0.62,0.5,16),mk('tire'));tr.rotation.x=Math.PI/2;tr.castShadow=true;w.add(tr);
    var hb=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.28,0.52,10),mk('hub'));hb.rotation.x=Math.PI/2;w.add(hb);
    var sp=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.1,0.54),mk('hub'));w.add(sp);
    g.add(w);wheels.push(w);
  });
  return {group:g,wheels:wheels};
}

/* ---------- forklifts ---------- */
export function makeForklift(){
  var g=new THREE.Group(),wheels=[];
  bx(g,2.0,0.9,1.3,'forklift',0,0.85,0);
  bx(g,0.8,0.8,1.3,'tire',-1.0,0.95,0);
  bx(g,0.9,0.1,1.2,'doorDark',0.1,1.34,0,true);
  [[-0.5,0.55],[-0.5,-0.55],[0.5,0.55],[0.5,-0.55]].forEach(function(p){bx(g,0.08,1.2,0.08,'tire',p[0]+0.1,1.9,p[1],true);});
  bx(g,1.3,0.08,1.4,'tire',0.1,2.55,0,true);
  var head=new THREE.Mesh(new THREE.SphereGeometry(0.22,10,10),mk('orange'));head.position.set(0.0,1.75,0);g.add(head);
  bx(g,0.1,2.3,0.12,'tire',1.15,1.3,0.45);bx(g,0.1,2.3,0.12,'tire',1.15,1.3,-0.45);
  var fk=new THREE.Group();fk.position.set(1.25,0.1,0);g.add(fk);
  bx(fk,1.4,0.08,0.18,'tire',0.7,0,0.4,true);bx(fk,1.4,0.08,0.18,'tire',0.7,0,-0.4,true);bx(fk,0.1,0.8,1.2,'tire',0,0.35,0,true);
  var crate=makeCrate();crate.position.set(0.8,0,0);crate.rotation.y=Math.PI/2;crate.visible=false;fk.add(crate);
  [[0.7,0.62],[0.7,-0.62],[-0.7,0.62],[-0.7,-0.62]].forEach(function(p){
    var w=new THREE.Mesh(new THREE.CylinderGeometry(0.34,0.34,0.3,12),mk('tire'));w.rotation.x=Math.PI/2;w.position.set(p[0],0.34,p[1]);w.castShadow=true;g.add(w);wheels.push(w);
  });
  return {group:g,wheels:wheels,forks:fk,crate:crate};
}

/* ---------- workers ---------- */
export function makeWorker(){
  var g=new THREE.Group();
  bx(g,0.5,0.9,0.35,'orange',0,1.0,0);
  var h=new THREE.Mesh(new THREE.SphereGeometry(0.2,10,10),mk('skin'));h.position.y=1.65;h.castShadow=true;g.add(h);
  var l1=bx(g,0.18,0.6,0.2,'tire',0,0.3,0.1,true),l2=bx(g,0.18,0.6,0.2,'tire',0,0.3,-0.1,true);
  g.userData={l1:l1,l2:l2};return g;
}

export function makeCar(type, colorKey) {
  var g = new THREE.Group(), wh = [];
  if (type === 'van') {
    bx(g,5.0,1.9,2.0,'truckWhite',0,1.35,0);bx(g,0.1,0.8,1.7,'glass',2.5,1.8,0,true);bx(g,5.0,0.2,2.05,colorKey==='truckShade'?'carB':colorKey,0,0.55,0,true);
  } else {
    bx(g,4.2,0.85,1.9,colorKey,0,0.85,0);bx(g,2.2,0.75,1.7,'glass',-0.2,1.62,0);bx(g,2.1,0.1,1.6,colorKey,-0.2,2.05,0,true);
  }
  [[1.35,0.95],[1.35,-0.95],[-1.35,0.95],[-1.35,-0.95]].forEach(function(p){
    var w=new THREE.Group();w.position.set(p[0],0.4,p[1]);
    var t=new THREE.Mesh(new THREE.CylinderGeometry(0.4,0.4,0.3,12),mk('tire'));t.rotation.x=Math.PI/2;t.castShadow=true;w.add(t);
    var h=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.08,0.32),mk('hub'));w.add(h);g.add(w);wh.push(w);});
  return { group: g, wheels: wh };
}
