const vm=require('vm'),fs=require('fs'),assert=require('assert');
const read=f=>fs.readFileSync('public/'+f+'.js','utf8');
const env={window:{},document:{addEventListener(){}},URLSearchParams,location:{search:''}};
vm.runInNewContext(read('catalog')+';const catalog=window.QWIQ_CATALOG;'+read('qwiq-discovery').split('function q14Search')[0]+read('intelligence').split('function smartFind')[1].split('function intelCards')[0].replace('(q){','function smartFind(q){'),env);
const rows=env.window.QWIQ_CATALOG;
for(const q of ['mobiles under 10000','mobiles below ₹10,000','mobiles under 10k']){const list=env.smartFind(q).list;assert.equal(list.length,3);assert(list.every(p=>p.category==="Smartphones"&&p.price<10000))}
rows.push({id:'test',category:'Smartphones',brand:'Test',name:'Budget',price:9999},{id:'exclude',category:'Smartphones',brand:'Test',name:'Limit',price:10000});
assert.deepEqual(env.smartFind('mobiles under 10000').list.filter(p=>p.brand==='Test').map(x=>x.id),['test']);
for(const [q,cat] of Object.entries({mobiles:'Smartphones',shoes:'Sneakers',sandals:'Sandals',laptops:'Laptops',cameras:'Cameras'})){
 const matches=env.smartFind(q).list;assert(matches.length&&matches.every(p=>p.category===cat),q);
}
console.log('PASS smart search, strict budget boundary, no unrelated results');
