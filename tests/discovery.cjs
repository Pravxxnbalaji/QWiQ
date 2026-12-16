const fs=require('fs'),assert=require('assert'),vm=require('vm');
const read=name=>fs.readFileSync('public/'+name+'.js','utf8');
const mock={window:{}};
vm.runInNewContext(read('catalog')+";const catalog=window.QWIQ_CATALOG;"+read('qwiq-discovery').split("function q14Search")[0]+read('qwiq-models').split('function q14Model')[0],mock);
const cats=[...new Set(mock.window.QWIQ_CATALOG.map(p=>p.category))];
assert.equal(cats.length,27);
assert.equal(new Set(cats.map(c=>JSON.stringify(mock.q14Mesh(c)))).size,27);
for(const q of ['shoes','Nike shoes','search for shoes','sandals','mobiles','pens','laptops','zzzzunknown']){
 const list=mock.q14Results(q); console.log(q,list.length);
 if(q==='zzzzunknown')assert.equal(list.length,0);else assert(list.length);
 if(q==='Nike shoes')assert(list.every(p=>p.brand==='Nike'));
}
