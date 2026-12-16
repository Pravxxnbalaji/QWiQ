"""Copy the three known source photographs into the existing static deployment only.
No database, credentials, arbitrary user uploads, or unverified preview cutouts.
Run with the local QWiQ server stopped if modifying its source separately.
"""
from pathlib import Path
import argparse, hashlib, json, re, shutil
from datetime import datetime
PHOTOS={
 'shoe-nike':('3c892c4e5817963db1b648b86f720c39a46ac1ef','Nike Air Jordan I','Osyffar','CC0 1.0','https://commons.wikimedia.org/wiki/File:Nike_Air_Jordan_I.jpg','https://creativecommons.org/publicdomain/zero/1.0/'),
 'shoe-adidas':('9e47a07e661a5be1e6ec57046845170f17503f1f','Adidas NMD R1','LeDroider','CC0 1.0','https://commons.wikimedia.org/wiki/File:Adidas_NMD_R1.jpg','https://creativecommons.org/publicdomain/zero/1.0/'),
 'audio-jbl':('897b2cbf5061f6f659f6ceb0e501c421d1e2509c','JBL LIVE 650 BTNC','MIKI Yoshihito','CC BY 2.0','https://commons.wikimedia.org/wiki/File:JBL_LIVE_650_BTNC_(Over-Ear_Noise_Cancelling_Headphone)._(51127342181).jpg','https://creativecommons.org/licenses/by/2.0/'),
}
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('local_project',type=Path);ap.add_argument('vercel_project',type=Path);a=ap.parse_args()
 src=a.local_project.resolve();root=a.vercel_project.resolve();dst=root/'public';catalog=dst/'catalog.js';credits=dst/'image-credits.html';sw=dst/'sw.js'
 if not (src/'server.py').is_file() or not (root/'vercel.json').is_file() or not all(p.is_file() for p in (catalog,credits,sw)) or not (dst/'assets').is_dir():ap.error('Expected v11 local project and QWiQ cloud preview folder.')
 text=catalog.read_text();m=re.search(r'window\.QWIQ_CATALOG\s*=\s*',text)
 if not m:ap.error('Static catalogue not recognized; no files changed.')
 rows,end=json.JSONDecoder().raw_decode(text[m.end():]); changes=[]
 for row in rows:
  pid=row.get('id')
  if pid not in PHOTOS:continue
  photo=src/'assets'/f'real-{pid}.jpg';meta=PHOTOS[pid]
  if not photo.is_file():print('Skipped missing:',photo.name);continue
  data=photo.read_bytes()
  if len(data)>5*1024*1024 or not data.startswith(b'\xff\xd8\xff') or hashlib.sha1(data).hexdigest()!=meta[0]:print('Skipped checksum mismatch:',photo.name);continue
  url='assets/'+photo.name;target=dst/url
  if target.exists() and target.read_bytes()!=data:print('Skipped conflicting destination:',target.name);continue
  images=row.get('images')
  if not isinstance(images,list) or not images:print('Skipped invalid catalogue row:',pid);continue
  if images[0] not in (f'assets/{pid}-1.svg',url):print('Skipped customized catalogue row:',pid);continue
  row['images']=[url]+[x for x in images[1:] if x!=url]
  changes.append((target,data,meta))
 if not changes:print('No matching verified photos copied. No files changed.');return 1
 backup=root.parent/(root.name+'-photo-backup-'+datetime.now().strftime('%Y%m%d-%H%M%S-%f'));backup.mkdir()
 for f in (catalog,credits,sw):shutil.copy2(f,backup/f.name)
 # Rebuild only the helper's own credit section; leave original disclosures in place.
 credit=credits.read_text();start='<!-- QWIQ-SYNC-PHOTOS -->';stop='<!-- /QWIQ-SYNC-PHOTOS -->'
 credit=re.sub(re.escape(start)+r'.*?'+re.escape(stop),'',credit,flags=re.S)
 if '</main>' not in credit:ap.error('Credits page not recognized; no deployment files changed.')
 # Include any previously copied, checksum-matching source photos in attribution.
 credit_items=[]
 for pid,meta in PHOTOS.items():
  target=dst/'assets'/f'real-{pid}.jpg'
  if any(f==target for f,_,_ in changes) or (target.is_file() and hashlib.sha1(target.read_bytes()).hexdigest()==meta[0]):
   _,title,author,lic,source,licurl=meta;credit_items.append(f'<li><a href="{source}">{title}</a> — {author}, <a href="{licurl}">{lic}</a>. Representative image, not an exact model guarantee.</li>')
 credit=credit.replace('Verified local photographs are not included in this export.','The source photographs listed below are representative; remaining gallery views are illustrations.')
 credit=credit.replace('</main>',start+'<h2>Source photographs</h2><ul>'+''.join(credit_items)+'</ul>'+stop+'</main>',1)
 swtext=sw.read_text();newcache='qwiq-public-photo-'+datetime.now().strftime('%Y%m%d%H%M%S%f');swtext,n=re.subn(r"const CACHE='[^']+';",f"const CACHE='{newcache}';",swtext,count=1)
 if not n:ap.error('Service worker cache format not recognized; no deployment files changed.')
 for target,data,_ in changes:target.write_bytes(data);print('Verified and copied:',target.name)
 catalog.write_text(text[:m.end()]+json.dumps(rows,ensure_ascii=True,separators=(',',':'))+text[m.end()+end:]);credits.write_text(credit);sw.write_text(swtext)
 snapshot=dst/'public-catalog.json'
 if snapshot.is_file():
  d=json.loads(snapshot.read_text()); by_id={r['id']:r for r in rows}
  for row in d.get('products',[]):
   if row.get('id') in by_id:row['image']=by_id[row['id']]['images'][0]
  snapshot.write_text(json.dumps(d,ensure_ascii=False))
 print('Backups:',backup);print('Updated static catalogue and image credits. Redeploy the same Vercel project.');return 0
if __name__=='__main__':raise SystemExit(main())
