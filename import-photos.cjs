const fs=require('node:fs'), crypto=require('node:crypto');
const rows=require('./photo-review.json'), credits=require('./public/exact-photo-credits.json');
const installed=require('./installed-photos.json'), options=require('./photo-options.json');
const mapping={},seen=new Set(),report=[];
const lastBuild=JSON.parse(fs.readFileSync('public/photo-status.json','utf8'));
for(const x of lastBuild)if(x.path&&/^assets\/listing-[a-z0-9-]+\.(webp|jpg|png)$/.test(x.path)&&fs.existsSync('public/'+x.path)&&!installed.some(y=>y.id===x.id&&y.path))installed.unshift(x);
async function copy(row){
  const {id,brand,name,url,hold}=row;
  
  const prior=installed.find(x=>x.id===id&&x.path);
  const credit=credits.find(x=>x.id===id);
  if(prior && fs.existsSync('public/'+prior.path)){
    const digest=crypto.createHash('sha256').update(fs.readFileSync('public/'+prior.path)).digest('hex');
    if(!prior.path.includes(digest.slice(0,12)))throw Error('Cached digest mismatch');
    seen.add(digest); mapping[id]={brand,name,path:prior.path};report.push(prior);return;
  }
  let bytes,path;
  if(credit){
    path=credit.asset;bytes=fs.readFileSync('public/'+path);
    if(crypto.createHash('sha256').update(bytes).digest('hex')!==credit.sha256)throw Error('Digest mismatch');
  }else{
    if(process.argv.includes('--local'))throw Error('Needs network');
    if(!/^https:\/\//.test(url))throw Error('Invalid image URL');
    const res=await fetch(url,{signal:AbortSignal.timeout(8500),headers:{Accept:'image/webp,image/jpeg,image/png'}});
    if(!res.ok)throw Error('HTTP '+res.status);
    let size=0;const parts=[];
    for await(const chunk of res.body){
      size+=chunk.length;if(size>8000000)throw Error('Oversized file');parts.push(chunk);
    }
    bytes=Buffer.concat(parts);
    const header=bytes.subarray(0,12).toString('hex');
    const ext=header.startsWith('ffd8ff')?'jpg':header.startsWith('89504e470d0a1a0a')?'png':header.startsWith('52494646')&&header.endsWith('57454250')?'webp':null;
    if(!ext||size<3500)throw Error('Unexpected image format or size');
    path='assets/listing-'+id+'-'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)+'.'+ext;
  }
  const digest=crypto.createHash('sha256').update(bytes).digest('hex');
  if(seen.has(digest))throw Error('Duplicate');
  seen.add(digest);
  if(!credit)fs.writeFileSync('public/'+path,bytes);
  mapping[id]={brand,name,path};
  report.push({id,path,source:credit?.source_image||url});
}
async function main(){
  let next=0;
  await Promise.all(Array.from({length:8},async()=>{
    while(next<rows.length){
      const row=rows[next++];
      const candidates=[...new Set([...(options[next-1]||[]),...(row.hold?[]:[row.url])])];
      let last;
      for(const url of candidates){
        try{await copy({...row,url});break}catch(e){last=e.message}
      }
      if(!mapping[row.id])report.push({id:row.id,error:last||'No source'});
    }
  }));
  const snapshot=JSON.parse(fs.readFileSync('public/catalog.js','utf8').split('window.QWIQ_CATALOG=')[1].split(';\nwindow.QWIQ_BRANDS=')[0]);
  const products=snapshot.map(({id,brand,name,category,price,images})=>({id,brand,name,category,price,image:mapping[id]?.path||images[0]}));
  fs.writeFileSync('public/public-catalog.json',JSON.stringify({as_of:'2026-12-17',products}));
  fs.writeFileSync('public/maps-config.js','window.qwiqMapsKey='+JSON.stringify(process.env.QWIQ_GOOGLE_MAPS_BROWSER_KEY||'')+';');
  for(const [index,links] of Object.entries(options)){
    const {id,name,brand}=rows[index];
    if(mapping[id])mapping[id].alternatives=links.slice(0,3);
    else if(links.length)mapping[id]={name,brand,path:links[0],alternatives:links.slice(1,3)};
  }
  fs.writeFileSync('public/listing-photos.js','window.listingPhotos='+JSON.stringify(mapping)+';\n'+fs.readFileSync('apply-photos.js','utf8'));
  fs.writeFileSync('public/photo-status.json',JSON.stringify(report,null,2));
  console.log(report.filter(x=>x.path).length,'local listing photos installed');
}
main().catch(e=>{console.error(e);process.exitCode=1});
