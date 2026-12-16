const vm=require('vm'), fs=require('fs'), assert=require('node:assert/strict');
const src=f=>fs.readFileSync('public/'+f+'.js','utf8');
const ctx={window:{},document:{addEventListener(){}},URL,URLSearchParams,location:new URL('https://example.test/'),$:()=>({})};
vm.runInNewContext([src('catalog'),src('departments'),src('market').split('\n').filter(x=>/^function marketGroup|^const marketGroups/.test(x)).join('\n'),src('lens').split("$('#visualSearch')")[0]].join('\n;\n'),ctx);
const rows=ctx.window.QWIQ_CATALOG;
function check(key,val,expected){
 ctx.query=new URLSearchParams({[key]:val});
 vm.runInNewContext('departmentParams=query',ctx);
 const out=[];ctx.segmentCards(rows,p=>{out.push(p);return 'ok'});
 assert(out.length,val);assert.deepEqual(out,Array.from(rows).filter(expected),val);
}
for(const {name} of ctx.window.QWIQ_BRANDS)check('brand',name,p=>p.brand===name);
for(const g of vm.runInNewContext('marketGroups.slice(1)',ctx))check('department',g,p=>ctx.marketGroup(p)===g);
for(const p of rows){
 const result=ctx.lensDecision(rows.map(r=>({p:r,d:p===r?0:1})));
 assert.equal(result.items[0],p);
 assert(result.items.every(r=>ctx.lensKind(r)===ctx.lensKind(p)));
 if(p.category==='Smartphones')assert(result.items.every(r=>r.category==='Smartphones'));
}
assert.equal(ctx.lensDecision([{p:rows[0],d:.8},{p:rows[4],d:.81}]),null);
assert.equal(ctx.lensDistance([...Array(72).fill(0),1,0,0,0,0,0,0,0],[...Array(79).fill(0),1]),0);
console.log('PASS',ctx.window.QWIQ_BRANDS.length,'brands, all departments, Lens grouping, ambiguous and mirrored inputs');
