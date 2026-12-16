'use strict';
// Search uses category aliases as well as listing text; all terms must match.
const q14Aliases={Sneakers:'shoe shoes sneaker sneakers footwear trainer trainers running runners sportshoe',Sandals:'footwear sandal sandals sandle sandles slippers slides flipflop',Clothing:'clothes cloth clothing fashion apparel',Smartphones:'phone phones mobile mobiles smartphone smartphones cellphone',Laptops:'laptop laptops notebook computer macbook', 'Desktop computers':'pc computer computers desktop workstation gaming',Headphones:'headphones headphone headset earphones audio earbuds',Smartwatches:'watch watches smartwatch smartwatches wearable',Watches:'watch watches wristwatch',Backpacks:'bag bags backpack backpacks schoolbag',Cameras:'camera cameras photography',Bottles:'bottle bottles flask water', 'Office supplies':'stationery office', 'Computer accessories':'computer accessories peripheral', 'DIY electronics':'electronics iot maker', 'Electronics accessories':'electronics', 'Beauty and personal care':'beauty makeup skincare cosmetics personal care', 'Home and kitchen':'home kitchen appliances', 'Sports and fitness':'sports fitness gym exercise', 'Automotive accessories':'auto automotive car bike vehicle', 'Tools and hardware':'tool tools hardware', Grocery:'food grocery groceries rice snacks', Toys:'toy toys play games', Baby:'baby babies infant', Furniture:'furniture', Books:'book books reading', Gaming:'game games gaming controller'};
function q14Words(s){return String(s??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];}
function q14QueryPlan(raw){
 let min=0,max=Infinity;
 const q=String(raw??'').toLowerCase().replace(/,/g,'').replace(/\b(under|below|less than|within|up to|maximum|max|budget of|over|above|at least|minimum)\s*(?:₹|rs\.?|inr)?\s*([\d]+(?:\.\d+)?)\s*(k\b|thousand\b|lakh\b)?/g,(_,op,n,u)=>{
   const v=Number(n)*(u==='lakh'?100000:u?1000:1);
   if(['over','above','at least','minimum'].includes(op))min=v+Number(['over','above'].includes(op));else max=v-Number(['under','below','less than'].includes(op));return ' ';
 });
 const words=q14Words(q).filter(w=>!['search','find','show','me','a','an','the','for','some','please','buy','suggest','recommend','best','top','rated','cheap','cheapest','available','get','want','i','need','products','all','in','my','compare','with','deals','offers','sale'].includes(w));
 const only={mobiles:'Smartphones',mobile:'Smartphones',phone:'Smartphones',phones:'Smartphones',smartphones:'Smartphones',smartphone:'Smartphones',shoes:'Sneakers',shoe:'Sneakers',sneaker:'Sneakers',sneakers:'Sneakers',sandals:'Sandals',laptop:'Laptops',laptops:'Laptops',cameras:'Cameras',camera:'Cameras',backpacks:'Backpacks',bottles:'Bottles',headphones:'Headphones',smartwatches:'Smartwatches'};
 const restricted=words.map(w=>only[w]).filter(Boolean);
 if(words.some(w=>['holder','cable','charger','case','stand','accessories'].includes(w)))restricted.length=0;
 return {min,max,words,restricted};
}
function q14Match(p,q){
 const plan=typeof q==='string'?q14QueryPlan(q):q;
 if(p.price<plan.min||p.price>plan.max||plan.restricted.length&&!plan.restricted.includes(p.category))return false;
 const all=new Set(q14Words([p.name,p.brand,p.category,p.department,p.specifications,q14Aliases[p.category]].filter(Boolean).join(' ')));
 return plan.words.every(w=>all.has(w)||all.has(w.replace(/s$/,''))||all.has(w+'s')||[...all].some(t=>w.length>=3&&t.startsWith(w)));
}
function q14Results(q,brand='',group='',min=0,max=Infinity){const plan=q14QueryPlan(q);return catalog.filter(p=>q14Match(p,plan)&&(!brand||p.brand===brand)&&(!group||marketGroup(p)===group)&&p.price>=min&&p.price<=max).sort((a,b)=>{const score=p=>q14Words(p.name+' '+p.brand).filter(w=>q14Words(q).includes(w)).length;return score(b)-score(a);});}
function q14Search(initial){showPanel('Search QWiQ',`<form id="q14SearchForm" class="checkout-form"><label>Search products<input id="q14Query" type="search" autocomplete="off" placeholder="Shoes, laptops, pens…" value="${escapeHTML(typeof initial==='string'?initial:$('#search').value)}"></label><div class="q14-filter"><label>Department<select id="q14Group"><option value="">All departments</option>${marketGroups.slice(1).map(g=>`<option>${escapeHTML(g)}</option>`).join('')}</select></label><label>Brand<select id="q14Brand"><option value="">All brands</option>${[...new Set(catalog.map(p=>p.brand))].sort().map(b=>`<option>${escapeHTML(b)}</option>`).join('')}</select></label><label>Min price ₹<input type="number" id="q14Lower" min="0" placeholder="0"></label><label>Max price ₹<input type="number" min="0" id="q14Price" placeholder="Any"></label></div><button class="btn primary">Search products</button></form><div id="q14Results" aria-live="polite"></div>`,'q14-search');const f=$('#q14SearchForm');priceTrack(f.querySelector('.q14-filter'),$('#q14Lower'),$('#q14Price'));const run=()=>{const q=$('#q14Query').value.trim(),available=q14Results(q,'',$('#q14Group').value,Number($('#q14Lower').value),$('#q14Price').value===''?Infinity:Number($('#q14Price').value)),r=q14Results(q,matchingBrands($('#q14Brand'),available,$('#q14Query')),$('#q14Group').value,Number($('#q14Lower').value),$('#q14Price').value===''?Infinity:Number($('#q14Price').value));$('#q14Results').innerHTML=`<p>${r.length} matching products</p>`+intelCards(r);syncBagButtons();};f.onsubmit=e=>{e.preventDefault();run()};let priceTimer;f.addEventListener('input',e=>{clearTimeout(priceTimer);if(e.target.type==='range')priceTimer=setTimeout(()=>{if(f.isConnected)run()},80);else run()});run();$('#q14Query').focus({preventScroll:true});}
$('#searchButton').onclick=q14Search;
// Preserve the shop filter and results while making header search independent of scrolling.

$('#search').addEventListener('keydown',event=>{
  if(event.key==='Enter'&&!event.isComposing){event.preventDefault();q14Search();}
});
