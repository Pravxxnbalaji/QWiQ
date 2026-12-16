const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert');
const js=name=>fs.readFileSync('public/'+name+'.js','utf8');
const ctx={window:{},agentCards:items=>ctx.items=items,money:String,document:{addEventListener(){}}};
vm.runInNewContext(js('catalog')+';const catalog=window.QWIQ_CATALOG;'+js('listing-photos')+js('qwiq-discovery').split('function q14Search')[0]+js('agent').slice(js('agent').indexOf('function localCatalogueReply')),ctx);
for(const p of ctx.window.QWIQ_CATALOG){
 assert(ctx.localCatalogueReply(p.brand+' '+p.name,{}));
 assert(ctx.items.some(x=>x.id===p.id),p.name);
}
assert(ctx.localCatalogueReply('give me ideas for a full black outfit',{}));
assert.equal(ctx.items.length,4);
assert(!ctx.localCatalogueReply('add shoes to cart',{}));
assert(ctx.window.QWIQ_CATALOG.find(p=>p.id==='v11-diy-electronics-9').images[0].includes('exact-'));
console.log('PASS browser fallback, outfit, cart guard and bundled Pi photo');
const look=ctx.stylePicks('full black outfit under ₹7,000');
assert.equal(look.reduce((sum,p)=>sum+p.price,0),6092);
assert.equal(look.length,4);
look[0].stock=0;
assert(!ctx.stylePicks('full black outfit').includes(look[0]));
assert(ctx.stylePicks('suggest me a outfit').some(p=>p.id==='v11-clothing-2'));
assert(ctx.stylePicks('office outfit')[0].id==='v11-clothing-4');
