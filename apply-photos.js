(()=>{
  const sources=new Map();
  for(const p of window.QWIQ_CATALOG){
    const match=window.listingPhotos[p.id];
    if(!match||match.brand!==p.brand||match.name!==p.name||!p.images?.length)continue;
    if(!(/^v(18|24)-/.test(p.id)&&p.images[0].startsWith("https://"))&&!/^assets\/(concept-|reference-|preview-|pending-|shoe-|watch-|bag-|phone-|camera-|audio-|exact-)/.test(p.images[0]))continue;
    const paths=[...new Set([match.path,...(match.alternatives||[])])].filter(path=>!/[<>"'\s]/.test(path));
    if(!paths.length)continue;
    const old=p.images.find(src=>/\.(webp|jpe?g|png)$/i.test(src));
    if(old&&old.startsWith("assets/")&&!paths.includes(old))paths.push(old);
    paths.forEach((path,i)=>sources.set(path,{p,next:paths[i+1]}));
    p.images=[paths[0]];
  }
  document.addEventListener('error',event=>{
    const el=event.target;
    if(el.tagName!=='IMG')return;
    const source=sources.get(el.getAttribute('src'));
    if(!source)return;
    if(source.next){source.p.images=[source.next];el.src=source.next;return;}
    if(source.p.id==='bag-skybags'){
      el.alt='Representative backpack · Skybags photo unavailable';
      el.title=el.alt;
      el.src='assets/reference-backpacks-northface.webp';
      const caption=document.createElement('small');caption.className='photo-fallback-label';caption.textContent='Backpack example · Different brand';
      if(el.parentElement&&!el.parentElement.querySelector('.photo-fallback-label'))el.after(caption);
      return;
    }
    el.alt=source.p.brand+' '+source.p.name+' · Photo unavailable';
  },true);
})();
