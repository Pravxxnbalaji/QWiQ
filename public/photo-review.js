'use strict';
const grid=document.querySelector('main'),filter=document.querySelector('select'),statusText=document.querySelector('output');
function update(){
 const list=[...grid.children];
 for(const card of list)card.hidden=filter.value!=='All'&&filter.value!==card.dataset.state;
 const count=s=>list.filter(c=>c.dataset.state===s).length;
 statusText.textContent=list.length+' products · '+count('Local')+' local · '+count('Remote')+' remote · '+count('Failed')+' failed';
}
filter.onchange=update;
for(const p of window.QWIQ_CATALOG){
 const card=document.createElement('article'),img=new Image(),title=document.createElement('strong'),note=document.createElement('small'),link=document.createElement('a');
 title.textContent=p.brand+' '+p.name;img.alt=title.textContent;img.referrerPolicy='no-referrer';note.textContent='Checking…';
 link.textContent='Open image ↗';link.target='_blank';link.rel='noopener noreferrer';
 img.onload=()=>{card.dataset.state=img.getAttribute('src').startsWith('assets/')?'Local':'Remote';note.textContent=card.dataset.state+' · '+img.naturalWidth+' × '+img.naturalHeight;link.href=img.src;update()};
 img.onerror=()=>{if(img.getAttribute('src')!==p.images[0])return;card.dataset.state='Failed';note.textContent='Image unavailable';link.href=img.src;update()};
 card.append(img,title,note,link);grid.append(card);img.src=p.images[0];
}
update();
