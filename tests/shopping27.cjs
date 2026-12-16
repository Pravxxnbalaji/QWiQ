const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict');
const js=name=>fs.readFileSync('public/'+name+'.js','utf8');
const store=new Map();
const env={window:{},document:{addEventListener(){}},accountUser:null,read:k=>store.get(k),save:(k,v)=>store.set(k,v),escapeHTML:String};
vm.runInNewContext(js('catalog')+';const catalog=window.QWIQ_CATALOG;'+js('app').slice(js('app').indexOf('function productSummary'))+js('order-photos'),env);
const products=env.window.QWIQ_CATALOG;
env.byId=id=>products.find(p=>p.id===id);
for(const p of products){
 assert(env.productSummary(p).length>10);
 const option=env.demoOptions(p)[0];
 if(!option)continue;
 store.set(env.variantKey(p),option);
 assert(env.variantPicker(p).includes('selected>'+option));
 assert(env.orderPhotos({lines:[{id:p.id,quantity:1,variant:env.chosenVariant(p)}]}).includes(option));
}
const low={value:''},high={value:''},a={style:{}},b={style:{}},host={append(){},addEventListener(_,cb){this.cb=cb}};
env.document.createElement=()=>({style:{setProperty(){}},children:[a,b]});
vm.runInNewContext(js('market').slice(js('market').indexOf('function priceTrack(')),env);
env.priceTrack(host,low,high);
b.value=7000;host.cb({target:b});a.value=2000;host.cb({target:a});
assert.equal(low.value,2000);assert.equal(high.value,7000);
a.value=8000;host.cb({target:a});assert.equal(low.value,7000);
console.log('PASS descriptions, options, order labels and slider constraints');
