'use strict';
function parseDrop(value){
  const m=value.trim().match(/^(?:https:\/\/[^\s]+?[?&](?:q|query)=)?(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)(?:&.*)?$/i);
  return m&&Math.abs(+m[1])<=90&&Math.abs(+m[2])<=180?{lat:+m[1],lng:+m[2]}:null;
}
function deliveryPicker(){
 return `<section data-drop><strong>Delivery point</strong><div><button type="button" class="btn outline" data-area>Use current location</button> <button type="button" class="btn outline" data-pick>Pin on map</button></div><small role="status">GPS suggests your area using BigDataCloud. Check the address and entrance.</small><div data-canvas hidden></div><small data-tip>Tap the entrance on the map or paste coordinates from Google Maps.</small><label>Delivery pin<input required name="drop" placeholder="Latitude, longitude" autocomplete="off"></label><button type="button" data-external class="text-btn">Open Google Maps ↗</button></section>`;
}
const routeChoice='<label class="route-choice"><input type="checkbox" name="routeConsent" value="yes"> Show driving route during tracking. Share start and delivery coordinates with OSRM.</label>';
function bindDrop(form){
 const box=form.querySelector('[data-drop]'),input=box.querySelector('input'),note=box.querySelector('[data-tip]'),area=box.querySelector('[data-canvas]');
 let center={lat:20.59,lon:78.96},z=5,point=null,drag,epoch=0;
 area.innerHTML='<div class="pick-map"><div></div><span>📍</span></div><div class="pick-tools"><button type="button" class="btn outline">−</button><button type="button" class="btn outline">+</button><button type="button" class="btn outline">Pin centre</button> <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a></div>';
 const map=area.firstChild,layer=map.firstChild,marker=map.lastChild;
 function invert(x,y){
   const n=256*2**z;
   return {lat:Math.atan(Math.sinh(Math.PI*(1-2*Math.max(0,Math.min(n,y))/n)))*180/Math.PI,lon:(x/n*360+3600)%360-180};
 }
 function render(){
   if(area.hidden)return;
   const [x,y]=worldPixel(center,z),left=x-map.clientWidth/2,top=y-map.clientHeight/2,n=2**z;
   const nodes=[];
   for(let i=Math.floor(left/256);i<(left+map.clientWidth)/256;i++)for(let j=Math.max(0,Math.floor(top/256));j<Math.min(n,(top+map.clientHeight)/256);j++){
     const tile=new Image();tile.alt='';tile.draggable=false;tile.referrerPolicy='origin';
     tile.src='https://tile.openstreetmap.org/'+z+'/'+((i%n+n)%n)+'/'+j+'.png';
     tile.style.cssText='position:absolute;width:256px;height:256px;max-width:none;left:'+(256*i-left)+'px;top:'+(256*j-top)+'px';nodes.push(tile);
   }
   layer.replaceChildren(...nodes);marker.hidden=!point;
   if(point){const [u,v]=worldPixel(point,z);marker.style.left=u-left+'px';marker.style.top=v-top+'px'}
 }
 function choose(p){
   epoch++;point=p?{lat:p.lat,lon:p.lng??p.lon}:null;
   if(point){center=point;z=18;area.hidden=false}
   else{center={lat:20.59,lon:78.96};z=5;area.hidden=true}
   input.value=point?point.lat.toFixed(6)+', '+point.lon.toFixed(6):'';
   input.setCustomValidity('');note.textContent=point?'Check the entrance. Tap again to move the pin.':'Choose your delivery point.';render();
 }
 form.centerDrop=choose;
 input.oninput=()=>{epoch++;input.setCustomValidity('');point=null;marker.hidden=true};
 input.onchange=()=>{const p=parseDrop(input.value);if(p)choose(p);else input.setCustomValidity('Enter valid latitude and longitude.')};
 box.querySelector('[data-pick]').onclick=()=>{area.hidden=false;render();note.textContent='Drag to move, zoom in, then tap your entrance.'};
 box.querySelector('[data-external]').onclick=()=>window.open('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(center.lat+','+center.lon),'_blank','noopener,noreferrer');
 const [minus,plus,pick]=area.querySelectorAll('button');
 function zoom(step){z=Math.max(2,Math.min(19,z+step));render()}
 minus.onclick=()=>zoom(-1);plus.onclick=()=>zoom(1);pick.onclick=()=>choose(center);
 map.onpointerdown=e=>{if(!e.isPrimary)return;map.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]};
 map.onpointermove=e=>{if(drag&&e.isPrimary)layer.style.transform='translate('+(e.clientX-drag[0])+'px,'+(e.clientY-drag[1])+'px)'};
 map.onpointercancel=()=>{drag=null;layer.style.transform=''};
 map.onpointerup=e=>{
   if(!drag||!e.isPrimary)return;
   const dx=e.clientX-drag[0],dy=e.clientY-drag[1],r=map.getBoundingClientRect(),[x,y]=worldPixel(center,z);
   map.onpointercancel();
   if(Math.hypot(dx,dy)>5){center=invert(x-dx,y-dy);render()}
   else choose(invert(x+e.clientX-r.left-r.width/2,y+e.clientY-r.top-r.height/2));
 };
 const gps=box.querySelector('[data-area]');
 if(!form.elements.namedItem('city'))box.querySelector('[role=status]').textContent='Use GPS or set the entrance manually. Map tiles come from OpenStreetMap.';
 gps.onclick=()=>{
   if(form.elements.namedItem('city'))return suggestArea(form);
   const id=++epoch;
   note.textContent='Locating…';
   const fallback=()=>{if(id===epoch)note.textContent='Location unavailable. Pin the entrance manually.'};
   if(!navigator.geolocation)return fallback();
   navigator.geolocation.getCurrentPosition(({coords:c})=>{if(form.isConnected&&epoch===id)choose({lat:c.latitude,lon:c.longitude})},fallback,{enableHighAccuracy:true,timeout:12000});
 };
 return choose;
}
function checkoutLocation(form,addresses){
 const choose=bindDrop(form),select=form.elements.address;
 const change=()=>choose(addresses.find(a=>a.id===select.value)?.pin);
 select.addEventListener('change',change);change();
 return ()=>{const p=parseDrop(form.elements.drop.value);if(!p)throw Error('Choose a valid delivery point.');return {lat:p.lat,lon:p.lng,consent:true}};
}
