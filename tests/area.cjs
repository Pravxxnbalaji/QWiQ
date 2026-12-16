const assert=require('assert'),vm=require('vm'),fs=require('fs');
const js=fs.readFileSync('public/commerce.js','utf8');
const fields=Object.fromEntries(['city','state','country','postal','line','name'].map(k=>[k,{value:'',maxLength:80}]));
const button={},note={},form={isConnected:true,querySelector:q=>q.includes('status')?note:button,elements:{namedItem:k=>fields[k]}};
let denied=false,calls=0;
const area={city:'Kurnool',principalSubdivision:'Andhra Pradesh',countryCode:'IN',countryName:'India',postcode:'518001'};
const context={URL,URLSearchParams,AbortSignal,navigator:{geolocation:{getCurrentPosition:(ok,no)=>denied?no({code:1}):ok({coords:{latitude:15.123456,longitude:78.123456}})}},fetch:async url=>{calls++;assert.equal(url.searchParams.get('latitude'),'15.123');return {ok:true,json:async()=>area}}};
vm.runInNewContext(js.slice(js.indexOf('async function suggestArea'),js.indexOf('function addressForm')),context);
(async()=>{
await context.suggestArea(form);
assert.deepEqual(Object.values(fields).map(x=>x.value),['Kurnool','Andhra Pradesh','India','518001','','']);
fields.city.value='Manual';fields.postal.value='';delete area.postcode;
await context.suggestArea(form);assert.equal(fields.postal.value,'');assert.equal(fields.city.value,'Manual');
denied=true;await context.suggestArea(form);assert.equal(calls,2);assert(!button.disabled);assert.match(note.textContent,/denied/);
console.log('PASS autofill, approximate coordinates, missing PIN, manual edits, denied permission');
})();
