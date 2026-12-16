'use strict';
// No new APIs, dependencies or external network requests. Use the existing catalogue and bag handlers.
(()=>{
const models={'audio-jbl':'audio','camera-sony':'camera','watch-noise':'watch','v11-electronics-accessories-3':'speaker','shoe-nike':'shoe'};
const featuredIds=Object.keys(models);
const featured=featuredIds.map(byId).filter(Boolean);if(!featured.length)return;
const hero=$('.visual-hero'),stage=$('#visualStage'),picture=$('#visualProduct'),picks=$('#visualPicks'),rail=$('#visualRail'),motion=$('#visualMotion');
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');let selected=0,paused=read('visualPaused',false)||reduced.matches;
const setText=(id,t)=>$(id).textContent=t;
// Use floating cutouts for untouched demo listings. Custom product galleries are respected.
function stageImage(p){return 'hero/'+models[p.id]+'.png'}
let dispose,manual=false;
const toggle=$('#explore3d');
function studio(active){
  dispose?.();dispose=null;
  stage.classList.toggle('exploring',active);stage.querySelector('canvas').tabIndex=active?0:-1;
  toggle.textContent=active?'Show photo':'Explore in 3D';
  toggle.setAttribute('aria-pressed',String(active));
  for(const el of hero.querySelectorAll('[data-zoom],[data-split]'))el.hidden=!active;
  if(active)dispose=mountStudio(models[featured[selected].id],stage,()=>paused||reduced.matches);
}
toggle.onclick=()=>{try{studio(!stage.classList.contains('exploring'))}catch{studio(false);toast('3D unavailable. Showing the photo.')}};
stage.addEventListener('dblclick',()=>studio(false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dispose)studio(false)});
picks.addEventListener('click',()=>manual=true);
function imageForRail(p){return p.images[0];}
function select(index){selected=(index+featured.length)%featured.length;const p=featured[selected];stage.dataset.category=p.category;setText('#visualWord',p.brand.toUpperCase());setText('#visualBrand',p.brand.toUpperCase()+' / FEATURED EDIT');setText('#visualName',p.name);setText('#visualCategory',p.category+' / SAMPLE LISTING');setText('#visualPrice',money(p.price));setText('#visualStock',p.stock===0?'Out of demo stock':'Demo price · '+(p.stock==null?'sample stock':p.stock+' in stock'));setText('#visualIndex',String(selected+1).padStart(2,'0')+' / '+String(featured.length).padStart(2,'0'));picture.src=stageImage(p);if(dispose||stage.classList.contains("exploring"))studio(false);picture.alt=`Representative ${p.brand} ${p.category.toLowerCase()} visual`;$('#visualAdd').dataset.id=p.id;$('#visualDetails').dataset.id=p.id;for(const [i,b] of [...picks.children].entries())b.setAttribute('aria-pressed',String(i===selected));stage.classList.remove('visual-change');void stage.offsetWidth;stage.classList.add('visual-change');syncBagButtons();}
for(const [i,p] of featured.entries()){const b=document.createElement('button');b.type='button';b.className='visual-pick';b.setAttribute('aria-label','Show '+p.brand+' '+p.category);const im=document.createElement('img');im.src=stageImage(p);im.alt='';const label=document.createElement('span');label.textContent=p.brand;b.append(im,label);b.addEventListener('click',()=>select(i));picks.append(b);}
// Full horizontal line-up uses live catalogue data, not imported reference products or prices.
for(const p of catalog.filter((p,i)=>i%11===0).slice(0,10)){const card=document.createElement('article');card.className='visual-card';const category=document.createElement('small');category.textContent=p.category+' / '+p.brand;const imageButton=document.createElement('button');imageButton.type='button';imageButton.className='visual-card-image';imageButton.dataset.action='product';imageButton.dataset.id=p.id;imageButton.setAttribute('aria-label','Explore '+p.brand+' '+p.name);const im=document.createElement('img');im.src=imageForRail(p);im.alt='';im.loading='lazy';imageButton.append(im);const name=document.createElement('h3');const detail=document.createElement('button');detail.type='button';detail.dataset.action='product';detail.dataset.id=p.id;detail.textContent=p.name;name.append(detail);const foot=document.createElement('div');foot.className='visual-card-footer';const price=document.createElement('strong');price.textContent=money(p.price);const add=document.createElement('button');add.type='button';add.className='btn primary';add.dataset.action='add';add.dataset.id=p.id;add.textContent='Add to bag';foot.append(price,add);card.append(category,imageButton,name,foot);rail.append(card);}
$('#visualPrev').onclick=()=>rail.scrollBy({left:-Math.max(230,rail.clientWidth*.7),behavior:reduced.matches||paused?'instant':'smooth'});$('#visualNext').onclick=()=>rail.scrollBy({left:Math.max(230,rail.clientWidth*.7),behavior:reduced.matches||paused?'instant':'smooth'});
function updateMotion(){hero.classList.toggle('visual-paused',paused||reduced.matches);motion.setAttribute('aria-pressed',String(paused||reduced.matches));motion.textContent=reduced.matches?'Reduced motion enabled':paused?'Resume motion':'Pause motion';motion.disabled=reduced.matches;if(paused||reduced.matches){hero.style.setProperty('--px','0px');hero.style.setProperty('--py','0px');}}motion.onclick=()=>{paused=!paused;save('visualPaused',paused);updateMotion();};reduced.addEventListener?.('change',updateMotion);updateMotion();
let raf=0;stage.addEventListener('pointermove',e=>{if(paused||reduced.matches||e.pointerType!=='mouse')return;const r=stage.getBoundingClientRect();const x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{hero.style.setProperty('--px',`${x*24}px`);hero.style.setProperty('--py',`${y*20}px`);});});stage.addEventListener('pointerleave',()=>{cancelAnimationFrame(raf);hero.style.setProperty('--px','0px');hero.style.setProperty('--py','0px');});
// Explicit selector controls the featured product; no autoplay changes focused content.
select(0);syncBagButtons();
setInterval(()=>{
  if(!manual&&!dispose&&!paused&&!reduced.matches&&!document.hidden&&!document.querySelector("dialog[open]")&&hero.getClientRects().length&&!hero.matches(':focus-within')&&!hero.querySelector('button:hover')&&hero.getBoundingClientRect().bottom>0)select(selected+1);
},6500);
})();
