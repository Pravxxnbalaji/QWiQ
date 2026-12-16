'use strict';
// Keep visually similar accessories out of phone and other single-item searches.
function lensDepartment(p){
 if(['Sandals','Sneakers'].includes(p.category))return 'Footwear';
 const group=marketGroup(p);
 if(p.category==='Tools and hardware')return 'Electronics';
 return ({Appliances:'Home',Furniture:'Home',Baby:'Kids',Toys:'Kids',Books:'Books & stationery','Office & tools':'Books & stationery','Auto accessories':'Automotive'})[group]||group;
}
function lensKind(p){
 const name=p.name.toLowerCase();
 if(/earbuds/.test(name))return 'Earbuds';
 if(/headset/.test(name))return 'Headphones';
 if(['Computer accessories','Electronics accessories','Clothing','Office supplies','Home and kitchen','Sports and fitness','Automotive accessories','Beauty and personal care','Grocery','Tools and hardware','Gaming','DIY electronics'].includes(p.category)){
   for(const key of ['mouse pad','mouse','keyboard','speaker','controller','notebook','pen pack','cooktop','cable','t-shirt','shirt','jeans','hoodie','microcontroller board','monitor','webcam','power bank','devkit board']){
     if(name.includes(key))return key[0].toUpperCase()+key.slice(1);
   }
   return p.name;
 }
 return p.category;
}
function lensDistance(v,q){
 let normal=0,mirror=0;
 for(let i=0;i<v.length;i++){
   normal+=Math.abs(v[i]-q[i]);
   mirror+=Math.abs(v[i]-q[i<64?i:i^7]);
 }
 return Math.min(normal,mirror);
}
function lensDecision(matches,manual){
 matches.sort((a,b)=>a.d-b.d);
 const best=matches[0];
 if(!best)return null;
 const kind=manual||lensKind(best.p);
 const other=matches.find(m=>lensKind(m.p)!==kind);
 if(!manual&&(best.d>1.5||other&&best.d>=other.d*.77))return null;
 return {kind,items:matches.filter(m=>lensKind(m.p)===kind).slice(0,8).map(m=>m.p)};
}
function lensVector(image){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=48;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,48,48);ctx.drawImage(image,0,0,48,48);
 const pixels=ctx.getImageData(0,0,48,48).data;
 const bins=Array(64).fill(0),tiles=Array(64).fill(0),edges=Array(64).fill(0);
 let count=0;
 for(let i=0;i<2304;i++){
   const j=i*4,r=pixels[j],g=pixels[j+1],b=pixels[j+2],x=i%48,y=Math.floor(i/48),k=Math.floor(y/6)*8+Math.floor(x/6);
   if(Math.min(r,g,b)<235){bins[(r>>6)*16+(g>>6)*4+(b>>6)]++;count++}
   tiles[k]+=(765-r-g-b)/(765*36);
   if(x&&y)edges[k]+=(Math.abs(r-pixels[j-4])+Math.abs(r-pixels[j-192]))/(510*36);
 }
 return [...bins.map(x=>x/Math.max(count,1)),...tiles.map(x=>x/12),...edges.map(x=>x/6)];
}
const lensCache=new Map();
async function visualFingerprint(src){
 if(lensCache.has(src))return lensCache.get(src);
 const img=new Image();img.crossOrigin='anonymous';img.src=src;await img.decode();
 const vector=lensVector(img);lensCache.set(src,vector);return vector;
}
$('#visualSearch').onclick=()=>{
 showPanel('QWiQ Lens',`<p>Choose a photo or take one. Images stay on your device. Crop around one object for better matches.</p>
 <label>Category <select id="lensType"><option value="">Detect automatically</option>${[...new Set(catalog.map(lensDepartment))].sort().map(c=>'<option>'+escapeHTML(c)+'</option>').join('')}</select></label>
 <div id="lensControls"><button class="btn outline" id="lensGallery">Gallery</button><button class="btn outline" id="lensStart">Open camera</button><button class="btn primary" id="lensSnap" hidden>Take photo</button><button class="btn outline" id="lensStop" hidden>Close camera</button><input type="file" id="lensFile" hidden accept="image/*"><input type="file" hidden accept="image/*" capture="environment" id="lensMobile"></div>
 <video id="lensVideo" playsinline muted autoplay hidden></video><img id="lensPreview" alt="Your selected photo" hidden><p id="lensNote" role="status"></p><div id="lensHits"></div>`,'lens');
 const video=$('#lensVideo'),preview=$('#lensPreview'),note=$('#lensNote'),hits=$('#lensHits'),type=$('#lensType'),snap=$('#lensSnap'),close=$('#lensStop'),start=$('#lensStart');
 let url,run=0,request=0;
 function stop(){request++;video.srcObject?.getTracks().forEach(t=>t.stop());video.srcObject=null;video.hidden=snap.hidden=close.hidden=true;start.hidden=false;preview.hidden=!preview.src}
 const observer=new MutationObserver(()=>{if(!video.isConnected||!panel.open){run++;stop();if(url)URL.revokeObjectURL(url);observer.disconnect()}});
 observer.observe(panel,{attributes:true,attributeFilter:['open'],childList:true,subtree:true});
 start.onclick=async()=>{
  stop();run++;hits.replaceChildren();const seq=request;
  if(!navigator.mediaDevices?.getUserMedia)return $('#lensMobile').click();
  try{
    const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(seq!==request||!video.isConnected||!panel.open){stream.getTracks().forEach(t=>t.stop());return}
    video.srcObject=stream;video.hidden=snap.hidden=close.hidden=false;start.hidden=preview.hidden=true;note.textContent='Centre the item, then take a photo.';
  }catch{note.textContent='Camera unavailable. Allow camera access in your browser settings or choose Gallery.'}
 };
 close.onclick=stop;
 async function compare(){
   if(!preview.src)return;
   const seq=++run;note.textContent='Comparing shape, colour and edges…';hits.replaceChildren();
   try{
     await preview.decode();const query=lensVector(preview),pool=catalog.filter(p=>!type.value||lensDepartment(p)===type.value),matches=[];
     let i=0;
     await Promise.all(Array.from({length:5},async()=>{while(i<pool.length&&seq===run){
       const p=pool[i++];try{const packed=window.lensIndex?.[p.id];
       if(!packed&&!p.images[0]?.startsWith('assets/'))continue;
       const v=packed?packed.map(x=>x/100000):await visualFingerprint(p.images[0]);matches.push({p,d:lensDistance(v,query)})}catch{}
     }}));
     if(seq!==run)return;
     let decision=lensDecision(matches);
     if(!matches.length){note.textContent='No readable photos in this category.';return}
     const uncertain=!decision;
     if(uncertain)decision=lensDecision(matches,lensKind(matches[0].p));
     note.textContent=(uncertain?'Possible match · ':'')+decision.kind+' only · '+decision.items.length+' results. Change category if needed.';
     hits.innerHTML=intelCards(decision.items);syncBagButtons();
   }catch{if(seq===run)note.textContent='Could not open this image. Try JPEG, PNG or WebP.'}
 }
 function choose(file){if(!file)return;stop();if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(file);preview.src=url;preview.hidden=false;compare()}
 snap.onclick=()=>{if(!video.videoWidth)return;const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight;const ctx=c.getContext('2d');ctx.translate(c.width,0);ctx.scale(-1,1);ctx.drawImage(video,0,0);stop();c.toBlob(choose,'image/jpeg',.9)};
 $('#lensGallery').onclick=()=>{stop();$('#lensFile').click()};
 for(const f of [$('#lensFile'),$('#lensMobile')])f.onchange=()=>{choose(f.files[0]);f.value=''};
 type.onchange=compare;
};
