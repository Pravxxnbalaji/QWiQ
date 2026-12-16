const fs=require('fs'),vm=require('vm'),assert=require('assert');
const env={window:{},document:{addEventListener:(k,f)=>env[k]=f}};
for(const file of ['catalog','listing-photos','drop'])vm.runInNewContext(fs.readFileSync('public/'+file+'.js','utf8'),env);
const rows=env.window.QWIQ_CATALOG;
assert.equal(rows.length,221);
assert.equal(new Set(rows.map(p=>p.images[0])).size,221);
for(const p of rows){
 const src=p.images[0];
 assert(!src.includes('.svg'));
 if(src.startsWith('assets/'))assert(fs.existsSync('public/'+src));
 else assert(JSON.stringify(require('../vercel.json')).includes(new URL(src).origin));
}
assert.equal(env.parseDrop('12.9716, 77.5946').lng,77.5946);
assert.equal(env.parseDrop('91,78'),null);
assert.equal(env.parseDrop('https://www.google.com/maps/search/?api=1&query=12.345%2C76.543').lat,12.345);
const item=rows.find(p=>p.id==='v11-computer-accessories-3'),old=item.images[0];
env.error({target:{tagName:'IMG',getAttribute:()=>old}});
assert.notEqual(old,item.images[0]);
console.log('PASS 221 photo paths, source fallback, map coordinates');
