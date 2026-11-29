'use strict';
const {Engine,Bodies,Body,Composite,Constraint,Events}=Matter;
const $=id=>document.getElementById(id);
const canvas=$('world'),ctx=canvas.getContext('2d');
const words=[
 ['репа','рис','ремень','редиска','рюкзак','рябина','резинка','рельсы','решето','рисунок'],
 ['шарик','орех','батарейка','варенье','тарелка','огурец','черешня','перец','фонарик','верёвка'],
 ['янтарь','имбирь','якорь','снегирь','богатырь','сухарь','календарь','букварь','словарь','пластырь'],
 ['гриб','брюки','пряник','кресло','скрипка','крючок','брелок','креветка','абрикос','треугольник']
];
const art={};
function load(key){const img=new Image();art[key]=img;return new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src='art/'+key+'.webp'});}
const assets=Promise.all(['hall',...Array.from({length:4},(_,i)=>'wreck'+i),...Array.from({length:8},(_,i)=>'part'+i),...Array.from({length:6},(_,i)=>Array.from({length:i===5?6:10},(_,j)=>i+'-'+j)).flat()].map(load));
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const held=new Set(),keys=new Set(),touches=new Map();
let engine,mode=0,phase='menu',scrap=[],finds=[],bins=[],links=[],drag=null,elapsed=0,count=0,charge=true,particles=[],hintTimer=0;
let crane={x:480,y:210,v:0},audioCtx,master,hum,muted=false;
const pitch=(f,duration,volume=.05,type='sine',end=f)=>{
 if(!audioCtx||muted)return;
 const osc=audioCtx.createOscillator(),g=audioCtx.createGain(),t=audioCtx.currentTime;
 osc.type=type;osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration);
 g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);osc.connect(g).connect(master);osc.start();osc.stop(t+duration);
};
function audioStart(){try{
 if(!audioCtx){audioCtx=new AudioContext();master=audioCtx.createGain();master.connect(audioCtx.destination);
 hum=audioCtx.createOscillator();const g=audioCtx.createGain();hum.type='triangle';hum.frequency.value=55;g.gain.value=.013;hum.connect(g).connect(master);hum.start();}
 audioCtx.resume().catch(()=>{});master.gain.value=muted?0:.7;
 }catch{}}
function soundIcon(){const b=$('sound');b.setAttribute('aria-label',muted?'Включить звук':'Выключить звук');b.innerHTML='<svg viewBox="0 0 28 26" fill="none" stroke="white" stroke-width="2.5"><path d="M3 10h5l6-6v18l-6-6H3z" fill="white"/>'+(muted?'<path d="m18 9 7 8m0-8-7 8"/>':'<path d="M18 8q6 5 0 10m4-14q9 9 0 18"/>')+'</svg>'}
$('sound').onclick=()=>{muted=!muted;audioStart();soundIcon()};soundIcon();
function sprite(key,x,y,w,h,angle=0){const im=art[key];if(!im?.naturalWidth)return;ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.drawImage(im,-w/2,-h/2,w,h);ctx.restore();}
function fit(key,x,y,w,h){const im=art[key];const scale=Math.min(w/im.width,h/im.height);sprite(key,x,y,im.width*scale,im.height*scale)}
function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function line(x,y,X,Y,color,width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()}
function round(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=3;ctx.strokeStyle=stroke;ctx.stroke()}}
function addBody(b){Composite.add(engine.world,b);return b}
function wall(x,y,w,h){return addBody(Bodies.rectangle(x,y,w,h,{isStatic:true,friction:.75}))}
function makeBin(x,color){
 const b={x,color,parts:[]};
 for(const [dx,dy,w,h] of [[0,36,182,10],[-89,2,9,70],[89,2,9,70]]){
  const body=wall(x+dx,360+dy,w,h);body.collisionFilter.category=2;
  b.parts.push({dx,dy,body});
 }
 return b;
}
function begin(m){
 if(engine){Composite.clear(engine.world,false);Engine.clear(engine)}
 mode=m;engine=Engine.create({positionIterations:8,velocityIterations:6});engine.gravity.y=1.12;
 scrap=[];links=[];finds=[];bins=[];particles=[];clearInput();count=0;drag=null;charge=true;elapsed=0;crane={x:571,y:209,v:0};
 wall(640,585,1500,24);wall(125,400,14,450);wall(1300,395,24,500);
 const order=Array.from({length:10},(_,i)=>i);
 for(let i=9;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 order.forEach((id,i)=>{const x=235+(i%5)*105+(i>=5?14:0),y=i>=5?542:483;finds.push({id,x,y,homeX:x,homeY:y,state:'hidden'})});
 // Back-to-front placement follows the approved screen. Resting pieces wake when disturbed.
 const layout=[
 ['wreck3',265,462,310,-.11],['wreck3',485,471,248,.19],['wreck0',247,361,338,-.14],
 ['wreck1',428,398,280,.12],['wreck2',249,457,225,-.19],['part3',374,465,227,-.38],
 ['4-7',376,427,108,.28],['part1',579,459,110,-.39],['part2',207,493,139,.49],
 ['part4',480,493,79,-.43],['4-7',494,508,111,.25],['part3',624,511,139,-.28],
 ['part1',524,478,118,.30],['part4',658,488,60,-.21],['part5',493,519,77,-.33],
 ['part6',703,536,134,.05],['part7',625,538,79,-.24],['4-7',531,550,120,-.11],
 ['part3',266,524,100,-.65],['part0',380,478,197,.08],['part5',222,536,70,-.2],
 ['part6',475,558,91,-.22],['part3',755,550,90,.18]
 ];
 function piece(key,x,y,w,angle,rest=true){
  const h=w*art[key].height/art[key].width;
  const body=Bodies.rectangle(x,y,w*.75,h*.64,{chamfer:{radius:9},friction:.72,density:.00055});
  body.collisionFilter.mask=1;Body.setAngle(body,angle);Body.setStatic(body,rest);addBody(body);
  const item={body,w,h,key,carrier:null};scrap.push(item);return item;
 }
 for(const args of layout)piece(...args);
 bins=[makeBin(912,0),makeBin(1158,1),makeBin(1404,0)];
 for(const [key,dx,dy,w,angle] of [['part1',45,62,77,-.5],['4-7',-48,62,87,-.48],['part7',0,89,66,.19]]){
  const item=piece(key,crane.x+dx,crane.y+dy,w,angle,false);
  const joint=Constraint.create({pointA:{x:crane.x+dx,y:crane.y+dy},bodyB:item.body,length:3,stiffness:.2,damping:.24});
  Composite.add(engine.world,joint);links.push({joint,item,dx,dy});item.carrier='magnet';
 }
 Events.on(engine,'collisionStart',e=>{if(phase==='play'&&e.pairs.some(p=>Math.max(p.bodyA.speed,p.bodyB.speed)>5))pitch(175,.07,.024,'triangle',76)});
 phase='play';$('menu').hidden=true;$('win').hidden=true;$('hud').hidden=false;$('controls').hidden=false;$('count').textContent='0/10';hideHint();audioStart();
}
function showMenu(){phase='menu';clearInput();drag=null;hideHint();$('win').hidden=true;$('menu').hidden=false;$('hud').hidden=true;$('controls').hidden=true;if(master)master.gain.value=0}
function hideHint(){clearTimeout(hintTimer);$('hint').classList.remove('visible')}
function hint(id,sticky=false){clearTimeout(hintTimer);$('hint').textContent=words[mode][id];$('hint').classList.add('visible');if(!sticky)hintTimer=setTimeout(hideHint,2400)}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{audioStart();assets.then(()=>begin(+b.dataset.mode))});
$('home').onclick=$('choose').onclick=showMenu;$('again').onclick=()=>begin(mode);
function release(){for(const l of links){Composite.remove(engine.world,l.joint);l.item.carrier=null}links=[];charge=false;pitch(180,.15,.045,'triangle',65)}
function clearInput(){keys.clear();touches.clear();held.clear();document.querySelectorAll('.held').forEach(b=>b.classList.remove('held'))}
function refresh(){held.clear();for(const a of [...keys,...touches.values()])held.add(a);document.querySelectorAll('[data-action]').forEach(b=>b.classList.toggle('held',held.has(b.dataset.action)))}
function press(a){if(a==='release')release();if(a==='down')charge=true}
document.querySelectorAll('[data-action]').forEach(b=>{
 b.onpointerdown=e=>{e.preventDefault();if(phase!=='play')return;b.setPointerCapture(e.pointerId);touches.set(e.pointerId,b.dataset.action);press(b.dataset.action);refresh()};
 b.onlostpointercapture= b.onpointerup=b.onpointercancel=e=>{touches.delete(e.pointerId);refresh()};
 b.onclick=e=>{if(e.detail===0&&b.dataset.action==='release')release()};
});
const keyMap={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Space:'release'};
window.addEventListener('keydown',e=>{const a=keyMap[e.code];if(!a||phase!=='play')return;e.preventDefault();if(!keys.has(a)){keys.add(a);press(a);refresh()}});
window.addEventListener('keyup',e=>{keys.delete(keyMap[e.code]);refresh()});
window.addEventListener('blur',()=>{clearInput();resetDrag()});
function magnet(){
 if(!charge||!held.has('down'))return;
 const near=scrap.filter(s=>!s.carrier&&Math.abs(s.body.position.x-crane.x)<Math.max(76,s.w*.44)&&s.body.position.y>crane.y-9&&s.body.position.y-crane.y<Math.max(82,s.h*.54+25));
 near.sort((a,b)=>a.body.position.y-b.body.position.y);
 for(const s of near.slice(0,4-links.length)){
  if(s.body.isStatic){
   Body.setStatic(s.body,false);
   for(const other of scrap){
    const o=other.body.position,p=s.body.position;
    if(other!==s&&other.body.isStatic&&o.y<p.y&&p.y-o.y<(s.h+other.h)*.43&&Math.abs(o.x-p.x)<(s.w+other.w)*.34)Body.setStatic(other.body,false);
   }
  }
  const dx=clamp(s.body.position.x-crane.x,-47,47),dy=25+links.length*7;
  const joint=Constraint.create({pointA:{x:crane.x+dx,y:crane.y+dy},bodyB:s.body,length:6,stiffness:.16,damping:.22});
  Composite.add(engine.world,joint);links.push({joint,item:s,dx,dy});s.carrier='magnet';pitch(115,.09,.035,'triangle',170);
 }
}
function updateBins(dt){
 for(const b of bins){
  b.x+=20*dt;
  for(const s of scrap){
   if(s.carrier==='magnet'||s.body.isStatic)continue;
   const p=s.body.position;
   s.body.collisionFilter.mask=p.x>728?3:1;
   if(!s.carrier&&p.x>728&&Math.abs(p.x-b.x)<84&&p.y>297&&p.y<397&&s.body.velocity.y>=-.8){s.carrier=b}
   if(s.carrier===b)Body.translate(s.body,{x:20*dt,y:0});
  }
  const wrapped=b.x>1524;
  if(wrapped){
   scrap=scrap.filter(s=>{if(s.carrier!==b)return true;Composite.remove(engine.world,s.body);return false});
   b.x-=930;
  }
  for(const {body,dx,dy} of b.parts)Body.setPosition(body,{x:b.x+dx,y:360+dy},!wrapped);
 }
}
function covers(s,f){
 const p=s.body.position,dx=f.x-p.x,dy=f.y-p.y,a=s.body.angle;
 if(s.carrier||Math.abs(dx)>130||Math.abs(dy)>130)return false;
 return Math.abs(dx*Math.cos(a)+dy*Math.sin(a))<s.w*.43+10&&Math.abs(dy*Math.cos(a)-dx*Math.sin(a))<s.h*.42+10;
}
function step(){
 const dt=1/60;elapsed+=dt;if(phase==='menu')return;
 if(phase==='play'){
 const vx=(Number(held.has('right'))-Number(held.has('left')))*5.5;
 crane.v=vx?crane.v+(vx-crane.v)*.19:0;crane.x=clamp(crane.x+crane.v,156,1254);
 crane.y=clamp(crane.y+(Number(held.has('down'))-Number(held.has('up')))*3.7,164,550);
 if(hum)hum.frequency.setTargetAtTime(held.size?76:48,audioCtx.currentTime,.18);
 magnet();for(const l of links){l.joint.pointA.x=crane.x+l.dx;l.joint.pointA.y=crane.y+l.dy}
 updateBins(dt);Engine.update(engine,1000/60);
 for(const f of finds){
  if(f.state==='hidden'&&!scrap.some(s=>covers(s,f)))f.state='free';
  if(f.state==='return'){f.x+=(f.homeX-f.x)*.22;f.y+=(f.homeY-f.y)*.22;if(Math.abs(f.x-f.homeX)+Math.abs(f.y-f.homeY)<1)f.state='free'}
  if(f.state==='collect'){f.y+=4;f.scale*=.94;if(f.scale<.15){f.state='done';if(count===10&&finds.every(i=>i.state==='done'))finish()}}
 }
 }
 for(const p of particles){p.x+=p.vx;p.y+=p.vy;p.vy+=.048;p.a+=p.spin}particles=particles.filter(p=>p.y<730);
}
function pos(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*1280/r.width,y:(e.clientY-r.top)*720/r.height}}
function resetDrag(){if(drag){drag.f.state='return';drag=null;hideHint()}}
function targetAt(p){return [...finds].reverse().find(f=>f.state==='free'&&Math.abs(p.x-f.x)<39&&Math.abs(p.y-f.y)<32)}
canvas.onpointerdown=e=>{if(phase!=='play'||drag)return;const p=pos(e),f=targetAt(p);if(!f)return;canvas.setPointerCapture(e.pointerId);f.state='drag';drag={f,id:e.pointerId,dx:f.x-p.x,dy:f.y-p.y};hint(f.id,true)};
canvas.onpointermove=e=>{const p=pos(e);if(!drag){canvas.style.cursor=phase==='play'&&targetAt(p)?'grab':'default';return}if(e.pointerId!==drag.id)return;drag.f.x=clamp(p.x+drag.dx,30,1250);drag.f.y=clamp(p.y+drag.dy,56,630)};
canvas.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const {f}=drag,p=pos(e);drag=null;
 if(p.x<225&&p.y>390&&p.y<586){f.state='collect';f.scale=1;f.x=clamp(p.x,44,176);f.y=clamp(p.y,457,524);count++;$('count').textContent=count+'/10';pitch(660,.12,.065);setTimeout(()=>pitch(880,.16,.04),90)}
 else f.state='return';hint(f.id)};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)resetDrag()};
function finish(){phase='win';clearInput();hideHint();$('controls').hidden=true;$('win').hidden=false;for(let i=0;i<180;i++)particles.push({x:Math.random()*1280,y:-Math.random()*500,vx:Math.random()*3-1.5,vy:1+Math.random()*3,a:0,spin:Math.random()*.22,color:['#f8b13c','#61cac2','#b385da','#f47565'][i%4]});[523,659,784,1046].forEach((n,i)=>setTimeout(()=>pitch(n,.25,.045),i*105))}
function drawBelt(){
 // Retain the painted conveyor housing; animate its tread and existing roller hubs.
 ctx.save();ctx.beginPath();ctx.moveTo(709,412);ctx.lineTo(746,389);ctx.lineTo(1280,389);ctx.lineTo(1280,412);ctx.closePath();ctx.clip();
 for(let x=670+(elapsed*20)%32;x<1320;x+=32)line(x,414,x+27,386,'#304358',2.5);
 ctx.restore();
 for(let x=754;x<1290;x+=77.6){
  const a=elapsed*1.15;ctx.save();ctx.translate(x,434);ctx.rotate(a);
  line(-6,0,6,0,'#94a2b7',3);line(0,-5,0,5,'#94a2b7',3);ctx.restore();
 }
}
function drawScene(){
 if(!art.hall?.naturalWidth)return;
 ctx.drawImage(art.hall,0,0,1280,720);
 const x=crane.x,y=crane.y;
 ctx.beginPath();ctx.moveTo(x+64,77);ctx.bezierCurveTo(x+90,175,x+190,163,x+242,81);ctx.strokeStyle='#1e2b38';ctx.lineWidth=5;ctx.stroke();
 line(x,84,x,y-47,'#253039',9);line(x+1,84,x+1,y-47,'#9eacb0',3);
 for(let cy=88;cy<y-47;cy+=9)line(x-3,cy+3,x+3,cy,'#46535a',2);
 sprite('5-0',x,53,204,103);round(x+81,33,6,5,2,Math.sin(elapsed*3)>.5?'#ffeb88':'#d3913b');
 drawBelt();
 ctx.save();ctx.beginPath();ctx.rect(705,250,575,182);ctx.clip();
 for(const b of bins)sprite('5-'+(2+b.color),b.x,353,216,104);
 ctx.restore();
 for(const f of finds)if(f.state==='hidden')drawFind(f);
 for(const s of scrap){const p=s.body.position;sprite(s.key,p.x,p.y,s.w,s.h,s.body.angle)}
 // Foreground wall of each skip conceals the bottom of the load.
 ctx.save();ctx.beginPath();ctx.rect(705,250,575,182);ctx.clip();
 for(const b of bins){const im=art['5-'+(2+b.color)],cut=.39;ctx.drawImage(im,0,im.height*cut,im.width,im.height*(1-cut),b.x-108,301+104*cut,216,104*(1-cut))}
 ctx.restore();
 sprite('5-1',crane.x,crane.y-6,191,123,crane.v*.005);
 sprite('5-4',112,489,224,184);
 for(const f of finds)if(f.state!=='hidden'&&f.state!=='done'&&f.state!=='drag')drawFind(f);
 if(drag)drawFind(drag.f);
 for(const p of particles){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);rect(-4,-2,9,5,p.color);ctx.restore()}
}
function drawFind(f){const k=mode+'-'+f.id,scale=f.state==='collect'?f.scale:1;
 if(f.state==='free'||f.state==='drag'){ctx.save();ctx.shadowColor='#fff4b1';ctx.shadowBlur=7;fit(k,f.x,f.y,74,63);ctx.restore()}else fit(k,f.x,f.y,74*scale,63*scale)}
let prev=0,acc=0;
function frame(t){const dt=Math.min((t-prev)/1000,.08);prev=t;if(phase!=='menu'){acc+=dt;while(acc>=1/60){step();acc-=1/60}drawScene()}requestAnimationFrame(frame)}
requestAnimationFrame(frame);
