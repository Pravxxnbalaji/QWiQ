"""Optional preparation step: fetch reviewed Commons photographs as local assets.
Requires Pillow for image decoding/verification. Does not scrape Google or auto-assign unreviewed results.
Run from any directory. Fails safely per photo, never leaves a broken catalogue URL.
"""
import argparse,hashlib,html,io,json,pathlib,re,time,urllib.request,urllib.parse,sys
ROOT=pathlib.Path(__file__).resolve().parent;PUBLIC=ROOT/'public'

def source_url(file):return 'https://commons.wikimedia.org/wiki/File:'+urllib.parse.quote(file.replace(' ','_'))
def raw_url(file):
    name=file.replace(' ','_');h=hashlib.md5(name.encode()).hexdigest();return 'https://upload.wikimedia.org/wikipedia/commons/'+h[0]+'/'+h[:2]+'/'+urllib.parse.quote(name)

def read_catalog():
    p=PUBLIC/'catalog.js';s=p.read_text();return json.loads(s.split('window.QWIQ_CATALOG=',1)[1].split(';\nwindow.QWIQ_BRANDS=',1)[0]),json.loads(s.split('window.QWIQ_BRANDS=',1)[1].rstrip(';\n'))

def validated_photo(data):
    from PIL import Image,ImageOps
    Image.MAX_IMAGE_PIXELS=35_000_000
    with Image.open(io.BytesIO(data)) as im:
        if im.format not in ('JPEG','PNG','WEBP'):raise ValueError('Unsupported image type.')
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        im=ImageOps.exif_transpose(im).convert('RGB');im.thumbnail((1000,1000));out=io.BytesIO();im.save(out,format='JPEG',quality=88,optimize=True);return out.getvalue()

def fetch(row):
    url=raw_url(row['file']);req=urllib.request.Request(url,headers={'User-Agent':'QWiQ-photo-preparation/12.0 (manual licensed asset download)'})
    with urllib.request.urlopen(req,timeout=20) as resp:
        if urllib.parse.urlparse(resp.geturl()).hostname!='upload.wikimedia.org':raise ValueError('Unexpected image host')
        data=resp.read(16_000_001)
    if len(data)>16_000_000:raise ValueError('Image too large')
    return validated_photo(data)

def write_catalog(catalog,brands,credits):
    p=PUBLIC/'catalog.js';p.write_text('window.QWIQ_CATALOG='+json.dumps(catalog,ensure_ascii=False)+';\nwindow.QWIQ_BRANDS='+json.dumps(brands,ensure_ascii=False)+';\n')
    snap=PUBLIC/'public-catalog.json';data=json.loads(snap.read_text());data['products']=[dict(id=x['id'],name=x['name'],brand=x['brand'],category=x['category'],price=x['price'],image=x['images'][0]) for x in catalog];snap.write_text(json.dumps(data,ensure_ascii=False))
    (PUBLIC/'photo-credits.json').write_text(json.dumps(credits,ensure_ascii=False,indent=2)+'\n')
    page=PUBLIC/'image-credits.html';s=page.read_text();s=re.sub(r'<!-- imported photos begin -->.*?<!-- imported photos end -->','',s,flags=re.S)
    block='<h2>Imported product photos</h2><p>Representative images; not proof of a particular product model. Resized and re-encoded as JPEG. CC BY-SA adaptations retain their respective image licences.</p><ul>'
    for r in credits:
        block+=f'<li>{html.escape(r["id"])} — <a href="{html.escape(r["source"],quote=True)}">{html.escape(r["file"])}</a> by {html.escape(r["author"])} · <a href="{html.escape(r["license_url"],quote=True)}">{html.escape(r["license"])}</a> · <a href="{html.escape(r["asset"],quote=True)}">Local JPEG</a></li>'
    s=s.replace('</main>','<!-- imported photos begin -->'+block+'</ul><!-- imported photos end --></main>');page.write_text(s)
    sw=PUBLIC/'sw.js';s=sw.read_text();s=re.sub(r'\n// imported photos begin\n.*?// imported photos end\n','\n',s,flags=re.S);s=s.replace('const OPTIONAL=', '// imported photos begin\nSTATIC.push(...'+json.dumps(['/'+r['asset'] for r in credits])+');\n// imported photos end\nconst OPTIONAL=');sw.write_text(s)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--list',action='store_true',help='List reviewed Commons source pages without downloading.');args=parser.parse_args();rows=json.loads((ROOT/'photo_sources.json').read_text());catalog,brands=read_catalog();byid={x['id']:x for x in catalog};credits_path=PUBLIC/'photo-credits.json';credits=json.loads(credits_path.read_text()) if credits_path.exists() else [];old={r['id']:r for r in credits};errors=[]
    if args.list:
        for r in rows:print(r['id'],r['license'],source_url(r['file']))
        return 0
    try:import PIL
    except ImportError:print('Install Pillow first: python3 -m pip install Pillow');return 2
    for row in rows:
        pid=row['id'];p=byid.get(pid)
        if not p:continue
        asset='assets/commons-'+pid+'.jpg';dest=PUBLIC/asset
        try:
            data=fetch(row);dest.write_bytes(data);old[pid]={**row,'source':source_url(row['file']),'asset':asset,'sha256':hashlib.sha256(data).hexdigest()};p['photo_previous_images']=p.get('photo_previous_images',p['images']);p['images']=[asset];p['description']='Representative licensed photograph; model, sample price, stock and offers are illustrative, not verified commercial data. See image credits.';print('IMPORTED',pid,flush=True)
        except Exception as e:errors.append(pid);print('SKIPPED',pid,type(e).__name__,flush=True)
        time.sleep(.5)
    write_catalog(catalog,brands,list(old.values()));photo_count=sum(not p['images'][0].endswith('.svg') for p in catalog);print(f'{photo_count}/{len(catalog)} primary images are raster assets (includes unverified reference cutouts). {len(errors)} downloads failed; existing images retained.')
    return 1 if errors else 0
if __name__=='__main__':sys.exit(main())
