'use strict';
function orderPhotos(order){
 const lines=order?.lines||[];
 const cards=lines.map(line=>{
   const p=byId(line.id);
   const src=p?.images?.[0]||window.listingPhotos?.[line.id]?.path;
   if(!src)return '';
   const title=[line.brand||p?.brand,line.name||p?.name,line.variant].filter(Boolean).join(' ');
   const caption=escapeHTML(title);
   const content=`<img width="84" height="84" loading="lazy" decoding="async" src="${escapeHTML(src)}" alt="${caption}"><span>${caption}</span><b>×${Number(line.quantity)||1}</b>`;
   return p?`<button type="button" data-action="product" data-id="${escapeHTML(p.id)}" title="${caption}">${content}</button>`:`<div>${content}</div>`;
 }).join('');
 return cards?`<div class="order-pictures" aria-label="Items ordered">${cards}</div>`:'';
}
function openOrderHistory(){
 if(accountUser)return showCommerce();
 showPanel('My orders','<p class="notice">Guest orders saved in this browser</p>'+accountOrders(),'guest-orders');
}
function combinedOrderCards(current){
 const ids=new Set(current.map(o=>o.id));
 const older=orders.filter(o=>!ids.has(o.id));
 return current.map(orderCard).join('')+older.map(o=>`<article class="commerce-order">${orderPhotos(o)}<strong>${escapeHTML(o.id)} · ${money(o.total)}</strong><p>${escapeHTML(o.date)} · ${escapeHTML(o.status||'Placed')}</p></article>`).join('')||'<p>No orders yet.</p>';
}
