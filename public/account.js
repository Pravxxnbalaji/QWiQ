'use strict';
// Server-backed account state, separate from guest browser storage.
let accountUser=null,revision=0,syncQueue=Promise.resolve(),syncFailed=false,accountBusy=false;
const guestPersist=persist;
const snapshot=()=>({cart:{...cart},wishlist:[...wishlist],reviews:JSON.parse(JSON.stringify(reviews)),profile:{...profile}});
function counters(){ $('#cartCount').textContent=Object.values(cart).reduce((a,b)=>a+b,0);$('#wishCount').textContent=wishlist.size;syncBagButtons(); }
async function accountAPI(path,data){if(['login','customer/signup'].includes(path)){const status=await fetch('/api/cloud-status',{cache:'no-store'}).then(r=>r.json()).catch(()=>({accounts:false,signup:false}));if(!status.accounts||(path!=='login'&&!status.signup))throw Error('Cloud '+(path==='login'?'accounts':'email signup')+' is not configured. Continue as guest.');}const options=data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};let response,result;
try {
 const timeout=(path==='agent/chat')?65000:30000;
 response=await fetch('/api/'+path,{...options,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(timeout)});
 if(response.redirected||!response.headers.get('content-type')?.includes('application/json'))throw new Error();
 result=await response.json();
}catch{
 throw Object.assign(new Error('Connection interrupted. Check your connection and try again.'),{transport:true});
}
if(!response.ok)throw Error(result.error||'Account service unavailable.');return result;}
function useAccount(result){accountUser=result.user;revision=result.revision;const state=result.state;cart=state.cart;wishlist=new Set(state.wishlist);reviews=state.reviews;orders=state.orders;profile=state.profile;promo=false;syncFailed=false;refreshAccountUI();}
function useGuest(){accountUser=null;revision=0;cart=read('cart',{});wishlist=new Set(read('wishlist',[]));reviews=read('reviews',{});orders=read('orders',[]);profile=read('profile',{});promo=false;syncFailed=false;refreshAccountUI();}
function refreshAccountUI(){counters();renderProducts();renderDiscovery();$('#accountButton').classList.toggle('signed-in',!!accountUser);$('#accountButton').setAttribute('aria-label',accountUser?'Signed in account':'Account');}
function enqueueState(){const data=snapshot(),email=accountUser.email;syncQueue=syncQueue.then(async()=>{if(!accountUser||accountUser.email!==email||syncFailed)return;try{const response=await accountAPI('state',{revision,state:data});revision=response.revision;}catch(e){syncFailed=true;toast('Account data not saved: '+e.message);}});}
persist=function(){if(!accountUser){guestPersist();return;}counters();enqueueState();};
function clearAssistSession(){assistHistory=[];$('#messages').replaceChildren();}
function accountOrders(){return orders.length?orders.map(o=>`<div class="review-item">${orderPhotos(o)}<strong>${escapeHTML(o.id)} · ${money(o.total)}</strong><p>${escapeHTML(o.date)} · ${escapeHTML(o.payment||'Simulated order')}, ${o.items} item(s) · ${escapeHTML(o.status||'Placed')}</p>${o.destination?`<p>${escapeHTML(o.street||"")}</p><button class="btn outline" data-q14-track="${escapeHTML(o.id)}">Track order</button>`:''}</div>`).join(''):'<p>No demo orders yet.</p>';}
const oldShowAccount=showAccount;
// Signup only: mirror the server policy without changing legacy login requirements.
function signupPasswordRules(value){
 const whitespace=/[\s\u001c-\u001f\u0085]/u;
 return [Array.from(value).length>=8&&Array.from(value).length<=20,/[A-Z]/.test(value),/[a-z]/.test(value),/[0-9]/.test(value),Array.from(value).some(c=>!/[A-Za-z0-9]/.test(c)&&!whitespace.test(c)),!whitespace.test(value)];
}
showAccount=function(){if(accountUser){showPanel('Your QWIQ account',`<div class="account-card"><div class="eyebrow"><i></i> QWIQ MEMBER / V6</div><h3>Welcome, ${escapeHTML(profile.name||accountUser.name)}.</h3><p>${escapeHTML(accountUser.email)} · ${accountUser.email_verified?'Email verified':accountUser.verification_method==='terminal'?'Legacy account':'Legacy account (email not verified)'}</p><p class="notice">Your bag, wishlist, private demo reviews and demo orders are saved to this server. Guest data is separate.</p><div class="account-actions">${['admin','seller'].includes(accountUser.role)?'<a href="manage.html" class="btn primary">Open management dashboard ↗</a>':''}<button class="btn outline" id="refreshAccount">Reload saved data</button><button class="btn outline" id="logoutAccount">Sign out</button></div><p id="syncStatus" class="notice">${syncFailed?'Sync failed: reload saved data before continuing.':'Changes sync to this server when you shop.'}</p></div><form id="profileForm" class="checkout-form"><label>Display name<br><input name="name" required maxlength="60" value="${escapeHTML(profile.name||'')}"></label><button class="btn primary">Save profile</button></form><h3>Demo orders</h3>${accountOrders()}`,'account');$('#logoutAccount').onclick=logoutAccount;$('#refreshAccount').onclick=reloadAccount;return;}
return passwordPage();};
async function reloadAccount(){if(accountBusy)return;accountBusy=true;try{await syncQueue;const result=await accountAPI('account');if(result.user)useAccount(result);else useGuest();showAccount();toast('Saved data loaded');}catch(e){toast(e.message);}finally{accountBusy=false;}}
async function logoutAccount(){if(accountBusy)return;if(syncFailed&&!confirm('Unsaved changes will be discarded. Sign out?'))return;accountBusy=true;try{await syncQueue;if(syncFailed&&!confirm('Changes may not have saved. Continue signing out?'))return;await accountAPI('logout',{});useGuest();clearAssistSession();showAccount();toast('Signed out');}catch(e){toast(e.message);}finally{accountBusy=false;}}
$('#accountButton').onclick=showAccount;$('#footerAccount').onclick=showAccount;
// Signed-in checkout is computed server-side, not trusted from browser-provided totals.
document.addEventListener('submit',async e=>{if(e.target.id!=='checkoutForm'||!accountUser)return;e.preventDefault();e.stopImmediatePropagation();if(accountBusy)return;accountBusy=true;const form=e.target;const submit=form.querySelector('button[type=submit]')||form.querySelector('button');if(submit)submit.disabled=true;try{profile.name=String(new FormData(form).get('name')).slice(0,60);persist();await syncQueue;if(syncFailed)throw Error('Bag is not synchronized. Reload saved data in Account.');const result=await accountAPI('checkout',{revision,promo});useAccount(result);showPanel('Demo order placed',`<h3>${escapeHTML(orders[0].id)}</h3><p>Your simulated order is saved to your account. No payment or shipping occurs.</p><button class="btn primary" id="orderAccount">View demo orders</button>`,'confirmation');$('#orderAccount').onclick=openOrderHistory;toast('Demo order created');}catch(err){toast(err.message);}finally{accountBusy=false;if(submit)submit.disabled=false;}},true);
// On-page load, restore an existing cookie session. No API key or password in storage.
if(location.protocol!=='file:')accountAPI('account').then(result=>{if(result.user){useAccount(result);if(panel.open&&panelView==='account')showAccount();}}).catch(()=>{});
