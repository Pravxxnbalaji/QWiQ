"""Isolated browser acceptance with inlined assets and API calls routed through TestClient.
No external network or live Vercel deployment is involved.
"""
import os,sys,pathlib,mimetypes,json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
from fastapi.testclient import TestClient
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from api.index import app
BASE='https://qwiq.example';client=TestClient(app,base_url=BASE)

import base64,re

def document():
    root=ROOT/'public';html=(root/'index.html').read_text()
    html=re.sub(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^" ]*)?">',lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html)
    scripts=[]
    def collect(m):
        if m[1]!='/api/catalog':scripts.append((root/m[1]).read_text())
        return ''
    html=re.sub(r'<script defer src="([^"?]+)(?:\?[^" ]*)?"></script>',collect,html)
    setup="Object.defineProperty(window,'localStorage',{value:(()=>{const d=new Map();return {getItem:k=>d.get(k)??null,setItem:(k,v)=>d.set(k,String(v)),removeItem:k=>d.delete(k),clear:()=>d.clear()}})()}); window.fetch=async()=>({ok:true,json:async()=>({accounts:false,signup:false,user:null})});"
    html=html.replace('</body>','<script>'+setup+'</script>'+''.join('<script>'+s+'</script>' for s in scripts)+'</body>')
    def inline(m):
        asset=root/m[0]
        return 'data:image/'+{'.svg':'svg+xml','.webp':'webp','.jpg':'jpeg'}[asset.suffix]+';base64,'+base64.b64encode(asset.read_bytes()).decode() if asset.is_file() else m[0]
    return re.sub(r'assets/[\w-]+\.(?:svg|webp|jpg)',inline,html)
def api_call(path,data):
    r=client.post('/api/'+path,headers={'Origin':BASE},json=data or {})
    if r.status_code!=200:raise ValueError(r.text)
    return r.json()

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width,height in [(1440,1000),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height},service_workers='block');page.set_default_timeout(5000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(document(),wait_until='domcontentloaded',timeout=12000)
        assert page.evaluate('catalog.length')==221
        assert page.locator('.q14-model-btn').count()==27
        page.evaluate('window.scrollTo(0,0)');page.locator('#searchButton').click();assert page.locator('#q14Query').count()==1
        page.locator('#q14Query').fill('shoes');assert page.locator('#q14Results article').count()>=3
        assert page.evaluate("q14Results('shoes').some(p=>p.category==='Sneakers')")
        page.locator('#q14Query').fill('nike shoes');assert page.locator('#q14Results article').count()>=1
        assert page.evaluate("q14Results('nike shoes').every(p=>p.brand==='Nike')")
        page.locator('#q14Query').fill('zzznomatches');assert page.locator('#q14Results article').count()==0
        page.locator('#closePanel').click()
        page.evaluate("q14Model('Sneakers')");canvas=page.locator('#q14Canvas');before=canvas.evaluate('(c)=>c.toDataURL()');page.locator('#q14Right').click();assert canvas.evaluate('(c)=>c.toDataURL()')!=before
        page.locator('#q14Browse').click();assert page.evaluate("category==='Sneakers'")
        assert page.evaluate("[...new Set(catalog.map(p=>p.category))].every(c=>q14Mesh(c).length>=6)")
        assert not errors,errors
        print('PASS search / all category meshes / rotation / browse',width,height,flush=True);page.close()
    browser.close()
