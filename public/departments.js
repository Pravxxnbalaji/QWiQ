'use strict';
let departmentParams=new URLSearchParams(location.search);
function openDepartment(group,section=''){
 const url=new URL(location.pathname,location.origin);
 url.searchParams.set('department',group);
 if(section)url.searchParams.set('section',section);
 visitCollection(url);
}
function segmentCards(list,card){
 const group=departmentParams.get('department'),section=departmentParams.get('section');
 const brand=departmentParams.get('brand');
 if(brand){
   list=list.filter(p=>p.brand===brand);
   $('#resultCount').textContent=list.length+' products';
   return list.map(card).join('')||'<p>No matching products for this brand.</p>';
 }
 if(group&&typeof marketGroup==='function'){
   list=list.filter(p=>(group==='For You'||marketGroup(p)===group)&&(!section||section===p.category));
   if(group==='For You'&&!section)list=list.slice(0,12);
   $('#resultCount').textContent=list.length+' products';
   return list.map(card).join('')||'<p>No matching products in this department.</p>';
 }
 if(category||saleOnly||typeof marketMin!=='undefined'&&(marketMin>0||marketMax<Infinity||marketRating||marketDeals||marketStock)||$('#brandFilter').value||$('#search').value.trim()||$('#sort').value!=='featured')return list.map(card).join('');
 const groups=new Map();
 for(const p of list){
   const key=typeof marketGroup==='function'?marketGroup(p):p.category;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(p);
 }
 const keys=typeof marketGroup==='function'?marketGroups.slice(1).filter(k=>groups.has(k)):Array.from(groups.keys());
 $('#resultCount').textContent=list.length+' products across '+keys.length+' departments';
 return keys.slice(0,6).map(k=>{
   const rows=groups.get(k);
   const picks=[...new Map(rows.map(p=>[p.category,p])).values()];
   const shown=[...new Set([...picks,...rows])].slice(0,4);
   return '<div class="segment"><h3>'+escapeHTML(k)+'</h3><button class="text-btn" data-dept="'+escapeHTML(k)+'">View all '+rows.length+' ↗</button></div>'+shown.map(card).join('');
 }).join('');
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-dept]');if(b)openDepartment(b.dataset.dept);
});

let collectionHome,collectionTransition;
function visitCollection(url){
 history.pushState(null,'',url);
 changeCollection();
}
function changeCollection(){
 const paint=()=>{
   renderCollection();
   window.scrollTo({top:0,behavior:'instant'});
 };
 collectionTransition?.skipTransition();
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return paint();
 if(document.startViewTransition)collectionTransition=document.startViewTransition(paint);
 else{
   paint();
   $('#shop').animate?.([{opacity:.25,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});
 }
}
function renderCollection(){
 departmentParams=new URLSearchParams(location.search);
 const g=departmentParams.get('department'),brand=departmentParams.get('brand');
 const title=brand||departmentParams.get('section')||g;
 document.body.classList.toggle('department-only',!!title);
 $('#shop h2').innerHTML=title?escapeHTML(title):collectionHome.heading;
 $('#shop .section-top p').textContent=brand?'Showing only products from '+brand+'.':g?'Browse this department or choose another above.':collectionHome.description;
 $('#resetFilters').textContent=title?'Clear filters':collectionHome.reset;
 $('#brandFilter').hidden=!!brand;
 $('.header .logo').href=title?location.pathname:'#home';
 reset();
}
document.addEventListener('DOMContentLoaded',()=>{
 collectionHome={heading:$('#shop h2').innerHTML,description:$('#shop .section-top p').textContent,reset:$('#resetFilters').textContent};
 if(departmentParams.has('department')||departmentParams.has('brand'))renderCollection();
 window.addEventListener('popstate',()=>{
   if(new URLSearchParams(location.search).toString()!==departmentParams.toString())changeCollection();
 });
});
