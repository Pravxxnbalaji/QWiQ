'use strict';
function studioMesh(type){
 const faces=[],parts=[],steel='#adb4c1',ink='#303442',snow='#eeeeef',red='#e21d3d',glass='#345878';
 let part;
 function group(name,detail,shift){part={name,detail,shift};parts.push(part)}
 // Loft between cross sections. Each ring is [axis position, radius A, radius B, centre A, centre B].
 function loft(rings,color,axis='z',n=32,power=1){
   const pow=v=>Math.sign(v)*Math.pow(Math.abs(v),power);
   const loops=rings.map(([t,w,h,x=0,y=0])=>Array.from({length:n},(_,i)=>{
     const a=i*Math.PI*2/n,u=x+w*pow(Math.cos(a)),v=y+h*pow(Math.sin(a));
     return axis==='x'?[t,u,v]:axis==='y'?[u,t,v]:[u,v,t];
   }));
   const face=vertices=>faces.push({vertices,color,part});
   face(loops[0].slice().reverse());face(loops.at(-1));
   loops.slice(1).forEach((ring,i)=>ring.forEach((v,j)=>{let k=(j+1)%n;face([loops[i][j],loops[i][k],ring[k],v])}));
 }
 function block(x,y,z,w,h,d,c){loft([[z-d/2,w*.47,h*.47,x,y],[z-d*.4,w/2,h/2,x,y],[z+d*.4,w/2,h/2,x,y],[z+d/2,w*.47,h*.47,x,y]],c,'z',20,.23)}
 function disk(z,r,d,c,x=0,y=0){loft([[z,r,r,x,y],[z+d,r,r,x,y]],c)}
 if(type==='camera'){
   group('Body','Houses the sensor and controls.',[-.5,0,0]);block(0,0,0,2.65,1.6,.74,ink);block(-1.04,0,.4,.5,1.48,.44,'#202128');block(.1,.95,0,.98,.32,.6,'#28282b');
   for(let i=0;i<20;i++){const x=-.41+i*.051;block(x,1.11+.065*Math.cos(i*.95),.03,.07,.15,.49,i%2?'#3b3b40':'#48484c')}
   block(-.84,.2,.43,.13,.16,.06,steel);
   block(-.97,.86,0,.37,.15,.32,ink);
   group('Lens barrel','Holds the optical elements in front of the sensor.',[0,0,.46]);disk(.36,.75,.22,steel,.16);disk(.58,.69,.43,ink,.16);for(let z=.6;z<1;z+=.05)disk(z,.705,.016,'#161619',.16);disk(1.01,.66,.07,'#222327',.16);
   group('Front element','Admits light through the lens.',[0,0,1]);disk(1.08,.56,.08,'#131821',.16);disk(1.16,.43,.03,glass,.16);disk(1.19,.25,.02,'#15283e',.16);disk(1.21,.065,.01,snow,.03,.14);
 }else if(type==='watch'){
   group('Strap','Wraps around the wrist.',[0,-.45,-.34]);block(0,0,-.17,.94,3.4,.22,'#28524a');for(let i=0;i<4;i++)disk(-.05,.044,.01,steel,0,-1-i*.16);
   group('Case','Protects the electronics and carries the side button.',[0,0,.22]);block(0,0,0,1.64,1.79,.48,'#275349');block(.86,.26,0,.14,.36,.24,steel);
   group('Display','Shows time and activity information.',[0,.33,.9]);block(0,0,.28,1.51,1.66,.11,'#131620');disk(.34,.57,.025,'#50ad8b');disk(.37,.49,.02,ink);block(0,.19,.42,.054,.43,.03,snow);block(.15,0,.42,.34,.055,.03,snow);
 }else if(type==='shoe'){
   const xs=[[-1.65,.17,.12],[-1.47,.46,.04],[-.95,.59,0],[-.48,.54,0],[.28,.4,0],[.92,.46,0],[1.39,.42,.03],[1.52,.29,.08]];
   group('Outsole','The ground-facing tread provides grip.',[0,-.56,0]);loft(xs.map(([x,w,y])=>[x,.095,w,y-.46]),'#ad442b','x',20,.5);
   group('Midsole','Cushions the foot between the tread and upper.',[0,-.12,0]);loft(xs.map(([x,w,y])=>[x,.18,w*1.02,y-.25]),'#343438','x',20,.5);
   group('Upper','Supports the foot from toe to heel.',[0,.45,0]);loft(xs.map(([x,w,y],i)=>{let h=[.08,.14,.2,.24,.43,.46,.48,.38][i];return [x,h,w*.95,y+h-.13]}),'#23252b','x',24,.72);
   group('Laces','Tighten the upper across the instep.',[0,.96,0]);for(let i=0;i<5;i++)block(-.64+i*.19,.335+i*.09,0,.08,.07,.8,ink);
 }else if(type==='audio'){
   group('Headband','Spans the crown of the head.',[0,.62,0]);
   const arc=Array.from({length:33},(_,i)=>{let a=i*Math.PI/32;return [0,1].flatMap(j=>[1.21,1.03].map(v=>[v*Math.cos(a),v*Math.sin(a)+.12,j?.23:-.23]))});
   for(let i=1;i<arc.length;i++)for(const [a,b] of [[0,1],[1,3],[3,2],[2,0]])faces.push({vertices:[arc[i-1][a],arc[i][a],arc[i][b],arc[i-1][b]],part,color:snow});
   for(const side of [-1,1]){
     group(side<0?'Left cup':'Right cup','Contains the speaker driver.',[side*.66,-.15,0]);
     block(side*1.11,-.16,0,.18,.61,.32,steel);
     loft([[side*1.3,.42,.36,-.61],[side*1.19,.65,.5,-.61],[side*.92,.66,.51,-.61]],snow,'x');
     group(side<0?'Left pad':'Right pad','Soft padding forms a seal around the ear.',[side*.06,-.42,0]);loft([[side*.91,.65,.5,-.61],[side*.65,.62,.46,-.61]],snow,'x');
   }
 }else{
   group('Grille','Protects the speaker drivers.',[0,0,0]);loft([[-1.25,.62,.62],[0,.72,.72],[1.25,.62,.62]],steel,'x',40);
   for(let i=-10;i<=10;i++){let x=i*.11,r=.725-Math.abs(x)*.08;loft([[x,r,r],[x+.022,r,r]],snow,'x')}
   group('End caps','Protect the ends of the enclosure.',[0,-.69,0]);for(const s of [-1,1])loft([[s*1.25,.63,.63],[s*1.43,.58,.58]],snow,'x');
   group('Controls','Power and volume controls sit along the top.',[0,.65,0]);block(0,.7,0,.96,.1,.25,ink);for(let i=-1;i<=1;i++)block(i*.28,.78,0,.15,.05,.13,red);
 }
 return {faces,parts};
}
function mountStudio(type,stage,paused){
 const {faces,parts}=studioMesh(type),canvas=stage.querySelector('canvas'),ctx=canvas.getContext('2d'),info=stage.querySelector('output');
 let yaw=-.49,pitch=.22,zoom=1,explode=0,target=0,selected=null,drag,frame,drawn=[],auto=true;
 const buttons=stage.querySelector('.part-list');
 buttons.replaceChildren();
 function pick(p){
   selected=selected===p?null:p;
   info.textContent=selected?selected.name+' · '+selected.detail:'Drag to turn · Tap a part · Illustrative model';
   [...buttons.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(parts[i]===selected)));render();
 }
 for(const p of parts){const b=document.createElement('button');b.textContent=p.name;b.onclick=()=>pick(p);buttons.append(b)}
 function render(){
   const w=canvas.width,h=canvas.height,cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
   const project=([x,y,z],offset)=>{
     x+=offset[0]*explode;y+=offset[1]*explode;z+=offset[2]*explode;
     const u=x*cy+z*sy,v=z*cy-x*sy,d=v*cx+y*sx,k=Math.min(w,h)*zoom*1.63/(7.8-d);
     return [w/2+u*k,h/2-(y*cx-v*sx)*k,d];
   };
   drawn=faces.map(f=>{
     const points=f.vertices.map(v=>project(v,f.part.shift)),[a,b,c]=points;
     const ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
     for(const v of [ab,ac])v[2]*=h*.21;
     const [x,y,z]=ab,[l,m,n]=ac,N=[y*n-z*m,z*l-x*n,x*m-y*l];
     const light=.53+.53*Math.abs((N[0]*.33+N[1]*.58+N[2]*.74)/(Math.hypot(...N)||1));
     const color=selected===f.part?'#f32748':f.color;
     const path=new Path2D();points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
     return {path,part:f.part,d:points.reduce((s,p)=>s+p[2],0)/points.length,color:'rgb('+[1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*light)).join(',')+')'};
   }).sort((a,b)=>a.d-b.d);
   ctx.clearRect(0,0,w,h);
   for(const f of drawn){ctx.fillStyle=ctx.strokeStyle=f.color;ctx.lineWidth=.65;ctx.fill(f.path);ctx.stroke(f.path)}
 }
 function resize(){canvas.width=canvas.clientWidth*1.6;canvas.height=canvas.clientHeight*1.6;render()}
 const observer=new ResizeObserver(resize);observer.observe(canvas);
 canvas.onpointerdown=e=>{auto=false;drag=[e.clientX,e.clientY,yaw,pitch];canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(drag){yaw=drag[2]+(e.clientX-drag[0])*.012;pitch=Math.max(-1.45,Math.min(1.45,drag[3]+(e.clientY-drag[1])*.012));render()}};
 canvas.onpointerup=e=>{
   if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<5){
     const r=canvas.getBoundingClientRect(),f=drawn.slice().reverse().find(f=>ctx.isPointInPath(f.path,(e.clientX-r.left)*canvas.width/r.width,(e.clientY-r.top)*canvas.height/r.height));
     pick(f?.part||null);
   }drag=null;
 };
 canvas.onpointercancel=()=>drag=null;
 canvas.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();auto=false;yaw+=e.key==='ArrowRight'?.2:e.key==='ArrowLeft'?-.2:0;pitch+=e.key==='ArrowDown'?.2:e.key==='ArrowUp'?-.2:0;render()}};
 const split=(stage.closest?.('.visual-hero')||stage).querySelector('[data-split]');split.textContent='Separate parts';split.onclick=()=>{target=1-target;split.textContent=target?'Assemble':'Separate parts';if(paused()){explode=target;render()}};
 (stage.closest?.('.visual-hero')||stage).querySelector('[data-zoom]').onclick=()=>{zoom=zoom===1?1.3:1;render()};
 let last=0;
 function tick(t){
   if(t-last>35&&!document.hidden&&stage.getBoundingClientRect().bottom>0){
     last=t;let changed=false;
     if(auto&&!paused()&&!selected){yaw+=.009;changed=true}
     if(explode!==target){explode=Math.abs(target-explode)<.01||paused()?target:explode+(target-explode)*.16;changed=true}
     if(changed)render();
   }
   frame=requestAnimationFrame(tick);
 }
 pick(null);resize();tick(0);
 return ()=>{cancelAnimationFrame(frame);observer.disconnect();buttons.replaceChildren();info.textContent='';ctx.clearRect(0,0,canvas.width,canvas.height);canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onkeydown=canvas.onpointercancel=null};
}
