'use strict';
// QWIQ v2: social discovery, local preference scoring, motion stories and galleries.
let recentIds=read('recentV2',[]).filter(id=>byId(id)), feedMode='personal', motionPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;
const featured=['shoe-nike','audio-sony','watch-samsung','bag-wildcraft','phone-apple','camera-canon'];
const card=(p,compact=false)=>`<article class="discover-card ${compact?'compact':''}"><button class="discover-image" data-action="product" data-id="${p.id}"><img loading="lazy" decoding="async" src="${(p.images[0]||p.images[1])}" alt="${p.brand} ${p.name} concept illustration"></button><div class="discover-caption"><div><small>${p.category} / ${p.brand}</small><h3><button data-action="product" data-id="${p.id}">${p.name}</button></h3><strong>${money(p.price)}</strong></div><button class="social-save" data-action="wish" data-id="${p.id}" aria-label="${wishlist.has(p.id)?'Remove from':'Add to'} wishlist" aria-pressed="${wishlist.has(p.id)}">${wishlist.has(p.id)?'♥':'♡'}</button></div><button class="btn primary social-bag" data-action="add" data-id="${p.id}">Add to bag</button></article>`;
function score(p){if(typeof marketState!=='undefined'&&!marketState.personalize)return Number(rating(p).score)/2;return (wishlist.has(p.id)?9:0)+recentIds.reduce((a,id,i)=>a+(byId(id)?.category===p.category?Math.max(1,5-i):0),0)+Number(rating(p).score)/2;}
function renderDiscovery(){let list=[...catalog];if(feedMode==='saved')list=list.filter(p=>wishlist.has(p.id));else if(feedMode==='trending')list.sort((a,b)=>b.reviews-a.reviews);else list.sort((a,b)=>score(b)-score(a));$('#discoverFeed').innerHTML=list.length?list.slice(0,12).map(p=>card(p)).join(''):'<p class="notice">No saved items yet. Tap a heart to build your collection.</p>';$('#recent').hidden=!recentIds.length;$('#recentRail').innerHTML=recentIds.slice(0,8).map(byId).filter(Boolean).map(p=>card(p,true)).join('');syncBagButtons();}
$('#storyRail').innerHTML=featured.map(id=>byId(id)).filter(Boolean).map(p=>`<button class="story" data-story="${p.id}"><span class="story-ring"><img loading="lazy" src="${p.images[0]}" alt=""></span><strong>${p.category}</strong><small>Explore edit</small></button>`).join('');
const clips=[
 ['v18-sony-wh-1000xm5-headphones','v6EjmbMgv80'],
 ['v24-canon-eos-r50-camera','erH-yduGe7M'],
 ['v24-jbl-charge-5-speaker','FN2W7C7Snr8'],
 ['v18-logitech-mx-master-3s-wireless-mouse','3-FpSsIbPis'],
 ['v24-nintendo-switch-pro-controller','yt-2EHfsNnw']
];
const rail27=$('#shortsRail');
rail27.innerHTML=clips.map(([id,key])=>{
 const p=byId(id);if(!p)return '';
 return `<article class="short-card"><div class="film" data-key="${key}"><button type="button" aria-label="Play ${p.name}"><img loading="lazy" src="${p.images[0]}" alt=""><span>▶ Play video</span></button></div><div class="short-copy"><small>${p.brand} · ${p.category}</small><h3>${p.name}</h3><strong>${money(p.price)}</strong><a href="https://www.youtube.com/watch?v=${key}" target="_blank" rel="noopener">Watch on YouTube ↗</a><button class="btn light" data-action="product" data-id="${id}">View product ↗</button></div></article>`;
}).join('');
let playing27;
function playFilm(box){
 if(playing27===box)return;
 playing27?.querySelector('iframe')?.remove();playing27=box;
 if(box)box.insertAdjacentHTML('beforeend',`<iframe title="${box.querySelector('button').ariaLabel||'Product video'}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen src="https://www.youtube-nocookie.com/embed/${box.dataset.key}?autoplay=1&mute=1&playsinline=1&rel=0"></iframe>`);
}
const visible27=new Set();
function syncFilm(){
 if(document.hidden||motionPaused)return playFilm(null);
 if(!visible27.has(playing27))playFilm([...visible27][0]);
}
const filmObserver=window.IntersectionObserver&&new IntersectionObserver(entries=>{
 for(const e of entries)e.intersectionRatio>=.55?visible27.add(e.target):visible27.delete(e.target);
 if(!visible27.has(playing27))syncFilm();
},{threshold:[0,.55]});
rail27.querySelectorAll('.film').forEach(box=>{box.querySelector('button').onclick=()=>playFilm(box);filmObserver?.observe(box)});
document.addEventListener('visibilitychange',syncFilm);
$('#feedTabs').addEventListener('click',e=>{let b=e.target.closest('[data-feed]');if(!b)return;feedMode=b.dataset.feed;$('#feedTabs').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderDiscovery();});
$('#storyRail').addEventListener('click',e=>{let b=e.target.closest('[data-story]');if(!b)return;let p=byId(b.dataset.story);reset();category=p.category;renderProducts();$('#shop').scrollIntoView();});
$('#clearRecent').onclick=()=>{recentIds=[];if(typeof marketSave==='function')marketSave({recent:[]});if(typeof accountUser==='undefined'||!accountUser)save('recentV2',recentIds);renderDiscovery();toast('Browsing history cleared')};
$('#personalReset').onclick=()=>{recentIds=[];if(typeof marketSave==='function')marketSave({recent:[]});if(typeof accountUser==='undefined'||!accountUser)save('recentV2',recentIds);feedMode='trending';$('#feedTabs').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.feed==='trending')));renderDiscovery();toast('Discovery switched to trending; saved items retained')};
function setMotion(){syncFilm();document.documentElement.classList.toggle('motion-paused',motionPaused);$('#motionToggle').textContent=motionPaused?'Resume motion':'Pause motion';$('#motionToggle').setAttribute('aria-pressed',String(motionPaused));}setMotion();$('#motionToggle').onclick=()=>{motionPaused=!motionPaused;setMotion()};
for(const [id,dir] of [['#shortPrev',-1],['#shortNext',1]])$(id).onclick=()=>$('#shortsRail').scrollBy({left:dir*($('#shortsRail .short-card').offsetWidth+16),behavior:motionPaused?'auto':'smooth'});
// Product gallery: real magnification, bounded panning and scroll isolation.
function enhanceGallery(){
 const im=$('#mainImage');if(!im)return;
 const stage=document.createElement('div');stage.className='zoom-stage';stage.tabIndex=0;stage.setAttribute('aria-label','Product image. Use plus or minus to zoom, arrow keys to pan, or click to magnify.');im.before(stage);stage.append(im);im.draggable=false;
 const controls=document.createElement('div');controls.className='zoom-controls';controls.innerHTML='<button type="button" class="zoom-step" aria-label="Zoom out">−</button><button type="button" class="zoom-btn" aria-label="Toggle image zoom" aria-pressed="false">⤢ Zoom image</button><button type="button" class="zoom-step" aria-label="Zoom in">+</button><output class="zoom-level" aria-live="polite">100%</output>';stage.after(controls);
 const [minus,toggle,plus]=controls.querySelectorAll('button'),level=controls.querySelector('output');
 const help=document.createElement('p');help.className='zoom-help';help.textContent='Desktop: move your cursor over the image to zoom into that area. Touch: tap or use + / −; drag when zoomed.';controls.after(help);
 let scale=1,x=0,y=0,drag=null,swiped=false,hovering=false;
 function hoverAt(e){const r=stage.getBoundingClientRect();scale=2.5; x=(.5-(e.clientX-r.left)/r.width)*r.width*(scale-1);y=(.5-(e.clientY-r.top)/r.height)*r.height*(scale-1);paint();}
 stage.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovering=true;hoverAt(e);}});
 stage.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&hovering){hovering=false;zoom(1);}});
 function paint(){const w=stage.clientWidth,h=stage.clientHeight;const bx=w*(scale-1)/2,by=h*(scale-1)/2;x=Math.max(-bx,Math.min(bx,x));y=Math.max(-by,Math.min(by,y));im.style.transform=`translate(${x}px,${y}px) scale(${scale})`;im.classList.toggle('zoomed',scale>1);stage.classList.toggle('is-zoomed',scale>1);toggle.textContent=scale>1?'Reset zoom':'⤢ Zoom image';toggle.setAttribute('aria-pressed',String(scale>1));minus.disabled=scale<=1;plus.disabled=scale>=3;level.value=Math.round(scale*100)+'%';}
 function zoom(next,cx,cy){next=Math.max(1,Math.min(3,next));const r=stage.getBoundingClientRect(),px=cx==null?0:cx-r.left-r.width/2,py=cy==null?0:cy-r.top-r.height/2;const ratio=next/scale;x=px-(px-x)*ratio;y=py-(py-y)*ratio;scale=next;if(scale===1)x=y=0;paint();}
 minus.onclick=()=>zoom(scale-.5);plus.onclick=()=>zoom(scale+.5);toggle.onclick=()=>zoom(scale>1?1:2);
 stage.addEventListener('wheel',e=>{e.preventDefault();e.stopPropagation();if(!hovering)zoom(scale+(e.deltaY<0?.25:-.25),e.clientX,e.clientY)},{passive:false});
 stage.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||scale<=1||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:x,startY:y};swiped=false;stage.setPointerCapture(e.pointerId);});
 stage.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&hovering){hoverAt(e);return;}if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)swiped=true;x=drag.startX+dx;y=drag.startY+dy;paint();});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,()=>{drag=null;});
 stage.addEventListener('click',e=>{if(hovering)return;if(swiped){swiped=false;return;}if(scale===1)zoom(2,e.clientX,e.clientY);else zoom(1);});
 stage.addEventListener('keydown',e=>{const moves={ArrowLeft:[35,0],ArrowRight:[-35,0],ArrowUp:[0,35],ArrowDown:[0,-35]};if(e.key==='+'||e.key==='='){e.preventDefault();zoom(scale+.5);}else if(e.key==='-'){e.preventDefault();zoom(scale-.5);}else if(e.key==='Enter'||e.key===' '){e.preventDefault();zoom(scale>1?1:2);}else if(scale>1&&moves[e.key]){e.preventDefault();x+=moves[e.key][0];y+=moves[e.key][1];paint();}});
 im.addEventListener('qwiq:gallerychange',()=>{hovering=false;zoom(1);swiped=false;});
 const observer=new ResizeObserver(()=>{if(stage.isConnected)paint();else observer.disconnect();});observer.observe(stage);paint();
 document.querySelectorAll('.thumbs button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===0)));
}
function relatedProducts(p){const matches=catalog.filter(q=>q.id!==p.id&&q.category===p.category).sort((a,b)=>Math.abs(a.price-p.price)-Math.abs(b.price-p.price));return matches;}
function appendRelated(p){const list=relatedProducts(p);if(!list.length)return;const section=document.createElement('section');section.className='related-section';section.setAttribute('aria-labelledby','relatedTitle');section.innerHTML=`<div class="eyebrow"><i></i> MORE TO DISCOVER</div><h3 id="relatedTitle">Similar products<span>.</span></h3><p>More ${p.category.toLowerCase()} from other brands in the QWIQ demo catalogue.</p><div class="related-grid">${list.map(q=>`<article class="related-card"><button class="related-image" data-action="product" data-id="${q.id}" aria-label="View ${q.brand} ${q.name}"><img loading="lazy" src="${q.images[0]}" alt="${q.brand} ${q.name} concept illustration"></button><div class="related-copy"><small>${q.brand}</small><h4><button data-action="product" data-id="${q.id}">${q.name}</button></h4><div class="rating">★ ${rating(q).score} · sample + local</div><strong>${money(q.price)}</strong><div class="related-actions"><button class="btn primary" data-action="add" data-id="${q.id}">Add to bag</button><button class="social-save" data-action="wish" data-id="${q.id}" aria-label="${wishlist.has(q.id)?'Remove from':'Add to'} wishlist" aria-pressed="${wishlist.has(q.id)}">${wishlist.has(q.id)?'♥':'♡'}</button></div></div></article>`).join('')}</div>`;$('#panelContent').append(section);}
const originalShowProduct=showProduct;showProduct=function(id){const p=byId(id);if(!p)return;originalShowProduct(id);if(typeof marketState==='undefined'||marketState.personalize){recentIds=[id,...recentIds.filter(x=>x!==id)].slice(0,16);if(typeof accountUser==='undefined'||!accountUser)save('recentV2',recentIds);}renderDiscovery();enhanceGallery();const actions=$('.detail-actions');const viewBag=document.createElement('button');viewBag.className='btn outline';viewBag.dataset.action='cart';viewBag.textContent='View bag ↗';actions.append(viewBag);appendRelated(p);syncBagButtons();panel.scrollTop=0;};
const originalToggleWish=toggleWish;toggleWish=function(id){originalToggleWish(id);renderDiscovery();};
// Send bounded session history to Groq only for non-private catalog questions.
let assistHistory=[];
const privateQuestion=q=>/\b(?:my|local)\s+(?:bag|cart|basket|wishlist|saved|order|orders|review|reviews)|\b(?:cart total|saved items|local reviews)\b/i.test(q);
const originalLocalReply=localReply;
localReply=function(q){if(/\b(?:local|my) reviews?\b/i.test(q)){let list=catalog.flatMap(p=>(reviews[p.id]||[]).map(r=>({p,r})));if(!list.length)return 'No local reviews yet. Initial catalog ratings are synthetic, not customer feedback.';return 'Local reviews (not verified):\n'+list.slice(0,6).map(({p,r})=>`${p.brand} ${p.name}: ${r.stars}/5 — ${r.text}`).join('\n');}return originalLocalReply(q)};
sendChat=async function(q){q=q.trim();if(!q||sending)return;openAssistant();message('user',q);$('#chatInput').value='';sending=true;const pending=message('bot','Thinking…');try{let answer;const local=privateQuestion(q);if(aiOnline&&!local){try{const resp=await fetch('/api/assist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q.slice(0,1500),history:assistHistory.slice(-4)}),signal:AbortSignal.timeout(20000)});if(!resp.ok)throw Error();answer=(await resp.json()).answer;if(typeof answer!=='string')throw Error();assistHistory.push({role:'user',content:q.slice(0,800)},{role:'assistant',content:answer.slice(0,800)});assistHistory=assistHistory.slice(-6)}catch{answer=localReply(q)+'\n(Online AI unavailable; local assistant used.)'}}else answer=localReply(q);pending.textContent=answer}finally{sending=false;$('#messages').scrollTop=$('#messages').scrollHeight}};
$('#clearChat').onclick=()=>{if(sending)return toast('Finish the current reply first');assistHistory=[];$('#messages').replaceChildren();openAssistant();toast('Session chat cleared')};
$('#chatForm').onsubmit=e=>{e.preventDefault();sendChat($('#chatInput').value)};
renderDiscovery();
