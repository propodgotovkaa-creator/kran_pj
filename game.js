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
function load(key){const img=new Image();art[key]=img;return new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src='art/'+key+'.webp?v=4'});}
const looseParts=['part3','part4','part5','part6','part7','4-4','4-7','4-8',...Array.from({length:8},(_,i)=>'hardware'+i)];
const assets=Promise.all(['hall','5-0','5-1','5-4',...looseParts,...words.flatMap((row,i)=>row.map((_,j)=>i+'-'+j))].map(load));
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const held=new Set(),keys=new Set(),touches=new Map();
let engine,mode=0,phase='menu',scrap=[],finds=[],turn=null,links=[],drag=null,elapsed=0,count=0,charge=true,particles=[],hintTimer=0;
let trip=null;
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
function begin(m){
 if(engine){Composite.clear(engine.world,false);Engine.clear(engine)}
 mode=m;engine=Engine.create({positionIterations:8,velocityIterations:6});engine.gravity.y=1.12;
 scrap=[];links=[];finds=[];turn=null;trip=null;particles=[];clearInput();count=0;drag=null;charge=true;elapsed=0;crane={x:571,y:209,v:0};
 wall(640,585,1500,24);wall(125,400,14,450);wall(1286,550,20,80);
 const bed=wall(1080,413,710,18);bed.label="belt";
 const order=Array.from({length:10},(_,i)=>i);
 for(let i=9;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 finds=order.map(id=>({id,state:'hidden'}));
 // Stagger separate bits of hardware into a low, irregular heap.
 const rows=[{n:13,y:545},{n:12,y:510},{n:11,y:477},{n:9,y:444},{n:7,y:414},{n:4,y:390}];
 rows.forEach(({n,y},row)=>{
  for(let col=0;col<n;col++){
   const pattern=['part3','hardware2','hardware0','hardware3','part4','hardware4','hardware1','hardware5','4-7','hardware7','hardware6','part5','4-4','part7','hardware1','hardware0','part6'];
   const key=pattern[(col*5+row*3)%pattern.length];
   const x=437+(col-(n-1)/2)*40+Math.sin(col*3+row)*11;
   const cy=y+Math.cos(col*4-row)*10;
   const w=(key==='part3'||key==='4-4'?91:59)+((col*13+row*7)%22);
   const h=w*art[key].height/art[key].width;
   const body=Bodies.rectangle(x,cy,w*.78,h*.72,{chamfer:{radius:6},friction:.64,density:.00065});
   Body.setAngle(body,Math.sin(col*4+row*3)*.64);Body.setStatic(body,true);addBody(body);
   scrap.push({body,w,h,key,carrier:null});
  }
 });
 Events.on(engine,'collisionStart collisionActive',detectLanding);
 Events.on(engine,'collisionStart',e=>{if(phase==='play'&&e.pairs.some(p=>Math.max(p.bodyA.speed,p.bodyB.speed)>5))pitch(175,.07,.024,'triangle',76)});
 phase='play';$('menu').hidden=true;$('win').hidden=true;$('hud').hidden=false;$('controls').hidden=false;$('count').textContent='0/10';hideHint();audioStart();
}
function showMenu(){phase='menu';clearInput();drag=null;hideHint();$('win').hidden=true;$('menu').hidden=false;$('hud').hidden=true;$('controls').hidden=true;if(master)master.gain.value=0}
function hideHint(){clearTimeout(hintTimer);$('hint').classList.remove('visible')}
function hint(id,sticky=false){clearTimeout(hintTimer);$('hint').textContent=words[mode][id];$('hint').classList.add('visible');if(!sticky)hintTimer=setTimeout(hideHint,2400)}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{audioStart();assets.then(()=>begin(+b.dataset.mode))});
$('home').onclick=$('choose').onclick=showMenu;$('again').onclick=()=>begin(mode);
function release(){for(const l of links){Composite.remove(engine.world,l.joint);l.item.carrier=null;l.item.body.collisionFilter.mask=0xffffffff}links=[];charge=false;pitch(180,.15,.045,'triangle',65)}
function clearInput(){keys.clear();touches.clear();held.clear();document.querySelectorAll('.held').forEach(b=>b.classList.remove('held'))}
function refresh(){held.clear();for(const a of [...keys,...touches.values()])held.add(a);document.querySelectorAll('[data-action]').forEach(b=>b.classList.toggle('held',held.has(b.dataset.action)))}
function tapMagnet(){
 if(trip){if(trip.stage==='return'&&!turn)trip=null;else return}
 if(links.length){
  if(crane.x>770){release();return}
  trip={stage:'lift',home:crane.x};return;
 }
 if(turn&&turn.f.state!=='buried')return;
 const candidates=scrap.filter(s=>!s.carrier&&s.body.position.x<720);
 const score=s=>Math.abs(s.body.position.x-crane.x)*2+s.body.position.y*.35;
 candidates.sort((a,b)=>score(a)-score(b));
 if(candidates.length){charge=true;trip={stage:'align',home:clamp(candidates[0].body.position.x,160,710)};}
}
function driveTrip(){
 const ride=trip;
 if(!ride)return;
 const move=(axis,to,speed)=>{const d=to-crane[axis];crane[axis]+=clamp(d,-speed,speed);return Math.abs(d)<=speed};
 if(ride.stage==='align'){
  if(crane.y>310){move('y',300,4.3);return}
  if(move('x',ride.home,5))ride.stage='lower';
 }else if(ride.stage==='lower'){
  move('y',550,4.1);magnet(true);
  if(links.length){ride.stage='gather';ride.ticks=0}
  else if(crane.y===550){trip=null}
 }else if(ride.stage==='gather'){
  magnet(true);if(++ride.ticks>=12)ride.stage='lift';
 }else if(ride.stage==='lift'){
  if(move('y',200,4.1))ride.stage='carry';
 }else if(ride.stage==='carry'){
  if(move('x',920,5.6)){release();ride.stage='return'}
 }else if(move('x',ride.home,5.2)){trip=null}
}
function press(a){
 if(a==='release'){tapMagnet();return}
 trip=null;if(a==='down')charge=true;
}
document.querySelectorAll('[data-action]').forEach(b=>{
 b.onpointerdown=e=>{e.preventDefault();if(phase!=='play')return;b.setPointerCapture(e.pointerId);touches.set(e.pointerId,b.dataset.action);press(b.dataset.action);refresh()};
 b.onlostpointercapture= b.onpointerup=b.onpointercancel=e=>{touches.delete(e.pointerId);refresh()};
 b.onclick=e=>{if(e.detail===0&&b.dataset.action==='release')tapMagnet()};
});
const keyMap={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',Space:'release'};
window.addEventListener('keydown',e=>{const a=keyMap[e.code];if(!a||phase!=='play')return;e.preventDefault();if(!keys.has(a)){keys.add(a);press(a);refresh()}});
window.addEventListener('keyup',e=>{keys.delete(keyMap[e.code]);refresh()});
window.addEventListener('blur',()=>{clearInput();resetDrag()});
function magnet(automatic=false){
 if(!charge||(!automatic&&!held.has('down'))||turn?.delivered||(!turn&&links.length))return;
 const near=scrap.filter(s=>!s.carrier&&Math.abs(s.body.position.x-crane.x)<Math.max(76,s.w*.44)&&s.body.position.y>crane.y-9&&s.body.position.y-crane.y<Math.max(links.length?105:82,s.h*.54+25));
 near.sort((a,b)=>a.body.position.y-b.body.position.y);
 for(const s of near.slice(0,4-links.length)){
  if(!turn){
   const f=finds.find(f=>f.state==='hidden');
   if(!f)return;
   const {x,y}=s.body.position;
   Object.assign(f,{x:clamp(x,245,685),y:clamp(y+9,338,546),homeX:clamp(x,245,685),homeY:clamp(y+9,338,546),state:'buried'});
   turn={f,cover:s,startX:x,startY:y,delivered:false};
  }
  if(s.body.isStatic)Body.setStatic(s.body,false);
  s.body.collisionFilter.mask=0;
  s.turn=turn;
  const dx=[-45,32,-12,54][links.length],dy=[65,65,85,83][links.length];
  const joint=Constraint.create({pointA:{x:crane.x+dx,y:crane.y+dy},bodyB:s.body,length:6,stiffness:.16,damping:.22});
  Composite.add(engine.world,joint);links.push({joint,item:s,dx,dy});s.carrier='magnet';pitch(115,.09,.035,'triangle',170);
 }
}
function carryMetal(){
 for(const s of scrap){
  if(s.carrier!=='belt')continue;
  const body=s.body;
  Body.setVelocity(body,{x:2.4,y:body.velocity.y});
  Body.setAngularVelocity(body,body.angularVelocity*.85);
 }
 scrap=scrap.filter(s=>{
  if(s.carrier!=='belt'||s.body.position.x<1340+s.w/2)return true;
  Composite.remove(engine.world,s.body);return false;
 });
}
function detectLanding(e){
 for(const pair of e.pairs){
  const {bodyA:a,bodyB:b}=pair;
  const movingBed=b=>b.label==='belt'||b.label==='beltCargo';
  const cargo=movingBed(a)?b:movingBed(b)?a:null;
  if(!cargo)continue;
  const s=scrap.find(s=>s.body===cargo);
  if(!s||s.carrier||s.body.isStatic||s.body.position.x<724||s.body.position.y>414)continue;
  cargo.label='beltCargo';
  s.carrier='belt';
  if(s.turn)s.turn.delivered=true;
 }
}
function step(){
 const dt=1/60;elapsed+=dt;if(phase==='menu')return;
 if(phase==='play'||phase==='win'){
 if(trip){driveTrip()}else{
 const vx=(Number(held.has('right'))-Number(held.has('left')))*5.5;
 crane.v=vx?crane.v+(vx-crane.v)*.19:0;crane.x=clamp(crane.x+crane.v,156,crane.y>330?728:1140);
 crane.y=clamp(crane.y+(Number(held.has('down')&&!links.length)-Number(held.has('up')))*3.7,164,crane.x>730?330:550);
 if(hum)hum.frequency.setTargetAtTime(held.size?76:48,audioCtx.currentTime,.18);
 magnet();}
 for(const l of links){l.joint.pointA.x=crane.x+l.dx;l.joint.pointA.y=crane.y+l.dy}
 carryMetal();Engine.update(engine,1000/60);
 if(turn?.f.state==='buried'){
  const t=turn,p=t.cover.body.position;
  if(Math.hypot(p.x-t.startX,p.y-t.startY)>22){t.f.state='free';t.f.revealedAt=elapsed;}
 }
 for(const f of finds){

  if(f.state==='return'){f.x+=(f.homeX-f.x)*.22;f.y+=(f.homeY-f.y)*.22;if(Math.abs(f.x-f.homeX)+Math.abs(f.y-f.homeY)<1)f.state='free'}
  if(f.state==='collect'){f.y+=4;f.scale*=.94;if(f.scale<.15){f.state='done';turn=null;if(count===10&&finds.every(i=>i.state==='done'))finish()}}
 }
 }
 for(const p of particles){p.x+=p.vx;p.y+=p.vy;p.vy+=.048;p.a+=p.spin}particles=particles.filter(p=>p.y<730);
}
function pos(e){const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*1280/r.width,y:(e.clientY-r.top)*720/r.height}}
function resetDrag(){if(drag){drag.f.state='return';drag=null;hideHint()}}
function onMagnet(p){return Math.abs(p.x-crane.x)<102&&Math.abs(p.y-crane.y+6)<66}
function targetAt(p){return [...finds].reverse().find(f=>f.state==='free'&&Math.abs(p.x-f.x)<39&&Math.abs(p.y-f.y)<32)}
canvas.onpointerdown=e=>{if(phase!=='play'||drag)return;const p=pos(e),f=targetAt(p);if(!f){if(onMagnet(p))tapMagnet();return}canvas.setPointerCapture(e.pointerId);f.state='drag';drag={f,id:e.pointerId,dx:f.x-p.x,dy:f.y-p.y};hint(f.id,true)};
canvas.onpointermove=e=>{const p=pos(e);if(!drag){canvas.style.cursor=phase==='play'&&targetAt(p)?'grab':phase==='play'&&onMagnet(p)?'pointer':'default';return}if(e.pointerId!==drag.id)return;drag.f.x=clamp(p.x+drag.dx,30,1250);drag.f.y=clamp(p.y+drag.dy,56,630)};
canvas.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const {f}=drag,p=pos(e);drag=null;
 if(p.x<225&&p.y>390&&p.y<586){f.state='collect';f.scale=1;f.x=clamp(p.x,44,176);f.y=clamp(p.y,457,524);count++;$('count').textContent=count+'/10';pitch(660,.12,.065);setTimeout(()=>pitch(880,.16,.04),90)}
 else f.state='return';hint(f.id)};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)resetDrag()};
function finish(){phase='win';clearInput();hideHint();$('controls').hidden=true;$('win').hidden=false;for(let i=0;i<180;i++)particles.push({x:Math.random()*1280,y:-Math.random()*500,vx:Math.random()*3-1.5,vy:1+Math.random()*3,a:0,spin:Math.random()*.22,color:['#f8b13c','#61cac2','#b385da','#f47565'][i%4]});[523,659,784,1046].forEach((n,i)=>setTimeout(()=>pitch(n,.25,.045),i*105))}
function drawBelt(){
 // Retain the painted conveyor housing; animate its tread and existing roller hubs.
 ctx.save();ctx.beginPath();ctx.moveTo(709,412);ctx.lineTo(746,389);ctx.lineTo(1280,389);ctx.lineTo(1280,412);ctx.closePath();ctx.clip();
 for(let x=670+(elapsed*144)%32;x<1320;x+=32)line(x,414,x+27,386,'#304358',2.5);
 ctx.restore();
 for(let x=754;x<1290;x+=77.6){
  const a=elapsed*7.2;ctx.save();ctx.translate(x,434);ctx.rotate(a);
  line(-6,0,6,0,'#94a2b7',3);line(0,-5,0,5,'#94a2b7',3);ctx.restore();
 }
}
function drawScene(){
 if(!art.hall?.naturalWidth)return;
 ctx.drawImage(art.hall,0,0,1280,720);
 const x=crane.x,y=crane.y;
 ctx.beginPath();ctx.moveTo(x+64,77);ctx.bezierCurveTo(x+70,165,824,163,832,68);ctx.strokeStyle='#1e2b38';ctx.lineWidth=5;ctx.stroke();
 round(826,60,13,12,3,'#475769');line(x,84,x,y-47,'#253039',9);line(x+1,84,x+1,y-47,'#9eacb0',3);
 for(let cy=88;cy<y-47;cy+=9)line(x-3,cy+3,x+3,cy,'#46535a',2);
 sprite('5-0',x,53,204,103);round(x+81,33,6,5,2,Math.sin(elapsed*3)>.5?'#ffeb88':'#d3913b');
 drawBelt();
 for(let i=scrap.length-1;i>=0;i--){const s=scrap[i];if(s.carrier!=='magnet')sprite(s.key,s.body.position.x,s.body.position.y,s.w,s.h,s.body.angle)}
 for(const f of finds)if(['free','return'].includes(f.state))drawFind(f);
 for(const {item:s} of links)sprite(s.key,s.body.position.x,s.body.position.y,s.w,s.h,s.body.angle);
 sprite('5-1',crane.x,crane.y-6,191,123,crane.v*.005);
 sprite('5-4',112,489,224,184);
 for(const f of finds)if(f.state==='collect')drawFind(f);
 if(drag)drawFind(drag.f);
 for(const p of particles){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);rect(-4,-2,9,5,p.color);ctx.restore()}
}
function drawFind(f){const k=mode+'-'+f.id,scale=f.state==='collect'?f.scale:1;
 if(['revealed','free','drag','return'].includes(f.state)){
  ctx.save();const reveal=Math.min(1,(elapsed-(f.revealedAt||0))*5+.2);
  ctx.globalAlpha=reveal;ctx.translate(f.x,f.y);ctx.scale(.88+.12*reveal,.88+.12*reveal);
  ctx.shadowColor='#fff6be';ctx.shadowBlur=8;fit(k,0,0,84,74);ctx.restore();
 }else fit(k,f.x,f.y,74*scale,63*scale)}
function resizeCanvas(){
 const bounds=canvas.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1);
 const w=Math.max(1,Math.round(bounds.width*ratio)),h=Math.max(1,Math.round(bounds.height*ratio));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 ctx.setTransform(w/1280,0,0,h/720,0,0);ctx.imageSmoothingQuality='high';
}
new ResizeObserver(resizeCanvas).observe(canvas);resizeCanvas();
let prev=0,acc=0;
function frame(t){const dt=Math.min((t-prev)/1000,.08);prev=t;if(phase!=='menu'){acc+=dt;while(acc>=1/60){step();acc-=1/60}drawScene()}requestAnimationFrame(frame)}
requestAnimationFrame(frame);
