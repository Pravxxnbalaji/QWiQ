'use strict';
const q14Orders=orders;
orders=function(){q14Orders();if(!admin())return;const section=document.createElement('section');section.className='surface';section.innerHTML='<h2>Order map checkpoints</h2><p>Record only a known, authorized checkpoint. Only share GPS from a device travelling with the dispatched parcel. Keep this tab visible. Customer delivery coordinates are not exposed here.</p><form id="q14StaffForm"><label>Order ID<input name="id" required maxlength="100"></label><label>Location label<input name="label" maxlength="100"></label><label>Current transport<select name="transport"><option value="unknown">Not reported</option><option value="bike">Bike</option><option value="van">Van</option><option value="car">Car</option><option value="bus">Bus</option><option value="truck">Truck</option><option value="train">Train</option><option value="plane">Plane</option><option value="ship">Ship</option></select></label><label>Expected arrival (your local time)<input type="datetime-local" name="eta"></label><label>Latitude<input name="lat" type="number" min="-90" max="90" step="any"></label><label>Longitude<input name="lon" type="number" min="-180" max="180" step="any"></label><label><input name="consent" type="checkbox"> I confirm this is a known checkpoint I may publish to this customer.</label><button type="submit" name="action" value="save" class="primary">Save checkpoint</button><button name="action" value="origin" type="submit">Set dispatch point for this order</button><button type="submit" name="action" value="view">View checkpoint</button><button type="submit" name="action" value="remove">Remove checkpoint</button></form><pre id="q14StaffResult" role="status"></pre>';$('#content').prepend(section);bindParcelGPS($('#q14StaffForm'));$('#q14StaffForm').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget),action=ev.submitter?.value||'view';if(action==='remove'&&!confirm('Remove the checkpoint?'))return;try{if(['save','origin'].includes(action)&&(!f.get('lat')||!f.get('lon')))throw Error('Enter both coordinates.');const r=await api('manage/tracking',{id:f.get('id').trim(),action,...parcelFields(ev.currentTarget),label:f.get('label'),lat:Number(f.get('lat')),lon:Number(f.get('lon')),consent:f.get('consent')==='on'});$('#q14StaffResult').textContent=JSON.stringify({status:r.status,origin:r.origin,checkpoint:r.checkpoint},null,2);}catch(err){$('#q14StaffResult').textContent=err.message;}};};
// A page may have already finished loading before this script is evaluated.
if(data&&tab==='Orders')orders();
function bindParcelGPS(form){
 const button=document.createElement('button'),status=document.createElement('output');
 button.type='button';button.textContent='Share this device’s parcel GPS';form.append(button,status);
 let watch=null,last=0,session=0,busy=false;
 function stop(msg){
   session++;if(watch!==null)clearInterval(watch);
   watch=null;form.elements.id.readOnly=false;button.textContent='Share this device’s parcel GPS';status.textContent=msg;
 }
 button.onclick=async()=>{
   if(watch!==null){stop('Stopped. The last report remains until removed.');return}
   const id=form.elements.id.value.trim();
   if(!id||!form.elements.consent.checked||!navigator.geolocation){status.textContent='Enter the order ID, confirm permission and enable GPS.';return}
   const run=++session;button.disabled=true;
   try{
     const order=await api('manage/tracking',{id,action:'view'});
     if(run!==session||!form.isConnected||form.elements.id.value.trim()!==id)return;
     if(order.status!=='Dispatched'){status.textContent='GPS sharing requires a dispatched order.';return}
     if(document.hidden||!form.elements.consent.checked)return;
     if(!confirm('Is this device travelling with parcel '+id+'? Its position will be shown to this order’s customer while sharing.'))return;
     form.elements.id.readOnly=true;last=0;button.textContent='Stop sharing GPS';status.textContent='Waiting for GPS…';
     const publish=()=>navigator.geolocation.getCurrentPosition(async pos=>{
       if(run!==session||!form.isConnected||document.hidden||!form.elements.consent.checked)return;
       if(busy||Date.now()-last<12000)return;
       busy=true;last=Date.now();
       try{
        await api('manage/tracking',{id,action:'gps',...parcelFields(form),consent:true,label:'Parcel device',lat:pos.coords.latitude,lon:pos.coords.longitude});
        if(run===session)status.textContent='Position sent at '+new Date().toLocaleTimeString();
       }catch(e){if(run===session)stop('Sharing stopped. '+e.message)}finally{busy=false}
     },()=>{if(run===session)stop('GPS unavailable. Sharing stopped.')},{enableHighAccuracy:true,maximumAge:0,timeout:13000});
     watch=setInterval(publish,15000);publish();
   }catch(e){status.textContent=e.message}finally{button.disabled=false}
 };
 form.elements.consent.onchange=()=>{if(!form.elements.consent.checked)stop('Sharing stopped.')};
 form.addEventListener('submit',()=>stop('Sharing stopped.'));
 const hidden=()=>{if(document.hidden)stop('Sharing stopped when the page was hidden.')};
 document.addEventListener('visibilitychange',hidden);
 const observer=new MutationObserver(()=>{if(!form.isConnected){stop('');observer.disconnect();document.removeEventListener('visibilitychange',hidden)}});
 observer.observe(document.body,{subtree:true,childList:true});
}

function parcelFields(form){
 const eta=form.elements.eta.value;
 return {transport:form.elements.transport.value,eta:eta?new Date(eta).toISOString():null};
}
