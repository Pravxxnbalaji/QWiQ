'use strict';
// Additive marketplace UI. All pricing and account writes use existing APIs.
const marketGroups=['For You','Fashion','Mobiles','Electronics','Beauty','Home','Appliances','Toys','Baby','Food','Auto accessories','Sports','Furniture','Books','Office & tools'];
const marketLabels={en:marketGroups,hi:['आपके लिए','फ़ैशन','मोबाइल','इलेक्ट्रॉनिक्स','सौंदर्य','घर','उपकरण','खिलौने','शिशु','खाद्य','ऑटो एक्सेसरीज़','खेल','फ़र्नीचर','किताबें','ऑफ़िस और उपकरण'],te:['మీ కోసం','ఫ్యాషన్','మొబైల్స్','ఎలక్ట్రానిక్స్','అందం','ఇల్లు','గృహోపకరణాలు','బొమ్మలు','శిశువు','ఆహారం','వాహన ఉపకరణాలు','క్రీడలు','ఫర్నిచర్','పుస్తకాలు','ఆఫీస్ మరియు పనిముట్లు']};
function marketGroup(p){const c=p.category;if(['Sneakers','Sandals','Clothing','Backpacks','Watches'].includes(c))return 'Fashion';if(c==='Smartphones')return 'Mobiles';if(c==='Beauty and personal care')return 'Beauty';if(c==='Home and kitchen')return /kettle|cooktop|appliance|air fryer/i.test(p.name)?'Appliances':'Home';if(c==='Bottles')return 'Home';if(c==='Grocery')return 'Food';if(c==='Automotive accessories')return 'Auto accessories';if(c==='Sports and fitness')return 'Sports';if(['Toys','Baby','Furniture','Books'].includes(c))return c;if(['Office supplies','Tools and hardware'].includes(c))return 'Office & tools';return 'Electronics';}
const marketDefault=()=>({language:'en',personalize:true,notifications:false,recent:[]});
let marketState={...marketDefault(),...read('marketPrefs',{})},marketSelected='For You',marketMin=0,marketMax=Infinity,marketRating=0,marketStock=false,marketDeals=false,marketEpoch=0,marketQueue=Promise.resolve();
const marketHistory=()=>marketState.personalize?marketState.recent.filter(id=>byId(id)):[];
const marketJitter=new Map(catalog.map(p=>[p.id,Math.random()]));
function sortFeatured(items){
 if(marketSelected!=='For You')return items;
 const ranks=new Map(items.map(p=>[p,marketRank(p)]));
 return items.sort((a,b)=>ranks.get(b)-ranks.get(a));
}
function marketRank(p){if(marketSelected!=='For You')return 0;const history=marketHistory().map(byId).filter(Boolean),likes=marketState.personalize?[...wishlist].map(byId).filter(Boolean):[];return (history.filter(x=>marketGroup(x)===marketGroup(p)).length*5)+(likes.filter(x=>x.category===p.category).length*3)+(history.some(x=>x.id===p.id)?-4:0)+(marketJitter.get(p.id)||0);}
function marketAllows(p){return (marketSelected==='For You'||marketGroup(p)===marketSelected)&&p.price>=marketMin&&p.price<=marketMax&&(!marketStock||p.stock!==0)&&(!marketDeals||off(p)>=20)&&p.rating>=marketRating;}
function marketReset(){marketSelected=departmentParams.get('department')||'For You';marketMin=0;marketMax=Infinity;marketRating=0;marketStock=false;marketDeals=false;marketControls();}
function marketControls(){if(!$('#marketNav'))return;$('#marketNav').innerHTML=marketGroups.map((g,i)=>`<button type="button" data-market-group="${g}" aria-pressed="${marketSelected===g}">${marketLabels[marketState.language]?.[i]||g}</button>`).join('');$('#marketMin').value=marketMin||'';$('#marketMax').value=Number.isFinite(marketMax)?marketMax:'';$('#marketRating').value=String(marketRating);$('#marketStock').checked=marketStock;$('#marketDeals').checked=marketDeals;syncMarketPrices();}
function marketSave(patch){const ep=marketEpoch;marketState={...marketState,...patch};if(!marketState.personalize)marketState.recent=[];if(!accountUser){save('marketPrefs',marketState);return Promise.resolve(true);}const payload={...patch};marketQueue=marketQueue.catch(()=>{}).then(async()=>{if(ep!==marketEpoch||!accountUser)return false;await accountAPI('account/preferences',payload);return true;}).catch(e=>{if(ep===marketEpoch)toast('Preferences not synced: '+e.message);return false;});return marketQueue;}
function marketAccountChange(){const ep=++marketEpoch;marketState=accountUser?{...marketDefault(),personalize:false}:{...marketDefault(),...read('marketPrefs',{})};recentIds=marketState.personalize?marketHistory():[];renderDiscovery();marketControls();renderProducts();if(accountUser)accountAPI('account/preferences').then(v=>{if(ep===marketEpoch){marketState=v;recentIds=marketHistory();renderDiscovery();marketControls();renderProducts();}}).catch(()=>{});}
const marketPriorAccount=useAccount,marketPriorGuest=useGuest;useAccount=function(r){const old=accountUser?.email;marketPriorAccount(r);if(old!==accountUser?.email)marketAccountChange();};useGuest=function(){marketPriorGuest();marketAccountChange();};
const shop=$('#shop');const band=document.createElement('section');band.className='market-band';band.setAttribute('aria-label','Shop departments');band.innerHTML='<div class="wrap market-band-inner"><nav id="marketNav" aria-label="Departments"></nav><button id="marketCamera" class="btn outline" aria-label="Camera search">▣ Lens</button><button type="button" id="myOrders" class="btn outline" data-market-account="orders">My orders</button></div>';document.querySelector('header.header').after(band);
const filters=document.createElement('div');filters.className='market-filters';filters.innerHTML='<label>Min price ₹<input id="marketMin" type="number" min="0" placeholder="0"></label><label>Max price ₹<input id="marketMax" type="number" min="0" placeholder="Any"></label><label>Sample rating<select id="marketRating"><option value="0">Any</option><option value="3">3+ stars</option><option value="4">4+ stars</option><option value="4.5">4.5+ stars</option></select></label><label class="market-check"><input type="checkbox" id="marketStock"> In stock</label><label class="market-check"><input type="checkbox" id="marketDeals"> 20%+ off</label>';$('.catalog-bar').after(filters);const syncMarketPrices=priceTrack(filters,$('#marketMin'),$('#marketMax'));marketControls();
$('#marketNav').onclick=e=>{const button=e.target.closest('[data-market-group]');if(button)openDepartment(button.dataset.marketGroup)};
let filterTimer;filters.addEventListener('input',e=>{marketMin=Math.max(0,Number($('#marketMin').value)||0);marketMax=$('#marketMax').value===''?Infinity:Math.max(0,Number($('#marketMax').value)||0);marketRating=Number($('#marketRating').value);marketStock=$('#marketStock').checked;marketDeals=$('#marketDeals').checked;clearTimeout(filterTimer);if(e.target.type==='range')filterTimer=setTimeout(renderProducts,80);else renderProducts();});
$('#marketCamera').onclick=()=>$('#visualSearch').click();
// Promotions are linked to the actual listing, not a dummy banner.
const promos=document.createElement('section');promos.className='market-promos wrap';promos.innerHTML='<div class="market-heading"><div><span class="eyebrow">QWIQ / FEATURED PICKS</span><h2>Discover something new<span>.</span></h2></div><div class="market-promo-controls"><button class="btn outline" id="promoPrev" aria-label="Previous promotion">←</button><button class="btn outline" id="promoNext" aria-label="Next promotion">→</button><button class="btn outline" id="promoPause">Pause</button></div></div><div class="market-promo-rail" id="promoRail" aria-label="Sample product promotions"></div>';shop.before(promos);
const promoProducts=marketGroups.slice(1).map(g=>catalog.filter(p=>marketGroup(p)===g).sort((a,b)=>off(b)-off(a))[0]).filter(Boolean);$('#promoRail').innerHTML=promoProducts.map(p=>`<a class="market-promo" href="/?product=${encodeURIComponent(p.id)}" data-promo-id="${escapeHTML(p.id)}"><div><small>${escapeHTML(marketGroup(p))} / SAMPLE OFFER</small><h3>${escapeHTML(p.name)}</h3><strong>${money(p.price)}</strong><span>Explore product ↗</span></div><img loading="lazy" src="${escapeHTML(p.images[0])}" alt="${escapeHTML(p.name)} representative image"></a>`).join('');
const rail=$('#promoRail');let marketPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;$('#promoPause').textContent=marketPaused?'Play':'Pause';const movePromo=d=>{const distance=Math.max(240,rail.clientWidth*.65);if(d>0&&rail.scrollLeft>=rail.scrollWidth-rail.clientWidth-5)rail.scrollTo({left:0,behavior:'smooth'});else rail.scrollBy({left:d*distance,behavior:marketPaused?'instant':'smooth'});};$('#promoPrev').onclick=()=>movePromo(-1);$('#promoNext').onclick=()=>movePromo(1);$('#promoPause').onclick=()=>{marketPaused=!marketPaused;$('#promoPause').textContent=marketPaused?'Play':'Pause';};setInterval(()=>{if(!marketPaused&&!document.hidden&&!panel.open&&!assistant.open&&!promos.matches(':hover')&&!promos.contains(document.activeElement))movePromo(1);},6500);
rail.onclick=e=>{const a=e.target.closest('[data-promo-id]');if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();showProduct(a.dataset.promoId);};
const marketPriorProduct=showProduct;showProduct=function(id){marketPriorProduct(id);if(byId(id)&&marketState.personalize){const ids=[id,...marketHistory().filter(x=>x!==id)].slice(0,30);marketSave({recent:ids});}const t=$('.detail-actions');if(t){const b=document.createElement('button');b.className='btn primary';b.textContent='Buy now';b.onclick=()=>marketBuy(id);t.append(b);}};
// Buy now prepares checkout; it does not place an order or silently discard the existing bag.
function marketBuy(id){if(!byId(id)||byId(id).stock===0)return toast('This item is out of stock.');if(!cart[id]){add(id);}showCheckout();}
function marketCards(title,items){items=items.filter(Boolean).slice(0,6);return items.length?`<section class="market-suggestions"><h3>${title}</h3><div class="market-mini-rail">${items.map(p=>`<button class="market-mini" data-action="product" data-id="${escapeHTML(p.id)}"><img src="${escapeHTML(p.images[0])}" alt=""><strong>${escapeHTML(p.name)}</strong><span>${money(p.price)}</span></button>`).join('')}</div></section>`:'';}
showCart=function(){const items=Object.entries(cart).filter(([id,q])=>byId(id)&&q>0),t=totals(),mrp=items.reduce((n,[id,q])=>n+byId(id).mrp*q,0);showPanel('Your shopping cart',`<p class="notice">Demo shopping only. No payment or shipping. Buy now prepares the current bag for checkout.</p>${items.length?items.map(([id,q])=>{const p=byId(id);return `<article class="market-cart-row"><button class="market-cart-image" data-action="product" data-id="${escapeHTML(id)}"><img src="${escapeHTML(p.images[0])}" alt="${escapeHTML(p.name)}"></button><div><h3>${escapeHTML(p.brand)} · ${escapeHTML(p.name)}</h3>${variantPicker(p)}<p><strong>${money(p.price)}</strong> <del>${money(p.mrp)}</del> / unit</p><div class="quantity"><button data-action="minus" data-id="${id}" aria-label="Decrease quantity">−</button><span>${q}</span><button data-action="plus" data-id="${id}" aria-label="Increase quantity">+</button></div><div class="market-cart-actions"><button class="text-btn" data-action="remove" data-id="${id}">Remove</button><button class="text-btn" data-market-move="${id}">Move to wishlist</button><button class="text-btn" data-market-buy="${id}">Buy now</button></div></div><strong>${money(p.price*q)}</strong></article>`;}).join('')+`<section class="market-price"><h3>Offers & price details</h3><form id="promoForm"><input name="code" placeholder="QWIQ10" aria-label="Demo coupon"><button class="btn outline">Apply coupon</button></form><small>Sample offer: QWIQ10. Signed-in checkout validates eligibility and delivery separately.</small><div class="total"><span>MRP total</span><span>${money(mrp)}</span></div><div class="total"><span>Product discount</span><span>−${money(mrp-t.subtotal)}</span></div><div class="total"><span>Coupon estimate</span><span>−${money(t.discount)}</span></div><div class="total"><strong>Estimated total</strong><strong>${money(t.total)}</strong></div><p class="market-saving">You save ${money(mrp-t.total)} against sample MRP.</p><button class="btn primary" data-action="checkout">Proceed to buy ↗</button></section>`:'<div class="empty">Your cart is empty. Explore the store or your wishlist.</div>'}${marketCards('Recently viewed',marketHistory().map(byId))}${marketCards('Your wishlist',[...wishlist].map(byId))}${marketCards('Suggested for you',sortFeatured(catalog.filter(p=>!cart[p.id])))}`,'cart');};
$('#cartButton').onclick=showCart;
document.addEventListener('click',e=>{const move=e.target.closest('[data-market-move]'),buy=e.target.closest('[data-market-buy]');if(move&&byId(move.dataset.marketMove)){const id=move.dataset.marketMove;wishlist.add(id);delete cart[id];persist();renderProducts();showCart();toast('Moved to wishlist');}if(buy)marketBuy(buy.dataset.marketBuy);});
const accountEntries=[['orders','My orders'],['wishlist','Wishlist'],['profile','Edit profile'],['addresses','Saved addresses'],['language','Change languages'],['notifications','Notification settings'],['gift','Gift cards'],['payment','Saved payment methods'],['privacy','Privacy center'],['devices','Manage devices'],['faq','FAQs'],['terms','Terms'],['policies','Policies & licences'],['activity','My activity'],['help','Help'],['logout','Log out']];
const marketAccountLabels={hi:['मेरे ऑर्डर','पसंदीदा','प्रोफ़ाइल बदलें','सहेजे पते','भाषा बदलें','सूचना सेटिंग्स','गिफ़्ट कार्ड','भुगतान विधियाँ','गोपनीयता','डिवाइस प्रबंधन','सामान्य प्रश्न','शर्तें','नीतियाँ और लाइसेंस','मेरी गतिविधि','सहायता','लॉग आउट'],te:['నా ఆర్డర్లు','ఇష్టాల జాబితా','ప్రొఫైల్ మార్చండి','చిరునామాలు','భాష మార్చండి','నోటిఫికేషన్లు','గిఫ్ట్ కార్డులు','చెల్లింపు పద్ధతులు','గోప్యత','పరికరాలు','తరచుగా అడిగే ప్రశ్నలు','నిబంధనలు','విధానాలు మరియు లైసెన్సులు','నా కార్యకలాపాలు','సహాయం','లాగ్ అవుట్']};
function memberMenu(){return '<div class="market-account-menu">'+accountEntries.map(([id,label],i)=>`<button class="market-account-item" data-market-account="${id}"><span>${marketAccountLabels[marketState.language]?.[i]||label}</span><span aria-hidden="true">↗</span></button>`).join('')+'</div>';}
function backMember(){return '<button class="text-btn" data-market-account="back">← Account</button>';}
function memberView(title,html){showPanel(title,backMember()+html,'market-account');}
const marketPriorShowAccount=showAccount;
showAccount=function(){if(!accountUser)return passwordPage();showPanel('Your QWiQ account',`<div class="account-card"><div class="eyebrow">QWIQ / MEMBER ACCESS</div><h3>Welcome, ${escapeHTML(profile.name||accountUser.name)}.</h3><p>${escapeHTML(accountUser.email)} · ${accountUser.email_verified?'Email verified':'Email not verified'}</p><div class="account-actions">${['admin','seller'].includes(accountUser.role)?'<a class="btn primary" href="/manage.html">QWiQ Studio ↗</a>':''}<button class="btn outline" id="reloadMember">Reload saved data</button></div><p class="notice">${syncFailed?'Shopping sync failed; reload saved data.':'Demo account. Orders do not involve actual payments.'}</p></div>${memberMenu()}`,'account');$('#reloadMember').onclick=reloadAccount;if(!['admin','seller'].includes(accountUser.role))googleOption($('#reloadMember').parentElement,true);};
$('#accountButton').onclick=showAccount;$('#footerAccount').onclick=showAccount;
async function marketDevices(){if(!accountUser){showAccount();return toast('Sign in to manage sessions.');}memberView('Manage devices','<p>Loading active sessions…</p>');try{const d=await accountAPI('account/security');if($('#panelTitle').textContent!=='Manage devices')return;memberView('Manage devices',`<p class="notice">Review sign-ins and revoke unfamiliar sessions. Device labels are browser estimates, not hardware identities.</p>${d.sessions.map((x,i)=>`<article class="review-item"><strong>${x.current?'Current session':escapeHTML(x.label||'Other session')}</strong><p>${x.created?'Signed in '+escapeHTML(new Date(x.created*1000).toLocaleString())+' · ':''}Expires ${escapeHTML(new Date(x.expires*1000).toLocaleString())}</p>${x.current?'':'<button class="btn outline" data-market-revoke="'+escapeHTML(x.id)+'">Sign out session</button>'}</article>`).join('')}<button id="logoutEverywhere" class="btn outline">Sign out all devices</button><h3>Security activity</h3>${d.history.map(x=>`<article class="review-item"><strong>${escapeHTML(x.kind.replaceAll('_',' '))}</strong><p>${escapeHTML(new Date(x.created*1000).toLocaleString())} · ${escapeHTML(x.detail)}</p></article>`).join('')||'<p>No recent activity.</p>'}`);$('#logoutEverywhere').onclick=async()=>{if(!confirm('Sign out all sessions, including this one?'))return;try{await syncQueue;await accountAPI('account/security',{action:'logout_all'});useGuest();clearAssistSession();showAccount();toast('All sessions signed out.');}catch(e){toast(e.message);}};}catch(e){memberView('Manage devices',`<p>${escapeHTML(e.message)}</p>`);}}

function marketPreferenceView(kind){const lang=marketState.language;if(kind==='language'){memberView('Change languages',`<form class="checkout-form" id="marketLang"><label>Navigation language<select name="language"><option value="en" ${lang==='en'?'selected':''}>English</option><option value="hi" ${lang==='hi'?'selected':''}>हिन्दी</option><option value="te" ${lang==='te'?'selected':''}>తెలుగు</option></select></label><button class="btn primary">Save language</button></form><p class="notice">Department and account menu labels change. Full product descriptions, checkout and support remain English.</p>`);$('#marketLang').onsubmit=async e=>{e.preventDefault();if(!await marketSave({language:new FormData(e.target).get('language')}))return;marketControls();showAccount();};}else if(kind==='notifications'){memberView('Notification settings',`<form id="marketNotify" class="checkout-form"><label><input type="checkbox" name="enabled" ${marketState.notifications?'checked':''}> Allow local browser notifications</label><button class="btn primary">Save preference</button></form><p class="notice">No marketing emails, WhatsApp or background notifications are sent. Browser permission is separate and may be denied.</p>`);$('#marketNotify').onsubmit=async e=>{e.preventDefault();let enabled=new FormData(e.target).has('enabled');if(enabled){if(!('Notification'in window))return toast('Browser notifications unavailable.');try{enabled=(await Notification.requestPermission())==='granted';}catch{enabled=false;}}if(!await marketSave({notifications:enabled}))return;marketPreferenceView('notifications');toast(enabled?'Browser preference enabled':'Notifications disabled');};}else{memberView('Privacy center',`<form class="checkout-form" id="marketPrivacy"><label><input name="personalize" type="checkbox" ${marketState.personalize?'checked':''}> Use viewing history and wishlist for recommendations</label><button class="btn primary">Save privacy preference</button></form><button class="btn outline" id="marketClearHistory">Clear viewing history</button><p class="notice">Guest data stays in your browser. Verified accounts use the configured cloud database. Lens images are processed locally. Never submit real payment credentials or delivery details in this demo.</p><button class="btn outline" id="marketPrefs">Manage AI preferences and price watches</button>`);const clear=async()=>{recentIds=[];if(!accountUser)save('recentV2',[]);const saved=await marketSave({recent:[]});renderDiscovery();renderProducts();return saved;};$('#marketPrivacy').onsubmit=async e=>{e.preventDefault();const enabled=new FormData(e.target).has('personalize');if(!await marketSave({personalize:enabled}))return;if(!enabled)await clear();renderProducts();marketPreferenceView('privacy');toast('Privacy preference updated');};$('#marketClearHistory').onclick=async()=>{if(await clear())toast('Viewing history cleared');};$('#marketPrefs').onclick=showIntelPrefs;}}
function marketAccountPage(id){switch(id){case'back':return showAccount();case'orders':return openOrderHistory();case'wishlist':return showWishlist();case'profile':return memberView('Edit profile',`<form class="checkout-form" id="profileForm"><label>Display name<input name="name" required maxlength="60" value="${escapeHTML(profile.name||'')}"></label><button class="btn primary">Save profile</button></form>${accountUser?`<p>Email: ${escapeHTML(accountUser.email)}</p>`:'<p class="notice">Guest profile is stored in this browser.</p>'}`);case'addresses':return marketAddresses();case'language':case'notifications':case'privacy':return marketPreferenceView(id);case'gift':return memberView('Gift cards','<p>No gift cards are issued in this demonstration. Purchasing and redeeming gift cards requires a verified stored-value and payment integration. No balances or codes are fabricated.</p>');case'payment':return memberView('Saved payment methods','<p>No payment methods are stored. Live payment provider is disabled. Never enter card numbers, CVVs, banking credentials or UPI PINs in QWiQ.</p>');case'devices':return marketDevices();case'faq':return memberView('Frequently asked questions','<details open><summary>Can I place real orders?</summary><p>No, orders and checkout are simulated.</p></details><details><summary>How do I sign in?</summary><p>Use a password or request an email code. A new account is created only after you verify your email.</p></details><details><summary>How does Lens work?</summary><p>It compares local image color distributions, not guaranteed product identity.</p></details>');case'terms':return memberView('Terms of demonstration','<p>QWiQ is an independent educational storefront. Listings, stock, discounts, ratings, orders and payments are development data. No commercial offer, real fulfilment or brand endorsement is implied.</p>');case'policies':return memberView('Policies & licences','<p>Use only product images for which you have publication rights. Sample images are representative. Guest data remains on this browser; connected accounts use a configured database. This demonstration is not a reviewed commercial privacy policy.</p><a class="btn outline" href="/image-credits.html">Image licences and credits ↗</a>');case'activity':return memberView('My activity',`<p class="notice">Your opted-in viewing history, saved products and sample orders.</p>${marketCards('Recently viewed',marketHistory().map(byId))||'<p>No viewing history.</p>'}${marketCards('Wishlist',[...wishlist].map(byId))}${accountOrders()}<button class="btn outline" data-market-account="privacy">Manage viewing history</button>`);case'help':return agentTickets();case'logout':return accountUser?logoutAccount():toast('You are browsing as a guest.');}}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-market-account],[data-market-address],[data-market-revoke]');if(!b)return;if(b.dataset.marketAccount)return marketAccountPage(b.dataset.marketAccount);if(b.dataset.marketAddress&&confirm('Delete this sample address?')){try{await accountAPI('commerce/address/delete',{id:b.dataset.marketAddress});await marketAddresses();}catch(err){toast(err.message);}}if(b.dataset.marketRevoke&&confirm('Sign out this other session?')){try{await accountAPI('account/devices',{id:b.dataset.marketRevoke});await marketDevices();}catch(err){toast(err.message);}}});
renderProducts();

const marketPriorAction=action;action=function(name,data){if(name==='brand'||name==='category'){marketSelected='For You';marketControls();}return marketPriorAction(name,data);};
if(!marketState.personalize){recentIds=[];renderDiscovery();}

// Load Google Identity Services only after the user chooses Google.
let googleLibrary;
function googleOption(anchor,link,passwordField){
 const host=document.createElement('div'),start=document.createElement('button'),note=document.createElement('p');
 start.type='button';
 start.className='btn outline';
 start.textContent=link?'Link Google':'Continue with Google';
 host.style.cssText='margin:12px 0;display:grid;gap:8px;justify-items:center';
 start.style.width='100%';
 note.setAttribute('role','status');
 note.className='notice';
 host.append(start,note);
 anchor.after(host);
 start.onclick=async()=>{
   start.disabled=true;
   note.textContent='Preparing Google sign-in…';
   try{
     const config=await accountAPI('google/start',{});
     if(!config.client_id)throw Error('Google sign-in is not enabled yet. Email sign-in is available.');
     if(!googleLibrary)googleLibrary=new Promise((resolve,reject)=>{
       const script=document.createElement('script');
       script.src='https://accounts.google.com/gsi/client';
       script.async=true;
       script.onload=resolve;
       script.onerror=()=>{googleLibrary=null;reject(Error('Google could not load. Try email sign-in.'));};
       document.head.append(script);
     });
     await googleLibrary;
     if(!host.isConnected)return;
     let used=false;
     const slot=document.createElement('div');
     start.replaceWith(slot);
     note.textContent=link?'Choose the Google account matching your verified email.':'Choose your Google account.';
     window.google.accounts.id.initialize({
       client_id:config.client_id,nonce:config.nonce,auto_select:false,ux_mode:'popup',
       callback:async response=>{
         if(used||!host.isConnected)return;
         used=true;
         slot.remove();
         note.textContent='Verifying with QWiQ…';
         try{
           const data=await accountAPI('google/verify',{credential:response.credential,link,...(passwordField?{newPassword:passwordField.value}:{})});
           useAccount(data);clearAssistSession();showAccount();
           toast(link?'Google account linked.':'Signed in with Google.');
         }catch(error){
           note.textContent=error.message;
           host.prepend(start);start.disabled=false;
         }
       }
     });
     window.google.accounts.id.renderButton(slot,{theme:'outline',size:'large',text:'continue_with',shape:'pill',width:Math.min(320,host.clientWidth)});
   }catch(error){note.textContent=error.message;start.disabled=false;}
 };
}

function priceTrack(host,low,high){
 const bar=document.createElement('div'),max=Math.max(...catalog.map(p=>p.price));
 bar.className='price-track';
 bar.innerHTML=['Minimum','Maximum'].map(label=>`<input type="range" aria-label="${label} price in rupees" min="0" max="${max}">`).join('');
 host.append(bar);
 const [a,b]=bar.children;
 function sync(){
  a.value=low.value||0;b.value=high.value||max;
  bar.style.setProperty('--lo',a.value*100/max+'%');
  bar.style.setProperty('--hi',b.value*100/max+'%');
  a.style.zIndex=+b.value===max&&+a.value===max?'2':'0';
 }
 host.addEventListener('input',e=>{
  if(e.target===a)low.value=Math.min(+a.value,+b.value);
  if(e.target===b)high.value=Math.max(+a.value,+b.value);
  sync();
 });
 sync();return sync;
}

async function marketAddresses(){
 if(!accountUser)return showAccount();
 memberView('Saved addresses','<p>Loading addresses…</p>');
 try{
  const {addresses}=await commerceLoad();
  if(panelView!=='market-account'||$('#panelTitle').textContent!=='Saved addresses')return;
  memberView('Saved addresses',addresses.map(a=>`<article class="commerce-order">
   <h3>${escapeHTML(a.label)} · ${escapeHTML(a.name)}</h3>
   <p>${[a.line,a.city,a.state,a.postal,a.country].filter(Boolean).map(escapeHTML).join(', ')}</p>
   <button class="btn outline" data-market-address="${escapeHTML(a.id)}">Delete</button>
   <button class="btn primary" data-deliver="${escapeHTML(a.id)}">Use at checkout</button></article>`).join('')||'<p>No saved addresses yet.</p>');
  $('#panelContent').insertAdjacentHTML('beforeend',addressForm());
  bindAddress(marketAddresses);
  for(const button of document.querySelectorAll('[data-deliver]'))button.onclick=()=>showCheckout(button.dataset.deliver);
 }catch(error){memberView('Saved addresses',`<p role="alert">${escapeHTML(error.message)}</p>`)}
}
