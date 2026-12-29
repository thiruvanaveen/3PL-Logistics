// @ts-nocheck
import * as THREE from 'three';
import { mk } from './materials';

export function bx(p,w,h,d,key,x,y,z,noShadow=false){
  var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),typeof key==='string'?mk(key):key);
  m.position.set(x,y,z);if(!noShadow){m.castShadow=true;}m.receiveShadow=true;p.add(m);return m;
}
export function cyl(p,rt,rb,h,seg,key,x,y,z){
  var m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mk(key));m.position.set(x,y,z);m.castShadow=true;p.add(m);return m;
}
export function flat(p,w,d,key,x,y,z){
  var m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),mk(key));m.rotation.x=-Math.PI/2;m.position.set(x,y,z);m.receiveShadow=true;p.add(m);return m;
}
export function canvasTex(w,h,draw){
  var c=document.createElement('canvas');c.width=w;c.height=h;var g=c.getContext('2d');draw(g,w,h);
  var t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;
}
export function fontStack(wt,px){return wt+' '+px+'px Inter, system-ui, sans-serif'}
