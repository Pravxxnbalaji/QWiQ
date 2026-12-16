'use strict';
function worldPixel(p,z){
 const n=256*2**z,lat=Math.max(-85.05,Math.min(85.05,p.lat))*Math.PI/180;
 return [n*(p.lon+180)/360,n*(1-Math.asinh(Math.tan(lat))/Math.PI)/2];
}
function arrivalText(e){
 if(!e)return 'Delivery estimate pending';
 if(e.text)return e.text;
 if(e.eta)return 'Expected arrival · '+new Date(e.eta).toLocaleString();
 const date=new Date(e.date+'T23:59:59');
 if(date<Date.now())return 'Past the estimated date · Awaiting a new update';
 return 'Estimated by '+date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})+' · '+e.days+' working days from order · Time pending';
}
const transportIcons={bike:'🏍️',bus:'🚌',truck:'🚚',van:'🚐',car:'🚗',train:'🚆',plane:'✈️',ship:'🚢'};
function routeEndpoints(d){
 if(!d.destination||['Cancelled','Returned','Delivered','Completed','Awaiting test payment'].includes(d.status))return null;
 if(d.checkpoint){
   if(!['bike','bus','truck','van','car'].includes(d.estimate?.mode))return null;
   return [d.checkpoint,d.destination];
 }
 if(d.mode!=='demo')return null;
 const seed=Array.from(d.id).reduce((s,c)=>(Math.imul(s,31)+c.charCodeAt(0))>>>0,17);
 const angle=(seed*137.508%360)*Math.PI/180,p=d.destination;
 const radius=.045+(seed%80)/1000;
 return [d.origin||{lat:Math.max(-85,Math.min(85,p.lat+radius*Math.sin(angle))),lon:(p.lon+radius*Math.cos(angle)+540)%360-180},p];
}
function roadGeometry(json){
 const points=json.routes?.[0]?.geometry?.coordinates;
 if(json.code!=='Ok'||!Array.isArray(points)||points.length<2||points.length>150000)throw Error('No road');
 let length=0;
 const line=points.map(([lon,lat],i)=>{
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Invalid road');
   if(i)length+=Math.hypot(lat-points[i-1][1],((lon-points[i-1][0]+540)%360-180)*Math.cos(lat*Math.PI/180));
   return {lat,lon,length,pixel:worldPixel({lat,lon},0)};
 });
 if(!length)throw Error('Empty road');
 return line;
}
function alongRoad(line,t){
 const distance=line[line.length-1].length*t;
 let lo=0,hi=line.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(line[m].length<=distance)lo=m;else hi=m}
 const a=line[lo],b=line[hi],u=(distance-a.length)/(b.length-a.length||1);
 return {lat:a.lat+(b.lat-a.lat)*u,lon:(a.lon+((b.lon-a.lon+540)%360-180)*u+540)%360-180,index:lo};
}
// Accelerated demonstration, calculated from the immutable order time on every device.
const driveMs=30*60*1000;
function shipmentProgress(d,now=Date.now()){
 const placed=Date.parse(d.placedAt||d.date);
 if(!Number.isFinite(placed)||d.checkpoint||d.mode!=='demo'||!routeEndpoints(d))return null;
 const elapsed=Math.max(0,now-placed);
 const t=Math.min(1,Math.max(0,elapsed-15000)/driveMs);
 const stage=elapsed<5000?'Packing':elapsed<15000?'Ready for pickup':t<.08?'Dispatched':t<.33?'In transit':t<.67?'Sorting hub':t<1?'Out for delivery':'Delivered';
 return {stage,t};
}
function demoJourney(d,now,line){
 if(!line||d.checkpoint||!routeEndpoints(d))return null;
 const progress=shipmentProgress(d,now);if(!progress)return null;const {t}=progress;
 return {...alongRoad(line,t),ended:t===1,from:line[0],dest:d.destination,route:[line[0],alongRoad(line,1/3),alongRoad(line,2/3),line[line.length-1]],mode:t<.33?'truck':t<.67?'van':'bike'};
}
function course(a,b){
 if(!a||!b)return null;
 const [x,y]=worldPixel(a,0),[u,v]=worldPixel(b,0),dx=(u-x+384)%256-128;
 return Math.hypot(dx,v-y)<1e-9?null:(Math.atan2(dx,y-v)*180/Math.PI+360)%360;
}
// Keep the map and progress marker tied to checkout, including when OSRM is offline.
function estimatedLine(d){
 const ends=routeEndpoints(d);
 if(!ends||d.checkpoint||d.mode!=='demo')return null;
 const [a,b]=ends;
 if(a.lat===b.lat&&a.lon===b.lon)return null;
 const line=roadGeometry({code:'Ok',routes:[{geometry:{coordinates:ends.map(p=>[p.lon,p.lat])}}]});
 line.estimated=true;
 return line;
}
function parcelDisplay(d,road,now){
 const demo=demoJourney(d,now,road||estimatedLine(d));
 const reported=d.checkpoint;
 if(reported)return {pkg:reported,mode:reported.transport||d.estimate?.mode||'unknown',label:reported.gps&&now-Date.parse(reported.at)<50000?'Parcel GPS':'Last report'};
 if(demo)return {pkg:demo,demo,mode:demo.mode,label:demo.ended?'Demo delivered':!road||road.estimated?'Estimated position':'Demo delivery'};
 if(d.mode!=='demo'||['Cancelled','Returned','Completed','Delivered','Awaiting test payment'].includes(d.status))return {};
 const pkg=routeEndpoints(d)?.[0]||d.origin||{lat:17.385,lon:78.487};
 return pkg?{pkg,mode:'truck',label:'Demo dispatch'}:{};
}
function liveOrder(d,epoch){
 const host=$('#liveOrder'),screen=host.querySelector('[data-screen]'),note=host.querySelector('output'),here=host.querySelector('[data-here]');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),tiles=new Map(),pins=new Map();
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const controls=document.createElement('div');controls.className='live-controls';
 host.querySelector('[data-focus]').replaceChildren(controls);
 screen.replaceChildren(canvas);screen.hidden=false;
 let watch=null,me=null,gpsError='',offline=false,loading=false,active=true,frame=0,previous=null;
 let view,target,focus='all',w,h,lastControls='',lastTime=0,vx=0,vy=0;
 const valid=()=>active&&host.isConnected&&panel.open&&panelView==='q14-tracking'&&epoch===q14TrackEpoch;
 const finished=()=>['Delivered','Completed','Cancelled','Returned'].includes(d.status);
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const wrap=n=>n-256*Math.round(n/256);
 const routeChoiceKey='route:'+d.id;
 let road=null,roadKey='',routeState='',request,allowRoad=d.routeConsent===true||typeof read==='function'&&read(routeChoiceKey,'')===JSON.stringify(d.destination);
 const timeline=document.createElement('p');timeline.className='notice';host.append(timeline);
 function updateStage(){
   const progress=shipmentProgress(d);
   const label=progress?'Demo · '+progress.stage+' · '+Math.floor(progress.t*100)+'%':d.status;
   if($('#trackingState').textContent!==label)$('#trackingState').textContent=label;
   timeline.hidden=!progress;
   if(progress){
    const icon=progress.t<.33?'🚚':progress.t<.67?'🚐':'🏍️';
    const text=icon+' '+progress.stage+' · '+Math.round(progress.t*100)+'% of demo journey';
    if(timeline.textContent!==text)timeline.textContent=text;
    if(progress.t===1)$('#deliveryEstimate').textContent='Demo complete · Vehicle at delivery point';
   }
 }

 const routeButton=document.createElement('button');
 routeButton.className='btn outline';routeButton.type='button';
 routeButton.textContent='Show road route';
 const disclosure=document.createElement('small');
 disclosure.textContent='Routing shares the start and drop coordinates with OSRM. Your blue GPS marker stays private.';
 host.append(disclosure,routeButton);
 routeButton.onclick=()=>{allowRoad=true;if(typeof save==='function')save(routeChoiceKey,JSON.stringify(d.destination));roadKey='';loadRoad()};
 async function loadRoad(){
   const ends=routeEndpoints(d);
   const key=ends?.map(p=>p.lon.toFixed(4)+','+p.lat.toFixed(4)).join(';')||'';
   if(key===roadKey&&key)return;
   request?.abort();road=estimatedLine(d);roadKey=key;
   routeButton.hidden=disclosure.hidden=!key||allowRoad;
   routeState=road?'Estimated progress · Dashed line is not a street route. Enable road routing for street detail.':'';
   if(!key||!allowRoad){request=null;status();return}
   const controller=request=new AbortController(),timeout=setTimeout(()=>controller.abort(),11000);
   routeState='Finding a driving route…';status();
   try{
     const response=await fetch('https://router.project-osrm.org/route/v1/driving/'+key+'?overview=full&geometries=geojson&steps=false&radiuses=1500;250',{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
     if(!response.ok)throw Error();
     const line=roadGeometry(await response.json());
     line.bounds=line.filter((_,i)=>i%Math.ceil(line.length/80)===0);
     if(!valid()||controller!==request)return;
     road=line;schedule();routeState=d.checkpoint?'Suggested driving route · OSRM':'Simulated drive & hubs · OSRM · Red ahead · Green travelled';
   }catch{
     if(!valid()||controller!==request)return;
     routeState=road?'Road service unavailable · Dashed line shows estimated progress only.':'Road service unavailable. Showing known locations.';
     routeButton.textContent='Retry road route';routeButton.hidden=false;
   }finally{clearTimeout(timeout);if(valid()&&controller===request)status()}
 }
 function schedule(){if(active&&!frame)frame=requestAnimationFrame(paint)}
 function tile(z,x,y){
   const key=z+'/'+((x%2**z+2**z)%2**z)+'/'+y;
   let img=tiles.get(key);
   if(!img){
     img=new Image();img.referrerPolicy='origin';img.onload=schedule;
     img.src='https://tile.openstreetmap.org/'+key+'.png';
   }
   tiles.delete(key);tiles.set(key,img);
   if(tiles.size>100)tiles.delete(tiles.keys().next().value);
   return img;
 }
 function background(){
   const z=Math.floor(view.z),size=256*2**(view.z-z),scale=2**view.z;
   const left=view.x*scale-w/2,top=view.y*scale-h/2;
   ctx.clearRect(0,0,w,h);
   for(let i=Math.floor(left/size);i<(left+w)/size;i++)
    for(let j=Math.max(0,Math.floor(top/size));j<Math.min(2**z,(top+h)/size);j++){
     const img=tile(z,i,j),x=i*size-left,y=j*size-top;
     if(img.naturalWidth)ctx.drawImage(img,x,y,size+.6,size+.6);
     else {
       for(let a=0;a<2;a++)for(let b=0;b<2;b++){
         const count=2**(z+1),child=tiles.get((z+1)+'/'+(((i*2+a)%count+count)%count)+'/'+(2*j+b));
         if(child?.naturalWidth)ctx.drawImage(child,x+a*size/2,y+b*size/2,size/2+.6,size/2+.6);
       }
       for(let k=1;k<=Math.min(z,4);k++){
       const n=2**k,level=2**(z-k),parent=tiles.get((z-k)+'/'+((Math.floor(i/n)%level+level)%level)+'/'+Math.floor(j/n));
       if(parent?.naturalWidth){ctx.drawImage(parent,((i%n+n)%n)*256/n,(j%n)*256/n,256/n,256/n,x,y,size+.6,size+.6);break}
     }
     }
    }
 }
 function xy(p){
   const [x,y]=p.pixel||worldPixel(p,0);
   return [w/2+wrap(x-view.x)*2**view.z,h/2+(y-view.y)*2**view.z];
 }
 function fit(points){
   const coords=points.map(p=>worldPixel(p,0));
   if(!coords.length)return {x:128,y:128,z:0};
   const xs=coords.map(p=>coords[0][0]+wrap(p[0]-coords[0][0])),ys=coords.map(p=>p[1]);
   const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
   return {x:(l+r)/2,y:(t+b)/2,z:clamp(Math.log2(Math.min(Math.max(50,w-106)/(r-l),Math.max(50,h-110)/(b-t))),0,17)};
 }
 function path(points,color,width,dashed=false){
   if(points.length<2)return;
   ctx.beginPath();ctx.setLineDash(dashed?[7,7]:[]);ctx.lineJoin=ctx.lineCap='round';
   points.forEach((p,i)=>{const [x,y]=xy(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});
   ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
 }
 function pin(key,p,label,bearing,mode){
   let a=pins.get(key);
   if(!a){
     a=document.createElement('a');a.target='_blank';a.rel='noopener noreferrer';a.className='route-pin '+key;
     a.innerHTML='<span class="route-arrow"></span><span class="route-art"></span>';
     screen.append(a);pins.set(key,a);
   }
   const art=a.children[1],arrow=a.children[0];
   if(a.kind!==label){
     a.kind=label;a.title=label+' · Google Maps';a.setAttribute('aria-label',a.title);
     if(transportIcons[mode])art.textContent=transportIcons[mode];
     else art.textContent=({store:'🏬',drop:'📍',parcel:'📦',you:'●',hub1:'1',hub2:'2'})[key];
   }
   arrow.hidden=!Number.isFinite(bearing);
   if(!arrow.hidden)arrow.style.transform='rotate('+bearing+'deg)';
   const [x,y]=xy(p);
   a.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%)';
   a.href='https://www.google.com/maps/search/?api=1&query='+p.lat+','+p.lon;
 }
 function button(text,fn){
   const b=document.createElement('button');b.type='button';b.className='btn outline';b.textContent=text;b.onclick=fn;controls.append(b);
 }
 function paint(time){
   frame=0;if(!valid())return;
   const dt=clamp(time-lastTime,1,48);lastTime=time;
   const {pkg,demo,mode,label}=parcelDisplay(d,road,Date.now());
   const route=road||estimatedLine(d)||[];
   const dir=demo?.ended?null:demo?course(pkg,route[demo.index+1]):pkg?.gps&&Date.now()-Date.parse(pkg.at)<50000?course(previous,pkg):null;
   const pts={store:!demo&&!d.checkpoint&&pkg?null:d.origin||demo?.from,drop:d.destination||demo?.dest,parcel:pkg,you:me,hub1:route.estimated?null:demo?.route[1],hub2:route.estimated?null:demo?.route[2]};
   const labels={store:d.origin?'Dispatch':'Demo start',drop:d.destination?'Drop point':'Demo end',parcel:label+' · '+(mode&&mode!=='unknown'?mode:'parcel'),you:'You',hub1:'1 · Sorting hub',hub2:'2 · Delivery hub'};
   const keys=Object.keys(pts).filter(k=>pts[k]);
   if(focus&&focus!=='all'&&!pts[focus])focus='all';
   if(focus)target=fit(focus==='all'?keys.map(k=>pts[k]).concat(route.bounds||[]):[pts[focus]]);
   if(!view)view={...target};
   if(!fingers.size&&Math.hypot(vx,vy)>.015){
     target.x-=vx*dt/2**target.z;target.y-=vy*dt/2**target.z;
     vx*=Math.exp(-dt/150);vy*=Math.exp(-dt/150);schedule();
   }
   target.y=clamp(target.y,0,256);
   const ease=reduce?1:1-Math.exp(-dt/65);
   for(const k of ['x','y','z']){
     const delta=k==='x'?wrap(target.x-view.x):target[k]-view[k];
     if(Math.abs(delta)*(k==='z'?256:2**view.z)>.05){view[k]+=delta*ease;schedule()}else view[k]=target[k];
   }
   background();
   path(route,'#ffffff',8,route.estimated);path(route,'#cc183b',5,route.estimated);
   if(demo)path([...route.slice(0,demo.index+1),demo],'#0a896e',5,route.estimated);
   for(const [key,a] of pins)if(!pts[key]){a.remove();pins.delete(key)}
   for(const key of keys)pin(key,pts[key],labels[key],key==='parcel'?dir:key==='you'?me.heading:null,key==='parcel'?mode:null);
   if(pkg&&pts.drop){
     const [x,y]=xy(pkg),[u,v]=xy(pts.drop);
     const offset=Math.max(0,Math.min(1,(65-Math.hypot(x-u,y-v))/35));pins.get('parcel').style.transform+=' translate('+(-28*offset)+'px,'+(-24*offset)+'px)';
   }
   if(me&&pts.drop){
     const [x,y]=xy(me),[u,v]=xy(pts.drop);
     const offset=Math.max(0,Math.min(1,(58-Math.hypot(x-u,y-v))/30));pins.get('you').style.transform+=' translate('+(21*offset)+'px,'+(-24*offset)+'px)';
   }
   const signature=keys.map(k=>labels[k]).join('|');
   if(signature!==lastControls){
     lastControls=signature;controls.replaceChildren();
     for(const key of ['parcel','all',...keys.filter(k=>k!=='parcel')].filter(k=>k==='all'||pts[k]))button(key==='all'?'Fit all':key==='parcel'?(transportIcons[mode]||'📦')+' '+labels[key]:labels[key],()=>{focus=key;vx=vy=0;schedule()});
     button('−',()=>zoom(-1));button('+',()=>zoom(1));
   }
 }
 function zoom(delta,x=0,y=0){
   if(!target)return;
   focus=null;vx=vy=0;
   const z=clamp(target.z+delta,0,19),diff=2**(-target.z)-2**(-z);
   target={x:target.x+x*diff,y:target.y+y*diff,z};schedule();
 }
 screen.addEventListener('wheel',e=>{
   e.preventDefault();const r=screen.getBoundingClientRect();
   zoom(clamp(-e.deltaY*(e.deltaMode?16:1)*(e.ctrlKey ? .025 : .006),-1.4,1.4),e.clientX-r.left-w/2,e.clientY-r.top-h/2);
 },{passive:false});
 const fingers=new Map();let moved=false,lastMove=0;
 function gesture(){
   const [a,b]=fingers.values();
   return b?[(a.x+b.x)/2,(a.y+b.y)/2,Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))]:[a.x,a.y,1];
 }
 screen.ondragstart=()=>false;
 screen.onpointerdown=e=>{
   if(!fingers.size)moved=false;
   vx=vy=0;lastMove=e.timeStamp;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   (e.target.closest('a')||screen).setPointerCapture(e.pointerId);
 };
 screen.onclick=e=>{if(moved&&e.detail)e.preventDefault()};
 screen.onpointermove=e=>{
   if(!target||!fingers.has(e.pointerId))return;
   const [x,y,g]=gesture();
   fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   const [u,v,hyp]=gesture(),dx=u-x,dy=v-y,dt=Math.max(8,e.timeStamp-lastMove);
   if(!dx&&!dy&&g===hyp)return;
   lastMove=e.timeStamp;moved=true;focus=null;
   if(fingers.size>1){
     const r=screen.getBoundingClientRect();zoom(Math.log2(hyp/g),x-r.left-w/2,y-r.top-h/2);
   }else if(!reduce){
     vx=clamp(.6*vx+.4*dx/dt,-2,2);vy=clamp(.6*vy+.4*dy/dt,-2,2);
   }
   target.x-=dx/2**target.z;target.y-=dy/2**target.z;schedule();
 };
 screen.onpointerup=screen.onpointercancel=e=>{
   fingers.delete(e.pointerId);if(e.timeStamp-lastMove>60||e.type==='pointercancel')vx=vy=0;
   schedule();
 };
 function resize(){
   const ratio=Math.min(2,window.devicePixelRatio||1);
   w=screen.clientWidth||320;h=screen.clientHeight||300;
   canvas.width=w*ratio;canvas.height=h*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);schedule();
 }
 function status(){
   updateStage();$('#deliveryEstimate').textContent=arrivalText(d.estimate);
   note.textContent=[!road&&!d.checkpoint&&parcelDisplay(d,null,Date.now()).pkg?'🚚 Demo truck at dispatch · Select the truck below to centre it':'',routeState,d.checkpoint?'Checkpoint · '+d.checkpoint.label+' · '+new Date(d.checkpoint.at).toLocaleString():'',
    !d.destination?'No saved delivery pin':'',offline?'Reconnecting':'',gpsError].filter(Boolean).join(' · ');
   schedule();
 }
 function stopGPS(){
   if(watch!==null)navigator.geolocation.clearWatch(watch);
   watch=null;me=null;here.textContent='Resume GPS';schedule();
 }
 here.onclick=()=>{
   if(watch!==null)return stopGPS();
   if(!navigator.geolocation){gpsError='GPS unavailable';here.hidden=true;status();return}
   here.textContent='Stop my GPS';gpsError='';
   watch=navigator.geolocation.watchPosition(({coords:c})=>{
     if(!valid()||watch===null)return;
     const point={lat:c.latitude,lon:c.longitude};
     const distance=me?Math.hypot(point.lat-me.lat,(point.lon-me.lon)*Math.cos(point.lat*Math.PI/180))*111000:0;
     point.heading=Number.isFinite(c.heading)&&c.speed!==0?c.heading:distance>Math.max(5,c.accuracy||0)?course(me,point):null;
     me=point;status();
   },()=>{if(valid()){stopGPS();gpsError='Location unavailable';status()}},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
 };
 async function refresh(){
   if(d.local||!valid()||finished()||loading||document.hidden)return;
   loading=true;
   try{
     const next=await accountAPI('commerce/tracking',{id:d.id});
     if(!valid())return;
     if(next.checkpoint?.at!==d.checkpoint?.at)previous=d.checkpoint;
     d=next;offline=false;loadRoad();
     if(finished()){stopGPS();here.hidden=true}
   }catch{offline=true}finally{loading=false;if(valid())status()}
 }
 function stop(){
   active=false;request?.abort();stopGPS();clearInterval(stageTimer);clearInterval(timer);clearInterval(motion);cancelAnimationFrame(frame);
   observer.disconnect();sizeObserver.disconnect();window.removeEventListener('pagehide',stop);
 }
 const stageTimer=setInterval(updateStage,1000),timer=setInterval(refresh,15000),motion=setInterval(()=>{
   if(!document.hidden&&road&&!d.checkpoint&&Date.now()-Date.parse(d.placedAt||d.date)<driveMs+17000){const r=screen.getBoundingClientRect();if(r.bottom>0&&r.top<window.innerHeight)schedule()}
 },reduce?1500:50);
 const observer=new MutationObserver(()=>{if(!valid())stop()});
 observer.observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(screen);
 resize();loadRoad();status();here.hidden=finished();if(!finished())here.click();
 window.addEventListener('pagehide',stop,{once:true});
}
