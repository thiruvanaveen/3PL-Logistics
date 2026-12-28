// @ts-nocheck  (cosmetic city district around the yard: written in the same compact style as world.ts)
// Everything here is decoration only: the simulation never sees these streets, shops or screens.
// Road clearances (see shared/constants): main street z≈19.8–35.3 incl. pavement, cross streets at
// x=-44 and x=50 (±8.1 incl. pavements). New avenues run at z=AV_N and z=AV_S.
import * as THREE from 'three';
import { mk } from './materials';
import { bx, cyl, flat, canvasTex, fontStack } from './primitives';
import { makeWorker, makeCar } from './models';
import { XS, CW } from '../../../shared/constants';

export interface City { tick: (now: number) => void }

const AV_N = -47, AV_S = 69, AV_W = 10;

// invented, generic slide content for the LED screens (no real brands)
const SLIDES = [
  { a: '#F07A1A', b: '#C2410C', t: 'YARDFLOW', s: 'Live yard operations' },
  { a: '#1E2A4A', b: '#3B4A7A', t: 'MEGA SALE', s: 'Up to 50% off this weekend' },
  { a: '#0F9D6A', b: '#0B6E4C', t: 'FRESH MARKET', s: 'Open daily 7am - 11pm' },
  { a: '#7A55E6', b: '#4C2FB0', t: 'CITY NIGHTS', s: 'Live music every Friday' },
  { a: '#E5484D', b: '#A3242A', t: 'ON-TIME 96%', s: '3 docks · 3 forklifts online' },
  { a: '#0EA5C6', b: '#0A6F87', t: 'NEW ARRIVALS', s: 'Spring collection in store' },
];

export function buildCity(world: THREE.Group, siteIndex = 0): City {
  var seed=(siteIndex||0)*7919+101;function rnd(){seed=(seed*16807)%2147483647;return (seed-1)/2147483646;}
  function pick(a){return a[Math.floor(rnd()*a.length)];}
  var nearCross=function(x,m){return XS.some(function(xs){return Math.abs(x-xs)<CW/2+m;});};
  function mark(w,d,key,x,z){bx(world,w,0.02,d,key,x,0.045,z,true);}
  var ticks=[];

  // ---------- open streets: two extra avenues with pavements, dashes and crossings ----------
  [AV_N,AV_S].forEach(function(z){
    flat(world,480,AV_W,'asphalt',0,0.021,z);
    flat(world,480,2.4,'apron',0,0.016,z-AV_W/2-1.2);flat(world,480,2.4,'apron',0,0.016,z+AV_W/2+1.2);
    for(var x=-236;x<=236;x+=3.6){if(!nearCross(x,1))mark(2.2,0.18,'bay',x,z);}
    XS.forEach(function(xs){for(var k=-3;k<=3;k++){mark(0.8,2.4,'paint',xs+k*1.5,z-AV_W/2-2.2);mark(0.8,2.4,'paint',xs+k*1.5,z+AV_W/2+2.2);}});
  });
  function lamp(x,z,ry){
    var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry||0;world.add(g);
    cyl(g,0.1,0.14,6.5,8,'pole',0,3.25,0);bx(g,1.6,0.12,0.12,'pole',0.7,6.5,0,true);
    var l=new THREE.Mesh(new THREE.BoxGeometry(0.6,0.12,0.3),new THREE.MeshBasicMaterial({color:0xFFF4DD}));l.position.set(1.4,6.42,0);g.add(l);
  }
  for(var lx=-200;lx<=200;lx+=24){if(!nearCross(lx,3)){lamp(lx,AV_N-AV_W/2-1.6,0);lamp(lx+12,AV_S+AV_W/2+1.6,Math.PI);}}

  // ---------- LED big screens (animated slides) ----------
  function screen(x,y,z,w,h,ry,opts){
    opts=opts||{};
    var g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry||0;world.add(g);
    if(opts.poles!==false){[-w*0.3,w*0.3].forEach(function(px){bx(g,0.45,y,0.45,'doorDark',px,y/2,0,true);});}
    bx(g,w+0.6,h+0.6,0.5,'doorDark',0,y+h/2,0,true);
    var W=512,H=Math.round(512*h/w),start=Math.floor(rnd()*SLIDES.length);
    var tex=canvasTex(W,H,function(){});tex.colorSpace=THREE.SRGBColorSpace;
    function draw(i,phase){
      var s=SLIDES[(start+i)%SLIDES.length],c=tex.image,g2=c.getContext('2d');
      var gr=g2.createLinearGradient(0,0,W,H);gr.addColorStop(0,s.a);gr.addColorStop(1,s.b);g2.fillStyle=gr;g2.fillRect(0,0,W,H);
      g2.fillStyle='rgba(255,255,255,0.08)';for(var k=0;k<W;k+=8)g2.fillRect(k,0,1,H);          // LED pixel grid hint
      g2.fillStyle='#fff';g2.textAlign='center';g2.textBaseline='middle';
      g2.font=fontStack(800,Math.round(H*0.3));g2.fillText(s.t,W/2,H*0.42);
      g2.font=fontStack(600,Math.round(H*0.12));g2.globalAlpha=0.9;g2.fillText(s.s,W/2,H*0.72);g2.globalAlpha=1;
      g2.fillStyle='rgba(255,255,255,0.85)';g2.fillRect(0,H-6,W*phase,6);                       // slide progress bar
      tex.needsUpdate=true;
    }
    var mat=new THREE.MeshBasicMaterial({map:tex});
    [1,-1].forEach(function(s){var p=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);p.position.set(0,y+h/2,s*0.26);if(s<0)p.rotation.y=Math.PI;g.add(p);});
    var cur=-1,lastBar=-1,per=4200+rnd()*1600;
    ticks.push(function(now){
      var i=Math.floor(now/per),ph=(now%per)/per,bar=Math.floor(ph*10);
      if(i!==cur||bar!==lastBar){cur=i;lastBar=bar;draw(i,(bar+1)/10);}
    });
    draw(0,0.1);
    return g;
  }

  // ---------- shopping mall (south-east, faces the main street) with parking ----------
  (function(){
    var cx=92,cz=56,W=50,D=14,H=8.5,fz=cz-D/2;
    var g=new THREE.Group();world.add(g);
    bx(g,W,H,D,'wallWhite',cx,H/2,cz);
    bx(g,W+0.6,0.8,D+0.6,'wallShade',cx,H+0.4,cz);                                   // parapet
    bx(g,W-4,2.6,0.1,'glass',cx,1.6,fz-0.06,true);                                    // ground-floor shopfronts
    bx(g,W-4,2.4,0.1,'glass',cx,5.6,fz-0.06,true);                                    // first-floor glazing
    for(var i=-11;i<=11;i++)bx(g,0.3,H,0.2,'wallShade',cx+i*2.1,H/2,fz-0.12,true);  // mullions
    bx(g,13,11.5,9,'glass',cx,5.75,fz+1.5);                                           // glass atrium
    bx(g,13.6,0.5,9.6,'roof',cx,11.7,fz+1.5,true);
    bx(g,15,0.35,4.2,'roof',cx,3.6,fz-2.4,true);                                      // entrance canopy
    [-6.8,6.8].forEach(function(dx){bx(g,0.3,3.6,0.3,'pole',cx+dx,1.8,fz-4.2,true);});
    var sign=canvasTex(512,96,function(c,w,h){c.fillStyle='#fff';c.fillRect(0,0,w,h);c.fillStyle='#C2410C';c.font=fontStack(800,60);c.textAlign='center';c.textBaseline='middle';c.fillText('CITY MALL',w/2,h/2+3);});
    var sp=new THREE.Mesh(new THREE.PlaneGeometry(11,2.1),new THREE.MeshBasicMaterial({map:sign}));sp.position.set(cx,9.6,fz-3.05);g.add(sp);
    [[-18,'ELECTRONICS','#0EA5C6'],[-9,'FASHION','#7A55E6'],[9,'FOOD COURT','#E5484D'],[18,'HOME','#0F9D6A']].forEach(function(a){
      var t=canvasTex(256,64,function(c,w,h){c.fillStyle=a[2];c.fillRect(0,0,w,h);c.fillStyle='#fff';c.font=fontStack(800,30);c.textAlign='center';c.textBaseline='middle';c.fillText(a[1],w/2,h/2+2);});
      var p=new THREE.Mesh(new THREE.PlaneGeometry(6,1.5),new THREE.MeshBasicMaterial({map:t}));p.position.set(cx+a[0],3.6,fz-0.14);g.add(p);
    });
    [[-20,3],[-8,3],[8,3],[20,3]].forEach(function(r){bx(g,3,1.4,2.2,'hub',cx+r[0],H+1.5,cz+r[1],true);}); // rooftop units
    screen(cx+16,H+1.2,cz-1,12,5.5,0,{poles:true});                                    // rooftop LED screen
    // parking lot in front (between the main-street pavement and the mall)
    var lz0=37,lz1=fz-0.4;flat(world,W+6,lz1-lz0,'asphalt',cx,0.022,(lz0+lz1)/2);
    var colors=['carA','carB','carC','carD','truckShade'];
    for(var x=cx-W/2+2;x<=cx+W/2-2;x+=3.1){
      [lz1-2.6,lz0+2.6].forEach(function(z){
        mark(0.14,4.4,'paint',x-1.55,z);
        if(rnd()<0.62){var c=makeCar(rnd()<0.15?'van':'sedan',pick(colors));c.group.position.set(x,0,z);c.group.rotation.y=Math.PI/2+(rnd()<0.5?0:Math.PI);c.group.scale.setScalar(0.75);world.add(c.group);}
      });
    }
    lamp(cx-12,(lz0+lz1)/2,0);lamp(cx+12,(lz0+lz1)/2,Math.PI);
  })();

  // ---------- shopping street (south-west): a row of shops with awnings and signs ----------
  (function(){
    var shops=[['BAKERY','carC'],['CAFE','orange'],['PHARMACY','shirtC'],['BOOKS','shirtA'],['FASHION','shirtB'],['MARKET','carA'],['FLOWERS','shirtC']];
    var start=Math.floor(rnd()*shops.length),fz=41,x0=-118;
    for(var i=0;i<7;i++){
      var s=shops[(start+i)%shops.length],w=7.6,cx=x0+i*8.2,h=4.4+(i%3===1?2.6:0);
      var g=new THREE.Group();world.add(g);
      bx(g,w,h,10,pick(['houseA','houseB','houseC','houseD']),cx,h/2,fz+5);
      bx(g,w-1.6,2.4,0.1,'glass',cx,1.5,fz-0.05,true);bx(g,1.1,2.2,0.12,'doorDark',cx+w/2-1.4,1.1,fz-0.06,true);
      var aw=bx(g,w-0.4,0.12,2.2,s[1],cx,3.0,fz-0.95,true);aw.rotation.x=-0.28;              // awning
      var t=canvasTex(256,64,function(c,ww,hh){c.fillStyle='#24170C';c.fillRect(0,0,ww,hh);c.fillStyle='#fff';c.font=fontStack(800,32);c.textAlign='center';c.textBaseline='middle';c.fillText(s[0],ww/2,hh/2+2);});
      var p=new THREE.Mesh(new THREE.PlaneGeometry(w-1.6,1.1),new THREE.MeshBasicMaterial({map:t}));p.position.set(cx,3.95,fz-0.07);g.add(p);
      [-1.6,1.6].forEach(function(dx){bx(g,1.2,0.5,0.5,'wood',cx+dx,0.25,fz-2.8,true);});  // benches/planters
    }
    flat(world,62,4.6,'apron',x0+24.6,0.017,fz-2.3);                                       // pedestrian pavement
    screen(-62,4.5,37.6,9,4.2,0,{});                                                       // street-corner LED screen
  })();

  // ---------- cinema / entertainment block (north-east) ----------
  (function(){
    var cx=96,cz=-28,W=28,D=16,H=11;
    var g=new THREE.Group();world.add(g);
    bx(g,W,H,D,'houseC',cx,H/2,cz);bx(g,W+0.6,0.6,D+0.6,'wallShade',cx,H+0.3,cz,true);
    bx(g,W-6,3,0.1,'glass',cx,1.7,cz+D/2+0.06,true);bx(g,W,0.4,3,'roof',cx,3.6,cz+D/2+1.5,true);
    var t=canvasTex(512,96,function(c,w,h){c.fillStyle='#24170C';c.fillRect(0,0,w,h);c.fillStyle='#FFB347';c.font=fontStack(800,58);c.textAlign='center';c.textBaseline='middle';c.fillText('GRAND CINEMA',w/2,h/2+3);});
    var p=new THREE.Mesh(new THREE.PlaneGeometry(14,2.6),new THREE.MeshBasicMaterial({map:t}));p.position.set(cx,9.2,cz+D/2+0.07);g.add(p);
    screen(cx,4.2,cz+D/2+0.3,12,4,0,{poles:false});                                         // facade screen
    flat(world,W+8,10,'apron',cx,0.018,cz+D/2+6);                                            // forecourt plaza
  })();

  // ---------- office towers (north, beyond the rear houses and the north avenue) ----------
  var winTex=canvasTex(64,128,function(c,w,h){c.clearRect(0,0,w,h);c.fillStyle='rgba(150,190,230,0.75)';for(var y=6;y<h;y+=16)for(var x=5;x<w;x+=16)c.fillRect(x,y,10,9);});
  winTex.wrapS=winTex.wrapT=THREE.RepeatWrapping;
  [[-112,-72],[-84,-80],[-60,-68],[-20,-74],[6,-86],[26,-70],[78,-74],[104,-84],[-128,-100],[60,-104],[128,-66]].forEach(function(p,i){
    if(nearCross(p[0],12))return;
    var w=12+rnd()*8,d=10+rnd()*6,h=14+rnd()*26;
    var g=new THREE.Group();g.position.set(p[0],0,p[1]);world.add(g);
    bx(g,w,h,d,pick(['houseC','wallShade','bgBlock','houseA']),0,h/2,0,true);
    var t=winTex.clone();t.needsUpdate=true;t.repeat.set(Math.round(w/2.6),Math.round(h/3.4));
    var om=new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false});
    var o=new THREE.Mesh(new THREE.BoxGeometry(w+0.06,h-1.2,d+0.06),om);o.position.y=h/2;g.add(o);
    bx(g,w*0.4,1.4,d*0.4,'hub',0,h+0.7,0,true);
    if(i===3||i===6)screen(p[0],h*0.55,p[1]+d/2+0.35,w*0.8,w*0.4,0,{poles:false});         // building-mounted screens
  });
  screen(38,8,-38,10,4.8,0,{});                                                              // tall roadside billboard

  // ---------- traffic on the new avenues (cosmetic, loops end to end) ----------
  var cars=[],carCols=['carA','carB','carC','carD','truckShade'];
  [AV_N,AV_S].forEach(function(z){
    for(var k=0;k<6;k++){
      var dir=k%2?1:-1,c=makeCar(rnd()<0.2?'van':'sedan',pick(carCols));
      c.group.rotation.y=dir>0?0:Math.PI;world.add(c.group);
      cars.push({c:c,z:z+(dir>0?2.4:-2.4),dir:dir,off:rnd()*460,spd:7+rnd()*5});
    }
  });
  ticks.push(function(now){
    var s=now/1000;
    cars.forEach(function(v){
      var d=(v.off+s*v.spd)%460,x=v.dir>0?-230+d:230-d;
      v.c.group.position.set(x,0,v.z);
      v.c.wheels.forEach(function(w){w.rotation.z=-d/0.4;});
    });
  });

  // ---------- pedestrians on the new pavements and outside the shops/mall ----------
  var walkers=[],shirts=['orange','carA','shirtA','shirtB','shirtC','carC','wallShade'];
  function walker(z,a,b){var m=makeWorker(pick(shirts));world.add(m);walkers.push({m:m,z:z,a:a,b:b,ph:rnd()*6.28});}
  for(var k=0;k<7;k++){walker(AV_N-AV_W/2-1.2,-120+k*30,-100+k*30+10);walker(AV_S-AV_W/2-1.2,-110+k*32,-90+k*32+12);}
  walker(37.2,-118,-64);walker(38.4,-70,-116);walker(36.8,70,114);walker(-14.8,84,108);
  ticks.push(function(now){
    var s=now/1000;
    walkers.forEach(function(w){
      var t=w.ph+s*0.3,u=(Math.sin(t)+1)/2,dir=Math.cos(t)>=0?1:-1,x=w.a+(w.b-w.a)*u,st=(x-w.a)*2.6;
      w.m.position.set(x,Math.abs(Math.sin(st))*0.06,w.z);
      w.m.rotation.y=(w.b>w.a)===(dir>0)?Math.PI/2:-Math.PI/2;
      w.m.userData.l1.rotation.x=Math.sin(st)*0.6;w.m.userData.l2.rotation.x=-Math.sin(st)*0.6;
    });
  });
  // shoppers gathered outside the mall entrance and the shopping street
  function group(cx,cz,n,r){for(var i=0;i<n;i++){var a=i/n*6.28+rnd()*0.5,d=r*(0.4+rnd()*0.6),m=makeWorker(pick(shirts));
    m.position.set(cx+Math.cos(a)*d,0,cz+Math.sin(a)*d);m.rotation.y=Math.atan2(-Math.cos(a),-Math.sin(a));world.add(m);}}
  group(92,45.2,8,2.2);group(-100,38.6,7,2);group(-80,38.4,6,1.8);group(96,-15.5,9,2.6);

  return { tick: function(now){ticks.forEach(function(f){f(now);});} };
}
