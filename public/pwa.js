(()=>{
const status=document.querySelector('#pwaStatus'),install=document.querySelector('#pwaInstall'),notify=document.querySelector('#pwaNotify');
let deferred=null,registration=null;
const say=s=>{status.textContent=s;};
const online=()=>say(navigator.onLine?'QWIQ APP / ONLINE':'OFFLINE · LIVE ACTIONS UNAVAILABLE');
online();window.addEventListener('online',online);window.addEventListener('offline',online);
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)install.hidden=true;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;install.hidden=false;});
window.addEventListener('appinstalled',()=>{deferred=null;install.hidden=true;say('QWIQ APP / INSTALLED');});
install.addEventListener('click',async()=>{if(deferred){const p=deferred;deferred=null;try{await p.prompt();const r=await p.userChoice;say(r.outcome==='accepted'?'Install accepted':'Install dismissed');}catch{say('Use your browser install menu.');}}else{say('Use browser menu: Install app / Add to Home Screen (if supported).');}});
if('serviceWorker' in navigator && isSecureContext && /^https?:$/.test(location.protocol)){
 navigator.serviceWorker.register('/sw.js',{scope:'/'}).then(async r=>{registration=r;await navigator.serviceWorker.ready; // Refresh public snapshot; no account data.
 try{await fetch('/public-catalog.json',{credentials:'omit',cache:'no-store'});}catch{};
 }).catch(()=>say('Offline setup unavailable; use localhost or HTTPS.'));
}else{say('Offline installation requires localhost or HTTPS.');}
notify.addEventListener('click',async()=>{if(!('Notification' in window)||!registration){say('Device notifications unavailable in this browser.');return;}try{const permission=await Notification.requestPermission();if(permission!=='granted'){say('Notification permission not granted.');return;}await registration.showNotification('QWIQ · Test notification',{body:'Local test only. No background price or delivery alerts.',icon:'/assets/icon-192.png',tag:'qwiq-test'});say('Local notification requested.');}catch{say('Unable to show device notification.');}});
document.querySelector('#mobileAccount').addEventListener('click',()=>document.querySelector('#accountButton').click());
const shareProduct=async id=>{const p=byId(id);if(!p)return;const url=new URL('/',location.origin);url.searchParams.set('product',id);const text=`${p.brand} ${p.name} — QWIQ demo catalogue`;try{if(navigator.share){await navigator.share({title:text,url:url.href});return;}if(navigator.clipboard&&isSecureContext){await navigator.clipboard.writeText(url.href);say('Product link copied.');return;}}catch(e){if(e.name==='AbortError')return;}const field=document.createElement('input');field.readOnly=true;field.value=url.href;field.setAttribute('aria-label','Copy product link');document.querySelector('.detail-actions')?.append(field);field.select();};
const prior=showProduct;showProduct=function(id){prior(id);const target=document.querySelector('.detail-actions');if(!target||!byId(id))return;const b=document.createElement('button');b.className='btn outline pwa-share';b.textContent='Share product ↗';b.addEventListener('click',()=>shareProduct(id));target.append(b);};
const id=new URLSearchParams(location.search).get('product');if(id&&byId(id))showProduct(id);
})();
