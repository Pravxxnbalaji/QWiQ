const fs=require('fs'),vm=require('vm'),assert=require('assert');
const read=f=>fs.readFileSync('public/'+f+'.js','utf8');
let gps,close,stopped=false;
let pending,now=0;
function flush(){for(let i=0;i<100&&pending;i++){const cb=pending;pending=null;cb(now+=16)}}
function element(){
 return {getContext:()=>new Proxy({},{get:()=>()=>{}}),set innerHTML(v){this.children=[element(),element()]},closest(){return null},style:{},classList:{add(){}},isConnected:true,children:[],clientWidth:440,append(n){this.children.push(n)},replaceChildren(...nodes){this.children=nodes},addEventListener(k,f){this[k]=f},setAttribute(){},click(){this.onclick()},getBoundingClientRect(){return {width:440,height:300,top:0,left:0}},setPointerCapture(){}};
}
const nodes={},$=k=>nodes[k]??=element();
$('#liveOrder').querySelector=$;
const levels=[];
const env={window:{matchMedia:()=>({matches:false}),removeEventListener(){},addEventListener(){}},requestAnimationFrame(cb){pending=cb;return 1},cancelAnimationFrame(){},$,panel:{open:true},panelView:'q14-tracking',q14TrackEpoch:1,Image:class{set src(url){levels.push(+url.split("/")[3])}},
 document:{createDocumentFragment:element,createElement:element},setInterval(){},clearInterval(){},
 navigator:{geolocation:{watchPosition(f){gps=f;return 42},clearWatch(id){stopped=id===42}}},
 ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{constructor(f){close=f}observe(){}disconnect(){}}};
vm.runInNewContext([read('catalog'),read('lens-index'),read('market').split('\n').find(s=>s.startsWith('function marketGroup')),read('lens').split("$('#visualSearch')")[0],read('live')].join('\n;\n'),env);
const order={id:'A1',mode:'demo',status:'Placed',placedAt:new Date().toISOString(),destination:{lat:15,lon:78}};
const response={code:'Ok',routes:[{geometry:{coordinates:[[78.05,15.03],[78.03,15.03],[78.03,15],[78,15]]}}]};
const line=env.roadGeometry(response);
assert.throws(()=>env.roadGeometry({code:'NoRoute'}));
assert(!env.demoJourney(order,Date.now()));
const standby=env.parcelDisplay(order,null,Date.now());
assert(standby.pkg&&standby.mode==='truck');
assert(env.parcelDisplay({...order,destination:null},null,Date.now()).pkg);
assert(!env.parcelDisplay({...order,status:'Cancelled'},null,Date.now()).pkg);
assert.equal(env.parcelDisplay({...order,checkpoint:{transport:'train'}},line,Date.now()).mode,'train');
env.liveOrder(order,1);flush();
const truck=$('[data-screen]').children.find(n=>n.className==='route-pin parcel');
assert.equal(truck.children[1].textContent,'🚚');
env.panel.open=false;close();env.panel.open=true;stopped=false;levels.length=0;
assert.equal(env.alongRoad(line,.1).lat,15.03);
assert(Math.abs(env.alongRoad(line,.5).lon-78.03)<1e-9);
assert.notDeepEqual(env.demoJourney(order,Date.now(),line),env.demoJourney(order,Date.now()+30000,line));
assert(!env.routeEndpoints({...order,checkpoint:{},estimate:{mode:'train'}}));
env.AbortController=AbortController;env.setTimeout=setTimeout;env.clearTimeout=clearTimeout;
env.fetch=async url=>{assert(url.includes('overview=full'));return {ok:true,json:async()=>response}};
order.routeConsent=true;
(async()=>{
for(const patch of [{checkpoint:{}},{status:'Delivered'},{mode:'real'}])assert(!env.demoJourney({...order,...patch},Date.now()));
env.liveOrder(order,1);await new Promise(setImmediate);gps({coords:{latitude:15,longitude:78}});
flush();
const screen=$('[data-screen]'),zoom=()=>Math.max(...levels);
assert.equal(screen.children.filter(n=>n.href).length,6);
const journey=env.demoJourney(order,Date.parse(order.placedAt)+615000,line);
assert.equal(journey.lat,journey.route[1].lat);
const end=env.demoJourney(order,Date.parse(order.placedAt)+1816000,line);
assert(end.ended&&end.lat===15&&end.lon===78);
assert.deepEqual(end,env.demoJourney(order,Date.parse(order.placedAt)+3600000,line));
assert.equal(env.course({lat:0,lon:0},{lat:0,lon:1}),90);
assert.equal(env.course({lat:0,lon:0},{lat:1,lon:0}),0);
const before=zoom();screen.wheel({preventDefault(){},deltaY:-200,timeStamp:100,clientX:220,clientY:150});flush();
assert(zoom()>before);
const count=levels.length;
gps({coords:{latitude:15,longitude:78,heading:90,speed:3}});flush();assert.equal(levels.length,count);
const down=(pointerId,clientX)=>screen.onpointerdown({target:screen,pointerId,clientX,clientY:100,timeStamp:200});
down(1,100);down(2,200);screen.onpointermove({pointerId:2,clientX:350,clientY:100,timeStamp:220});flush();assert(zoom()>before+1);
const parcel=screen.children.find(n=>n.className==='route-pin parcel');
const pos=parcel.style.transform;
screen.onpointerup({pointerId:2,timeStamp:230});screen.onpointermove({pointerId:1,clientX:150,clientY:120,timeStamp:250});flush();
assert.notEqual(parcel.style.transform,pos);
env.panel.open=false;close();assert(stopped);
const rows=env.window.QWIQ_CATALOG,idx=env.window.lensIndex;
const indexed=rows.filter(p=>idx[p.id]);assert.equal(indexed.length,119);
for(const p of indexed){
 const result=env.lensDecision(indexed.map(r=>({p:r,d:env.lensDistance(idx[p.id],idx[r.id])/100000})));
 assert(result.items.every(r=>env.lensKind(r)===env.lensKind(p)));
}
console.log('PASS tracking, GPS cleanup, pinch, wheel, 119 indexed matches',Array.from(new Set(rows.map(env.lensDepartment))));

})().catch(e=>{console.error(e);process.exitCode=1});

const later=Date.parse(order.placedAt)+915000;
assert.equal(env.shipmentProgress(order,later).t,.5);
assert.deepEqual(env.demoJourney(order,later,line),env.demoJourney({...order},later,line));
assert.equal(env.shipmentProgress(order,later+1000000).stage,'Delivered');
assert.notDeepEqual(env.routeEndpoints(order)[0],env.routeEndpoints({...order,id:'A2'})[0]);
const fallback=env.parcelDisplay(order,null,later);
assert(fallback.pkg&&fallback.mode==='van');
assert.notEqual(fallback.pkg.lat,env.parcelDisplay(order,null,later+120000).pkg.lat);
assert.equal(env.parcelDisplay(order,null,later+1000000).pkg.lat,order.destination.lat);
assert.equal(env.parcelDisplay({...order,checkpoint:{transport:'bus'}},null,later).mode,'bus');
assert.equal(env.estimatedLine({...order,mode:'real'}),null);
