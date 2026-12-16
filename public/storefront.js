'use strict';
(()=>{
  const bar=document.createElement('form');
  bar.className='wrap catalogLookup';
  bar.setAttribute('role','search');
  bar.innerHTML='<label class="searchbox">⌕ <input type="search" placeholder="Search products, brands and categories" aria-label="Search all departments" autocomplete="off"></label><button class="btn primary">Search</button><div class="catalogMatches" hidden></div>';
  document.querySelector('#home').prepend(bar);
  const input=bar.querySelector('input'),results=bar.lastElementChild;
  function close(){results.hidden=true;}
  function update(){
    const q=input.value.trim();
    results.replaceChildren();
    if(!q)return close();
    const list=q14Results(q);
    for(const p of list.slice(0,5)){
      const item=document.createElement('button');item.type='button';
      const photo=new Image();photo.src=p.images[0];photo.alt='';
      const title=document.createElement('span');title.textContent=p.brand+' · '+p.name;
      const price=document.createElement('strong');price.textContent=money(p.price);
      item.append(photo,title,price);
      item.onclick=()=>{close();showProduct(p.id)};
      results.append(item);
    }
    if(!list.length)results.textContent='No matches. Try another product or brand.';
    results.hidden=false;
  }
  input.oninput=update;input.onfocus=update;
  bar.onkeydown=e=>{if(e.key==='Escape')close()};
  document.addEventListener('pointerdown',e=>{if(!bar.contains(e.target))close()});
  bar.onsubmit=e=>{e.preventDefault();close();q14Search(input.value.trim())};
})();
