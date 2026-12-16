const fs=require('fs'),assert=require('assert'),vm=require('vm');
const scope={};for(const name of ['studio','live'])vm.runInNewContext(fs.readFileSync('public/'+name+'.js','utf8'),scope);
for(const key of ['audio','camera','watch','speaker','shoe']){
 const mesh=scope.studioMesh(key);
 assert(mesh.parts.length>=3);
 for(const f of mesh.faces)assert(f.vertices.flat().every(Number.isFinite)&&mesh.parts.includes(f.part));
 assert(fs.existsSync('public/hero/'+key+'.png'));
 console.log(key,mesh.parts.length,'parts',mesh.faces.length,'faces');
}
assert.deepEqual(scope.worldPixel({lat:0,lon:0},1),[256,256]);
const el=()=>({children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)},setAttribute(){}});
let draws=0;
const canvas={clientWidth:540,clientHeight:410,getContext(){return {clearRect(){},fill(){draws++},stroke(){}}}};
Object.assign(scope,{document:{createElement:el},Path2D:class{lineTo(){}moveTo(){}closePath(){}},ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame(){return 1},cancelAnimationFrame(){}});
for(const key of ['audio','camera','watch','speaker','shoe']){
 const controls={canvas,output:el(),'.part-list':el(),'[data-split]':el(),'[data-zoom]':el()};
 const end=scope.mountStudio(key,{closest:()=>({querySelector:s=>controls[s]}),querySelector:s=>s.startsWith('[data-')?null:controls[s]},()=>true);
 controls['.part-list'].children[0].onclick();controls['[data-split]'].onclick();controls['[data-zoom]'].onclick();
 assert(controls.output.textContent.includes(' · '));end();
}
assert(draws>10000);
console.log('PASS model projection, selection, separation and zoom');
