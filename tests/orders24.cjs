const fs=require('fs'),vm=require('vm'),assert=require('assert');
const env={window:{},document:{addEventListener(){}},escapeHTML:s=>s.replaceAll('<','&lt;').replaceAll('"','&quot;')};
for(const file of ['catalog','listing-photos','order-photos'])vm.runInNewContext(fs.readFileSync('public/'+file+'.js','utf8'),env);
const rows=env.window.QWIQ_CATALOG;
env.byId=id=>rows.find(p=>p.id===id);
for(const p of rows){
 const html=env.orderPhotos({lines:[{id:p.id,quantity:2}]});
 assert(html.includes(p.images[0])&&html.includes('×2')&&html.includes('data-id="'+p.id+'"'),p.id);
}
const lines=[{id:rows[0].id,quantity:1},{id:rows[150].id,quantity:3}];
assert.equal(env.orderPhotos({lines}).match(/<img/g).length,2);
assert.equal(env.orderPhotos({items:3}),'');
assert(!env.orderPhotos({lines:[{...lines[0],name:'<script>'}]}).includes('<script>'));
console.log('PASS 221 order thumbnails, multi-item, legacy orders and escaping');
let history;
env.accountUser=null;env.accountOrders=()=>env.orderPhotos({lines});
env.showPanel=(title,html,view)=>history={title,html,view};
env.openOrderHistory();assert.equal(history.view,'guest-orders');assert(history.html.includes('×3'));
env.accountUser={};env.showCommerce=()=>history='signed';env.openOrderHistory();assert.equal(history,'signed');
env.orders=[{id:'a',lines,date:'today',total:10},{id:'b',lines,date:'today',total:20}];
env.money=n=>String(n);env.orderCard=()=>'<article>current</article>';
const output=env.combinedOrderCards([{id:'a'}]);assert(output.includes('current')&&output.includes('b · 20')&&!output.includes('a · 10'));
console.log('PASS guest and signed-in order history, older order visibility');
