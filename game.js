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
const assets=Promise.all(['hall',...Array.from({length:6},(_,i)=>Array.from({length:i===5?6:10},(_,j)=>i+'-'+j)).flat()].map(load));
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
  const body=wall(x+dx,470+dy,w,h);body.collisionFilter.category=2;
  b.parts.push({dx,dy,body});
 }
 return b;
}
function begin(m){
 if(engine){Composite.clear(engine.world,false);Engine.clear(engine)}
 mode=m;engine=Engine.create({positionIterations:8,velocityIterations:6});engine.gravity.y=1.12;
 scrap=[];links=[];finds=[];bins=[];particles=[];clearInput();count=0;drag=null;charge=true;elapsed=0;crane={x:450,y:194,v:0};
 wall(640,610,1500,24);wall(153,400,14,450);wall(1300,395,24,500);
 const order=Array.from({length:10},(_,i)=>i);
 for(let i=9;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
 order.forEach((id,i)=>{const x=214+(i%5)*114+(i>=5?30:0),y=i>=5?555:501;finds.push({id,x,y,homeX:x,homeY:y,state:'hidden'})});
 for(let row=0;row<4;row++)for(let col=0;col<7;col++){
  if(row===3&&(col===0||col===6))continue;
  const id=(col*3+row*7)%10,key='4-'+id,w=[108,74,123,56,114,76,136,88,102,87][id]*(.85+Math.random()*.26),h=w*art[key].height/art[key].width;
  const x=210+col*82+(row%2)*10,y=550-row*73;
  const body=(id===1||id===5)?Bodies.circle(x,y,w*.43,{friction:.7}):Bodies.rectangle(x,y,w*.85,h*.79,{chamfer:{radius:7},friction:.68});
  body.collisionFilter.mask=1;Body.setAngle(body,(Math.random()-.5)*.9);addBody(body);scrap.push({body,w,h,key,carrier:null});
 }
 bins=[makeBin(900,0),makeBin(1285,1)];
 for(let i=0;i<90;i++)Engine.update(engine,1000/60);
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
 if(!charge)return;
 const near=scrap.filter(s=>!s.carrier&&Math.abs(s.body.position.x-crane.x)<76&&s.body.position.y>crane.y-9&&s.body.position.y-crane.y<82);
 near.sort((a,b)=>a.body.position.y-b.body.position.y);
 for(const s of near.slice(0,4-links.length)){
  const dx=clamp(s.body.position.x-crane.x,-47,47),dy=25+links.length*7;
  const joint=Constraint.create({pointA:{x:crane.x+dx,y:crane.y+dy},bodyB:s.body,length:6,stiffness:.16,damping:.22});
  Composite.add(engine.world,joint);links.push({joint,item:s,dx,dy});s.carrier='magnet';pitch(115,.09,.035,'triangle',170);
 }
}
function updateBins(dt){
 for(const b of bins){
  b.x+=20*dt;
  for(const s of scrap){
   if(s.carrier==='magnet')continue;
   const p=s.body.position;
   s.body.collisionFilter.mask=p.x>765?3:1;
   if(!s.carrier&&p.x>764&&Math.abs(p.x-b.x)<84&&p.y>438&&p.y<505&&s.body.velocity.y>=-.8){s.carrier=b}
   if(s.carrier===b)Body.translate(s.body,{x:20*dt,y:0});
  }
  const wrapped=b.x>1450;
  if(wrapped){
   scrap=scrap.filter(s=>{if(s.carrier!==b)return true;Composite.remove(engine.world,s.body);return false});
   b.x-=770;
  }
  for(const {body,dx,dy} of b.parts)Body.setPosition(body,{x:b.x+dx,y:470+dy},!wrapped);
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
 crane.v=vx?crane.v+(vx-crane.v)*.19:0;crane.x=clamp(crane.x+crane.v,183,1254);
 crane.y=clamp(crane.y+(Number(held.has('down'))-Number(held.has('up')))*3.7,142,571);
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
 if(p.x<169&&p.y>425&&p.y<615){f.state='collect';f.scale=1;f.x=clamp(p.x,39,126);f.y=clamp(p.y,457,524);count++;$('count').textContent=count+'/10';pitch(660,.12,.065);setTimeout(()=>pitch(880,.16,.04),90)}
 else f.state='return';hint(f.id)};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)resetDrag()};
function finish(){phase='win';clearInput();hideHint();$('controls').hidden=true;$('win').hidden=false;for(let i=0;i<180;i++)particles.push({x:Math.random()*1280,y:-Math.random()*500,vx:Math.random()*3-1.5,vy:1+Math.random()*3,a:0,spin:Math.random()*.22,color:['#f8b13c','#61cac2','#b385da','#f47565'][i%4]});[523,659,784,1046].forEach((n,i)=>setTimeout(()=>pitch(n,.25,.045),i*105))}
function drawBelt(){
 for(let x=820;x<1280;x+=172){rect(x,487,22,108,'#344f64');rect(x+4,493,9,96,'#8ca6b0');round(x-10,584,43,10,3,'#d39836')}
 round(760,513,565,57,26,'#354a60','#25394a');round(766,516,555,41,20,'#7896aa');round(774,520,543,33,16,'#334859');
 for(let x=785;x<1300;x+=49){const a=elapsed*1.45;ctx.beginPath();ctx.arc(x,537,14,0,Math.PI*2);ctx.fillStyle='#adbfcb';ctx.fill();line(x-Math.cos(a)*9,537-Math.sin(a)*9,x+Math.cos(a)*9,537+Math.sin(a)*9,'#597185',4);round(x-3,534,6,6,3,'#d6e6eb')}
 rect(780,508,500,8,'#243e4f');for(let x=780+(elapsed*20)%23;x<1295;x+=23)line(x,509,x-7,515,'#79909b',3)
}
function drawScene(){
 if(!art.hall?.complete||!art.hall.naturalWidth)return;
 ctx.drawImage(art.hall,0,0,1280,720);ctx.save();ctx.beginPath();ctx.arc(1211,290,49,0,Math.PI*2);ctx.clip();sprite('5-5',1211,290,126,126,elapsed*.8);ctx.restore();
 rect(0,32,1280,20,'#764729');rect(0,28,1280,15,'#f49a22');rect(0,25,1280,5,'#ffe199');rect(0,51,1280,5,'#314450');
 for(let x=15;x<1280;x+=90)round(x,35,5,5,2,'#654a39');
 // The cable runs from the trolley drum to the lifting eye.
 line(crane.x-3,66,crane.x-3,crane.y-24,'#243844',5);line(crane.x+3,66,crane.x+3,crane.y-24,'#8a9ea8',3);
 for(let y=74;y<crane.y-28;y+=10)line(crane.x-4,y+4,crane.x+3,y,'#556872',2);
 sprite('5-0',crane.x,57,133,80);round(crane.x+40,40,8,7,3,Math.sin(elapsed*4)>.3?'#ffed70':'#dc8f19');
 drawBelt();
 ctx.save();ctx.beginPath();ctx.rect(764,317,516,210);ctx.clip();
 for(const b of bins)sprite('5-'+(2+b.color),b.x,470,207,88);
 ctx.restore();
 for(const f of finds)if(f.state==='hidden')drawFind(f);
 for(const s of scrap){const p=s.body.position;sprite(s.key,p.x,p.y,s.w,s.h,s.body.angle)}
 // Foreground wall of each skip conceals the bottom of the load.
 ctx.save();ctx.beginPath();ctx.rect(764,317,516,210);ctx.clip();
 for(const b of bins){const im=art['5-'+(2+b.color)],cut=.39;ctx.drawImage(im,0,im.height*cut,im.width,im.height*(1-cut),b.x-103.5,426+88*cut,207,88*(1-cut))}
 ctx.restore();
 sprite('5-1',crane.x,crane.y,118,64,crane.v*.007);
 sprite('5-4',84,525,156,151);
 for(const f of finds)if(f.state!=='hidden'&&f.state!=='done'&&f.state!=='drag')drawFind(f);
 if(drag)drawFind(drag.f);
 for(const p of particles){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);rect(-4,-2,9,5,p.color);ctx.restore()}
}
function drawFind(f){const k=mode+'-'+f.id,scale=f.state==='collect'?f.scale:1;
 if(f.state==='free'||f.state==='drag'){ctx.save();ctx.shadowColor='#fff4b1';ctx.shadowBlur=7;fit(k,f.x,f.y,74,63);ctx.restore()}else fit(k,f.x,f.y,74*scale,63*scale)}
let prev=0,acc=0;
function frame(t){const dt=Math.min((t-prev)/1000,.08);prev=t;if(phase!=='menu'){acc+=dt;while(acc>=1/60){step();acc-=1/60}drawScene()}requestAnimationFrame(frame)}
requestAnimationFrame(frame);
