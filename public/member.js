'use strict';
function passwordPage(create=false){
 showPanel(create?'Create account':'Sign in',`<form class="checkout-form" id="passwordAccess">
 ${create?'<label>Name<input name="name" autocomplete="name" maxlength="60" required></label>':''}
 <label>Email<input type="email" name="email" autocomplete="username" required maxlength="254"></label>
 <label>Password<input name="password" type="password" autocomplete="${create?'new-password':'current-password'}" required maxlength="${create?20:128}"></label>
 ${create?'<small>8–20 characters with uppercase, lowercase, a number and a symbol. No spaces.</small>':''}
 <button class="btn primary">${create?'Create account':'Sign in'}</button>
 <button type="button" class="btn outline" id="swapAccess">${create?'Already registered? Sign in':'Create a new account'}</button>
 <small>Stay signed in on this device. Sign out after using a shared computer.</small><output role="status"></output></form>
 ${orders.length?'<button type="button" class="btn outline" data-market-account="orders">Guest orders on this device</button>':''}<a class="text-btn" href="/manage.html">Staff portal ↗</a>`,'account');
 $('#swapAccess').onclick=()=>passwordPage(!create);
 const f=$('#passwordAccess');
 googleOption(f,false);
 if(!create){
  const setup=document.createElement('details');
  setup.innerHTML='<summary>Studio owner access</summary><label>Set a new staff password after Google verification <input type="password" autocomplete="new-password" minlength="8" maxlength="20"></label><p>Use the configured owner Google account. Changing your password signs out other sessions.</p>';
  f.nextElementSibling.after(setup);
  googleOption(setup.querySelector('p'),false,setup.querySelector('input'));
 }
 f.onsubmit=async ev=>{
  ev.preventDefault();const submit=f.querySelector('button');submit.disabled=true;
  try{
   const payload=Object.fromEntries(new FormData(f));payload.guest={cart:{...cart},wishlist:[...wishlist]};
   const result=await accountAPI(create?'customer/signup':'login',payload);
   useAccount(result);clearAssistSession();showAccount();
  }catch(error){f.querySelector('output').textContent=error.message}finally{submit.disabled=false}
 };
}
if(location.hash==='#staff-access'){
 history.replaceState(null,'',location.pathname+location.search);
 location.replace('/manage.html');
}
fetch('/api/cloud-status',{cache:'no-store'}).then(r=>r.json()).then(d=>{
 if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.support_email||'')){
   const link=document.createElement('a');link.href='mailto:'+encodeURI(d.support_email);link.textContent=d.support_email;$('#contactEmail').append(link);
 }
}).catch(()=>{});
